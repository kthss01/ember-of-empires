import { expect, it } from 'vitest';
import { playMatch } from './helpers';

it('가만히 있는 유저는 이기지 못하고, 첫 공방전에서 밀리지도 않는다', async () => {
  const m = await playMatch(21, 'easy', 2, 1);
  expect(m.state.winner).toBe(1);
  expect(m.state.time).toBeGreaterThan(20 * 60);
  expect(m.hallLow[1][0]).toBeGreaterThan(0.7);
}, 120000);
