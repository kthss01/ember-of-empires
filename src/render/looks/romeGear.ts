import * as THREE from 'three';
import { dark, LEG, sideOf, soft, UP } from '../heroForm';
import { blend, legBind, METAL, type Bind, type Paint } from '../rig';
import { ease, facet, lerp, sweep, TAU, type P3 } from '../sculpt';
import { dots, grid, sheet, tape } from './romeKit';
import type { Part } from './types';

// 로마의 장비: 신, 머리 장비, 몸 장비, 겉옷. 등급(1~3)에 따라 모양이 바뀐다.

// ---------- 신 ----------

const footZ = (u: number) => -0.064 + u * 0.235, footWide = (t: number) => 0.045 + 0.014 * Math.sin(Math.min(1, t * 1.15) * Math.PI);
const STATIONS = [0, 0.25, 0.5, 0.78, 1];
/** 발 위의 한 자리(앞뒤 z)에서 발의 단면: 가운데 높이, 반 높이, 반 너비. 공통 발과 같은 값이라 걸음이 그대로 맞는다. */
function footAt(z: number): { cy: number; h: number; w: number } {
  const u = (z + 0.064) / 0.235, t = u <= 0.5 ? u : u <= 0.78 ? 0.5 + (u - 0.5) / 1.12 : 0.75 + (u - 0.78) / 0.88;
  return { cy: 0.05 - 0.02 * u, h: 0.05 - 0.02 * t, w: footWide(t) };
}

/**
 * 신. 0은 시대에 맞는 가벼운 차림(첫불은 맨발, 그 뒤로는 끈 샌들),
 * 1은 가죽 한 장을 오므려 끈으로 묶은 신, 2는 발목까지 오는 가죽신, 3은 끈을 엮어 발가락이 보이는 징 박은 군화다.
 */
export const shoes: Part = (k, l, p) => {
  const t = l.feet, skin = soft(l.skin, 0.3), thong = dark(p.strap, 0.15);
  for (const q of [-1, 1]) {
    const s = sideOf(q), x = q * 0.105, leg = LEG(q), lb = legBind(s);
    const fb: Bind = v => { const w = ease(v.z, 0.07, 0.125); return [[`foot${s}`, 1 - w], [`toe${s}`, w]]; };
    /** 발. puff만큼 부풀리면 발을 감싼 가죽이 된다. */
    const foot = (paint: Paint, puff = 0) => k.add(sweep(STATIONS.map(u => [x, 0.05 - 0.02 * u + puff * 0.5, footZ(u)] as P3), u => [footWide(u) + puff, 0.05 - 0.02 * u + puff * 0.5], 8, 8, UP), paint, fb);
    /** 발보다 조금 넓은 납작한 바닥창 */
    const sole = (paint: Paint, th: number, rim: number) => k.add(sweep(STATIONS.map(u => [x, th * 0.866 - 0.0015, footZ(u) + (u - 0.5) * 2 * rim] as P3), u => [footWide(u) + rim, th], 6, 6, UP), paint, fb);
    /** 발등 위의 한 점. c는 옆으로 -1~1 */
    const top = (z: number, c: number, lift: number) => { const { cy, h, w } = footAt(z); return new THREE.Vector3(x + c * (w + lift), cy + Math.sqrt(1 - c * c) * (h + lift), z); };
    /** 발등을 가로질러 바닥창까지 내려가는 끈 */
    const across = (z: number, paint: Paint, half = 0.009, lift = 0.005) => k.add(tape([-1, -1, -0.707, 0, 0.707, 1, 1].map((c, i) => (i % 6 ? top(z, c, lift) : top(z, c, lift).setY(0.018))), new THREE.Vector3(0, 0, half)), paint, fb);
    /** 발목을 두르는 끈. tilt만큼 뒤꿈치 쪽이 내려간다. */
    const anklet = (y: number, paint: Paint, half = 0.009, lift = 0.006, tilt = 0) => k.add(sheet(leg, 8, 1, (u, v) => { const a = u * TAU; return [a, y + (v - 0.5) * 2 * half + tilt * Math.cos(a), lift]; }, true), paint, lb);

    if (t === 0) {
      foot(skin);
      if (l.era === 0) continue; // 첫불은 맨발이다
      // 끈 샌들: 얇은 바닥창, 발가락 뒤와 발등의 끈, 발목 끈
      sole(dark(p.leather, 0.25), 0.011, 0.006);
      across(0.1, thong); across(0.028, thong); anklet(0.088, thong, 0.008, 0.006, 0.012);
    } else if (t === 1) {
      // 가죽 한 장으로 발을 싸서 오므리고, 발등의 트인 곳을 끈으로 얽어 발목에서 묶었다
      const hide = soft(blend(p.hide, p.leather, 0.35), 0.45);
      foot(hide, 0.004);
      const open = [[-0.012, 0.5], [0.025, 0.62], [0.065, 0.5], [0.1, 0.04]];
      k.add(grid(open.map(([z, c]) => [-c, 0, c].map(e => top(z, e, 0.0075)))), skin, fb);
      k.add(tape([0, 1, 2, 3, 4].map(i => top(-0.005 + i * 0.024, (i % 2 ? 0.56 : -0.56) * (1 - i * 0.12), 0.0095)), new THREE.Vector3(0, 0, 0.007)), dark(p.strap, 0.5), fb);
      k.add(sheet(leg, 8, 1, (u, v) => [u * TAU, 0.06 + v * (0.05 + 0.014 * (Math.round(u * 8) % 2)), 0.011 + 0.006 * v], true), hide, lb); // 오므린 가장자리
      anklet(0.092, thong, 0.007, 0.0175);
    } else if (t === 2) {
      // 발목까지 오는 가죽신: 앞이 조금 높은 목, 발목과 발등을 조인 끈
      const hide = soft(p.leather, 0.45);
      foot(hide, 0.004); sole(dark(p.leather, 0.4), 0.011, 0.005);
      k.add(sheet(leg, 10, 2, (u, v) => [u * TAU, lerp(0.06, 0.168 + 0.014 * Math.cos(u * TAU), v), 0.012 + 0.005 * v], true), hide, lb);
      anklet(0.118, thong, 0.01, 0.0185, 0.008); across(0.022, thong, 0.01, 0.0075);
      const b = leg((q * Math.PI) / 2, 0.118, 0.022);
      k.add(facet(new THREE.OctahedronGeometry(0.011).translate(b.x, b.y, b.z)), p.metal2, lb, p.shiny);
    } else {
      // 군화: 두꺼운 바닥창에 징을 박고, 가죽끈을 엮어 발목 위(0.16)까지 올려 묶었다. 발가락이 보인다
      const strap = soft(p.leather, 0.3);
      foot(skin); sole(dark(p.leather, 0.45), 0.016, 0.008);
      for (const z of [0.0, 0.052, 0.104]) across(z, strap, 0.008);
      k.add(tape([-0.02, 0.02, 0.06, 0.104].map(z => top(z, 0, 0.0065)), new THREE.Vector3(0.008, 0, 0)), strap, fb);
      [0.085, 0.122, 0.16].forEach((y, i) => anklet(y, strap, 0.008, 0.006, i ? 0 : 0.014));
      k.add(dots([-0.035, 0.035, 0.105].flatMap(z => [-0.02, 0.02].map(dx => new THREE.Vector3(x + dx, -0.002, z))), new THREE.Vector3(0.006, 0, 0), new THREE.Vector3(0, 0, 0.006)), '#aab4bb', fb, METAL);
    }
  }
};
