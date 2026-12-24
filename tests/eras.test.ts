import { describe, expect, it } from 'vitest';
import { buildingLock } from '../src/sim/territory';
import { BUILDINGS, ERA_IDS, ERA_NAMES, ERAS, LAST_ERA, UPGRADE } from '../src/sim/config';
import { eraCost, lookEra, lookEraAt, worldEra, worldYear } from '../src/sim/era';
import { YARD, yardProblem } from '../src/sim/finale';
import { NODES, RECIPES } from '../src/sim/goods';
import { applyCommand } from '../src/sim/step';
import { techCost, TECHS, WONDER_IDS } from '../src/sim/techs';
import type { Era, GameState, WonderId } from '../src/sim/types';
import { RIVALRY, WONDERS } from '../src/sim/wonders';
import { arena, done, game, hero, input, rich, run, startSiege } from './helpers';

const learnAll = (s: GameState, civId: number, upto: Era) => { for (const [id, t] of Object.entries(TECHS)) if (t.era <= upto && !s.civs[civId].techs.includes(id as never)) s.civs[civId].techs.push(id as never); };
const climb = (s: GameState, civId: number, to: Era) => { while (s.civs[civId].era < to) { learnAll(s, civId, s.civs[civId].era); expect(applyCommand(s, { type: 'advanceEra', civId })).toBeNull(); } };

describe('다섯 시대', () => {
  it('시대마다 이름과 값이 빠짐없이 있다', () => {
    expect(ERA_IDS).toHaveLength(5); expect(Object.keys(ERA_NAMES)).toHaveLength(5); expect(Object.keys(ERAS)).toHaveLength(5); expect(Object.keys(UPGRADE.max)).toHaveLength(5);
    for (const e of ERA_IDS) { expect(ERAS[e].buildingHp).toBeGreaterThan(0); expect(lookEra(e)).toBeLessThanOrEqual(2); if (e) expect(ERAS[e].buildingHp).toBeGreaterThan(ERAS[(e - 1) as Era].buildingHp); }
    for (const t of Object.values(TECHS)) expect(t.era).toBeLessThanOrEqual(LAST_ERA);
  });
  it('시대마다 여는 데 필요한 기술 수를 채울 수 있다', () => { for (const e of [0, 1, 2, 3] as Era[]) expect(Object.values(TECHS).filter(t => t.era === e).length).toBeGreaterThanOrEqual(ERAS[e].techs); });
  it('끝까지 오를 수 있고, 처음 연 때 석탄과 석유가 네 곳에 똑같이 드러난다', () => {
    const s = game(); rich(s); const n = (k: string) => s.nodes.filter(x => x.kind === k).length;
    climb(s, 0, 2); expect(n('coal')).toBe(0); climb(s, 0, 3); const coal = n('coal'); expect(coal).toBeGreaterThan(20); expect(n('oil')).toBe(0); climb(s, 0, 4); expect(n('oil')).toBeGreaterThan(12);
    const per = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, z]) => s.nodes.filter(m => m.kind === 'coal' && m.pos.x * x > 0 && m.pos.z * z > 0).length); expect(Math.min(...per)).toBeGreaterThanOrEqual(Math.max(...per) - 2);
    climb(s, 1, 3); expect(n('coal')).toBe(coal); expect(worldEra(s)).toBe(4); expect(applyCommand(s, { type: 'advanceEra', civId: 0 })).toMatch('마지막');
    expect(() => run(s, 5)).not.toThrow(); expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
  it('남이 먼저 연 시대와 이웃이 아는 기술은 싸다', () => {
    const s = game(); rich(s); const full = eraCost(s, s.civs[1]).wood!, tech = techCost(s.civs[1], 'fire', s.civs); climb(s, 0, 1);
    expect(eraCost(s, s.civs[1]).wood!).toBeLessThan(full); expect(techCost(s.civs[1], 'fire', s.civs)).toBeLessThanOrEqual(tech);
  });
  it('햇수는 앞으로만 흐르고 새 모습은 화톳마루에서 퍼져 나간다', () => {
    let last = 0; for (let t = 0; t <= 75 * 60; t += 60) { expect(worldYear(t)).toBeGreaterThan(last - 1); last = worldYear(t); } expect(last).toBe(5000);
    const s = arena(); rich(s); climb(s, 0, 1); expect(lookEraAt(s, 0, { x: -48, z: 48 })).toBe(1); expect(lookEraAt(s, 0, { x: 90, z: 48 })).toBe(0); s.time += 21; expect(lookEraAt(s, 0, { x: 90, z: 48 })).toBe(1);
  });
  it('새 재료는 이미 있는 자원에서 나온다', () => { for (const g of ['parts', 'fuel', 'circuit'] as const) expect(Object.keys(RECIPES[g].cost).length).toBeGreaterThan(0); expect(NODES.coal.amount).toBeGreaterThan(0); expect(NODES.oil.amount).toBeGreaterThan(0); });
});

describe('불가사의', () => {
  const race = () => { const s = arena(); rich(s); for (const c of s.civs) if (!c.wild) { c.era = 2; learnAll(s, c.id, 2); } return s; };
  it('여덟 채 모두 값과 문화가 있다', () => { expect(WONDER_IDS).toHaveLength(8); for (const w of WONDER_IDS) { expect(BUILDINGS[w].work).toBeGreaterThan(0); expect(WONDERS[w].done).toBeGreaterThan(0); } });
  it('먼저 지은 쪽이 갖고, 늦은 쪽은 자재와 지식을 돌려받는다', () => {
    const s = race(), w: WonderId = 'lighthouse', mine = done(s, 0, w, { x: -30, z: 30 }), theirs = done(s, 1, w, { x: 30, z: -30 }), foe = s.civs[1], u = hero(s);
    mine.progress = 0.999; mine.delivered = { ...BUILDINGS[w].cost }; theirs.progress = 0.5; theirs.delivered = { ...BUILDINGS[w].cost };
    const stone = foe.stock, before = { ...stone }, know = foe.knowledge; u.pos = { x: -30, z: 35 }; u.hp = 1; applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ work: true }) }); run(s, 2);
    expect(mine.progress).toBe(1); expect(s.buildings).not.toContain(theirs); expect(foe.knowledge).toBeGreaterThan(know + RIVALRY.knowledge * 0.4);
    const [good, n] = Object.entries(BUILDINGS[w].cost)[0] as ['stone', number]; expect(foe.stock[good] - before[good]).toBeGreaterThanOrEqual(Math.floor(n * RIVALRY.refund) - 1);
    expect(s.civs[0].culture).toBeGreaterThanOrEqual(WONDERS[w].done); expect(u.hp).toBeGreaterThan(u.maxHp * 0.9); expect(buildingLock(s, 1, w)).toMatch('먼저'); expect(buildingLock(s, 0, w)).toMatch('이미'); expect(s.events.some(e => e.kind === 'wonder' && e.step === 'done')).toBe(true);
  });
  it('한 번에 하나만 짓는다', () => { const s = race(), b = done(s, 0, 'lighthouse', { x: -30, z: 30 }); b.progress = 0.3; expect(buildingLock(s, 0, 'garden')).toMatch('한 번에'); expect(buildingLock(s, 1, 'garden')).toBeNull(); });
  it('무너지면 문화의 절반이 사라지고 누구나 다시 지을 수 있다', () => {
    const s = race(), b = done(s, 0, 'lighthouse', { x: -30, z: 30 }); s.civs[0].culture = 200; startSiege(s); b.hp = 0; run(s, 0.2);
    expect(s.civs[0].culture).toBeCloseTo(200 - WONDERS.lighthouse.done * RIVALRY.fall, 0); expect(buildingLock(s, 1, 'lighthouse')).toBeNull();
  });
  it('공방전에서는 큰 건축을 허물 수 없고, 평화 때 허물어도 자재는 돌아오지 않는다', () => {
    const s = race(), b = done(s, 0, 'garden', { x: -30, z: 30 }), raze = () => applyCommand(s, { type: 'demolish', civId: 0, buildingId: b.id }); startSiege(s); expect(raze()).toMatch('공방전');
    s.siege = { phase: 'peace', until: s.time + 600, round: 1 }; const stock = { ...s.civs[0].stock }; expect(raze()).toBeNull(); expect(s.civs[0].stock).toEqual(stock); expect(s.buildings).not.toContain(b);
  });
});

describe('마당 잔치', () => {
  it('하루에 한 번 재료를 들여 문화를 얻는다', () => {
    const s = arena(), u = hero(s), c = s.civs[0]; rich(s); done(s, 0, 'stage', { x: -30, z: 48 }); u.pos = { x: -24.6, z: 48 }; const cloth = c.stock.cloth, was = c.culture;
    applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ work: true }) }); run(s, YARD.seconds + 2);
    expect(c.stock.cloth).toBe(cloth - YARD.cost.cloth!); expect(c.culture).toBeGreaterThan(was + YARD.culture); expect(yardProblem(s, 0)).toMatch('내일');
  });
});

describe('이어 만드는 재료', () => {
  it('강철을 줄에 세워 두면 부품도 함께 맡길 수 있고, 강철이 나오는 대로 만들어진다', () => {
    const s = arena(), u = hero(s), c = s.civs[0]; rich(s); c.era = 3; learnAll(s, 0, 3); done(s, 0, 'workshop', { x: -30, z: 48 }); u.pos = { x: -25.5, z: 48 }; c.stock.steel = 0; c.stock.parts = 0;
    const make = (good: 'steel' | 'parts', count: number) => applyCommand(s, { type: 'refine', unitId: u.id, good, count });
    expect(make('parts', 2)).not.toBeNull(); expect(make('steel', 2 * RECIPES.parts!.cost.steel!)).toBeNull(); expect(make('parts', 2)).toBeNull(); run(s, 90); expect(c.stock.parts).toBe(2); expect(c.stock.steel).toBe(0);
  });
});
