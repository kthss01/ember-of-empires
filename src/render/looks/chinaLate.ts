import { dark, HELM } from '../heroForm';
import { METAL } from '../rig';
import { ball } from '../sculpt';
import type { LateStyle } from './lateGear';
import { badge, roundCap, softCap, type Cut } from './lateWear';
import type { Tones } from './types';

// 중국의 굴뚝과 번갯불 차림(l.late가 1, 2). 옷본은 lateWear.ts이고 여기서는 중국의 꼴과 빛깔을 정한다.
// 굴뚝: 왼자락을 오른 옆구리로 엇갈려 여민 쪽빛 긴 겉옷과 밝은 깃 단, 매듭 단추, 넓은 소매를 손목에서 붉은 끈으로 묶고 가죽띠를 맸다. 둘레를 접어 올린 둥근 모자.
// 번갯불: 엇갈려 여민 쪽빛 짧은 옷과 천 띠, 매듭 단추, 둥근 어깨, 정강이를 감은 바지, 차양 없는 둥근 모자.
// 깃을 세운 네 주머니 제복으로 그리지 않는다. 실제 군대의 표식(별 등)은 쓰지 않고 문명 문양만 단다.

/** 굴뚝과 번갯불의 옷 색. china.ts의 tones 뒤에 붙는다. */
export const LATE_TONES: Tones[] = [
  { main: '#3a55b4', accent: '#b23a2e', accent2: '#d8cfb8', linen: '#ece4d2', hide: '#2f2523' },
  { main: '#3a55b4', accent: '#b23a2e', accent2: '#d8cfb8', linen: '#e6dfcd', hide: '#2f2523' },
];

const INDIGO = '#40508c', INDIGO_DEEP = '#232b52', PALE = '#e0d7c2', CORD = '#a8322a', BRASS = '#d9b24c';

/** 굴뚝: 엇갈려 여민 긴 겉옷 */
export const CHIMNEY: Cut = {
  cloth: INDIGO, deep: INDIGO_DEEP, lining: '#7a2f2a', trim: PALE, knot: CORD, legs: '#5c5648', belt: '#3d2b22', stud: BRASS,
  front: 'cross', collar: 'cross', button: 'knot', sleeve: 'tie', hem: 0.52, wraps: '#d6cdb8',
  shoe: ['#2b2624', 0.17],
  felt: '#2c2b36',
  /** 둘레를 접어 올린 둥근 모자와 붉은 매듭. 전사는 접은 둘레 앞에 놋쇠 문양을 단다. */
  cap(k, l, _p, felt, _tie, soldier) {
    roundCap(k, felt, soldier ? '#3a2326' : '#23222b', CORD);
    if (soldier) badge(k, l, HELM, 1.8, 0.047, BRASS, 0.6);
  },
};

/** 번갯불: 엇갈려 여민 짧은 옷 */
export const LIGHTNING: Cut = {
  cloth: '#4a62a4', deep: '#283660', lining: '#283660', trim: PALE, knot: CORD, legs: '#434a61', belt: '#2a3157', stud: BRASS,
  front: 'cross', collar: 'cross', button: 'knot', sleeve: 'band', wraps: '#cfc7b3',
  shoe: ['#2b2624', 0.17], pack: '#59607a',
  felt: '#3b4568',
  /** 차양 없는 둥근 모자와 꼭대기의 붉은 꼭지. 전사는 붉은 띠에 놋쇠 문양을 단다. */
  cap(k, l, _p, felt, _tie, soldier) {
    softCap(k, felt, soldier ? CORD : dark(felt, 0.28), null, 0.017);
    k.add(ball(0.012, 0, 1.936, -0.0145, 1, 0.7, 1, 5), CORD, 'head');
    if (soldier) badge(k, l, HELM, 1.846, 0.026, BRASS, 0.7);
  },
};

/** 굴뚝과 번갯불의 장비(4, 5등급)에 입히는 중국의 빛깔과 장식. 철모는 챙이 넓고 깊이 처진 쇠 삿갓 꼴이다. 옷본은 lateGear.ts */
export const STYLE: LateStyle = {
  helm: '#434a58', hide: '#4a3528', canvas: '#5a6488', wool: '#343f6c', oil: '#3c4460', trim: '#b23a2e', brass: BRASS, brim: [0.072, 0.072, 0.032],
  deco: {
    // 꼭대기의 놋쇠 꼭지
    head: k => { k.add(ball(0.015, 0, 1.944, -0.0145, 1, 0.8, 1, 6), BRASS, 'head', METAL); },
  },
};
