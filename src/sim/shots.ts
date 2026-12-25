import { BODY, COMBAT, HEIGHT, HERO, SIZE, STAGES, WORLD } from './config';
import { hurtBuilding, hurtUnit, nearestFoe, paceOf, note, stagger } from './combat';
import { armsOf, spreadOf } from './arms';
import { VEHICLES, WEAPONS } from './items';
import { isCliff } from './land';
import { mayHurt, mayWreck } from './law';
import { nearBuildings, type Lookup } from './lookup';
import { gap, isBarrier, toLocal } from './shape';
import { damageOf, speedOf, weaponOf } from './stats';
import type { Act, Building, BuildingType, GameState, ResourceKind, ResourceNode, Shot, Unit, Vec2, Vehicle } from './types';
import { clamp, dist, length, random } from './util';
import { RIDES } from './rides';
import { aboard, seated, sheltered, vehicleOf } from './ride-crew';
import { hurtVehicle, snag } from './vehicle';
import { isBig } from './wonders';

// 날아가는 것들. 화살과 총알, 돌은 모두 같은 중력을 받고, 한 틱 동안 지나간 구간 전체로 부딪힘을 본다.
const G = BODY.gravity;
/** 눈과 활이 있는 높이, 겨눌 때 노리는 가슴 높이, 이보다 높이 맞으면 머리 */
export const EYE = 1.45, HEAD = 1.5;
const TALL: Partial<Record<BuildingType, number>> = { farm: 0.6, cookfire: 0.9, trap: 0 };
/** 화살을 막는 높이. 짓는 중이면 올라간 만큼만 막고, 터를 닦는 동안에는 큰 건축도 거의 막지 않는다. */
export const tallOf = (b: Building): number => { const h = TALL[b.type] ?? HEIGHT[b.type][0] * 0.85; return b.progress < STAGES[0].upto ? Math.min(0.5, h * 0.15) : h * b.progress; };
/** 화살과 총알을 막아 주는 자원의 [굵기, 높이]. 나무 뒤에는 숨을 수 있고, 바위는 낮게 나는 것만 막는다. */
const COVER: Partial<Record<ResourceKind, [number, number]>> = { wood: [0.32, 4], stone: [0.8, 1], copper: [0.8, 1], iron: [0.8, 1], gem: [0.7, 1] };
/** 숙였을 때의 키와 겨눌 가슴 */
const LOW = { height: 1.05, chest: 0.6 };
export const isLow = (u: Unit): boolean => u.low !== undefined && !u.act && u.vehicleId === null && u.activity !== 'down';
/** 몸을 숨길 수 있는 낮은 것인가. 바위와 화덕, 짓는 중인 담처럼 가슴 높이인 것 */
const waist = (h: number): boolean => h >= 0.8 && h <= 1.5;
/** 바로 곁에 숨을 만한 낮은 것이 있는가 */
export function lowCover(state: GameState, L: Lookup, at: Vec2): boolean {
  for (const n of state.nodes) { const c = COVER[n.kind]; if (c && n.amount > 0 && waist(c[1]) && Math.abs(n.pos.x - at.x) < 2.4 && dist(n.pos, at) < c[0] + 1.5) return true; }
  return nearBuildings(L, at).some(b => waist(tallOf(b)) && gap(b, at) < 1.1);
}
/** from에서 오는 총알을 가려 줄, 8m 안에서 가장 가까운 바위 뒤 */
export function coverFrom(state: GameState, at: Vec2, from: Vec2): Vec2 | null {
  let best: Vec2 | null = null, bestD = 8;
  for (const n of state.nodes) {
    const c = COVER[n.kind];
    if (!c || n.amount <= 0 || !waist(c[1]) || Math.abs(n.pos.x - at.x) > 9 || Math.abs(n.pos.z - at.z) > 9) continue;
    const d = dist(n.pos, from) || 1, k = (c[0] + 1.25) / d, p = { x: n.pos.x + (n.pos.x - from.x) * k, z: n.pos.z + (n.pos.z - from.z) * k }, far = dist(p, at);
    if (far < bestD && d > 7) { bestD = far; best = p; }
  }
  return best;
}
/** 몸의 반지름과 키. 탈것에 타면 탈것의 크기가 되고, 숙이면 낮아진다. */
export function bodyOf(state: GameState, u: Unit): { r: number; h: number } {
  const v = u.vehicleId === null ? undefined : state.vehicles.find(x => x.id === u.vehicleId);
  return v ? { r: VEHICLES[v.type].radius, h: RIDES[v.type].height } : { r: BODY.radius, h: isLow(u) ? LOW.height : BODY.height };
}

// ---------- 부딪힘 ----------

/** 선분 a→b가 원에 들고 나는 때 (0~1 밖일 수도 있다). 스치지 않으면 null */
function crossCircle(ax: number, az: number, dx: number, dz: number, c: Vec2, r: number): [number, number] | null {
  const fx = ax - c.x, fz = az - c.z, A = dx * dx + dz * dz, C = fx * fx + fz * fz - r * r;
  if (A < 1e-9) return C <= 0 ? [0, 1] : null;
  const B = fx * dx + fz * dz, D = B * B - A * C;
  if (D < 0) return null;
  const q = Math.sqrt(D);
  return [(-B - q) / A, (-B + q) / A];
}
/** 선분이 건물에 들고 나는 때. 둥근 것 말고는 방향이 있는 네모로 본다. */
export function crossBuilding(b: Building, from: Vec2, dx: number, dz: number): [number, number] | null {
  const { w, d, round } = SIZE[b.type];
  if (round) return crossCircle(from.x, from.z, dx, dz, b.pos, w / 2);
  const p = toLocal(b.pos, b.rot, from), q = toLocal(b.pos, b.rot, { x: from.x + dx, z: from.z + dz });
  let t0 = -Infinity, t1 = Infinity;
  for (const [s, e, half] of [[p.a, q.a, w / 2], [p.c, q.c, d / 2]]) {
    const v = e - s;
    if (Math.abs(v) < 1e-9) { if (Math.abs(s) > half) return null; continue; }
    const u = (-half - s) / v, w = (half - s) / v;
    t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w));
  }
  return t0 <= t1 ? [t0, t1] : null;
}
/** 선분이 처음 닿는 건물과 그때(0~1). 선분이 건물 안에서 시작하면 ok에 0보다 작은 때를 넘기고, ok가 없으면 그 건물은 보지 않는다. */
export function firstWall(L: Lookup, from: Vec2, dx: number, dz: number, ok?: (b: Building, t0: number, t1: number) => number | null): { b: Building; t: number } | null {
  let best: { b: Building; t: number } | null = null;
  const n = Math.max(1, Math.ceil(length(dx, dz) / 3));
  let last: Building[] | null = null;
  for (let i = 0; i <= n; i++) {
    const list = nearBuildings(L, { x: from.x + (dx * i) / n, z: from.z + (dz * i) / n });
    if (list === last) continue;
    last = list;
    for (const b of list) {
      const hit = crossBuilding(b, from, dx, dz);
      if (!hit || hit[1] < 0 || hit[0] > 1 || (hit[0] < 0 && !ok)) continue;
      const t = ok ? ok(b, hit[0], Math.min(1, hit[1])) : hit[0];
      if (t !== null && (!best || t < best.t)) best = { b, t };
    }
  }
  return best;
}
/** 높이가 y0에서 y1로 변하는 구간 [t0, t1]에서 키 h 아래로 들어오는 때 */
function dip(y0: number, y1: number, t0: number, t1: number, h: number): number | null {
  const a = y0 + (y1 - y0) * t0, b = y0 + (y1 - y0) * t1;
  if (a <= h) return a >= 0 ? t0 : null;
  return b < h ? t0 + ((a - h) / (a - b)) * (t1 - t0) : null;
}
export type Contact = { t: number; at: Vec2; y: number } & ({ unit: Unit } | { vehicle: Vehicle } | { building: Building } | { node: ResourceNode } | { ground: true });
/** 다음 dt초 동안 가장 먼저 부딪히는 것. 상태를 바꾸지 않는다. */
/** 이보다 낮게 나는 것은 벼랑에 부딪힌다(m). */
const CRAG = 6;
function contact(state: GameState, L: Lookup, s: Shot, dt: number): Contact | null {
  const dx = s.dir.x * s.speed * dt, dz = s.dir.z * s.speed * dt, y1 = s.y + s.vy * dt - (G / 2) * dt * dt;
  let t = 2, unit: Unit | null = null, vehicle: Vehicle | null = null, node: ResourceNode | null = null;
  const x0 = Math.min(s.pos.x, s.pos.x + dx) - 2, x1 = Math.max(s.pos.x, s.pos.x + dx) + 2, z0 = Math.min(s.pos.z, s.pos.z + dz) - 2, z1 = Math.max(s.pos.z, s.pos.z + dz) + 2;
  for (let c = 0; c < L.units.length; c++) if (c !== s.civId) for (const u of L.units[c]) {
    if (u.pos.x < x0 || u.pos.x > x1 || u.pos.z < z0 || u.pos.z > z1 || u.activity === 'down' || s.hit.includes(u.id) || seated(state, u)) continue;
    const body = bodyOf(state, u), hit = crossCircle(s.pos.x, s.pos.z, dx, dz, u.pos, body.r);
    if (!hit || hit[0] > 1 || hit[1] < 0) continue;
    const at = dip(s.y, y1, Math.max(0, hit[0]), Math.min(1, hit[1]), body.h);
    if (at !== null && at < t && mayHurt(state, s.civId, u)) { t = at; unit = u; }
  }
  for (const v of state.vehicles) if (v.civId !== s.civId && v.rider === null && !s.hit.includes(v.id)) {
    const hit = crossCircle(s.pos.x, s.pos.z, dx, dz, v.pos, VEHICLES[v.type].radius);
    if (!hit || hit[0] > 1 || hit[1] < 0) continue;
    const at = dip(s.y, y1, Math.max(0, hit[0]), Math.min(1, hit[1]), RIDES[v.type].height);
    if (at !== null && at < t && mayWreck(state, s.civId, v)) { t = at; unit = null; vehicle = v; }
  }
  for (const n of state.nodes) {
    if (n.pos.x < x0 || n.pos.x > x1 || n.pos.z < z0 || n.pos.z > z1 || n.amount <= 0 || s.hit.includes(n.id)) continue;
    const cover = COVER[n.kind], hit = cover && crossCircle(s.pos.x, s.pos.z, dx, dz, n.pos, cover[0]);
    if (!hit || hit[0] < 0 || hit[0] > 1) continue; // 나무에 붙어 서서 쏘는 것은 막지 않는다.
    const at = dip(s.y, y1, hit[0], Math.min(1, hit[1]), cover[1]);
    if (at !== null && at < t) { t = at; node = n; }
  }
  const wall = firstWall(L, s.pos, dx, dz, (b, a, z) => { const h = tallOf(b); return a >= 0 ? dip(s.y, y1, a, z, h) : s.y > h ? dip(s.y, y1, 0, z, h) : null; }); // 큰 지붕 위를 날다가 내려앉는 것도 본다.
  const point = (k: number) => ({ t: k, at: { x: s.pos.x + dx * k, z: s.pos.z + dz * k }, y: Math.max(0, s.y + (y1 - s.y) * k) });
  const ground = y1 <= 0 ? clamp(s.y / Math.max(1e-6, s.y - y1), 0, 1) : 2;
  if (wall && wall.t < t && wall.t < ground) return { ...point(wall.t), building: wall.b };
  if (t <= 1 && t < ground) return node ? { ...point(t), node } : unit ? { ...point(t), unit } : { ...point(t), vehicle: vehicle! };
  if (y1 < CRAG && !L.land.flat && isCliff(L.land, { x: s.pos.x + dx, z: s.pos.z + dz })) return { ...point(Math.min(1, ground)), ground: true };
  return ground <= 1 ? { ...point(ground), ground: true } : null;
}
function fly(s: Shot, dt: number): void {
  s.pos.x += s.dir.x * s.speed * dt; s.pos.z += s.dir.z * s.speed * dt;
  s.y += s.vy * dt - (G / 2) * dt * dt; s.vy -= G * dt; s.left -= s.speed * dt;
}

// ---------- 겨누기 ----------

/** 몸이 지금 움직이는 속도. 앞질러 겨눌 때 쓴다. */
export function velocityOf(state: GameState, u: Unit): Vec2 {
  const v = u.vehicleId === null ? undefined : state.vehicles.find(x => x.id === u.vehicleId);
  if (v) return { x: Math.sin(v.facing) * v.speed, z: Math.cos(v.facing) * v.speed };
  if (u.hero) { const k = u.act || length(u.hero.dir.x, u.hero.dir.z) < 0.01 ? 0 : speedOf(state, u) * (u.hero.sprint ? HERO.sprint : paceOf(state, u)); return { x: u.hero.dir.x * k, z: u.hero.dir.z * k }; }
  const k = u.activity === 'walk' ? speedOf(state, u) : 0;
  return { x: Math.sin(u.facing) * k, z: Math.cos(u.facing) * k };
}
/** 속도 v로 수평 d, 높이 차 dy인 곳을 맞히는 낮은 쪽 각도. 닿지 않으면 가장 멀리 가는 각도 */
export function pitchFor(d: number, dy: number, v: number): number {
  const q = v * v * v * v - G * (G * d * d + 2 * dy * v * v);
  return q < 0 || d < 0.01 ? (d < 0.01 ? 0 : Math.PI / 4) : Math.atan2(v * v - Math.sqrt(q), G * d);
}
/** 정해진 초만큼 떠 있다가 땅에 떨어지게 던지는 속도 */
export const lob = (d: number, y0: number, seconds: number): { speed: number; vy: number } => ({ speed: d / seconds, vy: ((G / 2) * seconds * seconds - y0) / seconds });

/** 앞쪽 cone 안에서 가깝고 정면인 적을 고른다. */
export function pickTarget(state: GameState, L: Lookup, u: Unit, dir: Vec2 | null, range: number, cone: number): Unit | null {
  if (!dir) return nearestFoe(state, L, u.civId, u.pos, range);
  let best: Unit | null = null, bestV = Infinity;
  for (let c = 0; c < L.units.length; c++) if (c !== u.civId) for (const foe of L.units[c]) {
    const dx = foe.pos.x - u.pos.x, dz = foe.pos.z - u.pos.z, d = length(dx, dz);
    if (d > range || d < 1e-4) continue;
    const cos = (dx * dir.x + dz * dir.z) / d;
    if (cos < Math.cos(cone)) continue;
    const v = d * (1 + (1 - cos) * 6);
    if (v < bestV && mayHurt(state, u.civId, foe)) { bestV = v; best = foe; }
  }
  return best;
}
/** 당긴 만큼의 피해 (0~1) */
export const drawPower = (draw: number): number => COMBAT.pull.least + (1 - COMBAT.pull.least) * Math.pow(draw, COMBAT.pull.bend);
export const bowSpeed = (draw: number, full = WEAPONS.bow.speed!): number => full * (0.5 + 0.5 * draw);
export interface Aim { from: Vec2; y: number; dir: Vec2; pitch: number; speed: number }
/** 지금 쏘면 나가는 자리와 각도. 겨누는 중이면 aim과 pitch 그대로, 아니면 가까운 적을 도와 겨눈다. 화면도 이것으로 조준점을 그린다. */
export function aimShot(state: GameState, L: Lookup, u: Unit, draw = u.draw): Aim {
  const spec = armsOf(u), h = u.hero, speed = spec.draw ? (stones(u) ? 20 : bowSpeed(h ? draw : 0.85, spec.speed)) : spec.toss?.speed ?? spec.speed ?? 30, range = spec.toss?.range ?? spec.range;
  const base = { from: { ...u.pos }, y: EYE, speed }, aimed = h && length(h.aim.x, h.aim.z) > 0.01, len = aimed ? length(h.aim.x, h.aim.z) : 1;
  const way = aimed ? { x: h.aim.x / len, z: h.aim.z / len } : u.act ? u.act.dir : { x: Math.sin(u.facing), z: Math.cos(u.facing) };
  if (h?.aiming && aimed) return { ...base, dir: way, pitch: h.pitch };
  const foe = pickTarget(state, L, u, h && !aimed && !u.act ? null : way, (range ?? 20) * (h ? 0.75 : 0.95), h ? 0.4 : 0.6);
  if (!foe) return { ...base, dir: way, pitch: 0.03 };
  return { ...base, ...lead(state, u.pos, EYE, foe, speed, h ? 0.9 : 0.5) };
}
/** 적이 움직이는 쪽을 part만큼 앞질러 가슴을 겨눈다. */
export function lead(state: GameState, from: Vec2, y: number, foe: Unit, speed: number, part: number): { dir: Vec2; pitch: number } {
  const v = velocityOf(state, foe), wait = (dist(from, foe.pos) / speed) * part;
  const dx = foe.pos.x + v.x * wait - from.x, dz = foe.pos.z + v.z * wait - from.z, d = length(dx, dz) || 1;
  return { dir: { x: dx / d, z: dz / d }, pitch: pitchFor(d, (isLow(foe) ? LOW.chest : BODY.chest) - y, speed) };
}
/** 이대로 쏘면 날아갈 길과 부딪히는 것. 화면의 조준점과 AI의 판단에 쓰며 상태를 바꾸지 않는다. */
export function previewShot(state: GameState, L: Lookup, u: Unit, draw = 1): { points: { x: number; y: number; z: number }[]; end: Contact | null } {
  const a = aimShot(state, L, u, draw), s = shotFrom(a, { civId: u.civId, by: u.id, damage: 0, kind: 'arrow', left: armsOf(u).range ?? 30 });
  const points = [{ x: s.pos.x, y: s.y, z: s.pos.z }];
  for (let i = 0; i < 80 && s.left > 0; i++) {
    const end = contact(state, L, s, 0.05);
    if (end) { points.push({ x: end.at.x, y: end.y, z: end.at.z }); return { points, end }; }
    fly(s, 0.05); points.push({ x: s.pos.x, y: s.y, z: s.pos.z });
  }
  return { points, end: null };
}

// ---------- 쏘기 ----------

type Load = Pick<Shot, 'civId' | 'by' | 'damage' | 'kind' | 'left'> & Partial<Pick<Shot, 'splash' | 'pierce' | 'slow' | 'siege' | 'stagger' | 'breaks' | 'fire' | 'power' | 'fade' | 'fuse' | 'hall' | 'thrown'>>;
const shotFrom = (a: Aim, load: Load): Shot => ({
  id: 0, pos: { ...a.from }, y: a.y, vy: Math.sin(a.pitch) * a.speed, dir: { ...a.dir }, speed: Math.cos(a.pitch) * a.speed, splash: 0, pierce: false, slow: 0, hit: [], ...load,
});
export function launch(state: GameState, a: Aim, load: Load): Shot {
  const s = shotFrom(a, load);
  s.id = state.nextId++;
  state.shots.push(s);
  return s;
}
/** 땅의 한 점에 떨어지는 돌이나 병. 떨어질 자리를 미리 알린다. */
export function launchLob(state: GameState, from: Vec2, y: number, to: Vec2, seconds: number, load: Omit<Load, 'left'>): Shot {
  const d = dist(from, to), { speed, vy } = lob(d, y, seconds), dir = d > 1e-4 ? { x: (to.x - from.x) / d, z: (to.z - from.z) / d } : { x: 0, z: 1 };
  const s = launch(state, { from, y, dir, pitch: 0, speed }, { ...load, left: d + 20 });
  s.vy = vy;
  state.dangers.push({ id: state.nextId++, by: load.by, civId: load.civId, at: { ...to }, radius: load.splash ?? 1, from: state.time, until: state.time + seconds, kind: 'stone' });
  return s;
}
const jitter = (state: GameState, size: number): number => (random(state) + random(state) - 1) * size;
/** 손에 든 활이나 총을 쏜다. turn은 겹화살처럼 옆으로 벌린 각도 */
export function fire(state: GameState, L: Lookup, u: Unit, draw: number, over: { damage?: number; speed?: number; turn?: number; pierce?: boolean; slow?: number; stagger?: number; /** 날아가는 거리 */ left?: number } = {}): Shot {
  const w = weaponOf(u), spec = armsOf(u), h = u.hero, focus = state.time < u.focus.until;
  const aim = aimShot(state, L, u, draw), aiming = h?.aiming, walking = h && length(h.dir.x, h.dir.z) > 0.01;
  const sway = focus ? 0 : !h ? 0.045 : spec.draw ? 0.035 * (1 - draw) + (aiming ? 0 : 0.015) + (walking ? 0.012 : 0) : spreadOf(u, state.time, !!aiming, !!walking);
  const yaw = Math.atan2(aim.dir.x, aim.dir.z) + (over.turn ?? 0) + (sway ? jitter(state, sway) : 0);
  const damage = damageOf(state, u) * (h && spec.draw ? drawPower(draw) : 1) * (over.damage === undefined ? 1 : over.damage * (spec.heft ?? 1)) * (focus ? 1 + u.focus.power : 1);
  // 숨 고르기는 다음 한 발에 듣는다. 연발총은 한 발이 약하므로 쏘기 시작한 뒤 1초 동안 듣는다.
  if (focus) u.focus = (spec.heft ?? 1) > 1 ? { ...u.focus, until: Math.min(u.focus.until, state.time + 1) } : { until: 0, power: 0 };
  // 여러 알이 나가면 피해와 힘을 나누어 싣고 저마다 퍼진다.
  const many = spec.pellets, n = many?.count ?? 1, wide = many ? (aiming ? many.aimed : many.spread) : 0;
  const one = (yaw: number, tilt: number): Shot => launch(state, { ...aim, dir: { x: Math.sin(yaw), z: Math.cos(yaw) }, pitch: aim.pitch + tilt + (sway ? jitter(state, sway * 0.4) : 0), speed: aim.speed * (over.speed ?? 1) }, {
    civId: u.civId, by: u.id, damage: damage / n, kind: stones(u) || spec.stone ? 'stone' : w === 'gun' ? 'bullet' : 'arrow', left: over.left ?? (spec.range ?? 30) * 1.5, pierce: over.pierce ?? false, slow: over.slow ?? 0, siege: spec.siege * HERO.buildingDamage, stagger: (over.stagger ?? spec.stagger * (h ? 0.4 + 0.6 * draw : 1)) / n, ...(spec.breaks !== undefined && { breaks: spec.breaks }), ...(spec.power && h && { power: spec.power }), ...(spec.fade && h && { fade: { out: over.left ?? spec.range! * 1.5, ...spec.fade } }),
  });
  const first = one(yaw, 0);
  for (let i = 1; i < n; i++) one(yaw + jitter(state, wide), jitter(state, wide * 0.5));
  return first;
}

/** 떨어진 자리를 넓게 때린다. 가운데가 가장 아프다. */
function burst(state: GameState, L: Lookup, s: Shot, at: Vec2): void {
  const by = state.units.find(u => u.id === s.by) ?? null;
  for (let c = 0; c < L.units.length; c++) if (c !== s.civId) for (const u of L.units[c]) {
    const d = dist(u.pos, at) - bodyOf(state, u).r;
    if (d < s.splash && !sheltered(state, u)) hurtUnit(state, u, { damage: s.damage * (1 - 0.5 * clamp(d / s.splash, 0, 1)), civId: s.civId, by, from: at, stagger: s.stagger ?? 2, push: 5, breaks: 1.6, harm: 'blast' });
  }
  for (const v of [...state.vehicles]) if (v.rider === null && dist(v.pos, at) < s.splash + VEHICLES[v.type].radius) hurtVehicle(state, v, s.damage, s.civId, by, { from: at, harm: 'blast' });
  if (s.siege) for (let c = 0; c < L.buildings.length; c++) if (c !== s.civId) for (const b of L.buildings[c]) {
    const g = gap(b, at);
    if (g < s.splash * 0.6) hurtBuilding(state, b, s.damage * s.siege * (b.type === 'hall' || isBig(b.type) ? s.hall ?? 1 : 1) * (g < 0.5 ? 1 : 0.5), s.civId, by, at);
  }
}
/** 불꽃병이 깨진 자리에 불길이 남는다. */
function ignite(state: GameState, s: Shot, at: Vec2, damage = s.damage): void {
  state.dangers.push({ id: state.nextId++, by: s.by, civId: s.civId, at: { ...at }, radius: s.splash, from: state.time, until: state.time + 4, kind: 'fire', burn: { damage, next: state.time } });
}
/** 날아온 거리만큼 약해진 피해 */
function hurtOf(s: Shot): number {
  const f = s.fade;
  return f ? s.damage * (1 - (1 - f.least) * clamp((f.out - s.left - f.from) / (f.to - f.from), 0, 1)) : s.damage;
}
/** 힘이 남았으면 뚫고 지나간다. 지날 때마다 피해가 7할로 준다. */
function through(s: Shot, cost: number, id: number): boolean {
  if ((s.power ?? 0) < cost) return false;
  s.power! -= cost; s.damage *= 0.7; if (!s.hit.includes(id)) s.hit.push(id);
  return true;
}
/** 트인 짐칸을 맞힌 것은 탄 사람 가운데 하나에게 간다. */
function hitAboard(state: GameState, u: Unit): Unit {
  const v = vehicleOf(state, u);
  if (!v?.crew || RIDES[v.type].cover[1] >= 1) return u;
  const all = aboard(v), id = all[Math.floor(random(state) * all.length)];
  return state.units.find(x => x.id === id && x.activity !== 'down') ?? u;
}
function land(state: GameState, L: Lookup, s: Shot, c: Contact): boolean {
  if (s.splash > 0) { if (s.kind === 'flask') ignite(state, s, c.at); else burst(state, L, s, c.at); if (s.fire) ignite(state, s, c.at, s.fire); return true; }
  const by = state.units.find(u => u.id === s.by) ?? null, from = { x: c.at.x - s.dir.x, z: c.at.z - s.dir.z };
  if ('unit' in c) {
    const u = hitAboard(state, c.unit), head = u.vehicleId === null && c.y > HEAD && (u.kind === 'hero' || !['deer', 'boar', 'wolf'].includes(u.kind));
    s.hit.push(u.id);
    const got = hurtUnit(state, u, { damage: hurtOf(s), civId: s.civId, by, from, stagger: s.stagger ?? 0.5, push: s.kind === 'bullet' ? Math.min(1.5, 2 * (s.stagger ?? 1)) : 1.5, head, shot: true, bullet: s.kind === 'bullet', breaks: s.breaks, ...(s.thrown && { stone: true }) });
    if (got === 'dodge') return false;
    if (s.spear) { if (got === 'block' && u.hero) u.pinned = { until: state.time + PIN.seconds, power: PIN.power }; drop(by, s, c.at); }
    if (s.thrown) { if (got === 'hit') daze(state, u); return true; }
    if (got === 'hit' && s.slow && u.activity !== 'down') u.slow = { until: state.time + 2.5, power: s.slow };
    if (s.pierce && got === 'hit') { s.damage *= 0.85; return false; }
    return !(got === 'hit' && through(s, 1, u.id));
  }
  if (s.spear) drop(by, s, c.at);
  if (s.kind === 'bullet') mark(state, s, c);
  if ('vehicle' in c) { hurtVehicle(state, c.vehicle, hurtOf(s), s.civId, by, { from, shot: true, bullet: s.kind === 'bullet' }); return true; }
  if ('node' in c) return !(c.node.kind === 'wood' && through(s, 1.5, c.node.id));
  if ('building' in c && s.siege) hurtBuilding(state, c.building, hurtOf(s) * s.siege, s.civId, by, c.at);
  return true;
}
/** 방패에 박힌 투창이 막는 힘을 깎는 초와 크기 */
const PIN = { seconds: 6, power: 0.2 };
/** 던진 투창이 멈춘 자리에 떨어진다. */
function drop(by: Unit | null, s: Shot, at: Vec2): void { const one = by?.loose?.find(x => x.id === s.id); if (one) one.at = { ...at }; }
/** 투창을 던진다. */
export function toss(state: GameState, L: Lookup, u: Unit): void {
  const t = armsOf(u).toss!, s = fire(state, L, u, 1, { damage: t.power, left: t.range * 1.5 });
  s.spear = true; (u.loose ??= []).push({ id: s.id, at: null, until: state.time + t.back });
}
/** 맨손 돌던지기. 누구나 처음부터 쓴다. 피해는 무기, 솜씨, 시대와 상관없이 같아서 뒤로 갈수록 견제에만 쓸모가 있다. */
export const STONE = { damage: 7, wait: 2.4, windup: 0.26, rest: 0.26, speed: 18, range: 20, /** 겨눈 곳보다 들어 던지는 각도. 열 걸음쯤까지는 조준점대로 맞는다. */ lift: 0.15, /** 맞은 이의 발이 느려지는 몫과 초 */ slow: 0.4, slowFor: 1.3, /** 사람이 아닌 것이 움찔하는 초 */ flinch: 0.35 };
/** 돌을 던진다. 겨눴으면 높이는 겨눈 대로이고, 옆으로만 한 걸음 안의 적에게 맞춰 준다(어깨 너머로 보는 눈과 손의 차이). 겨누지 않았으면 앞쪽의 적을 어림해 던진다. */
export function throwStone(state: GameState, L: Lookup, u: Unit, a: Act): void {
  const h = u.hero, len = h ? length(h.aim.x, h.aim.z) : 0, way = len > 0.01 ? { x: h!.aim.x / len, z: h!.aim.z / len } : a.dir;
  const aimed = a.stone!.aimed && !!h, foe = pickTarget(state, L, u, way, STONE.range, aimed ? 0.2 : 0.4), to = foe ? lead(state, u.pos, EYE, foe, STONE.speed, 0.9) : { dir: way, pitch: 0.12 };
  if (aimed) { if (foe && Math.abs(to.dir.x * way.z - to.dir.z * way.x) * dist(u.pos, foe.pos) > 1.1) to.dir = way; to.pitch = h!.pitch + STONE.lift; }
  const yaw = Math.atan2(to.dir.x, to.dir.z) + jitter(state, 0.02);
  a.dir = to.dir; u.facing = yaw;
  launch(state, { from: { ...u.pos }, y: EYE, dir: { x: Math.sin(yaw), z: Math.cos(yaw) }, pitch: to.pitch, speed: STONE.speed }, { civId: u.civId, by: u.id, damage: STONE.damage, kind: 'stone', left: STONE.range * 2, stagger: 0.4, thrown: true });
}
/** 돌에 맞으면 발이 잠깐 늦어지고, 짐승과 졸개는 하던 짓을 멈칫한다. 큰 놈은 끄떡없다. */
function daze(state: GameState, u: Unit): void {
  if (u.activity === 'down' || u.vehicleId !== null) return;
  if (u.slow.until < state.time + STONE.slowFor) u.slow = { until: state.time + STONE.slowFor, power: Math.max(STONE.slow, state.time < u.slow.until ? u.slow.power : 0) };
  if (!u.hero && u.kind !== 'chief' && u.kind !== 'bulwark' && state.time - u.staggerAt > COMBAT.stagger.rest) stagger(state, u, STONE.flinch);
}
/** 떨어진 투창을 줍고, 오래된 것은 새것으로 채운다. */
export function regain(state: GameState, u: Unit): void {
  if (!u.loose) return;
  u.loose = u.loose.filter(x => state.time < x.until && !(x.at && dist(x.at, u.pos) < 1.3));
  if (!u.loose.length) delete u.loose;
}
/** 총알이 박힌 자리를 화면에 알린다. 총알은 한 틱 안에 날아가 박히기도 해서 화면이 스스로 알 수 없다. */
function mark(state: GameState, s: Shot, c: Contact): void {
  const on = 'vehicle' in c ? 'metal' : 'node' in c ? (c.node.kind === 'wood' ? 'wood' : 'stone') : 'building' in c ? (state.civs[c.building.civId].era < 2 && c.building.type !== 'wall' ? 'wood' : 'stone') : 'ground';
  const flat = 'ground' in c ? c.y < 0.05 : 'building' in c ? isBarrier(c.building.type) : 'node' in c && c.node.kind === 'wood';
  note(state, { at: c.at, kind: 'mark', amount: 0, by: s.by ?? 0, to: 0, mark: { y: c.y, dir: { ...s.dir }, on: on === 'ground' && !flat ? 'stone' : on, ...(flat && { sticks: true as const }) } });
}
/** 모든 투사체와 불길을 한 틱 나아가게 한다. */
export function stepShots(state: GameState, L: Lookup, dt: number): void {
  if (state.dangers.length) stepFires(state, L);
  if (!state.shots.length) return;
  const keep: Shot[] = [];
  for (const s of state.shots) {
    if (s.fuse !== undefined) { if (roll(state, L, s, dt)) keep.push(s); continue; }
    let gone = false;
    // 꿰뚫거나 피한 적을 지나 같은 틱에 뒤의 것도 맞을 수 있다. 맞은 것은 s.hit에 남아 다시 고르지 않는다.
    for (let i = 0; i < 8 && !gone; i++) { const c = contact(state, L, s, dt); if (!c) break; gone = land(state, L, s, c); }
    if (gone) continue;
    fly(s, dt);
    if (s.left > 0 && Math.abs(s.pos.x) < WORLD / 2 && Math.abs(s.pos.z) < WORLD / 2) keep.push(s);
  }
  state.shots = keep;
}
function stepFires(state: GameState, L: Lookup): void {
  if (state.dangers.some(d => d.until <= state.time)) state.dangers = state.dangers.filter(d => d.until > state.time);
  for (const d of state.dangers) {
    if (!d.burn || state.time < d.burn.next) continue;
    d.burn.next += 0.5;
    const by = state.units.find(u => u.id === d.by) ?? null;
    for (let c = 0; c < L.units.length; c++) if (c !== d.civId) for (const u of L.units[c]) if (dist(u.pos, d.at) < d.radius + BODY.radius && !sheltered(state, u)) hurtUnit(state, u, { damage: d.burn.damage, civId: d.civId, by, from: d.at, stagger: 0, push: 0, sure: true, harm: 'fire' });
    for (const v of state.vehicles) if (v.civId !== d.civId && dist(v.pos, d.at) < d.radius + VEHICLES[v.type].radius * 0.5 && mayWreck(state, d.civId, v)) snag(state, v);
    for (const v of [...state.vehicles]) if (v.rider === null && v.civId !== d.civId && dist(v.pos, d.at) < d.radius + VEHICLES[v.type].radius * 0.7) hurtVehicle(state, v, d.burn.damage, d.civId, by, { from: d.at, harm: 'fire' });
  }
}

// ---------- 터지는 것 ----------

/** core까지는 온전히, edge에서는 least만큼 다친다. ride와 siege는 탈것과 건물의 배율 */
export interface Blast { damage: number; core: number; edge: number; least: number; ride: number; siege: number; push: number; stagger: number; /** 쇠로 된 탈것에 붙어 터질 때의 배율. 궤도와 바퀴도 이때 걸린다. */ iron?: number }
/** 수류탄. 던지고 fuse초 뒤에 터진다. */
export const BOMB: Blast & { fuse: number; speed: number } = { damage: 68, core: 1.5, edge: 4.5, least: 0.28, ride: 0.6, iron: 1.6, siege: 0.8, push: 8, stagger: 3, fuse: 1.6, speed: 15 };
/** 몸이 터진 자리에서 얼마나 드러나 있는가. 벽이나 건물 뒤면 0, 바위나 낮은 것 뒤면 0.4 */
function bared(state: GameState, L: Lookup, at: Vec2, y: number, u: Unit): number {
  const dx = u.pos.x - at.x, dz = u.pos.z - at.z;
  let k = 1;
  firstWall(L, at, dx, dz, (b, t0) => { const tall = tallOf(b); if (tall > 1.5 && t0 < 0.98) k = 0; else if (tall > 0.5) k = Math.min(k, 0.4); return null; });
  if (k) for (const n of state.nodes) {
    const c = n.amount > 0 ? COVER[n.kind] : undefined;
    if (!c || n.kind === 'wood' || Math.abs(n.pos.x - at.x) > 8 || Math.abs(n.pos.z - at.z) > 8) continue;
    const hit = crossCircle(at.x, at.z, dx, dz, n.pos, c[0]);
    if (hit && hit[0] > 0 && hit[0] < 1 && y < c[1]) k = Math.min(k, 0.4);
  }
  return k;
}
const ironed = (v: Vehicle): boolean => ['iron', 'armour', 'hull'].includes(RIDES[v.type].stuff);
/** 한 자리에서 터진다. 가려진 사람은 덜 다치고, 벽 뒤는 안전하다. */
export function explode(state: GameState, L: Lookup, at: Vec2, y: number, x: Blast, by: Unit | null, civId: number): void {
  const part = (d: number): number => (d >= x.edge ? 0 : 1 - (1 - x.least) * clamp((d - x.core) / (x.edge - x.core), 0, 1));
  for (let c = 0; c < L.units.length; c++) if (c !== civId) for (const u of L.units[c]) {
    if (u.activity === 'down' || sheltered(state, u)) continue;
    const v = vehicleOf(state, u), k = part(Math.max(0, dist(u.pos, at) - bodyOf(state, u).r)), open = k && bared(state, L, at, y, u);
    if (k && open) hurtUnit(state, u, { damage: x.damage * k * open, civId, by, from: at, stagger: x.stagger * k * open, push: x.push * k * open, breaks: 1.6, harm: 'blast', ...(v && ironed(v) && { ride: x.iron ?? 1 }) });
  }
  if (x.iron) for (const v of state.vehicles) if (v.civId !== civId && ironed(v) && mayWreck(state, civId, v) && dist(v.pos, at) < VEHICLES[v.type].radius + x.core * 0.8) snag(state, v);
  for (const v of [...state.vehicles]) if (v.rider === null && v.civId !== civId && mayWreck(state, civId, v)) { const k = part(Math.max(0, dist(v.pos, at) - VEHICLES[v.type].radius)); if (k) hurtVehicle(state, v, x.damage * (ironed(v) ? x.iron ?? 1 : x.ride) * k, civId, by, { from: at, harm: 'blast' }); }
  for (let c = 0; c < L.buildings.length; c++) if (c !== civId) for (const b of L.buildings[c]) { const g = gap(b, at); if (g < x.edge * 0.5) hurtBuilding(state, b, x.damage * x.siege * (g < 1 ? 1 : 0.5), civId, by, at); }
}
/** 수류탄을 던진다. 겨누는 중이면 높이 들수록 멀리 가고, 아니면 앞의 적 발밑으로 던진다. 처음 떨어질 자리를 미리 알린다. */
export function throwBomb(state: GameState, L: Lookup, u: Unit, dir: Vec2): void {
  if (!u.bombs) return;
  u.bombs--;
  const h = u.hero, foe = h?.aiming ? null : pickTarget(state, L, u, dir, 18, 0.5), from = { x: u.pos.x + dir.x * 0.4, z: u.pos.z + dir.z * 0.4 };
  const d = foe ? Math.max(2, dist(foe.pos, from)) : 10, throwAt = foe || !h?.aiming ? lob(d, EYE, 0.35 + d * 0.045) : { speed: Math.cos(h.pitch + 0.3) * BOMB.speed, vy: Math.sin(h.pitch + 0.3) * BOMB.speed };
  const to = foe ? { x: (foe.pos.x - from.x) / d, z: (foe.pos.z - from.z) / d } : dir, s = launch(state, { from, y: EYE, dir: to, pitch: 0, speed: throwAt.speed }, { civId: u.civId, by: u.id, damage: BOMB.damage, kind: 'bomb', left: 60, splash: BOMB.edge, fuse: state.time + BOMB.fuse });
  s.vy = throwAt.vy;
  const air = Math.min(BOMB.fuse, (s.vy + Math.sqrt(s.vy * s.vy + 2 * G * EYE)) / G);
  state.dangers.push({ id: state.nextId++, by: s.id, civId: u.civId, at: { x: from.x + to.x * s.speed * air, z: from.z + to.z * s.speed * air }, radius: BOMB.edge, from: state.time, until: s.fuse!, kind: 'stone' });
}
/** 터질 때까지 날고 튀고 구른다. 터졌으면 false */
function roll(state: GameState, L: Lookup, s: Shot, dt: number): boolean {
  if (state.time >= s.fuse! - 1e-6) { explode(state, L, s.pos, s.y, BOMB, state.units.find(u => u.id === s.by) ?? null, s.civId); return false; }
  const c = contact(state, L, s, dt), mark = state.dangers.find(d => d.by === s.id);
  if (!c) { fly(s, dt); s.left = 60; return true; }
  s.pos = { ...c.at };
  if ('ground' in c && c.y < 0.05) { s.y = 0.05; s.vy = s.vy < -2 ? -s.vy * 0.3 : 0; s.speed *= s.vy ? 0.45 : 0.86; }
  else { s.dir = { x: -s.dir.x, z: -s.dir.z }; s.speed *= 0.2; s.y = Math.max(0.05, c.y); s.pos.x += s.dir.x * 0.1; s.pos.z += s.dir.z * 0.1; } // 벽이나 몸에 맞으면 튕겨 떨어진다.
  if (mark) mark.at = { ...s.pos };
  return true;
}
/** 돌팔매로 돌을 던지는 야만인인가. 시대가 오르면 같은 자리의 사람이 활과 총을 든다. */
export const stones = (u: Unit): boolean => u.kind === 'slinger' && !u.garb;
/** NPC가 쏘는 거리. 이보다 멀면 다가가야 한다. */
export const shootRange = (u: Unit): number => (stones(u) ? 16 : (armsOf(u).range ?? 0) * (u.kind === 'hero' ? 0.75 : 0.6));
