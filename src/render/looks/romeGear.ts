import * as THREE from 'three';
import type { Look } from '../heroBody';
import { ARM, BODY, BONE, dark, HELM, LEG, pt, radial, SB, sideOf, soft, UP } from '../heroForm';
import { blend, CAPE, legBind, METAL, shaded, TORSO, type Bind, type Paint, type SkinKit } from '../rig';
import { ball, band, clamp, ease, facet, lerp, lid, surface, sweep, TAU, type Cell, type P3, type Surface } from '../sculpt';
import { around, dots, dye, grid, inlay, IRON, IRON_DEEP, IRON_LIGHT, KILT, lace, MADDER, mount, rough, sheet, stamp, tape, tiles, weigh, type At } from './romeKit';
import type { Part } from './types';

// 로마의 장비: 신, 머리 장비, 몸 장비, 겉옷. 등급(1~3)에 따라 모양이 바뀐다.

// ---------- 신 ----------

export const footZ = (u: number) => -0.064 + u * 0.235, footWide = (t: number) => 0.045 + 0.014 * Math.sin(Math.min(1, t * 1.15) * Math.PI);
export const STATIONS = [0, 0.25, 0.5, 0.78, 1];
/** 발 위의 한 자리(앞뒤 z)에서 발의 단면: 가운데 높이, 반 높이, 반 너비. 공통 발과 같은 값이라 걸음이 그대로 맞는다. */
function footAt(z: number): { cy: number; h: number; w: number } {
  const u = (z + 0.064) / 0.235, t = u <= 0.5 ? u : u <= 0.78 ? 0.5 + (u - 0.5) / 1.12 : 0.75 + (u - 0.78) / 0.88;
  return { cy: 0.05 - 0.02 * u, h: 0.05 - 0.02 * t, w: footWide(t) };
}

/**
 * 신. 0은 시대에 맞는 가벼운 차림(첫불은 맨발, 그 뒤로는 끈 샌들),
 * 1은 가죽 한 장을 오므려 끈으로 묶은 신, 2는 발목까지 오는 가죽신, 3은 끈을 엮어 발가락이 보이는 징 박은 군화다.
 */
export const shoes: Part = (k, l, p) => {
  const t = l.feet, skin = soft(l.skin, 0.3), thong = dark(p.strap, 0.15);
  for (const q of [-1, 1]) {
    const s = sideOf(q), x = q * 0.105, leg = LEG(q), lb = legBind(s);
    const fb: Bind = v => { const w = ease(v.z, 0.07, 0.125); return [[`foot${s}`, 1 - w], [`toe${s}`, w]]; };
    /** 발. puff만큼 부풀리면 발을 감싼 가죽이 된다. */
    const foot = (paint: Paint, puff = 0) => k.add(sweep(STATIONS.map(u => [x, 0.05 - 0.02 * u + puff * 0.5, footZ(u)] as P3), u => [footWide(u) + puff, 0.05 - 0.02 * u + puff * 0.5], 8, 8, UP), paint, fb);
    /** 발보다 조금 넓은 납작한 바닥창 */
    const sole = (paint: Paint, th: number, rim: number) => k.add(sweep(STATIONS.map(u => [x, th * 0.866 - 0.0015, footZ(u) + (u - 0.5) * 2 * rim] as P3), u => [footWide(u) + rim, th], 6, 6, UP), paint, fb);
    /** 발등 위의 한 점. c는 옆으로 -1~1 */
    const top = (z: number, c: number, lift: number) => { const { cy, h, w } = footAt(z); return new THREE.Vector3(x + c * (w + lift), cy + Math.sqrt(1 - c * c) * (h + lift), z); };
    /** 발등을 가로질러 바닥창까지 내려가는 끈 */
    const across = (z: number, paint: Paint, half = 0.009, lift = 0.005) => k.add(tape([-1, -1, -0.707, 0, 0.707, 1, 1].map((c, i) => (i % 6 ? top(z, c, lift) : top(z, c, lift).setY(0.018))), new THREE.Vector3(0, 0, half)), paint, fb);
    /** 발목을 두르는 끈. tilt만큼 뒤꿈치 쪽이 내려간다. */
    const anklet = (y: number, paint: Paint, half = 0.009, lift = 0.006, tilt = 0) => k.add(sheet(leg, 8, 1, (u, v) => { const a = u * TAU; return [a, y + (v - 0.5) * 2 * half + tilt * Math.cos(a), lift]; }, true), paint, lb);

    if (t === 0) {
      foot(skin);
      if (l.era === 0) continue; // 첫불은 맨발이다
      // 끈 샌들: 얇은 바닥창, 발가락 뒤와 발등의 끈, 발목 끈
      sole(dark(p.leather, 0.25), 0.011, 0.006);
      across(0.1, thong); across(0.028, thong); anklet(0.088, thong, 0.008, 0.006, 0.012);
    } else if (t === 1) {
      // 가죽 한 장으로 발을 싸서 오므리고, 발등의 트인 곳을 끈으로 얽어 발목에서 묶었다
      const hide = soft(blend(p.hide, p.leather, 0.35), 0.45);
      foot(hide, 0.004);
      const open = [[-0.012, 0.5], [0.025, 0.62], [0.065, 0.5], [0.1, 0.04]];
      k.add(grid(open.map(([z, c]) => [-c, 0, c].map(e => top(z, e, 0.0075)))), skin, fb);
      k.add(tape([0, 1, 2, 3, 4].map(i => top(-0.005 + i * 0.024, (i % 2 ? 0.56 : -0.56) * (1 - i * 0.12), 0.0095)), new THREE.Vector3(0, 0, 0.007)), dark(p.strap, 0.5), fb);
      k.add(sheet(leg, 8, 1, (u, v) => [u * TAU, 0.06 + v * (0.05 + 0.014 * (Math.round(u * 8) % 2)), 0.011 + 0.006 * v], true), hide, lb); // 오므린 가장자리
      anklet(0.092, thong, 0.007, 0.0175);
    } else if (t === 2) {
      // 발목까지 오는 가죽신: 앞이 조금 높은 목, 발목과 발등을 조인 끈
      const hide = soft(p.leather, 0.45);
      foot(hide, 0.004); sole(dark(p.leather, 0.4), 0.011, 0.005);
      k.add(sheet(leg, 10, 2, (u, v) => [u * TAU, lerp(0.06, 0.168 + 0.014 * Math.cos(u * TAU), v), 0.012 + 0.005 * v], true), hide, lb);
      anklet(0.118, thong, 0.01, 0.0185, 0.008); across(0.022, thong, 0.01, 0.0075);
      const b = leg((q * Math.PI) / 2, 0.118, 0.022);
      k.add(facet(new THREE.OctahedronGeometry(0.011).translate(b.x, b.y, b.z)), p.metal2, lb, p.shiny);
    } else {
      // 군화: 두꺼운 바닥창에 징을 박고, 가죽끈을 엮어 발목 위(0.16)까지 올려 묶었다. 발가락이 보인다
      const strap = soft(p.leather, 0.3);
      foot(skin); sole(dark(p.leather, 0.45), 0.016, 0.008);
      for (const z of [0.0, 0.052, 0.104]) across(z, strap, 0.008);
      k.add(tape([-0.02, 0.02, 0.06, 0.104].map(z => top(z, 0, 0.0065)), new THREE.Vector3(0.008, 0, 0)), strap, fb);
      [0.085, 0.122, 0.16].forEach((y, i) => anklet(y, strap, 0.008, 0.006, i ? 0 : 0.014));
      k.add(dots([-0.035, 0.035, 0.105].flatMap(z => [-0.02, 0.02].map(dx => new THREE.Vector3(x + dx, -0.002, z))), new THREE.Vector3(0.006, 0, 0), new THREE.Vector3(0, 0, 0.006)), '#aab4bb', fb, METAL);
    }
  }
};

// ---------- 함께 쓰는 색과 작은 도구 ----------

const BRONZE = '#c98a48', BRONZE_DEEP = '#8a5a2c', BRONZE_LIGHT = '#e0b06a', BRASS = '#d9ab4a', RED = '#a8282c';
/** 앞에서 뒤로 돌아간 각 (0이 앞, π가 뒤) */
export const turn = (a: number) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
/** 어깨를 덮은 것이 팔을 따라 들리는 몫. 어깨 천과 어깨 갑옷이 함께 써서 같이 움직인다. */
const armShare = (v: THREE.Vector3) => ease(Math.abs(v.x), 0.16, 0.3) * (0.3 + 0.5 * ease(v.y, 1.45, 1.3));

// ---------- 머리 장비 ----------

/** 양털 모자가 놓이는 자리. 머리카락 위로 넉넉히 띄우고 위쪽을 종처럼 솟게 했다. */
const CAP = surface([[1.72, 0.194, 0.206, -0.0145], [1.76, 0.188, 0.2, -0.0145], [1.81, 0.173, 0.184, -0.0145], [1.86, 0.148, 0.158, -0.0145], [1.905, 0.114, 0.122, -0.0145], [1.945, 0.074, 0.079, -0.0145], [1.972, 0.036, 0.039, -0.0145]]);

/** 머리 장비: 종 모양의 양털 모자, 깃 셋을 꽂은 청동 그릇 투구, 말총 볏을 세운 쇠 투구 */
export const hat: Part = (k, l, p) => {
  if (l.head === 1) { // 챙이 없는 두꺼운 양털 모자. 이마 쪽이 조금 높다
    const felt = '#d9cdb4', rim = (a: number) => 1.757 + 0.021 * Math.cos(a), wool = rough(soft(felt, 0.35), 0.1);
    k.add(sheet(CAP, 20, 6, (u, v) => { const a = u * TAU; return [a, v ? lerp(rim(a) + 0.014, 1.972, (v * 6 - 1) / 5) : rim(a), v ? 0 : 0.009]; }, true), wool, 'head').add(lid(CAP, 1.972, 20, true, 0.012), wool, 'head'); // 맨 아랫줄은 종의 입처럼 벌어진다
    k.add(sheet(CAP, 20, 1, (u, v) => { const a = -u * TAU; return [a, rim(a) + 0.004 * v, 0.009 - 0.03 * v]; }, true), dark(felt, 0.3), 'head'); // 안으로 접힌 가장자리
    k.add(sheet(CAP, 20, 1, (u, v) => { const a = u * TAU; return [a, rim(a) + 0.002 + 0.034 * v, 0.0135 - 0.006 * v]; }, true), rough(soft(dark(felt, 0.14), 0.3), 0.1), 'head'); // 밖으로 접어 올린 두꺼운 단
    return;
  }
  const iron = l.head === 3, metal = iron ? blend(IRON, IRON_DEEP, 0.25) : BRONZE, plate = shaded(metal, (v, n) => ease(v.y, 1.9, 1.66) * 0.35 + ease(n.y, 0.1, -0.8) * 0.35, iron ? IRON_DEEP : BRONZE_DEEP); // 둥근 쇠 투구는 하늘을 비춰 하얗게 날아가기 쉬워 판갑옷보다 어둡게 잡는다
  // 테두리의 높이: 청동 투구는 앞이 조금 높은 그릇이고, 쇠 투구는 귀 뒤에서 목덜미까지 깊게 내려온다
  const rim = (a: number) => (iron ? lerp(1.756 + 0.008 * Math.cos(a), 1.652, ease(turn(a), 1.74, 2.1)) : 1.748 + 0.016 * Math.cos(a));
  k.add(sheet(HELM, 22, 6, (u, v) => { const a = u * TAU, y = lerp(rim(a), 1.915, v); return [a, y, iron ? 0.004 * ease(y, 1.74, 1.66) : 0]; }, true), plate, 'head', METAL);
  k.add(lid(HELM, 1.915, 22, true, 0.012), metal, 'head', METAL);
  // 볼 가리개: 위에서 아래로 [높이(0이면 테두리 바로 밑), 앞쪽 각, 뒤쪽 각, 띄움]. 눈과 입 쪽은 파이고 턱으로 갈수록 얼굴에 붙는다
  const cheeks: [number, number, number, number][] = iron
    ? [[0, 0.92, 1.5, -0.002], [1.7, 0.8, 1.5, -0.012], [1.65, 0.6, 1.46, -0.027], [1.6, 0.62, 1.36, -0.042], [1.555, 0.85, 1.2, -0.056]]
    : [[0, 0.98, 1.5, -0.002], [1.7, 0.8, 1.5, -0.012], [1.65, 0.8, 1.42, -0.027], [1.6, 0.95, 1.28, -0.04]];
  for (const q of [-1, 1]) k.add(grid(cheeks.map(([y, af, ab, lift]) => (q > 0 ? [ab, (af + ab) / 2, af] : [af, (af + ab) / 2, ab]).map(a => HELM(q * a, y || rim(q * a) + 0.004, lift)))), shaded(iron ? IRON_LIGHT : BRONZE_LIGHT, v => ease(v.y, 1.72, 1.56) * 0.3, iron ? IRON : BRONZE), 'head', METAL); // 아래를 보는 면이라 땅빛이 비친다. 투구보다 밝게 칠해 맞춘다
  // 턱끈
  const [sx, sy] = iron ? [0.108, 1.562] : [0.127, 1.602];
  k.add(tape([[sx, sy, 0.064], [0.075, 1.55, 0.092], [0, 1.543, 0.107], [-0.075, 1.55, 0.092], [-sx, sy, 0.064]].map(([x, y, z]) => new THREE.Vector3(x, y, z)), new THREE.Vector3(0, 0.006, 0)), p.strap, 'head');
  if (!iron) {
    k.add(sheet(HELM, 22, 1, (u, v) => { const a = u * TAU; return [a, rim(a) + 0.02 * v, 0.005]; }, true), BRONZE_LIGHT, 'head', METAL); // 두툼한 테두리
    k.add(sheet(HELM, 8, 2, (u, v) => { const a = lerp(TAU - 1.95, 1.95, u), w = Math.sin(u * Math.PI) ** 0.5; return [a, rim(a) - 0.03 * v, 0.005 + 0.032 * v * v * w]; }), plate, 'head', METAL); // 짧은 목 가리개
    k.add(ball(0.02, 0, 1.936, -0.0145, 1, 0.85, 1, 6), BRONZE_LIGHT, 'head', METAL); // 꼭대기의 작은 혹
    // 혹에 꽂은 곧은 깃 셋(높이 0.28). 가운데는 붉고 양쪽은 검다
    for (const i of [-1, 0, 1]) k.add(sweep([[i * 0.012, 1.93, -0.0145], [i * 0.05, 2.07, -0.022], [i * 0.086, 2.21, -0.034]], t => [0.005 + 0.02 * Math.sin((0.12 + 0.88 * t) * Math.PI) ** 0.7, 0.0035], 4, 5, new THREE.Vector3(0, 0, 1)), i ? shaded('#2b2624', v => ease(v.y, 2.2, 2) * 0.4, '#56504c') : shaded(RED, v => ease(v.y, 2.15, 1.95) * 0.35), 'head');
    return;
  }
  // 이마의 놋쇠 띠: 앞으로 조금 내민 차양
  const peak = (a: number) => 0.018 * Math.cos((a / 1.3) * (Math.PI / 2)) ** 0.5;
  k.add(sheet(HELM, 8, 1, (u, v) => { const a = lerp(1.3, -1.3, u); return [a, 1.786, 0.002 + peak(a) * v]; }), BRASS, 'head', METAL);
  k.add(sheet(HELM, 8, 1, (u, v) => { const a = lerp(1.3, -1.3, u); return [a, 1.786 - 0.02 * v, 0.002 + peak(a)]; }), dark(BRASS, 0.15), 'head', METAL);
  // 뒤로 뻗은 넓은 목 가리개. 등에 멘 방패를 뚫지 않게 0.08보다 조금 짧고 아래로 처진다
  k.add(sheet(HELM, 10, 2, (u, v) => { const a = lerp(Math.PI + 1.1, Math.PI - 1.1, u), w = Math.sin(u * Math.PI) ** 0.9; return [a, rim(a) - 0.034 * v * w, 0.004 + 0.058 * v * w]; }), plate, 'head', METAL);
  // 앞뒤로 선 붉은 말총 볏(높이 0.10). 양 끝은 낮아지며 투구에 붙는다
  const crest = Array.from({ length: 10 }, (_, i) => {
    const s = i / 9, th = lerp(-0.85, 1.4, s), h = 0.1 * Math.sin(s * Math.PI) ** 0.35, c = Math.cos(th), sn = Math.sin(th), y = 1.72 + 0.198 * c, z = -0.0145 - 0.191 * sn;
    return [[-0.018, 0], [-0.028, h], [0.028, h], [0.018, 0]].map(([x, up]) => new THREE.Vector3(x, y + up * c, z - up * sn));
  });
  k.add(grid(crest), shaded(RED, v => ease(Math.hypot(v.y - 1.72, v.z + 0.0145), 0.3, 0.2) * 0.55, '#4d1416'), 'head');
};

// ---------- 몸 장비 ----------

/** 가슴(앞)이나 등(back)에서 옆으로 x만큼 떨어진 몸 겉면의 점 */
const onChest = (x: number, y: number, lift: number, back = false): THREE.Vector3 => {
  const a = Math.asin(clamp(x / BODY(Math.PI / 2, y, lift).x, -1, 1));
  return BODY(back ? Math.PI - a : a, y, lift);
};
/** 어깨 갑옷은 목 쪽 끝이 가슴에 붙고 바깥 끝은 위팔을 그대로 따른다. 천보다 단단해서, 팔을 들거나 뒤로 당기면 경첩처럼 함께 들려야 어깨가 판을 뚫지 않는다. */
const guardBind: Bind = v => { const s = ease(Math.abs(v.x), 0.165, 0.25); return [['chest', 1 - s], [v.x > 0 ? 'upperArmL' : 'upperArmR', s]]; };
/** 가죽 자락 한 가닥: 가운데를 한 번 꺾어 자락의 곡선을 따르고 끝은 뾰족하다 */
const TAB: Cell = [[0, 0.1, 0.12, 0.9, 0.12, 0.9, 0.56, 0.1, 0.56], [0, 0.1, 0.56, 0.9, 0.56, 0.9, 1, 0.1, 1], [1, 0.5, 0, 0.9, 0.12, 0.1, 0.12]];

/** 몸 장비: 버들로 엮은 네모 가슴판, 네모 청동 가슴판과 등판에 가죽 자락, 가로 쇠띠를 겹친 판갑옷 */
export const armor: Part = (k, l, p) => {
  const t = l.body;
  if (t < 3) {
    const X = 0.12, Y0 = 1.15, Y1 = 1.39, L = 0.027;
    /** 네모판(너비와 높이 0.24)의 격자 점. 등판은 바깥에서 볼 때 같은 방향이 되도록 좌우를 뒤집는다. */
    const board = (cols: number, rows: number, back: boolean, lift: (u: number, v: number) => number) =>
      Array.from({ length: rows + 1 }, (_, j) => Array.from({ length: cols + 1 }, (_, i) => onChest((back ? -1 : 1) * lerp(-X, X, i / cols), lerp(Y0, Y1, j / rows), lift(i / cols, j / rows), back)));
    /** 판의 가장자리를 두른 테 */
    const frame = (back: boolean, lift: number, w: number, paint: Paint, mat: number) => {
      const s = back ? -1 : 1, line = [0, 0.25, 0.5, 0.75, 1];
      for (const y of [Y0 + w, Y1 - w]) k.add(tape(line.map(u => onChest(s * lerp(-X, X, u), y, lift, back)), new THREE.Vector3(0, -w, 0)), paint, TORSO, mat);
      for (const x of [-X + w, X - w]) k.add(tape(line.map(u => onChest(x, lerp(Y0, Y1, u), lift, back)), new THREE.Vector3(s * w, 0, 0)), paint, TORSO, mat);
    };
    // 가죽끈 넷: 어깨끈 둘은 목 가까이에서 어깨를 넘고, 옆구리끈 둘은 겨드랑이 밑을 돈다. 엮은 판은 등 가운데의 고리로, 청동판은 등판으로 이어진다
    const hide = soft(t === 1 ? p.strap : dark(p.leather, 0.1), 0.35), top = l.era === 0 ? 1.492 : 1.476, up = (v: THREE.Vector3) => new THREE.Vector3(0, Math.max(0, v.y - 1.43) * 4, v.z);
    for (const q of [-1, 1]) {
      const end: P3[] = t === 1 ? [pt(onChest(q * 0.06, 1.35, 0.022, true)), pt(onChest(0, 1.275, 0.022, true))] : [pt(onChest(q * 0.085, Y1 - 0.01, L + 0.006, true))];
      k.add(lace([pt(onChest(q * 0.085, Y1 - 0.01, L + 0.006)), pt(onChest(q * 0.1, 1.437, 0.026)), [q * 0.106, top + 0.002, 0.076], [q * 0.108, top, 0], [q * 0.106, top + 0.002, -0.072], pt(onChest(q * 0.1, 1.437, 0.026, true)), ...end], 0.012, 14, up), hide, TORSO);
      const side: [number, number][] = t === 1 ? [[0.52, 1.2], [1, 1.2], [1.57, 1.212], [2.2, 1.24], [2.75, 1.265], [Math.PI, 1.275]] : [[0.52, 1.22], [1.05, 1.22], [1.57, 1.22], [2.1, 1.22], [Math.PI - 0.52, 1.22]];
      k.add(lace(side.map(([a, y]) => pt(BODY(q * a, y, 0.023))), 0.011, 10, radial), hide, TORSO);
    }
    if (t === 1) { // 버들가지를 엮은 판과 굵은 가지로 두른 테
      k.add(tiles(board(6, 12, false, () => L), (i, j) => ((i + j) % 2 ? '#b89a62' : '#8f7446')), null, TORSO);
      frame(false, L + 0.005, 0.009, '#6f5a36', 0);
      if (l.job !== 'gatherer') mount(k, BODY, Math.PI, 1.275, 0.027, () => k.add(new THREE.TorusGeometry(0.02, 0.0065, 4, 8), dark(p.strap, 0.35), 'chest'));
      return;
    }
    // 가운데가 도톰한 청동판 둘. 테를 두르고 가운데에 둥근 돋을새김을 놓았다. 비늘 무늬는 쓰지 않는다
    const bronze = shaded(BRONZE, (v, n) => ease(n.y, 0.1, -0.8) * 0.35 + ease(v.y, 1.33, 1.16) * 0.2, BRONZE_DEEP);
    for (const back of [false, true]) {
      k.add(grid(board(4, 4, back, (u, v) => L + 0.009 * (1 - (2 * u - 1) ** 2) * (1 - (2 * v - 1) ** 2))), bronze, TORSO, METAL);
      frame(back, L + 0.007, 0.011, BRONZE_LIGHT, METAL);
      mount(k, BODY, back ? Math.PI : 0, (Y0 + Y1) / 2, L + 0.012, () => k.add(new THREE.CircleGeometry(0.036, 10), BRONZE_LIGHT, 'chest', METAL));
    }
    // 허리 아래로 드리운 가죽 자락 두 겹
    k.add(band(KILT, 0.752, 0.992, 24, TAB, [p.leather, dark(p.leather, 0.3)], 0.005), null, SB);
    k.add(band(KILT, 0.872, 0.992, 24, TAB, [blend(p.leather, p.hide, 0.45), dark(p.leather, 0.15)], 0.009, TAU / 48, TAU + TAU / 48), null, SB);
    return;
  }
  // 가로 쇠띠 여섯: 위의 띠가 아래 띠를 덮는다. 띠 하나의 높이는 0.055
  const L = 0.022, steel = (tone: string, y0: number, y1: number) => shaded(tone, (v, n) => ease(v.y, y0, y1) * 0.4 + ease(n.y, 0.1, -0.8) * 0.3, IRON_DEEP);
  for (let i = 0; i < 6; i++) {
    const y0 = 1.036 + i * 0.055, h = i < 5 ? 0.063 : 0.055;
    k.add(sheet(BODY, 28, 1, (u, v) => [u * TAU, y0 + h * v, L + 0.009 * (1 - v)], true), steel(i % 2 ? IRON : IRON_LIGHT, y0 + 0.015, y0 + h), TORSO, METAL);
  }
  // 앞뒤 가운데에서 띠의 두 끝을 묶는 놋쇠 고리. 등 쪽은 긴 겉옷에 덮이면 만들지 않는다
  for (const c of l.cloak > 1 ? [0] : [0, Math.PI]) k.add(dots([1, 2, 3, 4, 5].flatMap(i => [-1, 1].map(q => BODY(c + q * 0.075, 1.066 + i * 0.055, L + 0.0085))), new THREE.Vector3(0.009 * Math.cos(c), 0, 0), new THREE.Vector3(0, 0.011, 0)), BRASS, TORSO, METAL);
  // 가슴과 등의 윗판. 아래쪽은 겨드랑이 가까이까지 넓혀서 맨 위 띠와 어깨 띠 사이로 옷이 비치지 않게 한다
  const neck = (a: number) => 1.448 + 0.026 * Math.cos(a) ** 2, upper = steel(IRON_LIGHT, 1.5, 1.3);
  for (const c of [0, Math.PI]) k.add(sheet(BODY, 6, 2, (u, v) => { const a = c + lerp(-0.88, 0.88, u) * lerp(1.38, 1, v); return [a, lerp(1.36, neck(a), v), L + 0.008]; }), upper, TORSO, METAL);
  for (const q of [-1, 1]) {
    const hidden = q > 0 && l.cloak > 0; // 겉옷이 덮는 왼어깨는 겉옷 밑으로 비치는 맨 아래 띠만 만든다
    // 그 아래로 위팔을 앞뒤로 감싼 띠 셋. 소매와 똑같이 위팔만 따라야 팔을 크게 들 때 소매가 띠를 뚫고 나오지 않는다
    const arm = ARM(q), mid = (q * Math.PI) / 2;
    [1.345, 1.292, 1.24].forEach((y0, i) => {
      if (!hidden || i === 2) k.add(sheet(arm, 7, 1, (u, v) => [mid + lerp(-1.92, 1.92, u), y0 + 0.065 * v, lerp(0.03, i ? 0.021 : 0.012, v)]), steel(i % 2 ? IRON_LIGHT : IRON, y0 + 0.015, y0 + 0.065), `upperArm${sideOf(q)}`, METAL);
    });
    if (hidden) continue;
    // 어깨 위를 앞뒤로 휘어 덮은 넓은 띠: 옆으로 가며 [x, 솟은 높이, 앞뒤 너비]
    const cap = Array.from({ length: 7 }, (_, j) => {
      const th = q * lerp(1.4, -1.4, j / 6);
      return [[0.165, 0.108, 0.148], [0.215, 0.106, 0.132], [0.265, 0.11, 0.114], [0.32, 0.086, 0.092], [0.352, 0.048, 0.054]].map(([x, ry, rz]) => new THREE.Vector3(q * x, 1.37 + ry * Math.cos(th), rz * Math.sin(th) + 0.004));
    });
    k.add(grid(cap), upper, guardBind, METAL);
    // 놋쇠 경첩 여덟: 어깨 띠의 앞뒤에 하나씩, 윗판과 어깨 띠가 만나는 곳에 하나씩
    for (const f of [-1, 1]) {
      const n = new THREE.Vector3(0, 0.54, f * 0.84), c = new THREE.Vector3(q * 0.24, 1.37 + 0.102 * Math.cos(1), f * 0.117 * Math.sin(1) + 0.004).addScaledVector(n, 0.005);
      k.add(dots([c], new THREE.Vector3(0.013, 0, 0), new THREE.Vector3(0, n.z, -n.y).multiplyScalar(0.018)), BRASS, guardBind, METAL);
      if (f > 0 || !l.cloak) mount(k, BODY, f > 0 ? q * 0.6 : Math.PI - q * 0.6, 1.405, L + 0.0125, () => k.add(new THREE.PlaneGeometry(0.024, 0.034), BRASS, 'chest', METAL)); // 등 쪽 경첩은 겉옷에 덮이면 만들지 않는다
    }
  }
};

// ---------- 어깨에 걸치는 천과 겉옷 ----------

/** 왼어깨와 등을 덮고 오른어깨에서 여미는 외투가 놓이는 자리. 왼팔을 감싸도록 왼쪽으로 치우쳐 있다. */
export const SHAWL = surface([[1.05, 0.275, 0.215, 0, 0.045], [1.2, 0.3, 0.215, 0, 0.045], [1.3, 0.31, 0.21, 0, 0.045], [1.4, 0.305, 0.19, 0, 0.045], [1.45, 0.255, 0.165, 0, 0.072], [1.49, 0.13, 0.105, 0, 0]]);
/** 어깨에 걸친 천의 격자 줄 수 */
export const DRAPE = 4;
/**
 * 어깨에 걸친 천의 격자 줄: 아래 끝, 가운데, 어깨 바로 아래(1.395), 둥근 어깨를 넘는 높이(1.452), 목.
 * 줄이 고르면 어깨가 천을 뚫고 나오고, 어깨 아래의 줄이 없으면 어깨에서 천이 모나게 꺾인다.
 * raise가 있으면(판갑옷 위) 목 둘레를 그만큼 올리고 가운데 줄을 어깨 가까이 둔다.
 */
export const drape = (low: (a: number) => number, lift: number, a0 = 0, a1 = TAU, raise = 0): At => (u, v) => {
  const a = lerp(a0, a1, u), j = Math.round(v * DRAPE), y = low(a), top = Math.max(1.452, y), under = Math.max(y, Math.min(top, 1.395)), mid = lerp(y, under, 0.5);
  return [a, j > 3 ? 1.487 + raise : j > 2 ? top : j > 1 ? under : j ? (raise ? Math.max(mid, Math.min(top, 1.39)) : mid) : y, lift];
};
/** 외투는 왼팔을 덮은 곳은 왼팔을, 등 쪽은 망토 뼈를, 나머지는 가슴을 따라 움직인다. 팔 뒤와 팔꿈치 아래로 늘어진 자락은 팔을 따르지 않는다. */
export const shawlBind: Bind = v => {
  const left = (v.x > 0 ? armShare(v) : 0) * ease(v.z, -0.19, -0.1) * ease(v.y, 0.98, 1.1), rest = 1 - left;
  const back = ease(v.z, -0.04, -0.15) * ease(v.y, 1.42, 1.3), right = ease(-v.x, 0.2, 0.31) * 0.45;
  return [['upperArmL', left], ['upperArmR', rest * (1 - back) * right], ['chest', rest * (1 - back) * (1 - right)], ...weigh(CAPE, v, rest * back)];
};
/** 짧은 외투의 아래 끝: 오른어깨의 고리에서 가슴을 비껴 내려가 왼팔과 등을 덮는다. 오른팔 쪽은 목 가까이의 좁은 띠만 남는다. */
export const SHORT = around([[0, 1.33], [0.9, 1.215], [1.6, 1.2], [2.3, 1.11], [3.14, 1.08], [3.75, 1.1], [4.05, 1.2], [4.35, 1.44], [5.2, 1.44], [5.5, 1.4]]);
/** 몸 장비 위로 어깨 천을 띄우는 값: [띄움, 목 둘레를 더 올리는 높이] */
const over = (l: Look): [number, number] => (l.body === 3 ? [0.034, 0.015] : l.body ? [0.022, 0] : [0.016, 0]);
/**
 * 어깨에 두른 천 한 장. 오른어깨에서 여민다.
 * trim을 주면 아래 끝을 따라 좁은 줄을 짜 넣는다. 줄은 from에서 to까지의 칸에만 넣는다(등 뒤로 자락이 이어지는 겉옷은 앞쪽에만).
 * more만큼 더 띄운다(굴뚝 시대의 두꺼운 겉옷 위).
 */
export function shawl(k: SkinKit, l: Look, s: Surface, cols: number, paint: Paint | null, low: (a: number) => number, trim?: Paint, from = -2, to = cols * 0.67, more = 0): At {
  const [base, raise] = over(l), lift = base + more;
  // 판갑옷 위에서는 오른어깨의 좁은 띠가 어깨판 밑으로 파고들지 않게 목 가까이로 걷어 올린다
  const edge = l.body === 3 ? (a: number) => lerp(low(a), Math.max(low(a), 1.482), ease(a, 4.2, 4.4) * ease(a, 5.45, 5.25)) : low;
  const at = drape(edge, lift, 0, TAU, raise);
  if (paint !== null) k.add(sheet(s, cols, DRAPE, at, true, true), paint, shawlBind);
  if (trim) {
    const n = Math.round(to - from), step = TAU / cols;
    k.add(sheet(s, n, 1, (u, v) => { const a = (from + u * n) * step, y = edge(a); return [a, y + Math.min(0.018 + 0.016 * v, (1.452 - y) * (0.3 + 0.3 * v)), lift + 0.0035]; }, false, true), trim, shawlBind);
  }
  return at;
}
/** 양털 타래 세 가지. 옆은 서로 붙고 아래 끝만 길이와 뾰족한 자리가 달라서, 줄지어 놓으면 들쭉날쭉한 털 층이 된다. */
const TUFTS: Cell[] = [
  [[1, 0, 1, 0, 0.5, 0.45, 0.05, 1, 0.55, 1, 1]],
  [[1, 0, 1, 0, 0.62, 0.6, 0.22, 1, 0.5, 1, 1]],
  [[1, 0, 1, 0, 0.4, 0.3, 0.12, 0.75, 0.3, 1, 0.6, 1, 1]],
];
/**
 * 털을 밖으로 한 양 가죽 한 장. 조금 어두운 바탕 위에 털 타래를 세 층으로 얹는다. 층마다 타래의 길이가 달라 비늘처럼 가지런해 보이지 않는다.
 * at은 어깨 천의 격자 자리(drape), only는 타래를 얹을 칸이다.
 */
export function fleece(k: SkinKit, s: Surface, cols: number, at: At, tone: string, closed: boolean, only?: number[]): void {
  k.add(sheet(s, cols, DRAPE, at, closed, true), soft(dark(tone, 0.2), 0.3), shawlBind);
  const all = only ?? Array.from({ length: cols }, (_, i) => i);
  for (let j = 0; j < 3; j++) TUFTS.forEach((cell, t) => {
    const some = all.filter(i => (i * 5 + j * 2 + (i >> 1)) % 3 === t);
    if (some.length) k.add(inlay(s, cols, (u, v) => at(u, (j + v) / DRAPE), cell, ['#000000', (j + t) % 2 ? dark(tone, 0.07) : tone], 1, 0.004, some), null, shawlBind);
  });
}
/** 오른어깨의 여밈 자리에 장식을 놓는다. */
export function pin(k: SkinKit, l: Look, s: Surface, make: () => void, more = 0): void {
  const [lift, raise] = over(l);
  mount(k, s, 5.5, 1.425 + raise, lift + more + 0.008, make, 0.7);
}
/** 둥근 고리에 바늘을 지른 여밈 장식 */
export const ringPin = (k: SkinKit, color: string, mat: number): SkinKit => k.add(new THREE.TorusGeometry(0.024, 0.0065, 4, 10), color, 'chest', mat).add(facet(new THREE.BoxGeometry(0.07, 0.008, 0.008)), color, 'chest', mat);

const COLS = 32, STEP = TAU / COLS;
/** 등 가운데의 문양 자리. 여기서는 주름을 편다. */
const calm = (a: number, y: number) => ease(Math.PI - turn(a), 0.56, 0.4) * ease(y, 0.8, 0.86) * ease(y, 1.2, 1.14);
/**
 * 겉옷이 놓이는 자리: 어깨는 SHAWL과 같고 아래로는 등 뒤로 퍼져 내려간다. 등 자락에는 격자 한 칸 걸러 마루와 골이 지는 세로 주름이 있고, 주름마다 깊이가 조금씩 다르다.
 * 등 쪽은 옆보다 덜 퍼지게 해서, 등에 멘 방패(romeArms.ts) 밑에 자락이 깔린다. flat이면 등 가운데의 문양 자리에서 주름을 편다.
 */
const wrap = (flat: boolean) => surface([[0.4, 0.44, 0.32, 0, 0], [0.55, 0.41, 0.3, 0, 0], [0.8, 0.365, 0.272, 0, 0.01], [1.05, 0.325, 0.255, 0, 0.03], [1.2, 0.31, 0.225, 0, 0.045], [1.3, 0.31, 0.21, 0, 0.045], [1.4, 0.305, 0.19, 0, 0.045], [1.45, 0.255, 0.165, 0, 0.072], [1.49, 0.13, 0.105, 0, 0]],
  (a, y) => 1 + Math.max(0, 1.28 - y) * 0.075 * Math.cos((a - Math.PI) * (COLS / 2)) * (0.72 + 0.28 * Math.cos(a * 3 + 0.6)) * (flat ? 1 - calm(a, y) : 1));
const WRAP = wrap(false), EMBLEM = wrap(true);
/** 양털 가죽의 아래 끝: 어깨와 등 위쪽만 덮는다. */
const HIDE = around([[0, 1.36], [0.9, 1.25], [1.6, 1.22], [2.3, 1.2], [3.14, 1.19], [3.75, 1.21], [4.05, 1.27], [4.35, 1.44], [5.2, 1.44], [5.5, 1.41]]);

/** 겉옷: 양털이 달린 가죽, 오른어깨에서 고리로 여민 네모난 모직 외투, 금빛 가장자리의 긴 붉은 외투. 바구니를 진 채집가는 등 자락을 바구니 위로 걷어 올린다. */
export const cloak: Part = (k, l, p) => {
  const t = l.cloak, [lift] = over(l), basket = l.job === 'gatherer';
  const tuck = (low: (a: number) => number) => (basket ? (a: number) => lerp(low(a), Math.max(low(a), 1.4), ease(turn(a), 1.9, 2.4)) : low);
  if (t === 1) { // 털을 밖으로 한 양 가죽. 끝이 들쭉날쭉하고 가장자리로 가죽 안쪽이 비친다. 뼈 비녀로 여민다
    const low = tuck(a => HIDE(a) + 0.03 * (Math.abs(Math.round(a / STEP)) % 2) * ease(a, 0.2, 0.6) * ease(a, 4.3, 4));
    // 오른어깨의 좁은 띠에는 털 타래를 얹지 않는다
    fleece(k, WRAP, COLS, shawl(k, l, WRAP, COLS, null, low), '#d8cdb5', true, Array.from({ length: COLS }, (_, i) => i).filter(i => i < 22 || i > 28));
    k.add(sheet(WRAP, 24, 1, (u, v) => { const a = lerp(-3 * STEP, 21 * STEP, u); return [a, low(a) - 0.02 + 0.03 * v, lift - 0.005]; }), soft(p.hide, 0.4), shawlBind);
    pin(k, l, WRAP, () => k.add(facet(new THREE.CylinderGeometry(0.0075, 0.0075, 0.062, 5).rotateZ(1.1)), BONE, 'chest'));
    return;
  }
  // 넓은 면이라 붉은색은 빛바랜 꼭두서니 빛으로, 모직 외투는 그보다 어두운 밤빛으로 칠한다
  const long = t === 3, color = long ? MADDER : '#874d3e', deep = dark(color, 0.5), pale = blend(color, '#ecdcc6', 0.4), trim = soft(p.gold, 0.35), yarn = soft(blend(color, '#d8cdb3', 0.62), 0.3), low = tuck(SHORT), S = long ? EMBLEM : WRAP;
  shawl(k, l, S, COLS, soft(color, 0.4), low, long ? undefined : yarn, -4, 11);
  if (long) pin(k, l, S, () => k.add(facet(new THREE.CylinderGeometry(0.027, 0.031, 0.01, 8).rotateX(Math.PI / 2)), p.gold, 'chest', METAL));
  else pin(k, l, S, () => ringPin(k, BRONZE, METAL));
  if (long) k.add(sheet(S, 15, 1, (u, v) => { const a = lerp(28 * STEP, 43 * STEP, u); return [a, low(a) + 0.03 * v, lift + 0.004]; }, false, true), trim, shawlBind); // 앞자락의 금빛 가장자리
  if (basket) return;
  // 등 뒤로 늘어진 자락. 네모난 천이라 두 귀가 가운데보다 조금 더 내려온다. 끝의 높이는 모직 외투 0.72, 긴 외투 0.40
  // 끝단에서 위로: 긴 외투는 금빛 가장자리 한 줄, 모직 외투는 밝은 털실로 짠 줄 둘(사이에 바탕 한 줄)
  const i0 = 11, i1 = 21, H = long ? 0.42 : 0.74, R = long ? 9 : 5, EDGE = long ? [0, 0.04] : [0, 0.03, 0.052, 0.072], E = EDGE.length - 1;
  const hem = (a: number) => H - 0.04 * ((a - Math.PI) / (i1 * STEP - Math.PI)) ** 4;
  const rowY = (a: number, j: number) => (j < E ? hem(a) + EDGE[j] : lerp(hem(a) + EDGE[E], low(a), (j - E) / R));
  const fall = (as: number[], j0: number, j1: number) => sheet(S, as.length - 1, j1 - j0, (u, v) => { const a = as[Math.round(u * (as.length - 1))]; return [a, rowY(a, j0 + Math.round(v * (j1 - j0))), lift]; }, false, true);
  const A = Array.from({ length: i1 - i0 + 1 }, (_, i) => (i0 + i) * STEP), B = long ? [A[0] + 0.05, ...A.slice(1, -1), A[A.length - 1] - 0.05] : A;
  // 주름의 골은 어둡게, 마루는 조금 밝게 칠한다. 어깨에서 내려올수록 주름이 깊어진다
  k.add(dye(fall(B, E, E + R), B.length, (i, j) => {
    const a = B[i], y = rowY(a, E + j), f = Math.min(1, (low(a) - y) / (long ? 0.3 : 0.16)) * (long ? 1 - calm(a, y) : 1), valley = 0.5 - 0.5 * Math.cos((a - Math.PI) * (COLS / 2));
    return blend(blend(color, pale, 0.3 * f * (1 - valley)), deep, 0.85 * f * valley);
  }), null, shawlBind);
  for (let j = 0; j < E; j++) k.add(fall(B, j, j + 1), j % 2 ? soft(color, 0.3) : long ? trim : yarn, shawlBind);
  if (!long) return;
  for (const as of [[A[0], B[0]], [B[B.length - 1], A[A.length - 1]]]) k.add(fall(as, 0, E + R), trim, shawlBind);
  k.add(stamp(l.faction, (x, y) => S(Math.PI + x * 0.3, 0.99 + y * 0.125, lift + 0.007), 0.3), p.gold, shawlBind); // 등의 문양
};
