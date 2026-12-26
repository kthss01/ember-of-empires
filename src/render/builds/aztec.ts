import { GLOW, type Kit } from '../kit';
import { alfarda, BLOOM, CLAY, crests, deck, discs, fan, flower, grass, guard, LAVA, MAIZE, parts, POLE, ring, stepped } from './aztecParts';
import { around, banner, bays, clamp, CREAM, DARK, drape, dummy, faces, fire, guardH, joints, LOG, logs, lookout, MAN, mesh, NIGHT, onFace, onLean, pad, place, PLANK, ramp, ROCK, ROPE, shade, SOIL, spears, standard, TAU, WATER } from './common';
import { sizeOf } from './sizes';
import type { Civ, Site } from './types';

// 아즈텍만의 모습으로 그리는 건물. 벽, 지붕, 기둥 같은 부품은 aztecParts.ts에 있다.
// 모습의 기준은 문명 설계 글(docs/08-civilizations.md) "6. 아즈텍"의 건물 표이다.
// 화톳마루: 첫불은 흙을 돋운 터 위의 큰 풀집, 돌터는 마당을 두른 회칠 집 셋, 큰길은 계단 세 갈래가 오르는 두 층 단 위의 궁.
// 밑변은 그대로이고 시대마다 높이만 자란다. 치수는 모두 w, d, h에서 얻는다.
// 화톳불은 꺼지지 않는다: 문과 창으로 새는 빛은 낮에도 숨 쉬듯 일렁이고(GLOW.ember), 꼭대기에서는 가는 연기가 오른다.

const EMBER = '#ffb45e';

/** 문 안에서 비치는 화톳불 빛: 문(너비 dw)의 아래쪽에 일렁이는 빛 한 장. z는 문의 어두운 속보다 조금 앞이다. */
function hearth(c: Site, x: number, y: number, z: number, dw: number, hh: number): void {
  const { k } = c, a = dw * 0.36;
  k.stage(2, 1);
  k.glowAs(GLOW.ember, () => k.quad([x - a, y + 0.05, z], [x + a, y + 0.05, z], [x + a, y + hh, z], [x - a, y + hh, z], EMBER, true));
}

/**
 * 첫불: 흙을 돋운 터 위의 큰 풀집. 낮은 갈대 벽 위로 가파른 풀 지붕이 다섯 겹으로 높이 오르고, 마루에는 묶어 세운 풀단이 줄지어 선다.
 * 지붕 허리의 연기 구멍과 너른 문으로 화톳불 빛이 새고, 터의 앞 귀퉁이에 깃대 둘이 선다.
 */
function hall0(c: Site): void {
  const { k, s, civ, w: W, d: D, h: H } = c, y0 = pad(c, s.pave, 0.12);
  const front = clamp(D * 0.2, 1, 3), ph = clamp(H * 0.07, 0.5, 1.1), pw = W - 1, pd = D - 0.6 - front, pz = -D / 2 + 0.3 + pd / 2, sw = clamp(W * 0.3, 2, 5);
  let y = y0;
  k.at(0, 0, pz, 0, () => { y = civ.podium(c, pw, pd, ph, y0, sw); });
  // 몸: 낮은 갈대 벽과 처마 밑의 통나무 기둥 줄
  const bw = pw - 2.6, bd = pd - 2.6, bz = pz - 0.3, wh = clamp(H * 0.2, 2.4, 3), yw = y + wh, dw = clamp(bw * 0.2, MAN.doorW, 2.6), face = bz + bd / 2;
  place(c, 0, bz, bw, bd, y, yw, { door: [0, dw, MAN.door], roof: 'none', room: 1 });
  hearth(c, 0, y, face + 0.07, dw, 1.5);
  const vz = face + 0.6, vh = wh - 0.34;
  k.stage(1);
  for (const u of bays(bw - 0.6, 2.4, 4)) if (Math.abs(u) > dw / 2 + 0.4) civ.column(c, u, vz, y, vh, 0.15);
  k.box(bw - 0.2, 0.14, 0.16, s.leaf, 0, y + vh, vz);
  // 지붕: 다섯 겹의 가파른 풀 지붕과 마루의 풀단, 허리의 연기 구멍
  const e = 0.75, RW = bw + e * 2, RD = bd + e * 2, yr = yw - 0.12, up = H - 0.5 - yr, ridge = Math.max(1, RW - RD) + RD * 0.3, R = up - 0.44;
  k.at(0, 0, bz, 0, () => {
    grass(c, RW, RD, yr, up, ridge, 0, 5);
    k.stage(3, 2).box(ridge + 0.5, 0.5, 0.14, s.trim, 0, H - 0.95, 0); // 마루 위에 세운 색칠한 널: 동그라미를 한 줄로 그렸다
    for (const v of [0, Math.PI]) k.at(0, 0, 0, v, () => discs(k, ridge + 0.3, H - 0.7, 0.13, 0.62, CREAM, 0.075));
    k.stage(3, 3).piece(() => bays(ridge - 0.5, 1.3, 3).forEach((u, i) => k.frustum(0.3, 0.16, 0.45, 0.08, 0.05, i % 2 ? s.roof : shade(s.roof, 0.05), u, H - 0.45, 0)));
    const t = 0.42, vy = yr + R * t, vzz = (RD / 2) * (1 - t);
    for (const v of [-1, 1]) for (const q of [-1, 1]) k.at(q * ridge * 0.3, vy, v * (vzz + 0.12), v > 0 ? 0 : Math.PI, () => {
      k.stage(3, 2).piece(() => k.box(1.1, 0.62, 0.9, NIGHT, 0, 0, -0.1).frustum(1.5, 1.3, 0.5, 1.5, 0, s.roof2, 0, 0.6, -0.05));
      k.glowAs(GLOW.ember, () => k.quad([-0.4, 0.1, 0.36], [0.4, 0.1, 0.36], [0.4, 0.5, 0.36], [-0.4, 0.5, 0.36], EMBER, true));
    });
  });
  k.spot('thin', 0, H - 0.1, bz, 2); // 마루로 빠지는 화톳불 연기
  // 터와 마당: 문명 깃발 둘, 계단 양옆의 불 그릇, 땔감과 말린 옥수수
  const zy = D / 2 - 0.75;
  for (const q of [-1, 1]) {
    standard(c, q * (pw / 2 - 0.75), y, pz + pd / 2 - 0.7, clamp(H * 0.5, 3.4, 8), Math.min(1.3, front * 0.5));
    fire(c, q * (sw / 2 + 0.9), y0, zy, clamp(front / 2.8, 0.5, 1.1));
  }
  if (W > 9) { k.stage(3, 3); logs(k, -W * 0.33, y0, zy, 2, 5); civ.clutter(c, W * 0.3, zy, y0, 4); }
}

/**
 * 돌터: 회칠한 단 위에서 마당 하나를 둘러싼 집 셋. 앞의 낮은 곁채 둘 사이로 계단이 올라 마당에 닿고, 뒤의 큰 채는 물러나며 두 번 더 오른다.
 * 꼭대기의 화톳불 방에는 옛 풀집의 가파른 풀 지붕을 그대로 얹었다.
 */
function hall1(c: Site): void {
  const { k, s, civ, w: W, d: D, h: H } = c, y0 = pad(c);
  const ph = clamp(H * 0.06, 0.6, 1.2), run = Math.round(ph / MAN.step) * 0.3, pw = W - 0.6, pd = D - 0.9 - run, pz = -D / 2 + 0.3 + pd / 2, sw = clamp(W * 0.3, 2, 5);
  let y = y0;
  k.at(0, 0, pz, 0, () => { y = civ.podium(c, pw, pd, ph, y0, sw); });
  // 뒤의 큰 채: 한 층 위로 두 번 물러나며 오른다
  const w1 = pw - 1.6, d1 = clamp(pd * 0.46, 3.4, 5.6), z1 = pz - pd / 2 + 0.6 + d1 / 2, h1 = clamp(H * 0.26, 3.6, 5), f1 = z1 + d1 / 2;
  const w2 = clamp(w1 * 0.56, 4, w1 - 3), d2 = Math.max(2.8, d1 - 1.6), z2 = z1 - d1 / 2 + 0.5 + d2 / 2, h2 = clamp(H * 0.22, 3.2, 4.4);
  const w3 = clamp(w2 * 0.56, 3, 4.6), d3 = clamp(d2 * 0.75, 2.4, 3.4), z3 = z2 - d2 / 2 + 0.35 + d3 / 2, h3 = clamp(H * 0.15, 2.5, 3), dw3 = Math.min(2.3, w3 * 0.55);
  let fy = 0, fy2 = 0;
  place(c, 0, z1, w1, d1, y, y + h1, { door: [0, 2, 2.6], roof: 'none', floors: 1, room: 0.5 });
  k.at(0, 0, z1, 0, () => { fy = deck(c, w1, d1, y + h1, 0.3); guard(c, w1 + 0.1, d1 + 0.1, fy, 0.5, 0.2, 0); });
  place(c, 0, z2, w2, d2, fy, fy + h2, { door: [0, 1.6, 2.4], roof: 'none', floors: 1, room: 3 });
  k.at(0, 0, z2, 0, () => { fy2 = deck(c, w2, d2, fy + h2, 0.3, 1); guard(c, w2 + 0.1, d2 + 0.1, fy2, 0.4, 0.2, 0, 3); });
  // 꼭대기의 화톳불 방과 가파른 풀 지붕
  const y3 = fy2 + h3;
  k.glowAs(GLOW.ember, () => place(c, 0, z3, w3, d3, fy2, y3, { door: [0, dw3, 2.1], roof: 'none', floors: 1, room: 3 }));
  hearth(c, 0, fy2, z3 + d3 / 2 + 0.1, dw3, 1.3);
  k.at(0, 0, z3, 0, () => grass(c, w3 + 1, d3 + 1, y3 - 0.12, H - y3 + 0.12, Math.max(0.8, w3 - d3) + 0.7, 0, 4));
  k.spot('thin', 0, H, z3, 2);
  // 뒤와 옆의 흙벽돌 버팀벽
  k.stage(2);
  for (const u of bays(w1 - 3, 3.4, 2)) k.at(u, 0, z1 - d1 / 2, Math.PI, () => ramp(k, 0.8, h1 * 0.45, 0.5, shade(s.wall, -0.05), 0, y, 0));
  for (const q of [-1, 1]) k.at(q * (w1 / 2), 0, z1 - d1 * 0.12, (q * Math.PI) / 2, () => ramp(k, 0.8, h1 * 0.45, 0.5, shade(s.wall, -0.05), 0, y, 0));
  // 앞의 곁채 둘: 마당 쪽으로 문을 낸 낮은 집
  const ww = clamp(pw * 0.24, 2.8, 4), wd = pz + pd / 2 - 0.5 - f1 + 0.1, zw = f1 - 0.1 + wd / 2, xw = w1 / 2 - 0.25 - ww / 2, hw = clamp(H * 0.19, 3.2, 3.8), cw = (xw - ww / 2) * 2;
  for (const q of [-1, 1]) k.at(q * xw, 0, zw, (-q * Math.PI) / 2, () => civ.block(c, wd, ww, y, y + hw, { door: [0, MAN.doorW, MAN.door], windows: [0, 2], floors: 1, room: 0.4 }));
  // 큰 채 앞의 기둥 줄과 그늘 지붕
  const gz = f1 + 1.5, gh = clamp(h1 * 0.6, 2.6, 2.9), a = cw / 2 - 0.3, b = Math.min(1.45, a * 0.5);
  k.stage(1);
  for (const u of [-a, -b, b, a]) civ.column(c, u, gz, y, gh, 0.17);
  k.box(cw + 0.16, 0.2, 0.24, s.frame, 0, y + gh, gz);
  k.stage(3, 0).piece(() => { for (const u of bays(cw - 0.6, 1.2, 3)) k.box(0.14, 0.14, gz - f1 + 0.3, s.frame, u, y + gh + 0.2, (f1 + gz + 0.3) / 2); });
  k.stage(3, 1).box(cw - 0.02, 0.1, gz - f1 + 0.36, s.roof, 0, y + gh + 0.34, (f1 + gz + 0.36) / 2);
  // 마당과 앞: 바닥돌, 불 그릇, 문명 깃발 둘, 화분과 선인장 울타리
  k.stage(0).box(cw - 0.1, 0.05, wd - 0.2, s.pave, 0, y - 0.02, zw + 0.1);
  for (const q of [-1, 1]) {
    fire(c, q * xw, y, pz + pd / 2 - 0.26, 0.8);
    standard(c, q * (sw / 2 + 1.1), y0, D / 2 - 0.45, clamp(H * 0.42, 3, 8), W > 9 ? 1.2 : 0.9);
    k.stage(3, 3); flower(c, q * (w1 / 2 - 0.6), fy, f1 - 0.45); flower(c, q * (cw / 2 - 0.45), y, f1 + 0.4, 1.2);
  }
  if (W > 9) { civ.clutter(c, W / 2 - 2.9, D / 2 - 0.55, y0, 4); civ.fence?.(c, -W / 2 + 0.5, D / 2 - 0.5, -(sw / 2 + 2), D / 2 - 0.5, y0, 1.4); }
}

/**
 * 큰길: 비탈진 단 두 층 위의 궁. 넓적한 난간으로 가른 계단 세 갈래가 앞에서 오르고, 붉은 돌기둥의 현관 뒤로 흰 궁이 물러나며 두 번 오른다.
 * 꼭대기의 화톳불 방 위에는 둥근 돌 원반을 줄지어 박은 높은 머리 지붕이 솟는다.
 */
function hall2(c: Site): void {
  const { k, s, civ, w: W, d: D, h: H } = c, y0 = pad(c);
  const ph = clamp(H * 0.1, 1.2, 2.4), n = Math.round(ph / MAN.step), run = n * 0.26, set = 0.45, court = clamp(D * 0.04, 0.3, 0.6);
  const pw = W - 0.6, pd = D - 0.5 - run - court + set, pz = -D / 2 + 0.25 + pd / 2, hA = ph * 0.5, y = y0 + ph, tw = pw - set * 2, td = pd - set * 2, zt = pz + pd / 2 - set;
  const tier = (w: number, d: number, yy: number, hh: number): void => { const i = Math.min(0.14, hh * 0.12), cap = Math.min(0.2, hh * 0.2); k.stage(0).frustum(w, d, hh - cap, w - i * 2, d - i * 2, s.base, 0, yy).box(w, cap, d, s.pave, 0, yy + hh - cap); };
  k.at(0, 0, pz, 0, () => { tier(pw, pd, y0, hA); tier(tw, td, y0 + hA, ph - hA); });
  // 계단 세 갈래와 넓적한 난간. 가운데 계단의 난간 발치에는 뱀 머리 돌을 놓는다.
  const cwid = clamp(W * 0.27, 2.4, 4.4), swid = clamp(W * 0.135, 1.4, 2.2), aw = 0.5, ax = [cwid / 2 + aw / 2, cwid / 2 + aw + swid + aw / 2];
  k.stage(0).flight(cwid, ph, run, n, s.pave, 0, y0, zt);
  for (const q of [-1, 1]) {
    k.stage(0).flight(swid, ph, run, n, s.pave, q * (cwid / 2 + aw + swid / 2), y0, zt);
    for (const X of ax) alfarda(c, q * X, y0, zt, ph, run, aw);
    k.at(q * ax[0], y0, zt + run - 0.3, 0, () => k.stage(3, 3).piece(() => {
      k.box(0.62, 0.42, 0.56, s.base, 0, 0, 0.2).box(0.5, 0.24, 0.4, shade(s.base, -0.04), 0, 0.04, 0.62).box(0.66, 0.12, 0.3, s.pave, 0, 0.42, 0.14);
      for (const v of [-1, 1]) k.box(0.08, 0.1, 0.12, NIGHT, v * 0.28, 0.24, 0.36);
    }));
  }
  // 궁: 단 위에서 두 번 물러나며 오른다. 층마다 지붕 아래에 원반 띠를 두르고 가슴막이에 돌장식을 세운다.
  const A = H - y, w1 = tw - 1.6, d1 = td - 2.9, z1 = pz - 0.75, h1 = A * 0.25, f1 = z1 + d1 / 2;
  const w2 = clamp(w1 * 0.66, 4.4, w1 - 3), d2 = Math.max(3, d1 - 1.7), z2 = z1 - d1 / 2 + 0.6 + d2 / 2, h2 = A * 0.22;
  const w3 = clamp(w2 * 0.56, 3.2, 5), d3 = clamp(d2 * 0.52, 2.4, 3.2), bp = clamp(A * 0.045, 0.6, 1), z3 = z2 - d2 / 2 + 0.75 + d3 / 2, h3 = A * 0.165;
  let fy = 0, fy2 = 0;
  place(c, 0, z1, w1, d1, y, y + h1, { door: [0, 2.2, 2.8], roof: 'none', floors: 1, room: 0.6 });
  k.at(0, 0, z1, 0, () => { fy = deck(c, w1, d1, y + h1, 0); guard(c, w1 + 0.1, d1 + 0.1, fy, 0.5, 0.2, 0.5); });
  place(c, 0, z2, w2, d2, fy, fy + h2, { door: [0, 1.8, 2.6], roof: 'none', floors: 1, room: 3 });
  k.at(0, 0, z2, 0, () => { fy2 = deck(c, w2, d2, fy + h2, 0, 1); guard(c, w2 + 0.1, d2 + 0.1, fy2, 0.45, 0.2, 0.5, 3); });
  // 뒷벽의 벽기둥: 창 사이마다 선다
  const L = w1 - 0.9, nb = Math.max(1, Math.round(L / 2.3));
  k.stage(2, 1).piece(() => { for (let i = 1; i < nb; i++) k.box(0.46, h1 - 1.42, 0.1, shade(s.wall, -0.045), (i / nb - 0.5) * L, y + 0.67, z1 - d1 / 2 - 0.01); });
  // 현관: 붉은 돌기둥 줄과 원반 띠를 두른 지붕
  const gz = f1 + 1.55, gh = clamp(h1 * 0.66, 3, 3.7), gw = w1 - 0.8, cols = Math.max(2, Math.round(gw / 4.6)) * 2;
  k.stage(1);
  for (let i = 0; i < cols; i++) civ.column(c, (i / (cols - 1) - 0.5) * (gw - 0.6), gz, y, gh, 0.24);
  k.stage(3, 0).box(gw, 0.34, 0.5, s.base, 0, y + gh, gz);
  k.stage(3, 1).box(gw + 0.16, 0.14, gz - f1 + 0.4, s.roof, 0, y + gh + 0.34, (f1 + gz + 0.4) / 2);
  k.stage(3, 2).quad([-gw / 2 + 0.06, y + gh + 0.05, gz + 0.262], [gw / 2 - 0.06, y + gh + 0.05, gz + 0.262], [gw / 2 - 0.06, y + gh + 0.29, gz + 0.262], [-gw / 2 + 0.06, y + gh + 0.29, gz + 0.262], s.frame);
  k.at(0, 0, gz + 0.25, 0, () => discs(k, gw - 0.5, y + gh + 0.17, 0.08, 0.55, s.wall, 0.026));
  // 화톳불 방: 작은 단 위에 올라서고, 그 위로 높은 머리 지붕이 솟는다
  const yb = fy2 + bp, n3 = Math.max(2, Math.round(bp / 0.25)), dw3 = Math.min(2.4, w3 * 0.52), y3 = yb + h3;
  k.at(0, 0, z3, 0, () => k.stage(2).frustum(w3 + 0.6, d3 + 0.6, bp - 0.12, w3 + 0.44, d3 + 0.44, s.base, 0, fy2).box(w3 + 0.6, 0.12, d3 + 0.6, s.pave, 0, yb - 0.12));
  k.stage(2).flight(Math.min(1.9, w3 * 0.42), bp, n3 * 0.24, n3, s.pave, 0, fy2, z3 + d3 / 2 + 0.3);
  k.glowAs(GLOW.ember, () => place(c, 0, z3, w3, d3, yb, y3, { door: [0, dw3, 2.4], roof: 'none', floors: 1, windows: [1, 3], room: 3 }));
  hearth(c, 0, yb, z3 + d3 / 2 + 0.1, dw3, 1.4);
  const crest = 0.55, hy = H - crest - 0.14, hh = hy - y3 - 0.2, bw3 = w3 + 0.36, bd3 = d3 + 0.36, tw3 = w3 * 0.8, td3 = d3 * 0.74;
  k.at(0, 0, z3, 0, () => {
    k.stage(3, 0).box(w3 + 0.56, 0.2, d3 + 0.56, s.pave, 0, y3);
    k.stage(3, 1).frustum(bw3, bd3, hh, tw3, td3, s.roof2, 0, y3 + 0.2);
    k.stage(3, 2);
    for (const f of faces(bw3, bd3)) for (const t of [0.17, 0.42, 0.67]) { // 줄지어 박은 둥근 돌 원반
      const perp = f.side % 2 ? bw3 - tw3 : bd3 - td3, along = f.side % 2 ? [bd3, td3] : [bw3, tw3];
      onFace(k, f, 0, 0, -(perp / 2) * t, () => discs(k, along[0] + (along[1] - along[0]) * t - 0.6, y3 + 0.2 + hh * t, 0.17, 0.85, s.wall, 0.04));
    }
    k.box(tw3 + 0.26, 0.14, td3 + 0.26, s.pave, 0, hy);
    k.stage(3, 3);
    crests(c, tw3 + 0.26, td3 + 0.26, hy + 0.14, crest, 0.2, undefined, 0.8);
  });
  k.spot('thin', 0, H, z3, 2);
  // 불 그릇과 문명 깃발 둘, 현관의 살림
  for (const q of [-1, 1]) {
    fire(c, q * (w3 / 2 + 1), fy2, z3 + d3 / 2 + 0.1, 0.9);
    fire(c, q * (tw / 2 - 0.6), y, zt - 0.55, 1);
    standard(c, q * (W / 2 - 0.8), y0, D / 2 - 0.55, clamp(H * 0.3, 3, 7.2), W > 9 ? 1.2 : 0.9);
  }
  if (W > 9) civ.clutter(c, 3.3, f1 + 0.55, y, 4);
}

// ---------- 성벽과 망대 ----------

/**
 * 첫불의 성벽 한 칸(바깥은 +z): 낮은 흙 둔덕에 통나무 기둥을 박고, 그 사이를 갈대로 엮어 진흙을 바른다. 진흙 위로 갈대 끝이 들쭉날쭉 솟고 밧줄 두 줄로 묶었다.
 * 안쪽에는 버팀목과 디딤널이 있다. 옆 칸과 틈 없이 이어지도록 둔덕과 갈대는 칸의 끝에서 끝까지 간다.
 */
function wall0(c: Site): void {
  const { k, s, w: L, d: T, h: H } = c, bank = clamp(H * 0.24, 0.5, 0.9), z = T * 0.14, ym = bank + (H - bank) * 0.56, n = Math.max(4, Math.round(L / 0.75));
  k.stage(0).frustum(L, T, bank, L, T * 0.56, shade(s.base, -0.04), 0, 0, 0);
  k.stage(1);
  for (const u of bays(L, 1.5, 2)) k.piece(() => k.frustum(0.3, 0.3, H - 0.3, 0.22, 0.22, s.leaf, u, 0.1, z + 0.02).beam([u, 0.1, -T * 0.42], [u, H * 0.6, z - 0.14], 0.16, s.frame));
  k.stage(2).box(L, ym - bank, 0.16, s.wall, 0, bank, z); // 진흙을 바른 아래쪽
  k.piece(() => { // 진흙 위로 솟은 갈대 끝. 키마다 색과 굵기가 달라, 칸을 겹쳐 놓아도 다른 색이 한 면에서 포개지지 않는다.
    for (let i = 0; i < n; i++) { const g = (i * 5) % 3; k.box(L / n - 0.03, (H - ym + 0.12) * (0.8 + g * 0.1), 0.07 + g * 0.02, [s.roof, s.roof2, shade(s.roof, 0.05)][g], ((i + 0.5) / n - 0.5) * L, ym - 0.12, z + 0.01); }
  });
  k.stage(3, 2).piece(() => k.box(L, 0.06, 0.05, ROPE, 0, ym + (H - ym) * 0.22, z + 0.075).box(L, 0.06, 0.05, ROPE, 0, ym + (H - ym) * 0.58, z + 0.075));
  k.box(L, 0.1, T * 0.4, PLANK, 0, H * 0.42, -T * 0.14); // 안쪽의 디딤널
}

/**
 * 성벽 한 칸(바깥은 +z). 첫불은 갈대와 진흙 울이다. 돌터부터는 비탈진 돌 굽 위에 회칠한 벽을 세우고, 위에 걷는 바닥과 계단 모양 총안을 올린다.
 * 돌터는 굽의 돌 이음새가 보이고 꼭대기 아래에 붉은 줄을 긋는다. 큰길은 굽 아래에 붉은 띠를, 꼭대기 아래에 둥근 돌 원반을 박은 붉은 띠를 두른다.
 * 옆 칸과 틈 없이 이어지도록 몸과 띠는 칸의 끝에서 끝까지 간다.
 */
function wall(c: Site): void {
  const { k, s, civ, era, level, w: L, d: T, h: H } = c;
  if (era === 0) { wall0(c); return; }
  const white = era === 1, walk = H - guardH(c) - 0.12, y0 = 0.3, hb = walk - y0, foot = clamp(hb * 0.38, 0.9, 1.7), hu = hb - foot, ym = y0 + foot;
  const tb = T - 0.3, a = clamp(foot * 0.12, 0.1, 0.16), tm = tb - a * 2, tu = tm - 0.08, tt = tu - 0.06, sf = a / foot, su = 0.03 / hu;
  k.stage(0).box(L, y0, T, shade(s.base, -0.08), 0, 0, 0);
  k.stage(1).frustum(L, tb, foot, L, tm, s.base, 0, y0, 0); // 비탈진 돌 굽
  k.stage(2).frustum(L, tu, hu, L, tt, s.wall, 0, ym, 0); // 회칠한 몸
  if (white) joints(c, L, tb, y0, foot, 2, 1.1, shade(s.base, -0.1), a, [0, 2]);
  k.stage(2, 1).piece(() => {
    for (const f of faces(L, tb)) if (!(f.side % 2) && !white) onFace(k, f, 0, y0, 0, () => onLean(k, sf, -L / 2, L / 2, 0, 0.6, 0.014, s.frame));
    for (const f of faces(L, tu)) if (!(f.side % 2)) {
      if (white) onFace(k, f, 0, ym, 0, () => onLean(k, su, -L / 2, L / 2, hu - 0.5, hu - 0.34, 0.014, s.trim));
      else { onFace(k, f, 0, ym, 0, () => onLean(k, su, -L / 2, L / 2, hu - 0.68, hu - 0.2, 0.014, s.frame)); onFace(k, f, 0, ym, -su * (hu - 0.44), () => discs(k, L, hu - 0.44, 0.13, 0.75, s.wall, 0.03)); }
    }
  });
  k.stage(3, 1).box(L, 0.12, tt + 0.24, s.pave, 0, walk);
  if (level > 1) { k.stage(3, 0); for (const u of bays(L, 1.5, 2)) k.box(0.2, 0.2, tt + 0.24, white ? s.frame : s.base, u, walk - 0.2, 0); } // 2등급부터: 걷는 바닥을 받치는 들보
  civ.parapet(c, L, tt + 0.2, walk + 0.12);
  k.stage(3, 2).box(L, 0.45, 0.24, s.wall, 0, walk + 0.12, -(tt / 2 - 0.02)); // 안쪽의 낮은 턱
  if (level > 2) fire(c, L * 0.3, walk + 0.12, -tt * 0.1, 0.8); // 3등급: 벽 위의 불 그릇
}

/** 단 쌓은 몸의 머리: 밖으로 벌어지는 받침과 마루 널. 마루의 높이를 돌려준다. */
function crown(c: Site, w: number, dw: number, y: number): number {
  const { k, s } = c;
  k.stage(3, 0).piece(() => k.frustum(w - 0.1, w - 0.1, 0.42, dw - 0.06, dw - 0.06, s.base, 0, y - 0.42).box(dw, 0.18, dw, s.pave, 0, y));
  return y + 0.18;
}

/**
 * 화살탑(돌터부터): 비탈진 네모 단 셋을 쌓고 앞에 가파른 계단을 한 줄로 올린다. 쏘는 자리는 높이 10m의 마루이고, 그 위에 지붕만 있는 망대가 선다.
 * 첫 단의 턱은 성벽 위의 길 높이에 맞추어 거기서 옆문으로 드나든다. 등급이 오르면 마루 위로 좁은 단이 한 번 더 솟고 망대가 그 위로 올라간다.
 */
function tower(c: Site): void | false {
  const { k, s, civ, era, level, w: W, h: H } = c;
  if (era === 0) return false;
  const y0 = pad(c), R = W / 2, sw = (R - 0.1) * 1.4, deck = Math.min(10, H - 3.6), body = deck - 0.42 - y0;
  const walk = sizeOf('wall', era, level).h - guardH(c), first = clamp((walk - y0) / body, 0.3, 0.46);
  const ledge = y0 + body * first, doors = Math.abs(ledge - walk) < 0.5;
  const sh = stepped(c, sw, y0, deck - 0.42, { cut: [first, (1 - first) * 0.55, (1 - first) * 0.45], stair: clamp(R - 0.2 - sw / 2, 0.3, 0.7), solid: (tier, side) => doors && tier === 1 && side % 2 === 1 });
  const t1 = sh.tiers[1], dh = Math.min(2, t1.hb - 0.2);
  if (doors) k.stage(2, 1).piece(() => { // 성벽 위의 길에서 드나드는 옆문
    for (const q of [-1, 1]) k.at(0, 0, 0, (q * Math.PI) / 2, () => k.quad([-0.45, t1.y, t1.w / 2 + 0.015], [0.45, t1.y, t1.w / 2 + 0.015], [0.45, t1.y + dh, t1.w / 2 - t1.sl * dh + 0.015], [-0.45, t1.y + dh, t1.w / 2 - t1.sl * dh + 0.015], NIGHT));
  });
  const dw = Math.min(sh.w + 0.9, (R + c.eave) * 1.4), y = crown(c, sh.w, dw, deck), rw = dw - 0.76;
  around(c, dw, dw, 0.34, len => civ.parapet(c, len, 0.34, y));
  if (H - y > 5) { // 좁은 단이 한 번 더 솟고 그 위에 망대
    const uh = H - 3.1 - y, up = stepped(c, Math.max(1.6, sh.w - 0.45), y, H - 3.1, { late: true, cut: uh > 5.5 ? [0.56, 0.44] : [1] }), uw = Math.min(rw, up.w + 0.6);
    k.stage(3, 1).box(uw + 0.3, 0.16, uw + 0.3, s.base, 0, up.y);
    lookout(c, uw, up.y + 0.16, H, s.frame, true);
  } else if (H - y > 1.6) lookout(c, rw, y, H, s.frame);
  if (level > 1) for (const v of [-1, 1]) k.stage(3, 3).at(0, y - 0.2, v * (dw / 2 + 0.04), v > 0 ? 0 : Math.PI, () => k.cloth([-dw * 0.25, 0, 0], [dw * 0.5, 0, 0], [0, -0.85, 0], c.cloth, 'wall')); // 2등급부터: 진영 색 천
}

/**
 * 첫불의 봉화대: 흙을 돋운 두 단 위에 통나무 틀을 세우고(civ.shaft) 장대와 갈대 다발로 마루를 깐다. 갈대 울을 두른 마루 한가운데의 진흙 화덕에서
 * 화톳돌 셋이 구운 흙 그릇을 받치고, 그 불이 늘 탄다. 쇠는 쓰지 않는다. 앞 울에는 진영 색 천을 걸고 둔덕 발치에 땔감과 물독을 둔다.
 */
function outpost0(c: Site): void {
  const { k, s, civ, cloth, w: W, h: H } = c, y0 = pad(c), R = W / 2, sw = (R - 0.45) * 1.4, cres = Math.max(clamp(H * 0.16, 1, 2.6), guardH(c) + 0.4);
  const sh = civ.shaft(c, sw, y0, H - cres - 0.2), dw = Math.min(sh.w + 1.1, (R + c.eave - 0.1) * 1.38), y = sh.y + 0.2;
  k.stage(3, 0).piece(() => { // 마루를 받치는 장대와 까치발
    for (const v of [-1, 1]) k.box(dw + 0.36, 0.12, 0.14, s.leaf, 0, sh.y - 0.12, v * sh.w * 0.3);
    for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * sh.w * 0.46, sh.y - 1.2, v * sh.w * 0.46], [q * (dw / 2 - 0.15), sh.y - 0.04, v * (dw / 2 - 0.15)], 0.14, s.leaf);
  });
  k.stage(3, 1).box(dw, 0.2, dw, s.roof2, 0, sh.y); // 갈대 다발을 깐 마루
  around(c, dw, dw, 0.3, len => civ.parapet(c, len, 0.3, y));
  k.stage(3, 3).piece(() => { // 진흙 화덕과 화톳돌 셋, 구운 흙 그릇
    k.drum(0.42 * cres, 0.48 * cres, 0.14, 8, shade(s.base, -0.03), 0, y, 0);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU + 0.5; k.frustum(0.3 * cres, 0.26 * cres, 0.44 * cres, 0.2 * cres, 0.18 * cres, i % 2 ? ROCK : shade(ROCK, -0.06), Math.sin(a) * 0.25 * cres, y + 0.14, Math.cos(a) * 0.25 * cres); }
    k.drum(0.56 * cres, 0.24 * cres, cres * 0.36, 8, CLAY, 0, y + cres * 0.54, 0, false).drum(0.6 * cres, 0.56 * cres, cres * 0.1, 8, shade(CLAY, -0.1), 0, y + cres * 0.9, 0).drum(0.5 * cres, 0.5 * cres, 0.012, 8, '#3a2620', 0, y + cres, 0);
  });
  k.flame(0, y + cres * 0.86, 0, 1.25 * cres);
  k.stage(3, 3).at(0, y + 0.98, dw / 2 + 0.05, 0, () => k.cloth([-0.45, 0, 0], [0.9, 0, 0], [0, -0.95, 0], [cloth, s.trim, cloth], 'wall', 1, [0.75, 0.9]));
  logs(k, -0.7, y0, R - 0.8, 1.1, 4);
  k.pot(0.9, y0, R - 0.8, 2, CLAY, s.trim);
}

/**
 * 봉화대(돌터부터): 비탈진 네모 단 셋 위의 마루에서 큰 불 그릇이 늘 탄다. 앞에 가파른 계단이 한 줄로 오른다.
 * 불 그릇은 두 단 돌 받침 위에 얹은 구운 흙 그릇이다. 첫불은 outpost0이 그린다.
 */
function outpost(c: Site): void | false {
  const { k, s, civ, era, level, w: W, h: H } = c;
  if (era === 0) return outpost0(c);
  const y0 = pad(c), R = W / 2, sw = (R - 0.3) * 1.4, cres = Math.max(clamp(H * 0.16, 1, 2.6), guardH(c) + 0.4), top = H - cres - 0.18, red = era === 1 ? s.trim : s.roof2;
  const sh = stepped(c, sw, y0, top - 0.42, { stair: clamp(R - 0.2 - sw / 2, 0.3, 0.8) }), dw = Math.min(sh.w + 1.1, (R + c.eave - 0.1) * 1.38), y = crown(c, sh.w, dw, top);
  around(c, dw, dw, 0.3, len => civ.parapet(c, len, 0.3, y));
  k.stage(3, 3).piece(() => k.frustum(0.6 * cres, 0.6 * cres, cres * 0.3, 0.52 * cres, 0.52 * cres, s.base, 0, y).frustum(0.4 * cres, 0.4 * cres, cres * 0.32, 0.3 * cres, 0.3 * cres, era === 1 ? s.pave : s.frame, 0, y + cres * 0.3)
    .drum(0.55 * cres, 0.36 * cres, cres * 0.28, 8, CLAY, 0, y + cres * 0.62, 0, false).drum(0.62 * cres, 0.55 * cres, cres * 0.1, 8, s.wall, 0, y + cres * 0.9, 0));
  k.flame(0, y + cres * 0.86, 0, 1.25 * cres);
  if (level > 1) for (const f of [0, 1, 2, 3]) { const a = (f * Math.PI) / 2; k.stage(3, 3).at(Math.sin(a) * (dw / 2 + 0.05), y + 0.95, Math.cos(a) * (dw / 2 + 0.05), a, () => k.cloth([-0.35, 0, 0], [0.7, 0, 0], [0, -0.9, 0], f % 2 ? c.cloth : red, 'wall')); } // 2등급부터: 가슴막이에 건 방패 천
  if (level > 2) banner(c, -dw / 2 + 0.2, y, -dw / 2 + 0.2, cres + 0.7, 1.2);
}

// ---------- 밭 ----------

const REED = '#9a8a52', WILLOW = '#6f9656', BARK = '#6a5238', GREEN = ['#7da04a', '#5f8f3e'], CORN = ['#93b052', '#82a548'], MARIGOLD = '#e8962e', OBSIDIAN = '#35343a';

/** 가는 버드나무 한 그루: 물가에 심어 밭 가장자리를 붙든다. 꼭대기가 top에 온다. */
function willow(k: Kit, x: number, y: number, z: number, top: number): void {
  const th = (top - y) * 0.3, fh = top - y - th;
  k.piece(() => k.drum(0.06, 0.1, th + 0.1, 5, BARK, x, y, z, false).drum(0.4, 0.15, fh * 0.34, 6, shade(WILLOW, -0.05), x, y + th, z, false).cone(0.4, fh * 0.66, 6, WILLOW, x, y + th + fh * 0.34, z));
}

/**
 * 치남파: 물길로 둘러싼 긴 네모 밭 둘. 갈대를 엮어 두른 가장자리를 말뚝이 붙들고, 가운데로 난 흙길이 널다리로 물길을 건넌다(밭은 걸어서 지나간다).
 * 뒤 밭에는 옥수수가 줄지어 서고 앞 밭에는 호박과 꽃이 자란다. 귀퉁이에는 가는 버드나무가 서고, 새를 쫓는 천이 허수아비와 장대 끝에서 나부낀다.
 * 등급이 오르면 작물이 크고 배게 자라며 버드나무가 늘고, 물길에는 거둔 것을 실은 통나무배가 뜬다. 큰길은 둑과 다리가 돌이다.
 */
function farm(c: Site): void {
  const { k, s, era, level, cloth, w: W, d: D, h: H } = c;
  const rim = 0.18, cw = clamp(Math.min(W, D) * 0.085, 0.6, 1), bw = W - (rim + cw) * 2, bd = (D - rim * 2 - cw * 3) / 2, yw = 0.05, yt = 0.26, zo = cw / 2 + bd;
  const earth = shade(SOIL, -0.03), post = era === 0 ? LOG : POLE, stone = era === 2, way = stone ? s.base : PLANK, lane = clamp(bw * 0.12, 1, 1.3), zc = (v: number): number => (v * (cw + bd)) / 2;
  // 물길: 밑변을 채운 물과 가장자리의 낮은 둑
  k.stage(0).box(W - rim * 2 + 0.02, 0.04, D - rim * 2 + 0.02, WATER, 0, yw - 0.04, 0);
  k.piece(() => { for (const v of [-1, 1]) k.box(W, 0.13, rim, stone ? s.pave : earth, 0, 0, v * (D / 2 - rim / 2)).box(rim, 0.13, D - rim * 2, stone ? s.pave : earth, v * (W / 2 - rim / 2), 0, 0); });
  for (const v of [-1, 1]) k.at(0, 0, zc(v), 0, () => { // 밭 한 뙈기: 갈대를 엮어 두른 가장자리와 그 안에 채운 흙, 둘레의 말뚝
    k.stage(0).piece(() => k.box(bw, yt - 0.03, bd, REED, 0, 0.01, 0).frustum(bw - 0.14, bd - 0.14, 0.05, bw - 0.4, bd - 0.4, earth, 0, yt - 0.05, 0));
    k.stage(1).piece(() => { for (const f of faces(bw, bd)) for (const u of bays(f.len - 0.2, 1.6, 2)) onFace(k, f, u, 0.01, 0.05, () => k.frustum(0.11, 0.11, yt + 0.2 + (Math.abs(Math.round(u * 7)) % 3) * 0.06, 0.07, 0.07, post)); });
  });
  // 가운데로 난 흙길과 물길을 건너는 다리
  k.stage(0).piece(() => { for (const v of [-1, 1]) k.box(lane, 0.04, bd - 0.16, shade(earth, 0.08), 0, yt - 0.01, zc(v)); });
  k.stage(2).piece(() => {
    k.box(lane - 0.12, 0.06, cw + 0.4, way, 0, yt - 0.02, 0);
    for (const v of [0, Math.PI]) k.at(0, 0, 0, v, () => ramp(k, lane - 0.12, yt - 0.06, D / 2 - 0.06 - (zo - 0.12), way, 0, 0.1, zo - 0.12));
  });
  // 이랑과 작물: 뒤 밭은 옥수수, 앞 밭은 호박과 꽃
  const rows = Math.max(2, Math.round((bd - 0.5) / 0.8)), half = (bw - lane) / 2 - 0.25, every = level > 2 ? 0.74 : 0.92, tall = 0.95 + level * 0.2;
  for (const v of [-1, 1]) for (const q of [-1, 1]) {
    const cx = q * (lane / 2 + 0.1 + half / 2), zr = (j: number): number => zc(v) + ((j + 0.5) / rows - 0.5) * (bd - 0.5);
    k.stage(0).piece(() => { for (let j = 0; j < rows; j++) k.frustum(half, 0.5, 0.13, half - 0.2, 0.2, j % 2 ? SOIL : shade(SOIL, 0.035), cx, yt, zr(j)); });
    k.stage(3, 1).piece(() => {
      for (let j = 0; j < rows; j++) bays(half - 0.4, every).forEach((u, i) => {
        const x = cx + u, z = zr(j), y = yt + 0.11;
        if (v < 0) k.cone(0.19, tall, 4, CORN[(i + j) % 2], x, y, z).cone(0.08, 0.32, 4, MAIZE, x, y + tall - 0.05, z); // 옥수수와 꼭대기의 수꽃
        else if (q < 0) { k.cone(0.3, 0.3, 4, GREEN[1], x, y, z); if (level > 1 && (i + j) % 2) k.cone(0.13, 0.16, 4, MARIGOLD, x + 0.12, y + 0.02, z + 0.2); } // 호박
        else k.cone(0.2, 0.36, 4, GREEN[0], x, y, z).cone(0.1, 0.17, 4, [BLOOM, MARIGOLD, CREAM][(i + j * 2) % 3], x, y + 0.3, z); // 꽃
      });
    });
  }
  // 버드나무: 등급마다 한 그루씩 는다. 맨 처음 것의 꼭대기가 밭에서 가장 높다.
  k.stage(3, 2);
  ([[-1, -1], [1, -1], [-1, 1], [1, 1]] as const).slice(0, level + 1).forEach(([q, v], i) => willow(k, q * (bw / 2 - 0.42), yt, zc(v) + v * (bd / 2 - 0.42), H - (i % 2) * 0.35 - (i > 1 ? 0.5 : 0)));
  // 새를 쫓는 천: 허수아비의 두 팔과 옥수수밭 장대 끝에서 나부낀다. 밭을 멀리서 알아보는 움직임이다.
  const sx = -(lane / 2 + 0.1 + half * 0.5);
  dummy(k.stage(3, 3), sx, yt, zc(1), post, cloth, 0.4);
  k.at(sx, yt, zc(1), 0.4, () => k.piece(() => { for (const q of [-1, 1]) k.cloth([q * 0.58 - 0.06, 1.3, 0.06], [0.12, 0, 0], [0, -0.6, 0], q > 0 ? cloth : CREAM, 'hang', 1.6); }));
  k.piece(() => k.drum(0.035, 0.055, H - yt - 0.3, 5, post, sx, yt, zc(-1), false).cloth([sx + 0.05, H - 0.36, zc(-1)], [0, -0.3, 0], [0.85, 0, 0], cloth, 'fly'));
  if (level > 1) k.at(bw * 0.27, yw, 0, 0, () => k.piece(() => { // 2등급부터: 물길에 뜬 통나무배. 끝이 네모지고, 거둔 것을 실었다.
    k.box(2.2, 0.2, 0.5, LOG, 0, -0.05, 0).box(2, 0.02, 0.34, shade(LOG, -0.1), 0, 0.152, 0);
    k.cone(0.19, 0.26, 4, GREEN[1], -0.45, 0.16, 0).cone(0.17, 0.22, 4, MARIGOLD, -0.05, 0.16, 0.03).cone(0.16, 0.24, 4, MAIZE, 0.32, 0.16, -0.02);
    k.beam([0.8, 0.16, 0.12], [1.25, 1.5, 0.3], 0.045, POLE);
  }));
  if (level > 2) k.piece(() => { for (const [x, z, tone] of [[lane / 2 + 0.45, zo - 0.4, MAIZE], [-(lane / 2 + 0.45), -(zo - 0.4), MARIGOLD]] as const) k.drum(0.27, 0.2, 0.3, 6, '#b99a5c', x, yt, z, false).drum(0.23, 0.23, 0.05, 6, tone, x, yt + 0.24, z); }); // 3등급: 거둔 것을 담은 광주리
}

// ---------- 놀이마당 ----------

/** 돌고리: 구멍이 z로 뚫린 납작한 여덟모 고리(바깥 반지름 R, 안쪽 r, 두께 t). 가운데가 (x, y, z)이고, 구멍 안쪽은 inner 색이다. */
function hoop(k: Kit, x: number, y: number, z: number, R: number, r: number, t: number, color: string, inner: string): void {
  const v: number[] = [], w: number[] = [], n = 8, a = t / 2;
  const P = (i: number, rr: number, zz: number): number[] => { const g = ((i + 0.5) / n) * TAU; return [x + Math.cos(g) * rr, y + Math.sin(g) * rr, z + zz]; };
  const quad = (to: number[], p: number[], q: number[], e: number[], f: number[]): void => { to.push(...p, ...q, ...e, ...p, ...e, ...f); };
  for (let i = 0; i < n; i++) {
    quad(v, P(i, r, a), P(i, R, a), P(i + 1, R, a), P(i + 1, r, a));
    quad(v, P(i + 1, r, -a), P(i + 1, R, -a), P(i, R, -a), P(i, r, -a));
    quad(v, P(i, R, a), P(i, R, -a), P(i + 1, R, -a), P(i + 1, R, a));
    quad(w, P(i + 1, r, a), P(i + 1, r, -a), P(i, r, -a), P(i, r, a));
  }
  mesh(k, v, color); mesh(k, w, inner);
}

/**
 * 놀이마당(큰길): I자 꼴의 공놀이 마당. 가운데의 긴 골 양옆으로 낮은 턱과 비탈, 곧은 벽이 차례로 오르고, 벽 가운데에는 돌고리가 하나씩 세로로 박혀 있다.
 * 양옆 둔덕의 위는 구경하는 자리다: 걸터앉는 두 단과 진영 색 차일이 있고, 앞 끝의 가파른 계단으로 오른다.
 * 뒤 끝에는 구경 다락이 높이 앉아 골을 내려다본다: 붉은 기둥의 다락과 그 양 끝의 긴 깃발이 마당에서 가장 높다.
 * 놀이터로만 그린다: 제물이나 해골 걸이, 신의 얼굴은 없다.
 */
function stage(c: Site): void {
  const { k, s, civ, cloth, w: W, d: D, h: H } = c, y0 = pad(c), m = 0.35;
  const aw = clamp(W * 0.3, 3.2, 4.6), lodge = clamp(D * 0.15, 1.7, 2.1), ez = clamp(D * 0.15, 1.6, 2.1), ml = D - m * 2 - lodge - ez * 2;
  const zf = D / 2 - m, z1 = zf - ez, z0 = z1 - ml, zl = z0 - ez, zb = -D / 2 + m, zm = (z0 + z1) / 2, lz = (zl + zb) / 2;
  const wt = clamp(H * 0.34, 2.8, 3.6), ty = y0 + wt, bu = clamp(aw * 0.18, 0.6, 0.9), au = clamp(wt * 0.3, 0.8, 1.1), bh = 0.5, ah = clamp(wt * 0.36, 1, 1.3);
  const xi = aw / 2, xw = xi + bu + au, xo = W / 2 - m, mw = xo - xw, xm = (xw + xo) / 2, floor = '#cdab86', pale = shade(s.wall, -0.045), run = Math.min(ez - 0.4, 1.5), nst = Math.round(wt / 0.3);
  // 마당 바닥: I자 꼴. 골 가운데에 흰 줄과 돌 표지 둘
  k.stage(0).piece(() => {
    k.box(aw, 0.04, ml, floor, 0, y0, zm);
    k.box(xo * 2 - 0.04, 0.04, ez - 0.02, floor, 0, y0, (z1 + zf) / 2 - 0.01).box(xo * 2 - 0.04, 0.04, ez, floor, 0, y0, (zl + z0) / 2);
    k.box(aw - 0.1, 0.012, 0.14, s.wall, 0, y0 + 0.04, zm);
    for (const u of [-1, 1]) k.drum(0.4, 0.4, 0.03, 8, s.wall, 0, y0 + 0.04, zm + u * ml * 0.3);
  });
  for (const q of [-1, 1]) {
    // 옆 둔덕: 몸과 바깥 모서리의 검붉은 화산돌 → 골 쪽의 낮은 턱과 비탈 → 붉은 띠와 원반
    k.stage(1).box(mw, wt - 0.14, ml, s.wall, q * xm, y0, zm);
    k.piece(() => { for (const u of [-1, 1]) k.box(0.42, wt * 0.62, 0.42, LAVA, q * (xo - 0.19), y0, zm + u * (ml / 2 - 0.19)); });
    k.stage(2).piece(() => {
      k.box(bu + au, bh, ml, s.base, q * (xi + (bu + au) / 2), y0, zm);
      k.at(q * xw, 0, zm, (-q * Math.PI) / 2, () => ramp(k, ml, ah, au, s.wall, 0, y0 + bh, 0));
      k.box(0.12, 0.09, ml - 0.04, s.frame, q * (xw - 0.04), y0 + bh + ah - 0.03, zm);
    });
    k.stage(2, 1).at(q * xm, 0, zm, 0, () => k.piece(() => {
      ring(k, mw, ml, y0, 0.6, 0.035, s.frame, q > 0 ? [0, 1, 2] : [0, 2, 3]);
      ring(k, mw, ml, ty - 0.62, 0.4, 0.03, s.frame);
      for (const f of faces(mw, ml)) onFace(k, f, 0, 0, 0, () => discs(k, f.len - 0.4, ty - 0.42, 0.12, 1, s.wall, 0.042));
      for (const u of bays(ml - 1.6, 2.3, 2)) k.box(0.1, wt - 1.24, 0.5, pale, q * (mw / 2 + 0.03), y0 + 0.6, u); // 바깥 면의 벽기둥
    }));
    // 돌고리: 벽에서 내민 돌 장부 끝에 세로로 선다. 구멍은 골을 따라 뚫려 있다.
    const hy = y0 + bh + ah + 0.62, hr = 0.56;
    k.piece(() => { k.box(0.5, 0.3, 0.3, s.base, q * (xw - 0.12), hy - 0.15, zm); hoop(k, q * (xw - hr - 0.14), hy, zm, hr, hr * 0.5, 0.22, shade(ROCK, 0.1), s.frame); });
    // 앞 끝의 가파른 계단과 넓적한 난간
    const fw = 1.1, fx = q * (xo - 0.55 - fw / 2);
    k.stage(2).flight(fw, wt - 0.015, run, Math.round(nst * 0.75), s.pave, fx, y0, z1);
    for (const u of [-1, 1]) alfarda(c, fx + u * (fw / 2 + 0.15), y0, z1, wt, run, 0.3);
    // 둔덕 위: 덮개돌, 걸터앉는 두 단과 등받이의 고둥 꼴 돌장식, 골 쪽의 낮은 턱
    k.stage(3, 1).box(mw + 0.16, 0.14, ml + 0.16, s.pave, q * xm, ty - 0.14, zm);
    k.stage(3, 2).piece(() => k.box(0.7, MAN.seat, ml - 1.6, s.base, q * (xo - 1.2), ty, zm).box(0.7, MAN.seat * 2, ml - 1.6, shade(s.base, -0.04), q * (xo - 0.5), ty, zm).box(0.22, 0.36, ml, s.wall, q * (xw + 0.11), ty, zm));
    k.at(q * xm, 0, zm, 0, () => crests(c, mw, ml - 1.2, ty + MAN.seat * 2, 0.45, 0.5, side => side !== (q > 0 ? 1 : 3), 1.25));
    // 진영 색 차일: 바깥이 높고 골 쪽이 낮다
    const a0 = xo - 1.7, a1 = xo - 0.05, az = ml / 2 - 0.55, hh = 2.5;
    k.stage(3, 3).piece(() => {
      for (const u of [-1, 1]) k.frustum(0.12, 0.12, hh, 0.09, 0.09, s.frame, q * a0, ty, zm + u * az).frustum(0.12, 0.12, hh + 0.55, 0.09, 0.09, s.frame, q * a1, ty, zm + u * az);
      k.cloth([q * a1, ty + hh + 0.55, zm - az], [0, 0, az * 2], [q * (a0 - a1), -0.55, 0], cloth, 'tent', 0.7);
    });
  }
  // 앞마당의 낮은 담과 들머리의 문기둥, 뒷마당 양옆의 담
  const gap = clamp(W * 0.22, 2.4, 3.4);
  for (const q of [-1, 1]) {
    const gx = q * (gap / 2 + 0.05);
    civ.fence?.(c, q * (gap / 2 + 0.3), zf - 0.17, q * xo, zf - 0.17, y0, 1.1);
    civ.fence?.(c, q * (xo - 0.17), zl, q * (xo - 0.17), z0, y0, 1.1);
    k.stage(2).piece(() => k.box(0.5, 1.35, 0.5, s.wall, gx, y0, zf - 0.25).box(0.54, 0.5, 0.54, s.frame, gx, y0, zf - 0.25).box(0.62, 0.1, 0.62, s.pave, gx, y0 + 1.35, zf - 0.25));
    fire(c, gx, y0 + 1.45, zf - 0.25, 0.6);
  }
  // 뒤 끝의 구경 다락: 높은 몸과 가운데의 가파른 계단
  const lw = xo * 2, sw = clamp(aw * 0.5, 1.8, 2.4);
  k.stage(1).box(lw, wt - 0.14, lodge, s.wall, 0, y0, lz);
  k.piece(() => { for (const q of [-1, 1]) for (const u of [-1, 1]) k.box(0.42, wt * 0.62, 0.42, LAVA, q * (xo - 0.19), y0, lz + u * (lodge / 2 - 0.19)); });
  k.stage(2).flight(sw, wt - 0.015, run, nst, s.pave, 0, y0, zl);
  for (const q of [-1, 1]) alfarda(c, q * (sw / 2 + 0.21), y0, zl, wt, run);
  k.stage(2, 1).at(0, 0, lz, 0, () => k.piece(() => {
    ring(k, lw, lodge, y0, 0.6, 0.035, s.frame);
    ring(k, lw, lodge, ty - 0.62, 0.4, 0.03, s.frame);
    for (const f of faces(lw, lodge)) onFace(k, f, 0, 0, 0, () => discs(k, f.len - 0.4, ty - 0.42, 0.12, 1, s.wall, 0.042));
    for (const u of bays(lw - 2, 2.4, 2)) if (Math.abs(u) > 0.9) k.box(0.5, wt - 1.24, 0.1, pale, u, y0 + 0.6, -lodge / 2 - 0.03); // 뒷면의 벽기둥
    k.at(0, 0, -lodge / 2, Math.PI, () => { // 뒷면 가운데의 문: 놀이꾼이 채비하는 방으로 든다. 돌 문설주와 붉은 인방
      const dh = Math.min(2.2, wt - 1.3);
      k.quad([-0.6, y0, 0.05], [0.6, y0, 0.05], [0.6, y0 + dh, 0.05], [-0.6, y0 + dh, 0.05], NIGHT);
      for (const q of [-1, 1]) k.box(0.28, dh, 0.2, s.base, q * 0.74, y0, 0.02);
      k.box(2, 0.26, 0.24, s.frame, 0, y0 + dh, 0.02);
    });
  }));
  k.stage(3, 1).box(lw + 0.16, 0.14, lodge + 0.16, s.pave, 0, ty - 0.14, lz);
  const pil = bays(lw - 2, 2.4, 2); // 뒷벽의 벽기둥 사이에 드리운 진영 색 천
  if (pil.length > 3) for (const q of [-1, 1]) drape(c, (q * (pil[pil.length - 1] + pil[pil.length - 2])) / 2, ty - 2.45, zb - 0.02, 1.2, 1.7, Math.PI);
  // 다락: 뒷벽과 걸상, 붉은 기둥 넷, 원반을 박은 붉은 도리, 평지붕과 돌장식
  const pw = clamp(W * 0.42, 4, 6.4), ph = clamp(H * 0.27, 2.4, 2.9), pz0 = zb + 0.3, pz1 = zl - 0.32, ry = ty + ph, rz = (pz0 + pz1) / 2, rd = pz1 - pz0 + 0.65;
  k.stage(2).box(pw, ph - 0.36, 0.3, s.wall, 0, ty, pz0);
  k.stage(2, 1).piece(() => k.box(pw + 0.04, 0.5, 0.34, s.frame, 0, ty, pz0).box(pw - 1.2, MAN.seat, 0.5, s.base, 0, ty, pz0 + 0.4));
  k.at(0, 0, pz0 - 0.15, Math.PI, () => { for (const u of [-1, 1]) k.pane(u * pw * 0.26, ty + ph * 0.38, 0, 0.5, 0.6, s.base); }); // 다락 뒷벽의 작은 창 둘
  k.stage(1);
  for (const q of [-1, 1]) for (const u of [pw / 2 - 0.3, sw / 2 + 0.4]) civ.column(c, q * u, pz1, ty, ph - 0.36, 0.2);
  k.stage(3, 0).box(pw + 0.1, 0.36, rd, s.frame, 0, ry - 0.36, rz);
  k.piece(() => { for (const v of [0, Math.PI]) k.at(0, 0, rz, v, () => discs(k, pw - 0.3, ry - 0.18, 0.11, 0.9, s.wall, rd / 2 + 0.012)); });
  k.at(0, 0, rz, 0, () => guard(c, pw + 0.2, rd + 0.1, deck(c, pw + 0.1, rd, ry, 0.2, 0), 0.3, 0.2, 0.45, 2, side => side % 2 === 1));
  // 다락 양 끝의 긴 깃발(마당에서 가장 높다), 몸 앞에 드리운 천, 다락 앞의 불 그릇, 골에 놓인 고무공
  for (const q of [-1, 1]) {
    standard(c, q * (xo - 0.55), ty, lz + 0.15, H - ty - 0.17, 1.1);
    drape(c, q * (sw / 2 + 1.5), ty - 2.1, zl + 0.05, 1.2, 1.85);
    fire(c, q * (pw / 2 + 0.8), ty, zl - 0.45, 0.8);
  }
  k.stage(3, 3).bead(0.17, '#2e2a27', aw * 0.2, y0 + 0.21, zm + ml * 0.12);
  civ.clutter(c, -(gap / 2 + 1.7), zf - 0.8, y0, 1);
}

// ---------- 벼림터 ----------

/**
 * 둥글고 굵은 가마. 배가 부른 몸 위로 어깨가 둥글게 좁아지고 짧은 목이 선다. 꼭대기가 top에 온다. 여덟모의 한 면이 앞(+z)을 본다.
 * 첫불은 흙을 빚어 올린 가마다. 돌터는 돌 굽 위에 흙벽돌을 둥글게 쌓고 회칠했고, 큰길은 붉은 밑띠와 검붉은 화산돌 테를 두른다. 위로 갈수록 그을렸다.
 * 살림채보다 낮다: 높이 솟는 굴뚝이 아니라 굵은 몸으로 알아보게 한다.
 */
function kiln(c: Site, x: number, y: number, z: number, R: number, fh: number, top: number): void {
  const { k, s, era } = c, white = era === 1;
  k.at(x, 0, z, Math.PI / 8, () => {
    if (era === 0) {
      k.stage(2).drum(R * 0.82, R, fh, 8, s.wall, 0, y, 0, false).drum(R * 0.44, R * 0.82, fh * 0.5, 8, shade(s.wall, -0.05), 0, y + fh, 0, false);
      k.stage(3).drum(R * 0.3, R * 0.44, top - y - fh * 1.5 - 0.16, 8, shade(s.wall, -0.1), 0, y + fh * 1.5, 0, false).drum(R * 0.36, R * 0.36, 0.16, 8, DARK, 0, top - 0.16, 0);
      k.drum(R * 0.24, R * 0.24, 0.012, 8, NIGHT, 0, top, 0);
      return;
    }
    const body = white ? shade(s.wall, -0.05) : s.wall, band = white ? s.base : LAVA, yb = y + 0.34, th = top - 0.3 - yb - fh, a = th * 0.34, b = th * 0.3, ys = yb + fh, lean = (R * 0.1) / fh;
    k.stage(0).drum(R * 1.04, R * 1.08, 0.34, 8, s.base, 0, y, 0);
    k.stage(2).drum(R * 0.9, R, fh, 8, body, 0, yb, 0, false);
    k.stage(2, 1);
    if (!white) k.drum(R - lean * 0.55 + 0.03, R + 0.03, 0.55, 8, s.frame, 0, yb, 0, false);
    k.drum(R * 0.9 + 0.06, R * 0.9 + 0.06, 0.14, 8, band, 0, ys - 0.07, 0);
    k.stage(3).piece(() => { // 둥근 어깨 두 토막과 짧은 목. 목 아래에 테를 두른다.
      k.drum(R * 0.7, R * 0.9, a, 8, shade(body, -0.05), 0, ys, 0, false).drum(R * 0.42, R * 0.7, b, 8, shade(body, -0.11), 0, ys + a, 0, false);
      k.drum(R * 0.34, R * 0.42, th - a - b, 8, shade(body, -0.2), 0, ys + a + b, 0, false).drum(R * 0.42 + 0.07, R * 0.42 + 0.07, 0.12, 8, band, 0, ys + a + b - 0.06, 0);
    });
    k.stage(3, 2).drum(R * 0.34 + 0.14, R * 0.34, 0.3, 8, LAVA, 0, top - 0.3, 0).drum(R * 0.27, R * 0.27, 0.012, 8, NIGHT, 0, top, 0);
  });
}

/** 그늘막: 기둥 넷 위에 갈대 자리를 얹은 평평한 지붕. (x, z)가 가운데다. 첫불은 통나무와 갈대 두 겹, 돌터는 네모 기둥과 서까래, 큰길은 붉은 돌기둥과 회칠한 지붕이다. */
function shelter(c: Site, x: number, y: number, z: number, w: number, d: number, h: number): void {
  const { k, s, era } = c, a = w / 2 - 0.16, b = d / 2 - 0.16;
  k.stage(1);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.piece(() => {
    if (era === 0) k.drum(0.07, 0.1, h, 5, s.leaf, x + q * a, y, z + v * b, false);
    else if (era === 1) k.box(0.34, 0.12, 0.34, s.base, x + q * a, y, z + v * b).box(0.2, h - 0.12, 0.2, s.frame, x + q * a, y + 0.12, z + v * b);
    else k.box(0.4, 0.16, 0.4, s.base, x + q * a, y, z + v * b).box(0.28, h - 0.16, 0.28, s.frame, x + q * a, y + 0.16, z + v * b);
  });
  k.stage(3, 0).piece(() => { for (const v of [-1, 1]) k.box(w + (era === 1 ? 0.5 : 0.2), 0.14, 0.14, era === 2 ? s.base : era === 1 ? s.frame : s.leaf, x, y + h, z + v * b); });
  k.stage(3, 1).piece(() => {
    if (era === 0) k.box(w + 0.3, 0.09, d + 0.3, s.roof2, x, y + h + 0.14, z).box(w - 0.1, 0.07, d - 0.1, s.roof, x, y + h + 0.23, z);
    else if (era === 1) { for (const u of bays(w - 0.4, 0.9, 2)) k.box(0.1, 0.1, d + 0.3, s.frame, x + u, y + h + 0.14, z); k.box(w + 0.1, 0.1, d + 0.1, s.roof2, x, y + h + 0.24, z); }
    else k.box(w + 0.2, 0.16, d + 0.2, s.roof, x, y + h + 0.14, z).box(w + 0.26, 0.07, d + 0.26, s.roof2, x, y + h + 0.185, z);
  });
}

/** 그루터기 위의 돌 모루와 자루 달린 돌메 */
function stoneAnvil(k: Kit, x: number, y: number, z: number, ry = 0): void {
  k.at(x, y, z, ry, () => k.piece(() => {
    k.drum(0.27, 0.31, 0.5, 7, LOG).box(0.66, 0.2, 0.36, shade(ROCK, -0.12), 0, 0.5, 0);
    k.beam([0.16, 0.74, 0.04], [0.6, 0.9, 0.3], 0.05, POLE).box(0.2, 0.14, 0.14, ROCK, 0.6, 0.83, 0.3, 0.6);
  }));
}

/**
 * 벼림터: 살림채 옆에 굵고 둥근 가마를 붙여 쌓는다. 가마는 살림채보다 낮고, 짧은 목에서 짙은 연기가 올라 지붕 위로 보인다. 앞으로 낸 아궁이에서는 붉은 빛이 일렁인다.
 * 가마 앞은 기둥 넷에 자리를 얹은 그늘막 일터이고, 그 앞마당에 돌 모루와 물독, 흑요석 몸돌이 놓인다. 쇠는 쓰지 않는다: 연장은 돌과 흑요석, 나무다.
 * 2등급부터 흑요석 날을 단 창 걸이가 서고, 3등급에는 불 그릇과 깃털 부채가 더해진다.
 */
function workshop(c: Site): void {
  const { k, s, civ, era, level, w: W, d: D, h: H } = c, y0 = pad(c, shade(s.pave, -0.05));
  const front = clamp(D * 0.2, 0.8, 1.6), bw = W * 0.56, bd = D - 0.4 - front, bx = -W / 2 + 0.4 + bw / 2, bz = (0.4 - front) / 2, wide = W > 8;
  const b = place(c, bx, bz, bw, bd, y0, H, { door: [bw * 0.12, MAN.doorW, MAN.door], windows: [0, 2, 3], room: 0.4 });
  // 가마(오른쪽 뒤)와 앞으로 낸 아궁이
  const side = W / 2 - 0.4 - (bx + bw / 2), R = era === 0 ? Math.min(1.25, side * 0.36) : Math.min(1.5, side * 0.42), fx = W / 2 - 0.4 - R, fz = -D / 2 + 0.45 + R;
  const tall = era === 0 ? clamp(H * 0.66, 3.8, 5.2) : clamp(H * 0.7, 5.2, 6.6), fh = era === 0 ? clamp(H * 0.34, 1.8, 4) : (tall - y0) * 0.4;
  kiln(c, fx, y0, fz, R, fh, tall);
  const zk = fz + R * 0.924, bh = era === 0 ? 0.95 : 1.2, stone = era === 0 ? shade(s.wall, -0.07) : s.base;
  k.stage(2).piece(() => k.box(1, bh, 0.5, stone, fx, y0, zk + 0.08).box(1.14, 0.14, 0.58, era === 0 ? shade(s.wall, -0.13) : LAVA, fx, y0 + bh, zk + 0.08));
  k.stage(2, 1).glowAs(GLOW.ember, () => k.arch(fx, y0 + bh - 0.82, zk + 0.342, 0.62, 0.68, '#ff8a2e', 0, true));
  k.spot('ember', fx, y0 + bh - 0.45, zk + 0.5, clamp(R * 0.75, 0.6, 1.1)).spot('thick', fx, tall + 0.1, fz, era === 0 ? 0.8 : 1.2);
  // 가마 앞의 그늘막 일터
  const sz = zk + 0.75, zmax = D / 2 - front * 0.35, rd = clamp(zmax - sz - 1.1, 1.4, 2.8), sw = side - 0.35, sx = W / 2 - 0.45 - sw / 2, rh = clamp(b.wall - y0 - 0.6, 2.3, 2.9);
  shelter(c, sx, y0, sz + rd / 2, sw, rd, rh);
  // 앞마당: 돌 모루와 물독, 자리 위의 흑요석 몸돌, 땔감
  k.stage(3, 3);
  stoneAnvil(k, sx - sw * 0.16, y0, sz + rd + 0.5, 0.3);
  k.pot(sx + sw * 0.34, y0, sz + rd + 0.45, 2.2, CLAY, s.trim);
  k.piece(() => {
    const ox = sx + sw * 0.08, oz = sz + rd * 0.55;
    k.box(1.1, 0.05, 0.74, s.roof2, ox, y0, oz);
    for (const [u, v, hh] of [[-0.28, 0.1, 0.34], [0.1, -0.12, 0.26], [0.32, 0.16, 0.2]]) k.frustum(0.24, 0.22, hh, 0.09, 0.08, OBSIDIAN, ox + u, y0 + 0.05, oz + v);
  });
  logs(k, bx - bw * 0.18, y0, D / 2 - (wide ? 0.66 : 0.5), Math.min(2, bw * 0.4), wide ? 5 : 3);
  if (era === 0) logs(k, fx - R - 0.42, y0, fz + 0.2, 1.3, 3, Math.PI / 2);
  else k.piece(() => k.drum(0.3, 0.23, 0.36, 6, '#b99a5c', fx + 0.95, y0, zk + 0.36, false).drum(0.27, 0.27, 0.05, 6, '#2b2624', fx + 0.95, y0 + 0.33, zk + 0.36)); // 아궁이 곁의 숯 광주리
  if (level > 1) spears(k, bx + bw * 0.38, y0, bz + b.face + 0.32, 3, 0, POLE, OBSIDIAN);
  if (level > 2) {
    const hx = sx + sw * 0.1, hz = sz + rd + 0.55;
    k.piece(() => k.drum(0.2, 0.3, 0.45, 6, CLAY, hx, y0, hz, false).drum(0.36, 0.22, 0.18, 6, shade(CLAY, -0.08), hx, y0 + 0.45, hz));
    k.glowAs(GLOW.ember, () => k.bead(0.14, '#ff9a2e', hx, y0 + 0.66, hz, 0.7, true));
    k.spot('smoke', hx, y0 + 0.9, hz, 0.6);
    if (era > 0) fan(c, bx + bw / 2 - 0.3, y0, bz + b.face + 0.3);
  }
  if (wide) civ.clutter(c, bx + bw * 0.3, D / 2 - 0.62, y0, 1);
}

// ---------- 첫불의 성문, 곳간의 앞벽 ----------

/**
 * 첫불의 성문: 성벽과 같은 갈대와 진흙으로 지은 네모난 문채 둘 사이로 길이 난다. 문채는 흙 둔덕 위에 서고, 꼭대기는 갈대 울을 두른 망보는 자리다.
 * 길 위로 통나무 둘을 걸치고 갈대 다발을 깔아 다리를 놓는다. 문짝은 장대 틀에 갈대 자리를 엮고 진영 색 띠를 그렸다. 쇠는 쓰지 않는다: 이음매는 밧줄로 묶는다.
 * 길의 너비와 높이, 문채의 자리는 공통 성문(architecture.ts의 gate)과 같아서 옆 칸 성벽과 그대로 이어진다.
 */
function gate0(c: Site): void {
  const { k, s, civ, cloth, w: L, d: T, h: H } = c, y0 = 0.1, g = guardH(c);
  const tw = clamp(L * 0.25, 0.8, 3), pw = L - tw * 2, ph = clamp(H - g - 0.54, MAN.door, 4.4), tx = L / 2 - tw / 2, side = Math.min(tw, T) - 0.1, t = T * 0.7;
  const top = y0 + ph + 0.3, bridge = top + 0.14, deck = Math.max(H - g, bridge) - 0.18, bank = clamp(sizeOf('wall', 0, 1).h * 0.24, 0.5, 0.9), bw = tw - 0.5, bd = side - 0.5;
  k.stage(0).box(L, y0, T, s.pave, 0, 0, 0);
  for (const q of [-1, 1]) { // 문채: 흙 둔덕 → 갈대와 진흙의 몸 → 갈대 다발 마루와 갈대 울(다리 쪽은 튼다)
    k.stage(0).frustum(tw, side, bank, tw, bd + 0.1, shade(s.base, -0.04), q * tx, y0, 0);
    place(c, q * tx, 0, bw, bd, y0 + bank, deck, { roof: 'none' });
    k.stage(3, 0).box(bw + 0.2, 0.18, bd + 0.2, s.roof2, q * tx, deck, 0);
    k.at(q * tx, 0, 0, 0, () => around(c, bw + 0.2, bd + 0.2, 0.3, (len, f) => { if (f !== (q > 0 ? 3 : 1)) civ.parapet(c, len, 0.3, deck + 0.18); }));
  }
  // 길 위: 통나무 둘과 밧줄 매듭, 갈대 다발을 깐 다리와 앞뒤의 갈대 울
  k.stage(1).piece(() => {
    for (const v of [-1, 1]) {
      k.box(pw + 1, 0.3, 0.3, s.leaf, 0, y0 + ph, v * (t / 2 - 0.18));
      for (const q of [-1, 1]) k.box(0.14, 0.36, 0.36, ROPE, q * (pw / 2 + 0.08), y0 + ph - 0.03, v * (t / 2 - 0.18));
    }
  });
  k.stage(3, 1).box(pw + 0.5, 0.14, t + 0.3, s.roof2, 0, top);
  for (const v of [1, -1]) k.at(0, 0, v * (t / 2 - 0.02), v > 0 ? 0 : Math.PI, () => civ.parapet(c, pw, 0.34, bridge));
  // 안쪽으로 열어 둔 문짝 둘: 장대 틀에 엮은 갈대 자리와 진영 색 띠
  const lw = Math.min(pw / 2, T) * 0.94;
  for (const q of [-1, 1]) k.stage(3, 0).piece(() => {
    const x = q * (pw / 2 - 0.12);
    k.box(0.08, ph * 0.93, lw, s.roof, x, y0, 0);
    for (const v of [0.02, 0.5, 0.9]) k.box(0.14, 0.1, lw + 0.04, s.leaf, x, y0 + ph * v, 0);
    for (const v of [-1, 1]) k.box(0.14, ph * 0.95, 0.1, s.leaf, x, y0, v * (lw / 2));
    k.box(0.1, ph * 0.16, lw - 0.3, cloth, x, y0 + ph * 0.62, 0);
  });
  drape(c, 0, Math.max(y0 + ph + 0.1, top - 1.5), t / 2 + 0.08, Math.min(1.6, pw * 0.4), Math.min(1.3, top - y0 - ph + 0.5));
}

/**
 * 곳간: 몸과 앞마당의 자재 더미는 공통 배치를 그대로 쓰고(false를 돌려주어 넘긴다), 넓고 빈 앞벽에 이 문명의 표시만 더한다(돌터부터).
 * 돌터는 위층 벽에 장대를 걸고 말린 옥수수 타래를 줄지어 단다. 큰길은 그 자리에 계단 소용돌이 무늬를 줄지어 그린 붉은 띠를 두른다.
 * 앞벽의 자리와 층 높이는 공통 배치(architecture.ts의 storehouse)와 벽(aztecParts.ts의 block)이 쓰는 식에서 얻는다.
 */
function storehouse(c: Site): false {
  const { k, s, era, level, w: W, d: D, h: H } = c;
  if (era === 0) return false;
  const front = clamp(D * 0.3, 0.8, 2.2), bw = W - 0.8, fz = (0.4 - front) / 2 + (D - 0.4 - front) / 2, y = 0.14 + clamp(H * 0.07, 0.3, 0.55);
  const h = H - (level > 2 ? 0.8 : 0) - y - (era === 1 ? 0.8 : 1.1), floors = Math.max(1, Math.round(h / 3.1)), sh = h / floors, L = bw - 1.5;
  if (floors < 2 || L < 2) return false; // 위층이 없으면 걸 자리가 없다
  k.stage(3, 3);
  if (era === 1) { // 벽에 박은 나무못 셋에 장대를 걸고 옥수수 타래를 단다
    const yp = y + sh + clamp(sh * 0.36, 0.9, 1.2), z = fz + 0.26, tones = [MAIZE, shade(MAIZE, -0.07), '#c9823a'];
    k.piece(() => {
      for (const u of [-1, 0, 1]) k.box(0.1, 0.1, 0.36, s.frame, (u * L) / 2, yp - 0.12, fz + 0.14);
      k.box(L + 0.5, 0.07, 0.07, POLE, 0, yp - 0.03, z);
      bays(L - 0.3, 0.62, 3).forEach((u, i) => k.frustum(0.17, 0.15, 0.34 + (i % 3) * 0.04, 0.06, 0.06, tones[i % 3], u, yp - 0.4 - (i % 3) * 0.04, z));
    });
    return false;
  }
  // 계단 소용돌이 띠: 붉은 줄 둘 사이에 세 단으로 오르다 되꺾이는 무늬를 줄지어 그린다. 문을 가운데 두고 양쪽이 마주 본다.
  const y1 = y + sh + 0.2, hh = 0.42, yb = y1 + 0.15, z = fz + 0.014, a = 0.25, v: number[] = [];
  const rect = (x0: number, x1: number, ya: number, yc: number): void => { const p = Math.min(x0, x1), q = Math.max(x0, x1); v.push(p, ya, z, q, ya, z, q, yc, z, p, ya, z, q, yc, z, p, yc, z); };
  rect(-L / 2, L / 2, y1, y1 + 0.07); rect(-L / 2, L / 2, yb + hh + 0.08, yb + hh + 0.15);
  for (const u of bays(L - 0.2, 0.72, 4)) {
    const d = u < 0 ? -1 : 1; // 오르는 쪽: 가운데에서 바깥으로
    rect(u - d * a, u - (d * a) / 3, yb, yb + hh / 3); rect(u - (d * a) / 3, u + (d * a) / 3, yb, yb + (hh * 2) / 3); rect(u + (d * a) / 3, u + d * a, yb, yb + hh);
    rect(u - (d * a) / 3, u + (d * a) / 3, yb + hh * 0.84, yb + hh);
  }
  mesh(k, v, s.frame);
  return false;
}

const special: Civ['special'] = { hall: c => [hall0, hall1, hall2][c.era](c), wall, tower, outpost, gate: c => (c.era === 0 ? gate0(c) : false), storehouse, farm, stage, workshop };

/** 아즈텍 (안쪽 아이디 `neoul`) */
export const aztec: Civ = { ...parts, special };
