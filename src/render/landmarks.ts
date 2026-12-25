import type { BuildingType } from '../sim/types';
import { around, banner, barrel, bays, bench, BRONZE, clamp, crate, CREAM, DARK, door, drape, dummy, fence, fire, GOLD, hay, IRON, ladder, LOG, logs, MAN, NIGHT, pad, place, PLANK, rail, ramp, ROCK, ROPE, sack, shade, slope, SOIL, steps, STRAW, TAU, trough, WATER, wheel } from './builds/common';
import type { Site } from './builds/types';
import { GLOW } from './kit';

// 살림과 싸움, 배움에 쓰는 건물들의 짜임. 치수는 모두 밑변 w × d와 높이 h에서 얻고, 사람 키 1.8m에 맞춘다. 앞은 z+
// 밭과 장터는 걸어서 지나가는 자리를 비운다.

const CROPS = ['#7da04a', '#c9b45a', '#5f8f3e', '#9ab04e'];

function cookfire(c: Site): void {
  const { k, s, era, w: W, h: H } = c, y0 = pad(c, '#8f8372', 0.1), R = W / 2, big = W > 3, hr = Math.min(0.66, R * 0.37), ps = hr / 0.66;
  k.stage(0).drum(hr, hr + 0.12, 0.3, 9, ROCK, 0, y0, 0, false).drum(hr - 0.06, hr - 0.06, 0.1, 9, DARK, 0, y0 + 0.06, 0); // 화덕 돌 둘레
  const th = Math.min(H - 0.2, 2.7); // 삼발이와 솥
  k.stage(1);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; k.beam([Math.sin(a) * (hr + 0.28), y0, Math.cos(a) * (hr + 0.28)], [-Math.sin(a) * 0.1, th, -Math.cos(a) * 0.1], 0.09, s.frame); }
  k.stage(3, 3).piece(() => k.beam([0, th - 0.35, 0], [0, y0 + 1.25, 0], 0.03, IRON).drum(0.34 * ps, 0.26 * ps, 0.32, 8, DARK, 0, y0 + 0.93, 0, false).drum(0.3 * ps, 0.3 * ps, 0.03, 8, '#c9a46a', 0, y0 + 1.2, 0));
  k.flame(0, y0 + 0.16, 0, 0.75 * ps).spot('steam', 0, y0 + 1.3, 0, ps); // 솥에서 오르는 흰 김
  const r = R - 0.3; // 둘러앉는 통나무 걸상. 앞은 드나들게 비우고, 뒤에는 가마나 장작을 둔다.
  k.stage(2);
  (big ? [55, 112, 248, 305] : [70, 290]).forEach((deg, i) => { const a = (deg / 360) * TAU; k.box(big ? 1 : 0.7, MAN.seat, 0.36, i % 2 ? LOG : shade(LOG, 0.05), Math.sin(a) * r, y0, Math.cos(a) * r, a); });
  if (era > 0) { // 돌터부터: 뒤에 빵 굽는 가마와 굴뚝
    const ow = big ? 0.85 : 0.5, z = -(hr + 0.15 + ow * 0.45);
    k.stage(2).piece(() => k.box(ow, 0.6, ow * 0.9, s.base, 0, y0, z).dome(ow * 0.5, s.wall, 0, y0 + 0.6, z, 1, 8, 3));
    k.stage(2, 1).glowAs(GLOW.ember, () => k.arch(0, y0 + 0.62, z + ow * 0.5 + 0.02, ow * 0.44, ow * 0.4, '#ff8a2e', 0, true));
    k.stage(3).frustum(0.3, 0.3, H - y0 - 0.95, 0.22, 0.22, era === 1 ? ROCK : s.frame, 0, y0 + 0.9, z - ow * 0.2).box(0.36, 0.1, 0.36, c.civ.hot?.(c) ?? s.trim, 0, H - 0.1, z - ow * 0.2);
    k.spot('thin', 0, H + 0.1, z - ow * 0.2, 0.5);
  } else logs(k.stage(3, 3), 0, y0, -(R - 0.55), big ? 1 : 0.6, 3);
  if (big) k.stage(3, 3).pot(Math.sin(2.62) * (R - 0.45), y0, Math.cos(2.62) * (R - 0.45), 1.3, '#b8693f', s.trim);
}

function farm(c: Site): void {
  const { k, s, era, level, cloth, w: W, d: D, h: H } = c, y0 = 0.08;
  k.stage(0).slab(W, y0, D, 0.3, shade(SOIL, -0.03));
  const lane = clamp(Math.min(W, D) * 0.2, 1.1, 2.4), bw = (W - lane) / 2 - 0.5, bd = (D - lane) / 2 - 0.5, wood = era === 0 ? LOG : s.frame;
  let i = 0;
  for (const q of [-1, 1]) for (const v of [-1, 1]) { // 밭 네 뙈기. 가운데 열십자 길은 걸어서 지나간다.
    const cx = q * (lane / 2 + bw / 2), cz = v * (lane / 2 + bd / 2), rows = Math.max(2, Math.round(bd / 0.85)), kind = i++, tall = 0.4 + level * 0.14 + (kind % 2) * 0.2;
    const zr = (j: number) => cz + ((j + 0.5) / rows - 0.5) * bd;
    k.stage(0).piece(() => { for (let j = 0; j < rows; j++) k.frustum(bw, 0.62, 0.2, bw - 0.2, 0.24, j % 2 ? SOIL : shade(SOIL, 0.035), cx, y0, zr(j)); });
    k.stage(3, 1).piece(() => { for (let j = 0; j < rows; j++) for (const u of bays(bw - 0.4, level > 2 ? 0.8 : 1.1)) k.cone(kind % 2 ? 0.13 : 0.24, tall, 4, CROPS[(kind + (level > 1 ? j : 0)) % 4], cx + u, y0 + 0.18, zr(j)); });
  }
  const fx = W / 2 - 0.2, fz = D / 2 - 0.2, g = lane / 2 + 0.1; // 울타리. 길머리는 터 둔다.
  k.stage(2);
  for (const v of [-1, 1]) for (const q of [-1, 1]) { fence(k, [q * fx, v * fz], [q * g, v * fz], y0, wood, 1.1, 2.3); fence(k, [q * fx, v * fz], [q * fx, v * g], y0, wood, 1.1, 2.3); }
  // 허수아비와 볏단 말리는 틀. 틀의 꼭대기가 밭에서 가장 높다.
  const hx = lane / 2 + bw * 0.5, hz = -(lane / 2 + bd) + 0.1, rw = Math.min(2.4, bw * 0.6);
  k.stage(1);
  for (const q of [-1, 1]) k.frustum(0.14, 0.14, H - y0, 0.1, 0.1, wood, hx + q * rw / 2, y0, hz);
  k.box(rw + 0.3, 0.1, 0.1, wood, hx, H - 0.25, hz).box(rw + 0.3, 0.1, 0.1, wood, hx, H * 0.55, hz);
  k.stage(3, 3).piece(() => { for (const u of bays(rw - 0.2, 0.5)) k.drum(0.06, 0.2, 0.75, 5, STRAW, hx + u, H - 1, hz, false); });
  dummy(k, -(lane / 2 + bw * 0.5), y0, lane / 2 + bd * 0.5, wood, cloth, 0.4);
  // 새를 쫓는 천: 허수아비의 두 팔과 말리는 틀의 장대 끝에서 나부낀다. 밭을 멀리서 알아보는 움직임이다.
  k.at(-(lane / 2 + bw * 0.5), y0, lane / 2 + bd * 0.5, 0.4, () => k.piece(() => { for (const q of [-1, 1]) k.cloth([q * 0.58 - 0.06, 1.3, 0.06], [0.12, 0, 0], [0, -0.6, 0], q > 0 ? cloth : CREAM, 'hang', 1.6); }));
  k.piece(() => k.cloth([hx + rw / 2 + 0.06, H - 0.04, hz], [0, -0.3, 0], [0.85, 0, 0], cloth, 'fly'));
  if (level > 1) k.stage(0).box(0.4, 0.05, D - 0.6, WATER, -lane / 2 - 0.25, y0 - 0.02, 0); // 2등급부터: 밭머리의 물길
  if (level > 2) { hay(k.stage(3, 3), lane / 2 + 0.6, y0, lane / 2 + 0.55, 0.9); hay(k, -(lane / 2 + 0.6), y0, -(lane / 2 + 0.55), 0.8); }
}

function trap(c: Site): void {
  const { k, w: W, h: H } = c, R = W / 2;
  k.stage(0).drum(R - 0.08, R, 0.06, 10, shade(SOIL, -0.05)).drum(R * 0.6, R * 0.68, 0.04, 8, NIGHT, 0, 0.04, 0); // 얕은 구덩이
  k.stage(1).box(W * 0.86, 0.12, 0.12, LOG, 0, 0.06, 0, 0.5).box(W * 0.86, 0.12, 0.12, shade(LOG, 0.05), 0, 0.07, 0, 0.5 + Math.PI / 2);
  k.stage(2);
  for (let g = 0; g < 6; g++) k.piece(() => { // 뾰족하게 깎은 말뚝
    for (let i = g * 2; i < g * 2 + 2; i++) { const a = (i / 12) * TAU + 0.26, r = i % 2 ? R * 0.74 : R * 0.42, h = H * (0.62 + ((i * 5) % 4) * 0.12); k.frustum(0.17, 0.17, h, 0, 0, i % 3 ? '#b99c70' : '#cdb48a', Math.sin(a) * r, 0.05, Math.cos(a) * r); }
  });
  k.stage(3, 3); // 마무리: 구덩이를 가리려고 걸쳐 놓은 잔가지와 풀
  for (let i = 0; i < 3; i++) k.piece(() => { const a = (i / 3) * TAU + 1.1, r = R * 0.8; k.beam([Math.sin(a) * r, 0.1, Math.cos(a) * r], [-Math.sin(a + 0.7) * r, 0.17, -Math.cos(a + 0.7) * r], 0.05, i % 2 ? '#7a6a48' : '#8a7a52').cone(0.16, 0.3, 4, '#6f8f45', Math.sin(a) * r * 0.5, 0.1, Math.cos(a) * r * 0.5); });
}

function mine(c: Site): void {
  const { k, s, civ, level, w: W, d: D, h: H } = c, y0 = pad(c, '#8d8578', 0.1), big = W > 6;
  const pr = clamp(Math.min(W, D) * 0.16, 0.6, 1.2), px = -W * 0.17, pz = -D * 0.06, top = H - 0.8, a = Math.min(pr + 0.55, W / 2 + px - 0.14), b = Math.min(0.42, a * 0.4);
  k.stage(0).piece(() => k.slab(Math.min(pr * 2 + 0.7, a * 2 - 0.3), 0.55, Math.min(pr * 2 + 0.7, a * 2 - 0.3), 0.2, s.base, px, y0, pz).box(Math.min(pr * 2, a * 2 - 0.9), 0.04, Math.min(pr * 2, a * 2 - 0.9), NIGHT, px, y0 + 0.53, pz)); // 돌을 두른 갱 입구
  // 도르래 틀: 위로 모이는 다리 넷과 층마다의 가로대, 뒤로 뻗은 버팀다리
  const at = (t: number) => a + (b - a) * t;
  k.stage(1);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([px + q * a, y0, pz + v * a], [px + q * b, top, pz + v * b], 0.24, s.frame);
  for (const t of [0.36, 0.7, 1]) k.piece(() => { const r = at(t), yy = y0 + (top - y0) * t; for (const v of [-1, 1]) k.box(r * 2 + 0.24, 0.16, 0.16, s.frame, px, yy - 0.16, pz + v * r).box(0.16, 0.16, r * 2 + 0.24, s.frame, px + v * r, yy - 0.16, pz); });
  for (const v of [-1, 1]) k.beam([px + b, top - 0.3, pz + v * b], [Math.min(W / 2 - 0.5, px + a + (top - y0) * 0.36), y0, pz + v * a * 0.8], 0.2, s.frame);
  k.stage(2);
  for (const [t0, t1] of [[0, 0.36], [0.36, 0.7], [0.7, 1]]) k.piece(() => { // 층마다의 가새
    const r0 = at(t0), r1 = at(t1), ya = y0 + (top - y0) * t0 + 0.1, yb = y0 + (top - y0) * t1 - 0.2;
    for (const v of [-1, 1]) k.beam([px - v * r0, ya, pz + v * r0], [px + v * r1, yb, pz + v * r1], 0.11, s.trim);
  });
  // 권양기 헛간(오른쪽 뒤). 터가 좁으면 짓지 않는다.
  const hw = clamp(W * 0.32, 1.9, 2.8), hd = clamp(D * 0.34, 1.7, 2.6), hx = W / 2 - 0.4 - hw / 2, hz = -D / 2 + 0.4 + hd / 2;
  if (big) place(c, hx, hz, hw, hd, y0, clamp(H * 0.48, 3.2, 4.2), { door: [0, Math.min(MAN.doorW, hw * 0.6), 2.3], windows: [], roof: 'small', floors: 1, room: 0.4 });
  // 도르래 바퀴와 밧줄, 두레박
  k.stage(3, 0);
  wheel(k, px, top + 0.2, pz, 0.6, IRON);
  k.stage(3, 3).piece(() => k.beam([px, top + 0.2, pz + 0.55], [px, y0 + 1.5, pz + 0.3], 0.04, ROPE).drum(0.3, 0.24, 0.42, 7, PLANK, px, y0 + 1.1, pz + 0.3, false).beam([px, top + 0.25, pz - 0.55], big ? [hx - hw * 0.2, y0 + 1.2, hz + hd / 2 + 0.3] : [px + a * 0.9, y0 + 0.4, pz - a * 0.9], 0.04, ROPE));
  ladder(k, [px - pr * 0.5, y0 + 0.3, pz + pr - 0.15], [px - pr * 0.5, y0 + 1.9, pz + pr + 0.4], s.trim, 0.5);
  { const ly = y0 + (top - y0) * 0.36 - 0.16, lz = pz + at(0.36) + 0.14; k.piece(() => k.beam([px, ly, lz], [px, ly - 0.4, lz], 0.03, IRON).lamp(px, ly - 0.76, lz, 1.3, IRON)); } // 어두운 갱 어귀를 비추는 등불: 틀의 가로대에 걸려 해가 지면 켜진다
  // 버력 더미와 광차
  const rx = W * 0.22, rz = D / 2 - 1;
  k.piece(() => { k.bead(0.55, ROCK, rx, y0 + 0.36, rz, 0.8).bead(0.4, shade(ROCK, 0.05), rx + 0.6, y0 + 0.27, rz - 0.25, 0.8); if (big) k.bead(0.36, shade(ROCK, -0.05), rx - 0.55, y0 + 0.24, rz + 0.2, 0.8).bead(0.14, BRONZE, rx + 0.1, y0 + 0.62, rz + 0.1).bead(0.12, GOLD, rx + 0.62, y0 + 0.48, rz - 0.1); });
  if (big) k.piece(() => { const cx = px + 0.1, cz = D / 2 - 1.1; k.box(1.2, 0.55, 0.8, PLANK, cx, y0 + 0.25, cz).box(1.3, 0.12, 0.12, DARK, cx, y0 + 0.14, cz - 0.3).box(1.3, 0.12, 0.12, DARK, cx, y0 + 0.14, cz + 0.3).bead(0.3, ROCK, cx, y0 + 0.82, cz, 0.7); for (const q of [-1, 1]) k.box(0.1, 0.06, D / 2 - 0.5 - pz - pr, shade(PLANK, -0.08), cx + q * 0.45, y0, (pz + pr + D / 2 - 0.5) / 2); });
  if (level > 1) k.piece(() => k.frustum(0.12, 0.12, 2.2, 0.09, 0.09, s.frame, -W / 2 + 0.45, y0, D / 2 - 0.45).lamp(-W / 2 + 0.45, y0 + 2.2, D / 2 - 0.45, 1.4, IRON)); // 2등급부터: 갱 앞의 등불
  if (level > 2 && big) { crate(k, hx - hw / 2 - 0.6, y0, hz + 0.2, 0.7, 0.2); barrel(k, hx - hw / 2 - 0.55, y0, hz - 0.6); }
  if (big) civ.clutter(c, hx, hz + hd / 2 + 0.7, y0, 1);
}

function stable(c: Site): void {
  const { k, s, civ, level, w: W, d: D, h: H } = c, y0 = pad(c, shade(c.s.pave, -0.04));
  const front = clamp(D * 0.36, 0.9, 3), bw = W - 0.7, bd = D - 0.35 - front, bz = (0.35 - front) / 2, big = bw > 8; // 말을 내어 매는 앞마당을 넓게 둔다
  const dw = clamp(bw * 0.3, 1.5, 3), dh = clamp(H * 0.42, MAN.door, 3); // 말이 드나드는 문
  const b = place(c, 0, bz, bw, bd, y0, H, { door: [0, dw, dh], windows: [1, 2, 3], sill: 1.7, bay: 2.8, room: 0.35 }), fz = bz + b.face, sl = b.slope ?? 0; // sl: 벽이 안으로 기운 만큼 문과 들보를 벽까지 물린다
  if (big) for (const q of [-1, 1]) for (const i of [0, 1]) { // 칸마다의 반문: 아래 짝만 닫혀 있다.
    const x = q * (dw / 2 + 1.35 + i * 2);
    if (Math.abs(x) < bw / 2 - 0.9) k.stage(2, 1).piece(() => k.box(1.3, 2.2, 0.08 + sl * 2.2, NIGHT, x, y0, fz + 0.03 - sl * 1.1).box(1.26, 1.15, 0.1, s.leaf, x, y0, fz + 0.05).box(1.56, 0.14, 0.16 + sl * 2.2, s.frame, x, y0 + 2.2, fz + 0.04 - sl * 1.1));
  }
  if (level > 1) { // 2등급부터: 꼴을 올리는 다락 문과 도르래
    const ly = Math.min(b.wall - 1.7, y0 + dh + 0.9), lz = fz + 0.04 - sl * (ly - y0 + 0.65);
    if (ly > y0 + dh + 0.4) k.stage(2, 1).piece(() => k.box(1.3, 1.3, 0.08 + sl * 1.3, s.leaf, 0, ly, lz).box(1.5, 0.12, 0.14 + sl * 1.3, s.frame, 0, ly + 1.3, lz));
    k.stage(3, 2).beam([0, b.wall - 0.25, fz - 0.3 - sl * (b.wall - 0.25 - y0)], [0, b.wall - 0.25, fz + Math.min(1, front - 0.3)], 0.16, s.frame);
  }
  // 앞마당: 큰 건초 더미(멀리서 보이는 누런 덩어리)와 물통, 말 매는 가로대. 낮고 긴 울타리가 마당을 두르고 문 앞만 터 둔다.
  const zf = D / 2 - 0.22, hs = big ? 1.5 : 0.75, hx = bw * 0.36, rx = dw / 2 + 0.7, gx = W / 2 - 0.3;
  k.stage(3, 3);
  hay(k, hx, y0, zf - 0.28 - 0.7 * hs, hs);
  if (big) { hay(k, hx - 1.5, y0, zf - 0.95, 1.05); hay(k, hx + 0.75, y0, fz + 0.62, 0.8); trough(k, -bw * 0.3, y0, zf - 0.6, 1.8, 0, s.frame); if (front > 2.2) rail(k, 2.4, s.frame, -bw * 0.3, y0, fz + 1.15); }
  if (front > 1.2) for (const q of [-1, 1]) { fence(k, [q * gx, zf], [q * rx, zf], y0, s.frame, 1.15, 2); fence(k, [q * gx, fz + 0.3], [q * gx, zf], y0, s.frame, 1.15, 2); }
  if (big) civ.clutter(c, -bw * 0.44 + 0.3, fz + 0.5, y0, 1);
}

function siegeyard(c: Site): void {
  const { k, s, civ, era, level, w: W, d: D, h: H } = c, y0 = pad(c, shade(c.s.pave, -0.07)), big = W > 9;
  // 뒤채: 연장과 재목을 두는 집
  const bw = W - 0.8, bd = clamp(D * 0.3, 2.2, 3.8), bz = -D / 2 + 0.4 + bd / 2;
  place(c, 0, bz, bw, bd, y0, Math.max(H * 0.62, 3.6), { door: [-bw * 0.22, Math.min(1.8, bw * 0.3), MAN.door], windows: [0, 1, 3], room: 0.4 });
  // 조립 마당: 옆은 낮은 울, 앞은 너비 5m의 큰 문틀
  const z0 = bz + bd / 2, z1 = D / 2 - 0.45, x1 = W / 2 - 0.4, gw = clamp(W * 0.36, 2, 5), gh = clamp(H * 0.48, 2.8, 4.6), wood = era === 0 ? LOG : s.frame;
  k.stage(1);
  for (const q of [-1, 1]) k.frustum(0.56, 0.56, gh + 0.5, 0.44, 0.44, wood, q * (gw / 2 + 0.28), y0, z1);
  k.box(gw + 1.5, 0.4, 0.44, wood, 0, y0 + gh, z1);
  k.stage(2);
  for (const q of [-1, 1]) { fence(k, [q * x1, z0 + 0.2], [q * x1, z1], y0, wood, 1.3, 2.2); fence(k, [q * x1, z1], [q * (gw / 2 + 0.6), z1], y0, wood, 1.3, 2.2); }
  drape(c, 0, y0 + gh - 1.1, z1 + 0.24, Math.min(1.5, gw * 0.4), 1, 0, true);
  // 들보 기중기: 돛대 기둥과 버팀목, 비스듬한 긴 팔과 밧줄
  const mx = W * 0.27, mz = z0 + (z1 - z0) * 0.3, mt = y0 + (H - y0) * 0.8, tip: [number, number, number] = [-W * 0.1, H - 0.1, z0 + (z1 - z0) * 0.56];
  k.stage(1).frustum(0.5, 0.5, mt - y0, 0.34, 0.34, wood, mx, y0, mz);
  k.beam([Math.min(x1 - 0.2, mx + 1.5), y0, mz - 0.5], [mx, y0 + (mt - y0) * 0.55, mz], 0.2, wood).beam([mx + 0.3, y0, mz + Math.min(1.8, (z1 - mz) * 0.6)], [mx, y0 + (mt - y0) * 0.55, mz], 0.2, wood);
  k.stage(3, 0).beam([mx, y0 + 1.3, mz], tip, 0.26, wood);
  k.stage(3, 2).piece(() => k.beam([mx, mt, mz], tip, 0.05, ROPE).beam(tip, [tip[0], y0 + 3.1, tip[2]], 0.05, ROPE).box(0.24, 0.3, 0.24, IRON, tip[0], y0 + 2.8, tip[2]).box(Math.min(2.4, W * 0.2), 0.26, 0.26, shade(LOG, 0.06), tip[0], y0 + 2.5, tip[2], 0.3));
  // 짓고 있는 충차: A꼴 틀 둘에 매단 통나무와 바퀴
  const rx = -W * 0.16, rz = z0 + (z1 - z0) * 0.52, rl = clamp(W * 0.3, 1.8, 4.2), rh = Math.min(2.3, gh - 0.5);
  k.stage(3, 3).piece(() => {
    for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([rx + q * rl * 0.36, y0 + 0.5, rz + v * 0.8], [rx + q * rl * 0.36, y0 + rh, rz], 0.14, wood);
    k.box(rl, 0.14, 0.14, wood, rx, y0 + rh - 0.07, rz).box(rl * 0.9, 0.2, 1.7, PLANK, rx, y0 + 0.4, rz);
    k.box(rl * 1.25, 0.34, 0.34, shade(LOG, -0.04), rx + rl * 0.1, y0 + 1.15, rz).frustum(0.44, 0.44, 0.4, 0.3, 0.3, IRON, rx + rl * 0.73, y0 + 1.12, rz);
  });
  for (const q of [-1, 1]) wheel(k, rx + q * rl * 0.3, y0 + 0.45, rz + 0.95, 0.45, PLANK, Math.PI / 2);
  if (big) { logs(k, -x1 + 1, y0, z0 + (z1 - z0) * 0.4, 3, 5, Math.PI / 2); k.piece(() => { for (let i = 0; i < 4; i++) k.bead(0.3, i % 2 ? ROCK : shade(ROCK, 0.05), x1 - 1 - (i % 2) * 0.55, y0 + 0.25 + (i > 2 ? 0.42 : 0), z1 - 0.8 - (i > 1 ? 0.5 : 0), 0.95); }); }
  if (level > 1) banner(c, mx, mt, mz, 1.6, 1.1);
  if (big) civ.clutter(c, -bw * 0.4, z0 + 0.6, y0, 1);
}

function slingtower(c: Site): void {
  const { k, s, civ, era, level, w: W, h: H } = c, y0 = pad(c), R = W / 2, sw = (R - 0.15) * 1.4, next = c.eave > 0;
  const deck = next ? Math.min(9, H - 3) : H * 0.6, sh = civ.shaft(c, sw, y0, deck), dw = Math.min(sh.w + 0.8, (R + c.eave) * 1.4), y = sh.y + 0.18;
  door(c, 0, y0, sw / 2 + 0.02, Math.min(MAN.doorW, sw * 0.4), Math.min(MAN.door, deck * 0.42), era === 0 ? s.frame : s.base, s.leaf, { bar: IRON });
  k.stage(3, 0).box(dw, 0.18, dw, era === 0 ? s.frame : s.base, 0, sh.y);
  around(c, dw, dw, 0.34, len => civ.parapet(c, len, 0.34, y));
  // 던지는 틀: A꼴 다리 둘과 굴대, 긴 던짐대. 긴 쪽이 앞 위로 솟는다.
  const ah = (H - y) * 0.6, ax = dw * 0.24, tipY = H - 0.15, tipZ = dw * 0.44, tail: [number, number, number] = [0, y + ah - (tipY - y - ah) * 0.42, -tipZ * 0.42];
  k.stage(3, 0);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * ax, y, v * dw * 0.3], [q * ax, y + ah, 0], 0.2, s.frame);
  k.box(ax * 2 + 0.5, 0.2, 0.2, IRON, 0, y + ah - 0.1, 0);
  k.stage(3, 1).beam(tail, [0, tipY, tipZ], 0.2, PLANK);
  k.stage(3, 3).piece(() => k.box(0.8, 0.7, 0.7, ROCK, 0, tail[1] - 0.8, tail[2]).beam(tail, [0, tail[1] - 0.2, tail[2]], 0.06, ROPE).beam([0, tipY, tipZ], [0, tipY - 1.3, tipZ - 0.25], 0.04, ROPE).bead(0.28, shade(ROCK, 0.06), 0, tipY - 1.45, tipZ - 0.27));
  k.piece(() => { for (let i = 0; i < 3; i++) k.bead(0.26, i % 2 ? ROCK : shade(ROCK, 0.05), dw * 0.3 - (i % 2) * 0.5, y + 0.24 + (i > 1 ? 0.4 : 0), -dw * 0.28 + (i > 1 ? 0 : 0.1), 0.95); });
  if (level > 1) for (const f of [0, 2]) k.at(0, y - 0.5, (f ? -1 : 1) * (sh.w / 2 + 0.09), f ? Math.PI : 0, () => k.cloth([-dw * 0.25, 0, 0], [dw * 0.5, 0, 0], [0, -0.8, 0], c.cloth, 'wall'));
  if (level > 2) banner(c, -dw / 2 + 0.25, y, -dw / 2 + 0.25, 2.6, 1.1);
}

function market(c: Site): void {
  const { k, s, civ, level, cloth, w: W, d: D, h: H } = c, y0 = pad(c), big = W > 8;
  const lane = clamp(W * 0.3, 1.5, 3.6), od = clamp(D * 0.26, 1.8, 2.8), ow = clamp(W * 0.4, 2.4, 5), oz = -D / 2 + 0.4 + od / 2;
  k.stage(0).box(lane, 0.04, D - 0.6, shade(s.pave, 0.06), 0, y0 - 0.01, 0); // 가운데로 걸어 들어가는 길
  place(c, 0, oz, ow, od, y0, Math.max(H * 0.8, 3.6), { door: [0, Math.min(MAN.doorW, ow * 0.5), MAN.door], roof: 'small', windows: [0], floors: 1, room: 0.4 }); // 뒤의 셈방
  // 길 양쪽의 가게: 판매대와 기둥 넷, 길 쪽으로 기운 천막
  const zs = oz + od / 2 + 0.3, zl = D / 2 - 0.4 - zs, n = Math.max(1, Math.round(zl / 3)), sl = zl / n, sdp = (W - lane) / 2 - 0.35, tones = [cloth, CREAM, shade(cloth, 0.12), '#c9a05a'];
  let i = 0;
  for (const q of [-1, 1]) for (let j = 0; j < n; j++) {
    const tone = tones[(i++ + (q > 0 ? 1 : 0)) % tones.length], goods = i;
    k.at(q * (lane / 2 + sdp / 2), y0, zs + sl * (j + 0.5), q > 0 ? -Math.PI / 2 : Math.PI / 2, () => {
      const a = sl / 2 - 0.2, f = sdp / 2 - 0.15, b = -sdp / 2 + 0.2, lo = 2.5, hi = Math.min(3.4, H * 0.55);
      k.stage(1);
      for (const u of [-1, 1]) k.frustum(0.14, 0.14, lo, 0.1, 0.1, s.frame, u * a, 0, f).frustum(0.14, 0.14, hi, 0.1, 0.1, s.frame, u * a, 0, b);
      k.stage(2).box(sl - 0.5, 0.95, 0.6, PLANK, 0, 0, f - 0.5).box(sl - 0.4, 0.07, 0.7, shade(PLANK, 0.06), 0, 0.95, f - 0.5);
      k.stage(3, 1).piece(() => k.cloth([-a - 0.15, hi, b], [a * 2 + 0.3, 0, 0], [0, lo - hi, f + 0.2 - b], tone, 'tent').cloth([-sl / 2 + 0.05, lo + 0.02, f + 0.2], [sl - 0.1, 0, 0], [0, -0.26, 0], shade(tone, -0.05), 'hang', 2)); // 바람에 부푸는 천막과 앞자락
      k.stage(3, 3);
      if (goods % 3 === 0) { k.pot(-a * 0.5, 1.02, f - 0.5, 1.2, '#b8693f', s.trim).pot(a * 0.1, 1.02, f - 0.5, 1, '#c98a58', s.accent); barrel(k, a * 0.6, 0, b + 0.5, 0.9); }
      else if (goods % 3 === 1) { for (let g = 0; g < 3; g++) k.bead(0.2, ['#c94a3a', '#d9a23a', '#7da04a'][g], (g - 1) * a * 0.5, 1.2, f - 0.5, 0.8); crate(k, -a * 0.5, 0, b + 0.5, 0.7, 0.2); }
      else { k.box(0.9, 0.16, 0.44, tones[(goods + 1) % 4], -a * 0.3, 1.02, f - 0.5).box(0.8, 0.16, 0.4, tones[(goods + 2) % 4], -a * 0.26, 1.18, f - 0.5, 0.12); sack(k, a * 0.5, 0, b + 0.5); sack(k, a * 0.5, 0.95, f - 0.5, 0.7, '#c8ab74'); }
    });
  }
  // 들머리: 높은 장대 둘 사이에 건 진영 색 천. 그 아래로 수레가 지나간다.
  const px = lane / 2 + 0.25, pz = D / 2 - 0.35, clear = Math.min(4.4, H - 1.4);
  k.stage(1);
  for (const q of [-1, 1]) k.frustum(0.3, 0.3, H - y0, 0.2, 0.2, s.frame, q * px, y0, pz);
  const drop = H - 0.4 - clear;
  k.stage(3, 2).piece(() => k.box(px * 2 + 0.5, 0.16, 0.16, s.frame, 0, H - 0.3, pz).cloth([-px + 0.15, H - 0.4, pz], [px * 2 - 0.3, 0, 0], [0, -drop, 0], [cloth, s.trim, cloth], 'hang', 0.8, [1 - 0.28 / drop, 1 - 0.14 / drop]));
  for (const q of [-1, 1]) k.stage(3, 3).lamp(q * px, y0 + 2.6, pz - 0.26, 1.5, s.frame);
  if (level > 1 && big) fire(c, 0, y0, zs + 0.5, 0.8);
  if (big) civ.clutter(c, -lane / 2 - 0.4, D / 2 - 0.9, y0, level);
}

function academy(c: Site): void {
  const { k, s, civ, era, level, w: W, d: D, h: H } = c, y0 = pad(c), big = W > 8;
  const ph = clamp(H * 0.07, 0.4, 0.9), run = Math.round(ph / MAN.step) * 0.3, porch = clamp(D * 0.2, 0.9, 2), pd = D - 0.5 - run, pz = -D / 2 + 0.3 + pd / 2, pw = W - 0.7;
  let y = y0;
  k.at(0, 0, pz, 0, () => { y = civ.podium(c, pw, pd, ph, y0, clamp(W * 0.36, 1.6, 4.4)); });
  const bw = pw - 0.6, bd = pd - porch - 0.5, bz = pz - pd / 2 + 0.25 + bd / 2;
  const b = place(c, 0, bz, bw, bd, y, H, { door: [0, Math.min(1.8, bw * 0.4), Math.min(2.8, H * 0.34)], room: 0.5 }), fz = bz + b.face;
  // 앞 주랑: 기둥과 들보, 그 위로 벽에서 내려오는 지붕
  const n = Math.max(2, Math.round(bw / 2.6) + 1), cz = pz + pd / 2 - 0.4, ch = clamp((b.wall - y) * 0.5, 2.6, 4.2), top = y + ch + 0.36, rz = fz - (b.slope ?? 0) * (top + 0.8 - y); // rz: 지붕이 닿는 높이의 벽(기운 벽은 뒤로 물러나 있다)
  k.stage(1);
  for (let i = 0; i < n; i++) civ.column(c, (i / (n - 1) - 0.5) * (bw - 0.6), cz, y, ch, big ? 0.26 : 0.18);
  k.box(bw, 0.36, 0.5, era === 0 ? s.frame : s.base, 0, y + ch, cz);
  k.stage(3, 1);
  slope(k, [-bw / 2 - 0.1, top, cz + 0.36], [bw / 2 + 0.1, top, cz + 0.36], [bw / 2 + 0.1, top + 0.8, rz], [-bw / 2 - 0.1, top + 0.8, rz], s.roof, { color: s.roof2, every: 1.2 });
  k.stage(3, 0).box(bw + 0.2, 0.08, cz + 0.36 - rz, s.roof2, 0, top - 0.06, (cz + 0.36 + rz) / 2);
  k.stage(3, 3);
  if (big) { for (const q of [-1, 1]) k.piece(() => k.drum(0.3, 0.36, 0.5, 8, s.base, q * (bw / 2 - 0.3), y, cz - 0.9, false).cone(0.42, 1.1, 6, '#5f8f3e', q * (bw / 2 - 0.3), y + 0.5, cz - 0.9)); bench(k, bw * 0.24, y, fz + 0.4, 1.6, 0, s.frame); } // 화분과 걸상
  k.piece(() => k.drum(0.4, 0.46, 0.9, 8, s.pave, -W / 2 + 1, y0, D / 2 - 0.8).beam([-W / 2 + 1, y0 + 0.9, D / 2 - 0.8], [-W / 2 + 1.25, y0 + 1.5, D / 2 - 1], 0.06, BRONZE)); // 해시계
  for (const q of [-1, 1]) k.piece(() => k.drum(0.06, 0.1, 1.5, 6, BRONZE, q * (Math.min(1.8, bw * 0.4) / 2 + 0.6), y, fz + 0.3, false).lamp(q * (Math.min(1.8, bw * 0.4) / 2 + 0.6), y + 1.5, fz + 0.3, 1.4, BRONZE)); // 문 옆의 등잔: 해가 지면 켜진다
  // 글 읽는 자리: 기둥 사이로 보이는 비스듬한 책상과 펼친 두루마리, 걸상. 2등급부터는 두루마리를 꽂은 선반이 벽에 선다.
  const dx = n > 2 ? -(bw - 0.6) / 2 + (bw - 0.6) / (n - 1) / 2 : -bw * 0.3, dz = fz + Math.min(0.75, (cz - fz) * 0.45);
  k.piece(() => {
    k.box(1.2, 0.7, 0.58, s.frame, dx, y, dz).box(0.4, MAN.seat, 0.4, PLANK, dx, y, dz + 0.72);
    ramp(k, 1.2, 0.24, 0.58, PLANK, dx, y + 0.7, dz - 0.29);
    k.quad([dx - 0.42, y + 0.752, dz + 0.2], [dx + 0.42, y + 0.752, dz + 0.2], [dx + 0.42, y + 0.918, dz - 0.2], [dx - 0.42, y + 0.918, dz - 0.2], CREAM);
    k.beam([dx - 0.46, y + 0.775, dz + 0.22], [dx + 0.46, y + 0.775, dz + 0.22], 0.07, shade(CREAM, -0.06)).beam([dx - 0.46, y + 0.95, dz - 0.22], [dx + 0.46, y + 0.95, dz - 0.22], 0.07, shade(CREAM, -0.06));
  });
  if (level > 1 && n > 2) k.piece(() => { // 두루마리 선반
    const sx = -dx, sz = fz + 0.2 - (b.slope ?? 0) * 1.6;
    const face = (x0: number, x1: number, y0s: number, y1: number, out: number, color: string) => k.quad([x0, y0s, sz + out], [x1, y0s, sz + out], [x1, y1, sz + out], [x0, y1, sz + out], color);
    k.box(1.3, 1.7, 0.34, s.frame, sx, y, sz);
    for (let r = 0; r < 3; r++) { const yy = y + 0.2 + r * 0.5; face(sx - 0.57, sx + 0.57, yy, yy + 0.36, 0.172, NIGHT); for (let i = 0; i < 4; i++) face(sx - 0.52 + i * 0.28, sx - 0.32 + i * 0.28, yy + 0.04, yy + 0.24, 0.184, (i + r) % 3 ? CREAM : shade(CREAM, -0.08)); }
  });
  if (level > 2) banner(c, 0, b.top - 0.1, bz, 1.5, 1.1); // 3등급: 용마루의 깃발
  if (big) civ.clutter(c, W / 2 - 1.1, D / 2 - 0.7, y0, 1);
}

function stage(c: Site): void {
  const { k, s, civ, era, cloth, w: W, d: D, h: H } = c, y0 = pad(c), big = W > 8;
  // 무대 뒷집: 가운데 큰 문과 양옆 작은 문
  const bw = W - 1, bd = clamp(D * 0.2, 1.5, 2.8), bz = -D / 2 + 0.4 + bd / 2, sh = clamp(H * 0.12, 0.6, 1.2), run = Math.round(sh / MAN.step) * 0.26, sd = clamp(D * 0.22, 1.5, 3), sw = Math.min(bw - 0.4, W - 0.7 - run * 2);
  const b = place(c, 0, bz, bw, bd, y0, H, { door: [0, Math.min(1.8, bw * 0.3), Math.min(2.8 + sh, H * 0.4)], windows: [0, 1, 3], from: 1, room: 0.4 }), fz = bz + b.face, sl = b.slope ?? 0; // sl: 벽이 안으로 기운 만큼 문과 무대, 차일을 벽까지 물린다
  if (big) for (const q of [-1, 1]) door(c, q * bw * 0.3, y0 + sh, fz - sl * (sh + 0.6), 1.2, 2.2, era === 0 ? s.frame : s.base, s.leaf, { bar: BRONZE });
  // 무대와 양 끝의 계단
  k.stage(0).slab(sw, sh, sd + sl * sh, 0.12, s.pave, 0, y0, fz + sd / 2 - (sl * sh) / 2).box(sw + 0.06, 0.16, sd + 0.06, s.trim, 0, y0 + sh - 0.3, fz + sd / 2);
  for (const q of [-1, 1]) k.at(q * (sw / 2), 0, fz + sd * 0.6, q * Math.PI / 2, () => steps(c, Math.min(1.3, sd * 0.6), sh, s.base, 0, y0, 0, 0.26));
  // 무대 위의 차일: 앞 기둥 둘과 진영 색 천
  const ah = clamp(H * 0.56, 2.6, 6.2) - sh, az = fz - sl * (sh + ah);
  k.stage(1);
  for (const q of [-1, 1]) civ.column(c, q * (sw / 2 - 0.4), fz + sd - 0.4, y0 + sh, ah - 0.6, 0.2);
  k.stage(3, 1).piece(() => k.cloth([-sw / 2, y0 + sh + ah, az], [sw, 0, 0], [0, -0.6, fz + sd - 0.2 - az], cloth, 'tent', 0.7).cloth([-sw / 2, y0 + sh + ah - 0.6, fz + sd - 0.2], [sw, 0, 0], [0, -0.3, 0], s.trim, 'hang', 2));
  // 계단 자리: 무대를 보고 앞으로 갈수록 높아진다. 가운데 길로 걸어 들어간다.
  const zs = fz + sd + clamp(D * 0.16, 1, 2.4), depth = D / 2 - 0.3 - zs, rows = clamp(Math.floor(depth / 0.9), 1, 4), rd = depth / rows, aisle = clamp(W * 0.16, 1.2, 2.4), len = W / 2 - 0.4 - aisle / 2;
  for (let i = 0; i < rows; i++) for (const q of [-1, 1]) k.stage(0).box(len, (i + 1) * MAN.seat, rd, i % 2 ? s.base : shade(s.base, 0.04), q * (aisle / 2 + len / 2), y0, zs + rd * (i + 0.5));
  k.stage(3, 3);
  for (const q of [-1, 1]) { fire(c, q * (sw / 2 - 0.5), y0 + sh, fz + sd - 1, 0.8); if (big) drape(c, q * (aisle / 2 + len / 2), y0 + rows * MAN.seat - 1.2, D / 2 - 0.3 + 0.02, 1.2, 1); }
  if (big) for (const q of [-1, 1]) banner(c, q * (bw / 2 - 0.5), b.top - 0.1, bz, 1.4, 1.1); // 용마루 양 끝의 깃발
  if (big) civ.clutter(c, -W / 2 + 1, zs - 0.9, y0, 1);
}

export const LANDMARKS: Partial<Record<BuildingType, (c: Site) => void>> = { cookfire, farm, trap, mine, stable, siegeyard, slingtower, market, academy, stage };
