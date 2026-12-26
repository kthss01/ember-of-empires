import { BODY, BUILDINGS, HERO, WORLD } from './config';
import { hurtBuilding, hurtUnit, note, stagger, startSwing, aimOf } from './combat';
import { costEntries, costText, scaleCost } from './goods';
import { linkPower } from './links';
import { landOf, nearOpen, sample } from './land';
import { mayWreck, unharmed } from './law';
import { lookup, nearBuildings, type Lookup } from './lookup';
import { gap, isBarrier, isOpen, reachOf, wallsNear } from './shape';
import { careFor, readyOf, seizable, startSeize } from './ride-care';
import { aboard, freeSeat, gunnerOf, mates, sit, swapSeats, towedBy, vacate, vehicleOf } from './ride-crew';
import { shaken, workGun } from './ride-gun';
import { accelerate, dry, floating, head, jostle, loadOf, moveRide, roomFor, settleRide, steerRide, swivel } from './ride-move';
import { baseOf, BOAT, CARE, facingOf, GUNS, HITCH, HORSE, makes, PULL, rideFor, RIDES, sidePower, TOUGH, VEHICLES, type Harm } from './rides';
import { WEAPONS } from './items';
import { crossBuilding, launchLob } from './shots';
import { weaponOf } from './stats';
import { knows, TECHS } from './techs';
import { canAfford } from './territory';
import type { Building, Command, Cost, GameState, Unit, Vec2, Vehicle, VehicleType } from './types';
import { clamp, dist, length, nearest, pushEvent } from './util';
import { isBig } from './wonders';

// 탈것을 만들고, 타고, 그것으로 치는 법. 탄 사람은 탈것 위에 얹힌다.
// 수치는 rides.ts, 움직임은 ride-move.ts, 고치기와 짐과 빼앗기는 ride-care.ts

export { HORSE, loadOf, seizable, vehicleOf };
export { breathOf, snag } from './ride-move';
/** 충차가 들이받기까지, 투석기가 놓기까지의 초. 투석기는 끝까지 당기는 데 full초, 거리는 near~far */
export const ENGINE = { /** 공방전을 기다리는 자리에서 노리는 건물까지 */ camp: 120, ram: 0.55, reach: 1.1, loose: 0.35, full: 2.2, near: 10, far: 46, splash: 3.4, soft: 0.3 };
/** 충차의 힘: 성벽과 봉화대에는 온 힘, 화톳마루와 큰 건축에는 절반 */
const ramPower = (b: Building): number => (isBarrier(b.type) || b.type === 'outpost' ? 1 : b.type === 'hall' || isBig(b.type) ? 0.5 : 0.75);
const REACH = 2.4;

/** 드는 값. 밭 곁의 마구간과 벼림터 곁의 공성터는 싸게 만든다. */
export function rideCost(state: GameState, u: Unit, type: VehicleType): Cost {
  const shop = shopFor(state, u, type), off = shop ? linkPower(state, shop, 'rides') : 0;
  return off ? scaleCost(VEHICLES[type].cost, 1 - off) : VEHICLES[type].cost;
}
/** 이 탈것을 지금 만들 수 없는 이유 */
export function vehicleProblem(state: GameState, u: Unit, type: VehicleType): string | null {
  const spec = VEHICLES[type], c = state.civs[u.civId];
  if (!spec) return '없는 탈것입니다';
  if (!knows(c, spec.tech)) return `'${TECHS[spec.tech].name}' 기술을 먼저 배워야 합니다`;
  if (!makes(state.civs[u.civId].factionId, type)) return '우리 문명은 만들 수 없는 탈것입니다';
  if (!shopFor(state, u, type)) return `${BUILDINGS[spec.at].name} 가까이에서 만들 수 있습니다`;
  if (state.vehicles.filter(v => v.civId === u.civId && v.type === type).length >= spec.limit) return `${spec.name}은(는) ${spec.limit}까지 가질 수 있습니다`;
  const cost = rideCost(state, u, type);
  return canAfford(c.stock, cost) ? null : `재료가 모자랍니다 (${costText(cost)})`;
}
const shopFor = (state: GameState, u: Unit, type: VehicleType) => state.buildings.find(b => b.civId === u.civId && b.type === VEHICLES[type].at && b.progress >= 1 && gap(b, u.pos) < HERO.near);

/** 다시 던지기까지의 초. 줄당김 투석기는 당기는 손이 많을수록 빠르다. */
export const reloadOf = (v: Vehicle): number => VEHICLES[v.type].cooldown - (v.type === 'puller' ? PULL * mates(v) : 0);
/** 자리를 내줄 수 있는 용병. 사람이 타려 하면 비켜 준다. */
const mateOn = (state: GameState, v: Vehicle): Unit | undefined => state.units.find(x => !x.hero && x.vehicleId === v.id);
export function vehicleCommand(state: GameState, u: Unit, cmd: Command): string | null | undefined {
  if (cmd.type === 'ride') return ride(state, u);
  if (cmd.type === 'seat') { const v = vehicleOf(state, u); return !v ? '타고 있을 때 할 수 있습니다' : v.crew?.[0] !== undefined && state.units.some(x => x.id === v.crew![0] && !x.hero) ? '용병은 몰 수 없습니다' : swapSeats(v, u); }
  if (cmd.type === 'hitch') return hitch(state, u);
  if (cmd.type !== 'makeVehicle') return undefined;
  const c = state.civs[u.civId], type = rideFor(c.factionId, cmd.vehicle), problem = vehicleProblem(state, u, type);
  if (problem) return problem;
  const spec = VEHICLES[type], shop = shopFor(state, u, type)!, r = reachOf(shop.type) + spec.radius + 0.4;
  // 만드는 사람 쪽부터 돌아가며 빈자리를 찾는다.
  const base = Math.atan2(u.pos.x - shop.pos.x, u.pos.z - shop.pos.z), edge = WORLD / 2 - 3, cost = rideCost(state, u, type);
  for (let i = 0; i < 12; i++) {
    const a = base + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * (Math.PI / 6), at = { x: shop.pos.x + Math.sin(a) * r, z: shop.pos.z + Math.cos(a) * r };
    if (Math.abs(at.x) > edge || Math.abs(at.z) > edge || sample(landOf(state), at) < spec.radius || !roomFor(state, at, spec.radius)) continue;
    for (const [g, n] of costEntries(cost)) c.stock[g] -= n;
    const v = makeVehicle(state, u.civId, type, at, a), wait = RIDES[type].build;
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
export const mountNear = (state: GameState, u: Unit): Vehicle | null => nearest(state.vehicles, u.pos, REACH + 2.2, v => v.civId === u.civId && (freeSeat(v) >= 0 || !!mateOn(state, v)) && readyOf(state, v) && !towedBy(state, v) && dist(v.pos, u.pos) < VEHICLES[v.type].radius + REACH);
function ride(state: GameState, u: Unit): string | null {
  if (u.vehicleId !== null) {
    if (u.act) return '지금은 내릴 수 없습니다';
    const v = vehicleOf(state, u);
    if (Math.abs(v?.speed ?? 0) > 7) return '너무 빨라서 내릴 수 없습니다';
    if (v && !landing(state, v)) return '물 위에서는 내릴 수 없습니다. 물가로 가세요';
    // 움직이는 채로 뛰어내리면 가던 쪽으로 몇 걸음 밀려난다.
    const d = v && head(v), k = v ? v.speed * 0.7 : 0;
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
  if (u.carry && !VEHICLES[v.type].load) return '들고 있는 것을 먼저 맡겨야 합니다';
  if (freeSeat(v) < 0) dismount(state, mateOn(state, v)!);
  delete v.seize; sit(v, u, freeSeat(v)); u.pos = { ...v.pos }; u.blocking = false; u.draw = 0; u.push = { x: 0, z: 0 }; u.queued = null;
  return null;
}
/** 지금 걸 수 있는 가까운 우리 대포 */
export const hitchNear = (state: GameState, v: Vehicle): Vehicle | null =>
  RIDES[v.type].pull ? nearest(state.vehicles, v.pos, 8, x => x.type === 'cannon' && x.civId === v.civId && x.rider === null && readyOf(state, x) && !towedBy(state, x) && dist(x.pos, v.pos) < VEHICLES[v.type].radius + VEHICLES.cannon.radius + HITCH.reach) : null;
function hitch(state: GameState, u: Unit): string | null {
  const v = vehicleOf(state, u);
  if (!v || v.rider !== u.id || !RIDES[v.type].pull) return '말이나 차를 몰 때 대포를 걸 수 있습니다';
  if (v.tow !== undefined) { unhitch(state, v); return null; }
  if (Math.abs(v.speed) > 2) return '멈추어야 걸 수 있습니다';
  const gun = hitchNear(state, v);
  if (!gun) return '가까이에 걸 대포가 없습니다';
  v.tow = gun.id; gun.speed = 0; delete gun.seize;
  return null;
}
function unhitch(state: GameState, v: Vehicle): void {
  const gun = state.vehicles.find(x => x.id === v.tow);
  delete v.tow;
  if (gun) gun.cooldown = Math.max(gun.cooldown, HITCH.ready);
}
/** 걸린 대포는 고리에 끌려온다. 포신은 가던 쪽의 뒤를 본다. */
function drag(state: GameState, L: Lookup, v: Vehicle): void {
  const gun = state.vehicles.find(x => x.id === v.tow);
  if (!gun || gun.civId !== v.civId || gun.rider !== null) { delete v.tow; return; }
  const d = head(v), back = VEHICLES[v.type].radius * 0.95, long = VEHICLES.cannon.radius * 1.15, hook = { x: v.pos.x - d.x * back, z: v.pos.z - d.z * back }, dx = gun.pos.x - hook.x, dz = gun.pos.z - hook.z, l = length(dx, dz);
  const way = l > 0.05 ? { x: dx / l, z: dz / l } : { x: -d.x, z: -d.z }, to = { x: hook.x + way.x * long, z: hook.z + way.z * long }, gap = dist(to, gun.pos), step = Math.min(1, 0.9 / Math.max(gap, 0.9));
  gun.pos.x += (to.x - gun.pos.x) * step; gun.pos.z += (to.z - gun.pos.z) * step; gun.facing = Math.atan2(way.x, way.z); gun.speed = 0;
  // 벽에 걸려 너무 벌어지면 고리가 벗겨진다.
  settleRide(state, L, gun);
  if (dist(gun.pos, hook) > long + HITCH.reach * 1.4) unhitch(state, v);
}
/** 배에서 내려 설 물가. 땅 위이거나 물가가 가까워야 한다. 사이에 성벽이 있으면 내리지 못한다. */
export function landing(state: GameState, v: Vehicle): Vec2 | null {
  if (!floating(state, v)) return v.pos;
  const p = nearOpen(landOf(state), v.pos, BODY.radius);
  return dist(p, v.pos) <= BOAT.bank && !state.buildings.some(b => cuts(b, v.pos, p)) ? p : null;
}
/** 용병은 몰지 못한다. 모는 사람이 없어지면 함께 탄 사람이 이어받고, 용병뿐이면 모두 내린다. */
function reseat(state: GameState, v: Vehicle): void {
  const driver = state.units.find(x => x.id === v.rider);
  if (!driver || driver.hero) return;
  const i = v.crew?.findIndex(id => state.units.some(x => x.id === id && x.hero)) ?? -1;
  if (i >= 0) { v.rider = v.crew![i]; v.crew![i] = driver.id; return; }
  dismount(state, driver);
}
/** 내리거나 떨어진다. 탈것 옆의 빈 쪽에 선다. */
export function dismount(state: GameState, u: Unit): void {
  const v = vehicleOf(state, u);
  u.vehicleId = null; u.draw = 0;
  if (!v) return;
  if (v.rider === u.id) delete v.strikeAt;
  vacate(v, u.id);
  const r = VEHICLES[v.type].radius + BODY.radius + 0.15, edge = WORLD / 2 - 1.5;
  const spots = [1, -1, 2, 0].map(k => ({ x: v.pos.x + Math.sin(v.facing + (k * Math.PI) / 2) * r, z: v.pos.z + Math.cos(v.facing + (k * Math.PI) / 2) * r }));
  // 성벽 너머로 내려 벽을 넘는 일이 없게 가는 길도 본다.
  const free = spots.find(p => Math.abs(p.x) < edge && Math.abs(p.z) < edge && sample(landOf(state), p) >= BODY.radius && state.buildings.every(b => isOpen(b.type) || (gap(b, p) >= BODY.radius && !cuts(b, v.pos, p))) && !wallsNear(state.hamlet?.pos, p, BODY.radius).length);
  u.pos = free ? { ...free } : floating(state, v) ? { ...nearOpen(landOf(state), v.pos, BODY.radius) } : { ...v.pos };
  reseat(state, v);
}
const cuts = (b: Building, from: Vec2, to: Vec2): boolean => { const t = isBarrier(b.type) ? crossBuilding(b, from, to.x - from.x, to.z - from.z) : null; return !!t && t[1] >= 0 && t[0] <= 1; };

/** 어디에서 무엇으로 맞았는가. 모르면 때린 사람의 무기로 짐작한다. */
export interface Hurt { from?: Vec2; harm?: Harm; shot?: boolean; bullet?: boolean }
const HARMS: Record<ReturnType<typeof weaponOf>, Harm> = { blade: 'cut', spear: 'stab', cleaver: 'chop', maul: 'blunt', bow: 'blunt', gun: 'blunt' };
const harmOf = (by: Unit | null, how: Hurt): Harm | null => how.harm ?? (how.bullet ? 'bullet' : how.shot ? 'arrow' : by ? HARMS[weaponOf(by)] : null);
/** 탈것이 다치는 유일한 길. 맞은 것과 맞은 쪽에 따라 아픈 정도가 다르다. */
export function hurtVehicle(state: GameState, v: Vehicle, damage: number, civId: number, by: Unit | null, how: Hurt = {}): void {
  if (!mayWreck(state, civId, v) || v.hp <= 0 || damage <= 0 || aboard(v).some(id => unharmed(state, id))) return;
  const from = how.from ?? by?.pos, harm = harmOf(by, how);
  damage *= (harm ? TOUGH[RIDES[v.type].stuff][harm] : 1) * (from ? sidePower(v.type, facingOf(v, from)) : 1);
  // 곁을 지키는 우리 편이 맞붙은 공격을 몸으로 막아 준다. 부수려면 지키는 사람부터 떼어 내야 한다.
  if (by && !how.shot && !how.bullet && harm !== 'blast' && harm !== 'fire' && baseOf(v.type) !== 'horse') damage *= 1 - CARE.escort * Math.min(2, state.units.reduce((n, x) => n + (x.civId === v.civId && x.vehicleId === null && x.activity !== 'down' && dist(x.pos, v.pos) < CARE.beside ? 1 : 0), 0));
  v.hp -= damage; v.hurtAt = state.time; delete v.seize;
  if (by) { by.foughtAt = state.time; v.hurtBy = by.id; }
  note(state, { at: v.pos, kind: 'building', amount: Math.round(damage), by: by?.id ?? 0, to: v.id });
  if (v.hp > 0) return;
  for (const id of aboard(v)) { const u = state.units.find(x => x.id === id); if (u && u.activity !== 'down') { dismount(state, u); shaken(state, u); } }
  state.vehicles = state.vehicles.filter(x => x !== v);
  // 부서진 짐수레의 짐은 절반을 부순 쪽이 챙긴다.
  const thief = state.civs[civId];
  if (!thief.wild) for (const [g, n] of costEntries(v.load)) { thief.stock[g] += n / 2; note(state, { at: v.pos, kind: 'gain', amount: Math.round(n / 2), by: by?.id ?? 0, to: by?.id ?? 0, good: g }); }
  pushEvent(state, `${VEHICLES[v.type].name}이(가) ${baseOf(v.type) === 'horse' ? '쓰러졌습니다' : '부서졌습니다'}`, v.civId, v.pos);
}

// ---------- 몰기 ----------

/** 탄 사람의 입력으로 몬다. step.ts가 걷기 대신 부른다. */
export function drive(state: GameState, L: Lookup, u: Unit, dt: number): void {
  const v = vehicleOf(state, u), h = u.hero!;
  if (!v) { u.vehicleId = null; return; }
  if (GUNS[v.type] && gunnerOf(v) === u.id) workGun(state, L, v, u, dt);
  u.blocking = false;
  if (v.rider !== u.id) { u.pos.x = v.pos.x; u.pos.z = v.pos.z; u.facing = GUNS[v.type]?.turret ? v.turret ?? v.facing : length(h.aim.x, h.aim.z) > 0.01 ? Math.atan2(h.aim.x, h.aim.z) : v.facing; return; }
  const stunned = u.act?.kind === 'stagger', busy = v.strikeAt !== undefined;
  // 전차를 혼자 몰며 활을 당기는 동안에는 속보까지만 낸다.
  const drawing = v.type === 'chariot' && (u.draw > 0 || (u.act?.kind === 'swing' && !!WEAPONS[weaponOf(u)].range));
  steerRide(state, L, v, drawing ? { ...h, sprint: false } : h, stunned || busy, dt);
  if (RIDES[v.type].crush) runOver(state, L, v, u);
  if (baseOf(v.type) === 'horse') { trample(state, L, v, u); if (h.attack && !stunned && !WEAPONS[weaponOf(u)].range) startSwing(state, u, aimOf(state, L, u, WEAPONS[weaponOf(u)].reach + 2)); }
  if (baseOf(v.type) === 'ram' && h.attack && !busy && v.cooldown <= 0) { v.strikeAt = state.time + ENGINE.ram; v.cooldown = VEHICLES[v.type].cooldown; u.foughtAt = state.time; }
  if (baseOf(v.type) === 'catapult') aimEngine(state, v, u, dt);
  u.facing = u.act?.kind === 'swing' ? Math.atan2(u.act.dir.x, u.act.dir.z) : v.facing;
  u.pos.x = v.pos.x; u.pos.z = v.pos.z;
}
/** 차와 탱크 앞에 선 사람은 치이고 밀려난다. 말과 달리 막아서도 멈추지 않는다. */
function runOver(state: GameState, L: Lookup, v: Vehicle, driver: Unit): void {
  const [from, most] = RIDES[v.type].crush!, s = Math.abs(v.speed);
  if (s < from || state.time < (v.bumpAt ?? 0)) return;
  const spec = VEHICLES[v.type], d = head(v), way = v.speed < 0 ? -1 : 1, k = s / spec.speed;
  let hits = 0;
  for (let c = 0; c < L.units.length; c++) if (c !== v.civId) for (const foe of L.units[c]) {
    const dx = foe.pos.x - v.pos.x, dz = foe.pos.z - v.pos.z;
    if (foe.activity === 'down' || foe.vehicleId !== null || length(dx, dz) > spec.radius + BODY.radius + 0.2 || (dx * d.x + dz * d.z) * way < 0.3) continue;
    const got = hurtUnit(state, foe, { damage: most * k, civId: v.civId, by: driver, from: { x: v.pos.x, z: v.pos.z }, stagger: 3, push: 7, breaks: 3 });
    if (got !== 'none' && got !== 'dodge') hits++;
  }
  if (hits) { v.bumpAt = state.time + 0.6; if (RIDES[v.type].body !== 'track') v.speed *= 0.8; }
}
/** 달리는 말이 앞의 적을 들이받는다. 창을 들고 막아선 적에게는 말이 다친다. */
function trample(state: GameState, L: Lookup, v: Vehicle, rider: Unit): void {
  if (v.speed < HORSE.trample || v.cooldown > 0) return;
  const spec = VEHICLES[v.type], d = head(v), k = v.speed / spec.speed;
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
  const d = head(v), nose = VEHICLES[v.type].radius, tip = { x: v.pos.x + d.x * nose, z: v.pos.z + d.z * nose };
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
  if (aimed && (h.aiming || h.attack) && Math.abs(v.speed) < 0.3) swivel(v, Math.atan2(h.aim.x, h.aim.z), VEHICLES[v.type].turn * dt);
  if (h.attack && v.cooldown <= 0 && u.act?.kind !== 'stagger') { u.draw = Math.min(1, u.draw + dt / ENGINE.full); u.foughtAt = state.time; }
  else if (u.draw > 0.02) { v.strikeAt = state.time + ENGINE.loose; v.cooldown = reloadOf(v); }
  else u.draw = 0;
}
function engage(state: GameState, L: Lookup, v: Vehicle): void {
  const u = state.units.find(x => x.id === v.rider), d = head(v), spec = VEHICLES[v.type];
  delete v.strikeAt;
  if (!u) return;
  if (baseOf(v.type) === 'catapult') {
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

/** mine은 멀티의 화면이 내 몸만 먼저 움직일 때 내가 탄 탈것이다. 함께 탄 사람은 그 판에 없으므로 자리를 비우지 않는다. */
export function stepVehicles(state: GameState, dt: number, mine: number | null = null): void {
  if (!state.vehicles.length) return;
  const L = lookup(state);
  for (const v of [...state.vehicles]) {
    v.cooldown = Math.max(0, v.cooldown - dt);
    if (v.id !== mine) for (const id of aboard(v)) if (!state.units.some(u => u.id === id && u.vehicleId === v.id)) { if (v.rider === id) delete v.strikeAt; vacate(v, id); }
    if (v.crew || v.rider !== null) reseat(state, v);
    // 물 위에 빈 배가 남으면 천천히 물가로 밀려온다.
    if (v.rider === null && floating(state, v) && !landing(state, v)) { const p = nearOpen(landOf(state), v.pos, BODY.radius), d = dist(p, v.pos) || 1; v.pos.x += ((p.x - v.pos.x) / d) * BOAT.drift * dt; v.pos.z += ((p.z - v.pos.z) / d) * BOAT.drift * dt; }
    const burn = RIDES[v.type].burn;
    if (burn && v.rider !== null && Math.abs(v.speed) > 0.5 && !dry(state, v)) { const stock = state.civs[v.civId].stock; stock[burn[0]] = Math.max(0, stock[burn[0]] - (burn[1] / 60) * dt); }
    if (RIDES[v.type].body === 'track' && Math.abs(v.speed) > 1.5) fellTrees(state, v);
    if (v.stuckUntil !== undefined && state.time > v.stuckUntil + 10) delete v.stuckUntil;
    if (v.rider === null && v.heat) { v.heat = Math.max(0, v.heat - dt / 5); if (!v.heat) delete v.heat; }
    if (v.rider === null && v.speed) { accelerate(state, v, 0, dt); moveRide(state, L, v, dt); delete v.steer; }
    if (v.strikeAt !== undefined && state.time >= v.strikeAt) engage(state, L, v);
    careFor(state, L, v, dt);
  }
  jostle(state, L);
  for (const v of state.vehicles) if (v.tow !== undefined) drag(state, L, v);
  for (const v of state.vehicles) for (const id of aboard(v)) { const u = state.units.find(x => x.id === id); if (u) { u.pos.x = v.pos.x; u.pos.z = v.pos.z; } }
}
/** 궤도가 지나간 나무는 넘어진다. 그루터기는 캐어 없앤 나무처럼 때가 되면 다시 자란다. */
function fellTrees(state: GameState, v: Vehicle): void {
  const r = RIDES[v.type].girth + 0.4;
  for (const n of state.nodes) if (n.kind === 'wood' && n.amount > 0 && Math.abs(n.pos.x - v.pos.x) < r && Math.abs(n.pos.z - v.pos.z) < r && dist(n.pos, v.pos) < r) { n.amount = 0; v.speed *= 0.75; }
}
