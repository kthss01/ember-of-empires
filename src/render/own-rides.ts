import type { Vehicle } from '../sim/types';
import type { P3 } from './kit';
import { CANOE, CANOE_STAND, canoe } from './rides/canoe';
import { CHARIOT, chariot } from './rides/chariot';
import { puller } from './rides/puller';
import { tortoise } from './rides/tortoise';

// 문명마다 하나씩인 탈것: 거북 충차, 두 바퀴 전차, 줄당김 투석기, 통나무배. 앞은 z+.
// 모델은 rides/ 아래에 하나씩 있다. 여기는 그 넷을 모으고, 탄 사람이 서는 자리를 정한다.

export const OWN_RIDES = { chariot, tortoise, puller, canoe };
/** 땅에서 배를 메는 높이. 배의 밑이 머리 위(1.67)에 온다. */
export const CARRY = 1.62 + CANOE.draft;
/** 탄 사람이 서는 자리 [옆, 높이, 앞] */
export function ownSeat(v: Vehicle, id: number, afloat: boolean): P3 {
  const i = v.rider === id ? -1 : v.crew?.indexOf(id) ?? -1, side = i % 2 ? -1 : 1;
  if (v.type === 'chariot') return v.crew ? [i < 0 ? 0.25 : -0.25, CHARIOT.floor, -0.68] : [0, CHARIOT.floor, -0.66];
  if (v.type === 'tortoise') return i < 0 ? [-0.62, 0, -1.2] : i < 2 ? [side * 0.62, 0, -0.1] : [0.62, 0, -1.2];
  if (v.type === 'puller') return i < 0 ? [0.45, 0, -2.0] : [(i - 1) * 0.62, 0, 1.95];
  const z = [-1.3, 1.35, 0.1, -0.55][i + 1];
  return [0, afloat ? CANOE_STAND : 0, z];
}
