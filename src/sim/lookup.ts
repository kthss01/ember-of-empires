import { BUILDINGS, GRID, TILE, WORLD } from './config';
import { isBarrier } from './shape';
import { dist } from './util';
import type { Building, GameState, ResourceNode, Squad, Unit, Vec2 } from './types';

/** 매 틱 배열을 뒤지지 않으려고 만드는 찾아보기 표. 상태에서 다시 만들 수 있는 것만 담으므로 저장하지 않는다. */
export interface Lookup {
  units: Unit[][];
  buildings: Building[][];
  /** 자원을 맡길 수 있는 곳 */
  stores: Building[][];
  halls: (Building | undefined)[];
  heroes: Unit[];
  squads: Map<number, Squad>;
  nodes: Map<number, ResourceNode>;
  /** 문명마다 적 건물에서 떨어져 있어 캐러 갈 만한 자원 */
  safeNodes: ResourceNode[][];
  /** 다 지은 성벽이 있는 문명 */
  walled: boolean[];
  /** 건물 배치가 바뀌면 달라지는 값 */
  key: number;
  /** 칸마다 몸이 닿을 수 있는 건물 */
  near: Building[][];
}

export function buildingKey(state: GameState): number {
  let h = 17;
  for (const b of state.buildings) h = (Math.imul(h, 31) + b.id * 2 + (b.progress >= 1 ? 1 : 0)) | 0;
  return h;
}

function nearTiles(state: GameState): Building[][] {
  const near: Building[][] = Array.from({ length: GRID * GRID }, () => []);
  const tile = (v: number) => Math.max(0, Math.min(GRID - 1, Math.floor((v + WORLD / 2) / TILE)));
  for (const b of state.buildings) {
    if (isBarrier(b.type) && b.progress < 1) continue; // 짓는 중인 성벽은 길을 막지 않는다.
    const r = (isBarrier(b.type) ? 2 : BUILDINGS[b.type].radius) + 3;
    for (let z = tile(b.pos.z - r); z <= tile(b.pos.z + r); z++) for (let x = tile(b.pos.x - r); x <= tile(b.pos.x + r); x++) near[z * GRID + x].push(b);
  }
  return near;
}

interface Cached { L: Lookup; units: Unit[]; buildings: Building[]; nodes: ResourceNode[]; squads: Squad[]; sizes: string }
const cache = new WeakMap<GameState, Cached>();

/** 사람, 건물, 자원의 목록이 그대로면 지난 틱의 표를 다시 쓴다. */
export function lookup(state: GameState): Lookup {
  const key = buildingKey(state), sizes = `${state.units.length},${state.nodes.length},${state.squads.length}`, hit = cache.get(state);
  if (hit && hit.L.key === key && hit.sizes === sizes && hit.units === state.units && hit.buildings === state.buildings && hit.nodes === state.nodes && hit.squads === state.squads) return hit.L;
  const lists = <T>(): T[][] => state.civs.map(() => []);
  const L: Lookup = {
    units: lists(), buildings: lists(), stores: lists(), halls: state.civs.map(() => undefined), heroes: [],
    squads: new Map(state.squads.map(s => [s.id, s])), nodes: new Map(state.nodes.map(n => [n.id, n])), key, near: nearTiles(state),
    safeNodes: state.civs.map(c => { const foes = state.buildings.filter(b => b.civId !== c.id); return state.nodes.filter(n => !foes.some(b => dist(b.pos, n.pos) < 18)); }),
    walled: state.civs.map(c => state.buildings.some(b => b.civId === c.id && b.type === 'wall' && b.progress >= 1)),
  };
  for (const u of state.units) { L.units[u.civId].push(u); if (u.hero) L.heroes.push(u); }
  for (const b of state.buildings) {
    L.buildings[b.civId].push(b);
    if (b.type === 'hall') L.halls[b.civId] = b;
    if (b.progress >= 1 && (b.type === 'hall' || b.type === 'storehouse')) L.stores[b.civId].push(b);
  }
  cache.set(state, { L, units: state.units, buildings: state.buildings, nodes: state.nodes, squads: state.squads, sizes });
  return L;
}

const NONE: Building[] = [];
export function nearBuildings(L: Lookup, p: Vec2): Building[] {
  const x = Math.floor((p.x + WORLD / 2) / TILE), z = Math.floor((p.z + WORLD / 2) / TILE);
  return x < 0 || z < 0 || x >= GRID || z >= GRID ? NONE : L.near[z * GRID + x];
}
