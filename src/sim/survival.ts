import { ERA_NAMES, FIRES, HERO, SURVIVAL } from './config';
import { isNight } from './clock';
import { note } from './combat';
import { payCost, scaleCost } from './goods';
import { linkPower } from './links';
import { DISHES } from './items';
import type { Lookup } from './lookup';
import { stationNear } from './craft';
import { gap } from './shape';
import { powerOf, warmOf } from './stats';
import { knows } from './techs';
import { canAfford } from './territory';
import type { Command, Cost, DishId, GameState, Unit } from './types';
import { pushEvent } from './util';

/** 몸을 녹일 수 있는 우리 불 곁인가 */
export const byFire = (L: Lookup, u: Unit, lit = false): boolean => L.buildings[u.civId].some(b => b.progress >= 1 && (lit || FIRES[b.type] !== undefined) && gap(b, u.pos) < (FIRES[b.type] ?? 5));
/** 지금 1초마다 바뀌는 온기. 밤에는 겉옷과 음식이 막아 주는 만큼 덜 식는다. */
export function warmthRate(state: GameState, L: Lookup, u: Unit): number {
  if (byFire(L, u, knows(state.civs[u.civId], 'electric'))) return SURVIVAL.warmPerSec;
  return isNight(state.time) ? -(SURVIVAL.coldPerMin / 60) * (1 - warmOf(state, u)) : SURVIVAL.sunPerSec;
}
/** 배고픔, 밤의 추위, 음식 효과 (1초에 한 번) */
export function stepSurvival(state: GameState, L: Lookup): void {
  if (state.mode === 'duel') return;
  if (isNight(state.time) && !isNight(state.time - 1)) pushEvent(state, '밤이 됐습니다. 겉옷을 입거나 불 곁에 머무르세요.');
  for (const u of L.heroes) {
    if (u.meal && u.meal.until <= state.time) u.meal = null;
    if (u.activity === 'down') continue;
    const fed = u.fed, warmth = u.warmth, busy = state.time - Math.max(u.workedAt, u.foughtAt) < 3;
    u.fed = Math.max(0, fed - (SURVIVAL.hungerPerMin / 60) * (busy ? SURVIVAL.toil : 1) * (powerOf(state, u.civId, 'garden') ? 0.7 : 1));
    u.warmth = Math.min(100, Math.max(0, warmth + warmthRate(state, L, u)));
    if (u.bot) continue;
    if (fed >= SURVIVAL.weak && u.fed < SURVIVAL.weak) pushEvent(state, '배가 고파 느려집니다. 화덕에서 요리해 드세요.', u.civId);
    if (warmth >= SURVIVAL.weak && u.warmth < SURVIVAL.weak) pushEvent(state, '몸이 얼어 느려집니다. 불 곁으로 가세요.', u.civId);
    if (fed > 0 && u.fed <= 0) pushEvent(state, '굶주려 힘이 빠졌습니다. 상처도 낫지 않습니다.', u.civId);
    if (warmth > 0 && u.warmth <= 0) pushEvent(state, '온몸이 얼어붙었습니다. 상처도 낫지 않습니다.', u.civId);
  }
}
/** 이 화덕에서 드는 재료. 밭 곁의 화덕은 덜 든다. */
export function cookCost(state: GameState, u: Unit, dish: DishId): Cost {
  const fire = stationNear(state, u, 'cookfire'), off = fire ? linkPower(state, fire, 'cook') : 0;
  return off ? scaleCost(DISHES[dish].cost, 1 - off) : DISHES[dish].cost;
}
export function cookCommand(state: GameState, u: Unit, cmd: Extract<Command, { type: 'cook' | 'eat' }>): string | null {
  const dish = DISHES[cmd.dish], stock = state.civs[u.civId].stock, have = u.dishes[cmd.dish] ?? 0;
  if (!dish) return '없는 요리입니다';
  if (cmd.type === 'cook') {
    if (state.civs[u.civId].era < dish.era) return `'${ERA_NAMES[dish.era]}' 시대부터 만들 수 있습니다`;
    if (!stationNear(state, u, 'cookfire')) return '화덕 가까이에서 요리할 수 있습니다';
    if (have >= SURVIVAL.dishes) return '이 요리를 더 들 수 없습니다';
    const cost = cookCost(state, u, cmd.dish);
    if (!canAfford(stock, cost)) return '재료가 모자랍니다';
    payCost(stock, cost); u.dishes[cmd.dish] = have + 1;
    return null;
  }
  if (have < 1) return '들고 있는 요리가 없습니다';
  if (state.time - u.foughtAt < HERO.calm) return '싸우는 동안에는 먹을 수 없습니다';
  if (have === 1) delete u.dishes[cmd.dish]; else u.dishes[cmd.dish] = have - 1;
  u.fed = Math.min(100, u.fed + dish.fed);
  u.meal = { dish: cmd.dish, until: state.time + dish.seconds };
  if (dish.heal) {
    const gain = Math.min(u.maxHp - u.hp, u.maxHp * dish.heal);
    u.hp += gain;
    if (gain >= 1) note(state, { at: u.pos, kind: 'heal', amount: Math.round(gain), by: u.id, to: u.id });
  }
  return null;
}
