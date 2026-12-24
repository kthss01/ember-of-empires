import { BODY, BUILDINGS, NPC, WORLD } from './config';
import { nearBuildings, type Lookup } from './lookup';
import { findPath } from './nav';
import { gap, isBarrier, pushOut } from './shape';
import { atWar } from './law';
import { speedOf } from './stats';
import type { Building, GameState, Unit, Vec2 } from './types';
import { clamp, dist, length } from './util';

export function face(u: Unit, at: Vec2): void {
  if (dist(u.pos, at) > 0.01) u.facing = Math.atan2(at.x - u.pos.x, at.z - u.pos.z);
}

function advance(u: Unit, dx: number, dz: number, stride: number): void {
  u.pos.x += dx * stride; u.pos.z += dz * stride;
  u.facing = Math.atan2(dx, dz);
  u.activity = 'walk';
}

/** 유저가 직접 움직인다. 건물에 막히면 가까운 쪽으로 돌아간다. */
export function steer(L: Lookup, u: Unit, dir: Vec2, speed: number, dt: number): void {
  const len = length(dir.x, dir.z);
  if (len < 1e-4) return;
  let dx = dir.x / len, dz = dir.z / len;
  for (const b of nearBuildings(L, u.pos)) {
    if (isBarrier(b.type)) continue;
    const ox = b.pos.x - u.pos.x, oz = b.pos.z - u.pos.z, d = length(ox, oz);
    if (d > BUILDINGS[b.type].radius + 1 || d < 1e-4 || ox * dx + oz * dz <= 0) continue;
    const side = -oz * dx + ox * dz >= 0 ? 1 : -1;
    dx = (-oz / d) * side; dz = (ox / d) * side;
  }
  advance(u, dx, dz, speed * dt);
}

/** NPC가 길을 찾아 걷는다. 도착했으면 true */
export function goTo(state: GameState, L: Lookup, u: Unit, at: Vec2, reach: number, dt: number): boolean {
  if (dist(u.pos, at) <= reach) { face(u, at); return true; }
  let nav = u.nav;
  const breach = u.kind !== 'hero' && atWar(state), key = breach ? ~L.key : L.key;
  if (!nav || nav.key !== key || state.time >= nav.until || dist(nav.to, at) > 1.5) {
    nav = u.nav = { to: { ...at }, pts: findPath(state, u.pos, at, reach, { civId: u.civId, breach }, L.key), key, until: state.time + 5 + (u.id % 8) * 0.25 };
  }
  while (nav.pts.length && dist(u.pos, nav.pts[0]) < 0.6) nav.pts.shift();
  const next = nav.pts[0] ?? at, dx = next.x - u.pos.x, dz = next.z - u.pos.z, d = length(dx, dz);
  if (d < 1e-4) return false;
  let speed = speedOf(state, u);
  // 문 없는 우리 성벽에 갇힌 NPC는 천천히 넘어간다.
  if (L.walled[u.civId]) for (const b of nearBuildings(L, u.pos)) if (b.type === 'wall' && b.civId === u.civId && gap(b, u.pos) < 0.2) { speed *= NPC.climb; break; }
  advance(u, dx / d, dz / d, Math.min(d, speed * dt));
  return false;
}

/** 건물 겉면에서 extra 안까지 다가간다. */
export function goToBuilding(state: GameState, L: Lookup, u: Unit, b: Building, extra: number, dt: number): boolean {
  if (gap(b, u.pos) <= extra) { face(u, b.pos); return true; }
  goTo(state, L, u, b.pos, (isBarrier(b.type) ? 0.55 : BUILDINGS[b.type].radius) + extra, dt);
  return false;
}

/** 가려는 길을 막고 선 적의 성벽이나 성문 */
export function blocker(L: Lookup, u: Unit): Building | null {
  if (!u.nav) return null;
  const next = u.nav.pts[0] ?? u.nav.to, dx = next.x - u.pos.x, dz = next.z - u.pos.z, d = length(dx, dz);
  if (d < 1e-4) return null;
  let best: Building | null = null, bestGap = 1.6;
  for (const b of nearBuildings(L, u.pos)) {
    if (!isBarrier(b.type) || b.civId === u.civId) continue;
    const g = gap(b, u.pos);
    if (g >= bestGap) continue;
    for (let t = 0.5; t <= 2.5; t += 0.5) {
      if (gap(b, { x: u.pos.x + (dx / d) * t, z: u.pos.z + (dz / d) * t }) < 0.3) { best = b; bestGap = g; break; }
    }
  }
  return best;
}

// 2m 칸마다 사람을 이어 둔 목록. 부를 때마다 새로 채운다.
const CELLS = WORLD / 2, head = new Int32Array(CELLS * CELLS);
// 사람은 늘 지도 끝에서 1m 넘게 안쪽에 있어 옆 칸을 보아도 범위를 벗어나지 않는다.
const bucket = (v: number) => ((v + WORLD / 2) * 0.5) | 0;
let xs = new Float64Array(256), zs = new Float64Array(256), link = new Int32Array(256), moved = new Uint8Array(256);
function nudge(i: number, j: number): void {
  const dx = xs[j] - xs[i];
  if (dx >= 0.8 || dx <= -0.8) return;
  const dz = zs[j] - zs[i], d2 = dx * dx + dz * dz;
  if (d2 >= 0.64) return;
  const d = Math.sqrt(d2), push = (0.8 - d) * 0.25, nx = d > 0.001 ? dx / d : 1, nz = d > 0.001 ? dz / d : 0;
  xs[i] -= nx * push; zs[i] -= nz * push; xs[j] += nx * push; zs[j] += nz * push;
  moved[i] = moved[j] = 1;
}
/** 서로 겹친 몸을 떼어 놓고, 건물과 지도 밖으로 밀어낸다. 가만히 선 사람은 everyone일 때만 살핀다. */
export function separate(state: GameState, L: Lookup, everyone: boolean): void {
  const us = state.units.filter(u => u.activity !== 'down'), n = us.length, limit = WORLD / 2 - 1.5;
  if (xs.length < n) { xs = new Float64Array(n * 2); zs = new Float64Array(n * 2); link = new Int32Array(n * 2); moved = new Uint8Array(n * 2); }
  for (let i = 0; i < n; i++) {
    xs[i] = us[i].pos.x; zs[i] = us[i].pos.z; moved[i] = everyone || us[i].activity === 'walk' ? 1 : 0;
    const c = bucket(zs[i]) * CELLS + bucket(xs[i]);
    link[i] = head[c]; head[c] = i + 1;
  }
  for (let i = 0; i < n; i++) {
    const px = us[i].pos.x, pz = us[i].pos.z, x0 = bucket(px - 1), x1 = bucket(px + 1), z1 = bucket(pz + 1);
    for (let z = bucket(pz - 1); z <= z1; z++) for (let x = x0; x <= x1; x++)
      for (let k = head[z * CELLS + x]; k > i + 1; k = link[k - 1]) nudge(i, k - 1);
  }
  for (let i = 0; i < n; i++) head[bucket(us[i].pos.z) * CELLS + bucket(us[i].pos.x)] = 0;
  for (let i = 0; i < n; i++) {
    if (!moved[i]) continue;
    const u = us[i], p = u.pos;
    p.x = xs[i]; p.z = zs[i];
    for (const b of nearBuildings(L, p)) {
      if (isBarrier(b.type) && b.civId === u.civId && (b.type === 'gate' || !u.hero)) continue;
      pushOut(b, p, BODY.radius);
    }
    p.x = clamp(p.x, -limit, limit); p.z = clamp(p.z, -limit, limit);
  }
}
