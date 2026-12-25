import { armsOf, itemOf, ownMark, specOfItem } from './arms';
import { changeJob as turnJob } from './cards';
import { note } from './combat';
import { ERA_NAMES } from './config';
import { stationNear } from './craft';
import { costEntries, costText, payCost, PRICES, scaleCost } from './goods';
import { BAG, DISHES, gearPower, gearWorth, GRADES, ITEMS } from './items';
import { rollPerk } from './perks';
import { carryMax, maxHpOf, thrift } from './stats';
import { knows, TECHS } from './techs';
import { canAfford } from './territory';
import type { BeltId, Building, Civ, Command, Cost, DishId, Era, GameState, Gear, Grade, ItemId, Job, PerkId, ResourceKind, Slot, StallItem, Unit, WearSlot } from './types';
import { nearest, pushEvent } from './util';
import { grantLooks, wardrobeCommand } from './wardrobe';

// 가방, 두 벌의 무기, 녹이기, 보관함, 장터에 내놓기, 떨어진 등짐.
// 장비를 새로 주는 길은 giveGear 하나다. 그래야 자리가 없을 때 말없이 사라지는 일이 없다.

/** 때리거나 맞은 지 이만큼(초) 지나야 갈아입는다. 두 벌을 맞바꾸는 것은 언제든 된다. */
export const CHANGE = 4;
/** 바꿔 드는 데 걸리는 초 */
export const SWAP = 0.35;
/** 가방을 키우는 값과 여는 시대 */
export const BAG_GROW: { cells: number; era: Era; cost: Cost }[] = [{ cells: 20, era: 1, cost: { leather: 6, cloth: 4 } }, { cells: 24, era: 2, cost: { leather: 10, cloth: 8, steel: 2 } }];
export const CHEST = { base: 24, store: 8, max: 48, keep: 180 };
export const ASKS = 2;
/** 장터에 내놓기. trader는 떠돌이 상인이 치르는 재료 값의 비율, pick은 고를 수 있는 세 값, grade는 등급마다의 값 */
export const STALL = { max: 5, seconds: 120, trader: 0.5, pick: [0.8, 1.1, 1.5], grade: { 0: 1, 1: 1.3, 2: 1.8, 3: 2.6 } as Record<Grade, number> };
/** 떨어진 등짐이 남는 초와 줍는 거리 */
export const DROP = { seconds: 60, near: 2.4 };
/** 녹일 때 돌려받는 재료의 비율. 좋은 등급일수록 조금 더 돌아온다. */
const MELT: Record<Grade, number> = { 0: 0.4, 1: 0.4, 2: 0.5, 3: 0.6 };
/** 올려 벼리는 데 드는 재료의 비율 */
export const REFORGE = 0.7;
export const BELT: (BeltId | null)[] = ['potion', 'meal', 'bomb', 'stone'];

// ---------- 찾기 ----------

export const bagSize = (u: Unit): number => (u.bagLevel ? BAG_GROW[u.bagLevel - 1].cells : BAG);
export const wornAt = (u: Unit, at: WearSlot): Gear | null => (at === 'spare' ? u.spare?.weapon ?? null : u.gear[at]);
export const WEAR_SLOTS: WearSlot[] = ['weapon', 'spare', 'head', 'body', 'feet', 'cloak', 'charm', 'charm2', 'axe', 'pick', 'hammer'];
/** 이 자리에 들어가는 물건의 갈래 */
export const slotKind = (at: WearSlot): Slot => (at === 'spare' ? 'weapon' : at === 'charm2' ? 'charm' : at);
export interface Found { g: Gear; at: 'bag' | WearSlot }
/** 몸에 지닌 것 가운데 이 번호의 장비 */
export function findGear(u: Unit, id: number): Found | null {
  const g = u.bag.find(x => x.id === id);
  if (g) return { g, at: 'bag' };
  for (const at of WEAR_SLOTS) { const w = wornAt(u, at); if (w?.id === id) return { g: w, at }; }
  return null;
}
/** 저절로 갈아입거나 견줄 때의 자리. 무기는 같은 종류끼리, 없으면 빈 둘째 자리로 간다. */
export function spotFor(u: Unit, g: Gear): WearSlot {
  const s = ITEMS[g.item], same = (x: Gear | null) => !!x && kindOf(x) === kindOf(g);
  if (s.slot === 'weapon') return !u.gear.weapon || same(u.gear.weapon) ? 'weapon' : same(wornAt(u, 'spare')) || !wornAt(u, 'spare') ? 'spare' : 'weapon';
  if (s.slot === 'charm') return !u.gear.charm || same(u.gear.charm) ? 'charm' : same(u.gear.charm2) || !u.gear.charm2 ? 'charm2' : 'charm';
  return s.slot;
}
/** 물건의 종류. 단계만 다른 것은 같은 종류다. */
export const kindOf = (g: Gear): string => (ITEMS[g.item].slot === 'charm' ? g.item : `${ITEMS[g.item].slot}:${ITEMS[g.item].weapon ?? ''}:${ITEMS[g.item].style ?? ''}`);
/** 싸움에서 벗어나 갈아입을 수 있기까지 남은 초 */
export const changeWait = (state: GameState, u: Unit): number => (state.mode === 'duel' ? 0 : Math.max(0, CHANGE - (state.time - Math.max(u.foughtAt, u.hurtAt))));
export const chestSize = (state: GameState, civId: number): number => Math.min(CHEST.max, CHEST.base + CHEST.store * state.buildings.filter(b => b.civId === civId && b.type === 'storehouse' && b.progress >= 1).length);
export const chestNear = (state: GameState, u: Unit): Building | null => stationNear(state, u, 'hall') ?? stationNear(state, u, 'storehouse');
const nameOf = (g: Gear): string => itemOf(g).name + (g.plus ? ` +${g.plus}` : '');

/** 바로 먹을 요리: 다쳤으면 바로 낫는 것, 아니면 가장 든든한 것 */
export function bestDish(u: Unit): DishId | null {
  const have = (Object.keys(DISHES) as DishId[]).filter(d => (u.dishes[d] ?? 0) > 0), hurt = u.hp < u.maxHp * 0.6;
  return have.sort((a, b) => (hurt ? (DISHES[b].heal ?? 0) - (DISHES[a].heal ?? 0) : 0) || DISHES[b].fed - DISHES[a].fed)[0] ?? null;
}

// ---------- 칸과 번호 ----------

const freeCell = (u: Unit): number => { const used = new Set(u.bag.map(g => g.cell)); let i = 0; while (used.has(i)) i++; return i; };
/** 번호와 놓인 자리가 없는 장비에 붙인다. 겹친 자리도 바로잡는다. */
export function settleBag(state: GameState, u: Unit): void {
  const seen = new Set<number>();
  for (const at of WEAR_SLOTS) { const g = wornAt(u, at); if (g) { g.id ??= state.nextId++; delete g.cell; } }
  for (const g of u.bag) { g.id ??= state.nextId++; if (g.cell !== undefined && seen.has(g.cell)) delete g.cell; if (g.cell !== undefined) seen.add(g.cell); }
  for (const g of u.bag) if (g.cell === undefined) g.cell = freeCell(u);
}
const ORDER: Slot[] = ['weapon', 'head', 'body', 'feet', 'cloak', 'charm', 'axe', 'pick', 'hammer', 'charm2'];
const KINDS = ['blade', 'spear', 'cleaver', 'maul', 'bow', 'gun'];
/** 종류, 단계, 등급 차례로 가지런히 놓는다. 잠근 것은 제자리에 있다. */
function tidy(u: Unit): void {
  const rank = (g: Gear) => ORDER.indexOf(ITEMS[g.item].slot) * 10 + Math.max(0, KINDS.indexOf(ITEMS[g.item].weapon ?? ''));
  const free = u.bag.filter(g => !g.lock).sort((a, b) => rank(a) - rank(b) || ITEMS[b.item].tier - ITEMS[a.item].tier || gearWorth(b) - gearWorth(a) || a.id! - b.id!);
  for (const g of free) delete g.cell;
  for (const g of free) g.cell = freeCell(u);
}

// ---------- 녹이기 ----------

export const meltGain = (g: Gear): Cost => scaleCost(itemOf(g).cost, MELT[g.grade], Math.floor);
/** 여럿을 한꺼번에 녹였을 때 돌아오는 재료 */
export function meltSum(list: readonly Gear[]): Cost { const out: Cost = {}; for (const g of list) for (const [k, n] of costEntries(meltGain(g))) out[k] = (out[k] ?? 0) + n; return out; }
/** old가 g보다 나은 데가 하나도 없는 헌것인가. 잠갔거나 덤이 붙었거나 종류가 다르면 아니다. */
export function outdated(old: Gear, g: Gear | null): boolean {
  if (!g || old === g || old.lock || old.perks?.length || kindOf(old) !== kindOf(g)) return false;
  const a = itemOf(old), b = itemOf(g), p = gearPower(old), q = gearPower(g);
  return (a.damage ?? 0) * p <= (b.damage ?? 0) * q && (a.hp ?? 0) * p <= (b.hp ?? 0) * q && (a.guard ?? 0) * p <= (b.guard ?? 0) * q && (a.work ?? 0) * p <= (b.work ?? 0) * q
    && (a.speed ?? 0) <= (b.speed ?? 0) && (a.warm ?? 0) * GRADES[old.grade].work <= (b.warm ?? 0) * GRADES[g.grade].work && (a.slot !== 'charm' || p <= q);
}
/** 가방에서 녹여도 아쉽지 않은 것들 */
export const outdatedIn = (u: Unit): Gear[] => u.bag.filter((g, i) => WEAR_SLOTS.some(at => outdated(g, wornAt(u, at))) || u.bag.some((x, j) => (gearWorth(x) > gearWorth(g) || j < i) && outdated(g, x)));
function meltDown(state: GameState, civ: Civ, list: Gear[]): string { const got = meltSum(list); payCost(civ.stock, got, -1); return costText(got) || '재료 없음'; }

// ---------- 걸치기 ----------

/** 장비를 바꿔 걸치고 옛것을 돌려준다. 갈아입어서 체력이 회복되는 일이 없도록 비율을 지킨다. */
function put(state: GameState, u: Unit, at: WearSlot, g: Gear | null): Gear | null {
  const old = wornAt(u, at), share = u.maxHp > 0 ? Math.min(1, u.hp / u.maxHp) : 1;
  if (g) delete g.cell;
  if (at === 'spare') u.spare = { weapon: g };
  else {
    if (at === 'weapon') take(state, u, g); else u.gear[at] = g;
    u.maxHp = maxHpOf(state, u); u.hp = u.maxHp * share;
  }
  return old;
}
/** 무기를 바꿔 쥔다. 남은 알은 총에 남고, 재거나 채우던 것은 처음부터 다시 한다. fireAt은 다음 알을 쏠 수 있는 때 */
function take(state: GameState, u: Unit, g: Gear | null, fireAt = 0): void {
  const was = u.gear.weapon, old = armsOf(u);
  if (was && old.reload && !old.mag) { if (state.time < u.reloadAt) was.load = 0; else delete was.load; }
  u.gear.weapon = g;
  const now = armsOf(u), empty = !!g && !!now.reload && !now.mag && g.load === 0;
  u.reloadAt = empty ? state.time + now.reload! : 0; u.fireAt = fireAt;
  if (g && empty) delete g.load;
  u.combo = 0; u.comboUntil = 0; u.draw = 0; u.blocking = false; u.filling = false; u.heat = 0; delete u.set;
}
/** 손에 든 것과 둘째 무기를 맞바꾼다. 방금 쏜 총은 넣었다 꺼내도 다음 알까지 기다린다. */
function trade(state: GameState, u: Unit): void {
  const hand = u.gear.weapon, wait = u.fireAt ?? 0, other = u.spare!;
  take(state, u, other.weapon, other.fireAt); u.spare = { weapon: hand, ...(wait > state.time && { fireAt: wait }) };
}
/** 가방에서 꺼낸 g를 걸친다. 옛것은 그 자리로 가고, 헌것이면 녹는다. */
function wear(state: GameState, u: Unit, g: Gear, at: WearSlot): void {
  const cell = g.cell, old = put(state, u, at, g);
  if (!old) return;
  if (!u.keepOld && outdated(old, g)) {
    const got = meltDown(state, state.civs[u.civId], [old]);
    if (!u.bot) pushEvent(state, `헌 ${nameOf(old)}을(를) 녹였습니다: ${got}`, u.civId, u.pos);
    return;
  }
  u.bag.push(old); old.cell = cell !== undefined && !u.bag.some(x => x !== old && x.cell === cell) ? cell : undefined;
  if (old.cell === undefined) { delete old.cell; old.cell = freeCell(u); }
}
/** 만들거나 얻자마자 저절로 걸칠 자리. 없으면 가방에 넣는다. */
export function autoSpot(state: GameState, u: Unit, g: Gear): WearSlot | null {
  const at = spotFor(u, g), now = wornAt(u, at), slot = ITEMS[g.item].slot;
  if (!now) return at;
  if (slot === 'charm' || changeWait(state, u) > 0 || (slot === 'weapon' && kindOf(now) !== kindOf(g))) return null;
  return gearWorth(g) > gearWorth(now) && ((!u.keepOld && outdated(now, g)) || u.bag.length < bagSize(u)) ? at : null;
}
export type Where = 'worn' | 'bag' | 'chest' | 'melted';
/** 장비를 새로 주는 유일한 길. 걸치거나 가방에 넣고, 가방이 차면 보관함으로, 그것도 차면 녹여 재료로 준다. */
export function giveGear(state: GameState, u: Unit, g: Gear, wearIt = false): Where {
  g.id ??= state.nextId++;
  const at = wearIt ? autoSpot(state, u, g) : null;
  if (at) { wear(state, u, g, at); return 'worn'; }
  if (u.bag.length < bagSize(u)) { u.bag.push(g); g.cell = freeCell(u); return 'bag'; }
  const civ = state.civs[u.civId];
  if ((civ.chest?.length ?? 0) < chestSize(state, u.civId)) { (civ.chest ??= []).push(g); pushEvent(state, `가방이 차서 보관함으로 보냈습니다: ${nameOf(g)}`, u.civId, u.pos); return 'chest'; }
  pushEvent(state, `넣을 곳이 없어 ${nameOf(g)}을(를) 녹였습니다: ${meltDown(state, civ, [g])}`, u.civId, u.pos);
  return 'melted';
}
/** 가방과 보관함이 모두 찼는가 */
export const noRoom = (state: GameState, u: Unit): boolean => u.bag.length >= bagSize(u) && (state.civs[u.civId].chest?.length ?? 0) >= chestSize(state, u.civId);

function equip(state: GameState, u: Unit, g: Gear | undefined, to?: WearSlot): string | null {
  if (!g) return '가방에 없는 장비입니다';
  const slot = ITEMS[g.item].slot, at = to ?? spotFor(u, g), wait = changeWait(state, u);
  if (slotKind(at) !== slot) return '그 자리에는 걸칠 수 없습니다';
  if (u.act) return '지금은 갈아입을 수 없습니다';
  if (wait > 0) return `싸움에서 벗어나 ${Math.ceil(wait)}초 뒤에 갈아입을 수 있습니다`;
  if (slot === 'charm' && wornAt(u, at === 'charm' ? 'charm2' : 'charm')?.item === g.item) return '같은 장신구를 둘 찰 수 없습니다';
  u.bag = u.bag.filter(x => x !== g);
  wear(state, u, g, at);
  return null;
}
function unequip(state: GameState, u: Unit, at: WearSlot, cell?: number): string | null {
  const g = WEAR_SLOTS.includes(at) ? wornAt(u, at) : null, wait = changeWait(state, u);
  if (!g) return '걸친 것이 없습니다';
  if (u.act) return '지금은 벗을 수 없습니다';
  if (wait > 0) return `싸움에서 벗어나 ${Math.ceil(wait)}초 뒤에 벗을 수 있습니다`;
  if (u.bag.length >= bagSize(u)) return '가방이 가득 찼습니다';
  put(state, u, at, null);
  u.bag.push(g); g.cell = cell !== undefined && cell < bagSize(u) && !u.bag.some(x => x.cell === cell) ? cell : freeCell(u);
  return null;
}

// ---------- 두 벌 ----------

/** 바꿔 드는 중인가. 그동안 때리거나 막지 못한다. */
export const swapping = (state: GameState, u: Unit): boolean => state.time < (u.swapAt ?? 0);
export function swapArms(state: GameState, u: Unit): string | null {
  if (!u.spare?.weapon) return '둘째 무기가 없습니다. 다른 종류의 무기를 만들면 저절로 채워집니다';
  if (u.act) { // 휘두르는 중이면 끝나는 대로 이어서 바꾼다.
    if (u.act.kind === 'stagger') return '지금은 바꿔 들 수 없습니다';
    u.swapNext = u.act.until + 0.1;
    return null;
  }
  if (swapping(state, u)) return null;
  trade(state, u); u.swapAt = state.time + SWAP; delete u.swapNext;
  return null;
}
/** 하던 동작이 끝났으면 미뤄 둔 바꿔 들기를 한다. 틱마다 부른다. */
export function stepSwap(state: GameState, u: Unit): void {
  if (u.swapNext === undefined || u.act) return;
  const late = state.time > u.swapNext;
  delete u.swapNext;
  if (!late) swapArms(state, u);
}

// ---------- 직업마다의 차림 ----------

const KIT: WearSlot[] = ['weapon', 'spare', 'head', 'body', 'feet', 'cloak', 'charm', 'charm2'];
/** 직업을 바꾼다. 앞 직업의 차림을 적어 두고, 새 직업으로 마지막에 차고 있던 것을 입는다. */
export function changeJob(state: GameState, u: Unit, job: Job): void {
  const was = u.job;
  if (was === job) return;
  settleBag(state, u); turnJob(u, job);
  (u.kits ??= {})[was] = Object.fromEntries(KIT.flatMap(at => { const g = wornAt(u, at); return g ? [[at, g.id!]] : []; }));
  if (u.kits[job]) { u.kitDue = true; wearKit(state, u); }
}
function wearKit(state: GameState, u: Unit): void {
  if (!u.kitDue || changeWait(state, u) > 0 || u.act || u.activity === 'down') return;
  delete u.kitDue;
  const kit = u.kits?.[u.job] ?? {};
  // 두 벌이 서로 자리만 바뀐 때에는 맞바꾸기만 하면 된다.
  if (kit.weapon !== undefined && kit.weapon === u.spare?.weapon?.id) trade(state, u);
  for (const at of KIT) {
    const id = kit[at], g = id === undefined ? undefined : u.bag.find(x => x.id === id), now = wornAt(u, at);
    // 그 사이 같은 종류의 더 좋은 것을 얻었으면 그대로 둔다.
    if (!g || (now && kindOf(now) === kindOf(g) && gearWorth(now) > gearWorth(g)) || (ITEMS[g.item].slot === 'charm' && wornAt(u, at === 'charm' ? 'charm2' : 'charm')?.item === g.item)) continue;
    u.bag = u.bag.filter(x => x !== g);
    const cell = g.cell, old = put(state, u, at, g);
    if (old) { u.bag.push(old); old.cell = cell ?? freeCell(u); }
  }
}

// ---------- 손보기 ----------

/** 한 단계 위의 같은 물건 */
export function nextItem(item: ItemId): ItemId | null {
  const id = `${item.slice(0, -1)}${Number(item.at(-1)) + 1}` as ItemId;
  return /\d$/.test(item) && ITEMS[id] ? id : null;
}
export function reforgeCost(state: GameState, u: Unit, g: Gear): Cost | null { const up = nextItem(g.item); return up && scaleCost(specOfItem(up, state.civs[u.civId].factionId).cost, REFORGE * (1 - thrift(u))); }
export function reforgeProblem(state: GameState, u: Unit, g: Gear | null | undefined): string | null {
  if (!g) return '가지고 있지 않은 장비입니다';
  const up = nextItem(g.item), civ = state.civs[u.civId];
  if (!up) return '더 올려 벼릴 수 없습니다';
  const spec = ITEMS[up];
  if (civ.era < spec.tier - 1) return `'${ERA_NAMES[(spec.tier - 1) as Era]}' 시대부터 올려 벼릴 수 있습니다`;
  if (spec.tech && !knows(civ, spec.tech)) return `'${TECHS[spec.tech].name}' 기술을 먼저 배워야 합니다`;
  if (!stationNear(state, u, 'workshop')) return '벼림터 가까이에서 할 수 있습니다';
  return canAfford(civ.stock, reforgeCost(state, u, g)!) ? null : '재료가 모자랍니다';
}
function reforge(state: GameState, u: Unit, id: number): string | null {
  const g = findGear(u, id)?.g, problem = reforgeProblem(state, u, g);
  if (problem || !g) return problem;
  const share = Math.min(1, u.hp / u.maxHp);
  payCost(state.civs[u.civId].stock, reforgeCost(state, u, g)!);
  g.item = nextItem(g.item)!; g.plus = 0;
  // 남의 전용 무기를 올려 벼려도 만든 문명의 표시는 우리 것으로 바뀐다.
  delete g.own; Object.assign(g, ownMark(state, u.civId, g.item));
  u.maxHp = maxHpOf(state, u); u.hp = u.maxHp * share;
  pushEvent(state, `${GRADES[g.grade].name} ${nameOf(g)}(으)로 올려 벼렸습니다`, u.civId, u.pos);
  return null;
}
function reroll(state: GameState, u: Unit, id: number, perk: PerkId): string | null {
  const g = findGear(u, id)?.g, civ = state.civs[u.civId];
  if (!g) return '가지고 있지 않은 장비입니다';
  if (!g.perks?.includes(perk)) return '이 장비에 없는 덤입니다';
  if (!stationNear(state, u, 'workshop')) return '벼림터 가까이에서 할 수 있습니다';
  if (civ.stock.gem < 1) return '별돌이 모자랍니다';
  const next = rollPerk(state, g.item, g.perks);
  if (!next) return '바꿀 수 있는 다른 덤이 없습니다';
  const share = Math.min(1, u.hp / u.maxHp);
  civ.stock.gem--; g.perks = g.perks.map(p => (p === perk ? next : p));
  u.maxHp = maxHpOf(state, u); u.hp = u.maxHp * share;
  return null;
}

// ---------- 보관함 ----------

function stash(state: GameState, u: Unit, ids: number[]): string | null {
  const civ = state.civs[u.civId], list = u.bag.filter(g => ids.includes(g.id!)), chest = (civ.chest ??= []);
  if (!chestNear(state, u)) return '화톳마루나 곳간 가까이에서 맡길 수 있습니다';
  if (!list.length) return '가방에 없는 장비입니다';
  if (list.every(g => g.lock)) return '잠근 장비입니다';
  const free = chestSize(state, u.civId) - chest.length;
  if (free <= 0) return '보관함이 가득 찼습니다';
  for (const g of list.filter(x => !x.lock).slice(0, free)) { u.bag = u.bag.filter(x => x !== g); delete g.cell; chest.push(g); }
  return null;
}
/** 지금 이 사람이 꺼낼 수 없는 까닭 */
export function unstashProblem(state: GameState, u: Unit, g: Gear | undefined): string | null {
  if (!g) return '이미 다른 사람이 꺼냈습니다';
  const mine = g.keep?.unit === u.id;
  if (g.keep && !mine && state.time < g.keep.until) return `${state.units.find(x => x.id === g.keep!.unit)?.name || '다른 사람'}의 이름표가 붙어 있습니다`;
  if (!mine && !chestNear(state, u)) return '화톳마루나 곳간 가까이에서 꺼낼 수 있습니다';
  return u.bag.length >= bagSize(u) ? '가방이 가득 찼습니다' : null;
}
function unstash(state: GameState, u: Unit, id: number): string | null {
  const civ = state.civs[u.civId], g = civ.chest?.find(x => x.id === id), problem = unstashProblem(state, u, g);
  if (problem || !g) return problem;
  civ.chest = civ.chest!.filter(x => x !== g); delete g.keep;
  u.bag.push(g); g.cell = freeCell(u);
  return null;
}
/** 부탁받은 것을 만들어 보관함에 넣고 이름표를 단다. */
export function deliver(state: GameState, u: Unit, to: Unit, g: Gear): void {
  const civ = state.civs[u.civId];
  g.id ??= state.nextId++; g.keep = { unit: to.id, until: state.time + CHEST.keep };
  (civ.chest ??= []).push(g);
  const at = civ.asks?.findIndex(a => a.unit === to.id && a.item === g.item) ?? -1;
  if (at >= 0) civ.asks!.splice(at, 1);
  pushEvent(state, `${to.name || '우리 편'}이(가) 부탁한 ${nameOf(g)}이(가) 보관함에 있습니다`, u.civId, u.pos, 'reward');
}
export const askedFor = (civ: Civ, unit: number, item: ItemId): boolean => !!civ.asks?.some(a => a.unit === unit && a.item === item);
function ask(state: GameState, u: Unit, item: ItemId, on: boolean): string | null {
  const civ = state.civs[u.civId], asks = (civ.asks ??= []), have = askedFor(civ, u.id, item);
  if (!ITEMS[item]) return '없는 장비입니다';
  if (!on) { civ.asks = asks.filter(a => a.unit !== u.id || a.item !== item); return null; }
  if (have) return null;
  if (!state.units.some(x => x.hero && x.civId === u.civId && x !== u)) return '부탁할 우리 편이 없습니다';
  if (asks.filter(a => a.unit === u.id).length >= ASKS) return `부탁은 ${ASKS}개까지 할 수 있습니다`;
  asks.push({ unit: u.id, item });
  pushEvent(state, `${u.name || '우리 편'}이(가) ${specOfItem(item, civ.factionId).name}을(를) 부탁했습니다`, u.civId, u.pos);
  return null;
}

// ---------- 장터에 내놓기 ----------

/** 재료를 금으로 친 값 */
export const materialGold = (g: Gear): number => costEntries(itemOf(g).cost).reduce((n, [k, v]) => n + v * (PRICES[k] ?? 1), 0);
export const traderGold = (g: Gear): number => Math.max(1, Math.floor(materialGold(g) * STALL.trader));
export const stallPrice = (g: Gear, pick: number): number => Math.max(1, Math.round(materialGold(g) * STALL.grade[g.grade] * (1 + g.plus * 0.1) * STALL.pick[pick]));
export const marketNear = (state: GameState, u: Unit): Building | null => stationNear(state, u, 'market');
function sell(state: GameState, u: Unit, id: number, pick: number): string | null {
  const civ = state.civs[u.civId], g = u.bag.find(x => x.id === id), stall = (civ.stall ??= []);
  if (!g) return '가방에 없는 장비입니다';
  if (g.lock) return '잠근 장비입니다';
  if (!marketNear(state, u)) return '장터 가까이에서 내놓을 수 있습니다';
  if (STALL.pick[pick] === undefined) return '없는 값입니다';
  if (stall.length >= STALL.max) return `장터에는 ${STALL.max}개까지 내놓을 수 있습니다`;
  u.bag = u.bag.filter(x => x !== g); delete g.cell;
  stall.push({ gear: g, price: stallPrice(g, pick), until: state.time + STALL.seconds, by: u.id });
  return null;
}
export function buyProblem(state: GameState, u: Unit, civId: number, item: StallItem | undefined): string | null {
  if (!item) return '이미 팔렸습니다';
  if (!marketNear(state, u)) return '장터 가까이에서 할 수 있습니다';
  if (civId !== u.civId && state.siege.phase === 'active') return '공방전 동안에는 다른 문명과 사고팔지 못합니다';
  if (u.bag.length >= bagSize(u)) return '가방이 가득 찼습니다';
  return civId === u.civId || state.civs[u.civId].stock.gold >= item.price ? null : '금이 모자랍니다';
}
function buyGear(state: GameState, u: Unit, civId: number, id: number): string | null {
  const from = state.civs[civId], civ = state.civs[u.civId];
  if (!from || from.wild) return '없는 문명입니다';
  const item = from.stall?.find(x => x.gear.id === id), problem = buyProblem(state, u, civId, item);
  if (problem || !item) return problem;
  from.stall = from.stall!.filter(x => x !== item);
  if (from !== civ) {
    civ.stock.gold -= item.price; from.stock.gold += item.price; civ.deeds.traded++; from.deeds.traded++;
    pushEvent(state, `내놓은 ${nameOf(item.gear)}이(가) 팔렸습니다: 금 ${item.price}`, from.id, undefined, 'reward');
  }
  u.bag.push(item.gear); item.gear.cell = freeCell(u);
  return null;
}

// ---------- 등짐 ----------

/** 쓰러지며 등짐을 그 자리에 떨어뜨린다. 가방과 입은 것은 잃지 않는다. */
export function dropLoad(state: GameState, u: Unit): void {
  if (!u.hero || !u.carry || u.carry.amount < 1) return;
  (state.drops ??= []).push({ id: state.nextId++, pos: { ...u.pos }, kind: u.carry.kind, amount: u.carry.amount, until: state.time + DROP.seconds });
}
/** 손이 닿는 곳에 있고 지금 들 수 있는 꾸러미 */
export const dropNear = (state: GameState, u: Unit) => (state.drops?.length ? nearest(state.drops, u.pos, DROP.near, d => !u.carry || (u.carry.kind === d.kind && u.carry.amount < carryMax(state, u) - 1e-6)) : null);
export function pickUp(state: GameState, u: Unit): boolean {
  const d = dropNear(state, u);
  if (!d) return false;
  const have = u.carry?.amount ?? 0, n = Math.min(d.amount, carryMax(state, u) - have);
  if (!(n > 0)) return false;
  u.carry = { kind: d.kind as ResourceKind, amount: have + n }; d.amount -= n; u.workedAt = state.time;
  if (d.amount < 1) state.drops = state.drops!.filter(x => x !== d);
  note(state, { at: d.pos, kind: 'gain', amount: Math.round(n), by: u.id, to: u.id, good: d.kind });
  return true;
}

// ---------- 명령과 시간 ----------

/** 가방 키우기. 다음 크기가 없으면 null */
export const nextBag = (u: Unit) => BAG_GROW[u.bagLevel ?? 0] ?? null;
export function growProblem(state: GameState, u: Unit): string | null {
  const next = nextBag(u), civ = state.civs[u.civId];
  if (!next) return '더 키울 수 없습니다';
  if (civ.era < next.era) return `'${ERA_NAMES[next.era]}' 시대부터 키울 수 있습니다`;
  if (!stationNear(state, u, 'workshop')) return '벼림터 가까이에서 키울 수 있습니다';
  return canAfford(civ.stock, next.cost) ? null : '재료가 모자랍니다';
}

const MINE = new Set<Command['type']>(['equip', 'unequip', 'swapArms', 'arrange', 'tidy', 'keepOld', 'lock', 'melt', 'discard', 'growBag', 'belt', 'stash', 'unstash', 'ask', 'sell', 'buyGear', 'reforge', 'reroll', 'dressUp']);
/** 이 파일이 다루지 않는 명령이면 undefined */
export function bagCommand(state: GameState, u: Unit, cmd: Command): string | null | undefined {
  if (!MINE.has(cmd.type)) return undefined;
  settleBag(state, u);
  switch (cmd.type) {
    case 'equip': return equip(state, u, cmd.id === undefined ? u.bag[cmd.index] : u.bag.find(g => g.id === cmd.id), cmd.slot);
    case 'unequip': return unequip(state, u, cmd.slot, cmd.cell);
    case 'swapArms': return swapArms(state, u);
    case 'arrange': {
      const g = u.bag.find(x => x.id === cmd.id), there = u.bag.find(x => x.cell === cmd.cell);
      if (!g) return '가방에 없는 장비입니다';
      if (!(cmd.cell >= 0 && cmd.cell < bagSize(u))) return '없는 칸입니다';
      if (there && there !== g) there.cell = g.cell;
      g.cell = cmd.cell;
      return null;
    }
    case 'tidy': tidy(u); return null;
    case 'keepOld': if (cmd.on) u.keepOld = true; else delete u.keepOld; return null;
    case 'lock': {
      const g = findGear(u, cmd.id)?.g;
      if (!g) return '가지고 있지 않은 장비입니다';
      if (cmd.on) g.lock = true; else delete g.lock;
      return null;
    }
    case 'melt': case 'discard': {
      const list = cmd.type === 'melt' ? u.bag.filter(g => cmd.ids.includes(g.id!)) : u.bag[cmd.index] ? [u.bag[cmd.index]] : [];
      if (!list.length) return '가방에 없는 장비입니다';
      const go = list.filter(g => !g.lock);
      if (!go.length) return '잠근 장비는 녹일 수 없습니다';
      u.bag = u.bag.filter(g => !go.includes(g));
      const got = meltDown(state, state.civs[u.civId], go);
      if (!u.bot) pushEvent(state, `장비 ${go.length}개를 녹였습니다: ${got}`, u.civId, u.pos);
      return null;
    }
    case 'growBag': {
      const problem = growProblem(state, u);
      if (problem) return problem;
      payCost(state.civs[u.civId].stock, nextBag(u)!.cost); u.bagLevel = (u.bagLevel ?? 0) + 1;
      return null;
    }
    case 'belt': {
      if (!(cmd.key >= 0 && cmd.key < BELT.length)) return '없는 칸입니다';
      const belt = [...(u.belt ?? BELT)], from = cmd.what === null ? -1 : belt.indexOf(cmd.what);
      if (from >= 0) belt[from] = belt[cmd.key]; // 다른 칸에 있던 것이면 자리를 맞바꾼다.
      belt[cmd.key] = cmd.what; u.belt = belt;
      return null;
    }
    case 'stash': return stash(state, u, cmd.ids);
    case 'unstash': return unstash(state, u, cmd.id);
    case 'ask': return ask(state, u, cmd.item, cmd.on);
    case 'sell': return sell(state, u, cmd.id, cmd.price);
    case 'buyGear': return buyGear(state, u, cmd.civ, cmd.id);
    case 'reforge': return reforge(state, u, cmd.id);
    case 'reroll': return reroll(state, u, cmd.id, cmd.perk);
    case 'dressUp': return wardrobeCommand(state, u, cmd.part, cmd.look);
    default: return undefined;
  }
}
/** 번호 붙이기, 미뤄 둔 갈아입기, 이름표와 부탁, 장터의 떠돌이 상인, 떨어진 등짐 (1초에 한 번) */
export function stepBag(state: GameState): void {
  for (const u of state.units) if (u.hero) { settleBag(state, u); wearKit(state, u); grantLooks(state, u); }
  for (const c of state.civs) {
    if (c.asks?.length) c.asks = c.asks.filter(a => state.units.some(u => u.id === a.unit));
    if (c.chest) for (const g of c.chest) if (g.keep && state.time >= g.keep.until) delete g.keep;
    if (c.stall?.some(x => state.time >= x.until)) {
      const gone = c.stall.filter(x => state.time >= x.until);
      c.stall = c.stall.filter(x => !gone.includes(x));
      for (const x of gone) { const gold = traderGold(x.gear); c.stock.gold += gold; c.deeds.traded++; pushEvent(state, `떠돌이 상인이 ${nameOf(x.gear)}을(를) 금 ${gold}에 가져갔습니다`, c.id); }
    }
  }
  if (state.drops?.length) state.drops = state.drops.filter(d => state.time < d.until);
}
