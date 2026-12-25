import * as THREE from 'three';
import { BODY, pt } from '../heroForm';
import { blend, shaded, TORSO, type Paint, type SkinKit } from '../rig';
import { ease, lerp, surface, TAU, type Cell, type Surface } from '../sculpt';

// 이집트 차림을 만드는 파일들이 함께 쓰는 겉면과 작은 도구

/** 칸 좌표(0~1)를 겉면 위의 자리 [방향, 높이, 띄움]으로 바꾼다. */
export type At = (u: number, v: number) => [a: number, y: number, lift?: number];

/** 허리에서 곧게 떨어지는 감은 치마. 공통 자락보다 좁고 굵은 주름이 없다. */
export const KILT = surface([[0.4, 0.312, 0.224], [0.5, 0.305, 0.218], [0.6, 0.296, 0.21], [0.66, 0.288, 0.204], [0.76, 0.268, 0.19], [0.87, 0.238, 0.166], [0.97, 0.207, 0.143], [1, 0.2, 0.138]]);
/** 가발의 겉면. 투구 자리(HELM)보다 조금 안쪽이라 머리띠와 머리 장비가 그 위에 얹힌다. */
export const WIG = surface([[1.42, 0.19, 0.178, -0.0145], [1.5, 0.19, 0.186, -0.0145], [1.6, 0.191, 0.196, -0.0145], [1.7, 0.184, 0.194, -0.0145], [1.76, 0.179, 0.19, -0.0145], [1.8, 0.166, 0.177, -0.0145], [1.84, 0.141, 0.151, -0.0145], [1.88, 0.1, 0.107, -0.0145], [1.912, 0.04, 0.045, -0.0145]]);
/** 어깨에 두르는 겉옷의 겉면. 공통 덮개(MANTLE)보다 어깨가 넓고 평평해서 팔 위쪽이 비어져 나오지 않는다. */
export const SHAWL = surface([[1.16, 0.385, 0.27], [1.24, 0.385, 0.265], [1.33, 0.38, 0.25], [1.4, 0.365, 0.225], [1.44, 0.35, 0.2], [1.465, 0.31, 0.17], [1.482, 0.22, 0.135], [1.495, 0.13, 0.105]]);

/** 시대별 자락 끝의 높이 */
export const HEMS: [number, number, number] = [0.66, 0.62, 0.52];
/** 머리 장비가 없을 때 두르는 띠의 자리: [아래, 위, 띄움]. 첫불은 짧은 곱슬머리 위, 그 뒤로는 가발의 이마 위다. 투구 자리(HELM)에 맞춘다. */
export const BROW: [number, number, number][] = [[1.802, 1.824, -0.003], [1.774, 1.799, 0.004], [1.774, 1.797, 0.004]];
// 구슬과 칠에 쓰는 색: 청록, 붉은 돌, 남색, 띠의 푸른색, 조개, 청동과 밝은 청동, 금, 흰 아마포. 흰색도 눈이 부시지 않게 밝기를 0.93 아래로 둔다
export const TURQUOISE = '#2fa39a', CARNELIAN = '#b5432c', LAPIS = '#27508c', SASH = '#2f6f9e', SHELL = '#ecdfc8', BRONZE = '#c49158', BRONZE2 = '#d2a268', GOLD = '#e2b23c', WHITE = '#ebe3cb';
/** 주름 골과 겹친 자리에 쓰는 어두운 아마포 색. 그늘은 검게 죽이지 않고 누런 쪽으로 가라앉힌다. */
export const fold = (c: string, t = 0.3) => blend(c, '#94825e', t);

/** 주름의 물결. 골의 간격이 고르지 않다. n은 한 바퀴의 주름 수 */
const ripple = (a: number, n: number) => 0.5 + 0.5 * Math.cos(a * n + 1.1 * Math.sin(a * 2));
/** 주름이 깊어지는 정도. 팽팽한 허리에서는 0이고, 단에서 한 뼘 위부터는 다 깊어진다. */
const sag = (y: number, hem: number) => ease(y, 0.98, hem + 0.13);
/** 굵은 주름이 진 치마의 겉면. 팽팽한 허리에서 단(hem)으로 갈수록 주름의 등이 amp까지 솟는다. 골은 치마의 본래 겉면에 남는다. */
export const folded = (hem: number, n: number, turn = 0, amp = 0.008): Surface => (a, y, lift = 0) => KILT(a, y, lift + amp * sag(y, hem) * ripple(a + turn, n));
/** 주름진 치마의 칠. folded와 같은 값을 주면 골마다 그늘이 진다. 그늘은 단으로 갈수록 짙다. */
export const drapery = (c: string, hem: number, n: number, turn = 0, depth = 0.85): Paint =>
  shaded(c, (v, nor) => ease(nor.y, 0.2, -0.9) * 0.3 + (1 - ripple(Math.atan2(v.x / KILT(Math.PI / 2, v.y).x, v.z / KILT(0, v.y).z) + turn, n)) * sag(v.y, hem) * depth, fold(c, 0.85));

function build(pos: number[], idx?: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (idx) g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 어깨를 넘는 끈의 넓은 면이 볼 쪽. 가슴 아래에서는 몸 바깥을, 어깨 위에서는 위를 본다. */
export const outOf = (p: THREE.Vector3) => new THREE.Vector3(p.x, Math.max(0, p.y - 1.33) * 1.6, p.z).normalize();

/** 겉면 위에 깐 조각. 방향마다 높이와 띄움을 달리할 수 있다. */
export function patch(s: Surface, cols: number, rows: number, at: At): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) { const [a, y, lift] = at(i / cols, j / rows), p = s(a, y, lift); pos.push(p.x, p.y, p.z); }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a = j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
  return build(pos, idx);
}

/** 겉면 위에 깐 네모 조각들. 칸마다 색이 또렷이 갈린다. color가 null을 돌려준 칸은 비운다. */
export function tiles(s: Surface, cols: number, rows: number, at: At, color: (i: number, j: number) => string | null): THREE.BufferGeometry {
  const g = patch(s, cols, rows, at).toNonIndexed(), pos = g.getAttribute('position'), nor = g.getAttribute('normal');
  const P: number[] = [], N: number[] = [], C: number[] = [], c = new THREE.Color();
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const tone = color(i, j);
    if (!tone) continue;
    c.set(tone);
    for (let n = (j * cols + i) * 6, end = n + 6; n < end; n++) { P.push(pos.getX(n), pos.getY(n), pos.getZ(n)); N.push(nor.getX(n), nor.getY(n), nor.getZ(n)); C.push(c.r, c.g, c.b); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  return out;
}

/** 겉면의 한 줄(edge)을 따라 아래로 늘어진 세모 술. edge는 그 줄의 [방향, 높이, 띄움] */
export function fringe(s: Surface, n: number, edge: (u: number) => [number, number, number?], drop: number): THREE.BufferGeometry {
  const pos: number[] = [];
  for (let i = 0; i < n; i++) {
    const [a0, y0, l0] = edge(i / n), [a1, y1, l1] = edge((i + 1) / n);
    for (const p of [s(a0, y0, l0), s((a0 + a1) / 2, (y0 + y1) / 2 - drop, ((l0 ?? 0) + (l1 ?? 0)) / 2), s(a1, y1, l1)]) pos.push(p.x, p.y, p.z);
  }
  return build(pos);
}

/** 조각의 꼭짓점마다 자리(가로 i째, 세로 j째 줄)를 보고 색을 정한다. per는 가로 한 줄의 꼭짓점 수 */
export function tint(g: THREE.BufferGeometry, per: number, color: (i: number, j: number, out: THREE.Color) => unknown): THREE.BufferGeometry {
  const n = g.getAttribute('position').count, col = new Float32Array(n * 3), c = new THREE.Color();
  for (let i = 0; i < n; i++) { color(i % per, Math.floor(i / per), c); c.toArray(col, i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}
/** 세로 줄을 번갈아 칠해 잔주름처럼 보이게 한다. per는 가로 한 줄의 꼭짓점 수(한 바퀴를 도는 껍질은 짝수여야 이음매가 맞는다). */
export function pleat(g: THREE.BufferGeometry, per: number, light: string, deep: string): THREE.BufferGeometry {
  const a = new THREE.Color(light), b = new THREE.Color(deep);
  return tint(g, per, (i, _j, out) => out.copy(i % 2 ? b : a));
}

/** 무늬 한 조각. 점의 차례가 어느 쪽으로 돌든 바깥을 보게 맞춘다. */
export const poly = (tone: number, ...uv: number[]): number[] => {
  let area = 0;
  for (let i = 0; i < uv.length; i += 2) { const j = (i + 2) % uv.length; area += uv[i] * uv[j + 1] - uv[j] * uv[i + 1]; }
  if (area >= 0) return [tone, ...uv];
  const flip: number[] = [];
  for (let i = uv.length - 2; i >= 0; i -= 2) flip.push(uv[i], uv[i + 1]);
  return [tone, ...flip];
};
const kite = (tone: number, x: number, y0: number, y1: number, w: number, lean = 0): number[] => poly(tone, x, y0, x + lean * 0.55 + w, lerp(y0, y1, 0.52), x + lean, y1, x + lean * 0.55 - w, lerp(y0, y1, 0.52));
/** 활짝 핀 연꽃과 봉오리를 번갈아 놓은 띠. 바탕은 비워 두므로 띠 위에 얹어 쓴다. 꽃은 1번 색, 봉오리는 bud번 색 */
export const lotus = (bud: number): Cell => [kite(1, 0.27, 0.06, 0.96, 0.075), kite(1, 0.27, 0.06, 0.84, 0.06, -0.21), kite(1, 0.27, 0.06, 0.84, 0.06, 0.21), kite(bud, 0.77, 0.14, 0.9, 0.07)];
/** 물결 줄. 첫불 시대의 토기 그림에서 온 무늬다. 바탕은 비워 둔다. */
export const WAVE: Cell = [poly(1, 0, 0.18, 0.5, 0.52, 0.5, 0.84, 0, 0.5), poly(1, 0.5, 0.52, 1, 0.18, 1, 0.5, 0.5, 0.84)];
/** 아래가 둥근 비늘. 1번 색만 쓰고 틈으로 바탕이 비친다. */
export const ROUND: Cell = [poly(1, 0.06, 1, 0.06, 0.42, 0.2, 0.16, 0.5, 0.04, 0.8, 0.16, 0.94, 0.42, 0.94, 1)];
/** 징이나 구슬 하나 */
export const STUD: Cell = [poly(1, 0.5, 0.08, 0.92, 0.5, 0.5, 0.92, 0.08, 0.5)];
/** 위로 뾰족한 세모 줄. 바구니와 띠의 꾸밈에 쓴다. */
export const TOOTH: Cell = [poly(1, 0.04, 0.06, 0.96, 0.06, 0.5, 0.94)];

/** 큰길 치마 앞의 빳빳한 세모 덮개. 허리에서 좁고 아래로 넓어지며 앞으로 선다. t만큼 안으로 줄이고 out만큼 앞으로 민다. cut이 1보다 작으면 위에서부터 그만큼만 만든다. */
export function apron(hem: number, t: number, out: number, cut = 1): THREE.BufferGeometry {
  const mid = KILT(0, hem + 0.03, 0.075), heart = new THREE.Vector3(0, 0.74, mid.z * 0.8 + 0.02);
  const at = (v: THREE.Vector3, w: number) => v.lerp(heart, w * t).add(new THREE.Vector3(0, 0, out));
  const T = at(KILT(0, 0.975, 0.02), 1), low = (v: THREE.Vector3, w: number) => T.clone().lerp(at(v, w), cut);
  const M = low(mid, 0.85), L = low(KILT(0.46, hem + 0.045, 0.03), 1.15), R = low(KILT(-0.46, hem + 0.045, 0.03), 1.15);
  return build([T, R, M, T, M, L].flatMap(v => pt(v) as number[]));
}

/** 넓은 구슬 목걸이. 목에서 어깨로 퍼지고 앞뒤가 어깨보다 더 내려온다. tones는 목 쪽부터의 줄 색, front와 side는 바깥 끝의 높이 */
export function collar(k: SkinKit, tones: string[], front: number, side: number, lift: number, drop: string): void {
  const n = tones.length, low = (a: number) => lerp(side, front, Math.cos(a) ** 2);
  const dim = (c: string) => '#' + new THREE.Color(c).multiplyScalar(0.84).getHexString();
  k.add(tiles(BODY, 24, n, (u, v) => { const a = u * TAU; return [a, lerp(low(a), 1.493, v), lift - 0.022 * v * v]; }, (i, j) => ((i + j) % 2 ? tones[n - 1 - j] : dim(tones[n - 1 - j]))), null, TORSO);
  k.add(fringe(BODY, 24, u => [u * TAU, low(u * TAU), lift], 0.02), drop, TORSO);
}
