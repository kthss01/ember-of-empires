import { isBarrier } from './shape';
import type { Building, GameState, Unit, Vec2, Vehicle } from './types';
import { tileIndex } from './util';

// 영토의 법. 공방전이 아닐 때 우리 땅은 다른 문명에게서 안전하다. 야만인과 짐승은 법을 모른다.
export const atWar = (state: GameState): boolean => state.siege.phase === 'active';
export const ownerAt = (state: GameState, at: Vec2): number => state.tiles[tileIndex(at)] ?? -1;

/** 시험 모드에서 '다치지 않기'를 켠 사람인가. 탈것은 탄 사람을 따른다. */
export const unharmed = (state: GameState, id: number): boolean => !!state.sandbox?.safe && state.sandbox.by === id;
/** by 문명이 이 유닛을 다치게 할 수 있는가 */
export function mayHurt(state: GameState, by: number, foe: Unit): boolean {
  if (by === foe.civId || foe.activity === 'down' || foe.inside !== undefined) return false;
  if (state.mode === 'duel' || state.civs[by].wild || state.civs[foe.civId].wild || atWar(state)) return true;
  // 우리 땅에 들어온 침입자는 우리가 때릴 수 있고, 침입자는 땅 주인을 때릴 수 없다.
  return ownerAt(state, foe.pos) !== foe.civId;
}
/** 건물은 공방전에서만 다친다. 야만인은 언제든 부술 수 있지만 화톳마루는 건드리지 못한다(combat.ts). 주인의 땅 밖에 선 성벽, 성문, 덫(b)은 평화 때도 부술 수 있다. */
export const mayBreak = (state: GameState, by: number, owner: number, b?: Building): boolean =>
  by !== owner && (atWar(state) || state.civs[by].wild || (!!b && (isBarrier(b.type) || b.type === 'trap') && ownerAt(state, b.pos) !== owner));

/** 탈것도 사람과 같은 법을 따른다. 주인의 땅에 있으면 평화 때 안전하다. */
export const mayWreck = (state: GameState, by: number, v: Vehicle): boolean =>
  by !== v.civId && (state.mode === 'duel' || state.civs[by].wild || atWar(state) || ownerAt(state, v.pos) !== v.civId);

/** 이 자리의 자원을 캘 수 있는가. 남의 땅은 공방전 동안에만 캘 수 있다. */
export function gatherProblem(state: GameState, civId: number, at: Vec2): string | null {
  const owner = ownerAt(state, at);
  return owner === -1 || owner === civId || atWar(state) ? null : '다른 문명의 땅입니다. 공방전 때만 캘 수 있습니다';
}
