import { expect, it } from 'vitest';
import { playMatch } from './helpers';

it('네 문명이 겨루는 판도 값이 깨지지 않고 끝난다', async () => {
  const m = await playMatch(31, 'normal', 4);
  expect(m.state.time).toBeGreaterThan(20 * 60);
}, 180000);
