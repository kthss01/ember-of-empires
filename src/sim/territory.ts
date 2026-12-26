import { BUILDINGS, ERA_IDS, ERA_NAMES, ERAS, FOLK, GRID, HAMLET, LAND, LINE_MAX, RUIN, SIZE, SPACING, TILE, UPGRADE, WORLD } from './config';
import { extraLimit, mayCamp } from './civs';
import { heightOf, landOf, sample, siteProblem, type Land } from './land';
import { along, between, corners, gapTo, isBarrier, toLocal, toWorld } from './shape';
import { costEntries, GOOD_NAMES, NODES, PRODUCE, startCost, TITHE } from './goods';
import { linkedPower } from './links';
import { powerOf } from './stats';
import { knows, NEEDS, TECHS } from './techs';
import { wonderLock } from './wonders';
import type { Building, BuildingType, Cost, Era, GameState, ResourceKind, ResourceNode, Ruin, Stock, Vec2 } from './types';
import { clamp, dist, length, nearest, tileCenter, tileIndex } from './util';

/** 영토는 건물에서 다시 계산한다. 건물이 선 칸은 그 건물의 것이고, 나머지는 먼저 지은 쪽이 차지한다. */
export function recomputeTerritory(state: GameState): void {
  const next = new Array<number>(GRID * GRID).fill(-1);
  const claims = state.buildings.filter(b => BUILDINGS[b.type].claim > 0 && b.progress >= 1);
  for (const b of claims) next[tileIndex(b.pos)] = b.civId;
  for (const b of claims) for (const i of claimedTiles(b.type, b.pos, b.level)) if (next[i] === -1) next[i] = b.civId;
  const { livable } = landOf(state); // 거의 물이나 벼랑뿐인 칸은 영토가 되지 않는다.
  for (let i = 0; i < next.length; i++) if (!livable[i]) next[i] = -1;
  for (const i of hamletTiles(state)) next[i] = -1;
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

/** 이웃 마을과 그 둘레의 칸. 누구의 땅도 되지 않는다. */
export function hamletTiles(state: Pick<GameState, 'hamlet' | 'landSeed'>): number[] {
  const at = state.hamlet?.pos;
  if (!at) return [];
  const c = tileIndex(at), cx = c % GRID, cz = Math.floor(c / GRID), out: number[] = [], { livable } = landOf(state);
  for (let z = cz - HAMLET.ring; z <= cz + HAMLET.ring; z++) for (let x = cx - HAMLET.ring; x <= cx + HAMLET.ring; x++) if (x >= 0 && z >= 0 && x < GRID && z < GRID && livable[z * GRID + x]) out.push(z * GRID + x);
  return out;
}
/** 땅의 몫을 셀 때 나누는 칸 수. 아무도 가질 수 없는 칸은 뺀다. */
export const landTotal = (state: Pick<GameState, 'hamlet' | 'landSeed'>): number => landOf(state).livableCount - hamletTiles(state).length;

export function tileCount(state: GameState, civId: number): number {
  let n = 0;
  for (const t of state.tiles) if (t === civId) n++;
  return n;
}
export const tileShare = (state: GameState, civId: number): number => tileCount(state, civId) / landTotal(state);

/** 땅 말고 장터가 1분에 버는 금 (단계마다 절반씩 늘어난다) */
export const MARKET_GOLD = 4;
/** 1분에 들어오는 금: 땅에서 걷는 금과 장터, 이웃 마을 */
export function goldRate(state: GameState, civId: number): number {
  return (tileCount(state, civId) * LAND.gold * (state.civs[civId].policy === 'trade' ? 1.6 : 1) + (powerOf(state, civId, 'market') + linkedPower(state, civId, 'market', 'gold')) * MARKET_GOLD) * (powerOf(state, civId, 'lighthouse') ? 1.4 : 1) + (state.hamlet?.friend === civId ? HAMLET.gold : 0);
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
const mercRoom = (state: GameState, civId: number): number =>
  ERAS[state.civs[civId].era].mercs + Math.floor(powerOf(state, civId, 'house') + 1e-9) + Math.floor(tileCount(state, civId) / LAND.step) + (knows(state.civs[civId], 'drill') ? 2 : 0) + (state.hamlet?.friend === civId ? HAMLET.mercs : 0);

const crowd = (state: GameState): number => clamp(state.civs.filter(c => !c.wild).length, 2, 4);
/** 주민의 수: 처음 몇 명에 다 지은 살림집마다 한 명, 시대마다 정한 한도까지 */
export const folkLimit = (state: GameState, civId: number): number =>
  !state.civs[civId].folk ? 0 : Math.min(FOLK.cap[crowd(state)][state.civs[civId].era], FOLK.first + state.buildings.filter(b => b.civId === civId && b.type === 'house' && b.progress >= 1).length);
/** 한 문명의 주민과 용병을 더한 한도 */
export const crowdLimit = (state: GameState): number => FOLK.total[crowd(state)];
/** 붐비지 않게 주민과 용병을 더한 수에도 한도가 있다. 주민의 자리를 먼저 뺀 나머지가 용병의 몫이다. */
export const mercLimit = (state: GameState, civId: number): number => Math.min(mercRoom(state, civId), crowdLimit(state) - folkLimit(state, civId));
/** 땅과 살림집을 늘려도 용병 자리가 더 늘지 않는가 */
export const mercFull = (state: GameState, civId: number): boolean => mercRoom(state, civId) >= crowdLimit(state) - folkLimit(state, civId);

/** 땅이 지금 주는 이득. culture는 문화 배율에 더해지는 값, goods는 1분에 저절로 모이는 자원, next는 건물 한도와 용병 자리가 하나 더 늘 때까지 남은 칸 */
export interface LandGains { tiles: number; share: number; gold: number; study: number; culture: number; goods: Cost; limit: number; mercs: number; next: number }
export function landGains(state: GameState, civId: number): LandGains {
  const tiles = tileCount(state, civId), share = tiles / landTotal(state), step = Math.floor(tiles / LAND.step);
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
  const taken = wonderLock(state, civId, type);
  if (taken) return taken;
  const land = tileCount(state, civId), more = extraLimit(civ, type), limit = buildingLimit(type, civ.era, land) + more;
  if (buildingCount(state, civId, type) < limit) return null;
  const later = ERA_IDS.find(e => e > civ.era && buildingLimit(type, e, land) + more > limit);
  return `${spec.name}은(는) 지금 ${limit}개까지 지을 수 있습니다` + (later ? `. '${ERA_NAMES[later]}' 시대에 늘어납니다` : '');
}

/** 우리가 무너뜨려 차지할 수 있는 봉화대 자리 */
export const ruinFor = (state: GameState, civId: number, at: Vec2): Ruin | null =>
  nearest(state.ruins, at, RUIN.radius, r => r.byCiv === civId && r.until > state.time);

/** 지을 수 없는 까닭과 걸리는 곳. 화면은 걸리는 곳을 붉게 칠한다. */
export interface PlaceIssue {
  text: string;
  /** 걸린 귀퉁이의 자리 */
  corners?: Vec2[];
  /** 걸린 건물의 id */
  buildings?: number[];
  /** 걸린 돌과 광석의 id */
  nodes?: number[];
}
/** 지을 수 없으면 이유를, 지을 수 있으면 null을 돌려준다. */
export const placementProblem = (state: GameState, civId: number, type: BuildingType, at: Vec2, rot = 0): string | null => placementIssue(state, civId, type, at, rot)?.text ?? null;
/** 지을 수 없으면 까닭과 걸리는 곳을 함께, 지을 수 있으면 null을 돌려준다. */
export function placementIssue(state: GameState, civId: number, type: BuildingType, at: Vec2, rot = 0): PlaceIssue | null {
  const lock = buildingLock(state, civId, type), site = lock ? null : siteIssue(state, civId, type, at, rot);
  if (lock || site) return site ?? { text: lock! };
  // 자재는 짓는 동안 단계마다 들어간다. 놓을 때는 첫 단계만큼만 있으면 된다.
  return canAfford(state.civs[civId].stock, startCost(type)) ? null : { text: '터를 닦을 자재가 부족합니다' };
}
/** 한 문명이 놓아둘 수 있는 밑그림의 수 */
export const PLAN_MAX = 12;
/** 밑그림을 놓을 수 없는 까닭. 자재는 보지 않는다. */
export function planIssue(state: GameState, civId: number, type: BuildingType, at: Vec2, rot = 0): PlaceIssue | null {
  const lock = buildingLock(state, civId, type) ?? (state.buildings.filter(b => b.plan && b.civId === civId).length >= PLAN_MAX ? `밑그림은 ${PLAN_MAX}개까지 놓을 수 있습니다. 놓은 것부터 지어 주세요` : null);
  return lock ? { text: lock } : siteIssue(state, civId, type, at, rot);
}
/** 가리킨 자리에 놓을 수 없으면 가장 가까운 놓을 수 있는 자리로 비킨다. 거리가 비슷하면 toward 쪽을 고른다. 마지막 고리 안에 없으면 그대로 둔다. */
const NUDGES = [0.6, 1.2, 2, 3, 4.2, 5.6, 7.2, 9, 11, 13.5, 16];
export const NUDGE = NUDGES[NUDGES.length - 1];
export function nudge(state: GameState, civId: number, type: BuildingType, at: Vec2, rot = 0, toward: Vec2 = at, skip?: number): Vec2 {
  const issue = siteIssue(state, civId, type, at, rot, skip);
  if (!issue || (!issue.buildings && !issue.corners && !issue.nodes)) return at;
  const base = Math.atan2(toward.x - at.x, toward.z - at.z), free = (p: Vec2) => !siteIssue(state, civId, type, p, rot, skip);
  for (const [k, r] of NUDGES.entries()) for (let i = 0; i < 16; i++) {
    const a = base + Math.ceil(i / 2) * (i % 2 ? 1 : -1) * (Math.PI / 8), on = (d: number) => ({ x: at.x + Math.sin(a) * d, z: at.z + Math.cos(a) * d });
    if (!free(on(r))) continue;
    let near = k ? NUDGES[k - 1] : 0, far = r; // 고리 사이를 좁혀 바짝 붙인다.
    for (let j = 0; j < 4; j++) { const mid = (near + far) / 2; if (free(on(mid))) far = mid; else near = mid; }
    return on(far);
  }
  return at;
}
/** 시대와 자재는 빼고 자리만 본다. skip은 옮기려는 건물이라 자리를 막지 않는다. */
export function siteIssue(state: GameState, civId: number, type: BuildingType, at: Vec2, rot = 0, skip?: number): PlaceIssue | null {
  const only = (text: string): PlaceIssue => ({ text }), spec = BUILDINGS[type];
  const i = tileIndex(at);
  if (!(i >= 0) || !Number.isFinite(rot)) return only('지도 밖입니다');
  const land = landOf(state), rough = siteProblem(land, at, isBarrier(type) ? 0.4 : spec.radius + 0.4), edge = edgeIssue(land, type, at, rot);
  if (rough || edge) return { ...edge, text: rough ?? edge!.text };
  if (!land.livable[i]) return only('살 만한 땅이 아닙니다');
  if (state.hamlet && hamletTiles(state).includes(i)) return only('이웃 마을의 땅입니다');
  const owner = state.tiles[i];
  if (owner !== civId && !(type === 'outpost' && ruinFor(state, civId, at)) && !mayCamp(state, civId, type, at)) {
    if (owner !== -1) return only('다른 문명의 영토입니다');
    if (type !== 'outpost') return only('우리 영토에만 지을 수 있습니다');
    const near = state.tiles.some((t, j) => t === civId && dist(tileCenter(j), tileCenter(i)) <= TILE * 2.15);
    if (!near) return only('우리 영토와 너무 멉니다');
  }
  const out = type === 'outpost' || isBarrier(type) ? [] : corners(type, at, rot).filter(p => state.tiles[tileIndex(p)] !== civId && !mayCamp(state, civId, type, p));
  if (out.length) return { text: '한쪽 귀퉁이가 우리 땅 밖입니다', corners: out };
  const posts = type !== 'outpost' || ruinFor(state, civId, at) ? [] : state.buildings.filter(b => b.type === type && b.civId === civId && dist(b.pos, at) < SPACING.outpost);
  if (posts.length) return { text: `봉화대끼리는 ${SPACING.outpost}m 넘게 띄워야 합니다`, buildings: posts.map(b => b.id) };
  const close = state.buildings.filter(b => b.id !== skip && tooClose(b, type, at, rot));
  if (close.length) return { text: closeText(close, type, at, rot), buildings: close.map(b => b.id) };
  const stuck = state.nodes.filter(n => n.amount > 0 && !CLEARED.includes(n.kind) && gapTo(type, at, rot, n.pos) < SPACING.node);
  if (stuck.length) return { text: `${GOOD_NAMES[stuck[0].kind]}이(가) 자리를 막고 있습니다. 캐면 지을 수 있습니다`, nodes: stuck.map(n => n.id) };
  if (type === 'mine' && ![...state.nodes, ...state.regrowth].some(n => PRODUCE.mine.kinds.includes(n.kind) && dist(n.pos, at) < PRODUCE.mine.range)) return only('가까이에 돌이나 광석이 있어야 합니다');
  return null;
}

/** 터를 닦을 때 치우는 것. 돌과 광석은 캐야 없어진다. */
export const CLEARED: ResourceKind[] = ['wood', 'food', 'fiber', 'herb', 'meat', 'hide'];
/** 터에 걸려 치워질 자원 */
export const clearedBy = (state: GameState, type: BuildingType, at: Vec2, rot = 0): ResourceNode[] =>
  state.nodes.filter(n => n.amount > 0 && CLEARED.includes(n.kind) && gapTo(type, at, rot, n.pos) < SPACING.node);
/** 밑변의 귀퉁이가 물, 벼랑, 비탈에 걸리는가 */
function edgeIssue(land: Land, type: BuildingType, at: Vec2, rot: number): PlaceIssue | null {
  if (land.flat) return null;
  const ps = corners(type, at, rot), off = ps.filter(p => Math.abs(p.x) > WORLD / 2 - 1 || Math.abs(p.z) > WORLD / 2 - 1), wet = off.length ? [] : ps.filter(p => sample(land, p) < 0.4);
  if (off.length) return { text: '지도 밖입니다', corners: off };
  if (wet.length) return { text: '물이나 벼랑에 너무 가깝습니다', corners: wet };
  if (isBarrier(type)) return null; // 성벽은 비탈에도 선다.
  const hs = ps.map(p => heightOf(land, p.x, p.z)), top = Math.max(...hs), low = Math.min(...hs), mid = (top + low) / 2;
  // 가운데 높이에서 가장 멀리 벗어난 귀퉁이가 걸린 곳이다.
  return top - low > 1.1 + (SIZE[type].w + SIZE[type].d) * 0.06 ? { text: '땅이 너무 비탈졌습니다', corners: ps.filter((_, i) => Math.abs(hs[i] - mid) > (top - low) * 0.45) } : null;
}

/** 얼마나 더 떨어뜨려야 하는지까지 적은 까닭 */
function closeText(close: Building[], type: BuildingType, at: Vec2, rot: number): string {
  if (isBarrier(type) && close.some(b => isBarrier(b.type))) return '다른 건물이나 성벽과 겹칩니다';
  const need = (b: Building) => (isBarrier(b.type) || isBarrier(type) ? SPACING.barrier : SPACING.gap) - between(b.type, b.pos, b.rot, type, at, rot), worst = close.reduce((a, b) => (need(b) > need(a) ? b : a));
  return `다른 건물과 너무 가깝습니다. ${BUILDINGS[worst.type].name}에서 ${(Math.ceil(need(worst) * 10 - 1e-6) / 10).toFixed(1)}m 더 띄워 주세요`;
}
function tooClose(b: Building, type: BuildingType, at: Vec2, rot: number): boolean {
  if (isBarrier(b.type) && isBarrier(type)) { // 성벽끼리는 끝을 맞대어 잇고 모서리를 꺾을 수 있다.
    const { a, c } = toLocal(b.pos, b.rot, at), L = (SIZE[b.type].w + SIZE[type].w) / 2, T = (SIZE[b.type].d + SIZE[type].d) / 2;
    return Math.abs(Math.cos(b.rot - rot)) > 0.8 ? Math.abs(a) < L - (b.type === 'wall' && type === 'wall' ? SPACING.overlap : 0.4) && Math.abs(c) < T + 0.1 : length(a, c) < Math.min(SIZE[b.type].w, SIZE[type].w) / 2 - 0.25;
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

/** 한 줄로 잇는 성벽의 한 칸 */
export interface LineSpot { at: Vec2; rot: number; issue: PlaceIssue | null }
/** 줄의 끝을 붙일 우리 성벽이나 성문의 끝. 가까이에 없으면 null */
function barrierEnd(state: GameState, civId: number, at: Vec2, not?: Vec2): Vec2 | null {
  let best: Vec2 | null = null, near = 3;
  for (const b of state.buildings) if (b.civId === civId && isBarrier(b.type)) for (const a of [-1, 1]) {
    const p = toWorld(b.pos, b.rot, (a * SIZE[b.type].w) / 2, 0), d = dist(p, at);
    if (d < near && !(not && dist(p, not) < 0.5)) { best = p; near = d; }
  }
  return best;
}
/**
 * from에서 to까지 성벽을 잇는 자리. 양 끝은 가까운 우리 성벽의 끝에 붙는다.
 * 붙은 끝에 닿을 때는 틈이 남지 않게 칸을 조금씩 겹치고, 그렇지 않으면 to에서 가장 가까운 칸에서 멈춘다.
 */
export function wallLine(state: GameState, civId: number, from: Vec2, to: Vec2, plan = false): LineSpot[] {
  const start = barrierEnd(state, civId, from) ?? from, end = barrierEnd(state, civId, to, start), goal = end ?? to, W = SIZE.wall.w;
  const dx = goal.x - start.x, dz = goal.z - start.z, far = length(dx, dz);
  if (!(far >= 1)) return []; // 아직 끌지 않았거나 잘못된 자리
  const want = end ? Math.ceil(far / W - 0.05) : Math.round(far / W), n = Math.max(1, Math.min(LINE_MAX, want)), step = end && want <= LINE_MAX && n > 1 ? Math.min(W, Math.max(W - SPACING.overlap + 0.01, (far - W) / (n - 1))) : W;
  const rot = Math.atan2(-dz, dx), first = end && want <= LINE_MAX ? (far - (n - 1) * step) / 2 : W / 2;
  return Array.from({ length: n }, (_, i) => {
    const d = first + i * step, at = { x: start.x + (dx / far) * d, z: start.z + (dz / far) * d };
    return { at, rot, issue: (plan ? planIssue : placementIssue)(state, civId, 'wall', at, rot) };
  });
}
