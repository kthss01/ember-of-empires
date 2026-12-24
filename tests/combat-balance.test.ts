import { describe, expect, it } from 'vitest';
import type { WeaponKind } from '../src/sim/types';
import { series, TIER_WEAPONS } from './combat-duel';

// 코드로 붙이는 1:1. 사람마다 다르므로 넉넉한 범위만 지킨다. 자세한 표는 docs/07-combat.md에 있다.
describe('같은 등급 무기의 1:1', () => {
  for (const tier of [1, 2, 3] as const) it(`${tier}등급: 4~12초에 끝나고 어느 무기도 압도하지 않는다`, () => {
    const ws = TIER_WEAPONS(tier), won: Partial<Record<WeaponKind, number[]>> = {};
    for (let i = 0; i < ws.length; i++) for (let j = i + 1; j < ws.length; j++) {
      const r = series(ws[i], ws[j], tier, 24, true);
      expect(r.mean, `${ws[i]} 대 ${ws[j]}`).toBeGreaterThan(4); expect(r.mean, `${ws[i]} 대 ${ws[j]}`).toBeLessThan(12);
      (won[ws[i]] ??= []).push(r.win); (won[ws[j]] ??= []).push(1 - r.win);
    }
    for (const w of ws) { const n = won[w]!, mean = n.reduce((x, y) => x + y, 0) / n.length; expect(mean, w).toBeGreaterThan(0.3); expect(mean, w).toBeLessThan(0.7); }
  }, 60000);
});
