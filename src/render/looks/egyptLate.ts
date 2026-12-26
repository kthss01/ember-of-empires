import { dark, HELM } from '../heroForm';
import { CARNELIAN, collar, GOLD, LAPIS, TURQUOISE } from './egyptKit';
import { bareShoulders, type LateStyle } from './lateGear';
import { badge, brimHat, CROWNED, goggles, softCap, type Cut } from './lateWear';
import type { Tones } from './types';

// 이집트의 굴뚝과 번갯불 차림(l.late가 1, 2). 옷본은 lateWear.ts이고 여기서는 이집트의 꼴과 빛깔, 덧차림을 정한다.
// 굴뚝: 흰 아마 긴 양복에 금 단추 한 줄, 어깨에 두른 넓은 구슬 깃, 위가 평평하고 챙이 넓은 모자.
// 번갯불: 소매를 걷어 올린 모래빛 짧은 옷과 푸른 띠 깃, 모자에 얹은 금테 보안경.
// 임금만 쓰던 것(줄무늬 머릿수건, 이마의 뱀)은 쓰지 않는다. 구슬 깃은 큰길 차림의 것을 그대로 이었다.

/** 굴뚝과 번갯불의 옷 색. egypt.ts의 tones 뒤에 붙는다. */
export const LATE_TONES: Tones[] = [
  { main: '#e2b23c', accent: '#27508c', accent2: '#d8d0b6', linen: '#d8d0b6', hide: '#7a5233' },
  { main: '#e2b23c', accent: '#27508c', accent2: '#d6c9a6', linen: '#d2c6a4', hide: '#6b4a30' },
];

const LINEN = '#d8d0b6', LINEN_DEEP = '#8e866d', SAND = '#c4ab7c', SAND_DEEP = '#7f6a47';

/** 굴뚝: 흰 아마 긴 양복 */
export const CHIMNEY: Cut = {
  cloth: LINEN, deep: LINEN_DEEP, lining: '#b59a5c', trim: LAPIS, legs: '#d2c9ae', belt: '#7a5233', stud: GOLD,
  front: 'single', collar: 'round', button: 'disk', sleeve: 'band', hem: 0.6,
  shoe: ['#9a7650', 0.21],
  felt: '#d9cfae',
  /** 위가 평평하고 챙이 넓은 모자. 전사는 푸른 띠에 금빛 문양을 단다. */
  cap(k, l, _p, felt, tie, soldier) {
    brimHat(k, felt, soldier ? LAPIS : tie, [0.086, 0.076], 0.006, true);
    if (soldier) badge(k, l, CROWNED, 1.852, 0.0145, GOLD, 0.8);
  },
  /** 어깨에 두른 넓은 구슬 깃. 몸 장비나 겉옷을 입으면 그 밑에 든다. */
  extra(k, l) { if (!l.body && !l.cloak) collar(k, [TURQUOISE, CARNELIAN, GOLD, LAPIS], 1.385, 1.43, 0.026, GOLD); },
};

/** 번갯불: 모래빛 짧은 옷 */
export const LIGHTNING: Cut = {
  cloth: SAND, deep: SAND_DEEP, lining: '#3f629a', trim: LAPIS, legs: '#927c57', belt: '#6b4a30', stud: GOLD,
  front: 'single', collar: 'band', button: 'disk', sleeve: 'roll', square: true, cargo: true,
  shoe: ['#8a6a48', 0.25], pack: '#b39d70',
  felt: '#bfa878',
  /** 차양이 달린 낮은 모자와 그 위에 얹은 금테 보안경. 전사는 푸른 띠에 금빛 문양을 단다. */
  cap(k, l, _p, felt, _tie, soldier) {
    softCap(k, felt, soldier ? LAPIS : dark(felt, 0.25), dark(felt, 0.35));
    goggles(k, HELM, 1.846, 0.0215, '#5a4632', GOLD, '#3d5560');
    if (soldier) badge(k, l, HELM, 1.79, 0.0135, GOLD, 0.55);
  },
  /** 어깨에 두른 푸른 깃 띠. 굴뚝의 구슬 깃을 좁혀 이었다. 몸 장비나 겉옷을 입으면 그 밑에 든다. */
  extra(k, l) { if (!l.body && bareShoulders(l)) collar(k, [LAPIS, TURQUOISE, LAPIS], 1.405, 1.45, 0.024, GOLD); },
};

/** 굴뚝과 번갯불의 장비(4, 5등급)에 입히는 이집트의 빛깔과 장식. 옷본은 lateGear.ts */
export const STYLE: LateStyle = {
  helm: '#8a7c5c', hide: '#8a6a48', canvas: '#b5a074', wool: '#8a7452', oil: '#7d6c4a', trim: LAPIS, brass: GOLD, brim: [0.055, 0.07, 0.01],
  deco: {
    // 헬멧에 얹은 금테 보안경
    head: (k, l) => { if (l.head > 4) goggles(k, HELM, 1.846, 0.0225, '#4d3b2b', GOLD, '#3d5560'); },
  },
};
