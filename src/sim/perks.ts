import { ITEMS } from './items';
import type { Gear, Grade, ItemId, PerkId, Slot, Unit } from './types';
import { random } from './util';

// 희귀와 최고급에 붙는 덤. 한 줄로 이해되는 것만 두고, 확률로 터지는 것은 넣지 않는다.
// 여기서는 무엇이 붙고 얼마인지만 정한다. 효과를 세는 곳은 stats.ts, combat.ts, skills.ts, work.ts다.

export interface PerkSpec { name: string; desc: string; value: number; on: Slot[]; /** 활과 총에는 붙지 않는다. */ melee?: boolean }
export const PERKS: Record<PerkId, PerkSpec> = {
  sharp: { name: '날카로움', desc: '피해 +6%', value: 0.06, on: ['weapon'] },
  heavy: { name: '묵직함', desc: '비틀거리게 하는 힘 +15%', value: 0.15, on: ['weapon'] },
  breaker: { name: '돌깨기', desc: '건물 피해 +20%', value: 0.2, on: ['weapon'], melee: true },
  light: { name: '가뿐함', desc: '스킬에 드는 기력 -12%', value: 0.12, on: ['weapon'] },
  thick: { name: '두툼함', desc: '체력 +12', value: 12, on: ['body', 'head'] },
  knot: { name: '든든한 매듭', desc: '막을 때 드는 기력 -12%', value: 0.12, on: ['body', 'head'] },
  cozy: { name: '포근함', desc: '추위 막기 +15%', value: 0.15, on: ['body', 'cloak'] },
  swift: { name: '잰걸음', desc: '이동 +2%', value: 0.02, on: ['feet', 'cloak'] },
  breath: { name: '깊은 숨', desc: '기력 회복 +8%', value: 0.08, on: ['feet', 'head'] },
  handy: { name: '손에 익음', desc: '일하는 빠르기 +10%', value: 0.1, on: ['axe', 'pick', 'hammer'] },
  thrifty: { name: '알뜰함', desc: '곁들여 나오는 것이 30% 더 자주', value: 0.3, on: ['axe', 'pick'] },
  sack: { name: '큰 자루', desc: '등짐 +6', value: 6, on: ['axe', 'pick', 'hammer'] },
};
export const PERK_IDS = Object.keys(PERKS) as PerkId[];

/** 이 물건에 붙을 수 있는 덤. 장신구에는 붙지 않는다. */
export function perksFor(item: ItemId): PerkId[] {
  const s = ITEMS[item];
  return PERK_IDS.filter(p => PERKS[p].on.includes(s.slot) && !(PERKS[p].melee && (s.weapon === 'bow' || s.weapon === 'gun')));
}
/** 이 등급에 붙는 덤의 수 */
export const perkCount = (grade: Grade): number => Math.max(0, grade - 1);
/** 새 덤 하나. 이미 있는 것은 다시 나오지 않는다. */
export function rollPerk(state: { rng: number }, item: ItemId, have: readonly PerkId[]): PerkId | null {
  const pool = perksFor(item).filter(p => !have.includes(p));
  return pool.length ? pool[Math.floor(random(state) * pool.length)] : null;
}
export function rollPerks(state: { rng: number }, item: ItemId, grade: Grade): PerkId[] {
  const out: PerkId[] = [];
  for (let i = perkCount(grade); i > 0; i--) { const p = rollPerk(state, item, out); if (p) out.push(p); }
  return out;
}
/** 몸에 걸친 장비의 이 덤을 모두 더한 값. 쉬고 있는 둘째 무기는 세지 않는다. */
export function perkSum(u: Unit, id: PerkId): number {
  let n = 0;
  for (const k in u.gear) if (u.gear[k as Slot]?.perks?.includes(id)) n += PERKS[id].value;
  return n;
}
/** 이 장비 하나에 붙은 값 */
export const perkOf = (g: Gear | null | undefined, id: PerkId): number => (g?.perks?.includes(id) ? PERKS[id].value : 0);
