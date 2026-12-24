import { around, gable, NIGHT } from './common';
import type { Block, BlockOpt, CivBuild, RoofKind, Site, Style } from './types';

// 중국 (안쪽 아이디 `seori`). 모습의 기준은 문명 설계 글(docs/08-civilizations.md)의 "5. 중국"이다.
// 첫불은 땅 가까이 내려온 가파른 이엉의 움집, 돌터는 다진 흙단 위의 흰 흙벽과 잿빛 기와 맞배,
// 큰길은 붉은 기둥과 들보가 드러난 흰 벽에 사방으로 흐르는 곧은 처마의 지붕.
// 처마를 크게 치켜올리거나 노란 기와, 용 조각을 쓰지 않는다(뒤 시대의 것이다).
const styles: [Style, Style, Style] = [
  { wall: '#b98a62', frame: '#5f452f', base: '#9a7a55', pave: '#a68a63', roof: '#a8925c', roof2: '#85713f', trim: '#2c2522', accent: '#a24a30', leaf: '#5a4030' },
  { wall: '#e6dcc6', frame: '#6d3a2c', base: '#b79a6c', pave: '#a9a08e', roof: '#6e757c', roof2: '#565c63', trim: '#c9973f', accent: '#3a55b4', leaf: '#7a2e24' },
  { wall: '#f0e8d8', frame: '#9c3328', base: '#c0a67a', pave: '#b0aca2', roof: '#5f676f', roof2: '#474e56', trim: '#d9b24c', accent: '#3a55b4', leaf: '#8c2f26' },
];
const LAYER = '#8f7a55'; // 다진 흙의 가로 줄

function roof(c: Site, w: number, d: number, y: number, kind: RoofKind = 'main', eave = 9): Block {
  const { k, s, era } = c, big = kind !== 'small';
  if (era === 0) { // 땅 가까이 내려온 가파른 이엉: 둥근 고깔과 네모뿔
    const e = Math.min(eave, big ? 0.34 : 0.2), W = w + e * 2, D = d + e * 2, h = Math.min(W, D) * 0.62, round = Math.abs(w - d) < 0.4;
    if (round) k.drum(0.07, 1, h, big ? 10 : 8, s.roof, 0, y, 0, true, W / 2, D / 2);
    else k.frustum(W, D, h, Math.max(0.2, W - D), 0, s.roof, 0, y).box(Math.max(0.2, W - D) + 0.24, 0.1, 0.2, s.roof2, 0, y + h - 0.04);
    if (round && big) k.drum(0.2, 0.26, 0.1, 6, s.roof2, 0, y + h * 0.8, 0, false); // 꼭대기를 묶은 띠
    return { wall: y, top: y + h, seat: y + h * 0.5, face: d / 2 };
  }
  if (era === 1 && kind === 'under') { // 위층 둘레에 두르는 기와 차양
    const E = Math.min(eave, 0.34), W = w + E * 2, D = d + E * 2;
    k.box(W, 0.06, D, s.roof2, 0, y - 0.01).frustum(W, D, 0.32, w * 0.72, d * 0.72, s.roof, 0, y + 0.05);
    return { wall: y, top: y + 0.37, seat: y + 0.37, face: d / 2 };
  }
  if (era === 1) { // 낮은 맞배, 잿빛 기와. 용마루가 곧고 처마가 앞뒤로 내려온다.
    const e = Math.min(eave, big ? 0.4 : 0.2), D = d + e * 2, W = w + Math.min(eave, big ? 0.22 : 0.12) * 2, h = (D / 2) * 0.47, x = W / 2 + 0.012, a = D / 2 - 0.3, hy = y + h * (a / (D / 2)) - 0.02;
    gable(k, D, W, h, s.roof, y, true);
    k.box(W + 0.04, 0.1, 0.16, s.roof2, 0, y + h - 0.03);
    if (a > 0.2) k.tri([x, y + 0.02, a], [x, y + 0.02, -a], [x, hy, 0], s.wall).tri([-x, y + 0.02, -a], [-x, y + 0.02, a], [-x, hy, 0], s.wall);
    return { wall: y, top: y + h + 0.07, seat: y + h * 0.3, face: d / 2 };
  }
  // 사방으로 흐르는 지붕. 처마가 곧고 깊으며 용마루 양끝이 조금 들린다.
  const e = Math.min(eave, big ? 0.55 : 0.24), W = w + e * 2, D = d + e * 2, h = (Math.min(W, D) / 2) * 0.52, L = Math.max(W * 0.22, W - D * 0.9);
  k.box(W, 0.07, D, s.roof2, 0, y - 0.01);
  if (kind === 'under') { k.frustum(W, D, h * 0.5, w * 0.7, d * 0.7, s.roof, 0, y + 0.06); return { wall: y, top: y + 0.06 + h * 0.5, seat: y + 0.06 + h * 0.5, face: d / 2 }; }
  k.frustum(W, D, h, L, 0, s.roof, 0, y + 0.06).box(L + 0.16, 0.1, 0.16, s.roof2, 0, y + h + 0.02);
  for (const q of [-1, 1]) {
    k.box(0.16, 0.2, 0.16, s.roof2, q * (L / 2 + 0.06), y + h + 0.02);
    if (kind === 'main') for (const v of [-1, 1]) k.beam([(q * L) / 2, y + h + 0.05, 0], [(q * W) / 2, y + 0.1, (v * D) / 2], 0.09, s.roof2); // 내림마루
  }
  return { wall: y, top: y + h + 0.22, seat: y + h * 0.4, face: d / 2 };
}

function block(c: Site, w: number, d: number, h: number, y: number, o: BlockOpt = {}): Block {
  const { k, s, era } = c, kind = o.roof ?? 'main', n = o.windows ?? 0, face = d / 2;
  if (era === 0) { // 움집: 낮은 진흙 벽에 큰 지붕. 둘레에 흙 둔덕, 앞에 비탈 입구
    const low = kind === 'none' ? h : h * 0.45, top = y + low, bank = Math.min(o.eave ?? 0.22, 0.22);
    k.batter(w + bank * 2, 0.22, d + bank * 2, bank * 0.9, s.base, 0, y).box(w, low, d, s.wall, 0, y);
    const r = kind === 'none' ? { wall: top, top, seat: top, face } : roof(c, w, d, top, kind, o.eave);
    if (o.door) {
      const [x, dw, dh] = o.door, ph = Math.min(dh, low + 0.55), z = face + 0.42;
      k.box(dw, ph, 0.5, NIGHT, x, y, z - 0.26).box(dw * 0.42, ph * 0.5, 0.04, c.cloth, x + dw * 0.26, y + ph * 0.5, z);
      for (const q of [-1, 1]) k.box(0.11, ph, 0.11, s.frame, x + q * (dw / 2 + 0.05), y, z);
      k.at(x, 0, z - 0.3, 0, () => gable(k, dw + 0.5, 0.8, 0.3, s.roof, y + ph, false, 0.07));
    }
    return { ...r, wall: top, face };
  }
  const top = y + h, bays = Math.max(2, Math.round(w / 1.2));
  if (era === 1) { // 나무 기둥 사이 흰 흙벽. 아래는 구운 벽돌
    k.box(w, h, d, s.wall, 0, y).box(w + 0.06, h * 0.3, d + 0.06, s.base, 0, y).box(w + 0.1, 0.12, d + 0.1, s.frame, 0, top - 0.12);
    for (let i = 0; i <= bays; i++) k.box(0.13, h - 0.1, 0.13, s.frame, (i / bays - 0.5) * w, y, d / 2);
    for (const q of [-1, 1]) k.box(0.13, h - 0.1, 0.13, s.frame, (q * w) / 2, y, -d / 2);
    around(w, d, n, -0.01, (x, z, ry) => k.pane(x, y + h * 0.48, z, 0.3, 0.3, s.frame, ry));
  } else { // 흰 벽에 붉은 기둥과 들보가 드러남. 세로 살창
    k.box(w, h, d, s.wall, 0, y).box(w + 0.06, h * 0.14, d + 0.06, s.base, 0, y).box(w + 0.08, 0.08, d + 0.08, s.frame, 0, y + h * 0.5).box(w + 0.22, 0.12, d + 0.22, s.frame, 0, top - 0.12);
    for (let i = 0; i <= bays; i++) for (const q of [-1, 1]) k.box(0.14, h - 0.1, 0.14, s.frame, (i / bays - 0.5) * w, y, (q * d) / 2);
    around(w, d, n, -0.01, (x, z, ry) => k.pane(x, y + h * 0.56, z, 0.34, h * 0.26, s.frame, ry).box(0.04, h * 0.26, 0.05, s.frame, x + Math.sin(ry) * 0.05, y + h * 0.56, z + Math.cos(ry) * 0.05, ry));
  }
  if (o.door) { // 문에 청동 고리
    const [x, dw, dh] = o.door;
    k.box(dw + 0.2, dh + 0.12, 0.14, s.frame, x, y, face).box(dw, dh, 0.1, s.leaf, x, y, face + 0.04);
    for (const q of [-1, 1]) k.box(0.07, 0.07, 0.04, s.trim, x + q * dw * 0.14, y + dh * 0.52, face + 0.1);
  }
  const r = kind === 'none' ? { wall: top, top, seat: top, face } : roof(c, w, d, top, kind, o.eave);
  return { ...r, wall: top, face };
}

function column(c: Site, x: number, z: number, y: number, h: number, r = 0.13): void {
  const { k, s, era } = c;
  if (era === 0) k.drum(r * 0.95, r * 1.15, h, 6, s.frame, x, y, z, false); // 굵은 통나무
  else if (era === 1) k.box(r * 2.5, 0.08, r * 2.5, s.base, x, y, z).drum(r * 0.88, r, h - 0.08, 7, s.leaf, x, y + 0.08, z, false); // 붉은 칠 기둥, 돌 받침
  else { // 붉은 기둥 위에 되 하나와 팔 셋
    k.box(r * 2.5, 0.08, r * 2.5, s.base, x, y, z).drum(r * 0.88, r, h * 0.84 - 0.08, 7, s.frame, x, y + 0.08, z, false);
    k.box(r * 2.2, h * 0.08, r * 2.2, s.leaf, x, y + h * 0.84, z).box(r * 5.4, h * 0.08, r * 1.5, s.leaf, x, y + h * 0.92, z);
  }
}

function podium(c: Site, w: number, d: number, h: number, y: number, stairs = 0): number {
  const { k, s, era } = c, steps = Math.max(2, Math.round(h / 0.17));
  if (era === 0) k.batter(w, h, d, 0.16, s.base, 0, y);
  else if (era === 1) { // 겹겹이 다진 흙단. 가로 줄무늬가 보인다.
    k.batter(w, h, d, 0.05, s.base, 0, y);
    for (const t of [0.36, 0.7]) k.box(w - 0.1 * t + 0.02, 0.035, d - 0.1 * t + 0.02, LAYER, 0, y + h * t);
  } else { // 다진 흙단 두 층, 벽돌로 두름
    k.box(w, h * 0.5, d, s.base, 0, y).box(w + 0.06, 0.07, d + 0.06, s.pave, 0, y + h * 0.5 - 0.07);
    k.box(w - 0.5, h * 0.5, d - 0.5, s.base, 0, y + h * 0.5).box(w - 0.44, 0.07, d - 0.44, s.pave, 0, y + h - 0.07);
  }
  if (!stairs) return y + h;
  if (era < 2) k.at(0, y, 0, 0, () => k.stairs(stairs, h, h * 1.5, steps, s.pave, 0, d / 2));
  else for (const q of [-1, 1]) k.at(0, y, 0, 0, () => k.stairs(stairs * 0.4, h, h * 1.3, steps, s.pave, q * stairs * 0.34, d / 2 - 0.25)); // 앞에 계단 둘
  return y + h;
}

function shaft(c: Site, w: number, h: number, y: number): { y: number; w: number } {
  const { k, s, era } = c;
  if (era === 0) { // 다진 흙 망대
    k.frustum(w, w, h, w * 0.78, w * 0.78, s.wall, 0, y);
    for (const t of [0.3, 0.6]) k.box(w * (1 - 0.22 * t) + 0.03, 0.05, w * (1 - 0.22 * t) + 0.03, LAYER, 0, y + h * t);
    return { y: y + h, w: w * 0.78 };
  }
  // 위로 갈수록 좁아지는 층집. 층마다 짧은 처마
  const floors = h > 3.4 ? 3 : 2, fh = h / floors;
  for (let i = 0; i < floors; i++) {
    const wi = w * (1 - 0.13 * i), yy = y + i * fh;
    k.box(wi, fh, wi, s.wall, 0, yy).box(wi + 0.05, 0.09, wi + 0.05, s.frame, 0, yy + fh - 0.3);
    if (i === 0) k.box(wi + 0.06, fh * 0.3, wi + 0.06, s.base, 0, yy);
    else k.pane(0, yy + fh * 0.3, wi / 2 + 0.01, 0.3, fh * 0.3, s.frame);
    if (era === 2) for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.12, fh, 0.12, s.frame, (a * wi) / 2, yy, (b * wi) / 2);
    if (i < floors - 1) k.frustum(wi + 0.36, wi + 0.36, 0.2, wi * 0.87, wi * 0.87, s.roof, 0, yy + fh - 0.06).box(wi + 0.36, 0.05, wi + 0.36, s.roof2, 0, yy + fh - 0.1);
  }
  return { y: y + h, w: w * (1 - 0.13 * (floors - 1)) };
}

function parapet(c: Site, len: number, t: number, y: number): number {
  const { k, s, era } = c;
  if (era === 0) { k.frustum(len, t + 0.16, 0.26, len, 0, s.roof, 0, y); return y + 0.26; } // 비를 막는 이엉 덮개
  // 기와를 얹은 담 지붕
  k.box(len, 0.06, t + 0.2, s.roof2, 0, y).frustum(len, t + 0.2, 0.26, len, 0, s.roof, 0, y + 0.05).box(len, 0.07, 0.1, s.roof2, 0, y + 0.29);
  return y + 0.36;
}

function clutter(c: Site, x: number, z: number, y = 0): void {
  const { k, s, era } = c;
  if (era === 0) { // 검은 무늬를 두른 붉은 항아리와 땔감
    k.pot(x - 0.3, y, z, 1.3, s.accent, s.trim).pot(x + 0.2, y, z + 0.25, 0.95, '#b25a3a', s.trim);
    for (let i = 0; i < 3; i++) k.box(0.13, 0.13, 0.7, i % 2 ? '#8b6343' : '#a57a53', x + 0.5 + (i % 2) * 0.08, y + i * 0.11, z - 0.2);
  } else if (era === 1) { // 기와 더미와 물독
    for (let i = 0; i < 3; i++) k.box(0.5, 0.09, 0.34, i % 2 ? s.roof2 : s.roof, x + 0.35, y + i * 0.09, z - 0.05);
    k.pot(x - 0.3, y, z + 0.1, 1.5, '#7d6b58', s.trim);
  } else { // 붉은 등 받침과 물독
    k.box(0.34, 0.16, 0.34, s.base, x - 0.3, y, z).drum(0.05, 0.07, 0.8, 5, s.frame, x - 0.3, y + 0.16, z, false).lamp(x - 0.3, y + 0.96, z, 1, s.frame, '#ffb45a');
    k.pot(x + 0.35, y, z + 0.1, 1.5, '#6f6a64', s.trim);
  }
}

export const china: CivBuild = { name: '중국', styles, podium, block, roof, column, shaft, parapet, clutter };
