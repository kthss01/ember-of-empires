import { BUILDINGS, HERO, MERC, NPC } from './config';
import { splitPay } from './civs';
import { HIRABLE, NPCS } from './items';
import { atWar, ownerAt } from './law';
import { nearBuildings, type Lookup } from './lookup';
import { face, goTo } from './move';
import { batter, brawl, isRanged, leaveDanger, makeNpc, march, mindOf, seek, skirmish, unitById } from './npc';
import { escorted } from './ride-crew';
import { rideAlong } from './ride-mates';
import { gap, isBarrier, pushOut } from './shape';
import { maxHpOf, speedOf, upkeepRate } from './stats';
import { knows } from './techs';
import { mercFull, mercLimit } from './territory';
import type { Building, Civ, Command, GameState, Order, Unit, UnitKind, Vec2 } from './types';
import { dist, length, pushEvent } from './util';
import { runFrom } from './wild';

type Merc = Exclude<UnitKind, 'hero'>;
const mercsOf = (state: GameState, civId: number): Unit[] => state.units.filter(u => u.civId === civId && u.squadId !== null && u.activity !== 'down');
export const mercCount = (state: GameState, civId: number): number => mercsOf(state, civId).length;
export { mercLimit };
export const mercPrice = (civ: Civ, kind: Merc): number => Math.round(NPCS[kind].gold * (knows(civ, 'trade') ? MERC.discount : 1));
/** 1분마다 드는 유지비 */
export const upkeepOf = (state: GameState, civId: number): number => mercsOf(state, civId).reduce((n, u) => n + NPCS[u.kind as Merc].upkeep, 0) * upkeepRate(state, civId);
/** 유지비로 1분마다 나가는 곡식과 금. 곡식으로 내는 문명이 아니면 모두 금이다. */
export const upkeepPay = (state: GameState, civId: number): { food: number; gold: number } => splitPay(state.civs[civId], upkeepOf(state, civId));
/** 지금 이 용병을 고용할 수 없는 이유. 고용 화면에도 쓴다. */
export function hireProblem(state: GameState, u: Unit, kind: UnitKind): string | null {
  const civ = state.civs[u.civId];
  if (kind === 'hero' || !HIRABLE.includes(kind)) return '고용할 수 없는 용병입니다';
  if (NPCS[kind].era > civ.era) return '아직 이 용병이 찾아오지 않는 시대입니다';
  if (kind === 'musketeer' && !knows(civ, 'gunpowder')) return "'화약' 기술을 먼저 배워야 합니다";
  if (!barracksNear(state, u)) return '수련터 가까이에서 고용할 수 있습니다';
  const limit = mercLimit(state, u.civId);
  if (mercCount(state, u.civId) >= limit) return mercFull(state, u.civId) ? `용병은 ${limit}명까지 거느릴 수 있습니다` : `용병은 지금 ${limit}명까지 거느릴 수 있습니다. 살림집을 짓거나 땅을 넓히면 늘어납니다`;
  return civ.stock.gold < mercPrice(civ, kind) ? `금이 ${mercPrice(civ, kind)} 필요합니다` : null;
}
const barracksNear = (state: GameState, u: Unit): Building | undefined => state.buildings.find(b => b.civId === u.civId && b.type === 'barracks' && b.progress >= 1 && gap(b, u.pos) < HERO.near);

/** 용병 고용. 다루지 않는 명령이면 undefined */
export function mercCommand(state: GameState, u: Unit, cmd: Command): string | null | undefined {
  if (cmd.type !== 'hire') return undefined;
  const problem = hireProblem(state, u, cmd.kind);
  if (problem) return problem;
  const kind = cmd.kind as Merc, civ = state.civs[u.civId], b = barracksNear(state, u)!;
  civ.stock.gold -= mercPrice(civ, kind); civ.deeds.hired++;
  let squad = state.squads.find(s => s.civId === u.civId && s.kind === kind);
  if (!squad) { squad = { id: state.nextId++, civId: u.civId, name: `${NPCS[kind].name} 조`, kind, order: { type: 'auto' } }; state.squads.push(squad); }
  const dx = u.pos.x - b.pos.x, dz = u.pos.z - b.pos.z, d = length(dx, dz) || 1, r = BUILDINGS.barracks.radius + 0.8;
  const x = makeNpc(state, u.civId, kind, { x: b.pos.x + (dx / d) * r, z: b.pos.z + (dz / d) * r });
  x.squadId = squad.id;
  pushEvent(state, `새 용병이 왔습니다: ${NPCS[kind].name}`, u.civId, b.pos);
  return null;
}

/** 유지비와 빈 조 정리 (1초에 한 번) */
export function stepMercs(state: GameState): void {
  for (const civ of state.civs) {
    if (civ.wild) continue;
    const mine = mercsOf(state, civ.id);
    // 진법을 배우면 이미 거느린 용병도 튼튼해진다.
    for (const u of mine) { const max = maxHpOf(state, u); if (max !== u.maxHp) { u.hp *= max / u.maxHp; u.maxHp = max; } }
    if (!mine.length) { if (civ.debt) civ.debt = 0; continue; }
    const pay = splitPay(civ, upkeepOf(state, civ.id) / 60), due = pay.gold;
    civ.stock.food -= pay.food;
    if (civ.stock.gold >= due) { civ.stock.gold -= due; if (civ.debt) civ.debt--; continue; }
    civ.stock.gold = 0; civ.debt = (civ.debt ?? 0) + 1;
    if (civ.debt >= MERC.leave && (civ.debt - MERC.leave) % MERC.every === 0) {
      const gone = mine.reduce((a, b) => (NPCS[b.kind as Merc].upkeep > NPCS[a.kind as Merc].upkeep ? b : a));
      state.units = state.units.filter(u => u !== gone);
      pushEvent(state, `유지비를 받지 못한 용병이 떠났습니다: ${NPCS[gone.kind as Merc].name}`, civ.id, gone.pos);
    } else if (civ.debt % MERC.warn === 1) pushEvent(state, '용병에게 줄 금이 떨어졌습니다. 곧 금을 마련하지 못하면 용병이 떠납니다.', civ.id);
  }
  if (state.squads.some(s => !state.units.some(u => u.squadId === s.id))) state.squads = state.squads.filter(s => state.units.some(u => u.squadId === s.id));
}

// ---------- 대형 ----------

/** 앞줄부터 방패잡이, 창잡이, 활잡이, 총잡이 */
const RANK: Partial<Record<UnitKind, number>> = { bulwark: 0, pikeman: 1, archer: 2, musketeer: 3 };
const sameOrder = (a: Order, b: Order): boolean => a.type === b.type && (!('at' in a) || !('at' in b) || dist(a.at, b.at) < 4) && (a.type !== 'follow' || b.type !== 'follow' || a.unitId === b.unitId);
/** 무기를 든 주민 */
export const isMilitia = (u: Unit): boolean => u.kind === 'villager' && u.job === 'soldier' && u.inside === undefined;
const AUTO: Order = { type: 'auto' };
/** 지금 따르는 명령. 용병은 조의 명령을, 민병은 문명이 주민에게 내린 명령을 따른다. */
function orderOf(state: GameState, L: Lookup, u: Unit): Order {
  if (u.squadId !== null) return L.squads.get(u.squadId)?.order ?? AUTO;
  const folk = state.civs[u.civId].folk;
  return folk?.war === 'follow' && folk.leadId !== undefined ? { type: 'follow', unitId: folk.leadId } : AUTO;
}
/** 같은 명령을 받은 용병과 민병은 조가 달라도 한 대형으로 선다. */
function groupOf(state: GameState, L: Lookup, u: Unit, order: Order): Unit[] {
  return L.units[u.civId].filter(x => (x.squadId !== null || isMilitia(x)) && x.activity !== 'down' && sameOrder(orderOf(state, L, x), order));
}
/** 대형에서 내가 설 자리. at이 앞줄 가운데이고 dir이 앞쪽이다. */
export function slotOf(L: Lookup, u: Unit, group: Unit[], at: Vec2, dir: Vec2): Vec2 {
  const WIDE = 5, rank = (x: Unit) => RANK[x.kind] ?? (isRanged(x) ? 3 : 1);
  let line = 0;
  for (let r = 0; r < rank(u); r++) line += Math.ceil(group.reduce((n, x) => n + (rank(x) === r ? 1 : 0), 0) / WIDE);
  const row = group.filter(x => rank(x) === rank(u)).sort((a, b) => a.id - b.id), i = row.indexOf(u), sub = Math.floor(i / WIDE), n = Math.min(WIDE, row.length - sub * WIDE);
  const back = (line + sub) * MERC.gap, side = ((i % WIDE) - (n - 1) / 2) * MERC.gap;
  const p = { x: at.x - dir.x * back - dir.z * side, z: at.z - dir.z * back + dir.x * side };
  for (const b of nearBuildings(L, p)) if (b.type !== 'gate') pushOut(b, p, 0.7);
  return p;
}
const toward = (a: Vec2, b: Vec2): Vec2 | null => { const d = length(b.x - a.x, b.z - a.z); return d > 0.5 ? { x: (b.x - a.x) / d, z: (b.z - a.z) / d } : null; };
const middle = (us: Unit[]): Vec2 => ({ x: us.reduce((n, u) => n + u.pos.x, 0) / us.length, z: us.reduce((n, u) => n + u.pos.z, 0) / us.length });

// ---------- 명령 ----------

/** 아직 잠든 야영지는 명령 없이 건드리지 않는다. 상대 용병은 늘 깨어 있다. */
const awake = (foe: Unit): boolean => !foe.mind || foe.squadId !== null || foe.kind === 'villager' || foe.mind.mode !== 'rest';

/** 용병이나 민병 한 명의 한 틱. 명령마다 어디에 서고, 누구를 어디까지 쫓는지가 다르다. */
export function mercMove(state: GameState, L: Lookup, u: Unit, dt: number): void {
  const m = mindOf(u), hall = L.halls[u.civId], war = atWar(state);
  let order = orderOf(state, L, u);
  const leader = order.type === 'follow' ? unitById(L, order.unitId) : null;
  if (order.type === 'follow' && !leader) order = AUTO; // 따르던 사람이 쓰러지면 마을로 돌아간다.
  if ((u.vehicleId !== null || leader?.vehicleId) && rideAlong(state, L, u, leader, dt)) return;
  if (leaveDanger(state, u, dt)) return;
  if (m.mode === 'flee') { if (state.time < m.until && m.spot) { goTo(state, L, u, m.spot, 1, dt, 1.1); return; } m.mode = 'rest'; m.spot = null; }

  const group = groupOf(state, L, u, order), home = hall ? hall.pos : m.home, center = { x: 0, z: 0 };
  let at: Vec2, dir: Vec2, pace = 1, find: () => Unit | null;
  if (leader) {
    // 따라가기: 앞장선 사람의 뒤에 서고, 그 사람의 싸움만 거든다.
    dir = toward(middle(group), leader.pos) ?? { x: Math.sin(leader.facing), z: Math.cos(leader.facing) };
    at = { x: leader.pos.x - dir.x * 2, z: leader.pos.z - dir.z * 2 };
    const far = dist(u.pos, leader.pos), busy = state.time - leader.foughtAt < 5;
    pace = far > 14 ? 1.7 : far > 6 ? 1.35 : 1;
    find = () => (far > 16 ? null : seek(state, L, u, leader.pos, MERC.leash.follow, foe => busy || (awake(foe) && (war || state.civs[foe.civId].wild || state.time - foe.foughtAt < 3))));
  } else if (order.type === 'guard') {
    // 지키기: 자리를 떠나지 않는다. 닿는 적만 상대한다.
    const post = order.at;
    at = post; dir = toward(home, post) ?? toward(post, center) ?? { x: 0, z: 1 };
    find = () => seek(state, L, u, post, isRanged(u) ? NPC.range.far + 2 : MERC.leash.guard, awake);
  } else if (order.type === 'attack') {
    // 공격: 줄을 맞춰 나아가며 만나는 적을 모두 상대한다.
    const goal = order.at, mid = middle(group);
    at = goal; dir = toward(mid, goal) ?? toward(home, goal) ?? { x: 0, z: 1 };
    const slow = group.reduce((n, x) => Math.min(n, speedOf(state, x)), 99), mine = dist(u.pos, goal), all = dist(mid, goal);
    pace = Math.min(1, slow / speedOf(state, u)) * (mine < all - 3 && all > 8 ? 0.5 : 1);
    find = () => seek(state, L, u, u.pos, NPC.aggro + 2, foe => dist(foe.pos, mid) < MERC.leash.attack);
  } else {
    // 마을 지키기: 우리 땅에 들어온 적을 찾아가 쫓아낸다. 공격받는 곳이 있으면 그쪽으로 모인다.
    // 민병은 화톳마루 둘레만 지킨다. 먼 봉화대는 용병과 플레이어의 몫이다.
    const reach = u.kind === 'villager' ? MERC.leash.folk : Infinity, inReach = (p: Vec2) => reach === Infinity || dist(p, home) < reach;
    const out = toward(home, center) ?? { x: 0, z: 1 }, alarm = state.alarms.find(a => a.civId === u.civId && a.until > state.time && ownerAt(state, a.at) === u.civId && inReach(a.at));
    at = alarm ? alarm.at : { x: home.x + out.x * 12, z: home.z + out.z * 12 }; dir = out;
    pace = alarm ? 1.2 : 1;
    find = () => seek(state, L, u, u.pos, 48, foe => inReach(foe.pos) && (ownerAt(state, foe.pos) === u.civId || (dist(foe.pos, u.pos) < MERC.leash.auto && state.time - foe.foughtAt < 3 && dist(u.pos, home) < 45)));
  }

  // 우리 충차나 탱크를 치는 적이 있으면 다른 싸움보다 그것부터 떼어 낸다.
  const ward = order.type === 'guard' || u.kind === 'villager' ? null : escorted(state, u.civId, u.pos, MERC.escort.from);
  let foe = unitById(L, u.target);
  if (state.time >= u.thinkAt) {
    u.thinkAt = state.time + 0.35;
    foe = (ward && ((state.time - (ward.hurtAt ?? -9) < 4 && seek(state, L, u, ward.pos, MERC.escort.foe, x => x.id === ward.hurtBy)) || seek(state, L, u, ward.pos, MERC.escort.foe, awake, ward.pos))) ?? find();
    if (foe) u.target = foe.id; else if (u.target !== null && !isWall(state, u.target)) u.target = null;
  }
  if (foe) {
    if (u.hp < u.maxHp * 0.22 && u.kind !== 'bulwark' && state.time > m.until + 20) { runFrom(state, u, m, foe.pos, 3.5, 12); return; }
    return fight(state, L, u, foe, order, at, dt);
  }
  const b = war ? wreck(state, L, u, order, leader) : null;
  if (b) return batter(state, L, u, b, dt);
  const slot = slotOf(L, u, group, at, dir), walk = () => { if (goTo(state, L, u, slot, 0.7, dt, pace)) face(u, { x: u.pos.x + dir.x, z: u.pos.z + dir.z }); };
  if (order.type === 'attack') march(state, L, u, dt, walk); else walk();
}
const isWall = (state: GameState, id: number): boolean => state.buildings.some(b => b.id === id && isBarrier(b.type));

function fight(state: GameState, L: Lookup, u: Unit, foe: Unit, order: Order, post: Vec2, dt: number): void {
  if (isRanged(u)) {
    // 지키는 활잡이는 자리에서만 쏜다.
    if (order.type === 'guard' && dist(foe.pos, u.pos) > NPC.range.far) { face(u, foe.pos); return; }
    return skirmish(state, L, u, foe, u.kind === 'musketeer' ? 0.2 : 0.5, dt, NPC.range.far);
  }
  if (order.type === 'guard' && dist(foe.pos, post) > MERC.leash.guard && dist(foe.pos, u.pos) > 4) { face(u, foe.pos); return; }
  const shield = u.kind === 'bulwark';
  march(state, L, u, dt, () => brawl(state, L, u, foe, { rest: shield ? 0.7 : 0.5, ring: shield ? 2.6 : 3.4, shield }, dt));
}

/** 공방전에서 부술 건물. 공격 명령은 가리킨 곳 둘레를, 따라가는 용병은 앞장선 사람이 때리는 건물을 부순다. */
function wreck(state: GameState, L: Lookup, u: Unit, order: Order, leader: Unit | null): Building | null {
  let best: Building | null = null, bestD = Infinity;
  if (order.type !== 'attack' && !leader) return null;
  for (let c = 0; c < L.buildings.length; c++) if (c !== u.civId) for (const b of L.buildings[c]) {
    if (b.hp <= 0) continue;
    if (leader) { if (b.hurtBy !== u.civId || state.time - b.hurtAt > 4 || gap(b, leader.pos) > 9) continue; }
    else {
      const at = (order as { at: Vec2 }).at, picked = gap(b, at) < 1.5;
      if (dist(u.pos, at) > 26 || (!picked && (isBarrier(b.type) || gap(b, at) > 20))) continue;
      if (picked) return b;
    }
    const d = gap(b, u.pos);
    if (d < bestD) { bestD = d; best = b; }
  }
  return best;
}
