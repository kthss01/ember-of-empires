import { TILE, TRAITS, type Trait } from './config';
import { isNight } from './clock';
import { costEntries, GOOD_NAMES, PRODUCE, RECIPES } from './goods';
import { ownerAt } from './law';
import type { Building, BuildingType, Camp, Civ, Cost, GameState, Unit, Vec2 } from './types';
import { dist, pushEvent, tileCenter } from './util';

// 네 문명의 능력이 하는 일. 값은 config.ts의 TRAITS에, 뜻은 docs/08-civilizations.md에 있다.
// 다른 파일은 여기의 함수를 한 줄씩 부르기만 한다. 능력이 없는 문명에게는 아무 일도 하지 않는다.

const NONE: Partial<Trait> = {};
/** 문명의 능력. 야만인도 안쪽에서는 문명 아이디를 가지지만 능력은 없다. */
export const traitOf = (c: Civ): Partial<Trait> => (c.wild ? NONE : TRAITS[c.factionId]);

// ---------- 로마 ----------

/** 우리 땅 위에서 걷는 속도 배율 */
export function roadPace(s: GameState, u: Unit): number {
  const road = traitOf(s.civs[u.civId]).road;
  return road && ownerAt(s, u.pos) === u.civId ? 1 + road : 1;
}
/** 성벽, 성문, 가시덫을 우리 땅 밖의 이 자리에 세울 수 있는가. 남의 땅에는 세울 수 없다. */
export function mayCamp(s: GameState, civId: number, type: BuildingType, at: Vec2): boolean {
  const spade = traitOf(s.civs[civId]).spade;
  return !!spade && (type === 'wall' || type === 'gate' || type === 'trap') && ownerAt(s, at) === -1 && s.tiles.some((t, i) => t === civId && dist(tileCenter(i), at) <= spade.reach + TILE / 2);
}
/** 곁의 용병과 방패를 맞댔을 때 받는 피해의 배율 */
export function wallOfShields(s: GameState, u: Unit): number {
  const spec = traitOf(s.civs[u.civId]).shields;
  if (!spec || u.squadId === null) return 1;
  let n = 0;
  for (const x of s.units) if (x.civId === u.civId && x.squadId !== null && x.activity !== 'down' && dist(x.pos, u.pos) <= spec.near) n++;
  return n >= spec.count ? 1 - spec.cut : 1;
}

// ---------- 이집트 ----------

/** 강이 넘친 밤에 빨라지는 짓기 */
export const floodBuild = (s: GameState, c: Civ): number => (isNight(s.time) ? traitOf(c).flood?.build ?? 0 : 0);
/** 문명 능력으로 더 지을 수 있는 수. 시대와 땅으로 정한 한도에 더한다. */
export const extraLimit = (c: Civ, type: BuildingType): number => (type === 'farm' ? traitOf(c).flood?.farms ?? 0 : 0);
/** 밭이 이번 1초에 내는 것. 이집트의 밭은 밤에 쉬고 새벽에 한꺼번에 낸다. */
export function farmYield(s: GameState, c: Civ): Cost {
  const flood = traitOf(c).flood, now = Math.floor(s.time), out: Cost = {};
  if (flood && isNight(now)) return out;
  for (const [g, n] of costEntries(PRODUCE.farm)) out[g] = n / 60;
  if (flood && now > 0 && isNight(now - 1)) for (const [g, n] of costEntries(flood.crop)) out[g] = (out[g] ?? 0) + n;
  return out;
}
/** 물이 넘치고 빠지는 때를 알리고, 새벽에는 강물의 높이를 적어 지식을 얻는다 (1초에 한 번). got은 이번에 밭에서 거둔 것, fields는 다 지은 밭의 수 */
export function turnFlood(s: GameState, c: Civ, got: Cost, fields: number): void {
  const now = Math.floor(s.time), flood = traitOf(c).flood;
  if (!flood || now < 1 || isNight(now) === isNight(now - 1)) return;
  if (isNight(now)) pushEvent(s, '강물이 넘쳤습니다. 새벽까지 밭이 쉬고 짓기가 빨라집니다', c.id);
  else if (fields > 0) {
    const lore = flood.lore.each * Math.min(flood.lore.fields, fields); c.knowledge += lore;
    pushEvent(s, `물이 빠졌습니다. 밭에서 거둔 것: ${costEntries(got).filter(([, n]) => n >= 1).map(([g, n]) => `${GOOD_NAMES[g]} ${Math.round(n)}`).join(', ')}. 강물의 높이를 적어 지식 ${lore}`, c.id, undefined, 'reward');
  }
}
/** 금 due만큼의 품삯을 곡식과 금으로 나눈 것. 남겨 둘 곡식은 건드리지 않는다. */
export function splitPay(c: Civ, due: number): { food: number; gold: number } {
  const pay = traitOf(c).grainPay;
  if (!pay) return { food: 0, gold: due };
  const food = Math.min(due * pay.rate, Math.max(0, c.stock.food - pay.keep));
  return { food, gold: due - food / pay.rate };
}
/** 오래 버틴 기념비와 걸작이 문화를 더 내는 배율 */
export function ageOf(s: GameState, b: Building): number {
  const spec = traitOf(s.civs[b.civId]).lasting;
  return spec && b.doneAt !== undefined && (b.type === 'monument' || b.type === 'wonder') ? 1 + Math.min(spec.max, Math.floor((s.time - b.doneAt) / spec.every + 1e-9) * spec.gain) : 1;
}

// ---------- 중국 ----------

/** 벼림터에 지금 만들 수 있는 재료가 두 가지 이상 걸려 있을 때의 가공 배율 */
export function divisionOf(s: GameState, b: Building): number {
  const c = s.civs[b.civId], more = traitOf(c).division;
  if (!more || b.queue.length < 2) return 1;
  // 재료가 없는 것을 걸어만 두고 덤을 받을 수는 없다.
  return b.queue.filter(q => q.wait > 0 || costEntries(RECIPES[q.good].cost).every(([g, n]) => c.stock[g] >= n)).length >= 2 ? 1 + more : 1;
}
/** 만든 장비가 쌓여 용병의 체력과 피해에 더해지는 비율 */
export function arsenalOf(c: Civ): number {
  const spec = traitOf(c).arsenal;
  return spec ? Math.min(spec.max, Math.floor(c.deeds.crafted / spec.every) * spec.gain) : 0;
}
/** 깨달음을 얻은 자리에서 받는 지식 */
export const insightGift = (c: Civ): number => { const r = traitOf(c).records; return r && c.era >= r.era ? r.knowledge : 0; };
/** 깨달은 기술을 깎아 주는 비율 */
export const INSIGHT = 0.4;
export const insightOff = (c: Civ): number => { const r = traitOf(c).records; return r && c.era >= r.era ? r.off : INSIGHT; };

// ---------- 아즈텍 ----------

/** 이 야영지가 1분마다 보내는 자원. 아직 쓸 줄 모르는 구리는 돌터부터 온다. */
export function tributeOf(s: GameState, camp: Camp): Cost {
  const c = camp.cleared && camp.heldBy != null ? s.civs[camp.heldBy] : null, all = c && traitOf(c).tribute?.[camp.level - 1], out: Cost = {}, owner = ownerAt(s, camp.pos);
  if (!c || !all || (owner !== -1 && owner !== c.id)) return out;
  for (const [g, n] of costEntries(all)) if (g !== 'copper' || c.era >= 1) out[g] = n;
  return out;
}
/** 조공을 거둔다 (1초에 한 번) */
export function stepTribute(s: GameState): void {
  for (const camp of s.camps) if (camp.heldBy != null) for (const [g, n] of costEntries(tributeOf(s, camp))) s.civs[camp.heldBy].stock[g] += n / 60;
}
/** 야영지를 몰아낸 문명이 조공을 받을 줄 알면 적어 둔다. */
export function holdCamp(s: GameState, camp: Camp, civId: number): void {
  if (!traitOf(s.civs[civId]).tribute) return;
  camp.heldBy = civId;
  const all = costEntries(tributeOf(s, camp));
  if (all.length) pushEvent(s, `조공을 받기 시작했습니다. 1분마다 ${all.map(([g, n]) => `${GOOD_NAMES[g]} ${n}`).join(', ')}`, civId, camp.pos, 'reward');
}
/** 쓰러뜨린 사람이 되찾는 힘 */
export function feelMomentum(s: GameState, u: Unit, staminaMax: number): void {
  const spec = traitOf(s.civs[u.civId]).momentum;
  if (!spec || !u.hero || u.activity === 'down') return;
  u.stamina = Math.min(staminaMax, u.stamina + spec.stamina);
  u.hp = Math.min(u.maxHp, u.hp + u.maxHp * spec.hp);
  // 더 센 바람을 타고 있으면 그대로 둔다.
  if (s.time >= u.haste.until || u.haste.power <= spec.speed) u.haste = { until: s.time + spec.seconds, power: spec.speed };
}
