import { describe, expect, it } from 'vitest';
import { SIEGE, TICK } from '../src/sim/config';
import { hurtBuilding, rousedOf } from '../src/sim/combat';
import { step } from '../src/sim/step';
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
  it('넷째 공방전부터 화톳마루만 더 크게 다친다', () => {
    const dealt = (round: number, type: 'hall' | 'house') => { const s = arena(); startSiege(s); s.siege.round = round; const b = type === 'hall' ? hall(s, 1) : makeBuilding(s, 1, 'house', { x: 0, z: 0 }, true), was = b.hp; hurtBuilding(s, b, 100, 0); return was - b.hp; };
    expect(dealt(3, 'hall')).toBeCloseTo(dealt(1, 'hall')); expect(dealt(4, 'hall')).toBeCloseTo(dealt(1, 'hall') * SIEGE.breach[3]); expect(dealt(5, 'hall')).toBeGreaterThan(dealt(4, 'hall')); expect(dealt(5, 'house')).toBeCloseTo(dealt(1, 'house'));
  });
  it('상처에는 한도가 있고, 다른 건물에는 남지 않는다', () => {
    const s = arena(); startSiege(s); s.civs[0].techs = [];
    const h = hall(s, 1), full = h.maxHp, b = makeBuilding(s, 1, 'house', { x: 0, z: 0 }, true), max = b.maxHp;
    for (let i = 0; i < 9; i++) { hurtBuilding(s, h, full * 0.3, 0); h.hp = h.maxHp; }
    expect(h.scar).toBeCloseTo(SIEGE.scar.max);
    hurtBuilding(s, b, 50, 0); expect(b.maxHp).toBe(max); expect(b.scar).toBeUndefined();
  });
});
describe('봉화대의 불', () => {
  const fell = (s: ReturnType<typeof arena>, b: ReturnType<typeof makeBuilding>) => { hurtBuilding(s, b, 1e5, 0); step(s, TICK); };
  it('하나 무너질 때마다 남은 봉화대가 한 배 반씩 단단해지고, 다른 건물과 다른 문명은 그대로다', () => {
    const s = arena(); startSiege(s); s.civs[0].techs = [];
    const posts = [0, 1, 2].map(i => makeBuilding(s, 1, 'outpost', { x: -30 + i * 14, z: 0 }, true)), mine = makeBuilding(s, 0, 'outpost', { x: 30, z: 0 }, true), house = makeBuilding(s, 1, 'house', { x: 0, z: 30 }, true);
    const hurt = (b: typeof house, by = 0) => { const hp = b.hp; hurtBuilding(s, b, 60, by); const d = hp - b.hp; b.hp = hp; return d; };
    expect(hurt(posts[2])).toBeCloseTo(60); fell(s, posts[0]); expect(hurt(posts[2])).toBeCloseTo(24); fell(s, posts[1]); expect(hurt(posts[2])).toBeCloseTo(15);
    expect(hurt(house)).toBeCloseTo(60); expect(hurt(mine, 1)).toBeCloseTo(60); expect(s.ruins).toHaveLength(2); expect(s.events.filter(e => e.text.includes('불이 올랐')).length).toBe(1); expect(JSON.parse(JSON.stringify(s.siege))).toEqual(s.siege);
  });
  it('다음 공방전에서는 다시 처음부터 센다', () => {
    const s = arena(); startSiege(s); s.civs[0].techs = []; const [a, b] = [0, 1].map(i => makeBuilding(s, 1, 'outpost', { x: i * 14, z: 0 }, true));
    fell(s, a); expect(rousedOf(s, b)).toBe(2.5); s.siege.until = s.time; step(s, TICK); expect(s.siege.phase).toBe('peace'); expect(rousedOf(s, b)).toBe(1);
  });
});
describe('탈것의 길', () => {
  it('사람이 지나는 좁은 틈을 충차는 돌아간다', () => {
    const s = arena(); s.buildings = [];
    // 가운데 폭 2.6m 틈만 남기고 늘어선 집
    for (const x of [-11.8, -4.8, 4.8, 11.8]) makeBuilding(s, 1, 'house', { x, z: 0 }, true);
    const from = { x: 0, z: -12 }, to = { x: 0, z: 12 }, who = { civId: 0, breach: false };
    expect(findPath(s, from, to, 1, who)).toEqual([]);
    const wide = findPath(s, from, to, 1, { ...who, wide: true });
    expect(wide.length).toBeGreaterThan(0);
    for (const p of wide) for (const b of s.buildings) expect(gap(b, p)).toBeGreaterThan(1.5);
  });
});
