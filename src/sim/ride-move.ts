import { SIZE, WORLD } from './config';
import { G, groundAt, heightOf, isWater, keepOff, keepOffCliff, landOf, paceAt } from './land';
import { nearBuildings, type Lookup } from './lookup';
import { mates } from './ride-crew';
import { baseOf, BOAT, CLIMB, CRASH, FOOTING, HORSE, LIMP, RIDES, ROOF, SNAG, VEHICLES } from './rides';
import { gap, isOpen, pushOut, pushPosts, pushRound, toLocal, toWorld, wallsNear } from './shape';
import { firstWall } from './shots';
import type { Building, Cost, GameState, HeroInput, ResourceKind, ResourceNode, Vec2, Vehicle } from './types';
import { clamp, dist, length } from './util';

// 탈것의 몸이 움직이는 법. 한 틱마다 핸들, 빠르기, 돌기, 부딪힘 차례로 센다.
// 같은 입력이면 늘 같은 자리에 서고, 멀티의 화면도 이것으로 내 탈것을 먼저 움직인다(net/predict.ts).

export const head = (v: Vehicle): Vec2 => ({ x: Math.sin(v.facing), z: Math.cos(v.facing) });
export const loadOf = (v: Vehicle): number => { let n = 0; for (const k in v.load) n += v.load[k as keyof Cost] ?? 0; return n; };
/** 배가 물에 떠 있는가 */
export const floating = (state: Pick<GameState, 'landSeed'>, v: Vehicle): boolean => RIDES[v.type].body === 'boat' && isWater(landOf(state), v.pos);
export const breathOf = (v: Vehicle): number => v.breath ?? 100;
const passes = (v: Vehicle, b: Building): boolean => b.type === 'gate' && b.civId === v.civId;
/** -π~π로 접은 각도 */
export const wrap = (a: number): number => { const full = Math.PI * 2; return ((((a + Math.PI) % full) + full) % full) - Math.PI; };

/** 길을 막는 자원의 굵기. 덤불과 풀은 밟고 지나간다. */
const TRUNK: Partial<Record<ResourceKind, number>> = { wood: 0.34, stone: 0.75, copper: 0.75, iron: 0.75, gem: 0.6, gold: 0.7, coal: 0.75, oil: 0.7 };
/** at에서 r 안의 나무와 바위 */
function trunks(state: GameState, at: Vec2, r: number): ResourceNode[] {
  const out: ResourceNode[] = [];
  for (const n of state.nodes) if (n.amount > 0 && Math.abs(n.pos.x - at.x) < r && Math.abs(n.pos.z - at.z) < r && TRUNK[n.kind]) out.push(n);
  return out;
}

/** 향하는 쪽으로 1m 가면 오르는 높이. 뒤로 가는 중이면 뒤쪽을 본다. */
export function slopeOf(state: GameState, v: Vehicle): number {
  const land = landOf(state);
  if (land.flat || floating(state, v)) return 0;
  const d = head(v), way = v.speed < -0.05 ? -1 : 1, x = d.x * way, z = d.z * way;
  return (heightOf(land, v.pos.x + x, v.pos.z + z) - heightOf(land, v.pos.x - x, v.pos.z - z)) / 2;
}
/** 지금 낼 수 있는 가장 빠른 빠르기. 땅, 비탈, 짐, 다친 정도를 모두 센다. */
export function topSpeed(state: GameState, v: Vehicle, sprint: boolean): number {
  const spec = VEHICLES[v.type], ride = RIDES[v.type], land = landOf(state), g = slopeOf(state, v), full = spec.load ? loadOf(v) / spec.load : 0;
  const heavy = 1 - 0.35 * full;
  if (floating(state, v)) return BOAT.speed * heavy * (v.hp < v.maxHp * LIMP.under ? LIMP.pace : 1);
  let top = spec.speed;
  if (v.type === 'tortoise') top += ROOF.push * mates(v);
  // 숨이 찰수록 달리기가 속보에 가까워진다.
  if (ride.body === 'beast') top *= HORSE.trot + (1 - HORSE.trot) * (sprint ? clamp(breathOf(v) / 15, 0, 1) : 0);
  if (v.type === 'chariot' && (groundAt(land, v.pos) === G.forest || groundAt(land, v.pos) === G.rock)) top *= 0.8; // 바퀴가 걸린다.
  top *= heavy * paceAt(land, v.pos, true) * (land.flat ? 1 : FOOTING[ride.body][groundAt(land, v.pos)]);
  top *= g > 0 ? Math.max(0.35, 1 - CLIMB[ride.body] * (1 + 0.5 * full) * g) : 1 + Math.min(0.15, -g * 0.4);
  if (v.tow !== undefined) top *= ride.pull ?? 1;
  if (v.hp < v.maxHp * LIMP.under) top *= LIMP.pace;
  return dry(state, v) ? Math.min(1, top) : top;
}
/** 땔 것이 떨어졌는가 */
export const dry = (state: GameState, v: Vehicle): boolean => { const b = RIDES[v.type].burn; return !!b && state.civs[v.civId].stock[b[0]] <= 0; };
export const stuck = (state: GameState, v: Vehicle): boolean => state.time < (v.stuckUntil ?? -1);
/** 바퀴나 궤도를 건다. 짐승과 미는 것은 걸리지 않고, 막 풀린 것은 잠시 다시 걸리지 않는다. */
export function snag(state: GameState, v: Vehicle): boolean {
  const body = RIDES[v.type].body, k = body === 'track' ? SNAG.track : body === 'wheel' && v.type !== 'cart' ? SNAG.wheel : 0;
  if (!k || state.time < (v.stuckUntil ?? -99) + SNAG.rest) return false;
  v.stuckUntil = state.time + k;
  return true;
}

/** 탄 사람의 입력으로 몸을 움직인다. halt면 가려는 뜻이 없는 것으로 본다(치는 중, 비틀거림). */
export function steerRide(state: GameState, L: Lookup, v: Vehicle, h: Pick<HeroInput, 'dir' | 'aim' | 'sprint'>, halt: boolean, dt: number): void {
  const ride = RIDES[v.type], want = halt || stuck(state, v) ? 0 : length(h.dir.x, h.dir.z), sprint = h.sprint && want > 0.01;
  if (ride.body === 'beast') {
    const b = clamp(breathOf(v) + (sprint && v.speed > VEHICLES[v.type].speed * HORSE.trot ? -100 / HORSE.gallop : sprint ? 0 : 100 / HORSE.rest) * dt, 0, 100);
    if (b >= 100) delete v.breath; else v.breath = b;
  }
  let goal = 0, off = 0;
  if (want > 0.01) {
    const d = head(v), aimed = length(h.aim.x, h.aim.z) > 0.01;
    // 보고 있는 쪽의 반대로 가려 하고 탈것도 그쪽을 등지고 있으면, 돌지 않고 뒤로 물러난다.
    const away = (h.dir.x * d.x + h.dir.z * d.z) / want, back = aimed && away < -0.35 && h.dir.x * h.aim.x + h.dir.z * h.aim.z < -0.5 * want;
    const to = Math.atan2(h.dir.x, h.dir.z) + (back ? Math.PI : (alongWall(L, v, h.dir) || (ride.body === 'track' ? 0 : dodgeTrunks(state, v, h.dir))));
    off = wrap(to - v.facing);
    const top = topSpeed(state, v, sprint && !back) * Math.min(1, want);
    // 크게 돌아야 하면 속도를 줄이고 돈다. 바퀴는 나아가야 돌 수 있어 조금은 간다.
    goal = back ? -top * ride.back * Math.max(0, Math.cos(off)) : top * Math.max(ride.body === 'beast' ? 0.15 : ride.body === 'wheel' ? 0.35 : 0, Math.cos(Math.min(Math.PI / 2, Math.abs(off))));
    if (!back && ride.body === 'beast') goal = Math.min(goal, balk(L, v));
  }
  helm(v, off, dt);
  accelerate(state, v, goal, dt);
  moveRide(state, L, v, dt);
}
/** 핸들을 꺾고, 그만큼 돈다. 빠를수록 크게 돈다. */
function helm(v: Vehicle, off: number, dt: number): void {
  const ride = RIDES[v.type], s = Math.abs(v.speed), nimble = ride.body === 'beast' || ride.body === 'track' || (ride.body === 'boat' && s < 4), goal = clamp(off * 2.5, -1, 1), was = v.steer ?? 0, now = was + clamp(goal - was, -ride.helm * dt, ride.helm * dt);
  // 반지름은 가장 작은 반지름과, 옆으로 버틸 수 있는 반지름 가운데 큰 쪽이다.
  const bend = s / Math.max(ride.tight, (s * s) / ride.grip), rate = nimble ? Math.min(ride.pivot, ride.grip / Math.max(s, 1)) : Math.max(ride.pivot * (1 - Math.min(1, s / 1.5)), bend);
  const by = now * rate * dt;
  v.facing = wrap(v.facing + (Math.abs(by) > Math.abs(off) && by * off > 0 ? off : by));
  if (Math.abs(now) < 1e-3) delete v.steer; else v.steer = now;
}
/** 제자리에서 겨눈 쪽으로 돌린다. */
export function swivel(v: Vehicle, to: number, max: number): void { v.facing = wrap(v.facing + clamp(wrap(to - v.facing), -max, max)); }

export function accelerate(state: GameState, v: Vehicle, goal: number, dt: number): void {
  const p = RIDES[v.type], s = v.speed, heavy = 1 - 0.35 * (VEHICLES[v.type].load ? loadOf(v) / VEHICLES[v.type].load : 0);
  if (goal !== 0 && (s === 0 || s * goal > 0) && Math.abs(goal) > Math.abs(s)) { v.speed = s + Math.sign(goal) * Math.min(Math.abs(goal - s), p.go * heavy * dt); return; }
  // 내리막에서는 덜 듣고 오르막에서는 더 듣는다. 방향을 바꾸려면 먼저 선다.
  const stop = p.stop * heavy * (s ? clamp(1 + slopeOf(state, v), 0.6, 1.4) : 1) * dt * (floating(state, v) ? BOAT.stop / p.stop : 1), to = s * goal < 0 ? 0 : goal;
  v.speed = Math.abs(to - s) <= stop ? to : s + Math.sign(to - s) * stop;
}
/** 앞의 나무를 비켜 가려면 틀어야 하는 각도. 짐승도 사람도 뻔히 보이는 나무에는 박지 않는다. */
function dodgeTrunks(state: GameState, v: Vehicle, dir: Vec2): number {
  const l = length(dir.x, dir.z), x = dir.x / l, z = dir.z / l, far = clamp(Math.abs(v.speed) * 0.8, 2.2, 8), wide = RIDES[v.type].girth;
  let best = far, turn = 0;
  for (const n of trunks(state, v.pos, far + 1)) {
    const dx = n.pos.x - v.pos.x, dz = n.pos.z - v.pos.z, ahead = dx * x + dz * z, side = dx * z - dz * x, need = wide + TRUNK[n.kind]! + 0.2;
    if (ahead <= 0 || ahead >= best || Math.abs(side) >= need) continue;
    best = ahead; turn = (side >= 0 ? -1 : 1) * Math.atan2(need - Math.abs(side), Math.max(ahead, 0.8));
  }
  // 이웃 마을의 오두막도 돌아간다. 굵어서 겉면까지의 거리로 잰다.
  for (const w of wallsNear(state.hamlet?.pos, v.pos, far + VEHICLES[v.type].radius)) {
    const dx = w.x - v.pos.x, dz = w.z - v.pos.z, ahead = dx * x + dz * z, side = dx * z - dz * x, need = VEHICLES[v.type].radius + w.r + 0.2, face = ahead - w.r;
    if (ahead <= 0 || face >= best || Math.abs(side) >= need) continue;
    best = face; turn = (side >= 0 ? -1 : 1) * Math.atan2(need - Math.abs(side), Math.max(face, 0.8));
  }
  return clamp(turn, -0.9, 0.9);
}
/** 비스듬히 다가간 벽을 따라가려면 틀어야 하는 각도. 거의 똑바로 다가가면 틀지 않고, 충차는 들이받아야 하므로 틀지 않는다. */
function alongWall(L: Lookup, v: Vehicle, dir: Vec2): number {
  if (baseOf(v.type) === 'ram') return 0;
  const l = length(dir.x, dir.z), x = dir.x / l, z = dir.z / l, r = VEHICLES[v.type].radius, far = r + clamp(Math.abs(v.speed) * 0.6, 1.5, 6);
  const hit = firstWall(L, v.pos, x * far, z * far, (b, t) => (passes(v, b) || isOpen(b.type) || t < 0 ? null : t));
  if (!hit) return 0;
  const { b, t } = hit, { w, d, round } = SIZE[b.type], p = toLocal(b.pos, b.rot, { x: v.pos.x + x * far * t, z: v.pos.z + z * far * t });
  const side = Math.abs(p.a) - w / 2 > Math.abs(p.c) - d / 2, out = toWorld({ x: 0, z: 0 }, b.rot, round ? p.a / (w / 2) : side ? Math.sign(p.a) : 0, round ? p.c / (w / 2) : side ? 0 : Math.sign(p.c));
  const into = x * out.x + z * out.z;
  if (into > -0.02 || into < -0.9) return 0;
  const near = clamp(1 - (t * far - r - 0.3) / (far - r), 0, 1);
  return wrap(Math.atan2(x - out.x * into, z - out.z * into) - Math.atan2(x, z)) * near;
}
/** 말은 벽 앞에서 스스로 선다. 부딪히지 않고 멈출 수 있는 빠르기 */
function balk(L: Lookup, v: Vehicle): number {
  const d = head(v), far = (v.speed * v.speed) / (2 * RIDES[v.type].stop) + 2.5, r = VEHICLES[v.type].radius, wall = firstWall(L, v.pos, d.x * far, d.z * far, (b, t) => (passes(v, b) || isOpen(b.type) ? null : t));
  return wall ? Math.max(0.6, Math.sqrt(2 * RIDES[v.type].stop * 0.85 * Math.max(0, wall.t * far - r - 0.15))) : Infinity;
}

/** 잘게 나누어 나아가며 건물, 물과 벼랑, 나무와 바위에 부딪힌다. 막힌 만큼 느려지고, 세게 박으면 다친다. */
export function moveRide(state: GameState, L: Lookup, v: Vehicle, dt: number): void {
  if (Math.abs(v.speed) < 1e-3) { v.speed = 0; return; }
  const spec = VEHICLES[v.type], ride = RIDES[v.type], d = head(v), total = v.speed * dt, n = Math.ceil(Math.abs(total) / 0.4), r = spec.radius, edge = WORLD / 2 - 1.5 - r, x0 = v.pos.x, z0 = v.pos.z, wood = trunks(state, v.pos, Math.abs(total) + 2.5);
  for (let i = 0; i < n; i++) {
    v.pos.x = clamp(v.pos.x + (d.x * total) / n, -edge, edge); v.pos.z = clamp(v.pos.z + (d.z * total) / n, -edge, edge);
    for (const t of wood) {
      if (ride.body === 'track' && t.kind === 'wood') continue; // 궤도는 나무를 밀어 넘긴다(vehicle.ts).
      const min = ride.girth + TRUNK[t.kind]!, dx = v.pos.x - t.pos.x, dz = v.pos.z - t.pos.z, away = length(dx, dz);
      if (away >= min) continue;
      // 한가운데를 박으면 어느 쪽으로든 조금 비껴 난다.
      const side = dx * d.z - dz * d.x, slip = Math.abs(side) < 0.12 ? (side < 0 ? -0.06 : 0.06) : 0, nx = away > 0.01 ? dx / away : -d.x, nz = away > 0.01 ? dz / away : -d.z;
      v.pos.x = t.pos.x + nx * min + d.z * slip; v.pos.z = t.pos.z + nz * min - d.x * slip;
    }
    settleRide(state, L, v);
  }
  const went = (v.pos.x - x0) * d.x + (v.pos.z - z0) * d.z, was = v.speed;
  if (Math.abs(went) < Math.abs(total) * 0.9 || went * total < 0) v.speed = went * total > 0 ? went / dt : 0;
  const lost = Math.abs(was) - Math.abs(v.speed);
  if (lost > CRASH.from) { v.crashAt = state.time; if (ride.body !== 'beast') v.hp = Math.max(1, v.hp - v.maxHp * CRASH.hurt * lost); }
}
export function settleRide(state: GameState, L: Lookup, v: Vehicle): void {
  const r = VEHICLES[v.type].radius;
  for (const b of nearBuildings(L, v.pos)) (passes(v, b) ? pushPosts : pushOut)(b, v.pos, r); // 우리 성문도 양옆 문루에는 부딪힌다.
  for (const w of wallsNear(state.hamlet?.pos, v.pos, r)) pushRound(w, v.pos, r);
  if (RIDES[v.type].body === 'boat') keepOffCliff(L.land, v.pos, r); else keepOff(L.land, v.pos, r);
}
/** 겹친 탈것을 무게대로 밀어낸다. 빈 탈것은 더 쉽게 밀린다. */
export function jostle(state: GameState, L: Lookup): void {
  const all = state.vehicles, heft = (v: Vehicle) => RIDES[v.type].weight * (v.rider === null ? 0.4 : 1);
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j], min = (VEHICLES[a.type].radius + VEHICLES[b.type].radius) * 0.9, dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z;
    if (Math.abs(dx) >= min || Math.abs(dz) >= min || a.tow === b.id || b.tow === a.id) continue;
    const d = length(dx, dz);
    if (d >= min || (!a.speed && !b.speed && d > min - 0.05)) continue;
    const nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0, push = Math.min(min - d, 0.25), share = heft(b) / (heft(a) + heft(b));
    a.pos.x -= nx * push * share; a.pos.z -= nz * push * share; b.pos.x += nx * push * (1 - share); b.pos.z += nz * push * (1 - share);
    // 미는 쪽은 상대의 무게만큼 느려진다.
    const ha = head(a), hb = head(b);
    if ((ha.x * nx + ha.z * nz) * a.speed > 0) a.speed *= 1 - 0.25 * share;
    if ((hb.x * nx + hb.z * nz) * b.speed < 0) b.speed *= 1 - 0.25 * (1 - share);
    settleRide(state, L, a); settleRide(state, L, b);
  }
}
/** 이 자리에 탈것을 놓을 수 있을 만큼 비었는가. 나무와 바위도 본다. */
export const roomFor = (state: GameState, at: Vec2, r: number): boolean =>
  trunks(state, at, r + 1).every(n => dist(n.pos, at) > r + TRUNK[n.kind]!) && state.vehicles.every(v => dist(v.pos, at) >= VEHICLES[v.type].radius + r) && state.buildings.every(b => isOpen(b.type) || gap(b, at) >= r) && !wallsNear(state.hamlet?.pos, at, r).length;
