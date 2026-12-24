import { count, may, mine, press, putOff, ready, walk, walkTo, type Ctx } from './bot-body';
import { BODY, CAMPS, HERO, SIEGE } from './config';
import { isBeast, NPCS, SKILL_LEVEL, SKILLS as SPECS, skillsFor, WEAPONS } from './items';
import { atWar, mayHurt } from './law';
import { hostile, unitById } from './npc';
import { gap, isBarrier } from './shape';
import { damageOf, guardOf, level, weaponOf } from './stats';
import type { Building, Camp, GameState, Order, SkillId, Unit, Vec2, Vehicle } from './types';
import { dist, length, nearest, random } from './util';
import { ramTarget } from './vehicle';

// ---------- 힘 재기 ----------

const alive = (u: Unit): boolean => u.activity !== 'down';
/** 1초에 줄 수 있는 피해 */
function dps(state: GameState, u: Unit): number {
  if (u.kind !== 'hero') return damageOf(state, u) / NPCS[u.kind].total;
  const w = WEAPONS[weaponOf(u)];
  return (damageOf(state, u) * w.combo.reduce((a, b) => a + b, 0)) / w.combo.length / (w.total + (w.reload ?? 0));
}
const tough = (u: Unit): number => u.hp / (1 - guardOf(u));
/** 무리의 힘. 한꺼번에 때리는 피해와 버티는 체력을 함께 본다. */
export const forceOf = (state: GameState, us: Unit[]): number => Math.sqrt(us.reduce((n, u) => n + dps(state, u), 0) * us.reduce((n, u) => n + tough(u), 0));
const near = (c: Ctx, at: Vec2, range: number, ok: (u: Unit) => boolean): Unit[] => c.state.units.filter(u => alive(u) && dist(u.pos, at) < range && ok(u));
const ours = (c: Ctx, range = 25): Unit[] => near(c, c.u.pos, range, u => u.civId === c.u.civId);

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
const NEAR: Partial<Record<SkillId, [number, number]>> = { dash: [2, 6], bash: [0, 2.1], whirl: [0, 2.6], pierce: [0, 4.8], sweep: [0, 3.4], leap: [4, 7.5], cleave: [0, 2.6], hook: [2.5, 4.8], frenzy: [0, 3], smash: [0, 3], quake: [0, 6], roar: [0, 5], fan: [0, 16], backstep: [0, 7], longshot: [8, 26], steady: [6, 30], butt: [0, 2], volley: [4, 40], flask: [3, 13] };

/** 지금 상대해야 할 적. 덤벼드는 야만인과 짐승, 다칠 수 있는 자리의 다른 문명 */
export function findFoe(c: Ctx, range: number): Unit | null {
  const { state, u, bot } = c;
  let best: Unit | null = null, bestScore = Infinity;
  for (const foe of state.units) {
    if (foe.civId === u.civId || !alive(foe) || !hostile(foe) || !mayHurt(state, u.civId, foe)) continue;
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
/** 휘두르는 것을 보고, 반응 시간이 지난 뒤에 한 번만 피할지 막을지 정한다. */
function react(c: Ctx, foe: Unit): void {
  const { state, u, bot, skill } = c;
  for (const x of state.units) {
    const a = x.act;
    if (!a || a.done || (a.kind !== 'swing' && a.kind !== 'skill') || x.civId === u.civId || !alive(x)) continue;
    const d = dist(x.pos, u.pos), aimed = (a.dir.x * (u.pos.x - x.pos.x) + a.dir.z * (u.pos.z - x.pos.z)) / (d || 1);
    if (d > (WEAPONS[weaponOf(x)].range ? 16 : 4.6) || aimed < 0.5 || state.time - a.at < skill.react || bot.seenAct === a.at + x.id * 1e-4) continue;
    bot.seenAct = a.at + x.id * 1e-4;
    const r = random(state), to = { x: (foe.pos.x - u.pos.x) / (d || 1), z: (foe.pos.z - u.pos.z) / (d || 1) }, side = bot.side ?? 1;
    if (r < skill.dodge && u.stamina > 45 && (!u.act || u.act.kind === 'swing') && ready(c, 'dodge')) c.out.push({ type: 'dodge', unitId: u.id, dir: random(state) < 0.6 ? { x: -to.z * side, z: to.x * side } : { x: -to.x, z: -to.z } });
    else if (r < skill.dodge + skill.block && WEAPONS[weaponOf(u)].guard > 0 && u.stamina > 25) bot.dodgeAt = Math.max(a.hitAt, state.time) + 0.2;
    return;
  }
}
function castSkill(c: Ctx, d: number): boolean {
  const { state, u, skill } = c, list = skillsFor(u.job, weaponOf(u));
  if (u.act || random(state) > skill.cast) return false;
  for (const slot of [2, 1, 0]) {
    const id = list[slot], at = NEAR[id];
    if (!at || d < at[0] || d > at[1] || level(u) < SKILL_LEVEL[slot] || (u.ready[id] ?? 0) > state.time || u.stamina < SPECS[id].stamina + 12 || !ready(c, `skill:${slot}`) || !ready(c, '*skill')) continue;
    if (u.job === 'soldier' && !u.gear.weapon) continue;
    c.out.push({ type: 'skill', unitId: u.id, slot });
    return true;
  }
  return false;
}
/** 한 상대와 싸운다. 거리를 재고, 막고, 피하고, 빈틈에 때린다. */
export function duel(c: Ctx, foe: Unit): void {
  const { state, u, bot } = c, kind = weaponOf(u), w = WEAPONS[kind], dx = foe.pos.x - u.pos.x, dz = foe.pos.z - u.pos.z, d = length(dx, dz) || 1, to = { x: dx / d, z: dz / d };
  bot.foeId = foe.id;
  if (escapeDanger(c)) return;
  if (random(state) < 0.03) bot.side = bot.side === 1 ? -1 : 1;
  const s = bot.side ?? 1, side = { x: -to.z * s, z: to.x * s };
  if (u.hp < u.maxHp * 0.45 && u.potions > 0 && !u.act && d > 2.5 && ready(c, 'drink') && ready(c, '*drink')) c.out.push({ type: 'drink', unitId: u.id });
  react(c, foe);
  if (state.time < bot.dodgeAt) { press(c, { block: true, aim: to, dir: { x: side.x * 0.3, z: side.z * 0.3 } }); return; }
  if (castSkill(c, d)) { press(c, { aim: to, dir: to }); return; }
  if (w.range) {
    // 거리를 벌리며 쏜다. 활은 거의 끝까지 당겼다가 놓고, 총은 재는 동안 물러난다.
    const far = kind === 'gun' ? 16 : 13, back = d < 7 ? -1 : d > far + 5 ? 1 : 0;
    if (d > far + 8) { walk(c, foe.pos, far); return; }
    const attack = kind === 'bow' ? u.draw < 0.9 : u.reloadAt <= state.time;
    press(c, { attack, aim: to, dir: { x: to.x * back + side.x * 0.6, z: to.z * back + side.z * 0.6 }, sprint: d < 4 && u.stamina > 30 && !attack });
    return;
  }
  const reach = w.reach * 0.88;
  if (d > reach + 3) { walk(c, foe.pos, reach, true, { aim: to }); return; }
  // 기력이 바닥나거나 여럿에게 몰리면 한 걸음 물러나 숨을 고른다.
  const pressed = u.stamina < 18 || (near(c, u.pos, 3.2, x => x.civId !== u.civId && !!x.act && !x.act.done && hostile(x)).length > 1 && u.hp < u.maxHp * 0.7);
  const go = pressed ? -1 : d > reach ? 1 : d < Math.min(1.3, reach * 0.5) ? -0.6 : 0;
  press(c, { attack: !pressed && d <= reach + 0.3, aim: to, sprint: d > reach + 1 && u.stamina > 40, dir: { x: to.x * go + side.x * 0.35, z: to.z * go + side.z * 0.35 } });
}
/** 불리하면 화톳마루로 물러난다. */
export function shouldFlee(c: Ctx, foe: Unit): boolean {
  const { state, u } = c;
  if (state.time < (c.bot.fleeUntil ?? 0)) return true;
  const home = dist(u.pos, c.hall.pos) < 14, foes = near(c, u.pos, 14, x => x.civId !== u.civId && hostile(x) && mayHurt(state, x.civId, u) && (!x.mind || x.mind.mode !== 'rest'));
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
export function alarmAt(c: Ctx): Vec2 | null {
  const { state, u } = c, war = atWar(state);
  const hurt = nearest(c.L.buildings[u.civId], u.pos, 90, b => state.time - b.hurtAt < 6);
  if (hurt) return hurt.pos;
  for (const camp of state.camps) if (camp.raid?.civId === u.civId && state.time > camp.raid.goAt) {
    const b = state.buildings.find(x => x.id === camp.raid!.targetId), r = nearest(state.units, b?.pos ?? c.hall.pos, 35, x => alive(x) && x.mind?.mode === 'raid');
    if (b && r) return b.pos;
  }
  if (!war) return null;
  return nearest(state.units, c.hall.pos, 45, x => alive(x) && x.civId !== u.civId && !state.civs[x.civId].wild && mine(c, x.pos))?.pos ?? null;
}
/** 약하고 가까운 곳부터. 이길 만한 곳이 없으면 null */
export function pickTarget(c: Ctx): Building | null {
  const { state, u, skill } = c, team = state.units.filter(x => alive(x) && x.civId === u.civId), strong = forceOf(state, team) + (ready(c, 'ram') && ramOf(c) ? 50 : 0);
  let best: Building | null = null, bestScore = Infinity;
  for (const b of state.buildings) {
    if (b.civId === u.civId || state.civs[b.civId].wild || isBarrier(b.type) || b.type === 'trap' || !ready(c, `storm:${b.id}`) || (b.type === 'hall' && state.siege.round < skill.hallRound)) continue;
    const guards = state.units.filter(x => alive(x) && x.civId === b.civId && dist(x.pos, b.pos) < 26);
    const towers = state.buildings.reduce((n, x) => n + (x.civId === b.civId && x.progress >= 1 && (x.type === 'tower' || x.type === 'slingtower' || x.type === 'hall') && dist(x.pos, b.pos) < 17 ? 28 * (1 + state.civs[b.civId].era * 0.4) : 0), 0);
    const guard = (guards.length ? forceOf(state, guards) : 0) + towers;
    if (guard * skill.courage > strong) continue;
    // 승리를 앞둔 걸작과 별바라기터는 먼저 노린다. 정복을 노리면 화톳마루를 피하지 않는다.
    const worth = b.type === 'wonder' || b.type === 'observatory' ? -45 : b.type === 'outpost' ? -6 : b.type === 'hall' ? (c.bot.aim === 'conquest' ? -60 : state.siege.round >= SIEGE.starts.length ? -10 : 20) : 14;
    const score = dist(b.pos, u.pos) * 0.45 + guard * 0.12 + worth - (b.id === c.bot.targetId ? 12 : 0);
    if (score < bestScore) { bestScore = score; best = b; }
  }
  return best;
}
/** 우리 충차. 타고 있거나, 비어 있고 다가갈 만한 것 */
const ramOf = (c: Ctx): Vehicle | null => nearest(c.state.vehicles, c.u.pos, 45, v => v.civId === c.u.civId && v.type === 'ram' && (v.rider === c.u.id || (v.rider === null && v.hp > v.maxHp * 0.25)));
/** 충차가 있으면 타고 간다. 앞머리에 상대 건물이 닿으면 들이받는다. */
function driveRam(c: Ctx, b: Building): boolean {
  const { u, state, bot } = c, v = ready(c, 'ram') && !u.carry ? ramOf(c) : null;
  if (!v) return false;
  if (v.rider !== u.id) {
    if (!may(c, { type: 'ride', unitId: u.id })) return false;
    if (dist(v.pos, u.pos) < 3.4) { press(c); c.out.push({ type: 'ride', unitId: u.id }); bot.ramAt = { ...v.pos, time: state.time }; } else walk(c, v.pos, 3.2, true);
    return true;
  }
  // 끼어서 나아가지도 때리지도 못하면 버리고 걸어간다.
  if (!bot.ramAt || dist(bot.ramAt, v.pos) > 1.5 || v.strikeAt !== undefined) bot.ramAt = { ...v.pos, time: state.time };
  else if (state.time - bot.ramAt.time > 14) { putOff(state, bot, 'ram', 90); count(bot, 'ramstuck'); press(c); c.out.push({ type: 'ride', unitId: u.id }); return true; }
  const hit = ramTarget(c.L, v), near = gap(b, v.pos) < 6, d = dist(b.pos, v.pos) || 1;
  if (hit && state.civs[hit.civId]) press(c, { attack: true, dir: hit === b ? { x: 0, z: 0 } : { x: (b.pos.x - v.pos.x) / d, z: (b.pos.z - v.pos.z) / d } });
  else if (near) press(c, { dir: { x: (b.pos.x - v.pos.x) / d, z: (b.pos.z - v.pos.z) / d } });
  else walk(c, b.pos, 1);
  return true;
}
/** 건물 곁에 붙어 때린다. */
export function storm(c: Ctx, b: Building): void {
  if (driveRam(c, b)) return;
  const { u } = c, w = WEAPONS[weaponOf(u)], reach = Math.min(1.5, w.reach * 0.6);
  const wall = nearest(c.L.buildings.flat(), u.pos, 5, x => x.civId !== u.civId && isBarrier(x.type) && x.progress >= 1 && gap(x, u.pos) < 1.6 && (b.pos.x - u.pos.x) * (x.pos.x - u.pos.x) + (b.pos.z - u.pos.z) * (x.pos.z - u.pos.z) > 0);
  const hit = gap(b, u.pos) <= reach ? b : wall;
  if (!hit) { walkTo(c, b, reach, true); return; }
  const dx = hit.pos.x - u.pos.x, dz = hit.pos.z - u.pos.z, d = length(dx, dz) || 1;
  press(c, { attack: WEAPONS[weaponOf(u)].range && u.draw >= 0.9 ? false : true, aim: { x: dx / d, z: dz / d }, dir: gap(hit, u.pos) > 0.9 ? { x: dx / d, z: dz / d } : { x: 0, z: 0 } });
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
