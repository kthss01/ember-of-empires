import { itemOf, rateOf, useOf } from '../sim/arms';
import { bestDish, kindOf } from '../sim/bag';
import { BODY, DAY, ERAS, ERA_NAMES, FACTIONS, HERO, MASTERY } from '../sim/config';
import { costEntries, GOOD_NAMES, LOT, PRICES } from '../sim/goods';
import { gearPower, GRADES, ITEMS } from '../sim/items';
import { atWar, ownerAt } from '../sim/law';
import { perkOf } from '../sim/perks';
import { gap } from '../sim/shape';
import { level } from '../sim/stats';
import { knows, TECHS, WONDER_IDS } from '../sim/techs';
import { lotPrice, priceOf } from '../sim/trade';
import type { Building, BuildingType, Civ, Cost, Era, GameEvent, GameState, Gear, Good, ItemId, Job, Stock, Unit, Vec2 } from '../sim/types';

// 화면이 상태를 읽어 사람이 볼 말과 숫자로 바꾸는 곳. 상태를 바꾸지 않는다.

/** 받침에 맞춰 을/를, 이/가, 은/는, 으로/로를 붙인다. */
export function josa(word: string, pair: '을를' | '이가' | '은는' | '과와' | '으로로'): string {
  const c = word.charCodeAt(word.length - 1) - 0xac00, tail = c >= 0 && c < 11172 ? c % 28 : 0;
  if (pair === '으로로') return word + (tail && tail !== 8 ? '으로' : '로');
  return word + (tail ? pair[0] : pair[1]);
}

/** 규칙이 적은 글의 '을(를)' 같은 자리를 앞말의 받침에 맞춰 하나로 고른다. */
export const fitJosa = (text: string): string => (text.includes('(') ? text.replace(/([가-힣])(['’"]?)(을\(를\)|이\(가\)|은\(는\)|과\(와\)|와\(과\))/g, (_, last: string, quote: string, pair: string) => last + quote + josa(last, ({ 을: '을를', 이: '이가', 은: '은는', 과: '과와', 와: '과와' } as const)[pair[0] as '을']).slice(1))
  .replace(/([가-힣])(['’"]?)\(으\)로/g, (_, last: string, quote: string) => `${last}${quote}${[0, 8].includes((last.charCodeAt(0) - 0xac00) % 28) ? '' : '으'}로`) : text);

/** 쓰러진 소식을 보는 사람에 맞춰 적는다. 이름은 멀티에서만 있다. */
export function fallText(state: GameState, e: GameEvent, hero: Unit): string {
  const f = e.fall!, ours = state.units.some(u => u.id === f.who && u.civId === hero.civId); // 우리 편은 늘 보이므로 없으면 상대다.
  if (!ours) return f.by === hero.id ? e.text : `우리 편${f.byName ? ` ${f.byName}` : ''}이(가) ${e.text}`;
  const by = f.byName ? `${f.byName}에게 ` : !f.name || f.civId === hero.civId ? '' : state.civs[f.civId].wild ? '야만인에게 ' : `${FACTIONS[state.civs[f.civId].factionId].name}의 공격에 `;
  return f.who === hero.id ? by + e.text : `우리 편${f.name ? ` ${f.name}` : ''}이(가) ${by}쓰러졌습니다`;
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

const ERA_GOODS: Good[][] = [['wood', 'stone', 'food', 'fiber', 'gold'], ['plank', 'brick', 'food', 'copper', 'bronze', 'gold'], ['plank', 'brick', 'iron', 'steel', 'bronze', 'gold', 'powder'], ['brick', 'steel', 'coal', 'parts', 'copper', 'gold', 'food'], ['steel', 'parts', 'coal', 'oil', 'fuel', 'circuit', 'gold']];
/** 지금 쓸모 있는 자원부터 고른다: 지으려는 것 → 방금 바뀐 것 두 가지 → 다음 시대에 드는 것 → 시대마다 늘 쓰는 것 */
export function usefulGoods(civ: Civ, pinned: Cost | null, changed: Good[], max: number): Good[] {
  const list: Good[] = [...costEntries(pinned ?? {}).map(([g]) => g), ...changed.slice(0, 2), ...costEntries(ERAS[civ.era].cost).map(([g]) => g), ...ERA_GOODS[civ.era]];
  return [...new Set(list)].slice(0, max);
}

// ---------- 장비 ----------

export interface StatLine { name: string; value: number; text: string; /** 지금 것과의 차이 */ diff: number | null; /** 비율로 읽는 값인가 */ share: boolean }
const pct = (v: number) => `${Math.round(v * 100)}%`;
/** 쉬지 않고 휘두르거나 쏠 때 1초에 주는 피해. 활과 칼처럼 쓰는 법이 다른 무기를 견줄 때 쓴다. */
export function gearRate(g: Gear): number {
  const s = itemOf(g);
  if (!s.damage) return 0;
  return s.damage * gearPower(g) * (1 + perkOf(g, 'sharp')) * rateOf(useOf(g.item, g.own));
}
/** 장비의 수치. other를 주면 차이도 함께 센다. */
export function gearStats(g: Gear, other?: Gear | null): StatLine[] {
  const read = (x: Gear | null | undefined): Record<string, number> => {
    if (!x) return {};
    const s = itemOf(x), p = gearPower(x);
    return { rate: gearRate(x), damage: (s.damage ?? 0) * p * (1 + perkOf(x, 'sharp')), hp: (s.hp ?? 0) * p + perkOf(x, 'thick'), guard: (s.guard ?? 0) * p, work: (s.work ?? 0) * p + perkOf(x, 'handy'), speed: (s.speed ?? 0) + perkOf(x, 'swift'), warm: (s.warm ?? 0) * gearPower(x, 'work') + perkOf(x, 'cozy') };
  };
  const mine = read(g), was = read(other), names: Record<string, string> = { rate: '1초 피해', damage: '한 번 피해', hp: '체력', guard: '받는 피해 감소', work: '일 빠르기', speed: '이동', warm: '추위 막기' };
  return Object.keys(names).filter(k => mine[k] || was[k]).map(k => {
    const share = k !== 'damage' && k !== 'rate' && k !== 'hp', show = (v: number) => (share ? pct(v) : v.toFixed(k === 'hp' ? 0 : 1)), d = (mine[k] ?? 0) - (was[k] ?? 0);
    return { name: names[k], value: mine[k] ?? 0, text: show(mine[k] ?? 0), diff: other === undefined ? null : Math.abs(d) < (share ? 0.005 : 0.05) ? 0 : d, share };
  });
}
export const gearName = (g: Gear): string => itemOf(g).name + (g.plus ? ` +${g.plus}` : '');
/** 아직 만들 수 없는 이유 */
export const itemLock = (civ: Civ, item: ItemId): string | null => { const t = ITEMS[item].tech, era = (ITEMS[item].tier - 1) as Era; return civ.era < era ? `'${ERA_NAMES[era]}' 시대부터` : t && !knows(civ, t) ? `'${TECHS[t].name}' 기술 필요` : null; };
export const quickDish = bestDish;
/** 가방 속 가장 센 무기. 둘째 자리가 비었을 때 Q가 대신 든다. */
export function otherWeapon(u: Unit): Gear | null {
  let best: Gear | null = null;
  for (const g of u.bag) if (ITEMS[g.item].weapon && (!u.gear.weapon || kindOf(g) !== kindOf(u.gear.weapon)) && (!best || gearRate(g) > gearRate(best))) best = g;
  return best;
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
export const mercs = (state: GameState, civId: number): Unit[] => state.units.filter(u => u.civId === civId && u.squadId !== null && u.activity !== 'down');

export const BUILD_GROUPS: { id: string; name: string; list: BuildingType[] }[] = [
  { id: 'life', name: '살림', list: ['workshop', 'cookfire', 'house', 'storehouse', 'farm', 'mine', 'market', 'stable'] },
  { id: 'war', name: '싸움과 지키기', list: ['barracks', 'wall', 'gate', 'trap', 'tower', 'slingtower', 'siegeyard'] },
  { id: 'win', name: '땅과 큰 뜻', list: ['outpost', 'academy', 'monument', 'stage', 'wonder', 'observatory', 'launchpad'] },
  { id: 'wonders', name: '불가사의', list: [...WONDER_IDS] },
];
export const ownCount = (state: GameState, civId: number, type: BuildingType): number => state.buildings.filter(b => b.civId === civId && b.type === type).length;
/** 장터에서 한 묶음을 사고파는 값. trend는 평소와 견준 시세의 배율 */
export function marketPrice(civ: Civ, good: Good, market: Building | null): { lot: number; buy: number; sell: number; trend: number } {
  return { lot: LOT[good] ?? 1, buy: lotPrice(civ, good, true, market), sell: lotPrice(civ, good, false, market), trend: priceOf(civ, good) / (PRICES[good] ?? 1) };
}

// ---------- 활과 총 ----------

/** 처음 속도 v로 똑바로 쏘았을 때 d미터 앞에서 떨어지는 각도 (라디안) */
export const dropAngle = (d: number, v: number): number => Math.atan2((BODY.gravity * d) / (2 * v * v), 1);
