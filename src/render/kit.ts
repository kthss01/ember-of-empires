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

/**
 * 건물에 붙는 움직임이 나는 자리(모델의 좌표). 그리는 쪽(life.ts)이 다 지은 건물에서만 켠다.
 * smoke 굴뚝의 연기, thick 벼림터의 짙은 연기, thin 지붕 꼭대기에서 가늘게 오르는 연기, steam 솥의 흰 김,
 * fire 불의 빛무리와 불티(불꽃을 만들면 저절로 생긴다), ember 화로 아가리의 붉은 빛무리. size는 줄기의 굵기나 불의 크기다(1이 보통).
 */
export type SpotKind = 'smoke' | 'thick' | 'thin' | 'steam' | 'fire' | 'ember';
export interface Spot { kind: SpotKind; x: number; y: number; z: number; size: number }
/** 빛나는 부품의 갈래: steady 늘 같은 빛, fire 일렁이는 불꽃, lamp 낮에는 어둡고 해가 지면 켜지는 창과 등불, ember 숨 쉬듯 밝아졌다 어두워지는 화로 */
export const GLOW = { steady: 0, fire: 1, lamp: 2, ember: 3 } as const;
/** 천이 움직이는 꼴: hang 매인 변에서 드리워 앞뒤로 흔들린다, wall 벽에 드리워 바깥으로만 들썩인다, fly 깃대에 매여 바람 부는 쪽으로 나부낀다, tent 양 끝이 매여 가운데가 부푼다 */
export type ClothKind = 'hang' | 'wall' | 'fly' | 'tent';
/** sway 속성에 적는 값의 눈금(정수 16비트를 -1~1로 읽는다): 움직이는 거리 2m, 깃대에서의 거리 16m, 물결의 늦음 64 */
export const SWAY = { reach: 2, far: 16, late: 64 } as const;

export class Kit {
  private solid: THREE.BufferGeometry[] = [];
  private light: THREE.BufferGeometry[] = [];
  private stack = [new THREE.Matrix4()];
  private n = 0;
  /** solid 부품마다의 짓는 차례(단계 × 4 + 단계 안의 순서)와 덩이 번호. stage()를 한 번도 부르지 않으면 쓰지 않는다. */
  private marks: number[] = [];
  private lumps: number[] = [];
  private cur = -1;
  private sub = 0;
  private depth = 0;
  private lump = 0;
  /** 움직임이 나는 자리와, 빛나는 부품에 갈래를 적는지(alive), 지금 적을 갈래와 물결의 늦음(-1이면 부품마다 다르게) */
  private spots: Spot[] = [];
  private tag = false;
  private kind: number = GLOW.lamp;
  private late = -1;
  private waves = 0;

  /** smooth면 둥근 면을 매끈하게 남긴다. 사람처럼 가까이서 보는 모델에 쓴다. */
  constructor(private smooth = false) {}

  /** 부품마다 밝기를 조금씩 달리해 손으로 쌓은 느낌을 낸다. */
  add(geo: THREE.BufferGeometry, color: string, glow = false): this {
    const c = new THREE.Color(color);
    if (!glow) c.offsetHSL(0, 0, (((this.n++ * 7919) % 13) / 13 - 0.5) * 0.035);
    const g = paint(geo, c, this.smooth);
    if (glow && this.tag) this.mark(g);
    (glow ? this.light : this.solid).push(g.applyMatrix4(this.stack[this.stack.length - 1]));
    if (!glow) { this.marks.push(Math.max(0, this.cur) * 4 + this.sub); this.lumps.push(this.depth ? this.lump : ++this.lump); }
    return this;
  }

  // ---------- 살아 있는 건물: 연기와 불빛, 천 ----------

  /**
   * 이 뒤로 만드는 빛나는 부품에 갈래를 적는다(lit 속성). 불꽃(flame, brazier)은 일렁이고 빛무리가 생기며, 나머지 빛(창, 등불, 문틈)은 해가 지면 켜진다.
   * 건물 모델이 맨 처음에 한 번 부른다. 부르지 않으면 지금까지와 똑같은 모델이 나온다.
   */
  alive(): this { this.tag = true; return this; }
  /** 빛나는 부품의 꼭짓점마다 [갈래, 불꽃 밑에서의 높이(m), 물결의 늦음 0~1]을 적는다. */
  private mark(g: THREE.BufferGeometry): void {
    const p = g.getAttribute('position'), a = new Float32Array(p.count * 3), late = this.late >= 0 ? this.late : (this.light.length * 0.618) % 1, fire = this.kind === GLOW.fire;
    let low = Infinity;
    if (fire) for (let i = 0; i < p.count; i++) low = Math.min(low, p.getY(i));
    for (let i = 0; i < p.count; i++) { a[i * 3] = this.kind; a[i * 3 + 1] = fire ? p.getY(i) - low : 0; a[i * 3 + 2] = late; }
    g.setAttribute('lit', new THREE.BufferAttribute(a, 3));
  }
  /** 안에서 만든 빛나는 부품을 한 갈래(GLOW)로 적고, 함께 일렁이게 한다. alive()를 부른 모델에서만 뜻이 있다. */
  glowAs(kind: number, make: () => void): this {
    const kept = this.kind, late = this.late;
    this.kind = kind; this.late = (++this.waves * 0.618) % 1;
    make();
    this.kind = kept; this.late = late;
    return this;
  }
  /** 움직임이 나는 자리를 적는다(지금의 옮김과 돌림을 따른다). build()가 life로 돌려준다. */
  spot(kind: SpotKind, x: number, y: number, z: number, size = 1): this {
    const p = new THREE.Vector3(x, y, z).applyMatrix4(this.stack[this.stack.length - 1]);
    this.spots.push({ kind, x: p.x, y: p.y, z: p.z, size });
    return this;
  }
  /**
   * 바람에 움직이는 천 한 장(앞뒤 두 면). a에서 u만큼이 매인 변이고, 거기서 v만큼 풀려 나간다. 앞면은 v × u 쪽을 본다.
   * colors가 여럿이면 v를 따라 띠로 나눈다. cuts는 띠가 바뀌는 자리(0~1. 띠 수보다 하나 적다)이고, 없으면 같은 너비로 나눈다.
   * kind는 움직이는 꼴(ClothKind), amp는 흔들림의 배율이다. 깃발(fly)은 v가 누워 있어야 한다.
   * 움직임은 sway 속성에 적혀 있어, 그것을 읽는 재질(life.ts)로 그릴 때만 움직인다. 다른 재질로는 가만히 있는 천이다.
   */
  cloth(a: P3, u: P3, v: P3, colors: string | string[], kind: ClothKind = 'hang', amp = 1, cuts?: number[]): this {
    const bands = Array.isArray(colors) ? colors : [colors], nb = bands.length, edge = (j: number) => (j <= 0 ? 0 : j >= nb ? 1 : cuts ? cuts[j - 1] : j / nb);
    const A = new THREE.Vector3(...a), U = new THREE.Vector3(...u), V = new THREE.Vector3(...v), len = V.length(), wide = U.length(), turn = new THREE.Matrix4().extractRotation(this.stack[this.stack.length - 1]);
    const N = new THREE.Vector3().crossVectors(V, U).normalize().applyMatrix4(turn), fly = new THREE.Vector3(V.x, 0, V.z).normalize().applyMatrix4(turn), rest = Math.atan2(fly.z, fly.x);
    // 긴 천은 물결이 보이게 풀린 쪽으로 서너 칸, 넓은 천은 옆으로도 나눈다.
    const rows = len < 0.6 ? 1 : kind === 'fly' || kind === 'tent' ? 4 : 3, cols = kind === 'fly' ? 1 : Math.max(1, Math.round(wide / 2.6));
    const seed = (++this.waves * 0.618) % 1, q = (n: number) => Math.round(Math.max(-1, Math.min(1, n)) * 32767);
    /** 천 위의 한 점(s는 매인 변을 따라, t는 풀린 쪽으로 0~1)과 그 점의 움직임 */
    const point = (s: number, t: number, pos: number[], sway: number[]) => {
      pos.push(A.x + U.x * s + V.x * t, A.y + U.y * s + V.y * t, A.z + U.z * s + V.z * t);
      if (kind === 'fly') { sway.push(q(rest / Math.PI), q((len * t) / SWAY.far), q(s), -Math.max(1, q((seed * 6 + t * 4.4 + s * 1.1) / SWAY.late))); return; }
      // 풀린 끝으로 갈수록 크게, 천막은 가운데가 가장 크게 움직인다.
      const f = kind === 'tent' ? Math.sin(Math.PI * t) : t ** 1.3, reach = ((kind === 'tent' ? 0.07 : kind === 'wall' ? 0.1 : 0.13) * len * f * amp) / SWAY.reach;
      // 물결의 늦음은 0~0.5에 담는다. 벽에 드리운 천은 0.5를 더해 바깥으로만 움직이게 한다.
      sway.push(q(N.x * reach), q(N.y * reach), q(N.z * reach), q(Math.min(0.499, (seed * 6 + t * 2.2 + s * wide * 0.8) / SWAY.late) + (kind === 'wall' ? 0.5 : 0)));
    };
    return this.piece(() => bands.forEach((color, j) => {
      const pos: number[] = [], sway: number[] = [], t0 = edge(j), t1 = edge(j + 1), n = Math.max(1, Math.round((t1 - t0) * rows));
      for (let i = 0; i < n; i++) for (let m = 0; m < cols; m++) {
        const ta = t0 + ((t1 - t0) * i) / n, tb = t0 + ((t1 - t0) * (i + 1)) / n, sa = m / cols, sb = (m + 1) / cols;
        for (const [s, t] of [[sa, ta], [sb, tb], [sb, ta], [sa, ta], [sa, tb], [sb, tb], [sa, ta], [sb, ta], [sb, tb], [sa, ta], [sb, tb], [sa, tb]]) point(s, t, pos, sway);
      }
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.userData.sway = Int16Array.from(sway);
      this.add(g, color);
    }));
  }

  // ---------- 짓는 차례 ----------

  /**
   * 이 뒤에 더하는 모양이 속할 짓는 단계: 0 터(단, 주춧돌, 바닥), 1 뼈대(기둥, 들보), 2 벽(벽, 문틀, 창), 3 지붕과 마무리.
   * sub(0~3)는 그 단계 안의 순서다: 서까래 0, 지붕면 1, 용마루와 가슴막이 2, 깃발과 소품 3처럼 쓴다.
   * 한 번이라도 부르면 build()가 solid를 세워지는 차례로 늘어놓고 steps를 함께 돌려준다.
   */
  stage(n: number, sub = 0): this { this.cur = Math.max(0, Math.min(3, Math.round(n))); this.sub = Math.max(0, Math.min(3, Math.round(sub))); return this; }
  /** 안에서 만든 모양을 짓는 차례에서 한 덩이로 친다(기둥과 그 머리, 창과 창틀). */
  piece(make: () => void): this {
    if (this.depth++ === 0) this.lump++;
    make();
    this.depth--;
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
    if (this.tag) this.spot('fire', x, y + 1.2 * s, z, s);
    return this.glowAs(GLOW.fire, () => {
      this.add(new THREE.ConeGeometry(0.36 * s, 1.05 * s, 7).translate(x, y + 1.32 * s, z), '#ff9a2e', true);
      this.add(new THREE.ConeGeometry(0.2 * s, 0.7 * s, 6).translate(x + 0.05 * s, y + 1.22 * s, z + 0.12 * s), '#ffe08a', true);
    });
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
    if (this.tag) this.spot('fire', x, y + 0.4 * s, z, s);
    return this.glowAs(GLOW.fire, () => { this.cone(0.34 * s, 1 * s, 6, '#ff9a2e', x, y, z, true).cone(0.19 * s, 0.66 * s, 5, '#ffe08a', x + 0.05 * s, y, z + 0.1 * s, true); });
  }

  /** 네모 한 장. 꼭짓점은 보는 쪽에서 시계 반대 방향으로 적는다. */
  quad(a: P3, b: P3, c: P3, d: P3, color: string, glow = false): this {
    return this.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)), color, glow);
  }
  /** 볼록한 밑그림([x, z]. +x, +z, -x, -z의 차례로 돈다)을 h만큼 세운 기둥. 밑면은 없고, inset만큼 위가 좁아진다. */
  prism(pts: P2[], h: number, color: string, x = 0, y = 0, z = 0, top = true, inset = 0): this {
    const n = pts.length, v: number[] = [], cx = pts.reduce((s, p) => s + p[0], 0) / n, cz = pts.reduce((s, p) => s + p[1], 0) / n;
    const up = pts.map(([px, pz]): P2 => { const l = Math.hypot(px - cx, pz - cz) || 1; return [px - ((px - cx) / l) * inset, pz - ((pz - cz) / l) * inset]; });
    const put = (p: P2, yy: number) => v.push(p[0] + x, yy, p[1] + z);
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; put(pts[i], y); put(up[j], y + h); put(pts[j], y); put(pts[i], y); put(up[i], y + h); put(up[j], y + h); }
    if (top) for (let i = 1; i < n - 1; i++) { put(up[0], y + h); put(up[i + 1], y + h); put(up[i], y + h); }
    return this.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)), color);
  }
  /** 네 모서리를 cut만큼 깎은 네모 덩어리. 밑면은 없다. */
  slab(w: number, h: number, d: number, cut: number, color: string, x = 0, y = 0, z = 0, inset = 0): this {
    const a = w / 2, b = d / 2, c = Math.min(cut, a * 0.45, b * 0.45);
    return this.prism([[a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c], [-a + c, -b], [a - c, -b], [a, -b + c]], h, color, x, y, z, true, inset);
  }
  /** z+ 쪽으로 내려가는 계단. 디딤판과 챌판과 옆면만 만든다. (x, y + h, z)가 맨 윗단의 안쪽 끝이다. */
  flight(w: number, h: number, run: number, steps: number, color: string, x = 0, y = 0, z = 0): this {
    const v: number[] = [], a = w / 2, n = Math.max(1, Math.round(steps));
    const quad = (p: P3, q: P3, r: P3, s: P3) => { for (const t of [p, q, r, p, r, s]) v.push(t[0] + x, t[1] + y, t[2] + z); };
    for (let i = 0; i < n; i++) {
      const top = (h * (n - i)) / n, low = (h * (n - i - 1)) / n, z0 = (run * i) / n, z1 = (run * (i + 1)) / n;
      quad([-a, top, z0], [-a, top, z1], [a, top, z1], [a, top, z0]);
      quad([-a, low, z1], [a, low, z1], [a, top, z1], [-a, top, z1]);
      quad([a, 0, z1], [a, 0, z0], [a, top, z0], [a, top, z1]);
      quad([-a, 0, z0], [-a, 0, z1], [-a, top, z1], [-a, top, z0]);
    }
    return this.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)), color);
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

  /**
   * 부품을 세워지는 차례로 늘어놓는다: 단계 순(단계 안에서는 sub 순), 그 안에서는 아래에서 위로, 같은 높이면 앞(z+)에서 한 바퀴 도는 차례.
   * 덩이가 max개를 넘으면 차례가 이웃한 것끼리 묶는다.
   */
  private order(max = 40): { parts: THREE.BufferGeometry[]; ends: Uint32Array; stage: Uint8Array } {
    interface Lump { mark: number; band: number; turn: number; first: number; parts: THREE.BufferGeometry[]; verts: number; weight: number }
    const byId = new Map<number, Lump & { lo: number; x0: number; x1: number; z0: number; z1: number }>();
    this.solid.forEach((g, i) => {
      if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox!, id = this.lumps[i];
      let l = byId.get(id);
      if (!l) byId.set(id, (l = { mark: this.marks[i], band: 0, turn: 0, first: i, parts: [], verts: 0, weight: 0, lo: Infinity, x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity }));
      l.parts.push(g); l.verts += g.getAttribute('position').count;
      l.lo = Math.min(l.lo, b.min.y); l.x0 = Math.min(l.x0, b.min.x); l.x1 = Math.max(l.x1, b.max.x); l.z0 = Math.min(l.z0, b.min.z); l.z1 = Math.max(l.z1, b.max.z);
      l.weight += Math.sqrt((b.max.x - b.min.x) * (b.max.y - b.min.y) + (b.max.z - b.min.z) * (b.max.y - b.min.y) + (b.max.x - b.min.x) * (b.max.z - b.min.z)) + 0.2;
    });
    const all = [...byId.values()];
    for (const l of all) {
      const cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2;
      l.band = Math.round(l.lo / 0.3);
      l.turn = Math.abs(cx) + Math.abs(cz) < 0.05 ? 0 : (Math.atan2(cx, cz) + Math.PI * 2) % (Math.PI * 2);
    }
    all.sort((a, b) => a.mark - b.mark || a.band - b.band || a.turn - b.turn || a.first - b.first);
    // 단계마다 몫을 나눈다. 덩이가 있는 단계는 적어도 하나, 많아도 덩이 수만큼.
    const stages = [0, 1, 2, 3].map(s => all.filter(l => l.mark >> 2 === s)), quota = stages.map(l => l.length);
    if (all.length > max) {
      const want = stages.map(l => (l.length * max) / all.length);
      for (let s = 0; s < 4; s++) quota[s] = stages[s].length ? Math.max(1, Math.min(stages[s].length, Math.floor(want[s]))) : 0;
      for (let left = max - quota.reduce((a, b) => a + b, 0); left > 0; left--) {
        let pick = -1;
        for (let s = 0; s < 4; s++) if (quota[s] < stages[s].length && (pick < 0 || want[s] - quota[s] > want[pick] - quota[pick])) pick = s;
        if (pick < 0) break;
        quota[pick]++;
      }
    }
    const parts: THREE.BufferGeometry[] = [], ends: number[] = [], stage: number[] = [];
    let verts = 0;
    for (let s = 0; s < 4; s++) {
      const list = stages[s], q = quota[s], total = list.reduce((n, l) => n + l.weight, 0);
      let run = 0, made = 0;
      list.forEach((l, i) => {
        parts.push(...l.parts); verts += l.verts; run += l.weight;
        const left = list.length - i - 1;
        // 무게가 몫만큼 찼거나, 남은 덩이가 남은 조각 수와 같아지면 끊는다.
        if (left === 0 || (made < q - 1 && (run >= (total * (made + 1)) / q - 1e-9 || left === q - made - 1))) { ends.push(verts); stage.push(s); made++; }
      });
    }
    return { parts, ends: Uint32Array.from(ends), stage: Uint8Array.from(stage) };
  }

  /** life는 움직임이 나는 자리(spot으로 적은 것). 천(cloth)이 있으면 solid에 sway 속성이, alive()를 불렀으면 glow에 lit 속성이 붙는다. */
  build(): { solid: THREE.BufferGeometry; glow: THREE.BufferGeometry | null; steps?: { ends: Uint32Array; stage: Uint8Array }; life?: Spot[] } {
    const plan = this.cur >= 0 && !this.smooth && this.solid.length ? this.order() : null, parts = plan ? plan.parts : this.solid;
    const solid = merge(parts.map(g => { if (!g.getAttribute('normal')) g.computeVertexNormals(); return g; }));
    if (this.smooth) return { solid, glow: null };
    if (parts.some(g => g.userData.sway)) { // 천의 움직임을 꼭짓점마다 적는다. 천이 아닌 곳은 0이라 움직이지 않는다.
      const sway = new Int16Array(solid.getAttribute('position').count * 4);
      let at = 0;
      for (const g of parts) { if (g.userData.sway) sway.set(g.userData.sway as Int16Array, at * 4); at += g.getAttribute('position').count; }
      solid.setAttribute('sway', new THREE.BufferAttribute(sway, 4, true));
    }
    // 땅에 가까울수록 살짝 어둡게 해 무게감을 준다.
    const p = solid.getAttribute('position'), c = solid.getAttribute('color');
    for (let i = 0; i < p.count; i++) { const k = 0.78 + 0.22 * Math.min(1, Math.max(0, p.getY(i) / 1.6)); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); }
    const out: ReturnType<Kit['build']> = { solid, glow: this.light.length ? merge(this.light) : null };
    if (plan) out.steps = { ends: plan.ends, stage: plan.stage };
    if (this.spots.length) out.life = this.spots;
    return out;
  }
}
