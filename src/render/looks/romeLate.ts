import * as THREE from 'three';
import { BODY, dark, HELM, mantleBind, soft } from '../heroForm';
import { METAL, shaded, TORSO } from '../rig';
import { ease, facet, lerp, TAU } from '../sculpt';
import { bareShoulders, comb, NECK, spaulder, STEEL, STEEL_DEEP, type LateStyle } from './lateGear';
import { badge, softCap, stack, STACK, type Cut } from './lateWear';
import { pin, shawl, shawlBind, SHAWL, SHORT, turn } from './romeGear';
import { grid, MADDER, sheet } from './romeKit';
import type { Tones } from './types';

// 로마의 굴뚝과 번갯불 차림(l.late가 1, 2). 옷본은 lateWear.ts이고 여기서는 로마의 꼴과 빛깔, 덧차림을 정한다.
// 로마가 끊기지 않고 이어졌다면 입었을 옷을 새로 그렸다. 실제 군대의 제복과 표식은 쓰지 않는다.
// 굴뚝: 겹쳐 여민 긴 모직 겉옷에 놋쇠 단추 두 줄, 오른어깨에서 여민 짧은 붉은 망토, 차양이 달린 높은 모자, 좁은 바지와 긴 장화.
// 번갯불: 돌빛 짧은 작업복과 붉은 목수건, 어깨에 겹친 판, 옆 주머니 달린 바지와 배낭.

/** 굴뚝과 번갯불의 옷 색. rome.ts의 tones 뒤에 붙는다(넷째 칸이 굴뚝, 다섯째 칸이 번갯불). */
export const LATE_TONES: Tones[] = [
  { main: '#a8282c', accent: '#d9ab4a', accent2: '#d8ceb5', linen: '#cfc5ad', hide: '#4f3324', scarf: '#7d1f22' },
  { main: '#a8282c', accent: '#d9ab4a', accent2: '#d8ceb5', linen: '#cfc5ad', hide: '#4f3324', scarf: '#7d1f22' },
];

// 넓은 면은 채도 0.15~0.55, 밝기 0.40~0.85 안에 둔다(모델 모습 기준 4장). 붉은 망토와 놋쇠 단추가 돋보이게 겉옷은 어두운 흙빛 모직이다.
const WOOL = '#6f6157', WOOL_DEEP = '#3f363a', FELT = '#564a43', LINING = '#6e3432', BRASS = '#d9ab4a', STONE = '#8f8875', STONE_DEEP = '#57524a';
/** 두꺼운 겉옷 위로 망토를 더 띄우는 값 */
const THICK = 0.006;
const red = (deep = 0.4) => shaded(MADDER, (v, n) => ease(n.y, 0.2, -0.9) * deep + ease(v.y, 1.42, 1.1) * 0.2, dark(MADDER, 0.5));

/** 굴뚝: 겹쳐 여민 긴 모직 겉옷 */
export const CHIMNEY: Cut = {
  cloth: WOOL, deep: WOOL_DEEP, lining: LINING, trim: MADDER, legs: '#cfc5ad', belt: '#583829', stud: BRASS,
  front: 'double', collar: 'stand', button: 'disk', sleeve: 'turn', hem: 0.55,
  shoe: ['#4d3229', 0.425, '#866143'],
  under: { plated: 3, tuck: 2, caped: true },
  felt: FELT,
  /** 차양이 달린 높은 모자. 전사는 띠가 놋쇠이고 앞뒤로 붉은 볏을 세우고 이마에 놋쇠 문양을 단다. */
  cap(k, l, p, felt, tie, soldier) {
    stack(k, p, felt, tie, soldier);
    if (!soldier) return;
    const crest = Array.from({ length: 9 }, (_, i) => {
      const s = i / 8, z = lerp(0.14, -0.17, s), h = 0.058 * Math.sin(s * Math.PI) ** 0.4;
      return [[-0.014, 0], [-0.025, h], [0.025, h], [0.014, 0]].map(([x, up]) => new THREE.Vector3(x, 1.984 + up, z));
    });
    k.add(grid(crest), shaded(p.main, v => ease(v.y, 2.03, 1.985) * 0.55, '#4d1416'), 'head');
    badge(k, l, STACK, 1.898, 0.006, BRASS);
  },
  /** 오른어깨에서 여민 짧은 붉은 망토. 몸 장비나 겉옷을 입으면 벗는다. 바구니를 진 채집가는 등 자락을 바구니 위로 걷는다. */
  extra(k, l, p) {
    if (l.body || l.cloak) return;
    const low = l.job === 'gatherer' ? (a: number) => lerp(SHORT(a), Math.max(SHORT(a), 1.4), ease(turn(a), 1.9, 2.4)) : SHORT;
    shawl(k, l, SHAWL, 24, red(), low, soft(p.gold, 0.35), -2, 16, THICK);
    // 금빛 가장자리 위에 짜 넣은 어두운 줄 하나. 넓은 붉은 면을 나눈다
    k.add(sheet(SHAWL, 18, 1, (u, v) => { const a = (u * 18 - 2) * (TAU / 24), y = low(a); return [a, y + Math.min(0.05 + 0.012 * v, (1.452 - y) * (0.62 + 0.12 * v)), 0.0195 + THICK]; }, false, true), dark(MADDER, 0.42), shawlBind);
    pin(k, l, SHAWL, () => k.add(facet(new THREE.CylinderGeometry(0.025, 0.029, 0.01, 8).rotateX(Math.PI / 2)), BRASS, 'chest', METAL), THICK);
  },
};

/** 번갯불: 돌빛 짧은 작업복. 낮은 깃이 곧 목에 두른 붉은 수건이다. */
export const LIGHTNING: Cut = {
  cloth: STONE, deep: STONE_DEEP, lining: STONE_DEEP, trim: MADDER, legs: '#665e50', belt: '#583829', stud: '#b79a5a',
  front: 'zip', collar: 'band', button: 'none', sleeve: 'band', square: true, cargo: true,
  shoe: ['#3d322c', 0.27], pack: '#827b66',
  under: { plated: 3 },
  felt: '#756e5e',
  /** 차양이 달린 낮은 모자. 전사는 꼭대기에 낮은 붉은 볏을 세우고 이마에 놋쇠 문양을 단다. */
  cap(k, l, p, felt, tie, soldier) {
    softCap(k, felt, soldier ? p.main : dark(felt, 0.3), dark(p.leather, 0.35));
    if (!soldier) return;
    comb(k, 0.019, 1.83, 1.8, 0.02, 0.012, shaded(MADDER, v => ease(v.y, 1.96, 1.9) * 0.5, '#4d1416'));
    badge(k, l, HELM, 1.842, 0.0215, tie, 0.7);
  },
  extra(k, l) {
    // 붉은 목수건: 목에 도톰하게 감고 끝을 앞섶 안으로 찔러 넣었다. 옛 군단병이 갑옷 밑에 두르던 목수건을 이었다
    k.add(sheet(NECK, 14, 2, (u, v) => [u * TAU, 1.442 + 0.052 * v, 0.008 + 0.013 * Math.sin(v * Math.PI)], true), red(0.3), TORSO);
    k.add(sheet(NECK, 14, 1, (u, v) => [u * TAU, 1.494, 0.008 - 0.012 * v], true), dark(MADDER, 0.4), TORSO);
    if (!l.body) k.add(sheet(BODY, 4, 3, (u, v) => { const y = lerp(1.33, 1.456, v); return [(u * 2 - 1) * 0.36 * ((y - 1.33) / 0.126) ** 0.75, y, 0.0225]; }), red(0.3), TORSO);
    // 어깨에 겹친 판: 각진 덧판 밑으로 한 장이 더 내려온다. 옛 판갑옷의 어깨를 이었다
    if (!l.body && bareShoulders(l)) for (const q of [-1, 1]) k.add(spaulder(q, 0.002, 0.64, 1.352), soft(dark(STONE, 0.32), 0.4), mantleBind);
  },
};

/** 굴뚝과 번갯불의 장비(4, 5등급)에 입히는 로마의 빛깔과 장식. 옷본은 lateGear.ts */
export const STYLE: LateStyle = {
  helm: '#4f565c', hide: '#6e4a33', canvas: '#8d8674', wool: '#544a4c', oil: '#6c4a40', trim: '#a8282c', brass: BRASS, brim: [0.05, 0.04, 0.014],
  deco: {
    // 철모와 헬멧 꼭대기에 앞뒤로 선 붉은 볏. 옛 투구의 술을 낮게 접어 올린 것이다
    head: (k, l) => comb(k, l.head > 4 ? 0.016 : 0.013, 1.8, 1.79, l.head > 4 ? 0.024 : 0.038, 0.013, shaded(MADDER, v => ease(v.y, 1.97, 1.9) * 0.5, '#4d1416')),
    body: (k, l) => {
      const steel = shaded(STEEL, (_v, n) => ease(n.y, 0.35, -0.7) * 0.45, STEEL_DEEP);
      // 가죽옷: 가슴판 밑으로 겹쳐 내린 배의 쇠띠 둘. 옛 판갑옷의 겹친 판을 이었다
      if (l.body === 4) for (let i = 0; i < 2; i++) k.add(sheet(BODY, 8, 1, (u, v) => [lerp(-0.82, 0.82, u), 1.038 + i * 0.031 + 0.036 * v, 0.0355 - i * 0.002], false, true), steel, TORSO, METAL);
      // 방탄 조끼: 어깨에 겹친 판 셋
      else if (bareShoulders(l)) for (const q of [-1, 1]) for (let i = 0; i < 3; i++) k.add(spaulder(q, 0.03 - i * 0.007, 0.6 + i * 0.13, 1.4 - i * 0.04), shaded('#5b6268', (_v, n) => ease(n.y, 0.4, -0.6) * 0.5, '#2f353b'), mantleBind);
    },
  },
};
