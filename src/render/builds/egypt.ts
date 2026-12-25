import { GLOW, type Kit } from '../kit';
import { awning, bays, bench, BRONZE, clamp, drape, faces, fenceWall, fire, GOLD, guardH, ladder, lifts, logs, MAN, mesh, NIGHT, onFace, onLean, pad, place, plate, sack, shade, stack, standard, STRAW, TAU, WATER } from './common';
import { cornice, DADO, leanOf, matShade, merlon, palm, papyrus, parts, reedFence, WOOD } from './egyptParts';
import type { Civ, Site } from './types';

// 이집트만의 모습으로 그리는 건물. 모습의 기준은 문명 설계 글(docs/08-civilizations.md) "4. 이집트"의 건물 표이다.
// 화톳마루: 첫불은 갈대로 지은 큰 집과 울을 두른 마당, 돌터는 흰 담 안의 큰 집과 기둥 넷이 선 그늘, 큰길은 사다리꼴 탑문 둘 사이의 문과 안쪽 기둥 마당.
// 성벽: 물결처럼 들고 나는 흰 칠 벽돌 벽과 위가 둥근 총안. 곳간: 끝이 둥근 고깔 창고 셋, 앞의 계단과 위쪽 구멍.
// 밑변은 그대로이고 시대마다 높이만 자란다. 치수는 모두 w, d, h에서 얻는다.
// 화톳불은 꺼지지 않는다: 살창으로 새는 빛은 낮에도 숨 쉬듯 일렁이고(GLOW.ember), 꼭대기에서는 가는 연기가 오른다. 깃대의 긴 천은 바람에 흔들린다.

const EMBER = '#ffb45e';

/** +z를 보는 반달 꼴 판 */
function halfMoon(k: Kit, rx: number, ry: number, x: number, y: number, z: number, color: string, glow = false, n = 6): void {
  const v: number[] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI, b = ((i + 1) / n) * Math.PI; v.push(x, y, z, x + Math.cos(a) * rx, y + Math.sin(a) * ry, z, x + Math.cos(b) * rx, y + Math.sin(b) * ry, z); }
  mesh(k, v, color, glow);
}

/** 첫불: 갈대로 지은 큰 집. 가운데 채가 높이 솟고 양옆에 낮은 곁채가 붙는다. 살창으로 화톳불 빛이 새고, 앞에는 갈대 울을 두른 마당이 있다. */
function hall0(c: Site): void {
  const { k, s, civ, w: W, d: D, h: H } = c, y0 = pad(c, s.pave, 0.12);
  const front = clamp(D * 0.24, 1.1, 3.4), bw = W - 1.3, bd = D - front - 0.75, bz = -D / 2 + 0.4 + bd / 2, fz = bz + bd / 2;
  const ph = clamp(H * 0.03, 0.2, 0.42), sw = clamp(W * 0.3, 1.8, 4.6);
  let y = y0;
  k.at(0, 0, bz, 0, () => { y = civ.podium(c, bw + 0.5, bd + 0.5, ph, y0, sw); });
  const nw = bw * 0.52, aw = (bw - nw) / 2 + 0.2, ad = bd * 0.8, az = bz - bd * 0.08, at = y + clamp((H - y) * 0.46, 3.3, 6.6), sz = az + ad / 2;
  const dw = clamp(nw * 0.3, MAN.doorW, 2.2), dh = clamp(H * 0.2, MAN.door, 3);
  // 가운데 채와 곁채 둘: 갈대 뼈대에 진흙을 바른 벽, 둥근 등 지붕
  const b = place(c, 0, bz, nw, bd, y, H - 0.1, { door: [0, dw, dh], turn: true, room: 3 }), sl = b.slope ?? 0, up = b.top - b.wall;
  for (const q of [-1, 1]) place(c, q * (nw / 2 + aw / 2 - 0.2), az, aw, ad, y, at, { turn: true, roof: 'small', room: 0.45 });
  // 살창: 곁채 지붕 위의 옆벽과 문 위의 앞벽에 낸다. 갈대 살 사이로 화톳불 빛이 샌다.
  const lattice = (a: number, y0w: number, hh: number, bars: number[]): void => {
    onLean(k, sl, -a - 0.16, a + 0.16, y0w - 0.16, y0w + hh + 0.16, 0.13, s.roof2);
    k.glowAs(GLOW.ember, () => onLean(k, sl, -a, a, y0w, y0w + hh, 0.145, EMBER, true));
    for (const v of bars) onLean(k, sl, a * v - 0.045, a * v + 0.045, y0w, y0w + hh, 0.16, s.roof);
  };
  k.stage(2, 1);
  const wy = at - y + 0.6, wh = clamp(b.wall - y - wy - 0.8, 0, 1.7);
  if (wh > 0.6) k.at(0, 0, bz, 0, () => { for (const f of faces(nw, bd)) if (f.side % 2) for (const u of bays(ad - 1, 2.2)) onFace(k, f, u + (az - bz) * (f.side === 1 ? -1 : 1), y, 0, () => k.piece(() => lattice(0.42, wy, wh, [-0.33, 0.33]))); });
  const gy = dh + 1.5, gh = clamp(b.wall - y - gy - 1, 0, 3.4), ga = clamp(nw * 0.17, 0.5, 1.4);
  if (gh > 0.9) k.at(0, y, fz, 0, () => k.piece(() => { lattice(ga, gy, gh, [-0.5, 0, 0.5]); for (const v of [0.33, 0.66]) onLean(k, sl, -ga, ga, gy + gh * v - 0.045, gy + gh * v + 0.045, 0.16, s.roof); }));
  // 앞 박공의 둥근 벽: 묶은 띠와 바람 구멍
  k.piece(() => {
    k.quad([-nw / 2 + 0.35, b.wall + 0.08, fz - 0.006], [nw / 2 - 0.35, b.wall + 0.08, fz - 0.006], [nw / 2 - 0.35, b.wall + 0.2, fz - 0.006], [-nw / 2 + 0.35, b.wall + 0.2, fz - 0.006], s.trim);
    halfMoon(k, nw * 0.17, up * 0.36, 0, b.wall + up * 0.2, fz - 0.006, NIGHT);
    for (const v of [-0.5, 0, 0.5]) k.quad([nw * 0.17 * v - 0.04, b.wall + up * 0.2, fz + 0.006], [nw * 0.17 * v + 0.04, b.wall + up * 0.2, fz + 0.006], [nw * 0.17 * v + 0.04, b.wall + up * 0.2 + up * 0.36 * Math.sqrt(1 - v * v) * 0.92, fz + 0.006], [nw * 0.17 * v - 0.04, b.wall + up * 0.2 + up * 0.36 * Math.sqrt(1 - v * v) * 0.92, fz + 0.006], s.roof2);
  });
  awning(c, 0, y0, fz + 0.3, dw + 1.4, Math.min(1.5, front * 0.45), dh + 0.6 + y - y0, STRAW, 0, false); // 문 위의 갈대 자리 차양
  k.spot('thin', 0, H - 0.05, bz, 2); // 둥근 지붕 꼭대기로 빠지는 화톳불 연기
  // 마당: 갈대 울과 문간, 불 그릇, 깃발, 살림
  const zy = D / 2 - 0.3, way = Math.max(sw + 0.8, W * 0.3), sx = W / 2 - 0.3, gx = way / 2 + 0.3;
  k.stage(2, 2);
  for (const q of [-1, 1]) { reedFence(c, [q * sx, zy], [q * (gx + 0.2), zy], y0, 1.2); reedFence(c, [q * sx, sz + 0.1], [q * sx, zy], y0, 1.2); }
  k.stage(1);
  for (const q of [-1, 1]) civ.column(c, q * gx, zy, y0, 2.9, 0.16);
  k.box(gx * 2 + 0.5, 0.16, 0.16, s.roof2, 0, y0 + 2.72, zy);
  drape(c, 0, y0 + 1.98, zy + 0.05, Math.min(1.2, way * 0.35), 0.72, 0, true);
  for (const q of [-1, 1]) {
    fire(c, q * (way / 2 - 0.25), y0, zy - Math.min(1.1, front * 0.4), clamp(front / 3.2, 0.5, 1));
    standard(c, q * (W / 2 - 1), y0, zy - 0.5, clamp(H * 0.56, 3.4, 9), Math.min(1.3, front * 0.5)); // 문명 깃발 둘: 화톳마루를 멀리서 알아보는 표시다
  }
  if (W > 9) {
    civ.clutter(c, nw / 2 + aw / 2 - 0.1, (sz + fz) / 2 + 0.25, y, 4);
    palm(c, -(nw / 2 + aw * 0.55), y0, fz + 0.25 + (front + 0.1) * 0.5, clamp(H * 0.36, 3.6, 5.2));
    k.stage(3, 3); bench(k, -(nw / 2 + aw / 2), y, (sz + fz) / 2 + 0.25, 1.4, 0, s.frame);
  }
}

/** 돌터: 흰 담 안의 큰 집. 뒤로 물러나며 세 층으로 오르고, 문 앞에는 붉은 기둥 넷이 받친 그늘이 선다. */
function hall1(c: Site): void {
  const { k, s, civ, w: W, d: D, h: H } = c, y0 = pad(c);
  const e = 0.22, t = clamp(W * 0.03, 0.3, 0.45), alley = clamp(W * 0.045, 0.25, 0.7), front = clamp(D * 0.3, 1.5, 4.4), porch = clamp(front * 0.5, 0.9, 2.3);
  const X = W / 2 - e - t / 2, zb = -D / 2 + e + t / 2, zf = D / 2 - e - t / 2, wh = clamp(H * 0.14, 1.5, 2.6);
  const bw = W - 2 * (e + t + alley), bd = D - 2 * (e + t) - 0.4 - front, bz = zb + t / 2 + 0.4 + bd / 2, fz = bz + bd / 2;
  const ph = clamp(H * 0.025, 0.25, 0.45), sw = clamp(W * 0.3, 1.8, 4.4);
  let y = y0;
  k.at(0, 0, bz + porch / 2, 0, () => { y = civ.podium(c, bw + 0.3, bd + porch + 0.3, ph, y0, sw); });
  // 세 층: 위층은 뒤로 물러나고, 층마다 가슴막이를 두른 지붕 마당이 생긴다. 맨 위에는 바람받이가 선다.
  const y1 = y + (H - y) * 0.4, y2 = y + (H - y) * 0.69, l1 = leanOf(c, bw, bd, y1 - y);
  const w2 = bw * 0.62, d2 = bd * 0.56, z2 = bz - (bd - l1 * 2 - d2) / 2 + 0.3, h2 = y2 - y1 - 0.2, l2 = leanOf(c, w2, d2, h2);
  const w3 = w2 * 0.6, d3 = d2 * 0.62, z3 = z2 - (d2 - l2 * 2 - d3) / 2 + 0.25;
  const dw = clamp(bw * 0.16, MAN.doorW, 2.2), dh = clamp((y1 - y) * 0.45, MAN.door, 3.4);
  k.stage(1);
  for (const q of [-1, 1]) for (const v of [-1, 1]) { // 위의 두 층을 받치는 안쪽 기둥
    k.frustum(0.4, 0.4, y2 - 0.05 - y, 0.34, 0.34, s.frame, q * (w3 / 2 - 0.25), y, z3 + v * (d3 / 2 - 0.25));
    k.frustum(0.36, 0.36, y1 + 0.15 - y, 0.3, 0.3, s.frame, q * (w2 / 2 - 0.3), y, z2 + v * (d2 / 2 - 0.3));
  }
  place(c, 0, bz, bw, bd, y, y1 + 0.9, { roof: 'under', inner: [w2, d2], door: [0, dw, dh], room: alley + t + e });
  place(c, 0, z2, w2, d2, y1 + 0.2, y2 + 0.9, { roof: 'under', inner: [w3, d3], gap: [0, 1.7, 2], room: 3 });
  place(c, 0, z3, w3, d3, y2 + 0.2, H, { roof: 'main', room: 3 });
  k.spot('thin', 0, H, z3, 2);
  drape(c, 0, y1 + 0.2 + h2 * 0.22, z2 + d2 / 2 - (l2 / h2) * (h2 * 0.22 + Math.min(2.2, h2 * 0.5)) + 0.03, Math.min(1.2, w2 * 0.2), Math.min(2.2, h2 * 0.5));
  // 그늘: 연꽃 봉오리 머리의 붉은 기둥 넷이 받친 짚자리 지붕
  const pwid = Math.min(bw * 0.6, 8.6), ch = clamp((y1 - y) * 0.62, 2.7, 4.6), r = clamp(ch / 14, 0.15, 0.3), cz = fz + porch - r - 0.15, n = pwid > 4.5 ? 4 : 2, my = y + ch + 0.26, mz0 = fz - 0.55, mz1 = cz + r + 0.3;
  k.stage(1);
  for (let i = 0; i < n; i++) civ.column(c, (i / (n - 1) - 0.5) * (pwid - r * 3), cz, y, ch, r);
  k.piece(() => { k.box(pwid, 0.26, r * 2.2, s.frame, 0, y + ch, cz); for (const q of [-1, 1]) k.box(r * 2, 0.26, cz - mz0, s.frame, q * (pwid / 2 - r * 1.5), y + ch, (cz + mz0) / 2); });
  k.stage(3, 0).piece(() => { for (const u of bays(pwid - 0.5, 1.2, 2)) k.box(0.14, 0.14, mz1 - mz0, s.frame, u, my, (mz0 + mz1) / 2); });
  k.stage(3, 1).piece(() => {
    k.box(pwid + 0.3, 0.07, mz1 - mz0 + 0.1, STRAW, 0, my + 0.14, (mz0 + mz1) / 2);
    for (const u of bays(pwid, 1, 2)) k.quad([u - 0.09, my + 0.216, mz1 + 0.05], [u + 0.09, my + 0.216, mz1 + 0.05], [u + 0.09, my + 0.216, mz0 - 0.05], [u - 0.09, my + 0.216, mz0 - 0.05], s.trim);
  });
  // 흰 담: 아래는 검게 칠하고 위에는 붉은 덮개를 얹는다. 앞 가운데에 위가 둥근 문기둥 둘
  const col = [DADO, s.wall, shade(s.wall, 0.025)], gw = clamp(W * 0.2, 1.8, 3.4), px = gw / 2 + 0.37;
  for (const q of [-1, 1]) { fenceWall(c, q * X, zb - t / 2, q * X, zf + t / 2, y0, wh, t, col, s.trim); fenceWall(c, q * (X - t / 2), zf, q * (px + 0.3), zf, y0, wh, t, col, s.trim); }
  fenceWall(c, -X + t / 2, zb, X - t / 2, zb, y0, wh, t, col, s.trim);
  for (const q of [-1, 1]) {
    const pz = Math.min(zf, D / 2 - 0.41);
    k.stage(1).frustum(0.74, 0.74, wh + 0.7, 0.6, 0.6, s.wall, q * px, y0, pz);
    k.stage(2, 1).piece(() => { k.box(0.78, wh * 0.32, 0.78, DADO, q * px, y0, pz).box(0.7, 0.14, 0.7, s.trim, q * px, y0 + wh + 0.7, pz); plate(k, merlon(0.3), 0.6, s.wall, q * px, y0 + wh + 0.84, pz); });
  }
  // 앞마당: 불 그릇과 깃발, 연못과 야자나무, 살림
  const zc = fz + porch + 0.15 + (front - porch - 0.15) / 2, ix = X - t / 2;
  for (const q of [-1, 1]) { fire(c, q * (px + 0.05), y0, zf - t / 2 - 0.55, clamp(front / 4.4, 0.5, 0.9)); standard(c, q * (ix - 0.55), y0, zf - t / 2 - 0.45, clamp(H * 0.42, 3, 8.5), W > 9 ? 1.2 : 0.9); }
  if (W > 9) {
    const pl = Math.min(2.6, bw * 0.2), pdp = Math.min(1.2, front - porch - 0.6), lx = -(sw / 2 + 0.9 + pl / 2);
    k.stage(0).piece(() => k.box(pl + 0.3, 0.26, pdp + 0.3, s.base, lx, y0, zc).box(pl, 0.03, pdp, WATER, lx, y0 + 0.25, zc));
    palm(c, lx - pl / 2 - 0.75, y0, zc + 0.1, clamp(H * 0.26, 3.6, 5));
    civ.clutter(c, sw / 2 + 1.6, zc, y0, 4);
  }
  // 첫째 지붕 마당의 불 그릇과 살림
  const ft = bd - l1 * 2 - d2 - 0.3, ty = y1 + 0.28, tz = fz - l1 - 0.3 - Math.max(0, ft - 0.3) / 2;
  if (ft > 1.3) { fire(c, 0, ty, tz, 0.9); if (W > 9) { civ.clutter(c, -w2 * 0.32, tz, ty, 2); k.stage(3, 3); matShade(c, w2 * 0.32, ty, tz, 2, Math.min(1.5, ft - 0.6), 2.1); } }
}

/** 큰길: 사다리꼴 탑문 둘 사이의 문으로 들어가면 기둥을 두른 안마당이 열리고, 그 뒤에 큰 집이 선다. 탑문 앞에는 긴 천을 단 깃대가 솟는다. */
function hall2(c: Site): void {
  const { k, s, civ, cloth, w: W, d: D, h: H } = c, y0 = pad(c);
  const ph = clamp(H * 0.03, 0.4, 0.7), run = Math.max(1, Math.round(ph / MAN.step)) * 0.3, pw = W - 0.5, pd = D - 0.45 - run, pz = -D / 2 + 0.2 + pd / 2, sw = clamp(W * 0.36, 2, 6);
  let y = y0;
  k.at(0, 0, pz, 0, () => { y = civ.podium(c, pw, pd, ph, y0, sw); });
  const zf = pz + pd / 2, fr = clamp(D * 0.065, 0.4, 0.9), pt = clamp(D * 0.26, 1.4, 3.6), pzc = zf - fr - pt / 2, zp = pzc - pt / 2;
  const gw = clamp(W * 0.17, 1.9, 3), tw = (pw - 0.5 - gw) / 2, tx = gw / 2 + tw / 2;
  const th = (H - y) * 0.8, ch = clamp(th * 0.05, 0.5, 0.95), bh = th - ch, lx = Math.min(bh * 0.06, tw * 0.17), lz = Math.min(bh * 0.05, pt * 0.17), slz = lz / bh;
  const hw = (yy: number): number => tw / 2 - (lx * yy) / bh, cols = [s.trim, s.accent, s.leaf], masts = tw > 3 ? [-0.24, 0.24] : [0];
  // 탑문: 안으로 기운 탑 둘. 모서리의 둥근 테(뼈대) → 세 켜의 몸 → 돌 띠와 연꽃 띠, 세로 색띠, 네모 줄 → 오목 처마
  for (const q of [-1, 1]) k.at(q * tx, 0, pzc, 0, () => {
    k.stage(1);
    for (const a of [-1, 1]) for (const v of [-1, 1]) k.beam([a * (tw / 2 - 0.1), y, v * (pt / 2 - 0.1)], [a * (tw / 2 - lx - 0.1), y + bh, v * (pt / 2 - lz - 0.1)], 0.3, s.frame);
    k.stage(2);
    for (let i = 0; i < 3; i++) k.frustum(tw - (lx * 2 * i) / 3, pt - (lz * 2 * i) / 3, bh / 3, tw - (lx * 2 * (i + 1)) / 3, pt - (lz * 2 * (i + 1)) / 3, [s.base, s.wall, shade(s.wall, 0.03)][i], 0, y + (bh * i) / 3, 0);
    const ring = (yy: number, hh: number, out: number, color: string): Kit => k.frustum(tw - (lx * 2 * yy) / bh + out * 2, pt - (lz * 2 * yy) / bh + out * 2, hh, tw - (lx * 2 * (yy + hh)) / bh + out * 2, pt - (lz * 2 * (yy + hh)) / bh + out * 2, color, 0, y + yy, 0);
    k.stage(2, 1);
    ring(bh / 3 - 0.08, 0.16, 0.05, s.frame);
    ring(bh - 0.92, 0.5, 0.03, s.roof);
    const ly = bh / 3 + 0.22, lh = clamp(bh * 0.035, 0.3, 0.6), fy = bh - 0.92;
    for (const v of [1, -1]) k.at(0, y, (v * pt) / 2, v > 0 ? 0 : Math.PI, () => k.piece(() => {
      for (let i = 1; i < 3; i++) { const yy = (bh * i) / 9; onLean(k, slz, -hw(yy) + 0.25, hw(yy) - 0.25, yy - 0.02, yy + 0.02, 0.013, shade(s.base, -0.1)); } // 아래 켜의 돌 이음새
      const lhalf = hw(ly + lh) - 0.35, m = Math.max(3, Math.round((lhalf * 2) / 0.6)), z0 = 0.014 - slz * ly, z1 = 0.014 - slz * (ly + lh);
      for (let i = 0; i < m; i++) { // 연꽃과 봉오리 띠
        const u = ((i + 0.5) / m - 0.5) * lhalf * 2, a = (lhalf / m) * 0.72;
        if (i % 2) k.tri([u - a * 0.6, ly, z0], [u + a * 0.6, ly, z0], [u, ly + lh, z1], s.leaf); else k.tri([u - a, ly + lh, z1], [u, ly, z0], [u + a, ly + lh, z1], s.accent);
      }
      const half = hw(fy + 0.5) - 0.3, n = Math.max(2, Math.round((half * 2) / 0.75)), cw = ((half * 2) / n) * 0.6;
      for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n - 0.5) * half * 2; onLean(k, slz, u - cw / 2, u + cw / 2, fy + 0.09, fy + 0.41, 0.045, cols[i % 3]); } // 붉은·푸른·초록 네모 줄
      const sy0 = ly + lh + 0.3, sy1 = fy - 0.3;
      if (v > 0) for (const mm of masts) onLean(k, slz, mm * tw - 0.3, mm * tw + 0.3, sy0, sy1, 0.012, shade(s.base, -0.07)); // 깃대가 서는 홈
      if (v < 0 || masts.length > 1) { onLean(k, slz, -0.22, -0.04, sy0, sy1, 0.014, s.trim); onLean(k, slz, 0.04, 0.22, sy0, sy1, 0.014, s.accent); } // 세로 색띠
    }));
    cornice(c, tw - lx * 2, pt - lz * 2, y + bh, ch, Math.min(clamp(tw * 0.05, 0.16, 0.4), lx), 2, 2);
    for (const mm of masts) { // 깃대: 돌 받침에 서서 탑문보다 높이 솟고, 긴 천을 단다
      const mx = mm * tw, mz = pt / 2 + Math.min(0.32, fr * 0.45), mh = H - y - 0.34, len = clamp(mh * 0.2, 1.2, 4.4), by = bh * 0.62, bz0 = pt / 2 - lz * 0.62 - 0.05;
      k.stage(3, 3).piece(() => {
        k.box(0.5, 0.4, 0.44, s.base, mx, y, mz).drum(0.06, 0.15, mh - 0.4, 6, WOOD, mx, y + 0.4, mz, false).cone(0.1, 0.34, 5, GOLD, mx, y + mh, mz);
        k.box(0.26, 0.18, mz - bz0, s.base, mx, y + by, (mz + bz0) / 2);
        k.cloth([mx + 0.07, y + mh - 0.12, mz], [0.5, 0, 0], [0, -len, 0], [cloth, s.trim, cloth], 'hang', 0.7, [0.86, 0.94]); // 탑문 위로 솟은 깃대의 긴 천
      });
    }
  });
  // 탑 사이의 문: 돌 문틀과 색 띠를 그린 인방, 오목 처마. 청록 문짝은 안으로 열어 둔다.
  const dw = Math.max(MAN.doorW, gw - 0.8), dh = clamp(th * 0.28, MAN.door + 0.3, 5.4), gt = pt * 0.62, jw = (gw - dw) / 2 + 0.4, gx = (yy: number): number => gw / 2 + (lx * yy) / bh, lw = dw * 0.48;
  k.at(0, 0, pzc, 0, () => {
    k.stage(1).piece(() => { for (const q of [-1, 1]) k.box(jw, dh, gt, s.base, q * (dw / 2 + jw / 2), y, 0); k.box(gx(dh + 0.9) * 2 + 0.3, 0.9, gt, s.base, 0, y + dh, 0); });
    k.stage(2, 1).piece(() => {
      for (const v of [1, -1]) k.at(0, y + dh, (v * gt) / 2, v > 0 ? 0 : Math.PI, () => {
        const a = gx(dh) - 0.06;
        k.quad([-a, 0.2, 0.014], [a, 0.2, 0.014], [a, 0.7, 0.014], [-a, 0.7, 0.014], s.trim);
        bays(a * 2 - 0.3, 0.7, 2).forEach((u, i) => k.quad([u - 0.13, 0.31, 0.026], [u + 0.13, 0.31, 0.026], [u + 0.13, 0.59, 0.026], [u - 0.13, 0.59, 0.026], i % 2 ? s.leaf : s.accent));
      });
    });
    cornice(c, gx(dh + 0.9) * 2 + 0.3, gt, y + dh + 0.9, 0.6, 0.18, 2, 1);
    k.stage(3, 0).piece(() => { for (const q of [-1, 1]) { k.box(0.1, dh * 0.96, lw, s.leaf, q * (dw / 2 - 0.06), y, -gt / 2 - lw / 2 + 0.08); for (const v of [0.25, 0.7]) k.box(0.13, 0.1, lw, BRONZE, q * (dw / 2 - 0.06), y + dh * v, -gt / 2 - lw / 2 + 0.08); } });
  });
  // 뒤채: 안으로 기운 돌벽과 오목 처마, 가운데를 높여 돌창살 창을 낸 지붕
  const back = pz - pd / 2 + 0.25, rd = clamp((zp - back) * 0.5, 1.4, 4.2), rz = back + rd / 2, zr = rz + rd / 2, cd = zp - zr, czc = (zp + zr) / 2;
  const rw = pw - 0.5, rtop = y + clamp((H - y) * 0.5, 4.2, 12.4), dwR = clamp(rw * 0.14, MAN.doorW, 2.2), dhR = clamp((rtop - y) * 0.36, MAN.door, 4.2);
  place(c, 0, rz, rw, rd, y, rtop, { door: [0, dwR, dhR], gap: [0, dwR + 0.8, 1], windows: [1, 2, 3], room: 0.5 });
  k.spot('thin', 0, rtop + 0.1, rz, 2.2); // 뒤채 지붕의 돌창살로 빠지는 연기. 앞에서도 탑문 너머로 보인다.
  // 안마당: 옆담과 봉오리 머리 기둥, 그 위의 그늘 지붕. 뒤채 문 앞에는 활짝 핀 머리의 높은 기둥 둘이 선다.
  const cwh = clamp((H - y) * 0.27, 3.2, 6.6), wt = clamp(W * 0.035, 0.35, 0.6), wx = rw / 2 - wt / 2, colH = cwh - 0.95, cr = clamp(colH / 13, 0.18, 0.46), cx = wx - wt / 2 - cr - 0.55;
  if (cd > 1.2) for (const q of [-1, 1]) {
    k.at(q * wx, 0, czc, 0, () => {
      lifts(c, wt, cd + 0.3, cwh - 0.5, y, [s.base, s.wall, shade(s.wall, 0.03)], 0.05);
      civ.course?.(c, wt, cd + 0.3, y, cwh - 0.5, 0.05, [q > 0 ? 1 : 3]);
      cornice(c, wt - 0.1, cd + 0.3, y + cwh - 0.5, 0.5, 0.12, 2, 2, false);
    });
    if (cd < 1.8) continue;
    const nc = Math.max(1, Math.round((cd - 0.4) / (cr * 4.2)));
    k.stage(1);
    for (const u of bays(cd - 0.4, (cd - 0.4) / nc)) papyrus(c, q * cx, czc + u, y, colH, cr, false);
    k.box(cr * 2.1, 0.45, cd, s.base, q * cx, y + colH, czc);
    k.stage(3, 1).box(wx - wt / 2 - cx + cr * 1.2 + 0.1, 0.14, cd, s.roof, (q * (wx - wt / 2 + 0.1 + cx - cr * 1.2)) / 2, y + colH + 0.45, czc);
  }
  if (cd > 2.6) {
    const r2 = cr * 1.12, h2 = Math.min(colH * 1.22, rtop - y - 1.8), px = dwR / 2 + r2 + 0.5, pzz = zr + r2 + 0.45;
    k.stage(1);
    for (const q of [-1, 1]) papyrus(c, q * px, pzz, y, h2, r2, true);
    k.box(px * 2 + r2 * 2.2, 0.5, r2 * 2.1, s.base, 0, y + h2, pzz);
    k.at(0, 0, pzz, 0, () => cornice(c, px * 2 + r2 * 2.2, r2 * 2.1, y + h2 + 0.5, 0.45, 0.14, 2, 2));
  }
  // 안마당 가운데의 화톳불 단
  if (cd > 1.4) { const a = clamp(cd * 0.36, 0.5, 1.5), az = czc + (cd > 2.6 ? 0.35 : 0); k.stage(0).box(a, 0.3, a, s.base, 0, y, az).box(a * 0.72, 0.3, a * 0.72, s.pave, 0, y + 0.3, az); fire(c, 0, y + 0.6, az, clamp(cd * 0.3, 0.6, 1.2)); }
  // 계단 발치의 놋쇠 등잔
  if (W > 9) for (const q of [-1, 1]) { const ex = q * (sw / 2 + 0.8), ez = D / 2 - 0.25 - run * 0.5; k.stage(3, 3).piece(() => k.box(0.5, 0.9, 0.5, s.base, ex, y0, ez).drum(0.05, 0.08, 0.8, 6, BRONZE, ex, y0 + 0.9, ez, false).lamp(ex, y0 + 1.7, ez, 1.5, BRONZE)); }
}

/** 성벽 한 칸. 첫불은 갈대 묶음을 세워 엮은 울, 돌터부터는 물결처럼 들고 나는 벽돌 벽에 위가 둥근 총안을 올린다. 물결은 칸의 양 끝에서 가운데로 돌아와 옆 칸과 이어진다. */
function wall(c: Site): void {
  const { k, s, era, level, w: L, d: T, h: H } = c;
  if (era === 0) { // 진흙 둑 → 버팀대와 가로 묶음 → 세워 엮은 갈대 묶음 → 묶은 띠와 디딤널
    const n = Math.max(6, Math.round(L / 0.55)), sw = L / n, bank = Math.min(0.9, H * 0.28), z = T * 0.12;
    k.stage(0).frustum(L, T, bank, L, T * 0.5, shade(s.base, -0.05), 0, 0, 0);
    k.stage(1);
    for (const u of bays(L, 2.8, 2)) k.beam([u, 0.1, -T * 0.4], [u, H * 0.62, z - 0.12], 0.16, s.frame);
    k.box(L, 0.14, 0.14, s.roof2, 0, H * 0.3, z - sw / 2 - 0.04).box(L, 0.14, 0.14, s.roof2, 0, H * 0.64, z - sw / 2 - 0.04);
    k.stage(2);
    for (let g = 0; g < 3; g++) k.piece(() => {
      for (let i = Math.round((n * g) / 3); i < Math.round((n * (g + 1)) / 3); i++) {
        const x = (i + 0.5) * sw - L / 2, hh = H - 0.34 - ((i * 7) % 3) * 0.09, tone = i % 2 ? s.roof : shade(s.roof, -0.05);
        k.frustum(sw * 0.94, sw * 0.94, hh - 0.1, sw * 0.74, sw * 0.74, tone, x, 0.1, z).frustum(sw * 0.74, sw * 0.74, 0.32, sw * 0.98, sw * 0.98, s.roof2, x, hh, z);
      }
    });
    k.stage(3, 2).box(L, 0.09, sw + 0.06, s.trim, 0, H * 0.36, z).box(L, 0.09, sw + 0.06, s.trim, 0, H * 0.7, z).box(L, 0.1, T * 0.34, WOOD, 0, H * 0.4, -T * 0.25);
    return;
  }
  const white = era === 1, walk = H - guardH(c) - 0.12, hb = walk - 0.3, tb = T * 0.5, lean = Math.min(0.1, tb * 0.08), tt = tb / 2 - lean, A = (T - tb) / 2 - 0.07, N = 8;
  const off = (x: number): number => A * Math.sin((x / L) * TAU), xs = Array.from({ length: N + 1 }, (_, i) => (i / N - 0.5) * L);
  /** 물결을 따라가는 띠: 높이 y0~y1, 벽 가운데에서 면까지의 거리는 아래 h0, 위 h1. lid면 윗면을, ends면 칸 끝의 마구리를 막는다. dz만큼 밖으로 옮긴다. */
  const ribbon = (y0: number, y1: number, h0: number, h1: number, color: string, lid = false, ends = true, dz = 0): void => {
    const v: number[] = [];
    for (let i = 0; i < N; i++) {
      const xa = xs[i], xb = xs[i + 1], a = off(xa) + dz, b = off(xb) + dz;
      v.push(xa, y0, a + h0, xb, y0, b + h0, xb, y1, b + h1, xa, y0, a + h0, xb, y1, b + h1, xa, y1, a + h1);
      v.push(xb, y0, b - h0, xa, y0, a - h0, xa, y1, a - h1, xb, y0, b - h0, xa, y1, a - h1, xb, y1, b - h1);
      if (lid) v.push(xa, y1, a + h1, xb, y1, b + h1, xb, y1, b - h1, xa, y1, a + h1, xb, y1, b - h1, xa, y1, a - h1);
    }
    if (ends) { const x = L / 2; v.push(x, y0, dz + h0, x, y0, dz - h0, x, y1, dz - h1, x, y0, dz + h0, x, y1, dz - h1, x, y1, dz + h1, -x, y0, dz - h0, -x, y0, dz + h0, -x, y1, dz + h1, -x, y0, dz - h0, -x, y1, dz + h1, -x, y1, dz - h1); }
    mesh(k, v, color);
  };
  const col = white ? [shade(s.wall, -0.035), s.wall, shade(s.wall, 0.025)] : [s.base, s.wall, shade(s.wall, 0.03)], at = (yy: number): number => tb / 2 - (lean * (yy - 0.3)) / hb;
  k.stage(0).box(L, 0.3, T, shade(s.base, -0.08), 0, 0, 0); // 곧은 기초 위에서 벽이 물결친다
  k.stage(1);
  for (const q of [-1, 1]) k.frustum(0.34, tb + 0.26, hb, 0.34, tb - lean * 2 + 0.2, white ? shade(s.wall, -0.05) : s.frame, q * (L / 2 - 0.17), 0.3, 0); // 칸의 양 끝에 서는 버팀기둥(옆 칸의 것과 맞붙는다)
  k.stage(2);
  for (let i = 0; i < 3; i++) ribbon(0.3 + (hb * i) / 3, 0.3 + (hb * (i + 1)) / 3, tb / 2 - (lean * i) / 3, tb / 2 - (lean * (i + 1)) / 3, col[i], false, false); // 마구리는 버팀기둥이 막는다
  const stripe = (y0: number, y1: number, color: string, out = 0.03): void => ribbon(y0, y1, at(y0) + out, at(y1) + out, color, false, false);
  k.stage(2, 1);
  if (white) {
    const dado = clamp(hb * 0.2, 0.3, 0.7);
    stripe(0.3, 0.3 + dado, DADO); stripe(walk - 0.52, walk - 0.3, s.trim); if (level > 1) stripe(walk - 0.68, walk - 0.58, s.accent);
    for (const v of [0.36, 0.7]) { const yy = 0.3 + dado + (walk - 0.82 - dado) * v; stripe(yy - 0.025, yy + 0.025, shade(s.wall, -0.09), 0.013); } // 흰 칠 아래로 비치는 벽돌 켜
  } else {
    for (const v of [0.34, 0.68]) { const yy = 0.3 + (hb / 3 - 0.07) * v; stripe(yy - 0.02, yy + 0.02, shade(s.base, -0.1), 0.013); } // 아래 켜의 돌 이음새
    k.piece(() => { // 물결의 마루와 골마다 세로 색띠
      const y0 = 0.3 + hb / 3 + 0.3, y1 = walk - 0.86, v: number[][] = [[], []];
      if (y1 - y0 > 0.5) for (const i of [N / 4, (N * 3) / 4]) for (const f of [1, -1]) for (const g of [0, 1]) {
        const j = i - 1 + g, xa = g ? xs[i] + 0.05 : xs[i] - 0.21, xb = xa + 0.16, zz = (x: number): number => off(xs[j]) + ((off(xs[j + 1]) - off(xs[j])) * (x - xs[j])) / (xs[j + 1] - xs[j]);
        const a0 = f * (at(y0) + 0.014), a1 = f * (at(y1) + 0.014), into = v[f > 0 ? g : 1 - g];
        if (f > 0) into.push(xa, y0, zz(xa) + a0, xb, y0, zz(xb) + a0, xb, y1, zz(xb) + a1, xa, y0, zz(xa) + a0, xb, y1, zz(xb) + a1, xa, y1, zz(xa) + a1);
        else into.push(xb, y0, zz(xb) + a0, xa, y0, zz(xa) + a0, xa, y1, zz(xa) + a1, xb, y0, zz(xb) + a0, xa, y1, zz(xa) + a1, xb, y1, zz(xb) + a1);
      }
      v.forEach((vv, i) => { if (vv.length) mesh(k, vv, i ? s.accent : s.trim); });
    });
    stripe(0.3 + hb / 3 - 0.07, 0.3 + hb / 3 + 0.07, s.frame, 0.04); stripe(walk - 0.62, walk - 0.2, s.roof);
    k.piece(() => { // 물결의 마디마다 붉은·푸른·초록 네모
      const cols = [s.trim, s.accent, s.leaf], v: number[][] = [[], [], []], y0 = walk - 0.55, y1 = walk - 0.27;
      for (let i = 0; i < N; i++) for (const f of [1, -1]) for (const p of [0.3, 0.7]) {
        const xm = xs[i] + (xs[i + 1] - xs[i]) * p, zm = off(xs[i]) + (off(xs[i + 1]) - off(xs[i])) * p, dx = 0.14, dzs = ((off(xs[i + 1]) - off(xs[i])) / (xs[i + 1] - xs[i])) * dx, o = f * (at(y0) + 0.045), into = v[(i * 2 + (p > 0.5 ? 1 : 0)) % 3];
        if (f > 0) into.push(xm - dx, y0, zm - dzs + o, xm + dx, y0, zm + dzs + o, xm + dx, y1, zm + dzs + o, xm - dx, y0, zm - dzs + o, xm + dx, y1, zm + dzs + o, xm - dx, y1, zm - dzs + o);
        else into.push(xm + dx, y0, zm + dzs + o, xm - dx, y0, zm - dzs + o, xm - dx, y1, zm - dzs + o, xm + dx, y0, zm + dzs + o, xm - dx, y1, zm - dzs + o, xm + dx, y1, zm + dzs + o);
      }
      v.forEach((vv, i) => mesh(k, vv, cols[i]));
    });
    if (level > 1) stripe(walk - 0.82, walk - 0.72, s.trim);
  }
  k.stage(3, 1); ribbon(walk, walk + 0.12, tt + 0.1, tt + 0.1, s.pave, true); // 걷는 바닥
  // 가슴막이: 바깥쪽(+z)을 따라 물결치는 낮은 벽과 위가 둥근 총안
  const md = Math.min(0.36, tt + 0.1), pz = tt + 0.1 - md / 2, py = walk + 0.12, nm = Math.max(1, Math.round(L / 1.9)), a = (L / nm) * 0.29;
  k.stage(3, 2).piece(() => {
    ribbon(py, py + 1, md / 2, md / 2, s.wall, true, true, pz);
    if (!white) ribbon(py + 0.7, py + 0.84, md / 2 + 0.02, md / 2 + 0.02, s.trim, false, false, pz);
    for (let i = 0; i < nm; i++) { const x = ((i + 0.5) / nm - 0.5) * L; plate(k, merlon(a), md, s.wall, x, py + 1, off(x) + pz, -Math.atan(((A * TAU) / L) * Math.cos((x / L) * TAU))); }
  });
  if (level > 2) fire(c, L * 0.25, py, off(L * 0.25) - 0.18, 0.8); // 3등급: 벽 위의 불 그릇
}

/** 곳간: 끝이 둥근 고깔 창고 셋. 앞의 계단으로 디딤 마루에 올라 위쪽 구멍에 곡식을 붓고, 아래의 작은 문으로 꺼낸다. */
function storehouse(c: Site): void {
  const { k, s, civ, era, level, w: W, d: D, h: H } = c, y0 = pad(c), white = era === 1;
  const r = clamp((W - 0.9) / 6.2, 0.45, D * 0.24), gap = r * 2.06, zs = -D / 2 + 0.4 + r, hs = H - y0 - 0.04;
  const rad = (f: number): number => r * (f < 0.34 ? 1 - 0.03 * (f / 0.34) : f < 0.64 ? 0.97 - 0.17 * ((f - 0.34) / 0.3) : 0.8 - 0.3 * ((f - 0.64) / 0.22));
  const wy = y0 + clamp(H * 0.42, 1.6, 3.2), zw = zs + r * 0.8, wd = clamp(D * 0.14, 0.6, 1.1), zd = zw + wd, hf = Math.min(0.7, (wy - y0 + 1.35) / hs), dl = gap * 2 + r * 1.3;
  const tones = white ? [shade(s.wall, -0.035), s.wall, shade(s.wall, 0.025)] : [s.base, s.wall, shade(s.wall, 0.03)], bandC = era === 0 ? s.roof2 : s.trim;
  for (const i of [-1, 0, 1]) {
    const x = i * gap, hy = y0 + hs * hf, hr = rad(hf), hw = Math.min(0.62, hr * 0.9);
    k.stage(1).drum(0.07, 0.1, hs * 0.92, 5, s.frame, x, y0, zs, false); // 흙을 쌓아 올리는 가운데 장대
    k.stage(2).drum(rad(0.34), r, hs * 0.34, 10, tones[0], x, y0, zs, false).drum(rad(0.64), rad(0.34), hs * 0.3, 10, tones[1], x, y0 + hs * 0.34, zs, false).drum(rad(0.86), rad(0.64), hs * 0.22, 10, tones[2], x, y0 + hs * 0.64, zs, false);
    k.stage(2, 1).piece(() => {
      if (era > 0) k.drum(r + 0.025, r + 0.03, clamp(hs * 0.07, 0.3, 0.55), 10, white ? DADO : s.frame, x, y0, zs, false);
      k.drum(rad(0.34) + 0.03, rad(0.34) + 0.03, 0.12, 10, bandC, x, y0 + hs * 0.34 - 0.06, zs, false).drum(rad(0.64) + 0.03, rad(0.64) + 0.03, 0.12, 10, era === 2 ? s.accent : bandC, x, y0 + hs * 0.64 - 0.06, zs, false);
      if (i || era === 0) k.box(0.62, 0.66, 0.16, s.frame, x, y0 + 0.2, zs + r - 0.02).box(0.46, 0.5, 0.06, s.leaf, x, y0 + 0.28, zs + r + 0.06); // 곡식을 꺼내는 작은 문
    });
    k.stage(3, 1).dome(rad(0.86), tones[2], x, y0 + hs * 0.86, zs, (hs * 0.14) / rad(0.86), 10, 3);
    k.stage(3, 2).piece(() => k.box(hw + 0.16, hw + 0.16, 0.2, s.frame, x, hy - 0.08, zs + hr - 0.02).box(hw, hw, 0.06, NIGHT, x, hy, zs + hr + 0.06).box(hw * 0.5, hw, 0.05, s.leaf, x + hw * 0.3, hy, zs + hr + 0.1)); // 곡식을 붓는 위쪽 구멍과 밀어 둔 덮개
  }
  const sw = clamp(W * 0.18, 1, 1.5), x0 = sw / 2 + 0.24, x1 = dl / 2;
  if (era === 0) { // 갈대 기둥으로 받친 디딤널과 사다리
    k.stage(1);
    for (const q of [-1, 1]) for (const u of [gap * 0.5, gap + r * 0.5]) civ.column(c, q * u, zd - 0.12, y0, wy - y0 - 0.1, 0.11);
    k.stage(3, 0).box(dl, 0.1, wd, WOOD, 0, wy - 0.1, zw + wd / 2);
    k.stage(3, 2); ladder(k, [0, y0, zd + Math.min(1.1, D / 2 - 0.3 - zd)], [0, wy + 0.5, zd + 0.02], s.frame);
  } else { // 벽돌 계단과 버팀기둥, 디딤 마루와 낮은 가슴막이
    const rise = wy - y0, n = Math.max(3, Math.round(rise / 0.22)), run = Math.min(n * 0.28, D / 2 - 0.25 - zd);
    k.stage(1).flight(sw, rise, run, n, s.pave, 0, y0, zd);
    k.piece(() => { for (const q of [-1, 1]) k.beam([q * (sw / 2 + 0.11), wy + 0.12, zd - 0.05], [q * (sw / 2 + 0.11), y0 + 0.12, zd + run - 0.1], 0.22, tones[1]); });
    k.piece(() => { for (const q of [-1, 1]) for (const u of [gap * 0.5, gap + r * 0.45]) k.frustum(0.5, wd - 0.1, rise - 0.2, 0.42, wd - 0.16, tones[0], q * u, y0, zw + wd / 2); });
    k.stage(3, 0).box(dl, 0.2, wd, s.pave, 0, wy - 0.2, zw + wd / 2);
    k.stage(3, 2).piece(() => { for (const q of [-1, 1]) { k.box(x1 - x0, 0.5, 0.16, tones[1], (q * (x0 + x1)) / 2, wy, zd - 0.08); if (!white) k.box(x1 - x0 + 0.02, 0.1, 0.18, s.trim, (q * (x0 + x1)) / 2, wy + 0.3, zd - 0.08); } });
  }
  // 마당: 양옆의 낮은 담, 곡식 자루와 살림. 등급이 오르면 그늘막과 작은 독, 진영 색 천이 는다.
  const yx = W / 2 - 0.4, yz = D / 2 - 0.5, px = (x1 + sw / 2) / 2 + 0.2, pz = zd + Math.min(1.4, (D / 2 - zd) * 0.5);
  if (era === 0) { k.stage(2, 2); for (const q of [-1, 1]) reedFence(c, [q * yx, zs], [q * yx, yz], y0, 1); }
  else for (const q of [-1, 1]) fenceWall(c, q * yx, zs, q * yx, yz, y0, 1.05, 0.3, white ? [DADO, s.wall, shade(s.wall, 0.025)] : tones, white ? s.trim : s.frame);
  k.stage(3, 3);
  sack(k, -px - 0.3, y0, pz, 1.1); sack(k, -px + 0.32, y0, pz + 0.15, 1, '#c8ab74'); sack(k, -px, y0 + 0.4, pz + 0.06, 0.9);
  if (W > 5) civ.clutter(c, px - 0.3, pz, y0, 1 + level);
  if (W > 5) { stack(k, 'stone', -px, y0, D / 2 - 0.62, 3, level > 1 ? 3 : 2); if (level < 3) logs(k, px + 0.1, y0, D / 2 - 0.72, 1.6, 3, 0, WOOD); } // 앞마당의 자재 더미
  if (level > 1) drape(c, -(x0 + x1) / 2, wy - (era === 0 ? 1.04 : 0.5), zd + 0.01, Math.min(1.1, x1 - x0 - 0.3), 0.92, 0, era === 0);
  if (level > 1 && W > 5) { k.stage(3, 3); matShade(c, -px, y0, D / 2 - 1.15, 1.8, 1.2, 2.1); bench(k, -px, y0, D / 2 - 1.15, 1.2, 0, s.frame); }
  if (level > 2 && W > 5) for (const u of [0, 1]) k.stage(3, 3).piece(() => k.drum(0.3, 0.42, 1, 8, tones[1], px - 0.2 + u * 0.95, y0, D / 2 - 0.85, false).dome(0.3, tones[2], px - 0.2 + u * 0.95, y0 + 1, D / 2 - 0.85, 0.8, 8, 2));
}

const special: Civ['special'] = { hall: c => [hall0, hall1, hall2][c.era](c), wall, storehouse };

/** 이집트의 건물 부품과 이 문명만의 건물 */
export const egypt: Civ = { ...parts, special };
