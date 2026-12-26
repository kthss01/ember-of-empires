import * as THREE from 'three';
import type { Look } from '../heroBody';
import { BODY, dark, HELM, mantleBind, pt, radial, soft } from '../heroForm';
import { shaded, TORSO, type SkinKit } from '../rig';
import { ball, band, ease, lerp, TAU, type P3, type Surface } from '../sculpt';
import { FRET, fringe, plume, QUETZAL, QUILLS, RED, sym, tape, YELLOW } from './aztecKit';
import { SHOULDER, type LateStyle } from './lateGear';
import { brimHat, RUCK, softCap, type Cut } from './lateWear';
import { inlay, sheet, type At } from './romeKit';
import type { Tones } from './types';

// 아즈텍의 굴뚝과 번갯불 차림(l.late가 1, 2). 옷본은 lateWear.ts이고 여기서는 아즈텍의 꼴과 빛깔, 덧차림을 정한다.
// 굴뚝: 짙은 비취빛 긴 겉옷 위에 무늬를 짠 밝은 어깨 망토를 두르고, 챙 둘린 모자의 띠에 깃털을 꽂았다.
// 번갯불: 배에 무늬 띠를 짠 비취색 웃옷, 깃털 무늬를 짠 배낭, 무늬 띠를 두른 모자.
// 임금만 쓰던 청록 이마 장식과 신의 얼굴은 쓰지 않는다. 무늬는 큰길 차림의 계단 무늬(FRET)와 깃 무늬(QUILLS)를 이었다.

/** 굴뚝과 번갯불의 옷 색. aztec.ts의 tones 뒤에 붙는다. */
export const LATE_TONES: Tones[] = [
  { main: '#25a88c', accent: '#c23b34', accent2: '#e7dcc0', linen: '#e0d6ba', hide: '#74502f' },
  { main: '#25a88c', accent: '#c23b34', accent2: '#e7dcc0', linen: '#e0d6ba', hide: '#74502f' },
];

const TEAL = '#3a7f70', TEAL_DEEP = '#1f4a43', CREAM = '#e2d6b4', GOLD = '#e6b83f', MILD = '#b5423b';

/** 모자 띠의 왼쪽 옆에 꽂아 뒤로 눕힌 깃털들. lift는 모자 겉면까지의 띄움, tall은 깃털의 길이다. */
function feathers(k: SkinKit, n: number, lift: number, tall: number, tones: [string, string][], wide = 0.026): void {
  for (let i = 0; i < n; i++) {
    const a = 1.25 + i * 0.3, b = HELM(a, 1.795, lift), [root, tip] = tones[i % tones.length], h = tall * (1 - 0.12 * i);
    const path: P3[] = [pt(b), [b.x + 0.012, b.y + h * 0.5, b.z - 0.03 - 0.02 * i], [b.x + 0.016, b.y + h, b.z - 0.085 - 0.04 * i]];
    k.add(plume(path, wide, new THREE.Vector3(1, 0.25, 0.2 - 0.3 * i), root, tip, 4), null, 'head');
  }
}

/** 굴뚝: 긴 겉옷과 무늬를 짠 어깨 망토 */
export const CHIMNEY: Cut = {
  cloth: TEAL, deep: TEAL_DEEP, lining: '#9c3a33', trim: CREAM, legs: '#d3c5a0', belt: '#7a5231', stud: GOLD,
  front: 'single', collar: 'round', button: 'disk', sleeve: 'band', hem: 0.56,
  shoe: ['#74502f', 0.22],
  felt: '#3b302a',
  /** 챙 둘린 모자와 띠에 꽂은 깃털. 전사는 셋, 장인은 하나를 꽂는다. */
  cap(k, _l, p, felt, _tie, soldier) {
    brimHat(k, felt, soldier ? MILD : p.main, [0.064, 0.056], 0.004);
    feathers(k, soldier ? 3 : 1, 0.016, 0.21, [[QUETZAL, '#bfe8c4'], [RED, YELLOW], ['#e9e4d2', QUETZAL]], 0.034);
  },
  /** 무늬를 짠 어깨 망토. 몸 장비나 겉옷을 입으면 벗는다. */
  extra(k: SkinKit, l: Look, p) { if (!l.body && !l.cloak) mantle(k, p.main); },
};

/** 어깨 망토가 놓이는 자리: 팔 위에서는 넓은 어깨 면을, 가슴과 등 가운데에서는 몸을 따른다. 그래야 갓처럼 뜨지 않고 몸에 걸친다. */
const DRAPED: Surface = (a, y, lift = 0) => SHOULDER(a, y, lift).lerp(BODY(a, y, lift + 0.024), 0.78 * ease(Math.abs(Math.cos(a)), 0.35, 0.95));
/** 망토의 아래 끝: 목 앞의 매듭에서 갈라져 어깨와 위팔을 덮고 등 가운데가 가장 길다. 첫불의 가죽 덧깃과 같은 꼴이다. */
const LOW = sym([[0, 1.425], [0.4, 1.345], [0.85, 1.275], [Math.PI / 2, 1.255], [2.25, 1.2], [Math.PI, 1.14]]);

/**
 * 무늬를 짠 어깨 망토. 목 앞에서 매듭으로 묶어 앞이 세모로 트이고, 끝단을 따라 계단 무늬 띠와 붉은 줄 둘을 짜 넣고 짧은 술을 달았다.
 * 옛 어깨 천(틸마)을 짧게 줄여 긴 겉옷 위에 두른 것이다.
 */
function mantle(k: SkinKit, main: string): void {
  const COLS = 24, T = 0.012, col = (u: number) => lerp(0.07, TAU - 0.07, u);
  /** 무늬 띠의 높이. 목 앞으로 갈수록 망토가 짧아져 띠도 좁아진다 */
  const wide = (a: number) => Math.min(0.06, (1.47 - LOW(a)) * 0.62);
  const rows = (a: number) => { const low = LOW(a), b = low + 0.03 + wide(a); return [low, b, lerp(b, 1.492, 0.36), lerp(b, 1.492, 0.68), lerp(b, 1.492, 0.9), 1.492]; };
  const cloth = shaded(CREAM, (v, n) => ease(n.y, 0.3, -0.9) * 0.3 + ease(v.y, 1.44, 1.16) * 0.2 + 0.07 * (0.5 - 0.5 * Math.cos(Math.atan2(v.x, v.z) * 12)) * ease(v.y, 1.42, 1.25), dark(CREAM, 0.42));
  k.add(sheet(DRAPED, COLS, 5, (u, v) => { const a = col(u); return [a, rows(a)[Math.round(v * 5)], T]; }, false, true), cloth, mantleBind);
  // 끝단의 두께와 술
  k.add(sheet(DRAPED, COLS, 1, (u, v) => { const a = col(u); return [a, LOW(a), T - 0.016 + 0.016 * v]; }), dark(CREAM, 0.5), mantleBind);
  k.add(fringe(DRAPED, COLS * 2, u => { const a = col(u); return [a, LOW(a) + 0.003, T - 0.002]; }, 0.02), dark(CREAM, 0.2), mantleBind);
  // 계단 무늬 띠와 그 위아래의 붉은 줄
  const line = (from: number, to: number): At => (u, v) => { const a = col(u), w = wide(a); return [a, LOW(a) + lerp(from, to, v) * (0.03 + w) / 0.09, T + 0.003]; };
  k.add(inlay(DRAPED, COLS, (u, v) => { const a = col(u); return [a, LOW(a) + 0.017 + wide(a) * v, T]; }, FRET, ['#000000', main], 1, 0.0035), null, mantleBind);
  k.add(sheet(DRAPED, COLS, 1, line(0.004, 0.012)), soft(MILD, 0.3), mantleBind).add(sheet(DRAPED, COLS, 1, line(0.081, 0.089)), soft(MILD, 0.3), mantleBind);
  // 목 앞의 매듭과 늘어진 두 끝
  const knot = DRAPED(0, 1.45, T + 0.008);
  k.add(ball(0.021, knot.x, knot.y, knot.z, 1.1, 0.95, 0.8, 6), CREAM, 'chest');
  for (const q of [-1, 1]) k.add(tape([pt(knot), pt(BODY(q * 0.1, 1.39, 0.03)), pt(BODY(q * 0.17, 1.335, 0.026))], t => 0.012 + 0.006 * t, radial, 4), dark(CREAM, 0.1), 'chest');
}

/** 번갯불: 무늬 띠를 짠 비취색 웃옷 */
export const LIGHTNING: Cut = {
  cloth: '#3a9a84', deep: '#1f5a4e', lining: '#1f5a4e', trim: CREAM, legs: '#b5a47c', belt: '#74502f', stud: GOLD,
  front: 'zip', collar: 'round', button: 'none', sleeve: 'band', square: true, cargo: true,
  shoe: ['#6b4a2f', 0.25], pack: '#cbb98c',
  felt: '#2f6f62',
  /** 무늬 띠를 두른 낮은 모자. 전사는 띠 옆에 짧은 깃털 둘을 꽂는다. */
  cap(k, _l, _p, felt, _tie, soldier) {
    softCap(k, felt, CREAM, dark(felt, 0.35));
    k.add(band(HELM, 1.778, 1.802, 14, FRET, ['#000000', MILD], 0.0135), null, 'head');
    if (soldier) feathers(k, 2, 0.014, 0.13, [[QUETZAL, '#bfe8c4'], [RED, YELLOW]], 0.03);
  },
  extra(k: SkinKit, l: Look, p) {
    // 배를 두른 무늬 띠: 밝은 바탕에 붉은 계단 무늬
    if (!l.body) {
      k.add(sheet(BODY, 24, 1, (u, v) => [u * TAU, 1.092 + 0.07 * v, 0.0265], true), soft(CREAM, 0.3), TORSO);
      k.add(band(BODY, 1.098, 1.156, 20, FRET, ['#000000', MILD], 0.0285), null, TORSO);
    }
    // 배낭 덮개에 짠 깃털 무늬
    if (!l.cloak && l.job !== 'gatherer') k.add(band(RUCK, 1.225, 1.3, 5, QUILLS, ['#000000', p.main], 0.0085, Math.PI - 1.05, Math.PI + 1.05), null, 'back');
  },
};

/** 굴뚝과 번갯불의 장비(4, 5등급)에 입히는 아즈텍의 빛깔과 장식. 옷본은 lateGear.ts */
export const STYLE: LateStyle = {
  helm: '#3f5d56', hide: '#74502f', canvas: '#6a9080', wool: '#2f5f56', oil: '#3f6a5c', trim: '#c23b34', brass: GOLD, brim: [0.045, 0.045, 0.012],
  deco: {
    // 철모와 헬멧의 띠 위에 짠 계단 무늬, 띠 옆에 꽂은 짧은 깃털 둘
    head: (k, l) => {
      const five = l.head > 4, y = five ? 1.792 : 1.755, lift = five ? 0.0225 : 0.0185;
      k.add(band(HELM, y, y + 0.024, 14, FRET, ['#000000', YELLOW], lift), null, 'head');
      feathers(k, 2, lift, 0.085, [[QUETZAL, '#bfe8c4'], [RED, YELLOW]]);
    },
  },
};
