import { around, NIGHT } from './common';
import type { Block, BlockOpt, CivBuild, RoofKind, Site, Style } from './types';

// 아즈텍 (안쪽 아이디 `neoul`). 모습의 기준은 문명 설계 글(docs/08-civilizations.md)의 "6. 아즈텍"이다.
// 첫불은 갈대와 진흙의 한 칸 집과 가파른 풀 지붕, 돌터는 회칠한 흙벽돌과 들보 끝이 나온 평지붕,
// 큰길은 비탈진 단 위의 흰 회칠 돌집. 아래에 붉은 띠, 모서리에 검붉은 화산돌, 난간 위에 돌장식.
// 해골과 심장 무늬는 쓰지 않는다.
const styles: [Style, Style, Style] = [
  { wall: '#b08f62', frame: '#6b4c30', base: '#94805c', pave: '#9f8c68', roof: '#a99a5a', roof2: '#877a42', trim: '#b5532f', accent: '#4f7a5c', leaf: '#5d422a' },
  { wall: '#e8dcc2', frame: '#7d5535', base: '#b3a07c', pave: '#c4b692', roof: '#cdb98f', roof2: '#a8946a', trim: '#c23b34', accent: '#25a88c', leaf: '#7a4a2c' },
  { wall: '#f4eee0', frame: '#a83a30', base: '#d8cfba', pave: '#ddd4bf', roof: '#e2d8c0', roof2: '#b8322f', trim: '#25a88c', accent: '#2f7fb0', leaf: '#8c2f28' },
];
const LAVA = '#7d3f36'; // 모서리에 쌓는 검붉은 화산돌

function roof(c: Site, w: number, d: number, y: number, kind: RoofKind = 'main', eave = 9): Block {
  const { k, s, era } = c, big = kind !== 'small';
  if (era === 0) { // 키가 큰 가파른 풀 지붕. 용마루에 묶은 풀단
    const e = Math.min(eave, big ? 0.24 : 0.14), W = w + e * 2, D = d + e * 2, h = Math.min(W, D) * (big ? 0.86 : 0.7), L = Math.max(0.3, W - D * 0.8);
    k.frustum(W - 0.06, D - 0.06, h, L, 0, s.roof, 0, y).frustum(W, D, h * 0.2, W * 0.84, D * 0.8, s.roof2, 0, y - 0.03);
    if (big) k.box(L + 0.3, 0.14, 0.2, s.roof2, 0, y + h - 0.06);
    return { wall: y, top: y + h + (big ? 0.08 : 0), seat: y + h * 0.4, face: d / 2 };
  }
  if (era === 1) { // 들보 끝이 벽 밖으로 나온 평평한 지붕
    const n = Math.max(2, Math.round(w / 0.62)), out = Math.min(eave, 0.14);
    k.box(w + 0.04, 0.2, d + 0.04, s.wall, 0, y).box(w - 0.2, 0.02, d - 0.2, s.roof, 0, y + 0.195).box(w + 0.07, 0.07, d + 0.07, s.trim, 0, y + 0.06);
    if (kind !== 'under') for (let i = 0; i < n; i++) k.box(0.11, 0.11, d + out * 2, s.frame, ((i + 0.5) / n - 0.5) * (w - 0.3), y - 0.16);
    return { wall: y, top: y + 0.2, seat: y + 0.2, face: d / 2 };
  }
  // 평평한 지붕에 무늬 띠, 난간 위에 고둥 모양 돌장식
  const top = y + 0.34;
  k.box(w + 0.1, 0.34, d + 0.1, s.wall, 0, y).box(w + 0.13, 0.13, d + 0.13, s.frame, 0, y + 0.05).box(w - 0.16, 0.02, d - 0.16, s.roof, 0, top - 0.005);
  if (kind === 'under') return { wall: y, top, seat: top, face: d / 2 };
  const n = Math.max(2, Math.round(w / (big ? 0.62 : 0.5)));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * w;
    for (const q of big ? [-1, 1] : [1]) k.frustum(0.24, 0.1, 0.24, 0.1, 0.1, s.wall, x, top, q * (d / 2 - 0.02)); // 고둥을 세로로 자른 모양
    if (kind === 'main') k.box(0.13, 0.11, 0.03, s.wall, x, y + 0.06, d / 2 + 0.07); // 띠에 박은 흰 원반
  }
  return { wall: y, top: top + 0.24, seat: top, face: d / 2 };
}

function block(c: Site, w: number, d: number, h: number, y: number, o: BlockOpt = {}): Block {
  const { k, s, era } = c, kind = o.roof ?? 'main', n = o.windows ?? 0, top = y + h, face = d / 2;
  if (era === 0) { // 갈대를 엮고 진흙을 바른 한 칸 집
    k.box(w, h, d, s.wall, 0, y).box(w + 0.06, h * 0.2, d + 0.06, s.base, 0, y).box(w + 0.05, 0.07, d + 0.05, s.frame, 0, top - 0.1);
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.drum(0.07, 0.09, h, 5, s.leaf, a * (w / 2), y, b * (d / 2), false);
    if (o.door) { const [x, dw, dh] = o.door; k.box(dw + 0.16, dh + 0.08, 0.1, s.frame, x, y, face).box(dw, dh, 0.08, NIGHT, x, y, face + 0.03).box(dw * 0.5, dh * 0.7, 0.04, s.roof, x - dw * 0.22, y + dh * 0.3, face + 0.08); } // 문에 드리운 갈대 자리
  } else if (era === 1) { // 흙벽돌에 흰 회칠. 아래에 돌 밑단
    k.box(w, h, d, s.wall, 0, y).box(w + 0.07, h * 0.22, d + 0.07, s.base, 0, y);
    around(w, d, n, -0.01, (x, z, ry) => k.pane(x, y + h * 0.5, z, 0.22, 0.26, s.frame, ry));
    if (o.door) { const [x, dw, dh] = o.door; k.box(dw + 0.22, dh + 0.12, 0.12, s.frame, x, y, face).box(dw, dh, 0.08, NIGHT, x, y, face + 0.03).box(dw * 0.55, dh * 0.8, 0.04, c.cloth, x + dw * 0.2, y + dh * 0.2, face + 0.08); } // 문에 드리운 천
  } else { // 흰 회칠 돌. 아래 붉은 띠, 모서리에 화산돌
    const band = Math.min(0.6, h * 0.3);
    k.box(w, h, d, s.wall, 0, y).box(w + 0.05, band, d + 0.05, s.frame, 0, y);
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.2, h, 0.2, LAVA, a * (w / 2 - 0.05), y, b * (d / 2 - 0.05));
    around(w, d, n, -0.01, (x, z, ry) => k.pane(x, y + h * 0.52, z, 0.26, 0.3, s.leaf, ry));
    if (o.door) { // 넓은 문. 위에 굵은 인방돌
      const [x, dw, dh] = o.door;
      k.box(dw + 0.3, dh + 0.2, 0.14, s.base, x, y, face).box(dw, dh, 0.1, NIGHT, x, y, face + 0.035).box(dw + 0.46, 0.14, 0.2, s.leaf, x, y + dh + 0.06, face + 0.01);
      k.box(dw * 0.5, dh * 0.84, 0.04, c.cloth, x - dw * 0.23, y + dh * 0.16, face + 0.09).box(dw * 0.5, 0.07, 0.045, s.trim, x - dw * 0.23, y + dh * 0.5, face + 0.092);
    }
  }
  const r = kind === 'none' ? { wall: top, top, seat: top, face } : roof(c, w, d, top, kind, o.eave);
  return { ...r, wall: top, face };
}

function column(c: Site, x: number, z: number, y: number, h: number, r = 0.14): void {
  const { k, s, era } = c;
  if (era === 0) k.drum(r * 0.8, r, h, 6, s.leaf, x, y, z, false); // 껍질째 쓴 통나무
  else if (era === 1) k.box(r * 1.6, h * 0.92, r * 1.6, s.frame, x, y, z).box(r * 3.6, h * 0.08, r * 1.8, s.frame, x, y + h * 0.92, z); // 네모 나무 기둥과 받침목
  else k.box(r * 2.6, h * 0.08, r * 2.6, s.base, x, y, z).box(r * 2, h * 0.84, r * 2, s.frame, x, y + h * 0.08, z).box(r * 2.6, h * 0.08, r * 2.6, s.base, x, y + h * 0.92, z); // 붉게 칠한 네모 돌기둥
}

function podium(c: Site, w: number, d: number, h: number, y: number, stairs = 0): number {
  const { k, s, era } = c, steps = Math.max(2, Math.round(h / 0.17));
  if (era === 0) k.batter(w, h, d, 0.14, s.base, 0, y).box(w - 0.4, 0.03, d - 0.4, s.roof, 0, y + h - 0.012); // 갈대를 깐 낮은 흙더미
  else if (era === 1) k.box(w - 0.06, h, d - 0.06, s.base, 0, y).box(w, 0.08, d, s.wall, 0, y + h - 0.08); // 돌과 흙을 채워 회칠한 단
  else { // 비탈진 단 두 층. 층마다 위에 곧은 띠
    const i = Math.min(h * 0.2, 0.09), w2 = w - i * 2 - 0.16, d2 = d - i * 2 - 0.16;
    k.batter(w, h * 0.5, d, i, s.base, 0, y).box(w - i * 2 + 0.05, 0.07, d - i * 2 + 0.05, s.pave, 0, y + h * 0.5 - 0.07);
    k.batter(w2, h * 0.5, d2, i, s.base, 0, y + h * 0.5).box(w2 - i * 2 + 0.05, 0.07, d2 - i * 2 + 0.05, s.pave, 0, y + h - 0.07);
  }
  if (!stairs) return y + h;
  const run = era === 2 ? h * 1.15 : h * 1.4, z0 = era === 2 ? d / 2 - 0.3 : d / 2;
  k.at(0, y, 0, 0, () => k.stairs(stairs, h, run, steps, s.pave, 0, z0));
  if (era === 2) for (const q of [-1, 1]) { // 넓적한 난간. 위 끝은 곧추선다.
    const x = q * (stairs / 2 + 0.13);
    k.beam([x, y + h * 0.82, z0 + 0.14], [x, y + 0.02, z0 + run - 0.04], 0.26, s.base).box(0.27, h * 0.3, 0.27, s.frame, x, y + h * 0.78, z0 + 0.05);
  }
  return y + h;
}

function shaft(c: Site, w: number, h: number, y: number): { y: number; w: number } {
  const { k, s, era } = c;
  if (era === 0) { // 흙을 다져 올린 단 위에 통나무 틀
    const low = h * 0.42, a = w * 0.33;
    k.frustum(w, w, low, w * 0.74, w * 0.74, s.base, 0, y);
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.beam([x * a, y + low, z * a], [x * a * 0.9, y + h, z * a * 0.9], 0.15, s.leaf);
    for (const q of [-1, 1]) k.beam([-a, y + low + 0.1, q * a], [a * 0.9, y + h - 0.2, q * a * 0.9], 0.07, s.frame).beam([q * a, y + low + 0.1, a], [q * a * 0.9, y + h - 0.2, -a * 0.9], 0.07, s.frame);
    k.box(a * 1.8 + 0.5, 0.13, a * 1.8 + 0.5, s.frame, 0, y + h);
    return { y: y + h + 0.13, w: a * 1.8 + 0.5 };
  }
  // 비탈진 네모 단 셋. 앞에 가파른 계단
  const th = h / 3, step = 0.13, slope = 0.9, top = w * (1 - step * 2) * slope;
  for (let i = 0; i < 3; i++) {
    const wi = w * (1 - step * i), yy = y + i * th;
    k.frustum(wi, wi, th, wi * slope, wi * slope, i === 0 && era === 2 ? s.base : s.wall, 0, yy).box(wi * slope + 0.07, 0.08, wi * slope + 0.07, era === 2 ? s.frame : s.base, 0, yy + th - 0.08);
  }
  for (let i = 0; i < 8; i++) k.box(w * 0.3, 0.07, 0.12, s.pave, 0, y + h * (0.06 + i * 0.118), w / 2 - 0.02 - (i / 7) * (w - top) * 0.5);
  return { y: y + h, w: top };
}

function parapet(c: Site, len: number, t: number, y: number): number {
  const { k, s, era } = c, n = Math.max(2, Math.round(len / 0.8)), md = Math.min(0.3, t), z = (t - md) / 2;
  if (era === 0) { // 갈대 묶음을 눕혀 엮은 난간
    for (let i = 0; i <= n; i++) k.box(0.09, 0.46, 0.09, s.leaf, (i / n - 0.5) * (len - 0.1), y, z);
    k.box(len, 0.12, 0.1, s.roof, 0, y + 0.3, z);
    return y + 0.46;
  }
  k.box(len, 0.08, t, era === 2 ? s.frame : s.base, 0, y);
  for (let i = 0; i < n; i++) { // 계단 모양 총안
    const x = ((i + 0.5) / n - 0.5) * len, mw = (len / n) * 0.62;
    k.box(mw, 0.2, md, s.wall, x, y + 0.08, z).box(mw * 0.46, 0.18, md, s.wall, x, y + 0.28, z);
  }
  return y + 0.46;
}

function clutter(c: Site, x: number, z: number, y = 0): void {
  const { k, s, era } = c;
  if (era === 0) { // 갈대 자리와 조롱박, 옥수수 바구니
    k.box(0.8, 0.03, 0.5, s.roof, x - 0.2, y, z + 0.15).bead(0.16, '#c9a24c', x - 0.4, y + 0.14, z + 0.1, 0.9).bead(0.12, '#b98a3c', x - 0.1, y + 0.11, z + 0.25, 0.9);
    k.drum(0.24, 0.17, 0.24, 6, s.roof2, x + 0.45, y, z - 0.1).bead(0.16, '#e3c04a', x + 0.45, y + 0.24, z - 0.1, 0.6);
  } else if (era === 1) { // 붉은 띠 항아리와 맷돌
    k.pot(x - 0.3, y, z, 1.3, '#b8683c', s.trim).pot(x + 0.15, y, z + 0.25, 0.95, '#c98a55', s.accent);
    k.box(0.5, 0.14, 0.3, '#7d7770', x + 0.55, y, z - 0.15).box(0.34, 0.08, 0.12, '#6a645e', x + 0.55, y + 0.14, z - 0.15);
  } else { // 향을 피우는 돌 화로와 꽃 단지
    k.drum(0.12, 0.2, 0.42, 6, s.base, x - 0.3, y, z, false).drum(0.26, 0.14, 0.2, 6, s.frame, x - 0.3, y + 0.42, z).bead(0.12, '#ffb45a', x - 0.3, y + 0.66, z, 1.2, true);
    k.pot(x + 0.35, y, z + 0.1, 1.2, s.trim, s.wall).bead(0.17, '#e8c24a', x + 0.35, y + 0.6, z + 0.1, 0.8);
  }
}

export const aztec: CivBuild = { name: '아즈텍', styles, podium, block, roof, column, shaft, parapet, clutter };
