import * as THREE from 'three';
import { emblem } from '../emblem';
import { hairPaint, onHead, outward, scalp } from '../heroBody';
import { ARM, BASKET, BODY, BONE, cord, CROWN, dark, LEG, MANTLE, mantleBind, pt, radial, REED, SB, sideOf, soft, strap, STRAW, UP, vee } from '../heroForm';
import { armBind, legBind, shaded, TORSO, type Bind, type SkinKit } from '../rig';
import { ball, band, CELLS, clamp, ease, lid, shell, sweep, TAU, type P3, type Surface } from '../sculpt';
import { shield, tool } from './chinaArms';
import { armor, cloak, hat } from './chinaGear';
import { CHIMNEY, LATE_TONES, LIGHTNING, STYLE } from './chinaLate';
import { cellOf, CLOUD, DIAMOND, drape, HEMS, HERRING, INK, JADE, ribbon, ring, ROBE, ROBE2, tie, TRI, TROUSERS } from './chinaKit';
import { outfit } from './lateWear';
import type { CivLook, Part } from './types';

// 중국 (안쪽 아이디 `seori`). 모습의 기준은 문명 설계 글의 "5. 중국"이다.
// 옷과 장비는 유물 하나를 그대로 베끼지 않고, 확인한 모양의 규칙만 써서 새로 그린다.
// 첫불은 머리 구멍을 낸 거친 천, 돌터는 엇갈려 여민 쪽빛 웃옷, 큰길은 넓은 소매의 긴 웃옷이다.
// 장비는 chinaGear.ts, 방패와 무기는 chinaArms.ts에 있다.

/** 엇갈려 여민 깃. 입은 사람의 왼쪽 자락이 위로 와서 오른쪽 허리에서 여민다. 반대로 그리지 않는다. */
function crossCollar(k: SkinKit, skin: string, color: string, inner: string | null, w: number): void {
  const over: [number, number][] = [[Math.PI, 1.48], [2.2, 1.48], [1.45, 1.476], [0.9, 1.464], [0.5, 1.43], [0.16, 1.34], [-0.26, 1.2], [-0.66, 1.07], [-0.86, 0.995]];
  const under: [number, number][] = [[-Math.PI, 1.48], [-2.2, 1.48], [-1.45, 1.476], [-0.9, 1.464], [-0.5, 1.43], [-0.2, 1.355], [0, 1.305]];
  k.add(vee(BODY, 0.44, 1.478, 1.3, 0.0135), skin, TORSO);
  if (inner) { // 속옷의 흰 깃이 안쪽으로 조금 보인다
    k.add(ribbon(BODY, under.map(([a, y]): [number, number] => [a + 0.09, y]), w, 0.0145), inner, TORSO);
    k.add(ribbon(BODY, over.slice(0, 7).map(([a, y]): [number, number] => [a - 0.09, y]), w, 0.0185), inner, TORSO);
  }
  k.add(ribbon(BODY, under, w, 0.0165), color, TORSO).add(ribbon(BODY, over, w, 0.0205), color, TORSO);
}

/** 첫불: 가운데에 머리 구멍을 낸 거친 천. 옆은 터져 있고 끈으로 묶었다. */
const poncho: Part = (k, l, p) => {
  const hem = HEMS[0], fall = drape(p.linen);
  k.add(shell(BODY, 0.985, 1.478, 24, 10, { lift: 0.012 }), soft(p.linen, 0.45), TORSO).add(lid(BODY, 1.478, 28, true, 0.012, 0.008), l.skin, 'chest');
  k.add(vee(BODY, 0.2, 1.478, 1.395, 0.0135), l.skin, TORSO).add(ribbon(BODY, ring(-Math.PI, Math.PI, 1.474, 20), 0.008, 0.017, 1), dark(p.linen, 0.25), TORSO);
  k.add(shell(MANTLE, 1.345, 1.49, 22, 3, { lift: -0.004 }), soft(p.linen, 0.45), mantleBind); // 어깨를 덮고 내려온 천
  for (const q of [-1, 1]) {
    const a = (q * Math.PI) / 2;
    k.add(shell(BODY, 1, 1.32, 2, 4, { a0: a - 0.13, a1: a + 0.13, lift: 0.0135 }), dark(p.hide, 0.35), TORSO);
    for (const y of [1.08, 1.18, 1.28]) k.add(sweep([pt(BODY(a - 0.3, y, 0.015)), pt(BODY(a, y + 0.005, 0.022)), pt(BODY(a + 0.3, y, 0.015))], () => 0.005, 4, 4), p.strap, TORSO);
  }
  // 앞뒤로 늘어진 자락과 그 아래에 두른 가죽
  k.add(shell(ROBE, hem + 0.07, 0.99, 24, 3, { lift: -0.01 }), soft(p.hide, 0.45), SB);
  for (const back of [0, 1]) {
    const a0 = back * Math.PI - 1.1, a1 = back * Math.PI + 1.1;
    k.add(shell(ROBE, hem, 0.99, 14, 5, { a0, a1 }), fall, SB);
    k.add(band(ROBE, hem + 0.012, hem + 0.07, 7, TRI, ['#000000', p.accent2], 0.003, a0 + 0.03, a1 - 0.03), null, SB); // 검은 세모 줄
    k.add(band(ROBE, hem + 0.085, hem + 0.115, 12, HERRING, ['#000000', p.accent2], 0.003, a0 + 0.03, a1 - 0.03), null, SB); // 물고기 뼈 줄
    k.add(band(ROBE, hem - 0.045, hem, 12, CELLS.teeth, [dark(p.linen, 0.15)], 0, a0, a1), null, SB); // 짧은 술
  }
  // 삼끈과 매듭
  const knot = BODY(0.2, 1.012, 0.03);
  k.add(cord(BODY, 1.012, 0.011, 0.019, 18), STRAW, TORSO).add(ball(0.018, knot.x, knot.y, knot.z, 1.2, 1, 0.8, 6), REED, 'pelvis');
  for (const d of [0, 1]) k.add(sweep([pt(knot), pt(ROBE(0.18 + d * 0.14, 0.93, 0.012)), pt(ROBE(0.16 + d * 0.2, 0.86 - d * 0.03, 0.012))], t => 0.007 * (1 - t * 0.3), 5, 5), d ? REED : STRAW, SB);
  if (l.charm !== 'fang') { // 뼈구슬 한 줄
    const y = (a: number) => 1.452 - 0.085 * Math.max(0, Math.cos(a)) ** 2, lift = 0.022 + (l.body ? 0.016 : 0);
    k.add(ribbon(BODY, ring(-Math.PI, Math.PI, y, 20), 0.004, lift, 1, 0.002), p.strap, TORSO);
    for (let i = -2; i <= 2; i++) { const v = BODY(i * 0.24, y(i * 0.24), lift + 0.006); k.add(new THREE.OctahedronGeometry(0.0135, 1).translate(v.x, v.y, v.z), BONE, 'chest'); }
  }
};

/** 윗옷과 자락, 허리, 어깨와 목 */
const clothes: Part = (k, l, p) => {
  if (l.era === 0) { poncho(k, l, p); return; }
  const late = l.era === 2, hem = HEMS[l.era], robe = late ? ROBE2 : p.main, fall = drape(robe);
  k.add(shell(BODY, 0.985, 1.478, 24, 10, { lift: 0.012 }), fall, TORSO).add(lid(BODY, 1.478, 28, true, 0.012, 0.008), l.skin, 'chest');
  crossCollar(k, l.skin, late ? p.accent : p.linen, late ? p.linen : null, 0.024);
  if (!late) { // 돌터: 뒤로 감아 돌린 자락, 천 띠에 청동 갈고리
    k.add(shell(ROBE, hem, 0.99, 24, 6), fall, SB);
    k.add(ribbon(ROBE, [[-0.86, 0.985], [-1.3, 0.9], [-1.9, 0.8], [-2.6, 0.71], [-3.3, 0.64], [-3.85, hem + 0.014]], 0.016, 0.006, 3), p.linen, SB);
    for (const i of [0, 1]) k.add(band(ROBE, hem + 0.008 + i * 0.03, hem + 0.04 + i * 0.03, 24, DIAMOND, ['#000000', p.accent2], 0.004, (i * TAU) / 48, TAU + (i * TAU) / 48), null, SB); // 엇갈린 마름모
    k.add(strap(BODY, 1.012, 0.034, 0.019, 20), soft(p.linen, 0.35), TORSO);
    k.add(sweep([pt(BODY(-0.06, 1.012, 0.027)), pt(BODY(0.12, 1.014, 0.031)), pt(BODY(0.3, 1.012, 0.027))], t => [0.012 * (1 - 0.5 * t), 0.006], 6, 6, radial), '#c98a48', TORSO, p.shiny);
  } else { // 큰길: 옆이 트인 긴 자락, 넓은 가죽띠와 옥빛 고리, 어깨의 붉은 매듭
    const slit = 0.72, half = (5 * TAU) / 24, sash = l.body === 3 ? 0.03 : 0.015;
    k.add(shell(ROBE, slit, 0.99, 24, 4), fall, SB);
    for (const back of [0, 1]) {
      const a0 = back * Math.PI - half, a1 = back * Math.PI + half;
      k.add(shell(ROBE, hem, slit, 10, 4, { a0, a1 }), fall, SB);
      k.add(band(ROBE, hem + 0.014, hem + 0.084, 6, CLOUD, ['#000000', p.accent2], 0.004, a0 + 0.06, a1 - 0.06), null, SB);
      k.add(ribbon(ROBE, ring(a0, a1, hem + 0.1, 8), 0.004, 0.004, 1, 0.002), p.accent2, SB);
    }
    k.add(ribbon(ROBE, [[-0.86, 0.985], [-0.86, 0.8], [-0.86, 0.62], [-0.86, hem + 0.004]], 0.014, 0.006), p.accent, SB); // 앞자락의 끝
    k.add(strap(BODY, 1.012, 0.044, 0.02, 20), soft(p.hide, 0.3), TORSO);
    const at = BODY(0.2, 0.992, 0.036);
    k.add(new THREE.TorusGeometry(0.024, 0.008, 5, 12).rotateY(0.2).translate(at.x, at.y, at.z), JADE, 'pelvis');
    k.add(sweep([pt(BODY(0.2, 0.985, 0.03)), pt(ROBE(0.2, 0.9, sash)), pt(ROBE(0.2, 0.8, sash + 0.002)), pt(ROBE(0.2, 0.71, sash))], t => [0.022 - 0.004 * t, 0.004], 6, 9, radial), soft(p.accent, 0.35), SB);
    if (!l.cloak) {
      const knot = BODY(-1.05, 1.445, 0.03);
      k.add(new THREE.TorusGeometry(0.018, 0.008, 5, 8).rotateY(-1.05).translate(knot.x, knot.y, knot.z), p.accent, 'chest');
      for (const d of [-1, 1]) k.add(sweep([pt(knot), [knot.x + d * 0.012, knot.y - 0.05, knot.z + 0.012], [knot.x + d * 0.022, knot.y - 0.1, knot.z + 0.006]], t => [0.008 * (1 - t * 0.4), 0.003], 4, 5, radial), p.accent, 'chest');
    }
  }
  if (!l.cloak && !l.body && l.job !== 'gatherer') k.add(emblem(l.faction, (x, y) => BODY(Math.PI + x * 0.36, 1.25 + y * 0.078, 0.0145)), late ? p.accent2 : p.linen, TORSO); // 등의 문양
};

/** 소매와 바지. 첫불에는 맨팔과 맨다리, 돌터에는 좁은 소매, 큰길에는 손목에서 좁아지는 넓은 소매다. */
const sleeves: Part = (k, l, p) => {
  const e = l.era, bound = l.job === 'soldier' || l.job === 'crafter'; // 일하거나 싸우는 사람은 소매를 동여맨다
  for (const q of [-1, 1]) {
    const s = sideOf(q), arm = ARM(q), leg = LEG(q), ab = armBind(s), lb = legBind(s);
    if (e === 0) { for (const y of [0.15, 0.19]) k.add(tie(leg, y, 0.007, 0.005), REED, lb); continue; } // 발목에 감은 삼끈
    const robe = e === 2 ? ROBE2 : p.main;
    if (e === 1 || bound) k.add(shell(arm, 0.95, 1.447, 10, 10, { lift: 0.011 }), soft(robe, 0.45), ab);
    else { // 아래팔 뒤쪽으로 늘어졌다가 손목에서 좁아진다
      const wide: Surface = (a, y, lift = 0) => {
        const t = clamp((1.447 - y) / 0.497, 0, 1), bag = Math.sin(Math.PI * t ** 3) ** 0.8;
        return arm(a, y, lift + 0.011 + bag * (0.018 + 0.036 * (0.5 - 0.5 * Math.cos(a))));
      };
      k.add(shell(wide, 0.95, 1.447, 10, 12), soft(robe, 0.5), ab);
    }
    k.add(lid(arm, 1.447, 10, true, 0.014, 0.011), robe, `upperArm${s}`).add(shell(arm, 0.94, 0.978, 10, 1, { lift: 0.0135 }), e === 2 ? p.accent : p.linen, ab);
    // 바지와 발목 끈. 큰길의 바지는 넓고, 전사는 각반을 감으려고 좁게 입는다.
    const loose = e === 2 && l.job !== 'soldier';
    const trouser: Surface = (a, y, lift = 0) => leg(a, y, lift + 0.012 + (loose ? 0.02 * Math.sin(Math.PI * clamp((y - 0.13) / 0.7, 0, 1)) ** 0.7 : 0));
    k.add(shell(trouser, 0.135, e === 2 ? 0.78 : 0.66, 10, 7), soft(TROUSERS, 0.45), lb);
    for (const y of [0.15, 0.185]) k.add(tie(leg, y, 0.008, 0.016), e === 2 ? INK : p.linen, lb);
  }
};

/** 머리 모양. 첫불은 정수리에 튼 머리와 뼈비녀, 돌터는 오른쪽으로 기운 상투, 큰길은 상투를 덮은 검은 두건이다. */
const hair: Part = (k, l, p) => {
  const paint = hairPaint(l);
  scalp(k, paint);
  for (const q of [-1, 1]) k.add(sweep([onHead(q * 1.02, 0.42, 0.176), onHead(q * 1, 0.02, 0.184), onHead(q * 0.96, -0.28, 0.18)], t => [0.017 * (1 - t * 0.7), 0.009 * (1 - t * 0.6)], 6, 6, outward), paint, 'head'); // 귀 앞의 짧은 옆머리
  if (l.head || l.late) return; // 모자와 투구 아래에는 상투가 숨는다. 굴뚝부터는 맨머리에도 늘 모자를 쓴다
  if (l.era === 0) {
    k.add(ball(0.06, 0, 1.912, -0.03, 1.05, 0.78, 1.05, 10), paint, 'head');
    k.add(sweep([[-0.105, 1.925, -0.045], [0, 1.918, -0.03], [0.1, 1.905, -0.02]], t => 0.0065 * (1 - 0.55 * t), 5, 4), BONE, 'head');
  } else if (l.era === 1) {
    k.add(ball(0.05, 0, 0, 0, 0.95, 1.2, 0.95, 10).rotateZ(0.42).translate(-0.05, 1.915, -0.03), paint, 'head');
    k.add(new THREE.TorusGeometry(0.038, 0.009, 5, 12).rotateX(Math.PI / 2).rotateZ(0.42).translate(-0.036, 1.882, -0.03), p.accent, 'head');
    for (const d of [0, 1]) k.add(sweep([[-0.07, 1.878, -0.05], [-0.1 - d * 0.02, 1.84, -0.09 - d * 0.02], [-0.105 - d * 0.03, 1.79, -0.12 - d * 0.03]], t => [0.008 * (1 - t * 0.4), 0.003], 4, 5, new THREE.Vector3(-1, 0.2, -0.6)), p.accent, 'head');
  } else {
    const ink = soft(INK, 0.3);
    k.add(shell(CROWN, 1.795, 1.9, 20, 3, { lift: 0.006 }), ink, 'head').add(lid(CROWN, 1.9, 20, true, 0.012, 0.006), INK, 'head'); // 앞은 낮고
    k.add(ball(0.066, 0, 1.918, -0.06, 1, 0.85, 1.05, 10), ink, 'head'); // 상투를 덮은 뒤가 높다
    k.add(ribbon(CROWN, ring(-Math.PI, Math.PI, 1.803, 20), 0.014, 0.011, 1), '#2b2728', 'head').add(sweep([[-0.088, 1.93, -0.06], [0.088, 1.93, -0.06]], () => 0.005, 5, 2), BONE, 'head');
  }
};

/** 신: 장비가 없으면 맨발(첫불)이나 수수한 천신, 1 짚신, 2 코가 네모난 천신, 3 코가 살짝 들린 검은 가죽신 */
const shoes: Part = (k, l, p) => {
  const t = l.feet;
  const path = (x: number, drop = 0, rise = 0): P3[] => [0, 0.25, 0.5, 0.78, 1].map(u => [x, 0.05 - 0.02 * u - drop + rise * u ** 3, -0.064 + u * 0.235]);
  const round = (u: number) => 0.045 + 0.014 * Math.sin(Math.min(1, u * 1.15) * Math.PI), square = (u: number) => 0.045 + 0.011 * Math.min(1, u * 2.2);
  for (const q of [-1, 1]) {
    const s = sideOf(q), x = q * 0.105, leg = LEG(q), lb = legBind(s);
    const fb: Bind = v => { const w = ease(v.z, 0.07, 0.125); return [[`foot${s}`, 1 - w], [`toe${s}`, w]]; };
    if (t === 1 || (t === 0 && l.era === 0)) {
      k.add(sweep(path(x), u => [round(u), 0.05 - 0.02 * u], 8, 10, UP), soft(l.skin, 0.3), fb);
      if (t === 1) { // 짚신: 바닥과 발등을 가로지르는 끈
        k.add(sweep(path(x, 0.036), u => [round(u) + 0.006, 0.012], 8, 10, UP), REED, fb);
        for (const z of [0.005, 0.075]) k.add(sweep([[x - 0.052, 0.02, z], [x, 0.098 - z * 0.3, z], [x + 0.052, 0.02, z]], () => 0.007, 5, 6), STRAW, fb);
        k.add(tie(leg, 0.125, 0.008, 0.006), STRAW, lb);
      }
      continue;
    }
    const tone = t === 3 ? '#232021' : t === 2 ? '#34313a' : '#3d3733', wide = t === 2 ? square : round, top = t === 3 ? 0.22 : 0.125;
    if (t === 3) k.add(sweep(path(x, 0, 0.04), u => [round(u) * (1 - 0.25 * u ** 3), 0.05 - 0.022 * u], 8, 10, UP), soft(tone, 0.4), fb);
    else k.add(sweep(path(x), u => [wide(u), 0.05 - 0.02 * u], 8, 10, UP), soft(tone, 0.4), fb);
    k.add(sweep(path(x, 0.038, t === 3 ? 0.04 : 0), u => [wide(u) + 0.004, 0.011], 8, 10, UP), t === 3 ? '#4a3a2c' : p.linen, fb); // 밑창
    k.add(shell(leg, 0.06, top, 12, 3, { lift: 0.012 }), soft(tone, 0.4), lb).add(tie(leg, top, 0.009, 0.015, 12), t === 3 ? p.accent : dark(tone, 0.2), lb);
  }
};

/** 직업 차림: 채집가의 대바구니, 건축가의 가죽 앞치마, 장인의 허리 앞치마와 토시, 전사의 각반. 머리는 시대의 머리 모양을 그대로 둔다. */
const job: Part = (k, l, p) => {
  const hem = HEMS[l.era], over = l.body ? 0.014 : 0, low = l.body === 3 ? 0.01 : 0; // 갑옷을 입으면 그 위에 걸친다
  if (l.job === 'gatherer') {
    const weave = shaded(STRAW, v => Math.round((v.y - 0.99) / 0.0625) % 2, REED);
    k.add(shell(BASKET, 0.99, 1.365, 14, 6), weave, 'back').add(lid(BASKET, 0.99, 14, false, 0.012), REED, 'back').add(lid(BASKET, 1.335, 14, true, 0, -0.012), dark(REED, 0.6), 'back');
    k.add(cord(BASKET, 1.365, 0.014, 0.008, 14), REED, 'back');
    for (const q of [-1, 1]) k.add(sweep([[q * 0.1, 1.3, -0.2], [q * 0.152, 1.468, -0.06], [q * 0.168, 1.425, 0.105], [q * 0.19, 1.22, 0.166], [q * 0.205, 1.08, 0.03], [q * 0.13, 1.04, -0.17]], () => [0.015, 0.005], 6, 20, radial), p.strap, TORSO);
    k.add(ball(0.052, 0.2, 0.925, 0.085, 0.8, 1.1, 0.75, 8), p.leather, 'pelvis').add(ball(0.02, 0.2, 0.962, 0.118, 1.6, 0.6, 0.5, 6), p.strap, 'pelvis');
  } else if (l.job === 'builder') {
    const hide = soft(p.leather, 0.4), v = ROBE(0, 0.83, 0.018 + low);
    k.add(shell(ROBE, hem + 0.04, 1, 10, 5, { a0: -0.8, a1: 0.8, lift: 0.012 + low }), hide, SB).add(shell(BODY, 1, 1.31, 8, 4, { a0: -0.56, a1: 0.56, lift: 0.024 + over }), hide, TORSO);
    k.add(shell(ROBE, 0.76, 0.9, 5, 1, { a0: -0.34, a1: 0.34, lift: 0.019 + low }), dark(p.leather, 0.3), SB).add(sweep([[v.x - 0.06, 0.86, v.z + 0.004], [v.x - 0.065, 0.97, v.z + 0.02]], () => 0.011, 5, 2), p.wood, SB).add(sweep([[v.x + 0.05, 0.86, v.z + 0.004], [v.x + 0.06, 0.95, v.z + 0.02]], () => 0.008, 5, 2), p.metal2, SB, p.shiny);
    for (const q of [-1, 1]) k.add(sweep([pt(BODY(q * 0.5, 1.305, 0.027 + over)), pt(BODY(q * 0.62, 1.4, 0.025 + over)), pt(BODY(q * 1.05, 1.478, 0.021 + over))], () => [0.012, 0.005], 5, 8, radial), p.strap, TORSO);
  } else if (l.job === 'crafter') {
    k.add(shell(ROBE, hem + 0.1, 1, 10, 4, { a0: -0.72, a1: 0.72, lift: 0.012 + low }), soft(p.accent2, 0.4), SB).add(band(ROBE, hem + 0.1, hem + 0.15, 6, cellOf(l.era), [p.accent2, p.accent], 0.015 + low, -0.72, 0.72), null, SB);
    for (const q of [-1, 1]) {
      const arm = ARM(q), ab = armBind(sideOf(q));
      k.add(shell(arm, 0.9, 1.065, 12, 3, { lift: 0.018 }), soft(p.leather, 0.4), ab);
      for (const y of [0.93, 1.03]) k.add(tie(arm, y, 0.007, 0.0215, 12), p.strap, ab);
    }
    k.add(new THREE.CylinderGeometry(0.03, 0.03, 0.17, 8).rotateZ(Math.PI / 2).rotateY(-0.5).translate(-0.13, 0.955, 0.125), p.linen, 'pelvis').add(new THREE.TorusGeometry(0.031, 0.006, 4, 10).rotateY(Math.PI / 2 - 0.5).translate(-0.13, 0.955, 0.125), p.accent, 'pelvis');
  } else {
    for (const q of [-1, 1]) {
      const s = sideOf(q), arm = ARM(q), leg = LEG(q), ab = armBind(s), lb = legBind(s), from = l.feet === 3 ? 0.235 : 0.14;
      k.add(shell(arm, 0.9, 1.075, 12, 3, { lift: 0.018 }), soft(p.leather, 0.4), ab);
      for (const y of [0.915, 0.99, 1.06]) k.add(tie(arm, y, 0.007, 0.0215, 12), p.accent, ab);
      k.add(shell(leg, from, 0.46, 10, 4, { lift: 0.02 }), soft(l.era === 0 ? p.hide : '#3a3431', 0.4), lb);
      for (const y of [0.26, 0.34, 0.42]) k.add(tie(leg, y, 0.007, 0.0235), l.era === 0 ? p.strap : p.accent, lb);
    }
    k.add(strap(BODY, 1.05, 0.03, 0.021 + over, 20), dark(p.leather, 0.25), TORSO);
  }
};

export const china: CivLook = {
  name: '중국',
  tones: [
    { main: '#6f7596', accent: '#a24a30', accent2: '#2c2522', linen: '#c7b58e', hide: '#98774f' },
    { main: '#3a55b4', accent: '#b23a2e', accent2: '#c9973f', linen: '#ece4d2', hide: '#4a3528' },
    { main: '#3a55b4', accent: '#b23a2e', accent2: '#d9b24c', linen: '#f2ecdf', hide: '#2f2523' },
    ...LATE_TONES,
  ],
  skins: ['#f0c6a2', '#e6b48c', '#d79e74', '#c08660'],
  hairs: ['#1a1616', '#2a211e'],
  hem: HEMS,
  cell: cellOf,
  late: STYLE,
  // 굴뚝과 번갯불(l.late)에서는 새 차림(chinaLate.ts)으로 갈아입는다. 머리카락과 옛 장비(1~3등급)는 큰길 모습 그대로 쓴다
  hair, ...outfit({ sleeves, clothes, shoes, job }, { shoes, cell: CLOUD }, [CHIMNEY, LIGHTNING]), hat, armor, cloak, shield, tool,
};
