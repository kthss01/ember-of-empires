import * as THREE from 'three';
import type { Vehicle } from '../sim/types';
import { Kit, type P3 } from './kit';
import type { Model } from './engines';
import { CHARIOT, chariot } from './rides/chariot';
import { puller } from './rides/puller';
import { tortoise } from './rides/tortoise';

// 문명마다 하나씩인 탈것: 거북 충차, 두 바퀴 전차, 줄당김 투석기, 통나무배. 앞은 z+. 본모습은 rides/ 아래에 하나씩 있다. 여기 남은 것은 아직 임시 모습이다.

const make = (f: (k: Kit) => void) => { const k = new Kit(); f(k); return k.build().solid; };
const WOOD = '#9a6f42', DARK = '#6d4c30', PALE = '#c49a65', HIDE = '#a5805a';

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
  if (v.type === 'chariot') return v.crew ? [i < 0 ? 0.25 : -0.25, CHARIOT.floor, -0.68] : [0, CHARIOT.floor, -0.66];
  if (v.type === 'tortoise') return i < 0 ? [-0.62, 0, -1.2] : i < 2 ? [side * 0.62, 0, -0.1] : [0.62, 0, -1.2];
  if (v.type === 'puller') return i < 0 ? [0.45, 0, -2.0] : [(i - 1) * 0.62, 0, 1.95];
  const z = [-1.3, 1.35, 0.1, -0.55][i + 1];
  return [0, afloat ? 0.1 : 0, z];
}
