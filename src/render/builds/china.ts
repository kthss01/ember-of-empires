import { GLOW } from '../kit';
import { BAKED, BRICK, eaves, jar, layers, parts, pent, porch, thatchHip, WICKER } from './chinaParts';
import { anvil, bays, BRONZE, clamp, DARK, door, drape, faces, fire, frame, guardH, IRON, joints, lifts, LOG, logs, MAN, mesh, NIGHT, onFace, pad, place, PLANK, rail, reach, ROCK, sack, shade, standard, trough } from './common';
import { sizeOf } from './sizes';
import type { Civ, Site } from './types';

// 중국의 건물. 벽, 지붕, 기둥 같은 부품은 chinaParts.ts에 있고, 여기에는 중국만의 모습으로 그리는 건물을 둔다.
// 모습의 기준은 문명 설계 글(docs/08-civilizations.md) "5. 중국"의 건물 표이다.
// 화톳마루: 첫불은 큰 움집, 돌터는 다진 흙단 위의 다섯 칸 전각, 큰길은 두 층 단 위의 전각과 앞마당 양쪽의 문루 한 쌍.
// 밑변은 그대로이고 시대마다 높이만 자란다. 치수는 모두 w, d, h에서 얻는다.
// 화톳불은 꺼지지 않는다: 문과 창, 지붕의 틈으로 새는 빛은 낮에도 숨 쉬듯 일렁이고(GLOW.ember), 꼭대기에서는 가는 연기가 오른다.

const EMBER = '#ffb45e';

/**
 * 첫불: 큰 움집. 흙 둔덕 위의 낮은 진흙 벽에서 가파른 이엉이 두 겹으로 오른다. 겹 사이의 낮은 벽으로 화톳불 빛이 새고,
 * 마루 위에 줄지은 연기 구멍 덮개에서 연기가 난다. 살림집과 같은 맞배 지붕의 드나드는 길이 앞으로 나온다.
 */
function hall0(c: Site): void {
  const { k, s, civ, w: W, d: D, h: H } = c, y0 = pad(c, s.pave, 0.12);
  const front = clamp(D * 0.22, 1, 3), bw = W - 1.6, bd = D - front - 1, cz = -front / 2, e = 0.4;
  const bank = clamp(H * 0.035, 0.3, 0.5), wh = clamp(H * 0.14, 1.3, 1.9), y = y0 + bank, ye = y + wh - 0.12;
  const T = H - 0.75, R = T - ye, band = clamp(R * 0.12, 0.9, 1.4), R1 = (R - band) * 0.44, R2 = R - band - R1 + 0.2;
  const X0 = bw / 2 + e, Z0 = bd / 2 + e, run = Math.min(Z0 * 0.52, R1 / 1.45), X1 = X0 - run, Z1 = Z0 - run, y1 = ye + R1, y2 = y1 + band;
  const Xb = X1 - 0.12, Zb = Z1 - 0.12, X2 = Xb + 0.65, Z2 = Zb + 0.65, rl = Math.max(0.5, X2 - Z2), log = shade(s.frame, 0.07); // 겹 사이 벽의 반 너비, 위 겹 처마의 반 너비, 마루의 반 길이
  const pd = Math.min(1.5, front - 1.3), dw = clamp(bw * 0.17, MAN.doorW, 2.4);
  /** 이엉 한 겹: 처마(X, Z)에서 위(x1, z1)까지 오른다. 아래쪽에 두꺼운 겹이 한 번 더 덮인다. */
  const tier = (X: number, Z: number, yy: number, up: number, x1: number, z1: number): void => {
    const fx = (f: number): number => (x1 + (X - x1) * f) * 2, fz = (f: number): number => (z1 + (Z - z1) * f) * 2;
    k.frustum(fx(1), fz(1), up * 0.52, fx(0.6), fz(0.6), s.roof2, 0, yy).frustum(fx(0.68), fz(0.68), up * 0.64, fx(0), fz(0), s.roof, 0, yy + up * 0.36);
  };
  k.at(0, 0, cz, 0, () => {
    k.stage(0).slab(bw + 0.7, bank, bd + 0.7, 0.5, shade(s.base, -0.06), 0, y0, 0, 0.12); // 파낸 흙으로 두른 둔덕
    // 뼈대: 둘러 박은 기둥과 도리, 지붕 두 겹을 받치는 안쪽의 굵은 통나무 넷과 위쪽의 테
    frame(c, bw, bd, wh, y, s.frame, { t: 0.26, out: 0.05 });
    for (const v of [-1, 1]) for (const u of bays(bw - 1.4, 1.8)) if (v < 0 || Math.abs(u) > dw / 2 + 0.45) k.frustum(0.25, 0.25, wh, 0.22, 0.22, s.frame, u, y, v * (bd / 2 - 0.08));
    for (const q of [-1, 1]) for (const u of bays(bd - 1.4, 1.8)) k.frustum(0.25, 0.25, wh, 0.22, 0.22, s.frame, q * (bw / 2 - 0.08), y, u);
    for (const q of [-1, 1]) for (const v of [-1, 1]) k.drum(0.2, 0.27, y2 - y0 - 0.1, 6, log, q * (Xb - 0.24), y0, v * (Zb - 0.24), false);
    for (const yy of [y1 - 0.14, y2 - 0.34]) k.piece(() => { for (const v of [-1, 1]) k.box(Xb * 2 + 0.18, 0.18, 0.18, s.frame, 0, yy, v * Zb).box(0.18, 0.18, Zb * 2 - 0.18, s.frame, v * Xb, yy, 0); });
    for (const f of faces(Xb * 2, Zb * 2)) for (const u of bays(f.len - 0.3, 1.25)) onFace(k, f, u, y1, -0.02, () => k.box(0.15, band - 0.2, 0.15, s.frame));
    // 벽: 나뭇가지를 엮어 진흙을 바르고 불에 구운 낮은 벽. 겹 사이의 벽에는 검은 세모 줄을 그리고 틈으로 불빛이 샌다.
    lifts(c, bw, bd, wh, y, [shade(s.wall, -0.05), s.wall], 0.05, 2);
    k.stage(2).box(Xb * 2 - 0.12, band - 0.12, Zb * 2 - 0.12, shade(s.wall, -0.03), 0, y1);
    k.stage(2, 1);
    for (const f of faces(Xb * 2 - 0.12, Zb * 2 - 0.12)) onFace(k, f, 0, y1, 0.012, () => {
      const v: number[] = [], n = Math.max(2, Math.round(f.len / 0.62)), a = f.len / n / 2 - 0.04;
      for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n - 0.5) * f.len; v.push(u - a, 0.1, 0, u + a, 0.1, 0, u, 0.1 + band * 0.3, 0); }
      mesh(k, v, s.trim);
      k.glowAs(GLOW.ember, () => { for (const u of bays(f.len - 0.3, 2.5)) k.quad([u - 0.36, band * 0.54, 0], [u + 0.36, band * 0.54, 0], [u + 0.36, band * 0.54 + 0.2, 0], [u - 0.36, band * 0.54 + 0.2, 0], EMBER, true); });
    });
    // 지붕: 서까래 장대 → 이엉 아래 겹과 위 겹 → 마루를 덮은 짚단과 연기 구멍의 덮개
    k.stage(3, 0).box(X0 * 2 - 0.1, 0.08, Z0 * 2 - 0.1, s.roof2, 0, ye - 0.05).box(X2 * 2 - 0.1, 0.08, Z2 * 2 - 0.1, s.roof2, 0, y2 - 0.27);
    for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * X0 * 0.99, ye + 0.02, v * Z0 * 0.99], [q * X1, y1 - 0.04, v * Z1], 0.13, s.frame).beam([q * X2 * 0.99, y2 - 0.18, v * Z2 * 0.99], [q * rl, T - 0.06, 0], 0.13, s.frame);
    for (const f of faces(Xb * 2, Zb * 2)) for (const u of bays(f.len - 0.4, 1.25)) onFace(k, f, u, y2 - 0.37, 0, () => k.box(0.12, 0.1, 0.62, s.frame, 0, 0, 0.22)); // 위 겹 처마 밑으로 내민 서까래 끝
    k.stage(3, 1); tier(X0, Z0, ye, R1, X1, Z1); tier(X2, Z2, y2 - 0.2, R2, rl, 0);
    k.stage(3, 2).box(rl * 2 + 0.5, 0.24, 0.42, s.roof2, 0, T - 0.1);
    for (const u of bays(rl * 2, 1.7, 2)) k.piece(() => { for (const q of [-1, 1]) k.box(0.08, 0.3, 0.5, s.frame, u + q * 0.4, T + 0.06, 0); k.frustum(1.1, 0.9, 0.42, 1.1, 0, shade(s.roof2, -0.05), u, T + 0.3, 0); });
    k.glowAs(GLOW.ember, () => porch(c, 0, y0, bd / 2 - 1.3, bd / 2 + pd, dw, MAN.door + 0.2, true)); // 드나드는 길: 안의 화톳불 빛이 비친다
  });
  k.spot('thin', 0, H - 0.1, cz, 2); // 연기 구멍으로 빠지는 화톳불 연기
  // 마당: 문 양쪽의 큰 항아리와 불 그릇, 깃발, 엮은 울, 살림
  const zy = D / 2 - 0.55, zp = cz + bd / 2 + pd;
  for (const q of [-1, 1]) {
    fire(c, q * (dw / 2 + 2.2), y0, zy - 0.2, clamp(front / 2.8, 0.5, 1.1));
    standard(c, q * (W / 2 - 1), y0, zy, clamp(H * 0.56, 3.4, 9), Math.min(1.3, front * 0.5)); // 문명 깃발 둘: 화톳마루를 멀리서 알아보는 표시다
    civ.fence?.(c, q * (W / 2 - 0.3), zy + 0.25, q * (dw / 2 + 3), zy + 0.25, y0, 1.1);
    k.stage(3, 3); jar(c, q * (dw / 2 + 1.05), y0, zp + 0.35, 2.6);
  }
  if (W > 9) { k.stage(3, 3); logs(k, -W * 0.3, y0, zy - 1.2, 2, 5); civ.clutter(c, W * 0.27, zy - 1, y0, 4); }
}

/**
 * 앞에 기둥 줄을 세운 전각 한 층. 몸(bw × (depth - por))은 뒤로 물러나고, 앞 기둥 줄까지를 위층 둘레의 낮은 지붕 하나로 덮는다.
 * z는 지붕 덮인 자리의 가운데, inner는 위층의 너비와 깊이, cols는 앞 기둥의 수, every는 기와등의 간격. 문과 창으로 화톳불 빛이 샌다.
 */
function floorHall(c: Site, z: number, bw: number, depth: number, por: number, y: number, wall: number, up: number, inner: [number, number], room: number, cols: number, every = 0.62): void {
  const { k, s, civ } = c, fz = z + depth / 2 - 0.3;
  k.glowAs(GLOW.ember, () => place(c, 0, z - por / 2, bw, depth - por, y, y + wall, { door: [0, 1.8, Math.min(2.6, wall - 1)], roof: 'none', floors: 1, room }));
  k.stage(1);
  for (let i = 0; i < cols; i++) civ.column(c, (i / (cols - 1) - 0.5) * (bw - 0.5), fz, y, wall - 0.22, 0.2);
  k.piece(() => { k.box(bw, 0.22, 0.3, s.frame, 0, y + wall - 0.22, fz); for (const q of [-1, 1]) k.box(0.26, 0.22, por - 0.45, s.frame, q * (bw / 2 - 0.13), y + wall - 0.22, fz - por / 2 + 0.08); });
  k.at(0, 0, z, 0, () => eaves(c, bw, depth, y + wall, up, reach(c, 0.7, y + wall, room), inner[0], inner[1], 3, every));
}

/**
 * 돌터: 겹겹이 다진 흙단 위의 다섯 칸 전각. 아래 단에는 붉은 기둥의 회랑이 흙 대를 두르고, 대 위에 앞 기둥 줄을 세운 다섯 칸 전각과 세 칸 위층이 선다.
 * 맞배지붕의 곧은 용마루 위로 연기 다락이 솟아 화톳불 연기를 낸다.
 */
function hall1(c: Site): void {
  const { k, s, civ, w: W, d: D, h: H } = c, y0 = pad(c);
  const t1 = clamp(H * 0.12, 1, 2.2), run = Math.round(t1 / MAN.step) * 0.28, pw = W - 0.6, pd = D - 0.6 - run, pz = -D / 2 + 0.3 + pd / 2, sw = clamp(W * 0.3, 2, 5);
  let y = y0;
  k.at(0, 0, pz, 0, () => { y = civ.podium(c, pw, pd, t1, y0, sw); });
  // 흙 대와 그 둘레의 회랑: 기둥과 도리, 대에 기댄 낮은 기와지붕
  const g = clamp(pd * 0.19, 1.2, 2), cw = pw - g * 2, cd = pd - g * 2, ch = clamp(H * 0.245, 2.8, 4.4), yc = y + ch, gh = clamp(ch - 1.6, 2.2, 2.8);
  k.at(0, 0, pz, 0, () => {
    const a = pw / 2 - 0.42, b = pd / 2 - 0.42, nx = Math.max(2, Math.round((a * 2) / 2.5)), nz = Math.max(2, Math.round((b * 2) / 2.5));
    k.stage(1);
    for (let i = 0; i <= nx; i++) for (const v of [-1, 1]) civ.column(c, -a + (i / nx) * a * 2, v * b, y, gh, 0.19);
    for (let i = 1; i < nz; i++) for (const q of [-1, 1]) civ.column(c, q * a, -b + (i / nz) * b * 2, y, gh, 0.19);
    k.piece(() => { for (const v of [-1, 1]) k.box(a * 2 + 0.5, 0.2, 0.3, s.frame, 0, y + gh, v * b).box(0.3, 0.2, b * 2 - 0.3, s.frame, v * a, y + gh, 0); });
    k.stage(2).box(cw, ch - 0.12, cd, s.base, 0, y).box(cw + 0.12, 0.12, cd + 0.12, s.pave, 0, yc - 0.12);
    layers(c, cw, cd, y, ch - 0.12, 0, undefined, 0.44, true);
    civ.roof(c, a * 2, b * 2, y + gh + 0.2, yc - 0.35, { roof: 'under', inner: [cw - 0.04, cd - 0.04], room: 0.72 });
  });
  door(c, 0, y, pz + cd / 2, 1.9, 2.4, s.frame, s.leaf, { bar: s.trim, t: 0.2 }); // 대 속으로 오르는 문
  // 대 위의 다섯 칸 전각과 세 칸 위층
  const hw = cw - 1.1, depth = cd - 0.7, wall2 = clamp(H * 0.22, 3, 4), up2 = 0.9, uw = hw * 0.6, ud = clamp(depth * 0.66, 2.4, 4);
  floorHall(c, pz, hw, depth, clamp(depth * 0.27, 1.1, 1.6), yc, wall2, up2, [uw, ud], (W - hw) / 2, 6);
  const y3 = yc + wall2 + up2 - 0.2, loft = clamp(H * 0.095, 1.2, 1.75), top3 = H - loft, lt = top3 + loft * 0.5;
  k.glowAs(GLOW.ember, () => place(c, 0, pz, uw, ud, y3, top3, { floors: 1, room: 3 }));
  // 연기 다락: 용마루 위의 작은 지붕. 기둥 사이로 화톳불 빛이 비치고 연기가 빠진다.
  const lw = clamp(uw * 0.42, 1.6, 2.8), ld = 1.1;
  k.at(0, 0, pz, 0, () => {
    k.stage(3, 2).piece(() => { for (const q of [-1, 1]) for (const v of [-1, 1]) k.box(0.14, lt - top3 + 0.6, 0.14, s.frame, q * (lw / 2 - 0.07), top3 - 0.6, v * (ld / 2 - 0.07)); });
    k.box(lw - 0.3, lt - top3 + 0.3, ld - 0.3, NIGHT, 0, top3 - 0.34);
    k.glowAs(GLOW.ember, () => { for (const v of [-1, 1]) { const X = v * (lw / 2 - 0.16), Z = v * (ld / 2 - 0.1); k.quad([-X, top3 - 0.1, Z], [X, top3 - 0.1, Z], [X, lt - 0.08, Z], [-X, lt - 0.08, Z], EMBER, true); } });
    k.piece(() => { for (const v of [-1, 1]) for (const u of [0.3, 0.62]) k.box(lw - 0.2, 0.09, 0.05, s.frame, 0, top3 - 0.1 + (lt - top3) * u, v * (ld / 2 - 0.06)); }); // 연기가 빠지는 비늘살: 불빛이 살 사이로만 보인다
    civ.roof(c, lw, ld, lt, H, { roof: 'small', room: 3 });
  });
  k.spot('thin', 0, H, pz, 2);
  // 계단 양옆의 흙 받침과 불 그릇, 단 앞의 깃발
  const fzz = pz + pd / 2 + 0.75, fx = sw / 2 + 0.95;
  for (const q of [-1, 1]) {
    k.stage(0).box(0.9, t1 * 0.5, 0.9, s.base, q * fx, y0, fzz);
    fire(c, q * fx, y0 + t1 * 0.5, fzz, 0.9);
    standard(c, q * (W / 2 - 1.3), y0, D / 2 - 0.9, clamp(H * 0.42, 3, 8), W > 9 ? 1.2 : 0.9);
  }
  if (W > 9) civ.clutter(c, W / 2 - 3.6, D / 2 - 0.7, y0, 4);
}

/** 문루: 벽돌 몸 위에 나무 받침을 층층이 내밀고 다락과 지붕을 얹은 대. 바깥쪽(q)에 낮은 곁대가 붙는다. */
function gatePier(c: Site, x: number, z: number, y: number, top: number, w: number, q: number): void {
  const { k, s, civ } = c, tw = w - 0.24, lw = tw + 0.5, loft = clamp((top - y) * 0.15, 0.8, 1.3), rr = Math.min(1.25, civ.rise(c, lw, lw, { roof: 'small', room: 0.5 })), hb = top - rr - loft - 0.36 - y, sw = w * 0.68, sh = hb * 0.62, sx = q * (w / 2 + sw / 2 - 0.12);
  k.at(x, 0, z, 0, () => {
    k.stage(1);
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.2, hb, 0.2, shade(BRICK, -0.05), a * (tw / 2 - 0.24), y, b * (tw / 2 - 0.24)); // 속의 틀(벽이 서면 묻힌다)
    k.stage(2).frustum(w, w, hb, tw, tw, BRICK, 0, y).frustum(sw, sw, sh, sw - 0.14, sw - 0.14, shade(BRICK, 0.03), sx, y, 0);
    joints(c, w, w, y, hb, Math.max(3, Math.round(hb / 0.85)), 1.3, shade(BRICK, -0.09), 0.12);
    k.stage(2, 1).box(sw - 0.02, 0.07, sw - 0.02, shade(BRICK, -0.09), sx, y + sh * 0.5, 0); // 곁대의 가로 줄
    k.at(q * (w / 2 - 0.1), 0, 0, (q * Math.PI) / 2, () => { // 곁대의 외쪽 지붕: 큰 몸에 기대어 바깥으로 내려온다
      const a = sw / 2 - 0.07, L = sw + 0.2, lo = y + sh + 0.02, hi = y + sh + 0.52;
      k.stage(3, 0).tri([a, y + sh, 0], [a, hi - 0.06, 0], [a, y + sh, L * 0.92], s.wall).tri([-a, y + sh, 0], [-a, y + sh, L * 0.92], [-a, hi - 0.06, 0], s.wall);
      pent(c, sw / 2 + 0.16, 0, L, lo, hi);
    });
    k.stage(2, 1).piece(() => k.box(tw + 0.12, 0.12, tw + 0.12, s.frame, 0, y + hb).box(tw + 0.4, 0.12, tw + 0.4, s.leaf, 0, y + hb + 0.12).box(tw + 0.7, 0.12, tw + 0.7, s.frame, 0, y + hb + 0.24)); // 층층이 내민 받침
    const ly = y + hb + 0.36;
    frame(c, lw, lw, loft, ly, s.frame, { t: 0.16, out: 0.03 });
    k.stage(2).box(lw, loft, lw, s.wall, 0, ly);
    k.stage(2, 1);
    for (const f of faces(lw, lw)) onFace(k, f, 0, ly + loft * 0.24, 0.012, () => k.piece(() => { // 다락의 살창
      const a = lw * 0.26, b = loft * 0.5;
      k.quad([-a, 0, 0], [a, 0, 0], [a, b, 0], [-a, b, 0], NIGHT);
      for (const u of [-0.5, 0, 0.5]) k.quad([u * a - 0.03, 0, 0.006], [u * a + 0.03, 0, 0.006], [u * a + 0.03, b, 0.006], [u * a - 0.03, b, 0.006], s.frame);
    }));
    civ.roof(c, lw, lw, ly + loft, top, { roof: 'small', room: 0.5 });
  });
}

/**
 * 큰길: 벽돌로 두른 두 층 단 위의 전각. 층마다 곧고 깊은 처마를 두르며 위로 좁아지고, 꼭대기의 열린 다락에서 화톳불이 탄다.
 * 앞마당 양쪽에는 문루 한 쌍이 서고, 그 사이로 계단 둘이 오른다.
 */
function hall2(c: Site): void {
  const { k, s, civ, w: W, d: D, h: H } = c, y0 = pad(c);
  const ph = clamp(H * 0.1, 1.2, 2.4), run = Math.round(ph / MAN.step) * 0.28, court = clamp(D * 0.05, 0.3, 0.7), pw = W - 0.6, pd = D - 0.5 - run - court, pz = -D / 2 + 0.25 + pd / 2, sw = clamp(W * 0.4, 2.2, 6.4);
  let y = y0;
  k.at(0, 0, pz, 0, () => {
    y = civ.podium(c, pw, pd, ph, y0, sw);
    const h1 = ph * 0.45; // 단을 두른 벽돌의 줄눈(옆과 뒤). 앞은 계단과 문루가 가린다
    joints(c, pw, pd, y0, h1 - 0.08, 2, 2.6, shade(BRICK, -0.09), 0, [1, 2, 3]);
    joints(c, pw - 0.24, pd - 0.24, y0 + h1, ph - h1 - 0.08, 1, 2.6, shade(BRICK, -0.07), 0, [1, 2, 3]);
  });
  // 층마다의 크기: 다섯 칸 아래층에서 위로 갈수록 줄어든다. 높이는 남은 높이를 나누어 쓴다.
  const A = H - y, wide = [pw - 3.2, pw - 6.2, pw - 8.8, pw - 11], deep = [pd - 1.9, pd - 4.2, pd - 5.6, pd - 6.6], walls = [A * 0.196, A * 0.177, A * 0.163, A * 0.149], ups = [1, 0.9, 0.9, 0.8];
  const tw = Math.max(2.2, wide[3] - 1.4), td = Math.max(1.6, deep[3] - 0.8);
  let yy = y;
  for (let i = 0; i < 4; i++) {
    const inner: [number, number] = i < 3 ? [wide[i + 1], deep[i + 1]] : [tw + 0.5, td + 0.5], at = yy;
    if (i === 0) floorHall(c, pz, wide[0], deep[0], clamp(deep[0] * 0.2, 1.1, 1.6), at, walls[0], ups[0], inner, (W - wide[0]) / 2, 6, 0.76);
    else {
      k.glowAs(GLOW.ember, () => place(c, 0, pz, wide[i], deep[i], at, at + walls[i], { roof: 'none', floors: 1, bay: 2.5, windows: i > 2 ? [0, 2] : undefined, room: 3 }));
      k.at(0, 0, pz, 0, () => eaves(c, wide[i], deep[i], at + walls[i], ups[i], 0.7, inner[0], inner[1], 3, 0.8));
    }
    yy += walls[i] + ups[i] - 0.2;
  }
  // 꼭대기의 열린 다락: 받침을 올린 기둥 넷과 난간, 가운데의 화톳불
  const ty = yy, posts = Math.max(2.1, H - ty - civ.rise(c, tw, td, { room: 3 }));
  k.at(0, 0, pz, 0, () => {
    k.stage(2).box(tw + 0.9, 0.2, td + 0.9, s.frame, 0, ty);
    k.stage(1).piece(() => {
      for (const q of [-1, 1]) for (const v of [-1, 1]) { const X = q * (tw / 2 - 0.16), Z = v * (td / 2 - 0.16); k.box(0.2, posts - 0.64, 0.2, s.frame, X, ty + 0.2, Z).box(0.46, 0.2, 0.46, s.leaf, X, ty + posts - 0.44, Z); }
      for (const v of [-1, 1]) k.box(tw + 0.2, 0.24, 0.2, s.frame, 0, ty + posts - 0.24, v * (td / 2 - 0.16)).box(0.2, 0.24, td - 0.52, s.frame, v * (tw / 2 - 0.16), ty + posts - 0.24, 0);
    });
    k.stage(3, 2);
    for (const v of [-1, 1]) { rail(k, tw + 0.7, s.frame, 0, ty + 0.2, v * (td / 2 + 0.35), 0, 0.9); rail(k, td + 0.7, s.frame, v * (tw / 2 + 0.35), ty + 0.2, 0, Math.PI / 2, 0.9); }
    civ.roof(c, tw, td, ty + posts, H, { room: 3 });
  });
  fire(c, 0, ty + 0.2, pz, clamp(td * 0.34, 0.5, 0.9));
  k.spot('thin', 0, H, pz, 2);
  // 앞마당: 문루 한 쌍과 깃발, 현관의 살림
  const qh = clamp(H * 0.36, 5, 8.6), qw = clamp(W * 0.12, 1.4, 1.9), qx = W / 2 - 0.25 - qw * 1.24, qz = Math.min(D / 2 - 0.3 - qw / 2 - 0.5, pz + pd / 2 + run * 0.6);
  for (const q of [-1, 1]) {
    gatePier(c, q * qx, qz, y0, y0 + qh, qw, q);
    standard(c, q * (W / 2 - 0.6), y0, D / 2 - 0.55, clamp(H * 0.3, 3, 7.2), W > 9 ? 1.2 : 0.9);
  }
  if (W > 9) civ.clutter(c, wide[0] / 2 - 2, pz + deep[0] / 2 - 0.9, y, 3);
}

// ---------- 성벽과 성문 ----------

/** 나뭇가지를 엮은 울 한 줄: 길이 len(가운데가 x = 0), 바닥 y, 자리 z, 높이 h. 말뚝이 울보다 조금 높다. 울은 끝에서 끝까지 이어진다. */
function hurdle(c: Site, len: number, y: number, z: number, h: number): void {
  const { k, s } = c;
  k.stage(1);
  for (const u of bays(len, 1.2, 2)) k.frustum(0.15, 0.15, h + 0.3, 0.09, 0.09, s.frame, u, y - 0.3, z);
  k.stage(2).piece(() => { k.box(len, h - 0.24, 0.07, WICKER, 0, y + 0.06, z); for (const v of [0.2, 0.5, 0.8]) k.box(len, 0.05, 0.1, shade(WICKER, -0.08), 0, y + 0.06 + (h - 0.24) * v, z); });
}
/** 울이 서는 자리: 성벽의 흙 둔덕 윗면의 바깥쪽. 성문의 울도 같은 줄에 세워 성벽과 이어지게 한다. */
const hurdleZ = (c: Site): number => sizeOf('wall', c.era, c.level).d * 0.26 - 0.2;

/**
 * 성벽 한 칸. 바깥은 +z. 첫불은 켜를 다진 흙 둔덕 위에 나뭇가지를 엮은 울을 세우고 비탈에 말뚝을 비스듬히 박는다.
 * 돌터부터는 가로 줄이 보이는 다진 흙벽에 기와를 얹은 가슴막이를 올린다. 큰길은 벽돌 굽을 두른다.
 * 옆 칸과 틈 없이 이어지도록 몸과 줄은 칸의 끝에서 끝까지 간다.
 */
function wall(c: Site): void {
  const { k, s, civ, era, level, w: L, d: T, h: H } = c;
  if (era === 0) {
    const bank = clamp(H * 0.5, 1.2, 1.9), tw = T * 0.52, lean = (T - tw) / 2, zf = T / 2 - lean * 0.7;
    k.stage(0).frustum(L, T, bank, L, tw, shade(s.base, -0.05), 0, 0, 0);
    layers(c, L, T, 0, bank, lean, [0, 2], 0.42);
    hurdle(c, L, bank, hurdleZ(c), H - bank);
    k.stage(3, 2).piece(() => { for (const u of bays(L, 1, 2)) k.beam([u, bank * 0.7 - 0.12, zf - 0.1], [u, bank * 0.7 + 0.5, zf + 0.28], 0.09, s.frame); }); // 비탈에 비스듬히 박은 말뚝
    return;
  }
  const walk = H - guardH(c) - 0.12, y0 = 0.3, hb = walk - y0, tb = T - 0.2, lean = clamp(hb * 0.07, 0.12, 0.26), tt = tb - lean * 2;
  const foot = era === 2 ? clamp(hb * 0.24, 0.7, 1.2) / hb : 0, cut = foot ? [0, foot, (1 + foot) / 2, 1] : [0, 0.34, 0.68, 1], col = [shade(s.base, -0.045), s.base, shade(s.base, 0.035)];
  k.stage(0).box(L, y0, T, era === 2 ? shade(BRICK, -0.07) : shade(s.base, -0.09), 0, 0, 0);
  k.stage(1);
  for (const u of bays(L, 3, 2)) k.box(0.22, hb, 0.22, s.frame, u, y0, 0); // 흙을 다질 때 틀을 잡아 준 기둥(벽이 서면 묻힌다)
  k.stage(2);
  for (let i = 0; i < 3; i++) k.frustum(L, tb - lean * 2 * cut[i], hb * (cut[i + 1] - cut[i]), L, tb - lean * 2 * cut[i + 1], i || !foot ? col[i] : BRICK, 0, y0 + hb * cut[i], 0);
  if (foot) joints(c, L, tb, y0, hb * foot, 2, 1.2, shade(BRICK, -0.09), lean * foot, [0, 2]); // 큰길: 벽돌 굽의 줄눈
  layers(c, L, tb - lean * 2 * foot, y0 + hb * foot, hb * (1 - foot), lean * (1 - foot), [0, 2], 0.42, true);
  k.stage(3, 1).box(L, 0.12, tt + 0.24, s.pave, 0, walk);
  if (level > 1) { k.stage(3, 0); for (const u of bays(L, 1.5, 2)) k.box(0.2, 0.2, 0.5, s.frame, u, walk - 0.24, tt / 2 + 0.03); } // 2등급부터: 걷는 바닥을 받치는 들보 끝
  civ.parapet(c, L, tt + 0.2, walk + 0.12);
  k.stage(3, 2).piece(() => k.box(L, 0.42, 0.22, col[2], 0, walk + 0.12, -(tt / 2 - 0.01)).box(L, 0.07, 0.34, s.roof2, 0, walk + 0.54, -(tt / 2 - 0.01))); // 안쪽의 낮은 턱과 기와 덮개
  if (level > 2) fire(c, L * 0.3, walk + 0.12, -tt * 0.1, 0.8); // 3등급: 벽 위의 불 그릇
}

/** 첫불의 성문: 통나무를 세워 막은 흙 둔덕 사이에 굵은 통나무 문틀을 세우고 이엉 지붕을 얹는다. 문짝은 나뭇가지를 엮어 만든다. */
function gate0(c: Site): void {
  const { k, s, w: L, d: T, h: H } = c, y0 = 0.1, tw = clamp(L * 0.25, 0.8, 3), pw = L - tw * 2, tx = L / 2 - tw / 2;
  const ph = clamp(H - 1.75, MAN.door, 4.4), mh = clamp(H * 0.36, 1.2, 2.4), md = T - 0.1, mt = md * 0.56, pz = clamp(T * 0.25, 0.4, 0.8), top = y0 + ph + 0.4, log = shade(LOG, -0.02);
  k.stage(0).box(L, y0, T, s.pave, 0, 0, 0);
  for (const q of [-1, 1]) {
    k.at(q * tx, 0, 0, 0, () => {
      k.stage(0).frustum(tw, md, mh, tw, mt, shade(s.base, -0.05), 0, y0, 0); // 길 양옆의 흙 둔덕
      layers(c, tw, md, y0, mh, (md - mt) / 2, [0, 2], 0.42);
      k.stage(1).piece(() => { let i = 0; for (const u of bays(md - 0.3, 0.44, 2)) { const hh = mh + 0.35 + ((i++ * 7) % 3) * 0.12; k.frustum(0.4, 0.4, hh, 0.34, 0.34, i % 2 ? LOG : shade(LOG, 0.05), -q * (tw / 2 - 0.32), y0, u); } }); // 둔덕을 막아선 통나무
    });
    k.at(q * (tx + 0.3), 0, 0, 0, () => hurdle(c, tw - 0.6, y0 + mh, hurdleZ(c), 1.2));
  }
  // 문틀: 굵은 통나무 넷과 인방, 그 위의 널
  k.stage(1);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.drum(0.19, 0.26, ph + 0.1, 6, log, q * (pw / 2 + 0.02), y0, v * pz, false);
  k.piece(() => { for (const v of [-1, 1]) k.box(pw + 0.9, 0.3, 0.3, s.frame, 0, y0 + ph, v * pz).box(0.26, 0.26, pz * 2 + 0.9, s.frame, v * (pw / 2 + 0.02), y0 + ph + 0.07, 0); });
  k.stage(3, 0).box(pw + 0.9, 0.1, T - 0.3, PLANK, 0, top - 0.1);
  thatchHip(c, pw + 1.1, T - 0.1, top, H - top, (pw + 1.2 - T) * 0.8);
  // 안쪽으로 열어 둔 엮은 문짝 둘
  const lw = Math.min(pw / 2, T) * 0.9, lh = ph * 0.86;
  for (const q of [-1, 1]) k.stage(3, 0).piece(() => {
    const x = q * (pw / 2 - 0.32);
    k.box(0.07, lh, lw, WICKER, x, y0 + 0.08, 0);
    for (const v of [0.12, 0.5, 0.88]) k.box(0.12, 0.09, lw + 0.04, s.frame, x, y0 + 0.08 + lh * v, 0);
    for (const v of [-1, 1]) k.box(0.11, lh + 0.1, 0.11, s.frame, x, y0 + 0.03, v * (lw / 2));
  });
  drape(c, 0, y0 + ph - 1.05, pz + 0.16, Math.min(1.8, pw * 0.4), 1.05, 0, true);
}

/**
 * 성문: 나무 문루. 길은 너비 6m, 높이 4.4m이고 안쪽으로 연 문짝 둘이 길 옆에 붙는다.
 * 돌터는 다진 흙 대에 나무 기둥과 들보로 짠 길을 뚫고, 대 위에 붉은 기둥이 늘어선 맞배지붕의 문루를 올린다.
 * 큰길은 벽돌을 두른 대 위에 흰 벽과 살창의 문루를 올린다. 2등급부터 처마가 두 겹이 된다.
 */
function gate(c: Site): void {
  const { k, s, civ, era, level, w: L, d: T, h: H } = c;
  if (era === 0) { gate0(c); return; }
  const y0 = 0.1, tw = clamp(L * 0.25, 0.8, 3), pw = L - tw * 2, tx = L / 2 - tw / 2, brick = era === 2;
  const ph = clamp(H - 3.4, MAN.door, 4.4), deck = y0 + ph + 0.54, hb = deck - 0.14 - y0, md = T - 0.1, lean = clamp(hb * 0.04, 0.1, 0.22), dt = md - lean * 2;
  k.stage(0).box(L, y0, T, s.pave, 0, 0, 0);
  // 길 양옆의 대: 돌터는 켜가 보이는 다진 흙, 큰길은 벽돌
  for (const q of [-1, 1]) k.at(q * tx, 0, 0, 0, () => {
    k.stage(1);
    for (const v of [-1, 1]) k.box(0.3, hb - 0.2, 0.3, s.frame, 0, y0, v * (dt / 2 - 0.4)); // 속의 틀(벽이 서면 묻힌다)
    k.stage(2).frustum(tw, md, hb * 0.5, tw, md - lean, brick ? BRICK : shade(s.base, -0.04), 0, y0, 0).frustum(tw, md - lean, hb * 0.5, tw, dt, brick ? shade(BRICK, 0.035) : s.base, 0, y0 + hb * 0.5, 0);
    if (brick) joints(c, tw, md, y0, hb, Math.max(3, Math.round(hb / 0.7)), 1, shade(BRICK, -0.09), lean, [0, 2]); else layers(c, tw, md, y0, hb, lean, [0, 2], 0.45, true);
  });
  // 나무로 짠 길: 양옆의 기둥 줄과 그 위를 건너는 들보
  k.stage(1);
  for (const z of [-(dt / 2 - 0.2), 0, dt / 2 - 0.2]) k.piece(() => { for (const q of [-1, 1]) k.box(0.3, ph, 0.3, s.frame, q * (pw / 2 - 0.13), y0, z); k.box(pw + 0.6, 0.4, 0.32, s.frame, 0, y0 + ph, z); });
  k.stage(3, 0).box(L - 0.16, 0.14, dt + 0.14, s.pave, 0, deck - 0.14);
  // 안쪽으로 열어 둔 붉은 옻칠 문짝 둘
  const lw = Math.min(pw / 2, T) * 0.94;
  for (const q of [-1, 1]) k.stage(3, 0).piece(() => {
    const x = q * (pw / 2 - 0.4);
    k.box(0.14, ph * 0.95, lw, s.leaf, x, y0, 0);
    for (const v of [0.2, 0.5, 0.8]) k.box(0.17, 0.1, lw + 0.02, brick ? s.trim : BRONZE, x, y0 + ph * 0.95 * v, 0);
  });
  drape(c, 0, y0 + ph - 1.1, dt / 2 - 0.03, Math.min(2.2, pw * 0.4), 1.1, 0, true);
  const avail = H - deck;
  if (!brick) { // 돌터: 붉은 기둥이 늘어선 트인 문루, 낮은 맞배지붕
    const bw = L - 0.9, bd = dt - 0.3, room = (T - bd) / 2, rr = Math.min(civ.rise(c, bw, bd, { room }), Math.max(0.6, avail - 2)), ch = avail - rr, n = Math.max(2, Math.round(bw / 2.75)), cz = bd / 2 - 0.18;
    k.stage(1);
    for (let i = 0; i <= n; i++) for (const v of [-1, 1]) civ.column(c, (i / n - 0.5) * (bw - 0.36), v * cz, deck, ch - 0.2, 0.17);
    k.piece(() => { for (const v of [-1, 1]) k.box(bw, 0.2, 0.26, s.frame, 0, deck + ch - 0.2, v * cz).box(0.26, 0.2, bd - 0.62, s.frame, v * (bw / 2 - 0.18), deck + ch - 0.2, 0); });
    k.stage(2).piece(() => { // 기둥 사이를 막은 가슴막이 널
      for (const v of [-1, 1]) k.box(bw - 0.3, 0.86, 0.08, s.leaf, 0, deck, v * cz).box(bw - 0.3, 0.09, 0.14, s.frame, 0, deck + 0.86, v * cz);
      for (const q of [-1, 1]) k.box(0.08, 0.86, bd - 0.5, s.leaf, q * (bw / 2 - 0.18), deck, 0).box(0.14, 0.09, bd - 0.5, s.frame, q * (bw / 2 - 0.18), deck + 0.86, 0);
    });
    civ.roof(c, bw, bd, deck + ch, H, { room });
    if (level > 1) for (const q of [-1, 1]) fire(c, q * tx, deck, 0, 0.8); // 2등급: 문루 안의 불 그릇
    return;
  }
  // 큰길: 흰 벽과 살창의 문루
  const bw = L - 0.9, bd = dt - 0.5, room = 0.45, yb = deck + 0.16;
  k.stage(3, 0).box(bw + 0.5, 0.16, bd + 0.4, s.frame, 0, deck); // 문루의 밑틀
  if (avail > 5.4) { // 2등급부터: 처마가 두 겹
    const h1 = clamp(avail * 0.5, 3.3, 3.9), uw = bw - 2.2, ud = Math.max(1.1, bd - 0.8), yu = yb + h1 - 0.2, rr = Math.min(civ.rise(c, uw, ud, { room: 1.2 }), H - yu - 1), bh = H - yu - rr;
    place(c, 0, 0, bw, bd, yb, yb + h1, { roof: 'under', inner: [uw, ud], floors: 1, windows: [0, 2], room });
    frame(c, uw, ud, bh, yu, s.frame, { t: 0.24 });
    k.stage(2).box(uw, bh, ud, s.wall, 0, yu);
    k.stage(2, 1);
    const vh = clamp(bh - 1.15, 0.5, 1.2);
    for (const f of faces(uw, ud)) if (!(f.side % 2)) for (const u of bays(f.len - 0.6, 1.7)) onFace(k, f, u, yu + bh - vh - 0.3, 0.012, () => k.piece(() => { // 겹처마 사이의 살창
      k.quad([-0.5, -0.06, 0], [0.5, -0.06, 0], [0.5, vh + 0.06, 0], [-0.5, vh + 0.06, 0], s.frame).quad([-0.44, 0, 0.006], [0.44, 0, 0.006], [0.44, vh, 0.006], [-0.44, vh, 0.006], NIGHT);
      for (const b of [-0.22, 0, 0.22]) k.quad([b - 0.025, 0, 0.012], [b + 0.025, 0, 0.012], [b + 0.025, vh, 0.012], [b - 0.025, vh, 0.012], s.frame);
    }));
    civ.roof(c, uw, ud, yu + bh, H, { room: 1.2 });
  } else place(c, 0, 0, bw, bd, yb, H, { floors: 1, windows: [0, 2], room });
  if (level > 2) for (const q of [-1, 1]) drape(c, q * tx, y0 + hb * 0.42, md / 2 - lean * 0.42 + 0.02, 1.3, Math.min(2.4, hb * 0.48)); // 3등급: 대에 드리운 긴 천
}

// ---------- 벼림터 ----------

/** 거푸집을 쌓은 선반: 기둥 둘과 널 여러 켜, 켜마다 흙 거푸집이 놓인다. 뒤(-z)가 벽 쪽이다. */
function shelf(c: Site, x: number, y: number, z: number, w: number, rows: number): void {
  const { k, s } = c, clay = ['#b7a184', '#a5846a', BAKED];
  k.piece(() => {
    for (const q of [-1, 1]) k.box(0.09, rows * 0.55 + 0.15, 0.4, s.frame, x + (q * w) / 2, y, z);
    for (let j = 0; j < rows; j++) {
      const yy = y + 0.3 + j * 0.55, m = Math.max(2, Math.round(w / 0.46));
      k.box(w + 0.1, 0.05, 0.44, PLANK, x, yy, z);
      for (let i = 0; i < m; i++) if ((i + j) % 4 !== 3) k.box(0.34, 0.2 + ((i + j) % 2) * 0.08, 0.3, clay[(i * 2 + j) % 3], x + ((i + 0.5) / m - 0.5) * (w - 0.1), yy + 0.05, z);
    }
  });
}

/**
 * 첫불의 벼림터: 그릇을 굽고 돌을 다듬는 일터. 앞을 튼 높은 이엉 지붕(뒤는 땅 가까이 내려온다) 아래에 그릇을 말리는 선반을 두고,
 * 옆에는 흙을 빚어 올린 굵은 가마가 선다. 가마 아가리의 붉은 빛과 꼭대기의 짙은 연기로 멀리서 알아본다. 앞마당에는 돌 모루.
 */
function workshop0(c: Site): void {
  const { k, s, civ, w: W, d: D, h: H } = c, y0 = pad(c, shade(s.pave, -0.05), 0.12);
  const kw = clamp(W * 0.26, 1.6, 2.6), x0 = -W / 2 + 0.5, x1 = W / 2 - 0.5 - kw - 0.3, bw = x1 - x0, bx = (x0 + x1) / 2, zb = -D / 2 + 0.5, zf = zb + clamp(D * 0.5, 2.4, 4.2);
  const ph = clamp(H * 0.42, 2.4, 3.1), bh = 1.15, yp = y0 + ph, yw = y0 + bh, T = Math.min(H - 0.2, clamp(H * 0.8, 4.4, 5.8)), zr = zf - (zf - zb) * 0.4, X = bw / 2 + 0.3, a = bw / 2;
  // 이엉 면: 앞은 도리의 바깥 모서리, 뒤는 뒷벽의 바깥 모서리를 0.06 위로 지난다. 앞은 짧고 뒤는 땅 가까이 길게 내려온다.
  const sf = (T - yp - 0.06) / (zf + 0.1 - zr), sb = (T - yw - 0.06) / (zr - zb + 0.06), ef = zf + 0.4, eb = zb - 0.26;
  const top = (z: number): number => T - (z > zr ? sf * (z - zr) : sb * (zr - z)), drop = (sl: number): number => 0.05 * Math.sqrt(1 + sl * sl) + 0.03; // 이엉 면의 높이, 서까래가 그 아래로 내려앉는 만큼
  const n = Math.max(2, Math.round(bw / 2.2));
  // 뼈대: 앞의 높은 기둥 줄과 도리, 마룻대, 박공벽의 대공과 가로대
  k.stage(1);
  for (let i = 0; i <= n; i++) k.drum(0.13, 0.17, ph - 0.18, 6, s.frame, x0 + 0.15 + (i / n) * (bw - 0.3), y0, zf, false);
  k.piece(() => k.box(bw + 0.2, 0.18, 0.2, s.frame, bx, yp - 0.18, zf).box(X * 2 + 0.2, 0.16, 0.16, s.frame, bx, T - 0.38, zr));
  for (const q of [-1, 1]) {
    const x = bx + q * (a + 0.04), zq = zr - (T - 0.1 - yp) / sb;
    k.piece(() => k.box(0.14, T - y0 - 0.38, 0.14, s.frame, x, y0, zr).beam([x, yp - 0.07, zf], [x, yp - 0.07, zq + 0.1], 0.12, s.frame));
  }
  // 벽: 뒤와 양옆의 낮은 진흙 벽(두 켜), 그 위의 박공벽. 앞은 트여 있다.
  k.stage(2).piece(() => {
    const low = shade(s.wall, -0.05), sd = zf - zb - 0.1, sz = (zf + zb + 0.1) / 2;
    k.box(bw + 0.16, bh * 0.5, 0.16, low, bx, y0, zb + 0.02).box(bw + 0.16, bh * 0.5, 0.16, s.wall, bx, y0 + bh * 0.5, zb + 0.02);
    for (const q of [-1, 1]) k.box(0.16, bh * 0.5, sd, low, bx + q * a, y0, sz).box(0.16, bh * 0.5, sd, s.wall, bx + q * a, y0 + bh * 0.5, sz);
    const v: number[] = [], w2: number[] = [];
    for (const q of [-1, 1]) {
      const x = bx + q * a, R = [x, T - 0.1, zr], Ft = [x, top(zf) - 0.1, zf], F1 = [x, yw, zf], B1 = [x, yw, zb + 0.1];
      (q > 0 ? v : w2).push(...R, ...Ft, ...F1, ...R, ...F1, ...B1); // +x에서 보이는 면: 오른쪽 벽의 바깥, 왼쪽 벽의 안
      (q > 0 ? w2 : v).push(...R, ...F1, ...Ft, ...R, ...B1, ...F1);
    }
    mesh(k, v, s.wall); mesh(k, w2, shade(s.wall, -0.06));
  });
  // 지붕: 서까래 → 이엉 두 겹 → 마루의 짚단과 누름대
  k.stage(3, 0);
  for (let i = 1; i < n; i++) { const x = x0 + 0.15 + (i / n) * (bw - 0.3); k.beam([x, top(zf) - drop(sf), zf], [x, T - drop(sf), zr], 0.1, s.frame).beam([x, top(zb + 0.1) - drop(sb), zb + 0.1], [x, T - drop(sb), zr], 0.1, s.frame); }
  for (const q of [-1, 1]) k.beam([bx + q * X, top(ef), ef], [bx + q * X, T, zr], 0.12, s.frame).beam([bx + q * X, top(eb), eb], [bx + q * X, T, zr], 0.12, s.frame);
  k.stage(3, 1).piece(() => {
    const lo: number[] = [], hi: number[] = [], un: number[] = [];
    for (const [z0, q] of [[ef, 1], [eb, -1]] as const) { // 앞면과 뒷면
      const h0 = top(z0), at = (f: number, x: number, dy: number): number[] => [bx + x, h0 + (T - h0) * f + dy, z0 + (zr - z0) * f];
      const quad = (into: number[], f0: number, f1: number, dy: number, flip = false): void => {
        const A = at(f0, -q * X, dy), B = at(f0, q * X, dy), C = at(f1, q * X, dy), E = at(f1, -q * X, dy);
        if (flip) into.push(...B, ...A, ...E, ...B, ...E, ...C); else into.push(...A, ...B, ...C, ...A, ...C, ...E);
      };
      quad(lo, 0, 0.58, 0); quad(hi, 0.5, 1, 0.07); quad(un, 0, 1, -0.09, true);
      lo.push(bx - q * X, h0 - 0.09, z0, bx + q * X, h0 - 0.09, z0, bx + q * X, h0, z0, bx - q * X, h0 - 0.09, z0, bx + q * X, h0, z0, bx - q * X, h0, z0); // 처마 끝의 두께
    }
    mesh(k, lo, s.roof2); mesh(k, hi, s.roof); mesh(k, un, shade(s.roof2, -0.08));
  });
  k.stage(3, 2).box(X * 2 + 0.3, 0.34, 0.36, s.roof2, bx, T - 0.2, zr);
  k.piece(() => { for (const u of bays(X * 2 - 0.9, 1.6, 2)) k.beam([bx + u, top(ef) + 0.07, ef], [bx + u, T + 0.07, zr], 0.07, s.frame).beam([bx + u, top(eb) + 0.07, eb], [bx + u, T + 0.07, zr], 0.07, s.frame); }); // 이엉을 누르는 장대
  // 가마: 흙을 빚어 올린 굵은 몸과 둥근 머리, 그을린 연기 구멍
  const kx = W / 2 - 0.5 - kw / 2, kz = zf - 0.3 - kw / 2, kh = clamp(H * 0.26, 1.4, 2), kr = kw * 0.37, kt = y0 + kh + kr * 1.15;
  k.stage(2).drum(kr, kw / 2, kh, 8, s.wall, kx, y0, kz, false).dome(kr, shade(s.wall, -0.05), kx, y0 + kh, kz, 1.15, 8, 3);
  k.drum(kr + 0.06, kr + 0.07, 0.12, 8, shade(s.wall, -0.12), kx, y0 + kh - 0.07, kz, false);
  k.stage(3).drum(0.2, 0.3, 0.42, 6, BAKED, kx, kt - 0.12, kz, false).drum(0.25, 0.25, 0.1, 6, DARK, kx, kt + 0.3, kz, false);
  k.spot('thick', kx, kt + 0.5, kz, 0.8);
  k.stage(2, 1).box(kw * 0.42, kh * 0.5, 0.34, BAKED, kx, y0, kz + kw / 2 - 0.1).glowAs(GLOW.ember, () => k.arch(kx, y0 + 0.08, kz + kw / 2 + 0.1, kw * 0.26, kh * 0.38, '#ff8a2e', 0, true)); // 아가리: 붉은 빛이 숨 쉬듯 일렁인다
  k.spot('ember', kx, y0 + 0.4, kz + kw / 2 + 0.3, clamp(kw * 0.3, 0.5, 0.9));
  // 살림: 지붕 아래의 그릇 말리는 선반과 흙더미, 앞마당의 돌 모루와 땔감, 구운 항아리
  k.stage(3, 3).piece(() => {
    k.box(bw - 1.2, 0.06, 0.5, PLANK, bx, y0 + 0.45, zb + 0.6);
    for (const q of [-1, 1]) k.drum(0.16, 0.18, 0.45, 5, LOG, bx + q * (bw / 2 - 0.9), y0, zb + 0.6, false);
    let i = 0;
    for (const u of bays(bw - 1.6, 0.8, 2)) k.pot(bx + u, y0 + 0.51, zb + 0.6, 1.1 + (i++ % 2) * 0.3, i % 3 ? '#b7a184' : s.accent, i % 3 ? '#9a8a70' : s.trim);
  });
  k.bead(0.5, shade(s.base, -0.08), x0 + 0.9, y0 + 0.14, zf - 0.9, 0.5); // 이긴 흙더미
  const ax = bx + bw * 0.1, az = zf + 1.7;
  k.piece(() => k.bead(0.44, ROCK, ax, y0 + 0.2, az, 0.62).bead(0.14, shade(ROCK, -0.1), ax + 0.2, y0 + 0.5, az + 0.06, 0.8)); // 돌 모루와 망치돌
  logs(k, kx, y0, zb + 0.35, Math.min(1.8, kw), 5);
  if (W > 8) { jar(c, bx + bw * 0.34, y0, zf - 0.7, 2.4); civ.clutter(c, x0 + 1.4, D / 2 - 0.7, y0, 2); }
}

/**
 * 벼림터(돌터와 큰길): 뒤와 옆만 벽으로 막고 앞을 튼 긴 작업장. 칸마다 하는 일이 다르다: 거푸집을 쌓은 선반, 쇳물을 붓는 모래 바닥, 숯과 쇳덩이.
 * 오른쪽 끝의 한 칸에는 지붕 없이 굵은 화로와 굴뚝이 선다. 아가리의 붉은 빛이 앞마당으로 번지고 짙은 연기가 오른다. 앞마당에는 모루와 물통.
 */
function workshop(c: Site): void {
  if (c.era === 0) { workshop0(c); return; }
  const { k, s, civ, era, level, w: W, d: D, h: H } = c, y0 = pad(c, shade(s.pave, -0.05));
  const fw = clamp(W * 0.22, 1.5, 2.4), x0 = -W / 2 + 0.4, x1 = W / 2 - 0.4 - fw - 0.25, bw = x1 - x0, bx = (x0 + x1) / 2, bd = clamp(D * 0.5, 2.4, 4.2), zb = -D / 2 + 0.4, bz = zb + bd / 2, zf = zb + bd;
  const eh = clamp(H * 0.37, 2.9, 3.4), ye = y0 + eh, n = Math.max(2, Math.round(bw / 2.3)), bay = bw / n, foot = era === 1 ? 0.9 : 0.4, bayX = (i: number): number => x0 + bay * (i + 0.5);
  // 뼈대: 뒤의 기둥 줄과 앞의 붉은 기둥 줄, 도리
  k.stage(1);
  for (let i = 0; i <= n; i++) { const x = x0 + 0.15 + (i / n) * (bw - 0.3); k.box(0.26, eh - 0.2, 0.26, s.frame, x, y0, zb + 0.15); civ.column(c, x, zf - 0.2, y0, eh - 0.2, 0.19); }
  for (const q of [-1, 1]) k.box(0.26, eh - 0.2, 0.26, s.frame, bx + q * (bw / 2 - 0.15), y0, bz);
  k.piece(() => { k.box(bw, 0.2, 0.28, s.frame, bx, ye - 0.2, zf - 0.2).box(bw, 0.2, 0.28, s.frame, bx, ye - 0.2, zb + 0.15); for (const q of [-1, 1]) k.box(0.28, 0.2, bd - 0.63, s.frame, bx + q * (bw / 2 - 0.15), ye - 0.2, bz - 0.025); });
  // 벽: 뒤와 양옆. 아래는 구운 벽돌(큰길은 낮은 굽), 위는 흰 흙벽
  k.stage(2).piece(() => {
    const part = (w: number, d: number, x: number, z: number): void => {
      k.box(w, foot, d, era === 1 ? BRICK : s.pave, x, y0, z).box(w, eh - foot - 0.2, d, s.wall, x, y0 + foot, z);
      k.box(w + (w > d ? 0 : 0.05), 0.08, d + (w > d ? 0.05 : 0), era === 1 ? shade(BRICK, 0.07) : s.frame, x, y0 + (era === 1 ? foot - 0.03 : eh * 0.5), z); // 굽 위의 띠(큰길은 붉은 가로대)
    };
    part(bw - 0.36, 0.2, bx, zb + 0.15);
    for (const q of [-1, 1]) part(0.2, bd - 0.63, bx + q * (bw / 2 - 0.15), bz - 0.025);
  });
  const rr = Math.min(civ.rise(c, bw, bd, { room: 0.4 }), H - ye - 1);
  k.at(bx, 0, bz, 0, () => civ.roof(c, bw, bd, ye, ye + rr, { room: 0.4 }));
  // 화로와 굴뚝(오른쪽 끝 칸). 굴뚝 꼭대기가 H에 온다.
  const fx = W / 2 - 0.4 - fw / 2, fz = zf - 0.35 - fw / 2, fh = clamp(H * 0.3, 1.6, 2.6), ft = fw * 0.88, cw = clamp(fw * 0.36, 0.45, 0.8), cx = fx + fw * 0.14, cz = fz - fw * 0.14;
  const tone = era === 1 ? shade(s.base, -0.1) : shade(BRICK, -0.05), ch = H - y0 - fh - 0.46;
  k.stage(2).frustum(fw, fw, fh, ft, ft, era === 1 ? s.base : BRICK, fx, y0, fz).box(ft + 0.14, 0.16, ft + 0.14, BAKED, fx, y0 + fh, fz);
  k.at(fx, 0, fz, 0, () => { if (era === 1) layers(c, fw, fw, y0, fh, (fw - ft) / 2, undefined, 0.5); else joints(c, fw, fw, y0, fh, 3, 0.8, shade(BRICK, -0.09), (fw - ft) / 2); });
  k.stage(3);
  for (let i = 0; i < 3; i++) { // 세 토막으로 가늘어지는 굴뚝. 토막 사이에 띠를 두른다.
    const a = cw * (1 - i * 0.09), b = cw * (0.91 - i * 0.09), yy = y0 + fh + 0.16 + (ch * i) / 3;
    k.piece(() => { k.frustum(a, a, ch / 3, b, b, i % 2 ? shade(tone, 0.045) : tone, cx, yy, cz); if (i) k.box(a + 0.14, 0.12, a + 0.14, s.pave, cx, yy - 0.06, cz); });
  }
  k.stage(3, 2).frustum(cw * 0.73, cw * 0.73, 0.3, cw * 0.73 + 0.2, cw * 0.73 + 0.2, BAKED, cx, H - 0.3, cz);
  k.spot('thick', cx, H + 0.1, cz, clamp(cw / 0.55, 0.8, 1.4));
  if (level > 2) { // 3등급: 둘째 굴뚝
    k.frustum(cw * 0.7, cw * 0.7, ch * 0.6, cw * 0.6, cw * 0.6, tone, fx - fw * 0.22, y0 + fh + 0.16, fz + fw * 0.2).glowAs(GLOW.ember, () => k.bead(0.16, '#ff9a2e', fx - fw * 0.22, y0 + fh + 0.2 + ch * 0.6, fz + fw * 0.2, 1, true));
    k.spot('smoke', fx - fw * 0.22, y0 + fh + 0.4 + ch * 0.6, fz + fw * 0.2, 0.7);
  }
  // 화로 아가리: 붉은 빛이 숨 쉬듯 일렁이고 빛무리가 앞마당으로 번진다.
  k.stage(2, 1).glowAs(GLOW.ember, () => k.arch(fx, y0 + 0.2, fz + fw / 2 + 0.03, fw * 0.42, fh * 0.5, '#ff8a2e', 0, true)).box(fw * 0.6, 0.2, 0.3, BAKED, fx, y0, fz + fw / 2 + 0.1);
  k.spot('ember', fx, y0 + 0.2 + fh * 0.25, fz + fw / 2 + 0.15, clamp(fw * 0.45, 0.6, 1.1));
  // 칸마다의 일: 거푸집 선반 → 쇳물을 붓는 모래 바닥 → 숯 자루와 쇳덩이
  const metal = era === 1 ? BRONZE : IRON, last = n - 1;
  k.stage(3, 3);
  shelf(c, bayX(0), y0, zb + 0.55, Math.min(1.8, bay - 0.5), level > 1 ? 4 : 3);
  if (n > 2) {
    const px = bayX(1), pz = bz + 0.3;
    k.piece(() => { k.box(1.5, 0.22, 1.1, '#cdb88a', px, y0, pz); for (const u of [-0.42, 0.05, 0.48]) k.box(0.32, 0.2, 0.42, u > 0.2 ? BAKED : '#a5846a', px + u, y0 + 0.14, pz); });
    k.glowAs(GLOW.ember, () => k.bead(0.075, '#ff9a2e', px + 0.05, y0 + 0.35, pz + 0.08, 0.5, true)); // 갓 부은 쇳물
    if (level > 1) k.piece(() => { for (const q of [-0.3, 0, 0.3]) k.box(0.1, 0.9 - Math.abs(q), 0.06, metal, px + q, y0 + 1.4, zb + 0.28); }); // 2등급부터: 벽에 건 연장
  }
  sack(k, bayX(last) - 0.4, y0, zb + 0.8, 1.15, '#3f3a36'); sack(k, bayX(last) + 0.25, y0, zb + 0.72, 1, '#4a443f'); // 숯 자루
  k.piece(() => { for (let j = 0; j < 2; j++) for (let i = 0; i < 3 - j; i++) k.box(0.2, 0.12, 0.52, i % 2 ? metal : shade(metal, 0.06), bayX(last) + (i - (2 - j) / 2) * 0.24, y0 + j * 0.12, bz + 0.6); }); // 쇳덩이
  // 앞마당: 모루와 물통, 땔감, 살림
  anvil(k, bx + bay * 0.1, y0, zf + 1.5, 0.3);
  trough(k, fx - 0.1, y0, zf + 1.5, 1.3, Math.PI / 2, s.frame);
  logs(k, x0 + 1.2, y0, D / 2 - 0.66, Math.min(2, bw * 0.3), W > 8 ? 5 : 3);
  if (W > 8) civ.clutter(c, bx + bay * 0.95, D / 2 - 0.62, y0, 2);
}

const special: Civ['special'] = { hall: c => [hall0, hall1, hall2][c.era](c), wall, gate, workshop };

export const china: Civ = { ...parts, special };
