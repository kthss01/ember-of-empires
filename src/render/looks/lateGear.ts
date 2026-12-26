import * as THREE from 'three';
import type { Look, Pal } from '../heroBody';
import { BODY, CLOAK, dark, HELM, LEG, mantleBind, pt, SB, sideOf, soft, UP } from '../heroForm';
import { blend, CAPE, legBind, METAL, shaded, TORSO, type Bind, type SkinKit } from '../rig';
import { ball, ease, facet, lerp, lid, shell, surface, sweep, TAU, type P3 } from '../sculpt';
import { lace, mount, sheet, stamp, type At } from './romeKit';
import type { Part } from './types';

// 굴뚝과 번갯불 시대의 장비(4, 5등급). 규칙의 이름을 따른다: 철모와 헬멧, 철판 댄 가죽옷과 방탄 조끼, 목 긴 구두와 무릎 보호대, 모직 긴 겉옷과 물 막는 겉옷.
// 네 문명이 같은 옷본을 쓰고 빛깔, 챙의 꼴, 장식만 문명이 정한다(LateStyle). 실제 군대의 철모와 제복, 표식을 본뜨지 않았다.
// 큰길까지의 장비(1~3등급)는 문명마다 따로 그린 그대로다.

/** 한 문명이 새 시대의 장비에 입히는 빛깔과 장식 */
export interface LateStyle {
  /** 철모의 칠한 쇠 빛, 가죽옷과 멜빵의 가죽 빛 (굴뚝) */
  helm: string; hide: string;
  /** 헬멧 덮개와 방탄 조끼의 천 빛 (번갯불) */
  canvas: string;
  /** 모직 긴 겉옷의 빛, 물 막는 겉옷의 빛 */
  wool: string; oil: string;
  /** 좁은 띠와 문양에 쓰는 문명 색, 단추와 띠쇠의 빛 */
  trim: string; brass: string;
  /** 철모의 챙: 앞 너비, 뒤 너비, 끝이 처지는 깊이 */
  brim: [front: number, back: number, droop: number];
  /** 문명만의 장식. 공통 모습을 그린 뒤에 덧그린다. */
  deco?: { head?: Part; body?: Part; cloak?: Part; feet?: Part };
}

/** 겉옷을 걸쳐도 어깨와 가슴이 드러나는가. 5등급 겉옷은 등 뒤로 넘겨 입어 어깨 덮개와 깃 장식을 가리지 않는다. */
export const bareShoulders = (l: Look): boolean => !l.cloak || l.cloak === 5;
/** 쇠판의 빛. 하늘빛을 받아 하얗게 뜨지 않게 어둡게 잡는다. */
export const STEEL = '#7d8790', STEEL_DEEP = '#444d57';
/** 목을 두르는 깃이 놓이는 자리 */
export const NECK = surface([[1.44, 0.097, 0.088], [1.47, 0.094, 0.085], [1.51, 0.09, 0.08], [1.57, 0.092, 0.084]]);
/** 겉옷 자락 위에 덧입는 것을 놓는 매끈한 겉면. 허리에서 무릎 위까지 */
export const HIPS = surface([[0.45, 0.292, 0.214], [0.55, 0.288, 0.21], [0.66, 0.279, 0.202], [0.76, 0.264, 0.19], [0.87, 0.238, 0.166], [0.97, 0.207, 0.143], [1, 0.2, 0.138]], (_a, y) => 1 + Math.max(0, 0.93 - y) * 0.15);
/** 어깨와 팔 위쪽까지 덮는 덧깃이 놓이는 자리. 공통 MANTLE보다 어깨 위가 넓어서 소매의 어깨가 뚫고 나오지 않는다. */
export const SHOULDER = surface([[1.16, 0.374, 0.262], [1.24, 0.372, 0.258], [1.33, 0.364, 0.246], [1.4, 0.35, 0.224], [1.44, 0.332, 0.2], [1.465, 0.292, 0.168], [1.482, 0.2, 0.13], [1.495, 0.125, 0.1]]);
/** 어깨 위에 얹은 굽은 판 한 장. 어깨선을 따라 휘고 팔 쪽 끝은 팔을 조금 따른다. */
export const spaulder = (q: number, lift: number, wide = 0.8, low = 1.33): THREE.BufferGeometry =>
  sheet(SHOULDER, 5, 3, (u, v) => { const d = (u * 2 - 1) * wide; return [q * Math.PI / 2 + d, lerp(low + 0.035 * Math.abs(u * 2 - 1) ** 2, 1.474, v), lift - 0.012 * v]; }, false, true);
/** 어깨를 넘어가는 끈의 겉이 보는 쪽: 어깨 위에서는 위를, 가슴과 등에서는 앞뒤를 본다. */
export const over = (v: THREE.Vector3) => new THREE.Vector3(v.x * 0.35, Math.max(0, v.y - 1.36) * 1.5, v.z + (v.z < 0 ? -0.05 : 0.05));
/** 투구의 턱끈이 지나는 길 */
const CHIN: P3[] = [[0.184, 1.76, -0.03], [0.166, 1.66, 0.02], [0.1, 1.575, 0.085], [0, 1.552, 0.104], [-0.1, 1.575, 0.085], [-0.166, 1.66, 0.02], [-0.184, 1.76, -0.03]];

/** 허리띠나 조끼에 단 주머니. 덮개와 단추가 있다. */
export function pouch(k: SkinKit, a: number, y: number, lift: number, w: number, h: number, tone: string, bind: Bind, stud?: string): void {
  mount(k, BODY, a, y, lift, () => {
    k.add(facet(new THREE.BoxGeometry(w, h, 0.036).translate(0, 0, 0.016)), soft(tone, 0.35), bind);
    k.add(facet(new THREE.BoxGeometry(w + 0.006, h * 0.42, 0.006).translate(0, h * 0.3, 0.037)), dark(tone, 0.22), bind);
    if (stud) k.add(new THREE.CircleGeometry(0.007, 6).translate(0, h * 0.12, 0.0405), stud, bind, METAL);
  });
}

/** 투구 꼭대기에 앞뒤로 선 볏. 앞(front)에서 꼭대기를 넘어 뒤(back) 높이까지 투구의 굽은 면을 따라간다. */
export function comb(k: SkinKit, lift: number, front: number, back: number, high: number, wide: number, paint: Parameters<SkinKit['add']>[1], mat = 0): void {
  const N = 10, rows = Array.from({ length: N + 1 }, (_, i) => {
    const t = i / N, s = t * 2 - 1, y = s < 0 ? lerp(1.915, front, -s) : lerp(1.915, back, s);
    const base = HELM(s < 0 ? 0 : Math.PI, Math.min(1.9149, y), lift), up = new THREE.Vector3(0, base.y - 1.7, (base.z + 0.0145) * 0.8).normalize(), h = high * Math.sin(t * Math.PI) ** 0.45;
    if (Math.abs(s) < 0.2) base.setY(1.915 + 0.014 * (1 - Math.abs(s) / 0.2) + 0.002).setZ(lerp(HELM(0, 1.9149, lift).z, HELM(Math.PI, 1.9149, lift).z, (s + 0.2) / 0.4));
    return [[-wide, 0], [-wide * 0.55, h], [wide * 0.55, h], [wide, 0]].map(([x, o]) => base.clone().addScaledVector(up, o).setX(x));
  });
  const pos: number[] = [], idx: number[] = [];
  for (const row of rows) for (const v of row) pos.push(v.x, v.y, v.z);
  for (let j = 0; j < N; j++) for (let i = 0; i < 3; i++) { const a = j * 4 + i, b = a + 1, c = a + 4, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  k.add(g, paint, 'head', mat);
}

/** 머리 장비: 4등급 철모(둥근 쇠 바가지에 빙 두른 챙), 5등급 헬멧(귀와 목덜미까지 내려오는 깊은 몸에 천 덮개와 띠) */
export function helm(k: SkinKit, l: Look, p: Pal, s: LateStyle): void {
  const T = 0.013;
  if (l.head === 4) {
    const [front, back, droop] = s.brim, rim = 1.752, wide = (a: number) => lerp(back, front, 0.5 + 0.5 * Math.cos(a));
    const steel = shaded(s.helm, (v, n) => ease(v.y, 1.93, 1.76) * 0.3 + ease(n.y, 0.2, -0.8) * 0.4, dark(s.helm, 0.55));
    k.add(shell(HELM, rim, 1.915, 20, 6, { lift: T }), steel, 'head').add(lid(HELM, 1.915, 20, true, 0.014, T), blend(s.helm, '#ffffff', 0.1), 'head');
    // 챙의 윗면과 아랫면. 바깥 끝이 조금 처진다
    k.add(sheet(HELM, 20, 1, (u, v) => { const a = u * TAU; return [a, rim - droop * (1 - v), T + wide(a) * (1 - v)]; }, true), steel, 'head');
    k.add(sheet(HELM, 20, 1, (u, v) => { const a = -u * TAU; return [a, rim - 0.007 - droop * (1 - v), T - 0.014 + (wide(a) + 0.014) * (1 - v)]; }, true), dark(s.helm, 0.6), 'head');
    k.add(sheet(HELM, 20, 1, (u, v) => [u * TAU, rim + 0.003 + 0.022 * v, T + 0.0035], true), soft(s.trim, 0.3), 'head');
  } else {
    // 앞은 눈썹 위에서 끝나고 옆과 뒤는 귀와 목덜미까지 내려온다
    const edge = (a: number) => lerp(1.662, 1.75, ease(Math.cos(a), 0.1, 0.78)), H = T + 0.003;
    const cover = shaded(s.canvas, (v, n) => ease(v.y, 1.93, 1.7) * 0.28 + ease(n.y, 0.2, -0.8) * 0.35, dark(s.canvas, 0.5));
    k.add(sheet(HELM, 22, 6, (u, v) => { const a = u * TAU; return [a, lerp(edge(a), 1.915, v), H]; }, true), cover, 'head').add(lid(HELM, 1.915, 22, true, 0.014, H), blend(s.canvas, '#ffffff', 0.08), 'head');
    k.add(sheet(HELM, 22, 1, (u, v) => { const a = -u * TAU; return [a, edge(a) + 0.006 * v, H - 0.024 * v]; }, true), dark(s.canvas, 0.65), 'head'); // 안으로 말린 가장자리
    k.add(sheet(HELM, 22, 1, (u, v) => { const a = u * TAU; return [a, edge(a) - 0.003 + 0.013 * v, H + 0.003]; }, true), dark(s.canvas, 0.45), 'head');
    k.add(sheet(HELM, 22, 1, (u, v) => [u * TAU, 1.792 + 0.024 * v, H + 0.0045], true), soft(s.trim, 0.3), 'head'); // 덮개를 누르는 띠
  }
  k.add(sweep(CHIN, () => 0.0036, 4, 18), blend(s.hide, '#c9a678', 0.35), 'head');
  s.deco?.head?.(k, l, p);
}

/** 몸 장비: 4등급은 가슴과 등에 철판을 댄 가죽옷과 가죽 멜빵, 5등급은 두꺼운 앞뒤 판과 주머니가 달린 방탄 조끼 */
export function vest(k: SkinKit, l: Look, p: Pal, s: LateStyle): void {
  const caps = bareShoulders(l); // 어깨를 덮는 겉옷 밑에서는 어깨 덮개를 달지 않는다
  if (l.body === 4) {
    const J = 0.027, hide = shaded(s.hide, (v, n) => ease(v.y, 1.2, 1.0) * 0.18 + ease(n.y, 0.1, -0.8) * 0.35, dark(s.hide, 0.5));
    const steel = shaded(STEEL, (_v, n) => ease(n.y, 0.35, -0.7) * 0.45, STEEL_DEEP);
    k.add(shell(BODY, 1.0, 1.446, 24, 8, { lift: J }), hide, TORSO);
    // 허리 아래로 내려온 짧은 자락. 끝이 물결친다
    k.add(sheet(HIPS, 24, 2, (u, v) => { const a = u * TAU; return [a, lerp(0.89 + 0.016 * Math.abs(Math.sin(a * 3)), 1.0, v), 0.024 - 0.004 * v]; }, true), hide, SB);
    // 가슴과 등의 철판, 가장자리의 못
    for (const mid of [0, Math.PI]) {
      const half = (v: number) => lerp(0.9, 0.6, ease(v, 0.5, 1));
      const at: At = (u, v) => [mid + (u * 2 - 1) * half(v), lerp(1.1, 1.405, v) - (mid ? 0 : 0.035 * ease(v, 0.75, 1) * (1 - Math.abs(u * 2 - 1))), J + 0.006];
      k.add(sheet(BODY, 8, 5, at, false, true), steel, TORSO, METAL);
      for (const [u, v] of [[0.05, 0.07], [0.5, 0.06], [0.95, 0.07], [0.04, 0.5], [0.96, 0.5], [0.1, 0.92], [0.9, 0.92]]) { const [a, y, up] = at(u, v); mount(k, BODY, a, y, up + 0.003, () => k.add(new THREE.CircleGeometry(0.0075, 6), s.brass, TORSO, METAL)); }
    }
    // 가죽 멜빵: 허리띠 앞에서 어깨를 넘어 등 가운데로 모인다
    const buff = soft(blend(s.hide, '#d9c49a', 0.55), 0.35);
    for (const q of [-1, 1]) k.add(lace([pt(BODY(q * 0.4, 1.03, J + 0.012)), pt(BODY(q * 0.58, 1.25, J + 0.014)), pt(BODY(q * 0.7, 1.4, J + 0.013)), [q * 0.158, 1.474, -0.03], pt(BODY(Math.PI - q * 0.52, 1.38, J + 0.013)), pt(BODY(Math.PI - q * 0.26, 1.2, J + 0.013)), pt(BODY(Math.PI, 1.04, J + 0.012))], 0.019, 22, over), buff, TORSO);
    // 넓은 허리띠와 띠쇠, 양옆의 주머니
    k.add(sheet(BODY, 24, 1, (u, v) => [u * TAU, 0.984 + 0.05 * v, J + 0.006], true), soft(dark(s.hide, 0.4), 0.35), TORSO);
    mount(k, BODY, 0, 1.009, J + 0.01, () => k.add(facet(new THREE.BoxGeometry(0.056, 0.05, 0.012)), s.brass, 'pelvis', METAL).add(new THREE.PlaneGeometry(0.032, 0.026).translate(0, 0, 0.0065), dark(s.brass, 0.5), 'pelvis', METAL));
    for (const q of [-1, 1]) pouch(k, q * 0.8, 0.995, J + 0.008, 0.07, 0.068, dark(s.hide, 0.25), 'pelvis', s.brass);
    if (caps) for (const q of [-1, 1]) k.add(spaulder(q, 0.016, 0.7, 1.345), steel, mantleBind, METAL).add(spaulder(q, 0.01, 0.86, 1.318), dark(s.hide, 0.3), mantleBind);
  } else {
    const V = 0.034, tone = s.canvas, cloth = shaded(tone, (v, n) => ease(v.y, 1.25, 1.02) * 0.2 + ease(n.y, 0.1, -0.8) * 0.4, dark(tone, 0.5)), deep = dark(tone, 0.55), W = 1.02;
    const top = (d: number) => 1.388 + 0.037 * ease(d, 0.08, 0.6); // 목둘레가 파였다
    for (const mid of [0, Math.PI]) {
      const at: At = (u, v) => { const d = (u * 2 - 1) * W; return [mid + d, lerp(1.03, top(Math.abs(d)), v), V]; };
      k.add(sheet(BODY, 10, 6, at, false, true), cloth, TORSO);
      // 판의 두께: 아래와 양옆
      k.add(sheet(BODY, 10, 1, (u, v) => [mid + (u * 2 - 1) * W, 1.03, V - 0.016 * (1 - v)]), deep, TORSO);
      k.add(sheet(BODY, 1, 6, (u, v) => [mid + W + 0.02 * u, lerp(1.03, top(W), v), V - 0.016 * u]), deep, TORSO);
      k.add(sheet(BODY, 1, 6, (u, v) => [mid - W - 0.02 * (1 - u), lerp(1.03, top(W), v), V - 0.016 * (1 - u)]), deep, TORSO);
      // 판을 가로지르는 띠 줄. 주머니와 연장을 거는 자리다
      for (const y of [1.2, 1.262]) if (mid) k.add(sheet(BODY, 8, 1, (u, v) => [mid + (u * 2 - 1) * 0.86, y + 0.02 * v, V + 0.0025]), dark(tone, 0.3), TORSO);
    }
    // 옆구리의 조임 띠
    for (const q of [-1, 1]) k.add(sheet(BODY, 6, 2, (u, v) => [q > 0 ? lerp(W, Math.PI - W, u) : lerp(Math.PI + W, TAU - W, u), lerp(1.07, 1.29, v), V - 0.013]), soft(dark(tone, 0.45), 0.3), TORSO);
    // 어깨끈과 목을 두른 깃
    for (const q of [-1, 1]) k.add(lace([pt(BODY(q * 0.6, 1.41, V + 0.001)), [q * 0.16, 1.478, -0.02], pt(BODY(Math.PI - q * 0.6, 1.41, V + 0.001))], 0.032, 10, over), soft(dark(tone, 0.2), 0.3), TORSO);
    k.add(sheet(NECK, 12, 2, (u, v) => [lerp(0.55, TAU - 0.55, u), 1.45 + 0.055 * v, 0.016 + 0.004 * v]), cloth, 'chest');
    k.add(sheet(NECK, 12, 1, (u, v) => [lerp(TAU - 0.55, 0.55, u), 1.455 + 0.05 * v, 0.009 + 0.004 * v]), deep, 'chest');
    k.add(sheet(NECK, 12, 1, (u, v) => [lerp(0.55, TAU - 0.55, u), 1.505, 0.02 - 0.011 * v]), dark(tone, 0.3), 'chest');
    // 배의 주머니 셋, 왼가슴의 문명 문양, 등의 손잡이
    for (const a of [-0.46, 0, 0.46]) pouch(k, a, 1.1, V + 0.004, 0.082, 0.096, dark(tone, 0.3), 'spine');
    k.add(sheet(BODY, 1, 4, (u, v) => [(u - 0.5) * 0.09, lerp(1.16, 1.385, v), V + 0.0025]), dark(tone, 0.32), TORSO);
    k.add(sheet(BODY, 8, 1, (u, v) => [(u * 2 - 1) * 0.86, 1.215 + 0.02 * v, V + 0.003]), dark(tone, 0.3), TORSO);
    k.add(stamp(l.faction, (x, y) => BODY(0.44 + x * 0.14, 1.318 + y * 0.04, V + 0.003), 0.45), s.trim, TORSO);
    k.add(sweep([pt(BODY(Math.PI - 0.13, 1.385, V + 0.004)), pt(BODY(Math.PI, 1.41, V + 0.022)), pt(BODY(Math.PI + 0.13, 1.385, V + 0.004))], () => 0.006, 4, 4), deep, 'chest');
    if (caps) for (const q of [-1, 1]) k.add(spaulder(q, 0.014, 0.74, 1.345), cloth, mantleBind);
  }
  s.deco?.body?.(k, l, p);
}

/**
 * 겉옷: 4등급은 어깨 덧깃과 넓은 깃이 달린 모직 긴 겉옷, 5등급은 어깨 뒤로 넘겨 등에 드리운 물 막는 겉옷(세운 깃과 접어 넘긴 두건).
 * 바구니를 진 채집가는 어깨 부분(5등급은 깃과 두건)만 걸친다.
 */
export function overcoat(k: SkinKit, l: Look, p: Pal, s: LateStyle): void {
  const a0 = Math.PI / 2 + 0.3, a1 = Math.PI * 1.5 - 0.3, pack = l.job === 'gatherer';
  if (l.cloak === 4) {
    const tone = s.wool, deep = dark(tone, 0.5), low = 0.42, lining = dark(s.trim, 0.3);
    const wool = shaded(tone, (v, n) => ease(n.y, 0.2, -0.9) * 0.35 + ease(v.y, 1.45, 1.2) * 0.15, deep);
    // 어깨를 덮는 짧은 덧깃과 그 끝단, 밑으로 비치는 안감. 앞은 깃에서부터 벌어지고 끝단이 앞으로 갈수록 올라가, 속에 입은 옷의 앞섶이 보인다
    const cape = shaded(tone, (v, n) => ease(n.y, 0.3, -0.9) * 0.3 + ease(v.y, 1.42, 1.2) * 0.22 + 0.1 * (0.5 - 0.5 * Math.cos(Math.atan2(v.x, v.z) * 10)) * ease(v.y, 1.4, 1.25), deep);
    const gap = (v: number) => 0.14 + 0.6 * (1 - v) ** 1.6, hem = (a: number) => 1.2 + 0.07 * ease(Math.min(a, TAU - a), 1.5, 0.7);
    const wing = (lift: number, band = 1): At => (u, v) => { const g = gap(v * band), a = lerp(g, TAU - g, u), y0 = hem(a); return [a, band < 1 ? y0 + 0.024 * v : lerp(y0, 1.495, v), lift]; };
    k.add(sheet(SHOULDER, 24, 6, wing(0.014)), cape, mantleBind);
    k.add(sheet(SHOULDER, 24, 1, wing(0.017, 0.1)), soft(s.trim, 0.35), mantleBind);
    k.add(sheet(SHOULDER, 24, 1, (u, v) => { const a = lerp(gap(0), TAU - gap(0), u); return [a, hem(a), -0.03 + 0.044 * v]; }), lining, mantleBind);
    // 벌어진 앞단: 안으로 접힌 두께에 안감이 비친다
    for (const q of [-1, 1]) k.add(sheet(SHOULDER, 1, 6, (u, v) => { const t = q > 0 ? 1 - u : u, g = gap(v) - 0.05 * t; return [q > 0 ? g : TAU - g, lerp(hem(gap(v)), 1.495, v), lerp(0.014, -0.014, t)]; }), lining, mantleBind);
    if (!pack) {
      const folds = shaded(tone, v => (0.5 - 0.5 * Math.sin(Math.atan2(v.x, v.z) * 11)) * ease(v.y, 1.36, 0.9) * 0.45 + 0.05, deep);
      k.add(shell(CLOAK, low, 1.46, 18, 12, { a0, a1 }), folds, CAPE).add(shell(CLOAK, low, 1.46, 18, 6, { a0, a1, lift: -0.008, flip: true }), lining, CAPE);
      k.add(shell(CLOAK, low, low + 0.045, 18, 1, { a0, a1, lift: 0.004 }), dark(tone, 0.3), CAPE);
      // 허리 뒤의 조임 띠와 단추 둘
      k.add(sheet(CLOAK, 6, 1, (u, v) => [Math.PI + lerp(-0.44, 0.44, u), 1.0 + 0.05 * v, 0.014]), dark(tone, 0.22), CAPE);
      for (const q of [-1, 1]) mount(k, CLOAK, Math.PI + q * 0.36, 1.025, 0.017, () => k.add(new THREE.CircleGeometry(0.016, 6), s.brass, 'cape1', METAL));
    }
    // 세워 올린 넓은 깃과 앞을 여미는 사슬
    const COLLAR = surface([[1.44, 0.122, 0.108], [1.5, 0.117, 0.102], [1.58, 0.126, 0.108]]);
    k.add(sheet(COLLAR, 12, 2, (u, v) => [lerp(0.62, TAU - 0.62, u), 1.455 + 0.078 * v, 0.022 + 0.03 * v * v]), wool, 'chest');
    k.add(sheet(COLLAR, 12, 2, (u, v) => [lerp(TAU - 0.62, 0.62, u), 1.46 + 0.073 * v, 0.014 + 0.03 * v * v]), lining, 'chest');
    for (const q of [-1, 1]) mount(k, SHOULDER, q * 0.31, 1.412, 0.018, () => k.add(new THREE.CircleGeometry(0.014, 6), s.brass, 'chest', METAL));
    k.add(sweep([pt(SHOULDER(-0.31, 1.412, 0.02)), pt(SHOULDER(-0.15, 1.39, 0.012)), pt(SHOULDER(0, 1.38, 0.008)), pt(SHOULDER(0.15, 1.39, 0.012)), pt(SHOULDER(0.31, 1.412, 0.02))], () => 0.004, 4, 8), s.brass, 'chest', METAL);
  } else {
    // 어깨 뒤로 넘겨 등에만 드리운 짧은 비옷. 어깨와 팔, 윗옷의 앞이 그대로 보여 번갯불의 각진 윤곽이 남는다
    const tone = s.oil, deep = dark(tone, 0.5), low = 0.9;
    // 기름 먹인 천: 위를 보는 면이 밝게 번들거린다
    const oil = shaded(blend(tone, '#fff4dc', 0.2), (_v, n) => 0.9 * (1 - ease(n.y, -0.35, 0.8)), deep);
    if (!pack) {
      // 등판: 조끼의 등과 손잡이에 닿지 않게 위쪽을 띄우고, 자락은 덜 벌어지게 당긴다. 어깨 덮개 밑으로 들어가게 위로 갈수록 좁아진다
      // 자락의 모서리는 둥글게 올라간다
      const off = (y: number) => 0.008 + 0.03 * ease(y, 1.16, 1.4) - 0.045 * ease(y, 1.2, 0.9), half = (y: number) => 0.95 - 0.25 * ease(y, 1.26, 1.44), R = 8;
      const end = (d: number) => low + 0.11 * Math.abs(d) ** 3;
      const back = (side: number, lift: number): At => (u, v) => { const d = u * 2 - 1, y = lerp(end(d), 1.44, v); return [Math.PI + side * d * half(y), y, off(y) + lift]; };
      k.add(sheet(CLOAK, 12, R, back(1, 0)), oil, CAPE).add(sheet(CLOAK, 12, R, back(-1, -0.008)), deep, CAPE);
      k.add(sheet(CLOAK, 12, 1, (u, v) => { const d = u * 2 - 1, y = end(d) + 0.012 + 0.03 * v; return [Math.PI + d * half(y), y, off(y) + 0.003]; }), soft(s.trim, 0.3), CAPE);
      k.add(stamp(l.faction, (x, y) => CLOAK(Math.PI + x * 0.3, 1.15 + y * 0.08, off(1.15) + 0.004), 0.45), soft(s.trim, 0.3), CAPE);
    }
    // 목을 두른 세운 깃. 앞을 터서 속의 목수건과 깃이 보이고, 끈과 막대 단추 하나로 여민다
    const open = 0.42;
    k.add(sheet(NECK, 14, 2, (u, v) => [lerp(open, TAU - open, u), 1.446 + 0.078 * v, 0.03 + 0.014 * v * v]), oil, 'chest');
    k.add(sheet(NECK, 14, 2, (u, v) => [lerp(TAU - open, open, u), 1.45 + 0.074 * v, 0.022 + 0.014 * v * v]), deep, 'chest');
    k.add(sheet(NECK, 14, 1, (u, v) => [lerp(open, TAU - open, u), 1.524, 0.044 - 0.009 * v]), soft(s.trim, 0.3), 'chest');
    k.add(sweep([pt(NECK(-open, 1.482, 0.036)), pt(NECK(0, 1.468, 0.04)), pt(NECK(open, 1.482, 0.036))], () => 0.0045, 4, 4), deep, 'chest');
    mount(k, NECK, 0, 1.468, 0.043, () => k.add(facet(new THREE.CylinderGeometry(0.0075, 0.0075, 0.04, 5).rotateZ(Math.PI / 2)), p.wood, 'chest'));
    // 목덜미에 접어 넘긴 두건과 조임 끈
    k.add(ball(0.1, 0, 1.44, -0.185, 1.5, 0.8, 0.62, 8), oil, 'chest');
    k.add(sweep([[-0.135, 1.478, -0.125], [0, 1.452, -0.252], [0.135, 1.478, -0.125]], () => 0.006, 4, 6), deep, 'chest');
  }
  s.deco?.cloak?.(k, l, p);
}

const footZ = (u: number) => -0.064 + u * 0.235, footWide = (t: number) => 0.045 + 0.014 * Math.sin(Math.min(1, t * 1.15) * Math.PI), STATIONS = [0, 0.25, 0.5, 0.78, 1];
/**
 * 가죽 구두와 장화. 발은 공통 발과 같은 자리여서 걸음이 그대로 맞는다. top은 목의 높이다.
 * cuff를 주면 목을 접어 내린 밝은 안쪽 가죽을, cap을 주면 코에 덧댄 쇠를 그린다.
 */
export function boots(k: SkinKit, hide: string, top: number, o: { cuff?: string; cap?: string } = {}): void {
  const skin = soft(hide, 0.45), sole = dark(hide, 0.5);
  for (const q of [-1, 1]) {
    const s = sideOf(q), x = q * 0.105, leg = LEG(q), lb = legBind(s), rim = (a: number) => top + 0.02 * Math.cos(a);
    const fb: Bind = v => { const w = ease(v.z, 0.07, 0.125); return [[`foot${s}`, 1 - w], [`toe${s}`, w]]; };
    k.add(sweep(STATIONS.map(u => [x, 0.052 - 0.02 * u, footZ(u)] as P3), u => [footWide(u) + 0.005, 0.052 - 0.02 * u], 8, 8, UP), skin, fb);
    k.add(sweep(STATIONS.map(u => [x, 0.0106, footZ(u) + (u - 0.5) * 0.012] as P3), u => [footWide(u) + 0.008, 0.014], 6, 6, UP), sole, fb);
    k.add(sweep([[x, 0.011, -0.072], [x, 0.011, -0.014]], () => [0.043, 0.017], 6, 1, UP), sole, `foot${s}`); // 굽
    if (o.cap) k.add(sweep([[x, 0.036, 0.118], [x, 0.03, 0.176]], t => [footWide(0.86 + t * 0.14) + 0.0075, 0.032 - 0.008 * t], 8, 2, UP), o.cap, `toe${s}`, METAL);
    // 목: 장딴지의 굴곡을 따르게 줄을 다리의 줄에 맞춘다
    const rows = [0.06, 0.1, 0.18, 0.26, 0.345, 0.41].filter(y => y < top - 0.03), n = rows.length;
    k.add(sheet(leg, 10, n, (u, v) => { const a = u * TAU, j = Math.round(v * n); return [a, j < n ? rows[j] : rim(a), 0.017 + 0.003 * v]; }, true), skin, lb);
    k.add(sheet(leg, 10, 1, (u, v) => { const a = u * TAU; return [a, rim(a) + 0.003, 0.0205 - 0.012 * v]; }, true), dark(hide, 0.5), lb);
    if (o.cuff) k.add(sheet(leg, 10, 1, (u, v) => { const a = u * TAU; return [a, rim(a) - 0.058 + 0.061 * v, 0.0235]; }, true), soft(o.cuff, 0.4), lb);
  }
}

/** 발 장비: 4등급은 코에 쇠를 대고 죔쇠를 단 목 긴 구두, 5등급은 끈을 맨 군화와 무릎 보호대 */
export function footwear(k: SkinKit, l: Look, p: Pal, s: LateStyle): void {
  if (l.feet === 4) {
    boots(k, dark(p.leather, 0.4), 0.425, { cuff: blend(p.leather, '#a07a54', 0.6), cap: STEEL });
    for (const q of [-1, 1]) { // 발목을 조이는 끈과 바깥쪽의 죔쇠
      const leg = LEG(q), sd = sideOf(q);
      k.add(sheet(leg, 10, 1, (u, v) => [u * TAU, 0.118 + 0.022 * v, 0.023], true), dark(p.leather, 0.15), `shin${sd}`);
      mount(k, leg, q * 1.45, 0.129, 0.026, () => k.add(facet(new THREE.BoxGeometry(0.024, 0.024, 0.006)), s.brass, `shin${sd}`, METAL));
    }
  } else {
    const hide = '#3d3833';
    boots(k, hide, 0.29);
    for (const q of [-1, 1]) {
      const leg = LEG(q), sd = sideOf(q), pad = soft(dark(s.canvas, 0.4), 0.4);
      // 끈을 꿴 앞섶: 밝은 끈이 가로로 넷
      for (let i = 0; i < 4; i++) k.add(sheet(leg, 2, 1, (u, v) => [lerp(-0.42, 0.42, u), 0.105 + i * 0.045 + 0.011 * v, 0.022]), '#b9ad94', `shin${sd}`);
      // 무릎 보호대: 무릎뼈를 덮은 두툼한 판과 오금을 도는 끈 둘
      k.add(sheet(leg, 6, 4, (u, v) => { const a = lerp(-1.2, 1.2, u); return [a, lerp(0.448, 0.588, v), 0.019 + 0.014 * Math.sin(v * Math.PI) ** 0.7 * Math.cos(a * 0.85)]; }), pad, `shin${sd}`);
      for (const y of [0.462, 0.562]) k.add(sheet(leg, 10, 1, (u, v) => [u * TAU, y + 0.016 * v, 0.0165], true), dark(s.canvas, 0.6), y > 0.5 ? `thigh${sd}` : `shin${sd}`);
    }
  }
  s.deco?.feet?.(k, l, p);
}
