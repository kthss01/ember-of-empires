import * as THREE from 'three';
import { WORLD } from '../sim/config';
import { G, heightOf, sample, WATER, type Land } from '../sim/land';
import type { Clear } from './grass';
import { Kit, type P3 } from './kit';
import { hex, Leaves, rnd, windy } from './leaves';
import { basinAt, heightAt, shownLand } from './terrain';

// 땅의 종류마다 다른 들꽃, 풀숲, 돌, 쓰러진 나무와 길가의 이정표. 보기용이라 길도 화살도 막지 않는다.
// 그래서 몸을 숨길 수 있다고 착각할 만큼 크거나 빽빽한 것은 두지 않는다. 허리 위로 오는 것은 못 건너는 물가의 갈대와 가는 말뚝뿐이다.

/** 이삭이 달린 키 큰 풀숲 */
function tallGrass(root: string, blade: string, grain: string): THREE.BufferGeometry {
  const l = new Leaves(), low = hex(root), high = hex(blade), ear = hex(grain);
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4, r = 0.03 + rnd(i, 2) * 0.13, k = rnd(i, 4);
    l.blade(Math.cos(a) * r, Math.sin(a) * r, 0.38 + k * 0.36, 0.022, a - 1.57, 0.12 + k * 0.24, low, high, 3);
  }
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + 0.4, x = Math.cos(a) * 0.06, z = Math.sin(a) * 0.06, h = 0.74 + rnd(i, 8) * 0.18;
    l.blade(x, z, h, 0.008, a, 0.08, low, high);
    for (let j = 0; j < 5; j++) l.petal(x - Math.sin(a) * 0.075, h * 0.86 + j * 0.032, z + Math.cos(a) * 0.075, j * 2.4, 0.045 - j * 0.004, 0.012, 0.045, ear, ear);
  }
  return l.build();
}
/** 잎과 꽃잎, 꽃술이 있는 들꽃 다섯 송이 */
function flowers(petal: string, tip: string, heart: string, petals: number, spike = false): THREE.BufferGeometry {
  const l = new Leaves(), low = hex('#567a3a'), high = hex('#8fb054'), a0 = hex(petal), a1 = hex(tip), h0 = hex(heart);
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4, r = 0.05 + i * 0.045, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.27 + rnd(i, petals) * 0.17;
    l.blade(x, z, h * 1.12, 0.014, a, 0, low, high, 3).blade(x, z, h * 1.12, 0.014, a + 1.57, 0, low, high, 3);
    for (let j = 0; j < 3; j++) l.blade(x, z, 0.13 + j * 0.025, 0.022, a + j * 2.1, 0.13, low, high);
    if (spike) { for (let j = 0; j < 10; j++) l.petal(x, h * 0.62 + j * 0.022, z, j * 2.4, 0.05 - j * 0.0032, 0.017, 0.018, a0, a1); continue; }
    for (let j = 0; j < petals; j++) l.petal(x, h - 0.012, z, (j / petals) * 6.283 + i, 0.082, 0.029, 0.026, a0, a1);
    for (let j = 0; j < 3; j++) l.petal(x, h - 0.002, z, j * 2.1, 0.03, 0.022, 0.016, h0, h0);
  }
  return l.build();
}
/** 숲 바닥의 고사리. 휘어진 줄기 양쪽으로 작은 잎이 점점 짧아진다. */
function fern(): THREE.BufferGeometry {
  const l = new Leaves(), low = hex('#2f5a2c'), high = hex('#6d9c46');
  for (let i = 0; i < 7; i++) {
    const a = i * 0.898 + rnd(i, 3) * 0.4, long = 0.42 + rnd(i, 5) * 0.2, c = Math.cos(a), s = Math.sin(a);
    for (let j = 1; j <= 5; j++) {
      const t = j / 5, out = long * t, y = 0.05 + 0.42 * Math.sin(t * 2.1) * (0.7 + rnd(i, 7) * 0.4), size = 0.19 * (1.14 - t);
      for (const side of [-1, 1]) l.petal(c * out, y, s * out, a + side * 1.05, size, 0.042, -0.02, low, high);
    }
  }
  return l.build();
}
/** 허리보다 낮은 덤불 */
function shrub(low: string, high: string, dot: string | null): THREE.BufferGeometry {
  const l = new Leaves(), dark = hex(low), light = hex(high);
  for (let i = 0; i < 62; i++) {
    const a = i * 2.4, up = rnd(i, 1), r = Math.sqrt(1 - up * up) * (0.36 + rnd(i, 2) * 0.1), y = 0.08 + up * 0.46, tone = dark.clone().lerp(light, up * 0.8 + rnd(i, 3) * 0.2);
    l.petal(Math.cos(a) * r, y, Math.sin(a) * r, a + rnd(i, 4) - 0.5, 0.19, 0.07, 0.07 + up * 0.05, tone, tone.clone().multiplyScalar(1.15));
    if (dot && i % 6 === 0) { const c = hex(dot); l.petal(Math.cos(a) * (r + 0.1), y + 0.09, Math.sin(a) * (r + 0.1), a, 0.05, 0.03, 0.03, c, c); }
  }
  return l.build();
}
/** 붉은 히스. 가운데 분지에만 자란다. */
function heather(): THREE.BufferGeometry {
  const l = new Leaves(), low = hex('#5f5a38'), high = hex('#8f7a4c'), a0 = hex('#8c3f5c'), a1 = hex('#d98aa0');
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = Math.sqrt(i / 9) * 0.26, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.2 + rnd(i, 4) * 0.16;
    l.blade(x, z, h, 0.016, a, 0.05, low, high);
    for (let j = 0; j < 3; j++) l.petal(x, h * 0.55 + j * 0.05, z, j * 2.1 + i, 0.065, 0.034, 0.03, a0, a1);
  }
  return l.build();
}
/** 메마른 땅의 가시풀 */
function thistle(): THREE.BufferGeometry {
  const l = new Leaves(), low = hex('#6d6a3e'), high = hex('#b8b077'), head = hex('#8e6aa0');
  for (let i = 0; i < 20; i++) l.blade(0, 0, 0.16 + rnd(i, 2) * 0.24, 0.02, i * 2.4, 0.3 + rnd(i, 3) * 0.6, low, high);
  for (let i = 0; i < 3; i++) { const a = i * 2.1, x = Math.cos(a) * 0.07, z = Math.sin(a) * 0.07, h = 0.42 + i * 0.05; l.blade(x, z, h, 0.012, a, 0.02, low, high); for (let j = 0; j < 7; j++) l.petal(x, h * 0.98, z, j * 0.9, 0.05, 0.016, 0.05, head, hex('#c9a5d6')); }
  return l.build();
}
/** 땅에 깔린 낙엽 */
function litter(): THREE.BufferGeometry {
  const l = new Leaves(), tones = ['#8a5a2c', '#a8742f', '#6e4a28', '#b5893f', '#7d6a34'];
  for (let i = 0; i < 24; i++) { const a = i * 2.4, r = Math.sqrt(rnd(i, 1)) * 0.75, c = hex(tones[i % 5]); l.petal(Math.cos(a) * r, 0.045 + rnd(i, 3) * 0.02, Math.sin(a) * r, i * 1.9, 0.12, 0.035, 0.012 + rnd(i, 2) * 0.03, c, c.clone().multiplyScalar(1.25)); }
  return l.build();
}
/** 물가의 갈대와 부들 */
function reeds(): THREE.BufferGeometry {
  const l = new Leaves(), low = hex('#4f6b33'), high = hex('#a9b566'), stem = hex('#7f8a48'), head = hex('#6b4423');
  for (let i = 0; i < 13; i++) { const a = i * 2.4, r = Math.sqrt(i / 13) * 0.32; l.blade(Math.cos(a) * r, Math.sin(a) * r, 0.75 + rnd(i, 1) * 0.6, 0.026, a - 1.57, 0.16 + rnd(i, 2) * 0.3, low, high, 3); }
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7, x = Math.cos(a) * 0.14, z = Math.sin(a) * 0.14, h = 1.15 + rnd(i, 5) * 0.35;
    l.blade(x, z, h, 0.012, a, 0, low, stem, 2);
    for (let j = 0; j < 3; j++) l.quad([x, h * 0.86, z], [x, h * 0.86 + 0.2, z], 0.028, j * 1.05, head);
  }
  return l.build();
}
/** 물에 뜬 연잎 */
function lilies(): THREE.BufferGeometry {
  const l = new Leaves(), pad = hex('#4d8250'), rim = hex('#7fa85a');
  for (const [x, z, r, a] of [[0, 0, 0.26, 0.4], [0.42, 0.12, 0.2, 2], [-0.2, 0.4, 0.22, 4], [0.2, -0.4, 0.16, 5.2]]) l.fan(x, 0.015, z, r, a, pad, rim);
  for (let i = 0; i < 9; i++) l.petal(0.05, 0.05, 0.02, i * 0.7, 0.13 - (i % 2) * 0.03, 0.035, 0.05 + (i % 2) * 0.05, hex('#f3d5de'), hex('#ffffff'));
  return l.build();
}

/** 모서리가 뭉개진 돌 */
function chunk(r: number, seed: number, flat = 0.6, fine = r > 0.35 ? 1 : 0): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, fine), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.2 * Math.sin((x * 5.3) / r + seed) * Math.cos((z * 4.1) / r - seed) + 0.12 * Math.sin((y * 6.1) / r + seed * 2); p.setXYZ(i, x * k * 1.15, y * k * flat, z * k); }
  return g;
}
const solid = (make: (k: Kit) => void): THREE.BufferGeometry => { const k = new Kit(); make(k); return k.build().solid; };
const pebbles = () => solid(k => k.add(chunk(0.17, 3).translate(0, 0.05, 0), '#a9a79c').add(chunk(0.1, 6).translate(0.24, 0.03, 0.1), '#95968f').add(chunk(0.07, 9).translate(-0.18, 0.02, 0.16), '#b4aa94'));
const boulders = () => solid(k => {
  k.add(chunk(0.42, 2, 0.72).translate(0, 0.16, 0), '#9b9384').add(chunk(0.3, 5, 0.8).translate(0.5, 0.1, 0.18), '#a9a08f').add(chunk(0.2, 8).translate(-0.42, 0.06, 0.26), '#8b8478');
  k.add(chunk(0.13, 4).translate(0.18, 0.05, 0.5), '#a49b8a').add(chunk(0.24, 7, 0.25).translate(-0.03, 0.43, -0.03), '#7f8f58');
});
const MOSS = '#6f8a45', BARK = '#6b4f38', WOOD = '#c39a66';
const log = () => solid(k => {
  const lie = (r0: number, r1: number, long: number, x: number, y: number, z: number, ry: number, color: string, seg = 8) => k.add(new THREE.CylinderGeometry(r0, r1, long, seg, 1).rotateZ(Math.PI / 2).rotateY(ry).translate(x, y, z), color);
  lie(0.17, 0.22, 2.5, 0, 0.17, 0, 0, BARK, 9); lie(0.175, 0.175, 0.03, 1.26, 0.17, 0, 0, WOOD, 9); lie(0.21, 0.21, 0.03, -1.26, 0.17, 0, 0, WOOD, 9);
  k.beam([0.5, 0.2, 0], [0.85, 0.42, 0.42], 0.08, BARK).beam([-0.3, 0.2, 0], [-0.5, 0.36, -0.42], 0.07, BARK).beam([0.85, 0.42, 0.42], [1.05, 0.42, 0.7], 0.04, BARK);
  for (const [x, z, s] of [[-0.8, 0.02, 0.24], [-0.35, -0.04, 0.2], [0.3, 0.03, 0.22], [0.95, 0, 0.16]]) k.add(chunk(s, x * 9, 0.32).translate(x, 0.34, z), MOSS);
  for (const [x, y, z, s] of [[-0.62, 0.3, 0.17, 0.07], [-0.5, 0.22, 0.2, 0.055], [0.1, 0.28, 0.19, 0.06]]) k.cyl(s * 0.35, s * 0.45, s, 5, '#efe3c8', x, y - s, z).add(new THREE.ConeGeometry(s, s * 0.7, 7).translate(x, y + s * 0.3, z), '#c8683f');
});
const stump = () => solid(k => {
  k.cyl(0.24, 0.32, 0.36, 9, BARK).cyl(0.225, 0.225, 0.02, 9, WOOD, 0, 0.36, 0).cyl(0.13, 0.13, 0.022, 8, '#a87f4e', 0, 0.362, 0);
  for (let i = 0; i < 5; i++) { const a = i * 1.26 + 0.3; k.beam([Math.cos(a) * 0.22, 0.12, Math.sin(a) * 0.22], [Math.cos(a) * 0.52, -0.03, Math.sin(a) * 0.52], 0.12, BARK); }
  k.add(chunk(0.17, 2, 0.35).translate(-0.14, 0.34, 0.1), MOSS);
});
const mushrooms = () => solid(k => {
  for (const [x, z, h, s] of [[0, 0, 0.16, 0.1], [0.14, 0.06, 0.11, 0.07], [-0.1, 0.11, 0.09, 0.06], [0.05, -0.14, 0.12, 0.08]]) {
    k.cyl(s * 0.26, s * 0.36, h, 3, '#efe5cd', x, 0, z).add(new THREE.SphereGeometry(s, 6, 2, 0, 6.3, 0, 1.6).scale(1, 0.72, 1).translate(x, h - 0.01, z), '#b8482f');
    for (let i = 0; i < 3; i++) k.add(new THREE.CircleGeometry(s * 0.14, 3).rotateX(-Math.PI / 2 + 0.6).rotateY(i * 2.1).translate(x + Math.sin(i * 2.1) * s * 0.52, h + s * 0.585, z + Math.cos(i * 2.1) * s * 0.52), '#f6ead0');
  }
});
const driftwood = () => solid(k => {
  k.beam([-0.6, 0.05, 0], [0.5, 0.1, 0.16], 0.11, '#cfc4ae').beam([0.2, 0.09, 0.1], [0.55, 0.32, -0.1], 0.06, '#c2b69e').beam([-0.2, 0.06, 0.05], [-0.42, 0.24, 0.3], 0.05, '#d6ccb8');
  for (const [x, z, c] of [[0.7, 0.4, '#f1dcc8'], [-0.5, -0.4, '#e6b9a0'], [0.1, 0.6, '#f4ead8']] as [number, number, string][]) k.add(new THREE.ConeGeometry(0.06, 0.09, 6).rotateX(1.3).translate(x, 0.04, z), c);
});

// ---------- 길가 ----------
/** 갈림길의 이정표. 두 판자가 서로 다른 쪽을 가리키고, 새긴 눈금이 거리를 말해 준다. */
const signpost = () => solid(k => {
  k.cyl(0.055, 0.075, 1.75, 6, '#6f5238').add(new THREE.ConeGeometry(0.1, 0.14, 6).translate(0, 1.82, 0), '#c79a5e').add(chunk(0.2, 3, 0.5).translate(0.08, 0.04, 0.04), '#9b9384').add(chunk(0.15, 6, 0.5).translate(-0.13, 0.03, -0.06), '#8b8478');
  for (const [y, ry, c, n] of [[1.46, 0.35, '#b78a55', 3], [1.18, 2.7, '#a67c4e', 2]] as [number, number, string, number][]) k.at(0, y, 0, ry, () => {
    k.box(0.62, 0.17, 0.045, c, 0.27, 0, 0.06).add(new THREE.CylinderGeometry(0.12, 0.12, 0.045, 3).rotateX(Math.PI / 2).rotateZ(-Math.PI / 2).translate(0.6, 0.085, 0.06), c);
    for (let i = 0; i < n; i++) k.box(0.03, 0.09, 0.02, '#5a3d26', 0.14 + i * 0.1, 0.04, 0.09);
  });
  k.box(0.2, 0.08, 0.13, '#c5533b', 0, 0.98, 0);
});
const milestone = () => solid(k => {
  k.batter(0.34, 0.72, 0.24, 0.05, '#a9a294', 0, -0.04, 0).add(new THREE.CylinderGeometry(0.12, 0.12, 0.2, 8, 1, false, 0, Math.PI).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).rotateY(Math.PI / 2).translate(0, 0.67, 0), '#a9a294');
  for (let i = 0; i < 3; i++) k.box(0.16 - i * 0.03, 0.028, 0.02, '#6f695e', 0, 0.3 + i * 0.09, 0.107);
  k.add(chunk(0.16, 2, 0.4).translate(-0.12, 0.02, 0.12), MOSS).add(chunk(0.12, 5, 0.5).translate(0.2, 0.02, 0.08), '#8b8478');
});
const cairn = () => solid(k => { [[0.36, 0], [0.29, 0.2], [0.22, 0.37], [0.15, 0.51], [0.09, 0.61]].forEach(([r, y], i) => k.add(chunk(r, i * 3 + 1, 0.42).rotateY(i * 1.3).translate(Math.sin(i * 2) * 0.03, y + 0.06, Math.cos(i * 3) * 0.03), ['#9b9384', '#aca291', '#8f8879', '#b3a996', '#c0b6a2'][i])); });
/** 길가에 버려진 수레의 흔적 */
const wreck = () => solid(k => {
  k.at(0, 0, 0, 0.3, () => {
    const c: P3 = [0, 0.24, 0], tilt = (a: number, r: number): P3 => [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r * 0.42, c[2] + Math.sin(a) * r * 0.9];
    for (let i = 0; i < 12; i++) if (i !== 4 && i !== 5) k.beam(tilt((i / 12) * 6.283, 0.46), tilt(((i + 1) / 12) * 6.283, 0.46), 0.07, '#7c5a38');
    for (let i = 0; i < 6; i++) if (i !== 2) k.beam(c, tilt((i / 6) * 6.283, 0.44), 0.045, '#94703f');
    k.add(new THREE.IcosahedronGeometry(0.09, 0).translate(...c), '#5a4028');
  });
  k.box(0.95, 0.04, 0.16, '#a67c4e', 0.75, 0.02, 0.3, 0.5).box(0.7, 0.04, 0.15, '#8d6a44', 0.55, 0.03, -0.45, -0.7).beam([-0.8, 0.03, -0.3], [-0.2, 0.08, -0.65], 0.07, '#7c5a38');
});

// ---------- 심기 ----------
const BIN = 16;
/** 이보다 먼 구역은 잎이 절반인 모양으로 그린다. */
const THIN = 26;
interface Bin { x: number; y: number; z: number; at: { x: number; z: number; r: number }[]; all: Float32Array; live: Float32Array; n: number }
interface Kind { mesh: THREE.InstancedMesh; /** 멀리서 쓰는 성긴 모양 */ thin: THREE.InstancedMesh | null; reach: number; bins: Bin[] }
interface Plant { geo: THREE.BufferGeometry; reach: number; stiff?: boolean; cast?: boolean; /** 심을 칸, 수, 한 무리의 수, 무리의 반지름 */ cells: number[]; count: number; group: number; spread: number; size?: [number, number]; ok: (x: number, z: number) => boolean; float?: boolean }

/** 종류마다 그리기 한 번으로 끝낸다. 보이는 구역의 것만 골라 한 통에 옮겨 담는다. */
export class Flora {
  readonly group = new THREE.Group();
  private kinds: Kind[] = [];
  private frustum = new THREE.Frustum();
  private last = { at: new THREE.Vector3(1e9, 0, 0), dir: new THREE.Vector3(), rich: -1, fov: 0 };
  private fresh = false;
  private count = [0, 0];
  private shapes = {
    tall: tallGrass('#5d7f3b', '#b9cb74', '#e0c98a'), pale: tallGrass('#8a7a48', '#e2d3a0', '#fff0cf'), white: flowers('#f6d9e0', '#ffffff', '#f0b93c', 7), gold: flowers('#e98f35', '#ffd05e', '#9a5426', 6), violet: flowers('#7d5bb5', '#c3a2ea', '#ffffff', 0, true), red: flowers('#d8503f', '#f58a6b', '#4a2c2a', 5),
    fern: fern(), shrub: shrub('#2f5230', '#6f9a4a', null), broom: shrub('#6a6a38', '#a8a05a', '#f0c94a'), heather: heather(), thistle: thistle(), litter: litter(), reeds: reeds(), lilies: lilies(),
    pebbles: pebbles(), boulders: boulders(), log: log(), stump: stump(), mushrooms: mushrooms(), driftwood: driftwood(), signpost: signpost(), milestone: milestone(), cairn: cairn(), wreck: wreck(),
  };
  private mats = new Map<string, THREE.Material>();

  constructor(private look: { value: THREE.Vector3 }) {}

  private material(reach: number, stiff: boolean): THREE.Material {
    const key = `${reach}:${stiff}`;
    if (!this.mats.has(key)) this.mats.set(key, windy(this.look, reach * (stiff ? 0.9 : 0.76), reach, stiff));
    return this.mats.get(key)!;
  }

  /** 새 땅에 맞춰 처음부터 다시 심는다. */
  use(): void {
    for (const k of this.kinds) for (const m of [k.mesh, k.thin]) if (m) { this.group.remove(m); m.dispose(); }
    this.kinds = []; this.fresh = true;
    const l = shownLand(), s = this.shapes, z = survey(l), on = (...kinds: number[]) => (x: number, zz: number) => { const c = cell(x, zz); return c >= 0 && kinds.includes(l.kind[c]); }, field = on(G.field), wood = on(G.forest), stony = on(G.rock, G.hill), grassy = on(G.field, G.forest), outer = (x: number, zz: number) => field(x, zz) && basinAt(x, zz) < 0.3;
    const wet = (lo: number, hi: number) => (x: number, zz: number) => { const d = depth(l, x, zz); return d > lo && d < hi; };
    const plants: Plant[] = [
      { geo: s.tall, reach: 60, cells: z.field, count: 2300, group: 7, spread: 1.9, ok: outer }, { geo: s.white, reach: 56, cells: z.field, count: 700, group: 6, spread: 1.7, ok: outer }, { geo: s.gold, reach: 56, cells: z.field, count: 620, group: 6, spread: 1.7, ok: grassy }, { geo: s.violet, reach: 56, cells: z.field, count: 620, group: 7, spread: 1.6, ok: outer }, { geo: s.red, reach: 56, cells: z.field, count: 380, group: 5, spread: 1.6, ok: outer },
      { geo: s.fern, reach: 42, cells: z.forest, count: 1350, group: 5, spread: 2.4, size: [0.8, 1.5], ok: wood }, { geo: s.shrub, reach: 60, cells: z.forest, count: 700, group: 3, spread: 2.2, size: [0.8, 1.25], ok: wood }, { geo: s.litter, reach: 26, cells: z.forest, count: 1700, group: 6, spread: 3, ok: wood }, { geo: s.mushrooms, reach: 16, stiff: true, cells: z.forest, count: 380, group: 3, spread: 0.9, ok: wood },
      { geo: s.log, reach: 70, stiff: true, cast: true, cells: z.forest, count: 120, group: 1, spread: 1, ok: wood }, { geo: s.stump, reach: 56, stiff: true, cast: true, cells: z.forest, count: 110, group: 2, spread: 4, ok: wood },
      { geo: s.heather, reach: 56, cells: z.basin, count: 1100, group: 9, spread: 2.2, ok: field }, { geo: s.pale, reach: 60, cells: z.basin, count: 620, group: 6, spread: 1.8, ok: field },
      { geo: s.thistle, reach: 46, cells: z.stone, count: 1300, group: 4, spread: 2.4, ok: stony }, { geo: s.broom, reach: 60, cells: z.stone, count: 380, group: 3, spread: 2, size: [0.6, 1], ok: stony },
      { geo: s.boulders, reach: 64, stiff: true, cast: true, cells: z.scree, count: 760, group: 3, spread: 2, size: [0.45, 1.05], ok: on(G.rock, G.hill, G.field) }, { geo: s.pebbles, reach: 50, stiff: true, cells: z.any, count: 1500, group: 5, spread: 1.7, ok: on(G.field, G.rock, G.hill, G.shore) },
      { geo: s.reeds, reach: 68, cells: z.bank, count: 2600, group: 8, spread: 1.6, size: [0.75, 1.15], ok: (x, zz) => wet(-0.12, 0.42)(x, zz) && !nearCrossing(l, x, zz) }, { geo: s.lilies, reach: 60, float: true, cells: z.pool, count: 520, group: 6, spread: 1.9, ok: (x, zz) => wet(0.25, 1.5)(x, zz) && !nearCrossing(l, x, zz) },
      { geo: s.driftwood, reach: 60, stiff: true, cells: z.beach, count: 260, group: 1, spread: 1, ok: on(G.shore) },
    ];
    plants.forEach((p, i) => this.add(p.geo, p.reach, !!p.stiff, !!p.cast, scatter(p, i * 13 + 20), !!p.float));
    wayside(l, z.road).forEach((spots, i) => this.add([s.signpost, s.milestone, s.cairn, s.wreck][i], 110, true, true, spots, false));
  }

  private add(geo: THREE.BufferGeometry, reach: number, stiff: boolean, cast: boolean, spots: Spot[], float: boolean): void {
    if (!spots.length) return;
    const make = (g: THREE.BufferGeometry) => {
      const m = new THREE.InstancedMesh(g, this.material(reach, stiff), spots.length);
      m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(m);
      return m;
    };
    const mesh = make(geo), thin = geo.userData.thin && reach > THIN + 8 ? make(geo.userData.thin as THREE.BufferGeometry) : null, bins = new Map<number, Spot[]>(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), lean = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), at = new THREE.Vector3(), size = new THREE.Vector3();
    for (const p of spots) { const k = Math.floor((p.z + WORLD) / BIN) * 100 + Math.floor((p.x + WORLD) / BIN); if (!bins.has(k)) bins.set(k, []); bins.get(k)!.push(p); }
    this.kinds.push({ mesh, thin, reach, bins: [...bins.values()].map(list => {
      const all = new Float32Array(list.length * 16), mid = { x: 0, y: 0, z: 0 };
      list.forEach((p, i) => {
        const y = float ? WATER + 0.02 : heightAt(p.x, p.z) - 0.03;
        q.setFromAxisAngle(up, p.turn);
        if (stiff && p.lean) q.premultiply(lean.setFromUnitVectors(up, n.set(heightAt(p.x - 0.7, p.z) - heightAt(p.x + 0.7, p.z), 1.4, heightAt(p.x, p.z - 0.7) - heightAt(p.x, p.z + 0.7)).normalize()));
        m.compose(at.set(p.x, y, p.z), q, size.setScalar(p.size)).toArray(all, i * 16);
        mid.x += p.x / list.length; mid.y += y / list.length; mid.z += p.z / list.length;
      });
      return { ...mid, at: list.map(p => ({ x: p.x, z: p.z, r: 0.2 })), all, live: all, n: list.length };
    }) });
  }

  /** 건물과 흙길이 들어선 자리의 것을 치운다. */
  keepClear(list: Clear[]): void {
    this.fresh = true;
    for (const k of this.kinds) for (const b of k.bins) {
      const near = list.filter(c => Math.abs(c.x - b.x) < BIN + c.r && Math.abs(c.z - b.z) < BIN + c.r);
      if (!near.length) { b.live = b.all; b.n = b.at.length; continue; }
      b.live = new Float32Array(b.all.length); b.n = 0;
      b.at.forEach((p, i) => { if (!near.some(c => (c.x - p.x) ** 2 + (c.z - p.z) ** 2 < (c.r + p.r) ** 2)) b.live.set(b.all.subarray(i * 16, i * 16 + 16), b.n++ * 16); });
    }
  }

  /** 시선이 조금 움직일 때마다 보이는 구역을 다시 고른다. */
  update(look: THREE.Vector3, camera: THREE.Camera, rich: number): void {
    const e = camera.matrixWorld.elements, L = this.last, fov = camera.projectionMatrix.elements[5];
    if (!this.fresh && L.rich === rich && L.fov === fov && L.at.distanceToSquared(camera.position) < 0.8 && L.dir.x * -e[8] + L.dir.y * -e[9] + L.dir.z * -e[10] > 0.9992) return;
    this.fresh = false; L.at.copy(camera.position); L.dir.set(-e[8], -e[9], -e[10]); L.rich = rich; L.fov = fov;
    this.frustum.setFromProjectionMatrix(SCRATCH.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const k of this.kinds) {
      const reach = k.reach * (rich > 0.5 ? 1 : 0.6);
      this.count[0] = this.count[1] = 0;
      for (const b of k.bins) {
        const away = Math.hypot(b.x - look.x, b.z - look.z);
        if (away > reach + BIN * 0.6) continue;
        BALL.center.set(b.x, b.y + 0.4, b.z); BALL.radius = BIN * 0.72 + 3;
        if (!this.frustum.intersectsSphere(BALL)) continue;
        const tier = k.thin && away > THIN ? 1 : 0;
        ((tier ? k.thin! : k.mesh).instanceMatrix.array as Float32Array).set(b.n === b.at.length ? b.live : b.live.subarray(0, b.n * 16), this.count[tier] * 16); this.count[tier] += b.n;
      }
      [k.mesh, k.thin].forEach((m, i) => {
        if (!m) return;
        const n = this.count[i], data = m.instanceMatrix;
        m.count = n; m.visible = n > 0;
        if (n) { data.clearUpdateRanges(); data.addUpdateRange(0, n * 16); data.needsUpdate = true; }
      });
    }
  }
}
const SCRATCH = new THREE.Matrix4(), BALL = new THREE.Sphere();

interface Spot { x: number; z: number; turn: number; size: number; lean?: boolean }
const HALF = WORLD / 2;
const cell = (x: number, z: number): number => { const i = Math.floor(x + HALF), j = Math.floor(z + HALF); return i < 0 || j < 0 || i >= WORLD || j >= WORLD ? -1 : j * WORLD + i; };
const depth = (l: Land, x: number, z: number): number => WATER - heightOf(l, x, z, l.bed);
/** 건너는 곳은 활의 길목이라 트여 있어야 한다. */
const nearCrossing = (l: Land, x: number, z: number): boolean => l.crossings.some(c => c.kind !== 'gate' && Math.hypot(c.at.x - x, c.at.z - z) < c.half + 11);

/** 심을 만한 칸을 땅의 종류마다 모은다. */
function survey(l: Land): Record<'field' | 'forest' | 'stone' | 'scree' | 'basin' | 'bank' | 'pool' | 'beach' | 'road' | 'any', number[]> {
  const out = { field: [], forest: [], stone: [], scree: [], basin: [], bank: [], pool: [], beach: [], road: [], any: [] } as ReturnType<typeof survey>;
  if (l.flat) { for (let i = 0; i < WORLD * WORLD; i++) { out.field.push(i); out.any.push(i); } return out; }
  for (let j = 2; j < WORLD - 2; j++) for (let i = 2; i < WORLD - 2; i++) {
    const c = j * WORLD + i, x = i + 0.5 - HALF, z = j + 0.5 - HALF, k = l.kind[c], sea = Math.max(Math.abs(x), Math.abs(z)) > 136;
    if (k < G.water) out.any.push(c);
    if (k === G.field) (basinAt(x, z) > 0.4 ? out.basin : out.field).push(c); else if (k === G.forest) out.forest.push(c);
    if (k === G.rock || k === G.hill) { out.stone.push(c); out.scree.push(c); } else if (k === G.field && l.gap[c] < 2.6 && l.gap[c] > 0 && l.height[(j + 24) * (WORLD + 49) + i + 24] > 1.2) out.scree.push(c, c); // 벼랑 밑에는 굴러떨어진 돌이 많다.
    if (k === G.road) out.road.push(c);
    if (k === G.shore || k === G.water) { const d = depth(l, x, z); if (d > -0.1 && d < 0.35) { if (!sea || rnd(c, 1) < 0.25) out.bank.push(c); } else if (!sea && d > 0.35 && d < 1.4) out.pool.push(c); if (sea && k === G.shore && d < -0.15) out.beach.push(c); }
  }
  return out;
}
/** 몇 포기씩 모여 자라게 흩는다. */
function scatter(p: Plant, salt: number): Spot[] {
  const out: Spot[] = [], [lo, hi] = p.size ?? [0.8, 1.3];
  if (!p.cells.length) return out;
  for (let i = 0; i < p.count; i++) {
    const c = Math.floor(i / p.group), home = p.cells[Math.floor(rnd(c, salt + 2) * p.cells.length)], a = rnd(i, salt) * 6.283, d = Math.sqrt(rnd(i, salt + 1)) * p.spread;
    const x = (home % WORLD) + 0.5 - HALF + Math.cos(a) * d, z = Math.floor(home / WORLD) + 0.5 - HALF + Math.sin(a) * d;
    if (p.ok(x, z)) out.push({ x, z, turn: a * 3, size: lo + rnd(i, salt + 4) * (hi - lo), lean: p.stiff });
  }
  return out;
}
/** 길가에 [이정표, 이정돌, 돌무더기, 부서진 수레]를 둔다. 길목에는 이정표가, 먼 길에는 드문드문 나머지가 선다. */
function wayside(l: Land, road: number[]): Spot[][] {
  const out: Spot[][] = [[], [], [], []], all: Spot[] = [], fit = (x: number, z: number) => { const c = cell(x, z); return c >= 0 && l.kind[c] < G.road && l.open[c] === 1 && sample(l, { x, z }) > 0.8; };
  const put = (kind: number, x: number, z: number, turn: number, room: number) => { if (!fit(x, z) || all.some(s => Math.hypot(s.x - x, s.z - z) < room)) return false; const s = { x, z, turn, size: 0.95 + rnd(x, z) * 0.15 }; out[kind].push(s); all.push(s); return true; };
  for (const c of l.crossings) for (const end of [-1, 1]) {
    const side = { x: c.dir.z, z: -c.dir.x };
    for (let away = c.half + 1.2; away < c.half + 5; away += 0.8) { const t = end * (c.reach + 3); if (put(0, c.at.x + c.dir.x * t + side.x * away * end, c.at.z + c.dir.z * t + side.z * away * end, Math.atan2(c.dir.x, c.dir.z), 8)) break; }
  }
  for (let i = 0; i < 900 && road.length; i++) {
    const c = road[Math.floor(rnd(i, 71) * road.length)], a = rnd(i, 72) * 6.283, x = (c % WORLD) + 0.5 - HALF + Math.cos(a) * 2.6, z = Math.floor(c / WORLD) + 0.5 - HALF + Math.sin(a) * 2.6;
    if ([0, 1, 2, 3, 4, 5].some(k => { const n = cell(x + Math.cos(k) * 1.1, z + Math.sin(k) * 1.1); return n >= 0 && l.kind[n] === G.road; }) || l.homes.some(h => Math.hypot(h.x - x, h.z - z) < 16) || l.camps.some(h => Math.hypot(h.at.x - x, h.at.z - z) < 11)) continue;
    put([1, 2, 1, 3][Math.floor(rnd(i, 73) * 4)], x, z, a, 24);
  }
  return out;
}
