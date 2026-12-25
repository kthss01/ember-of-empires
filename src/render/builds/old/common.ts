import * as THREE from 'three';
import type { Kit } from '../../kit';
import type { Block, BlockOpt, RoofKind, Site } from './types';

// 문명 파일과 공통 건물 짜임이 함께 쓰는 색과 작은 부품들
export const GOLD = '#e8b54a', BRONZE = '#b8823c', STRAW = '#dcbf74', SOIL = '#6f5138', ROCK = '#85827a', DARK = '#3a302a', PLANK = '#a67d50', CREAM = '#f3e6c6', NIGHT = '#1d1815', IRON = '#5a5f63', WATER = '#5fa3b3';
export const TAU = Math.PI * 2;
export const ring = (n: number, f: (a: number, i: number) => void, from = 0): void => { for (let i = 0; i < n; i++) f(from + (i / n) * TAU, i); };

/** 가운데가 (cx, cz)인 w×d 채의 처마가 바닥 반지름 안에서 나갈 수 있는 한도 */
export function eaveRoom(c: Site, w: number, d: number, cx = 0, cz = 0): number {
  const a = Math.abs(cx) + w / 2, b = Math.abs(cz) + d / 2, fit = c.r - 0.03;
  return Math.max(0, (-(a + b) + Math.sqrt(Math.max(0, (a + b) ** 2 - 2 * (a * a + b * b - fit * fit)))) / 2);
}
/** 마당의 반지름 */
export const padOf = (c: Site): number => (c.pad ?? c.r) - 0.03;
/** 마당 바닥. 윗면의 높이를 돌려준다. */
export function yard(c: Site, r = padOf(c), color = c.s.pave): number {
  const h = [0.08, 0.1, 0.12][c.era];
  c.k.drum(r - 0.07, r, h, 18, color);
  return h;
}
export const still = (y: number, face: number): Block => ({ wall: y, top: y, seat: y, face });
/** (x, z)에 채 하나를 세운다. 처마는 바닥 반지름 안에 들도록 스스로 줄인다. */
export function place(c: Site, x: number, z: number, w: number, d: number, h: number, y: number, o: BlockOpt = {}): Block {
  let b = still(y, d / 2);
  c.k.at(x, 0, z, 0, () => { b = c.civ.block(c, w, d, h, y, { ...o, eave: o.eave ?? eaveRoom(c, w, d, x, z) }); });
  return b;
}
/** (x, z)에 지붕만 얹는다. */
export function cover(c: Site, x: number, z: number, w: number, d: number, y: number, kind: RoofKind = 'small'): Block {
  let b = still(y, d / 2);
  c.k.at(x, 0, z, 0, () => { b = c.civ.roof(c, w, d, y, kind, eaveRoom(c, w, d, x, z)); });
  return b;
}
/** 불을 담은 그릇 */
export function fire(c: Site, x: number, y: number, z: number, s = 1): void {
  c.k.drum(0.1 * s, 0.2 * s, 0.5 * s, 6, c.s.base, x, y, z, false).drum(0.36 * s, 0.16 * s, 0.22 * s, 7, DARK, x, y + 0.5 * s, z).flame(x, y + 0.64 * s, z, 0.8 * s);
}
/** 깃대와 문명 색 깃발. dir이 -1이면 천이 x- 쪽으로 나간다. */
export function banner(c: Site, x: number, y: number, z: number, h: number, dir = 1, w = 0.8): void {
  c.k.drum(0.045, 0.065, h, 5, c.s.frame, x, y, z).box(w, h * 0.22, 0.04, c.cloth, x + dir * (w / 2 + 0.04), y + h * 0.74, z).bead(0.09, GOLD, x, y + h + 0.06, z);
}
/** 기념비의 받침. 윗면의 높이를 돌려준다. 2등급부터 네 귀에 금빛 기둥이 서고, 3등급에는 깃발 한 쌍이 선다. */
export function plinth(c: Site, w: number, steps = 2): number {
  const { k, s, level } = c, y0 = yard(c);
  let y = y0;
  for (let i = 0; i < steps; i++) { k.box(w - i * 0.5, 0.24, w - i * 0.5, i % 2 ? s.pave : s.base, 0, y); y += 0.24; }
  if (level > 1) for (const a of [-1, 1]) for (const b of [-1, 1]) k.drum(0.06, 0.09, 0.8, 5, s.frame, a * 1.32, y0, b * 1.32, false).bead(0.12, GOLD, a * 1.32, y0 + 0.9, b * 1.32);
  if (level > 2) for (const q of [-1, 1]) banner(c, q * 1.6, y0, 0, 3.4, -q, 0.5);
  return y;
}

/** 네 면에 가슴막이를 두른 망대 꼭대기. 바닥 높이 y에 너비 w의 판을 깔고, 가슴막이 안쪽 바닥의 높이를 돌려준다. */
export function deck(c: Site, w: number, y: number): number {
  c.k.box(w, 0.14, w, c.s.frame, 0, y);
  for (let i = 0; i < 4; i++) c.k.at(0, 0, 0, (i * Math.PI) / 2, () => c.k.at(0, 0, w / 2 - 0.15, 0, () => { c.civ.parapet(c, w, 0.3, y + 0.14); }));
  return y + 0.14;
}

/** 옆면과 뒷면에 창을 고르게 낸다. make는 (x, z, 바라보는 방향)에 창 하나를 그린다. */
export function around(w: number, d: number, n: number, inset: number, make: (x: number, z: number, ry: number) => void): void {
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : (i / (n - 1) - 0.5) * 0.62;
    make(w / 2 - inset, t * d, Math.PI / 2); make(-w / 2 + inset, t * d, -Math.PI / 2); make(t * w, -d / 2 + inset, Math.PI);
  }
}
/** 맞배지붕. span은 처마에서 처마까지, len은 용마루 길이. 용마루는 z로 뻗고 turn이면 x로 뻗는다. */
export function gable(k: Kit, span: number, len: number, h: number, color: string, y: number, turn = false, thick = 0.1): void {
  const make = () => k.roof(span, len, h, [[0, 1], [1, 0], [1, -thick / h]], color, 0, 1, y);
  if (turn) k.at(0, 0, 0, Math.PI / 2, make); else make();
}
/** 난간을 두른 평평한 지붕. 난간 꼭대기의 높이를 돌려준다. */
export function flatRoof(k: Kit, w: number, d: number, y: number, wall: string, roof: string, rail = 0.2): number {
  k.box(w, rail, d, wall, 0, y).box(w - 0.26, 0.02, d - 0.26, roof, 0, y + rail - 0.005);
  return y + rail;
}

export function hay(k: Kit, x: number, y: number, z: number, s = 1): void {
  k.at(x, y, z, x * 3, () => { k.box(0.8 * s, 0.48 * s, 0.52 * s, STRAW); for (const q of [-0.2, 0.2]) k.box(0.05 * s, 0.5 * s, 0.54 * s, '#a9813f', q * s, 0, 0); });
}
export function logs(k: Kit, x: number, y: number, z: number, len: number, ry: number): void {
  k.at(x, y, z, ry, () => { for (const [a, b] of [[-0.3, 0.15], [0, 0.15], [0.3, 0.15], [-0.15, 0.41], [0.15, 0.41], [0, 0.67]] as const) k.add(new THREE.CylinderGeometry(0.15, 0.15, len, 6).rotateX(Math.PI / 2).translate(a, b, 0), a > 0 ? '#8b6343' : PLANK); });
}
export function fence(k: Kit, x0: number, z0: number, x1: number, z1: number, color: string, y = 0, h = 0.85): void {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, z1 - z0) / 1.1));
  for (let i = 0; i <= n; i++) k.box(0.11, h, 0.11, color, x0 + ((x1 - x0) * i) / n, y, z0 + ((z1 - z0) * i) / n);
  for (const t of [0.4, 0.8]) k.beam([x0, y + h * t, z0], [x1, y + h * t, z1], 0.07, PLANK);
}
/** 여러 폭으로 이은 차양. 두 색이 번갈아 간다. */
export function awning(k: Kit, w: number, d: number, y: number, a: string, b: string, n = 4): void {
  for (let i = 0; i < n; i++) k.add(new THREE.BoxGeometry(w / n, 0.05, d).rotateX(0.3).translate(((i + 0.5) / n - 0.5) * w, y, 0), i % 2 ? a : b);
}
export function tree(k: Kit, x: number, y: number, z: number, h: number, leaf: string): void {
  k.drum(0.07, 0.11, h * 0.5, 5, '#6d4c30', x, y, z, false).bead(h * 0.32, leaf, x, y + h * 0.66, z, 1.1).bead(h * 0.2, leaf, x + h * 0.14, y + h * 0.9, z + 0.05);
}
/** 훈련용 허수아비 */
export function dummy(k: Kit, x: number, y: number, z: number, frame: string, cloth: string): void {
  k.drum(0.06, 0.08, 1.35, 5, frame, x, y, z, false).box(0.86, 0.1, 0.1, frame, x, y + 0.9, z).drum(0.2, 0.16, 0.55, 6, STRAW, x, y + 0.55, z).bead(0.17, STRAW, x, y + 1.36, z).box(0.42, 0.12, 0.34, cloth, x, y + 0.8, z);
}
/** 바퀴 하나. 축은 x */
export function wheel(k: Kit, x: number, y: number, z: number, r: number, color: string): void {
  k.add(new THREE.CylinderGeometry(r, r, 0.09, 8).rotateZ(Math.PI / 2).translate(x, y, z), color);
}
