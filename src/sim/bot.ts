import { count, press, putOff, ready, SKILLS, walk, walkTo, type Ctx } from './bot-body';
import { alarmAt, canClear, command, duel, findFoe, flee, pickTarget, shouldFlee, spreading, storm } from './bot-fight';
import { gunLine, LINE, manGuns } from './bot-gun';
import { crowded, engineFor, getOff, horseOf, ladenBy, march } from './bot-ride';
import { changeJob, choose, chores, perform, setGoal, shun } from './bot-plan';
import { SIEGE } from './config';
import { atWar } from './law';
import { gap } from './shape';
import type { Lookup } from './lookup';
import type { Command, GameState, Unit } from './types';
import { dist, nearest, random } from './util';
import { vehicleOf } from './vehicle';
import { baseOf } from './rides';

export { botHeard } from './bot-body';

/**
 * 상대 문명의 캐릭터를 조종한다. 사람과 똑같이 Command만 내보낼 수 있다.
 * 급한 순서: 물러나기, 싸우기, 지키기와 쳐들어가기, 살림. 거절당한 명령은 botHeard가 듣고 한동안 미룬다.
 */
export function thinkBot(state: GameState, L: Lookup, u: Unit): Command[] {
  const bot = u.bot!, hall = L.halls[u.civId];
  if (state.time < bot.thinkAt || !hall) return [];
  const skill = SKILLS[state.difficulty], c: Ctx = { state, L, u, bot, civ: state.civs[u.civId], skill, hall, out: [] };
  bot.thinkAt = state.time + skill.tick;
  if ((bot.tally?.deaths ?? 0) !== u.deaths) fallen(c);
  if (state.time >= (bot.later?.chores ?? 0)) { putOff(state, bot, 'chores', 1); chores(c); }
  if (state.mode !== 'match') { const foe = findFoe(c, 200); if (foe) duel(c, foe); else press(c); return c.out; }

  if (u.vehicleId !== null && !horseOf(c)) { // 충차를 모는 동안에는 곁의 적을 용병에게 맡긴다. 투석기는 적이 붙으면 버리고 싸운다.
    const ride = vehicleOf(state, u), type = ride && baseOf(ride.type);
    if ((type === 'catapult' || type === 'cannon') && crowded(c)) { putOff(state, bot, type, type === 'cannon' ? 3 : 6); getOff(c); return c.out; }
    if (manGuns(c, atWar(state) ? alarmAt(c) : null)) return c.out;
    if (type === 'armoured') { getOff(c); return c.out; }
    if ((!atWar(state) && !marching(c)) || !war(c)) getOff(c);
    return c.out;
  }
  // 지키러 와서 잡은 상대는 큰 건물을 돌아가느라 조금 멀어져도 잊지 않는다. 잊으면 돌아가다 되돌아오기를 되풀이한다.
  const camping = bot.goal === 'camp', hunting = bot.goal === 'hunt', shot = state.time - u.foughtAt < 2.5 && state.time - u.hurtAt < 2.5, seen = findFoe(c, bot.goal === 'defend' && bot.foeId ? 38 : camping || shot || bot.goal === 'defend' ? 24 : 12);
  // 포를 세워 두었으면 그 곁까지 온 적만 상대한다. 쫓아가면 화톳마루의 화살 밑으로 끌려간다.
  const line = atWar(state) ? gunLine(c) : null, foe = seen && line && dist(seen.pos, line.pos) > LINE.hold ? null : seen;
  if (state.time < (bot.fleeUntil ?? 0) || (foe && shouldFlee(c, foe))) { command(c, { type: 'follow', unitId: u.id }); flee(c); shun(c); drop(c); return c.out; }
  if (foe) { command(c, camping || dist(u.pos, hall.pos) > 30 ? { type: 'follow', unitId: u.id } : { type: 'auto' }); duel(c, foe); bot.markAt = state.time; return c.out; }
  bot.foeId = null;
  if (war(c)) return c.out;
  if (bot.goal === 'attack' || bot.goal === 'defend') bot.goal = '';
  command(c, camping ? { type: 'follow', unitId: u.id } : { type: 'auto' });
  if (camping || hunting) { if (chase(c)) finish(c); return c.out; }

  if (state.time < bot.restUntil) { press(c); return c.out; }
  if (!bot.goal) { if (state.time < bot.planAt) { press(c); return c.out; } choose(c); if (!bot.goal) { press(c); return c.out; } }
  if (bot.goal as string === 'camp' || bot.goal as string === 'hunt') return c.out;
  if (perform(c)) finish(c); else watch(c);
  return c.out;
}
/** 일을 하나 마치고 잠깐 숨을 돌린다. 쉬움은 더 오래 쉰다. */
function finish(c: Ctx): void {
  const { bot, state } = c, key = `${bot.goal}:${bot.targetId ?? bot.kind}`;
  count(bot, `did:${bot.goal}`);
  // 시작하자마자 끝나는 일이 되풀이되면 헛도는 것이다. 한동안 다른 일을 한다.
  bot.spin = state.time - (bot.beganAt ?? 0) < 0.3 && bot.spinKey === key ? (bot.spin ?? 0) + 1 : 0; bot.spinKey = key;
  if (bot.spin > 3) { bot.spin = 0; count(bot, 'spun'); putOff(state, bot, `site:${bot.targetId}`, 40); putOff(state, bot, `want:${bot.want}`, 40); }
  c.bot.goal = ''; c.bot.restUntil = c.state.time + random(c.state) * c.skill.pause;
}
const drop = (c: Ctx): void => { c.bot.goal = ''; c.bot.targetId = null; };
/** 쓰러졌다 일어났다. 진 야영지는 한동안 피한다. */
function fallen(c: Ctx): void {
  const { bot, u, state } = c;
  bot.tally = { ...bot.tally, deaths: u.deaths };
  if (bot.goal === 'camp' && bot.targetId !== null) putOff(state, bot, `camp:${bot.targetId}`, 420);
  if (bot.goal === 'attack' || bot.goal === 'defend' || atWar(state)) {
    // 같은 공방전에서 거듭 쓰러지면 점점 오래 쉬고, 진 곳은 다시 넘보지 않는다.
    const round = state.siege.round, falls = bot.tally.round === round ? (bot.tally.falls ?? 0) + 1 : 1;
    bot.tally = { ...bot.tally, round, falls }; bot.warAt = state.time + 40 * falls;
    if (bot.goal === 'attack' && bot.targetId !== null) putOff(state, bot, `storm:${bot.targetId}`, 60 + 60 * falls);
  }
  bot.fleeUntil = 0; drop(c);
}
/** 일이 나아가지 않으면 그만두고, 같은 것을 한동안 피한다. */
function watch(c: Ctx): void {
  const { state, u, bot } = c, b = state.buildings.find(x => x.id === bot.targetId), n = state.nodes.find(x => x.id === bot.targetId), r = state.relics.find(x => x.id === bot.targetId);
  // 다가가면 커지고, 도착한 뒤에는 일이 나아갈 때 커지는 값
  const way = b ? -gap(b, u.pos) : bot.goal === 'store' ? -Math.min(99, ...c.L.stores[u.civId].map(x => gap(x, u.pos))) : bot.at ? -dist(bot.at, u.pos) : 0;
  const done = (n ? (u.carry?.amount ?? 0) : 0) + (r ? r.progress * 10 : 0) + (b ? b.progress * 100 + (b.upgrade ?? 0) * 100 + (b.hp / b.maxHp) * 30 + Object.values(b.delivered).reduce((x, y) => x + y, 0) * 0.2 : 0) + (bot.goal === 'warm' ? u.warmth : 0) + (bot.goal === 'refine' ? c.civ.deeds.refined : 0) + c.civ.observation * 1000 + (c.civ.rocket ? c.civ.rocket.parts * 100 + c.civ.rocket.work : 0) + (c.civ.yard ? c.civ.yard.day * 100 + c.civ.yard.done : 0);
  const mark = Math.min(-0, way) + done * 3;
  if (mark > (bot.mark ?? -1e9) + 0.25) { bot.mark = mark; bot.markAt = state.time; return; }
  if (state.time - (bot.markAt ?? state.time) < (bot.goal === 'refine' || bot.goal === 'observe' || bot.goal === 'warm' ? 30 : 12)) return;
  const kind = n ? 'node' : r ? 'relic' : b ? 'site' : '';
  if (kind) putOff(state, bot, `${kind}:${bot.targetId}`, 60);
  count(bot, 'gaveup'); count(bot, `gaveup:${bot.goal}`);
  u.nav = null; drop(c);
}
/** 야영지나 사냥감을 쫓는다. 끝났으면 true */
function chase(c: Ctx): boolean {
  const { state, u, bot } = c;
  if (state.time - (bot.markAt ?? 0) > (bot.goal === 'camp' ? 75 : 30)) { putOff(state, bot, bot.goal === 'camp' ? `camp:${bot.targetId}` : 'hunt', 90); count(bot, `gaveup:${bot.goal}`); drop(c); return false; }
  if (bot.goal === 'hunt') {
    const prey = state.units.find(x => x.id === bot.targetId);
    if (prey && prey.activity !== 'down') { duel(c, prey); return false; }
    const meat = nearest(state.nodes, u.pos, 14, n => n.kind === 'meat');
    if (meat) { setGoal(c, 'gather', 'meat', meat.id, meat.pos); bot.tally = { ...bot.tally, aimFor: 20 }; return false; }
    return true;
  }
  const camp = state.camps.find(x => x.id === bot.targetId);
  if (!camp || camp.cleared) return true;
  // 가는 길에 화톳마루를 지나면 전사가 된다. 다쳤거나 힘에 부치면 그만둔다.
  changeJob(c, 'soldier');
  if (u.hp < u.maxHp * 0.55 || !canClear(c, camp)) { putOff(state, bot, `camp:${camp.id}`, 60); return true; }
  walk(c, camp.pos, 2);
  return false;
}
/** 우리의 마지막 버티기가 흐르고 있는가. 그동안에는 쳐들어가지 않고 그 건물 곁을 지킨다. */
const lastStand = (c: Ctx): boolean => !!c.civ.rocket?.go || c.civ.feastHold !== undefined;
/** 문화와 과학을 노리면 공방전에도 큰 건축에 매달린다. 남이 승리를 눈앞에 두었을 때만 막으러 나선다. */
const homebody = (c: Ctx): boolean => c.civ.era >= 2 && (c.bot.aim === 'science' || c.bot.aim === 'culture') && !c.state.civs.some(x => x.id !== c.civ.id && (x.rocket?.go || x.feastHold !== undefined || spreading(x)));
/** 정복을 노리면 예고가 뜬 동안 충차나 투석기를 끌고 먼저 나선다. */
const marching = (c: Ctx): boolean => c.state.siege.phase === 'warning' && c.bot.aim === 'conquest' && c.state.siege.round >= 3 && !lastStand(c) && !!engineFor(c, null);
function keepWatch(c: Ctx): boolean {
  const spot = c.L.buildings[c.u.civId].find(b => b.type === (c.civ.rocket?.go ? 'launchpad' : 'wonder') && b.progress >= 1);
  if (!spot) return false;
  command(c, { type: 'guard', at: { ...spot.pos } });
  if (walkTo(c, spot, 4)) press(c);
  return true;
}
/** 정복을 노리면 조금 다쳤다고 먼 집까지 돌아가지 않는다. 데려온 이들이 남아 있으면 싸움터에서 물러나 숨만 고르고 다시 친다. */
const BREATHER = { far: 90, crew: 2, foe: 38, left: 60 };
function breather(c: Ctx): boolean {
  const { state, u, bot, hall } = c;
  if (bot.aim !== 'conquest' || dist(u.pos, hall.pos) < BREATHER.far || state.siege.until - state.time < BREATHER.left || c.L.units[u.civId].filter(x => x !== u && x.activity !== 'down' && x.kind !== 'villager' && dist(x.pos, u.pos) < 60).length < BREATHER.crew) return false;
  command(c, { type: 'follow', unitId: u.id });
  if (state.units.some(x => x.civId !== u.civId && !state.civs[x.civId].wild && x.activity !== 'down' && dist(x.pos, u.pos) < BREATHER.foe)) walk(c, hall.pos, 5, true); else press(c);
  return true;
}
/** 습격과 공방전. 지키거나 쳐들어가는 중이면 true */
function war(c: Ctx): boolean {
  const { state, u, bot, skill } = c, { phase, until, round } = state.siege, alarm = alarmAt(c);
  if (alarm && (u.vehicleId === null || horseOf(c)) && dist(alarm, u.pos) < 95 && ready(c, 'alarm')) {
    if (bot.goal !== 'defend') setGoal(c, 'defend');
    changeJob(c, 'soldier');
    if (phase === 'active' && manGuns(c, alarm)) return true;
    command(c, phase === 'active' ? { type: 'guard', at: alarm } : { type: 'auto' });
    if (walk(c, alarm, 5, true)) { press(c); if (state.time - (bot.markAt ?? 0) > 10) { putOff(state, bot, 'alarm', 15); bot.goal = ''; return false; } } else if (dist(alarm, u.pos) > 8) bot.markAt = state.time;
    return true;
  }
  if (marching(c)) {
    const target = pickTarget(c);
    if (target && march(c, target)) { changeJob(c, 'soldier'); command(c, { type: 'follow', unitId: u.id }); return true; }
  }
  if (phase === 'warning' && until - state.time < 12) {
    // 시작하기 전에 돌아와 채비한다.
    if (u.carry) return false;
    changeJob(c, 'soldier');
    if (walkTo(c, c.hall, 4)) press(c);
    return true;
  }
  if (phase !== 'active' || state.time < (bot.warAt ?? 0) || until - state.time < 25 || round > SIEGE.starts.length) return false;
  const now = bot.goal === 'attack' ? state.buildings.find(b => b.id === bot.targetId) : null;
  if (now && u.hp > u.maxHp * 0.45 && state.time - (bot.markAt ?? 0) < 60) {
    if (dist(now.pos, u.pos) > 12 || state.time - now.hurtAt < 3) bot.markAt = state.time;
    command(c, dist(u.pos, now.pos) < 24 ? { type: 'attack', at: { ...now.pos } } : { type: 'follow', unitId: u.id });
    storm(c, now);
    return true;
  }
  if (u.hp < u.maxHp * 0.75) { if (breather(c)) return true; bot.warAt = state.time + 12; return false; }
  if (ladenBy(c)) { if (bot.goal !== 'store') setGoal(c, 'store'); return false; }
  if (homebody(c)) { bot.warAt = state.time + 15; command(c, { type: 'auto' }); return false; }
  const target = pickTarget(c);
  if (!target) { bot.warAt = state.time + (skill.pause > 1 ? 40 : 20); return false; }
  if (lastStand(c)) { bot.warAt = state.time + 5; return keepWatch(c); }
  setGoal(c, 'attack', target.type, target.id, target.pos); count(bot, 'sorties');
  return true;
}
