import * as THREE from 'three';
import { FACTIONS } from '../sim/config';
import type { FactionId, StyleId } from '../sim/types';
import { GLOW } from './rig';
import { ball, ease, facet, sweep, type P3 } from './sculpt';
import { BLUED, BORE, BRASS, CORD, GRADE, Maker, OLIVE, plate, RESIN, rock, rod, RUBBER, slab, STONE, strut, turned, WOOD, wrap, type ToolModel } from './toolKit';

// 쏘는 무기의 새 종류: 손총과 나팔총(큰길), 강선총과 권총(굴뚝), 산탄총, 자동 소총, 기관총, 저격총(번갯불), 쇠뇌와 돌팔매.
// 손아귀가 원점이고 총구는 +z 끝, 위는 y+다. 왼손은 (0, 0, support)를 받친다. 개머리 끝은 화승총과 같은 자리(z -0.4, 어깨 높이)에 둔다.
// 어느 것도 실제 총 하나를 그대로 옮기지 않았다. 표식도 얼룩무늬도 없고, 진영은 감아 둔 천의 색으로만 드러난다.

const UP = new THREE.Vector3(0, 1, 0), OUT = new THREE.Vector3(1, 0, 0), FWD = new THREE.Vector3(0, 0, 1);
const IRON = '#7d8790', BRONZE = '#c98a48', LAMINATE = '#7a6450', SHELL = '#b24a32', LEAD = '#6d737a', PAPER = '#d9c9a3', LENS = '#3f5273', HIDE = '#9b7350';
/** 탄창이 총에 꽂히는 자리(손잡이에서 +z 0.16, -y 0.1). hero.ts가 탄창 조각을 이 자리에 붙인다. */
export const WELL = { y: -0.1, z: 0.16 };

/** (y, z)를 지나는 축에 감은 납작한 띠. rx는 옆 반지름, ry는 위아래 반지름 */
const band = (z: number, y: number, rx: number, ry: number, thick = 0.006) => new THREE.TorusGeometry(ry, thick, 4, 10).scale(rx / ry, 1, 1).translate(0, y, z);
/** 옆(x)으로 누운 원통. 약실 뭉치, 탄통, 손잡이 꼭지에 쓴다. */
const across = (r: number, w: number, x: number, y: number, z: number, sides = 8) => new THREE.CylinderGeometry(r, r, w, sides).rotateZ(Math.PI / 2).translate(x, y, z);
/** 총열과 그 끝의 검은 구멍 */
function barrel(m: Maker, y: number, z0: number, z1: number, r0: number, r1: number, color: string, sides = 8): void {
  m.hard(rod(z0, z1, r0, r1, sides).translate(0, y, 0), color).soft(new THREE.CircleGeometry(r1 * 0.62, 6).translate(0, y, z1 + 0.0015), BORE);
}
/** 나무 개머리와 총몸. 길을 따라 [너비의 반, 높이의 반]이 변한다. */
const stock = (path: P3[], size: (t: number) => [number, number], steps = 16) => sweep(path, size, 7, steps, UP);
/** 화승을 문 용두와 그 밑의 판. 화승 끝은 불이 붙어 있다. */
function serpentine(m: Maker, z: number): void {
  m.hard(sweep([[0.023, 0.03, z + 0.02], [0.031, 0.076, z], [0.027, 0.071, z - 0.05]], () => 0.006, 5, 6), BRONZE).hard(slab(z - 0.02, z + 0.085, 0.004, 0.038, 0.012, 0.003).translate(0.022, 0, 0), BRONZE);
  m.k.add(ball(0.0075, 0.027, 0.071, z - 0.053, 1, 1, 1, 5), '#ff9a4a', 'root', GLOW);
}
/** 방아쇠울 */
const guard = (z0: number, z1: number, y: number, drop = 0.04) => sweep([[0, y, z0], [0, y - drop, z0 + 0.016], [0, y - drop - 0.004, z1 - 0.02], [0, y, z1]], () => 0.0045, 5, 8);
/** 진영 색 천을 넓게 감은 자리 */
const cloth = (m: Maker, color: string, z: number, y: number, rx: number, ry: number) => { m.soft(new THREE.TorusGeometry(ry, 0.0075, 4, 10).scale(rx / ry, 1, 2.6).translate(0, y, z), color); };

/** 손총: 짧고 굵은 여덟모 총열, 아래로 휘어 둥근 마구리로 끝나는 개머리, 총열 밑의 갈고리 */
function handgun(m: Maker, color: string): ToolModel['support'] {
  m.soft(stock([[0, -0.165, -0.165], [0, -0.1, -0.125], [0, -0.035, -0.065], [0, 0, 0], [0, 0.012, 0.16], [0, 0.014, 0.31]], t => [0.02 - t * 0.005, 0.034 - 0.014 * ease(t, 0.1, 0.6)]), WOOD[3]);
  m.hard(ball(0.037, 0, -0.178, -0.176, 0.85, 1, 1, 8), BRONZE);
  m.hard(facet(rod(-0.035, 0.5, 0.0205, 0.018, 8).translate(0, 0.04, 0)), IRON).hard(facet(turned([[0.5, 0.018], [0.515, 0.0255], [0.552, 0.027], [0.562, 0.021]], 8).translate(0, 0.04, 0)), '#6b7680');
  m.soft(new THREE.CircleGeometry(0.012, 6).translate(0, 0.04, 0.5635), BORE);
  m.hard(rod(-0.05, -0.03, 0.017, 0.0215, 8).translate(0, 0.04, 0), '#6b7680'); // 약실 마개
  m.hard(plate([[0.365, 0.024], [0.455, 0.024], [0.43, -0.052], [0.398, -0.046], [0.408, -0.004]], 0.014, 0.003), IRON); // 성벽에 걸치는 갈고리
  serpentine(m, 0.02);
  for (const z of [0.105, 0.27]) m.hard(band(z, 0.026, 0.025, 0.036, 0.005), BRONZE);
  cloth(m, color, 0.335, 0.04, 0.0225, 0.0225);
  m.mark(0.4, 0.04, 0.022);
  return 0.2;
}

/** 나팔총: 놋쇠 총열이 끝에서 나팔처럼 벌어진다. 개머리는 굵고 짧다. */
function scatter(m: Maker, color: string): ToolModel['support'] {
  m.soft(stock([[0, -0.08, -0.36], [0, -0.042, -0.19], [0, 0, 0], [0, 0.012, 0.2], [0, 0.014, 0.37]], t => [0.023 - t * 0.005, 0.056 - 0.034 * ease(t, 0, 0.45)], 14), WOOD[3]);
  m.hard(slab(-0.374, -0.358, -0.138, -0.024, 0.042, 0.004), BRONZE);
  m.hard(turned([[-0.055, 0.015], [-0.04, 0.0225], [0.3, 0.021], [0.42, 0.0235], [0.5, 0.033], [0.56, 0.049], [0.6, 0.066], [0.614, 0.07], [0.622, 0.066]], 10).translate(0, 0.042, 0), BRASS);
  m.soft(turned([[0.45, 0.012], [0.56, 0.04], [0.616, 0.063]], 10).translate(0, 0.042, 0), BORE); // 나팔 안쪽
  for (const [z, r] of [[0.02, 0.0245], [0.3, 0.0235], [0.44, 0.027]]) m.hard(wrap(z, r, 0.005).translate(0, 0.042, 0), '#a37c2e');
  serpentine(m, 0.03);
  m.hard(guard(0.05, 0.14, -0.004, 0.036), BRONZE);
  cloth(m, color, -0.13, -0.03, 0.023, 0.036);
  m.mark(0.36, 0.042, 0.026);
  return 0.28;
}

/** 강선총: 가늘고 긴 검푸른 총열, 뒤에서 여는 약실과 고리 지렛대, 끝에 세모 총검 */
function rifle(m: Maker, color: string): [number, [number, number]] {
  m.soft(stock([[0, -0.08, -0.4], [0, -0.052, -0.22], [0, -0.004, -0.02], [0, 0.004, 0.14], [0, 0.012, 0.4], [0, 0.016, 0.745]], t => [0.019 - t * 0.004, 0.054 - 0.034 * ease(t, 0, 0.36)], 18), WOOD[4]);
  m.hard(slab(-0.414, -0.398, -0.136, -0.024, 0.04, 0.004), BLUED);
  m.hard(plate([[0.04, 0.0], [0.2, 0.004], [0.215, 0.03], [0.2, 0.066], [0.05, 0.066], [0.03, 0.04]], 0.044, 0.006), BLUED); // 약실 뭉치
  m.hard(plate([[0.07, 0.066], [0.15, 0.066], [0.14, 0.084], [0.085, 0.09]], 0.026, 0.004), m.metal); // 위로 젖혀 여는 덮개
  m.hard(plate([[0.03, 0.05], [0.055, 0.052], [0.04, 0.1], [0.012, 0.094], [0.02, 0.07]], 0.011, 0.002).translate(-0.026, 0, 0), m.metal); // 공이치기
  barrel(m, 0.046, 0.2, 1.0, 0.0145, 0.0112, BLUED);
  m.hard(sweep([[0, 0.0, 0.05], [0, -0.044, 0.064], [0, -0.058, 0.115], [0, -0.034, 0.165], [0, 0.0, 0.158]], () => 0.005, 5, 10), m.metal); // 방아쇠울을 겸한 고리 지렛대
  for (const z of [0.42, 0.72]) m.hard(band(z, 0.03, 0.023, 0.036, 0.005), m.metal);
  m.hard(rod(0.74, 0.768, 0.021, 0.016, 6).translate(0, 0.02, 0), m.metal); // 앞 마구리
  m.hard(plate([[0.235, 0.058], [0.275, 0.058], [0.268, 0.084], [0.243, 0.084]], 0.014, 0.002), m.metal).hard(plate([[0.95, 0.054], [0.978, 0.054], [0.968, 0.072]], 0.007, 0.0015), m.metal); // 가늠자와 가늠쇠
  // 총검: 총구에 끼운 통과 그 아래로 비켜 뻗은 세모 날
  m.hard(rod(0.905, 0.985, 0.0165, 0.0165, 8).translate(0, 0.046, 0), m.edge).hard(strut([0, 0.036, 0.95], [0, 0.016, 0.995], 0.008, 0.009, 5), m.edge);
  m.hard(facet(rod(0.985, 1.27, 0.0125, 0.0018, 3).rotateZ(Math.PI).translate(0, 0.016, 0)), m.edge);
  cloth(m, color, -0.13, -0.03, 0.021, 0.034);
  m.mark(0.54, 0.03, 0.036);
  return [0.42, [0.046, 1.0]];
}

/** 권총: 여섯 발이 든 홈 파인 탄통과 굵은 여덟모 총열, 뒤로 휜 나무 손잡이. 한 손으로 쏜다. */
function pistol(m: Maker, color: string): ToolModel['support'] {
  const cy = 0.052, by = 0.07, r = 0.031;
  m.soft(plate([[0.014, 0.016], [-0.024, 0.04], [-0.05, -0.006], [-0.07, -0.06], [-0.098, -0.108], [-0.05, -0.136], [-0.024, -0.082], [-0.006, -0.036], [0.014, -0.012]], 0.04, 0.009), WOOD[4]);
  m.hard(plate([[-0.104, -0.106], [-0.05, -0.138], [-0.044, -0.148], [-0.108, -0.114]], 0.042, 0.003), BRASS); // 손잡이 밑의 놋쇠 마구리
  m.hard(plate([[-0.026, 0.034], [0.0, 0.0], [0.03, 0.002], [0.132, 0.026], [0.132, 0.1], [0.026, 0.1], [0.002, 0.08]], 0.024, 0.004), BLUED); // 총몸
  m.hard(rod(0.036, 0.102, r, r, 12).translate(0, cy, 0), m.metal).hard(rod(0.028, 0.036, r * 0.8, r * 0.8, 8).translate(0, cy, 0), BLUED);
  for (let i = 0; i < 6; i++) m.soft(new THREE.PlaneGeometry(0.04, 0.0105).rotateY(Math.PI / 2).translate(r * 0.972, 0, 0.078).rotateZ(Math.PI / 12 + (i * Math.PI) / 3).translate(0, cy, 0), BORE); // 탄통의 홈
  m.hard(facet(rod(0.13, 0.325, 0.0135, 0.0125, 8).translate(0, by, 0)), BLUED).soft(new THREE.CircleGeometry(0.0075, 6).translate(0, by, 0.3265), BORE);
  m.hard(rod(0.132, 0.25, 0.0075, 0.0075, 6).translate(0, by - 0.022, 0), m.metal); // 탄피를 밀어내는 막대
  m.hard(plate([[0.004, 0.078], [0.024, 0.094], [0.004, 0.118], [-0.026, 0.126], [-0.014, 0.102]], 0.012, 0.002), m.metal); // 공이치기
  m.hard(plate([[0.292, 0.08], [0.32, 0.08], [0.311, 0.1]], 0.006, 0.0015), m.metal);
  m.hard(guard(0.02, 0.104, 0.012, 0.04), BRASS);
  m.hard(new THREE.TorusGeometry(0.012, 0.004, 4, 8).rotateY(Math.PI / 2).translate(0, -0.15, -0.076), BRASS);
  m.soft(sweep([[0, -0.16, -0.076], [0.012, -0.2, -0.088], [0.004, -0.236, -0.07]], t => [0.009 * (1 - t * 0.4), 0.003], 4, 6, OUT), color); // 손잡이 고리에 맨 진영 색 술
  m.mark(0.19, by, 0.017);
  return null;
}

/** 산탄총: 굵은 총열과 그 밑의 탄 대롱, 앞뒤로 미는 골 진 덧손잡이, 총몸 옆에 꽂아 둔 붉은 탄 */
function shotgun(m: Maker, color: string): ToolModel['support'] {
  m.soft(stock([[0, -0.074, -0.4], [0, -0.048, -0.22], [0, -0.008, -0.05], [0, 0.004, 0.04]], t => [0.02 - t * 0.003, 0.054 - 0.03 * ease(t, 0, 0.7)], 12), LAMINATE);
  m.soft(slab(-0.428, -0.4, -0.13, -0.018, 0.04, 0.007), RUBBER);
  m.hard(plate([[0.02, -0.016], [0.24, -0.016], [0.24, 0.072], [0.0, 0.072], [-0.04, 0.046], [-0.02, 0.0]], 0.046, 0.006), m.metal);
  m.soft(slab(0.1, 0.185, 0.03, 0.06, 0.004, 0.001).translate(-0.0235, 0, 0), BORE).soft(slab(0.11, 0.2, -0.019, -0.013, 0.03, 0.001), BORE); // 탄피가 나오는 구멍과 탄을 넣는 구멍
  barrel(m, 0.054, 0.24, 0.8, 0.0145, 0.0138, m.metal);
  m.hard(rod(0.24, 0.67, 0.0125, 0.0125, 8).translate(0, 0.022, 0), BLUED).hard(turned([[0.67, 0.0125], [0.675, 0.015], [0.69, 0.015], [0.697, 0.009]], 8).translate(0, 0.022, 0), m.edge);
  m.hard(slab(0.632, 0.656, 0.006, 0.072, 0.034, 0.004), BLUED); // 총열과 대롱을 묶는 쇠
  const ribs: [number, number][] = [];
  for (let i = 0; i < 5; i++) ribs.push([0.3 + i * 0.038, 0.0225], [0.306 + i * 0.038, 0.0275], [0.326 + i * 0.038, 0.0275], [0.332 + i * 0.038, 0.0225]);
  m.soft(turned(ribs, 8).scale(1, 1.18, 1).translate(0, 0.024, 0), LAMINATE); // 덧손잡이
  m.hard(guard(0.03, 0.115, -0.014, 0.034), BLUED);
  m.soft(slab(0.04, 0.155, 0.012, 0.05, 0.006, 0.002).translate(0.026, 0, 0), RESIN);
  for (let i = 0; i < 4; i++) m.soft(new THREE.CylinderGeometry(0.0098, 0.0098, 0.046, 6).translate(0.034, 0.04, 0.056 + i * 0.027), SHELL).hard(new THREE.CylinderGeometry(0.0106, 0.0106, 0.014, 6).translate(0.034, 0.01, 0.056 + i * 0.027), BRASS);
  m.hard(ball(0.005, 0, 0.071, 0.785, 1, 1, 1, 5), BRASS);
  cloth(m, color, -0.3, -0.06, 0.022, 0.05);
  m.mark(0.545, 0.038, 0.036);
  return 0.39;
}

/** 자동 소총의 탄창: 앞으로 살짝 굽은 긴 상자 */
function autoMag(m: Maker): void {
  m.hard(plate([[0.118, 0.012], [0.202, 0.012], [0.212, -0.08], [0.24, -0.172], [0.176, -0.192], [0.146, -0.09]], 0.027, 0.004), '#69727b').hard(plate([[0.17, -0.186], [0.246, -0.166], [0.25, -0.18], [0.174, -0.202]], 0.032, 0.003), BLUED);
  for (const y of [-0.045, -0.1]) m.hard(slab(0.13 + (y < -0.06 ? 0.02 : 0.003), 0.208 + (y < -0.06 ? 0.016 : 0.002), y - 0.006, y + 0.006, 0.031, 0.002), BLUED); // 덧댄 띠
}
/** 자동 소총: 손잡이와 굽은 탄창, 뼈대만 남긴 개머리, 구멍 난 풀빛 덮개와 가늠쇠 귀 */
function auto(m: Maker, color: string, mag: boolean): ToolModel['support'] {
  m.hard(plate([[-0.1, 0.02], [-0.1, 0.078], [-0.07, 0.092], [0.22, 0.092], [0.27, 0.08], [0.27, 0.03], [0.225, 0.006], [0.105, 0.006], [0.1, 0.014], [-0.02, 0.014]], 0.04, 0.006), m.metal);
  m.soft(plate([[-0.034, 0.018], [0.028, 0.018], [0.018, -0.03], [-0.012, -0.114], [-0.06, -0.102], [-0.044, -0.04]], 0.032, 0.007), RESIN);
  m.hard(guard(0.026, 0.108, 0.01, 0.04), BLUED);
  if (mag) autoMag(m);
  m.soft(facet(rod(0.27, 0.53, 0.033, 0.028, 6).scale(0.8, 1, 1).translate(0, 0.058, 0)), OLIVE);
  for (let i = 0; i < 3; i++) m.soft(slab(0.305 + i * 0.07, 0.35 + i * 0.07, 0.05, 0.068, 0.054 - i * 0.003, 0.002), BORE); // 바람 구멍
  barrel(m, 0.058, 0.53, 0.69, 0.0098, 0.0098, BLUED);
  m.hard(turned([[0.685, 0.0098], [0.69, 0.0155], [0.737, 0.0155], [0.742, 0.011]], 8).translate(0, 0.058, 0), m.metal).soft(new THREE.CircleGeometry(0.0075, 6).translate(0, 0.058, 0.7435), BORE);
  for (const q of [-1, 1]) m.hard(plate([[0.583, 0.064], [0.622, 0.064], [0.612, 0.112], [0.594, 0.112]], 0.004, 0.001).translate(q * 0.009, 0, 0), m.metal); // 가늠쇠의 두 귀
  m.hard(plate([[-0.05, 0.09], [0.03, 0.09], [0.016, 0.114], [-0.036, 0.114]], 0.022, 0.004), m.metal).hard(slab(0.03, 0.2, 0.09, 0.099, 0.02, 0.003), BLUED); // 가늠자 집과 위의 레일
  m.soft(slab(0.07, 0.14, 0.052, 0.078, 0.004, 0.001).translate(-0.0205, 0, 0), BORE).hard(across(0.0065, 0.022, -0.03, 0.072, 0.17, 5), m.edge); // 탄피 구멍과 장전 손잡이
  // 뼈대만 남긴 개머리: 위아래 두 살과 어깨받이
  m.soft(plate([[-0.095, 0.086], [-0.37, 0.046], [-0.37, -0.1], [-0.34, -0.1], [-0.095, 0.018]], 0.03, 0.006, [[[-0.14, 0.056], [-0.33, 0.026], [-0.33, -0.056], [-0.14, 0.018]]]), RESIN);
  m.soft(slab(-0.394, -0.368, -0.106, 0.05, 0.038, 0.007), RUBBER).soft(plate([[-0.31, 0.05], [-0.17, 0.07], [-0.168, 0.09], [-0.31, 0.07]], 0.036, 0.006), OLIVE); // 어깨받이와 뺨받이
  cloth(m, color, 0.292, 0.058, 0.029, 0.036);
  m.mark(0.63, 0.058, 0.014);
  return 0.38;
}

/** 기관총의 받침다리가 총열에 물린 자리 [y, z] */
const PROP: [number, number] = [0.05, 0.72];
/** 기관총의 탄통: 총몸 밑에 매단 둥근 통 */
function drumMag(m: Maker): void {
  m.soft(across(0.082, 0.064, 0, -0.072, 0.165, 12), OLIVE);
  for (const q of [-1, 1]) m.hard(across(0.03, 0.01, q * 0.034, -0.072, 0.165, 6), m.edge).hard(across(0.058, 0.004, q * 0.0325, -0.072, 0.165, 12), BLUED);
  m.hard(slab(0.13, 0.2, -0.004, 0.012, 0.04, 0.003), BLUED); // 총몸에 물리는 턱
}
/** 기관총: 주름진 굵은 총열 덮개와 나팔 총구, 벌린 두 다리, 총몸 밑의 둥근 탄통, 위의 운반 손잡이 */
function machine(m: Maker, color: string, mag: boolean, legs: boolean): ToolModel['support'] {
  m.hard(plate([[-0.12, 0.016], [-0.12, 0.096], [-0.09, 0.11], [0.3, 0.11], [0.33, 0.092], [0.33, 0.022], [0.3, 0.01], [0.1, 0.01], [0.094, 0.016]], 0.052, 0.007), m.metal);
  m.soft(slab(0.04, 0.285, 0.108, 0.124, 0.042, 0.005), OLIVE).hard(plate([[-0.07, 0.11], [-0.03, 0.11], [-0.036, 0.138], [-0.064, 0.138]], 0.02, 0.003), BLUED); // 덮개와 가늠자
  m.soft(slab(0.06, 0.27, 0.062, 0.071, 0.056, 0.001), BORE).hard(slab(-0.1, 0.0, 0.03, 0.092, 0.058, 0.002), BLUED); // 장전 손잡이가 다니는 홈과 뒤쪽 덧판
  m.hard(across(0.008, 0.03, -0.036, 0.066, 0.22, 5), m.edge);
  m.soft(plate([[-0.034, 0.018], [0.028, 0.018], [0.018, -0.03], [-0.012, -0.114], [-0.06, -0.102], [-0.044, -0.04]], 0.034, 0.007), RESIN);
  m.hard(guard(0.026, 0.1, 0.012, 0.038), BLUED);
  if (mag) drumMag(m);
  const fins: [number, number][] = [[0.33, 0.02]];
  for (let i = 0; i < 5; i++) fins.push([0.338 + i * 0.064, 0.029], [0.372 + i * 0.064, 0.029], [0.377 + i * 0.064, 0.021], [0.397 + i * 0.064, 0.021]);
  m.hard(turned(fins, 7).translate(0, 0.06, 0), BLUED); // 식히는 주름
  barrel(m, 0.06, 0.65, 0.94, 0.0135, 0.0125, m.metal);
  m.hard(turned([[0.93, 0.0125], [0.94, 0.0165], [0.998, 0.027], [1.004, 0.0245]], 8).translate(0, 0.06, 0), BLUED).soft(turned([[0.945, 0.008], [1.0, 0.0225]], 8).translate(0, 0.06, 0), BORE);
  m.hard(rod(0.33, 0.7, 0.0095, 0.0085, 6).translate(0, 0.028, 0), m.metal); // 가스 대롱
  m.hard(sweep([[0, 0.086, 0.37], [0.016, 0.128, 0.4], [0.02, 0.14, 0.455], [0.016, 0.128, 0.51], [0, 0.086, 0.54]], () => 0.0065, 5, 10), BLUED).soft(rod(0.415, 0.495, 0.0125, 0.0125, 7).translate(0.02, 0.14, 0), LAMINATE); // 운반 손잡이
  // 받침다리: 총열에 물린 고리에서 두 다리가 아래 앞으로 벌어진다. 땅에 세운 다리는 따로 그린다(restModel).
  m.hard(rod(0.704, 0.738, 0.019, 0.019, 6).translate(0, 0.06, 0), BLUED);
  if (legs) {
    for (const q of [-1, 1]) m.hard(strut([q * 0.014, PROP[0], PROP[1]], [q * 0.15, -0.268, 0.8], 0.0075, 0.0062, 5), m.metal).hard(rock(0.014, q * 0.152, -0.274, 0.802, 1.3, 0.5, 1.9), BLUED);
    m.hard(strut([-0.063, -0.07, 0.75], [0.063, -0.07, 0.75], 0.0045, 0.0045, 5), BLUED);
  }
  m.soft(plate([[-0.12, 0.092], [-0.4, 0.072], [-0.43, 0.05], [-0.43, -0.088], [-0.4, -0.098], [-0.33, -0.032], [-0.2, 0.0], [-0.12, 0.018]], 0.038, 0.008), OLIVE);
  m.hard(slab(-0.444, -0.428, -0.094, 0.056, 0.042, 0.004), BLUED).hard(plate([[-0.444, 0.05], [-0.47, 0.09], [-0.436, 0.096], [-0.42, 0.064]], 0.03, 0.004), BLUED); // 어깨판과 위로 접은 어깨걸이
  cloth(m, color, -0.27, 0.012, 0.022, 0.05);
  m.mark(0.8, 0.06, 0.017);
  return 0.36;
}

/** 저격총의 탄창: 총몸 밑에 조금 나온 작은 상자 */
function sniperMag(m: Maker): void {
  m.hard(plate([[0.122, -0.004], [0.2, -0.004], [0.196, -0.068], [0.128, -0.074]], 0.028, 0.004), '#69727b');
}
/** 저격총: 아주 긴 총열과 끝의 제퇴기, 위에 얹은 큰 조준경, 뺨받이를 올린 개머리, 옆으로 나온 노리쇠 손잡이 */
function sniper(m: Maker, color: string, mag: boolean): ToolModel['support'] {
  m.soft(stock([[0, -0.074, -0.42], [0, -0.05, -0.25], [0, -0.012, -0.08], [0, 0, 0], [0, 0.008, 0.16], [0, 0.014, 0.4], [0, 0.018, 0.56]], t => [0.021 - t * 0.004, 0.056 - 0.034 * ease(t, 0, 0.4)], 18), LAMINATE);
  m.soft(slab(-0.448, -0.42, -0.134, -0.014, 0.042, 0.007), RUBBER).soft(plate([[-0.37, -0.03], [-0.17, -0.004], [-0.165, 0.03], [-0.36, 0.022]], 0.032, 0.007), RESIN); // 어깨받이와 올린 뺨받이
  m.hard(rod(-0.06, 0.205, 0.0215, 0.0215, 8).translate(0, 0.056, 0), BLUED).hard(rod(-0.095, -0.06, 0.013, 0.018, 6).translate(0, 0.056, 0), m.metal);
  m.hard(strut([-0.018, 0.056, -0.03], [-0.062, 0.03, -0.046], 0.0055, 0.0055, 5), m.edge).hard(ball(0.012, -0.066, 0.027, -0.047, 1, 1, 1, 6), m.edge); // 노리쇠 손잡이
  barrel(m, 0.056, 0.2, 0.975, 0.0138, 0.0098, BLUED);
  m.hard(facet(turned([[0.97, 0.0098], [0.977, 0.018], [1.045, 0.018], [1.051, 0.012]], 6).translate(0, 0.056, 0)), m.metal).soft(new THREE.CircleGeometry(0.008, 6).translate(0, 0.056, 1.0525), BORE);
  for (const z of [0.991, 1.019]) m.soft(slab(z, z + 0.016, 0.047, 0.065, 0.034, 0.002), BORE); // 옆으로 가스를 빼는 구멍
  // 조준경: 가운데 대롱과 앞뒤의 큰 눈, 위와 옆의 다이얼, 총몸에 물린 두 고리
  const sy = 0.122;
  m.hard(rod(0.0, 0.29, 0.014, 0.014, 8).translate(0, sy, 0), RESIN).hard(turned([[-0.062, 0.019], [-0.052, 0.0215], [0.0, 0.0215], [0.02, 0.014]], 8).translate(0, sy, 0), RESIN);
  m.hard(turned([[0.26, 0.014], [0.3, 0.0265], [0.372, 0.0285], [0.378, 0.0265]], 8).translate(0, sy, 0), RESIN);
  m.hard(new THREE.CircleGeometry(0.0255, 8).translate(0, sy, 0.3745), LENS).hard(new THREE.CircleGeometry(0.018, 8).rotateY(Math.PI).translate(0, sy, -0.0605), LENS);
  m.hard(new THREE.CylinderGeometry(0.0115, 0.0115, 0.022, 6).translate(0, sy + 0.022, 0.15), m.metal).hard(across(0.0115, 0.022, -0.023, sy, 0.15, 6), m.metal);
  for (const z of [0.05, 0.21]) m.hard(slab(z - 0.011, z + 0.011, 0.07, sy + 0.017, 0.022, 0.003), m.metal);
  if (mag) sniperMag(m);
  m.hard(guard(0.03, 0.112, -0.012, 0.034), BLUED);
  cloth(m, color, -0.14, -0.028, 0.022, 0.034);
  m.mark(0.68, 0.056, 0.015);
  return 0.4;
}

/**
 * 쇠뇌. 총처럼 쥔다: 오른손이 방아쇠 자리(원점)를 잡고 살은 +z로 나간다. 활대는 x로 가로놓이고 시위는 걸쇠에 걸려 있다.
 * set이 아니면 쏘고 난 모습이다: 시위가 풀려 활대 앞에 곧게 걸려 있다. bolt가 아니면 살을 메기지 않았다.
 */
function crossbow(m: Maker, tier: number, color: string, set: boolean, bolt: boolean): ToolModel['support'] {
  const steel = tier >= 3, span = steel ? 0.3 : 0.35, zb = steel ? 0.42 : 0.4, back = (steel ? 0.085 : 0.07) * (set ? 1 : 0.3), nut = 0.1, ty = 0.034;
  m.soft(stock([[0, -0.06, -0.33], [0, -0.03, -0.17], [0, 0, 0], [0, 0.008, 0.2], [0, 0.01, zb + 0.04]], t => [0.018 - t * 0.003, 0.034 - 0.014 * ease(t, 0, 0.5)], 14), WOOD[tier]);
  if (steel) m.soft(slab(0.02, zb - 0.03, 0.027, 0.033, 0.02, 0.002), '#e6dcc3').hard(slab(-0.345, -0.328, -0.1, -0.024, 0.036, 0.004), m.metal); // 살이 미끄러지는 뼈 판과 개머리 마구리
  // 활대: 건 시위에 당겨져 두 끝이 뒤로 휘어 있다
  const prod: P3[] = [[-span, ty - 0.012, zb - back], [-span * 0.62, ty - 0.008, zb - back * 0.3], [0, ty - 0.006, zb], [span * 0.62, ty - 0.008, zb - back * 0.3], [span, ty - 0.012, zb - back]];
  m[steel ? 'hard' : 'soft'](sweep(prod, t => [(steel ? 0.015 : 0.02) * (1 - 0.45 * Math.abs(t * 2 - 1)), (steel ? 0.006 : 0.0105) * (1 - 0.35 * Math.abs(t * 2 - 1))], 6, 14, FWD), steel ? m.metal : '#d9c9a3');
  if (steel) { m.hard(slab(zb - 0.026, zb + 0.026, ty - 0.03, ty + 0.018, 0.05, 0.004), '#7d8790'); m.hard(sweep([[-0.03, 0.004, zb + 0.02], [-0.034, 0.004, zb + 0.085], [0, 0.004, zb + 0.108], [0.034, 0.004, zb + 0.085], [0.03, 0.004, zb + 0.02]], () => 0.0055, 5, 10), '#7d8790'); } // 활대를 무는 쇠와 발걸이
  else for (const q of [-1, 1]) for (const d of [0.02, 0.036, 0.052]) m.soft(wrap(zb - 0.03 + d * q * 0.6 + 0.012, 0.024, 0.0055).scale(0.95, 1.15, 1).translate(0, 0.004, 0), CORD); // 활대를 묶은 끈
  if (set) for (const q of [-1, 1]) m.soft(strut([q * span, ty - 0.012, zb - back], [0, ty + 0.002, nut], 0.0034, 0.0034, 5), '#efe6cf'); // 걸쇠에 건 시위
  else m.soft(strut([-span, ty - 0.012, zb - back], [span, ty - 0.012, zb - back], 0.0034, 0.0034, 5), '#efe6cf');
  m.hard(across(0.014, 0.03, 0, ty - 0.004, nut, 6), steel ? m.metal : BRONZE); // 시위를 무는 걸쇠
  m.hard(steel ? sweep([[0, -0.012, 0.085], [0, -0.04, 0.06], [0, -0.052, -0.01], [0, -0.04, -0.07]], () => [0.006, 0.0045], 5, 8, UP) : sweep([[0, -0.012, 0.09], [0, -0.036, 0.03], [0, -0.048, -0.16]], () => [0.007, 0.0045], 5, 8, UP), steel ? m.metal : BRONZE); // 긴 방아쇠 지렛대
  // 메겨 둔 짧은 살
  if (bolt) m.soft(rod(nut + 0.004, zb + 0.07, 0.0058, 0.0058, 5).translate(0, ty + 0.006, 0), WOOD[1]).hard(facet(rod(zb + 0.07, zb + 0.125, 0.0105, 0.001, 4).translate(0, ty + 0.006, 0)), steel ? m.edge : BRONZE);
  if (bolt) for (const a of [0.5, -0.5]) m.soft(plate([[nut + 0.008, 0], [nut + 0.07, 0], [nut + 0.058, 0.018], [nut + 0.014, 0.02]], 0.003, 0.0008).rotateZ(a).translate(0, ty + 0.006, 0), steel ? color : HIDE);
  cloth(m, color, -0.11, -0.02, 0.02, 0.03);
  m.mark(0.2, 0.008, 0.026);
  return 0.26;
}

/** 돌팔매: 손에 쥔 두 가닥 끈과 돌을 담은 가죽 주머니. taut는 돌리는 동안 곧게 뻗은 모습, 아니면 손에서 늘어진 모습이다. stone이 아니면 돌이 떠난 빈 주머니다. */
function sling(m: Maker, color: string, taut: boolean, stone: boolean): void {
  const end: P3 = taut ? [0, -0.02, 0.6] : [0, -0.5, 0.075], dir = taut ? FWD : new THREE.Vector3(0, -1, 0);
  const way = (q: number): P3[] => taut ? [[q * 0.006, 0, 0.02], [q * 0.016, -0.014, 0.3], [q * 0.03, -0.02, 0.535]] : [[q * 0.006, -0.02, 0.02], [q * 0.012, -0.2, 0.085], [q * 0.03, -0.44, 0.078]];
  for (const q of [-1, 1]) m.soft(sweep(way(q), () => 0.0052, 5, 8), q < 0 ? CORD : '#c4ae82');
  m.soft(new THREE.TorusGeometry(0.02, 0.005, 4, 8).rotateY(Math.PI / 2).translate(0, -0.012, -0.03), CORD).soft(ball(0.009, 0.006, 0.004, -0.045, 1, 1, 1, 5), '#c4ae82'); // 손가락에 거는 고리와 놓는 쪽의 매듭
  const cup = ball(0.05, 0, 0, 0, 0.82, 0.42, 1.2, 8);
  cup.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(FWD, dir)).translate(end[0], end[1] + (taut ? 0 : -0.012), end[2]);
  m.soft(cup, HIDE);
  if (stone) m.soft(rock(0.034, end[0], end[1] + (taut ? 0.014 : -0.004), end[2] + (taut ? 0 : 0.016), 1, 0.85, 1.05, 0.6), STONE);
  m.soft(band(0.045, 0, 0.011, 0.011, 0.006), color);
  if (m.grade > 0) m.soft(ball(0.011, 0, -0.012, -0.062, 1, 1, 1.4, 5), GRADE[m.grade]);
}

/** 탄창이 있는 총의 탄창을 그리는 일 */
const MAGS: Partial<Record<StyleId, (m: Maker) => void>> = { auto: autoMag, machine: drumMag, sniper: sniperMag };
/** 한 알씩 넣는 총의 탄: [반지름, 길이, 몸 색, 머리가 쇠인가] */
function round(m: Maker, style: StyleId | undefined): void {
  if (style === 'shotgun') m.soft(rod(-0.016, 0.034, 0.0118, 0.0118, 7), SHELL).hard(rod(-0.034, -0.016, 0.0128, 0.0128, 7), BRASS);
  else if (style === 'crossbow') { // 쇠뇌의 짧은 살
    m.soft(rod(-0.21, 0.16, 0.0058, 0.0058, 5), WOOD[1]).hard(facet(rod(0.16, 0.215, 0.0105, 0.001, 4)), '#8d979e');
    for (const a of [0.5, -0.5]) m.soft(plate([[-0.205, 0], [-0.143, 0], [-0.155, 0.018], [-0.199, 0.02]], 0.003, 0.0008).rotateZ(a), HIDE);
  } else if (style === 'pistol' || style === 'rifle') { const l = style === 'rifle' ? 1.5 : 1; m.hard(turned([[-0.03 * l, 0.0088], [-0.026 * l, 0.0098], [0.008 * l, 0.0098], [0.012 * l, 0.0085]], 6), BRASS).hard(turned([[0.012 * l, 0.0085], [0.026 * l, 0.006], [0.034 * l, 0.001]], 6), LEAD); }
  else m.soft(turned([[-0.034, 0.002], [-0.026, 0.009], [0.02, 0.0095], [0.026, 0.004], [0.036, 0.007]], 6), PAPER).soft(wrap(0.026, 0.005, 0.003), CORD); // 화약을 싼 종이 대롱
}
const mags = new Map<string, THREE.BufferGeometry>();
/**
 * 총에서 빼고 끼우는 탄창, 또는 한 알씩 넣는 탄 한 알. 총과 같은 재질 묶음을 쓰고, 재질 하나로 그려도 된다.
 * 탄창은 WELL(손잡이에서 +z 0.16, -y 0.1)에 놓으면 총에 꽂힌 자리가 된다. 탄 한 알과 쇠뇌의 살은 제 가운데가 원점이고 +z를 본다.
 */
export function magazineModel(style?: StyleId): THREE.BufferGeometry {
  const key = style ?? '', hit = mags.get(key);
  if (hit) return hit;
  const m = new Maker(5, 0), draw = style && MAGS[style];
  if (draw) draw(m); else round(m, style);
  const geo = m.k.build();
  if (draw) geo.translate(0, -WELL.y, -WELL.z);
  mags.set(key, geo);
  return geo;
}

let rest: THREE.BufferGeometry | null = null;
/**
 * 기관총의 세운 받침다리. 총열의 고리(원점)에서 두 다리가 아래로 벌어져 내려가고 발은 y -1에 놓인다. 고리에서 땅까지의 높이만큼 y로 늘여 쓴다.
 * 다리는 가운데 마디에서 한 번 뽑아 늘인 모습이다. 총과 같은 재질 묶음을 쓴다.
 */
export function restModel(): THREE.BufferGeometry {
  if (rest) return rest;
  const m = new Maker(5, 0), at = (q: number, t: number): P3 => [q * (0.014 + 0.25 * t), -t, 0.1 * t];
  for (const q of [-1, 1]) {
    m.hard(strut(at(q, 0), at(q, 0.52), 0.0105, 0.0098, 6), m.metal).hard(strut(at(q, 0.5), at(q, 1), 0.0078, 0.007, 5), BLUED);
    m.hard(strut(at(q, 0.47), at(q, 0.53), 0.0135, 0.0135, 6), BLUED); // 뽑아 늘인 마디의 조임쇠
    m.hard(rock(0.017, q * 0.266, -1, 0.102, 1.3, 0.45, 1.9), BLUED);
  }
  m.hard(strut(at(-1, 0.3), at(1, 0.3), 0.005, 0.005, 5), BLUED);
  return (rest = m.k.build());
}

let bomb: THREE.BufferGeometry | null = null;
/** 손에 쥔 수류탄. 몸통 가운데가 손아귀(원점)이고 신관은 +z(엄지 쪽)를 본다. 날아가는 것(effects.ts)과 같은 풀빛이다. */
export function grenadeModel(): THREE.BufferGeometry {
  if (bomb) return bomb;
  const m = new Maker(5, 0), ribs: [number, number][] = [[-0.062, 0.012], [-0.056, 0.03]];
  for (let i = 0; i < 4; i++) ribs.push([-0.05 + i * 0.026, 0.041 + (i === 1 || i === 2 ? 0.004 : 0)], [-0.034 + i * 0.026, 0.041 + (i === 1 || i === 2 ? 0.004 : 0)], [-0.031 + i * 0.026, 0.036], [-0.027 + i * 0.026, 0.036]);
  ribs.push([0.05, 0.03], [0.056, 0.014]);
  m.soft(turned(ribs, 8), '#56614a'); // 가로 골이 진 몸통
  m.hard(turned([[0.054, 0.015], [0.066, 0.016], [0.07, 0.011], [0.094, 0.0105], [0.098, 0.007]], 6), '#8d979e'); // 신관
  m.hard(sweep([[0, 0.012, 0.09], [0, 0.03, 0.078], [0, 0.049, 0.03], [0, 0.05, -0.03]], () => [0.009, 0.003], 4, 8, UP), '#8d979e'); // 몸통을 따라 내려온 손잡이쇠
  m.hard(new THREE.TorusGeometry(0.015, 0.0035, 4, 8).translate(-0.022, 0, 0.088), '#c9a04a'); // 뽑는 고리
  return (bomb = m.k.build());
}

/** 이 파일이 만드는 종류와 그 단계. 쇠뇌는 단계에 따라 나무(2)와 강철(3)로 갈린다. */
const SHOOTERS: Partial<Record<StyleId, number>> = { handgun: 3, scatter: 3, rifle: 4, pistol: 4, shotgun: 5, auto: 5, machine: 5, sniper: 5, crossbow: 0, sling: 1 };
export const isShooter = (style: StyleId): boolean => style in SHOOTERS;
/** 쏘는 무기의 새 종류 하나. 탄창이 있는 총은 탄창을 뺀 모습(bare)도, 쇠뇌는 시위를 풀어 둔 모습(bare)과 시위만 건 모습(half)도, 돌팔매는 늘어뜨린 모습(slack)과 돌이 떠난 모습(bare)도, 기관총은 받침다리를 뺀 모습(prop)도 함께 준다. */
export function shooterModel(style: StyleId, tier: number, grade: number, faction: FactionId): ToolModel {
  const color = FACTIONS[faction].color;
  const build = (mag: boolean, taut: boolean, bolt = mag, legs = true): ToolModel => {
    const m = new Maker(SHOOTERS[style] || Math.min(3, Math.max(2, tier)), grade);
    let support: number | null = null, muzzle: [number, number] | undefined;
    if (style === 'handgun') support = handgun(m, color);
    else if (style === 'scatter') support = scatter(m, color);
    else if (style === 'rifle') [support, muzzle] = rifle(m, color);
    else if (style === 'pistol') support = pistol(m, color);
    else if (style === 'shotgun') support = shotgun(m, color);
    else if (style === 'auto') support = auto(m, color, mag);
    else if (style === 'machine') support = machine(m, color, mag, legs);
    else if (style === 'sniper') support = sniper(m, color, mag);
    else if (style === 'crossbow') support = crossbow(m, m.tier, color, mag, bolt);
    else sling(m, color, taut, mag);
    return { geo: m.k.build(), support, ...(muzzle && { muzzle }) };
  };
  const out = build(true, true);
  if (MAGS[style] || style === 'crossbow') out.bare = build(false, true).geo;
  if (style === 'crossbow') out.half = build(true, true, false).geo;
  if (style === 'machine') out.prop = { geo: build(true, true, true, false).geo, bare: build(false, true, false, false).geo, at: PROP };
  if (style === 'sling') { out.slack = build(true, false).geo; out.bare = build(false, true).geo; }
  return out;
}
