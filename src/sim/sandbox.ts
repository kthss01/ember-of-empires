import { refit } from './era';
import { DAY, ERA_IDS, FACTIONS } from './config';
import { dayPart } from './clock';
import { landOf, sample, siteProblem } from './land';
import { roomFor } from './ride-move';
import { aboard, sit } from './ride-crew';
import { RIDES, VEHICLES } from './rides';
import { revealSeam } from './seams';
import { around, buildAct, clearPath, razeAll, stepSites } from './sandbox-build';
import { spawn, stepPosts, summon, sweep } from './sandbox-folk';
import { bodyAct, dress, SUPPLY } from './sandbox-gear';
import { reachOf } from './shape';
import { recomputeTerritory } from './territory';
import { TECH_IDS, TECHS } from './techs';
import type { BuildingType, Civ, Era, FactionId, GameState, Sandbox, TestAct, Unit, Vec2, Vehicle, VehicleType } from './types';
import { dist } from './util';
import { dismount, makeVehicle, vehicleOf } from './vehicle';
import { makeBuilding } from './world';

// 시험 모드. 시대와 탈것을 마음대로 바꾸며 진짜 규칙을 그대로 만져 보는 판이다.
// 시험 명령(type: 'test')은 mode가 'sandbox'인 판에서만 통한다. 그 밖의 판과 멀티 서버에서는 모두 거절한다.

/** 늘 같은 땅에서 시험한다. */
export const SANDBOX_SEED = 7;
/** 저절로 채우는 자재의 양, 한 문명이 둘 수 있는 탈것의 수, 끝나지 않는 공방전의 끝 */
export const TEST = { stock: 5000, rides: 14, forever: 1e9 };
export const RIDE_IDS = Object.keys(RIDES) as VehicleType[];

const isEra = (e: unknown): e is Era => ERA_IDS.includes(e as Era);

// ---------- 판 꾸미기 ----------

/** 판을 만든 직후 한 번만 부른다. 터전 앞을 비우고, 탈것을 한 줄로 세우고, 그 너머에 부술 것을 둔다. */
export function setUpSandbox(state: GameState): void {
  const me = state.units.find(u => u.hero && !u.bot)!, home = state.buildings.find(b => b.civId === me.civId && b.type === 'hall')!.pos;
  const yard = { x: home.x, z: home.z - 24 }, foe = state.civs.find(c => !c.wild && c.id !== me.civId)!.id;
  state.camps = []; state.relics = []; state.regrowth = [];
  state.units = [me];
  state.nodes = state.nodes.filter(n => dist(n.pos, home) > 20 && (Math.abs(n.pos.x - yard.x) > 42 || n.pos.z > home.z || n.pos.z < home.z - 62));
  state.siege = { phase: 'active', until: TEST.forever, round: 1 };
  state.sandbox = { by: me.id, speed: 1, safe: true, endless: true };
  me.pos = { x: home.x, z: home.z - 15 }; me.facing = Math.PI; me.fed = me.warmth = 100;
  fill(state.civs[me.civId]);
  // 과녁: 성벽 한 줄과 그 뒤의 건물 셋
  const far = home.z - 50;
  for (let i = -3; i <= 3; i++) if (i !== 2) put(state, foe, i === 0 ? 'gate' : 'wall', { x: home.x + i * 4, z: far });
  (['house', 'storehouse', 'barracks'] as BuildingType[]).forEach((t, i) => put(state, foe, t, { x: home.x + (i - 1) * 15, z: far - 14 }));
  // 탈것은 길 양쪽에 세워 가운데를 비워 둔다. 타자마자 성문까지 곧장 달릴 수 있다.
  // 성벽 앞에 맞혀 볼 허수아비 셋을 가까운 데서 먼 데로 세운다.
  for (let i = 0; i < 3; i++) summon(state, foe, 'dummy', { x: home.x + 4.5 + i * 1.5, z: home.z - 29 - i * 7 }, 0, i).facing = 0;
  const half = Math.ceil(RIDE_IDS.length / 2);
  RIDE_IDS.forEach((type, i) => { const at = rideSpot(state, { x: home.x + (i < half ? i - half : i - half + 1) * 7, z: home.z - 24 }, type); if (at) makeVehicle(state, me.civId, type, at, Math.PI); });
  state.events = [];
  recomputeTerritory(state);
}
/** 바라는 자리에서 가장 가까운 지을 만한 곳에 세운다. 성벽은 줄이 맞아야 하므로 못 놓으면 그냥 뺀다. */
function put(state: GameState, civId: number, type: BuildingType, near: Vec2): void {
  const land = landOf(state), line = type === 'wall' || type === 'gate', r = line ? 0.4 : reachOf(type);
  const at = around(near, line ? 0 : 14, 2, p => !siteProblem(land, p, r) && state.buildings.every(b => dist(b.pos, p) >= (line ? 1 : r + reachOf(b.type) + 1)));
  if (at) makeBuilding(state, civId, type, at, true, 0);
}
/** from을 주면 그곳에서 건물에 막히지 않고 갈 수 있는 자리만 고른다. 성벽 앞에서 꺼낸 것이 성벽 너머에 놓이지 않는다. */
function rideSpot(state: GameState, near: Vec2, type: VehicleType, from?: Vec2): Vec2 | null {
  const r = VEHICLES[type].radius, land = landOf(state);
  return around(near, 16, 1.5, p => sample(land, p) >= r + 0.3 && roomFor(state, p, r + 0.2) && state.units.every(u => u.vehicleId !== null || dist(u.pos, p) > r + 0.6) && (!from || clearPath(state, from, p)));
}

// ---------- 명령 ----------

export function testCommand(state: GameState, unitId: number, t: TestAct): string | null {
  const box = state.sandbox;
  if (state.mode !== 'sandbox' || !box) return '시험 모드에서만 할 수 있습니다';
  const u = state.units.find(x => x.id === unitId);
  if (!u?.hero || u.id !== box.by) return '조종할 수 없는 대상입니다';
  const mine = state.civs[u.civId], foe = state.civs.find(c => !c.wild && c.id !== mine.id)!;
  switch (t.act) {
    case 'era': {
      const c = t.foe ? foe : mine;
      if (!isEra(t.era)) return '없는 시대입니다';
      if (c.era === t.era) return null;
      turnEra(state, c, t.era);
      if (c === mine) dress(state, u, t.era);
      return null;
    }
    case 'civ': return turnCiv(state, mine, t.faction);
    case 'techs': mine.techs = t.all ? [...TECH_IDS] : []; return null;
    case 'fill': fill(mine); return null;
    case 'ride': return u.activity === 'down' ? '쓰러져 있습니다' : giveRide(state, u, t.vehicle, t.sit);
    case 'mendRides': for (const v of state.vehicles) { v.hp = v.maxHp; v.cooldown = 0; delete v.stuckUntil; delete v.heat; } return null;
    case 'clearRides': state.vehicles = state.vehicles.filter(v => aboard(v).length); for (const v of state.vehicles) delete v.tow; return null;
    case 'set': return change(state, box, t);
    case 'sky': {
      if (!(t.part >= 0 && t.part < 1)) return '없는 때입니다';
      // 시간은 뒤로 돌리지 않는다. 다음에 그때가 되는 데까지 나아간다.
      state.time += ((t.part - dayPart(state.time) + 1) % 1) * DAY.length;
      return null;
    }
    case 'job': case 'heroLevel': case 'cards': case 'gear': case 'supply': case 'emptyBag': return u.activity === 'down' ? '쓰러져 있습니다' : bodyAct(state, u, t);
    case 'build': case 'level': case 'mend': case 'raze': return buildAct(state, mine.id, foe.id, t);
    case 'razeAll': razeAll(state, t.foe ? foe.id : mine.id); return null;
    case 'spawn': return spawn(state, u, foe.id, t);
    case 'sweep': sweep(state, t.who); return null;
  }
  return '없는 시험입니다';
}
function change(state: GameState, box: Sandbox, t: Extract<TestAct, { act: 'set' }>): string | null {
  if (t.speed !== undefined) { if (!Number.isFinite(t.speed) || t.speed < 0 || t.speed > 10) return '없는 빠르기입니다'; box.speed = t.speed; }
  if (t.safe !== undefined) box.safe = !!t.safe;
  if (t.endless !== undefined) box.endless = !!t.endless;
  if (t.war !== undefined) state.siege = t.war ? { phase: 'active', until: TEST.forever, round: 1 } : { phase: 'peace', until: TEST.forever, round: 1 };
  return null;
}

/** 시대를 바꾸고, 그 시대까지의 기술을 갖춘다. 앞 시대로 돌아가면 뒤 시대의 기술은 잊는다. */
function turnEra(state: GameState, c: Civ, era: Era): void {
  c.era = era; c.eraAt = state.time; c.research = 0;
  c.techs = TECH_IDS.filter(id => TECHS[id].era <= era);
  refit(state, c.id);
  if (era >= 3) revealSeam(state, 'coal');
  if (era >= 4) revealSeam(state, 'oil');
}
/** 문명을 바꾼다. 상대가 그 문명이면 서로 맞바꾼다. */
function turnCiv(state: GameState, c: Civ, faction: FactionId): string | null {
  if (!Object.prototype.hasOwnProperty.call(FACTIONS, faction)) return '없는 문명입니다';
  const twin = state.civs.find(x => !x.wild && x !== c && x.factionId === faction);
  if (twin) twin.factionId = c.factionId;
  c.factionId = faction;
  for (const x of twin ? [c, twin] : [c]) refit(state, x.id);
  return null;
}
/** 자재와 지식을 넉넉히 채운다. */
function fill(c: Civ): void {
  for (const g of Object.keys(c.stock) as (keyof typeof c.stock)[]) c.stock[g] = Math.max(c.stock[g], TEST.stock);
  c.knowledge = Math.max(c.knowledge, TEST.stock);
}
/** 탈것을 앞에 꺼낸다. 너무 많으면 비어 있는 가장 오래된 것을 치운다. */
function giveRide(state: GameState, u: Unit, type: VehicleType, on: boolean): string | null {
  if (!Object.prototype.hasOwnProperty.call(RIDES, type)) return '없는 탈것입니다';
  if (on && u.vehicleId !== null) dismount(state, u);
  const own = state.vehicles.filter(v => v.civId === u.civId);
  if (own.length >= TEST.rides) { const old = own.find(v => !aboard(v).length); if (old) state.vehicles = state.vehicles.filter(v => v !== old); }
  const f = u.facing, at = rideSpot(state, { x: u.pos.x + Math.sin(f) * 5, z: u.pos.z + Math.cos(f) * 5 }, type, u.pos);
  if (!at) return '둘레에 빈자리가 없습니다. 트인 곳으로 가세요';
  const v: Vehicle = makeVehicle(state, u.civId, type, at, f);
  if (!on) return null;
  u.act = null; u.queued = null; u.blocking = false; u.draw = 0; u.push = { x: 0, z: 0 };
  sit(v, u, 0); u.pos = { ...v.pos };
  return null;
}

// ---------- 시간 ----------

/** 한 틱. passed는 1초가 지난 틱 */
export function stepSandbox(state: GameState, dt: number, passed: boolean): void {
  const box = state.sandbox, u = box && state.units.find(x => x.id === box.by);
  if (!box || !u) return;
  stepSites(state, dt);
  if (!passed) return;
  stepPosts(state);
  if (box.endless) { for (const c of state.civs) if (!c.wild) fill(c); u.ammo = SUPPLY.ammo; if (u.bombs !== undefined) u.bombs = SUPPLY.bombs; }
  if (box.safe && u.activity !== 'down') {
    u.hp = u.maxHp; u.fed = u.warmth = 100;
    const v = vehicleOf(state, u);
    if (v) v.hp = v.maxHp;
  }
}
