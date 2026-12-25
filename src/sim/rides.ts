import type { Cost, TechId, Vec2, VehicleType } from './types';
import { clamp } from './util';

// 탈것의 수치는 모두 여기 있다. 모는 규칙은 ride-move.ts, 고치기와 빼앗기와 짐은 ride-care.ts, 만들기와 치기는 vehicle.ts

export interface VehicleSpec { name: string; desc: string; cost: Cost; tech: TechId; at: 'stable' | 'siegeyard'; hp: number; speed: number; /** 제자리에서 겨눌 때 초당 도는 각도 (라디안) */ turn: number; radius: number; damage: number; cooldown: number; load: number; limit: number }
export const VEHICLES: Record<VehicleType, VehicleSpec> = {
  horse: { name: '말', desc: '빠르게 달리고, 달리며 부딪쳐 적을 넘어뜨립니다', cost: { food: 60, cloth: 6, gold: 25 }, tech: 'tame', at: 'stable', hp: 180, speed: 11.5, turn: 3.2, radius: 0.9, damage: 26, cooldown: 1.2, load: 0, limit: 2 },
  cart: { name: '짐수레', desc: '캔 자원을 200까지 싣고 다니며, 짓는 곳 앞에 세우면 자재를 내립니다', cost: { plank: 14, cloth: 4 }, tech: 'tame', at: 'stable', hp: 260, speed: 5.4, turn: 2, radius: 1.3, damage: 0, cooldown: 1, load: 200, limit: 2 },
  ram: { name: '충차', desc: '성벽과 건물을 빠르게 부숩니다. 안에 탄 사람은 다치지 않지만 옆과 뒤가 약합니다', cost: { plank: 24, bronze: 8, fiber: 20 }, tech: 'bronze', at: 'siegeyard', hp: 900, speed: 2.8, turn: 1.1, radius: 1.7, damage: 170, cooldown: 2.6, load: 0, limit: 2 },
  catapult: { name: '투석기', desc: '멀리 있는 건물과 뭉친 적을 때립니다. 앞의 막이판이 화살을 막아 줍니다', cost: { plank: 28, steel: 8, fiber: 30 }, tech: 'siegecraft', at: 'siegeyard', hp: 480, speed: 2.3, turn: 0.9, radius: 1.8, damage: 150, cooldown: 5, load: 0, limit: 2 },
};

/** 몸의 종류. 짐승은 거의 제자리에서 돌고, 바퀴는 나아가며 돌고, 미는 것은 느리게 돈다. */
export type Body = 'beast' | 'wheel' | 'push';
/** 무엇으로 되어 있는가. 맞은 것마다 아픈 정도가 다르다. */
export type Stuff = 'flesh' | 'timber';
export interface Ride {
  body: Body; stuff: Stuff; height: number;
  /** 빨라지는 힘과 멈추는 힘 (m/s²) */
  go: number; stop: number;
  /** 가장 작게 도는 반지름(m), 옆으로 버티는 힘(m/s²), 서 있을 때 도는 빠르기(라디안/초) */
  tight: number; grip: number; pivot: number;
  /** 핸들이 다 꺾이기까지의 빠르기 (1초에 이만큼) */
  helm: number;
  /** 뒤로 가는 빠르기의 비율 */
  back: number;
  /** 서로 부딪칠 때의 무게와, 나무와 바위에 걸리는 폭의 절반 */
  weight: number; girth: number;
  /** 탄 사람 대신 받는 피해의 비율: 앞에서 온 것, 그 밖. 1이면 탄 사람은 다치지 않는다. */
  cover: [number, number];
  /** 맞은 쪽의 배율: 앞, 옆, 뒤 */
  sides: [number, number, number];
  /** 짜 맞추는 데 드는 초 */
  build: number;
}
export const RIDES: Record<VehicleType, Ride> = {
  horse: { body: 'beast', stuff: 'flesh', height: 2.5, go: 6.5, stop: 9, tight: 0.6, grip: 14, pivot: 3.2, helm: 12, back: 0.15, weight: 5, girth: 0.45, cover: [0.45, 0.45], sides: [1, 1, 1], build: 0 },
  cart: { body: 'wheel', stuff: 'timber', height: 2.2, go: 3, stop: 6, tight: 2.2, grip: 8, pivot: 0.5, helm: 4, back: 0.4, weight: 6, girth: 0.7, cover: [0.3, 0.3], sides: [1, 1, 1], build: 6 },
  ram: { body: 'push', stuff: 'timber', height: 2.4, go: 1.2, stop: 3, tight: 2.4, grip: 6, pivot: 0.6, helm: 3, back: 0.5, weight: 14, girth: 0.8, cover: [1, 1], sides: [0.7, 1.1, 1.4], build: 12 },
  catapult: { body: 'push', stuff: 'timber', height: 2.6, go: 1, stop: 3, tight: 2.2, grip: 6, pivot: 0.7, helm: 3, back: 0.5, weight: 12, girth: 0.8, cover: [0.7, 0.3], sides: [1, 1, 1], build: 15 },
};

/** 땅마다 몸에 따라 더 곱하는 빠르기. 차례는 land.ts의 G와 같고, 바탕은 GROUNDS의 ride다. */
export const FOOTING: Record<Body, readonly number[]> = {
  //      들판 숲    바위  언덕 바닷가 길    다리  여울  물 벼랑
  beast: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  wheel: [1, 0.8, 0.82, 1, 0.85, 1.12, 1.12, 0.73, 1, 1],
  push: [1, 0.89, 0.88, 1, 0.9, 1.07, 1.07, 0.73, 1, 1],
};
/** 오르막에서 잃는 빠르기: 1m 가는 동안 1m 오르면 이만큼 */
export const CLIMB: Record<Body, number> = { beast: 0.7, wheel: 1.3, push: 1.6 };

/** 말: 숨이 찼을 때와 천천히 갈 때의 비율, 들이받기 시작하는 빠르기, 숨이 다하기까지와 다시 차기까지의 초 */
export const HORSE = { trot: 0.5, trample: 6.2, gallop: 18, rest: 12 };
/** 이보다 빠르게 박으면 다치고 흔들린다 (m/s). hurt는 넘친 1m/s마다 깎이는 체력의 비율 */
export const CRASH = { from: 5, hurt: 0.019 };
/** 체력이 이만큼 남으면 삐걱거리며 느려진다. */
export const LIMP = { under: 0.25, pace: 0.7 };
/** 빼앗기: 걸리는 초. 고치기: 만든 곳 곁과 들에서 1초에 낫는 비율, 맞고 나서 기다리는 초, 나무 하나로 고치는 체력 */
export const CARE = { seize: 3, yard: 0.04, field: 0.02, rest: 0.01, calm: 6, perWood: 12, reach: 1.7, /** 짐을 내리는 빠르기 */ unload: 80, site: 30 };

/** 무엇으로 맞았는가 */
export type Harm = 'cut' | 'stab' | 'chop' | 'blunt' | 'arrow' | 'bullet' | 'fire' | 'blast';
export const TOUGH: Record<Stuff, Record<Harm, number>> = {
  flesh: { cut: 1, stab: 1.4, chop: 1, blunt: 1.1, arrow: 1.1, bullet: 1.2, fire: 1.3, blast: 1.5 },
  timber: { cut: 0.9, stab: 0.5, chop: 1.4, blunt: 1.4, arrow: 0.2, bullet: 0.35, fire: 2, blast: 1.5 },
};
/** from에서 온 것이 앞(1)인가 뒤(-1)인가 */
export function facingOf(v: { pos: Vec2; facing: number }, from: Vec2): number {
  const dx = from.x - v.pos.x, dz = from.z - v.pos.z, d = Math.sqrt(dx * dx + dz * dz);
  return d < 0.05 ? 0 : clamp((dx * Math.sin(v.facing) + dz * Math.cos(v.facing)) / d, -1, 1);
}
/** 앞뒤 45도 안쪽이면 앞이나 뒤, 그 사이는 옆 */
export const sidePower = (type: VehicleType, front: number): number => RIDES[type].sides[front > 0.7 ? 0 : front < -0.7 ? 2 : 1];
export const coverOf = (type: VehicleType, front: number): number => RIDES[type].cover[front > 0.4 ? 0 : 1];
