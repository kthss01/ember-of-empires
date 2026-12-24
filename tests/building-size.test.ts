import { describe, expect, it } from 'vitest';
import { BODY, BUILDINGS, HEIGHT, SIZE, SPACING, TICK } from '../src/sim/config';
import { between, corners, gap, gapTo, pushOut } from '../src/sim/shape';
import { findPath } from '../src/sim/nav';
import { applyCommand, step } from '../src/sim/step';
import { clearedBy, placementProblem, recomputeTerritory, snapBarrier } from '../src/sim/territory';
import { makeVehicle } from '../src/sim/vehicle';
import { createGame, makeBuilding } from '../src/sim/world';
import { dist } from '../src/sim/util';
import type { BuildingType, Good } from '../src/sim/types';
import { arena, done, hall, hero, input, rich, run, startSiege } from './helpers';

const TYPES = Object.keys(BUILDINGS) as BuildingType[];

describe('건물의 밑변', () => {
  it('모든 건물에 밑변과 높이가 있고, radius는 밑변 안에 드는 가장 큰 원이다', () => {
    for (const t of TYPES) { const f = SIZE[t]; expect(BUILDINGS[t].radius, t).toBe(Math.min(f.w, f.d) / 2); expect(HEIGHT[t][0], t).toBeLessThanOrEqual(HEIGHT[t][2]); }
  });
  it('겉면까지의 거리와 밀어내기가 네모를 따른다', () => {
    const s = arena(), h = hall(s), c = h.pos;
    expect(gap(h, { x: c.x + 10, z: c.z })).toBeCloseTo(2); expect(gap(h, { x: c.x, z: c.z + 10 })).toBeCloseTo(3); expect(gap(h, { x: c.x + 7, z: c.z + 6 })).toBe(0);
    const p = { x: c.x + 7.5, z: c.z + 2 }; pushOut(h, p, BODY.radius); expect(gap(h, p)).toBeCloseTo(BODY.radius); expect(p.z).toBeCloseTo(c.z + 2);
  });
  it('돌려 놓은 네모 사이의 거리는 어느 쪽에서 재도 같다', () => {
    const o = { x: 0, z: 0 };
    for (const [rot, x] of [[0, 14], [0.6, 15], [Math.PI / 2, 13], [2.2, 16]] as const) expect(between('workshop', o, 0, 'house', { x, z: 3 }, rot)).toBeCloseTo(between('house', { x, z: 3 }, rot, 'workshop', o, 0));
    expect(between('workshop', o, 0, 'house', { x: 10.9, z: 0 }, 0)).toBeCloseTo(10.9 - 5 - 3.5); expect(between('workshop', o, 0, 'house', { x: 4, z: 0 }, 0.7)).toBe(0);
    expect(between('workshop', o, 0, 'tower', { x: 0, z: 10 }, 0)).toBeCloseTo(10 - 4 - 2.5);
  });
});

describe('새 크기로 놓기', () => {
  const ready = () => { const s = arena(); rich(s); s.civs[0].era = 2; return s; };
  it('건물 사이는 2.4m 넘게 띄운다', () => {
    const s = ready(), h = hall(s).pos, x = SIZE.hall.w / 2 + SIZE.house.w / 2;
    expect(placementProblem(s, 0, 'house', { x: h.x + x + SPACING.gap - 0.1, z: h.z })).toMatch('가깝');
    expect(placementProblem(s, 0, 'house', { x: h.x + x + SPACING.gap + 0.1, z: h.z })).toBeNull();
  });
  it('네 귀퉁이가 모두 우리 땅이어야 한다', () => {
    const s = ready(), edge = Math.max(...s.tiles.map((t, i) => (t === 0 && Math.floor(i / 20) === 13 ? ((i % 20) + 1) * 16 - 160 : -999))); // 화톳마루가 선 줄의 끝
    expect(placementProblem(s, 0, 'house', { x: edge - 3, z: 56 })).toMatch('귀퉁이'); expect(placementProblem(s, 0, 'house', { x: edge - 4, z: 56 })).toBeNull();
  });
  it('우리 봉화대끼리는 24m 넘게 띄운다', () => {
    const s = ready(); done(s, 0, 'outpost', { x: -20, z: 48 }); recomputeTerritory(s);
    expect(placementProblem(s, 0, 'outpost', { x: -20, z: 26 })).toMatch('24m'); expect(placementProblem(s, 0, 'outpost', { x: -20, z: 23 })).toBeNull();
  });
  it('터를 닦으면 나무와 풀을 치워 일부를 얻고, 돌은 먼저 캐야 한다. 허물면 다시 자란다', () => {
    const s = ready(), at = { x: -28, z: 48 }, node = (kind: Good, x: number) => { const n = { id: s.nextId++, kind: kind as 'wood', pos: { x, z: 48 }, amount: 60, max: 60 }; s.nodes = [...s.nodes, n]; return n; };
    const rock = node('stone', -29); expect(placementProblem(s, 0, 'house', at)).toMatch('돌'); s.nodes = s.nodes.filter(n => n !== rock);
    node('wood', -27); node('herb', -30); const far = node('wood', -22); expect(clearedBy(s, 'house', at)).toHaveLength(2);
    expect(applyCommand(s, { type: 'place', civId: 0, building: 'house', at })).toBeNull(); expect(s.nodes).toHaveLength(3); // 놓기만 해서는 그대로다.
    const b = s.buildings.at(-1)!, u = hero(s), herb = s.civs[0].stock.herb; u.pos = { x: -28, z: 52 };
    applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ work: true }) }); while (b.progress < 0.3) step(s, TICK);
    expect(s.nodes).toEqual([far]); expect(s.regrowth).toHaveLength(2); expect(s.civs[0].stock.herb).toBeCloseTo(herb + 15, 0); expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    applyCommand(s, { type: 'heroInput', unitId: u.id, input: input() }); run(s, 1); for (const r of s.regrowth) r.at = s.time; run(s, 1); expect(s.nodes).toHaveLength(1);
    applyCommand(s, { type: 'demolish', civId: 0, buildingId: b.id }); u.pos = { x: -10, z: 60 }; for (const r of s.regrowth) r.at = s.time; run(s, 1); expect(s.nodes).toHaveLength(3);
  });
  it('성벽과 성문이 끝을 맞대어 이어진다', () => {
    const s = ready(); done(s, 0, 'gate', { x: -48, z: 24 });
    const at = snapBarrier(s, 0, { x: -38.2, z: 24.6 }, 0, 'wall'); expect(at.x).toBeCloseTo(-39); expect(at.z).toBeCloseTo(24); expect(placementProblem(s, 0, 'wall', at)).toBeNull();
    done(s, 0, 'wall', at); expect(snapBarrier(s, 0, { x: -34, z: 24 }, 0, 'wall').x).toBeCloseTo(-33);
  });
});

describe('새 크기로 지나가기', () => {
  it('우리 성문은 가운데 6m로 지나가고 문루는 막는다. 적은 문 전체에 막힌다', () => {
    for (const [civ, x, through] of [[0, 0, true], [0, 2.4, true], [0, 4.5, false], [1, 0, false]] as const) {
      const s = arena(); startSiege(s); makeBuilding(s, civ, 'gate', { x: 0, z: 0 }, true); const u = hero(s); u.pos = { x, z: 5 };
      applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ dir: { x: 0, z: -1 } }) }); run(s, 3); expect(u.pos.z < -3, `문명${civ} x${x}`).toBe(through);
    }
  });
  it('밭은 걸어서 지나간다', () => {
    const s = arena(); done(s, 0, 'farm', { x: 0, z: 0 }); const u = hero(s); u.pos = { x: 0, z: 8 };
    expect(findPath(s, u.pos, { x: 0, z: -8 }, 1, { civId: 0, breach: false })).toEqual([]);
    applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ dir: { x: 0, z: -1 } }) }); run(s, 5); expect(u.pos.z).toBeLessThan(-6); expect(Math.abs(u.pos.x)).toBeLessThan(0.1);
  });
  it('무너진 성벽 한 칸으로 충차와 투석기가 지나간다', () => {
    for (const type of ['ram', 'catapult'] as const) {
      const s = arena(); startSiege(s); for (const i of [-2, -1, 1, 2]) makeBuilding(s, 1, 'wall', { x: i * 6, z: 0 }, true);
      const u = hero(s), v = makeVehicle(s, 0, type, { x: 0, z: 8 }, Math.PI); v.rider = u.id; u.vehicleId = v.id; u.pos = { ...v.pos };
      applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ dir: { x: 0, z: -1 } }) }); run(s, 14); expect(v.pos.z, type).toBeLessThan(-4);
    }
  });
  it('본진마다 불가사의가 설 자리가 있고, 둘레에서 화톳마루까지 걸어갈 수 있다', () => {
    const s = createGame({ seed: 8, difficulty: 'easy', civs: [{ factionId: 'neoul', heroes: 1 }, { factionId: 'moru', heroes: 0 }] }); rich(s); recomputeTerritory(s);
    for (const c of s.civs.filter(x => !x.wild)) {
      c.era = 2; c.techs.push('arts'); const h = hall(s, c.id).pos; let at = null;
      for (let x = -48; x <= 48 && !at; x += 4) for (let z = -48; z <= 48 && !at; z += 4) if (!placementProblem(s, c.id, 'wonder', { x: h.x + x, z: h.z + z })) at = { x: h.x + x, z: h.z + z };
      expect(at, `문명 ${c.id}`).not.toBeNull(); makeBuilding(s, c.id, 'wonder', at!, true);
      for (const p of corners('wonder', at!, 0)) { 
        const out = { x: p.x + Math.sign(p.x - at!.x), z: p.z + Math.sign(p.z - at!.z) }, path = findPath(s, out, h, 9.5, { civId: c.id, breach: false }), end = path.at(-1) ?? out;
        for (const n of path) for (const b of s.buildings) expect(gapTo(b.type, b.pos, b.rot, n)).toBeGreaterThan(0.2);
        if (path.length) expect(dist(end, h)).toBeLessThan(11);
      }
    }
  });
});
