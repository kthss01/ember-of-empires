import { archWall, barrel, bays, bench, BRONZE, clamp, clear, crate, door, dummy, faces, frame, gable, joints, LAMP, lifts, LOG, merlons, NIGHT, onFace, openings, reach, type RoofLook, ROPE, roundel, shade, skirt, spears, steps, stoneTower, TAU, thatch, timberTower } from './common';
import { special } from './romeSpecial';
import type { Block, BlockOpt, Civ, RoofKind, Site, Style } from './types';

// 로마 (안쪽 아이디 `moru`). 모습의 기준은 문명 설계 글(docs/08-civilizations.md)의 "3. 로마"이다.
// 첫불은 진흙을 바른 타원 오두막과 가파른 이엉, 돌터는 아래가 네모 돌이고 위는 회반죽인 벽과 낮은 붉은 기와 맞배,
// 큰길은 붉은 벽돌과 회반죽, 반원 아치 창, 흰 돌 기둥. 유적 하나를 그대로 베끼지 않고, 확인한 모양의 규칙만 써서 새로 그린다.
// 첫불의 집은 쓰임마다 윤곽이 다르다: 살림집은 뾰족한 고깔 이엉, 여럿이 쓰는 긴 집(수련터)은 긴 마루에 엇건 나무가 줄지어 선 가파른 이엉, 곳간은 통나무 다리 위에 올린 다락(romeSpecial).
const styles: [Style, Style, Style] = [
  { wall: '#c9ac7c', frame: '#6a4a32', base: '#a08a68', pave: '#a8926e', roof: '#b39a5e', roof2: '#8b7440', trim: '#8a6a42', accent: '#7a4a32', leaf: '#5a4030' },
  { wall: '#e2d3b4', frame: '#7a5136', base: '#b9a37c', pave: '#b8a688', roof: '#b4573a', roof2: '#8f4029', trim: '#8c2f28', accent: '#2f2a28', leaf: '#6b4028' },
  { wall: '#ece2cf', frame: '#b5583c', base: '#cfc6b4', pave: '#d8d0c0', roof: '#b9543a', roof2: '#933d29', trim: '#d9ab4a', accent: '#a8282c', leaf: '#7c4a2c' },
];
const PEELED = '#b99c70';

const look = (c: Site, small: boolean): RoofLook => ({ tone: c.s.roof, tone2: c.s.roof2, board: c.era === 1 ? c.s.frame : c.s.base, every: small ? 0.95 : 1.2, end: c.s.wall });
/** 지붕이 차지할 높이. max는 벽을 사람 키만큼 남기고 쓸 수 있는 높이 */
function riseOf(c: Site, w: number, d: number, kind: RoofKind, turn: boolean, room: number, max: number): number {
  if (kind === 'none') return 0;
  if (kind === 'under') return Math.min(0.9, Math.max(0.4, max));
  if (c.era === 0) return clamp(Math.min(w, d) * 0.52, 1.1, Math.max(1.1, max)); // 45도쯤의 가파른 이엉
  return Math.min(((turn ? w : d) / 2 + Math.min(0.6, room + c.eave)) * (c.era === 1 ? 0.33 : 0.37), Math.max(0.5, max)); // 18도, 20도의 낮은 맞배
}

const rise = (c: Site, w: number, d: number, o: BlockOpt = {}): number => riseOf(c, w, d, o.roof ?? 'main', !!o.turn, o.room ?? 0.3, 99);

function roof(c: Site, w: number, d: number, y: number, top: number, o: BlockOpt = {}): void {
  const { k, s, era } = c, kind = o.roof ?? 'main', rise = top - y, room = o.room ?? 0.3;
  if (kind === 'none' || rise < 0.1) return;
  if (era === 0) { // 가파른 이엉. 큰 지붕은 용마루에 X로 엇건 나무가 나온다(그 끝이 top이다).
    const e = reach(c, 0.4, y, room), main = kind === 'main' && rise > 1.2;
    thatch(c, w / 2 + e, d / 2 + e, y - 0.16, rise + 0.16 - (main ? 0.36 : 0), s.roof, s.roof2, main ? s.frame : undefined, kind === 'main' ? 12 : 8, isLong(w, d, o) ? (w - d) * 0.85 : 0);
    return;
  }
  const lk = look(c, kind !== 'main');
  if (kind === 'under') { const [iw, id] = o.inner ?? [w * 0.6, d * 0.6]; skirt(c, w, d, y, rise, reach(c, 0.5, y, room), iw, id, lk); return; }
  const over = reach(c, kind === 'main' ? 0.6 : 0.35, y, room), verge = reach(c, 0.3, y, room), W = o.turn ? d : w, D = o.turn ? w : d;
  k.at(0, 0, 0, o.turn ? Math.PI / 2 : 0, () => {
    gable(c, W, D, y, rise, over, verge, lk);
    k.stage(3, 2);
    for (const v of [-1, 1]) k.box(W + verge * 2 + 0.04, 0.16, 0.14, era === 1 ? s.trim : s.roof2, 0, y - 0.06, v * (D / 2 + over)); // 처마 끝의 막새 띠
    if (kind !== 'main' || rise < 0.9) return;
    for (const q of [-1, 1]) { // 박공의 꾸밈: 돌터는 바람 구멍, 큰길은 금빛 둥근 돋을새김
      const X = q * (W / 2 + 0.02), a = 0.16;
      if (era === 1) k.quad([X, y + rise * 0.24, q * a], [X, y + rise * 0.24, -q * a], [X, y + rise * 0.58, -q * a], [X, y + rise * 0.58, q * a], NIGHT);
      else { k.bead(0.18, s.trim, q * (W / 2 + verge - 0.2), top - 0.1, 0); roundel(k, clamp(rise * 0.24, 0.16, 0.6), s.trim, s.accent, X, y + rise * 0.4, 0, (q * Math.PI) / 2); }
    }
  });
}

/** 긴 집인가: 마루가 길게 뻗을 만큼 길쭉할 때만 */
const isLong = (w: number, d: number, o: BlockOpt): boolean => !!o.long && (o.roof ?? 'main') === 'main' && w > d * 1.5;
/** 첫불: 말뚝을 둘러 박고 나뭇가지를 엮어 진흙을 바른 타원 오두막. 긴 집(long)은 벽을 낮게 두고 가파른 지붕이 긴 마루로 모인다. */
function hut(c: Site, w: number, d: number, y: number, top: number, o: BlockOpt): Block {
  const { k, s } = c, kind = o.roof ?? 'main', room = o.room ?? 0.3, rx = w / 2, rz = d / 2;
  const rise = isLong(w, d, o) ? clamp(top - y - 2.6, 1.1, d * 1.2) : riseOf(c, w, d, kind, false, room, top - y - 2.75), h = top - y - rise, n = Math.max(7, Math.round((rx + rz) * 1.3));
  k.stage(1);
  for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * TAU; k.drum(0.08, 0.12, h + 0.04, 5, s.frame, Math.sin(a) * rx * 0.99, y, Math.cos(a) * rz * 0.99, false); }
  k.drum(1, 1, 0.16, 12, s.frame, 0, y + h - 0.16, 0, false, rx, rz);
  k.stage(2); // 가운데가 부른 벽을 세 켜로
  const col = [s.base, s.wall, shade(s.wall, 0.035)], belly = [[0.945, 0.975], [0.975, 0.975], [0.975, 0.95]];
  for (let i = 0; i < 3; i++) k.drum(belly[i][1], belly[i][0], h / 3, 12, col[i], 0, y + (h * i) / 3, 0, true, rx, rz);
  let face = rz;
  if (o.door) {
    const [x, dw, dh] = o.door, tall = Math.min(dh, h - 0.3);
    face = rz * Math.sqrt(Math.max(0.1, 1 - (x / rx) ** 2)) * 0.955;
    door(c, x, y, (dw < 2 ? face : (face / 0.955) * 0.985) - 0.03, dw, tall, s.frame, s.leaf, { glow: dw < 2, open: dw >= 2, t: 0.18 }); // 넓은 문(곳간)은 열어 둔다. 어두운 안이 부른 벽에 묻히지 않게 조금 앞에 세운다
    if (dw < 2) k.stage(3, 3).cloth([x - dw * 0.47, y + tall * 0.98, face + 0.125], [dw * 0.46, 0, 0], [0, -tall * 0.56, 0], c.cloth, 'wall'); // 문에 드리운 천
    if (room >= 0.8) { // 작은 현관: 기둥 둘과 이엉 처마
      const z = face + Math.min(0.9, room - 0.15);
      k.stage(1);
      for (const q of [-1, 1]) column(c, x + q * (dw / 2 + 0.32), z, y, tall + 0.1, 0.11);
      k.stage(3, 2).box(dw + 1.1, 0.14, z - face + 0.5, s.roof2, x, y + tall + 0.2, (z + face) / 2 - 0.05);
    }
  }
  roof(c, w, d, y + h, top, o);
  return { wall: y + h, top, face };
}

/** 넓은 벽이 비어 보이지 않게 벽을 나눈다. 돌터: 아래 돌 켜의 이음새와 회반죽 벽의 샛기둥. 큰길: 벽돌 줄눈과 돌 띠, 칸 사이의 납작 기둥 */
function dress(c: Site, w: number, d: number, y: number, h: number, floors: number, o: BlockOpt): void {
  const { k, s, era } = c, low = h / 3;
  if (era === 1) joints(c, w, d, y, low, low > 1.6 ? 3 : 2, 1.2, shade(s.base, -0.1));
  else { k.stage(2, 1); for (const v of [1, 2]) k.box(w + 0.03, 0.04, d + 0.03, shade(s.frame, 0.09), 0, y + (low * v) / 3 - 0.02); k.box(w + 0.16, 0.12, d + 0.16, s.base, 0, y + low - 0.06); }
  k.stage(2, 1);
  for (const f of faces(w, d)) {
    const us = bays(f.len - 0.9, o.bay ?? 2.3);
    for (let i = 1; i < us.length; i++) {
      const u = (us[i - 1] + us[i]) / 2;
      if (!f.side && (clear(o, u, 0, 0.45) || clear(o, u, floors - 1, 0.45))) continue;
      onFace(k, f, u, y, 0, () => k.piece(() => {
        if (era === 1) k.box(0.14, h - low - 0.74, 0.05, s.frame, 0, low + 0.02, 0.025); // 회반죽 벽을 나누는 나무 샛기둥
        else k.box(0.32, h - 0.2, 0.08, s.base, 0, 0, 0.04).box(0.44, 0.22, 0.12, s.base, 0, 0, 0.06).box(0.44, 0.14, 0.12, s.base, 0, h - 0.44, 0.06); // 납작 기둥
      }));
    }
  }
}

function block(c: Site, w: number, d: number, y: number, top: number, o: BlockOpt = {}): Block {
  const { k, s, era } = c, kind = o.roof ?? 'main', room = o.room ?? 0.3;
  if (era === 0) return hut(c, w, d, y, top, o);
  const rise = riseOf(c, w, d, kind, !!o.turn, room, top - y - 2.7), h = top - y - rise, floors = o.floors ?? Math.max(1, Math.round(h / 3.1)), sh = h / floors, face = d / 2;
  // 뼈대: 돌터는 나무 기둥과 도리, 큰길은 흰 돌 귓기둥과 납작 기둥
  frame(c, w, d, h, y, era === 1 ? s.frame : s.base, { t: era === 1 ? 0.28 : 0.42 });
  // 벽 세 켜: 돌터는 아래가 네모 돌이고 위는 회반죽, 큰길은 아래가 붉은 벽돌
  lifts(c, w, d, h, y, [era === 1 ? s.base : s.frame, s.wall, shade(s.wall, 0.03)]);
  k.stage(2);
  for (let i = 1; i < floors; i++) k.box(w + 0.14, 0.16, d + 0.14, era === 1 ? s.frame : s.base, 0, y + i * sh - 0.08);
  if (era === 1) k.box(w + 0.1, 0.24, d + 0.1, s.trim, 0, y + h - 0.6).box(w + 0.1, 0.1, d + 0.1, s.accent, 0, y + h - 0.72); // 붉고 검은 띠
  else k.box(w + 0.34, 0.22, d + 0.34, s.base, 0, y + h - 0.22); // 흰 돌 처마돌림
  dress(c, w, d, y, h, floors, o);
  const wh = era === 1 ? 1.1 : clamp(sh - 1.5, 0.9, 1.7); // 창의 높이. 창턱은 창이 층 안에 들도록 낮춘다.
  openings(c, w, d, y, h, floors, { ...o, sill: Math.max(0.3, Math.min(o.sill ?? Math.min(1.05, sh * 0.34), sh - wh - 0.5)) }, (i, _last, blind) => {
    if (era === 1) { if (blind) k.box(0.5, 0.1, 0.1, s.frame, 0, 0.34, 0.02).quad([-0.16, 0.44, 0.03], [0.16, 0.44, 0.03], [0.16, 0.9, 0.03], [-0.16, 0.9, 0.03], NIGHT); else k.pane(0, 0, 0, 0.7, i ? wh : 0.9, s.frame); } // 작은 바깥 창. 막힌 면에는 바람 구멍만 낸다.
    else if (blind) k.arch(0, 0, 0.03, 1.06, wh, s.base).arch(0, 0.12, 0.05, 0.78, wh - 0.24, shade(s.wall, -0.1)); // 막힌 아치(벽감)
    else k.arch(0, 0, 0.03, 1.06, wh, s.base).arch(0, 0.12, 0.05, 0.78, wh - 0.24, LAMP, 0, true).box(1.24, 0.09, 0.16, s.base, 0, -0.09, 0.08); // 반원 아치 창과 창턱
  });
  if (o.door) {
    const [x, dw, dh] = o.door, r = dw / 2 + 0.25;
    door(c, x, y, face, dw, dh, era === 1 ? s.frame : s.base, s.leaf, { bar: BRONZE, t: era === 1 ? 0.2 : 0.28, glow: dw < 2, open: dw >= 2.4 });
    if (era === 1) k.stage(2, 1).box(dw + 1, 0.14, 0.5, s.base, x, y + dh + 0.22, face + 0.2);
    else if (dh + r + 0.7 < sh) k.stage(2, 1).arch(x, y + dh + 0.3, face + 0.04, r * 2, r, s.accent).arch(x, y + dh + 0.36, face + 0.06, r * 2 - 0.36, r - 0.18, LAMP, 0, true); // 문 위의 반달 창
  }
  roof(c, w, d, y + h, top, o);
  return { wall: y + h, top, face };
}

function column(c: Site, x: number, z: number, y: number, h: number, r = 0.24): void {
  const { k, s, era } = c;
  k.piece(() => {
    if (era === 0) k.drum(r * 0.8, r, h, 6, PEELED, x, y, z, false); // 껍질 벗긴 통나무
    else if (era === 1) { // 민무늬 둥근 기둥. 위로 가늘어지고 머리가 납작하다.
      k.drum(r * 1.3, r * 1.35, 0.14, 8, s.pave, x, y, z, false).drum(r * 0.82, r, h - 0.44, 8, s.pave, x, y + 0.14, z, false);
      k.drum(r * 1.4, r * 0.84, 0.16, 8, s.pave, x, y + h - 0.3, z, false).box(r * 3, 0.14, r * 3, s.pave, x, y + h - 0.14, z);
    } else { // 네모 받침, 세로 홈 기둥, 잎이 두 층인 머리
      k.box(r * 2.8, 0.2, r * 2.8, s.base, x, y, z).drum(r * 0.84, r, h - 0.7, 10, s.pave, x, y + 0.2, z, false);
      k.drum(r * 1.2, r * 0.86, 0.2, 8, s.trim, x, y + h - 0.5, z, false).drum(r * 1.5, r * 1.05, 0.18, 8, s.trim, x, y + h - 0.3, z, false).box(r * 3.1, 0.12, r * 3.1, s.base, x, y + h - 0.12, z);
    }
  });
}

function podium(c: Site, w: number, d: number, h: number, y: number, stairs = 0): number {
  const { k, s, era } = c;
  k.stage(0);
  if (era === 0) k.slab(w, h, d, 0.3, s.base, 0, y, 0, 0.05).slab(w + 0.3, Math.min(0.08, h * 0.5), d + 0.3, 0.3, '#6b5a44', 0, y); // 낮은 바닥과 가장자리 도랑
  else if (era === 1) k.slab(w, h * 0.5, d, 0.12, s.base, 0, y).slab(w - 0.3, h * 0.5, d - 0.3, 0.12, s.pave, 0, y + h * 0.5); // 네모 돌 두 단
  else k.slab(w, 0.22, d, 0.1, s.pave, 0, y).slab(w - 0.16, h - 0.36, d - 0.16, 0.1, s.base, 0, y + 0.22).slab(w, 0.14, d, 0.1, s.pave, 0, y + h - 0.14); // 흰 돌 기단
  if (stairs) {
    const run = steps(c, stairs, h, s.pave, 0, y, d / 2, era === 2 ? 0.3 : 0.28);
    if (era === 2 && h > 0.5) for (const q of [-1, 1]) k.stage(0).box(0.4, h + 0.1, run, s.base, q * (stairs / 2 + 0.2), y, d / 2 + run / 2);
  }
  return y + h;
}

/** 창 없는 돌 몸의 이음새. 돌터: 온 높이에 다듬은 돌의 줄. 큰길: 아래 켜는 벽돌 줄눈, 위쪽 회반죽에는 붉은 벽돌 띠 한 줄 */
function course(c: Site, w: number, d: number, y: number, h: number, lean: number, sides?: number[]): void {
  const { k, s, era } = c;
  if (era === 0) return;
  if (era === 1) return joints(c, w, d, y, h, 3 * Math.max(1, Math.round(h / 2.7)), 1.2, shade(s.base, -0.12), lean, sides);
  joints(c, w, d, y, h / 3, Math.max(2, Math.round(h / 2.4)), 0.9, shade(s.base, -0.1), lean / 3, sides);
  const lw = !sides || sides.includes(1) || sides.includes(3) ? 2 : 0, ld = !sides || sides.includes(0) || sides.includes(2) ? 2 : 0, v = 0.82;
  k.stage(2, 1).box(lw ? w + (0.025 - lean * v) * lw : w - 0.02, 0.2, ld ? d + (0.025 - lean * v) * ld : d - 0.02, s.frame, 0, y + h * v - 0.1); // 꾸미지 않는 쪽의 끝은 벽 끝면 안에 둔다
}

function shaft(c: Site, w: number, y: number, top: number): { y: number; w: number } {
  const { s, era } = c;
  if (era === 0) return timberTower(c, w, y, top, s.frame, s.trim); // 네모 나무 망루
  const lean = (top - y) * 0.03, out = stoneTower(c, w, y, top, era === 1 ? [shade(s.base, -0.04), s.base, shade(s.base, 0.04)] : [s.frame, s.wall, shade(s.wall, 0.03)], era === 1 ? s.pave : s.base, era === 1 ? s.pave : s.base, lean);
  course(c, w, w, y, top - y, lean);
  return out;
}

function parapet(c: Site, len: number, t: number, y: number): number {
  const { k, s, era } = c;
  if (era === 0) { // 말뚝을 엮은 가슴막이
    const z = t / 2 - 0.08;
    k.stage(3, 2).piece(() => { for (const u of bays(len, 1.2, 2)) k.frustum(0.12, 0.12, 1.15, 0.09, 0.09, s.frame, u, y, z); k.box(len, 0.7, 0.07, s.trim, 0, y + 0.25, z).box(len, 0.09, 0.12, s.frame, 0, y + 0.98, z); });
    return y + 1.15;
  }
  return merlons(c, len, t, y, era === 1 ? s.base : s.wall, { cap: era === 2 ? s.base : undefined }); // 네모 총안
}

/** 살림 소품을 x를 따라 한 줄로 놓는다(너비 2.6m, 깊이 0.8m 안). */
function clutter(c: Site, x: number, z: number, y = 0, n = 3): void {
  const { k, s, era } = c;
  k.stage(3, 3);
  k.pot(x, y, z, 2.1, '#b8693f', s.trim);
  if (n > 1) k.pot(x + 0.6, y, z + 0.08, 1.6, '#c98a58', s.accent);
  if (n > 2) { if (era === 0) k.piece(() => { for (const q of [-1, 1]) k.frustum(0.09, 0.09, 1.4, 0.07, 0.07, PEELED, x - 0.8 + q * 0.42, y, z); k.box(1, 0.07, 0.07, PEELED, x - 0.8, y + 1.3, z).box(0.74, 0.6, 0.05, '#e6dcc6', x - 0.8, y + 0.68, z); }); else crate(k, x - 0.78, y, z, 0.66, 0.2); } // 양털 말리는 틀 또는 상자
  if (n > 3) { if (era === 2) k.piece(() => k.drum(0.05, 0.09, 1.3, 6, BRONZE, x + 1.1, y, z, false).lamp(x + 1.1, y + 1.3, z, 1.4, BRONZE)); else barrel(k, x + 1.1, y, z - 0.02, 0.9); } // 놋쇠 등잔
}

/** 수련터 마당: 뒤쪽에는 가운데 길 양쪽으로 가죽 천막을 줄지어 치고, 앞쪽에는 짚 인형과 창 걸이를 둔다(울 너머로 보인다). */
function drill(c: Site, x0: number, x1: number, z0: number, z1: number, y: number): void {
  const { k, s } = c, lane = Math.min(2.6, (x1 - x0) * 0.3), deep = z1 - z0, span = (x1 - x0 - lane) / 2, tz = deep > 4 ? Math.min(2.6, deep * 0.55) : deep, rows = 1, dz = tz;
  for (const q of [-1, 1]) {
    const per = Math.max(1, Math.min(2, Math.floor(span / 1.9))), dx = span / per;
    for (let i = 0; i < per; i++) for (let j = 0; j < rows; j++) {
      const x = q * (lane / 2 + dx * (i + 0.5)), z = z0 + dz * (j + 0.5), a = Math.min(1.05, dx * 0.42), b = Math.min(1.3, dz * 0.44), h = 1.9;
      k.stage(1).beam([x, y, z - b], [x, y + h + 0.15, z - b], 0.08, s.frame).beam([x, y, z + b], [x, y + h + 0.15, z + b], 0.08, s.frame);
      k.stage(3, 1).piece(() => { // 가죽 천막: 두 면과 뒷면
        const tent = (i + j) % 2 ? '#c9b48c' : '#bfa67c';
        k.quad([x + a, y, z + b], [x + a, y, z - b], [x, y + h, z - b], [x, y + h, z + b], tent).quad([x - a, y, z - b], [x - a, y, z + b], [x, y + h, z + b], [x, y + h, z - b], tent);
        k.tri([x - a, y, z - b], [x, y + h, z - b], [x + a, y, z - b], shade(tent, -0.08)).tri([x + a, y, z + b], [x, y + h, z + b], [x + a * 0.3, y, z + b], shade(tent, -0.05)).tri([x - a, y, z + b], [x - a * 0.3, y, z + b], [x, y + h, z + b], shade(tent, -0.05));
      });
    }
  }
  k.stage(3, 3);
  if (deep - tz < 1.5) { bench(k, 0, y, z0 + 0.4, Math.min(1.5, lane * 0.6), 0, s.frame); return; }
  const fz = z0 + tz + (deep - tz) * 0.5, fx = lane / 2 + span * 0.5;
  dummy(k, -fx, y, fz, s.frame, c.cloth, 0.3);
  if (span > 2.6) { if (c.era === 0) dummy(k, -fx + 1.5, y, fz + 0.25, s.frame, c.cloth, -0.4); spears(k, fx, y, fz, 4, 0, s.frame); } // 망대와 깃발이 느는 뒤 시대에는 인형을 하나만 둔다
}

/** 첫불의 마당 울: 끝을 뾰족하게 깎은 말뚝을 촘촘히 박고 새끼줄로 묶는다. 뒤 시대에는 공통 담을 쓴다. */
function fence(c: Site, x0: number, z0: number, x1: number, z1: number, y: number, h: number): boolean {
  if (c.era !== 0) return false;
  const { k } = c, dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz), n = Math.max(2, Math.round(len / 0.46)), sw = len / n;
  k.at((x0 + x1) / 2, y, (z0 + z1) / 2, Math.atan2(-dz, dx), () => {
    k.stage(2);
    for (let g = 0; g < n; g += 6) k.piece(() => {
      for (let i = g; i < Math.min(n, g + 6); i++) { const u = (i + 0.5) * sw - len / 2, hh = h - 0.3 - ((i * 7) % 3) * 0.08, tone = i % 2 ? LOG : shade(LOG, 0.05); k.frustum(sw * 0.94, 0.3, hh, sw * 0.84, 0.26, tone, u, 0, 0).frustum(sw * 0.84, 0.26, 0.3, 0, 0, shade(tone, 0.06), u, hh, 0); }
    });
    k.stage(3, 2).box(len, 0.08, 0.36, ROPE, 0, h * 0.6, 0);
  });
  return true;
}

/** 큰길의 성문: 쐐기돌을 두른 아치 */
function portal(c: Site, pw: number, ph: number, t: number, y: number): number {
  const { k, s, era } = c;
  if (era < 2) return 0;
  const top = archWall(c, pw, ph, t, y, clamp(ph - 2.6, 0.3, pw / 2), s.wall, 0.9, s.base);
  k.stage(2, 1).box(0.5, 0.7, t + 0.16, s.trim, 0, y + ph - 0.1); // 이맛돌
  return top;
}

export const rome: Civ = { name: '로마', styles, podium, block, rise, roof, column, shaft, parapet, course, clutter, drill, portal, fence, special };
