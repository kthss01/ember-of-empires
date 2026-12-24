import { BARRIER, BUILDINGS } from './config';
import type { Building, BuildingType, Vec2 } from './types';
import { length } from './util';

export const isBarrier = (t: BuildingType): boolean => t === 'wall' || t === 'gate';

/** 성벽이 뻗은 방향. 모델의 rotation.y = rot과 같다. */
export const along = (rot: number): Vec2 => ({ x: Math.cos(rot), z: -Math.sin(rot) });

/** 성벽 기준 좌표: a는 길이 방향, c는 두께 방향 */
export function toLocal(center: Vec2, rot: number, p: Vec2): { a: number; c: number } {
  const dx = p.x - center.x, dz = p.z - center.z, cos = Math.cos(rot), sin = Math.sin(rot);
  return { a: dx * cos - dz * sin, c: dx * sin + dz * cos };
}

/** 건물 겉면까지의 거리. 안쪽이면 0 이하 */
export function gapTo(type: BuildingType, center: Vec2, rot: number, p: Vec2): number {
  if (!isBarrier(type)) return length(p.x - center.x, p.z - center.z) - BUILDINGS[type].radius;
  const { a, c } = toLocal(center, rot, p);
  return length(Math.max(0, Math.abs(a) - BARRIER.halfLength), Math.max(0, Math.abs(c) - BARRIER.halfThick));
}
export const gap = (b: Building, p: Vec2): number => gapTo(b.type, b.pos, b.rot, p);

/** 몸이 겹쳤으면 가장 가까운 겉면으로 밀어낸다. */
export function pushOut(b: Building, p: Vec2, body: number): void {
  if (!isBarrier(b.type)) {
    const min = BUILDINGS[b.type].radius + body, dx = p.x - b.pos.x, dz = p.z - b.pos.z, d2 = dx * dx + dz * dz;
    if (d2 >= min * min) return;
    const d = Math.sqrt(d2);
    p.x = b.pos.x + (d > 0.001 ? dx / d : 1) * min; p.z = b.pos.z + (d > 0.001 ? dz / d : 0) * min;
    return;
  }
  const { a, c } = toLocal(b.pos, b.rot, p), L = BARRIER.halfLength, T = BARRIER.halfThick;
  const ca = Math.max(-L, Math.min(L, a)), cc = Math.max(-T, Math.min(T, c)), da = a - ca, dc = c - cc, d = length(da, dc);
  if (d >= body) return;
  let na = a, nc = c;
  if (d > 0.001) { na = ca + (da / d) * body; nc = cc + (dc / d) * body; }
  else if (L - Math.abs(a) < T - Math.abs(c)) na = (a < 0 ? -1 : 1) * (L + body);
  else nc = (c < 0 ? -1 : 1) * (T + body);
  const cos = Math.cos(b.rot), sin = Math.sin(b.rot);
  p.x = b.pos.x + na * cos + nc * sin; p.z = b.pos.z - na * sin + nc * cos;
}
