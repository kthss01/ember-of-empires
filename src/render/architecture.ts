import { lookEra } from '../sim/era';
import * as THREE from 'three';
import { BUILDINGS, FACTIONS } from '../sim/config';
import type { BuildingType, Era, FactionId } from '../sim/types';
import { CIVS } from './builds';
import { cover, CREAM, DARK, deck, dummy, fire, IRON, place, PLANK, ROCK, WATER, wheel, yard } from './builds/common';
import type { Site } from './builds/types';
import { Kit } from './kit';
import { landmark } from './landmarks';

// 건물 모델. 한 건물의 모습은 세 가지로 정해진다.
//  - 문명: 벽, 지붕, 기둥, 단의 생김새. builds/ 아래에 문명마다 파일 하나가 있다.
//  - 시대: 재료와 양식. 첫불은 풀과 흙과 통나무, 돌터는 돌 기단과 기와(또는 회칠), 큰길은 다듬은 돌과 색을 쓴 장식.
//  - 등급: 덩치. 2등급은 곁채가 붙어 옆으로 넓어지고, 3등급은 위층이 올라가 높아진다.
// 여기에는 여러 문명이 함께 쓰는 건물 짜임을 둔다. 문명이 special로 따로 그린 건물은 그것을 쓴다.
// 바닥은 BUILDINGS의 반지름을 넘지 않는다. 앞은 z+

function hall(c: Site): void {
  const { k, s, civ, era, cloth } = c, y0 = yard(c);
  const pw = [5, 5.6, 6][era], pd = [4, 4.4, 4.6][era], pz = -0.45, w = [4.2, 4.4, 4.8][era], d = [3.2, 2.9, 3][era], h = [2, 2.3, 2.5][era];
  let y = y0;
  k.at(0, 0, pz, 0, () => { y = civ.podium(c, pw, pd, [0.3, 0.7, 1.1][era], y0, [1.6, 2.1, 2.4][era]); });
  const bz = era ? pz - pd / 2 + 0.5 + d / 2 : pz;
  const low = place(c, 0, bz, w, d, h, y, { windows: era ? 2 : 1, door: [0, [1.2, 1.1, 1.3][era], [1.5, 1.6, 1.8][era]], roof: era ? 'under' : 'main' });
  if (era) { // 앞 주랑과 위층. 큰길에서는 한 층이 더 오른다.
    const cz = bz + low.face + 0.6, n = era === 1 ? 4 : 6, ch = h - 0.12;
    for (let i = 0; i < n; i++) civ.column(c, (i / (n - 1) - 0.5) * (w - 1), cz, y, ch, 0.15);
    k.box(w - 0.4, 0.2, 0.36, s.frame, 0, y + ch, cz).box(w - 0.3, 0.1, 0.46, s.trim, 0, y + ch + 0.2, cz).box(w - 0.4, 0.06, 0.6, s.roof2, 0, y + ch + 0.24, cz - 0.32);
    for (let i = 0; i < 5; i++) k.box(0.3, 0.34, 0.04, i % 2 ? s.accent : cloth, (i / 4 - 0.5) * (w - 1.6), y + ch - 0.36, cz + 0.2);
    const up = place(c, 0, bz - 0.1, w * 0.6, d * 0.68, [0, 1.3, 1.5][era], low.seat, { windows: 1, roof: era === 2 ? 'under' : 'main' });
    k.pane(0, up.wall - 0.9, bz - 0.1 + up.face + 0.012, 0.5, 0.5, s.frame);
    if (era === 2) place(c, 0, bz - 0.1, w * 0.36, d * 0.46, 1.1, up.seat, {});
    for (const q of [-1, 1]) fire(c, q * (pw / 2 - 0.55), y, pz + pd / 2 - 0.6, 1.1);
  } else k.drum(0.62, 0.72, 0.16, 8, ROCK, 0, y0, 2.9).flame(0, y0 + 0.12, 2.9, 1.3); // 첫불: 집 앞의 큰 모닥불
  for (const q of [-1, 1]) k.flag(q * 2.8 - 0.4, y0, 2, 3.6 + era * 0.6, cloth, s.frame, 0.8);
  civ.clutter(c, -2.3, 2.5, y0);
}

function house(c: Site): void {
  const { k, s, civ, era, level, cloth } = c, y0 = yard(c), x = -0.25, z = -0.3, w = 2.5, d = 1.9, h = [1.35, 1.5, 1.6][era];
  let y = y0;
  if (era === 2) k.at(x, 0, z, 0, () => { y = civ.podium(c, 3, 2.4, 0.25, y0, 0.9); });
  const low = place(c, x, z, w, d, h, y, { windows: 1, door: [0, 0.6, 1.05], roof: level > 2 ? 'under' : 'main' });
  if (level > 2) place(c, x, z, w * 0.64, d * 0.72, 1.05, low.seat, { windows: 1 }); // 3등급: 위층
  if (level > 1) place(c, 1.42, -0.5, 1, 1.1, h * 0.75, y0, { door: [0, 0.42, 0.8], roof: 'small' }); // 2등급부터: 곁채
  if (era === 0) k.drum(0.26, 0.32, 0.12, 6, ROCK, -1.4, y0, 1.25).flame(-1.4, y0 + 0.08, 1.25, 0.5); // 마당의 불
  else { // 문 앞 차양
    for (const q of [-0.8, 0.8]) k.box(0.08, y - y0 + 1.16, 0.08, s.frame, x + q, y0, z + d / 2 + 0.72);
    k.add(new THREE.BoxGeometry(1.8, 0.05, 0.78).rotateX(0.26).translate(x, y + 1.25, z + d / 2 + 0.38), cloth);
  }
  civ.clutter(c, 1.1, 1.25, y0);
}

function storehouse(c: Site): void {
  const { k, s, civ, era, level } = c, y0 = yard(c), x = -0.25, z = -0.35, w = 2.7, d = 1.9, h = [1.4, 1.5, 1.65][era];
  let y = y0;
  k.at(x, 0, z, 0, () => { y = civ.podium(c, 3.3, 2.5, [0.3, 0.4, 0.5][era], y0, 1.1); });
  const low = place(c, x, z, w, d, h, y, { door: [0, 1, 1.1], roof: level > 2 ? 'under' : 'main' });
  if (level > 2) { // 3등급: 다락과 도르래
    const up = place(c, x, z, w * 0.62, d * 0.7, 0.95, low.seat, {}), fz = z + d / 2 + 0.7;
    k.beam([x, up.wall - 0.1, z + d * 0.3], [x, up.wall - 0.02, fz + 0.05], 0.1, s.frame).beam([x, up.wall - 0.06, fz], [x, y + 1.55, fz], 0.03, CREAM).bead(0.2, '#d9c08c', x, y + 1.4, fz, 1.1);
  }
  if (level > 1) { // 2등급부터: 곁에 달아 낸 헛간
    for (const q of [-0.5, 0.5]) k.box(0.09, 1.2, 0.09, s.frame, 1.95, y0, z + q);
    k.add(new THREE.BoxGeometry(0.95, 0.06, 1.4).rotateZ(-0.3).translate(1.58, y0 + 1.32, z), s.roof2);
    k.box(0.5, 0.5, 0.5, '#b9864c', 1.55, y0, z - 0.3).box(0.4, 0.4, 0.4, '#a87640', 1.6, y0, z + 0.3);
  }
  k.box(0.5, 0.5, 0.5, '#b9864c', 1.45, y0, 1.25, 0.3).box(0.36, 0.36, 0.36, '#c69658', 1.5, y0 + 0.5, 1.22, 0.7);
  for (let i = 0; i < 3; i++) k.bead(0.24, i % 2 ? '#d9c08c' : '#c8ab74', -1.85 + i * 0.36, y0 + 0.17, 1.0 + (i % 2) * 0.3, 0.8); // 곡식 자루
  civ.clutter(c, 0.75, 1.75, y0);
}

function workshop(c: Site): void {
  const { k, s, era, level } = c, y0 = yard(c), fx = 1.7, fz = -0.75, tall = [0, 1.3, 2.1][era] + (level - 1) * 0.5;
  place(c, -0.65, -0.6, 2.8, 2.2, [1.5, 1.6, 1.75][era], y0, { windows: 1, door: [0, 1.1, 1.2] });
  // 가마와 굴뚝. 시대가 오르고 등급이 오를수록 높다.
  if (era === 0) k.drum(0.3, 0.66, 1, 8, s.wall, fx, y0, fz).drum(0.2, 0.2, 0.12, 6, DARK, fx, y0 + 1, fz, false);
  else k.batter(1.2, 1.25, 1.2, 0.1, s.base, fx, y0, fz).batter(0.62, tall, 0.62, 0.07, era === 1 ? ROCK : s.frame, fx, y0 + 1.25, fz - 0.1).box(0.74, 0.12, 0.74, s.trim, fx, y0 + 1.25 + tall, fz - 0.1);
  k.box(0.56, 0.5, 0.2, s.base, fx, y0, fz + 0.6).arch(fx, y0 + 0.05, fz + 0.705, 0.36, 0.38, '#ff8a2e', 0, true);
  if (level > 2) k.batter(0.4, tall + 0.5, 0.4, 0.04, s.frame, fx - 0.42, y0 + 1.25, fz + 0.3).bead(0.16, '#ff9a2e', fx - 0.42, y0 + 1.8 + tall, fz + 0.3, 1, true); // 3등급: 둘째 굴뚝
  // 모루와 물통, 숫돌
  k.drum(0.2, 0.24, 0.42, 6, s.frame, 0.95, y0, 1.15).box(0.56, 0.16, 0.22, IRON, 0.95, y0 + 0.42, 1.15).box(0.2, 0.1, 0.2, IRON, 0.95, y0 + 0.58, 1.15);
  k.drum(0.32, 0.28, 0.44, 7, s.frame, 1.85, y0, 1.05, false).drum(0.3, 0.3, 0.02, 7, WATER, 1.85, y0 + 0.4, 1.05);
  wheel(k, -1.7, y0 + 0.5, 1.6, 0.38, ROCK); k.box(0.3, 0.5, 0.5, PLANK, -1.7, y0, 1.6);
  if (level > 1) { // 2등급부터: 모루 위에 지붕을 인 작업 칸
    for (const a of [0.4, 1.6]) for (const b of [0.55, 1.75]) k.box(0.1, 1.6 - (b - 0.55) * 0.2, 0.1, s.frame, a, y0, b);
    k.add(new THREE.BoxGeometry(1.5, 0.06, 1.5).rotateX(0.2).translate(1, y0 + 1.52, 1.15), s.roof2);
  }
  c.civ.clutter(c, -0.6, 1.7, y0);
}

function barracks(c: Site): void {
  const { k, s, era, level, cloth } = c, y0 = yard(c), z = -1.3, w = 4, d = 1.7, h = [1.6, 1.75, 1.9][era];
  const low = place(c, 0, z, w, d, h, y0, { windows: 2, door: [0, 0.95, 1.3], roof: level > 2 ? 'under' : 'main' });
  if (level > 2) place(c, 0, z, w * 0.5, d * 0.78, 1.1, low.seat, { windows: 1 }); // 3등급: 위층
  if (level > 1) for (const q of [-1, 1]) place(c, q * 1.85, z + 0.95, 0.9, 0.9, h + 0.9, y0, { roof: 'small' }); // 2등급부터: 양쪽 망대
  k.drum(1.2, 1.2, 0.04, 12, '#d3b67c', -0.6, y0, 1.35); // 모래를 깐 훈련 마당
  dummy(k, -1.3, y0, 1.1, s.frame, cloth); dummy(k, -0.3, y0, 1.9, s.frame, cloth);
  for (const x of [1.15, 2.25]) k.box(0.09, 0.95, 0.09, s.frame, x, y0, 1.7);
  k.box(1.3, 0.08, 0.08, s.frame, 1.7, y0 + 0.86, 1.7);
  for (let i = 0; i < 4; i++) { const x = 1.3 + i * 0.27; k.beam([x, y0, 1.98], [x, y0 + 1.6, 1.64], 0.045, '#80583a').cone(0.07, 0.26, 4, era ? '#c8d0d4' : '#d8c7a0', x, y0 + 1.58, 1.64); } // 창 걸이
  k.drum(0.4, 0.4, 0.07, 8, cloth, 2.05, y0, 0.75).drum(0.13, 0.13, 0.12, 6, era ? '#e8b54a' : s.frame, 2.05, y0, 0.75);
  for (const q of [-1, 1]) k.flag(q * 2.45 - 0.35, y0, 0.5, 3 + era * 0.3, cloth, s.frame);
}

function outpost(c: Site): void {
  const { k, s, civ, era, level, cloth } = c, y0 = yard(c), t = civ.shaft(c, 1.9, 2.3 + era * 0.45 + (level - 1) * 0.55, y0), w = t.w + 0.34, top = deck(c, w, t.y);
  fire(c, 0, top, 0, 1.4 + level * 0.15); // 봉화
  k.box(0.5, 1.3, 0.04, cloth, 0, t.y - 1.36, w / 2 - 0.02);
  if (level > 1) k.flag(-w / 2 + 0.12, top, -w / 2 + 0.12, 1.7, cloth, s.frame, 0.6);
  if (level > 2) for (const q of [-1, 1]) fire(c, q * 1.25, y0, 0.7, 0.75); // 3등급: 곁불
}

function tower(c: Site): void {
  const { k, s, civ, era, level, cloth } = c, y0 = yard(c), t = civ.shaft(c, 2, 3.3 + era * 0.25 + (level - 1) * 0.7, y0), w = t.w + 0.4, top = deck(c, w, t.y);
  for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.12, 1.5, 0.12, s.frame, a * (w / 2 - 0.2), top, b * (w / 2 - 0.2));
  const r = cover(c, 0, 0, w - 0.2, w - 0.2, top + 1.5, 'small');
  k.box(0.56, 1.3, 0.04, cloth, 0, t.y - 1.36, w / 2 - 0.02);
  if (level > 1) for (const a of [-1, 1]) for (const b of [-1, 1]) k.batter(0.5, 1.3 + level * 0.25, 0.5, 0.12, s.base, a * 0.84, y0, b * 0.84); // 2등급부터: 버팀벽
  if (level > 2) { k.flag(0, r.top - 0.15, 0, 1.3, cloth, s.frame, 0.6); for (const q of [-1, 1]) k.lamp(q * (w / 2 - 0.2), top + 1.1, w / 2 - 0.2, 0.9, s.trim); }
}

/** 성벽 한 칸: x로 3.5, 두께 1.1 */
function wall(c: Site): void {
  const { k, s, civ, era, level, cloth } = c, L = 3.5, H = [1.9, 2, 2.2][era] + (level - 1) * 0.3, t = 0.82;
  if (era === 0) { // 말뚝 울타리와 흙 둔덕
    k.frustum(L, 1.06, 0.5, L, 0.5, s.base);
    for (let i = 0; i < 9; i++) { const x = -1.56 + i * 0.39, h = H + (i % 3) * 0.13, wood = i % 2 ? s.frame : s.leaf; k.drum(0.17, 0.19, h, 5, wood, x, 0, 0, false).cone(0.17, 0.32, 5, wood, x, h, 0); }
    k.box(L, 0.1, 0.08, s.roof2, 0, H * 0.35, 0.19).box(L, 0.1, 0.08, s.roof2, 0, H * 0.8, 0.19);
    return;
  }
  k.frustum(L, 1.06, H, L, t, era === 1 ? s.base : s.wall);
  if (era === 2) k.frustum(L, 1.08, H * 0.24, L, 1.08 - 0.07, s.frame).box(L, 0.1, t + 0.06, s.trim, 0, H - 0.3); // 큰길: 색을 넣은 밑단과 띠
  civ.parapet(c, L, t, H);
  if (level > 1) for (const q of [-1, 1]) k.frustum(0.46, 0.18, H * 0.86, 0.36, 0.08, era === 1 ? s.pave : s.base, q * 0.88, 0, 0.45); // 2등급부터: 버팀벽
  if (level > 2) k.box(0.5, 0.9, 0.04, cloth, 0, H - 1.35, 0.5); // 3등급: 문명 색 휘장
}

/** 성문: 성벽과 같은 자리를 차지한다. 가운데 1.6이 길이다. */
function gate(c: Site): void {
  const { k, s, civ, era, level, cloth } = c, H = [2.5, 2.7, 2.9][era] + (level - 1) * 0.25, mat = era === 1 ? s.base : s.wall;
  if (era === 0) { // 통나무 문틀과 말뚝
    for (const q of [-1, 1]) {
      k.drum(0.2, 0.24, H + 0.3, 6, s.frame, q, 0, 0, false).cone(0.2, 0.3, 6, s.frame, q, H + 0.3, 0);
      for (const x of [1.32, 1.56]) k.drum(0.15, 0.17, H * 0.78, 5, s.leaf, q * x, 0, 0, false).cone(0.15, 0.28, 5, s.leaf, q * x, H * 0.78, 0);
    }
    k.box(2.5, 0.2, 0.22, s.frame, 0, H - 0.2).box(2.2, 0.08, 0.5, s.roof, 0, H);
  } else {
    for (const q of [-1, 1]) k.frustum(0.95, 1.06, H, 0.89, 0.9, mat, q * 1.275).box(0.93, 0.1, 0.96, s.trim, q * 1.275, H * 0.72);
    if (era === 2) for (const q of [-1, 1]) k.frustum(0.97, 1.08, H * 0.22, 0.96, 1.04, s.frame, q * 1.275);
    k.box(1.7, 0.44, 0.84, era === 1 ? s.frame : mat, 0, H - 0.44);
    if (level > 2) { // 3등급: 문 위에 올린 다락
      const up = civ.block(c, 2.3, 0.86, 1.05, H, { roof: 'small', eave: 0.1 });
      k.pane(0, H + 0.4, up.face + 0.012, 0.4, 0.36, s.frame);
      for (const q of [-1, 1]) k.at(q * 1.45, 0, 0, 0, () => { civ.parapet(c, 0.6, 0.9, H); });
    } else civ.parapet(c, 3.5, 0.9, H);
    if (level > 1) for (const q of [-1, 1]) k.flag(q * 1.5 - (q > 0 ? 0.5 : 0), H + 0.4, -0.2, 1.3, cloth, s.frame, 0.5); // 2등급부터: 깃발
  }
  for (const q of [-1, 1]) k.at(q * 0.8, 0, 0, -q * 0.3, () => { // 조금 열린 문짝
    const lh = H - (era ? 0.5 : 0.3);
    k.box(0.78, lh, 0.09, s.leaf, -q * 0.39, 0.04).box(0.78, 0.1, 0.12, era ? s.trim : s.roof2, -q * 0.39, lh * 0.3).box(0.78, 0.1, 0.12, era ? s.trim : s.roof2, -q * 0.39, lh * 0.76);
  });
  k.box(0.6, 0.66, 0.04, cloth, 0, H - (era ? 0.4 : 0.95), era ? 0.44 : 0.13);
}

const COMMON: Partial<Record<BuildingType, (c: Site) => void>> = { hall, house, storehouse, workshop, barracks, outpost, tower, wall, gate };

const cache = new Map<string, ReturnType<Kit['build']>>();
/** 아직 제 모습이 없는 건축은 가장 비슷한 것으로 보여 준다. 모델이 들어오면 여기서 지운다. */
const STAND_IN: Partial<Record<BuildingType, BuildingType>> = { launchpad: 'observatory', lighthouse: 'observatory', skyear: 'observatory', archive: 'academy', garden: 'wonder', greatgate: 'wonder', glasshall: 'wonder', irontower: 'wonder', shellhouse: 'wonder' };
/** 건물 모델. level은 건물 등급(1~3)이다. 같은 인자에는 늘 같은 결과를 돌려준다. */
export function buildingModel(type: BuildingType, f: FactionId, age: Era, level = 1): ReturnType<Kit['build']> {
  type = STAND_IN[type] ?? type;
  const era = lookEra(age); // 모습이 없는 새 시대는 앞 시대의 모습으로 그린다.
  const key = `${type}|${f}|${era}|${level}`, hit = cache.get(key);
  if (hit) return hit;
  const k = new Kit(), civ = CIVS[f];
  const c: Site = { k, f, civ, s: civ.styles[era], era, level: Math.max(1, Math.min(3, Math.round(level))), cloth: FACTIONS[f].color, r: BUILDINGS[type].radius };
  if (!civ.special?.[type]?.(c) && !landmark(c, type)) COMMON[type]?.(c);
  const out = k.build();
  cache.set(key, out);
  return out;
}
