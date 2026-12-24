import { BUILDINGS } from './config';
import { isBeast } from './items';
import type { GameState, Order, Squad, Vec2 } from './types';
import { dist } from './util';

/** 가리킨 곳에 적이 있으면 공격, 아니면 지키기 */
export function orderAt(state: GameState, squad: Squad, at: Vec2): Order {
  const foe = state.buildings.some(b => b.civId !== squad.civId && dist(b.pos, at) < BUILDINGS[b.type].radius + 5)
    || state.camps.some(c => !c.cleared && dist(c.pos, at) < 7)
    || state.units.some(u => u.civId !== squad.civId && u.activity !== 'down' && !isBeast(u.kind) && dist(u.pos, at) < 6);
  return { type: foe ? 'attack' : 'guard', at: { ...at } };
}
export function describeOrder(o: Order): string {
  switch (o.type) {
    case 'auto': return '우리 땅을 지키는 중';
    case 'guard': return '그 자리를 지키는 중';
    case 'attack': return '공격하러 가는 중';
    case 'follow': return '나를 따라오는 중';
  }
}
