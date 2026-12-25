import * as THREE from 'three';
import { GLOW, Kit, SWAY, type Spot } from './kit';

// 야만인 야영지의 시대별 모습(docs/15-npc.md의 '시대별로 필요한 모습'). 야영지의 등급(1~3)과 무리의 시대(0~4)로 고른다.
//  첫불: 가죽 움막, 누더기 깃대, 밖으로 기울여 박은 말뚝 / 돌터: 두꺼운 가죽 움막과 차양, 말뚝 울 / 큰길: 기운 천 움막, 높은 통나무 담, 민무늬 깃발
//  굴뚝: 벽이 선 두꺼운 천막과 연통, 자루 담, 화약통 / 번갯불: 방수포 가림막, 녹슨 철판 담, 기름통에 피운 불
// 사람이 싸우는 가운데(반지름 3.7m 안)는 불 하나만 두고 비운다. 움막과 짐은 둘레에, 담은 그 바깥에 선다.
// 떠돌이와 도적 떼로만 그린다. 실제 민족의 집이나 무늬, 표지를 쓰지 않는다: 낮은 움막과 누더기, 주워 모은 물건뿐이고 깃발에는 아무 문양도 없다.

type V = [number, number, number];
interface Tone { cover: string[]; patch: string; flag: string }
const TAU = Math.PI * 2, UP = new THREE.Vector3(0, 1, 0);
const WOOD = '#7d5a3a', DARK = '#54402f', LIGHT = '#8d6846', PALE = '#c49a65', STONE = '#8b8c84', ROPE = '#cdb98c', IRON = '#5d6367', PIPE = '#6f7475', RUST = '#8a5a3c', SOOT = '#2b2623', ASH = '#57524c', MUD = '#776f5c';
/** 시대마다의 덮개(가죽, 두꺼운 가죽, 낡은 천, 두꺼운 천, 방수포)와 기운 자리, 깃발의 색 */
const TONES: Tone[] = [
  { cover: ['#a5805a', '#8f6d4c', '#b59068'], patch: '#7a5a40', flag: '#9c3b2c' },
  { cover: ['#8a6a46', '#77593b', '#96764e'], patch: '#5a4532', flag: '#9c3b2c' },
  { cover: ['#a89c80', '#9a8e72', '#b3a88e'], patch: '#96705c', flag: '#9c3b2c' },
  { cover: ['#9c9480', '#8e8672', '#a89f8a'], patch: '#777060', flag: '#3f3a36' },
  { cover: ['#5f6b57', '#56626a', '#6b6a5a'], patch: '#8a8468', flag: '#8a5a3c' },
];
const PLATES = ['#8a5a3c', '#7a7f80', '#6d5148', '#5f7a78', '#9a8f7c'];
const dim = (c: string, f: number) => `#${new THREE.Color(c).multiplyScalar(f).getHexString()}`;
/** 들쭉날쭉하게 만드는 수(0~1). 같은 번호는 늘 같은 값이다. */
const jig = (n: number) => ((((n * 7919) % 13) + 13) % 13) / 12;

/** 지금 만드는 자리가 돌아간 각(천이 흔들리는 방향을 맞추는 데 쓴다)과, 천마다 다른 물결의 박자 */
let yaw = 0, waves = 0;
function put(k: Kit, x: number, y: number, z: number, ry: number, make: () => void): void { const kept = yaw; yaw += ry; k.at(x, y, z, ry, make); yaw = kept; }

/** 둥근 장대. a에서 b로 가며 r0에서 r1로 가늘어진다. tip을 주면 끝을 그 색으로 뾰족하게 깎는다. */
function pole(k: Kit, a: V, b: V, r0: number, r1: number, color: string, tip = '', seg = 5): void {
  const from = new THREE.Vector3(...a), d = new THREE.Vector3(...b).sub(from), len = d.length(), q = new THREE.Quaternion().setFromUnitVectors(UP, d.normalize());
  const set = (g: THREE.BufferGeometry) => g.applyQuaternion(q).translate(from.x, from.y, from.z);
  k.add(set(new THREE.CylinderGeometry(r1, r0, len, seg, 1, !!tip).translate(0, len / 2, 0)), color);
  if (tip) k.add(set(new THREE.ConeGeometry(r1, r1 * 3.4, seg, 1, true).translate(0, len + r1 * 1.7, 0)), tip);
}
const rope = (k: Kit, a: V, b: V) => pole(k, a, b, 0.014, 0.014, ROPE, '', 3);
/** 줄을 땅의 말뚝에 맨다 */
function tie(k: Kit, a: V, x: number, z: number): void { rope(k, a, [x, 0.16, z]); pole(k, [x, 0, z], [x + (x - a[0]) * 0.06, 0.27, z + (z - a[2]) * 0.06], 0.035, 0.022, PALE, '', 4); }
const q16 = (n: number) => Math.round(Math.max(-1, Math.min(1, n)) * 32767);
/**
 * 네 귀퉁이가 제각각인 천이나 가죽 한 장(앞뒤 두 면). a-b가 매인 변, d-c가 맞은편 변이다.
 * tent면 두 변이 다 매여 가운데가 부풀고, hang이면 d-c 쪽이 풀려 흔들린다(움직임은 life.ts의 재질이 읽는다). 색은 칸(줄, 칸)마다 고를 수 있다.
 */
function sheet(k: Kit, a: V, b: V, c: V, d: V, tone: string | ((row: number, col: number) => string), kind: 'tent' | 'hang' = 'tent', amp = 1, rows = 3, cols = 1): void {
  const at = (s: number, t: number, i: number) => (a[i] + (b[i] - a[i]) * s) * (1 - t) + (d[i] + (c[i] - d[i]) * s) * t;
  const e = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
  const n = new THREE.Vector3(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]).normalize().applyAxisAngle(UP, yaw);
  const len = (Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) + Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2])) / 2, wide = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const seed = (++waves * 0.618) % 1;
  k.piece(() => {
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const pos: number[] = [], sway: number[] = [], t0 = i / rows, t1 = (i + 1) / rows, s0 = j / cols, s1 = (j + 1) / cols;
      for (const [s, t] of [[s0, t0], [s1, t1], [s1, t0], [s0, t0], [s0, t1], [s1, t1], [s0, t0], [s1, t0], [s1, t1], [s0, t0], [s1, t1], [s0, t1]]) {
        pos.push(at(s, t, 0), at(s, t, 1), at(s, t, 2));
        const reach = ((kind === 'tent' ? 0.07 * Math.sin(Math.PI * t) : 0.13 * t ** 1.3) * len * amp) / SWAY.reach;
        sway.push(q16(n.x * reach), q16(n.y * reach), q16(n.z * reach), q16(Math.min(0.499, (seed * 6 + t * 2.2 + s * wide * 0.8) / SWAY.late)));
      }
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      if (amp) g.userData.sway = Int16Array.from(sway); // 내려앉은 덮개(amp 0)는 움직이지 않는다
      k.add(g, typeof tone === 'string' ? tone : tone(i, j));
    }
  });
}
/** 쇠테를 두른 등. 해가 지면 켜진다. y는 등의 바닥이고, 위쪽 고리에 매단다. */
function lantern(k: Kit, x: number, y: number, z: number, s = 1): void {
  const frame = '#2f2d2b';
  k.glowAs(GLOW.lamp, () => k.add(new THREE.CylinderGeometry(0.06 * s, 0.08 * s, 0.2 * s, 5).translate(x, y + 0.135 * s, z), '#ffd27a', true));
  k.box(0.21 * s, 0.035 * s, 0.21 * s, frame, x, y, z).add(new THREE.ConeGeometry(0.165 * s, 0.1 * s, 4).rotateY(Math.PI / 4).translate(x, y + 0.3 * s, z), frame); // 바닥과 갓
  for (const [ax, az] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.box(0.02 * s, 0.23 * s, 0.02 * s, frame, x + ax * 0.09 * s, y + 0.03 * s, z + az * 0.09 * s); // 살
  pole(k, [x, y + 0.33 * s, z], [x, y + 0.43 * s, z], 0.012 * s, 0.012 * s, frame, '', 3); // 고리
}
/** 자루나 꾸러미처럼 눌린 둥근 덩이 */
const lump = (k: Kit, x: number, y: number, z: number, sx: number, sy: number, sz: number, color: string, turn = 0) => k.add(new THREE.IcosahedronGeometry(1, 0).rotateY(turn).scale(sx, sy, sz).translate(x, y, z), color);
/** 나무 화약통 */
function keg(k: Kit, x: number, z: number, y = 0): void {
  k.drum(0.3, 0.25, 0.38, 9, LIGHT, x, y, z, false).drum(0.25, 0.3, 0.38, 9, LIGHT, x, y + 0.38, z);
  for (const h of [0.12, 0.6]) k.drum(0.295, 0.295, 0.05, 9, '#4a4f52', x, y + h, z, false);
}
/** 쇠 기름통 */
function can(k: Kit, x: number, z: number, color: string): void {
  k.drum(0.28, 0.28, 0.88, 10, color, x, 0, z);
  for (const h of [0.27, 0.57]) k.drum(0.295, 0.295, 0.05, 10, dim(color, 0.78), x, h, z, false);
}
/** 녹슨 철판을 이어 세운 담. x로 span만큼 뻗고, 높이는 h0에서 spread만큼 들쭉날쭉하다. */
function plates(k: Kit, span: number, n: number, h0: number, spread: number): void {
  const m = Math.max(2, Math.round(span / 0.95)), wd = span / m;
  for (let j = 0; j < m; j++) {
    const h = h0 + jig(j + n) * spread, c = PLATES[(j * 2 + n) % PLATES.length], tilt = (jig(j + n + 1) - 0.5) * 0.12, x = (j - (m - 1) / 2) * wd, z = (j % 2) * 0.05;
    k.add(new THREE.BoxGeometry(wd * 1.05, h, 0.035).translate(0, h / 2, 0).rotateZ(tilt).translate(x, 0, z), c);
    for (const r of [-0.3, 0, 0.3]) k.add(new THREE.BoxGeometry(0.05, h * 0.98, 0.075).translate(r * wd, h / 2, 0).rotateZ(tilt).translate(x, 0, z), dim(c, 0.8)); // 골
  }
}
/** 장작 더미 */
function woodpile(k: Kit, x = 0, z = 0): void {
  for (const [n, y] of [[3, 0.13], [2, 0.36], [1, 0.59]]) for (let j = 0; j < n; j++) pole(k, [x - 0.6, y, z + (j - (n - 1) / 2) * 0.27], [x + 0.6 + jig(j + n) * 0.12, y, z + (j - (n - 1) / 2) * 0.27], 0.13, 0.125, (j + n) % 2 ? WOOD : LIGHT, '', 6);
  for (const s of [-1, 1]) pole(k, [x + 0.2, 0, z + s * 0.47], [x + 0.2, 0.5, z + s * 0.44], 0.035, 0.03, DARK, '', 4);
}

// ---------- 움막 ----------

/** 움막 하나. 입구는 z+(불 쪽). big은 두목의 것이라 더 크다. */
function shelter(k: Kit, era: number, big: boolean, i: number): void {
  const T = TONES[era], w = big ? 1.75 : 1.35, half = w, top = (big ? 2.25 : 1.7) + (era === 3 ? 0.2 : 0), zf = half, zb = -half;
  const tone = (n: number) => T.cover[(i + n) % 3], side = (s: number) => (s > 0 ? 1 : 0);
  if (era < 2) {
    // 가죽 움막: 엇갈린 두 장대에 마룻대를 걸고 가죽 여러 장을 이어 덮었다. 첫불 것은 뒤가 땅까지 낮아지고, 돌터 것은 길고 두껍다.
    const thick = era === 1, back = thick ? top * 0.6 : 0.3, y = (t: number) => top - (top - back) * (thick ? t * t : t), z = (t: number) => zf + (zb - zf) * t;
    const gw = (t: number) => (thick ? w * (1.04 - 0.26 * t * t) : w * (1 - 0.6 * t ** 1.5)), cuts = thick ? [0, 0.27, 0.52, 0.77, 1] : [0, 0.36, 0.7, 1], up = thick ? 0.45 : 0.38, r = thick ? 0.075 : 0.06;
    k.box(gw(0.4) * 1.5, 0.04, half * 1.2, '#4a3b2f', 0, 0, half * 0.3); // 그늘진 바닥
    lump(k, w * 0.25, 0.09, half * 0.1, 0.4, 0.1, 0.7, '#6a5340'); // 털가죽 깔개
    pole(k, [-w * 1.03, 0, zf], [0.22, top + up, zf], r, r * 0.6, WOOD); pole(k, [w * 1.03, 0, zf], [-0.22, top + up, zf], r, r * 0.6, DARK);
    pole(k, [0, top + 0.03, zf + 0.2], [0, y(0.55) + 0.02, z(0.55)], 0.055, 0.05, DARK); pole(k, [0, y(0.55) + 0.02, z(0.55)], [0, back - 0.02, zb - 0.13], 0.05, 0.04, DARK);
    for (const s of [-1, 1]) {
      for (let j = 0; j < cuts.length - 1; j++) {
        const t0 = cuts[j], t1 = cuts[j + 1], out = (j % 2) * 0.05, low = thick ? 0.02 : [0.03, 0.17, 0, 0.11][(j + side(s)) % 4], tm = (t0 + t1) / 2;
        sheet(k, [s * 0.03, y(t0) + 0.05 + out, z(t0) + 0.07], [s * 0.03, y(t1) + 0.05 + out, z(t1) - 0.07], [s * (gw(t1) + out), low, z(t1) - 0.07], [s * (gw(t0) + out), low * 0.5, z(t0) + 0.07], tone(j + side(s)), 'tent', thick ? 0.5 : 0.7);
        k.bead(thick ? 0.2 + (j % 2) * 0.05 : 0.13 + (j % 2) * 0.04, STONE, s * (gw(tm) + 0.15), 0.06, z(tm), 0.68); // 자락을 누른 돌
      }
      if (!thick) continue;
      for (let j = 0; j < 3; j++) { // 마룻대 위에 덧댄 털가죽
        const t0 = 0.05 + j * 0.31, t1 = t0 + 0.29;
        sheet(k, [0, y(t0) + 0.13, z(t0)], [0, y(t1) + 0.13, z(t1)], [s * (gw(t1) * 0.5 + 0.07), y(t1) * 0.5 + 0.06, z(t1)], [s * (gw(t0) * 0.5 + 0.07), y(t0) * 0.5 + 0.06, z(t0)], j % 2 ? T.patch : dim(T.patch, 1.2), 'tent', 0.4, 2);
      }
      for (const t of [0.3, 0.7]) rope(k, [s * (gw(t) + 0.3), 0, z(t)], [0, y(t) + 0.2, z(t)]); // 동여맨 줄
    }
    sheet(k, [0, back + 0.05, zb - 0.08], [0, back + 0.05, zb - 0.08], [gw(1), 0.02, zb - 0.04], [-gw(1), 0.02, zb - 0.04], tone(2), 'tent', 0.3, 2); // 막은 뒤
    if (!thick) { sheet(k, [-0.1, top + 0.03, zf + 0.05], [-w * 0.52, top * 0.5, zf + 0.05], [-w * 0.8, 0.08, zf + 0.09], [-0.08, 0.5, zf + 0.12], tone(1), 'hang', 0.8); return; } // 문에 드리운 가죽
    sheet(k, [0.04, top + 0.02, zf + 0.06], [w * 0.56, top * 0.46, zf + 0.06], [w * 0.86, 0.06, zf + 0.1], [-w * 0.1, 0.1, zf + 0.14], T.patch, 'hang', 0.6);
    // 앞에 낸 차양
    const px = w * 0.72, pz = zf + 0.6, ph = top * 0.56;
    for (const s of [-1, 1]) pole(k, [s * px, 0, pz], [s * px, ph + 0.2, pz], 0.05, 0.04, WOOD, '', 4);
    sheet(k, [-w * 0.42, top * 0.62, zf + 0.02], [w * 0.42, top * 0.62, zf + 0.02], [px + 0.1, ph, pz + 0.08], [-px - 0.1, ph, pz + 0.08], tone(1), 'tent', 0.8);
    return;
  }
  k.box(w * 1.5, 0.04, half * 1.7, '#4a3b2f');
  if (era === 2) {
    // 낡은 천 움막: 곧은 마룻대에 천을 걸치고 줄로 당겼다. 여기저기 기웠고 문 자락은 옆으로 걷어 맸다.
    lump(k, w * 0.3, 0.09, -half * 0.15, 0.42, 0.1, 0.8, '#7b6f5c');
    pole(k, [0, 0, zf], [0, top + (big ? 1.2 : 0.14), zf], 0.05, 0.04, WOOD); pole(k, [0, 0, zb], [0, top + 0.14, zb], 0.05, 0.04, WOOD);
    pole(k, [0, top, zf + 0.28], [0, top - 0.02, zb - 0.28], 0.045, 0.04, DARK);
    for (const s of [-1, 1]) {
      const base = tone(side(s));
      sheet(k, [0, top + 0.04, zf + 0.08], [0, top + 0.04, zb - 0.08], [s * w, 0.03, zb - 0.08], [s * w, 0.03, zf + 0.08], (r, c) => ((r * 5 + c * 3 + i * 2 + side(s)) % 7 === 0 ? T.patch : (r + c * 2 + i) % 5 === 0 ? tone(side(s) + 1) : base), 'tent', 0.8, 3, 4);
      sheet(k, [0, top, zf + 0.1], [s * w, 0.03, zf + 0.1], [s * w * 0.62, 0.05, zf + 0.24], [s * 0.1, top * 0.8, zf + 0.18], tone(2), 'hang', 0.5, 1, 3);
      tie(k, [0, top + 0.1, zf], s * (w + 0.55), zf + 0.7); tie(k, [0, top + 0.1, zb], s * 0.9, zb - 0.8); tie(k, [s * w * 0.5, top * 0.5, 0], s * (w + 0.7), 0);
    }
    sheet(k, [0, top, zb - 0.06], [0, top, zb - 0.06], [w, 0.03, zb - 0.06], [-w, 0.03, zb - 0.06], tone(2), 'tent', 0.5, 2);
    if (big) k.cloth([0.03, top + 1.15, zf], [0, -0.4, 0], [0.9, 0, 0], T.flag, 'fly');
    return;
  }
  if (era === 3) {
    // 두꺼운 천막: 낮은 벽이 서고 지붕이 물매진다. 벽 아래는 흙이 묻었고, 두목의 것에는 난로 연통이 솟는다.
    const wh = 0.85, eave = w + 0.1, door = w * 0.36, ry = (x: number) => top - (top - wh) * (Math.abs(x) / eave), canvas = (r: number, c: number, n: number) => ((r * 3 + c * 5 + i + n) % 11 === 0 ? T.patch : tone(n));
    k.box(0.7, 0.2, 1.5, '#5b5348', -w * 0.5, 0.04, -0.15); lump(k, -w * 0.5, 0.3, -0.5, 0.3, 0.09, 0.36, '#8a7f6a');
    pole(k, [0, 0, zf], [0, top + 0.16, zf], 0.05, 0.045, WOOD); pole(k, [0, 0, zb], [0, top + 0.16, zb], 0.05, 0.045, WOOD);
    pole(k, [0, top, zf + 0.3], [0, top, zb - 0.3], 0.045, 0.045, DARK);
    for (const s of [-1, 1]) {
      for (const z of [zf, zb]) pole(k, [s * w, 0, z], [s * w, wh + 0.03, z], 0.035, 0.03, WOOD, '', 4);
      sheet(k, [0, top + 0.04, zf + 0.14], [0, top + 0.04, zb - 0.14], [s * eave, wh, zb - 0.14], [s * eave, wh, zf + 0.14], (r, c) => canvas(r, c, side(s)), 'tent', 0.6, 2, 3);
      sheet(k, [s * w, wh, zf], [s * w, wh, zb], [s * w, 0.02, zb], [s * w, 0.02, zf], r => (r ? MUD : tone(side(s) + 1)), 'tent', 0.5, 2, 3);
      sheet(k, [s * w, wh, zf], [s * door, ry(door), zf], [s * door, 0.02, zf], [s * w, 0.02, zf], r => (r ? MUD : tone(0)), 'tent', 0.3, 2); // 문 옆
      for (const z of [zf, 0, zb]) tie(k, [s * eave, wh, z], s * (w + 0.8), z);
    }
    sheet(k, [0, top, zf], [0, top, zf], [door, ry(door), zf], [-door, ry(door), zf], tone(0), 'tent', 0.2, 1); // 문 위
    pole(k, [-door, ry(door) - 0.08, zf + 0.06], [door, ry(door) - 0.08, zf + 0.06], 0.07, 0.07, tone(1), '', 6); // 말아 올린 문 자락
    sheet(k, [0, top, zb], [0, top, zb], [eave, wh, zb], [-eave, wh, zb], tone(2), 'tent', 0.3, 1);
    sheet(k, [-w, wh, zb], [w, wh, zb], [w, 0.02, zb], [-w, 0.02, zb], r => (r ? MUD : tone(2)), 'tent', 0.4, 2, 2);
    if (big) {
      const x = w * 0.5, zz = -half * 0.35, y0 = ry(x) - 0.1;
      k.cyl(0.07, 0.07, 0.95, 6, IRON, x, y0, zz).cyl(0.03, 0.14, 0.12, 6, IRON, x, y0 + 0.98, zz).spot('thin', x, y0 + 1.2, zz, 0.6);
    }
    return;
  }
  // 방수포 가림막: 높낮이가 다른 장대에 방수포를 치고 줄로 당겼다. 한쪽은 자락을 내리고 뒤는 철판으로 막았다.
  const hf = top + 0.2, hb = 1.0, s = i % 2 ? 1 : -1;
  for (const q of [-1, 1]) {
    pole(k, [q * w, 0, zf], [q * w, hf + 0.14, zf], 0.045, 0.04, q > 0 ? WOOD : PIPE); pole(k, [q * w * 0.96, 0, zb], [q * w * 0.96, hb + 0.12, zb], 0.04, 0.04, q > 0 ? PIPE : WOOD);
    tie(k, [q * w, hf + 0.1, zf], q * (w + 0.85), zf + 0.6); tie(k, [q * w * 0.96, hb + 0.08, zb], q * (w + 0.6), zb - 0.6);
  }
  sheet(k, [-w - 0.18, hf, zf + 0.3], [w + 0.18, hf, zf + 0.3], [w + 0.12, hb, zb - 0.15], [-w - 0.12, hb, zb - 0.15], (r, c) => (r === 1 && c === i % 3 ? T.patch : r === 2 && c === (i + 1) % 3 ? tone(1) : tone(0)), 'tent', 1, 3, 3);
  sheet(k, [s * w, hf - 0.05, zf], [s * w, hb - 0.03, zb], [s * (w + 0.06), 0.04, zb], [s * (w + 0.06), 0.1, zf - 0.25], tone(2), 'hang', 0.5, 3, 2);
  put(k, 0.1, 0, zb - 0.02, 0, () => plates(k, w * 1.7, i, 0.85, 0.3));
  k.box(0.7, 0.22, 1.7, '#5b5348', -s * w * 0.35, 0.04, -0.1).box(0.66, 0.08, 1.05, T.patch, -s * w * 0.35, 0.26, -0.38); // 침상과 담요
  k.crate(s * w * 0.4, 0, zb + 0.55, 0.5, LIGHT, 0.3);
  if (big) { // 두목의 자리에는 등을 단 장대가 선다
    pole(k, [-w - 0.3, 0, zf + 0.3], [-w - 0.3, 2.95, zf + 0.3], 0.045, 0.035, PIPE);
    k.box(0.55, 0.04, 0.04, PIPE, -w - 0.06, 2.85, zf + 0.3); lantern(k, -w + 0.16, 2.3, zf + 0.3, 1.3);
  }
}
/** 몰아낸 뒤의 움막: 쓰러진 뼈대와 내려앉은 덮개 */
function wreck(k: Kit, era: number, big: boolean, i: number): void {
  const T = TONES[era], w = big ? 1.75 : 1.35;
  pole(k, [-w * 0.9, 0.08, w * 0.6], [w * 0.7, 0.3, -w * 0.5], 0.05, 0.04, DARK); pole(k, [-w * 0.2, 0.06, -w * 0.7], [w * 0.9, 0.22, w * 0.5], 0.05, 0.04, WOOD);
  pole(k, [-w, 0, -0.2], [-w * 0.78, 0.85, -0.1], 0.06, 0.045, WOOD);
  sheet(k, [-w, 0.05, w * 0.8], [w * 0.8, 0.3, w * 0.5], [w, 0.06, -w * 0.8], [-w * 0.7, 0.24, -w * 0.5], (r, c) => ((r + c + i) % 3 ? T.cover[(i + c) % 3] : dim(T.cover[i % 3], 0.5)), 'tent', 0, 2, 2);
  if (era > 2) k.box(0.6, 0.05, 0.9, era > 3 ? PLATES[i % 5] : dim(LIGHT, 0.7), w * 0.5, 0.02, w * 0.9, 0.5);
}

// ---------- 담과 문 ----------

/** 담 한 칸. x로 span만큼 뻗고 z+가 바깥이다. tall은 우두머리의 요새 */
function fence(k: Kit, era: number, span: number, n: number, tall: boolean): void {
  if (era === 0) { // 밖으로 기울여 박은 뾰족한 말뚝
    const m = Math.max(3, Math.round(span / 0.5));
    for (let j = 0; j < m; j++) {
      const x = (j - (m - 1) / 2) * (span / m), h = (tall ? 1.8 : 1.5) + jig(j + n) * 0.4, lean = 0.3 + jig(j + n + 2) * 0.22;
      pole(k, [x, 0, -0.1], [x + (jig(j + n + 1) - 0.5) * 0.2, h * Math.cos(lean), h * Math.sin(lean) - 0.1], 0.075, 0.05, j % 3 ? WOOD : LIGHT, PALE);
    }
    pole(k, [-span / 2, 0.64, 0.16], [span / 2, 0.7, 0.2], 0.04, 0.035, DARK, '', 4);
    for (const x of [-span * 0.3, span * 0.3]) pole(k, [x, 0, 0.8], [x, 0.72, 0.2], 0.04, 0.035, DARK, '', 4); // 받침목
  } else if (era === 1) { // 촘촘히 세운 말뚝 울
    const m = Math.max(4, Math.round(span / 0.33));
    for (let j = 0; j < m; j++) {
      const x = (j - (m - 1) / 2) * (span / m), h = (tall ? 2.35 : 1.95) + jig(j + n) * 0.35;
      pole(k, [x, 0, (jig(j + n + 1) - 0.5) * 0.08], [x + (jig(j + n + 3) - 0.5) * 0.08, h, 0], 0.1, 0.085, j % 3 ? WOOD : LIGHT, PALE);
    }
    for (const y of [0.75, tall ? 1.7 : 1.4]) pole(k, [-span / 2, y, -0.14], [span / 2, y + 0.05, -0.14], 0.045, 0.04, DARK, '', 4);
  } else if (era === 2) { // 높은 통나무 담
    const m = Math.max(3, Math.round(span / 0.4));
    for (let j = 0; j < m; j++) pole(k, [(j - (m - 1) / 2) * (span / m), 0, 0], [(j - (m - 1) / 2) * (span / m), (tall ? 3.1 : 2.7) + jig(j + n) * 0.4, 0], 0.2, 0.17, j % 4 === 1 ? LIGHT : j % 2 ? WOOD : '#6f5034', PALE, 6);
    for (const y of [1.0, tall ? 2.35 : 2.05]) k.box(span * 0.98, 0.08, 0.42, '#8f7a52', 0, y, 0); // 동여맨 밧줄
    pole(k, [span * 0.2, 0, -1.25], [span * 0.2, 1.9, -0.16], 0.07, 0.06, DARK, '', 4); // 안쪽 버팀목
  } else if (era === 3) {
    if (n % 3 === 2) { // 엇갈려 박은 말뚝 가로막
      pole(k, [-span / 2, 0.75, 0], [span / 2, 0.75, 0], 0.08, 0.08, DARK);
      const m = Math.round(span / 0.55);
      for (let j = 0; j < m; j++) for (const s of [-1, 1]) pole(k, [(j - (m - 1) / 2) * (span / m), 0, s * 0.75], [(j - (m - 1) / 2) * (span / m), 1.5, -s * 0.75], 0.05, 0.035, WOOD, PALE, 4);
      return;
    }
    const rows = tall ? 4 : 3; // 자루를 쌓은 담
    for (let r = 0; r < rows; r++) {
      const m = Math.round(span / 0.72) - (r > 2 ? 1 : 0);
      for (let j = 0; j < m; j++) lump(k, (j - (m - 1) / 2 + (r % 2) * 0.5 - 0.25) * 0.72, 0.15 + r * 0.27, (jig(j + r + n) - 0.5) * 0.07, 0.41, 0.17, 0.27, (j + r) % 3 ? '#b0a07c' : '#a08f6c', j * 1.3 + r);
    }
    for (const x of [-span / 2 + 0.1, span / 2 - 0.1]) pole(k, [x, 0, -0.32], [x, rows * 0.27 + 0.28, -0.27], 0.05, 0.045, WOOD, '', 4);
  } else { // 녹슨 철판 담
    plates(k, span, n, tall ? 2.5 : 2.0, 0.5);
    pole(k, [-span / 2, 1.3, -0.09], [span / 2, 1.36, -0.09], 0.035, 0.035, '#4d4f4f', '', 4);
    for (const x of [-span * 0.48, 0, span * 0.48]) pole(k, [x, 0, -0.1], [x, tall ? 2.3 : 1.9, -0.1], 0.05, 0.05, DARK, '', 4);
    pole(k, [span * 0.25, 0, -1.1], [span * 0.25, 1.4, -0.12], 0.035, 0.035, '#4d4f4f', '', 4);
  }
}
/** 몰아낸 뒤에 남은 담의 흔적 */
function rubble(k: Kit, era: number, n: number): void {
  if (era === 3) { for (let j = 0; j < 4; j++) lump(k, (j - 1.5) * 0.6, 0.12, jig(j + n) * 0.4, 0.4, 0.13, 0.27, '#8f8266', j * 1.7); return; }
  if (era === 4) { k.box(0.9, 0.04, 1.7, PLATES[n % 5], 0, 0.02, 0.2, 0.4).box(0.85, 0.04, 1.3, PLATES[(n + 2) % 5], 0.8, 0.06, -0.1, -0.3); return; }
  for (let j = 0; j < 3; j++) pole(k, [(j - 1) * 0.5, 0, 0], [(j - 1) * 0.5 + (jig(j + n) - 0.5) * 0.5, 0.5 + jig(j + n + 1) * 0.5, 0.2], era === 2 ? 0.18 : 0.08, era === 2 ? 0.16 : 0.07, dim(WOOD, 0.75));
}
/** 구부러진 장대에 누더기를 매단 표지 */
function ragPole(k: Kit, h: number, T: Tone): void {
  pole(k, [0, 0, 0], [0.14, h * 0.6, 0], 0.075, 0.06, WOOD); pole(k, [0.14, h * 0.6, 0], [0, h + 0.5, 0.05], 0.06, 0.04, WOOD);
  pole(k, [-0.62, h * 0.86, 0], [0.66, h * 0.96, 0], 0.035, 0.03, DARK, '', 4);
  for (const [x, l, c] of [[-0.52, 0.62, T.flag], [-0.2, 0.9, T.cover[0]], [0.24, 0.5, T.cover[1]], [0.48, 0.78, T.flag]] as const) k.cloth([x - 0.1, h * 0.91 + x * 0.078, 0.03], [0.2, 0.016, 0], [0, -l, 0], c, 'hang');
  for (let j = 0; j < 5; j++) k.bead(0.17, STONE, Math.sin((j / 5) * TAU) * 0.26, 0.06, Math.cos((j / 5) * TAU) * 0.26, 0.75);
}
/** 문양 없는 낡은 깃발. 두 가닥으로 찢어져 나부낀다. */
function flagPole(k: Kit, h: number, color: string, r = 0.07): void {
  pole(k, [0, 0, 0], [0.04, h, 0], r, r * 0.6, WOOD);
  k.cloth([0.03, h - 0.08, 0], [0, -0.36, 0], [1.05, 0, 0], color, 'fly').cloth([0.03, h - 0.46, 0], [0, -0.26, 0], [0.7, 0, 0], color, 'fly');
}
/** 들어가는 길 양쪽에 선 문. x로 door만큼 벌어진다. */
function gate(k: Kit, era: number, door: number, T: Tone): void {
  const x = door / 2;
  if (era < 2) { // 누더기 깃대 둘. 돌터에는 그 사이에 누더기 줄을 건다.
    for (const s of [-1, 1]) put(k, s * x, 0, 0, s > 0 ? 0.4 : 2.6, () => ragPole(k, era ? 3.1 : 2.7, T));
    if (!era) return;
    rope(k, [-x, 3.5, 0], [x, 3.45, 0]);
    for (let j = 0; j < 5; j++) k.cloth([-x * 0.72 + j * x * 0.33, 3.47, 0], [0.22, 0, 0], [0, -0.35 - jig(j) * 0.4, 0], j % 2 ? T.flag : T.cover[j % 3], 'hang');
    return;
  }
  if (era === 2) { // 굵은 통나무 기둥과 가로 걸친 통나무, 민무늬 깃발
    for (const s of [-1, 1]) { pole(k, [s * x, 0, 0], [s * x, 4.0, 0], 0.26, 0.21, s > 0 ? WOOD : '#6f5034', PALE, 6); put(k, s * x, 3.6, 0.24, 0, () => flagPole(k, 2.1, T.flag, 0.045)); }
    pole(k, [-x - 0.5, 3.3, 0], [x + 0.5, 3.36, 0], 0.17, 0.15, LIGHT, '', 6);
    for (const s of [-1, 1]) k.box(0.5, 0.1, 0.5, '#9a8358', s * x, 3.24, 0);
    return;
  }
  if (era === 3) { // 각목 기둥과 널빤지, 매단 등, 발치의 자루
    for (const s of [-1, 1]) {
      k.box(0.3, 3.6, 0.3, s > 0 ? WOOD : DARK, s * x, 0, 0);
      for (let j = 0; j < 5; j++) lump(k, s * (x + 0.45 + (j % 3) * 0.45 - (j > 2 ? 0.2 : 0)), 0.15 + (j > 2 ? 0.27 : 0), 0.25, 0.4, 0.17, 0.27, j % 2 ? '#b0a07c' : '#a08f6c', j);
    }
    k.box(door + 0.9, 0.3, 0.1, LIGHT, 0, 3.2, 0.12).box(door + 0.6, 0.1, 0.36, DARK, 0, 3.55, 0);
    pole(k, [0, 3.2, 0], [0, 2.95, 0], 0.012, 0.012, IRON, '', 3); lantern(k, 0, 2.4, 0, 1.3);
    return;
  }
  for (const s of [-1, 1]) { // 철판을 덧댄 기둥과 쇠 파이프, 매단 등과 빈 간판
    pole(k, [s * x, 0, 0], [s * x, 3.9, 0], 0.09, 0.08, PIPE);
    k.box(0.5, 2.3 + (s > 0 ? 0.4 : 0), 0.05, PLATES[s > 0 ? 0 : 1], s * x, 0, 0.1).box(0.46, 1.1, 0.05, PLATES[s > 0 ? 3 : 2], s * x, 0.4, 0.14);
  }
  pole(k, [-x - 0.4, 3.6, 0], [x + 0.4, 3.66, 0], 0.06, 0.06, PIPE);
  pole(k, [x * 0.2, 3.6, 0], [x * 0.2, 3.3, 0], 0.012, 0.012, IRON, '', 3); lantern(k, x * 0.2, 2.75, 0, 1.3);
  for (const q of [-0.75, -0.25]) pole(k, [x * q, 3.6, 0], [x * q, 3.22, 0], 0.012, 0.012, IRON, '', 3);
  k.box(x * 0.72, 0.5, 0.04, RUST, -x * 0.5, 2.75, 0).box(x * 0.3, 0.16, 0.05, dim(RUST, 0.7), -x * 0.42, 2.95, 0.01);
}

// ---------- 불과 짐 ----------

/** 가운데의 불. 시대가 오르며 꼬치 걸이, 세 발 걸이와 솥, 구멍 뚫은 기름통으로 바뀐다. */
function hearth(k: Kit, era: number, burning: boolean): void {
  if (era === 4) {
    k.drum(0.3, 0.28, 0.85, 9, burning ? '#5a4a42' : '#48423f', 0, 0, 0, false);
    for (const h of [0.25, 0.6]) k.drum(0.31, 0.31, 0.05, 9, '#3b3533', 0, h, 0, false);
    for (let j = 0; j < 3; j++) k.box(0.2, 0.26, 0.14, j ? RUST : '#7a7f80', Math.sin(j * 2.3 + 1) * 1.0, 0, Math.cos(j * 2.3 + 1) * 1.0, j); // 깡통
    if (!burning) { k.cyl(0.26, 0.26, 0.03, 9, ASH, 0, 0.8, 0); return; }
    k.glowAs(GLOW.ember, () => { for (let j = 0; j < 6; j++) k.add(new THREE.PlaneGeometry(0.09, 0.07).translate(0, 0.3 + (j % 2) * 0.17, 0.3).rotateY((j / 6) * TAU), '#ff7a2a', true); });
    k.flame(0, 0.74, 0, 0.85).spot('smoke', 0, 1.6, 0, 0.8);
    return;
  }
  for (let j = 0; j < 9; j++) k.bead(0.17 + (j % 3) * 0.02, STONE, Math.sin((j / 9) * TAU) * 0.74, 0.07, Math.cos((j / 9) * TAU) * 0.74, 0.75);
  for (let j = 0; j < 4; j++) { const a = (j / 4) * TAU + 0.4; pole(k, [Math.sin(a) * 0.6, 0.07, Math.cos(a) * 0.6], [-Math.sin(a) * 0.08, burning ? 0.5 : 0.14, -Math.cos(a) * 0.08], 0.075, 0.06, burning ? DARK : SOOT); }
  if (!burning) { k.cyl(0.6, 0.66, 0.05, 9, ASH); return; }
  k.flame(0, 0.1, 0, 1.25).spot(era < 3 ? 'thin' : 'smoke', 0, 1.7, 0, 1);
  if (!era) { // 꼬치 걸이
    for (const s of [-1, 1]) pole(k, [s * 0.98, 0, 0], [s * 0.92, 1.12, 0], 0.035, 0.03, DARK, '', 4);
    pole(k, [-1.05, 1.05, 0], [1.05, 1.07, 0], 0.02, 0.02, WOOD, '', 4);
    lump(k, 0.05, 1.06, 0, 0.2, 0.1, 0.11, '#8a4a3a');
    return;
  }
  for (let j = 0; j < 3; j++) { const a = (j / 3) * TAU + 0.2; pole(k, [Math.sin(a) * 0.98, 0, Math.cos(a) * 0.98], [Math.sin(a) * 0.04, 1.95, Math.cos(a) * 0.04], 0.035, 0.03, era > 2 ? IRON : DARK, '', 4); }
  pole(k, [0, 1.9, 0], [0, 1.3, 0], 0.012, 0.012, IRON, '', 3);
  k.drum(0.25, 0.16, 0.27, 7, era > 1 ? '#3b3d3f' : '#8a5a3c', 0, 1.03, 0).drum(0.27, 0.27, 0.04, 7, era > 1 ? '#2c2e30' : '#6d452e', 0, 1.27, 0, false);
}
/** 무기 걸이. 걸린 것이 시대마다 다르다: 돌촉 창과 몽둥이, 활, 쇠창과 널빤지 방패, 화승총, 연발총과 철판 방패 */
function rack(k: Kit, era: number): void {
  for (const s of [-1, 1]) for (const z of [-0.32, 0.32]) pole(k, [s * 0.85, 0, z], [s * 0.85, 1.4, 0], 0.045, 0.035, WOOD, '', 4);
  pole(k, [-1.0, 1.36, 0], [1.0, 1.36, 0], 0.04, 0.04, DARK, '', 4);
  for (let j = 0; j < 4; j++) {
    const x = -0.6 + j * 0.4;
    if (era >= 3) { // 총: 개머리는 나무, 총열은 쇠
      pole(k, [x, 0.04, 0.42], [x, 0.62, 0.22], 0.05, 0.035, era > 3 ? DARK : LIGHT, '', 4); pole(k, [x, 0.6, 0.23], [x, era > 3 ? 1.35 : 1.62, era > 3 ? 0.0 : -0.06], 0.024, 0.02, '#3c4144', '', 4);
      if (era > 3) k.box(0.05, 0.2, 0.09, RUST, x, 0.52, 0.17);
    } else if (era === 1 && j % 2) { // 활
      pole(k, [x, 0.1, 0.44], [x, 0.85, 0.36], 0.02, 0.026, LIGHT, '', 4); pole(k, [x, 0.85, 0.36], [x, 1.6, -0.04], 0.026, 0.02, LIGHT, '', 4); rope(k, [x, 0.1, 0.44], [x, 1.6, -0.04]);
    } else { // 창
      pole(k, [x, 0.04, 0.4], [x, 1.95, -0.07], 0.026, 0.022, WOOD, '', 4);
      k.add(new THREE.ConeGeometry(0.07, 0.3, 4).scale(1, 1, 0.45).rotateX(-0.24).translate(x, 2.08, -0.105), era ? (era > 1 ? '#a9aca8' : '#b08d57') : STONE);
    }
  }
  if (!era) for (const x of [-1.2, 1.15]) pole(k, [x, 0.03, 0.4], [x * 0.95, 0.95, 0.1], 0.03, 0.075, DARK); // 끝이 굵은 몽둥이
  if (era === 2) for (const x of [-1.3, 1.25]) for (let j = -1; j < 2; j++) k.add(new THREE.BoxGeometry(0.19, 0.74 - Math.abs(j) * 0.08, 0.04).translate(j * 0.2, 0.39, 0).rotateX(-0.3).translate(x, 0, 0.3), j ? LIGHT : WOOD); // 기대 세운 널빤지 방패
  if (era === 4) for (const x of [-1.3, 1.25]) k.add(new THREE.BoxGeometry(0.56, 0.95, 0.03).translate(0, 0.5, 0).rotateX(-0.28).translate(x, 0, 0.3), x > 0 ? '#6e757a' : RUST); // 철판 방패
}
/** 빼앗아 쌓아 둔 짐 */
function loot(k: Kit, era: number, T: Tone): void {
  if (era < 2) { // 가죽 꾸러미와 바구니, 항아리
    lump(k, 0, 0.26, 0, 0.5, 0.28, 0.4, T.cover[1], 0.4); lump(k, 0.1, 0.62, 0.02, 0.36, 0.2, 0.3, T.cover[2], 1.2);
    k.box(0.06, 0.6, 0.84, ROPE, 0, 0, 0, 0.4);
    k.jar(-0.8, 0, 0.2, 1.4, '#a2603c', '#e6dcc3').drum(0.32, 0.23, 0.36, 8, '#b59a62', 0.78, 0, 0.12, false).cyl(0.3, 0.3, 0.03, 8, '#7a6a44', 0.78, 0.3, 0.12);
    return;
  }
  k.crate(0, 0, 0, 0.7, '#a67c4e', 0.2).crate(0.78, 0, 0.1, 0.52, LIGHT, -0.3).crate(0.1, 0.72, 0, 0.46, LIGHT, 0.6);
  if (era === 2) k.jar(-0.78, 0, 0.2, 1.4, '#a2603c', '#e6dcc3');
  else if (era === 3) keg(k, -0.82, 0.15);
  else can(k, -0.85, 0.1, '#6d5148');
}
/** 한쪽에 모아 둔 것: 펴서 말리는 가죽, 장작과 도끼, 천을 씌운 화약통, 기름통 */
function store(k: Kit, era: number, T: Tone): void {
  if (era < 2) {
    for (const s of [-1, 1]) pole(k, [s * 0.95, 0, 0], [s * 0.82, 1.95, 0], 0.045, 0.035, WOOD, '', 4);
    pole(k, [-1.0, 1.8, 0], [1.0, 1.85, 0], 0.035, 0.03, DARK, '', 4); pole(k, [-0.98, 0.34, 0], [0.98, 0.3, 0], 0.03, 0.03, DARK, '', 4);
    sheet(k, [-0.6, 1.62, 0.02], [0.58, 1.66, 0.02], [0.5, 0.52, 0.02], [-0.54, 0.48, 0.02], era ? T.patch : T.cover[2], 'tent', 0.5, 2);
    for (const [a, b] of [[[-0.6, 1.62, 0.02], [-0.88, 1.8, 0]], [[0.58, 1.66, 0.02], [0.86, 1.84, 0]], [[0.5, 0.52, 0.02], [0.92, 0.32, 0]], [[-0.54, 0.48, 0.02], [-0.94, 0.34, 0]]] as [V, V][]) rope(k, a, b);
    woodpile(k, 0.1, 1.0);
    return;
  }
  if (era === 2) { // 장작과 도끼를 꽂아 둔 그루터기
    woodpile(k, -0.5, 0);
    k.cyl(0.3, 0.34, 0.42, 8, LIGHT, 0.85, 0, 0.2);
    pole(k, [0.85, 0.4, 0.2], [1.25, 0.95, 0.3], 0.025, 0.025, WOOD, '', 4); k.box(0.05, 0.2, 0.26, '#a9aca8', 0.9, 0.38, 0.2, 0.3);
    return;
  }
  if (era === 3) { // 천을 씌워 둔 화약통
    keg(k, -0.55, 0); keg(k, 0.1, 0.1); keg(k, 0.72, -0.05); keg(k, -0.2, 0.05, 0.78);
    for (const s of [-1, 1]) pole(k, [s * 1.15, 0, -0.55], [s * 1.15, 1.95, -0.55], 0.04, 0.035, WOOD, '', 4);
    sheet(k, [-1.25, 1.9, -0.6], [1.25, 1.9, -0.6], [1.2, 1.25, 0.75], [-1.2, 1.25, 0.75], (r, c) => T.cover[(r + c) % 3], 'hang', 0.5, 2, 2);
    for (const s of [-1, 1]) tie(k, [s * 1.2, 1.25, 0.75], s * 1.35, 1.35);
    return;
  }
  can(k, -0.6, 0, '#6d5148'); can(k, 0.05, 0.15, '#566470'); can(k, 0.68, -0.05, RUST); // 기름통과 고철
  k.add(new THREE.CylinderGeometry(0.28, 0.28, 0.88, 10).rotateZ(Math.PI / 2).translate(0.1, 0.28, 0.95), '#7a7f80');
  put(k, -1.3, 0, 0.2, 1.2, () => plates(k, 1.5, 3, 0.9, 0.3));
}
/** 망루. 불 쪽(z+)으로 사다리를 낸다. */
function lookout(k: Kit, era: number, T: Tone): void {
  const h = era < 2 ? 2.5 : 3.2, pipe = era === 4, leg = pipe ? PIPE : WOOD, r = pipe ? 0.045 : 0.075, roof = era ? 1.05 : 0.6;
  for (const x of [-1, 1]) for (const z of [-1, 1]) pole(k, [x * 1.0, 0, z * 1.0], [x * 0.78, h + roof, z * 0.78], r, r * 0.8, x * z > 0 ? leg : pipe ? '#5f6465' : LIGHT);
  k.box(1.85, 0.1, 1.85, DARK, 0, h, 0);
  for (const s of [-1, 1]) { pole(k, [-0.95, 0.5, s * 0.95], [0.86, h - 0.15, s * 0.84], r * 0.6, r * 0.6, pipe ? leg : DARK, '', 4); pole(k, [s * 0.95, 0.5, 0.95], [s * 0.84, h - 0.15, -0.86], r * 0.6, r * 0.6, pipe ? leg : DARK, '', 4); }
  for (const x of [-0.28, 0.28]) pole(k, [x, 0, 1.75], [x, h + 0.12, 0.95], 0.035, 0.03, LIGHT, '', 4);
  for (let j = 1; j < 6; j++) pole(k, [-0.3, ((h + 0.1) * j) / 6, 1.75 - (0.8 * j) / 6], [0.3, ((h + 0.1) * j) / 6, 1.75 - (0.8 * j) / 6], 0.022, 0.022, LIGHT, '', 3);
  // 가슴막이: 불 쪽만 트고 세 쪽을 막는다
  const y = h + 0.1;
  for (const [n, ax, az, turn] of [[0, 0, -0.84, 0], [1, -0.84, 0, Math.PI / 2], [2, 0.84, 0, -Math.PI / 2]] as const) put(k, ax, y, az, turn, () => {
    if (era < 2) { // 가로 댄 장대에 길이가 제각각인 가죽 석 장을 걸었다. 사이로 안이 들여다보인다.
      pole(k, [-0.9, 0.7, 0], [0.9, 0.66, 0], 0.03, 0.028, DARK, '', 4);
      for (let j = 0; j < 3; j++) {
        const x0 = -0.82 + j * 0.57, x1 = x0 + 0.5, low = 0.04 + jig(n * 3 + j) * 0.3, skew = (jig(n + j * 2 + 1) - 0.5) * 0.16;
        sheet(k, [x0, 0.69, 0.03], [x1, 0.67, 0.03], [x1 - 0.04, low + skew, 0.05], [x0 + 0.03, low - skew, 0.05], era && j === 1 ? T.patch : T.cover[(n + j) % 3], 'hang', 0.5, 2);
      }
    }
    else if (era === 2) { k.box(1.7, 0.24, 0.05, LIGHT, 0, 0.1, 0).box(1.7, 0.22, 0.05, WOOD, 0, 0.42, 0).box(1.7, 0.06, 0.07, DARK, 0, 0.72, 0); }
    else if (era === 3) for (let j = 0; j < 5; j++) lump(k, (j % 3) * 0.56 - 0.56 + (j > 2 ? 0.28 : 0), j > 2 ? 0.4 : 0.14, 0, 0.3, 0.14, 0.2, j % 2 ? '#b0a07c' : '#a08f6c', j);
    else plates(k, 1.7, n, 0.62, 0.22);
  });
  if (!era) { k.cloth([-0.78, h + 0.6, -0.78], [0.2, 0, 0], [0, -0.6, 0], T.flag, 'hang'); return; }
  const top = h + roof;
  if (era === 1) sheet(k, [-1.0, top + 0.08, -0.95], [1.0, top + 0.08, -0.95], [1.05, top - 0.25, 1.05], [-1.05, top - 0.25, 1.05], (r, c) => (r === 1 && c === 0 ? T.patch : T.cover[c]), 'tent', 0.8, 2, 2); // 가죽 지붕
  else if (era === 2) { k.frustum(2.4, 2.4, 0.7, 2.4, 0, DARK, 0, top, 0); put(k, 0.78, top + 0.3, -0.78, 0, () => flagPole(k, 1.7, T.flag, 0.04)); }
  else if (era === 3) { for (const s of [-1, 1]) sheet(k, [-1.15, top + 0.6, 0], [1.15, top + 0.6, 0], [1.2, top - 0.05, s * 1.2], [-1.2, top - 0.05, s * 1.2], (r, c) => (r === 1 && c === (s > 0 ? 1 : 0) ? T.patch : T.cover[s > 0 ? 0 : 2]), 'tent', 0.7, 2, 2); pole(k, [-1.2, top + 0.6, 0], [1.2, top + 0.6, 0], 0.035, 0.035, DARK, '', 4); lantern(k, 0, top - 0.5, 0, 1.2); }
  else { sheet(k, [-1.1, top + 0.12, -1.0], [1.1, top + 0.12, -1.0], [1.15, top - 0.2, 1.1], [-1.15, top - 0.2, 1.1], (r, c) => (r === 1 && c === 0 ? T.patch : T.cover[c % 2]), 'tent', 1, 2, 2); lantern(k, 0.6, top - 0.75, 0.6, 1.2); }
}

export interface CampLook {
  live: THREE.BufferGeometry; glow: THREE.BufferGeometry | null;
  /** 몰아낸 뒤의 모습 */
  dead: THREE.BufferGeometry;
  /** 연기와 불의 빛무리가 나는 자리(life.ts) */
  life: Spot[];
}
/** 야영지 하나. 등급이 오르면 움막이 늘고 담이 둘러지며, 요새(3)에는 망루가 선다. 시대가 오르면 조금 넓어지고 재료가 바뀐다. */
export function campLook(level: number, era: number): CampLook {
  yaw = 0; waves = level * 31 + era * 7;
  const T = TONES[era], k = new Kit().alive(), dead = new Kit();
  const tents = 2 + level + (era > 1 ? 1 : 0), R = 4.6 + level * 0.75 + era * 0.3, out = R + (level > 1 ? 3.0 : 2.5), step = TAU / tents, way = 0.5 - step / 2, chief = level > 1 ? Math.floor((tents - 1) / 2) : -1;
  const ring = (kit: Kit, a: number, r: number, make: () => void, turn = Math.PI) => put(kit, Math.sin(a) * r, 0, Math.cos(a) * r, a + turn, make);
  hearth(k, era, true); hearth(dead, era, false);
  for (let i = 0; i < tents; i++) {
    const a = 0.5 + i * step, r = R + (i === chief ? 0.35 : 0) + (era === 1 ? 0.3 : 0);
    ring(k, a, r, () => shelter(k, era, i === chief, i));
    ring(dead, a, r, () => wreck(dead, era, i === chief, i));
  }
  // 움막 사이의 틈: 0번은 들어가는 길이라 비우고, 나머지에 짐과 망루를 둔다.
  const gap = (j: number) => way + j * step, watch = level === 3 ? [2, tents - 2] : [];
  ring(k, gap(1) - 0.2, R * 0.97, () => rack(k, era));
  ring(k, gap(1) + 0.25, R * 0.95, () => loot(k, era, T));
  ring(k, gap(tents - 1), R * 0.98, () => store(k, era, T));
  ring(dead, gap(1), R * 0.95, () => { dead.crate(0, 0, 0, 0.6, dim(LIGHT, 0.7), 0.5); pole(dead, [-0.9, 0.05, 0.2], [0.6, 0.12, -0.3], 0.04, 0.035, dim(WOOD, 0.7)); });
  for (const j of watch) ring(k, gap(j), R + 0.6, () => lookout(k, era, T));
  for (let j = 2; j < tents - 1; j++) if (!watch.includes(j)) ring(k, gap(j), R * 0.98, () => (j % 2 ? loot(k, era, T) : woodpile(k)));
  // 담: 들어가는 길을 뺀 둘레를 칸으로 나눈다. 작은 야영지는 길목과 뒤에만, 소굴은 한 칸 걸러, 요새는 거의 다 두른다.
  const door = 3.8, slots = Math.round((TAU * out - door) / 3.3), slot = (TAU * out - door) / slots;
  for (let i = 0; i < slots; i++) {
    const a = way + (door / 2 + (i + 0.5) * slot) / out;
    if (!(level === 1 ? i === 0 || i === slots - 1 || i === slots >> 1 : level === 2 ? i % 2 === 0 || i === slots - 1 : i % 4 !== 2)) continue;
    ring(k, a, out, () => fence(k, era, slot * 0.97, i, level === 3), 0);
    if (i % 2 === 0) ring(dead, a, out, () => rubble(dead, era, i), 0);
  }
  if (level > 1) ring(k, way, out, () => gate(k, era, door, T), 0);
  else ring(k, way + 0.36, R + 1.2, () => (era < 2 ? ragPole(k, 2.4, T) : flagPole(k, 3.6, T.flag)));
  const live = k.build();
  return { live: live.solid, glow: live.glow, dead: dead.build().solid, life: live.life ?? [] };
}
