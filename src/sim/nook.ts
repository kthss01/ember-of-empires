import { BEAT, HERO } from './config';
import { traitOf } from './civs';
import { isNight } from './clock';
import { note } from './combat';
import { PRODUCE, scaleCost, costEntries } from './goods';
import { atWar } from './law';
import { linkPower } from './links';
import type { Lookup } from './lookup';
import { gap } from './shape';
import { levelPower, powerOf, train } from './stats';
import type { Building, Cost, GameState, Unit } from './types';

// 건물 곁에서 E로 하는 일. 그 건물에서만 할 수 있고, 몸이 거기 있어야 얻는다.
export type NookKind = 'reap' | 'read' | 'rest';
export interface Nook { b: Building; kind: NookKind; /** 다시 할 수 있을 때까지 남은 초 */ wait: number }
export const NOOK = {
  near: 2.4,
  /** 밭: every초에 한 번, 밭이 저절로 내는 minutes분 몫을 한꺼번에 거둔다. */
  reap: { every: 60, minutes: 1 },
  /** 배움터: 읽는 동안 1초에 쌓이는 지식 */
  read: 0.2,
  /** 쉬기: 1초에 낫는 체력의 비율과 오르는 온기. 싸움이 끝나고 calm초 뒤부터 */
  rest: { hp: 0.08, warmth: 12, calm: HERO.calm },
};
const tired = (u: Unit): boolean => u.hp < u.maxHp - 0.5 || u.warmth < 95;
/** 지금 곁에서 할 수 있는 일. 가까운 건물을 먼저 본다. */
export function nookNear(state: GameState, L: Lookup, u: Unit): Nook | null {
  if (state.mode !== 'match') return null;
  let best: Nook | null = null, near = NOOK.near;
  for (const b of L.buildings[u.civId]) {
    if (b.progress < 1) continue;
    const kind: NookKind | null = b.type === 'farm' ? 'reap' : b.type === 'academy' ? 'read' : b.type === 'house' || b.type === 'hall' ? 'rest' : null, d = kind ? gap(b, u.pos) : Infinity;
    if (!kind || d >= near) continue;
    if (kind === 'rest' && (!tired(u) || atWar(state) || state.time - Math.max(u.foughtAt, u.hurtAt) < NOOK.rest.calm)) continue;
    near = d; best = { b, kind, wait: kind === 'reap' ? Math.max(0, (b.reapedAt ?? -NOOK.reap.every) + NOOK.reap.every - state.time) : 0 };
  }
  return best;
}
/** 한 번에 거둘 양 */
export function reapOf(state: GameState, b: Building): Cost {
  if (traitOf(state.civs[b.civId]).flood && isNight(state.time)) return {}; // 넘치는 밤에는 밭이 쉰다.
  const k = NOOK.reap.minutes * levelPower(b) * (powerOf(state, b.civId, 'garden') ? 1.6 : 1) * (1 + linkPower(state, b, 'crop'));
  return scaleCost(PRODUCE.farm, k, Math.round);
}
export function reap(state: GameState, u: Unit, b: Building): void {
  const stock = state.civs[u.civId].stock, got = costEntries(reapOf(state, b));
  if (!got.length) return; // 밤에 쉬는 밭
  b.reapedAt = state.time;
  for (const [g, n] of got) { stock[g] += n; note(state, { at: b.pos, kind: 'gain', amount: n, by: u.id, to: u.id, good: g }); }
  train(u, 'gatherer', 3);
}
export function read(state: GameState, u: Unit, b: Building, dt: number): void {
  state.civs[u.civId].knowledge += NOOK.read * levelPower(b) * (1 + u.rhythm * BEAT.bonus) * dt;
}
export function rest(state: GameState, u: Unit, b: Building, dt: number): void {
  u.hp = Math.min(u.maxHp, u.hp + u.maxHp * NOOK.rest.hp * (1 + linkPower(state, b, 'rest')) * dt);
  u.warmth = Math.min(100, u.warmth + NOOK.rest.warmth * dt);
}
