import { HAMLET, SIZE, SPACING } from './config';
import type { Building, BuildingType, Vec2 } from './types';
import { length } from './util';

export const isBarrier = (t: BuildingType): boolean => t === 'wall' || t === 'gate';
/** 밟고 지나다니는 건물 (밭, 가시덫) */
export const isOpen = (t: BuildingType): boolean => !!SIZE[t].open;
/** 가운데에서 가장 먼 모서리까지의 거리 */
export const reachOf = (t: BuildingType): number => (SIZE[t].round ? SIZE[t].w / 2 : length(SIZE[t].w / 2, SIZE[t].d / 2));

/** 성벽이 뻗은 방향. 모델의 rotation.y = rot과 같다. */
export const along = (rot: number): Vec2 => ({ x: Math.cos(rot), z: -Math.sin(rot) });

/** 건물 기준 좌표: a는 너비(성벽은 길이) 방향, c는 깊이(두께) 방향 */
export function toLocal(center: Vec2, rot: number, p: Vec2): { a: number; c: number } {
  const dx = p.x - center.x, dz = p.z - center.z, cos = Math.cos(rot), sin = Math.sin(rot);
  return { a: dx * cos - dz * sin, c: dx * sin + dz * cos };
}
/** 건물 기준 좌표를 땅의 좌표로 */
export const toWorld = (center: Vec2, rot: number, a: number, c: number): Vec2 => ({ x: center.x + a * Math.cos(rot) + c * Math.sin(rot), z: center.z - a * Math.sin(rot) + c * Math.cos(rot) });
/** 밑변의 네 귀퉁이. 둥근 건물은 앞뒤와 양옆 */
export function corners(type: BuildingType, center: Vec2, rot: number): Vec2[] {
  const { w, d, round } = SIZE[type], a = w / 2, c = d / 2;
  return (round ? [[a, 0], [0, c], [-a, 0], [0, -c]] : [[a, c], [-a, c], [-a, -c], [a, -c]]).map(([x, z]) => toWorld(center, rot, x, z));
}

/** 건물 겉면까지의 거리. 안쪽이면 0 이하 */
export function gapTo(type: BuildingType, center: Vec2, rot: number, p: Vec2): number {
  const { w, d, round } = SIZE[type];
  if (round) return length(p.x - center.x, p.z - center.z) - w / 2;
  const { a, c } = toLocal(center, rot, p);
  return length(Math.max(0, Math.abs(a) - w / 2), Math.max(0, Math.abs(c) - d / 2));
}
export const gap = (b: Building, p: Vec2): number => gapTo(b.type, b.pos, b.rot, p);

/** 두 밑변 사이의 거리. 겹치면 0 */
export function between(ta: BuildingType, a: Vec2, ra: number, tb: BuildingType, b: Vec2, rb: number): number {
  if (SIZE[tb].round) return Math.max(0, gapTo(ta, a, ra, b) - SIZE[tb].w / 2);
  if (SIZE[ta].round) return Math.max(0, gapTo(tb, b, rb, a) - SIZE[ta].w / 2);
  const A = corners(ta, a, ra), B = corners(tb, b, rb);
  // 네모끼리는 어느 변의 방향으로도 갈라지지 않으면 겹친 것이고, 떨어졌으면 한쪽 귀퉁이가 가장 가깝다.
  const split = [ra, rb].some(rot => [along(rot), { x: Math.sin(rot), z: Math.cos(rot) }].some(n => {
    const on = (ps: Vec2[]) => ps.map(p => p.x * n.x + p.z * n.z), u = on(A), v = on(B);
    return Math.max(...u) <= Math.min(...v) || Math.max(...v) <= Math.min(...u);
  }));
  return split ? Math.min(...A.map(p => gapTo(tb, b, rb, p)), ...B.map(p => gapTo(ta, a, ra, p))) : 0;
}

/** 몸이 겹쳤으면 가장 가까운 겉면으로 밀어낸다. 밟는 건물은 밀지 않는다. */
export function pushOut(b: Building, p: Vec2, body: number): void {
  const { w, d, round, open } = SIZE[b.type];
  if (open) return;
  if (!round) { pushBox(b, p, body, 0, w / 2, d / 2); return; }
  const min = w / 2 + body, dx = p.x - b.pos.x, dz = p.z - b.pos.z, d2 = dx * dx + dz * dz;
  if (d2 >= min * min) return;
  const far = Math.sqrt(d2);
  p.x = b.pos.x + (far > 0.001 ? dx / far : 1) * min; p.z = b.pos.z + (far > 0.001 ? dz / far : 0) * min;
}
/** 우리 편 성문: 가운데 길은 지나가고 양옆 문루만 막는다. */
export function pushPosts(b: Building, p: Vec2, body: number): void {
  const { w, d } = SIZE[b.type], half = (w - SPACING.way) / 4;
  for (const side of [-1, 1]) pushBox(b, p, body, side * (w / 2 - half), half, d / 2);
}
/** 가운데에서 너비 방향으로 off만큼 옮긴 네모(반 너비 L, 반 깊이 T) 밖으로 밀어낸다. */
function pushBox(b: Building, p: Vec2, body: number, off: number, L: number, T: number): void {
  const at = toLocal(b.pos, b.rot, p), a = at.a - off, c = at.c;
  if (Math.abs(a) >= L + body || Math.abs(c) >= T + body) return;
  const ca = Math.max(-L, Math.min(L, a)), cc = Math.max(-T, Math.min(T, c)), da = a - ca, dc = c - cc, d = length(da, dc);
  if (d >= body) return;
  let na = a, nc = c;
  if (d > 0.001) { na = ca + (da / d) * body; nc = cc + (dc / d) * body; }
  else if (L - Math.abs(a) < T - Math.abs(c)) na = (a < 0 ? -1 : 1) * (L + body);
  else nc = (c < 0 ? -1 : 1) * (T + body);
  const to = toWorld(b.pos, b.rot, na + off, nc);
  p.x = to.x; p.z = to.z;
}

// ---------- 이웃 마을 ----------

/** 둥근 벽. r은 반지름, turn은 등진 방향 */
export interface Round extends Vec2 { r: number; turn: number }
/** 이웃 마을의 오두막 셋과 우물. 들어갈 수 없는 둥근 자리로 본다. */
export function hamletWalls(at: Vec2): Round[] {
  const back = Math.atan2(at.x, at.z), put = (turn: number, away: number, r: number) => ({ x: at.x + Math.sin(back + turn) * away, z: at.z + Math.cos(back + turn) * away, r, turn: back + turn });
  return [...HAMLET.huts.map(h => put(h.turn, h.away, 2.4)), put(HAMLET.well.turn, HAMLET.well.away, 1.1)];
}
const NONE: Round[] = [];
/** p에 선 반지름 body의 몸이 닿을 만한 오두막과 우물. 마을이 없거나 멀면 비어 있다. */
export function wallsNear(town: Vec2 | undefined, p: Vec2, body: number): Round[] {
  if (!town || Math.abs(p.x - town.x) > 16 + body || Math.abs(p.z - town.z) > 16 + body) return NONE;
  return hamletWalls(town).filter(w => length(p.x - w.x, p.z - w.z) < w.r + body);
}
/** 둥근 벽 밖으로 밀어낸다. */
export function pushRound(w: Round, p: Vec2, body: number): void {
  const dx = p.x - w.x, dz = p.z - w.z, d = length(dx, dz), min = w.r + body;
  if (d >= min) return;
  const k = d > 0.01 ? min / d : 0;
  p.x = k ? w.x + dx * k : w.x + min; p.z = w.z + dz * k;
}
