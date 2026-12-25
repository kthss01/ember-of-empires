import { startSwing } from './combat';
import { atWar } from './law';
import type { Lookup } from './lookup';
import { face, goTo } from './move';
import { endTurn, isRanged, lead, seek, takeTurn } from './npc';
import { NPC } from './config';
import { mateSeat, sit, vehicleOf } from './ride-crew';
import { readyOf } from './ride-care';
import { baseOf, RIDES, VEHICLES } from './rides';
import type { GameState, Unit, Vehicle } from './types';
import { dist } from './util';
import { dismount, landing } from './vehicle';

// 따라오는 용병이 앞장선 사람의 탈것에 함께 타는 법. 몰지도, 포와 총탑을 맡지도 않는다.

/** 타러 오는 거리, 올라탈 수 있는 빠르기, 병기 곁에 남아 지키는 수. 줄당김 투석기는 당기는 손이 있어야 제값을 해서 하나만 남긴다. */
export const MATES = { from: 20, slow: 3, reach: 1.7, guards: 2, pullers: 1 };

/** 앞장선 사람이 탄 것에 이 용병이 앉을 자리. 없으면 -1 */
function seatFor(state: GameState, L: Lookup, v: Vehicle, u: Unit, leader: Unit): number {
  if (v.civId !== u.civId || !readyOf(state, v) || (v.type === 'chariot' && !isRanged(u))) return -1;
  // 충차와 투석기는 곁을 지킬 이를 남기고 탄다. 화살을 쏘는 이는 밖에서 더 쓸모 있어 나중에 부른다.
  const base = baseOf(v.type);
  if (base === 'ram' || base === 'catapult') {
    const out = L.units[u.civId].filter(x => x.squadId !== null && x.vehicleId === null && x.activity !== 'down' && dist(x.pos, leader.pos) < MATES.from).sort((a, b) => Number(isRanged(b)) - Number(isRanged(a)) || a.id - b.id);
    if (out.indexOf(u) < (v.type === 'puller' ? MATES.pullers : MATES.guards)) return -1;
  }
  return mateSeat(v);
}
/** 함께 타기. 타고 있거나 타러 가는 중이면 true이고, 그 틱의 다른 일은 하지 않는다. */
export function rideAlong(state: GameState, L: Lookup, u: Unit, leader: Unit | null, dt: number): boolean {
  if (u.vehicleId !== null) {
    const v = vehicleOf(state, u);
    if (!v) { u.vehicleId = null; return false; }
    // 앞장선 사람이 내렸거나 다른 명령을 받으면, 느려졌을 때 내린다. 물 위에서는 물가까지 기다린다.
    if (leader?.vehicleId !== v.id && Math.abs(v.speed) < MATES.slow && landing(state, v)) { dismount(state, u); return false; }
    u.pos = { ...v.pos }; u.blocking = false; u.nav = null;
    if (RIDES[v.type].open && isRanged(u)) shootFrom(state, L, u);
    return true;
  }
  const v = leader && vehicleOf(state, leader);
  if (!v || !leader || u.act || u.carry || Math.abs(v.speed) > MATES.slow) return false;
  const d = dist(u.pos, v.pos), close = VEHICLES[v.type].radius + MATES.reach;
  if (d > MATES.from) return false;
  const seat = seatFor(state, L, v, u, leader);
  if (seat < 0) return false;
  if (d > close) { goTo(state, L, u, v.pos, close - 0.3, dt, 1.4); return true; }
  sit(v, u, seat); u.pos = { ...v.pos }; u.push = { x: 0, z: 0 }; u.nav = null; u.target = null;
  return true;
}
/** 앉은 채로 둘레의 적을 쏜다. */
function shootFrom(state: GameState, L: Lookup, u: Unit): void {
  if (u.act) return;
  const war = atWar(state), foe = seek(state, L, u, u.pos, NPC.range.far, x => war || state.civs[x.civId].wild || state.time - x.foughtAt < 3);
  if (!foe) return;
  face(u, foe.pos); u.target = foe.id;
  if (u.cooldown <= 0 && takeTurn(state, L, u, foe) && startSwing(state, u, lead(u, foe))) endTurn(state, u, 0.5);
}
