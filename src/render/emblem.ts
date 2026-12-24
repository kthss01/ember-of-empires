import * as THREE from 'three';
import type { FactionId } from '../sim/types';

// 문명의 문양. 이 게임을 위해 새로 그렸다. 망토, 방패, 깃발에 같은 문양을 쓴다.
// 좌표는 -1~1이고, 조각마다 시계 반대 방향으로 도는 볼록한 다각형이다.
type Poly = number[];
const bar = (x0: number, y0: number, x1: number, y1: number, w: number): Poly => {
  const l = Math.hypot(x1 - x0, y1 - y0), nx = (-(y1 - y0) / l) * w, ny = ((x1 - x0) / l) * w;
  return [x0 - nx, y0 - ny, x1 - nx, y1 - ny, x1 + nx, y1 + ny, x0 + nx, y0 + ny];
};
const gem = (x: number, y: number, rx: number, ry: number): Poly => [x, y - ry, x + rx, y, x, y + ry, x - rx, y];
const disc = (x: number, y: number, r: number, n = 8): Poly => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r]).flat();
/** 물결처럼 굽이치는 줄 */
const ripple = (y: number, half: number, w: number, lift: number): Poly[] => Array.from({ length: 6 }, (_, i) => {
  const at = (k: number): [number, number] => [-half + (k / 6) * half * 2, y + Math.sin((k / 6) * Math.PI * 2) * lift];
  return bar(...at(i), ...at(i + 1), w);
});
const spin = (p: Poly, a: number): Poly => p.map((_, i) => (i % 2 ? p[i - 1] * Math.sin(a) + p[i] * Math.cos(a) : p[i] * Math.cos(a) - p[i + 1] * Math.sin(a)));

/** bar를 이어 붙인 활꼴 */
const arc = (x: number, y: number, r: number, from: number, to: number, n: number, w: number): Poly[] => Array.from({ length: n }, (_, i) => {
  const at = (k: number): [number, number] => { const a = from + ((to - from) * k) / n; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; };
  return bar(...at(i), ...at(i + 1), w);
});
const lift = (p: Poly, dy: number): Poly => p.map((v, i) => (i % 2 ? v + dy : v));
const PI = Math.PI;

// 안쪽 아이디는 옛 진영 이름 그대로다: moru 로마, irang 이집트, seori 중국, neoul 아즈텍.
const EMBLEMS: Record<FactionId, Poly[]> = {
  /** 로마 "길과 아치": 아치 문으로 곧게 들어가는 길 */
  moru: [bar(-0.9, -0.8, 0.9, -0.8, 0.1), bar(-0.66, -0.7, -0.66, 0.08, 0.13), bar(0.66, -0.7, 0.66, 0.08, 0.13), ...arc(0, 0.08, 0.66, 0, PI, 8, 0.13), [-0.3, -0.7, 0.3, -0.7, 0.07, 0.36, -0.07, 0.36], gem(0, 0.88, 0.13, 0.12)],
  /** 이집트 "물 위의 연꽃과 해" */
  irang: [disc(0, 0.66, 0.24, 12), ...[-0.95, -0.48, 0, 0.48, 0.95].map(t => lift(spin(gem(0, 0.42, 0.13, 0.36), t), -0.45)), ...ripple(-0.72, 0.9, 0.08, 0.1)],
  /** 중국 "구름 막새": 둥근 테 안에 네 갈래로 나뉜 구름 */
  seori: [...arc(0, 0, 0.88, 0, PI * 2, 16, 0.08), disc(0, 0, 0.17), ...[0, 1, 2, 3].flatMap(i => [spin(bar(0, 0.26, 0, 0.8, 0.045), (i * PI) / 2), ...arc(0.4, 0.4, 0.2, PI / 4, (7 * PI) / 4, 6, 0.06).map(p => spin(p, (i * PI) / 2))])],
  /** 아즈텍 "계단 소용돌이" */
  neoul: [[-0.9, -0.85, 0.9, -0.85, 0.9, -0.6, -0.9, -0.6], [-0.9, -0.6, -0.35, -0.6, -0.35, -0.25, -0.9, -0.25], [-0.9, -0.25, -0.62, -0.25, -0.62, 0.1, -0.9, 0.1], bar(0.62, -0.6, 0.62, 0.75, 0.13), bar(0.75, 0.72, -0.35, 0.72, 0.13), bar(-0.24, 0.72, -0.24, 0.12, 0.12), bar(-0.36, 0.2, 0.24, 0.2, 0.12)],
};

/** 문양을 겉면에 찍는다. at은 문양 좌표를 놓일 자리로 바꾼다(오른쪽이 x+, 위가 y+로 보여야 한다). */
export function emblem(f: FactionId, at: (x: number, y: number) => THREE.Vector3): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const p of EMBLEMS[f]) for (let i = 2; i < p.length / 2; i++) for (const j of [0, i - 1, i]) pos.push(...at(p[j * 2], p[j * 2 + 1]).toArray());
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
