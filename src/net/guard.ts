import { CARDS } from '../sim/card-list';
import { BUILDINGS, FACTIONS, FOLK_WARS, FOLK_WORKS, JOBS, POLICIES } from '../sim/config';
import { GOOD_NAMES, RECIPES } from '../sim/goods';
import { WEAR_SLOTS } from '../sim/bag';
import { DISHES, ITEMS, NPCS, SLOT_NAMES, VEHICLES } from '../sim/items';
import { PERKS } from '../sim/perks';
import { TECHS } from '../sim/techs';
import type { BeltId, CardId, Command, FactionId, Job, Order, Vec2, WearSlot } from '../sim/types';
import { LOOK_PARTS, LOOKS } from '../sim/wardrobe';
import { MODES } from './modes';
import { FRAME_COMMANDS, type Frame, type Pressed, type ToServer } from './protocol';

// 서버로 들어온 것은 모두 의심한다. 여기서 모양을 확인해 새로 만든 것만 규칙에 넘긴다.
// 누구의 명령인지는 보낸 글을 읽지 않고 자리에서 가져오므로, 남의 캐릭터나 문명을 움직일 수 없다.

export interface Owner { unitId: number; civId: number; /** 우리 편 캐릭터 */ allies: readonly number[] }
type Raw = Record<string, unknown>;
type Of<K extends Command['type']> = Extract<Command, { type: K }>;

const isRaw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
/** 표에 정말 있는 이름인가. '__proto__'나 'constructor'는 걸러진다. */
const named = <T extends string>(table: Record<T, unknown>, v: unknown): v is T => typeof v === 'string' && Object.prototype.hasOwnProperty.call(table, v);
const count = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
const num = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max;
const spot = (v: unknown, max: number): Vec2 | null => (isRaw(v) && num(v.x, max) && num(v.z, max) ? { x: v.x, z: v.z } : null);
const MAP = 400, ID = 1e9;
type Act = Of<'card'>['act'];
/** 한 번에 고를 수 있는 장비의 수. 가방과 보관함보다 넉넉하다. */
const idsOf = (v: unknown): number[] | null => (Array.isArray(v) && v.length > 0 && v.length <= 64 && v.every(x => count(x, ID)) ? [...new Set(v as number[])] : null);
const wearAt = (v: unknown): v is WearSlot => WEAR_SLOTS.includes(v as WearSlot);
const belted = (v: unknown): v is BeltId | null => v === null || v === 'potion' || v === 'meal' || v === 'bomb' || v === 'stone' || named(DISHES, v);
const ACTS: readonly Act[] = ['pick', 'gold', 'reroll', 'slot', 'clear', 'auto'];

function order(v: unknown, who: Owner): Order | null {
  if (!isRaw(v)) return null;
  if (v.type === 'auto') return { type: 'auto' };
  if (v.type === 'follow') return who.allies.includes(v.unitId as number) ? { type: 'follow', unitId: v.unitId as number } : null;
  const at = spot(v.at, MAP);
  return at && (v.type === 'guard' || v.type === 'attack') ? { type: v.type, at } : null;
}
/** 명령마다의 확인. 새 명령을 types.ts에 더하면 여기에도 한 줄을 더해야 타입 검사를 지난다. */
const RULES: { [K in Command['type']]: (r: Raw, who: Owner) => Of<K> | null } = {
  test: () => null, // 시험 모드의 명령은 서버에서 받지 않는다.
  heroInput: () => null, // 누르고 있는 것은 Frame으로만 받는다.
  dodge: (r, w) => { const dir = spot(r.dir, 2); return dir && { type: 'dodge', unitId: w.unitId, dir }; },
  skill: (r, w) => (count(r.slot, 9) ? { type: 'skill', unitId: w.unitId, slot: r.slot } : null),
  drink: (_, w) => ({ type: 'drink', unitId: w.unitId }),
  beat: (_, w) => ({ type: 'beat', unitId: w.unitId }),
  ride: (_, w) => ({ type: 'ride', unitId: w.unitId }),
  seat: (_, w) => ({ type: 'seat', unitId: w.unitId }),
  hitch: (_, w) => ({ type: 'hitch', unitId: w.unitId }),
  setJob: (r, w) => (named(JOBS, r.job) ? { type: 'setJob', unitId: w.unitId, job: r.job } : null),
  card: (r, w) => {
    if (!ACTS.includes(r.act as Act) || (r.index !== undefined && !count(r.index, 9)) || (r.card !== undefined && !named(CARDS, r.card)) || (r.job !== undefined && !named(JOBS, r.job))) return null;
    return { type: 'card', unitId: w.unitId, act: r.act as Act, ...(r.index !== undefined && { index: r.index as number }), ...(r.card !== undefined && { card: r.card as CardId }), ...(r.job !== undefined && { job: r.job as Job }) };
  },
  sideJob: (r, w) => (r.job === null || named(JOBS, r.job) ? { type: 'sideJob', unitId: w.unitId, job: r.job } : null),
  reload: (_, w) => ({ type: 'reload', unitId: w.unitId }),
  throw: (_, w) => ({ type: 'throw', unitId: w.unitId }),
  stone: (r, w) => ({ type: 'stone', unitId: w.unitId, aimed: r.aimed === true }),
  swapJob: (_, w) => ({ type: 'swapJob', unitId: w.unitId }),
  equip: (r, w) => (count(r.index, 99) && (r.id === undefined || count(r.id, ID)) && (r.slot === undefined || wearAt(r.slot)) ? { type: 'equip', unitId: w.unitId, index: r.index, ...(r.id !== undefined && { id: r.id }), ...(r.slot !== undefined && { slot: r.slot }) } : null),
  unequip: (r, w) => (wearAt(r.slot) && (r.cell === undefined || count(r.cell, 99)) ? { type: 'unequip', unitId: w.unitId, slot: r.slot, ...(r.cell !== undefined && { cell: r.cell }) } : null),
  swapArms: (_, w) => ({ type: 'swapArms', unitId: w.unitId }),
  arrange: (r, w) => (count(r.id, ID) && count(r.cell, 99) ? { type: 'arrange', unitId: w.unitId, id: r.id, cell: r.cell } : null),
  tidy: (_, w) => ({ type: 'tidy', unitId: w.unitId }),
  melt: (r, w) => { const ids = idsOf(r.ids); return ids && { type: 'melt', unitId: w.unitId, ids }; },
  keepOld: (r, w) => (typeof r.on === 'boolean' ? { type: 'keepOld', unitId: w.unitId, on: r.on } : null),
  lock: (r, w) => (count(r.id, ID) && typeof r.on === 'boolean' ? { type: 'lock', unitId: w.unitId, id: r.id, on: r.on } : null),
  growBag: (_, w) => ({ type: 'growBag', unitId: w.unitId }),
  belt: (r, w) => (count(r.key, 9) && belted(r.what) ? { type: 'belt', unitId: w.unitId, key: r.key, what: r.what } : null),
  stash: (r, w) => { const ids = idsOf(r.ids); return ids && { type: 'stash', unitId: w.unitId, ids }; },
  unstash: (r, w) => (count(r.id, ID) ? { type: 'unstash', unitId: w.unitId, id: r.id } : null),
  ask: (r, w) => (named(ITEMS, r.item) && typeof r.on === 'boolean' ? { type: 'ask', unitId: w.unitId, item: r.item, on: r.on } : null),
  sell: (r, w) => (count(r.id, ID) && count(r.price, 9) ? { type: 'sell', unitId: w.unitId, id: r.id, price: r.price } : null),
  buyGear: (r, w) => (count(r.civ, 9) && count(r.id, ID) ? { type: 'buyGear', unitId: w.unitId, civ: r.civ, id: r.id } : null),
  reforge: (r, w) => (count(r.id, ID) ? { type: 'reforge', unitId: w.unitId, id: r.id } : null),
  reroll: (r, w) => (count(r.id, ID) && named(PERKS, r.perk) ? { type: 'reroll', unitId: w.unitId, id: r.id, perk: r.perk } : null),
  dressUp: (r, w) => (named(LOOK_PARTS, r.part) && (r.look === null || named(LOOKS, r.look)) ? { type: 'dressUp', unitId: w.unitId, part: r.part, look: r.look } : null),
  discard: (r, w) => (count(r.index, 99) ? { type: 'discard', unitId: w.unitId, index: r.index } : null),
  craft: (r, w) => (r.item === 'potion' || r.item === 'ammo' || r.item === 'bomb' || named(ITEMS, r.item) ? { type: 'craft', unitId: w.unitId, item: r.item, gem: r.gem === true, ...(count(r.for, ID) && { for: r.for }) } : null),
  cook: (r, w) => (named(DISHES, r.dish) ? { type: 'cook', unitId: w.unitId, dish: r.dish } : null),
  eat: (r, w) => (named(DISHES, r.dish) ? { type: 'eat', unitId: w.unitId, dish: r.dish } : null),
  temper: (r, w) => (named(SLOT_NAMES, r.slot) && (r.id === undefined || count(r.id, ID)) ? { type: 'temper', unitId: w.unitId, slot: r.slot, ...(r.id !== undefined && { id: r.id }) } : null),
  refine: (r, w) => (named(RECIPES, r.good) && count(r.count, 999) ? { type: 'refine', unitId: w.unitId, good: r.good, count: r.count } : null),
  trade: (r, w) => (named(GOOD_NAMES, r.good) && typeof r.buy === 'boolean' ? { type: 'trade', unitId: w.unitId, good: r.good, buy: r.buy } : null),
  swap: (r, w) => (count(r.offer, 9) ? { type: 'swap', unitId: w.unitId, offer: r.offer } : null),
  favor: (_, w) => ({ type: 'favor', unitId: w.unitId }),
  hire: (r, w) => (named(NPCS, r.kind) ? { type: 'hire', unitId: w.unitId, kind: r.kind } : null),
  makeVehicle: (r, w) => (named(VEHICLES, r.vehicle) ? { type: 'makeVehicle', unitId: w.unitId, vehicle: r.vehicle } : null),
  upgrade: (r, w) => (count(r.buildingId, ID) ? { type: 'upgrade', civId: w.civId, buildingId: r.buildingId } : null),
  demolish: (r, w) => (count(r.buildingId, ID) ? { type: 'demolish', civId: w.civId, buildingId: r.buildingId } : null),
  learn: (r, w) => (named(TECHS, r.tech) ? { type: 'learn', civId: w.civId, tech: r.tech } : null),
  advanceEra: (_, w) => ({ type: 'advanceEra', civId: w.civId }),
  launch: (_, w) => ({ type: 'launch', civId: w.civId }),
  worldFeast: (_, w) => ({ type: 'worldFeast', civId: w.civId }),
  squadOrder: (r, w) => { const o = order(r.order, w); return o && count(r.squadId, ID) ? { type: 'squadOrder', civId: w.civId, squadId: r.squadId, order: o } : null; },
  setPolicy: (r, w) => (named(POLICIES, r.policy) ? { type: 'setPolicy', civId: w.civId, policy: r.policy } : null),
  placeLine: (r, w) => { const from = spot(r.from, MAP), to = spot(r.to, MAP); return from && to ? { type: 'placeLine', civId: w.civId, from, to, ...(r.plan === true && { plan: true }) } : null; },
  move: (r, w) => { const at = spot(r.at, MAP); return at && count(r.buildingId, ID) && num(r.rot, 100) ? { type: 'move', civId: w.civId, buildingId: r.buildingId, at, rot: r.rot } : null; },
  folkWork: (r, w) => (named(FOLK_WORKS, r.work) ? { type: 'folkWork', civId: w.civId, work: r.work } : null),
  folkWar: (r, w) => (!named(FOLK_WARS, r.war) ? null : r.war !== 'follow' ? { type: 'folkWar', civId: w.civId, war: r.war } : w.allies.includes(r.leadId as number) ? { type: 'folkWar', civId: w.civId, war: r.war, leadId: r.leadId as number } : null),
  place: (r, w) => { const at = spot(r.at, MAP); return at && named(BUILDINGS, r.building) && (r.rot === undefined || num(r.rot, 100)) ? { type: 'place', civId: w.civId, building: r.building, at, ...(r.rot !== undefined && { rot: r.rot }), ...(r.plan === true && { plan: true }) } : null; },
};
/** 받을 수 있는 명령의 이름들. 시험이 하나도 빠뜨리지 않고 넣어 보는 데 쓴다. */
export const COMMAND_TYPES = Object.keys(RULES) as Command['type'][];
export function readCommand(v: unknown, who: Owner): Command | null {
  if (!isRaw(v) || !named(RULES, v.type)) return null;
  return RULES[v.type](v, who);
}

function readPressed(v: unknown): Pressed | null {
  if (!Array.isArray(v) || v.length !== 6) return null;
  const [x, z, keys, ax, az, pitch] = v as unknown[];
  return num(x, 2) && num(z, 2) && count(keys, 63) && num(ax, 2) && num(az, 2) && num(pitch, 4) ? [x, z, keys, ax, az, pitch] : null;
}
/** 화면에 그대로 나가는 이름이라 글자와 숫자만 남긴다. */
export const cleanName = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 60).replace(/[^\p{L}\p{N} _-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 12) : '') || '이름 없는 불씨';

const stampOf = (v: unknown): { b?: string } => (typeof v === 'string' && /^[0-9a-f]{1,64}$/.test(v) ? { b: v } : {});
/** 받은 글을 읽는다. 모양이 틀리면 null. 명령은 자리를 알아야 하므로 아직 raw로 둔다. */
export type Read = Exclude<ToServer, Frame> | (Omit<Frame, 'c'> & { c: unknown[] });
export function readMessage(text: string): Read | null {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!isRaw(v)) return null;
  switch (v.t) {
    case 'f': { const i = readPressed(v.i), c = v.c ?? []; return i && count(v.n, 1e9) && count(v.s, 1000) && Array.isArray(c) && c.length <= FRAME_COMMANDS ? { t: 'f', n: v.n, i, s: v.s, c } : null; }
    case 'new': return count(v.v, 1e6) ? { t: 'new', v: v.v, name: cleanName(v.name), ...stampOf(v.b) } : null;
    case 'join': return count(v.v, 1e6) && typeof v.code === 'string' && v.code.length <= 12 && (v.key === undefined || (typeof v.key === 'string' && v.key.length <= 64)) ? { t: 'join', v: v.v, name: cleanName(v.name), code: v.code.toUpperCase(), ...(v.key !== undefined && { key: v.key }), ...stampOf(v.b) } : null;
    case 'set': return { t: 'set', ...(v.name !== undefined && { name: cleanName(v.name) }), ...(named(FACTIONS, v.faction) && { faction: v.faction as FactionId }), ...(typeof v.ready === 'boolean' && { ready: v.ready }) };
    case 'rule': return { t: 'rule', ...((v.difficulty === 'easy' || v.difficulty === 'normal') && { difficulty: v.difficulty }), ...(named(MODES, v.mode) && { mode: v.mode }), ...(typeof v.fill === 'boolean' && { fill: v.fill }) };
    case 'ping': return num(v.at, 1e15) ? { t: 'ping', at: v.at } : null;
    case 'start': case 'again': case 'quit': case 'sync': return { t: v.t };
    default: return null;
  }
}
