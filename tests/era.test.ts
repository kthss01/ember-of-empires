import { describe, expect, it } from 'vitest';
import { BUILDINGS, ERAS, ERA_NAMES, UNIT } from '../src/sim/config';
import { researchSpeed } from '../src/sim/era';
import { applyCommand } from '../src/sim/step';
import { buildingLock, placementProblem, recomputeTerritory } from '../src/sim/territory';
import { makeUnit } from '../src/sim/world';
import { arena, done, game, hall, rich, run } from './helpers';

describe('시대', () => {
  it('진행도가 차면 다음 시대로 넘어가고 건물과 병사가 강해진다', () => {
    const s = game(), h = hall(s), soldier = s.units.find(u => u.civId === 0 && u.job === 'soldier')!;
    h.hp = h.maxHp / 2;
    s.civs[0].research = 0.9999;
    run(s, 1.1);
    expect(s.civs[0].era).toBe(1);
    expect(s.civs[0].research).toBeLessThan(0.1);
    expect(s.civs[1].era).toBe(0);
    expect(h.maxHp).toBeCloseTo(BUILDINGS.hall.hp * ERAS[1].buildingHp);
    expect(h.hp / h.maxHp).toBeCloseTo(0.5, 1);
    expect(soldier.maxHp).toBeGreaterThan(UNIT.soldierHp);
    expect(s.events.some(e => e.text.includes(ERA_NAMES[1]))).toBe(true);
  });

  it('마지막 시대에서는 더 오르지 않는다', () => {
    const s = arena();
    s.civs[0].era = 1; s.civs[0].research = 0.9999;
    run(s, 3);
    expect(s.civs[0]).toMatchObject({ era: 2, research: 1 });
  });

  it('인구, 영토, 벼림터가 연구를 빠르게 한다', () => {
    const s = game(), h = hall(s).pos, first = researchSpeed(s, 0);
    for (let i = 0; i < 8; i++) makeUnit(s, 0, s.squads[0].id, 'gatherer', h);
    const people = researchSpeed(s, 0);
    done(s, 0, 'outpost', { x: h.x + 30, z: h.z }); recomputeTerritory(s);
    const land = researchSpeed(s, 0);
    done(s, 0, 'workshop', { x: h.x, z: h.z + 12 });
    expect(people).toBeGreaterThan(first);
    expect(land).toBeGreaterThan(people);
    expect(researchSpeed(s, 0)).toBeGreaterThan(land);
  });

  it('시대가 오르면 더 빨리 캔다', () => {
    const mined = (era: 0 | 2) => {
      const s = game(); s.civs[0].era = era; s.civs[1].aiThinkAt = 1e9;
      const total = () => s.nodes.reduce((n, x) => n + x.amount, 0), before = total();
      run(s, 40);
      return before - total();
    };
    expect(mined(2)).toBeGreaterThan(mined(0));
  });

  it('이른 시대의 건물은 이유와 함께 거절하고, 시대가 되면 지을 수 있다', () => {
    const s = arena(), h = hall(s).pos, at = { x: h.x + 12, z: h.z };
    rich(s);
    expect(applyCommand(s, { type: 'place', civId: 0, building: 'tower', at })).toBe("'돌터' 시대부터 지을 수 있습니다");
    s.civs[0].era = 1;
    expect(applyCommand(s, { type: 'place', civId: 0, building: 'tower', at })).toBeNull();
  });

  it('시대마다 지을 수 있는 수가 다르다', () => {
    const s = arena(), h = hall(s).pos;
    rich(s);
    done(s, 0, 'barracks', { x: h.x + 12, z: h.z });
    expect(placementProblem(s, 0, 'barracks', { x: h.x, z: h.z - 12 })).toMatch(/1개까지.*돌터/);
    s.civs[0].era = 1;
    expect(buildingLock(s, 0, 'barracks')).toBeNull();
    expect(placementProblem(s, 0, 'barracks', { x: h.x, z: h.z - 12 })).toBeNull();
  });
});
