import { dayPart } from '../sim/clock';
import { DAY, MATCH_SECONDS } from '../sim/config';
import type { GameState } from '../sim/types';

// 하루의 때와 한 판의 계절. 보기와 듣기에만 쓰고 규칙에는 영향이 없다. three.js를 쓰지 않아 소리와 화면 글에서도 부를 수 있다.

export type Hour = 'dawn' | 'morning' | 'noon' | 'afternoon' | 'dusk' | 'night';
const HOURS: [number, Hour][] = [[0, 'morning'], [0.13, 'noon'], [0.45, 'afternoon'], [DAY.dusk - 0.03, 'dusk'], [DAY.night + 0.02, 'night'], [DAY.dawn - 0.015, 'dawn']];
/** 지금이 하루의 어느 때인지와 그 때가 지나간 정도 t 0~1 */
export function hourOf(time: number): { hour: Hour; t: number } {
  const p = dayPart(time);
  let i = HOURS.length - 1;
  while (HOURS[i][0] > p) i--;
  return { hour: HOURS[i][1], t: (p - HOURS[i][0]) / ((HOURS[i + 1]?.[0] ?? 1) - HOURS[i][0]) };
}

export type Season = 'spring' | 'summer' | 'autumn' | 'late';
/** 한 판이 봄에서 늦가을까지 간다. turn은 풀과 잎이 물드는 빛깔(밝기 1에 맞춘 rgb)과 정도, fall은 잎이 지는 정도 0~1 */
export interface SeasonLook { season: Season; turn: [number, number, number, number]; fall: number }
const YEAR: [number, Season, SeasonLook['turn'], number][] = [
  [0, 'spring', [0.86, 1.2, 0.36, 0.42], 0.1], [0.22, 'summer', [0.8, 1.16, 0.4, 0], 0], [0.5, 'summer', [1.1, 1.05, 0.36, 0.12], 0.05],
  [0.72, 'autumn', [1.5, 0.96, 0.26, 0.62], 0.7], [0.88, 'autumn', [1.55, 0.92, 0.3, 0.74], 1], [1, 'late', [1.36, 0.94, 0.5, 0.78], 0.6],
];
export function seasonOf(state: GameState, time = state.time): SeasonLook {
  if (state.mode === 'duel') return { season: 'summer', turn: [...YEAR[1][2]], fall: 0 };
  const p = Math.min(1, Math.max(0, time / MATCH_SECONDS));
  let i = 0;
  while (i < YEAR.length - 2 && YEAR[i + 1][0] <= p) i++;
  const a = YEAR[i], b = YEAR[i + 1], t = (p - a[0]) / (b[0] - a[0]), mix = (x: number, y: number) => x + (y - x) * t;
  return { season: t < 0.5 ? a[1] : b[1], turn: a[2].map((v, k) => mix(v, b[2][k])) as SeasonLook['turn'], fall: mix(a[3], b[3]) };
}
