import * as THREE from 'three';
import type { P2 } from '../../kit';
import { around, banner, BRONZE, fire, flatRoof, GOLD, NIGHT, plinth, ring, ROCK, still, WATER, yard } from './common';
import type { Block, BlockOpt, CivBuild, RoofKind, Site, Style } from './types';

// 이집트 (안쪽 아이디 `irang`). 모습의 기준은 문명 설계 글(docs/08-civilizations.md)의 "4. 이집트"이다.
// 첫불은 갈대 묶음에 진흙을 바른 집과 둥근 갈대 지붕, 돌터는 안으로 기운 흰 흙벽돌 벽과 평평한 지붕,
// 큰길은 안으로 기운 돌벽과 바깥으로 휘어 나온 처마, 굵은 기둥. 유적 하나를 그대로 베끼지 않는다.
const styles: [Style, Style, Style] = [
  { wall: '#c8a873', frame: '#8a6a3e', base: '#c2a271', pave: '#d3b88a', roof: '#b99b58', roof2: '#93783f', trim: '#9c4a2e', accent: '#6f4a2a', leaf: '#7a5a34' },
  { wall: '#efe4cb', frame: '#a5673c', base: '#c49a66', pave: '#d9c39a', roof: '#d8bf92', roof2: '#b89a68', trim: '#b5432c', accent: '#2f7f94', leaf: '#8a5230' },
  { wall: '#e4cc9a', frame: '#c9a566', base: '#d2b47e', pave: '#e2cda2', roof: '#dcc08a', roof2: '#bf9d62', trim: '#27508c', accent: '#b5432c', leaf: '#2fa39a' },
];
const ARC: P2[] = [[0, 1], [0.5, 0.87], [0.87, 0.5], [1, 0]];
/** 벽이 높이 h에서 안으로 기우는 양 */
const lean = (era: number, h: number) => (era === 1 ? h * 0.085 : era === 2 ? h * 0.115 : 0);

function roof(c: Site, w: number, d: number, y: number, kind: RoofKind = 'main', eave = 9): Block {
  const { k, s, era } = c;
  if (era === 0) { // 갈대로 엮은 둥근 등 모양 지붕
    const e = Math.min(eave, 0.14), W = w + e * 2, D = d + e * 2, h = W * 0.3;
    k.roof(W, D, h, ARC, s.roof, 0, kind === 'small' ? 1 : 2, y);
    if (kind !== 'small') k.box(0.1, 0.06, D + 0.16, s.roof2, 0, y + h - 0.02).box(W * 0.92, 0.05, 0.09, s.roof2, 0, y + h * 0.5 + 0.02, D * 0.3).box(W * 0.92, 0.05, 0.09, s.roof2, 0, y + h * 0.5 + 0.02, -D * 0.3);
    return { wall: y, top: y + h, seat: y + h * 0.55, face: d / 2 };
  }
  if (era === 1) { // 평평한 지붕과 난간, 바람받이 세모 덮개, 짚자리 그늘막
    const top = flatRoof(k, w + 0.05, d + 0.05, y, s.wall, s.roof, 0.2);
    if (kind === 'main') {
      k.add(new THREE.CylinderGeometry(0.34, 0.34, Math.min(0.9, w * 0.3), 3).rotateZ(Math.PI / 2).rotateX(-0.52).translate(-w * 0.22, top + 0.16, -d * 0.18), s.wall);
      for (const [x, z] of [[0.08, 0.1], [0.42, 0.1], [0.08, 0.42], [0.42, 0.42]]) k.box(0.05, 0.62, 0.05, s.frame, w * x, top, d * z);
      k.box(w * 0.42, 0.04, d * 0.4, s.roof2, w * 0.25, top + 0.62, d * 0.26);
    }
    return { wall: y, top, seat: top, face: d / 2 };
  }
  // 바깥으로 휘어 나온 오목 처마 아래에 색 띠. 가운데 칸을 높여 돌창살 창을 냄
  const f = Math.min(eave, 0.13), top = y + 0.3;
  k.box(w + 0.03, 0.07, d + 0.03, s.trim, 0, y - 0.1).batter(w, 0.3, d, -f, s.wall, 0, y).box(w + f * 2 - 0.22, 0.02, d + f * 2 - 0.22, s.roof, 0, top - 0.005);
  if (kind === 'main') {
    const cw = w * 0.42, cd = d * 0.5;
    k.box(cw, 0.4, cd, s.wall, 0, top).batter(cw, 0.14, cd, -0.07, s.base, 0, top + 0.4);
    for (const q of [-1, 1]) k.pane(0, top + 0.1, q * (cd / 2 + 0.005), cw * 0.6, 0.2, s.frame, q > 0 ? 0 : Math.PI);
    return { wall: y, top: top + 0.54, seat: top, face: d / 2 };
  }
  return { wall: y, top, seat: top, face: d / 2 };
}

function block(c: Site, w: number, d: number, h: number, y: number, o: BlockOpt = {}): Block {
  const { k, s, era } = c, kind = o.roof ?? 'main', n = o.windows ?? 0, top = y + h, i = lean(era, h), face = d / 2;
  if (era === 0) { // 갈대 묶음을 세우고 진흙을 바른 집. 모서리 갈대가 위로 삐져나온다.
    k.box(w, h, d, s.wall, 0, y).box(w + 0.05, 0.06, d + 0.05, s.trim, 0, y + h * 0.72);
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.drum(0.06, 0.09, h + (kind === 'none' ? 0.1 : 0.34), 5, s.roof, (a * w) / 2, y, (b * d) / 2);
    if (o.door) { const [x, dw, dh] = o.door; k.box(dw, dh, 0.08, NIGHT, x, y, face).box(dw + 0.16, 0.14, 0.14, s.roof2, x, y + dh, face + 0.03).box(dw * 0.4, dh * 0.5, 0.04, c.cloth, x + dw * 0.26, y + dh * 0.5, face + 0.06); }
  } else if (era === 1) { // 안으로 기운 흰 흙벽돌 벽. 아래에 검은 띠, 높고 작은 창
    k.batter(w, h, d, i, s.wall, 0, y).batter(w + 0.03, h * 0.16, d + 0.03, i * 0.16, '#2c2826', 0, y);
    around(w - i * 1.4, d - i * 1.4, n, -0.02, (x, z, ry) => k.pane(x, y + h * 0.66, z, 0.2, 0.22, s.frame, ry));
    if (o.door) { // 문틀에 붉은색과 푸른색 네모 줄
      const [x, dw, dh] = o.door;
      k.box(dw + 0.3, dh + 0.2, 0.2, s.trim, x, y, face - 0.03).box(dw, dh, 0.1, s.leaf, x, y, face + 0.04);
      for (const q of [-1, 1]) k.box(0.13, 0.13, 0.04, s.accent, x + q * (dw / 2 + 0.075), y + dh + 0.035, face + 0.07);
    }
  } else { // 안으로 기운 돌벽. 모서리에 둥근 테, 벽면에 세로 색띠
    k.batter(w, h, d, i, s.wall, 0, y);
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.beam([(a * w) / 2, y, (b * d) / 2], [a * (w / 2 - i), top, b * (d / 2 - i)], 0.1, s.base);
    around(w - i * 1.5, d - i * 1.5, n, -0.02, (x, z, ry) => k.pane(x, y + h * 0.7, z, 0.3, 0.2, s.frame, ry));
    if (o.door) {
      const [x, dw, dh] = o.door;
      k.box(dw + 0.34, dh + 0.1, 0.22, s.base, x, y, face - 0.03).batter(dw + 0.34, 0.16, 0.22, -0.07, s.base, x, y + dh + 0.1, face - 0.03).box(dw, dh, 0.1, s.leaf, x, y, face + 0.05);
      for (const q of [-1, 1]) k.box(0.1, h * 0.74, 0.03, q > 0 ? s.trim : s.accent, x + q * (dw / 2 + 0.36), y + h * 0.1, face - i * 0.45 + 0.01);
    }
  }
  const r = kind === 'none' ? { wall: top, top, seat: top, face } : roof(c, w - i * 2, d - i * 2, top, kind, o.eave === undefined ? undefined : o.eave + i);
  return { ...r, wall: top, face };
}

function column(c: Site, x: number, z: number, y: number, h: number, r = 0.16): void {
  const { k, s, era } = c;
  if (era === 0) k.drum(r * 0.6, r * 0.75, h, 6, s.roof, x, y, z, false).drum(r * 0.8, r * 0.8, 0.07, 6, s.trim, x, y + h * 0.8, z, false); // 갈대 묶음
  else if (era === 1) k.drum(r * 0.62, r * 0.72, h * 0.8, 6, s.trim, x, y, z, false).drum(r * 0.5, r * 1.05, h * 0.16, 6, s.accent, x, y + h * 0.8, z, false).box(r * 1.7, h * 0.04, r * 1.7, s.frame, x, y + h * 0.96, z); // 붉은 나무 기둥, 연꽃 봉오리 머리
  else { // 굵은 파피루스 기둥. 활짝 핀 머리
    k.drum(r * 1.05, r * 1.2, h * 0.72, 8, s.wall, x, y, z, false).drum(r * 1.1, r * 1.1, h * 0.05, 8, s.trim, x, y + h * 0.64, z, false);
    k.drum(r * 1.85, r * 1.0, h * 0.21, 8, s.accent, x, y + h * 0.72, z).box(r * 2.1, h * 0.07, r * 2.1, s.base, x, y + h * 0.93, z);
  }
}

function podium(c: Site, w: number, d: number, h: number, y: number, stairs = 0): number {
  const { k, s, era } = c;
  if (era === 0) k.batter(w, h, d, 0.14, s.pave, 0, y); // 다진 모래
  else if (era === 1) k.batter(w, h, d, 0.04, s.base, 0, y); // 진흙벽돌 낮은 단
  else k.batter(w, h, d, 0.07, s.base, 0, y).box(w - 0.12, 0.05, d - 0.12, s.pave, 0, y + h - 0.045); // 사암 단
  if (!stairs) return y + h;
  if (era < 2) k.at(0, y, 0, 0, () => k.stairs(stairs, h, h * 1.5, Math.max(2, Math.round(h / 0.17)), s.pave, 0, d / 2));
  else { // 가운데 낮은 비탈길
    const run = h * 1.6, len = Math.hypot(run, h);
    k.add(new THREE.BoxGeometry(stairs, 0.1, len).rotateX(Math.atan2(h, run)).translate(0, y + h / 2 - 0.04, d / 2 + run / 2 - 0.04), s.pave);
    for (const q of [-1, 1]) k.beam([q * (stairs / 2 + 0.07), y + h + 0.08, d / 2], [q * (stairs / 2 + 0.07), y + 0.08, d / 2 + run - 0.08], 0.14, s.base);
  }
  return y + h;
}

function shaft(c: Site, w: number, h: number, y: number): { y: number; w: number } {
  const { k, s, era } = c, t = w * (era === 2 ? 0.78 : 0.82);
  k.frustum(w, w, h, t, t, s.wall, 0, y);
  if (era === 0) { // 갈대 묶음 모서리와 묶은 띠
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.beam([(a * w) / 2, y, (b * w) / 2], [(a * t) / 2, y + h + 0.3, (b * t) / 2], 0.13, s.roof);
    k.box(w * 0.94, 0.07, w * 0.94, s.trim, 0, y + h * 0.4).box(t + 0.05, 0.07, t + 0.05, s.trim, 0, y + h * 0.82);
  } else if (era === 1) k.frustum(w + 0.03, w + 0.03, h * 0.14, w * 0.975 + 0.03, w * 0.975 + 0.03, '#2c2826', 0, y).box(t + 0.06, 0.1, t + 0.06, s.trim, 0, y + h - 0.32);
  else {
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.beam([(a * w) / 2, y, (b * w) / 2], [(a * t) / 2, y + h, (b * t) / 2], 0.1, s.base);
    k.box(t + 0.04, 0.08, t + 0.04, s.trim, 0, y + h - 0.12).batter(t, 0.3, t, -0.13, s.wall, 0, y + h);
    return { y: y + h + 0.3, w: t + 0.26 };
  }
  return { y: y + h, w: t };
}

function parapet(c: Site, len: number, t: number, y: number): number {
  const { k, s, era } = c, n = Math.max(2, Math.round(len / 0.8)), md = Math.min(0.3, t), z = (t - md) / 2;
  if (era === 0) { // 갈대를 세워 엮은 울
    k.box(len, 0.42, 0.07, s.roof, 0, y, z).box(len, 0.06, 0.09, s.trim, 0, y + 0.28, z);
    return y + 0.42;
  }
  k.box(len, 0.08, t, s.wall, 0, y);
  for (let i = 0; i < n; i++) { // 위가 둥근 총안
    const x = ((i + 0.5) / n - 0.5) * len, mw = (len / n) * 0.6;
    k.box(mw, 0.2, md, s.wall, x, y + 0.08, z).frustum(mw, md, 0.17, mw * 0.4, md, s.wall, x, y + 0.28, z);
  }
  return y + 0.45;
}

function clutter(c: Site, x: number, z: number, y = 0): void {
  const { k, s, era } = c;
  if (era === 0) k.pot(x - 0.3, y, z, 1.35, '#e0c79a', s.trim).pot(x + 0.2, y, z + 0.25, 1, '#d9bd8c', s.trim).pot(x + 0.5, y, z - 0.1, 0.8, '#e0c79a', s.trim); // 붉은 그림을 두른 담황색 항아리
  else if (era === 1) { // 항아리와 갈대 바구니, 곡식 자루
    k.pot(x - 0.35, y, z, 1.3, '#d7b98a', s.trim).drum(0.26, 0.2, 0.26, 7, s.roof2, x + 0.2, y, z + 0.2);
    k.bead(0.24, '#d9c08c', x + 0.55, y + 0.17, z - 0.15, 0.8);
  } else { // 푸른 연꽃을 띄운 돌 물확과 긴 항아리
    k.box(0.6, 0.3, 0.6, s.base, x - 0.2, y, z).box(0.46, 0.03, 0.46, s.leaf, x - 0.2, y + 0.3, z).bead(0.1, '#f0e6d0', x - 0.2, y + 0.36, z, 0.7);
    k.pot(x + 0.45, y, z + 0.1, 1.5, s.wall, s.trim);
  }
}

/** 대추야자 한 그루 */
function palm(c: Site, x: number, y: number, z: number, h: number): void {
  c.k.drum(0.07, 0.12, h, 5, '#8a6a45', x, y, z, false);
  for (let i = 0; i < 6; i++) c.k.beam([x, y + h, z], [x + Math.sin(i * 1.047) * 0.75, y + h - 0.25, z + Math.cos(i * 1.047) * 0.75], 0.1, '#6f9a4a');
}

/** 화톳마루: 갈대 집과 울타리 마당 → 흰 담 안의 큰 집 → 탑문 둘과 기둥 마당 */
function hall(c: Site): boolean {
  const { k, s, era } = c, y0 = yard(c);
  if (era === 0) { // 갈대로 지은 큰 집과 울타리 마당
    k.at(0, 0, -0.9, 0, () => {
      const b = block(c, 4.2, 3, 2.7, podium(c, 4.8, 3.6, 0.3, y0), { door: [0, 1.1, 1.7], roof: 'none' });
      k.roof(4.5, 3.3, 2.1, ARC, s.roof, 0, 3, b.wall).box(0.12, 0.08, 3.6, s.roof2, 0, b.wall + 2.08);
      for (const a of [-1, 1]) for (const q of [-1, 1]) k.drum(0.08, 0.12, 4.1, 5, s.roof, a * 2.1, y0 + 0.3, q * 1.5); // 지붕 위로 솟은 모서리 갈대 묶음
    });
    for (let i = 0; i < 10; i++) { // 갈대 울타리. 앞은 터 둔다.
      const a = i < 5 ? 0.5 + i * 0.4 : -0.5 - (i - 5) * 0.4, x = Math.sin(a) * 3.9, z = Math.cos(a) * 3.9;
      k.box(1.56, 0.9, 0.07, s.roof, x, y0, z, a).box(1.58, 0.07, 0.09, s.trim, x, y0 + 0.62, z, a);
    }
    k.drum(0.6, 0.7, 0.16, 8, ROCK, 0, y0, 2).flame(0, y0 + 0.1, 2, 1.4);
    for (const q of [-1, 1]) banner(c, q * 1.3, y0, 0.55, 7.6, q);
    clutter(c, -2.2, 1.6, y0);
    return true;
  }
  if (era === 1) { // 흰 담 안의 큰 집. 기둥 넷이 받친 그늘
    for (const q of [-1, 1]) {
      k.box(0.2, 1.5, 5.5, s.wall, q * 2.85, y0, 0).box(2.1, 1.5, 0.2, s.wall, q * 1.9, y0, 2.75).box(2.14, 0.26, 0.24, '#2c2826', q * 1.9, y0, 2.75);
      k.box(0.5, 2.7, 0.4, s.wall, q * 0.95, y0, 2.75).box(0.56, 0.16, 0.46, s.trim, q * 0.95, y0 + 2.7, 2.75); // 문기둥
      banner(c, q * 0.95, y0 + 2.86, 2.75, 5.8, q, 0.7);
    }
    k.box(5.9, 1.5, 0.2, s.wall, 0, y0, -2.75);
    k.at(0, 0, -1.3, 0, () => {
      const y = podium(c, 4.8, 2.9, 0.6, y0, 1.4), low = block(c, 4.4, 2.5, 3, y, { windows: 2, door: [0, 1.1, 1.9], roof: 'under', eave: 0.1 });
      k.at(-0.65, 0, -0.1, 0, () => { block(c, 2.7, 1.8, 2, low.seat, { windows: 1, eave: 0.1 }); }); // 위층
      k.at(1.4, 0, -0.5, 0, () => { block(c, 1.3, 1.2, 3.5, low.seat, { roof: 'small', eave: 0.1 }); }); // 뒤 모서리의 바람 탑
      for (const x of [-1.75, -0.95, 0.95, 1.75]) column(c, x, 2.05, y0, 3.2, 0.15);
      k.box(3.9, 0.12, 1.05, s.roof2, 0, y0 + 3.2, 1.72).box(3.9, 0.14, 0.14, s.frame, 0, y0 + 3.08, 2.05);
    });
    k.box(1.7, 0.06, 1.1, s.pave, -1.6, y0, 1.7).box(1.4, 0.03, 0.8, WATER, -1.6, y0 + 0.05, 1.7); // 마당의 못
    palm(c, 1.9, y0, 1.6, 2.8);
    return true;
  }
  // 큰길: 사다리꼴 탑문 둘 사이의 문, 안쪽 기둥 마당, 뒤의 높은 전각
  const y = podium(c, 5.3, 6.3, 0.3, y0, 1.6), P = 7;
  for (const q of [-1, 1]) {
    k.frustum(2.05, 1.3, P, 1.65, 0.8, s.wall, q * 1.5, y, 2.35).box(1.68, 0.09, 0.83, s.trim, q * 1.5, y + P - 0.15, 2.35).batter(1.65, 0.34, 0.8, -0.13, s.wall, q * 1.5, y + P, 2.35); // 탑문
    for (const [dx, col] of [[-0.5, s.trim], [0, s.accent], [0.5, s.trim]] as const) k.beam([q * 1.5 + dx, y + 1, 2.975], [q * 1.5 + dx * 0.9, y + P - 1.5, 2.815], 0.22, col); // 벽면의 색 띠
    banner(c, q * 1.5, y, 3.06, 10, q, 0.9);
    k.batter(0.3, 3.2, 2.6, 0.03, s.wall, q * 2.3, y, 0.45); // 마당의 옆담
    for (const z of [1.1, 0.2, -0.7]) column(c, q * 1.15, z, y, 3.6, 0.2);
    k.box(0.5, 0.3, 2.4, s.base, q * 1.15, y + 3.6, 0.2);
    fire(c, q * 1.75, y, 0.2, 0.9);
  }
  k.box(0.95, 3.4, 0.1, s.leaf, 0, y, 2.6).box(1.3, 0.5, 1, s.base, 0, y + 3.4, 2.35).batter(1.3, 0.25, 1, -0.1, s.base, 0, y + 3.9, 2.35).bead(0.2, GOLD, 0, y + 3.7, 2.88, 1, false); // 탑문 사이의 문
  k.at(0, 0, -2.15, 0, () => { block(c, 4.4, 1.9, 4.8, y, { windows: 1, door: [0, 1, 2.4], eave: 0.13 }); });
  return true;
}

/** 기념비: 돌터는 금빛 꼭대기의 작은 피라미드, 큰길은 금빛 끝의 바늘탑 */
function monument(c: Site): boolean {
  const { k, s, era, level, cloth } = c, y = plinth(c, 2.6, 1);
  if (era < 2) { // 흰 돌의 가파른 피라미드와 앞의 작은 문
    const H = 3.6 + (level - 1) * 0.6, B = 2.3;
    k.frustum(B, B, H * 0.86, B * 0.14, B * 0.14, s.wall, 0, y).frustum(B * 0.14, B * 0.14, H * 0.14, 0, 0, GOLD, 0, y + H * 0.86);
    k.box(0.8, 0.9, 0.5, s.wall, 0, y, 0.95).batter(0.8, 0.14, 0.5, -0.05, s.trim, 0, y + 0.9, 0.95).box(0.4, 0.62, 0.04, NIGHT, 0, y, 1.19).box(0.5, 0.16, 0.03, cloth, 0, y + 0.68, 1.2);
    return true;
  }
  const H = 3.5 + (level - 1) * 0.6, t = y + 0.6 + H; // 바늘탑
  k.box(1.1, 0.6, 1.1, s.base, 0, y).box(1.2, 0.1, 1.2, s.trim, 0, y + 0.5).frustum(0.62, 0.62, H, 0.4, 0.4, s.wall, 0, y + 0.6).frustum(0.4, 0.4, 0.5, 0, 0, GOLD, 0, t);
  ring(4, (a, i) => k.at(0, 0, 0, a, () => k.beam([0, y + 1, 0.3], [0, t - 0.2, 0.205], 0.07, i % 2 ? s.accent : s.trim))); // 면마다 새긴 글 줄
  k.box(0.7, 0.3, 0.04, cloth, 0, y + 0.14, 0.56);
  if (level > 2) k.box(0.54, 0.1, 0.54, GOLD, 0, y + 0.6 + H * 0.62);
  return true;
}

/** 별바라기터: 신전 지붕 위의 별 보는 단. 마주 앉은 두 자리와 다림추 틀 */
function observatory(c: Site): boolean {
  const { k, s } = c, y0 = yard(c), y = podium(c, 5, 4.4, 0.3, y0, 1.6), X = -0.35, Z = -0.5;
  let b = still(y, 0);
  k.at(X, 0, Z, 0, () => { b = block(c, 4, 3.2, 3.2, y, { windows: 2, door: [0, 1, 2.2], roof: 'under', eave: 0.12 }); });
  const t = b.seat;
  k.at(1.8, y, 0, 0, () => k.stairs(0.7, t - y, 3, 13, s.pave, 0, -2)); // 지붕으로 오르는 옆 계단
  k.at(X, t, Z, 0, () => {
    k.box(2, 0.22, 1.7, s.base, 0, 0, 0).box(2.06, 0.06, 1.76, s.trim, 0, 0.16, 0); // 별 보는 단
    for (const q of [-1, 1]) k.box(0.4, 0.34, 0.36, s.wall, 0, 0.22, q * 0.6).box(0.4, 0.5, 0.1, s.wall, 0, 0.22, q * 0.75).box(0.08, 1.7, 0.08, s.frame, q * 0.7, 0.22, 0); // 마주 앉은 두 자리, 다림추 틀의 두 기둥
    k.box(1.56, 0.08, 0.1, s.frame, 0, 1.86, 0).box(0.025, 1.1, 0.025, NIGHT, 0, 0.78, 0).bead(0.09, BRONZE, 0, 0.72, 0, 1.3); // 가로대에 드리운 다림추
    k.drum(0.5, 0.5, 0.06, 12, '#27406c', -1.15, 0, 0.75); // 별자리를 새긴 둥근 판
    for (const [x, z] of [[-1.32, 0.62], [-1, 0.92], [-1.15, 0.75], [-0.92, 0.58]]) k.bead(0.05, GOLD, x, 0.08, z);
  });
  for (const q of [-1, 1]) banner(c, X + q * 1.55, y, Z + 1.75, 6.6, q, 0.8);
  return true;
}

/** 봉오리 머리의 낮은 기둥 */
function bud(c: Site, x: number, z: number, y: number, h: number, r: number): void {
  const { k, s } = c;
  k.drum(r * 0.95, r * 1.15, h * 0.72, 8, s.wall, x, y, z, false).drum(r * 0.8, r * 1.3, h * 0.2, 8, s.trim, x, y + h * 0.72, z, false).box(r * 2, h * 0.08, r * 2, s.base, x, y + h * 0.92, z);
}

/** 걸작: 큰 기둥방. 앞에 탑문, 뒤에 기둥 숲. 가운데 두 줄은 높고 활짝 핀 머리, 옆은 낮고 봉오리 머리 */
function wonder(c: Site): boolean {
  const { k, s } = c, y0 = yard(c), y = podium(c, 5.7, 6.6, 0.4, y0, 1.6), P = 7.4, HN = 6.6, HS = 4.6;
  for (const q of [-1, 1]) {
    k.frustum(2.25, 1.15, P, 1.85, 0.7, s.wall, q * 1.62, y, 2.6).box(1.88, 0.09, 0.73, s.trim, q * 1.62, y + P - 0.15, 2.6).batter(1.85, 0.34, 0.7, -0.13, s.wall, q * 1.62, y + P, 2.6); // 탑문
    for (const [dx, col] of [[-0.6, s.trim], [0, s.accent], [0.6, s.trim]] as const) k.beam([q * 1.62 + dx, y + 1, 3.15], [q * 1.62 + dx * 0.9, y + P - 1.6, 3.005], 0.22, col); // 벽면의 색 띠
    banner(c, q * 1.15, y, 3.22, 10.4, -q, 0.8);
    banner(c, q * 2.1, y, 3.22, 9.2, -q, 0.8);
    k.box(1.8, 0.35, 5.2, s.wall, q * 2.05, y + HS, -0.4).batter(1.8, 0.2, 5.2, -0.08, s.base, q * 2.05, y + HS + 0.35, -0.4); // 옆 칸의 낮은 지붕
    k.box(0.25, HN - HS - 0.55, 5.2, s.wall, q * 1.25, y + HS + 0.55, -0.4); // 높은 칸의 옆벽
    for (const z of [1, 0, -1, -2]) k.box(0.03, 0.8, 0.56, NIGHT, q * 1.385, y + HS + 0.8, z).box(0.05, 0.8, 0.07, s.base, q * 1.39, y + HS + 0.8, z - 0.1).box(0.05, 0.8, 0.07, s.base, q * 1.39, y + HS + 0.8, z + 0.1); // 돌창살 창
    k.batter(0.3, 1.7, 4.5, 0.03, s.wall, q * 2.62, y, -0.5); // 바깥 기둥 사이의 낮은 가림벽
    for (const z of [1.2, 0.05, -1.1, -2.25]) { column(c, q * 0.78, z, y, HN, 0.3); bud(c, q * 1.72, z, y, HS, 0.21); bud(c, q * 2.45, z, y, HS, 0.21); } // 기둥 숲
  }
  k.box(0.9, 3.8, 0.1, s.leaf, 0, y, 2.8).box(1.3, 0.55, 1, s.base, 0, y + 3.8, 2.6).batter(1.3, 0.28, 1, -0.1, s.base, 0, y + 4.35, 2.6).bead(0.22, GOLD, 0, y + 4.1, 3.13, 1); // 탑문 사이의 문과 해 원반
  k.box(2.9, 0.4, 5.2, s.wall, 0, y + HN, -0.4).batter(2.9, 0.24, 5.2, -0.1, s.base, 0, y + HN + 0.4, -0.4).box(2.93, 0.08, 5.23, s.trim, 0, y + HN + 0.06, -0.4); // 가운데 높은 지붕
  k.batter(5.5, HS + 0.35, 0.4, 0.05, s.wall, 0, y, -2.9).box(2.9, HN - HS, 0.3, s.wall, 0, y + HS + 0.35, -2.9); // 뒷벽
  return true;
}

/** 첫불의 성벽: 진흙 담 위에 갈대 묶음을 세운다. 뒤 시대는 공통 성벽에 위가 둥근 총안을 얹는다. */
function wall(c: Site): boolean {
  if (c.era) return false;
  const { k, s } = c;
  k.frustum(3.5, 1.06, 1.25, 3.5, 0.6, s.wall).box(3.5, 0.09, 0.84, s.trim, 0, 0.5);
  for (let i = 0; i < 8; i++) k.drum(0.11, 0.13, 0.85, 5, i % 2 ? s.roof : s.roof2, -1.54 + i * 0.44, 1.2, 0, false);
  k.box(3.5, 0.07, 0.3, s.trim, 0, 1.72);
  return true;
}

export const egypt: CivBuild = { name: '이집트', styles, podium, block, roof, column, shaft, parapet, clutter, special: { hall, monument, observatory, wall, wonder } };
