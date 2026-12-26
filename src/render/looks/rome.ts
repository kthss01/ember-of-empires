import * as THREE from 'three';
import { hairPaint, onFace, onHead, outward, scalp, type Look, type Pal } from '../heroBody';
import { ARM, BODY, cloth, dark, loop, pt, radial, SB, sideOf, SKIRT, soft } from '../heroForm';
import { armBind, blend, METAL, shaded, TORSO, type Bind, type Paint, type SkinKit } from '../rig';
import { ball, band, CELLS, ease, facet, lerp, lid, surface, sweep, TAU, type Cell } from '../sculpt';
import { shield, tool } from './romeArms';
import { armor, cloak, drape, fleece, hat, pin, ringPin, shawl, SHAWL, SHORT, shoes } from './romeGear';
import { job } from './romeJobs';
import { LATE, LATE_TONES, STYLE } from './romeLate';
import { inlay, MADDER, MEANDER, mount, rough, sheet, streak, STRIPES, tape, type At } from './romeKit';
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
    const helm = l.head > 1, top = helm ? 1.7 : l.head ? 1.765 : 1.795, s = MANE(helm); // 맨머리에도 직업의 머리띠가 있어 그 아래에서 시작한다
    // 아래로 갈수록 머리의 움직임을 늦게 따라온다
    const sway: Bind = v => { const t = ease(v.y, 1.63, 1.5) * (0.3 + 0.7 * ease(v.z, 0.06, -0.12)); return [['head', 1 - t], ['tail0', t]]; };
    k.add(sheet(s, 14, 4, (u, v) => { const a = lerp(1.12, TAU - 1.12, u); return [a, lerp(1.47 + 0.02 * Math.sin(a * 7) + 0.02 * Math.sin(a) ** 2, top, v), 0]; }), paint, sway);
    if (!helm) for (const q of [-1, 1]) // 귀 앞으로 흘러내린 가닥
      k.add(sweep([onHead(q * 0.98, 0.2, 0.184), onHead(q * 1.04, -0.32, 0.187), onHead(q * 0.98, -0.9, 0.178)], t => [0.03 * (1 - t * 0.6), 0.012 * (1 - t * 0.5)], 6, 6, outward), paint, 'head');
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

/** 첫불은 맨팔과 맨다리다. 그 뒤로는 넓은 천이 어깨에서 위팔로 흘러내린 짧은 소매이고, 돌터에는 소매 끝 가까이에 붉은 줄을, 큰길에는 소매 끝에 좁은 금빛 띠를 두른다. */
const sleeves: Part = (k, l, p) => {
  if (l.era === 0) return;
  const gilt = l.era === 2, color = gilt ? MADDER : p.linen, rim = gilt ? 0.018 : 0;
  for (const q of [-1, 1]) {
    const s = sideOf(q), arm = ARM(q), bind = armBind(s), end = (a: number) => 1.2 - 0.03 * q * Math.sin(a); // 바깥쪽이 더 길다
    // 어깨 바로 아래(1.4)에 한 줄을 두어야 둥근 어깨 살이 비치지 않는다
    // 판갑옷 밑에서는 어깨판에 덮이는 어깨 위쪽을 만들지 않고, 띠 밑의 소매도 팔에 붙인다. 팔을 뒤로 당겨도 소매가 어깨판을 뚫지 않는다
    const plated = l.body === 3, rows = plated ? 2 : 3;
    k.add(sheet(arm, 10, rows, (u, v) => { const a = u * TAU, j = Math.round(v * rows); return [a, j > 2 ? 1.447 : lerp(end(a) + rim, 1.4, j / 2), [0.02, plated ? 0.012 : 0.015, plated ? 0.004 : 0.011, 0.011][j]]; }, true), soft(color, 0.45), bind);
    if (!plated) k.add(lid(arm, 1.447, 10, true, 0.014, 0.011), color, `upperArm${s}`);
    if (gilt) k.add(sheet(arm, 10, 1, (u, v) => { const a = u * TAU; return [a, end(a) + rim * v, 0.02]; }, true), p.accent, bind);
    else k.add(sheet(arm, 10, 1, (u, v) => { const a = u * TAU; return [a, end(a) + 0.014 + 0.013 * v, 0.0214 - 0.0007 * v]; }, true), p.main, bind);
  }
};

// ---------- 옷 ----------

/** 자락에서 허리까지의 바탕을 나눈 줄 수 */
const FALL = 4;
/**
 * 주름진 자락. 끝단에서 h0~h1 높이의 한 줄은 무늬를 박을 자리로 따로 두고(그 아래는 edge 색 띠), 그 위는 허리까지 바탕이다.
 * 안쪽은 끝단 가까이만 어둡게 받친다. 무늬를 박을 자리와, 그 위 바탕(FALL줄)의 자리를 돌려준다.
 */
function skirt(k: SkinKit, hem: (a: number) => number, base: Paint, inside: string, h0: number, h1: number, edge?: Paint): [zone: At, fall: At] {
  const row = (from: number, to: number): At => (u, v) => { const a = u * TAU, y = lerp(hem(a) + from, to > 0 ? hem(a) + to : 0.992, v); return [a, y, 0.012 * ease(y, 0.9, 0.99)]; };
  if (edge) k.add(sheet(SKIRT, 36, 1, row(0, h0), true), edge, SB);
  k.add(sheet(SKIRT, 36, 1, row(h0, h1), true), base, SB).add(sheet(SKIRT, 36, FALL, row(h1, 0), true), base, SB);
  k.add(sheet(SKIRT, 36, 1, (u, v) => { const a = -u * TAU; return [a, hem(a) + 0.003 + v * 0.15, -0.005]; }, true), inside, SB);
  return [row(h0, h1), row(h1, 0)];
}

/** 첫불: 한쪽 어깨를 드러낸 거친 양털 통옷. 왼어깨에 양털 가죽을 걸치고 허리는 꼰 털실 두 줄로 묶는다. */
function fleeceWrap(k: SkinKit, l: Look, p: Pal): void {
  const wool = rough(cloth(p.linen, dark(p.linen, 0.35))), top = (a: number) => Math.min(1.478, 1.4 + 0.088 * Math.sin(a));
  // 드러난 오른어깨와 가슴 위쪽의 살
  k.add(sheet(BODY, 16, 3, (u, v) => { const a = 1.95 + u * (TAU - 0.86); return [a, lerp(top(a) - 0.02, 1.478, v), 0.004]; }), soft(l.skin, 0.3), TORSO);
  k.add(lid(BODY, 1.478, 16, true, 0.012, 0.004), l.skin, 'chest');
  k.add(sheet(BODY, 24, 6, (u, v) => { const a = u * TAU; return [a, lerp(0.985, top(a), v), 0.013]; }, true), wool, TORSO);
  k.add(sweep(Array.from({ length: 15 }, (_, i) => { const a = 2.05 + (i / 14) * (TAU - 0.96); return pt(BODY(a, top(a), 0.016)); }), () => 0.008, 4, 16), dark(p.linen, 0.22), TORSO); // 접어 감친 가장자리
  // 왼어깨에 걸친 양털 가죽. 끝이 들쭉날쭉하다. 몸 장비나 겉옷을 걸치면 벗는다
  const ragged = (a: number) => { const u = (a - 0.15) / 2.85; return lerp(1.27, 1.19, u) + 0.05 * Math.sin(u * Math.PI) + (Math.round(u * 9) % 2) * 0.03; };
  if (!l.body && !l.cloak) fleece(k, SHAWL, 9, drape(ragged, 0.024, 0.15, 3), p.accent, false);
  // 통옷은 오른팔 뒤에서 여민다: 맞닿은 두 끝과 엇갈려 얽은 가죽끈
  const shut = -2.2, cord = dark(p.accent2, 0.1), up = new THREE.Vector3(0, 0.0045, 0);
  k.add(tape([1.05, 1.14, 1.23, 1.315].map(y => BODY(shut, y, 0.0142)), new THREE.Vector3(0.0035 * Math.cos(shut), 0, -0.0035 * Math.sin(shut))), dark(p.linen, 0.5), TORSO);
  for (const y of [1.085, 1.145, 1.205, 1.265]) for (const q of [-1, 1]) k.add(tape([BODY(shut - 0.1, y - q * 0.022, 0.0165), BODY(shut, y, 0.0178), BODY(shut + 0.1, y + q * 0.022, 0.0165)], up), cord, TORSO);
  // 자락: 끝단 위에 물들인 두 줄, 해진 끝
  const hem = () => 0.625, [zone] = skirt(k, hem, wool, dark(p.linen, 0.6), 0.02, 0.09);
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

/** 몸통 격자의 가로 칸 수와, 세로 줄이 놓이는 각(앞 가운데에서 잰 각) */
const TURN = 24, LINE: [number, number] = [0.35, 0.455];
/** 앞뒤 좌우 네 곳으로 옮기는 방법: 칸 좌표 c를 [앞 왼쪽, 앞 오른쪽, 뒤 왼쪽, 뒤 오른쪽]으로. 뒤집히는 곳은 두 끝의 차례를 바꾼다 */
const four = (cols: number, c0: number, c1: number): [number, number][] => [[c0, c1], [cols - c1, cols - c0], [cols / 2 - c1, cols / 2 - c0], [cols / 2 + c0, cols / 2 + c1]];

/** 돌터와 큰길: 네모난 천 두 장을 꿰맨 튜니카. 목둘레는 옆으로 긴 트임이고 허리띠 위로 천을 부풀려 접는다. 어깨에서 자락까지 세로 줄 둘을 짜 넣었다. */
function tunic(k: SkinKit, l: Look, p: Pal): void {
  const late = l.era === 2, color = late ? MADDER : p.linen, deep = dark(color, late ? 0.42 : 0.32), body = cloth(color, deep);
  // 허리띠 위로 부풀린 천은 판갑옷을 입으면 눌린다
  const neck = (a: number) => 1.452 + 0.026 * Math.cos(a) ** 2, puff = l.body === 3 ? 0.003 : late ? 0.022 : 0.009;
  // 어깨 바로 아래(1.425)에 한 줄을 두어 어깨가 둥글게 넘어간다
  const YS = [1.03, 1.05, 1.085, 1.14, 1.21, 1.29, 1.37, 1.425], OUT = [0.25, 1, 0.85, 0.3, 0, 0, 0, 0], R = YS.length;
  const torso: At = (u, v) => { const a = u * TAU, j = Math.round(v * R); return j < R ? [a, YS[j], 0.012 + puff * OUT[j]] : [a, neck(a), 0.012]; };
  k.add(sheet(BODY, TURN, R, torso, true), body, TORSO);
  k.add(lid(BODY, 1.45, 14, true, 0.02, 0.004), l.skin, 'chest');
  let fall: At;
  if (late) { // 자락 끝의 좁은 금빛 띠와 네모로 꺾여 이어지는 무늬
    const [zone, upper] = skirt(k, () => 0.57, body, dark(deep, 0.3), 0.016, 0.075, p.accent);
    k.add(inlay(SKIRT, 36, zone, MEANDER, ['#000000', p.accent], 2), null, SB);
    fall = upper;
  } else { // 앞이 조금 높은 자락과 붉은 두 줄 띠
    const [zone, upper] = skirt(k, a => 0.58 + 0.01 * (1 + Math.cos(a)), body, dark(deep, 0.3), 0.012, 0.07);
    k.add(inlay(SKIRT, 36, zone, STRIPES, ['#000000', p.main]), null, SB);
    fall = upper;
  }
  // 세로 줄: 가슴과 등에서는 천의 올을 따라 곧게 오르고, 어깨에서는 옆으로 같은 거리를 지키며 목 트임까지 넘어간다
  const line = late ? dark(MADDER, 0.5) : p.main, wide = (y: number) => BODY(Math.PI / 2, y, 0.012).x, step = TAU / TURN;
  /** 줄의 두 가장자리가 높이마다 놓이는 칸 좌표 */
  const edges = (j: number): [number, number] => LINE.map(a0 => {
    if (j < R - 1) return a0 / step;
    const x = Math.sin(a0) * wide(YS[R - 2]);
    if (j < R) return Math.asin(x / wide(YS[R - 1])) / step;
    let lo = a0, hi = Math.PI / 2; // 목 트임 위에서 옆으로 x만큼 떨어진 자리를 찾는다
    for (let i = 0; i < 18; i++) { const a = (lo + hi) / 2; if (Math.sin(a) * wide(neck(a)) < x) lo = a; else hi = a; }
    return lo / step;
  }) as [number, number];
  // 다 가려지는 줄은 만들지 않는다(i가 0과 1이면 앞, 2와 3이면 뒤): 판갑옷 밑의 가슴과 등, 겉옷 밑의 등, 건축가의 앞치마 밑. 뒷자락의 줄은 달릴 때 외투가 들리면 보이므로 둔다
  const seen = (i: number, onSkirt: boolean) => (onSkirt ? i > 1 || l.job !== 'builder' : l.body < 3 && (i < 2 || l.cloak < 2));
  for (let j = 0; j < R; j++) {
    const [b0, b1] = edges(j), [t0, t1] = edges(j + 1), low = four(TURN, b0, b1), high = four(TURN, t0, t1);
    low.forEach((b, i) => { if (seen(i, false)) for (const g of streak(BODY, TURN, (u, v) => torso(u, (j + v) / R), b[0], b[1], high[i][0], high[i][1], line)) k.add(g, null, TORSO); });
  }
  for (let j = 0; j < FALL; j++) four(36, LINE[0] / (TAU / 36), LINE[1] / (TAU / 36)).forEach(([c0, c1], i) => { if (seen(i, true)) for (const g of streak(SKIRT, 36, (u, v) => fall(u, (j + v) / FALL), c0, c1, c0, c1, line)) k.add(g, null, SB); });
  // 허리띠: 돌터는 네모 청동판 셋, 큰길은 놋쇠판을 두르고 앞에 징 박은 가죽 줄 넷을 늘어뜨린다
  k.add(sheet(BODY, 24, 1, (u, v) => [u * TAU, 0.984 + 0.05 * v, 0.02], true), soft(p.hide, 0.35), TORSO);
  if (late) {
    k.add(band(BODY, 0.991, 1.027, 16, PLATES, ['#000000', p.accent], 0.0235), null, TORSO, METAL);
    mount(k, BODY, 0, 1.009, 0.026, () => k.add(facet(new THREE.BoxGeometry(0.046, 0.052, 0.012)), p.gold, 'pelvis', METAL));
    // 앞치마를 두르는 건축가와 장인은 가죽 줄이 가려지므로 만들지 않는다. 청동 가슴판에 딸린 가죽 자락을 두를 때도 뺀다
    if ((l.job === 'soldier' || l.job === 'gatherer') && l.body !== 2) k.add(band(SKIRT, 0.765, 0.988, 4, APRON, [p.hide], 0.014, -0.2, 0.2), null, SB).add(band(SKIRT, 0.765, 0.988, 4, STUDS, ['#000000', p.accent], 0.018, -0.2, 0.2), null, SB, METAL);
    // 붉은 목수건: 목에 두르고 앞에서 매듭지어 끝을 짧게 내린다
    k.add(sweep(loop(BODY, a => 1.468 - 0.022 * Math.cos(a), 0.018, 18), () => [0.034, 0.015], 6, 18, radial), soft(p.scarf, 0.5), TORSO);
    const knot = BODY(0, 1.44, 0.036);
    k.add(ball(0.026, knot.x, knot.y, knot.z, 1.15, 0.8, 0.7, 6), dark(p.scarf, 0.18), 'chest');
    if (l.body < 3) for (const q of [-1, 1]) k.add(sweep([pt(knot), pt(BODY(q * 0.14, 1.405, 0.03)), pt(BODY(q * 0.2, 1.36, 0.022))], t => [0.02 - t * 0.008, 0.005], 4, 4, radial), soft(p.scarf, 0.4), TORSO); // 판갑옷을 입으면 두 끝은 갑옷 속으로 들어간다
  } else {
    for (const a of [-0.3, 0, 0.3]) mount(k, BODY, a, 1.009, 0.024, () => k.add(facet(new THREE.BoxGeometry(0.04, 0.04, 0.01)), p.accent, 'pelvis', METAL));
    if (!l.cloak && !l.body && l.job !== 'gatherer') { // 오른어깨에서 둥근 고리로 여민 짧은 외투. 몸 장비나 겉옷을 입으면 벗는다
      shawl(k, l, SHAWL, 24, soft(MADDER, 0.4), SHORT, soft(p.linen, 0.3));
      pin(k, l, SHAWL, () => ringPin(k, p.metal2, p.shiny));
    }
  }
}

const clothes: Part = (k, l, p) => { if (l.era === 0) fleeceWrap(k, l, p); else tunic(k, l, p); };

/** 굴뚝과 번갯불(l.late)에서는 새 차림(romeLate.ts)으로 갈아입는다. 머리카락과 장비(머리, 몸, 겉옷)는 큰길 모습 그대로 쓴다. */
const since = (old: Part, next: Part): Part => (k, l, p) => (l.late ? next(k, l, p) : old(k, l, p));

export const rome: CivLook = {
  name: '로마',
  tones: [
    { main: '#8f5c4a', accent: '#d9c9a3', accent2: '#6d4a35', linen: '#cbb892', hide: '#a07a54' },
    // 양털 빛은 문명 설계 글의 값보다 조금 어둡다. 넓은 면이 햇빛에 하얗게 날아가지 않게 밝기를 0.85에 맞췄다
    { main: '#a8282c', accent: '#c98a48', accent2: '#d8cdb3', linen: '#d8cdb3', hide: '#8b6443' },
    { main: '#a8282c', accent: '#d9ab4a', accent2: '#d8ceb5', linen: '#d8ceb5', hide: '#5a3524', scarf: '#7d1f22' },
    ...LATE_TONES,
  ],
  skins: ['#e6b48c', '#d79e74', '#c08660', '#a66f4d'],
  hairs: ['#33241d', '#5a3a26', '#211c1e', '#7b4f2e'],
  hem: [0.6, 0.58, 0.57],
  cell: era => (era === 2 ? MEANDER : STRIPES),
  late: STYLE,
  hair, sleeves: since(sleeves, LATE.sleeves), clothes: since(clothes, LATE.clothes), shoes: since(shoes, LATE.shoes), job: since(job, LATE.job), hat, armor, cloak, shield, tool,
};
