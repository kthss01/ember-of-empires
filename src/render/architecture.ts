import { lookEra } from '../sim/era';
import * as THREE from 'three';
import { FACTIONS } from '../sim/config';
import type { BuildingType, Era, FactionId } from '../sim/types';
import { Kit, type P2 } from './kit';
import { landmark, type Style } from './landmarks';

// 네 진영의 건축 양식은 이 게임을 위해 새로 만든 것이다. 특정 게임이나 실제 유적을 본뜨지 않는다.
const STYLE: Record<FactionId, Style> = {
  neoul: { wall: '#efe5cd', frame: '#74503b', base: '#b3ac9b', pave: '#cfc6b0', roof: '#2f8795', roof2: '#1f6578', trim: '#efc27c', accent: '#e07a55', leaf: '#3f6f78' },
  moru: { wall: '#b5a28d', frame: '#5b4339', base: '#81766d', pave: '#998d81', roof: '#a94b33', roof2: '#823728', trim: '#dc9042', accent: '#48403c', leaf: '#6b3a2b' },
  irang: { wall: '#e9c78a', frame: '#8a5a34', base: '#b99a6d', pave: '#d1b585', roof: '#cb9a35', roof2: '#a97a29', trim: '#b64a31', accent: '#4f7d4b', leaf: '#7a4a2a' },
  seori: { wall: '#90694c', frame: '#523c33', base: '#8b929b', pave: '#a5abb2', roof: '#4f589f', roof2: '#3a427d', trim: '#e8eef5', accent: '#8cc0d6', leaf: '#3f4a78' },
};
const GOLD = '#e8b54a';
const KEEL: P2[] = [[0, 1], [0.16, 0.82], [0.42, 0.42], [0.74, 0.14], [1, 0], [1, -0.08]];
const STEEP: P2[] = [[0, 1], [0.5, 0.46], [0.84, 0.08], [1, 0], [1, -0.06]];

/** 진영 고유 지붕. w, d는 벽 바깥 크기이고 처마는 스스로 내민다. */
function roof(k: Kit, f: FactionId, s: Style, w: number, d: number, h: number, y: number, era: Era, color = s.roof): void {
  if (f === 'neoul') {
    const W = w + 1.1, D = d + 1.1;
    k.roof(W, D, h, KEEL, color, 0.55, 8, y);
    for (let i = 0; i <= 4; i++) { // 배의 늑골 같은 지붕 살
      const t = i / 2 - 1, z = (t * D) / 2 * 0.97, l = 0.55 * Math.abs(t) ** 3;
      for (const q of [-1, 1]) for (let n = 0; n < 4; n++) {
        const a = KEEL[n], b = KEEL[n + 1], X = (W / 2) * (1 + l * 0.12);
        const yy = (p: P2) => y + p[1] * h + l * h * (0.35 + 0.65 * p[1]) + 0.05;
        k.beam([q * a[0] * X, yy(a), z], [q * b[0] * X, yy(b), z], 0.11, s.roof2);
      }
    }
    k.beam([0, y + h + 0.06, -D * 0.33], [0, y + h + 0.06, D * 0.33], 0.2, s.trim);
    for (const q of [-1, 1]) { // 뱃머리 장식
      k.beam([0, y + h * 1.12, q * D * 0.33], [0, y + h * 1.62, q * D * 0.52], 0.2, s.trim);
      k.beam([0, y + h * 1.62, q * D * 0.52], [0, y + h * 2.05, q * D * 0.5], 0.15, era > 0 ? GOLD : s.trim);
    }
  } else if (f === 'moru') {
    const tiers = 2 + era;
    k.box(w + 0.5, 0.22, d + 0.5, s.accent, 0, y);
    let yy = y + 0.22;
    for (let i = 0; i < tiers; i++) {
      const q = 1 - i * (0.72 / tiers), th = (h * 0.95) / tiers;
      k.batter((w + 0.25) * q, th, (d + 0.25) * q, 0.12, i % 2 ? s.roof2 : color, 0, yy);
      k.box((w + 0.25) * q - 0.05, 0.09, (d + 0.25) * q - 0.05, s.trim, 0, yy + th - 0.05);
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.batter(0.34, 0.42, 0.34, 0.07, s.base, a * ((w + 0.1) * q / 2 - 0.16), yy + th - 0.02, b * ((d + 0.1) * q / 2 - 0.16));
      yy += th;
    }
    k.cyl(0.2 + w * 0.03, 0.3 + w * 0.05, h * 0.55, 6, s.accent, 0, yy).cyl(0.34 + w * 0.03, 0.26 + w * 0.03, 0.16, 6, s.trim, 0, yy + h * 0.55);
    k.add(new THREE.CylinderGeometry(0.16 + w * 0.02, 0.16 + w * 0.02, 0.1, 6).translate(0, yy + h * 0.55 + 0.18, 0), '#ff8b33', true);
  } else if (f === 'irang') {
    const layers = 3 + era, R = Math.max(w, d) / 2 + 0.62;
    for (let i = 0; i < layers; i++) {
      const q = i / layers, r0 = R * (1 - q * 0.86), r1 = R * (1 - (q + 1 / layers) * 0.86) * 0.86, th = (h * 1.05) / layers;
      k.cyl(r1, r0, th * 1.18, 14, i % 2 ? s.roof2 : color, 0, y + i * th);
      k.cyl(r0 * 0.985, r0 * 1.01, 0.09, 14, s.roof2, 0, y + i * th - 0.05);
    }
    k.cyl(0.1, 0.2, 0.42, 7, s.trim, 0, y + h * 1.05).ball(0.19, era > 0 ? GOLD : s.trim, 0, y + h * 1.05 + 0.55, 0, 1.3);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * 6.283; k.beam([0, y + h * 1.12, 0], [Math.cos(a) * 0.4, y + h * 1.12 + 0.5, Math.sin(a) * 0.4], 0.05, '#ead08a'); }
  } else {
    const W = w + 0.9, D = d + 0.8, H = h * 1.45;
    k.roof(W, D, H, STEEP, color, 0.08, 4, y);
    k.roof(W * 0.62, D + 0.24, H * 0.66, STEEP, s.roof2, 0.08, 4, y + H * 0.46);
    for (const q of [-1, 1]) {
      k.beam([-W * 0.09, y + H * 1.0, q * (D / 2 + 0.16)], [W * 0.13, y + H * 1.38, q * (D / 2 + 0.16)], 0.12, s.trim);
      k.beam([W * 0.09, y + H * 1.0, q * (D / 2 + 0.16)], [-W * 0.13, y + H * 1.38, q * (D / 2 + 0.16)], 0.12, s.trim);
      // 처마에 쌓인 눈
      k.box(0.34, 0.14, D * 0.94, '#f3f7fb', q * W * 0.46, y + 0.03).box(0.26, 0.13, D * 0.6, '#f3f7fb', q * W * 0.285, y + H * 0.52, D * 0.08);
    }
    k.box(0.26, 0.16, D * 0.8, '#f3f7fb', 0, y + H * 1.1);
  }
}

/** 벽체와 창, 기둥. 이랑은 둥근 집이고 나머지는 네모난 집이다. */
function body(k: Kit, f: FactionId, s: Style, w: number, d: number, h: number, y: number, windows: number): void {
  const wy = y + h * 0.42, wh = h * 0.32;
  if (f === 'irang') {
    const r = Math.max(w, d) / 2;
    k.cyl(r * 0.96, r, h, 14, s.wall, 0, y).cyl(r * 1.03, r * 1.05, h * 0.16, 14, s.base, 0, y).cyl(r * 1.0, r * 1.0, h * 0.09, 14, s.trim, 0, y + h * 0.8);
    for (let i = 0; i < 14; i++) { const a = ((i + 0.5) / 14) * 6.283; k.box(0.13, 0.13, 0.05, s.accent, Math.sin(a) * r * 0.99, y + h * 0.68, Math.cos(a) * r * 0.99, a); }
    for (let i = 1; i <= windows * 2; i++) { const a = (i / (windows * 2 + 1)) * 6.283; k.window(Math.sin(a) * r * 0.97, wy, Math.cos(a) * r * 0.97, 0.36, wh, s.frame, a); }
    return;
  }
  if (f === 'moru') {
    k.batter(w, h, d, 0.14, s.wall, 0, y);
    for (let i = 1; i < 4; i++) k.box(w - 0.02 - i * 0.055, 0.05, d - 0.02 - i * 0.055, s.base, 0, y + (h * i) / 4);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.batter(0.5, h * 1.02, 0.5, 0.09, s.base, a * (w / 2 - 0.12), y, b * (d / 2 - 0.12));
  } else {
    k.box(w, h, d, s.wall, 0, y).box(w + 0.1, h * 0.14, d + 0.1, s.base, 0, y);
    if (f === 'seori') for (let i = 1; i < 6; i++) { // 통나무 결
      const yy = y + (h * i) / 6;
      k.box(w + 0.09, 0.1, d + 0.09, i % 2 ? s.frame : '#a47a58', 0, yy);
    }
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(0.22, h, 0.22, s.frame, (a * w) / 2, y, (b * d) / 2);
    k.box(w + 0.16, 0.16, d + 0.16, s.frame, 0, y + h - 0.16);
  }
  for (let i = 0; i < windows; i++) {
    const t = windows === 1 ? 0 : (i / (windows - 1) - 0.5) * d * 0.56;
    k.window(w / 2 - (f === 'moru' ? 0.06 : 0), wy, t, 0.4, wh, s.frame, Math.PI / 2).window(-w / 2 + (f === 'moru' ? 0.06 : 0), wy, t, 0.4, wh, s.frame, -Math.PI / 2);
    const u = windows === 1 ? 0 : (i / (windows - 1) - 0.5) * w * 0.56;
    k.window(u, wy, -d / 2 + (f === 'moru' ? 0.06 : 0), 0.4, wh, s.frame, Math.PI);
  }
}

/** 마당에 놓는 생활 소품. 진영마다 다르다. */
function clutter(k: Kit, f: FactionId, s: Style, x: number, z: number): void {
  if (f === 'neoul') { // 말리는 그물과 바구니
    k.beam([x - 0.6, 0, z], [x - 0.6, 1.1, z], 0.08, s.frame).beam([x + 0.6, 0, z], [x + 0.6, 1.1, z], 0.08, s.frame).beam([x - 0.7, 1.05, z], [x + 0.7, 1.05, z], 0.07, s.frame);
    for (let i = 0; i < 6; i++) k.beam([x - 0.5 + i * 0.2, 1.05, z], [x - 0.5 + i * 0.2, 0.35 + (i % 2) * 0.12, z + 0.08], 0.03, '#d9cfae');
    k.cyl(0.24, 0.17, 0.26, 8, '#b98a4e', x + 0.2, 0, z + 0.42);
  } else if (f === 'moru') { // 광석 더미와 모루
    k.ball(0.27, '#6f6a68', x, 0.16, z).ball(0.2, '#c77b3c', x + 0.32, 0.13, z + 0.1).ball(0.17, '#7d7773', x + 0.1, 0.36, z + 0.05);
    k.box(0.22, 0.32, 0.22, s.frame, x - 0.5, 0, z + 0.2).box(0.5, 0.14, 0.2, '#4c4f55', x - 0.5, 0.32, z + 0.2);
  } else if (f === 'irang') {
    k.jar(x, 0, z, 1.35, '#b8623a', '#f0d9a0').jar(x + 0.5, 0, z + 0.16, 1, '#a65430', s.accent).jar(x - 0.38, 0, z + 0.3, 0.85, '#c9794a', '#f0d9a0');
  } else { // 장작과 등불
    for (let i = 0; i < 6; i++) k.add(new THREE.CylinderGeometry(0.1, 0.1, 0.8, 6).rotateX(Math.PI / 2).translate(x + ((i % 3) - 1) * 0.21 + (i > 2 ? 0.1 : 0), 0.1 + Math.floor(i / 3) * 0.18, z), i % 2 ? '#8b6343' : '#a57a53');
    k.cyl(0.04, 0.05, 1.2, 5, s.frame, x + 0.62, 0, z + 0.2).add(new THREE.BoxGeometry(0.2, 0.26, 0.2).translate(x + 0.62, 1.3, z + 0.2), '#ffd27a', true);
  }
}

/** 문명을 나타내는 불씨 기념비 */
function monument(k: Kit, s: Style, x: number, y: number, z: number, h: number, era: Era): void {
  k.box(0.8, 0.22, 0.8, s.pave, x, y, z).batter(0.5, h, 0.5, 0.12, s.base, x, y + 0.22, z).box(0.56, 0.1, 0.56, s.trim, x, y + 0.2 + h * 0.55, z);
  k.add(new THREE.OctahedronGeometry(0.24).scale(1, 1.6, 1).translate(x, y + h + 0.6, z), era > 1 ? GOLD : s.trim);
}

const cache = new Map<string, ReturnType<Kit['build']>>();
/** level은 건물 등급(1~3). 등급에 따라 달라지는 모습은 여기서 만든다. */
/** 아직 제 모습이 없는 건축은 가장 비슷한 것으로 보여 준다. 모델이 들어오면 여기서 지운다. */
const STAND_IN: Partial<Record<BuildingType, BuildingType>> = { launchpad: 'observatory', lighthouse: 'observatory', skyear: 'observatory', archive: 'academy', garden: 'wonder', greatgate: 'wonder', glasshall: 'wonder', irontower: 'wonder', shellhouse: 'wonder' };
export function buildingModel(type: BuildingType, f: FactionId, age: Era, level = 1): ReturnType<Kit['build']> {
  type = STAND_IN[type] ?? type;
  const era: Era = lookEra(age); // 모습이 없는 새 시대는 앞 시대의 모습으로 그린다.
  const key = `${type}|${f}|${era}|${level}`, hit = cache.get(key);
  if (hit) return hit;
  const k = new Kit(), s = STYLE[f], cloth = FACTIONS[f].color, round = f === 'irang';
  const flat = (r: number, h = 0.16) => k.cyl(r, r + 0.12, h, 18, s.pave);
  const known = landmark(k, type, f, s, cloth, era, { body: (...a) => body(k, f, s, ...a), roof: (...a) => roof(k, f, s, ...a), clutter: (...a) => clutter(k, f, s, ...a) });
  if (!known) switch (type) {
    case 'hall': {
      k.cyl(4.35, 4.6, 0.45, 20, s.base).cyl(3.95, 4.05, 0.4, 20, s.pave, 0, 0.45);
      k.stairs(2.3, 0.85, 1.5, 5, s.pave, 0, 3.35);
      for (const q of [-1, 1]) k.box(0.3, 1.05, 1.5, s.base, q * 1.32, 0, 4.05).brazier(q * 1.32, 1.05, 4.3, 0.72, s.base);
      const y = 0.85, w = 4.3, d = 3.5, h = 2.25;
      k.at(0, 0, -0.55, 0, () => {
        body(k, f, s, w, d, h, y, 3);
        k.door(0, y, (round ? 2.1 : d / 2) + 0.02, 1.05, 1.6, s.trim, s.leaf);
        roof(k, f, s, w, d, 1.35, y + h, era);
        const y2 = y + h + (f === 'moru' ? 1.1 : 0.85), w2 = 2.3, d2 = 1.9, h2 = 1.25 + era * 0.25; // 위층
        body(k, f, s, w2, d2, h2, y2, 1);
        k.window(0, y2 + h2 * 0.35, (round ? 1.13 : d2 / 2) + 0.01, 0.6, h2 * 0.4, s.trim);
        roof(k, f, s, w2, d2, 1.2 + era * 0.25, y2 + h2, era, s.roof2);
      });
      // 앞 주랑
      const cols = 4 + era * 2, cz = 1.95;
      for (let i = 0; i < cols; i++) { const x = (i / (cols - 1) - 0.5) * 4; if (Math.abs(x) > 0.55) k.column(x, cz, y, 1.95, 0.15 + era * 0.015, f === 'seori' ? s.frame : era ? s.pave : s.frame, s.trim); }
      k.box(4.5, 0.2, 0.5, s.frame, 0, y + 1.95, cz).box(4.62, 0.12, 0.62, s.trim, 0, y + 2.15, cz);
      for (let i = 0; i < 7; i++) k.box(0.3, 0.3, 0.08, i % 2 ? cloth : s.accent, (i / 6 - 0.5) * 3.9, y + 1.62, cz + 0.25);
      for (const q of [-1, 1]) k.banner(q * 3.35 - 0.2, 0.85, 1.9, 3.9, cloth, s.frame);
      if (era > 0) for (const q of [-1, 1]) monument(k, s, q * 2.75, 0.85, 2.45, 1.3 + era * 0.3, era);
      k.at(-3.2, 0.85, -0.4, 0.4, () => clutter(k, f, s, 0, 0));
      break;
    }
    case 'house': {
      flat(2.45, 0.12);
      const w = round ? 2.7 : 2.7, d = round ? 2.7 : 2.15;
      k.at(-0.15, 0.12, -0.3, 0, () => {
        body(k, f, s, w, d, 1.5, 0, 1);
        k.door(round ? 0 : -0.5, 0, (round ? 1.33 : d / 2) + 0.02, 0.62, 1.05, s.frame, s.leaf);
        if (!round) k.window(0.65, 0.6, d / 2 + 0.01, 0.42, 0.48, s.frame);
        roof(k, f, s, w, d, 1.05, 1.5, era);
      });
      if (era > 0) k.at(1.35, 0.12, -0.75, 0, () => { body(k, f, s, 1.15, 1.2, 1.05, 0, 1); roof(k, f, s, 1.15, 1.2, 0.6, 1.05, 0, s.roof2); });
      // 처마 밑 차양과 마당
      k.beam([-1.5, 0.1, 1.55], [-1.5, 1.25, 1.55], 0.08, s.frame).beam([0.1, 0.1, 1.55], [0.1, 1.25, 1.55], 0.08, s.frame);
      k.add(new THREE.BoxGeometry(1.85, 0.05, 0.95).rotateX(0.24).translate(-0.7, 1.32, 1.2), cloth);
      clutter(k, f, s, 1.35, 1.25);
      break;
    }
    case 'storehouse': {
      flat(2.65, 0.14);
      for (const x of [-1.5, 0, 1.5]) for (const z of [-1.2, 0.9]) k.cyl(0.15, 0.2, 0.62, 7, s.base, x, 0.12, z);
      k.at(0, 0.74, -0.15, 0, () => {
        k.box(3.9, 0.16, 3, s.frame);
        body(k, f, s, round ? 2.9 : 3.4, round ? 2.9 : 2.4, 1.5, 0.16, 2);
        k.door(0, 0.16, (round ? 1.42 : 1.2) + 0.02, 1.1, 1.15, s.trim, s.leaf);
        roof(k, f, s, round ? 2.9 : 3.4, round ? 2.9 : 2.4, 1.15, 1.66, era);
      });
      k.stairs(1.2, 0.86, 0.8, 4, s.frame, 0, 1.35);
      k.crate(1.75, 0.14, 1.45, 0.6, '#b9864c', 0.3).crate(1.25, 0.14, 1.85, 0.42, '#a87640', -0.2).crate(1.7, 0.74, 1.42, 0.4, '#c69658', 0.7);
      for (let i = 0; i < 3; i++) k.ball(0.25, i % 2 ? '#d9c08c' : '#c8ab74', -1.85 + i * 0.38, 0.32, 1.6 + (i % 2) * 0.22, 0.85);
      break;
    }
    case 'barracks': {
      flat(3.3, 0.14);
      k.at(0, 0.14, -1.25, 0, () => {
        body(k, f, s, round ? 3 : 4.6, round ? 3 : 1.9, 1.75, 0, 2);
        k.door(0, 0, (round ? 1.47 : 0.95) + 0.02, 0.95, 1.3, s.trim, s.leaf);
        roof(k, f, s, round ? 3 : 4.6, round ? 3 : 1.9, 1.1, 1.75, era);
        if (era > 0) for (const q of [-1, 1]) k.at(q * 2.35, 0, 0.4, 0, () => { body(k, f, s, 1, 1, 2.5, 0, 0); roof(k, f, s, 1, 1, 0.7, 2.5, 0, s.roof2); });
      });
      k.cyl(1.35, 1.35, 0.06, 18, '#d3b67c', -0.7, 0.14, 1.35);
      for (const [x, z] of [[-1.4, 1.1], [-0.6, 1.9], [0, 1.0]]) { // 훈련용 허수아비
        k.cyl(0.06, 0.08, 1.35, 6, s.frame, x, 0.18, z).box(0.86, 0.1, 0.1, s.frame, x, 1.05, z).cyl(0.2, 0.16, 0.55, 8, '#d8bd7c', x, 0.72, z).ball(0.17, '#d8bd7c', x, 1.5, z).box(0.42, 0.12, 0.34, cloth, x, 0.95, z);
      }
      k.beam([1.2, 0.14, 1.9], [1.2, 1.0, 1.9], 0.09, s.frame).beam([2.5, 0.14, 1.9], [2.5, 1.0, 1.9], 0.09, s.frame).beam([1.1, 0.9, 1.9], [2.6, 0.9, 1.9], 0.09, s.frame);
      for (let i = 0; i < 5; i++) { const x = 1.3 + i * 0.27; k.beam([x, 0.14, 2.25], [x, 1.75, 1.8], 0.045, '#80583a').add(new THREE.ConeGeometry(0.075, 0.28, 4).translate(x, 1.88, 1.77), '#c8d0d4'); }
      k.at(2.1, 0.14, 0.8, 0.3, () => { k.cyl(0.42, 0.42, 0.09, 12, cloth, 0, 0, 0).cyl(0.14, 0.14, 0.14, 8, GOLD, 0, 0, 0); });
      k.banner(-2.75, 0.14, 0.9, 3.4, cloth, s.frame).banner(2.55, 0.14, 0.2, 3.4, cloth, s.frame);
      break;
    }
    case 'outpost': {
      flat(1.85, 0.2);
      const H = 2.7 + era * 0.5;
      if (round) k.cyl(1.0, 1.3, H, 12, s.wall, 0, 0.2).cyl(1.34, 1.38, 0.35, 12, s.base, 0, 0.2).cyl(1.1, 1.12, 0.14, 12, s.trim, 0, H * 0.7);
      else k.batter(2.3, H, 2.3, 0.34, f === 'moru' ? s.wall : s.base, 0, 0.2).box(1.95, 0.12, 1.95, s.trim, 0, H * 0.68);
      k.door(0, 0.2, round ? 1.27 : 1.08, 0.6, 1.05, s.trim, s.leaf);
      k.window(0, H * 0.74 + 0.1, round ? 1.05 : 0.9, 0.36, 0.42, s.trim);
      k.cyl(1.35, 1.0, 0.36, round ? 12 : 8, s.frame, 0, H + 0.2).cyl(1.4, 1.4, 0.1, round ? 12 : 8, s.trim, 0, H + 0.56);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283 + 0.39; k.box(0.34, 0.4, 0.2, f === 'seori' ? s.frame : s.pave, Math.sin(a) * 1.24, H + 0.62, Math.cos(a) * 1.24, a); }
      k.brazier(0, H + 0.6, 0, 1.15, s.base);
      for (const a of [2.3, 4]) k.banner(Math.sin(a) * 1.4 - 0.2, 0.2, Math.cos(a) * 1.4, 3.1, cloth, s.frame);
      break;
    }
    case 'tower': {
      flat(1.85, 0.18);
      const H = 3.9;
      if (era === 0) {
        for (const x of [-1, 1]) for (const z of [-1, 1]) k.beam([x * 1.15, 0.1, z * 1.15], [x * 0.85, H, z * 0.85], 0.2, s.frame);
        for (const q of [-1, 1]) for (const yy of [0.35, 2]) {
          k.beam([-1.05, yy, q * 1.05], [1, yy + 1.5, q * 0.95], 0.09, s.frame).beam([1.05, yy, q * 1.05], [-1, yy + 1.5, q * 0.95], 0.09, s.frame);
          k.beam([q * 1.05, yy, -1.05], [q * 0.95, yy + 1.5, 1], 0.09, s.frame);
        }
        for (let i = 0; i < 9; i++) k.box(0.55, 0.06, 0.08, '#a67d50', 0, 0.45 + i * 0.4, 1.2 - i * 0.03);
      } else if (round) k.cyl(0.95, 1.25, H, 12, s.wall, 0, 0.1).cyl(1.05, 1.07, 0.16, 12, s.trim, 0, 2.6);
      else k.batter(2.2, H, 2.2, 0.28, f === 'seori' ? s.wall : s.base, 0, 0.1).box(1.9, 0.14, 1.9, s.trim, 0, 2.4);
      if (era > 0) k.door(0, 0.18, round ? 1.22 : 1.06, 0.6, 1.1, s.trim, s.leaf).window(0, 2.8, round ? 1.02 : 0.87, 0.3, 0.55, s.trim);
      k.box(2.7, 0.2, 2.7, s.frame, 0, H);
      for (const q of [-1, 1]) {
        k.box(2.7, 0.55, 0.12, s.wall, 0, H + 0.2, q * 1.29).box(0.12, 0.55, 2.7, s.wall, q * 1.29, H + 0.2).box(2.76, 0.09, 0.18, s.trim, 0, H + 0.73, q * 1.29).box(0.18, 0.09, 2.76, s.trim, q * 1.29, H + 0.73);
        for (const z of [-1, 1]) k.box(0.15, 1.5, 0.15, s.frame, q * 1.18, H + 0.2, z * 1.18);
      }
      roof(k, f, s, 2.2, 2.2, 0.95, H + 1.7, 0);
      k.box(0.6, 1.3, 0.05, cloth, 0, H - 1.05, 1.36);
      break;
    }
    case 'workshop': {
      flat(3.1, 0.14);
      k.at(-0.5, 0.14, -0.7, 0, () => {
        body(k, f, s, round ? 3 : 3.3, round ? 3 : 2.5, 1.7, 0, 2);
        k.door(0, 0, (round ? 1.47 : 1.25) + 0.02, 1.2, 1.25, s.trim, s.leaf);
        roof(k, f, s, round ? 3 : 3.3, round ? 3 : 2.5, 1.15, 1.7, era);
      });
      k.batter(1.25, 1.5, 1.25, 0.14, '#7c6f68', 1.95, 0.14, -0.4).batter(0.72, 2.3, 0.72, 0.12, '#6a5f5a', 1.95, 1.6, -0.5).box(0.72, 0.12, 0.72, s.trim, 1.95, 3.85, -0.5);
      k.add(new THREE.BoxGeometry(0.62, 0.5, 0.06).translate(1.95, 0.72, 0.24), '#ff8a2e', true);
      k.cyl(0.24, 0.28, 0.45, 8, s.frame, 1.3, 0.14, 1.2).box(0.66, 0.18, 0.26, '#51555c', 1.3, 0.59, 1.2).box(0.24, 0.12, 0.24, '#51555c', 1.3, 0.77, 1.2);
      k.cyl(0.36, 0.32, 0.5, 10, s.frame, 2.35, 0.14, 1.1).cyl(0.3, 0.3, 0.04, 10, '#5fa3b3', 2.35, 0.6, 1.1);
      for (const [x, z] of [[-1.9, 1.5], [-1.15, 1.85]]) k.add(new THREE.TorusGeometry(0.42, 0.08, 5, 12).rotateY(0.5).translate(x, 0.6, z), s.frame).beam([x - 0.36, 0.6, z + 0.2], [x + 0.36, 0.6, z - 0.2], 0.06, '#a67d50').beam([x, 0.2, z], [x, 1, z], 0.06, '#a67d50');
      k.crate(0.2, 0.14, 1.9, 0.5, '#b9864c', 0.4);
      break;
    }
    case 'wall': {
      const c = era === 0 ? s.frame : s.wall;
      if (era === 0) for (let i = 0; i < 9; i++) { const x = -1.6 + i * 0.4; k.cyl(0.19, 0.21, 2 + (i % 3) * 0.12, 6, i % 2 ? '#8b6544' : c, x, 0, 0).add(new THREE.ConeGeometry(0.19, 0.4, 6).translate(x, 2.2 + (i % 3) * 0.12, 0), '#a67d50'); }
      else {
        k.batter(3.5, 2.2, 1.15, 0.12, s.base).box(3.5, 0.14, 1.02, s.trim, 0, 2.1).box(3.5, 0.12, 1.1, s.pave, 0, 2.24);
        for (let i = 0; i < 4; i++) k.box(0.5, 0.5, 0.3, c, -1.3 + i * 0.87, 2.36, 0.38);
        for (let r = 0; r < 3; r++) for (let i = 0; i < 4; i++) k.box(0.6, 0.3, 0.05, i % 2 ? s.pave : s.wall, -1.25 + i * 0.82 + (r % 2) * 0.2, 0.3 + r * 0.6, 0.55 - r * 0.03);
      }
      if (era === 0) k.box(3.5, 0.13, 0.12, '#a67d50', 0, 0.6, 0.22).box(3.5, 0.13, 0.12, '#a67d50', 0, 1.5, 0.22);
      break;
    }
    case 'gate': {
      for (const q of [-1, 1]) { k.batter(1, 3.1, 1.4, 0.1, era ? s.base : s.frame, q * 1.35).box(0.95, 0.14, 1.3, s.trim, q * 1.35, 2.3); k.brazier(q * 1.35, 3.1, 0.3, 0.5, s.base); }
      k.box(3.4, 0.4, 0.9, s.frame, 0, 2.55).box(3.5, 0.12, 1, s.trim, 0, 2.95);
      for (const q of [-1, 1]) k.at(q * 0.86, 0, 0, q * 1.1, () => { k.box(0.85, 2.4, 0.12, s.leaf, -q * 0.42, 0.05).box(0.85, 0.12, 0.16, s.trim, -q * 0.42, 0.6).box(0.85, 0.12, 0.16, s.trim, -q * 0.42, 1.7); });
      k.box(0.7, 0.8, 0.05, cloth, 0, 2, 0.48);
      break;
    }
  }
  const out = k.build();
  cache.set(key, out);
  return out;
}
