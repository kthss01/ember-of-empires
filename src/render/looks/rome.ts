import * as THREE from 'three';
import { hairPaint, onFace, onHead, outward, scalp, type Look, type Pal } from '../heroBody';
import { ARM, BODY, cloth, dark, fur, loop, pt, radial, SB, sideOf, SKIRT, soft } from '../heroForm';
import { armBind, blend, CAPE, METAL, shaded, TORSO, type Bind, type Paint, type SkinKit } from '../rig';
import { ball, band, CELLS, ease, facet, lerp, lid, surface, sweep, TAU, type Cell } from '../sculpt';
import { around, inlay, MEANDER, mount, rough, sheet, STRIPES, weigh, type At } from './romeKit';
import type { CivLook, Part } from './types';

// 로마 (안쪽 아이디 `moru`). 모습의 기준은 문명 설계 글의 "3. 로마"이다.
// 옷과 장비는 유물 하나를 그대로 베끼지 않고, 확인한 모양의 규칙만 써서 새로 그린다.
// 첫불은 언덕 오두막 마을의 양털옷, 돌터는 양털 빛 튜니카와 짧은 붉은 외투, 큰길은 붉은 튜니카와 징 박은 허리띠다.

// ---------- 머리카락 ----------

/** 어깨까지 늘어진 머리가 놓이는 자리. 투구를 쓰면 위쪽을 두피에 바짝 붙인다. */
const MANE = (tuck: boolean) => surface(tuck
  ? [[1.455, 0.16, 0.175, -0.045], [1.52, 0.158, 0.18, -0.04], [1.6, 0.174, 0.19, -0.028], [1.68, 0.18, 0.192, -0.0145], [1.76, 0.172, 0.184, -0.0145]]
  : [[1.455, 0.16, 0.175, -0.045], [1.52, 0.158, 0.18, -0.04], [1.6, 0.176, 0.195, -0.028], [1.68, 0.186, 0.203, -0.016], [1.76, 0.178, 0.192, -0.0145], [1.83, 0.15, 0.162, -0.0145]]);

/** 시대마다 다른 머리: 어깨에 닿는 풀린 머리와 짧은 수염, 짧게 자른 머리, 앞으로 빗은 아주 짧은 머리. 머리 장비 밖으로 나올 가닥은 만들지 않는다. */
const hair: Part = (k, l) => {
  const paint = hairPaint(l);
  scalp(k, paint);
  if (l.era === 0) {
    const helm = l.head > 1, top = helm ? 1.7 : l.head ? 1.765 : 1.83, s = MANE(helm);
    // 아래로 갈수록 머리의 움직임을 늦게 따라온다
    const sway: Bind = v => { const t = ease(v.y, 1.63, 1.5) * (0.3 + 0.7 * ease(v.z, 0.06, -0.12)); return [['head', 1 - t], ['tail0', t]]; };
    k.add(sheet(s, 14, 4, (u, v) => { const a = lerp(1.12, TAU - 1.12, u); return [a, lerp(1.47 + 0.02 * Math.sin(a * 7) + 0.02 * Math.sin(a) ** 2, top, v), 0]; }), paint, sway);
    if (!helm) for (const q of [-1, 1]) { // 가르마에서 귀 앞으로 흘러내린 가닥
      const path = l.head ? [onHead(q * 0.98, 0.2, 0.184), onHead(q * 1.04, -0.32, 0.187), onHead(q * 0.98, -0.9, 0.178)]
        : [onHead(q * 0.1, 1.15, 0.179), onHead(q * 0.6, 0.66, 0.192), onHead(q * 0.98, 0.12, 0.19), onHead(q * 1.04, -0.42, 0.187), onHead(q * 0.98, -0.92, 0.178)];
      k.add(sweep(path, t => [0.03 * (1 - t * 0.6), 0.012 * (1 - t * 0.5)], 6, l.head ? 6 : 10, outward), paint, 'head');
    }
    // 턱을 따라 난 짧은 수염과 콧수염
    const beard = blend(l.hair, l.skin, 0.18);
    k.add(sweep([[-0.1, 1.615], [-0.078, 1.565], [-0.04, 1.535], [0, 1.526], [0.04, 1.535], [0.078, 1.565], [0.1, 1.615]].map(([x, y]) => onFace(x, y, 0.003)), t => [0.014 + 0.012 * Math.sin(t * Math.PI), 0.007], 6, 12, outward), beard, 'head');
    k.add(ball(0.024, 0, 1.562, onFace(0, 1.562)[2] - 0.004, 1.5, 1.25, 0.55, 6), beard, 'head');
    k.add(sweep([-0.04, -0.02, 0, 0.02, 0.04].map(x => onFace(x, 1.643 - 0.009 * (x / 0.04) ** 2, 0.002)), t => [0.0065 - 0.003 * Math.abs(t - 0.5), 0.004], 4, 6, outward), beard, 'head');
    return;
  }
  if (l.head) return;
  if (l.era === 1) { // 이마 중간까지 내려온 앞머리와 귀 앞의 짧은 머리
    for (const az of [-0.74, -0.38, 0, 0.38, 0.74]) k.add(sweep([onHead(az * 0.45, 1.02, 0.177), onHead(az * 0.9, 0.64, 0.19), onHead(az, 0.36, 0.183)], t => [0.036 * (1 - t) ** 0.6 + 0.007, 0.013 * (1 - t * 0.6)], 6, 4, outward), paint, 'head');
    for (const q of [-1, 1]) k.add(sweep([onHead(q * 1.02, 0.42, 0.177), onHead(q * 1.02, 0.05, 0.184), onHead(q * 0.96, -0.28, 0.179)], t => [0.02 * (1 - t * 0.6), 0.009], 4, 4, outward), paint, 'head');
  } else for (let i = -3; i <= 3; i++) { // 이마 선을 따라 앞으로 빗어 내린 짧은 가닥
    const az = i * 0.3;
    k.add(sweep([onHead(az * 0.8, 0.82, 0.177), onHead(az, 0.55, 0.186), onHead(az, 0.43, 0.181)], t => [0.03 * (1 - t * 0.5), 0.009], 4, 3, outward), paint, 'head');
  }
};

// ---------- 소매 ----------

/** 첫불은 맨팔과 맨다리다. 그 뒤로는 넓은 천이 어깨에서 위팔로 흘러내린 짧은 소매이고, 큰길에는 소매 끝에 좁은 금빛 띠를 두른다. */
const sleeves: Part = (k, l, p) => {
  if (l.era === 0) return;
  const gilt = l.era === 2, color = gilt ? p.main : p.linen, rim = gilt ? 0.018 : 0;
  for (const q of [-1, 1]) {
    const s = sideOf(q), arm = ARM(q), bind = armBind(s), end = (a: number) => 1.2 - 0.03 * q * Math.sin(a); // 바깥쪽이 더 길다
    // 어깨 바로 아래(1.4)에 한 줄을 두어야 둥근 어깨 살이 비치지 않는다
    k.add(sheet(arm, 10, 3, (u, v) => { const a = u * TAU, j = Math.round(v * 3); return [a, j > 2 ? 1.447 : lerp(end(a) + rim, 1.4, j / 2), [0.02, 0.015, 0.011, 0.011][j]]; }, true), soft(color, 0.45), bind);
    k.add(lid(arm, 1.447, 10, true, 0.014, 0.011), color, `upperArm${s}`);
    if (gilt) k.add(sheet(arm, 10, 1, (u, v) => { const a = u * TAU; return [a, end(a) + rim * v, 0.02]; }, true), p.accent, bind);
  }
};

// ---------- 옷 ----------

/**
 * 주름진 자락. 끝단에서 h0~h1 높이의 한 줄은 무늬를 박을 자리로 따로 두고(그 아래는 edge 색 띠), 그 위는 허리까지 바탕이다.
 * 안쪽은 끝단 가까이만 어둡게 받친다. 무늬를 박을 자리를 돌려준다.
 */
function skirt(k: SkinKit, hem: (a: number) => number, base: Paint, inside: string, h0: number, h1: number, edge?: Paint): At {
  const row = (from: number, to: number): At => (u, v) => { const a = u * TAU, y = lerp(hem(a) + from, to > 0 ? hem(a) + to : 0.992, v); return [a, y, 0.012 * ease(y, 0.9, 0.99)]; };
  if (edge) k.add(sheet(SKIRT, 36, 1, row(0, h0), true), edge, SB);
  k.add(sheet(SKIRT, 36, 1, row(h0, h1), true), base, SB).add(sheet(SKIRT, 36, 4, row(h1, 0), true), base, SB);
  k.add(sheet(SKIRT, 36, 1, (u, v) => { const a = -u * TAU; return [a, hem(a) + 0.003 + v * 0.15, -0.005]; }, true), inside, SB);
  return row(h0, h1);
}

/** 왼어깨와 등을 덮고 오른어깨에서 여미는 외투가 놓이는 자리. 왼팔을 감싸도록 왼쪽으로 치우쳐 있다. */
const SHAWL = surface([[1.05, 0.275, 0.215, 0, 0.045], [1.2, 0.3, 0.215, 0, 0.045], [1.3, 0.31, 0.21, 0, 0.045], [1.4, 0.305, 0.19, 0, 0.045], [1.45, 0.255, 0.165, 0, 0.072], [1.49, 0.13, 0.105, 0, 0]]);
/** 어깨에 걸친 천의 격자 줄: 아래 끝, 가운데, 둥근 어깨를 넘는 높이(1.452), 목. 줄이 고르면 어깨가 천을 뚫고 나온다. */
const drape = (low: (a: number) => number, lift: number, a0 = 0, a1 = TAU): At => (u, v) => {
  const a = lerp(a0, a1, u), j = Math.round(v * 3), y = low(a);
  return [a, j > 2 ? 1.487 : lerp(y, Math.max(1.452, y), j / 2), lift];
};
/** 외투는 왼팔을 덮은 곳은 왼팔을, 등 쪽은 망토 뼈를, 나머지는 가슴을 따라 움직인다. */
const shawlBind: Bind = v => {
  const left = ease(v.x, 0.16, 0.3) * (0.3 + 0.5 * ease(v.y, 1.45, 1.3)), rest = 1 - left;
  const back = ease(v.z, -0.04, -0.15) * ease(v.y, 1.42, 1.3), right = ease(-v.x, 0.2, 0.31) * 0.45;
  return [['upperArmL', left], ['upperArmR', rest * (1 - back) * right], ['chest', rest * (1 - back) * (1 - right)], ...weigh(CAPE, v, rest * back)];
};

/** 첫불: 한쪽 어깨를 드러낸 거친 양털 통옷. 왼어깨에 양털 가죽을 걸치고 허리는 꼰 털실 두 줄로 묶는다. */
function fleeceWrap(k: SkinKit, l: Look, p: Pal): void {
  const wool = rough(cloth(p.linen, dark(p.linen, 0.35))), top = (a: number) => Math.min(1.478, 1.4 + 0.088 * Math.sin(a));
  // 드러난 오른어깨와 가슴 위쪽의 살
  k.add(sheet(BODY, 16, 3, (u, v) => { const a = 1.95 + u * (TAU - 0.86); return [a, lerp(top(a) - 0.02, 1.478, v), 0.004]; }), soft(l.skin, 0.3), TORSO);
  k.add(lid(BODY, 1.478, 16, true, 0.012, 0.004), l.skin, 'chest');
  k.add(sheet(BODY, 24, 6, (u, v) => { const a = u * TAU; return [a, lerp(0.985, top(a), v), 0.013]; }, true), wool, TORSO);
  k.add(sweep(Array.from({ length: 15 }, (_, i) => { const a = 2.05 + (i / 14) * (TAU - 0.96); return pt(BODY(a, top(a), 0.016)); }), () => 0.008, 4, 16), dark(p.linen, 0.22), TORSO); // 접어 감친 가장자리
  // 왼어깨에 걸친 양털 가죽. 끝이 들쭉날쭉하다
  const ragged = (a: number) => { const u = (a - 0.15) / 2.85; return lerp(1.27, 1.19, u) + 0.05 * Math.sin(u * Math.PI) + (Math.round(u * 9) % 2) * 0.03; };
  k.add(sheet(SHAWL, 9, 3, drape(ragged, 0.024, 0.15, 3)), fur(blend(p.accent, '#fff6e6', 0.45)), shawlBind);
  // 자락: 끝단 위에 물들인 두 줄, 해진 끝
  const hem = () => 0.625, zone = skirt(k, hem, wool, dark(p.linen, 0.6), 0.02, 0.09);
  k.add(inlay(SKIRT, 36, zone, STRIPES, ['#000000', p.main]), null, SB).add(band(SKIRT, 0.58, 0.625, 36, CELLS.teeth, [dark(p.linen, 0.15)], 0), null, SB);
  // 허리: 꼰 털실 두 줄과 앞에서 묶어 늘어뜨린 끝
  const twist = (flip: number) => shaded(p.main, v => 0.5 + 0.5 * flip * Math.cos(Math.atan2(v.x / 0.222, v.z / 0.16) * 12), p.accent2);
  for (const [y, flip] of [[0.998, 1], [1.021, -1]]) k.add(sweep(loop(BODY, y, 0.022, 24), () => 0.0085, 4, 24), twist(flip), TORSO);
  const knot = BODY(0.3, 1.008, 0.032);
  k.add(ball(0.017, knot.x, knot.y, knot.z, 1.1, 1, 0.8, 6), p.accent2, 'pelvis');
  for (const [a, y] of [[0.22, 0.85], [0.4, 0.88]]) k.add(sweep([pt(knot), pt(SKIRT((a + 0.3) / 2, 0.95, 0.02)), pt(SKIRT(a, y, 0.02))], () => 0.007, 4, 4), a < 0.3 ? p.main : p.accent2, SB);
}

/** 가죽 줄에 박는 놋쇠 징과 줄의 뾰족한 끝 */
const APRON: Cell = [[0, 0.16, 0.06, 0.84, 0.06, 0.84, 1, 0.16, 1], [0, 0.5, 0, 0.84, 0.06, 0.16, 0.06]];
const STUDS: Cell = [0.16, 0.38, 0.6, 0.82].map(v => [1, 0.3, v - 0.035, 0.7, v - 0.035, 0.7, v + 0.035, 0.3, v + 0.035]);
const PLATES: Cell = [[1, 0.1, 0, 0.9, 0, 0.9, 1, 0.1, 1]];

/** 돌터와 큰길: 네모난 천 두 장을 꿰맨 튜니카. 목둘레는 옆으로 긴 트임이고 허리띠 위로 천을 부풀려 접는다. */
function tunic(k: SkinKit, l: Look, p: Pal): void {
  const late = l.era === 2, color = late ? p.main : p.linen, deep = late ? p.deep : dark(color, 0.32), body = cloth(color, deep);
  const neck = (a: number) => 1.452 + 0.026 * Math.cos(a) ** 2, puff = late ? 0.022 : 0.009;
  const YS = [1.03, 1.05, 1.085, 1.14, 1.21, 1.29, 1.37], OUT = [0.25, 1, 0.85, 0.3, 0, 0, 0];
  k.add(sheet(BODY, 24, 7, (u, v) => { const a = u * TAU, j = Math.round(v * 7); return j < 7 ? [a, YS[j], 0.012 + puff * OUT[j]] : [a, neck(a), 0.012]; }, true), body, TORSO);
  k.add(lid(BODY, 1.45, 14, true, 0.02, 0.004), l.skin, 'chest');
  if (late) { // 자락 끝의 좁은 금빛 띠와 네모로 꺾여 이어지는 무늬
    const zone = skirt(k, () => 0.57, body, dark(deep, 0.3), 0.016, 0.075, p.accent);
    k.add(inlay(SKIRT, 36, zone, MEANDER, ['#000000', p.accent], 2), null, SB);
  } else { // 앞이 조금 높은 자락과 붉은 두 줄 띠
    const zone = skirt(k, a => 0.58 + 0.01 * (1 + Math.cos(a)), body, dark(deep, 0.3), 0.012, 0.07);
    k.add(inlay(SKIRT, 36, zone, STRIPES, ['#000000', p.main]), null, SB);
  }
  // 허리띠: 돌터는 네모 청동판 셋, 큰길은 놋쇠판을 두르고 앞에 징 박은 가죽 줄 넷을 늘어뜨린다
  k.add(sheet(BODY, 24, 1, (u, v) => [u * TAU, 0.984 + 0.05 * v, 0.02], true), soft(p.hide, 0.35), TORSO);
  if (late) {
    k.add(band(BODY, 0.991, 1.027, 16, PLATES, ['#000000', p.accent], 0.0235), null, TORSO, METAL);
    mount(k, BODY, 0, 1.009, 0.026, () => k.add(facet(new THREE.BoxGeometry(0.046, 0.052, 0.012)), p.gold, 'pelvis', METAL));
    k.add(band(SKIRT, 0.765, 0.988, 4, APRON, [p.hide], 0.014, -0.2, 0.2), null, SB).add(band(SKIRT, 0.765, 0.988, 4, STUDS, ['#000000', p.accent], 0.018, -0.2, 0.2), null, SB, METAL);
    // 붉은 목수건: 목에 두르고 앞에서 매듭지어 끝을 짧게 내린다
    k.add(sweep(loop(BODY, a => 1.468 - 0.022 * Math.cos(a), 0.018, 18), () => [0.034, 0.015], 6, 18, radial), soft(p.scarf, 0.5), TORSO);
    const knot = BODY(0, 1.44, 0.036);
    k.add(ball(0.026, knot.x, knot.y, knot.z, 1.15, 0.8, 0.7, 6), dark(p.scarf, 0.18), 'chest');
    for (const q of [-1, 1]) k.add(sweep([pt(knot), pt(BODY(q * 0.14, 1.405, 0.03)), pt(BODY(q * 0.2, 1.36, 0.022))], t => [0.02 - t * 0.008, 0.005], 4, 4, radial), soft(p.scarf, 0.4), TORSO);
  } else {
    for (const a of [-0.3, 0, 0.3]) mount(k, BODY, a, 1.009, 0.024, () => k.add(facet(new THREE.BoxGeometry(0.04, 0.04, 0.01)), p.accent, 'pelvis', METAL));
    if (!l.cloak && l.job !== 'gatherer') shawl(k, p, soft(p.main, 0.5), SHORT);
  }
}

/** 짧은 외투의 아래 끝: 오른어깨의 고리에서 가슴을 비껴 내려가 왼팔과 등을 덮는다. 오른팔 쪽은 목 가까이의 좁은 띠만 남는다. */
const SHORT = around([[0, 1.33], [0.9, 1.215], [1.6, 1.2], [2.3, 1.11], [3.14, 1.08], [3.75, 1.1], [4.05, 1.2], [4.35, 1.44], [5.2, 1.44], [5.5, 1.4]]);
/** 오른어깨에서 둥근 고리로 여민 외투의 어깨 부분 */
function shawl(k: SkinKit, p: Pal, paint: Paint, low: (a: number) => number): void {
  k.add(sheet(SHAWL, 24, 3, drape(low, 0.016), true), paint, shawlBind);
  mount(k, SHAWL, 5.5, 1.425, 0.024, () => k.add(new THREE.TorusGeometry(0.024, 0.0065, 4, 10), p.metal2, 'chest', p.shiny).add(facet(new THREE.BoxGeometry(0.07, 0.008, 0.008)), p.metal2, 'chest', p.shiny), 0.7);
}

const clothes: Part = (k, l, p) => { if (l.era === 0) fleeceWrap(k, l, p); else tunic(k, l, p); };

export const rome: CivLook = {
  name: '로마',
  tones: [
    { main: '#8f5c4a', accent: '#d9c9a3', accent2: '#6d4a35', linen: '#cbb892', hide: '#a07a54' },
    { main: '#a8282c', accent: '#c98a48', accent2: '#e6dac0', linen: '#e6dac0', hide: '#8b6443' },
    { main: '#a8282c', accent: '#d9ab4a', accent2: '#f1e8d4', linen: '#efe5cf', hide: '#5a3524', scarf: '#7d1f22' },
  ],
  skins: ['#e6b48c', '#d79e74', '#c08660', '#a66f4d'],
  hairs: ['#33241d', '#5a3a26', '#211c1e', '#7b4f2e'],
  hem: [0.6, 0.58, 0.57],
  cell: era => (era === 2 ? MEANDER : STRIPES),
  hair, sleeves, clothes,
};
