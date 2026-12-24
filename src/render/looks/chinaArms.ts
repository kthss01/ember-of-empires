import * as THREE from 'three';
import { emblem } from '../emblem';
import { METAL, shaded, SkinKit } from '../rig';
import { ball, ease, facet, sweep, type P3 } from '../sculpt';
import { BOW, CORD, GRADE, Maker, plate, rod, WOOD, wrap, type ToolKind, type ToolModel } from '../toolKit';
import { INK } from './chinaKit';

// 중국의 방패와 무기. 손아귀가 원점이고 자루는 z+로 뻗으며 날은 y- 쪽을 본다.
// 날 끝의 자리와 두 손으로 쥐는 자리는 공통 무기와 같게 두어, 휘두르는 동작과 맞는 거리가 달라지지 않는다.

const RED = '#b23a2e', OUT = new THREE.Vector3(1, 0, 0);

/** 방패의 윤곽. 점은 [z, y]이고, 옻칠 방패부터는 윗변이 두 번 굽는다. */
function outline(w: number, h: number, humps: boolean): [number, number][] {
  const x = w / 2, y = h / 2, c = 0.03, low: [number, number][] = [[-x + c, -y], [x - c, -y], [x, -y + c]];
  if (!humps) return [...low, [x, y - c], [x - c, y], [-x + c, y], [-x, y - c], [-x, -y + c]];
  const top: [number, number][] = [[x, y - 0.14], [x * 0.84, y - 0.05], [x * 0.5, y], [x * 0.2, y - 0.025], [0, y - 0.07]];
  return [...low, ...top, ...top.slice(0, -1).reverse().map(([z, v]): [number, number] => [-z, v]), [-x, -y + c]];
}
/** 윤곽을 따라 도는 길. 방패의 바깥 면(x+)에 놓인다. */
const around = (pts: [number, number][], scale: number, x: number): P3[] => [...pts, pts[0]].map(([z, y]) => [x, y * scale, z * scale]);

/** 방패: 1 가죽을 댄 나무 판, 2 검붉은 바탕에 검은 소용돌이를 그린 옻칠 방패, 3 쇠 테를 두른 쪽빛 방패. 왼팔 바깥에 붙고 x+가 바깥을 본다. */
export function shield(tier: number): THREE.BufferGeometry {
  const k = new SkinKit(), [w, h] = tier === 1 ? [0.42, 0.7] : tier === 2 ? [0.46, 0.68] : [0.48, 0.76], pts = outline(w, h, tier > 1);
  const ground = tier === 1 ? '#a98a5e' : tier === 2 ? '#5a211c' : '#3a55b4';
  k.add(plate(pts, 0.024, 0.008), shaded(ground, v => ease(Math.abs(v.y), h * 0.15, h * 0.5) * 0.3), 'root');
  if (tier === 1) {
    for (const z of [-0.07, 0.07]) k.add(new THREE.BoxGeometry(0.004, h - 0.05, 0.007).translate(0.012, 0, z), '#6b5236', 'root'); // 널빤지 사이
    for (const y of [-0.2, 0.2]) {
      k.add(new THREE.BoxGeometry(0.008, 0.06, w - 0.012).translate(0.013, y, 0), '#6f4a33', 'root'); // 가죽 띠
      for (const z of [-0.14, 0, 0.14]) k.add(new THREE.OctahedronGeometry(0.011, 0).translate(0.019, y, z), '#d6c39a', 'root'); // 나무못
    }
  } else if (tier === 2) {
    const swirl = (cy: number, cz: number, r: number, flip: number): P3[] => Array.from({ length: 13 }, (_, i) => { const t = i / 12, a = t * 7.5 * flip, rr = r * (1 - 0.78 * t); return [0.0125, cy + Math.sin(a) * rr, cz + Math.cos(a) * rr]; });
    for (const [cy, cz, flip] of [[0.07, -0.055, 1], [-0.15, 0.055, -1]]) k.add(sweep(swirl(cy, cz, 0.11, flip), t => [0.011 * (1 - 0.5 * t), 0.003], 4, 18, OUT), INK, 'root');
    k.add(sweep(around(pts, 0.86, 0.0125), () => [0.006, 0.002], 4, pts.length, OUT), INK, 'root');
  } else {
    k.add(sweep(around(pts, 1, 0.004), () => 0.012, 5, pts.length * 2), '#8d979e', 'root', METAL);
    k.add(emblem('seori', (x, y) => new THREE.Vector3(0.0135, y * 0.15 - 0.03, -x * 0.15)), '#e6b450', 'root', METAL);
    for (const y of [-0.27, 0.16]) for (const z of [-0.16, 0.16]) k.add(new THREE.OctahedronGeometry(0.012, 0).translate(0.016, y, z), '#e6b450', 'root', METAL);
  }
  for (const z of [-0.07, 0.07]) k.add(new THREE.TorusGeometry(0.05, 0.008, 4, 8, Math.PI).rotateZ(Math.PI / 2).translate(-0.012, 0, z), '#6f4a33', 'root'); // 팔을 끼우는 끈. 아래팔은 z를 따라 지나간다
  return k.build();
}

/** 무기: 곧은 양날 청동검과 고리 달린 환도, 옆날이 달린 극, 네모난 큰 칼, 띠를 두른 나무 메와 팔각 쇠 메, 끝이 앞으로 굽은 옻칠 활. 나머지는 공통 모양을 쓴다. */
export function tool(kind: ToolKind, tier: number, grade: number): ToolModel | null {
  const m = new Maker(tier, grade);
  let support: number | null = null;
  if (kind === 'blade' && tier >= 2) {
    m.shaft(-0.075, 0.08, 0.014, 0.1);
    if (tier === 2) { // 가운데 등줄이 선 양날 검, 자루 끝은 둥근 원판
      m.hard(facet(new THREE.CylinderGeometry(0.031, 0.031, 0.012, 10).rotateX(Math.PI / 2).translate(0, 0, -0.084)), m.metal);
      m.hard(plate([[0.09, -0.025], [0.32, -0.022], [0.56, -0.017], [0.65, 0], [0.56, 0.017], [0.32, 0.022], [0.09, 0.025]], 0.015, 0.013), m.metal).hard(rod(0.1, 0.61, 0.0065, 0.003, 4), m.edge);
      m.hard(facet(new THREE.BoxGeometry(0.026, 0.074, 0.02).translate(0, 0, 0.084)), '#a36c35');
    } else { // 등이 두꺼운 외날 칼, 자루 끝에 고리
      m.hard(new THREE.TorusGeometry(0.027, 0.0075, 5, 12).rotateY(Math.PI / 2).translate(0, 0, -0.105), m.metal);
      m.hard(plate([[0.09, 0.024], [0.7, 0.024], [0.79, 0.006], [0.75, -0.02], [0.09, -0.026]], 0.018, 0.01), m.metal);
      m.hard(plate([[0.1, -0.014], [0.745, -0.009], [0.752, -0.021], [0.1, -0.028]], 0.007, 0.002), m.edge);
      m.hard(facet(new THREE.BoxGeometry(0.03, 0.066, 0.016).translate(0, 0, 0.084)), '#e6b450');
    }
  } else if (kind === 'spear' && tier >= 2) { // 극: 곧은 창날 아래에 옆날 하나와 자루를 따라 내려온 날
    const d = tier === 3 ? 0.08 : 0;
    m.shaft(-0.72, 1.16 + d, 0.014, 0.9);
    m.hard(plate([[1.15 + d, -0.012], [1.22 + d, -0.034], [1.42 + d, 0], [1.22 + d, 0.034], [1.15 + d, 0.012]], 0.018, 0.012), m.metal);
    m.hard(plate([[1.13 + d, -0.008], [1.145 + d, -0.1], [1.165 + d, -0.22], [1.092 + d, -0.125], [1.06 + d, -0.01]], 0.014, 0.007), m.metal);
    m.hard(plate([[1.065 + d, -0.01], [1.07 + d, -0.06], [0.95 + d, -0.04], [0.87 + d, -0.01]], 0.012, 0.005), m.metal);
    m.hard(rod(1.04 + d, 1.17 + d, 0.019, 0.016, 6), tier === 2 ? '#a36c35' : '#7d8790');
    for (const q of [-1, 1]) m.soft(sweep([[q * 0.016, 0, 0.85 + d], [q * 0.035, -0.06, 0.82 + d], [q * 0.03, -0.13, 0.81 + d]], t => [0.014 * (1 - t * 0.5), 0.003], 4, 6, new THREE.Vector3(q, 0, 0)), RED); // 붉은 술
    support = 0.46;
  } else if (kind === 'cleaver' && tier >= 2) { // 넓고 거의 네모난 날, 날 끝이 살짝 벌어진다
    const pts: [number, number][] = tier === 2 ? [[0.55, 0.026], [0.79, 0.026], [0.82, -0.265], [0.675, -0.285], [0.52, -0.265]] : [[0.55, 0.028], [0.8, 0.028], [0.84, -0.295], [0.675, -0.318], [0.505, -0.295]];
    m.shaft(-0.34, 0.78, 0.017, 0.4);
    m.hard(plate(pts, 0.03, 0.018), m.metal).hard(plate([pts[2], pts[3], pts[4], [pts[4][0] + 0.004, pts[4][1] + 0.03], [pts[2][0] - 0.004, pts[2][1] + 0.03]], 0.01, 0.003), m.edge);
    m.hard(rod(0.57, 0.77, 0.026, 0.026, 6), tier === 2 ? '#a36c35' : '#7d8790');
    support = -0.26;
  } else if (kind === 'maul' && tier >= 1) {
    m.shaft(-0.4, 0.82, 0.019, 0.4);
    if (tier < 3) { // 띠를 두른 나무 머리. 청동을 쓰기 전에는 가죽끈으로 동인다.
      m.soft(new THREE.CylinderGeometry(0.084, 0.084, 0.3, 10).translate(0, 0, 0.74), WOOD[2]);
      for (const y of [-0.115, 0.115]) { const g = new THREE.CylinderGeometry(0.089, 0.089, 0.04, 10).translate(0, y, 0.74); if (tier === 2) m.hard(g, m.metal); else m.soft(g, CORD); }
    } else { // 팔각 쇠 머리
      m.hard(facet(new THREE.CylinderGeometry(0.084, 0.084, 0.3, 8).translate(0, 0, 0.74)), '#5b6169');
      for (const q of [-1, 1]) m.hard(facet(new THREE.CylinderGeometry(0.092, 0.092, 0.04, 8).translate(0, q * 0.135, 0.74)), m.metal);
      m.hard(facet(new THREE.ConeGeometry(0.03, 0.08, 6).rotateX(Math.PI / 2).translate(0, 0, 0.87)), m.edge);
    }
    support = -0.3;
  } else if (kind === 'bow' && tier >= 2) { // 끝이 앞으로 굽은 짧은 활. 검은 옻칠에 붉은 감개
    const limb = (q: number): P3[] => [[0, 0, q * 0.04], [0, 0.03, q * 0.26], [0, BOW.tipY + 0.07, q * 0.46], [0, BOW.tipY + 0.045, q * 0.55], [0, BOW.tipY, q * BOW.tipZ]];
    for (const q of [-1, 1]) {
      const line = new THREE.CatmullRomCurve3(limb(q).map(v => new THREE.Vector3(...v)));
      m.soft(sweep(limb(q), t => [0.017 - t * 0.008, 0.011 - t * 0.005], 6, 11, new THREE.Vector3(0, 1, 0)), INK);
      for (const t of [0.1, 0.19, 0.28]) { const v = line.getPoint(t), r = 0.019 - t * 0.008; m.soft(rod(v.z - 0.011, v.z + 0.011, r, r, 6).translate(0, v.y, 0), RED); }
      m.hard(rod(q * (BOW.tipZ - 0.035), q * (BOW.tipZ + 0.005), 0.009, 0.006, 5).translate(0, BOW.tipY, 0), tier === 2 ? m.metal : '#e6b450');
    }
    m.soft(rod(-0.06, 0.06, 0.018, 0.018, 7), RED).soft(ball(0.012, 0, -0.016, 0, 1, 1, 1, 5), '#e6b450');
    if (grade > 0) m.soft(wrap(0.08, 0.02, 0.006), GRADE[grade]);
  } else return null;
  return { geo: m.k.build(), support };
}
