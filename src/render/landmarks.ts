import * as THREE from 'three';
import type { BuildingType, Era, FactionId } from '../sim/types';
import type { Kit } from './kit';

// 살림, 공성, 문화, 과학 건물. 벽과 지붕은 architecture.ts의 진영 양식을 받아 쓴다. 앞은 z+
export interface Style { wall: string; frame: string; base: string; pave: string; roof: string; roof2: string; trim: string; accent: string; leaf: string }
export interface Draw {
  body(w: number, d: number, h: number, y: number, windows: number): void;
  roof(w: number, d: number, h: number, y: number, era: Era, color?: string): void;
  clutter(x: number, z: number): void;
}
const GOLD = '#e8b54a', BRONZE = '#b8823c', STRAW = '#dcbf74', SOIL = '#6f5138', ROCK = '#85827a', DARK = '#3a302a', PLANK = '#a67d50', CREAM = '#f3e6c6';
const TAU = Math.PI * 2, ring = (n: number, f: (a: number, i: number) => void, from = 0) => { for (let i = 0; i < n; i++) f(from + (i / n) * TAU, i); };

function hay(k: Kit, x: number, y: number, z: number, s = 1): void { k.at(x, y, z, x * 3, () => { k.box(0.8 * s, 0.48 * s, 0.52 * s, STRAW); for (const q of [-0.2, 0.2]) k.box(0.05 * s, 0.5 * s, 0.54 * s, '#a9813f', q * s, 0, 0); }); }
function logs(k: Kit, x: number, z: number, len: number, ry: number): void {
  k.at(x, 0, z, ry, () => { for (const [a, y] of [[-0.3, 0.15], [0, 0.15], [0.3, 0.15], [-0.15, 0.41], [0.15, 0.41], [0, 0.67]] as const) k.add(new THREE.CylinderGeometry(0.15, 0.15, len, 7).rotateX(Math.PI / 2).translate(a, y + 0.1, 0), a > 0 ? '#8b6343' : PLANK); });
}
function fence(k: Kit, x0: number, z0: number, x1: number, z1: number, color: string): void {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.1));
  for (let i = 0; i <= n; i++) k.box(0.11, 0.85, 0.11, color, x0 + ((x1 - x0) * i) / n, 0, z0 + ((z1 - z0) * i) / n);
  for (const y of [0.35, 0.68]) k.beam([x0, y, z0], [x1, y, z1], 0.07, PLANK);
}
/** 여섯 폭 차양. 두 색이 번갈아 간다. */
function awning(k: Kit, w: number, d: number, y: number, a: string, b: string): void {
  for (let i = 0; i < 6; i++) { const x = ((i + 0.5) / 6 - 0.5) * w; k.add(new THREE.BoxGeometry(w / 6, 0.05, d).rotateX(0.3).translate(x, y, 0), i % 2 ? a : b); k.box(w / 6, 0.2, 0.04, i % 2 ? a : b, x, y - d * 0.15 - 0.2, d * 0.48); }
}
function tree(k: Kit, x: number, z: number, h: number, leaf: string): void { k.cyl(0.07, 0.11, h * 0.5, 6, '#6d4c30', x, 0, z).ball(h * 0.3, leaf, x, h * 0.66, z, 1.1).ball(h * 0.2, leaf, x + h * 0.14, h * 0.88, z + 0.05); }

export function landmark(k: Kit, type: BuildingType, f: FactionId, s: Style, cloth: string, era: Era, draw: Draw): boolean {
  const round = f === 'irang', front = (d: number, r: number) => (round ? r : d / 2) + 0.02;
  const flat = (r: number, h = 0.16) => k.cyl(r, r + 0.12, h, 18, s.pave);
  switch (type) {
    case 'cookfire': {
      k.cyl(1.25, 1.32, 0.1, 14, s.pave);
      k.cyl(0.62, 0.74, 0.5, 10, s.base, -0.1, 0.1, 0).cyl(0.5, 0.5, 0.05, 10, DARK, -0.1, 0.58, 0);
      k.add(new THREE.BoxGeometry(0.4, 0.28, 0.1).translate(-0.1, 0.28, 0.68), '#ff8a2e', true).box(0.52, 0.08, 0.16, s.trim, -0.1, 0.42, 0.66);
      k.add(new THREE.ConeGeometry(0.24, 0.42, 6).translate(-0.1, 0.8, 0), '#ffa23c', true);
      for (const q of [-1, 1]) k.beam([-0.1 + q * 0.75, 0.1, -0.35], [-0.1 + q * 0.1, 1.95, 0], 0.08, s.frame);
      k.beam([-0.1, 0.1, 0.85], [-0.1, 1.95, 0], 0.08, s.frame).beam([-0.1, 1.9, 0], [-0.1, 1.25, 0], 0.03, DARK);
      k.cyl(0.34, 0.24, 0.32, 10, '#4d4a4a', -0.1, 0.94, 0).cyl(0.37, 0.37, 0.05, 10, BRONZE, -0.1, 1.24, 0).cyl(0.29, 0.29, 0.02, 10, '#c98a4a', -0.1, 1.27, 0);
      k.at(0.88, 0.1, 0.35, -0.5, () => { k.box(0.7, 0.07, 0.42, PLANK, 0, 0.42, 0); for (const a of [-0.28, 0.28]) k.box(0.07, 0.42, 0.34, s.frame, a, 0, 0); k.cyl(0.12, 0.08, 0.09, 8, s.accent, -0.16, 0.49, 0).ball(0.08, '#c8493c', 0.12, 0.56, 0.05).ball(0.07, '#dca24a', 0.24, 0.55, -0.06); });
      k.jar(-0.9, 0.1, 0.55, 1, s.accent, CREAM).jar(-0.98, 0.1, 0.1, 0.8, s.roof, CREAM);
      return true;
    }
    case 'farm': {
      const bud = (r: number, c: string, x: number, y: number, z: number, sy = 1) => k.add(new THREE.IcosahedronGeometry(r, 0).scale(1, sy, 1).translate(x, y, z), c); // 수가 많아 각진 공으로 만든다
      k.cyl(2.72, 2.84, 0.1, 12, '#84694a');
      for (let i = 0; i < 7; i++) { // 이랑마다 다른 작물
        const x = (i - 3) * 0.68, len = 2 * Math.sqrt(Math.max(0, 5.3 - x * x)), n = Math.max(3, Math.round(len / 0.46));
        k.box(0.44, 0.13, len, SOIL, x, 0.08, 0);
        for (let j = 0; j < n; j++) {
          const z = ((j + 0.5) / n - 0.5) * (len - 0.2), t = ((i * 5 + j * 3) % 7) / 7;
          if (Math.hypot(x - 0.68, z - 0.3) < 0.5) continue;
          if (i % 3 === 0) { k.add(new THREE.ConeGeometry(0.13, 0.62 + t * 0.16, 4).rotateY(j).translate(x, 0.5 + t * 0.08, z), '#d9b652'); bud(0.1, '#e9cd74', x, 0.86 + t * 0.14, z, 1.6); }
          else if (i % 3 === 1) bud(0.21 + t * 0.05, t > 0.5 ? '#7fae52' : '#6a9b48', x, 0.3, z, 0.8);
          else { k.add(new THREE.ConeGeometry(0.15, 0.42 + t * 0.12, 5).rotateY(j).translate(x, 0.4, z), '#5f8f4b'); bud(0.07, t > 0.4 ? '#d2583f' : '#e8a93f', x + 0.08, 0.42, z + 0.07); }
        }
      }
      k.cyl(0.05, 0.07, 1.7, 6, s.frame, 0.68, 0.1, 0.3).box(1.15, 0.09, 0.09, s.frame, 0.68, 1.22, 0.3).cyl(0.13, 0.27, 0.62, 8, cloth, 0.68, 0.76, 0.3).ball(0.19, STRAW, 0.68, 1.62, 0.3); // 허수아비
      k.cyl(0.4, 0.4, 0.04, 10, STRAW, 0.68, 1.7, 0.3).add(new THREE.ConeGeometry(0.24, 0.3, 8).translate(0.68, 1.88, 0.3), STRAW);
      ring(9, (a, i) => { if (i !== 1) { const b = a + TAU / 9; fence(k, Math.sin(a) * 2.68, Math.cos(a) * 2.68, Math.sin(b) * 2.68, Math.cos(b) * 2.68, s.frame); } });
      return true;
    }
    case 'mine': {
      k.cyl(2.35, 2.48, 0.12, 14, '#8d7c66');
      for (const [x, y, z, r, q] of [[0, 0.7, -0.95, 1.4, 0.95], [-1.15, 0.5, -0.65, 0.95, 0.95], [1.2, 0.45, -0.75, 0.95, 1], [-0.4, 1.55, -1.15, 0.85, 0.8], [0.65, 1.3, -1.2, 0.8, 0.85], [-1.6, 0.25, 0.25, 0.5, 0.8], [1.65, 0.25, 0.2, 0.5, 0.8]] as const) k.ball(r, x > 0.5 ? '#77746d' : ROCK, x, y, z, q);
      for (const [x, y, z, c] of [[-0.95, 1.05, 0.1, '#d08a4c'], [1.1, 1.05, 0.02, '#8fb7d0'], [0.35, 1.95, -0.7, '#d08a4c'], [1.75, 0.55, -0.15, '#d08a4c']] as const) k.add(new THREE.OctahedronGeometry(0.15).translate(x, y, z), c);
      k.box(1.1, 1.4, 0.5, '#1d1815', 0, 0.12, 0.18);
      for (const q of [-1, 1]) k.beam([q * 0.72, 0.1, 0.5], [q * 0.6, 1.65, 0.5], 0.2, s.frame).beam([q * 0.7, 0.1, 0.95], [q * 0.6, 1.65, 0.95], 0.16, s.frame);
      k.box(1.7, 0.2, 0.22, s.frame, 0, 1.6, 0.5).box(1.6, 0.16, 0.18, s.frame, 0, 1.62, 0.95).box(1.8, 0.08, 0.75, s.roof, 0, 1.8, 0.72).box(0.42, 0.42, 0.05, cloth, 0, 1.4, 1.06);
      for (const q of [-1, 1]) k.box(0.06, 0.07, 2, '#5a5f63', q * 0.28, 0.17, 1.25);
      for (let i = 0; i < 5; i++) k.box(0.86, 0.06, 0.14, s.frame, 0, 0.11, 0.55 + i * 0.4);
      k.at(0, 0.2, 1.55, 0, () => { k.batter(0.72, 0.42, 0.85, -0.07, PLANK, 0, 0.16, 0); for (const x of [-0.36, 0.36]) for (const z of [-0.25, 0.25]) k.add(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 8).rotateZ(Math.PI / 2).translate(x, 0.12, z), DARK); for (const [x, z, c] of [[-0.15, 0.2, '#c77b3c'], [0.17, 0.05, '#8d8a84'], [-0.05, -0.2, '#c77b3c']] as const) k.ball(0.2, c, x, 0.6, z); });
      k.cyl(0.05, 0.06, 1.5, 5, s.frame, 1.35, 0.1, 1.25).add(new THREE.BoxGeometry(0.2, 0.26, 0.2).translate(1.35, 1.62, 1.25), '#ffd27a', true).box(0.28, 0.05, 0.28, s.frame, 1.35, 1.75, 1.25);
      k.beam([-1.35, 0.12, 1.35], [-1.15, 1.15, 1.1], 0.06, PLANK).beam([-1.5, 1.0, 1.05], [-0.8, 1.12, 1.2], 0.07, '#5a5f63');
      return true;
    }
    case 'stable': {
      flat(3, 0.12);
      k.at(0, 0.12, -1.25, 0, () => {
        k.box(4.7, 1.9, 0.16, s.wall, 0, 0, -0.85); for (const x of [-2.35, -0.8, 0.8, 2.35]) { k.box(0.14, 1.9, 0.14, s.frame, x, 0, 0.85); k.box(0.1, 1.15, 1.7, s.wall, x, 0, 0); k.box(0.14, 0.1, 1.74, s.frame, x, 1.15, 0); }
        k.box(4.9, 0.16, 0.16, s.frame, 0, 1.86, 0.85);
        for (const x of [-1.58, 0, 1.58]) { k.box(1.35, 0.1, 0.09, PLANK, x, 0.55, 0.85).box(1.35, 0.1, 0.09, PLANK, x, 0.95, 0.85).box(1.2, 0.08, 1.4, STRAW, x, 0, 0); }
        if (round) { k.roof(5.4, 2.7, 1.1, [[0, 1], [0.5, 0.62], [1, 0], [1, -0.08]], s.roof, 0, 5, 1.98); k.beam([0, 3.1, -1.4], [0, 3.1, 1.4], 0.16, s.trim); }
        else draw.roof(4.7, 1.9, 1.1, 1.98, era);
      });
      k.at(1.75, 0.12, 0.95, 0.25, () => { k.batter(1.3, 0.42, 0.55, -0.05, s.frame).box(1.2, 0.03, 0.44, '#5fa3b3', 0, 0.38, 0); });
      hay(k, -2.1, 0.12, 0.45); hay(k, -1.55, 0.12, 0.75, 0.9); hay(k, -1.9, 0.58, 0.55, 0.85);
      k.at(0, 0.12, 0, 0, () => { fence(k, -2.35, 1.35, -1.6, 2.35, s.frame); fence(k, -1.6, 2.35, -0.55, 2.7, s.frame); fence(k, 0.75, 2.7, 1.8, 2.25, s.frame); });
      k.add(new THREE.TorusGeometry(0.2, 0.05, 5, 10, 4.6).rotateZ(-0.75).translate(0, 2.1, -0.28), BRONZE).banner(2.55, 0.12, 0.35, 3, cloth, s.frame);
      return true;
    }
    case 'siegeyard': {
      k.cyl(3.2, 3.3, 0.12, 18, '#a48c6a');
      k.at(-1.35, 0.12, -1.55, 0, () => { draw.body(round ? 2 : 2.4, round ? 2 : 1.6, 1.6, 0, 1); k.door(0, 0, front(1.6, 0.99), 0.95, 1.2, s.trim, s.leaf); draw.roof(round ? 2 : 2.4, round ? 2 : 1.6, 0.95, 1.6, era); });
      // 기중기
      k.beam([1.7, 0.1, -1.9], [1.7, 4.1, -1.3], 0.24, s.frame).beam([0.95, 0.1, -0.7], [1.7, 3.9, -1.3], 0.18, s.frame).beam([2.45, 0.1, -0.7], [1.7, 3.9, -1.3], 0.18, s.frame);
      k.beam([1.9, 3.1, -1.9], [0.55, 4.25, 0.65], 0.2, PLANK).beam([0.6, 4.2, 0.55], [0.6, 2.2, 0.55], 0.04, '#c9b07a').add(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 10).rotateZ(Math.PI / 2).translate(0.6, 4.15, 0.58), BRONZE);
      k.add(new THREE.CylinderGeometry(0.17, 0.19, 2, 8).rotateX(Math.PI / 2).translate(0.6, 2.05, 0.55), PLANK).add(new THREE.CylinderGeometry(0.1, 0.24, 0.34, 8).rotateX(Math.PI / 2).translate(0.6, 2.05, 1.7), BRONZE);
      // 짓다 만 차대
      k.at(0.6, 0.12, 0.85, 0, () => { for (const q of [-1, 1]) { k.box(0.16, 0.16, 2.6, s.frame, q * 0.7, 0.5, 0); for (const z of [-0.85, 0.85]) k.add(new THREE.TorusGeometry(0.4, 0.07, 5, 12).rotateY(Math.PI / 2).translate(q * 0.88, 0.45, z), DARK).beam([q * 0.88, 0.08, z], [q * 0.88, 0.82, z], 0.07, PLANK).beam([q * 0.88, 0.45, z - 0.37], [q * 0.88, 0.45, z + 0.37], 0.07, PLANK); k.beam([q * 0.7, 0.6, -0.9], [q * 0.66, 1.6, -0.9], 0.12, PLANK); } for (const z of [-1.15, 0, 1.15]) k.box(1.4, 0.13, 0.14, s.frame, 0, 0.52, z); });
      logs(k, -2.1, 0.85, 2, 0.25); logs(k, -1.05, 1.75, 1.6, 1.2);
      k.at(2.35, 0.12, 0.95, 0.5, () => { for (const [x, y, z] of [[0, 0.22, 0], [0.42, 0.2, 0.1], [0.18, 0.2, 0.4], [0.2, 0.52, 0.16]] as const) k.ball(0.25, ROCK, x, y, z); });
      k.banner(-2.8, 0.12, -0.5, 3.4, cloth, s.frame);
      return true;
    }
    case 'slingtower': {
      flat(1.95, 0.2);
      const H = 3.3;
      if (round) k.cyl(1.25, 1.55, H, 12, s.wall, 0, 0.2).cyl(1.6, 1.66, 0.4, 12, s.base, 0, 0.2).cyl(1.36, 1.38, 0.16, 12, s.trim, 0, 2.2);
      else { k.batter(2.8, H, 2.8, 0.3, f === 'seori' ? s.wall : s.base, 0, 0.2).box(2.5, 0.14, 2.5, s.trim, 0, 2.1); for (const x of [-1, 1]) for (const z of [-1, 1]) k.batter(0.6, H + 0.1, 0.6, 0.1, s.pave, x * 1.2, 0.2, z * 1.2); }
      k.door(0, 0.2, round ? 1.5 : 1.32, 0.7, 1.2, s.trim, s.leaf); for (const a of [Math.PI / 2, -Math.PI / 2, Math.PI]) k.window(Math.sin(a) * (round ? 1.32 : 1.17), 2.4, Math.cos(a) * (round ? 1.32 : 1.17), 0.3, 0.5, s.trim, a);
      k.box(3.1, 0.24, 3.1, s.frame, 0, H + 0.2); for (const q of [-1, 1]) for (let i = 0; i < 4; i++) { const t = -1.2 + i * 0.8; k.box(0.45, 0.45, 0.24, s.pave, t, H + 0.44, q * 1.42).box(0.24, 0.45, 0.45, s.pave, q * 1.42, H + 0.44, t); }
      k.at(0, H + 0.44, 0, 0.5, () => { // 위에 얹은 투석기
        for (const q of [-1, 1]) k.beam([q * 0.5, 0, -0.75], [q * 0.42, 1.25, 0.1], 0.14, s.frame).beam([q * 0.5, 0, 0.8], [q * 0.42, 1.25, 0.1], 0.14, s.frame);
        k.beam([-0.6, 1.22, 0.1], [0.6, 1.22, 0.1], 0.15, BRONZE).beam([0, 0.5, 1.1], [0, 2.1, -1.1], 0.14, PLANK).box(0.55, 0.5, 0.5, ROCK, 0, 0.3, 1.1).cyl(0.26, 0.16, 0.16, 8, DARK, 0, 2.08, -1.12).ball(0.2, ROCK, 0, 2.3, -1.12);
      });
      for (const [x, z] of [[0.95, 0.9], [0.6, 1.05], [1.02, 0.55]]) k.ball(0.18, ROCK, x, H + 0.6, z);
      k.box(0.8, 1.2, 0.05, cloth, 0, H - 1.1, round ? 1.43 : 1.28).box(0.8, 0.1, 0.06, s.trim, 0, H - 0.6, round ? 1.44 : 1.29);
      return true;
    }
    case 'trap': {
      k.cyl(0.98, 1.04, 0.05, 12, SOIL).cyl(0.8, 0.8, 0.03, 12, '#3f3026', 0, 0.05);
      ring(7, (a, i) => { const r = 0.55; k.beam([Math.sin(a) * r, 0.04, Math.cos(a) * r], [Math.sin(a) * (r + 0.16), 0.5 + (i % 3) * 0.06, Math.cos(a) * (r + 0.16)], 0.075, PLANK); k.add(new THREE.ConeGeometry(0.055, 0.2, 5).translate(Math.sin(a) * (r + 0.19), 0.64 + (i % 3) * 0.06, Math.cos(a) * (r + 0.19)), '#d8c7a0'); });
      ring(4, a => k.beam([Math.sin(a) * 0.2, 0.04, Math.cos(a) * 0.2], [Math.sin(a) * 0.24, 0.6, Math.cos(a) * 0.24], 0.08, s.frame), 0.4);
      ring(6, a => k.ball(0.13, ROCK, Math.sin(a) * 0.93, 0.06, Math.cos(a) * 0.93, 0.7), 0.2);
      return true;
    }
    case 'market': {
      k.cyl(2.85, 2.97, 0.14, 18, s.pave).cyl(1.05, 1.05, 0.03, 14, s.base, 0, 0.14);
      const wares: ((x: number) => void)[] = [
        x => k.ball(0.1, '#d0503c', x, 1.03, 0.2).ball(0.1, '#e0a53c', x + 0.17, 1.03, 0.1).ball(0.1, '#7fae52', x + 0.05, 1.03, -0.05),
        x => k.jar(x + 0.05, 0.94, 0.1, 0.62, s.accent, CREAM),
        x => { for (let i = 0; i < 3; i++) k.box(0.34, 0.08, 0.32, [cloth, CREAM, s.accent][i], x + 0.08, 0.94 + i * 0.08, 0.08); },
        x => k.box(0.12, 0.06, 0.4, '#b9c2c6', x, 0.95, 0.1).box(0.12, 0.06, 0.4, BRONZE, x + 0.2, 0.95, 0.1),
      ];
      [-2.2, -1.05, 1.05, 2.2].forEach((a, i) => k.at(Math.sin(a) * 1.95, 0.14, Math.cos(a) * 1.95 - 0.25, a + Math.PI, () => {
        for (const x of [-0.78, 0.78]) k.box(0.09, 2.15, 0.09, s.frame, x, 0, -0.5).box(0.09, 1.72, 0.09, s.frame, x, 0, 0.55);
        awning(k, 1.85, 1.4, 2.05, i % 2 ? s.accent : cloth, CREAM);
        k.box(1.6, 0.8, 0.55, PLANK, 0, 0.1, 0.1).box(1.72, 0.08, 0.68, s.frame, 0, 0.87, 0.1);
        for (let n = 0; n < 4; n++) wares[(i + (n > 1 ? 1 : 0)) % 4](-0.66 + n * 0.38);
      }));
      k.cyl(0.09, 0.13, 3.9, 8, s.frame, 0, 0.14, 0).ball(0.2, GOLD, 0, 4.15, 0); k.box(0.95, 0.7, 0.05, cloth, 0.52, 3.1, 0).box(0.95, 0.1, 0.06, s.trim, 0.52, 3.3, 0);
      ring(6, (a, i) => { const e = [Math.sin(a) * 2.55, 2.4, Math.cos(a) * 2.4] as const; k.beam([0, 3.0, 0], [...e], 0.025, CREAM); for (let n = 1; n < 6; n++) { const t = n / 6.5; k.add(new THREE.ConeGeometry(0.1, 0.24, 3).rotateX(Math.PI).translate(e[0] * t, 3 + (e[1] - 3) * t - 0.13, e[2] * t), [cloth, s.accent, s.trim][(n + i) % 3]); } }, 0.5);
      k.crate(0.35, 0.14, 2.35, 0.5, '#b9864c', 0.3).jar(-0.35, 0.14, 2.35, 1.5, s.accent, CREAM);
      return true;
    }
    case 'academy': {
      flat(2.95, 0.14); k.box(4.6, 0.3, 3.7, s.base, 0, 0.14, -0.55).stairs(1.9, 0.44, 0.9, 3, s.pave, 0, 1.25);
      k.at(0, 0.44, -0.95, 0, () => {
        draw.body(round ? 3.1 : 3.7, round ? 3.1 : 2.3, 1.95, 0, 2); k.door(0, 0, front(2.3, 1.53), 0.95, 1.45, s.trim, s.leaf); draw.roof(round ? 3.1 : 3.7, round ? 3.1 : 2.3, 1.25, 1.95, era);
      });
      for (const x of [-1.85, -1.05, 1.05, 1.85]) k.column(x, 1.05, 0.44, 1.7, 0.14, era > 1 ? s.pave : s.frame, s.trim);
      k.box(4.2, 0.18, 0.42, s.frame, 0, 2.14, 1.05).box(4.35, 0.1, 0.52, s.trim, 0, 2.32, 1.05);
      k.at(0, 2.42, 1.05, 0, () => { for (const q of [-1, 1]) k.add(new THREE.BoxGeometry(0.62, 0.05, 0.5).rotateX(0.9).rotateY(0).rotateZ(q * 0.16).translate(q * 0.31, 0.32, 0.05), CREAM); k.box(0.07, 0.42, 0.12, cloth, 0, 0.12, 0.08); for (const q of [-1, 1]) for (let i = 0; i < 3; i++) k.add(new THREE.BoxGeometry(0.4, 0.03, 0.03).rotateZ(q * 0.16).translate(q * 0.31, 0.24 + i * 0.1, 0.24 - i * 0.08), '#7a5a3c'); }); // 펼친 책
      k.at(2.25, 0.14, 1.35, 0, () => { k.cyl(0.16, 0.26, 0.6, 8, s.base).add(new THREE.TorusGeometry(0.34, 0.035, 5, 16).translate(0, 0.98, 0), BRONZE).add(new THREE.TorusGeometry(0.34, 0.035, 5, 16).rotateX(1.2).translate(0, 0.98, 0), GOLD).ball(0.15, s.roof, 0, 0.98, 0); });
      tree(k, -2.3, 1.3, 1.6, '#7ba356'); k.box(0.9, 0.09, 0.32, PLANK, -1.45, 0.48, 2).box(0.09, 0.36, 0.28, s.base, -1.8, 0.14, 2).box(0.09, 0.36, 0.28, s.base, -1.1, 0.14, 2);
      return true;
    }
    case 'monument': {
      for (let i = 0; i < 3; i++) k.batter(3.5 - i * 0.75, 0.3, 3.5 - i * 0.75, 0.05, i % 2 ? s.pave : s.base, 0, i * 0.3);
      k.batter(1.15, 3.4, 1.15, 0.22, s.wall, 0, 0.9).box(1.25, 0.16, 1.25, s.trim, 0, 0.9).box(0.98, 0.14, 0.98, s.trim, 0, 3.0);
      ring(4, a => k.at(0, 0, 0, a, () => { k.box(0.6, 0.6, 0.05, s.roof, 0, 1.35, 0.53).add(new THREE.OctahedronGeometry(0.2).scale(1, 1.3, 0.35).translate(0, 1.65, 0.57), GOLD); k.box(0.44, 0.44, 0.05, cloth, 0, 2.3, 0.46); for (let i = 0; i < 3; i++) k.box(0.3, 0.05, 0.03, CREAM, 0, 2.4 + i * 0.11, 0.49); }));
      k.batter(0.95, 0.25, 0.95, -0.08, s.trim, 0, 4.3).cyl(0.42, 0.24, 0.3, 9, BRONZE, 0, 4.55); k.add(new THREE.ConeGeometry(0.28, 0.85, 7).translate(0, 5.2, 0), '#ff9a2e', true).add(new THREE.ConeGeometry(0.16, 0.55, 6).translate(0.05, 5.1, 0.08), '#ffe08a', true);
      for (const x of [-1, 1]) for (const z of [-1, 1]) { k.cyl(0.07, 0.1, 0.75, 6, s.frame, x * 1.45, 0.3, z * 1.45).ball(0.13, GOLD, x * 1.45, 1.12, z * 1.45); }
      return true;
    }
    case 'stage': {
      flat(3.4, 0.12);
      k.box(4.7, 0.6, 2.4, s.frame, 0, 0.12, -1.2); for (let i = 0; i < 9; i++) k.box(0.48, 0.07, 2.5, i % 2 ? PLANK : '#b88d5c', -2.05 + i * 0.512, 0.7, -1.2);
      for (let i = 0; i < 6; i++) k.box(0.52, 0.42, 0.04, i % 2 ? cloth : CREAM, -1.95 + i * 0.78, 0.2, 0.03);
      k.stairs(1, 0.66, 0.6, 3, PLANK, 0, 0); // 무대 앞 계단
      for (const x of [-2.2, 2.2]) { k.box(0.22, 2.7, 0.22, s.frame, x, 0.77, -2.15).box(0.2, 2.45, 0.2, s.frame, x, 0.77, -0.35); }
      k.box(4.3, 2.2, 0.08, s.leaf, 0, 0.85, -2.2); for (let i = 0; i < 11; i++) { const e = Math.abs(i - 5); if (e > 1) k.cyl(0.17, 0.2, 2.2, 6, i % 2 ? cloth : s.accent, -2 + i * 0.4, 0.8, -2.05 + (e > 3 ? 0.15 : 0)); }
      k.add(new THREE.CylinderGeometry(0.62, 0.62, 0.06, 18).rotateX(Math.PI / 2).translate(0, 2.05, -2.1), GOLD).add(new THREE.CylinderGeometry(0.44, 0.44, 0.08, 18).rotateX(Math.PI / 2).translate(0, 2.05, -2.09), s.accent);
      if (round) k.roof(5.3, 2.9, 1.05, [[0, 1], [0.5, 0.6], [1, 0], [1, -0.08]], s.roof, 0.15, 6, 3.3); else k.at(0, 0, -1.25, 0, () => draw.roof(4.5, 2, 1.05, 3.3, era));
      if (round) k.beam([0, 4.35, -1.4], [0, 4.35, 1.4], 0.14, s.trim);
      for (let i = 0; i < 5; i++) { const x = -1.8 + i * 0.9; k.beam([x, 3.2, -0.2], [x, 2.85, -0.2], 0.025, DARK).add(new THREE.SphereGeometry(0.15, 8, 6).translate(x, 2.72, -0.2), i % 2 ? '#ffb45a' : '#ffd98a', true); }
      k.at(-1.45, 0.77, -1.1, 0, () => k.cyl(0.36, 0.3, 0.5, 12, s.accent, 0, 0.1).cyl(0.37, 0.37, 0.05, 12, CREAM, 0, 0.6).cyl(0.38, 0.38, 0.05, 12, GOLD, 0, 0.42)); k.at(1.5, 0.77, -1.2, 0.3, () => k.cyl(0.24, 0.2, 0.38, 10, s.roof).cyl(0.25, 0.25, 0.04, 10, CREAM, 0, 0.38));
      for (const [r, n] of [[1.75, 3], [2.7, 5]] as const) for (let i = 0; i < n; i++) { const a = (i / (n - 1) - 0.5) * 1.7; if (n % 2 && i === (n - 1) / 2) continue; k.at(Math.sin(a) * r, 0.12, Math.cos(a) * r, a, () => { k.box(0.95, 0.09, 0.32, PLANK, 0, 0.3, 0); for (const q of [-0.36, 0.36]) k.box(0.1, 0.3, 0.26, s.frame, q, 0, 0); }); }
      return true;
    }
    case 'wonder': {
      k.cyl(4.2, 4.42, 0.5, 24, s.base).cyl(3.75, 3.85, 0.45, 24, s.pave, 0, 0.5);
      ring(4, a => k.at(0, 0, 0, a, () => { k.stairs(1.7, 0.95, 1.1, 5, s.pave, 0, 3.25); for (const q of [-1, 1]) k.box(0.26, 1.15, 1.15, s.base, q * 1, 0, 3.8).ball(0.18, GOLD, q * 1, 1.3, 4.15); }));
      ring(4, a => k.at(Math.sin(a) * 3.15, 0.95, Math.cos(a) * 3.15, a, () => k.brazier(0, 0, 0, 1.05, s.base)), Math.PI / 4);
      // 세 층의 몸통. 위로 갈수록 좁아지며 진영의 지붕을 두른다.
      const tiers = [[3.5, 2.3], [2.6, 1.9], [1.8, 1.5]] as const;
      let y = 0.95;
      tiers.forEach(([w, h], i) => {
        const r = w / 2;
        if (round) k.cyl(r * 0.95, r * 1.02, h, 16, s.wall, 0, y).cyl(r * 1.05, r * 1.07, 0.2, 16, s.trim, 0, y); else k.batter(w, h, w, 0.12, s.wall, 0, y).box(w + 0.12, 0.2, w + 0.12, s.trim, 0, y);
        ring(4, a => k.at(0, y, 0, a, () => {
          const z = r + (round ? 0.02 : -0.03);
          if (i === 0) k.door(0, 0.2, z, 0.95, 1.45, GOLD, s.leaf); else { k.window(0, h * 0.34, z, 0.5, h * 0.4, GOLD); }
          for (const q of [-1, 1]) if (!round) k.box(0.2, h, 0.2, s.frame, q * (r - 0.1), 0, r - 0.1); else if (i === 0) k.column(q * 0.95, r * 0.92, 0.1, h - 0.15, 0.12, s.pave, s.trim);
          if (i < 2) k.box(0.42, h * 0.55, 0.04, cloth, r * 0.58, h * 0.34, round ? r * 0.84 : z + 0.03).box(0.42, h * 0.55, 0.04, cloth, -r * 0.58, h * 0.34, round ? r * 0.84 : z + 0.03);
        }));
        y += h;
        const e = 0.55 - i * 0.08; // 층 사이의 처마
        if (round) k.cyl(r * 0.8, r + e, 0.42, 18, i % 2 ? s.roof2 : s.roof, 0, y).cyl(r + e + 0.02, r + e + 0.02, 0.07, 18, s.trim, 0, y - 0.04);
        else { k.batter(w + e * 2, 0.42, w + e * 2, e * 0.95, i % 2 ? s.roof2 : s.roof, 0, y).box(w + e * 2 + 0.06, 0.08, w + e * 2 + 0.06, s.trim, 0, y - 0.05); for (const a of [-1, 1]) for (const b of [-1, 1]) k.beam([a * (r + e * 0.85), y + 0.05, b * (r + e * 0.85)], [a * (r + e * 1.3), y + 0.5, b * (r + e * 1.3)], 0.12, GOLD); }
        y += 0.42;
      });
      // 천 년 동안 꺼지지 않는 불
      k.cyl(0.55, 0.75, 0.35, 12, s.base, 0, y).cyl(1.2, 0.5, 0.62, 14, BRONZE, 0, y + 0.35).cyl(1.25, 1.25, 0.12, 14, GOLD, 0, y + 0.95);
      ring(8, a => k.beam([Math.sin(a) * 1.18, y + 1, Math.cos(a) * 1.18], [Math.sin(a) * 1.5, y + 1.55, Math.cos(a) * 1.5], 0.11, GOLD));
      for (const [r, h, x, z, c] of [[0.85, 2.7, 0, 0, '#ff7d24'], [0.55, 2.1, 0.32, 0.2, '#ff9f38'], [0.5, 1.9, -0.32, -0.12, '#ffa742'], [0.36, 1.5, 0.05, 0.42, '#ffe08a'], [0.34, 1.4, -0.08, -0.42, '#ffe08a']] as const) k.add(new THREE.ConeGeometry(r, h, 8).translate(x, y + 1 + h / 2, z), c, true);
      return true;
    }
    case 'observatory': {
      k.cyl(3.65, 3.85, 0.4, 22, s.base).cyl(3.3, 3.35, 0.3, 22, s.pave, 0, 0.4).stairs(1.7, 0.7, 1.05, 4, s.pave, 0, 2.95);
      ring(12, (a, i) => { if (i) k.box(0.16, 0.5, 0.16, i % 3 ? s.pave : GOLD, Math.sin(a) * 3.08, 0.7, Math.cos(a) * 3.08, a); }); // 둘레의 열두 눈금돌
      const y = 0.7;
      if (round || f === 'seori') k.cyl(2.05, 2.25, 3, 16, s.wall, 0, y); else k.cyl(2.05, 2.25, 3, 8, s.wall, 0, y);
      k.cyl(2.34, 2.4, 0.35, 16, s.base, 0, y).cyl(2.2, 2.22, 0.14, 16, s.trim, 0, y + 1.75);
      k.door(0, y, 2.26, 1, 1.5, s.trim, s.leaf); ring(5, a => k.window(Math.sin(a) * 2.13, y + 0.75, Math.cos(a) * 2.13, 0.42, 0.75, s.frame, a), TAU / 6 * 1); ring(8, a => k.window(Math.sin(a) * 2.06, y + 2.15, Math.cos(a) * 2.06, 0.26, 0.4, s.frame, a), 0.39);
      k.cyl(2.5, 2.2, 0.3, 16, s.frame, 0, y + 3).cyl(2.55, 2.55, 0.1, 16, s.trim, 0, y + 3.3);
      // 하늘이 열리는 둥근 지붕
      const top = y + 3.4, gap = 0.62;
      k.add(new THREE.SphereGeometry(2.1, 18, 8, Math.PI / 2 + gap / 2, TAU - gap, 0, Math.PI / 2).scale(1, 1.05, 1).translate(0, top, 0), s.roof);
      k.add(new THREE.SphereGeometry(1.96, 14, 6, 0, TAU, 0, Math.PI / 2).scale(1, 1.02, 1).translate(0, top, 0), '#2a2c3a');
      ring(6, a => k.add(new THREE.TorusGeometry(2.12, 0.05, 4, 14, Math.PI / 2 - 0.12).rotateY(a).translate(0, top, 0), GOLD));
      k.cyl(0.22, 0.34, 0.2, 10, GOLD, 0, top + 2.15).ball(0.2, GOLD, 0, top + 2.5, 0, 1.3);
      k.beam([0, top + 0.55, 0.9], [0, top + 2.15, 2.9], 0.46, BRONZE).beam([0, top + 1.95, 2.65], [0, top + 2.4, 3.2], 0.58, GOLD).add(new THREE.BoxGeometry(0.4, 0.4, 0.05).rotateX(-0.68).translate(0, top + 2.42, 3.24), '#bfe6ff', true); // 별을 보는 통
      for (const [x, z, r] of [[-2.55, 1.55, 0.55], [2.55, 1.55, 0.45]] as const) k.at(x, 0.7, z, 0, () => { k.cyl(0.15, 0.3, 0.7, 8, s.base).add(new THREE.TorusGeometry(r, 0.045, 5, 18).translate(0, 0.75 + r, 0), GOLD).add(new THREE.TorusGeometry(r * 0.96, 0.045, 5, 18).rotateX(1.1).translate(0, 0.75 + r, 0), BRONZE).add(new THREE.TorusGeometry(r * 0.92, 0.045, 5, 18).rotateY(1.2).translate(0, 0.75 + r, 0), BRONZE).add(new THREE.IcosahedronGeometry(r * 0.3, 1).translate(0, 0.75 + r, 0), '#ffe6a0', true); });
      k.banner(-3.1, 0.7, -0.4, 3.3, cloth, s.frame);
      return true;
    }
  }
  return false;
}
