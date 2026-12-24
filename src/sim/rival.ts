import { BUILDINGS, SIEGE, UNIT } from './config';
import { along, isBarrier } from './shape';
import { buildingCount, buildingLimit, buildingLock, canAfford, claimedTiles, placementProblem, ruinFor } from './territory';
import type { Building, BuildingType, Civ, Command, Difficulty, Era, GameState, Order, Policy, ResourceKind, Unit, Vec2 } from './types';
import { dist, length, nearest, random } from './util';

interface Skill {
  /** 동시에 벌이는 공사 수 */
  sites: number;
  /** 시대별 목표 수 */
  goal: Partial<Record<BuildingType, Record<Era, number>>>;
  walls: number;
  /** 우리 병력이 상대의 몇 배일 때 공격하는가 */
  courage: number;
  /** 화톳마루를 노리기 시작하는 공방전 차수 */
  hallRound: number;
  /** 한 번 공방전에서 공격하는 시간(초) */
  push: number;
}

const SKILLS: Record<Difficulty, Skill> = {
  easy: {
    sites: 1, walls: 3, courage: 1.1, hallRound: 4, push: 210,
    goal: { house: { 0: 1, 1: 2, 2: 3 }, storehouse: { 0: 1, 1: 1, 2: 2 }, barracks: { 0: 1, 1: 1, 2: 2 }, workshop: { 0: 1, 1: 1, 2: 1 }, outpost: { 0: 2, 1: 5, 2: 8 }, tower: { 0: 0, 1: 1, 2: 3 } },
  },
  normal: {
    sites: 2, walls: 5, courage: 0.85, hallRound: 2, push: 330,
    goal: { house: { 0: 2, 1: 3, 2: 3 }, storehouse: { 0: 1, 1: 2, 2: 3 }, barracks: { 0: 1, 1: 2, 2: 2 }, workshop: { 0: 1, 1: 1, 2: 2 }, outpost: { 0: 4, 1: 8, 2: 14 }, tower: { 0: 0, 1: 3, 2: 6 } },
  },
};
/** 먼저 갖출 것부터. 같은 건물이 여러 번 나오면 그만큼 지은 뒤 다음으로 넘어간다. */
const OPENING: BuildingType[] = ['house', 'storehouse', 'outpost', 'barracks', 'workshop', 'outpost'];

/** 상대 문명의 AI 지휘관. 유저와 똑같이 명령만 내린다. */
export function thinkRival(state: GameState, civ: Civ): Command[] {
  const mine = state.buildings.filter(b => b.civId === civ.id), hall = mine.find(b => b.type === 'hall');
  if (!hall) return [];
  const skill = SKILLS[state.difficulty];
  return [...manage(state, civ, mine, hall, skill), ...lead(state, civ, mine, hall, skill)];
}

// ---------- 살림 ----------

function manage(state: GameState, civ: Civ, mine: Building[], hall: Building, skill: Skill): Command[] {
  const out: Command[] = [];
  let short: ResourceKind | null = null;
  const sites = mine.filter(b => b.progress < 1);
  const ruin = state.ruins.find(r => r.byCiv === civ.id && r.until > state.time && ruinFor(state, civ.id, r.pos)
    && !state.units.some(u => u.civId !== civ.id && u.activity !== 'down' && dist(u.pos, r.pos) < 18));
  if (ruin && !placementProblem(state, civ.id, 'outpost', ruin.pos)) out.push({ type: 'place', civId: civ.id, building: 'outpost', at: { ...ruin.pos } });
  else if (sites.length < skill.sites && state.siege.phase !== 'active') {
    const next = nextBuilding(state, civ, skill);
    if (next) {
      const cost = BUILDINGS[next].cost;
      short = (['stone', 'wood'] as const).find(k => civ.stock[k] < cost[k]) ?? null;
      const at = short ? null : isBarrier(next) ? wallSpot(state, civ, hall, next, skill) : findSpot(state, civ, next, mine, hall);
      if (at) out.push({ type: 'place', civId: civ.id, building: next, at: at.at, rot: at.rot });
    }
  }
  // 모자란 자재가 있으면 채집 한 조를 그쪽으로 돌린다.
  const lacking = civ.stock.food < 25 ? 'food' : short;
  const crew = state.squads.find(s => s.civId === civ.id && s.job === 'gatherer');
  const now = crew?.order.type === 'gather' ? crew.order.kind : null;
  if (crew && now !== lacking) out.push(order(civ, crew.id, lacking ? { type: 'gather', kind: lacking } : { type: 'auto' }));
  const policy: Policy = state.siege.phase !== 'peace' ? 'defend' : civ.stock.food < 25 ? 'food' : short ? 'build' : 'balanced';
  if (policy !== civ.policy) out.push({ type: 'setPolicy', civId: civ.id, policy });
  return out;
}

const order = (civ: Civ, squadId: number, o: Order): Command => ({ type: 'squadOrder', civId: civ.id, squadId, order: o });

function nextBuilding(state: GameState, civ: Civ, skill: Skill): BuildingType | null {
  const have = (t: BuildingType) => buildingCount(state, civ.id, t);
  const goal = (t: BuildingType) => Math.min(skill.goal[t]?.[civ.era] ?? 0, buildingLimit(t, civ.era));
  const need = new Map<BuildingType, number>();
  for (const t of OPENING) {
    need.set(t, (need.get(t) ?? 0) + 1);
    if (have(t) < Math.min(need.get(t)!, goal(t))) return t;
  }
  // 남은 목표 가운데 가장 덜 채운 것. 바로 지을 수 있으면 조금 먼저 고른다.
  let best: BuildingType | null = null, bestScore = 1;
  for (const t of ['outpost', 'barracks', 'tower', 'house', 'storehouse', 'workshop'] as BuildingType[]) {
    if (!goal(t) || have(t) >= goal(t) || buildingLock(state, civ.id, t)) continue;
    const score = have(t) / goal(t) - (canAfford(civ.stock, BUILDINGS[t].cost) ? 0.2 : 0);
    if (score < bestScore) { bestScore = score; best = t; }
  }
  if (best) return best;
  if (civ.era < 1) return null;
  if (!have('gate')) return 'gate';
  return have('wall') < skill.walls - 1 ? 'wall' : null;
}

function findSpot(state: GameState, civ: Civ, type: BuildingType, mine: Building[], hall: Building): { at: Vec2; rot: number } | null {
  const claims = mine.filter(b => BUILDINGS[b.type].claim > 0 && b.progress >= 1);
  let best: Vec2 | null = null, bestScore = -Infinity;
  for (let i = 0; i < 30; i++) {
    const wide = type === 'outpost', base = wide || type === 'tower' ? claims[Math.floor(random(state) * claims.length)] ?? hall : hall;
    const a = random(state) * Math.PI * 2, r = wide ? 14 + random(state) * 26 : 8 + random(state) * 13;
    const at = { x: base.pos.x + Math.cos(a) * r, z: base.pos.z + Math.sin(a) * r };
    const near = state.nodes.reduce((n, x) => n + (dist(x.pos, at) < 14 ? 1 : 0), 0);
    const score = wide ? claimedTiles(type, at).filter(t => state.tiles[t] === -1).length + near * 0.15 - dist(at, hall.pos) * 0.05
      : type === 'storehouse' ? near - (nearest(mine.filter(b => b.type === 'storehouse'), at, 14) ? 20 : 0) : -r * 0.1;
    if (score > bestScore && !placementProblem(state, civ.id, type, at)) { best = at; bestScore = score; }
  }
  return best && { at: best, rot: 0 };
}

/** 지도 가운데를 보는 쪽에 성문을 두고 양옆으로 성벽을 잇는다. */
function wallSpot(state: GameState, civ: Civ, hall: Building, type: BuildingType, skill: Skill): { at: Vec2; rot: number } | null {
  const d = length(hall.pos.x, hall.pos.z) || 1, dx = -hall.pos.x / d, dz = -hall.pos.z / d;
  const rot = Math.atan2(-dx, -dz), dir = along(rot);
  const gate = state.buildings.find(b => b.civId === civ.id && b.type === 'gate');
  if (type === 'gate') {
    for (let r = 15; r < 21; r++) {
      const at = { x: hall.pos.x + dx * r, z: hall.pos.z + dz * r };
      if (!placementProblem(state, civ.id, type, at, rot)) return { at, rot };
    }
    return null;
  }
  if (!gate) return null;
  for (let i = 1; i <= skill.walls; i++) for (const side of [-1, 1]) {
    const at = { x: gate.pos.x + dir.x * 3.5 * i * side, z: gate.pos.z + dir.z * 3.5 * i * side };
    if (!placementProblem(state, civ.id, type, at, rot)) return { at, rot };
  }
  return null;
}

// ---------- 싸움 ----------

const power = (us: Unit[], state: GameState): number => us.reduce((n, u) => n + (u.hero ? 3 : 1 + state.civs[u.civId].era * 0.4), 0);

function lead(state: GameState, civ: Civ, mine: Building[], hall: Building, skill: Skill): Command[] {
  const squad = state.squads.find(s => s.civId === civ.id && s.job === 'soldier');
  if (!squad) return [];
  const fighters = state.units.filter(u => u.activity !== 'down' && (u.job === 'soldier' || u.hero));
  const ours = fighters.filter(u => u.civId === civ.id), foes = fighters.filter(u => u.civId !== civ.id);
  const send = (o: Order): Command[] => {
    const now = squad.order, same = now.type === o.type && (!('at' in now) || !('at' in o) || !now.at || !o.at || dist(now.at, o.at) < 3);
    return same ? [] : [order(civ, squad.id, o)];
  };
  const { phase, until, round } = state.siege;
  if (phase === 'peace') return send({ type: 'auto' });
  if (phase === 'warning') {
    // 지도 가운데 쪽에 병력을 모은다.
    const d = length(hall.pos.x, hall.pos.z) || 1;
    return send({ type: 'guard', at: { x: hall.pos.x * (1 - 13 / d), z: hall.pos.z * (1 - 13 / d) } });
  }
  const threat = nearest(foes, hall.pos, Infinity, f => mine.some(b => !isBarrier(b.type) && dist(b.pos, f.pos) < 16));
  const total = state.units.filter(u => u.civId === civ.id && u.job === 'soldier').length;
  const attacking = squad.order.type === 'attack';
  const time = SIEGE.length - (until - state.time) < skill.push;
  // 공격 중에는 병력이 크게 줄 때만 물러난다.
  const strong = attacking ? ours.length >= Math.max(3, total * 0.35) : ours.length >= Math.max(5, total * 0.8);
  if (time && strong && (attacking || !threat)) {
    const target = pickTarget(state, civ, hall, ours, foes, round >= skill.hallRound, skill);
    if (target) return send({ type: 'attack', at: { ...target.pos } });
  }
  return send(threat ? { type: 'guard', at: { ...threat.pos } } : { type: 'auto' });
}

/** 약하고 가까운 곳부터. 지키는 병력이 많으면 건드리지 않는다. */
function pickTarget(state: GameState, civ: Civ, hall: Building, ours: Unit[], foes: Unit[], hallToo: boolean, skill: Skill): Building | null {
  const mine = power(ours, state);
  let best: Building | null = null, bestScore = Infinity;
  for (const b of state.buildings) {
    if (b.civId === civ.id || isBarrier(b.type) || (b.type === 'hall' && !hallToo)) continue;
    const guard = power(foes.filter(f => f.civId === b.civId && dist(f.pos, b.pos) < 24), state)
      + state.buildings.reduce((n, x) => n + (x.civId === b.civId && x.progress >= 1 && (x.type === 'tower' || x.type === 'hall') && dist(x.pos, b.pos) < UNIT.towerRange ? 1.5 : 0), 0);
    if (guard * skill.courage > mine) continue;
    const score = dist(b.pos, hall.pos) * 0.5 + guard * 3 + (b.type === 'outpost' ? 0 : b.type !== 'hall' ? 18 : state.siege.round >= SIEGE.starts.length ? -30 : 25);
    if (score < bestScore) { bestScore = score; best = b; }
  }
  return best;
}
