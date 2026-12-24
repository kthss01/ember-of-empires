import { BUILDINGS, RESOURCE_NAMES } from './config';
import type { GameState, Order, Squad, Vec2 } from './types';
import { dist, nearest } from './util';

/** 가리킨 곳에 무엇이 있는지 보고 조의 직업에 맞는 명령을 고른다. */
export function orderAt(state: GameState, squad: Squad, at: Vec2): Order {
  if (squad.job === 'gatherer') {
    const n = nearest(state.nodes, at, 9);
    if (n) return { type: 'gather', kind: n.kind, at: { ...n.pos } };
  }
  if (squad.job === 'builder') {
    const b = nearest(state.buildings, at, 9, x => x.civId === squad.civId && x.progress < 1);
    if (b) return { type: 'build', siteId: b.id };
  }
  if (squad.job === 'soldier') {
    const foe = state.buildings.some(b => b.civId !== squad.civId && dist(b.pos, at) < BUILDINGS[b.type].radius + 5)
      || state.units.some(u => u.civId !== squad.civId && u.activity !== 'down' && dist(u.pos, at) < 6);
    if (foe) return { type: 'attack', at: { ...at } };
  }
  return { type: 'guard', at: { ...at } };
}

export function describeOrder(o: Order): string {
  switch (o.type) {
    case 'auto': return '알아서 일하는 중';
    case 'gather': return `${RESOURCE_NAMES[o.kind]} 채집`;
    case 'build': return '지정한 건물 짓기';
    case 'guard': return '지정한 곳 지키기';
    case 'attack': return '공격 중';
    case 'follow': return '나를 따라오는 중';
  }
}
