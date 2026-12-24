import * as THREE from 'three';
import { emblem } from '../emblem';
import { hairPaint, type Look, type Pal } from '../heroBody';
import { ARM, BODY, BONE, dark, fur, loop, mantleBind, pt, radial, SB, sideOf, soft } from '../heroForm';
import { armBind, blend, METAL, TORSO, type Bind, type Paint, type SkinKit } from '../rig';
import { band, ease, lerp, lid, shell, sweep, TAU, type Surface } from '../sculpt';
import { around, bare, CAPELET, cellOf, coarse, DOWN, draped, DROP, FRET, fringe, grid, HEMS, HIP, LOCKS, NICK, nub, plume, QUETZAL, RED, ribbon, ring, sym, tape, tiles, TILMA, TURQUOISE, twisted, weigh, wrap, type At } from './aztecKit';
import type { CivLook, Part } from './types';

// 아즈텍 (안쪽 아이디 `neoul`). 모습의 기준은 문명 설계 글의 "6. 아즈텍"이다.
// 옷과 장비는 유물 하나를 그대로 베끼지 않고, 확인한 모양의 규칙만 써서 새로 그린다.
// 첫불은 사슴 가죽 어깨걸이와 가죽 허리옷, 돌터는 오른어깨에서 묶은 선인장 실 망토, 큰길은 띠를 두른 무명 망토다.
// 윗몸은 맨살이라 몸통의 살도 여기서 입힌다.

/** 씨앗 구슬과 돌칼의 색 */
const SEED = '#7a3d2a', FLINT = '#5f6468';

/** 긴 머리는 뒤통수 아래부터 머리를 늦게 따라온다. 옆머리는 머리에 붙어 있다. */
const HAIR: Bind = v => {
  const t0 = ease(v.y, 1.66, 1.55) * ease(v.z, 0.02, -0.12), t1 = ease(v.y, 1.52, 1.42);
  return [['head', 1 - t0], ['tail0', t0 * (1 - t1)], ['tail1', t0 * t1]];
};
/** 시대별 머리카락 끝의 높이. 앞(0)에서 뒤(π)까지다. */
const EDGE = [
  sym([[0, 1.79], [0.3, 1.776], [0.6, 1.755], [0.85, 1.69], [1.1, 1.56], [1.5, 1.5], [2, 1.47], [2.6, 1.39], [Math.PI, 1.37]]), // 가운데에서 갈라 풀어 내린 긴 머리
  sym([[0, 1.772], [0.78, 1.772], [1.08, 1.6], [1.5, 1.5], [2.1, 1.46], [Math.PI, 1.455]]), // 이마에서 일자로 자르고 뒤는 어깨 길이
  sym([[0, 1.797], [0.5, 1.782], [1, 1.745], [1.3, 1.725], [1.62, 1.74], [1.95, 1.66], [2.4, 1.605], [Math.PI, 1.6]]), // 위로 올려 묶어 귀가 드러난다
];

/**
 * 머리카락 한 장. 정수리에서 edge(방향마다 다른 끝 높이)까지 덮고, 끝은 안으로 말아 두께를 준다.
 * under면 투구 아래로 나온 뒤쪽만 만든다. 두피 덩어리(scalp)를 따로 씌우지 않아 삼각형이 적다.
 */
function mane(k: SkinKit, paint: Paint, edge: (a: number) => number, rows: number, under = false): void {
  const top = under ? 1.7 : 1.9, n = rows + 1;
  const at = (a: number, v: number): [number, number, number] => {
    const t = (v * n) / rows;
    return [a, lerp(top, Math.min(top, edge(a)), Math.min(1, t) ** 1.25), t > 1 + 1e-6 ? -0.02 : 0];
  };
  if (under) { k.add(grid(LOCKS, 14, n, (u, v) => at(lerp(1.2, TAU - 1.2, u), v)), paint, HAIR); return; }
  k.add(grid(LOCKS, 24, n, (u, v) => at(u * TAU, v), true), paint, HAIR).add(lid(LOCKS, top, 24, true, 0.008), paint, 'head');
}

/** 머리 모양. 첫불은 풀어 내린 긴 머리에 가죽 띠, 돌터는 일자 앞머리와 어깨 길이, 큰길은 정수리에 묶어 세운 머리에 붉은 끈과 초록 깃 둘이다. */
const hair: Part = (k, l, p) => {
  const e = l.era, paint = hairPaint(l);
  if (l.head >= 2) { if (e < 2) mane(k, paint, EDGE[e], 5, true); return; } // 투구 아래로는 뒤로 늘어진 머리만 보인다
  mane(k, paint, EDGE[e], [10, 9, 7][e]);
  if (e === 0 && !l.head) { // 이마에 두른 가죽 띠. 매듭 끝이 뒤로 늘어진다.
    k.add(ribbon(LOCKS, ring(-Math.PI, Math.PI, 1.784, 24), 0.011, 0.007, 1), p.strap, 'head');
    for (const q of [-1, 1]) k.add(tape([pt(LOCKS(Math.PI, 1.782, 0.01)), pt(LOCKS(Math.PI + q * 0.1, 1.73, 0.012)), pt(LOCKS(Math.PI + q * 0.17, 1.665, 0.01))], 0.008, radial, 4), p.strap, 'head');
  }
  if (e === 2) { // 정수리에 묶어 세운 머리와 붉은 끈, 초록 깃 둘
    k.add(sweep([[0, 1.88, -0.03], [0, 1.925, -0.033], [0, 1.97, -0.04], [0, 2.012, -0.052]], t => 0.04 - 0.014 * ease(t, 0, 0.35) + 0.018 * ease(t, 0.35, 0.8) - 0.02 * ease(t, 0.8, 1), 7, 7), paint, 'head');
    k.add(new THREE.CylinderGeometry(0.03, 0.03, 0.026, 8, 1, true).translate(0, 1.928, -0.034), RED, 'head');
    for (const q of [-1, 1]) {
      k.add(tape([[q * 0.012, 1.925, -0.064], [q * 0.03, 1.895, -0.085], [q * 0.04, 1.86, -0.095]], 0.007, new THREE.Vector3(0, 0.4, -1), 2), RED, 'head');
      k.add(plume([[q * 0.012, 1.945, -0.06], [q * 0.03, 2.045, -0.105], [q * 0.05, 2.12, -0.19]], 0.024, new THREE.Vector3(q * 0.5, 0.5, 0.7), QUETZAL, blend(QUETZAL, '#1f6f5a', 0.5)), null, 'head');
    }
  }
};

/** 팔과 다리. 소매도 바지도 없다. 돌터에는 가죽 손목띠를, 큰길에는 위팔에 금 고리와 짧은 깃을 단다. */
const sleeves: Part = (k, l, p) => {
  if (l.era === 0) return;
  for (const q of [-1, 1]) {
    const arm = ARM(q), ab = armBind(sideOf(q));
    if (l.era === 1) k.add(shell(arm, 0.9, 0.955, 10, 1, { lift: 0.006 }), soft(p.hide, 0.4), ab);
    else {
      k.add(shell(arm, 1.2, 1.238, 10, 1, { lift: 0.007 }), p.gold, ab, METAL);
      k.add(fringe(arm, 6, u => [(q * Math.PI) / 2 + (u - 0.5) * 2, 1.2, 0.011], 0.075, i => (i % 2 ? DOWN : p.accent)), null, ab);
    }
  }
};

/** 허리 아래는 자락처럼 다리를 따르고, 위는 몸통을 따른다. 어깨에서 무릎 위까지 내려오는 망토에 쓴다. */
const WRAP: Bind = v => (v.y > 0.99 ? weigh(TORSO, v) : weigh(SB, v));

/** 첫불: 두 어깨를 덮고 목 앞에서 묶은 사슴 가죽. 털 없는 쪽이 밖이라 가장자리에만 털이 보인다. */
function capelet(k: SkinKit, p: Pal): void {
  const low = sym([[0, 1.44], [0.45, 1.37], [0.9, 1.3], [Math.PI / 2, 1.295], [2.2, 1.24], [Math.PI, 1.17]]);
  const at: At = (u, v) => { const a = lerp(0.07, TAU - 0.07, u); return [a, lerp(1.492, low(a), v ** 1.5), -0.025 * ease(Math.cos(a), 0.55, 0.95)]; };
  k.add(grid(CAPELET, 24, 5, at), coarse(p.hide, 0.1), mantleBind);
  k.add(fringe(CAPELET, 24, u => { const [a, y, lift] = at(u, 1); return [a, y + 0.004, (lift ?? 0) - 0.003]; }, 0.03), fur(p.fur), mantleBind);
  // 목 앞에서 묶은 가죽끈
  const knot = CAPELET(0, 1.452, -0.013);
  k.add(nub(0.014, knot, 1.3, 1, 0.8), p.strap, 'chest');
  for (const q of [-1, 1]) k.add(tape([pt(knot), pt(BODY(q * 0.07, 1.405, 0.02)), pt(BODY(q * 0.1, 1.355, 0.016))], 0.006, radial, 4), p.strap, 'chest');
}

/**
 * 돌터와 큰길: 오른어깨에서 묶은 네모 망토. 매듭에서 가슴과 등을 비껴 왼팔 밑으로 돌아가고, 오른쪽이 트여 허리의 띠와 불씨 단지가 보인다.
 * 두 팔이 다 망토 밖에 있어 휘두르거나 막을 때 천을 뚫지 않는다.
 */
function tilma(k: SkinKit, l: Look, p: Pal): void {
  const late = l.era === 2, K = -Math.PI / 2, F = 0.3, cols = 26, hem = 0.78, fabric = draped(p.linen, late ? 0.04 : 0.13);
  const B = Math.PI + (l.charm === 'ember' ? 0.6 : 0.85); // 뒷자락의 끝. 오른쪽 허리 뒤에 불씨 호리병을 찼으면 그 앞에서 멈춘다.
  /** 윗단의 높이: 매듭에서 가슴과 등을 비껴 왼쪽 겨드랑이로 내려간다 */
  const top = around([[0, 1.37], [0.5, 1.335], [1, 1.295], [Math.PI / 2, 1.275], [2.2, 1.31], [2.7, 1.36], [Math.PI, 1.39], [3.7, 1.428], [4.2, 1.447], [K + TAU, 1.455], [5.2, 1.44], [5.8, 1.405]]);
  /** 아래로 갈수록 깊어지는 주름과, 왼팔 밑에서 몸에 눌린 자리 */
  const drape: Surface = (a, y, lift = 0) => TILMA(a, y, lift + 0.012 * Math.sin(a * 8 + 1) * ease(y, 1.25, 0.85) - 0.02 * Math.exp(-((wrap(a - Math.PI / 2) / 0.45) ** 2)) * ease(y, 1.05, 0.95));
  /** 트인 쪽의 두 모서리는 조금 더 늘어진다 */
  const low = (u: number) => hem - 0.065 * Math.abs(2 * u - 1) ** 5;
  const at: At = (u, v) => { const s = ease(v, 0, 0.45); return [lerp(lerp(K, F, s), lerp(K + TAU, B, s), u), lerp(top(K + u * TAU), low(u), v)]; };
  k.add(grid(drape, cols, 8, at), fabric, WRAP);
  k.add(ribbon(drape, ring(K, K + TAU, top, cols), 0.011, 0.008, 1), fabric, WRAP); // 말아 접은 윗단
  // 오른어깨의 매듭과 가슴, 등으로 넘어간 두 끝
  const knot = TILMA(K, 1.455, 0.022);
  k.add(nub(0.024, knot, 1, 0.8, 1.1), fabric, 'chest');
  for (const q of [-1, 1]) k.add(tape([pt(knot), [knot.x - 0.028, knot.y + 0.022, knot.z + q * 0.034], [knot.x - 0.05, knot.y - 0.012, knot.z + q * 0.07]], t => 0.017 - 0.006 * t, new THREE.Vector3(-0.3, 1, 0), 4), fabric, 'chest');
  // 끝단은 처진 모서리를 따라간다
  const hemmed: Surface = (a, y, lift) => drape(a, y + low((a - F) / (B - F)) - hem, lift);
  const stripe = (y0: number, y1: number): THREE.BufferGeometry => grid(hemmed, cols, 1, (u, v) => [lerp(F, B, u), lerp(y1, y0, v), 0.003]);
  if (late) { // 붉은 끝단, 비취색 계단 소용돌이 띠와 가는 줄, 등의 문양
    k.add(stripe(hem, hem + 0.03), soft(p.accent, 0.4), WRAP).add(stripe(hem + 0.118, hem + 0.13), soft(p.main, 0.4), WRAP);
    k.add(band(hemmed, hem + 0.042, hem + 0.106, 18, FRET, ['#000000', p.main], 0.004, F + 0.04, B - 0.04), null, WRAP);
    k.add(emblem(l.faction, (x, y) => drape((Math.PI / 2 + 0.75 + B) / 2 + x * 0.3, 1.09 + y * 0.085, 0.004)), p.main, WRAP);
  } else { // 짙은 실로 짠 줄 하나와 올이 풀린 끝
    k.add(stripe(hem + 0.05, hem + 0.072), soft(dark(p.linen, 0.3), 0.4), WRAP);
    k.add(fringe(hemmed, cols, u => [lerp(F, B, u), hem, 0], 0.022), fabric, WRAP);
  }
}

/** 허리옷과 허리의 끈. 첫불은 앞뒤로 늘어진 가죽, 돌터는 앞에서 묶은 흰 천의 두 자락, 큰길은 수놓은 자락과 엉덩이를 두른 천에 붉은 꼰 띠다. */
function loin(k: SkinKit, l: Look, p: Pal): void {
  const e = l.era, hem = HEMS[e], cloth = e === 0 ? p.hide : e === 1 ? blend(p.linen, '#ffffff', 0.45) : p.linen;
  const fabric = e === 0 ? soft(cloth, 0.45) : coarse(cloth, 0.08);
  if (e < 2) k.add(grid(HIP, 20, 2, (u, v) => [u * TAU, lerp(0.995, 0.882 - 0.02 * Math.cos(u * 2 * TAU), v), 0.008], true), fabric, SB); // 엉덩이를 감은 천. 옆이 높고 앞뒤가 낮다.
  else { // 엉덩이를 비스듬히 두른 비취색 천. 뒤로 갈수록 길고 끝에 붉은 테를 둘렀다. 오른쪽 허리에서 묶는다.
    const low = around([[0, 0.865], [Math.PI / 2, 0.815], [Math.PI, 0.725], [Math.PI * 1.5, 0.8]]), step = [0, 0.4, 0.75, 0.9, 1], tie = HIP(-1.2, 0.97, 0.02);
    k.add(tiles(HIP, 20, 4, (u, v) => [u * TAU, lerp(0.995, low(u * TAU), step[Math.round(v * 4)]), 0.01], (_i, j) => (j === 3 ? p.accent : p.main), true), null, SB);
    k.add(nub(0.017, tie, 1, 1, 0.8), p.main, 'pelvis');
    for (const d of [0, 1]) k.add(tape([pt(tie), pt(HIP(-1.3 + d * 0.2, 0.92, 0.02)), pt(HIP(-1.36 + d * 0.32, 0.87, 0.018))], t => 0.012 - 0.004 * t, radial, 3), p.main, SB);
  }
  if (e === 0) { // 앞뒤로 늘어진 가죽 자락. 끝이 해져 들쭉날쭉하다.
    for (const back of [0, 1]) {
      const mid = back * Math.PI, half = back ? 0.5 : 0.42;
      const at: At = (u, v) => [mid + lerp(-half, half, u) * (1 - 0.1 * v), lerp(0.985, hem + 0.03 + 0.016 * Math.sin(u * 11 + back * 2), v), 0.016];
      k.add(grid(DROP, 6, 4, at), fabric, SB).add(fringe(DROP, 6, u => at(u, 1), 0.03), soft(dark(cloth, 0.15), 0.4), SB);
      k.add(band(DROP, hem + 0.075, hem + 0.12, 5, NICK, ['#000000', p.accent2], 0.02, mid - half * 0.75, mid + half * 0.75), null, SB);
    }
  } else { // 앞에서 묶어 늘어뜨린 두 자락. 길이가 조금 다르다.
    for (const q of [-1, 1]) {
      const drop = e === 2 ? 0.04 : 0.022, low = hem + drop + (q < 0 ? 0.035 : 0), a0 = q < 0 ? -0.33 : 0.03, a1 = q < 0 ? -0.03 : 0.33, lift = q < 0 ? 0.016 : 0.02;
      k.add(grid(DROP, 2, 4, (u, v) => [lerp(a0, a1, u), lerp(0.975, low, v), lift]), fabric, SB);
      if (e === 2) { // 수놓은 끝과 술
        k.add(band(DROP, low + 0.012, low + 0.074, 2, FRET, ['#000000', p.accent], lift + 0.004, a0 + 0.02, a1 - 0.02), null, SB);
        k.add(grid(DROP, 2, 1, (u, v) => [lerp(a0, a1, u), low + 0.086 + 0.012 * v, lift + 0.003]), p.main, SB);
        k.add(fringe(DROP, 5, u => [lerp(a0, a1, u), low, lift], drop, i => (i % 2 ? p.main : p.accent)), null, SB);
      } else k.add(fringe(DROP, 5, u => [lerp(a0, a1, u), low, lift], drop), fabric, SB);
    }
  }
  // 허리의 끈과 매듭
  if (e === 0) {
    const knot = BODY(-0.2, 1.004, 0.02), at = BODY(0.95, 0.99, 0.024);
    k.add(ribbon(BODY, ring(-Math.PI, Math.PI, 1.004, 20), 0.008, 0.013, 1), p.strap, TORSO).add(nub(0.012, knot, 1.3, 1, 0.8), p.strap, 'pelvis');
    for (const d of [0, 1]) k.add(tape([pt(knot), pt(DROP(-0.26 + d * 0.1, 0.95, 0.024)), pt(DROP(-0.3 + d * 0.16, 0.9, 0.022))], 0.005, radial, 3), p.strap, 'pelvis');
    // 왼쪽 허리에 찬 돌칼: 가죽 칼집 위로 돌날의 어깨와 감은 자루가 보인다
    const put = (g: THREE.BufferGeometry) => g.rotateZ(0.2).rotateY(0.95).translate(at.x, at.y, at.z);
    k.add(put(new THREE.CylinderGeometry(0.019, 0.007, 0.09, 4).scale(1, 1, 0.45).translate(0, -0.055, 0)), soft(p.leather, 0.4), 'pelvis');
    k.add(put(new THREE.OctahedronGeometry(0.016).scale(1, 0.8, 0.35).translate(0, -0.004, 0)), FLINT, 'pelvis');
    k.add(put(new THREE.CylinderGeometry(0.0075, 0.009, 0.045, 5).translate(0, 0.028, 0)), p.strap, 'pelvis');
    return;
  }
  const sash = e === 2 ? RED : cloth, w = e === 2 ? 0.021 : 0.016, front = BODY(0, 1, 0.03);
  k.add(ribbon(BODY, ring(-Math.PI, Math.PI, 1.004, 36), w, 0.014, 1), twisted(sash, 36, 1.004, w), TORSO);
  if (e === 1) { k.add(nub(0.02, front, 1.3, 1, 0.8), soft(dark(cloth, 0.12), 0.4), 'pelvis'); return; }
  // 큰길: 앞에서 크게 묶은 붉은 띠. 두 끝이 자락 위로 늘어지고 끝은 금빛이다.
  for (const q of [-1, 1]) {
    k.add(nub(0.03, BODY(q * 0.12, 1.002, 0.03), 1.15, 0.95, 0.75), soft(RED, 0.4), 'pelvis');
    k.add(tape([pt(BODY(q * 0.05, 0.99, 0.034)), pt(DROP(q * 0.2, 0.9, 0.03)), pt(DROP(q * 0.29, 0.8, 0.03))], t => 0.016 + 0.007 * t, radial, 5, 0, t => (t > 0.86 ? p.accent2 : RED)), null, SB);
  }
  k.add(nub(0.018, BODY(0, 1, 0.05), 0.9, 1.3, 0.8), dark(RED, 0.2), 'pelvis');
}

/** 목걸이. 첫불은 뼈와 씨앗, 돌터는 청록 돌구슬 한 줄, 큰길은 금 방울과 청록 돌이다. 구슬은 앞가슴에만 단다. */
function necklace(k: SkinKit, l: Look, p: Pal): void {
  const e = l.era;
  if (e === 0 && l.charm === 'fang') return; // 송곳니 목걸이가 그 자리를 대신한다
  const lift = 0.016 + (l.body ? 0.016 : 0), n = e === 0 ? 7 : 9, gap = e === 0 ? 0.15 : 0.115;
  const y = (a: number) => 1.456 - (e === 0 ? 0.062 : 0.05) * Math.max(0, Math.cos(a)) ** 2;
  k.add(tape(loop(BODY, y, lift, 20), 0.0035, radial, 20), p.strap, TORSO);
  for (let i = 0; i < n; i++) {
    const a = (i - (n - 1) / 2) * gap, odd = i % 2 === 1, v = BODY(a, y(a) - (odd && e !== 1 ? 0.011 : 0.004), lift + 0.007);
    if (e === 0) k.add(new THREE.OctahedronGeometry(0.011).scale(odd ? 0.7 : 1, odd ? 1.7 : 1, odd ? 0.7 : 1).translate(v.x, v.y, v.z), odd ? BONE : SEED, 'chest');
    else if (e === 2 && odd) k.add(nub(0.0125, v, 1, 1.15, 1), p.gold, 'chest', METAL);
    else k.add(new THREE.OctahedronGeometry(0.0125).translate(v.x, v.y, v.z), TURQUOISE, 'chest');
  }
}

/** 맨몸통과 허리옷, 어깨걸이나 망토, 목걸이 */
const clothes: Part = (k, l, p) => {
  k.add(shell(BODY, 0.985, 1.478, 28, 12), bare(l.skin), TORSO).add(lid(BODY, 1.478, 28, true, 0.012), l.skin, 'chest');
  loin(k, l, p);
  if (!l.body && !l.cloak) { if (l.era === 0) capelet(k, p); else tilma(k, l, p); } // 갑옷이나 겉옷을 입으면 평소의 어깨걸이와 망토는 벗는다
  necklace(k, l, p);
};

export const aztec: CivLook = {
  name: '아즈텍',
  tones: [
    { main: '#6f8a72', accent: '#b5532f', accent2: '#e7dcc0', linen: '#cdb98f', hide: '#a9794c' },
    { main: '#25a88c', accent: '#c23b34', accent2: '#e0b34a', linen: '#d8c8a0', hide: '#8c6239' },
    { main: '#25a88c', accent: '#c23b34', accent2: '#e6b83f', linen: '#f3ecda', hide: '#74502f' },
  ],
  skins: ['#c08660', '#b5764a', '#9c6240', '#83502f'],
  hairs: ['#16110f', '#241a17'],
  hem: HEMS,
  cell: cellOf,
  hair, sleeves, clothes,
};
