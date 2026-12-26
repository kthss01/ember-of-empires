import { GRID, TILE, WORLD } from './config';
import type { EventKind, GameEvent, GameState, Vec2 } from './types';

/** Math.hypot은 느리고 브라우저마다 끝자리가 다를 수 있어 쓰지 않는다. */
export const length = (x: number, z: number): number => Math.sqrt(x * x + z * z);
export const dist = (a: Vec2, b: Vec2): number => length(a.x - b.x, a.z - b.z);
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 상태에 저장되는 난수. 같은 씨앗과 명령이면 항상 같은 결과가 나온다. */
export function random(state: { rng: number }): number {
  state.rng = (state.rng + 0x6d2b79f5) | 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function tileIndex(p: Vec2): number {
  const tx = Math.floor((p.x + WORLD / 2) / TILE);
  const tz = Math.floor((p.z + WORLD / 2) / TILE);
  if (tx < 0 || tz < 0 || tx >= GRID || tz >= GRID) return -1;
  return tz * GRID + tx;
}

export const tileCenter = (i: number): Vec2 => ({
  x: ((i % GRID) + 0.5) * TILE - WORLD / 2,
  z: (Math.floor(i / GRID) + 0.5) * TILE - WORLD / 2,
});

export function pushEvent(state: GameState, text: string, civId: number | null = null, at?: Vec2, kind?: EventKind, by?: number, more?: Partial<GameEvent>): void {
  // 없는 값은 아예 넣지 않아야 저장했다가 불러온 상태와 같다.
  state.events.push({ id: state.nextId++, time: state.time, civId, text, ...(at && { at: { ...at } }), ...(kind && { kind }), ...(by !== undefined && { by }), ...more });
  if (state.events.length > 40) state.events.shift();
}

export function nearest<T extends { pos: Vec2 }>(items: Iterable<T>, from: Vec2, max = Infinity, ok?: (t: T) => boolean): T | null {
  let best: T | null = null;
  let bestD = max;
  for (const it of items) {
    if (ok && !ok(it)) continue;
    const d = dist(it.pos, from);
    if (d < bestD) { bestD = d; best = it; }
  }
  return best;
}

/** 이 판을 시작한 문명의 수. 무너진 문명도 세므로 판 도중에 문턱이 바뀌지 않는다. */
export const civCount = (state: GameState): number => state.civs.reduce((n, c) => n + (c.wild ? 0 : 1), 0);
/** 문명이 둘, 셋, 넷일 때의 값을 적은 목록에서 고른다. 목록이 짧으면 마지막 값을 쓴다. */
export const byCount = <T>(list: T[], civs: number): T => list[Math.min(list.length - 1, Math.max(0, civs - 2))];
