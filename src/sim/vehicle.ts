import { BODY, BUILDINGS, HERO, WORLD } from './config';
import { hurtBuilding, hurtUnit, note, stagger, startSwing, aimOf } from './combat';
import { costEntries, costText } from './goods';
import { landOf, sample } from './land';
import { mayWreck } from './law';
import { lookup, nearBuildings, type Lookup } from './lookup';
import { careFor, readyOf, seizable, startSeize } from './ride-care';
import { accelerate, head, jostle, loadOf, moveRide, roomFor, steerRide, swivel } from './ride-move';
import { facingOf, HORSE, RIDES, sidePower, TOUGH, VEHICLES, type Harm } from './rides';
import { WEAPONS } from './items';
import { gap, isBarrier } from './shape';
import { crossBuilding, launchLob } from './shots';
import { weaponOf } from './stats';
import { knows, TECHS } from './techs';
import { canAfford } from './territory';
import type { Building, Command, GameState, Unit, Vec2, Vehicle, VehicleType } from './types';
import { clamp, dist, length, nearest, pushEvent } from './util';
import { isBig } from './wonders';

// 탈것을 만들고, 타고, 그것으로 치는 법. 탄 사람은 탈것 위에 얹힌다.
// 수치는 rides.ts, 움직임은 ride-move.ts, 고치기와 짐과 빼앗기는 ride-care.ts

export { HORSE, loadOf, seizable };
export { breathOf } from './ride-move';
/** 충차가 들이받기까지, 투석기가 놓기까지의 초. 투석기는 끝까지 당기는 데 full초, 거리는 near~far */
export const ENGINE = { /** 공방전을 기다리는 자리에서 노리는 건물까지 */ camp: 120, ram: 0.55, reach: 1.1, loose: 0.35, full: 2.2, near: 10, far: 46, splash: 3.4, soft: 0.3 };
/** 충차의 힘: 성벽과 봉화대에는 온 힘, 화톳마루와 큰 건축에는 절반 */
const ramPower = (b: Building): number => (isBarrier(b.type) || b.type === 'outpost' ? 1 : b.type === 'hall' || isBig(b.type) ? 0.5 : 0.75);
const REACH = 2.4;

export const vehicleOf = (state: GameState, u: Unit): Vehicle | null => (u.vehicleId === null ? null : state.vehicles.find(v => v.id === u.vehicleId) ?? null);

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
  const spec = VEHICLES[cmd.vehicle], c = state.civs[u.civId], shop = shopFor(state, u, cmd.vehicle)!, r = BUILDINGS[shop.type].radius + spec.radius + 0.4;
  // 만드는 사람 쪽부터 돌아가며 빈자리를 찾는다.
  const base = Math.atan2(u.pos.x - shop.pos.x, u.pos.z - shop.pos.z), edge = WORLD / 2 - 3;
  for (let i = 0; i < 12; i++) {
    const a = base + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * (Math.PI / 6), at = { x: shop.pos.x + Math.sin(a) * r, z: shop.pos.z + Math.cos(a) * r };
    if (Math.abs(at.x) > edge || Math.abs(at.z) > edge || sample(landOf(state), at) < spec.radius || state.buildings.some(b => gap(b, at) < spec.radius) || !roomFor(state, at, spec.radius)) continue;
    for (const [g, n] of costEntries(spec.cost)) c.stock[g] -= n;
    const v = makeVehicle(state, u.civId, cmd.vehicle, at, a), wait = RIDES[cmd.vehicle].build;
    if (wait) v.readyAt = state.time + wait;
    pushEvent(state, wait ? `${spec.name}을(를) 짜 맞추고 있습니다. 곁에서 일하면 두 배로 빠릅니다` : `${spec.name}을(를) 마련했습니다`, u.civId, at);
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
export const mountNear = (state: GameState, u: Unit): Vehicle | null => nearest(state.vehicles, u.pos, REACH + 1.8, v => v.civId === u.civId && v.rider === null && readyOf(state, v) && dist(v.pos, u.pos) < VEHICLES[v.type].radius + REACH);
function ride(state: GameState, u: Unit): string | null {
  if (u.vehicleId !== null) {
    if (u.act) return '지금은 내릴 수 없습니다';
    if (Math.abs(vehicleOf(state, u)?.speed ?? 0) > 7) return '너무 빨라서 내릴 수 없습니다';
    // 움직이는 채로 뛰어내리면 가던 쪽으로 몇 걸음 밀려난다.
    const v = vehicleOf(state, u), d = v && head(v), k = v ? v.speed * 0.7 : 0;
    dismount(state, u);
    if (d && Math.abs(k) > 1) u.push = { x: d.x * k, z: d.z * k };
    return null;
  }
  if (u.act) return '지금은 탈 수 없습니다';
  const v = mountNear(state, u);
  if (!v) { // 우리 것이 없으면 비어 있는 적의 탈것을 빼앗기 시작한다.
    const foe = seizable(state, u);
    if (!foe) return '가까이에 탈것이 없습니다';
    startSeize(foe, u);
    return null;
  }
  if (u.carry && v.type !== 'cart') return '들고 있는 것을 먼저 맡겨야 합니다';
  delete v.seize; v.rider = u.id; u.vehicleId = v.id; u.pos = { ...v.pos }; u.blocking = false; u.draw = 0; u.push = { x: 0, z: 0 }; u.queued = null;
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
  const free = spots.find(p => Math.abs(p.x) < edge && Math.abs(p.z) < edge && sample(landOf(state), p) >= BODY.radius && state.buildings.every(b => b.type === 'trap' || (gap(b, p) >= BODY.radius && !cuts(b, v.pos, p))));
  u.pos = free ?? { ...v.pos };
}
const cuts = (b: Building, from: Vec2, to: Vec2): boolean => { const t = isBarrier(b.type) ? crossBuilding(b, from, to.x - from.x, to.z - from.z) : null; return !!t && t[1] >= 0 && t[0] <= 1; };

/** 어디에서 무엇으로 맞았는가. 모르면 때린 사람의 무기로 짐작한다. */
export interface Hurt { from?: Vec2; harm?: Harm; shot?: boolean; bullet?: boolean }
const HARMS: Record<ReturnType<typeof weaponOf>, Harm> = { blade: 'cut', spear: 'stab', cleaver: 'chop', maul: 'blunt', bow: 'blunt', gun: 'blunt' };
const harmOf = (by: Unit | null, how: Hurt): Harm | null => how.harm ?? (how.bullet ? 'bullet' : how.shot ? 'arrow' : by ? HARMS[weaponOf(by)] : null);
/** 탈것이 다치는 유일한 길. 맞은 것과 맞은 쪽에 따라 아픈 정도가 다르다. */
export function hurtVehicle(state: GameState, v: Vehicle, damage: number, civId: number, by: Unit | null, how: Hurt = {}): void {
  if (!mayWreck(state, civId, v) || v.hp <= 0 || damage <= 0) return;
  const from = how.from ?? by?.pos, harm = harmOf(by, how);
  damage *= (harm ? TOUGH[RIDES[v.type].stuff][harm] : 1) * (from ? sidePower(v.type, facingOf(v, from)) : 1);
  v.hp -= damage; v.hurtAt = state.time; delete v.seize;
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
  const stunned = u.act?.kind === 'stagger', busy = v.strikeAt !== undefined;
  steerRide(state, L, v, h, stunned || busy, dt);
  if (v.type === 'horse') { trample(state, L, v, u); if (h.attack && !stunned && !WEAPONS[weaponOf(u)].range) startSwing(state, u, aimOf(state, L, u, WEAPONS[weaponOf(u)].reach + 2)); }
  if (v.type === 'ram' && h.attack && !busy && v.cooldown <= 0) { v.strikeAt = state.time + ENGINE.ram; v.cooldown = VEHICLES.ram.cooldown; u.foughtAt = state.time; }
  if (v.type === 'catapult') aimEngine(state, v, u, dt);
  u.facing = u.act?.kind === 'swing' ? Math.atan2(u.act.dir.x, u.act.dir.z) : v.facing;
  u.pos.x = v.pos.x; u.pos.z = v.pos.z; u.blocking = false;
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
    if (braced) { hurtVehicle(state, v, 50 * k, foe.civId, foe); v.speed = 0; v.cooldown = spec.cooldown; stagger(state, rider, 0.9); return; }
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
  if (aimed && (h.aiming || h.attack) && Math.abs(v.speed) < 0.3) swivel(v, Math.atan2(h.aim.x, h.aim.z), VEHICLES.catapult.turn * dt);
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
  if (b) hurtBuilding(state, b, spec.damage * ramPower(b), v.civId, u, tip);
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
    if (v.rider === null && v.speed) { accelerate(state, v, 0, dt); moveRide(state, L, v, dt); delete v.steer; }
    if (v.strikeAt !== undefined && state.time >= v.strikeAt) engage(state, L, v);
    careFor(state, L, v, dt);
  }
  jostle(state, L);
  for (const v of state.vehicles) if (v.rider !== null) { const u = state.units.find(x => x.id === v.rider); if (u) { u.pos.x = v.pos.x; u.pos.z = v.pos.z; } }
}
