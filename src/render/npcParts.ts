import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sweep, TAU, type P3 } from './sculpt';

// 용병과 야만인, 멀리 보이는 주인공을 그리는 가벼운 부품. 모두 이 게임을 위해 새로 디자인했다.
// 한 가지 설계에서 가까이 볼 모양(fine)과 멀리 볼 모양을 함께 만든다.
// 꼭짓점마다 색 갈래(tone)를 적어 두고, 그릴 때 사람마다 옷, 장비, 살, 머리털의 색을 따로 입힌다.

/** 색 갈래: 0 정해진 색, 1 옷(진영의 색), 2 장비(시대의 재질), 3 살, 4 머리털 */
type Tone = 0 | 1 | 2 | 3 | 4;
const FIX = 0, CLOTH = 1, GEAR = 2, SKIN = 3, HAIR = 4;
/** 한 높이의 타원 단면: [높이, 가로 반지름, 앞뒤 반지름, 앞뒤 중심, 좌우 중심] */
type Ring = [y: number, rx: number, rz: number, cz?: number, cx?: number];
const UP = new THREE.Vector3(0, 1, 0);

/** 색 갈래에 따라 사람마다 다른 색을 입히는 재질. 1번은 instanceColor, 2~4번은 tintB, tintC, tintD를 쓴다. */
export function tintMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 });
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float tone;\nattribute vec3 tintB;\nattribute vec3 tintC;\nattribute vec3 tintD;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = color * (tone < 0.5 ? vec3(1.0) : tone < 1.5 ? instanceColor : tone < 2.5 ? tintB : tone < 3.5 ? tintC : tintD);');
  };
  mat.customProgramCacheKey = () => 'people-tint';
  return mat;
}

// ---------- 도형 ----------

/** 타원 단면을 아래에서 위로 이은 통 */
function tube(rings: Ring[], seg: number, top = false, bottom = false): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [], n = rings.length;
  for (const [y, rx, rz, cz = 0, cx = 0] of rings) for (let i = 0; i < seg; i++) { const a = (i / seg) * TAU; pos.push(cx + Math.sin(a) * rx, y, cz + Math.cos(a) * rz); }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + ((i + 1) % seg), c = a + seg, d = b + seg; idx.push(a, b, c, b, d, c); }
  const cap = (j: number, up: boolean) => {
    const [y, , , cz = 0, cx = 0] = rings[j], c = pos.length / 3;
    pos.push(cx, y, cz);
    for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + ((i + 1) % seg); if (up) idx.push(c, a, b); else idx.push(c, b, a); }
  };
  if (top) cap(n - 1, true);
  if (bottom) cap(0, false);
  return indexed(pos, idx);
}
function indexed(pos: number[], idx: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** 찌그러뜨린 공 */
const orb = (x: number, y: number, z: number, rx: number, ry: number, rz: number, w: number, h: number) => new THREE.SphereGeometry(1, w, h).scale(rx, ry, rz).translate(x, y, z);
/** 공의 한 조각. from, to는 꼭대기에서 잰 각도이고, phi는 둘레의 범위(π/2가 앞)이다. tilt만큼 뒤로 젖힌다. */
const dome = (x: number, y: number, z: number, rx: number, ry: number, rz: number, w: number, h: number, from: number, to: number, phi = 0, phiLen = TAU, tilt = 0) =>
  new THREE.SphereGeometry(1, w, h, phi, phiLen, from, to - from).scale(rx, ry, rz).rotateX(tilt).translate(x, y, z);
/** 두 점을 잇는 막대. 끝으로 갈수록 가늘어질 수 있다. */
function stick(a: P3, b: P3, ra: number, rb = ra, sides = 5, caps = true): THREE.BufferGeometry {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length();
  return new THREE.CylinderGeometry(rb, ra, len, sides, 1, !caps).translate(0, len / 2, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.divideScalar(len))).translate(a[0], a[1], a[2]);
}
/** 밑동 a에서 끝 b로 뾰족해지는 뿔 */
function spike(a: P3, b: P3, r: number, sides = 4): THREE.BufferGeometry {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), q = new THREE.Quaternion().setFromUnitVectors(UP, d.clone().normalize()), pos: number[] = [], idx: number[] = [], p = new THREE.Vector3();
  for (let i = 0; i < sides; i++) { const t = (i / sides) * TAU; p.set(Math.sin(t) * r, 0, Math.cos(t) * r).applyQuaternion(q); pos.push(a[0] + p.x, a[1] + p.y, a[2] + p.z); }
  pos.push(b[0], b[1], b[2]);
  for (let i = 0; i < sides; i++) idx.push(i, (i + 1) % sides, sides);
  return indexed(pos, idx);
}
/** 가운데가 (x, y, z)인 상자 */
function slab(w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx || ry || rz) g.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)));
  return g.translate(x, y, z);
}
/** 단면이 마름모인 날. z0에서 z1까지 뻗고 tip에서 모인다. */
function edge(z0: number, z1: number, tip: number, wx: number, wy: number, taper = 0.8): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [], ring = (z: number, s: number) => pos.push(wx * s, 0, z, 0, wy * s, z, -wx * s, 0, z, 0, -wy * s, z);
  ring(z0, 1); ring(z1, taper); pos.push(0, 0, tip);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; idx.push(i, j, 4 + i, j, 4 + j, 4 + i, 4 + i, 4 + j, 8); }
  return indexed(pos, idx);
}

/** 도형을 모아 부품 하나로 만든다. */
class Clay {
  private list: THREE.BufferGeometry[] = [];
  constructor(readonly fine: boolean) {}
  /** tone이 0이 아니면 color는 입힐 색에 곱하는 밝기다. flat이면 면마다 각이 진다. */
  add(geo: THREE.BufferGeometry, color = '#ffffff', tone: Tone = FIX, flat = !this.fine): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (flat || !g.getAttribute('normal')) g.computeVertexNormals();
    g.deleteAttribute('uv');
    const n = g.getAttribute('position').count, c = new THREE.Color(color), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('tone', new THREE.BufferAttribute(new Float32Array(n).fill(tone), 1));
    this.list.push(g);
    return this;
  }
  /** shade면 땅에 가까울수록 살짝 어둡게 해 무게감을 준다. */
  build(shade = false): THREE.BufferGeometry {
    const g = mergeVertices(mergeGeometries(this.list)!);
    if (shade) {
      const p = g.getAttribute('position'), c = g.getAttribute('color');
      for (let i = 0; i < p.count; i++) { const k = 0.8 + 0.2 * Math.min(1, Math.max(0, p.getY(i) / 1.5)); c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k); }
    }
    return g;
  }
}

// ---------- 몸 ----------

export type BodyKind = 'pikeman' | 'archer' | 'bulwark' | 'musketeer' | 'raider' | 'slinger' | 'chief' | 'hero';
export const BODIES: BodyKind[] = ['pikeman', 'archer', 'bulwark', 'musketeer', 'raider', 'slinger', 'chief', 'hero'];
/** 몸통의 너비. 팔다리가 붙는 자리도 이만큼 벌어진다. */
export const WIDE: Record<BodyKind, number> = { pikeman: 1, archer: 0.96, bulwark: 1.16, musketeer: 1, raider: 1.04, slinger: 0.9, chief: 1.15, hero: 1 };

const HEAD_Y = 1.7, HEAD: [number, number, number] = [0.152, 0.172, 0.162];
/** 머리의 높이 y에서 잰 반지름 [가로, 앞뒤]. m만큼 띄운다. */
const headAt = (y: number, m = 0): [number, number] => { const f = Math.sqrt(Math.max(0.02, 1 - ((y - HEAD_Y) / HEAD[1]) ** 2)); return [HEAD[0] * f + m, HEAD[2] * f + m]; };

/**
 * 몸통과 머리, 머리에 쓴 것과 몸에 걸친 것을 한 덩어리로 만든다. 발바닥이 0, 앞이 z+, 왼쪽이 x+.
 * 종류마다 윤곽이 달라 멀리서도 가려 볼 수 있다: 상투와 머리띠, 두건과 화살통, 온투구와 어깨받이, 챙 넓은 모자, 헝클어진 머리와 털가죽, 깃 꽂은 머리띠, 큰 뿔.
 */
export function body(kind: BodyKind, F: boolean): THREE.BufferGeometry {
  const k = new Clay(F), S = F ? 12 : 6, wide = WIDE[kind], deep = 1 + (wide - 1) * 0.7;
  /** 몸통의 단면. 멀리 볼 모양은 단면을 솎는다. */
  const R = (rings: Ring[]): Ring[] => (F ? rings : rings.filter((_, i) => i % 2 === 0 || i === rings.length - 1)).map(([y, rx, rz, cz = 0, cx = 0]): Ring => [y, rx * wide, rz * deep, cz, cx]);
  const skirt = (hem: number, color: string, tone: Tone, flare = 1) => k.add(tube(R([[hem, 0.228 * flare, 0.176 * flare], [(hem + 0.98) / 2, 0.208 * (1 + (flare - 1) * 0.5), 0.158 * (1 + (flare - 1) * 0.5)], [0.99, 0.172, 0.128]]), S, false, true), color, tone);
  const chest = (color: string, tone: Tone) => k.add(tube(R([[0.97, 0.17, 0.126], [1.08, 0.177, 0.131, 0.004], [1.2, 0.206, 0.147, 0.008], [1.31, 0.228, 0.148, 0.004], [1.39, 0.2, 0.126], [1.445, 0.115, 0.092], [F ? 1.48 : 1.54, 0.066, 0.064]]), S, true), color, tone);
  const belt = (color: string, tone: Tone = FIX, h = 0.05) => { if (F) k.add(tube(R([[0.99 - h / 2, 0.183, 0.139], [0.99 + h / 2, 0.181, 0.137]]), S), color, tone); };
  /** 어깨에서 반대쪽 허리로 비스듬히 두른 띠 */
  const sash = (h: number, color: string, tone: Tone = FIX) => k.add(tube(R([[-h, 0.28, 0.169], [h, 0.28, 0.169]]), S).rotateZ(0.62).translate(0, 1.2, 0.004), color, tone);
  const head = (brows = false) => {
    k.add(orb(0, HEAD_Y, 0.01, ...HEAD, F ? 12 : 6, F ? 9 : 4), '#ffffff', SKIN);
    if (!F) return;
    k.add(tube([[1.44, 0.062, 0.06], [1.57, 0.058, 0.058]], 8), '#e6e6e6', SKIN);
    for (const q of [-1, 1]) {
      k.add(new THREE.CircleGeometry(1, 6).scale(0.02, 0.027, 1).rotateY(q * 0.36).translate(q * 0.057, 1.716, 0.163), '#2a2422');
      if (brows) k.add(slab(0.062, 0.015, 0.014, q * 0.056, 1.762, 0.156, 0, q * 0.36, q * -0.32), '#ffffff', HAIR, true);
    }
    k.add(spike([0, 1.69, 0.165], [0, 1.672, 0.197], 0.02, 3), '#dedede', SKIN);
  };
  /** 머리털. to까지 덮고 tilt만큼 뒤로 젖혀 이마를 드러낸다. */
  const hair = (s = 1.07, to = 0.56, tilt = -0.55) => k.add(dome(0, HEAD_Y + 0.004, 0.004, HEAD[0] * s, HEAD[1] * s, HEAD[2] * s, F ? 12 : 6, F ? 4 : 2, 0, Math.PI * to, 0, TAU, tilt), '#ffffff', HAIR);
  /** 머리를 감싸는 껍질. 얼굴 쪽은 꼭대기에서 잰 각도 from부터 아래로 열려 있다. */
  const cowl = (color: string, tone: Tone, s: number, from: number, to: number, gap: number) => {
    const n = F ? 12 : 6, cut = F ? gap : Math.ceil(gap / 2), open = (cut * TAU) / n, r: [number, number, number] = [HEAD[0] * s, HEAD[1] * s, HEAD[2] * s];
    k.add(dome(0, HEAD_Y, 0.004, ...r, n, F ? 3 : 2, 0, from), color, tone);
    k.add(dome(0, HEAD_Y, 0.004, ...r, n - cut, F ? 3 : 2, from, to, Math.PI / 2 + open / 2, TAU - open), color, tone);
  };
  /** 이마에 두른 띠 */
  const band = (y0: number, y1: number, color: string, tone: Tone = FIX) => k.add(tube([[y0, ...headAt(y0, 0.017), 0.008], [y1, ...headAt(y1, 0.017), 0.008]], S), color, tone);
  /** 등 뒤로 늘어진 망토. 어깨(top)에서 자락(hem)으로 가며 넓어지고 몸에서 떨어진다. w는 어깨에서 잰 반 너비, z는 어깨에서의 앞뒤 자리 */
  const drape = (top: number, hem: number, w: number, z: number, color: string, tone: Tone = FIX) =>
    k.add(tube([[hem, w * 1.2, 0.06, z - 0.085], [(top + hem) / 2, w * 1.12, 0.075, z - 0.04], [top, w, 0.085, z]], F ? 8 : 6, false, true), color, tone);

  switch (kind) {
    case 'pikeman': { // 가벼운 차림: 진영 색 조끼와 머리띠, 상투
      skirt(0.8, '#ffffff', CLOTH); chest('#f0f0f0', CLOTH); belt('#6b4a32');
      k.add(tube(R([[1.4, 0.16, 0.122], [1.455, 0.13, 0.105], [1.505, 0.08, 0.075]]), S), '#e8dcc0');
      head(); hair(); band(1.762, 1.806, '#ffffff', CLOTH);
      k.add(orb(0, 1.905, -0.035, 0.048, 0.055, 0.048, F ? 6 : 4, F ? 4 : 2), '#ffffff', HAIR);
      if (F) for (const q of [-1, 1]) k.add(slab(0.032, 0.15, 0.008, q * 0.035, 1.7, -0.19, 0.2, 0, q * 0.3), '#ffffff', CLOTH, true);
      break;
    }
    case 'archer': { // 두건과 어깨 망토가 진영 색이고, 등에 화살통을 멨다
      skirt(0.8, '#8f7f5e', FIX); chest('#9c8c68', FIX); belt('#5a4030');
      k.add(tube(R([[1.2, 0.25, 0.172], [1.3, 0.262, 0.17], [1.4, 0.215, 0.14], [1.47, 0.125, 0.105], [1.52, 0.085, 0.08]]), S), '#ffffff', CLOTH);
      head(); cowl('#ffffff', CLOTH, 1.17, 0.36 * Math.PI, 0.8 * Math.PI, 4);
      k.add(spike([0, 1.86, -0.1], [0, 1.82, -0.28], 0.07, F ? 6 : 4), '#e4e4e4', CLOTH);
      const top: P3 = [-0.13 * wide, 1.45, -0.19];
      k.add(stick([0.1 * wide, 1.0, -0.18], top, 0.052, 0.058, F ? 6 : 4), '#6b4a32');
      if (F) for (const [x, z] of [[0, 0], [0.032, -0.012], [-0.03, -0.018]]) k.add(stick([top[0] + x, top[1] - 0.02, top[2] + z], [top[0] + x - 0.05, top[1] + 0.09, top[2] + z], 0.014, 0.017, 3), '#efe6cf');
      else k.add(slab(0.07, 0.09, 0.06, top[0] - 0.02, top[1] + 0.04, top[2]), '#efe6cf');
      break;
    }
    case 'bulwark': { // 두꺼운 갑옷: 온투구와 볏, 가슴받이, 넓은 어깨받이
      skirt(0.68, '#ffffff', CLOTH, 1.08); chest('#ffffff', GEAR); belt('#3d342c');
      for (const q of [-1, 1]) k.add(dome(q * 0.275 * wide, 1.375, 0, 0.12, 0.085, 0.125, F ? 8 : 5, F ? 3 : 2, 0, Math.PI * 0.55), '#e2e2e2', GEAR);
      k.add(tube(R([[1.4, 0.14, 0.115], [1.5, 0.1, 0.095]]), S), '#cfcfcf', GEAR);
      head(); cowl('#ffffff', GEAR, 1.16, 0.4 * Math.PI, 0.8 * Math.PI, 2);
      k.add(slab(0.03, 0.12, 0.03, 0, 1.73, 0.178), '#d6d6d6', GEAR, true);
      k.add(slab(0.036, 0.075, 0.3, 0, 1.925, -0.015), '#ffffff', CLOTH, true);
      if (F) {
        k.add(tube(R([[1.13, 0.2, 0.147, 0.006], [1.165, 0.206, 0.151, 0.006]]), S), '#c2c2c2', GEAR);
        for (const q of [-1, 1]) k.add(slab(0.14, 0.17, 0.02, q * 0.085 * wide, 0.875, 0.165 * deep, -0.13), '#dadada', GEAR, true).add(slab(0.02, 0.17, 0.15, q * 0.212 * wide, 0.875, 0, 0, 0, q * 0.13), '#dadada', GEAR, true);
      }
      break;
    }
    case 'musketeer': { // 큰길 시대 차림: 긴 겉옷과 흰 깃, 엇맨 띠, 깃털 꽂은 챙 넓은 모자
      skirt(0.64, '#ffffff', CLOTH, 1.16); chest('#ffffff', CLOTH); belt('#2f2a2a', FIX, 0.045);
      k.add(tube(R([[1.405, 0.175, 0.14], [1.445, 0.15, 0.125], [1.49, 0.085, 0.08]]), S), '#eee7d6');
      sash(0.03, '#d9c9a3');
      if (F) k.add(slab(0.03, 0.56, 0.012, 0, 0.94, 0.175, -0.1), '#eee7d6', FIX, true).add(slab(0.05, 0.075, 0.035, -0.19, 1.05, 0.11), '#4a3a2e', FIX, true);
      head(); hair(1.08, 0.66, -0.8);
      const hat = [tube([[1.8, 0.16, 0.168], [1.93, 0.125, 0.132]], S, true), tube([[1.787, 0.155, 0.162], [1.8, 0.31, 0.3], [1.815, 0.155, 0.162]], S)];
      const set = (g: THREE.BufferGeometry) => g.translate(0, -1.8, 0).rotateZ(0.14).rotateX(-0.08).translate(0, 1.8, 0);
      for (const g of hat) k.add(set(g), '#3a3238');
      if (F) k.add(set(tube([[1.817, 0.166, 0.174], [1.85, 0.158, 0.165]], S)), '#d9c9a3');
      k.add(set(new THREE.SphereGeometry(1, F ? 6 : 4, F ? 4 : 2).scale(0.035, 0.07, 0.17).rotateX(-0.45).translate(0.15, 1.91, -0.1)), '#ffffff', CLOTH);
      break;
    }
    case 'raider': { // 맨몸에 털가죽을 한쪽 어깨에 걸쳤다. 헝클어진 머리와 얼굴에 그은 줄
      skirt(0.78, '#ffffff', CLOTH, 1.04); chest('#ffffff', SKIN); belt('#d9cfb4', FIX, 0.04);
      sash(0.05, '#7a6248');
      k.add(orb(0.19 * wide, 1.385, -0.01, 0.19, 0.105, 0.17, F ? 8 : 5, F ? 5 : 3), '#8d7558');
      if (F) for (const [x, y, z] of [[0.3, 1.31, 0.1], [0.36, 1.33, -0.02], [0.3, 1.3, -0.13], [0.12, 1.3, 0.14]] as P3[]) k.add(spike([x * wide * 0.92, y + 0.05, z * 0.9], [x * wide, y - 0.07, z], 0.045, 3), '#a48b6b');
      head(true);
      if (F) k.add(tube([[1.642, ...headAt(1.642, 0.004), 0.01], [1.684, ...headAt(1.684, 0.004), 0.01]], 12), '#c9482f');
      hair(1.12, 0.6, -0.6);
      for (const [x, y, z] of (F ? [[0, 0.9, -0.4], [0.5, 0.8, -0.3], [-0.5, 0.8, -0.3], [0.6, 0.3, -0.7], [-0.6, 0.3, -0.7], [0, 0.3, -0.95]] : [[0, 0.9, -0.4], [0.6, 0.5, -0.6], [-0.6, 0.5, -0.6]]) as P3[])
        k.add(spike([x * 0.13, HEAD_Y + y * 0.14, z * 0.14], [x * 0.3, HEAD_Y + y * 0.31, z * 0.32], 0.06, F ? 4 : 3), '#ffffff', HAIR);
      break;
    }
    case 'slinger': { // 마른 몸에 가죽 한 장. 머리띠에 깃 둘, 허리에 돌 주머니
      skirt(0.8, '#ffffff', CLOTH, 0.98); chest('#ffffff', SKIN); belt('#c9b98f', FIX, 0.035);
      sash(0.11, '#e8e8e8', CLOTH);
      k.add(orb(0.2 * wide, 0.9, 0.06, 0.085, 0.1, 0.075, F ? 6 : 4, F ? 4 : 2), '#c9b98f');
      head(); hair(1.06, 0.36, -0.3); band(1.772, 1.81, '#d8ccaa');
      k.add(stick([0, 1.84, -0.1], [0, 1.7, -0.25], 0.036, 0.014, F ? 5 : 3), '#ffffff', HAIR);
      for (const q of [-1, 1]) k.add(slab(0.05, 0.22, 0.012, q * 0.105, 1.92, -0.11, -0.38, 0, q * -0.28), q > 0 ? '#eee7d6' : '#c9482f', FIX, true);
      break;
    }
    case 'chief': { // 큰 뿔을 단 뼈 투구와 두꺼운 털 망토
      skirt(0.7, '#ffffff', CLOTH, 1.1); chest('#ffffff', SKIN); belt('#3d3027', FIX, 0.07);
      k.add(tube(R([[1.16, 0.262, 0.19, -0.012], [1.28, 0.285, 0.195, -0.01], [1.4, 0.235, 0.16, -0.006], [1.47, 0.14, 0.115], [1.53, 0.09, 0.085]]), S), '#7d654a');
      drape(1.3, 0.54, 0.2 * wide, -0.115 * deep, '#6e583f');
      if (F) {
        const fur: Ring[] = [[1.42, 0.2, 0.16, -0.004], [1.5, 0.13, 0.115]];
        k.add(tube(R(fur), 16).rotateY(TAU / 32), '#a89274').add(tube(R(fur.map(([y, rx, rz, cz]): Ring => [y + 0.02, rx * 1.12, rz * 1.12, cz])), 8), '#b89f7e', FIX, true);
        k.add(tube(R([[1.33, 0.19, 0.152, 0.01], [1.36, 0.185, 0.148, 0.01]]), S), '#e8dfc8');
        for (const x of [-0.07, 0, 0.07]) k.add(spike([x * wide, 1.335, 0.158 * deep], [x * wide, 1.26, 0.164 * deep], 0.02, 3), '#e8dfc8');
        k.add(tube([[1.642, ...headAt(1.642, 0.004), 0.01], [1.684, ...headAt(1.684, 0.004), 0.01]], 12), '#e8e2d0');
      }
      head(true); hair(1.12, 0.66, -0.8);
      k.add(spike([0, 1.58, 0.1], [0, 1.4, 0.15], 0.075, F ? 5 : 3), '#ffffff', HAIR);
      k.add(dome(0, HEAD_Y + 0.02, 0, HEAD[0] * 1.14, HEAD[1] * 1.1, HEAD[2] * 1.14, F ? 10 : 6, F ? 3 : 2, 0, 0.36 * Math.PI), '#e6dcc2');
      for (const q of [-1, 1]) {
        const path: P3[] = [[q * 0.12, 1.85, 0], [q * 0.27, 1.9, 0.02], [q * 0.36, 2.05, 0.05], [q * 0.33, 2.24, 0.09]];
        if (F) k.add(sweep(path, t => 0.05 * (1 - t) + 0.008, 5, 6), '#e9e0c8').add(spike([q * 0.3, 1.93, 0.03], [q * 0.47, 2.02, 0.06], 0.026, 3), '#e9e0c8');
        else k.add(stick(path[0], path[1], 0.048, 0.04, 3, false), '#e9e0c8').add(spike(path[1], path[3], 0.042, 3), '#e9e0c8');
      }
      break;
    }
    case 'hero': { // 멀리 보이는 주인공: 진영 색 옷과 망토, 직업 색(장비 갈래) 목도리
      skirt(0.74, '#ffffff', CLOTH, 1.04); chest('#f0f0f0', CLOTH); belt('#6f4a33');
      k.add(tube(R([[1.4, 0.165, 0.128], [1.455, 0.135, 0.11], [1.51, 0.085, 0.08]]), S), '#ffffff', GEAR);
      drape(1.4, 0.72, 0.17, -0.09, '#b4b4b4', CLOTH);
      head(); hair(1.08, 0.6, -0.6);
      break;
    }
  }
  return k.build(true);
}

// ---------- 팔다리 ----------
// 관절이 원점이고 아래(y-)로 뻗는다. 좌우를 따로 만들지 않도록 손과 발은 대칭이다.

/** 넓적다리. 길이 0.45 */
export const thigh = () => new Clay(true).add(tube([[-0.45, 0.06, 0.062], [-0.25, 0.078, 0.08], [-0.05, 0.09, 0.09], [0.03, 0.07, 0.072]], 8, true, true), '#ffffff', CLOTH).build();
/** 정강이와 발. 길이 0.5. 신은 장비 갈래 색 */
export const shin = () => new Clay(true)
  .add(tube([[-0.3, 0.05, 0.052], [-0.14, 0.066, 0.07, -0.006], [0, 0.062, 0.064], [0.03, 0.05, 0.052]], 8, true), '#ffffff', CLOTH)
  .add(tube([[-0.5, 0.056, 0.064, 0.006], [-0.44, 0.06, 0.066, 0.004], [-0.29, 0.057, 0.059]], 8, false, true), '#ffffff', GEAR)
  .add(slab(0.104, 0.068, 0.17, 0, -0.466, 0.105), '#f0f0f0', GEAR, true).build();
/** 위팔. 길이 0.26 */
export const upperArm = () => new Clay(true).add(tube([[-0.26, 0.044, 0.046], [-0.13, 0.054, 0.056], [-0.02, 0.064, 0.066], [0.04, 0.045, 0.047]], 8, true, true), '#ffffff', CLOTH).build();
/** 아래팔과 손. 손바닥 가운데가 0.275 아래다. 소맷부리는 장비 갈래, 손은 살 갈래 색 */
export const forearm = () => new Clay(true)
  .add(tube([[-0.21, 0.036, 0.038], [-0.1, 0.048, 0.05], [0, 0.046, 0.048], [0.025, 0.035, 0.036]], 8, true), '#ffffff', CLOTH)
  .add(tube([[-0.225, 0.042, 0.044], [-0.13, 0.051, 0.053]], 8), '#ffffff', GEAR)
  .add(orb(0, -0.275, 0.004, 0.04, 0.056, 0.046, 6, 4), '#ffffff', SKIN).build();
/** 멀리 볼 팔다리 한 마디. 길이와 굵기가 1이고 그릴 때 늘인다. */
export const limb = () => new Clay(false).add(tube([[-1, 0.38, 0.38], [0, 0.5, 0.5]], 4), '#ffffff', CLOTH).build();

// ---------- 손에 든 것 ----------
// 손아귀가 원점이고 앞(z+)으로 뻗는다. 자루에 감은 천은 옷 갈래, 날과 쇠붙이는 장비 갈래 색이다.

const WOOD = '#8a6a44';
/** 긴 창. 날 밑에 진영 색 깃을 달았다. */
export function spear(): THREE.BufferGeometry {
  const flag = new THREE.BufferGeometry();
  flag.setAttribute('position', new THREE.Float32BufferAttribute([0, -0.014, 1.28, 0, -0.014, 1.06, 0, -0.24, 1.2, 0, -0.014, 1.06, 0, -0.014, 1.28, 0, -0.24, 1.2], 3));
  return new Clay(true).add(stick([0, 0, -0.8], [0, 0, 1.32], 0.017, 0.015, 6), WOOD)
    .add(stick([0, 0, 1.29], [0, 0, 1.37], 0.024, 0.02, 6, false), '#c8c8c8', GEAR)
    .add(new THREE.OctahedronGeometry(1, 0).scale(0.046, 0.013, 0.17).translate(0, 0, 1.5), '#ffffff', GEAR, true)
    .add(flag, '#ffffff', CLOTH, true).build();
}
/** 활의 끝과 시위의 자리, 시위를 끝까지 당기는 길이 */
export const BOW = { tipY: 0.52, tipZ: -0.13, draw: 0.42 };
/** 활. 위아래(y)로 서고 앞(z+)을 겨눈다. 가까이 볼 활의 시위는 따로 그린다. */
export function bow(F: boolean): THREE.BufferGeometry {
  const k = new Clay(F), path: P3[] = [[0, -BOW.tipY, BOW.tipZ], [0, -0.36, -0.03], [0, -0.15, 0.015], [0, 0, 0.02], [0, 0.15, 0.015], [0, 0.36, -0.03], [0, BOW.tipY, BOW.tipZ]];
  k.add(sweep(path, t => (0.008 + 0.014 * (1 - Math.abs(2 * t - 1) ** 1.5)) * (F ? 1 : 1.8), F ? 5 : 3, F ? 8 : 4), '#7a5536');
  if (F) k.add(stick([0, -0.055, 0.02], [0, 0.055, 0.02], 0.025, 0.025, 6, false), '#ffffff', CLOTH);
  else k.add(stick([0, -BOW.tipY, BOW.tipZ], [0, BOW.tipY, BOW.tipZ], 0.009, 0.009, 3, false), '#efe6cf');
  return k.build();
}
/** 화승총. 개머리판을 쥐고 총열이 앞으로 뻗는다. */
export const gun = () => new Clay(true)
  .add(stick([0, -0.07, -0.4], [0, -0.004, -0.02], 0.05, 0.028, 4), '#6e4a30', FIX, true)
  .add(stick([0, 0, -0.02], [0, 0.012, 0.6], 0.025, 0.019, 4), '#6e4a30', FIX, true)
  .add(stick([0, 0.034, -0.06], [0, 0.034, 0.96], 0.015, 0.014, 6), '#4a4c52')
  .add(slab(0.014, 0.04, 0.09, -0.03, 0.02, 0.03), '#d0d0d0', GEAR, true)
  .add(stick([0, 0.02, 0.28], [0, 0.02, 0.31], 0.03, 0.03, 6, false), '#d0d0d0', GEAR)
  .add(stick([0, 0.024, 0.55], [0, 0.024, 0.58], 0.027, 0.027, 6, false), '#d0d0d0', GEAR).build();
/** 짧고 넓은 칼 */
export const blade = () => new Clay(true)
  .add(edge(0.06, 0.7, 0.82, 0.042, 0.015), '#ffffff', GEAR, true)
  .add(slab(0.17, 0.024, 0.032, 0, 0, 0.055), '#bdbdbd', GEAR, true)
  .add(stick([0, 0, -0.1], [0, 0, 0.05], 0.017, 0.017, 5, false), '#5a4030')
  .add(orb(0, 0, -0.115, 0.026, 0.026, 0.026, 4, 3), '#cfcfcf', GEAR).build();
/** 돌을 동여맨 거친 몽둥이. 크게 늘이면 우두머리의 큰 무기나 주인공의 도끼, 메가 된다. */
export const club = () => new Clay(true)
  .add(stick([0, 0, -0.14], [0, 0, 0.6], 0.022, 0.03, 6), '#7a5a3c')
  .add(new THREE.IcosahedronGeometry(1, 0).scale(0.078, 0.1, 0.09).translate(0, 0.018, 0.6), '#ffffff', GEAR, true)
  .add(stick([0, 0, 0.49], [0, 0, 0.52], 0.037, 0.037, 5, false), '#d8ccaa')
  .add(stick([0, 0, 0.675], [0, 0, 0.7], 0.034, 0.034, 5, false), '#d8ccaa')
  .add(stick([0, 0, -0.1], [0, 0, 0.03], 0.027, 0.027, 5, false), '#e4e4e4', CLOTH).build();
/** 돌팔매 줄. 손에서 뻗은 두 가닥 끝에 돌을 담은 가죽이 달렸다. */
export const sling = () => new Clay(true)
  .add(stick([0.004, 0, 0], [0.03, 0, 0.5], 0.006, 0.006, 3, false), '#d8ccaa').add(stick([-0.004, 0, 0], [-0.03, 0, 0.5], 0.006, 0.006, 3, false), '#d8ccaa')
  .add(orb(0, 0, 0.53, 0.05, 0.028, 0.062, 6, 4), '#7a5a3c')
  .add(new THREE.IcosahedronGeometry(0.03, 0).translate(0, 0.014, 0.53), '#ffffff', GEAR, true).build();
/** 멀리 볼 긴 무기. 손에서 앞으로 길이 1인 자루(옷 갈래 색)와 끝의 날(장비 갈래 색). 그릴 때 굵기와 길이를 늘인다. */
export const pole = () => new Clay(false).add(stick([0, 0, 0], [0, 0, 0.86], 0.5, 0.5, 3, false), '#ffffff', CLOTH)
  .add(spike([0, 0, 0.86], [0, 0, 1], 1.3, 4), '#ffffff', GEAR).add(spike([0, 0, 0.86], [0, 0, 0.76], 1.3, 4), '#ffffff', GEAR).build();
/** 큰 방패. 앞(z+)을 보고 가운데가 원점이다. 바탕은 진영 색, 테와 가운데 쇠는 장비 갈래 색. 납작하게 줄이면 둥근 방패가 된다. */
export function shield(F: boolean): THREE.BufferGeometry {
  const n = F ? 12 : 6, W = 0.27, H = 0.42, k = new Clay(F), round = (v: number) => Math.sign(v) * Math.abs(v) ** 0.8;
  const loop = (f: number, z: number) => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, x = W * f * round(Math.cos(a)); return [x, H * f * round(Math.sin(a)), z - 1.1 * x * x] as P3; });
  const strip = (a: P3[], b: P3[]) => { const pos: number[] = []; for (let i = 0; i < n; i++) { const j = (i + 1) % n; pos.push(...a[i], ...b[i], ...b[j], ...a[i], ...b[j], ...a[j]); } return plain(pos); };
  const fan = (c: P3, a: P3[], flip = false) => { const pos: number[] = []; for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (flip) pos.push(...c, ...a[j], ...a[i]); else pos.push(...c, ...a[i], ...a[j]); } return plain(pos); };
  const rim = loop(1, 0.012);
  if (F) {
    const boss = loop(0.22, 0.014), face = loop(0.86, 0);
    k.add(fan([0, 0, 0.05], boss), '#e0e0e0', GEAR).add(strip(boss, face), '#ffffff', CLOTH).add(strip(face, rim), '#d6d6d6', GEAR);
  } else k.add(fan([0, 0, 0.03], rim), '#ffffff', CLOTH);
  return k.add(fan([0, 0, -0.012], rim, true), '#5a4332').build();
}
function plain(pos: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
/** 시위에 메긴 화살. 오늬가 원점이다. */
export const arrow = () => new Clay(true).add(stick([0, 0, 0], [0, 0, 0.57], 0.006, 0.006, 3, false), '#d9c9a3')
  .add(spike([0, 0, 0.56], [0, 0, 0.64], 0.018, 3), '#ffffff', GEAR, true).add(spike([0, 0, 0.005], [0, 0, 0.13], 0.024, 3), '#efe6cf', FIX, true).build();
/** 활시위 한 가닥. 길이 1이고 그릴 때 늘인다. */
export const string = () => new Clay(true).add(stick([0, 0, 0], [0, 0, 1], 0.0035, 0.0035, 3, false), '#efe6cf').build();
/** 등에 진 짐. 색은 자원에 따라 입힌다. */
export const cargo = () => new Clay(false).add(orb(0, 0, 0, 0.19, 0.17, 0.15, 6, 4), '#ffffff', CLOTH).build();

// ---------- 그림자 ----------
// 그림자는 양면으로 그리므로 막힌 면이 없어도 된다.
/** 그림자만 드리우는 몸. 누구에게나 같은 모양을 쓴다. */
export const shadowBody = () => new Clay(false).add(tube([[0.78, 0.23, 0.17], [1.3, 0.24, 0.16], [1.5, 0.09, 0.08]], 5)).add(orb(0, HEAD_Y, 0, 0.17, 0.18, 0.17, 4, 2)).build();
/** 그림자만 드리우는 무기. 길이와 굵기가 1 */
export const shadowPole = () => new Clay(false).add(stick([0, 0, 0], [0, 0, 1], 0.5, 0.5, 3, false)).build();
/** 그림자만 드리우는 방패. 큰 방패와 같은 크기의 납작한 판 */
export const shadowShield = () => new Clay(false).add(new THREE.CircleGeometry(1, 6).scale(0.27, 0.42, 1)).build();
