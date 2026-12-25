import { GLOW } from '../kit';
import { alfarda, CLAY, crests, deck, discs, flower, grass, guard, parts, stepped } from './aztecParts';
import { around, banner, bays, clamp, CREAM, faces, fire, guardH, joints, logs, lookout, MAN, NIGHT, onFace, onLean, pad, place, PLANK, ramp, ROPE, shade, standard } from './common';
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
 * 봉화대(돌터부터): 비탈진 네모 단 셋 위의 마루에서 큰 불 그릇이 늘 탄다. 앞에 가파른 계단이 한 줄로 오른다.
 * 불 그릇은 두 단 돌 받침 위에 얹은 구운 흙 그릇이다.
 */
function outpost(c: Site): void | false {
  const { k, s, civ, era, level, w: W, h: H } = c;
  if (era === 0) return false;
  const y0 = pad(c), R = W / 2, sw = (R - 0.3) * 1.4, cres = Math.max(clamp(H * 0.16, 1, 2.6), guardH(c) + 0.4), top = H - cres - 0.18, red = era === 1 ? s.trim : s.roof2;
  const sh = stepped(c, sw, y0, top - 0.42, { stair: clamp(R - 0.2 - sw / 2, 0.3, 0.8) }), dw = Math.min(sh.w + 1.1, (R + c.eave - 0.1) * 1.38), y = crown(c, sh.w, dw, top);
  around(c, dw, dw, 0.3, len => civ.parapet(c, len, 0.3, y));
  k.stage(3, 3).piece(() => k.frustum(0.6 * cres, 0.6 * cres, cres * 0.3, 0.52 * cres, 0.52 * cres, s.base, 0, y).frustum(0.4 * cres, 0.4 * cres, cres * 0.32, 0.3 * cres, 0.3 * cres, era === 1 ? s.pave : s.frame, 0, y + cres * 0.3)
    .drum(0.55 * cres, 0.36 * cres, cres * 0.28, 8, CLAY, 0, y + cres * 0.62, 0, false).drum(0.62 * cres, 0.55 * cres, cres * 0.1, 8, s.wall, 0, y + cres * 0.9, 0));
  k.flame(0, y + cres * 0.86, 0, 1.25 * cres);
  if (level > 1) for (const f of [0, 1, 2, 3]) { const a = (f * Math.PI) / 2; k.stage(3, 3).at(Math.sin(a) * (dw / 2 + 0.05), y + 0.95, Math.cos(a) * (dw / 2 + 0.05), a, () => k.cloth([-0.35, 0, 0], [0.7, 0, 0], [0, -0.9, 0], f % 2 ? c.cloth : red, 'wall')); } // 2등급부터: 가슴막이에 건 방패 천
  if (level > 2) banner(c, -dw / 2 + 0.2, y, -dw / 2 + 0.2, cres + 0.7, 1.2);
}

const special: Civ['special'] = { hall: c => [hall0, hall1, hall2][c.era](c), wall, tower, outpost };

/** 아즈텍 (안쪽 아이디 `neoul`) */
export const aztec: Civ = { ...parts, special };
