import * as THREE from 'three';
import type { FactionId } from '../../sim/types';
import type { Kit, P3 } from '../kit';
import { alfarda, fan, maguey, POLE, stepped } from './aztecParts';
import { BRICK, eaves, layers } from './chinaParts';
import { bays, BRONZE, clamp, CREAM, DARK, drape, faces, fire, GOLD, NIGHT, onFace, onLean, pad, ROPE, roundel, shade, standard, steps, TAU } from './common';
import { cornice, WOOD } from './egyptParts';
import type { Site } from './types';

// 기념비: 밑변 5 × 5에 가늘고 높은 것 하나. 문명마다 꼴이 다르다(docs/08-civilizations.md의 건물 표).
// 로마는 둥근 돌기둥 위의 청동 잎관, 이집트는 돌터의 흰 피라미드와 큰길의 바늘탑, 중국은 지붕을 얹은 문루 한 쌍, 아즈텍은 네모 단 위의 뱀 머리 돌과 높은 깃대.
// 꼭대기는 표의 높이(c.h)에 맞춘다. 등급이 오르면 불 그릇과 깃발, 금빛이 는다. 유적 하나를 베끼지 않고, 읽을 수 있는 글자와 신의 얼굴은 넣지 않는다.

// ---------- 로마 ----------

/** 세 단의 디딤돌과 네모 받침 위에 선 둥근 돌기둥. 꼭대기에 청동 잎관이 서고, 그 매듭에서 진영 색 띠가 나부낀다. */
function rome(c: Site): void {
  const { k, s, era, level, cloth, w: W, h: H } = c, late = era === 2, y0 = pad(c), metal = level > 2 ? GOLD : BRONZE, leaf = level > 2 ? shade(GOLD, -0.05) : shade(BRONZE, 0.07);
  const stone = late ? shade(s.pave, 0.035) : s.pave, line = shade(stone, -0.11), sh = 0.2, pw = 2.1, ph = late ? 2.2 : 1.7;
  k.stage(0);
  for (let i = 0; i < 3; i++) k.slab(W - 0.6 - i * 0.62, sh, W - 0.6 - i * 0.62, 0.1, i % 2 ? shade(s.pave, -0.035) : s.pave, 0, y0 + i * sh);
  // 받침: 굽과 몸, 두 겹의 갓돌. 면마다 한 단 들어간 판을 두고 옆과 뒤에는 청동 원반을 박는다.
  const y1 = y0 + sh * 3, yd = y1 + 0.24, y2 = yd + ph + 0.3;
  k.stage(1).box(pw + 0.34, 0.24, pw + 0.34, s.base, 0, y1).box(pw, ph, pw, late ? s.wall : shade(s.base, 0.04), 0, yd);
  k.box(pw + 0.2, 0.14, pw + 0.2, stone, 0, y2 - 0.3).box(pw + 0.42, 0.16, pw + 0.42, stone, 0, y2 - 0.16);
  k.stage(1, 1);
  for (const f of faces(pw, pw)) onFace(k, f, 0, yd, 0, () => k.piece(() => {
    onLean(k, 0, -pw / 2 + 0.2, pw / 2 - 0.2, 0.2, ph - 0.2, 0.012, late ? s.base : shade(s.base, -0.08));
    onLean(k, 0, -pw / 2 + 0.2, pw / 2 - 0.2, ph - 0.32, ph - 0.25, 0.022, s.trim);
    if (f.side) roundel(k, late ? 0.36 : 0.3, BRONZE, shade(BRONZE, -0.14), 0, ph * 0.46, 0.014);
  }));
  drape(c, 0, yd + 0.28, pw / 2 + 0.02, 1.1, ph - 0.62);
  // 기둥: 두 겹의 굽, 위로 가늘어지는 몸, 머리. 돌터는 북돌을 쌓은 민무늬, 큰길은 세로 홈을 판 흰 돌과 잎을 두 층 두른 금빛 머리
  const r0 = late ? 0.5 : 0.54, r1 = r0 * 0.85, R = late ? 0.92 : 0.8, tube = 0.11, capH = late ? 0.74 : 0.56;
  const yw = H - R - 0.2, ya = yw - R - tube - 0.27, yc = ya - capH, ys = y2 + 0.34, hs = yc - ys, rAt = (t: number): number => r0 + (r1 - r0) * t;
  k.stage(2).drum(r0 * 1.3, r0 * 1.42, 0.18, 10, stone, 0, y2, 0, false).drum(r0 * 1.08, r0 * 1.3, 0.16, 10, stone, 0, y2 + 0.18, 0);
  k.drum(r1, r0, hs, 10, stone, 0, ys, 0, false);
  k.stage(2, 1).piece(() => {
    const n = Math.max(2, Math.round(hs / (late ? 2.8 : 1.5)));
    for (let i = 1; i < n; i++) { const t = i / n; k.drum(rAt(t + 0.05 / hs) + 0.014, rAt(t) + 0.014, 0.05, 10, line, 0, ys + hs * t, 0, false); } // 북돌의 이음
    if (late) for (let i = 0; i < 10; i++) { // 세로 홈
      const a = ((i + 0.5) / 10) * TAU, sx = Math.sin(a), cz = Math.cos(a), ap = Math.cos(Math.PI / 10);
      const p = (t: number, q: number): P3 => { const r = rAt(t) * ap + 0.012; return [sx * r + cz * q * 0.045, ys + hs * t, cz * r - sx * q * 0.045]; };
      k.quad(p(0.03, -1), p(0.03, 1), p(0.975, 1), p(0.975, -1), line);
    }
    if (level > 2) k.drum(rAt(0.34) + 0.035, rAt(0.34) + 0.04, 0.16, 10, GOLD, 0, ys + hs * 0.34 - 0.16, 0, false); // 3등급: 금빛 허리띠
  });
  k.stage(3, 0);
  if (late) k.drum(r1 * 1.08, r1 * 1.02, 0.1, 10, stone, 0, yc, 0, false).drum(r1 * 1.3, r1, 0.3, 8, s.trim, 0, yc + 0.1, 0).drum(r1 * 1.62, r1 * 1.12, 0.2, 8, s.trim, 0, yc + 0.4, 0, false).box(r1 * 3.3, 0.14, r1 * 3.3, s.base, 0, ya - 0.14, 0);
  else k.drum(r1 * 1.1, r1 * 1.04, 0.1, 10, stone, 0, yc, 0, false).drum(r1 * 1.5, r1 * 1.02, 0.26, 10, stone, 0, yc + 0.1, 0, false).box(r1 * 3.2, 0.2, r1 * 3.2, stone, 0, ya - 0.2, 0);
  // 잎관: 곧추선 고리와, 매듭에서 갈라져 올라가며 앞뒤로 벌어지는 잎
  k.stage(3, 2).piece(() => {
    k.drum(0.2, 0.3, 0.27, 8, shade(BRONZE, -0.1), 0, ya, 0, false).add(new THREE.TorusGeometry(R, tube, 5, 14).translate(0, yw, 0), metal);
    for (const q of [-1, 1]) for (let j = 0; j < 6; j++) for (const v of [-1, 1]) {
      const a = -Math.PI / 2 + q * (0.34 + j * 0.47), cx = Math.cos(a), sy = Math.sin(a), tx = -q * sy, ty = q * cx;
      const b0: P3 = [cx * (R - 0.1), yw + sy * (R - 0.1), 0], b1: P3 = [cx * (R + 0.1), yw + sy * (R + 0.1), 0], tip: P3 = [cx * (R + 0.08) + tx * 0.44, yw + sy * (R + 0.08) + ty * 0.44, v * 0.24];
      k.tri(b0, b1, tip, leaf).tri(b1, b0, tip, leaf);
    }
    k.bead(0.17, GOLD, 0, yw - R, 0.03);
  });
  k.stage(3, 3).piece(() => k.cloth([0.08, yw - R + 0.1, 0], [0, -0.36, 0], [1.35, 0, 0], cloth, 'fly').cloth([0.08, yw - R - 0.3, 0], [0, -0.26, 0], [0.9, 0, 0], cloth, 'fly'));
  const e = W / 2 - 0.455; // 맨 아랫단의 모서리
  if (level > 1) for (const q of [-1, 1]) fire(c, q * e, y0 + sh, e, 0.75);
  if (level > 2) for (const q of [-1, 1]) standard(c, q * e, y0 + sh, -e, 4.6, 0.8);
}

// ---------- 이집트 ----------

/** 흰 석회암, 붉은 화강암 */
const LIME = '#f3eee1', GRANITE = '#b57f68';

/** 가는 깃대와 좁고 긴 진영 색 깃발 */
function mast(c: Site, x: number, y: number, z: number, h: number, len = 1.3): void {
  const { k } = c;
  k.stage(3, 3).piece(() => k.drum(0.035, 0.07, h, 5, WOOD, x, y, z, false).bead(0.07, GOLD, x, y + h + 0.03, z).cloth([x + 0.04, y + h - 0.06, z], [0, -0.44, 0], [len, 0, 0], c.cloth, 'fly'));
}
/** 돌터: 흰 돌을 입힌 가파른 피라미드와 금빛 꼭대기. 발치에 작은 문간이 나고 그 양옆에 깃대가 선다. 밑변이 좁아 실제보다 가파르다. */
function pyramid(c: Site): void {
  const { k, s, level, w: W, h: H } = c, y0 = pad(c), rich = level > 1;
  k.stage(0).slab(W - 0.2, 0.25, W - 0.2, 0.08, s.base, 0, y0).slab(W - 0.7, 0.3, W - 0.7, 0.06, s.pave, 0, y0 + 0.25);
  const y1 = y0 + 0.55, bw = W - 1, hp = H - y1, sl = bw / 2 / hp, gh = rich ? 2.7 : 2.2, hb = hp - gh, wAt = (yy: number): number => bw * (1 - yy / hp);
  [0, 0.36, 0.68].forEach((t, i, all) => { const a = hb * t, b = hb * (all[i + 1] ?? 1); k.stage(i ? 2 : 1).frustum(wAt(a), wAt(a), b - a, wAt(b), wAt(b), i % 2 ? shade(LIME, -0.025) : LIME, 0, y1 + a, 0); });
  k.stage(2, 1).piece(() => { for (let yy = 0.95; yy < hb - 0.3; yy += 0.95) k.box(wAt(yy) + 0.012, 0.035, wAt(yy) + 0.012, shade(LIME, -0.13), 0, y1 + yy - 0.035, 0); }); // 돌의 켜
  k.stage(3, 1).frustum(wAt(hb), wAt(hb), gh, 0, 0, GOLD, 0, H - gh, 0);
  k.stage(3, 2).box(wAt(hb) + 0.03, 0.07, wAt(hb) + 0.03, s.trim, 0, H - gh - 0.07, 0);
  // 문간: 안으로 기운 작은 몸과 오목 처마, 어두운 문
  const zf = (W - 0.7) / 2, gw = 1.7, gt = 2.5, gd = 0.75, gl = 0.07;
  k.stage(1).batter(gw, gt, gd, gl, s.wall, 0, y1, zf - gd / 2);
  k.at(0, 0, zf - gd / 2, 0, () => cornice(c, gw - gl * 2, gd - gl * 2, y1 + gt, 0.36, 0.12, 2, 2));
  k.stage(2, 2).at(0, y1, zf, 0, () => k.piece(() => {
    onLean(k, gl / gt, -0.6, 0.6, 0, 2.14, 0.012, s.frame);
    onLean(k, gl / gt, -0.42, 0.42, 0, 1.94, 0.022, NIGHT);
    onLean(k, gl / gt, -0.7, 0.7, 2.14, 2.32, 0.02, s.trim);
  }));
  if (rich) k.stage(2, 2).piece(() => { // 2등급: 발치에 두른 색 네모 줄
    for (const f of faces(bw, bw)) onFace(k, f, 0, y1, 0, () => bays(f.len - 0.5, 0.5).forEach((u, i) => { if (f.side || Math.abs(u) > 1.05) onLean(k, sl, u - 0.11, u + 0.11, 0.24, 0.46, 0.014, [s.trim, s.accent, GOLD][i % 3]); }));
  });
  for (const q of [-1, 1]) mast(c, q * 1.35, y1, zf - 0.1, H * (rich ? 0.68 : 0.6));
  if (rich) for (const q of [-1, 1]) fire(c, q * (W / 2 - 0.225), y0 + 0.25, W / 2 - 0.225, 0.55);
}
/** 큰길: 한 덩어리 붉은 돌의 바늘탑과 금빛 끝. 오목 처마를 두른 받침에 연꽃과 봉오리 띠를 그리고, 몸의 가운데 줄에 색 네모를 박는다(글자가 아니다). */
function obelisk(c: Site): void {
  const { k, s, level, w: W, h: H } = c, y0 = pad(c), rich = level > 1, top = level > 2;
  k.stage(0).slab(W - 0.6, 0.3, W - 0.6, 0.08, s.base, 0, y0).slab(W - 1.5, 0.3, W - 1.5, 0.06, s.pave, 0, y0 + 0.3);
  const y1 = y0 + 0.6, pw = 2.4, ph = 1.7, lean = 0.1, sp = lean / ph;
  k.stage(1).batter(pw, ph, pw, lean, s.wall, 0, y1, 0);
  k.stage(1, 1).piece(() => {
    for (const f of faces(pw, pw)) onFace(k, f, 0, y1, 0, () => {
      onLean(k, sp, -pw / 2 + 0.16, pw / 2 - 0.16, 0.34, 0.42, 0.012, s.trim);
      bays(pw - 0.5, 0.38).forEach((u, i) => { const tip = i % 2 ? 0.8 : 1.02, o = (yy: number): number => 0.014 - sp * yy; k.tri([u - 0.12, 0.46, o(0.46)], [u + 0.12, 0.46, o(0.46)], [u, tip, o(tip)], i % 2 ? s.accent : s.leaf); });
      onLean(k, sp, -pw / 2 + 0.16, pw / 2 - 0.16, 1.1, 1.18, 0.012, s.trim);
    });
  });
  const y2 = cornice(c, pw - lean * 2, pw - lean * 2, y1 + ph, 0.42, 0.16, 1, 2);
  const yp = top ? 1.9 : 1.6, ys = H - yp, hs = ys - y2, b0 = 1.5, b1 = 1.06, sls = (b0 - b1) / 2 / hs, wAt = (yy: number): number => b0 + (b1 - b0) * (yy / hs);
  k.stage(2).frustum(b0, b0, hs, b1, b1, GRANITE, 0, y2, 0);
  k.stage(2, 1).piece(() => {
    for (const f of faces(b0, b0)) onFace(k, f, 0, y2, 0, () => {
      onLean(k, sls, -0.2, 0.2, 0.45, hs - 0.35, 0.01, shade(GRANITE, -0.08));
      for (let i = 0, yy = 0.85; yy < hs - 0.8; yy += 0.95, i++) {
        if (i % 3 === 2) onLean(k, sls, -0.13, 0.13, yy, yy + 0.07, 0.02, GOLD).quad([-0.13, yy + 0.16, 0.02 - sls * (yy + 0.16)], [0.13, yy + 0.16, 0.02 - sls * (yy + 0.16)], [0.13, yy + 0.23, 0.02 - sls * (yy + 0.23)], [-0.13, yy + 0.23, 0.02 - sls * (yy + 0.23)], GOLD);
        else onLean(k, sls, -0.12, 0.12, yy, yy + 0.24, 0.02, [s.trim, s.accent, s.leaf][(i + f.side) % 3]);
      }
    });
    if (top) for (const t of [0.8, 0.9]) k.box(wAt(hs * t) + 0.03, 0.1, wAt(hs * t) + 0.03, GOLD, 0, y2 + hs * t - 0.1, 0); // 3등급: 금빛 띠 둘
  });
  k.stage(3, 1).frustum(b1, b1, yp, 0, 0, GOLD, 0, ys, 0);
  k.stage(3, 2).box(b1 + 0.03, 0.08, b1 + 0.03, s.trim, 0, ys - 0.08, 0);
  const e = W / 2 - 0.525; // 아랫단의 턱
  for (const q of [-1, 1]) for (const v of top ? [1, -1] : [1]) mast(c, q * e, y0 + 0.3, v * e, H * 0.52, 1.05);
  if (rich) for (const q of [-1, 1]) fire(c, q * 0.9, y0 + 0.3, e, 0.7);
}

// ---------- 중국 ----------

/** 네 귀의 붉은 기둥 */
const posts = (k: Kit, w: number, d: number, y: number, h: number, color: string): Kit =>
  k.piece(() => { for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.13, h, 0.13, color, a * (w / 2 - 0.035), y, b * (d / 2 - 0.035)); });
/** 앞뒤 벽의 좁은 살창 */
const slits = (c: Site, w: number, d: number, y: number): void => {
  const { k, s } = c;
  k.stage(2, 1).piece(() => { for (const f of faces(w, d)) if (f.side % 2 === 0) onFace(k, f, 0, y, 0, () => onLean(k, 0, -0.22, 0.22, -0.06, 0.78, 0.012, s.frame).quad([-0.15, 0, 0.022], [0.15, 0, 0.022], [0.15, 0.72, 0.022], [-0.15, 0.72, 0.022], NIGHT)); });
};
/** 세 발 청동 솥과 그 안의 불 */
function ding(c: Site, x: number, y: number, z: number): void {
  const { k } = c;
  k.stage(3, 3).piece(() => {
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; k.drum(0.05, 0.07, 0.5, 5, BRONZE, x + Math.sin(a) * 0.25, y, z + Math.cos(a) * 0.25, false); }
    k.drum(0.4, 0.3, 0.36, 8, BRONZE, x, y + 0.45, z, false).drum(0.34, 0.34, 0.03, 8, DARK, x, y + 0.75, z);
    for (const q of [-1, 1]) k.box(0.06, 0.22, 0.2, shade(BRONZE, 0.05), x + q * 0.37, y + 0.78, z);
  });
  k.flame(x, y + 0.76, z, 0.6);
}
/**
 * 낮은 단 위에 마주 선 문루 한 쌍. 돌터는 다진 흙의 굽 위에 나무 층 하나를 올리고 잿빛 기와를 덮는다.
 * 큰길은 벽돌 굽 위에 층마다 짧은 처마를 두른 세 층이고, 지붕 아래에 층층이 내민 받침을 둔다. 문루 사이로 사람이 지나간다.
 */
function china(c: Site): void {
  const { k, s, era, level, w: W, h: H } = c, late = era === 2, y0 = pad(c), pd = 3.3, yp = y0 + 0.5, bw = late ? 1.9 : 1.8, bd = late ? 1.65 : 1.55, tx = 1.5;
  k.stage(0).slab(W - 0.1, 0.42, pd, 0.08, late ? BRICK : s.base, 0, y0).slab(W - 0.04, 0.08, pd + 0.06, 0.08, s.pave, 0, yp - 0.08);
  steps(c, 1.1, 0.5, s.pave, 0, y0, pd / 2, 0.27);
  for (const q of [-1, 1]) k.at(q * tx, 0, 0, 0, () => {
    if (!late) {
      const ye = H - 1, yb = ye - 0.36, h1 = (yb - yp) * 0.56, lean = 0.13, w2 = bw - lean * 2 - 0.1, d2 = bd - lean * 2 - 0.1, y2 = yp + h1 + 0.16, h2 = yb - y2;
      k.stage(1).batter(bw, h1, bd, lean, s.base, 0, yp, 0);
      layers(c, bw, bd, yp, h1, lean, undefined, 0.5, true);
      k.stage(1).box(bw - lean * 2 + 0.12, 0.16, bd - lean * 2 + 0.12, s.frame, 0, yp + h1, 0);
      k.stage(2).box(w2, h2, d2, s.wall, 0, y2, 0).box(w2 + 0.06, 0.1, d2 + 0.06, s.frame, 0, y2 + h2 * 0.34, 0);
      posts(k, w2, d2, y2, h2, s.frame);
      slits(c, w2, d2, y2 + h2 * 0.52);
      k.stage(3, 0).box(w2 + 0.24, 0.16, d2 + 0.16, s.frame, 0, yb, 0).box(w2 + 0.46, 0.2, d2 + 0.26, s.leaf, 0, yb + 0.16, 0);
      c.civ.roof(c, w2 + 0.5, d2 + 0.02, ye, H, { roof: 'small', room: -0.2 }); // 마루가 x로 뻗게 받침을 옆으로 더 내민다
      const yr = yp + Math.min(h1 * 0.82, 4.2); // 굽 앞에 드리운 진영 색 천
      drape(c, 0, yr - 2.5, bd / 2 - (lean * (yr - yp)) / h1 + 0.02, 1, 2.5);
      return;
    }
    // 큰길: 한 층이 사람 사는 층 높이(3.4m쯤)가 되게 층수를 정한다. 높은 등급은 한 층이 는다.
    const ye = H - 1.2, yb = ye - 0.56, y1 = yp + 2.3, n = Math.max(2, Math.round((yb - y1) / 3.4)), fh = (yb - y1) / n, lean = 0.07;
    const wAt = (i: number): number => bw - 0.2 - i * 0.13, dAt = (i: number): number => bd - 0.2 - i * 0.13;
    k.stage(1).batter(bw, 2.2, bd, lean, BRICK, 0, yp, 0).box(bw - lean * 2 + 0.1, 0.1, bd - lean * 2 + 0.1, s.pave, 0, y1 - 0.1, 0);
    k.stage(1, 1).box(bw - lean + 0.026, 0.05, bd - lean + 0.026, shade(BRICK, -0.1), 0, yp + 1.1, 0);
    for (let i = 0; i < n; i++) {
      const y = y1 + fh * i, w = wAt(i), d = dAt(i), last = i === n - 1;
      k.stage(2).box(w, fh + (last ? 0 : 0.3), d, s.wall, 0, y, 0).box(w + 0.06, 0.1, d + 0.06, s.frame, 0, y + (i ? 0.62 : 0.3), 0);
      posts(k, w, d, y, fh, s.frame);
      slits(c, w, d, y + (i ? 1.3 : 1.2));
      if (!last) eaves(c, w, d, y + fh, 0.34, 0.36, wAt(i + 1), dAt(i + 1), 2, 0.85); // 층 사이의 처마
    }
    const w = wAt(n - 1), d = dAt(n - 1); // 지붕 아래에 층층이 내민 받침
    k.stage(3, 0).box(w + 0.2, 0.16, d + 0.16, s.leaf, 0, yb, 0).box(w + 0.3, 0.08, d + 0.22, level > 2 ? GOLD : s.trim, 0, yb + 0.16, 0).box(w + 0.4, 0.18, d + 0.24, s.frame, 0, yb + 0.24, 0).box(w + 0.52, 0.14, d + 0.3, s.leaf, 0, yb + 0.42, 0);
    c.civ.roof(c, w + 0.56, d + 0.06, ye, H, { roof: 'small', room: -0.2 });
    drape(c, 0, yp + 2.5, dAt(0) / 2 + 0.02, 1, Math.min(2.6, fh - 0.5));
  });
  if (level > 1) ding(c, 0, yp, 0.15);
  if (level > 2) for (const q of [-1, 1]) fire(c, q * tx, yp, pd / 2 - 0.42, 0.7);
}

// ---------- 아즈텍 ----------

/** 뱀 머리 돌: 받침돌 위에 앞(+z)을 보고 엎드린 머리와 목을 두른 깃털 깃. paint면 깃털과 입 속에 색을 칠한다. 짐승의 머리로 그리고 사람 얼굴을 닮게 하지 않는다. */
function serpent(c: Site, y: number, z: number, sc: number, paint: boolean, teal: string, red: string): void {
  const { k, s } = c, stone = shade(s.base, 0.02), dark = shade(s.base, -0.1);
  k.stage(3, 1).at(0, y, z, 0, () => k.piece(() => {
    k.box(1.3 * sc, 0.22 * sc, 1.9 * sc, dark, 0, 0, 0);
    k.box(0.86 * sc, 0.8 * sc, 0.8 * sc, stone, 0, 0.22 * sc, -0.5 * sc); // 목
    k.box(0.9 * sc, 0.46 * sc, 1 * sc, stone, 0, 0.56 * sc, 0.3 * sc); // 윗머리와 주둥이
    k.box(0.74 * sc, 0.16 * sc, 0.86 * sc, stone, 0, 0.24 * sc, 0.28 * sc); // 아래턱
    k.box(0.6 * sc, 0.16 * sc, 0.7 * sc, paint ? red : DARK, 0, 0.4 * sc, 0.3 * sc); // 벌린 입 속
    k.box(0.2 * sc, 0.04, 0.46 * sc, paint ? red : dark, 0, 0.41 * sc, 0.88 * sc); // 혀
    for (const q of [-1, 1]) {
      k.box(0.1 * sc, 0.16 * sc, 0.1 * sc, CREAM, q * 0.3 * sc, 0.4 * sc, 0.72 * sc); // 송곳니
      k.box(0.14 * sc, 0.14 * sc, 0.46 * sc, stone, q * 0.38 * sc, 1.02 * sc, 0.12 * sc); // 눈두덩
      roundel(k, 0.15 * sc, paint ? CREAM : dark, NIGHT, q * (0.45 * sc + 0.004), 0.84 * sc, 0.12 * sc, (q * Math.PI) / 2); // 눈
      k.bead(0.1 * sc, stone, q * 0.26 * sc, 1.05 * sc, 0.72 * sc); // 콧등의 돌기
    }
    for (let i = 0; i < 7; i++) { // 깃털 깃
      const a = -0.3 + (i / 6) * (Math.PI + 0.6), cx = Math.cos(a), sy = Math.sin(a);
      k.beam([cx * 0.4 * sc, (0.62 + sy * 0.4) * sc, -0.2 * sc], [cx * 0.98 * sc, (0.62 + sy * 0.98) * sc, -0.34 * sc], 0.24 * sc, paint ? (i % 2 ? teal : shade(teal, -0.08)) : i % 2 ? stone : dark);
    }
  }));
}
/**
 * 비탈진 네모 단 두 층과 앞의 가파른 계단. 단 위에 뱀 머리 돌이 계단을 내려다보고, 그 뒤에 깃털 부채를 인 높은 깃대가 서서 긴 진영 색 깃발이 나부낀다.
 * 돌터는 흰 단에 붉은 줄과 칠하지 않은 돌 머리, 큰길은 붉은 띠와 흰 원반, 색을 칠한 머리다.
 */
function aztec(c: Site): void {
  const { k, s, era, level, w: W, h: H } = c, late = era === 2, y0 = pad(c, s.pave, 0.14, 0.02), pw = 3.2, zc = -0.85, hp = late ? 3.8 : 3.3, yt = y0 + hp;
  const teal = late ? s.trim : s.accent, red = late ? s.frame : s.trim;
  let tw = pw;
  k.at(0, 0, zc, 0, () => { tw = stepped(c, pw, y0, yt, { cut: [0.56, 0.44] }).w; });
  const zs = zc + tw / 2 - 0.02, n = Math.max(1, Math.round(hp / 0.2)), run = W / 2 - 0.05 - zs, sw = 1.3; // 계단: 땅에서 단 꼭대기까지 한 줄로 오른다
  steps(c, sw, hp, s.pave, 0, y0, zs, run / n);
  for (const q of [-1, 1]) alfarda(c, q * (sw / 2 + 0.21), y0, zs, hp, run);
  serpent(c, yt, zc + 0.35, late ? 1.12 : 1, late, teal, red);
  // 깃대와 깃털 부채, 깃대를 따라 길게 맨 깃발
  const zp = zc - 0.95, hm = H - 0.85 - yt, len = clamp(hm * 0.36, 3, 5.2);
  k.stage(3, 2).piece(() => {
    k.box(0.7, 0.5, 0.7, shade(s.base, -0.06), 0, yt, zp).drum(0.08, 0.16, hm, 6, POLE, 0, yt, zp, false);
    for (let yy = 1.6; yy < hm - len - 1; yy += 1.7) { const r = 0.16 - (0.08 * yy) / hm + 0.015; k.drum(r, r, 0.14, 6, ROPE, 0, yt + yy, zp, false); } // 밧줄 매듭
  });
  k.stage(3, 3);
  fan(c, 0, H - 1.2, zp, 0.6, 0.6);
  k.piece(() => k.cloth([0.1, H - 1.5, zp], [0, -len, 0], [1.35, 0, 0], [c.cloth, CREAM, c.cloth], 'fly', 1, [0.7, 0.82]));
  for (const q of [-1, 1]) maguey(k, q * 2.05, y0, 1.5, 0.8);
  if (level > 1) for (const q of [-1, 1]) fire(c, q * (tw / 2 - 0.34), yt, zc - 0.25, 0.7);
  if (level > 2) { k.stage(3, 3); for (const q of [-1, 1]) fan(c, q * 2.05, y0, 2.1, 3, 0.6); }
}

const MONUMENT: Record<FactionId, (c: Site) => void> = { moru: rome, irang: c => (c.era === 2 ? obelisk(c) : pyramid(c)), seori: china, neoul: aztec };
/** 기념비. 문명마다 제 꼴로 그린다. */
export const monument = (c: Site): void => MONUMENT[c.f](c);
