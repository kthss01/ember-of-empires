import { BODY, BUILDINGS, HAMLET, NPC, WORLD } from './config';
import { nearBuildings, type Lookup } from './lookup';
import { findPath } from './nav';
import { gap, isBarrier, isOpen, pushOut, pushPosts } from './shape';
import { keepOff, sample } from './land';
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
    if (isBarrier(b.type) || isOpen(b.type)) continue;
    const ox = b.pos.x - u.pos.x, oz = b.pos.z - u.pos.z, d = length(ox, oz);
    if (d > BUILDINGS[b.type].radius + 1 || d < 1e-4 || ox * dx + oz * dz <= 0) continue;
    const side = -oz * dx + ox * dz >= 0 ? 1 : -1;
    dx = (-oz / d) * side; dz = (ox / d) * side;
  }
  advance(u, dx, dz, speed * dt);
}

/** 끼었는지 살피는 간격(초)과, 그동안 이만큼도 못 갔으면 끼인 것으로 본다(m). */
const STUCK = { every: 0.8, least: 0.45 };

/**
 * at까지 가려면 지금 어디로 걸어야 하는가. 길은 u.nav에 적어 두고 다시 쓴다.
 * NPC와 AI가 조종하는 캐릭터가 함께 쓴다. 한자리에서 버둥대면 옆으로 비켜 돌아간다.
 */
export function route(state: GameState, L: Lookup, u: Unit, at: Vec2, reach: number): Vec2 {
  const npc = u.kind !== 'hero', breach = npc && (atWar(state) || state.civs[u.civId].wild), wide = u.vehicleId !== null, who = { civId: u.civId, breach, climb: npc, wide }, key = (breach ? ~L.key : L.key) ^ (wide ? 0x2f35 : 0), every = wide ? 3 : STUCK.every;
  let nav = u.nav;
  // 멀리 있는 목표가 조금 움직였다고 길을 새로 찾지는 않는다.
  if (!nav || nav.key !== key || state.time >= nav.until || dist(nav.to, at) > 1.5 + dist(u.pos, at) * 0.1) {
    const old = nav;
    nav = u.nav = { to: { ...at }, pts: findPath(state, u.pos, at, reach, who, L.key), key, until: state.time + 5 + (u.id % 8) * 0.25 };
    if (old?.mark) { nav.mark = old.mark; nav.markAt = old.markAt; nav.stuck = old.stuck; }
  }
  const since = state.time - (nav.markAt ?? -99);
  if (since > every * 2) { nav.mark = { ...u.pos }; nav.markAt = state.time; nav.stuck = 0; } // 한동안 걷지 않았다.
  else if (since >= every) {
    if (dist(nav.mark!, u.pos) >= STUCK.least) nav.stuck = 0;
    else {
      nav.stuck = (nav.stuck ?? 0) + 1;
      const side = detour(L, u, at, nav.stuck);
      if (side) { nav.pts = [side, ...findPath(state, side, at, reach, who, L.key)]; nav.until = state.time + 4; }
    }
    nav.mark = { ...u.pos }; nav.markAt = state.time;
  }
  while (nav.pts.length && dist(u.pos, nav.pts[0]) < (wide ? 1.7 : 0.6)) nav.pts.shift();
  return nav.pts[0] ?? at;
}
/** 끼었을 때 비켜설 빈자리. 낄 때마다 방향과 거리를 바꾼다. */
function detour(L: Lookup, u: Unit, at: Vec2, times: number): Vec2 | null {
  const base = Math.atan2(at.z - u.pos.z, at.x - u.pos.x), body = u.vehicleId !== null ? 1.9 : BODY.radius, r = (u.vehicleId !== null ? 3 : 1.6) + Math.min(4, times) * 0.8, limit = WORLD / 2 - 2;
  for (let i = 0; i < 6; i++) {
    const turn = (0.9 + 0.45 * i) * ((u.id + times + i) % 2 ? 1 : -1), p = { x: clamp(u.pos.x + Math.cos(base + turn) * r, -limit, limit), z: clamp(u.pos.z + Math.sin(base + turn) * r, -limit, limit) };
    if (nearBuildings(L, p).every(b => gap(b, p) > body) && sample(L.land, p) > body) return p;
  }
  return null;
}

/** NPC가 길을 찾아 걷는다. pace는 속도 배율. 도착했으면 true */
export function goTo(state: GameState, L: Lookup, u: Unit, at: Vec2, reach: number, dt: number, pace = 1): boolean {
  if (dist(u.pos, at) <= reach) { face(u, at); return true; }
  const next = route(state, L, u, at, reach), dx = next.x - u.pos.x, dz = next.z - u.pos.z, d = length(dx, dz);
  if (d < 1e-4) return false;
  let speed = speedOf(state, u) * pace;
  // 문 없는 우리 성벽에 갇힌 NPC는 천천히 넘어간다.
  if (L.walled[u.civId]) for (const b of nearBuildings(L, u.pos)) if (b.type === 'wall' && b.civId === u.civId && gap(b, u.pos) < 0.2) { speed *= NPC.climb; break; }
  advance(u, dx / d, dz / d, Math.min(d, speed * dt));
  return false;
}
/** 상대를 바라본 채 옆이나 뒤로 걷는다. */
export function sidle(state: GameState, u: Unit, dir: Vec2, look: Vec2, pace: number, dt: number): void {
  const d = length(dir.x, dir.z);
  if (d > 1e-4) { const k = (speedOf(state, u) * pace * dt) / d; u.pos.x += dir.x * k; u.pos.z += dir.z * k; u.activity = 'walk'; }
  face(u, look);
}

/** 건물 겉면에서 extra 안까지 다가간다. */
export function goToBuilding(state: GameState, L: Lookup, u: Unit, b: Building, extra: number, dt: number): boolean {
  if (gap(b, u.pos) <= extra) { face(u, b.pos); return true; }
  goTo(state, L, u, b.pos, BUILDINGS[b.type].radius + extra, dt);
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

// ---------- 겹친 몸 떼어 놓기 ----------

/** 몸의 반경. 우두머리와 멧돼지는 크고, 탈것에 탄 사람은 더 넓은 자리를 차지한다. */
export const bodyOf = (u: Unit): number => (u.vehicleId !== null ? 0.85 : u.kind === 'chief' ? 0.6 : u.kind === 'boar' ? 0.5 : 0.4);
/** 밀리지 않으려는 무게. 무거운 쪽이 덜 밀린다. */
const heft = (u: Unit): number => (u.vehicleId !== null ? 12 : u.kind === 'chief' ? 5 : u.kind === 'bulwark' || u.kind === 'boar' ? 2.5 : u.hero ? 2 : 1);
/** 가장 큰 두 몸이 닿는 거리. 이보다 가까운 칸만 살핀다. */
const TOUCH = 1.75;
// 2m 칸마다 사람을 이어 둔 목록. 부를 때마다 새로 채운다.
const CELLS = WORLD / 2, head = new Int32Array(CELLS * CELLS);
const bucket = (v: number) => Math.max(0, Math.min(CELLS - 1, ((v + WORLD / 2) * 0.5) | 0));
let xs = new Float64Array(256), zs = new Float64Array(256), rs = new Float64Array(256), ms = new Float64Array(256), link = new Int32Array(256), moved = new Uint8Array(256);
function nudge(us: Unit[], i: number, j: number): void {
  const min = rs[i] + rs[j], dx = xs[j] - xs[i];
  if (dx >= min || dx <= -min) return;
  const dz = zs[j] - zs[i], d2 = dx * dx + dz * dz;
  if (d2 >= min * min) return;
  const d = Math.sqrt(d2), nx = d > 0.001 ? dx / d : 1, nz = d > 0.001 ? dz / d : 0, push = (min - d) * 0.5;
  // 우리 용병은 조종하는 사람에게 길을 비켜 주고, 밀지 않는다.
  const a = us[i], b = us[j], ally = a.civId === b.civId;
  const share = ally && a.hero && !b.hero ? 0 : ally && b.hero && !a.hero ? 1 : ms[j] / (ms[i] + ms[j]);
  xs[i] -= nx * push * share; zs[i] -= nz * push * share; xs[j] += nx * push * (1 - share); zs[j] += nz * push * (1 - share);
  moved[i] = moved[j] = 1;
}
/** 이웃 마을의 오두막 셋과 우물. 들어갈 수 없는 둥근 자리로 본다. */
export function hamletWalls(at: Vec2): (Vec2 & { r: number; turn: number })[] {
  const back = Math.atan2(at.x, at.z), put = (turn: number, away: number, r: number) => ({ x: at.x + Math.sin(back + turn) * away, z: at.z + Math.cos(back + turn) * away, r, turn: back + turn });
  return [...HAMLET.huts.map(h => put(h.turn, h.away, 2.4)), put(HAMLET.well.turn, HAMLET.well.away, 1.1)];
}
/** 서로 겹친 몸을 떼어 놓고, 건물과 지도 밖으로 밀어낸다. 가만히 선 사람은 everyone일 때만 살핀다. */
export function separate(state: GameState, L: Lookup, everyone: boolean): void {
  const us = state.units.filter(u => u.activity !== 'down' && u.inside === undefined), n = us.length, limit = WORLD / 2 - 1.5, town = state.hamlet?.pos, walls = town ? hamletWalls(town) : [];
  if (xs.length < n) { const f = () => new Float64Array(n * 2); xs = f(); zs = f(); rs = f(); ms = f(); link = new Int32Array(n * 2); moved = new Uint8Array(n * 2); }
  for (let i = 0; i < n; i++) {
    const u = us[i];
    xs[i] = u.pos.x; zs[i] = u.pos.z; rs[i] = bodyOf(u); ms[i] = heft(u);
    // 구르거나 밀려나는 몸도 벽을 뚫지 않게 살핀다.
    moved[i] = everyone || u.activity === 'walk' || u.act || u.push.x || u.push.z ? 1 : 0;
    const c = bucket(zs[i]) * CELLS + bucket(xs[i]);
    link[i] = head[c]; head[c] = i + 1;
  }
  for (let i = 0; i < n; i++) {
    const px = us[i].pos.x, pz = us[i].pos.z, x0 = bucket(px - TOUCH), x1 = bucket(px + TOUCH), z1 = bucket(pz + TOUCH);
    for (let z = bucket(pz - TOUCH); z <= z1; z++) for (let x = x0; x <= x1; x++)
      for (let k = head[z * CELLS + x]; k > i + 1; k = link[k - 1]) nudge(us, i, k - 1);
  }
  for (let i = 0; i < n; i++) head[bucket(us[i].pos.z) * CELLS + bucket(us[i].pos.x)] = 0;
  for (let i = 0; i < n; i++) {
    if (!moved[i]) continue;
    const u = us[i], p = u.pos, body = Math.max(BODY.radius, rs[i]);
    p.x = clamp(xs[i], -limit, limit); p.z = clamp(zs[i], -limit, limit);
    for (const b of nearBuildings(L, p)) {
      const ours = isBarrier(b.type) && b.civId === u.civId;
      if (!ours) pushOut(b, p, body); else if (u.hero) (b.type === 'gate' ? pushPosts : pushOut)(b, p, body);
    }
    if (town && Math.abs(p.x - town.x) < 16 && Math.abs(p.z - town.z) < 16) for (const w of walls) {
      const dx = p.x - w.x, dz = p.z - w.z, d = length(dx, dz), min = w.r + body;
      if (d < min) { const k = d > 0.01 ? min / d : 0; p.x = k ? w.x + dx * k : w.x + min; p.z = w.z + dz * k; }
    }
    keepOff(L.land, p, body);
    p.x = clamp(p.x, -limit, limit); p.z = clamp(p.z, -limit, limit);
  }
}
