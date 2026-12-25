import type { Kit } from '../kit';
import { bays, bench, BRONZE, clamp, clear, faces, GOLD, joints, ladder, LAMP, lifts, MAN, mesh, NIGHT, onFace, onLean, openings, plate, ramp, reach, roundel, sack, shade, skirt, spears, steps, STRAW, TAU, WATER } from './common';
import type { Block, BlockOpt, Civ, RoofKind, Site, Style } from './types';

// 이집트 (안쪽 아이디 `irang`)의 건물 부품. 모습의 기준은 문명 설계 글(docs/08-civilizations.md)의 "4. 이집트"이다.
// 첫불: 갈대 묶음을 세워 뼈대를 짜고 진흙을 바른 집, 갈대로 엮은 둥근 등 지붕. 모서리의 갈대가 지붕 위로 삐져나온다.
// 돌터: 안으로 기운 흰 흙벽돌 벽(벽 아래 검은 띠, 높고 작은 창), 평지붕과 가슴막이, 바람받이 세모 덮개와 짚자리 그늘막.
// 큰길: 안으로 기운 돌벽과 모서리의 둥근 테, 바깥으로 휘어 나온 오목 처마, 세로 색띠와 네모 줄, 굵은 파피루스 기둥.
// 유적 하나를 그대로 베끼지 않고, 확인한 모양의 규칙만 써서 새로 그린다. 임금과 신만 쓰던 것은 넣지 않는다.
export const styles: [Style, Style, Style] = [
  { wall: '#c8a873', frame: '#8a6a3e', base: '#c2a271', pave: '#d3b88a', roof: '#b99b58', roof2: '#93783f', trim: '#9c4a2e', accent: '#6f4a2a', leaf: '#7a5a34' },
  { wall: '#efe4cb', frame: '#a5673c', base: '#c49a66', pave: '#d9c39a', roof: '#d8bf92', roof2: '#b89a68', trim: '#b5432c', accent: '#2f7f94', leaf: '#8a5230' },
  { wall: '#e4cc9a', frame: '#c9a566', base: '#d2b47e', pave: '#e2cda2', roof: '#dcc08a', roof2: '#bf9d62', trim: '#27508c', accent: '#b5432c', leaf: '#2fa39a' },
];
/** 벽 아래에 두르는 검은 띠, 담황색 항아리, 야자나무 줄기 */
export const DADO = '#2c2826', JAR = '#e0c79a', WOOD = '#8a6a45';

/** 벽이 꼭대기에서 면마다 안으로 드는 길이. 돌터는 높이 3에 0.25, 큰길은 높이 6에 0.7. 좁은 몸은 덜 기운다. */
export const leanOf = (c: Site, w: number, d: number, h: number): number => (c.era === 0 ? Math.min(0.1, h * 0.025) : Math.min(h * (c.era === 1 ? 0.083 : 0.117), Math.min(w, d) * 0.11));
/** 기운 벽(w × d, 높이 1마다 sl만큼 든다)을 한 바퀴 두르는 띠. yy는 벽 밑에서 잰 높이, out은 벽에서 도드라지는 두께. lw나 ld가 0이면 그 쪽으로는 도드라지지 않는다. */
export function band(k: Kit, w: number, d: number, y: number, sl: number, yy: number, hh: number, out: number, color: string, lw = 1, ld = 1): Kit {
  const y0 = y + yy, y1 = y0 + hh, x0 = w / 2 + (out - sl * yy) * lw, z0 = d / 2 + (out - sl * yy) * ld, x1 = w / 2 + (out - sl * y1 + sl * y) * lw, z1 = d / 2 + (out - sl * y1 + sl * y) * ld, xi = x1 - out * lw, zi = z1 - out * ld, v: number[] = [];
  const quad = (a: number[], b: number[], c: number[], e: number[]): number => v.push(...a, ...b, ...c, ...a, ...c, ...e);
  // 도드라진 면과 그 위의 턱만 만든다(속은 벽이 메운다). 뼈대만 선 동안에도 띠가 바닥처럼 보이지 않는다.
  if (ld) for (const q of [1, -1]) { quad([-q * x0, y0, q * z0], [q * x0, y0, q * z0], [q * x1, y1, q * z1], [-q * x1, y1, q * z1]); quad([-q * x1, y1, q * z1], [q * x1, y1, q * z1], [q * xi, y1, q * zi], [-q * xi, y1, q * zi]); }
  if (lw) for (const q of [1, -1]) { quad([q * x0, y0, q * z0], [q * x0, y0, -q * z0], [q * x1, y1, -q * z1], [q * x1, y1, q * z1]); quad([q * x1, y1, q * z1], [q * x1, y1, -q * z1], [q * xi, y1, -q * zi], [q * xi, y1, q * zi]); }
  return mesh(k, v, color);
}
/** 위가 둥근 총안 하나의 옆모습. a는 반너비, 높이는 0.8m */
export const merlon = (a: number): [number, number][] => { const r = Math.min(a * 0.85, 0.5); return [[a, 0], [a, 0.8 - r], [a * 0.62, 0.8 - r * 0.3], [0, 0.8], [-a * 0.62, 0.8 - r * 0.3], [-a, 0.8 - r], [-a, 0]]; };
/**
 * 휜 갈대 묶음(아치 꼴 들보). 옆모습은 가로 rx, 높이 ry의 반타원을 n마디로 꺾은 것이고, 안으로 deep만큼 굵다. z를 가운데로 두께 t.
 * inner가 false면 아래에서 올려다보이는 안쪽 면을 만들지 않는다.
 */
export function hoop(k: Kit, rx: number, ry: number, n: number, t: number, deep: number, color: string, z = 0, inner = true): void {
  const v: number[] = [], a = z + t / 2, b = z - t / 2, ix = Math.max(0.05, rx - deep), iy = Math.max(0.05, ry - deep);
  for (let i = 0; i < n; i++) {
    const c0 = Math.cos((i / n) * Math.PI), s0 = Math.sin((i / n) * Math.PI), c1 = Math.cos(((i + 1) / n) * Math.PI), s1 = Math.sin(((i + 1) / n) * Math.PI);
    const ox0 = c0 * rx, oy0 = s0 * ry, ox1 = c1 * rx, oy1 = s1 * ry, ix0 = c0 * ix, iy0 = s0 * iy, ix1 = c1 * ix, iy1 = s1 * iy;
    v.push(ox0, oy0, a, ox0, oy0, b, ox1, oy1, b, ox0, oy0, a, ox1, oy1, b, ox1, oy1, a); // 바깥 면
    v.push(ix0, iy0, a, ox0, oy0, a, ox1, oy1, a, ix0, iy0, a, ox1, oy1, a, ix1, iy1, a); // 앞
    v.push(ix0, iy0, b, ox1, oy1, b, ox0, oy0, b, ix0, iy0, b, ix1, iy1, b, ox1, oy1, b); // 뒤
    if (inner) v.push(ix0, iy0, a, ix1, iy1, b, ix0, iy0, b, ix0, iy0, a, ix1, iy1, a, ix1, iy1, b);
  }
  mesh(k, v, color);
}

/**
 * 오목 처마: 둥근 테 → 바깥으로 휘어 나온 처마 → 덮개돌과 잎 무늬 색띠. 몸(w × d)의 꼭대기 y에 얹어 ch만큼 오른다. flare는 내미는 길이.
 * 짓는 차례는 stage의 sub부터다. 꼭대기 높이를 돌려준다.
 */
export function cornice(c: Site, w: number, d: number, y: number, ch: number, flare: number, stage = 3, sub = 0, paint = true): number {
  const { k, s } = c, t = Math.min(0.12, ch * 0.2), cap = Math.min(0.14, ch * 0.22), hh = ch - t - cap;
  k.stage(stage, sub).box(w + 0.1, t, d + 0.1, s.frame, 0, y);
  k.stage(stage, Math.min(3, sub + 1)).frustum(w, d, hh, w + flare * 2, d + flare * 2, s.wall, 0, y + t);
  k.piece(() => {
    k.box(w + flare * 2 + 0.06, cap, d + flare * 2 + 0.06, s.roof, 0, y + ch - cap);
    if (paint) for (const f of faces(w, d)) bays(f.len - 0.24, 0.46, 2).forEach((u, i) => { if (i % 2 === 0) onFace(k, f, u, y + t, 0, () => onLean(k, -flare / hh, -0.1, 0.1, 0.03, hh - 0.03, 0.014, i % 4 ? s.accent : s.trim)); });
  });
  return y + ch;
}
/** 짚자리 그늘막: 가는 장대 넷과 줄무늬 자리. (x, z)는 가운데, h는 자리의 높이 */
export function matShade(c: Site, x: number, y: number, z: number, w: number, d: number, h: number): void {
  const { k, s } = c, a = w / 2 + 0.12, b = d / 2 + 0.12, t = y + h + 0.072;
  k.piece(() => {
    for (const q of [-1, 1]) for (const v of [-1, 1]) k.frustum(0.09, 0.09, h, 0.07, 0.07, s.frame, x + q * (w / 2 - 0.08), y, z + v * (d / 2 - 0.08));
    k.box(a * 2, 0.06, b * 2, STRAW, x, y + h, z);
    for (const u of bays(w, 0.8, 2)) k.quad([x + u - 0.08, t, z + b], [x + u + 0.08, t, z + b], [x + u + 0.08, t, z - b], [x + u - 0.08, t, z - b], s.trim);
  });
}
/** 대추야자 한 그루 */
export function palm(c: Site, x: number, y: number, z: number, h: number): void {
  const { k } = c, X = x + 0.08, T = y + h;
  k.stage(3, 3).piece(() => {
    k.drum(0.12, 0.18, h * 0.5, 6, WOOD, x, y, z, false).drum(0.1, 0.12, h * 0.5, 6, shade(WOOD, 0.04), X, y + h * 0.5, z, false).bead(0.17, '#b5733a', X, T - 0.16, z);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + 0.3, r = 1.5 + (i % 2) * 0.35, sx = Math.sin(a), cz = Math.cos(a), tone = i % 2 ? '#6f9a4a' : '#5f8a40';
      const p: [number, number, number] = [X - cz * 0.17, T, z + sx * 0.17], q: [number, number, number] = [X + cz * 0.17, T, z - sx * 0.17], tip: [number, number, number] = [X + sx * r, T - 0.3 - (i % 2) * 0.3, z + cz * r];
      k.tri(p, q, tip, tone).tri(q, p, tip, shade(tone, -0.07));
    }
  });
}
/** 갈대 울: 갈대를 세워 엮고 두 줄로 묶었다. a에서 b까지 */
export function reedFence(c: Site, a: [number, number], b: [number, number], y: number, h = 1.1, every = 1.4): void {
  const { k, s } = c, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  k.at((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2, Math.atan2(-dz, dx), () => k.piece(() => {
    k.box(len, h - 0.12, 0.08, s.roof, 0, 0, 0).box(len + 0.04, 0.07, 0.12, s.trim, 0, h * 0.3, 0).box(len + 0.04, 0.07, 0.12, s.trim, 0, h * 0.7, 0);
    for (const u of bays(len, every, 2)) k.frustum(0.11, 0.11, h, 0.07, 0.07, s.roof2, u, 0, 0);
  }));
}
/**
 * 갈대로 엮은 둥근 등 지붕. 마루는 x로 뻗고 꼭대기는 y + rise에 온다.
 * 양 끝의 둥근 벽 → 휜 갈대 테(양 끝에는 굵은 묶음) → 갈대 자리 → 마룻대의 차례로 선다. ribs가 false면 가운데의 테를 빼서 가볍게 짓는다(여럿을 나란히 얹을 때).
 */
export function vault(c: Site, w: number, d: number, y: number, rise: number, over: number, big: boolean, ribs = true): void {
  const { k, s } = c, b = d / 2 + over, n = big ? 8 : 6, len = w + over * 2, top = rise - 0.08;
  const arc = (rx: number, ry: number): [number, number][] => Array.from({ length: n + 1 }, (_, i): [number, number] => [Math.cos((i / n) * Math.PI) * rx, Math.sin((i / n) * Math.PI) * ry]);
  k.at(0, y, 0, Math.PI / 2, () => {
    k.stage(2, 2).piece(() => { for (const v of [-1, 1]) plate(k, arc(d / 2 - 0.02, top - 0.08), 0.2, s.wall, 0, 0, v * (w / 2 - 0.12)); }); // 양 끝의 둥근 벽. 지붕을 덮기 전에는 그 사이가 열려 있다.
    k.stage(3, 0).piece(() => {
      for (const v of [-1, 1]) hoop(k, b + 0.05, top + 0.05, n, 0.16, over + 0.17, s.roof2, v * (len / 2 - 0.08), false);
      if (ribs) for (const u of bays(len - 0.5, big ? 1.5 : 1.1)) plate(k, arc(b + 0.04, top + 0.04), 0.14, s.roof2, 0, 0, u, 0, false);
    });
    k.stage(3, 1); plate(k, arc(b, top), len, s.roof, 0, 0, 0, 0, false);
    k.stage(3, 2).box(0.24, 0.1, len + 0.1, s.roof2, 0, rise - 0.1, 0);
  });
}

/** 지붕이 차지할 높이. max는 벽을 사람 키만큼 남기고 쓸 수 있는 높이 */
function riseOf(c: Site, w: number, d: number, kind: RoofKind, turn: boolean, max: number): number {
  if (kind === 'none') return 0;
  if (kind === 'under') return Math.min(0.9, Math.max(0.4, max));
  if (c.era === 0) return clamp(((turn ? w : d) / 2 + 0.15) * (kind === 'main' ? 0.8 : 0.7), 0.6, Math.max(0.6, max)); // 반원에 가까운 둥근 등
  if (kind === 'small') return Math.min(c.era === 1 ? 0.8 : 0.9, Math.max(0.5, max)); // 가슴막이나 처마만
  return Math.min(c.era === 1 ? 2.05 : clamp(Math.min(w, d) * 0.36, 1.9, 2.7), Math.max(0.8, max)); // 지붕 위의 바람받이와 그늘막, 또는 높인 가운데 칸
}
const rise = (c: Site, w: number, d: number, o: BlockOpt = {}): number => riseOf(c, w, d, o.roof ?? 'main', !!o.turn, 99);

/** 돌터의 평지붕: 야자나무 들보 → 흙 바닥 → 흰 가슴막이. 큰 지붕에는 바람받이 세모 덮개와 짚자리 그늘막을 올린다. */
function terrace(c: Site, w: number, d: number, y: number, top: number, kind: RoofKind): void {
  const { k, s } = c, lay = kind === 'small' ? 0 : 0.16, fy = y + lay + 0.12, rail = clamp(top - fy, 0.2, 0.72), t = 0.22;
  if (lay) k.stage(3, 0).piece(() => { for (const u of bays(w - 0.7, 1.6, 2)) k.box(0.2, lay, d - 0.08, s.frame, u, y, 0); });
  k.stage(3, 1).box(w + 0.1, 0.12, d + 0.1, s.roof, 0, y + lay);
  k.stage(3, 2).piece(() => {
    for (const v of [-1, 1]) k.box(w + 0.1, rail, t, s.wall, 0, fy, v * (d / 2 - t / 2 + 0.05));
    for (const q of [-1, 1]) k.box(t, rail, d - t * 2 + 0.1, s.wall, q * (w / 2 - t / 2 + 0.05), fy, 0);
  });
  const hh = top - fy;
  if (kind !== 'main' || hh < 0.9) return;
  // 바람받이 세모 덮개(뒤 왼쪽): 열린 쪽이 오른쪽을 보고, 덮개는 왼쪽으로 기울어 내려간다.
  const cw = clamp(w * 0.26, 0.8, 1.7), cd = clamp(d * 0.34, 0.8, 1.6), cx = -w / 2 + t + cw / 2 + 0.08, cz = -d / 2 + t + cd / 2 + 0.08, X = cx + cw / 2 + 0.014, a = cd / 2 - 0.12;
  k.stage(3, 3).piece(() => {
    plate(k, [[cw / 2, 0], [cw / 2, hh], [-cw / 2, Math.min(0.35, hh * 0.3)], [-cw / 2, 0]], cd, s.wall, cx, fy, cz);
    k.quad([X, fy + 0.25, cz + a], [X, fy + 0.25, cz - a], [X, fy + hh - 0.16, cz - a], [X, fy + hh - 0.16, cz + a], NIGHT);
    k.box(0.1, 0.1, cd + 0.1, s.frame, cx + cw / 2, fy + hh - 0.1, cz);
  });
  // 짚자리 그늘막(앞 오른쪽)
  const mw = clamp(w * 0.4, 1.4, 3), md = clamp(d * 0.42, 1.2, 2.4);
  if (hh > 1.7 && w > 3.6 && d > 2.6) matShade(c, w / 2 - t - mw / 2 - 0.14, fy, d / 2 - t - md / 2 - 0.14, mw, md, hh - 0.1);
}

/** 큰길의 지붕: 오목 처마와 평평한 바닥. 큰 지붕은 가운데 칸을 높여 돌창살 창을 낸다. */
function flatTop(c: Site, w: number, d: number, y: number, top: number, kind: RoofKind, room: number): void {
  const { k, s } = c, up = top - y, flare = reach(c, clamp(Math.min(w, d) * 0.07, 0.14, 0.34), y, room);
  if (kind !== 'main' || up < 1.5) { cornice(c, w, d, y, Math.min(up, 0.9), flare); if (up > 0.95) k.stage(3, 2).box(w - 0.3, up - 0.9, d - 0.3, s.wall, 0, y + 0.9); return; }
  const fy = cornice(c, w, d, y, 0.62, flare), cw = w * 0.5, cd = d * 0.56, hh = top - fy - 0.36, gh = hh - 0.36;
  k.stage(3, 2).box(cw, hh, cd, s.wall, 0, fy);
  k.piece(() => { // 돌창살 창
    for (const f of faces(cw, cd)) for (const u of bays(f.len - 0.5, 1.2)) onFace(k, f, u, fy + 0.18, 0, () => {
      const g = Math.min(0.8, f.len - 0.6) / 2;
      k.quad([-g, 0, 0.014], [g, 0, 0.014], [g, gh, 0.014], [-g, gh, 0.014], NIGHT);
      for (const b of [-0.5, 0, 0.5]) k.quad([b * g - 0.05, 0, 0.026], [b * g + 0.05, 0, 0.026], [b * g + 0.05, gh, 0.026], [b * g - 0.05, gh, 0.026], s.base);
    });
  });
  cornice(c, cw, cd, fy + hh, 0.36, 0.14, 3, 3, false);
}

function roof(c: Site, w: number, d: number, y: number, top: number, o: BlockOpt = {}): void {
  const { k, s, era } = c, kind = o.roof ?? 'main', up = top - y, room = o.room ?? 0.3;
  if (kind === 'none' || up < 0.1) return;
  if (era === 1) return terrace(c, w, d, y, top, kind);
  if (era === 2) return flatTop(c, w, d, y, top, kind, room);
  if (kind === 'under') { const [iw, id] = o.inner ?? [w * 0.6, d * 0.6]; skirt(c, w, d, y, up, reach(c, 0.3, y, room), iw, id, { tone: s.roof, tone2: s.roof2, board: s.frame, every: 1.1 }); return; }
  const over = reach(c, kind === 'main' ? 0.25 : 0.16, y, room);
  k.at(0, 0, 0, o.turn ? Math.PI / 2 : 0, () => vault(c, o.turn ? d : w, o.turn ? w : d, y, up, over, kind === 'main'));
}

/**
 * 기운 벽 앞에 곧게 선 문. 벽이 뒤로 물러나도 문틀은 곧다. 문틀이 먼저 서고(뼈대), 문짝과 꾸밈은 벽 차례에 붙는다.
 * 돌터: 붉은 문틀에 푸른 네모 줄. 큰길: 돌 문틀과 인방의 색 띠, 너른 문에는 그 위에 오목 처마. poles면 너른 문 양쪽에 깃대를 세우고 긴 천을 단다.
 */
export function gateway(c: Site, at: [number, number, number], y: number, face: number, sl: number, wallH: number, poles = false): void {
  const { k, s, era } = c, white = era === 1, jw = white ? 0.26 : 0.34, lh = white ? 0.26 : 0.34, x = at[0], dw = at[1], dh = Math.min(at[2], wallH - lh - 0.12);
  const wide = dw >= 1.6, zf = face + (wide ? 0.2 : 0.12), depth = sl * (dh + lh) + (wide ? 0.32 : 0.24), zc = zf - depth / 2, tone = white ? s.trim : s.base, zl = zf - (wide ? 0.1 : 0.04);
  const rect = (x0: number, x1: number, y0: number, y1: number, z: number, color: string, glow = false) => k.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], color, glow);
  k.stage(1).piece(() => {
    for (const q of [-1, 1]) k.box(jw, dh, depth, tone, x + q * (dw / 2 + jw / 2), y, zc);
    k.box(dw + jw * 2 + (white ? 0.16 : 0), lh, depth + (white ? 0.06 : 0), tone, x, y + dh, zc);
  });
  k.stage(2, 1).piece(() => {
    if (dw >= 2.4) { // 넓은 문은 열어 둔다: 어두운 안과 밖으로 젖힌 문짝
      rect(x - dw / 2, x + dw / 2, y, y + dh, zl, NIGHT);
      for (const q of [-1, 1]) k.box(0.08, dh * 0.96, dw * 0.4, s.leaf, x + q * (dw / 2 - 0.05), y, zl + dw * 0.2 + 0.01);
    } else {
      k.box(dw, dh, 0.08, s.leaf, x, y, zl - 0.04);
      for (const v of [0.26, 0.72]) rect(x - dw * 0.46, x + dw * 0.46, y + dh * v - 0.05, y + dh * v + 0.05, zl + 0.012, white ? s.frame : BRONZE);
      if (dw < 2) rect(x - dw * 0.07, x + dw * 0.07, y + dh * 0.1, y + dh * 0.86, zl + 0.026, '#ffb45e', true); // 문틈으로 새는 불빛
    }
    if (white) { // 붉은 문틀의 푸른 네모 줄
      const n = Math.max(2, Math.round(dh / 0.6));
      for (const q of [-1, 1]) for (let i = 0; i < n; i++) { const X = x + q * (dw / 2 + jw / 2), Y = y + ((i + 0.5) / n) * dh; rect(X - 0.075, X + 0.075, Y - 0.075, Y + 0.075, zf + 0.012, s.accent); }
      for (const u of bays(dw + 0.3, 0.55, 2)) rect(x + u - 0.075, x + u + 0.075, y + dh + lh / 2 - 0.075, y + dh + lh / 2 + 0.075, zf + 0.042, s.accent);
    } else { // 인방의 색 띠와 네모
      const a = dw / 2 + jw - 0.07;
      rect(x - a, x + a, y + dh + 0.06, y + dh + lh - 0.06, zf + 0.012, s.trim);
      bays(dw + jw, 0.5, 2).forEach((u, i) => rect(x + u - 0.07, x + u + 0.07, y + dh + lh / 2 - 0.07, y + dh + lh / 2 + 0.07, zf + 0.024, i % 2 ? s.leaf : s.accent));
    }
  });
  if (white || !wide) return;
  if (wallH - dh - lh > 0.75) k.at(x, 0, zc, 0, () => cornice(c, dw + jw * 2, depth, y + dh + lh, 0.4, 0.12, 2, 1, false));
  if (poles) for (const q of [-1, 1]) { // 문 양쪽의 깃대와 긴 천
    const px = x + q * (dw / 2 + jw + 0.34), ph = Math.max(dh + 1.4, wallH * 0.96), len = Math.min(2.8, ph * 0.38), pz = face + 0.3;
    k.stage(3, 3).piece(() => k.drum(0.05, 0.09, ph, 6, WOOD, px, y, pz, false).cone(0.08, 0.26, 5, GOLD, px, y + ph, pz).cloth([px + q * 0.22 - 0.17, y + ph - 0.12, pz], [0.34, 0, 0], [0, -len, 0], [c.cloth, s.roof, c.cloth], 'wall', 0.8, [0.36, 0.4]));
  }
}

/** 긴 집(수련터의 뒤채)을 나누는 칸의 수. 문이 가운데 칸에 오도록 홀수로 나눈다. 긴 집이 아니면 0 */
const baysOf = (w: number, d: number, o: BlockOpt): number => (o.long && (o.roof ?? 'main') === 'main' && w > d * 1.5 ? 2 * Math.max(1, Math.round((w / 2.6 - 1) / 2)) + 1 : 0);
/**
 * 첫불: 갈대 묶음을 세워 뼈대를 짜고 진흙을 바른 집. 모서리의 갈대 묶음이 지붕을 뚫고 위로 삐져나온다.
 * 긴 집(long)은 벽이 낮고, 칸마다 앞뒤로 뻗은 작은 둥근 지붕을 따로 얹는다: 앞에서 보면 둥근 머리가 줄지어 서고 칸 사이의 묶음이 골 위로 솟는다. 지붕 꼭대기는 top보다 낮다.
 */
function reedHouse(c: Site, w: number, d: number, y: number, top: number, o: BlockOpt): Block {
  const { k, s } = c, kind = o.roof ?? 'main', room = o.room ?? 0.3, nb = baysOf(w, d, o), span = nb ? w / nb : 0;
  const up = nb ? clamp((span / 2 + 0.15) * 0.8, 0.6, 1.5) : riseOf(c, w, d, kind, !!o.turn, top - y - 2.75), h = nb ? clamp((top - y) * 0.42, 2.7, 3.3) : top - y - up, lean = leanOf(c, w, d, h), sl = lean / h, face = d / 2, r = 0.13;
  // 뼈대: 네 귀의 굵은 갈대 묶음과 벽을 따라 세운 묶음, 그것을 잇는 묶음 줄
  const half = (o.turn ? w : d) / 2, e = (half - 0.09) / (half + reach(c, kind === 'main' ? 0.25 : 0.16, y + h, room));
  const poke = nb ? up * 0.85 : kind === 'none' || kind === 'under' ? 0.1 : clamp(up * Math.sqrt(Math.max(0, 1 - e * e)) + 0.32, 0.1, Math.max(0.1, up - 0.26));
  k.stage(1);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.piece(() => {
    const X = q * (w / 2 - r + 0.04), Z = v * (d / 2 - r + 0.04);
    k.drum(r * 0.8, r * 1.15, h + poke, 6, s.roof, X, y, Z, false).drum(r * 1.3, r * 0.8, 0.24, 6, s.roof2, X, y + h + poke, Z).drum(r * 0.95, r * 0.95, 0.08, 6, s.trim, X, y + h + poke - 0.14, Z, false);
  });
  for (let j = 1; j < nb; j++) for (const v of [-1, 1]) k.piece(() => { // 칸 사이의 굵은 묶음: 지붕 골 위로 솟는다
    const X = -w / 2 + j * span, Z = v * (d / 2 - r + 0.06);
    k.drum(r * 0.8, r * 1.1, h + poke, 6, s.roof, X, y, Z, false).drum(r * 1.25, r * 0.8, 0.22, 6, s.roof2, X, y + h + poke, Z).drum(r * 0.92, r * 0.92, 0.08, 6, s.trim, X, y + h + poke - 0.14, Z, false);
  });
  for (const f of faces(w, d)) k.piece(() => bays(f.len - 0.5, 1.25, 2).forEach((u, i) => { if (f.side || !clear(o, u, 0, 0.3)) onFace(k, f, u, y, 0, () => k.drum(0.07, 0.09, h + 0.02, 5, i % 2 ? s.roof : s.roof2, 0, 0, 0.02 - lean / 2, false)); }));
  const ties = h > 3.8 ? 3 : 2;
  for (let i = 0; i < ties; i++) band(k, w, d, y, sl, (h * (i + 0.85)) / (ties + 0.6), 0.09, 0.075, s.trim);
  // 벽: 진흙을 세 켜로 바른다.
  lifts(c, w - 0.06, d - 0.06, h, y, [s.base, s.wall, shade(s.wall, 0.03)], lean);
  if (o.door) { // 갈대 묶음 문설주, 말아 올린 갈대 자리. 문은 묶음 줄보다 앞으로 나와 선다.
    const [x, dw0, dh] = o.door, dw = nb ? Math.min(dw0, span - 0.8) : dw0, tall = Math.min(dh, h - 0.35); // 긴 집의 문은 가운데 칸 안에 든다
    k.stage(1).piece(() => { for (const q of [-1, 1]) k.drum(0.09, 0.12, tall + 0.24, 5, s.roof2, x + q * (dw / 2 + 0.11), y, face + 0.04, false); k.box(dw + 0.56, 0.22, 0.28, s.roof2, x, y + tall, face); });
    k.stage(2, 1).piece(() => {
      k.box(dw, tall, 0.3, NIGHT, x, y, face - 0.06);
      k.box(dw + 0.1, 0.22, 0.22, s.roof, x, y + tall - 0.26, face + 0.14).box(dw * 0.5, tall * 0.46, 0.05, shade(s.roof, 0.05), x - dw * 0.25, y + tall * 0.44, face + 0.125);
      k.quad([x + dw * 0.1, y + tall * 0.06, face + 0.1], [x + dw * 0.26, y + tall * 0.06, face + 0.1], [x + dw * 0.26, y + tall * 0.78, face + 0.1], [x + dw * 0.1, y + tall * 0.78, face + 0.1], '#ffb45e', true);
    });
  }
  if (nb) { const over = reach(c, 0.16, y + h, room); for (let j = 0; j < nb; j++) k.at(-w / 2 + (j + 0.5) * span, 0, 0, Math.PI / 2, () => vault(c, d, span - over * 2, y + h, up, over, false, false)); }
  else roof(c, w, d, y + h, top, o);
  return { wall: y + h, top: nb ? y + h + up : top, face, slope: sl };
}

/**
 * 넓은 벽이 비어 보이지 않게 벽을 나눈다. 돌터: 벽 아래의 검은 띠, 층 사이의 나무 띠, 지붕 아래의 붉고 푸른 띠.
 * 큰길: 아래 켜(low까지)의 돌 이음새와 돌 띠, 칸 사이의 세로 색띠, 지붕 아래의 네모 줄
 */
function dress(c: Site, w: number, d: number, y: number, h: number, sl: number, floors: number, low: number, o: BlockOpt): void {
  const { k, s, era } = c, sh = h / floors;
  if (era === 1) {
    k.stage(2, 1);
    band(k, w, d, y, sl, 0, clamp(h * 0.11, 0.45, 0.8), 0.05, DADO);
    for (let i = 1; i < floors; i++) band(k, w, d, y, sl, i * sh - 0.06, 0.12, 0.03, s.frame);
    if (h > 2.2) { band(k, w, d, y, sl, h - 0.5, 0.24, 0.05, s.trim); band(k, w, d, y, sl, h - 0.62, 0.09, 0.05, s.accent); }
    return;
  }
  const fy = h - 0.62, cols = [s.trim, s.accent, s.leaf];
  joints(c, w, d, y, low, Math.max(2, Math.round(low / 0.85)), 1.3, shade(s.base, -0.1), sl * low);
  k.stage(2, 1);
  band(k, w, d, y, sl, low - 0.07, 0.14, 0.05, s.frame);
  for (let i = 1; i < floors; i++) if (i * sh > low + 0.5) band(k, w, d, y, sl, i * sh - 0.04, 0.08, 0.02, shade(s.wall, -0.08)); // 층 사이의 가는 돌 띠
  band(k, w, d, y, sl, fy, 0.34, 0.03, s.roof);
  for (const f of faces(w, d)) k.piece(() => {
    const len = f.len - sl * fy * 2 - 0.5, n = Math.max(2, Math.round(len / 0.7)), cw = (len / n) * 0.62; // 네모 줄
    for (let i = 0; i < n; i++) onFace(k, f, ((i + 0.5) / n - 0.5) * len, y, 0, () => onLean(k, sl, -cw / 2, cw / 2, fy + 0.05, fy + 0.29, 0.045, cols[i % 3]));
    const us = bays(f.len - 0.9, o.bay ?? 2.3); // 칸 사이의 세로 색띠
    for (let i = 1; i < us.length; i++) {
      const u = (us[i - 1] + us[i]) / 2;
      if (!f.side && (clear(o, u, 0, 0.5) || clear(o, u, floors - 1, 0.5))) continue;
      onFace(k, f, u, y, 0, () => { onLean(k, sl, -0.2, -0.04, low + 0.25, fy - 0.2, 0.014, s.trim); onLean(k, sl, 0.04, 0.2, low + 0.25, fy - 0.2, 0.014, s.accent); });
    }
  });
}

function block(c: Site, w: number, d: number, y: number, top: number, o: BlockOpt = {}): Block {
  const { k, s, era } = c, kind = o.roof ?? 'main', room = o.room ?? 0.3;
  if (era === 0) return reedHouse(c, w, d, y, top, o);
  const up = riseOf(c, w, d, kind, false, top - y - 2.7), h = top - y - up, lean = leanOf(c, w, d, h), sl = lean / h, tw = w - lean * 2, td = d - lean * 2, face = d / 2, white = era === 1;
  const floors = o.floors ?? Math.max(1, Math.round(h / 3.1)), sh = h / floors, qt = white ? 0.46 : 0.32;
  // 뼈대: 기울어 오르는 네 귀(다 지으면 모서리의 둥근 테로 남는다)와 안쪽의 받침 기둥. 문틀도 먼저 선다.
  k.stage(1);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * (w / 2 - qt / 2 + 0.045), y, v * (d / 2 - qt / 2 + 0.045)], [q * (tw / 2 - qt / 2 + 0.045), y + h, v * (td / 2 - qt / 2 + 0.045)], qt, white ? shade(s.wall, -0.045) : s.frame);
  if (w > 3.4 && d > 2.4) for (const q of [-1, 1]) k.frustum(0.3, 0.3, h - 0.05, 0.24, 0.24, white ? s.frame : s.base, q * w * 0.2, y, 0);
  // 벽 세 켜: 돌터는 흰 칠을 한 흙벽돌, 큰길은 아래가 짙은 사암
  lifts(c, w, d, h, y, white ? [shade(s.wall, -0.035), s.wall, shade(s.wall, 0.025)] : [s.base, s.wall, shade(s.wall, 0.03)], lean);
  // 창: 높고 작다. 돌터는 나무 살, 큰길은 돌 살. 창을 내지 않는 면에는 반쯤 막은 바람 구멍을 낸다.
  const wh = white ? 0.5 : clamp(sh * 0.22, 0.55, 0.75), ww = white ? 0.46 : 0.4, tone = white ? s.frame : s.base, sill = Math.max(0.5, sh - wh - (white ? 0.85 : 0.95));
  dress(c, w, d, y, h, sl, floors, Math.max(0.6, Math.min(h / 3, sill - 0.2)), o);
  openings(c, w, d, y, h, floors, { ...o, lean, sill }, (_i, _last, blind) => {
    onLean(k, sl, -ww / 2 - 0.1, ww / 2 + 0.1, -0.1, wh + 0.1, 0.03, tone);
    if (blind) onLean(k, sl, -ww / 2, ww / 2, wh * 0.5, wh, 0.045, NIGHT);
    else { onLean(k, sl, -ww / 2, ww / 2, 0, wh, 0.045, LAMP, true); onLean(k, sl, -0.035, 0.035, 0, wh, 0.058, tone); }
  });
  if (o.door) gateway(c, o.door, y, face, sl, h, kind === 'main' && !o.gap && w > 4);
  roof(c, tw, td, y + h, top, { ...o, room: room + lean });
  return { wall: y + h, top, face, slope: sl };
}

/** 파피루스 기둥. open이면 활짝 핀 머리, 아니면 봉오리 머리. r은 밑동의 반지름이고, 높이는 지름의 여섯 배쯤이 알맞다. */
export function papyrus(c: Site, x: number, z: number, y: number, h: number, r: number, open = true): void {
  const { k, s } = c, b = Math.min(0.16, h * 0.04);
  k.piece(() => {
    k.drum(r * 1.3, r * 1.42, b, 8, s.pave, x, y, z).drum(r, r * 0.84, h * 0.1, 8, s.wall, x, y + b, z, false).drum(r * 0.8, r, h * 0.62 - b, 8, s.wall, x, y + b + h * 0.1, z, false);
    k.drum(r * 0.83, r * 0.83, h * 0.05, 8, s.trim, x, y + h * 0.72, z, false);
    if (open) k.drum(r * 1.7, r * 0.8, h * 0.18, 8, s.leaf, x, y + h * 0.77, z).box(r * 1.5, h * 0.05, r * 1.5, s.base, x, y + h * 0.95, z);
    else k.drum(r * 1.22, r * 0.8, h * 0.08, 8, s.leaf, x, y + h * 0.77, z, false).drum(r * 0.72, r * 1.22, h * 0.1, 8, shade(s.leaf, 0.05), x, y + h * 0.85, z).box(r * 1.7, h * 0.05, r * 1.7, s.base, x, y + h * 0.95, z);
  });
}

function column(c: Site, x: number, z: number, y: number, h: number, r = 0.24): void {
  const { k, s, era } = c;
  if (era === 2) return papyrus(c, x, z, y, h, r * 1.3);
  k.piece(() => {
    if (era === 0) { // 갈대 묶음: 위로 가늘어지다 끝에서 벌어진다. 세 군데를 묶었다.
      k.drum(r * 0.72, r, h * 0.88, 6, s.roof, x, y, z, false).drum(r * 1.2, r * 0.72, h * 0.12, 6, s.roof2, x, y + h * 0.88, z);
      for (const t of [0.24, 0.58, 0.85]) k.drum(r * (1.03 - t * 0.28), r * (1.05 - t * 0.28), 0.09, 6, s.trim, x, y + h * t, z, false);
    } else { // 붉게 칠한 나무 기둥: 돌 받침, 푸른 띠, 연꽃 봉오리 머리
      k.drum(r * 1.25, r * 1.4, 0.16, 7, s.pave, x, y, z).drum(r * 0.78, r * 0.92, h * 0.74 - 0.16, 7, s.trim, x, y + 0.16, z, false).drum(r * 0.82, r * 0.82, h * 0.05, 7, s.accent, x, y + h * 0.74, z, false);
      k.drum(r * 1.22, r * 0.8, h * 0.07, 7, s.accent, x, y + h * 0.79, z, false).drum(r * 0.7, r * 1.22, h * 0.1, 7, shade(s.accent, 0.06), x, y + h * 0.86, z).box(r * 1.7, h * 0.04, r * 1.7, s.frame, x, y + h * 0.96, z);
    }
  });
}

function podium(c: Site, w: number, d: number, h: number, y: number, stairs = 0): number {
  const { k, s, era } = c, n = Math.max(1, Math.round(h / MAN.step)), run = n * 0.3;
  k.stage(0);
  if (era === 0) k.slab(w, Math.min(0.08, h * 0.5), d, 0.3, shade(s.pave, -0.12), 0, y).slab(w - 0.24, h, d - 0.24, 0.3, s.pave, 0, y, 0, Math.min(0.16, h * 0.6)); // 다진 모래 둑
  else if (era === 1) k.slab(w, h - 0.05, d, 0.1, s.base, 0, y, 0, 0.03).slab(w - 0.2, 0.05, d - 0.2, 0.1, s.pave, 0, y + h - 0.05); // 진흙벽돌 낮은 단
  else k.slab(w, Math.min(0.2, h * 0.4), d, 0.08, s.frame, 0, y).slab(w - 0.08, h - 0.12, d - 0.08, 0.08, s.base, 0, y, 0, 0.05).slab(w, 0.12, d, 0.08, s.pave, 0, y + h - 0.12); // 사암 단
  if (!stairs) return y + h;
  if (era === 0) ramp(k, stairs, h, run, s.pave, 0, y, d / 2 - 0.1); // 모래 비탈
  else if (era === 1) steps(c, stairs, h, s.pave, 0, y, d / 2, 0.3);
  else { // 가운데 낮은 비탈길과 양옆의 계단, 바깥쪽의 낮은 옆담
    const rw = stairs * 0.36, sw = (stairs - rw) / 2;
    ramp(k, rw, h, run, shade(s.pave, 0.05), 0, y, d / 2);
    for (const q of [-1, 1]) k.flight(sw, h, run, n, s.pave, q * (rw / 2 + sw / 2), y, d / 2).beam([q * (stairs / 2 + 0.16), y + h + 0.02, d / 2 + 0.05], [q * (stairs / 2 + 0.16), y + 0.06, d / 2 + run - 0.08], 0.3, s.base);
  }
  return y + h;
}

/** 창 없는 몸의 좁은 살창 둘. 띠 사이의 빈 자리 가운데에 낸다. h는 벽의 높이, head는 꼭대기의 띠가 차지한 높이 */
function slits(k: Kit, sl: number, h: number, head: number, frame: string): void {
  for (const [yc, hh] of [[h / 2, Math.min(0.9, h / 3 - 0.36)], [(h * 5) / 6 - head / 2 + 0.03, Math.min(0.9, h / 3 - head - 0.3)]]) if (hh > 0.3) k.piece(() => {
    onLean(k, sl, -0.2, 0.2, yc - hh / 2 - 0.1, yc + hh / 2 + 0.1, 0.03, frame);
    onLean(k, sl, -0.1, 0.1, yc - hh / 2, yc + hh / 2, 0.045, NIGHT);
  });
}
/** 창 없는 몸의 꾸밈. 돌터: 벽 아래의 검은 띠와 나무 띠, 꼭대기 아래의 붉고 푸른 띠. 큰길: 아래 켜의 돌 이음새와 돌 띠, 면마다의 세로 색띠. 좁은 몸의 앞뒤에는 살창을 낸다. */
function course(c: Site, w: number, d: number, y: number, h: number, lean: number, sides?: number[]): void {
  const { k, s, era } = c, sl = lean / h, on = (side: number) => !sides || sides.includes(side), lw = on(1) || on(3) ? 1 : 0, ld = on(0) || on(2) ? 1 : 0;
  if (era === 0) return;
  if (era === 1) {
    k.stage(2, 1);
    band(k, w, d, y, sl, 0, clamp(h * 0.1, 0.45, 0.8), 0.05, DADO, lw, ld);
    for (const t of [1, 2]) band(k, w, d, y, sl, (h * t) / 3 - 0.06, 0.12, 0.03, s.frame, lw, ld);
    band(k, w, d, y, sl, h - 0.62, 0.24, 0.05, s.trim, lw, ld);
    band(k, w, d, y, sl, h - 0.74, 0.09, 0.05, s.accent, lw, ld);
    for (const f of faces(w, d)) if (on(f.side) && f.side % 2 === 0 && f.len < 5 && f.len > 1.2) onFace(k, f, 0, y, 0, () => slits(k, sl, h, 0.8, s.frame));
    return;
  }
  joints(c, w, d, y, h / 3, Math.max(2, Math.round(h / 3 / 0.9)), 1.2, shade(s.base, -0.1), lean / 3, sides);
  k.stage(2, 1);
  band(k, w, d, y, sl, h / 3 - 0.07, 0.14, 0.05, s.frame, lw, ld);
  for (const f of faces(w, d)) if (on(f.side)) k.piece(() => {
    const narrow = f.len < 5, us = f.len < 2 ? [] : narrow ? [-f.len * 0.2, f.len * 0.2] : bays(Math.max(0.5, f.len - lean * 2 - 1), 2.2), a = Math.min(0.2, f.len * 0.06);
    for (const u of us) onFace(k, f, u, y, 0, () => { onLean(k, sl, -a, -a * 0.2, h * 0.36 + 0.2, h - 0.5, 0.014, s.trim); onLean(k, sl, a * 0.2, a, h * 0.36 + 0.2, h - 0.5, 0.014, s.accent); });
    if (narrow && f.side % 2 === 0 && f.len > 1.2) onFace(k, f, 0, y, 0, () => slits(k, sl, h, 0.5, s.base));
  });
}

function shaft(c: Site, w: number, y: number, top: number): { y: number; w: number } {
  const { k, s, era } = c, h = top - y;
  if (era === 0) { // 진흙을 바른 갈대 망대: 네 귀의 갈대 묶음과 묶은 띠 → 진흙 벽 세 켜 → 뒤쪽에 기대 세운 사다리
    const lean = Math.min(w * 0.13, h * 0.045), tw = w - lean * 2, sl = lean / h, r = Math.min(0.15, w * 0.12);
    k.stage(1);
    for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * (w / 2 - r), y, v * (w / 2 - r)], [q * (tw / 2 - r), top, v * (tw / 2 - r)], r * 2, s.roof);
    for (const t of [0.3, 0.62, 0.94]) band(k, w, w, y, sl, h * t, 0.1, 0.03, s.trim);
    lifts(c, w - 0.1, w - 0.1, h, y, [s.base, s.wall, shade(s.wall, 0.03)], lean);
    k.stage(2, 1);
    for (const f of faces(w, w)) if (f.side !== 2 && w > 1.2) onFace(k, f, 0, y, 0, () => onLean(k, sl, -0.14, 0.14, h * 0.7, h * 0.7 + Math.min(0.5, h * 0.1), -0.03, NIGHT));
    if (c.round) ladder(k, [w * 0.16, y, -(w / 2 + 0.22)], [w * 0.16, top, -(tw / 2 + 0.08)], s.frame);
    return { y: top, w: tw };
  }
  if (era === 1) { // 흰 칠을 한 흙벽돌 망대
    const lean = Math.min(w * 0.12, h * 0.05), tw = w - lean * 2, qt = Math.min(0.44, w * 0.2);
    k.stage(1);
    for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * (w / 2 - qt / 2 + 0.04), y, v * (w / 2 - qt / 2 + 0.04)], [q * (tw / 2 - qt / 2 + 0.04), top, v * (tw / 2 - qt / 2 + 0.04)], qt, shade(s.wall, -0.045));
    lifts(c, w, w, h, y, [shade(s.wall, -0.035), s.wall, shade(s.wall, 0.025)], lean);
    course(c, w, w, y, h, lean);
    return { y: top, w: tw };
  }
  // 큰길: 안으로 기운 돌 몸과 모서리의 둥근 테, 꼭대기의 오목 처마
  const ch = clamp(h * 0.06, 0.45, 0.8), bh = h - ch, lean = Math.min(w * 0.13, bh * 0.07), tw = w - lean * 2, qt = Math.min(0.32, w * 0.16);
  k.stage(1);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * (w / 2 - qt / 2 + 0.04), y, v * (w / 2 - qt / 2 + 0.04)], [q * (tw / 2 - qt / 2 + 0.04), y + bh, v * (tw / 2 - qt / 2 + 0.04)], qt, s.frame);
  lifts(c, w, w, bh, y, [s.base, s.wall, shade(s.wall, 0.03)], lean);
  course(c, w, w, y, bh, lean);
  cornice(c, tw, tw, y + bh, ch, Math.max(0.05, Math.min(clamp(w * 0.07, 0.14, 0.3), lean - 0.03)), 2, 2);
  return { y: top, w: tw };
}

function parapet(c: Site, len: number, t: number, y: number): number {
  const { k, s, era } = c;
  if (era === 0) { // 갈대를 세워 엮은 울
    const z = t / 2 - 0.07;
    k.stage(3, 2).piece(() => { k.box(len, 0.95, 0.08, s.roof, 0, y, z).box(len, 0.07, 0.11, s.trim, 0, y + 0.32, z).box(len, 0.07, 0.11, s.trim, 0, y + 0.74, z); for (const u of bays(len, 1.2, 2)) k.frustum(0.11, 0.11, 1.15, 0.06, 0.06, s.roof2, u, y, z); });
    return y + 1.15;
  }
  // 낮은 벽 위에 위가 둥근 총안
  const md = Math.min(0.4, t), z = (t - md) / 2, n = Math.max(1, Math.round(len / 1.9)), a = (len / n) * 0.29;
  k.stage(3, 2).piece(() => {
    k.box(len, 1, md, s.wall, 0, y, z);
    if (era === 2) k.box(len + 0.02, 0.14, md + 0.04, s.trim, 0, y + 0.7, z);
    for (let i = 0; i < n; i++) plate(k, merlon(a), md, s.wall, ((i + 0.5) / n - 0.5) * len, y + 1, z);
  });
  return y + 1.8;
}

/** 살림 소품을 x를 따라 한 줄로 놓는다(너비 2.6m, 깊이 0.8m 안). */
function clutter(c: Site, x: number, z: number, y = 0, n = 3): void {
  const { k, s, era } = c;
  k.stage(3, 3);
  if (era === 0) { // 붉은 띠를 두른 담황색 항아리, 갈대 바구니, 생선 말리는 틀
    k.pot(x, y, z, 2.1, JAR, s.trim);
    if (n > 1) k.pot(x + 0.62, y, z + 0.08, 1.5, shade(JAR, -0.04), s.trim);
    if (n > 2) k.piece(() => k.drum(0.34, 0.26, 0.36, 7, s.roof2, x - 0.75, y, z, false).drum(0.3, 0.3, 0.05, 7, '#d9c08c', x - 0.75, y + 0.3, z));
    if (n > 3) k.piece(() => { for (const q of [-1, 1]) k.frustum(0.08, 0.08, 1.3, 0.06, 0.06, s.frame, x + 1.25 + q * 0.42, y, z); k.box(0.98, 0.06, 0.06, s.frame, x + 1.25, y + 1.22, z); for (const u of [-0.26, 0, 0.26]) k.box(0.16, 0.42, 0.04, '#b9a27a', x + 1.25 + u, y + 0.78, z); });
  } else if (era === 1) { // 항아리와 갈대 바구니, 곡식 자루, 받침에 얹은 물독
    k.pot(x, y, z, 2, '#d7b98a', s.trim);
    if (n > 1) k.piece(() => k.drum(0.32, 0.25, 0.34, 7, s.roof2, x + 0.64, y, z + 0.06, false).drum(0.28, 0.28, 0.05, 7, '#d9c08c', x + 0.64, y + 0.28, z + 0.06));
    if (n > 2) sack(k, x - 0.72, y, z, 1.05);
    if (n > 3) k.piece(() => { k.box(0.5, 0.42, 0.5, s.frame, x + 1.3, y, z).pot(x + 1.3, y + 0.42, z, 1.7, '#c98a58', s.accent); });
  } else { // 푸른 연꽃을 띄운 돌 물확, 긴 항아리, 파피루스 화분, 놋쇠 등잔
    k.piece(() => k.box(0.74, 0.34, 0.6, s.base, x, y, z).box(0.58, 0.04, 0.44, WATER, x, y + 0.32, z).bead(0.09, '#f0e6d0', x + 0.1, y + 0.39, z, 0.7));
    if (n > 1) k.pot(x + 0.72, y, z, 1.9, s.wall, s.trim);
    if (n > 2) k.piece(() => k.drum(0.26, 0.2, 0.4, 7, s.frame, x - 0.78, y, z, false).cone(0.34, 1.05, 6, '#5f9a5a', x - 0.78, y + 0.4, z));
    if (n > 3) k.piece(() => k.drum(0.05, 0.09, 1.3, 6, BRONZE, x + 1.3, y, z, false).lamp(x + 1.3, y + 1.3, z, 1.4, BRONZE));
  }
}

/** 망대: 벌어진 장대 넷 위의 마루와 난간, 짚자리 지붕. 지붕이 top에 온다. 첫불의 낮은 긴 집 곁에서 수련터의 높이를 맡는다. */
function stand(c: Site, x: number, y: number, z: number, top: number): void {
  const { k, s } = c, w = 1.7, a = w / 2, py = top - 2.35;
  k.stage(1);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([x + q * (a + 0.28), y, z + v * (a + 0.28)], [x + q * (a - 0.1), py, z + v * (a - 0.1)], 0.16, s.frame);
  k.piece(() => { for (const t of [0.34, 0.68]) { const r = a + 0.28 - 0.38 * t, yy = y + (py - y) * t; for (const v of [-1, 1]) k.box(r * 2 + 0.16, 0.1, 0.1, s.roof2, x, yy, z + v * r).box(0.1, 0.1, r * 2 + 0.16, s.roof2, x + v * r, yy, z); } });
  k.stage(3, 0).box(w + 0.3, 0.12, w + 0.3, WOOD, x, py - 0.12, z);
  k.stage(3, 2);
  k.piece(() => { for (const v of [-1, 1]) k.box(w, 0.08, 0.08, s.frame, x, py + 0.82, z + v * (a - 0.06)).box(0.08, 0.08, w, s.frame, x + v * (a - 0.06), py + 0.82, z); }); // 난간: 지붕 장대 사이의 가로대
  matShade(c, x, py, z, w - 0.2, w - 0.2, top - py - 0.14);
  ladder(k, [x + a + 1.05, y, z], [x + a + 0.22, py + 0.1, z], s.frame, 0.5);
}

/** 수련터 마당: 장대에 세운 짚 과녁과 창 걸이, 짚자리 그늘막. 첫불에는 뒤 모서리에 망대가 선다. */
function drill(c: Site, x0: number, x1: number, z0: number, z1: number, y: number): void {
  const { k, s } = c, w = x1 - x0, dz = z1 - z0, big = w > 7, tall = c.era === 0 && big && dz > 3;
  if (tall) stand(c, x0 + 1.2, y, z0 + 1.15, c.h);
  k.stage(3, 3);
  for (const q of big ? [-1, 1] : [-1]) k.piece(() => { const x = q * w * 0.3 + (tall && q < 0 ? 1.25 : 0), z = z0 + 0.45; k.frustum(0.14, 0.14, 1.2, 0.1, 0.1, s.frame, x, y, z); roundel(k, 0.52, STRAW, s.trim, x, y + 1.45, z + 0.08); });
  if (dz > 2.4) spears(k, x1 - (big ? 1.5 : 0.9), y, z0 + dz * 0.5, big ? 4 : 2, -Math.PI / 2, s.frame);
  if (big) { matShade(c, x0 + 1.5, y, z1 - 1.3, 1.9, 1.5, 2.2); bench(k, x0 + 1.5, y, z1 - 1.3, 1.4, 0, s.frame); }
}

/** 첫불의 마당 울: 사람 키만 한 갈대 울. 뒤 시대에는 공통 담을 쓴다. */
function fence(c: Site, x0: number, z0: number, x1: number, z1: number, y: number, h: number): boolean {
  if (c.era !== 0) return false;
  c.k.stage(2); reedFence(c, [x0, z0], [x1, z1], y, h, 1.3);
  return true;
}

/** 성문의 길 위. 돌터는 나무 들보 위에 벽돌을 쌓고 붉은 띠를 두른다. 큰길은 돌 인방에 색 띠를 그리고 오목 처마를 얹는다. */
function portal(c: Site, pw: number, ph: number, t: number, y: number): number {
  const { k, s, era } = c;
  if (era === 0) return 0;
  if (era === 1) {
    k.stage(1).box(pw + 0.5, 0.3, t, s.frame, 0, y + ph);
    k.stage(2).box(pw + 0.3, 0.6, t - 0.1, s.wall, 0, y + ph + 0.3);
    k.stage(2, 1).box(pw + 0.32, 0.2, t - 0.06, s.trim, 0, y + ph + 0.5);
    return y + ph + 0.9;
  }
  k.stage(1).box(pw + 0.5, 0.7, t, s.base, 0, y + ph);
  k.stage(2, 1).piece(() => {
    for (const v of [1, -1]) k.at(0, y + ph, (v * t) / 2, v > 0 ? 0 : Math.PI, () => {
      k.quad([-pw / 2, 0.14, 0.014], [pw / 2, 0.14, 0.014], [pw / 2, 0.56, 0.014], [-pw / 2, 0.56, 0.014], s.trim);
      bays(pw - 0.4, 0.8, 2).forEach((u, i) => k.quad([u - 0.14, 0.21, 0.026], [u + 0.14, 0.21, 0.026], [u + 0.14, 0.49, 0.026], [u - 0.14, 0.49, 0.026], i % 2 ? s.leaf : s.accent));
    });
  });
  cornice(c, pw + 0.5, t, y + ph + 0.7, 0.6, 0.2, 2, 1);
  return y + ph + 1.3;
}

/** 이집트의 건물 부품. 화톳마루와 성벽, 곳간처럼 이 문명만의 모습은 egypt.ts가 더한다. */
export const parts: Omit<Civ, 'special'> = { name: '이집트', styles, podium, block, rise, roof, column, shaft, parapet, course, clutter, drill, portal, fence, hot: c => (c.era === 2 ? shade(c.s.frame, -0.12) : c.s.trim) }; // 큰길의 꾸밈 색은 푸른 물감이라 가마에는 그을린 돌 색을 쓴다
