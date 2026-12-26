import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clamp, lerp, sweep, TAU, type P3 } from './sculpt';

// 용병과 주민, 야만인, 멀리 보이는 주인공을 그리는 가벼운 부품. 모두 이 게임을 위해 새로 디자인했다.
// 한 가지 설계에서 가까이 볼 모양(fine)과 멀리 볼 모양을 함께 만든다.
// 꼭짓점마다 색 갈래와 선택 번호(tone)를 적어 두고, 그릴 때 사람마다 색을 입히고 켤 부분을 고른다.
// 그래서 문명과 시대에 따라 차림이 달라도 부품의 수(그리기 호출)는 늘지 않는다.

/** 색 갈래: 0 정해진 색, 1 윗도리(무기와 방패에서는 진영의 천), 2 장비, 3 살, 4 머리털과 머리쓰개, 5 아랫도리, 6 꾸밈 */
type Tone = 0 | 1 | 2 | 3 | 4 | 5 | 6;
const FIX = 0, CLOTH = 1, GEAR = 2, SKIN = 3, HAIR = 4, LOWER = 5, TRIM = 6;
/** 한 높이의 타원 단면: [높이, 가로 반지름, 앞뒤 반지름, 앞뒤 중심, 좌우 중심] */
type Ring = [y: number, rx: number, rz: number, cz?: number, cx?: number];
const UP = new THREE.Vector3(0, 1, 0);

/**
 * 사람마다 다른 색을 입히고 켤 부분을 고르는 재질.
 * 색 갈래 1은 instanceColor, 2~6은 tintB~tintF를 쓴다.
 * 선택 번호가 있는 꼭짓점은 look에서 그 번호의 비트가 꺼져 있으면 한 점으로 모여 보이지 않는다.
 */
export function tintMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 });
  mat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 tone;\nattribute vec2 look;\nattribute vec3 tintB;\nattribute vec3 tintC;\nattribute vec3 tintD;\nattribute vec3 tintE;\nattribute vec3 tintF;')
      .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb = color * (tone.x < 0.5 ? vec3(1.0) : tone.x < 1.5 ? instanceColor : tone.x < 2.5 ? tintB : tone.x < 3.5 ? tintC : tone.x < 4.5 ? tintD : tone.x < 5.5 ? tintE : tintF);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (tone.y > 0.5) { int bit = int(tone.y + 0.5) - 1; int bits = int((bit < 22 ? look.x : look.y) + 0.5); if (((bits >> (bit < 22 ? bit : bit - 22)) & 1) == 0) transformed = vec3(0.0); }');
  };
  mat.customProgramCacheKey = () => 'people-tint-2';
  return mat;
}

/**
 * 부품마다 골라 켤 수 있는 부분의 이름. 한 부품에 44개까지 둘 수 있다.
 * 새 차림에 새 모양이 필요하면 여기에 이름을 보태고, 그 부품을 만드는 곳에서 `on(이름)` 뒤에 도형을 더한다.
 */
export const OPTIONS = {
  merc: ['hair', 'long', 'knot', 'band', 'helm', 'hat', 'jaws', 'crest', 'plume', 'fan', 'quill', 'tuft', 'pads', 'cloak', 'pelt', 'collar', 'sash', 'plate', 'hoops', 'quiver', 'scarf', 'belt', 'girdle', 'apron', 'robe', 'spots',
    // 굴뚝과 번갯불의 차림: 자락(옛 차림의 바탕)과 바지, 모자와 쇠 투구, 어깨 망토, 단추와 주머니, 멜빵과 배낭
    'skirt', 'slim', 'crown', 'brim', 'cap', 'peak', 'pot', 'kettle', 'feather', 'goggles', 'capelet', 'buttons', 'pockets', 'straps', 'pack'],
  band: ['hair', 'mop', 'hood', 'mantle', 'cap', 'brim', 'peak', 'fur', 'vest', 'studs', 'pockets', 'scarf', 'strap', 'pouch', 'quiver', 'jar', 'cape'],
  spear: ['leaf', 'ji', 'broad', 'tuft', 'flag'],
  blade: ['steel', 'khopesh', 'paddle'],
  club: ['stone', 'axe', 'maul', 'pick'],
  gun: ['box'],
  bow: ['stock'],
  shield: ['tRound', 'tFlat', 'tLobed', 'bRound', 'bFlat', 'boss', 'spine', 'patch', 'fringe', 'straps', 'slit'],
} as const;
export type Optional = keyof typeof OPTIONS;
/** 켤 부분을 비트로 적은 값 둘: 앞의 22개와 그 뒤의 22개 */
export type Mask = [number, number];
/** 멀리 볼 모양에서는 따로 만들지 않고 다른 부분이 대신하는 것 */
const FAR_AS: Record<string, string> = { helm: 'hair', tLobed: 'tFlat' };
/** 띄어 쓴 이름들을 켤 부분의 값으로 바꾼다. far면 멀리 볼 모양에 맞춘다. */
export function mask(part: Optional, names: string, far = false): Mask {
  const list: readonly string[] = OPTIONS[part], m: Mask = [0, 0];
  for (const word of names.split(' ')) {
    if (!word) continue;
    const i = list.indexOf((far && FAR_AS[word]) || word);
    if (i < 0) throw new Error(`${part}에 없는 부분: ${word}`);
    m[i < 22 ? 0 : 1] |= 1 << (i < 22 ? i : i - 22);
  }
  return m;
}

// ---------- 도형 ----------

/** 타원 단면을 아래에서 위로 이은 통. turn은 단면을 돌려 놓는 정도(한 바퀴가 1) */
function tube(rings: Ring[], seg: number, top = false, bottom = false, turn = 0): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [], n = rings.length;
  for (const [y, rx, rz, cz = 0, cx = 0] of rings) for (let i = 0; i < seg; i++) { const a = (i / seg + turn) * TAU; pos.push(cx + Math.sin(a) * rx, y, cz + Math.cos(a) * rz); }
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
/** 앞이 열린 통. 단면을 아래에서 위로 잇되 얼굴 쪽으로 open(각도)만큼 비우고, 안팎이 다 보이게 두 겹으로 만든다. */
function shell(rings: Ring[], seg: number, open: number): THREE.BufferGeometry {
  const pos: number[] = [], at = (j: number, i: number): P3 => { const [y, rx, rz, cz = 0] = rings[j], a = open / 2 + (i / seg) * (TAU - open); return [Math.sin(a) * rx, y, cz + Math.cos(a) * rz]; };
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < seg; i++) {
    const a = at(j, i), b = at(j, i + 1), c = at(j + 1, i), d = at(j + 1, i + 1);
    pos.push(...a, ...b, ...c, ...b, ...d, ...c, ...a, ...c, ...b, ...b, ...c, ...d);
  }
  return plain(pos);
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

/** 두께가 없는 얇은 판. 첫 점에서 부채꼴로 잇고 앞뒤에서 다 보이게 한다. */
function fin(...p: P3[]): THREE.BufferGeometry {
  const pos: number[] = [];
  for (let i = 1; i < p.length - 1; i++) pos.push(...p[0], ...p[i], ...p[i + 1], ...p[0], ...p[i + 1], ...p[i]);
  return plain(pos);
}
/** 깃털 하나. base에서 위로 뻗으며 옆으로 lean, 뒤로 tilt만큼 기운다. w는 너비의 반 */
function feather(base: P3, lean: number, tilt: number, len: number, w: number): THREE.BufferGeometry {
  const d: P3 = [Math.sin(lean), Math.cos(lean) * Math.cos(tilt), -Math.cos(lean) * Math.sin(tilt)], s: P3 = [Math.cos(lean), -Math.sin(lean) * Math.cos(tilt), Math.sin(lean) * Math.sin(tilt)];
  const at = (f: number, q: number): P3 => [base[0] + d[0] * len * f + s[0] * w * q, base[1] + d[1] * len * f + s[1] * w * q, base[2] + d[2] * len * f + s[2] * w * q];
  return fin(at(0, 0), at(0.6, -1), at(1, 0), at(0.6, 1));
}

/** 도형을 모아 부품 하나로 만든다. */
class Clay {
  private list: THREE.BufferGeometry[] = [];
  private opt = 0;
  /** options는 이 부품에서 골라 켤 수 있는 부분의 이름 */
  constructor(readonly fine: boolean, private options: readonly string[] = []) {}
  /** 이제부터 더하는 도형이 속할 부분을 정한다. 이름이 없으면 늘 보이는 바탕이다. */
  on(name = ''): this {
    this.opt = name ? this.options.indexOf(name) + 1 : 0;
    if (name && !this.opt) throw new Error(`없는 부분: ${name}`);
    return this;
  }
  /** tone이 0이 아니면 color는 입힐 색에 곱하는 밝기다. flat이면 면마다 각이 진다. */
  add(geo: THREE.BufferGeometry, color = '#ffffff', tone: Tone = FIX, flat = !this.fine): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (flat || !g.getAttribute('normal')) g.computeVertexNormals();
    g.deleteAttribute('uv');
    const n = g.getAttribute('position').count, c = new THREE.Color(color), col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const t = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { t[i * 2] = tone; t[i * 2 + 1] = this.opt; }
    g.setAttribute('tone', new THREE.BufferAttribute(t, 2));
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

/**
 * 몸 부품의 종류. 용병과 주민은 한 벌(merc)을, 야만인은 다른 한 벌(band)을 함께 쓰고 차림에 따라 부분을 골라 켠다.
 * 몸통의 너비는 모두 1로 만들고, 그릴 때 종류에 따라 옆과 앞뒤로 늘인다.
 */
export type BodyKind = 'merc' | 'band' | 'hero';
export const BODIES: BodyKind[] = ['merc', 'band', 'hero'];

const HEAD_Y = 1.7, HEAD: [number, number, number] = [0.152, 0.172, 0.162];
/** 머리의 높이 y에서 잰 반지름 [가로, 앞뒤]. m만큼 띄운다. */
const headAt = (y: number, m = 0): [number, number] => { const f = Math.sqrt(Math.max(0.02, 1 - ((y - HEAD_Y) / HEAD[1]) ** 2)); return [HEAD[0] * f + m, HEAD[2] * f + m]; };
/** 용병의 몸통 윤곽. 자락 끝에서 목까지 */
const TORSO: Ring[] = [[0.62, 0.228, 0.176], [0.8, 0.208, 0.158], [0.98, 0.172, 0.128], [1.08, 0.177, 0.131, 0.004], [1.2, 0.206, 0.147, 0.008], [1.31, 0.228, 0.148, 0.004], [1.39, 0.2, 0.126], [1.445, 0.115, 0.092], [1.48, 0.066, 0.064]];
/** 용병의 몸통을 높이 y에서 잰 단면. m만큼 띄운다. */
function torsoAt(y: number, m = 0): Ring {
  let i = 0;
  while (i < TORSO.length - 2 && TORSO[i + 1][0] < y) i++;
  const a = TORSO[i], b = TORSO[i + 1], t = clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
  return [y, lerp(a[1], b[1], t) + m, lerp(a[2], b[2], t) + m, lerp(a[3] ?? 0, b[3] ?? 0, t)];
}
/** 용병의 몸통 겉에 붙인 조각. 높이 y0~y1, 둘레의 각도 a0~a1(앞이 0, 왼쪽이 +)을 m만큼 띄워 덮는다. */
function patch(y0: number, y1: number, a0: number, a1: number, m: number, cols = 1, rows = 1): THREE.BufferGeometry {
  const pos: number[] = [], at = (a: number, y: number): P3 => { const [, rx, rz, cz = 0] = torsoAt(y, m); return [Math.sin(a) * rx, y, cz + Math.cos(a) * rz]; };
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const u0 = lerp(a0, a1, i / cols), u1 = lerp(a0, a1, (i + 1) / cols), v0 = lerp(y0, y1, j / rows), v1 = lerp(y0, y1, (j + 1) / rows);
    pos.push(...at(u0, v0), ...at(u1, v0), ...at(u1, v1), ...at(u0, v0), ...at(u1, v1), ...at(u0, v1));
  }
  return plain(pos);
}

/**
 * 몸통과 머리, 머리에 쓴 것과 몸에 걸친 것을 한 덩어리로 만든다. 발바닥이 0, 앞이 z+, 왼쪽이 x+.
 * 용병과 주민은 문명과 시대에 따라, 야만인은 무리의 시대에 따라 머리쓰개와 걸친 것을 골라 켜서 윤곽을 바꾼다.
 */
export function body(kind: BodyKind, F: boolean): THREE.BufferGeometry {
  const k = new Clay(F, kind === 'hero' ? [] : OPTIONS[kind]), S = F ? 10 : 6;
  /** 몸통 둘레를 반 칸 돌려 양옆에 꼭짓점을 둔다. 둘레를 줄여도 어깨 너비가 그대로다. */
  const T = F ? 0.5 / S : 0;
  /** 몸통의 단면. 멀리 볼 모양은 단면을 솎는다. */
  const R = (rings: Ring[]): Ring[] => (F ? rings : rings.filter((_, i) => i % 2 === 0 || i === rings.length - 1));
  const skirt = (hem: number, color: string, tone: Tone, flare = 1, floor = true) => k.add(tube(R([[hem, 0.228 * flare, 0.176 * flare], [(hem + 0.98) / 2, 0.208 * (1 + (flare - 1) * 0.5), 0.158 * (1 + (flare - 1) * 0.5)], [0.99, 0.172, 0.128]]), S, false, floor, T), color, tone);
  const chest = (color: string, tone: Tone) => k.add(tube(R([[0.97, 0.17, 0.126], [1.08, 0.177, 0.131, 0.004], [1.2, 0.206, 0.147, 0.008], [1.31, 0.228, 0.148, 0.004], [1.39, 0.2, 0.126], [1.445, 0.115, 0.092], [F ? 1.48 : 1.54, 0.066, 0.064]]), S, true, false, T), color, tone);
  const belt = (color: string, tone: Tone = FIX, h = 0.05) => { if (F) k.add(tube(R([[0.99 - h / 2, 0.183, 0.139], [0.99 + h / 2, 0.181, 0.137]]), S, false, false, T), color, tone); };
  /** 어깨에서 반대쪽 허리로 비스듬히 두른 띠 */
  const sash = (h: number, color: string, tone: Tone = FIX) => k.add(tube(R([[-h, 0.28, 0.169], [h, 0.28, 0.169]]), S, false, false, T).rotateZ(0.62).translate(0, 1.2, 0.004), color, tone);
  const head = (brows = false, w = F ? 12 : 6, h = F ? 9 : 4, fat = 1) => {
    k.add(orb(0, HEAD_Y, 0.01, HEAD[0] * fat, HEAD[1], HEAD[2] * fat, w, h), '#ffffff', SKIN);
    if (!F) return;
    k.add(tube([[1.44, 0.062, 0.06], [1.57, 0.058, 0.058]], 6), '#e6e6e6', SKIN);
    for (const q of [-1, 1]) {
      k.add(new THREE.CircleGeometry(1, 6).scale(0.02, 0.027, 1).rotateY(q * 0.36).translate(q * 0.057, 1.716, 0.163), '#2a2422');
      if (brows) k.add(slab(0.062, 0.015, 0.014, q * 0.056, 1.762, 0.156, 0, q * 0.36, q * -0.32), '#ffffff', HAIR, true);
    }
    k.add(spike([0, 1.69, 0.165], [0, 1.672, 0.197], 0.02, 3), '#dedede', SKIN);
  };
  /** 머리털. to까지 덮고 tilt만큼 뒤로 젖혀 이마를 드러낸다. */
  const hair = (s = 1.07, to = 0.56, tilt = -0.55, w = F ? 12 : 6, h = F ? 4 : 2) => k.add(dome(0, HEAD_Y + 0.004, 0.004, HEAD[0] * s, HEAD[1] * s, HEAD[2] * s, w, h, 0, Math.PI * to, 0, TAU, tilt), '#ffffff', HAIR);
  /** 등 뒤로 늘어진 망토. 어깨(top)에서 자락(hem)으로 가며 넓어지고 몸에서 떨어진다. w는 어깨에서 잰 반 너비, z는 어깨에서의 앞뒤 자리 */
  const drape = (top: number, hem: number, w: number, z: number, color: string, tone: Tone = FIX) =>
    k.add(tube([[hem, w * 1.2, 0.06, z - 0.085], [(top + hem) / 2, w * 1.12, 0.075, z - 0.04], [top, w, 0.085, z]], F ? 8 : 6, false, true), color, tone);

  switch (kind) {
    case 'merc': { // 용병: 바탕은 윗도리와 머리뿐이고 나머지는 문명과 시대의 차림에 따라 골라 켠다
      const GREEN = ['#3f9a52', '#2f7f46'];
      chest('#f4f4f4', CLOTH); head(false, F ? 10 : 6, F ? 6 : 3, F ? 1 : 1.1);
      // 아랫도리: 무릎 위까지 내려오는 자락(큰길까지의 차림과 새 시대의 긴 겉옷), 또는 바지 위로 짧은 웃옷의 끝단만 내려온 것(번갯불)
      k.on('skirt'); skirt(0.62, '#ffffff', LOWER, 1, F);
      k.on('slim').add(tube(R([[0.8, 0.172, 0.13], [0.9, 0.18, 0.136], [0.985, 0.168, 0.125]]), S, false, true, T), '#ffffff', LOWER).add(tube([[0.9, 0.189, 0.142], [0.99, 0.172, 0.128]], S, false, true, T), '#e6e6e6', CLOTH);
      // 머리: 짧은 머리털, 어깨까지 내려온 머리털(가발, 목 가리개), 상투, 고깔, 부리나 턱 모양의 투구 앞
      k.on('hair'); hair(F ? 1.12 : 1.17, 0.56, -0.55, F ? 10 : 5, F ? 4 : 2);
      k.on('long').add(F ? tube([[1.42, 0.15, 0.1, -0.072], [1.56, 0.175, 0.14, -0.052], [1.76, 0.15, 0.15, -0.012]], 10) : tube([[1.42, 0.2, 0.15, -0.075], [1.74, 0.235, 0.2, -0.045]], 4, false, false, 0.125), '#ededed', HAIR);
      k.on('knot').add(orb(0, 1.905, -0.035, 0.048, 0.055, 0.048, F ? 5 : 4, F ? 3 : 2), '#ffffff', HAIR);
      k.on('hat').add(new THREE.ConeGeometry(0.3, 0.17, F ? 10 : 6, 1, true).translate(0, 1.885, 0), '#cdb57e');
      k.on('jaws').add(spike([0, 1.8, 0.1], [0, 1.765, 0.33], 0.09, F ? 4 : 3), '#ffffff', TRIM);
      if (F) {
        k.on('band').add(tube([[1.755, ...headAt(1.755, 0.038), 0.008], [1.8, ...headAt(1.8, 0.038), 0.008]], 10), '#ffffff', TRIM);
        // 투구: 눈썹 위까지 덮은 둥근 그릇, 이마를 두른 밝은 테, 뒤통수와 목만 가리는 드림. 머리털처럼 보이지 않게 얼굴 옆은 틔운다
        const hx = HEAD[0] * 1.13, hy = HEAD[1] * 1.13, hz = HEAD[2] * 1.13, brow = 0.42 * Math.PI, by = HEAD_Y + hy * Math.cos(brow), bx = hx * Math.sin(brow), bz = hz * Math.sin(brow);
        k.on('helm').add(dome(0, HEAD_Y, 0.004, hx, hy, hz, 10, 2, 0, brow), '#e4e4e4', HAIR)
          .add(tube([[by - 0.024, bx + 0.017, bz + 0.017, 0.004], [by + 0.012, bx + 0.01, bz + 0.01, 0.004]], 10), '#ffffff', HAIR)
          .add(shell([[1.575, hx * 1.05, hz * 1.12, -0.014], [by - 0.02, bx + 0.004, bz + 0.004, 0.004]], 5, 0.56 * TAU), '#d0d0d0', HAIR);
        k.on('hat').add(new THREE.CircleGeometry(0.3, 10).rotateX(Math.PI / 2).translate(0, 1.8, 0), '#a8935f');
        k.on('jaws').add(spike([0, 1.545, 0.05], [0, 1.535, 0.24], 0.06, 4), '#f0f0f0', TRIM);
        // 투구 위: 앞뒤로 선 볏, 곧은 깃 셋, 뒤로 펼친 깃털 부채, 상투에 꽂은 깃 둘, 꼭대기의 술
        k.on('crest').add(sweep([[0, 1.82, -0.165], [0, 1.915, -0.07], [0, 1.925, 0.04], [0, 1.87, 0.135]], () => [0.06, 0.022], 3, 3, new THREE.Vector3(1, 0, 0)), '#ffffff', TRIM, true);
        k.on('plume').add(orb(0, 0.14, 0, 0.03, 0.15, 0.014, 4, 2).translate(0, 1.87, -0.01), '#ffffff', TRIM);
        for (const q of [-1, 1]) k.add(orb(0, 0.13, 0, 0.027, 0.135, 0.013, 4, 2).rotateZ(-q * 0.24).translate(q * 0.045, 1.86, -0.01), '#2a2422');
        k.on('fan');
        for (let i = -2; i <= 2; i++) k.add(feather([0, 1.83, -0.13], i * 0.42, 0.5, 0.34, 0.04), GREEN[(i + 2) % 2]);
        k.on('quill');
        for (const q of [-1, 1]) k.add(feather([q * 0.015, 1.93, -0.04], q * 0.22, 0.15, 0.23, 0.028), GREEN[q > 0 ? 0 : 1]);
        k.on('tuft').add(orb(0, 1.95, -0.012, 0.036, 0.062, 0.036, 5, 3), '#ffffff', TRIM);
        // 어깨와 등: 어깨받이, 오른어깨에서 여민 망토(자락 끝은 꾸밈 색), 한쪽 어깨에 걸친 가죽이나 천, 화살통
        k.on('pads');
        for (const q of [-1, 1]) k.add(dome(q * 0.268, 1.38, 0, 0.115, 0.08, 0.12, 6, 2, 0, Math.PI * 0.55), '#e6e6e6', GEAR);
        const cw = 0.175, cz = -0.095;
        k.on('cloak').add(tube([[1.3, 0.25, 0.166, 0.004], [1.405, 0.2, 0.131]], S, false, false, T), '#f4f4f4', GEAR)
          .add(tube([[0.81, cw * 1.183, 0.063, cz - 0.076], [1.075, cw * 1.12, 0.075, cz - 0.04], [1.41, cw, 0.085, cz]], 6, true, false, 1 / 12), '#e2e2e2', GEAR)
          .add(tube([[0.74, cw * 1.2, 0.06, cz - 0.085], [0.81, cw * 1.183, 0.063, cz - 0.076]], 6, false, true, 1 / 12), '#ffffff', TRIM)
          .add(orb(-0.15, 1.435, 0.085, 0.036, 0.032, 0.036, 4, 2), '#ffffff', GEAR);
        k.on('pelt').add(orb(0.17, 1.39, -0.01, 0.2, 0.1, 0.17, 6, 3), '#ffffff', GEAR).add(tube([[-0.05, 0.283, 0.171], [0.05, 0.283, 0.171]], S, false, false, T).rotateZ(0.62).translate(0, 1.2, 0.004), '#e0e0e0', GEAR);
        k.on('quiver').add(stick([0.1, 1.0, -0.18], [-0.13, 1.45, -0.19], 0.052, 0.058, 5), '#6b4a32').add(slab(0.07, 0.09, 0.06, -0.15, 1.49, -0.19), '#efe6cf');
        // 가슴과 목: 넓은 구슬 목걸이, 엇맨 흰 띠(엇갈려 여민 깃), 가슴판, 가로로 두른 띠 갑옷, 목수건
        k.on('collar').add(tube([[1.385, 0.215, 0.14, 0.002], [1.425, 0.16, 0.118]], S, false, false, T), '#ffffff', TRIM).add(tube([[1.425, 0.16, 0.118], [1.462, 0.1, 0.088]], S, false, false, T), '#2fa39a');
        k.on('sash'); sash(0.03, '#efe8d6');
        k.on('plate').add(patch(1.13, 1.37, -0.62, 0.62, 0.016, 2, 2), '#f0f0f0', GEAR);
        k.on('hoops');
        for (const y of [1.02, 1.15]) k.add(tube([torsoAt(y, 0.012), torsoAt(y + 0.06, 0.012)], S, false, false, T), '#c2c2c2', GEAR);
        k.on('scarf').add(tube([[1.405, 0.19, 0.128], [1.49, 0.085, 0.08]], S, false, false, T), '#ffffff', TRIM);
        // 허리와 자락: 가죽띠, 넓은 허리띠, 앞으로 늘어진 자락, 무릎 아래까지 내려오는 긴 옷, 검은 얼룩무늬
        k.on('belt').add(tube([[0.965, 0.184, 0.14], [1.015, 0.183, 0.139]], S, false, false, T), '#5a3524');
        k.on('girdle').add(tube([[0.93, 0.196, 0.15], [1.035, 0.188, 0.143]], S, false, false, T), '#ffffff', TRIM);
        k.on('apron').add(slab(0.1, 0.27, 0.014, 0, 0.83, 0.168, -0.13), '#f2f2f2', TRIM);
        k.on('robe').add(tube([[0.46, 0.262, 0.205], [0.74, 0.224, 0.172], [0.995, 0.177, 0.133]], S, false, true, T), '#f0f0f0', LOWER);
        // 굴뚝과 번갯불의 머리쓰개. 머리털과 따로 칠하도록 장비 색으로 그린다: 위가 판판한 모자와 넓은 챙, 둥근 천 모자와 앞챙, 쇠 투구와 철모의 챙
        /** 머리에 쓴 둥근 것의 높이 y에서 잰 반지름 [가로, 앞뒤]. sx, sy는 머리에 견준 크기 */
        const capAt = (sx: number, sy: number, y: number, m = 0): [number, number] => { const f = Math.sqrt(Math.max(0, 1 - ((y - HEAD_Y) / (HEAD[1] * sy)) ** 2)); return [HEAD[0] * sx * f + m, HEAD[2] * sx * f + m]; };
        k.on('crown').add(tube([[1.782, 0.166, 0.176, 0.006], [1.86, 0.158, 0.168, 0.004], [1.925, 0.146, 0.156, 0.002]], 10, true), '#ffffff', GEAR)
          .add(tube([[1.786, 0.1695, 0.1795, 0.006], [1.824, 0.1655, 0.1755, 0.005]], 10), '#ffffff', TRIM);
        k.on('brim').add(tube([[1.778, 0.16, 0.17, 0.006], [1.785, 0.262, 0.278, 0.006], [1.8, 0.16, 0.17, 0.006]], 10), '#dcdcdc', GEAR);
        { const sx = 1.15, sy = 1.15 * 1.06, to = 0.38 * Math.PI, cy = HEAD_Y + HEAD[1] * sy * Math.cos(to), [cx, cz2] = capAt(sx, sy, cy);
          k.on('cap').add(dome(0, HEAD_Y, 0.002, HEAD[0] * sx, HEAD[1] * sy, HEAD[2] * sx, 10, 3, 0, to), '#ffffff', GEAR)
            .add(tube([[cy - 0.004, cx + 0.006, cz2 + 0.006, 0.002], [cy + 0.03, ...capAt(sx, sy, cy + 0.03, 0.006), 0.002]], 10), '#ffffff', TRIM);
          k.on('peak').add(fin([-0.105, cy + 0.006, cz2 - 0.03], [0.105, cy + 0.006, cz2 - 0.03], [0.07, cy - 0.018, cz2 + 0.11], [-0.07, cy - 0.018, cz2 + 0.11]), '#8f8f8f', GEAR); }
        { const s = 1.17, to = 0.37 * Math.PI, py = HEAD_Y + HEAD[1] * s * Math.cos(to), [px, pz] = capAt(s, s, py);
          k.on('pot').add(dome(0, HEAD_Y, 0.002, HEAD[0] * s, HEAD[1] * s, HEAD[2] * s, 10, 3, 0, to), '#ffffff', GEAR)
            .add(tube([[py - 0.022, px + 0.024, pz + 0.024, 0.002], [py + 0.004, px + 0.004, pz + 0.004, 0.002]], 10), '#d4d4d4', GEAR)
            .add(tube([[py + 0.006, ...capAt(s, s, py + 0.006, 0.005), 0.002], [py + 0.032, ...capAt(s, s, py + 0.032, 0.005), 0.002]], 10), '#ffffff', TRIM);
          k.on('kettle').add(tube([[py - 0.012, px + 0.004, pz + 0.004, 0.002], [py - 0.02, px + 0.07, pz + 0.07, 0.002], [py - 0.004, px + 0.004, pz + 0.004, 0.002]], 10), '#e2e2e2', GEAR); }
        // 모자 띠 왼쪽에 꽂은 깃 둘, 모자 앞에 올려 쓴 금테 보안경
        k.on('feather').add(feather([0.15, 1.79, -0.02], 0.38, 0.32, 0.27, 0.042), GREEN[0]).add(feather([0.152, 1.79, 0.035], 0.6, 0.05, 0.18, 0.034), '#c23b34');
        k.on('goggles').add(tube([[1.816, 0.1515, 0.166, 0.002], [1.84, 0.134, 0.1465, 0.002]], 10), '#6b4a30');
        for (const q of [-1, 1]) {
          const lens = (r: number, out: number) => new THREE.CircleGeometry(r, 6).translate(0, 0, out).rotateX(-0.5).rotateY(q * 0.34).translate(q * 0.056, 1.83, 0.158);
          k.add(lens(0.034, 0), '#e2b23c').add(lens(0.021, 0.0025), '#5f7f8c');
        }
        // 어깨를 덮는 짧은 망토와 끝단의 밝은 줄, 놋쇠 단추 두 줄, 가슴 주머니 둘
        k.on('capelet').add(tube([[1.25, 0.335, 0.2, 0.002], [1.33, 0.328, 0.19, 0.004], [1.41, 0.236, 0.142, 0.002], [1.456, 0.128, 0.102]], S, false, false, T), '#ffffff', TRIM)
          .add(tube([[1.248, 0.338, 0.203, 0.002], [1.276, 0.335, 0.199, 0.003]], S, false, false, T), '#e6dcc0');
        k.on('buttons');
        for (const y of [1.07, 1.16, 1.25, 1.34]) for (const q of [-1, 1]) { const [, rx, rz, cz3 = 0] = torsoAt(y, 0.006), a = q * 0.24; k.add(new THREE.CircleGeometry(0.014, 5).rotateY(a).translate(Math.sin(a) * rx, y, cz3 + Math.cos(a) * rz), '#d9ab4a'); }
        k.on('pockets');
        for (const q of [-1, 1]) k.add(patch(1.17, 1.27, q * 0.52 - 0.17, q * 0.52 + 0.17, 0.007), '#d2d2d2', CLOTH).add(patch(1.25, 1.282, q * 0.52 - 0.185, q * 0.52 + 0.185, 0.011), '#b4b4b4', CLOTH);
        // 가죽 멜빵: 가슴과 등을 내려와 허리띠에 닿고, 위에서 내려다봐도 끊기지 않게 어깨 위를 잇는다. 허리 앞에는 주머니 둘
        k.on('straps');
        { const over: [number, number][] = [[0.104, 1.394], [0.08, 1.424], [0.042, 1.449], [0, 1.458], [-0.042, 1.449], [-0.08, 1.424], [-0.104, 1.394]];
          for (const q of [-1, 1]) {
            k.add(patch(1.0, 1.392, q * 0.7 - 0.07, q * 0.7 + 0.07, 0.016, 1, 4), '#5d3d2a').add(patch(1.0, 1.392, Math.PI + q * 0.7 - 0.07, Math.PI + q * 0.7 + 0.07, 0.016, 1, 4), '#553726');
            for (let i = 0; i < over.length - 1; i++) { const [z0, y0] = over[i], [z1, y1] = over[i + 1]; k.add(fin([q * 0.105, y0, z0], [q * 0.155, y0, z0], [q * 0.155, y1, z1], [q * 0.105, y1, z1]), '#5d3d2a'); }
            k.add(slab(0.075, 0.07, 0.04, q * 0.1, 0.96, 0.158), '#6a4a34');
          } }
        // 배낭: 덮개와 꾸밈 색 띠, 위에 얹은 담요
        k.on('pack').add(tube([[1.03, 0.125, 0.07, -0.212], [1.2, 0.138, 0.082, -0.222], [1.35, 0.122, 0.07, -0.208]], 8, true, true), '#c6c6c6', CLOTH)
          .add(slab(0.2, 0.11, 0.014, 0, 1.3, -0.288, 0.12), '#a9a9a9', CLOTH).add(slab(0.205, 0.028, 0.016, 0, 1.262, -0.297, 0.12), '#ffffff', TRIM)
          .add(stick([-0.125, 1.395, -0.205], [0.125, 1.395, -0.205], 0.042, 0.042, 6), '#8f8468');
        k.on('spots');
        for (const [a, y] of [[0.5, 1.08], [-0.6, 1.21], [0.15, 1.3], [-0.2, 1.04], [1.0, 1.24], [-1.1, 1.3], [1.5, 1.12], [-1.6, 1.1], [2.6, 1.1], [-2.7, 1.25], [3.2, 1.32], [-2.2, 1.05]]) k.add(patch(y - 0.028, y + 0.028, a - 0.11, a + 0.11, 0.007), '#2a2420');
      } else { // 멀리서는 윤곽과 색을 바꾸는 것만 남긴다. 투구는 머리털 자리에 머리쓰개의 색을 입혀 대신한다.
        k.on('crest').add(fin([0, 1.84, 0.14], [0, 1.99, 0.05], [0, 1.99, -0.08], [0, 1.8, -0.18]), '#ffffff', TRIM);
        k.on('plume').add(fin([-0.06, 1.88, 0], [0.06, 1.88, 0], [0.1, 2.14, -0.03], [-0.1, 2.14, -0.03]), '#ffffff', TRIM);
        k.on('fan').add(fin([0, 1.8, -0.13], [0.24, 2, -0.21], [0, 2.12, -0.26], [-0.24, 2, -0.21]), GREEN[0]);
        k.on('quill').add(fin([0, 1.92, -0.04], [0.09, 2.15, -0.08], [-0.09, 2.15, -0.08]), GREEN[0]);
        k.on('pads').add(tube([[1.3, 0.3, 0.15], [1.42, 0.2, 0.13]], 6), '#e6e6e6', GEAR);
        k.on('cloak').add(tube([[0.74, 0.3, 0.085, -0.18], [1.41, 0.25, 0.12, -0.095]], 4, false, true, 0.125), '#e2e2e2', GEAR);
        k.on('pelt').add(orb(0.17, 1.39, -0.01, 0.2, 0.1, 0.17, 4, 2), '#ffffff', GEAR);
        k.on('quiver').add(stick([0.1, 1.0, -0.18], [-0.13, 1.45, -0.19], 0.052, 0.058, 3, false), '#6b4a32');
        k.on('collar').add(tube([[1.385, 0.222, 0.146], [1.44, 0.17, 0.115]], 6), '#ffffff', TRIM);
        k.on('plate').add(patch(1.13, 1.37, -0.62, 0.62, 0.02, 2, 1), '#f0f0f0', GEAR);
        k.on('girdle').add(tube([[0.93, 0.2, 0.154], [1.035, 0.19, 0.146]], 6), '#ffffff', TRIM);
        k.on('apron').add(plain([-0.05, 0.7, 0.185, 0.05, 0.7, 0.185, 0.05, 0.965, 0.152, -0.05, 0.7, 0.185, 0.05, 0.965, 0.152, -0.05, 0.965, 0.152]), '#f2f2f2', TRIM);
        k.on('robe').add(tube([[0.46, 0.262, 0.205], [0.995, 0.18, 0.136]], 6), '#f0f0f0', LOWER);
        // 새 시대의 머리쓰개와 망토, 배낭. 멀리 볼 머리털(1.17배)보다 크게 둔다
        k.on('crown').add(tube([[1.782, 0.17, 0.18], [1.925, 0.15, 0.16]], 5, true), '#ffffff', GEAR);
        k.on('brim').add(new THREE.ConeGeometry(0.275, 0.03, 6, 1, true).translate(0, 1.795, 0), '#dcdcdc', GEAR);
        k.on('cap').add(dome(0, HEAD_Y, 0.002, 0.185, 0.215, 0.2, 6, 2, 0, 0.4 * Math.PI), '#ffffff', GEAR);
        k.on('pot').add(dome(0, HEAD_Y, 0.002, 0.19, 0.21, 0.205, 6, 2, 0, 0.42 * Math.PI), '#ffffff', GEAR);
        k.on('kettle').add(new THREE.ConeGeometry(0.25, 0.03, 6, 1, true).translate(0, 1.775, 0), '#e2e2e2', GEAR);
        k.on('capelet').add(tube([[1.25, 0.335, 0.2], [1.45, 0.14, 0.11]], 6), '#ffffff', TRIM);
        k.on('pack').add(slab(0.27, 0.34, 0.15, 0, 1.2, -0.215), '#c6c6c6', CLOTH);
      }
      break;
    }
    case 'band': { // 야만인: 바탕은 낡은 윗도리와 아랫도리, 머리뿐이고 나머지는 무리의 시대에 따라 골라 켠다. 떠돌이와 도적 떼의 차림만 쓴다.
      const IRON = '#8f959a', DARK = '#3d2f26';
      skirt(0.72, '#ffffff', LOWER, 1.03, F); chest('#f6f6f6', CLOTH); belt('#b3a17c', FIX, 0.04); head(false, F ? 10 : 6, F ? 6 : 3, F ? 1 : 1.1);
      // 머리: 헝클어진 머리털과 삐친 가닥, 어깨까지 덮는 두건, 귀와 목을 가리는 가죽 모자, 챙 넓은 모자, 앞챙 모자와 그 위에 올려 쓴 보안경
      k.on('hair'); hair(F ? 1.12 : 1.17, 0.58, -0.58, F ? 8 : 5, F ? 3 : 2);
      k.on('mop');
      for (const [x, y, z] of (F ? [[0, 0.9, -0.4], [0.5, 0.8, -0.3], [-0.5, 0.8, -0.3], [0.6, 0.3, -0.7], [-0.55, 0.25, -0.8]] : [[0, 0.9, -0.4], [0.6, 0.5, -0.6], [-0.6, 0.5, -0.6]]) as P3[])
        k.add(spike([x * 0.13, HEAD_Y + y * 0.14, z * 0.14], [x * 0.3, HEAD_Y + y * 0.31, z * 0.32], 0.06, F ? 4 : 3), '#ffffff', HAIR);
      /** 머리를 덮는 둥근 쓰개. brow는 꼭대기에서 잰 각도로, 이만큼 내려와 이마를 덮는다. 가장자리의 [높이, 가로 반지름, 앞뒤 반지름]을 돌려준다. */
      const crown = (s: number, brow: number, color: string): [number, number, number] => {
        const hx = HEAD[0] * s, hy = HEAD[1] * s, hz = HEAD[2] * s * 1.03;
        k.add(dome(0, HEAD_Y, 0.002, hx, hy, hz, F ? 10 : 6, 2, 0, brow), color, GEAR);
        return [HEAD_Y + hy * Math.cos(brow), hx * Math.sin(brow), hz * Math.sin(brow)];
      };
      k.on('hood');
      { const [by, bx, bz] = crown(1.17, 0.36 * Math.PI, '#ffffff');
        if (F) k.add(shell([[1.45, 0.2, 0.172, -0.022], [1.61, 0.186, 0.19, -0.012], [by, bx + 0.003, bz + 0.003, 0.002]], 6, 0.3 * TAU), '#e6e6e6', GEAR).add(spike([0, 1.87, -0.12], [0, 1.73, -0.3], 0.065, 4), '#dcdcdc', GEAR);
        else k.add(shell([[1.46, 0.22, 0.2, -0.03], [by, bx, bz, 0.002]], 3, 0.36 * TAU), '#e6e6e6', GEAR); }
      k.on('mantle').add(tube(R(F ? [[1.26, 0.264, 0.186, -0.004], [1.38, 0.236, 0.16, -0.002], [1.46, 0.14, 0.115]] : [[1.26, 0.27, 0.19, -0.004], [1.45, 0.15, 0.12]]), S, false, false, T), '#f0f0f0', GEAR);
      k.on('cap');
      { const [by, bx, bz] = crown(1.14, 0.4 * Math.PI, '#ffffff');
        if (F) k.add(tube([[by - 0.022, bx + 0.012, bz + 0.012, 0.002], [by + 0.012, bx + 0.007, bz + 0.007, 0.002]], 10), IRON).add(shell([[1.585, HEAD[0] * 1.2, HEAD[2] * 1.26, -0.012], [by - 0.018, bx + 0.003, bz + 0.003, 0.002]], 5, 0.5 * TAU), '#dedede', GEAR); }
      k.on('brim');
      if (F) k.add(tube([[1.8, 0.156, 0.168, -0.004], [1.9, 0.14, 0.15, -0.004], [1.93, 0.1, 0.11, -0.004]], 8, true), '#ffffff', GEAR).add(tube([[1.792, 0.156, 0.168, -0.004], [1.797, 0.278, 0.294, -0.004], [1.81, 0.156, 0.168, -0.004]], 8), '#e2e2e2', GEAR);
      else k.add(tube([[1.8, 0.16, 0.17], [1.93, 0.12, 0.13]], 5, true), '#ffffff', GEAR).add(new THREE.ConeGeometry(0.3, 0.04, 5, 1, true).translate(0, 1.8, 0), '#e2e2e2', GEAR);
      k.on('peak').add(tube(F ? [[1.775, 0.162, 0.176, 0], [1.862, 0.152, 0.164, -0.004], [1.9, 0.11, 0.12, -0.006]] : [[1.775, 0.165, 0.178], [1.89, 0.125, 0.135]], F ? 8 : 5, true), '#ffffff', GEAR)
        .add(fin([-0.1, 1.792, 0.16], [0.1, 1.792, 0.16], [0.07, 1.768, 0.285], [-0.07, 1.768, 0.285]), '#3a3d38');
      if (F) {
        k.add(tube([[1.822, 0.162, 0.175, -0.002], [1.852, 0.158, 0.171, -0.0035]], 8), '#2a2f31');
        for (const q of [-1, 1]) k.add(new THREE.CircleGeometry(0.03, 5).rotateY(q * 0.3).translate(q * 0.055, 1.837, 0.174), '#9fb2b8');
      }
      // 어깨와 몸: 한쪽 어깨에 걸친 털가죽, 가죽 조끼와 거기 박은 징, 주머니, 목수건, 어깨에서 허리로 맨 띠
      k.on('fur').add(orb(0.19, 1.385, -0.01, 0.19, 0.105, 0.17, F ? 6 : 4, F ? 3 : 2), '#ffffff', GEAR);
      if (F) {
        for (const [x, y, z] of [[0.3, 1.31, 0.1], [0.36, 1.33, -0.02], [0.3, 1.3, -0.13], [0.12, 1.3, 0.14]] as P3[]) k.add(spike([x * 0.92, y + 0.05, z * 0.9], [x, y - 0.07, z], 0.045, 3), '#eadfcd', GEAR);
        sash(0.05, '#dcdcdc', GEAR);
      }
      k.on('vest').add(tube(F ? [torsoAt(0.99, 0.013), torsoAt(1.2, 0.013), torsoAt(1.31, 0.013), torsoAt(1.39, 0.013)] : [torsoAt(0.99, 0.02), torsoAt(1.2, 0.02), torsoAt(1.39, 0.02)], S, false, false, T), '#ffffff', GEAR);
      k.on('scarf').add(tube([[1.4, 0.192, 0.13], [1.49, 0.086, 0.081]], S, false, false, T), '#ffffff', TRIM);
      if (F) {
        k.add(fin([-0.09, 1.43, 0.128], [0.09, 1.43, 0.128], [0, 1.27, 0.166]), '#e8e8e8', TRIM);
        k.on('studs');
        for (const y of [1.1, 1.27]) for (const a of [-0.55, 0, 0.55]) { const [, rx, rz, cz = 0] = torsoAt(y, 0.013); k.add(spike([Math.sin(a) * rx, y, cz + Math.cos(a) * rz], [Math.sin(a) * (rx + 0.022), y, cz + Math.cos(a) * (rz + 0.022)], 0.018, 3), IRON); }
        k.on('pockets');
        for (const q of [-1, 1]) k.add(patch(1.2, 1.3, q * 0.5 - 0.2, q * 0.5 + 0.2, 0.021), '#d9d9d9', GEAR).add(patch(1.275, 1.305, q * 0.5 - 0.22, q * 0.5 + 0.22, 0.026), '#bdbdbd', GEAR).add(slab(0.09, 0.09, 0.04, q * 0.105, 1.055, 0.158), '#cfcfcf', GEAR);
        k.on('strap'); sash(0.03, DARK);
        // 허리와 등: 돌이나 화약을 담은 주머니, 화살통, 심지를 꽂은 화약 단지, 끝이 해진 누더기 망토
        k.on('pouch').add(orb(0.2, 0.9, 0.06, 0.085, 0.1, 0.075, 5, 3), '#b3a17c');
        k.on('jar').add(orb(-0.205, 0.87, 0.04, 0.078, 0.086, 0.078, 6, 3), '#4a443f').add(stick([-0.205, 0.94, 0.04], [-0.205, 0.99, 0.04], 0.03, 0.036, 4), '#6a625b').add(stick([-0.205, 0.99, 0.04], [-0.17, 1.05, 0.06], 0.008, 0.008, 3, false), '#d8ccaa');
      }
      k.on('quiver').add(stick([0.1, 1.0, -0.18], [-0.13, 1.45, -0.19], 0.052, 0.058, F ? 5 : 3, F), '#6b4a32');
      if (F) k.add(slab(0.07, 0.09, 0.06, -0.15, 1.49, -0.19), '#efe6cf');
      k.on('cape');
      if (F) {
        drape(1.36, 0.58, 0.2, -0.105, '#f0f0f0', TRIM);
        k.add(tube(R([[1.3, 0.272, 0.192, -0.004], [1.45, 0.15, 0.122]]), S, false, false, T), '#ffffff', TRIM);
        for (const [x, w, drop] of [[-0.19, 0.06, 0.13], [-0.06, 0.07, 0.07], [0.08, 0.06, 0.15], [0.19, 0.05, 0.09]]) k.add(fin([x - w, 0.585, -0.19], [x + w, 0.585, -0.19], [x, 0.585 - drop, -0.2]), '#d0d0d0', TRIM);
      } else k.add(tube([[0.56, 0.29, 0.085, -0.19], [1.38, 0.24, 0.12, -0.1]], 4, false, true, 0.125), '#e2e2e2', TRIM);
      break;
    }
    case 'hero': { // 멀리 보이는 주인공: 진영 색 옷과 망토, 직업 색(장비 갈래) 목도리
      skirt(0.74, '#ffffff', CLOTH, 1.04); chest('#f0f0f0', CLOTH); belt('#6f4a33');
      k.add(tube(R([[1.4, 0.165, 0.128], [1.455, 0.135, 0.11], [1.51, 0.085, 0.08]]), S, false, false, T), '#ffffff', GEAR);
      drape(1.4, 0.72, 0.17, -0.09, '#b4b4b4', CLOTH);
      head(); hair(1.08, 0.6, -0.6);
      break;
    }
  }
  return k.build(true);
}

// ---------- 팔다리 ----------
// 관절이 원점이고 아래(y-)로 뻗는다. 좌우를 따로 만들지 않도록 손과 발은 대칭이다.

// 다른 사람은 8~15m에서 보므로 둘레는 6모다. 반 칸 돌려 양옆에 꼭짓점을 두고, 앞뒤 굵기는 그만큼 키워 둔다.
const LIMB = 1 / 12;
/** 발. 발목에서 발끝으로 가며 낮아지고 좁아진다. 단면은 [앞뒤 자리, 반 너비, 발등 높이]이고 발바닥은 y0 */
function foot(y0: number, rings: [number, number, number][]): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [], n = (rings.length - 1) * 4;
  for (const [z, w, top] of rings) pos.push(-w, y0, z, w, y0, z, w * 0.8, top, z, -w * 0.8, top, z);
  for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < 4; i++) { const a = j * 4 + i, b = j * 4 + ((i + 1) % 4), c = a + 4, d = b + 4; idx.push(a, b, c, b, d, c); }
  idx.push(0, 2, 1, 0, 3, 2, n, n + 1, n + 2, n, n + 2, n + 3);
  return indexed(pos, idx);
}
/** 넓적다리. 길이 0.45. 위쪽 끝은 늘 옷자락 속에 있어 막지 않는다. */
export const thigh = () => new Clay(true).add(tube([[-0.45, 0.06, 0.069], [-0.2, 0.082, 0.094], [0.03, 0.08, 0.09]], 6, false, true, LIMB), '#ffffff', CLOTH).build();
/** 정강이와 발. 길이 0.5. 신은 장비 갈래 색 */
export const shin = () => new Clay(true)
  .add(tube([[-0.3, 0.05, 0.058], [-0.14, 0.066, 0.078, -0.006], [0, 0.062, 0.072], [0.03, 0.05, 0.058]], 6, true, false, LIMB), '#ffffff', CLOTH)
  .add(tube([[-0.5, 0.056, 0.07, 0.004], [-0.44, 0.06, 0.074, 0.004], [-0.29, 0.057, 0.066]], 6, false, true, LIMB), '#ffffff', GEAR)
  .add(foot(-0.5, [[-0.02, 0.05, -0.43], [0.125, 0.056, -0.452], [0.2, 0.04, -0.476]]), '#f0f0f0', GEAR, true).build();
/** 위팔. 길이 0.26 */
export const upperArm = () => new Clay(true).add(tube([[-0.26, 0.044, 0.052], [-0.13, 0.054, 0.063], [-0.02, 0.064, 0.074], [0.04, 0.045, 0.053]], 6, true, true, LIMB), '#ffffff', CLOTH).build();
/** 아래팔과 손. 손바닥 가운데가 0.275 아래다. 소맷부리는 장비 갈래, 손은 살 갈래 색 */
export const forearm = () => new Clay(true)
  .add(tube([[-0.21, 0.036, 0.043], [-0.1, 0.048, 0.056], [0, 0.046, 0.054], [0.025, 0.035, 0.04]], 6, true, false, LIMB), '#ffffff', CLOTH)
  .add(tube([[-0.225, 0.042, 0.049], [-0.13, 0.051, 0.059]], 6, false, false, LIMB), '#ffffff', GEAR)
  .add(orb(0, -0.275, 0.004, 0.04, 0.056, 0.046, 6, 3), '#ffffff', SKIN).build();
/** 멀리 볼 팔다리 한 마디. 길이와 굵기가 1인 세모 기둥이고 그릴 때 늘인다. */
export const limb = () => new Clay(false).add(tube([[-1, 0.41, 0.41], [0, 0.54, 0.54]], 3), '#ffffff', CLOTH).build();

// ---------- 손에 든 것 ----------
// 손아귀가 원점이고 앞(z+)으로 뻗는다. 자루에 감은 천은 옷 갈래, 날과 쇠붙이는 장비 갈래 색이다.

const WOOD = '#8a6a44';
/**
 * 긴 창. 창머리는 골라 켠다: 잎 모양 날(leaf), 옆으로 날이 뻗은 극(ji), 검은 돌날을 두른 넓적한 나무 머리(broad).
 * 날 밑에는 진영 색 술(tuft)이나 깃(flag)을 단다.
 */
export function spear(): THREE.BufferGeometry {
  const k = new Clay(true, OPTIONS.spear), socket = () => stick([0, 0, 1.29], [0, 0, 1.37], 0.024, 0.02, 6, false), head = (x: number, y: number, z: number, at = 1.5) => new THREE.OctahedronGeometry(1, 0).scale(x, y, z).translate(0, 0, at);
  k.add(stick([0, 0, -0.8], [0, 0, 1.32], 0.017, 0.015, 6), WOOD);
  k.on('leaf').add(socket(), '#c8c8c8', GEAR).add(head(0.046, 0.013, 0.17), '#ffffff', GEAR, true);
  k.on('ji').add(socket(), '#c8c8c8', GEAR).add(head(0.03, 0.012, 0.15, 1.49), '#ffffff', GEAR, true)
    .add(new THREE.OctahedronGeometry(1, 0).scale(0.012, 0.125, 0.045).translate(0, 0.115, 1.3), '#ffffff', GEAR, true).add(slab(0.012, 0.05, 0.2, 0, 0.03, 1.17), '#e2e2e2', GEAR, true);
  k.on('broad').add(head(0.06, 0.016, 0.19), WOOD, FIX, true).add(head(0.082, 0.007, 0.215), '#ffffff', GEAR, true);
  k.on('tuft').add(spike([0, 0, 1.27], [0, 0, 1.06], 0.06, 5), '#ffffff', CLOTH).add(spike([0, 0, 1.27], [0, 0, 1.31], 0.06, 5), '#e6e6e6', CLOTH);
  k.on('flag').add(fin([0, -0.014, 1.28], [0, -0.014, 1.06], [0, -0.24, 1.2]), '#ffffff', CLOTH);
  return k.build();
}
/** 활의 끝과 시위의 자리, 시위를 끝까지 당기는 길이 */
export const BOW = { tipY: 0.52, tipZ: -0.13, draw: 0.42 };
/** 쇠뇌는 활을 눕혀 줄이고 손 앞으로 내민 것이다. 활 부품을 이 자리에 놓고 몸통(stock)을 켠다. */
export const CROSSBOW = new THREE.Matrix4().makeRotationZ(Math.PI / 2).scale(new THREE.Vector3(0.67, 0.67, 0.67)).setPosition(0, 0.015, 0.33);
/** 활. 위아래(y)로 서고 앞(z+)을 겨눈다. 가까이 볼 활의 시위는 따로 그린다. */
export function bow(F: boolean): THREE.BufferGeometry {
  const k = new Clay(F, OPTIONS.bow), path: P3[] = [[0, -BOW.tipY, BOW.tipZ], [0, -0.36, -0.03], [0, -0.15, 0.015], [0, 0, 0.02], [0, 0.15, 0.015], [0, 0.36, -0.03], [0, BOW.tipY, BOW.tipZ]];
  k.add(sweep(path, t => (0.008 + 0.014 * (1 - Math.abs(2 * t - 1) ** 1.5)) * (F ? 1 : 1.8), F ? 5 : 3, F ? 8 : 4), '#7a5536');
  if (F) k.add(stick([0, -0.055, 0.02], [0, 0.055, 0.02], 0.025, 0.025, 6, false), '#ffffff', CLOTH);
  else k.add(stick([0, -BOW.tipY, BOW.tipZ], [0, BOW.tipY, BOW.tipZ], 0.009, 0.009, 3, false), '#efe6cf');
  // 쇠뇌의 나무 몸. 손에 쥔 자리에서 재고, 활 부품을 놓는 자리를 거꾸로 적용해 둔다.
  const stock = F ? slab(0.046, 0.05, 0.62, 0, -0.016, 0.06) : stick([0, -0.016, -0.25], [0, -0.016, 0.37], 0.03, 0.03, 3, false);
  k.on('stock').add(stock.applyMatrix4(CROSSBOW.clone().invert()), '#6e4a30', FIX, true);
  return k.build();
}
/** 화승총. 개머리판을 쥐고 총열이 앞으로 뻗는다. 어느 문명이나 같은 모양이고 진영 색 천 한 조각만 묶는다. 연발총은 짧게 줄이고 탄알 상자(box)를 켠다. */
export const gun = () => new Clay(true, OPTIONS.gun).on('box').add(slab(0.04, 0.13, 0.075, 0, -0.075, 0.2), '#50565a', FIX, true).on()
  .add(stick([0, 0.02, 0.43], [0, 0.02, 0.5], 0.034, 0.034, 6, false), '#ffffff', CLOTH).add(fin([0, -0.012, 0.5], [0, -0.012, 0.43], [0, -0.2, 0.45]), '#ffffff', CLOTH)
  .add(stick([0, -0.07, -0.4], [0, -0.004, -0.02], 0.05, 0.028, 4), '#6e4a30', FIX, true)
  .add(stick([0, 0, -0.02], [0, 0.012, 0.6], 0.025, 0.019, 4), '#6e4a30', FIX, true)
  .add(stick([0, 0.034, -0.06], [0, 0.034, 0.96], 0.015, 0.014, 6), '#4a4c52')
  .add(slab(0.014, 0.04, 0.09, -0.03, 0.02, 0.03), '#d0d0d0', GEAR, true)
  .add(stick([0, 0.02, 0.28], [0, 0.02, 0.31], 0.03, 0.03, 6, false), '#d0d0d0', GEAR)
  .add(stick([0, 0.024, 0.55], [0, 0.024, 0.58], 0.027, 0.027, 6, false), '#d0d0d0', GEAR).build();
/**
 * 한 손 칼. 날은 골라 켠다: 곧은 양날(steel), 낫처럼 바깥으로 휜 날(khopesh), 양옆에 검은 돌날을 박은 납작한 나무칼(paddle).
 */
export function blade(): THREE.BufferGeometry {
  const k = new Clay(true, OPTIONS.blade);
  k.add(stick([0, 0, -0.1], [0, 0, 0.05], 0.017, 0.017, 5, false), '#5a4030').add(orb(0, 0, -0.115, 0.026, 0.026, 0.026, 4, 2), '#cfcfcf', GEAR);
  k.on('steel').add(edge(0.06, 0.7, 0.82, 0.042, 0.015), '#ffffff', GEAR, true).add(slab(0.17, 0.024, 0.032, 0, 0, 0.055), '#bdbdbd', GEAR, true);
  k.on('khopesh').add(sweep([[0, 0, 0.05], [0, 0, 0.3], [-0.08, 0, 0.46], [-0.12, 0, 0.62], [-0.07, 0, 0.78]], t => [t < 0.26 ? 0.02 : lerp(0.046, 0.012, (t - 0.26) / 0.74), 0.009], 4, 4, UP), '#ffffff', GEAR, true);
  k.on('paddle').add(slab(0.09, 0.022, 0.64, 0, 0, 0.44), WOOD, FIX, true);
  for (const q of [-1, 1]) for (let i = 0; i < 4; i++) { const z = 0.2 + i * 0.15; k.add(fin([q * 0.04, 0, z], [q * 0.076, 0, z + 0.012], [q * 0.076, 0, z + 0.113], [q * 0.04, 0, z + 0.125]), '#ffffff', GEAR); }
  return k.build();
}
/** 도끼날. 자루에서 x+ 쪽으로 뻗으며 넓어지고 얇아진다. z0~z1은 자루 쪽, e0~e1은 날 끝의 범위다. */
function wedge(z0: number, z1: number, e0: number, e1: number, reach: number, thick: number, back = 0.03): THREE.BufferGeometry {
  const t = thick / 2;
  return indexed([-back, t, z0, -back, t, z1, -back, -t, z0, -back, -t, z1, reach, 0, e0, reach, 0, e1], [0, 1, 5, 0, 5, 4, 2, 4, 5, 2, 5, 3, 0, 2, 3, 0, 3, 1, 0, 4, 2, 1, 3, 5]);
}
/**
 * 자루 끝에 무거운 머리를 단 것. 머리는 골라 켠다: 동여맨 돌(stone), 도끼날(axe), 가로로 얹은 쇠 뭉치(maul), 양쪽으로 뾰족한 곡괭이(pick).
 * 내려치거나 휘두를 때 앞서는 쪽이 x+라서 도끼날은 그쪽을 본다. 크게 늘이면 두목의 큰 무기가, 줄이면 일할 때 쓰는 연장이 된다.
 */
export function club(): THREE.BufferGeometry {
  const k = new Clay(true, OPTIONS.club), band = (z: number, r: number, len = 0.03) => stick([0, 0, z], [0, 0, z + len], r, r, 5, false);
  k.add(stick([0, 0, -0.14], [0, 0, 0.6], 0.022, 0.03, 6), '#7a5a3c').add(stick([0, 0, -0.1], [0, 0, 0.03], 0.027, 0.027, 5, false), '#e4e4e4', CLOTH);
  k.on('stone').add(new THREE.IcosahedronGeometry(1, 0).scale(0.078, 0.1, 0.09).translate(0, 0.018, 0.6), '#ffffff', GEAR, true).add(band(0.49, 0.037), '#d8ccaa').add(band(0.675, 0.034, 0.025), '#d8ccaa');
  k.on('axe').add(wedge(0.45, 0.58, 0.33, 0.6, 0.21, 0.05, 0.04), '#ffffff', GEAR, true).add(band(0.44, 0.037, 0.15), '#cfcfcf', GEAR);
  k.on('maul').add(stick([-0.12, 0, 0.6], [0.12, 0, 0.6], 0.074, 0.074, 6), '#ffffff', GEAR, true).add(band(0.5, 0.036, 0.04), '#8a5a3c');
  k.on('pick').add(band(0.55, 0.036, 0.09), '#cfcfcf', GEAR);
  for (const q of [-1, 1]) k.add(spike([q * 0.02, 0, 0.6], [q * 0.22, 0, 0.52], 0.032, 4), '#ffffff', GEAR, true);
  return k.build();
}
/** 돌팔매 줄. 손에서 뻗은 두 가닥 끝에 돌을 담은 가죽이 달렸다. */
export const sling = () => new Clay(true)
  .add(stick([0.004, 0, 0], [0.03, 0, 0.5], 0.006, 0.006, 3, false), '#d8ccaa').add(stick([-0.004, 0, 0], [-0.03, 0, 0.5], 0.006, 0.006, 3, false), '#d8ccaa')
  .add(orb(0, 0, 0.53, 0.05, 0.028, 0.062, 6, 4), '#7a5a3c')
  .add(new THREE.IcosahedronGeometry(0.03, 0).translate(0, 0.014, 0.53), '#ffffff', GEAR, true).build();
/** 멀리 볼 긴 무기. 손에서 앞으로 길이 1인 자루(옷 갈래 색)와 끝의 날(장비 갈래 색). 그릴 때 굵기와 길이를 늘인다. */
export const pole = () => new Clay(false).add(stick([0, 0, 0], [0, 0, 0.86], 0.5, 0.5, 3, false), '#ffffff', CLOTH)
  .add(spike([0, 0, 0.86], [0, 0, 1], 1.3, 4), '#ffffff', GEAR).add(spike([0, 0, 0.86], [0, 0, 0.76], 1.3, 4), '#ffffff', GEAR).build();
/**
 * 방패. 앞(z+)을 보고 가운데가 원점이며, 그릴 때 가로와 세로, 휜 정도를 늘여 크기를 맞춘다.
 * 윤곽은 위쪽 절반(tRound 둥근, tFlat 네모난, tLobed 두 번 굽이진)과 아래쪽 절반(bRound, bFlat)을 골라 맞춘다.
 * 바탕은 옷 갈래, 테와 쇠붙이는 장비 갈래 색이다. 가운데 혹(boss), 세로 등뼈(spine), 가죽 얼룩(patch), 아래에 늘어진 깃털(fringe)을 더 켤 수 있다.
 * 네모난 방패에는 널빤지 사이의 틈과 가로로 댄 쇠띠(straps), 철판에 낸 내다보는 틈과 네 귀의 못(slit)도 켤 수 있다.
 */
export function shield(F: boolean): THREE.BufferGeometry {
  type Line = [number, number][];
  const W = 0.27, H = 0.42, k = new Clay(F, OPTIONS.shield), bend = (x: number) => -1.1 * x * x;
  // 윤곽의 위쪽 절반: 오른쪽 끝 (1, 0)에서 왼쪽 끝 (-1, 0)까지. 아래쪽 절반은 이것을 뒤집어 쓴다.
  const arc = (n: number): Line => Array.from({ length: n + 1 }, (_, i): [number, number] => [Math.cos((i / n) * Math.PI), Math.sin((i / n) * Math.PI)]);
  const round = arc(F ? 6 : 3), flat: Line = F ? [[1, 0], [1, 0.9], [0.9, 1], [0, 1], [-0.9, 1], [-1, 0.9], [-1, 0]] : [[1, 0], [1, 1], [-1, 1], [-1, 0]];
  const lobed: Line = [[1, 0], [1, 0.74], [0.8, 0.97], [0.42, 1], [0, 0.78], [-0.42, 1], [-0.8, 0.97], [-1, 0.74], [-1, 0]];
  const half = (name: string, line: Line, s: number) => {
    const ring = (f: number, z: number) => line.map(([x, y]): P3 => [x * W * f, s * y * H * f, bend(x * W * f) + z]);
    const fan = (c: P3, a: P3[], front: boolean) => { const pos: number[] = []; for (let i = 0; i < a.length - 1; i++) { if (s > 0 === front) pos.push(...c, ...a[i], ...a[i + 1]); else pos.push(...c, ...a[i + 1], ...a[i]); } return plain(pos); };
    const rim = ring(1, 0.012);
    k.on(name);
    if (F) {
      const face = ring(0.86, 0), pos: number[] = [];
      for (let i = 0; i < rim.length - 1; i++) { const q = s > 0 ? [face[i], rim[i], rim[i + 1], face[i + 1]] : [face[i + 1], rim[i + 1], rim[i], face[i]]; pos.push(...q[0], ...q[1], ...q[2], ...q[0], ...q[2], ...q[3]); }
      k.add(fan([0, 0, 0.012], face, true), '#ffffff', CLOTH).add(plain(pos), '#d6d6d6', GEAR);
    } else k.add(fan([0, 0, 0.02], rim, true), '#ffffff', CLOTH);
    k.add(fan([0, 0, -0.012], rim, false), '#5a4332');
  };
  half('tRound', round, 1); half('tFlat', flat, 1); half('bRound', round, -1); half('bFlat', flat, -1);
  if (!F) return k.build(); // 멀리서는 굽이진 윗변을 네모난 윗변이 대신한다
  half('tLobed', lobed, 1);
  k.on('boss').add(new THREE.ConeGeometry(0.07, 0.05, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.037), '#e4e4e4', GEAR);
  k.on('spine').add(slab(0.034, 0.7, 0.02, 0, 0, 0.02), '#dcdcdc', GEAR, true);
  k.on('patch');
  for (const [x, y, w, h] of [[-0.1, 0.17, 0.055, 0.065], [0.09, -0.02, 0.06, 0.05], [-0.04, -0.24, 0.05, 0.045]]) {
    const at = (qx: number, qy: number): P3 => [x + qx * w, y + qy * h, bend(x + qx * w) + 0.008];
    k.add(plain([...at(-1, -1), ...at(1, -1), ...at(1, 1), ...at(-1, -1), ...at(1, 1), ...at(-1, 1)]), '#7a5233');
  }
  k.on('fringe');
  for (let i = -2; i <= 2; i++) { const x = i * 0.1, y = -H * Math.sqrt(1 - (x / W) ** 2), z = bend(x) + 0.006; k.add(fin([x - 0.038, y + 0.03, z], [x + 0.038, y + 0.03, z], [x, y - 0.16, z]), i % 2 ? '#e6b83f' : '#3f9a52'); }
  /** 네모난 방패의 앞면이 (x, y)에서 솟은 높이. 앞면은 가운데에서 테두리로 편 부채꼴이라 테두리 쪽으로 갈수록 뒤로 물러난다. */
  const fw = W * 0.86, fh = H * 0.86, faceAt = (x: number, y: number): number => {
    const ax = Math.abs(x) / fw, ay = Math.abs(y) / fh, rho = Math.max(ax, ay, 1e-6);
    return lerp(0.012, ax >= ay ? bend(fw) : bend(fw * 0.9) * Math.min(1, Math.abs(x) / rho / (fw * 0.9)), rho);
  };
  /** 앞면에 붙인 띠. xs를 따라 꺾이며 앞면을 따라간다. */
  const lay = (xs: number[], y0: number, y1: number, lift: number): THREE.BufferGeometry => {
    const pos: number[] = [], at = (x: number, y: number): P3 => [x, y, faceAt(x, y) + lift];
    for (let i = 0; i < xs.length - 1; i++) pos.push(...at(xs[i], y0), ...at(xs[i + 1], y0), ...at(xs[i + 1], y1), ...at(xs[i], y0), ...at(xs[i + 1], y1), ...at(xs[i], y1));
    return plain(pos);
  };
  k.on('straps');
  for (const x of [-0.085, 0.085]) for (const y of [-0.34, 0]) k.add(lay([x - 0.007, x + 0.007], y, y + 0.34, 0.005), '#4a3a2c');
  for (const y of [-0.21, 0.16]) k.add(lay([-0.215, 0, 0.215], y - 0.028, y + 0.028, 0.016), '#d0d0d0', GEAR);
  k.on('slit').add(lay([-0.12, 0, 0.12], 0.2, 0.245, 0.005), '#1f2326');
  return k.build();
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
export const shadowBody = () => new Clay(false).add(tube([[0.78, 0.3, 0.22], [1.3, 0.31, 0.21], [1.5, 0.12, 0.1]], 4, false, false, 0.125)).add(orb(0, HEAD_Y, 0, 0.17, 0.18, 0.17, 4, 2)).build();
/** 그림자만 드리우는 무기. 길이와 굵기가 1 */
export const shadowPole = () => new Clay(false).add(stick([0, 0, 0], [0, 0, 1], 0.5, 0.5, 3, false)).build();
/** 그림자만 드리우는 방패. 큰 방패와 같은 크기의 납작한 판 */
export const shadowShield = () => new Clay(false).add(new THREE.CircleGeometry(1, 6).scale(0.27, 0.42, 1)).build();
