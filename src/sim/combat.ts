import { ALARM, BUILDINGS, ERAS, FACTIONS, MAX_NPC_PER_CIV, RUIN, UNIT } from './config';
import type { Lookup } from './lookup';
import { blocker, face, goTo, goToBuilding } from './move';
import { gap, isBarrier } from './shape';
import { canHurtBuildings } from './siege';
import { recomputeTerritory } from './territory';
import type { Building, GameState, Order, Squad, Unit, Vec2 } from './types';
import { dist, pushEvent } from './util';
import { makeUnit } from './world';

/** 평화 때는 병사와 영웅만 싸운다. 일꾼은 공방전에서만 다친다. */
function nearestEnemy(state: GameState, L: Lookup, civId: number, from: Vec2, range: number): Unit | null {
  const all = canHurtBuildings(state);
  let best: Unit | null = null, bestD = range * range;
  for (let c = 0; c < L.units.length; c++) if (c !== civId) for (const u of L.units[c]) {
    if (u.activity === 'down' || (!all && u.job !== 'soldier' && !u.hero)) continue;
    const dx = u.pos.x - from.x, dz = u.pos.z - from.z, d = dx * dx + dz * dz;
    if (d < bestD) { bestD = d; best = u; }
  }
  return best;
}

function nearestEnemyBuilding(state: GameState, L: Lookup, civId: number, from: Vec2, range: number, barriers: boolean): Building | null {
  if (!canHurtBuildings(state)) return null;
  let best: Building | null = null, bestD = range;
  for (let c = 0; c < L.buildings.length; c++) if (c !== civId) for (const b of L.buildings[c]) {
    if (b.hp <= 0 || (!barriers && isBarrier(b.type))) continue;
    const d = gap(b, from);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}

/** 공격받기 시작했다고 한 번 알린다. 계속 맞는 동안에는 되풀이하지 않는다. */
function alarm(state: GameState, civId: number, at: Vec2, text: string): void {
  const until = state.time + ALARM.quiet, known = state.alarms.find(a => a.civId === civId && a.until > state.time && dist(a.at, at) < ALARM.radius);
  if (known) { known.until = until; return; }
  state.alarms = state.alarms.filter(a => a.until > state.time);
  state.alarms.push({ civId, at: { ...at }, until });
  pushEvent(state, text, civId, at, 'attacked');
}

function hitUnit(state: GameState, L: Lookup, foe: Unit, damage: number, from: Vec2): void {
  // 공격하러 간 병사가 맞는 것은 당연하므로 알리지 않는다.
  if (foe.job !== 'soldier' || L.squads.get(foe.squadId!)?.order.type !== 'attack')
    alarm(state, foe.civId, foe.pos, foe.hero ? '공격받고 있습니다' : foe.job === 'soldier' ? '병사들이 공격받고 있습니다' : '시민이 공격받고 있습니다');
  foe.hp -= damage;
  if (foe.hp > 0) return;
  foe.hp = 0; foe.activity = 'down'; foe.carry = null; foe.nav = null; foe.target = null;
  foe.reviveAt = state.time + (foe.hero ? UNIT.reviveHero : canHurtBuildings(state) ? UNIT.reviveSiege : UNIT.reviveNpc);
  if (foe.hero) { foe.facing = Math.atan2(from.x - foe.pos.x, from.z - foe.pos.z); pushEvent(state, '쓰러졌습니다. 곧 화톳마루에서 일어납니다.', foe.civId, foe.pos); }
}

function hitBuilding(state: GameState, L: Lookup, b: Building, damage: number, by: number): void {
  if (!canHurtBuildings(state)) return;
  const tools = L.buildings[by].some(x => x.type === 'workshop' && x.progress >= 1) ? UNIT.siegeToolBonus : 1;
  alarm(state, b.civId, b.pos, `공격받고 있습니다: ${BUILDINGS[b.type].name}`);
  b.hp -= damage * UNIT.buildingDamageScale * tools;
  b.hurtBy = by; b.hurtAt = state.time;
}

const soldierDamage = (state: GameState, u: Unit) => UNIT.soldierDamage * ERAS[state.civs[u.civId].era].soldierDamage;

export function heroAttack(state: GameState, L: Lookup, u: Unit): void {
  u.activity = 'fight';
  if (u.cooldown > 0) return;
  u.cooldown = UNIT.heroCooldown;
  const foe = nearestEnemy(state, L, u.civId, u.pos, 2.8);
  if (foe) { face(u, foe.pos); hitUnit(state, L, foe, UNIT.heroDamage, u.pos); return; }
  const b = nearestEnemyBuilding(state, L, u.civId, u.pos, 2.8, true);
  if (b) { face(u, b.pos); hitBuilding(state, L, b, UNIT.heroDamage, u.civId); }
}

export function revive(state: GameState, L: Lookup, u: Unit): void {
  if (state.time < u.reviveAt) return;
  const hall = L.halls[u.civId], stock = state.civs[u.civId].stock;
  if (!hall || (!u.hero && stock.food < UNIT.reviveFood)) return;
  if (!u.hero) stock.food -= UNIT.reviveFood;
  const a = (u.id * 2.4) % (Math.PI * 2);
  u.pos = { x: hall.pos.x + Math.cos(a) * 6.5, z: hall.pos.z + Math.sin(a) * 6.5 };
  u.hp = u.maxHp; u.activity = 'idle'; u.thinkAt = 0;
}

function strike(state: GameState, L: Lookup, u: Unit, b: Building): void {
  face(u, b.pos); u.activity = 'fight';
  if (u.cooldown <= 0) { u.cooldown = UNIT.soldierCooldown; hitBuilding(state, L, b, soldierDamage(state, u), u.civId); }
}

const findBarrier = (L: Lookup, u: Unit): Building | null => {
  if (u.target === null) return null;
  for (const list of L.buildings) for (const b of list) if (b.id === u.target && b.hp > 0) return b;
  return null;
};

/** 걷다가 적의 성벽이나 성문에 막히면 부순다. 동료가 이미 뚫고 있는 곳이 가까우면 거기로 모인다. */
function march(state: GameState, L: Lookup, u: Unit, dt: number, walk: () => void): void {
  if (!canHurtBuildings(state)) { u.target = null; return walk(); }
  let wall = findBarrier(L, u);
  if (!wall) {
    wall = blocker(L, u);
    if (!wall) { u.target = null; return walk(); }
    for (const list of L.buildings) for (const b of list) {
      if (b.civId === wall.civId && isBarrier(b.type) && b.hp > 0 && b.hp < wall.hp && b.hurtBy === u.civId && state.time - b.hurtAt < 5 && gap(b, u.pos) < 16) wall = b;
    }
    u.target = wall.id;
  }
  if (gap(wall, u.pos) <= 1.8) strike(state, L, u, wall);
  else goToBuilding(state, L, u, wall, 1.6, dt);
}

export function engage(state: GameState, L: Lookup, u: Unit, dt: number, range: number): boolean {
  if (state.time < u.thinkAt) return false; // 적이 없으면 잠깐 뒤에 다시 둘러본다.
  const foe = nearestEnemy(state, L, u.civId, u.pos, range);
  if (!foe) { u.thinkAt = state.time + 0.25; return false; }
  if (dist(foe.pos, u.pos) > 1.7) { march(state, L, u, dt, () => goTo(state, L, u, foe.pos, 1.7, dt)); return true; }
  face(u, foe.pos); u.activity = 'fight';
  if (u.cooldown <= 0) { u.cooldown = UNIT.soldierCooldown; hitUnit(state, L, foe, soldierDamage(state, u), u.pos); }
  return true;
}

export function soldier(state: GameState, L: Lookup, u: Unit, order: Order, dt: number): void {
  if (order.type === 'attack') {
    if (engage(state, L, u, dt, UNIT.aggro)) return;
    // 성벽은 길을 막을 때나 콕 집어 공격하라고 했을 때만 부순다.
    const picked = nearestEnemyBuilding(state, L, u.civId, order.at, 2, true);
    const b = picked && dist(u.pos, order.at) < UNIT.aggro ? picked : nearestEnemyBuilding(state, L, u.civId, u.pos, UNIT.aggro, false);
    if (b) { if (gap(b, u.pos) <= 1.4) strike(state, L, u, b); else march(state, L, u, dt, () => goToBuilding(state, L, u, b, 1.4, dt)); return; }
    march(state, L, u, dt, () => goTo(state, L, u, order.at, 3 + (u.id % 3), dt));
    return;
  }
  const hall = L.halls[u.civId];
  const post = order.type === 'guard' ? order.at : hall ? { x: hall.pos.x - Math.sign(hall.pos.x) * 11, z: hall.pos.z - Math.sign(hall.pos.z) * 11 } : u.pos;
  const leash = state.civs[u.civId].policy === 'defend' ? 32 : 22;
  if (dist(u.pos, post) < leash && engage(state, L, u, dt, UNIT.aggro)) return;
  u.target = null;
  goTo(state, L, u, post, 2 + (u.id % 4), dt);
}

export function stepBuilding(state: GameState, L: Lookup, b: Building, dt: number): void {
  if (b.progress < 1) return;
  b.cooldown = Math.max(0, b.cooldown - dt);
  if (b.cooldown > 0) return;
  if (b.type === 'tower' || b.type === 'hall') {
    const tower = b.type === 'tower', foe = nearestEnemy(state, L, b.civId, b.pos, tower ? UNIT.towerRange : UNIT.hallRange);
    if (foe) { b.cooldown = 1.2; hitUnit(state, L, foe, (tower ? UNIT.towerDamage : UNIT.hallDamage) * ERAS[state.civs[b.civId].era].soldierDamage, b.pos); }
    else b.cooldown = 0.25;
    return;
  }
  if (b.type !== 'house' && b.type !== 'barracks') return;
  b.cooldown = 8;
  const soldiers = b.type === 'barracks', stock = state.civs[b.civId].stock;
  const npcs = state.units.filter(u => u.civId === b.civId && !u.hero);
  const built = L.buildings[b.civId].filter(x => x.type === b.type && x.progress >= 1).length;
  const have = npcs.filter(u => (u.job === 'soldier') === soldiers).length;
  const price = soldiers ? UNIT.soldierFood : UNIT.workerFood;
  if (have >= (soldiers ? 6 + built * 6 : 18 + built * 4) || npcs.length >= MAX_NPC_PER_CIV || stock.food < price) return;
  const size = (s: Squad) => npcs.filter(u => u.squadId === s.id).length;
  const squad = state.squads.filter(s => s.civId === b.civId && (s.job === 'soldier') === soldiers).sort((x, y) => size(x) - size(y))[0];
  if (!squad) return;
  stock.food -= price;
  makeUnit(state, b.civId, squad.id, squad.job, { x: b.pos.x, z: b.pos.z + BUILDINGS[b.type].radius + 1 });
}

export const civName = (state: GameState, id: number) => FACTIONS[state.civs[id].factionId].name;

/** 무너진 건물을 치운다. 봉화대 자리는 무너뜨린 쪽이 한동안 차지할 수 있다. */
export function clearFallen(state: GameState): void {
  if (state.ruins.some(r => r.until <= state.time)) state.ruins = state.ruins.filter(r => r.until > state.time);
  if (!state.buildings.some(b => b.hp <= 0)) return;
  for (const b of state.buildings) if (b.hp <= 0) {
    pushEvent(state, `${civName(state, b.civId)}의 ${BUILDINGS[b.type].name} 무너짐`, b.progress >= 1 ? null : b.civId, b.pos);
    if (b.type === 'hall') { // 중심을 잃은 문명은 물러나고 땅이 빈다.
      for (const x of state.buildings) if (x.civId === b.civId) x.hp = 0;
      for (const u of state.units) if (u.civId === b.civId && u.activity !== 'down') { u.hp = 0; u.activity = 'down'; u.reviveAt = state.time; }
    } else if (b.type === 'outpost' && b.progress >= 1 && b.hurtBy !== null && b.hurtBy !== b.civId) {
      state.ruins.push({ id: state.nextId++, pos: { ...b.pos }, civId: b.civId, byCiv: b.hurtBy, until: state.time + RUIN.seconds });
      pushEvent(state, '봉화대를 무너뜨렸습니다. 그 자리에 우리 봉화대를 세울 수 있습니다.', b.hurtBy, b.pos);
    }
  }
  state.buildings = state.buildings.filter(b => b.hp > 0);
  recomputeTerritory(state);
}

