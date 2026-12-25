import { atWar, mayHurt } from './law';
import { BODY, MERC, NPC } from './config';
import { startSwing } from './combat';
import { folkMove } from './folk';
import { isBeast, npcOf, WEAPONS } from './items';
import type { Lookup } from './lookup';
import { mercMove } from './merc';
import { blocker, face, goTo, goToBuilding, sidle } from './move';
import { escorted, seated, vehicleOf } from './ride-crew';
import { RIDES } from './rides';
import { gap, isBarrier } from './shape';
import type { Building, GameState, Mind, Unit, UnitKind, Vec2 } from './types';
import { dist, length, random } from './util';
import { HORSE } from './vehicle';
import { wildMove } from './wild';
import { makeUnit } from './world';

// 용병과 야만인이 함께 쓰는 몸놀림: 상대 고르기, 차례 기다리기, 거리 두기, 예고한 자리 피하기, 벽 뚫기.
// 언제 싸우고 언제 물러나는지는 wild.ts와 merc.ts가 정한다.

const newMind = (u: Unit): Mind => ({ mode: 'rest', until: 0, home: { ...u.pos }, turnUntil: 0, turnAt: 0, heavyAt: 0, side: u.id % 2 ? 1 : -1, spot: null, slams: [] });
export const mindOf = (u: Unit): Mind => (u.mind ??= newMind(u));
export const specOf = npcOf;
export const isRanged = (u: Unit): boolean => u.kind !== 'hero' && WEAPONS[specOf(u).weapon].range !== undefined;

/** 생각과 세기를 갖춘 NPC 하나. 세기는 체력과 피해에 곱해진다. */
export function makeNpc(state: GameState, civId: number, kind: UnitKind, pos: Vec2, power = 1): Unit {
  const u = makeUnit(state, civId, kind, pos);
  u.power = power; u.mind = newMind(u); u.hp = u.maxHp = Math.round(u.maxHp * power);
  u.facing = random(state) * Math.PI * 2;
  return u;
}

const ids = new WeakMap<Lookup, Map<number, Unit>>();
/** 쓰러지지 않은 유닛을 번호로 찾는다. */
export function unitById(L: Lookup, id: number | null | undefined): Unit | null {
  if (id === null || id === undefined) return null;
  let map = ids.get(L);
  if (!map) { map = new Map(); for (const list of L.units) for (const u of list) map.set(u.id, u); ids.set(L, map); }
  const u = map.get(id);
  return u && u.activity !== 'down' ? u : null;
}
/** 지금 사람을 노리는 짐승인가. 가만히 있는 짐승은 먼저 건드리지 않는다. */
export const hostile = (u: Unit): boolean => !isBeast(u.kind) || (u.kind !== 'deer' && !!u.mind && (u.mind.mode === 'fight' || u.mind.mode === 'charge' || u.mind.mode === 'alert'));

/** 싸울 상대. 가까운 쪽을 고르되, 이미 여럿이 붙은 상대는 조금 미루고 노리던 상대는 쉽게 바꾸지 않는다. near가 있으면 그 자리에 붙은 적부터 고른다. */
export function seek(state: GameState, L: Lookup, u: Unit, from: Vec2, range: number, ok?: (foe: Unit) => boolean, near?: Vec2): Unit | null {
  let best: Unit | null = null, bestScore = Infinity;
  for (let c = 0; c < L.units.length; c++) if (c !== u.civId) for (const foe of L.units[c]) {
    if (foe.activity === 'down' || dist(foe.pos, from) > range || !hostile(foe) || !mayHurt(state, u.civId, foe) || (foe.vehicleId !== null && seated(state, foe)) || (ok && !ok(foe))) continue;
    let score = (near ? dist(foe.pos, near) * 2 : 0) + dist(foe.pos, u.pos) - (foe.id === u.target ? 2.5 : 0) + (isRanged(u) ? 0 : 0.9 * rivals(L, u, foe));
    if (isRanged(foe) && !isRanged(u)) score -= 1;
    if (foe.vehicleId !== null && sheltering(state, foe)) score += 14; // 칼과 화살이 듣지 않는 쇠 몸은 나중이다.
    if (score < bestScore) { bestScore = score; best = foe; }
  }
  return best;
}
const sheltering = (state: GameState, foe: Unit): boolean => { const v = vehicleOf(state, foe); return !!v && (RIDES[v.type].stuff === 'hull' || RIDES[v.type].stuff === 'armour'); };
const rivals = (L: Lookup, u: Unit, foe: Unit): number => L.units[u.civId].reduce((n, x) => n + (x !== u && x.target === foe.id && x.activity !== 'down' ? 1 : 0), 0);

/** 때릴 차례. 한 사람에게 정해진 수까지만 한꺼번에 달려든다. */
export function takeTurn(state: GameState, L: Lookup, u: Unit, foe: Unit): boolean {
  const m = mindOf(u);
  if (m.turnUntil > state.time) return true;
  if (state.time < m.turnAt) return false;
  // 우리 탈것에 붙은 적에게는 차례를 기다리지 않고 함께 달려든다.
  if (!isBeast(u.kind) && escorted(state, u.civId, foe.pos, MERC.escort.hit)) { m.turnUntil = state.time + 2.6; return true; }
  const far = isRanged(u), limit = foe.hero ? NPC.turns[state.difficulty][far ? 'ranged' : 'melee'] : 3;
  let busy = 0;
  for (const x of L.units[u.civId]) if (x !== u && x.target === foe.id && x.mind && x.mind.turnUntil > state.time && isRanged(x) === far && x.activity !== 'down') busy++;
  if (busy >= limit) return false;
  m.turnUntil = state.time + 2.6;
  return true;
}
/** 한 번 때리고 나면 차례를 넘기고 숨을 고른다. */
export function endTurn(state: GameState, u: Unit, rest: number): void {
  const m = mindOf(u), a = u.act;
  m.turnUntil = a ? a.hitAt + 0.2 : 0;
  m.turnAt = (a ? a.until : state.time) + rest * (0.7 + random(state) * 0.6);
  if (random(state) < 0.35) m.side = m.side === 1 ? -1 : 1;
}

/** 곧 큰 공격이 떨어질 자리에 서 있으면 밖으로 걸어 나간다. 비키는 중이면 true */
export function leaveDanger(state: GameState, u: Unit, dt: number): boolean {
  for (const d of state.dangers) {
    if (d.civId === u.civId || d.until <= state.time || state.time - d.from < 0.35) continue;
    const dx = u.pos.x - d.at.x, dz = u.pos.z - d.at.z, r = length(dx, dz);
    if (r > d.radius + BODY.radius + 0.2) continue;
    sidle(state, u, r > 0.05 ? { x: dx, z: dz } : { x: u.id % 2 ? 1 : -1, z: 0.3 }, d.at, 1.15, dt);
    return true;
  }
  return false;
}

export interface Style { /** 때린 뒤 쉬는 초 */ rest: number; /** 차례를 기다리며 맴도는 거리 */ ring: number; /** 때린 뒤 뒤로 빠지는가 */ dart?: boolean; /** 막으며 버티는가 */ shield?: boolean; /** 다가가는 속도 배율 */ rush?: number }

/** 붙어서 싸운다. 차례가 오면 다가가 때리고, 아니면 둘레를 맴돈다. */
export function brawl(state: GameState, L: Lookup, u: Unit, foe: Unit, style: Style, dt: number): void {
  const w = WEAPONS[specOf(u).weapon], d = dist(foe.pos, u.pos), reach = w.reach * 0.8, m = mindOf(u);
  if (style.shield) guardUp(state, L, u, foe, d); else if (specOf(u).weapon === 'spear' && brace(state, u)) return;
  if (takeTurn(state, L, u, foe)) {
    if (d > reach) { goTo(state, L, u, foe.pos, reach * 0.9, dt, (style.rush ?? 1) * (u.blocking ? 0.7 : 1)); return; }
    face(u, foe.pos);
    if (startSwing(state, u, { x: foe.pos.x - u.pos.x, z: foe.pos.z - u.pos.z })) endTurn(state, u, style.rest);
    return;
  }
  if (d > style.ring + 3) { goTo(state, L, u, foe.pos, style.ring, dt, u.blocking ? 0.7 : 1); return; }
  circle(state, L, u, foe.pos, style.ring, style.dart && state.time < m.turnAt ? 0.85 : 0.45, dt);
}
/** 상대를 바라보며 정해진 거리에서 옆으로 돈다. 동료와 겹치면 반대로 돈다. */
export function circle(state: GameState, L: Lookup, u: Unit, at: Vec2, ring: number, pace: number, dt: number): void {
  const m = mindOf(u), dx = u.pos.x - at.x, dz = u.pos.z - at.z, d = length(dx, dz) || 1, pull = Math.max(-1, Math.min(1, (ring - d) * 0.9));
  for (const x of L.units[u.civId]) if (x !== u && x.activity !== 'down' && dist(x.pos, u.pos) < 1.7) {
    // 옆 사람이 도는 쪽에 있으면 돌아선다.
    if (((x.pos.x - u.pos.x) * -dz + (x.pos.z - u.pos.z) * dx) * m.side > 0) { m.side = m.side === 1 ? -1 : 1; break; }
  }
  sidle(state, u, { x: (dx / d) * pull + (-dz / d) * m.side * 0.8, z: (dz / d) * pull + (dx / d) * m.side * 0.8 }, at, pace, dt);
}
/** 상대가 때리려 하거나 겨누면 방패를 든다. 때리고 난 뒤 숨을 고르는 동안에도 내리지 않는다. */
function guardUp(state: GameState, L: Lookup, u: Unit, foe: Unit, d: number): void {
  const m = mindOf(u), resting = d < 5 && state.time < m.turnAt, struck = !!foe.act && !foe.act.done && d < 5, aimed = d > 3 && (shooting(foe) && d < 20 || L.units.some((list, c) => c !== u.civId && list.some(x => x.target === u.id && shooting(x) && dist(x.pos, u.pos) < 20)));
  u.blocking = (resting || struck || aimed) && u.stamina > 15 && !u.act && state.time >= (u.openUntil ?? 0);
  u.blockAt = state.time - 1; // 용병은 튕겨내기를 하지 않는다.
}
const shooting = (x: Unit): boolean => x.activity !== 'down' && (x.draw > 0.2 || !!x.hero?.aiming || isRanged(x));
/** 달려드는 말 앞에서는 창을 세우고 버틴다. 버티는 중이면 true */
export function brace(state: GameState, u: Unit): boolean {
  if (u.act || !state.vehicles.length) return false;
  for (const v of state.vehicles) {
    if (RIDES[v.type].body !== 'beast' || v.rider === null || v.civId === u.civId || v.speed < HORSE.trample) continue;
    const dx = u.pos.x - v.pos.x, dz = u.pos.z - v.pos.z, d = length(dx, dz);
    if (d > 9 || dx * Math.sin(v.facing) + dz * Math.cos(v.facing) < d * 0.85) continue;
    face(u, v.pos); u.blocking = true; u.blockAt = state.time;
    return true;
  }
  return false;
}
/** 거리를 두고 쏜다. 너무 가까우면 물러나며, 물러날 곳이 없으면 그대로 쏜다. */
export function skirmish(state: GameState, L: Lookup, u: Unit, foe: Unit, rest: number, dt: number, far = NPC.range.far): void {
  const d = dist(foe.pos, u.pos), m = mindOf(u), dx = u.pos.x - foe.pos.x, dz = u.pos.z - foe.pos.z;
  if (d > far) { goTo(state, L, u, foe.pos, far - 1, dt); return; }
  if (d < NPC.range.near && !isRanged(foe)) {
    // 1.6초 물러나고 1.4초 멈춰 쏘기를 되풀이한다. heavyAt은 물러나기가 끝나는 때다.
    if (state.time >= m.heavyAt + 1.4) m.heavyAt = state.time + 1.6;
    if (state.time < m.heavyAt) { sidle(state, u, { x: dx - dz * 0.4 * m.side, z: dz + dx * 0.4 * m.side }, foe.pos, 0.95, dt); return; }
  }
  face(u, foe.pos);
  if (u.cooldown <= 0 && takeTurn(state, L, u, foe)) {
    if (startSwing(state, u, lead(u, foe))) { endTurn(state, u, rest); m.heavyAt = u.act!.until + 1.6; } // 쏘고 나면 곧바로 다시 물러난다.
  } else circle(state, L, u, foe.pos, Math.max(d, NPC.range.near + 1), 0.3, dt);
}
/** 움직이는 상대의 조금 앞을 겨눈다. 완벽하게 맞히지는 않는다. */
export function lead(u: Unit, foe: Unit): Vec2 {
  const w = WEAPONS[specOf(u).weapon], t = (dist(u.pos, foe.pos) / (w.speed ?? 30)) * 0.8 + 0.1, v = foe.activity === 'walk' ? (foe.hero ? length(foe.hero.dir.x, foe.hero.dir.z) * 5 : 3) : 0;
  return { x: foe.pos.x + Math.sin(foe.facing) * v * t - u.pos.x, z: foe.pos.z + Math.cos(foe.facing) * v * t - u.pos.z };
}

/** 건물을 때린다. 닿지 않으면 다가간다. */
export function batter(state: GameState, L: Lookup, u: Unit, b: Building, dt: number): void {
  const extra = Math.max(0.9, WEAPONS[specOf(u).weapon].reach * 0.6);
  if (gap(b, u.pos) > extra) { march(state, L, u, dt, () => goToBuilding(state, L, u, b, extra - 0.1, dt)); return; }
  face(u, b.pos); u.activity = 'fight';
  startSwing(state, u, { x: b.pos.x - u.pos.x, z: b.pos.z - u.pos.z });
}
const barrierById = (L: Lookup, id: number): Building | null => {
  for (const list of L.buildings) for (const b of list) if (b.id === id) return b.hp > 0 ? b : null;
  return null;
};
/** 걷다가 적의 성벽이나 성문에 막히면 부순다. 동료가 이미 뚫고 있는 곳이 가까우면 거기로 모인다. */
export function march(state: GameState, L: Lookup, u: Unit, dt: number, walk: () => void): void {
  if (!atWar(state) && !state.civs[u.civId].wild) return walk();
  const mark = u.target !== null && !unitById(L, u.target) ? barrierById(L, u.target) : null;
  let wall = mark && isBarrier(mark.type) ? mark : null;
  if (!wall) {
    wall = blocker(L, u);
    if (!wall) return walk();
    for (const b of L.buildings[wall.civId]) if (isBarrier(b.type) && b.hp > 0 && b.hp < wall.hp && b.hurtBy === u.civId && state.time - b.hurtAt < 5 && gap(b, u.pos) < 16) wall = b;
    u.target = wall.id;
  }
  const extra = Math.max(0.9, WEAPONS[specOf(u).weapon].reach * 0.6);
  if (gap(wall, u.pos) > extra) { goToBuilding(state, L, u, wall, extra - 0.1, dt); return; }
  face(u, wall.pos); u.activity = 'fight';
  startSwing(state, u, { x: wall.pos.x - u.pos.x, z: wall.pos.z - u.pos.z });
}

/** 주민, 용병, 야만인, 짐승의 한 틱 */
export function stepNpc(state: GameState, L: Lookup, u: Unit, dt: number): void {
  const m = mindOf(u);
  u.stamina = Math.min(100, u.stamina + 9 * dt);
  const home = m.mode === 'back' || (m.mode === 'rest' && state.civs[u.civId].wild && state.time - u.hurtAt > 2);
  if ((home || state.time - u.foughtAt > 6) && u.hp < u.maxHp) u.hp = Math.min(u.maxHp, u.hp + u.maxHp * (home ? NPC.back : NPC.regen) * dt);
  if (state.civs[u.civId].wild) wildMove(state, L, u, dt);
  else if (!u.act) { u.activity = 'idle'; u.blocking = false; if (u.kind === 'villager') folkMove(state, L, u, dt); else mercMove(state, L, u, dt); }
}
