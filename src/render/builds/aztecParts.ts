import { GLOW, type Kit, type P3 } from '../kit';
import { bays, clamp, clear, dummy, type Face, faces, frame, joints, ladder, lifts, logs, mesh, NIGHT, onFace, onLean, openings, plate, ramp, reach, ROCK, ROPE, roundel, shade, spears, steps, TAU } from './common';
import type { Block, BlockOpt, Civ, Site, Style } from './types';

// 아즈텍 (안쪽 아이디 `neoul`)의 건물 부품. 모습의 기준은 문명 설계 글(docs/08-civilizations.md)의 "6. 아즈텍"이다.
// 첫불(떠돌던 멕시카): 갈대를 엮어 세우고 진흙을 바른 네모난 한 칸 집. 통나무 기둥 위에 벽보다 높은 가파른 풀 지붕을 세 겹으로 얹는다.
// 돌터(테노치티틀란을 세운 뒤): 회칠한 흙벽돌 집. 들보 끝이 벽 밖으로 나온 평평한 지붕과 낮은 가슴막이, 지붕 마당 뒤쪽으로 물러앉은 다락채.
// 큰길(세 도시의 동맹): 흰 회칠 돌벽과 아래의 붉은 띠, 모서리의 검붉은 화산돌, 지붕 아래에 둥근 돌 원반을 박은 띠, 가슴막이 위의 고둥 꼴 돌장식.
// 해골과 심장 무늬, 제물, 신의 얼굴은 쓰지 않는다. 유적 하나를 베끼지 않고 모양의 규칙만 써서 새로 그린다.
export const styles: [Style, Style, Style] = [
  { wall: '#b08f62', frame: '#6b4c30', base: '#94805c', pave: '#9f8c68', roof: '#a99a5a', roof2: '#877a42', trim: '#b5532f', accent: '#4f7a5c', leaf: '#5d422a' },
  { wall: '#e8dcc2', frame: '#7d5535', base: '#b3a07c', pave: '#c4b692', roof: '#cdb98f', roof2: '#a8946a', trim: '#c23b34', accent: '#25a88c', leaf: '#7a4a2c' },
  { wall: '#f4eee0', frame: '#a83a30', base: '#d8cfba', pave: '#ddd4bf', roof: '#e2d8c0', roof2: '#b8322f', trim: '#25a88c', accent: '#2f7fb0', leaf: '#8c2f28' },
];
/** 모서리에 쌓는 검붉은 화산돌, 구운 흙, 기둥선인장, 말린 옥수수, 용설란, 나무 장대, 꽃 */
export const LAVA = '#7d3f36', CLAY = '#a8583a', CACTUS = '#5f8a58', MAIZE = '#e0b64a', AGAVE = '#6f9a86', POLE = '#7a5a3a', BLOOM = '#d8483c';
/** 창을 놓는 칸의 너비 */
const BAY = 2.3;

// ---------- 면 위에 그리는 것 ----------

/** 면 위의 자리(면을 따라 u, 높이 yy, 밖으로 o)를 몸의 좌표로 옮긴다. */
const onto = (f: Face, u: number, yy: number, o: number): number[] => { const cs = Math.cos(f.ry), sn = Math.sin(f.ry); return [f.x + cs * u + sn * o, yy, f.z - sn * u + cs * o]; };
/** 면 위의 네모 한 장(u0~u1, y0~y1. 벽에서 o만큼 띄운다)의 꼭짓점 */
const rect = (f: Face, u0: number, u1: number, y0: number, y1: number, o: number): number[] => [...onto(f, u0, y0, o), ...onto(f, u1, y0, o), ...onto(f, u1, y1, o), ...onto(f, u0, y0, o), ...onto(f, u1, y1, o), ...onto(f, u0, y1, o)];
/**
 * 몸(w × d)을 한 바퀴 두르는 띠: 높이 y에서 hh만큼, 벽에서 out만큼 도드라진다. 도드라진 면과 그 위의 턱만 만든다(속은 벽이 메운다).
 * sides가 있으면 그 면에만(0 앞, 1 오른쪽, 2 뒤, 3 왼쪽) 두르고, 그때는 띠가 면의 끝에서 끝까지만 간다.
 */
export function ring(k: Kit, w: number, d: number, y: number, hh: number, out: number, color: string, sides?: number[]): Kit {
  const v: number[] = [];
  for (const f of faces(w, d)) if (!sides || sides.includes(f.side)) {
    const a = f.len / 2 + (sides ? 0 : out);
    v.push(...rect(f, -a, a, y, y + hh, out), ...onto(f, -a, y + hh, out), ...onto(f, a, y + hh, out), ...onto(f, a, y + hh, 0), ...onto(f, -a, y + hh, out), ...onto(f, a, y + hh, 0), ...onto(f, -a, y + hh, 0));
  }
  return mesh(k, v, color);
}
/** 둥근 돌 원반을 한 줄로 박은 띠: 면(onFace 안. 밖이 +z) 위의 높이 y에 반지름 r의 여섯모 원반을 every 간격으로 놓는다. */
export function discs(k: Kit, len: number, y: number, r: number, every: number, color: string, out = 0.02): void {
  const v: number[] = [], n = Math.max(1, Math.round(len / every)), pt = (u: number, j: number): number[] => [u + Math.cos((j / 6) * TAU) * r, y + Math.sin((j / 6) * TAU) * r, out];
  for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n - 0.5) * len; for (const j of [1, 2, 3, 4]) v.push(...pt(u, 0), ...pt(u, j), ...pt(u, j + 1)); }
  mesh(k, v, color);
}

// ---------- 지붕 ----------

/** 지붕 마당 뒤쪽에 다락채를 올리는가: 큰 지붕이고 몸이 넉넉히 넓으며 지붕 몫(up)이 한 칸 높이가 될 때만. 여럿이 쓰는 긴 집과 박공을 앞으로 돌린 곳간에는 올리지 않는다. */
const lofty = (c: Site, w: number, d: number, o: BlockOpt, up: number): boolean => c.era > 0 && (o.roof ?? 'main') === 'main' && !o.long && !o.turn && Math.min(w, d) >= 3.4 && w >= 4.4 && up >= 2.85;
/** 지붕이 차지할 높이. max는 벽을 사람 키만큼 남기고 쓸 수 있는 높이 */
function riseOf(c: Site, w: number, d: number, o: BlockOpt, max: number): number {
  const kind = o.roof ?? 'main';
  if (kind === 'none') return 0;
  if (kind === 'under') return Math.min(0.9, Math.max(0.4, max));
  if (c.era === 0) { // 벽보다 높은 가파른 풀 지붕. 벽은 사람 키를 조금 넘는 데서 멈춘다.
    const want = (Math.min(w, d) / 2 + 0.25) * (kind === 'main' ? 1.25 : 1.05);
    return max > 90 ? want : Math.min(Math.max(want, max - 0.9), Math.max(1, max));
  }
  const loft = Math.min(max, clamp((max + 2.7) * 0.42, 2.9, 3.5)); // 뒤로 물러앉은 다락채
  return lofty(c, w, d, o, loft) ? loft : Math.min(c.era === 1 ? 0.8 : 1.1, Math.max(0.5, max)); // 아니면 가슴막이만
}
const rise = (c: Site, w: number, d: number, o: BlockOpt = {}): number => riseOf(c, w, d, o, 99);

/**
 * 가파른 풀 지붕: 처마(W × D)에서 x로 뻗은 마루(길이 ridge. 0이면 네모뿔)까지 n겹으로 오른다. 통나무 장대 → 풀 n겹 → 마루를 누른 풀단과 양 끝에 묶어 세운 풀.
 * 꼭대기가 y + rise에 온다. sub는 짓는 차례(지붕 단계 안에서)의 처음이다.
 */
export function grass(c: Site, W: number, D: number, y: number, rise: number, ridge = 0, sub = 0, n = 3): void {
  const { k, s } = c, r = clamp(ridge, 0, Math.max(0, W - 1)) / 2, R = rise - 0.18 - 0.065 * (n - 1), top = y + R;
  const hx = (f: number): number => (r + (W / 2 - r) * f) * 2, hz = (f: number): number => D * f;
  k.stage(3, sub).box(W - 0.1, 0.07, D - 0.1, s.roof2, 0, y - 0.06); // 처마 밑을 막는 바닥
  for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * W * 0.49, y + 0.02, v * D * 0.49], [q * r, top - 0.06, 0], 0.1, s.leaf);
  k.stage(3, sub + 1).piece(() => {
    for (let i = 0; i < n; i++) { // 위 겹일수록 조금씩 들려 아래 겹을 덮는다
      const f = 1 - (i / n) * 0.93, tone = !i ? s.roof2 : i % 2 ? s.roof : n > 3 ? shade(s.roof2, 0.06) : shade(s.roof, 0.045);
      k.frustum(hx(f), hz(f), R * f, r * 2, 0, tone, 0, y + R * (1 - f) + 0.065 * i);
    }
  });
  k.stage(3, Math.min(3, sub + 2)).piece(() => {
    k.box(r * 2 + 0.36, 0.2, 0.32, s.roof2, 0, y + rise - 0.3);
    for (const q of r > 0.15 ? [-1, 1] : [1]) k.frustum(0.3, 0.3, 0.42, 0.08, 0.08, s.roof, r > 0.15 ? q * (r + 0.06) : 0, y + rise - 0.42);
  });
}

/** 고둥을 세로로 자른 꼴의 돌장식 하나의 옆모습(높이 hh). 한쪽으로 부푼 봉오리 꼴이다. */
const shell = (hh: number): [number, number][] => { const a = hh * 0.36; return [[a * 0.8, 0], [a * 1.2, hh * 0.4], [a * 0.7, hh * 0.85], [-a * 0.1, hh], [-a * 1.05, hh * 0.55], [-a * 0.8, 0]]; };
/**
 * 지붕 가장자리의 낮은 가슴막이(바깥 치수 w × d, 두께 t, 높이 ph). 돌터는 붉은 줄을 긋고, 큰길은 붉은 덮개 띠를 두른 뒤 crest 높이의 고둥 꼴 돌장식을 줄지어 세운다.
 * skip이 참인 자리(면과 그 위의 u)에는 돌장식을 세우지 않는다.
 */
export function guard(c: Site, w: number, d: number, y: number, ph: number, t: number, crest: number, sub = 2, skip?: (side: number, u: number) => boolean): void {
  const { k, s, era } = c;
  k.stage(3, sub).piece(() => {
    for (const v of [-1, 1]) k.box(w, ph, t, s.wall, 0, y, v * (d / 2 - t / 2));
    for (const q of [-1, 1]) k.box(t, ph, d - t * 2, s.wall, q * (w / 2 - t / 2), y, 0);
    if (era === 1) ring(k, w, d, y + ph - Math.min(0.2, ph * 0.5), Math.min(0.12, ph * 0.3), 0.012, s.trim);
    else ring(k, w, d, y + ph - 0.1, 0.1, 0.03, s.roof2);
  });
  if (crest > 0.25) crests(c, w, d, y + ph, crest, t, skip);
}
/** 고둥 꼴 돌장식(높이 hh)을 네모 둘레(w × d)를 따라, 가장자리에서 t의 반만큼 안쪽에 줄지어 세운다. */
export function crests(c: Site, w: number, d: number, y: number, hh: number, t: number, skip?: (side: number, u: number) => boolean, every = 1.15): void {
  const { k, s } = c;
  k.piece(() => { for (const f of faces(w, d)) for (const u of bays(f.len - 0.5, every)) if (!skip?.(f.side, u)) { const p = onto(f, u, y, -t / 2); plate(k, shell(hh), Math.min(0.16, t), s.wall, p[0], p[1], p[2], f.ry); } });
}
/** 평지붕의 바닥을 깐다. 돌터는 벽 위에 들보를 걸치고(끝이 벽 밖으로 out만큼 나온다) 그 위에 흙 바닥을 올린다. 올라선 바닥의 높이를 돌려준다. */
export function deck(c: Site, w: number, d: number, y: number, out: number, sub = 0): number {
  const { k, s, era } = c;
  if (era === 2) { k.stage(3, sub + 1).box(w + 0.14, 0.12, d + 0.14, s.roof, 0, y); return y + 0.12; }
  const along = d > w * 1.3; // 들보는 짧은 쪽으로 걸친다
  k.stage(3, sub).piece(() => {
    k.box(w - 0.03, 0.19, d - 0.03, shade(s.wall, -0.04), 0, y - 0.01);
    for (const u of bays((along ? d : w) - 0.7, 1.25, 2)) { if (along) k.box(w + out * 2, 0.164, 0.17, s.frame, 0, y + 0.006, u); else k.box(0.17, 0.164, d + out * 2, s.frame, u, y + 0.006, 0); }
  });
  k.stage(3, sub + 1).box(w + 0.1, 0.14, d + 0.1, s.roof, 0, y + 0.16);
  return y + 0.3;
}
/** 꽃 화분: 구운 흙 화분(큰길은 돌 화분)에 붉은 꽃 */
export function flower(c: Site, x: number, y: number, z: number, sc = 1): void {
  const { k, s, era } = c;
  k.piece(() => {
    if (era === 2) k.box(0.46 * sc, 0.32 * sc, 0.46 * sc, s.base, x, y, z); else k.drum(0.24 * sc, 0.16 * sc, 0.32 * sc, 6, CLAY, x, y, z, false);
    k.drum(0.3 * sc, 0.15 * sc, 0.26 * sc, 5, '#5f8f4a', x, y + 0.3 * sc, z).bead(0.13 * sc, BLOOM, x, y + 0.62 * sc, z, 0.8);
  });
}
/**
 * 평평한 지붕. 돌터: 벽 위에 걸친 들보(끝이 벽 밖으로 나온다) → 흙 바닥 → 낮은 가슴막이와 붉은 줄. 큰길: 돌 바닥과 붉은 덮개 띠, 가슴막이 위의 고둥 꼴 돌장식.
 * 큰 지붕에는 뒤쪽으로 물러앉은 다락채를 올린다: 앞은 화분을 놓은 지붕 마당이 되고, 다락채의 문이 그리로 난다.
 */
function terrace(c: Site, w: number, d: number, y: number, top: number, o: BlockOpt): void {
  const { k, s, era } = c, white = era === 1, fy = deck(c, w, d, y, reach(c, 0.3, y, o.room ?? 0.3));
  const crest = !white && Math.min(w, d) >= 2.2 && top - fy > 0.8 ? 0.5 : 0;
  if (white && Math.max(w, d) >= 3) { // 지붕의 빗물을 벽 밖으로 내보내는 나무 물받이
    const e = reach(c, 0.42, y, o.room ?? 0.3);
    k.stage(3, 2).piece(() => { for (const q of [-1, 1]) k.box(e + 0.15, 0.09, 0.2, s.frame, q * (w / 2 + e / 2 - 0.025), fy + 0.03, d * 0.2); });
  }
  if (!lofty(c, w, d, o, top - y)) { guard(c, w + 0.1, d + 0.1, fy, clamp(top - fy - crest, 0.12, 0.62), 0.2, crest); return; }
  const uw = clamp(w * 0.6, 2.6, w - 1.7), ud = clamp(d * 0.5, 1.9, Math.max(1.9, d - 1.6)), uz = -d / 2 + 0.07 + ud / 2, uh = top - fy - (white ? 0.3 : 0.12) - 0.3 - crest;
  guard(c, w + 0.1, d + 0.1, fy, 0.5, 0.2, crest, 2, (side, u) => side === 2 && Math.abs(u) < uw / 2 + 0.3);
  k.at(0, 0, uz, 0, () => {
    const dh = Math.min(2, uh - 0.3), dw = Math.min(1, uw * 0.3), tone = white ? s.frame : s.base;
    k.stage(3, 2).piece(() => {
      k.frustum(uw, ud, uh * 0.5, uw, ud, s.wall, 0, fy).frustum(uw, ud, uh * 0.5, uw, ud, shade(s.wall, 0.03), 0, fy + uh * 0.5);
      if (!white) ring(k, uw, ud, fy, Math.min(0.45, uh * 0.2), 0.02, s.frame);
      k.quad([-dw / 2, fy, ud / 2 + 0.03], [dw / 2, fy, ud / 2 + 0.03], [dw / 2, fy + dh, ud / 2 + 0.03], [-dw / 2, fy + dh, ud / 2 + 0.03], NIGHT); // 지붕 마당으로 난 문
      k.box(dw + 0.5, 0.16, 0.14, tone, 0, fy + dh, ud / 2);
      for (const q of [-1, 1]) k.pane(q * (uw / 2), fy + uh * 0.42, 0, 0.44, 0.5, tone, (q * Math.PI) / 2);
    });
    guard(c, uw + 0.1, ud + 0.1, deck(c, uw, ud, fy + uh, 0.2, 2), 0.3, 0.16, crest, 3);
  });
  k.stage(3, 3);
  for (const q of [-1, 1]) flower(c, q * (w / 2 - 0.5), fy, d / 2 - 0.5);
}

function roof(c: Site, w: number, d: number, y: number, top: number, o: BlockOpt = {}): void {
  const { k, s, era } = c, kind = o.roof ?? 'main', up = top - y, room = o.room ?? 0.3;
  if (kind === 'none' || up < 0.1) return;
  if (era > 0) return terrace(c, w, d, y, top, o);
  const e = reach(c, kind === 'main' ? 0.32 : 0.2, y, room);
  if (kind === 'under') { const [iw, id] = o.inner ?? [w * 0.6, d * 0.6]; k.stage(3, 1).frustum(w + e * 2, d + e * 2, up, iw, id, s.roof2, 0, y); return; }
  const tn = d > w * 1.05, W = (tn ? d : w) + e * 2, D = (tn ? w : d) + e * 2;
  k.at(0, 0, 0, tn ? Math.PI / 2 : 0, () => grass(c, W, D, y - 0.12, up + 0.12, Math.max(0, W - D) + (kind === 'main' ? D * 0.22 : 0)));
}

// ---------- 몸 ----------

/** 첫불: 갈대를 엮어 세우고 진흙을 바른 네모난 한 칸 집. 네 귀와 벽을 따라 세운 통나무와 도리 위에 벽보다 높은 가파른 풀 지붕을 얹는다. */
function hut(c: Site, w: number, d: number, y: number, top: number, o: BlockOpt): Block {
  const { k, s } = c, up = riseOf(c, w, d, o, top - y - 2.2), h = top - y - up, face = d / 2, W = w - 0.04, D = d - 0.04, band = y + (h * 2) / 3;
  frame(c, w, d, h, y, s.leaf, { t: 0.24, out: 0.05 });
  for (const f of faces(w, d)) k.piece(() => { for (const u of bays(f.len - 0.5, 2.5, 2)) if (f.side || !clear(o, u, 0, 0.3)) onFace(k, f, u, y, 0, () => k.frustum(0.12, 0.12, h - 0.2, 0.09, 0.1, s.frame)); });
  lifts(c, W, D, h, y, [shade(s.wall, -0.05), s.wall, shade(s.roof, -0.03)], 0, 3); // 아래 두 켜는 진흙을 바르고, 맨 위는 엮은 갈대가 드러난다
  k.stage(2, 1);
  ring(k, W, D, band - 0.04, 0.08, 0.035, shade(s.roof2, -0.1)); // 갈대를 묶은 가로대
  for (const f of faces(W, D)) { const v: number[] = []; for (const u of bays(f.len - 0.3, 0.42, 2)) v.push(...rect(f, u - 0.02, u + 0.02, band + 0.08, y + h - 0.22, 0.012)); mesh(k, v, shade(s.roof2, -0.06)); }
  if (o.door) { // 통나무 문설주와 인방, 말아 올린 갈대 자리. 작은 문에는 자리를 반쯤 드리우고 안의 불빛이 샌다.
    const [x, dw, dh] = o.door, tall = Math.min(dh, h - 0.3);
    k.stage(1).piece(() => { for (const q of [-1, 1]) k.drum(0.09, 0.12, tall + 0.2, 6, s.leaf, x + q * (dw / 2 + 0.1), y, face + 0.05, false); k.box(dw + 0.6, 0.2, 0.26, s.leaf, x, y + tall, face + 0.02); });
    k.stage(2, 1).piece(() => {
      k.box(dw, tall, 0.2, NIGHT, x, y, face - 0.04);
      k.box(dw + 0.08, 0.2, 0.2, s.roof, x, y + tall - 0.22, face + 0.12);
      if (dw >= 2) return;
      k.box(dw * 0.52, tall * 0.5, 0.05, shade(s.roof, 0.05), x - dw * 0.24, y + tall * 0.4, face + 0.1);
      k.quad([x + dw * 0.08, y + tall * 0.06, face + 0.07], [x + dw * 0.3, y + tall * 0.06, face + 0.07], [x + dw * 0.3, y + tall * 0.76, face + 0.07], [x + dw * 0.08, y + tall * 0.76, face + 0.07], '#ffb45e', true);
    });
  }
  roof(c, w, d, y + h, top, o);
  return { wall: y + h, top, face };
}

/** 문: 문짝 없이 뚫린 문에 진영 색 천을 드리운다. 돌터는 굵은 나무 인방과 회칠한 문설주, 큰길은 돌 문설주와 색 띠를 그린 큰 인방돌. 너른 문은 열어 두고 말아 올린 자리만 건다. */
function doorway(c: Site, x: number, y: number, z: number, dw: number, dh: number): void {
  const { k, s, era } = c, white = era === 1, jw = white ? 0.2 : 0.3, lh = white ? 0.24 : 0.34, ld = white ? 0.3 : 0.34;
  k.stage(1).piece(() => {
    for (const q of [-1, 1]) k.box(jw, dh, 0.26, white ? shade(s.wall, -0.07) : s.base, x + q * (dw / 2 + jw / 2), y, z);
    k.box(dw + jw * 2 + (white ? 0.5 : 0.24), lh, ld, white ? s.frame : s.base, x, y + dh, z);
  });
  k.stage(2, 1).piece(() => {
    k.box(dw, dh, 0.1, NIGHT, x, y, z + 0.04);
    if (!white) { // 인방돌에 그린 붉은 띠와 청록 네모
      const a = dw / 2 + jw - 0.06, zz = z + ld / 2 + 0.012;
      k.quad([x - a, y + dh + 0.08, zz], [x + a, y + dh + 0.08, zz], [x + a, y + dh + lh - 0.08, zz], [x - a, y + dh + lh - 0.08, zz], s.frame);
      for (const u of bays(dw + jw, 0.52, 2)) k.quad([x + u - 0.06, y + dh + lh / 2 - 0.06, zz + 0.01], [x + u + 0.06, y + dh + lh / 2 - 0.06, zz + 0.01], [x + u + 0.06, y + dh + lh / 2 + 0.06, zz + 0.01], [x + u - 0.06, y + dh + lh / 2 + 0.06, zz + 0.01], s.trim);
    }
    if (dw >= 2.2) k.box(dw - 0.1, 0.2, 0.18, s.roof2, x, y + dh - 0.22, z + 0.1); // 말아 올린 자리
    else k.quad([x - dw * 0.3, y + 0.04, z + 0.1], [x + dw * 0.3, y + 0.04, z + 0.1], [x + dw * 0.3, y + dh * 0.38, z + 0.1], [x - dw * 0.3, y + dh * 0.38, z + 0.1], '#ffb45e', true); // 천 아래로 새는 불빛
  });
  if (dw < 2.2) k.stage(3, 3).cloth([x - dw * 0.47, y + dh - 0.03, z + 0.12], [dw * 0.94, 0, 0], [0, -dh * 0.6, 0], [c.cloth, white ? s.trim : s.roof2, c.cloth], 'wall', 0.7, [0.8, 0.9]);
}

function block(c: Site, w: number, d: number, y: number, top: number, o: BlockOpt = {}): Block {
  const { k, s, era } = c;
  if (era === 0) return hut(c, w, d, y, top, o);
  const white = era === 1, up = riseOf(c, w, d, o, top - y - 2.7), h = top - y - up, floors = o.floors ?? Math.max(1, Math.round(h / 3.1)), sh = h / floors, face = d / 2;
  const foot = white ? clamp(sh * 0.2, 0.5, 0.8) : 0.6, mid = y + foot + (h - foot) * 0.5;
  // 뼈대: 회칠한 귀기둥. 큰길은 그 아래쪽에 검붉은 화산돌 귓돌을 쌓는다.
  frame(c, w, d, h, y, shade(s.wall, white ? -0.06 : -0.045), { t: 0.34, out: 0.03, plate: false });
  if (!white) frame(c, w + 0.03, d + 0.03, Math.min(h * 0.5, 2.6), y, LAVA, { t: 0.4, out: 0.035, plate: false });
  // 벽 세 켜: 돌터는 돌 굽 위의 회칠한 흙벽돌, 큰길은 붉은 띠 위의 흰 회칠
  k.stage(2).frustum(w, d, foot, w, d, white ? s.base : s.frame, 0, y).frustum(w, d, mid - y - foot, w, d, s.wall, 0, y + foot).frustum(w, d, y + h - mid, w, d, shade(s.wall, 0.03), 0, mid);
  if (white) joints(c, w, d, y, foot, 2, 1, shade(s.base, -0.1));
  else { k.stage(2, 1); ring(k, w, d, y + foot - 0.02, 0.07, 0.07, s.pave); }
  for (let i = 1; i < floors; i++) { // 층 사이: 돌터는 벽 밖으로 나온 들보 끝, 큰길은 가는 돌 띠
    if (white) k.stage(1).piece(() => { for (const u of bays(w - 0.8, 1.3, 2)) k.box(0.16, 0.16, d + 0.24, s.frame, u, y + i * sh - 0.2, 0); });
    else { k.stage(2, 1); ring(k, w, d, y + i * sh - 0.06, 0.1, 0.055, shade(s.wall, -0.09)); }
  }
  const frieze = !white && h > 3.2; // 큰길: 지붕 아래에 둥근 돌 원반을 한 줄로 박은 붉은 띠
  if (frieze) {
    const fy = y + h - 0.72;
    k.stage(2, 1);
    ring(k, w, d, fy, 0.08, 0.08, s.pave); ring(k, w, d, fy + 0.08, 0.48, 0.052, s.frame); ring(k, w, d, fy + 0.56, 0.16, 0.09, s.pave);
    for (const f of faces(w, d)) onFace(k, f, 0, 0, 0, () => discs(k, f.len - 0.5, fy + 0.32, 0.13, 0.66, s.wall, 0.067));
  } else if (!white) { k.stage(2, 1); ring(k, w, d, y + h - 0.3, 0.2, 0.052, s.frame); }
  // 창: 작고 높다. 돌터는 나무 인방, 큰길은 돌 틀. 창을 내지 않는 면에는 얕은 벽감을 낸다.
  const ww = white ? 0.46 : 0.5, wh = white ? 0.5 : clamp(sh * 0.26, 0.6, 0.85), tone = white ? s.frame : s.base;
  const sill = Math.max(foot + 0.3, Math.min(o.sill ?? sh * (white ? 0.5 : 0.42), sh - wh - (frieze ? 0.95 : 0.5)));
  openings(c, w, d, y, h, floors, { ...o, bay: o.bay ?? BAY, sill }, (_i, _last, blind) => {
    if (blind) {
      k.quad([-ww / 2, 0, 0.012], [ww / 2, 0, 0.012], [ww / 2, wh, 0.012], [-ww / 2, wh, 0.012], shade(s.wall, -0.13));
      k.quad([-ww / 2 - 0.08, wh, 0.018], [ww / 2 + 0.08, wh, 0.018], [ww / 2 + 0.08, wh + 0.09, 0.018], [-ww / 2 - 0.08, wh + 0.09, 0.018], tone);
      return;
    }
    k.pane(0, 0, 0, ww, wh, tone);
    if (white) k.box(ww + 0.34, 0.1, 0.12, s.frame, 0, wh + 0.07, 0.03);
  });
  if (o.door) doorway(c, o.door[0], y, face, o.door[1], Math.min(o.door[2], sh - 0.5, h - (frieze ? 1.12 : 0.5)));
  roof(c, w, d, y + h, top, o);
  return { wall: y + h, top, face };
}

function column(c: Site, x: number, z: number, y: number, h: number, r = 0.24): void {
  const { k, s, era } = c;
  k.piece(() => {
    if (era === 0) { // 껍질째 세운 통나무: 위가 두 갈래로 갈라져 들보를 받는다
      k.drum(r * 0.8, r, h - 0.3, 6, s.leaf, x, y, z, false);
      for (const q of [-1, 1]) k.beam([x, y + h - 0.4, z], [x + q * r * 1.5, y + h, z], r * 0.9, s.leaf);
    } else if (era === 1) { // 돌 받침 위의 네모 나무 기둥과 받침목
      k.box(r * 2.7, 0.14, r * 2.7, s.base, x, y, z).box(r * 1.7, h - 0.34, r * 1.7, s.frame, x, y + 0.14, z).box(r * 4.6, 0.2, r * 1.9, shade(s.frame, -0.04), x, y + h - 0.2, z);
    } else { // 붉게 칠한 네모 돌기둥: 흰 받침과 머리, 머리 아래의 청록 띠
      k.box(r * 2.8, 0.18, r * 2.8, s.base, x, y, z).box(r * 2.2, h - 0.48, r * 2.2, s.frame, x, y + 0.18, z);
      k.box(r * 2.32, 0.12, r * 2.32, s.trim, x, y + h - 0.5, z).box(r * 2.9, 0.3, r * 2.9, s.base, x, y + h - 0.3, z);
    }
  });
}

function podium(c: Site, w: number, d: number, h: number, y: number, stairs = 0): number {
  const { k, s, era } = c;
  k.stage(0);
  if (era === 0) k.slab(w, h, d, 0.4, shade(s.base, -0.03), 0, y, 0, Math.min(0.12, h * 0.3)).slab(w - 0.28, 0.03, d - 0.28, 0.3, s.roof, 0, y + h - 0.012); // 갈대를 깐 낮은 흙더미
  else if (era === 1) k.slab(w, h - 0.07, d, 0.06, s.base, 0, y, 0, 0.02).slab(w + 0.04, 0.07, d + 0.04, 0.06, s.wall, 0, y + h - 0.07); // 돌과 흙을 채우고 회칠한 단
  else { const i = Math.min(0.12, h * 0.25), cap = Math.min(0.14, h * 0.3); k.frustum(w, d, h - cap, w - i * 2, d - i * 2, s.base, 0, y).box(w, cap, d, s.pave, 0, y + h - cap); } // 비탈진 단과 그 위로 내민 곧은 띠
  if (!stairs) return y + h;
  const run = steps(c, stairs, h, s.pave, 0, y, d / 2 + (era === 1 ? 0.02 : 0), era === 2 ? 0.26 : 0.3);
  if (era === 2 && h > 0.35) for (const q of [-1, 1]) alfarda(c, q * (stairs / 2 + 0.21), y, d / 2, h, run);
  else if (era === 1 && h > 0.5) for (const q of [-1, 1]) k.stage(0).box(0.3, h * 0.62, run, s.wall, q * (stairs / 2 + 0.15), y, d / 2 + run / 2);
  return y + h;
}

/** 계단 옆의 넓적한 난간: 비탈져 오르다 위 끝에서 곧추선다. 계단 맨 윗단의 안쪽 끝이 (y + h, z)이고 앞(+z)으로 run만큼 내려간다. */
export function alfarda(c: Site, X: number, y: number, z: number, h: number, run: number, w = 0.42): void {
  const { k, s } = c, flat = run * 0.28;
  k.stage(0).piece(() => { k.box(w, h + 0.16, flat, s.base, X, y, z + flat / 2).box(w + 0.04, 0.07, flat + 0.04, s.pave, X, y + h + 0.16, z + flat / 2); ramp(k, w, h * 0.74 + 0.12, run - flat + 0.08, s.base, X, y, z + flat); });
}

/**
 * 망대의 몸. 첫불은 흙을 돋운 두 단 위에 통나무 틀을 세우고 뒤쪽에 사다리를 건다.
 * 돌터와 큰길은 비탈진 네모 단을 쌓아 올린다(stepped). 성문의 기둥처럼 둥근 터가 아니면 거의 곧게 선다.
 */
function shaft(c: Site, w: number, y: number, top: number): { y: number; w: number } {
  const { k, s, era } = c, h = top - y;
  if (era === 0) {
    const mh = clamp(h * 0.36, Math.min(1.4, h * 0.5), 4), t1 = mh * 0.56, a = t1 * 0.14, w2 = w - a * 2 - 0.36, w3 = w2 - (mh - t1) * 0.28, p0 = w3 / 2 - 0.16, p1 = p0 * 0.84, ym = y + mh, earth = shade(s.base, -0.03);
    const at = (t: number): number => p0 + (p1 - p0) * t, yy = (t: number): number => ym + (top - ym) * t;
    k.stage(0).frustum(w, w, t1, w - a * 2, w - a * 2, earth, 0, y).frustum(w2, w2, mh - t1, w3, w3, shade(earth, 0.03), 0, y + t1);
    k.stage(1);
    for (const q of [-1, 1]) for (const v of [-1, 1]) k.beam([q * p0, ym - 0.3, v * p0], [q * p1, top, v * p1], 0.2, s.leaf);
    for (const t of [0.5, 1]) k.piece(() => { const r = at(t); for (const v of [-1, 1]) k.box(r * 2 + 0.2, 0.14, 0.14, s.frame, 0, yy(t) - 0.16, v * r).box(0.14, 0.14, r * 2 + 0.2, s.frame, v * r, yy(t) - 0.16, 0); });
    k.stage(2);
    for (const [t0, t1b, sg] of [[0, 0.5, 1], [0.5, 1, -1]]) k.piece(() => { for (const v of [-1, 1]) k.beam([-sg * v * at(t0), yy(t0) + 0.1, v * at(t0)], [sg * v * at(t1b), yy(t1b) - 0.2, v * at(t1b)], 0.09, s.frame).beam([v * at(t0), yy(t0) + 0.1, sg * v * at(t0)], [v * at(t1b), yy(t1b) - 0.2, -sg * v * at(t1b)], 0.09, s.frame); }); // 엇건 가새
    if (c.round) ladder(k, [p0 * 0.3, ym, -(p0 + 0.5)], [p0 * 0.3, top, -(p1 + 0.14)], s.frame);
    return { y: top, w: p1 * 2 + 0.3 };
  }
  return stepped(c, w, y, top, { slim: !c.round });
}

/** 단 쌓은 몸의 한 단: 발치의 높이와 너비, 몸의 높이(띠 아래까지), 높이 1마다 안으로 드는 길이 */
export type Tier = { y: number; w: number; hb: number; sl: number };
/**
 * 비탈진 네모 단을 쌓은 몸(돌터와 큰길). 단마다 비탈진 몸 위에 밖으로 내민 곧은 띠를 두르고 위 단은 조금 물러앉는다. 맨 아랫단이 가장 많이 기운다.
 * cut은 단마다의 높이 몫이다(없으면 높이에 따라 한 단에서 세 단). slim이면(성문의 기둥) 거의 곧게 선다. late면 지붕 단계에 짓는다(마루 위에 다시 솟는 몸).
 * stair가 있으면 앞(+z)에 가파른 계단이 한 줄로 오른다: 발치가 몸에서 stair만큼 나오고 맨 윗단의 발치에서 끝나며, 거기에 어두운 문이 난다. 양옆의 넓적한 난간은 위 끝에서 곧추선다.
 * 단마다 면 가운데에 작은 네모 창을 낸다(성문의 기둥은 빼고). 맨 아랫단의 앞과 계단이 오르는 앞면, solid가 참인 자리(단, 면)에는 내지 않는다.
 * 꼭대기 높이와 맨 위 띠의 너비, 단마다의 치수를 돌려준다.
 */
export function stepped(c: Site, w: number, y: number, top: number, o: { cut?: number[]; stair?: number; slim?: boolean; late?: boolean; solid?: (tier: number, side: number) => boolean } = {}): { y: number; w: number; tiers: Tier[] } {
  const { k, s, era } = c, h = top - y, white = era === 1, cuts = o.cut ?? (h > 6.5 ? [0.4, 0.33, 0.27] : h > 3.2 ? [0.56, 0.44] : [1]), n = cuts.length;
  const set = o.slim ? 0.05 : clamp(w * 0.035, 0.08, 0.14), band = white ? s.base : s.frame, ground = y < 2, tiers: Tier[] = [];
  let ww = w, yy = y, last = w, zs = w / 2; // zs: 계단이 끝나는 턱의 앞 끝
  for (let i = 0; i < n; i++) {
    const th = h * cuts[i], bh = clamp(th * 0.13, 0.28, 0.46), hb = th - bh, y1 = yy, w1 = ww;
    const lean = o.slim ? Math.min(0.05, hb * 0.012) : !i && ground ? clamp(hb * (o.stair ? 0.06 : 0.035), 0.1, 0.24) : clamp(hb * 0.027, 0.04, 0.1);
    const tw = w1 - lean * 2, sl = lean / hb, bw = tw + 0.14;
    tiers.push({ y: y1, w: w1, hb, sl });
    if (o.late) k.stage(3, 0); else k.stage(n > 1 && !i ? 1 : 2);
    k.frustum(w1, w1, hb, tw, tw, i % 2 ? shade(s.wall, 0.025) : s.wall, 0, y1).box(bw, bh, bw, band, 0, y1 + hb);
    if (o.late) k.stage(3, 1); else k.stage(2, 1);
    k.piece(() => {
      if (!o.slim && hb > 1.9) for (const f of faces(w1, w1)) if (!(f.side === 0 && ((!i && ground) || o.stair)) && !o.solid?.(i, f.side)) onFace(k, f, 0, y1, 0, () => { // 작은 네모 창
        const b = hb * 0.5, a = 0.2, hh = 0.5;
        onLean(k, sl, -a - 0.07, a + 0.07, b - 0.07, b + hh + 0.07, 0.012, white ? s.base : s.pave).quad([-a, b, 0.024 - sl * b], [a, b, 0.024 - sl * b], [a, b + hh, 0.024 - sl * (b + hh)], [-a, b + hh, 0.024 - sl * (b + hh)], NIGHT);
      });
      if (white) { // 띠 아래의 붉은 줄, 맨 아랫단의 돌 굽
        for (const f of faces(w1, w1)) onFace(k, f, 0, y1, 0, () => onLean(k, sl, -tw / 2 + 0.1, tw / 2 - 0.1, hb - 0.3, hb - 0.14, 0.014, s.trim));
        if (!i && ground) ring(k, w1, w1, y1, 0.5, 0.045, shade(s.base, -0.07));
      } else { // 붉은 띠에 박은 흰 원반. 맨 아랫단에는 붉은 밑띠와 모서리의 검붉은 화산돌
        for (const f of faces(bw, bw)) onFace(k, f, 0, 0, 0, () => discs(k, f.len - 0.3, y1 + hb + bh / 2, Math.min(0.12, bh * 0.32), 0.75, s.wall, 0.02));
        if (!i && ground) {
          ring(k, w1, w1, y1, 0.6, 0.035, s.frame);
          for (const f of faces(w1, w1)) onFace(k, f, 0, y1, 0, () => {
            for (let j = 0; j < 3; j++) { const b = 0.64 + j * 0.5, half = w1 / 2 - sl * (b + 0.46), a = j % 2 ? 0.3 : 0.5; if (b + 0.46 < hb - 0.1) for (const q of [-1, 1]) onLean(k, sl, q > 0 ? half - a : -half, q > 0 ? half : -half + a, b, b + 0.46, 0.014, LAVA); }
          });
        }
      }
    });
    yy += th; last = bw;
    if (i === n - 2) zs = bw / 2 + 0.03;
    ww = tw - set * 2;
  }
  if (o.stair && n > 1) {
    const end = tiers[n - 1], a = clamp(w * 0.17, 0.3, 0.6), A = a + 0.22, z0 = w / 2 + o.stair, zb = zs - 0.45, ys = end.y, hs = ys - y, m = Math.max(3, Math.round(hs / 0.5)), p = 0.07, e = 0.012;
    const side = white ? s.base : s.pave, v: number[] = [], zAt = (t: number): number => z0 + (zs - z0) * t;
    k.stage(2, 1).piece(() => {
      k.quad([-a, y, z0], [a, y, z0], [a, ys, zs], [-a, ys, zs], s.pave); // 디딤면
      k.quad([-A, ys + e, zs + p], [A, ys + e, zs + p], [A, ys + e, zb], [-A, ys + e, zb], side); // 맨 위의 턱
      for (const q of [-1, 1]) { // 넓적한 난간: 디딤면보다 도드라지고 위 끝에서 곧추선다
        k.quad([q > 0 ? a : -A, y, z0 + p], [q > 0 ? A : -a, y, z0 + p], [q > 0 ? A : -a, ys, zs + p], [q > 0 ? a : -A, ys, zs + p], side);
        if (q > 0) k.quad([A, y, z0 + p], [A, y, zb], [A, ys + e, zb], [A, ys + e, zs + p], side).quad([a, y, z0], [a, y, z0 + p], [a, ys, zs + p], [a, ys, zs], side);
        else k.quad([-A, y, zb], [-A, y, z0 + p], [-A, ys + e, zs + p], [-A, ys + e, zb], side).quad([-a, y, z0 + p], [-a, y, z0], [-a, ys, zs], [-a, ys, zs + p], side);
        k.box(0.26, 0.5, 0.36, side, q * (a + 0.11), ys, zs - 0.1);
      }
      for (let j = 1; j < m; j++) { const t0 = j / m, t1 = t0 + 0.07 / hs; v.push(-a, y + hs * t0, zAt(t0) + e, a, y + hs * t0, zAt(t0) + e, a, y + hs * t1, zAt(t1) + e, -a, y + hs * t0, zAt(t0) + e, a, y + hs * t1, zAt(t1) + e, -a, y + hs * t1, zAt(t1) + e); }
      mesh(k, v, shade(s.pave, -0.2));
      const dh = Math.min(2, end.hb - 0.25), dx = Math.min(a, 0.5), zf = end.w / 2; // 계단 끝의 어두운 문
      k.quad([-dx, ys, zf + 0.015], [dx, ys, zf + 0.015], [dx, ys + dh, zf - end.sl * dh + 0.015], [-dx, ys + dh, zf - end.sl * dh + 0.015], NIGHT).box(dx * 2 + 0.36, 0.18, 0.14, band, 0, ys + dh, zf - end.sl * dh);
    });
  }
  return { y: top, w: last, tiers };
}

/** 성문의 길 위를 건너는 인방. 돌터: 굵은 들보 둘 위에 회칠한 벽을 올리고 서까래 끝을 내민다. 큰길: 흰 돌 인방에 붉은 띠와 둥근 돌 원반을 두른다. 꼭대기 높이를 돌려준다. */
function portal(c: Site, pw: number, ph: number, t: number, y: number): number {
  const { k, s, era } = c, yy = y + ph;
  if (era === 0) return 0;
  if (era === 1) {
    k.stage(1).piece(() => { for (const v of [-1, 1]) k.box(pw + 0.5, 0.34, 0.36, s.frame, 0, yy, v * (t / 2 - 0.18)); k.box(pw + 0.3, 0.1, t - 0.7, shade(s.frame, 0.06), 0, yy + 0.12, 0); });
    k.stage(2).box(pw + 0.5, 0.36, t - 0.06, s.wall, 0, yy + 0.34);
    k.stage(2, 1).piece(() => { for (const u of bays(pw - 0.5, 1, 2)) k.box(0.16, 0.16, t + 0.3, s.frame, u, yy + 0.42, 0); });
    return yy + 0.7;
  }
  k.stage(1).box(pw + 0.6, 0.7, t, s.wall, 0, yy);
  k.stage(2, 1).piece(() => {
    for (const v of [0, Math.PI]) k.at(0, 0, 0, v, () => { k.quad([-pw / 2, yy + 0.1, t / 2 + 0.012], [pw / 2, yy + 0.1, t / 2 + 0.012], [pw / 2, yy + 0.6, t / 2 + 0.012], [-pw / 2, yy + 0.6, t / 2 + 0.012], s.frame); discs(k, pw - 0.4, yy + 0.35, 0.13, 0.75, s.wall, t / 2 + 0.024); });
  });
  return yy + 0.7;
}

/** 갈대 울: 키가 고르지 않은 갈대 다발을 세우고 두 줄로 묶는다. 길이 len으로 x를 따라 놓인다(가운데가 0). */
function canes(c: Site, len: number, h: number, z = 0): void {
  const { k, s } = c, n = Math.max(2, Math.round(len / 0.6));
  k.piece(() => {
    for (let i = 0; i < n; i++) k.box(len / n - 0.02, h * (0.84 + ((i * 5) % 3) * 0.08), 0.07, i % 2 ? s.roof : s.roof2, ((i + 0.5) / n - 0.5) * len, 0, z);
    for (const v of [0.3, 0.7]) k.box(len, 0.06, 0.11, s.leaf, 0, h * v, z);
  });
}

function parapet(c: Site, len: number, t: number, y: number): number {
  const { k, s, era } = c;
  if (era === 0) { k.stage(3, 2).at(0, y, 0, 0, () => canes(c, len, 1.1, t / 2 - 0.06)); return y + 1.1; }
  // 회칠한 낮은 벽 위에 계단 모양 총안. 큰길은 벽에 붉은 띠를 두른다.
  const md = Math.min(0.4, t), z = (t - md) / 2, n = Math.max(1, Math.round(len / 1.8)), seg = len / n;
  k.stage(3, 2).piece(() => {
    k.box(len, 0.95, md, s.wall, 0, y, z);
    if (era === 2) k.box(len - 0.04, 0.16, md + 0.05, s.frame, 0, y + 0.6, z);
    for (let i = 0; i < n; i++) { const x = ((i + 0.5) / n - 0.5) * len; k.box(seg * 0.52, 0.36, md, s.wall, x, y + 0.95, z).box(seg * 0.26, 0.34, md, shade(s.wall, 0.02), x, y + 1.31, z); }
  });
  return y + 1.65;
}

// ---------- 곁들이 ----------

/** 용설란 한 포기: 끝이 뾰족한 잎이 둥글게 벌어진다 */
export function maguey(k: Kit, x: number, y: number, z: number, sc = 1): void {
  const v: number[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.3, r = (0.55 + (i % 2) * 0.14) * sc, sx = Math.sin(a), cz = Math.cos(a);
    const p = [x - cz * 0.11 * sc, y, z + sx * 0.11 * sc], q = [x + cz * 0.11 * sc, y, z - sx * 0.11 * sc], tip = [x + sx * r, y + (0.5 + (i % 3) * 0.13) * sc, z + cz * r];
    v.push(...p, ...q, ...tip, ...q, ...p, ...tip);
  }
  mesh(k, v, AGAVE);
}
/** 깃털 부채: 장대 끝에 깃털을 부채꼴로 편 표지. 깃털 공예를 보인다. */
export function fan(c: Site, x: number, y: number, z: number, h = 1.9, r = 0.5): void {
  const { k, s } = c, tones = [c.cloth, MAIZE, s.roof2, MAIZE, c.cloth];
  k.piece(() => {
    k.drum(0.035, 0.05, h, 5, POLE, x, y, z, false);
    tones.forEach((tone, i) => {
      const a0 = ((i - 2.5) / 5) * 2.4, a1 = ((i - 1.5) / 5) * 2.4, p: P3 = [x, y + h - 0.05, z], q: P3 = [x + Math.sin(a0) * r, y + h + Math.cos(a0) * r, z], t: P3 = [x + Math.sin(a1) * r, y + h + Math.cos(a1) * r, z];
      k.tri(p, t, q, tone).tri(p, q, t, tone);
    });
  });
}
/** 살림 소품을 x를 따라 한 줄로 놓는다(너비 3m, 깊이 0.8m 안). */
function clutter(c: Site, x: number, z: number, y = 0, n = 3): void {
  const { k, s, era } = c;
  k.stage(3, 3);
  if (era === 0) { // 물동이와 말린 옥수수 걸이, 땔감, 갈돌
    k.pot(x, y, z, 2, CLAY, s.trim);
    if (n > 1) k.piece(() => {
      for (const q of [-1, 1]) k.frustum(0.08, 0.08, 1.5, 0.06, 0.06, s.leaf, x + 0.95 + q * 0.45, y, z);
      k.box(1.1, 0.06, 0.06, s.leaf, x + 0.95, y + 1.42, z);
      for (const u of [-0.3, -0.1, 0.1, 0.3]) k.frustum(0.05, 0.05, 0.3, 0.11, 0.11, MAIZE, x + 0.95 + u, y + 1.1, z);
    });
    if (n > 2) logs(k, x - 0.85, y, z, 1.1, 3, 0.2);
    if (n > 3) k.piece(() => k.box(0.52, 0.18, 0.32, ROCK, x + 1.85, y, z).box(0.36, 0.1, 0.1, shade(ROCK, 0.06), x + 1.85, y + 0.18, z));
  } else if (era === 1) { // 꽃 화분과 용설란, 기둥선인장 몇 그루, 물독
    flower(c, x, y, z, 1.3);
    if (n > 1) maguey(k, x + 0.9, y, z + 0.05);
    if (n > 2) k.piece(() => { for (const [u, hh] of [[-0.95, 1.5], [-0.66, 1.15], [-1.22, 1]]) k.frustum(0.26, 0.26, hh, 0.18, 0.18, CACTUS, x + u, y, z); });
    if (n > 3) k.pot(x + 1.75, y, z, 2, CLAY, s.wall);
  } else { // 꽃을 심은 돌 화분과 흰 항아리, 돌 화로, 깃털 부채
    flower(c, x, y, z, 1.3);
    if (n > 1) k.pot(x + 0.75, y, z, 2, s.wall, s.trim);
    if (n > 2) { k.piece(() => k.drum(0.2, 0.3, 0.5, 6, s.base, x - 0.8, y, z, false).drum(0.36, 0.22, 0.2, 6, shade(s.base, -0.08), x - 0.8, y + 0.5, z)); k.glowAs(GLOW.ember, () => k.bead(0.13, '#ff9a2e', x - 0.8, y + 0.72, z, 0.7, true)); }
    if (n > 3) fan(c, x + 1.5, y, z);
  }
}

/** 방패 걸이: 기둥 둘 사이의 가로대에 둥근 방패 셋을 건다 */
function shields(c: Site, x: number, y: number, z: number): void {
  const { k, s } = c;
  k.piece(() => {
    for (const q of [-1, 1]) k.frustum(0.12, 0.12, 1.5, 0.09, 0.09, POLE, x + q * 0.95, y, z);
    k.box(2.1, 0.09, 0.09, POLE, x, y + 1.36, z);
    [c.cloth, MAIZE, s.trim].forEach((tone, i) => roundel(k, 0.3, tone, '#f1e6cc', x + (i - 1) * 0.62, y + 1, z + 0.05));
  });
}
/** 수련터 마당: 뒤쪽에 흑요석 날을 단 창 걸이와 둥근 방패를 건 틀, 앞쪽에 내리치는 통나무 기둥과 짚 인형 */
function drill(c: Site, x0: number, x1: number, z0: number, z1: number, y: number): void {
  const { k, s } = c, w = x1 - x0, deep = z1 - z0, mx = (x0 + x1) / 2, big = w > 6;
  k.stage(3, 3);
  spears(k, mx + w * 0.27, y, z0 + 0.5, big ? 5 : 3, 0, POLE, '#35343a');
  if (big) shields(c, mx - w * 0.28, y, z0 + 0.45);
  if (deep < 2.6) return;
  const tz = z0 + deep * 0.6;
  for (const q of big ? [-1, 1] : [1]) k.piece(() => k.drum(0.19, 0.23, 1.7, 7, s.leaf, mx + q * w * 0.3, y, tz).drum(0.235, 0.245, 0.5, 7, ROPE, mx + q * w * 0.3, y + 0.75, tz, false)); // 가운데에 새끼를 감은 기둥
  if (big) dummy(k, mx - w * 0.04, y, tz + 0.5, POLE, c.cloth, 0.2);
}

/** 마당의 울. 첫불은 고르지 않게 세워 엮은 갈대 울, 돌터는 기둥선인장을 줄지어 심은 산 울타리, 큰길은 붉은 띠를 두른 흰 담 */
function fence(c: Site, x0: number, z0: number, x1: number, z1: number, y: number, h: number): boolean {
  const { k, s, era } = c, dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz);
  k.at((x0 + x1) / 2, y, (z0 + z1) / 2, Math.atan2(-dz, dx), () => {
    if (era === 0) { k.stage(2); canes(c, len, h); return; }
    if (era === 1) { // 키가 들쭉날쭉한 기둥선인장
      const n = Math.max(2, Math.round(len / 0.52));
      k.stage(2).piece(() => { for (let i = 0; i < n; i++) { const t = 0.3 - ((i * 3) % 4) * 0.025; k.frustum(t, t, h * (0.78 + ((i * 7) % 5) * 0.085), t * 0.72, t * 0.72, i % 3 ? CACTUS : shade(CACTUS, 0.05), ((i + 0.5) / n - 0.5) * len, 0, (((i * 5) % 3) - 1) * 0.04); } });
      return;
    }
    k.stage(2).box(len, 0.5, 0.34, s.frame, 0, 0, 0).box(len, h - 0.62, 0.3, s.wall, 0, 0.5, 0);
    k.stage(3, 2).box(len + 0.04, 0.12, 0.4, s.pave, 0, h - 0.12, 0);
  });
  return true;
}

/** 가마 덮개와 굴뚝 머리: 불에 강한 검붉은 화산돌 */
const hot = (): string => LAVA;

/** 아즈텍의 건물 부품. 화톳마루와 성벽처럼 이 문명만의 모습은 aztec.ts가 더한다. */
export const parts: Omit<Civ, 'special'> = { name: '아즈텍', styles, podium, block, rise, roof, column, shaft, parapet, portal, clutter, drill, fence, hot };
