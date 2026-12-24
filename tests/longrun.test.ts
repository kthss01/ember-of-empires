import { describe, expect, it } from 'vitest';
import { TICK } from '../src/sim/config';
import { step } from '../src/sim/step';
import { createGame } from '../src/sim/world';

describe('긴 판', () => {
  it('AI끼리 60분을 돌려도 값이 깨지지 않고 승패가 난다', () => {
    const s = createGame({ seed: 3, civs: [{ factionId: 'irang', heroes: 0 }, { factionId: 'seori', heroes: 0 }] });
    for (let i = 0; i < 3601 / TICK && s.winner === null; i++) step(s, TICK);
    expect(s.winner).not.toBeNull();
    expect(s.units.every(u => Number.isFinite(u.pos.x) && Number.isFinite(u.pos.z))).toBe(true);
    expect(s.civs.every(c => c.stock.wood >= -1e-6 && c.stock.stone >= -1e-6 && c.stock.food >= -1e-6)).toBe(true);
  }, 60000);
});
