import { count, may, press, putOff, ready, walk, type Ctx } from './bot-body';
import { abandon, board, stalled, turnOf, usable } from './bot-ride';
import { WORLD } from './config';
import { WEAPONS } from './items';
import { isBlocked, isCliff, landOf } from './land';
import { mayHurt } from './law';
import { route } from './move';
import { hostile } from './npc';
import { vehicleOf } from './ride-crew';
import { leadAt } from './ride-gun';
import { dry } from './ride-move';
import { baseOf, GUNS, RIDES, VEHICLES } from './rides';
import { gap } from './shape';
import { EYE, firstWall, tallOf } from './shots';
import { weaponOf } from './stats';
import type { Building, Unit, Vec2, Vehicle } from './types';
import { dist, length, random } from './util';

// AI가 포를 단 탈것을 모는 법과, 적의 장갑차와 탱크를 막는 법. 사람과 똑같이 방향과 단추만 누른다.

const NONE: Vec2 = { x: 0, z: 0 };
const to = (a: Vec2, b: Vec2): Vec2 => { const d = dist(a, b) || 1; return { x: (b.x - a.x) / d, z: (b.z - a.z) / d }; };
/** 화살과 칼이 듣지 않는 쇠 몸 */
export const plated = (v: Vehicle | null): v is Vehicle => !!v && (RIDES[v.type].stuff === 'hull' || RIDES[v.type].stuff === 'armour');

/** 쏠 사람. 포를 든 탈것이 먼저이고, 큰 포는 가까운 사람과 탈것에만 쓴다. */
function quarry(c: Ctx, v: Vehicle, range: number): Unit | null {
  const { state, u } = c, big = GUNS[v.type]!.shell;
  let best: Unit | null = null, bestScore = Infinity;
  for (const x of state.units) {
    if (x.civId === u.civId || x.activity === 'down' || !hostile(x) || !mayHurt(state, u.civId, x)) continue;
    const d = dist(x.pos, v.pos);
    if (d > range || (state.civs[x.civId].wild && d > 14)) continue;
    const ride = x.vehicleId === null ? null : vehicleOf(state, x), armed = !!ride && !['horse', 'cart'].includes(baseOf(ride.type));
    if (big ? !armed && d > 24 : plated(ride) && d > 15) continue;
    const score = d - (armed ? (big ? 30 : 0) : 0) - (x.hero ? 6 : 0) + (ride && ride.rider !== x.id ? 5 : 0);
    if (score < bestScore) { bestScore = score; best = x; }
  }
  return best;
}
/** 사람을 겨눈 쪽. 서툴수록 덜 앞질러 겨누고 더 흔들린다. */
function sightOn(c: Ctx, v: Vehicle, foe: Unit): Vec2 {
  const { state, bot, skill } = c, at = leadAt(state, v, foe);
  if (ready(c, 'laid')) { putOff(state, bot, 'laid', 1); bot.gun = { ...bot.gun, off: (random(state) + random(state) - 1) * skill.sway * 0.7 }; }
  const x = foe.pos.x + (at.x - foe.pos.x) * skill.lead, z = foe.pos.z + (at.z - foe.pos.z) * skill.lead, w = Math.atan2(x - v.pos.x, z - v.pos.z) + (bot.gun?.off ?? 0);
  return { x: Math.sin(w), z: Math.cos(w) };
}
/** 포를 세울 자리를 고르는 법: 둘레를 나누는 수, 사거리의 몇 배에 서는가, 다른 건물과 떼는 거리, 적의 탑 하나를 피하려고 돌아가는 거리 */
const POST = { ways: 24, far: [0.72, 0.6, 0.48], clear: 3, tower: 18, near: 4, /** 가운데만이 아니라 양옆으로 이만큼 벌린 곳까지 트여야 한다. 겨눔이 조금 어긋나도 이웃집에 걸리지 않는다. */ wide: 3.5 };
/** 건물에서 맞힐 높이. 사람 머리 위로 넘기려고 벽의 위쪽을 겨눈다. 저절로 겨누면 앞에 선 사람에게 포탄이 간다. */
const crown = (b: Building): number => Math.max(1.2, Math.min(6, tallOf(b) * 0.75));
/** at에서 (dx, dz)로 쏜 포탄이 이 건물까지 걸리지 않고 가는가. 낮은 울타리는 넘어가고, 나무와 벼랑에는 걸린다. */
function clearShot(c: Ctx, at: Vec2, dx: number, dz: number, b: Building): boolean {
  const { state, L, u } = c, low = 1.1, high = crown(b), far = length(dx, dz), y = (t: number) => low + (high - low) * t;
  if (firstWall(L, at, dx, dz, (x, t) => (x.civId === u.civId || (x !== b && tallOf(x) + 0.4 < y(t)) ? null : t))?.b !== b) return false;
  const land = landOf(state);
  if (!land.flat) for (let d = 3; d < far - 4; d += 3) if (y(d / far) < 6.5 && isCliff(land, { x: at.x + (dx * d) / far, z: at.z + (dz * d) / far })) return false;
  return !state.nodes.some(n => {
    if (n.kind !== 'wood' || n.amount <= 0) return false;
    const x = n.pos.x - at.x, z = n.pos.z - at.z, t = (x * dx + z * dz) / (far * far);
    return t > 0.04 && t < 0.95 && y(t) < 4.2 && Math.abs(x * dz - z * dx) / far < 0.6;
  });
}
/** 그 건물이 곧장 보이는 자리. 앞에 집 한 채만 있어도 포탄은 거기서 터진다. 트인 자리가 없으면 null */
function openSpot(c: Ctx, v: Vehicle, b: Building, most: number): Vec2 | null {
  const { state } = c, range = GUNS[v.type]!.range, towers = state.buildings.filter(x => x.civId !== c.u.civId && (x.type === 'tower' || x.type === 'slingtower') && x.progress >= 1);
  let best: Vec2 | null = null, bestScore = Infinity;
  for (const k of POST.far) for (let i = 0; i < POST.ways; i++) {
    const r = range * k, a = (i / POST.ways) * Math.PI * 2, at = { x: b.pos.x + Math.sin(a) * r, z: b.pos.z + Math.cos(a) * r };
    if (r > most + 0.1) continue;
    const score = dist(at, v.pos) + towers.filter(x => dist(x.pos, at) < 24).length * POST.tower - r * 0.4;
    if (score >= bestScore || Math.max(Math.abs(at.x), Math.abs(at.z)) > WORLD / 2 - 6 || isBlocked(landOf(state), at) || state.buildings.some(x => gap(x, at) < POST.clear)) continue;
    const sx = Math.cos(a) * POST.wide, sz = -Math.sin(a) * POST.wide;
    if ([0, 1, -1].some(k => !clearShot(c, at, b.pos.x + sx * k - at.x, b.pos.z + sz * k - at.z, b))) continue;
    best = at; bestScore = score;
  }
  return best;
}
/** 이 건물을 칠 때 포를 세울 자리. 한 번 고르면 그 건물을 치는 동안 바꾸지 않는다. */
export function postFor(c: Ctx, v: Vehicle, b: Building): Vec2 | null {
  const { bot, state } = c;
  if (bot.gun?.id !== b.id || bot.gun.range === undefined) {
    const range = GUNS[v.type]!.range * (c.skill.charge > 0 ? 0.72 : 0.55);
    bot.gun = { id: b.id, range, since: state.time, spot: openSpot(c, v, b, range) };
  }
  return bot.gun.spot ?? null;
}
/** 끌고 온 포. 잠깐 내려 싸우더라도 이 곁을 떠나지 않는다. */
export const LINE = { near: 9, by: 22, hold: 15, /** 이보다 오래 못 탈 포는 두고 간다(초) */ wait: 8 };
export function gunLine(c: Ctx): Vehicle | null {
  const { state, bot, u } = c, spot = bot.gun?.spot;
  if (bot.goal !== 'attack' || bot.gun?.id !== bot.targetId) return null;
  // 끼었거나 탈 수 없어 버린 포 곁에서는 기다리지 않는다.
  return state.vehicles.find(v => v.civId === u.civId && !!GUNS[v.type]?.shell && v.hp > v.maxHp * 0.25 && (dist(v.pos, u.pos) < LINE.by || (!!spot && dist(v.pos, spot) < LINE.near && dist(u.pos, spot) < 45)) && (bot.later?.[v.type] ?? 0) < state.time + LINE.wait && (v.rider === null || v.rider === u.id)) ?? null;
}
/** 포를 단 탈것을 몬다. b가 있으면 그 건물을 허물고, 없으면 at 둘레의 적을 막는다. */
export function gunner(c: Ctx, v: Vehicle, b: Building | null, at: Vec2 | null): void {
  const { state, bot, skill } = c, g = GUNS[v.type]!, sharp = skill.charge > 0, foe = quarry(c, v, b && !g.turret ? 14 : g.range * (sharp ? 0.8 : 0.5)); // 끄는 대포는 도는 데 오래 걸려, 건물을 칠 때는 바짝 온 적만 쏜다.
  // 총열이 거의 달아오르면 잠깐 쉰다.
  const cool = !v.heat || v.heat < (bot.gun?.rest ? 0.3 : 0.9);
  if (g.heat) bot.gun = { ...bot.gun, rest: !cool };
  const goal = b?.pos ?? at, d = goal ? dist(goal, v.pos) : 0;
  const spot = b && postFor(c, v, b);
  let range = b ? bot.gun!.range! : 18;
  const gone = spot ? dist(spot, v.pos) > POST.near : d > range, post = spot ?? goal, stop = spot ? POST.near - 1 : range;
  // 쏘아도 닿지 않으면 앞이 막힌 것이다. 더 다가가 다른 자리를 찾는다.
  if (b && !gone && !foe && state.time - Math.max(bot.gun!.since!, b.hurtAt) > 11) { range = bot.gun!.range = Math.max(9, range - 9); bot.gun!.since = state.time; bot.gun!.spot = openSpot(c, v, b, range); count(bot, 'closer'); }
  if (b && gone) bot.gun!.since = state.time;
  const aim = foe ? sightOn(c, v, foe) : b && d <= g.range ? to(v.pos, b.pos) : NONE, over = !foe && b && d <= g.range && g.shell, fire = { aim, attack: cool && (!!foe || (!!b && !gone)), ...(over ? { aiming: true, pitch: Math.atan2(crown(b) - EYE, Math.max(4, d - 3)) } : {}) };
  // 자리까지 못 가도 닿는 거리면 여기서 쏜다.
  const here = (): boolean => { if (!b || d > g.range * 0.85 || !clearShot(c, v.pos, b.pos.x - v.pos.x, b.pos.z - v.pos.z, b)) return false; bot.gun = { ...bot.gun, spot: { ...v.pos }, range: d, since: state.time }; bot.ramAt = { ...v.pos, time: state.time }; count(bot, 'planted'); return true; };
  // 끄는 대포는 서야 쏜다.
  if (!g.turret) { if (b && gone) { if (stalled(c, v, 8) && here()) return press(c); if (stalled(c, v, 14)) return abandon(c, v); walk(c, post!, stop); } else { bot.ramAt = { ...v.pos, time: state.time }; press(c, fire); } return; }
  const close = sharp && foe && foe.vehicleId === null ? dist(foe.pos, v.pos) : 99;
  if (close < 9 && foe) {
    // 앞에 있으면 밀고 나가고, 뒤로 돌아온 사람에게서는 벗어난다.
    const way = to(v.pos, foe.pos);
    bot.ramAt = { ...v.pos, time: state.time };
    return press(c, { ...fire, dir: turnOf(v, way) < 0.9 ? way : { x: -way.x, z: -way.z } });
  }
  if (post && gone) { if (stalled(c, v, 8) && here()) return press(c); if (stalled(c, v, 14)) return abandon(c, v); walk(c, post, stop, false, fire); return; }
  bot.ramAt = { ...v.pos, time: state.time };
  // 멈춰 쏘는 동안 두꺼운 앞을 적에게 돌린다.
  press(c, { ...fire, dir: foe && sharp && turnOf(v, to(v.pos, foe.pos)) > 0.5 ? to(v.pos, foe.pos) : NONE });
}
/** 마을이 공격받으면 곁에 세워 둔 탱크나 장갑차로 막는다. 쉬움은 걸어서 막는다. 타러 가거나 몰면 true */
export function manGuns(c: Ctx, alarm: Vec2 | null): boolean {
  const { u, state } = c, v = u.vehicleId === null ? null : vehicleOf(state, u);
  if (v) {
    if (!GUNS[v.type]?.turret || v.rider !== u.id || (!alarm && !quarry(c, v, 30))) return false;
    gunner(c, v, null, alarm); return true;
  }
  if (!alarm || !c.skill.charge || u.carry || dist(alarm, u.pos) > 90) return false;
  const near = usable(c, 'tank', 40) ?? usable(c, 'armoured', 40);
  return !!near && board(c, near);
}

// ---------- 장갑차와 탱크 막기 ----------

/** 쇠 몸과 싸울 수 있는가. 쏘는 무기만 들고 수류탄이 없으면 다른 적을 상대한다. */
export const canCrack = (c: Ctx): boolean => !!c.u.bombs || !WEAPONS[weaponOf(c.u)].range;
/** 수류탄으로 궤도를 끊고, 뒤로 돌아가 얇은 곳을 친다. 가까이에 우리 탱크가 있으면 그것을 탄다. */
export function crack(c: Ctx, foe: Unit, v: Vehicle): void {
  const { state, u, bot, skill } = c, d = dist(v.pos, u.pos), ahead = to(u.pos, v.pos), sharp = skill.charge > 0, side = bot.side ?? 1;
  const own = sharp && !u.carry ? usable(c, 'tank', 25) : null;
  if (own && d > 12 && board(c, own)) return;
  if (u.bombs && !u.act && d > 6 && d < 15 && ready(c, 'bomb') && may(c, { type: 'throw', unitId: u.id })) { putOff(state, bot, 'bomb', sharp ? 2.5 : 8); press(c, { aim: ahead }); c.out.push({ type: 'throw', unitId: u.id }); count(bot, 'tankbomb'); return; }
  const fx = Math.sin(v.facing), fz = Math.cos(v.facing), rear = -(fx * (u.pos.x - v.pos.x) + fz * (u.pos.z - v.pos.z)) / (d || 1), r = VEHICLES[v.type].radius, reach = r + WEAPONS[weaponOf(u)].reach * 0.8;
  // 달려오는 앞에서는 옆으로 비킨다.
  if (sharp && rear < -0.8 && d < 9 && v.speed > 2) { press(c, { dir: { x: -ahead.z * side, z: ahead.x * side }, sprint: true }); return; }
  if (u.bombs && ready(c, 'bomb') && d <= 6) { press(c, { dir: { x: -ahead.x, z: -ahead.z }, sprint: true }); return; }
  if (d < reach && (rear > 0.7 || !sharp || v.speed > 1.5)) { press(c, { attack: true, aim: ahead, dir: d > r + 0.8 ? ahead : NONE }); return; }
  // 옆을 거쳐 뒤로 돈다.
  const left = (u.pos.x - v.pos.x) * fz - (u.pos.z - v.pos.z) * fx > 0 ? 1 : -1, wide = rear < 0.2 ? r + 1.6 : 0, back = rear < 0.2 ? 0.4 : r + 0.9;
  const at = { x: v.pos.x - fx * back + fz * left * wide, z: v.pos.z - fz * back - fx * left * wide }, go = d > 8 ? route(state, c.L, u, at, 0.5) : at;
  press(c, { dir: length(go.x - u.pos.x, go.z - u.pos.z) > 0.2 ? to(u.pos, go) : ahead, sprint: u.stamina > 15, aim: ahead });
}
/** 포를 쏘려면 연료가 있어야 다닐 수 있다. */
export const fuelled = (c: Ctx, v: Vehicle): boolean => !dry(c.state, v);
