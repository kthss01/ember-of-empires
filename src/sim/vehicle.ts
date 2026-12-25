import { BODY, BUILDINGS, HERO, WORLD } from './config';
import { hurtBuilding, hurtUnit, note, stagger, startSwing, aimOf } from './combat';
import { costEntries, costText } from './goods';
import { VEHICLES, WEAPONS } from './items';
import { keepOff, landOf, paceAt, sample } from './land';
import { mayWreck } from './law';
import { lookup, nearBuildings, type Lookup } from './lookup';
import { gap, isBarrier, isOpen, pushOut, pushPosts, reachOf } from './shape';
import { crossBuilding, launchLob } from './shots';
import { weaponOf } from './stats';
import { knows, TECHS } from './techs';
import { canAfford } from './territory';
import type { Building, Command, Cost, Good, GameState, ResourceKind, Unit, Vec2, Vehicle, VehicleType } from './types';
import { clamp, dist, length, nearest, pushEvent } from './util';

// 탈것은 스스로 자리와 빠르기를 갖고, 탄 사람은 그 위에 얹힌다. 방향을 바꾸는 데도, 빨라지고 멈추는 데도 시간이 걸린다.

/** 탄 사람 대신 탈것이 받는 피해의 비율. 1이면 탄 사람은 다치지 않는다. */
export const COVER: Record<VehicleType, number> = { horse: 0.45, cart: 0.3, ram: 1, catapult: 0.3 };
export const VEHICLE_HEIGHT: Record<VehicleType, number> = { horse: 2.5, cart: 2.2, ram: 2.4, catapult: 2.6 };
/** 빨라지는 힘과 멈추는 힘 (m/s²) */
const PULL: Record<VehicleType, { go: number; stop: number }> = { horse: { go: 6.5, stop: 11 }, cart: { go: 3, stop: 7 }, ram: { go: 1.4, stop: 4 }, catapult: { go: 1.2, stop: 4 } };
/** 말: 걷는 빠르기의 비율, 들이받기 시작하는 빠르기 */
export const HORSE = { trot: 0.5, trample: 6.2 };
/** 충차가 들이받기까지, 투석기가 놓기까지의 초. 투석기는 끝까지 당기는 데 full초, 거리는 near~far */
export const ENGINE = { /** 공방전을 기다리는 자리에서 노리는 건물까지 */ camp: 120, ram: 0.55, reach: 1.1, loose: 0.35, full: 2.2, near: 10, far: 46, splash: 3.4, soft: 0.3 };
const REACH = 2.4;

export const vehicleOf = (state: GameState, u: Unit): Vehicle | null => (u.vehicleId === null ? null : state.vehicles.find(v => v.id === u.vehicleId) ?? null);
export const loadOf = (v: Vehicle): number => costEntries(v.load).reduce((n, [, x]) => n + x, 0);
const head = (v: Vehicle): Vec2 => ({ x: Math.sin(v.facing), z: Math.cos(v.facing) });
const passes = (v: Vehicle, b: Building): boolean => b.type === 'gate' && b.civId === v.civId;

/** 이 탈것을 지금 만들 수 없는 이유 */
export function vehicleProblem(state: GameState, u: Unit, type: VehicleType): string | null {
  const spec = VEHICLES[type], c = state.civs[u.civId];
  if (!spec) return '없는 탈것입니다';
  if (!knows(c, spec.tech)) return `'${TECHS[spec.tech].name}' 기술을 먼저 배워야 합니다`;
  if (!shopFor(state, u, type)) return `${BUILDINGS[spec.at].name} 가까이에서 만들 수 있습니다`;
  if (state.vehicles.filter(v => v.civId === u.civId && v.type === type).length >= spec.limit) return `${spec.name}은(는) ${spec.limit}까지 가질 수 있습니다`;
  return canAfford(c.stock, spec.cost) ? null : `재료가 모자랍니다 (${costText(spec.cost)})`;
}
const shopFor = (state: GameState, u: Unit, type: VehicleType) => state.buildings.find(b => b.civId === u.civId && b.type === VEHICLES[type].at && b.progress >= 1 && gap(b, u.pos) < HERO.near);

export function vehicleCommand(state: GameState, u: Unit, cmd: Command): string | null | undefined {
  if (cmd.type === 'ride') return ride(state, u);
  if (cmd.type !== 'makeVehicle') return undefined;
  const problem = vehicleProblem(state, u, cmd.vehicle);
  if (problem) return problem;
  const spec = VEHICLES[cmd.vehicle], c = state.civs[u.civId], shop = shopFor(state, u, cmd.vehicle)!, r = reachOf(shop.type) + spec.radius + 0.4;
  // 만드는 사람 쪽부터 돌아가며 빈자리를 찾는다.
  const base = Math.atan2(u.pos.x - shop.pos.x, u.pos.z - shop.pos.z), edge = WORLD / 2 - 3;
  for (let i = 0; i < 12; i++) {
    const a = base + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * (Math.PI / 6), at = { x: shop.pos.x + Math.sin(a) * r, z: shop.pos.z + Math.cos(a) * r };
    if (Math.abs(at.x) > edge || Math.abs(at.z) > edge || sample(landOf(state), at) < spec.radius || state.buildings.some(b => !isOpen(b.type) && gap(b, at) < spec.radius) || state.vehicles.some(v => dist(v.pos, at) < VEHICLES[v.type].radius + spec.radius)) continue;
    for (const [g, n] of costEntries(spec.cost)) c.stock[g] -= n;
    makeVehicle(state, u.civId, cmd.vehicle, at, a);
    pushEvent(state, `${spec.name}을(를) 마련했습니다`, u.civId, at);
    return null;
  }
  return '둘레에 빈자리가 없습니다';
}
export function makeVehicle(state: GameState, civId: number, type: VehicleType, pos: Vec2, facing = 0): Vehicle {
  const v: Vehicle = { id: state.nextId++, civId, type, pos: { ...pos }, facing, hp: VEHICLES[type].hp, maxHp: VEHICLES[type].hp, rider: null, cooldown: 0, speed: 0, load: {} };
  state.vehicles.push(v);
  return v;
}
/** 지금 탈 수 있는 가장 가까운 우리 탈것 */
export const mountNear = (state: GameState, u: Unit): Vehicle | null => nearest(state.vehicles, u.pos, REACH + 1.8, v => v.civId === u.civId && v.rider === null && dist(v.pos, u.pos) < VEHICLES[v.type].radius + REACH);
function ride(state: GameState, u: Unit): string | null {
  if (u.vehicleId !== null) {
    if (u.act) return '지금은 내릴 수 없습니다';
    if (Math.abs(vehicleOf(state, u)?.speed ?? 0) > 7) return '너무 빨라서 내릴 수 없습니다';
    dismount(state, u);
    return null;
  }
  if (u.act) return '지금은 탈 수 없습니다';
  const v = mountNear(state, u);
  if (!v) return '가까이에 탈것이 없습니다';
  if (u.carry && v.type !== 'cart') return '들고 있는 것을 먼저 맡겨야 합니다';
  v.rider = u.id; u.vehicleId = v.id; u.pos = { ...v.pos }; u.blocking = false; u.draw = 0; u.push = { x: 0, z: 0 }; u.queued = null;
  return null;
}
/** 내리거나 떨어진다. 탈것 옆의 빈 쪽에 선다. */
export function dismount(state: GameState, u: Unit): void {
  const v = vehicleOf(state, u);
  u.vehicleId = null; u.draw = 0;
  if (!v) return;
  v.rider = null; delete v.strikeAt;
  const r = VEHICLES[v.type].radius + BODY.radius + 0.15, edge = WORLD / 2 - 1.5;
  const spots = [1, -1, 2, 0].map(k => ({ x: v.pos.x + Math.sin(v.facing + (k * Math.PI) / 2) * r, z: v.pos.z + Math.cos(v.facing + (k * Math.PI) / 2) * r }));
  // 성벽 너머로 내려 벽을 넘는 일이 없게 가는 길도 본다.
  const free = spots.find(p => Math.abs(p.x) < edge && Math.abs(p.z) < edge && sample(landOf(state), p) >= BODY.radius && state.buildings.every(b => isOpen(b.type) || (gap(b, p) >= BODY.radius && !cuts(b, v.pos, p))));
  u.pos = free ?? { ...v.pos };
}
const cuts = (b: Building, from: Vec2, to: Vec2): boolean => { const t = isBarrier(b.type) ? crossBuilding(b, from, to.x - from.x, to.z - from.z) : null; return !!t && t[1] >= 0 && t[0] <= 1; };

/** 탈것이 다치는 유일한 길 */
export function hurtVehicle(state: GameState, v: Vehicle, damage: number, civId: number, by: Unit | null): void {
  if (!mayWreck(state, civId, v) || v.hp <= 0 || damage <= 0) return;
  v.hp -= damage; v.hurtAt = state.time;
  if (by) by.foughtAt = state.time;
  note(state, { at: v.pos, kind: 'building', amount: Math.round(damage), by: by?.id ?? 0, to: v.id });
  if (v.hp > 0) return;
  const rider = v.rider === null ? null : state.units.find(u => u.id === v.rider);
  if (rider && rider.activity !== 'down') { dismount(state, rider); stagger(state, rider, 0.8); }
  state.vehicles = state.vehicles.filter(x => x !== v);
  // 부서진 짐수레의 짐은 절반을 부순 쪽이 챙긴다.
  const thief = state.civs[civId];
  if (!thief.wild) for (const [g, n] of costEntries(v.load)) { thief.stock[g] += n / 2; note(state, { at: v.pos, kind: 'gain', amount: Math.round(n / 2), by: by?.id ?? 0, to: by?.id ?? 0, good: g }); }
  pushEvent(state, `${VEHICLES[v.type].name}이(가) ${v.type === 'horse' ? '쓰러졌습니다' : '부서졌습니다'}`, v.civId, v.pos);
}

// ---------- 몰기 ----------

/** 탄 사람의 입력으로 몬다. step.ts가 걷기 대신 부른다. */
export function drive(state: GameState, L: Lookup, u: Unit, dt: number): void {
  const v = vehicleOf(state, u), h = u.hero!;
  if (!v) { u.vehicleId = null; return; }
  const spec = VEHICLES[v.type], stunned = u.act?.kind === 'stagger', want = stunned ? 0 : length(h.dir.x, h.dir.z), busy = v.strikeAt !== undefined;
  let top = spec.speed;
  if (v.type === 'horse') {
    if (!h.sprint || u.stamina <= 1) top *= HORSE.trot; // 달리는 데 드는 기력은 사람이 뛸 때와 같다(step.ts).
  }
  if (v.type === 'cart') top *= 1 - (0.35 * loadOf(v)) / spec.load;
  top *= paceAt(L.land, v.pos, true); // 숲과 여울에서는 탈것이 느리다.
  let goal = 0;
  if (want > 0.01 && !busy) {
    const off = turn(v, Math.atan2(h.dir.x, h.dir.z), spec.turn * (1 - (0.45 * Math.abs(v.speed)) / spec.speed) * dt);
    // 크게 돌아야 하면 속도를 줄이고 돈다.
    goal = top * Math.min(1, want) * Math.max(v.type === 'horse' ? 0.15 : 0, Math.cos(Math.min(Math.PI / 2, off)));
  }
  accelerate(v, goal, dt);
  move(L, v, dt);
  if (v.type === 'horse') { trample(state, L, v, u); if (h.attack && !stunned && !WEAPONS[weaponOf(u)].range) startSwing(state, u, aimOf(state, L, u, WEAPONS[weaponOf(u)].reach + 2)); }
  if (v.type === 'ram' && h.attack && !busy && v.cooldown <= 0) { v.strikeAt = state.time + ENGINE.ram; v.cooldown = spec.cooldown; u.foughtAt = state.time; }
  if (v.type === 'catapult') aimEngine(state, v, u, dt);
  u.facing = u.act?.kind === 'swing' ? Math.atan2(u.act.dir.x, u.act.dir.z) : v.facing;
  u.pos.x = v.pos.x; u.pos.z = v.pos.z; u.blocking = false;
}
/** 목표 각도로 max만큼 돌리고 남은 차이를 돌려준다. */
function turn(v: Vehicle, to: number, max: number): number {
  const full = Math.PI * 2, off = ((((to - v.facing + Math.PI) % full) + full) % full) - Math.PI;
  v.facing += clamp(off, -max, max);
  if (v.facing > Math.PI) v.facing -= full; else if (v.facing < -Math.PI) v.facing += full;
  return Math.max(0, Math.abs(off) - max);
}
function accelerate(v: Vehicle, goal: number, dt: number): void {
  const p = PULL[v.type];
  v.speed = goal > v.speed ? Math.min(goal, v.speed + p.go * dt) : Math.max(goal, v.speed - p.stop * dt);
}
function move(L: Lookup, v: Vehicle, dt: number): void {
  if (Math.abs(v.speed) < 1e-3) { v.speed = 0; return; }
  const d = head(v), total = v.speed * dt, n = Math.ceil(Math.abs(total) / 0.4), r = VEHICLES[v.type].radius, edge = WORLD / 2 - 1.5 - r, x0 = v.pos.x, z0 = v.pos.z;
  for (let i = 0; i < n; i++) {
    v.pos.x = clamp(v.pos.x + (d.x * total) / n, -edge, edge); v.pos.z = clamp(v.pos.z + (d.z * total) / n, -edge, edge);
    for (const b of nearBuildings(L, v.pos)) (passes(v, b) ? pushPosts : pushOut)(b, v.pos, r);
    keepOff(L.land, v.pos, r);
  }
  // 부딪혀 나아가지 못한 만큼 느려진다.
  const went = (v.pos.x - x0) * d.x + (v.pos.z - z0) * d.z;
  if (went < total * 0.9) v.speed = Math.max(0, went / dt);
}
/** 달리는 말이 앞의 적을 들이받는다. 창을 들고 막아선 적에게는 말이 다친다. */
function trample(state: GameState, L: Lookup, v: Vehicle, rider: Unit): void {
  if (v.speed < HORSE.trample || v.cooldown > 0) return;
  const spec = VEHICLES.horse, d = head(v), k = v.speed / spec.speed;
  let hits = 0;
  for (let c = 0; c < L.units.length; c++) if (c !== v.civId) for (const foe of L.units[c]) {
    const dx = foe.pos.x - v.pos.x, dz = foe.pos.z - v.pos.z, away = length(dx, dz);
    if (foe.activity === 'down' || foe.vehicleId !== null || away > spec.radius + BODY.radius + 0.35 || dx * d.x + dz * d.z < 0) continue;
    const braced = foe.blocking && weaponOf(foe) === 'spear' && -(Math.sin(foe.facing) * d.x + Math.cos(foe.facing) * d.z) > 0.5;
    if (braced) { hurtVehicle(state, v, 70 * k, foe.civId, foe); v.speed = 0; v.cooldown = spec.cooldown; stagger(state, rider, 0.9); return; }
    const got = hurtUnit(state, foe, { damage: spec.damage * (1.3 + 0.15 * state.civs[v.civId].era) * k, civId: v.civId, by: rider, from: { x: foe.pos.x - d.x, z: foe.pos.z - d.z }, stagger: 4, push: 8 * k, breaks: 2 });
    if (got !== 'none' && got !== 'dodge') hits++;
    if (rider.vehicleId === null) return; // 튕겨내기에 걸려 떨어졌다.
  }
  if (hits) { v.cooldown = spec.cooldown; v.speed *= 0.65; }
}

/** 충차 앞머리에 닿은 건물 */
export function ramTarget(L: Lookup, v: Vehicle): Building | null {
  const d = head(v), nose = VEHICLES.ram.radius, tip = { x: v.pos.x + d.x * nose, z: v.pos.z + d.z * nose };
  let best: Building | null = null, bestD = ENGINE.reach;
  for (const b of nearBuildings(L, v.pos)) if (b.civId !== v.civId) { const g = gap(b, tip); if (g < bestD) { bestD = g; best = b; } }
  return best;
}
/** 투석기가 이만큼 당기면 떨어지는 자리. 화면은 이 자리에 동그라미를 그린다. */
export function engineSpot(v: Vehicle, draw: number): { at: Vec2; radius: number; seconds: number } {
  const d = head(v), far = ENGINE.near + (ENGINE.far - ENGINE.near) * clamp(draw, 0, 1);
  return { at: { x: v.pos.x + d.x * far, z: v.pos.z + d.z * far }, radius: ENGINE.splash, seconds: 1.2 + far * 0.032 };
}
/** 노리는 쪽으로 천천히 돌고, 누르는 동안 당기고, 놓으면 던진다. */
function aimEngine(state: GameState, v: Vehicle, u: Unit, dt: number): void {
  const h = u.hero!, aimed = length(h.aim.x, h.aim.z) > 0.01;
  if (v.strikeAt !== undefined) return;
  if (aimed && (h.aiming || h.attack) && Math.abs(v.speed) < 0.3) turn(v, Math.atan2(h.aim.x, h.aim.z), VEHICLES.catapult.turn * dt);
  if (h.attack && v.cooldown <= 0 && u.act?.kind !== 'stagger') { u.draw = Math.min(1, u.draw + dt / ENGINE.full); u.foughtAt = state.time; }
  else if (u.draw > 0.02) { v.strikeAt = state.time + ENGINE.loose; v.cooldown = VEHICLES.catapult.cooldown; }
  else u.draw = 0;
}
function engage(state: GameState, L: Lookup, v: Vehicle): void {
  const u = state.units.find(x => x.id === v.rider), d = head(v), spec = VEHICLES[v.type];
  delete v.strikeAt;
  if (!u) return;
  if (v.type === 'catapult') {
    const spot = engineSpot(v, u.draw);
    u.draw = 0;
    // 사람보다 건물에 훨씬 아프다. 돌은 도중의 성벽이나 지붕에도 부딪힌다.
    launchLob(state, { x: v.pos.x + d.x * 0.5, z: v.pos.z + d.z * 0.5 }, 3, spot.at, spot.seconds, { civId: v.civId, by: u.id, damage: spec.damage * ENGINE.soft, siege: 1 / ENGINE.soft, kind: 'boulder', splash: spot.radius, stagger: 4 });
    return;
  }
  const b = ramTarget(L, v), tip = { x: v.pos.x + d.x * spec.radius, z: v.pos.z + d.z * spec.radius };
  if (b) hurtBuilding(state, b, spec.damage * (isBarrier(b.type) ? 1 : 0.75), v.civId, u, tip);
  for (let c = 0; c < L.units.length; c++) if (c !== v.civId) for (const foe of L.units[c]) if (dist(foe.pos, tip) < 1.1) hurtUnit(state, foe, { damage: 24, civId: v.civId, by: u, from: v.pos, stagger: 4, push: 6 });
}

// ---------- 모든 탈것 ----------

export function stepVehicles(state: GameState, dt: number): void {
  if (!state.vehicles.length) return;
  const L = lookup(state);
  for (const v of [...state.vehicles]) {
    v.cooldown = Math.max(0, v.cooldown - dt);
    const rider = v.rider === null ? null : state.units.find(u => u.id === v.rider);
    if (v.rider !== null && (!rider || rider.vehicleId !== v.id)) { v.rider = null; delete v.strikeAt; }
    if (v.rider === null && v.speed) { accelerate(v, 0, dt); move(L, v, dt); }
    if (v.strikeAt !== undefined && state.time >= v.strikeAt) engage(state, L, v);
    if (v.type === 'cart') haul(state, L, v);
    // 만든 곳 가까이에 세워 두면 조금씩 낫는다.
    if (v.hp < v.maxHp && state.time - (v.hurtAt ?? -99) > 6 && L.buildings[v.civId].some(b => b.type === VEHICLES[v.type].at && b.progress >= 1 && gap(b, v.pos) < 7)) v.hp = Math.min(v.maxHp, v.hp + v.maxHp * 0.04 * dt);
    if (rider && rider.vehicleId === v.id) { rider.pos.x = v.pos.x; rider.pos.z = v.pos.z; }
  }
}
/** 가까운 우리 편이 캔 것을 싣고, 곳간 앞에 닿으면 모두 맡긴다. */
function haul(state: GameState, L: Lookup, v: Vehicle): void {
  const near = VEHICLES.cart.radius + 2.6;
  for (const u of L.units[v.civId]) {
    if (!u.carry || u.activity === 'down' || dist(u.pos, v.pos) > near || (u.activity === 'gather' && u.carry.amount < 8)) continue;
    const room = VEHICLES.cart.load - loadOf(v), n = Math.min(room, u.carry.amount), kind: ResourceKind = u.carry.kind;
    if (n <= 0.01) continue;
    v.load[kind] = (v.load[kind] ?? 0) + n; u.carry.amount -= n;
    if (u.carry.amount <= 0.01) u.carry = null;
    note(state, { at: v.pos, kind: 'gain', amount: Math.round(n), by: u.id, to: v.id, good: kind });
  }
  const goods = costEntries(v.load as Cost) as [Good, number][];
  if (!goods.length || Math.abs(v.speed) > 3 || !L.stores[v.civId].some(b => gap(b, v.pos) < HERO.near)) return;
  for (const [g, n] of goods) { state.civs[v.civId].stock[g] += n; note(state, { at: v.pos, kind: 'gain', amount: Math.round(n), by: v.rider ?? v.id, to: v.id, good: g }); }
  v.load = {};
}
