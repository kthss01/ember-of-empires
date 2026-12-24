import * as THREE from 'three';
import type { FactionId } from '../sim/types';

// 진영의 문양. 이 게임을 위해 새로 그렸다. 망토, 방패, 깃발에 같은 문양을 쓴다.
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

const EMBLEMS: Record<FactionId, Poly[]> = {
  /** 너울: 세 겹 물결 위에 뜬 구슬 */
  neoul: [...ripple(-0.62, 0.9, 0.1, 0.14), ...ripple(-0.22, 0.72, 0.09, 0.13), ...ripple(0.16, 0.5, 0.08, 0.11), disc(0, 0.66, 0.2)],
  /** 모루: 모루와 그 위로 튀는 불똥 */
  moru: [[-0.62, 0.02, 0.5, 0.02, 0.5, 0.3, -0.62, 0.3], [0.5, 0.06, 0.95, 0.24, 0.5, 0.3], [-0.24, -0.36, 0.2, -0.36, 0.3, 0.02, -0.36, 0.02], [-0.56, -0.66, 0.5, -0.66, 0.36, -0.36, -0.42, -0.36], gem(-0.06, 0.7, 0.14, 0.24), gem(-0.52, 0.6, 0.07, 0.12), gem(0.4, 0.62, 0.07, 0.12)],
  /** 이랑: 고랑 세 줄과 돋아난 싹 */
  irang: [...[-0.7, -0.42, -0.14].flatMap(y => [bar(-0.8 - y * 0.3, y, 0, y + 0.16, 0.07), bar(0, y + 0.16, 0.8 + y * 0.3, y, 0.07)]), bar(0, 0.06, 0, 0.5, 0.05), spin(gem(0.3, 0, 0.3, 0.13), 0.75).map((v, i) => v + (i % 2 ? 0.5 : 0)), spin(gem(0.3, 0, 0.3, 0.13), Math.PI - 0.75).map((v, i) => v + (i % 2 ? 0.5 : 0))],
  /** 서리: 여섯 갈래 서리꽃 */
  seori: [...[0, 1, 2].flatMap(i => [spin(gem(0, 0, 0.11, 0.92), (i * Math.PI) / 3), spin(gem(0, 0.6, 0.2, 0.12), (i * Math.PI) / 3), spin(gem(0, -0.6, 0.2, 0.12), (i * Math.PI) / 3)]), disc(0, 0, 0.17, 6)],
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
