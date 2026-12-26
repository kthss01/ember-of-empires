import * as THREE from 'three';
import type { FactionId } from '../../sim/types';
import type { Kit, P3 } from '../kit';
import { alfarda, CLAY, discs, fan, maguey, POLE, stepped } from './aztecParts';
import { BRICK, eaves, layers } from './chinaParts';
import { banner, bays, BRONZE, CREAM, drape, faces, fire, GOLD, mesh, NIGHT, onFace, onLean, pad, ROPE, roundel, shade, steps, TAU } from './common';
import { band, cornice, matShade, WOOD } from './egyptParts';
import type { Site } from './types';

// 별바라기터: 밑변 18 × 18, 꼭대기 28m. 별을 읽는 곳이라 문명마다 하늘을 재는 제 방법을 보인다(docs/08-civilizations.md의 건물 표).
// 로마는 넓은 돌바닥에 눈금을 새긴 큰 해시계, 이집트는 신전 지붕 위의 별 보는 단, 중국은 회랑을 두른 두 층 흙단과 청동 고리 기구, 아즈텍은 고깔 지붕을 인 둥근 집과 겨냥 막대.
// 유적 하나를 베끼지 않고, 읽을 수 있는 글자와 신의 얼굴은 넣지 않는다.

/** 아래를 보는 고리 면. 처마 밑을 막아, 올려다볼 때 지붕 속이 비쳐 보이지 않게 한다. */
function under(k: Kit, r0: number, r1: number, y: number, seg: number, color: string, x = 0, z = 0): void {
  const v: number[] = [];
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * TAU, b = ((i + 1) / seg) * TAU, p = (r: number, t: number): number[] => [x + Math.sin(t) * r, y, z + Math.cos(t) * r];
    v.push(...p(r0, a), ...p(r0, b), ...p(r1, b), ...p(r0, a), ...p(r1, b), ...p(r1, a));
  }
  mesh(k, v, color);
}

// ---------- 로마 ----------

/**
 * 큰 해시계. 둥근 돌바닥에 청동 시간 줄과 철의 줄을 박고, 뒤쪽에 선 높은 기둥(바늘)의 그림자로 때를 읽는다. 기둥 끝에는 청동 공과 바늘이 있다.
 * 바닥 뒤로는 기둥을 반달꼴로 둘러 세우고 그 사이에 돌 걸상을 놓는다. 바닥에는 하늘을 겨누는 청동 통과 물시계를 둔다.
 */
function rome(c: Site): void {
  const { k, s, era, w: W, h: H } = c, y0 = pad(c), R = W / 2 - 0.55, yf = y0 + 0.16, stone = era === 2 ? shade(s.pave, 0.035) : s.pave, line = shade(stone, -0.11), zg = -3.4;
  k.stage(0).drum(R + 0.3, R + 0.34, 0.08, 20, s.base, 0, y0, 0).drum(R, R, 0.16, 20, s.pave, 0, y0, 0);
  // 바닥의 눈금: 가장자리의 검고 흰 조각 띠, 바늘 발치에서 퍼지는 시간 줄, 철을 가르는 둥근 줄, 줄 끝의 표지 돌
  const Rl = R - 0.95, fanA = 1.08, pt = (r: number, a: number, y: number, oz = 0): P3 => [Math.sin(a) * r, y, oz + Math.cos(a) * r];
  k.stage(0, 1).piece(() => { for (let i = 0; i < 40; i++) { const a = (i / 40) * TAU, b = ((i + 1) / 40) * TAU; k.quad(pt(R - 0.6, a, yf + 0.012), pt(R - 0.12, a, yf + 0.012), pt(R - 0.12, b, yf + 0.012), pt(R - 0.6, b, yf + 0.012), i % 2 ? NIGHT : CREAM); } });
  k.stage(0, 2).piece(() => {
    for (const r of [5.2, 7.6, 10]) for (let j = 0; j < 14; j++) {
      const a = -fanA + (j / 14) * fanA * 2, b = -fanA + ((j + 1) / 14) * fanA * 2;
      if (Math.hypot(Math.sin(a) * r, zg + Math.cos(a) * r) > Rl || Math.hypot(Math.sin(b) * r, zg + Math.cos(b) * r) > Rl) continue;
      k.quad(pt(r - 0.05, a, yf + 0.012, zg), pt(r + 0.05, a, yf + 0.012, zg), pt(r + 0.05, b, yf + 0.012, zg), pt(r - 0.05, b, yf + 0.012, zg), s.frame);
    }
  });
  k.stage(0, 3);
  for (let i = 0; i <= 10; i++) {
    const a = -fanA + (i / 10) * fanA * 2, dx = Math.sin(a), dz = Math.cos(a), gd = zg * dz, t1 = -gd + Math.sqrt(gd * gd - zg * zg + Rl * Rl), t0 = 3.3, hw = i % 5 === 0 ? 0.09 : 0.05, y = yf + 0.022;
    const p = (t: number, q: number): P3 => [dx * t + dz * q * hw, y, zg + dz * t - dx * q * hw];
    k.piece(() => k.quad(p(t0, -1), p(t1, -1), p(t1, 1), p(t0, 1), BRONZE).frustum(0.5, 0.5, 0.6, 0.34, 0.34, stone, dx * (t1 + 0.4), yf, zg + dz * (t1 + 0.4)).box(0.24, 0.07, 0.24, BRONZE, dx * (t1 + 0.4), yf + 0.6, zg + dz * (t1 + 0.4)));
  }
  // 바늘 기둥: 둥근 디딤돌 세 단, 네모 받침, 세로 홈을 판 높은 몸, 머리, 청동 공과 바늘
  k.stage(1);
  [2.9, 2.5, 2.1].forEach((r, i) => k.drum(r, r, 0.22, 16, i % 2 ? shade(s.pave, -0.035) : stone, 0, yf + i * 0.22, zg));
  const y1 = yf + 0.66, pw = 3.1, ph = 2.5, yd = y1 + 0.3, y2 = yd + ph + 0.36;
  k.box(pw + 0.4, 0.3, pw + 0.4, s.base, 0, y1, zg).box(pw, ph, pw, s.wall, 0, yd, zg).box(pw + 0.2, 0.16, pw + 0.2, stone, 0, y2 - 0.36, zg).box(pw + 0.5, 0.2, pw + 0.5, stone, 0, y2 - 0.2, zg);
  k.stage(1, 1).at(0, 0, zg, 0, () => { for (const f of faces(pw, pw)) onFace(k, f, 0, yd, 0, () => k.piece(() => {
    onLean(k, 0, -pw / 2 + 0.25, pw / 2 - 0.25, 0.25, ph - 0.25, 0.012, s.base);
    onLean(k, 0, -pw / 2 + 0.25, pw / 2 - 0.25, ph - 0.38, ph - 0.3, 0.022, s.trim);
    if (f.side) roundel(k, 0.5, BRONZE, shade(BRONZE, -0.14), 0, ph * 0.46, 0.014);
  })); });
  drape(c, 0, yd + 0.4, zg + pw / 2 + 0.02, 1.7, ph - 0.85);
  const r0 = 1.1, r1 = 0.93, sp = 0.72, ysp = H - 1.25 - sp, ya = ysp - sp - 0.3, yc = ya - 1, ys = y2 + 0.46, hs = yc - ys, rAt = (t: number): number => r0 + (r1 - r0) * t;
  k.stage(2).drum(r0 * 1.28, r0 * 1.4, 0.24, 14, stone, 0, y2, zg, false).drum(r0 * 1.08, r0 * 1.28, 0.22, 14, stone, 0, y2 + 0.24, zg).drum(r1, r0, hs, 14, stone, 0, ys, zg, false);
  k.stage(2, 1).piece(() => {
    const n = Math.max(2, Math.round(hs / 2.4));
    for (let i = 1; i < n; i++) { const t = i / n; k.drum(rAt(t + 0.06 / hs) + 0.016, rAt(t) + 0.016, 0.06, 14, line, 0, ys + hs * t, zg, false); }
    for (let i = 0; i < 14; i++) {
      const a = ((i + 0.5) / 14) * TAU, sx = Math.sin(a), cz = Math.cos(a), ap = Math.cos(Math.PI / 14);
      const p = (t: number, q: number): P3 => { const r = rAt(t) * ap + 0.014; return [sx * r + cz * q * 0.06, ys + hs * t, zg + cz * r - sx * q * 0.06]; };
      k.quad(p(0.015, -1), p(0.015, 1), p(0.985, 1), p(0.985, -1), line);
    }
    for (const t of [0.36, 0.7]) k.drum(rAt(t + 0.3 / hs) + 0.045, rAt(t) + 0.045, 0.3, 14, BRONZE, 0, ys + hs * t, zg, false);
  });
  k.stage(3, 0).drum(r1 * 1.08, r1 * 1.02, 0.16, 14, stone, 0, yc, zg, false).drum(r1 * 1.5, r1 * 1.04, 0.5, 14, stone, 0, yc + 0.16, zg, false).box(r1 * 3.2, 0.34, r1 * 3.2, stone, 0, ya - 0.34, zg);
  k.stage(3, 2).piece(() => k.drum(0.2, 0.36, 0.3, 8, shade(BRONZE, -0.1), 0, ya, zg, false).ball(sp, BRONZE, 0, ysp, zg).drum(sp + 0.035, sp + 0.035, 0.09, 12, GOLD, 0, ysp - 0.045, zg, false).cone(0.15, 1.36, 6, GOLD, 0, H - 1.36, zg));
  // 반달꼴로 두른 기둥과 그 위의 들보, 기둥 사이의 돌 걸상
  const cr = R - 1.15, ch = 4.4, cols: [number, number][] = [];
  for (let i = 0; i < 8; i++) { const a = Math.PI * (0.655 + (i / 7) * 0.69); cols.push([Math.sin(a) * cr, Math.cos(a) * cr]); }
  k.stage(2);
  for (const [x, z] of cols) c.civ.column(c, x, z, yf, ch, 0.3);
  for (let i = 0; i < 7; i++) {
    const [x0, z0] = cols[i], [x1, z1] = cols[i + 1];
    k.stage(3, 0).piece(() => k.beam([x0, yf + ch + 0.2, z0], [x1, yf + ch + 0.2, z1], 0.4, s.base).beam([x0, yf + ch + 0.5, z0], [x1, yf + ch + 0.5, z1], 0.24, s.roof));
    k.stage(2, 2).at((x0 + x1) / 2, yf, (z0 + z1) / 2, Math.atan2(-(z1 - z0), x1 - x0), () => k.box(1.5, 0.45, 0.46, s.base, 0, 0, 0));
  }
  // 재는 기구: 하늘을 겨누는 청동 통, 높낮이가 다른 두 그릇의 물시계, 밤에 켜는 등
  k.stage(3, 3).piece(() => {
    k.drum(0.3, 0.38, 1.2, 8, stone, -6, yf, 1.2).drum(0.44, 0.44, 0.06, 10, BRONZE, -6, yf + 1.2, 1.2).drum(0.05, 0.07, 0.6, 5, BRONZE, -6, yf + 1.26, 1.2, false);
    k.beam([-6.5, yf + 1.5, 0.85], [-5.45, yf + 2.45, 1.6], 0.2, BRONZE).beam([-5.5, yf + 2.4, 1.56], [-5.4, yf + 2.5, 1.64], 0.26, shade(BRONZE, -0.12));
  });
  k.piece(() => k.box(1, 0.9, 1, stone, 6, yf, 1.2).drum(0.36, 0.36, 0.8, 10, BRONZE, 6, yf + 0.9, 1.2).box(0.8, 2, 0.8, shade(stone, -0.04), 6.7, yf, 0.2).pot(6.7, yf + 2, 0.2, 1.8, '#b8693f', s.trim));
  for (const [x, z] of [[-4.7, 5.9], [4.7, 5.9], [-7.3, -1.2], [7.3, -1.2]]) k.piece(() => k.drum(0.07, 0.13, 1.5, 6, shade(BRONZE, -0.08), x, yf, z, false).lamp(x, yf + 1.5, z, 1.7, BRONZE));
  for (const q of [-1, 1]) banner(c, q * 3.1, yf, R - 1.25, 7, 1.6);
}

// ---------- 이집트 ----------

/** 별 띠의 짙은 남빛, 설화석고 */
const STARBLUE = '#1f3a6e', ALABASTER = '#ece4d2';

/** 기운 몸(w × d, 높이 1마다 sl만큼 든다)의 꼭대기 아래에 두르는 별 띠: 짙은 남빛 띠에 금빛 점을 박는다. yy는 몸 밑에서 띠 밑까지의 높이 */
function starBand(c: Site, w: number, d: number, y: number, sl: number, yy: number, sub = 1): void {
  const { k } = c;
  k.stage(2, sub).piece(() => {
    band(k, w, d, y, sl, yy, 1, 0.02, STARBLUE);
    for (const f of faces(w, d)) onFace(k, f, 0, y, 0, () => { for (const u of bays(f.len - sl * (yy + 1) * 2 - 0.7, 0.95)) onLean(k, sl, u - 0.1, u + 0.1, yy + 0.4, yy + 0.6, 0.034, GOLD); });
  });
}
/** 파피루스 화단: 낮은 흙벽돌 턱 안에 키가 고르지 않은 줄기가 서고 끝마다 술이 벌어진다. z를 따라 len만큼 길다. */
function reeds(c: Site, x: number, y: number, z: number, len: number): void {
  const { k, s } = c, n = Math.max(3, Math.round(len / 0.6));
  k.stage(3, 3).piece(() => {
    k.box(1.1, 0.3, len, s.base, x, y, z).box(0.86, 0.04, len - 0.24, '#6b5a3c', x, y + 0.3, z);
    for (let i = 0; i < n; i++) {
      const zz = z + ((i + 0.5) / n - 0.5) * (len - 0.5), xx = x + (i % 2 ? 0.16 : -0.14), h = 1.5 + ((i * 7) % 4) * 0.22;
      k.box(0.05, h, 0.05, '#5f8a40', xx, y + 0.3, zz).drum(0.2, 0.03, 0.26, 5, '#86a64e', xx, y + 0.3 + h - 0.06, zz);
    }
  });
}
/**
 * 신전 지붕 위의 별 보는 단. 앞에는 위로 좁아지는 두 탑의 문이 서고 탑 앞에 높은 깃대 넷이 선다. 뒤채의 평평한 지붕에 마주 앉는 두 자리와 다림추 틀이 있고, 옆의 긴 계단으로 오른다.
 * 처마 아래에는 금빛 별을 박은 남빛 띠를 두른다(신전 천장에 그리던 별 하늘).
 */
function egypt(c: Site): void {
  const { k, s, h: H } = c, y0 = pad(c), seam = shade(s.wall, -0.06);
  const zp = 5.7, tw = 6.5, td = 3.4, hp = 20, pin = 0.75, tx = 4.95, sl = pin / hp, hw = 13.6, hd = 12.4, hz = -2.3, hh = 8.4, hin = 0.55, sh = hin / hh;
  // 탑문: 두 탑과 그 사이의 문
  for (const q of [-1, 1]) k.at(q * tx, 0, zp, 0, () => {
    k.stage(1).batter(tw, hp, td, pin, s.wall, 0, y0, 0);
    k.stage(2, 1).piece(() => {
      band(k, tw, td, y0, sl, 0, 1.2, 0.03, s.base);
      band(k, tw, td, y0, sl, hp * 0.5, 0.32, 0.02, s.trim);
      band(k, tw, td, y0, sl, hp * 0.5 + 0.5, 0.2, 0.02, s.accent);
      for (const u of [-1.6, 1.6]) onFace(k, faces(tw, td)[0], u, y0, 0, () => onLean(k, sl, -0.36, 0.36, 1.2, 8.2, 0.012, shade(s.wall, -0.07))); // 깃대가 서는 홈
      for (const yy of [3, 4.8, 6.6, 12.4, 14.2, 16, 17.6]) band(k, tw, td, y0, sl, yy, 0.05, 0.02, seam); // 돌 켜의 줄
      for (const f of faces(tw, td)) onFace(k, f, 0, y0, 0, () => bays(f.len - sl * 19.2 - 0.5, 0.56).forEach((u, i) => { // 띠 아래의 풀꽃 줄: 줄기와 봉오리
        onLean(k, sl, u - 0.07, u + 0.07, 8.5, 9.25, 0.014, s.leaf);
        onLean(k, sl, u - 0.15, u + 0.15, 9.25, 9.55, 0.014, i % 2 ? s.accent : s.trim);
      }));
    });
    starBand(c, tw, td, y0, sl, hp - 1.35, 2);
    cornice(c, tw - pin * 2, td - pin * 2, y0 + hp, 0.9, 0.38, 3, 0);
    for (const u of [-1.6, 1.6]) { // 깃대와 그것을 탑에 무는 걸쇠, 좁고 긴 진영 색 깃발
      const z = td / 2 + 0.32;
      k.stage(3, 3).piece(() => {
        k.drum(0.08, 0.2, H - y0 - 0.16, 6, WOOD, u, y0, z, false).bead(0.13, GOLD, u, H - 0.11, z);
        for (const yy of [9, 16]) k.box(0.34, 0.22, 0.6 + sl * yy, s.base, u, y0 + yy, z - (0.6 + sl * yy) / 2 + 0.14);
        k.cloth([u + 0.1, H - 0.55, z], [0, -0.8, 0], [2.8, 0, 0], c.cloth, 'fly');
      });
    }
  });
  const gh = 11, zg = zp + 1.3;
  k.stage(1).box(4.6, gh, 2.6, s.wall, 0, y0, zp);
  k.at(0, 0, zp, 0, () => cornice(c, 4.6, 2.6, y0 + gh, 0.7, 0.3, 2, 2));
  k.stage(1).piece(() => { for (const q of [-1, 1]) k.box(0.5, 7.6, 0.5, s.base, q * 1.55, y0, zg + 0.05); k.box(3.9, 0.6, 0.56, s.base, 0, y0 + 7.6, zg + 0.05); });
  k.stage(2, 1).piece(() => {
    k.quad([-1.3, y0, zg + 0.012], [1.3, y0, zg + 0.012], [1.3, y0 + 7.6, zg + 0.012], [-1.3, y0 + 7.6, zg + 0.012], NIGHT);
    k.quad([-1.8, y0 + 7.74, zg + 0.342], [1.8, y0 + 7.74, zg + 0.342], [1.8, y0 + 7.9, zg + 0.342], [-1.8, y0 + 7.9, zg + 0.342], s.trim).quad([-1.8, y0 + 7.96, zg + 0.342], [1.8, y0 + 7.96, zg + 0.342], [1.8, y0 + 8.08, zg + 0.342], [-1.8, y0 + 8.08, zg + 0.342], s.accent);
  });
  drape(c, 0, y0 + 6.3, zg + 0.34, 2.4, 1.2, 0, true);
  // 뒤채: 안으로 기운 벽과 오목 처마. 벽 아래의 돌 굽, 허리의 색 네모 줄, 높은 살창, 처마 아래의 별 띠
  k.stage(1).batter(hw, hh, hd, hin, s.wall, 0, y0, hz).box(hw - hin * 2 - 0.1, hh, 2, s.wall, 0, y0, hz + hd / 2 - 0.1);
  k.at(0, 0, hz, 0, () => {
    k.stage(2, 1).piece(() => {
      band(k, hw, hd, y0, sh, 0, 1, 0.03, s.base);
      for (const yy of [2.1, 3.2]) band(k, hw, hd, y0, sh, yy, 0.05, 0.02, seam);
      for (const f of faces(hw, hd)) if (f.side) onFace(k, f, 0, y0, 0, () => {
        bays(f.len - 2, 0.9).forEach((u, i) => onLean(k, sh, u - 0.13, u + 0.13, hh * 0.52, hh * 0.52 + 0.26, 0.014, [s.trim, s.accent, s.leaf][i % 3]));
        if (f.side % 2) for (const u of bays(f.len - 3, 2.1)) onLean(k, sh, u - 0.16, u + 0.16, hh * 0.66, hh * 0.66 + 0.9, 0.014, NIGHT);
      });
    });
    starBand(c, hw, hd, y0, sh, hh - 1.25);
    cornice(c, hw - hin * 2, hd - hin * 2, y0 + hh, 0.8, 0.34, 3, 0);
  });
  const yr = y0 + hh + 0.8;
  k.at(7.2, 0, 3.4, Math.PI, () => steps(c, 1.4, yr - y0, s.base, 0, y0, 0, 0.25)); // 지붕으로 오르는 옆 계단
  // 지붕 위: 별 보는 단과 마주 앉는 두 자리, 다림추를 드리운 틀, 겨냥 막대, 물시계, 그늘막
  const dx = -2, dz = -3.4, yd = yr + 0.6;
  k.stage(3, 2).piece(() => k.box(5.9, 0.2, 3.7, s.base, dx, yr, dz).box(5.2, 0.4, 3, s.pave, dx, yr + 0.2, dz));
  k.stage(3, 3).piece(() => {
    for (const q of [-1, 1]) k.box(0.62, 0.45, 0.72, s.base, dx + q * 1.75, yd, dz).box(0.14, 0.55, 0.72, s.base, dx + q * 2.05, yd + 0.45, dz);
    for (const v of [-1, 1]) k.frustum(0.12, 0.12, 2.7, 0.09, 0.09, WOOD, dx, yd, dz + v * 1.05);
    k.box(0.1, 0.1, 2.4, WOOD, dx, yd + 2.6, dz).box(0.025, 1.75, 0.025, ROPE, dx, yd + 0.85, dz).bead(0.1, BRONZE, dx, yd + 0.78, dz, 1.4);
    k.box(0.05, 1.15, 0.05, WOOD, dx + 1.1, yd, dz + 0.5).box(0.16, 0.1, 0.03, BRONZE, dx + 1.1, yd + 1.15, dz + 0.5);
    k.drum(0.34, 0.22, 0.62, 8, ALABASTER, dx - 1.9, yd, dz + 1.05, false).drum(0.28, 0.28, 0.03, 8, '#5fa3b3', dx - 1.9, yd + 0.56, dz + 1.05);
  });
  k.stage(3, 3);
  matShade(c, 3.6, yr, -5.6, 3.4, 2.6, 2.3);
  k.piece(() => k.pot(2.9, yr, -5.9, 1.5, '#b8693f', s.trim).pot(3.6, yr, -5.2, 1.2, ALABASTER, s.accent).pot(4.4, yr, -6, 1.4, '#b8693f', s.trim));
  for (const q of [-1, 1]) fire(c, q * 2.3, y0, 8.3, 1.15);
  reeds(c, -7.9, y0, -5, 3.6);
  reeds(c, -7.9, y0, 0.2, 3.6);
}

// ---------- 중국 ----------

/** 마루 둘레의 붉은 난간: 반 너비 a인 네모의 네 변에 동자기둥과 가로대 둘. skip이 참인 자리(면, 면을 따른 자리)는 비운다. */
function railing(c: Site, a: number, y: number, skip?: (side: number, u: number) => boolean): void {
  const { k, s } = c;
  k.stage(3, 2);
  for (const f of faces(a * 2, a * 2)) onFace(k, f, 0, y, 0, () => k.piece(() => {
    const n = Math.max(2, Math.round((a * 2) / 2.3));
    for (let i = 0; i < n; i++) {
      const u0 = -a + (i * a * 2) / n, u1 = u0 + (a * 2) / n;
      if (skip?.(f.side, (u0 + u1) / 2)) continue;
      k.frustum(0.13, 0.13, 1.05, 0.1, 0.1, s.frame, u0, 0, 0);
      if (i === n - 1 || skip?.(f.side, u1 + 0.01)) k.frustum(0.13, 0.13, 1.05, 0.1, 0.1, s.frame, u1, 0, 0);
      k.box(u1 - u0, 0.09, 0.1, s.frame, (u0 + u1) / 2, 0.9, 0).box(u1 - u0, 0.06, 0.06, s.leaf, (u0 + u1) / 2, 0.45, 0);
    }
  }));
}
/**
 * 다진 흙단 두 층. 아래층 둘레에 붉은 기둥과 잿빛 기와의 긴 회랑을 두르고, 위층 앞면을 따라 돌계단이 오른다.
 * 꼭대기의 열린 단에는 청동 고리를 겹친 기구와 해 그림자를 재는 막대가 있고, 모서리의 높은 장대 끝에서 청동 새가 바람을 가리킨다.
 */
function china(c: Site): void {
  const { k, s, w: W, h: H } = c, y0 = pad(c), earth = s.base, yg = y0 + 0.4, G = W / 2 - 0.65, a1 = 6.3, l1 = 0.5, h1 = 8, a2 = 4, l2 = 0.35, h2 = 7;
  k.stage(0).slab(W - 0.8, 0.4, W - 0.8, 0.1, BRICK, 0, y0, 0);
  steps(c, 3, 0.4, s.pave, 0, y0, W / 2 - 0.4, 0.2);
  // 아래층과 회랑
  k.stage(1).batter(a1 * 2, h1, a1 * 2, l1, earth, 0, y0, 0);
  layers(c, a1 * 2, a1 * 2, y0, h1, l1, undefined, 0.62, false);
  const yd1 = y0 + h1 + 0.12, t1 = a1 - l1, lo = yg + 3, hi = lo + 1.25, iw = (a1 - (l1 * (hi - y0)) / h1) * 2;
  k.stage(2).box(t1 * 2 + 0.16, 0.14, t1 * 2 + 0.16, s.pave, 0, yd1 - 0.14, 0);
  k.stage(1).piece(() => { for (const f of faces(G * 2, G * 2)) for (let i = 0; i < 7; i++) onFace(k, f, -G + (i * G * 2) / 7, yg, 0, () => k.drum(0.11, 0.13, lo - yg, 6, s.frame, 0, 0, 0, false)); });
  k.stage(1, 1).piece(() => { for (const f of faces(G * 2, G * 2)) onFace(k, f, 0, lo - 0.36, 0, () => k.box(G * 2 + 0.16, 0.22, 0.16, s.leaf, 0, 0, 0)); });
  eaves(c, (G + 0.02) * 2, (G + 0.02) * 2, lo, hi - lo, 0.38, iw, iw, 2, 1.1);
  k.stage(2, 1).piece(() => k.box(2.7, 3.1, 0.44, s.frame, 0, yg, a1 - 0.12).quad([-1, yg, a1 + 0.112], [1, yg, a1 + 0.112], [1, yg + 2.8, a1 + 0.112], [-1, yg + 2.8, a1 + 0.112], NIGHT));
  for (const q of [-1, 1]) drape(c, q * (G * 2) / 7, yg + 0.85, G + 0.1, 1.3, 1.85, 0, true);
  railing(c, t1 - 0.14, yd1);
  // 위층과 그 앞면을 따라 오르는 계단
  const yd2 = yd1 + h2 + 0.12, t2 = a2 - l2, rise = yd2 - yd1, zs = t2 + 0.75, xs = -2.6, n = Math.max(1, Math.round(rise / 0.2));
  k.stage(2).batter(a2 * 2, h2, a2 * 2, l2, shade(earth, 0.03), 0, yd1, 0).box(t2 * 2 + 0.2, 0.14, t2 * 2 + 0.2, s.pave, 0, yd2 - 0.14, 0);
  layers(c, a2 * 2, a2 * 2, yd1, h2, l2, undefined, 0.62, false);
  k.stage(2, 1).box((a2 - l2 * 0.5) * 2 + 0.05, 0.2, (a2 - l2 * 0.5) * 2 + 0.05, BRICK, 0, yd1 + h2 * 0.5 - 0.1, 0);
  const run = n * 0.21, seam = shade(s.pave, -0.1);
  k.stage(2, 2).at(xs, 0, zs, Math.PI / 2, () => k.flight(1.5, rise, run, n, s.pave, 0, yd1, 0));
  k.box(t2 + xs, rise, 1.5, shade(s.pave, -0.03), (xs - t2) / 2, yd1, zs); // 계단 머리의 디딤 자리
  k.stage(2, 3).piece(() => { // 돌 켜의 줄: 계단의 옆면과 디딤 자리를 따라
    for (let j = 1; j * 0.62 < rise - 0.3; j++) {
      const len = run * (1 - (j * 0.62) / rise);
      k.box(len - 0.16, 0.05, 0.012, seam, xs + len / 2, yd1 + j * 0.62, zs + 0.752).box(t2 + xs + 0.016, 0.05, 1.516, seam, (xs - t2) / 2, yd1 + j * 0.62, zs);
    }
  });
  railing(c, t2 - 0.02, yd2, (side, u) => side === 0 && u < xs + 0.6);
  // 청동 고리 기구: 수평 고리, 곧추선 고리, 기운 고리와 그 가운데의 겨냥 통
  const ax = 1.3, az = 0.3, R = 1.25, yc = yd2 + 0.3 + 1.8, ring = (r: number, turn: (g: THREE.BufferGeometry) => THREE.BufferGeometry, color: string): Kit => k.add(turn(new THREE.TorusGeometry(r, 0.06, 4, 16)).translate(ax, yc, az), color);
  k.stage(3, 2).piece(() => {
    k.box(2.5, 0.3, 2.5, s.pave, ax, yd2, az);
    for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([ax + q * 0.95, yd2 + 0.3, az + v * 0.95], [ax + q * R * 0.7, yc, az + v * R * 0.7], 0.11, shade(BRONZE, -0.1));
    ring(R, g => g.rotateX(Math.PI / 2), BRONZE);
    ring(R * 0.98, g => g.rotateY(Math.PI / 2), BRONZE);
    ring(R * 0.9, g => g.rotateX(Math.PI / 2 - 0.62), shade(BRONZE, 0.06));
    k.beam([ax, yc - 0.82, az - 0.58], [ax, yc + 0.82, az + 0.58], 0.1, shade(BRONZE, -0.14));
  });
  k.stage(3, 3).piece(() => k.box(0.3, 0.2, 3.2, s.pave, -2.3, yd2, -0.9).box(0.14, 2.2, 0.14, BRONZE, -2.3, yd2 + 0.2, -2.35).box(0.5, 0.06, 0.06, BRONZE, -2.3, yd2 + 2.34, -2.35)); // 해 그림자를 재는 막대와 눈금 돌
  // 바람을 가리키는 청동 새: 높은 장대와 버팀줄, 그 아래의 긴 진영 색 깃발
  const px = 2.9, pz = -2.9, hpole = H - 0.62 - yd2;
  k.piece(() => {
    k.drum(0.06, 0.17, hpole, 6, s.frame, px, yd2, pz, false);
    for (const [gx, gz] of [[t2 - 0.1, -0.4], [0.4, -(t2 - 0.1)], [t2 - 0.1, -(t2 - 0.1)]]) k.beam([px, yd2 + hpole * 0.55, pz], [gx, yd2 + 0.1, gz], 0.035, ROPE);
    const by = H - 0.42;
    k.beam([px - 0.5, by - 0.02, pz], [px + 0.34, by + 0.06, pz], 0.2, BRONZE).bead(0.13, BRONZE, px + 0.46, by + 0.2, pz);
    k.tri([px + 0.56, by + 0.22, pz], [px + 0.8, by + 0.14, pz], [px + 0.56, by + 0.12, pz], GOLD).tri([px + 0.56, by + 0.12, pz], [px + 0.8, by + 0.14, pz], [px + 0.56, by + 0.22, pz], GOLD);
    for (const v of [-1, 1]) k.tri([px + 0.2, by + 0.06, pz], [px - 0.3, by + 0.04, pz], [px - 0.14, H, pz + v * 0.6], BRONZE).tri([px - 0.3, by + 0.04, pz], [px + 0.2, by + 0.06, pz], [px - 0.14, H, pz + v * 0.6], BRONZE);
    k.cloth([px + 0.08, H - 1.05, pz], [0, -0.55, 0], [3.2, 0, 0], c.cloth, 'fly');
  });
  banner(c, t2 - 0.5, yd2, t2 - 0.5, 4.4, 1.4);
  banner(c, -(t2 - 0.5), yd2, -(t2 - 0.5), 4.4, 1.4);
  for (const q of [-1, 1]) fire(c, q * (t1 - 0.9), yd1, t1 - 0.9, 1);
}

// ---------- 아즈텍 ----------

/** 짚 지붕의 두 빛깔 */
const THATCH = '#cdb070', THATCH2 = '#b89a58';

/** 엇갈려 세운 겨냥 막대 한 쌍: 돌 받침에 꽂은 두 막대가 위에서 엇갈리고, 그 사이의 틈으로 별을 겨눈다. */
function sight(c: Site, x: number, y: number, z: number, h: number, ry = 0): void {
  const { k, s } = c;
  k.stage(3, 3).at(x, y, z, ry, () => k.piece(() => {
    k.box(1.5, 0.22, 0.42, s.base, 0, 0, 0);
    k.beam([-0.55, 0.2, 0], [0.42, h, 0], 0.09, POLE).beam([0.55, 0.2, 0.02], [-0.42, h, 0.02], 0.09, POLE).bead(0.1, ROPE, 0, 0.2 + (h - 0.2) * 0.567, 0.01);
  }));
}
/** 깃털 부채를 인 장대와 장대를 따라 길게 맨 진영 색 깃발 */
function pantli(c: Site, x: number, y: number, z: number, h: number): void {
  const { k } = c;
  k.stage(3, 3).piece(() => k.drum(0.06, 0.12, h - 0.5, 6, POLE, x, y, z, false).cloth([x + 0.08, y + h - 0.8, z], [0, -h * 0.4, 0], [1.3, 0, 0], [c.cloth, CREAM, c.cloth], 'fly', 1, [0.7, 0.82]));
  fan(c, x, y + h - 1.1, z, 0.55, 0.55);
}
/**
 * 비탈진 네모 단 위에 둥근 단을 올리고, 그 위에 둥근 몸통과 높은 고깔 짚 지붕을 얹는다. 앞의 가파른 계단이 단 꼭대기로 오른다.
 * 문 앞과 그 양옆에 엇갈려 세운 겨냥 막대가 서고, 계단 머리에는 불 그릇, 단의 앞 모서리에는 깃발 장대가 선다.
 */
function aztec(c: Site): void {
  const { k, s, era, w: W, h: H } = c, y0 = pad(c, s.pave, 0.14, 0.05), late = era !== 1, red = late ? s.frame : s.trim, pw = 13.2, zc = -2.3, hp = 5.2, yp = y0 + hp;
  let tw = pw;
  k.at(0, 0, zc, 0, () => { tw = stepped(c, pw, y0, yp, { cut: [0.56, 0.44], solid: () => true }).w; });
  k.stage(2, 1).box(tw - 0.4, 0.03, tw - 0.4, s.pave, 0, yp, zc);
  const zs = zc + tw / 2 - 0.02, n = Math.max(1, Math.round(hp / 0.2)), run = W / 2 - 0.1 - zs, sw = 4.2;
  steps(c, sw, hp, s.pave, 0, y0, zs, run / n);
  for (const q of [-1, 1]) alfarda(c, q * (sw / 2 + 0.3), y0, zs, hp, run, 0.6);
  // 둥근 단과 그리로 오르는 짧은 계단
  const zr = zc - 0.5, rr = 5.2, rh = 1.9, yr = yp + rh, seg = 18;
  k.stage(2).drum(rr - 0.08, rr, rh - 0.4, seg, s.wall, 0, yp, zr, false).drum(rr + 0.06, rr + 0.06, 0.4, seg, late ? red : s.base, 0, yr - 0.4, zr).drum(rr - 0.2, rr - 0.2, 0.03, seg, s.pave, 0, yr, zr);
  const m = Math.max(1, Math.round(rh / 0.2));
  k.stage(2, 1).flight(2.4, rh, m * 0.165, m, s.pave, 0, yp, zr + rr - 0.15);
  // 둥근 몸통: 아래의 붉은 띠, 위의 붉은 띠와 흰 원반, 앞의 돌 문틀
  const br = 4, bh = 5.6, yw = yr + bh, ap = Math.cos(Math.PI / seg);
  k.stage(2).drum(br - 0.1, br, bh, seg, s.wall, 0, yr, zr, false);
  k.stage(2, 1).piece(() => {
    k.drum(br + 0.035, br + 0.04, 0.9, seg, red, 0, yr, zr, false).drum(br - 0.03, br - 0.045, 0.8, seg, late ? red : s.base, 0, yw - 0.8, zr, false);
    if (late) for (let i = 0; i < seg; i++) { // 띠마다 면 가운데에 흰 원반
      const a = ((i + 0.5) / seg) * TAU;
      k.at(Math.sin(a) * (rr + 0.06) * ap, yr - 0.2, zr + Math.cos(a) * (rr + 0.06) * ap, a, () => discs(k, 0.01, 0, 0.12, 1, s.wall, 0.02));
      k.at(Math.sin(a) * (br - 0.036) * ap, yw - 0.4, zr + Math.cos(a) * (br - 0.036) * ap, a, () => discs(k, 0.01, 0, 0.16, 1, s.wall, 0.03));
    }
  });
  const zd = zr + br;
  k.stage(1).piece(() => { for (const q of [-1, 1]) k.box(0.46, 3.5, 0.62, s.base, q * 1.2, yr, zd - 0.12); k.box(3.1, 0.56, 0.72, s.base, 0, yr + 3.5, zd - 0.12); });
  k.stage(2, 2).piece(() => k.quad([-0.97, yr, zd + 0.012], [0.97, yr, zd + 0.012], [0.97, yr + 3.5, zd + 0.012], [-0.97, yr + 3.5, zd + 0.012], NIGHT).quad([-1.4, yr + 3.66, zd + 0.252], [1.4, yr + 3.66, zd + 0.252], [1.4, yr + 3.86, zd + 0.252], [-1.4, yr + 3.86, zd + 0.252], red));
  // 고깔 짚 지붕: 여섯 겹으로 오르고 꼭대기를 흙 그릇으로 덮는다
  const ye = yw - 0.15, er = 4.75, yt = H - 0.9, th = yt - ye, dim = shade(THATCH2, -0.14), coats = 6, rc = (t: number): number => er + (0.45 - er) * t;
  for (let i = 0; i < coats; i++) { // 여섯 겹: 겹마다 아래 끝이 밑의 겹보다 조금 나와 그늘이 진다
    const a = i / coats, b = (i + 1) / coats, r0 = rc(a) + (i ? 0.2 : 0);
    k.stage(3, 1).drum(rc(b), r0, th * (b - a), seg, i % 2 ? THATCH2 : THATCH, 0, ye + th * a, zr, false);
    k.stage(3, 0).piece(() => under(k, i ? rc(a) - 0.02 : br - 0.14, r0, ye + th * a, seg, dim, 0, zr));
  }
  k.stage(3, 2).piece(() => k.drum(0.3, 0.52, 0.5, 8, CLAY, 0, yt - 0.05, zr).cone(0.2, 0.45, 6, CLAY, 0, yt + 0.45, zr));
  // 겨냥 막대와 불 그릇, 깃발 장대
  sight(c, 0, yr + 0.03, zd + 0.5, 2.7);
  for (const q of [-1, 1]) sight(c, q * 2.35, yr + 0.03, 1.15, 3.3, q * 0.45);
  for (const q of [-1, 1]) fire(c, q * 2.7, yp, 3.2, 1.1);
  for (const q of [-1, 1]) pantli(c, q * (tw / 2 - 0.7), yp, zc + tw / 2 - 0.9, 7.5);
  k.stage(3, 3);
  for (const q of [-1, 1]) { maguey(k, q * 7.7, y0, 6.6, 1.1); maguey(k, q * 7.8, y0, 0.4, 0.9); maguey(k, q * 7.7, y0, -5.5, 1); }
}

const OBSERVATORY: Record<FactionId, (c: Site) => void> = { moru: rome, irang: egypt, seori: china, neoul: aztec };
/** 별바라기터. 문명마다 제 꼴로 그린다. */
export const observatory = (c: Site): void => OBSERVATORY[c.f](c);
