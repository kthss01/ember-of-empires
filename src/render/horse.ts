import * as THREE from 'three';
import type { Part } from './engines';
import { Kit } from './kit';
import { sweep } from './sculpt';

// 말의 몸과 다리. 타는 말과 전차를 끄는 말이 함께 쓴다.
const DARK = '#6d4c30', IRON = '#5a5f63', COAT = '#8a5a34', MANE = '#3a2a20', HOOF = '#2c2420';
const make = (f: (k: Kit) => void) => { const k = new Kit(); f(k); return k.build().solid; };

/** 말의 몸. 수레를 끄는 말은 안장을 얹지 않는다. */
export function horseBody(cloth: string, trim: string, saddle: boolean): THREE.BufferGeometry {
  return make(k => {
    // 몸통, 목, 머리
    k.add(sweep([[0, 1.02, -0.92], [0, 1.06, -0.62], [0, 1.0, -0.1], [0, 1.0, 0.42], [0, 1.08, 0.74]], t => [0.2 + 0.13 * Math.sin(Math.PI * (0.18 + t * 0.7)), 0.2 + 0.14 * Math.sin(Math.PI * (0.16 + t * 0.72))], 10, 12), COAT);
    k.add(sweep([[0, 1.08, 0.6], [0, 1.4, 0.9], [0, 1.74, 1.1]], t => [0.17 - 0.06 * t, 0.25 - 0.1 * t], 8, 6), COAT);
    k.add(sweep([[0, 1.8, 1.02], [0, 1.74, 1.22], [0, 1.54, 1.52]], t => [0.115 - 0.035 * t, 0.15 - 0.055 * t], 8, 5), COAT);
    k.box(0.15, 0.1, 0.1, '#4a3226', 0, 1.45, 1.5);
    for (const s of [-1, 1]) {
      k.add(new THREE.ConeGeometry(0.045, 0.17, 4).translate(s * 0.07, 1.97, 1.02), COAT);
      k.add(new THREE.IcosahedronGeometry(0.026, 0).translate(s * 0.108, 1.76, 1.2), '#17120f');
    }
    // 갈기
    for (let i = 0; i < 7; i++) { const t = i / 6; k.add(new THREE.BoxGeometry(0.06, 0.2, 0.17).rotateX(0.55).translate(0, 1.36 + t * 0.52, 0.62 + t * 0.34), MANE); }
    // 깔개와 안장
    k.add(new THREE.CylinderGeometry(0.375, 0.375, 0.78, 12, 1, true, -1.75, 3.5).rotateX(-Math.PI / 2).rotateZ(Math.PI).translate(0, 0.99, 0), cloth);
    for (const z of [-0.38, 0.38]) k.add(new THREE.CylinderGeometry(0.382, 0.382, 0.06, 12, 1, true, -1.75, 3.5).rotateX(-Math.PI / 2).rotateZ(Math.PI).translate(0, 0.99, z), trim);
    if (saddle) k.box(0.36, 0.08, 0.5, DARK, 0, 1.31, -0.02); if (saddle) k.box(0.34, 0.16, 0.08, DARK, 0, 1.33, -0.27).box(0.12, 0.14, 0.07, DARK, 0, 1.35, 0.24);
    // 굴레와 고삐
    k.box(0.2, 0.035, 0.14, trim, 0, 1.63, 1.4); k.box(0.25, 0.035, 0.2, trim, 0, 1.83, 1.08);
    for (const s of [-1, 1]) { k.beam([s * 0.1, 1.62, 1.4], [s * 0.17, 1.48, 0.6], 0.022, DARK); k.beam([s * 0.17, 1.48, 0.6], [s * 0.1, 1.5, 0.3], 0.022, DARK); if (saddle) k.beam([s * 0.36, 1.1, 0.08], [s * 0.4, 0.84, 0.24], 0.03, DARK).box(0.12, 0.04, 0.14, IRON, s * 0.4, 0.8, 0.26); }
  });
}
export function horseLegs(): Record<string, Part> {
  const leg = (front: boolean) => make(k => {
    k.add(sweep([[0, 0.14, front ? 0 : 0.03], [0, -0.3, front ? 0 : 0.05], [0, -0.42, front ? 0.01 : -0.06], [0, -0.78, front ? 0 : -0.03]], t => (front ? 0.13 : 0.155) * (1 - t) ** 1.2 + 0.052, 7, 8), COAT);
    k.cyl(0.062, 0.085, 0.12, 7, HOOF, 0, -0.9, front ? 0.01 : -0.02);
  });
  const tail = make(k => k.add(sweep([[0, 0, 0], [0, -0.12, -0.16], [0, -0.5, -0.24], [0, -0.78, -0.2]], t => 0.035 + 0.06 * Math.sin(Math.PI * Math.min(1, t * 0.95)), 6, 7), MANE));
  const fore = leg(true), hind = leg(false);
  return { legFL: { geo: fore, at: [0.17, 0.9, 0.58] }, legFR: { geo: fore, at: [-0.17, 0.9, 0.58] }, legBL: { geo: hind, at: [0.17, 0.9, -0.68] }, legBR: { geo: hind, at: [-0.17, 0.9, -0.68] }, tail: { geo: tail, at: [0, 1.16, -0.94] } };
}
