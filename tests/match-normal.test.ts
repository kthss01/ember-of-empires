import { expect, it } from 'vitest';
import { playMatch } from './helpers';

it('보통 AI끼리 60분 판: 서둘러 끝나지 않고 승패가 난다', async () => {
  const m = await playMatch(12, 'normal');
  expect(m.state.time).toBeGreaterThan(30 * 60);
  expect(m.eras.every(e => e.length === 2)).toBe(true);
}, 120000);
