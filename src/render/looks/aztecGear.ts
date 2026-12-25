import * as THREE from 'three';
import { emblem } from '../emblem';
import { ARM, BODY, dark, fur, HELM, LEG, mantleBind, pt, radial, REED, sideOf, soft, STRAW } from '../heroForm';
import { armBind, blend, CAPE, legBind, METAL, shaded, TORSO, type Bind, type SkinKit } from '../rig';
import { band, ease, lerp, lid, shell, surface, sweep, TAU, type Cell, type Surface } from '../sculpt';
import { CAPELET, COPPER, DOWN, EAGLE, fringe, grid, HIP, LOCKS, LOZENGE, MILD_JADE, MILD_QUILT, MILD_RED, nub, plume, QUETZAL, QUILL, QUILLS, QUILT, RED, ribbon, ring, slope, sym, tame, tape, weigh, WRAP, YELLOW, type At } from './aztecKit';
import type { Part } from './types';

// 아즈텍의 장비: 풀 머리띠와 누빈 투구, 독수리 투구, 풀 멍석과 누빈 무명 갑옷, 깃털 옷, 겉옷.
// 쇠붙이를 거의 쓰지 않는다. 단단한 것은 나무와 누빈 천이고, 높은 등급은 깃털로 드러낸다.
// 넓은 면은 순한 색으로 칠하고, 진한 노랑과 빨강은 깃털 띠 한두 줄과 테에만 쓴다(모델 모습 기준 4절).

/** 코요테 가죽의 털빛: 바탕, 등줄기, 가장자리 */
const COYOTE = '#a8937a', COYOTE_BACK = '#5e5148', COYOTE_EDGE = '#e9dfca';
/** 누빔의 바느질 골, 누빈 망토의 바탕과 도톰한 자리 */
const STITCH = blend(QUILT, '#7d6a4c', 0.5), PADDED = tame(blend(QUILT, '#a8854e', 0.5)), PUFF = MILD_QUILT;
/** 깃털 옷과 깃털 망토의 깃: 옅은 비취색과 깃 아래로 비치는 짙은 바탕, 벽돌빛 붉은 깃의 밝은 쪽, 독수리 깃의 갈색 */
const PALE = blend(MILD_JADE, '#d8f3e6', 0.3), DEEP = dark(MILD_JADE, 0.18), EMBER = blend(MILD_RED, '#e0a070', 0.3), BROWN = tame(EAGLE);
/** 투구는 머리카락 자리보다 이만큼 밖에 놓인다. 뒤로 늘어진 머리가 투구를 뚫지 않는다. */
const HELMET = 0.006;
/** 둥근 투구의 아랫단: 이마에서 귀를 덮고 뒷목까지 내려간다 */
const RIM = sym([[0, 1.792], [0.6, 1.776], [1.1, 1.735], [1.55, 1.69], [1.95, 1.63], [2.4, 1.605], [Math.PI, 1.6]]);
/** 독수리 투구의 아랫단: 얼굴 둘레만 열고 볼과 뒷목을 덮는다 */
const BEAK_RIM = sym([[0, 1.8], [0.55, 1.79], [0.8, 1.745], [1.04, 1.61], [Math.PI, 1.6]]);
/** 머리 한가운데에서 바깥을 보는 방향 */
const off = (v: THREE.Vector3) => new THREE.Vector3(v.x, v.y - 1.66, v.z).normalize();
/** 몸통에서 엉덩이로 이어지는 자리. 허리 아래로 내려오는 갑옷 자락에 쓴다. */
const TRUNK: Surface = (a, y, lift) => (y >= 0.99 ? BODY : HIP)(a, y, lift);
/** 등 뒤로 늘어지는 망토의 자리. 공통 망토와 같은 자리지만 주름이 없어 누빔과 깃털 줄이 반듯하게 놓인다. */
const BACK = surface([[0.4, 0.44, 0.37], [0.55, 0.41, 0.345], [0.8, 0.365, 0.305], [1.1, 0.305, 0.24], [1.3, 0.272, 0.203], [1.44, 0.21, 0.152], [1.49, 0.13, 0.11]]);
/** 두 색 깃이 번갈아 놓인 줄 */
const MIXED: Cell = [[1, ...QUILLS[0].slice(1)], [2, ...QUILLS[1].slice(1)]];

/**
 * 깃털을 층층이 덮은 줄들. 아래에서 위로 쌓고, 윗줄이 아랫줄의 뿌리를 덮는다. 줄마다 반 칸씩 엇갈린다.
 * 한 바퀴를 다 돌지 않으면 엇갈린 줄은 깃을 하나 덜 놓아 양 끝을 맞춘다. tone은 줄의 색이다.
 */
function plumage(k: SkinKit, s: Surface, y0: number, y1: number, n: number, per: number, tone: (i: number) => string, lift: number, bind: Bind, a0 = 0, a1 = TAU): void {
  const h = (y1 - y0) / n, half = (a1 - a0) / per / 2, full = Math.abs(a1 - a0 - TAU) < 1e-6;
  for (let i = 0; i < n; i++) {
    const odd = i % 2;
    k.add(band(s, y0 + i * h - h * 0.3, y0 + (i + 1) * h, full ? per : per - odd, QUILL, ['#000000', tone(i)], lift + i * 0.0008, a0 + odd * half, full ? a1 + odd * half : a1 - odd * half), null, bind);
  }
}

/** 머리 장비: 엮은 풀 머리띠와 깃 하나, 누빈 천을 씌운 둥근 나무 투구, 부리를 벌린 독수리 투구 */
export const hat: Part = (k, l) => {
  if (l.head === 1) { // 풀을 엮은 머리띠와 왼쪽 귀 뒤에 꽂은 독수리 깃 하나
    const weave = shaded(STRAW, v => 0.5 - 0.5 * Math.cos(Math.atan2(v.x / 0.185, (v.z + 0.0145) / 0.197) * 12 + (v.y - 1.786) * 180), REED), root = LOCKS(2.35, 1.79, 0.014);
    k.add(ribbon(LOCKS, ring(-Math.PI, Math.PI, 1.786, 24), 0.017, 0.009, 1), weave, 'head');
    k.add(plume([pt(root), [root.x + 0.02, root.y + 0.1, root.z - 0.03], [root.x + 0.035, root.y + 0.2, root.z - 0.09]], 0.024, new THREE.Vector3(0.6, 0.1, 0.75), DOWN, EAGLE), null, 'head');
    return;
  }
  const eagle = l.head === 3, rim = eagle ? BEAK_RIM : RIM;
  const dome: At = (u, v) => { const a = u * TAU; return [a, lerp(1.915, rim(a), v ** 1.15), HELMET]; };
  if (!eagle) { // 누빈 천을 조각조각 이어 씌운 둥근 나무 투구. 앞이마에 청동 테를 대고, 뒤로 깃 다섯을 부채처럼 폈다.
    const seam = dark(MILD_JADE, 0.2), root = HELM(Math.PI, 1.845, HELMET);
    k.add(grid(HELM, 24, 6, dome, true, i => (i % 2 ? MILD_JADE : seam)), null, 'head').add(lid(HELM, 1.915, 24, true, 0.012, HELMET), MILD_JADE, 'head');
    k.add(nub(0.022, { x: 0, y: 1.93, z: -0.0145 }, 1, 0.6, 1), COPPER, 'head', METAL);
    k.add(ribbon(HELM, ring(-1.2, 1.2, a => RIM(a) + 0.017, 10), 0.015, HELMET + 0.006, 1), COPPER, 'head', METAL); // 앞이마의 청동 테
    k.add(ribbon(HELM, ring(1.2, TAU - 1.2, a => RIM(a) + 0.011, 12), 0.009, HELMET + 0.005, 1), MILD_QUILT, 'head'); // 아랫단에 댄 누빈 천
    for (let i = -2; i <= 2; i++) {
      const f = i * 0.4, x = Math.sin(f), up = Math.cos(f) * 0.72, back = Math.cos(f) * 0.69;
      k.add(plume([pt(root), [root.x + x * 0.1, root.y + up * 0.1, root.z - back * 0.1 - 0.01], [root.x + x * 0.22, root.y + up * 0.22, root.z - back * 0.22 - 0.035]], 0.026, new THREE.Vector3(0, 0.69, 0.72), DOWN, RED), null, 'head');
    }
    k.add(nub(0.017, root, 1.2, 1, 0.7), RED, 'head');
    k.add(tape([[0.178, 1.69, 0.012], [0.118, 1.6, 0.076], [0, 1.537, 0.104], [-0.118, 1.6, 0.076], [-0.178, 1.69, 0.012]], 0.006, off, 8), MILD_QUILT, 'head'); // 턱끈
    return;
  }
  // 독수리 투구: 벌린 부리 사이로 얼굴이 다 보인다. 갈색 바탕에 흰 깃과 옅은 갈색 깃을 층층이 덮었다.
  const beak = shaded(YELLOW, v => ease(v.z, 0.19, 0.29) * 0.5, '#a8701f'), tan = blend(BROWN, DOWN, 0.4);
  k.add(grid(HELM, 24, 7, dome, true), soft(BROWN, 0.45), 'head').add(lid(HELM, 1.915, 24, true, 0.012, HELMET), BROWN, 'head');
  plumage(k, HELM, 1.62, 1.8, 4, 12, i => (i % 2 ? tan : DOWN), HELMET + 0.005, 'head', 1.1, TAU - 1.1);
  k.add(ribbon(HELM, ring(-Math.PI / 3, Math.PI / 3, a => BEAK_RIM(a) + 0.01, 8), 0.01, HELMET + 0.004, 1), YELLOW, 'head'); // 얼굴 둘레에 보이는 부리 안쪽
  k.add(sweep([[0, 1.845, 0.06], [0, 1.847, 0.17], [0, 1.828, 0.262], [0, 1.79, 0.3]], t => [0.095 * (1 - t) ** 0.7 + 0.008, 0.04 * (1 - t) ** 0.8 + 0.006], 6, 6, new THREE.Vector3(0, 1, 0.3)), beak, 'head'); // 이마 위로 내민 윗부리. 뿌리는 투구 안에 묻힌다.
  k.add(sweep([[0, 1.512, 0.085], [0, 1.508, 0.15], [0, 1.52, 0.205]], t => [0.052 * (1 - t) ** 0.75 + 0.006, 0.013 * (1 - t) + 0.005], 6, 4, new THREE.Vector3(0, 1, 0)), beak, 'head'); // 턱 아래의 아랫부리
  for (const q of [-1, 1]) {
    const eye = HELM(q * 0.92, 1.822, HELMET + 0.004), pupil = HELM(q * 0.92, 1.822, HELMET + 0.021);
    k.add(tape([pt(HELM((q * Math.PI) / 3, 1.618, HELMET)), [q * 0.105, 1.545, 0.095], [q * 0.05, 1.515, 0.14]], t => 0.018 - 0.007 * t, off, 4), YELLOW, 'head'); // 볼에서 아랫부리로 이어지는 옆선
    k.add(nub(0.019, eye), YELLOW, 'head').add(new THREE.OctahedronGeometry(0.009).translate(pupil.x, pupil.y, pupil.z), '#1b1512', 'head');
  }
  // 뒤로 늘어진 초록 긴 깃 일곱. 머리를 조금 늦게 따라온다.
  const sway: Bind = v => { const w = ease(v.y, 1.72, 1.5) * 0.75; return [['head', 1 - w], ['tail0', w * 0.6], ['tail1', w * 0.4]]; };
  for (let i = -3; i <= 3; i++) {
    const root = HELM(Math.PI + i * 0.15, 1.76 - Math.abs(i) * 0.008, HELMET + 0.004);
    k.add(plume([pt(root), [root.x * 1.5, root.y - 0.07, root.z - 0.12], [root.x * 2.4, root.y - 0.2, root.z - 0.27]], 0.028, new THREE.Vector3(i * 0.22, 0.75, -0.66), QUETZAL, blend(QUETZAL, '#17604d', 0.6), 4), null, sway); // 바깥 깃일수록 옆으로 돌아 옆에서도 넓게 보인다
  }
};

/** 몸 장비: 풀을 엮어 두른 몸 가리개, 누빈 무명 갑옷, 그 위에 깃털을 붙인 한 벌 옷 */
export const armor: Part = (k, l) => {
  if (l.body === 1) { // 가로로 엮은 풀 멍석을 가슴에 두르고 어깨에 끈을 걸었다. 아래로 풀 끝이 늘어진다.
    const low = 1.07, top = 1.375, lift = 0.02, twine = '#8a7340';
    k.add(grid(BODY, 24, 5, (u, v) => [u * TAU, lerp(top, low, v), lift], true, (_i, j) => (j % 2 ? REED : STRAW)), null, TORSO);
    for (const y of [low, top]) k.add(shell(BODY, y - 0.011, y + 0.011, 24, 1, { lift: lift + 0.004 }), REED, TORSO);
    k.add(fringe(BODY, 24, u => [u * TAU, low - 0.009, lift], 0.034, i => (i % 2 ? STRAW : REED)), null, TORSO);
    for (const a of [0.5, -0.5, Math.PI - 0.5, Math.PI + 0.5]) k.add(tape([low, (low + top) / 2, top].map(y => pt(BODY(a, y, lift + 0.006))), 0.006, radial, 4), twine, TORSO);
    for (const q of [-1, 1]) k.add(tape([pt(BODY(q * 0.5, top, lift + 0.006)), pt(BODY(q * 0.72, 1.44, 0.016)), pt(BODY(q * 1.5, 1.482, 0.014)), pt(BODY(q * (Math.PI - 0.72), 1.44, 0.016)), pt(BODY(q * (Math.PI - 0.5), top, lift + 0.006))], 0.008, slope, 8), twine, TORSO);
    return;
  }
  const trim = soft(RED, 0.4);
  if (l.body === 2) { // 누빈 무명 갑옷: 소매가 없고 도톰하다. 세로 누빔 줄마다 골이 패고, 목과 자락에 붉은 테를 둘렀다.
    const ys = [1.478, 1.452, 1.39, 1.3, 1.2, 1.1, 0.99, 0.92, 0.85, 0.78], cols = 32;
    k.add(grid(TRUNK, cols, 9, (u, v) => { const j = Math.round(v * 9); return [u * TAU, ys[j], j ? 0.025 + (Math.round(u * cols) % 2) * 0.005 : 0.004]; }, true, i => (i % 2 ? MILD_QUILT : STITCH)), null, WRAP);
    k.add(grid(BODY, cols, 1, (u, v) => [u * TAU, lerp(1.481, 1.448, v), v ? 0.034 : 0.007], true), trim, TORSO);
    k.add(grid(HIP, cols, 1, (u, v) => [u * TAU, lerp(0.816, 0.776, v), 0.034], true), trim, WRAP);
    return;
  }
  // 깃털 옷: 누빈 갑옷 위에 입어 팔과 다리까지 덮는다. 순한 비취색 바탕에 노랑, 벽돌빛, 흰색 깃털 띠를 가슴에서 허리까지 둘렀다.
  const base = soft(DEEP, 0.45), tone = (i: number) => (i % 2 ? MILD_JADE : PALE), lift = 0.024;
  /** 팔다리의 바탕: 켜켜이 겹친 잔깃처럼 단마다 밝기가 조금 다르다. y0은 첫 단의 높이, h는 단의 높이 */
  const layered = (y0: number, h: number) => shaded(DEEP, (v, n) => ease(n.y, 0.2, -0.9) * 0.45 + (Math.round((v.y - y0) / h) % 2) * 0.2);
  const ys = [1.478, 1.452, 1.39, 1.3, 1.2, 1.1, 1.04, 0.985];
  k.add(grid(BODY, 24, 7, (u, v) => { const j = Math.round(v * 7); return [u * TAU, ys[j], j ? lift : 0.004]; }, true), base, TORSO);
  k.add(grid(BODY, 24, 1, (u, v) => [u * TAU, lerp(1.481, 1.448, v), v ? lift + 0.008 : 0.007], true), YELLOW, TORSO); // 목둘레
  plumage(k, BODY, 1.375, 1.445, 1, 12, () => PALE, lift + 0.004, TORSO);
  [YELLOW, MILD_RED, DOWN].forEach((c, i) => { // 깃털 띠 셋. 진한 색은 맨 위의 노랑 한 줄뿐이다.
    const y = 1.33 - i * 0.12;
    k.add(band(BODY, y - 0.04, y + 0.032, 12, QUILLS, ['#000000', c], lift + 0.008), null, TORSO);
    k.add(shell(BODY, y + 0.026, y + 0.042, 24, 1, { lift: lift + 0.011 }), tame(dark(c, 0.3), 0.52, 0.85, 0.3), TORSO);
  });
  // 소매와 바짓가랑이는 살과 같은 높이에서 단을 나눠, 팔다리를 굽혀도 살이 비치지 않는다
  const cuff = 0.875 + 0.57 / 11, ankle = 0.06 + (0.93 / 12) * 2;
  for (const q of [-1, 1]) {
    const s = sideOf(q), arm = ARM(q), leg = LEG(q), ab = armBind(s), lb = legBind(s);
    k.add(shell(arm, cuff, 1.445, 10, 10, { lift: 0.012 }), layered(cuff, (1.445 - cuff) / 10), ab).add(lid(arm, 1.445, 10, true, 0.014, 0.012), DEEP, `upperArm${s}`);
    k.add(shell(leg, ankle, 0.99, 10, 10, { lift: 0.012 }), layered(ankle, (0.99 - ankle) / 10), lb);
    plumage(k, arm, 1.17, 1.41, 2, 10, tone, 0.018, ab);
    plumage(k, arm, 0.945, 1.05, 1, 10, () => PALE, 0.018, ab);
    plumage(k, leg, 0.6, 0.9, 2, 10, tone, 0.018, lb);
    plumage(k, leg, 0.25, 0.39, 1, 10, () => PALE, 0.018, lb);
    k.add(fringe(arm, 10, u => [u * TAU, cuff + 0.004, 0.013], 0.03), YELLOW, ab).add(fringe(leg, 10, u => [u * TAU, ankle + 0.004, 0.013], 0.03), YELLOW, lb);
  }
};

/** 겉옷: 털이 밖으로 난 코요테 가죽, 마름모로 누빈 두꺼운 무명 망토, 비취색에서 붉은색으로 바뀌는 긴 깃털 망토. 바구니를 진 채집가는 어깨만 덮는다. */
export const cloak: Part = (k, l) => {
  const pack = l.job === 'gatherer', over = l.body ? 0.014 : 0, trim = soft(RED, 0.4);
  if (l.cloak === 1) { // 두 어깨를 덮고 등으로 늘어진 가죽. 앞발을 목 앞에서 묶었고 등 가운데로 꼬리가 내려온다.
    const low = sym([[0, 1.43], [0.45, 1.36], [0.9, 1.29], [Math.PI / 2, 1.28], [2.3, pack ? 1.31 : 1.2], [2.75, pack ? 1.36 : 1.08], [Math.PI, pack ? 1.37 : 1.02]]);
    const fore = l.body ? 0.012 : 0.034, rear = l.body ? 0.012 : 0.03; // 앞섶과 등자락을 몸 쪽으로 당기는 깊이. 갑옷 위에서는 덜 당긴다.
    const lift = (a: number, y: number) => 0.012 + over - fore * ease(Math.cos(a), 0.55, 0.95) - rear * ease(y, 1.3, 1.1) * ease(Math.cos(a), -0.5, -0.9);
    const at: At = (u, v) => { const a = lerp(0.08, TAU - 0.08, u), y = lerp(1.492, low(a), v ** 1.4); return [a, y, lift(a, y)]; };
    const pelt = shaded(COYOTE, v => 0.28 + 0.3 * Math.sin(v.x * 140 + v.y * 90) * Math.sin(v.z * 120 - v.y * 60) + (v.z < -0.05 ? 0.55 * Math.exp(-((v.x / 0.06) ** 2)) : 0), COYOTE_BACK);
    const hang: Bind = v => { const w = ease(v.y, 1.3, 1.16) * ease(v.z, 0, -0.1); return [...weigh(mantleBind, v, 1 - w), ...weigh(CAPE, v, w)]; };
    k.add(grid(CAPELET, 24, 6, at), pelt, hang).add(fringe(CAPELET, 24, u => { const [a, y, d] = at(u, 1); return [a, y + 0.004, d]; }, 0.035), fur(COYOTE_EDGE), hang);
    const knot = CAPELET(0, 1.447, lift(0, 1.447) + 0.006);
    k.add(nub(0.016, knot, 1.3, 1, 0.8), COYOTE_BACK, 'chest');
    for (const q of [-1, 1]) k.add(tape([pt(knot), pt(BODY(q * 0.09, 1.395, 0.022 + over * 1.5)), pt(BODY(q * 0.13, 1.335, 0.018 + over * 1.5))], t => 0.014 - 0.006 * t, radial, 4), fur(COYOTE), 'chest'); // 앞발
    if (!pack) { // 꼬리
      const end = CAPELET(Math.PI, 1.04, lift(Math.PI, 1.04));
      k.add(sweep([[0, 1.05, end.z - 0.004], [0, 0.95, end.z - 0.02], [0, 0.84, end.z - 0.026], [0, 0.76, end.z - 0.012]], t => 0.012 + 0.02 * Math.sin(Math.min(1, t * 1.2) * Math.PI) ** 0.7, 5, 6), fur(COYOTE), CAPE);
    }
    return;
  }
  // 등 뒤로만 늘어져 두 팔이 망토 밖에 있다
  const long = l.cloak === 3, low = pack ? 1.37 : long ? 0.45 : 0.8, a0 = Math.PI / 2 + 0.55, a1 = Math.PI * 1.5 - 0.55, wide = a1 - a0;
  const span: At = (u, v) => [lerp(a0, a1, u), lerp(1.46, low, v), over], tied = BODY(0, 1.375, 0.036 + over);
  if (long) { // 깃털을 층층이 붙인 긴 망토. 위는 순한 비취색, 아래는 벽돌빛이고, 그 사이의 한 줄에만 진한 노랑과 빨강 깃이 섞인다. 등에는 노란 깃으로 놓은 문양 하나.
    const rows = pack ? 1 : 10, h = (1.44 - low) / rows;
    k.add(grid(BACK, 16, pack ? 1 : 9, span), shaded(dark(MILD_JADE, 0.35), v => ease(v.y, 0.9, 0.72), dark(MILD_RED, 0.3)), CAPE);
    for (let i = 0; i < rows; i++) {
      const tones = pack || i > 3 ? [i % 2 ? MILD_JADE : PALE] : i === 3 ? [YELLOW, RED] : [i % 2 ? MILD_RED : EMBER], shift = ((i % 2) - 0.5) * (wide / 32);
      k.add(band(BACK, low + i * h - h * 0.3, low + (i + 1) * h, 8, tones.length > 1 ? MIXED : QUILLS, ['#000000', ...tones], over + 0.004 + i * 0.0007, a0 + shift, a1 + shift), null, CAPE);
    }
    if (!pack) k.add(emblem(l.faction, (x, y) => BACK(Math.PI + x * 0.3, 1.03 + y * 0.125, over + 0.014)), YELLOW, CAPE); // 깃으로 놓은 무늬라 쇠붙이처럼 번쩍이지 않는다
    k.add(fringe(BODY, 16, u => { const a = lerp(-1.9, 1.9, u); return [a, 1.462 - 0.022 * Math.cos(a), 0.03 + over]; }, 0.05, i => (i % 2 ? YELLOW : DOWN)), null, TORSO); // 목 앞에 두른 짧은 깃
  } else { // 솜을 두고 마름모로 누빈 두꺼운 망토. 가장자리에 붉은 선을 둘렀다.
    const rows = pack ? 0 : 5, h = (1.41 - 0.85) / 5, cell = (wide - 0.1) / 6;
    k.add(grid(BACK, 16, pack ? 1 : 7, span), soft(PADDED, 0.4), CAPE);
    for (let i = 0; i < rows; i++) {
      const odd = i % 2;
      k.add(band(BACK, 0.85 + i * h, 0.85 + (i + 1) * h, 6 - odd, LOZENGE, ['#000000', PUFF], over + 0.004, a0 + 0.05 + (odd * cell) / 2, a1 - 0.05 - (odd * cell) / 2), null, CAPE);
    }
    k.add(grid(BACK, 16, 1, (u, v) => [lerp(a0, a1, u), low + 0.04 * v, over + 0.005]), trim, CAPE);
    if (!pack) for (const a of [a0, a1 - 0.1]) k.add(grid(BACK, 1, 7, (u, v) => [a + u * 0.1, lerp(1.45, low, v), over + 0.005]), trim, CAPE);
  }
  // 어깨를 넘어와 가슴 앞에서 묶은 두 끝
  for (const q of [-1, 1]) k.add(tape([pt(BACK(Math.PI - q * (Math.PI / 2 - 0.55), 1.452, over)), pt(BODY(q * 1.5, 1.472, 0.026 + over)), pt(BODY(q * 0.62, 1.435, 0.03 + over)), pt(tied)], t => 0.024 - 0.012 * t, slope, 9), long ? MILD_JADE : soft(PADDED, 0.4), TORSO);
  k.add(nub(0.02, tied, 1.3, 1, 0.8), long ? YELLOW : trim, 'chest');
};
