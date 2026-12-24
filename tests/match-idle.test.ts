import { expect, it } from 'vitest';
import { playMatch } from './helpers';

it('가만히 있는 유저는 이기지 못하고, 10분 안에 지지도 않는다', () => {
  const m = playMatch(21, 'easy', 2, 1);
  expect(m.state.winner).toBe(1);
  expect(m.state.time).toBeGreaterThan(20 * 60);
}, 120000);
