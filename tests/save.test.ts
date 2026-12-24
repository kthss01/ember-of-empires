import { expect, it } from 'vitest';
import type { GameState } from '../src/sim/types';
import { SIEGE } from '../src/sim/config';
import { game, run } from './helpers';

it('공방전 도중에 저장했다가 불러와도 똑같이 이어진다', () => {
  const a = game(5, 'normal');
  run(a, SIEGE.starts[0] + 40);
  expect(a.siege.phase).toBe('active');
  const b = JSON.parse(JSON.stringify(a)) as GameState;
  run(a, 60); run(b, 60);
  expect(JSON.stringify(b)).toBe(JSON.stringify(a));
}, 60000);
