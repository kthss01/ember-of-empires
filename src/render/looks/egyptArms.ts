import * as THREE from 'three';
import { METAL, SkinKit, type Paint } from '../rig';
import { ball, ease, sweep, TAU, type P3 } from '../sculpt';
import { BOW, CORD, FLINT, GRADE, Maker, plate, rod, WOOD, wrap, type ToolKind, type ToolModel } from '../toolKit';
import { BRONZE, CARNELIAN, GOLD, LAPIS } from './egyptKit';

// 이집트의 방패와 무기. 손아귀가 원점이고 자루는 z+로 뻗으며 날은 y- 쪽을 본다.
// 날 끝의 자리와 두 손으로 쥐는 자리는 공통 무기와 같게 두어, 휘두르는 동작과 맞는 거리가 달라지지 않는다.

type P2 = [number, number];
const OUT = new THREE.Vector3(1, 0, 0), UP = new THREE.Vector3(0, 1, 0), IVORY = '#e6dcc3', LEATHER = '#6f4a33', RAWHIDE = '#d9c9a3', GILT = '#e6b450';

/** 방패의 윤곽. 점은 [z, y]. 아래는 평평하고 위는 둥글다. taper만큼 아래가 좁고, point가 클수록 꼭대기가 뾰족하다. */
function outline(w: number, h: number, taper: number, point: number): P2[] {
  const x = w / 2, y = h / 2, low = x * (1 - taper), arch = x * (1 + point * 0.6), c = 0.02, n = 10;
  const top = Array.from({ length: n + 1 }, (_, i): P2 => { const t = (i / n) * Math.PI, s = Math.cos(t); return [x * Math.sign(s) * Math.abs(s) ** (1 + point), y - arch + arch * Math.sin(t)]; });
  return [[-low + c, -y], [low - c, -y], [low, -y + c], ...top, [-low, -y + c]];
}

/** 가죽의 얼룩. 방패 앞면 바로 위에 납작하게 놓는다. 얼룩 하나는 [z, y, 크기, 길쭉함, 돌림] */
function blots(list: number[][], x: number, sides: number): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const [cz, cy, r, long, turn] of list) {
    const c = Math.cos(turn), s = Math.sin(turn);
    // 두세 군데가 불룩한 둥근 얼룩
    const at = (n: number): P3 => { const a = ((n % sides) / sides) * TAU, k = r * (0.8 + 0.14 * Math.sin(2 * a + turn * 7) + 0.1 * Math.sin(3 * a + turn * 3)), u = Math.cos(a) * k * long, v = Math.sin(a) * k; return [x, cy + u * s + v * c, cz + u * c - v * s]; };
    for (let i = 0; i < sides; i++) pos.push(x, cy, cz, ...at(i + 1), ...at(i));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
/** 점박이 소가죽의 작은 점들과, 흰 소가죽의 큰 얼룩들 */
const SPOTS = [[-0.12, 0.2, 0.04, 1.3, 0.4], [0.07, 0.27, 0.032, 1.1, 1.2], [0.14, 0.1, 0.045, 1.4, 2.1], [-0.03, 0.06, 0.036, 1.2, 0.9], [-0.15, -0.05, 0.042, 1.3, 2.6], [0.06, -0.1, 0.04, 1.5, 0.2], [0.15, -0.2, 0.034, 1.2, 1.7], [-0.07, -0.21, 0.044, 1.3, 1.1], [-0.14, -0.31, 0.03, 1.1, 0.5], [0.05, -0.31, 0.036, 1.4, 2.9]];
const PATCHES = [[-0.1, 0.27, 0.085, 1.5, 0.5], [0.13, 0.12, 0.075, 1.3, 1.9], [-0.14, -0.02, 0.07, 1.6, 2.5], [0.06, -0.17, 0.095, 1.5, 0.3], [-0.13, -0.33, 0.075, 1.4, 1.2], [0.14, -0.38, 0.06, 1.2, 2.2]];

/**
 * 방패: 1 위가 둥근 점박이 소가죽 방패, 2 흰 바탕에 갈색 얼룩이 있는 큰 소가죽 방패, 3 금색으로 칠하고 청동 테와 둥근 청동판을 댄 방패.
 * 가운데가 원점이고 x+가 바깥을 본다. 높이는 y, 너비는 z다.
 */
export function shield(tier: number): THREE.BufferGeometry | null {
  if (tier < 1) return null;
  const k = new SkinKit(), rim = 0.013, [w, h] = tier === 1 ? [0.5, 0.75] : tier === 2 ? [0.6, 1.0] : [0.55, 0.95];
  // 가장자리에 두른 테의 두께만큼 판을 줄여서, 테까지 잰 크기가 문서의 값이 되게 한다
  const pts = outline(w - rim * 2, h - rim * 2, tier === 1 ? 0.12 : 0.06, tier === 1 ? 0 : 0.3), front = new THREE.Color(tier === 1 ? '#c9a878' : tier === 2 ? '#d9d0b6' : '#d2ad62'), back = new THREE.Color('#8a6243');
  // 앞은 가죽, 뒤는 나무 틀. 위아래 끝으로 갈수록 조금 어둡다
  const hide: Paint = (p, n, out) => out.copy(n.x < -0.3 ? back : front).multiplyScalar(1 - 0.14 * ease(Math.abs(p.y), h * 0.2, h * 0.5));
  k.add(plate(pts, 0.024, 0.008), hide, 'root');
  const edge: P3[] = [...pts, pts[0]].map(([z, y]) => [0.003, y, z]);
  if (tier < 3) {
    k.add(sweep(edge, () => [rim, 0.012], 4, pts.length, OUT), tier === 1 ? LEATHER : '#6b4630', 'root'); // 가장자리를 감싼 가죽
    k.add(blots(tier === 1 ? SPOTS : PATCHES, 0.0135, tier === 1 ? 7 : 10), tier === 1 ? '#553c2a' : '#7d563c', 'root');
  } else {
    k.add(sweep(edge, () => rim, 5, pts.length, OUT), BRONZE, 'root', METAL);
    k.add(new THREE.SphereGeometry(0.105, 12, 3, 0, TAU, 0, Math.PI / 2).rotateZ(-Math.PI / 2).scale(0.22, 1, 1).translate(0.012, h * 0.2, 0), BRONZE, 'root', METAL); // 위쪽의 둥근 청동판
    // 금빛 가죽에 칠한 푸른 테두리 줄과 아래쪽의 붉은 줄 둘. 넓은 앞면을 나눈다
    const line = outline(w - 0.115, h - 0.115, 0.06, 0.3);
    k.add(sweep([...line, line[0]].map(([z, y]): P3 => [0.0128, y, z]), () => [0.0075, 0.0015], 4, line.length, OUT), LAPIS, 'root');
    for (const y of [-h * 0.2, -h * 0.265]) k.add(sweep([[0.0128, y, -(w / 2 - 0.1)], [0.0128, y, w / 2 - 0.1]], () => [0.009, 0.0015], 4, 1, OUT), CARNELIAN, 'root');
  }
  // 안쪽의 나무 가로대 둘. 막을 때 뒤에서 보이는 넓은 뒷면에 틀이 드러난다
  for (const y of [h * 0.26, -h * 0.27]) { const z = (w / 2 - rim) * (y > 0 ? 0.8 : 0.86); k.add(plate([[-z, y - 0.016], [z, y - 0.016], [z, y + 0.016], [-z, y + 0.016]], 0.012, 0.004).translate(-0.017, 0, 0), '#74523a', 'root'); }
  for (const z of [-0.07, 0.07]) k.add(new THREE.TorusGeometry(0.05, 0.008, 4, 6, Math.PI).rotateZ(Math.PI / 2).translate(-0.012, 0, z), LEATHER, 'root'); // 팔을 끼우는 끈. 아래팔은 z를 따라 지나간다
  return k.build();
}

/** 길을 따라가는 좁은 띠의 윤곽. 길의 왼쪽으로 a, 오른쪽으로 b만큼 벌린다. 날 끝의 밝은 줄에 쓴다. */
function strip(path: P2[], a: number, b: number): P2[] {
  const n = path.length, side = path.map((_, i): P2 => { const p = path[Math.max(0, i - 1)], q = path[Math.min(n - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [-(q[1] - p[1]) / l, (q[0] - p[0]) / l]; });
  return [...path.map(([z, y], i): P2 => [z + side[i][0] * a, y + side[i][1] * a]), ...path.map(([z, y], i): P2 => [z - side[i][0] * b, y - side[i][1] * b]).reverse()];
}
/** 자루(z)를 축으로 돌려 깎은 모양. 점은 [반지름, z] */
function turned(pts: P2[], seg = 10): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  for (const [r, z] of pts) for (let i = 0; i < seg; i++) { const a = (i / seg) * TAU; pos.push(Math.cos(a) * r, Math.sin(a) * r, z); }
  for (let j = 0; j < pts.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + ((i + 1) % seg), c = a + seg, d = b + seg; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * 무기: 돌날 칼과 곧은 청동 단검과 낫처럼 휜 검, 좁은 잎 모양 촉에 붉은 띠를 맨 창, 반달 날 도끼와 좁고 긴 날 도끼,
 * 배 모양 흰 돌 머리의 메, 끝이 되휜 긴 활과 세모꼴로 꺾인 겹활. 나머지는 공통 모양을 쓴다.
 */
export function tool(kind: ToolKind, tier: number, grade: number): ToolModel | null {
  if (tier < 1) return null;
  const m = new Maker(tier, grade);
  let support: number | null = null;
  if (kind === 'blade') {
    if (tier === 1) { // 긴 나무 자루에 끼워 묶은 돌날. 날 쪽이 더 둥글고 등은 곧다
      m.shaft(-0.075, 0.21, 0.014, 0.105).soft(ball(0.02, 0, 0, -0.088, 1, 1, 1.1, 7), IVORY);
      m.soft(plate([[0.16, 0.02], [0.3, 0.034], [0.5, 0.026], [0.58, -0.004], [0.5, -0.02], [0.4, -0.034], [0.27, -0.028], [0.16, -0.012]], 0.018, 0.008), FLINT);
      m.soft(plate([[0.16, -0.012], [0.27, -0.028], [0.4, -0.034], [0.5, -0.02], [0.58, -0.004], [0.52, -0.04], [0.41, -0.058], [0.27, -0.05], [0.17, -0.024]], 0.012, 0.005), '#7b828a'); // 떼어 내 세운 날
      // 돌을 떼어 낸 자국. 손에 들면 키워 그려서 넓어지는 면을 밝고 어두운 조각으로 나눈다. 뒷면은 반 바퀴 돌려서 붙인다
      const scars = [[0.235, 0.002, 0.011, 1.9, 1.15], [0.315, 0.001, 0.012, 2, 0.95], [0.395, 0.001, 0.012, 2, 1.2], [0.47, 0.002, 0.0105, 1.8, 0.9]];
      for (const [color, odd] of [['#6a7178', 0], ['#474c53', 1]] as const) {
        const own = scars.filter((_, i) => i % 2 === odd);
        m.soft(blots(own, 0.0102, 5), color).soft(blots(own.map(([z, y, r, long, turn]) => [z, -y, r, long, -turn]), 0.0102, 5).rotateZ(Math.PI), color);
      }
      for (const z of [0.178, 0.2]) m.soft(wrap(z, 0.02, 0.006), CORD);
    } else if (tier === 2) { // 어깨가 넓고 끝으로 고르게 좁아지는 곧은 양날, 자루 끝은 반달 모양
      m.shaft(-0.075, 0.08, 0.014, 0.1);
      m.soft(plate([[-0.066, -0.02], [-0.092, -0.042], [-0.114, -0.03], [-0.122, 0], [-0.114, 0.03], [-0.092, 0.042], [-0.066, 0.02]], 0.03, 0.007), IVORY);
      // 가운데 등줄은 날의 두께(0.008)보다 솟아야 보인다. 끝으로 가며 날 속으로 잦아든다
      m.hard(plate([[0.085, -0.044], [0.15, -0.04], [0.37, -0.027], [0.57, -0.013], [0.65, 0], [0.57, 0.013], [0.37, 0.027], [0.15, 0.04], [0.085, 0.044]], 0.016, 0.009), m.metal).hard(rod(0.1, 0.56, 0.0135, 0.0085, 4), m.edge);
      m.hard(plate([[0.073, -0.05], [0.095, -0.043], [0.095, 0.043], [0.073, 0.05]], 0.03, 0.006), '#a36c35'); // 모서리를 깎은 손막이
      for (const y of [-0.032, 0, 0.032]) for (const q of [-1, 1]) m.hard(new THREE.OctahedronGeometry(0.007, 0).translate(q * 0.016, y, 0.084), GILT); // 못 셋
    } else { // 낫처럼 휜 검. 곧은 목 다음에 날이 바깥(y-)으로 불룩하게 휘고, 그 바깥쪽이 날이다
      const cut: P2[] = [[0.27, -0.016], [0.33, -0.04], [0.4, -0.077], [0.47, -0.101], [0.54, -0.108], [0.61, -0.097], [0.665, -0.068], [0.7, -0.02]];
      m.shaft(-0.075, 0.08, 0.014, 0.1).hard(rod(-0.108, -0.074, 0.021, 0.017, 6), GILT);
      m.hard(plate([[0.085, -0.016], ...cut, [0.694, 0.008], [0.655, -0.014], [0.605, -0.046], [0.54, -0.058], [0.47, -0.05], [0.4, -0.024], [0.34, 0.004], [0.28, 0.016], [0.085, 0.016]], 0.018, 0.008), m.metal);
      m.hard(plate(strip(cut, 0.012, 0.002), 0.008, 0.002), m.edge);
      m.hard(plate([[0.073, -0.03], [0.095, -0.025], [0.095, 0.025], [0.073, 0.03]], 0.032, 0.006), GILT).hard(rod(0.226, 0.25, 0.021, 0.021, 6), GILT);
    }
  } else if (kind === 'spear') { // 좁은 잎 모양 촉과 그 아래에 맨 붉은 띠
    const tip = [1.35, 1.42, 1.5][tier - 1], l = tip - 1.13, half = 0.029;
    const leaf: P2[] = [[1.13, -0.011], [1.13 + l * 0.3, -half], [1.13 + l * 0.6, -half * 0.74], [tip, 0], [1.13 + l * 0.6, half * 0.74], [1.13 + l * 0.3, half], [1.13, 0.011]];
    m.shaft(-0.72, 1.16, 0.014, 0.9);
    if (tier === 1) { m.soft(plate(leaf, 0.02, 0.008), FLINT); for (const z of [1.12, 1.146]) m.soft(wrap(z, 0.02, 0.006), CORD); }
    else m.hard(plate(leaf, 0.018, 0.009), m.metal).hard(rod(1.15, tip - l * 0.3, 0.0135, 0.0095, 4), m.edge).hard(rod(1.07, 1.17, 0.019, 0.015, 6), tier === 2 ? '#a36c35' : GILT); // 등줄은 촉의 두께(0.009)보다 솟는다
    m.soft(rod(0.985, 1.065, 0.018, 0.018, 6), CARNELIAN);
    for (const q of [-1, 1]) m.soft(sweep([[q * 0.017, 0, 1.03], [q * 0.036, -0.06, 1.0], [q * 0.031, -0.13, 0.99]], t => [0.014 * (1 - t * 0.5), 0.003], 4, 6, new THREE.Vector3(q, 0, 0)), CARNELIAN); // 띠의 두 끝
    support = 0.46;
  } else if (kind === 'cleaver' && tier >= 2) {
    if (tier === 2) { // 반달 모양 넓은 날. 곧은 등의 세 턱을 자루에 대고 묶어서, 턱 사이로 자루 아래가 비친다
      const arc: P2[] = [[0.812, -0.06], [0.79, -0.13], [0.745, -0.19], [0.69, -0.226], [0.635, -0.238], [0.58, -0.226], [0.525, -0.19], [0.48, -0.13], [0.458, -0.06]];
      m.shaft(-0.34, 0.82, 0.017, 0.4);
      m.hard(plate([[0.455, -0.01], [0.515, -0.01], [0.528, -0.05], [0.56, -0.068], [0.592, -0.05], [0.605, -0.01], [0.665, -0.01], [0.678, -0.05], [0.71, -0.068], [0.742, -0.05], [0.755, -0.01], [0.815, -0.01], ...arc], 0.028, 0.008), m.metal);
      m.hard(plate(strip(arc, 0.002, 0.014), 0.011, 0.003), m.edge);
      for (const z of [0.485, 0.635, 0.785]) m.soft(rod(z - 0.025, z + 0.025, 0.0235, 0.0235, 6), RAWHIDE);
    } else { // 좁고 긴 날. 옆이 안으로 패이고 날 끝만 벌어진다. 손에 들면 키워 그리므로, 낮게 겨눈 자세에서 날 끝이 땅에 닿지 않을 만큼만 길다
      const bit: P2[] = [[0.824, -0.26], [0.79, -0.292], [0.735, -0.304], [0.68, -0.292], [0.646, -0.26]];
      m.shaft(-0.34, 0.8, 0.017, 0.4);
      m.hard(plate([[0.7, 0.042], [0.766, 0.042], [0.772, -0.02], [0.768, -0.105], [0.782, -0.195], ...bit, [0.688, -0.195], [0.702, -0.105], [0.698, -0.02]], 0.026, 0.008), m.metal);
      m.hard(plate(strip(bit, 0.002, 0.014), 0.01, 0.003), m.edge);
      for (const z of [0.676, 0.79]) m.hard(rod(z - 0.016, z + 0.016, 0.0235, 0.0235, 6), GILT);
    }
    support = -0.26;
  } else if (kind === 'maul') { // 배 모양으로 깎은 흰 돌 머리. 자루 끝 쪽이 굵고 손 쪽으로 좁아진다. 등급이 오르면 금띠를 두른다
    // 손에 들면 굵기보다 길이를 더 늘여 그린다(hero.ts의 SIZE: 굵기 1.25배, 길이 1.45배). 머리의 길이를 그만큼 미리 줄여 두어, 늘인 뒤에 배 모양이 된다. 끝의 자리는 그대로다.
    const END = 0.886, head = (pts: P2[]): P2[] => pts.map(([r, z]) => [r, END - (END - z) * (1.25 / 1.45)]), neck = head([[0, 0.6]])[0][1];
    m.shaft(-0.4, 0.86, 0.019, 0.4);
    m.soft(turned(head([[0.017, 0.6], [0.042, 0.612], [0.075, 0.66], [0.098, 0.72], [0.108, 0.775], [0.1, 0.826], [0.07, 0.864], [0.03, 0.882], [0, 0.886]])), '#d9d1b8');
    if (tier === 1) for (const z of [neck - 0.026, neck - 0.006]) m.soft(wrap(z, 0.023, 0.006), CORD);
    else {
      m.hard(turned(head([[0.1075, 0.75], [0.113, 0.76], [0.113, 0.79], [0.1075, 0.8]])), GOLD).hard(rod(neck - 0.034, neck + 0.002, 0.028, 0.024, 8), tier === 2 ? '#a36c35' : GOLD);
      if (tier === 3) m.hard(turned(head([[0.081, 0.852], [0.052, 0.878], [0.03, 0.888], [0, 0.892]])), GOLD).hard(turned(head([[0.058, 0.63], [0.07, 0.642], [0.079, 0.658], [0.076, 0.666]])), GOLD);
    }
    support = -0.3;
  } else if (kind === 'bow') {
    // 활은 왼손에 쥔다. 팔을 뻗으면 y-가 과녁 쪽이고 시위는 y+ 쪽의 두 끝(BOW)에 걸린다.
    const ring = (q: number, z: number, y: number, r: number, color: string) => m.soft(rod(q * (z - 0.012), q * (z + 0.012), r, r, 6).scale(1, 0.72, 1).translate(0, y, 0), color);
    const tips = (color: string) => { for (const q of [-1, 1]) m.hard(rod(q * (BOW.tipZ - 0.035), q * (BOW.tipZ + 0.005), 0.009, 0.006, 5).translate(0, BOW.tipY, 0), color); };
    if (tier < 3) { // 끝이 살짝 되휜 긴 활
      const limb = (q: number): P3[] => [[0, 0, q * 0.04], [0, 0.02, q * 0.21], [0, 0.08, q * 0.39], [0, BOW.tipY + 0.022, q * 0.525], [0, BOW.tipY, q * BOW.tipZ]];
      for (const q of [-1, 1]) {
        m.soft(sweep(limb(q), t => [0.0155 - t * 0.008, 0.0105 - t * 0.005], 6, 12, UP), tier === 1 ? WOOD[1] : '#a8743f');
        ring(q, 0.565, BOW.tipY + 0.012, 0.011, CORD);
        if (tier === 2) { ring(q, 0.1, 0.006, 0.0175, RAWHIDE); ring(q, 0.39, 0.08, 0.0145, CARNELIAN); }
      }
      m.soft(rod(-0.06, 0.06, 0.017, 0.017, 7), tier === 1 ? '#5e3b29' : CARNELIAN);
      if (tier === 2) tips(m.metal);
    } else { // 세모꼴로 꺾인 겹활. 줌통에서 두 끝까지 곧게 뻗어, 시위를 걸면 납작한 세모가 된다
      const at = (z: number) => 0.004 + ((z - 0.03) * (BOW.tipY - 0.004)) / (BOW.tipZ - 0.03);
      for (const q of [-1, 1]) {
        m.soft(sweep([0.03, 0.22, 0.41, BOW.tipZ].map((z): P3 => [0, at(z), q * z]), t => [0.019 - t * 0.009, 0.0095 - t * 0.004], 6, 3, UP), '#5a3324');
        [0.15, 0.27, 0.39, 0.51].forEach((z, i) => ring(q, z, at(z), 0.0215 - z * 0.014, i % 2 ? LAPIS : GOLD)); // 나무껍질 위에 감은 색 띠
      }
      m.soft(rod(-0.055, 0.055, 0.019, 0.019, 7), LAPIS);
      for (const q of [-1, 1]) m.hard(rod(q * 0.052, q * 0.066, 0.0215, 0.0215, 6), GILT);
      tips(GILT);
    }
    if (grade > 0) m.soft(wrap(0.08, 0.02, 0.006), GRADE[grade]);
  } else return null;
  return { geo: m.k.build(), support };
}
