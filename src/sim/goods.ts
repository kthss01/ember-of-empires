import { BUILDINGS, PARTS, PARTS_OTHER, STAGES } from './config';
import type { BuildingType, Cost, Era, Good, Material, ResourceKind, Stock, TechId } from './types';

export const RAW: ResourceKind[] = ['wood', 'stone', 'food', 'meat', 'hide', 'herb', 'fiber', 'copper', 'iron', 'gem', 'gold', 'coal', 'oil'];
export const MATERIALS: Material[] = ['plank', 'brick', 'cloth', 'leather', 'bronze', 'steel', 'powder', 'parts', 'fuel', 'circuit'];
export const GOOD_NAMES: Record<Good, string> = {
  wood: '나무', stone: '돌', food: '곡식과 열매', meat: '고기', hide: '생가죽', herb: '약초', fiber: '섬유', copper: '구리', iron: '철', gem: '별돌', gold: '금',
  plank: '널빤지', brick: '벽돌', cloth: '천', leather: '가죽', bronze: '청동', steel: '강철', powder: '화약', coal: '석탄', oil: '석유', parts: '기계 부품', fuel: '연료', circuit: '회로',
};
export const RESOURCE_NAMES = GOOD_NAMES;

export interface NodeSpec {
  amount: number; regrow: number;
  /** 캐는 속도 배율 */
  rate: number;
  tech?: TechId;
  /** 필요한 도구 등급과 쓰는 도구 */
  tool: number; by: 'axe' | 'pick';
  /** 박자마다 함께 나올 수 있는 것 */
  extra?: { good: ResourceKind; chance: number; amount: number };
}
export const NODES: Record<ResourceKind, NodeSpec> = {
  wood: { amount: 60, regrow: 360, rate: 1, tool: 0, by: 'axe', extra: { good: 'fiber', chance: 0.1, amount: 2 } },
  stone: { amount: 90, regrow: 400, rate: 0.9, tool: 0, by: 'pick', extra: { good: 'gem', chance: 0.012, amount: 1 } },
  food: { amount: 50, regrow: 300, rate: 1.1, tool: 0, by: 'axe', extra: { good: 'fiber', chance: 0.08, amount: 1 } },
  fiber: { amount: 40, regrow: 260, rate: 1.1, tool: 0, by: 'axe' },
  meat: { amount: 12, regrow: 240, rate: 1.2, tool: 0, by: 'axe', extra: { good: 'hide', chance: 0.6, amount: 2 } },
  hide: { amount: 8, regrow: 240, rate: 1, tool: 0, by: 'axe' },
  herb: { amount: 16, regrow: 280, rate: 0.7, tool: 0, by: 'axe' },
  copper: { amount: 70, regrow: 400, rate: 0.7, tool: 1, by: 'pick', tech: 'mining', extra: { good: 'gold', chance: 0.05, amount: 2 } },
  iron: { amount: 70, regrow: 400, rate: 0.6, tool: 2, by: 'pick', tech: 'ironwork', extra: { good: 'gem', chance: 0.02, amount: 1 } },
  gem: { amount: 8, regrow: 700, rate: 0.12, tool: 1, by: 'pick' },
  gold: { amount: 45, regrow: 600, rate: 0.4, tool: 0, by: 'pick' },
  // 석탄과 석유는 세상의 누군가 그 시대를 연 순간 땅에서 드러난다(seams.ts).
  coal: { amount: 90, regrow: 360, rate: 0.7, tool: 2, by: 'pick', tech: 'steam' },
  oil: { amount: 80, regrow: 360, rate: 0.6, tool: 2, by: 'pick', tech: 'drilling' },
};

export interface Recipe { good: Material; cost: Cost; seconds: number; tech: TechId; era: Era }
export const RECIPES: Record<Material, Recipe> = {
  plank: { good: 'plank', cost: { wood: 3 }, seconds: 2.2, tech: 'frame', era: 0 },
  cloth: { good: 'cloth', cost: { fiber: 3 }, seconds: 2.5, tech: 'cord', era: 0 },
  brick: { good: 'brick', cost: { stone: 3, wood: 1 }, seconds: 2.5, tech: 'kiln', era: 1 },
  bronze: { good: 'bronze', cost: { copper: 3, wood: 2 }, seconds: 4, tech: 'bronze', era: 1 },
  leather: { good: 'leather', cost: { hide: 3 }, seconds: 3, tech: 'cord', era: 0 },
  powder: { good: 'powder', cost: { stone: 4, wood: 4 }, seconds: 4, tech: 'gunpowder', era: 2 },
  steel: { good: 'steel', cost: { iron: 3, wood: 3 }, seconds: 5, tech: 'ironwork', era: 2 },
  parts: { good: 'parts', cost: { steel: 1, coal: 3 }, seconds: 4, tech: 'steam', era: 3 },
  fuel: { good: 'fuel', cost: { oil: 3 }, seconds: 3, tech: 'drilling', era: 4 },
  circuit: { good: 'circuit', cost: { copper: 4, coal: 1, gold: 2 }, seconds: 6, tech: 'electric', era: 4 },
};

/** 우리 영토 안의 자원 하나마다 1분에 저절로 모이는 양. 자원은 줄지 않는다. 직접 캐는 양을 넘지 않게 두고, 멀리 넓혀야 얻는 광석을 후하게 준다. 흔한 네 가지는 주민이 캐 오는 만큼 적게 둔다(folk.ts). */
export const TITHE: Record<ResourceKind, number> = { wood: 0.07, stone: 0.15, food: 0.05, fiber: 0.04, meat: 0, hide: 0, herb: 0.15, copper: 0.9, iron: 0.9, gem: 0.08, gold: 0.7, coal: 0.6, oil: 0.6 };

/** 밭이 1분에 거두는 것과, 채굴장이 range 안의 돌과 광석에서 1분에 캐는 양. use는 캔 양에 비해 자원이 줄어드는 비율 */
export const PRODUCE = { farm: { food: 11, fiber: 3 } as Cost, mine: { rate: 16, range: 14, use: 0.5, kinds: ['iron', 'copper', 'coal', 'oil', 'gold', 'gem', 'stone'] as ResourceKind[] } };

/** 장터의 기준 값 (금) */
export const PRICES: Partial<Record<Good, number>> = { wood: 0.35, stone: 0.4, food: 0.4, meat: 0.8, hide: 0.9, herb: 0.9, leather: 3, powder: 5, fiber: 0.45, copper: 0.8, iron: 1.1, gem: 14, plank: 1.4, brick: 1.7, cloth: 1.7, bronze: 4, steel: 6, coal: 1.2, oil: 1.6, parts: 17, fuel: 6, circuit: 8 };
/** 한 번에 사고파는 양 */
export const LOT: Partial<Record<Good, number>> = { wood: 20, stone: 20, food: 20, meat: 10, hide: 10, herb: 10, leather: 5, powder: 4, fiber: 20, copper: 10, iron: 10, gem: 1, plank: 10, brick: 10, cloth: 10, bronze: 4, steel: 4, coal: 10, oil: 10, parts: 2, fuel: 4, circuit: 2 };

export const costEntries = (c: Cost): [Good, number][] => (Object.entries(c) as [Good, number][]).filter(([, n]) => n > 0);
export const scaleCost = (c: Cost, k: number, round: (n: number) => number = Math.ceil): Cost => Object.fromEntries(costEntries(c).map(([g, n]) => [g, round(n * k - (round === Math.ceil ? 1e-9 : -1e-9))]).filter(([, n]) => (n as number) > 0));
export function addCost(a: Cost, b: Cost): Cost { const out = { ...a }; for (const [g, n] of costEntries(b)) out[g] = (out[g] ?? 0) + n; return out; }
/** 창고에서 k배만큼 뺀다. k가 음수면 돌려준다. 모자라는지는 먼저 살펴야 한다. */
export function payCost(stock: Stock, c: Cost, k = 1): void { for (const [g, n] of costEntries(c)) stock[g] = Math.max(0, stock[g] - n * k); }
export const costText = (c: Cost): string => costEntries(c).map(([g, n]) => `${GOOD_NAMES[g]} ${n}`).join(' ');

/** stage번째 단계(0~3)를 마칠 때까지 들어가야 하는 자재의 비율 */
export function partBy(good: Good, stage: number): number {
  const parts = PARTS[good] ?? PARTS_OTHER; let sum = 0;
  for (let i = 0; i <= stage; i++) sum += parts[i];
  return stage >= STAGES.length - 1 ? 1 : sum;
}
/** 터를 닦는 데 드는 자재. 이만큼 있으면 놓을 수 있다. */
export const startCost = (type: BuildingType): Cost => Object.fromEntries(costEntries(BUILDINGS[type].cost).map(([g, n]): [Good, number] => [g, n * partBy(g, 0)]).filter(([, n]) => n > 0));
