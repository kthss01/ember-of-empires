import { describe, expect, it } from 'vitest';
import { SIEGE } from '../src/sim/config';
import { hurtBuilding } from '../src/sim/combat';
import { findPath } from '../src/sim/nav';
import { victories } from '../src/sim/victory';
import { makeBuilding } from '../src/sim/world';
import { gap } from '../src/sim/shape';
import { arena, hall, startSiege } from './helpers';

describe('화톳마루의 상처', () => {
  it('입은 피해의 일부는 고쳐도 낫지 않고, 정복 진행에 남는다', () => {
    const s = arena(); startSiege(s);
    const h = hall(s, 1), full = h.maxHp;
    hurtBuilding(s, h, full * 0.5, 0);
    expect(h.hp).toBeCloseTo(full * 0.5); expect(h.scar).toBeCloseTo(0.5 * SIEGE.scar.share);
    h.hp = h.maxHp; // 다 고쳤을 때
    expect(h.maxHp).toBeCloseTo(full * (1 - 0.5 * SIEGE.scar.share));
    expect(victories(s, 0).find(v => v.kind === 'conquest')!.share).toBeCloseTo(0.5 * SIEGE.scar.share);
  });
  it('상처에는 한도가 있고, 다른 건물에는 남지 않는다', () => {
    const s = arena(); startSiege(s); s.civs[0].techs = [];
    const h = hall(s, 1), full = h.maxHp, b = makeBuilding(s, 1, 'house', { x: 0, z: 0 }, true), max = b.maxHp;
    for (let i = 0; i < 9; i++) { hurtBuilding(s, h, full * 0.3, 0); h.hp = h.maxHp; }
    expect(h.scar).toBeCloseTo(SIEGE.scar.max);
    hurtBuilding(s, b, 50, 0); expect(b.maxHp).toBe(max); expect(b.scar).toBeUndefined();
  });
});
describe('탈것의 길', () => {
  it('사람이 지나는 좁은 틈을 충차는 돌아간다', () => {
    const s = arena(); s.buildings = [];
    // 가운데 폭 2.4m 틈만 남기고 늘어선 집
    for (const x of [-9.6, -3.6, 3.6, 9.6]) makeBuilding(s, 1, 'house', { x, z: 0 }, true);
    const from = { x: 0, z: -12 }, to = { x: 0, z: 12 }, who = { civId: 0, breach: false };
    expect(findPath(s, from, to, 1, who)).toEqual([]);
    const wide = findPath(s, from, to, 1, { ...who, wide: true });
    expect(wide.length).toBeGreaterThan(0);
    for (const p of wide) for (const b of s.buildings) expect(gap(b, p)).toBeGreaterThan(1.5);
  });
});
