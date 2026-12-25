import * as THREE from 'three';
import { FACTIONS } from '../sim/config';
import type { FactionId } from '../sim/types';
import { emblem } from './emblem';
import { blend, METAL, SkinKit, SOFT } from './rig';
import { ball, facet, sweep } from './sculpt';
import { BLUED, BOW, BRASS, GRADE, lip, Maker, OILED, OLIVE, plate, RESIN, rod, RUBBER, slab, strut, turned, WOOD, wrap, type ToolKind, type ToolModel } from './toolKit';

// 굴뚝(4단계)과 번갯불(5단계)의 검, 창, 싸움도끼, 큰메, 활과 방패.
// 굴뚝은 공장에서 찍어 낸 것이다: 검푸르게 입힌 쇠, 놋쇠 못, 선반으로 깎아 칠한 나무. 군도, 깃발 단 창, 곡괭이 등 달린 도끼, 양쪽이 같은 쇠메, 판 강철 활, 못 박은 철판 방패.
// 번갯불은 오늘의 재료다: 덧칠한 합금과 수지, 고무 손잡이. 짧은 칼, 속을 덜어 낸 합금 창, 야전삽, 문 부수는 망치, 도르래활, 들여다보는 창이 난 방탄 방패.
// 문명마다 따로 만든 모양은 없다. 진영은 술과 띠와 방패의 문양으로 드러난다. 손아귀가 원점이고 자루는 z+, 날은 y- 쪽을 본다.

type P2 = [number, number];
const UP = new THREE.Vector3(0, 1, 0), DOWN = new THREE.Vector3(0, -1, 0), OUT = new THREE.Vector3(1, 0, 0), GLASS = '#3f5273';
/** 손잡이에 감은 골: 가죽이나 고무 */
const grip = (m: Maker, z0: number, z1: number, r: number, color: string) => { const n = Math.round((z1 - z0) / 0.024); for (let i = 0; i < n; i++) m.soft(rod(z0 + (i * (z1 - z0)) / n + 0.002, z0 + ((i + 1) * (z1 - z0)) / n - 0.002, r, r, 7), i % 2 ? blend(color, '#8d8f8a', 0.18) : color); };
/** 못 머리 */
const rivet = (x: number, y: number, z: number, r = 0.008) => new THREE.OctahedronGeometry(r, 0).translate(x, y, z);

function blade(m: Maker, color: string): void {
  if (m.tier === 4) { // 군도: 바깥으로 불룩한 외날, 손등을 감싸는 놋쇠 활, 가죽 손잡이에 감은 놋쇠 줄
    m.soft(rod(-0.07, 0.074, 0.0138, 0.0128, 7), OILED);
    for (const z of [-0.045, -0.015, 0.015, 0.045]) m.hard(wrap(z, 0.0135, 0.0032), BRASS);
    m.hard(turned([[-0.098, 0.007], [-0.09, 0.019], [-0.07, 0.0175], [-0.066, 0.014]], 7), BRASS);
    m.hard(sweep([[0, -0.012, -0.088], [0, -0.064, -0.058], [0, -0.072, 0.02], [0, -0.04, 0.08]], () => [0.012, 0.0045], 6, 10, DOWN), BRASS); // 손등을 감싸는 활
    m.hard(plate([[0.07, -0.046], [0.09, -0.04], [0.09, 0.03], [0.07, 0.036]], 0.032, 0.005), BRASS).hard(ball(0.011, 0, 0.042, 0.078, 1, 1, 1, 5), BRASS);
    const cut: P2[] = [[0.092, -0.017], [0.25, -0.024], [0.45, -0.027], [0.6, -0.018], [0.7, 0.004], [0.748, 0.036]], back: P2[] = [[0.7, 0.027], [0.6, 0.012], [0.45, 0.004], [0.25, 0.006], [0.092, 0.013]];
    m.hard(plate([...cut, ...back], 0.013, 0.007), m.edge);
    m.hard(plate([...back.slice().reverse(), ...back.map(([z, y]): P2 => [z, y - 0.011])], 0.0155, 0.002), m.metal); // 등을 따라 낸 검푸른 골
    for (const q of [-1, 1]) m.soft(sweep([[q * 0.004, -0.07, -0.02], [q * 0.012, -0.12, -0.03], [q * 0.008, -0.165, -0.022]], t => [0.01 * (1 - t * 0.4), 0.003], 4, 6, OUT), color); // 칼자루에 맨 진영 색 술
  } else { // 짧은 칼: 검게 입힌 날에 밝게 간 날 끝, 등에는 톱니, 골이 진 고무 손잡이
    m.soft(turned([[-0.086, 0.012], [-0.078, 0.0195], [-0.05, 0.0165], [-0.025, 0.019], [0, 0.0165], [0.025, 0.019], [0.05, 0.0165], [0.066, 0.0205]], 7).scale(0.82, 1.08, 1), RUBBER);
    m.hard(rod(-0.102, -0.085, 0.008, 0.0125, 6), BLUED).hard(plate([[0.064, -0.038], [0.08, -0.031], [0.08, 0.027], [0.064, 0.032]], 0.024, 0.004), BLUED);
    const cut: P2[] = [[0.082, -0.024], [0.3, -0.027], [0.43, -0.02], [0.5, -0.004], [0.53, 0.013]];
    m.hard(plate([...cut, [0.47, 0.015], [0.41, 0.026], [0.3, 0.027], [0.082, 0.024]], 0.014, 0.007), m.metal).hard(plate(lip(cut, 0.014), 0.008, 0.002), m.edge);
    for (let i = 0; i < 4; i++) m.hard(plate([[0.115 + i * 0.034, 0.022], [0.13 + i * 0.034, 0.036], [0.147 + i * 0.034, 0.022]], 0.012, 0.002), m.metal); // 등의 톱니
    m.soft(sweep([[0, -0.004, -0.098], [0.012, -0.05, -0.115], [0, -0.09, -0.1], [-0.012, -0.05, -0.088], [0, -0.006, -0.094]], () => 0.0048, 5, 10), color); // 자루 끝에 꿴 진영 색 끈
  }
  m.mark(0.104, 0, 0.0175);
}

function spear(m: Maker, color: string): number {
  m.haft(-0.72, 1.12, 0.014, 0.88);
  grip(m, 0.4, 0.52, 0.0178, m.tier === 4 ? OILED : RUBBER);
  if (m.tier === 4) { // 담금 창: 네모지게 벼린 길고 좁은 촉, 그 밑의 둥근 턱과 제비꼬리 깃발
    m.hard(turned([[1.05, 0.0185], [1.1, 0.02], [1.165, 0.013]], 6), BLUED).hard(turned([[1.118, 0.014], [1.125, 0.031], [1.136, 0.031], [1.143, 0.014]], 8), m.metal);
    m.hard(plate([[1.15, -0.012], [1.225, -0.027], [1.505, 0], [1.225, 0.027], [1.15, 0.012]], 0.021, 0.009), m.edge).hard(rod(1.16, 1.43, 0.0085, 0.004, 4), m.metal);
    m.soft(plate([[1.085, -0.014], [1.085, -0.152], [0.985, -0.114], [0.885, -0.152], [0.885, -0.014]], 0.005, 0.0012), color).soft(slab(0.887, 1.083, -0.05, -0.036, 0.0064, 0.001), '#f1e4c4'); // 깃발과 그 흰 줄
    m.hard(rod(-0.81, -0.73, 0.002, 0.0125, 5), m.metal); // 땅에 꽂는 물미
  } else { // 합금 창: 속을 덜어 낸 넓은 합금 촉, 검은 죔쇠, 자루 끝의 추
    m.hard(turned([[1.03, 0.017], [1.04, 0.022], [1.1, 0.022], [1.125, 0.014]], 7), BLUED);
    m.hard(plate([[1.1, -0.012], [1.17, -0.042], [1.3, -0.035], [1.485, 0], [1.3, 0.035], [1.17, 0.042], [1.1, 0.012]], 0.015, 0.006, [[[1.19, -0.013], [1.3, -0.011], [1.365, 0], [1.3, 0.011], [1.19, 0.013]]]), m.edge);
    m.soft(rod(0.985, 1.025, 0.0178, 0.0178, 7), color);
    m.hard(turned([[-0.752, 0.008], [-0.742, 0.021], [-0.712, 0.021], [-0.706, 0.016]], 7), BLUED);
  }
  return 0.46;
}

function cleaver(m: Maker, color: string): number {
  if (m.tier === 4) { // 담금 도끼: 끝이 휜 자루, 검푸른 쐐기 머리에 밝게 간 날, 뒤에는 곡괭이 부리
    m.soft(sweep([[0, -0.034, -0.365], [0, -0.008, -0.28], [0, 0, -0.1], [0, 0, 0.3], [0, 0, 0.8]], t => [0.0128, 0.0205 - 0.004 * t], 7, 14, UP), WOOD[4]).soft(ball(0.022, 0, -0.038, -0.372, 0.75, 1.15, 1, 6), WOOD[4]);
    grip(m, -0.058, 0.062, 0.0216, OILED);
    m.hard(plate([[0.6, 0.034], [0.76, 0.034], [0.775, -0.04], [0.832, -0.2], [0.806, -0.246], [0.665, -0.256], [0.584, -0.216], [0.6, -0.06]], 0.038, 0.016), BLUED);
    m.hard(plate([[0.832, -0.2], [0.806, -0.246], [0.665, -0.256], [0.584, -0.216], [0.602, -0.188], [0.672, -0.224], [0.794, -0.214], [0.816, -0.186]], 0.021, 0.003), m.edge);
    m.hard(plate([[0.638, 0.034], [0.722, 0.034], [0.704, 0.112], [0.672, 0.176]], 0.024, 0.007), m.metal); // 곡괭이 부리
    m.hard(slab(0.41, 0.6, -0.009, 0.009, 0.033, 0.002), BLUED); // 자루에 덧댄 쇠
    for (const z of [0.44, 0.52]) for (const q of [-1, 1]) m.hard(rivet(q * 0.0165, 0, z, 0.007), BRASS);
    m.soft(wrap(0.37, 0.0165, 0.0065), color);
    m.mark(0.3, 0, 0.0165);
    return -0.26;
  }
  // 야전삽: 풀빛으로 칠한 뾰족한 삽날의 한쪽 가장자리를 갈았고 반대쪽은 톱니다. 자루 끝에는 세모 손잡이
  m.haft(-0.3, 0.5, 0.0155, 0.26);
  m.soft(plate([[-0.3, -0.013], [-0.3, 0.013], [-0.4, 0.062], [-0.428, 0.062], [-0.428, -0.062], [-0.4, -0.062]], 0.026, 0.005, [[[-0.338, 0], [-0.402, 0.035], [-0.402, -0.035]]]), RESIN);
  m.hard(turned([[0.41, 0.0165], [0.43, 0.0225], [0.5, 0.0205], [0.52, 0.012]], 7), BLUED).hard(new THREE.CylinderGeometry(0.014, 0.014, 0.058, 6).rotateZ(Math.PI / 2).translate(0, 0, 0.462), BLUED);
  const cut: P2[] = [[0.47, -0.022], [0.525, -0.086], [0.565, -0.097], [0.72, -0.086], [0.832, 0]];
  m.soft(plate([...cut, [0.72, 0.086], [0.565, 0.097], [0.525, 0.086], [0.47, 0.022]], 0.013, 0.008), OLIVE).hard(plate(lip(cut, 0.02), 0.009, 0.002), m.edge);
  m.soft(rod(0.48, 0.75, 0.0125, 0.004, 5), '#525943');
  for (let i = 0; i < 4; i++) m.hard(plate([[0.57 + i * 0.036, 0.09 - i * 0.003], [0.586 + i * 0.036, 0.107 - i * 0.004], [0.604 + i * 0.036, 0.088 - i * 0.004]], 0.01, 0.002), m.metal); // 톱니
  m.soft(wrap(0.39, 0.0185, 0.0065), color);
  return -0.2;
}

function maul(m: Maker, color: string): number {
  m.haft(-0.4, m.tier === 4 ? 0.845 : 0.8, 0.019, 0.4);
  const head = (pts: [number, number][], sides: number) => facet(new THREE.LatheGeometry(pts.map(([y, r]) => new THREE.Vector2(r, y)), sides).translate(0, 0, 0.74));
  if (m.tier === 4) { // 담금 메: 양쪽이 같은 여덟모 쇠머리. 가운데는 잘록하고 때리는 두 면은 닳아 밝다
    m.hard(head([[-0.162, 0.05], [-0.152, 0.071], [-0.09, 0.073], [-0.05, 0.06], [0.05, 0.06], [0.09, 0.073], [0.152, 0.071], [0.162, 0.05]], 8), BLUED);
    for (const q of [-1, 1]) m.hard(head([[q * 0.128, 0.0745], [q * 0.153, 0.0735]], 8), m.edge).hard(new THREE.CircleGeometry(0.05, 8).rotateX(-q * Math.PI / 2).translate(0, q * 0.1625, 0.74), m.edge);
    m.hard(slab(0.555, 0.69, -0.011, 0.011, 0.047, 0.002), BLUED);
    for (const z of [0.585, 0.65]) for (const q of [-1, 1]) m.hard(rivet(q * 0.0235, 0, z), BRASS);
    m.soft(wrap(0.5, 0.0215, 0.0065), color);
  } else { // 문 부수는 망치: 한쪽은 넓적한 때리는 면, 반대쪽은 틈에 박는 쐐기. 머리에 진영 색 띠를 칠했다
    m.hard(plate([[0.655, -0.172], [0.825, -0.172], [0.835, -0.14], [0.835, -0.02], [0.8, 0.03], [0.772, 0.16], [0.745, 0.205], [0.718, 0.16], [0.69, 0.03], [0.65, -0.02], [0.645, -0.14]], 0.104, 0.014), m.metal);
    m.hard(facet(new THREE.BoxGeometry(0.084, 0.008, 0.156).translate(0, -0.1725, 0.74)), m.edge).hard(plate([[0.772, 0.16], [0.745, 0.205], [0.718, 0.16], [0.745, 0.15]], 0.106, 0.003), m.edge);
    m.soft(slab(0.652, 0.832, -0.11, -0.08, 0.1065, 0.002), color);
    grip(m, -0.37, -0.24, 0.0235, RUBBER);
    m.hard(new THREE.TorusGeometry(0.022, 0.005, 4, 8).rotateY(Math.PI / 2).translate(0, 0, -0.432), BLUED);
  }
  return -0.3;
}

/** 활은 왼손에 쥔다. 팔을 뻗으면 y-가 과녁 쪽이고 시위는 y+ 쪽의 두 끝(BOW)에 걸린다. */
function bow(m: Maker, color: string): void {
  if (m.tier === 4) { // 강철활: 얇은 판 강철 두 장을 나무 줌통에 놋쇠 못으로 박았다
    for (const q of [-1, 1]) {
      m.hard(sweep([[0, -0.014, q * 0.06], [0, 0.018, q * 0.3], [0, 0.09, q * 0.5], [0, BOW.tipY, q * BOW.tipZ]], t => [0.0185 - t * 0.0065, 0.0085 - t * 0.0035], 6, 12, UP), BLUED);
      m.hard(rod(q * (BOW.tipZ - 0.03), q * (BOW.tipZ + 0.008), 0.0085, 0.006, 5).translate(0, BOW.tipY, 0), BRASS);
      for (const z of [0.07, 0.105]) m.hard(rivet(0, -0.021, q * z, 0.0085), BRASS);
    }
    m.soft(plate([[-0.125, -0.016], [-0.05, -0.03], [0.05, -0.03], [0.125, -0.016], [0.11, 0.004], [0.04, 0.02], [-0.04, 0.02], [-0.11, 0.004]], 0.032, 0.008), WOOD[4]);
    m.soft(rod(-0.036, 0.036, 0.0215, 0.0215, 7).scale(0.86, 1.2, 1).translate(0, -0.004, 0), color);
  } else { // 도르래활: 속을 덜어 낸 합금 줌통, 짧고 굵은 수지 날개, 두 끝의 도르래, 앞으로 뻗은 흔들림막이
    m.hard(plate([[-0.3, -0.058], [-0.272, -0.088], [-0.1, -0.05], [-0.05, -0.024], [0.05, -0.024], [0.1, -0.05], [0.272, -0.088], [0.3, -0.058], [0.13, 0.002], [0.05, 0.02], [-0.05, 0.02], [-0.13, 0.002]], 0.024, 0.005,
      [[[-0.255, -0.062], [-0.135, -0.036], [-0.15, -0.016], [-0.262, -0.05]], [[0.255, -0.062], [0.262, -0.05], [0.15, -0.016], [0.135, -0.036]]]), m.edge);
    for (const q of [-1, 1]) {
      m.soft(sweep([[0, -0.07, q * 0.265], [0, -0.034, q * 0.42], [0, 0.066, q * 0.555], [0, 0.104, q * 0.59]], t => [0.019 - t * 0.004, 0.0088 - t * 0.0015], 6, 10, UP), RESIN);
      m.hard(new THREE.CylinderGeometry(0.043, 0.043, 0.011, 10).rotateZ(Math.PI / 2).translate(0, 0.1, q * 0.585), BLUED).hard(new THREE.CylinderGeometry(0.014, 0.014, 0.03, 6).rotateZ(Math.PI / 2).translate(0, 0.1, q * 0.585), m.edge);
      m.soft(rod(q * 0.052 - 0.01, q * 0.052 + 0.01, 0.0185, 0.0185, 7), color);
    }
    for (const x of [-0.012, 0.012]) m.soft(strut([x, 0.078, -0.555], [x, 0.078, 0.555], 0.003, 0.003, 5), '#34383c'); // 도르래를 잇는 줄
    m.soft(rod(-0.042, 0.042, 0.0185, 0.0185, 7).scale(0.86, 1.25, 1), RUBBER);
    m.hard(strut([0, -0.03, -0.095], [0, -0.27, -0.105], 0.008, 0.008, 6), BLUED).soft(ball(0.018, 0, -0.282, -0.106, 1, 1.5, 1, 6), RUBBER); // 흔들림막이
    m.hard(strut([0.012, -0.03, 0.095], [0.034, -0.066, 0.1], 0.0045, 0.0045, 5), BLUED).hard(new THREE.TorusGeometry(0.024, 0.0045, 4, 8).rotateX(Math.PI / 2).translate(0.036, -0.068, 0.126), BLUED); // 가늠 고리
  }
  if (m.grade > 0) m.soft(wrap(0.085, 0.022, 0.006), GRADE[m.grade]);
}

/** 굴뚝과 번갯불의 무기 하나. 이 파일에 없는 종류면 null */
export function lateModel(kind: ToolKind, tier: number, grade: number, faction: FactionId): ToolModel | null {
  if (tier < 4 || (kind !== 'blade' && kind !== 'spear' && kind !== 'cleaver' && kind !== 'maul' && kind !== 'bow')) return null;
  const m = new Maker(Math.min(5, tier), grade), color = FACTIONS[faction].color;
  let support: number | null = null;
  if (kind === 'blade') blade(m, color);
  else if (kind === 'spear') support = spear(m, color);
  else if (kind === 'cleaver') support = cleaver(m, color);
  else if (kind === 'maul') support = maul(m, color);
  else bow(m, color);
  return { geo: m.k.build(), support };
}

/**
 * 굴뚝과 번갯불의 방패. 왼팔 바깥에 붙고 x+가 바깥을 본다. 높이는 y, 너비는 z이고 아래팔은 z를 따라 지나간다.
 * 4단계는 못을 박은 철판에 내다보는 틈을 냈고, 5단계는 위쪽에 들여다보는 창이 난 키 큰 방탄 방패다. 둘 다 가운데에 문명의 문양을 칠했다.
 */
export function lateShield(tier: number, faction: FactionId): THREE.BufferGeometry {
  const k = new SkinKit(), color = FACTIONS[faction].color;
  const at = (r: number, cy: number) => (x: number, y: number) => new THREE.Vector3(0.0125, cy + y * r, -x * r);
  if (tier === 4) {
    const w = 0.25, h = 0.39, c = 0.06;
    k.add(plate([[-w, -h + c], [-w + c, -h], [w - c, -h], [w, -h + c], [w, h - c], [w - c, h], [-w + c, h], [-w, h - c]], 0.016, 0.006, [[[-0.095, 0.25], [0.095, 0.25], [0.095, 0.276], [-0.095, 0.276]]]), '#74808e', 'root', METAL);
    k.add(plate([[-0.17, -0.3], [0.17, -0.3], [0.17, 0.19], [-0.17, 0.19]], 0.006, 0.002).translate(0.007, 0, 0), color, 'root');
    k.add(emblem(faction, at(0.135, -0.055)), '#f1e4c4', 'root');
    for (const y of [-0.335, 0.215, 0.33]) k.add(plate([[-w + 0.02, y - 0.012], [w - 0.02, y - 0.012], [w - 0.02, y + 0.012], [-w + 0.02, y + 0.012]], 0.007, 0.002).translate(0.008, 0, 0), BLUED, 'root', METAL); // 덧댄 띠쇠
    for (const y of [-0.335, 0.215, 0.33]) for (const z of [-0.2, -0.07, 0.07, 0.2]) k.add(rivet(0.012, y, z, 0.011), BRASS, 'root', METAL);
    for (const q of [-1, 1]) for (const y of [-0.2, -0.06, 0.08]) k.add(rivet(0.009, y, q * 0.222, 0.011), BRASS, 'root', METAL);
  } else {
    const w = 0.26, lo = -0.52, hi = 0.4, c = 0.07, s = 0.03;
    const edge: P2[] = [[-w, lo + c], [-w + s, lo + s], [-w + c, lo], [w - c, lo], [w - s, lo + s], [w, lo + c], [w, hi - c], [w - s, hi - s], [w - c, hi], [-w + c, hi], [-w + s, hi - s], [-w, hi - c]];
    k.add(plate(edge, 0.022, 0.008), RESIN, 'root');
    k.add(plate(edge.map(([z, y]): P2 => [z * 1.03, (y + 0.06) * 1.02 - 0.06]), 0.012, 0.004).translate(-0.004, 0, 0), RUBBER, 'root'); // 가장자리의 고무 테
    k.add(plate([[-0.15, 0.2], [0.15, 0.2], [0.15, 0.31], [-0.15, 0.31]], 0.008, 0.003).translate(0.009, 0, 0), GLASS, 'root', METAL); // 들여다보는 창
    k.add(plate([[-0.17, 0.18], [0.17, 0.18], [0.17, 0.33], [-0.17, 0.33]], 0.006, 0.002, [[[-0.15, 0.2], [0.15, 0.2], [0.15, 0.31], [-0.15, 0.31]]]).translate(0.01, 0, 0), BLUED, 'root', METAL);
    k.add(plate([[-w + 0.02, 0.1], [w - 0.02, 0.1], [w - 0.02, 0.135], [-w + 0.02, 0.135]], 0.006, 0.002).translate(0.0095, 0, 0), color, 'root');
    k.add(emblem(faction, at(0.16, -0.19)), color, 'root');
    for (const q of [-1, 1]) for (const y of [-0.42, 0.02]) k.add(rivet(0.011, y, q * 0.2, 0.012), BLUED, 'root', METAL);
  }
  for (const z of [-0.07, 0.07]) k.add(new THREE.TorusGeometry(0.05, 0.008, 4, 8, Math.PI).rotateZ(Math.PI / 2).translate(-0.012, 0, z), '#6f4a33', 'root', SOFT); // 팔을 끼우는 끈
  return k.build();
}
