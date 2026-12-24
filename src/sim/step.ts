import { BUILDINGS, FACTIONS, MATCH_SECONDS, MAX_NPC_PER_CIV, TERRITORY_WIN, UNIT, WORLD } from './config';
import { thinkRival } from './rival';
import { placementProblem, recomputeTerritory, tileShare } from './territory';
import type { Building, Command, GameState, Job, Order, ResourceKind, Squad, Unit, Vec2 } from './types';
import { clamp, dist, nearest, pushEvent } from './util';
import { makeBuilding, makeUnit } from './world';

const KINDS: ResourceKind[] = ['wood', 'stone', 'food'];

export function applyCommand(state: GameState, cmd: Command): string | null {
  if (state.winner !== null) return '이미 끝난 판입니다';
  switch (cmd.type) {
    case 'heroInput': {
      const u = state.units.find(x => x.id === cmd.unitId);
      if (!u?.hero) return '조종할 수 없는 대상입니다';
      const len = Math.hypot(cmd.input.dir.x, cmd.input.dir.z);
      if (!Number.isFinite(len)) return '잘못된 입력입니다';
      const k = len > 1 ? 1 / len : 1;
      u.hero = { ...cmd.input, dir: { x: cmd.input.dir.x * k, z: cmd.input.dir.z * k } };
      return null;
    }
    case 'squadOrder': {
      const s = state.squads.find(x => x.id === cmd.squadId && x.civId === cmd.civId);
      if (!s) return '우리 문명의 조가 아닙니다';
      const problem = orderProblem(s, cmd.order);
      if (problem) return problem;
      s.order = cmd.order;
      return null;
    }
    case 'setPolicy': {
      const c = state.civs.find(x => x.id === cmd.civId);
      if (!c) return '없는 문명입니다';
      c.policy = cmd.policy;
      return null;
    }
    case 'place': {
      const problem = placementProblem(state, cmd.civId, cmd.building, cmd.at);
      if (problem) return problem;
      makeBuilding(state, cmd.civId, cmd.building, cmd.at, false, cmd.rot ?? 0);
      return null;
    }
  }
}

function orderProblem(s: Squad, o: Order): string | null {
  if (o.type === 'gather' && s.job !== 'gatherer') return '채집꾼에게만 내릴 수 있는 명령입니다';
  if (o.type === 'build' && s.job !== 'builder') return '건설꾼에게만 내릴 수 있는 명령입니다';
  if (o.type === 'attack' && s.job !== 'soldier') return '병사에게만 내릴 수 있는 명령입니다';
  return null;
}

export function step(state: GameState, dt: number): void {
  if (state.winner !== null) return;
  state.time += dt;
  for (const civ of state.civs) if (civ.ai && state.time >= civ.aiThinkAt) {
    civ.aiThinkAt = state.time + 5;
    for (const cmd of thinkRival(state, civ)) applyCommand(state, cmd);
  }
  for (const u of state.units) {
    u.cooldown = Math.max(0, u.cooldown - dt);
    if (u.activity === 'down') revive(state, u);
    else if (u.hero) stepHero(state, u, dt);
    else stepNpc(state, u, dt);
  }
  separate(state);
  for (const b of state.buildings) stepBuilding(state, b, dt);
  if (state.buildings.some(b => b.hp <= 0)) {
    for (const b of state.buildings) if (b.hp <= 0) pushEvent(state, `${civName(state, b.civId)}의 ${BUILDINGS[b.type].name} 무너짐`, null, b.pos);
    state.buildings = state.buildings.filter(b => b.hp > 0);
    recomputeTerritory(state);
  }
  if (state.nodes.some(n => n.amount <= 0)) state.nodes = state.nodes.filter(n => n.amount > 0);
  checkWinner(state);
}

const civName = (state: GameState, id: number) => FACTIONS[state.civs[id].factionId].name;

// ---------- 이동 ----------

function move(state: GameState, u: Unit, dir: Vec2, speed: number, dt: number): void {
  const len = Math.hypot(dir.x, dir.z);
  if (len < 1e-4) return;
  let dx = dir.x / len, dz = dir.z / len;
  for (const b of state.buildings) {
    const ox = b.pos.x - u.pos.x, oz = b.pos.z - u.pos.z, d = Math.hypot(ox, oz);
    if (d > BUILDINGS[b.type].radius + 1 || d < 1e-4 || ox * dx + oz * dz <= 0) continue;
    // 건물에 막히면 가까운 쪽으로 돌아간다.
    const side = -oz * dx + ox * dz >= 0 ? 1 : -1;
    dx = (-oz / d) * side; dz = (ox / d) * side;
  }
  u.pos.x += dx * speed * dt; u.pos.z += dz * speed * dt;
  u.facing = Math.atan2(dx, dz);
  u.activity = 'walk';
}

/** 도착했으면 true */
function goTo(state: GameState, u: Unit, at: Vec2, reach: number, dt: number): boolean {
  if (dist(u.pos, at) <= reach) { face(u, at); return true; }
  move(state, u, { x: at.x - u.pos.x, z: at.z - u.pos.z }, UNIT.npcSpeed, dt);
  return false;
}

function face(u: Unit, at: Vec2): void {
  if (dist(u.pos, at) > 0.01) u.facing = Math.atan2(at.x - u.pos.x, at.z - u.pos.z);
}

function separate(state: GameState): void {
  const us = state.units, limit = WORLD / 2 - 1.5;
  for (let i = 0; i < us.length; i++) {
    const a = us[i];
    if (a.activity === 'down') continue;
    for (let j = i + 1; j < us.length; j++) {
      const b = us[j];
      if (b.activity === 'down') continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz);
      if (d >= 0.8) continue;
      const push = (0.8 - d) * 0.25, nx = d > 0.001 ? dx / d : 1, nz = d > 0.001 ? dz / d : 0;
      a.pos.x -= nx * push; a.pos.z -= nz * push; b.pos.x += nx * push; b.pos.z += nz * push;
    }
    for (const b of state.buildings) {
      const min = BUILDINGS[b.type].radius + 0.45, dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z, d = Math.hypot(dx, dz);
      if (d < min) { a.pos.x = b.pos.x + (d > 0.001 ? dx / d : 1) * min; a.pos.z = b.pos.z + (d > 0.001 ? dz / d : 0) * min; }
    }
    a.pos.x = clamp(a.pos.x, -limit, limit); a.pos.z = clamp(a.pos.z, -limit, limit);
  }
}

// ---------- 일 ----------

const storages = (state: GameState, civId: number) =>
  state.buildings.filter(b => b.civId === civId && b.progress >= 1 && (b.type === 'hall' || b.type === 'storehouse'));
const reachOf = (b: Building) => BUILDINGS[b.type].radius + 1.2;

function deposit(state: GameState, u: Unit): void {
  if (!u.carry) return;
  state.civs[u.civId].stock[u.carry.kind] += u.carry.amount;
  u.carry = null;
}

function missing(b: Building): ResourceKind | null {
  const cost = BUILDINGS[b.type].cost;
  return KINDS.find(k => b.delivered[k] < cost[k]) ?? null;
}

function labour(state: GameState, b: Building, amount: number): void {
  if (b.progress >= 1) { b.hp = Math.min(b.maxHp, b.hp + amount * 6); return; }
  const add = amount / BUILDINGS[b.type].work;
  b.progress = Math.min(1, b.progress + add);
  b.hp = Math.min(b.maxHp, b.hp + add * b.maxHp * 0.9);
  if (b.progress >= 1) {
    b.hp = b.maxHp;
    if (BUILDINGS[b.type].claim) recomputeTerritory(state);
    pushEvent(state, `${BUILDINGS[b.type].name} 완성`, b.civId, b.pos);
  }
}

function coop(state: GameState, u: Unit): number {
  return state.units.some(h => h.hero && h.civId === u.civId && state.time - h.workedAt < 2 && dist(h.pos, u.pos) < UNIT.coopRange) ? UNIT.coopBonus : 1;
}

function stepHero(state: GameState, u: Unit, dt: number): void {
  const input = u.hero!;
  u.activity = 'idle';
  move(state, u, input.dir, UNIT.heroSpeed * (input.sprint ? UNIT.sprint : 1), dt);
  const store = nearest(storages(state, u.civId), u.pos, 7.5);
  if (store && u.carry) deposit(state, u);
  if (input.attack) {
    if (u.cooldown > 0) { u.activity = 'fight'; return; }
    const foe = findFoe(state, u, 2.8, true);
    u.activity = 'fight';
    u.cooldown = UNIT.heroCooldown;
    if (foe) { face(u, foe.pos); hit(state, foe, UNIT.heroDamage, u.pos); }
    return;
  }
  if (!input.work) return;
  const site = nearest(state.buildings, u.pos, 6, b => b.civId === u.civId && (b.progress < 1 || b.hp < b.maxHp));
  if (site && dist(site.pos, u.pos) < reachOf(site) + 1.2) {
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
  const n = Math.min(node.amount, UNIT.heroGatherPerSec * dt, UNIT.carryHero - have);
  node.amount -= n; u.carry = { kind: node.kind, amount: have + n };
  face(u, node.pos); u.activity = 'gather'; u.workedAt = state.time;
}

function stepNpc(state: GameState, u: Unit, dt: number): void {
  const squad = state.squads.find(s => s.id === u.squadId)!;
  u.activity = 'idle';
  const order = squad.order;
  if (order.type === 'follow') {
    const lead = state.units.find(x => x.id === order.unitId && x.activity !== 'down');
    if (u.job === 'soldier' && engage(state, u, dt, 9)) return;
    if (lead) goTo(state, u, lead.pos, 3 + (u.id % 4), dt);
    return;
  }
  if (u.job === 'soldier') return soldier(state, u, order, dt);
  if (order.type === 'guard') { goTo(state, u, order.at, 3, dt); return; }
  if (u.job === 'builder') return builder(state, u, order, dt);
  return gatherer(state, u, order, dt);
}

export function wantedKind(state: GameState, civId: number): ResourceKind {
  const { stock, policy } = state.civs[civId];
  const weight: Stockish = policy === 'food' ? { wood: 1, stone: 1, food: 0.35 } : policy === 'build' ? { wood: 0.5, stone: 0.6, food: 1.4 } : { wood: 0.9, stone: 1.1, food: 1 };
  return [...KINDS].sort((a, b) => stock[a] * weight[a] - stock[b] * weight[b])[0];
}
type Stockish = Record<ResourceKind, number>;

function gatherer(state: GameState, u: Unit, order: Order, dt: number): void {
  if (u.carry && u.carry.amount >= UNIT.carryNpc) {
    const store = nearest(storages(state, u.civId), u.pos);
    if (store && goTo(state, u, store.pos, reachOf(store), dt)) deposit(state, u);
    return;
  }
  const kind = u.carry?.kind ?? (order.type === 'gather' ? order.kind : wantedKind(state, u.civId));
  const from = order.type === 'gather' && order.at ? order.at : u.pos;
  const safe = (n: { pos: Vec2 }) => !state.buildings.some(b => b.civId !== u.civId && dist(b.pos, n.pos) < 18);
  const node = nearest(state.nodes, from, Infinity, n => n.kind === kind && n.amount > 0 && safe(n))
    ?? nearest(state.nodes, u.pos, Infinity, n => n.amount > 0 && safe(n) && (!u.carry || n.kind === u.carry.kind));
  if (!node) { if (u.carry) u.carry.amount = UNIT.carryNpc; return; }
  if (!goTo(state, u, node.pos, 1.5, dt)) return;
  const n = Math.min(node.amount, UNIT.gatherPerSec * coop(state, u) * dt);
  node.amount -= n;
  u.carry = { kind: node.kind, amount: (u.carry?.amount ?? 0) + n };
  u.activity = 'gather';
}

function builder(state: GameState, u: Unit, order: Order, dt: number): void {
  const mine = state.buildings.filter(b => b.civId === u.civId);
  const wanted = order.type === 'build' && order.siteId ? mine.find(b => b.id === order.siteId && b.progress < 1) : undefined;
  const site = wanted ?? mine.find(b => b.progress < 1) ?? mine.find(b => b.hp < b.maxHp * 0.95);
  if (!site) {
    if (u.carry) { const s = nearest(storages(state, u.civId), u.pos); if (s && goTo(state, u, s.pos, reachOf(s), dt)) deposit(state, u); return; }
    const hall = mine.find(b => b.type === 'hall');
    if (hall) goTo(state, u, hall.pos, 8 + (u.id % 3), dt);
    return;
  }
  const need = site.progress < 1 ? missing(site) : null;
  const cost = BUILDINGS[site.type].cost;
  if (u.carry) {
    if (!need || site.delivered[u.carry.kind] >= cost[u.carry.kind]) {
      const s = nearest(storages(state, u.civId), u.pos);
      if (s && goTo(state, u, s.pos, reachOf(s), dt)) deposit(state, u);
      return;
    }
    if (!goTo(state, u, site.pos, reachOf(site), dt)) return;
    const k = u.carry.kind, used = Math.min(u.carry.amount, cost[k] - site.delivered[k]);
    site.delivered[k] += used;
    u.carry.amount -= used;
    if (u.carry.amount <= 0.001) u.carry = null;
    return;
  }
  if (need) {
    const store = nearest(storages(state, u.civId), u.pos);
    if (!store || !goTo(state, u, store.pos, reachOf(store), dt)) return;
    const stock = state.civs[u.civId].stock, n = Math.min(UNIT.carryNpc, stock[need], cost[need] - site.delivered[need]);
    if (n > 0) { stock[need] -= n; u.carry = { kind: need, amount: n }; }
    return;
  }
  if (goTo(state, u, site.pos, reachOf(site), dt)) { labour(state, site, coop(state, u) * dt); u.activity = 'build'; }
}

// ---------- 전투 ----------

type Foe = Unit | Building;
const isBuilding = (f: Foe): f is Building => 'progress' in f;

function findFoe(state: GameState, u: Unit, range: number, buildings: boolean): Foe | null {
  const unit = nearest(state.units, u.pos, range, x => x.civId !== u.civId && x.activity !== 'down');
  if (unit || !buildings) return unit;
  return nearest(state.buildings.filter(b => b.civId !== u.civId && dist(b.pos, u.pos) < range + BUILDINGS[b.type].radius), u.pos);
}

function hit(state: GameState, foe: Foe, damage: number, from: Vec2): void {
  if (isBuilding(foe)) { foe.hp -= damage * UNIT.buildingDamageScale; return; }
  foe.hp -= damage;
  if (foe.hp > 0) return;
  foe.hp = 0; foe.activity = 'down'; foe.carry = null;
  foe.reviveAt = state.time + (foe.hero ? UNIT.reviveHero : UNIT.reviveNpc);
  if (foe.hero) { foe.facing = Math.atan2(from.x - foe.pos.x, from.z - foe.pos.z); pushEvent(state, '쓰러졌습니다. 곧 화톳마루에서 일어납니다.', foe.civId, foe.pos); }
}

function revive(state: GameState, u: Unit): void {
  if (state.time < u.reviveAt) return;
  const hall = state.buildings.find(b => b.civId === u.civId && b.type === 'hall');
  const stock = state.civs[u.civId].stock;
  if (!hall || (!u.hero && stock.food < UNIT.reviveFood)) return;
  if (!u.hero) stock.food -= UNIT.reviveFood;
  const a = (u.id * 2.4) % (Math.PI * 2);
  u.pos = { x: hall.pos.x + Math.cos(a) * 6.5, z: hall.pos.z + Math.sin(a) * 6.5 };
  u.hp = u.maxHp; u.activity = 'idle';
}

function engage(state: GameState, u: Unit, dt: number, range: number, buildings = false): boolean {
  const foe = findFoe(state, u, range, buildings);
  if (!foe) return false;
  const reach = isBuilding(foe) ? BUILDINGS[foe.type].radius + 1.4 : 1.7;
  if (!goTo(state, u, foe.pos, reach, dt)) return true;
  u.activity = 'fight';
  if (u.cooldown <= 0) { u.cooldown = UNIT.soldierCooldown; hit(state, foe, UNIT.soldierDamage, u.pos); }
  return true;
}

function soldier(state: GameState, u: Unit, order: Order, dt: number): void {
  if (order.type === 'attack') {
    if (!engage(state, u, dt, UNIT.aggro, true)) goTo(state, u, order.at, 3 + (u.id % 3), dt);
    return;
  }
  const hall = state.buildings.find(b => b.civId === u.civId && b.type === 'hall');
  const post = order.type === 'guard' ? order.at : hall ? { x: hall.pos.x - Math.sign(hall.pos.x) * 11, z: hall.pos.z - Math.sign(hall.pos.z) * 11 } : u.pos;
  const leash = state.civs[u.civId].policy === 'defend' ? 32 : 22;
  if (dist(u.pos, post) < leash && engage(state, u, dt, UNIT.aggro)) return;
  goTo(state, u, post, 2 + (u.id % 4), dt);
}

// ---------- 건물과 승패 ----------

function stepBuilding(state: GameState, b: Building, dt: number): void {
  if (b.progress < 1) return;
  b.cooldown = Math.max(0, b.cooldown - dt);
  if (b.cooldown > 0) return;
  if (b.type === 'tower') {
    const foe = nearest(state.units, b.pos, 17, u => u.civId !== b.civId && u.activity !== 'down');
    if (foe) { b.cooldown = 1.2; hit(state, foe, 12, b.pos); }
    return;
  }
  if (b.type !== 'house' && b.type !== 'barracks') return;
  b.cooldown = 8;
  const soldiers = b.type === 'barracks', stock = state.civs[b.civId].stock;
  const npcs = state.units.filter(u => u.civId === b.civId && !u.hero);
  const built = state.buildings.filter(x => x.civId === b.civId && x.type === b.type && x.progress >= 1).length;
  const have = npcs.filter(u => (u.job === 'soldier') === soldiers).length;
  const cap = soldiers ? 6 + built * 6 : 18 + built * 4;
  const price = soldiers ? 20 : 12;
  if (have >= cap || npcs.length >= MAX_NPC_PER_CIV || stock.food < price) return;
  const squads = state.squads.filter(s => s.civId === b.civId && (s.job === 'soldier') === soldiers);
  const size = (s: Squad) => npcs.filter(u => u.squadId === s.id).length;
  const squad = squads.sort((x, y) => size(x) - size(y))[0];
  if (!squad) return;
  stock.food -= price;
  makeUnit(state, b.civId, squad.id, squad.job as Job, { x: b.pos.x, z: b.pos.z + BUILDINGS[b.type].radius + 1 });
}

function checkWinner(state: GameState): void {
  const alive = state.civs.filter(c => state.buildings.some(b => b.civId === c.id && b.type === 'hall'));
  const win = (id: number, why: string) => { state.winner = id; state.winReason = why; pushEvent(state, `${civName(state, id)}의 승리`); };
  if (alive.length === 1) return win(alive[0].id, '마지막까지 불씨를 지켰습니다');
  for (const c of alive) if (tileShare(state, c.id) >= TERRITORY_WIN) return win(c.id, '대지 대부분을 터전으로 삼았습니다');
  if (state.time >= MATCH_SECONDS) {
    const best = [...alive].sort((a, b) => tileShare(state, b.id) - tileShare(state, a.id))[0];
    if (best) win(best.id, '시간이 끝났을 때 가장 넓은 터전을 가졌습니다');
  }
}
