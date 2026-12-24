import * as THREE from 'three';
import type { Look, Pal } from '../heroBody';
import { ARM, BASKET, BODY, CROWN, dark, LEG, loop, pt, radial, REED, SB, sideOf, soft, STRAW } from '../heroForm';
import { armBind, blend, METAL, shaded, TORSO, type Bind, type Paint, type SkinKit } from '../rig';
import { ball, band, ease, facet, lerp, lid, shell, sweep, TAU, type P3 } from '../sculpt';
import { KILT, lace, MEANDER, mount, sheet, STRIPES, tape } from './romeKit';
import type { Part } from './types';

// 로마의 직업 차림: 채집가의 버들 등바구니, 건축가의 가죽 앞치마, 장인의 천 앞치마와 밀랍판, 전사의 칼띠와 보호대.
// 머리 장비가 없으면 직업마다 다른 띠나 수건을 머리에 두른다. 뒤에서 볼 때가 많아 등 쪽에도 표시를 둔다.

const HEMS = [0.6, 0.58, 0.57];
/** 갑옷 위로 걸치는 것을 더 띄우는 높이 (몸 장비 0~3) */
export const OVER = [0, 0.02, 0.02, 0.022];

/** 머리에 두른 띠. 가운데가 볼록하고, 첫불의 풀린 머리 위에서는 조금 더 띄운다. tails면 뒤에서 묶은 두 끝을 늘어뜨린다. */
function fillet(k: SkinKit, l: Look, color: string, y: number, half: number, tails = true): void {
  const lift = l.era === 0 ? 0.013 : 0.007, paint = soft(color, 0.35);
  k.add(sheet(CROWN, 16, 2, (u, v) => [u * TAU, y + (v - 0.5) * 2 * half, lift - 0.007 * Math.abs(v * 2 - 1)], true), paint, 'head');
  if (!tails) return;
  const sway: Bind = v => { const t = ease(v.y, y - 0.02, y - 0.09) * 0.7; return [['head', 1 - t], ['tail0', t]]; };
  for (const q of [-1, 1]) k.add(tape([[0.03, 0, 0.004], [0.1, -0.045, 0.014], [0.17, -0.09, 0.022]].map(([a, dy, up]) => CROWN(Math.PI + q * a, y + dy, lift + up)), new THREE.Vector3(0.011, 0, 0)), paint, sway);
}

/** 허리에 두르는 앞치마. 자락의 주름 위에 매끈하게 걸치고 아래 두 귀는 둥글다. 등 뒤에서 끈을 묶어 두 끝을 늘어뜨린다. */
function apron(k: SkinKit, hem: number, half: number, paint: Paint, tie: string): void {
  k.add(sheet(KILT, 8, 3, (u, v) => { const y = lerp(hem + 0.035 * Math.abs(u * 2 - 1) ** 4, 0.984, v); return [lerp(-half, half, u), y, 0.012 + 0.008 * ease(y, 0.9, 0.98)]; }), paint, SB);
  const knot = BODY(Math.PI, 0.998, 0.028);
  k.add(facet(new THREE.OctahedronGeometry(0.016).translate(knot.x, knot.y, knot.z)), tie, 'pelvis');
  for (const q of [-1, 1]) k.add(tape([knot, KILT(Math.PI + q * 0.1, 0.93, 0.02), KILT(Math.PI + q * 0.16, 0.86, 0.022)], new THREE.Vector3(0.008, 0, 0)), tie, SB);
}

const weave = shaded(STRAW, v => 0.5 + 0.5 * Math.sin(v.y * 150) * Math.sin(Math.atan2(v.x, v.z + 0.31) * 14), REED);

/** 채집가: 버들로 엮은 등바구니와 허리 주머니, 이삭을 꽂은 풀 띠 */
function gatherer(k: SkinKit, l: Look, p: Pal): void {
  // 공통 바구니와 같은 자리여서 딴 것이 그 안에 담긴다
  k.add(shell(BASKET, 0.99, 1.365, 12, 4), weave, 'back').add(lid(BASKET, 0.99, 12, false, 0.012), REED, 'back').add(lid(BASKET, 1.335, 12, true, 0, -0.012), dark(REED, 0.6), 'back');
  k.add(sweep(loop(BASKET, 1.365, 0.006, 12), () => 0.012, 4, 12), REED, 'back');
  // 어깨끈: 어깨를 넘어 가슴을 타고 내려와 겨드랑이 밑으로 돌아간다. 어깨 위에서는 위를, 가슴과 등에서는 앞뒤를 보게 눕힌다
  const o = l.body === 3 ? 0.02 : 0; // 판갑옷 위로는 끈을 띄운다
  for (const q of [-1, 1]) k.add(lace(([[q * 0.1, 1.3, -0.2], [q * 0.152, 1.468, -0.06], [q * 0.172, 1.425, 0.1], [q * 0.2, 1.31, 0.126], [q * 0.228, 1.2, 0.068], [q * 0.215, 1.08, -0.04], [q * 0.13, 1.04, -0.17]] as P3[]).map(([x, y, z], i): P3 => (i ? [x + q * o * 0.5, y + (y > 1.4 ? o : 0), z + Math.sign(z) * o] : [x, y, z])), 0.017, 18, v => new THREE.Vector3((v.x - q * 0.08) * 0.35, Math.max(0, v.y - 1.36) * 1.5, v.z + (v.z < 0 ? -0.05 : 0.05))), soft(p.strap, 0.4), TORSO);
  k.add(ball(0.05, 0.2, 0.925, 0.085, 0.8, 1.1, 0.75, 6), soft(p.leather, 0.3), 'pelvis').add(ball(0.02, 0.2, 0.962, 0.118, 1.6, 0.6, 0.5, 6), p.strap, 'pelvis');
  if (l.head) return;
  fillet(k, l, STRAW, 1.786, 0.012, false);
  k.add(sweep([[-0.168, 1.775, -0.01], [-0.186, 1.85, -0.06], [-0.196, 1.925, -0.125]], t => 0.004 + 0.011 * Math.sin(Math.max(0, t * 1.9 - 0.9) * Math.PI) ** 0.7, 4, 6), shaded(STRAW, v => ease(v.y, 1.86, 1.8), '#7f8a4a'), 'head');
}

/** 건축가: 허리에 두른 긴 가죽 앞치마, 앞주머니에 꽂은 나무메와 끌, 머릿수건 */
function builder(k: SkinKit, l: Look, p: Pal): void {
  apron(k, HEMS[l.era] + 0.045, 0.78, soft(p.leather, 0.4), p.strap);
  k.add(sheet(KILT, 4, 1, (u, v) => [lerp(-0.3, 0.3, u), lerp(0.775, 0.9, v), 0.018]), dark(p.leather, 0.3), SB);
  k.add(sweep([pt(KILT(-0.17, 0.87, 0.026)), pt(KILT(-0.19, 0.975, 0.036))], () => 0.011, 5, 1), p.wood, SB);
  k.add(sweep([pt(KILT(0.15, 0.87, 0.024)), pt(KILT(0.17, 0.955, 0.032))], () => [0.009, 0.004], 4, 1, radial), p.metal2, SB, p.shiny);
  if (!l.head) fillet(k, l, p.linen, 1.802, 0.034);
}

/** 장인: 무늬 띠를 두른 짧은 천 앞치마, 손목의 가죽 토시, 허리띠에 매단 밀랍판과 철필, 가는 가죽 머리띠 */
function crafter(k: SkinKit, l: Look, p: Pal): void {
  const hem = HEMS[l.era] + 0.115, late = l.era === 2;
  apron(k, hem, 0.7, soft(late ? p.accent2 : blend(p.linen, p.hide, 0.8), 0.4), p.strap);
  k.add(band(KILT, hem + 0.022, hem + 0.07, late ? 3 : 6, late ? MEANDER : STRIPES, ['#000000', late ? p.main : p.linen], 0.0155, -0.525, 0.525), null, SB);
  for (const q of [-1, 1]) k.add(sheet(ARM(q), 10, 2, (u, v) => [u * TAU, lerp(0.905, 1.045, v), 0.013], true), soft(p.leather, 0.4), armBind(sideOf(q)));
  // 밀랍판: 나무 틀에 검은 밀랍을 채운 글판. 옆에 철필을 꽂았다
  mount(k, KILT, 0.3, 0.9, 0.03, () => k.add(facet(new THREE.BoxGeometry(0.066, 0.088, 0.014)), p.wood, SB).add(new THREE.PlaneGeometry(0.05, 0.07).translate(0, 0, 0.0075), '#3b3027', SB));
  k.add(tape([KILT(0.3, 0.94, 0.03), BODY(0.3, 0.992, 0.024)], new THREE.Vector3(0.004, 0, 0)), p.strap, SB);
  k.add(sweep([pt(KILT(0.4, 0.9, 0.028)), pt(BODY(0.42, 1.03, 0.03))], () => 0.004, 3, 1), p.metal2, SB, p.shiny);
  if (!l.head) fillet(k, l, p.hide, 1.786, 0.009, false);
}

/** 전사: 오른어깨에서 왼허리로 멘 칼띠, 손목 보호대, 붉은 머리띠. 돌터에는 방패 쪽인 왼 다리에 청동 정강이받이를 찬다. */
function soldier(k: SkinKit, l: Look, p: Pal): void {
  for (const q of [-1, 1]) {
    const arm = ARM(q), ab = armBind(sideOf(q));
    k.add(sheet(arm, 10, 2, (u, v) => [u * TAU, lerp(0.9, 1.07, v), 0.013], true), soft(p.leather, 0.4), ab);
    for (const y of [0.925, 1.045]) k.add(sheet(arm, 10, 1, (u, v) => [u * TAU, y + (v - 0.5) * 0.02, 0.0165], true), l.era ? p.metal : p.strap, ab, p.shiny);
  }
  if (l.era === 1) {
    const leg = LEG(1);
    k.add(sheet(leg, 6, 3, (u, v) => { const a = lerp(-1.25, 1.25, u); return [a, lerp(0.195, 0.47, v), 0.016 + 0.006 * Math.cos(a) * Math.sin(v * Math.PI)]; }), shaded(p.metal, v => ease(v.y, 0.42, 0.2) * 0.45, dark(p.metal, 0.5)), 'shinL', METAL);
    for (const y of [0.25, 0.4]) k.add(sheet(leg, 5, 1, (u, v) => [lerp(1.25, TAU - 1.25, u), y + (v - 0.5) * 0.02, 0.008]), p.strap, 'shinL');
  }
  // 칼띠: 허리 가까이에서는 부풀린 옷 위로 뜬다. 판갑옷을 입으면 어깨판 밑을 지나도록 어깨 위를 조금 낮춘다
  const rise = (y: number) => 0.021 + OVER[l.body] + (l.era === 2 ? 0.02 : 0.006) * ease(y, 1.17, 1.07), top = l.body === 3 ? 1.438 : 1.455;
  k.add(lace(Array.from({ length: 21 }, (_, i) => { const a = Math.PI + (i / 20) * TAU, y = (top + 1.025) / 2 - ((top - 1.025) / 2) * Math.sin(a); return pt(BODY(a, y, rise(y))); }), 0.017, 20, radial), dark(p.leather, 0.2), TORSO);
  if (!l.head) fillet(k, l, l.era === 0 ? p.main : p.scarf, 1.786, 0.012);
}

const JOBS = { gatherer, builder, crafter, soldier };
export const job: Part = (k, l, p) => { JOBS[l.job](k, l, p); };
