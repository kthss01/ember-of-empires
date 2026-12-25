import * as THREE from 'three';
import type { BuildingType, FactionId } from '../../sim/types';
import { Kit, type P3 } from '../kit';

// 세상에 하나뿐인 불가사의 여덟과 발사대(docs/11-eras-and-victory.md 4절과 5절).
// 문명에 따라 모습이 달라지지 않고, 깃발과 휘장의 색만 주인을 따른다. 실제 건축 하나를 그대로 본뜨지 않고 윤곽의 규칙만 빌렸다.
// 발사대 위의 우주선만은 문명마다 꼴이 다르다(docs/11 '문명마다 다른 현대').
// 모두 아래 표의 크기(m)로 그린 다음, 놓일 터에 맞춰 통째로 키우거나 줄인다. 앞은 +z, 땅은 y 0이다.

const TAU = Math.PI * 2;
const LIME = '#ddd5c2', SAND = '#c9b993', GREY = '#a7a59c', DEEP = '#857f72', MARBLE = '#efeadc', BRICK = '#a7634a', TERRA = '#b5694a', VERDI = '#6f9e8e', GILT = '#e2b44e', BRONZE = '#9a6e3a';
const STEEL = '#59606a', FERN = '#4f6b5d', MOSS = '#3c5348', GLASS = '#a8d5de', GLASS2 = '#8fc6d3', SMOKE = '#55808e', NIGHT = '#1f1a18', WHITE = '#e9ecee', COAT = '#bfc5cb';
const LEAF = '#4f8f43', LEAF2 = '#3d7a3c', TRUNK = '#7a5a3c', AQUA = '#79c2d4', LIGHT = '#ffd98a', RED = '#ff6a4a';

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const mix = (a: P3, b: P3, t: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
type Tri = [P3, P3, P3];
const quad = (a: P3, b: P3, c: P3, d: P3): Tri[] => [[a, b, c], [a, c, d]];

/** 세모들을 한 덩이로 더한다. 면은 eye가 있는 쪽을 본다(away면 그 반대쪽). 넓이가 없는 세모는 버린다. */
function skin(k: Kit, tris: Tri[], color: string, eye: P3, away = false, glow = false): void {
  const v: number[] = [];
  for (const [a, b, c] of tris) {
    const n = cross(sub(b, a), sub(c, a));
    if (dot(n, n) < 1e-10) continue;
    const mid: P3 = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], front = dot(n, sub(eye, mid)) > 0;
    v.push(...a, ...(front !== away ? b : c), ...(front !== away ? c : b));
  }
  if (v.length) k.add(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)), color, glow);
}
/** 네모난 몸의 네 면에 같은 것을 놓는다. make 안에서는 그 면의 앞이 +z이고, span은 면의 너비, half는 가운데에서 면까지의 거리다. */
function faces(k: Kit, w: number, d: number, make: (span: number, half: number, i: number) => void): void {
  for (let i = 0; i < 4; i++) k.at(0, 0, 0, (i * Math.PI) / 2, () => make(i % 2 ? d : w, (i % 2 ? w : d) / 2, i));
}
/** +z를 보는 빛나는 네모 창 */
const lit = (k: Kit, x: number, y: number, z: number, w: number, h: number, color = LIGHT): void => { k.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], color, true); };
/** 장대에 단 깃발. 천은 dir(+1 또는 -1) 쪽 x로 나간다. */
const pennant = (k: Kit, x: number, y: number, z: number, h: number, cloth: string, dir = 1, w = h * 0.36): void => { k.piece(() => { k.drum(0.07, 0.11, h, 5, DEEP, x, y, z).box(w, h * 0.28, 0.06, cloth, x + dir * (w / 2 + 0.07), y + h * 0.68, z); }); };
/** 앞 가운데에 계단을 파 넣은 단. 계단은 +z로 내려가고 터 밖으로 나가지 않는다. 윗면의 앞 끝은 z = d / 2 - run이다. */
function podium(k: Kit, w: number, d: number, h: number, sw: number, run: number, steps: number, color: string, tread: string, y = 0): void {
  const side = (w - sw) / 2;
  k.box(w, h, d - run, color, 0, y, -run / 2);
  for (const q of [-1, 1]) k.box(side, h, run, color, (q * (sw + side)) / 2, y, d / 2 - run / 2);
  k.flight(sw, h, run, steps, tread, 0, y, d / 2 - run);
}
const tree = (k: Kit, x: number, y: number, z: number, s: number, leaf = LEAF): void => { k.piece(() => { k.drum(0.1 * s, 0.15 * s, 0.95 * s, 5, TRUNK, x, y, z, false).bead(0.72 * s, leaf, x, y + 1.4 * s, z, 1.1); }); };

// ---------- 돌터 ----------

/** 등대 꼭대기 불 방의 바닥 높이 */
const FIRE_Y = 43.35;
/** 밤바다 등대: 세 층으로 가늘어지는 탑. 꼭대기의 불과 거울은 lighthouseFire가 따로 그려 돌린다. */
function lighthouse(k: Kit, cloth: string): void {
  const y0 = 2.6, a = 9.4, h1 = 22.2, in1 = 0.75, y1 = y0 + h1;
  k.stage(0);
  podium(k, 18, 18, y0, 4.6, 3.1, 8, DEEP, LIME);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.piece(() => { k.batter(1.5, 1.5, 1.5, 0.15, SAND, sx * 8, y0, sz * 8).lamp(sx * 8, y0 + 1.5, sz * 8, 3, DEEP); });
  // 첫째 층: 위로 조금 좁아지는 네모난 몸. 모서리마다 돌 띠가 선다.
  k.stage(1).batter(a + 0.8, 2.6, a + 0.8, 0.25, SAND, 0, y0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.beam([(sx * a) / 2, y0, (sz * a) / 2], [sx * (a / 2 - in1), y1, sz * (a / 2 - in1)], 0.56, SAND);
  k.stage(2).batter(a, h1, a, in1, LIME, 0, y0);
  faces(k, a, a, (_, half, i) => {
    const out = (t: number): number => half - in1 * t;
    for (const t of [0.36, 0.7]) k.box(a - in1 * 2 * t + 0.3, 0.42, 0.24, SAND, 0, y0 + h1 * t, out(t));
    for (const t of [0.2, 0.5]) k.box(0.5, 1.7, 0.12, NIGHT, i % 2 ? -1.5 : 1.5, y0 + h1 * t, out(t + 0.04) + 0.03);
    k.pane(0, y0 + h1 * 0.82, out(0.85) + 0.03, 0.9, 1.6, SAND);
    if (i === 0) k.piece(() => { k.box(3, 4.4, 0.5, SAND, 0, y0, half + 0.35).arch(0, y0, half + 0.62, 2, 3.7, NIGHT); });
  });
  // 첫째 둘레 길과 깃발
  k.stage(3).box(a - in1 * 2 + 0.7, 0.45, a - in1 * 2 + 0.7, DEEP, 0, y1 - 0.45).box(9.3, 0.5, 9.3, SAND, 0, y1);
  faces(k, 9.3, 9.3, (span, half, i) => { k.box(span - (i % 2 ? 0.36 : 0), 0.9, 0.18, LIME, 0, y1 + 0.5, half - 0.09); });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) pennant(k, sx * 4.3, y1 + 0.5, sz * 4.3, 4.6, cloth, sx);
  // 둘째 층: 여덟 모 몸. 네 면에 불 켜진 창
  const y2 = y1 + 0.5, h2 = 12.5, y3 = y2 + h2 + 0.55, h3 = FIRE_Y - 0.4 - y3;
  k.stage(2).drum(2.75, 3.15, h2, 8, LIME, 0, y2, 0, false);
  for (let i = 0; i < 4; i++) k.at(0, 0, 0, Math.PI / 8 + (i * Math.PI) / 2, () => { k.pane(0, y2 + h2 * 0.5, 2.76, 0.7, 1.6, DEEP).box(0.5, 1.3, 0.1, NIGHT, 0, y2 + h2 * 0.18, 2.86); });
  k.stage(3).drum(3.7, 3, 0.55, 8, SAND, 0, y2 + h2);
  // 셋째 층: 둥근 몸과 기둥 여섯이 받친 불 방
  k.stage(2).drum(1.65, 1.85, h3, 10, LIME, 0, y3, 0, false);
  k.stage(3).drum(2.35, 1.9, 0.4, 10, SAND, 0, FIRE_Y - 0.4);
  for (let i = 0; i < 6; i++) { const t = (i / 6) * TAU; k.drum(0.16, 0.2, 3.2, 5, SAND, Math.sin(t) * 1.75, FIRE_Y, Math.cos(t) * 1.75, false); }
  k.stage(3, 1).drum(2.5, 2.3, 0.35, 10, SAND, 0, FIRE_Y + 3.2).cone(2.45, 3.1, 10, BRONZE, 0, FIRE_Y + 3.55);
  k.stage(3, 2).drum(0.07, 0.13, 1.6, 4, GILT, 0, FIRE_Y + 6.6).bead(0.3, GILT, 0, FIRE_Y + 8.35, 0, 1);
}
/** 등대의 불과, 그 뒤에서 도는 놋쇠 거울. 거울이 등진 쪽에서는 불이 가려진다. */
function lighthouseFire(k: Kit): void {
  k.flame(0, FIRE_Y + 0.15, 0, 2.7).drum(1.25, 1.25, 0.16, 8, BRONZE, 0, FIRE_Y);
  for (const a of [-0.72, 0, 0.72]) k.at(0, 0, 0, Math.PI + a, () => { k.box(0.95, 2.6, 0.08, GILT, 0, FIRE_Y + 0.16, 1.22); });
}

/** 층층 뜰: 네모 계단 여섯 층. 층마다 나무가 서고 앞으로 물이 떨어진다 */
function garden(k: Kit, cloth: string): void {
  const th = 4.5, ws = [20.4, 17.4, 14.4, 11.4, 8.4, 5.6], count = [5, 4, 4, 3, 2, 1];
  k.stage(0).box(24, 0.4, 24, DEEP).box(7.4, 0.55, 1.6, SAND, 0, 0.4, 11.1).box(6.6, 0.1, 1, AQUA, 0, 0.9, 11.1);
  for (const q of [-1, 1]) pennant(k, q * 11.2, 0.4, 11.2, 5, cloth, -q);
  ws.forEach((w, i) => {
    const y = 0.4 + i * th, half = w / 2, top = y + th;
    k.stage(i < 2 ? 1 : 2).piece(() => { k.batter(w, th, w, 0.12, i % 2 ? SAND : LIME, 0, y).box(w - 0.1, 0.4, w - 0.1, i % 2 ? LIME : SAND, 0, top - 0.32); });
    faces(k, w, w, (_, __, f) => {
      const n = count[i], gap = (w * 0.84) / n;
      for (let j = 0; j < n; j++) { const x = (j - (n - 1) / 2) * gap; if (f || Math.abs(x) > 1.3) k.arch(x, y + 0.3, half + 0.02, Math.min(1.6, gap * 0.5), th * 0.6, NIGHT); }
      const drop = 1.2 + ((i + f) % 2) * 0.7; // 층 끝에서 늘어진 덩굴
      if (i < 5) for (const q of [-1, 1]) k.box(1.5, drop, 0.22, LEAF2, q * half * (f ? 0.5 : 0.62), top - 0.3 - drop, half - 0.02);
    });
    // 앞면 가운데로 떨어지는 물과, 아래층 바닥을 건너는 물길
    k.stage(3).piece(() => { k.box(1.9, 0.3, 0.6, SAND, 0, top - 0.1, half - 0.1).box(1.3, th, 0.12, AQUA, 0, y, half + 0.12); if (i) k.box(1.3, 0.07, 1.4, AQUA, 0, y + 0.1, half + 0.72); });
    if (i === 5) return;
    // 모서리에 큰 나무, 옆과 뒤에 떨기
    const e = half - 0.75;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) tree(k, sx * e, top, sz * e, 1.5 + ((i + (sx > 0 ? 1 : 0)) % 2) * 0.35, (i + (sz > 0 ? 1 : 0)) % 2 ? LEAF : LEAF2);
    for (const f of [1, 2, 3]) k.at(0, 0, 0, (f * Math.PI) / 2, () => { k.bead(0.62, LEAF2, (((i + f) % 3) - 1) * half * 0.45, top + 0.5, e, 0.8); });
  });
  // 꼭대기: 네 기둥 시렁과 큰 나무
  const y6 = 0.4 + 6 * th;
  k.stage(3, 1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.drum(0.2, 0.26, 4.2, 6, LIME, sx * 2.1, y6, sz * 2.1, false);
  faces(k, 4.9, 4.9, (span, half, i) => { k.box(span - (i % 2 ? 0.6 : 0), 0.35, 0.3, SAND, 0, y6 + 4.2, half - 0.35); });
  k.stage(3, 2).piece(() => {
    k.drum(0.3, 0.46, 7.2, 6, TRUNK, 0, y6, 0, false);
    k.bead(3, LEAF, 0, y6 + 8.9, 0, 0.9).bead(2.1, LEAF2, -1.5, y6 + 7.7, 0.9, 0.9).bead(2.2, LEAF2, 1.6, y6 + 8, -0.7, 0.9).bead(1.9, LEAF, 0.2, y6 + 10.9, 0.2, 0.9);
  });
}

// ---------- 큰길 ----------

/** 두루마리 큰집: 기둥 숲 위의 낮은 둥근 지붕과, 그 가운데로 솟은 높은 책 탑 */
function archive(k: Kit, cloth: string): void {
  const y0 = 2.2, cw = 20.4, cd = 16, cz = -1.4, ch = 8, yt = y0 + ch, zf = cz + 4.2;
  k.stage(0);
  podium(k, 24, 20, y0, 9, 3, 7, SAND, LIME);
  for (const q of [-1, 1]) k.brazier(q * 8.2, y0, 8.5, 1.5, DEEP);
  // 안채와 문, 앞벽의 휘장
  k.stage(2).box(15.6, ch, 10, LIME, 0, y0, cz - 0.8);
  k.piece(() => { k.box(3.4, 5.4, 0.4, SAND, 0, y0, zf).box(2.6, 4.8, 0.1, NIGHT, 0, y0, zf + 0.22); });
  for (const q of [-1, 1]) k.box(1.4, 4.4, 0.07, cloth, q * 4.4, y0 + 2.6, zf + 0.06);
  // 기둥 숲: 둘레에 한 줄, 앞에는 한 줄 더
  const col = (x: number, z: number): void => { k.stage(1).piece(() => { k.drum(0.34, 0.42, ch - 0.5, 6, MARBLE, x, y0, z, false).box(1, 0.5, 1, SAND, x, yt - 0.5, z); }); };
  for (let i = 0; i < 9; i++) { const x = -cw / 2 + 0.6 + (i * (cw - 1.2)) / 8; col(x, cz + cd / 2 - 0.6); col(x, cz - cd / 2 + 0.6); if (i > 0 && i < 8 && i !== 4) col(x, cz + cd / 2 - 2.5); }
  for (let i = 1; i < 6; i++) { const z = cz - cd / 2 + 0.6 + (i * (cd - 1.2)) / 6; col(cw / 2 - 0.6, z); col(-cw / 2 + 0.6, z); }
  // 지붕 단과 낮은 둥근 지붕
  k.stage(3).box(cw + 0.4, 1, cd + 0.4, SAND, 0, yt, cz).box(cw + 1, 0.3, cd + 1, LIME, 0, yt + 1, cz).box(16.6, 0.9, 12.8, LIME, 0, yt + 1.3, cz);
  k.stage(3, 1).drum(6.3, 6.3, 0.9, 12, SAND, 0, yt + 2.2, cz, false).dome(6.25, VERDI, 0, yt + 3.1, cz, 0.5, 12, 3);
  // 가운데 책 탑: 층마다 돌 띠를 두르고 좁은 창에 불이 켜진다
  const ty = yt + 2.2, th = 21, tw = 4.8, tin = 0.3, y5 = ty + th;
  k.at(0, 0, cz, 0, () => {
    k.stage(2).batter(tw, th, tw, tin, LIME, 0, ty);
    faces(k, tw, tw, (_, half) => {
      for (let j = 0; j < 5; j++) {
        const tb = 0.2 + j * 0.16, tc = tb + 0.08;
        k.box(tw - tin * 2 * tb + 0.3, 0.3, 0.2, SAND, 0, ty + th * tb - 0.15, half - tin * tb - 0.03);
        for (const q of [-1, 1]) lit(k, q * 0.95, ty + th * tc - 1.1, half - tin * tc + 0.04, 0.52, 2.2);
      }
    });
    // 탑 머리
    k.stage(3, 2).box(tw - tin * 2 + 0.9, 0.6, tw - tin * 2 + 0.9, SAND, 0, y5).box(3.2, 2.5, 3.2, LIME, 0, y5 + 0.6);
    faces(k, 3.2, 3.2, (_, half) => { k.arch(0, y5 + 0.8, half + 0.03, 1.1, 1.9, LIGHT, 0, true); });
    k.frustum(3.9, 3.9, 2.5, 0, 0, VERDI, 0, y5 + 3.1).drum(0.07, 0.12, 0.7, 4, GILT, 0, y5 + 5.5).bead(0.25, GILT, 0, y5 + 6.3, 0);
  });
}

/** 하늘 관문: 양쪽의 큰 망루와 그 사이의 아치. 아치 밑은 뚫려 있다 */
function greatgate(k: Kit, cloth: string): void {
  const D = 14, tw = 7.4, tx = 12 - tw / 2, bh = 26, y1 = 5.7, y2 = y1 + bh, yb = y2 + 0.7;
  // 망루 밑의 단 둘과, 그 사이로 땅과 같은 높이로 난 길
  k.stage(0).box(9.6, 0.14, D, SAND);
  for (const q of [-1, 1]) k.box(7.6, 0.5, D, DEEP, q * 8.2);
  for (const q of [-1, 1]) k.at(q * tx, 0, 0, 0, () => {
    k.stage(1).batter(tw, 5.2, D - 0.6, 0.3, DEEP, 0, 0.5);
    k.stage(2).batter(tw - 0.6, bh, D - 1.4, 0.7, LIME, 0, y1);
    faces(k, tw - 0.6, D - 1.4, (span, half, i) => {
      if (i === (q > 0 ? 3 : 1)) return; // 안쪽 면은 가운데 벽에 붙는다
      const n = span > 8 ? 3 : 2;
      for (const t of [0.22, 0.5, 0.78]) for (let j = 0; j < n; j++) k.box(0.45, 1.8, 0.12, NIGHT, (j - (n - 1) / 2) * span * 0.3, y1 + bh * t, half - 0.7 * t + 0.02);
      k.box(span - 0.7 * 2 * 0.36 + 0.3, 0.45, 0.22, SAND, 0, y1 + bh * 0.36, half - 0.7 * 0.36);
      if (!(i % 2)) k.box(1.4, 7.6, 0.07, cloth, 0, y1 + bh * 0.4, half - 0.7 * 0.5 + 0.06); // 앞뒤로 드리운 휘장
    });
    // 망대의 가슴막이와 다락
    k.stage(3).box(6.5, 0.7, 12.3, SAND, 0, y2);
    for (let j = 0; j < 6; j++) for (const s of [-1, 1]) k.box(0.5, 1.3, 1, LIME, s * 3, yb, -5.5 + j * 2.2);
    for (let j = 0; j < 3; j++) for (const s of [-1, 1]) k.box(1, 1.3, 0.5, LIME, -2 + j * 2, yb, s * 5.9);
    k.stage(3, 1).box(3.8, 4.6, 7.4, LIME, 0, yb);
    for (const s of [-1, 1]) k.pane(s * 1.92, yb + 2, 0, 0.8, 1.4, DEEP, (s * Math.PI) / 2);
    k.frustum(4.9, 8.5, 3.7, 0, 4.3, TERRA, 0, yb + 4.6).drum(0.07, 0.12, 1.3, 4, GILT, 0, yb + 8.2);
  });
  // 가운데 벽: 아치를 뚫은 한 덩이
  const wall = new THREE.Shape();
  wall.moveTo(-5.5, 0.1); wall.lineTo(-3.2, 0.1); wall.lineTo(-3.2, 9.8); wall.absarc(0, 9.8, 3.2, Math.PI, 0, true); wall.lineTo(3.2, 0.1); wall.lineTo(5.5, 0.1); wall.lineTo(5.5, 21.5); wall.lineTo(-5.5, 21.5); wall.closePath();
  k.stage(2).add(new THREE.ExtrudeGeometry(wall, { depth: 5, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -2.5), LIME);
  k.box(11, 0.5, 5.5, SAND, 0, 15.6);
  for (const s of [-1, 1]) {
    k.box(0.9, 1.1, 0.3, SAND, 0, 12.6, s * 2.55); // 이맛돌
    for (const q of [-1, 1]) k.box(1.3, 5, 0.07, cloth, q * 4.2, 9.8, s * 2.56).lamp(q * 3.9, 5.6, s * 2.75, 3, DEEP);
  }
  // 윗길과 가슴막이, 가운데 다락
  k.stage(3).box(11, 0.6, 6, SAND, 0, 21.5);
  for (let j = 0; j < 5; j++) for (const s of [-1, 1]) k.box(1, 1.2, 0.45, LIME, -4 + j * 2, 22.1, s * 2.75);
  k.stage(3, 1).box(4.6, 3.8, 3.6, LIME, 0, 22.1);
  for (const s of [-1, 1]) for (const q of [-1, 1]) k.pane(q * 1.1, 23.5, s * 1.82, 0.6, 1.2, DEEP, s > 0 ? 0 : Math.PI);
  k.frustum(5.6, 4.6, 2.2, 2.4, 0, TERRA, 0, 25.9);
}

// ---------- 굴뚝 ----------

/** 유리 큰집: 쇠 틀에 유리를 끼운 열십자 집과 둥근 유리 지붕 셋 */
function glasshall(k: Kit, cloth: string): void {
  const y0 = 0.9, L = 20, B = 9.6, wh = 9, yv = y0 + wh;
  const halfTube = (r: number, len: number): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, len, 10, 1, true, 0, Math.PI).rotateZ(Math.PI / 2);
  k.stage(0);
  podium(k, 24, 24, y0, 7, 1.4, 4, DEEP, LIME);
  for (const q of [-1, 1]) pennant(k, q * 11.2, y0, 11.3, 5.5, cloth, -q);
  for (const turn of [0, 1]) k.at(0, 0, 0, (turn * Math.PI) / 2, () => {
    k.stage(1).box(L + 0.3, 1.2, B + 0.3, BRICK, 0, y0);
    k.stage(2).box(L, wh - 1.2, B, GLASS, 0, y0 + 1.2);
    // 쇠 기둥과 가로대, 기둥 사이 아래쪽의 불빛
    k.stage(1);
    for (let i = 0; i <= 8; i++) { const x = -L / 2 + (i * L) / 8; if (Math.abs(x) > B / 2 - 0.1) for (const s of [-1, 1]) k.box(0.24, wh - 1.2, 0.24, STEEL, x, y0 + 1.2, s * (B / 2 + 0.02)); }
    for (const s of [-1, 1]) k.box(L, 0.2, 0.2, STEEL, 0, y0 + 1.2 + (wh - 1.2) * 0.5, s * (B / 2 + 0.03)).box(L + 0.3, 0.45, 0.4, STEEL, 0, yv - 0.3, s * (B / 2 + 0.05));
    for (let i = 0; i < 8; i++) { const x = -L / 2 + ((i + 0.5) * L) / 8; if (Math.abs(x) > B / 2) for (const s of [0, 1]) k.at(0, 0, 0, s * Math.PI, () => lit(k, x, y0 + 1.5, B / 2 + 0.01, L / 8 - 0.5, 2)); }
    // 끝벽: 쇠 틀과 반달 유리
    for (const s of [-1, 1]) {
      for (const z of [-B / 2, -B / 6, B / 6, B / 2]) k.box(0.24, wh - 1.2, 0.24, STEEL, s * (L / 2 + 0.02), y0 + 1.2, z);
      k.stage(2).add(new THREE.CircleGeometry(B / 2, 8, 0, Math.PI).rotateY((s * Math.PI) / 2).translate((s * L) / 2, yv, 0), GLASS);
      k.stage(1);
      for (const a of [0.52, 1.05, 1.57, 2.09, 2.62]) k.beam([s * (L / 2 + 0.04), yv, 0], [s * (L / 2 + 0.04), yv + (Math.sin(a) * B) / 2, (Math.cos(a) * B) / 2], 0.14, STEEL);
    }
    // 유리 반원통 지붕과 쇠 갈비
    k.stage(3, 1).add(halfTube(B / 2, L).translate(0, yv, 0), GLASS2);
    k.stage(3, 0);
    for (let i = 0; i <= 8; i++) { const x = -L / 2 + (i * L) / 8; if (Math.abs(x) > B / 2) k.add(halfTube(B / 2 + 0.07, 0.26).translate(x, yv, 0), STEEL); }
    k.beam([-L / 2, yv + B / 2 + 0.05, 0], [L / 2, yv + B / 2 + 0.05, 0], 0.22, STEEL);
  });
  // 앞 들머리
  k.stage(2).piece(() => { k.box(3.8, 5.4, 0.5, STEEL, 0, y0, L / 2 + 0.05).arch(0, y0, L / 2 + 0.32, 2.8, 4.8, NIGHT); });
  for (const q of [-1, 1]) k.box(1.2, 4.2, 0.06, cloth, q * 3.2, y0 + 3.2, L / 2 + 0.16);
  // 가운데 유리 탑과 큰 둥근 지붕
  const dy = 12.6, dh = 11.4, dr = 5.6, top = dy + dh, rr = dr + 0.16;
  k.stage(2).drum(dr, dr, dh, 8, GLASS, 0, dy, 0, false);
  k.stage(1);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU, x = Math.sin(a) * (dr + 0.03), z = Math.cos(a) * (dr + 0.03); k.beam([x, dy, z], [x, top, z], 0.3, STEEL); }
  for (const t of [0, 0.5, 1]) k.drum(rr, rr, 0.36, 8, STEEL, 0, dy + dh * t - 0.18, 0, false);
  k.stage(3, 1).dome(dr + 0.1, GLASS2, 0, top, 0, 1.15, 16, 5);
  k.stage(3, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU, at = (e: number): P3 => [Math.sin(a) * rr * Math.cos(e), top + rr * 1.15 * Math.sin(e), Math.cos(a) * rr * Math.cos(e)];
    [0, 0.56, 1.08, 1.5].forEach((e, j, all) => { if (j) k.beam(at(all[j - 1]), at(e), 0.2, STEEL); });
  }
  // 꼭대기 등
  const ly = top + (dr + 0.1) * 1.15 - 0.35;
  k.stage(3, 2).drum(1.3, 1.45, 3, 8, GLASS, 0, ly, 0, false).drum(1.5, 1.5, 0.3, 8, STEEL, 0, ly + 3, 0).dome(1.45, GLASS2, 0, ly + 3.3, 0, 1.1, 8, 3).drum(0.06, 0.14, 4.6, 4, STEEL, 0, ly + 4.8).bead(0.26, GILT, 0, ly + 9.55, 0);
  k.add(new THREE.CylinderGeometry(1.34, 1.49, 2.2, 8, 1, true).translate(0, ly + 1.5, 0), LIGHT, true);
  // 양쪽의 작은 둥근 지붕
  for (const q of [-1, 1]) k.at(q * 7.4, 0, 0, 0, () => {
    k.stage(2).drum(3.5, 3.5, 4.2, 8, GLASS, 0, 13.2, 0, false).drum(3.66, 3.66, 0.34, 8, STEEL, 0, 17.2, 0, false);
    k.stage(1);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; k.beam([Math.sin(a) * 3.53, 13.2, Math.cos(a) * 3.53], [Math.sin(a) * 3.53, 17.4, Math.cos(a) * 3.53], 0.2, STEEL); }
    k.stage(3, 1).dome(3.6, GLASS2, 0, 17.4, 0, 1.05, 12, 4).drum(0.05, 0.12, 2.2, 4, STEEL, 0, 21.1).bead(0.2, GILT, 0, 23.4, 0);
  });
}

/** 쇠그물탑: 네 다리가 하나로 모여 기둥이 되고, 꼭대기에 유리 불 방을 인 철골. 다리 사이는 뚫려 있다 */
function irontower(k: Kit, cloth: string): void {
  const y0 = 1.3, ym = 34, yc = 46, r0 = 9.3, rm = 2.3;
  /** 높이 y에서 가운데에서 바깥 줄기까지의 거리. 다리가 모인 뒤의 기둥은 천천히 좁아진다. */
  const out = (y: number): number => (y <= ym ? r0 - ((y - y0) / (ym - y0)) * (r0 - rm) : rm - ((y - ym) / (yc - ym)) * 0.85);
  /** 다리의 바깥 줄기와 안 줄기 사이 */
  const gap = (y: number): number => 2.1 - ((y - y0) / (ym - y0)) * 1.3;
  const P = (sx: number, sz: number, y: number, inner = 0): P3 => [sx * (out(y) - inner), y, sz * (out(y) - inner)];
  k.stage(0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.batter(3, y0, 3, 0.4, GREY, sx * r0, 0, sz * r0);
  // 다리: 바깥 줄기와 안 줄기를 지그재그로 엮는다. 모인 뒤로는 줄기 하나씩이 기둥을 이룬다.
  k.stage(1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.beam(P(sx, sz, y0), P(sx, sz, ym), 0.62, FERN).beam(P(sx, sz, y0, gap(y0)), P(sx, sz, ym, gap(ym)), 0.5, FERN).beam(P(sx, sz, ym), P(sx, sz, yc), 0.5, FERN);
    const ys = [y0, 5, 8.8, 12.5, 17.5, 22.5, 28, ym];
    for (let j = 1; j < ys.length; j++) k.beam(P(sx, sz, ys[j - 1], j % 2 ? 0 : gap(ys[j - 1])), P(sx, sz, ys[j], j % 2 ? gap(ys[j]) : 0), 0.26, MOSS);
  }
  faces(k, 1, 1, () => {
    // 다리 사이: 가로대와, 가운데로 모이는 버팀대 둘. 그 밑으로 지나다닌다.
    const yt = 9.8, yl = 4.2;
    k.beam([-out(yt), yt, out(yt)], [out(yt), yt, out(yt)], 0.42, FERN).beam([0, yt, out(yt)], [0, 12.5, out(12.5)], 0.3, MOSS);
    for (const q of [-1, 1]) k.beam([q * out(yl), yl, out(yl)], [0, yt, out(yt)], 0.36, MOSS);
    // 첫 마루에서 다리가 모이는 곳까지: 칸마다 엇건 빗대
    const ys = [12.5, 19.7, 26.9, ym];
    for (let j = 1; j < ys.length; j++) {
      const a = out(ys[j - 1]), b = out(ys[j]);
      for (const q of [-1, 1]) k.beam([-q * a, ys[j - 1], a], [q * b, ys[j], b], 0.26, MOSS);
      if (j < 3) k.beam([-b, ys[j], b], [b, ys[j], b], 0.3, FERN);
    }
    // 기둥: 칸마다 엇갈린 빗대와 가로대
    const yu = [ym + 0.6, 38.4, 42.2, yc];
    for (let j = 1; j < yu.length; j++) { const a = out(yu[j - 1]), b = out(yu[j]), q = j % 2 ? 1 : -1; k.beam([-q * a, yu[j - 1], a], [q * b, yu[j], b], 0.2, MOSS).beam([-b, yu[j], b], [b, yu[j], b], 0.22, FERN); }
  });
  // 첫 마루: 가운데가 뚫린 네모 길과 난간, 모서리 등
  k.stage(2);
  faces(k, 15.4, 15.4, (span, half, i) => { k.box(span - (i % 2 ? 4.8 : 0), 0.7, 2.4, FERN, 0, 12.5, half - 1.2).box(span - (i % 2 ? 0.3 : 0), 1, 0.14, MOSS, 0, 13.2, half - 0.07).box(span + 0.1, 0.22, 0.1, BRONZE, 0, 12.74, half + 0.03); });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.bead(0.26, LIGHT, sx * 7.4, 14.5, sz * 7.4, 1, true).bead(0.2, LIGHT, sx * 3, ym + 1.8, sz * 3, 1, true);
  // 둘째 마루: 다리가 모이는 곳
  k.box(6.6, 0.6, 6.6, FERN, 0, ym);
  faces(k, 6.6, 6.6, (span, half, i) => { k.box(span - (i % 2 ? 0.24 : 0), 0.9, 0.12, MOSS, 0, ym + 0.6, half - 0.06); });
  k.box(2.6, 5, 0.07, cloth, 0, 4.6, out(9.8) + 0.24);
  // 꼭대기: 벌어지는 받침과 둘레 길, 유리 불 방, 뾰족지붕
  k.stage(3).drum(3.2, 2.1, 0.6, 8, FERN, 0, yc).drum(3.2, 3.2, 0.25, 8, BRONZE, 0, yc + 0.6);
  k.stage(3, 1).drum(1.9, 1.9, 0.5, 8, MOSS, 0, yc + 0.85);
  k.add(new THREE.CylinderGeometry(1.6, 1.7, 2.5, 8, 1, true).translate(0, yc + 2.6, 0), LIGHT, true);
  for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; k.beam([Math.sin(a) * 1.74, yc + 1.35, Math.cos(a) * 1.74], [Math.sin(a) * 1.64, yc + 3.85, Math.cos(a) * 1.64], 0.16, MOSS); }
  k.stage(3, 2).drum(2.05, 1.75, 0.3, 8, MOSS, 0, yc + 3.85).cone(2.15, 2.6, 8, BRONZE, 0, yc + 4.15).drum(0.06, 0.14, 1.7, 4, MOSS, 0, yc + 6.7).bead(0.3, RED, 0, yc + 8.7, 0, 1, true);
}

// ---------- 번갯불 ----------

/** 하늘 귀의 접시가 도는 축 높이와 접시의 크기 */
const DISH = { R: 11.6, dip: 3.6, tilt: 0.44, hub: [0, 31, -1.2] as P3, deck: 26.4 };
/** 하늘 귀: 높은 받침탑. 그 위에서 도는 접시는 skyearDish가 따로 그린다. */
function skyear(k: Kit, cloth: string): void {
  // 둥근 바닥과 도는 길
  k.stage(0).drum(11.2, 11.6, 0.5, 16, GREY).drum(7.3, 7.5, 0.3, 16, DEEP, 0, 0.5);
  // 받침탑: 네 다리와 가운데 기둥
  k.stage(1).drum(1.3, 1.7, 24, 8, GREY, 0, 0.5, 0, false);
  const foot = (y: number): number => 6.4 - ((y - 0.5) / 23.5) * 4.6;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.beam([sx * 6.4, 0.5, sz * 6.4], [sx * 1.8, 24, sz * 1.8], 0.9, STEEL);
  faces(k, 1, 1, () => {
    const ys = [0.5, 8.5, 16.5, 24];
    for (let j = 1; j < ys.length; j++) { const a = foot(ys[j - 1]), b = foot(ys[j]), q = j % 2 ? 1 : -1; k.beam([-q * a, ys[j - 1], a], [q * b, ys[j], b], 0.34, STEEL).beam([-b, ys[j], b], [b, ys[j], b], 0.34, STEEL); }
  });
  // 기계 방과 둘레 난간
  k.stage(2).box(5.4, DISH.deck - 24, 5.4, COAT, 0, 24).box(6.4, 0.2, 6.4, STEEL, 0, 24);
  faces(k, 5.4, 5.4, (_, half) => lit(k, 0, 24.9, half + 0.02, 2.2, 0.7));
  // 곁의 살핌 집과 깃발은 마지막에 선다
  k.stage(3).piece(() => { k.box(3.6, 2.6, 3, GREY, 8, 0.5, 8).box(4, 0.25, 3.4, DEEP, 8, 3.1, 8).box(1, 1.9, 0.1, NIGHT, 7.2, 0.5, 9.52); lit(k, 8.7, 1.5, 9.52, 1.1, 0.8); });
  pennant(k, 10.2, 0.5, 9.6, 5, cloth, -1);
}
/** 하늘 귀의 도는 부분: 돌림판과 팔, 하늘을 보는 큰 접시, 받는 곳 */
function skyearDish(k: Kit): void {
  const { R, dip, tilt, hub, deck } = DISH, c = Math.cos(tilt), s = Math.sin(tilt), focus = (R * R) / (4 * dip);
  /** 접시의 자리(꼭짓점이 0, 축이 +y)를 세상 자리로 옮긴다. 축은 앞으로 기운다. */
  const T = (p: P3): P3 => [p[0] + hub[0], p[1] * c - p[2] * s + hub[1], p[1] * s + p[2] * c + hub[2]];
  const bowl = (r: number, a: number, lift = 0): P3 => T([r * Math.cos(a), dip * (r / R) ** 2 + lift, r * Math.sin(a)]);
  // 돌림판과 접시를 받치는 팔, 뒤의 평형추
  k.drum(2.6, 2.9, 1.2, 10, STEEL, 0, deck);
  k.beam([0, deck + 0.8, 0], T([0, -0.5, 0]), 2.4, STEEL);
  for (const q of [-1, 1]) k.beam([q * 2.2, deck + 0.6, 0], T([q * 6.6, dip * (6.6 / R) ** 2 - 0.6, 0]), 0.9, STEEL);
  k.box(3.2, 2.2, 2.2, DEEP, 0, deck + 1, -3.6);
  // 접시: 안쪽은 희고 바깥은 갈비를 댄 쇠다
  const rings = 4, segs = 16, inner: Tri[] = [], outer: Tri[] = [], rim: Tri[] = [];
  for (let j = 0; j < segs; j++) {
    const a0 = (j / segs) * TAU, a1 = ((j + 1) / segs) * TAU;
    for (let i = 0; i < rings; i++) {
      const r0 = (R * i) / rings, r1 = (R * (i + 1)) / rings;
      inner.push(...quad(bowl(r0, a0), bowl(r1, a0), bowl(r1, a1), bowl(r0, a1)));
      outer.push(...quad(bowl(r0, a0, -0.06), bowl(r1, a0, -0.06), bowl(r1, a1, -0.06), bowl(r0, a1, -0.06)));
    }
    rim.push(...quad(bowl(R, a0, 0.12), bowl(R, a1, 0.12), bowl(R, a1, -0.5), bowl(R, a0, -0.5)));
  }
  const eye = T([0, focus, 0]);
  skin(k, inner, WHITE, eye);
  skin(k, outer, COAT, eye, true);
  skin(k, rim, STEEL, T([0, dip, 0]), true);
  for (let j = 0; j < 8; j++) { const a = (j / 8) * TAU + 0.2; k.beam(bowl(1.6, a, -0.5), bowl(R * 0.55, a, -0.55), 0.3, STEEL).beam(bowl(R * 0.55, a, -0.55), bowl(R * 0.99, a, -0.5), 0.26, STEEL); }
  // 받는 곳: 네 가닥 받침 끝의 상자와 불빛
  for (let j = 0; j < 4; j++) { const a = (j / 4) * TAU + Math.PI / 4; k.beam(bowl(R * 0.72, a, 0.05), T([0, focus - 0.5, 0]), 0.2, STEEL); }
  k.add(new THREE.BoxGeometry(1.5, 1.7, 1.5).rotateX(tilt).translate(...T([0, focus, 0])), COAT);
  k.beam(T([0, focus + 0.8, 0]), T([0, focus + 4, 0]), 0.14, STEEL).bead(0.34, RED, ...T([0, focus + 4.3, 0]), 1, true);
}

/** 조개 노래집: 앞으로 갈수록 작아지며 겹쳐 선 흰 조개 지붕 넷. 조개마다 등에 부챗살 골이 지고, 입에는 부챗살 유리벽이 선다 */
function shellhouse(k: Kit, cloth: string): void {
  const y0 = 2.4, PEARL = '#d3cdbd', F = [0, 0.3, 0.55, 0.75, 0.9];
  k.stage(0);
  podium(k, 24, 22, y0, 11, 3.2, 8, GREY, MARBLE);
  for (const q of [-1, 1]) { pennant(k, q * 11.2, y0, 10, 5, cloth, -q); k.piece(() => { k.drum(0.1, 0.14, 1.9, 5, DEEP, q * 6.6, y0, 9.4).bead(0.34, LIGHT, q * 6.6, y0 + 2.2, 9.4, 1, true); }); }
  // 조개 넷: [입의 z, 길이, 입의 반 너비, 등마루 높이, 입이 앞으로 숙는 정도]. 뒤의 것이 가장 크다.
  const shells: [number, number, number, number, number][] = [[-1, 9.6, 10.2, 39.4, 2.2], [2, 9.4, 8.6, 29.5, 1.8], [4.7, 8.4, 6.9, 20.5, 1.4], [7.1, 7.2, 5.2, 12.5, 1]];
  shells.forEach(([zm, len, wide, tall, lean], n) => k.at(0, y0, zm - len, 0, () => {
    const steps = 6;
    /** t(0 뒤끝 ~ 1 입)에서의 단면: 한쪽 옆구리의 점들(땅에서 어깨까지)과 등마루. 위가 뾰족한 아치다. */
    const cut = (t: number): { side: [P3[], P3[]]; ridge: P3 } => {
      const q = Math.sin((t * Math.PI) / 2), hw = wide * q ** 0.6, hr = tall * q ** 0.75, z = len * t, fwd = (f: number): number => z + lean * t * t * f * f;
      const half = (d: number): P3[] => F.map((f): P3 => [d * hw * (1 - f ** 2.2) ** 0.62, hr * f, fwd(f)]);
      return { side: [half(-1), half(1)], ridge: [0, hr, fwd(1)] };
    };
    // 등: 부챗살처럼 뒤끝에서 입으로 퍼지는 골. 한 줄 걸러 빛깔을 달리한다.
    const white: Tri[] = [], pearl: Tri[] = [];
    for (let i = 0; i < steps; i++) {
      const a = cut(i / steps), b = cut((i + 1) / steps);
      for (const d of [0, 1]) F.forEach((_, j) => (j % 2 ? pearl : white).push(...quad(a.side[d][j], b.side[d][j], b.side[d][j + 1] ?? b.ridge, a.side[d][j + 1] ?? a.ridge)));
      if (i) k.stage(3, 1).beam(a.ridge, b.ridge, 0.34, LIME); // 등마루
    }
    const m = cut(1), inside: P3 = [0, tall * 0.3, len * 0.7], floor = mix(m.side[0][0], m.side[1][0], 0.5), front: P3 = [0, tall * 0.4, len + 60];
    k.stage(2);
    skin(k, white, MARBLE, inside, true);
    skin(k, pearl, PEARL, inside, true);
    // 입: 먼저 서는 흰 테(뾰족한 아치)와, 마지막에 끼우는 어두운 유리벽과 부챗살
    const edge = [...m.side[0], m.ridge, ...[...m.side[1]].reverse()];
    k.stage(1).piece(() => edge.slice(1).forEach((e, i) => k.beam(edge[i], e, 0.46, LIME)));
    k.stage(3);
    skin(k, edge.slice(1).map((e, i): Tri => [floor, edge[i], e]), SMOKE, front);
    k.piece(() => { for (const e of [edge[2], edge[4], edge[5], edge[6], edge[8]]) k.beam(floor, e, 0.18, STEEL); });
    // 불빛: 맨 앞 조개는 들머리, 나머지는 테 아래로 보이는 가운데 살의 긴 창과 꼭대기의 구슬
    const pane = (x: number, f: number): P3 => [x, tall * f, len + lean * f + 0.16];
    if (n === 3) { lit(k, 0, 0.2, len + 0.2, wide * 1.3, 2.6); k.box(2.4, 3.2, 0.2, NIGHT, 0, 0, len + 0.16); }
    else skin(k, quad(pane(-0.45, 0.8), pane(0.45, 0.8), pane(0.3, 0.955), pane(-0.3, 0.955)), LIGHT, front, false, true);
    k.bead(0.42, LIGHT, 0, tall + 0.5, len + lean, 1, true);
  }));
}

/** 발사대의 쏘는 대 윗면 높이와 우주선 몸의 반지름 */
const PAD_Y = 2.8, HULL = 2.2;
/** 발사대: 받침탑과 쏘는 대. 우주선은 아래의 SHIPS가 따로 그린다 */
function launchpad(k: Kit, cloth: string): void {
  const tz = -8.6, a = 2.4, top = 53.2, ys = [1.2, 9.9, 18.6, 27.3, 36, 44.7, top], RAIL = '#8d949c';
  k.stage(0).slab(24, 1.2, 24, 2.5, GREY).box(5.6, 0.1, 9.2, NIGHT, 0, 1.2, 7.3);
  for (const q of [-1, 1]) k.box(0.5, 0.5, 9.2, DEEP, q * 3.05, 1.2, 7.3); // 불길이 빠지는 길의 턱
  k.drum(3.9, 4.3, PAD_Y - 1.2, 8, DEEP, 0, 1.2, 0).drum(2.5, 2.5, 0.1, 8, NIGHT, 0, PAD_Y, 0);
  // 받침탑: 네 줄기와 층마다의 가로대, 면마다의 빗대
  k.stage(1);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.beam([sx * a, 1.2, tz + sz * a], [sx * a, top, tz + sz * a], 0.52, RAIL);
  k.at(0, 0, tz, 0, () => faces(k, 1, 1, () => {
    for (let j = 1; j < ys.length; j++) { const q = j % 2 ? 1 : -1; k.beam([-q * a, ys[j - 1], a], [q * a, ys[j], a], 0.24, STEEL).beam([-a, ys[j], a], [a, ys[j], a], 0.3, RAIL); }
  }));
  k.stage(2);
  for (const y of [18.6, 36, top]) k.box(a * 2 + 1.1, 0.25, a * 2 + 1.1, COAT, 0, y, tz);
  // 우주선 쪽으로 뻗은 팔 셋과 사람이 건너는 방
  for (const [y, t] of [[14, 0.8], [27, 0.7], [37, 0.6]] as const) k.piece(() => { k.beam([0, y, tz + a], [0, y, -HULL - 0.5], t, RAIL).box(1.7, 0.5, 0.5, COAT, 0, y - 0.25, -HULL - 0.5); });
  k.piece(() => { k.box(2, 2.2, 2.6, WHITE, 0, 39.6, -HULL - 1.9); lit(k, 0, 40.3, -HULL - 0.58, 0.9, 0.8); k.beam([0, 39.8, tz + a], [0, 39.8, -HULL - 3], 0.5, RAIL); });
  // 꼭대기: 기중기 팔과 번개 막이, 불빛
  k.stage(3).beam([0, top + 0.2, tz], [0, top + 1.1, -1.4], 0.5, RAIL).beam([0, top + 1, -1.6], [0, top - 2.6, -1.6], 0.1, NIGHT).drum(0.06, 0.16, 1.5, 4, STEEL, 0, top + 0.25, tz);
  k.bead(0.34, RED, 0, top + 1.8, tz, 1, true).bead(0.26, RED, 0, top + 1.4, -1.4, 1, true);
  for (const y of [18.6, 36]) for (const q of [-1, 1]) k.bead(0.24, LIGHT, q * (a + 0.45), y + 0.5, tz + a + 0.45, 1, true);
  // 곁의 연료 통 둘과 지켜보는 굴집
  k.stage(2);
  for (const z of [2.6, 7.4]) k.piece(() => { k.drum(1.1, 1.3, 1.2, 6, DEEP, -8.6, 1.2, z, false).ball(2, WHITE, -8.6, 4.1, z); });
  k.beam([-8.6, 2.4, 2.6], [-3.6, 2, 0], 0.3, STEEL).beam([-8.6, 2.4, 7.4], [-8.6, 2.4, 2.6], 0.3, STEEL);
  k.piece(() => { k.batter(5, 2.4, 4, 0.5, GREY, 8.2, 1.2, 7).box(1, 1.6, 0.1, NIGHT, 7, 1.2, 9.02); lit(k, 8.9, 2.2, 8.9, 1.6, 0.5); });
  pennant(k, 10.9, 1.2, 9.6, 5, cloth, -1);
}

// ---------- 우주선 ----------
// 부품(1~5: 몸통, 엔진, 연료통, 사람 타는 방, 길잡이 장치)이 하나 늘 때마다 한 칸씩 자란다. 다 만들면 높이 42쯤이다.
// 어느 꼴이든 칸의 높이는 같다. 받침탑의 팔과 사람이 건너는 방이 그 높이에 맞춰 있다.

/** 우주선의 높이들: 엔진 밑, 몸통 밑, 연료통 밑, 사람 타는 방 밑, 코 밑. r은 몸통의 반지름 */
const SHIP = { r: HULL, base: PAD_Y + 0.9, hull: PAD_Y + 4.4, up: PAD_Y + 23.4, cab: PAD_Y + 34.2, tip: PAD_Y + 37.4 };
/** 축 둘레의 고리. rad가 함수면 점마다 반지름을 달리한다. */
const ringOf = (n: number, y: number, rad: number | ((i: number) => number)): P3[] => Array.from({ length: n }, (_, i): P3 => { const a = (i / n) * TAU, d = typeof rad === 'number' ? rad : rad(i); return [Math.sin(a) * d, y, Math.cos(a) * d]; });
/** 모서리를 깎은 네모 고리(여덟 점). a는 반 너비, c는 깎은 길이. 홀수 번째 면이 넓은 면이다. */
const square = (y: number, a: number, c: number): P3[] => [[a - c, y, a], [a, y, a - c], [a, y, c - a], [a - c, y, -a], [c - a, y, -a], [-a, y, c - a], [-a, y, a - c], [c - a, y, a]];
/** 고리(같은 수의 점)들을 차례로 이어 옆면을 두른다. 면은 축의 바깥을 본다. tint가 색을 돌려주는 세로 줄은 그 색으로 칠한다. */
function loft(k: Kit, rings: P3[][], color: string, tint?: (i: number) => string | null): void {
  for (let j = 1; j < rings.length; j++) {
    const a = rings[j - 1], b = rings[j], n = a.length, by = new Map<string, Tri[]>();
    for (let i = 0; i < n; i++) { const c = tint?.(i) ?? color; by.set(c, [...(by.get(c) ?? []), ...quad(a[i], a[(i + 1) % n], b[(i + 1) % n], b[i])]); }
    for (const [c, tris] of by) skin(k, tris, c, [0, (a[0][1] + b[0][1]) / 2, 0], true);
  }
}
/** 고리의 윗면을 막는다. 위에 올 칸이 아직 없을 때 속이 들여다보이지 않게 한다. */
const lid = (k: Kit, ring: P3[], color: string): void => { const c: P3 = [0, ring[0][1], 0]; skin(k, ring.map((q, i): Tri => [c, q, ring[(i + 1) % ring.length]]), color, [0, c[1] + 9, 0]); };
/** 축에서 a 쪽으로 선 얇은 판(날개). 점은 [축에서의 거리, 높이] 넷이고 볼록하게 적는다. 두 면이 다 보인다. */
function vane(k: Kit, a: number, pts: [number, number][], color: string): void {
  const x = Math.sin(a), z = Math.cos(a), q = pts.map(([d, y]): P3 => [x * d, y, z * d]);
  for (const away of [false, true]) skin(k, quad(q[0], q[1], q[2], q[3]), color, [x * 3 - z * 9, pts[0][1], z * 3 + x * 9], away);
}
/** 날개와 분사구가 서는 네 방향 */
const QUARTERS = [0, 1, 2, 3].map(i => (i / 4) * TAU + 0.78);
/** 엔진이 오기 전에 몸통을 드는 받침 다리 넷 */
const cradle = (k: Kit, r: number): void => { for (const a of QUARTERS) k.beam([Math.sin(a) * 3, PAD_Y, Math.cos(a) * 3], [Math.sin(a) * (r - 0.2), SHIP.hull + 0.4, Math.cos(a) * (r - 0.2)], 0.42, STEEL); };
/** 분사구 넷. d는 축에서의 거리 */
const bells = (k: Kit, d = 1.2): void => { for (const a of QUARTERS) k.drum(0.46, 0.84, 1.3, 7, NIGHT, Math.sin(a) * d, PAD_Y - 0.1, Math.cos(a) * d, false); };
/** 사람 타는 방의 불 켜진 창 n개. d는 축에서 창까지의 거리 */
const ports = (k: Kit, y: number, d: number, n = 3): void => { for (let i = 0; i < n; i++) k.at(0, 0, 0, (i / n) * TAU, () => lit(k, 0, y, d, 0.5, 0.6, '#bfe9ff')); };
/** 코끝의 살핌 대와 더듬이 넷 */
function probe(k: Kit, y: number, h = 2.2): void {
  k.drum(0.05, 0.13, h, 4, STEEL, 0, y).bead(0.2, GILT, 0, y + h + 0.1, 0);
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; k.beam([Math.sin(a) * 1, y - 2.6, Math.cos(a) * 1], [Math.sin(a) * 1.6, y - 3.4, Math.cos(a) * 1.6], 0.08, STEEL); }
}

/** 아직 제 꼴이 없는 문명의 우주선: 흰 통에 문명 색 띠 */
function shipPlain(k: Kit, parts: number, cloth: string): void {
  const { r, base, hull, up, cab, tip } = SHIP, r2 = r * 0.84;
  k.drum(r, r, up - hull, 12, WHITE, 0, hull, 0).drum(r + 0.04, r + 0.04, 0.7, 12, STEEL, 0, hull + 0.6, 0, false).drum(r + 0.04, r + 0.04, 0.5, 12, STEEL, 0, hull + 18, 0, false).drum(r + 0.05, r + 0.05, 1.7, 12, cloth, 0, hull + 11, 0, false);
  if (parts < 2) { cradle(k, r); return; }
  // 엔진: 치마와 분사구 넷, 날개 넷
  k.drum(r, r * 1.14, hull - base, 12, COAT, 0, base, 0, false).drum(r * 1.15, r * 1.15, 0.3, 12, STEEL, 0, base, 0, false);
  bells(k);
  for (const a of QUARTERS) vane(k, a, [[r, hull + 2.6], [r, PAD_Y + 1], [r + 2.2, PAD_Y + 0.4], [r + 2.2, PAD_Y + 2]], STEEL);
  if (parts < 3) return;
  // 연료통: 위로 한 단 좁아진 윗몸
  k.drum(r2, r, 1.6, 12, STEEL, 0, up, 0, false).drum(r2, r2, 9.2, 12, WHITE, 0, up + 1.6, 0).drum(r2 + 0.04, r2 + 0.04, 0.5, 12, STEEL, 0, up + 9.9, 0, false);
  if (parts < 4) return;
  // 사람 타는 방: 창이 난 머리
  k.drum(1.05, r2, tip - cab, 12, COAT, 0, cab, 0);
  ports(k, cab + 1.2, (1.05 + r2) / 2 + 0.06);
  if (parts < 5) return;
  // 길잡이 장치: 뾰족한 코와 살핌 대
  k.cone(1.05, 2.6, 10, cloth, 0, tip);
  probe(k, tip + 2.4);
}

/** 로마: 세로 홈이 팬 돌기둥 꼴. 밑에는 주춧돌 테, 칸마다 위에는 기둥머리가 있다. */
function shipColumn(k: Kit, parts: number, cloth: string): void {
  const { r, base, hull, up, cab, tip } = SHIP, SHADE = '#c9ced4', r2 = r * 0.8;
  const flute = (rad: number) => (i: number): number => (i % 2 ? rad - 0.17 : rad), tint = (i: number): string | null => (i % 2 ? SHADE : null);
  /** 홈이 팬 기둥 한 토막: 주춧돌 테, 위로 조금 가늘어지는 몸, 벌어지는 기둥머리와 그 위의 판 */
  const shaft = (y: number, top: number, rad: number, head: string): void => {
    const rt = rad * 0.94;
    k.drum(rad + 0.12, rad + 0.3, 0.42, 12, COAT, 0, y, 0, false).drum(rad + 0.02, rad + 0.14, 0.4, 12, COAT, 0, y + 0.42, 0, false);
    loft(k, [ringOf(24, y + 0.8, flute(rad)), ringOf(24, top - 1.25, flute(rt))], WHITE, tint);
    k.drum(rt + 0.05, rt + 0.05, 0.25, 12, GILT, 0, top - 1.25, 0, false).drum(rad + 0.3, rt, 0.6, 12, WHITE, 0, top - 1, 0, false).drum(rad + 0.36, rad + 0.36, 0.4, 12, head, 0, top - 0.4, 0);
  };
  shaft(hull, up, r, cloth);
  k.drum(r + 0.05, r + 0.05, 1.3, 12, cloth, 0, hull + 10.4, 0, false).drum(r + 0.1, r + 0.1, 0.16, 12, GILT, 0, hull + 10.3, 0, false).drum(r + 0.1, r + 0.1, 0.16, 12, GILT, 0, hull + 11.64, 0, false);
  if (parts < 2) { cradle(k, r); return; }
  // 엔진: 기둥을 받친 넓은 대와 분사구, 버팀벽 같은 날개
  k.drum(r + 0.3, r * 1.24, hull - base, 12, COAT, 0, base, 0, false).drum(r * 1.26, r * 1.26, 0.3, 12, STEEL, 0, base, 0, false);
  bells(k);
  for (const a of QUARTERS) vane(k, a, [[r, hull + 3.2], [r + 0.4, PAD_Y + 1], [r + 2.4, PAD_Y + 0.4], [r + 2.4, PAD_Y + 1.7]], STEEL);
  if (parts < 3) return;
  shaft(up, cab, r2, GILT); // 연료통: 한 단 가는 윗기둥
  if (parts < 4) return;
  k.drum(1.05, r2 * 0.96, tip - cab, 12, COAT, 0, cab, 0);
  ports(k, cab + 1.2, (1.05 + r2 * 0.96) / 2 + 0.06);
  if (parts < 5) return;
  k.cone(1.05, 2.6, 10, cloth, 0, tip).drum(1.09, 1.09, 0.16, 10, GILT, 0, tip, 0, false);
  probe(k, tip + 2.4);
}

/** 이집트: 위로 고르게 가늘어지는 네모 바늘탑 꼴. 끝은 금빛 뿔이다. */
function shipNeedle(k: Kit, parts: number, cloth: string): void {
  const { base, hull, up, cab, tip } = SHIP, STONE = '#e9dfc4', EDGE = '#d0c3a0', LAPIS = '#2f5fa8', cut = 0.3;
  const half = (y: number): number => 2.02 - ((y - hull) / (tip - hull)) * 0.84, sq = (y: number, grow = 0): P3[] => square(y, half(y) + grow, (half(y) + grow) * cut);
  const tint = (i: number): string | null => (i % 2 ? null : EDGE), band = (y: number, h: number, color: string): void => loft(k, [sq(y, 0.05), sq(y + h, 0.05)], color);
  loft(k, [sq(hull), sq(up)], STONE, tint);
  band(hull + 0.3, 0.6, LAPIS); band(hull + 12, 0.5, LAPIS); band(hull + 12.5, 0.9, cloth); band(hull + 13.4, 0.5, LAPIS); // 구슬 깃 같은 세 겹 띠
  if (parts < 3) lid(k, sq(up), EDGE);
  if (parts < 2) { cradle(k, 2.3); return; }
  // 엔진: 아래로 벌어지는 받침과 분사구, 가늘고 긴 날개
  loft(k, [square(base, 2.46, 2.46 * cut), sq(hull)], COAT, tint);
  loft(k, [square(base, 2.52, 2.52 * cut), square(base + 0.3, 2.52, 2.52 * cut)], STEEL);
  bells(k, 1.3);
  for (const a of QUARTERS) vane(k, a, [[2.25, hull + 5.2], [2.8, base + 0.3], [4.7, PAD_Y + 0.3], [4.2, PAD_Y + 1.8]], LAPIS);
  if (parts < 3) return;
  loft(k, [sq(up), sq(cab)], STONE, tint);
  band(up, 0.35, cloth); band(cab - 1, 0.45, LAPIS);
  if (parts < 4) { lid(k, sq(cab), EDGE); return; }
  loft(k, [sq(cab), sq(tip)], '#f1e9d2', tint);
  band(cab, 0.3, cloth);
  ports(k, cab + 1.3, half(cab + 1.6) + 0.05, 4);
  if (parts < 5) { lid(k, sq(tip), EDGE); return; }
  // 길잡이 장치: 금빛 뿔과 그 끝의 불빛
  const a = half(tip) + 0.07;
  loft(k, [square(tip, a, a * cut), square(tip + 3.5, 0.03, 0.009)], GILT);
  k.bead(0.17, LIGHT, 0, tip + 3.6, 0, 1, true);
}

/** 중국: 마디마다 테가 도는 대나무 꼴. 날개는 댓잎, 코는 죽순이다. */
function shipBamboo(k: Kit, parts: number, cloth: string): void {
  const { r, base, hull, up, cab, tip } = SHIP, CANE = '#e2e8de', NODE = '#5d8470', r2 = r * 0.82;
  /** 마디 사이 한 칸과 그 위의 마디 테. 칸은 위로 조금 가늘어져 마디에서 다시 굵어진다. */
  const cane = (y: number, h: number, rad: number, top = false): void => { k.drum(rad * 0.955, rad, h - 0.3, 12, CANE, 0, y, 0, false).drum(rad * 0.955 + 0.06, rad + 0.17, 0.3, 12, NODE, 0, y + h - 0.3, 0, top); };
  for (let i = 0; i < 5; i++) cane(hull + i * 3.8, 3.8, r, i === 4 && parts < 3);
  k.drum(r + 0.04, r + 0.04, 1.5, 12, cloth, 0, hull + 8.6, 0, false);
  if (parts < 2) { cradle(k, r); return; }
  // 엔진: 굵은 밑동과 분사구, 댓잎 날개
  k.drum(r, r * 1.16, hull - base, 12, COAT, 0, base, 0, false).drum(r * 1.17, r * 1.17, 0.3, 12, NODE, 0, base, 0, false).drum(r + 0.17, r + 0.17, 0.3, 12, NODE, 0, hull - 0.3, 0, false);
  bells(k);
  for (const a of QUARTERS) vane(k, a, [[r, hull + 3.4], [r * 1.1, PAD_Y + 1.4], [r + 2.7, PAD_Y + 0.2], [r + 1.9, PAD_Y + 3.6]], cloth);
  if (parts < 3) return;
  // 연료통: 한 단 가는 윗대 세 칸
  k.drum(r2, r * 0.955, 1.2, 12, NODE, 0, up, 0, false);
  for (let i = 0; i < 3; i++) cane(up + 1.2 + i * 3.2, 3.2, r2, i === 2 && parts < 4);
  if (parts < 4) return;
  k.drum(1.05, r2 * 0.955, tip - cab, 12, COAT, 0, cab, 0).drum(r2 * 0.955 + 0.04, r2 * 0.955 + 0.04, 0.4, 12, cloth, 0, cab + 0.1, 0, false);
  ports(k, cab + 1.3, (1.05 + r2 * 0.955) / 2 + 0.06);
  if (parts < 5) return;
  // 길잡이 장치: 껍질이 겹친 죽순 꼴 코
  k.cone(1.14, 1.9, 10, cloth, 0, tip).cone(0.8, 2.7, 10, cloth, 0, tip + 0.9);
  probe(k, tip + 3.4, 1.4);
}

/** 아즈텍: 세 단으로 넓어지는 계단 받침 위에 서고, 깃털 셋을 부채처럼 편 날개를 단다. */
function shipFeather(k: Kit, parts: number, cloth: string): void {
  const { r, base, hull, up, cab, tip } = SHIP, CLAY = '#c2553f', SUN = '#e0a93f', r2 = r * 0.84;
  k.drum(r, r, up - hull, 12, WHITE, 0, hull, 0, parts < 3).drum(r + 0.05, r + 0.05, 1.1, 12, cloth, 0, hull + 10.4, 0, false);
  // 계단 무늬: 띠 위로 높고 낮은 이가 번갈아 선다
  for (let i = 0; i < 12; i++) k.at(0, 0, 0, ((i + 0.5) / 12) * TAU, () => k.box(0.66, i % 2 ? 0.45 : 0.95, 0.14, CLAY, 0, hull + 11.5, r * 0.966));
  if (parts < 2) { cradle(k, r); return; }
  // 엔진: 세 단의 계단 받침. 단마다 윗모서리에 문명 색 테가 돈다
  const step = (hull - base) / 3;
  for (let i = 0; i < 3; i++) { const rad = r + 0.28 * (i + 1), y = hull - step * (i + 1); k.drum(rad, rad, step, 8, i % 2 ? WHITE : COAT, 0, y, 0).drum(rad + 0.03, rad + 0.03, 0.16, 8, cloth, 0, y + step - 0.16, 0, false); }
  bells(k, 1.3);
  // 깃털 날개: 긴 깃이 아래, 짧은 깃이 위. 서로 조금씩 틀어 겹친다
  for (const a of QUARTERS) {
    vane(k, a - 0.05, [[2.4, hull - 0.2], [2.9, base + 0.7], [6, PAD_Y + 0.3], [4.6, PAD_Y + 2.8]], cloth);
    vane(k, a, [[2.05, hull + 3.4], [2.05, hull + 0.7], [5.5, PAD_Y + 2.6], [4, PAD_Y + 5.4]], SUN);
    vane(k, a + 0.05, [[2.05, hull + 6.4], [2.05, hull + 4], [4.7, PAD_Y + 5.8], [3.4, PAD_Y + 8.4]], CLAY);
  }
  if (parts < 3) return;
  k.drum(r2, r, 1.6, 12, cloth, 0, up, 0, false).drum(r2, r2, 9.2, 12, WHITE, 0, up + 1.6, 0, parts < 4).drum(r2 + 0.04, r2 + 0.04, 0.5, 12, CLAY, 0, up + 9.6, 0, false).drum(r2 + 0.04, r2 + 0.04, 0.3, 12, SUN, 0, up + 9.3, 0, false);
  if (parts < 4) return;
  k.drum(1.05, r2, tip - cab, 12, COAT, 0, cab, 0);
  ports(k, cab + 1.2, (1.05 + r2) / 2 + 0.06);
  if (parts < 5) return;
  k.cone(1.05, 2.6, 10, cloth, 0, tip).drum(1.09, 1.09, 0.18, 10, SUN, 0, tip, 0, false);
  probe(k, tip + 2.4);
}

/** 문명마다의 우주선 꼴. 새 문명은 여기에 한 줄을 더한다. 없으면 흰 통으로 그린다. */
const SHIPS: Partial<Record<FactionId, (k: Kit, parts: number, cloth: string) => void>> = { moru: shipColumn, irang: shipNeedle, seori: shipBamboo, neoul: shipFeather };

interface Plan { w: number; d: number; h: number; draw: (k: Kit, cloth: string) => void; /** 다 지은 뒤 따로 도는 부분과 그 빠르기(초당 rad) */ turn?: { draw: (k: Kit) => void; spin: number } }
/** 그린 크기(밑변 w × d, 꼭대기 h). docs/11의 '크기와 자리' 표와 같다. */
const GREAT: Partial<Record<BuildingType, Plan>> = {
  lighthouse: { w: 18, d: 18, h: 52, draw: lighthouse, turn: { draw: lighthouseFire, spin: 0.8 } }, garden: { w: 24, d: 24, h: 40, draw: garden }, archive: { w: 24, d: 20, h: 40, draw: archive }, greatgate: { w: 24, d: 14, h: 42, draw: greatgate },
  glasshall: { w: 24, d: 24, h: 40, draw: glasshall }, irontower: { w: 22, d: 22, h: 55, draw: irontower }, skyear: { w: 24, d: 24, h: 44, draw: skyear, turn: { draw: skyearDish, spin: 0.12 } }, shellhouse: { w: 24, d: 22, h: 42, draw: shellhouse },
  launchpad: { w: 24, d: 24, h: 55, draw: launchpad },
};

export type GreatModel = ReturnType<Kit['build']>;
/** 세상에 하나뿐인 불가사의이거나 발사대인가. 이런 건물은 문명과 시대, 등급에 따라 모습이 달라지지 않는다. */
export const isGreat = (type: BuildingType): boolean => !!GREAT[type];
/** 몸과 따로 그리는 부분이 있는 건물: 우주선이 자라는 발사대와, 도는 부분이 있는 불가사의 */
export const hasExtra = (type: BuildingType): boolean => type === 'launchpad' || !!GREAT[type]?.turn;
/** 놓일 터의 크기 */
export interface Fit { w: number; d: number; h: number }
/** 그린 크기를 놓일 터에 맞추는 배율. 모양은 그대로 두고 통째로 키우거나 줄인다. */
const scaleOf = (p: Plan, to: Fit): number => Math.min(to.w / p.w, to.d / p.d, to.h / p.h);
const fit = (m: GreatModel, s: number): GreatModel => { m.solid.scale(s, s, s); m.glow?.scale(s, s, s); return m; };

/** 불가사의나 발사대의 모델. 그런 건물이 아니면 null이다. cloth는 주인 문명의 색이다. */
export function greatModel(type: BuildingType, cloth: string, to: Fit): GreatModel | null {
  const p = GREAT[type];
  if (!p) return null;
  const k = new Kit();
  p.draw(k, cloth);
  return fit(k.build(), scaleOf(p, to));
}
/** 다 지은 불가사의에서 따로 도는 부분(등대의 불과 거울, 하늘 귀의 접시). 터의 가운데를 지나는 세로축으로 돈다. 없으면 null이다. */
export function turningModel(type: BuildingType, to: Fit): (GreatModel & { spin: number }) | null {
  const p = GREAT[type];
  if (!p?.turn) return null;
  const k = new Kit();
  p.turn.draw(k);
  return { ...fit(k.build(), scaleOf(p, to)), spin: p.turn.spin };
}
/** 발사대 위의 우주선. f는 주인 문명, parts는 다 만든 부품의 수(1~5), to는 발사대가 놓인 터의 크기다. */
export function rocketModel(parts: number, f: FactionId, cloth: string, to: Fit): GreatModel {
  const k = new Kit();
  (SHIPS[f] ?? shipPlain)(k, Math.max(1, Math.min(5, Math.round(parts))), cloth);
  return fit(k.build(), scaleOf(GREAT.launchpad!, to));
}
