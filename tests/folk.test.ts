import { describe, expect, it } from 'vitest';
import { FOLK, STAGES } from '../src/sim/config';
import { folkOf, settle } from '../src/sim/folk';
import { NODES } from '../src/sim/goods';
import { makeNpc } from '../src/sim/npc';
import { gatherRate, folkGather, maxHpOf } from '../src/sim/stats';
import { folkLimit, mercLimit } from '../src/sim/territory';
import type { GameState, ResourceKind, Vec2 } from '../src/sim/types';
import { dist } from '../src/sim/util';
import { createGame, makeBuilding } from '../src/sim/world';
import { arena, done, game, hall, hero, rich, run } from './helpers';

/** 빈 판에 우리 주민만 부른다. */
function village(): GameState {
  const s = arena(); settle(s); s.units = s.units.filter(u => u.kind === 'hero' || u.civId === 0); delete s.civs[1].folk;
  return s;
}
const node = (s: GameState, kind: ResourceKind, at: Vec2) => { const n = { id: s.nextId++, kind, pos: at, amount: 500, max: 500 }; s.nodes.push(n); return n; };
const near = (s: GameState, x: number, z: number): Vec2 => ({ x: hall(s).pos.x + x, z: hall(s).pos.z + z });

describe('주민의 수', () => {
  it('셋으로 시작해 살림집과 시대에 따라 늘고 8명에서 멈춘다', () => {
    const s = village(); expect(folkOf(s, 0)).toHaveLength(3);
    for (let i = 0; i < 8; i++) done(s, 0, 'house', near(s, -20 + i * 6, 24));
    expect(folkLimit(s, 0)).toBe(5); run(s, 60); expect(folkOf(s, 0)).toHaveLength(5);
    s.civs[0].era = 4; expect(folkLimit(s, 0)).toBe(8); run(s, 80); expect(folkOf(s, 0)).toHaveLength(8);
    s.siege = { ...s.siege, phase: 'peace' }; expect(folkLimit(s, 0) + mercLimit(s, 0)).toBeLessThanOrEqual(FOLK.total[2]);
  });
  it('문명이 넷이면 더 적고, 사람이 여럿이어도 수는 같다', () => {
    const make = (n: number, heroes: number) => createGame({ seed: 3, civs: (['neoul', 'moru', 'irang', 'seori'] as const).slice(0, n).map(factionId => ({ factionId, heroes })) });
    const two = make(2, 2), four = make(4, 1);
    expect(folkOf(two, 0)).toHaveLength(3); expect(folkOf(four, 3)).toHaveLength(3);
    for (const s of [two, four]) { s.civs[0].era = 4; for (let i = 0; i < 9; i++) done(s, 0, 'house', { x: i * 6, z: 0 }); }
    expect(folkLimit(two, 0)).toBe(8); expect(folkLimit(four, 0)).toBe(5); expect(mercLimit(four, 0)).toBeLessThanOrEqual(6);
  });
  it('전투 연습에는 없다', () => { expect(createGame({ seed: 1, mode: 'duel', civs: [{ factionId: 'moru', heroes: 1 }, { factionId: 'neoul', heroes: 0 }] }).units.some(u => u.kind === 'villager')).toBe(false); });
});

describe('평소의 주민', () => {
  it('우리 땅의 흔한 자원만 캐서 창고에 맡긴다', () => {
    const s = village(), wood = node(s, 'wood', near(s, 14, 0)), gold = node(s, 'gold', near(s, 10, 6)), far = node(s, 'stone', { x: 0, z: 0 }), had = s.civs[0].stock.wood;
    hero(s).pos = { x: 0, z: 60 }; run(s, 90);
    expect(s.civs[0].stock.wood).toBeGreaterThan(had + 14); expect(wood.amount).toBeLessThan(500);
    expect(gold.amount).toBe(500); expect(far.amount).toBe(500); expect(s.civs[0].deeds.mined).toBe(0);
  });
  it('맨손인 플레이어의 4분의 1로 캔다', () => {
    const s = village(), u = hero(s); u.job = 'soldier'; u.fed = 50; s.civs[0].policy = 'study';
    expect(folkGather(s, folkOf(s, 0)[0], 'wood') / gatherRate(s, u, 'wood')).toBeCloseTo(FOLK.gather); expect(NODES.wood.rate).toBe(1);
  });
  it('플레이어가 캐는 자리는 비켜 간다', () => {
    const s = village(), n = node(s, 'wood', near(s, 14, 0)); hero(s).pos = { x: n.pos.x + 1, z: n.pos.z }; run(s, 30);
    expect(n.amount).toBe(500);
  });
  it('터 닦기와 지붕은 거들지 않는다', () => {
    const s = village(); rich(s); hero(s).pos = { x: 0, z: 60 };
    const b = makeBuilding(s, 0, 'storehouse', near(s, 14, 0)); run(s, 30); expect(b.progress).toBe(0);
    b.progress = STAGES[0].upto; run(s, 200); expect(b.progress).toBeCloseTo(STAGES[2].upto, 5);
  });
  it('다친 건물을 천천히 고친다', () => {
    const s = village(), b = done(s, 0, 'house', near(s, 14, 0)); b.hp = 100; run(s, 60); expect(b.hp).toBeGreaterThan(200);
  });
  it('덤비는 야만인을 보면 달아난다', () => {
    const s = village(), u = folkOf(s, 0)[0]; u.pos = near(s, 26, 0);
    const w = makeNpc(s, s.civs.length - 1, 'raider', near(s, 35, 0)); w.mind!.mode = 'fight'; const d = dist(u.pos, hall(s).pos);
    run(s, 2); expect(dist(u.pos, hall(s).pos)).toBeLessThan(d - 4);
  });
  it('쓰러져도 하나씩 돌아온다', () => {
    const s = village(); for (const u of folkOf(s, 0)) { u.hp = 0; u.activity = 'down'; u.reviveAt = 1; }
    run(s, 5); expect(folkOf(s, 0)).toHaveLength(0); run(s, 10); expect(folkOf(s, 0)).toHaveLength(1); run(s, 40); expect(folkOf(s, 0)).toHaveLength(3);
  });
  it('시대가 바뀌면 차림과 체력이 바뀐다', () => {
    const s = village(), u = folkOf(s, 0)[0], hp = u.maxHp; s.civs[0].era = 2; run(s, 1.1); expect(u.garb).toBe(2); expect(u.maxHp).toBe(maxHpOf(s, u)); expect(u.maxHp).toBeGreaterThan(hp);
  });
  it('저장했다 불러와도 똑같이 이어진다', () => {
    const a = game(5); run(a, 60); const b = JSON.parse(JSON.stringify(a)) as GameState; run(a, 60); run(b, 60); expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });
});
