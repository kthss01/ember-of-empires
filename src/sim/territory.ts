import { BUILDINGS, ERA_NAMES, ERAS, GRID, LAND, RUIN, SIZE, SPACING, STAGES, TILE, UPGRADE, WORLD } from './config';
import { heightOf, landOf, sample, siteProblem, type Land } from './land';
import { along, between, corners, gapTo, isBarrier, toLocal } from './shape';
import { costEntries, GOOD_NAMES, NODES, PRODUCE, TITHE } from './goods';
import { powerOf } from './stats';
import { knows, NEEDS, TECHS } from './techs';
import type { Building, BuildingType, Cost, Era, GameState, ResourceKind, ResourceNode, Ruin, Stock, Vec2 } from './types';
import { dist, length, nearest, tileCenter, tileIndex } from './util';

/** 영토는 건물에서 다시 계산한다. 건물이 선 칸은 그 건물의 것이고, 나머지는 먼저 지은 쪽이 차지한다. */
export function recomputeTerritory(state: GameState): void {
  const next = new Array<number>(GRID * GRID).fill(-1);
  const claims = state.buildings.filter(b => BUILDINGS[b.type].claim > 0 && b.progress >= 1);
  for (const b of claims) next[tileIndex(b.pos)] = b.civId;
  for (const b of claims) for (const i of claimedTiles(b.type, b.pos, b.level)) if (next[i] === -1) next[i] = b.civId;
  const { livable } = landOf(state); // 거의 물이나 벼랑뿐인 칸은 영토가 되지 않는다.
  for (let i = 0; i < next.length; i++) if (!livable[i]) next[i] = -1;
  if (next.some((v, i) => v !== state.tiles[i])) { state.tiles = next; state.tileVersion++; }
}

/** 이 자리에 지으면 닿는 칸들. 봉화대는 3단계에서 한 칸 더 멀리 닿는다. */
export function claimedTiles(type: BuildingType, at: Vec2, level = 1): number[] {
  const claim = BUILDINGS[type].claim + (type === 'outpost' && level >= UPGRADE.reach ? 1 : 0), c = tileIndex(at), out: number[] = [];
  if (!claim || c < 0) return out;
  const cx = c % GRID, cz = Math.floor(c / GRID);
  for (let z = cz - claim; z <= cz + claim; z++) for (let x = cx - claim; x <= cx + claim; x++) {
    if (x < 0 || z < 0 || x >= GRID || z >= GRID || length(x - cx, z - cz) > claim + 0.3) continue;
    out.push(z * GRID + x);
  }
  return out;
}

export function tileCount(state: GameState, civId: number): number {
  let n = 0;
  for (const t of state.tiles) if (t === civId) n++;
  return n;
}
export const tileShare = (state: GameState, civId: number): number => tileCount(state, civId) / landOf(state).livableCount;

/** 땅 말고 장터가 1분에 버는 금 (단계마다 절반씩 늘어난다) */
export const MARKET_GOLD = 4;
/** 1분에 들어오는 금: 땅에서 걷는 금과 장터 */
export function goldRate(state: GameState, civId: number): number {
  return tileCount(state, civId) * LAND.gold * (state.civs[civId].policy === 'trade' ? 1.6 : 1) + powerOf(state, civId, 'market') * MARKET_GOLD;
}
/** 땅 안의 자원에서 1분에 저절로 모이는 것. 캘 줄 아는 자원만 모이고, 바닥나 다시 자라는 자리도 그대로 준다. */
export function landYield(state: GameState, civId: number): Cost {
  const out: Cost = {}, civ = state.civs[civId];
  for (const n of [...state.nodes, ...state.regrowth]) {
    const tech = NODES[n.kind].tech;
    if (!TITHE[n.kind] || state.tiles[tileIndex(n.pos)] !== civId || (tech && !knows(civ, tech))) continue;
    out[n.kind] = (out[n.kind] ?? 0) + TITHE[n.kind];
  }
  return out;
}
/** 고용할 수 있는 용병 수: 시대, 살림집, 넓힌 땅, 진법 */
export const mercLimit = (state: GameState, civId: number): number =>
  ERAS[state.civs[civId].era].mercs + Math.floor(powerOf(state, civId, 'house') + 1e-9) + Math.floor(tileCount(state, civId) / LAND.step) + (knows(state.civs[civId], 'drill') ? 2 : 0);

/** 땅이 지금 주는 이득. culture는 문화 배율에 더해지는 값, goods는 1분에 저절로 모이는 자원, next는 건물 한도와 용병 자리가 하나 더 늘 때까지 남은 칸 */
export interface LandGains { tiles: number; share: number; gold: number; study: number; culture: number; goods: Cost; limit: number; mercs: number; next: number }
export function landGains(state: GameState, civId: number): LandGains {
  const tiles = tileCount(state, civId), share = tiles / landOf(state).livableCount, step = Math.floor(tiles / LAND.step);
  return { tiles, share, gold: tiles * LAND.gold * (state.civs[civId].policy === 'trade' ? 1.6 : 1), study: LAND.study * share, culture: LAND.culture * share, goods: landYield(state, civId), limit: step, mercs: step, next: LAND.step - (tiles % LAND.step) };
}

export const canAfford = (stock: Stock, cost: Cost): boolean => costEntries(cost).every(([g, n]) => stock[g] >= n - 1e-6);

export const buildingCount = (state: GameState, civId: number, type: BuildingType): number =>
  state.buildings.reduce((n, b) => n + (b.civId === civId && b.type === type ? 1 : 0), 0);
/** 시대와 넓힌 땅에 따라 지을 수 있는 수. 봉화대는 땅이 땅을 부르지 않도록 시대로만 늘어난다. */
export const buildingLimit = (type: BuildingType, era: Era, land = 0): number => { const n = BUILDINGS[type].limit?.[era]; return n === undefined ? Infinity : n > 1 && type !== 'outpost' ? n + Math.floor(land / LAND.step) : n; };

/** 자리와 상관없이 지금 이 건물을 지을 수 없는 이유 (시대, 개수). 건설 메뉴에 쓴다. */
export function buildingLock(state: GameState, civId: number, type: BuildingType): string | null {
  const civ = state.civs.find(c => c.id === civId);
  if (!civ || type === 'hall') return '지을 수 없는 건물입니다';
  const spec = BUILDINGS[type];
  if (civ.era < spec.era) return `'${ERA_NAMES[spec.era]}' 시대부터 지을 수 있습니다`;
  const tech = NEEDS[type];
  if (tech && !knows(civ, tech)) return `'${TECHS[tech].name}' 기술을 먼저 배워야 합니다`;
  const land = tileCount(state, civId), limit = buildingLimit(type, civ.era, land);
  if (buildingCount(state, civId, type) < limit) return null;
  const later = ([1, 2] as Era[]).find(e => e > civ.era && buildingLimit(type, e, land) > limit);
  return `${spec.name}은(는) 지금 ${limit}개까지 지을 수 있습니다` + (later ? `. '${ERA_NAMES[later]}' 시대에 늘어납니다` : '');
}

/** 우리가 무너뜨려 차지할 수 있는 봉화대 자리 */
export const ruinFor = (state: GameState, civId: number, at: Vec2): Ruin | null =>
  nearest(state.ruins, at, RUIN.radius, r => r.byCiv === civId && r.until > state.time);

/** 지을 수 없으면 이유를, 지을 수 있으면 null을 돌려준다. */
export function placementProblem(state: GameState, civId: number, type: BuildingType, at: Vec2, rot = 0): string | null {
  const lock = buildingLock(state, civId, type);
  if (lock) return lock;
  const spec = BUILDINGS[type];
  const i = tileIndex(at);
  if (!(i >= 0) || !Number.isFinite(rot)) return '지도 밖입니다';
  const land = landOf(state), rough = siteProblem(land, at, isBarrier(type) ? 0.4 : spec.radius + 0.4) ?? edgeProblem(land, type, at, rot);
  if (rough) return rough;
  if (!land.livable[i]) return '살 만한 땅이 아닙니다';
  const owner = state.tiles[i];
  if (owner !== civId && !(type === 'outpost' && ruinFor(state, civId, at))) {
    if (owner !== -1) return '다른 문명의 영토입니다';
    if (type !== 'outpost') return '우리 영토에만 지을 수 있습니다';
    const near = state.tiles.some((t, j) => t === civId && dist(tileCenter(j), tileCenter(i)) <= TILE * 2.15);
    if (!near) return '우리 영토와 너무 멉니다';
  }
  if (type !== 'outpost' && !isBarrier(type) && corners(type, at, rot).some(p => state.tiles[tileIndex(p)] !== civId)) return '한쪽 귀퉁이가 우리 땅 밖입니다';
  if (type === 'outpost' && !ruinFor(state, civId, at) && state.buildings.some(b => b.type === type && b.civId === civId && dist(b.pos, at) < SPACING.outpost)) return `봉화대끼리는 ${SPACING.outpost}m 넘게 띄워야 합니다`;
  if (state.buildings.some(b => tooClose(b, type, at, rot))) return isBarrier(type) ? '다른 건물이나 성벽과 겹칩니다' : '다른 건물과 너무 가깝습니다';
  const stuck = state.nodes.find(n => n.amount > 0 && !CLEARED.includes(n.kind) && gapTo(type, at, rot, n.pos) < SPACING.node);
  if (stuck) return `${GOOD_NAMES[stuck.kind]}이(가) 자리를 막고 있습니다`;
  if (type === 'mine' && ![...state.nodes, ...state.regrowth].some(n => PRODUCE.mine.kinds.includes(n.kind) && dist(n.pos, at) < PRODUCE.mine.range)) return '가까이에 돌이나 광석이 있어야 합니다';
  // 자재는 짓는 동안 단계마다 들어간다. 놓을 때는 첫 단계만큼만 있으면 된다.
  if (!costEntries(spec.cost).every(([g, n]) => state.civs[civId].stock[g] >= n * STAGES[0].mats)) return '터를 닦을 자재가 부족합니다';
  return null;
}

/** 터를 닦을 때 치우는 것. 돌과 광석은 캐야 없어진다. */
export const CLEARED: ResourceKind[] = ['wood', 'food', 'fiber', 'herb', 'meat', 'hide'];
/** 터에 걸려 치워질 자원 */
export const clearedBy = (state: GameState, type: BuildingType, at: Vec2, rot = 0): ResourceNode[] =>
  state.nodes.filter(n => n.amount > 0 && CLEARED.includes(n.kind) && gapTo(type, at, rot, n.pos) < SPACING.node);
/** 밑변의 귀퉁이가 물, 벼랑, 비탈에 걸리는가 */
function edgeProblem(land: Land, type: BuildingType, at: Vec2, rot: number): string | null {
  if (land.flat) return null;
  const ps = corners(type, at, rot);
  if (ps.some(p => Math.abs(p.x) > WORLD / 2 - 1 || Math.abs(p.z) > WORLD / 2 - 1)) return '지도 밖입니다';
  if (ps.some(p => sample(land, p) < 0.4)) return '물이나 벼랑에 너무 가깝습니다';
  if (isBarrier(type)) return null; // 성벽은 비탈에도 선다.
  const hs = ps.map(p => heightOf(land, p.x, p.z));
  return Math.max(...hs) - Math.min(...hs) > 1.1 + (SIZE[type].w + SIZE[type].d) * 0.06 ? '땅이 너무 비탈졌습니다' : null;
}

function tooClose(b: Building, type: BuildingType, at: Vec2, rot: number): boolean {
  if (isBarrier(b.type) && isBarrier(type)) { // 성벽끼리는 끝을 맞대어 잇고 모서리를 꺾을 수 있다.
    const { a, c } = toLocal(b.pos, b.rot, at), L = (SIZE[b.type].w + SIZE[type].w) / 2, T = (SIZE[b.type].d + SIZE[type].d) / 2;
    return Math.abs(Math.cos(b.rot - rot)) > 0.8 ? Math.abs(a) < L - 0.4 && Math.abs(c) < T + 0.1 : length(a, c) < Math.min(SIZE[b.type].w, SIZE[type].w) / 2 - 0.25;
  }
  return between(b.type, b.pos, b.rot, type, at, rot) < (isBarrier(b.type) || isBarrier(type) ? SPACING.barrier : SPACING.gap);
}

/** 가까운 우리 성벽 끝에 새 성벽을 빈틈없이 잇는 자리. 이을 곳이 없으면 그대로 돌려준다. */
export function snapBarrier(state: GameState, civId: number, at: Vec2, rot: number, type: BuildingType = 'wall'): Vec2 {
  const M = SIZE[type].w / 2, mine = along(rot);
  let best = at, bestD = 3;
  for (const b of state.buildings) {
    if (b.civId !== civId || !isBarrier(b.type)) continue;
    const dir = along(b.rot), L = SIZE[b.type].w / 2;
    for (const e of [-L, L]) for (const m of [-M, M]) {
      const p = { x: b.pos.x + dir.x * e + mine.x * m, z: b.pos.z + dir.z * e + mine.z * m }, d = dist(p, at);
      if (d < bestD && !tooClose(b, type, p, rot)) { best = p; bestD = d; }
    }
  }
  return best;
}
