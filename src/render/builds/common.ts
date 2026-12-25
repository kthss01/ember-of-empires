import * as THREE from 'three';
import { Kit, type P3 } from '../kit';
import type { Block, BlockOpt, Site } from './types';

// 여러 문명이 함께 쓰는 건물 부품. 치수는 사람 키 1.8m에 맞춘다.
// 모든 부품은 짓는 단계를 스스로 정한다(Kit.stage): 0 터, 1 뼈대, 2 벽, 3 지붕과 마무리. 3단계 안에서는 서까래 0, 지붕면 1, 용마루와 가슴막이 2, 깃발과 소품 3.
// 깃발과 드리운 천, 천막은 Kit.cloth로 만든다: 다 지은 건물에서 바람에 움직인다(life.ts).

export const GOLD = '#e8b54a', BRONZE = '#b8823c', STRAW = '#dcbf74', SOIL = '#6f5138', ROCK = '#85827a', DARK = '#3a302a', PLANK = '#a67d50', CREAM = '#f3e6c6', NIGHT = '#241d19', IRON = '#5a5f63', WATER = '#5fa3b3', LOG = '#8a6642', ROPE = '#c9b58a', LAMP = '#ffce7a';
export const TAU = Math.PI * 2;
/** 사람 크기: 키, 문 높이와 너비, 한 층, 난간, 계단 한 단, 창턱, 걸상 */
export const MAN = { tall: 1.8, door: 2.4, doorW: 1.4, floor: 3.1, rail: 1, step: 0.2, sill: 1, seat: 0.45 };
export const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
/** 색을 밝게(l) 또는 짙게(s) 옮긴다 */
export const shade = (color: string, l: number, s = 0): string => '#' + new THREE.Color(color).offsetHSL(0, s, l).getHexString();
/** 한 재료를 가까운 세 색으로: 아래는 어둡고, 위는 밝다 */
export const tones = (color: string, spread = 0.04): [string, string, string] => [shade(color, -spread), color, shade(color, spread * 0.8)];
/** 길이 len에 bay쯤의 간격으로 놓을 자리들(가운데가 0) */
export function bays(len: number, bay = 2.4, min = 1): number[] {
  const n = Math.max(min, Math.round(len / bay));
  return Array.from({ length: n }, (_, i) => ((i + 0.5) / n - 0.5) * len);
}
/** 벽의 네 면. side는 0 앞, 1 오른쪽, 2 뒤, 3 왼쪽 */
export interface Face { len: number; x: number; z: number; ry: number; side: number }
export const faces = (w: number, d: number): Face[] => [
  { len: w, x: 0, z: d / 2, ry: 0, side: 0 }, { len: d, x: w / 2, z: 0, ry: Math.PI / 2, side: 1 },
  { len: w, x: 0, z: -d / 2, ry: Math.PI, side: 2 }, { len: d, x: -w / 2, z: 0, ry: -Math.PI / 2, side: 3 },
];
/** 면 위의 자리(면을 따라 u, 높이 y, 밖으로 out)에서 그린다. 그 안에서는 밖이 +z다. */
export function onFace(k: Kit, f: Face, u: number, y: number, out: number, make: () => void): void {
  const c = Math.cos(f.ry), s = Math.sin(f.ry);
  k.at(f.x + c * u + s * out, y, f.z - s * u + c * out, f.ry, make);
}
const V = (p: P3) => new THREE.Vector3(...p);
const geo = (v: number[]) => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3));

// ---------- 터 ----------

/** 밑변을 덮는 바닥. 흙을 다진 자리 위에 돌이나 흙을 깐다. 윗면 높이를 돌려준다. */
export function pad(c: Site, color = c.s.pave, h = 0.14, inset = 0.25): number {
  const { k, w, d } = c;
  k.stage(0);
  if (c.round) k.drum(w / 2 - 0.04, w / 2, 0.06, 12, SOIL).drum(w / 2 - inset - 0.04, w / 2 - inset, h, 12, color);
  else k.slab(w, 0.06, d, 0.3, SOIL).slab(w - inset * 2, h, d - inset * 2, 0.25, color, 0, 0, 0, 0.03);
  return h;
}
/** 앞(+z)으로 내려가는 계단. 한 단은 0.2m쯤. (x, y + h, z)가 맨 윗단의 안쪽 끝이다. 차지하는 길이를 돌려준다. */
export function steps(c: Site, w: number, h: number, color: string, x = 0, y = 0, z = 0, run = 0.3): number {
  const n = Math.max(1, Math.round(h / MAN.step));
  c.k.stage(0).flight(w, h, n * run, n, color, x, y, z);
  return n * run;
}

// ---------- 뼈대 ----------

/** 네 귀의 기둥과 그 위의 도리. 다 지으면 벽 밖으로 조금 나온 귓기둥으로 남는다. mid면 앞뒤 벽에 사이기둥도 세운다. */
export function frame(c: Site, w: number, d: number, h: number, y: number, color: string, o: { t?: number; out?: number; plate?: boolean; mid?: number } = {}): void {
  const { k } = c, t = o.t ?? 0.3, out = o.out ?? 0.06, a = w / 2 - t / 2 + out, b = d / 2 - t / 2 + out;
  k.stage(1);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.frustum(t * 1.1, t * 1.1, h, t, t, color, q * a, y, v * b);
  if (o.mid) { const n = Math.max(1, Math.round(w / o.mid)); for (let i = 1; i < n; i++) for (const v of [-1, 1]) k.frustum(t * 0.95, t * 0.95, h, t * 0.86, t * 0.86, color, -w / 2 + (i * w) / n, y, v * b); }
  if (o.plate !== false) {
    for (const v of [-1, 1]) k.box(w + out * 2, 0.2, t, color, 0, y + h - 0.2, v * b);
    for (const q of [-1, 1]) k.box(t, 0.2, d - t * 2 + out * 2, color, q * a, y + h - 0.2, 0);
  }
}

// ---------- 벽 ----------

/** 벽 몸을 n켜로 올린다. colors는 아래 켜부터의 색, lean은 꼭대기가 안으로 드는 길이 */
export function lifts(c: Site, w: number, d: number, h: number, y: number, colors: string[], lean = 0, n = 3): void {
  const { k } = c;
  k.stage(2);
  for (let i = 0; i < n; i++) {
    const p = (lean * 2 * i) / n, q = (lean * 2 * (i + 1)) / n;
    k.frustum(w - p, d - p, h / n, w - q, d - q, colors[Math.min(i, colors.length - 1)], 0, y + (h * i) / n);
  }
}
/**
 * 층마다 칸마다 창 자리를 돌며 그린다. 그리는 쪽에서는 창턱 가운데가 원점이고 밖이 +z다.
 * 창을 내지 않는 면과 층(windows, from)에서는 blind가 참이다: 넓은 벽이 비어 보이지 않게 막힌 창이나 벽감을 그린다.
 */
export function openings(c: Site, w: number, d: number, y: number, h: number, floors: number, o: BlockOpt & { bay?: number; lean?: number; sill?: number }, draw: (floor: number, last: boolean, blind: boolean) => void): void {
  const { k } = c, sh = h / floors;
  k.stage(2, 1);
  for (const f of faces(w, d)) {
    const shut = !!o.windows && !o.windows.includes(f.side);
    for (let i = 0; i < floors; i++) for (const u of bays(f.len - 0.9, o.bay ?? 2.3)) {
      if (!f.side && clear(o, u, i, 0.75)) continue;
      const yy = y + i * sh + (o.sill ?? Math.min(1.15, sh * 0.36));
      onFace(k, f, u, yy, -(o.lean ?? 0) * ((yy - y) / h), () => k.piece(() => draw(i, i === floors - 1, shut || i < (o.from ?? 0))));
    }
  }
}
/** 앞면의 (u, floor층) 자리가 문이나 비워 둔 자리(gap)에 걸리는가. pad는 문 옆으로 더 비울 너비 */
export const clear = (o: BlockOpt, u: number, floor: number, pad: number): boolean =>
  (!!o.gap && floor < (o.gap[2] ?? 1) && Math.abs(u - o.gap[0]) < o.gap[1] / 2 + pad) || (!floor && !!o.door && Math.abs(u - o.door[0]) < o.door[1] / 2 + pad);
/**
 * 다듬은 돌의 이음새: 벽 몸(w × d, y에서 h까지)을 rows켜로 나누는 가로줄과, 켜마다 엇갈리는 세로줄.
 * 벽 밖으로 조금 도드라진 어두운 줄로 그린다. lean은 꼭대기에서 면마다 안으로 든 길이, sides가 있으면 그 면에만(0 앞, 1 오른쪽, 2 뒤, 3 왼쪽) 긋는다.
 */
export function joints(c: Site, w: number, d: number, y: number, h: number, rows: number, every: number, color: string, lean = 0, sides?: number[]): void {
  const { k } = c, t = 0.04, rh = h / rows, inn = (i: number) => (lean * i) / rows;
  const lw = !sides || sides.includes(1) || sides.includes(3) ? 2 : 0, ld = !sides || sides.includes(0) || sides.includes(2) ? 2 : 0;
  k.stage(2, 1);
  for (let i = 1; i < rows; i++) k.box(lw ? w + (0.013 - inn(i)) * lw : w - 0.02, t, ld ? d + (0.013 - inn(i)) * ld : d - 0.02, color, 0, y + rh * i - t / 2); // 꾸미지 않는 쪽의 끝은 벽 끝면 안에 둔다
  for (const f of faces(w, d)) if (!sides || sides.includes(f.side)) k.piece(() => {
    const n = Math.max(1, Math.round(f.len / every)), sp = f.len / n;
    for (let i = 0; i < rows; i++) for (let j = i % 2 ? 1 : 0; j < n; j++) {
      const u = (j + (i % 2 ? 0 : 0.5)) * sp - f.len / 2;
      onFace(k, f, u, y + rh * i, 0.013, () => k.quad([-t / 2, 0, -inn(i)], [t / 2, 0, -inn(i)], [t / 2, rh, -inn(i + 1)], [-t / 2, rh, -inn(i + 1)], color));
    }
  });
}
/** 둥근 돋을새김: 벽면에 붙는 납작한 여덟모 원반(rim)과 그 안의 작은 원반(fill). 앞은 +z */
export function roundel(k: Kit, r: number, rim: string, fill: string, x: number, y: number, z: number, ry = 0): void {
  k.at(x, y, z, ry, () => k.piece(() => {
    for (const [rr, zz, col] of [[r, 0.03, rim], [r * 0.6, 0.06, fill]] as const) for (let i = 0; i < 8; i++) {
      const a = ((i + 0.5) / 8) * TAU, b = ((i + 1.5) / 8) * TAU;
      k.tri([0, 0, zz], [Math.cos(a) * rr, Math.sin(a) * rr, zz], [Math.cos(b) * rr, Math.sin(b) * rr, zz], col);
    }
  }));
}
/** 꼭짓점 좌표 묶음(세모마다 수 아홉)을 한 덩이로 더한다. 문명 파일이 제 모양을 만들 때 쓴다. */
export const mesh = (k: Kit, v: number[], color: string, glow = false): Kit => k.add(geo(v), color, glow);
/**
 * 세워 놓은 판: 옆모습([x, y]. 볼록하고, 앞(+z)에서 보아 시계 반대로 돈다)을 z로 두께 t만큼 밀어 낸 덩어리.
 * 둘레와 앞뒤 면을 만든다. 끝 점에서 첫 점으로 돌아가는 변(밑면)은 만들지 않는다. caps가 false면 둘레만 만든다(둥근 지붕의 면).
 */
export function plate(k: Kit, pts: [number, number][], t: number, color: string, x = 0, y = 0, z = 0, ry = 0, caps = true): void {
  const v: number[] = [], a = t / 2, n = pts.length;
  for (let i = 0; i < n - 1; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[i + 1]; v.push(x0, y0, a, x0, y0, -a, x1, y1, -a, x0, y0, a, x1, y1, -a, x1, y1, a); }
  if (caps) for (let i = 1; i < n - 1; i++) { const [x0, y0] = pts[0], [x1, y1] = pts[i], [x2, y2] = pts[i + 1]; v.push(x0, y0, a, x1, y1, a, x2, y2, a, x0, y0, -a, x2, y2, -a, x1, y1, -a); }
  k.add(geo(v).rotateY(ry).translate(x, y, z), color);
}
/**
 * 기운 벽면에 붙는 네모 한 장. 면 위의 자리(onFace 안. 밖이 +z)에서 x0~x1, y0~y1을 덮는다.
 * 벽은 높이 1마다 slope만큼 안으로 들고(음수면 밖으로 휜다), out만큼 벽에서 띄운다.
 */
export const onLean = (k: Kit, slope: number, x0: number, x1: number, y0: number, y1: number, out: number, color: string, glow = false): Kit =>
  k.quad([x0, y0, out - slope * y0], [x1, y0, out - slope * y0], [x1, y1, out - slope * y1], [x0, y1, out - slope * y1], color, glow);
/** 문: 문설주 둘과 인방, 문짝. (x, y, z)는 문턱 가운데이고 앞은 +z. glow면 안의 불빛이 문틈으로 샌다. */
export function door(c: Site, x: number, y: number, z: number, w: number, h: number, jamb: string, leaf: string, o: { ry?: number; t?: number; bar?: string; glow?: boolean; open?: boolean } = {}): void {
  const { k } = c, t = o.t ?? 0.2;
  k.stage(2).at(x, y, z, o.ry ?? 0, () => k.piece(() => {
    for (const q of [-1, 1]) k.box(t, h, 0.26, jamb, q * (w / 2 + t / 2), 0, 0);
    k.box(w + t * 2 + 0.24, t, 0.32, jamb, 0, h, 0);
    if (o.open) { // 열린 문: 어두운 안과 옆으로 젖힌 문짝
      k.box(w, h, 0.06, NIGHT, 0, 0, 0.02);
      for (const q of [-1, 1]) k.box(0.07, h * 0.96, w * 0.46, leaf, q * (w / 2 - 0.04), 0, 0.13 + w * 0.23);
    } else {
      k.box(w, h, 0.08, leaf, 0, 0, 0.05);
      if (o.bar) for (const v of [0.26, 0.72]) k.box(w * 0.92, 0.09, 0.03, o.bar, 0, h * v, 0.1);
    }
    if (o.glow) k.add(new THREE.PlaneGeometry(w * 0.16, h * 0.8).translate(0, h * 0.46, 0.1), '#ffb45e', true);
  }));
}

// ---------- 지붕 ----------

/**
 * 지붕의 한 면: 처마 왼쪽 p0, 처마 오른쪽 p1, 마루 오른쪽 p2, 마루 왼쪽 p3(밖에서 보아 시계 반대. 세모면 p2와 p3가 같다).
 * rib가 있으면 물매를 따라 every 간격으로 골(기와등, 누름대)을 올린다.
 */
export function slope(k: Kit, p0: P3, p1: P3, p2: P3, p3: P3, color: string, rib?: { color: string; every: number; t?: number }, under?: string): void {
  k.piece(() => {
    const a = V(p0), b = V(p1), e = V(p2), f = V(p3), R = e.distanceTo(f) / 2;
    if (R < 1e-4) k.tri(p0, p1, p2, color); else k.quad(p0, p1, p2, p3, color);
    const u = b.clone().sub(a), E = u.length() / 2, m = a.clone().add(b).multiplyScalar(0.5), v = e.clone().add(f).multiplyScalar(0.5).sub(m), L = v.length();
    u.normalize(); v.normalize();
    const n = u.clone().cross(v);
    if (under) { // 아래에서 올려다보이는 안쪽 면
      const dn = (p: THREE.Vector3): P3 => [p.x - n.x * 0.07, p.y - n.y * 0.07, p.z - n.z * 0.07];
      if (R < 1e-4) k.tri(dn(b), dn(a), dn(e), under); else k.quad(dn(b), dn(a), dn(f), dn(e), under);
    }
    if (!rib) return;
    const t = rib.t ?? 0.09, count = Math.max(1, Math.round((E * 2) / rib.every)), out: number[] = [];
    const put = (...ps: THREE.Vector3[]) => { for (const i of [0, 1, 2, 0, 2, 3]) out.push(ps[i].x, ps[i].y, ps[i].z); };
    for (let i = 0; i < count; i++) {
      const s = ((i + 0.5) / count) * 2 * E - E, len = Math.abs(s) <= R ? L : (L * (E - Math.abs(s))) / (E - R);
      if (len < 0.4) continue;
      const A = m.clone().addScaledVector(u, s), B = A.clone().addScaledVector(v, len), A2 = A.clone().addScaledVector(n, t), B2 = B.clone().addScaledVector(n, t);
      put(A.clone().addScaledVector(u, -t), A2, B2, B.clone().addScaledVector(u, -t));
      put(A.clone().addScaledVector(u, t), B.clone().addScaledVector(u, t), B2, A2);
    }
    if (out.length) k.add(geo(out), rib.color);
  });
}
/** 지붕의 색과 꾸밈: 면, 처마널과 골, 박공널과 마룻대. every가 있으면 그 간격으로 골을 올리고, end가 있으면 박공벽을 그 색으로 막는다. */
export interface RoofLook { tone: string; tone2: string; board: string; every?: number; cap?: string; end?: string; t?: number }
/**
 * 맞배지붕. 용마루는 x로 뻗는다. over는 처마(z 쪽), verge는 박공 쪽(x 쪽)으로 내미는 길이.
 * 박공널과 처마널(서까래) → 지붕 두 면 → 용마루의 차례로 선다.
 */
export function gable(c: Site, w: number, d: number, y: number, rise: number, over: number, verge: number, look: RoofLook): void {
  const { k } = c, W = w / 2 + verge, D = d / 2 + over, e = y + 0.06, r = y + rise, rib = look.every ? { color: look.tone2, every: look.every, t: look.t } : undefined;
  if (look.end) { const a = w / 2, b = d / 2, t = r - 0.06; k.stage(2, 2).tri([a, y, b], [a, y, -b], [a, t, 0], look.end).tri([-a, y, -b], [-a, y, b], [-a, t, 0], look.end); }
  k.stage(3, 0).box(W * 2, 0.1, D * 2, look.tone2, 0, y - 0.05);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * W, e - 0.03, v * D], [q * W, r - 0.05, 0], 0.14, look.board);
  k.stage(3, 1);
  slope(k, [-W, e, D], [W, e, D], [W, r, 0], [-W, r, 0], look.tone, rib, look.tone2);
  slope(k, [W, e, -D], [-W, e, -D], [-W, r, 0], [W, r, 0], look.tone, rib, look.tone2);
  k.stage(3, 2).box(W * 2 + 0.08, 0.13, 0.28, look.cap ?? look.tone2, 0, r - 0.07);
}
/** 우진각지붕(네 면이 모두 내려오는 지붕). 용마루는 x로 뻗고 길이는 ridge. 추녀마루 → 네 면 → 용마루의 차례로 선다. */
export function hip(c: Site, w: number, d: number, y: number, rise: number, over: number, ridge: number, look: RoofLook): void {
  const { k } = c, W = w / 2 + over, D = d / 2 + over, R = Math.max(0, ridge / 2), e = y + 0.06, r = y + rise, rib = look.every ? { color: look.tone2, every: look.every, t: look.t } : undefined;
  k.stage(3, 0).box(W * 2, 0.1, D * 2, look.tone2, 0, y - 0.05);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * W, e - 0.02, v * D], [q * R, r - 0.02, 0], 0.14, look.board);
  k.stage(3, 1);
  slope(k, [-W, e, D], [W, e, D], [R, r, 0], [-R, r, 0], look.tone, rib, look.tone2);
  slope(k, [W, e, -D], [-W, e, -D], [-R, r, 0], [R, r, 0], look.tone, rib, look.tone2);
  slope(k, [W, e, D], [W, e, -D], [R, r, 0], [R, r, 0], look.tone, rib, look.tone2);
  slope(k, [-W, e, -D], [-W, e, D], [-R, r, 0], [-R, r, 0], look.tone, rib, look.tone2);
  k.stage(3, 2);
  if (R > 0.05) k.box(R * 2 + 0.3, 0.13, 0.28, look.cap ?? look.tone2, 0, r - 0.07); else k.bead(0.2, look.cap ?? look.tone2, 0, r + 0.05, 0);
}
/**
 * 둥근(또는 타원) 이엉 지붕: 서까래 장대 → 아래 겹 → 위 겹. cross가 있으면 꼭대기에 엇건 나무가 나온다.
 * ridge가 있으면 꼭대기가 한 점이 아니라 x로 뻗은 마루(그 길이)로 모이고, 엇건 나무가 마루를 따라 줄지어 선다.
 */
export function thatch(c: Site, rx: number, rz: number, y: number, rise: number, tone: string, tone2: string, cross?: string, seg = 12, ridge = 0): void {
  const { k } = c;
  if (ridge > 0.5) {
    const R = Math.min(ridge / 2, rx - 0.6), top = y + rise;
    const ring = (f: number, yy: number): P3[] => Array.from({ length: seg }, (_, i): P3 => { const a = ((i + 0.5) / seg) * TAU; return [Math.sin(a) * (R + (rx - R) * f), yy, Math.cos(a) * rz * f]; });
    const loft = (lo: P3[], hi: P3[], color: string): void => { const v: number[] = []; for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; v.push(...lo[i], ...lo[j], ...hi[j], ...lo[i], ...hi[j], ...hi[i]); } mesh(k, v, color); };
    k.stage(3, 0);
    for (let i = 0; i < 6; i++) { const a = ((i + 0.5) / 6) * TAU, x = Math.sin(a), z = Math.cos(a); k.beam([x * rx * 0.96, y, z * rz * 0.96], [x * R, top, 0], 0.1, cross ?? tone2); }
    k.stage(3, 1); loft(ring(1, y), ring(0.6, y + rise * 0.52), tone2);
    loft(ring(0.68, y + rise * 0.36), ring(0, top), tone);
    if (cross) { k.stage(3, 2); for (const u of bays(R * 2 + 0.5, 1.7, 2)) k.piece(() => { for (const v of [-1, 1]) k.beam([u, top - 0.62, v * 0.5], [u, top + 0.36, -v * 0.3], 0.1, cross); }); }
    return;
  }
  k.stage(3, 0);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.5, x = Math.sin(a), z = Math.cos(a); k.beam([x * rx * 0.96, y, z * rz * 0.96], [-x * rx * 0.07, y + rise + (cross ? 0.35 : 0), -z * rz * 0.07], 0.1, cross ?? tone2); }
  k.stage(3, 1).drum(0.6, 1, rise * 0.52, seg, tone2, 0, y, 0, false, rx, rz);
  k.drum(0.07, 0.68, rise * 0.64, seg, tone, 0, y + rise * 0.36, 0, true, rx, rz);
}
/** 평지붕: 벽 밖으로 끝이 나온 들보 → 지붕 바닥 → 가슴막이. rail은 가슴막이 높이(0이면 없다). 올라선 바닥 높이를 돌려준다. */
export function flat(c: Site, w: number, d: number, y: number, o: { slab: string; wall: string; cap?: string; rail?: number; beam?: string; t?: number }): number {
  const { k } = c, t = o.t ?? 0.24, rail = o.rail ?? 0.6;
  k.stage(3, 0);
  if (o.beam) for (const u of bays(w - 0.7, 1.5)) k.box(0.18, 0.18, d + 0.36, o.beam, u, y - 0.34, 0);
  k.stage(3, 1).box(w + 0.08, 0.14, d + 0.08, o.slab, 0, y - 0.02);
  if (rail > 0) {
    k.stage(3, 2);
    for (const v of [-1, 1]) k.box(w + 0.08, rail, t, o.wall, 0, y + 0.12, v * (d / 2 - t / 2 + 0.04));
    for (const q of [-1, 1]) k.box(t, rail, d - t * 2 + 0.08, o.wall, q * (w / 2 - t / 2 + 0.04), y + 0.12, 0);
    if (o.cap) k.box(w + 0.2, 0.09, d + 0.2, o.cap, 0, y + 0.12 + rail - 0.02);
  }
  return y + 0.12;
}

// ---------- 곁들이 ----------

/** 난간(높이 1m쯤): 동자기둥과 위아래 가로대. 길이 len으로 x를 따라 놓인다. */
export function rail(k: Kit, len: number, color: string, x = 0, y = 0, z = 0, ry = 0, h = MAN.rail): void {
  k.at(x, y, z, ry, () => k.piece(() => {
    for (const u of bays(len, 1.3, 2)) k.box(0.1, h, 0.1, color, u, 0, 0);
    k.box(len, 0.09, 0.12, color, 0, h - 0.09, 0).box(len, 0.06, 0.06, color, 0, h * 0.45, 0);
  }));
}
/** 울타리: 말뚝과 가로대 둘. a에서 b까지 */
export function fence(k: Kit, a: [number, number], b: [number, number], y: number, color: string, h = 1.1, every = 1.6): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz), n = Math.max(1, Math.round(len / every));
  k.piece(() => {
    for (let i = 0; i <= n; i++) k.frustum(0.13, 0.13, h, 0.1, 0.1, color, a[0] + (dx * i) / n, y, a[1] + (dz * i) / n);
    for (const v of [0.42, 0.82]) k.beam([a[0], y + h * v, a[1]], [b[0], y + h * v, b[1]], 0.07, color);
  });
}
/** 불 그릇: 받침과 그릇, 불꽃. s가 1이면 그릇 높이가 1m쯤이다. */
export function fire(c: Site, x: number, y: number, z: number, s = 1): void {
  const { k } = c;
  k.stage(3, 3).piece(() => k.drum(0.12 * s, 0.24 * s, 0.7 * s, 6, c.s.base, x, y, z, false).drum(0.42 * s, 0.2 * s, 0.26 * s, 8, DARK, x, y + 0.7 * s, z));
  k.flame(x, y + 0.9 * s, z, 0.9 * s);
}
/** 깃대와 진영 색 깃발. 가만히 그릴 때 천은 x+ 쪽으로 뻗고, 다 지은 건물에서는 바람 부는 쪽으로 돌아 나부낀다. */
export function banner(c: Site, x: number, y: number, z: number, h: number, w = 1.3): void {
  const { k } = c, ch = Math.min(1.5, h * 0.3);
  k.stage(3, 3).piece(() => { k.drum(0.05, 0.08, h, 6, c.s.frame, x, y, z).bead(0.11, GOLD, x, y + h + 0.06, z).cloth([x + 0.05, y + h * 0.66 + ch, z], [0, -ch, 0], [w, 0, 0], c.cloth, 'fly'); });
}
/** 가로대에 드리운 세로로 긴 깃발. 장대는 (x, z)에 서고 천은 앞(+z)을 본다. */
export function standard(c: Site, x: number, y: number, z: number, h: number, w = 0.9, ry = 0): void {
  const { k } = c, ch = Math.min(3, h * 0.36);
  k.stage(3, 3).at(x, y, z, ry, () => k.piece(() => {
    k.drum(0.05, 0.08, h, 6, c.s.frame).box(w + 0.3, 0.08, 0.08, c.s.frame, 0, h - 0.3, 0).bead(0.11, GOLD, 0, h + 0.06, 0);
    k.cloth([-w / 2, h - 0.3, 0.075], [w, 0, 0], [0, -ch, 0], [c.cloth, c.s.trim, c.cloth], 'wall', 1, [0.8, 0.9]); // 장대 앞에 드리워 앞으로만 들썩인다(뒤로 가면 장대를 뚫는다)
  }));
}
/** 벽에 드리운 진영 색 천. 밖은 +z. free면 뒤에 벽이 없는 자리(문틀 아래)라 앞뒤로 흔들린다. */
export function drape(c: Site, x: number, y: number, z: number, w: number, h: number, ry = 0, free = false): void {
  const { k } = c;
  k.stage(3, 3).at(x, y, z, ry, () => k.piece(() => k.box(w + 0.16, 0.08, 0.1, c.s.frame, 0, h, 0.04).cloth([-w / 2, h, 0.066], [w, 0, 0], [0, -h, 0], [c.cloth, c.s.trim, c.cloth], free ? 'hang' : 'wall', 1, [0.78, 0.9])));
}
/**
 * 천막 차양: 뒤(벽 쪽)가 높고 앞이 낮은 천과 앞 기둥 둘. (x, y, z)는 벽에 붙는 쪽의 바닥 가운데.
 * soft가 false면 천이 아니라 지붕이다(이엉, 널, 갈대 자리): 바람에 움직이지 않는다.
 */
export function awning(c: Site, x: number, y: number, z: number, w: number, depth: number, h: number, cloth: string, ry = 0, soft = true): void {
  const { k } = c;
  k.stage(3, 2).at(x, y, z, ry, () => k.piece(() => {
    for (const q of [-1, 1]) k.frustum(0.12, 0.12, h - 0.5, 0.09, 0.09, c.s.frame, q * (w / 2 - 0.1), 0, depth - 0.1);
    if (soft) { k.cloth([-w / 2, h, 0], [w, 0, 0], [0, -0.5, depth], cloth, 'tent').cloth([-w / 2, h - 0.5, depth], [w, 0, 0], [0, -0.22, 0], shade(cloth, -0.05), 'hang', 2); return; }
    k.quad([-w / 2, h - 0.5, depth], [w / 2, h - 0.5, depth], [w / 2, h, 0], [-w / 2, h, 0], cloth).quad([w / 2, h - 0.5, depth], [-w / 2, h - 0.5, depth], [-w / 2, h - 0.04, 0], [w / 2, h - 0.04, 0], shade(cloth, -0.08));
    k.box(w, 0.22, 0.04, shade(cloth, -0.05), 0, h - 0.72, depth);
  }));
}
/** 빨랫줄: 장대 둘 사이의 줄에 넌 빨래. (x, z)는 줄의 가운데이고, 줄은 x를 따라 길이 len으로 놓인다. 살림집의 표시다. */
export function laundry(c: Site, x: number, y: number, z: number, len: number, ry = 0, h = 1.95): void {
  const { k } = c, tones = [CREAM, c.cloth, '#d9c9a6', shade(c.cloth, 0.16)], n = Math.max(2, Math.round((len - 0.3) / 0.66)), step = (len - 0.3) / n;
  k.stage(3, 3).at(x, y, z, ry, () => k.piece(() => {
    for (const q of [-1, 1]) k.frustum(0.1, 0.1, h + 0.12, 0.06, 0.06, c.s.frame, (q * len) / 2, 0, 0);
    k.beam([-len / 2, h, 0], [len / 2, h, 0], 0.03, ROPE);
    for (let i = 0; i < n; i++) k.cloth([-len / 2 + 0.2 + step * i, h, 0], [step - 0.12, 0, 0], [0, -(0.7 + ((i * 7) % 3) * 0.22), 0], tones[i % tones.length], 'hang', 1.2);
  }));
}
/** 걸상: 널 하나와 다리 둘. 앉는 높이 0.45m */
export function bench(k: Kit, x: number, y: number, z: number, len = 1.5, ry = 0, color = PLANK): void {
  k.at(x, y, z, ry, () => k.piece(() => { k.box(len, 0.08, 0.36, color, 0, MAN.seat - 0.08, 0); for (const q of [-1, 1]) k.box(0.1, MAN.seat - 0.08, 0.3, shade(color, -0.06), q * (len / 2 - 0.2), 0, 0); }));
}
/** 나무 상자(0.7m쯤) */
export function crate(k: Kit, x: number, y: number, z: number, s = 0.7, ry = 0, color = '#b9864c'): void {
  k.piece(() => k.box(s, s, s, color, x, y, z, ry).box(s * 1.06, s * 0.14, s * 1.06, shade(color, -0.1), x, y + s * 0.62, z, ry));
}
/** 통(높이 0.9m쯤) */
export function barrel(k: Kit, x: number, y: number, z: number, s = 1, color = '#9a6f42'): void {
  k.piece(() => k.drum(0.3 * s, 0.34 * s, 0.9 * s, 8, color, x, y, z).drum(0.36 * s, 0.36 * s, 0.08 * s, 8, IRON, x, y + 0.56 * s, z, false));
}
/** 곡식 자루 */
export function sack(k: Kit, x: number, y: number, z: number, s = 1, color = '#d9c08c'): void {
  k.bead(0.34 * s, color, x, y + 0.26 * s, z, 0.85);
}
/** 짚더미 */
export function hay(k: Kit, x: number, y: number, z: number, s = 1): void {
  k.piece(() => k.drum(0.45 * s, 0.7 * s, 0.7 * s, 7, STRAW, x, y, z, false).drum(0.08 * s, 0.45 * s, 0.45 * s, 7, shade(STRAW, 0.04), x, y + 0.7 * s, z));
}
/** 통나무 더미: 길이 len의 통나무 n개를 세모로 쌓는다. 통나무는 x를 따라 눕는다. */
export function logs(k: Kit, x: number, y: number, z: number, len = 2, n = 3, ry = 0, color = LOG): void {
  k.at(x, y, z, ry, () => k.piece(() => {
    const r = 0.17;
    for (let i = 0, j = 0, row = Math.ceil((Math.sqrt(8 * n + 1) - 1) / 2); i < n; row--, j++) {
      const count = Math.min(row, n - i);
      for (let q = 0; q < count; q++, i++) k.add(new THREE.CylinderGeometry(r, r, len, 5).rotateZ(Math.PI / 2).translate(0, r + j * r * 1.75, (q - (count - 1) / 2) * r * 2.05), i % 2 ? color : shade(color, 0.05));
    }
  }));
}
/** 쌓아 둔 자재 한 덩이의 크기(너비, 높이, 길이)와 색. 공사터의 자재 더미(buildings.ts의 HEAP)와 같은 값이라 같은 물건으로 보인다. */
const STACKS = { stone: [0.5, 0.36, 0.44, '#9b978d'], plank: [0.6, 0.09, 1.3, '#c9a064'], brick: [0.56, 0.3, 0.4, '#b8623a'] } as const;
/** 자재 더미: 돌과 벽돌은 위로 갈수록 한 덩이씩 줄여 쌓고, 널은 n장씩 나란히 rows켜를 쌓는다. 덩이는 x를 따라 늘어선다. */
export function stack(k: Kit, kind: keyof typeof STACKS, x: number, y: number, z: number, n = 3, rows = 2, ry = 0): void {
  const [w, h, l, color] = STACKS[kind];
  k.at(x, y, z, ry, () => k.piece(() => {
    for (let j = 0, i = 0; j < rows; j++) {
      const count = kind === 'plank' ? n : n - j;
      for (let q = 0; q < count; q++, i++) k.box(w * 0.95, h * 0.94, l * (1 - ((i * 3) % 4) * 0.03), i % 2 ? color : shade(color, 0.045), (q - (count - 1) / 2) * w * 1.03, j * h, ((i * 5) % 3) * 0.04 - 0.04);
    }
  }));
}
/** 수레바퀴. 축이 x를 따른다. */
export function wheel(k: Kit, x: number, y: number, z: number, r: number, color: string, ry = 0): void {
  k.at(x, y, z, ry, () => k.piece(() => {
    k.add(new THREE.CylinderGeometry(r, r, 0.12, 10, 1, true).rotateZ(Math.PI / 2), color);
    for (let i = 0; i < 3; i++) k.add(new THREE.BoxGeometry(0.09, r * 1.96, 0.09).rotateX((i / 3) * Math.PI), shade(color, 0.06));
    k.add(new THREE.CylinderGeometry(r * 0.2, r * 0.2, 0.22, 6).rotateZ(Math.PI / 2), shade(color, -0.08));
  }));
}
/** 허수아비 꼴의 훈련 인형(키 1.8m) */
export function dummy(k: Kit, x: number, y: number, z: number, post: string, cloth: string, ry = 0): void {
  k.at(x, y, z, ry, () => k.piece(() => {
    k.frustum(0.16, 0.16, 1.5, 0.12, 0.12, post).box(1.3, 0.1, 0.1, post, 0, 1.3, 0);
    k.drum(0.26, 0.3, 0.75, 6, STRAW, 0, 0.72, 0).bead(0.2, STRAW, 0, 1.7, 0).box(0.5, 0.36, 0.05, cloth, 0, 0.9, 0.27);
  }));
}
/** 위층 둘레에 두르는 낮은 지붕: 바깥 처마(w × d에서 over만큼 내민다)에서 안쪽 벽(iw × id)까지 오른다. */
export function skirt(c: Site, w: number, d: number, y: number, rise: number, over: number, iw: number, id: number, look: RoofLook): void {
  const { k } = c, W = w / 2 + over, D = d / 2 + over, a = iw / 2, b = id / 2, e = y + 0.06, r = y + rise, rib = look.every ? { color: look.tone2, every: look.every, t: look.t } : undefined;
  k.stage(3, 0).box(W * 2, 0.1, D * 2, look.tone2, 0, y - 0.05);
  k.stage(3, 1);
  slope(k, [-W, e, D], [W, e, D], [a, r, b], [-a, r, b], look.tone, rib, look.tone2);
  slope(k, [W, e, -D], [-W, e, -D], [-a, r, -b], [a, r, -b], look.tone, rib, look.tone2);
  slope(k, [W, e, D], [W, e, -D], [a, r, -b], [a, r, b], look.tone, rib, look.tone2);
  slope(k, [-W, e, -D], [-W, e, D], [-a, r, b], [-a, r, -b], look.tone, rib, look.tone2);
}
/** 사다리: 세로대 둘과 디딤대. a에서 b까지 */
export function ladder(k: Kit, a: P3, b: P3, color: string, width = 0.55): void {
  const A = V(a), B = V(b), dir = B.clone().sub(A), len = dir.length(), side = new THREE.Vector3(0, 1, 0).cross(dir).normalize().multiplyScalar(width / 2), n = Math.max(2, Math.round(len / 0.5)), out: number[] = [];
  if (side.lengthSq() < 1e-6) side.set(width / 2, 0, 0);
  k.piece(() => {
    for (const q of [-1, 1]) k.beam(A.clone().addScaledVector(side, q).toArray() as P3, B.clone().addScaledVector(side, q).toArray() as P3, 0.08, color);
    const up = dir.clone().normalize().multiplyScalar(0.04);
    for (let i = 1; i < n; i++) {
      const p = A.clone().addScaledVector(dir, i / n), l = p.clone().sub(side), r = p.clone().add(side), q = [l.clone().sub(up), r.clone().sub(up), r.clone().add(up), l.clone().add(up)];
      for (const j of [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]) out.push(q[j].x, q[j].y, q[j].z);
    }
    k.add(geo(out), color);
  });
}
/** 나무 망루의 몸: 벌어진 다리 넷과 층마다의 도리(뼈대) → 층마다의 가새와 사다리(벽 차례) → 마루. 올라선 자리의 높이와 너비를 돌려준다. */
export function timberTower(c: Site, w: number, y: number, top: number, leg: string, brace: string, taper = 0.72, t = 0.26): { y: number; w: number } {
  const { k } = c, h = top - y, a = Math.max(0.14, w / 2 - t / 2 - 0.22), b = a * taper, tiers = Math.max(2, Math.round(h / 3.4)), dw = Math.min(b * 2 + 1, Math.max(w, b * 2 + t));
  const at = (i: number) => a + ((b - a) * i) / tiers, yy = (i: number) => y + (h * i) / tiers;
  k.stage(1);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * a, y, v * a], [q * b, top, v * b], t, leg);
  for (let i = 1; i <= tiers; i++) k.piece(() => { const r = at(i); for (const v of [-1, 1]) k.box(r * 2 + t, t * 0.6, t * 0.6, leg, 0, yy(i) - t * 0.6, v * r).box(t * 0.6, t * 0.6, r * 2 + t, leg, v * r, yy(i) - t * 0.6, 0); });
  k.stage(2);
  for (let i = 0; i < tiers; i++) k.piece(() => {
    const r0 = at(i), r1 = at(i + 1), y0 = yy(i) + 0.1, y1 = yy(i + 1) - 0.2, s = i % 2 ? -1 : 1;
    for (const v of [-1, 1]) k.beam([-s * v * r0, y0, v * r0], [s * v * r1, y1, v * r1], t * 0.45, brace).beam([v * r0, y0, s * v * r0], [v * r1, y1, -s * v * r1], t * 0.45, brace);
  });
  ladder(k, [a * 0.3, y, a + 0.16], [a * 0.3, top, b + 0.16], brace);
  k.stage(3, 0).box(dw, 0.18, dw, leg, 0, top - 0.18);
  return { y: top, w: dw };
}
/** 돌 망대의 몸: 귓돌(뼈대) → 세 켜의 벽 → 띠와 살창. lean은 꼭대기가 안으로 드는 길이. 올라선 자리의 높이와 너비를 돌려준다. */
export function stoneTower(c: Site, w: number, y: number, top: number, colors: string[], quoin: string, band: string, lean = (top - y) * 0.03): { y: number; w: number } {
  const { k } = c, h = top - y, tw = w - lean * 2;
  k.stage(1);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * (w / 2 - 0.224), y, v * (w / 2 - 0.224)], [q * (tw / 2 - 0.224), top, v * (tw / 2 - 0.224)], 0.46, quoin); // 귓돌은 몸보다 6mm 내민다(같은 평면이면 깜박인다). 이음새 줄(13mm)보다는 안쪽이다.
  lifts(c, w, w, h, y, colors, lean);
  k.stage(2);
  for (const i of [1, 2]) { const ww = w - (lean * 2 * i) / 3 + 0.14; k.box(ww, 0.16, ww, band, 0, y + (h * i) / 3 - 0.08); }
  k.stage(2, 1);
  for (const f of faces(w, w)) for (const i of [1, 2]) { const yy = y + (h * (i + 0.35)) / 3; onFace(k, f, 0, yy, 0.03 - lean * ((yy - y) / h), () => k.quad([-0.12, 0, 0], [0.12, 0, 0], [0.12, 1.2, 0], [-0.12, 1.2, 0], NIGHT)); }
  return { y: top, w: tw };
}
/** 총안이 있는 가슴막이: 낮은 벽(1m쯤) 위에 이(높이 0.8m쯤)를 세운다. 길이 len(x 방향), 두께 t인 벽의 바깥쪽(+z)에 붙는다. 꼭대기 높이를 돌려준다. */
export function merlons(c: Site, len: number, t: number, y: number, wall: string, o: { cap?: string; low?: number; high?: number; every?: number; md?: number; fill?: number } = {}): number {
  const { k } = c, low = o.low ?? 1, high = o.high ?? 0.8, md = Math.min(o.md ?? 0.4, t), z = (t - md) / 2, n = Math.max(1, Math.round(len / (o.every ?? 1.9)));
  k.stage(3, 2).piece(() => {
    k.box(len, low, md, wall, 0, y, z);
    for (let i = 0; i < n; i++) k.box((len / n) * (o.fill ?? 0.55), high, md, wall, ((i + 0.5) / n - 0.5) * len, y + low, z);
    if (o.cap) for (let i = 0; i < n; i++) k.box((len / n) * (o.fill ?? 0.55) + 0.1, 0.1, md + 0.1, o.cap, ((i + 0.5) / n - 0.5) * len, y + low + high - 0.02, z);
  });
  return y + low + high + (o.cap ? 0.08 : 0);
}
/** 네모 마루(w × d)의 네 변에 두께 t의 가슴막이를 두른다. make는 길이 len의 가슴막이를 x를 따라 그린다(밖은 +z). */
export function around(c: Site, w: number, d: number, t: number, make: (len: number, side: number) => void): void {
  for (const f of faces(w, d)) onFace(c.k, f, 0, 0, -t / 2, () => make(f.len, f.side));
}
/**
 * 아치로 뚫린 벽: 너비 pw, 높이 ph의 네모 구멍 위쪽을 아치(솟음 rise)로 막고 그 위에 above만큼 벽을 올린다. 두께 t, 앞은 +z.
 * ring이 있으면 아치 둘레에 쐐기돌 띠를 두른다. stage는 짓는 차례(없으면 벽). 꼭대기 높이를 돌려준다.
 */
export function archWall(c: Site, pw: number, ph: number, t: number, y: number, rise: number, color: string, above = 0.9, ring?: string, stage = 2): number {
  const { k } = c, n = 8, a = pw / 2, spring = y + ph - rise, v: number[] = [], zs = [t / 2, -t / 2];
  const P = (i: number, grow = 0): [number, number] => [-Math.cos((i / n) * Math.PI) * (a + grow), spring + Math.sin((i / n) * Math.PI) * (rise + grow)];
  k.stage(stage).piece(() => {
    if (above > 0) k.box(pw + 0.02, above, t, color, 0, y + ph);
    for (let i = 0; i < n; i++) { // 아치와 네모 사이를 메우는 벽(앞뒤)과 아치 안쪽 면
      const [x0, y0] = P(i), [x1, y1] = P(i + 1), cx = i < n / 2 ? -a : a, cy = y + ph;
      v.push(x0, y0, zs[0], x1, y1, zs[0], cx, cy, zs[0], x1, y1, zs[1], x0, y0, zs[1], cx, cy, zs[1]);
      v.push(x0, y0, zs[1], x1, y1, zs[1], x1, y1, zs[0], x0, y0, zs[1], x1, y1, zs[0], x0, y0, zs[0]);
    }
    k.add(geo(v), color);
    if (ring) { // 쐐기돌 띠: 앞뒤 면에 조금 도드라지게
      const r: number[] = [];
      for (let i = 0; i < n; i++) for (const z of [t / 2 + 0.05, -t / 2 - 0.05]) {
        const [x0, y0] = P(i), [x1, y1] = P(i + 1), [u0, w0] = P(i, 0.36), [u1, w1] = P(i + 1, 0.36);
        if (z > 0) r.push(x0, y0, z, x1, y1, z, u1, w1, z, x0, y0, z, u1, w1, z, u0, w0, z); else r.push(x1, y1, z, x0, y0, z, u0, w0, z, x1, y1, z, u0, w0, z, u1, w1, z);
      }
      k.add(geo(r), ring);
    }
  });
  return y + ph + above;
}
/** 담 한 줄: (x0, z0)에서 (x1, z1)까지, 세 켜로 오른다. cap이 있으면 위에 덮개돌을 얹는다. */
export function fenceWall(c: Site, x0: number, z0: number, x1: number, z1: number, y: number, h: number, t: number, colors: string[], cap?: string): void {
  const { k } = c, dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
  k.at((x0 + x1) / 2, y, (z0 + z1) / 2, Math.atan2(-dz, dx), () => {
    k.stage(2);
    for (let i = 0; i < 3; i++) k.box(len, h / 3, t, colors[Math.min(i, colors.length - 1)], 0, (h * i) / 3, 0);
    if (cap) k.stage(3, 2).box(len + 0.06, 0.1, t + 0.14, cap, 0, h, 0);
  });
}
/** 비탈: 앞(+z)으로 내려가는 경사로. (x, y + h, z)가 높은 쪽 끝이다. */
export function ramp(k: Kit, w: number, h: number, run: number, color: string, x = 0, y = 0, z = 0): void {
  const a = w / 2;
  k.piece(() => k.quad([x - a, y + h, z], [x - a, y, z + run], [x + a, y, z + run], [x + a, y + h, z], color).tri([x + a, y, z], [x + a, y + h, z], [x + a, y, z + run], color).tri([x - a, y, z], [x - a, y, z + run], [x - a, y + h, z], color));
}
/** 모루: 그루터기 위의 쇠 모루 */
export function anvil(k: Kit, x: number, y: number, z: number, ry = 0): void {
  k.at(x, y, z, ry, () => k.piece(() => k.drum(0.26, 0.3, 0.55, 7, LOG).box(0.7, 0.2, 0.26, IRON, 0, 0.55, 0).box(0.26, 0.12, 0.2, IRON, 0.44, 0.63, 0)));
}
/** 물통: 나무 통에 물 */
export function trough(k: Kit, x: number, y: number, z: number, len = 1.5, ry = 0, color = PLANK): void {
  k.at(x, y, z, ry, () => k.piece(() => k.box(len, 0.5, 0.6, color).box(len - 0.16, 0.04, 0.44, WATER, 0, 0.48, 0)));
}
/** 창 걸이: 기둥 둘과 가로대에 창을 기대 세운다. */
export function spears(k: Kit, x: number, y: number, z: number, n = 4, ry = 0, post = LOG, tip = '#c8d0d4'): void {
  k.at(x, y, z, ry, () => k.piece(() => {
    for (const q of [-1, 1]) k.frustum(0.12, 0.12, 1.3, 0.1, 0.1, post, q * (n * 0.16 + 0.1), 0, 0);
    k.box(n * 0.32 + 0.4, 0.09, 0.09, post, 0, 1.2, 0);
    for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * 0.32; k.beam([u, 0, 0.42], [u, 2.15, -0.06], 0.05, '#80583a').frustum(0.1, 0.03, 0.3, 0, 0, tip, u, 2.12, -0.07); }
  }));
}
/** 블록 하나를 (x, z)에 놓는다. */
export function place(c: Site, x: number, z: number, w: number, d: number, y: number, top: number, o?: BlockOpt): Block {
  let out: Block = { wall: top, top, face: d / 2 };
  c.k.at(x, 0, z, 0, () => { out = c.civ.block(c, w, d, y, top, o); });
  return out;
}
/** 벽 가까이의 처마가 밑변 안에 머물도록, 내밀어도 되는 길이를 센다. want만큼 내밀고 싶을 때 */
export const reach = (c: Site, want: number, y: number, room = 0.3): number => Math.max(0.05, Math.min(want, room + (y >= 3 ? c.eave : 0) - 0.09));
/** 가슴막이의 높이. 망대의 마루를 어디에 둘지 정할 때 쓴다. */
export const guardH = (c: Site): number => c.civ.parapet({ ...c, k: new Kit() }, 2, 0.3, 0);
/** 마루 위의 지붕 달린 망루: 기둥 넷과 도리, 작은 지붕. 지붕 꼭대기가 top에 온다. */
export function lookout(c: Site, w: number, y: number, top: number, post: string, railing = false): void {
  const { k, civ } = c, rr = clamp(civ.rise(c, w, w, { roof: 'small', room: 0.35 }), 0.4, Math.max(0.4, top - y - 1.9)), ry = top - rr;
  k.stage(1);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.frustum(0.24, 0.24, ry - y, 0.2, 0.2, post, q * (w / 2 - 0.12), y, v * (w / 2 - 0.12));
  k.stage(3, 0).box(w + 0.1, 0.16, w + 0.1, post, 0, ry - 0.16);
  if (railing) { k.stage(3, 2); for (const f of faces(w - 0.24, w - 0.24)) rail(k, f.len - 0.2, post, f.x, y, f.z, f.ry); }
  civ.roof(c, w, w, ry, top, { roof: 'small', room: 0.35 });
}
