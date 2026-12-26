import * as THREE from 'three';
import { onFace, outward, type Look } from '../heroBody';
import { ARM, BODY, LEG, pt, REED, SB, sideOf, soft, STRAW, UP } from '../heroForm';
import { armBind, blend, legBind, METAL, shaded, SOFT, TORSO, type Bind, type Paint, type SkinKit } from '../rig';
import { ball, band, clamp, ease, facet, lerp, lid, shell, sweep, TAU, type P3 } from '../sculpt';
import { apron, CARNELIAN, collar, drapery, fold, folded, fringe, HEMS, KILT, LAPIS, lotus, patch, pleat, SASH, SHELL, tiles, tint, TURQUOISE, WAVE, WHITE, WIG, type At } from './egyptKit';
import { shield, tool } from './egyptArms';
import { armor, cloak, hat } from './egyptGear';
import { job } from './egyptJobs';
import { CHIMNEY, LATE_TONES, LIGHTNING, STYLE } from './egyptLate';
import { outfit } from './lateWear';
import type { CivLook, Part } from './types';

// 이집트 (안쪽 아이디 `irang`). 모습의 기준은 문명 설계 글의 "4. 이집트"이다.
// 옷과 장비는 유물 하나를 그대로 베끼지 않고, 확인한 모양의 규칙만 써서 새로 그린다.
// 첫불은 나카다 시대의 감은 천과 짧은 곱슬머리, 돌터는 중왕국의 흰 치마와 층진 가발, 큰길은 신왕국의 주름 옷과 긴 가발이다.

/** 머리카락에서 빛을 받는 가닥, 겹친 밑의 그늘, 가발 두께에 쓰는 색. 가발이 새까맣게 뭉치지 않고 결이 보이게 한다. */
const strand = (hair: string) => blend(hair, '#756a62', 0.14), shadow = (hair: string) => blend(hair, '#17110f', 0.65), under = (hair: string) => blend(hair, '#17110f', 0.4);
/** 머리카락의 색. 층마다 위쪽이 그늘져서 겹친 결이 보인다. */
const locks = (l: Look, y0: number, y1: number): Paint => shaded(strand(l.hair), v => ease(v.y, y0 + 0.012, y1) * 0.5 + 0.22 * (0.5 + 0.5 * Math.sin(Math.atan2(v.x, v.z) * 26)), shadow(l.hair));
/** 땋은 가닥의 결. 세로 줄을 번갈아 어둡게 하고, 위쪽은 윗층에 가려 그늘지게 한다. per는 가로 한 줄의 꼭짓점 수 */
function braid(g: THREE.BufferGeometry, per: number, hair: string, shade = 0.4): THREE.BufferGeometry {
  const rows = g.getAttribute('position').count / per - 1, light = new THREE.Color(strand(hair)), deep = new THREE.Color(shadow(hair));
  return tint(g, per, (i, j, out) => out.copy(light).lerp(deep, (i % 2 ? 0.5 : 0) + (j / rows) * shade));
}
/** 가발의 아래쪽은 목과 가슴을 따라가서, 고개를 돌려도 끝이 어깨에 얹혀 있다. 뒤쪽 끝은 달릴 때 조금 날린다. */
const wigBind: Bind = p => {
  const neck = ease(p.y, 1.57, 1.49), chest = ease(p.y, 1.49, 1.43), sway = ease(p.z, -0.1, -0.19) * ease(p.y, 1.62, 1.5) * 0.4;
  return [['head', (1 - neck) * (1 - sway)], ['neck', (neck - chest) * (1 - sway)], ['chest', chest * (1 - sway)], ['tail1', sway]];
};

/** 머리통을 덮는 짧은 곱슬머리. 정수리에서 이마 선까지만 만들고 끝은 살갗 쪽으로 말아 넣는다. */
function crop(r: number, line: (b: number) => number): THREE.BufferGeometry {
  const cols = 22, rows = 7, pos: number[] = [0, 1.705 + r * 1.12, -0.004], idx: number[] = [];
  for (let j = 1; j <= rows + 1; j++) for (let i = 0; i < cols; i++) {
    const az = (i / cols) * TAU, b = Math.abs(Math.atan2(Math.sin(az), Math.cos(az))), th = (Math.min(j, rows) / rows) * Math.acos(clamp(line(b) / (r * 1.12), -1, 1));
    const lump = j > rows ? 0.9 : 1 + 0.03 * Math.sin(az * 7 + th * 9) * Math.sin(th * 11 + 1), h = Math.sin(th) * r * lump, z = Math.cos(az) * h;
    pos.push(Math.sin(az) * h * 0.975, 1.705 + Math.cos(th) * r * 1.12 * (j > rows ? 1 : lump), (z > 0 ? z * 0.985 : z * 1.08) - 0.004);
  }
  for (let i = 0; i < cols; i++) {
    const n = (i + 1) % cols;
    idx.push(0, 1 + i, 1 + n);
    for (let j = 0; j < rows; j++) { const a = 1 + j * cols + i, b = 1 + j * cols + n; idx.push(a, a + cols, b, b, a + cols, b + cols); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 가발의 한 층. 위는 붙고 아래는 조금 벌어져 층층이 겹쳐 보인다. open은 얼굴 쪽으로 비워 두는 각 */
function tier(k: SkinKit, l: Look, y0: number, y1: number, open: number, seg: number, tips = 0.016): void {
  const a = (u: number) => lerp(open, TAU - open, u);
  k.add(braid(patch(WIG, seg, 1, (u, v) => [a(u), lerp(y0, y1, v), 0.007 * (1 - v)]), seg + 1, l.hair), null, wigBind);
  if (tips) k.add(fringe(WIG, seg, u => [a(u), y0, 0.007], tips), blend(strand(l.hair), shadow(l.hair), 0.35), wigBind);
  // 얼굴 옆으로 보이는 가발의 두께
  if (open) for (const edge of [open, TAU - open]) k.add(patch(WIG, 1, 1, (u, v) => [edge, lerp(y0, y1, v), lerp(0.007 * (1 - v), -0.03, u)]), under(l.hair), wigBind);
}

/** 머리 모양: 짧은 곱슬과 뼈빗, 귀를 덮는 층진 가발, 어깨에 닿는 긴 가발. 머리쓰개와 비늘 모자(2, 3등급)는 머리를 다 덮으므로 그 밑에는 만들지 않는다. */
const hair: Part = (k, l) => {
  if (l.era === 2) for (const q of [-1, 1]) k.add(sweep([onFace(q * 0.099, 1.7035, 0.0025), onFace(q * 0.116, 1.7055, 0.002), onFace(q * 0.134, 1.711, 0.0015)], t => [0.0052 * (1 - t * 0.6), 0.002], 4, 4, outward), '#241b18', 'head'); // 눈가의 검은 선
  if (l.head > 1) return;
  if (l.era === 0) {
    k.add(crop(0.188, b => (b < 1.15 ? lerp(0.1, 0.045, ease(b, 0.3, 1.1)) : lerp(0.045, -0.085, ease(b, 1.2, 1.85)))), shaded(strand(l.hair), (v, n) => 0.3 + 0.3 * Math.sin(v.x * 120 + v.y * 70) * Math.sin(v.z * 110 - v.y * 50) + ease(n.y, 0.2, -0.8) * 0.3, shadow(l.hair)), 'head');
    // 옆머리에 꽂은 뼈빗. 등은 둥글게 솟고 굵은 살이 셋이다
    const at = new THREE.Vector3(0.118, 1.865, -0.062), up = outward(at), side = new THREE.Vector3(up.z, 0, -up.x).normalize();
    k.place(new THREE.Matrix4().makeBasis(side, up, new THREE.Vector3().crossVectors(side, up)).setPosition(at), () => {
      k.add(facet(new THREE.CylinderGeometry(0.03, 0.03, 0.007, 8, 1, false, -Math.PI / 2, Math.PI).rotateX(-Math.PI / 2).scale(0.9, 0.62, 1).translate(0, 0.04, 0)), SHELL, 'head').add(facet(new THREE.BoxGeometry(0.054, 0.022, 0.007).translate(0, 0.03, 0)), SHELL, 'head');
      for (let i = 0; i < 3; i++) k.add(facet(new THREE.BoxGeometry(0.011, 0.03, 0.005).translate(-0.0215 + i * 0.0215, 0.006, 0)), i === 1 ? SHELL : blend(SHELL, '#b9a67e', 0.25), 'head');
    });
    return;
  }
  const open = 0.98, brow = 1.772;
  if (l.era === 1) { // 귀를 덮는 짧은 가발: 말린 머리 다발을 층층이 겹쳤다
    k.add(lid(WIG, 1.906, 20, true, 0.006), locks(l, 1.95, 1.99), 'head');
    tier(k, l, 1.862, 1.908, 0, 20); tier(k, l, 1.816, 1.864, 0, 20); tier(k, l, brow, 1.818, 0, 20);
    tier(k, l, 1.702, brow + 0.002, open, 14); tier(k, l, 1.632, 1.704, open - 0.05, 14);
    k.add(patch(WIG, 14, 1, (u, v) => [lerp(open - 0.05, TAU - open + 0.05, u), 1.632, lerp(0.007, -0.03, v)]), under(l.hair), wigBind);
  } else { // 어깨에 닿는 긴 가발. 땋은 가닥이 석 층으로 곧게 떨어지고 앞쪽이 더 길다. 겉옷을 걸치면 어깨 위에서 끝난다.
    const low = (a: number) => (l.cloak ? 1.5 : lerp(1.52, 1.455, ease(Math.abs(Math.PI - a), 1.45, 2.05)));
    k.add(lid(WIG, 1.906, 20, true, 0.006), locks(l, 1.95, 1.99), 'head').add(braid(patch(WIG, 20, 3, (u, v) => [u * TAU, lerp(brow, 1.908, v), 0.007 * (1 - v) ** 3]), 21, l.hair, 0), null, 'head');
    for (let j = 0; j < 3; j++) { // 아래층부터. 층마다 아래 끝이 조금 들려서 윗층 밑으로 그늘이 진다
      const at: At = (u, v) => { const a = lerp(open, TAU - open, u); return [a, lerp(low(a), brow, Math.min(1, (j + v * 1.12) / 3)), 0.001 + 0.008 * (1 - v)]; };
      k.add(braid(patch(WIG, 16, 1, at), 17, l.hair), null, wigBind).add(fringe(WIG, 16, u => at(u, 0), 0.014), blend(strand(l.hair), shadow(l.hair), 0.35), wigBind);
      for (const u of [0, 1]) k.add(patch(WIG, 1, 1, (w, v) => { const [a, y, lift] = at(u, v); return [a, y, lerp(lift ?? 0, -0.03, w)]; }), under(l.hair), wigBind);
      if (!j) k.add(patch(WIG, 16, 1, (u, v) => { const [a, y, lift] = at(u, 0); return [a, y, lerp(lift ?? 0, -0.028, v)]; }), under(l.hair), wigBind);
    }
  }
  k.add(patch(WIG, 8, 1, (u, v) => [lerp(-open, open, u), brow, lerp(0.007, -0.026, v)]), under(l.hair), 'head'); // 이마 위로 보이는 가발의 두께
};

/** 속이 비치는 얇은 아마포의 잔주름 색: 솟은 줄과 골. 골에는 살빛이 조금 비친다. */
const sheer = (lin: string, skin: string): [string, string] => [blend(lin, skin, 0.08), blend(fold(lin, 0.55), skin, 0.2)];

/** 맨팔. 큰길에는 주름 잡은 짧고 넓은 소매를 달고, 돌터부터 손목에 금빛 고리를 낀다. */
const sleeves: Part = (k, l, p) => {
  for (const q of [-1, 1]) {
    const s = sideOf(q), arm = ARM(q), ab = armBind(s);
    if (l.era === 2) {
      k.add(pleat(patch(arm, 10, 3, (u, v) => [u * TAU, lerp(1.235, 1.447, v), lerp(0.034, 0.011, v ** 0.7)]), 11, ...sheer(p.linen, l.skin)), null, ab);
      k.add(patch(arm, 10, 1, (u, v) => [u * TAU, lerp(1.245, 1.235, v), lerp(0.004, 0.034, v)]), fold(p.linen, 0.95), ab); // 소매 끝의 안쪽. 천의 두께와 그늘이 보인다
      k.add(lid(arm, 1.447, 10, true, 0.014, 0.011), p.linen, `upperArm${s}`);
    }
    if (l.era > 0 && l.job !== 'soldier' && l.job !== 'crafter') k.add(patch(arm, 10, 1, (u, v) => [u * TAU, lerp(0.898, 0.926, v), 0.006]), p.main, ab);
  }
};

/** 맨몸의 살빛. 아래를 보는 면과 가슴 아래를 조금 어둡게 하고, 등에는 등골이 얕게 진다. */
const bare = (skin: string): Paint => shaded(skin, (v, n) => ease(n.y, 0.2, -0.9) * 0.3 + (v.z > 0 ? 0.16 * Math.exp(-(((v.y - 1.255) / 0.035) ** 2)) * ease(Math.abs(v.x), 0.2, 0.08) : 0.3 * Math.exp(-((v.x / 0.03) ** 2)) * ease(v.y, 1.44, 1.32) * ease(v.y, 0.99, 1.08)), blend(skin, '#8f4a38', 0.34));

/** 윗옷과 치마, 허리띠, 목걸이 */
const clothes: Part = (k, l, p) => {
  const e = l.era, hem = HEMS[e], skin = l.skin, lin = p.linen, over = l.body ? 0.016 : 0, wear = l.body === 3 ? 0.02 : 0; // 몸 장비 위로 올릴 목걸이와 허리띠의 띄움
  // 몸통: 첫불과 돌터는 맨살, 큰길은 속이 비치는 아마포 웃옷. 비늘 웃옷(몸 3등급)을 입으면 다 가려지므로 만들지 않는다.
  if (l.body < 3) {
    const g = shell(BODY, 0.985, 1.478, 24, 9);
    if (e === 2) k.add(pleat(g, 24, ...sheer(lin, skin)), null, TORSO); else k.add(g, bare(skin), TORSO);
  }
  k.add(lid(BODY, 1.478, 20, true, 0.012), skin, TORSO);
  k.add(shell(KILT, hem, hem + 0.22, 18, 1, { flip: true, lift: -0.006 }), blend(lin, '#4a3b2c', 0.6), SB); // 치마 안쪽의 그늘
  const knot = (a: number, color: string) => { const v = BODY(a, 1.005, 0.024 + wear); k.add(ball(0.018, v.x, v.y, v.z, 1.25, 0.95, 0.75, 6), color, 'pelvis'); };
  /** 매듭에서 치마 위로 늘어진 띠 자락 */
  const tail = (a0: number, a1: number, low: number, w: number, color: Paint) => k.add(sweep([pt(BODY(a0, 0.995, 0.022 + wear)), pt(KILT(lerp(a0, a1, 0.5), lerp(0.985, low, 0.45), 0.02 + wear)), pt(KILT(a1, low, 0.014 + wear))], t => [w * (0.7 + 0.5 * t), 0.003], 4, 6, v => new THREE.Vector3(v.x, 0, v.z).normalize()), color, SB);

  if (e === 0) {
    // 무릎 위로 감은 천. 겹친 끝이 앞 왼쪽에 보이고, 단에는 물결 무늬 띠를 둘렀다.
    const wrap = folded(hem, 5, 0.6);
    k.add(shell(wrap, hem, 0.99, 28, 5), drapery(lin, hem, 5, 0.6), SB);
    k.add(patch(wrap, 1, 4, (u, v) => [0.52 + u * 0.07 - 0.14 * (1 - v), lerp(hem, 0.985, v), 0.005]), fold(lin, 0.6), SB);
    k.add(shell(wrap, hem, hem + 0.056, 28, 1, { lift: 0.004 }), drapery(p.main, hem, 5, 0.6, 0.55), SB).add(band(wrap, hem + 0.004, hem + 0.052, 14, WAVE, ['#000000', p.accent], 0.0065), null, SB);
    // 갈대 끈
    k.add(patch(BODY, 24, 1, (u, v) => [u * TAU, lerp(0.99, 1.013, v), 0.011 + wear]), shaded(REED, v => 0.5 + 0.5 * Math.sin(Math.atan2(v.x, v.z) * 40), STRAW), TORSO);
    knot(0.2, STRAW);
    tail(0.2, 0.14, 0.9, 0.007, STRAW); tail(0.2, 0.29, 0.88, 0.007, REED);
    // 한쪽 어깨에 걸친 엷은 아마포
    const drape: At = (u, v) => { const a = -Math.PI / 2 + u * TAU, s = Math.sin(a), w = 0.05 + 0.1 * ease(s, -1, -0.3) - 0.07 * ease(s, 0.3, 1); return [a, 1.235 + 0.2 * s + (v - 0.5) * w, 0.008 + 0.006 * Math.sin(v * Math.PI)]; };
    k.add(patch(BODY, 28, 2, drape), shaded(lin, (v, n) => ease(n.y, 0.2, -0.9) * 0.2 + (0.5 + 0.5 * Math.sin((v.x + v.y * 0.8) * 90)) * 0.5, fold(lin, 0.8)), TORSO);
    // 조개와 돌구슬 한 줄
    const string: At = (u, v) => { const a = Math.PI + u * TAU; return [a, 1.463 - 0.058 * Math.max(0, Math.cos(a)) ** 2 + (v - 0.5) * 0.018, 0.017 + over]; };
    k.add(tiles(BODY, 22, 1, string, i => [SHELL, p.accent, '#8d9093', SHELL, p.main][i % 5]), null, TORSO);
    const drop = BODY(0, 1.39, 0.02 + over);
    k.add(ball(0.017, drop.x, drop.y, drop.z, 1, 1.15, 0.45, 6), SHELL, 'chest');
    return;
  }
  // 넓은 구슬 목걸이. 뒤에는 무게를 잡는 추가 늘어진다.
  if (e === 1) collar(k, [TURQUOISE, WHITE], 1.42, 1.447, 0.013 + over, p.main); else collar(k, [TURQUOISE, CARNELIAN, p.main, LAPIS], 1.385, 1.432, 0.013 + over, p.main);
  if (!l.cloak && l.job !== 'gatherer') {
    const top = e === 1 ? 1.42 : 1.385, a = BODY(Math.PI, top, 0.013 + over), b = BODY(Math.PI, top - 0.1, 0.016 + over);
    k.add(sweep([pt(a), pt(b)], () => [0.008, 0.003], 4, 2, new THREE.Vector3(0, 0, -1)), p.accent, TORSO).add(ball(0.016, b.x, b.y - 0.012, b.z, 1, 1.5, 0.5, 6), p.main, TORSO);
  }
  const cloth = e === 1 ? folded(hem, 7, 0.5) : KILT, strip = shell(cloth, hem, hem + 0.062, 28, 1, { lift: 0.004 }), motif = band(cloth, hem + 0.005, hem + 0.058, 12, lotus(2), ['#000000', p.accent, p.accent2], 0.0065);
  if (e === 1) {
    // 흰 치마. 앞에서 겹치고, 겹친 끝이 조금 뾰족하게 내려온다. 단에는 연꽃과 봉오리 띠
    k.add(shell(cloth, hem, 0.99, 28, 5), drapery(lin, hem, 7, 0.5), SB).add(strip, drapery(p.main, hem, 7, 0.5, 0.55), SB).add(motif, null, SB);
    // 겹친 자락은 허리의 매듭에서 단으로 부채처럼 퍼지는 굵은 주름 셋이 진다
    const flap: At = (u, v) => [lerp(-0.16 - 0.26 * (1 - v) ** 1.5, 0.8, u), lerp(hem - 0.04 * (1 - u) ** 2, 0.985, v), 0.012 + (Math.round(u * 6) % 2 ? 0 : 0.008 * (1 - v))];
    const light = new THREE.Color(lin), deep = new THREE.Color(fold(lin, 0.85));
    k.add(tint(patch(KILT, 6, 4, flap), 7, (i, j, out) => out.copy(light).lerp(deep, (i % 2 ? 0.75 : 0.04) * (1 - j * 0.2))), null, SB);
    k.add(patch(KILT, 1, 4, (u, v) => { const [a, y, lift] = flap(0, v); return [a + u * 0.05, y, (lift ?? 0) + 0.0025]; }), p.main, SB).add(patch(KILT, 6, 1, (u, v) => { const [a, y, lift] = flap(u, 0); return [a, y + v * 0.024, (lift ?? 0) + 0.0025]; }), p.main, SB);
    // 매듭지은 흰 띠와 앞으로 늘어진 끝
    const white = blend(lin, '#bfa77a', 0.2);
    k.add(patch(BODY, 24, 1, (u, v) => [u * TAU, lerp(0.984, 1.032, v), 0.014 + wear]), soft(white, 0.3), TORSO);
    knot(0.1, white);
    tail(0.1, 0.13, 0.875, 0.02, soft(white, 0.25));
    // 가슴을 가로지르는 흰 띠 하나: 왼어깨에서 오른쪽 허리로
    k.add(patch(BODY, 28, 1, (u, v) => { const a = -Math.PI / 2 + u * TAU, s = Math.sin(a), w = 0.046 * Math.hypot(1, 0.95 * Math.cos(a)); return [a, 1.243 + 0.205 * s + (v - 0.5) * w, 0.008]; }), soft(lin, 0.25), TORSO);
    return;
  }
  // 큰길: 속치마 위에 잔주름 잡은 겉치마. 겉치마는 앞이 둥글게 트이고 그 자리에 빳빳한 세모 덮개가 선다.
  k.add(shell(KILT, hem, 0.99, 28, 4), drapery(lin, hem - 0.2, 7, 0, 0.6), SB).add(strip, p.main, SB).add(motif, null, SB);
  const wrap: At = (u, v) => { const a = -Math.PI + u * TAU; return [a, lerp(0.665 + 0.23 * ease(Math.abs(a), 0.85, 0.1), 0.99, v), 0.006 + (Math.round(u * 36) % 2) * 0.006 * (1 - v)]; };
  k.add(pleat(patch(KILT, 36, 3, wrap), 37, lin, fold(lin, 0.62)), null, SB);
  k.add(tiles(KILT, 36, 1, (u, v) => { const [a, y, lift] = wrap(u, 0); return [a, y + v * 0.02, (lift ?? 0) + 0.003]; }, i => [p.accent2, p.accent, TURQUOISE][i % 3]), null, SB);
  // 세모 덮개: 허리에서 좁고 아래로 넓어지며 앞으로 선다. 금빛 테를 둘렀다.
  k.add(apron(hem, 0, 0), p.main, SB).add(apron(hem, 0.12, 0.004), soft(lin, 0.2), SB);
  // 푸른 띠와 붉은 줄, 앞으로 늘어진 두 가닥
  k.add(patch(BODY, 24, 1, (u, v) => [u * TAU, lerp(0.984, 1.036, v), 0.014 + wear]), soft(SASH, 0.3), TORSO).add(patch(BODY, 24, 1, (u, v) => [u * TAU, lerp(1.004, 1.016, v), 0.017 + wear]), p.accent2, TORSO);
  knot(0, SASH);
  for (const q of [-1, 1]) k.add(sweep([pt(BODY(q * 0.05, 0.995, 0.026 + wear)), pt(KILT(q * 0.1, 0.87, 0.05)), pt(KILT(q * 0.13, 0.74, 0.066))], t => [0.017 + 0.006 * t, 0.003], 4, 6, new THREE.Vector3(0, 0.3, 1).normalize()), shaded(SASH, v => ease(v.y, 0.79, 0.75), p.accent2), SB);
};

/** 맨발과 샌들. 발 장비가 없으면 맨발이고, 등급이 오르면 발목 끈, 갈대 샌들, 금빛 끈을 단 가죽 샌들을 신는다. */
const shoes: Part = (k, l, p) => {
  const t = l.feet, wide = (u: number) => 0.045 + 0.014 * Math.sin(Math.min(1, u * 1.15) * Math.PI);
  for (const q of [-1, 1]) {
    const s = sideOf(q), x = q * 0.105, leg = LEG(q), lb = legBind(s);
    const fb: Bind = v => { const w = ease(v.z, 0.07, 0.125); return [[`foot${s}`, 1 - w], [`toe${s}`, w]]; };
    const ring = (y: number, h: number, color: string, mat = SOFT) => k.add(patch(leg, 8, 1, (u, v) => [u * TAU, y + v * h, 0.007]), color, lb, mat);
    k.add(sweep([0, 0.25, 0.5, 0.78, 1].map((u): P3 => [x, 0.05 - 0.02 * u, -0.064 + u * 0.235]), u => [wide(u), 0.05 - 0.02 * u], 8, 10, UP), soft(l.skin, 0.3), fb);
    if (t === 1) { ring(0.112, 0.014, STRAW); ring(0.134, 0.012, p.accent); } // 발목 끈
    if (t < 2) continue;
    const fine = t === 3, curl = fine ? 1 : 0, strap = fine ? p.gold : STRAW, mat = fine ? METAL : SOFT;
    // 바닥: 갈대를 엮거나 가죽을 겹쳤다. 가죽 샌들은 앞코가 길고 조금 들렸다.
    k.add(sweep([0, 0.3, 0.6, 0.85, 1].map((u): P3 => [x, 0.011 + curl * 0.042 * ease(u, 0.8, 1), -0.072 + u * (0.25 + curl * 0.04)]), u => [(wide(Math.min(1, u * (1 + curl * 0.16))) + 0.007) * (1 - curl * 0.7 * ease(u, 0.82, 1)), 0.011 - curl * 0.005 * ease(u, 0.8, 1)], 6, 8, UP), fine ? soft(p.leather, 0.4) : shaded(STRAW, v => 0.5 + 0.5 * Math.sin(v.z * 300), REED), fb);
    // 발등을 가로지르는 끈과 발가락 사이로 내려가는 끈
    k.add(sweep([[x - 0.057, 0.02, 0.035], [x - 0.031, 0.08, 0.046], [x, 0.092, 0.05], [x + 0.031, 0.08, 0.046], [x + 0.057, 0.02, 0.035]], () => [0.009, 0.004], 4, 8, v => new THREE.Vector3(v.x - x, v.y - 0.02, 0).normalize()), strap, fb, mat);
    k.add(sweep([[x, 0.09, 0.05], [x, 0.079, 0.11], [x, 0.056, 0.154]], () => [0.007, 0.004], 4, 3, UP), strap, fb, mat);
    if (fine) { ring(0.108, 0.014, p.gold, METAL); ring(0.134, 0.01, p.gold, METAL); }
  }
};

// 옷감과 살빛, 머리 색은 모습 기준 글의 범위에 맞춘다: 넓은 면은 밝기 0.85와 채도 0.55를 넘지 않고, 검은 가발도 밝기 0.2 위에 둔다.
export const egypt: CivLook = {
  name: '이집트',
  tones: [
    { main: '#b98f45', accent: '#9c4a2e', accent2: '#d9cba6', linen: '#d9cba6', hide: '#a98358' },
    { main: '#e2b23c', accent: '#2fa39a', accent2: '#b5432c', linen: '#d8cfb2', hide: '#9a7048' },
    { main: '#e2b23c', accent: '#27508c', accent2: '#b5432c', linen: '#d8d0b6', hide: '#7a5233' },
    ...LATE_TONES,
  ],
  skins: ['#c08660', '#a66f4d', '#8a5a3f', '#704833'],
  hairs: ['#342e2b', '#3b332e'],
  hem: HEMS,
  cell: lotus(1),
  late: STYLE,
  // 굴뚝과 번갯불(l.late)에서는 새 차림(egyptLate.ts)으로 갈아입는다. 머리카락과 옛 장비(1~3등급)는 큰길 모습 그대로 쓴다
  hair, ...outfit({ sleeves, clothes, shoes, job }, { shoes, cell: lotus(1) }, [CHIMNEY, LIGHTNING]), hat, armor, cloak, shield, tool,
};
