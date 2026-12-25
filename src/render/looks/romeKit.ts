import * as THREE from 'three';
import type { FactionId } from '../../sim/types';
import { emblem } from '../emblem';
import type { Bind, Paint, SkinKit, Weights } from '../rig';
import { ease, surface, TAU, type Cell, type P3, type Surface } from '../sculpt';

// 로마 차림을 만들 때 함께 쓰는 작은 도구. 공통 도구(sculpt.ts, heroForm.ts)에 없는 것만 둔다.

// ---------- 색 ----------
// 넓은 면은 채도 0.15~0.55, 밝기 0.40~0.85 안에서 칠한다(모델 모습 기준 4장).
// 진한 진영 붉은색(p.main)은 좁은 띠와 장식에만 쓰고, 옷과 외투와 방패의 넓은 면은 아래의 빛바랜 붉은색으로 칠한다.
/** 꼭두서니로 물들여 빛이 조금 바랜 붉은 천 */
export const MADDER = '#a5524c';
/** 쇠. 하늘빛을 받아 하얗게 날아가지 않도록 조금 어둡게 잡는다. */
export const IRON = '#7d8790', IRON_LIGHT = '#8e98a1', IRON_DEEP = '#444d57';

/** 격자의 한 점: 가로(u)와 세로(v)가 0~1일 때 겉면 위의 [각도, 높이, 띄움] */
export type At = (u: number, v: number) => [a: number, y: number, lift: number];

/**
 * 겉면 위에 깐 격자. shell과 달리 끝단의 높이와 띄움을 방향마다 다르게 줄 수 있다.
 * 한 바퀴를 다 도는 것은 closed로 이음매를 닫는다. 각도가 커지고 높이가 올라가는 쪽으로 주면 바깥을 본다.
 * exact면 면이 보는 방향을 격자가 아니라 겉면에서 바로 잰다. 같은 겉면에 따로 만든 두 조각이 맞닿는 줄에서 빛이 꺾이지 않고,
 * 줄 수가 적은 천도 모가 나 보이지 않는다. 바깥을 보는 조각에만 쓴다.
 */
export function sheet(s: Surface, cols: number, rows: number, at: At, closed = false, exact = false): THREE.BufferGeometry {
  const n = closed ? cols : cols + 1, pos: number[] = [], nor: number[] = [], idx: number[] = [], e = 2e-3;
  for (let j = 0; j <= rows; j++) for (let i = 0; i < n; i++) {
    const [a, y, lift] = at(i / cols, j / rows), p = s(a, y, lift);
    pos.push(p.x, p.y, p.z);
    if (exact) { const m = s(a + e, y, lift).sub(s(a - e, y, lift)).cross(s(a, y + e, lift).sub(s(a, y - e, lift))).normalize(); nor.push(m.x, m.y, m.z); }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * n + i, b = j * n + ((i + 1) % n), c = a + n, d = b + n;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  if (exact) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); else g.computeVertexNormals();
  return g;
}

/**
 * 격자 한 줄 위에 박은 무늬. sheet에 준 것과 같은 cols와 at을 주면 그 면에 꼭 붙어서 주름진 자락에서도 묻히지 않는다.
 * 무늬 한 칸은 격자 span칸에 걸치고, 조각 하나는 격자 한 칸을 넘지 않아야 한다. only를 주면 그 칸들에만 박는다.
 */
export function inlay(s: Surface, cols: number, at: At, cell: Cell, colors: string[], span = 1, lift = 0.003, only?: number[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], tones = colors.map(c => new THREE.Color(c));
  const corner = (i: number, v: number) => { const [a, y, l] = at(i / cols, v); return s(a, y, l); };
  const n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), lo = new THREE.Vector3(), hi = new THREE.Vector3();
  for (let i = 0; i < cols; i++) {
    if (only && !only.includes(i)) continue;
    const p00 = corner(i, 0), p10 = corner(i + 1, 0), p01 = corner(i, 1), p11 = corner(i + 1, 1), f = i % span;
    n.crossVectors(e1.subVectors(p10, p00), e2.subVectors(p01, p00)).normalize();
    for (const [tone, ...uv] of cell) {
      let mid = 0;
      for (let j = 0; j < uv.length; j += 2) mid += uv[j];
      if (Math.min(span - 1, Math.floor((mid / (uv.length / 2)) * span)) !== f) continue;
      const put = (j: number) => {
        const u = uv[j * 2] * span - f, c = tones[tone];
        lo.lerpVectors(p00, p10, u); hi.lerpVectors(p01, p11, u); lo.lerp(hi, uv[j * 2 + 1]).addScaledVector(n, lift);
        pos.push(lo.x, lo.y, lo.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b);
      };
      for (let j = 2; j < uv.length / 2; j++) { put(0); put(j - 1); put(j); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/**
 * 격자 한 줄 위에 박은 줄 한 토막. 아래 끝은 칸 좌표 b0~b1, 위 끝은 t0~t1이다(칸 좌표는 왼쪽에서 센 칸 수이고 소수를 쓸 수 있다).
 * 비스듬히 칸을 넘어가면 칸마다 잘라 박아서, 꺾인 면에서도 속에 묻히지 않는다. 옷에 짜 넣은 세로 줄처럼 면을 그대로 따라가야 하는 것에 쓴다.
 */
export function streak(s: Surface, cols: number, at: At, b0: number, b1: number, t0: number, t1: number, color: string, lift = 0.003): THREE.BufferGeometry[] {
  type V = [number, number];
  const cut = (poly: V[], x: number, above: boolean): V[] => {
    const out: V[] = [];
    poly.forEach((p, i) => {
      const q = poly[(i + 1) % poly.length], inP = above ? p[0] >= x : p[0] <= x, inQ = above ? q[0] >= x : q[0] <= x;
      if (inP) out.push(p);
      if (inP !== inQ) out.push([x, p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0])]);
    });
    return out;
  };
  const quad: V[] = [[b0, 0], [b1, 0], [t1, 1], [t0, 1]], parts: THREE.BufferGeometry[] = [];
  for (let c = Math.floor(Math.min(b0, t0)); c < Math.max(b1, t1); c++) {
    const poly = cut(cut(quad, c, true), c + 1, false);
    if (poly.length > 2) parts.push(inlay(s, cols, at, [[1, ...poly.flatMap(([x, v]) => [x - c, v])]], ['#000000', color], 1, lift, [((c % cols) + cols) % cols]));
  }
  return parts;
}

/** 점들의 줄을 차례로 이어 만든 면. 줄마다 점의 수가 같아야 한다. */
export function grid(rows: THREE.Vector3[][]): THREE.BufferGeometry {
  const n = rows[0].length, pos: number[] = [], idx: number[] = [];
  for (const row of rows) for (const p of row) pos.push(p.x, p.y, p.z);
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < n; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 점들의 줄을 이은 면을 칸마다 다른 색으로 칠한다. 버들처럼 엮은 것에 쓴다. */
export function tiles(rows: THREE.Vector3[][], color: (i: number, j: number) => string): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], c = new THREE.Color();
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < rows[j].length; i++) {
    c.set(color(i, j));
    for (const p of [rows[j][i], rows[j][i + 1], rows[j + 1][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]]) { pos.push(p.x, p.y, p.z); col.push(c.r, c.g, c.b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** sheet로 만든 격자의 꼭짓점마다 색을 입힌다. n은 한 줄의 꼭짓점 수이고, 색은 (가로, 세로) 차례로 묻는다. */
export function dye(g: THREE.BufferGeometry, n: number, color: (i: number, j: number) => string): THREE.BufferGeometry {
  const count = g.getAttribute('position').count, col = new Float32Array(count * 3), c = new THREE.Color();
  for (let v = 0; v < count; v++) c.set(color(v % n, Math.floor(v / n))).toArray(col, v * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** 점들을 이은 납작한 끈. wide는 끈의 너비 방향이고 그 길이가 너비의 절반이다. 두께가 없어 조각이 적다. */
export function tape(path: THREE.Vector3[], wide: THREE.Vector3 | ((p: THREE.Vector3, i: number) => THREE.Vector3)): THREE.BufferGeometry {
  return grid(path.map((p, i) => { const w = typeof wide === 'function' ? wide(p, i) : wide; return [p.clone().sub(w), p.clone().add(w)]; }));
}

/** 길을 따라 부드럽게 놓은 납작한 끈. half는 너비의 절반, out은 끈의 겉이 보는 쪽이다. */
export function lace(path: P3[], half: number, steps: number, out: THREE.Vector3 | ((p: THREE.Vector3) => THREE.Vector3)): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p))), pts: THREE.Vector3[] = [], wide: THREE.Vector3[] = [];
  for (let i = 0; i <= steps; i++) {
    const c = curve.getPoint(i / steps);
    pts.push(c);
    wide.push(new THREE.Vector3().crossVectors(curve.getTangent(i / steps), typeof out === 'function' ? out(c) : out).normalize().multiplyScalar(half));
  }
  return tape(pts, (_p, i) => wide[i]);
}

/** 작은 네모 점들. 징이나 못 머리처럼 면에 박힌 것에 쓴다. at은 가운데, u와 v는 네모의 두 방향(길이가 크기의 절반)이다. */
export function dots(at: THREE.Vector3[], u: THREE.Vector3, v: THREE.Vector3): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  at.forEach((c, i) => {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pos.push(c.x + u.x * a + v.x * b, c.y + u.y * a + v.y * b, c.z + u.z * a + v.z * b);
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * 자락의 주름 마루를 이은 매끈한 겉면. 주름진 자락 위에 덧입는 앞치마와 갑옷 자락을 놓는다.
 * 단면은 공통 SKIRT와 같은 값이다(SKIRT의 단면이 바뀌면 여기도 맞춘다).
 */
export const KILT = surface([[0.5, 0.345, 0.236], [0.6, 0.326, 0.222], [0.66, 0.315, 0.214], [0.76, 0.285, 0.195], [0.87, 0.245, 0.168], [0.97, 0.207, 0.143], [1, 0.2, 0.138]], (_a, y) => 1 + Math.max(0, 0.97 - y) * 0.205);

/**
 * 공통 문양을 굽은 면에 찍는다. 긴 조각은 잘게 갈라 면을 따라 휘게 한다(가르지 않으면 조각의 가운데가 면 속에 묻힌다).
 * at은 문양 좌표(-1~1, 오른쪽이 x+, 위가 y+)를 놓일 자리로 바꾼다. max는 가르지 않는 가장 긴 변이다.
 * out을 주면 그 자리에서 면이 보는 방향으로 쓴다. 쇠붙이처럼 빛나는 문양이 조각마다 다르게 번들거리지 않는다.
 */
export function stamp(f: FactionId, at: (x: number, y: number) => THREE.Vector3, max = 0.45, out?: (x: number, y: number) => THREE.Vector3): THREE.BufferGeometry {
  type V = [number, number];
  const flat = emblem(f, (x, y) => new THREE.Vector3(x, y, 0)).getAttribute('position'), pos: number[] = [], nor: number[] = [];
  const far = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1]), half = (a: V, b: V): V => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const put = (a: V, b: V, c: V): void => {
    const ab = far(a, b), bc = far(b, c), ca = far(c, a), m = Math.max(ab, bc, ca);
    if (m <= max) for (const p of [a, b, c]) { pos.push(...at(p[0], p[1]).toArray()); if (out) nor.push(...out(p[0], p[1]).toArray()); }
    else if (m === ab) { const h = half(a, b); put(a, h, c); put(h, b, c); }
    else if (m === bc) { const h = half(b, c); put(a, b, h); put(a, h, c); }
    else { const h = half(c, a); put(a, b, h); put(h, b, c); }
  };
  for (let i = 0; i < flat.count; i += 3) put([flat.getX(i), flat.getY(i)], [flat.getX(i + 1), flat.getY(i + 1)], [flat.getX(i + 2), flat.getY(i + 2)]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (out) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); else g.computeVertexNormals();
  return g;
}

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

/** 겉면의 한 자리에 바깥을 보게 놓는다. make 안에서 만든 도형은 원점에서 z+를 보는 것으로 만든다. tilt만큼 위로 젖힌다. */
export function mount(k: SkinKit, s: Surface, a: number, y: number, lift: number, make: () => void, tilt = 0): void {
  const p = s(a, y, lift), t = s(a + 0.02, y, lift).sub(s(a - 0.02, y, lift));
  k.at(p.x, p.y, p.z, () => k.at(0, 0, 0, make, -tilt), 0, Math.atan2(-t.z, t.x));
}

/** 묶음 하나가 한 점에 주는 뼈의 몫에 k를 곱한다. 두 묶음을 섞을 때 쓴다. */
export const weigh = (b: Bind, v: THREE.Vector3, k: number): Weights => (typeof b === 'function' ? b(v) : [[b, 1] as Weights[number]]).map(([n, w]) => [n, w * k]);

/** 거친 양털: 옷감의 그늘 위에 얼룩덜룩한 결을 얹는다. */
export const rough = (paint: Paint, amount = 0.12): Paint => (p, n, out) => {
  if (typeof paint === 'function') paint(p, n, out); else if (paint) out.set(paint);
  out.multiplyScalar(1 - amount * (0.5 + 0.5 * Math.sin(p.x * 173 + p.y * 131) * Math.sin(p.z * 157 - p.y * 97)));
};

/** 자락과 띠의 무늬. 두 줄 띠는 첫불과 돌터, 네모로 꺾여 이어지는 띠는 큰길에 쓴다. 1번 색만 쓰고 바탕은 옷이 비친다. */
export const STRIPES: Cell = [[1, 0, 0.12, 1, 0.12, 1, 0.38, 0, 0.38], [1, 0, 0.62, 1, 0.62, 1, 0.88, 0, 0.88]];
/** 아래 줄에서 솟아 안으로 한 번 꺾이는 갈고리. 격자 두 칸에 한 번 되풀이하고 조각은 가운데(u = 0.5)를 넘지 않는다. */
export const MEANDER: Cell = [
  [1, 0.1, 0, 0.22, 0, 0.22, 1, 0.1, 1],
  [1, 0.22, 0.8, 0.5, 0.8, 0.5, 1, 0.22, 1], [1, 0.5, 0.8, 0.9, 0.8, 0.9, 1, 0.5, 1],
  [1, 0.78, 0.4, 0.9, 0.4, 0.9, 0.8, 0.78, 0.8],
  [1, 0.5, 0.4, 0.78, 0.4, 0.78, 0.6, 0.5, 0.6],
];
