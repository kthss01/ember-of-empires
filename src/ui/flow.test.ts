import { describe, expect, it } from 'vitest';
import { arena, done, game, hall, rich, run } from '../../tests/helpers';
import { recomputeTerritory } from '../sim/territory';
import { claimView, flowOf, rateText } from './flow';

describe('창고에 드나드는 양', () => {
  it('앞으로 1분을 실제로 돌린 것과 같고, 상태를 바꾸지 않는다', () => {
    const s = arena(), at = hall(s).pos;
    rich(s); done(s, 0, 'farm', { x: at.x + 12, z: at.z }); done(s, 0, 'market', { x: at.x, z: at.z + 14 });
    const forge = done(s, 0, 'workshop', { x: at.x - 12, z: at.z });
    forge.queue.push({ good: 'plank', left: 50, wait: 0 }); recomputeTerritory(s);
    const before = JSON.stringify(s), flow = flowOf(s, 0), was = { ...s.civs[0].stock };
    expect(JSON.stringify(s)).toBe(before);
    expect(flow.food).toBeGreaterThan(5); expect(flow.gold).toBeGreaterThan(3); expect(flow.plank).toBeGreaterThan(10); expect(flow.wood).toBeLessThan(-30);
    run(s, 60);
    for (const g of ['food', 'gold', 'plank', 'wood'] as const) expect(Math.abs(s.civs[0].stock[g] - was[g] - flow[g]!)).toBeLessThan(3.5);
  });
  it('적은 양은 소수로 적는다', () => { expect([rateText(0.3), rateText(12.4), rateText(-3)]).toEqual(['+0.3', '+12', '−3']); });
});

describe('봉화대 자리', () => {
  it('새로 얻는 칸과 그 안의 자원만 센다', () => {
    const s = game(), n = s.nodes.find(x => x.kind === 'wood' && s.tiles.length && claimView(s, 0, 'outpost', x.pos)!.tiles > 5)!, v = claimView(s, 0, 'outpost', n.pos)!;
    expect(v.goods.find(g => g.kind === 'wood')!.count).toBeGreaterThan(0);
    expect(claimView(s, 0, 'house', n.pos)).toBeNull(); expect(claimView(s, 0, 'outpost', hall(s).pos)!.tiles).toBeLessThan(v.tiles);
  });
});
