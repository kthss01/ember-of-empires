import { BUILDINGS, ERAS, REGROW, UNIT } from './config';
import type { Lookup } from './lookup';
import { face, goTo, goToBuilding, steer } from './move';
import { gap } from './shape';
import { canHurtBuildings } from './siege';
import { recomputeTerritory } from './territory';
import type { Building, GameState, Order, ResourceKind, ResourceNode, Stock, Unit, Vec2 } from './types';
import { dist, nearest, pushEvent } from './util';

const KINDS: ResourceKind[] = ['wood', 'stone', 'food'];
const REACH = 1.2;

function deposit(state: GameState, u: Unit): void {
  if (!u.carry) return;
  state.civs[u.civId].stock[u.carry.kind] += u.carry.amount;
  u.carry = null;
}

function bringBack(state: GameState, L: Lookup, u: Unit, dt: number): void {
  const store = nearest(L.stores[u.civId], u.pos);
  if (store && goToBuilding(state, L, u, store, REACH, dt)) deposit(state, u);
}

function missing(b: Building): ResourceKind | null {
  const cost = BUILDINGS[b.type].cost;
  return KINDS.find(k => b.delivered[k] < cost[k] - 1e-6) ?? null;
}

function labour(state: GameState, b: Building, amount: number): void {
  if (b.progress >= 1) { b.hp = Math.min(b.maxHp, b.hp + amount * (canHurtBuildings(state) ? UNIT.repairSiege : UNIT.repair)); return; }
  const add = amount / BUILDINGS[b.type].work;
  b.progress = Math.min(1, b.progress + add);
  b.hp = Math.min(b.maxHp, b.hp + add * b.maxHp * 0.9);
  if (b.progress < 1) return;
  b.hp = b.maxHp;
  if (BUILDINGS[b.type].claim) {
    recomputeTerritory(state);
    state.ruins = state.ruins.filter(r => dist(r.pos, b.pos) > BUILDINGS[b.type].radius * 2);
  }
  pushEvent(state, `${BUILDINGS[b.type].name} 완성`, b.civId, b.pos);
}

const coop = (state: GameState, L: Lookup, u: Unit): number =>
  L.heroes.some(h => h.civId === u.civId && state.time - h.workedAt < 2 && dist(h.pos, u.pos) < UNIT.coopRange) ? UNIT.coopBonus : 1;

export function heroMove(state: GameState, L: Lookup, u: Unit, dt: number): void {
  steer(L, u, u.hero!.dir, UNIT.heroSpeed * (u.hero!.sprint ? UNIT.sprint : 1), dt);
  if (u.carry && nearest(L.stores[u.civId], u.pos, 7.5)) deposit(state, u);
}

export function heroWork(state: GameState, L: Lookup, u: Unit, dt: number): void {
  let site: Building | null = null, best = REACH + 1.2;
  for (const b of L.buildings[u.civId]) {
    if (b.progress >= 1 && b.hp >= b.maxHp) continue;
    const g = gap(b, u.pos);
    if (g < best) { best = g; site = b; }
  }
  if (site) {
    face(u, site.pos); u.activity = 'build'; u.workedAt = state.time;
    const need = site.progress < 1 ? missing(site) : null;
    if (need) {
      const stock = state.civs[u.civId].stock;
      const n = Math.min(stock[need], BUILDINGS[site.type].cost[need] - site.delivered[need], 10 * dt);
      stock[need] -= n; site.delivered[need] += n;
    } else labour(state, site, UNIT.heroWork * dt);
    return;
  }
  const node = nearest(state.nodes, u.pos, 3.4, n => n.amount > 0);
  if (!node) return;
  if (u.carry && u.carry.kind !== node.kind) u.carry = null;
  const have = u.carry?.amount ?? 0;
  if (have >= UNIT.carryHero) return;
  const n = Math.min(node.amount, UNIT.heroGatherPerSec * ERAS[state.civs[u.civId].era].gather * dt, UNIT.carryHero - have);
  node.amount -= n; u.carry = { kind: node.kind, amount: have + n };
  face(u, node.pos); u.activity = 'gather'; u.workedAt = state.time;
}

export function wantedKind(state: GameState, civId: number): ResourceKind {
  const { stock, policy } = state.civs[civId];
  const weight: Stock = policy === 'food' ? { wood: 1, stone: 1, food: 0.35 } : policy === 'build' ? { wood: 0.5, stone: 0.6, food: 1.4 } : { wood: 0.9, stone: 1.1, food: 1 };
  return KINDS.reduce((a, b) => (stock[b] * weight[b] < stock[a] * weight[a] ? b : a));
}

/** 적 건물에서 떨어진 가장 가까운 자원 */
function pickNode(L: Lookup, state: GameState, u: Unit, from: Vec2, kind: ResourceKind | null): ResourceNode | null {
  let best: ResourceNode | null = null, bestD = Infinity;
  for (const n of state.nodes) {
    if (n.amount <= 0 || (kind && n.kind !== kind)) continue;
    const d = dist(n.pos, from);
    if (d >= bestD || L.buildings.some((list, civ) => civ !== u.civId && list.some(b => dist(b.pos, n.pos) < 18))) continue;
    best = n; bestD = d;
  }
  return best;
}

export function gatherer(state: GameState, L: Lookup, u: Unit, order: Order, dt: number): void {
  if (u.carry && u.carry.amount >= UNIT.carryNpc) { u.target = null; return bringBack(state, L, u, dt); }
  let node = u.target === null ? undefined : L.nodes.get(u.target);
  if (!node || node.amount <= 0 || state.time >= u.thinkAt) {
    // 캐던 자원이 있으면 이어서 캐고, 걷는 중이거나 끝났으면 다시 고른다.
    const kind = u.carry?.kind ?? (order.type === 'gather' ? order.kind : wantedKind(state, u.civId));
    node = pickNode(L, state, u, order.type === 'gather' && order.at ? order.at : u.pos, kind) ?? pickNode(L, state, u, u.pos, u.carry?.kind ?? null) ?? undefined;
    u.target = node?.id ?? null;
    u.thinkAt = state.time + 4 + (u.id % 5) * 0.2;
  }
  if (!node) { if (u.carry) bringBack(state, L, u, dt); return; }
  if (!goTo(state, L, u, node.pos, 1.5, dt)) return;
  const n = Math.min(node.amount, UNIT.gatherPerSec * ERAS[state.civs[u.civId].era].gather * coop(state, L, u) * dt);
  node.amount -= n;
  u.carry = { kind: node.kind, amount: (u.carry?.amount ?? 0) + n };
  u.activity = 'gather';
}

export function builder(state: GameState, L: Lookup, u: Unit, order: Order, dt: number): void {
  const mine = L.buildings[u.civId], stock = state.civs[u.civId].stock;
  let site = order.type === 'build' && order.siteId ? mine.find(b => b.id === order.siteId && b.progress < 1) : undefined;
  if (!site) {
    // 자재가 떨어진 현장에서 기다리지 않고 일할 수 있는 현장부터 간다.
    const open = mine.filter(b => b.progress < 1);
    site = open.find(b => { const k = missing(b); return !k || stock[k] >= 1 || u.carry?.kind === k; }) ?? open[0];
  }
  site ??= mine.find(b => b.hp < b.maxHp * 0.95);
  if (!site) {
    if (u.carry) return bringBack(state, L, u, dt);
    const hall = L.halls[u.civId];
    if (hall) goTo(state, L, u, hall.pos, 8 + (u.id % 3), dt);
    return;
  }
  const need = site.progress < 1 ? missing(site) : null, cost = BUILDINGS[site.type].cost;
  if (u.carry) {
    const k = u.carry.kind;
    if (!need || site.delivered[k] >= cost[k]) return bringBack(state, L, u, dt);
    if (!goToBuilding(state, L, u, site, REACH, dt)) return;
    const used = Math.min(u.carry.amount, cost[k] - site.delivered[k]);
    site.delivered[k] += used;
    u.carry.amount -= used;
    if (u.carry.amount <= 0.001) u.carry = null;
    return;
  }
  if (need) {
    const store = nearest(L.stores[u.civId], u.pos);
    if (!store || !goToBuilding(state, L, u, store, REACH, dt)) return;
    const n = Math.min(UNIT.carryNpc, stock[need], cost[need] - site.delivered[need]);
    if (n > 0) { stock[need] -= n; u.carry = { kind: need, amount: n }; }
    return;
  }
  if (goToBuilding(state, L, u, site, REACH, dt)) { labour(state, site, coop(state, L, u) * dt); u.activity = 'build'; }
}

/** 바닥난 자원을 치우고, 때가 되면 같은 자리에 다시 자라게 한다. */
export function stepNodes(state: GameState): void {
  if (state.nodes.some(n => n.amount <= 0)) {
    for (const n of state.nodes) if (n.amount <= 0) state.regrowth.push({ kind: n.kind, pos: { ...n.pos }, max: n.max, at: state.time + REGROW[n.kind] });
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
