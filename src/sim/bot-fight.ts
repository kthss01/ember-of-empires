import { count, mine, press, putOff, ready, walk, walkTo, type Ctx } from './bot-body';
import { canCrack, crack, plated } from './bot-gun';
import { charger, engage, engineFor, horseOf, joust } from './bot-ride';
import { armsOf, heatOf, loaded as canFire, rateOf, waitOf, spearsOf } from './arms';
import { BODY, CAMPS, HERO, SIEGE } from './config';
import { isBeast, npcOf, SKILL_LEVEL, SKILLS as SPECS } from './items';
import { atWar, mayHurt } from './law';
import { isMilitia } from './merc';
import { hostile, unitById } from './npc';
import { seated, vehicleOf } from './ride-crew';
import { GUNS } from './rides';
import { gap, isBarrier } from './shape';
import { skillAt } from './skills';
import { coverFrom, bowSpeed, EYE, lead, previewShot, velocityOf } from './shots';
import { damageOf, guardOf, level, weaponOf } from './stats';
import type { Building, Camp, Civ, GameState, Order, SkillId, Unit, Vec2, Vehicle } from './types';
import { isBig, isWonder } from './wonders';
import { dist, length, nearest, random } from './util';

// ---------- 힘 재기 ----------

const alive = (u: Unit): boolean => u.activity !== 'down';
/** 일하는 주민은 싸울 힘으로 치지 않는다. */
const fights = (u: Unit): boolean => u.kind !== 'villager' || isMilitia(u);
/** 1초에 줄 수 있는 피해 */
function dps(state: GameState, u: Unit): number {
  if (u.kind !== 'hero') return damageOf(state, u) / npcOf(u).total;
  const w = armsOf(u);
  return damageOf(state, u) * rateOf(w);
}
const tough = (u: Unit): number => u.hp / (1 - guardOf(u));
/** 무리의 힘. 한꺼번에 때리는 피해와 버티는 체력을 함께 본다. */
export const forceOf = (state: GameState, us: Unit[]): number => Math.sqrt(us.reduce((n, u) => n + dps(state, u), 0) * us.reduce((n, u) => n + tough(u), 0));
const near = (c: Ctx, at: Vec2, range: number, ok: (u: Unit) => boolean): Unit[] => c.state.units.filter(u => alive(u) && dist(u.pos, at) < range && ok(u));
const ours = (c: Ctx, range = 25): Unit[] => near(c, c.u.pos, range, u => u.civId === c.u.civId && fights(u));

/** 이 야영지를 지금 이길 수 있는가. 무리는 차례로 덤비므로 걸리는 시간으로 잰다. */
export function canClear(c: Ctx, camp: Camp): boolean {
  const { state, u } = c, crew = state.units.filter(x => x.campId === camp.id && alive(x)), team = ours(c, 30);
  if (!crew.length) return false;
  const seconds = (crew.reduce((n, x) => n + x.hp, 0) / team.reduce((n, x) => n + dps(state, x), 0)) * 1.8;
  const hits = crew.map(x => dps(state, x)).sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0);
  return seconds * hits * (1 - guardOf(u)) * (1 - c.skill.dodge * 0.5 - c.skill.block * 0.4) * 0.8 < team.reduce((n, x) => n + x.hp, 0) * 0.75;
}

// ---------- 맞붙어 싸우기 ----------

/** 스킬마다 쓰기 좋은 거리 */
const NEAR: Partial<Record<SkillId, [number, number]>> = { dash: [2, 6], bash: [0, 2.1], whirl: [0, 2.6], pierce: [0, 4.8], sweep: [0, 3.4], leap: [4, 7.5], cleave: [0, 2.6], hook: [2.5, 4.8], frenzy: [0, 3], smash: [0, 3], quake: [0, 6], roar: [0, 5], fan: [0, 16], backstep: [0, 7], longshot: [8, 26], steady: [6, 30], butt: [0, 2], volley: [4, 40], flask: [3, 13] ,
  reed: [0, 5], wave: [0, 3.4], thorns: [0, 3.4], wheel: [0, 3], stump: [0, 3], grit: [0, 12], bell: [0, 3], crater: [0, 3.8], string: [3, 18], emberfall: [6, 22], nail: [3, 20], scatter: [0, 6], stakes: [0, 3.8], smoke: [0, 5] };

/** 지금 상대해야 할 적. 덤벼드는 야만인과 짐승, 다칠 수 있는 자리의 다른 문명 */
export function findFoe(c: Ctx, range: number): Unit | null {
  const { state, u, bot } = c;
  let best: Unit | null = null, bestScore = Infinity;
  for (const foe of state.units) {
    if (foe.civId === u.civId || !alive(foe) || !hostile(foe) || !mayHurt(state, u.civId, foe)) continue;
    if (foe.vehicleId !== null && (seated(state, foe) || (plated(vehicleOf(state, foe)) && !canCrack(c)))) continue;
    const d = dist(foe.pos, u.pos), wild = state.civs[foe.civId].wild;
    if (d > range || (wild && !isBeast(foe.kind) && foe.mind && (foe.mind.mode === 'rest' || foe.mind.mode === 'back') && bot.goal !== 'camp')) continue;
    // 평화 때 내 땅 안이면 다른 문명은 나를 해치지 못한다. 멀리까지 쫓지는 않는다.
    if (!wild && state.mode !== 'duel' && !atWar(state) && d > 9) continue;
    const score = d - (foe.id === bot.foeId ? 2 : 0) - (foe.hp < foe.maxHp * 0.35 ? 2 : 0) + (foe.kind === 'chief' ? 2 : 0);
    if (score < bestScore) { bestScore = score; best = foe; }
  }
  return best;
}
/** 큰 공격이 떨어질 자리에서 벗어난다. 급하면 구른다. */
function escapeDanger(c: Ctx): boolean {
  const { state, u } = c;
  for (const d of state.dangers) {
    if (d.civId === u.civId || d.until <= state.time || state.time - d.from < c.skill.react) continue;
    const dx = u.pos.x - d.at.x, dz = u.pos.z - d.at.z, r = length(dx, dz), left = d.radius + BODY.radius + 0.3 - r;
    if (left <= 0) continue;
    const dir = r > 0.1 ? { x: dx / r, z: dz / r } : { x: 1, z: 0 };
    if (left > (d.until - state.time) * 7 && u.stamina >= HERO.dodge.cost && !u.act && ready(c, 'dodge')) c.out.push({ type: 'dodge', unitId: u.id, dir });
    else press(c, { dir, sprint: true });
    return true;
  }
  return false;
}
/** 싸움도끼와 큰메처럼 치켜드는 데 오래 걸리는 무기. 막기가 약한 대신 치켜든 동안 잘 흔들리지 않는다. 쉬움은 여느 무기처럼 쓴다. */
const heavy = (c: Ctx): boolean => { const w = armsOf(c.u); return c.skill.charge > 0 && !w.range && w.windup > 0.3; };
/** 휘두르거나 시위를 당기거나 말을 달려오는 것을 보고, 반응 시간이 지난 뒤에 한 번만 피할지 막을지 정한다. */
function react(c: Ctx, foe: Unit): void {
  const { state, u, bot, skill } = c, canBlock = (armsOf(u).guard > 0 || !!armsOf(u).slip) && u.stamina > 25, slow = heavy(c), free = !u.act || u.act.kind === 'swing';
  const roll = (from: Unit, d: number): void => {
    const to = { x: (from.pos.x - u.pos.x) / (d || 1), z: (from.pos.z - u.pos.z) / (d || 1) }, side = bot.side ?? 1, shy = !!armsOf(u).range || !armsOf(from).range || !skill.charge, r = shy ? random(state) : 1;
    // 옆으로 돌거나, 뒤로 빠지거나, 휘두르는 틈으로 파고든다.
    const dir = r < 0.55 ? { x: -to.z * side, z: to.x * side } : r < 0.8 || !skill.charge ? { x: -to.x, z: -to.z } : { x: to.x * 0.6 - to.z * side, z: to.z * 0.6 + to.x * side };
    c.out.push({ type: 'dodge', unitId: u.id, dir });
  };
  const rider = charger(c);
  if (rider && bot.seenAct !== -rider.id) {
    bot.seenAct = -rider.id;
    const r = random(state);
    if (weaponOf(u) === 'spear' && r < skill.block * 1.6) { bot.dodgeAt = state.time + 0.9; bot.guardId = rider.id; } else if (r < skill.dodge * 1.6 && u.stamina > 30 && free && ready(c, 'dodge')) roll(rider, dist(rider.pos, u.pos));
    return;
  }
  // 시위를 거의 다 당긴 상대나 장전을 마치고 겨누는 상대 앞에서는 몸을 튼다.
  if (foe.hero && (foe.draw > 0.7 || (weaponOf(foe) === 'gun' && foe.hero.aiming && canFire(foe, state.time))) && ready(c, 'arrow')) {
    putOff(state, bot, 'arrow', 0.9 + random(state) * 0.6);
    const r = random(state), d = dist(foe.pos, u.pos);
    if (r < skill.block && canBlock) { bot.dodgeAt = state.time + 0.55; return; }
    if (r < skill.block + skill.dodge * 0.6 && u.stamina > 45 && free && ready(c, 'dodge')) { roll(foe, d); return; }
    bot.side = bot.side === 1 ? -1 : 1;
  }
  for (const x of state.units) {
    const a = x.act;
    if (!a || (a.kind !== 'swing' && a.kind !== 'skill') || x.civId === u.civId || !alive(x)) continue;
    const d = dist(x.pos, u.pos), aimed = (a.dir.x * (u.pos.x - x.pos.x) + a.dir.z * (u.pos.z - x.pos.z)) / (d || 1), far = !!armsOf(x).range;
    if ((a.done && (far || !x.hero)) || d > (far ? 16 : 4.6) || aimed < 0.5 || state.time - a.at < skill.react || bot.seenAct === a.at + x.id * 1e-4) continue;
    bot.seenAct = a.at + x.id * 1e-4;
    // 이미 치켜든 느린 무기는 거두지 않고 맞바꾼다. 곧 쓰러질 만큼 다쳤을 때만 피한다.
    if (slow && u.act?.kind === 'swing' && !u.act.done && u.hp > u.maxHp * 0.25) return;
    const r = random(state), left = a.hitAt - state.time;
    // 빠른 칼은 보고 나서는 늦다. 이미 지나간 뒤라면 다음 것을 막을 채비를 한다.
    if (a.done) { if (r < skill.block * 0.6 && canBlock && a.step < armsOf(x).combo.length - 1) bot.dodgeAt = a.until + armsOf(x).windup + 0.12; return; }
    if (r < skill.dodge && u.stamina > 45 && free && ready(c, 'dodge')) roll(x, d);
    // 느린 공격은 보고 나서 막기를 들면 늘 튕겨내기가 된다. 사람처럼 가끔만 맞춘다. 느린 무기를 들었으면 막기보다 때리는 쪽을 고른다.
    else if (r < skill.dodge + skill.block * (left > 0.02 && left < HERO.parry ? 0.4 : slow ? 0.45 : 1) && canBlock) bot.dodgeAt = Math.max(a.hitAt, state.time) + 0.2;
    return;
  }
}
/** 지금 이 스킬이 얼마나 쓸모 있는가. 0 이하면 아껴 둔다. */
function worth(c: Ctx, id: SkillId, foe: Unit, d: number): number {
  const { state, u } = c, reeling = foe.act?.kind === 'stagger', open = reeling || (!!foe.act && foe.act.done), many = near(c, u.pos, 3.6, x => x.civId !== u.civId && hostile(x) && mayHurt(state, u.civId, x)).length;
  const weak = isBeast(foe.kind) || (foe.kind !== 'hero' && foe.kind !== 'chief' && foe.hp < foe.maxHp * 0.4);
  switch (id) {
    case 'dash': return d > 3 ? 2 : open ? 1 : 0;
    case 'pierce': return d > 3 ? 1.6 : open ? 1.4 : 0.3;
    case 'leap': return d > 4.5 || reeling ? 2 : 1;
    case 'hook': return d > 3.2 ? 2.2 : 0.5;
    case 'bash': case 'smash': return foe.blocking ? 3 : foe.act && !foe.act.done && foe.act.hitAt - state.time > 0.2 ? 1.8 : reeling ? 1.2 : weak ? -1 : 0.7;
    case 'cleave': return many > 1 ? 2.4 : foe.blocking ? 2.2 : 0.6;
    case 'whirl': return many > 1 ? 2.6 : open ? 1.5 : weak ? -1 : 0.4;
    case 'frenzy': return reeling ? 3 : open ? 1.8 : foe.blocking || weak ? -1 : 0.5;
    case 'quake': return many > 1 || foe.blocking ? 2.2 : open || d > 3 ? 1.4 : 0.4;
    case 'sweep': return foe.slow.until > state.time ? -1 : many > 1 || (foe.hero && foe.hero.sprint) ? 1.8 : 0.8;
    case 'roar': return u.hp < u.maxHp * 0.75 || many > 2 ? 2 : -1;
    case 'fan': return d < 9 || many > 1 ? 1.6 : 0.4;
    case 'backstep': return d < 4.5 ? 2.6 : d < 6 ? 1 : -1;
    case 'longshot': return d > 10 && !weak ? 1.8 : -1;
    case 'steady': return waitOf(u, state.time) < 1 && d > 7 ? 1.4 : -1;
    case 'butt': return d < 2 ? 2.6 : -1;
    case 'volley': return u.ammo > 0 && waitOf(u, state.time) > 1.6 ? 1.8 : -1;
    case 'reed': return reeling ? 2.6 : open ? 1.5 : weak ? 0.2 : 0.8;
    case 'wave': return reeling ? 2.8 : open || many > 1 ? 1.8 : foe.blocking || weak ? -1 : 0.6;
    case 'thorns': return reeling ? 2.4 : open ? 1.8 : foe.blocking || weak ? -1 : 0.7;
    case 'wheel': return many > 1 ? 2.6 : foe.act && !foe.act.done ? 1.4 : weak ? -1 : 0.6;
    case 'stump': return foe.slow.until > state.time ? 2.6 : open || foe.blocking ? 1.6 : 0.5;
    case 'grit': return u.hp < u.maxHp * 0.5 ? 2.8 : -1;
    case 'bell': return many > 1 ? 2.2 : foe.blocking || open ? 1.5 : 0.6;
    case 'crater': return foe.slow.until > state.time ? -1 : many > 1 ? 2.4 : 0.9;
    case 'string': return weak ? 0.4 : 1.5;
    case 'emberfall': return many > 1 ? 2.2 : foe.act || foe.draw > 0 || !foe.hero ? 1.4 : 0.6;
    case 'nail': return u.ammo < 1 || foe.slow.until > state.time ? -1 : d < 12 ? 1.8 : 0.8;
    case 'scatter': return u.ammo < 1 ? -1 : d < 4.5 ? 2.6 : 0.8;
    case 'stakes': case 'smoke': return foe.slow.until > state.time ? -1 : many > 1 || u.hp < u.maxHp * 0.6 ? 2 : 1;
    default: return 1;
  }
}
/** 형편에 맞는 스킬을 고른다. 쉬움은 드물게, 아무거나 쓴다. */
function castSkill(c: Ctx, foe: Unit, d: number): boolean {
  const { state, u, skill } = c, list = [0, 1, 2].map(i => skillAt(u, i)!);
  // 느린 무기의 스킬은 달아나며 쏘는 상대에게 거의 헛친다. 아껴 두고 쫓아가 때린다.
  const cast = skill.cast * (heavy(c) && foe.hero && armsOf(foe).range ? 0.3 : 1);
  if (u.act || random(state) > cast || (u.job === 'soldier' && !u.gear.weapon) || !ready(c, '*skill')) return false;
  let best = -1, bestScore = skill.charge ? 0.35 : -9;
  for (let slot = 0; slot < 3; slot++) {
    const id = list[slot], at = NEAR[id];
    if (!at || d < at[0] || d > at[1] || level(u) < SKILL_LEVEL[slot] || (u.ready[id] ?? 0) > state.time || u.stamina < SPECS[id].stamina + 12 || !ready(c, `skill:${slot}`)) continue;
    const score = (skill.charge ? worth(c, id, foe, d) : 0) + random(state) * 0.6;
    if (score > bestScore) { bestScore = score; best = slot; }
  }
  if (best < 0) return false;
  c.out.push({ type: 'skill', unitId: u.id, slot: best });
  return true;
}
/** 무기마다 싸우는 가락이 다르다: 몰아치기, 막고 기다리기, 물러나 거리 재기의 비중과 한 번 이어지는 초 */
const TEMPO: Record<string, { press: number; guard: number; back: number; hold: number }> = {
  blade: { press: 0.5, guard: 0.42, back: 0.3, hold: 1 }, spear: { press: 0.5, guard: 0.15, back: 0.35, hold: 1.4 },
  cleaver: { press: 0.62, guard: 0.13, back: 0.25, hold: 1.7 }, maul: { press: 0.5, guard: 0, back: 0.8, hold: 1.1 },
};
/** 이어서 때리기만 하지 않고, 몇 번 때린 뒤에는 막거나 물러나 틈을 본다. */
function mood(c: Ctx, foe: Unit): 'press' | 'guard' | 'back' {
  const { state, u, bot, skill } = c;
  // 쏘는 상대에게 틈을 주면 안 된다. 눈치챈 봇은 붙은 뒤 떨어지지 않고 몰아친다.
  if (skill.charge && foe.hero && armsOf(foe).range && u.stamina >= 20) return 'press';
  const open = foe.act?.kind === 'stagger' || (!!foe.act && foe.act.done && foe.act.until - state.time > 0.15), t = TEMPO[weaponOf(u)] ?? TEMPO.blade;
  // 짐승과 졸개 하나를 상대로는 재지 않는다. 상대가 비었으면 곧바로 몰아친다.
  if (bot.mood && open && bot.mood.kind !== 'press' && random(state) < skill.cast * 2) bot.mood = { kind: 'press', until: state.time + 0.9 };
  if (bot.mood && state.time < bot.mood.until) return bot.mood.kind;
  const keen = foe.hero || foe.kind === 'chief' ? 1 : 0.45, r = random(state), g = t.guard * keen * (skill.charge ? 1 : 0.6), b = t.back * keen * (u.stamina < 40 ? 1.8 : 1), after = bot.mood?.kind === 'press';
  const kind = after && r < g && u.stamina > 25 ? 'guard' : after && r < g + b ? 'back' : 'press';
  bot.mood = { kind, until: state.time + (kind === 'press' ? t.hold * (0.6 + random(state) * 0.8) : kind === 'guard' ? 0.45 + random(state) * 0.6 : 0.35 + random(state) * 0.45) };
  return kind;
}
/** 활과 총을 손수 겨눈다. 겨누는 솜씨만큼 어긋나고, 오래 겨눌수록 가까워진다. */
function sight(c: Ctx, foe: Unit, draw: number): { aim: Vec2; pitch: number } {
  const { state, u, bot, skill } = c, arms = armsOf(u), speed = arms.draw ? bowSpeed(Math.max(0.3, draw), arms.speed) : arms.toss?.speed ?? arms.speed!, best = lead(state, u.pos, EYE, foe, speed, skill.lead);
  if (!bot.sight || state.time > bot.sight.until) bot.sight = { yaw: (random(state) + random(state) - 1) * skill.sway, pitch: (random(state) + random(state) - 1) * skill.sway * 0.35, until: state.time + 0.7 };
  const yaw = Math.atan2(best.dir.x, best.dir.z) + bot.sight.yaw;
  return { aim: { x: Math.sin(yaw), z: Math.cos(yaw) }, pitch: best.pitch + bot.sight.pitch };
}
/** 거리를 벌리며 쏜다. 멀면 멈춰 겨누고, 가까우면 덜 당겨 빨리 쏜다. */
function shootOut(c: Ctx, foe: Unit, d: number, to: Vec2, side: Vec2): void {
  const { state, u, bot } = c, arms = armsOf(u), gun = weaponOf(u) === 'gun', far = !gun ? 14 : arms.pellets ? 6 : arms.fade ? Math.min(30, arms.fade.from * 0.75) : 20, wait = waitOf(u, state.time), loaded = !gun || canFire(u, state.time);
  if (d > far + 9) { walk(c, foe.pos, far + 4); return; }
  // 앞이 막혀 있으면 옆으로 비켜서 길을 연다.
  if (ready(c, 'line') && loaded && d > 4 && u.draw <= 0.02) {
    putOff(state, bot, 'line', 0.5);
    const end = previewShot(state, c.L, u, gun ? 1 : 0.9).end;
    if (end && ('node' in end || 'building' in end) && dist(end.at, u.pos) < d - 1.5) putOff(state, bot, 'blocked', 0.9);
  }
  // 가까운 바위 뒤로 가서 재는 동안 숙이고, 다 재면 서서 쏜다.
  const spot = gun && !arms.pellets && d > 8 && (d < far + 4) && ready(c, 'blocked') ? coverFrom(state, u.pos, foe.pos) : null;
  if (spot) {
    const off = dist(spot, u.pos), s = sight(c, foe, 1), shoot = loaded && (!arms.heat || heatOf(u, state.time) < arms.heat.most * 0.6), dir = off > 0.35 ? { x: (spot.x - u.pos.x) / off, z: (spot.z - u.pos.z) / off } : { x: 0, z: 0 };
    if (off <= 0.35 || wait > 0.6) { press(c, { attack: shoot && off <= 0.35, aiming: shoot && off <= 0.35, aim: s.aim, pitch: s.pitch, dir, sprint: off > 3 && !u.filling && u.stamina > 40 }); return; }
  }
  // 기관총은 거리를 잡고 멈춰서 쏜다.
  if (arms.brace && ready(c, 'blocked')) { const s = sight(c, foe, 1); press(c, { attack: d < far + 6, aiming: true, aim: s.aim, pitch: s.pitch, dir: d > far + 6 ? to : { x: 0, z: 0 } }); return; }
  const blocked = !ready(c, 'blocked'), hot = d < 6.5, calm = d > 8 && !hot && !blocked, back = d < (gun ? Math.min(9, far * 0.7) : 7.5) ? -1 : d > far ? 0.8 : 0;
  // 가까울수록 덜 당기고 놓는다. 가끔은 당긴 채 한 박자 늦춘다.
  if (!gun && u.draw <= 0.02) bot.pull = hot ? 0.45 + random(state) * 0.25 : 0.82 + random(state) * 0.18;
  const full = bot.pull ?? 0.9, attack = !blocked && (gun ? loaded && (!arms.heat || d < 8 || heatOf(u, state.time) < arms.heat.most * 0.6) && (!calm || (bot.sight !== undefined && state.time > bot.sight.until - 0.45)) : u.draw < full - 0.02);
  const s = sight(c, foe, gun ? 1 : full), pace = calm && !(gun && wait > 0.5) ? 0.35 : 0.9;
  // 총은 달리면 재지 못하므로 재는 동안에는 걸어서 물러난다.
  press(c, { attack, aiming: calm && (gun ? wait < 0.8 : true), aim: s.aim, pitch: calm ? s.pitch : 0, dir: { x: to.x * back + side.x * pace, z: to.z * back + side.z * pace }, sprint: d < 4.5 && u.stamina > 35 && !attack && !gun });
}
/** 투창을 던진다. 손에 남은 것이 없으면 가까이 떨어진 것부터 줍는다. 던지거나 주우러 가면 true */
function hurl(c: Ctx, foe: Unit, d: number, to: Vec2, side: Vec2): boolean {
  const { state, u, bot } = c;
  if (d < 4.8 || u.act) return !!u.act?.toss;
  if (spearsOf(u) <= 0) {
    const one = u.loose?.find(x => x.at && dist(x.at, u.pos) < 7);
    if (!one || d < 7) return false;
    walk(c, one.at!, 0.6, true, { aim: to }); return true;
  }
  if (d > 18 || !ready(c, 'blocked')) return false;
  if (ready(c, 'line')) { putOff(state, bot, 'line', 0.5); const end = previewShot(state, c.L, u).end; if (end && ('node' in end || 'building' in end) && dist(end.at, u.pos) < d - 1.5) { putOff(state, bot, 'blocked', 0.9); return false; } }
  const go = armsOf(foe).range || d > 14 ? 0.8 : 0, s = sight(c, foe, 1), set = bot.sight !== undefined && state.time > bot.sight.until - 0.45;
  press(c, { attack: set, aiming: true, aim: s.aim, pitch: s.pitch, dir: { x: side.x * 0.5 + to.x * go, z: side.z * 0.5 + to.z * go } });
  return true;
}
/** 한 상대와 싸운다. 거리를 재고, 막고, 피하고, 빈틈에 때린다. */
export function duel(c: Ctx, foe: Unit): void {
  const { state, u, bot } = c, kind = weaponOf(u), w = armsOf(u), dx = foe.pos.x - u.pos.x, dz = foe.pos.z - u.pos.z, d = length(dx, dz) || 1, to = { x: dx / d, z: dz / d };
  if (bot.foeId !== foe.id) { bot.foeId = foe.id; bot.mood = undefined; bot.sight = undefined; }
  const horse = horseOf(c);
  if (horse) return joust(c, horse, foe);
  const shell = foe.vehicleId === null ? null : vehicleOf(state, foe);
  if (plated(shell)) return crack(c, foe, shell);
  if (escapeDanger(c)) return;
  if (random(state) < 0.03) bot.side = bot.side === 1 ? -1 : 1;
  const s = bot.side ?? 1, side = { x: -to.z * s, z: to.x * s };
  if (u.hp < u.maxHp * 0.45 && u.potions > 0 && !u.act && d > 2.5 && ready(c, 'drink') && ready(c, '*drink')) c.out.push({ type: 'drink', unitId: u.id });
  react(c, foe);
  if (state.time < bot.dodgeAt) {
    const from = bot.guardId ? unitById(c.L, bot.guardId) : null, look = from ? { x: from.pos.x - u.pos.x, z: from.pos.z - u.pos.z } : to;
    press(c, { block: true, aim: look, dir: from ? { x: 0, z: 0 } : { x: side.x * 0.3 + to.x * (w.range ? 0 : 0.4), z: side.z * 0.3 + to.z * (w.range ? 0 : 0.4) } });
    return;
  }
  bot.guardId = null;
  // 수류탄은 뭉친 적이나 멀리서 쏘는 적에게 아껴 던진다.
  if (u.bombs && !u.act && d > 6 && d < 17 && ready(c, 'bomb') && (!!armsOf(foe).range || near(c, foe.pos, 4, x => x.civId === foe.civId).length > 1)) {
    putOff(state, bot, 'bomb', 9);
    if (random(state) < 0.7) { press(c, { aim: to, dir: { x: 0, z: 0 } }); c.out.push({ type: 'throw', unitId: u.id }); return; }
  }
  // 돌은 근접 무기나 맨손일 때, 달아나는 적을 붙잡거나 당기던 시위를 흐트러뜨리는 데만 쓴다.
  if (!w.range && !w.toss && !u.act && u.vehicleId === null && state.time >= (u.stoneAt ?? 0) && d > 5 && d < 15 && ready(c, 'stone')) {
    const v = velocityOf(state, foe), flees = v.x * to.x + v.z * to.z > 2.5;
    if (flees || foe.draw > 0.3) {
      putOff(state, bot, 'stone', 4);
      if (random(state) < 0.6) { press(c, { aim: to, dir: to }); c.out.push({ type: 'stone', unitId: u.id }); return; }
    }
  }
  if (castSkill(c, foe, d)) { press(c, { aim: to, dir: to }); return; }
  if (w.range) return shootOut(c, foe, d, to, side);
  if (w.toss && hurl(c, foe, d, to, side)) return;
  const reach = w.reach * 0.88;
  const slow = heavy(c), shooter = !!foe.hero && !!armsOf(foe).range;
  // 느린 무기는 달아나며 쏘는 상대를 걸어서는 못 잡는다. 굴러서 파고든다.
  if (slow && shooter && !u.act && d > w.reach + 0.8 && d < w.reach + 4.5 && u.stamina > 45 && ready(c, 'rush')) { putOff(state, bot, 'rush', 2); c.out.push({ type: 'dodge', unitId: u.id, dir: to }); return; }
  if (d > reach + 3) {
    // 겨누는 상대에게는 곧장 뛰지 않고 비스듬히 다가간다.
    const shot = shooter && d < 22;
    if (shot && c.skill.charge) { press(c, { aim: to, dir: { x: to.x + side.x * 0.7, z: to.z + side.z * 0.7 }, sprint: u.stamina > 25 }); return; }
    walk(c, foe.pos, reach, true, { aim: to }); return;
  }
  // 기력이 바닥나거나 여럿에게 몰리면 한 걸음 물러나 숨을 고른다.
  const pressed = u.stamina < 18 || (near(c, u.pos, 3.2, x => x.civId !== u.civId && !!x.act && !x.act.done && hostile(x)).length > 1 && u.hp < u.maxHp * 0.7), now = pressed ? 'back' : mood(c, foe);
  if (now === 'guard' && w.guard > 0) { press(c, { block: true, aim: to, dir: { x: side.x * 0.6 + to.x * (d > reach ? 0.5 : 0), z: side.z * 0.6 + to.z * (d > reach ? 0.5 : 0) } }); return; }
  // 창은 상대가 파고들지 못하게 창끝 거리를 지킨다.
  const least = kind === 'spear' ? Math.min(2.3, reach - 0.5) : slow ? reach * 0.75 : Math.min(1.3, reach * 0.5), go = now !== 'press' ? (d < reach + 1.4 ? -1 : 0) : d > (slow ? reach * 0.9 : reach) ? 1 : d < least ? -0.6 : 0, around = now !== 'press' ? 0.6 : 0.35;
  // 느린 무기는 내려칠 때쯤 상대가 있을 자리를 보고 내딛는 만큼 먼저 치켜든다. 너무 붙으면 상대가 옆으로 돌아 헛치므로 끝이 닿는 거리를 지킨다.
  const v = velocityOf(state, foe), hits = slow ? Math.min(d - 0.5, length(dx + v.x * w.windup, dz + v.z * w.windup) - w.through * 0.6 - 0.1) <= reach + 0.3 : d <= reach + 0.3;
  // 큰칼은 상대가 막거나 비틀거릴 때, 그리고 가끔 끝까지 힘을 모은다. 아니면 바로 내려친다.
  const swing = u.act?.kind === 'swing' && !u.act.done, hold = !w.charge || !swing || foe.blocking || foe.act?.kind === 'stagger' || Math.floor(u.act!.at * 20) % 5 === 0;
  press(c, { attack: now === 'press' && hits && hold, aim: slow ? { x: dx + v.x * 0.15, z: dz + v.z * 0.15 } : to, sprint: now === 'press' && d > reach + 1 && u.stamina > 40, dir: { x: to.x * go + side.x * around, z: to.z * go + side.z * around } });
}
/** 불리하면 화톳마루로 물러난다. */
export function shouldFlee(c: Ctx, foe: Unit): boolean {
  const { state, u } = c;
  if (state.time < (c.bot.fleeUntil ?? 0)) return true;
  const home = dist(u.pos, c.hall.pos) < 14, foes = near(c, u.pos, 14, x => x.civId !== u.civId && hostile(x) && mayHurt(state, x.civId, u) && (!x.mind || x.squadId !== null || isMilitia(x) || x.mind.mode !== 'rest'));
  if (!foes.length || home) return false;
  const odds = forceOf(state, ours(c, 16)) / (forceOf(state, foes.length > 3 ? foes.slice(0, 4) : foes) || 1);
  // 이미 거의 쓰러뜨렸으면 끝까지 싸운다.
  if (u.hp < u.maxHp * 0.28 ? foe.hp > foe.maxHp * 0.25 || foes.length > 1 : odds < 0.55) { c.bot.fleeUntil = state.time + 7; count(c.bot, 'fled'); return true; }
  return false;
}
export function flee(c: Ctx): void {
  if (escapeDanger(c)) return;
  if (walkTo(c, c.hall, 3, true)) { const foe = findFoe(c, 8); if (foe) duel(c, foe); else press(c); }
}

// ---------- 공방전 ----------

/** 지켜야 할 곳: 습격받거나 공격받는 우리 건물, 우리 땅에 들어온 적 */
/** 우리 건물을 때리는 적의 포. 맞는 건물 곁에 서 있어서는 막을 수 없으므로 포 쪽으로 나간다. 쉬움은 알아채지 못한다. */
const shelledBy = (c: Ctx, b: Building): Vehicle | null => (c.skill.charge > 0 ? nearest(c.state.vehicles, b.pos, 66, v => v.civId !== c.u.civId && v.rider !== null && !!GUNS[v.type]?.shell && c.state.time - (v.firedAt ?? -99) < 12) : null);
export function alarmAt(c: Ctx): Vec2 | null {
  const { state, u } = c, war = atWar(state);
  const hurt = nearest(c.L.buildings[u.civId], u.pos, 90, b => state.time - b.hurtAt < 6);
  if (hurt) return (shelledBy(c, hurt) ?? hurt).pos;
  for (const camp of state.camps) if (camp.raid?.civId === u.civId && state.time > camp.raid.goAt) {
    const b = state.buildings.find(x => x.id === camp.raid!.targetId), r = nearest(state.units, b?.pos ?? c.hall.pos, 35, x => alive(x) && x.mind?.mode === 'raid');
    if (b && r) return b.pos;
  }
  if (!war) return null;
  return nearest(state.units, c.hall.pos, 45, x => alive(x) && x.civId !== u.civId && !state.civs[x.civId].wild && mine(c, x.pos))?.pos ?? null;
}
/** 땅으로 이기기 직전인가. '전기'만 남았을 때부터 봉화대를 무너뜨려야 늦지 않는다. */
export const spreading = (x: Civ): boolean => x.landHold > 0 || x.told.includes('땅 가득') || x.told.includes('전기 없음');
/** 약하고 가까운 곳부터. 이길 만한 곳이 없으면 null */
export function pickTarget(c: Ctx): Building | null {
  const { state, u, skill } = c, wrecker = engineFor(c, null), team = state.units.filter(x => alive(x) && x.civId === u.civId && (x.kind !== 'villager' || (isMilitia(x) && c.civ.folk?.war === 'follow'))), strong = forceOf(state, team) + (wrecker ? (GUNS[wrecker.type] ? 130 : 50) : 0); // 포는 탑보다 멀리 쏜다.
  // 정복을 노리면 탈것이 갖춰진 뒤의 공방전에서는 봉화대를 두고 곧장 화톳마루로 간다.
  const crush = c.bot.aim === 'conquest' && state.siege.round >= 3 && !!wrecker;
  // 땅으로 이기기 직전인 문명은 봉화대를 무너뜨려야 멈춘다.
  const wide = state.civs.map(spreading);
  let best: Building | null = null, bestScore = Infinity;
  for (const b of state.buildings) {
    if (b.civId === u.civId || state.civs[b.civId].wild || isBarrier(b.type) || b.type === 'trap' || !ready(c, `storm:${b.id}`) || (b.type === 'hall' && state.siege.round < skill.hallRound)) continue;
    const guards = state.units.filter(x => alive(x) && x.civId === b.civId && dist(x.pos, b.pos) < 26);
    const towers = state.buildings.reduce((n, x) => n + (x.civId === b.civId && x.progress >= 1 && (x.type === 'tower' || x.type === 'slingtower' || x.type === 'hall') && dist(x.pos, b.pos) < 17 ? 28 * (1 + state.civs[b.civId].era * 0.4) : 0), 0);
    const guard = (guards.length ? forceOf(state, guards) : 0) + towers;
    // 포를 끌고 온 정복자는 화톳마루의 화살이 닿지 않는 데서 치므로, 지키는 힘이 더 세도 간다.
    if (guard * skill.courage > strong * (b.type === 'hall' && crush && GUNS[wrecker!.type] ? 4 : 1)) continue;
    // 승리를 앞둔 걸작과 별바라기터는 먼저 노린다. 정복을 노리면 화톳마루를 피하지 않는다.
    const last = (b.type === 'launchpad' && state.civs[b.civId].rocket?.go) || (b.type === 'wonder' && state.civs[b.civId].feastHold !== undefined);
    const worth = last ? -120 : isBig(b.type) ? (isWonder(b.type) ? -20 : -45) : b.type === 'outpost' ? (wide[b.civId] ? -55 : -6) : b.type === 'hall' ? (crush ? (GUNS[wrecker!.type] ? -190 : -110) : c.bot.aim === 'conquest' ? -60 : state.siege.round >= SIEGE.starts.length ? -10 : 20) - (b.hp < b.maxHp * 0.4 ? 40 : 0) : 14;
    const score = dist(b.pos, u.pos) * 0.45 + guard * 0.12 + worth - (b.id === c.bot.targetId ? 12 : 0);
    if (score < bestScore) { bestScore = score; best = b; }
  }
  return best;
}
/** 건물 곁에 붙어 때린다. */
export function storm(c: Ctx, b: Building): void {
  if (engage(c, b)) return;
  const { u } = c, w = armsOf(u), reach = Math.min(1.5, w.reach * 0.6);
  const wall = nearest(c.L.buildings.flat(), u.pos, 5, x => x.civId !== u.civId && isBarrier(x.type) && x.progress >= 1 && gap(x, u.pos) < 1.6 && (b.pos.x - u.pos.x) * (x.pos.x - u.pos.x) + (b.pos.z - u.pos.z) * (x.pos.z - u.pos.z) > 0);
  const hit = gap(b, u.pos) <= reach ? b : wall;
  if (!hit) { walkTo(c, b, reach, true); return; }
  const dx = hit.pos.x - u.pos.x, dz = hit.pos.z - u.pos.z, d = length(dx, dz) || 1;
  press(c, { attack: armsOf(u).range && u.draw >= 0.9 ? false : true, aim: { x: dx / d, z: dz / d }, dir: gap(hit, u.pos) > 0.9 ? { x: dx / d, z: dz / d } : { x: 0, z: 0 } });
}

/** 용병에게 내리는 명령. 이미 같은 명령이면 보내지 않는다. */
export function command(c: Ctx, order: Order): void {
  for (const s of c.state.squads) {
    if (s.civId !== c.u.civId) continue;
    const now = s.order, same = now.type === order.type && (!('at' in now) || !('at' in order) || dist(now.at, order.at) < 3);
    if (!same) c.out.push({ type: 'squadOrder', civId: c.u.civId, squadId: s.id, order });
  }
}
export const foeOf = (c: Ctx): Unit | null => unitById(c.L, c.bot.foeId);
/** 야영지에서 이만큼 떨어지면 무리가 깨지 않는다. */
export const campReach = (camp: Camp): number => (CAMPS[camp.level]?.wake ?? 10) + 3;
