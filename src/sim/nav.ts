import { SPACING, WORLD } from './config';
import { G, landOf, nearOpen, type Land } from './land';
import { buildingKey } from './lookup';
import { gap, hamletWalls, isBarrier, isOpen, reachOf, toLocal } from './shape';
import type { GameState, Vec2 } from './types';
import { length } from './util';

// 1칸이 1m인 격자에서 길을 찾는다. 격자는 건물에서 다시 만들 수 있으므로 상태에 저장하지 않는다.
const N = WORLD, SIZE = N * N;
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];
const FREE = 0, SOLID = 1, WALL = 2, GATE = 3;
interface Grid { key: number; kind: Uint8Array; owner: Uint8Array; /** 건물에 가까워 탈것이 끼기 쉬운 칸 */ tight: Uint8Array; empty: boolean; ground: Ground }
/** 땅이 막는 칸, 탈것이 끼기 쉬운 칸, 걸을 때와 탈 때 더 드는 값. 땅마다 한 번만 만든다. */
interface Ground { land: Land; shut: Uint8Array; tight: Uint8Array; slow: Float32Array; /** 4m 덩이마다 가장 트인 칸(없으면 -1)과 이웃 덩이로 가는 값(막히면 0) */ rep: Int32Array; link: Float32Array; fields: Map<number, Float32Array> }
const grounds = new WeakMap<Land, Ground>();
function groundOf(land: Land): Ground {
  let g = grounds.get(land);
  if (!g) {
    g = { land, shut: new Uint8Array(SIZE), tight: new Uint8Array(SIZE), slow: new Float32Array(SIZE), rep: new Int32Array(B * B).fill(-1), link: new Float32Array(B * B * 8), fields: new Map() };
    if (!land.flat) for (let i = 0; i < SIZE; i++) {
      g.shut[i] = land.open[i] && land.gap[i] >= 0.5 ? 0 : 1; g.tight[i] = land.gap[i] < 1.9 ? 1 : 0;
      g.slow[i] = land.kind[i] === G.ford ? 0.6 : land.kind[i] === G.road || land.kind[i] === G.bridge ? 0 : 0.1;
    }
    if (!land.flat) join(g);
    grounds.set(land, g);
  }
  return g;
}
const BLOCK = 4, B = N / BLOCK;
/** 덩이끼리 잇는다. 두 칸 사이가 땅에 막히지 않아야 이어진다. */
function join(g: Ground): void {
  const { land, shut, slow, rep, link } = g;
  for (let b = 0; b < B * B; b++) {
    let best = 0;
    for (let k = 0; k < BLOCK * BLOCK; k++) {
      const i = (Math.floor(b / B) * BLOCK + (k >> 2)) * N + (b % B) * BLOCK + (k & 3), v = land.gap[i] - ((k & 3) % 3 ? 0 : 0.01) - ((k >> 2) % 3 ? 0 : 0.01);
      if (!shut[i] && v > best) { best = v; rep[b] = i; }
    }
  }
  for (let b = 0; b < B * B; b++) for (let k = 0; k < 8; k++) {
    const x = (b % B) + DX[k], z = Math.floor(b / B) + DZ[k], c = z * B + x;
    if (rep[b] < 0 || x < 0 || z < 0 || x >= B || z >= B || rep[c] < 0) continue;
    const p = at(rep[b]), q = at(rep[c]), d = length(q.x - p.x, q.z - p.z), n = Math.ceil(d * 2);
    let sum = 0;
    for (let t = 0; t <= n && sum >= 0; t++) { const i = cell(p.z + ((q.z - p.z) * t) / n) * N + cell(p.x + ((q.x - p.x) * t) / n); sum = shut[i] ? -1 : sum + slow[i]; }
    if (sum >= 0) link[b * 8 + k] = d * (1 + sum / (n + 1));
  }
}
/** 목적지 덩이까지 땅을 따라 남은 거리. 건물은 보지 않으므로 땅이 같으면 늘 같다. */
function fieldTo(g: Ground, goal: number): Float32Array | null {
  const start = Math.floor(goal / N / BLOCK) * B + Math.floor((goal % N) / BLOCK);
  if (g.land.flat || g.rep[start] < 0) return null;
  let f = g.fields.get(start);
  if (f) return f;
  f = new Float32Array(B * B).fill(Infinity); f[start] = 0;
  heapF.length = heapI.length = 0; push(0, start);
  while (heapF.length) {
    const d = heapF[0], b = pop();
    if (d > f[b] + 1e-3) continue;
    for (let k = 0; k < 8; k++) {
      const w = g.link[b * 8 + k], c = b + DZ[k] * B + DX[k];
      if (w > 0 && d + w < f[c]) { f[c] = d + w; push(d + w, c); }
    }
  }
  if (g.fields.size >= 160) g.fields.delete(g.fields.keys().next().value!);
  g.fields.set(start, f);
  return f;
}
/** 길을 찾는 쪽. breach는 막히면 적의 벽을 부수고 갈 수 있는지, climb은 문 없는 우리 성벽을 넘을 수 있는지를 뜻한다. */
export interface Walker { civId: number; breach: boolean; climb?: boolean; /** 충차처럼 몸이 넓어 건물 사이 좁은 틈을 피해야 하는가 */ wide?: boolean }

const cache = new WeakMap<GameState, Grid>();

export function navGrid(state: GameState, key = buildingKey(state)): Grid {
  const hit = cache.get(state);
  if (hit && hit.key === key) return hit;
  const g: Grid = { key, kind: hit?.kind.fill(0) ?? new Uint8Array(SIZE), owner: hit?.owner ?? new Uint8Array(SIZE), tight: hit?.tight.fill(0) ?? new Uint8Array(SIZE), empty: state.buildings.length === 0 && landOf(state).flat, ground: groundOf(landOf(state)) };
  for (const b of state.buildings) {
    const barrier = isBarrier(b.type);
    if (b.plan || isOpen(b.type) || (barrier && b.progress < 1)) continue;
    const far = Math.ceil(reachOf(b.type)) + 2;
    for (let z = Math.max(0, cell(b.pos.z - far)); z <= Math.min(N - 1, cell(b.pos.z + far)); z++) for (let x = Math.max(0, cell(b.pos.x - far)); x <= Math.min(N - 1, cell(b.pos.x + far)); x++) {
      const i = z * N + x, old = g.kind[i], p = { x: x + 0.5 - N / 2, z: z + 0.5 - N / 2 }, away = gap(b, p);
      if (away >= 1.8) continue;
      // 성문은 가운데 길만 문이고, 양옆 문루는 성벽과 같다.
      const side = b.type === 'gate' ? Math.abs(toLocal(b.pos, b.rot, p).a) - SPACING.way / 2 : 0, kind = !barrier ? SOLID : b.type === 'gate' && side < -0.4 ? GATE : WALL;
      if (b.type !== 'gate' || side > -1.8) g.tight[i] = 1;
      if (old !== FREE && old <= kind) continue; // 겹치면 건물, 성벽, 성문 순으로 남긴다.
      if (away >= 0.4) continue;
      g.kind[i] = kind; g.owner[i] = b.civId;
    }
  }
  // 이웃 마을의 오두막과 우물도 건물처럼 돌아간다.
  if (state.hamlet) for (const w of hamletWalls(state.hamlet.pos)) for (let z = cell(w.z - w.r - 2); z <= cell(w.z + w.r + 2); z++) for (let x = cell(w.x - w.r - 2); x <= cell(w.x + w.r + 2); x++) {
    if (x < 0 || z < 0 || x >= N || z >= N) continue;
    const away = length(x + 0.5 - N / 2 - w.x, z + 0.5 - N / 2 - w.z) - w.r;
    if (away < 1.8) g.tight[z * N + x] = 1;
    if (away < 0.4) g.kind[z * N + x] = SOLID;
  }
  cache.set(state, g);
  return g;
}

const cell = (v: number) => Math.floor(v + N / 2);
const at = (i: number): Vec2 => ({ x: (i % N) + 0.5 - N / 2, z: Math.floor(i / N) + 0.5 - N / 2 });

/** 칸을 지날 때 더 드는 값. 0이면 그냥 지나간다. */
function toll(g: Grid, i: number, who: Walker): number {
  const k = g.kind[i];
  if (k === FREE) return who.wide && (g.tight[i] || g.ground.tight[i]) ? 10 : 0;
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
    if (g.ground.shut[z * N + x] || toll(g, z * N + x, who) > 0) return false;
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

/** 목적지 reach 안까지 가는 꺾이는 점들. 곧장 갈 수 있으면 빈 배열 */
export function findPath(state: GameState, a: Vec2, b: Vec2, reach: number, who: Walker, key?: number): Vec2[] {
  const g = navGrid(state, key), shut = g.ground.shut, slow = g.ground.slow;
  if (!g.ground.land.flat) b = nearOpen(g.ground.land, b, 0.5); // 물이나 벼랑 속은 가장 가까운 물가로 간다.
  if (g.empty || clear(g, a, b, reach, who)) return [];
  const sx = Math.max(0, Math.min(N - 1, cell(a.x))), sz = Math.max(0, Math.min(N - 1, cell(a.z)));
  const gx = b.x + N / 2 - 0.5, gz = b.z + N / 2 - 0.5, near = Math.max(0.8, reach);
  // 남은 거리를 조금 크게 잡으면 살피는 칸이 크게 줄고 길은 거의 그대로다.
  const field = fieldTo(g.ground, cell(b.z) * N + cell(b.x)), rep = g.ground.rep;
  const rest = (x: number, z: number) => {
    const line = length(x - gx, z - gz);
    if (!field || line < 12) return Math.max(0, line - near) * 1.2;
    // 물과 벼랑을 돌아가는 거리를 안다. 가까운 덩이들 가운데 가장 짧은 쪽을 고른다.
    const bx = x >> 2, bz = z >> 2;
    let best = Infinity;
    for (let j = Math.max(0, bz - 1); j <= bz + 1 && j < B; j++) for (let i = Math.max(0, bx - 1); i <= bx + 1 && i < B; i++) {
      const c = j * B + i, r = rep[c];
      if (r >= 0 && field[c] < best) best = Math.min(best, field[c] + length((r % N) - x, Math.floor(r / N) - z));
    }
    return Math.max(line, best === Infinity ? 0 : best - 4 - near) * 1.2;
  };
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
      if (closed[j] === stamp || shut[j]) continue;
      const c = cost[i] + (k < 4 ? 1 : Math.SQRT2) + slow[j] + toll(g, j, who);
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
    for (let far = cells.length - 1; far > i + 5; far -= 6) if (clear(g, here, cells[far], 0, who)) { j = far; break; } // 멀리 보이는 곳까지 단번에 간다.
    while (j + 1 < cells.length && clear(g, here, cells[j + 1], 0, who)) j++;
    out.push(cells[j]); here = cells[j]; i = j + 1;
  }
  return out;
}
