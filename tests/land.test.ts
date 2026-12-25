import { describe, expect, it } from 'vitest';
import { BODY, WORLD } from '../src/sim/config';
import { BLOCKED, cellIndex, G, groundAt, heightOf, landFrom, landOf, sample, WATER, type Land } from '../src/sim/land';
import { findPath } from '../src/sim/nav';
import { applyCommand, step } from '../src/sim/step';
import { placementProblem, recomputeTerritory } from '../src/sim/territory';
import type { GameState, Vec2 } from '../src/sim/types';
import { dist } from '../src/sim/util';
import { createGame, STARTS } from '../src/sim/world';
import { hero, input } from './helpers';

const SEEDS = [1, 7, 31, 2024];
const four = (seed: number): GameState => createGame({ seed, civs: (['neoul', 'moru', 'irang', 'seori'] as const).map((factionId, i) => ({ factionId, heroes: i ? 0 : 1 })) });
const spin = (p: Vec2): Vec2 => ({ x: -p.z, z: p.x });
const has = (list: Vec2[], p: Vec2): boolean => list.some(q => dist(p, q) < 0.01);
/** 길 찾기를 따라 걷는 거리 */
const walk = (s: GameState, a: Vec2, b: Vec2): number => { let q = a, d = 0; for (const p of [...findPath(s, a, b, 1, { civId: 0, breach: false }), b]) { d += dist(q, p); q = p; } return d; };
const cells = (land: Land, each: (p: Vec2, i: number) => void, by = 1): void => { for (let z = 0; z < WORLD; z += by) for (let x = 0; x < WORLD; x += by) { const p = { x: x + 0.5 - WORLD / 2, z: z + 0.5 - WORLD / 2 }; each(p, cellIndex(p)); } };

describe.each(SEEDS)('씨앗 %i의 땅', seed => {
  const land = landFrom(seed);
  it('네 자리가 똑같다: 땅, 자원, 야영지, 옛터, 짐승, 길목', () => {
    let wrong = 0;
    cells(land, (p, i) => { if (land.kind[i] !== land.kind[cellIndex(spin(p))]) wrong++; });
    expect(wrong).toBe(0);
    for (const kind of new Set(land.nodes.map(n => n.kind))) { const at = land.nodes.filter(n => n.kind === kind).map(n => n.at); expect(at.every(p => has(at, spin(p))), kind).toBe(true); }
    for (const level of [1, 2, 3]) { const at = land.camps.filter(c => c.level === level).map(c => c.at); expect(at.length).toBeGreaterThan(0); expect(at.every(p => has(at, spin(p)))).toBe(true); }
    for (const list of [land.relics, land.homes, land.hills, ...land.herds.map(h => h.spots), land.crossings.map(c => c.at)]) expect(list.every(p => has(list, spin(p)))).toBe(true);
  });
  it('본진에서 모든 자원과 목표까지 걸어갈 수 있다', () => {
    for (const p of [...STARTS, ...land.nodes.map(n => n.at), ...land.camps.map(c => c.at), ...land.relics, ...land.hills, ...land.herds.flatMap(h => h.spots)]) expect(land.open[cellIndex(p)]).toBe(1);
  });
  it('어디에 서도 35m 안에 할 일이 있다', () => {
    const things = [...land.nodes.filter(n => n.kind !== 'wood').map(n => n.at), ...land.camps.map(c => c.at), ...land.relics, ...land.herds.flatMap(h => h.spots)];
    let far = 0;
    cells(land, (p, i) => { if (land.open[i]) far = Math.max(far, things.reduce((a, q) => Math.min(a, dist(p, q)), 99)); }, 4);
    expect(far).toBeLessThan(35);
  });
  it('기본 자원은 본진 곁에, 귀한 자원은 멀리 있다', () => {
    const near = (kind: string) => Math.min(...land.nodes.filter(n => n.kind === kind).map(n => dist(n.at, STARTS[0])));
    for (const kind of ['wood', 'stone', 'food', 'fiber', 'herb']) expect(near(kind), kind).toBeLessThan(36);
    for (const kind of ['copper', 'iron', 'gem', 'gold']) expect(near(kind), kind).toBeGreaterThan(48);
  });
  it('보이는 높이와 지나갈 수 있는 곳이 어긋나지 않는다', () => {
    let wet = 0, dry = 0;
    cells(land, (p, i) => { const h = heightOf(land, p.x, p.z); if (land.kind[i] === G.water && h > WATER) wet++; if (land.kind[i] < BLOCKED && land.kind[i] !== G.ford && h < WATER - 0.8) dry++; });
    expect(wet).toBeLessThan(90); expect(dry).toBe(0); // 다리 난간과 물이 시작되는 곳의 반 칸
  });
});

describe('길목', () => {
  const s = four(31), land = landOf(s);
  it('강은 다리와 여울로만, 가운데는 고개로만 들어간다', () => {
    const gates = land.crossings.filter(c => c.kind === 'gate'), fords = land.crossings.filter(c => c.kind !== 'gate');
    for (const [list, a, b] of [[fords, STARTS[0], STARTS[2]], [fords, STARTS[0], STARTS[3]], [gates, STARTS[0], { x: 0, z: 0 }]] as const) {
      // 길목을 모두 막으면 갈 수 없다.
      const seen = new Uint8Array(land.open.length), stack = [cellIndex(a)], shut = new Set<number>();
      const lines = list === fords ? [...fords, ...gates] : gates;
      cells(land, (p, i) => { if (lines.some(c => dist(c.at, p) < c.half + 3)) shut.add(i); });
      while (stack.length) { const i = stack.pop()!; if (seen[i] || !land.open[i] || shut.has(i)) continue; seen[i] = 1; stack.push(i + 1, i - 1, i + WORLD, i - WORLD); }
      expect(seen[cellIndex(b)]).toBe(0);
    }
  });
  it('길 찾기는 물과 벼랑을 지나지 않고, 네 자리의 거리가 고르다', () => {
    const spots = [...STARTS, ...land.camps.map(c => c.at), ...land.relics];
    for (const a of STARTS) for (const b of spots) if (a !== b) {
      let q = a;
      for (const p of findPath(s, a, b, 6, { civId: 0, breach: false })) { for (let t = 0; t <= 1; t += 0.5 / Math.max(1, dist(q, p))) expect(sample(land, { x: q.x + (p.x - q.x) * t, z: q.z + (p.z - q.z) * t })).toBeGreaterThan(0); q = p; }
    }
    const mid = STARTS.map(a => walk(s, a, { x: 0, z: 0 })), near = STARTS.map(a => Math.min(...land.camps.map(c => walk(s, a, c.at))));
    for (const list of [mid, near]) expect(Math.max(...list) / Math.min(...list)).toBeLessThan(1.18); // 땅은 똑같고, 네모난 화톳마루를 나서는 쪽과 걷는 길이 꺾이는 자리만 조금 다르다.
  });
  it('곧장 밀어붙여도 물과 벼랑에 들어가지 못한다', () => {
    const g = four(31), u = hero(g); g.units = [u];
    for (const [from, dir] of [[{ x: -70, z: 25 }, { x: 0, z: -1 }], [{ x: -8, z: 62 }, { x: 0, z: -1 }], [{ x: -140, z: 100 }, { x: -1, z: 0 }], [{ x: 0, z: 25 }, { x: 0, z: 1 }]] as const) {
      u.pos = { ...from };
      applyCommand(g, { type: 'heroInput', unitId: u.id, input: input({ dir, sprint: true }) });
      for (let i = 0; i < 200; i++) { step(g, 0.05); expect(sample(landOf(g), u.pos)).toBeGreaterThan(BODY.radius * 0.5); }
    }
  });
});

describe('규칙과 땅', () => {
  it('씨앗마다 다르고, 저장했다 불러와도 같다', () => {
    expect(landFrom(1).kind).not.toEqual(landFrom(7).kind);
    const a = four(7); for (let i = 0; i < 40; i++) step(a, 0.05);
    const b = JSON.parse(JSON.stringify(a)) as GameState;
    expect(JSON.stringify(a).length).toBeLessThan(400_000); expect(a).not.toHaveProperty('land');
    for (let i = 0; i < 100; i++) { step(a, 0.05); step(b, 0.05); }
    expect(b).toEqual(a);
  });
  it('물길과 벼랑에는 짓지 못하고, 살 수 없는 칸은 영토가 되지 않는다', () => {
    const s = four(7), land = landOf(s), bridge = land.crossings.find(c => c.kind === 'bridge')!; s.tiles.fill(0); s.nodes = []; s.civs[0].stock.wood = s.civs[0].stock.stone = 999; s.civs[0].techs.push('frame', 'fire');
    expect(groundAt(land, bridge.at)).toBe(G.bridge); expect(placementProblem(s, 0, 'house', bridge.at)).toMatch('물길');
    recomputeTerritory(s);
    for (let i = 0; i < s.tiles.length; i++) if (!land.livable[i]) expect(s.tiles[i]).toBe(-1);
    expect(land.livableCount).toBeGreaterThan(340);
  });
  it('빈 시작 자리 하나는 이웃 마을이고, 나머지는 소굴이 지키는 금이 많은 터다', () => {
    const s = createGame({ seed: 7, civs: [{ factionId: 'neoul', heroes: 1 }, { factionId: 'moru', heroes: 0 }] });
    const town = s.hamlet!.pos; expect(STARTS.slice(2)).toContainEqual(town);
    for (const at of STARTS.slice(2).filter(p => dist(p, town) > 1)) { expect(s.camps.some(c => c.level === 2 && dist(c.pos, at) < 1)).toBe(true); expect(s.nodes.filter(n => n.kind === 'gold' && dist(n.pos, at) < 14)).toHaveLength(2); }
  });
});
