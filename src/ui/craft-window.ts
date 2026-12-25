import './craft.css';
import { ownMark, specOfItem } from '../sim/arms';
import { ASKS, askedFor, findGear, nextItem, reforgeCost, reforgeProblem, spotFor, WEAR_SLOTS, wornAt } from '../sim/bag';
import { HERO } from '../sim/config';
import { craftCost, craftProblem, gradeOdds, PITY, temperProblem } from '../sim/craft';
import { scaleCost } from '../sim/goods';
import { AMMO, BOMBS, GRADES, ITEM_IDS, ITEMS, SLOT_NAMES, TEMPER, temperCost, WEAPONS } from '../sim/items';
import { PERKS } from '../sim/perks';
import { thrift } from '../sim/stats';
import { canAfford } from '../sim/territory';
import type { Command, GameState, Gear, ItemId, Slot, Unit } from '../sim/types';
import { betterThan, costHtml, gearCard, gearFace, gearLabel, SPOT_NAMES } from './bag-window';
import type { Tools } from './cards-window';
import { goodIcon, uiIcon } from './icons';
import { itemArt } from './item-art';
import { gearName, gearStats, itemLock } from './read';

// 벼림터의 제작 창과 손보기 창. 한 번 누르면 고르고, 만들기를 누르거나 한 번 더 누르면 만든다.

export const CRAFT_TABS = [{ id: 'arms', name: '무기' }, { id: 'wear', name: '옷' }, { id: 'tools', name: '도구' }] as const;
type CraftTab = (typeof CRAFT_TABS)[number]['id'];
const SLOTS_OF: Record<CraftTab, Slot[]> = { arms: ['weapon'], wear: ['head', 'body', 'feet', 'cloak', 'charm'], tools: ['axe', 'pick', 'hammer'] };
/** 이 시대부터 수류탄을 만드는 칸이 보인다. */
const BOMB_ERA = 3;
/** 다음 시대의 것까지만 보인다. 처음부터 서른 가지를 늘어놓으면 고르기 어렵다. */
const topTier = (era: number): number => Math.min(5, Math.max(3, era + 2));
/** 가로 한 줄에 놓는 같은 갈래의 물건. 장신구는 단계가 없어 한 줄에 모은다. */
const rowsOf = (tab: CraftTab, top: number): { name: string; items: ItemId[] }[] => {
  const rows = new Map<string, { name: string; items: ItemId[] }>();
  for (const id of SLOTS_OF[tab].flatMap(slot => ITEM_IDS.filter(i => ITEMS[i].slot === slot && ITEMS[i].tier <= top))) {
    const s = ITEMS[id];
    const key = s.weapon ?? s.slot;
    if (!rows.has(key)) rows.set(key, { name: s.weapon === 'gun' ? '총' : s.weapon ? WEAPONS[s.weapon].name : SLOT_NAMES[s.slot], items: [] });
    rows.get(key)!.items.push(id);
  }
  return [...rows.values()];
};
/** 등급이 드러나기까지 뜸 들이는 시간 */
const REVEAL = 600;

export class CraftView {
  private sel: Partial<Record<CraftTab, ItemId>> = {};
  private over: ItemId | null = null;
  private overGear: number | null = null;
  private fix: number | null = null;
  private gem = false;
  private forWhom: number | null = null;
  private wait: { item: ItemId; had: Set<number>; at: number } | null = null;
  private got: { id: number; at: number } | null = null;
  private sure = 0;

  constructor(root: HTMLElement, redraw: () => void, private send: (cmd: Command) => boolean, private seen: (id: number) => void) {
    for (const type of ['pointerover', 'focusin'] as const) root.addEventListener(type, e => {
      const at = e.target instanceof Element ? e.target : null, item = (at?.closest<HTMLElement>('[data-make]')?.dataset.make as ItemId | undefined) ?? null, g = at?.closest<HTMLElement>('[data-fix]')?.dataset.fix;
      const gear = g === undefined ? null : Number(g);
      if (item !== this.over || gear !== this.overGear) { this.over = item; this.overGear = gear; redraw(); }
    });
    root.addEventListener('pointerleave', () => { if (this.over || this.overGear !== null) { this.over = this.overGear = null; redraw(); } });
  }
  reset(): void { this.over = this.overGear = this.wait = this.got = this.forWhom = null; this.gem = false; }

  // ---------- 만들기 ----------

  private make(u: Unit, state: GameState, item: ItemId): void {
    const to = this.forWhom !== null && askedFor(state.civs[u.civId], this.forWhom, item) ? this.forWhom : undefined;
    this.wait = { item, had: new Set(this.mine(state, u).map(g => g.id!)), at: performance.now() }; this.got = null;
    if (!this.send({ type: 'craft', unitId: u.id, item, ...(this.gem ? { gem: true } : {}), ...(to === undefined ? {} : { for: to }) })) this.wait = null;
    else if (to !== undefined) this.forWhom = null;
  }
  private mine(state: GameState, u: Unit): Gear[] { return [...u.bag, ...WEAR_SLOTS.map(s => wornAt(u, s)).filter((g): g is Gear => !!g), ...(state.civs[u.civId].chest ?? [])]; }

  render(state: GameState, u: Unit, t: Tools, tab: CraftTab): string {
    const civ = state.civs[u.civId], top = topTier(civ.era), rows = rowsOf(tab, top), cols = tab === 'tools' ? 3 : top, all = rows.flatMap(r => r.items);
    // 방금 만든 것을 찾아낸다. 함께 하기에서는 조금 뒤에 도착한다.
    if (this.wait) {
      const g = this.mine(state, u).find(x => x.item === this.wait!.item && !this.wait!.had.has(x.id!));
      if (g) { this.got = { id: g.id!, at: performance.now() }; this.seen(g.id!); this.wait = null; } else if (performance.now() - this.wait.at > 3000) this.wait = null;
    }
    const friends = state.units.filter(x => x.hero && !x.bot && x.civId === u.civId && x !== u), asks = (civ.asks ?? []).filter(a => a.unit !== u.id && friends.some(f => f.id === a.unit));
    const first = this.sel[tab] ?? all.filter(i => !craftProblem(state, u, i) && this.better(state, u, i)).sort((a, b) => ITEMS[b].tier - ITEMS[a].tier)[0] ?? all.filter(i => !itemLock(civ, i)).sort((a, b) => ITEMS[b].tier - ITEMS[a].tier)[0] ?? all[0], show = this.over && all.includes(this.over) ? this.over : first;
    this.sel[tab] ??= first;
    let n = 0;
    const cell = (id: ItemId) => {
      const lock = itemLock(civ, id), have = this.mine(state, u).filter(g => g.item === id && !civ.chest?.includes(g)), worn = WEAR_SLOTS.some(s => wornAt(u, s)?.item === id), poor = !canAfford(civ.stock, craftCost(u, id, false, civ.factionId)), better = !lock && this.better(state, u, id);
      const note = lock ?? (worn ? '쓰는 중' : have.length ? '가방에 있음' : poor ? '재료 모자람' : better ? '지금보다 좋음' : '만들 수 있음');
      return t.btn(`<span class="pic">${itemArt(id)}${ITEMS[id].slot === 'charm' ? '' : `<i class="tier">${ITEMS[id].tier}</i>`}</span><span><b>${specOfItem(id, civ.factionId).name}</b><small class="${lock ? '' : worn || better ? 'good' : poor ? 'bad' : ''}">${lock ? uiIcon('lock') : ''}${note}</small></span>`, () => {
        this.got = null;
        if (this.sel[tab] === id) this.make(u, state, id); else { this.sel[tab] = id; if (this.forWhom !== null && !askedFor(civ, this.forWhom, id)) this.forWhom = null; }
      }, { cls: `make${lock ? ' lock' : poor ? ' poor' : ''}`, on: first === id, n: ++n <= 9 ? n : undefined, data: ` data-make="${id}"` });
    };
    return `${asks.length ? `<ul class="asks">${asks.map(a => { const f = friends.find(x => x.id === a.unit)!, to = CRAFT_TABS.find(x => SLOTS_OF[x.id].includes(ITEMS[a.item].slot))!; return `<li>${t.btn(`${itemArt(a.item)}<span><b>${f.name || '우리 편'}</b>의 부탁: ${specOfItem(a.item, civ.factionId).name}${to.id === tab ? '' : ` <small>'${to.name}' 탭</small>`}</span>`, () => { this.sel[to.id] = a.item; this.forWhom = a.unit; this.got = null; }, { cls: 'line', on: this.forWhom === a.unit && first === a.item })}</li>`; }).join('')}</ul>` : ''}
      <div class="bench"><div class="matrix${cols > 3 ? ' many' : ''}" style="--n:${cols}">${rows.map(r => `<h3>${r.name}</h3><div class="kinds">${r.items.map(i => (r.items.length === 1 && ITEMS[i].slot === 'weapon' ? `<i style="grid-column:span ${ITEMS[i].tier - 1}"></i>` : '') + cell(i)).join('')}</div>`).join('')}${tab === 'tools' ? this.supply(state, u, t) : ''}</div>
      <aside class="detail">${this.got && !this.over ? this.reveal(state, u, t) : this.plan(state, u, t, show, first, friends)}</aside></div>`;
  }
  private better(state: GameState, u: Unit, id: ItemId): boolean {
    const g: Gear = { item: id, plus: 0, grade: 0, ...ownMark(state, u.civId, id) }, s = ITEMS[id];
    if (s.slot === 'charm') return false;
    const now = wornAt(u, spotFor(u, g));
    return (!now || !s.weapon || ITEMS[now.item].weapon === s.weapon) && betterThan(g, now);
  }
  /** 고른 것의 수치, 재료, 나올 등급 */
  private plan(state: GameState, u: Unit, t: Tools, id: ItemId, first: ItemId, friends: Unit[]): string {
    const civ = state.civs[u.civId], g: Gear = { item: id, plus: 0, grade: 0, ...ownMark(state, u.civId, id) }, at = spotFor(u, g), now = wornAt(u, at), lock = itemLock(civ, id), to = this.forWhom !== null && askedFor(civ, this.forWhom, id) ? friends.find(f => f.id === this.forWhom) : undefined;
    const why = craftProblem(state, u, id, this.gem, to?.id), odds = gradeOdds(state, u, this.gem), plain = Math.min(PITY, u.plain ?? 0), asked = askedFor(civ, u.id, id), sure = plain >= PITY;
    const shown = sure ? [0, odds[0] + odds[1], odds[2], odds[3]] : odds;
    return `${gearCard(g, now, `<p class="vs dim">${now ? `일반 등급으로 지금 ${at === 'spare' ? '둘째 무기' : '것'}(${gearLabel(now)})과 견줌` : `${SPOT_NAMES[at]} 자리가 비어 있습니다`}</p>`)}
      ${costHtml(civ.stock, craftCost(u, id, this.gem, civ.factionId))}
      <div class="odds" role="img" aria-label="나올 등급">${shown.map((o, i) => (o > 0 ? `<span style="--c:${GRADES[i as 0].color};flex-grow:${Math.max(0.12, o)}"><b>${Math.round(o * 100)}%</b><small>${GRADES[i as 0].name}</small></span>` : '')).join('')}</div>
      ${sure ? '<p class="good">이번에는 고급 이상이 나옵니다</p>' : `<p class="pity dim"><span aria-hidden="true">${Array.from({ length: PITY }, (_, i) => `<i class="${i < plain ? 'on' : ''}"></i>`).join('')}</span>일반이 ${PITY}번 이어지면 다음은 고급 이상</p>`}
      ${t.btn(`<i class="tick" aria-hidden="true"></i>${goodIcon('gem')}별돌 하나 더 넣기 <small>가진 것 ${Math.floor(civ.stock.gem)}</small>`, () => { this.gem = !this.gem; }, { cls: 'check', on: this.gem })}
      ${why && why !== lock ? `<p class="bad">${why}</p>` : lock ? `<p class="bad">${lock}</p>` : ''}
      <div class="acts">${t.btn(to ? `${to.name || '우리 편'}에게 만들어 주기` : '만들기', () => this.make(u, state, first), { cls: 'go', off: !!why || id !== first })}${friends.length ? t.btn(asked ? '부탁 거두기' : `우리 편에게 부탁하기 <small>${(civ.asks ?? []).filter(a => a.unit === u.id).length}/${ASKS}</small>`, () => t.send({ type: 'ask', unitId: u.id, item: id, on: !asked }), { on: asked }) : ''}</div>`;
  }
  /** 뜸을 들인 뒤 등급을 드러내고, 어떻게 할지 그 자리에서 고르게 한다. */
  private reveal(state: GameState, u: Unit, t: Tools): string {
    const { id, at } = this.got!, g = this.mine(state, u).find(x => x.id === id);
    if (!g) { this.got = null; return ''; }
    if (performance.now() - at < REVEAL) return `<div class="reveal hide"><span class="pic">${itemArt(g.item)}</span><p>등급을 살펴보는 중</p></div>`;
    const inBag = u.bag.includes(g), chest = state.civs[u.civId].chest?.includes(g), spot = spotFor(u, g), now = inBag ? wornAt(u, spot) : undefined, sure = this.sure > performance.now(), done = () => { this.got = null; };
    return `<div class="reveal g${g.grade}"><span class="pic">${itemArt(g.item)}</span><h2 style="color:${GRADES[g.grade].color}">${GRADES[g.grade].name}</h2></div>${gearCard(g, now)}
      <p class="dim">${inBag ? '가방에 넣었습니다' : chest ? '보관함에 넣었습니다' : '바로 걸쳤습니다'}</p>
      <div class="acts">${inBag ? t.btn(spot === 'spare' ? '둘째로 차기' : spot === 'weapon' ? '손에 들기' : '걸치기', () => { t.send({ type: 'equip', unitId: u.id, index: 0, id, slot: spot }); done(); }, { cls: 'go' }) : t.btn('하나 더 만들기', () => this.make(u, state, g.item), { cls: 'go', off: !!craftProblem(state, u, g.item, this.gem) })}${t.btn('확인', done)}${inBag ? t.btn(sure ? '정말 녹이기' : '녹이기', () => { if (sure) { this.sure = 0; t.send({ type: 'melt', unitId: u.id, ids: [id] }); done(); } else this.sure = performance.now() + 4000; }, { cls: sure ? 'danger' : '' }) : ''}</div>`;
  }
  private supply(state: GameState, u: Unit, t: Tools): string {
    const civ = state.civs[u.civId], one = (item: 'potion' | 'ammo' | 'bomb', name: string, have: string, desc: string) => {
      const why = craftProblem(state, u, item);
      return t.btn(`<span class="pic">${itemArt(item)}</span><span><b>${name}</b> <small>${have}</small><small>${why ?? desc}</small></span>${costHtml(civ.stock, craftCost(u, item))}`, () => t.send({ type: 'craft', unitId: u.id, item }), { cls: 'make', off: !!why });
    };
    const bomb = civ.era >= BOMB_ERA || !!u.bombs;
    return `<h3>바로 쓰는 것</h3><div class="kinds ${bomb ? 'any' : 'two'}">${one('potion', '물약', `${u.potions}/${HERO.potionMax}`, `체력 ${Math.round(HERO.potionHeal * 100)}%`)}${one('ammo', `총알 ${AMMO.count}발`, `${u.ammo}/${AMMO.max}`, '모든 총에 씁니다')}${bomb ? one('bomb', `수류탄 ${BOMBS.count}개`, `${u.bombs ?? 0}/${BOMBS.max}`, '빠른 칸에서 던집니다') : ''}</div>`;
  }

  // ---------- 손보기 ----------

  repair(state: GameState, u: Unit, t: Tools): string {
    const civ = state.civs[u.civId], worn = WEAR_SLOTS.map(s => wornAt(u, s)).filter((g): g is Gear => !!g), list = [...worn, ...u.bag];
    if (!list.length) return '<p>먼저 장비를 만들어 걸치세요.</p>';
    if (this.fix === null || !findGear(u, this.fix)) this.fix = list[0].id ?? null;
    const g = findGear(u, this.overGear ?? this.fix!)?.g ?? findGear(u, this.fix!)!.g, id = g.id!, look = this.overGear !== null && this.overGear !== this.fix;
    const cells = (from: Gear[]) => `<div class="cells bagcells mend">${from.map(x => t.btn(gearFace(x), () => { this.fix = x.id!; }, { cls: `cell g${x.grade}`, on: x.id === this.fix, label: gearLabel(x), data: ` data-fix="${x.id}"` })).join('')}</div>`;
    const temper = temperProblem(state, u, g), up = nextItem(g.item), upWhy = up && reforgeProblem(state, u, g), charm = ITEMS[g.item].slot === 'charm', full = g.plus >= TEMPER.max;
    const next: Gear | null = up && { ...g, item: up, plus: 0, own: undefined, ...ownMark(state, u.civId, up) }, gain = next && gearStats(next, g).filter(l => l.diff).slice(0, 2).map(l => `${l.name} ${l.diff! > 0 ? '+' : '-'}${l.share ? `${Math.round(Math.abs(l.diff!) * 100)}%` : Math.abs(l.diff!).toFixed(l.name === '체력' ? 0 : 1)}`).join(', ');
    return `<div class="bench mendb"><div class="fix"><h3>걸친 것</h3>${cells(worn)}<h3>가방 속</h3>${u.bag.length ? cells(u.bag) : '<p class="dim">비어 있습니다</p>'}</div>
      <div class="works">${look ? '<p class="dim">누르면 고릅니다</p>' : `
      ${charm ? '' : `<section class="job1"><h3>벼리기 <span class="plus" aria-label="${g.plus}번 벼림">${'◆'.repeat(g.plus)}${'◇'.repeat(TEMPER.max - g.plus)}</span></h3>${full ? '<p class="dim">다 벼렸습니다</p>' : `${costHtml(civ.stock, scaleCost(temperCost(g.item, g.plus), 1 - thrift(u)))}${t.btn(`벼리기 <small>힘 +${Math.round(TEMPER.power * 100)}%</small>`, () => t.send({ type: 'temper', unitId: u.id, slot: ITEMS[g.item].slot, id }), { cls: 'go', off: !!temper })}`}</section>`}
      ${next ? `<section class="job1"><h3>올려 벼리기</h3><p class="dim">등급과 덤은 그대로 두고 ${gearName(next)}(으)로 바꿉니다.${g.plus ? ' 벼린 것은 사라집니다.' : ''}</p>${gain ? `<p>${gain}</p>` : ''}${costHtml(civ.stock, reforgeCost(state, u, g)!)}${upWhy && upWhy !== '재료가 모자랍니다' ? `<p class="bad">${upWhy}</p>` : ''}${t.btn('올려 벼리기', () => t.send({ type: 'reforge', unitId: u.id, id }), { cls: full ? 'go' : '', off: !!upWhy })}</section>` : ''}
      ${g.perks?.length ? `<section class="job1"><h3>다시 새기기 ${costHtml(civ.stock, { gem: 1 })}</h3><p class="dim">고른 덤 하나를 다른 것으로 바꿉니다.</p>${g.perks.map(p => t.btn(`<b>${PERKS[p].name}</b> 바꾸기`, () => t.send({ type: 'reroll', unitId: u.id, id, perk: p }), { cls: 'line', off: civ.stock.gem < 1 })).join('')}</section>` : ''}`}</div><aside class="detail">${gearCard(g)}</aside></div>`;
  }
}
