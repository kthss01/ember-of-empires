import * as THREE from 'three';
import type { Vehicle } from '../sim/types';
import { Kit, type P3 } from './kit';
import type { Model } from './engines';
import { horseBody, horseLegs } from './horse';

// 문명마다 하나씩인 탈것: 거북 충차, 두 바퀴 전차, 줄당김 투석기, 통나무배. 앞은 z+. 아직 임시 모습이라 모델 세션이 다시 만들 때까지 쓴다.

const make = (f: (k: Kit) => void) => { const k = new Kit(); f(k); return k.build().solid; };
const WOOD = '#9a6f42', DARK = '#6d4c30', PALE = '#c49a65', ROPE = '#c9b07a', BRONZE = '#b8823c', HIDE = '#a5805a', IRON = '#5a5f63', REED = '#c8b070';
const axle = (k: Kit, r: number, l: number, color: string, x: number, y: number, z: number, seg = 10) => k.add(new THREE.CylinderGeometry(r, r, l, seg).rotateZ(Math.PI / 2).translate(x, y, z), color);
const rod = (k: Kit, r0: number, r1: number, l: number, color: string, x: number, y: number, z: number, seg = 10) => k.add(new THREE.CylinderGeometry(r0, r1, l, seg).rotateX(Math.PI / 2).translate(x, y, z), color);
const spoked = (r: number, w: number, n: number) => make(k => {
  k.add(new THREE.TorusGeometry(r - 0.05, 0.05, 6, 20).scale(1, 1, w / 0.1).rotateY(Math.PI / 2), DARK); axle(k, 0.09, w + 0.16, BRONZE, 0, 0, 0, 8);
  for (let i = 0; i < n; i++) k.add(new THREE.BoxGeometry(w * 0.6, r * 1.9, 0.05).rotateX((i * Math.PI) / n), PALE);
});

/** 신왕국의 가벼운 전차: 살이 여섯인 바퀴 둘, 앞이 둥글고 뒤가 트인 몸, 말 두 마리 */
function chariot(cloth: string, trim: string): Model {
  const SIZE = 0.86, Z = 1.55;
  const body = make(k => {
    k.box(1.06, 0.07, 0.86, WOOD, 0, 0.5, -0.62); axle(k, 0.055, 1.62, DARK, 0, 0.5, -0.86);
    // 앞과 옆을 두르는 낮은 난간. 뒤는 트여 있다.
    const rail = (y: number): P3[] => Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * Math.PI; return [Math.cos(a) * 0.53, y - 0.16 * (1 - Math.sin(a)), -0.72 + Math.sin(a) * 0.55]; });
    for (const [y, r, c] of [[1.32, 0.05, DARK], [0.9, 0.035, PALE]] as const) { const p = rail(y); for (let i = 0; i < 8; i++) k.beam(p[i], p[i + 1], r, c); }
    for (let i = 0; i <= 8; i += 2) { const p = rail(1.32)[i]; k.beam([p[0], 0.54, p[2]], p, 0.04, DARK); }
    k.add(new THREE.CylinderGeometry(0.52, 0.52, 0.52, 14, 1, true, -1.15, 2.3).translate(0, 0.82, -0.7), cloth); k.add(new THREE.CylinderGeometry(0.53, 0.53, 0.06, 14, 1, true, -1.15, 2.3).translate(0, 1.05, -0.7), trim);
    // 화살통과 활집, 채와 멍에
    k.add(new THREE.CylinderGeometry(0.09, 0.07, 0.62, 8).rotateX(0.35).translate(0.58, 0.92, -0.62), BRONZE); for (const z of [-0.5, -0.44, -0.4]) k.add(new THREE.CylinderGeometry(0.012, 0.012, 0.2, 4).translate(0.58 + z * 0.05, 1.28, z), REED);
    k.beam([0, 0.52, -0.3], [0, 1.06, 1.5], 0.07, WOOD); k.beam([-0.66, 1.14, 1.72], [0.66, 1.14, 1.72], 0.07, DARK); for (const s of [-1, 1]) k.beam([s * 0.46, 1.3, 1.95], [s * 0.18, 1.32, -0.2], 0.018, DARK);
  });
  const horse = horseBody(cloth, trim, false), legs = horseLegs(), parts: Model['parts'] = { wheelL: { geo: spoked(0.5, 0.07, 3), at: [0.74, 0.5, -0.86] }, wheelR: { geo: spoked(0.5, 0.07, 3), at: [-0.74, 0.5, -0.86] } };
  for (const [n, x] of [['', 0.46], ['2', -0.46]] as const) {
    parts[`team${n}`] = { geo: horse.clone().scale(SIZE, SIZE, SIZE), at: [x, 0, Z] };
    for (const [name, p] of Object.entries(legs)) parts[name + n] = { geo: p.geo.clone().scale(SIZE, SIZE, SIZE), at: [x + p.at[0] * SIZE, p.at[1] * SIZE, Z + p.at[2] * SIZE] };
  }
  return { body, top: 2.8, parts };
}

/** 거북 지붕을 씌운 충차: 겹친 판이 옆까지 내려오고 숫양 머리가 앞으로 나온다. */
function tortoise(cloth: string, trim: string): Model {
  const body = make(k => {
    for (const s of [-1, 1]) {
      k.beam([s * 1.3, 0.45, -2.0], [s * 1.3, 0.45, 1.9], 0.18, WOOD); for (const z of [-1.8, 0, 1.75]) k.beam([s * 1.3, 0.45, z], [s * 1.05, 1.95, z], 0.15, DARK); k.beam([s * 1.05, 1.95, -2.0], [s * 1.05, 1.95, 1.95], 0.13, WOOD);
      // 지붕: 아래로 갈수록 가파르게 겹친 판 넷
      const slope: [number, number][] = [[0.0, 2.95], [0.55, 2.72], [1.08, 2.3], [1.5, 1.72], [1.72, 1.05]];
      for (let i = 0; i < 4; i++) { const [x0, y0] = slope[i], [x1, y1] = slope[i + 1], l = Math.sqrt((x1 - x0) ** 2 + (y0 - y1) ** 2) + 0.1; for (let j = 0; j < 7; j++) k.add(new THREE.BoxGeometry(l, 0.07, 0.6).rotateZ(-Math.atan2(y0 - y1, x1 - x0)).scale(s, 1, 1).translate(s * (x0 + x1) / 2, (y0 + y1) / 2 + 0.03 * (j % 2), -1.95 + j * 0.62), (i + j) % 2 ? HIDE : '#967250'); }
      k.box(0.05, 0.4, 1.1, cloth, s * 1.72, 1.12, -0.1); k.box(0.055, 0.06, 1.1, trim, s * 1.73, 1.4, -0.1);
    }
    k.beam([0, 2.98, -2.3], [0, 2.98, 2.1], 0.14, DARK); for (const z of [-1.8, 0, 1.75]) k.beam([-1.05, 1.95, z], [1.05, 1.95, z], 0.12, DARK);
    for (const z of [-1.9, 1.9]) k.beam([-1.3, 0.45, z], [1.3, 0.45, z], 0.14, WOOD);
  });
  const log = make(k => {
    rod(k, 0.2, 0.22, 3.6, WOOD, 0, 0, 0.1); for (const z of [-1.2, 0, 1.2]) rod(k, 0.25, 0.25, 0.12, BRONZE, 0, 0, z); rod(k, 0.2, 0.28, 0.42, BRONZE, 0, 0, 2.05);
    for (const s of [-1, 1]) k.add(new THREE.TorusGeometry(0.17, 0.055, 6, 12, 4.6).rotateY(Math.PI / 2).translate(s * 0.27, 0.05, 1.98), '#d8b26a');
    for (const z of [-1.2, 1.2]) for (const s of [-1, 1]) k.beam([s * 0.2, 0.1, z], [s * 0.3, 0.9, z], 0.04, ROPE);
  });
  const wheel = make(k => { axle(k, 0.44, 0.18, WOOD, 0, 0, 0, 14); axle(k, 0.46, 0.06, IRON, 0, 0, 0, 14); axle(k, 0.12, 0.28, IRON, 0, 0, 0, 8); k.box(0.2, 0.78, 0.08, DARK, 0, -0.39, 0); }), parts: Model['parts'] = { log: { geo: log, at: [0, 1.05, 0] } };
  for (const [n, x, z] of [['wheelL', 1.12, 1.25], ['wheelR', -1.12, 1.25], ['wheelBL', 1.12, -1.35], ['wheelBR', -1.12, -1.35]] as const) parts[n] = { geo: wheel, at: [x, 0.46, z] };
  return { body, top: 3.4, parts };
}

/** 사람이 줄을 당겨 던지는 투석기: 높은 기둥 둘, 긴 장대, 앞에 늘어진 줄 */
function puller(cloth: string, trim: string): Model {
  const TOP = 2.75, body = make(k => {
    for (const s of [-1, 1]) {
      k.beam([s * 0.85, 0.55, -1.9], [s * 0.85, 0.55, 1.5], 0.2, WOOD); k.beam([s * 0.85, 0.55, -1.2], [s * 0.5, TOP, 0], 0.14, DARK); k.beam([s * 0.85, 0.55, 1.2], [s * 0.5, TOP, 0], 0.14, DARK); k.beam([s * 0.72, 1.35, -0.72], [s * 0.72, 1.35, 0.72], 0.1, PALE);
      k.add(new THREE.CylinderGeometry(0.14, 0.14, 0.16, 10).rotateZ(Math.PI / 2).translate(s * 0.56, TOP, 0), BRONZE);
    }
    for (const z of [-1.75, 1.4]) k.beam([-0.85, 0.55, z], [0.85, 0.55, z], 0.16, WOOD); axle(k, 0.08, 1.2, IRON, 0, TOP, 0);
    for (const [x, y, z] of [[0.5, 0.78, -1.5], [0.12, 0.78, -1.55], [0.3, 1.02, -1.5]] as const) k.ball(0.18, '#8d8a80', x, y, z);
    k.box(0.9, 0.5, 0.05, cloth, 0, 0.86, 1.48).box(0.9, 0.06, 0.07, trim, 0, 1.0, 1.48);
  });
  const arm = make(k => {
    rod(k, 0.09, 0.05, 2.5, PALE, 0, 0, -1.2); rod(k, 0.1, 0.1, 0.9, PALE, 0, 0, 0.42); for (const z of [-1.6, -0.8, 0]) rod(k, 0.12, 0.12, 0.08, ROPE, 0, 0, z); k.beam([-0.4, 0, 0.84], [0.4, 0, 0.84], 0.09, DARK);
    k.add(new THREE.SphereGeometry(0.24, 8, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).translate(0, -0.12, -2.45), DARK);
  });
  const ropes = make(k => { for (const x of [-0.36, -0.12, 0.12, 0.36]) k.beam([x, 0, 0], [x * 1.7, -1.5, 0.45], 0.025, ROPE); });
  const stone = make(k => k.ball(0.2, '#8d8a80', 0, 0.02, -2.45));
  const wheel = make(k => { axle(k, 0.42, 0.16, WOOD, 0, 0, 0, 14); axle(k, 0.44, 0.06, IRON, 0, 0, 0, 14); axle(k, 0.11, 0.26, IRON, 0, 0, 0, 8); k.box(0.18, 0.74, 0.08, DARK, 0, -0.37, 0); });
  const parts: Model['parts'] = { arm: { geo: arm, at: [0, TOP, 0] }, stone: { geo: stone, at: [0, TOP, 0] }, ropes: { geo: ropes, at: [0, TOP, 0.84] } };
  for (const [n, x, z] of [['wheelL', 1.05, 1.0], ['wheelR', -1.05, 1.0], ['wheelBL', 1.05, -1.4], ['wheelBR', -1.05, -1.4]] as const) parts[n] = { geo: wheel, at: [x, 0.44, z] };
  return { body, top: 3.6, parts };
}

/** 호수 도시의 배: 바닥이 납작하고 앞뒤 머리가 네모나게 솟았다. */
function canoe(cloth: string, trim: string): Model {
  const body = make(k => {
    k.box(0.92, 0.08, 3.5, WOOD, 0, 0, 0);
    for (const s of [-1, 1]) {
      k.add(new THREE.BoxGeometry(0.08, 0.42, 3.6).rotateZ(-s * 0.18).translate(s * 0.5, 0.22, 0), PALE); k.beam([s * 0.55, 0.43, -1.85], [s * 0.55, 0.43, 1.85], 0.07, DARK);
      for (let i = 0; i < 5; i++) k.box(0.03, 0.16, 0.34, i % 2 ? trim : cloth, s * 0.575, 0.16, -1.2 + i * 0.6);
      // 옆판은 솟은 머리까지 이어진다.
      for (const e of [-1, 1]) k.add(new THREE.BoxGeometry(0.075, 0.3, 0.66).rotateX(-e * 0.2).translate(s * 0.5, 0.34, e * 2.06), PALE);
      k.add(new THREE.BoxGeometry(0.98, 0.09, 0.8).rotateX(-s * 0.55).translate(0, 0.2, s * 2.02), WOOD); k.box(0.98, 0.2, 0.12, DARK, 0, 0.38, s * 2.36); k.box(0.5, 0.1, 0.13, cloth, 0, 0.43, s * 2.365);
    }
    for (const z of [-1.1, 0.1, 1.2]) k.box(1.0, 0.05, 0.16, DARK, 0, 0.3, z);
  });
  const load = make(k => { k.crate(0, 0, 0.32, 0.36, PALE, 0.15); for (const [x, z] of [[-0.2, -0.2], [0.22, -0.15]] as const) k.ball(0.24, HIDE, x, 0.17, z, 0.85); });
  const paddle = make(k => { k.add(new THREE.CylinderGeometry(0.025, 0.025, 1.5, 6).translate(0, -0.1, 0), PALE); k.box(0.05, 0.5, 0.2, WOOD, 0, -1.2, 0); });
  return { body, top: 2.4, parts: { load: { geo: load, at: [0, 0.05, 0.62] }, paddle: { geo: paddle, at: [0.66, 0.95, -0.95] } } };
}

export const OWN_RIDES = { chariot, tortoise, puller, canoe };
/** 땅에서 배를 메는 높이 */
export const CARRY = 1.62;
/** 탄 사람이 서는 자리 [옆, 높이, 앞] */
export function ownSeat(v: Vehicle, id: number, afloat: boolean): P3 {
  const i = v.rider === id ? -1 : v.crew?.indexOf(id) ?? -1, side = i % 2 ? -1 : 1;
  if (v.type === 'chariot') return v.crew ? [i < 0 ? 0.25 : -0.25, 0.54, -0.68] : [0, 0.54, -0.66];
  if (v.type === 'tortoise') return i < 0 ? [-0.62, 0, -1.2] : i < 2 ? [side * 0.62, 0, -0.1] : [0.62, 0, -1.2];
  if (v.type === 'puller') return i < 0 ? [0.45, 0, -2.0] : [(i - 1) * 0.62, 0, 1.95];
  const z = [-1.3, 1.35, 0.1, -0.55][i + 1];
  return [0, afloat ? 0.1 : 0, z];
}
