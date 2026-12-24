import { expect, it } from 'vitest';
import { playMatch } from './helpers';

it('쉬움 AI끼리 60분 판: 시대는 15분과 35분 무렵, 첫 공방전은 13분에 온다', async () => {
  const m = await playMatch(3, 'easy');
  for (const [first, second] of m.eras) {
    expect(first / 60).toBeGreaterThan(12); expect(first / 60).toBeLessThan(18);
    expect(second / 60).toBeGreaterThan(30); expect(second / 60).toBeLessThan(40);
  }
  expect(m.sieges[0] / 60).toBeCloseTo(13, 1);
  expect(m.state.time).toBeGreaterThan(30 * 60);
}, 120000);
