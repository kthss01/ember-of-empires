import * as THREE from 'three';
import type { LookEra } from '../sim/era';
import type { FactionId, Job } from '../sim/types';
import { emblem } from './emblem';
import { face, hair, hands, type Look, type Pal } from './heroBody';
import { ARM, ARM_ROWS, BASKET, BODY, BONE, bump, CLOAK, cloth, cord, CROWN, dark, fur, headband, HELM, HEM, LEG, LEG_ROWS, loop, MANTLE, mantleBind, PLATE, pt, radial, REED, SB, SCALE, sideOf, SKIRT, soft, strap, STRAW, UP, vee } from './heroForm';
import { CIVS } from './looks';
import { footwear, helm, overcoat, vest } from './looks/lateGear';
import { RUCK } from './looks/lateWear';
import type { Part } from './looks/types';
import { armBind, blend, CAPE, GLOW, legBind, METAL, shaded, SkinKit, TORSO, type Bind, type Paint } from './rig';
import { ball, band, CELLS, ease, facet, lerp, lid, shell, sweep, TAU, type Cell, type P3 } from './sculpt';

// 주인공의 옷. 문명마다 다른 차림은 looks 폴더의 파일이 만들고, 거기서 비워 둔 것은 여기 있는 공통 모습으로 그린다.
// 시대가 오르면 가죽에서 베옷, 물들인 옷으로 바뀌고 직업과 입은 장비가 겉으로 드러난다.

/** 옷과 장신구에 쓰는 색. 옷 색은 문명과 시대가 정하고, 쇠붙이는 시대에 따라 뼈와 돌에서 청동, 강철로 바뀐다. */
export function palette(f: FactionId, era: LookEra, late = 0, dye?: string): Pal {
  const all = CIVS[f].tones, t = all[Math.min(era + late, all.length - 1)], main = dye ?? t.main; // 굴뚝과 번갯불의 옷 색은 넷째, 다섯째 칸
  return {
    main, deep: blend(main, '#1d1a22', 0.42), accent: t.accent, accent2: t.accent2,
    linen: t.linen, hide: t.hide, fur: '#cdb89a', leather: era === 2 ? '#5e3b29' : '#6f4a33', strap: '#8c6242', wood: '#80593a',
    metal: ['#e6dabd', '#c98a48', '#b9c3ca'][era], metal2: ['#8d9093', '#a36c35', '#e6b450'][era], shiny: era === 0 ? 0 : 1,
    scarf: t.scarf ?? '#a83a33', gold: '#e6b450',
  };
}
/** 자락 끝의 높이 */
export const hemOf = (l: Look): number => CIVS[l.faction].hem?.[l.era] ?? HEM[l.era];
/** 옷단에 두르는 무늬 */
export const cellOf = (l: Look): Cell => { const c = CIVS[l.faction].cell; return typeof c === 'function' ? c(l.era) : c ?? CELLS[l.faction]; };

/** 주인공 한 사람의 모델. shade는 그림자만 드리우는 단순한 모습이다. */
export function heroModel(l: Look): { body: THREE.BufferGeometry; shade: THREE.BufferGeometry } {
  const k = new SkinKit(), c = CIVS[l.faction], p = palette(l.faction, l.era, l.late, l.dye);
  /** 문명의 것이 있으면 그것을, 없거나 false를 돌려주면 공통 모습을 쓴다. */
  const use = (own: Part | undefined, base: Part) => { if (!own || own(k, l, p) === false) base(k, l, p); };
  face(k, l); use(c.hair, () => hair(k, l, p.scarf)); hands(k, l.skin);
  // 굴뚝과 번갯불의 장비(4, 5등급)는 모든 문명이 한 옷본을 쓰고 빛깔과 장식만 문명이 정한다. lookOf가 그 차림을 만든 문명에만 4, 5를 준다
  const late = (n: number, own: Part | undefined, next: (k: SkinKit, l: Look, p: Pal, s: NonNullable<typeof c.late>) => void): Part | undefined => (n > 3 && c.late ? (k, l, p) => next(k, l, p, c.late!) : own);
  skin(k, l, p); use(c.sleeves, sleeves); use(c.clothes, (k, l, p) => { clothes(k, l, p); scarf(k, l, p); }); use(late(l.feet, c.shoes, footwear), shoes);
  pot(k, l, p); use(c.job, JOB_GEAR[l.job]);
  if (l.head) use(late(l.head, c.hat, helm), hat);
  if (l.body) use(late(l.body, c.armor, vest), armor);
  if (l.cloak) use(late(l.cloak, c.cloak, overcoat), cloak);
  charm(k, l, p);
  return { body: k.build(), shade: shadow(l) };
}

/** 팔다리의 살. 무릎과 팔꿈치는 조금 붉고 밝으며, 접히는 곳과 몸 안쪽은 그늘진다. */
const skin: Part = (k, l) => {
  const base = new THREE.Color(l.skin), under = base.clone().multiplyScalar(0.55), fold = new THREE.Color(blend(l.skin, '#7a3a2c', 0.5)), warm = new THREE.Color(blend(l.skin, '#c4573f', 0.26)), lit = new THREE.Color(blend(l.skin, '#ffe6c9', 0.22));
  const tone = soft(l.skin, 0.3);
  for (const q of [-1, 1]) {
    const s = sideOf(q), arm = ARM(q), leg = LEG(q);
    const armTone: Paint = (p, n, out) => {
      const front = Math.max(0, n.z), back = Math.max(0, -n.z), inner = Math.max(0, -n.x * q);
      out.copy(base).lerp(warm, 0.5 * bump(p.y, 1.11, 0.04) * back).lerp(lit, 0.3 * bump(p.y, 1.39, 0.05) * (1 - inner) * Math.max(0, n.y + 0.4));
      out.lerp(under, ease(n.y, 0.2, -0.9) * 0.3).lerp(fold, Math.min(0.7, 0.55 * bump(p.y, 1.122, 0.024) * front + 0.3 * bump(p.y, 0.886, 0.016) + 0.22 * inner * ease(p.y, 1.15, 1.4)));
    };
    const legTone: Paint = (p, n, out) => {
      const front = Math.max(0, n.z), back = Math.max(0, -n.z), inner = Math.max(0, -n.x * q);
      out.copy(base).lerp(warm, 0.5 * bump(p.y, 0.515, 0.05) * front).lerp(lit, 0.4 * bump(p.y, 0.528, 0.03) * front * front);
      out.lerp(under, ease(n.y, 0.2, -0.9) * 0.3).lerp(fold, Math.min(0.7, 0.5 * bump(p.y, 0.452, 0.022) * front + 0.5 * bump(p.y, 0.5, 0.036) * back + 0.2 * bump(p.y, 0.25, 0.05) * back + 0.2 * inner * ease(p.y, 0.35, 0.95)));
    };
    k.add(shell(arm, 0.875, 1.445, 12, 0, { ys: ARM_ROWS }), armTone, armBind(s)).add(lid(arm, 1.445, 12, true, 0.012), tone, `upperArm${s}`);
    k.add(shell(leg, 0.06, 0.99, 12, 0, { ys: LEG_ROWS }), legTone, legBind(s));
  }
};

/** 소매와 바지. 첫불에는 맨팔에 끈만 감고, 큰길에는 긴소매와 바지를 입는다. */
const sleeves: Part = (k, l, p) => {
  const sleeve = l.era === 0 ? p.hide : l.era === 1 ? p.linen : p.main, long = l.era === 2;
  for (const q of [-1, 1]) {
    const s = sideOf(q), arm = ARM(q), leg = LEG(q), ab = armBind(s), lb = legBind(s);
    if (l.era > 0) {
      const end = long ? 0.95 : 1.19;
      k.add(shell(arm, end, 1.447, 10, long ? 10 : 5, { lift: 0.011 }), soft(sleeve, 0.45), ab).add(lid(arm, 1.447, 10, true, 0.014, 0.011), sleeve, `upperArm${s}`);
      k.add(cord(arm, end, 0.011, 0.014, 12), l.era === 2 ? p.gold : p.accent, ab);
    } else k.add(cord(arm, 1.2, 0.009, 0.006, 12), p.strap, ab).add(cord(arm, 1.172, 0.006, 0.005, 12), p.accent2, ab); // 맨팔에 감은 끈
    if (l.era === 2) k.add(shell(leg, 0.2, 0.99, 10, 9, { lift: 0.01 }), soft(dark(p.linen, 0.25), 0.45), lb);
    else if (l.era === 0) for (const y of [0.3, 0.36, 0.42]) k.add(cord(leg, y, 0.007, 0.005, 10), p.strap, lb); // 종아리에 감은 끈
  }
};

/** 윗옷과 자락, 허리띠 */
const clothes: Part = (k, l, p) => {
  const e = l.era, top = e === 0 ? p.hide : e === 1 ? p.linen : p.main, hem = hemOf(l), trim = e === 2 ? p.gold : p.accent;
  k.add(shell(BODY, 0.985, 1.478, 24, 10, { lift: 0.012 }), cloth(top, dark(top)), TORSO);
  k.add(lid(BODY, 1.478, 28, true, 0.012, 0.008), l.skin, 'chest');
  k.add(shell(SKIRT, hem, 0.99, 36, 8), cloth(p.main, p.deep), SB).add(shell(SKIRT, hem, 0.99, 36, 3, { flip: true, lift: -0.004 }), dark(p.deep, 0.3), SB);
  if (e === 0) { // 첫불: 깊이 판 목선, 한쪽 어깨에 걸친 털가죽, 해진 밑단
    k.add(vee(BODY, 0.42, 1.478, 1.27, 0.015), l.skin, TORSO);
    k.add(strap(BODY, a => 1.26 - 0.19 * Math.sin(a), 0.05, 0.018), fur(p.fur), TORSO);
    k.add(band(SKIRT, hem - 0.055, hem, 20, CELLS.teeth, [p.main], 0), null, SB);
  } else {
    k.add(band(SKIRT, hem, hem + 0.078, 18, cellOf(l), [p.deep, trim], 0.004), null, SB);
    k.add(cord(SKIRT, hem + 0.09, 0.006, 0.006, 36), trim, SB);
    if (e === 1) k.add(vee(BODY, 0.3, 1.478, 1.385, 0.0145), l.skin, TORSO).add(cord(BODY, 1.478, 0.012, 0.014), p.accent, TORSO);
    else { // 큰길: 여며 입은 깃과 금실
      const lapel = (from: number, to: number) => Array.from({ length: 9 }, (_, i) => pt(BODY(lerp(from, to, i / 8), lerp(1.476, 1.03, i / 8), 0.017)));
      k.add(sweep(lapel(0.62, -0.3), () => [0.021, 0.006], 6, 16, radial), p.gold, TORSO).add(sweep(lapel(-0.62, -0.06), () => [0.013, 0.005], 6, 16, radial), p.linen, TORSO);
      k.add(cord(BODY, 1.478, 0.013, 0.015), p.linen, TORSO);
    }
    if (!l.cloak && l.job !== 'gatherer') k.add(emblem(l.faction, (x, y) => BODY(Math.PI + x * 0.4, 1.262 + y * 0.085, 0.0145)), e === 2 ? p.gold : p.accent, TORSO); // 등에 진영 문양
  }
  // 허리띠와 고리
  const front = BODY(0, 1.012, 0.024);
  k.add(strap(BODY, 1.012, 0.032, 0.019), e === 0 ? p.strap : p.leather, TORSO);
  k.add(facet(new THREE.CylinderGeometry(0.03, 0.03, 0.016, 6).rotateX(Math.PI / 2).translate(front.x, front.y, front.z)), p.metal2, 'pelvis', p.shiny);
};

/** 허리춤에 차는 불씨 단지. 어느 문명이든 불씨를 지키는 사람의 표시다. */
const pot: Part = (k, _l, p) => {
  const at = BODY(-0.72, 0.96, 0.05);
  k.add(ball(0.036, at.x, at.y, at.z, 1, 1.1, 1, 8), '#5b4034', 'pelvis').add(ball(0.03, at.x, at.y + 0.004, at.z, 1.25, 0.38, 1.25, 8), '#ffb14a', 'pelvis', GLOW);
  k.add(sweep([[at.x, at.y + 0.03, at.z], [at.x + 0.01, 1.0, at.z - 0.03]], () => 0.005, 4, 2), p.strap, 'pelvis');
};

/** 신. 장비가 없으면 시대에 맞는 가벼운 신을 신는다. */
const shoes: Part = (k, l, p) => {
  const t = l.feet, color = t >= 2 ? p.leather : l.era === 0 ? p.hide : blend(p.leather, p.linen, 0.3), top = [0.15, 0.13, 0.33, 0.43][t];
  const path = (x: number, drop = 0): P3[] => [0, 0.25, 0.5, 0.78, 1].map(u => [x, 0.05 - 0.02 * u - drop, -0.064 + u * 0.235]);
  const wide = (u: number) => 0.045 + 0.014 * Math.sin(Math.min(1, u * 1.15) * Math.PI);
  for (const q of [-1, 1]) {
    const s = sideOf(q), x = q * 0.105, leg = LEG(q), lb = legBind(s);
    const fb: Bind = v => { const w = ease(v.z, 0.07, 0.125); return [[`foot${s}`, 1 - w], [`toe${s}`, w]]; };
    k.add(sweep(path(x), u => [wide(u), 0.05 - 0.02 * u], 8, 10, UP), t === 1 ? soft(l.skin, 0.3) : soft(color, 0.45), fb);
    if (t === 1) { // 짚신: 바닥과 발등을 가로지르는 끈
      k.add(sweep(path(x, 0.036), u => [wide(u) + 0.006, 0.012], 8, 10, UP), REED, fb);
      for (const z of [0.005, 0.075]) k.add(sweep([[x - 0.052, 0.02, z], [x, 0.098 - z * 0.3, z], [x + 0.052, 0.02, z]], () => 0.007, 5, 6), STRAW, fb);
      for (const y of [0.13, 0.19, 0.25]) k.add(cord(leg, y, 0.007, 0.005, 10), STRAW, lb);
      continue;
    }
    k.add(shell(leg, 0.06, top, 12, 5, { lift: 0.012 }), soft(color, 0.4), lb).add(cord(leg, top, 0.012, 0.014, 12), t ? dark(color, 0.3) : p.strap, lb);
    if (t === 2) k.add(cord(leg, 0.2, 0.008, 0.014, 12), p.strap, lb).add(ball(0.014, x + q * 0.068, 0.2, 0, 0.5, 1, 1, 6), p.metal2, lb, p.shiny);
    if (t === 3) { // 징 박은 신: 쇠 코와 정강이 쇠판
      k.add(ball(0.05, x, 0.036, 0.135, 1.02, 0.72, 0.9, 8), '#aab4bb', `toe${s}`, METAL);
      k.add(shell(leg, 0.15, 0.41, 6, 3, { a0: -0.85, a1: 0.85, lift: 0.02 }), shaded('#b9c3ca', v => ease(v.y, 0.4, 0.15) * 0.5, '#69737c'), lb, METAL);
      for (const y of [0.2, 0.3, 0.4]) k.add(cord(leg, y, 0.006, 0.022, 12), '#8d979e', lb, METAL);
    }
  }
};

/** 불씨를 지키는 사람의 붉은 목도리. 두 가닥이 등 뒤로 흩날린다. */
const scarf: Part = (k, l, p) => {
  k.add(sweep(loop(BODY, a => 1.47 - 0.03 * Math.cos(a), 0.02), () => [0.04, 0.016], 6, 22, radial), soft(p.scarf, 0.5), TORSO);
  const knot = BODY(0.42, 1.438, 0.03);
  k.add(ball(0.024, knot.x, knot.y, knot.z, 1, 0.85, 0.8, 6), dark(p.scarf, 0.18), TORSO);
  for (const q of [0, 1]) k.add(sweep([pt(knot), pt(BODY(0.4 + q * 0.16, 1.39 - q * 0.012, 0.03)), pt(BODY(0.36 + q * 0.24, 1.335 - q * 0.02, 0.026))], t => [0.02 - t * 0.007, 0.004], 4, 6, radial), soft(p.scarf, 0.35), TORSO);
  if (l.cloak > 1 || l.job === 'gatherer') return;
  for (const q of [-1, 1]) k.add(sweep([[q * 0.03, 1.47, -0.118], [q * 0.062, 1.38, -0.195], [q * 0.078, 1.24, -0.205], [q * 0.07, 1.08 + q * 0.03, -0.21]], t => [0.03 - t * 0.008, 0.004], 4, 12, new THREE.Vector3(0, 0, -1)), soft(p.scarf, 0.35), CAPE);
};

const JOB_GEAR: Record<Job, Part> = {
  /** 채집가: 등바구니와 허리 주머니, 깃을 꽂은 머리띠 */
  gatherer(k, l, p) {
    const weave = shaded(STRAW, v => 0.5 + 0.5 * Math.sin(v.y * 150) * Math.sin(Math.atan2(v.x, v.z + 0.31) * 14), REED);
    k.add(shell(BASKET, 0.99, 1.365, 14, 6), weave, 'back').add(lid(BASKET, 0.99, 14, false, 0.012), REED, 'back').add(lid(BASKET, 1.335, 14, true, 0, -0.012), dark(REED, 0.6), 'back');
    k.add(cord(BASKET, 1.365, 0.014, 0.008, 14), REED, 'back').add(cord(BASKET, 1.16, 0.008, 0.006, 14), REED, 'back');
    for (const q of [-1, 1]) k.add(sweep([[q * 0.1, 1.3, -0.2], [q * 0.152, 1.468, -0.06], [q * 0.168, 1.425, 0.105], [q * 0.19, 1.22, 0.166], [q * 0.205, 1.08, 0.03], [q * 0.13, 1.04, -0.17]], () => [0.015, 0.005], 6, 20, radial), p.strap, TORSO);
    k.add(ball(0.052, 0.2, 0.925, 0.085, 0.8, 1.1, 0.75, 8), p.leather, 'pelvis').add(ball(0.02, 0.2, 0.962, 0.118, 1.6, 0.6, 0.5, 6), p.strap, 'pelvis');
    if (l.head) return;
    headband(k, p.accent2);
    k.add(sweep([[-0.163, 1.786, -0.03], [-0.186, 1.87, -0.075], [-0.192, 1.95, -0.14]], t => [0.022 * Math.sin(Math.min(1, t * 1.3 + 0.12) * Math.PI) + 0.003, 0.003], 4, 8, new THREE.Vector3(-1, 0.2, 0)), shaded('#6fa35a', v => ease(v.y, 1.88, 1.95), '#f3f1e6'), 'head');
  },
  /** 건축가: 가슴까지 올라오는 가죽 앞치마와 질끈 맨 머릿수건 */
  builder(k, l, p) {
    const hide = soft(p.leather, 0.4), v = SKIRT(0, 0.83, 0.02);
    k.add(shell(SKIRT, hemOf(l) + 0.03, 1, 10, 5, { a0: -0.8, a1: 0.8, lift: 0.014 }), hide, SB).add(shell(BODY, 1, 1.31, 8, 4, { a0: -0.56, a1: 0.56, lift: 0.021 + (l.body ? 0.012 : 0) }), hide, TORSO);
    k.add(shell(SKIRT, 0.76, 0.9, 5, 1, { a0: -0.34, a1: 0.34, lift: 0.021 }), dark(p.leather, 0.3), SB).add(sweep([[v.x - 0.06, 0.86, v.z + 0.004], [v.x - 0.065, 0.97, v.z + 0.02]], () => 0.011, 5, 2), p.wood, SB).add(sweep([[v.x + 0.05, 0.86, v.z + 0.004], [v.x + 0.06, 0.95, v.z + 0.02]], () => 0.008, 5, 2), p.metal2, SB, p.shiny);
    for (const q of [-1, 1]) k.add(sweep([pt(BODY(q * 0.5, 1.305, 0.022)), pt(BODY(q * 0.62, 1.4, 0.02)), pt(BODY(q * 1.05, 1.478, 0.016))], () => [0.012, 0.005], 5, 8, radial), p.strap, TORSO);
    if (l.head) return;
    k.add(shell(CROWN, 1.768, 1.842, 20, 2, { lift: 0.005 }), soft(p.linen, 0.4), 'head');
    for (const q of [-1, 1]) k.add(sweep([[q * 0.01, 1.8, -0.19], [q * 0.05, 1.775, -0.238], [q * 0.075, 1.7, -0.252]], t => [0.02 - t * 0.008, 0.004], 4, 6, new THREE.Vector3(0, 0, -1)), p.linen, 'head');
  },
  /** 장인: 허리 앞치마와 팔 토시, 손끝이 드러나는 작은 모자 */
  crafter(k, l, p) {
    k.add(shell(SKIRT, hemOf(l) + 0.1, 1, 10, 4, { a0: -0.72, a1: 0.72, lift: 0.014 }), soft(p.accent2, 0.4), SB).add(band(SKIRT, hemOf(l) + 0.1, hemOf(l) + 0.15, 6, cellOf(l), [p.accent2, p.accent], 0.017, -0.72, 0.72), null, SB);
    for (const q of [-1, 1]) {
      const arm = ARM(q), ab = armBind(sideOf(q));
      k.add(shell(arm, 0.9, 1.065, 12, 3, { lift: 0.014 }), soft(p.leather, 0.4), ab).add(cord(arm, 0.93, 0.006, 0.017, 12), p.strap, ab).add(cord(arm, 1.03, 0.006, 0.017, 12), p.strap, ab);
    }
    k.add(new THREE.CylinderGeometry(0.03, 0.03, 0.17, 8).rotateZ(Math.PI / 2).rotateY(-0.5).translate(-0.13, 0.955, 0.125), p.linen, 'pelvis').add(new THREE.TorusGeometry(0.031, 0.006, 4, 10).rotateY(Math.PI / 2 - 0.5).translate(-0.13, 0.955, 0.125), p.accent, 'pelvis');
    if (l.head) return;
    k.add(shell(CROWN, 1.772, 1.908, 20, 5, { lift: 0.005 }), soft(p.main, 0.4), 'head').add(lid(CROWN, 1.908, 20, true, 0.01, 0.005), p.main, 'head').add(cord(CROWN, 1.776, 0.011, 0.008, 20), p.accent, 'head');
  },
  /** 전사: 팔과 정강이 보호대, 어깨 덮개, 쇠를 댄 이마띠 */
  soldier(k, l, p) {
    for (const q of [-1, 1]) {
      const s = sideOf(q), arm = ARM(q), leg = LEG(q), ab = armBind(s), lb = legBind(s);
      k.add(shell(arm, 0.9, 1.075, 12, 3, { lift: 0.014 }), soft(p.leather, 0.4), ab);
      for (const y of [0.915, 0.99, 1.06]) k.add(cord(arm, y, 0.007, 0.017, 12), p.metal, ab, p.shiny);
      if (l.feet < 3) k.add(shell(leg, 0.15, 0.45, 8, 4, { a0: -1.2, a1: 1.2, lift: 0.021 }), soft(p.leather, 0.4), lb).add(shell(leg, 0.2, 0.42, 3, 3, { a0: -0.35, a1: 0.35, lift: 0.026 }), p.metal, lb, p.shiny);
    }
    k.add(ball(0.1, -0.276, 1.398, 0, 1, 0.52, 1.08, 10), p.metal, mantleBind, p.shiny).add(cord(ARM(-1), 1.3, 0.008, 0.02, 12), p.metal2, 'upperArmR', p.shiny);
    k.add(strap(BODY, 1.05, 0.03, 0.021 + (l.body ? 0.012 : 0)), dark(p.leather, 0.25), TORSO);
    if (l.head) return;
    const v = CROWN(0, 1.788, 0.01);
    headband(k, p.scarf, 0.02).add(facet(new THREE.CylinderGeometry(0.03, 0.03, 0.012, 6).rotateX(Math.PI / 2).translate(v.x, v.y, v.z)), p.metal, 'head', p.shiny);
  },
};

/** 머리 장비: 엮은 모자, 청동 투구, 강철 투구 */
const hat: Part = (k, l, p) => {
  if (l.head === 1) {
    const g = new THREE.LatheGeometry([[0.258, 1.79], [0.2, 1.828], [0.13, 1.874], [0.06, 1.914], [0.002, 1.93]].map(([r, y]) => new THREE.Vector2(r, y)), 20).translate(0, 0, -0.0145);
    k.add(g, shaded(STRAW, v => 0.5 + 0.5 * Math.sin(Math.hypot(v.x, v.z + 0.0145) * 200), REED), 'head').add(new THREE.TorusGeometry(0.135, 0.008, 4, 20).rotateX(Math.PI / 2).translate(0, 1.872, -0.0145), p.accent, 'head');
    k.add(sweep([[0.175, 1.805, 0.02], [0.152, 1.66, 0.062], [0, 1.555, 0.1], [-0.152, 1.66, 0.062], [-0.175, 1.805, 0.02]], () => 0.004, 4, 16), p.strap, 'head');
    return;
  }
  const steel = l.head === 3, metal = steel ? '#b9c3ca' : '#c98a48', deep = steel ? '#69737c' : '#8a5a2c', trim = steel ? p.gold : '#e0b06a';
  const plate = shaded(metal, v => ease(v.y, 1.87, 1.7) * 0.5, deep);
  k.add(shell(HELM, 1.725, 1.915, 22, 7), plate, 'head', METAL).add(lid(HELM, 1.915, 22, true, 0.012), metal, 'head', METAL).add(strap(HELM, 1.737, 0.02, 0.006, 22), trim, 'head', METAL);
  k.add(shell(HELM, 1.645, 1.725, 12, 2, { a0: 1.75, a1: TAU - 1.75 }), plate, 'head', METAL);
  if (steel) { // 볼 가리개와 콧대 가리개, 진영 색 술
    for (const q of [-1, 1]) k.add(shell(HELM, 1.6, 1.725, 4, 2, { a0: q > 0 ? 0.95 : TAU - 1.75, a1: q > 0 ? 1.75 : TAU - 0.95 }), plate, 'head', METAL);
    k.add(sweep([pt(HELM(0, 1.74, 0.004)), pt(HELM(0, 1.69, -0.012)), [0, 1.655, 0.168]], () => [0.012, 0.005], 4, 6, new THREE.Vector3(0, 0, 1)), trim, 'head', METAL);
    k.add(sweep([[0, 1.925, 0.02], [0, 2.02, -0.05], [0, 2.005, -0.17], [0, 1.9, -0.262]], t => [0.026 * (1 - t * 0.4), 0.05 * Math.sin(Math.min(1, t + 0.25) * Math.PI) ** 0.6 + 0.004], 8, 14, new THREE.Vector3(0, 1, -0.4)), soft(p.main, 0.45), v => { const w = ease(v.z, -0.06, -0.24) * 0.6; return [['head', 1 - w], ['tail0', w]]; });
  }
  // 진영마다 다른 투구 꼭대기
  if (l.faction === 'neoul') k.add(sweep([[0, 1.86, 0.15], [0, 1.955, 0.045], [0, 1.965, -0.07], [0, 1.885, -0.185]], t => [0.012 + 0.03 * Math.sin(t * Math.PI), 0.005], 4, 10, new THREE.Vector3(1, 0, 0)), trim, 'head', METAL);
  else if (l.faction === 'moru') k.add(facet(new THREE.BoxGeometry(0.06, 0.035, 0.22).translate(0, 1.925, -0.02)), trim, 'head', METAL).add(facet(new THREE.BoxGeometry(0.04, 0.03, 0.12).translate(0, 1.955, -0.02)), metal, 'head', METAL);
  else if (l.faction === 'irang') k.add(facet(new THREE.ConeGeometry(0.03, 0.1, 6).translate(0, 1.97, -0.0145)), trim, 'head', METAL).add(ball(0.022, 0, 2.03, -0.0145, 1, 1, 1, 6), p.accent, 'head');
  else { const v = HELM(0, 1.8, 0.004); k.add(facet(new THREE.OctahedronGeometry(0.038).scale(0.9, 1.5, 0.3).translate(v.x, v.y, v.z)), trim, 'head', METAL); }
};

/** 몸 장비: 엮은 갑옷, 청동 비늘옷, 강철판옷 */
const armor: Part = (k, l, p) => {
  if (l.body === 1) { // 굵은 새끼줄을 층층이 둘러 엮었다
    for (let i = 0; i < 7; i++) k.add(cord(BODY, 1.045 + i * 0.058, 0.029, 0.012, 24), i % 2 ? STRAW : REED, TORSO);
    for (const a of [-0.5, 0.5, Math.PI - 0.5, Math.PI + 0.5]) k.add(sweep(Array.from({ length: 6 }, (_, i) => pt(BODY(a, 1.03 + i * 0.086, 0.044))), () => 0.008, 4, 10), p.strap, TORSO);
    return;
  }
  if (l.body === 2) { // 가죽 바탕에 청동 비늘을 엇갈려 달았다
    k.add(shell(BODY, 1, 1.445, 24, 8, { lift: 0.017 }), soft(dark(p.leather, 0.2), 0.4), TORSO);
    for (let i = 0; i < 6; i++) { const y = 1.02 + i * 0.068, a = (i % 2) * (TAU / 32); k.add(band(BODY, y, y + 0.088, 16, SCALE, ['#000000', i % 2 ? '#c98a48' : '#d9a05a'], 0.024 - i * 0.0008, a, a + TAU), null, TORSO, METAL); }
    for (let i = 0; i < 2; i++) { const y = 0.84 + i * 0.07, a = (i % 2) * (TAU / 36); k.add(band(SKIRT, y, y + 0.09, 18, SCALE, ['#000000', '#c98a48'], 0.012, a, a + TAU), null, SB, METAL); }
    return;
  }
  // 강철: 가슴판과 허리 아래로 겹친 판, 어깨판. 가슴에는 진영 문양을 금으로 새겼다.
  const plate = shaded('#c3ccd3', (v, n) => ease(v.y, 1.3, 1.02) * 0.35 + ease(n.y, 0.1, -0.8) * 0.4, '#66707a');
  k.add(shell(BODY, 1.03, 1.447, 26, 10, { lift: 0.023 }), plate, TORSO, METAL).add(cord(BODY, 1.03, 0.012, 0.026), '#8d979e', TORSO, METAL);
  for (let i = 0; i < 3; i++) { const y = 0.8 + i * 0.066; k.add(band(SKIRT, y, y + 0.08, 12, PLATE, ['#000000', i % 2 ? '#aeb8bf' : '#c3ccd3'], 0.02 - i * 0.004), null, SB, METAL); }
  for (const q of [-1, 1]) k.add(ball(0.105, q * 0.278, 1.4, 0, 1, 0.58, 1.1, 12), plate, mantleBind, METAL).add(cord(ARM(q), 1.29, 0.009, 0.022, 12), p.gold, `upperArm${sideOf(q)}`, METAL);
  k.add(emblem(l.faction, (x, y) => BODY(x * 0.3, 1.285 + y * 0.07, 0.026)), p.gold, TORSO, METAL);
};

/** 겉옷: 털가죽 덧옷, 누빈 겉옷, 긴 털망토. 바구니를 진 채집가는 어깨 부분만 걸친다. */
const cloak: Part = (k, l, p) => {
  if (l.cloak === 1) {
    k.add(shell(MANTLE, 1.2, 1.49, 24, 5, { lift: 0.04 }), fur(p.fur), mantleBind).add(band(MANTLE, 1.125, 1.2, 14, CELLS.teeth, [dark(p.fur, 0.2)], 0.04), null, mantleBind);
    return;
  }
  const long = l.cloak === 3, low = long ? 0.44 : 0.8, a0 = Math.PI / 2 + 0.3, a1 = Math.PI * 1.5 - 0.3, outer = long ? p.deep : dark(p.main, 0.3), trim = l.era === 2 ? p.gold : p.accent;
  if (l.job !== 'gatherer') {
    const folds = shaded(outer, v => (0.5 - 0.5 * Math.sin(Math.atan2(v.x, v.z) * 11)) * ease(v.y, 1.36, 0.9) * 0.5, dark(outer, 0.5));
    k.add(shell(CLOAK, low, 1.46, 18, 12, { a0, a1 }), folds, CAPE).add(shell(CLOAK, low, 1.46, 18, 6, { a0, a1, lift: -0.008, flip: true }), long ? p.scarf : p.linen, CAPE);
    k.add(band(CLOAK, low, low + 0.07, 9, cellOf(l), [outer, trim], 0.004, a0, a1), null, CAPE);
    if (long) k.add(emblem(l.faction, (x, y) => CLOAK(Math.PI + x * 0.33, 1 + y * 0.135, 0.005)), trim, CAPE);
    else for (let i = 0; i < 4; i++) k.add(band(CLOAK, low + 0.09 + i * 0.13, low + 0.22 + i * 0.13, 5, CELLS.seori, [outer, blend(outer, p.linen, 0.16)], 0.003, a0, a1), null, CAPE); // 누빈 자리
  }
  if (long) k.add(sweep(loop(BODY, a => 1.435 - 0.02 * Math.cos(a), 0.052), () => [0.058, 0.048], 8, 28, radial), fur(p.fur), TORSO);
  else k.add(strap(BODY, 1.44, 0.036, 0.034), outer, TORSO);
  k.add(sweep([pt(BODY(0.95, 1.435, 0.05)), pt(BODY(0, 1.405, 0.05)), pt(BODY(-0.95, 1.435, 0.05))], () => 0.007, 5, 10), p.gold, 'chest', p.shiny);
};

/** 장신구: 송곳니 목걸이, 허리의 조개, 불씨 호리병, 머리의 별새 깃 */
const charm: Part = (k, l, p) => {
  if (l.charm === 'fang') {
    const y = (a: number) => 1.45 - 0.1 * Math.max(0, Math.cos(a)) ** 2, v = BODY(0, 1.35, 0.03 + (l.body ? 0.014 : 0));
    k.add(cord(BODY, y, 0.004, 0.021 + (l.body ? 0.014 : 0), 24), p.strap, TORSO).add(sweep([[v.x, v.y, v.z], [v.x + 0.004, v.y - 0.03, v.z + 0.004], [v.x + 0.013, v.y - 0.058, v.z]], t => 0.011 * (1 - t * 0.85), 6, 6), BONE, 'chest');
  } else if (l.charm === 'shell') {
    const v = BODY(0.55, 0.985, 0.03);
    k.add(ball(0.034, v.x, v.y, v.z, 1.1, 0.95, 0.42, 8), '#f4e6d0', 'pelvis').add(ball(0.012, v.x, v.y + 0.026, v.z, 1.4, 0.8, 0.6, 5), p.accent, 'pelvis');
  } else if (l.charm === 'ember') {
    k.add(ball(0.04, -0.2, 0.86, -0.13, 1, 1.05, 1, 8), p.leather, 'hangR').add(ball(0.025, -0.2, 0.915, -0.13, 1, 1, 1, 6), p.leather, 'hangR').add(ball(0.042, -0.2, 0.862, -0.13, 1, 0.3, 1, 8), '#ffb14a', 'hangR', GLOW);
    k.add(sweep([[-0.2, 0.935, -0.13], [-0.185, 0.985, -0.12]], () => 0.005, 4, 2), p.strap, 'hangR');
  } else if (l.charm === 'feather') {
    k.add(sweep([[0.168, 1.745, -0.03], [0.192, 1.83, -0.085], [0.2, 1.92, -0.155]], t => [0.024 * Math.sin(Math.min(1, t * 1.3 + 0.12) * Math.PI) + 0.003, 0.003], 4, 8, new THREE.Vector3(1, 0.2, 0)), shaded('#7fd3e8', v => ease(v.y, 1.85, 1.92), '#ffffff'), 'head');
  }
};

/** 그림자만 드리우는 단순한 몸. 뼈대를 같이 쓰므로 자세가 그대로 그림자에 비친다. */
function shadow(l: Look): THREE.BufferGeometry {
  const k = new SkinKit(), c = '#000000';
  k.add(ball(0.176, 0, 1.71, -0.012, 1, 1.1, 1.1, 8), c, 'head').add(shell(BODY, 0.98, 1.475, 8, 4), c, TORSO);
  const open = CIVS[l.faction].shade?.(l), late = CIVS[l.faction].lateHem?.(l);
  if (late !== undefined) k.add(shell(SKIRT, late ?? 0.9, 1, 10, late === null ? 1 : 2), c, SB); // 새 시대의 긴 겉옷이나 바지
  else if (open) { // 옆이 트인 옷: 허리를 감은 천과 늘어진 자락만 그늘을 드리운다
    k.add(shell(SKIRT, open.wrap, 1, 10, 1), c, SB);
    for (const [mid, half, low] of open.drops) k.add(shell(SKIRT, low, 1, 2, 2, { a0: mid - half, a1: mid + half }), c, SB);
  } else k.add(shell(SKIRT, hemOf(l), 1, 10, 2), c, SB);
  // 팔다리는 살보다 조금 가늘게 한다. 줄이 성겨서 오목한 곳에서는 살 밖으로 나와 제 몸에 그늘을 드리우기 때문이다.
  for (const q of [-1, 1]) { const s = sideOf(q); k.add(shell(ARM(q), 0.79, 1.44, 5, 5, { lift: -0.01 }), c, armBind(s)).add(shell(LEG(q), 0.01, 0.99, 5, 6, { lift: -0.01 }), c, legBind(s)); }
  k.add(ball(0.06, 0, 1.53, -0.24, 0.8, 1.6, 0.8, 5), c, 'tail0');
  if (l.job === 'gatherer') k.add(shell(BASKET, 0.99, 1.365, 6, 1), c, 'back');
  else if (!l.cloak && CIVS[l.faction].ruck?.(l)) k.add(shell(RUCK, 1.03, 1.36, 6, 1), c, 'back');
  if (l.job !== 'gatherer' && l.cloak > 1) { // 5등급 겉옷은 등에만 드리운 짧은 것이다
    const slung = l.cloak === 5, half = slung ? 0.95 : Math.PI / 2 - 0.3;
    k.add(shell(CLOAK, slung ? 0.9 : l.cloak === 3 || l.cloak === 4 ? 0.44 : 0.8, 1.46, 8, 5, { a0: Math.PI - half, a1: Math.PI + half }), c, CAPE);
  }
  if (l.head === 1) k.add(new THREE.CylinderGeometry(0.03, 0.258, 0.13, 8).translate(0, 1.86, -0.0145), c, 'head');
  return k.build();
}
