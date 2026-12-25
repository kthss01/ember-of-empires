import { CAMPS, FOLK, FOLK_WARS, FOLK_WORKS, HERO, STAGES } from './config';
import { buildProblem, standBy, taskFor, tasksOf, workOn } from './build';
import { atWar, ownerAt } from './law';
import type { Lookup } from './lookup';
import { isMilitia, mercCount, mercMove } from './merc';
import { face, goTo, goToBuilding } from './move';
import { hostile, makeNpc, mindOf } from './npc';
import { gap } from './shape';
import { folkGather, maxHpOf } from './stats';
import { crowdLimit, folkLimit } from './territory';
import type { Building, Command, GameState, ResourceKind, ResourceNode, Unit, Vec2 } from './types';
import { dist, nearest, random } from './util';

// 주민. 평소에는 우리 땅에서 흔한 자원을 캐고 플레이어가 시작한 공사를 거들고, 전쟁을 알리는 종이 울리면 무기를 들고 민병이 된다.
// 민병의 싸움은 merc.ts가 용병과 함께 맡는다.
// 주인공이 할 일을 빼앗지 않게 수, 솜씨, 할 수 있는 일을 모두 좁혀 둔다(docs/15-npc.md).

const alive = (u: Unit): boolean => u.kind === 'villager' && u.activity !== 'down';
export const folkOf = (state: GameState, civId: number): Unit[] => state.units.filter(u => u.civId === civId && alive(u));

// ---------- 수 ----------

/** 처음 주민을 불러 모은다. */
export function settle(state: GameState): void {
  for (const c of state.civs) if (!c.wild) {
    c.folk = { work: 'even', war: 'guard', nextAt: FOLK.back };
    for (let i = 0; i < FOLK.first; i++) arrive(state, c.id, i);
  }
}
/** 화톳마루나 살림집 문간에 한 명이 나온다. */
function arrive(state: GameState, civId: number, i: number): void {
  const homes = state.buildings.filter(b => b.civId === civId && b.progress >= 1 && b.hp > 0 && (b.type === 'hall' || b.type === 'house'));
  if (!homes.length) return;
  const b = homes[i % homes.length], u = makeNpc(state, civId, 'villager', standBy(b, i * 3 + 1, 1.2));
  u.job = 'gatherer'; dress(state, u);
}
/** 시대에 맞는 옷과 연장으로 갈아입는다. */
function dress(state: GameState, u: Unit): void {
  u.garb = state.civs[u.civId].era;
  const max = maxHpOf(state, u);
  if (max !== u.maxHp) { u.hp *= max / u.maxHp; u.maxHp = max; }
}
/** 빈자리를 채운다 (1초에 한 번). 쓰러진 사람의 자리도 여기서 하나씩 돌아온다. 공방전에서 쓰러지면 그 공방전이 끝난 뒤에 온다. */
export function stepFolk(state: GameState): void {
  for (const c of state.civs) {
    if (!c.folk) continue;
    const mine = folkOf(state, c.id);
    for (const u of mine) dress(state, u);
    if (atWar(state) || mine.length >= folkLimit(state, c.id) || mine.length + mercCount(state, c.id) >= crowdLimit(state)) c.folk.nextAt = state.time + FOLK.back;
    else if (state.time >= c.folk.nextAt) { arrive(state, c.id, mine.length); c.folk.nextAt = state.time + FOLK.back; }
  }
}

// ---------- 명령 ----------

/** 주민에게 내리는 명령. 다루지 않는 명령이면 undefined */
export function folkCommand(state: GameState, cmd: Command): string | null | undefined {
  if (cmd.type !== 'folkWork' && cmd.type !== 'folkWar') return undefined;
  const folk = state.civs[cmd.civId].folk;
  if (!folk) return '주민이 없는 판입니다';
  if (cmd.type === 'folkWork') {
    if (!FOLK_WORKS[cmd.work]) return '없는 명령입니다';
    folk.work = cmd.work;
    // 하던 일을 마저 하지 않고 바로 다시 고른다. 손에 든 것은 맡기고 간다.
    if (state.siege.phase !== 'peace') return null;
    const wake = state.time >= (folk.wakeAt ?? 0);
    if (wake) folk.wakeAt = state.time + FOLK.wake;
    for (const u of folkOf(state, cmd.civId)) { u.target = null; u.nav = null; u.thinkAt = 0; if (wake) mindOf(u).until = 0; }
    return null;
  }
  if (!FOLK_WARS[cmd.war]) return '없는 명령입니다';
  if (cmd.war === 'follow' && !state.units.some(u => u.id === cmd.leadId && u.hero && u.civId === cmd.civId)) return '따라갈 사람이 없습니다';
  folk.war = cmd.war;
  if (cmd.war === 'follow') folk.leadId = cmd.leadId; else delete folk.leadId;
  if (state.siege.phase !== 'peace') for (const u of folkOf(state, cmd.civId)) { u.target = null; u.nav = null; u.thinkAt = 0; }
  return null;
}

// ---------- 한 틱 ----------

export function folkMove(state: GameState, L: Lookup, u: Unit, dt: number): void {
  const folk = state.civs[u.civId].folk, hall = L.halls[u.civId];
  if (!folk || !hall) return;
  if (state.siege.phase !== 'peace' && folk.war === 'hide') return shelter(state, L, u, dt);
  if (u.inside !== undefined) leave(u);
  if (state.siege.phase !== 'peace') return isMilitia(u) ? mercMove(state, L, u, dt) : arm(state, L, u, hall, dt);
  if (u.job === 'soldier') { u.job = 'gatherer'; u.target = null; u.nav = null; mindOf(u).mode = 'rest'; } // 전쟁이 끝나면 무기를 놓는다.
  if (scared(state, L, u, hall, dt)) return;
  const m = mindOf(u);
  if (state.time < m.until) return; // 한숨 돌리는 중
  if (u.carry && (u.carry.amount >= FOLK.carry - 1e-6 || u.target === null)) return haul(state, L, u, dt);
  if (u.target === null) { if (state.time >= u.thinkAt) choose(state, L, u); if (u.target === null) return loiter(state, L, u, hall, dt); }
  // 가는 길이 막혔으면 다른 일을 찾는다.
  if (state.time > m.turnUntil && state.time - u.workedAt > FOLK.patience) return give(state, u);
  const node = u.job === 'gatherer' ? L.nodes.get(u.target!) : undefined;
  if (node) return dig(state, L, u, node, dt);
  const site = u.job === 'builder' ? L.buildings[u.civId].find(b => b.id === u.target) : undefined;
  if (site && needsHands(state, site)) return build(state, L, u, site, dt);
  u.target = null;
}
const give = (state: GameState, u: Unit): void => { mindOf(u).spot = null; u.target = null; u.nav = null; u.thinkAt = state.time + 6; };

/** 덤비는 야만인이나 짐승을 보면 화톳마루로 달아난다. */
function scared(state: GameState, L: Lookup, u: Unit, hall: Building, dt: number): boolean {
  const m = mindOf(u);
  if (state.time >= m.turnAt) {
    m.turnAt = state.time + 0.5;
    for (const x of L.units[L.units.length - 1]) {
      if (x.activity === 'down' || !hostile(x) || !x.mind || x.mind.mode === 'rest' || x.mind.mode === 'back' || dist(x.pos, u.pos) > FOLK.fear) continue;
      m.mode = 'flee'; m.heavyAt = state.time + 5; u.target = null; break;
    }
  }
  if (m.mode !== 'flee') return false;
  if (state.time >= m.heavyAt) { m.mode = 'rest'; return false; }
  goToBuilding(state, L, u, hall, 1.2, dt);
  return true;
}
/** 전쟁을 알리는 종이 울리면 화톳마루로 돌아와 무기를 든다. */
function arm(state: GameState, L: Lookup, u: Unit, hall: Building, dt: number): void {
  if (!goToBuilding(state, L, u, hall, 2.5, dt)) return;
  unload(state, u);
  u.job = 'soldier'; u.target = null; u.nav = null; u.thinkAt = 0; Object.assign(mindOf(u), { mode: 'rest', until: 0, turnUntil: 0, turnAt: 0, heavyAt: 0, spot: null });
}
/** 숨으라고 하면 가까운 집으로 들어간다. 안에서는 다치지 않는다. */
function shelter(state: GameState, L: Lookup, u: Unit, dt: number): void {
  if (u.inside !== undefined) {
    if (!L.buildings[u.civId].some(b => b.id === u.inside && b.hp > 0)) leave(u);
    return;
  }
  const home = nearest(L.buildings[u.civId], u.pos, Infinity, b => b.progress >= 1 && b.hp > 0 && (b.type === 'hall' || b.type === 'house'));
  u.target = null;
  if (home && goToBuilding(state, L, u, home, 1, dt)) { unload(state, u); u.job = 'gatherer'; u.inside = home.id; u.nav = null; }
}
function leave(u: Unit): void { delete u.inside; }
/** 할 일이 없으면 화덕이나 화톳마루 곁에 모인다. */
function loiter(state: GameState, L: Lookup, u: Unit, hall: Building, dt: number): void {
  const fire = nearest(L.buildings[u.civId], hall.pos, 30, b => b.type === 'cookfire' && b.progress >= 1) ?? hall;
  if (goTo(state, L, u, standBy(fire, u.id * 3, 1.6), 0.6, dt, FOLK.pace)) face(u, fire.pos);
}

// ---------- 할 일 고르기 ----------

/** 주민이 거들 수 있는 공사인가. 터 닦기와 지붕은 사람의 몫이다. */
export function needsHands(state: GameState, b: Building): boolean {
  if (b.hp <= 0 || ownerAt(state, b.pos) !== b.civId) return false;
  const from = STAGES[0].upto, to = STAGES[STAGES.length - 2].upto - 1e-6;
  if (b.progress < 1) return b.progress >= from - 1e-6 && b.progress < to && !buildProblem(state, b);
  if (b.upgrade !== null) return b.upgrade >= from && b.upgrade < to;
  return b.hp < b.maxHp * 0.99 && state.time - b.hurtAt > 8;
}
function choose(state: GameState, L: Lookup, u: Unit): void {
  u.thinkAt = state.time + 2;
  const mates = L.units[u.civId].filter(x => x !== u && alive(x)), order = state.civs[u.civId].folk!.work, taken = (id: number) => mates.reduce((n, x) => n + (x.target === id ? 1 : 0), 0);
  const room = order === 'gather' ? 0 : order === 'build' ? 99 : Math.ceil((mates.length + 1) / 2), builders = mates.filter(x => x.job === 'builder' && x.target !== null).length;
  const site = builders < room ? nearest(L.buildings[u.civId], u.pos, Infinity, b => needsHands(state, b) && taken(b.id) < FOLK.crew) : null;
  const node = site ? null : pickNode(state, L, u, mates, taken), to = site ?? node;
  if (!to) return;
  u.job = site ? 'builder' : 'gatherer'; u.target = to.id; mindOf(u).turnUntil = state.time + FOLK.patience;
}
/** 창고에 가장 모자란 흔한 자원을 고르고, 그 가운데 맡기러 가기 가까운 자리를 고른다. */
function pickNode(state: GameState, L: Lookup, u: Unit, mates: Unit[], taken: (id: number) => number): ResourceNode | null {
  const stock = state.civs[u.civId].stock, busy = (k: ResourceKind) => mates.reduce((n, x) => n + (x.target !== null && x.job === 'gatherer' && L.nodes.get(x.target)?.kind === k ? 1 : 0), 0);
  const kinds = (Object.keys(FOLK.want) as ResourceKind[]).map(k => ({ k, low: (stock[k] + busy(k) * 40) / FOLK.want[k]! })).sort((a, b) => a.low - b.low);
  for (const { k } of kinds) {
    let best: ResourceNode | null = null, bestD = Infinity;
    for (const n of state.nodes) {
      if (n.kind !== k || n.amount < 2 || ownerAt(state, n.pos) !== u.civId || taken(n.id)) continue;
      let d = dist(n.pos, u.pos) * 0.4;
      let far = Infinity; for (const b of L.stores[u.civId]) far = Math.min(far, dist(b.pos, n.pos));
      d += far;
      if (d >= bestD || L.heroes.some(h => h.civId === u.civId && dist(h.pos, n.pos) < FOLK.shy) || state.camps.some(c => !c.cleared && dist(c.pos, n.pos) < CAMPS[c.level].wake + FOLK.shy)) continue;
      best = n; bestD = d;
    }
    if (best) return best;
  }
  return null;
}

// ---------- 일 ----------

function dig(state: GameState, L: Lookup, u: Unit, n: ResourceNode, dt: number): void {
  if (n.amount <= 0 || ownerAt(state, n.pos) !== u.civId || (u.carry && u.carry.kind !== n.kind)) { u.target = null; return; }
  if (!goTo(state, L, u, n.pos, 1.5, dt, FOLK.pace)) return;
  u.activity = 'gather'; u.workedAt = state.time;
  const got = Math.min(FOLK.carry - (u.carry?.amount ?? 0), folkGather(state, u, n.kind) * dt, n.amount / FOLK.use);
  n.amount = Math.max(0, n.amount - got * FOLK.use);
  u.carry = { kind: n.kind, amount: (u.carry?.amount ?? 0) + got };
  if (u.carry.amount >= FOLK.carry - 1e-6) u.target = null;
}
function haul(state: GameState, L: Lookup, u: Unit, dt: number): void {
  const store = nearest(L.stores[u.civId], u.pos);
  if (!store || !goToBuilding(state, L, u, store, HERO.near - 0.4, dt)) return;
  unload(state, u); rest(state, u);
}
function unload(state: GameState, u: Unit): void { if (u.carry) state.civs[u.civId].stock[u.carry.kind] += u.carry.amount; u.carry = null; }
const rest = (state: GameState, u: Unit): void => { mindOf(u).until = state.time + FOLK.rest * (0.6 + random(state) * 0.8); };
/** 설 자리: 짓는 중이면 남이 맡지 않은 가장 가까운 일감, 고치거나 올려 지을 때는 저마다 다른 쪽 */
function sideOf(L: Lookup, u: Unit, b: Building): Vec2 {
  const tasks = tasksOf(b);
  if (!tasks.length) return standBy(b, u.id * 3);
  const crew = L.units[u.civId].filter(x => x !== u && (x.hero ? x.activity === 'build' : x.target === b.id && x.id < u.id) && gap(b, x.pos) < 2.4), held = new Set(crew.map(x => taskFor(tasks, x.pos)?.index));
  const free = tasks.map((t, i) => (held.has(i) ? { ...t, done: 1 } : t)), pick = taskFor(free, u.pos) ?? taskFor(tasks, u.pos);
  return tasks[pick?.index ?? 0].at;
}
function build(state: GameState, L: Lookup, u: Unit, b: Building, dt: number): void {
  const side = sideOf(L, u, b), at = dist(u.pos, side) < 1.6;
  if (!at && !goTo(state, L, u, side, 0.7, dt, FOLK.pace) && (gap(b, u.pos) > 1.7 || !u.nav?.stuck)) return; // 자리가 이웃 건물에 막혔으면 닿은 데서 한다.
  face(u, b.pos); u.activity = 'build'; u.workedAt = state.time;
  workOn(state, u, b, dt);
}
