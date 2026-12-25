import * as THREE from 'three';
import { around, banner, BRONZE, CREAM, eaveRoom, fire, gable, GOLD, NIGHT, place, plinth, ROCK, still, yard } from './common';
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

/** 화톳마루: 큰 타원 오두막 → 높은 기단과 깊은 현관 → 세 칸 아치 문의 회의당 */
function hall(c: Site): boolean {
  const { k, s, era } = c, y0 = yard(c);
  if (era === 0) { // 우두머리의 큰 타원 오두막. 앞마당에 꺼뜨리지 않는 불
    k.at(0, 0, -0.5, 0, () => {
      const b = block(c, 4.6, 3.6, 1.7, podium(c, 5, 4.2, 0.3, y0), { door: [0, 1.1, 1.45], roof: 'none' }), y = b.wall - 0.1, rh = 3.4;
      k.drum(0.3, 1, rh, 14, s.roof, 0, y, 0, true, 2.55, 2.05).drum(1, 1.04, 0.1, 14, s.roof2, 0, y - 0.04, 0, false, 2.55, 2.05);
      for (const a of [-1, 1]) for (const q of [-1, 1]) k.box(0.08, 0.5, 0.08, s.frame, a * 0.4, y + rh - 0.1, q * 0.3);
      k.drum(0.06, 1, 0.75, 8, s.roof2, 0, y + rh + 0.35, 0, true, 0.85, 0.7); // 연기 구멍 덮개
      for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * 0.25, y + rh + 0.7, v * 0.3], [q * 0.25, y + rh + 1.45, -v * 0.26], 0.06, s.frame);
    });
    place(c, 2.8, 0.8, 1.5, 1.3, 1.05, y0, { door: [0, 0.5, 0.8], roof: 'small' }); // 곁의 곳간 오두막
    for (let i = 0; i < 11; i++) { const a = 2.05 + i * 0.218, x = Math.sin(a) * 3.95, z = Math.cos(a) * 3.95; k.drum(0.1, 0.12, 1.3, 5, s.frame, x, y0, z, false).cone(0.1, 0.22, 5, s.frame, x, y0 + 1.3, z); } // 뒤를 두른 말뚝
    k.drum(0.7, 0.8, 0.18, 9, ROCK, 0, y0, 2.75).flame(0, y0 + 0.12, 2.75, 1.6);
    for (const q of [-1, 1]) banner(c, q * 2.3, y0, 2.4, 7.6, q);
    clutter(c, -2.3, 2.5, y0);
    return true;
  }
  if (era === 1) { // 높은 기단 위, 기둥 넷이 선 깊은 현관
    const h = 4;
    k.at(0, 0, -0.85, 0, () => {
      const y = podium(c, 4.4, 5, 1.5, y0, 2.4);
      k.at(0, 0, -1, 0, () => { block(c, 3.7, 2.7, h, y, { windows: 2, door: [0, 1.2, 2.5], roof: 'none' }); });
      for (const x of [-1.6, -0.55, 0.55, 1.6]) column(c, x, 2.1, y, h, 0.2);
      for (const q of [-1, 1]) column(c, q * 1.6, 1.15, y, h, 0.2);
      k.box(3.8, 0.34, 4.7, s.pave, 0, y + h, -0.05).box(3.9, 0.1, 4.8, s.trim, 0, y + h + 0.34, -0.05);
      const r = roof(c, 3.8, 4.7, y + h + 0.44, 'main', eaveRoom(c, 3.8, 4.7, 0, -0.9));
      k.drum(0.1, 0.16, 0.36, 6, s.trim, 0, r.top, 2.4).bead(0.2, GOLD, 0, r.top + 0.5, 2.4, 1.2); // 박공 꼭대기의 꾸밈
      for (const q of [-1, 1]) { k.box(0.42, 1.6, 2, s.base, q * 1.45, y0, 3.5); fire(c, q * 1.45, y0 + 1.6, 4, 1); } // 계단 옆 돌 받침과 불
    });
    for (const q of [-1, 1]) banner(c, q * 3, y0, 0.9, 9, q);
    clutter(c, -2.7, 2, y0);
    return true;
  }
  // 큰길: 세 칸 아치 문이 있는 회의당
  k.at(0, 0, -0.5, 0, () => {
    const y = podium(c, 5.8, 4.8, 1.3, y0, 3), P = 3.4;
    let low = still(y, 0);
    k.at(0, 0, -0.5, 0, () => { low = block(c, 5, 3.2, 4, y, { windows: 2, roof: 'under', eave: 0.3 }); });
    k.box(4.4, P, 0.8, s.pave, 0, y, 1.5).box(4.6, 0.16, 1, s.base, 0, y + P, 1.5).box(4.44, 0.26, 0.84, s.frame, 0, y, 1.5); // 앞에 내단 현관
    for (const x of [-1.4, 0, 1.4]) k.arch(x, y, 1.905, 1, P - 0.55, NIGHT);
    k.arch(0, y, 1.912, 0.8, P - 0.8, s.leaf);
    for (const x of [-2.1, -0.7, 0.7, 2.1]) k.box(0.22, P, 0.1, s.base, x, y, 1.93).box(0.3, 0.12, 0.14, s.trim, x, y + P - 0.2, 1.93);
    k.box(2.6, 0.5, 0.1, s.accent, 0, y + P + 0.16, 1.82).box(2.2, 0.08, 0.02, s.trim, 0, y + P + 0.37, 1.875); // 글을 새긴 판
    for (const q of [-1, 1]) k.bead(0.17, GOLD, q * 2.05, y + P + 0.34, 1.7, 1.2);
    k.at(0, 0, -0.5, 0, () => { // 위층. 아치 창 셋과 박공
      const up = block(c, 3.4, 2.2, 2.8, low.seat, { windows: 1, eave: 0.42 });
      for (const x of [-0.95, 0, 0.95]) k.arch(x, low.seat + 0.7, up.face + 0.012, 0.62, 1.6, s.frame).arch(x, low.seat + 0.76, up.face + 0.024, 0.46, 1.46, '#ffce7a', 0, true);
      k.bead(0.2, GOLD, 0, up.top + 0.3, up.face + 0.3, 1.3);
    });
    for (const q of [-1, 1]) fire(c, q * 2.5, y, 2, 1.1);
  });
  for (const q of [-1, 1]) { column(c, q * 2.5, 2.9, y0, 4.6, 0.2); k.bead(0.24, GOLD, q * 2.5, y0 + 4.85, 2.9, 1.2); banner(c, q * 3.2, y0, 0.6, 10.6, q); } // 앞마당의 기념 기둥과 깃발
  return true;
}

/** 기념비: 둥근 돌기둥 위의 청동 잎관 */
function monument(c: Site): boolean {
  const { k, s, era, level, cloth } = c, y = plinth(c, 2.4, era > 1 ? 3 : 2), H = 2.5 + era * 0.25 + (level - 1) * 0.5, t = y + 0.8 + H;
  k.box(0.95, 0.8, 0.95, s.base, 0, y).box(1.05, 0.12, 1.05, s.pave, 0, y + 0.68).box(0.6, 0.4, 0.04, cloth, 0, y + 0.18, 0.48); // 글을 새긴 받침
  k.drum(0.36, 0.4, 0.14, 10, s.pave, 0, y + 0.8, 0, false).drum(0.27, 0.32, H, 10, s.wall, 0, y + 0.8, 0, false).drum(0.44, 0.3, 0.18, 10, s.pave, 0, t - 0.18);
  if (level > 2) k.drum(0.31, 0.32, 0.12, 10, GOLD, 0, y + 0.8 + H * 0.5, 0, false);
  k.box(0.5, 0.12, 0.5, s.base, 0, t).box(0.12, 0.16, 0.12, BRONZE, 0, t + 0.12).add(new THREE.TorusGeometry(0.36, 0.085, 5, 12).translate(0, t + 0.68, 0), BRONZE).bead(0.12, GOLD, 0, t + 0.3, 0, 0.8); // 청동 잎관과 묶은 매듭
  return true;
}

/** 별바라기터: 눈금을 새긴 둥근 돌바닥과 바늘 기둥. 큰 해시계 */
function observatory(c: Site): boolean {
  const { k, s } = c, y0 = yard(c), y = y0 + 0.28, P: [number, number][] = [];
  k.drum(3.45, 3.6, 0.28, 20, s.base, 0, y0).drum(3.15, 3.15, 0.03, 20, s.pave, 0, y - 0.015); // 둥근 돌바닥
  for (let i = 0; i < 11; i++) { // 부채꼴로 퍼지는 시각 금과 가장자리의 눈금돌
    const a = (i / 10 - 0.5) * 2.4, sx = Math.sin(a), cz = Math.cos(a);
    k.box(0.07, 0.03, 2.3, i === 5 ? GOLD : BRONZE, sx * 1.85, y + 0.01, cz * 1.85, a).box(0.3, i % 5 ? 0.26 : 0.46, 0.3, i % 5 ? s.wall : GOLD, sx * 3.22, y, cz * 3.22, a);
  }
  k.box(1.3, 0.3, 1.3, s.base, 0, y).box(1, 0.62, 1, s.wall, 0, y + 0.3).box(1.1, 0.1, 1.1, s.trim, 0, y + 0.92); // 바늘 기둥
  k.frustum(0.62, 0.62, 5, 0.36, 0.36, s.wall, 0, y + 1.02).frustum(0.36, 0.36, 0.42, 0, 0, s.trim, 0, y + 6.02).bead(0.17, GOLD, 0, y + 6.56, 0);
  for (let i = 0; i < 6; i++) { const a = Math.PI - 1.15 + i * 0.46; P.push([Math.sin(a) * 3.05, Math.cos(a) * 3.05]); column(c, P[i][0], P[i][1], y, 2.6, 0.17); } // 뒤를 두른 반달 기둥 줄
  for (let i = 0; i < 5; i++) k.beam([P[i][0], y + 2.75, P[i][1]], [P[i + 1][0], y + 2.75, P[i + 1][1]], 0.3, s.base);
  k.drum(0.2, 0.26, 0.7, 6, s.base, 2.1, y, 1.5, false).drum(0.36, 0.36, 0.05, 10, BRONZE, 2.1, y + 0.7, 1.5).box(0.03, 0.2, 0.28, GOLD, 2.1, y + 0.75, 1.5); // 작은 해시계
  banner(c, -2.3, y, 1.7, 4.4, 1, 0.7);
  return true;
}

/** 걸작: 앞에 돌기둥 여덟과 세모 박공, 뒤에 둥근 몸통과 층층이 올린 납작한 둥근 지붕 */
function wonder(c: Site): boolean {
  const { k, s } = c, y0 = yard(c), y = y0 + 0.5, R = 2.7, Z = -1.25, H = 5.4, CH = 4.2, DOME = '#8d7a52', top = y + H + 1.2 + (R - 1.25) * 0.6;
  k.drum(R + 0.22, R + 0.3, 0.5, 20, s.base, 0, y0, Z).box(4.9, 0.5, 3, s.base, 0, y0, 1.5).box(4.9, 0.09, 3, s.pave, 0, y - 0.08, 1.5); // 기단
  k.at(0, y0, 0, 0, () => k.stairs(3.6, 0.5, 0.75, 3, s.pave, 0, 3));
  k.drum(R, R, H, 20, s.wall, 0, y, Z, false).drum(R + 0.04, R + 0.04, 1.5, 20, s.frame, 0, y, Z, false); // 둥근 몸통: 아래는 붉은 벽돌, 위는 흰 돌
  k.drum(R + 0.09, R + 0.09, 0.12, 20, s.base, 0, y + H * 0.62, Z, false).drum(R + 0.14, R + 0.14, 0.18, 20, s.base, 0, y + H - 0.18, Z);
  for (let i = 0; i < 6; i++) k.drum(R - 0.2 - i * 0.2, R - 0.16 - i * 0.2, 0.2, 20, DOME, 0, y + H + i * 0.2, Z); // 층층이 줄어드는 고리
  k.dome(R - 1.25, DOME, 0, y + H + 1.2, Z, 0.6, 16, 3).drum(0.42, 0.46, 0.08, 12, BRONZE, 0, top - 0.05, Z).drum(0.3, 0.3, 0.03, 12, NIGHT, 0, top + 0.005, Z); // 납작한 둥근 지붕과 꼭대기의 구멍
  k.box(4.1, CH + 1.5, 1.5, s.wall, 0, y, 0.95).box(4.26, 0.14, 1.6, s.base, 0, y + CH + 1.5, 0.95).box(4.14, 1.5, 1.54, s.frame, 0, y, 0.95); // 몸통과 현관을 잇는 채
  k.box(1.5, 3, 0.1, s.base, 0, y, 1.71).box(1.2, 2.8, 0.08, BRONZE, 0, y, 1.75).box(0.05, 2.8, 0.1, '#6a4a24', 0, y, 1.76); // 청동 문
  for (let i = 0; i < 8; i++) column(c, (i - 3.5) * 0.6, 2.65, y, CH, 0.17); // 앞줄의 돌기둥 여덟
  for (const q of [-1, 1]) column(c, q * 2.1, 1.95, y, CH, 0.17);
  k.box(4.6, 0.42, 1.2, s.base, 0, y + CH, 2.25).box(4.66, 0.1, 1.26, s.pave, 0, y + CH + 0.32, 2.25).box(3.4, 0.16, 0.03, s.accent, 0, y + CH + 0.1, 2.86); // 들보와 글을 새긴 띠
  k.at(0, 0, 2.2, 0, () => { roof(c, 4.3, 1.1, y + CH + 0.42, 'main', 0.2); });
  for (const q of [-1, 1]) { fire(c, q * 2.1, y0, 3.35, 1); banner(c, q * 3.1, y0, 0.2, 10.6, -q); }
  return true;
}

export const rome: CivBuild = { name: '로마', styles, podium, block, roof, column, shaft, parapet, clutter, special: { hall, monument, observatory, wonder } };
