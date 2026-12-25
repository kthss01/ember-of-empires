import { count, may, press, putOff, ready, walk, type Ctx } from './bot-body';
import { VEHICLES, WEAPONS } from './items';
import { mayHurt } from './law';
import { route } from './move';
import { hostile } from './npc';
import { gap } from './shape';
import { weaponOf } from './stats';
import type { Building, Unit, Vec2, Vehicle } from './types';
import { clamp, dist, length, nearest, random } from './util';
import { breathOf, ENGINE, engineSpot, HORSE, mountNear, ramTarget, vehicleOf } from './vehicle';
import { readyOf } from './ride-care';
import { baseOf, GUNS, RIDES } from './rides';
import { fuelled, gunLine, gunner, postFor } from './bot-gun';

// 탈것: 먼 길은 말로 가고, 공방전에서는 충차와 투석기를 몬다. 사람처럼 타고 내리는 시간이 들고, 못 가면 버리고 걷는다.

const NONE: Vec2 = { x: 0, z: 0 };
const to = (a: Vec2, b: Vec2): Vec2 => { const d = dist(a, b) || 1; return { x: (b.x - a.x) / d, z: (b.z - a.z) / d }; };
export const turnOf = (v: Vehicle, dir: Vec2): number => Math.abs(Math.atan2(dir.x * Math.cos(v.facing) - dir.z * Math.sin(v.facing), dir.x * Math.sin(v.facing) + dir.z * Math.cos(v.facing)));
/** 지금 타고 있는 말이나 트럭 */
export const horseOf = (c: Ctx): Vehicle | null => { const v = c.u.vehicleId === null ? null : vehicleOf(c.state, c.u); return v && (baseOf(v.type) === 'horse' || v.type === 'truck') ? v : null; };

/** 멈춘 뒤 내린다. */
export function getOff(c: Ctx): void {
  const v = vehicleOf(c.state, c.u);
  press(c);
  if (v && !c.u.act && v.strikeAt === undefined && Math.abs(v.speed) < 6.5 && ready(c, 'ride')) c.out.push({ type: 'ride', unitId: c.u.id });
}
/** seconds초 동안 1.5m도 못 갔는가 */
export function stalled(c: Ctx, v: Vehicle, seconds: number): boolean {
  const { bot, state } = c;
  if (!bot.ramAt || dist(bot.ramAt, v.pos) > 1.5 || v.strikeAt !== undefined) bot.ramAt = { ...v.pos, time: state.time };
  return state.time - bot.ramAt.time > seconds;
}
/** 곁에 간 뒤 올라탄다. 다른 탈것이 더 가까우면 그쪽에 타게 되므로, 그것에서 먼 쪽으로 돌아가 탄다. */
function climb(c: Ctx, v: Vehicle): void {
  const { state, bot, u } = c, near = mountNear(state, u), since = bot.later?.board ?? -99;
  if (near !== v) {
    if (since < state.time - 10) putOff(state, bot, 'board', 8);
    else if (since <= state.time) { putOff(state, bot, baseOf(v.type), 60); count(bot, 'noboard'); return press(c); }
    const away = near ? to(near.pos, v.pos) : NONE, r = VEHICLES[v.type].radius + 1.2;
    const at = { x: v.pos.x + away.x * r, z: v.pos.z + away.z * r };
    return press(c, { dir: to(u.pos, dist(u.pos, at) > 0.4 ? route(state, c.L, u, at, 0.3) : v.pos) });
  }
  press(c); c.out.push({ type: 'ride', unitId: c.u.id });
  c.bot.ramAt = { ...v.pos, time: c.state.time }; c.bot.charge = null;
}

// ---------- 말 ----------

/** 먼 길이고 말이 가는 길 가까이에 있으면 말에게 간다. 가는 중이거나 올라타면 true */
export function mountUp(c: Ctx, at: Vec2): boolean {
  const { state, u, skill, bot } = c, d = dist(u.pos, at), far = bot.goal === 'gather' ? skill.saddle + 15 : skill.saddle;
  if (d < far || u.vehicleId !== null || u.carry || u.act || !state.vehicles.length || !ready(c, 'horse') || !may(c, { type: 'ride', unitId: u.id })) return false;
  const v = nearest(state.vehicles, u.pos, skill.saddle * 0.7, x => (x.type === 'truck' ? fuelled(c, x) : baseOf(x.type) === 'horse') && readyOf(state, x) && x.civId === u.civId && x.rider === null && x.hp > x.maxHp * 0.3 && dist(x.pos, u.pos) + dist(x.pos, at) < d * 1.25 + 4);
  if (!v) return false;
  if (dist(v.pos, u.pos) < VEHICLES[v.type].radius + 1.9) climb(c, v);
  else { const dir = to(u.pos, route(state, c.L, u, v.pos, 2)); press(c, { dir, sprint: u.stamina > 40 }); }
  return true;
}
/** 말을 몰아 at으로 간다. 가까워지면 멈춰 내린다. 내린 뒤 남은 길은 걷는다. */
export function canter(c: Ctx, v: Vehicle, at: Vec2, reach: number, hurry = false, stay = false): void {
  const { state, u } = c, d = dist(u.pos, at), brake = (v.speed * v.speed) / (2 * RIDES[v.type].stop) + 1; // 탈것마다 다른 멈추는 힘을 그대로 읽는다.
  if (stalled(c, v, 5)) { putOff(state, c.bot, 'horse', 40); count(c.bot, 'horsestuck'); u.nav = null; c.bot.ramAt = undefined; getOff(c); return; }
  if (!stay && (d < Math.max(reach, 1.5) + brake || !ready(c, 'horse'))) { getOff(c); return; }
  const next = route(state, c.L, u, at, reach), dir = to(u.pos, next), bend = turnOf(v, dir);
  // 숨을 아끼며 달리고, 크게 꺾는 길목에서는 늦춘다.
  const rested = breathOf(v) > (u.hero!.sprint ? (hurry ? 4 : 14) : hurry ? 30 : c.skill.charge ? 55 : 85);
  press(c, { dir, sprint: rested && !(bend > 0.6 && dist(next, u.pos) < 9) });
}
/** 말 위에서 싸운다. 들이받고 지나친 뒤 돌아서서 다시 달려든다. 불리하거나 서툴면 내려서 싸운다. */
export function joust(c: Ctx, v: Vehicle, foe: Unit): void {
  const { state, u, bot, skill } = c, d = dist(foe.pos, u.pos), kind = weaponOf(u);
  // 창을 든 사람에게 정면으로 달려들면 말이 다친다. 활과 총은 내려서 쏜다.
  const wary = baseOf(v.type) !== 'horse' || !skill.charge || !!WEAPONS[kind].range || (!!foe.hero && weaponOf(foe) === 'spear') || foe.vehicleId !== null || v.hp < v.maxHp * 0.35 || u.hp < u.maxHp * 0.4 || !ready(c, 'charge');
  if (wary) { if (d > 15) canter(c, v, foe.pos, 11, true); else getOff(c); return; }
  const run = (bot.charge ??= { from: state.time, past: null });
  if (d > 20 && !run.past) { run.from = state.time; canter(c, v, foe.pos, 1, true, true); return; }
  if (state.time - run.from > skill.charge || breathOf(v) < 6 || stalled(c, v, 1.6)) { bot.charge = null; putOff(state, bot, 'charge', 22); getOff(c); return; }
  const ahead = to(v.pos, foe.pos), bend = turnOf(v, ahead);
  if (run.past && (dist(run.past, v.pos) < 3 || d > 13)) run.past = null;
  if (!run.past && d < 3 + v.speed * 0.1 && bend > 0.9) { // 지나쳤다. 달리던 쪽으로 더 가서 돌아선다.
    const side = bot.side ?? 1, x = Math.sin(v.facing), z = Math.cos(v.facing);
    run.past = { x: v.pos.x + x * 11 + z * 3 * side, z: v.pos.z + z * 11 - x * 3 * side }; count(bot, 'charged');
  }
  const swing = d < WEAPONS[kind].reach + 1.4 && !u.act;
  press(c, { dir: run.past ? to(v.pos, run.past) : ahead, sprint: true, attack: swing, aim: swing ? ahead : NONE });
}
/** 나에게 달려드는 말. 창을 들었으면 버티고, 아니면 옆으로 구른다. */
export const charger = (c: Ctx): Unit | null => {
  if (!c.state.vehicles.length) return null;
  const v = nearest(c.state.vehicles, c.u.pos, 11, x => RIDES[x.type].body === 'beast' && x.civId !== c.u.civId && x.rider !== null && x.speed > HORSE.trample && turnOf(x, to(x.pos, c.u.pos)) < 0.35);
  return v ? c.state.units.find(x => x.id === v.rider) ?? null : null;
};

// ---------- 충차와 투석기 ----------

export const usable = (c: Ctx, type: 'ram' | 'catapult' | 'cannon' | 'tank' | 'armoured', range = 50): Vehicle | null => {
  if (!ready(c, type)) return null;
  // 끌고 갈 시간이 남아 있어야 한다.
  return nearest(c.state.vehicles, c.u.pos, range, v => v.civId === c.u.civId && baseOf(v.type) === type && (v.rider === c.u.id || (v.rider === null && readyOf(c.state, v) && fuelled(c, v) && v.hp > v.maxHp * 0.25)));
};
/** 짐을 들고는 탈 수 없다. 쓸 탈것이 있는데 짐이 있으면 true: 먼저 맡기고 온다. */
export const ladenBy = (c: Ctx): boolean => !!c.u.carry && c.u.vehicleId === null && !!(usable(c, 'tank') ?? usable(c, 'cannon') ?? usable(c, 'ram') ?? usable(c, 'catapult'));
/** 건물을 부술 탈것. 타고 있는 것이 먼저이고, 탑이 지키는 곳에는 멀리서 던지는 투석기를 쓴다. */
export function engineFor(c: Ctx, b: Building | null): Vehicle | null {
  if (c.u.carry) return null;
  const mine = vehicleOf(c.state, c.u);
  if (mine && mine.rider === c.u.id && (GUNS[mine.type]?.shell || baseOf(mine.type) === 'ram' || baseOf(mine.type) === 'catapult') && ready(c, baseOf(mine.type))) return mine;
  // 포가 있으면 포로 친다. 탱크가 가장 낫고, 그다음이 끄는 대포다.
  const gun = usable(c, 'tank', 110) ?? usable(c, 'cannon', 110);
  if (gun) return gun;
  const ram = usable(c, 'ram'), sling = usable(c, 'catapult');
  if (!ram || !sling) return ram ?? sling;
  if (ram.rider === c.u.id || sling.rider === c.u.id) return ram.rider === c.u.id ? ram : sling;
  // 화톳마루는 스스로 쏘므로, 멀리서 던지는 쪽이 오래 버틴다.
  return b && (b.type === 'hall' || towersBy(c, b) > 1) ? sling : ram;
}
export const towersBy = (c: Ctx, b: Building): number => c.state.buildings.reduce((n, x) => n + (x.civId === b.civId && x.progress >= 1 && (x.type === 'tower' || x.type === 'slingtower') && dist(x.pos, b.pos) < 24 ? 1 : 0), 0);
const pullers = (c: Ctx, gun: Vehicle): Vehicle | null => nearest(c.state.vehicles, c.u.pos, 100, x => (x.type === 'truck' ? fuelled(c, x) : baseOf(x.type) === 'horse') && readyOf(c.state, x) && x.civId === c.u.civId && x.rider === null && x.hp > x.maxHp * 0.3 && dist(x.pos, gun.pos) < 70);
/** 먼 길은 대포를 말이나 트럭에 걸어 끈다. at에서 range 안에 들면 떼고 내린다. 끌 것이 없거나 가까우면 false. hold면 다 가서도 건 채로 기다린다. */
function tug(c: Ctx, gun: Vehicle, at: Vec2, range: number, hold = false): boolean {
  if (gun.type !== 'cannon') return false;
  const { state, u, bot } = c, own = horseOf(c), far = dist(gun.pos, at), link = () => { press(c); if (own && Math.abs(own.speed) < 1.5) c.out.push({ type: 'hitch', unitId: u.id }); };
  if (!own) {
    // 말에 걸린 대포에는 탈 수 없다. 싸우느라 내렸으면 그 말에 다시 탄다.
    const tied = state.vehicles.find(x => x.tow === gun.id);
    if (tied) return tied.rider === null && board(c, tied);
    const v = far > range + 45 && ready(c, 'tug') && !u.carry ? pullers(c, gun) : null;
    return !!v && board(c, v);
  }
  if (own.tow === gun.id) {
    if (far <= range && hold) { press(c); bot.ramAt = { ...own.pos, time: state.time }; } else if (far <= range) { link(); count(bot, 'towed'); } else if (stalled(c, own, 9)) { putOff(state, bot, 'tug', 90); count(bot, 'towstuck'); link(); } else canter(c, own, at, range * 0.8, true, true);
  } else if (far <= range + 10 || !ready(c, 'tug')) getOff(c);
  else if (dist(own.pos, gun.pos) < 4.6) link();
  else canter(c, own, gun.pos, 3.4, true, true);
  return true;
}
/** 공방전이 열리기 전에 부술 탈것을 빈 땅까지 미리 끌고 간다. 느려서 열린 뒤에 떠나면 절반을 길에서 보낸다. 쓸 탈것이 없으면 false */
export function march(c: Ctx, b: Building): boolean {
  const { u } = c, v = engineFor(c, b);
  if (!v) return false;
  if (v.rider !== u.id) return tug(c, v, b.pos, ENGINE.camp, true) || board(c, v);
  // 기다리는 동안은 끼인 것이 아니다. 시각을 새로 적지 않으면 공방전이 열리자마자 버리고 걸어간다.
  if (dist(v.pos, b.pos) < ENGINE.camp) { press(c); c.bot.ramAt = { ...v.pos, time: c.state.time }; } else if (stalled(c, v, 14)) abandon(c, v); else walk(c, b.pos, ENGINE.camp - 5);
  return true;
}
export function board(c: Ctx, v: Vehicle): boolean {
  const { u } = c;
  if (!may(c, { type: 'ride', unitId: u.id })) return false;
  if (dist(v.pos, u.pos) < VEHICLES[v.type].radius + 1.9) climb(c, v); else { const dir = to(u.pos, route(c.state, c.L, u, v.pos, VEHICLES[v.type].radius + 1)); press(c, { dir, sprint: u.stamina > 20 }); }
  return true;
}
/** 탈것으로 건물을 친다. 쓸 탈것이 없으면 false */
export function engage(c: Ctx, b: Building): boolean {
  const { u } = c, v = engineFor(c, b), way = v ? dist(v.pos, b.pos) - (GUNS[v.type] ? GUNS[v.type]!.range * 0.6 : baseOf(v.type) === 'catapult' ? c.skill.lob.range : 3) : 0;
  if (!v || (v.rider !== u.id && way / (v.type === 'cannon' && (horseOf(c) || pullers(c, v)) ? 5 : VEHICLES[v.type].speed) > c.state.siege.until - c.state.time - 20)) {
    // 적이 붙어 잠깐 내렸을 때 맨몸으로 건물에 달려들지 않고 포 곁에서 기다린다.
    const line = u.vehicleId === null ? gunLine(c) : null;
    if (!line) return false;
    if (dist(line.pos, u.pos) > 4) walk(c, line.pos, 3, true); else press(c);
    return true;
  }
  if (v.rider !== u.id) { const post = GUNS[v.type] ? postFor(c, v, b) : null; return tug(c, v, post ?? b.pos, post ? 7 : GUNS[v.type] ? GUNS[v.type]!.range * 0.8 : 0) || board(c, v); }
  if (GUNS[v.type]) gunner(c, v, b, null); else if (baseOf(v.type) === 'catapult') hurl(c, v, b); else batter(c, v, b);
  return true;
}
/** 끼어서 나아가지도 때리지도 못하면 버리고 걸어간다. */
export function abandon(c: Ctx, v: Vehicle): void { putOff(c.state, c.bot, baseOf(v.type), 90); count(c.bot, `${baseOf(v.type)}stuck`); getOff(c); }
/** 앞머리에 상대 건물이 닿으면 들이받는다. */
function batter(c: Ctx, v: Vehicle, b: Building): void {
  if (stalled(c, v, 14)) return abandon(c, v);
  const hit = ramTarget(c.L, v), dir = to(v.pos, b.pos);
  if (hit && c.state.civs[hit.civId]) press(c, { attack: true, dir: hit === b ? NONE : dir });
  else if (gap(b, v.pos) < 6) press(c, { dir });
  else walk(c, b.pos, 1);
}
/** 사거리 안에 세우고, 돌려 맞추고, 거리만큼 당겼다가 놓는다. 빗나가면 다음 돌은 더 가깝게 던진다. */
function hurl(c: Ctx, v: Vehicle, b: Building): void {
  const { u, bot, state, skill } = c, d = dist(v.pos, b.pos), { range, miss, yaw } = skill.lob;
  if (bot.lob?.side) { // 앞이 트인 자리로 옮긴다. 못 가면 그 자리에서 다시 던진다.
    if (dist(bot.lob.side, v.pos) < 4 || stalled(c, v, 8)) { delete bot.lob.side; bot.lob.from = bot.lob.shots; bot.lob.since = state.time; }
    else { walk(c, bot.lob.side, 3); return; }
  }
  if (d > range + 5 || (d > range && Math.abs(v.speed) > 0.3)) {
    if (stalled(c, v, 14)) return abandon(c, v);
    bot.lob = undefined; walk(c, b.pos, range); return;
  }
  bot.ramAt = { ...v.pos, time: state.time };
  if (d < ENGINE.near + 1) return press(c, { dir: to(b.pos, v.pos) });
  const throwAgain = () => random(state) + random(state) - 1;
  if (bot.lob?.id !== b.id) bot.lob = { id: b.id, yaw: throwAgain() * yaw, far: throwAgain() * miss, shots: 0, from: 0, since: state.time };
  const lob = bot.lob;
  // 세 번을 던져도 멀쩡하면 앞의 큰 건물에 막힌 것이다. 건물을 가운데 두고 옆으로 돈다.
  if (lob.shots >= (lob.from ?? 0) + 3 && b.hurtAt < (lob.since ?? 0) && v.strikeAt === undefined && u.draw < 0.02) {
    const way = Math.atan2(v.pos.x - b.pos.x, v.pos.z - b.pos.z) + 0.8 * (bot.side ?? 1), r = Math.min(d, range - 2);
    lob.side = { x: b.pos.x + Math.sin(way) * r, z: b.pos.z + Math.cos(way) * r }; count(bot, 'sidestep'); return press(c);
  }
  if (v.strikeAt !== undefined || v.cooldown > 0) {
    // 놓은 뒤에 떨어진 자리를 보고 고친다.
    if (v.strikeAt !== undefined && ready(c, 'thrown')) { putOff(state, bot, 'thrown', 2); count(bot, 'hurled'); lob.shots++; const k = 1 / (1 + lob.shots * skill.lob.learn); lob.yaw = throwAgain() * yaw * k; lob.far = throwAgain() * miss * k; }
    const w = Math.atan2(b.pos.x - v.pos.x, b.pos.z - v.pos.z) + lob.yaw;
    return press(c, { aiming: true, aim: { x: Math.sin(w), z: Math.cos(w) } });
  }
  const way = Math.atan2(b.pos.x - v.pos.x, b.pos.z - v.pos.z) + lob.yaw, aim = { x: Math.sin(way), z: Math.cos(way) }, step = ((ENGINE.far - ENGINE.near) * skill.tick) / ENGINE.full;
  const goal = clamp(d + lob.far, ENGINE.near + step, ENGINE.far - 0.5), now = dist(v.pos, engineSpot(v, u.draw).at), lined = turnOf(v, aim) < 0.03;
  press(c, { aiming: true, aim, attack: lined && now < goal - step / 2 });
}
/** 투석기를 두고 내려서 싸워야 할 만큼 적이 다가왔는가 */
export function crowded(c: Ctx): boolean {
  const { state, u, skill } = c, range = skill.lob.wary;
  return state.units.some(x => x.civId !== u.civId && x.activity !== 'down' && dist(x.pos, u.pos) < range && hostile(x) && mayHurt(state, x.civId, u) && length(x.pos.x - u.pos.x, x.pos.z - u.pos.z) < range);
}
