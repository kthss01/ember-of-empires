import './bag.css';
import { itemOf, useOf } from '../sim/arms';
import { BELT, bagSize, changeWait, chestNear, chestSize, CHEST, growProblem, kindOf, marketNear, meltGain, meltSum, nextBag, outdatedIn, buyProblem, slotKind, spotFor, STALL, stallPrice, traderGold, unstashProblem, WEAR_SLOTS, wornAt } from '../sim/bag';
import { FACTIONS, HERO } from '../sim/config';
import { costEntries, GOOD_NAMES } from '../sim/goods';
import { BOMBS, DISHES, gearWorth, GRADES, ITEMS, SLOT_NAMES } from '../sim/items';
import { PERKS } from '../sim/perks';
import { carryMax, damageOf, guardOf, speedOf, warmOf } from '../sim/stats';
import type { BeltId, Civ, Command, Cost, DishId, GameState, Gear, LookId, LookPart, StallItem, Unit, WearSlot } from '../sim/types';
import { knows } from '../sim/techs';
import { canAfford } from '../sim/territory';
import { dyeProblem, hasLook, LOOK_IDS, LOOK_PARTS, LOOKS } from '../sim/wardrobe';
import type { Portrait } from '../render/portrait';
import type { Tools } from './cards-window';
import { clock } from './dom';
import { dishIcon, goodIcon, jobIcon, uiIcon } from './icons';
import { ghostArt, itemArt } from './item-art';
import { gearName, gearStats, gradeColor, quickDish } from './read';

// 가방, 옷장, 보관함, 장비 장터. 네 화면이 같은 칸과 같은 견주기 판을 쓴다.
// 누르면 고르고, 한 번 더 누르거나 오른쪽 단추를 누르면 바로 걸치거나 옮긴다. 끌어 놓아도 된다.

export const SPOT_NAMES: Record<WearSlot, string> = { ...SLOT_NAMES, weapon: '무기', spare: '둘째 무기' };
export type BagPage = 'gear' | 'look' | 'chest' | 'stall';
interface Pos { x: number; y: number }

// ---------- 어디에서나 쓰는 조각 ----------

const pct = (v: number) => `${Math.round(v * 100)}%`;
/** 칸 하나의 속. 등급은 테두리와 귀퉁이의 홈, 단계는 왼쪽 위의 숫자로 보인다. */
export const gearFace = (g: Gear): string => `${itemArt(g.item)}<i class="pips" aria-hidden="true"></i>${ITEMS[g.item].slot === 'charm' ? '' : `<i class="tier">${ITEMS[g.item].tier}</i>`}${g.plus ? `<u>+${g.plus}</u>` : ''}${g.lock ? `<i class="locked">${uiIcon('lock')}</i>` : ''}`;
export const gearLabel = (g: Gear): string => `${GRADES[g.grade].name} ${gearName(g)}`;
export const costHtml = (stock: Civ['stock'] | null, cost: Cost): string => `<span class="cost">${costEntries(cost).map(([k, n]) => `<span class="${stock && stock[k] < n ? 'short' : ''}">${goodIcon(k)}<span>${GOOD_NAMES[k]}</span> <b>${n}</b></span>`).join('')}</span>`;
/** 걸칠 자리의 것보다 나은가. 단계가 아니라 등급과 벼린 것까지 친 값으로 견준다. */
export const betterThan = (g: Gear, now: Gear | null): boolean => !now || gearWorth(g) > gearWorth(now) * 1.001;
/** 이름, 등급, 수치, 덤. other를 주면 오르내림을 함께 보인다. */
export function gearCard(g: Gear, other?: Gear | null, vs = ''): string {
  const s = itemOf(g), kind = s.weapon ? `${useOf(g.item, g.own).name}` : SLOT_NAMES[s.slot], amount = (l: ReturnType<typeof gearStats>[number]) => (l.share ? pct(Math.abs(l.diff!)) : Math.abs(l.diff!).toFixed(l.name === '체력' ? 0 : 1));
  const w = s.weapon ? useOf(g.item, g.own) : null;
  return `<div class="item"><div class="cell big g${g.grade}">${gearFace(g)}</div><div><b class="name" style="color:${gradeColor(g)}">${gearName(g)}</b><p class="dim">${GRADES[g.grade].name} ${kind}${s.slot === 'charm' ? '' : ` ${s.tier}단계`}${g.by ? `<br>${g.by}이(가) 만듦` : ''}</p></div></div>
    <ul class="lines">${gearStats(g, other).map(l => `<li><span>${l.name}</span><b>${l.text}</b>${l.diff === null ? '' : l.diff === 0 ? '<em>=</em>' : `<em class="${l.diff > 0 ? 'good' : 'bad'}">${l.diff > 0 ? '▲' : '▼'} ${amount(l)}</em>`}</li>`).join('')}</ul>
    ${g.perks?.length ? `<ul class="perks">${g.perks.map(p => `<li><b>${PERKS[p].name}</b> ${PERKS[p].desc}</li>`).join('')}</ul>` : ''}
    <p class="gearabout">${s.desc}${w ? `<br><span class="dim">${w.range ? `사거리 ${w.range}m${w.mag ? `, 한 번에 ${w.mag}발${g.load === undefined || g.load >= w.mag ? '' : `(지금 ${g.load}발)`}, ${w.each ? `하나 채우는 데 ${w.each}초` : `탄창을 가는 데 ${w.reload}초`}` : w.reload ? `, 다시 재는 데 ${w.reload}초` : ''}` : `닿는 거리 ${w.reach}m, 연속 ${w.combo.length}번${w.slip ? `, 막는 대신 ${w.slip.seconds}초 동안 흘려 냄` : ''}${w.toss ? `, ${w.toss.range}m까지 던짐` : ''}`}</span>` : ''}</p>${vs}`;
}

export class BagView {
  private sel: number | null = null;
  private slotSel: WearSlot | null = null;
  private beltSel: number | null = null;
  private over: number | null = null;
  private lookOver: LookId | null = null;
  private part: LookPart = 'body';
  private melting: Set<number> | null = null;
  private drag: { id: number; from: Pos; ghost: HTMLElement | null } | null = null;
  private swallow = false;
  private known = new Set<number>();
  private fresh = new Set<number>();
  private price = 1;
  private sure = 0;
  private portrait: Portrait | null = null;
  private loading = false;
  private now: { state: GameState; hero: Unit } | null = null;
  private page: BagPage = 'gear';

  constructor(private root: HTMLElement, private redraw: () => void, private send: (cmd: Command) => boolean) {
    const id = (e: Event, key: string) => (e.target instanceof Element ? e.target.closest<HTMLElement>(`[data-${key}]`)?.dataset[key] : undefined);
    for (const type of ['pointerover', 'focusin'] as const) root.addEventListener(type, e => {
      const g = id(e, 'gear'), l = id(e, 'look') ?? null, n = g === undefined ? null : Number(g);
      if (n === this.over && l === this.lookOver) return;
      this.over = n; this.lookOver = l; if (n !== null) this.fresh.delete(n);
      this.redraw();
    });
    root.addEventListener('pointerleave', () => { if (this.over !== null || this.lookOver) { this.over = this.lookOver = null; this.redraw(); } });
    root.addEventListener('contextmenu', e => { const g = id(e, 'gear'); if (g === undefined) return; e.preventDefault(); this.act(Number(g)); this.redraw(); });
    root.addEventListener('pointerdown', e => { const g = id(e, 'gear'); this.swallow = false; if (g !== undefined && e.button === 0 && !this.melting) this.drag = { id: Number(g), from: { x: e.clientX, y: e.clientY }, ghost: null }; });
    addEventListener('pointermove', e => {
      const d = this.drag, g = d && this.find(d.id);
      if (!d || !g) return;
      if (!d.ghost) {
        if (Math.abs(e.clientX - d.from.x) + Math.abs(e.clientY - d.from.y) < 7) return;
        d.ghost = document.createElement('div'); d.ghost.className = `dragging cell g${g.grade}`; d.ghost.innerHTML = gearFace(g); document.body.append(d.ghost); this.redraw();
      }
      d.ghost.style.translate = `${e.clientX}px ${e.clientY}px`;
    });
    addEventListener('pointerup', e => {
      const d = this.drag; this.drag = null;
      if (!d?.ghost) return;
      d.ghost.remove(); this.swallow = true;
      const to = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-drop]')?.dataset.drop;
      if (to && this.now) this.drop(d.id, to);
      this.redraw();
    });
    addEventListener('pointercancel', () => { this.drag?.ghost?.remove(); this.drag = null; });
    // 끌어 놓은 손을 뗄 때 생기는 누르기는 고르기로 치지 않는다.
    root.addEventListener('click', e => { if (this.swallow) { this.swallow = false; e.stopImmediatePropagation(); e.preventDefault(); } }, { capture: true });
  }

  /** 아직 살펴보지 않은 새 장비의 수 */
  get news(): number { return this.fresh.size; }
  /** 다른 창에서 이미 본 장비 */
  seen(id: number): void { this.known.add(id); this.fresh.delete(id); }
  /** 새로 들어온 장비에 표시를 붙인다. 창이 닫혀 있을 때도 부른다. */
  watch(hero: Unit, first: boolean): void {
    if (first) { this.known.clear(); this.fresh.clear(); this.reset(); }
    for (const g of hero.bag) if (g.id !== undefined && !this.known.has(g.id)) { this.known.add(g.id); if (!first && !this.sent.delete(g.id)) this.fresh.add(g.id); }
    for (const at of WEAR_SLOTS) { const g = wornAt(hero, at); if (g?.id !== undefined) this.known.add(g.id); }
    for (const id of this.fresh) if (!hero.bag.some(g => g.id === id)) this.fresh.delete(id);
  }
  /** 내가 직접 옮긴 것은 새것으로 치지 않는다. */
  private sent = new Set<number>();
  reset(): void { this.sel = this.slotSel = this.beltSel = this.over = this.lookOver = null; this.melting = null; this.drag?.ghost?.remove(); this.drag = null; }

  // ---------- 찾기와 옮기기 ----------

  private find(id: number): Gear | null {
    const u = this.now?.hero, c = this.now?.state.civs;
    if (!u || !c) return null;
    return u.bag.find(g => g.id === id) ?? WEAR_SLOTS.map(at => wornAt(u, at)).find(g => g?.id === id) ?? c[u.civId].chest?.find(g => g.id === id) ?? c.flatMap(x => x.stall ?? []).find(x => x.gear.id === id)?.gear ?? null;
  }
  private place(id: number): 'bag' | WearSlot | 'chest' | 'stall' | null {
    const u = this.now?.hero;
    if (!u) return null;
    if (u.bag.some(g => g.id === id)) return 'bag';
    return WEAR_SLOTS.find(at => wornAt(u, at)?.id === id) ?? (this.now!.state.civs[u.civId].chest?.some(g => g.id === id) ? 'chest' : this.find(id) ? 'stall' : null);
  }
  private cmd(c: Record<string, unknown>): boolean { return this.send({ unitId: this.now!.hero.id, ...c } as unknown as Command); }
  /** 가장 자연스러운 일 하나: 가방이면 걸치거나(보관함 앞에서는 맡기거나), 걸친 것이면 벗고, 보관함이면 꺼낸다. */
  private act(id: number, slot?: WearSlot): void {
    const at = this.place(id), g = this.find(id);
    if (!at || !g) return;
    if (at === 'chest') this.cmd({ type: 'unstash', id });
    else if (at === 'stall') this.buy(id);
    else if (at !== 'bag') { this.sent.add(id); if (!this.cmd({ type: 'unequip', slot: at })) this.sent.delete(id); }
    else if (this.page === 'chest') this.cmd({ type: 'stash', ids: [id] });
    else if (this.page === 'stall') this.cmd({ type: 'sell', id, price: this.price });
    else this.wear(id, slot);
  }
  private wear(id: number, slot?: WearSlot): void {
    const u = this.now!.hero, g = this.find(id)!, to = slot ?? spotFor(u, g), old = wornAt(u, to)?.id;
    if (old !== undefined) this.sent.add(old);
    this.cmd({ type: 'equip', index: 0, id, slot: to });
  }
  private buy(id: number): void { const c = this.now!.state.civs.find(x => x.stall?.some(s => s.gear.id === id)); if (c) this.cmd({ type: 'buyGear', civ: c.id, id }); }
  private drop(id: number, to: string): void {
    const [what, key] = to.split(':'), at = this.place(id);
    if (what === 'cell') {
      if (at === 'bag') this.cmd({ type: 'arrange', id, cell: Number(key) });
      else if (at === 'chest') this.cmd({ type: 'unstash', id });
      else if (at === 'stall') this.buy(id);
      else if (at) { this.sent.add(id); this.cmd({ type: 'unequip', slot: at, cell: Number(key) }); }
    } else if (what === 'wear') {
      if (at === 'bag') this.wear(id, key as WearSlot);
      else if ((at === 'weapon' && key === 'spare') || (at === 'spare' && key === 'weapon')) this.cmd({ type: 'swapArms' });
    } else if (what === 'chest' && at === 'bag') this.cmd({ type: 'stash', ids: [id] });
    else if (what === 'stall' && at === 'bag') this.cmd({ type: 'sell', id, price: this.price });
    this.sel = id;
  }
  /** 창이 열려 있을 때의 키. 처리했으면 true */
  key(code: string, page: BagPage | null): boolean {
    if (!page || !this.now || page === 'look') return false;
    const id = this.over ?? this.sel, g = id === null ? null : this.find(id), at = id === null ? null : this.place(id);
    if (code === 'KeyR' && page === 'gear') { this.cmd({ type: 'tidy' }); this.redraw(); return true; }
    if (code === 'KeyL' && g && at && at !== 'chest' && at !== 'stall') { this.cmd({ type: 'lock', id: g.id, on: !g.lock }); this.redraw(); return true; }
    return false;
  }

  // ---------- 그리기 ----------

  render(state: GameState, hero: Unit, t: Tools, page: BagPage): string {
    if (page !== this.page) this.reset();
    this.now = { state, hero }; this.page = page;
    if (this.sel !== null && !this.find(this.sel)) this.sel = null;
    return page === 'gear' ? this.gear(state, hero, t) : page === 'look' ? this.looks(state, hero, t) : page === 'chest' ? this.chest(state, hero, t) : this.stall(state, hero, t);
  }
  private cell(t: Tools, g: Gear | null, o: { drop?: string; slot?: WearSlot; tag?: string; note?: string } = {}): string {
    const id = g?.id, moving = this.drag?.ghost && this.drag.id, held = moving ? this.find(moving) : null, fits = !!held && !!o.slot && slotKind(o.slot) === ITEMS[held.item].slot;
    const cls = ['cell', g ? `g${g.grade}` : 'none', fits ? 'fits' : '', moving && moving === id ? 'lifted' : '', id !== undefined && this.fresh.has(id) ? 'new' : '', id !== undefined && this.melting?.has(id) ? 'doomed' : ''].filter(Boolean).join(' ');
    const label = `${o.slot ? `${SPOT_NAMES[o.slot]}: ` : ''}${g ? gearLabel(g) : '비어 있음'}`;
    return t.btn(`${g ? gearFace(g) : o.slot ? ghostArt(o.slot) : ''}${o.tag ? `<kbd>${o.tag}</kbd>` : ''}${o.note ?? ''}`, () => {
      this.beltSel = null; this.slotSel = o.slot ?? null;
      if (id === undefined) { this.sel = null; return; }
      this.fresh.delete(id);
      if (this.melting && o.drop?.startsWith('cell')) { if (!g!.lock) { if (!this.melting.delete(id)) this.melting.add(id); } return; }
      if (this.sel === id) this.act(id); else this.sel = id;
    }, { cls, on: id !== undefined && this.sel === id, label, data: `${id === undefined ? '' : ` data-gear="${id}"`}${o.drop ? ` data-drop="${o.drop}"` : ''}` });
  }
  private worn(t: Tools, u: Unit, at: WearSlot, tag = ''): string { return `<div class="spot">${this.cell(t, wornAt(u, at), { drop: `wear:${at}`, slot: at, tag })}<small>${at === 'weapon' ? '손에 듦' : at === 'spare' ? '둘째' : SLOT_NAMES[at]}</small></div>`; }
  private grid(t: Tools, u: Unit): string { return `<div class="cells four bagcells">${Array.from({ length: bagSize(u) }, (_, i) => this.cell(t, this.bagCell(u, i), { drop: `cell:${i}`, note: this.mark(u, i) })).join('')}</div>`; }

  private bagCell(u: Unit, i: number): Gear | null { return u.bag.find(g => g.cell === i) ?? null; }
  /** 지금 걸친 것보다 나으면 화살표를 붙인다. */
  private mark(u: Unit, i: number): string {
    const g = this.bagCell(u, i), now = g && wornAt(u, spotFor(u, g));
    return g && ITEMS[g.item].slot !== 'charm' && betterThan(g, now) ? '<i class="better" aria-label="지금 것보다 좋음">▲</i>' : '';
  }

  private gear(state: GameState, u: Unit, t: Tools): string {
    const civ = state.civs[u.civId], old = outdatedIn(u), next = nextBag(u), grow = growProblem(state, u);
    const stats: [string, string][] = [['피해', damageOf(state, u).toFixed(1)], ['체력', `${u.maxHp}`], ['피해 감소', pct(guardOf(u))], ['이동', `${speedOf(state, u).toFixed(1)}m/s`], ['추위 막기', pct(warmOf(state, u))], ['드는 양', `${carryMax(state, u)}`]];
    const doll = `<section class="doll"><div class="slotcol">${(['head', 'body', 'feet', 'cloak'] as const).map(s => this.worn(t, u, s)).join('')}</div>
      <div class="me" data-keep="portrait"></div>
      <div class="slotcol">${this.worn(t, u, 'weapon')}${this.worn(t, u, 'spare', 'Q')}${this.worn(t, u, 'charm')}${this.worn(t, u, 'charm2')}</div>
      <div class="toolrow">${(['axe', 'pick', 'hammer'] as const).map(s => this.worn(t, u, s)).join('')}</div>
      <dl class="stats">${stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></section>`;
    const bag = `<section class="sack"><div class="row"><h3>가방 <small>${u.bag.length}/${bagSize(u)}</small></h3>${this.melting ? '' : `${t.btn('<kbd>R</kbd> 가지런히', () => this.cmd({ type: 'tidy' }), { cls: 'quiet' })}${t.btn('녹이기', () => { this.melting = new Set(old.map(g => g.id!)); this.sel = this.beltSel = this.slotSel = null; }, { cls: 'quiet', off: !u.bag.length })}`}</div>${this.grid(t, u)}
      ${next && !this.melting ? t.btn(`${uiIcon('up')}<span>${next.cells}칸으로 키우기</span>${grow && canAfford(civ.stock, next.cost) ? `<small>${grow}</small>` : costHtml(civ.stock, next.cost)}`, () => this.cmd({ type: 'growBag' }), { cls: 'line grow', off: !!grow, label: `${next.cells}칸으로 키우기` }) : ''}
      <div class="belt" aria-label="빠른 칸">${(u.belt ?? BELT).map((b, i) => this.beltCell(t, u, b, i)).join('')}</div></section>`;
    return `<div class="bagw">${doll}${bag}<section class="detail">${this.side(state, u, t)}</section></div>`;
  }
  private beltCell(t: Tools, u: Unit, b: BeltId | null, i: number): string {
    const dish = dishAt(u, b), n = beltCount(u, b);
    return t.btn(`${b === 'stone' ? itemArt('pebble') : b === 'potion' || b === 'bomb' ? itemArt(b) : b ? dishIcon(dish ?? 'stew') : ''}<kbd>${i + 4}</kbd>${b && b !== 'stone' ? `<b>${n}</b>` : ''}`, () => { this.beltSel = i; this.sel = null; this.slotSel = null; }, { cls: `cell${b ? '' : ' none'}${b && !n ? ' out' : ''}`, on: this.beltSel === i, label: `빠른 칸 ${i + 4}: ${beltName(b)}` });
  }
  /** 오른쪽 판. 올려다본 것, 고른 것, 빠른 칸, 아무것도 없을 때의 길잡이 차례 */
  private side(state: GameState, u: Unit, t: Tools): string {
    if (this.melting) return this.meltSide(u, t);
    const id = this.over ?? this.sel, g = id === null ? null : this.find(id), at = id === null ? null : this.place(id);
    if (g && at) return this.about(state, u, t, g, at);
    if (this.beltSel !== null) return this.beltSide(state, u, t, this.beltSel);
    const wait = changeWait(state, u), old = outdatedIn(u).length;
    return `<h3>${this.slotSel && !wornAt(u, this.slotSel) ? `${SPOT_NAMES[this.slotSel]} 자리가 비었습니다` : '장비 살펴보기'}</h3>
      ${this.slotSel && !wornAt(u, this.slotSel) ? `<p>${this.slotSel === 'spare' ? '손에 든 것과 다른 종류의 무기를 가방에서 끌어 놓으면 <kbd>Q</kbd>로 맞바꿀 수 있습니다.' : '벼림터에서 만들거나 야만인에게서 얻습니다.'}</p>` : `<ul class="tips"><li>올려 보면 지금 것과 견줍니다</li><li>두 번 누르거나 오른쪽 단추로 걸칩니다</li><li>끌어서 자리를 옮깁니다</li><li><kbd>L</kbd> 잠그면 녹거나 팔리지 않습니다</li></ul>`}
      ${wait > 0 ? `<p class="bad">싸움에서 벗어나 ${Math.ceil(wait)}초 뒤에 갈아입을 수 있습니다.</p>` : ''}
      ${old ? `<p class="dim">지금 것보다 나을 데가 없는 헌것이 ${old}개 있습니다.</p>` : ''}
      ${t.btn(`<i class="tick" aria-hidden="true"></i>새것을 걸치면 헌것은 녹이기`, () => this.cmd({ type: 'keepOld', on: !u.keepOld }), { cls: 'check', on: !u.keepOld })}`;
  }
  private about(state: GameState, u: Unit, t: Tools, g: Gear, at: 'bag' | WearSlot | 'chest' | 'stall'): string {
    const id = g.id!, loose = at === 'bag' || at === 'chest' || at === 'stall', to = loose ? spotFor(u, g) : null, other = to ? wornAt(u, to) : undefined;
    const vs = to ? `<p class="vs dim">${other ? `지금 ${to === 'spare' ? '둘째 무기' : '것'}: ${gearLabel(other)}${ITEMS[g.item].weapon && kindOf(other) !== kindOf(g) ? ' (쓰는 법이 다릅니다)' : ''}` : `${SPOT_NAMES[to]} 자리가 비어 있습니다`}</p>` : '';
    return gearCard(g, to ? other : undefined, vs) + (this.over !== null && this.over !== this.sel ? '<p class="dim hint">누르면 고릅니다</p>' : this.actions(state, u, t, g, at, id, to));
  }
  private actions(state: GameState, u: Unit, t: Tools, g: Gear, at: 'bag' | WearSlot | 'chest' | 'stall', id: number, to: WearSlot | null): string {
    const wait = changeWait(state, u), lock = t.btn(g.lock ? '풀기 <kbd>L</kbd>' : '잠그기 <kbd>L</kbd>', () => this.cmd({ type: 'lock', id, on: !g.lock }), { on: !!g.lock });
    if (at === 'chest') { const why = unstashProblem(state, u, this.find(id)!); return `${why ? `<p class="bad">${why}</p>` : ''}<div class="acts">${t.btn('꺼내기', () => this.cmd({ type: 'unstash', id }), { cls: 'go', off: !!why })}</div>`; }
    if (at === 'stall') return this.stallAct(state, u, t, id);
    if (this.page === 'chest') return `<div class="acts">${t.btn('맡기기', () => this.cmd({ type: 'stash', ids: [id] }), { cls: 'go', off: !!g.lock })}${lock}</div>`;
    if (this.page === 'stall') return this.sellAct(state, u, t, g);
    if (at !== 'bag') return `<div class="acts">${t.btn('벗기', () => { this.sent.add(id); this.cmd({ type: 'unequip', slot: at }); }, { off: wait > 0 || u.bag.length >= bagSize(u) })}${lock}</div>`;
    const sure = this.sure > performance.now(), weapon = ITEMS[g.item].slot === 'weapon', charm = ITEMS[g.item].slot === 'charm', else_ = weapon ? (to === 'weapon' ? 'spare' : 'weapon') : charm ? (to === 'charm' ? 'charm2' : 'charm') : null;
    return `${wait > 0 ? `<p class="bad">${Math.ceil(wait)}초 뒤에 갈아입을 수 있습니다</p>` : ''}<div class="acts">${t.btn(to === 'spare' ? '둘째로 차기' : weapon ? '손에 들기' : '걸치기', () => this.wear(id, to!), { cls: 'go', off: wait > 0 })}${else_ ? t.btn(else_ === 'spare' ? '둘째로 차기' : else_ === 'weapon' ? '손에 들기' : '다른 자리에', () => this.wear(id, else_), { off: wait > 0 }) : ''}${lock}${t.btn(sure ? '정말 녹이기' : '녹이기', () => { if (sure) { this.sure = 0; this.cmd({ type: 'melt', ids: [id] }); } else this.sure = performance.now() + 4000; }, { cls: sure ? 'danger' : '', off: !!g.lock })}</div>${sure ? `<p class="dim">돌려받는 것</p>${costHtml(null, meltGain(g))}` : ''}`;
  }
  private meltSide(u: Unit, t: Tools): string {
    const list = u.bag.filter(g => this.melting!.has(g.id!) && !g.lock), old = outdatedIn(u);
    return `<h3>녹이기 <small>${list.length}개 고름</small></h3><p class="dim">가방에서 녹일 것을 누르세요. 재료 일부가 돌아옵니다. 되돌릴 수 없습니다.</p>
      ${list.length ? costHtml(null, meltSum(list)) || '<p class="dim">돌아오는 재료가 없습니다.</p>' : ''}
      ${list.some(g => g.grade >= 2) ? '<p class="bad">희귀나 최고급이 섞여 있습니다.</p>' : ''}
      <div class="acts">${t.btn(`${list.length}개 녹이기`, () => { this.cmd({ type: 'melt', ids: list.map(g => g.id!) }); this.melting = null; }, { cls: 'go', off: !list.length })}${t.btn('그만두기', () => { this.melting = null; })}</div>
      ${t.btn(`헌것 모두 고르기 <small>${old.length}개</small>`, () => { this.melting = new Set(old.map(g => g.id!)); }, { cls: 'line', off: !old.length })}`;
  }
  private beltSide(state: GameState, u: Unit, t: Tools, key: number): string {
    const now = (u.belt ?? BELT)[key], one = (what: BeltId | null, icon: string, name: string, n: number | null, desc: string) => t.btn(`${icon}<span><b>${name}</b>${n === null ? '' : ` ×${n}`}<small>${desc}</small></span>`, () => { this.cmd({ type: 'belt', key, what }); }, { cls: 'line', on: now === what });
    const dish = dishAt(u, now), can = beltCount(u, now) > 0;
    return `<h3><kbd>${key + 4}</kbd> 키에 놓을 것</h3><div class="foods">${one('potion', itemArt('potion'), '물약', u.potions, `체력 ${Math.round(HERO.potionHeal * 100)}%`)}${one('meal', dishIcon('stew'), '알맞은 음식', null, '다쳤으면 낫는 것, 아니면 든든한 것')}${one('stone', itemArt('pebble'), '돌던지기', null, '누르고 있으면 겨누고, 놓으면 던짐. 돌은 떨어지지 않음')}${u.bombs || now === 'bomb' || knows(state.civs[u.civId], BOMBS.tech) ? one('bomb', itemArt('bomb'), '수류탄', u.bombs ?? 0, '던지면 떨어진 자리에서 터짐') : ''}${(Object.keys(DISHES) as DishId[]).filter(d => (u.dishes[d] ?? 0) > 0 || now === d).map(d => one(d, dishIcon(d), DISHES[d].name, u.dishes[d] ?? 0, DISHES[d].desc)).join('')}</div>
      ${now ? `<div class="acts">${now === 'bomb' || now === 'stone' ? '' : t.btn(now === 'potion' ? '지금 마시기' : '지금 먹기', () => this.send(now === 'potion' ? { type: 'drink', unitId: u.id } : { type: 'eat', unitId: u.id, dish: dish! }), { cls: 'go', off: !can })}${t.btn('비우기', () => this.cmd({ type: 'belt', key, what: null }))}</div>` : ''}<p class="dim">요리는 화덕에서, 물약과 수류탄은 벼림터에서 만듭니다.</p>`;
  }

  // ---------- 보관함 ----------

  private chest(state: GameState, u: Unit, t: Tools): string {
    const civ = state.civs[u.civId], chest = civ.chest ?? [], size = chestSize(state, u.civId), here = !!chestNear(state, u);
    const tag = (g: Gear) => (g.keep ? `<em class="tag${g.keep.unit === u.id ? ' mine' : ''}">${g.keep.unit === u.id ? '내 것' : clock(g.keep.until - state.time)}</em>` : '');
    return `<div class="bagw stash"><section class="sack"><div class="row"><h3>내 가방 <small>${u.bag.length}/${bagSize(u)}</small></h3></div>${this.grid(t, u)}${t.btn('잠그지 않은 것 모두 맡기기', () => this.cmd({ type: 'stash', ids: u.bag.filter(g => !g.lock).map(g => g.id!) }), { off: !here || !u.bag.some(g => !g.lock) })}</section>
      <section class="sack"><div class="row"><h3>함께 쓰는 보관함 <small>${chest.length}/${size}</small></h3><p class="dim">곳간마다 ${CHEST.store}칸</p></div><div class="cells six bagcells" data-drop="chest:0">${Array.from({ length: size }, (_, i) => this.cell(t, chest[i] ?? null, { drop: 'chest:0', note: chest[i] ? tag(chest[i]) : '' })).join('')}</div></section>
      <section class="detail">${this.sideOr(state, u, t, `<h3>보관함</h3><p>우리 문명 사람이면 누구나 맡기고 꺼냅니다.</p><ul class="tips"><li>두 번 누르거나 오른쪽 단추로 옮깁니다</li><li>부탁받아 만든 것에는 이름표가 붙어 ${CHEST.keep / 60}분 동안 받을 사람만 꺼냅니다</li></ul>${here ? '' : '<p class="bad">화톳마루나 곳간 가까이로 가세요.</p>'}`)}</section></div>`;
  }
  private sideOr(state: GameState, u: Unit, t: Tools, empty: string): string {
    const id = this.over ?? this.sel, g = id === null ? null : this.find(id), at = id === null ? null : this.place(id);
    return g && at ? this.about(state, u, t, g, at) : empty;
  }

  // ---------- 장비 장터 ----------

  private stall(state: GameState, u: Unit, t: Tools): string {
    const civ = state.civs[u.civId], ours = civ.stall ?? [], others = state.civs.filter(c => c !== civ && !c.wild).flatMap(c => (c.stall ?? []).map(x => ({ c, x }))).sort((a, b) => a.x.until - b.x.until), shut = state.siege.phase === 'active';
    const row = (x: StallItem, from: string) => `<div class="ware">${this.cell(t, x.gear)}<div><b style="color:${gradeColor(x.gear)}">${gearName(x.gear)}</b><small>${from}</small></div><span class="gold">${goodIcon('gold')}<b>${x.price}</b></span><small>${clock(x.until - state.time)}</small></div>`;
    return `<div class="bagw stash"><section class="sack"><div class="row"><h3>내 가방 <small>${u.bag.length}/${bagSize(u)}</small></h3></div>${this.grid(t, u)}</section>
      <section class="sack"><div class="row"><h3>우리가 내놓은 것 <small>${ours.length}/${STALL.max}</small></h3></div><div class="wares" data-drop="stall:0">${ours.map(x => row(x, x.by === u.id ? '내가 내놓음' : '우리 편이 내놓음')).join('') || '<p class="hole">가방에서 끌어 놓으면 내놓습니다</p>'}</div>
      <div class="row"><h3>다른 문명이 내놓은 것</h3></div><div class="wares">${shut ? '<p class="hole">공방전 동안에는 다른 문명과 사고팔지 못합니다</p>' : others.map(({ c, x }) => row(x, `${FACTIONS[c.factionId].name}`)).join('') || '<p class="hole">지금은 나온 것이 없습니다</p>'}</div></section>
      <section class="detail">${this.sideOr(state, u, t, `<h3>장비 장터</h3><p>내놓은 장비는 다른 문명이 저마다의 장터에서 삽니다.</p><p class="dim">${STALL.seconds / 60}분 동안 팔리지 않으면 떠돌이 상인이 싸게 가져갑니다. 그 전에는 언제든 거둘 수 있습니다.</p>`)}</section></div>`;
  }
  private sellAct(state: GameState, u: Unit, t: Tools, g: Gear): string {
    const names = ['싸게', '제값', '비싸게'], full = (state.civs[u.civId].stall?.length ?? 0) >= STALL.max;
    return `<div class="seg price">${names.map((n, i) => t.btn(`${n}<b>${stallPrice(g, i)}금</b>`, () => { this.price = i; }, { on: this.price === i })).join('')}</div><p class="dim">안 팔리면 ${traderGold(g)}금에 넘어갑니다.</p>${full ? '<p class="bad">자리가 가득 찼습니다.</p>' : ''}<div class="acts">${t.btn('내놓기', () => this.cmd({ type: 'sell', id: g.id, price: this.price }), { cls: 'go', off: !!g.lock || full || !marketNear(state, u) })}</div>`;
  }
  private stallAct(state: GameState, u: Unit, t: Tools, id: number): string {
    const c = state.civs.find(x => x.stall?.some(s => s.gear.id === id))!, x = c.stall!.find(s => s.gear.id === id)!, ours = c.id === u.civId, why = buyProblem(state, u, c.id, x);
    return `${why ? `<p class="bad">${why}</p>` : ''}<div class="acts">${t.btn(ours ? '도로 거두기' : `${x.price}금에 사기`, () => this.buy(id), { cls: 'go', off: !!why })}</div>`;
  }

  // ---------- 옷장 ----------

  private looks(state: GameState, u: Unit, t: Tools): string {
    const list = LOOK_IDS.filter(id => LOOKS[id].part === this.part), on = u.wear?.[this.part], show = this.lookOver ? LOOKS[this.lookOver] : on ? LOOKS[on] : null, problem = this.lookOver ? dyeProblem(state, u, this.lookOver) : null;
    const swatch = (id: LookId) => { const s = LOOKS[id].show; return s.dye ? `<i class="dye" style="--d:${s.dye}"></i>` : s.job ? jobIcon(s.job) : s.era !== undefined ? `<span class="era">${uiIcon('warm').repeat(s.era + 1)}</span>` : itemArt(s.head ? `head${s.head as 1}` : s.cloak ? `cloak${s.cloak as 1}` : s.body ? `body${s.body as 1}` : 'body1'); };
    return `<div class="bagw wardrobe"><section class="doll wide"><div class="me" data-keep="portrait"></div></section>
      <section class="sack"><div class="seg parts">${(Object.keys(LOOK_PARTS) as LookPart[]).map(p => t.btn(`${LOOK_PARTS[p]}${u.wear?.[p] ? ' <i class="dot"></i>' : ''}`, () => { this.part = p; }, { on: this.part === p })).join('')}</div>
      <div class="looks">${t.btn(`${uiIcon('shield')}<span>${this.part === 'dye' ? '본디 색' : '입은 장비 그대로'}</span>`, () => this.cmd({ type: 'dressUp', part: this.part, look: null }), { cls: 'lookcard', on: !on, data: ' data-look=""' })}${list.map(id => { const have = hasLook(u, id); return t.btn(`${have || LOOKS[id].cost ? '' : `<i class="locked">${uiIcon('lock')}</i>`}${LOOKS[id].show.head === 0 || LOOKS[id].show.cloak === 0 ? '<i class="blank"></i>' : swatch(id)}<span>${LOOKS[id].name}</span>`, () => this.cmd({ type: 'dressUp', part: this.part, look: id }), { cls: `lookcard${have ? '' : LOOKS[id].cost ? ' dyeable' : ' lock'}`, on: on === id, data: ` data-look="${id}"` }); }).join('')}</div></section>
      <section class="detail"><h3>${show ? show.name : LOOK_PARTS[this.part]}</h3>${show ? `<p class="dim">${this.lookOver && hasLook(u, this.lookOver) ? '가지고 있습니다. 누르면 입습니다.' : `얻는 길: ${show.how}`}</p>${show.cost && this.lookOver && !hasLook(u, this.lookOver) ? costHtml(state.civs[u.civId].stock, show.cost) : ''}${problem ? `<p class="bad">${problem}</p>` : ''}` : '<p class="dim">올려 보면 입은 모습이 바로 보입니다.</p>'}
        <p>의상은 모습만 바꿉니다. 능력은 입은 장비가 정하고, 손에 든 무기는 늘 그대로 보입니다.</p></section></div>`;
  }

  // ---------- 내 모습 ----------

  /** 올려다본 장비나 의상을 미리 입은 몸 */
  private preview(u: Unit): Unit {
    if (this.page === 'look' && this.lookOver !== null) { const wear = { ...u.wear }; if (this.lookOver) wear[this.part] = this.lookOver; else delete wear[this.part]; return { ...u, wear }; }
    const g = this.over === null ? null : this.find(this.over), at = g && this.place(this.over!);
    return g && at === 'bag' ? { ...u, gear: { ...u.gear, [ITEMS[g.item].slot]: g } } : u;
  }
  /** 화면을 그릴 때마다 부른다. 창에 내 모습 자리가 있을 때만 그린다. */
  frame(state: GameState, hero: Unit, now: number): void {
    const host = this.root.querySelector<HTMLElement>('[data-keep="portrait"]');
    if (!host) return;
    if (this.portrait) { this.portrait.draw(host, state, this.preview(hero), now); return; }
    if (this.loading) return;
    this.loading = true;
    void import('../render/portrait').then(m => { this.portrait = new m.Portrait(); });
  }
}
const dishAt = (u: Unit, b: BeltId | null): DishId | null => (b === 'meal' ? quickDish(u) : !b || b === 'potion' || b === 'bomb' || b === 'stone' ? null : b);
const beltCount = (u: Unit, b: BeltId | null): number => { const d = dishAt(u, b); return b === 'potion' ? u.potions : b === 'bomb' ? u.bombs ?? 0 : b === 'stone' ? 1 : d ? u.dishes[d] ?? 0 : 0; };
const beltName = (b: BeltId | null): string => (b === 'potion' ? '물약' : b === 'bomb' ? '수류탄' : b === 'stone' ? '돌던지기' : b === 'meal' ? '알맞은 음식' : b ? DISHES[b].name : '비어 있음');
