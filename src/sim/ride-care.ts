import { BUILDINGS, HERO } from './config';
import { note } from './combat';
import { costEntries } from './goods';
import { mayWreck } from './law';
import { nearBuildings, type Lookup } from './lookup';
import { face } from './move';
import { loadOf } from './ride-move';
import { CARE, RIDES, VEHICLES } from './rides';
import { gap } from './shape';
import { jobShare } from './cards';
import type { Building, Cost, GameState, Good, ResourceKind, Unit, Vehicle } from './types';
import { dist, nearest, pushEvent } from './util';

// 세워 둔 탈것에 하는 일: 짜 맞추기, 고치기, 빼앗기, 짐 싣고 내리기

export const readyOf = (state: GameState, v: Vehicle): boolean => v.readyAt === undefined || state.time >= v.readyAt;
const beside = (u: Unit, v: Vehicle): boolean => u.activity !== 'down' && u.vehicleId === null && u.inside === undefined && dist(u.pos, v.pos) < VEHICLES[v.type].radius + CARE.reach;

/** 곁에서 손볼 수 있는 우리 탈것: 짜 맞추는 중이거나 다친 것. 말은 쉬어야 낫는다. */
export const mendable = (state: GameState, u: Unit): Vehicle | null =>
  nearest(state.vehicles, u.pos, 4, v => v.civId === u.civId && v.rider === null && beside(u, v) && !mendProblem(state, v));
/** 지금 손볼 수 없는 이유 */
export function mendProblem(state: GameState, v: Vehicle): string | null {
  if (!readyOf(state, v)) return null;
  if (RIDES[v.type].body === 'beast') return '말은 쉬게 두면 낫습니다';
  if (v.hp >= v.maxHp) return '다친 곳이 없습니다';
  if (state.time - (v.hurtAt ?? -99) < CARE.calm) return '맞은 지 얼마 되지 않아 고칠 수 없습니다';
  return state.civs[v.civId].stock[patchOf(v)] > 0 ? null : patchOf(v) === 'steel' ? '강철이 있어야 고칩니다' : '나무가 있어야 고칩니다';
}
/** 들에서 고칠 때 드는 것 */
export const patchOf = (v: Vehicle): 'wood' | 'steel' => (RIDES[v.type].stuff === 'timber' ? 'wood' : 'steel');
/** 빈 적의 탈것 가운데 지금 빼앗을 수 있는 것. 법은 부술 때와 같다. */
export const seizable = (state: GameState, u: Unit): Vehicle | null =>
  nearest(state.vehicles, u.pos, 4, v => v.civId !== u.civId && v.rider === null && readyOf(state, v) && beside(u, v) && mayWreck(state, u.civId, v));
export function startSeize(v: Vehicle, u: Unit): void { if (v.seize?.by !== u.id) v.seize = { civId: u.civId, by: u.id, done: 0 }; }

/** 탄 사람이 있든 없든 1틱마다 하는 일 */
export function careFor(state: GameState, L: Lookup, v: Vehicle, dt: number): void {
  const ready = readyOf(state, v);
  if (ready && v.readyAt !== undefined) { delete v.readyAt; pushEvent(state, `${VEHICLES[v.type].name}을(를) 다 짜 맞췄습니다`, v.civId, v.pos); }
  if (v.seize) seize(state, v, dt);
  if (VEHICLES[v.type].load) haul(state, L, v, dt);
  if (ready && v.hp >= v.maxHp) return;
  const calm = state.time - (v.hurtAt ?? -99) > CARE.calm, yard = calm && ready && L.buildings[v.civId].some(b => b.type === VEHICLES[v.type].at && b.progress >= 1 && gap(b, v.pos) < 7);
  if (yard) v.hp = Math.min(v.maxHp, v.hp + v.maxHp * CARE.yard * dt);
  else if (calm && RIDES[v.type].body === 'beast' && v.rider === null) v.hp = Math.min(v.maxHp, v.hp + v.maxHp * CARE.rest * dt);
  if (v.rider !== null) return;
  // 다른 할 일이 없는 손만 돕는다. 짓기와 캐기가 먼저다(work.ts).
  for (const u of L.heroes) if (u.civId === v.civId && u.hero!.work && !u.act && u.activity === 'idle' && beside(u, v) && !mendProblem(state, v)) {
    face(u, v.pos); u.activity = 'build'; u.workedAt = state.time;
    if (!ready) { v.readyAt = v.readyAt! - dt; continue; } // 둘이 하면 두 배로 빠르다.
    const stock = state.civs[v.civId].stock, patch = patchOf(v), each = patch === 'steel' ? CARE.perSteel : CARE.perWood, more = Math.min(v.maxHp - v.hp, v.maxHp * CARE.field * (1 + 0.5 * jobShare(u, 'builder')) * dt, stock[patch] * each);
    v.hp += more; stock[patch] = Math.max(0, stock[patch] - more / each);
  }
}
/** 곁을 지키고 서서 3초. 맞거나 자리를 뜨거나 누가 타면 처음부터다. */
function seize(state: GameState, v: Vehicle, dt: number): void {
  const s = v.seize!, u = state.units.find(x => x.id === s.by);
  if (!u || v.rider !== null || !beside(u, v) || u.act || state.time - u.hurtAt < 0.3 || !mayWreck(state, s.civId, v)) { delete v.seize; return; }
  s.done += dt; u.foughtAt = state.time; face(u, v.pos);
  if (s.done < CARE.seize) return;
  const was = v.civId;
  delete v.seize; v.civId = s.civId;
  pushEvent(state, `${VEHICLES[v.type].name}을(를) 빼앗겼습니다`, was, v.pos, 'attacked');
  pushEvent(state, `${VEHICLES[v.type].name}을(를) 빼앗았습니다`, s.civId, v.pos);
}

/** 짐을 내릴 수 있는 짓는 곳과 거기에 모자란 양 */
function siteFor(L: Lookup, v: Vehicle): { b: Building; short: [ResourceKind, number][] } | null {
  for (const b of nearBuildings(L, v.pos)) {
    if (b.civId !== v.civId || b.progress >= 1 || gap(b, v.pos) > HERO.near) continue;
    const short = costEntries(BUILDINGS[b.type].cost).map(([g, n]): [ResourceKind, number] => [g as ResourceKind, Math.min(v.load[g] ?? 0, n - (b.delivered[g] ?? 0))]).filter(([, n]) => n > 1e-6);
    if (short.length) return { b, short };
  }
  return null;
}
/** 가까운 우리 편이 캔 것을 싣고, 멈추면 짓는 곳이나 곳간에 차례로 내린다. */
function haul(state: GameState, L: Lookup, v: Vehicle, dt: number): void {
  const near = VEHICLES[v.type].radius + 2.6, gain = (n: number, to: number, by: number, good: Good) => { if (n >= 0.5) note(state, { at: v.pos, kind: 'gain', amount: Math.round(n), by, to, good }); };
  if (readyOf(state, v)) for (const u of L.units[v.civId]) {
    if (!u.carry || u.activity === 'down' || dist(u.pos, v.pos) > near || (u.activity === 'gather' && u.carry.amount < 8)) continue;
    const n = Math.min(VEHICLES[v.type].load - loadOf(v), u.carry.amount), kind = u.carry.kind;
    if (n <= 0.01) continue;
    v.load[kind] = (v.load[kind] ?? 0) + n; u.carry.amount -= n;
    if (u.carry.amount <= 0.01) u.carry = null;
    gain(n, v.id, u.id, kind);
  }
  if (Math.abs(v.speed) > 1.5 || !loadOf(v)) return;
  const site = siteFor(L, v), stock = !site && L.stores[v.civId].some(b => gap(b, v.pos) < HERO.near) ? state.civs[v.civId].stock : null;
  if (!site && !stock) return;
  let room = (site ? CARE.site : CARE.unload) * dt;
  for (const [g, most] of site ? site.short : costEntries(v.load as Cost)) {
    const n = Math.min(room, most, v.load[g] ?? 0);
    if (n <= 0) continue;
    if (site) site.b.delivered[g] = (site.b.delivered[g] ?? 0) + n; else stock![g] += n;
    // 내린 양은 1초에 두 번쯤 한꺼번에 알린다.
    const left = (v.load[g] ?? 0) - n, step = (site ? CARE.site : CARE.unload) / 2;
    if (Math.floor((left + n) / step) !== Math.floor(left / step) || left <= 1e-6) gain(Math.min(step, left <= 1e-6 ? (left + n) % step || n : step), v.id, v.rider ?? v.id, g);
    room -= n;
    if (left <= 1e-6) delete v.load[g]; else v.load[g] = left;
    if (room <= 1e-9) return;
  }
}
