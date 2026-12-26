import * as THREE from 'three';
import { FACTIONS } from '../sim/config';
import type { FactionId, StyleId } from '../sim/types';
import { ball, facet, sweep, type P3 } from './sculpt';
import { CORD, FLINT, lip, Maker, plate, rock, rod, strut, turned, WOOD, wrap, type ToolModel } from './toolKit';

// 손에 쥐고 싸우는 무기의 새 종류: 단검, 쌍칼, 큰칼, 투창, 도리깨.
// 손아귀가 원점이고 자루는 z+로 뻗으며 날은 y- 쪽을 본다. 손에 들면 닮은 종류(검, 창, 싸움도끼)만큼 키워 그리므로(hero.ts의 SIZE)
// 여기서는 그만큼 작게 만든다: 단검과 쌍칼은 길이 1.5배, 큰칼과 도리깨는 1.45배, 투창은 1.3배가 된다.

type P2 = [number, number];
const OUT = new THREE.Vector3(1, 0, 0), IVORY = '#e6dcc3', HIDE = '#9b7350', GILT = '#e6b450', COLLAR = ['', '', '#a36c35', '#7d8790'];
/** 자루 끝이나 고리에 매어 늘어뜨린 진영 색 술 */
const tassel = (m: Maker, color: string, y: number, z: number, len = 0.1) => {
  for (const q of [-1, 1]) m.soft(sweep([[q * 0.004, y, z], [q * 0.014, y - len * 0.5, z - 0.012], [q * 0.01, y - len, z - 0.004]], t => [0.011 * (1 - t * 0.45), 0.003], 4, 6, OUT), color);
};

/** 단검: 뼈를 쪼갠 날, 잎 모양 청동 날, 가늘고 곧은 강철 날. 날이 짧아 손이 잘 보이므로 자루 끝과 손막이로 가린다. */
function dagger(m: Maker, color: string): void {
  const t = m.tier;
  m.shaft(-0.075, 0.07, 0.013, 0.096);
  if (t <= 1) { // 뼈단검: 뼈마디가 그대로 자루 끝이 되고, 날에는 골이 패어 있다
    for (const q of [-1, 1]) m.soft(ball(0.017, 0, q * 0.012, -0.086, 1, 1, 1.15, 6), IVORY);
    m.soft(plate([[0.058, -0.017], [0.16, -0.021], [0.265, -0.013], [0.335, 0], [0.265, 0.013], [0.16, 0.021], [0.058, 0.017]], 0.013, 0.007), IVORY);
    m.soft(rod(0.075, 0.25, 0.0048, 0.003, 5), '#c2b08e');
    for (const z of [0.05, 0.068]) m.soft(wrap(z, 0.0165, 0.0055), CORD);
  } else if (t === 2) { // 청동 단검: 어깨가 넓은 잎 모양 날과 가운데 등줄, 납작한 자루 끝
    m.hard(ball(0.021, 0, 0, -0.087, 0.62, 1.3, 0.8, 7), m.metal);
    m.hard(plate([[0.06, -0.037], [0.08, -0.031], [0.08, 0.031], [0.06, 0.037]], 0.026, 0.005), COLLAR[2]);
    m.hard(plate([[0.078, -0.023], [0.16, -0.031], [0.27, -0.021], [0.368, 0], [0.27, 0.021], [0.16, 0.031], [0.078, 0.023]], 0.014, 0.008), m.metal).hard(rod(0.09, 0.325, 0.0078, 0.004, 4), m.edge);
  } else { // 강철 단검: 둥근 손막이와 자루 끝 사이에 손이 들어가고, 날은 마름모꼴로 가늘다
    m.hard(turned([[-0.104, 0.008], [-0.098, 0.025], [-0.086, 0.025], [-0.08, 0.012]], 8), m.metal);
    m.hard(turned([[0.06, 0.012], [0.066, 0.031], [0.078, 0.031], [0.084, 0.012]], 8), GILT);
    m.hard(plate([[0.082, -0.018], [0.3, -0.012], [0.402, 0], [0.3, 0.012], [0.082, 0.018]], 0.015, 0.007), m.metal).hard(rod(0.09, 0.365, 0.0058, 0.003, 4), m.edge);
    tassel(m, color, -0.012, -0.1, 0.085);
  }
}

/** 쌍칼: 날이 바깥(y-)으로 불룩하고 끝이 등 쪽으로 들린 외날 칼. 자루 끝의 고리에 진영 색 술을 맸다. 왼손에도 같은 것을 쥔다. */
function twin(m: Maker, color: string): void {
  const steel = m.tier >= 3;
  m.shaft(-0.075, 0.08, 0.014, 0.104);
  m.hard(new THREE.TorusGeometry(0.02, 0.006, 4, 8).rotateY(Math.PI / 2).translate(0, 0, -0.1), m.metal);
  tassel(m, color, -0.018, -0.104, 0.1);
  const cut: P2[] = steel ? [[0.092, -0.018], [0.22, -0.027], [0.4, -0.031], [0.53, -0.017], [0.62, 0.014], [0.665, 0.052]] : [[0.088, -0.021], [0.2, -0.032], [0.34, -0.037], [0.46, -0.024], [0.55, 0.006], [0.6, 0.048]];
  const back: P2[] = steel ? [[0.625, 0.036], [0.53, 0.015], [0.4, 0.004], [0.22, 0.006], [0.092, 0.014]] : [[0.56, 0.032], [0.47, 0.013], [0.34, 0.004], [0.2, 0.008], [0.088, 0.016]];
  m.hard(plate([...cut, ...back], 0.015, 0.008), m.metal).hard(plate(lip(cut, 0.013), 0.007, 0.002), m.edge);
  if (steel) m.hard(turned([[0.068, 0.012], [0.073, 0.033], [0.085, 0.033], [0.09, 0.012]], 8).scale(0.85, 1.1, 1), GILT); // 둥근 손막이
  else m.hard(plate([[0.068, -0.031], [0.088, -0.026], [0.088, 0.022], [0.068, 0.027]], 0.028, 0.005), COLLAR[2]);
}

/** 큰칼: 두 손으로 쥐는 긴 자루와 넓고 긴 날. 청동은 끝으로 갈수록 넓어지는 잎 모양, 강철은 곧고 손막이가 넓다. */
function longblade(m: Maker, color: string): number {
  const steel = m.tier >= 3, end = steel ? -0.28 : -0.26;
  m.shaft(end, 0.085, 0.016, 0.118);
  m.soft(rod(end + 0.045, end + 0.135, 0.0195, 0.0195, 7), '#4a3430'); // 왼손이 쥐는 자리의 감개
  if (steel) {
    m.hard(turned([[-0.325, 0.006], [-0.314, 0.023], [-0.296, 0.027], [-0.282, 0.016]], 7), m.metal);
    m.hard(plate([[0.076, -0.118], [0.1, -0.112], [0.104, -0.03], [0.104, 0.03], [0.1, 0.112], [0.076, 0.118], [0.082, 0.03], [0.082, -0.03]], 0.024, 0.005), GILT); // 끝이 손 쪽으로 굽은 넓은 손막이
    m.hard(plate([[0.1, -0.03], [0.2, -0.03], [0.218, -0.058], [0.246, -0.036], [0.86, -0.028], [0.972, 0], [0.86, 0.028], [0.246, 0.036], [0.218, 0.058], [0.2, 0.03], [0.1, 0.03]], 0.017, 0.012), m.metal); // 날 뿌리의 두 갈고리
    m.hard(rod(0.25, 0.72, 0.0078, 0.004, 4), m.edge).soft(rod(0.106, 0.198, 0.0215, 0.0215, 7).scale(0.5, 1.45, 1), '#6f4a33'); // 등줄과 날 뿌리의 가죽
    m.soft(wrap(0.068, 0.02, 0.0065), color);
  } else {
    m.hard(ball(0.027, 0, 0, -0.276, 1, 1, 1.1, 7), m.metal);
    m.hard(plate([[0.074, -0.074], [0.1, -0.06], [0.1, 0.06], [0.074, 0.074], [0.066, 0.04], [0.066, -0.04]], 0.028, 0.006), COLLAR[2]); // 반달 손막이
    m.hard(plate([[0.098, -0.034], [0.3, -0.04], [0.62, -0.064], [0.8, -0.054], [0.942, 0], [0.8, 0.054], [0.62, 0.064], [0.3, 0.04], [0.098, 0.034]], 0.019, 0.013), m.metal).hard(rod(0.11, 0.85, 0.0095, 0.004, 4), m.edge);
    m.soft(wrap(0.058, 0.02, 0.0065), color);
  }
  return steel ? -0.19 : -0.17;
}

/** 투창 한 자루: 가는 자루, 뒤쪽의 깃, 던지는 끈. 돌촉, 미늘 달린 청동 촉, 추를 단 긴 강철 촉. */
function javelin(m: Maker, color: string, marks = true): void {
  const t = m.tier, r = 0.0115;
  if (marks) m.shaft(-0.36, t >= 3 ? 0.98 : 1.03, r, 0.2);
  else m.soft(rod(-0.36, t >= 3 ? 0.98 : 1.03, r * 1.08, r * 0.92), WOOD[t]);
  if (t <= 1) m.soft(rock(0.036, 0, 0, 1.085, 0.3, 0.72, 2.2), FLINT).lash(1.03, r);
  else if (t === 2) {
    m.hard(plate([[1.0, -0.01], [1.078, -0.012], [1.045, -0.039], [1.115, -0.026], [1.212, 0], [1.115, 0.026], [1.045, 0.039], [1.078, 0.012], [1.0, 0.01]], 0.014, 0.006), m.metal); // 뒤로 뻗은 미늘
    m.hard(rod(0.96, 1.045, 0.016, 0.012, 6), COLLAR[2]);
  } else {
    m.hard(rod(0.985, 1.205, 0.0075, 0.0055, 5), m.metal).hard(facet(rod(1.2, 1.278, 0.0145, 0.001, 4)), m.edge); // 가늘고 긴 목과 모난 촉
    m.hard(ball(0.027, 0, 0, 0.975, 1, 1, 1.25, 7), COLLAR[3]); // 무게를 싣는 추
    for (const q of [-1, 1]) m.soft(sweep([[q * 0.014, 0, 0.93], [q * 0.03, -0.05, 0.905], [q * 0.026, -0.11, 0.9]], k => [0.012 * (1 - k * 0.5), 0.003], 4, 6, new THREE.Vector3(q, 0, 0)), color);
  }
  // 깃 둘: 하나는 진영 색으로 물들였다
  for (const q of [-1, 1]) m.soft(plate([[-0.345, 0.008], [-0.21, 0.008], [-0.236, 0.05], [-0.33, 0.044]], 0.004, 0.001).scale(1, q, 1), q > 0 ? color : t >= 3 ? '#efe6cf' : t === 2 ? HIDE : IVORY);
  if (marks) m.soft(new THREE.TorusGeometry(0.03, 0.0045, 4, 8).rotateY(Math.PI / 2).translate(0, -0.032, 0.075), CORD); // 손가락을 거는 던짐끈
}

/** 사슬 한 줄. 점은 [y, z]이고 고리를 번갈아 돌려 잇는다. */
function chain(m: Maker, pts: P2[], color: string): void {
  pts.forEach(([y, z], i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], tilt = Math.atan2(-(b[0] - a[0]), b[1] - a[1]);
    const ring = new THREE.TorusGeometry(0.016, 0.0052, 4, 8);
    if (i % 2) ring.rotateY(Math.PI / 2).scale(1, 1, 1.35); else ring.rotateX(Math.PI / 2).scale(1, 1, 1.35);
    m.hard(ring.rotateX(tilt).translate(0, y, z), color);
  });
}
/**
 * 도리깨: 자루 끝에 매단 추가 휘두르는 쪽(y-)으로 처져 있다. 나무는 끈으로 이은 짧은 몽둥이, 청동은 사슬 끝의 모난 추, 강철은 가시 돋친 쇠공.
 * hung이면 자루를 세워 등에 멨을 때의 모습이다: 추가 자루 끝에서 아래로 늘어져 자루 옆에 매달린다.
 */
function flail(m: Maker, color: string, hung: boolean): number {
  const t = m.tier;
  m.shaft(-0.34, 0.5, 0.0165, 0.3);
  const head = () => {
    if (t <= 1) {
      m.soft(strut([0, -0.03, 0.56], [0, -0.21, 0.84], 0.021, 0.026, 7), WOOD[0]).soft(ball(0.027, 0, -0.213, 0.845, 1, 1, 1, 6), WOOD[1]);
      for (const k of [0.25, 0.7]) m.soft(wrap(0, 0.026, 0.006).rotateX(Math.atan2(0.18, 0.28)).translate(0, -0.03 - 0.18 * k, 0.56 + 0.28 * k), CORD);
      m.soft(sweep([[0, 0.004, 0.49], [0, -0.004, 0.53], [0, -0.03, 0.565]], () => 0.007, 5, 6), CORD);
    } else {
      chain(m, [[-0.004, 0.535], [-0.022, 0.578], [-0.05, 0.62], [-0.084, 0.658]], t === 2 ? m.metal : '#8d979e');
      if (t === 2) { // 모를 죽인 청동 추와 네 군데의 돌기
        m.hard(rock(0.056, 0, -0.14, 0.725, 0.95, 1, 1.2, 0.3), m.metal);
        for (const [y, z] of [[-0.085, 0.725], [-0.195, 0.725], [-0.14, 0.655], [-0.14, 0.795]]) m.hard(ball(0.016, 0, y, z, 1, 1, 1, 5), m.edge);
        for (const q of [-1, 1]) m.hard(ball(0.016, q * 0.052, -0.14, 0.725, 1, 1, 1, 5), m.edge);
      } else { // 가시 돋친 쇠공
        m.hard(ball(0.05, 0, -0.142, 0.728, 1, 1, 1.05, 8), m.metal);
        const c = new THREE.Vector3(0, -0.142, 0.728), up = new THREE.Vector3(0, 1, 0);
        for (const d of [[0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0.1, -1], [1, 0, 0], [-1, 0, 0], [0.7, 0.7, 0.3], [-0.7, 0.7, 0.3], [0.7, -0.7, 0.3], [-0.7, -0.7, 0.3], [0.6, 0, -0.8], [-0.6, 0, -0.8]]) {
          const v = new THREE.Vector3(...(d as P3)).normalize();
          m.hard(facet(new THREE.ConeGeometry(0.013, 0.042, 4).translate(0, 0.065, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, v)).translate(c.x, c.y, c.z)), m.edge);
        }
      }
    }
  };
  // 등에 멘 자루는 왼쪽 위로 기울어 있으므로, 추는 자루 끝에서 등 쪽(y+)으로 조금 벌어져 곧게 아래로 늘어진다
  if (hung) m.k.at(0, 0.022, 0.512, () => m.k.at(0, 0, -0.512, head), HUNG); else head();
  if (t <= 1) m.soft(wrap(0.485, 0.02, 0.006), CORD).soft(wrap(0.465, 0.02, 0.006), CORD);
  else m.hard(turned([[0.47, 0.018], [0.478, 0.023], [0.505, 0.022], [0.515, 0.012]], 6), COLLAR[t]).soft(wrap(0.44, 0.02, 0.0065), color);
  return -0.26;
}
/** 등에 멘 도리깨의 추가 자루 끝을 축으로 돌아 늘어지는 각도 */
const HUNG = 2.98;

const HAND: Partial<Record<StyleId, [low: number, high: number]>> = { dagger: [1, 3], twin: [2, 3], longblade: [2, 3], javelin: [1, 3], flail: [1, 3] };
/** 이 파일이 만드는 종류인가 */
export const isHand = (style: StyleId): boolean => style in HAND;
/** 손에 쥐고 싸우는 새 종류 하나 */
export function handModel(style: StyleId, tier: number, grade: number, faction: FactionId): ToolModel {
  const [low, high] = HAND[style]!, m = new Maker(Math.min(high, Math.max(low, tier)), grade), color = FACTIONS[faction].color;
  let support: number | null = null;
  if (style === 'dagger') dagger(m, color);
  else if (style === 'twin') twin(m, color);
  else if (style === 'longblade') support = longblade(m, color);
  else if (style === 'javelin') javelin(m, color);
  else support = flail(m, color, false);
  const out: ToolModel = { geo: m.k.build(), support };
  if (style === 'flail') { const hung = new Maker(m.tier, grade); flail(hung, color, true); out.slack = hung.k.build(); }
  return out;
}

const spares = new Map<string, THREE.BufferGeometry>();
/** 등에 멘 여벌 투창. 손에 든 것과 같은 틀(자루는 z)이고 count 자루를 나란히 가죽 띠로 묶었다. 긴 무기를 메는 자리에 그대로 붙인다. */
export function sparesModel(tier: number, faction: FactionId, count = 2): THREE.BufferGeometry {
  const key = `${tier}|${faction}|${count}`, hit = spares.get(key);
  if (hit) return hit;
  const m = new Maker(Math.min(3, Math.max(1, tier)), 0), color = FACTIONS[faction].color;
  for (let i = 0; i < count; i++) m.k.at(0, (i - (count - 1) / 2) * 0.034, 0, () => javelin(m, color, false), 0, 0, i * 1.1);
  for (const z of [0.05, 0.62]) m.soft(new THREE.TorusGeometry(0.02, 0.0065, 4, 8).scale(1, 0.85 + count * 0.42, 1.8).translate(0, 0, z), '#6f4a33');
  const geo = m.k.build();
  spares.set(key, geo);
  return geo;
}
