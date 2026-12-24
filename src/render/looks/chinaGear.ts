import * as THREE from 'three';
import { emblem } from '../emblem';
import { ARM, BODY, CLOAK, dark, HELM, MANTLE, mantleBind, PLATE, pt, REED, SB, sideOf, soft, STRAW } from '../heroForm';
import { armBind, blend, CAPE, METAL, shaded, SOFT, TORSO, type Bind, type SkinKit } from '../rig';
import { ball, band, CELLS, ease, lid, shell, sweep, TAU, type Surface } from '../sculpt';
import { CLOUD, COAT, IRON, LACE, LACQUER, ribbon, ring, ROBE, STITCH } from './chinaKit';
import type { Part } from './types';

// 중국의 장비: 삿갓과 조각 투구, 조각을 끈으로 엮은 갑옷, 겉옷.
// 조각 갑옷은 붉은 끈 바탕 위에 네모난 조각을 줄마다 엇갈려 놓아, 조각 사이로 끈이 비친다.

const LACQUERS: [string, string] = [LACQUER, '#5c2620'], IRONS: [string, string] = [IRON, '#5b6169'];
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** 조각을 엮은 줄들. 한 바퀴를 다 돌면 줄마다 반 칸씩 엇갈리고, 일부만 덮으면 줄마다 조각 수를 하나씩 달리한다. */
function rows(k: SkinKit, s: Surface, y0: number, y1: number, n: number, per: number | number[], tones: [string, string], lift: number, bind: Bind, a0 = 0, a1 = TAU): void {
  const h = (y1 - y0) / n, full = Math.abs(a1 - a0 - TAU) < 1e-6;
  for (let i = 0; i < n; i++) {
    const m = (typeof per === 'number' ? per : per[i]) + (full ? 0 : i % 2), off = full ? (i % 2) * (TAU / m / 2) : 0;
    k.add(band(s, y0 + i * h, y0 + (i + 1) * h, m, PLATE, ['#000000', tones[i % 2]], lift, a0 + off, a1 + off), null, bind, METAL);
  }
}

/** 머리 장비: 풀로 엮은 납작한 삿갓, 옻칠한 가죽 조각 투구, 쇠 조각 투구 */
export const hat: Part = (k, l, p) => {
  if (l.head === 1) {
    const g = new THREE.LatheGeometry([[0.29, 1.812], [0.21, 1.85], [0.13, 1.884], [0.06, 1.914], [0.002, 1.928]].map(([r, y]) => new THREE.Vector2(r, y)), 20).translate(0, 0, -0.0145);
    k.add(g, shaded(STRAW, v => Math.round(Math.hypot(v.x, v.z + 0.0145) / 0.075) % 2, REED), 'head');
    k.add(new THREE.TorusGeometry(0.29, 0.006, 4, 20).rotateX(Math.PI / 2).translate(0, 1.812, -0.0145), REED, 'head').add(new THREE.TorusGeometry(0.06, 0.007, 4, 12).rotateX(Math.PI / 2).translate(0, 1.916, -0.0145), p.accent, 'head');
    k.add(sweep([[0.175, 1.83, 0.02], [0.152, 1.66, 0.062], [0, 1.555, 0.1], [-0.152, 1.66, 0.062], [-0.175, 1.83, 0.02]], () => 0.004, 4, 14), p.strap, 'head');
    return;
  }
  const iron = l.head === 3, tones = iron ? IRONS : LACQUERS, base = soft(LACE, 0.5);
  const dip = (a: number) => (iron ? 0.042 * Math.max(0, 1 - Math.abs(wrap(a)) / 0.5) : 0); // 쇠 투구는 이마가 V자로 파였다
  const dome: Surface = (a, y, lift = 0) => HELM(a, y + ((1.915 - y) / 0.19) * dip(a), lift);
  k.add(shell(dome, 1.725, 1.915, 22, 5), base, 'head').add(lid(HELM, 1.915, 22, true, 0.012), tones[0], 'head', METAL);
  rows(k, dome, 1.728, 1.912, iron ? 5 : 4, iron ? [22, 20, 17, 13, 9] : [14, 13, 11, 8], tones, 0.006, 'head');
  k.add(ribbon(HELM, ring(-Math.PI, Math.PI, a => 1.733 + dip(a), 22), 0.011, 0.0095, 1), iron ? '#8d979e' : '#2a1513', 'head', iron ? METAL : SOFT);
  for (const q of [-1, 1]) { // 볼 가리개
    const a0 = q > 0 ? 0.95 : TAU - 1.75, a1 = q > 0 ? 1.75 : TAU - 0.95;
    k.add(shell(HELM, 1.61, 1.725, 4, 2, { a0, a1 }), base, 'head');
    rows(k, HELM, 1.613, 1.722, 2, 3, tones, 0.006, 'head', a0, a1);
  }
  const n0 = 1.75, n1 = TAU - 1.75;
  if (iron) { // 뒷목에 드리운 세 줄. 아래로 갈수록 바깥으로 벌어진다.
    const nape: Surface = (a, y, lift = 0) => HELM(a, y, lift + (1.725 - y) * 0.14);
    k.add(shell(nape, 1.6, 1.725, 12, 3, { a0: n0, a1: n1 }), base, 'head');
    rows(k, nape, 1.602, 1.722, 3, 11, tones, 0.006, 'head', n0, n1);
    k.add(ball(0.02, 0, 1.932, -0.0145, 1, 1, 1, 6), '#8d979e', 'head', METAL); // 붉은 술
    k.add(sweep([[0, 1.94, -0.0145], [0, 2.0, -0.03], [0, 1.995, -0.085], [0, 1.94, -0.135]], t => 0.005 + 0.02 * Math.sin(Math.min(1, t * 0.9 + 0.1) * Math.PI) ** 0.7, 6, 8), soft(p.accent, 0.4), v => { const w = ease(v.z, -0.05, -0.15) * 0.6; return [['head', 1 - w], ['tail0', w]]; });
  } else { // 꼭대기가 상투처럼 솟았다
    k.add(shell(HELM, 1.645, 1.725, 12, 2, { a0: n0, a1: n1 }), base, 'head');
    rows(k, HELM, 1.648, 1.722, 2, 8, tones, 0.006, 'head', n0, n1);
    k.add(ball(0.042, 0, 1.94, -0.0145, 1, 0.85, 1, 8), tones[0], 'head', METAL).add(new THREE.TorusGeometry(0.036, 0.007, 4, 10).rotateX(Math.PI / 2).translate(0, 1.918, -0.0145), p.accent, 'head');
  }
  k.add(sweep([[0.162, 1.625, 0.072], [0.138, 1.59, 0.088], [0, 1.552, 0.104], [-0.138, 1.59, 0.088], [-0.162, 1.625, 0.072]], () => 0.004, 4, 10), iron ? p.accent : p.linen, 'head'); // 턱끈
};

/** 몸 장비: 삼끈을 엮은 조끼, 옻칠한 가죽 조각 갑옷, 작은 쇠 조각 갑옷 */
export const armor: Part = (k, l, p) => {
  if (l.body === 1) { // 앞을 끈으로 여민 조끼
    const gap = 0.13, low = 1.04, top = 1.424;
    k.add(shell(BODY, low, top, 22, 6, { a0: gap, a1: TAU - gap, lift: 0.0245 }), shaded(STRAW, v => Math.round((v.y - low) / 0.064) % 2, REED), TORSO);
    for (const y of [low, top]) k.add(ribbon(BODY, ring(gap, TAU - gap, y, 20), 0.011, 0.0285, 1), REED, TORSO);
    for (const a of [gap, TAU - gap]) k.add(ribbon(BODY, [[a, low], [a, top]], 0.011, 0.0285, 5), REED, TORSO);
    for (const a of [0.78, TAU - 0.78, Math.PI - 0.6, Math.PI + 0.6]) k.add(ribbon(BODY, [[a, low], [a, top]], 0.009, 0.029, 5, 0.004), '#8a7340', TORSO);
    for (const y of [1.13, 1.25, 1.37]) k.add(sweep([pt(BODY(-gap - 0.06, y, 0.031)), pt(BODY(0, y - 0.004, 0.028)), pt(BODY(gap + 0.06, y, 0.031))], () => 0.005, 4, 4), p.strap, TORSO);
    return;
  }
  const iron = l.body === 3, tones = iron ? IRONS : LACQUERS, base = soft(LACE, 0.45);
  k.add(shell(BODY, 1.05, 1.447, 24, 8, { lift: 0.0225 }), base, TORSO);
  rows(k, BODY, 1.06, iron ? 1.438 : 1.412, iron ? 9 : 6, iron ? 28 : 18, tones, 0.026, TORSO);
  for (const q of [-1, 1]) { // 팔에 묶은 어깨 가리개
    const arm = ARM(q), ab = armBind(sideOf(q)), mid = (q * Math.PI) / 2, a0 = mid - 1.7, a1 = mid + 1.7;
    k.add(shell(arm, 1.25, 1.44, 8, 3, { a0, a1, lift: 0.032 }), base, ab);
    rows(k, arm, 1.253, 1.437, iron ? 5 : 4, iron ? 7 : 5, tones, 0.036, ab, a0, a1);
  }
  if (iron) { // 허리 아래로 드리운 치마
    k.add(shell(ROBE, 0.83, 0.985, 24, 2, { lift: 0.008 }), base, SB);
    rows(k, ROBE, 0.833, 0.982, 3, 26, tones, 0.012, SB);
  }
};

/** 겉옷: 흰 점이 박힌 사슴 가죽, 누빈 솜옷, 구름무늬 테두리의 긴 겉옷. 바구니를 진 채집가는 어깨와 앞쪽만 걸친다. */
export const cloak: Part = (k, l, p) => {
  if (l.cloak === 1) {
    const hide = '#a9794a', spots = shaded(hide, v => (Math.sin(v.x * 61 + v.y * 37) * Math.sin(v.z * 53 - v.y * 29) > 0.45 ? 1 : 0), '#ead9b6');
    k.add(shell(MANTLE, 1.2, 1.49, 24, 5, { lift: 0.048 }), spots, mantleBind).add(band(MANTLE, 1.13, 1.2, 12, CELLS.teeth, [dark(hide, 0.2)], 0.048), null, mantleBind);
    const tie = BODY(0, 1.37, 0.06);
    k.add(sweep([pt(MANTLE(0.5, 1.4, 0.052)), pt(tie), pt(MANTLE(-0.5, 1.4, 0.052))], () => 0.006, 4, 6), p.strap, 'chest').add(ball(0.013, tie.x, tie.y, tie.z, 1.2, 1, 0.8, 6), p.strap, 'chest');
    return;
  }
  const long = l.cloak === 3, low = long ? 0.4 : 0.8, a0 = Math.PI / 2 + 0.3, a1 = Math.PI * 1.5 - 0.3;
  const outer = long ? COAT : blend(p.main, '#23222b', 0.4), trim = long ? p.gold : p.linen, edge = long ? p.accent : dark(outer, 0.35), seam = blend(outer, p.linen, 0.3);
  if (l.job !== 'gatherer') {
    const folds = shaded(outer, v => (0.5 - 0.5 * Math.sin(Math.atan2(v.x, v.z) * 11)) * ease(v.y, 1.36, 0.9) * 0.5, dark(outer, 0.5));
    k.add(shell(CLOAK, low, 1.46, 18, 12, { a0, a1 }), folds, CAPE).add(shell(CLOAK, low, 1.46, 18, 6, { a0, a1, lift: -0.008, flip: true }), long ? p.accent : p.linen, CAPE);
    for (const a of [a0 + 0.05, a1 - 0.05]) k.add(ribbon(CLOAK, [[a, low + 0.01], [a, 1.4]], 0.02, 0.005, 8), edge, CAPE); // 두 옆 가장자리의 선
    if (long) {
      k.add(band(CLOAK, low + 0.012, low + 0.1, 7, CLOUD, ['#000000', trim], 0.004, a0 + 0.12, a1 - 0.12), null, CAPE);
      k.add(ribbon(CLOAK, ring(a0 + 0.08, a1 - 0.08, low + 0.118, 10), 0.005, 0.004, 1, 0.002), trim, CAPE);
      k.add(emblem(l.faction, (x, y) => CLOAK(Math.PI + x * 0.33, 1.02 + y * 0.135, 0.005)), trim, CAPE);
    } else {
      for (let i = 0; i < 4; i++) k.add(band(CLOAK, low + 0.03 + i * 0.15, low + 0.18 + i * 0.15, 8, STITCH, ['#000000', seam], 0.003, a0 + 0.1, a1 - 0.1), null, CAPE); // 누빈 바느질 줄
      k.add(ribbon(CLOAK, ring(a0, a1, low + 0.015, 9), 0.014, 0.005, 1), edge, CAPE);
    }
  }
  // 앞으로 넘어온 두 자락과 엇갈린 깃. 가운데는 열려 있어 안에 입은 것이 보인다.
  const lift = 0.037, foot = long ? 1.0 : 1.02;
  for (const q of [-1, 1]) {
    const b0 = q > 0 ? 0.42 : -1.45, b1 = q > 0 ? 1.45 : -0.42;
    k.add(shell(BODY, foot, 1.4, 5, 5, { a0: b0, a1: b1, lift }), soft(outer, 0.45), TORSO);
    k.add(ribbon(BODY, [[q * 0.42, foot], [q * 0.42, 1.38]], 0.016, lift + 0.004, 5), edge, TORSO);
    if (!long) for (let i = 0; i < 3; i++) k.add(band(BODY, 1.04 + i * 0.113, 1.153 + i * 0.113, 3, STITCH, ['#000000', seam], lift + 0.003, q > 0 ? 0.58 : -1.4, q > 0 ? 1.4 : -0.58), null, TORSO);
  }
  const over: [number, number][] = [[2.3, 1.475], [1.45, 1.47], [0.9, 1.455], [0.45, 1.41], [0.1, 1.33], [-0.3, 1.24]];
  const under: [number, number][] = [[-2.3, 1.475], [-1.45, 1.47], [-0.9, 1.455], [-0.45, 1.41], [-0.12, 1.335]];
  const collar = long ? p.accent : p.linen, end = BODY(-0.3, 1.24, lift + 0.016);
  k.add(ribbon(BODY, ring(2.3, TAU - 2.3, 1.475, 5), 0.034, lift + 0.004, 1), collar, TORSO).add(ribbon(BODY, under, 0.034, lift + 0.004), collar, TORSO).add(ribbon(BODY, over, 0.034, lift + 0.008), collar, TORSO);
  k.add(ball(0.014, end.x, end.y, end.z, 1.2, 1, 0.8, 6), trim, 'chest');
};
