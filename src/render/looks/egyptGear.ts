import * as THREE from 'three';
import { emblem } from '../emblem';
import { ARM, BODY, CLOAK, dark, HELM, pt, REED, SB, sideOf, soft, STRAW } from '../heroForm';
import { armBind, blend, CAPE, METAL, shaded, TORSO, type Bind, type Paint, type SkinKit } from '../rig';
import { ball, band, ease, lerp, lid, shell, sweep, TAU } from '../sculpt';
import { BRONZE, BROW, fringe, KILT, outOf, patch, pleat, ROUND, SASH, SHAWL, STUD, tiles, type At } from './egyptKit';
import type { Part } from './types';

// 이집트 주인공이 걸치는 장비: 머리, 몸, 겉옷. 모습의 기준은 문명 설계 글 "4. 이집트"의 장비 표다.
// 왕만 쓰던 줄무늬 두건과 이마의 뱀 장식은 만들지 않는다.

/** 얼굴 쪽으로 비워 두는 각과 이마 선의 높이 */
const OPEN = 0.98, EDGE = 1.772;
/** 목 뒤로 내려온 자락은 고개를 조금 덜 따라간다. */
const napeBind: Bind = v => { const w = ease(v.y, 1.6, 1.5) * 0.6; return [['head', 1 - w], ['neck', w]]; };
/** 머리쓰개와 모자의 이마와 얼굴 옆에 두께를 만든다. */
const rim = (k: SkinKit, side: At, lift: number, paint: Paint): void => {
  for (const u of [0, 1]) k.add(patch(HELM, 1, 3, (w, v) => { const [a, y, out] = side(u, v); return [a, y, lerp(out ?? 0, -0.03, w)]; }), paint, napeBind);
  k.add(patch(HELM, 8, 1, (u, v) => [lerp(-OPEN, OPEN, u), EDGE, lerp(lift, -0.026, v)]), paint, 'head');
};

/** 머리 장비: 갈대 머리띠와 햇빛 가리개, 아마포 머리쓰개, 청동 비늘 모자 */
export const hat: Part = (k, l, p) => {
  if (l.head === 1) { // 갈대를 엮은 넓은 띠에 챙을 달았다. 머리카락은 그대로 보인다.
    const [y0, , lift] = BROW[l.era];
    const brim: At = (u, v) => { const a = lerp(-1.25, 1.25, u), out = Math.max(0, Math.cos((a / 1.25) * (Math.PI / 2))) ** 0.7; return [a, y0 + 0.008 - v * 0.022 * out, lift + 0.002 + v * 0.1 * out]; };
    k.add(tiles(HELM, 24, 2, (u, v) => [u * TAU, lerp(y0, y0 + 0.04, v), lift + 0.002], (i, j) => ((i + j) % 2 ? STRAW : REED)), null, 'head');
    k.add(pleat(patch(HELM, 12, 2, brim), 13, STRAW, REED), null, 'head');
    k.add(patch(HELM, 12, 1, (u, v) => { const [a, y, out] = brim(u, 1); return [a, y - v * 0.009, out]; }), p.accent, 'head');
    return;
  }
  if (l.head === 2) { // 두툼한 아마포로 이마를 감고 뒤에서 둥글게 묶었다. 줄무늬는 없다.
    const lin = blend(p.linen, '#cdbf9c', 0.2), deep = dark(lin, 0.3);
    const cloth = shaded(lin, (v, n) => ease(n.y, 0.3, -0.8) * 0.4 + 0.1 * (0.5 + 0.5 * Math.sin(Math.atan2(v.x, v.z + 0.0145) * 10)) * ease(v.y, 1.9, 1.72), dark(lin, 0.4));
    const bag = (a: number) => ease(Math.abs(Math.PI - a), 1.3, 0.3);
    const drape: At = (u, v) => { const a = lerp(OPEN, TAU - OPEN, u), b = bag(a); return [a, lerp(lerp(1.64, 1.5, ease(Math.abs(Math.PI - a), 1.35, 0.5)), EDGE, v), 0.003 + b * (0.03 * Math.sin(v * Math.PI) - 0.07 * (1 - v) ** 2)]; };
    k.add(shell(HELM, EDGE, 1.915, 20, 4, { lift: 0.003 }), cloth, 'head').add(lid(HELM, 1.915, 20, true, 0.01, 0.003), lin, 'head');
    k.add(patch(HELM, 14, 3, drape), cloth, napeBind);
    k.add(patch(HELM, 14, 1, (u, v) => { const [a, y, out] = drape(u, 0); return [a, y + v * 0.012 * bag(a), lerp(out ?? 0, -0.125, v)]; }), deep, napeBind); // 자락의 아래를 막는다
    rim(k, drape, 0.003, deep);
    // 이마에 두른 좁은 청동 띠와 뒤의 매듭
    k.add(patch(HELM, 20, 1, (u, v) => [u * TAU, lerp(EDGE + 0.004, EDGE + 0.024, v), 0.0065]), BRONZE, 'head', METAL);
    const knot = HELM(Math.PI, 1.535, -0.03);
    k.add(ball(0.024, knot.x, knot.y, knot.z, 1.5, 0.8, 0.8, 6), dark(lin, 0.15), napeBind);
    return;
  }
  // 청동 비늘을 이은 둥근 모자. 목 뒤까지 내려오고 꼭대기에 짧은 술 둘을 달았다.
  const deep = '#6a4526', w = (TAU - 2 * OPEN) / 12;
  const hide: At = (u, v) => { const a = lerp(OPEN, TAU - OPEN, u); return [a, lerp(lerp(1.7, 1.556, ease(Math.abs(Math.PI - a), 2.16, 1.14)), EDGE, v), 0.002]; };
  k.add(shell(HELM, EDGE, 1.9, 20, 3, { lift: 0.002 }), deep, 'head').add(lid(HELM, 1.9, 12, true, 0.012, 0.004), shaded(BRONZE, v => ease(Math.hypot(v.x, v.z + 0.0145), 0.02, 0.09) * 0.5, '#8a5a2c'), 'head', METAL);
  k.add(patch(HELM, 12, 2, hide), deep, napeBind);
  rim(k, hide, 0.002, deep);
  // 비늘: 위에서부터 [아래, 위, 개수, 시작 각, 끝 각]. 아래 석 줄은 귀 뒤로 갈수록 좁아져 목 뒤를 가린다.
  const rows: [number, number, number, number, number][] = [[1.852, 1.902, 12, 0, TAU], [1.812, 1.866, 16, TAU / 32, TAU + TAU / 32], [EDGE, 1.826, 18, 0, TAU], [1.7, 1.786, 12, OPEN, TAU - OPEN], [1.628, 1.714, 11, OPEN + w / 2, TAU - OPEN - w / 2], [1.556, 1.642, 6, OPEN + 3 * w, TAU - OPEN - 3 * w]];
  rows.forEach(([y0, y1, n, a0, a1], i) => k.add(band(HELM, y0, y1, n, ROUND, ['#000000', i % 2 ? '#d9a05a' : BRONZE], 0.012 - i * 0.001, a0, a1), null, i < 3 ? 'head' : napeBind, METAL));
  k.add(patch(HELM, 20, 1, (u, v) => [u * TAU, lerp(EDGE - 0.004, EDGE + 0.012, v), 0.014]), p.main, 'head', METAL);
  k.add(ball(0.02, 0, 1.922, -0.0145, 1, 0.75, 1, 6), p.main, 'head', METAL);
  for (const q of [-1, 1]) k.add(sweep([[0, 1.93, -0.0145], [q * 0.055, 1.925, -0.075], [q * 0.085, 1.85, -0.15]], t => [0.008 + 0.012 * t, 0.005 + 0.004 * t], 4, 5, new THREE.Vector3(0, 0.5, -1).normalize()), q > 0 ? p.accent2 : SASH, v => { const s = ease(v.y, 1.92, 1.85) * 0.5; return [['head', 1 - s], ['tail0', s]]; });
};

/** 몸 장비: 갈대 가슴 가리개, 징 박은 가죽띠 넷, 청동 비늘 웃옷 */
export const armor: Part = (k, l, p) => {
  /** 어깨를 넘어 앞뒤를 잇는 끈 */
  const straps = (paint: Paint, w: number) => { for (const q of [-1, 1]) k.add(sweep([pt(BODY(q * 0.62, 1.385, 0.02)), [q * 0.15, 1.478, -0.012], pt(BODY(Math.PI - q * 0.62, 1.385, 0.02))], () => [w, 0.004], 4, 8, outOf), paint, TORSO); };
  if (l.body === 1) { // 갈대를 세로로 엮어 가슴에 두르고 끈으로 세 군데를 묶었다
    k.add(tiles(BODY, 32, 3, (u, v) => [u * TAU, lerp(1.07, 1.395, v), 0.017], i => (i % 2 ? STRAW : REED)), null, TORSO);
    for (const y of [1.09, 1.232, 1.375]) k.add(patch(BODY, 24, 1, (u, v) => [u * TAU, y + (v - 0.5) * 0.017, 0.0215]), p.strap, TORSO);
    straps(p.strap, 0.011);
    return;
  }
  if (l.body === 2) { // 가슴을 감은 가죽띠 넷. 띠마다 청동 징을 박았고 아래로 흰 치마가 그대로 보인다
    for (let i = 0; i < 4; i++) {
      const y = 1.075 + i * 0.076, off = i % 2 ? TAU / 28 : 0;
      k.add(patch(BODY, 24, 1, (u, v) => [u * TAU, lerp(y, y + 0.07, v), 0.019 - 0.006 * v]), soft(i % 2 ? p.leather : dark(p.leather, 0.18), 0.35), TORSO);
      k.add(band(BODY, y + 0.019, y + 0.051, 14, STUD, ['#000000', BRONZE], 0.022, off, off + TAU), null, TORSO, METAL);
    }
    straps(soft(p.leather, 0.35), 0.017);
    return;
  }
  // 아마포 바탕에 청동 비늘을 여덟 줄 달았다. 비늘은 아래가 둥글고 넷째 줄마다 푸른 비늘이다. 자락은 치마 위로 0.70까지 내려온다.
  const lin = soft(blend(p.linen, '#b9a77e', 0.3), 0.35);
  k.add(shell(BODY, 0.985, 1.478, 24, 5, { lift: 0.014 }), lin, TORSO).add(shell(KILT, 0.7, 0.99, 28, 2, { lift: 0.016 }), lin, SB);
  for (let i = 0; i < 8; i++) { // 위에서부터
    const color = i % 4 === 3 ? SASH : i % 2 ? '#d9a05a' : BRONZE, n = i < 5 ? 16 : 18, off = (i % 2) * (TAU / n / 2);
    if (i < 5) { const y = 1.352 - i * 0.088; k.add(band(BODY, y, y + 0.104, n, ROUND, ['#000000', color], 0.023 - i * 0.0006, off, off + TAU), null, TORSO, METAL); }
    else { const y = 0.9 - (i - 5) * 0.1; k.add(band(KILT, y, y + 0.116, n, ROUND, ['#000000', color], 0.0215 - (i - 5) * 0.0006, off, off + TAU), null, SB, METAL); }
  }
  k.add(shell(KILT, 0.7, 0.718, 28, 1, { lift: 0.024 }), p.main, SB);
  if (!l.cloak) for (const q of [-1, 1]) { // 어깨를 덮는 짧은 비늘 소매. 겉옷을 걸치면 가려지므로 뺀다
    const arm = ARM(q), ab = armBind(sideOf(q));
    k.add(patch(arm, 8, 1, (u, v) => [u * TAU, lerp(1.3, 1.447, v), 0.03 - 0.016 * v]), lin, ab).add(band(arm, 1.3, 1.432, 6, ROUND, ['#000000', BRONZE], 0.034), null, ab, METAL);
  }
};

/** 겉옷: 염소 가죽, 술 달린 두꺼운 아마포, 긴 아마포 덧옷. 바구니를 진 채집가는 긴 덧옷의 어깨 부분만 걸친다. */
/** 어깨에 두른 천은 팔을 들면 팔 위에 얹혀 따라 올라간다. 팔을 덮은 쪽은 짧고 넓은 소매처럼 팔과 한 몸으로 움직여서, 팔을 뒤로 젖히거나 앞으로 뻗어도 팔이 천을 뚫지 않는다. */
const shawlBind: Bind = v => { const w = ease(Math.abs(v.x), 0.17, 0.26); return [['chest', 1 - w], [v.x > 0 ? 'upperArmL' : 'upperArmR', w]]; };

export const cloak: Part = (k, l, p) => {
  const out = 0.004;
  /** 어깨를 덮는 자락. 앞은 gap만큼 트이고 아래로 갈수록 더 벌어진다. 어깨 위가 평평하게 꺾이도록 줄(rows)의 높이를 어깨 끝에 맞춘다. */
  const wrap = (low: (a: number) => number, gap: number, rows = 3): At => (u, v) => {
    const g = gap * (1.9 - 0.9 * v), a = lerp(g, TAU - g, u), ys = rows === 3 ? [low(a), 1.33, 1.452, 1.487] : [low(a), 1.452, 1.487], i = Math.min(rows - 1, Math.floor(v * rows + 1e-6));
    return [a, lerp(ys[i], ys[i + 1], v * rows - i), out];
  };
  const tie = (color: string) => { const a = SHAWL(0, 1.45, out + 0.004); k.add(ball(0.02, a.x, a.y, a.z, 1.4, 0.9, 0.7, 6), color, 'chest'); };
  /** 팔을 높이 들면 어깨 위의 천이 당겨지면서 그 아래로 팔 위쪽이 비친다. 팔 위쪽에 같은 천을 한 겹 씌워서 살이 드러나지 않게 한다. */
  const caps = (color: string) => { for (const q of [-1, 1]) { const arm = ARM(q); k.add(patch(arm, 8, 2, (u, v) => [u * TAU, lerp(1.31, 1.447, v), 0.006 - 0.003 * v]), color, `upperArm${sideOf(q)}`).add(lid(arm, 1.447, 8, true, 0.012, 0.003), color, `upperArm${sideOf(q)}`); } };
  if (l.cloak === 1) { // 염소 가죽: 얼룩진 털가죽을 어깨에 두르고 앞다리 가죽을 가슴에서 묶었다
    const at = wrap(a => 1.2 + 0.03 * Math.sin(a * 3 + 0.6) - 0.05 * ease(Math.abs(Math.PI - a), 1.2, 0.2), 0.24);
    k.add(patch(SHAWL, 22, 3, at), shaded('#e6dcc6', v => ease(Math.sin(v.x * 21 + v.y * 13) * Math.sin(v.z * 17 - v.y * 23), 0.1, 0.45), '#5e4433'), shawlBind);
    k.add(fringe(SHAWL, 22, u => at(u, 0), 0.03), '#4b382c', shawlBind);
    tie('#5e4433'); caps('#e6dcc6');
    for (const q of [-1, 1]) { const a = SHAWL(q * 0.2, 1.44, out + 0.006); k.add(sweep([pt(a), [a.x + q * 0.012, a.y - 0.06, a.z + 0.012], [a.x + q * 0.02, a.y - 0.12, a.z + 0.004]], t => [0.016 - 0.008 * t, 0.004], 4, 4, new THREE.Vector3(0, 0, 1)), '#d9cdb4', 'chest'); }
    return;
  }
  if (l.cloak === 2) { // 두꺼운 아마포를 어깨에 둘렀다. 가장자리에는 색 줄을 넣고 술을 달았다
    const lin = blend(p.linen, '#cbb98f', 0.25), at = wrap(() => 1.2, 0.2);
    k.add(patch(SHAWL, 24, 3, at), shaded(lin, (v, n) => ease(n.y, 0.3, -0.8) * 0.3 + (0.5 + 0.5 * Math.sin(Math.atan2(v.x, v.z) * 12)) * ease(v.y, 1.44, 1.25) * 0.25, dark(lin, 0.4)), shawlBind);
    k.add(patch(SHAWL, 24, 1, (u, v) => [at(u, 0)[0], 1.222 + v * 0.02, out + 0.003]), p.accent, shawlBind).add(patch(SHAWL, 24, 1, (u, v) => [at(u, 0)[0], 1.254 + v * 0.008, out + 0.003]), p.main, shawlBind);
    k.add(fringe(SHAWL, 24, u => at(u, 0), 0.042), dark(lin, 0.25), shawlBind);
    tie(p.main); caps(lin);
    return;
  }
  // 긴 아마포 덧옷: 등 뒤로 종아리까지 내려온다. 푸른 줄을 두르고 등에 문양을 놓았다
  const robe = '#efe6cd', a0 = Math.PI / 2 + 0.3, a1 = Math.PI * 1.5 - 0.3, low = 0.42;
  if (l.job !== 'gatherer') {
    const folds = shaded(robe, v => (0.5 - 0.5 * Math.sin(Math.atan2(v.x, v.z) * 11)) * ease(v.y, 1.36, 0.9) * 0.42, dark(robe, 0.4));
    k.add(shell(CLOAK, low, 1.46, 18, 10, { a0, a1 }), folds, CAPE).add(shell(CLOAK, low, 1.46, 18, 5, { a0, a1, lift: -0.008, flip: true }), dark(robe, 0.35), CAPE);
    for (const [y, h] of [[low + 0.02, 0.034], [low + 0.07, 0.012]]) k.add(shell(CLOAK, y, y + h, 18, 1, { a0, a1, lift: 0.004 }), SASH, CAPE);
    for (const q of [-1, 1]) k.add(patch(CLOAK, 1, 8, (u, v) => [Math.PI + q * (Math.PI / 2 - 0.36 - u * 0.05), lerp(low + 0.02, 1.4, v), 0.004]), SASH, CAPE);
    k.add(emblem(l.faction, (x, y) => CLOAK(Math.PI + x * 0.33, 1 + y * 0.135, 0.005)), p.main, CAPE);
  }
  const at = wrap(() => 1.3, 0.3, 2);
  k.add(patch(SHAWL, 24, 2, at), soft(robe, 0.35), shawlBind).add(patch(SHAWL, 24, 1, (u, v) => [at(u, 0)[0], 1.3 + v * 0.022, out + 0.003]), SASH, shawlBind);
  tie(p.main); caps(robe);
};
