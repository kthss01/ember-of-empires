import { BEAT, HERO } from './config';
import { GOOD_NAMES, NODES } from './goods';
import { gatherProblem } from './law';
import type { Lookup } from './lookup';
import { face } from './move';
import { note } from './combat';
import { buildNear, workOn } from './build';
import { gap } from './shape';
import { carryMax, gatherRate, toolTier, train } from './stats';
import { knows, TECHS } from './techs';
import type { GameState, ResourceNode, Unit } from './types';
import { nearest, random } from './util';

/** 이 자원을 캘 수 없는 이유 */
export function nodeProblem(state: GameState, u: Unit, n: ResourceNode): string | null {
  const spec = NODES[n.kind], civ = state.civs[u.civId];
  if (spec.tech && !knows(civ, spec.tech)) return `'${TECHS[spec.tech].name}' 기술을 배워야 ${GOOD_NAMES[n.kind]}을(를) 캘 수 있습니다`;
  if (toolTier(u, spec.by) < spec.tool) return `더 좋은 ${spec.by === 'axe' ? '도끼' : '곡괭이'}가 있어야 합니다`;
  return gatherProblem(state, u.civId, n.pos);
}
export const nodeNear = (state: GameState, u: Unit): ResourceNode | null => nearest(state.nodes, u.pos, 3.2, n => n.amount > 0);

export function deposit(state: GameState, L: Lookup, u: Unit): void {
  if (!u.carry || !L.stores[u.civId].some(b => gap(b, u.pos) < HERO.near)) return;
  state.civs[u.civId].stock[u.carry.kind] += u.carry.amount;
  note(state, { at: u.pos, kind: 'gain', amount: Math.round(u.carry.amount), by: u.id, to: u.id, good: u.carry.kind });
  u.carry = null;
}
/** 일하기를 누르고 있는 동안. 짓는 곳이 가까우면 짓고, 아니면 캔다. */
export function heroWork(state: GameState, L: Lookup, u: Unit, dt: number): void {
  const site = buildNear(L, u);
  if (site) { face(u, site.pos); u.activity = 'build'; u.workedAt = state.time; workOn(state, u, site, dt); beat(u, dt); return; }
  const node = nodeNear(state, u);
  if (!node || nodeProblem(state, u, node)) return;
  if (u.carry && u.carry.kind !== node.kind) return;
  const have = u.carry?.amount ?? 0, n = Math.min(node.amount, gatherRate(state, u, node.kind) * (1 + u.rhythm * BEAT.bonus) * dt, carryMax(state, u) - have);
  if (n <= 0) return;
  node.amount -= n; u.carry = { kind: node.kind, amount: have + n };
  state.civs[u.civId].deeds.mined += n;
  train(u, 'gatherer', n * 0.22);
  face(u, node.pos); u.activity = 'gather'; u.workedAt = state.time;
  const extra = NODES[node.kind].extra;
  if (beat(u, dt) && extra && random(state) < extra.chance) {
    state.civs[u.civId].stock[extra.good] += extra.amount;
    note(state, { at: node.pos, kind: 'gain', amount: extra.amount, by: u.id, to: u.id, good: extra.good });
  }
}
/** 내려치는 박자. 한 바퀴 돌면 true. 제때 누르면 beatHit가 rhythm을 올린다. */
function beat(u: Unit, dt: number): boolean {
  u.beat += dt / BEAT.every;
  if (u.beat < 1) return false;
  u.beat -= 1;
  return true;
}
export function beatHit(state: GameState, u: Unit): string | null {
  if (u.activity !== 'gather' && u.activity !== 'build') return null;
  if (u.beat >= BEAT.from) { u.rhythm = Math.min(BEAT.max, u.rhythm + 1); note(state, { at: u.pos, kind: 'beat', amount: u.rhythm, by: u.id, to: u.id }); }
  else u.rhythm = 0;
  return null;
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
    else if (state.buildings.some(b => gap(b, r.pos) < 1)) wait.push({ ...r, at: state.time + 60 });
    else state.nodes.push({ id: state.nextId++, kind: r.kind, pos: r.pos, amount: r.max, max: r.max });
  }
  state.regrowth = wait;
}
