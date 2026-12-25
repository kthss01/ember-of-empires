import { GOOD_NAMES, LOT, PRICES } from './goods';
import { stationNear } from './craft';
import type { Building, Civ, Era, GameState, Good, Unit } from './types';
import { ERA_NAMES } from './config';

/** 사고팔 때마다 움직이는 시세. spread는 살 때 더 내고 팔 때 덜 받는 비율, back은 1초마다 기준 값으로 돌아오는 비율 */
export const MARKET = { up: 1.09, down: 0.92, back: 0.004, min: 0.4, max: 3, buy: 1.15, sell: 0.75 };
/** 이 시대부터 장터에 나온다. 적지 않은 것은 처음부터 */
const SINCE: Partial<Record<Good, Era>> = { iron: 2, steel: 2, powder: 2, coal: 3, parts: 3, oil: 4, fuel: 4, circuit: 4 };

/** 하나의 지금 시세 (금) */
export const priceOf = (civ: Civ, good: Good): number => civ.prices[good] ?? PRICES[good] ?? 0;
/** 한 묶음(LOT)을 사는 데 드는 금이나 팔아서 받는 금. 장터를 올려 지으면 차이가 줄어든다. */
export function lotPrice(civ: Civ, good: Good, buy: boolean, market: Building | null = null): number {
  const value = priceOf(civ, good) * (LOT[good] ?? 0), step = (market?.level ?? 1) - 1;
  return buy ? Math.ceil(value * (MARKET.buy - step * 0.05)) : Math.floor(value * (MARKET.sell + step * 0.06));
}
/** 시세가 기준 값으로 천천히 돌아온다. 1초에 한 번 */
export function settle(good: Good, price: number): number {
  const base = PRICES[good] ?? price;
  return Math.abs(price - base) < base * 0.002 ? base : price + (base - price) * MARKET.back;
}
export function tradeCommand(state: GameState, u: Unit, good: Good, buy: boolean): string | null {
  const civ = state.civs[u.civId], base = PRICES[good], lot = LOT[good], market = stationNear(state, u, 'market');
  if (!base || !lot) return '사고팔 수 없는 물건입니다';
  if (!market) return '장터 가까이에서 사고팔 수 있습니다';
  if (civ.era < (SINCE[good] ?? 0)) return `${GOOD_NAMES[good]}은(는) '${ERA_NAMES[SINCE[good]!]}' 시대부터 장터에 나옵니다`;
  const gold = lotPrice(civ, good, buy, market);
  if (buy ? civ.stock.gold < gold : civ.stock[good] < lot) return buy ? '금이 모자랍니다' : `${GOOD_NAMES[good]} ${lot}개가 있어야 팔 수 있습니다`;
  civ.stock.gold += buy ? -gold : gold;
  civ.stock[good] += buy ? lot : -lot;
  civ.prices[good] = Math.min(base * MARKET.max, Math.max(base * MARKET.min, priceOf(civ, good) * (buy ? MARKET.up : MARKET.down)));
  civ.deeds.traded++;
  return null;
}
