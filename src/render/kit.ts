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

  // 아래는 삼각형을 아끼는 부품들이다. 건물처럼 멀리서 여럿을 함께 보는 모델에 쓴다.

  /** 밑면이 없는 원기둥. 땅이나 다른 부품에 얹혀 밑이 보이지 않을 때 쓴다. top이 false면 윗면도 없고, sx와 sz로 타원을 만든다. */
  drum(rt: number, rb: number, h: number, seg: number, color: string, x = 0, y = 0, z = 0, top = true, sx = 1, sz = 1): this {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg), all = g.index!.array, keep: number[] = [];
    for (const part of g.groups) if (part.materialIndex === 0 || (top && part.materialIndex === 1)) for (let i = part.start; i < part.start + part.count; i++) keep.push(all[i]);
    g.setIndex(keep);
    return this.add(g.scale(sx, 1, sz).translate(x, y + h / 2, z), color);
  }
  /** 각진 작은 공(삼각형 20개) */
  bead(r: number, color: string, x: number, y: number, z: number, sy = 1, glow = false): this {
    return this.add(new THREE.IcosahedronGeometry(r, 0).scale(1, sy, 1).translate(x, y, z), color, glow);
  }
  /** 밑면이 없는 뿔. glow면 불꽃처럼 빛난다. */
  cone(r: number, h: number, seg: number, color: string, x = 0, y = 0, z = 0, glow = false): this {
    return this.add(new THREE.ConeGeometry(r, h, seg, 1, true).translate(x, y + h / 2, z), color, glow);
  }
  /** 둥근 지붕(반구). sy로 납작하게 누른다. */
  dome(r: number, color: string, x = 0, y = 0, z = 0, sy = 1, seg = 10, rings = 4): this {
    return this.add(new THREE.SphereGeometry(r, seg, rings, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, sy, 1).translate(x, y, z), color);
  }
  /** 세모 한 장. 꼭짓점은 보는 쪽에서 시계 반대 방향으로 적는다. */
  tri(a: P3, b: P3, c: P3, color: string, glow = false): this {
    return this.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3)), color, glow);
  }
  /** 아래 w×d에서 위 tw×td로 좁아지는 네모 덩어리. 밑면은 없다. td가 0이면 용마루가 x로 뻗은 지붕, tw와 td가 모두 0이면 뿔이 된다. */
  frustum(w: number, d: number, h: number, tw: number, td: number, color: string, x = 0, y = 0, z = 0): this {
    const a = w / 2, b = d / 2, c = tw / 2, e = td / 2, v: number[] = [];
    const low: P3[] = [[-a, 0, b], [a, 0, b], [a, 0, -b], [-a, 0, -b]], high: P3[] = [[-c, h, e], [c, h, e], [c, h, -e], [-c, h, -e]];
    const same = (p: P3, q: P3) => Math.abs(p[0] - q[0]) + Math.abs(p[2] - q[2]) < 1e-6;
    const face = (p: P3, q: P3, r: P3) => { if (!(p[1] === q[1] && same(p, q)) && !(q[1] === r[1] && same(q, r)) && !(p[1] === r[1] && same(p, r))) for (const t of [p, q, r]) v.push(t[0] + x, t[1] + y, t[2] + z); };
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; face(low[i], low[j], high[j]); face(low[i], high[j], high[i]); }
    if (c > 0 && e > 0) { face(high[0], high[1], high[2]); face(high[0], high[2], high[3]); }
    return this.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)), color);
  }
  /** 값싼 창: 틀 하나와 빛나는 판 하나 */
  pane(x: number, y: number, z: number, w: number, h: number, frame: string, ry = 0): this {
    return this.at(x, y, z, ry, () => {
      this.box(w + 0.14, h + 0.14, 0.07, frame, 0, -0.07, 0);
      this.add(new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0.04), '#ffce7a', true);
    });
  }
  /** 위가 둥근 판. 아치 창(glow)이나 아치 문의 어두운 안쪽에 쓴다. 앞은 z+ */
  arch(x: number, y: number, z: number, w: number, h: number, color: string, ry = 0, glow = false): this {
    const g = merge([new THREE.PlaneGeometry(w, h - w / 2).translate(0, (h - w / 2) / 2, 0), new THREE.CircleGeometry(w / 2, 6, 0, Math.PI).translate(0, h - w / 2, 0)]);
    return this.add(g.rotateY(ry).translate(x, y, z), color, glow);
  }
  /** 작은 등불 */
  lamp(x: number, y: number, z: number, s: number, frame: string, light = '#ffd27a'): this {
    this.add(new THREE.BoxGeometry(0.2 * s, 0.26 * s, 0.2 * s).translate(x, y + 0.13 * s, z), light, true);
    return this.box(0.3 * s, 0.05 * s, 0.3 * s, frame, x, y + 0.26 * s, z);
  }
  /** 값싼 깃발: 장대와 천 한 장. 천은 x+ 쪽으로 w만큼 나간다. */
  flag(x: number, y: number, z: number, h: number, cloth: string, pole: string, w = 0.7): this {
    this.drum(0.04, 0.06, h, 5, pole, x, y, z);
    return this.box(w, h * 0.26, 0.04, cloth, x + w / 2 + 0.04, y + h * 0.7, z);
  }
  /** 값싼 항아리 */
  pot(x: number, y: number, z: number, s: number, color: string, band: string): this {
    this.drum(0.23 * s, 0.13 * s, 0.24 * s, 6, color, x, y, z, false).drum(0.12 * s, 0.23 * s, 0.2 * s, 6, color, x, y + 0.24 * s, z);
    return this.drum(0.24 * s, 0.24 * s, 0.05 * s, 6, band, x, y + 0.21 * s, z, false);
  }
  /** 불 한 무더기: 그릇 없이 불꽃만 */
  flame(x: number, y: number, z: number, s: number): this {
    return this.cone(0.34 * s, 1 * s, 6, '#ff9a2e', x, y, z, true).cone(0.19 * s, 0.66 * s, 5, '#ffe08a', x + 0.05 * s, y, z + 0.1 * s, true);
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
