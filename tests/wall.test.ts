import { describe, expect, it } from 'vitest';
import { findPath } from '../src/sim/nav';
import { along, gap } from '../src/sim/shape';
import { applyCommand } from '../src/sim/step';
import { placementProblem, recomputeTerritory, snapBarrier } from '../src/sim/territory';
import type { GameState, Vec2 } from '../src/sim/types';
import { makeUnit } from '../src/sim/world';
import { arena, done, game, hall, hero, input, rich, run, startSiege } from './helpers';

/** at을 가운데로 rot 방향으로 늘어선 성벽 n개. gateAt번째는 성문 */
function line(s: GameState, civId: number, at: Vec2, rot: number, n: number, gateAt = -1) {
  const d = along(rot);
  return Array.from({ length: n }, (_, i) => {
    const k = (i - (n - 1) / 2) * 3.5;
    return done(s, civId, i === gateAt ? 'gate' : 'wall', { x: at.x + d.x * k, z: at.z + d.z * k }, rot);
  });
}
/** 영웅이 from에서 to 쪽으로 seconds초 걸은 뒤의 자리 */
function walk(s: GameState, from: Vec2, dir: Vec2, seconds: number): Vec2 {
  const h = hero(s); h.pos = { ...from };
  applyCommand(s, { type: 'heroInput', unitId: h.id, input: input({ dir }) });
  run(s, seconds);
  return h.pos;
}
const squadOf = (s: GameState, civId: number, job: string) => s.squads.find(q => q.civId === civId && q.job === job)!;

describe('성벽과 성문', () => {
  it.each([0, 0.6, Math.PI / 2, 2.5])('성벽은 놓은 방향(%f) 그대로 길을 막는다', rot => {
    const s = arena(), across = { x: Math.sin(rot), z: Math.cos(rot) };
    line(s, 0, { x: 0, z: 0 }, rot, 5);
    const p = walk(s, { x: -across.x * 5, z: -across.z * 5 }, across, 3);
    expect(p.x * across.x + p.z * across.z).toBeLessThan(-0.9);
  });

  it('성벽 끝을 돌아서는 지나갈 수 있다', () => {
    const s = arena();
    line(s, 0, { x: 0, z: 0 }, 0, 1);
    expect(walk(s, { x: 3, z: -4 }, { x: 0, z: 1 }, 2).z).toBeGreaterThan(4);
  });

  it('성문은 같은 문명만 지나간다', () => {
    const mine = arena(), theirs = arena();
    line(mine, 0, { x: 0, z: 0 }, 0, 5, 2); line(theirs, 1, { x: 0, z: 0 }, 0, 5, 2);
    expect(walk(mine, { x: 0, z: -4 }, { x: 0, z: 1 }, 2).z).toBeGreaterThan(4);
    expect(walk(theirs, { x: 0, z: -4 }, { x: 0, z: 1 }, 2).z).toBeLessThan(-0.9);
  });

  it('짓는 중인 성벽은 길을 막지 않는다', () => {
    const s = arena(), [w] = line(s, 0, { x: 0, z: 0 }, 0, 1);
    w.progress = 0.5;
    expect(walk(s, { x: 0, z: -4 }, { x: 0, z: 1 }, 2).z).toBeGreaterThan(4);
  });

  it('NPC는 긴 성벽을 돌아가고, 우리 성문이 있으면 성문으로 지나간다', () => {
    for (const gate of [-1, 4]) {
      const s = arena(), walls = line(s, 0, { x: 0, z: 0 }, 0, 9, gate), q = squadOf(s, 0, 'builder');
      const crew = Array.from({ length: 6 }, (_, i) => makeUnit(s, 0, q.id, 'builder', { x: i - 3, z: -6 }));
      applyCommand(s, { type: 'squadOrder', civId: 0, squadId: q.id, order: { type: 'guard', at: { x: 0, z: 6 } } });
      let climbed = false;
      for (let i = 0; i < 40; i++) { run(s, 0.5); climbed ||= crew.some(u => walls.some(w => w.type === 'wall' && gap(w, u.pos) < 0.1)); }
      expect(crew.every(u => u.pos.z > 2)).toBe(true);
      expect(climbed).toBe(false);
    }
  });

  it('문 없이 둘러싸도 우리 일꾼은 갇히지 않는다', () => {
    const s = game(), h = hall(s).pos;
    s.civs[1].aiThinkAt = 1e9;
    for (let side = 0; side < 4; side++) {
      const a = (side * Math.PI) / 2;
      line(s, 0, { x: h.x + Math.sin(a) * 14, z: h.z + Math.cos(a) * 14 }, a, 8);
    }
    const before = { ...s.civs[0].stock };
    run(s, 120);
    const after = s.civs[0].stock;
    expect(after.wood + after.stone + after.food).toBeGreaterThan(before.wood + before.stone + before.food + 30);
  });

  it('공격하는 병사는 공방전에서 막힌 성벽을 부수고, 평화 때는 부수지 않는다', () => {
    const s = arena(), h = hall(s, 1).pos, q = squadOf(s, 0, 'soldier');
    const ring = [0, 1, 2, 3].flatMap(side => {
      const a = (side * Math.PI) / 2;
      return line(s, 1, { x: h.x + Math.sin(a) * 14, z: h.z + Math.cos(a) * 14 }, a, 8, side === 0 ? 3 : -1);
    });
    const troop = Array.from({ length: 12 }, (_, i) => makeUnit(s, 0, q.id, 'soldier', { x: h.x - 24, z: h.z + i - 6 }));
    for (const u of troop) u.hp = u.maxHp = 1e6;
    applyCommand(s, { type: 'squadOrder', civId: 0, squadId: q.id, order: { type: 'attack', at: h } });
    run(s, 20);
    expect(ring.every(b => b.hp === b.maxHp)).toBe(true);
    startSiege(s); run(s, 90);
    expect(ring.some(b => b.hp <= 0)).toBe(true);
    expect(ring.filter(b => b.hp <= 0).length).toBeLessThan(6);
    expect(hall(s, 1)?.hp ?? 0).toBeLessThan(hall(s, 1)?.maxHp ?? 1);
  });

  it('막힌 곳이 없으면 길을 꺾지 않는다', () => {
    const s = arena();
    expect(findPath(s, { x: 0, z: 0 }, { x: 20, z: 5 }, 1, { civId: 0, breach: false })).toEqual([]);
  });

  it('성벽과 성문을 명령으로 끝이 맞닿게 이어 놓으면 틈이 없다', () => {
    const s = arena(), h = hall(s).pos, rot = 0.4, d = along(rot), across = { x: Math.sin(rot), z: Math.cos(rot) };
    rich(s);
    const mid = { x: h.x - across.x * 13, z: h.z - across.z * 13 };
    for (const [i, building] of (['wall', 'gate', 'wall', 'wall'] as const).entries()) {
      const k = (i - 1.5) * 3.5;
      expect(applyCommand(s, { type: 'place', civId: 0, building, rot, at: { x: mid.x + d.x * k, z: mid.z + d.z * k } })).toBeNull();
    }
    for (const b of s.buildings) b.progress = 1;
    const foe = makeUnit(s, 1, null, 'gatherer', mid, true); // 상대 문명의 영웅
    for (const k of [-3.5, 0, 3.5]) { // 이음매마다 뚫고 나가 본다.
      foe.hp = foe.maxHp = 1e6;
      foe.pos = { x: mid.x + d.x * k - across.x * 4, z: mid.z + d.z * k - across.z * 4 };
      applyCommand(s, { type: 'heroInput', unitId: foe.id, input: input({ dir: across }) });
      run(s, 2);
      expect((foe.pos.x - mid.x) * across.x + (foe.pos.z - mid.z) * across.z).toBeLessThan(-0.9);
    }
  });

  it('성벽은 끝을 맞대거나 모서리로 이을 수 있고 겹칠 수는 없다', () => {
    const s = arena(), h = hall(s).pos, at = { x: h.x + 12, z: h.z };
    rich(s); recomputeTerritory(s);
    done(s, 0, 'wall', at, Math.PI / 2);
    expect(placementProblem(s, 0, 'wall', { x: at.x, z: at.z + 1.5 }, Math.PI / 2)).toMatch(/겹칩니다/);
    for (const rot of [Math.PI / 2, 0, Math.PI / 4]) {
      const p = snapBarrier(s, 0, { x: at.x + (rot ? 0.3 : 1.6), z: at.z + 3.2 }, rot);
      expect(p).not.toEqual({ x: at.x + (rot ? 0.3 : 1.6), z: at.z + 3.2 });
      expect(placementProblem(s, 0, 'wall', p, rot)).toBeNull();
    }
  });

  it('우리 건물을 허물면 자재 절반을 돌려받고, 남의 건물과 화톳마루는 허물 수 없다', () => {
    const s = arena(), w = done(s, 0, 'wall', { x: 0, z: 0 }), foe = done(s, 1, 'wall', { x: 9, z: 0 }), stone = s.civs[0].stock.stone;
    expect(applyCommand(s, { type: 'demolish', civId: 0, buildingId: foe.id })).toMatch(/우리 건물/);
    expect(applyCommand(s, { type: 'demolish', civId: 0, buildingId: hall(s).id })).toMatch(/화톳마루/);
    expect(applyCommand(s, { type: 'demolish', civId: 0, buildingId: w.id })).toBeNull();
    expect(s.buildings).not.toContain(w);
    expect(s.civs[0].stock.stone).toBe(stone + w.delivered.stone / 2);
  });
});
