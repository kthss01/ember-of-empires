import type { BuildingType, Era, FactionId, Job, Policy, ResourceKind, Stock } from './types';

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

export interface BuildingSpec {
  name: string; desc: string; cost: Stock; hp: number;
  /** 한 명이 완성하는 데 걸리는 초 */
  work: number;
  radius: number;
  /** 완성하면 차지하는 칸 반경. 0이면 영토를 넓히지 않음 */
  claim: number;
}

export const BUILDINGS: Record<BuildingType, BuildingSpec> = {
  hall: { name: '화톳마루', desc: '문명의 중심', cost: { wood: 0, stone: 0, food: 0 }, hp: 1400, work: 1, radius: 4.2, claim: 3 },
  storehouse: { name: '곳간', desc: '자원을 맡기는 곳', cost: { wood: 30, stone: 10, food: 0 }, hp: 350, work: 24, radius: 2.6, claim: 0 },
  house: { name: '살림집', desc: '일꾼 4명 증가', cost: { wood: 40, stone: 10, food: 0 }, hp: 300, work: 28, radius: 2.4, claim: 0 },
  barracks: { name: '수련터', desc: '병사 6명 증가', cost: { wood: 50, stone: 40, food: 0 }, hp: 500, work: 45, radius: 3.2, claim: 0 },
  outpost: { name: '봉화대', desc: '영토 확장', cost: { wood: 30, stone: 30, food: 0 }, hp: 350, work: 32, radius: 1.8, claim: 2 },
  tower: { name: '망루', desc: '가까운 적 공격', cost: { wood: 20, stone: 50, food: 0 }, hp: 450, work: 36, radius: 1.8, claim: 0 },
  workshop: { name: '벼림터', desc: '장비와 공성 도구 제작', cost: { wood: 60, stone: 50, food: 0 }, hp: 450, work: 45, radius: 3, claim: 0 },
  wall: { name: '성벽', desc: '적의 길을 막음', cost: { wood: 0, stone: 20, food: 0 }, hp: 600, work: 14, radius: 1.6, claim: 0 },
  gate: { name: '성문', desc: '우리 편만 지나감', cost: { wood: 20, stone: 20, food: 0 }, hp: 500, work: 20, radius: 1.6, claim: 0 },
};

export const UNIT = {
  npcSpeed: 4.2, heroSpeed: 6.2, sprint: 1.45,
  workerHp: 45, soldierHp: 85, heroHp: 170,
  soldierDamage: 9, heroDamage: 16, buildingDamageScale: 0.7,
  soldierCooldown: 1, heroCooldown: 0.55,
  carryNpc: 8, carryHero: 20,
  gatherPerSec: 1.1, heroGatherPerSec: 3, heroWork: 2.5,
  coopRange: 11, coopBonus: 1.4,
  aggro: 14, reviveNpc: 22, reviveHero: 8, reviveFood: 5,
};
