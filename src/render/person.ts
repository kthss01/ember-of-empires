import * as THREE from 'three';
import { Kit, type P2 } from './kit';

/** 세로 단면을 돌려 만든 옷이나 투구 */
const lathe = (points: P2[], seg = 9) => new THREE.LatheGeometry([...points].reverse().map(([x, y]) => new THREE.Vector2(x, y)), seg);
const SKIN = '#e0ab82', LEATHER = '#6d4a33', CLOTH = '#ffffff', CREAM = '#efe4cc', STEEL = '#8f989e', GOLD = '#e8b54a', WOOD = '#7c583a';
const one = (make: (k: Kit) => void) => () => { const k = new Kit(); make(k); return k.build().solid; };

/**
 * 사람을 이루는 부품. 키는 약 1.9이고 원점은 각 부품이 움직이는 관절이다.
 * 흰색으로 칠한 곳(CLOTH)에 진영 색이 입혀진다.
 */
export const PERSON: Record<string, () => THREE.BufferGeometry> = {
  /** 진영 색 웃옷: 어깨, 허리, 짧은 치마 */
  body: one(k => {
    k.add(lathe([[0.12, 1.42], [0.27, 1.38], [0.3, 1.22], [0.23, 0.95], [0.25, 0.86], [0.37, 0.58], [0.35, 0.56]]).scale(1, 1, 0.74), CLOTH);
  }),
  /** 옷깃, 허리띠, 주머니 */
  trim: one(k => {
    k.add(new THREE.CylinderGeometry(0.255, 0.265, 0.1, 9).scale(1, 1, 0.78).translate(0, 0.92, 0), LEATHER);
    k.box(0.1, 0.1, 0.05, GOLD, 0, 0.87, 0.2).box(0.14, 0.15, 0.08, '#8b6243', -0.2, 0.74, 0.15);
    k.add(lathe([[0.17, 1.46], [0.21, 1.36], [0.16, 1.33]]).scale(1, 1, 0.8), CREAM);
    k.box(0.07, 0.42, 0.03, CREAM, 0, 0.98, 0.2).add(lathe([[0.375, 0.62], [0.385, 0.56], [0.36, 0.55]]).scale(1, 1, 0.75), CREAM);
  }),
  head: one(k => {
    k.cyl(0.075, 0.09, 0.14, 7, SKIN, 0, 1.4, 0).add(new THREE.IcosahedronGeometry(0.19, 1).scale(0.92, 1.12, 0.96).translate(0, 1.68, 0), SKIN);
    k.box(0.045, 0.06, 0.06, '#d39a72', 0, 1.63, 0.18);
    for (const q of [-1, 1]) k.box(0.035, 0.045, 0.02, '#2d2522', q * 0.075, 1.68, 0.172).box(0.07, 0.018, 0.02, '#4a3329', q * 0.075, 1.745, 0.17);
    k.add(new THREE.SphereGeometry(0.2, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.52).rotateX(-0.42).translate(0, 1.71, -0.02), '#4b3429').box(0.24, 0.2, 0.09, '#4b3429', 0, 1.53, -0.13);
  }),
  leg: one(k => {
    k.add(new THREE.CylinderGeometry(0.1, 0.085, 0.42, 7).translate(0, -0.2, 0), '#7a6552').add(new THREE.CylinderGeometry(0.095, 0.09, 0.28, 7).translate(0, -0.5, 0), LEATHER);
    k.box(0.15, 0.09, 0.27, '#553928', 0, -0.68, 0.045).box(0.2, 0.05, 0.2, CREAM, 0, -0.39, 0);
  }),
  arm: one(k => {
    k.add(new THREE.CylinderGeometry(0.095, 0.085, 0.26, 7).translate(0, -0.11, 0), CREAM).add(new THREE.CylinderGeometry(0.065, 0.058, 0.26, 7).translate(0, -0.36, 0), SKIN);
    k.add(new THREE.CylinderGeometry(0.072, 0.066, 0.12, 7).translate(0, -0.4, 0), LEATHER).add(new THREE.IcosahedronGeometry(0.07, 0).translate(0, -0.53, 0), SKIN);
  }),
  gatherer: one(k => { // 챙 넓은 풀모자와 등짐 바구니
    k.add(lathe([[0.06, 1.98], [0.17, 1.93], [0.2, 1.81], [0.42, 1.75], [0.43, 1.73], [0.2, 1.77]], 12), '#ddb962').cyl(0.2, 0.205, 0.05, 12, '#a34d35', 0, 1.81, 0);
    k.cyl(0.2, 0.15, 0.4, 8, '#b88a4f', 0, 0.98, -0.32).cyl(0.215, 0.215, 0.05, 8, '#8e6638', 0, 1.36, -0.32).cyl(0.18, 0.18, 0.03, 8, '#8e6638', 0, 1.15, -0.32);
  }),
  builder: one(k => { // 두건과 가죽 앞치마
    k.add(new THREE.SphereGeometry(0.212, 9, 4, 0, Math.PI * 2, 0, Math.PI * 0.42).translate(0, 1.72, -0.01), CREAM).box(0.09, 0.22, 0.05, CREAM, 0.05, 1.5, -0.22, 0.2);
    k.box(0.34, 0.62, 0.04, '#94643f', 0, 0.62, 0.26).box(0.36, 0.05, 0.05, LEATHER, 0, 1.2, 0.25).box(0.16, 0.12, 0.04, '#7a5034', 0, 0.78, 0.29);
  }),
  crafter: one(k => { k.cyl(0.17, 0.215, 0.17, 9, '#80618c', 0, 1.78, 0).ball(0.05, GOLD, 0, 1.97, 0).box(0.36, 0.55, 0.04, '#6b5570', 0, 0.62, 0.26); }),
  soldier: one(k => { // 투구, 가슴받이, 어깨받이
    k.add(lathe([[0.02, 1.99], [0.14, 1.94], [0.225, 1.8], [0.24, 1.68], [0.215, 1.68]], 10), STEEL).cyl(0.245, 0.25, 0.045, 10, GOLD, 0, 1.7, 0);
    k.box(0.05, 0.16, 0.34, '#d9583b', 0, 1.95, -0.03).box(0.045, 0.17, 0.04, STEEL, 0, 1.58, 0.235);
    k.add(lathe([[0.2, 1.38], [0.315, 1.3], [0.29, 1.12], [0.25, 0.98]]).scale(1, 1, 0.8), STEEL);
    for (const q of [-1, 1]) k.add(new THREE.SphereGeometry(0.15, 7, 3, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.75, 1).translate(q * 0.31, 1.29, 0), STEEL);
  }),
  hero: one(k => { // 불씨지기: 불꽃 머리 장식과 긴 망토
    k.cyl(0.205, 0.215, 0.07, 10, GOLD, 0, 1.76, 0);
    for (const [x, h, r] of [[0, 0.34, 0], [-0.1, 0.22, 0.3], [0.1, 0.22, -0.3]]) k.add(new THREE.ConeGeometry(0.06, h, 5).rotateZ(r).translate(x, 1.86 + h / 2, 0.15), x ? '#ff9a3c' : '#ffc65c');
    const cape = new THREE.CylinderGeometry(0.24, 0.52, 1.08, 10, 3, true, Math.PI * 0.6, Math.PI * 0.8);
    k.add(cape.clone().translate(0, 0.86, -0.04), '#a83f35').add(cape.scale(0.97, 1, 0.97).scale(-1, 1, 1).translate(0, 0.86, -0.04), '#7d2f2c');
    k.box(0.56, 0.09, 0.12, GOLD, 0, 1.35, -0.06);
    for (const q of [-1, 1]) k.ball(0.075, GOLD, q * 0.25, 1.38, 0.1);
  }),
  pick: one(k => { k.beam([0, -0.53, -0.18], [0, -0.53, 0.68], 0.05, WOOD).beam([-0.3, -0.62, 0.6], [0, -0.52, 0.68], 0.08, STEEL).beam([0.3, -0.62, 0.6], [0, -0.52, 0.68], 0.08, STEEL); }),
  hammer: one(k => { k.beam([0, -0.53, -0.12], [0, -0.53, 0.52], 0.05, WOOD).box(0.15, 0.34, 0.16, '#7b8187', 0, -0.7, 0.5).box(0.17, 0.05, 0.18, GOLD, 0, -0.56, 0.5); }),
  spear: one(k => {
    k.beam([0, -0.53, -0.75], [0, -0.53, 1.3], 0.045, WOOD).add(new THREE.ConeGeometry(0.075, 0.36, 4).scale(1, 1, 0.5).rotateX(Math.PI / 2).translate(0, -0.53, 1.47), '#ccd4d8').box(0.1, 0.1, 0.08, '#d9583b', 0, -0.58, 1.24);
  }),
  /** 둥근 방패. 가운데가 진영 색이다. */
  shield: one(k => {
    const disc = (r: number, t: number, y: number, c: string) => k.add(new THREE.CylinderGeometry(r, r, t, 12).rotateX(Math.PI / 2).translate(0, -0.34, 0.16 + y), c);
    disc(0.36, 0.05, 0, '#cfae6b'); disc(0.31, 0.05, 0.02, CLOTH); disc(0.1, 0.08, 0.04, '#cfae6b');
  }),
};
