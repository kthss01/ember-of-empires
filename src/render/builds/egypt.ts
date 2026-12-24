import * as THREE from 'three';
import type { P2 } from '../kit';
import { around, flatRoof, NIGHT } from './common';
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

export const egypt: CivBuild = { name: '이집트', styles, podium, block, roof, column, shaft, parapet, clutter };
