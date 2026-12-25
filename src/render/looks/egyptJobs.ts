import * as THREE from 'three';
import type { Job } from '../../sim/types';
import type { Pal } from '../heroBody';
import { ARM, BASKET, BODY, dark, HELM, pt, REED, SB, sideOf, soft, STRAW } from '../heroForm';
import { armBind, blend, shaded, SOFT, TORSO, type Paint, type SkinKit } from '../rig';
import { ball, band, ease, facet, lerp, lid, shell, sweep, TAU } from '../sculpt';
import { apron, BROW, HEMS, KILT, LAPIS, outOf, patch, pleat, STUD, tiles, TOOTH, TURQUOISE, WHITE } from './egyptKit';
import type { Part } from './types';

// 이집트 주인공의 직업 차림. 맨살과 흰 치마에 어울리게 갈대와 밧줄, 가죽으로 꾸민다.
// 머리 장비가 없을 때 두르는 머리띠도 여기서 만든다. 띠는 가발 위에 얹히도록 투구 자리(HELM)에 맞춘다.

/** 머리띠 한 줄. grow만큼 위로 넓힌다. */
/** 앞치마와 덧댐처럼 넓은 가죽의 색. 공통 가죽 색은 넓은 면에 쓰기에 어두워서 끈 색을 조금 섞는다. */
const tanOf = (p: Pal) => blend(p.leather, p.strap, 0.3);

const fillet = (k: SkinKit, era: number, paint: Paint, grow = 0, mat = SOFT): SkinKit => {
  const [y0, y1, lift] = BROW[era];
  return k.add(patch(HELM, 20, 1, (u, v) => [u * TAU, lerp(y0, y1 + grow, v), lift]), paint, 'head', mat);
};

const JOBS: Record<Job, Part> = {
  /** 채집가: 종려 잎으로 엮은 등바구니와 허리 주머니, 머리띠에 꽂은 깃 */
  gatherer(k, l, p) {
    const weave = shaded(STRAW, v => 0.5 + 0.5 * Math.sin(v.y * 150) * Math.sin(Math.atan2(v.x, v.z + 0.31) * 14), REED);
    k.add(shell(BASKET, 0.99, 1.365, 14, 5), weave, 'back').add(lid(BASKET, 0.99, 14, false, 0.012), REED, 'back').add(lid(BASKET, 1.335, 14, true, 0, -0.012), blend(REED, '#4a3b2c', 0.65), 'back');
    k.add(patch(BASKET, 14, 1, (u, v) => [u * TAU, lerp(1.345, 1.372, v), 0.007]), REED, 'back').add(band(BASKET, 1.12, 1.2, 14, TOOTH, ['#000000', p.accent], 0.004), null, 'back');
    // 어깨끈과 허리 주머니
    for (const q of [-1, 1]) k.add(sweep([[q * 0.1, 1.3, -0.2], [q * 0.15, 1.482, -0.05], pt(BODY(q * 0.8, 1.41, 0.02)), pt(BODY(q * 0.72, 1.25, 0.02)), [q * 0.2, 1.09, 0.04], [q * 0.13, 1.04, -0.17]], () => [0.013, 0.005], 4, 12, outOf), p.strap, TORSO);
    k.add(ball(0.05, 0.2, 0.925, 0.085, 0.8, 1.1, 0.75, 8), soft(p.hide, 0.4), 'pelvis').add(ball(0.02, 0.2, 0.962, 0.118, 1.6, 0.6, 0.5, 6), p.strap, 'pelvis');
    if (l.head) return;
    const [y0, , lift] = BROW[l.era], a = HELM(-1.85, y0 + 0.012, lift + 0.006);
    fillet(k, l.era, l.era ? WHITE : STRAW);
    k.add(sweep([pt(a), [a.x - 0.02, a.y + 0.085, a.z - 0.045], [a.x - 0.024, a.y + 0.165, a.z - 0.11]], t => [0.022 * Math.sin(Math.min(1, t * 1.3 + 0.12) * Math.PI) + 0.003, 0.003], 4, 8, new THREE.Vector3(-1, 0.2, 0)), shaded('#e9e4d2', v => ease(v.y, a.y + 0.1, a.y + 0.165), p.accent), 'head');
  },

  /** 건축가: 어깨에 멘 밧줄 사리와 가죽 앞치마, 허리에 꽂은 나무 자루와 끌, 뒤로 묶은 땀받이 수건 */
  builder(k, l, p) {
    const e = l.era, hem = HEMS[e], over = l.body ? 0.02 : 0, tan = tanOf(p), hide = soft(tan, 0.4), up = l.body === 3 ? 0.012 : 0;
    // 밧줄 사리: 오른쪽 어깨에서 왼쪽 허리로 걸친다. 두 가닥이 도톰하게 겹쳐서 옆에서 봐도 어깨 위로 솟는다
    const coil = patch(BODY, 28, 4, (u, v) => { const a = Math.PI / 2 + u * TAU; return [a, 1.24 - 0.2 * Math.sin(a) + (v - 0.5) * 0.06 * Math.hypot(1, 0.95 * Math.cos(a)), 0.012 + over + [0.003, 0.02, 0.011, 0.02, 0.003][Math.round(v * 4)]]; });
    k.add(pleat(coil, 29, STRAW, REED), null, TORSO);
    // 가죽 앞치마: 아래 모서리를 치고 가장자리를 밝은 가죽끈으로 감쳤다. 아래쪽에 연장 주머니를 달았다.
    if (e === 2) k.add(apron(hem, 0.14, 0.009, 0.67), p.strap, SB).add(apron(hem, 0.2, 0.012, 0.61), hide, SB); // 큰길에는 치마 앞의 세모 덮개 위쪽에 가죽을 덧대서, 아래로 금빛 테와 아마포가 보인다
    else {
      // 치마의 주름과 겹친 앞자락이 가죽을 뚫지 않게 아래로 갈수록 더 띄운다. 돌터 치마는 앞자락이 부채처럼 접혀 솟아서 더 많이 띄운다.
      const rise = e ? 0.009 : 0.003, wide = (v: number) => (0.5 - 0.17 * v) * (v ? 1 : 0.74);
      const piece = (grow: number, lift: number) => patch(KILT, 6, 4, (u, v) => [lerp(-1, 1, u) * (wide(v) + grow), lerp(hem + 0.07 - grow * 0.26, 0.99, v), lift + up + rise * (1 - 0.6 * v)]);
      k.add(piece(0.05, 0.014), p.strap, SB).add(piece(0, 0.018), hide, SB);
      k.add(patch(KILT, 3, 2, (u, v) => [lerp(-0.26, 0.26, u), hem + 0.1 + v * 0.1, 0.022 + up + rise]), soft(blend(tan, p.strap, 0.5), 0.3), SB).add(patch(KILT, 3, 1, (u, v) => [lerp(-0.285, 0.285, u), hem + 0.196 + v * 0.018, 0.0245 + up + rise]), p.strap, SB);
    }
    // 띠에 꽂은 나무 메와 구리 끌. 메는 둥근 머리가 띠 위로 올라오고, 끌은 나무 자루 아래로 납작한 날이 내려간다
    const tuck = over + (e === 1 ? 0.006 : 0), peg = BODY(-0.3, 1, 0.036 + tuck), chisel = BODY(-0.48, 1, 0.03 + tuck);
    k.add(sweep([[peg.x, 0.93, peg.z - 0.006], [peg.x - 0.002, 1.03, peg.z + 0.004], [peg.x - 0.004, 1.125, peg.z + 0.012]], t => (0.0085 + 0.014 * ease(t, 0.5, 0.66)) * (1 - 0.3 * ease(t, 0.9, 1)), 6, 8), p.wood, 'pelvis');
    k.add(sweep([[chisel.x, 1, chisel.z], [chisel.x - 0.004, 1.085, chisel.z + 0.008]], t => 0.0095 - 0.002 * t, 6, 1), p.wood, 'pelvis').add(sweep([[chisel.x + 0.002, 0.935, chisel.z - 0.006], [chisel.x, 1, chisel.z]], t => [0.0105 - 0.004 * t, 0.0035], 4, 1, new THREE.Vector3(0, 0, 1)), p.metal2, 'pelvis', p.shiny);
    if (l.head) return;
    const [y0, , lift] = BROW[e], cloth = soft(e ? WHITE : p.linen, 0.3), b = HELM(Math.PI, y0 + 0.02, lift + 0.01);
    fillet(k, e, cloth, 0.016).add(ball(0.02, b.x, b.y, b.z, 1.3, 0.9, 0.7, 6), cloth, 'head');
    for (const q of [-1, 1]) k.add(sweep([[q * 0.012, b.y, b.z], [q * 0.05, b.y - 0.03, b.z - 0.04], [q * 0.075, b.y - 0.1, b.z - 0.052]], t => [0.02 - t * 0.008, 0.004], 4, 6, new THREE.Vector3(0, 0, -1)), cloth, v => { const w = ease(v.y, b.y - 0.02, b.y - 0.1) * 0.6; return [['head', 1 - w], ['tail0', w]]; });
  },

  /** 장인: 아래팔에 감은 아마포, 허리 뒤에 묶은 연장 말이, 허리에 꽂은 자귀, 구슬 띠와 귀에 꽂은 갈대 붓 */
  crafter(k, l, p) {
    const e = l.era, over = l.body ? 0.02 : 0, deep = blend(p.linen, '#8d7a55', 0.35);
    for (const q of [-1, 1]) {
      const arm = ARM(q), ab = armBind(sideOf(q));
      k.add(tiles(arm, 8, 4, (u, v) => [u * TAU, lerp(0.9, 1.06, v), 0.008], (_i, j) => (j % 2 ? p.linen : deep)), null, ab);
      k.add(patch(arm, 8, 1, (u, v) => [u * TAU, lerp(1.048, 1.068, v), 0.012]), p.accent, ab);
    }
    // 연장 말이: 가죽에 싸서 허리 뒤에 가로로 묶었다
    const r = BODY(Math.PI, 1.005, 0.038 + over);
    k.at(r.x, r.y, r.z, () => {
      // 가운데가 조금 불룩하고 두 끝이 둥글게 눌린 가죽 말이. 끈 둘로 묶었고 한쪽 끝으로 연장 자루가 삐져나온다
      k.add(new THREE.LatheGeometry([[0, -0.108], [0.019, -0.108], [0.027, -0.094], [0.03, 0], [0.027, 0.094], [0.019, 0.108], [0, 0.108]].map(([x, y]) => new THREE.Vector2(x, y)), 8).rotateZ(Math.PI / 2), soft(tanOf(p), 0.4), 'pelvis');
      for (const x of [-0.058, 0.058]) k.add(new THREE.CylinderGeometry(0.0305, 0.0305, 0.016, 8, 1, true).rotateZ(Math.PI / 2).translate(x, 0, 0), p.accent, 'pelvis');
      k.add(sweep([[0.1, 0.006, -0.004], [0.16, 0.013, -0.008]], t => 0.0085 - 0.0015 * t, 6, 1), p.wood, 'pelvis').add(sweep([[0.1, -0.009, 0.006], [0.148, -0.013, 0.01]], () => 0.007, 6, 1), STRAW, 'pelvis');
    });
    // 자귀: 나무 자루에 구리 날을 비스듬히 묶은 연장
    const h = BODY(0.95, 1, 0.03 + over);
    k.add(sweep([[h.x, 0.93, h.z - 0.004], [h.x + 0.004, 1.1, h.z + 0.012]], t => 0.0105 - 0.002 * t, 6, 1), p.wood, 'pelvis');
    k.add(sweep([[h.x + 0.004, 1.1, h.z + 0.012], [h.x - 0.012, 1.085, h.z + 0.04], [h.x - 0.02, 1.045, h.z + 0.052]], t => [0.014, 0.004 - 0.002 * t], 4, 4, new THREE.Vector3(0, 0.6, 1).normalize()), p.metal2, 'pelvis', p.shiny);
    if (l.head) return;
    const [y0, y1, lift] = BROW[e], tones = [[STRAW, p.accent], [WHITE, TURQUOISE], [p.main, LAPIS]][e], side = e ? 0.191 : 0.179; // 붓은 머리띠 밑으로 비스듬히 꽂혀 가발에 닿는다
    k.add(tiles(HELM, 20, 1, (u, v) => [u * TAU, lerp(y0, y1, v), lift], i => tones[i % 2]), null, 'head');
    k.add(sweep([[-side, y0 - 0.045, 0.06], [-side - 0.006, y0 + 0.02, -0.07]], t => 0.0052 + 0.0012 * t, 5, 1), REED, 'head');
  },

  /** 전사: 팔 보호대와 팔찌, 징 박은 가죽 허리띠, 치마 뒤에 덧댄 가죽, 쇠를 댄 붉은 이마띠. 정강이는 맨살이다. */
  soldier(k, l, p) {
    const e = l.era, hem = HEMS[e], over = l.body ? 0.02 : 0, tan = tanOf(p), hide = soft(tan, 0.4), ring = e === 2 ? p.gold : p.metal; // 큰길에는 쇠 대신 금빛 꾸밈을 앞세운다
    for (const q of [-1, 1]) {
      const arm = ARM(q), ab = armBind(sideOf(q));
      k.add(patch(arm, 10, 2, (u, v) => [u * TAU, lerp(0.9, 1.07, v), 0.01]), hide, ab);
      for (const y of [0.912, 1.05]) k.add(patch(arm, 10, 1, (u, v) => [u * TAU, y + v * 0.02, 0.014]), ring, ab, p.shiny);
      if (e < 2) k.add(patch(arm, 10, 1, (u, v) => [u * TAU, 1.27 + v * 0.026, 0.006]), p.metal2, ab, p.shiny); // 위팔의 고리. 큰길에는 소매에 가려 뺀다
    }
    k.add(patch(BODY, 24, 1, (u, v) => [u * TAU, lerp(1.038, 1.082, v), 0.012 + over]), dark(p.leather, 0.25), TORSO).add(band(BODY, 1.046, 1.074, 12, STUD, ['#000000', ring], 0.016 + over), null, TORSO, p.shiny);
    // 치마 뒤에 덧댄 가죽: 앉거나 구를 때 치마가 해지지 않게 한다. 아래 모서리를 치고 가장자리를 밝은 가죽끈으로 감쳤으며, 가운데에 이은 줄이 있다
    const low = Math.max(hem + 0.12, 0.72), up = l.body === 3 ? 0.014 : 0, seat = (v: number) => (v ? 0.56 : 0.34);
    const piece = (grow: number, lift: number) => patch(KILT, 8, 3, (u, v) => [Math.PI + lerp(-1, 1, u) * (seat(v) + grow), lerp(low - grow * 0.26, 0.988, v), lift + up]);
    k.add(piece(0.05, 0.011), p.strap, SB).add(piece(0, 0.0145), hide, SB);
    k.add(patch(KILT, 1, 3, (u, v) => [Math.PI + lerp(-0.026, 0.026, u), lerp(low, 0.988, v), 0.0165 + up]), dark(tan, 0.3), SB);
    if (l.head) return;
    const [y0, y1, lift] = BROW[e], v = HELM(0, (y0 + y1) / 2, lift + 0.005);
    fillet(k, e, e === 1 ? WHITE : p.scarf, 0.004);
    if (e === 1) k.add(patch(HELM, 20, 1, (u, w) => [u * TAU, lerp(y1 - 0.004, y1 + 0.007, w), lift + 0.002]), p.scarf, 'head');
    k.add(facet(new THREE.CylinderGeometry(0.019, 0.027, 0.011, 6).rotateX(Math.PI / 2).translate(v.x, v.y, v.z)), ring, 'head', p.shiny); // 앞면의 모서리를 깎은 여섯 모 판
  },
};

/** 직업 차림 */
export const job: Part = (k, l, p) => JOBS[l.job](k, l, p);
