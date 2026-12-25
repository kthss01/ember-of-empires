import type { Cost, FactionId, Good, TechId, Vec2, VehicleType } from './types';
import { clamp } from './util';

// 탈것의 수치는 모두 여기 있다. 모는 규칙은 ride-move.ts, 고치기와 빼앗기와 짐은 ride-care.ts, 만들기와 치기는 vehicle.ts

export interface VehicleSpec { name: string; desc: string; cost: Cost; tech: TechId; at: 'stable' | 'siegeyard'; hp: number; speed: number; /** 제자리에서 겨눌 때 초당 도는 각도 (라디안) */ turn: number; radius: number; damage: number; cooldown: number; load: number; limit: number }
export const VEHICLES: Record<VehicleType, VehicleSpec> = {
  horse: { name: '말', desc: '빠르게 달리고, 달리며 부딪쳐 적을 넘어뜨립니다', cost: { food: 60, cloth: 6, gold: 25 }, tech: 'tame', at: 'stable', hp: 180, speed: 11.5, turn: 3.2, radius: 0.9, damage: 26, cooldown: 1.2, load: 0, limit: 2 },
  cart: { name: '짐수레', desc: '캔 자원을 200까지 싣고 다니며, 짓는 곳 앞에 세우면 자재를 내립니다', cost: { plank: 14, cloth: 4 }, tech: 'tame', at: 'stable', hp: 260, speed: 5.4, turn: 2, radius: 1.3, damage: 0, cooldown: 1, load: 200, limit: 2 },
  ram: { name: '충차', desc: '성벽과 건물을 빠르게 부숩니다. 안에 탄 사람은 다치지 않지만 옆과 뒤가 약합니다', cost: { plank: 24, bronze: 8, fiber: 20 }, tech: 'bronze', at: 'siegeyard', hp: 900, speed: 2.8, turn: 1.1, radius: 1.7, damage: 170, cooldown: 2.6, load: 0, limit: 2 },
  catapult: { name: '투석기', desc: '멀리 있는 건물과 뭉친 적을 때립니다. 앞의 막이판이 화살을 막아 줍니다', cost: { plank: 28, steel: 8, fiber: 30 }, tech: 'siegecraft', at: 'siegeyard', hp: 480, speed: 2.3, turn: 0.9, radius: 1.8, damage: 150, cooldown: 5, load: 0, limit: 2 },
  cannon: { name: '끄는 대포', desc: '쇠공으로 멀리 있는 성벽을 허뭅니다. 밀면 느리니 말이나 차에 걸어 끄세요', cost: { steel: 24, parts: 10, powder: 8 }, tech: 'ordnance', at: 'siegeyard', hp: 420, speed: 1.8, turn: 0.6, radius: 1.5, damage: 190, cooldown: 6, load: 0, limit: 2 },
  steamer: { name: '증기차', desc: '석탄을 때며 짐 300과 사람 넷을 더 싣고, 대포를 끕니다', cost: { steel: 20, parts: 14, plank: 16 }, tech: 'rail', at: 'stable', hp: 700, speed: 6.5, turn: 1, radius: 1.8, damage: 0, cooldown: 1, load: 300, limit: 2 },
  truck: { name: '트럭', desc: '사람 넷과 짐 250을 싣고 빠르게 달립니다. 짐칸에서 활과 총을 쏠 수 있습니다', cost: { steel: 24, parts: 20, cloth: 8 }, tech: 'drilling', at: 'stable', hp: 600, speed: 13, turn: 1, radius: 1.7, damage: 0, cooldown: 1, load: 250, limit: 2 },
  armoured: { name: '장갑차', desc: '잇달아 쏘는 총탑을 얹었습니다. 사람에게 강하고 건물에는 약합니다', cost: { steel: 36, parts: 24, circuit: 4, gold: 80 }, tech: 'autofire', at: 'siegeyard', hp: 900, speed: 10, turn: 1, radius: 1.8, damage: 9, cooldown: 1 / 6, load: 0, limit: 1 },
  tank: { name: '탱크', desc: '두꺼운 쇠와 도는 포탑으로 앞장섭니다. 뒤가 얇고 불과 수류탄에 궤도가 걸립니다', cost: { steel: 50, parts: 30, fuel: 20, gold: 120 }, tech: 'tracks', at: 'siegeyard', hp: 1800, speed: 7, turn: 0.8, radius: 2, damage: 160, cooldown: 5, load: 0, limit: 1 },
  chariot: { name: '두 바퀴 전차', desc: '달리면서 활을 쏩니다. 활잡이 하나를 더 태울 수 있습니다. 숲과 바위 땅에서 느립니다', cost: { food: 60, plank: 10, leather: 4, gold: 35 }, tech: 'tame', at: 'stable', hp: 240, speed: 10.5, turn: 2.4, radius: 1.1, damage: 20, cooldown: 1.2, load: 0, limit: 2 },
  tortoise: { name: '거북 충차', desc: '넓은 지붕이 곁과 뒤의 우리 편을 화살과 총알에서 가려 줍니다. 셋이 더 들어가 밀면 빨라집니다', cost: { plank: 30, bronze: 8, leather: 8 }, tech: 'bronze', at: 'siegeyard', hp: 1000, speed: 2.5, turn: 0.9, radius: 1.9, damage: 170, cooldown: 2.6, load: 0, limit: 2 },
  puller: { name: '줄당김 투석기', desc: '여럿이 줄을 당겨 던집니다. 혼자면 7초, 셋이 도우면 3초마다 던집니다', cost: { plank: 32, steel: 4, fiber: 50 }, tech: 'siegecraft', at: 'siegeyard', hp: 420, speed: 2.3, turn: 0.9, radius: 1.8, damage: 150, cooldown: 7, load: 0, limit: 2 },
  canoe: { name: '통나무배', desc: '강을 건넙니다. 짐 160과 셋을 더 태웁니다. 땅에서는 메고 가므로 느립니다', cost: { plank: 18, fiber: 16 }, tech: 'tame', at: 'stable', hp: 220, speed: 3.6, turn: 1.6, radius: 1.3, damage: 0, cooldown: 1, load: 160, limit: 2 },
};
/** 문명마다 하나씩, 모두가 쓰는 것 대신 갖는 탈것 [바탕, 고유]. 둘 다 고를 수는 없다. */
export const OWN: Record<FactionId, [VehicleType, VehicleType]> = { moru: ['ram', 'tortoise'], irang: ['horse', 'chariot'], seori: ['catapult', 'puller'], neoul: ['cart', 'canoe'] };
/** 이 문명이 type 자리에 만드는 것 */
export const rideFor = (faction: FactionId, type: VehicleType): VehicleType => (OWN[faction][0] === type ? OWN[faction][1] : type);
/** 고유 탈것이면 그 바탕. 하는 일이 같은 것끼리 묶어 볼 때 쓴다. */
export const baseOf = (type: VehicleType): VehicleType => { for (const f in OWN) if (OWN[f as FactionId][1] === type) return OWN[f as FactionId][0]; return type; };
/** 이 문명이 만들 수 있는 종류인가 */
export const makes = (faction: FactionId, type: VehicleType): boolean => rideFor(faction, type) === type && (baseOf(type) === type || OWN[faction][1] === type);
/** 거북 충차: 함께 미는 이 하나마다 빨라지는 빠르기, 지붕이 가려 주는 거리와 덜어 주는 피해 */
export const ROOF = { push: 0.24, near: 4.4, cut: 0.6 };
/** 줄당김 투석기: 당기는 이 하나마다 줄어드는 초 */
export const PULL = 1.3;
/** 통나무배: 물 위의 빠르기, 멈추는 힘, 내릴 수 있는 물가까지의 거리, 빈 배가 물가로 밀려오는 빠르기 */
export const BOAT = { speed: 8, stop: 1.6, bank: 2.6, drift: 1.2 };

/** 몸의 종류. 짐승은 거의 제자리에서 돌고, 바퀴는 나아가며 돌고, 미는 것은 느리게 돌고, 궤도는 제자리에서도 돈다. 배는 물에서 미끄러지고 땅에서는 메고 간다. */
export type Body = 'beast' | 'wheel' | 'push' | 'track' | 'boat';
/** 무엇으로 되어 있는가. 맞은 것마다 아픈 정도가 다르다. */
export type Stuff = 'flesh' | 'timber' | 'iron' | 'armour' | 'hull';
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
  /** 모는 사람 말고 더 탈 수 있는 사람 */
  seats: number;
  /** 밖이 트여 있어 앉은 채로 제 활과 총을 쓸 수 있는가 */
  open?: boolean;
  /** 달리는 동안 창고에서 빠지는 것과 1분에 드는 양. 떨어지면 기어간다. */
  burn?: [Good, number];
  /** 뒤에 대포를 걸었을 때의 빠르기 */
  pull?: number;
  /** 사람을 치기 시작하는 빠르기와, 가장 빠를 때의 피해 */
  crush?: [number, number];
}
export const RIDES: Record<VehicleType, Ride> = {
  horse: { body: 'beast', stuff: 'flesh', height: 2.5, go: 6.5, stop: 9, tight: 0.6, grip: 14, pivot: 3.2, helm: 12, back: 0.15, weight: 5, girth: 0.45, cover: [0.45, 0.45], sides: [1, 1, 1], build: 0, seats: 0, pull: 0.55 },
  cart: { body: 'wheel', stuff: 'timber', height: 2.2, go: 3, stop: 6, tight: 2.2, grip: 8, pivot: 0.5, helm: 4, back: 0.4, weight: 6, girth: 0.7, cover: [0.3, 0.3], sides: [1, 1, 1], build: 6, seats: 0 },
  ram: { body: 'push', stuff: 'timber', height: 2.4, go: 1.2, stop: 3, tight: 2.4, grip: 6, pivot: 0.6, helm: 3, back: 0.5, weight: 14, girth: 0.8, cover: [1, 1], sides: [0.7, 1.1, 1.4], build: 12, seats: 0 },
  catapult: { body: 'push', stuff: 'timber', height: 2.6, go: 1, stop: 3, tight: 2.2, grip: 6, pivot: 0.7, helm: 3, back: 0.5, weight: 12, girth: 0.8, cover: [0.7, 0.3], sides: [1, 1, 1], build: 15, seats: 0 },
  cannon: { body: 'push', stuff: 'iron', height: 1.6, go: 1, stop: 4, tight: 2, grip: 6, pivot: 0.5, helm: 3, back: 0.6, weight: 10, girth: 0.7, cover: [0.6, 0.1], sides: [1, 1, 1], build: 18, seats: 0 },
  steamer: { body: 'wheel', stuff: 'iron', height: 2.8, go: 1.6, stop: 3, tight: 4.5, grip: 5, pivot: 0.15, helm: 2, back: 0.4, weight: 20, girth: 0.95, cover: [0.5, 0.35], sides: [1, 1, 1.2], build: 20, seats: 4, open: true, burn: ['coal', 4], pull: 0.85, crush: [3.5, 30] },
  truck: { body: 'wheel', stuff: 'iron', height: 2.4, go: 4, stop: 7, tight: 5, grip: 8, pivot: 0.1, helm: 3, back: 0.4, weight: 16, girth: 0.9, cover: [0.6, 0.35], sides: [1, 1, 1], build: 18, seats: 4, open: true, burn: ['fuel', 3], pull: 0.8, crush: [5, 40] },
  armoured: { body: 'wheel', stuff: 'armour', height: 2.4, go: 3.2, stop: 6, tight: 4.5, grip: 7.5, pivot: 0.1, helm: 3, back: 0.5, weight: 22, girth: 0.95, cover: [1, 1], sides: [0.8, 1, 1.4], build: 25, seats: 3, burn: ['fuel', 4], crush: [4.5, 40] },
  tank: { body: 'track', stuff: 'hull', height: 2.5, go: 2, stop: 5, tight: 1, grip: 8, pivot: 0.8, helm: 5, back: 0.4, weight: 40, girth: 1.1, cover: [1, 1], sides: [0.7, 1, 2], build: 35, seats: 1, burn: ['fuel', 6], crush: [2, 60] },
  chariot: { body: 'beast', stuff: 'flesh', height: 2.4, go: 4.5, stop: 7, tight: 2.5, grip: 10, pivot: 1.6, helm: 6, back: 0.15, weight: 7, girth: 0.75, cover: [0.45, 0.3], sides: [1, 1, 1], build: 6, seats: 1, open: true, pull: 0.55 },
  tortoise: { body: 'push', stuff: 'timber', height: 2.4, go: 1, stop: 3, tight: 2.6, grip: 6, pivot: 0.5, helm: 3, back: 0.5, weight: 16, girth: 0.9, cover: [1, 1], sides: [0.7, 1.1, 1.4], build: 15, seats: 3 },
  puller: { body: 'push', stuff: 'timber', height: 2.6, go: 1, stop: 3, tight: 2.2, grip: 6, pivot: 0.7, helm: 3, back: 0.5, weight: 12, girth: 0.8, cover: [0.3, 0.3], sides: [1, 1, 1], build: 15, seats: 3 },
  canoe: { body: 'boat', stuff: 'timber', height: 1.8, go: 2.5, stop: 6, tight: 3, grip: 8, pivot: 1.6, helm: 4, back: 0.4, weight: 5, girth: 0.6, cover: [0.3, 0.3], sides: [1, 1, 1], build: 8, seats: 3, open: true },
};

/** 탈것에 얹은 포와 총 */
export interface Gun {
  /** 몸과 따로 도는가, 1초에 도는 각도 */
  turret: boolean; turn: number;
  /** 혼자 몰며 쏠 때 다시 쏘기까지의 배율 */
  solo: number;
  range: number; speed: number;
  /** 총구의 높이와, 가운데에서 앞으로 나온 길이 */
  high: number; ahead: number;
  /** 터지는 포탄인가, 터지는 넓이, 건물에 주는 배율, 화톳마루와 큰 건축에는 그 배율에 또 곱하는 값 */
  shell: boolean; splash: number; siege: number; hall: number;
  spread?: number;
  /** 잇달아 쏠 수 있는 발수, 다 식는 초, 달아오르면 쉬는 초 */
  heat?: { shots: number; cool: number; rest: number };
}
export const GUNS: Partial<Record<VehicleType, Gun>> = {
  cannon: { turret: false, turn: 0.6, solo: 1, range: 60, speed: 75, high: 1.1, ahead: 1.6, shell: true, splash: 1.6, siege: 1.5, hall: 1 },
  armoured: { turret: true, turn: 2.4, solo: 1.5, range: 40, speed: 150, high: 2, ahead: 1.3, shell: false, splash: 0, siege: 0.3, hall: 1, spread: 0.018, heat: { shots: 30, cool: 5, rest: 4 } },
  tank: { turret: true, turn: 1.1, solo: 1.5, range: 48, speed: 85, high: 1.9, ahead: 2.6, shell: true, splash: 3, siege: 1.5, hall: 1 },
};
/** 바퀴와 궤도가 불꽃병, 가시덫, 수류탄에 걸려 서는 초와, 풀린 뒤 다시 걸리지 않는 초 */
export const SNAG = { wheel: 4, track: 5, rest: 6 };
/** 대포를 걸 수 있는 거리, 떼고 나서 쏠 수 있기까지의 초 */
export const HITCH = { reach: 3, ready: 1.5 };

/** 땅마다 몸에 따라 더 곱하는 빠르기. 차례는 land.ts의 G와 같고, 바탕은 GROUNDS의 ride다. */
export const FOOTING: Record<Body, readonly number[]> = {
  //      들판 숲    바위  언덕 바닷가 길    다리  여울  물 벼랑
  beast: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
  wheel: [1, 0.8, 0.82, 1, 0.85, 1.12, 1.12, 0.73, 1, 1],
  push: [1, 0.89, 0.88, 1, 0.9, 1.07, 1.07, 0.73, 1, 1],
  track: [1, 1.29, 1.12, 1, 1.05, 0.94, 1.05, 1.18, 1, 1],
  boat: [1, 1.13, 0.88, 1, 1, 1, 1, 1, 1, 1],
};
/** 오르막에서 잃는 빠르기: 1m 가는 동안 1m 오르면 이만큼 */
export const CLIMB: Record<Body, number> = { beast: 0.7, wheel: 1.3, push: 1.6, track: 0.5, boat: 0.8 };

/** 말: 숨이 찼을 때와 천천히 갈 때의 비율, 들이받기 시작하는 빠르기, 숨이 다하기까지와 다시 차기까지의 초 */
export const HORSE = { trot: 0.5, trample: 6.2, gallop: 18, rest: 12 };
/** 이보다 빠르게 박으면 다치고 흔들린다 (m/s). hurt는 넘친 1m/s마다 깎이는 체력의 비율 */
export const CRASH = { from: 5, hurt: 0.019 };
/** 체력이 이만큼 남으면 삐걱거리며 느려진다. */
export const LIMP = { under: 0.25, pace: 0.7 };
/** 빼앗기: 걸리는 초. 고치기: 만든 곳 곁과 들에서 1초에 낫는 비율, 맞고 나서 기다리는 초, 나무나 강철 하나로 고치는 체력 */
export const CARE = { /** 곁을 지키는 우리 편 하나가 덜어 주는 맞붙은 피해(둘까지)와 그 거리 */ escort: 0.4, beside: 5, seize: 3, yard: 0.04, field: 0.02, rest: 0.01, calm: 6, perWood: 12, perSteel: 45, reach: 1.7, /** 짐을 내리는 빠르기 */ unload: 80, site: 30 };

/** 무엇으로 맞았는가 */
export type Harm = 'cut' | 'stab' | 'chop' | 'blunt' | 'arrow' | 'bullet' | 'fire' | 'blast';
export const TOUGH: Record<Stuff, Record<Harm, number>> = {
  flesh: { cut: 1, stab: 1.4, chop: 1, blunt: 1.1, arrow: 1.1, bullet: 1.2, fire: 1.3, blast: 1.5 },
  timber: { cut: 0.9, stab: 0.5, chop: 1.4, blunt: 1.4, arrow: 0.2, bullet: 0.35, fire: 2, blast: 1.5 },
  iron: { cut: 0.6, stab: 0.4, chop: 0.9, blunt: 1.2, arrow: 0.05, bullet: 0.5, fire: 1.2, blast: 1.5 },
  armour: { cut: 0.35, stab: 0.25, chop: 0.6, blunt: 0.9, arrow: 0, bullet: 0.2, fire: 0.8, blast: 1.3 },
  hull: { cut: 0.15, stab: 0.1, chop: 0.35, blunt: 0.6, arrow: 0, bullet: 0.04, fire: 0.5, blast: 1.2 },
};
/** from에서 온 것이 앞(1)인가 뒤(-1)인가 */
export function facingOf(v: { pos: Vec2; facing: number }, from: Vec2): number {
  const dx = from.x - v.pos.x, dz = from.z - v.pos.z, d = Math.sqrt(dx * dx + dz * dz);
  return d < 0.05 ? 0 : clamp((dx * Math.sin(v.facing) + dz * Math.cos(v.facing)) / d, -1, 1);
}
/** 앞뒤 45도 안쪽이면 앞이나 뒤, 그 사이는 옆 */
export const sidePower = (type: VehicleType, front: number): number => RIDES[type].sides[front > 0.7 ? 0 : front < -0.7 ? 2 : 1];
export const coverOf = (type: VehicleType, front: number): number => RIDES[type].cover[front > 0.4 ? 0 : 1];
