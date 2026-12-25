import { HEIGHT, SIZE } from '../../sim/config';
import { lookEra } from '../../sim/era';
import type { BuildingType, Era } from '../../sim/types';

// 건물의 크기를 읽는 한 곳. 모든 건물 모델은 여기서 얻은 w, d, h로 치수를 잡는다.
// 값은 규칙의 것이다(config.ts의 SIZE와 HEIGHT, docs/16-building.md 1절). 모습이 부딪히는 자리와 어긋나지 않게 표를 따로 두지 않는다.

/** 밑변 w × d(앞은 +z)와 다 지었을 때의 꼭대기 높이 h. round면 밑변이 지름 w인 원이다. */
export interface Size { w: number; d: number; h: number; round: boolean }

/** 건물의 밑변과 높이. 밑변은 시대와 등급이 올라도 그대로이고, 높이만 등급마다 10%쯤 자란다. 모습이 없는 새 시대는 앞 시대의 높이를 쓴다. */
export function sizeOf(type: BuildingType, era: Era, level = 1): Size {
  const { w, d, round } = SIZE[type], grow = 1.1 ** (Math.max(1, Math.min(3, Math.round(level))) - 1);
  return { w, d, h: Math.round(HEIGHT[type][lookEra(era)] * grow * 10) / 10, round: !!round };
}
