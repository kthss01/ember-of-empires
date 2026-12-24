import * as THREE from 'three';
import type { Bind, Paint, SkinKit, Weights } from '../rig';
import { ease, TAU, type Cell, type Surface } from '../sculpt';

// 로마 차림을 만들 때 함께 쓰는 작은 도구. 공통 도구(sculpt.ts, heroForm.ts)에 없는 것만 둔다.

/** 격자의 한 점: 가로(u)와 세로(v)가 0~1일 때 겉면 위의 [각도, 높이, 띄움] */
export type At = (u: number, v: number) => [a: number, y: number, lift: number];

/**
 * 겉면 위에 깐 격자. shell과 달리 끝단의 높이와 띄움을 방향마다 다르게 줄 수 있다.
 * 한 바퀴를 다 도는 것은 closed로 이음매를 닫는다. 각도가 커지고 높이가 올라가는 쪽으로 주면 바깥을 본다.
 */
export function sheet(s: Surface, cols: number, rows: number, at: At, closed = false): THREE.BufferGeometry {
  const n = closed ? cols : cols + 1, pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i < n; i++) {
    const [a, y, lift] = at(i / cols, j / rows), p = s(a, y, lift);
    pos.push(p.x, p.y, p.z);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * n + i, b = j * n + ((i + 1) % n), c = a + n, d = b + n;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * 격자 한 줄 위에 박은 무늬. sheet에 준 것과 같은 cols와 at을 주면 그 면에 꼭 붙어서 주름진 자락에서도 묻히지 않는다.
 * 무늬 한 칸은 격자 span칸에 걸치고, 조각 하나는 격자 한 칸을 넘지 않아야 한다.
 */
export function inlay(s: Surface, cols: number, at: At, cell: Cell, colors: string[], span = 1, lift = 0.003): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], col: number[] = [], tones = colors.map(c => new THREE.Color(c));
  const corner = (i: number, v: number) => { const [a, y, l] = at(i / cols, v); return s(a, y, l); };
  const n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), lo = new THREE.Vector3(), hi = new THREE.Vector3();
  for (let i = 0; i < cols; i++) {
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
