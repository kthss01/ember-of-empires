import { BUILDINGS, GRID } from './config';
import type { BuildingType, GameState, Stock, Vec2 } from './types';
import { dist, tileCenter, tileIndex } from './util';

/** 영토는 건물에서 다시 계산한다. 먼저 지은 건물이 칸을 차지한다. */
export function recomputeTerritory(state: GameState): void {
  const next = new Array<number>(GRID * GRID).fill(-1);
  for (const b of state.buildings) {
    const claim = BUILDINGS[b.type].claim;
    if (!claim || b.progress < 1) continue;
    const c = tileIndex(b.pos);
    const cx = c % GRID, cz = Math.floor(c / GRID);
    for (let z = cz - claim; z <= cz + claim; z++) for (let x = cx - claim; x <= cx + claim; x++) {
      if (x < 0 || z < 0 || x >= GRID || z >= GRID) continue;
      if (Math.hypot(x - cx, z - cz) > claim + 0.3) continue;
      const i = z * GRID + x;
      if (next[i] === -1) next[i] = b.civId;
    }
  }
  if (next.some((v, i) => v !== state.tiles[i])) { state.tiles = next; state.tileVersion++; }
}

export const tileShare = (state: GameState, civId: number) =>
  state.tiles.reduce((n, t) => n + (t === civId ? 1 : 0), 0) / state.tiles.length;

export const canAfford = (stock: Stock, cost: Stock) =>
  stock.wood >= cost.wood && stock.stone >= cost.stone && stock.food >= cost.food;

/** 지을 수 없으면 이유를, 지을 수 있으면 null을 돌려준다. */
export function placementProblem(state: GameState, civId: number, type: BuildingType, at: Vec2): string | null {
  if (type === 'hall') return '지을 수 없는 건물입니다';
  const spec = BUILDINGS[type];
  const i = tileIndex(at);
  if (i < 0) return '지도 밖입니다';
  const owner = state.tiles[i];
  if (owner !== -1 && owner !== civId) return '다른 문명의 영토입니다';
  if (owner !== civId) {
    if (type !== 'outpost') return '우리 영토에만 지을 수 있습니다';
    const near = state.tiles.some((t, j) => t === civId && dist(tileCenter(j), tileCenter(i)) <= 17);
    if (!near) return '우리 영토와 너무 멉니다';
  }
  if (state.buildings.some(b => dist(b.pos, at) < BUILDINGS[b.type].radius + spec.radius + 1.4)) return '다른 건물과 너무 가깝습니다';
  if (state.nodes.some(n => n.amount > 0 && dist(n.pos, at) < spec.radius + 0.8)) return '자원이 자리를 막고 있습니다';
  const civ = state.civs.find(c => c.id === civId);
  if (!civ || !canAfford(civ.stock, spec.cost)) return '자재가 부족합니다';
  return null;
}
