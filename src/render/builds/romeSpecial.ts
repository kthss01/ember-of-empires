import { archWall, barrel, bays, bench, BRONZE, clamp, crate, door, faces, fence, fire, GOLD, LAMP, logs, MAN, NIGHT, onFace, pad, place, PLANK, ramp, ROPE, roundel, sack, shade, stack, standard, TAU } from './common';
import { GLOW } from '../kit';
import type { Civ, Site } from './types';

// 로마의 큰 건물. 모습의 기준은 문명 설계 글(docs/08-civilizations.md) "3. 로마"의 건물 표이다.
// 화톳마루: 첫불은 큰 타원 오두막, 돌터는 높은 기단 위에 기둥 넷이 선 깊은 현관, 큰길은 세 칸 아치 문을 낸 회의당.
// 밑변은 그대로이고 시대마다 높이만 자란다. 치수는 모두 w, d, h에서 얻는다.
// 화톳불은 꺼지지 않는다: 문과 창으로 새는 빛은 낮에도 숨 쉬듯 일렁이고(GLOW.ember), 꼭대기에서는 가는 연기가 오른다.

const PEELED = '#b99c70';

/** 첫불: 말뚝을 둘러 박고 진흙을 바른 큰 타원 오두막. 이엉을 여러 겹으로 올리고 꼭대기에 엇건 장대가 솟는다. */
function hall0(c: Site): void {
  const { k, s, civ, w: W, d: D, h: H } = c, y0 = pad(c, s.pave, 0.12);
  const front = clamp(D * 0.2, 0.9, 2.8), rx = W / 2 - 0.9, rz = (D - front) / 2 - 0.6, cz = -front / 2 + 0.15, y = y0 + 0.16;
  k.stage(0).drum(1, 1, 0.05, 16, '#6b5a44', 0, y0, cz, true, rx + 0.55, rz + 0.55).drum(1, 1.02, 0.16, 16, s.base, 0, y0, cz, true, rx + 0.35, rz + 0.35); // 가장자리 도랑과 낮은 바닥
  // 뼈대: 둘러 박은 말뚝과 도리, 지붕을 받치는 안쪽의 굵은 기둥 넷
  const wallH = clamp(H * 0.24, 2.6, 3.6), n = Math.max(10, Math.round((rx + rz) * 1.9)), ry = y + wallH - 0.2, R = H - 0.5 - ry;
  k.stage(1);
  for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * TAU; k.drum(0.1, 0.15, wallH + 0.05, 5, s.frame, Math.sin(a) * rx * 0.99, y, cz + Math.cos(a) * rz * 0.99, false); }
  k.drum(1, 1, 0.2, 16, s.frame, 0, y + wallH - 0.2, cz, false, rx, rz);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.drum(0.16, 0.22, wallH + R * 0.45, 6, PEELED, q * rx * 0.36, y, cz + v * rz * 0.36, false);
  // 벽: 가운데가 부른 진흙 벽을 세 켜로, 그 위에 붉은 흙 띠
  k.stage(2);
  const col = [s.base, s.wall, shade(s.wall, 0.035)], belly = [[0.945, 0.975], [0.975, 0.975], [0.975, 0.95]];
  for (let i = 0; i < 3; i++) k.drum(belly[i][1], belly[i][0], wallH / 3, 16, col[i], 0, y + (wallH * i) / 3, cz, i === 2, rx, rz);
  k.stage(2, 1).drum(0.984, 0.984, 0.16, 16, s.accent, 0, y + wallH * 0.6, cz, false, rx, rz);
  const dw = clamp(rx * 0.3, MAN.doorW, 2.2), dh = Math.min(MAN.door + 0.2, wallH - 0.4), fz = cz + rz * 0.955;
  k.glowAs(GLOW.ember, () => door(c, 0, y, fz - 0.03, dw, dh, s.frame, s.leaf, { glow: true, t: 0.2 }));
  const pd = Math.min(2, D / 2 - 0.5 - fz);
  if (pd > 0.8) { // 현관: 통나무 기둥 둘과 앞으로 기운 이엉 처마
    const a = dw / 2 + 0.95, pz = fz + pd, hi = ry + 0.1, lo = Math.max(y0 + 2.5, hi - 0.6);
    k.stage(1);
    for (const q of [-1, 1]) civ.column(c, q * (a - 0.3), pz - 0.2, y0, lo - 0.3 - y0, 0.15);
    k.box(a * 2, 0.16, 0.16, s.frame, 0, lo - 0.3, pz - 0.2);
    k.stage(3, 1).piece(() => k.quad([-a, lo, pz + 0.1], [a, lo, pz + 0.1], [a, hi, fz - 0.3], [-a, hi, fz - 0.3], s.roof).quad([a, lo - 0.14, pz + 0.1], [-a, lo - 0.14, pz + 0.1], [-a, hi - 0.14, fz - 0.3], [a, hi - 0.14, fz - 0.3], s.roof2).quad([-a, lo - 0.14, pz + 0.1], [a, lo - 0.14, pz + 0.1], [a, lo, pz + 0.1], [-a, lo, pz + 0.1], s.roof2));
  }
  // 지붕: 서까래 장대 → 이엉을 아래 겹부터 → 겹 사이를 묶은 새끼줄. 장대는 꼭대기에서 엇걸려 솟는다.
  const tiers = clamp(Math.round(R / 2.5), 2, 4), ax = rx + 0.55, az = rz + 0.55, f = (t: number) => 1 - t * 0.93;
  k.stage(3, 0);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + 0.4, sx = Math.sin(a), cx = Math.cos(a); k.beam([sx * ax * 0.97, ry, cz + cx * az * 0.97], [-sx * 0.3, H - 0.06, cz - cx * 0.3], 0.12, s.frame); }
  for (let i = 0; i < tiers; i++) {
    const t0 = i / tiers, lap = i ? 0.12 : 0;
    k.stage(3, 1).drum(f((i + 1) / tiers), f(t0) + (i ? 0.03 : 0), R / tiers + lap, 16, i % 2 ? s.roof : s.roof2, 0, ry + R * t0 - lap, cz, i === tiers - 1, ax, az);
    if (i) k.stage(3, 2).drum(f(t0) + 0.035, f(t0) + 0.035, 0.09, 16, ROPE, 0, ry + R * t0 + 0.02, cz, false, ax, az);
  }
  k.spot('thin', 0, H - 0.1, cz, 2); // 지붕 꼭대기의 구멍으로 빠지는 화톳불 연기
  // 마당: 길 양쪽의 불 그릇과 깃발, 울타리, 살림
  const zy = D / 2 - 0.55, way = Math.max(dw + 2.2, W * 0.3);
  for (const q of [-1, 1]) {
    fire(c, q * (way / 2 - 0.3), y0, zy - 0.2, clamp(front / 2.8, 0.5, 1.1));
    standard(c, q * (W / 2 - 1), y0, zy, clamp(H * 0.56, 3.4, 9), Math.min(1.3, front * 0.5)); // 문명 깃발 둘: 화톳마루를 멀리서 알아보는 표시다
    k.stage(2); fence(k, [q * (W / 2 - 0.3), zy + 0.25], [q * (way / 2 + 0.5), zy + 0.25], y0, s.frame, 1.1);
  }
  if (W > 9) { k.stage(3, 3); logs(k, -W * 0.3, y0, zy - 1.1, 2, 5); bench(k, -W * 0.16, y0, fz + 0.9, 1.5, 0.3, s.frame); civ.clutter(c, W * 0.27, zy - 0.9, y0, 4); }
}

/** 돌터: 높은 기단 위의 깊은 현관. 민무늬 둥근 기둥 넷이 넓은 맞배지붕을 받치고, 용마루 위로 화톳불의 연기 다락이 솟는다. */
function hall1(c: Site): void {
  const { k, s, civ, w: W, d: D, h: H } = c, y0 = pad(c);
  const ph = clamp(H * 0.11, 0.7, 2), run = Math.round(ph / MAN.step) * 0.28, pw = W - 0.6, pd = D - 0.6 - run, pz = -D / 2 + 0.3 + pd / 2, sw = clamp(W * 0.4, 2, 6.4);
  let y = y0;
  k.at(0, 0, pz, 0, () => { y = civ.podium(c, pw, pd, ph, y0, sw); });
  const porch = clamp(pd * 0.3, 1.2, 3.4), bw = pw - 1.3, bd = pd - porch - 0.6, bz = pz - pd / 2 + 0.3 + bd / 2, fz = bz + bd / 2, room = (W - bw) / 2;
  const ridge = H - clamp(H * 0.22, 1.6, 4), rr = civ.rise(c, bw, bd, { turn: true, room }), wall = ridge - rr, ch = wall - y - 0.7, r = clamp(ch / 15, 0.2, 0.56);
  // 뼈대: 연기 다락을 받치는 안쪽 기둥 넷(벽이 서면 가려진다)
  const lw = clamp(bw * 0.34, 1.6, 4.8), ld = clamp(bd * 0.6, 1.4, 4.2), ly = ridge - rr * 0.5;
  k.stage(1);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.frustum(0.4, 0.4, ly - y, 0.32, 0.32, s.frame, q * (lw / 2 - 0.2), y, bz + v * (ld / 2 - 0.2));
  // 몸: 아래는 네모 돌, 위는 회반죽. 창은 높은 곳에만 낸다.
  const tall = wall - y > 5.5, dw = clamp(bw * 0.18, MAN.doorW, 2.4), dh = clamp((wall - y) * 0.42, MAN.door, 3.6);
  place(c, 0, bz, bw, bd, y, wall, { door: [0, dw, dh], roof: 'none', floors: tall ? 2 : 1, from: tall ? 1 : 0, room });
  // 현관: 기둥과 나무 도리, 붉고 검은 띠
  const cz = pz + pd / 2 - r - 0.3, n = bw > 6 ? 4 : 2, cx = bw / 2 - r - 0.1, zb = bz - bd / 2, zf = cz + r * 1.15;
  k.stage(1);
  for (let i = 0; i < n; i++) civ.column(c, (i / (n - 1) - 0.5) * 2 * cx, cz, y, ch, r);
  k.piece(() => { k.box(bw + 0.2, 0.7, r * 2.3, s.frame, 0, y + ch, cz); for (const q of [-1, 1]) k.box(r * 2.1, 0.7, cz - fz, s.frame, q * cx, y + ch, (cz + fz) / 2); });
  k.stage(2, 1).box(bw + 0.26, 0.2, r * 2.3 + 0.06, s.trim, 0, y + ch + 0.36, cz).box(bw + 0.26, 0.08, r * 2.3 + 0.06, s.accent, 0, y + ch + 0.26, cz);
  // 지붕: 몸과 현관을 함께 덮는 낮은 맞배. 박공이 앞을 본다.
  k.at(0, 0, (zb + zf) / 2, 0, () => civ.roof(c, bw, zf - zb, wall, ridge, { turn: true, room }));
  k.stage(3, 2); roundel(k, clamp(rr * 0.26, 0.2, 0.75), s.trim, s.accent, 0, wall + rr * 0.42, zf + 0.02); // 박공의 둥근 돋을새김
  // 연기 다락: 용마루 위의 작은 집. 창으로 화톳불 빛이 샌다.
  k.glowAs(GLOW.ember, () => place(c, 0, bz, lw, ld, ly, H, { roof: 'small', turn: true, floors: 1, sill: ridge - ly + 0.25, room: 3 }));
  k.spot('thin', 0, H, bz, 2);
  // 계단 양옆의 받침돌과 불 그릇, 기단 위의 깃발
  const fx = sw / 2 + 0.6, fzz = pz + pd / 2 + Math.min(0.5, run * 0.4);
  for (const q of [-1, 1]) {
    if (run > 1) { k.stage(0).box(0.9, ph * 0.6, 0.9, s.base, q * fx, y0, fzz); fire(c, q * fx, y0 + ph * 0.6, fzz, 0.9); }
    standard(c, q * (pw / 2 - 0.45), y, pz + pd / 2 - 0.45, clamp(H * 0.4, 2.8, 8), W > 9 ? 1.2 : 0.9);
  }
  if (W > 9) civ.clutter(c, W / 2 - 2, D / 2 - 0.7, y0, 3);
}

/** 큰길: 세 칸 아치 문을 낸 회의당. 흰 돌 기단과 기둥 현관, 뒤로 물러난 위층, 꼭대기에 화톳불을 올린 등탑. 앞마당에는 돌길을 깐다. */
function hall2(c: Site): void {
  const { k, s, civ, w: W, d: D, h: H } = c, y0 = pad(c);
  const court = clamp(D * 0.07, 0.3, 1), ph = clamp(H * 0.06, 0.5, 1.4), run = Math.round(ph / MAN.step) * 0.3, pw = W - 0.6, pd = D - 0.5 - run - court, pz = -D / 2 + 0.25 + pd / 2, sw = clamp(W * 0.52, 2.2, 8.6);
  let y = y0;
  k.at(0, 0, pz, 0, () => { y = civ.podium(c, pw, pd, ph, y0, sw); });
  k.stage(0).piece(() => { const n = Math.max(1, Math.round(sw / 1.5)); for (const u of bays(sw, 1.5)) k.box(sw / n - 0.12, 0.05, court + 0.1, shade(s.pave, 0.06), u, y0 - 0.01, D / 2 - 0.3 - court / 2); }); // 앞마당의 돌길
  const porch = clamp(pd * 0.16, 0.5, 1.7), bw = pw - 0.8, bd = pd - 0.35 - porch, bz = pz - pd / 2 + 0.2 + bd / 2, fz = bz + bd / 2;
  const h1 = (H - y) * 0.4, floors = Math.max(1, Math.round(h1 / 3.1)), w2 = bw * 0.6, d2 = bd * 0.62, y1 = y + h1, y2 = y1 + 0.6, ridge = H - clamp(H * 0.19, 1.5, 4.6) + 0.5;
  const pwid = Math.min(bw * 0.64, 9.4), prise = civ.rise(c, pwid, porch, { roof: 'small', turn: true, room: 0.5 }), chh = Math.max(MAN.door + 0.2, h1 - prise - 1), r = clamp(chh / 19, 0.16, 0.34), na = bw > 8 ? 3 : 1;
  // 뼈대: 위층을 받치는 안쪽 기둥 넷(아래층 벽이 서면 가려진다)
  k.stage(1);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.frustum(0.44, 0.44, y2 - y, 0.4, 0.4, s.base, q * (w2 / 2 - 0.2), y, bz + v * (d2 / 2 - 0.2));
  // 아래층: 벽돌과 회반죽, 아치 창. 위층 둘레로 낮은 기와지붕이 오른다.
  place(c, 0, bz, bw, bd, y, y1 + 0.9, { roof: 'under', inner: [w2, d2], gap: [0, pwid + 0.4, floors], room: 0.45 });
  // 세 칸 아치 문: 흰 돌 테, 어두운 안, 깊은 곳의 화톳불 빛, 문 위의 금빛 돋을새김
  const aw = na > 1 ? clamp(pwid * 0.2, 1.4, 2.2) : MAN.doorW, ah = clamp(chh - 1.2, MAN.door, aw * 2.3), sp = na > 1 ? (pwid - 1.2) / 3 : 0;
  k.stage(2, 1);
  for (let i = 0; i < na; i++) k.piece(() => {
    const x = (i - (na - 1) / 2) * sp, sy = y + ah - aw / 2, lw = aw * 0.2;
    k.arch(x, y, fz + 0.03, aw + 0.4, ah + 0.2, s.base).arch(x, y, fz + 0.05, aw, ah, NIGHT); // 흰 돌 테와 어두운 안
    k.box(aw, 0.12, 0.08, s.base, x, sy - 0.06, fz + 0.08).glowAs(GLOW.ember, () => k.arch(x, sy + 0.1, fz + 0.07, aw * 0.76, aw * 0.38, LAMP, 0, true)); // 가로대와 그 위의 불빛 드는 반달 창
    for (const q of [-1, 1]) for (const v of [0.28, 0.7]) k.box(lw, sy - 0.08 - y, 0.07, s.leaf, x + q * (aw / 2 - lw / 2), y, fz + 0.09).box(lw + 0.02, 0.08, 0.09, BRONZE, x + q * (aw / 2 - lw / 2), y + (sy - y) * v, fz + 0.09); // 열어 둔 문짝과 놋쇠 띠
    k.bead(0.2, s.trim, x, y + ah + 0.55, fz + 0.04);
  });
  // 현관: 세로 홈 기둥과 흰 돌 도리, 작은 박공지붕
  const cz = fz + porch - r - 0.1, zf = cz + r * 1.2, xs = na > 1 ? [-1.5, -0.5, 0.5, 1.5].map(v => v * sp) : [-1, 1].map(v => v * (pwid / 2 - r - 0.1)), ey = y + chh + 0.55;
  k.stage(1);
  for (const x of xs) civ.column(c, x, cz, y, chh, r);
  k.piece(() => { k.box(pwid, 0.55, r * 2.4, s.base, 0, y + chh, cz); for (const q of [-1, 1]) k.box(r * 2.2, 0.55, cz - fz, s.base, q * (pwid / 2 - r * 1.2), y + chh, (cz + fz) / 2); });
  k.stage(2, 1).piece(() => { for (const u of bays(pwid - 0.6, 0.9)) k.bead(0.1, s.trim, u, y + chh + 0.28, zf + 0.02); }); // 도리의 금빛 구슬 줄
  k.at(0, 0, (fz + zf) / 2, 0, () => civ.roof(c, pwid, zf - fz, ey, ey + prise, { roof: 'small', turn: true, room: 0.5 }));
  k.stage(3, 2); roundel(k, clamp(prise * 0.28, 0.16, 0.5), s.trim, s.accent, 0, ey + prise * 0.4, zf + 0.02);
  // 위층: 물러난 몸과 박공이 앞을 보는 지붕
  place(c, 0, bz, w2, d2, y2, ridge, { roof: 'main', turn: true, room: 3 });
  // 등탑: 네 귀 기둥과 아치, 낮은 뿔 지붕. 안에 화톳불이 탄다.
  const lw = clamp(w2 * 0.36, 1.2, 3.2), ly = ridge - 0.5, lt = H - 0.35, lh = (lt - ly - 0.5) * 0.7, t = clamp(lw * 0.16, 0.2, 0.5);
  k.at(0, 0, bz, 0, () => {
    k.stage(3, 0).box(lw + 0.3, 0.5, lw + 0.3, s.base, 0, ly, 0);
    for (const q of [-1, 1]) for (const v of [-1, 1]) k.box(t, lh, t, s.base, q * (lw / 2 - t / 2), ly + 0.5, v * (lw / 2 - t / 2));
    for (const f of faces(lw, lw)) onFace(k, f, 0, ly + 0.5, -t / 2, () => archWall(c, lw - t * 2, lh - 0.3, t, 0, Math.min((lw - t * 2) / 2, lh * 0.4), s.wall, 0.3, s.base, 3));
    k.stage(3, 1).box(lw + 0.36, 0.2, lw + 0.36, s.base, 0, ly + 0.5 + lh, 0).frustum(lw + 0.5, lw + 0.5, lt - ly - 0.7 - lh, 0, 0, s.roof, 0, ly + 0.7 + lh, 0);
    k.stage(3, 2).bead(0.2, GOLD, 0, lt + 0.1, 0);
  });
  fire(c, 0, ly + 0.5, bz, clamp(lw * 0.36, 0.5, 1.1));
  k.spot('thin', 0, lt + 0.25, bz, 2);
  // 기단 앞의 깃발과 월계수 화분, 앞마당의 놋쇠 등잔
  for (const q of [-1, 1]) {
    standard(c, q * (pw / 2 - 0.5), y, pz + pd / 2 - 0.45, clamp(H * 0.34, 2.8, 8.5), W > 9 ? 1.2 : 0.9);
    if (W <= 9) continue;
    const gx = q * (pwid / 2 + 0.9), lx = q * (sw / 2 + 0.75), lz = D / 2 - 0.3 - court * 0.5;
    k.stage(3, 3).piece(() => k.drum(0.34, 0.4, 0.55, 8, s.base, gx, y, fz + porch * 0.5, false).cone(0.46, 1.3, 6, '#5f8f3e', gx, y + 0.55, fz + porch * 0.5));
    k.piece(() => k.box(0.5, 1, 0.5, s.base, lx, y0, lz).drum(0.05, 0.08, 0.9, 6, BRONZE, lx, y0 + 1, lz, false).lamp(lx, y0 + 1.9, lz, 1.5, BRONZE));
  }
  if (W > 9) civ.clutter(c, W / 2 - 1.6, D / 2 - 0.75, y0, 2);
}

/**
 * 첫불의 곳간: 땅의 물기와 쥐를 피해 통나무 다리 위에 올린 타원 다락. 긴 마루의 가파른 이엉을 얹고, 넓은 문으로 통나무 비탈이 오른다.
 * 다리 사이가 비어 보이고 앞마당에 통나무와 자루가 쌓여 있어, 고깔 지붕의 살림집과 멀리서도 구별된다.
 */
function granary0(c: Site): void {
  const { k, s, level, w: W, d: D, h: H } = c, y0 = pad(c);
  const front = clamp(D * 0.36, 0.9, 2.6), pw = W - 0.9, pd = D - 0.6 - front, pz = -D / 2 + 0.3 + pd / 2, ph = clamp(H * 0.17, 0.7, 1.1), y = y0 + ph, fz = pz + pd / 2;
  k.stage(1);
  for (let i = 0; i < 8; i++) { // 통나무 다리와 쥐 막이 돌: 마루 가장자리를 따라 세워 다리 사이가 비어 보인다
    const a = ((i + 0.5) / 8) * TAU, x = Math.sin(a) * (pw / 2 - 0.42), z = pz + Math.cos(a) * (pd / 2 - 0.42);
    k.piece(() => k.drum(0.17, 0.21, ph - 0.16, 6, PEELED, x, y0, z, false).drum(0.34, 0.3, 0.07, 6, s.base, x, y - 0.23, z));
  }
  k.drum(1, 1, 0.16, 12, PLANK, 0, y - 0.16, pz, true, pw / 2, pd / 2); // 널 마루
  const dw = clamp(pw * 0.32, MAN.doorW, 2.3);
  place(c, 0, pz, pw - 0.5, pd - 0.45, y, H, { door: [0, dw, MAN.door], long: true, room: 0.3 });
  ramp(k.stage(0), dw + 0.2, ph, Math.min(front - 0.5, ph * 1.9), PLANK, 0, y0, fz - 0.06); // 짐을 지고 오르는 널 비탈
  // 앞마당의 자재 더미: 곳간을 멀리서 알아보는 표시다. 왼쪽에 통나무, 오른쪽에 돌과 자루. 등급이 오르면 더 쌓인다.
  const zf = D / 2 - 0.25, lx = (W / 2 - 0.3 + dw / 2 + 0.35) / 2, lw = W / 2 - 0.3 - dw / 2 - 0.5;
  k.stage(3, 3);
  logs(k, -lx, y0, zf - 0.6, Math.min(2.3, lw + 0.2), 6);
  if (lw > 1.2) stack(k, 'stone', lx, y0, zf - 1.5, 3, level > 1 ? 3 : 2);
  sack(k, lx - 0.4, y0, zf - 0.45, 1.1); sack(k, lx + 0.25, y0, zf - 0.3, 1, '#c8ab74'); sack(k, lx - 0.1, y0 + 0.42, zf - 0.4, 0.9);
  for (const q of [-1, 1]) k.pot(q * (dw / 2 + 0.55), y0, fz + 0.3, 1.7, q > 0 ? '#b8693f' : '#c98a58', s.trim);
  if (level > 1 && lw > 1.2) { logs(k, -lx, y0, zf - 1.75, Math.min(1.9, lw), 3, 0, shade(PEELED, -0.05)); crate(k, lx + 0.8, y0, zf - 0.5, 0.62, 0.3); }
  if (level > 2 && lw > 1.2) { barrel(k, lx - 1.05, y0, zf - 0.35); crate(k, lx + 0.76, y0 + 0.62, zf - 0.47, 0.5, 0.7, '#c69658'); }
}

export const special: Civ['special'] = { hall: c => [hall0, hall1, hall2][c.era](c), storehouse: c => (c.era === 0 ? granary0(c) : false) };
