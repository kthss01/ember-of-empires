import { BODY, BUILDINGS, DAY, ERAS, HERO, LAND, MASTERY, TRAITS, UPGRADE } from '../sim/config';
import { costEntries, GOOD_NAMES, LOT, PRICES } from '../sim/goods';
import { DISHES, GEM_LUCK, gearPower, GRADE_ODDS, GRADES, ITEMS, WEAPONS } from '../sim/items';
import { atWar, ownerAt } from '../sim/law';
import { gap } from '../sim/shape';
import { level } from '../sim/stats';
import { knows, TECHS } from '../sim/techs';
import type { Building, BuildingType, Civ, Cost, DishId, GameState, Gear, Good, ItemId, Job, Stock, Unit, Vec2 } from '../sim/types';

// 화면이 상태를 읽어 사람이 볼 말과 숫자로 바꾸는 곳. 상태를 바꾸지 않는다.

/** 받침에 맞춰 을/를, 이/가, 은/는, 으로/로를 붙인다. */
export function josa(word: string, pair: '을를' | '이가' | '은는' | '과와' | '으로로'): string {
  const c = word.charCodeAt(word.length - 1) - 0xac00, tail = c >= 0 && c < 11172 ? c % 28 : 0;
  if (pair === '으로로') return word + (tail && tail !== 8 ? '으로' : '로');
  return word + (tail ? pair[0] : pair[1]);
}

// ---------- 하루와 땅 ----------

export type DayPart = 'day' | 'dusk' | 'night' | 'dawn';
const DAY_NAMES: Record<DayPart, string> = { day: '낮', dusk: '해 질 녘', night: '밤', dawn: '새벽' };
/** t는 하루에서 지난 비율, left는 밤이 오거나 끝날 때까지의 초 */
export function dayView(time: number): { part: DayPart; name: string; t: number; left: number } {
  const t = (time % DAY.length) / DAY.length, part: DayPart = t >= DAY.dawn ? 'dawn' : t >= DAY.night ? 'night' : t >= DAY.dusk ? 'dusk' : 'day';
  return { part, name: DAY_NAMES[part], t, left: ((part === 'night' ? DAY.dawn : t < DAY.night ? DAY.night : 1 + DAY.night) - t) * DAY.length };
}

export type LandKind = 'home' | 'wild' | 'foe' | 'war' | 'duel';
/** 지금 선 땅에서 다른 문명에게 다칠 수 있는지 */
export function landView(state: GameState, civId: number, at: Vec2): { kind: LandKind; name: string; text: string } {
  const owner = ownerAt(state, at);
  if (state.mode === 'duel') return { kind: 'duel', name: '연습터', text: '마음껏 싸우세요' };
  const name = owner === civId ? '우리 땅' : owner < 0 ? '빈 땅' : '남의 땅';
  if (atWar(state)) return { kind: 'war', name, text: '공방전: 어디서나 싸웁니다' };
  if (owner === civId) return { kind: 'home', name, text: '상대에게 다치지 않습니다' };
  if (owner < 0) return { kind: 'wild', name, text: '누구와도 싸울 수 있습니다' };
  return { kind: 'foe', name, text: '땅 주인만 때릴 수 있습니다' };
}

// ---------- 자원 ----------

export interface Need { good: Good; name: string; need: number; have: number; short: boolean }
export const needs = (stock: Stock, cost: Cost): Need[] => costEntries(cost).map(([good, need]) => ({ good, name: GOOD_NAMES[good], need: Math.ceil(need), have: Math.floor(stock[good]), short: stock[good] < need }));

const ERA_GOODS: Good[][] = [['wood', 'stone', 'food', 'fiber', 'gold'], ['plank', 'brick', 'food', 'copper', 'bronze', 'gold'], ['plank', 'brick', 'iron', 'steel', 'bronze', 'gold', 'powder']];
/** 지금 쓸모 있는 자원부터 고른다: 지으려는 것 → 방금 바뀐 것 → 다음 시대에 드는 것 → 시대마다 늘 쓰는 것 */
export function usefulGoods(civ: Civ, pinned: Cost | null, changed: Good[], max: number): Good[] {
  const list: Good[] = [...costEntries(pinned ?? {}).map(([g]) => g), ...changed, ...costEntries(ERAS[civ.era].cost).map(([g]) => g), ...ERA_GOODS[civ.era]];
  return [...new Set(list)].slice(0, max);
}

// ---------- 장비 ----------

export interface StatLine { name: string; value: number; text: string; /** 지금 것과의 차이 */ diff: number | null }
const pct = (v: number) => `${Math.round(v * 100)}%`;
/** 장비의 수치. other를 주면 차이도 함께 센다. */
export function gearStats(g: Gear, other?: Gear | null): StatLine[] {
  const read = (x: Gear | null | undefined): Record<string, number> => {
    if (!x) return {};
    const s = ITEMS[x.item], p = gearPower(x);
    return { damage: (s.damage ?? 0) * p, hp: (s.hp ?? 0) * p, guard: (s.guard ?? 0) * p, work: (s.work ?? 0) * p, speed: s.speed ?? 0, warm: s.warm ?? 0 };
  };
  const mine = read(g), was = read(other), names: Record<string, string> = { damage: '피해', hp: '체력', guard: '받는 피해 감소', work: '일 빠르기', speed: '이동', warm: '추위 막기' };
  return Object.keys(names).filter(k => mine[k] || was[k]).map(k => {
    const share = k !== 'damage' && k !== 'hp', show = (v: number) => (share ? pct(v) : v.toFixed(k === 'damage' ? 1 : 0)), d = (mine[k] ?? 0) - (was[k] ?? 0);
    return { name: names[k], value: mine[k] ?? 0, text: show(mine[k] ?? 0), diff: other === undefined ? null : Math.abs(d) < (share ? 0.005 : 0.05) ? 0 : d };
  });
}
export const gearName = (g: Gear): string => ITEMS[g.item].name + (g.plus ? ` +${g.plus}` : '');
/** 일반, 고급, 희귀, 최고급이 나올 확률 */
export function gradeOdds(u: Unit, civ: Civ, gem: boolean): [number, number, number, number] {
  const base = GRADE_ODDS[u.job === 'crafter' ? level(u, 'crafter') - 1 : 0], k = (gem ? GEM_LUCK : 1) * (1 + (TRAITS[civ.factionId].craft ?? 0));
  const up = base.map(v => v * k), sum = up.reduce((n, v) => n + v, 0), fit = sum > 1 ? 1 / sum : 1;
  return [Math.max(0, 1 - sum * fit), up[0] * fit, up[1] * fit, up[2] * fit];
}
/** 아직 만들 수 없는 이유 */
export const itemLock = (civ: Civ, item: ItemId): string | null => { const t = ITEMS[item].tech; return t && !knows(civ, t) ? `'${TECHS[t].name}' 기술 필요` : null; };
/** 가방에서 바꿔 들 무기의 번호. 지금과 다른 종류 가운데 가장 센 것 */
export function otherWeapon(u: Unit): number {
  const now = u.gear.weapon && ITEMS[u.gear.weapon.item].weapon;
  let best = -1, power = 0;
  u.bag.forEach((g, i) => {
    const s = ITEMS[g.item], p = s.weapon && s.weapon !== now ? (s.damage ?? 0) * gearPower(g) / WEAPONS[s.weapon].total : 0;
    if (p > power) { best = i; power = p; }
  });
  return best;
}
/** 바로 먹을 요리: 다쳤으면 바로 낫는 것, 아니면 가장 든든한 것 */
export function quickDish(u: Unit): DishId | null {
  const have = (Object.keys(DISHES) as DishId[]).filter(d => (u.dishes[d] ?? 0) > 0), hurt = u.hp < u.maxHp * 0.6;
  return have.sort((a, b) => (hurt ? (DISHES[b].heal ?? 0) - (DISHES[a].heal ?? 0) : 0) || DISHES[b].fed - DISHES[a].fed)[0] ?? null;
}
export const gradeColor = (g: Gear) => GRADES[g.grade].color;

/** 이 직업의 단계와 다음 단계까지의 비율 */
export function masteryView(u: Unit, job: Job): { level: number; part: number; left: number } {
  const n = level(u, job), from = MASTERY[n - 1], to = MASTERY[n];
  return { level: n, part: to === undefined ? 1 : (u.mastery[job] - from) / (to - from), left: to === undefined ? 0 : Math.ceil(to - u.mastery[job]) };
}

// ---------- 건물 ----------

/** F로 열리는 우리 건물 가운데 가장 가까운 것 */
export function stationNear(state: GameState, u: Unit, extra = 0): Building | null {
  let best: Building | null = null, d = HERO.near + extra;
  for (const b of state.buildings) if (b.civId === u.civId) { const g = gap(b, u.pos); if (g < d) { d = g; best = b; } }
  return best;
}
export const landTiles = (state: GameState, civId: number): number => state.tiles.reduce((n, t) => n + (t === civId ? 1 : 0), 0);
/** 거느릴 수 있는 용병 수 */
export function mercSlots(state: GameState, civ: Civ): number {
  const homes = state.buildings.reduce((n, b) => n + (b.civId === civ.id && b.type === 'house' && b.progress >= 1 ? b.level : 0), 0);
  return ERAS[civ.era].mercs + homes + Math.floor(landTiles(state, civ.id) / LAND.step) + (knows(civ, 'drill') ? 2 : 0);
}
export const mercs = (state: GameState, civId: number): Unit[] => state.units.filter(u => u.civId === civId && u.kind !== 'hero' && u.activity !== 'down');

export const BUILD_GROUPS: { id: string; name: string; list: BuildingType[] }[] = [
  { id: 'life', name: '살림', list: ['workshop', 'cookfire', 'house', 'storehouse', 'farm', 'mine', 'market', 'stable'] },
  { id: 'war', name: '싸움과 지키기', list: ['barracks', 'wall', 'gate', 'trap', 'tower', 'slingtower', 'siegeyard'] },
  { id: 'win', name: '땅과 큰 뜻', list: ['outpost', 'academy', 'monument', 'stage', 'wonder', 'observatory'] },
];
export const ownCount = (state: GameState, civId: number, type: BuildingType): number => state.buildings.filter(b => b.civId === civId && b.type === type).length;
/** to단계로 올려 짓는 비용 */
export function upgradeCost(type: BuildingType, to: number): Cost {
  const rate = UPGRADE.cost * (to >= 3 ? 1.5 : 1), cost: Cost = Object.fromEntries(costEntries(BUILDINGS[type].cost).map(([g, n]) => [g, Math.ceil(n * rate - 1e-9)])), extra = to >= 3 ? 'steel' : 'brick';
  cost[extra] = (cost[extra] ?? 0) + Math.ceil(BUILDINGS[type].work / (to >= 3 ? 12 : 6));
  return cost;
}
/** 장터에서 한 묶음을 사고파는 값. trend는 평소와 견준 시세의 배율 */
export function marketPrice(civ: Civ, good: Good, market: number): { lot: number; buy: number; sell: number; trend: number } {
  const base = PRICES[good] ?? 1, now = civ.prices[good] ?? base, lot = LOT[good] ?? 1;
  return { lot, buy: Math.ceil(now * lot * (1.15 - (market - 1) * 0.05)), sell: Math.floor(now * lot * (0.75 + (market - 1) * 0.06)), trend: now / base };
}

// ---------- 활과 총 ----------

/** 처음 속도 v로 똑바로 쏘았을 때 d미터 앞에서 떨어지는 각도 (라디안) */
export const dropAngle = (d: number, v: number): number => Math.atan2((BODY.gravity * d) / (2 * v * v), 1);
