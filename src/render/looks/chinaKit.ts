import * as THREE from 'three';
import type { Era } from '../../sim/types';
import { dark } from '../heroForm';
import { shaded, type Paint } from '../rig';
import { CELLS, ease, lerp, shell, surface, TAU, type Cell, type Surface } from '../sculpt';

// 중국 차림의 여러 부품이 함께 쓰는 겉면, 색, 무늬

/** 시대별 자락 끝의 높이 */
export const HEMS: [number, number, number] = [0.64, 0.58, 0.48];
/** 먹빛 두건, 옻칠, 쇠 조각, 옥, 큰길의 짙은 쪽빛 웃옷, 긴 겉옷, 바지 */
export const INK = '#1c1a1b', LACQUER = '#4a1f1c', IRON = '#4b5058', JADE = '#a9c7a0', ROBE2 = '#2f4699', COAT = '#26356f', TROUSERS = '#5c5648';
/** 조각 갑옷을 꿴 붉은 끈 */
export const LACE = '#8a2a22';

/** 주름을 잡지 않고 곧게 떨어지는 자락. 공통 자락(SKIRT)의 주름 골보다 안쪽에 있어 몸에 붙어 보인다. */
export const ROBE = surface(
  [[0.4, 0.305, 0.208], [0.5, 0.3, 0.205], [0.6, 0.292, 0.199], [0.66, 0.284, 0.193], [0.76, 0.266, 0.182], [0.87, 0.238, 0.163], [0.97, 0.205, 0.1416], [1, 0.2, 0.138]],
  (a, y) => 1 + Math.max(0, 0.95 - y) * 0.05 * Math.sin(a * 4 + 0.8),
);

/** 곧게 떨어지는 옷감. 아래로 갈수록, 아래를 보는 면일수록 짙다. */
export const drape = (color: string, deep = dark(color, 0.55)): Paint =>
  shaded(color, (v, n) => ease(v.y, 1, 0.45) * 0.26 + ease(n.y, 0.15, -0.9) * 0.3 + (v.y < 0.98 ? 0.1 * (0.5 - 0.5 * Math.sin(Math.atan2(v.x, v.z) * 4 + 0.8)) : 0), deep);

/**
 * 겉면에 붙인 납작한 띠. 점은 [방향 각, 높이]이고 w는 너비의 반이다.
 * 가운데는 lift만큼 떠 있고 두 가장자리는 drop만큼 내려가 아래 옷감에 닿는다. 둥근 끈보다 삼각형이 훨씬 적다.
 */
export function ribbon(s: Surface, pts: [number, number][], w: number, lift: number, per = 2, drop = 0.006): THREE.BufferGeometry {
  const line: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < per; j++) line.push([lerp(pts[i][0], pts[i + 1][0], j / per), lerp(pts[i][1], pts[i + 1][1], j / per)]);
  line.push(pts[pts.length - 1]);
  const mid = line.map(([a, y]) => s(a, y, lift)), pos: number[] = [], idx: number[] = [], dir = new THREE.Vector3(), side = new THREE.Vector3();
  line.forEach(([a, y], i) => {
    const out = s(a, y, lift + 0.01).sub(mid[i]).normalize();
    dir.subVectors(mid[Math.min(i + 1, mid.length - 1)], mid[Math.max(i - 1, 0)]).normalize();
    side.crossVectors(dir, out).normalize();
    for (const [u, d] of [[-1, drop], [-0.7, 0], [0.7, 0], [1, drop]]) pos.push(mid[i].x + side.x * w * u - out.x * d, mid[i].y + side.y * w * u - out.y * d, mid[i].z + side.z * w * u - out.z * d);
  });
  for (let i = 0; i < line.length - 1; i++) for (let k = 0; k < 3; k++) { const a = i * 4 + k, b = a + 1, c = a + 4, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
/** a0에서 a1까지 도는 길. y는 높이이거나 방향에 따른 높이다. */
export const ring = (a0: number, a1: number, y: number | ((a: number) => number), n = 6): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n); return [a, typeof y === 'number' ? y : y(a)]; });
/** 팔다리에 감은 납작한 끈 */
export const tie = (s: Surface, y: number, w: number, lift: number, n = 10) => shell(s, y - w, y + w, n, 1, { lift });

// 무늬. 바탕 없이 1번 색 조각만 있어 아래 옷감이 비친다.
const lobe = (x: number, y: number, r: number): number[] => [1, ...[0, 1, 2, 3, 4, 5].flatMap(i => [x + Math.cos((i * TAU) / 6) * r, y + Math.sin((i * TAU) / 6) * r])];
/** 첫불: 검은 세모 */
export const TRI: Cell = [[1, 0.08, 0.06, 0.92, 0.06, 0.5, 0.94]];
/** 첫불: 물고기 뼈처럼 꺾인 줄 */
export const HERRING: Cell = [[1, 0.04, 0.1, 0.2, 0.1, 0.5, 0.9, 0.34, 0.9], [1, 0.96, 0.1, 0.8, 0.1, 0.5, 0.9, 0.66, 0.9]];
/** 돌터: 마름모. 두 줄을 반 칸 엇갈려 놓는다 */
export const DIAMOND: Cell = [[1, 0.5, 0.08, 0.92, 0.5, 0.5, 0.92, 0.08, 0.5]];
/** 큰길: 네 갈래로 나뉜 구름 */
export const CLOUD: Cell = [lobe(0.5, 0.79, 0.17), lobe(0.5, 0.21, 0.17), lobe(0.2, 0.5, 0.17), lobe(0.8, 0.5, 0.17), [1, 0.5, 0.38, 0.62, 0.5, 0.5, 0.62, 0.38, 0.5]];
/** 누빈 옷의 바느질 줄 */
export const STITCH: Cell = [[1, 0.46, 0, 0.54, 0, 0.54, 1, 0.46, 1]];
/** 공통 옷과 직업 차림이 쓰는 시대별 무늬 */
export const cellOf = (e: Era): Cell => (e === 0 ? CELLS.irang : e === 1 ? CELLS.seori : CLOUD);
