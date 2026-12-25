import { UPGRADE } from './config';
import { lookup, type Lookup } from './lookup';
import { between } from './shape';
import type { Building, BuildingType, GameState, Vec2 } from './types';

/**
 * 이웃 덤. 겉면 사이가 LINK_RANGE 안이면 이어지고, 한 건물은 좋은 것부터 LINK_MAX개까지 받는다.
 * 어디에 짓느냐가 달라지게 하는 것이라, 받는 건물의 하는 일을 키우는 것만 둔다.
 */
export const LINK_RANGE = 6, LINK_MAX = 2;
export type LinkKey = 'refine' | 'life' | 'rest' | 'crop' | 'cook' | 'drill' | 'rides' | 'dig' | 'study' | 'gold' | 'culture' | 'tough';
export interface LinkRule { from: readonly BuildingType[]; key: LinkKey; power: number; text: string }
const rule = (from: BuildingType[], key: LinkKey, power: number, text: string): LinkRule => ({ from, key, power, text });
export const LINKS: Partial<Record<BuildingType, readonly LinkRule[]>> = {
  workshop: [rule(['storehouse'], 'refine', 0.15, '가공 +15%')],
  house: [rule(['cookfire'], 'rest', 1, '쉴 때 두 배로 회복'), rule(['house'], 'life', 3, '체력 +3')],
  farm: [rule(['storehouse', 'farm'], 'crop', 0.12, '거두는 양 +12%')],
  cookfire: [rule(['farm'], 'cook', 0.15, '요리 재료 -15%')],
  barracks: [rule(['workshop'], 'drill', 0.1, '용병 체력 +10%')],
  stable: [rule(['farm'], 'rides', 0.2, '탈것 값 -20%')],
  siegeyard: [rule(['workshop'], 'rides', 0.1, '공성 무기 값 -10%')],
  mine: [rule(['storehouse'], 'dig', 0.12, '캐는 양 +12%')],
  academy: [rule(['monument'], 'study', 0.12, '지식 +12%')],
  market: [rule(['house'], 'gold', 0.1, '금 +10%')],
  stage: [rule(['monument'], 'culture', 0.08, '문화 +8%')],
  wonder: [rule(['monument'], 'culture', 0.08, '문화 +8%')],
  tower: [rule(['wall', 'gate'], 'tough', 0.25, '체력 +25%')],
};
export interface Link { rule: LinkRule; to: Building }

const best = (links: Link[]): Link[] => {
  // 다른 종류의 덤을 먼저 받고, 자리가 남으면 같은 덤을 하나 더 받는다.
  const first = links.filter((l, i) => links.findIndex(x => x.rule === l.rule) === i), rest = links.filter(l => !first.includes(l));
  return [...first, ...rest].slice(0, LINK_MAX);
};
const cache = new WeakMap<Lookup, Map<number, Link[]>>();
/** 이 건물이 지금 받는 덤 */
export function linksOf(state: GameState, b: Building): Link[] {
  const rules = LINKS[b.type];
  if (!rules || b.progress < 1) return [];
  const L = lookup(state), seen = cache.get(L) ?? new Map<number, Link[]>(), hit = seen.get(b.id);
  if (hit) return hit;
  const out = best(rules.flatMap(rule => L.buildings[b.civId].filter(o => o !== b && o.progress >= 1 && rule.from.includes(o.type) && between(b.type, b.pos, b.rot, o.type, o.pos, o.rot) <= LINK_RANGE).map(to => ({ rule, to }))));
  seen.set(b.id, out); cache.set(L, seen);
  return out;
}
export const linkPower = (state: GameState, b: Building, key: LinkKey): number => linksOf(state, b).reduce((n, l) => n + (l.rule.key === key ? l.rule.power : 0), 0);
/** 이 종류의 건물이 덤으로 더 갖는 힘. 단계의 힘이 함께 곱해진다. powerOf에 더해 쓴다. */
export const linkedPower = (state: GameState, civId: number, type: BuildingType, key: LinkKey): number =>
  state.buildings.reduce((n, b) => n + (b.civId === civId && b.type === type && b.progress >= 1 ? (1 + (b.level - 1) * UPGRADE.power) * linkPower(state, b, key) : 0), 0);

/** 여기에 놓으면 받을 덤과 이웃에게 줄 덤. 놓기 전의 미리 보기에 쓴다. */
export function linksAt(state: GameState, civId: number, type: BuildingType, at: Vec2, rot: number, skip?: number): { gets: Link[]; gives: Link[] } {
  const gets: Link[] = [], gives: Link[] = [];
  for (const o of state.buildings) {
    if (o.civId !== civId || o.id === skip || between(type, at, rot, o.type, o.pos, o.rot) > LINK_RANGE) continue;
    for (const r of LINKS[type] ?? []) if (r.from.includes(o.type)) gets.push({ rule: r, to: o });
    if (linksOf(state, o).length < LINK_MAX) for (const r of LINKS[o.type] ?? []) if (r.from.includes(type)) gives.push({ rule: r, to: o });
  }
  return { gets: best(gets), gives };
}
