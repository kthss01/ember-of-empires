import { WORLD } from './config';
import { buildingKey } from './lookup';
import { gap, isBarrier } from './shape';
import type { GameState, Vec2 } from './types';
import { length } from './util';

// 1칸이 1m인 격자에서 길을 찾는다. 격자는 건물에서 다시 만들 수 있으므로 상태에 저장하지 않는다.
const N = WORLD, SIZE = N * N;
const FREE = 0, SOLID = 1, WALL = 2, GATE = 3;
interface Grid { key: number; kind: Uint8Array; owner: Uint8Array; /** 건물에 가까워 탈것이 끼기 쉬운 칸 */ tight: Uint8Array; empty: boolean }
/** 길을 찾는 쪽. breach는 막히면 적의 벽을 부수고 갈 수 있는지, climb은 문 없는 우리 성벽을 넘을 수 있는지를 뜻한다. */
export interface Walker { civId: number; breach: boolean; climb?: boolean; /** 충차처럼 몸이 넓어 건물 사이 좁은 틈을 피해야 하는가 */ wide?: boolean }

const cache = new WeakMap<GameState, Grid>();

export function navGrid(state: GameState, key = buildingKey(state)): Grid {
  const hit = cache.get(state);
  if (hit && hit.key === key) return hit;
  const g: Grid = { key, kind: hit?.kind.fill(0) ?? new Uint8Array(SIZE), owner: hit?.owner ?? new Uint8Array(SIZE), tight: hit?.tight.fill(0) ?? new Uint8Array(SIZE), empty: state.buildings.length === 0 };
  for (const b of state.buildings) {
    const barrier = isBarrier(b.type);
    if (b.type === 'trap' || (barrier && b.progress < 1)) continue;
    const kind = !barrier ? SOLID : b.type === 'wall' ? WALL : GATE;
    for (let z = Math.max(0, cell(b.pos.z - 7)); z <= Math.min(N - 1, cell(b.pos.z + 7)); z++) for (let x = Math.max(0, cell(b.pos.x - 7)); x <= Math.min(N - 1, cell(b.pos.x + 7)); x++) {
      const i = z * N + x, old = g.kind[i], away = gap(b, { x: x + 0.5 - N / 2, z: z + 0.5 - N / 2 });
      if (away < 1.8 && b.type !== 'gate') g.tight[i] = 1;
      if (old !== FREE && old <= kind) continue; // 겹치면 건물, 성벽, 성문 순으로 남긴다.
      if (away >= 0.4) continue;
      g.kind[i] = kind; g.owner[i] = b.civId;
    }
  }
  cache.set(state, g);
  return g;
}

const cell = (v: number) => Math.floor(v + N / 2);
const at = (i: number): Vec2 => ({ x: (i % N) + 0.5 - N / 2, z: Math.floor(i / N) + 0.5 - N / 2 });

/** 칸을 지날 때 더 드는 값. 0이면 그냥 지나간다. */
function toll(g: Grid, i: number, who: Walker): number {
  const k = g.kind[i];
  if (k === FREE) return who.wide && g.tight[i] ? 10 : 0;
  if (k === SOLID) return 60;
  if (g.owner[i] === who.civId) return k === GATE ? 0 : who.climb === false ? 200 : 20;
  return who.breach ? (k === GATE ? 9 : 12) : 200;
}

/** 두 점 사이가 뚫려 있는가. 출발한 칸과 목적지에서 reach 안쪽은 보지 않는다. */
function clear(g: Grid, a: Vec2, b: Vec2, reach: number, who: Walker): boolean {
  const dx = b.x - a.x, dz = b.z - a.z, d = length(dx, dz), end = d - reach;
  for (let t = 0.9; t < end; t += 0.5) {
    const x = cell(a.x + (dx / d) * t), z = cell(a.z + (dz / d) * t);
    if (x < 0 || z < 0 || x >= N || z >= N) continue;
    if (toll(g, z * N + x, who) > 0) return false;
  }
  return true;
}

// 길찾기용 작업 공간. 부를 때마다 stamp로 새로 시작하므로 결과에 영향을 주지 않는다.
const cost = new Float64Array(SIZE), from = new Int32Array(SIZE), seen = new Int32Array(SIZE), closed = new Int32Array(SIZE);
let stamp = 0;
const heapF: number[] = [], heapI: number[] = [];
function push(f: number, i: number): void {
  let k = heapF.length;
  heapF.push(f); heapI.push(i);
  while (k > 0) {
    const p = (k - 1) >> 1;
    if (heapF[p] <= f) break;
    heapF[k] = heapF[p]; heapI[k] = heapI[p]; k = p;
  }
  heapF[k] = f; heapI[k] = i;
}
function pop(): number {
  const top = heapI[0], f = heapF.pop()!, i = heapI.pop()!, n = heapF.length;
  if (n > 0) {
    let k = 0;
    for (;;) {
      let c = k * 2 + 1;
      if (c >= n) break;
      if (c + 1 < n && heapF[c + 1] < heapF[c]) c++;
      if (heapF[c] >= f) break;
      heapF[k] = heapF[c]; heapI[k] = heapI[c]; k = c;
    }
    heapF[k] = f; heapI[k] = i;
  }
  return top;
}

const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];

/** 목적지 reach 안까지 가는 꺾이는 점들. 곧장 갈 수 있으면 빈 배열 */
export function findPath(state: GameState, a: Vec2, b: Vec2, reach: number, who: Walker, key?: number): Vec2[] {
  const g = navGrid(state, key);
  if (g.empty || clear(g, a, b, reach, who)) return [];
  const sx = Math.max(0, Math.min(N - 1, cell(a.x))), sz = Math.max(0, Math.min(N - 1, cell(a.z)));
  const gx = b.x + N / 2 - 0.5, gz = b.z + N / 2 - 0.5, near = Math.max(0.8, reach);
  // 남은 거리를 조금 크게 잡으면 살피는 칸이 크게 줄고 길은 거의 그대로다.
  const rest = (x: number, z: number) => Math.max(0, length(x - gx, z - gz) - near) * 1.2;
  const start = sz * N + sx;
  stamp++; heapF.length = heapI.length = 0;
  cost[start] = 0; from[start] = -1; seen[start] = stamp;
  push(rest(sx, sz), start);
  let end = -1;
  while (heapF.length) {
    const i = pop();
    if (closed[i] === stamp) continue;
    closed[i] = stamp;
    const x = i % N, z = (i - x) / N;
    if (rest(x, z) <= 0) { end = i; break; }
    for (let k = 0; k < 8; k++) {
      const nx = x + DX[k], nz = z + DZ[k];
      if (nx < 1 || nz < 1 || nx >= N - 1 || nz >= N - 1) continue;
      const j = nz * N + nx;
      if (closed[j] === stamp) continue;
      const c = cost[i] + (k < 4 ? 1 : Math.SQRT2) + toll(g, j, who);
      if (seen[j] === stamp && cost[j] <= c) continue;
      seen[j] = stamp; cost[j] = c; from[j] = i;
      push(c + rest(nx, nz), j);
    }
  }
  if (end < 0) return [];
  const cells: Vec2[] = [];
  for (let i = end; i >= 0; i = from[i]) cells.push(at(i));
  cells.reverse();
  // 곧장 갈 수 있는 구간은 한 점으로 줄인다.
  const out: Vec2[] = [];
  let here = a;
  for (let i = 1; i < cells.length;) {
    let j = i;
    while (j + 1 < cells.length && clear(g, here, cells[j + 1], 0, who)) j++;
    out.push(cells[j]); here = cells[j]; i = j + 1;
  }
  return out;
}
