import * as THREE from 'three';
import { emblem } from '../emblem';
import { hairPaint, type Look, type Pal } from '../heroBody';
import { ARM, BASKET, BODY, BONE, dark, fur, LEG, loop, mantleBind, pt, radial, REED, SB, sideOf, soft, STRAW, UP } from '../heroForm';
import { armBind, blend, legBind, METAL, shaded, TORSO, type Bind, type Paint, type SkinKit } from '../rig';
import { band, ease, lerp, lid, shell, sweep, TAU, type P3, type Surface } from '../sculpt';
import { shield, tool } from './aztecArms';
import { armor, cloak, hat } from './aztecGear';
import { around, bare, CAPELET, cellOf, coarse, COPPER, DOWN, draped, DROP, FRET, fringe, grid, HEMS, HIP, LOCKS, NICK, nub, plume, QUETZAL, RED, ribbon, ring, sym, tape, tiles, TILMA, TURQUOISE, twisted, WRAP, wrap, type At } from './aztecKit';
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
  const top = under ? 1.76 : 1.9, n = rows + 1;
  const at = (a: number, v: number): [number, number, number] => {
    const t = (v * n) / rows;
    return [a, lerp(top, Math.min(top, edge(a)), Math.min(1, t) ** 1.25), t > 1 + 1e-6 ? -0.02 : 0];
  };
  if (under) { k.add(grid(LOCKS, 12, n, (u, v) => at(lerp(1.55, TAU - 1.55, u), v)), paint, HAIR); return; } // 귀 뒤로만 늘어진다
  k.add(grid(LOCKS, 24, n, (u, v) => at(u * TAU, v), true), paint, HAIR).add(lid(LOCKS, top, 24, true, 0.008), paint, 'head');
}

/** 머리 모양. 첫불은 풀어 내린 긴 머리, 돌터는 일자 앞머리와 어깨 길이, 큰길은 정수리에 묶어 세운 머리에 붉은 끈과 초록 깃 둘이다. 이마의 띠는 직업 차림(job)이 두른다. */
const hair: Part = (k, l, p) => {
  const e = l.era, paint = hairPaint(l);
  if (l.head >= 2) { if (e < 2) mane(k, paint, EDGE[e], 5, true); return; } // 투구 아래로는 뒤로 늘어진 머리만 보인다
  mane(k, paint, EDGE[e], [10, 9, 7][e]);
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
  if (l.era === 0 || l.body === 3) return; // 깃털 옷은 팔을 다 덮는다
  for (const q of [-1, 1]) {
    const arm = ARM(q), ab = armBind(sideOf(q));
    if (l.era === 1) k.add(shell(arm, 0.9, 0.955, 10, 1, { lift: 0.006 }), soft(p.hide, 0.4), ab);
    else {
      k.add(shell(arm, 1.2, 1.238, 10, 1, { lift: 0.007 }), p.gold, ab, METAL);
      k.add(fringe(arm, 6, u => [(q * Math.PI) / 2 + (u - 0.5) * 2, 1.2, 0.011], 0.075, i => (i % 2 ? DOWN : p.accent)), null, ab);
    }
  }
};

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

/**
 * 허리옷과 허리의 끈. 첫불은 앞뒤로 늘어진 가죽, 돌터는 앞에서 묶은 흰 천의 두 자락, 큰길은 수놓은 자락과 엉덩이를 두른 천에 붉은 꼰 띠다.
 * 누빈 갑옷이나 깃털 옷을 입으면 끈과 띠는 그 위에 매고, 자락은 갑옷 아래로 늘어진다.
 */
function loin(k: SkinKit, l: Look, p: Pal): void {
  const e = l.era, hem = HEMS[e], cloth = e === 0 ? p.hide : e === 1 ? blend(p.linen, '#ffffff', 0.45) : p.linen;
  const fabric = e === 0 ? soft(cloth, 0.45) : coarse(cloth, 0.08);
  /** quilt: 누빈 갑옷의 자락이 엉덩이를 덮는다. up: 깃털 옷의 다리 위로 띄우는 두께. over: 갑옷 위에 매는 끈을 띄우는 두께 */
  const quilt = l.body === 2, up = l.body === 3 ? 0.014 : 0, over = l.body >= 2 ? 0.02 : 0;
  if (e < 2) { // 엉덩이를 감은 천. 옆이 높고 앞뒤가 낮다. 누빈 갑옷의 자락에 다 가려지면 만들지 않는다.
    if (!quilt) k.add(grid(HIP, 20, 2, (u, v) => [u * TAU, lerp(0.995, 0.882 - 0.02 * Math.cos(u * 2 * TAU), v), 0.008 + up], true), fabric, SB);
  } else { // 엉덩이를 비스듬히 두른 비취색 천. 뒤로 갈수록 길고 끝에 붉은 테를 둘렀다. 오른쪽 허리에서 묶는다.
    const low = around([[0, 0.865], [Math.PI / 2, 0.815], [Math.PI, 0.725], [Math.PI * 1.5, 0.8]]), step = [0, 0.4, 0.75, 0.9, 1], tie = HIP(-1.2, 0.97, 0.02 + up);
    k.add(tiles(HIP, 20, 4, (u, v) => [u * TAU, lerp(0.995, low(u * TAU), step[Math.round(v * 4)]), 0.01 + up], (_i, j) => (j === 3 ? p.accent : p.main), true), null, SB);
    if (!quilt) {
      k.add(nub(0.017, tie, 1, 1, 0.8), p.main, 'pelvis');
      for (const d of [0, 1]) k.add(tape([pt(tie), pt(HIP(-1.3 + d * 0.2, 0.92, 0.02 + up)), pt(HIP(-1.36 + d * 0.32, 0.87, 0.018 + up))], t => 0.012 - 0.004 * t, radial, 3), p.main, SB);
    }
  }
  if (e === 0) { // 앞뒤로 늘어진 가죽 자락. 끝이 해져 들쭉날쭉하다.
    for (const back of [0, 1]) {
      const mid = back * Math.PI, half = back ? 0.5 : 0.42, lift = 0.016 + up;
      const at: At = (u, v) => [mid + lerp(-half, half, u) * (1 - 0.1 * v), lerp(0.985, hem + 0.03 + 0.016 * Math.sin(u * 11 + back * 2), v), lift];
      k.add(grid(DROP, 6, 4, at), fabric, SB).add(fringe(DROP, 6, u => at(u, 1), 0.03), soft(dark(cloth, 0.15), 0.4), SB);
      k.add(band(DROP, hem + 0.075, hem + 0.12, 5, NICK, ['#000000', p.accent2], lift + 0.004, mid - half * 0.75, mid + half * 0.75), null, SB);
    }
  } else { // 앞에서 묶어 늘어뜨린 두 자락. 길이가 조금 다르다.
    for (const q of [-1, 1]) {
      const drop = e === 2 ? 0.04 : 0.022, low = hem + drop + (q < 0 ? 0.035 : 0), a0 = q < 0 ? -0.33 : 0.03, a1 = q < 0 ? -0.03 : 0.33, lift = (q < 0 ? 0.016 : 0.02) + up;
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
    const knot = BODY(-0.2, 1.004, 0.02 + over), at = BODY(0.95, 0.99, 0.024 + over);
    k.add(ribbon(BODY, ring(-Math.PI, Math.PI, 1.004, 20), 0.008, 0.013 + over, 1), p.strap, TORSO).add(nub(0.012, knot, 1.3, 1, 0.8), p.strap, 'pelvis');
    for (const d of [0, 1]) k.add(tape([pt(knot), pt(DROP(-0.26 + d * 0.1, 0.95, 0.024 + over)), pt(DROP(-0.3 + d * 0.16, 0.9, 0.022 + over))], 0.005, radial, 3), p.strap, 'pelvis');
    // 왼쪽 허리에 찬 돌칼: 가죽 칼집 위로 돌날의 어깨와 감은 자루가 보인다
    const put = (g: THREE.BufferGeometry) => g.rotateZ(0.2).rotateY(0.95).translate(at.x, at.y, at.z);
    k.add(put(new THREE.CylinderGeometry(0.019, 0.007, 0.09, 4).scale(1, 1, 0.45).translate(0, -0.055, 0)), soft(p.leather, 0.4), 'pelvis');
    k.add(put(new THREE.OctahedronGeometry(0.016).scale(1, 0.8, 0.35).translate(0, -0.004, 0)), FLINT, 'pelvis');
    k.add(put(new THREE.CylinderGeometry(0.0075, 0.009, 0.045, 5).translate(0, 0.028, 0)), p.strap, 'pelvis');
    return;
  }
  const sash = e === 2 ? RED : cloth, w = e === 2 ? 0.021 : 0.016, front = BODY(0, 1, 0.03 + over);
  k.add(ribbon(BODY, ring(-Math.PI, Math.PI, 1.004, 36), w, 0.014 + over, 1), twisted(sash, 36, 1.004, w), TORSO);
  if (e === 1) { k.add(nub(0.02, front, 1.3, 1, 0.8), soft(dark(cloth, 0.12), 0.4), 'pelvis'); return; }
  // 큰길: 앞에서 크게 묶은 붉은 띠. 두 끝이 자락 위로 늘어지고 끝은 금빛이다.
  for (const q of [-1, 1]) {
    k.add(nub(0.03, BODY(q * 0.12, 1.002, 0.03 + over), 1.15, 0.95, 0.75), soft(RED, 0.4), 'pelvis');
    k.add(tape([pt(BODY(q * 0.05, 0.99, 0.034 + over)), pt(DROP(q * 0.2, 0.9, 0.03 + over)), pt(DROP(q * 0.29, 0.8, 0.03 + over))], t => 0.016 + 0.007 * t, radial, 5, 0, t => (t > 0.86 ? p.accent2 : RED)), null, SB);
  }
  k.add(nub(0.018, BODY(0, 1, 0.05 + over), 0.9, 1.3, 0.8), dark(RED, 0.2), 'pelvis');
}

/** 목걸이. 첫불은 뼈와 씨앗, 돌터는 청록 돌구슬 한 줄, 큰길은 금 방울과 청록 돌이다. 구슬은 앞가슴에만 단다. 갑옷을 입으면 그 위에 건다. */
function necklace(k: SkinKit, l: Look, p: Pal): void {
  const e = l.era;
  if ((e === 0 && l.charm === 'fang') || l.cloak === 1 || l.cloak === 3) return; // 송곳니 목걸이나, 겉옷의 앞발 매듭과 목의 깃이 그 자리를 대신한다
  const lift = 0.016 + (l.body === 3 ? 0.024 : l.body === 2 ? 0.018 : 0), n = e === 0 ? 7 : 9, gap = e === 0 ? 0.15 : 0.115;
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
  if (l.body < 2) k.add(shell(BODY, 0.985, 1.478, 28, 12), bare(l.skin), TORSO); // 누빈 갑옷과 깃털 옷은 몸통을 다 덮으니 살을 만들지 않는다
  k.add(lid(BODY, 1.478, 28, true, 0.012), l.skin, 'chest');
  loin(k, l, p);
  if (!l.body && !l.cloak) { if (l.era === 0) capelet(k, p); else tilma(k, l, p); } // 갑옷이나 겉옷을 입으면 평소의 어깨걸이와 망토는 벗는다
  necklace(k, l, p);
};

/** 발. 장비가 없으면 맨발이고, 1은 발목에 끈을 감고, 2는 선인장 실 샌들, 3은 뒤꿈치를 감싼 가죽 샌들에 붉은 매듭과 정강이 띠다. */
const shoes: Part = (k, l, p) => {
  const t = l.feet, skin = shaded(l.skin, (v, n) => ease(n.y, 0.2, -0.9) * 0.3 + ease(v.y, 0.02, 0.004) * 0.25, blend(l.skin, '#8f4a38', 0.34));
  const high = (u: number) => 0.046 - 0.028 * u, wide = (u: number) => (0.043 + 0.014 * Math.sin(Math.min(1, u * 1.15) * Math.PI)) * (1 - 0.3 * ease(u, 0.86, 1));
  for (const q of [-1, 1]) {
    const s = sideOf(q), x = q * 0.105, leg = LEG(q), lb = legBind(s), out = (q * Math.PI) / 2;
    const fb: Bind = v => { const w = ease(v.z, 0.07, 0.125); return [[`foot${s}`, 1 - w], [`toe${s}`, w]]; };
    const along = (y: (u: number) => number): P3[] => [0, 0.25, 0.5, 0.78, 1].map(u => [x, y(u), -0.064 + u * 0.235]);
    k.add(sweep(along(high), u => [wide(u), high(u)], 8, 10, UP), skin, fb); // 발등이 낮은 맨발
    for (const d of [-0.022, 0, 0.022]) k.add(tape([[x + d, 0.047, 0.132], [x + d * 1.15, 0.038, 0.166]], 0.0016, UP, 1), blend(l.skin, '#5a2a22', 0.5), `toe${s}`); // 발가락 사이
    /** 발목이나 정강이에 감은 끈과 바깥쪽의 매듭 */
    const tie = (y: number, h: number, color: string, lift = 0.005, knot = true) => {
      k.add(shell(leg, y - h, y + h, 10, 1, { lift }), color, lb);
      if (!knot) return;
      const at = leg(out, y, lift + 0.008);
      k.add(nub(0.011, at), color, lb);
      for (const d of [-1, 1]) k.add(tape([pt(at), [at.x + q * 0.012, y - 0.03, at.z + d * 0.014], [at.x + q * 0.01, y - 0.058, at.z + d * 0.02]], 0.005, new THREE.Vector3(q, 0, 0), 2), color, lb);
    };
    if (t === 1) { tie(0.128, 0.007, STRAW); tie(0.152, 0.006, REED, 0.005, false); }
    if (t < 2) continue;
    // 샌들: 발보다 조금 넓은 바닥, 발등을 가로지른 끈과 발가락 사이에서 발목으로 올라가는 끈
    const fine = t === 3, sole = fine ? p.leather : REED, lace = fine ? dark(p.leather, 0.2) : STRAW;
    k.add(sweep(along(() => 0.011), u => [wide(u) + 0.008, 0.011], 6, 8, UP), fine ? soft(sole, 0.4) : shaded(STRAW, v => 0.5 + 0.5 * Math.sin(v.z * 260), REED), fb);
    const over = (v: THREE.Vector3) => new THREE.Vector3(v.x - x, v.y - 0.01, 0).normalize();
    k.add(tape([[x - 0.06, 0.014, 0.084], [x - 0.034, 0.057, 0.088], [x + 0.034, 0.057, 0.088], [x + 0.06, 0.014, 0.084]], 0.009, over, 6), lace, fb);
    k.add(tape([[x, 0.05, 0.126], [x, 0.064, 0.088], [x, 0.108, 0.056]], 0.007, new THREE.Vector3(0, 0.6, 0.8), 4), lace, fb);
    if (!fine) { tie(0.118, 0.008, STRAW); continue; }
    // 뒤꿈치를 감싼 가죽과 발목의 붉은 매듭, 정강이 띠
    k.add(shell(leg, 0.012, 0.15, 6, 3, { a0: Math.PI - 1.4, a1: Math.PI + 1.4, lift: 0.013 }), soft(p.leather, 0.4), lb);
    tie(0.142, 0.01, RED, 0.016);
    const front = leg(0, 0.14, 0.03), shin = l.body === 3 ? 0.02 : 0.006;
    k.add(nub(0.014, front, 1.2, 0.9, 0.8), RED, lb);
    tie(0.425, 0.017, RED, shin);
    k.add(shell(leg, 0.444, 0.452, 10, 1, { lift: shin }), p.gold, lb, p.shiny).add(shell(leg, 0.398, 0.406, 10, 1, { lift: shin }), p.gold, lb, p.shiny);
  }
};

/** 이마에 두른 띠. 머리카락 바로 위에 놓인다. */
const brow = (k: SkinKit, paint: Paint, w = 0.011): SkinKit => k.add(ribbon(LOCKS, ring(-Math.PI, Math.PI, 1.784, 24), w, 0.007, 1), paint, 'head');
/** 띠의 매듭에서 늘어진 두 끝. at은 매듭이 놓인 방향이다(뒤통수가 π). */
function tails(k: SkinKit, paint: Paint, at = Math.PI, len = 0.12): void {
  k.add(nub(0.012, LOCKS(at, 1.784, 0.012), 1.2, 1, 1.2), paint, 'head');
  for (const q of [-1, 1]) k.add(tape([pt(LOCKS(at, 1.782, 0.012)), pt(LOCKS(at + q * 0.1, 1.782 - len * 0.45, 0.014)), pt(LOCKS(at + q * 0.17, 1.782 - len, 0.012))], 0.008, radial, 4), paint, 'head');
}

/**
 * 직업 차림: 채집가는 이마에 멜빵을 걸어 지는 등바구니, 건축가는 어깨에 멘 밧줄과 가죽 앞치마, 장인은 무늬 앞치마와 손목 감개, 전사는 가죽 팔 보호대와 정강이 감개.
 * 머리 장비가 없으면 이마에 띠를 두른다: 첫불은 가죽 띠, 그 뒤로는 직업마다 다른 천 띠다.
 */
const job: Part = (k, l, p) => {
  /** over: 갑옷 위에 걸칠 때, cuff: 깃털 옷의 소매 위에 감을 때 띄우는 두께 */
  const e = l.era, over = l.body === 1 ? 0.008 : l.body ? 0.02 : 0, cuff = l.body === 3 ? 0.012 : 0, hide = soft(p.leather, 0.4);
  /** 허리에 꽂은 연장: 자루와 그 위로 보이는 머리 */
  const tuck = (a: number, handle: string, head: THREE.BufferGeometry, tone: string, mat = 0) => {
    const v = DROP(a, 0.93, 0.034 + over);
    k.add(sweep([[v.x, 0.92, v.z], [v.x, 1.045, v.z + 0.012]], () => 0.009, 5, 2), handle, 'pelvis').add(head.rotateY(a).translate(v.x, 1.06, v.z + 0.013), tone, 'pelvis', mat);
  };
  if (l.job === 'gatherer') {
    // 등바구니. 짐은 이마에 건 멜빵으로 진다: 멜빵의 아래 끝은 바구니를, 위 끝은 머리를 따른다.
    const weave = shaded(STRAW, v => (Math.abs(Math.round((v.y - 0.99) / 0.0625) + Math.round((Math.atan2(v.x, v.z + 0.31) * 14) / TAU)) % 2 ? 0.8 : 0.1), REED);
    const sling: Bind = v => { const w = ease(v.y, 1.42, 1.68); return [['back', 1 - w], ['head', w]]; }, up = l.head >= 2 ? 0.016 : l.head ? 0.008 : 0;
    k.add(shell(BASKET, 0.99, 1.365, 14, 6), weave, 'back').add(lid(BASKET, 0.99, 14, false, 0.012), REED, 'back').add(lid(BASKET, 1.335, 14, true, 0, -0.012), dark(REED, 0.6), 'back');
    k.add(ribbon(BASKET, ring(0, TAU, 1.357, 14), 0.012, 0.006, 1), REED, 'back');
    for (const q of [-1, 1]) k.add(tape([[q * 0.13, 1.3, -0.215], [q * 0.172, 1.47, -0.135], [q * 0.198, 1.66, -0.055], pt(LOCKS(q * 1.35, 1.8, 0.012 + up))], 0.014, radial, 8), p.strap, sling);
    k.add(ribbon(LOCKS, ring(-1.35, 1.35, 1.8, 10), 0.017, 0.009 + up, 1), p.strap, 'head');
    return;
  }
  if (l.job === 'builder') {
    // 왼어깨에서 오른쪽 허리로 비껴 멘 밧줄 사리, 가죽 앞치마, 허리에 꽂은 나무 메
    const rope = shaded(STRAW, v => 0.5 - 0.5 * Math.cos(Math.atan2(v.x, v.z * 1.45) * 12), REED);
    k.add(sweep(loop(BODY, a => 1.255 + 0.2 * Math.sin(a), 0.03 + over, 24), () => 0.013, 5, 24), rope, TORSO);
    k.add(grid(DROP, 6, 3, (u, v) => [lerp(-0.55, 0.55, u) * (1 - 0.08 * v), lerp(0.985, HEMS[e] + 0.11, v), 0.027 + over]), hide, SB);
    tuck(-0.3, p.wood, new THREE.CylinderGeometry(0.019, 0.019, 0.056, 6).rotateZ(Math.PI / 2), dark(p.wood, 0.2));
  } else if (l.job === 'crafter') {
    // 무늬 띠를 두른 허리 앞치마, 손목에 감은 천, 허리에 꽂은 끌
    const low = HEMS[e] + 0.14;
    k.add(grid(DROP, 6, 3, (u, v) => [lerp(-0.5, 0.5, u), lerp(0.985, low, v), 0.027 + over]), soft(p.accent2, 0.4), SB);
    k.add(band(DROP, low + 0.012, low + 0.066, 5, cellOf(e), ['#000000', p.accent], 0.031 + over, -0.46, 0.46), null, SB);
    for (const q of [-1, 1]) {
      const arm = ARM(q), ab = armBind(sideOf(q));
      k.add(shell(arm, 0.9, 1.06, 10, 2, { lift: 0.009 + cuff }), soft(p.linen, 0.4), ab);
      for (const y of [0.925, 1.035]) k.add(shell(arm, y - 0.006, y + 0.006, 10, 1, { lift: 0.012 + cuff }), p.strap, ab);
    }
    tuck(-0.3, p.wood, new THREE.BoxGeometry(0.02, 0.034, 0.008), e === 0 ? FLINT : COPPER, e === 0 ? 0 : METAL);
  } else {
    // 가죽 팔 보호대와 정강이 감개, 등에 진 것을 거는 어깨끈
    for (const q of [-1, 1]) {
      const s = sideOf(q), arm = ARM(q), leg = LEG(q), ab = armBind(s), lb = legBind(s), cord = e === 0 ? p.strap : RED;
      k.add(shell(arm, 0.9, 1.07, 10, 2, { lift: 0.01 + cuff }), hide, ab);
      for (const y of [0.925, 1.045]) k.add(shell(arm, y - 0.007, y + 0.007, 10, 1, { lift: 0.013 + cuff }), cord, ab);
      if (l.feet === 3 || l.body === 3) continue;
      k.add(shell(leg, 0.17, 0.43, 10, 3, { lift: 0.009 }), hide, lb);
      for (const y of [0.2, 0.4]) k.add(shell(leg, y - 0.007, y + 0.007, 10, 1, { lift: 0.012 }), cord, lb);
    }
    k.add(ribbon(BODY, ring(-Math.PI, Math.PI, a => 1.255 + 0.2 * Math.sin(a), 24), 0.014, 0.03 + over, 1), soft(dark(p.leather, 0.2), 0.4), TORSO);
  }
  if (l.head) return;
  // 이마의 띠
  if (e === 0) { brow(k, p.strap); tails(k, p.strap); }
  else if (l.job === 'builder') { brow(k, soft(p.linen, 0.4), 0.013); tails(k, p.linen, 1.3, 0.09); } // 땀을 받는 천 띠, 옆에서 묶는다
  else if (l.job === 'crafter') { brow(k, p.accent2); tails(k, p.accent2, Math.PI, 0.1); }
  else { brow(k, RED, 0.012); tails(k, RED, Math.PI, 0.15); }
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
  hair, sleeves, clothes, shoes, job, hat, armor, cloak, shield, tool,
};
