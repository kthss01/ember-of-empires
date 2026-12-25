import { BEAT, HERO } from './config';
import { GOOD_NAMES, NODES } from './goods';
import { cardSum } from './cards';
import { gatherProblem } from './law';
import { lookup, type Lookup } from './lookup';
import { face } from './move';
import { note } from './combat';
import { buildNear, buildProblem, workOn } from './build';
import { forge, forgeNear } from './craft';
import { nookNear, read, reap, rest } from './nook';
import { perkOf } from './perks';
import { gap } from './shape';
import { carryMax, gatherRate, toolTier, train } from './stats';
import { knows, TECHS } from './techs';
import type { Building, GameState, ResourceKind, ResourceNode, Unit } from './types';
import { dist, nearest, random } from './util';
import { padNear, rocketProblem, tendRocket, tendYard, yardNear, yardProblem } from './finale';
import { starNear, starProblem, tendStars } from './victory';

/** 이 자원을 캘 수 없는 이유 */
export function nodeProblem(state: GameState, u: Unit, n: ResourceNode): string | null {
  const spec = NODES[n.kind], civ = state.civs[u.civId];
  if (spec.tech && !knows(civ, spec.tech)) return `'${TECHS[spec.tech].name}' 기술을 배워야 ${GOOD_NAMES[n.kind]}을(를) 캘 수 있습니다`;
  if (toolTier(u, spec.by) < spec.tool) return `더 좋은 ${spec.by === 'axe' ? '도끼' : '곡괭이'}가 있어야 합니다`;
  return gatherProblem(state, u.civId, n.pos);
}
const REACH = 3.2;
/** 일하기를 누르면 캘 자원. 지금 캘 수 있는 것을 먼저 고르고, 없으면 가장 가까운 것을 돌려준다. */
export const nodeNear = (state: GameState, u: Unit): ResourceNode | null =>
  nearest(state.nodes, u.pos, REACH, n => n.amount > 0 && (!u.carry || u.carry.kind === n.kind) && !nodeProblem(state, u, n)) ?? nearest(state.nodes, u.pos, REACH, n => n.amount > 0);

/** 하나가 다했을 때 손을 떼지 않고 이어서 캘 만한 거리 */
export const HOP = 9;
/** 지금 캘 수 있는 가장 가까운 kind */
export const sourceNear = (state: GameState, u: Unit, kind: ResourceKind, range = Infinity): ResourceNode | null =>
  nearest(state.nodes, u.pos, range, n => n.kind === kind && n.amount > 0 && !nodeProblem(state, u, n));
/** 짐을 맡길 가장 가까운 곳. 큰 건물은 가운데가 아니라 겉면까지의 거리로 고른다. */
export function storeNear(L: Lookup, u: Unit): Building | null {
  let best: Building | null = null, near = Infinity;
  for (const b of L.stores[u.civId]) { const d = gap(b, u.pos); if (d < near) { near = d; best = b; } }
  return best;
}

export function deposit(state: GameState, L: Lookup, u: Unit): void {
  if (!u.carry || !L.stores[u.civId].some(b => gap(b, u.pos) < HERO.near)) return;
  state.civs[u.civId].stock[u.carry.kind] += u.carry.amount;
  note(state, { at: u.pos, kind: 'gain', amount: Math.round(u.carry.amount), by: u.id, to: u.id, good: u.carry.kind });
  u.carry = null;
}
/** 자원에서 amount만큼 캔다. home이면 들지 않고 바로 곳간으로 보낸다. 실제로 캔 양을 돌려준다. */
export function takeFrom(state: GameState, u: Unit, node: ResourceNode, amount: number, home = false): number {
  if (nodeProblem(state, u, node) || (!home && u.carry && u.carry.kind !== node.kind)) return 0;
  const have = u.carry?.amount ?? 0, n = Math.min(node.amount, amount, home ? Infinity : carryMax(state, u) - have), civ = state.civs[u.civId];
  if (!(n > 0)) return 0;
  node.amount -= n;
  if (home) civ.stock[node.kind] += n; else u.carry = { kind: node.kind, amount: have + n };
  civ.deeds.mined += n;
  train(u, 'gatherer', n * 0.22);
  civ.stock.gold += n * cardSum(u, 'gold');
  return n;
}

/** 일하기를 누르고 있는 동안. 짓기, 캐기, 별 읽기, 가공 돕기 차례로 가까운 일을 한다. 손이 가득 차 캘 수 없으면 다음 일로 넘어간다. */
export function heroWork(state: GameState, L: Lookup, u: Unit, dt: number): void {
  const site = buildNear(L, u);
  if (site) { face(u, site.pos); u.activity = 'build'; u.workedAt = state.time; workOn(state, u, site, dt); beat(u, dt); return; }
  const node = nodeNear(state, u);
  if (node) {
    const n = takeFrom(state, u, node, gatherRate(state, u, node.kind) * (1 + u.rhythm * BEAT.bonus) * dt);
    if (n > 0) {
      face(u, node.pos); u.activity = 'gather'; u.workedAt = state.time;
      const hit = u.struck;
      if (beat(u, dt)) bonus(state, u, node, hit);
      return;
    }
  }
  const at = tend(state, L, u, dt);
  if (!at) { linger(state, L, u, dt); return; }
  face(u, at.pos); u.activity = 'build'; u.workedAt = state.time; beat(u, dt);
}
/** 거두고 읽고 쉬는 일. 쉬는 동안에는 몸짓이 없어 박자도 없다. 했으면 true */
function linger(state: GameState, L: Lookup, u: Unit, dt: number): boolean {
  const n = nookNear(state, L, u);
  if (!n || n.wait > 0) return false;
  if (n.kind === 'rest') { face(u, n.b.pos); rest(state, u, n.b, dt); return true; }
  face(u, n.b.pos); u.activity = 'gather'; u.workedAt = state.time;
  if (n.kind === 'read') { read(state, u, n.b, dt); beat(u, dt); } else if (beat(u, dt)) reap(state, u, n.b);
  return true;
}
/** 별 읽기, 우주선 만들기, 마당 잔치, 가공 돕기 가운데 지금 할 수 있는 가까운 일. 일한 건물을 돌려준다. */
function tend(state: GameState, L: Lookup, u: Unit, dt: number): Building | null {
  const star = starNear(L, u), pad = padNear(L, u), yard = yardNear(L, u);
  if (star && tendStars(state, u, star, dt)) return star;
  if (pad && tendRocket(state, u, pad, dt)) return pad;
  if (yard && tendYard(state, u, yard, dt)) return yard;
  const bench = forgeNear(L, u);
  if (bench) forge(state, u, bench, dt);
  return bench;
}
/** 자원마다 곁들여 나오는 것. 박자를 맞혔고 가락이 이어질수록 잘 나온다. */
function bonus(state: GameState, u: Unit, node: ResourceNode, hit: boolean): void {
  const extra = NODES[node.kind].extra;
  if (!extra || random(state) >= extra.chance * (1 + perkOf(u.gear[NODES[node.kind].by], 'thrifty')) * (hit ? 1.3 + u.rhythm * 0.15 : 1)) return;
  state.civs[u.civId].stock[extra.good] += extra.amount;
  note(state, { at: node.pos, kind: 'gain', amount: extra.amount, by: u.id, to: u.id, good: extra.good });
}
/** 내려치는 박자. 한 바퀴 돌면 true. 제때 누르면 beatHit가 rhythm을 올리고, 오래 누르지 않으면 가락이 풀린다. */
function beat(u: Unit, dt: number): boolean {
  const before = u.beat;
  u.beat += dt / BEAT.every;
  if (before < 0.4 && u.beat >= 0.4) { // 지난 박자의 판정이 끝났다.
    u.idleBeats = u.struck ? 0 : u.idleBeats + 1; u.struck = false;
    if (u.idleBeats > BEAT.rest) { u.rhythm = Math.max(0, u.rhythm - 1); u.idleBeats = BEAT.rest; }
  }
  if (u.beat < 1) return false;
  u.beat -= 1;
  return true;
}
/** 박자에 맞춰 눌렀을 때. 맞으면 그 자리에서 조금 더 일하고 가락이 이어진다. 아무 때나 누르면 가락이 끊긴다. */
export function beatHit(state: GameState, u: Unit): string | null {
  if (u.activity !== 'gather' && u.activity !== 'build') return null;
  if (u.beat < BEAT.from && u.beat > BEAT.late) { u.rhythm = 0; return null; }
  if (u.struck) return null;
  u.struck = true; u.idleBeats = 0; u.rhythm = Math.min(BEAT.max, u.rhythm + 1);
  note(state, { at: u.pos, kind: 'beat', amount: u.rhythm, by: u.id, to: u.id });
  const extra = BEAT.every * BEAT.burst, site = buildNear(lookup(state), u), node = site || u.activity !== 'gather' ? null : nodeNear(state, u);
  if (site) workOn(state, u, site, extra);
  else if (node) takeFrom(state, u, node, gatherRate(state, u, node.kind) * extra);
  return null;
}

/** 이 자원을 지금 손에 담을 수 없는 이유 */
function takeProblem(state: GameState, u: Unit, n: ResourceNode): string | null {
  const problem = nodeProblem(state, u, n);
  if (problem) return problem;
  if (u.carry && u.carry.kind !== n.kind) return `들고 있는 ${GOOD_NAMES[u.carry.kind]}부터 곳간에 맡기세요`;
  return u.carry && u.carry.amount >= carryMax(state, u) - 1e-6 ? '손이 가득 찼습니다. 곳간이나 화톳마루에 맡기세요' : null;
}
/** 여기서 일하기를 눌러도 일이 되지 않는 이유. 할 수 있으면 null. 화면의 도움말에 쓴다. */
export function workProblem(state: GameState, L: Lookup, u: Unit): string | null {
  const site = buildNear(L, u);
  if (site) return buildProblem(state, site, u);
  const node = nodeNear(state, u), blocked = node && takeProblem(state, u, node);
  if (node && !blocked) return null;
  // 여러 일이 겹친 자리에서는 할 수 있는 것이 하나라도 있으면 된다.
  const jobs = [starNear(L, u) && starProblem(state, u.civId), padNear(L, u) && rocketProblem(state, u.civId), yardNear(L, u) && yardProblem(state, u.civId)], here = [starNear(L, u), padNear(L, u), yardNear(L, u)];
  if (nookNear(state, L, u)?.wait === 0 && !blocked) return null;
  if (forgeNear(L, u) || here.some((b, i) => b && jobs[i] === null)) return null;
  return jobs.find(p => p) || blocked || '가까이에 할 일이 없습니다';
}
/** 바닥난 자원을 치우고, 때가 되면 같은 자리에 다시 자라게 한다. 사냥으로 생긴 고기는 다시 자라지 않는다. */
export function stepNodes(state: GameState): void {
  if (state.nodes.some(n => n.amount <= 0)) {
    for (const n of state.nodes) if (n.amount <= 0 && n.kind !== 'meat' && n.kind !== 'hide') state.regrowth.push({ kind: n.kind, pos: { ...n.pos }, max: n.max, at: state.time + NODES[n.kind].regrow });
    state.nodes = state.nodes.filter(n => n.amount > 0);
  }
  if (!state.regrowth.some(r => r.at <= state.time)) return;
  const wait: typeof state.regrowth = [];
  for (const r of state.regrowth) {
    if (r.at > state.time) wait.push(r);
    else if (state.buildings.some(b => gap(b, r.pos) < 1) || state.units.some(u => dist(u.pos, r.pos) < 1)) wait.push({ ...r, at: state.time + 20 });
    else state.nodes.push({ id: state.nextId++, kind: r.kind, pos: r.pos, amount: r.max, max: r.max });
  }
  state.regrowth = wait;
}
