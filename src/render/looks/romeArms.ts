import * as THREE from 'three';
import { METAL, shaded, SkinKit, type Paint } from '../rig';
import { ball, ease, facet, sweep, TAU, type P3 } from '../sculpt';
import { BOW, CORD, FLINT, GRADE, Maker, plate, rod, WOOD, wrap, type ToolKind, type ToolModel } from '../toolKit';
import { grid, IRON_LIGHT as IRON, stamp, tape, tiles } from './romeKit';

// 로마의 방패와 무기. 유물 하나를 베끼지 않고, 확인한 모양의 규칙만 써서 새로 그린다.
// 무기는 손아귀가 원점이고 자루는 z+로 뻗으며 날은 y- 쪽을 본다.
// 날 끝의 자리와 두 손으로 쥐는 자리는 공통 무기와 같게 두어, 휘두르는 동작과 맞는 거리가 달라지지 않는다.

type P2 = [number, number];
/** 방패 판 위의 한 점. s는 가운데에서 판을 따라 가로로 잰 길이, lift는 바깥(x+)으로 띄운 높이다. */
type Board = (s: number, y: number, lift?: number) => THREE.Vector3;

const UP = new THREE.Vector3(0, 1, 0);
const LEATHER = '#6f4a33', BONE = '#e6dcc3', BRONZE = '#c98a48', BRASS = '#cfa64e', GILT = '#e6b450', CREAM = '#d8cdb3', MADDER = '#8f2f2a';
const WILLOW = ['#c4a56e', '#a78750'], PLANKS = ['#8a6243', '#80593a', '#94694a'], REDS = ['#a5524c', '#9c4d47', '#ab5750', '#a04f49'];

// ---------- 방패 ----------

/**
 * 세로 축을 따라 휜 판. half는 앞에서 본 너비의 절반, depth는 가운데가 가장자리보다 나온 깊이, out은 판 전체를 바깥으로 낸 거리다.
 * 키가 큰 방패는 등에 메면 겉옷 자락과 겹친다. 자락 바깥에 오도록 out을 주고, lean만큼 아래쪽을 더 내어 퍼지는 자락을 따라가게 한다.
 * 위쪽은 그만큼 몸 쪽으로 오므로 투구의 목 가리개에 닿지 않을 만큼만 기울인다.
 * [판 위의 점을 주는 함수, 판을 따라 잰 너비의 절반]을 돌려준다.
 */
function bent(half: number, depth: number, out: number, lean = 0): [Board, number] {
  const R = (half * half + depth * depth) / (2 * depth);
  return [(s, y, lift = 0) => new THREE.Vector3(out - R + (R + lift) * Math.cos(s / R) - lean * y, y, (R + lift) * Math.sin(s / R)), R * Math.asin(half / R)];
}

/** 타원 판을 세로 줄로 나눈다. 줄마다 [가로 자리, 그 줄의 반 높이]이고, 가장자리로 갈수록 촘촘해서 윤곽이 고르게 둥글다. */
const oval = (half: number, tall: number, n: number): P2[] => Array.from({ length: n + 1 }, (_, i): P2 => { const a = (i / n - 0.5) * Math.PI; return [half * Math.sin(a), i % n ? tall * Math.cos(a) : 0]; });

/** 세로 줄 위에 놓은 꼭짓점들. 앞면은 위에서 아래로, 뒷면은 아래에서 위로 놓아서 면이 저마다 바깥과 안을 본다. */
const lattice = (at: Board, cols: P2[], rows: number, lift: number, front: boolean): THREE.Vector3[][] =>
  Array.from({ length: rows + 1 }, (_, j) => cols.map(([s, h]) => at(s, h * (front ? 1 - (2 * j) / rows : (2 * j) / rows - 1), lift)));

/** 판의 윤곽. 아래쪽 가장자리를 따라갔다가 위쪽으로 돌아온다. */
const outline = (cols: P2[]): P2[] => [...cols.map(([s, h]): P2 => [s, -h]), ...[...cols].reverse()].filter((p, i, all) => { const q = all[(i + 1) % all.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6; });

/** 윤곽의 i번째 점과, 그 자리에서 판 바깥을 보는 방향 */
function rim(line: P2[], i: number): [s: number, y: number, ns: number, ny: number] {
  const n = line.length, [s, y] = line[i % n], [s0, y0] = line[(i - 1 + n) % n], [s1, y1] = line[(i + 1) % n], l = Math.hypot(s1 - s0, y1 - y0);
  return [s, y, (y1 - y0) / l, -(s1 - s0) / l];
}

/**
 * 가장자리를 감싼 테. 뒷면 안쪽, 모서리, 앞면 안쪽을 잇는 세 면이다.
 * thick는 판의 두께, w는 안으로 덮는 너비, e는 밖으로 나온 두께, t는 판에서 뜬 높이. from~to를 주면 윤곽의 그 사이만 만든다.
 */
function hoop(at: Board, line: P2[], thick: number, w: number, e: number, t: number, from = 0, to = line.length): THREE.BufferGeometry {
  const rows: THREE.Vector3[][] = [];
  for (let i = from; i <= to; i++) {
    const [s, y, ns, ny] = rim(line, i);
    rows.push([at(s - ns * w, y - ny * w, -thick - t), at(s + ns * e, y + ny * e, -thick - t), at(s + ns * e, y + ny * e, t), at(s - ns * w, y - ny * w, t)]);
  }
  return grid(rows);
}

/** 네 점으로 된 네모들을 한 도형으로 묶는다. */
function quads(list: THREE.Vector3[][]): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  list.forEach((q, i) => { for (const p of q) pos.push(p.x, p.y, p.z); idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 판 위에 세로로 도드라진 살. 높이(ys)마다 [너비의 반, 솟은 높이]를 바꿔 가며 가운데가 솟은 띠를 만든다. */
function spine(at: Board, ys: number[], size: (y: number) => P2): THREE.BufferGeometry {
  return grid(ys.map(y => { const [w, h] = size(y); return [at(w, y, 0), at(w * 0.55, y, h * 0.8), at(0, y, h), at(-w * 0.55, y, h * 0.8), at(-w, y, 0)]; }));
}

/** 아래팔은 판 안쪽에서 z를 따라 지나가되 손 쪽(z+)이 조금 높다(막는 자세에서 방패가 바로 서게 하는 기울기). 팔에 닿는 것들은 이 기울기를 따른다. */
const ARM = 0.364;
/** 판을 바깥으로 낸 방패에서 팔이 기대는 손잡이 막대의 자리(x). 아래팔의 바깥쪽 살에 닿는다. */
const RAIL = -0.016;
/** 팔이 지나가는 길 위의 점 */
const along = (z: number, x = RAIL): P3 => [x, z * ARM, z];
/** 곧은 나무 막대 */
const bar = (a: P3, b: P3, r = 0.011): THREE.BufferGeometry => sweep([a, b], () => r, 6, 1);

/** 팔을 끼우는 가죽끈 둘. x는 끈이 붙는 자리(판의 안쪽 면이나 손잡이 막대)다. */
function straps(k: SkinKit, x: number): void {
  for (const z of [-0.07, 0.07]) k.add(tape(Array.from({ length: 7 }, (_, i) => { const a = (i / 6) * Math.PI; return new THREE.Vector3(x - Math.sin(a) * (x + 0.13), z * ARM + Math.cos(a) * 0.058, z); }), new THREE.Vector3(0, 0, 0.017)), LEATHER, 'root');
}

/** 1단계: 버들가지로 엮은 타원 방패. 앞에 날가죽을 씌우고 가장자리를 가죽끈으로 꿰맸다. 높이 0.8, 너비 0.55 */
function wicker(k: SkinKit): void {
  const L = 0.27, b = 0.395, T = 0.018, cols = oval(L, b, 10), line = outline(cols);
  // 가운데가 조금 솟은 얕은 접시 모양
  const at: Board = (s, y, lift = 0) => new THREE.Vector3(0.026 * Math.max(0, 1 - (s / L) ** 2 - (y / b) ** 2) + lift, y, s);
  // 등줄기를 따라 털빛이 짙은 가죽. 가장자리로 갈수록 조금 어둡다
  const light = new THREE.Color('#bd9a6e'), deep = new THREE.Color('#7d5c3e');
  const hide: Paint = (p, _n, out) => out.copy(light).lerp(deep, 0.9 * ease(Math.abs(p.z), 0.09, 0) + 0.2 * (0.5 + 0.5 * Math.sin(p.y * 41 + p.z * 67))).multiplyScalar(1 - 0.1 * ease(Math.hypot(p.z / L, p.y / b), 0.6, 1));
  k.add(grid(lattice(at, cols, 4, 0, true)), hide, 'root');
  k.add(tiles(lattice(at, cols, 8, -T, false), (i, j) => WILLOW[(i + j) % 2]), null, 'root'); // 안쪽은 엮은 버들가지가 그대로 보인다
  k.add(hoop(at, line, T, 0.028, 0.005, 0.004), LEATHER, 'root');
  // 가죽을 당겨 테에 꿴 끈
  k.add(quads(line.map((_, i) => {
    const [s, y, ns, ny] = rim(line, i), ts = -ny * 0.006, ty = ns * 0.006;
    return [at(s - ns * 0.006 - ts, y - ny * 0.006 - ty, 0.0065), at(s - ns * 0.006 + ts, y - ny * 0.006 + ty, 0.0065), at(s - ns * 0.05 + ts, y - ny * 0.05 + ty, 0.003), at(s - ns * 0.05 - ts, y - ny * 0.05 - ty, 0.003)];
  })), CORD, 'root');
  // 가운데의 길쭉한 나무 혹과, 안쪽에서 위아래를 잇는 뼈대 막대
  k.add(new THREE.SphereGeometry(0.05, 8, 3, 0, TAU, 0, Math.PI / 2).rotateZ(-Math.PI / 2).scale(0.5, 1.3, 1).translate(0.024, 0, 0), WOOD[2], 'root');
  k.add(new THREE.CylinderGeometry(0.01, 0.0115, b * 1.92, 6).translate(-T - 0.002, 0, 0), WOOD[1], 'root');
  straps(k, 0.024 - T);
}

/** 2단계: 긴 타원 방패. 세로 등뼈가 위에서 아래까지 지나가고 가운데가 보리알처럼 불룩하다. 위아래 끝에는 청동 띠를 댔다. 높이 1.15, 너비 0.70 */
function longOval(k: SkinKit): void {
  const T = 0.014, b = 0.57, [at, L] = bent(0.345, 0.055, 0.06, 0.05), cols = oval(L, b, 10), line = outline(cols);
  // 붉게 물들인 가죽. 아래로 갈수록 조금 어둡다
  k.add(grid(lattice(at, cols, 4, 0, true)), shaded('#9a5347', v => 0.3 * ease(v.y, 0.15, -0.55) + 0.25 * (0.5 + 0.5 * Math.sin(v.y * 23 + v.z * 31)), '#6c3b32'), 'root');
  k.add(tiles(lattice(at, cols, 1, -T, false), i => PLANKS[i % 3]), null, 'root'); // 안쪽은 나무 널
  k.add(hoop(at, line, T, 0.02, 0.005, 0.004), LEATHER, 'root');
  for (const from of [2, 12]) k.add(hoop(at, line, T, 0.034, 0.008, 0.007, from, from + 6), BRONZE, 'root', METAL); // 위아래 끝을 감싼 청동 띠
  // 테 안쪽을 따라 그은 밝은 줄
  k.add(grid(Array.from({ length: line.length + 1 }, (_, i) => { const [s, y, ns, ny] = rim(line, i); return [at(s - ns * 0.046, y - ny * 0.046, 0.003), at(s - ns * 0.062, y - ny * 0.062, 0.003)]; })), CREAM, 'root');
  // 세로 등뼈. 가운데는 보리알처럼 길쭉하게 불룩하고 두 끝이 뾰족하다
  const swell = (y: number) => Math.max(0, 1 - (y / 0.17) ** 2);
  k.add(spine(at, [-0.548, -0.4, -0.25, -0.17, -0.12, -0.06, 0, 0.06, 0.12, 0.17, 0.25, 0.4, 0.548], y => [0.017 + 0.041 * swell(y), 0.013 + 0.038 * swell(y)]), shaded('#a87c52', (_v, n) => ease(n.x, 0.9, 0.3) * 0.5, '#7a5536'), 'root');
  // 혹을 가로질러 판에 못 박은 청동 띠
  const over: P2[] = [[-0.115, 0.004], [-0.066, 0.004], [-0.034, 0.047], [0, 0.057], [0.034, 0.047], [0.066, 0.004], [0.115, 0.004]];
  k.add(grid(over.map(([s, lift]) => [at(s, -0.036, lift), at(s, 0.036, lift)])), BRONZE, 'root', METAL);
  for (const s of [-0.095, 0.095]) for (const y of [-0.02, 0.02]) { const p = at(s, y, 0.006); k.add(new THREE.OctahedronGeometry(0.009, 0).translate(p.x, p.y, p.z), '#e0b06a', 'root', METAL); }
  // 안쪽: 받침목 둘에 얹은 손잡이 막대. 아래팔이 여기에 기대고 끈도 여기에 맨다
  k.add(bar(along(-0.2), along(0.29)), WOOD[2], 'root');
  for (const s of [-0.18, 0.27]) { const p = at(s, s * ARM, -T); k.add(bar([RAIL, p.y, p.z], [p.x + 0.004, p.y, p.z]), WOOD[1], 'root'); }
  straps(k, RAIL + 0.004);
}

/** 3단계: 큰 방패. 세로 축을 따라 깊이 휜 네모 판에 놋쇠 테를 두르고 가운데에 둥근 쇠 혹을 박았다. 붉은 바탕에 금빛 문양. 높이 1.02, 너비 0.78, 깊이 0.18 */
function great(k: SkinKit): void {
  const T = 0.014, b = 0.504, n = 12, [at, L] = bent(0.384, 0.18, 0.075, 0.065);
  // 모서리는 조금 깎는다
  const cols = Array.from({ length: n + 1 }, (_, i): P2 => [L * ((2 * i) / n - 1), i % n ? b : b - 0.045]), line = outline(cols);
  k.add(tiles(lattice(at, cols, 1, 0, true), i => REDS[i % 4]), null, 'root'); // 좁은 널을 이어 붙이고 붉게 칠했다
  k.add(tiles(lattice(at, cols, 1, -T, false), i => PLANKS[i % 3]), null, 'root');
  k.add(hoop(at, line, T, 0.024, 0.006, 0.005), BRASS, 'root', METAL);
  // 금빛 문양: 혹을 감싼 아치와, 아래에서 혹으로 들어가는 길
  const mark = (x: number, y: number, lift = 0.004) => at(-x * 0.35, y * 0.35 - 0.02, lift);
  k.add(stamp('moru', mark, 0.2, (x, y) => mark(x, y, 1).sub(mark(x, y, 0))), GILT, 'root', METAL);
  // 공통 문양의 아치는 곧은 토막을 이어 붙인 것이라 이만큼 크게 찍으면 이음매가 톱니처럼 보인다. 고른 띠를 덧대어 덮는다
  k.add(grid([0.795, 0.515].map(r => Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * Math.PI; return mark(r * Math.cos(a), 0.08 + r * Math.sin(a), 0.0048); }))), GILT, 'root', METAL);
  // 둥근 쇠 혹과 못 넷으로 박은 받침
  k.add(new THREE.SphereGeometry(0.078, 12, 3, 0, TAU, 0, Math.PI / 2).rotateZ(-Math.PI / 2).scale(0.78, 1, 1).translate(at(0, 0).x - 0.006, 0, 0), IRON, 'root', METAL);
  k.add(grid([0.07, 0.118].map(r => Array.from({ length: 13 }, (_, i) => { const a = (i / 12) * TAU; return at(r * Math.cos(a), r * Math.sin(a), 0.007); }))), '#8d979e', 'root', METAL);
  for (let i = 0; i < 4; i++) { const a = (i + 0.5) * (TAU / 4), p = at(0.096 * Math.cos(a), 0.096 * Math.sin(a), 0.009); k.add(new THREE.OctahedronGeometry(0.008, 0).translate(p.x, p.y, p.z), IRON, 'root', METAL); }
  // 안쪽에 가로로 덧댄 나무 살 둘
  for (const y of [-0.3, 0.3]) k.add(grid(Array.from({ length: 13 }, (_, i) => { const s = (L - 0.03) * (i / 6 - 1); return [at(s, y - 0.02, -T - 0.006), at(s, y + 0.02, -T - 0.006)]; })), WOOD[2], 'root');
  // 휜 판의 안쪽을 곧게 가로지른 손잡이 막대. 두 끝이 판에 박혀 있고, 아래팔이 여기에 기댄다
  const end = (q: number): P3 => { // 막대가 판의 안쪽 면과 만나는 자리
    let lo = 0, hi = L;
    for (let i = 0; i < 14; i++) { const s = (lo + hi) / 2, z = at(q * s, 0, -T).z; if (at(q * s, z * ARM, -T).x > RAIL) lo = s; else hi = s; }
    return along(at(q * lo, 0, -T).z);
  };
  k.add(bar(end(-1), end(1)), WOOD[2], 'root');
  straps(k, RAIL + 0.004);
}

/**
 * 방패: 1 가죽을 씌운 타원 버들 방패, 2 세로 등뼈와 보리알 모양 혹이 있는 긴 타원 방패, 3 붉은 바탕에 금빛 문양을 그린 휜 네모 방패.
 * 가운데가 원점이고 x+가 바깥을 본다. 높이는 y, 너비는 z다.
 */
export function shield(tier: number): THREE.BufferGeometry | null {
  if (tier < 1) return null;
  const k = new SkinKit();
  if (tier === 1) wicker(k); else if (tier === 2) longOval(k); else great(k);
  return k.build();
}

// ---------- 무기 ----------

/** 길을 따라가는 좁은 띠의 윤곽. 길의 왼쪽으로 a, 오른쪽으로 b만큼 벌린다. 날 끝의 밝은 줄에 쓴다. */
function strip(path: P2[], a: number, b: number): P2[] {
  const n = path.length, side = path.map((_, i): P2 => { const p = path[Math.max(0, i - 1)], q = path[Math.min(n - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l]; });
  return [...path.map(([z, y], i): P2 => [z + side[i][0] * a, y + side[i][1] * a]), ...path.map(([z, y], i): P2 => [z - side[i][0] * b, y - side[i][1] * b]).reverse()];
}

/** 축을 따라 돌려 깎은 모양. 점은 [반지름, 축 위의 자리]이고 자리가 커지는 차례로 준다. 축은 자루(z)이고, axis가 'y'면 y다. */
function turned(pts: P2[], seg = 8, axis: 'y' | 'z' = 'z'): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg);
  g.deleteAttribute('uv');
  return axis === 'z' ? g.rotateX(Math.PI / 2) : g;
}

/**
 * 무기: 돌조각을 박은 나무 검과 잎 모양 청동검과 군단검, 넓은 잎 모양 촉에 물미를 단 창, 도끼날과 곡괭이 부리가 함께 달린 군단 연장,
 * 띠 둘을 두른 통나무 메, 단순한 활과 끝에 뼈를 댄 겹활. 나머지는 공통 모양을 쓴다.
 */
export function tool(kind: ToolKind, tier: number, grade: number): ToolModel | null {
  if (tier < 1) return null;
  const m = new Maker(tier, grade);
  let support: number | null = null;
  if (kind === 'blade') {
    m.shaft(-0.075, 0.08, 0.014, 0.1);
    if (tier === 1) { // 나무를 깎은 곧은 검. 두 날에 홈을 파고 돌조각을 줄지어 박았다
      m.soft(turned([[0, -0.118], [0.017, -0.111], [0.022, -0.096], [0.016, -0.08], [0.013, -0.072]], 7), WOOD[2]);
      m.soft(plate([[0.075, -0.024], [0.46, -0.027], [0.53, -0.018], [0.58, 0], [0.53, 0.018], [0.46, 0.027], [0.075, 0.024]], 0.024, 0.008), WOOD[1]);
      for (let i = 0; i < 5; i++) for (const q of [-1, 1]) {
        const size = [1, 1.1, 0.92, 1.06, 0.95][i] * (q > 0 ? 1 : 0.96);
        m.soft(facet(new THREE.OctahedronGeometry(1, 0).scale(0.0065, 0.015 * size, 0.036 * size).translate(0, q * 0.03, 0.15 + i * 0.075 + (q > 0 ? 0 : 0.012))), [FLINT, '#454a51', '#6a7079'][(i + (q > 0 ? 0 : 1)) % 3]);
      }
      m.soft(rod(0.058, 0.09, 0.0235, 0.0235, 6).scale(0.8, 1.25, 1), CORD); // 손잡이와 날 사이를 감은 끈
    } else if (tier === 2) { // 잎처럼 가운데가 넓은 청동검. 날 뿌리를 반달 모양 어깨가 물고, 손잡이 끝은 납작한 버섯 모양이다
      m.hard(turned([[0, -0.101], [0.02, -0.097], [0.03, -0.088], [0.027, -0.079], [0.012, -0.07]], 8), m.metal);
      m.hard(plate([[0.085, -0.021], [0.2, -0.019], [0.33, -0.031], [0.44, -0.044], [0.53, -0.036], [0.6, -0.016], [0.635, 0], [0.6, 0.016], [0.53, 0.036], [0.44, 0.044], [0.33, 0.031], [0.2, 0.019], [0.085, 0.021]], 0.016, 0.012), m.metal);
      m.hard(rod(0.1, 0.57, 0.007, 0.0035, 4), m.edge);
      m.hard(plate([[0.062, -0.028], [0.08, -0.04], [0.098, -0.036], [0.09, -0.014], [0.088, 0], [0.09, 0.014], [0.098, 0.036], [0.08, 0.04], [0.062, 0.028]], 0.03, 0.006), '#a36c35');
      for (const q of [-1, 1]) for (const x of [-0.0155, 0.0155]) m.hard(new THREE.OctahedronGeometry(0.0075, 0).translate(x, q * 0.026, 0.08), GILT); // 못 둘
    } else { // 군단검: 날이 나란하다가 끝에서 길게 뾰족해진다. 손 막이는 나무토막에 놋쇠판을 댔고, 손잡이 끝은 나무를 둥글게 깎았다
      m.soft(ball(0.028, 0, 0, -0.112, 1, 1, 0.92, 8), WOOD[1]).hard(rod(-0.146, -0.134, 0.005, 0.009, 6), BRASS);
      m.soft(plate([[0.056, -0.026], [0.066, -0.044], [0.088, -0.05], [0.088, 0.05], [0.066, 0.044], [0.056, 0.026]], 0.04, 0.008), WOOD[1]);
      m.hard(facet(new THREE.BoxGeometry(0.034, 0.104, 0.007).translate(0, 0, 0.0915)), BRASS);
      m.hard(plate([[0.094, -0.027], [0.5, -0.0265], [0.6, -0.017], [0.685, 0], [0.6, 0.017], [0.5, 0.0265], [0.094, 0.027]], 0.016, 0.014), m.metal).hard(rod(0.1, 0.63, 0.007, 0.003, 4), m.edge);
    }
  } else if (kind === 'spear') { // 넓은 잎 모양 촉. 자루 아래 끝에는 땅에 꽂는 뾰족한 물미를 달았다
    const tip = [1.35, 1.42, 1.5][tier - 1], l = tier === 1 ? 0.2 : 0.28, z0 = tip - l, w = tier === 1 ? 0.036 : 0.046;
    const leaf: P2[] = [[z0, -0.012], [z0 + l * 0.2, -w * 0.9], [z0 + l * 0.38, -w], [z0 + l * 0.7, -w * 0.56], [tip, 0], [z0 + l * 0.7, w * 0.56], [z0 + l * 0.38, w], [z0 + l * 0.2, w * 0.9], [z0, 0.012]];
    m.shaft(-0.72, z0 + 0.03, 0.014, 0.9);
    if (tier === 1) { // 돌촉을 끈으로 묶고, 아래 끝은 뾰족하게 깎아 불에 그슬렸다
      m.soft(plate(leaf, 0.022, 0.01), FLINT).soft(rod(-0.79, -0.715, 0.003, 0.0145, 6), '#4a3424');
      for (const z of [z0 - 0.016, z0 + 0.014]) m.soft(rod(z - 0.012, z + 0.012, 0.0195, 0.0195, 6), CORD);
    } else {
      m.hard(plate(leaf, 0.018, 0.012), m.metal).hard(rod(z0 + 0.02, tip - l * 0.2, 0.007, 0.003, 4), m.edge);
      m.hard(rod(z0 - 0.1, z0 + 0.03, 0.019, 0.014, 6), tier === 2 ? '#a36c35' : '#7d8790'); // 자루를 끼우는 통
      m.hard(rod(-0.815, -0.72 - (tier === 3 ? 0.012 : 0), 0.003, 0.0175, 6), m.metal); // 물미
    }
    m.soft(rod(z0 - 0.145, z0 - 0.112, 0.0185, 0.0185, 6), MADDER); // 통 아래에 감은 붉은 털실
    support = 0.46;
  } else if (kind === 'cleaver') { // 군단 연장: 한쪽은 도끼날, 반대쪽은 곡괭이처럼 휜 부리다
    m.shaft(-0.34, 0.78, 0.017, 0.4);
    if (tier === 1) { // 돌도끼날과 사슴뿔 부리를 자루 끝에 함께 묶었다
      m.soft(plate([[0.615, 0], [0.735, 0], [0.77, -0.1], [0.785, -0.19], [0.71, -0.245], [0.61, -0.21], [0.59, -0.1]], 0.036, 0.014), FLINT);
      m.soft(plate(strip([[0.61, -0.21], [0.71, -0.245], [0.785, -0.19]], 0.018, 0.002), 0.014, 0.004), '#7b828a'); // 떼어 내 세운 날
      m.soft(sweep([[0, 0, 0.675], [0, 0.09, 0.69], [0, 0.17, 0.675], [0, 0.225, 0.64]], t => 0.021 - t * 0.015, 6, 8), BONE);
      for (const z of [0.628, 0.722]) m.soft(rod(z - 0.016, z + 0.016, 0.0245, 0.0245, 6), CORD);
    } else {
      const toe = tier === 2 ? 0.82 : 0.84, low = tier === 2 ? -0.275 : -0.3;
      const edge: P2[] = [[0.56, low + 0.05], [0.622, low + 0.014], [0.69, low], [0.758, low + 0.014], [toe, low + 0.05]];
      m.hard(plate([[0.745, 0.03], [0.73, 0.12], [0.7, 0.2], [0.668, 0.24], [0.664, 0.2], [0.664, 0.12], [0.64, 0.03], [0.64, -0.03], [0.62, -0.12], ...edge, [toe - 0.05, -0.12], [0.745, -0.03]], 0.03, 0.009), m.metal);
      m.hard(plate(strip(edge, 0.016, 0.002), 0.012, 0.003), m.edge);
      m.hard(rod(0.63, 0.756, 0.0265, 0.0265, 6), tier === 2 ? '#a36c35' : '#7d8790'); // 자루를 끼우는 통
    }
    support = -0.26;
  } else if (kind === 'maul') { // 통나무를 잘라 만든 머리에 띠 둘을 둘렀다. 자루는 머리를 뚫고 나온다
    const r = [0.092, 0.096, 0.1][tier - 1], z = 0.745, half = 0.16;
    m.shaft(-0.4, z + r + 0.02, 0.019, 0.4);
    m.k.add(facet(turned([[r - 0.013, -half], [r, -half + 0.014], [r + 0.003, 0], [r, half - 0.014], [r - 0.013, half]], 8, 'y')).translate(0, 0, z), shaded(WOOD[2], (p, n) => 0.3 + 0.3 * Math.sin(Math.atan2(n.x, n.z) * 3 + p.y * 9), '#4f3323'), 'root');
    for (const q of [-1, 1]) {
      // 잘린 면의 나뭇결
      m.soft(new THREE.CircleGeometry(r - 0.013, 8).rotateX((-q * Math.PI) / 2).translate(0, q * half, z), '#c9a878');
      m.soft(new THREE.CircleGeometry(r * 0.45, 8).rotateX((-q * Math.PI) / 2).translate(0, q * (half + 0.001), z), '#a98658');
      const y = q > 0 ? 0.062 : -0.104;
      m.hard(turned([[r + 0.004, y], [r + 0.0075, y + 0.008], [r + 0.0075, y + 0.034], [r + 0.004, y + 0.042]], 8, 'y').translate(0, 0, z), tier === 1 ? '#d9c9a3' : m.metal); // 띠: 날가죽, 청동, 쇠
    }
    if (tier === 3) m.hard(rod(z + r + 0.012, z + r + 0.032, 0.025, 0.021, 6), m.metal); // 자루 끝을 조인 쇠 마개
    support = -0.3;
  } else if (kind === 'bow') {
    // 활은 왼손에 쥔다. 팔을 뻗으면 y-가 과녁 쪽이고 시위는 y+ 쪽의 두 끝(BOW)에 걸린다.
    const ring = (q: number, z: number, y: number, r: number, color: string) => m.soft(rod(q * (z - 0.013), q * (z + 0.013), r, r, 6).scale(1, 0.75, 1).translate(0, y, 0), color);
    if (tier < 3) { // 나무 한 토막을 깎은 단순한 활. 줌통에서 두 끝까지 고르게 휜다
      const at = (z: number) => BOW.tipY * (z / BOW.tipZ) ** 2;
      for (const q of [-1, 1]) {
        m.soft(sweep([0.04, 0.2, 0.36, 0.5, BOW.tipZ + 0.012].map((z): P3 => [0, at(z), q * z]), t => [0.0165 - t * 0.008, 0.0115 - t * 0.005], 6, 10, UP), tier === 1 ? WOOD[1] : '#a8743f');
        ring(q, BOW.tipZ - 0.026, at(BOW.tipZ - 0.026), 0.0105, CORD); // 시위를 거는 자리에 감은 끈
        if (tier === 2) ring(q, 0.086, at(0.086), 0.019, CREAM);
      }
      m.soft(rod(-0.06, 0.06, 0.0175, 0.0175, 7), tier === 1 ? '#5e3b29' : MADDER);
    } else { // 겹활: 몸은 시위 쪽으로 깊이 휘었다가, 두 끝에 댄 곧은 뼈가 과녁 쪽으로 되꺾인다. 과녁 쪽 면은 힘줄, 시위 쪽 면은 뿔이다
      const body = shaded('#5a3828', (_p, n) => ease(n.y, 0.35, -0.35), '#cdb98f');
      for (const q of [-1, 1]) {
        m.k.add(sweep([[0, 0.004, q * 0.045], [0, 0.03, q * 0.2], [0, 0.105, q * 0.36], [0, 0.19, q * 0.475]], t => [0.019 - t * 0.007, 0.0115 - t * 0.003], 6, 9, UP), body, 'root');
        m.soft(sweep([[0, 0.196, q * 0.462], [0, 0.163, q * 0.535], [0, BOW.tipY - 0.004, q * (BOW.tipZ + 0.012)]], t => [0.009 - t * 0.003, 0.0125 - t * 0.0045], 6, 2, UP), BONE);
        ring(q, 0.468, 0.186, 0.0155, CORD); // 뼈를 몸에 묶은 힘줄
        ring(q, 0.075, 0.008, 0.0205, BONE);
      }
      m.soft(rod(-0.06, 0.06, 0.0185, 0.0185, 7), MADDER);
    }
    if (grade > 0) m.soft(wrap(0.08, 0.02, 0.006), GRADE[grade]);
  } else return null;
  return { geo: m.k.build(), support };
}
