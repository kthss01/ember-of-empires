import { feastFor, feastProblem, holdFor, launchProblem, WORLD_FEAST } from '../sim/finale';
import { isBig } from '../sim/wonders';
import { BUILDINGS, ERA_IDS, ERA_NAMES, ERAS, FACTIONS, HERO, JOBS, LAST_ERA, POLICIES, STAGES, UPGRADE } from '../sim/config';
import { itemOf, ownMark, specOfItem, useOf } from '../sim/arms';
import { extraLimit } from '../sim/civs';
import { landOf } from '../sim/land';
import { stageOf, upgradeCost } from '../sim/build';
import { gradeOdds } from '../sim/craft';
import { eraCost, eraProblem, studyRate } from '../sim/era';
import { costEntries, GOOD_NAMES, MATERIALS, PRICES, RAW, RECIPES } from '../sim/goods';
import { AMMO, BAG, DISHES, GRADES, HIRABLE, ITEM_IDS, ITEMS, NPCS, POTION, SKILL_LEVEL, SKILLS, skillsFor, SLOT_NAMES, SLOTS, TEMPER, temperCost, VEHICLES, WEAPONS, type WeaponSpec } from '../sim/items';
import { mercLimit, mercPrice, upkeepOf } from '../sim/merc';
import { gap } from '../sim/shape';
import { carryMax, damageOf, guardOf, speedOf, warmOf, weaponOf } from '../sim/stats';
import { knows, techCost, TECH_IDS, TECHS, techsOf } from '../sim/techs';
import { buildingLimit, buildingLock, canAfford } from '../sim/territory';
import type { Building, BuildingType, Civ, Command, Cost, DishId, Era, GameState, Gear, Good, ItemId, Job, Policy, Slot, TechId, Unit, VehicleType } from '../sim/types';
import { cultureGoal, landGoal, victories } from '../sim/victory';
import { clock, el, moveFocus, patch } from './dom';
import { buildingIcon, dishIcon, goodIcon, itemIcon, jobIcon, skillIcon, slotIcon, techIcon, uiIcon, unitIcon, vehicleIcon } from './icons';
import { BUILD_GROUPS, gearName, gearStats, gradeColor, itemLock, landTiles, marketPrice, masteryView, mercs, needs, ownCount } from './read';

export type WinId = 'bag' | 'tech' | 'job' | 'victory' | 'build' | 'place';
export interface WindowHooks {
  send(cmd: Command): boolean;
  /** 지을 건물을 골랐다. */
  pick(type: BuildingType): void;
  closed(): void;
  tick(): void;
}
interface Ctx { state: GameState; hero: Unit; civ: Civ }
interface Tab { id: string; name: string }

const TITLES: Record<Exclude<WinId, 'place'>, string> = { bag: '가방과 장비', tech: '문명', job: '직업', victory: '승리', build: '짓기' };
const CRAFT_TABS: { id: string; name: string; slots: Slot[] }[] = [
  { id: 'arms', name: '무기', slots: ['weapon'] }, { id: 'wear', name: '옷', slots: ['head', 'body', 'feet', 'cloak'] }, { id: 'tools', name: '도구', slots: ['axe', 'pick', 'hammer'] }, { id: 'charm', name: '장신구', slots: ['charm'] },
];
/** 건물마다 열리는 창의 탭 */
const PLACE_TABS: Partial<Record<BuildingType, Tab[]>> = {
  workshop: [{ id: 'refine', name: '가공' }, ...CRAFT_TABS, { id: 'supply', name: '물약과 총알' }, { id: 'temper', name: '벼리기' }], cookfire: [{ id: 'cook', name: '요리' }], market: [{ id: 'market', name: '사고팔기' }],
  barracks: [{ id: 'hire', name: '용병' }], stable: [{ id: 'ride', name: '탈것' }], siegeyard: [{ id: 'ride', name: '공성 무기' }], hall: [{ id: 'job', name: '직업' }],
};

/** 게임을 멈추지 않고 화면 가운데에 뜨는 창. 내용은 글로 만들어 바뀐 곳만 고친다. */
export class Windows {
  readonly root = el('section', 'win card');
  open: WinId | null = null;
  /** 지금 열어 둔 건물 */
  placeId: number | null = null;
  private tabs: Record<string, string> = {};
  private acts: ((e: MouseEvent) => void)[] = [];
  private drawn = 0;
  private gem = false;
  private count = 5;
  private picked: { from: 'gear' | 'bag'; key: string } | null = null;
  private sure: { key: string; until: number } | null = null;
  private hovered: ItemId | null = null;

  constructor(private hook: WindowHooks) {
    this.root.hidden = true; this.root.tabIndex = -1;
    this.root.setAttribute('role', 'dialog');
    this.root.addEventListener('click', e => {
      const b = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-a]') : null;
      if (!b) return;
      this.acts[Number(b.dataset.a)]?.(e); this.drawn = 0;
      if (e.detail > 0) b.blur();
    });
    // 만들 것에 마우스나 초점을 올리면 지금 장비와 비교해 보인다.
    for (const type of ['pointerover', 'focusin'] as const) this.root.addEventListener(type, e => {
      const id = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-item]')?.dataset.item as ItemId | undefined : undefined;
      if (id && id !== this.hovered) { this.hovered = id; this.drawn = 0; }
    });
  }

  show(id: WinId, placeId: number | null = null): void {
    const fresh = this.open !== id || this.placeId !== placeId;
    this.open = id; this.placeId = placeId; this.drawn = 0; this.root.hidden = false; this.sure = null;
    if (fresh) { this.root.scrollTop = 0; this.root.focus({ preventScroll: true }); this.hook.tick(); }
  }
  close(): void {
    if (!this.open) return;
    this.open = null; this.placeId = null; this.root.hidden = true;
    if (this.root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
    this.hook.closed();
  }
  toggle(id: WinId): void { if (this.open === id) this.close(); else this.show(id); }

  /** 창이 열려 있을 때의 키. 처리했으면 true */
  key(code: string): boolean {
    if (!this.open) return false;
    if (code === 'Escape' || code === 'KeyF') { this.close(); return true; }
    if (code === 'Tab') return false;
    if (moveFocus(this.root, code)) return true;
    const n = /^Digit([1-9])$/.exec(code)?.[1], b = n && this.root.querySelector<HTMLElement>(`[data-n="${n}"]`);
    if (b) { b.click(); return true; }
    if (code === 'KeyQ' || code === 'KeyE') { // 옆 탭으로
      const tabs = [...this.root.querySelectorAll<HTMLElement>('.tabs button')], at = tabs.findIndex(t => t.getAttribute('aria-pressed') === 'true');
      if (tabs.length > 1) tabs[(at + (code === 'KeyE' ? 1 : tabs.length - 1)) % tabs.length].click();
      return true;
    }
    return !!n;
  }

  update(state: GameState, hero: Unit, now: number): void {
    if (!this.open || now - this.drawn < 180) return;
    this.drawn = now;
    const c: Ctx = { state, hero, civ: state.civs[hero.civId] };
    if (this.open === 'place') {
      const b = state.buildings.find(x => x.id === this.placeId);
      if (!b || gap(b, hero.pos) > HERO.near + 1.5) return this.close(); // 멀어지면 저절로 닫힌다.
    }
    this.acts = [];
    const html = this.render(c);
    this.root.className = `win card w-${this.open}`;
    patch(this.root, html);
  }

  // ---------- 부품 ----------

  private btn(html: string, click: (e: MouseEvent) => void, o: { cls?: string; on?: boolean; off?: boolean; n?: number; item?: string; label?: string } = {}): string {
    this.acts.push(click);
    return `<button type="button" data-a="${this.acts.length - 1}" class="${o.cls ?? ''}${o.off ? ' off' : ''}"${o.on === undefined ? '' : ` aria-pressed="${o.on}"`}${o.n ? ` data-n="${o.n}"` : ''}${o.item ? ` data-item="${o.item}"` : ''}${o.label ? ` aria-label="${o.label}"` : ''}>${html}</button>`;
  }
  private cost(c: Ctx, cost: Cost): string { return `<span class="cost">${needs(c.civ.stock, cost).map(n => `<span class="${n.short ? 'short' : ''}">${goodIcon(n.good)}<span>${n.name}</span> <b>${n.need}</b>${n.short ? `<small>/${n.have}</small>` : ''}</span>`).join('')}</span>`; }
  private head(title: string, icon: string, tabs: Tab[], tab: string, key: string, note = ''): string {
    return `<header>${icon}<h2>${title}</h2>${note}${tabs.length > 1 ? `<nav class="tabs" aria-label="종류"><kbd>Q</kbd>${tabs.map(t => this.btn(t.name, () => { this.tabs[key] = t.id; this.hook.tick(); }, { on: t.id === tab })).join('')}<kbd>E</kbd></nav>` : '<i class="gap"></i>'}${this.btn('<kbd>Esc</kbd> 닫기', () => this.close(), { cls: 'shut' })}</header>`;
  }
  private tab(key: string, tabs: Tab[]): string { const t = this.tabs[key]; return tabs.some(x => x.id === t) ? t : tabs[0]?.id ?? ''; }
  /** 되돌리기 어려운 일은 두 번 눌러야 한다. */
  private twice(key: string, html: string, ask: string, run: () => void, cls = ''): string {
    const on = this.sure?.key === key && this.sure.until > performance.now();
    return this.btn(on ? ask : html, () => { if (on) { this.sure = null; run(); } else this.sure = { key, until: performance.now() + 4000 }; }, { cls: `${cls}${on ? ' danger' : ''}` });
  }

  private render(c: Ctx): string {
    switch (this.open!) {
      case 'bag': return this.head(TITLES.bag, uiIcon('bag'), [], '', 'bag') + this.bag(c);
      case 'job': return this.head(TITLES.job, uiIcon('follow'), [], '', 'job') + this.jobs(c);
      case 'victory': return this.head(TITLES.victory, uiIcon('trophy'), [], '', 'victory') + this.victory(c);
      case 'build': return this.build(c);
      case 'tech': {
        const tabs = [{ id: 'tech', name: '기술' }, { id: 'policy', name: '정책' }], tab = this.tab('tech', tabs);
        return this.head(`${ERA_NAMES[c.civ.era]} 시대`, uiIcon('book'), tabs, tab, 'tech', `<span class="note">지식 <b>${Math.floor(c.civ.knowledge)}</b> <small>1분에 +${Math.round(studyRate(c.state, c.civ) * 60)}</small></span>`) + (tab === 'tech' ? this.tech(c) : this.policy(c));
      }
      case 'place': return this.place(c, c.state.buildings.find(b => b.id === this.placeId)!);
    }
  }

  // ---------- 가방 ----------

  private gearCell(g: Gear | null, slot: Slot | null, on: boolean, click: () => void): string {
    const name = g ? `${GRADES[g.grade].name} ${gearName(g)}` : slot ? `${SLOT_NAMES[slot]} 비어 있음` : '빈 칸';
    return this.btn(`${g ? itemIcon(g.item) : slot ? slotIcon(slot) : ''}${slot ? `<small>${SLOT_NAMES[slot]}</small>` : ''}${g ? `<i class="tier">${'•'.repeat(ITEMS[g.item].tier)}</i>${g.plus ? `<u>+${g.plus}</u>` : ''}` : ''}`, click, { cls: `cell${g ? ` g${g.grade}` : ' none'}`, on, label: name });
  }
  private bag(c: Ctx): string {
    const u = c.hero, p = this.picked, gear = p ? (p.from === 'gear' ? u.gear[p.key as Slot] : u.bag[Number(p.key)] ?? null) : null;
    const slots = SLOTS.map(s => this.gearCell(u.gear[s], s, p?.from === 'gear' && p.key === s, () => { this.picked = { from: 'gear', key: s }; })).join('');
    const cells = Array.from({ length: BAG }, (_, i) => this.gearCell(u.bag[i] ?? null, null, p?.from === 'bag' && p.key === String(i), () => {
      const same = this.picked?.from === 'bag' && this.picked.key === String(i);
      if (same && u.bag[i]) this.wear(u, i); else this.picked = { from: 'bag', key: String(i) }; // 고른 것을 한 번 더 누르면 바로 바꿔 든다.
    })).join('');
    const stats: [string, string][] = [['피해', damageOf(c.state, u).toFixed(1)], ['체력', `${u.maxHp}`], ['피해 감소', `${Math.round(guardOf(u) * 100)}%`], ['이동', `${speedOf(c.state, u).toFixed(1)} m/s`], ['추위 막기', `${Math.round(warmOf(c.state, u) * 100)}%`], ['드는 양', `${carryMax(c.state, u)}`]];
    return `<div class="bagwin"><section><h3>입은 것</h3><div class="cells">${slots}</div><dl class="stats">${stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></section>
      <section><h3>가방 <small>${u.bag.length}/${BAG}</small></h3><div class="cells four">${cells}</div>${this.foods(c)}</section>
      <section class="detail">${gear ? this.gearDetail(gear, p!.from === 'bag' ? u.gear[ITEMS[gear.item].slot] : undefined) + (p!.from === 'bag' ? `<div class="two">${this.btn('바꿔 들기', () => this.wear(u, Number(p!.key)), { cls: 'go' })}${this.twice(`drop${p!.key}`, '버리기', '정말 버리기', () => { this.hook.send({ type: 'discard', unitId: u.id, index: Number(p!.key) }); this.picked = null; })}</div>` : '<p class="dim">벼림터에서 벼리면 더 좋아집니다.</p>') : '<p class="dim">장비를 누르면 수치를 견줘 볼 수 있습니다. 가방의 장비를 두 번 누르면 바로 바꿔 듭니다.</p>'}</section></div>`;
  }
  private wear(u: Unit, index: number): void {
    const g = u.bag[index];
    if (g && this.hook.send({ type: 'equip', unitId: u.id, index })) this.picked = { from: 'gear', key: ITEMS[g.item].slot };
  }
  private gearDetail(g: Gear, other?: Gear | null): string {
    const s = itemOf(g), lines = gearStats(g, other);
    return `<div class="item"><div class="big g${g.grade}">${itemIcon(g.item)}</div><div><b style="color:${gradeColor(g)}">${gearName(g)}</b><p class="dim">${GRADES[g.grade].name} ${SLOT_NAMES[s.slot]}, ${s.tier}단계</p></div></div>
      <ul class="lines">${lines.map(l => `<li><span>${l.name}</span><b>${l.text}</b>${l.diff === null ? '' : l.diff === 0 ? '<em>같음</em>' : `<em class="${l.diff > 0 ? 'good' : 'bad'}">${l.diff > 0 ? '▲' : '▼'} ${l.name === '피해' ? Math.abs(l.diff).toFixed(1) : l.name === '체력' ? Math.abs(l.diff).toFixed(0) : `${Math.round(Math.abs(l.diff) * 100)}%`}</em>`}</li>`).join('')}</ul>
      <p>${s.desc}</p>${other === undefined ? '' : `<p class="dim">지금: ${other ? `${GRADES[other.grade].name} ${gearName(other)}` : '없음'}</p>`}`;
  }
  private foods(c: Ctx): string {
    const u = c.hero, have = (Object.keys(DISHES) as DishId[]).filter(d => (u.dishes[d] ?? 0) > 0);
    const food = have.map(d => this.btn(`${dishIcon(d)}<span><b>${DISHES[d].name}</b> ×${u.dishes[d]}</span><small>${DISHES[d].desc}</small>`, () => this.hook.send({ type: 'eat', unitId: u.id, dish: d }), { cls: 'line' })).join('');
    return `<h3>먹을 것</h3><div class="foods">${this.btn(`${itemIcon('potion')}<span><b>물약</b> ×${u.potions}</span><small>체력을 ${Math.round(HERO.potionHeal * 100)}% 채움</small>`, () => this.hook.send({ type: 'drink', unitId: u.id }), { cls: 'line', off: u.potions < 1 })}${food || '<p class="dim">요리는 화덕에서 만듭니다.</p>'}</div>`;
  }

  // ---------- 건물 ----------

  private place(c: Ctx, b: Building): string {
    const done = b.progress >= 1, own = done ? PLACE_TABS[b.type] ?? [] : [], tabs = [...own, { id: 'info', name: '건물' }], key = `place:${b.type}`, tab = this.tab(key, tabs);
    const spec = BUILDINGS[b.type], craft = CRAFT_TABS.find(t => t.id === tab);
    const body = craft ? this.craft(c, craft.slots) : tab === 'refine' ? this.refine(c, b) : tab === 'supply' ? this.supply(c) : tab === 'temper' ? this.temper(c) : tab === 'cook' ? this.cook(c) : tab === 'market' ? this.market(c, b)
      : tab === 'hire' ? this.hire(c) : tab === 'ride' ? this.vehicles(c, b.type as 'stable' | 'siegeyard') : tab === 'job' ? this.jobs(c) : this.info(c, b);
    return this.head(spec.name, buildingIcon(b.type), tabs, tab, key, b.type === 'hall' ? '' : `<span class="note">${b.level}단계</span>`) + body;
  }
  /** 짓기, 올려 짓기, 허물기 */
  private info(c: Ctx, b: Building): string {
    const spec = BUILDINGS[b.type], done = b.progress >= 1, can = UPGRADE.types.includes(b.type), max = UPGRADE.max[c.civ.era], cost = upgradeCost(b.type, b.level + 1), up = b.upgrade !== null;
    const why = !done ? '다 지은 뒤에 올려 지을 수 있습니다' : up ? '올려 짓는 중입니다' : b.level >= 3 ? '가장 높은 단계입니다' : b.level >= max ? `'${ERA_NAMES[Math.min(LAST_ERA, c.civ.era + 1) as Era]}' 시대에 더 올려 지을 수 있습니다` : null;
    return `<div class="info"><section><p>${spec.desc}</p>${meter('체력', b.hp / b.maxHp, `${Math.ceil(b.hp)}/${Math.ceil(b.maxHp)}`)}${stageHtml(b, c.civ)}${done ? this.aimOf(c, b) : ''}${b.braceUntil > c.state.time ? `<p class="dim">버팀목: ${Math.ceil(b.braceUntil - c.state.time)}초 동안 피해 절반</p>` : ''}<p class="dim">${done && b.hp < b.maxHp ? '곁에서 E를 누르고 있으면 고칩니다.' : ''}</p></section>
      <section>${can ? `<h3>올려 짓기</h3><p>체력 +${Math.round(UPGRADE.hp * 100)}%, 하는 일 +${Math.round(UPGRADE.power * 100)}%</p>${why ? `<p class="dim">${why}</p>` : this.cost(c, cost)}${this.btn(`${uiIcon('up')} ${b.level + 1}단계로 올려 짓기`, () => this.hook.send({ type: 'upgrade', civId: c.civ.id, buildingId: b.id }), { cls: 'go', off: !!why || !canAfford(c.civ.stock, cost) })}` : '<p class="dim">올려 짓지 않는 건물입니다.</p>'}
      ${b.type === 'hall' ? '' : `<h3>허물기</h3><p class="dim">${isBig(b.type) && b.progress >= STAGES[0].upto ? '자재를 돌려받지 못합니다.' : '자재 절반을 돌려받습니다.'} 되돌릴 수 없습니다.</p>${this.twice(`raze${b.id}`, '허물기', '한 번 더 누르면 허뭅니다', () => { if (this.hook.send({ type: 'demolish', civId: c.civ.id, buildingId: b.id })) this.close(); })}`}</section></div>`;
  }

  /** 승리로 가는 건물이면 얼마나 왔고 다음에 무엇을 할지 보여 준다. */
  private aimOf(c: Ctx, b: Building): string {
    const kind = b.type === 'observatory' || b.type === 'launchpad' ? 'science' : b.type === 'wonder' || b.type === 'monument' || b.type === 'stage' ? 'culture' : null, v = kind && victories(c.state, c.civ.id).find(x => x.kind === kind);
    if (!v) return '';
    return `${meter(`${v.name} 승리`, v.share, `${Math.floor(v.share * 100)}%`)}<p>다음: ${v.need}</p>${this.finale(c, b)}${b.type === 'observatory' ? '<p class="dim">가까이 서서 <kbd>E</kbd>를 누르고 있으면 별을 더 빨리 읽습니다. 밤에는 더욱 빠릅니다.</p>' : ''}`;
  }

  /** 되돌릴 수 없는 마지막 버튼: 발사대의 발사 준비와 걸작의 온누리 잔치 */
  private finale(c: Ctx, b: Building): string {
    if (b.type === 'launchpad' && !launchProblem(c.state, c.civ.id)) return `<p>누르면 모두에게 알려지고 공방전이 열립니다. 발사대를 ${holdFor(c.state.time)}초 지키면 이깁니다.</p>${this.twice('launch', '발사 준비 시작하기', '한 번 더 누르면 시작합니다', () => { this.hook.send({ type: 'launch', civId: c.civ.id }); })}`;
    if (b.type !== 'wonder' || c.civ.feastHold !== undefined || c.civ.culture < cultureGoal(c.state.time)) return '';
    const why = feastProblem(c.state, c.civ.id, cultureGoal(c.state.time));
    return `<p>누르면 모두에게 알려지고 공방전이 열립니다. 이곳을 ${feastFor(c.state, c.civ.id)}초 지키면 이깁니다.</p>${this.cost(c, WORLD_FEAST)}${why ? `<p class="dim">${why}</p>` : this.twice('feast', '온누리 잔치 열기', '한 번 더 누르면 엽니다', () => { this.hook.send({ type: 'worldFeast', civId: c.civ.id }); })}`;
  }

  // ---------- 벼림터 ----------

  private refine(c: Ctx, b: Building): string {
    const size = [1, 5, 20], queue = b.queue.map((q, i) => { const r = RECIPES[q.good]; return `<li class="${q.wait > 0 ? 'now' : ''}">${this.btn(`${goodIcon(q.good)}<b>${GOOD_NAMES[q.good]}</b> ${q.left}개 <small>빼기</small>`, () => this.hook.send({ type: 'refine', unitId: c.hero.id, good: q.good, count: 0 }))}${q.wait > 0 ? `<i style="width:${Math.round(100 * (1 - Math.min(1, q.wait / r.seconds)))}%"></i>` : ''}</li>`; }).join('');
    return `<div class="row"><p class="dim">한 번에</p><div class="seg">${size.map(n => this.btn(`${n}개`, () => { this.count = n; }, { on: this.count === n })).join('')}</div><i class="gap"></i><ol class="queue" aria-label="가공 줄">${queue || '<li class="dim">가공 줄이 비어 있습니다</li>'}</ol></div>
      <div class="grid three">${MATERIALS.map((m, i) => {
        const r = RECIPES[m], lock = c.civ.era < r.era ? `'${ERA_NAMES[r.era]}' 시대부터` : !knows(c.civ, r.tech) ? `'${TECHS[r.tech].name}' 기술 필요` : null, total = Object.fromEntries(costEntries(r.cost).map(([g, n]) => [g, n * this.count]));
        return this.btn(`${goodIcon(m)}<span><b>${GOOD_NAMES[m]}</b> <small>가진 것 ${Math.floor(c.civ.stock[m])}</small></span>${lock ? `<span class="why">${uiIcon('lock')}${lock}</span>` : this.cost(c, total)}<small class="dim">${this.count}개에 ${Math.round(r.seconds * this.count)}초</small>`, () => this.hook.send({ type: 'refine', unitId: c.hero.id, good: m, count: this.count }), { cls: 'tile', off: !!lock || !canAfford(c.civ.stock, r.cost), n: i + 1 });
      }).join('')}</div>`;
  }
  private craft(c: Ctx, slots: Slot[]): string {
    const list = ITEM_IDS.filter(i => slots.includes(ITEMS[i].slot)), show = this.hovered && list.includes(this.hovered) ? this.hovered : list[0], s = ITEMS[show], odds = gradeOdds(c.state, c.hero, this.gem), full = c.hero.bag.length >= BAG;
    return `<div class="craft"><div class="grid three">${list.map((id, i) => {
      const it = specOfItem(id, c.civ.factionId), lock = itemLock(c.civ, id), cost = this.withGem(it.cost), worn = c.hero.gear[it.slot]?.item === id;
      return this.btn(`${itemIcon(id)}<span><b>${it.name}</b>${worn ? ' <small class="good">쓰는 중</small>' : ''}</span>${lock ? `<span class="why">${uiIcon('lock')}${lock}</span>` : this.cost(c, cost)}`, () => this.hook.send({ type: 'craft', unitId: c.hero.id, item: id, ...(this.gem ? { gem: true } : {}) }), { cls: 'tile', off: !!lock || full || !canAfford(c.civ.stock, cost), item: id, n: i + 1 });
    }).join('')}</div><aside class="detail">${this.gearDetail({ item: show, plus: 0, grade: 0, ...ownMark(c.state, c.civ.id, show) }, c.hero.gear[s.slot])}${s.weapon ? weaponNote(useOf(show, c.civ.factionId)) : ''}
      <h3>나올 등급</h3><div class="odds">${odds.map((o, g) => `<span style="--c:${GRADES[g as 0].color};flex-grow:${Math.max(0.12, o)}"><b>${Math.round(o * 100)}%</b><small>${GRADES[g as 0].name}</small></span>`).join('')}</div>
      <p class="dim">${c.hero.job === 'crafter' ? `장인 ${masteryView(c.hero, 'crafter').level}단계` : '장인이 만들면 더 좋은 등급이 나옵니다.'}</p>${this.btn(`${goodIcon('gem')} 별돌 하나 더 넣기 <small>가진 것 ${Math.floor(c.civ.stock.gem)}</small>`, () => { this.gem = !this.gem; }, { on: this.gem })}${full ? '<p class="bad">가방이 가득 찼습니다.</p>' : ''}</aside></div>`;
  }
  private withGem(cost: Cost): Cost { return this.gem ? { ...cost, gem: (cost.gem ?? 0) + 1 } : cost; }
  private supply(c: Ctx): string {
    const u = c.hero, fire = knows(c.civ, 'fire'), gun = knows(c.civ, 'gunpowder');
    const one = (item: 'potion' | 'ammo', name: string, have: string, desc: string, cost: Cost, lock: string | null, n: number) => this.btn(`${itemIcon(item)}<span><b>${name}</b> <small>${have}</small></span><small class="dim">${desc}</small>${lock ? `<span class="why">${uiIcon('lock')}${lock}</span>` : this.cost(c, cost)}`, () => this.hook.send({ type: 'craft', unitId: u.id, item }), { cls: 'tile', off: !!lock || !canAfford(c.civ.stock, cost), n });
    return `<div class="grid two-c">${one('potion', '물약', `${u.potions}/${HERO.potionMax}`, `체력을 ${Math.round(HERO.potionHeal * 100)}% 채웁니다. 싸우는 중에도 마십니다.`, POTION, fire ? null : `'${TECHS.fire.name}' 기술 필요`, 1)}${one('ammo', `총알 ${AMMO.count}발`, `${u.ammo}/${AMMO.max}`, '화승총에 씁니다.', AMMO.cost, gun ? null : `'${TECHS.gunpowder.name}' 기술 필요`, 2)}</div>`;
  }
  private temper(c: Ctx): string {
    const u = c.hero, list = SLOTS.filter(s => u.gear[s] && s !== 'charm');
    return `<p class="dim">입은 장비를 벼리면 한 번에 ${Math.round(TEMPER.power * 100)}%씩, 모두 ${TEMPER.max}번 좋아집니다.</p><div class="grid two-c">${list.map((s, i) => {
      const g = u.gear[s]!, end = g.plus >= TEMPER.max, cost = temperCost(g.item, g.plus);
      return this.btn(`${itemIcon(g.item)}<span><b style="color:${gradeColor(g)}">${gearName(g)}</b> <small>${SLOT_NAMES[s]}</small></span><span class="plus" aria-label="${g.plus}번 벼림">${'◆'.repeat(g.plus)}${'◇'.repeat(TEMPER.max - g.plus)}</span>${end ? '<span class="why">다 벼렸습니다</span>' : this.cost(c, cost)}`, () => this.hook.send({ type: 'temper', unitId: u.id, slot: s }), { cls: 'tile', off: end || !canAfford(c.civ.stock, cost), n: i + 1 });
    }).join('') || '<p>먼저 장비를 만들어 입으세요.</p>'}</div>`;
  }

  // ---------- 화덕, 장터, 수련터, 마구간 ----------

  private cook(c: Ctx): string {
    const u = c.hero, meal = u.meal && u.meal.until > c.state.time ? `${DISHES[u.meal.dish].name} 효과 ${clock(u.meal.until - c.state.time)} 남음` : '지금은 음식 효과가 없습니다';
    return `<div class="row"><p>배부름 <b>${Math.round(u.fed)}</b>, 온기 <b>${Math.round(u.warmth)}</b></p><p class="dim">${meal}. 새로 먹으면 바뀝니다.</p></div><div class="grid two-c">${(Object.keys(DISHES) as DishId[]).map((d, i) => {
      const s = DISHES[d], have = u.dishes[d] ?? 0, lock = c.civ.era < s.era ? `'${ERA_NAMES[s.era]}' 시대부터` : null;
      return `<div class="dish">${this.btn(`${dishIcon(d)}<span><b>${s.name}</b> <small>배부름 +${s.fed}, ${clock(s.seconds)}</small></span><small class="dim">${s.desc}</small>${lock ? `<span class="why">${uiIcon('lock')}${lock}</span>` : this.cost(c, s.cost)}`, () => this.hook.send({ type: 'cook', unitId: u.id, dish: d }), { cls: 'tile', off: !!lock || !canAfford(c.civ.stock, s.cost), n: i + 1 })}${this.btn(`먹기<small>${have}개</small>`, () => this.hook.send({ type: 'eat', unitId: u.id, dish: d }), { cls: 'eat', off: !have })}</div>`;
    }).join('')}</div>`;
  }
  private market(c: Ctx, b: Building): string {
    const goods = [...RAW, ...MATERIALS].filter(g => PRICES[g]);
    return `<div class="row"><p>${goodIcon('gold')} 금 <b>${Math.floor(c.civ.stock.gold)}</b></p><p class="dim">사면 오르고, 팔면 내립니다. 시간이 지나면 제자리로 돌아옵니다.</p></div><div class="market">${goods.map(g => {
      const { lot, buy, sell, trend } = marketPrice(c.civ, g, b), t = trend > 1.03 ? '▲' : trend < 0.97 ? '▼' : '';
      return `<div>${goodIcon(g)}<b>${GOOD_NAMES[g]}</b><small>${Math.floor(c.civ.stock[g])}</small><i class="${t === '▲' ? 'bad' : 'good'}">${t}</i>${this.btn(`${lot}개 사기 <b>${buy}금</b>`, () => this.hook.send({ type: 'trade', unitId: c.hero.id, good: g, buy: true }), { off: c.civ.stock.gold < buy })}${this.btn(`${lot}개 팔기 <b>${sell}금</b>`, () => this.hook.send({ type: 'trade', unitId: c.hero.id, good: g, buy: false }), { off: c.civ.stock[g] < lot })}</div>`;
    }).join('')}</div>`;
  }
  private hire(c: Ctx): string {
    const have = mercs(c.state, c.civ.id), slots = mercLimit(c.state, c.civ.id), keep = upkeepOf(c.state, c.civ.id);
    return `<div class="row"><p>용병 <b>${have.length}/${slots}</b></p><p>${goodIcon('gold')} 금 <b>${Math.floor(c.civ.stock.gold)}</b>, 1분마다 유지비 <b>${Math.round(keep * 10) / 10}</b></p><p class="dim">금이 떨어지면 떠납니다.</p></div><div class="grid two-c">${HIRABLE.map((k, i) => {
      const s = NPCS[k], price = mercPrice(c.civ, k), lock = c.civ.era < s.era ? `'${ERA_NAMES[s.era]}' 시대부터` : k === 'musketeer' && !knows(c.civ, 'gunpowder') ? `'${TECHS.gunpowder.name}' 기술 필요` : null;
      return this.btn(`${unitIcon(k)}<span><b>${s.name}</b> <small>${have.filter(u => u.kind === k).length}명</small></span><small class="dim">${s.desc}</small><small>체력 ${s.hp}, 피해 ${s.damage}, ${WEAPONS[s.weapon].name}</small>${lock ? `<span class="why">${uiIcon('lock')}${lock}</span>` : `<span class="cost"><span class="${c.civ.stock.gold < price ? 'short' : ''}">${goodIcon('gold')}<b>${price}</b></span><span class="dim">1분마다 ${s.upkeep}</span></span>`}`, () => this.hook.send({ type: 'hire', unitId: c.hero.id, kind: k }), { cls: 'tile', off: !!lock || have.length >= slots || c.civ.stock.gold < price, n: i + 1 });
    }).join('')}</div>`;
  }
  private vehicles(c: Ctx, at: 'stable' | 'siegeyard'): string {
    const list = (Object.keys(VEHICLES) as VehicleType[]).filter(v => VEHICLES[v].at === at);
    return `<p class="dim">만든 것은 건물 앞에 놓입니다. 곁에서 R을 눌러 타고 내립니다.</p><div class="grid two-c">${list.map((v, i) => {
      const s = VEHICLES[v], n = c.state.vehicles.filter(x => x.civId === c.civ.id && x.type === v).length, lock = knows(c.civ, s.tech) ? null : `'${TECHS[s.tech].name}' 기술 필요`;
      return this.btn(`${vehicleIcon(v)}<span><b>${s.name}</b> <small>${n}/${s.limit}</small></span><small class="dim">${s.desc}</small><small>체력 ${s.hp}, 빠르기 ${s.speed} m/s${s.damage ? `, 피해 ${s.damage}` : ''}</small>${lock ? `<span class="why">${uiIcon('lock')}${lock}</span>` : this.cost(c, s.cost)}`, () => this.hook.send({ type: 'makeVehicle', unitId: c.hero.id, vehicle: v }), { cls: 'tile', off: !!lock || n >= s.limit || !canAfford(c.civ.stock, s.cost), n: i + 1 });
    }).join('')}</div>`;
  }

  // ---------- 기술, 정책, 직업, 승리 ----------

  private tech(c: Ctx): string {
    const problem = eraProblem(c.state, c.civ), next = c.civ.era < LAST_ERA ? (c.civ.era + 1) as Era : null, spec = ERAS[c.civ.era], got = techsOf(c.civ, c.civ.era);
    // 지금 시대, 다음 시대, 지난 시대 순으로 놓아 배울 것이 먼저 보이게 한다.
    const near = (e: Era) => (e === c.civ.era ? 0 : e === c.civ.era + 1 ? 1 : e < c.civ.era ? 10 - e : 20 + e), cols = [...ERA_IDS].sort((a, b) => near(a) - near(b)).map(e => `<section class="era${e === c.civ.era ? ' now' : ''}${e > c.civ.era ? ' later' : ''}"><h3>${ERA_NAMES[e]}<small>${techsOf(c.civ, e)}/${TECH_IDS.filter(t => TECHS[t].era === e).length}</small></h3>${TECH_IDS.filter(t => TECHS[t].era === e).map(t => this.techTile(c, t)).join('')}</section>`).join('');
    const gate = next === null ? '<p>마지막 시대입니다. 승리 하나를 골라 마무리하세요.</p>' : `<div><b>'${ERA_NAMES[next]}' 시대 열기</b><p class="dim">이 시대의 기술 ${Math.min(got, spec.techs)}/${spec.techs}개</p></div>${this.cost(c, eraCost(c.state, c.civ))}${this.btn(problem ?? `'${ERA_NAMES[next]}' 시대 열기`, () => this.hook.send({ type: 'advanceEra', civId: c.civ.id }), { cls: 'go', off: !!problem })}`;
    return `<div class="techs">${cols}</div><footer class="gate">${gate}</footer>`;
  }
  private techTile(c: Ctx, t: TechId): string {
    const s = TECHS[t], done = knows(c.civ, t), price = techCost(c.civ, t, c.state.civs), idea = c.civ.insights.includes(t), later = s.era > c.civ.era;
    return this.btn(`${techIcon(t)}<span><b>${s.name}</b>${done ? '<small class="good">배움</small>' : `<small class="price${c.civ.knowledge < price ? ' short' : ''}">${price}${idea ? `<s>${s.cost}</s>` : ''}</small>`}</span><small>${s.desc}</small>${done ? '' : `<small class="hint${idea ? ' got' : ''}">${idea ? '깨달음! 40% 싸게' : `깨달음: ${s.hint}`}</small>`}`, () => this.hook.send({ type: 'learn', civId: c.civ.id, tech: t }), { cls: `techtile${done ? ' done' : ''}`, off: done || later || c.civ.knowledge < price });
  }
  private policy(c: Ctx): string {
    const wait = c.civ.policyAt - c.state.time;
    return `<p class="dim">문명이 힘을 쏟는 방향입니다. ${wait > 0 ? `${clock(wait)} 뒤에 바꿀 수 있습니다.` : '바꾸면 3분 동안 다시 바꿀 수 없습니다.'}</p><div class="grid two-c">${(Object.keys(POLICIES) as Policy[]).map((p, i) => this.btn(`<span><b>${POLICIES[p].name}</b></span><small>${POLICIES[p].desc}</small>`, () => this.hook.send({ type: 'setPolicy', civId: c.civ.id, policy: p }), { cls: 'tile plain', on: c.civ.policy === p, off: wait > 0 && c.civ.policy !== p, n: i + 1 })).join('')}</div>`;
  }
  private jobs(c: Ctx): string {
    const u = c.hero, hall = c.state.buildings.find(b => b.civId === c.civ.id && b.type === 'hall'), near = !!hall && gap(hall, u.pos) < HERO.near + 6;
    return `<p class="dim">${near ? '직업은 언제든 바꿀 수 있고, 쌓은 숙련은 그대로 남습니다.' : '직업은 화톳마루 가까이에서 바꿉니다.'}</p><div class="jobs">${(Object.keys(JOBS) as Job[]).map((j, i) => {
      const m = masteryView(u, j), on = u.job === j, skills = skillsFor(j, weaponOf(u));
      return `<article class="${on ? 'now' : ''}">${jobIcon(j)}<h3>${JOBS[j].name} <small>${m.level}단계</small></h3>${meter('숙련', m.part, m.left ? `${m.left} 남음` : '끝까지 익힘')}<p>${JOBS[j].desc}</p><ul>${skills.map((s, k) => `<li class="${m.level < SKILL_LEVEL[k] ? 'off' : ''}">${skillIcon(s)}<span><b>${SKILLS[s].name}</b><small>${m.level < SKILL_LEVEL[k] ? `숙련 ${SKILL_LEVEL[k]}단계부터` : SKILLS[s].desc}</small></span></li>`).join('')}</ul>${on ? '<p class="good">지금 직업</p>' : this.btn('이 직업으로', () => this.hook.send({ type: 'setJob', unitId: u.id, job: j }), { cls: 'go', off: !near, n: i + 1 })}</article>`;
    }).join('')}</div>${u.job === 'soldier' ? '' : `<p class="dim">전사의 스킬은 든 무기(${WEAPONS[weaponOf(u)].name})에 따라 바뀝니다.</p>`}`;
  }
  private victory(c: Ctx): string {
    const civs = c.state.civs.filter(x => !x.wild), views = civs.map(x => victories(c.state, x.id));
    return `<p class="dim">넷 가운데 하나를 먼저 이루면 이깁니다. 시간이 끝나면 하나에 가장 가까이 간 쪽이 이깁니다.</p><div class="wins">${views[0].map((v, i) => `<article><h3>${v.name}</h3>${winSteps(views[c.civ.id][i])}${civs.map((x, k) => { const f = FACTIONS[x.factionId], s = views[k][i].share; return `<div class="race${x.id === c.civ.id ? ' me' : ''}"><span>${x.id === c.civ.id ? '우리' : f.name}</span><div><i style="width:${(s * 100).toFixed(1)}%;background:${f.color}"></i></div><b>${Math.floor(s * 100)}%</b></div>`; }).join('')}</article>`).join('')}</div><p class="dim">우리 땅 ${landTiles(c.state, c.civ.id)}칸, 터전 승리에는 ${Math.ceil(landOf(c.state).livableCount * landGoal(c.state.time))}칸이 필요합니다.</p>`;
  }

  // ---------- 짓기 ----------

  private build(c: Ctx): string {
    const tabs = BUILD_GROUPS.map(g => ({ id: g.id, name: g.name })), tab = this.tab('build', tabs), land = landTiles(c.state, c.civ.id);
    return this.head(TITLES.build, uiIcon('auto'), tabs, tab, 'build') + `<div class="grid four">${BUILD_GROUPS.find(g => g.id === tab)!.list.map((t, i) => {
      const s = BUILDINGS[t], lock = buildingLock(c.state, c.civ.id, t), n = ownCount(c.state, c.civ.id, t), max = buildingLimit(t, c.civ.era, land) + extraLimit(c.civ, t), start = Object.fromEntries(costEntries(s.cost).map(([g, v]) => [g, v * STAGES[0].mats]));
      return this.btn(`${buildingIcon(t)}<span><b>${s.name}</b> <small>${max === Infinity ? n || '' : `${n}/${max}`}</small></span><small class="dim">${s.desc}</small>${lock ? `<span class="why">${uiIcon('lock')}${shortLock(lock)}</span>` : this.cost(c, s.cost)}`, () => this.hook.pick(t), { cls: 'tile', off: !!lock || !canAfford(c.civ.stock, start), n: i + 1 });
    }).join('')}</div><p class="dim">자재가 처음 ${Math.round(STAGES[0].mats * 100)}%만 있어도 터를 닦을 수 있습니다. 나머지는 단계마다 들어갑니다.</p>`;
  }
}

/** 거쳐야 할 일들과 지금 할 일. 마지막 버티기에 들어가면 남은 시간도 보인다. */
function winSteps(v: { need: string; steps?: { text: string; done: boolean }[]; left?: number }): string {
  return `${v.steps?.length ? `<ol>${v.steps.map(s => `<li class="${s.done ? 'done' : ''}">${s.text}</li>`).join('')}</ol>` : ''}<p>${v.need}${v.left === undefined ? '' : ` <b>${clock(v.left)}</b>`}</p>`;
}
/** 메뉴에서는 이유를 짧게 줄인다. */
const shortLock = (text: string): string => text.replace(/ (기술을 먼저 배워야 합니다)$/, ' 기술 필요').replace('시대부터 지을 수 있습니다', '시대부터').replace(/^.*?은\(는\) 지금 /, '지금은 ').replace('까지 지을 수 있습니다', '까지');
const weaponNote = (s: WeaponSpec): string => { return `<p class="dim">${s.range ? `사거리 ${s.range}m${s.reload ? `, 다시 재는 데 ${s.reload}초` : ''}` : `닿는 거리 ${s.reach}m, 연속 ${s.combo.length}번, 막으면 피해 ${Math.round(s.guard * 100)}% 감소`}</p>`; };
export const meter = (name: string, part: number, text: string): string => `<div class="meter"><span>${name}</span><div><i style="width:${(Math.min(1, Math.max(0, part)) * 100).toFixed(1)}%"></i></div><b>${text}</b></div>`;

/** 네 단계 공사 상태와 모자란 자재 */
export function stageHtml(b: Building, civ: Civ): string {
  if (b.progress >= 1) return b.upgrade === null ? '' : meter('올려 짓기', b.upgrade, `${Math.round(b.upgrade * 100)}%`);
  const now = stageOf(b), spec = BUILDINGS[b.type], s = STAGES[now];
  const track = STAGES.map((x, i) => { const from = i ? STAGES[i - 1].upto : 0, part = Math.min(1, Math.max(0, (b.progress - from) / (x.upto - from))); return `<li class="${i < now ? 'done' : i === now ? 'now' : ''}"><div><i style="width:${(part * 100).toFixed(0)}%"></i></div><span>${x.name}</span></li>`; }).join('');
  const wait = costEntries(spec.cost).map(([g, n]) => ({ g: g as Good, left: Math.ceil(n * s.mats - (b.delivered[g] ?? 0) - 1e-6), have: civ.stock[g] })).filter(x => x.left > 0);
  const short = wait.filter(x => x.have < x.left);
  return `<ol class="stages">${track}</ol>${short.length ? `<p class="bad">이 단계에 ${short.map(x => `${GOOD_NAMES[x.g]} ${Math.ceil(x.left - x.have)}`).join(', ')} 더 필요</p>` : ''}`;
}
