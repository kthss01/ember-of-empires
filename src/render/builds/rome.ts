import { around, CREAM, gable, NIGHT } from './common';
import type { Block, BlockOpt, CivBuild, RoofKind, Site, Style } from './types';

// 로마 (안쪽 아이디 `moru`). 모습의 기준은 문명 설계 글(docs/08-civilizations.md)의 "3. 로마"이다.
// 첫불은 진흙을 바른 타원 오두막과 가파른 이엉, 돌터는 돌 기단과 낮은 붉은 기와 맞배, 큰길은 붉은 벽돌과 아치 창과 흰 돌 기둥.
// 유적 하나를 그대로 베끼지 않고, 확인한 모양의 규칙만 써서 새로 그린다.
const styles: [Style, Style, Style] = [
  { wall: '#c9ac7c', frame: '#6a4a32', base: '#a08a68', pave: '#a8926e', roof: '#b39a5e', roof2: '#8b7440', trim: '#8a6a42', accent: '#7a4a32', leaf: '#5a4030' },
  { wall: '#e2d3b4', frame: '#7a5136', base: '#b9a37c', pave: '#b8a688', roof: '#b4573a', roof2: '#8f4029', trim: '#8c2f28', accent: '#2f2a28', leaf: '#6b4028' },
  { wall: '#ece2cf', frame: '#b5583c', base: '#cfc6b4', pave: '#d8d0c0', roof: '#b9543a', roof2: '#933d29', trim: '#d9ab4a', accent: '#a8282c', leaf: '#7c4a2c' },
];

function roof(c: Site, w: number, d: number, y: number, kind: RoofKind = 'main', eave = 9): Block {
  const { k, s, era } = c, big = kind !== 'small';
  if (era === 0) { // 가파른 이엉. 용마루에 X로 엇건 나무
    const e = Math.min(eave, big ? 0.3 : 0.18), W = w + e * 2, D = d + e * 2, h = Math.min(W, D) * 0.5 + (big ? 0.12 : 0);
    k.drum(0.13, 1, h, big ? 12 : 8, s.roof, 0, y - 0.1, 0, true, W / 2, D / 2).drum(1.0, 1.04, 0.09, big ? 12 : 8, s.roof2, 0, y - 0.13, 0, false, W / 2, D / 2);
    if (kind === 'main') for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * W * 0.07, y + h - 0.42, v * 0.3], [q * W * 0.07, y + h + 0.22, -v * 0.24], 0.06, s.frame);
    return { wall: y, top: y + h - 0.1, seat: y + h * 0.4, face: d / 2 };
  }
  if (kind === 'under') { // 위층 둘레에 두르는 낮은 기와 차양
    const E = Math.min(eave, 0.3), W = w + E * 2, D = d + E * 2;
    k.box(W, 0.07, D, s.roof2, 0, y - 0.02).frustum(W, D, 0.3, w * 0.74, d * 0.74, s.roof, 0, y + 0.05);
    return { wall: y, top: y + 0.35, seat: y + 0.35, face: d / 2 };
  }
  // 낮은 기와 맞배. 박공이 앞을 본다.
  const e = Math.min(eave, big ? 0.42 : 0.2), W = w + e * 2, D = d + Math.min(eave, big ? 0.26 : 0.14) * 2, h = (W / 2) * (era === 1 ? 0.33 : 0.37);
  gable(k, W, D, h, s.roof, y);
  k.box(0.15, 0.08, D + 0.02, s.roof2, 0, y + h - 0.03);
  const a = W / 2 - 0.34, z = D / 2 + 0.012;
  if (a > 0.25) k.tri([-a, y + 0.02, z], [a, y + 0.02, z], [0, y + h * (a / (W / 2)) - 0.02, z], s.wall).tri([a, y + 0.02, -z], [-a, y + 0.02, -z], [0, y + h * (a / (W / 2)) - 0.02, -z], s.wall);
  if (kind === 'main') {
    for (const q of [-1, 1]) for (const t of [-1, 0, 1]) k.box(0.1, 0.13, 0.16, era === 1 ? s.trim : s.roof2, q * (W / 2 - 0.03), y - 0.08, t * (D / 2 - 0.1)); // 처마 끝 막새
    if (era === 2) k.bead(0.11, s.trim, 0, y + h + 0.1, D / 2 - 0.05).bead(0.09, s.trim, 0, y + h * 0.36, z + 0.02); // 박공의 금빛 꾸밈
  }
  return { wall: y, top: y + h, seat: y + h * 0.3, face: d / 2 };
}

function block(c: Site, w: number, d: number, h: number, y: number, o: BlockOpt = {}): Block {
  const { k, s, era } = c, kind = o.roof ?? 'main', n = o.windows ?? 0, top = y + h;
  let face = d / 2;
  if (era === 0) { // 나뭇가지에 진흙을 바른 타원 오두막
    k.drum(0.95, 1, h, 12, s.wall, 0, y, 0, false, w / 2, d / 2).drum(1.03, 1.05, h * 0.2, 12, s.base, 0, y, 0, false, w / 2, d / 2);
    if (o.door) {
      const [x, dw, dh] = o.door;
      face = (d / 2) * Math.sqrt(Math.max(0.2, 1 - ((2 * x) / w) ** 2)) * 0.97;
      k.box(dw + 0.16, dh + 0.1, 0.16, s.frame, x, y, face - 0.04).box(dw, dh, 0.1, NIGHT, x, y, face + 0.01).box(dw * 0.45, dh * 0.6, 0.04, c.cloth, x - dw * 0.24, y + dh * 0.4, face + 0.07);
      for (const q of [-1, 1]) k.drum(0.055, 0.07, dh + 0.12, 5, s.frame, x + q * (dw / 2 + 0.16), y, face + 0.3, false); // 작은 현관 기둥 둘
      k.box(dw + 0.6, 0.07, 0.5, s.roof2, x, y + dh + 0.12, face + 0.14);
    }
  } else if (era === 1) { // 아래는 네모 돌, 위는 회반죽. 붉고 검은 띠
    k.box(w, h, d, s.wall, 0, y).box(w + 0.08, h * 0.36, d + 0.08, s.base, 0, y);
    k.box(w + 0.05, 0.1, d + 0.05, s.trim, 0, top - 0.2).box(w + 0.05, 0.04, d + 0.05, s.accent, 0, top - 0.25);
    around(w, d, n, -0.01, (x, z, ry) => k.pane(x, y + h * 0.5, z, 0.24, 0.3, s.frame, ry));
    if (o.door) { const [x, dw, dh] = o.door; k.box(dw + 0.24, dh + 0.14, 0.14, s.frame, x, y, face).box(dw, dh, 0.1, s.leaf, x, y, face + 0.04).box(dw + 0.4, 0.08, 0.2, s.base, x, y + dh + 0.14, face); }
  } else { // 붉은 벽돌과 회반죽, 반원 아치 창과 납작 기둥
    k.box(w, h, d, s.wall, 0, y).box(w + 0.08, h * 0.26, d + 0.08, s.frame, 0, y).box(w + 0.16, 0.1, d + 0.16, s.base, 0, top - 0.1);
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.18, h - 0.1, 0.18, s.base, a * (w / 2 - 0.02), y, b * (d / 2 - 0.02));
    around(w, d, n, -0.012, (x, z, ry) => k.arch(x, y + h * 0.36, z, 0.46, h * 0.44 + 0.1, s.frame, ry).arch(x + Math.sin(ry) * 0.012, y + h * 0.36 + 0.05, z + Math.cos(ry) * 0.012, 0.32, h * 0.44, '#ffce7a', ry, true));
    if (o.door) { const [x, dw, dh] = o.door; k.box(dw + 0.3, dh + 0.06, 0.16, s.base, x, y, face).arch(x, y, face + 0.085, dw + 0.06, dh + dw * 0.5, s.accent).arch(x, y, face + 0.1, dw - 0.08, dh + dw * 0.5 - 0.08, s.leaf); }
  }
  const r = kind === 'none' ? { wall: top, top, seat: top, face } : roof(c, w, d, top, kind, o.eave);
  return { ...r, wall: top, face };
}

function column(c: Site, x: number, z: number, y: number, h: number, r = 0.14): void {
  const { k, s, era } = c;
  if (era === 0) k.drum(r * 0.75, r * 0.95, h, 6, '#b99c70', x, y, z, false); // 껍질 벗긴 통나무
  else if (era === 1) k.drum(r * 0.78, r, h * 0.93, 8, s.pave, x, y, z, false).drum(r * 1.4, r * 0.85, h * 0.07, 8, s.pave, x, y + h * 0.93, z); // 민무늬 기둥과 납작한 둥근 머리
  else { // 네모 받침, 홈 기둥, 잎이 두 층인 머리
    k.box(r * 2.5, h * 0.06, r * 2.5, s.base, x, y, z).drum(r * 0.84, r, h * 0.8, 10, s.pave, x, y + h * 0.06, z, false);
    k.drum(r * 1.25, r * 0.9, h * 0.07, 8, s.trim, x, y + h * 0.86, z, false).drum(r * 1.55, r * 1.1, h * 0.07, 8, s.trim, x, y + h * 0.93, z);
  }
}

function podium(c: Site, w: number, d: number, h: number, y: number, stairs = 0): number {
  const { k, s, era } = c;
  if (era === 0) k.box(w, 0.04, d, '#6b5a44', 0, y).box(w - 0.2, h, d - 0.2, s.base, 0, y); // 낮은 바닥과 가장자리 도랑
  else if (era === 1) k.box(w, h * 0.5, d, s.base, 0, y).box(w - 0.14, h * 0.5, d - 0.14, s.pave, 0, y + h * 0.5); // 네모 돌 두 단
  else k.box(w - 0.1, h, d - 0.1, s.base, 0, y).box(w, 0.09, d, s.pave, 0, y + h - 0.09).box(w, 0.1, d, s.pave, 0, y); // 흰 돌 기단
  if (stairs) k.at(0, y, 0, 0, () => k.stairs(stairs, h, h * 1.5, Math.max(2, Math.round(h / 0.17)), s.pave, 0, d / 2));
  return y + h;
}

function shaft(c: Site, w: number, h: number, y: number): { y: number; w: number } {
  const { k, s, era } = c, a = w / 2;
  if (era === 0) { // 네모 나무 망루
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.beam([x * a, y, z * a], [x * a * 0.8, y + h, z * a * 0.8], 0.17, s.frame);
    for (const q of [-1, 1]) for (const [lo, hi] of [[0.06, 0.48], [0.5, 0.92]]) {
      k.beam([-a * 0.96, y + h * lo, q * a * 0.96], [a * 0.84, y + h * hi, q * a * 0.84], 0.08, s.trim).beam([q * a * 0.96, y + h * lo, a * 0.96], [q * a * 0.84, y + h * hi, -a * 0.84], 0.08, s.trim);
    }
    for (let i = 0; i < 7; i++) k.box(0.5, 0.06, 0.08, '#b99c70', 0, y + h * (0.1 + i * 0.125), a * (1.02 - i * 0.028) + 0.06); // 사다리
    k.box(w * 0.8 + 0.3, 0.14, w * 0.8 + 0.3, s.frame, 0, y + h);
    return { y: y + h + 0.14, w: w * 0.8 + 0.3 };
  }
  k.frustum(w, w, h, w * 0.86, w * 0.86, era === 1 ? s.base : s.wall, 0, y).box(w * 0.91 + 0.08, 0.12, w * 0.91 + 0.08, era === 1 ? s.pave : s.base, 0, y + h * 0.62);
  if (era === 2) k.frustum(w + 0.02, w + 0.02, h * 0.24, w * 0.966 + 0.04, w * 0.966 + 0.04, s.frame, 0, y);
  return { y: y + h, w: w * 0.86 };
}

function parapet(c: Site, len: number, t: number, y: number): number {
  const { k, s, era } = c, n = Math.max(2, Math.round(len / 0.85)), md = Math.min(0.3, t), z = (t - md) / 2;
  if (era === 0) { // 말뚝을 엮은 가슴막이
    for (let i = 0; i <= n; i++) k.box(0.09, 0.5, 0.09, s.frame, (i / n - 0.5) * (len - 0.1), y, z);
    k.box(len, 0.07, 0.06, s.trim, 0, y + 0.4, z).box(len, 0.07, 0.06, s.trim, 0, y + 0.18, z);
    return y + 0.5;
  }
  k.box(len, 0.1, t, s.pave, 0, y);
  for (let i = 0; i < n; i++) k.box((len / n) * 0.56, 0.4, md, era === 1 ? s.base : s.wall, ((i + 0.5) / n - 0.5) * len, y + 0.1, z); // 네모 총안
  return y + 0.5;
}

function clutter(c: Site, x: number, z: number, y = 0): void {
  const { k, s, era } = c;
  if (era === 0) { // 항아리와 양털 말리는 틀
    k.pot(x - 0.45, y, z + 0.1, 1.1, '#b5703f', s.trim);
    for (const q of [-1, 1]) k.box(0.07, 1, 0.07, s.frame, x + 0.25 + q * 0.4, y, z);
    k.box(0.95, 0.06, 0.06, s.frame, x + 0.25, y + 0.95, z).box(0.6, 0.5, 0.1, CREAM, x + 0.25, y + 0.42, z);
  } else if (era === 1) { // 기름 항아리와 구운 흙판 더미
    k.pot(x - 0.3, y, z, 1.3, '#b5653f', s.accent).pot(x + 0.15, y, z + 0.25, 1, '#c27a4c', s.accent);
    k.box(0.55, 0.12, 0.4, s.trim, x + 0.55, y, z - 0.15).box(0.5, 0.1, 0.36, s.roof, x + 0.57, y + 0.12, z - 0.13);
  } else { // 놋쇠 등잔과 월계수 화분
    k.drum(0.05, 0.12, 1.05, 5, s.trim, x - 0.35, y, z, false).lamp(x - 0.35, y + 1.05, z, 0.9, s.trim);
    k.box(0.46, 0.34, 0.46, s.base, x + 0.3, y, z).bead(0.34, '#5d8a4a', x + 0.3, y + 0.62, z, 1.15);
  }
}

export const rome: CivBuild = { name: '로마', styles, podium, block, roof, column, shaft, parapet, clutter };
