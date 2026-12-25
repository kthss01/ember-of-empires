import { BARRIER, BUILDINGS } from '../../sim/config';
import { lookEra } from '../../sim/era';
import { WONDER_IDS } from '../../sim/techs';
import type { BuildingType, Era } from '../../sim/types';

// 건물의 크기를 읽는 한 곳. 모든 건물 모델은 여기서 얻은 w, d, h로 치수를 잡는다.
// 표는 둘이다: 지금 규칙(BUILDINGS의 반지름)에 맞춘 옛 크기와, docs/16-building.md 1절의 새 크기.
// 규칙이 새 크기로 바뀌면 nextSizes()가 저절로 참이 되어 새 표로 넘어간다. 바꿀 곳은 nextSizes 한 줄이다.

/** 밑변 w × d(앞은 +z)와 다 지었을 때의 꼭대기 높이 h. round면 밑변이 지름 w인 원이다. */
export interface Size { w: number; d: number; h: number; round: boolean }
interface Row { w: number; d: number; h: [number, number, number]; round?: true }

const rect = (w: number, d: number, ...h: [number, number, number]): Row => ({ w, d, h });
const disc = (w: number, ...h: [number, number, number]): Row => ({ w, d: w, h, round: true });
/** 세상에 하나뿐인 불가사의 여덟과 발사대의 밑변과 높이(docs/11-eras-and-victory.md의 '크기와 자리'). 시대가 바뀌어도 그대로다. */
const GREAT = {
  lighthouse: [18, 18, 52], garden: [24, 24, 40], archive: [24, 20, 40], greatgate: [24, 14, 42], glasshall: [24, 24, 40], irontower: [22, 22, 55], skyear: [24, 24, 44], shellhouse: [24, 22, 42], launchpad: [24, 24, 55],
} satisfies Record<(typeof WONDER_IDS)[number] | 'launchpad', [number, number, number]>;
type Great = keyof typeof GREAT;
const greats = (row: (id: Great, w: number, d: number, h: number) => Row): Record<Great, Row> => Object.fromEntries((Object.keys(GREAT) as Great[]).map(id => [id, row(id, ...GREAT[id])])) as Record<Great, Row>;

/** 새 크기(m). 높이는 첫불 / 돌터 / 큰길에 처음 지었을 때의 꼭대기. 그 시대에 못 짓는 칸은 가장 가까운 값으로 채웠다. */
const NEXT: Record<BuildingType, Row> = {
  hall: rect(16, 14, 14, 18, 24), storehouse: rect(8, 7, 6, 7, 8), house: rect(7, 6, 5.5, 7, 9), workshop: rect(10, 8, 7, 8, 9), barracks: rect(12, 10, 7, 8, 9),
  cookfire: disc(3.6, 3, 3, 3), farm: rect(12, 10, 2.5, 2.5, 2.5), trap: disc(2, 0.9, 0.9, 0.9),
  mine: rect(8, 7, 8, 8, 9), stable: rect(12, 8, 7, 7, 8), siegeyard: rect(14, 12, 9, 9, 11), academy: rect(12, 9, 10, 10, 13), market: rect(12, 10, 6, 6, 7),
  stage: rect(15, 13, 10, 10, 10), monument: rect(5, 5, 12, 12, 15),
  outpost: disc(6, 13, 15, 18), tower: disc(5, 14, 14, 17), slingtower: disc(6.5, 13, 13, 13),
  wall: rect(6, 2, 3.2, 4.6, 6), gate: rect(12, 3, 6, 8, 10),
  observatory: rect(18, 18, 28, 28, 28), wonder: rect(24, 24, 44, 44, 44),
  ...greats((_, w, d, h) => rect(w, d, h, h, h)),
};

/** 옛 크기: 네모난 건물은 부딪히는 원(반지름) 안에 드는 네모, 둥근 건물은 그 원. 높이는 지금까지의 모델 높이에 사람 키를 맞춘 값이다. */
const old = (type: BuildingType, ...h: [number, number, number]): Row => { const s = Math.round(BUILDINGS[type].radius * 15) / 10; return { w: s, d: s, h }; };
const ring = (type: BuildingType, ...h: [number, number, number]): Row => ({ w: BUILDINGS[type].radius * 2, d: BUILDINGS[type].radius * 2, h, round: true });
const NOW: Record<BuildingType, Row> = {
  hall: old('hall', 8, 8.5, 9), storehouse: old('storehouse', 4.4, 4.7, 5), house: old('house', 3.9, 4.1, 4.5), workshop: old('workshop', 4.2, 4.4, 4.7), barracks: old('barracks', 4.2, 4.4, 4.7),
  cookfire: ring('cookfire', 2.4, 2.4, 2.4), farm: old('farm', 2.2, 2.2, 2.2), trap: ring('trap', 0.9, 0.9, 0.9),
  mine: old('mine', 4.6, 4.6, 5), stable: old('stable', 4.2, 4.2, 4.6), siegeyard: old('siegeyard', 4.8, 4.8, 5.2), academy: old('academy', 5, 5, 5.6), market: old('market', 4, 4, 4.4),
  stage: old('stage', 5.5, 5.5, 5.5), monument: old('monument', 5.6, 5.6, 6.2),
  outpost: ring('outpost', 5.6, 6.1, 6.6), tower: ring('tower', 7.6, 7.6, 8.2), slingtower: ring('slingtower', 6.2, 6.2, 6.2),
  wall: rect(BARRIER.halfLength * 2, BARRIER.halfThick * 2, 2.8, 3.4, 3.9), gate: rect(BARRIER.halfLength * 2, 1.5, 4.4, 5.3, 5.8),
  observatory: old('observatory', 7, 7, 7), wonder: old('wonder', 11.6, 11.6, 11.6),
  // 불가사의와 발사대는 제 모양 그대로, 긴 변이 옛 터에 들도록 줄인다.
  ...greats((id, w, d, h) => { const s = old(id, 0, 0, 0).w / Math.max(w, d), r = (v: number): number => Math.round(v * s * 10) / 10; return rect(r(w), r(d), r(h), r(h), r(h)); }),
};

let forced: boolean | null = null;
/** 새 크기 표를 쓰는가. 규칙이 새 크기(화톳마루 16 × 14)로 바뀌면 저절로 참이 된다. */
export const nextSizes = (): boolean => forced ?? BUILDINGS.hall.radius > 6;
/** 개발용 화면에서 표를 바꿔 본다. null이면 규칙을 따른다. 게임 코드에서는 부르지 않는다. */
export function forceSizes(next: boolean | null): void { forced = next; }

/** 건물의 밑변과 높이. 밑변은 시대와 등급이 올라도 그대로이고, 높이만 등급마다 10%쯤 자란다. 모습이 없는 새 시대는 앞 시대의 높이를 쓴다. */
export function sizeOf(type: BuildingType, era: Era, level = 1): Size {
  const row = (nextSizes() ? NEXT : NOW)[type], grow = 1.1 ** (Math.max(1, Math.min(3, Math.round(level))) - 1);
  return { w: row.w, d: row.d, h: Math.round(row.h[lookEra(era)] * grow * 10) / 10, round: !!row.round };
}
