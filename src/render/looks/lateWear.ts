import * as THREE from 'three';
import type { Look, Pal } from '../heroBody';
import { ARM, BASKET, BODY, dark, HELM, LEG, mantleBind, pt, radial, SB, sideOf, soft, STRAW } from '../heroForm';
import { armBind, blend, legBind, METAL, shaded, SOFT, TORSO, type Paint, type SkinKit } from '../rig';
import { ball, band, clamp, ease, facet, lerp, lid, shell, surface, sweep, TAU, type Cell, type P3, type Surface } from '../sculpt';
import { bareShoulders, boots, comb, HIPS, NECK, over, pouch, spaulder } from './lateGear';
import { wicker } from './romeJobs';
import { grid, IRON, lace, mount, sheet, stamp, streak, tape, type At } from './romeKit';
import type { CivLook, Part } from './types';

// 굴뚝과 번갯불 시대의 평소 차림(l.late가 1, 2). 네 문명이 같은 옷본을 쓰고, 여밈과 깃과 소매의 꼴, 빛깔, 모자, 덧차림을 문명이 고른다(Cut).
// 굴뚝은 무릎 위까지 내려오는 긴 겉옷과 모자(세로로 긴 윤곽), 번갯불은 허리에서 끝나는 짧은 웃옷과 바지, 주머니, 배낭(어깨가 각지고 허리가 짧은 윤곽)이다.
// l.era는 2 그대로여서 머리카락과 옛 장비(1~3등급)는 큰길 모습으로 그 위에 입는다. 실제 군대의 제복과 표식은 쓰지 않는다.

/** 한 시대의 한 벌을 정하는 값 */
export interface Cut {
  /** 겉감과 그 그늘(주름 골과 가선), 자락의 안감, 깃 안쪽과 소맷부리의 빛, 바지, 허리띠, 단추와 띠쇠 */
  cloth: string; deep: string; lining: string; trim: string; legs: string; belt: string; stud: string;
  /** 매듭 단추와 소매를 묶은 끈의 빛. 없으면 stud와 trim */
  knot?: string;
  /** 앞섶: double 두 줄 단추로 겹쳐 여밈, single 가운데에서 한 줄 단추, cross 왼자락을 오른 옆구리로 엇갈려 여밈, zip 가운데를 곧게 잠금 */
  front: 'double' | 'single' | 'cross' | 'zip';
  /** 깃: stand 앞이 트인 세운 깃, fold 접어 내린 깃, band 낮은 띠 깃, cross 엇갈린 깃, round 둥근 목둘레에 댄 단 */
  collar: 'stand' | 'fold' | 'band' | 'cross' | 'round';
  /** 단추: disk 둥근 쇠 단추, knot 매듭 단추 */
  button: 'disk' | 'knot' | 'none';
  /** 소맷부리: turn 접어 올린 단, tie 넓은 소매를 끈으로 묶음, band 좁은 단, roll 팔꿈치 위로 걷어 올림(말린 단에 안감 빛이 보인다) */
  sleeve: 'turn' | 'tie' | 'band' | 'roll';
  /** 긴 겉옷의 자락 끝 높이. 없으면 허리에서 끝나는 짧은 웃옷이다. */
  hem?: number;
  /** 각진 어깨 덧판(짧은 웃옷) */
  square?: boolean;
  /** 정강이를 감은 천의 빛, 허벅지 옆의 주머니 */
  wraps?: string; cargo?: boolean;
  /** 발 장비가 없을 때의 신: 가죽 빛, 목 높이, 접어 내린 목의 안쪽 빛 */
  shoe: [hide: string, top: number, cuff?: string];
  /** 배낭의 천 빛. 주면 등에 배낭을 진다. 바구니를 진 채집가와 겉옷을 걸친 사람은 지지 않는다. */
  pack?: string;
  /** 옛 몸 장비 밑에서 옷을 줄이는 단계: plated 단계에서는 어깨와 위팔을 팔에 붙이고, tuck 단계에서는 자락을 몸에 붙인다. caped면 왼팔 위쪽이 망토 밑에 든다. */
  under?: { plated?: number; tuck?: number; caped?: boolean };
  /** 모자의 빛, 그리고 머리 장비가 없을 때 쓰는 이 문명의 모자. soldier면 전사의 것이라 볏이나 문양을 단다. */
  felt: string;
  cap: (k: SkinKit, l: Look, p: Pal, felt: string, tie: string, soldier: boolean) => void;
  /** 문명만의 덧차림: 망토, 구슬 깃, 목수건. 옷을 다 입힌 뒤에 그린다. */
  extra?: Part;
}
/** 문명이 큰길까지 쓰던 것 가운데 새 차림이 이어 쓰는 것: 옛 발 장비(1~3등급)의 신, 옷단과 바구니에 두르는 무늬 */
export interface Wardrobe { shoes: Part; cell: Cell }

/** 주름의 수, 몸통 옷의 띄움, 속자락이 겉자락 밑으로 들어간 폭 */
const FOLDS = 7, L = 0.014, LAP = 0.14;
/** 긴 겉옷의 자락이 놓이는 자리. 큰 주름 일곱이 끝단으로 갈수록 깊어진다. 주름의 마루를 이은 매끈한 면은 HIPS다. */
const COAT = surface([[0.45, 0.292, 0.214], [0.55, 0.288, 0.21], [0.66, 0.279, 0.202], [0.76, 0.264, 0.19], [0.87, 0.238, 0.166], [0.97, 0.207, 0.143], [1, 0.2, 0.138]], (a, y) => 1 + Math.max(0, 0.93 - y) * 0.15 * Math.cos(a * FOLDS + 0.4));
/** 높은 모자가 놓이는 자리: 이마를 두른 테에서 곧게 올라가 꼭대기에서 굴뚝 머리처럼 조금 벌어진다. */
export const STACK = surface([[1.74, 0.192, 0.203, -0.0145], [1.78, 0.188, 0.199, -0.0145], [1.84, 0.177, 0.187, -0.0145], [1.91, 0.171, 0.18, -0.0145], [1.99, 0.177, 0.186, -0.0145]]);
/** 위가 평평한 낮은 모자의 몸통 */
export const CROWNED = surface([[1.74, 0.19, 0.201, -0.0145], [1.79, 0.186, 0.197, -0.0145], [1.85, 0.178, 0.188, -0.0145], [1.9, 0.166, 0.176, -0.0145]]);
/** 등에 진 배낭이 놓이는 자리: 모서리가 둥근 네모. 뒤로 물러난 깊이는 hero.ts가 등에 멘 무기를 그만큼 밀어내는 데 쓴다. */
export const RUCK = surface([[1.0, 0.1, 0.046, -0.216], [1.05, 0.128, 0.06, -0.226], [1.2, 0.132, 0.064, -0.23], [1.32, 0.126, 0.06, -0.226], [1.37, 0.108, 0.05, -0.218]], a => 1 / (Math.cos(a) ** 4 + Math.sin(a) ** 4) ** 0.25);
export const RUCK_DEPTH = 0.115;
/** 새 시대의 겉옷(4, 5등급)이 등 뒤로 나온 깊이. 등에 멘 방패와 무기가 덧깃을 뚫지 않게 그만큼 물린다. */
export const CAPE_DEPTH = 0.1;
/** 옛 몸 장비와 새 몸 장비 위로 끈을 띄우는 값(단계별) */
const OVERS = [0, 0.02, 0.02, 0.022, 0.03, 0.036];

/** 겉자락 끝이 지나는 각(입은 사람의 오른쪽이 음수). 엇갈린 앞섶은 오른 옆구리에서 왼쪽 목으로 비스듬히 올라간다. */
const edgeOf = (c: Cut): ((y: number) => number) =>
  c.front === 'double' ? () => -0.36 : c.front === 'single' ? () => -0.075 : c.front === 'zip' ? () => 0 : y => lerp(-0.95, 0.42, clamp((y - 1) / 0.45, 0, 1));
const isCoat = (c: Cut): boolean => c.hem !== undefined;

// ---------- 소매와 바지 ----------

/** 소매와 바지의 줄을 놓는 높이. 팔꿈치(1.11)와 무릎(0.5) 둘레가 촘촘해야 굽힐 때 살이 비치지 않는다. */
const ARMS = [0.925, 0.975, 1.035, 1.08, 1.11, 1.14, 1.185, 1.25, 1.33, 1.4, 1.447];
const LEGS = [0.25, 0.33, 0.405, 0.455, 0.49, 0.515, 0.545, 0.59, 0.67, 0.78, 0.9, 0.99];

/** 긴 소매와 소맷부리, 바지 */
function limbs(k: SkinKit, l: Look, p: Pal, c: Cut): void {
  const coat = isCoat(c), plated = l.body === c.under?.plated, caped = !!c.under?.caped && !l.body && !l.cloak, rolled = c.sleeve === 'roll';
  // 판갑옷 밑에서는 어깨판에 덮이는 어깨 위쪽을 만들지 않고 위팔의 소매도 팔에 붙인다
  const rows = (plated ? ARMS.slice(0, -1) : ARMS).filter(y => !rolled || y > 1.13), n = rows.length - 1;
  const up = (y: number) => (plated ? lerp(0.013, 0.004, ease(y, 1.2, 1.4)) : y > 1.36 ? 0.011 : 0.013) + (c.sleeve === 'tie' && y > 0.95 ? 0.02 * ease(y, 1.24, 1.0) : 0);
  // 긴 장화 속으로 들어간 바지는 장화 목 아래를 만들지 않는다. 옛 신을 신으면 발목까지 내려온다
  const from = l.feet ? 0.15 : Math.max(0.12, c.shoe[1] - 0.095), legs = [from, ...LEGS.filter(y => y > from + 0.03)], m = legs.length - 1;
  const cloth = soft(c.cloth, 0.45), thigh = (y: number) => (coat ? lerp(0.013, 0.003, ease(y, 0.62, 0.76)) : 0.013);
  for (const q of [-1, 1]) {
    const s = sideOf(q), arm = ARM(q), ab = armBind(s), leg = LEG(q), lb = legBind(s);
    // 망토에 덮이는 왼팔 위쪽은 팔에 붙인다. 팔을 앞으로 뻗어도 망토를 뚫지 않는다
    const under = caped && q > 0, rise = (y: number) => (under ? Math.min(up(y), lerp(0.013, 0.007, ease(y, 1.19, 1.25))) : up(y));
    k.add(sheet(arm, 10, n, (u, v) => { const y = rows[Math.round(v * n)]; return [u * TAU, y, rise(y)]; }, true), cloth, ab);
    if (!plated) k.add(lid(arm, 1.447, 10, true, under ? 0.01 : 0.014, under ? 0.007 : 0.011), c.cloth, `upperArm${s}`);
    if (c.sleeve === 'turn') { // 접어 올린 단과 그 윗단의 두께, 바깥쪽의 단추 둘
      k.add(sheet(arm, 10, 1, (u, v) => [u * TAU, 0.917 + 0.072 * v, 0.02 + 0.003 * v], true), soft(c.trim, 0.4), ab);
      k.add(sheet(arm, 10, 1, (u, v) => [u * TAU, 0.989, 0.023 - 0.01 * v], true), dark(c.trim, 0.35), ab);
      for (const y of [0.938, 0.966]) mount(k, arm, q * 2.1, y, 0.0255, () => k.add(new THREE.CircleGeometry(0.008, 6), c.stud, `foreArm${s}`, METAL));
    } else if (c.sleeve === 'tie') { // 넓은 소매를 손목에서 끈으로 묶었다. 매듭과 늘어진 끈 끝
      const cord = c.knot ?? c.trim;
      k.add(sheet(arm, 10, 1, (u, v) => [u * TAU, 0.921 + 0.036 * v, 0.0175], true), soft(cord, 0.35), ab);
      mount(k, arm, q * 2.1, 0.939, 0.02, () => k.add(ball(0.0095, 0, 0, 0, 1, 1, 0.7, 5), cord, `foreArm${s}`).add(new THREE.PlaneGeometry(0.009, 0.042).translate(0.004, -0.025, 0.003), cord, `foreArm${s}`));
    } else if (c.sleeve === 'band') {
      k.add(sheet(arm, 10, 1, (u, v) => [u * TAU, 0.917 + 0.042 * v, 0.0175], true), soft(dark(c.cloth, 0.25), 0.35), ab);
      mount(k, arm, q * 2.1, 0.938, 0.02, () => k.add(new THREE.CircleGeometry(0.008, 6), c.button === 'knot' ? c.knot ?? c.stud : c.stud, `foreArm${s}`, c.button === 'knot' ? SOFT : METAL));
    } else { // 걷어 올린 소매가 팔꿈치 위에 도톰하게 말려 있다
      k.add(sheet(arm, 10, 2, (u, v) => [u * TAU, 1.128 + 0.05 * v, 0.014 + 0.01 * Math.sin(v * Math.PI)], true), soft(c.lining, 0.4), ab);
      k.add(sheet(arm, 10, 1, (u, v) => [u * TAU, 1.128, 0.002 + 0.012 * v], true), dark(c.cloth, 0.4), ab);
    }
    // 긴 겉옷 속의 허벅지 위쪽은 다리에 붙이고 겉옷 빛으로 칠한다. 허리를 깊이 굽혀 자락을 밀고 나와도 흰 살처럼 보이지 않는다
    k.add(sheet(leg, 10, m, (u, v) => { const y = legs[Math.round(v * m)]; return [u * TAU, y, thigh(y)]; }, true), coat ? shaded(c.legs, v => ease(v.y, 0.68, 0.8), c.cloth) : soft(c.legs, 0.42), lb);
    if (c.wraps && l.feet < 4) k.add(sheet(leg, 10, 6, (u, v) => [u * TAU, lerp(Math.max(from, 0.14), 0.435, v), 0.0165], true), shaded(c.wraps, v => 0.5 + 0.5 * Math.sin(v.y * 135), dark(c.wraps, 0.22)), lb);
    if (c.cargo) mount(k, leg, q * 1.5, 0.735, 0.0155, () => k.add(facet(new THREE.BoxGeometry(0.07, 0.086, 0.016)), soft(dark(c.legs, 0.1), 0.3), `thigh${s}`).add(facet(new THREE.BoxGeometry(0.076, 0.03, 0.006).translate(0, 0.031, 0.01)), dark(c.legs, 0.25), `thigh${s}`));
  }
  // 바지의 엉덩이. 자락이 들려도 다리 사이가 비지 않는다
  const seat = coat ? c.deep : dark(c.legs, 0.12), sl = coat ? -0.002 : 0.012;
  k.add(shell(BODY, 0.9, 1, 12, 1, { lift: sl }), seat, 'pelvis').add(lid(BODY, 0.9, 12, false, 0.03, sl), seat, 'pelvis');
}

// ---------- 윗옷 ----------

/** 몸통과 깃, 단추, 허리. 긴 겉옷이면 자락까지 */
function bodice(k: SkinKit, l: Look, p: Pal, c: Cut): void {
  const coat = isCoat(c), edge = edgeOf(c), zip = c.front === 'zip', cross = c.front === 'cross', flap = zip ? 0 : l.body ? 0.5 : 1;
  const neck = (a: number) => 1.452 + 0.026 * Math.cos(a) ** 2;
  const wool = shaded(c.cloth, (v, n) => ease(v.y, 1.16, 1.0) * 0.14 + ease(n.y, -0.2, -0.9) * 0.3, c.deep);
  // 짧은 웃옷은 허리 위에서 조금 부풀었다가 엉덩이 위의 단에서 조인다
  const YS = coat ? [1.0, 1.045, 1.1, 1.17, 1.24, 1.31, 1.37, 1.425] : [0.95, 0.99, 1.04, 1.1, 1.17, 1.24, 1.31, 1.37, 1.425], R = YS.length;
  const puff = (y: number) => (coat || l.body ? 0 : 0.011 * Math.max(0, 1 - Math.abs(y - 1.045) / 0.1) + (y < 1 ? 0.004 : 0));
  // 겹쳐 여민 옷의 한 바퀴: 여민 선에서 시작해 몸을 한 바퀴 돌고 겉자락 밑으로 조금 더 들어간다. 겉자락은 여민 선 가까이에서 떠 있다
  // 엇갈린 앞섶은 격자가 비스듬해서 위에 덧댄 것이 묻힌다. 속자락을 겹치지 않고, 넓은 깃 단도 옷의 한 조각으로 만든다
  const lap = cross ? 0 : LAP, hemmed = cross ? 0.72 / 24 : 0;
  const torso: At = (u, v) => {
    const j = Math.round(v * R), y = j < R ? YS[j] : 1.46, a = edge(y) + u * (TAU + lap);
    return j < R ? [a, y, L + puff(y) + 0.0055 * flap * ease(u, 0.2, 0)] : [a, neck(a), L];
  };
  k.add(sheet(BODY, 24, R, (u, v) => torso(hemmed + u * (1 - hemmed), v)), wool, TORSO);
  if (cross) k.add(sheet(BODY, 1, R, (u, v) => torso(u * hemmed, v)), soft(c.trim, 0.25), TORSO);
  if (zip) k.add(sheet(BODY, 1, R - 1, (u, v) => { const y = YS[Math.round(v * (R - 1))]; return [(u - 0.5) * 0.075, y, L + puff(y) + 0.002]; }), c.deep, TORSO);
  else {
    k.add(sheet(BODY, 1, R - 1, (u, v) => { const y = YS[Math.round(v * (R - 1))]; return [edge(y), y, L + puff(y) + 0.0055 * flap * u]; }), c.deep, TORSO); // 겉자락 끝의 두께
    // 겉자락 끝을 따라 댄 가선. 옷의 격자에 맞춰 박아 면에 꼭 붙인다
    if (!cross && l.body < 3) for (let j = 0; j < R - 1; j++) for (const g of streak(BODY, 24, (u, v) => torso(u, (j + v) / R), 0, 0.2, 0, 0.2, c.deep)) k.add(g, null, TORSO);
  }
  // 어깨 위를 덮은 천
  const N = 16;
  k.add(grid([0, 1].map(j => Array.from({ length: N + 1 }, (_, i) => { const a = (i / N) * TAU; return j ? NECK(a, 1.462, -0.006) : BODY(a, neck(a), L); }))), c.cloth, TORSO);
  if (c.collar === 'stand') { // 목을 두른 세운 깃. 앞이 트였고 안쪽과 윗단이 문명 빛이다
    const stand: At = (u, v) => { const a = lerp(0.42, TAU - 0.42, u); return [a, 1.45 + 0.046 * v, 0.004 + 0.007 * v * v]; };
    k.add(sheet(NECK, 12, 2, stand), wool, TORSO);
    k.add(sheet(NECK, 12, 1, (u, v) => { const [a, , up] = stand(1 - u, 1); return [a, 1.458 + 0.038 * v, up - 0.005]; }), soft(c.trim, 0.35), TORSO);
    k.add(sheet(NECK, 12, 1, (u, v) => { const [a, y, up] = stand(u, 1); return [a, y, up - 0.005 * v]; }), c.trim, TORSO);
  } else if (c.collar === 'band') { // 낮은 띠 깃
    k.add(sheet(NECK, 14, 1, (u, v) => [u * TAU, 1.448 + 0.034 * v, 0.006], true), soft(c.trim, 0.35), TORSO);
    k.add(sheet(NECK, 14, 1, (u, v) => [u * TAU, 1.482, 0.006 - 0.008 * v], true), dark(c.trim, 0.3), TORSO);
  } else if (c.collar === 'fold') { // 목을 두른 띠에서 밖으로 접어 내린 깃. 앞의 두 끝이 뾰족하다
    const tip = (a: number) => 0.03 * Math.max(0, Math.cos(a)) ** 3;
    k.add(sheet(NECK, 14, 1, (u, v) => [lerp(0.2, TAU - 0.2, u), 1.448 + 0.044 * v, 0.004]), soft(dark(c.cloth, 0.12), 0.3), TORSO);
    k.add(sheet(NECK, 14, 2, (u, v) => { const a = lerp(TAU - 0.24, 0.24, u); return [a, lerp(1.494, 1.452 - tip(a), v), 0.005 + 0.034 * v]; }), wool, TORSO);
    k.add(sheet(NECK, 14, 1, (u, v) => { const a = lerp(0.24, TAU - 0.24, u); return [a, 1.452 - tip(a), 0.039 - 0.014 * v]; }), c.deep, TORSO);
  } else if (c.collar === 'cross') {
    // 엇갈린 깃: 목 뒤를 두른 단, 겉자락 밑으로 들어가는 속자락의 단, 그 사이로 비치는 속옷. 옷의 줄(YS)에 맞춰 깔아야 옷이 뚫고 나오지 않는다
    const VS = [1.31, 1.37, 1.425, 1.456], inner = (y: number) => -0.42 * clamp((y - 1.31) / 0.146, 0, 1);
    k.add(sheet(BODY, 8, 3, (u, v) => { const j = Math.round(v * 3), a = lerp(inner(VS[j]), edge(VS[j]), u); return [a, j < 3 ? VS[j] : neck(a), L + 0.004]; }), p.linen, TORSO);
    // 속자락의 단은 겉자락 밑으로 들어가며 세모로 좁아진다
    k.add(sheet(BODY, 2, 4, (u, v) => { const j = Math.round(v * 4) - 1; if (j < 0) return [-0.1006, 1.279, L + 0.006]; const a = inner(VS[j]) - 0.19 * (1 - u); return [a, j < 3 ? VS[j] : neck(a), L + 0.006]; }), soft(c.trim, 0.25), TORSO);
    k.add(sheet(NECK, 12, 1, (u, v) => [lerp(0.5, TAU - 0.5, u), 1.446 + 0.036 * v, 0.005]), soft(c.trim, 0.3), TORSO);
    k.add(sheet(NECK, 12, 1, (u, v) => [lerp(0.5, TAU - 0.5, u), 1.482, 0.005 - 0.008 * v]), dark(c.trim, 0.3), TORSO);
  } else k.add(sheet(BODY, 16, 1, (u, v) => { const a = u * TAU; return [a, neck(a) - 0.036 + 0.036 * v, L + 0.003]; }, true), soft(c.trim, 0.3), TORSO); // 둥근 목둘레에 댄 단
  // 단추. 옛 판갑옷에 다 가려지면 만들지 않는다
  const knot = c.button === 'knot', lift = L + 0.0085, cord = c.knot ?? c.stud;
  const button = (a: number, y: number) => mount(k, BODY, a, y, lift + puff(y), () => (knot
    ? k.add(facet(new THREE.BoxGeometry(0.044, 0.008, 0.005)), cord, TORSO).add(ball(0.009, 0, 0, 0.003, 1, 1, 0.7, 5), cord, TORSO)
    : k.add(new THREE.CircleGeometry(0.0125, 6), c.stud, TORSO, METAL)));
  if (c.button !== 'none' && l.body < 3) {
    if (c.front === 'double') for (const y of coat ? [1.07, 1.145, 1.22, 1.295] : [1.06, 1.16, 1.26]) for (const q of [-1, 1]) button(q * 0.235, y);
    else if (c.front === 'single') for (const y of coat ? [1.06, 1.14, 1.22, 1.3] : [1.02, 1.1, 1.18, 1.26, 1.34]) button(0, y);
    else if (cross) for (const y of [1.07, 1.17, 1.27]) button(edge(y) + 0.11, y);
  }
  if (coat) { // 허리띠와 네모난 띠쇠, 그리고 자락
    k.add(sheet(BODY, 24, 1, (u, v) => [u * TAU, 0.986 + 0.046 * v, 0.021], true), soft(c.belt, 0.35), TORSO);
    if (l.body < 4) mount(k, BODY, 0, 1.009, 0.027, () => k.add(facet(new THREE.BoxGeometry(0.052, 0.046, 0.012)), c.stud, 'pelvis', METAL).add(new THREE.PlaneGeometry(0.03, 0.024).translate(0, 0, 0.0065), dark(c.stud, 0.5), 'pelvis', METAL));
    tails(k, l, c);
    return;
  }
  // 짧은 웃옷의 허리: 조이는 단. 엇갈린 앞섶은 천 띠를 둘러 오른 옆구리에서 묶는다
  k.add(sheet(BODY, 24, 1, (u, v) => [u * TAU, 0.942 + 0.046 * v, L + 0.008], true), soft(dark(c.cloth, 0.24), 0.35), TORSO);
  k.add(sheet(BODY, 24, 1, (u, v) => [u * TAU, 0.942, L - 0.008 + 0.016 * v], true), c.deep, TORSO);
  if (cross && l.body < 4) {
    k.add(sheet(BODY, 24, 1, (u, v) => [u * TAU, 0.992 + 0.044 * v, L + 0.018], true), soft(c.belt, 0.35), TORSO); // 부푼 겉자락 위로 띄운다
    const at = BODY(-0.95, 1.014, L + 0.026);
    k.add(facet(new THREE.OctahedronGeometry(0.019).translate(at.x, at.y, at.z)), c.belt, 'pelvis');
    for (const d of [-0.07, 0.05]) k.add(tape([at, HIPS(-0.95 + d, 0.93, 0.026), HIPS(-0.95 + d * 1.6, 0.85, 0.026)], new THREE.Vector3(0, 0, 0.012)), c.belt, SB);
  }
  // 가슴 주머니 둘과 덮개. 엇갈린 앞섶에는 달지 않는다
  if (!cross && !l.body) for (const q of [-1, 1]) mount(k, BODY, q * 0.52, 1.266, L + 0.003, () => k.add(facet(new THREE.BoxGeometry(0.078, 0.074, 0.008)), soft(dark(c.cloth, 0.1), 0.3), TORSO).add(facet(new THREE.BoxGeometry(0.084, 0.028, 0.006).translate(0, 0.03, 0.005)), dark(c.cloth, 0.24), TORSO).add(new THREE.CircleGeometry(0.006, 6).translate(0, 0.024, 0.0085), c.stud, TORSO, METAL));
  // 각진 어깨: 어깨 위에 빳빳한 덧판을 얹고 단추로 눌렀다
  if (c.square && !l.body && bareShoulders(l)) for (const q of [-1, 1]) {
    k.add(spaulder(q, 0.007, 0.46, 1.4), soft(dark(c.cloth, 0.14), 0.35), mantleBind);
    k.add(new THREE.CircleGeometry(0.008, 6).rotateX(-Math.PI / 2).translate(q * 0.15, 1.489, 0), c.stud, 'chest', METAL);
  }
}

/** 긴 겉옷의 자락: 끝단의 어두운 단 한 줄과 그 위의 바탕, 안감, 등 가운데의 트임, 옆구리의 주머니 덮개 */
function tails(k: SkinKit, l: Look, c: Cut): void {
  const hem = c.hem!, e = edgeOf(c)(1), tuck = l.body === c.under?.tuck, COLS = 28;
  const creased = (tone: string): Paint => shaded(tone, v => (0.5 - 0.5 * Math.cos(Math.atan2(v.x / 0.288, v.z / 0.21) * FOLDS + 0.4)) * ease(v.y, 0.93, 0.6) * 0.55 + 0.05, c.deep);
  const SK = [hem + 0.028, ...[0.66, 0.76, 0.86, 0.94, 1.0].filter(y => y > hem + 0.07)], S = SK.length - 1;
  const fall = (rows: number[]): At => (u, v) => { const y = rows[Math.round(v * (rows.length - 1))]; return [e + u * (TAU + LAP), y, tuck ? 0.002 : (y > 0.97 ? 0.008 : 0.012) + 0.0044 * ease(u, 0.2, 0)]; };
  const main = fall(SK), edge = fall([hem, hem + 0.028]);
  k.add(sheet(COAT, COLS, S, main), creased(c.cloth), SB).add(sheet(COAT, COLS, 1, edge), creased(dark(c.cloth, 0.22)), SB);
  if (!tuck) {
    k.add(sheet(COAT, 1, S, (u, v) => [e, SK[Math.round(v * S)], 0.012 + 0.0044 * u]), c.deep, SB);
    for (const g of streak(COAT, COLS, edge, 0, 0.24, 0, 0.24, c.deep)) k.add(g, null, SB);
    for (let j = 0; j < S; j++) for (const g of streak(COAT, COLS, (u, v) => main(u, (j + v) / S), 0, 0.24, 0, 0.24, c.deep)) k.add(g, null, SB);
  }
  k.add(sheet(COAT, COLS, 1, (u, v) => { const a = -u * TAU; return [a, hem + 0.004 + 0.2 * v, tuck ? -0.004 : 0.005]; }, true), c.lining, SB);
  // 등 가운데의 트임으로 안감이 비친다. 자락의 격자에 맞춰 박아야 주름에 묻히지 않는다
  const mid = (Math.PI - e) / ((TAU + LAP) / COLS), W = [0.32, 0.3, 0.2, 0.1, 0.03];
  [edge, ...[0, 1, 2].map(j => ((u: number, v: number) => main(u, (j + v) / S)) as At)].forEach((at, j) => { for (const g of streak(COAT, COLS, at, mid - W[j], mid + W[j], mid - W[j + 1], mid + W[j + 1], c.lining)) k.add(g, null, SB); });
  for (const q of [-1, 1]) {
    mount(k, COAT, Math.PI + q * 0.2, 0.952, 0.0125, () => k.add(new THREE.CircleGeometry(0.0125, 6), c.button === 'knot' ? c.knot ?? c.stud : c.stud, 'pelvis', c.button === 'knot' ? SOFT : METAL));
    if (tuck) continue;
    k.add(sheet(COAT, 2, 1, (u, v) => [q * 1.2 + (u - 0.5) * 0.44, 0.862 + 0.04 * v + 0.006 * Math.abs(u * 2 - 1), 0.0165]), soft(dark(c.cloth, 0.18), 0.3), SB);
    mount(k, COAT, q * 1.2, 0.873, 0.0195, () => k.add(new THREE.CircleGeometry(0.009, 6), c.button === 'knot' ? c.knot ?? c.stud : c.stud, SB, c.button === 'knot' ? SOFT : METAL));
  }
}

// ---------- 모자 ----------

/** 높은 모자. 빳빳한 펠트 몸통에 띠를 두르고 앞에 가죽 차양을 달았다. metal이면 띠가 쇠붙이다. */
export function stack(k: SkinKit, p: Pal, felt: string, tie: string, metal = false): void {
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

/** 챙을 빙 두른 모자. wide는 챙의 너비(앞뒤, 옆), droop은 챙 끝이 처지는 깊이(음수면 들린다), flat이면 위가 평평한 몸통이다. */
export function brimHat(k: SkinKit, felt: string, tie: string, wide: [fore: number, side: number], droop = 0.012, flat = false): void {
  const rim = 1.772, T = 0.01, S = flat ? CROWNED : HELM, top = flat ? 1.9 : 1.915, w = (a: number) => lerp(wide[1], wide[0], Math.cos(a) ** 2);
  const paint = shaded(felt, (v, n) => ease(v.y, top + 0.02, 1.78) * 0.2 + ease(n.y, 0.1, -0.8) * 0.35, dark(felt, 0.45));
  k.add(shell(S, rim, top, 18, 5, { lift: T }), paint, 'head').add(lid(S, top, 18, true, flat ? 0.007 : 0.014, T), blend(felt, '#ffffff', 0.08), 'head');
  k.add(sheet(S, 18, 2, (u, v) => { const a = u * TAU, o = 1 - v; return [a, rim - droop * o * o, T + w(a) * o]; }, true), paint, 'head');
  k.add(sheet(S, 18, 2, (u, v) => { const a = -u * TAU, o = 1 - v; return [a, rim - 0.006 - droop * o * o, T - 0.012 + (w(a) + 0.012) * o]; }, true), dark(felt, 0.5), 'head');
  k.add(sheet(S, 18, 1, (u, v) => [u * TAU, rim + 0.004 + 0.03 * v, T + 0.0035], true), soft(tie, 0.3), 'head');
}

/** 낮고 부드러운 모자. 몸통이 조금 부풀었다. visor를 주면 앞에 짧은 차양을 단다. */
export function softCap(k: SkinKit, felt: string, tie: string, visor: string | null, puff = 0.012): void {
  const rim = (a: number) => 1.772 + 0.01 * Math.cos(a), top = 1.915, T = 0.008;
  const paint = shaded(felt, (v, n) => ease(v.y, 1.94, 1.78) * 0.2 + ease(n.y, 0.1, -0.8) * 0.3, dark(felt, 0.45));
  k.add(sheet(HELM, 18, 5, (u, v) => { const a = u * TAU; return [a, lerp(rim(a), top, v), T + puff * Math.sin(Math.min(1, v * 1.25) * Math.PI) ** 0.8]; }, true), paint, 'head').add(lid(HELM, top, 18, true, 0.012, T), blend(felt, '#ffffff', 0.06), 'head');
  k.add(sheet(HELM, 18, 1, (u, v) => { const a = u * TAU; return [a, rim(a) + 0.002 + 0.026 * v, T + 0.004]; }, true), soft(tie, 0.3), 'head');
  k.add(sheet(HELM, 18, 1, (u, v) => { const a = -u * TAU; return [a, rim(a) + 0.004 * v, T - 0.024 * v]; }, true), dark(felt, 0.5), 'head');
  if (!visor) return;
  const W = 1.05, out = (a: number) => Math.max(0, Math.cos((a / W) * (Math.PI / 2))) ** 0.6;
  const peak: At = (u, v) => { const a = lerp(W, -W, u), o = out(a) * v; return [a, rim(a) + 0.006 - 0.028 * o, T + 0.002 + 0.07 * o]; };
  k.add(sheet(HELM, 8, 2, peak), soft(visor, 0.3), 'head');
  k.add(sheet(HELM, 8, 1, (u, v) => { const [a, y, up] = peak(1 - u, v); return [a, y - 0.007, up]; }), dark(visor, 0.35), 'head');
}

/** 둘레를 위로 접어 올린 둥근 모자와 꼭대기의 매듭 */
export function roundCap(k: SkinKit, felt: string, turn: string, knot: string): void {
  const rim = 1.768, top = 1.915, T = 0.01, H = 0.06;
  k.add(shell(HELM, rim, top, 18, 5, { lift: T }), shaded(felt, (v, n) => ease(v.y, 1.94, 1.78) * 0.2 + ease(n.y, 0.1, -0.8) * 0.3, dark(felt, 0.45)), 'head').add(lid(HELM, top, 18, true, 0.014, T), blend(felt, '#ffffff', 0.06), 'head');
  k.add(sheet(HELM, 18, 2, (u, v) => [u * TAU, rim + H * v, T + 0.012 + 0.04 * v], true), soft(turn, 0.4), 'head');
  k.add(sheet(HELM, 18, 1, (u, v) => [-u * TAU, rim + H * v, T + 0.004 + 0.04 * v], true), dark(turn, 0.45), 'head');
  k.add(sheet(HELM, 18, 1, (u, v) => [u * TAU, rim + H, T + 0.052 - 0.008 * v], true), dark(turn, 0.25), 'head');
  k.add(sheet(HELM, 18, 1, (u, v) => [u * TAU, rim - 0.002, T + 0.004 + 0.008 * v], true), dark(turn, 0.5), 'head');
  k.add(ball(0.021, 0, 1.94, -0.0145, 1, 0.8, 1, 6), knot, 'head');
}

/** 모자에 얹은 보안경: 끈과 테 둘 */
export function goggles(k: SkinKit, s: Surface, y: number, lift: number, strap: string, rim: string, glass = '#46545c'): void {
  k.add(sheet(s, 18, 1, (u, v) => [u * TAU, y - 0.011 + 0.022 * v, lift], true), strap, 'head');
  for (const q of [-1, 1]) mount(k, s, q * 0.27, y, lift + 0.002, () => k.add(new THREE.CircleGeometry(0.03, 8), glass, 'head').add(new THREE.TorusGeometry(0.03, 0.007, 4, 8), rim, 'head', METAL));
}

/** 모자 앞에 찍은 문명 문양 */
export const badge = (k: SkinKit, l: Look, s: Surface, y: number, lift: number, tone: string, size = 1): void => {
  k.add(stamp(l.faction, (x, yy) => s(x * 0.17 * size, y + yy * 0.038 * size, lift), 0.45), tone, 'head', METAL);
};

/** 굳은 일모자: 매끈하고 둥근 몸통에 앞 차양, 둘레로 조금 벌어진 테, 꼭대기를 넘는 굵은 마루. 문명 빛으로 칠해 멀리서도 일터의 사람으로 보인다. */
function hardHat(k: SkinKit, tone: string): void {
  softCap(k, tone, dark(tone, 0.2), tone, 0.003);
  k.add(sheet(HELM, 18, 1, (u, v) => { const a = u * TAU; return [a, 1.77 + 0.01 * Math.cos(a) + 0.012 * v, 0.025 - 0.013 * v]; }, true), dark(tone, 0.1), 'head');
  comb(k, 0.0105, 1.8, 1.8, 0.012, 0.02, dark(tone, 0.16));
}

/** 직업마다 갈리는 모자: 채집가의 밀짚 모자, 건축가의 보안경 얹은 일모자(번갯불에는 챙이 짧은 굳은 모자), 장인과 전사는 문명의 모자 */
function headwear(k: SkinKit, l: Look, p: Pal, c: Cut): void {
  if (l.job === 'gatherer') brimHat(k, STRAW, p.main, [0.092, 0.08], 0.022);
  else if (l.job === 'builder') {
    if (isCoat(c)) { softCap(k, '#7d624b', dark(p.leather, 0.3), dark(p.leather, 0.35)); goggles(k, HELM, 1.84, 0.021, dark(p.leather, 0.3), c.stud); }
    else hardHat(k, blend(p.main, '#eadfbe', 0.08));
  } else c.cap(k, l, p, c.felt, l.job === 'soldier' ? c.stud : p.main, l.job === 'soldier');
}

// ---------- 직업 차림 ----------

/**
 * 옷 위에 두른 앞치마. 자락의 주름 위에 매끈하게 걸치고 아래 두 귀는 둥글다. 등 뒤에서 끈을 묶어 두 끝을 늘어뜨린다.
 * half는 앞 가운데에서 한쪽 끝까지 두른 각이다. bow면 넓은 천 끈을 나비 모양으로 묶는다. seam을 주면 아래 끝을 따라 접어 꿰맨 단을 댄다.
 */
function pinny(k: SkinKit, hem: number, half: number, cols: number, paint: Paint, tie: Paint, bow: boolean, coat: boolean, seam?: Paint): void {
  // 긴 겉옷에서는 허리띠 바로 밑에서, 짧은 웃옷에서는 허리단 밑에서 내려오고 끈을 허리단 위로 두른다
  const top = coat ? 0.984 : 0.95, ky = coat ? 0.998 : 0.966, kl = coat ? 0.03 : L + 0.02;
  const at: At = (u, v) => { const y = lerp(hem + 0.03 * Math.abs(u * 2 - 1) ** 4, top, v); return [lerp(-half, half, u), y, 0.021 - 0.004 * ease(y, top - 0.084, top - 0.004)]; };
  if (!coat) k.add(sheet(BODY, 24, 1, (u, v) => [u * TAU, 0.956 + 0.02 * v, L + 0.0105], true), tie, TORSO);
  k.add(sheet(HIPS, cols, 3, at), paint, SB);
  if (seam) k.add(sheet(HIPS, cols, 1, (u, v) => { const [a, y, up] = at(u, 0); return [a, y + 0.012 + 0.01 * v, up + 0.0025]; }), seam, SB);
  const knot = BODY(Math.PI, ky, kl);
  k.add(facet(new THREE.OctahedronGeometry(bow ? 0.02 : 0.016).translate(knot.x, knot.y, knot.z)), tie, 'pelvis');
  for (const q of [-1, 1]) {
    k.add(tape([knot, HIPS(Math.PI + q * (bow ? 0.13 : 0.1), 0.93, 0.024), HIPS(Math.PI + q * (bow ? 0.22 : 0.16), bow ? 0.8 : 0.86, 0.026)], new THREE.Vector3(bow ? 0.014 : 0.008, 0, 0)), tie, SB);
    if (bow) k.add(tape([knot, BODY(Math.PI + q * 0.17, ky + 0.026, kl + 0.008), BODY(Math.PI + q * 0.3, ky + 0.002, kl + 0.002)], new THREE.Vector3(0, 0.014, 0)), tie, 'pelvis');
  }
}

/** 등에 진 배낭: 덮개와 죔끈 둘, 옆 주머니, 어깨끈. 직업마다 얹은 것이 다르다: 전사의 말아 올린 담요, 건축가의 밧줄 사리, 장인의 그림 통 */
function ruck(k: SkinKit, l: Look, p: Pal, c: Cut): void {
  const tone = c.pack!, o = OVERS[Math.min(5, l.body)], hide = soft(dark(p.leather, 0.15), 0.35);
  const cloth = shaded(tone, (v, n) => ease(v.y, 1.32, 1.05) * 0.18 + ease(n.y, 0.1, -0.8) * 0.35, dark(tone, 0.5));
  k.add(shell(RUCK, 1.03, 1.36, 14, 5), cloth, 'back').add(lid(RUCK, 1.03, 14, false, 0.012), dark(tone, 0.45), 'back').add(lid(RUCK, 1.36, 14, true, 0.022), blend(tone, '#ffffff', 0.06), 'back');
  k.add(sheet(RUCK, 8, 3, (u, v) => [Math.PI + lerp(-1.2, 1.2, u), lerp(1.2 + 0.03 * (1 - Math.abs(u * 2 - 1) ** 2), 1.366, v), 0.006]), soft(dark(tone, 0.2), 0.35), 'back');
  for (const q of [-1, 1]) {
    k.add(sheet(RUCK, 1, 2, (u, v) => [Math.PI + q * 0.5 + (u - 0.5) * 0.15, lerp(1.1, 1.3, v), 0.0095]), hide, 'back');
    mount(k, RUCK, Math.PI + q * 0.5, 1.165, 0.012, () => k.add(facet(new THREE.BoxGeometry(0.022, 0.02, 0.005)), c.stud, 'back', METAL));
    mount(k, RUCK, q * 1.62, 1.14, 0.004, () => k.add(facet(new THREE.BoxGeometry(0.07, 0.11, 0.034).translate(0, 0, 0.012)), soft(dark(tone, 0.12), 0.35), 'back').add(facet(new THREE.BoxGeometry(0.076, 0.04, 0.006).translate(0, 0.04, 0.031)), dark(tone, 0.28), 'back'));
    // 어깨끈: 어깨를 넘어 가슴을 타고 내려와 겨드랑이 밑으로 돌아간다
    k.add(lace(([[q * 0.1, 1.31, -0.17], [q * 0.152, 1.468, -0.06], [q * 0.172, 1.425, 0.1], [q * 0.2, 1.31, 0.126], [q * 0.228, 1.2, 0.068], [q * 0.215, 1.09, -0.04], [q * 0.12, 1.07, -0.165]] as P3[]).map(([x, y, z], i): P3 => (i ? [x + q * o * 0.5, y + (y > 1.4 ? o : 0), z + Math.sign(z) * o] : [x, y, z])), 0.017, 22, over), hide, TORSO);
  }
  if (l.job === 'soldier') { // 덮개 위에 말아 얹은 담요와 그것을 묶은 끈
    k.add(ball(0.05, 0, 1.4, -0.226, 2.9, 0.9, 0.96, 8), shaded(p.main, v => 0.5 + 0.5 * Math.sin(v.x * 90), dark(p.main, 0.35)), 'back');
    for (const q of [-1, 1]) k.add(new THREE.TorusGeometry(0.046, 0.006, 4, 10).rotateY(Math.PI / 2).translate(q * 0.075, 1.4, -0.226), dark(p.leather, 0.3), 'back');
  } else if (l.job === 'builder') mount(k, RUCK, Math.PI, 1.13, 0.012, () => k.add(new THREE.TorusGeometry(0.04, 0.012, 5, 10), shaded(STRAW, v => 0.5 + 0.5 * Math.sin(Math.atan2(v.y, v.x) * 12), '#8a7440'), 'back')); // 밧줄 사리
  else k.add(facet(new THREE.CylinderGeometry(0.024, 0.024, 0.28, 7).rotateZ(Math.PI / 2).translate(0, 1.392, -0.226)), soft(dark(p.leather, 0.1), 0.35), 'back').add(new THREE.TorusGeometry(0.0245, 0.005, 4, 8).rotateY(Math.PI / 2).translate(0.13, 1.392, -0.226), c.stud, 'back', METAL); // 그림 통
}

/** 직업 차림. 뒤에서 볼 때가 많아 등과 허리 아래로 가른다: 바구니, 가죽 앞치마, 나비매듭을 묶은 짧은 천 앞치마, 밝은 가죽 멜빵과 주머니 */
function trade(k: SkinKit, l: Look, p: Pal, c: Cut, w: Wardrobe): void {
  const coat = isCoat(c), hem = coat ? c.hem! : 0.6, o = OVERS[Math.min(5, l.body)];
  if (l.job === 'gatherer') { // 버들 등바구니와 허리 주머니. 문명의 무늬 띠를 둘렀다
    wicker(k, l, p, l.body > 3 ? 0.03 : l.body === 3 ? 0.02 : 0.007);
    k.add(band(BASKET, 1.13, 1.2, 12, w.cell, ['#000000', p.main], 0.005), null, 'back');
  } else if (l.job === 'builder') { // 엉덩이 뒤까지 두른 가죽 앞치마, 앞주머니에 꽂은 쇠메와 끌
    const hide = blend(p.leather, '#a07a54', 0.5), seam = soft(blend(hide, '#c9a678', 0.45), 0.3), d = 0.009;
    pinny(k, hem + (coat ? 0.05 : 0.08), 2.3, 22, soft(hide, 0.4), p.strap, false, coat, seam);
    k.add(sheet(HIPS, 4, 1, (u, v) => [lerp(-0.3, 0.3, u), lerp(0.775, 0.9, v), 0.018 + d]), dark(hide, 0.28), SB);
    k.add(sheet(HIPS, 4, 1, (u, v) => [lerp(-0.3, 0.3, u), 0.893 + 0.014 * v, 0.0205 + d]), seam, SB);
    k.add(sweep([pt(HIPS(-0.17, 0.87, 0.026 + d)), pt(HIPS(-0.188, 0.95, 0.034 + d))], () => 0.0095, 5, 1), p.wood, SB);
    mount(k, HIPS, -0.19, 0.957, 0.041 + d, () => k.add(facet(new THREE.CylinderGeometry(0.018, 0.018, 0.07, 6).rotateZ(Math.PI / 2)), IRON, SB, METAL));
    k.add(sweep([pt(HIPS(0.15, 0.87, 0.024 + d)), pt(HIPS(0.164, 0.935, 0.03 + d))], () => [0.009, 0.004], 4, 1, radial), p.metal2, SB, p.shiny);
    k.add(sweep([pt(HIPS(0.163, 0.93, 0.031 + d)), pt(HIPS(0.172, 0.974, 0.034 + d))], t => 0.0085 + 0.003 * t, 5, 1), p.wood, SB);
  } else if (l.job === 'crafter') { // 무늬 띠를 두른 짧은 천 앞치마와 등 뒤의 나비매듭, 소매를 덮은 어두운 토시, 허리에 매단 장부
    const low = hem + (coat ? 0.14 : 0.16);
    pinny(k, low, 2.0, 20, soft(p.accent2, 0.4), soft(p.main, 0.35), true, coat);
    k.add(band(HIPS, low + 0.022, low + 0.07, 20, w.cell, ['#000000', p.main], 0.0245, -1.72, 1.72), null, SB);
    if (c.sleeve !== 'roll') for (const q of [-1, 1]) k.add(sheet(ARM(q), 10, 2, (u, v) => [u * TAU, lerp(0.995, 1.095, v), 0.0185 + (c.sleeve === 'tie' ? 0.016 : 0)], true), soft('#544b4e', 0.4), armBind(sideOf(q)));
    mount(k, HIPS, 0.32, 0.895, 0.034, () => k.add(facet(new THREE.BoxGeometry(0.066, 0.088, 0.016)), '#6b4634', SB).add(new THREE.PlaneGeometry(0.046, 0.03).translate(0, 0.014, 0.0085), '#d8cfb8', SB));
    k.add(tape([HIPS(0.32, 0.935, 0.034), BODY(0.32, 0.992, 0.024)], new THREE.Vector3(0.004, 0, 0)), p.strap, SB);
  } else if (coat) { // 전사(굴뚝): 손목을 덮은 밝은 가죽 장갑목, 어깨에서 허리로 비껴 멘 밝은 가죽 멜빵과 쇠판, 허리 뒤의 가죽 주머니
    const tan = blend(c.belt, '#d9c49a', 0.62), buff = soft(tan, 0.4);
    if (c.sleeve !== 'roll') for (const q of [-1, 1]) {
      const arm = ARM(q), ab = armBind(sideOf(q)), more = c.sleeve === 'tie' ? 0.006 : 0;
      k.add(sheet(arm, 10, 2, (u, v) => [u * TAU, lerp(0.893, 1.0, v), 0.026 + more + 0.008 * v * v], true), buff, ab);
      k.add(sheet(arm, 10, 1, (u, v) => [u * TAU, 1.0, 0.034 + more - 0.02 * v], true), dark(tan, 0.3), ab);
    }
    // 멜빵: 단추 위로 지나가게 띄운다. 옛 판갑옷을 입으면 어깨판 밑을 지나도록 어깨 위를 조금 낮춘다. 새 몸 장비에는 제 멜빵이 있다
    const rise = 0.027 + OVERS[Math.min(3, l.body)], top = l.body === 3 ? 1.438 : 1.455, mid = (top + 1.04) / 2;
    if (l.body < 4) {
      k.add(lace(Array.from({ length: 21 }, (_, i) => { const a = Math.PI + (i / 20) * TAU; return pt(BODY(a, mid - (top - mid) * Math.sin(a), rise)); }), 0.019, 20, radial), buff, TORSO);
      mount(k, BODY, 0, mid, rise + 0.004, () => k.add(new THREE.CircleGeometry(0.026, 8).scale(0.85, 1.1, 1), c.stud, 'chest', METAL));
    }
    mount(k, BODY, Math.PI, 0.972, 0.02, () => k.add(ball(0.05, 0, 0, 0.012, 1.15, 0.8, 0.45, 6), soft(dark(p.leather, 0.15), 0.4), 'pelvis').add(ball(0.045, 0, 0.014, 0.017, 1.22, 0.45, 0.5, 6), soft(p.leather, 0.3), 'pelvis'));
  } else { // 전사(번갯불): 어깨를 넘는 멜빵 둘과 넓은 띠, 띠에 단 주머니 넷
    const web = blend(c.pack ?? c.legs, '#cdbf9a', 0.4), J = L + 0.016 + o;
    k.add(sheet(BODY, 24, 1, (u, v) => [u * TAU, 0.984 + 0.046 * v, J + 0.004], true), soft(dark(web, 0.18), 0.35), TORSO);
    if (l.body < 4) {
      for (const q of [-1, 1]) k.add(lace([pt(BODY(q * 0.4, 1.02, J + 0.006)), pt(BODY(q * 0.56, 1.25, J)), pt(BODY(q * 0.7, 1.4, J)), [q * 0.158, 1.474 + o, -0.03], pt(BODY(Math.PI - q * 0.52, 1.38, J)), pt(BODY(Math.PI - q * 0.22, 1.16, J)), pt(BODY(Math.PI, 1.02, J + 0.006))], 0.016, 22, over), soft(web, 0.35), TORSO);
      for (const a of [-1.0, -0.56, 0.56, 1.0]) pouch(k, a, 1.0, J + 0.006, 0.06, 0.07, dark(web, 0.1), 'pelvis', c.stud);
    }
    mount(k, BODY, 0, 1.007, J + 0.008, () => k.add(facet(new THREE.BoxGeometry(0.044, 0.04, 0.01)), c.stud, 'pelvis', METAL));
  }
  if (ruckOf(l, c)) ruck(k, l, p, c);
  if (!l.head) headwear(k, l, p, c);
}

/** 이 차림으로 배낭을 지는가. 바구니를 진 채집가와 겉옷을 걸친 사람은 지지 않는다. */
const ruckOf = (l: Look, c: Cut | null | undefined): boolean => !!c?.pack && l.job !== 'gatherer' && !l.cloak;

/**
 * 굴뚝과 번갯불의 차림을 문명의 부품으로 묶는다. old는 큰길까지의 부품이고, 새 시대(l.late)에는 cuts의 옷본으로 갈아입는다.
 * cuts의 둘째(번갯불)가 없으면 번갯불에도 굴뚝 차림을 입는다. 돌려준 것을 문명의 CivLook에 펼쳐 넣는다.
 */
export function outfit(old: Pick<CivLook, 'sleeves' | 'clothes' | 'shoes' | 'job'>, w: Wardrobe, cuts: [Cut, Cut?]): Pick<CivLook, 'sleeves' | 'clothes' | 'shoes' | 'job' | 'ruck' | 'lateHem'> {
  const cutOf = (l: Look): Cut | null => (l.late ? cuts[l.late - 1] ?? cuts[0] : null);
  const since = (before: Part | undefined, next: (k: SkinKit, l: Look, p: Pal, c: Cut) => void): Part => (k, l, p) => {
    const c = cutOf(l);
    if (!c) return before ? before(k, l, p) : false;
    next(k, l, p, c);
  };
  return {
    sleeves: since(old.sleeves, limbs),
    clothes: since(old.clothes, (k, l, p, c) => { bodice(k, l, p, c); c.extra?.(k, l, p); }),
    // 옛 발 장비(1~3등급)는 문명의 옛 신 그대로, 맨발이면 시대의 신을 신는다
    shoes: since(old.shoes, (k, l, p, c) => { if (l.feet) w.shoes(k, l, p); else boots(k, c.shoe[0], c.shoe[1], { cuff: c.shoe[2] }); }),
    job: since(old.job, (k, l, p, c) => trade(k, l, p, c, w)),
    ruck: l => { const c = cutOf(l); return !c ? 0 : ruckOf(l, c) ? RUCK_DEPTH : l.cloak >= 4 ? CAPE_DEPTH : 0; },
    lateHem: l => { const c = cutOf(l); return c ? c.hem ?? null : undefined; },
  };
}
