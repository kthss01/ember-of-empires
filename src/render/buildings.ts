import * as THREE from 'three';
import { upgradeCost } from '../sim/build';
import { BUILDINGS, FACTIONS, SIZE, STAGES } from '../sim/config';
import { costEntries } from '../sim/goods';
import { isBarrier } from '../sim/shape';
import type { Building, BuildingType, Civ, Cost, Era, GameState, Good, Vec2 } from '../sim/types';
import { buildingModel, extraModel, type BuildingModel } from './architecture';
import { merge, paint, type P3, type Spot } from './kit';
import { glowing, Life, steady, swaying, swayingDepth } from './life';
import { heightAt } from './terrain';

// 건물을 그린다. 짓는 동안에는 네 단계(STAGES)가 눈에 보인다.
//   터 닦기: 다진 흙바닥, 말뚝과 줄, 쌓아 둔 자재, 올라오는 기단
//   뼈대 세우기: 기둥과 들보, 서까래
//   벽 올리기: 완성 모델이 아래부터 차오르고 비계가 선다
//   지붕과 마무리: 지붕까지 덮이고 비계가 걷힌다
// 짓는 차례(steps)를 가진 모델은 그 차례대로 조각을 세운다: 다 선 조각은 그대로 두고, 지금 서는 조각만 아래부터 차오른다.
// 차례가 없는 옛 모델은 높이로 잘라 보여 주고(재질의 자르는 면), 뼈대는 모델의 크기를 재서 따로 세운다.
// 비계와 자재 더미는 모델의 크기를 재서 만들고, 현장 하나의 소품은 도형 하나에 모아 한 번에 그린다.
// 다 지은 건물은 살아 움직인다(life.ts): 굴뚝의 연기와 솥의 김, 일렁이는 불과 밤에 켜지는 창, 바람에 흔들리는 천. 짓는 동안에는 켜지 않는다.

const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0), EMPTY = new THREE.BufferGeometry();
const [GROUND, FRAMED, WALLED] = STAGES.map(s => s.upto);
/** 일을 시작하기 직전 현장에 가장 많이 쌓이는 자재(전체에 대한 비율) */
const SPARE = Math.max(...STAGES.map((s, i) => s.mats - (i ? STAGES[i - 1].upto : 0)));
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v), clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
/** v가 a에서 b로 가는 동안 0에서 1로 부드럽게 오른다. */
const ramp = (v: number, a: number, b: number): number => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const topOf = (g: THREE.BufferGeometry): number => { if (!g.boundingBox) g.computeBoundingBox(); return g.boundingBox!.max.y; };
/** 카메라가 읽는 건물 높이 */
export const roofOf = (b: Building, state: GameState): number => topOf(buildingModel(b.type, state.civs[b.civId].factionId, state.civs[b.civId].era, b.level).solid);

// ---------- 완성 모델의 크기 ----------

/** 깃대처럼 가늘고 높은 것에 속지 않도록 면의 넓이로 잰다. */
interface Shape {
  /** 가장 높은 곳, 지붕 꼭대기, 벽 머리, 기단 윗면 */
  top: number; ridge: number; wall: number; base: number;
  /** 벽이 선 자리 */
  x0: number; x1: number; z0: number; z1: number;
  /** 비계를 세울 만큼 높은가 */
  tall: boolean;
  /** 벽의 색. 떨어진 조각에 쓴다. */
  tone: THREE.Color;
}
const shapes = new Map<string, Shape>();
function shapeOf(key: string, type: BuildingType, solid: THREE.BufferGeometry): Shape {
  const hit = shapes.get(key);
  if (hit) return hit;
  const p = solid.getAttribute('position').array, c = solid.getAttribute('color').array, n = p.length / 9, top = topOf(solid), box = solid.boundingBox!;
  const area = new Float32Array(n), mid = new Float32Array(n * 3), rows = new Float32Array(48);
  let all = 0;
  for (let i = 0, o = 0; i < n; i++, o += 9) {
    const ux = p[o + 3] - p[o], uy = p[o + 4] - p[o + 1], uz = p[o + 5] - p[o + 2], vx = p[o + 6] - p[o], vy = p[o + 7] - p[o + 1], vz = p[o + 8] - p[o + 2];
    const a = Math.sqrt((uy * vz - uz * vy) ** 2 + (uz * vx - ux * vz) ** 2 + (ux * vy - uy * vx) ** 2) / 2;
    area[i] = a; all += a;
    for (let k = 0; k < 3; k++) mid[i * 3 + k] = (p[o + k] + p[o + 3 + k] + p[o + 6 + k]) / 3;
    rows[Math.min(47, Math.max(0, Math.floor((mid[i * 3 + 1] / top) * 48)))] += a;
  }
  let bulk = top, sum = 0;
  for (let i = 0; i < 48; i++) { sum += rows[i]; if (sum >= all * 0.96) { bulk = ((i + 1) / 48) * top; break; } }
  // 기단 위, 지붕 아래에 놓인 면이 차지한 자리가 벽이 선 자리다.
  const inWall = (i: number) => mid[i * 3 + 1] > bulk * 0.2 && mid[i * 3 + 1] < bulk * 0.5;
  const span = (axis: 0 | 2): [number, number] => {
    const from = axis ? box.min.z : box.min.x, to = axis ? box.max.z : box.max.x, cols = new Float32Array(64);
    let total = 0, run = 0, lo = from, found = false;
    for (let i = 0; i < n; i++) if (inWall(i)) { cols[Math.min(63, Math.floor(((mid[i * 3 + axis] - from) / (to - from)) * 64))] += area[i]; total += area[i]; }
    if (!total) return [from * 0.6, to * 0.6];
    for (let i = 0; i < 64; i++) {
      run += cols[i];
      if (!found && run >= total * 0.05) { lo = from + (i / 64) * (to - from); found = true; }
      if (run >= total * 0.95) return [lo, from + ((i + 1) / 64) * (to - from)];
    }
    return [lo, to];
  };
  let [x0, x1] = span(0), [z0, z1] = span(2);
  const foot = SIZE[type], hx = foot.w / 2, hz = foot.d / 2;
  if (isBarrier(type)) { x1 = hx - 0.06; x0 = -x1; z0 = Math.max(-0.75 * hz, Math.min(z0, -0.4 * hz)); z1 = Math.min(0.75 * hz, Math.max(z1, 0.4 * hz)); }
  else { const lx = foot.round ? hx * 0.86 : hx - 0.05, lz = foot.round ? hz * 0.86 : hz - 0.05; x0 = Math.max(x0, -lx); x1 = Math.min(x1, lx); z0 = Math.max(z0, -lz); z1 = Math.min(z1, lz); }
  if (x1 - x0 < 0.8) { const m = (x0 + x1) / 2; x0 = m - 0.4; x1 = m + 0.4; }
  if (z1 - z0 < 0.8) { const m = (z0 + z1) / 2; z0 = m - 0.4; z1 = m + 0.4; }
  const tone = new THREE.Color(0, 0, 0);
  let weight = 0;
  for (let i = 0; i < n; i++) if (inWall(i)) { tone.r += c[i * 9] * area[i]; tone.g += c[i * 9 + 1] * area[i]; tone.b += c[i * 9 + 2] * area[i]; weight += area[i]; }
  if (weight) tone.multiplyScalar(1 / weight); else tone.set('#9a968c');
  const tall = bulk >= 1.6, shape: Shape = { top, ridge: bulk * 0.95, wall: Math.max(0.45, bulk * 0.55), base: Math.min(0.9, Math.max(0.14, bulk * 0.08)), x0, x1, z0, z1, tall, tone };
  shapes.set(key, shape);
  return shape;
}
/** 짓는 차례를 가진 모델에서 조각마다 잰 것 */
interface Order {
  /** 조각이 끝나는 꼭짓점 번호 */
  ends: Uint32Array;
  /** 조각의 바닥과 꼭대기, 그 조각까지 선 건물의 높이 */
  lo: Float32Array; hi: Float32Array; top: Float32Array;
  /** 단계마다의 첫 조각 번호. 다섯째 칸은 조각의 수 */
  first: number[];
}
const orders = new Map<string, Order | null>();
function orderOf(key: string, model: BuildingModel): Order | null {
  const hit = orders.get(key);
  if (hit !== undefined) return hit;
  const steps = model.steps, n = steps?.ends.length ?? 0;
  let order: Order | null = null;
  if (steps && n) {
    const y = model.solid.getAttribute('position'), lo = new Float32Array(n), hi = new Float32Array(n), top = new Float32Array(n), first = [0, 0, 0, 0, n];
    for (let i = 0, from = 0, most = 0; i < n; from = steps.ends[i++]) {
      let a = Infinity, b = -Infinity;
      for (let j = from; j < steps.ends[i]; j++) { const h = y.getY(j); if (h < a) a = h; if (h > b) b = h; }
      lo[i] = a; hi[i] = b; top[i] = most = Math.max(most, b);
    }
    for (let s = 1; s < 4; s++) { let i = first[s - 1]; while (i < n && steps.stage[i] < s) i++; first[s] = i; }
    order = { ends: steps.ends, lo, hi, top, first };
  }
  orders.set(key, order);
  return order;
}
/** 진행도 p까지 다 선 조각의 수. 지금 서는 조각이 얼마나 섰는지(0~1)는 RISEN에 둔다. 한 단계의 조각들은 그 단계의 시간을 고르게 나눠 쓴다. */
let RISEN = 0;
function builtAt(o: Order, p: number): number {
  for (let s = 0, from = 0; s < STAGES.length; from = STAGES[s++].upto) {
    const upto = STAGES[s].upto;
    if (p >= upto) continue;
    const count = o.first[s + 1] - o.first[s], t = clamp01((p - from) / (upto - from)) * count, whole = Math.min(count, Math.floor(t));
    RISEN = whole < count ? t - whole : 0;
    return o.first[s] + whole;
  }
  RISEN = 0;
  return o.ends.length;
}
/** 같은 꼭짓점을 나눠 쓰면서 그리는 구간만 따로 갖는 도형 */
function partOf(whole: THREE.BufferGeometry): THREE.BufferGeometry {
  const part = new THREE.BufferGeometry();
  for (const name of Object.keys(whole.attributes)) part.setAttribute(name, whole.attributes[name]);
  part.boundingBox = whole.boundingBox; part.boundingSphere = whole.boundingSphere;
  return part;
}
/** 나눠 쓰는 꼭짓점은 그대로 두고 이 도형만 치운다. */
function freePart(part: THREE.BufferGeometry): void { for (const name of Object.keys(part.attributes)) part.deleteAttribute(name); part.dispose(); }

/** 진행도에 따라 완성 모델을 어디까지 보여 줄지(모델의 높이). 뼈대를 세우는 동안에는 기단만 보인다. 짓는 차례가 없는 모델에 쓴다. */
function cutAt(s: Shape, p: number): number {
  if (p < GROUND) return (s.base * p) / GROUND;
  if (p < FRAMED) return s.base;
  if (p < WALLED) return s.base + ((s.wall - s.base) * (p - FRAMED)) / (WALLED - FRAMED);
  return s.wall + (s.top + 0.06 - s.wall) * Math.min(1, (p - WALLED) / ((1 - WALLED) * 0.95));
}

// ---------- 공사 소품 ----------

const STAKE = 0, PAD = 1, PILE = 2, FRAME = 3, SCAFFOLD = 4;
const SOIL = '#b0966a', PEG = '#a67c4e', CORD = '#f1e8cf', TIMBER = '#b98a55', BEAM = '#a67446', POLE = '#c9a36c', BOARD = '#d8b77f', STRUT = '#9a6f42';
/** 자재 더미에 쌓이는 한 덩이의 크기와 색 */
const HEAP: Partial<Record<Good, { size: P3; color: string }>> = {
  wood: { size: [0.26, 0.26, 1.25], color: '#8b6343' }, plank: { size: [0.6, 0.09, 1.3], color: '#c9a064' }, stone: { size: [0.5, 0.36, 0.44], color: '#9b978d' },
  brick: { size: [0.56, 0.3, 0.4], color: '#b8623a' }, fiber: { size: [0.46, 0.34, 0.52], color: '#cdb878' }, cloth: { size: [0.5, 0.2, 0.38], color: '#e3d8b8' },
  bronze: { size: [0.36, 0.16, 0.22], color: '#b8823c' }, steel: { size: [0.36, 0.16, 0.22], color: '#8f979d' }, gem: { size: [0.22, 0.22, 0.22], color: '#8fb7d0' },
};
const CRATE = { size: [0.45, 0.4, 0.45] as P3, color: '#b9864c' };

/**
 * 소품 한 조각. 막대(len > 0)는 a에서 d 방향으로 자라고, 덩어리(len = 0)는 a에서 커진다.
 * t0~t1은 그 조각이 서는 때(맡은 일 안에서의 비율), slot과 nth는 조각마다 뜻이 다르다(자재의 종류와 쌓인 순서, 발판 표시).
 */
interface Piece { part: number; from: number; to: number; ax: number; ay: number; az: number; dx: number; dy: number; dz: number; len: number; t0: number; t1: number; slot: number; nth: number }
interface Plan {
  geo: THREE.BufferGeometry; src: ArrayLike<number>; pieces: Piece[];
  /** 부위가 끝나는 꼭짓점 번호. 단계에 맞는 부위만 그리는 데 쓴다. */
  ends: number[];
  /** 더미에 쌓는 자재와 필요한 양, 자재마다의 조각 수, 더미가 놓인 자리 */
  goods: [Good, number][]; counts: number[]; heap: [number, number];
  /** 발판이 오르내리는 높이 */
  rise: number;
}

/** a에서 b로 뻗은 각진 막대. sides는 단면의 모서리 수, caps는 막을 끝의 수(1이면 b쪽만) */
function stick(a: P3, b: P3, thick: number, sides: number, caps: number): THREE.BufferGeometry {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), D = B.clone().sub(A).normalize();
  const U = Math.abs(D.y) > 0.99 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3().crossVectors(UP, D).normalize(), V = new THREE.Vector3().crossVectors(D, U);
  const r = thick / (2 * Math.cos(Math.PI / sides)), ring: THREE.Vector3[] = [], v: number[] = [];
  for (let i = 0; i < sides; i++) { const q = ((i + 0.5) / sides) * TAU; ring.push(U.clone().multiplyScalar(Math.cos(q) * r).addScaledVector(V, Math.sin(q) * r)); }
  const put = (at: THREE.Vector3, i: number) => { const c = ring[i % sides]; v.push(at.x + c.x, at.y + c.y, at.z + c.z); };
  for (let i = 0; i < sides; i++) { put(A, i); put(A, i + 1); put(B, i + 1); put(A, i); put(B, i + 1); put(B, i); }
  for (let i = 1; i < sides - 1; i++) {
    if (caps > 0) { put(B, 0); put(B, i); put(B, i + 1); }
    if (caps > 1) { put(A, 0); put(A, i + 1); put(A, i); }
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
}
/** 다진 흙바닥. 비탈에서도 뜨지 않게 옆면을 땅속까지 내린다. points는 위에서 보아 z+에서 x+로 도는 차례 */
function slab(points: [number, number][], top: number, deep: number): THREE.BufferGeometry {
  const v: number[] = [];
  points.forEach(([x0, z0], i) => {
    const [x1, z1] = points[(i + 1) % points.length];
    v.push(0, top, 0, x0, top, z0, x1, top, z1, x0, top, z0, x0, -deep, z0, x1, -deep, z1, x0, top, z0, x1, -deep, z1, x1, top, z1);
  });
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
}

/** 조각을 차례로 모아 도형 하나로 묶는다. */
class Draft {
  readonly pieces: Piece[] = [];
  private parts: THREE.BufferGeometry[] = [];
  private used = 0;

  private add(part: number, geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, more: Partial<Piece>): this {
    // 조각마다 밝기를 조금씩 달리해 손으로 세운 느낌을 낸다.
    const g = paint(geo, new THREE.Color(color).offsetHSL(0, 0, (((this.pieces.length * 7919) % 13) / 13 - 0.5) * 0.045)), from = this.used;
    this.used += g.getAttribute('position').count;
    this.pieces.push({ part, from, to: this.used, ax: 0, ay: 0, az: 0, dx: 0, dy: 1, dz: 0, len: 0, t0: 0, t1: 1, slot: 0, nth: 0, ...more });
    this.parts.push(g);
    return this;
  }
  rod(part: number, a: P3, b: P3, thick: number, color: string, t0 = 0, t1 = 1, sides = 4, caps = 0): this {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], len = Math.sqrt(dx * dx + dy * dy + dz * dz);
    return this.add(part, stick(a, b, thick, sides, caps), color, { ax: a[0], ay: a[1], az: a[2], dx: dx / len, dy: dy / len, dz: dz / len, len, t0, t1 });
  }
  lump(part: number, geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, at: P3, more: Partial<Piece> = {}): this {
    return this.add(part, geo, color, { ax: at[0], ay: at[1], az: at[2], ...more });
  }
  /** 완성 모델처럼 땅에 가까울수록 조금 어둡게 한다. */
  build(): THREE.BufferGeometry {
    const geo = merge(this.parts), p = geo.getAttribute('position'), c = geo.getAttribute('color');
    for (let i = 0; i < p.count; i++) { const k = 0.8 + 0.2 * clamp01(p.getY(i) / 1.6); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); }
    geo.computeBoundingSphere();
    return geo;
  }
  /** 부위가 끝나는 꼭짓점 번호 */
  ends(): number[] {
    const out = [0, 0, 0, 0, 0];
    for (const c of this.pieces) for (let k = c.part; k < out.length; k++) out[k] = Math.max(out[k], c.to);
    return out;
  }
}

/**
 * 터의 둘레를 도는 점들. 네모난 터는 귀퉁이에서 시작해 every m쯤마다 하나씩, 둥근 터는 고르게 놓는다. out만큼 밖으로 낸다.
 * 위에서 보아 z+에서 x+로 도는 차례다.
 */
function around(type: BuildingType, out: number, every = 0): [number, number][] {
  const { w, d, round } = SIZE[type];
  if (round) { const r = w / 2 + out, n = every ? Math.max(4, Math.round((Math.PI * w) / every)) : 12; return Array.from({ length: n }, (_, i): [number, number] => [Math.sin(((i + 0.5) / n) * TAU) * r, Math.cos(((i + 0.5) / n) * TAU) * r]); }
  const x = w / 2 + out, z = d / 2 + out, at: [number, number][] = [];
  for (const [ax, az, bx, bz] of [[x, z, x, -z], [x, -z, -x, -z], [-x, -z, -x, z], [-x, z, x, z]]) {
    const n = every ? Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / every)) : 1;
    for (let i = 0; i < n; i++) at.push([ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n]);
  }
  return at;
}
/** 터를 잡은 말뚝과 줄. 긴 변에는 말뚝을 더 박는다. */
function stakes(d: Draft, type: BuildingType): void {
  const at = around(type, isBarrier(type) ? -0.05 : 0.12, 4.2);
  for (const [x, z] of at) d.rod(STAKE, [x, -0.35, z], [x, 0.64, z], 0.09, PEG, 0, 1, 4, 1);
  at.forEach(([x, z], i) => { const [x1, z1] = at[(i + 1) % at.length]; d.rod(STAKE, [x, 0.5, z], [x1, 0.5, z1], 0.035, CORD, 0, 1, 3); });
}
/** 자재 더미. 드는 양이 많은 자재일수록 여러 덩이로 쌓고, 큰 건물일수록 더미도 크다. 문 앞을 비켜 건물 밖 땅에 놓는다. */
function heap(d: Draft, type: BuildingType, cost: Cost): Pick<Plan, 'goods' | 'counts' | 'heap'> {
  const foot = SIZE[type], line = isBarrier(type), span = Math.sqrt(foot.w * foot.d);
  const most = line ? 5 : clamp(Math.round(span * 0.9), 5, 16), big = line ? 1 : clamp(0.82 + span / 22, 1, 1.5);
  const goods = costEntries(cost).sort((a, b) => b[1] - a[1]).slice(0, 4), total = goods.reduce((n, [, v]) => n + v, 0);
  const counts = goods.map(([, v]) => Math.max(1, Math.round((v / total) * most)));
  while (counts.reduce((a, b) => a + b, 0) > most) counts[counts.indexOf(Math.max(...counts))]--;
  const turn = foot.round ? 0.5 : 0, reach = foot.w / 2 + 1.5;
  const at: [number, number] = line ? [0.25, foot.d / 2 + 0.8] : foot.round ? [Math.sin(turn) * reach, Math.cos(turn) * reach] : [foot.w * 0.25, foot.d / 2 + 1.55];
  const looks = goods.map(([g]) => HEAP[g] ?? CRATE), rows = counts.map(n => Math.min(4, n)), widths = looks.map((l, i) => rows[i] * l.size[0] * big * 1.06), cos = Math.cos(turn), sin = Math.sin(turn);
  let x = -(widths.reduce((a, b) => a + b, 0) + 0.2 * (goods.length - 1)) / 2;
  looks.forEach((look, slot) => {
    const [w, h, l] = look.size.map(v => v * big), n = counts[slot];
    // 아래 줄부터 한 덩이씩 줄여 가며 위로 쌓는다.
    for (let nth = 0, layer = 0, k = 0, row = rows[slot]; nth < n; nth++, k++) {
      if (k >= row && row > 1) { k = 0; layer++; row--; }
      const up = row > 1 ? layer : layer + k, lx = x + widths[slot] / 2 + (row > 1 ? k - (row - 1) / 2 : 0) * w * 1.06, lz = ((nth * 5 + slot * 3) % 4) * 0.05 - 0.08, y = up * h * 0.96;
      const gx = at[0] + lx * cos + lz * sin, gz = at[1] - lx * sin + lz * cos;
      d.lump(PILE, new THREE.BoxGeometry(w, h, l).translate(0, h / 2, 0).rotateY(turn + ((nth * 7 + slot) % 5) * 0.05 - 0.1).translate(gx, y, gz), look.color, [gx, y, gz], { slot, nth });
    }
    x += widths[slot] + 0.2;
  });
  return { goods, counts, heap: at };
}
/** 기둥과 들보, 서까래. 낮은 것과 성벽에는 서까래를 올리지 않는다. */
function frame(d: Draft, s: Shape, line: boolean): void {
  const x0 = s.x0 + 0.1, x1 = s.x1 - 0.1, z0 = s.z0 + 0.1, z1 = s.z1 - 0.1, W = s.wall, R = s.ridge, roofed = s.tall && !line && R > W + 0.4;
  const [gap, grow, start, pace, long] = roofed ? [0.07, 0.22, 0.42, 0.07, 0.16] : [0.1, 0.3, 0.55, 0.09, 0.18];
  ([[x0, z0], [x1, z0], [x1, z1], [x0, z1]] as const).forEach(([x, z], i) => d.rod(FRAME, [x, 0, z], [x, W, z], 0.15, TIMBER, 0.03 + i * gap, 0.03 + i * gap + grow, 4, 1));
  ([[[x0, W, z0], [x1, W, z0]], [[x1, W, z1], [x0, W, z1]], [[x0, W, z0], [x0, W, z1]], [[x1, W, z1], [x1, W, z0]]] as [P3, P3][]).forEach(([a, b], i) => d.rod(FRAME, a, b, 0.13, BEAM, start + i * pace, start + i * pace + long));
  if (!roofed) return;
  // 서까래를 양 끝에 한 쌍씩 맞세운 다음 용마루를 얹는다.
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, wide = x1 - x0 >= z1 - z0;
  const feet: P3[] = wide ? [[x0, W, z0], [x0, W, z1], [x1, W, z1], [x1, W, z0]] : [[x0, W, z0], [x1, W, z0], [x1, W, z1], [x0, W, z1]];
  feet.forEach((a, i) => d.rod(FRAME, a, wide ? [a[0], R, mz] : [mx, R, a[2]], 0.1, TIMBER, 0.74 + (i >> 1) * 0.08, 0.84 + (i >> 1) * 0.08));
  d.rod(FRAME, wide ? [x0, R, mz] : [mx, R, z0], wide ? [x1, R, mz] : [mx, R, z1], 0.13, BEAM, 0.9, 1, 4, 2);
}
/** 앞뒤로 세우는 비계: 장대, 가로대, 발판, 가새. 넓고 높은 건물에는 장대와 가로대가 더 선다. 발판이 오르내릴 수 있는 높이를 돌려준다. */
function scaffold(d: Draft, s: Shape): number {
  const H = Math.max(1.3, s.wall * 1.05), xa = s.x0 - 0.12, xb = s.x1 + 0.12, mid = (xa + xb) / 2;
  const bays = Math.max(1, Math.round((xb - xa) / 3.8)), floors = clamp(Math.round(H / 2.7), 2, 4), low = H / floors, thick = H > 4 ? 0.12 : 0.1;
  [s.z1 + 0.42, s.z0 - 0.42].forEach((z, side) => {
    const q = side * 0.1;
    for (let i = 0; i <= bays; i++) { const x = xa + ((xb - xa) * i) / bays, t = q + (i % 2) * 0.06; d.rod(SCAFFOLD, [x, -0.3, z], [x, H + 0.32, z], thick, POLE, t, t + 0.45, 3, 1); }
    for (let f = 1; f <= floors; f++) { const t = 0.4 + q + ((f - 1) / floors) * 0.14; d.rod(SCAFFOLD, [xa - 0.18, low * f, z], [xb + 0.18, low * f, z], 0.07, POLE, t, t + 0.22, 3); }
    d.lump(SCAFFOLD, new THREE.BoxGeometry((xb - xa) * 0.94, 0.05, 0.38).translate(mid, low + 0.065, z), BOARD, [mid, low + 0.065, z], { t0: 0.6 + q, t1: 0.82 + q, slot: 1 });
    // 가새는 끝 칸 하나에만 건다.
    const span = (xb - xa) / bays;
    d.rod(SCAFFOLD, side ? [xb, 0.05, z] : [xa, 0.05, z], side ? [xb - span, low, z] : [xa + span, low, z], 0.05, POLE, 0.78, 1, 3);
  });
  return H - low;
}

/** 새로 짓는 현장의 소품. 부위의 차례가 곧 그리는 차례다: 말뚝과 줄, 흙바닥, 자재 더미, 뼈대, 비계. 모델이 제 뼈대를 세우면 framed를 끈다. */
function sitePlan(type: BuildingType, s: Shape, framed: boolean): Plan {
  const d = new Draft(), line = isBarrier(type), foot = SIZE[type], L = foot.w / 2, T = foot.d / 2 - 0.05;
  stakes(d, type);
  d.lump(PAD, slab(line ? [[L, T], [L, -T], [-L, -T], [-L, T]] : around(type, 0.22), line ? 0.08 : 0.1, 0.45), SOIL, [0, 0, 0]);
  const pile = heap(d, type, BUILDINGS[type].cost);
  if (framed) frame(d, s, line);
  const rise = s.tall ? scaffold(d, s) : 0;
  const geo = d.build();
  return { geo, src: geo.getAttribute('position').array, pieces: d.pieces, ends: d.ends(), ...pile, rise };
}
/** 올려 짓는 동안의 소품: 비계(낮은 건물은 말뚝과 줄)와 자재 더미 */
function raisePlan(type: BuildingType, s: Shape, level: number): Plan {
  const d = new Draft();
  if (!s.tall) stakes(d, type);
  const pile = heap(d, type, upgradeCost(type, level + 1)), rise = s.tall ? scaffold(d, s) : 0, geo = d.build();
  return { geo, src: geo.getAttribute('position').array, pieces: d.pieces, ends: d.ends(), ...pile, rise };
}
/** 다친 건물 둘레에 떨어진 조각(rubble 1~2)과, 버팀목 스킬이 걸린 동안 받쳐 둔 버팀목. 움직이지 않으므로 같은 건물끼리 나눠 쓴다. */
function wearGeo(type: BuildingType, s: Shape, rubble: number, braced: boolean): THREE.BufferGeometry {
  const d = new Draft(), line = isBarrier(type), foot = SIZE[type], hx = foot.w / 2, hz = foot.d / 2, tone = s.tone.clone().multiplyScalar(0.9);
  const each = line ? 3 : clamp(Math.round((foot.w + foot.d) / 5), 3, 7);
  for (let i = 0; i < rubble * each; i++) {
    // 둘레 바로 밖에 흩어 놓는다. 네모난 터는 벽을 따라, 둥근 터는 원을 따라.
    const a = i * 2.4 + 0.7, out = 0.25 + ((i * 7) % 5) * 0.1, sa = Math.sin(a), ca = Math.cos(a), far = foot.round ? hx + out : Math.min((hx + out) / Math.max(1e-3, Math.abs(sa)), (hz + out) / Math.max(1e-3, Math.abs(ca)));
    const x = line ? (((i * 5) % 7) / 6 - 0.5) * (foot.w - 1.2) : sa * far, z = line ? (i % 2 ? 1 : -1) * (hz - 0.15 + ((i * 3) % 4) * 0.1) : ca * far, k = (0.75 + ((i * 3) % 5) * 0.12) * (line ? 1 : clamp(0.8 + (foot.w + foot.d) / 40, 1, 1.5));
    d.lump(PILE, new THREE.BoxGeometry(0.4 * k, 0.3 * k, 0.32 * k).rotateZ(0.35 - (i % 3) * 0.3).rotateY(a).translate(x, 0.04, z), i % 3 ? tone : '#8f8a80', [x, 0, z]);
  }
  if (braced) {
    const mx = (s.x0 + s.x1) / 2, mz = (s.z0 + s.z1) / 2, hx = (s.x1 - s.x0) / 2, hz = (s.z1 - s.z0) / 2, h = Math.min(2.3, s.wall * 0.85);
    const lean = (head: P3, foot: P3) => d.rod(FRAME, foot, head, 0.15, STRUT, 0, 1, 4, 2).lump(FRAME, new THREE.BoxGeometry(0.42, 0.14, 0.3).rotateY(Math.atan2(head[0] - foot[0], head[2] - foot[2])).translate(foot[0], 0.02, foot[2]), BEAM, foot);
    if (line) for (const x of [-0.9, 0.9]) for (const q of [-1, 1]) lean([x, h, q * hz], [x, -0.1, q * (hz + 1.15)]);
    else for (const a of [0.95, 3.05, 5.15]) {
      const dx = Math.sin(a), dz = Math.cos(a), t = Math.min(hx / Math.max(1e-3, Math.abs(dx)), hz / Math.max(1e-3, Math.abs(dz))), out = t + Math.max(0.9, h * 0.6);
      lean([mx + dx * t, h, mz + dz * t], [mx + dx * out, -0.1, mz + dz * out]);
    }
  }
  return d.build();
}

/** 현장 하나가 갖는 소품. 조각이 자라고 줄어드는 것은 꼭짓점 자리만 고쳐 쓴다. */
interface Site {
  plan: Plan; geo: THREE.BufferGeometry; pos: THREE.BufferAttribute; last: Float64Array; ground: number;
  /** 짓는 차례가 있는 모델: 다 선 조각들, 지금 서는 조각, 그 조각을 그리는 몸 */
  done?: THREE.BufferGeometry; now?: THREE.BufferGeometry; rise?: THREE.Mesh;
}
/** 조각 하나를 놓는다. 막대는 축을 따라 lo~hi 구간만 남기고, 덩어리는 hi배로 줄인다. 바뀐 것이 있으면 true */
function pose(s: Site, i: number, lo: number, hi: number, lift: number): boolean {
  const last = s.last, o = i * 3;
  if (last[o] === lo && last[o + 1] === hi && last[o + 2] === lift) return false;
  last[o] = lo; last[o + 1] = hi; last[o + 2] = lift;
  const c = s.plan.pieces[i], src = s.plan.src, out = s.pos.array, end = c.to * 3;
  if (hi <= lo || hi <= 0) for (let v = c.from * 3; v < end; v += 3) { out[v] = c.ax; out[v + 1] = c.ay; out[v + 2] = c.az; }
  else if (c.len > 0) {
    const a = lo * c.len, b = hi * c.len;
    for (let v = c.from * 3; v < end; v += 3) {
      const x = src[v], y = src[v + 1], z = src[v + 2], t = (x - c.ax) * c.dx + (y - c.ay) * c.dy + (z - c.az) * c.dz, k = Math.min(b, Math.max(a, t)) - t;
      out[v] = x + c.dx * k; out[v + 1] = y + c.dy * k + lift; out[v + 2] = z + c.dz * k;
    }
  } else for (let v = c.from * 3; v < end; v += 3) { out[v] = c.ax + (src[v] - c.ax) * hi; out[v + 1] = c.ay + (src[v + 1] - c.ay) * hi + lift; out[v + 2] = c.az + (src[v + 2] - c.az) * hi; }
  return true;
}
/** 자재 더미의 한 덩이: 남은 자재(0~1)가 줄면 위에 쌓인 것부터 없어진다. */
const heaped = (amount: number, count: number, nth: number): number => { const s = clamp01(amount * count - nth); return s > 0 ? 0.4 + 0.6 * s : 0; };

// ---------- 화면에 놓인 건물 ----------

const NONE = 0, SITE = 1, RAISE = 2, WHOLE = 3, FACTION_IDS: string[] = Object.keys(FACTIONS);
interface Seen {
  root: THREE.Group; body: THREE.Mesh; glow: THREE.Mesh; props: THREE.Mesh; bar: THREE.Group; fill: THREE.Mesh; tint: THREE.MeshBasicMaterial;
  /** 어떤 건물을 어디에 그렸는지 */
  type: BuildingType; x: number; z: number; rot: number;
  /** 지금 입은 모델(진영, 시대, 등급)과 그 열쇠, 크기, 빛나는 부분이 있는지 */
  look: number; key: string; shape: Shape; lit: boolean;
  /** 연기와 불빛이 나는 자리(없으면 null)와, 바람에 움직이는 천이 있는지 */
  life: Spot[] | null; cloth: boolean;
  /** 온전한 몸의 도형과, 있으면 짓는 차례 */
  whole: THREE.BufferGeometry; order: Order | null;
  /** 짓는 중, 올려 짓는 중, 다 지음 */
  mode: number;
  /** 짓는 동안 몸을 높이로 자르는 재질 */
  cut: THREE.Material | null;
  site: Site | null;
  /** 다친 정도와 버팀목 */
  wear: number;
  /** 몸과 따로 그리는 부분(자라는 우주선, 도는 접시와 등대 불)과 그 열쇠, 꼭대기 높이, 초당 도는 각 */
  extra: THREE.Group | null; extraKey: string; extraTop: number; spin: number;
}
const BACK = new THREE.PlaneGeometry(3.12, 0.32), FILL = new THREE.PlaneGeometry(3, 0.2).translate(1.5, 0, 0);
const SPECK = new THREE.BufferGeometry();
for (const name of ['position', 'normal', 'color']) SPECK.setAttribute(name, new THREE.Float32BufferAttribute(9, 3));

export class Buildings {
  readonly group = new THREE.Group();
  private seen = new Map<number, Seen>();
  private live = new Set<number>();
  private plans = new Map<string, Plan>();
  private wears = new Map<string, THREE.BufferGeometry>();
  /** 빛나는 부분: 불꽃은 일렁이고 창과 등불은 해가 지면 켜진다. */
  private light = glowing();
  /** 천이 있는 건물의 몸과 그 그림자. 다 지은 건물에만 쓴다. */
  private sway: THREE.Material;
  private swayShade = swayingDepth();
  private life = new Life();
  private back = new THREE.MeshBasicMaterial({ color: '#1d2526', depthTest: false, transparent: true });
  /** 짓는 중인 건물의 재질. 정해 준 높이 위는 그리지 않고, 잘린 속이 뚫려 보이지 않게 안쪽 면도 그린다. 현장마다 하나씩 베껴 쓴다. */
  private cut: THREE.Material;
  private warm: THREE.Group | null;
  private frames = 0;
  /** 그릴 시대. 시대가 바뀔 때 새 모습이 화톳마루에서 물결처럼 퍼지도록 장면이 갈아 끼운다. */
  eraAt: (civ: Civ, at: Vec2) => Era = civ => civ.era;
  /** 다 지은 건물이 사라질 때 그 몸을 넘겨준다. 장면이 무너지는 모습을 잇는다. */
  onGone: ((body: THREE.Mesh, at: THREE.Vector3, state: GameState) => void) | null = null;

  /** 장면의 renderer.localClippingEnabled가 켜져 있어야 한다. */
  constructor(private solid: THREE.Material) {
    this.cut = solid.clone();
    this.cut.side = THREE.DoubleSide; this.cut.clipShadows = true; this.cut.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), 0)];
    this.sway = swaying(solid);
    // 첫 공사 때와 천이 있는 첫 건물이 설 때 화면이 멈칫하지 않도록, 이 재질들과 막대의 셰이더를 미리 만들어 둔다.
    // 그림자 쪽 셰이더는 빛의 수에 따라 달라지는데 첫 프레임에는 아직 빛을 세기 전이라, 둘째 프레임부터 그린다.
    this.warm = new THREE.Group();
    for (const material of [this.cut, this.back, this.sway]) {
      const speck = new THREE.Mesh(SPECK, material);
      speck.frustumCulled = false; speck.castShadow = material !== this.back;
      if (material === this.sway) speck.customDepthMaterial = this.swayShade;
      this.warm.add(speck);
    }
    this.warm.visible = false;
    this.group.add(this.warm, this.life.mesh);
  }

  update(state: GameState, camera: THREE.Camera): void {
    if (this.warm) { this.warm.visible = ++this.frames > 1; if (this.frames > 4) { this.group.remove(this.warm); this.warm = null; } }
    const live = this.live;
    live.clear(); this.life.begin();
    for (const b of state.buildings) {
      live.add(b.id);
      const civ = state.civs[b.civId], era = this.eraAt(civ, b.pos), look = FACTION_IDS.indexOf(civ.factionId) * 64 + era * 8 + b.level, old = this.seen.get(b.id);
      // 새 판을 시작하면 같은 번호가 다른 건물일 수 있다.
      if (old && (old.type !== b.type || old.x !== b.pos.x || old.z !== b.pos.z || old.rot !== b.rot)) this.drop(b.id, old);
      const v = this.seen.get(b.id) ?? this.add(b);
      if (v.look !== look) { // 시대가 오르거나 올려 지으면 건물도 새 모습이 된다. 새 판에서 진영이 바뀌어도 그렇다.
        const model = buildingModel(b.type, civ.factionId, era, b.level);
        v.look = look; v.key = `${b.type}|${civ.factionId}|${era}|${b.level}`;
        v.whole = model.solid; v.glow.geometry = steady(model.glow) ?? EMPTY; v.lit = !!model.glow;
        v.life = model.life?.length ? model.life : null; v.cloth = !!model.solid.getAttribute('sway');
        v.shape = shapeOf(v.key, b.type, model.solid); v.order = orderOf(v.key, model);
        v.bar.position.y = v.shape.top + 0.6; v.bar.scale.setScalar(clamp(Math.sqrt(Math.max(SIZE[b.type].w, SIZE[b.type].d) / 6), 1, 1.6)); // 큰 건물은 막대도 조금 크다
        this.clear(v);
      }
      const done = b.progress >= 1;
      v.glow.visible = done && v.lit;
      if (!done) this.showSite(v, b); else if (b.upgrade !== null) this.showRaise(v, b, b.upgrade); else this.showWhole(v, b, state.time);
      this.showExtra(v, b, civ, done, state.time);
      if (done && v.life) this.life.add(v.life, v.root.position.x, v.root.position.y, v.root.position.z, b.rot, b.id);
      v.bar.visible = !b.plan && (!done || b.hp < b.maxHp * 0.98); // 밑그림에는 막대를 띄우지 않는다
      if (v.bar.visible) {
        v.bar.quaternion.copy(camera.quaternion);
        const total = costEntries(BUILDINGS[b.type].cost).reduce((n, [, a]) => n + a, 0), got = costEntries(b.delivered).reduce((n, [, a]) => n + a, 0);
        v.fill.scale.x = Math.max(0.01, done ? b.hp / b.maxHp : (total ? got / total : 1) * 0.5 + b.progress * 0.5);
        v.tint.color.set(done ? FACTIONS[civ.factionId].color : '#ffc860');
      }
    }
    for (const [id, v] of this.seen) if (!live.has(id)) this.drop(id, v, state);
    this.life.end(camera);
  }
  /** gone을 주면 부서지거나 헌 건물이다. 다 지은 것만 몸을 넘겨 무너지게 한다. 짓던 것은 그대로 사라진다. */
  private drop(id: number, v: Seen, gone?: GameState): void {
    const whole = v.mode === WHOLE || v.mode === RAISE;
    this.clear(v);
    if (gone && whole) this.onGone?.(v.body, v.root.position, gone);
    v.tint.dispose(); this.group.remove(v.root); this.seen.delete(id);
  }
  /** 새 판을 열어 땅이 바뀌면 모두 치운다. 다음 장면에 새 땅 높이에 맞춰 다시 놓인다. */
  reset(): void { for (const [id, v] of [...this.seen]) this.drop(id, v); }

  private add(b: Building): Seen {
    const root = new THREE.Group(), body = new THREE.Mesh(EMPTY, this.solid), glow = new THREE.Mesh(EMPTY, this.light), props = new THREE.Mesh(EMPTY, this.solid);
    body.castShadow = body.receiveShadow = props.receiveShadow = true;
    const bar = new THREE.Group(), tint = new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }), back = new THREE.Mesh(BACK, this.back), fill = new THREE.Mesh(FILL, tint);
    fill.position.set(-1.5, 0, 0.01); back.renderOrder = 5; fill.renderOrder = 6;
    bar.add(back, fill);
    root.position.set(b.pos.x, heightAt(b.pos.x, b.pos.z), b.pos.z);
    body.rotation.y = glow.rotation.y = props.rotation.y = b.rot;
    root.add(body, glow, props, bar);
    this.group.add(root);
    const v: Seen = { root, body, glow, props, bar, fill, tint, type: b.type, x: b.pos.x, z: b.pos.z, rot: b.rot, look: -1, key: '', shape: null!, lit: false, life: null, cloth: false, whole: EMPTY, order: null, mode: NONE, cut: null, site: null, wear: 0, extra: null, extraKey: '', extraTop: 0, spin: 0 };
    this.seen.set(b.id, v);
    return v;
  }

  /** 몸과 따로 그리는 부분을 맞춘다: 발사대 위의 우주선은 부품이 늘 때마다 한 칸씩 자라고, 다 지은 등대의 불과 하늘 귀의 접시는 천천히 돈다. */
  private showExtra(v: Seen, b: Building, civ: Civ, done: boolean, time: number): void {
    const parts = b.type === 'launchpad' ? civ.rocket?.parts ?? 0 : 0, model = done ? extraModel(b.type, civ.factionId, parts) : null, key = model ? `${civ.factionId}|${parts}` : '';
    if (key !== v.extraKey) {
      if (v.extra) v.root.remove(v.extra);
      v.extra = null; v.extraKey = key; v.spin = model?.spin ?? 0;
      if (model) {
        const body = new THREE.Mesh(model.solid, this.solid);
        body.castShadow = body.receiveShadow = true;
        v.extra = new THREE.Group().add(body);
        if (model.glow) v.extra.add(new THREE.Mesh(steady(model.glow), this.light));
        v.extraTop = topOf(model.solid);
        v.root.add(v.extra);
      }
    }
    if (!v.extra) return;
    v.extra.rotation.y = b.rot + time * v.spin;
    v.bar.position.y = Math.max(v.bar.position.y, v.extraTop + 0.6);
  }

  /** 공사 소품과 자르는 재질을 치우고 온전한 모습으로 돌린다. */
  private clear(v: Seen): void {
    const s = v.site;
    if (s) { s.geo.dispose(); if (s.rise) v.root.remove(s.rise); if (s.done) freePart(s.done); if (s.now) freePart(s.now); }
    v.cut?.dispose();
    v.site = v.cut = null; v.mode = NONE; v.wear = 0;
    v.body.geometry = v.whole; v.body.material = this.solid; v.body.customDepthMaterial = undefined; v.body.visible = v.body.castShadow = true;
    v.props.geometry = EMPTY; v.props.visible = false;
  }
  private enter(v: Seen, mode: number): boolean {
    if (v.mode === mode) return false;
    this.clear(v); v.mode = mode;
    // 다 지은 건물의 천은 바람에 움직인다. 그림자도 함께 움직이게 한다.
    if (mode !== SITE && v.cloth) { v.body.material = this.sway; v.body.customDepthMaterial = this.swayShade; }
    return true;
  }
  private open(v: Seen, b: Building, key: string, make: () => Plan): Site {
    let plan = this.plans.get(key);
    if (!plan) this.plans.set(key, (plan = make()));
    const geo = plan.geo.clone(), pos = geo.getAttribute('position') as THREE.BufferAttribute, cos = Math.cos(b.rot), sin = Math.sin(b.rot);
    pos.setUsage(THREE.DynamicDrawUsage);
    // 자재 더미는 건물 밖에 놓이므로 그 자리의 땅 높이에 맞춘다.
    const ground = heightAt(b.pos.x + plan.heap[0] * cos + plan.heap[1] * sin, b.pos.z - plan.heap[0] * sin + plan.heap[1] * cos) - v.root.position.y;
    v.site = { plan, geo, pos, last: new Float64Array(plan.pieces.length * 3).fill(NaN), ground };
    v.props.geometry = geo; v.props.visible = v.props.castShadow = true;
    return v.site;
  }

  private showSite(v: Seen, b: Building): void {
    const o = v.order;
    if (this.enter(v, SITE)) {
      const fresh = this.open(v, b, v.key, () => sitePlan(b.type, v.shape, !o));
      v.cut = this.cut.clone();
      if (o) {
        fresh.done = partOf(v.whole); fresh.now = partOf(v.whole);
        fresh.rise = new THREE.Mesh(fresh.now, v.cut);
        fresh.rise.rotation.y = b.rot; fresh.rise.castShadow = fresh.rise.receiveShadow = true;
        v.root.add(fresh.rise); v.body.geometry = fresh.done;
      } else v.body.material = v.cut;
    }
    const s = v.site!, plan = s.plan, p = b.progress;
    let cut: number;
    if (o) { // 다 선 조각은 온전히 그리고, 지금 서는 조각은 바닥에서 꼭대기까지 차오른다.
      const n = builtAt(o, p), end = n ? o.ends[n - 1] : 0, rising = n < o.ends.length && RISEN > 0;
      s.done!.setDrawRange(0, end); v.body.visible = end > 0;
      s.rise!.visible = rising;
      cut = n ? o.top[n - 1] : 0;
      if (rising) {
        const y = o.lo[n] + (o.hi[n] - o.lo[n] + 0.03) * RISEN;
        s.now!.setDrawRange(end, o.ends[n] - end);
        v.cut!.clippingPlanes![0].constant = v.root.position.y + y;
        cut = Math.max(cut, y);
      }
    } else {
      cut = cutAt(v.shape, p);
      v.cut!.clippingPlanes![0].constant = v.root.position.y + cut;
      v.body.visible = cut > 0.02; v.body.castShadow = p >= FRAMED;
    }
    const laid = p / GROUND, framed = (p - GROUND) / (FRAMED - GROUND), up = (p - FRAMED) / (WALLED - FRAMED) / 0.35, off = ((p - WALLED) / (1 - WALLED) - 0.3) / 0.65;
    let moved = false;
    for (let i = 0; i < plan.pieces.length; i++) {
      const c = plan.pieces[i];
      let lo = 0, hi = 1, lift = 0;
      if (c.part === STAKE) hi = 1 - ramp(framed, 0, 0.15);
      else if (c.part === PAD) hi = 0.6 + 0.4 * ramp(laid, 0, 0.5);
      else if (c.part === PILE) { const [good, need] = plan.goods[c.slot]; hi = heaped(((b.delivered[good] ?? 0) / need - p) / SPARE, plan.counts[c.slot], c.nth); lift = s.ground; }
      else if (c.part === FRAME) {
        hi = ramp(framed, c.t0, c.t1);
        // 벽이 차오르면 그 아래의 뼈대는 벽 속에 묻힌다.
        if (c.dy > 0.15) lo = (cut - c.ay) / (c.dy * c.len); else if (cut > c.ay) hi = 0;
      } else {
        hi = ramp(up, c.t0, c.t1) * (1 - ramp(off, 1 - c.t1, 1 - c.t0));
        if (c.slot) lift = Math.min(plan.rise, Math.max(0, cut - c.ay - 0.2)); // 발판은 쌓는 높이를 따라 오른다.
      }
      if (pose(s, i, lo, hi, lift)) moved = true;
    }
    if (moved) s.pos.needsUpdate = true;
    // 밑그림은 말뚝과 줄만 보인다. 첫 자재가 닿으면 흙바닥과 자재 더미가 놓인다.
    const from = framed < 0.15 ? 0 : plan.ends[STAKE], to = plan.ends[b.plan ? STAKE : p < GROUND ? PILE : p < FRAMED ? FRAME : SCAFFOLD];
    s.geo.setDrawRange(from, to - from);
  }

  /** 올려 짓는 동안 건물은 그대로 두고 비계와 자재를 두른다. */
  private showRaise(v: Seen, b: Building, done: number): void {
    const s = this.enter(v, RAISE) ? this.open(v, b, `${v.key}|raise`, () => raisePlan(b.type, v.shape, b.level)) : v.site!, plan = s.plan;
    let moved = false;
    for (let i = 0; i < plan.pieces.length; i++) {
      const c = plan.pieces[i];
      let hi = 1, lift = 0;
      if (c.part === PILE) { hi = heaped(1 - done, plan.counts[c.slot], c.nth); lift = s.ground; }
      else if (c.part === STAKE) hi = ramp(done, 0, 0.05) * (1 - ramp(done, 0.95, 1));
      else { hi = ramp(done / 0.14, c.t0, c.t1) * (1 - ramp((done - 0.9) / 0.1, 1 - c.t1, 1 - c.t0)); if (c.slot) lift = plan.rise * ramp(done, 0.12, 0.88); }
      if (pose(s, i, 0, hi, lift)) moved = true;
    }
    if (moved) s.pos.needsUpdate = true;
  }

  private showWhole(v: Seen, b: Building, time: number): void {
    this.enter(v, WHOLE);
    const left = b.hp / b.maxHp, wear = (left < 0.4 ? 2 : left < 0.7 ? 1 : 0) + (time < b.braceUntil ? 4 : 0);
    if (wear === v.wear) return;
    v.wear = wear; v.props.visible = wear > 0; v.props.castShadow = false;
    if (!wear) { v.props.geometry = EMPTY; return; }
    const key = `${v.key}|wear${wear}`;
    let geo = this.wears.get(key);
    if (!geo) this.wears.set(key, (geo = wearGeo(b.type, v.shape, wear & 3, wear >= 4)));
    v.props.geometry = geo;
  }
}
