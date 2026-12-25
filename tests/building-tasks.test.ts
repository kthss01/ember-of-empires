import { describe, expect, it } from 'vitest';
import { stageNeeds, stageOf, taskFor, tasksOf, workOn } from '../src/sim/build';
import { BUILDINGS, STAGES, TASKS, TICK } from '../src/sim/config';
import { costEntries, partBy, startCost } from '../src/sim/goods';
import { gap } from '../src/sim/shape';
import { applyCommand, step } from '../src/sim/step';
import { placementProblem } from '../src/sim/territory';
import { dist } from '../src/sim/util';
import { makeBuilding, makeUnit } from '../src/sim/world';
import type { Building, BuildingType, Unit, Vec2 } from '../src/sim/types';
import { arena, hero, input, rich, run } from './helpers';

const TYPES = (Object.keys(BUILDINGS) as BuildingType[]).filter(t => t !== 'hall');
const AT = { x: -20, z: 48 };
const site = (type: BuildingType, rot = 0) => { const s = arena(); rich(s); const u = hero(s), b = makeBuilding(s, 0, type, AT, false, rot); u.pos = { x: AT.x, z: AT.z + 9 }; return { s, u, b }; };
const seconds = (type: BuildingType, move: (b: Building, us: Unit[], i: number) => void, people = 1): number => {
  const { s, u, b } = site(type), us = [u]; let t = 0;
  while (us.length < people) { const o = makeUnit(s, 0, 'hero', { x: AT.x - 5, z: AT.z }); o.hero ??= structuredClone(u.hero); us.push(o); }
  while (b.progress < 1 && t < 900) { us.forEach((o, i) => { move(b, us, i); o.activity = 'build'; o.workedAt = s.time; }); for (const o of us) if (b.progress < 1) workOn(s, o, b, TICK); s.time += TICK; t += TICK; }
  return t;
};
/** 일감을 따라 걷는 사람. 한 걸음에 5.6m/s */
const walker = (b: Building, us: Unit[], i: number) => {
  const tasks = tasksOf(b), others = us.filter((_, k) => k !== i).map(o => taskFor(tasks, o.pos)?.index), open = tasks.filter((t, k) => t.done < 1 && !others.includes(k)), goal = (open.length ? open : tasks.filter(t => t.done < 1)).sort((x, y) => dist(x.at, us[i].pos) - dist(y.at, us[i].pos))[0], p = us[i].pos;
  if (!goal) return; const d = dist(goal.at, p), k = Math.min(1, (5.6 * TICK) / Math.max(d, 0.01)); if (d > 1) us[i].pos = { x: p.x + (goal.at.x - p.x) * k, z: p.z + (goal.at.z - p.z) * k };
};
const still = (at: Vec2) => (_: Building, us: Unit[], i: number) => { us[i].pos = { ...at }; };

describe('단계마다 다른 자재', () => {
  it('네 단계의 몫을 더하면 비용과 같고, 어느 건물이나 터에 드는 것이 있다', () => {
    for (const t of TYPES) for (const [g] of costEntries(BUILDINGS[t].cost)) { let last = 0; for (let i = 0; i < 4; i++) { expect(partBy(g, i)).toBeGreaterThanOrEqual(last - 1e-9); last = partBy(g, i); } expect(last).toBe(1); }
    for (const t of TYPES) expect(costEntries(startCost(t)).length, t).toBeGreaterThan(0);
  });
  it('돌은 터와 벽에, 나무는 뼈대와 지붕에 들어간다', () => {
    const { s, u, b } = site('workshop'); u.pos = { x: AT.x, z: AT.z + 5 }; s.civs[0].stock.wood = startCost('workshop').wood!;
    for (let i = 0; i < 600; i++) workOn(s, u, b, TICK);
    expect(b.progress).toBeCloseTo(STAGES[0].upto); expect(stageOf(b)).toBe(1); expect(b.delivered.stone).toBeCloseTo(22.5); expect(stageNeeds(b)).toEqual({ wood: expect.closeTo(55 * 0.55) });
    s.civs[0].stock.wood = 100; s.civs[0].stock.stone = 0; for (let i = 0; i < 600; i++) workOn(s, u, b, TICK);
    expect(b.progress).toBeCloseTo(STAGES[1].upto); expect(stageNeeds(b)).toEqual({ stone: expect.closeTo(22.5) });
  });
  it('터를 닦을 만큼만 있으면 놓을 수 있다', () => {
    const s = arena(), stock = s.civs[0].stock; for (const g in stock) stock[g as 'wood'] = 0;
    stock.wood = 6.8; expect(placementProblem(s, 0, 'house', AT)).toBeNull(); stock.wood = 6; expect(placementProblem(s, 0, 'house', AT)).toMatch('자재');
  });
});

describe('일감', () => {
  it('일감은 건물 밖 손이 닿는 곳에 있고, 돌려 놓으면 함께 돈다', () => {
    for (const t of TYPES) for (const rot of [0, 0.7]) for (const p of [0, 0.3, 0.6, 0.9]) {
      const { b } = site(t, rot); b.progress = p; const tasks = tasksOf(b); expect(tasks, t).toHaveLength(TASKS[t][stageOf(b)]);
      for (const k of tasks) { expect(gap(b, k.at), t).toBeGreaterThan(0.45); expect(gap(b, k.at), t).toBeLessThan(2.4); }
    }
  });
  it('가까운 일감부터 하나씩 끝나고, 진행은 뒤로 가지 않는다', () => {
    const { s, u, b } = site('workshop'); b.progress = 0.2; b.delivered = { ...BUILDINGS.workshop.cost }; u.pos = { ...tasksOf(b)[2].at }; let last = 0.2;
    while (stageOf(b) === 1) { workOn(s, u, b, TICK); expect(b.progress).toBeGreaterThan(last); last = b.progress; const t = tasksOf(b); if (stageOf(b) === 1 && t.some(x => x.done > 0)) { expect(t[2].done).toBeGreaterThan(0); expect(t.filter(x => x.done > 0 && x.done < 1).length).toBeLessThan(2); } }
    expect(b.tasks).toBeUndefined(); expect(b.progress).toBeCloseTo(0.5);
  });
  it('저장했다 불러와도 짓던 일감이 그대로다', () => {
    const { s, u, b } = site('house'); u.pos = { ...tasksOf(b)[0].at }; applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ work: true }) }); run(s, 1.5);
    expect(b.tasks).toHaveLength(2); const t = JSON.parse(JSON.stringify(s)); for (let i = 0; i < 100; i++) { step(s, TICK); step(t, TICK); } expect(t).toEqual(s);
  });
  it('자재가 넉넉해도 자원은 0 아래로 내려가지 않고, 큰 힘은 다음 일감으로 넘친다', () => {
    const { s, u, b } = site('house'); b.delivered = { ...BUILDINGS.house.cost }; workOn(s, u, b, 5); expect(b.progress).toBeCloseTo(STAGES[0].upto); expect(Object.values(s.civs[0].stock).every(n => n >= 0)).toBe(true);
  });
});

describe('짓는 때', () => {
  it('일감을 따라 걸으면 예전보다 빠르고, 한자리에 서서 해도 조금만 느리다', () => {
    for (const t of ['house', 'workshop', 'outpost', 'barracks', 'wall'] as const) {
      const work = BUILDINGS[t].work, front = { x: AT.x, z: AT.z + 6 }, slow = seconds(t, still(front)), fast = seconds(t, walker);
      // 자재를 나르는 때가 조금 더 든다.
      expect(slow, `${t} 서서`).toBeLessThan(work * 1.12 + 4 + costEntries(BUILDINGS[t].cost).reduce((n, [, v]) => n + v, 0) / 14); expect(fast, `${t} 걸어서`).toBeLessThanOrEqual(slow + 0.1);
    }
  });
  it('둘이 다른 일감을 맡으면 절반 넘게 줄고, 같은 일감에 붙으면 덜 준다', () => {
    const one = seconds('barracks', walker), two = seconds('barracks', walker, 2), same = seconds('barracks', still({ x: AT.x, z: AT.z + 6 }), 2), alone = seconds('barracks', still({ x: AT.x, z: AT.z + 6 }));
    expect(two).toBeLessThan(one * 0.62); expect(same).toBeGreaterThan(alone * 0.65); expect(same).toBeLessThan(alone);
  });
});
