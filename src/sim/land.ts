import { GRID, TILE, WORLD } from './config';
import type { GameState, ResourceKind, UnitKind, Vec2 } from './types';
import { clamp, dist, length } from './util';

// 맵의 땅. 씨앗 하나에서 높이, 물, 벼랑, 숲, 길, 놓을 것까지 모두 정해진다. 상태에는 씨앗만 저장하고 땅은 다시 만든다.
// 한 사분면을 만들어 90도씩 돌려 놓으므로 네 시작 자리는 똑같다. 아래에서 '사분면 좌표'는 본진이 (+,+)에 있고 강이 두 축을 따라 흐르는 좌표다.

/** 칸의 종류. 이 번호부터 뒤(BLOCKED)는 지나갈 수 없다. */
export const G = { field: 0, forest: 1, rock: 2, hill: 3, shore: 4, road: 5, bridge: 6, ford: 7, water: 8, cliff: 9 } as const;
export const BLOCKED: number = G.water;
/** 이름, 걷는 빠르기, 탈것의 빠르기 */
export const GROUNDS: { name: string; pace: number; ride: number }[] = [
  { name: '들판', pace: 1, ride: 1 }, { name: '숲', pace: 0.92, ride: 0.62 }, { name: '바위 땅', pace: 0.96, ride: 0.8 }, { name: '언덕', pace: 1, ride: 0.9 }, { name: '바닷가', pace: 0.96, ride: 0.9 },
  { name: '옛길', pace: 1.12, ride: 1.12 }, { name: '다리', pace: 1.12, ride: 1 }, { name: '여울', pace: 0.6, ride: 0.55 }, { name: '깊은 물', pace: 0.5, ride: 0.5 }, { name: '벼랑', pace: 0.5, ride: 0.5 },
];

/** 화톳마루가 서는 자리의 한 축 값. 영토 칸의 가운데라야 네 자리의 땅이 똑같이 나뉜다. */
export const HOME = 104;
export interface CampSpot { level: number; at: Vec2; raidAt: number }
export interface Herd { kind: UnitKind; count: number; spots: Vec2[] }
export interface Crossing { at: Vec2; /** 건너는 방향 */ dir: Vec2; kind: 'bridge' | 'ford' | 'gate'; /** 지나는 폭의 절반과 길이의 절반 */ half: number; reach: number }
export interface Land {
  seed: number;
  /** 1m 칸의 종류 (WORLD × WORLD) */
  kind: Uint8Array;
  /** 칸 가운데에서 막힌 곳까지의 거리(m). 막힌 곳 안은 음수이고 NEAR에서 자른다. */
  gap: Float32Array;
  /** 본진에서 걸어서 닿는 칸 */
  open: Uint8Array;
  /** 1m 간격 점의 높이. 점은 SPAN × SPAN개이고 바다 밑까지 담는다. */
  height: Float32Array;
  /** 다리 아래의 높이. 다리가 없는 곳은 height와 같다. */
  bed: Float32Array;
  /** 살 만한 칸이면 1. 거의 물이나 벼랑뿐인 칸은 영토가 되지 않는다. */
  livable: Uint8Array; livableCount: number;
  /** 시작 자리 네 곳, 강과 고개의 길목, 구리 언덕 */
  homes: Vec2[]; crossings: Crossing[]; hills: Vec2[];
  camps: CampSpot[]; relics: Vec2[]; herds: Herd[]; nodes: { kind: ResourceKind; at: Vec2 }[];
  flat: boolean;
}

const N = WORLD, HALF = WORLD / 2, NEAR = 4;
/** 높이를 담는 범위: 맵 밖으로 RIM만큼 더 나간다. */
export const RIM = 24, SPAN = WORLD + RIM * 2 + 1;
/** 물의 높이. 화면의 물도 이 높이에 그린다. */
export const WATER = -0.35;

const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
function hash(x: number, z: number, salt: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(salt, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** 부드럽게 이어지는 -1~1의 값 */
function wave(x: number, z: number, salt: number): number {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return mix(mix(hash(i, j, salt), hash(i + 1, j, salt), a), mix(hash(i, j + 1, salt), hash(i + 1, j + 1, salt), a), b) * 2 - 1;
}
/** 90도 돌려도 같은 값. 사분면의 경계에서 땅이 어긋나지 않는다. */
const swirl = (x: number, z: number, f: number, salt: number): number => { x *= f; z *= f; return (wave(x, z, salt) + wave(-z, x, salt) + wave(-x, -z, salt) + wave(z, -x, salt)) * 0.5; };
function dice(seed: number): () => number {
  let s = seed | 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------- 사분면의 모습 ----------

interface Shape {
  seed: number; flip: boolean;
  river: { amp: number; bend: number; phase: number }; bridge: number; ford: number;
  /** 가운데로 드는 고개의 각도와 벼랑의 굴곡 */
  gate: number; ring: [number, number];
  hill: Vec2; ramps: number[]; ridge: [Vec2, Vec2]; crags: { at: Vec2; r: number; tall: number }[];
  roads: Vec2[][];
  /** 숲과 바위 땅의 가운데 */
  wood: Vec2; stony: Vec2;
}
const turn = (p: Vec2, k: number): Vec2 => { let { x, z } = p; for (let i = 0; i < k; i++) [x, z] = [-z, x]; return { x, z }; };
/** 사분면 좌표의 자리를 k번째 사분면에 놓는다. */
const put = (s: Shape, p: Vec2, k: number): Vec2 => turn(s.flip ? { x: p.z, z: p.x } : p, k);
/** 맵의 자리를 사분면 좌표로 바꾼다. */
function fold(s: Shape, x: number, z: number): Vec2 {
  if (x <= 0 && z > 0) [x, z] = [z, -x]; else if (x < 0) [x, z] = [-x, -z]; else if (z < 0) [x, z] = [-z, x];
  return s.flip ? { x: z, z: x } : { x, z };
}
/** 강의 가운데 줄. 축을 따라 u만큼 나아간 곳에서 옆으로 벗어난 거리 */
const course = (s: Shape, u: number): number => s.river.amp * Math.sin(((u - 50) / s.river.bend) * Math.PI * 2 + s.river.phase) * smooth(50, 74, u);
const riverHalf = (u: number): number => 5.2 + 3.2 * smooth(120, 160, u);
const toSegment = (p: Vec2, a: Vec2, b: Vec2): number => {
  const dx = b.x - a.x, dz = b.z - a.z, t = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return length(p.x - a.x - dx * t, p.z - a.z - dz * t);
};
const polar = (a: number, r: number): Vec2 => ({ x: Math.cos(a) * r, z: Math.sin(a) * r });
/** 강을 건너는 곳의 가운데와 강이 흐르는 방향. side 0은 x축의 강, 1은 z축의 강 */
function crossAt(s: Shape, u: number, side: 0 | 1): { at: Vec2; along: Vec2 } {
  const m = course(s, u), slope = course(s, u + 0.5) - course(s, u - 0.5), l = length(1, slope);
  return side === 0 ? { at: { x: u, z: m }, along: { x: 1 / l, z: slope / l } } : { at: { x: -m, z: u }, along: { x: -slope / l, z: 1 / l } };
}

function shape(seed: number): Shape {
  const r = dice(seed ^ 0x51f15e), near = (v: number, by: number) => v + (r() * 2 - 1) * by;
  const s: Shape = {
    seed, flip: r() < 0.5, river: { amp: near(5.5, 1.5), bend: near(72, 9), phase: r() * 6.283 }, bridge: near(91, 5), ford: near(136, 5),
    gate: Math.PI / 4 + near(0, 0.12), ring: [r() * 6.283, r() * 6.283], hill: { x: near(75, 3), z: near(43, 3) }, ramps: [], ridge: [{ x: near(109, 2), z: near(55, 2) }, { x: near(136, 4), z: near(66, 3) }], crags: [], roads: [], wood: { x: near(38, 5), z: near(118, 5) }, stony: { x: near(133, 5), z: near(46, 4) },
  };
  const toHome = Math.atan2(HOME - s.hill.z, HOME - s.hill.x);
  s.ramps = [toHome, toHome + Math.PI + near(0, 0.35)];
  const base: [number, number][] = [[118, 30], [150, 46], [122, 40], [146, 84], [68, 82], [150, 20], [24, 100], [54, 140], [104, 26]];
  s.crags = base.map(([x, z]) => ({ at: { x: near(x, 4), z: near(z, 4) }, r: near(2.7, 0.7), tall: near(3.8, 0.8) }));
  const home = { x: HOME, z: HOME }, out = polar(s.gate, 58), east = crossAt(s, s.bridge, 0).at, north = crossAt(s, s.bridge, 1).at;
  const fordE = crossAt(s, s.ford, 0).at, fordN = crossAt(s, s.ford, 1).at, foot = { x: s.hill.x + Math.cos(s.ramps[0]) * 20, z: s.hill.z + Math.sin(s.ramps[0]) * 20 };
  s.roads = [
    [polar(s.gate, 17), polar(s.gate, 39), out, { x: near(80, 3), z: near(84, 3) }, home],
    [home, { x: near(101, 2), z: 62 }, { x: 98, z: 46 }, { x: east.x, z: 14 }, east], [home, { x: near(70, 3), z: near(102, 3) }, { x: 15, z: north.z }, north],
    [foot, { x: 98, z: 62 }], [{ x: s.hill.x + Math.cos(s.ramps[1]) * 19, z: s.hill.z + Math.sin(s.ramps[1]) * 19 }, out],
    [home, { x: 141, z: 84 }, { x: 143, z: 58 }, { x: fordE.x, z: 15 }, fordE], [home, { x: near(80, 3), z: 134 }, { x: 16, z: fordN.z }, fordN],
  ];
  return s;
}

interface Spot { kind: number; h: number; bed: number }
/** 한 점의 땅. 높이와 막힘을 같은 식에서 정해 보이는 것과 지나갈 수 있는 것이 어긋나지 않는다. */
function survey(s: Shape, x: number, z: number, out: Spot): void {
  const p = fold(s, x, z), r = length(p.x, p.z), a = Math.atan2(p.z, p.x), fine = swirl(x, z, 0.23, s.seed + 1), broad = swirl(x, z, 0.055, s.seed + 2);
  const edge = HALF - Math.max(Math.abs(x), Math.abs(z), (Math.abs(x) + Math.abs(z)) * 0.552), coast = edge - 5.5 + (swirl(x, z, 0.045, s.seed + 7) - 0.35) * 5 + fine;
  // 바탕의 잔물결은 보기용이라 사분면마다 다르다. 물가에서는 잦아들어 네 바닷가가 같다.
  let h = 1.75 + (wave(x * 0.036, z * 0.036, s.seed + 3) * 0.75 + wave(x * 0.11, z * 0.11, s.seed + 4) * 0.28) * smooth(5, 16, coast), kind: number = G.field;

  // 구역
  const wood = length((p.x - s.wood.x) / 29, (p.z - s.wood.z) / 38) + broad * 0.2 + fine * 0.07, stony = length((p.x - s.stony.x) / 33, (p.z - s.stony.z) / 36) + broad * 0.22 + fine * 0.08;
  if (wood < 1) { kind = G.forest; h += 0.5 * smooth(1, 0.7, wood) * (1 + fine); }
  else if (stony < 1) { kind = G.rock; h += smooth(1, 0.6, stony) * (0.7 + fine * 0.8); }
  const inland = 1 - smooth(34, 40, r);
  h += inland * 0.5;

  // 구리 언덕
  const hx = p.x - s.hill.x, hz = p.z - s.hill.z, hr = length(hx, hz);
  let cliff = -9;
  if (hr < 26) {
    let lane = 99;
    for (const q of s.ramps) { const c = Math.cos(q), n = Math.sin(q); if (hx * c + hz * n > 0) lane = Math.min(lane, Math.abs(hx * n - hz * c)); }
    const edge = 11 + fine * 0.7, steep = 1 - smooth(edge - 0.8, edge + 3.6, hr), soft = 1 - smooth(8.5, 23, hr);
    h += 5.2 * mix(soft, steep, smooth(3.1, 4.9, lane));
    if (hr < edge + 4) kind = G.hill;
    if (lane > 3.9) cliff = Math.max(cliff, 2.2 - Math.abs(hr - edge - 1.5));
  }
  // 본진 앞의 산줄기와 흩어진 바위 덩어리
  const rd = 3.1 + fine * 0.9 - toSegment(p, s.ridge[0], s.ridge[1]);
  if (rd > -3) { h += (5.8 + broad * 1.5 + fine) * smooth(-1.4, 3, rd); cliff = Math.max(cliff, rd); }
  for (const c of s.crags) { const d = c.r + fine * 0.5 - length(p.x - c.at.x, p.z - c.at.z); if (d > -2) { h += c.tall * smooth(-1.1, 1.6, d); cliff = Math.max(cliff, d); } }
  // 가운데를 두른 벼랑과 고갯길. 사분면의 경계에서 이어지도록 굴곡은 90도마다 되풀이한다.
  const middle = 46.5 + 2.4 * Math.sin(a * 4 + s.ring[0]) + 1.5 * Math.sin(a * 8 + s.ring[1]), off = a - s.gate, lane = Math.abs(off) < 1.2 ? Math.abs(Math.sin(off)) * r : 99;
  const wall = Math.min(7.2 - Math.abs(r - middle), lane - 5.4 - fine * 0.4);
  if (Math.abs(r - middle) < 16) {
    h += smooth(-1.6, 5.4, wall) * (10.5 + 3 * Math.abs(swirl(x, z, 0.1, s.seed + 5)) + fine * 1.3) + 2.6 * (1 - smooth(1, 13, Math.abs(r - middle))) * (1 - smooth(5, 7, lane));
    cliff = Math.max(cliff, wall);
  }

  // 옛길
  let path = 9;
  const sway = smooth(16, 30, Math.min(p.x, p.z)) * smooth(56, 66, r) * 4.5, bent = { x: p.x + swirl(x, z, 0.05, s.seed + 8) * sway, z: p.z + swirl(x, z, 0.05, s.seed + 9) * sway }; // 강과 고개에서는 곧고 들에서는 굽는다.
  for (const line of s.roads) for (let i = 1; i < line.length; i++) path = Math.min(path, toSegment(bent, line[i - 1], line[i]));
  if (r < 30) path = Math.min(path, Math.abs(r - 17.5)); // 요새를 비켜 도는 길
  path += swirl(x, z, 0.13, s.seed + 6) * 0.45;
  if (path < 1.5) kind = G.road;

  // 강: 두 축을 따라 흐른다. 바깥쪽 물가는 이웃 사분면의 강이다.
  let bed = h, deck = false;
  if (wall < 1.2) for (const side of [0, 1] as const) {
    const u = side ? p.z : p.x, m = course(s, u), v = side ? p.x + m : p.z - m;
    if (u < middle + 3 || Math.abs(v) > 26) continue;
    const slope = course(s, u + 0.5) - course(s, u - 0.5), d = Math.abs(v) / length(1, slope) - riverHalf(u) - fine * 0.5; // 물가에서의 거리. 물속은 음수
    if (d > 14) continue;
    const shallow = 1 - smooth(6.5, 10, Math.abs(u - s.ford)), deep = mix(-2, WATER - 0.2 + fine * 0.13, shallow);
    h = d > 0 ? mix(WATER + 0.12, h, smooth(-1.5, 14, d)) : mix(WATER + 0.12, deep, smooth(0, -2.6, d));
    bed = h;
    if (d < 1.6 && kind !== G.road) kind = G.shore;
    if (d < -0.2) { kind = shallow > 0.5 ? G.ford : G.water; cliff = -9; }
    const c = crossAt(s, s.bridge, side), ax = p.x - c.at.x, az = p.z - c.at.z, along = Math.abs(ax * c.along.x + az * c.along.z), across = Math.abs(ax * c.along.z - az * c.along.x), long = riverHalf(s.bridge) + 2.6;
    if (along < 6 && across < long + 6) {
      const rise = 1.25 + 0.35 * (1 - smooth(0, long, across));
      if (along < 2.9 && across < long) { h = rise; deck = true; kind = G.bridge; cliff = -9; }
      else if (across >= long - 0.5 && along < 5) { h = mix(h, rise, (1 - smooth(long, long + 6, across)) * (1 - smooth(3, 5, along))); bed = h; }
    }
  }
  if (cliff > 0) {
    kind = G.cliff;
    // 아무도 오르지 못하는 곳이라 바위 턱과 모난 면을 마음껏 만든다.
    const step = 2.3, k = (h + swirl(x, z, 0.12, s.seed + 10)) / step, f = k - Math.floor(k), rough = smooth(0, 1.6, cliff);
    h += rough * ((Math.floor(k) + smooth(0.15, 0.6, f) - k) * step * 0.8 + wave(x * 0.37, z * 0.37, s.seed + 11) * 1.8 + (hash(Math.floor(x), Math.floor(z), s.seed + 12) - 0.5) * 1.5); bed = h;
  }

  // 바다: 모서리는 둥글고 물가는 들쭉날쭉하다.
  if (coast < 9) {
    const sink = 1 - smooth(-9, 5, coast);
    h = deck ? h : mix(h, -3.4, sink); bed = Math.min(bed, mix(bed, -3.4, sink));
    if (coast < 4.5 && kind < G.road) kind = G.shore;
    if (h < WATER - 0.45 && !deck) kind = G.water;
  }
  out.kind = kind; out.h = h; out.bed = deck ? bed : h;
}

// ---------- 칸 ----------

/** 모든 칸에서 mask가 1인 가장 가까운 칸까지의 거리의 제곱 (정확한 두 번 훑기) */
function distances(mask: (i: number) => boolean): Float64Array {
  const big = 1e9, d = new Float64Array(N * N), f = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1);
  for (let i = 0; i < N * N; i++) d[i] = mask(i) ? 0 : big;
  const line = (from: number, stride: number) => {
    for (let q = 0; q < N; q++) f[q] = d[from + q * stride];
    let k = 0; v[0] = 0; z[0] = -big; z[1] = big;
    for (let q = 1; q < N; q++) {
      let s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
      while (s <= z[k] && k > 0) { k--; s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = big;
    }
    k = 0;
    for (let q = 0; q < N; q++) { while (z[k + 1] < q) k++; d[from + q * stride] = (q - v[k]) ** 2 + f[v[k]]; }
  };
  for (let x = 0; x < N; x++) line(x, N);
  for (let y = 0; y < N; y++) line(y * N, 1);
  return d;
}
const cellOf = (v: number): number => clamp(Math.floor(v + HALF), 0, N - 1);
export const cellIndex = (p: Vec2): number => cellOf(p.z) * N + cellOf(p.x);

function build(seed: number): Land {
  const s = shape(seed), kind = new Uint8Array(N * N), height = new Float32Array(SPAN * SPAN), bed = new Float32Array(SPAN * SPAN), spot: Spot = { kind: 0, h: 0, bed: 0 };
  // 한 사분면만 살펴 나머지 셋에 옮긴다. 종류는 네 사분면이 똑같다.
  for (let j = 0; j < HALF; j++) for (let i = 0; i < HALF; i++) {
    survey(s, i + 0.5, j + 0.5, spot);
    for (let k = 0; k < 4; k++) kind[cellIndex(turn({ x: i + 0.5, z: j + 0.5 }, k))] = spot.kind;
  }
  for (let j = 0; j < SPAN; j++) for (let i = 0; i < SPAN; i++) { survey(s, i - HALF - RIM, j - HALF - RIM, spot); height[j * SPAN + i] = spot.h; bed[j * SPAN + i] = spot.bed; }
  const land = finish(seed, kind, height, bed, false);
  furnish(land, s);
  return land;
}
function finish(seed: number, kind: Uint8Array, height: Float32Array, bed: Float32Array, flat: boolean): Land {
  const gap = new Float32Array(N * N).fill(NEAR), open = new Uint8Array(N * N).fill(1), livable = new Uint8Array(GRID * GRID).fill(1);
  if (!flat) {
    const out = distances(i => kind[i] >= BLOCKED), into = distances(i => kind[i] < BLOCKED);
    for (let i = 0; i < N * N; i++) gap[i] = Math.min(NEAR, kind[i] >= BLOCKED ? 0.5 - Math.sqrt(into[i]) : Math.sqrt(out[i]) - 0.5);
    // 본진에서 퍼져 나가며 닿는 칸을 적는다. 몸이 지나갈 만한 틈만 센다.
    open.fill(0);
    const stack = [cellIndex({ x: HOME, z: HOME })];
    open[stack[0]] = 1;
    while (stack.length) { const i = stack.pop()!, x = i % N; for (const j of [x > 1 ? i - 1 : i, x < N - 2 ? i + 1 : i, i - N, i + N]) if (j >= N && j < N * (N - 1) && !open[j] && gap[j] >= 0.45) { open[j] = 1; stack.push(j); } }
    for (let t = 0; t < GRID * GRID; t++) {
      let n = 0;
      const x0 = (t % GRID) * TILE, z0 = Math.floor(t / GRID) * TILE;
      for (let z = 0; z < TILE; z++) for (let x = 0; x < TILE; x++) n += open[(z0 + z) * N + x0 + x];
      livable[t] = n >= TILE * TILE * 0.4 ? 1 : 0;
    }
  }
  return { seed, kind, gap, open, height, bed, livable, livableCount: livable.reduce((a, b) => a + b, 0), homes: [], crossings: [], hills: [], camps: [], relics: [], herds: [], nodes: [], flat };
}

// ---------- 놓을 것 ----------

/** 자원 무더기: 사분면 좌표의 자리, 수, 퍼진 정도 */
const PATCHES: [ResourceKind, number, number, number, number][] = [
  // 본진 들판. 예전 맵과 같은 거리에 둔다.
  ['wood', 82, 112, 14, 11], ['food', 122, 118, 7, 7], ['stone', 121, 84, 7, 6], ['fiber', 98, 120, 5, 6], ['herb', 75, 97, 3, 5],
  // 깊은 숲
  ['wood', 36, 104, 13, 15], ['wood', 40, 134, 13, 14], ['wood', 22, 122, 6, 9], ['herb', 44, 116, 4, 10], ['food', 52, 144, 4, 6],
  // 바위 땅
  ['stone', 138, 52, 6, 11], ['stone', 118, 34, 4, 7], ['copper', 146, 34, 2, 5], ['fiber', 152, 66, 3, 6],
  // 강가: 다리와 여울 곁의 철과 금
  ['iron', 110, 15, 2, 4], ['gold', 17, 110, 1, 4], ['fiber', 70, 14, 4, 6], ['fiber', 14, 74, 4, 6], ['fiber', 143, 13, 3, 5], ['food', 49, 37, 3, 5],
  // 고갯길 앞 들판과 바닷가
  ['food', 60, 70, 4, 7], ['wood', 52, 82, 5, 7], ['stone', 92, 66, 3, 5], ['wood', 138, 134, 8, 9], ['food', 146, 104, 5, 7], ['fiber', 108, 146, 5, 7], ['wood', 82, 148, 5, 6], ['herb', 146, 88, 3, 6],
  // 가운데 분지
  ['iron', 22, 16, 2, 5], ['gold', 13, 25, 1, 3], ['gem', 31, 9, 1, 3], ['wood', 12, 33, 2, 4],
];

function furnish(land: Land, s: Shape): void {
  const r = dice(s.seed ^ 0x2c1b3c), near = (x: number, z: number, by: number): Vec2 => free(land, s, { x: x + (r() * 2 - 1) * by, z: z + (r() * 2 - 1) * by });
  const round = (p: Vec2) => [0, 1, 2, 3].map(k => put(s, p, k));
  land.homes = [0, 1, 2, 3].map(k => turn({ x: HOME, z: HOME }, k));
  land.hills = round(s.hill);
  for (const [u, kind, half] of [[s.bridge, 'bridge', 2.9], [s.ford, 'ford', 8]] as const) {
    const c = crossAt(s, u, 0), a = round(c.at), b = round({ x: c.at.x - c.along.z, z: c.at.z + c.along.x });
    a.forEach((at, i) => land.crossings.push({ at, dir: { x: b[i].x - at.x, z: b[i].z - at.z }, kind, half, reach: riverHalf(u) + (kind === 'bridge' ? 2.6 : 1) }));
  }
  round(polar(s.gate, 46.5)).forEach(at => { const l = length(at.x, at.z); land.crossings.push({ at, dir: { x: at.x / l, z: at.z / l }, kind: 'gate', half: 5.4, reach: 8 }); });

  const small = near(138, 38, 3), den = near(36, 126, 4), old = near(134, 132, 3), hidden = near(58, 18, 2);
  land.camps.push({ level: 3, at: { x: 0, z: 0 }, raidAt: 900 });
  round(small).forEach(at => land.camps.push({ level: 1, at, raidAt: 330 }));
  round(den).forEach(at => land.camps.push({ level: 2, at, raidAt: 600 }));
  land.relics = [...round(old), ...round(hidden)];
  const herd = (kind: UnitKind, count: number, x: number, z: number) => land.herds.push({ kind, count, spots: round(near(x, z, 4)) });
  herd('deer', 3, 118, 142); herd('deer', 2, 64, 82); herd('boar', 1, 150, 76); herd('wolf', 3, 44, 94);

  // 본진과 야영지, 옛터, 길을 비워 두고 자원을 흩는다. 돌려 놓은 것끼리도 겹치지 않게 본다.
  const keep: [Vec2, number][] = [[{ x: HOME, z: HOME }, 9], [small, 6], [den, 6], [old, 4], [hidden, 4], [{ x: 0, z: 0 }, 8]], placed: Vec2[] = [];
  const add = (kind: ResourceKind, cx: number, cz: number, count: number, spread: number) => {
    for (let n = 0, tries = 0; n < count && tries < count * 60; tries++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * spread * (1 + tries / (count * 40)), p = { x: cx + Math.cos(a) * d, z: cz + Math.sin(a) * d }, at = put(s, p, 0), i = cellIndex(at);
      if (!land.open[i] || sample(land, at) < 1.1 || land.kind[i] === G.road || land.kind[i] === G.bridge || land.kind[i] === G.ford) continue;
      if (keep.some(([q, far]) => dist(q, p) < far) || placed.some(q => [0, 1, 2, 3].some(k => dist(turn(q, k), at) < 2.2)) || dist(turn(at, 1), at) < 2.2) continue;
      placed.push(at); n++;
      for (let k = 0; k < 4; k++) land.nodes.push({ kind, at: turn(at, k) });
    }
  };
  for (const p of PATCHES) add(...p);
  add('copper', s.hill.x, s.hill.z, 4, 7); add('gem', s.hill.x, s.hill.z, 1, 6);
}
/** 사분면 좌표에서 가장 가까운 트인 자리 */
function free(land: Land, s: Shape, p: Vec2): Vec2 {
  for (let d = 0; d < 20; d += 1) for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, q = { x: p.x + Math.cos(a) * d, z: p.z + Math.sin(a) * d }, at = put(s, q, 0), c = cellIndex(at);
    if (land.open[c] && sample(land, at) >= 3 && land.kind[c] !== G.ford && land.kind[c] !== G.bridge) return q;
  }
  return p;
}

// ---------- 찾아 쓰기 ----------

const made = new Map<number, Land>();
let plain: Land | null = null;
/** 평평하고 텅 빈 땅. 씨앗이 없는 상태에서 쓴다. */
const flatLand = (): Land => (plain ??= finish(0, new Uint8Array(N * N), new Float32Array(SPAN * SPAN).fill(1.75), new Float32Array(SPAN * SPAN).fill(1.75), true));
/** 이 판의 땅. 만든 땅은 몇 개까지 기억해 둔다. */
export function landOf(state: Pick<GameState, 'landSeed'>): Land { return state.landSeed === undefined ? flatLand() : landFrom(state.landSeed); }
export function landFrom(seed: number): Land {
  let land = made.get(seed);
  if (!land) {
    land = build(seed);
    if (made.size >= 4) made.delete(made.keys().next().value!);
    made.set(seed, land);
  }
  return land;
}

/** 막힌 곳까지의 거리. 칸 사이를 부드럽게 잇는다. */
export function sample(land: Land, p: Vec2, g: Float32Array = land.gap): number {
  const x = clamp(p.x + HALF - 0.5, 0, N - 1.001), z = clamp(p.z + HALF - 0.5, 0, N - 1.001), i = x | 0, j = z | 0, u = x - i, v = z - j, k = j * N + i;
  return (g[k] * (1 - u) + g[k + 1] * u) * (1 - v) + (g[k + N] * (1 - u) + g[k + N + 1] * u) * v;
}
/** 땅의 높이. 화면과 규칙이 함께 쓴다. 다리 위에서는 다리의 높이다. */
export function heightOf(land: Land, px: number, pz: number, field: Float32Array = land.height): number {
  const x = clamp(px + HALF + RIM, 0, SPAN - 1.001), z = clamp(pz + HALF + RIM, 0, SPAN - 1.001), i = x | 0, j = z | 0, u = x - i, v = z - j, k = j * SPAN + i;
  return (field[k] * (1 - u) + field[k + 1] * u) * (1 - v) + (field[k + SPAN] * (1 - u) + field[k + SPAN + 1] * u) * v;
}
export const groundAt = (land: Land, p: Vec2): number => land.kind[cellIndex(p)];
export const isBlocked = (land: Land, p: Vec2): boolean => land.kind[cellIndex(p)] >= BLOCKED;
/** 벼랑은 화살과 시야를 막고, 물은 막지 않는다. */
export const isCliff = (land: Land, p: Vec2): boolean => land.kind[cellIndex(p)] === G.cliff;
/** 이 땅에서 걷거나 타고 가는 빠르기 */
export const paceAt = (land: Land, p: Vec2, riding = false): number => { if (land.flat) return 1; const g = GROUNDS[land.kind[cellIndex(p)]]; return riding ? g.ride : g.pace; };

/** 벼랑만 막는 몸(배)이 쓰는 거리. 물은 지나간다. */
const afloat = new WeakMap<Land, Float32Array>();
function cliffGap(land: Land): Float32Array {
  let g = afloat.get(land);
  if (!g) {
    g = new Float32Array(N * N).fill(NEAR);
    if (!land.flat) { const out = distances(i => land.kind[i] === G.cliff), into = distances(i => land.kind[i] !== G.cliff); for (let i = 0; i < N * N; i++) g[i] = Math.min(NEAR, land.kind[i] === G.cliff ? 0.5 - Math.sqrt(into[i]) : Math.sqrt(out[i]) - 0.5); }
    afloat.set(land, g);
  }
  return g;
}
/** 배를 벼랑에서 밀어낸다. 물 위로는 지나간다. */
export function keepOffCliff(land: Land, p: Vec2, body: number): void {
  if (land.flat) return;
  const g = cliffGap(land);
  for (let i = 0; i < 4; i++) {
    const d = sample(land, p, g), e = 0.5;
    if (d >= body) return;
    const gx = sample(land, { x: p.x + e, z: p.z }, g) - sample(land, { x: p.x - e, z: p.z }, g), gz = sample(land, { x: p.x, z: p.z + e }, g) - sample(land, { x: p.x, z: p.z - e }, g), l = length(gx, gz);
    if (l < 1e-3) return;
    p.x += (gx / l) * (body - d); p.z += (gz / l) * (body - d);
  }
}
/** 배가 뜨는 곳인가: 깊은 물과 여울 */
export const isWater = (land: Land, p: Vec2): boolean => { if (land.flat) return false; const k = groundAt(land, p); return k === G.water || k === G.ford; };

/** 물이나 벼랑에 닿은 몸을 밖으로 밀어낸다. 벽을 따라 미끄러진다. */
export function keepOff(land: Land, p: Vec2, body: number): void {
  if (land.flat) return;
  for (let i = 0; i < 3; i++) {
    const d = sample(land, p);
    if (d >= body) return;
    const e = 0.5, gx = sample(land, { x: p.x + e, z: p.z }) - sample(land, { x: p.x - e, z: p.z }), gz = sample(land, { x: p.x, z: p.z + e }) - sample(land, { x: p.x, z: p.z - e }), l = length(gx, gz);
    if (l < 1e-3) break;
    p.x += (gx / l) * (body - d); p.z += (gz / l) * (body - d);
  }
  if (sample(land, p) < 0) { const q = nearOpen(land, p); p.x = q.x; p.z = q.z; }
}
/** 걸어서 닿을 수 있는 가장 가까운 자리 */
export function nearOpen(land: Land, p: Vec2, room = 0.45): Vec2 {
  const x = cellOf(p.x), z = cellOf(p.z);
  if (land.open[z * N + x] && land.gap[z * N + x] >= room) return { x: p.x, z: p.z };
  let best: Vec2 = { x: p.x, z: p.z }, bestD = Infinity;
  for (let r = 1; r < 60 && bestD > r; r++) for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i += Math.abs(j) === r ? 1 : 2 * r) {
    const cx = x + i, cz = z + j;
    if (cx < 2 || cz < 2 || cx >= N - 2 || cz >= N - 2 || !land.open[cz * N + cx] || land.gap[cz * N + cx] < room) continue;
    const q = { x: cx + 0.5 - HALF, z: cz + 0.5 - HALF }, d = dist(q, p);
    if (d < bestD) { bestD = d; best = q; }
  }
  return best;
}
/** 이 자리에 반경 r의 건물을 세울 수 없는 이유 */
export function siteProblem(land: Land, at: Vec2, r: number): string | null {
  if (land.flat) return null;
  const k = groundAt(land, at);
  if (k === G.bridge || k === G.ford) return '물길 위에는 지을 수 없습니다';
  if (sample(land, at) < Math.min(NEAR - 0.1, r)) return '물이나 벼랑에 너무 가깝습니다';
  if (r < 1) return null; // 성벽은 비탈에도 선다.
  const around = [[r, 0], [-r, 0], [0, r], [0, -r]].map(([x, z]) => heightOf(land, at.x + x, at.z + z));
  return Math.max(...around) - Math.min(...around) > 1.1 + r * 0.12 ? '땅이 너무 비탈졌습니다' : null;
}
