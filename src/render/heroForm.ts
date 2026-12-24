import * as THREE from 'three';
import { blend, shaded, skirtBind, type Bind, type Paint, type Side, type SkinKit } from './rig';
import { ease, surface, sweep, TAU, type Cell, type P3, type Ring, type Surface } from './sculpt';

// 주인공의 몸과 옷이 함께 쓰는 겉면과 작은 도구
export const UP = new THREE.Vector3(0, 1, 0);
export const sideOf = (q: number): Side => (q > 0 ? 'L' : 'R');
export const pt = (v: THREE.Vector3): P3 => [v.x, v.y, v.z];
/** 몸 바깥쪽을 보는 방향. 띠나 끈의 넓은 면을 몸에 붙일 때 쓴다. */
export const radial = (p: THREE.Vector3) => new THREE.Vector3(p.x, 0, p.z).normalize();
const around = (cx: number, cz: number, rings: [number, number, number?][]): Ring[] => rings.map(([y, r, dz]) => [y, r, r, cz + (dz ?? 0), cx]);

/** 몸통. 옷은 이 겉면을 조금씩 띄워 겹쳐 입힌다. */
export const BODY = surface([[0.93, 0.218, 0.15], [1, 0.2, 0.138], [1.1, 0.218, 0.15, 0.004], [1.2, 0.238, 0.164, 0.008], [1.29, 0.246, 0.17, 0.01], [1.37, 0.236, 0.158, 0.004], [1.435, 0.2, 0.13], [1.475, 0.125, 0.098], [1.495, 0.088, 0.078]]);
const pleat = (a: number, y: number) => 1 + Math.max(0, 0.97 - y) * 0.22 * (Math.sin(a * 9) + 0.4 * Math.sin(a * 18 + 1));
/** 허리에서 무릎 위로 퍼지는 주름진 자락 */
export const SKIRT = surface([[0.5, 0.345, 0.236], [0.6, 0.326, 0.222], [0.66, 0.315, 0.214], [0.76, 0.285, 0.195], [0.87, 0.245, 0.168], [0.97, 0.207, 0.143], [1, 0.2, 0.138]], pleat);
export const ARM = (q: number) => surface(around(q * 0.262, 0, [[0.875, 0.034], [0.95, 0.041], [1.03, 0.051], [1.11, 0.055], [1.16, 0.064], [1.24, 0.075], [1.34, 0.08], [1.41, 0.074], [1.445, 0.03]]));
export const LEG = (q: number) => surface(around(q * 0.105, 0, [[0.06, 0.052], [0.1, 0.05], [0.18, 0.055, -0.004], [0.32, 0.07, -0.008], [0.42, 0.072, -0.004], [0.5, 0.074], [0.55, 0.078], [0.67, 0.087], [0.85, 0.1], [0.95, 0.104], [0.99, 0.085]]));
/** 머리카락 바로 위. 두건과 모자를 씌운다. */
export const CROWN = surface([[1.72, 0.179, 0.191, -0.0145], [1.76, 0.173, 0.185, -0.0145], [1.8, 0.159, 0.169, -0.0145], [1.84, 0.134, 0.143, -0.0145], [1.88, 0.093, 0.099, -0.0145], [1.908, 0.04, 0.044, -0.0145]]);
/** 투구가 놓이는 자리 */
export const HELM = surface([[1.6, 0.186, 0.196, -0.0145], [1.72, 0.19, 0.2, -0.0145], [1.76, 0.186, 0.197, -0.0145], [1.8, 0.173, 0.184, -0.0145], [1.84, 0.148, 0.158, -0.0145], [1.88, 0.107, 0.114, -0.0145], [1.915, 0.045, 0.05, -0.0145]]);
/** 어깨를 덮는 짧은 덮개 */
export const MANTLE = surface([[1.16, 0.34, 0.255], [1.24, 0.334, 0.248], [1.33, 0.315, 0.235], [1.425, 0.25, 0.185], [1.49, 0.122, 0.094]]);
/** 등 뒤로 늘어지는 망토. 뒤쪽 절반만 쓴다. */
export const CLOAK = surface([[0.4, 0.44, 0.37], [0.55, 0.41, 0.345], [0.8, 0.365, 0.305], [1.1, 0.305, 0.24], [1.3, 0.272, 0.203], [1.44, 0.21, 0.152], [1.49, 0.13, 0.11]], (a, y) => 1 + Math.max(0, 1.36 - y) * 0.07 * Math.sin(a * 11));
/** 등에 지는 바구니 */
export const BASKET = surface(around(0, -0.31, [[0.99, 0.105], [1.02, 0.122], [1.2, 0.15], [1.34, 0.162], [1.365, 0.166]]));

/** 겉면을 한 바퀴 도는 길. 이음매는 등 쪽에 둔다. y는 높이이거나 방향에 따른 높이다. */
export function loop(s: Surface, y: number | ((a: number) => number), lift: number, n = 28, from = Math.PI, turn = TAU): P3[] {
  return Array.from({ length: n + 1 }, (_, i) => { const a = from + (i / n) * turn; return pt(s(a, typeof y === 'number' ? y : y(a), lift)); });
}
/** 겉면에 두른 둥근 끈 */
export const cord = (s: Surface, y: number | ((a: number) => number), r: number, lift = r, n = 28) => sweep(loop(s, y, lift, n), () => r, 6, n);
/** 겉면에 두른 납작한 띠 */
export const strap = (s: Surface, y: number | ((a: number) => number), w: number, lift = 0.008, n = 28) => sweep(loop(s, y, lift, n), () => [w, 0.006], 6, n, radial);

/** 주름 골과 아래를 보는 면을 어둡게 칠한 옷감 */
export const cloth = (color: string, deep: string): Paint => shaded(color, (v, n) => {
  if (v.y > 1) return ease(v.y, 1.17, 0.99) * 0.22 + ease(n.y, -0.2, -0.9) * 0.3;
  const a = Math.atan2(v.x / 0.3, v.z / 0.2045), fold = 0.5 - (Math.sin(a * 9) + 0.4 * Math.sin(a * 18 + 1)) / 2.8;
  return fold * ease(v.y, 0.97, 0.7) * 0.6 + 0.06;
}, deep);
/** 아래를 보는 면만 살짝 어둡게 */
export const soft = (color: string, depth = 0.4): Paint => shaded(color, (_v, n) => ease(n.y, 0.2, -0.9) * depth);

/** 가슴에서 어깨로 벌어지는 V자 조각. 속옷 깃에 쓴다. */
export function vee(s: Surface, spread: number, top: number, bottom: number, lift: number): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [], rows = 5, cols = 6;
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const y = bottom + ((top - bottom) * j) / rows, p = s((i / cols - 0.5) * 2 * spread * (j / rows), y, lift);
    pos.push(p.x, p.y, p.z);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 갑옷의 비늘과 쇳조각. 1번 색만 쓰고 틈으로 안감이 비친다. */
export const SCALE: Cell = [[1, 0.05, 0.38, 0.95, 0.38, 0.95, 1, 0.05, 1], [1, 0.05, 0.38, 0.5, 0, 0.95, 0.38]];
export const PLATE: Cell = [[1, 0.07, 0.05, 0.93, 0.05, 0.93, 0.95, 0.07, 0.95]];

/** 어깨 덮개는 가슴을 따르되 팔 쪽은 팔을 조금 따라 올라간다. */
export const mantleBind: Bind = p => {
  const s = ease(Math.abs(p.x), 0.2, 0.31) * 0.45;
  return [['chest', 1 - s], [p.x > 0 ? 'upperArmL' : 'upperArmR', s]];
};

// 옷을 만들 때 함께 쓰는 색과 작은 도구
export const STRAW = '#d8c07c', REED = '#a58a4a', BONE = '#efe6cf';
/** 시대별 자락 끝의 높이. 문명이 따로 정하지 않았을 때 쓴다. */
export const HEM = [0.63, 0.59, 0.54];
export const dark = (c: string, t = 0.45) => blend(c, '#241c2a', t);
/** 결이 보이는 털가죽 */
export const fur = (c: string): Paint => shaded(c, v => 0.32 + 0.32 * Math.sin(v.x * 140 + v.y * 90) * Math.sin(v.z * 120 - v.y * 60));
/** 자락이 허리와 두 다리를 따라 움직이게 하는 묶음 */
export const SB = skirtBind(0.98);
/** 머리에 장비를 쓰지 않았을 때 두르는 띠 */
export const headband = (k: SkinKit, color: string, w = 0.017) => k.add(strap(CROWN, 1.786, w, 0.005, 24), color, 'head');
