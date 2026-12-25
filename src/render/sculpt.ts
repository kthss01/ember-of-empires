import * as THREE from 'three';

// 사람과 옷을 빚는 도형 도구. 몸통처럼 둥근 겉면을 식으로 정해 두고, 그 위에 옷과 무늬를 올린다.
export type P3 = [number, number, number];
/** 한 높이의 타원 단면: [높이, 가로 반지름, 앞뒤 반지름, 앞뒤 중심, 좌우 중심] */
export type Ring = [y: number, rx: number, rz: number, cz?: number, cx?: number];
/** 겉면 위의 한 점. a=0이 앞(z+), a=π/2가 왼쪽(x+). lift만큼 바깥으로 띄운다. */
export type Surface = (a: number, y: number, lift?: number) => THREE.Vector3;

export const TAU = Math.PI * 2;
export const clamp = THREE.MathUtils.clamp;
export const lerp = THREE.MathUtils.lerp;
/** 0에서 1로 부드럽게 넘어간다. from이 to보다 커도 된다. */
export const ease = (v: number, from: number, to: number) => { const t = clamp((v - from) / (to - from), 0, 1); return t * t * (3 - 2 * t); };

/** 단면들을 높이를 따라 부드럽게 이은 겉면. shape는 방향과 높이에 따라 반지름을 늘리거나 줄인다(주름 등). */
export function surface(rings: Ring[], shape?: (a: number, y: number) => number): Surface {
  const R = [...rings].sort((p, q) => p[0] - q[0]), n = R.length;
  const at = (k: number, y: number): number => {
    let i = 0;
    while (i < n - 2 && y > R[i + 1][0]) i++;
    const a = R[i], b = R[i + 1], h = b[0] - a[0], t = clamp((y - a[0]) / h, 0, 1), v = (r: Ring) => r[k] ?? 0;
    const ma = i > 0 ? (v(b) - v(R[i - 1])) / (b[0] - R[i - 1][0]) : (v(b) - v(a)) / h;
    const mb = i < n - 2 ? (v(R[i + 2]) - v(a)) / (R[i + 2][0] - a[0]) : (v(b) - v(a)) / h;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * v(a) + (t3 - 2 * t2 + t) * h * ma + (3 * t2 - 2 * t3) * v(b) + (t3 - t2) * h * mb;
  };
  return (a, y, lift = 0) => {
    const k = shape ? shape(a, y) : 1;
    return new THREE.Vector3(at(4, y) + Math.sin(a) * (at(1, y) * k + lift), y, at(3, y) + Math.cos(a) * (at(2, y) * k + lift));
  };
}

export interface ShellOptions { a0?: number; a1?: number; lift?: number; /** 안쪽 면을 만든다 */ flip?: boolean; /** 줄의 높이를 직접 정한다. 굴곡이 많은 곳만 촘촘하게 할 때 쓴다. */ ys?: number[] }

/** 겉면을 따라 만든 껍질. 한 바퀴를 다 돌면 이음매 없이 닫힌다. */
export function shell(s: Surface, y0: number, y1: number, seg: number, rows: number, o: ShellOptions = {}): THREE.BufferGeometry {
  const a0 = o.a0 ?? 0, a1 = o.a1 ?? TAU, full = Math.abs(a1 - a0 - TAU) < 1e-6, cols = full ? seg : seg + 1;
  const lo = Math.min(y0, y1), hi = Math.max(y0, y1), pos: number[] = [], idx: number[] = [];
  const ys = o.ys ?? Array.from({ length: rows + 1 }, (_, j) => lo + ((hi - lo) * j) / rows);
  rows = ys.length - 1;
  for (let j = 0; j <= rows; j++) for (let i = 0; i < cols; i++) {
    const p = s(a0 + ((a1 - a0) * i) / seg, ys[j], o.lift);
    pos.push(p.x, p.y, p.z);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
    const a = j * cols + i, b = j * cols + ((i + 1) % cols), c = a + cols, d = b + cols;
    if (o.flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  return indexed(pos, idx);
}

/** 겉면의 위(up)나 아래를 막는 뚜껑. bulge만큼 가운데가 솟는다. */
export function lid(s: Surface, y: number, seg: number, up: boolean, bulge = 0, lift = 0): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [], mid = new THREE.Vector3();
  for (let i = 0; i < seg; i++) { const p = s((i / seg) * TAU, y, lift); pos.push(p.x, p.y, p.z); mid.add(p); }
  mid.divideScalar(seg);
  pos.push(mid.x, mid.y + (up ? bulge : -bulge), mid.z);
  for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; if (up) idx.push(seg, i, j); else idx.push(seg, j, i); }
  return indexed(pos, idx);
}

function indexed(pos: number[], idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * 길을 따라 굵기가 변하는 가닥. size(t)는 반지름이거나 [너비의 반, 두께의 반]이다.
 * face는 넓은 면이 바라볼 쪽으로, 머리카락이나 끈처럼 납작한 것에 쓴다.
 */
export function sweep(path: P3[], size: (t: number) => number | [number, number], sides = 8, steps = 0, face?: THREE.Vector3 | ((p: THREE.Vector3) => THREE.Vector3)): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(...p))), n = steps || (path.length - 1) * 4;
  const pos: number[] = [], idx: number[] = [], out = new THREE.Vector3(), side = new THREE.Vector3(), prev = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = curve.getPoint(t), dir = curve.getTangent(t), s = size(t), [w, th] = typeof s === 'number' ? [s, s] : s;
    const ref = face ? (typeof face === 'function' ? face(c) : face) : prev;
    out.copy(ref).addScaledVector(dir, -ref.dot(dir));
    if (out.lengthSq() < 1e-8) out.set(1, 0, 0).addScaledVector(dir, -dir.x);
    out.normalize(); prev.copy(out);
    side.crossVectors(dir, out);
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * TAU, x = Math.cos(a) * w, y = Math.sin(a) * th;
      pos.push(c.x + side.x * x + out.x * y, c.y + side.y * x + out.y * y, c.z + side.z * x + out.z * y);
    }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < sides; k++) {
    const a = i * sides + k, b = i * sides + ((k + 1) % sides), c = a + sides, d = b + sides;
    idx.push(a, c, b, b, c, d);
  }
  const first = curve.getPoint(0), last = curve.getPoint(1), base = pos.length / 3;
  pos.push(first.x, first.y, first.z, last.x, last.y, last.z);
  for (let k = 0; k < sides; k++) { const j = (k + 1) % sides; idx.push(base, k, j, base + 1, n * sides + j, n * sides + k); }
  return indexed(pos, idx);
}

/** 찌그러뜨릴 수 있는 공 */
export function ball(r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, seg = 12): THREE.BufferGeometry {
  return new THREE.SphereGeometry(r, seg, Math.max(6, Math.round(seg * 0.7))).scale(sx, sy, sz).translate(x, y, z);
}

/** 공의 한 조각. 꼭대기가 앞(z+)을 본다. 눈동자와 눈꺼풀에 쓴다. from, to는 꼭대기에서 잰 각도 */
export function cap(r: number, from: number, to: number, seg = 14, rows = 5): THREE.BufferGeometry {
  return new THREE.SphereGeometry(r, seg, rows, 0, TAU, from, to - from).rotateX(Math.PI / 2);
}

/** 면마다 각이 지게 한다. 쇠붙이나 돌처럼 단단한 것에 쓴다. */
export function facet(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const f = g.index ? g.toNonIndexed() : g;
  f.computeVertexNormals();
  return f;
}

/** 무늬 한 칸. 볼록한 조각들이고 좌표는 0~1이다: [색 번호, u, v, u, v, ...] */
export type Cell = number[][];

/** 겉면을 따라 두른 무늬 띠. 조각마다 색이 또렷하게 갈린다. */
export function band(s: Surface, y0: number, y1: number, repeat: number, cell: Cell, colors: string[], lift = 0.004, a0 = 0, a1 = TAU): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], tones = colors.map(c => new THREE.Color(c));
  const lo = Math.min(y0, y1), hi = Math.max(y0, y1);
  const put = (k: number, u: number, v: number, c: THREE.Color) => {
    const a = a0 + ((a1 - a0) * (k + u)) / repeat, y = lo + (hi - lo) * v, p = s(a, y, lift), n = s(a, y, lift + 0.01).sub(p).normalize();
    pos.push(p.x, p.y, p.z); nor.push(n.x, n.y, n.z); col.push(c.r, c.g, c.b);
  };
  for (let k = 0; k < repeat; k++) for (const [tone, ...uv] of cell) {
    for (let i = 2; i < uv.length / 2; i++) { put(k, uv[0], uv[1], tones[tone]); put(k, uv[i * 2 - 2], uv[i * 2 - 1], tones[tone]); put(k, uv[i * 2], uv[i * 2 + 1], tones[tone]); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

const wave = (u: number) => 0.5 + 0.3 * Math.sin(u * TAU);
/** 진영마다 다른 테두리 무늬. 0번 색이 바탕, 1번 색이 무늬다. */
export const CELLS = {
  /** 너울: 물결 */
  neoul: Array.from({ length: 6 }, (_, i) => [i / 6, (i + 1) / 6]).flatMap(([u, w]) => [[1, u, 0, w, 0, w, wave(w), u, wave(u)], [0, u, wave(u), w, wave(w), w, 1, u, 1]]),
  /** 모루: 계단 */
  moru: [[1, 0, 0, 0.5, 0, 0.5, 0.75, 0, 0.75], [0, 0, 0.75, 0.5, 0.75, 0.5, 1, 0, 1], [1, 0.5, 0, 1, 0, 1, 0.3, 0.5, 0.3], [0, 0.5, 0.3, 1, 0.3, 1, 1, 0.5, 1]],
  /** 이랑: 세모 */
  irang: [[1, 0.04, 0.1, 0.96, 0.1, 0.5, 0.92], [0, 0, 0, 1, 0, 1, 0.1, 0, 0.1], [0, 0, 0.1, 0.04, 0.1, 0.5, 0.92, 0.5, 1, 0, 1], [0, 1, 0.1, 1, 1, 0.5, 1, 0.5, 0.92, 0.96, 0.1]],
  /** 서리: 마름모 */
  seori: [[1, 0.5, 0.08, 0.92, 0.5, 0.5, 0.92, 0.08, 0.5], [0, 0, 0, 0.5, 0, 0.5, 0.08, 0.08, 0.5, 0, 0.5], [0, 0.5, 0, 1, 0, 1, 0.5, 0.92, 0.5, 0.5, 0.08], [0, 1, 0.5, 1, 1, 0.5, 1, 0.5, 0.92, 0.92, 0.5], [0, 0, 0.5, 0.08, 0.5, 0.5, 0.92, 0.5, 1, 0, 1]],
  /** 민무늬 */
  plain: [[0, 0, 0, 1, 0, 1, 1, 0, 1]],
  /** 아래로 뾰족한 이. 해진 밑단이나 술에 쓴다 */
  teeth: [[0, 0, 1, 0.5, 0, 1, 1]],
} satisfies Record<string, Cell>;
