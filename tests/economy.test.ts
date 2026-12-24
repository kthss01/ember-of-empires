import { describe, expect, it } from 'vitest';
import { BEAT, BUILDINGS, HERO, SURVIVAL, TICK } from '../src/sim/config';
import { hpFor } from '../src/sim/era';
import { PRODUCE, TITHE } from '../src/sim/goods';
import { upgradeCost } from '../src/sim/build';
import { lookup } from '../src/sim/lookup';
import { comfortOf, gatherRate, refineRate, regenOf, speedOf, upkeepRate, warmOf } from '../src/sim/stats';
import { applyCommand, step } from '../src/sim/step';
import { buildingLimit, goldRate, landGains, landYield, mercLimit, placementProblem, recomputeTerritory } from '../src/sim/territory';
import type { BuildingType, Command, GameState, Good, ResourceKind, Unit, Vec2 } from '../src/sim/types';
import { stepNodes, takeFrom, workProblem } from '../src/sim/work';
import { arena, done, hall, hero, input, rich, run, startSiege } from './helpers';

const node = (s: GameState, kind: ResourceKind, pos: Vec2, amount = 60) => { const n = { id: s.nextId++, kind, pos, amount, max: amount }; s.nodes = [...s.nodes, n]; return n; };
const work = (s: GameState, u: Unit, on = true) => applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ work: on }) });
const beside = (s: GameState, type: BuildingType, at: Vec2 = { x: -30, z: 48 }) => { const b = done(s, 0, type, at), u = hero(s); u.pos = { x: at.x + BUILDINGS[type].radius + 1, z: at.z }; return b; };
/** 박자마다 when에 이르면 한 번 누른다. */
const tap = (s: GameState, u: Unit, seconds: number, when: number) => { let last = -1; for (let i = 0; i < seconds / TICK; i++) { if (u.beat >= when && last < when) applyCommand(s, { type: 'beat', unitId: u.id }); last = u.beat; step(s, TICK); } };

describe('캐기', () => {
  const field = (kind: ResourceKind = 'wood') => { const s = arena(), u = hero(s); u.pos = { x: 0, z: 0 }; const n = node(s, kind, { x: 0, z: 1.5 }, 400); work(s, u); return { s, u, n }; };
  it('박자를 제때 누르면 가락이 오르고 더 많이 캔다', () => {
    const a = field(), b = field();
    run(a.s, 4); tap(b.s, b.u, 4, 0.8);
    expect(b.u.rhythm).toBeGreaterThanOrEqual(3);
    expect(b.u.carry!.amount).toBeGreaterThan(a.u.carry!.amount * 1.25);
  });
  it('아무 때나 누르면 가락이 끊기고, 마구 눌러도 한 박자에 한 번만 센다', () => {
    const { s, u } = field();
    tap(s, u, 4, 0.8); expect(u.rhythm).toBeGreaterThan(0);
    while (u.beat < 0.3 || u.beat > 0.5) step(s, TICK);
    applyCommand(s, { type: 'beat', unitId: u.id }); expect(u.rhythm).toBe(0);
    for (let i = 0; i < 100; i++) { applyCommand(s, { type: 'beat', unitId: u.id }); step(s, TICK); }
    expect(u.rhythm).toBeLessThanOrEqual(1);
  });
  it('누르지 않고 일만 하면 가락이 천천히 풀린다', () => {
    const { s, u } = field();
    tap(s, u, BEAT.every * 7, 0.8); const top = u.rhythm;
    u.carry = null; run(s, BEAT.every * 3); expect(u.rhythm).toBe(top);
    u.carry = null; run(s, BEAT.every * 6); expect(u.rhythm).toBeLessThan(top);
  });
  it('도구, 직업, 숙련, 곳간이 캐는 속도를 올린다', () => {
    const { s, u } = field(); u.job = 'soldier';
    const rates = [gatherRate(s, u, 'wood')];
    u.job = 'gatherer'; rates.push(gatherRate(s, u, 'wood'));
    u.mastery.gatherer = 400; rates.push(gatherRate(s, u, 'wood'));
    u.gear.axe = { item: 'axe1', plus: 0, grade: 0 }; rates.push(gatherRate(s, u, 'wood'));
    u.gear.axe = { item: 'axe1', plus: 0, grade: 3 }; rates.push(gatherRate(s, u, 'wood'));
    done(s, 0, 'storehouse', { x: 8, z: 0 }); rates.push(gatherRate(s, u, 'wood'));
    for (let i = 1; i < rates.length; i++) expect(rates[i]).toBeGreaterThan(rates[i - 1]);
    expect(gatherRate(s, u, 'stone')).toBeLessThan(gatherRate(s, u, 'wood'));
  });
  it('곁들여 나오는 것이 있고, 박자를 맞히면 더 자주 나온다', () => {
    const total = (when: number | null) => { const { s, u, n } = field(); const start = s.civs[0].stock.fiber; for (let i = 0; i < 40; i++) { u.carry = null; n.amount = 400; if (when) tap(s, u, 3, when); else run(s, 3); } return s.civs[0].stock.fiber - start; };
    const plain = total(null), good = total(0.8);
    expect(plain).toBeGreaterThan(0); expect(good).toBeGreaterThan(plain);
  });
  it('손이 차면 멈추고, 왜 안 되는지 알려 준다', () => {
    const { s, u, n } = field(), L = () => lookup(s);
    expect(workProblem(s, L(), u)).toBeNull();
    run(s, 30); const left = n.amount; run(s, 2);
    expect(n.amount).toBe(left); expect(workProblem(s, L(), u)).toMatch('가득');
    n.kind = 'stone'; expect(workProblem(s, L(), u)).toMatch('나무');
    u.carry = null; n.kind = 'copper'; expect(workProblem(s, L(), u)).toMatch('갱도');
    s.civs[0].techs.push('mining'); expect(workProblem(s, L(), u)).toMatch('곡괭이');
  });
  it('들고 있는 것과 같은 자원을 먼저 고른다', () => {
    const { s, u } = field(); node(s, 'stone', { x: 0, z: 0.5 });
    u.carry = { kind: 'wood', amount: 1 }; run(s, 1);
    expect(u.carry!.kind).toBe('wood'); expect(u.carry!.amount).toBeGreaterThan(1);
  });
  it('남의 영토에서는 공방전 때만 캔다', () => {
    const s = arena(), u = hero(s), foe = hall(s, 1).pos;
    u.pos = { x: foe.x - 9, z: foe.z }; const n = node(s, 'wood', { x: foe.x - 10.5, z: foe.z }); work(s, u);
    run(s, 1); expect(u.carry).toBeNull(); expect(workProblem(s, lookup(s), u)).toMatch('공방전');
    expect(takeFrom(s, u, n, 5)).toBe(0);
    startSiege(s); run(s, 1); expect(u.carry!.amount).toBeGreaterThan(0);
  });
  it('바로 곳간으로 보낼 수도 있고, 남은 것보다 많이 캐지 않는다', () => {
    const { s, u, n } = field(); n.amount = 7; const wood = s.civs[0].stock.wood;
    expect(takeFrom(s, u, n, 50, true)).toBe(7);
    expect(s.civs[0].stock.wood).toBe(wood + 7); expect(n.amount).toBe(0); expect(u.carry).toBeNull();
    stepNodes(s); expect(s.nodes).toHaveLength(0); expect(s.regrowth).toHaveLength(1);
  });
});

describe('건설', () => {
  const site = () => { const s = arena(); rich(s); const at = { x: -30, z: 48 }; expect(applyCommand(s, { type: 'place', civId: 0, building: 'house', at })).toBeNull(); const u = hero(s), b = s.buildings.at(-1)!; u.pos = { x: at.x + 3.4, z: at.z }; work(s, u); return { s, u, b }; };
  it('건축가와 망치가 더 빨리 짓는다', () => {
    const time = (set: (u: Unit) => void) => { const { s, u, b } = site(); set(u); const t = s.time; while (b.progress < 1 && s.time < t + 60) step(s, TICK); return s.time - t; };
    const plain = time(() => {}), builder = time(u => { u.job = 'builder'; }), hammer = time(u => { u.job = 'builder'; u.gear.hammer = { item: 'hammer3', plus: 0, grade: 0 }; });
    expect(builder).toBeLessThan(plain); expect(hammer).toBeLessThan(builder);
  });
  it('마무리에서 박자를 맞추면 더 튼튼하다', () => {
    const a = site(), b = site();
    run(a.s, 30); tap(b.s, b.u, 30, 0.8);
    expect(a.b.progress).toBe(1); expect(b.b.progress).toBe(1);
    expect(b.b.fine).toBeGreaterThan(0.7); expect(b.b.maxHp).toBeGreaterThan(a.b.maxHp);
  });
  it('들어간 자재는 비용과 같고 자재가 떨어지면 이유를 알려 준다', () => {
    const { s, u, b } = site(); run(s, 1);
    s.civs[0].stock.wood = 0; run(s, 30);
    expect(b.progress).toBeLessThan(1); expect(workProblem(s, lookup(s), u)).toMatch('나무');
    s.civs[0].stock.wood = 5000; const fiber = 5000; run(s, 30);
    expect(b.delivered).toEqual({ wood: 45, fiber: 20 }); expect(s.civs[0].stock.fiber).toBeCloseTo(fiber - 20, 5);
    expect(Object.values(s.civs[0].stock).every(n => n >= 0)).toBe(true);
  });
  it('시대에 맞는 단계까지 올려 짓고, 올린 만큼 좋아진다', () => {
    const s = arena(); rich(s); const u = hero(s), b = beside(s, 'house'), up = (): string | null => applyCommand(s, { type: 'upgrade', civId: 0, buildingId: b.id });
    expect(up()).toMatch('돌터');
    s.civs[0].era = 1; b.maxHp = b.hp = hpFor(b, 1); step(s, TICK); const hp = b.maxHp, body = u.maxHp, brick = s.civs[0].stock.brick;
    expect(up()).toBeNull(); expect(up()).toMatch('이미');
    expect(s.civs[0].stock.brick).toBe(brick - upgradeCost('house', 2).brick!);
    work(s, u); run(s, 40);
    expect(b.level).toBe(2); expect(b.upgrade).toBeNull(); expect(b.maxHp).toBeCloseTo(hp * 1.4); expect(u.maxHp).toBeGreaterThan(body);
    expect(up()).toMatch('큰길'); s.civs[0].era = 2; expect(up()).toBeNull();
    expect(applyCommand(s, { type: 'upgrade', civId: 0, buildingId: hall(s).id })).toMatch('없는');
    expect(applyCommand(s, { type: 'upgrade', civId: 0, buildingId: hall(s, 1).id })).toMatch('우리');
  });
  it('봉화대를 3단계로 올리면 땅이 넓어진다', () => {
    const s = arena(); rich(s); s.civs[0].era = 2; const u = hero(s), b = beside(s, 'outpost', { x: -12, z: 20 }); b.level = 2; b.progress = 0.999; work(s, u); run(s, 1);
    const land = landGains(s, 0).tiles; expect(applyCommand(s, { type: 'upgrade', civId: 0, buildingId: b.id })).toBeNull(); run(s, 60);
    expect(b.level).toBe(3); expect(landGains(s, 0).tiles).toBeGreaterThan(land + 5);
  });
  it('허물면 절반을 돌려받고, 화톳마루는 허물 수 없다', () => {
    const s = arena(), stock = s.civs[0].stock, b = beside(s, 'house'), wood = stock.wood, drop = (id: number) => applyCommand(s, { type: 'demolish', civId: 0, buildingId: id });
    startSiege(s); expect(drop(b.id)).toMatch('공방전'); s.siege.phase = 'peace';
    expect(drop(b.id)).toBeNull(); expect(stock.wood).toBe(wood + 22); expect(s.buildings).not.toContain(b);
    expect(drop(b.id)).toMatch('우리'); expect(drop(hall(s).id)).toMatch('화톳마루'); expect(drop(hall(s, 1).id)).toMatch('우리');
  });
  it('손이 가득 차 옆의 자원을 못 캐도 벼림터 일은 도울 수 있다', () => {
    const s = arena(), u = hero(s); rich(s); beside(s, 'workshop'); node(s, 'fiber', { x: u.pos.x + 1.5, z: u.pos.z }, 40); u.carry = { kind: 'fiber', amount: 999 };
    expect(workProblem(s, lookup(s), u)).toMatch('가득');
    s.civs[0].techs.push('frame'); expect(applyCommand(s, { type: 'refine', unitId: u.id, good: 'plank', count: 9 })).toBeNull(); run(s, 1.1); expect(workProblem(s, lookup(s), u)).toBeNull();
    work(s, u); run(s, 1); expect(s.time - u.workedAt).toBeLessThan(0.2); expect(u.activity).toBe('build');
  });
  it('손에 들고 온 자재는 곳간에 들르지 않아도 공사에 쓰인다', () => {
    const { s, u, b } = site(), stock = s.civs[0].stock; stock.wood = 0; stock.fiber = 100; u.carry = { kind: 'wood', amount: 30 };
    expect(workProblem(s, lookup(s), u)).toBeNull(); run(s, 12);
    expect(b.delivered.wood).toBeCloseTo(30); expect(u.carry).toBeNull(); expect(stock.wood).toBe(0);
    expect(workProblem(s, lookup(s), u)).toMatch('나무');
  });
  it('터만 닦은 곳은 넣은 자재를 모두 돌려받는다', () => {
    const { s, b } = site(); run(s, 0.4); expect(s.civs[0].stock.wood).toBeLessThan(5000);
    applyCommand(s, { type: 'demolish', civId: 0, buildingId: b.id }); expect(s.civs[0].stock.wood).toBeCloseTo(5000);
  });
  it('밭과 채굴장은 저절로 자원을 모은다', () => {
    const s = arena(), stock = s.civs[0].stock; done(s, 0, 'farm', { x: -30, z: 48 });
    const food = stock.food; run(s, 60); expect(stock.food).toBeCloseTo(food + PRODUCE.farm.food!, 0);
    s.civs[0].era = 1; s.civs[0].techs.push('mining'); for (const g of ['plank', 'stone'] as Good[]) stock[g] = 500;
    const at = { x: -30, z: 38 }; expect(placementProblem(s, 0, 'mine', at)).toMatch('광석');
    const n = node(s, 'copper', { x: -26, z: 32 }, 70); expect(placementProblem(s, 0, 'mine', at)).toBeNull();
    done(s, 0, 'mine', at); run(s, 60);
    expect(stock.copper).toBeCloseTo(PRODUCE.mine.rate + TITHE.copper, 0); expect(n.amount).toBeCloseTo(62, 0);
  });
  it('채굴장은 창고에 모자란 것부터 캔다', () => {
    const s = arena(), stock = s.civs[0].stock; s.civs[0].techs.push('mining');
    node(s, 'copper', { x: -26, z: 32 }, 70); node(s, 'stone', { x: -34, z: 32 }, 90); done(s, 0, 'mine', { x: -30, z: 38 });
    stock.copper = 300; stock.stone = 0; run(s, 60); expect(stock.stone).toBeGreaterThan(12); expect(stock.copper).toBeLessThan(302);
    stock.copper = 0; run(s, 60); expect(stock.copper).toBeGreaterThan(10);
  });
});

describe('살기', () => {
  it('잘 먹고 따뜻하면 좋아지고, 굶거나 얼면 느려지지만 죽지는 않는다', () => {
    const s = arena(), u = hero(s); u.pos = { x: 0, z: 0 };
    const at = (fed: number, warmth: number) => { u.fed = fed; u.warmth = warmth; return [comfortOf(u), speedOf(s, u), gatherRate(s, u, 'wood')] as const; };
    const cozy = at(90, 90), plain = at(40, 90), weak = at(5, 90);
    expect([cozy[0], plain[0], weak[0]]).toEqual(['cozy', 'plain', 'weak']);
    expect(cozy[2]).toBeGreaterThan(plain[2]); expect(plain[2]).toBeGreaterThan(weak[2]); expect(weak[1]).toBeLessThan(plain[1]);
    const spent = at(0, 90); expect(spent[0]).toBe('spent'); expect(spent[1]).toBeLessThan(weak[1]); expect(spent[2]).toBeLessThan(weak[2]); expect(regenOf(s, u)).toBe(0);
    u.fed = 0; u.warmth = 0; const hp = u.hp; s.time = 430; run(s, 60); expect(u.hp).toBeGreaterThanOrEqual(hp);
  });
  it('밤에는 식고, 겉옷과 불이 막아 준다', () => {
    const night = (set: (s: GameState, u: Unit) => void) => { const s = arena(), u = hero(s); s.time = 421; u.pos = { x: 0, z: 0 }; set(s, u); run(s, 100); return u.warmth; };
    const bare = night(() => {}), cloak = night((_, u) => { u.gear.cloak = { item: 'cloak1', plus: 0, grade: 0 }; }), fire = night(s => { beside(s, 'cookfire', { x: 6, z: 0 }); });
    const both = night((_, u) => { u.gear.cloak = { item: 'cloak1', plus: 0, grade: 0 }; u.meal = { dish: 'stew', until: 1e9 }; }), tea = night((_, u) => { u.meal = { dish: 'tea', until: 1e9 }; });
    expect(bare).toBe(0); expect(cloak).toBeGreaterThan(0); expect(cloak).toBeLessThan(SURVIVAL.weak); expect([fire, both, tea]).toEqual([100, 100, 100]);
  });
  it('좋은 등급의 겉옷이 더 따뜻하다', () => {
    const s = arena(), u = hero(s); u.gear.cloak = { item: 'cloak1', plus: 0, grade: 0 }; const a = warmOf(s, u);
    u.gear.cloak.grade = 2; expect(warmOf(s, u)).toBeGreaterThan(a);
  });
  it('화덕에서 요리해 먹으면 배가 차고 효과가 남는다', () => {
    const s = arena(), u = hero(s), send = (type: 'cook' | 'eat', dish: 'stew' | 'bread' | 'tea' = 'stew') => applyCommand(s, { type, unitId: u.id, dish });
    expect(send('cook')).toMatch('화덕'); beside(s, 'cookfire'); s.civs[0].stock.herb = 0;
    expect(send('cook')).toMatch('재료'); s.civs[0].stock.herb = 50; s.civs[0].stock.food = 100;
    expect(send('cook', 'bread')).toMatch('돌터'); expect(send('eat')).toMatch('없습니다');
    expect(send('cook')).toBeNull(); expect(s.civs[0].stock.herb).toBe(48);
    u.fed = 30; const before = gatherRate(s, u, 'wood'); u.foughtAt = s.time; expect(send('eat')).toMatch('싸우는'); u.foughtAt = -99;
    expect(send('eat')).toBeNull(); expect(u.fed).toBe(70); expect(u.dishes).toEqual({}); expect(gatherRate(s, u, 'wood')).toBeGreaterThan(before);
    run(s, 212); expect(u.meal).toBeNull();
  });
  it('약초차는 바로 체력을 채운다', () => {
    const s = arena(), u = hero(s); u.dishes.tea = 1; u.hp = 10;
    applyCommand(s, { type: 'eat', unitId: u.id, dish: 'tea' }); expect(u.hp).toBeCloseTo(10 + u.maxHp * 0.3);
  });
});

describe('땅의 이득', () => {
  it('땅이 넓을수록 금, 지식, 건물 한도, 용병 자리가 는다', () => {
    const s = arena(), a = landGains(s, 0), mercs = mercLimit(s, 0);
    for (let i = 0; i < 160; i++) s.tiles[i] = 0;
    const b = landGains(s, 0);
    expect(b.gold).toBeGreaterThan(a.gold * 2); expect(b.study).toBeGreaterThan(a.study); expect(b.limit).toBeGreaterThan(a.limit);
    expect(mercLimit(s, 0)).toBeGreaterThan(mercs + 2); expect(b.next).toBeGreaterThan(0); expect(b.next).toBeLessThanOrEqual(40);
    expect(buildingLimit('house', 0, 160)).toBe(buildingLimit('house', 0) + 4); expect(buildingLimit('outpost', 0, 160)).toBe(buildingLimit('outpost', 0));
  });
  it('땅 안의 자원은 캐지 않아도 조금씩 모이고 줄지 않는다. 모르는 광석과 남의 땅은 빼고 센다', () => {
    const s = arena(), n = node(s, 'wood', { x: -40, z: 40 }, 60), wood = s.civs[0].stock.wood; node(s, 'copper', { x: -44, z: 38 }, 70); node(s, 'wood', { x: 0, z: 0 }, 60); node(s, 'wood', { x: 48, z: -40 }, 60);
    expect(landYield(s, 0)).toEqual({ wood: TITHE.wood }); s.civs[0].techs.push('mining'); expect(landYield(s, 0).copper).toBe(TITHE.copper);
    run(s, 60); expect(s.civs[0].stock.wood - wood).toBeCloseTo(TITHE.wood, 1); expect(n.amount).toBe(60);
  });
  it('봉화대를 다 지으면 넓어진 땅과 더 모이는 것을 알려 준다', () => {
    const s = arena(), b = beside(s, 'outpost', { x: -20, z: 40 }); node(s, 'stone', { x: -10, z: 34 }, 90); b.progress = 0.999; b.level = 1; recomputeTerritory(s); work(s, hero(s)); run(s, 2);
    expect(b.progress).toBe(1); expect(s.events.map(e => e.text).join()).toMatch(/땅이 \d+칸 넓어졌습니다. 1분마다 돌 1/);
  });
  it('살림집, 진법이 용병 자리를, 정책과 놀이마당이 유지비를 바꾼다', () => {
    const s = arena(), n = mercLimit(s, 0); done(s, 0, 'house', { x: -30, z: 48 }); s.civs[0].techs.push('drill');
    expect(mercLimit(s, 0)).toBe(n + 3); expect(upkeepRate(s, 0)).toBe(1);
    done(s, 0, 'stage', { x: -40, z: 60 }); s.civs[0].policy = 'arms'; expect(upkeepRate(s, 0)).toBeCloseTo(0.4);
  });
  it('금은 1분에 정해진 만큼 들어온다', () => {
    const s = arena(); done(s, 0, 'market', { x: -30, z: 48 }); const rate = goldRate(s, 0), gold = s.civs[0].stock.gold;
    run(s, 60); expect(s.civs[0].stock.gold - gold).toBeCloseTo(rate, 0);
    s.civs[0].policy = 'trade'; expect(goldRate(s, 0)).toBeGreaterThan(rate);
  });
});

describe('저장과 되풀이', () => {
  it('살림 명령을 섞어도 JSON으로 저장했다 이어 할 수 있고 자재가 음수가 되지 않는다', () => {
    const start = () => { const s = arena(); rich(s); s.civs[0].era = 1; s.civs[0].techs.push('fire', 'frame', 'kiln', 'cord', 'trade'); beside(s, 'market', { x: -30, z: 58 }); done(s, 0, 'cookfire', { x: -22, z: 54 }); const shop = beside(s, 'workshop'); s.civs[0].stock.stone = 40; return { s, shop }; };
    const u = (s: GameState) => hero(s), id = hero(start().s).id;
    const cmds: Command[] = [{ type: 'refine', unitId: id, good: 'brick', count: 30 }, { type: 'refine', unitId: id, good: 'plank', count: 10 }, { type: 'craft', unitId: id, item: 'cloak2', gem: true }, { type: 'craft', unitId: id, item: 'potion' }, { type: 'cook', unitId: id, dish: 'bread' }, { type: 'eat', unitId: id, dish: 'bread' }];
    const a = start().s, b = start().s;
    for (const s of [a, b]) { for (const c of cmds) applyCommand(s, c); work(s, u(s)); run(s, 20); }
    const c = JSON.parse(JSON.stringify(b)) as GameState; expect(c).toEqual(b);
    run(a, 20); run(c, 20); expect(c).toEqual(a);
    for (const n of Object.values(a.civs[0].stock)) expect(n).toBeGreaterThanOrEqual(0);
    expect(refineRate(a, a.buildings.find(x => x.type === 'workshop')!)).toBeGreaterThan(0); expect(HERO.near).toBeGreaterThan(0);
  });
});
