import * as THREE from 'three';
import { RIDES } from '../sim/rides';
import type { Vehicle } from '../sim/types';
import { Kit, type P3 } from './kit';

// 쇠로 된 탈것: 끄는 대포, 증기차, 트럭, 장갑차, 탱크. 앞은 z+. 아직 임시 모습이라 모델 세션이 다시 만들 때까지 쓴다.
// 포탑은 turret, 포신은 barrel이라는 이름의 부품이고 둘 다 제 자리(at)를 가운데로 돈다.

export interface Part { geo: THREE.BufferGeometry; at: P3 }
export interface Model { body: THREE.BufferGeometry; parts: Record<string, Part>; top: number }
const make = (f: (k: Kit) => void) => { const k = new Kit(); f(k); return k.build().solid; };
const WOOD = '#9a6f42', DARK = '#6d4c30', STEEL = '#6f777b', IRON = '#4c5256', BLACK = '#2f3336', BRASS = '#b8903c', RUBBER = '#2b2a29', GLASS = '#8fb0b8', OLIVE = '#6d7354', SHADE = '#565c43', CANVAS = '#a89a72';
/** z축으로 누운 원통 */
const tube = (k: Kit, r0: number, r1: number, l: number, seg: number, color: string, x: number, y: number, z: number) => k.add(new THREE.CylinderGeometry(r0, r1, l, seg).rotateX(Math.PI / 2).translate(x, y, z), color);
const axle = (k: Kit, r: number, l: number, color: string, x: number, y: number, z: number, seg = 10) => k.add(new THREE.CylinderGeometry(r, r, l, seg).rotateZ(Math.PI / 2).translate(x, y, z), color);

const tyre = (r: number, w: number) => make(k => { axle(k, r, w, RUBBER, 0, 0, 0, 16); axle(k, r * 0.58, w + 0.03, STEEL, 0, 0, 0, 12); axle(k, r * 0.2, w + 0.1, IRON, 0, 0, 0, 6); for (let i = 0; i < 6; i++) k.add(new THREE.BoxGeometry(w + 0.05, r * 0.14, r * 0.14).translate(0, r * 0.4, 0).rotateX((i * Math.PI) / 3), IRON); });
const spoked = (r: number, w: number, rim: string) => make(k => {
  k.add(new THREE.TorusGeometry(r - 0.07, 0.08, 6, 20).scale(1, 1, w / 0.16).rotateY(Math.PI / 2), rim); axle(k, 0.14, w + 0.14, IRON, 0, 0, 0, 8);
  for (let i = 0; i < 5; i++) k.add(new THREE.BoxGeometry(w * 0.5, r * 1.86, 0.08).rotateX((i * Math.PI) / 5), WOOD);
});
const four = (geo: THREE.BufferGeometry, x: number, y: number, front: number, rear: number): Record<string, Part> => ({ wheelL: { geo, at: [x, y, front] }, wheelR: { geo, at: [-x, y, front] }, wheelBL: { geo, at: [x, y, rear] }, wheelBR: { geo, at: [-x, y, rear] } });

export function cannon(cloth: string, trim: string): Model {
  const body = make(k => {
    for (const s of [-1, 1]) { k.beam([s * 0.34, 0.86, 0.35], [s * 0.2, 0.2, -2.1], 0.17, OLIVE); k.box(0.12, 0.5, 0.9, OLIVE, s * 0.34, 0.72, 0.05); k.box(0.13, 0.3, 0.42, cloth, s * 0.35, 0.8, 0.05); k.box(0.14, 0.05, 0.42, trim, s * 0.35, 0.93, 0.05); }
    axle(k, 0.09, 1.7, IRON, 0, 0.66, 0.1); k.box(0.56, 0.1, 0.2, IRON, 0, 0.12, -2.08); k.beam([0, 0.2, -2.1], [0, 0.2, -2.45], 0.09, IRON);
    // 몸을 가리는 쇠판
    for (const s of [-1, 1]) k.box(0.56, 0.95, 0.06, STEEL, s * 0.5, 0.55, 0.55); k.box(0.46, 0.4, 0.06, STEEL, 0, 0.45, 0.55);
  });
  const barrel = make(k => { tube(k, 0.13, 0.19, 1.5, 12, BLACK, 0, 0, 0.95); tube(k, 0.2, 0.24, 0.8, 12, BLACK, 0, 0, -0.05); tube(k, 0.17, 0.17, 0.12, 12, IRON, 0, 0, 1.68); tube(k, 0.25, 0.25, 0.09, 12, BRASS, 0, 0, 0.32); k.ball(0.13, BLACK, 0, 0, -0.52); });
  const w = spoked(0.66, 0.16, IRON);
  return { body, top: 2, parts: { wheelL: { geo: w, at: [0.92, 0.66, 0.1] }, wheelR: { geo: w, at: [-0.92, 0.66, 0.1] }, barrel: { geo: barrel, at: [0, 1.1, 0.1] } } };
}

export function steamer(cloth: string, trim: string): Model {
  const body = make(k => {
    k.box(1.2, 0.16, 4.2, IRON, 0, 0.72, -0.1);
    tube(k, 0.52, 0.52, 1.9, 16, BLACK, 0, 1.36, 1.0); tube(k, 0.46, 0.55, 0.12, 16, STEEL, 0, 1.36, 2.0); k.ball(0.09, BRASS, 0, 1.36, 2.08);
    for (const z of [0.2, 0.85, 1.5]) tube(k, 0.55, 0.55, 0.07, 16, BRASS, 0, 1.36, z);
    k.cyl(0.13, 0.17, 1.1, 10, BLACK, 0, 1.8, 1.65).cyl(0.23, 0.15, 0.2, 10, IRON, 0, 2.85, 1.65); k.dome(0.2, BRASS, 0, 1.85, 0.85); k.cyl(0.05, 0.05, 0.24, 6, BRASS, 0.18, 1.86, 0.35);
    // 아궁이와 모는 자리
    k.box(1.1, 0.75, 0.3, IRON, 0, 0.88, -0.05); k.box(0.44, 0.34, 0.05, '#d9742e', 0, 1.0, -0.22); axle(k, 0.03, 0.5, BRASS, 0, 1.75, -0.25);
    // 짐칸
    k.box(1.5, 0.1, 1.7, WOOD, 0, 0.88, -1.45);
    for (const s of [-1, 1]) { k.box(0.07, 0.42, 1.7, WOOD, s * 0.74, 0.96, -1.45); k.box(0.09, 0.07, 1.74, DARK, s * 0.74, 1.36, -1.45); }
    k.box(1.5, 0.42, 0.07, WOOD, 0, 0.96, -2.28); k.box(0.7, 0.3, 0.04, cloth, 0, 1.02, -2.34).box(0.7, 0.05, 0.05, trim, 0, 1.08, -2.35);
    k.beam([0, 0.6, -2.1], [0, 0.5, -2.6], 0.1, IRON);
  });
  const big = spoked(0.72, 0.24, IRON), small = spoked(0.52, 0.2, IRON), load = sacks();
  return { body, top: 3.4, parts: { wheelL: { geo: small, at: [0.82, 0.52, 1.35] }, wheelR: { geo: small, at: [-0.82, 0.52, 1.35] }, wheelBL: { geo: big, at: [0.95, 0.72, -1.2] }, wheelBR: { geo: big, at: [-0.95, 0.72, -1.2] }, load: { geo: load, at: [0, 0.98, -1.9] } } };
}
const sacks = () => make(k => { k.crate(-0.36, 0, 0.1, 0.46, WOOD, 0.1); k.crate(0.3, 0, 0.05, 0.4, DARK, -0.2); for (const [x, z, s] of [[-0.05, -0.2, 0.9], [0.5, -0.22, 0.8]] as const) k.ball(0.26 * s, '#a5805a', x, 0.2 * s, z, 0.85); });

export function truck(cloth: string, trim: string): Model {
  const body = make(k => {
    k.box(1.0, 0.16, 4.4, BLACK, 0, 0.62, -0.1);
    // 엔진 덮개와 앞바퀴 흙받이
    k.batter(1.15, 0.62, 1.05, 0.06, OLIVE, 0, 0.78, 1.5); k.box(0.85, 0.5, 0.06, IRON, 0, 0.82, 2.04); for (let i = 0; i < 6; i++) k.box(0.05, 0.42, 0.03, STEEL, -0.32 + i * 0.128, 0.86, 2.08);
    for (const s of [-1, 1]) { k.box(0.4, 0.07, 1.1, SHADE, s * 0.78, 1.0, 1.45); k.add(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 12).rotateX(Math.PI / 2).translate(s * 0.72, 1.2, 2), '#e9dcae'); k.box(0.34, 0.06, 0.8, SHADE, s * 0.76, 0.55, 0.45); }
    k.box(1.7, 0.14, 0.1, IRON, 0, 0.6, 2.16);
    // 운전석: 위가 트여 있다
    k.box(1.45, 0.1, 0.95, SHADE, 0, 0.78, 0.45); k.box(1.45, 0.75, 0.08, OLIVE, 0, 0.8, 0.95); k.box(1.4, 0.45, 0.04, GLASS, 0, 1.56, 0.95); for (const s of [-1, 1]) { k.box(0.06, 0.5, 0.07, OLIVE, s * 0.7, 1.54, 0.95); k.box(0.07, 0.55, 0.85, OLIVE, s * 0.72, 0.86, 0.45); }
    k.box(1.4, 0.06, 0.07, OLIVE, 0, 2.0, 0.95); k.add(new THREE.TorusGeometry(0.2, 0.025, 5, 14).rotateX(-0.9).translate(0.34, 1.5, 0.78), BLACK);
    k.box(1.4, 0.85, 0.08, OLIVE, 0, 0.8, -0.05);
    // 짐칸
    k.box(1.75, 0.1, 2.15, WOOD, 0, 0.86, -1.2);
    for (const s of [-1, 1]) { k.box(0.07, 0.46, 2.15, OLIVE, s * 0.86, 0.94, -1.2); for (const z of [-0.3, -1.2, -2.1]) k.box(0.1, 0.56, 0.1, SHADE, s * 0.9, 0.88, z); k.box(0.03, 0.26, 0.9, cloth, s * 0.91, 1.04, -0.76); k.box(0.035, 0.05, 0.9, trim, s * 0.912, 1.1, -0.76); }
    k.box(1.75, 0.46, 0.07, OLIVE, 0, 0.94, -2.26); tubeRoll(k); k.beam([0, 0.62, -2.2], [0, 0.55, -2.6], 0.1, IRON);
  });
  return { body, top: 2.8, parts: { ...four(tyre(0.48, 0.3), 0.8, 0.48, 1.4, -1.45), load: { geo: sacks(), at: [0, 0.96, -1.9] } } };
}
/** 걷어 묶은 천막 */
const tubeRoll = (k: Kit) => { axle(k, 0.13, 1.6, CANVAS, 0, 1.76, -0.08); for (const x of [-0.5, 0.5]) axle(k, 0.14, 0.06, DARK, x, 1.76, -0.08); };

export function armoured(cloth: string, trim: string): Model {
  const body = make(k => {
    k.box(1.3, 0.3, 4.0, IRON, 0, 0.5, 0);
    k.frustum(1.9, 3.0, 0.75, 1.45, 2.1, OLIVE, 0, 0.8, -0.4); k.frustum(1.5, 1.7, 0.5, 1.15, 1.0, OLIVE, 0, 0.8, 1.15);
    k.box(1.0, 0.07, 0.05, BLACK, 0, 1.34, 0.86); for (const s of [-1, 1]) { k.box(0.42, 0.07, 1.15, SHADE, s * 0.86, 1.02, 1.3); k.box(0.42, 0.07, 1.15, SHADE, s * 0.86, 1.02, -1.3); k.box(0.05, 0.34, 0.5, cloth, s * 0.86, 1.06, -0.35); k.box(0.055, 0.06, 0.5, trim, s * 0.86, 1.16, -0.35); k.add(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 10).rotateX(Math.PI / 2).translate(s * 0.5, 1.05, 2.02), '#e9dcae'); }
    k.box(1.5, 0.14, 0.12, IRON, 0, 0.62, 2.05); for (const x of [-0.3, 0, 0.3]) k.box(0.2, 0.06, 0.05, BLACK, x, 1.2, -1.75);
  });
  const turret = make(k => { k.cyl(0.55, 0.68, 0.5, 10, OLIVE); k.cyl(0.24, 0.24, 0.07, 10, SHADE, -0.1, 0.5, -0.15); k.box(0.36, 0.3, 0.2, SHADE, 0, 0.1, 0.55); });
  const barrel = make(k => { tube(k, 0.045, 0.045, 1.1, 8, BLACK, 0, 0.25, 1.05); tube(k, 0.075, 0.075, 0.55, 8, IRON, 0, 0.25, 0.9); });
  return { body, top: 2.9, parts: { ...four(tyre(0.5, 0.32), 0.86, 0.5, 1.3, -1.3), turret: { geo: turret, at: [0, 1.55, -0.45] }, barrel: { geo: barrel, at: [0, 1.55, -0.45] } } };
}

export function tank(cloth: string, trim: string): Model {
  const body = make(k => {
    // 몸통: 앞이 비스듬하고 뒤가 낮다
    k.box(1.7, 0.6, 4.3, SHADE, 0, 0.5, -0.05); k.frustum(2.5, 4.4, 0.42, 2.2, 3.3, OLIVE, 0, 1.1, -0.15);
    k.beam([-0.8, 0.95, 2.08], [0.8, 0.95, 2.08], 0.16, STEEL); for (const s of [-1, 1]) { k.box(0.14, 0.2, 0.16, IRON, s * 0.55, 0.7, 2.16); k.add(new THREE.CylinderGeometry(0.1, 0.1, 0.1, 10).rotateX(Math.PI / 2).translate(s * 0.82, 1.3, 1.78), '#e9dcae'); }
    // 궤도 덮개와 문명 빛깔
    for (const s of [-1, 1]) { k.box(0.6, 0.07, 4.7, OLIVE, s * 1.06, 1.12, 0); k.box(0.04, 0.24, 1.5, cloth, s * 1.37, 0.92, -0.4); k.box(0.045, 0.05, 1.5, trim, s * 1.37, 0.98, -0.4); k.crate(s * 1.05, 1.19, -1.7, 0.34, WOOD); }
    // 뒤의 숨구멍과 굴뚝: 얇은 곳임을 알린다
    k.box(1.4, 0.45, 0.06, IRON, 0, 0.66, -2.22); for (let i = 0; i < 5; i++) k.box(1.2, 0.04, 0.05, BLACK, 0, 0.7 + i * 0.08, -2.27); for (const s of [-1, 1]) tube(k, 0.08, 0.08, 0.5, 8, '#7a4a34', s * 0.85, 1.0, -2.3);
    for (const s of [-1, 1]) track(k, s * 1.06);
  });
  const turret = make(k => {
    k.cyl(0.98, 1.05, 0.12, 14, IRON); k.add(new THREE.CylinderGeometry(0.72, 1.02, 0.6, 9).scale(1, 1, 1.12).rotateY(0.35).translate(0, 0.4, -0.05), OLIVE);
    k.box(0.75, 0.42, 0.36, SHADE, 0, 0.18, 0.88); k.cyl(0.28, 0.3, 0.16, 10, SHADE, -0.25, 0.7, -0.2).cyl(0.24, 0.24, 0.05, 10, IRON, -0.25, 0.86, -0.2);
    k.box(1.1, 0.34, 0.42, SHADE, 0, 0.25, -1.1); k.box(0.7, 0.2, 0.03, cloth, 0, 0.32, -1.33).box(0.7, 0.05, 0.035, trim, 0, 0.36, -1.335);
    k.cyl(0.015, 0.02, 1.1, 5, BLACK, 0.45, 0.7, -0.6);
  });
  const barrel = make(k => { tube(k, 0.1, 0.14, 2.0, 12, OLIVE, 0, 0.4, 1.9); tube(k, 0.15, 0.15, 0.34, 12, SHADE, 0, 0.4, 2.85); tube(k, 0.1, 0.1, 0.36, 10, BLACK, 0, 0.4, 2.87); });
  const wheel = make(k => { axle(k, 0.33, 0.4, RUBBER, 0, 0, 0, 14); axle(k, 0.24, 0.43, STEEL, 0, 0, 0, 12); for (let i = 0; i < 3; i++) k.add(new THREE.BoxGeometry(0.46, 0.4, 0.07).rotateX((i * Math.PI) / 3), IRON); });
  const parts: Record<string, Part> = { turret: { geo: turret, at: [0, 1.5, 0.1] }, barrel: { geo: barrel, at: [0, 1.5, 0.1] } };
  for (const s of [-1, 1]) for (let i = 0; i < 5; i++) parts[`wheel${s > 0 ? 'L' : 'R'}${i}`] = { geo: wheel, at: [s * 1.06, 0.42, 1.36 - i * 0.68] };
  return { body, top: 3.1, parts };
}
/** 궤도 한 줄. 쇠판을 고리처럼 두른다. */
function track(k: Kit, x: number): void {
  const half = 1.72, r = 0.44, y = 0.5, straight = half * 2, turn = Math.PI * r, total = straight * 2 + turn * 2, n = 38;
  for (let i = 0; i < n; i++) {
    let t = (i / n) * total, z: number, h: number, a: number;
    if (t < straight) { z = half - t; h = y - r; a = 0; }
    else if ((t -= straight) < turn) { const p = t / r; z = -half - Math.sin(p) * r; h = y - Math.cos(p) * r; a = p; }
    else if ((t -= turn) < straight) { z = -half + t; h = y + r; a = Math.PI; }
    else { const p = (t - straight) / r; z = half + Math.sin(p) * r; h = y + Math.cos(p) * r; a = Math.PI + p; }
    k.add(new THREE.BoxGeometry(0.5, 0.07, (total / n) * 0.86).rotateX(a).translate(x, h, z), i % 2 ? BLACK : IRON);
  }
}

export const ENGINES = { cannon, steamer, truck, armoured, tank };

/** 탄 사람이 서는 자리 [옆, 높이, 앞]. null이면 안에 들어앉아 보이지 않는다. */
export function seatSpot(v: Vehicle, id: number): P3 | null {
  if (RIDES[v.type].stuff === 'armour' || RIDES[v.type].stuff === 'hull') return null;
  const i = v.rider === id ? -1 : v.crew?.indexOf(id) ?? -1, bed = (floor: number, z: number): P3 => [i % 2 ? -0.42 : 0.42, floor, z - Math.floor(i / 2) * 0.85];
  if (v.type === 'cannon') return [0, 0, -1.35];
  if (v.type === 'truck') return i < 0 ? [0.34, 0.84, 0.42] : bed(0.94, -0.55);
  if (v.type === 'steamer') return i < 0 ? [0, 0.86, -0.42] : bed(0.96, -1.05);
  return [0, 0, 0];
}
