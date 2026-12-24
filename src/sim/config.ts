import type { BuildingType, Difficulty, Era, FactionId, Job, Policy, ResourceKind, Stock } from './types';

export const TICK = 1 / 20;
export const TILE = 8;
export const GRID = 20;
export const WORLD = TILE * GRID;
export const MATCH_SECONDS = 60 * 60;
export const TERRITORY_WIN = 0.55;
export const MAX_NPC_PER_CIV = 48;

export const FACTIONS: Record<FactionId, { name: string; color: string; roof: string; motto: string }> = {
  neoul: { name: '너울', color: '#1f8a8c', roof: '#2c6f86', motto: '물길을 읽는 사람들' },
  moru: { name: '모루', color: '#c4512d', roof: '#8d3b2a', motto: '산을 두드리는 사람들' },
  irang: { name: '이랑', color: '#c99a1e', roof: '#9a7424', motto: '땅을 일구는 사람들' },
  seori: { name: '서리', color: '#5b62b8', roof: '#454b8c', motto: '긴 겨울을 난 사람들' },
};

export const RESOURCE_NAMES: Record<ResourceKind, string> = { wood: '나무', stone: '돌', food: '식량' };
export const JOB_NAMES: Record<Job, string> = { gatherer: '채집꾼', builder: '건설꾼', crafter: '장인', soldier: '병사' };
export const ERA_NAMES: Record<Era, string> = { 0: '첫불', 1: '돌터', 2: '큰길' };
export const POLICY_NAMES: Record<Policy, string> = { balanced: '균형', food: '식량 우선', build: '건설 우선', defend: '방어 태세' };

export const DIFFICULTY_NAMES: Record<Difficulty, string> = { easy: '쉬움', normal: '보통' };

export interface EraSpec {
  /** 다음 시대까지 걸리는 기본 초. 인구, 영토, 벼림터가 줄여 준다. 마지막 시대는 0 */
  research: number;
  buildingHp: number; gather: number; soldierHp: number; soldierDamage: number;
}
export const ERAS: Record<Era, EraSpec> = {
  0: { research: 1200, buildingHp: 1, gather: 1, soldierHp: 1, soldierDamage: 1 },
  1: { research: 1900, buildingHp: 1.35, gather: 1.2, soldierHp: 1.2, soldierDamage: 1.15 },
  2: { research: 0, buildingHp: 1.75, gather: 1.4, soldierHp: 1.45, soldierDamage: 1.35 },
};
/** 연구 속도 = 1 + 늘어난 인구 비율*people + 영토 비율*land + 벼림터 수*workshop */
export const RESEARCH = { people: 0.3, land: 0.6, workshop: 0.2 };

export const SIEGE = {
  /** 예고 시간 */
  warning: 60,
  /** 공방전 시간 */
  length: 6 * 60,
  /** 공방전이 시작되는 시각. 마지막은 판의 끝과 함께 끝난다. */
  starts: [13 * 60, 28 * 60, 42 * 60, 54 * 60],
};

/** 성벽과 성문의 충돌 모양 (길이, 두께의 절반) */
export const BARRIER = { halfLength: 1.75, halfThick: 0.55 };
/** 공격 소식: radius 안에서는 한 번만 알리고, quiet초 동안 잠잠하면 다시 알린다. */
export const ALARM = { radius: 30, quiet: 15 };
export const RUIN = { seconds: 240, radius: 5 };
export const REGROW: Record<ResourceKind, number> = { wood: 600, stone: 720, food: 420 };

export interface BuildingSpec {
  name: string; desc: string; cost: Stock; hp: number;
  /** 한 명이 완성하는 데 걸리는 초 */
  work: number;
  radius: number;
  /** 완성하면 차지하는 칸 반경. 0이면 영토를 넓히지 않음 */
  claim: number;
  /** 지을 수 있게 되는 시대 */
  era: Era;
  /** 시대별로 지을 수 있는 최대 수. 없으면 제한이 없다. */
  limit?: Record<Era, number>;
}

export const BUILDINGS: Record<BuildingType, BuildingSpec> = {
  hall: { name: '화톳마루', desc: '문명의 중심', cost: { wood: 0, stone: 0, food: 0 }, hp: 4000, work: 1, radius: 4.2, claim: 3, era: 0 },
  storehouse: { name: '곳간', desc: '자원을 맡기는 곳', cost: { wood: 40, stone: 20, food: 0 }, hp: 500, work: 24, radius: 2.6, claim: 0, era: 0 },
  house: { name: '살림집', desc: '일꾼 4명 증가', cost: { wood: 50, stone: 20, food: 0 }, hp: 450, work: 28, radius: 2.4, claim: 0, era: 0 },
  barracks: { name: '수련터', desc: '병사 6명 증가', cost: { wood: 80, stone: 70, food: 0 }, hp: 750, work: 45, radius: 3.2, claim: 0, era: 0, limit: { 0: 1, 1: 2, 2: 3 } },
  outpost: { name: '봉화대', desc: '영토 확장', cost: { wood: 50, stone: 50, food: 0 }, hp: 650, work: 32, radius: 1.8, claim: 2, era: 0, limit: { 0: 4, 1: 8, 2: 14 } },
  tower: { name: '망루', desc: '가까운 적 공격', cost: { wood: 40, stone: 100, food: 0 }, hp: 700, work: 36, radius: 1.8, claim: 0, era: 1, limit: { 0: 0, 1: 4, 2: 8 } },
  workshop: { name: '벼림터', desc: '장비와 공성 도구 제작', cost: { wood: 100, stone: 80, food: 0 }, hp: 650, work: 45, radius: 3, claim: 0, era: 0, limit: { 0: 1, 1: 2, 2: 2 } },
  wall: { name: '성벽', desc: '적의 길을 막음', cost: { wood: 0, stone: 30, food: 0 }, hp: 900, work: 14, radius: 1.6, claim: 0, era: 0 },
  gate: { name: '성문', desc: '우리 편만 지나감', cost: { wood: 30, stone: 30, food: 0 }, hp: 700, work: 20, radius: 1.6, claim: 0, era: 0 },
};

export const UNIT = {
  npcSpeed: 4.2, heroSpeed: 6.2, sprint: 1.45,
  workerHp: 45, soldierHp: 85, heroHp: 170,
  soldierDamage: 9, heroDamage: 16, buildingDamageScale: 0.3, siegeToolBonus: 1.3,
  soldierCooldown: 1, heroCooldown: 0.55,
  carryNpc: 8, carryHero: 20,
  gatherPerSec: 0.8, heroGatherPerSec: 3, heroWork: 2.5,
  coopRange: 11, coopBonus: 1.4,
  aggro: 14, reviveNpc: 22, reviveSiege: 45, reviveHero: 8, reviveFood: 8, workerFood: 18, soldierFood: 30,
  /** 건설꾼 한 명이 1초에 고치는 체력. 공방전 중에는 느려진다. */
  repair: 6, repairSiege: 1.5,
  /** 우리 성벽을 넘을 때의 속도 비율 (NPC만) */
  climb: 0.3,
  towerDamage: 12, towerRange: 17, hallDamage: 10, hallRange: 15,
};
