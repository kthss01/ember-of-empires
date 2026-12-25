import * as THREE from 'three';
import type { Era } from '../../sim/types';
import { dark, radial, SB } from '../heroForm';
import { blend, shaded, TORSO, type Bind, type Paint, type Weights } from '../rig';
import { clamp, ease, lerp, surface, TAU, type Cell, type P3, type Surface } from '../sculpt';

// 아즈텍 차림의 여러 부품이 함께 쓰는 겉면, 색, 무늬, 작은 도구

/** 시대별 허리옷 끝의 높이 */
export const HEMS: [number, number, number] = [0.62, 0.55, 0.52];
/** 청록 돌, 흑요석과 그 푸른 빛, 붉은 꼰 띠, 누빈 무명, 깃털의 초록과 노랑, 독수리 깃의 갈색과 흰색 */
export const TURQUOISE = '#2fa8a0', OBSIDIAN = '#1d2226', GLINT = '#5d8fb0', RED = '#b8322f', QUILT = '#eadfc4', QUETZAL = '#2f9a56', YELLOW = '#e6b83f', EAGLE = '#7a5433', DOWN = '#ede5d3';
/** 장비의 비취색과 구리. 옷의 비취색은 시대의 색을 따르지만, 장비는 어느 시대에 입어도 같은 색이다. */
export const JADE = '#25a88c', COPPER = '#c98a48';

/**
 * 색의 채도와 밝기(HSV)를 테두리 안으로 당긴다. 빛깔은 그대로 둔다.
 * 넓은 면은 채도 0.15~0.55, 밝기 0.40~0.85 안에 두기로 했다(모델 모습 기준 4절).
 * 문명 글의 진한 색은 띠와 깃 끝 같은 좁은 곳에만 그대로 쓰고, 넓은 면에는 이것을 거친 색을 칠한다.
 */
export function tame(color: string, sMax = 0.5, vMax = 0.84, vMin = 0.42, sMin = 0.15): string {
  const n = parseInt(color.slice(1), 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => v / 255);
  const mx = Math.max(...c), mn = Math.min(...c), S = clamp(mx ? (mx - mn) / mx : 0, sMin, sMax), V = clamp(mx, vMin, vMax);
  return '#' + c.map(v => Math.round(V * (1 - (mx > mn ? (S * (mx - v)) / (mx - mn) : 0)) * 255).toString(16).padStart(2, '0')).join('');
}
/** 넓은 면에 칠하는 비취색과 붉은색, 누빈 무명 */
export const MILD_JADE = tame(JADE), MILD_RED = tame(RED, 0.5, 0.64), MILD_QUILT = tame(QUILT);

/** 허리옷이 감기는 자리. 공통 자락(SKIRT)보다 좁고 주름이 없어 몸에 붙는다. */
export const HIP = surface([[0.4, 0.268, 0.184], [0.5, 0.264, 0.181], [0.6, 0.259, 0.178], [0.7, 0.252, 0.174], [0.8, 0.241, 0.167], [0.9, 0.224, 0.155], [0.97, 0.207, 0.143], [1, 0.2, 0.138]]);
/** 네모 망토가 놓이는 자리. 가슴에서는 몸에 붙고, 아래로 갈수록 몸에서 떨어져 곧게 늘어진다. */
export const TILMA = surface([[0.5, 0.31, 0.218], [0.6, 0.302, 0.213], [0.7, 0.293, 0.207], [0.8, 0.283, 0.2], [0.9, 0.271, 0.192], [1, 0.259, 0.184], [1.1, 0.251, 0.179, 0.004], [1.2, 0.251, 0.177, 0.008], [1.29, 0.258, 0.182, 0.01], [1.37, 0.248, 0.17, 0.004], [1.435, 0.212, 0.142], [1.475, 0.137, 0.11], [1.495, 0.1, 0.09]]);
/** 머리카락이 놓이는 자리. 위쪽은 두피 바로 위이고(머리띠와 투구가 그 위에 얹힌다), 아래쪽은 뒤통수에서 곧게 내려와 어깨걸이 위에 놓인다. */
export const LOCKS = surface([[1.34, 0.172, 0.19, -0.05], [1.42, 0.166, 0.18, -0.04], [1.5, 0.165, 0.185, -0.03], [1.58, 0.173, 0.19, -0.022], [1.66, 0.182, 0.197, -0.016], [1.72, 0.181, 0.193, -0.0145], [1.76, 0.175, 0.187, -0.0145], [1.8, 0.161, 0.171, -0.0145], [1.84, 0.136, 0.145, -0.0145], [1.88, 0.095, 0.101, -0.0145], [1.908, 0.042, 0.046, -0.0145]]);
/** 허리에서 곧게 늘어지는 앞자락과 뒷자락의 자리. 허리 아래로 벌어지지 않고 거의 수직으로 떨어진다. */
export const DROP = surface([[0.4, 0.252, 0.165], [0.5, 0.25, 0.164], [0.6, 0.247, 0.163], [0.7, 0.242, 0.162], [0.8, 0.235, 0.16], [0.9, 0.224, 0.155], [0.97, 0.207, 0.143], [1, 0.2, 0.138]]);
/** 두 어깨를 덮는 짧은 가죽의 자리. 팔뚝 바깥을 지나므로 팔이 뚫고 나오지 않는다. */
export const CAPELET = surface([[1.16, 0.37, 0.215, 0.004], [1.24, 0.366, 0.21, 0.004], [1.33, 0.357, 0.2, 0.004], [1.4, 0.345, 0.182, 0.002], [1.445, 0.31, 0.156], [1.475, 0.2, 0.122], [1.495, 0.11, 0.092]]);

/** 칸 좌표(0~1)를 겉면 위의 자리 [방향, 높이, 띄움]으로 바꾼다. */
export type At = (u: number, v: number) => [a: number, y: number, lift?: number];

function mesh(pos: number[], idx?: number[], col?: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (idx) g.setIndex(idx);
  g.computeVertexNormals();
  if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/**
 * 겉면 위에 깐 격자. shell과 달리 끝단의 높이와 띄움을 방향마다 다르게 줄 수 있다. 한 바퀴를 다 도는 것은 closed로 이음매를 닫는다.
 * tone을 주면 꼭짓점마다 색을 입힌다(i는 옆으로, j는 아래로 센 자리. 그때는 칠할 색에 null을 준다). 누빔의 골처럼 줄마다 번갈아 바뀌는 색에 쓴다.
 */
export function grid(s: Surface, cols: number, rows: number, at: At, closed = false, tone?: (i: number, j: number) => string): THREE.BufferGeometry {
  const n = closed ? cols : cols + 1, pos: number[] = [], idx: number[] = [], col: number[] = [], c = new THREE.Color();
  for (let j = 0; j <= rows; j++) for (let i = 0; i < n; i++) {
    const [a, y, lift] = at(i / cols, j / rows), p = s(a, y, lift);
    pos.push(p.x, p.y, p.z);
    if (tone) { c.set(tone(i, j)); col.push(c.r, c.g, c.b); }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * n + i, b = j * n + ((i + 1) % n), c = a + n, d = b + n; idx.push(a, b, c, b, d, c); }
  return mesh(pos, idx, tone ? col : undefined);
}

/** 겉면 위에 깐 네모 조각들. 칸마다 색이 또렷이 갈린다(칠할 때는 색에 null을 준다). tone이 null을 돌려준 칸은 비운다. */
export function tiles(s: Surface, cols: number, rows: number, at: At, tone: (i: number, j: number) => string | null, closed = false): THREE.BufferGeometry {
  const g = grid(s, cols, rows, at, closed).toNonIndexed(), pos = g.getAttribute('position'), nor = g.getAttribute('normal');
  const P: number[] = [], N: number[] = [], C: number[] = [], c = new THREE.Color();
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const t = tone(i, j);
    if (!t) continue;
    c.set(t);
    for (let n = (j * cols + i) * 6, end = n + 6; n < end; n++) { P.push(pos.getX(n), pos.getY(n), pos.getZ(n)); N.push(nor.getX(n), nor.getY(n), nor.getZ(n)); C.push(c.r, c.g, c.b); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return out;
}

/** 겉면의 한 줄(edge)을 따라 아래로 늘어진 세모 술. edge는 그 줄의 [방향, 높이, 띄움]. drop은 술의 길이로, 술마다 다르게 줄 수 있다. tone을 주면 술마다 색을 달리한다. */
export function fringe(s: Surface, n: number, edge: (u: number) => [number, number, number?], drop: number | ((i: number) => number), tone?: (i: number) => string): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const [a0, y0, l0] = edge(i / n), [a1, y1, l1] = edge((i + 1) / n), d = typeof drop === 'number' ? drop : drop(i);
    for (const p of [s(a0, y0, l0), s(a1, y1, l1), s((a0 + a1) / 2, (y0 + y1) / 2 - d, ((l0 ?? 0) + (l1 ?? 0)) / 2)]) pos.push(p.x, p.y, p.z);
    if (tone) { c.set(tone(i)); for (let q = 0; q < 3; q++) col.push(c.r, c.g, c.b); }
  }
  return mesh(pos, undefined, tone ? col : undefined);
}

/**
 * 겉면에 붙인 납작한 띠. 점은 [방향, 높이]이고 w는 너비의 반이다.
 * 가운데는 lift만큼 떠 있고 두 가장자리는 drop만큼 내려가 아래 옷감에 닿는다. 둥근 끈보다 삼각형이 훨씬 적다.
 */
export function ribbon(s: Surface, pts: [number, number][], w: number, lift: number, per = 2, drop = 0.006): THREE.BufferGeometry {
  const line: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < per; j++) line.push([lerp(pts[i][0], pts[i + 1][0], j / per), lerp(pts[i][1], pts[i + 1][1], j / per)]);
  line.push(pts[pts.length - 1]);
  const mid = line.map(([a, y]) => s(a, y, lift)), pos: number[] = [], idx: number[] = [], dir = new THREE.Vector3(), side = new THREE.Vector3();
  line.forEach(([a, y], i) => {
    const out = s(a, y, lift + 0.01).sub(mid[i]).normalize();
    dir.subVectors(mid[Math.min(i + 1, mid.length - 1)], mid[Math.max(i - 1, 0)]).normalize();
    side.crossVectors(dir, out).normalize();
    for (const [u, d] of [[-1, drop], [-0.6, 0], [0.6, 0], [1, drop]]) pos.push(mid[i].x + side.x * w * u - out.x * d, mid[i].y + side.y * w * u - out.y * d, mid[i].z + side.z * w * u - out.z * d);
  });
  for (let i = 0; i < line.length - 1; i++) for (let q = 0; q < 3; q++) { const a = i * 4 + q, b = a + 1, c = a + 4, d = c + 1; idx.push(a, b, c, b, d, c); }
  return mesh(pos, idx);
}
/** 해진 끝처럼 길이가 고르지 않은 술. 길이 d를 술마다 조금씩 달리한다. */
export const ragged = (d: number) => (i: number): number => d * [1, 0.76, 1.18, 0.88, 1.08][i % 5];
/** a0에서 a1까지 도는 길. y는 높이이거나 방향에 따른 높이다. */
export const ring = (a0: number, a1: number, y: number | ((a: number) => number), n = 6): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [a, typeof y === 'number' ? y : y(a)]; });

/**
 * 길을 따라 놓은 납작한 띠. w는 너비의 반이고 face는 넓은 면이 볼 쪽이다. fold를 주면 가운데 줄을 그만큼 세워 접는다.
 * tone을 주면 길이를 따라 색을 입힌다(그때는 칠할 색에 null을 준다). 둥근 가닥(sweep)보다 삼각형이 훨씬 적어 끈의 끝자락, 술, 깃털에 쓴다.
 */
export function tape(path: P3[], w: number | ((t: number) => number), face: THREE.Vector3 | ((p: THREE.Vector3) => THREE.Vector3), steps = (path.length - 1) * 3, fold = 0, tone?: (t: number) => string): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p))), per = fold ? 3 : 2;
  const pos: number[] = [], col: number[] = [], idx: number[] = [], out = new THREE.Vector3(), side = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, at = curve.getPoint(t), dir = curve.getTangent(t), half = typeof w === 'number' ? w : w(t), ref = typeof face === 'function' ? face(at) : face;
    out.copy(ref).addScaledVector(dir, -ref.dot(dir));
    if (out.lengthSq() < 1e-8) out.set(1, 0, 0).addScaledVector(dir, -dir.x);
    out.normalize(); side.crossVectors(dir, out);
    pos.push(at.x - side.x * half, at.y - side.y * half, at.z - side.z * half);
    if (fold) pos.push(at.x + out.x * half * fold, at.y + out.y * half * fold, at.z + out.z * half * fold);
    pos.push(at.x + side.x * half, at.y + side.y * half, at.z + side.z * half);
    if (tone) { c.set(tone(t)); for (let q = 0; q < per; q++) col.push(c.r, c.g, c.b); }
  }
  for (let i = 0; i < steps; i++) for (let q = 0; q < per - 1; q++) { const a = i * per + q, b = a + 1, d = a + per, e = d + 1; idx.push(a, b, d, b, e, d); }
  return mesh(pos, idx, tone ? col : undefined);
}
/** 깃털 하나. 뿌리는 가늘고 가운데가 넓으며 끝이 뾰족하다. 가운데 깃대를 따라 살짝 접힌다. root에서 tip으로 색이 바뀐다. */
export const plume = (path: P3[], w: number, face: THREE.Vector3 | ((p: THREE.Vector3) => THREE.Vector3), root: string, tip = root, steps = 3, fold = 0.3): THREE.BufferGeometry =>
  tape(path, t => w * Math.sin(Math.PI * (0.1 + 0.9 * t) ** 0.8), face, steps, fold, t => blend(root, tip, ease(t, 0.45, 0.95)));

/** 방향에 따라 값이 바뀌는 선. 매듭 [각도, 값]을 부드럽게 잇고 한 바퀴 뒤에 처음으로 돌아온다. 첫 매듭의 각도는 0이어야 한다. */
export function around(knots: [number, number][]): (a: number) => number {
  return a => {
    const x = a - Math.floor(a / TAU) * TAU;
    for (let i = 0; i < knots.length; i++) {
      const [a0, y0] = knots[i], [a1, y1] = i + 1 < knots.length ? knots[i + 1] : [TAU, knots[0][1]];
      if (x <= a1) return y0 + (y1 - y0) * ease(x, a0, a1);
    }
    return knots[0][1];
  };
}
/** 좌우가 같은 선. 앞(0)에서 뒤(π)까지의 매듭만 준다. */
export const sym = (half: [number, number][]) => around([...half, ...half.slice(1, -1).reverse().map(([a, y]): [number, number] => [TAU - a, y])]);
/** 각도를 -π~π로 접는다. 앞(0)에서 얼마나 돌았는지 볼 때 쓴다. */
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** 작은 매듭이나 구슬. 면이 스무 개뿐인 공이다. */
export const nub = (r: number, v: { x: number; y: number; z: number }, sx = 1, sy = 1, sz = 1) => new THREE.IcosahedronGeometry(r, 0).scale(sx, sy, sz).translate(v.x, v.y, v.z);

/** 묶음 하나가 한 점에 주는 뼈의 몫에 k를 곱한다. 두 묶음을 섞을 때 쓴다. */
export const weigh = (b: Bind, v: THREE.Vector3, k = 1): Weights => (typeof b === 'function' ? b(v) : [[b, 1] as Weights[number]]).map(([n, w]) => [n, w * k]);
/** 허리 아래는 자락처럼 다리를 따르고, 위는 몸통을 따른다. 어깨에서 무릎 위까지 내려오는 망토와 갑옷에 쓴다. */
export const WRAP: Bind = v => (v.y > 0.99 ? weigh(TORSO, v) : weigh(SB, v));
/** 어깨를 넘어가는 끈의 넓은 면이 볼 쪽. 가슴에서는 바깥을, 목 가까이에서는 위를 본다. */
export const slope = (v: THREE.Vector3): THREE.Vector3 => { const r = radial(v); return r.setY(0.25 + ease(v.y, 1.38, 1.47) * (0.5 + 1.4 * Math.abs(r.x))).normalize(); };

/** 굵은 실로 성기게 짠 천. 아래를 보는 면이 어둡고 올이 얼룩덜룩하다. */
export const coarse = (color: string, amount = 0.14, deep = dark(color, 0.4)): Paint =>
  shaded(color, (v, n) => ease(n.y, 0.2, -0.9) * 0.4 + amount * (0.5 + 0.5 * Math.sin(v.x * 173 + v.y * 131) * Math.sin(v.z * 157 - v.y * 97)), deep);
/** 맨살의 몸통. 아래를 보는 면, 팔에 가린 옆구리, 가슴 아래와 가운데 골, 등줄기를 조금 어둡게 해 밋밋하지 않게 한다. */
export const bare = (skin: string): Paint => shaded(skin, (v, n) => {
  const ax = Math.abs(v.x), mid = Math.exp(-((ax / 0.022) ** 2)) * ease(v.y, 1, 1.08) * ease(v.y, 1.43, 1.33);
  const f = ease(n.y, 0.2, -0.9) * 0.3 + ease(ax, 0.16, 0.26) * 0.2;
  if (v.z > 0) return f + mid * 0.2 + 0.2 * Math.exp(-(((v.y - 1.258) / 0.03) ** 2)) * ease(ax, 0.21, 0.1);
  return f + mid * 0.14 + 0.1 * Math.exp(-(((ax - 0.11) / 0.04) ** 2 + ((v.y - 1.3) / 0.07) ** 2));
}, blend(skin, '#8f4a38', 0.34));
/** 망토의 세로 주름. 방향 a에서 골이면 -1, 마루면 1이다. 왼팔 밑(π/2)과 등 가운데(π)가 골이 된다. */
export const fold = (a: number) => -Math.cos(a * 8);
/** 한쪽 어깨에서 늘어진 천. 주름은 모양이 만들고 빛이 드러낸다. 색은 골에 낀 때와 끌리는 아랫단만 조금 어둡게 한다. rough가 클수록 올이 거칠다. */
export const draped = (color: string, rough = 0.06, deep = dark(color, 0.42)): Paint => shaded(color, (v, n) => {
  const a = Math.atan2(v.x / 0.27, (v.z - 0.005) / 0.19);
  return ease(n.y, 0.2, -0.9) * 0.3 + (0.5 - 0.5 * fold(a)) * ease(v.y, 1.32, 0.85) * 0.1 + ease(v.y, 0.98, 0.76) * 0.1 + rough * (0.5 + 0.5 * Math.sin(v.x * 173 + v.y * 131) * Math.sin(v.z * 157 - v.y * 97));
}, deep);
/**
 * 색으로 칠한 금붙이. 평소 옷과 직업 차림의 장신구에 쓴다. 진짜 금속 재질은 장비에만 쓰기로 했다(모델 모습 기준 5절).
 * 바탕보다 밝고 채도가 낮은 색을 쓰고, 위를 보는 면을 더 밝게 한다.
 */
export const gilt = (color: string): Paint => shaded(blend(color, '#fff6dc', 0.5), (_v, n) => ease(n.y, 0.55, -0.15), tame(color, 0.52, 0.86));
/** 꼬아 만든 띠. 둘레를 segs칸으로 나눈 띠의 칸마다 밝고 어두운 결을 비스듬히 번갈아 넣는다. */
export const twisted = (color: string, segs: number, y: number, w: number): Paint =>
  shaded(color, v => 0.34 - 0.3 * Math.cos((Math.atan2(v.x / 0.214, v.z / 0.152) * segs) / 2 + ((v.y - y) / w) * 1.1), dark(color, 0.5));

// 무늬. 바탕 없이 1번 색 조각만 있어 아래 옷감이 비친다.
const box = (u0: number, v0: number, u1: number, v1: number, tone = 1): number[] => [tone, u0, v0, u1, v0, u1, v1, u0, v1];
/** 계단 소용돌이: 오른쪽으로 올라가는 계단 끝에서 갈고리가 안으로 꺾인다. */
export const FRET: Cell = [box(0.04, 0, 0.24, 0.36), box(0.24, 0, 0.46, 0.94), box(0.46, 0.72, 0.96, 0.94), box(0.78, 0.3, 0.96, 0.72), box(0.6, 0.3, 0.78, 0.5)];
/** 동그라미 띠 */
export const DOTS: Cell = [[1, ...[0, 1, 2, 3, 4, 5].flatMap(i => [0.5 + Math.cos((i * TAU) / 6) * 0.3, 0.5 + Math.sin((i * TAU) / 6) * 0.36])]];
/** 짧은 깃털 줄: 아래로 뾰족한 깃 둘 */
export const QUILLS: Cell = [[1, 0.05, 1, 0.07, 0.42, 0.25, 0.04, 0.43, 0.42, 0.45, 1], [1, 0.55, 1, 0.57, 0.42, 0.75, 0.04, 0.93, 0.42, 0.95, 1]];
/** 깃털 하나. 줄마다 반 칸씩 엇갈려 겹겹이 덮는다. */
export const QUILL: Cell = [[1, 0.06, 1, 0.1, 0.4, 0.5, 0, 0.9, 0.4, 0.94, 1]];
/** 첫불의 가죽에 낸 세모 칼집 */
export const NICK: Cell = [[1, 0.2, 0.15, 0.8, 0.15, 0.5, 0.85]];
/** 누빈 옷의 바느질 줄과 마름모 누빔 */
export const SEAM: Cell = [box(0.44, 0, 0.56, 1)];
export const LOZENGE: Cell = [[1, 0.5, 0.04, 0.96, 0.5, 0.5, 0.96, 0.04, 0.5]];
/** 공통 옷과 직업 차림이 쓰는 시대별 무늬 */
export const cellOf = (e: Era): Cell => (e === 0 ? NICK : e === 1 ? DOTS : FRET);
