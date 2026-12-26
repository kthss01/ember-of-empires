import * as THREE from 'three';
import type { Job } from '../../sim/types';
import type { Look, Pal } from '../heroBody';
import { ARM, BODY, dark, LEG, mantleBind, pt, radial, SB, sideOf, soft, STRAW, UP } from '../heroForm';
import { armBind, blend, legBind, METAL, shaded, SOFT, TORSO, type Bind, type Paint, type SkinKit } from '../rig';
import { ball, band, ease, facet, lerp, lid, shell, surface, sweep, TAU, type P3 } from '../sculpt';
import { comb, spaulder, STEEL, STEEL_DEEP, type LateStyle } from './lateGear';
import { footWide, footZ, pin, shawl, shawlBind, SHAWL, shoes, SHORT, STATIONS, turn } from './romeGear';
import { OVER, wicker } from './romeJobs';
import { grid, IRON, lace, MADDER, mount, sheet, stamp, streak, STRIPES, tape, type At } from './romeKit';
import type { Part, Tones } from './types';

// 로마의 굴뚝 시대 차림(l.late가 1). l.era는 2 그대로여서 머리카락과 장비(머리, 몸, 겉옷 1~3단계)는 큰길 모습으로 그 위에 입는다.
// 로마가 끊기지 않고 이어졌다면 입었을 옷을 새로 그렸다. 실제 군대의 제복과 표식은 쓰지 않는다.
// 굴뚝: 겹쳐 여민 긴 모직 겉옷에 놋쇠 단추 두 줄, 오른어깨에서 여민 짧은 붉은 망토, 차양이 달린 높은 모자, 좁은 바지와 긴 장화.
// 멀리서는 세로로 긴 윤곽(높은 모자, 좁게 떨어지는 긴 자락, 가는 다리)으로 큰길의 짧은 튜니카와 갈린다.

/** 굴뚝과 번갯불의 옷 색. rome.ts의 tones 뒤에 붙는다(넷째 칸이 굴뚝). */
export const LATE_TONES: Tones[] = [
  { main: '#a8282c', accent: '#d9ab4a', accent2: '#d8ceb5', linen: '#cfc5ad', hide: '#4f3324', scarf: '#7d1f22' },
];

// 넓은 면은 채도 0.15~0.55, 밝기 0.40~0.85 안에 둔다(모델 모습 기준 4장). 붉은 망토와 놋쇠 단추가 돋보이게 겉옷은 어두운 흙빛 모직이다.
const WOOL = '#6f6157', WOOL_DEEP = '#3f363a', FELT = '#564a43', BUFF = '#cdbb93', LINING = '#6e3432';

/** 주름의 수와 겉옷 자락 끝의 높이 */
const FOLDS = 7, HEM = 0.55;
/**
 * 긴 겉옷의 자락이 놓이는 자리. 허리는 튜니카의 자락(KILT)과 같고 아래로는 그보다 좁게 떨어져 다리가 가늘어 보인다.
 * 큰 주름 일곱이 끝단으로 갈수록 깊어진다. flat이면 주름의 마루를 이은 매끈한 면이다(앞치마를 걸친다).
 */
const tails = (flat: boolean) => surface([[0.45, 0.292, 0.214], [0.55, 0.288, 0.21], [0.66, 0.279, 0.202], [0.76, 0.264, 0.19], [0.87, 0.238, 0.166], [0.97, 0.207, 0.143], [1, 0.2, 0.138]], (a, y) => 1 + Math.max(0, 0.93 - y) * 0.15 * (flat ? 1 : Math.cos(a * FOLDS + 0.4)));
const COAT = tails(false), SMOOTH = tails(true);
/** 세운 깃이 목을 두르는 자리 */
const NECK = surface([[1.44, 0.097, 0.088], [1.47, 0.094, 0.085], [1.51, 0.09, 0.08]]);
/** 높은 모자가 놓이는 자리: 이마를 두른 테에서 곧게 올라가 꼭대기에서 굴뚝 머리처럼 조금 벌어진다. */
const STACK = surface([[1.74, 0.192, 0.203, -0.0145], [1.78, 0.188, 0.199, -0.0145], [1.84, 0.177, 0.187, -0.0145], [1.91, 0.171, 0.18, -0.0145], [1.99, 0.177, 0.186, -0.0145]]);

/** 몸통 옷의 띄움, 앞섶을 여민 선의 각(입은 사람의 오른쪽), 속자락이 겉자락 밑으로 들어간 폭, 두꺼운 겉옷 위로 망토를 더 띄우는 값 */
const L = 0.014, EDGE = -0.36, LAP = 0.14, THICK = 0.006;
/** 겹쳐 여민 옷의 한 바퀴: 여민 선에서 시작해 몸을 한 바퀴 돌고 겉자락 밑으로 조금 더 들어간다. 겉자락은 여민 선 가까이에서 up만큼 떠 있다. */
const lap = (u: number): [a: number, up: number] => [EDGE + u * (TAU + LAP), 0.0055 * ease(u, 0.2, 0)];
/** 주름 골을 어둡게 칠한 겉옷 자락 */
const creased = (tone: string): Paint => shaded(tone, v => (0.5 - 0.5 * Math.cos(Math.atan2(v.x / 0.288, v.z / 0.21) * FOLDS + 0.4)) * ease(v.y, 0.93, 0.6) * 0.55 + 0.05, WOOL_DEEP);

// ---------- 소매와 바지 ----------

/** 소매와 바지의 줄을 놓는 높이. 팔꿈치(1.11)와 무릎(0.5) 둘레가 촘촘해야 굽힐 때 살이 비치지 않는다. */
const ARMS = [0.925, 0.975, 1.035, 1.08, 1.11, 1.14, 1.185, 1.25, 1.33, 1.4, 1.447];
const LEGS = [0.25, 0.33, 0.405, 0.455, 0.49, 0.515, 0.545, 0.59, 0.67, 0.78, 0.9, 0.99];

/** 손목까지 오는 긴 소매와 접어 올린 붉은 소맷부리, 양털 빛 좁은 바지 */
const sleeves: Part = (k, l, p) => {
  // 판갑옷 밑에서는 어깨판에 덮이는 어깨 위쪽을 만들지 않고 위팔의 소매도 팔에 붙인다(큰길 소매와 같은 값)
  const plated = l.body === 3, ys = plated ? ARMS.slice(0, -1) : ARMS, n = ys.length - 1, caped = !l.body && !l.cloak;
  const up = (y: number) => (plated ? lerp(0.013, 0.004, ease(y, 1.2, 1.4)) : y > 1.36 ? 0.011 : 0.013);
  // 긴 장화 속으로 들어간 바지는 장화 목 아래를 만들지 않는다. 장비 신을 신으면 발목까지 내려온다
  const from = l.feet ? 0.15 : 0.33, legs = [from, ...LEGS.filter(y => y > from + 0.03)];
  for (const q of [-1, 1]) {
    const s = sideOf(q), arm = ARM(q), ab = armBind(s);
    // 망토에 덮이는 왼팔 위쪽은 팔에 붙인다. 팔을 앞으로 뻗어도 망토를 뚫지 않는다
    const under = caped && q > 0, rise = (y: number) => (under ? Math.min(up(y), lerp(0.013, 0.007, ease(y, 1.19, 1.25))) : up(y));
    k.add(sheet(arm, 10, n, (u, v) => { const y = ys[Math.round(v * n)]; return [u * TAU, y, rise(y)]; }, true), soft(WOOL, 0.45), ab);
    if (!plated) k.add(lid(arm, 1.447, 10, true, under ? 0.01 : 0.014, under ? 0.007 : 0.011), WOOL, `upperArm${s}`);
    // 소맷부리: 접어 올린 붉은 단과 그 윗단의 두께, 바깥쪽의 놋쇠 단추 둘
    k.add(sheet(arm, 10, 1, (u, v) => [u * TAU, 0.917 + 0.072 * v, 0.02 + 0.003 * v], true), soft(MADDER, 0.4), ab);
    k.add(sheet(arm, 10, 1, (u, v) => [u * TAU, 0.989, 0.023 - 0.01 * v], true), dark(MADDER, 0.35), ab);
    for (const y of [0.938, 0.966]) mount(k, arm, q * 2.1, y, 0.0255, () => k.add(new THREE.CircleGeometry(0.008, 6), p.accent, `foreArm${s}`, METAL));
    // 허벅지 위쪽은 늘 자락 속에 있어서 다리에 붙이고 겉옷 빛으로 칠한다. 허리를 깊이 굽혀 자락을 밀고 나와도 흰 살처럼 보이지 않는다
    k.add(sheet(LEG(q), 10, legs.length - 1, (u, v) => { const y = legs[Math.round(v * (legs.length - 1))]; return [u * TAU, y, lerp(0.013, 0.003, ease(y, 0.62, 0.76))]; }, true), shaded(p.linen, v => ease(v.y, 0.68, 0.8), WOOL), legBind(s));
  }
  // 바지의 엉덩이. 자락이 들려도 다리 사이가 비지 않는다
  k.add(shell(BODY, 0.9, 1, 12, 1, { lift: -0.002 }), WOOL_DEEP, 'pelvis').add(lid(BODY, 0.9, 12, false, 0.03, -0.002), WOOL_DEEP, 'pelvis');
};

// ---------- 굴뚝: 긴 겉옷 ----------

/** 겹쳐 여민 긴 모직 겉옷. 놋쇠 단추 두 줄, 세운 깃, 넓은 가죽띠와 놋쇠 띠쇠. 자락은 무릎 위(0.55)까지 좁게 떨어지고 등 가운데가 트였다. */
function greatcoat(k: SkinKit, l: Look, p: Pal): void {
  const wool = shaded(WOOL, (v, n) => ease(v.y, 1.16, 1.0) * 0.14 + ease(n.y, -0.2, -0.9) * 0.3, WOOL_DEEP);
  // 판갑옷 밑에서는 겉자락을 덜 띄우고, 가죽 자락이 달린 청동 가슴판 밑에서는 자락을 몸에 붙인다
  const flap = l.body === 3 ? 0.5 : 1, tuck = l.body === 2, neck = (a: number) => 1.452 + 0.026 * Math.cos(a) ** 2;
  // 몸통: 어깨와 목둘레는 큰길 튜니카와 같은 높이라서 갑옷의 끈과 바구니 끈이 그대로 맞는다
  const YS = [1.0, 1.045, 1.1, 1.17, 1.24, 1.31, 1.37, 1.425], R = YS.length;
  const torso: At = (u, v) => { const [a, up] = lap(u), j = Math.round(v * R); return j < R ? [a, YS[j], L + up * flap] : [a, neck(a), L]; };
  k.add(sheet(BODY, 24, R, torso), wool, TORSO);
  k.add(sheet(BODY, 1, R - 1, (u, v) => [EDGE, YS[Math.round(v * (R - 1))], L + 0.0055 * flap * u]), WOOL_DEEP, TORSO); // 겉자락 끝의 두께
  // 겉자락 끝을 따라 댄 어두운 가선. 옷의 격자에 맞춰 박아 면에 꼭 붙인다
  if (l.body < 3) for (let j = 0; j < R - 1; j++) for (const g of streak(BODY, 24, (u, v) => torso(u, (j + v) / R), 0, 0.2, 0, 0.2, WOOL_DEEP)) k.add(g, null, TORSO);
  // 어깨 위를 덮은 천과 목을 두른 세운 깃. 깃은 앞이 트였고 안쪽과 윗단이 붉다
  const N = 16;
  k.add(grid([0, 1].map(j => Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * TAU; return j ? NECK(a, 1.462, -0.006) : BODY(a, neck(a), L); }))), WOOL, TORSO);
  const stand: At = (u, v) => { const a = lerp(0.42, TAU - 0.42, u); return [a, 1.45 + 0.046 * v, 0.004 + 0.007 * v * v]; };
  k.add(sheet(NECK, 12, 2, stand), wool, TORSO);
  k.add(sheet(NECK, 12, 1, (u, v) => { const [a, , up] = stand(1 - u, 1); return [a, 1.458 + 0.038 * v, up - 0.005]; }), soft(MADDER, 0.35), TORSO);
  k.add(sheet(NECK, 12, 1, (u, v) => { const [a, y, up] = stand(u, 1); return [a, y, up - 0.005 * v]; }), p.main, TORSO);
  // 놋쇠 단추 두 줄. 판갑옷에 다 가려지면 만들지 않는다
  if (l.body < 3) for (const y of [1.07, 1.145, 1.22, 1.295]) for (const q of [-1, 1]) mount(k, BODY, q * 0.235, y, L + 0.0085, () => k.add(new THREE.CircleGeometry(0.0125, 6), p.accent, TORSO, METAL));
  // 허리띠와 네모난 놋쇠 띠쇠
  k.add(sheet(BODY, 24, 1, (u, v) => [u * TAU, 0.986 + 0.046 * v, 0.021], true), soft(dark(p.leather, 0.1), 0.35), TORSO);
  if (l.body < 4) mount(k, BODY, 0, 1.009, 0.027, () => k.add(facet(new THREE.BoxGeometry(0.052, 0.046, 0.012)), p.accent, 'pelvis', METAL).add(new THREE.PlaneGeometry(0.03, 0.024).translate(0, 0, 0.0065), dark(p.accent, 0.5), 'pelvis', METAL));

  // 자락: 끝단의 어두운 단 한 줄과 그 위의 바탕. 여민 선이 끝단까지 이어진다
  const SK = [HEM + 0.028, 0.66, 0.76, 0.86, 0.94, 1.0], S = SK.length - 1, COLS = 28;
  const fall = (rows: number[]): At => (u, v) => { const [a, up] = lap(u), y = rows[Math.round(v * (rows.length - 1))]; return [a, y, tuck ? 0.002 : (y > 0.97 ? 0.008 : 0.012) + up * 0.8]; };
  const main = fall(SK), edge = fall([HEM, HEM + 0.028]);
  k.add(sheet(COAT, COLS, S, main), creased(WOOL), SB).add(sheet(COAT, COLS, 1, edge), creased(dark(WOOL, 0.22)), SB);
  if (!tuck) {
    k.add(sheet(COAT, 1, S, (u, v) => [EDGE, SK[Math.round(v * S)], 0.012 + 0.0044 * u]), WOOL_DEEP, SB);
    for (const g of streak(COAT, COLS, edge, 0, 0.24, 0, 0.24, WOOL_DEEP)) k.add(g, null, SB);
    for (let j = 0; j < S; j++) for (const g of streak(COAT, COLS, (u, v) => main(u, (j + v) / S), 0, 0.24, 0, 0.24, WOOL_DEEP)) k.add(g, null, SB);
  }
  k.add(sheet(COAT, COLS, 1, (u, v) => { const a = -u * TAU; return [a, HEM + 0.004 + 0.2 * v, tuck ? -0.004 : 0.005]; }, true), LINING, SB); // 붉은 안감
  // 등 가운데의 트임으로 안감이 비친다. 자락의 격자에 맞춰 박아야 주름에 묻히지 않는다
  const mid = (Math.PI - EDGE) / ((TAU + LAP) / COLS), W = [0.32, 0.3, 0.2, 0.1, 0.03];
  [edge, ...[0, 1, 2].map(j => ((u: number, v: number) => main(u, (j + v) / S)) as At)].forEach((at, j) => { for (const g of streak(COAT, COLS, at, mid - W[j], mid + W[j], mid - W[j + 1], mid + W[j + 1], LINING)) k.add(g, null, SB); });
  // 트임 위 허리의 놋쇠 단추 둘, 옆구리의 주머니 덮개
  for (const q of [-1, 1]) {
    mount(k, COAT, Math.PI + q * 0.2, 0.952, 0.0125, () => k.add(new THREE.CircleGeometry(0.0125, 6), p.accent, 'pelvis', METAL));
    if (tuck) continue;
    k.add(sheet(COAT, 2, 1, (u, v) => [q * 1.2 + (u - 0.5) * 0.44, 0.862 + 0.04 * v + 0.006 * Math.abs(u * 2 - 1), 0.0165]), soft(dark(WOOL, 0.18), 0.3), SB);
    mount(k, COAT, q * 1.2, 0.873, 0.0195, () => k.add(new THREE.CircleGeometry(0.009, 6), p.accent, SB, METAL));
  }

  // 오른어깨에서 여민 짧은 붉은 망토. 몸 장비나 겉옷을 입으면 벗는다. 바구니를 진 채집가는 등 자락을 바구니 위로 걷는다
  if (l.body || l.cloak) return;
  const low = l.job === 'gatherer' ? (a: number) => lerp(SHORT(a), Math.max(SHORT(a), 1.4), ease(turn(a), 1.9, 2.4)) : SHORT;
  shawl(k, l, SHAWL, 24, shaded(MADDER, (v, n) => ease(n.y, 0.2, -0.9) * 0.4 + ease(v.y, 1.42, 1.1) * 0.2, dark(MADDER, 0.5)), low, soft(p.gold, 0.35), -2, 16, THICK);
  // 금빛 가장자리 위에 짜 넣은 어두운 줄 하나. 넓은 붉은 면을 나눈다
  k.add(sheet(SHAWL, 18, 1, (u, v) => { const a = (u * 18 - 2) * (TAU / 24), y = low(a); return [a, y + Math.min(0.05 + 0.012 * v, (1.452 - y) * (0.62 + 0.12 * v)), 0.0195 + THICK]; }, false, true), dark(MADDER, 0.42), shawlBind);
  pin(k, l, SHAWL, () => k.add(facet(new THREE.CylinderGeometry(0.025, 0.029, 0.01, 8).rotateX(Math.PI / 2)), p.accent, 'chest', METAL), THICK);
}

// ---------- 신 ----------

/** 발 장비가 없을 때의 신: 무릎 아래까지 오는 가죽 장화. 목을 접어 내려 밝은 안쪽 가죽이 보인다. */
const boots: Part = (k, l, p) => {
  if (l.feet) { shoes(k, l, p); return; }
  const hide = soft(dark(p.leather, 0.3), 0.45), sole = dark(p.leather, 0.62);
  for (const q of [-1, 1]) {
    const s = sideOf(q), x = q * 0.105, leg = LEG(q), lb = legBind(s), top = (a: number) => 0.425 + 0.022 * Math.cos(a);
    const fb: Bind = v => { const w = ease(v.z, 0.07, 0.125); return [[`foot${s}`, 1 - w], [`toe${s}`, w]]; };
    k.add(sweep(STATIONS.map(u => [x, 0.052 - 0.02 * u, footZ(u)] as P3), u => [footWide(u) + 0.005, 0.052 - 0.02 * u], 8, 8, UP), hide, fb);
    k.add(sweep(STATIONS.map(u => [x, 0.0106, footZ(u) + (u - 0.5) * 0.012] as P3), u => [footWide(u) + 0.008, 0.014], 6, 6, UP), sole, fb);
    k.add(sweep([[x, 0.011, -0.072], [x, 0.011, -0.014]], () => [0.043, 0.017], 6, 1, UP), sole, `foot${s}`); // 굽
    // 목: 장딴지의 굴곡을 따르게 줄을 다리의 줄에 맞춘다
    const ROWS = [0.06, 0.1, 0.18, 0.26, 0.345, 0.41, 1], n = ROWS.length - 1;
    k.add(sheet(leg, 10, n, (u, v) => { const a = u * TAU, j = Math.round(v * n); return [a, j < n ? ROWS[j] : top(a), 0.017 + 0.003 * v]; }, true), hide, lb);
    k.add(sheet(leg, 10, 1, (u, v) => { const a = u * TAU; return [a, top(a) - 0.058 + 0.061 * v, 0.0235]; }, true), soft(blend(p.leather, '#a07a54', 0.6), 0.4), lb);
    k.add(sheet(leg, 10, 1, (u, v) => { const a = u * TAU; return [a, top(a) + 0.003, 0.0235 - 0.012 * v]; }, true), dark(p.leather, 0.5), lb);
  }
};

// ---------- 직업 차림 ----------

/**
 * 굴뚝 시대의 높은 모자. 빳빳한 펠트 몸통에 띠를 두르고 앞에 가죽 차양을 달았다. 머리 장비가 없을 때 쓴다.
 * 직업마다 몸통의 빛과 띠가 다르다. metal이면 띠가 놋쇠다.
 */
function stack(k: SkinKit, p: Pal, felt: string, tie: string, metal = false): void {
  const rim = (a: number) => 1.776 + 0.01 * Math.cos(a), TOP = 1.985;
  k.add(sheet(STACK, 18, 4, (u, v) => { const a = u * TAU; return [a, lerp(rim(a), TOP, v), 0]; }, true), shaded(felt, (v, n) => ease(v.y, TOP, 1.8) * 0.2 + ease(n.y, 0.1, -0.8) * 0.3, dark(felt, 0.45)), 'head');
  k.add(lid(STACK, TOP, 18, true, 0.008), blend(felt, '#f0e6d2', 0.08), 'head');
  k.add(sheet(STACK, 18, 1, (u, v) => { const a = -u * TAU; return [a, rim(a) + 0.004 * v, -0.024 * v]; }, true), dark(felt, 0.5), 'head'); // 안으로 접힌 가장자리
  k.add(sheet(STACK, 18, 1, (u, v) => { const a = u * TAU; return [a, rim(a) + 0.014 + 0.03 * v, 0.0045]; }, true), metal ? tie : soft(tie, 0.3), 'head', metal ? METAL : SOFT);
  // 차양: 윗면과 아랫면, 그 사이의 두께. 두 끝으로 갈수록 좁아져 모자에 붙는다
  const W = 1.08, out = (a: number) => Math.max(0, Math.cos((a / W) * (Math.PI / 2))) ** 0.6, hide = dark(p.leather, 0.35);
  const peak: At = (u, v) => { const a = lerp(W, -W, u), o = out(a) * v; return [a, rim(a) + 0.01 - 0.03 * o, 0.003 + 0.078 * o]; };
  k.add(sheet(STACK, 8, 2, peak), soft(hide, 0.3), 'head');
  k.add(sheet(STACK, 8, 1, (u, v) => { const [a, y, up] = peak(1 - u, v); return [a, y - 0.008, up]; }), dark(hide, 0.35), 'head');
  k.add(sheet(STACK, 8, 1, (u, v) => { const [a, y, up] = peak(u, 1); return [a, y - 0.008 * v, up + 0.001]; }), hide, 'head');
}

/**
 * 겉옷 위에 두른 앞치마. 자락의 주름 위에 매끈하게 걸치고 아래 두 귀는 둥글다. 등 뒤에서 끈을 묶어 두 끝을 늘어뜨린다.
 * half는 앞 가운데에서 한쪽 끝까지 두른 각이다. bow면 넓은 천 끈을 나비 모양으로 묶는다. seam을 주면 아래 끝을 따라 접어 꿰맨 단을 댄다.
 */
function pinny(k: SkinKit, hem: number, half: number, cols: number, paint: Paint, tie: Paint, bow: boolean, seam?: Paint): void {
  const at: At = (u, v) => { const y = lerp(hem + 0.03 * Math.abs(u * 2 - 1) ** 4, 0.984, v); return [lerp(-half, half, u), y, 0.021 - 0.004 * ease(y, 0.9, 0.98)]; };
  k.add(sheet(SMOOTH, cols, 3, at), paint, SB);
  if (seam) k.add(sheet(SMOOTH, cols, 1, (u, v) => { const [a, y, up] = at(u, 0); return [a, y + 0.012 + 0.01 * v, up + 0.0025]; }), seam, SB);
  const knot = BODY(Math.PI, 0.998, 0.03);
  k.add(facet(new THREE.OctahedronGeometry(bow ? 0.02 : 0.016).translate(knot.x, knot.y, knot.z)), tie, 'pelvis');
  for (const q of [-1, 1]) {
    k.add(tape([knot, SMOOTH(Math.PI + q * (bow ? 0.13 : 0.1), 0.93, 0.024), SMOOTH(Math.PI + q * (bow ? 0.22 : 0.16), bow ? 0.8 : 0.86, 0.026)], new THREE.Vector3(bow ? 0.014 : 0.008, 0, 0)), tie, SB);
    if (bow) k.add(tape([knot, BODY(Math.PI + q * 0.17, 1.024, 0.038), BODY(Math.PI + q * 0.3, 1.0, 0.032)], new THREE.Vector3(0, 0.014, 0)), tie, 'pelvis');
  }
}

/** 굴뚝의 직업 차림. 뒤에서 볼 때가 많아 등과 허리 아래의 빛깔로 가른다: 버들 바구니, 가죽 앞치마, 나비매듭을 묶은 짧은 천 앞치마, 밝은 가죽 멜빵과 붉은 볏. */
const CHIMNEY: Record<Job, Part> = {
  /** 채집가: 버들 등바구니와 허리 주머니, 붉은 띠를 두른 밀짚 모자 */
  gatherer(k, l, p) {
    wicker(k, l, p, l.body > 3 ? 0.03 : l.body === 3 ? 0.02 : 0.007);
    if (!l.head) stack(k, p, STRAW, p.main);
  },
  /** 건축가: 엉덩이 뒤까지 두른 긴 가죽 앞치마, 앞주머니에 꽂은 쇠메와 끌, 보안경을 얹은 가죽빛 모자 */
  builder(k, l, p) {
    const hide = blend(p.leather, '#a07a54', 0.5), seam = soft(blend(hide, '#c9a678', 0.45), 0.3), d = 0.009;
    pinny(k, HEM + 0.05, 2.3, 22, soft(hide, 0.4), p.strap, false, seam);
    k.add(sheet(SMOOTH, 4, 1, (u, v) => [lerp(-0.3, 0.3, u), lerp(0.775, 0.9, v), 0.018 + d]), dark(hide, 0.28), SB);
    k.add(sheet(SMOOTH, 4, 1, (u, v) => [lerp(-0.3, 0.3, u), 0.893 + 0.014 * v, 0.0205 + d]), seam, SB);
    k.add(sweep([pt(SMOOTH(-0.17, 0.87, 0.026 + d)), pt(SMOOTH(-0.188, 0.95, 0.034 + d))], () => 0.0095, 5, 1), p.wood, SB);
    mount(k, SMOOTH, -0.19, 0.957, 0.041 + d, () => k.add(facet(new THREE.CylinderGeometry(0.018, 0.018, 0.07, 6).rotateZ(Math.PI / 2)), IRON, SB, METAL));
    k.add(sweep([pt(SMOOTH(0.15, 0.87, 0.024 + d)), pt(SMOOTH(0.164, 0.935, 0.03 + d))], () => [0.009, 0.004], 4, 1, radial), p.metal2, SB, p.shiny);
    k.add(sweep([pt(SMOOTH(0.163, 0.93, 0.031 + d)), pt(SMOOTH(0.172, 0.974, 0.034 + d))], t => 0.0085 + 0.003 * t, 5, 1), p.wood, SB);
    if (l.head) return;
    stack(k, p, '#7d624b', dark(p.leather, 0.3));
    // 모자에 얹은 보안경: 가죽 끈과 놋쇠 테 둘
    k.add(sheet(STACK, 18, 1, (u, v) => [u * TAU, 1.852 + 0.022 * v, 0.003], true), dark(p.leather, 0.3), 'head');
    for (const q of [-1, 1]) mount(k, STACK, q * 0.27, 1.863, 0.005, () => k.add(new THREE.CircleGeometry(0.03, 8), '#46545c', 'head').add(new THREE.TorusGeometry(0.03, 0.007, 4, 8), p.accent, 'head', METAL));
  },
  /** 장인: 무늬 띠를 두른 짧은 천 앞치마와 등 뒤의 붉은 나비매듭, 소매를 덮은 어두운 토시, 허리에 매단 장부 */
  crafter(k, l, p) {
    const hem = HEM + 0.14;
    pinny(k, hem, 2.0, 20, soft(p.accent2, 0.4), soft(p.main, 0.35), true);
    k.add(band(SMOOTH, hem + 0.022, hem + 0.07, 20, STRIPES, ['#000000', p.main], 0.0245, -1.72, 1.72), null, SB);
    for (const q of [-1, 1]) k.add(sheet(ARM(q), 10, 2, (u, v) => [u * TAU, lerp(0.995, 1.095, v), 0.0185], true), soft('#544b4e', 0.4), armBind(sideOf(q)));
    // 장부: 가죽 겉장과 밝은 종이, 허리띠에 건 끈
    mount(k, SMOOTH, 0.32, 0.895, 0.034, () => k.add(facet(new THREE.BoxGeometry(0.066, 0.088, 0.016)), '#6b4634', SB).add(new THREE.PlaneGeometry(0.046, 0.03).translate(0, 0.014, 0.0085), '#d8cfb8', SB));
    k.add(tape([SMOOTH(0.32, 0.935, 0.034), BODY(0.32, 0.992, 0.024)], new THREE.Vector3(0.004, 0, 0)), p.strap, SB);
    if (!l.head) stack(k, p, FELT, p.main);
  },
  /** 전사: 손목을 덮은 밝은 가죽 장갑목, 오른어깨에서 왼허리로 멘 밝은 가죽 멜빵과 놋쇠판, 허리 뒤의 가죽 주머니, 앞뒤로 붉은 볏을 세운 모자 */
  soldier(k, l, p) {
    const buff = soft(BUFF, 0.4);
    for (const q of [-1, 1]) {
      const arm = ARM(q), ab = armBind(sideOf(q));
      k.add(sheet(arm, 10, 2, (u, v) => [u * TAU, lerp(0.893, 1.0, v), 0.026 + 0.008 * v * v], true), buff, ab);
      k.add(sheet(arm, 10, 1, (u, v) => [u * TAU, 1.0, 0.034 - 0.02 * v], true), dark(BUFF, 0.3), ab);
    }
    // 멜빵: 단추 위로 지나가게 띄운다. 판갑옷을 입으면 어깨판 밑을 지나도록 어깨 위를 조금 낮춘다. 새 시대의 몸 장비에는 제 멜빵이 있다
    const rise = 0.027 + OVER[Math.min(3, l.body)], top = l.body === 3 ? 1.438 : 1.455, mid = (top + 1.04) / 2;
    if (l.body < 4) k.add(lace(Array.from({ length: 21 }, (_, i) => { const a = Math.PI + (i / 20) * TAU; return pt(BODY(a, mid - (top - mid) * Math.sin(a), rise)); }), 0.019, 20, radial), buff, TORSO);
    if (l.body < 4) mount(k, BODY, 0, mid, rise + 0.004, () => k.add(new THREE.CircleGeometry(0.026, 8).scale(0.85, 1.1, 1), p.accent, 'chest', METAL));
    mount(k, BODY, Math.PI, 0.972, 0.02, () => k.add(ball(0.05, 0, 0, 0.012, 1.15, 0.8, 0.45, 6), soft(dark(p.leather, 0.15), 0.4), 'pelvis').add(ball(0.045, 0, 0.014, 0.017, 1.22, 0.45, 0.5, 6), soft(p.leather, 0.3), 'pelvis'));
    if (l.head) return;
    stack(k, p, FELT, p.accent, true);
    // 모자 위에 앞뒤로 선 붉은 볏과 이마의 놋쇠 문양
    const crest = Array.from({ length: 9 }, (_, i) => {
      const s = i / 8, z = lerp(0.14, -0.17, s), h = 0.058 * Math.sin(s * Math.PI) ** 0.4;
      return [[-0.014, 0], [-0.025, h], [0.025, h], [0.014, 0]].map(([x, up]) => new THREE.Vector3(x, 1.984 + up, z));
    });
    k.add(grid(crest), shaded(p.main, v => ease(v.y, 2.03, 1.985) * 0.55, '#4d1416'), 'head');
    k.add(stamp(l.faction, (x, y) => STACK(x * 0.17, 1.898 + y * 0.038, 0.006), 0.45), p.accent, 'head', METAL);
  },
};

const clothes: Part = (k, l, p) => { greatcoat(k, l, p); };
const job: Part = (k, l, p) => { CHIMNEY[l.job](k, l, p); };

/** 굴뚝과 번갯불에서 큰길 차림을 갈아입는 부품들 */
export const LATE: { sleeves: Part; clothes: Part; shoes: Part; job: Part } = { sleeves, clothes, shoes: boots, job };

/** 굴뚝과 번갯불의 장비(4, 5등급)에 입히는 로마의 빛깔과 장식. 옷본은 lateGear.ts */
export const STYLE: LateStyle = {
  helm: '#4f565c', hide: '#6e4a33', canvas: '#8d8674', wool: '#544a4c', oil: '#6c4a40', trim: '#a8282c', brass: '#d9ab4a', brim: [0.05, 0.04, 0.014],
  deco: {
    // 철모와 헬멧 꼭대기에 앞뒤로 선 붉은 볏. 옛 투구의 술을 낮게 접어 올린 것이다
    head: (k, l) => comb(k, l.head > 4 ? 0.016 : 0.013, 1.8, 1.79, l.head > 4 ? 0.024 : 0.038, 0.013, shaded(MADDER, v => ease(v.y, 1.97, 1.9) * 0.5, '#4d1416')),
    body: (k, l) => {
      const steel = shaded(STEEL, (_v, n) => ease(n.y, 0.35, -0.7) * 0.45, STEEL_DEEP);
      // 가죽옷: 가슴판 밑으로 겹쳐 내린 배의 쇠띠 둘. 옛 판갑옷의 겹친 판을 이었다
      if (l.body === 4) for (let i = 0; i < 2; i++) k.add(sheet(BODY, 8, 1, (u, v) => [lerp(-0.82, 0.82, u), 1.038 + i * 0.031 + 0.036 * v, 0.0355 - i * 0.002], false, true), steel, TORSO, METAL);
      // 방탄 조끼: 어깨에 겹친 판 셋
      else if (!l.cloak) for (const q of [-1, 1]) for (let i = 0; i < 3; i++) k.add(spaulder(q, 0.03 - i * 0.007, 0.6 + i * 0.13, 1.4 - i * 0.04), shaded('#5b6268', (_v, n) => ease(n.y, 0.4, -0.6) * 0.5, '#2f353b'), mantleBind);
    },
  },
};
