import * as THREE from 'three';
import { clamp, ease } from './sculpt';

/**
 * 주인공의 뼈대: [이름, 부모, 서 있을 때의 자리]. 앞은 z+, 왼쪽은 x+이고 팔은 내린 자세다.
 * 장비를 붙일 때는 grip(손아귀), back(등), hang(허리춤) 뼈에 모델을 자식으로 넣으면 된다.
 */
export const BONES = [
  ['root', '', 0, 0, 0],
  ['pelvis', 'root', 0, 0.95, 0],
  ['spine', 'pelvis', 0, 1.07, 0],
  ['chest', 'spine', 0, 1.24, 0],
  ['neck', 'chest', 0, 1.46, 0],
  ['head', 'neck', 0, 1.56, 0],
  ['eyeL', 'head', 0.06, 1.704, 0.108], ['eyeR', 'head', -0.06, 1.704, 0.108],
  ['lidL', 'head', 0.06, 1.704, 0.121], ['lidR', 'head', -0.06, 1.704, 0.121],
  ['browL', 'head', 0.06, 1.752, 0.14], ['browR', 'head', -0.06, 1.752, 0.14],
  ['tail0', 'head', 0, 1.65, -0.17], ['tail1', 'tail0', 0, 1.53, -0.25],
  ['shoulderL', 'chest', 0.12, 1.4, 0], ['upperArmL', 'shoulderL', 0.262, 1.36, 0], ['foreArmL', 'upperArmL', 0.262, 1.11, 0],
  ['handL', 'foreArmL', 0.262, 0.87, 0], ['fingersL', 'handL', 0.262, 0.8, 0], ['gripL', 'handL', 0.228, 0.822, 0],
  ['shoulderR', 'chest', -0.12, 1.4, 0], ['upperArmR', 'shoulderR', -0.262, 1.36, 0], ['foreArmR', 'upperArmR', -0.262, 1.11, 0],
  ['handR', 'foreArmR', -0.262, 0.87, 0], ['fingersR', 'handR', -0.262, 0.8, 0], ['gripR', 'handR', -0.228, 0.822, 0],
  ['thighL', 'pelvis', 0.105, 0.95, 0], ['shinL', 'thighL', 0.105, 0.5, 0], ['footL', 'shinL', 0.105, 0.1, 0], ['toeL', 'footL', 0.105, 0.03, 0.1],
  ['thighR', 'pelvis', -0.105, 0.95, 0], ['shinR', 'thighR', -0.105, 0.5, 0], ['footR', 'shinR', -0.105, 0.1, 0], ['toeR', 'footR', -0.105, 0.03, 0.1],
  ['skirtF', 'pelvis', 0, 0.97, 0], ['skirtB', 'pelvis', 0, 0.97, 0],
  ['cape0', 'chest', 0, 1.43, -0.12], ['cape1', 'cape0', 0, 1.16, -0.17], ['cape2', 'cape1', 0, 0.88, -0.2], ['cape3', 'cape2', 0, 0.62, -0.22],
  ['back', 'chest', 0, 1.25, -0.17],
  ['hangL', 'pelvis', 0.17, 0.955, -0.115], ['hangR', 'pelvis', -0.17, 0.955, -0.115],
] as const;

export type BoneName = (typeof BONES)[number][0];
export type Side = 'L' | 'R';
export const BONE_COUNT = BONES.length;
export const BONE_INDEX = Object.fromEntries(BONES.map((b, i) => [b[0], i])) as Record<BoneName, number>;
/** 서 있을 때 뼈의 자리 */
export const REST = Object.fromEntries(BONES.map(b => [b[0], new THREE.Vector3(b[2], b[3], b[4])])) as Record<BoneName, THREE.Vector3>;

export interface Rig { root: THREE.Bone; list: THREE.Bone[]; by: Record<BoneName, THREE.Bone>; skeleton: THREE.Skeleton }

export function makeRig(): Rig {
  const list = BONES.map(([name]) => { const b = new THREE.Bone(); b.name = name; return b; });
  BONES.forEach(([name, parent], i) => {
    list[i].position.copy(REST[name]);
    if (parent) { list[i].position.sub(REST[parent]); list[BONE_INDEX[parent]].add(list[i]); }
  });
  list[0].updateMatrixWorld(true);
  const by = Object.fromEntries(list.map(b => [b.name, b])) as Record<BoneName, THREE.Bone>;
  return { root: list[0], list, by, skeleton: new THREE.Skeleton(list) };
}

/** 재질 묶음: 천과 살, 쇠붙이, 스스로 빛나는 것 */
export const SOFT = 0, METAL = 1, GLOW = 2;
export type Weights = [BoneName, number][];
/** 꼭짓점이 따라갈 뼈. 함수면 자리에 따라 여러 뼈에 나눠 붙인다. */
export type Bind = BoneName | ((p: THREE.Vector3) => Weights);
/** 색. null이면 도형이 가진 색을 쓴다. */
export type Paint = string | null | ((p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color) => unknown);

/** 위에서 아래로 내려가며 뼈가 바뀐다. 각 단은 [뼈, 바뀌는 높이, 섞이는 폭] */
export function ramp(first: BoneName, ...stops: [BoneName, number, number][]): Bind {
  return p => {
    const out: Weights = [];
    let above = 1;
    stops.forEach(([, y, soft], i) => {
      const t = ease(p.y, y + soft, y - soft);
      out.push([i ? stops[i - 1][0] : first, Math.max(0, above - t)]);
      above = Math.min(above, t);
    });
    out.push([stops[stops.length - 1][0], above]);
    return out;
  };
}
export const TORSO = ramp('head', ['neck', 1.56, 0.03], ['chest', 1.46, 0.04], ['spine', 1.24, 0.08], ['pelvis', 1.07, 0.06]);
export const armBind = (s: Side): Bind => ramp(`upperArm${s}`, [`foreArm${s}`, 1.11, 0.045], [`hand${s}`, 0.868, 0.018]);
export const legBind = (s: Side): Bind => ramp(`thigh${s}`, [`shin${s}`, 0.5, 0.055], [`foot${s}`, 0.1, 0.03]);
/** 허리에서는 골반을 따르고 아래로 갈수록 앞자락과 뒷자락이 따로 움직인다. */
export const skirtBind = (top: number, free = 0.2): Bind => p => {
  const t = ease(p.y, top, top - free), f = ease(p.z, -0.07, 0.07);
  return [['pelvis', 1 - t], ['skirtF', t * f], ['skirtB', t * (1 - f)]];
};
/** 어깨에 걸쳐 등 뒤로 늘어지는 망토 */
export const CAPE = ramp('chest', ['cape0', 1.4, 0.04], ['cape1', 1.16, 0.09], ['cape2', 0.88, 0.09], ['cape3', 0.62, 0.09]);

/** 색을 칠하되 f가 클수록 그늘진 색(deep)으로 바꾼다. */
export function shaded(hex: string, f: (p: THREE.Vector3, n: THREE.Vector3) => number, deep?: string): Paint {
  const base = new THREE.Color(hex), dark = deep ? new THREE.Color(deep) : base.clone().multiplyScalar(0.55);
  return (p, n, out) => out.copy(base).lerp(dark, clamp(f(p, n), 0, 1));
}
/** 두 색을 섞은 색 */
export const blend = (a: string, b: string, t: number) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();

interface Part { pos: ArrayLike<number>; nor: ArrayLike<number>; col: Float32Array; si: Uint16Array; sw: Float32Array; idx: ArrayLike<number> | null; n: number }

/** 뼈를 따라 움직이는 모델을 조각조각 모아 하나로 만든다. */
export class SkinKit {
  private parts: Part[][] = [[], [], []];
  private stack = [new THREE.Matrix4()];
  private p = new THREE.Vector3();
  private q = new THREE.Vector3();
  private c = new THREE.Color();

  /** 안에서 만든 조각을 함께 옮긴다. */
  place(m: THREE.Matrix4, make: () => void): this {
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m));
    make();
    this.stack.pop();
    return this;
  }
  at(x: number, y: number, z: number, make: () => void, rx = 0, ry = 0, rz = 0, s = 1): this {
    return this.place(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(s, s, s)), make);
  }

  add(geo: THREE.BufferGeometry, paint: Paint, bind: Bind, mat = SOFT): this {
    if (!geo.getAttribute('normal')) geo.computeVertexNormals();
    if (this.stack.length > 1) geo.applyMatrix4(this.stack[this.stack.length - 1]);
    const pos = geo.getAttribute('position'), nor = geo.getAttribute('normal'), own = geo.getAttribute('color'), n = pos.count;
    const col = new Float32Array(n * 3), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    const fixed = typeof paint === 'string' ? new THREE.Color(paint) : null, { p, q, c } = this;
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(pos, i); q.fromBufferAttribute(nor, i);
      if (fixed) c.copy(fixed); else if (typeof paint === 'function') paint(p, q, c); else c.fromBufferAttribute(own, i);
      c.toArray(col, i * 3);
      if (typeof bind === 'string') { si[i * 4] = BONE_INDEX[bind]; sw[i * 4] = 1; continue; }
      const w = bind(p).filter(x => x[1] > 0.002).sort((a, b) => b[1] - a[1]).slice(0, 4);
      let sum = 0;
      for (const x of w) sum += x[1];
      w.forEach((x, k) => { si[i * 4 + k] = BONE_INDEX[x[0]]; sw[i * 4 + k] = x[1] / sum; });
    }
    this.parts[mat].push({ pos: pos.array, nor: nor.array, col, si, sw, idx: geo.index ? geo.index.array : null, n });
    return this;
  }

  build(): THREE.BufferGeometry {
    const all = this.parts.flat(), total = all.reduce((s, x) => s + x.n, 0), tris = all.reduce((s, x) => s + (x.idx ? x.idx.length : x.n), 0);
    const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
    const si = new Uint16Array(total * 4), sw = new Float32Array(total * 4), idx = total > 65535 ? new Uint32Array(tris) : new Uint16Array(tris);
    const g = new THREE.BufferGeometry();
    let v = 0, t = 0;
    this.parts.forEach((list, mat) => {
      const from = t;
      for (const x of list) {
        pos.set(x.pos, v * 3); nor.set(x.nor, v * 3); col.set(x.col, v * 3); si.set(x.si, v * 4); sw.set(x.sw, v * 4);
        if (x.idx) for (let i = 0; i < x.idx.length; i++) idx[t++] = x.idx[i] + v; else for (let i = 0; i < x.n; i++) idx[t++] = v + i;
        v += x.n;
      }
      if (t > from) g.addGroup(from, t - from, mat);
    });
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}
