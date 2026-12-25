import * as THREE from 'three';
import { emblem } from '../emblem';
import { dark, REED, STRAW } from '../heroForm';
import { blend, METAL, shaded, SkinKit } from '../rig';
import { ball, ease, facet, lerp, sweep, TAU, type Cell, type P3 } from '../sculpt';
import { BOW, CORD, GRADE, Maker, plate, rod, STONE, WOOD, wrap, type ToolKind, type ToolModel } from '../toolKit';
import { COPPER, DOTS, DOWN, FRET, GLINT, MILD_JADE, nub, OBSIDIAN, plume, QUETZAL, RED, tape, TURQUOISE, YELLOW } from './aztecKit';

// 아즈텍의 방패와 무기. 손아귀가 원점이고 자루는 z+로 뻗으며 날은 y- 쪽을 본다.
// 쇠붙이를 쓰지 않는다. 날은 나무에 박은 흑요석이고, 테는 2단계가 구리, 3단계가 금빛이다.
// 날 끝의 자리와 두 손으로 쥐는 자리는 공통 무기와 같게 두어, 휘두르는 동작과 맞는 거리가 달라지지 않는다.

const GOLD = '#e6b450', HIDE = '#6f4a33', SOOT = '#2b2622', OUT = new THREE.Vector3(1, 0, 0);
/** 흑요석의 검은 몸과, 얇은 날 끝에 도는 푸른 빛 */
const DARK = new THREE.Color(OBSIDIAN), SHEEN = new THREE.Color(blend(OBSIDIAN, GLINT, 0.3));

/** 삼각형을 늘어놓은 점들로 각진 도형을 만든다. col을 주면 꼭짓점마다 색을 입힌다. */
function solid(pos: number[], col?: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** 흑요석 날 조각들을 모으는 그릇 */
interface Chips { pos: number[]; col: number[] }
/**
 * 흑요석 날 한 조각. 나무에 박힌 밑변(p0에서 p1, 점은 [z, y])은 두껍고, 바깥으로 out만큼 나온 날 끝은 얇다.
 * side는 날이 나오는 쪽으로, 밑변을 따라갈 때 y+ 쪽이면 1, y- 쪽이면 -1이다.
 */
function flake(c: Chips, p0: [number, number], p1: [number, number], side: number, out: number, thick: number, nip = 0.007): void {
  const dz = p1[0] - p0[0], dy = p1[1] - p0[1], len = Math.hypot(dz, dy), uz = dz / len, uy = dy / len, nz = -uy * side, ny = uz * side, t = thick / 2;
  // 밑변의 네 점(A, B는 x+ 쪽, E, F는 x- 쪽)과 날 끝의 두 점(D, C)
  const A = [t, p0[1], p0[0]], B = [t, p1[1], p1[0]], E = [-t, p0[1], p0[0]], F = [-t, p1[1], p1[0]];
  const D = [0, p0[1] + uy * nip + ny * out, p0[0] + uz * nip + nz * out], C = [0, p1[1] - uy * nip + ny * out, p1[0] - uz * nip + nz * out];
  for (const tri of [[A, C, B], [A, D, C], [E, F, C], [E, C, D], [A, E, D], [B, C, F]]) for (const v of side > 0 ? tri : [tri[0], tri[2], tri[1]]) {
    c.pos.push(...v);
    c.col.push(...(v === C || v === D ? SHEEN : DARK).toArray());
  }
}
/** 판의 양옆에 나란히 박은 날. z0에서 z1까지 한쪽에 n개씩이고, half(z)는 그 자리에서 판의 반 너비다. */
function teeth(c: Chips, z0: number, z1: number, n: number, half: (z: number) => number, out: number, thick: number): void {
  const step = (z1 - z0) / n;
  for (let i = 0; i < n; i++) for (const q of [-1, 1]) {
    const a = z0 + i * step + 0.004, b = a + step - 0.008;
    flake(c, [a, q * (half(a) - 0.004)], [b, q * (half(b) - 0.004)], q, out + 0.004, thick);
  }
}

/** 아즈텍의 무기 틀. 테와 자루 끝은 2단계가 구리, 3단계가 금빛이다. */
class Smith extends Maker {
  override get metal(): string { return this.tier === 3 ? GOLD : COPPER; }
  /** 모아 둔 흑요석 날을 붙인다 */
  chips(c: Chips): this { this.k.add(solid(c.pos, c.col), null, 'root', METAL); return this; }
  /** 자루 가까이에 묶어 늘어뜨린 깃 셋. 뿌리는 [y, z], long은 깃의 길이 */
  feathers(y: number, z: number, long: number, root: string, tip: string): this {
    for (const i of [-1, 0, 1]) {
      const back = Math.abs(i) * 0.012;
      this.k.add(plume([[i * 0.01, y, z], [i * 0.03, y - long * 0.45, z - 0.03 - back], [i * 0.046, y - long, z - 0.06 - back * 2]], 0.021, new THREE.Vector3(i * 0.8, 0, 1), root, tip), null, 'root');
    }
    return this;
  }
}

/** 방패 판의 고리 하나: 반지름, 바깥(x+)으로 나온 높이, 안쪽 고리와의 사이에 입힐 색 */
type Ring = [radius: number, rise: number, color: string];
/** 고리들을 이은 선에서 반지름이 r인 자리의 높이 */
const riseOf = (rings: Ring[]) => (r: number): number => {
  for (let i = 1; i < rings.length; i++) if (r <= rings[i][0]) return lerp(rings[i - 1][1], rings[i][1], (r - rings[i - 1][0]) / (rings[i][0] - rings[i - 1][0]));
  return rings[rings.length - 1][1];
};
/** 방패의 둥근 판. 고리를 차례로 이어 만들고, 고리 사이의 띠마다 색이 또렷이 갈린다. 반지름이 0인 고리는 한 점으로 모인다. */
function dish(seg: number, rings: Ring[]): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], c = new THREE.Color();
  const at = (i: number, k: number) => { const [r, x] = rings[i], a = (k / seg) * TAU; return [x, r * Math.cos(a), r * Math.sin(a)]; };
  for (let i = 1; i < rings.length; i++) for (let k = 0; k < seg; k++) {
    const a = at(i - 1, k), b = at(i - 1, k + 1), d = at(i, k), e = at(i, k + 1);
    c.set(rings[i][2]);
    for (const p of rings[i - 1][0] === 0 ? [a, d, e] : rings[i][0] === 0 ? [a, d, b] : [a, d, e, a, e, b]) { pos.push(...p); col.push(c.r, c.g, c.b); }
  }
  return solid(pos, col);
}
/** 판 위에 둥글게 돌려 그린 무늬. 칸 무늬를 r0(안)에서 r1(밖) 사이에 n번 되풀이하고, 무늬의 아래쪽이 바깥 테를 본다. tone은 칸마다의 색 */
function painted(cell: Cell, n: number, r0: number, r1: number, rise: (r: number) => number, tone: (k: number) => string): THREE.BufferGeometry {
  const pos: number[] = [], col: number[] = [], c = new THREE.Color();
  for (let k = 0; k < n; k++) for (const [, ...uv] of cell) {
    const pts: number[][] = [];
    for (let i = 0; i < uv.length; i += 2) { const a = ((k + uv[i]) / n) * TAU, r = lerp(r1, r0, uv[i + 1]); pts.push([rise(r) + 0.002, r * Math.cos(a), r * Math.sin(a)]); }
    c.set(tone(k));
    for (let i = 2; i < pts.length; i++) for (const p of [pts[0], pts[i - 1], pts[i]]) { pos.push(...p); col.push(c.r, c.g, c.b); }
  }
  return solid(pos, col);
}

/**
 * 방패: 1 갈대를 둥글게 감아 엮은 방패, 2 가죽을 씌우고 계단 무늬를 색칠한 방패, 3 비취 바탕에 노란 계단 소용돌이를 넣고 아래쪽에 긴 깃털 술을 단 방패.
 * 왼팔 바깥에 붙고 x+가 바깥을 본다. 위가 y+라서 깃털 술은 y- 쪽으로 늘어진다.
 */
export function shield(tier: number): THREE.BufferGeometry {
  const k = new SkinKit(), r = tier === 1 ? 0.275 : tier === 2 ? 0.325 : 0.36, back = -0.008;
  if (tier === 1) {
    const rings: Ring[] = [[0, 0.026, REED]];
    for (let i = 1; i <= 6; i++) rings.push([((r - 0.014) * i) / 6, 0.026 - 0.018 * (i / 6) ** 2, i % 2 ? STRAW : REED]);
    rings.push([r, 0.004, HIDE], [r, back, HIDE], [0, back, dark(REED, 0.3)]);
    const rise = riseOf(rings);
    k.add(dish(16, rings), null, 'root');
    for (let i = 0; i < 8; i++) { // 갈대 고리를 꿰어 묶은 끈
      const a = (i / 8) * TAU + 0.2, at = (q: number): P3 => [rise(q) + 0.004, q * Math.cos(a), q * Math.sin(a)];
      k.add(tape([at(0.03), at(0.1), at(0.18), at(r - 0.016)], 0.006, OUT, 4), CORD, 'root');
    }
    k.add(nub(0.024, { x: 0.024, y: 0, z: 0 }, 0.6, 1, 1), HIDE, 'root');
  } else if (tier === 2) {
    const hide = '#c9a273', rings: Ring[] = [[0, 0.033, hide], [0.05, 0.033, TURQUOISE], [0.11, 0.031, RED], [0.295, 0.011, hide], [r, 0.004, HIDE], [r, back, HIDE], [0, back, dark(hide, 0.35)]];
    k.add(dish(18, rings), null, 'root');
    k.add(painted(FRET, 8, 0.135, 0.285, riseOf(rings), i => (i % 2 ? SOOT : RED)), null, 'root');
  } else {
    const face: Ring[] = [[0, 0.03, MILD_JADE], [0.255, 0.03, MILD_JADE], [0.325, 0.017, dark(MILD_JADE, 0.22)]], rise = riseOf([...face, [r, 0.004, GOLD]]);
    k.add(dish(18, face), null, 'root').add(dish(18, [[r, back, HIDE], [0, back, dark(MILD_JADE, 0.4)]]), null, 'root');
    k.add(dish(18, [[0.325, 0.017, GOLD], [r, 0.004, GOLD], [r, back, GOLD]]), null, 'root', METAL); // 금빛 테
    k.add(emblem('neoul', (x, y) => new THREE.Vector3(0.0318, y * 0.2, -x * 0.2)), YELLOW, 'root');
    k.add(painted(DOTS, 20, 0.264, 0.318, rise, () => YELLOW), null, 'root');
    for (let i = -6; i <= 6; i++) { // 아래쪽 반에 늘어진 긴 깃과, 그 뿌리를 덮은 짧은 솜깃
      const a = (i / 6) * 1.4, y = -(r - 0.012) * Math.cos(a), z = (r - 0.012) * Math.sin(a), long = 0.2 - 0.03 * (Math.abs(i) / 6), odd = i % 2 !== 0;
      k.add(plume([[0.006, y, z], [0.016, y - long * 0.5, z * 1.03], [0.01, y - long, z * 1.06]], 0.025, OUT, odd ? YELLOW : QUETZAL, odd ? RED : dark(QUETZAL, 0.35)), null, 'root');
      k.add(plume([[0.012, y + 0.012, z], [0.021, y - 0.035, z * 1.01], [0.019, y - 0.08, z * 1.02]], 0.02, OUT, DOWN, DOWN, 2), null, 'root');
    }
  }
  for (const z of [-0.07, 0.07]) { // 팔을 끼우는 가죽 고리. 아래팔은 안쪽 면에서 z를 따라 20도 기울어 지나간다.
    const y = z * 0.36, loop: P3[] = [[back, y + 0.058, z], [-0.075, y + 0.066, z], [-0.128, y + 0.04, z], [-0.142, y, z], [-0.128, y - 0.04, z], [-0.075, y - 0.066, z], [back, y - 0.058, z]];
    k.add(tape(loop, 0.011, p => new THREE.Vector3(p.x + 0.072, p.y - y, 0).normalize(), 8), HIDE, 'root');
  }
  return k.build();
}

/**
 * 무기: 흑요석 날을 다섯씩 박은 좁은 나무칼, 날을 둘러 박은 넓적한 창, 마콰위틀(싸움도끼 2, 3단계), 공이 달린 곤봉, 붉은 실을 감은 긴 활.
 * 돌을 쓰는 1단계의 검과 창, 싸움도끼와 연장, 화승총은 공통 모양을 쓴다.
 */
export function tool(kind: ToolKind, tier: number, grade: number): ToolModel | null {
  const m = new Smith(tier, grade), chips: Chips = { pos: [], col: [] };
  let support: number | null = null;
  if (kind === 'blade' && tier >= 2) {
    const tip = tier === 2 ? 0.64 : 0.7, w = 0.022, z0 = 0.19, z1 = tip - 0.075;
    m.shaft(-0.075, 0.1, 0.014, 0.1);
    m.soft(plate([[0.085, -0.015], [0.17, -w], [z1 + 0.01, -w], [tip, 0], [z1 + 0.01, w], [0.17, w], [0.085, 0.015]], 0.02, 0.008), WOOD[tier]);
    teeth(chips, z0, z1, 5, () => w, tier === 2 ? 0.02 : 0.023, 0.011);
    m.chips(chips).hard(rod(0.07, 0.092, 0.021, 0.021, 6), m.metal); // 날 밑의 테
    if (tier === 2) m.soft(nub(0.02, { x: 0, y: 0, z: -0.086 }, 1, 1, 1.1), WOOD[3]);
    else m.hard(plate([[z0 - 0.014, 0], [z0, -0.006], [z1, -0.006], [z1 + 0.014, 0], [z1, 0.006], [z0, 0.006]], 0.027, 0.004), m.metal); // 가운데에 박은 금빛 줄. 두 끝이 뾰족하고 등이 솟았다.
  } else if (kind === 'spear' && tier >= 2) {
    const tip = tier === 2 ? 1.42 : 1.5, c = tip - 0.06, w = 0.04, n = tier === 2 ? 2 : 3, step = (c - 1.27) / n, half = (z: number) => w - 0.004 * ((z - 1.2) / (c - 1.27));
    m.shaft(-0.72, 1.16, 0.014, 0.9);
    m.soft(plate([[1.12, -0.014], [1.2, -w], [c - 0.07, -w + 0.004], [c, -0.014], [c, 0.014], [c - 0.07, w - 0.004], [1.2, w], [1.12, 0.014]], 0.022, 0.009), WOOD[tier]);
    for (const q of [-1, 1]) {
      for (let i = 0; i < n; i++) { const a = 1.2 + i * step + 0.003, b = a + step - 0.006; flake(chips, [a, q * (half(a) - 0.004)], [b, q * (half(b) - 0.004)], q, 0.026, 0.012); }
      flake(chips, [c - 0.066, q * (w - 0.008)], [c - 0.004, q * 0.012], q, 0.024, 0.011); // 어깨에서 끝으로 모이는 날
    }
    m.chips(chips);
    m.k.add(facet(new THREE.OctahedronGeometry(1, 0).scale(0.009, 0.024, 0.065).translate(0, 0, tip - 0.065)), shaded(OBSIDIAN, v => ease(v.z, c - 0.02, tip) * 0.32, GLINT), 'root', METAL); // 창끝
    m.hard(rod(1.07, 1.13, 0.019, 0.017, 6), m.metal).soft(rod(1.035, 1.065, 0.018, 0.018, 6), RED);
    if (tier === 2) m.feathers(-0.014, 1.05, 0.17, DOWN, RED); else m.feathers(-0.014, 1.05, 0.2, QUETZAL, YELLOW);
    support = 0.46;
  } else if (kind === 'cleaver' && tier >= 2) {
    const tip = tier === 2 ? 0.82 : 0.84, half = (z: number) => 0.04 + 0.011 * ease(z, 0.26, tip), end = half(tip);
    m.shaft(-0.34, 0.2, 0.017, 0.1);
    m.soft(plate([[0.15, -0.016], [0.26, -0.04], [tip - 0.025, -end], [tip, -end + 0.022], [tip, end - 0.022], [tip - 0.025, end], [0.26, 0.04], [0.15, 0.016]], 0.026, 0.01), WOOD[tier]);
    teeth(chips, 0.27, tip - 0.03, 7, half, tier === 2 ? 0.03 : 0.034, 0.014);
    m.chips(chips).hard(rod(0.15, 0.18, 0.023, 0.026, 6), m.metal); // 자루와 판 사이의 테
    const line = plate([[0.335, 0], [0.35, -0.007], [tip - 0.05, -0.007], [tip - 0.035, 0], [tip - 0.05, 0.007], [0.35, 0.007]], 0.034, 0.004); // 판 가운데에 솟은 줄: 붉은 칠, 3단계는 금빛
    if (tier === 2) m.soft(line, dark(RED, 0.2)).soft(nub(0.023, { x: 0, y: 0, z: -0.345 }, 1, 1, 1.1), WOOD[3]);
    else {
      m.hard(line, m.metal);
      for (const q of [-1, 1]) m.k.add(tape([[0, -0.012, -0.345], [q * 0.012, -0.065, -0.358], [q * 0.02, -0.125, -0.35]], 0.007, new THREE.Vector3(q, 0, 0.4), 4, 0, t => (t > 0.76 ? YELLOW : RED)), null, 'root'); // 자루 끝의 붉은 끈
    }
    support = -0.26;
  } else if (kind === 'maul' && tier >= 1) {
    const zc = 0.757;
    m.shaft(-0.4, 0.74, 0.019, 0.4);
    if (tier === 1) { // 둥근 돌을 끈으로 감싸 동여맸다
      m.soft(facet(new THREE.IcosahedronGeometry(0.098, 1).translate(0, 0, zc)), STONE);
      for (const turn of [0, Math.PI / 2]) m.soft(new THREE.TorusGeometry(0.1, 0.007, 3, 10).rotateY(Math.PI / 2).rotateZ(turn).translate(0, 0, zc), CORD);
      m.soft(rod(0.63, 0.68, 0.027, 0.025, 6), CORD);
    } else { // 통나무를 깎아 만든 공. 3단계는 금빛 띠에 흑요석 못을 박고 깃을 달았다.
      const wood = WOOD[tier], band = new THREE.TorusGeometry(0.097, 0.007, 3, 12).translate(0, 0, zc);
      m.soft(rod(0.6, 0.7, 0.021, 0.036, 7), wood).soft(ball(0.097, 0, 0, zc, 1, 1, 1, 8), wood);
      if (tier === 2) m.soft(band, dark(wood, 0.45)).soft(nub(0.022, { x: 0, y: 0, z: zc + 0.095 }), dark(wood, 0.2)).soft(rod(0.585, 0.615, 0.024, 0.024, 6), HIDE);
      else {
        m.hard(band, m.metal).hard(nub(0.022, { x: 0, y: 0, z: zc + 0.097 }), m.metal).hard(rod(0.585, 0.615, 0.024, 0.024, 6), m.metal);
        const stud = shaded(OBSIDIAN, v => ease(Math.hypot(v.x, v.y), 0.1, 0.14) * 0.32, GLINT);
        for (let i = 0; i < 6; i++) m.k.add(facet(new THREE.ConeGeometry(0.021, 0.052, 6).scale(1, 1, 0.55).translate(0, 0.117, 0).rotateZ((i / 6) * TAU).translate(0, 0, zc)), stud, 'root', METAL); // 떼어 낸 흑요석 조각을 납작한 쪽이 자루를 보게 박았다
        m.feathers(-0.02, 0.6, 0.18, QUETZAL, YELLOW);
      }
    }
    support = -0.3;
  } else if (kind === 'bow' && tier >= 1) {
    // 활은 왼손에 쥔다. 팔을 뻗으면 y-가 과녁 쪽이고 시위는 y+ 쪽에 걸린다. 시위가 걸리는 자리(BOW)는 공통 활과 같다.
    const wood = tier === 1 ? WOOD[1] : tier === 2 ? '#a9783f' : '#4a3226';
    const limb = (q: number): P3[] => [[0, 0, q * 0.04], [0, 0.014, q * 0.25], [0, 0.062, q * 0.45], [0, BOW.tipY, q * BOW.tipZ], [0, BOW.tipY + 0.016, q * (BOW.tipZ + 0.035)]];
    for (const q of [-1, 1]) {
      m.soft(sweep(limb(q), t => [0.016 - t * 0.0095, 0.0125 - t * 0.0065], 5, 9, new THREE.Vector3(0, 1, 0)), wood);
      if (tier > 1) for (const [y, z, rad] of [[0.008, 0.19, 0.0165], [0.05, 0.41, 0.0135]]) m.soft(rod(q * z - 0.011, q * z + 0.011, rad, rad, 6).translate(0, y, 0), RED); // 활대에 감은 붉은 실
      if (tier === 3) m.hard(nub(0.011, { x: 0, y: BOW.tipY, z: q * BOW.tipZ }), m.metal); else if (tier === 2) m.soft(nub(0.01, { x: 0, y: BOW.tipY, z: q * BOW.tipZ }), CORD);
    }
    m.soft(rod(-0.06, 0.06, 0.018, 0.018, 7), RED);
    if (tier === 3) for (const z of [-0.07, 0.07]) m.hard(rod(z - 0.008, z + 0.008, 0.02, 0.02, 6), m.metal);
    if (grade > 0) m.soft(wrap(0.095, 0.019, 0.006), GRADE[grade]);
  } else return null;
  return { geo: m.k.build(), support };
}
