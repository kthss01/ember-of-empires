import { bays, bench, BRONZE, clamp, clear, crate, door, dummy, faces, frame, gable, hip, joints, ladder, LAMP, lifts, logs, mesh, NIGHT, onFace, onLean, openings, ramp, reach, type RoofLook, roundel, shade, slope, spears, steps, STRAW, TAU, thatch } from './common';
import type { Block, BlockOpt, Civ, RoofKind, Site, Style } from './types';

// 중국 (안쪽 아이디 `seori`). 모습의 기준은 문명 설계 글(docs/08-civilizations.md)의 "5. 중국"이다.
// 첫불(양사오): 바닥을 판 움집. 흙 둔덕 위로 낮은 진흙 벽만 보이고, 가파른 이엉이 땅 가까이 내려오며, 앞으로 맞배 지붕의 드나드는 길이 나온다.
// 돌터(전국과 진): 겹겹이 다진 흙단, 붉은 기둥 사이의 흰 흙벽과 구운 벽돌, 낮은 잿빛 기와 맞배와 곧은 용마루.
// 큰길(한): 흰 벽에 드러난 붉은 기둥과 들보, 세로 살창, 사방으로 흐르는 지붕과 곧고 깊은 처마, 기둥 위의 받침.
// 처마를 크게 치켜올리지 않고, 노란 유약 기와와 용 조각, 종이 등은 쓰지 않는다(뒤 시대의 것이다). 유적 하나를 베끼지 않고 모양의 규칙만 써서 새로 그린다.
// 첫불의 집은 쓰임마다 윤곽이 다르다: 살림집은 둥근 고깔, 넓은 문의 곳간은 짧은 마루로 모이는 네모 지붕, 여럿이 쓰는 긴 집(수련터)은 연기 구멍 덮개가 줄지어 선 긴 마루.
export const styles: [Style, Style, Style] = [
  { wall: '#b98a62', frame: '#5f452f', base: '#9a7a55', pave: '#a68a63', roof: '#a8925c', roof2: '#85713f', trim: '#2c2522', accent: '#a24a30', leaf: '#5a4030' },
  { wall: '#e6dcc6', frame: '#6d3a2c', base: '#b79a6c', pave: '#a9a08e', roof: '#6e757c', roof2: '#565c63', trim: '#c9973f', accent: '#3a55b4', leaf: '#7a2e24' },
  { wall: '#f0e8d8', frame: '#9c3328', base: '#c0a67a', pave: '#b0aca2', roof: '#5f676f', roof2: '#474e56', trim: '#d9b24c', accent: '#3a55b4', leaf: '#8c2f26' },
];
/** 구운 잿빛 벽돌, 불에 닿아 붉게 익은 흙, 엮은 나뭇가지 */
export const BRICK = '#918b7d', BAKED = '#8d4b36', WICKER = '#8c6f48';
/** 창과 기둥을 놓는 칸의 너비 */
const BAY = 2.1;

// ---------- 다진 흙과 기와 ----------

/**
 * 다진 흙의 켜: 몸(w × d, y에서 h까지. 꼭대기가 면마다 lean만큼 안으로 든다)의 면에 every 간격으로 가로줄을 긋는다.
 * holes면 켜 사이에 틀을 받쳤던 나무의 구멍을 줄지어 낸다. sides가 있으면 그 면에만(0 앞, 1 오른쪽, 2 뒤, 3 왼쪽) 긋고, 줄은 면의 끝에서 끝까지 간다.
 */
export function layers(c: Site, w: number, d: number, y: number, h: number, lean = 0, sides?: number[], every = 0.5, holes = false): void {
  const { k, s } = c, rows = Math.max(2, Math.round(h / every)), rh = h / rows, sl = lean / h, line = shade(s.base, -0.1), t = 0.035;
  k.stage(2, 1);
  for (const f of faces(w, d)) if (!sides || sides.includes(f.side)) onFace(k, f, 0, y, 0, () => k.piece(() => {
    const half = (yy: number): number => f.len / 2 - (sides ? 0 : sl * yy); // 네 면이 모두 기운 몸은 위로 갈수록 면이 좁아진다
    for (let i = 1; i < rows; i++) onLean(k, sl, -half(rh * i), half(rh * i), rh * i - t / 2, rh * i + t / 2, 0.012, line);
    if (holes) for (let i = 1; i < rows; i += 2) for (const u of bays(f.len - 0.9, 1.5)) onLean(k, sl, u - 0.07, u + 0.07, rh * (i + 0.3), rh * (i + 0.3) + 0.14, 0.014, NIGHT);
  }));
}
/** 담과 가슴막이 위에 얹는 기와 덮개: 두 물매와 마루. 길이 len으로 x를 따라 놓인다. y0은 처마 높이, y1은 마루 꼭대기, a는 처마까지의 반 너비 */
export function tileCap(c: Site, len: number, y0: number, y1: number, a: number): void {
  const { k, s } = c, L = len / 2, r = y1 - 0.06;
  k.piece(() => {
    k.box(len, 0.06, a * 2, s.roof2, 0, y0 - 0.05, 0);
    k.quad([-L, y0, a], [L, y0, a], [L, r, 0], [-L, r, 0], s.roof).quad([L, y0, -a], [-L, y0, -a], [-L, r, 0], [L, r, 0], s.roof);
    k.tri([L, y0, a], [L, y0, -a], [L, r, 0], s.roof2).tri([-L, y0, -a], [-L, y0, a], [-L, r, 0], s.roof2);
    k.box(len, 0.1, 0.12, s.roof2, 0, y1 - 0.1, 0);
  });
}

// ---------- 지붕 ----------

/** 지붕의 물매: 돌터 25도, 큰길 27도 */
const PITCH = [0, 0.466, 0.51];
/** 맞배지붕인가. 돌터의 지붕은 맞배이고(네모난 작은 지붕만 네 면이 한 점으로 모인다), 큰길의 지붕은 사방으로 흐르되 박공이 앞을 보는 큰 지붕(곳간)만 맞배로 둔다. */
const gabled = (c: Site, w: number, d: number, kind: RoofKind, turn: boolean): boolean =>
  c.era === 1 ? kind === 'main' || Math.max(w, d) > Math.min(w, d) * 1.3 : kind === 'main' && turn;
/** 지붕면 위로 솟는 용마루의 높이. 큰길의 큰 지붕은 마루의 양 끝이 조금 들린다. */
const crestOf = (c: Site, kind: RoofKind): number => (kind === 'main' ? (c.era === 2 ? 0.42 : 0.24) : 0.26);
/** 지붕이 차지할 높이. max는 벽을 사람 키만큼 남기고 쓸 수 있는 높이 */
function riseOf(c: Site, w: number, d: number, kind: RoofKind, turn: boolean, room: number, max: number): number {
  if (kind === 'none') return 0;
  if (kind === 'under') return Math.min(0.9, Math.max(0.4, max));
  if (c.era === 0) return clamp(Math.min(w, d) * 0.62, 1.2, Math.max(1.2, max)); // 가파른 이엉
  const main = kind === 'main', over = Math.min(main ? (c.era === 2 ? 1 : 0.7) : 0.42, room + c.eave - 0.09);
  const span = gabled(c, w, d, kind, turn) ? (turn || (!main && d > w * 1.3) ? w : d) : Math.min(w, d);
  return Math.min((span / 2 + over) * PITCH[c.era] + crestOf(c, kind), Math.max(0.6, max));
}
const rise = (c: Site, w: number, d: number, o: BlockOpt = {}): number => riseOf(c, w, d, o.roof ?? 'main', !!o.turn, o.room ?? 0.3, 99);
/** 잿빛 기와지붕의 색과 꾸밈. wood면 박공널을 나무로 둔다(맞배). */
const look = (c: Site, small: boolean, wood = false): RoofLook => ({ tone: c.s.roof, tone2: c.s.roof2, board: wood ? c.s.frame : c.s.roof2, every: small ? 0.56 : 0.7, end: c.s.wall, cap: c.s.roof2, t: 0.07 });

/**
 * 처마 끝의 막새: 기와등이 끝나는 자리마다 처마 끝에 작은 판을 세운다. 돌터는 반원, 큰길은 둥근 막새라 큰길 것이 더 높다(멀리서는 밝은 점의 줄로 보인다).
 * X, Z는 처마 끝까지의 반 너비와 반 깊이, sides는 처마가 있는 면(0 앞, 1 오른쪽, 2 뒤, 3 왼쪽)
 */
function tiles(c: Site, X: number, Z: number, y: number, every: number, sides: number[], st = 3): void {
  const { k, s, era } = c, v: number[] = [], r = 0.085, y0 = y - 0.03, y1 = y0 + (era === 1 ? 0.11 : 0.17);
  for (const side of sides) {
    const E = side % 2 ? Z : X, out = (side % 2 ? X : Z) + 0.012, n = Math.max(1, Math.round((E * 2) / every));
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) / n) * 2 * E - E;
      const p = (du: number, yy: number): number[] => (side === 0 ? [u + du, yy, out] : side === 2 ? [-(u + du), yy, -out] : side === 1 ? [out, yy, -(u + du)] : [-out, yy, u + du]);
      v.push(...p(-r, y0), ...p(r, y0), ...p(r, y1), ...p(-r, y0), ...p(r, y1), ...p(-r, y1));
    }
  }
  k.stage(st, 2);
  mesh(k, v, shade(s.roof, 0.16));
}
/** 용마루: 곧고 굵은 마루와 양 끝의 마구리. 큰길의 큰 지붕은 양 끝이 조금 들린다. half는 마루의 반 길이, y는 지붕면이 모이는 높이, h는 마루가 솟는 높이 */
function ridge(c: Site, half: number, y: number, h: number): void {
  const { k, s, era } = c, dark = shade(s.roof2, -0.04), up = era === 2 && h > 0.35;
  const e = up ? clamp(half * 0.09, 0.08, 0.18) : 0, run = clamp(half * 0.55, 0.5, 1.2); // 끝이 들리는 높이와 들리기 시작하는 자리. 짧은 마루는 조금만 든다
  k.stage(3, 2).piece(() => {
    k.box(half * 2 + 0.06, h - e - 0.07, 0.2, dark, 0, y + 0.04, 0);
    for (const q of [-1, 1]) {
      if (up) k.beam([q * Math.max(0, half - run), y + h - e - 0.13, 0], [q * (half + 0.05), y + h - 0.11, 0], 0.22, dark);
      else k.box(0.16, h, 0.3, s.roof, q * (half + 0.02), y, 0);
    }
  });
}
/**
 * 네모난 이엉 지붕: 처마(W × D)에서 x로 뻗은 마루(길이 ridge. 0이면 네모뿔)까지 두 겹으로 오른다. 서까래 장대 → 아래 겹 → 위 겹 → 마루를 덮은 짚단.
 * vents면 마루 위에 연기 구멍의 덮개가 줄지어 선다. 꼭대기가 y + rise에 온다.
 */
export function thatchHip(c: Site, W: number, D: number, y: number, rise: number, ridge = 0, vents = false): void {
  const { k, s } = c, r = clamp(ridge, 0, Math.max(0, W - 1.2)) / 2, cap = r > 0.15 ? (vents ? 0.42 : 0.14) : 0, R = rise - cap, top = y + R;
  const hx = (f: number): number => (r + (W / 2 - r) * f) * 2, hz = (f: number): number => D * f;
  k.stage(3, 0);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * W * 0.49, y + 0.02, v * D * 0.49], [q * r, top - 0.05, 0], 0.11, s.frame);
  k.stage(3, 1).frustum(hx(1), hz(1), R * 0.52, hx(0.6), hz(0.6), s.roof2, 0, y).frustum(hx(0.68), hz(0.68), R * 0.64, r * 2, 0, s.roof, 0, y + R * 0.36);
  if (!cap) return;
  k.stage(3, 2).box(r * 2 + 0.3, 0.2, 0.32, s.roof2, 0, top - 0.06);
  if (vents) for (const u of bays(r * 2, 2.4, 2)) k.frustum(0.8, 0.6, 0.3, 0.8, 0, shade(s.roof2, -0.05), u, top + 0.12, 0);
}

/**
 * 위층 둘레에 두르는 낮은 기와지붕: 처마(w × d에서 over만큼 내민다)에서 안쪽 벽(iw × id)까지 오르는 네 면과 추녀마루, 처마 끝의 막새.
 * st는 짓는 단계다: 망대의 층 사이 처마는 벽과 함께(2) 올라간다. every는 기와등의 간격(높은 곳의 처마는 성기게 그려도 된다).
 */
export function eaves(c: Site, w: number, d: number, y: number, up: number, over: number, iw: number, id: number, st = 3, every = 0.62): void {
  const { k, s } = c, W = w / 2 + over, D = d / 2 + over, a = iw / 2, b = id / 2, e = y + 0.06, r = y + up, rib = { color: s.roof2, every, t: 0.07 };
  k.stage(st, 0).box(W * 2, 0.1, D * 2, s.roof2, 0, y - 0.05);
  k.stage(st, 1);
  slope(k, [-W, e, D], [W, e, D], [a, r, b], [-a, r, b], s.roof, rib);
  slope(k, [W, e, -D], [-W, e, -D], [-a, r, -b], [a, r, -b], s.roof, rib);
  slope(k, [W, e, D], [W, e, -D], [a, r, -b], [a, r, b], s.roof, rib);
  slope(k, [-W, e, -D], [-W, e, D], [-a, r, b], [-a, r, -b], s.roof, rib);
  k.stage(st, 2);
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * W, e, v * D], [q * a, r, v * b], 0.14, s.roof2);
  tiles(c, W, D, y, every, [0, 1, 2, 3], st);
}

/** 벽에 기댄 외쪽 기와지붕: 벽(z = zw, 높이 hi)에서 앞 처마(z = ze, 높이 lo)로 내려온다. X는 반 너비. 처마 끝에 막새가 선다. */
export function pent(c: Site, X: number, zw: number, ze: number, lo: number, hi: number, st = 3): void {
  const { k, s } = c;
  k.stage(st, 1);
  slope(k, [-X, lo, ze], [X, lo, ze], [X, hi, zw], [-X, hi, zw], s.roof, { color: s.roof2, every: 0.62, t: 0.07 }, s.roof2);
  k.stage(st, 2);
  for (const q of [-1, 1]) k.beam([q * X, lo - 0.03, ze], [q * X, hi - 0.03, zw], 0.12, s.roof2);
  tiles(c, X, ze, lo, 0.62, [0], st);
}

function roof(c: Site, w: number, d: number, y: number, top: number, o: BlockOpt = {}): void {
  const { k, s, era } = c, kind = o.roof ?? 'main', up = top - y, room = o.room ?? 0.3, main = kind === 'main';
  if (kind === 'none' || up < 0.1) return;
  if (era === 0) { const e = reach(c, 0.35, y, room); thatchHip(c, w + e * 2, d + e * 2, y - 0.14, up + 0.14, isLong(w, d, o) ? (w - d) * 0.85 : Math.max(0, w - d) * 0.6, isLong(w, d, o)); return; }
  if (kind === 'under') { const [iw, id] = o.inner ?? [w * 0.6, d * 0.6]; eaves(c, w, d, y, up, reach(c, 0.7, y, room), iw, id); return; }
  const crest = crestOf(c, kind), turn = !!o.turn;
  if (gabled(c, w, d, kind, turn)) { // 맞배: 곧은 용마루, 박공의 대공, 처마 끝의 막새
    const tn = turn || (!main && d > w * 1.3), W = tn ? d : w, D = tn ? w : d, over = reach(c, main ? 0.7 : 0.42, y, room), verge = reach(c, main ? 0.45 : 0.3, y, room), lk = look(c, !main, true);
    k.at(0, 0, 0, tn ? Math.PI / 2 : 0, () => {
      gable(c, W, D, y, up - crest, over, verge, lk);
      ridge(c, W / 2 + verge, top - crest, crest);
      tiles(c, W / 2 + verge, D / 2 + over, y, lk.every!, [0, 2]);
      if (!main || up < 1.1) return;
      k.stage(2, 2);
      for (const q of [-1, 1]) { const X = q * (W / 2 + 0.012), a = 0.11; k.quad([X, y, q * a], [X, y, -q * a], [X, top - crest - 0.2, -q * a], [X, top - crest - 0.2, q * a], s.frame); }
    });
    return;
  }
  // 사방으로 흐르는 지붕. 네모난 작은 지붕은 한 점으로 모인다.
  const tn = d > w, W = tn ? d : w, D = tn ? w : d, over = reach(c, main ? 1 : 0.45, y, room), R = (W - D) / 2, lk = look(c, !main);
  k.at(0, 0, 0, tn ? Math.PI / 2 : 0, () => {
    hip(c, W, D, y, up - crest, over, W - D, lk);
    if (R > 0.2) ridge(c, R + 0.1, top - crest, crest);
    tiles(c, W / 2 + over, D / 2 + over, y, lk.every!, [0, 1, 2, 3]);
  });
}

// ---------- 첫불의 움집 ----------

/** 긴 집인가: 마루가 길게 뻗을 만큼 길쭉할 때만 */
const isLong = (w: number, d: number, o: BlockOpt): boolean => !!o.long && (o.roof ?? 'main') === 'main' && w > d * 1.5;
/**
 * 움집의 드나드는 길: 낮은 옆벽과 맞배 이엉, 통나무 문설주와 인방. 문짝은 달지 않는다.
 * (x, y)는 문턱 가운데, zb와 zf는 뒤 끝(큰 지붕 속)과 앞 끝. glow면 안의 화덕 불빛이 비치고 문에 진영 색 천을 드리운다. 마루의 높이를 돌려준다.
 */
export function porch(c: Site, x: number, y: number, zb: number, zf: number, dw: number, tall: number, glow: boolean): number {
  const { k, s } = c, a = dw / 2 + 0.3, m = 0.85, A = a + 0.16, hr = y + tall + 0.1 + (dw / 2) * m, he = hr - A * m, zo = zf + 0.1, zd = zf - 0.13;
  k.stage(1);
  for (const q of [-1, 1]) k.drum(0.09, 0.12, tall + 0.1, 5, s.frame, x + q * (dw / 2 + 0.12), y, zf - 0.1, false);
  k.box(dw + 0.7, 0.16, 0.18, s.frame, x, y + tall, zf - 0.1);
  k.stage(2).piece(() => {
    for (const q of [-1, 1]) k.box(0.14, he - y, zf - zb - 0.06, s.wall, x + q * a, y, (zf + zb) / 2 - 0.03); // 옆벽
    for (const q of [-1, 1]) { const x0 = x + (q < 0 ? -a : dw / 2), x1 = x + (q < 0 ? -dw / 2 : a); k.quad([x0, y, zd], [x1, y, zd], [x1, he, zd], [x0, he, zd], shade(s.wall, -0.04)); }
    k.tri([x - a, he, zd], [x + a, he, zd], [x, hr - 0.03, zd], shade(s.wall, -0.04)); // 박공벽
    k.quad([x - dw / 2, y, zd + 0.02], [x + dw / 2, y, zd + 0.02], [x + dw / 2, y + tall, zd + 0.02], [x - dw / 2, y + tall, zd + 0.02], NIGHT); // 어두운 안
    k.quad([x + a, y, zb], [x - a, y, zb], [x - a, he, zb], [x + a, he, zb], s.wall).tri([x + a, he, zb], [x - a, he, zb], [x, hr - 0.03, zb], s.wall); // 뒤 끝(큰 지붕 밖으로 나오는 귀퉁이를 막는다)
  });
  if (glow) { const a2 = Math.min(0.42, dw * 0.3), hi = y + Math.min(0.85, tall * 0.4); k.quad([x - a2, y + 0.06, zd + 0.04], [x + a2, y + 0.06, zd + 0.04], [x + a2, hi, zd + 0.04], [x - a2, hi, zd + 0.04], '#ffb45e', true); } // 안의 화덕 불빛
  k.stage(3, 0);
  for (const q of [-1, 1]) k.beam([x + q * A, he - 0.02, zo - 0.05], [x, hr - 0.02, zo - 0.05], 0.1, s.frame);
  k.stage(3, 1).piece(() => {
    k.quad([x + A, he, zo], [x + A, he, zb], [x, hr, zb], [x, hr, zo], s.roof).quad([x - A, he, zb], [x - A, he, zo], [x, hr, zo], [x, hr, zb], s.roof);
    k.quad([x + A, he - 0.07, zb], [x + A, he - 0.07, zo], [x, hr - 0.07, zo], [x, hr - 0.07, zb], s.roof2).quad([x - A, he - 0.07, zo], [x - A, he - 0.07, zb], [x, hr - 0.07, zb], [x, hr - 0.07, zo], s.roof2);
  });
  if (glow) k.stage(3, 3).cloth([x - dw * 0.47, y + tall * 0.98, zf + 0.02], [dw * 0.42, 0, 0], [0, -tall * 0.52, 0], c.cloth, 'wall');
  return hr;
}
/**
 * 첫불의 움집. 바닥을 파고 그 흙으로 둔덕을 둘러, 밖에서는 낮은 진흙 벽과 땅 가까이 내려온 가파른 이엉만 보인다.
 * 살림집은 둥근 고깔이고, 넓은 문의 곳간과 여럿이 쓰는 긴 집은 마루가 있는 네모 지붕이다. 가운데의 굵은 통나무 넷이 지붕을 받친다.
 */
function pit(c: Site, w: number, d: number, y: number, top: number, o: BlockOpt): Block {
  const { k, s } = c, kind = o.roof ?? 'main', room = o.room ?? 0.3, e = reach(c, 0.3, y, room), lng = isLong(w, d, o), round = !lng && !(o.door && o.door[1] >= 2);
  const pd = o.door ? clamp(d * 0.16, 0.45, 0.9) : 0, ex = w / 2 + e, ez = (d + e * 2 - pd) / 2, cz = -pd / 2, wh = round ? 0.95 : 1.25, ye = y + wh - 0.12, rx = ex - 0.5, rz = ez - 0.5, up = top - ye, bank = shade(s.base, -0.06);
  k.stage(0); // 파낸 흙으로 두른 둔덕
  if (round) k.drum(0.94, 1, 0.3, 12, bank, 0, y, cz, true, rx + 0.36, rz + 0.36);
  else k.slab((rx + 0.36) * 2, 0.3, (rz + 0.36) * 2, 0.5, bank, 0, y, cz, 0.1);
  k.stage(1); // 둘러 박은 말뚝과 도리, 가운데의 굵은 통나무 넷
  if (round) {
    const n = Math.max(7, Math.round((rx + rz) * 1.2));
    for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * TAU; k.drum(0.07, 0.1, wh, 5, s.frame, Math.sin(a) * rx * 0.99, y, cz + Math.cos(a) * rz * 0.99, false); }
    k.drum(1, 1, 0.13, 12, s.frame, 0, y + wh - 0.13, cz, false, rx, rz);
  } else k.at(0, 0, cz, 0, () => frame(c, rx * 2, rz * 2, wh, y, s.frame, { t: 0.2, out: 0.04, mid: 1.9 }));
  if (kind !== 'none' && up > 2.4) for (const q of [-1, 1]) for (const v of [-1, 1]) k.drum(0.13, 0.17, wh + up * 0.5, 6, s.frame, q * rx * (lng ? 0.55 : 0.32), y, cz + v * rz * 0.32, false);
  k.stage(2); // 나뭇가지를 엮어 진흙을 바르고 불에 구운 낮은 벽
  if (round) k.drum(0.97, 1, wh * 0.5, 12, shade(s.wall, -0.05), 0, y, cz, false, rx, rz).drum(0.95, 0.97, wh * 0.5, 12, s.wall, 0, y + wh * 0.5, cz, false, rx, rz);
  else k.at(0, 0, cz, 0, () => lifts(c, rx * 2, rz * 2, wh, y, [shade(s.wall, -0.05), s.wall], 0.05, 2));
  if (kind !== 'none') {
    if (round) {
      k.at(0, 0, cz, 0, () => thatch(c, ex, ez, ye, up - 0.26, s.roof, s.roof2, undefined, kind === 'main' ? 12 : 8));
      k.stage(3, 2).drum(0.03, 0.36, 0.3, 6, s.roof2, 0, top - 0.3, cz); // 연기 구멍의 덮개
    } else k.at(0, 0, cz, 0, () => thatchHip(c, ex * 2, ez * 2, ye, up, lng ? (w - d) * 0.85 : Math.max(0.6, (w - d) * 0.55), lng));
  }
  const face = d / 2 - 0.02;
  if (o.door) porch(c, o.door[0], y, cz + ez * 0.15, face, o.door[1], Math.min(o.door[2], top - y - 1.3), o.door[1] < 2);
  return { wall: ye, top, face };
}

// ---------- 돌터와 큰길의 몸 ----------

/**
 * 벽을 칸으로 나눈다: 칸 사이마다 벽 밖으로 드러난 기둥. 돌터는 구운 벽돌 굽의 줄눈과 주춧돌, 큰길은 창턱과 창머리의 가로대(rails)를 더해 기둥과 들보가 격자로 드러난다.
 * foot은 벽돌 굽의 높이
 */
function dress(c: Site, w: number, d: number, y: number, h: number, foot: number, floors: number, o: BlockOpt, rails: number[]): void {
  const { k, s, era } = c;
  if (era === 1) { joints(c, w, d, y, foot, 2, 1.1, shade(BRICK, -0.09)); k.stage(2, 1).box(w + 0.08, 0.09, d + 0.08, shade(BRICK, 0.07), 0, y + foot - 0.03); }
  else { k.stage(2, 1); for (const r of rails) k.box(w + 0.06, 0.1, d + 0.06, s.frame, 0, r - 0.05); }
  k.stage(2, 1);
  for (const f of faces(w, d)) {
    const us = bays(f.len - 0.9, o.bay ?? BAY);
    for (let i = 1; i < us.length; i++) {
      const u = (us[i - 1] + us[i]) / 2;
      if (!f.side && (clear(o, u, 0, 0.4) || clear(o, u, floors - 1, 0.4))) continue;
      onFace(k, f, u, y, 0, () => k.piece(() => { k.box(0.2, h - 0.2, 0.08, s.frame, 0, 0, 0.04); if (era === 1) k.box(0.34, 0.16, 0.14, s.pave, 0, 0, 0.05); })); // 드러난 기둥과 주춧돌
    }
  }
}

function block(c: Site, w: number, d: number, y: number, top: number, o: BlockOpt = {}): Block {
  const { k, s, era } = c, kind = o.roof ?? 'main', room = o.room ?? 0.3;
  if (era === 0) return pit(c, w, d, y, top, o);
  const up = riseOf(c, w, d, kind, !!o.turn, room, top - y - 2.7), h = top - y - up, floors = o.floors ?? Math.max(1, Math.round(h / 3.1)), sh = h / floors, face = d / 2;
  const foot = era === 1 ? clamp(sh * 0.3, 0.6, 1) : 0.4, mid = y + foot + (h - foot) * 0.5;
  frame(c, w, d, h, y, s.frame, { t: 0.28 }); // 붉은 귓기둥과 도리
  k.stage(2); // 벽 세 켜: 구운 벽돌 굽(큰길은 낮은 벽돌 굽) 위에 흰 흙벽
  k.frustum(w, d, foot, w, d, era === 1 ? BRICK : s.pave, 0, y).frustum(w, d, mid - y - foot, w, d, s.wall, 0, y + foot).frustum(w, d, y + h - mid, w, d, shade(s.wall, 0.03), 0, mid);
  for (let i = 1; i < floors; i++) { // 층 사이의 들보(귓기둥 면보다 안에 둔다). 그 높이까지 올라온 문 자리는 비운다
    const yb = y + i * sh - 0.09, dr = o.door && o.door[2] > i * sh - 0.12 ? o.door : null, a = w / 2 + 0.05;
    if (!dr) { k.box(w + 0.1, 0.18, d + 0.1, s.frame, 0, yb); continue; }
    const x0 = dr[0] - dr[1] / 2 - 0.2, x1 = dr[0] + dr[1] / 2 + 0.2;
    k.piece(() => {
      k.box(w + 0.1, 0.18, 0.1, s.frame, 0, yb, -d / 2);
      for (const q of [-1, 1]) k.box(0.1, 0.18, d - 0.1, s.frame, (q * w) / 2, yb, 0);
      if (x0 > -a + 0.05) k.box(x0 + a, 0.18, 0.1, s.frame, (x0 - a) / 2, yb, d / 2);
      if (x1 < a - 0.05) k.box(a - x1, 0.18, 0.1, s.frame, (x1 + a) / 2, yb, d / 2);
    });
  }
  const wh = era === 1 ? 0.8 : clamp(sh - 1.75, 0.8, 1.3), ww = era === 1 ? 0.72 : 1, sill = Math.max(foot + 0.25, Math.min(o.sill ?? Math.min(1.15, sh * 0.36), sh - wh - 0.55));
  const head = sill + wh + 0.1, more = sh - head > 2.3 ? [(head + sh) / 2] : []; // 창 위의 벽이 높으면 가로대를 하나 더 넣어 빈 면을 나눈다
  dress(c, w, d, y, h, foot, floors, o, era === 2 ? Array.from({ length: floors }, (_, i) => [sill, head, ...more].map(v => y + i * sh + v)).flat() : []);
  openings(c, w, d, y, h, floors, { ...o, bay: o.bay ?? BAY, sill }, (_i, _last, blind) => {
    const bar = (u: number): void => { k.quad([u - 0.025, 0, 0.047], [u + 0.025, 0, 0.047], [u + 0.025, wh, 0.047], [u - 0.025, wh, 0.047], s.frame); };
    if (blind) { // 막힌 창: 돌터는 바람 구멍, 큰길은 불빛 없는 살창
      if (era === 1) k.quad([-0.27, 0.16, 0.014], [0.27, 0.16, 0.014], [0.27, 0.5, 0.014], [-0.27, 0.5, 0.014], s.frame).quad([-0.2, 0.22, 0.02], [0.2, 0.22, 0.02], [0.2, 0.44, 0.02], [-0.2, 0.44, 0.02], NIGHT);
      else { k.quad([-ww / 2 - 0.07, -0.07, 0.014], [ww / 2 + 0.07, -0.07, 0.014], [ww / 2 + 0.07, wh + 0.07, 0.014], [-ww / 2 - 0.07, wh + 0.07, 0.014], s.frame).quad([-ww / 2, 0, 0.02], [ww / 2, 0, 0.02], [ww / 2, wh, 0.02], [-ww / 2, wh, 0.02], shade(s.wall, -0.2)); for (const u of [-0.25, 0, 0.25]) bar(u * ww); }
      return;
    }
    k.pane(0, 0, 0, ww, wh, s.frame);
    for (const u of era === 1 ? [0] : [-0.3, -0.1, 0.1, 0.3]) bar(u * ww); // 돌터는 가운데 살 하나, 큰길은 세로 살창
  });
  if (o.door) {
    const [x, dw, dh] = o.door, open = dw >= 2.4;
    door(c, x, y, face, dw, dh, s.frame, s.leaf, { bar: s.trim, t: 0.22, glow: dw < 2, open });
    k.stage(2, 1).piece(() => {
      if (!open) for (const q of [-1, 1]) { const cx = x + q * dw * 0.2, cy = y + dh * 0.5, r = 0.09, z = face + 0.1; k.quad([cx, cy - r, z], [cx + r, cy, z], [cx, cy + r, z], [cx - r, cy, z], s.trim); } // 문의 청동 고리
      if (dh + 0.75 < sh) { // 문 위의 기와 차양
        const a = dw / 2 + 0.5, lo = y + dh + 0.3, hi = lo + 0.24, zo = face + 0.5;
        k.quad([x - a, lo, zo], [x + a, lo, zo], [x + a, hi, face + 0.02], [x - a, hi, face + 0.02], s.roof).quad([x + a, lo - 0.06, zo], [x - a, lo - 0.06, zo], [x - a, hi - 0.1, face + 0.02], [x + a, hi - 0.1, face + 0.02], s.roof2);
        k.quad([x - a, lo - 0.06, zo], [x + a, lo - 0.06, zo], [x + a, lo, zo], [x - a, lo, zo], s.roof2);
        for (const q of [-1, 1]) k.beam([x + q * (dw / 2 + 0.2), lo - 0.36, face + 0.05], [x + q * (dw / 2 + 0.2), lo - 0.06, zo - 0.08], 0.09, s.frame);
      }
    });
  }
  roof(c, w, d, y + h, top, o);
  return { wall: y + h, top, face };
}

function column(c: Site, x: number, z: number, y: number, h: number, r = 0.24): void {
  const { k, s, era } = c;
  k.piece(() => {
    if (era === 0) k.drum(r * 0.8, r, h, 6, s.frame, x, y, z, false); // 껍질째 세운 굵은 통나무
    else if (era === 1) { // 돌 받침 위의 붉은 칠 둥근 기둥, 머리에 네모 받침
      k.drum(r * 1.25, r * 1.5, 0.16, 8, s.pave, x, y, z).drum(r * 0.86, r, h - 0.4, 8, s.leaf, x, y + 0.16, z, false);
      k.box(r * 2.5, 0.24, r * 2.5, s.frame, x, y + h - 0.24, z);
    } else { // 붉은 칠 기둥 위에 되 하나와 팔 셋을 편 받침
      k.drum(r * 1.25, r * 1.5, 0.18, 8, s.pave, x, y, z).drum(r * 0.86, r, h - 0.8, 8, s.frame, x, y + 0.18, z, false);
      k.frustum(r * 1.8, r * 1.8, 0.22, r * 2.5, r * 2.5, s.leaf, x, y + h - 0.62, z).box(r * 6.2, 0.16, r * 1.3, s.leaf, x, y + h - 0.4, z);
      for (const u of [-1, 0, 1]) k.box(r * 1.4, 0.24, r * 1.6, shade(s.leaf, -0.05), x + u * r * 2.4, y + h - 0.24, z);
    }
  });
}

function podium(c: Site, w: number, d: number, h: number, y: number, stairs = 0): number {
  const { k, s, era } = c;
  k.stage(0);
  if (era === 0) k.slab(w, h, d, 0.4, shade(s.base, -0.04), 0, y, 0, Math.min(0.14, h * 0.4)).slab(w - 0.5, 0.03, d - 0.5, 0.3, s.pave, 0, y + h - 0.02); // 흙을 돋운 낮은 터
  else if (era === 1) { // 겹겹이 다진 흙단: 가로 줄무늬가 보인다
    k.slab(w, h - 0.06, d, 0.1, s.base, 0, y).slab(w + 0.08, 0.08, d + 0.08, 0.1, s.pave, 0, y + h - 0.08);
    layers(c, w, d, y, h - 0.06, 0, undefined, h > 1.4 ? 0.36 : 0.24);
  } else { // 다진 흙단 두 층을 벽돌로 두른다
    const h1 = h * 0.45;
    k.slab(w, h1 - 0.08, d, 0.08, BRICK, 0, y).slab(w + 0.06, 0.08, d + 0.06, 0.08, s.pave, 0, y + h1 - 0.08);
    k.slab(w - 0.24, h - h1 - 0.08, d - 0.24, 0.08, shade(BRICK, 0.03), 0, y + h1).slab(w - 0.16, 0.09, d - 0.16, 0.08, shade(s.pave, 0.05), 0, y + h - 0.08);
  }
  if (stairs) {
    const fw = era === 2 ? (stairs - 0.5) / 2 : stairs, n = Math.max(1, Math.round(h / 0.2)), run = n * 0.28;
    if (era === 2) { // 앞에 계단 둘: 가운데의 좁은 비탈돌이 둘로 가른다
      for (const q of [-1, 1]) steps(c, fw, h, s.pave, q * (fw / 2 + 0.25), y, d / 2, 0.28);
      ramp(k.stage(0), 0.5, h + 0.03, run, shade(s.pave, 0.07), 0, y, d / 2);
    } else steps(c, fw, h, s.pave, 0, y, d / 2, 0.28);
    if (era > 0 && h > 0.5) for (const q of [-1, 1]) k.stage(0).box(0.36, h * 0.6, run, era === 1 ? s.base : BRICK, q * (stairs / 2 + 0.18), y, d / 2 + run / 2); // 계단 옆의 소맷돌
  }
  return y + h;
}

/** 창 없는 흙 몸의 켜 */
function course(c: Site, w: number, d: number, y: number, h: number, lean: number, sides?: number[]): void {
  layers(c, w, d, y, h, lean, sides, 0.5, c.era > 0);
}

/**
 * 망대의 몸: 위로 갈수록 좁아지는 층집. 첫불은 흙을 다져 올린 세 토막, 돌터는 다진 흙 대 위의 나무 층, 큰길은 벽돌 굽 위에 층마다 짧은 처마를 두른 층집이다.
 * 땅에서 떨어진 자리(y가 높을 때)에서는 받침 없이 층만 올린다.
 */
function shaft(c: Site, w: number, y: number, top: number): { y: number; w: number } {
  const { k, s, era } = c, h = top - y;
  if (era === 0) { // 흙을 다져 올린 망대: 토막마다 좁아지고 사이에 통나무 테를 두른다. 뒤쪽에 사다리
    const n = h > 7 ? 3 : 2, th = h / n, step = clamp(w * 0.11, 0.2, 0.42), lean = Math.min(0.16, th * 0.045);
    let ww = w;
    for (let i = 0; i < n; i++) {
      const yy = y + th * i, tw = ww - lean * 2;
      k.stage(1);
      for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * (ww / 2 - 0.07), yy, v * (ww / 2 - 0.07)], [q * (tw / 2 - 0.07), yy + th, v * (tw / 2 - 0.07)], 0.2, s.frame);
      k.stage(2).frustum(ww, ww, th, tw, tw, i % 2 ? shade(s.base, 0.035) : s.base, 0, yy);
      layers(c, ww, ww, yy, th, lean, undefined, 0.6, true);
      k.stage(2, 1).box(tw + 0.22, 0.16, tw + 0.22, s.frame, 0, yy + th - 0.16);
      ww = i < n - 1 ? tw - step : tw;
    }
    if (c.round) ladder(k, [w * 0.16, y, -(w / 2 + 0.42)], [w * 0.16, top, -(ww / 2 + 0.12)], s.frame);
    return { y: top, w: ww };
  }
  // 받침: 돌터는 켜가 보이는 다진 흙 대, 큰길은 벽돌 굽
  const hb = y > 2 ? 0 : era === 1 ? clamp(h * 0.42, 2.4, 5.5) : clamp(h * 0.2, 1.4, 2.6), lean = hb * (era === 1 ? 0.035 : 0.02), n = Math.max(1, Math.round((h - hb) / 3.2)), sh = (h - hb) / n, step = clamp(w * 0.06, 0.12, 0.22);
  let ww = w - lean * 2;
  if (hb) {
    k.stage(1);
    for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * (w / 2 - 0.28), y, v * (w / 2 - 0.28)], [q * (ww / 2 - 0.28), y + hb, v * (ww / 2 - 0.28)], 0.42, era === 1 ? shade(s.base, -0.05) : shade(BRICK, -0.04));
    k.stage(2).frustum(w, w, hb, ww, ww, era === 1 ? s.base : BRICK, 0, y);
    if (era === 1) layers(c, w, w, y, hb, lean, undefined, 0.5, true); else joints(c, w, w, y, hb, Math.max(2, Math.round(hb / 0.6)), 1, shade(BRICK, -0.09), lean);
    k.stage(2, 1).box(ww + 0.2, 0.14, ww + 0.2, s.pave, 0, y + hb - 0.1);
    ww -= 0.24;
  }
  for (let i = 0; i < n; i++) { // 층마다: 붉은 귓기둥과 흰 벽, 살창. 층 사이에는 짧은 기와 처마
    const yy = y + hb + sh * i, last = i === n - 1;
    frame(c, ww, ww, sh, yy, s.frame, { t: 0.22, out: 0.04 });
    k.stage(2).frustum(ww, ww, sh, ww, ww, i % 2 ? shade(s.wall, 0.025) : s.wall, 0, yy);
    k.stage(2, 1);
    for (const f of faces(ww, ww)) onFace(k, f, 0, yy + sh * 0.42, 0.014, () => k.piece(() => {
      const a = Math.min(0.34, ww * 0.16), b = Math.min(0.7, sh * 0.26);
      k.quad([-a - 0.06, -0.06, 0], [a + 0.06, -0.06, 0], [a + 0.06, b + 0.06, 0], [-a - 0.06, b + 0.06, 0], s.frame).quad([-a, 0, 0.006], [a, 0, 0.006], [a, b, 0.006], [-a, b, 0.006], NIGHT);
      if (era === 2) for (const u of [-0.33, 0.33]) k.quad([u * a - 0.02, 0, 0.012], [u * a + 0.02, 0, 0.012], [u * a + 0.02, b, 0.012], [u * a - 0.02, b, 0.012], s.frame);
    }));
    if (last) break;
    const nw = ww - step * 2;
    if (era === 2 || i % 2 === 0) eaves(c, ww, ww, yy + sh - 0.42, 0.54, yy + sh > 3.4 ? 0.45 : 0.2, nw, nw, 2);
    else k.stage(2, 1).box(ww + 0.16, 0.16, ww + 0.16, s.frame, 0, yy + sh - 0.08);
    ww = nw;
  }
  return { y: top, w: ww };
}

function parapet(c: Site, len: number, t: number, y: number): number {
  const { k, s, era } = c;
  if (era === 0) { // 나뭇가지를 엮은 가슴막이
    const z = t / 2 - 0.07;
    k.stage(3, 2).piece(() => {
      for (const u of bays(len, 1.1, 2)) k.frustum(0.11, 0.11, 1.15, 0.07, 0.07, s.frame, u, y, z);
      k.box(len, 0.74, 0.06, WICKER, 0, y + 0.16, z);
      for (const v of [0.36, 0.64]) k.box(len, 0.05, 0.085, shade(WICKER, -0.08), 0, y + v, z);
    });
    return y + 1.15;
  }
  // 기와를 얹은 낮은 벽: 돌터는 다진 흙, 큰길은 붉은 밑가로대 위의 흰 벽. 칸마다 좁은 활 구멍
  const md = Math.min(0.4, t), z = (t - md) / 2, a = md / 2 + 0.012;
  k.stage(3, 2).piece(() => {
    k.box(len, 0.95, md, era === 1 ? shade(s.base, 0.05) : s.wall, 0, y, z);
    if (era === 2) k.box(len - 0.04, 0.12, md + 0.05, s.frame, 0, y, z);
    else for (const q of [-1, 1]) k.quad([-q * (len / 2 - 0.02), y + 0.48, z + q * a], [q * (len / 2 - 0.02), y + 0.48, z + q * a], [q * (len / 2 - 0.02), y + 0.52, z + q * a], [-q * (len / 2 - 0.02), y + 0.52, z + q * a], shade(s.base, -0.1));
    if (len > 1.2) for (const u of bays(len - 0.5, 1.5)) for (const q of [-1, 1]) { const zz = z + q * (a + 0.004); k.quad([u - q * 0.055, y + 0.3, zz], [u + q * 0.055, y + 0.3, zz], [u + q * 0.055, y + 0.8, zz], [u - q * 0.055, y + 0.8, zz], NIGHT); }
    k.at(0, 0, z, 0, () => tileCap(c, len, y + 1, y + 1.36, md / 2 + 0.11));
  });
  return y + 1.36;
}

/** 큰 붉은 항아리: 어깨에 검은 띠와 세모 무늬 */
export function jar(c: Site, x: number, y: number, z: number, sc: number): void {
  const { k, s } = c, v: number[] = [], r0 = 0.2135 * sc + 0.012, r1 = 0.1387 * sc + 0.012, y0 = y + 0.27 * sc, y1 = y + 0.406 * sc;
  k.piece(() => {
    k.pot(x, y, z, sc, s.accent, s.trim);
    for (const i of [-1, 0]) { // 앞을 보는 두 면에 세모 하나씩
      const a0 = (i * Math.PI) / 3, a1 = ((i + 1) * Math.PI) / 3, am = (a0 + a1) / 2, rm = Math.cos(Math.PI / 6);
      const p = (a: number, r: number, yy: number): number[] => [x + Math.sin(a) * r, yy, z + Math.cos(a) * r], lerp = (t: number): number[] => { const A = p(a0, r0, y0), B = p(a1, r0, y0); return A.map((q, j) => q + (B[j] - q) * t); };
      v.push(...lerp(0.2), ...lerp(0.8), ...p(am, r1 * rm, y1));
    }
    mesh(k, v, s.trim);
  });
}
/** 살림 소품을 x를 따라 한 줄로 놓는다(너비 2.6m, 깊이 0.8m 안). */
function clutter(c: Site, x: number, z: number, y = 0, n = 3): void {
  const { k, s, era } = c;
  k.stage(3, 3);
  if (era === 0) { // 붉은 항아리와 땔감, 물고기 말리는 틀
    jar(c, x, y, z, 2.2);
    if (n > 1) k.pot(x + 0.64, y, z + 0.08, 1.5, shade(s.accent, 0.07), s.trim);
    if (n > 2) logs(k, x - 0.85, y, z, 1.1, 3, 0.2);
    if (n > 3) k.piece(() => {
      for (const q of [-1, 1]) k.frustum(0.08, 0.08, 1.5, 0.06, 0.06, s.frame, x + 1.4 + q * 0.5, y, z);
      k.box(1.2, 0.06, 0.06, s.frame, x + 1.4, y + 1.42, z);
      for (const u of [-0.3, 0, 0.3]) k.frustum(0.16, 0.05, 0.36, 0.02, 0.02, '#a9a39a', x + 1.4 + u, y + 1.04, z);
    });
  } else if (era === 1) { // 잿빛 물독과 쌓아 둔 기와, 상자, 세 발 청동 솥
    k.pot(x, y, z, 2, '#8d8273', s.roof2);
    if (n > 1) k.piece(() => { for (let i = 0; i < 4; i++) k.box(0.5, 0.08, 0.34, i % 2 ? s.roof : s.roof2, x + 0.68, y + i * 0.085, z + 0.04, 0.16 * i); });
    if (n > 2) crate(k, x - 0.78, y, z, 0.62, 0.2, '#7d5234');
    if (n > 3) k.piece(() => { k.drum(0.3, 0.22, 0.3, 8, BRONZE, x + 1.4, y + 0.26, z); for (let i = 0; i < 3; i++) { const a = (i / 3) * TAU; k.frustum(0.08, 0.08, 0.3, 0.06, 0.06, BRONZE, x + 1.4 + Math.sin(a) * 0.2, y, z + Math.cos(a) * 0.2); } });
  } else { // 물독과 옻칠한 궤, 붉은 등 받침, 대바구니
    k.pot(x, y, z, 2, '#8d8273', s.trim);
    if (n > 1) k.piece(() => k.box(0.7, 0.4, 0.44, s.leaf, x + 0.72, y, z).box(0.74, 0.06, 0.48, '#2c2522', x + 0.72, y + 0.4, z).box(0.2, 0.1, 0.02, s.trim, x + 0.72, y + 0.22, z + 0.225));
    if (n > 2) { k.piece(() => k.drum(0.15, 0.2, 0.1, 6, s.leaf, x - 0.8, y, z).drum(0.045, 0.06, 1.15, 6, s.leaf, x - 0.8, y + 0.1, z, false).drum(0.2, 0.08, 0.1, 6, BRONZE, x - 0.8, y + 1.25, z)); k.bead(0.07, LAMP, x - 0.8, y + 1.41, z, 1.3, true); }
    if (n > 3) k.drum(0.3, 0.23, 0.42, 7, WICKER, x + 1.42, y, z);
  }
}

/** 과녁: 세 다리 틀에 세운 짚 묶음과 둥근 표적 */
function target(c: Site, x: number, y: number, z: number, ry: number): void {
  const { k, s } = c;
  k.at(x, y, z, ry, () => k.piece(() => {
    for (const q of [-1, 1]) k.beam([q * 0.5, 0, 0.12], [q * 0.14, 1.85, -0.1], 0.08, s.frame);
    k.beam([0, 0, -0.8], [0, 1.7, -0.14], 0.08, s.frame);
    k.box(0.96, 0.96, 0.14, STRAW, 0, 0.72, 0);
    roundel(k, 0.36, '#2c2522', c.era === 0 ? s.accent : s.leaf, 0, 1.2, 0.075);
  }));
}
/** 수련터 마당: 뒤쪽에 긴 자루 무기를 세운 걸이와 걸상, 앞쪽에 과녁과 짚 인형을 둔다(울 너머로 보인다). */
function drill(c: Site, x0: number, x1: number, z0: number, z1: number, y: number): void {
  const { k, s, era } = c, w = x1 - x0, deep = z1 - z0, mx = (x0 + x1) / 2, big = w > 6;
  k.stage(3, 3);
  spears(k, mx + w * 0.27, y, z0 + 0.5, big ? 5 : 3, 0, s.frame, era === 0 ? '#4a4540' : BRONZE);
  if (big) bench(k, mx - w * 0.3, y, z0 + 0.4, 1.5, 0, s.frame);
  if (deep < 2.6) return;
  const tz = z0 + deep * 0.6;
  for (const q of big ? [-1, 1] : [1]) target(c, mx + q * w * 0.3, y, tz, q * -0.3);
  if (big) dummy(k, mx - w * 0.05, y, tz + 0.5, s.frame, c.cloth, 0.2);
}

/** 마당의 울. 첫불은 말뚝 사이에 나뭇가지를 엮고, 돌터와 큰길은 흰 벽 위에 기와를 얹은 담이다. */
function fence(c: Site, x0: number, z0: number, x1: number, z1: number, y: number, h: number): boolean {
  const { k, s, era } = c, dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
  k.at((x0 + x1) / 2, y, (z0 + z1) / 2, Math.atan2(-dz, dx), () => {
    if (era === 0) {
      const n = Math.max(1, Math.round(len / 1.3));
      k.stage(1);
      for (let i = 0; i <= n; i++) k.frustum(0.13, 0.13, h * 0.82, 0.08, 0.08, s.frame, (i / n - 0.5) * len, 0, 0);
      k.stage(2).piece(() => { k.box(len, h * 0.56, 0.07, WICKER, 0, 0.1, 0); for (const v of [0.22, 0.4, 0.58]) k.box(len, 0.045, 0.1, shade(WICKER, -0.08), 0, h * v, 0); });
      return;
    }
    const hw = h - 0.34, cut = [0, 0.26, 0.64, 1], col = [era === 1 ? BRICK : s.pave, s.wall, shade(s.wall, 0.03)];
    k.stage(2);
    for (let i = 0; i < 3; i++) k.box(len, hw * (cut[i + 1] - cut[i]) - (i === 2 ? 0.05 : 0), 0.3, col[i], 0, hw * cut[i], 0);
    k.stage(3, 2); tileCap(c, len, hw, h, 0.29);
  });
  return true;
}

/** 가마 덮개와 굴뚝 머리: 불에 닿아 붉게 익은 흙 */
const hot = (): string => BAKED;

export const parts: Omit<Civ, 'special'> = { name: '중국', styles, podium, block, rise, roof, column, shaft, parapet, course, clutter, drill, fence, hot };
