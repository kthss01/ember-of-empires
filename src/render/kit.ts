import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** 도형을 조합해 모델 하나를 만드는 도구. 색은 꼭짓점에 저장한다. */
export function paint(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, smooth = false): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const c = new THREE.Color(color), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (!smooth) g.computeVertexNormals();
  return g;
}
export const merge = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts)!;

export type P2 = [number, number];
export type P3 = [number, number, number];

export class Kit {
  private solid: THREE.BufferGeometry[] = [];
  private light: THREE.BufferGeometry[] = [];
  private stack = [new THREE.Matrix4()];
  private n = 0;

  /** smooth면 둥근 면을 매끈하게 남긴다. 사람처럼 가까이서 보는 모델에 쓴다. */
  constructor(private smooth = false) {}

  /** 부품마다 밝기를 조금씩 달리해 손으로 쌓은 느낌을 낸다. */
  add(geo: THREE.BufferGeometry, color: string, glow = false): this {
    const c = new THREE.Color(color);
    if (!glow) c.offsetHSL(0, 0, (((this.n++ * 7919) % 13) / 13 - 0.5) * 0.035);
    (glow ? this.light : this.solid).push(paint(geo, c, this.smooth).applyMatrix4(this.stack[this.stack.length - 1]));
    return this;
  }
  /** 안에서 만든 부품을 함께 옮기고 돌린다. */
  at(x: number, y: number, z: number, ry: number, make: () => void): this {
    const m = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z);
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m));
    make();
    this.stack.pop();
    return this;
  }
  box(w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0, ry = 0): this {
    return this.add(new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y + h / 2, z), color);
  }
  /** 위로 갈수록 좁아지는 돌벽 */
  batter(w: number, h: number, d: number, inset: number, color: string, x = 0, y = 0, z = 0): this {
    const g = new THREE.BoxGeometry(w, h, d), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) - Math.sign(p.getX(i)) * inset); p.setZ(i, p.getZ(i) - Math.sign(p.getZ(i)) * inset); }
    return this.add(g.translate(x, y + h / 2, z), color);
  }
  cyl(rt: number, rb: number, h: number, seg: number, color: string, x = 0, y = 0, z = 0): this {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg).translate(x, y + h / 2, z), color);
  }
  ball(r: number, color: string, x: number, y: number, z: number, sy = 1): this {
    return this.add(new THREE.IcosahedronGeometry(r, 1).scale(1, sy, 1).translate(x, y, z), color);
  }
  beam(a: P3, b: P3, t: number, color: string): this {
    const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    return this.add(new THREE.BoxGeometry(t, d.length(), t).applyQuaternion(q).translate(...va.add(vb).multiplyScalar(0.5).toArray()), color);
  }
  column(x: number, z: number, y: number, h: number, r: number, color: string, cap: string): this {
    this.cyl(r * 0.82, r, h, 8, color, x, y, z);
    this.box(r * 2.7, h * 0.07, r * 2.7, cap, x, y, z);
    return this.box(r * 2.9, h * 0.08, r * 2.9, cap, x, y + h * 0.92, z);
  }
  /** z+ 방향으로 내려가는 계단 */
  stairs(w: number, h: number, depth: number, steps: number, color: string, x: number, z: number): this {
    for (let i = 0; i < steps; i++) this.box(w, (h * (steps - i)) / steps, depth / steps, color, x, 0, z + (depth * (i + 0.5)) / steps);
    return this;
  }
  window(x: number, y: number, z: number, w: number, h: number, frame: string, ry = 0): this {
    return this.at(x, y, z, ry, () => {
      this.box(w + 0.16, h + 0.16, 0.08, frame, 0, -0.08, 0);
      this.add(new THREE.BoxGeometry(w, h, 0.06).translate(0, h / 2, 0.04), '#ffce7a', true);
      this.box(0.05, h, 0.06, frame, 0, 0, 0.07);
      this.box(w + 0.3, 0.07, 0.2, frame, 0, -0.1, 0.05);
    });
  }
  door(x: number, y: number, z: number, w: number, h: number, frame: string, leaf: string, ry = 0): this {
    return this.at(x, y, z, ry, () => {
      this.box(w + 0.3, h + 0.16, 0.16, frame);
      this.box(w * 0.47, h, 0.1, leaf, -w * 0.245, 0, 0.08); this.box(w * 0.47, h, 0.1, leaf, w * 0.245, 0, 0.08);
      this.box(w * 0.94, 0.07, 0.04, '#c99a4a', 0, h * 0.3, 0.14); this.box(w * 0.94, 0.07, 0.04, '#c99a4a', 0, h * 0.72, 0.14);
    });
  }
  banner(x: number, y: number, z: number, h: number, cloth: string, pole: string, mark = '#f4e7c8'): this {
    this.cyl(0.05, 0.07, h, 6, pole, x, y, z);
    this.ball(0.1, '#e0aa4a', x, y + h + 0.05, z);
    this.box(0.86, 0.06, 0.06, pole, x + 0.4, y + h - 0.2, z);
    this.box(0.7, h * 0.42, 0.04, cloth, x + 0.44, y + h * 0.58 - 0.2, z);
    this.box(0.7, 0.1, 0.05, mark, x + 0.44, y + h * 0.62 - 0.2, z);
    return this.box(0.22, 0.22, 0.06, mark, x + 0.44, y + h * 0.78 - 0.2, z);
  }
  brazier(x: number, y: number, z: number, s: number, stone: string): this {
    this.cyl(0.16 * s, 0.3 * s, 0.6 * s, 7, stone, x, y, z).cyl(0.5 * s, 0.28 * s, 0.3 * s, 9, '#4d4540', x, y + 0.6 * s, z);
    this.add(new THREE.ConeGeometry(0.36 * s, 1.05 * s, 7).translate(x, y + 1.32 * s, z), '#ff9a2e', true);
    return this.add(new THREE.ConeGeometry(0.2 * s, 0.7 * s, 6).translate(x + 0.05 * s, y + 1.22 * s, z + 0.12 * s), '#ffe08a', true);
  }
  jar(x: number, y: number, z: number, s: number, color: string, band: string): this {
    this.cyl(0.2 * s, 0.13 * s, 0.2 * s, 8, color, x, y, z).cyl(0.17 * s, 0.24 * s, 0.26 * s, 8, color, x, y + 0.2 * s, z);
    return this.cyl(0.235 * s, 0.235 * s, 0.05 * s, 8, band, x, y + 0.19 * s, z).cyl(0.13 * s, 0.1 * s, 0.08 * s, 8, color, x, y + 0.46 * s, z);
  }
  crate(x: number, y: number, z: number, s: number, color: string, ry = 0): this {
    return this.at(x, y, z, ry, () => {
      this.box(s, s, s, color);
      for (const v of [-0.43, 0.43]) { this.box(s * 0.12, s * 1.03, s * 1.05, '#6d4c30', v * s, 0, 0); this.box(s * 1.05, s * 0.12, s * 1.05, '#6d4c30', 0, (v + 0.44) * s, 0); }
    });
  }

  /**
   * 단면을 z축을 따라 이어 붙인 지붕.
   * half는 용마루에서 처마까지의 [가로 비율, 높이 비율], sweep은 양 끝이 들리는 정도.
   */
  roof(w: number, d: number, h: number, half: P2[], color: string, sweep = 0, segs = 6, y = 0): this {
    const right = [...half].reverse(), poly: P2[] = [...right, ...half.slice(1).map(([a, b]): P2 => [-a, b])];
    const at = (i: number): P3[] => {
      const t = (i / segs) * 2 - 1, lift = sweep * Math.pow(Math.abs(t), 3);
      return poly.map(([px, py]) => [px * (w / 2) * (1 + lift * 0.12), y + py * h + lift * h * (0.35 + 0.65 * Math.max(0, py)), (t * d) / 2]);
    };
    const v: number[] = [], tri = (...p: P3[]) => p.forEach(q => v.push(...q));
    for (let i = 0; i < segs; i++) {
      const b = at(i), f = at(i + 1);
      for (let k = 0; k < b.length; k++) { const m = (k + 1) % b.length; tri(f[k], b[k], b[m]); tri(f[k], b[m], f[m]); }
    }
    for (const [i, front] of [[0, false], [segs, true]] as const) {
      const p = at(i), c: P3 = [0, (p[0][1] + p[half.length - 1][1] * 1) / 2 - h * 0.12, p[0][2]];
      for (let k = 0; k < p.length; k++) { const m = (k + 1) % p.length; if (front) tri(c, p[k], p[m]); else tri(c, p[m], p[k]); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    return this.add(g, color);
  }

  build(): { solid: THREE.BufferGeometry; glow: THREE.BufferGeometry | null } {
    const solid = merge(this.solid.map(g => { if (!g.getAttribute('normal')) g.computeVertexNormals(); return g; }));
    if (this.smooth) return { solid, glow: null };
    // 땅에 가까울수록 살짝 어둡게 해 무게감을 준다.
    const p = solid.getAttribute('position'), c = solid.getAttribute('color');
    for (let i = 0; i < p.count; i++) { const k = 0.78 + 0.22 * Math.min(1, Math.max(0, p.getY(i) / 1.6)); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); }
    return { solid, glow: this.light.length ? merge(this.light) : null };
  }
}
