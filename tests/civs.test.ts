import { describe, expect, it } from 'vitest';
import { BUILDINGS, DAY, FACTIONS, HERO, TICK, TILE, TRAITS } from '../src/sim/config';
import { ageOf, arsenalOf, divisionOf, farmYield, turnFlood, traitOf, tributeOf, wallOfShields } from '../src/sim/civs';
import { hurtBuilding, hurtUnit } from '../src/sim/combat';
import { PRODUCE } from '../src/sim/goods';
import { ownerAt } from '../src/sim/law';
import { upkeepOf, upkeepPay } from '../src/sim/merc';
import { makeNpc } from '../src/sim/npc';
import { buildRate, carryMax, damageOf, maxHpOf, refineRate, speedOf } from '../src/sim/stats';
import { applyCommand, step } from '../src/sim/step';
import { TECHS, techCost } from '../src/sim/techs';
import { buildingLock, placementProblem, recomputeTerritory } from '../src/sim/territory';
import type { Camp, FactionId, GameState, Unit, UnitKind, Vec2 } from '../src/sim/types';
import { CULTURE, cultureRate } from '../src/sim/victory';
import { arena, done, hall, hero, input, rich, run, startSiege } from './helpers';

const ROME = 'moru', EGYPT = 'irang', CHINA = 'seori', AZTEC = 'neoul';
/** 0번이 f인 부자 판. 1번은 능력이 겹치지 않는 다른 문명 */
function land(f: FactionId): { s: GameState; me: Unit; at: Vec2 } {
  const s = arena(); rich(s); s.civs[0].factionId = f; s.civs[1].factionId = f === ROME ? CHINA : ROME;
  const me = hero(s); return { s, me, at: hall(s).pos };
}
const merc = (s: GameState, at: Vec2, kind: UnitKind = 'pikeman', civId = 0): Unit => {
  let q = s.squads.find(x => x.civId === civId && x.kind === kind);
  if (!q) { q = { id: s.nextId++, civId, name: '', kind, order: { type: 'guard', at: { ...at } } }; s.squads.push(q); }
  const u = makeNpc(s, civId, kind, at); u.squadId = q.id; return u;
};
const { road, shields, build } = TRAITS[ROME], { flood, grainPay } = TRAITS[EGYPT], { records } = TRAITS[CHINA], { tribute, momentum, carry } = TRAITS[AZTEC];
const night = DAY.night * DAY.length + 1, dawn = DAY.dawn * DAY.length;
/** 우리 땅 끝에서 바깥으로 d만큼 나간 빈 자리 */
const outside = (s: GameState, d: number): Vec2 => { const h = hall(s).pos; let z = h.z; while (ownerAt(s, { x: h.x, z }) === 0) z -= 0.5; return { x: h.x, z: z - d }; };

describe('네 문명', () => {
  it('문명마다 이름, 색, 능력 셋의 이름과 설명이 있다', () => {
    expect(Object.values(FACTIONS).map(f => f.name).sort()).toEqual(['로마', '아즈텍', '이집트', '중국']);
    expect(new Set(Object.values(FACTIONS).map(f => f.color)).size).toBe(4);
    for (const t of Object.values(TRAITS)) { expect(t.perks).toHaveLength(3); for (const p of t.perks) { expect(p.name).toBeTruthy(); expect(p.desc.length).toBeGreaterThan(8); } }
  });
  it('야만인은 안쪽에서 같은 아이디를 써도 능력이 없다', () => {
    const { s } = land(ROME), w = s.civs.length - 1; expect(s.civs[w].wild).toBe(true); expect(traitOf(s.civs[w])).toEqual({});
    const pack = [0, 1, 2, 3].map(i => makeNpc(s, w, 'raider', { x: i, z: 0 })); expect(wallOfShields(s, pack[0])).toBe(1);
  });
});

describe('로마', () => {
  it('우리 땅 위에서만 나와 용병이 빨라진다', () => {
    const { s, me, at } = land(ROME), m = merc(s, { x: at.x + 6, z: at.z }), home = [speedOf(s, me), speedOf(s, m)];
    me.pos = { x: 0, z: 0 }; m.pos = { x: 2, z: 0 };
    expect(home[0] / speedOf(s, me)).toBeCloseTo(1 + road!); expect(home[1] / speedOf(s, m)).toBeCloseTo(1 + road!);
  });
  it('전사도 빨리 짓지만 건축가만큼은 아니다', () => {
    const { s, me } = land(ROME); me.job = 'soldier'; const soldier = buildRate(s, me);
    me.job = 'builder'; const builder = buildRate(s, me); me.job = 'crafter'; const plain = buildRate(s, me);
    expect(soldier).toBeGreaterThan(plain * 1.25); expect(soldier).toBeLessThan(builder);
    s.civs[0].factionId = CHINA; me.job = 'soldier'; expect(buildRate(s, me)).toBeCloseTo(plain - HERO.build * build!);
  });
  it('땅 밖 가까운 빈 땅에 성벽을 세우지만 다른 건물과 먼 곳, 남의 땅은 안 된다', () => {
    const { s } = land(ROME), near = outside(s, 8), far = outside(s, 24 + TILE * 2);
    expect(ownerAt(s, near)).toBe(-1);
    for (const t of ['wall', 'gate', 'trap'] as const) expect(placementProblem(s, 0, t, near)).toBeNull();
    expect(placementProblem(s, 0, 'house', near)).toMatch('우리 영토'); expect(placementProblem(s, 0, 'wall', far)).toMatch('우리 영토');
    expect(placementProblem(s, 0, 'wall', { x: hall(s, 1).pos.x + 9, z: hall(s, 1).pos.z })).toMatch('다른 문명');
    s.civs[0].factionId = CHINA; expect(placementProblem(s, 0, 'wall', near)).toMatch('우리 영토');
  });
  it('땅 밖에 세운 성벽은 평화 때도 부술 수 있고, 땅 안의 성벽은 안전하다', () => {
    const { s } = land(ROME), out = done(s, 0, 'wall', outside(s, 8)), safe = done(s, 0, 'wall', { x: hall(s).pos.x, z: hall(s).pos.z - 9 });
    hurtBuilding(s, out, 50, 1); hurtBuilding(s, safe, 50, 1);
    expect(out.hp).toBe(out.maxHp - 50); expect(safe.hp).toBe(safe.maxHp);
  });
  it('공방전 중에도 평화 때처럼 고친다', () => {
    const mend = (f: FactionId) => { const { s, me } = land(f); me.job = 'builder'; startSiege(s); const b = done(s, 0, 'house', { x: hall(s).pos.x + 14, z: hall(s).pos.z }); b.hp = 50; me.pos = { x: b.pos.x + BUILDINGS.house.radius + 1, z: b.pos.z }; applyCommand(s, { type: 'heroInput', unitId: me.id, input: input({ work: true }) }); run(s, 3); return b.hp - 50; };
    expect(mend(ROME) / mend(CHINA)).toBeGreaterThan(2);
  });
  it('용병 셋이 모이면 덜 다치고, 흩어지면 그대로다', () => {
    const hit = (n: number, gap: number) => { const { s } = land(ROME); const all = Array.from({ length: n }, (_, i) => merc(s, { x: i * gap, z: 0 })); all[0].hp = all[0].maxHp; hurtUnit(s, all[0], { civId: 1, by: null, damage: 20, from: { x: 0, z: 5 }, sure: true }); return all[0].maxHp - all[0].hp; };
    expect(hit(3, 1.5)).toBeCloseTo(hit(2, 1.5) * (1 - shields!.cut)); expect(hit(3, 9)).toBeCloseTo(hit(2, 1.5));
  });
});

describe('이집트', () => {
  it('밤에는 밭이 쉬고 짓기가 빨라지며, 새벽에 한꺼번에 거둔다', () => {
    const { s, me, at } = land(EGYPT); done(s, 0, 'farm', { x: at.x + 13, z: at.z }); me.job = 'builder';
    const day = buildRate(s, me); s.time = night; expect(buildRate(s, me)).toBeGreaterThan(day * 1.15);
    const was = { ...s.civs[0].stock }, grain = () => s.civs[0].stock.food; run(s, 20); expect(s.civs[0].stock.fiber).toBeCloseTo(was.fiber);
    s.time = dawn - 1.5; const before = grain(), wise = s.civs[0].knowledge; run(s, 3); expect(grain() - before).toBeGreaterThan(flood!.crop.food! - 3); expect(grain() - before).toBeLessThan(flood!.crop.food! + 3);
    expect(s.civs[0].knowledge - wise).toBeGreaterThanOrEqual(flood!.lore.each); expect(s.civs[0].knowledge - wise).toBeLessThan(flood!.lore.each + 5);
    s.time = dawn; const had = s.civs[0].knowledge; turnFlood(s, s.civs[0], {}, 9); expect(s.civs[0].knowledge - had).toBe(flood!.lore.each * flood!.lore.fields);
    expect(s.events.find(e => e.civId === 0 && e.text.includes('물이 빠졌습니다'))!.text).not.toMatch('섬유');
    const after = s.civs[0].stock.fiber; run(s, 30); expect(s.civs[0].stock.fiber - after).toBeLessThan(5);
  });
  it('다른 문명의 밭은 밤에도 그대로 낸다', () => {
    const { s, at } = land(CHINA); done(s, 0, 'farm', { x: at.x + 13, z: at.z }); s.time = night; expect(farmYield(s, s.civs[0])).toEqual({ food: PRODUCE.farm.food! / 60, fiber: PRODUCE.farm.fiber! / 60 }); s.civs[0].factionId = EGYPT; expect(farmYield(s, s.civs[0])).toEqual({});
  });
  it('밭을 하나 더 짓는다', () => {
    const { s, at } = land(EGYPT); s.civs[0].techs = Object.keys(TECHS) as never; done(s, 0, 'farm', { x: at.x + 13, z: at.z }); expect(buildingLock(s, 0, 'farm')).toBeNull();
    s.civs[0].factionId = ROME; expect(buildingLock(s, 0, 'farm')).toMatch('개까지');
  });
  it('유지비를 곡식으로 먼저 내고, 곡식이 바닥나면 금으로 낸다', () => {
    const { s, at } = land(EGYPT), c = s.civs[0]; for (let i = 0; i < 3; i++) merc(s, { x: at.x + 8, z: at.z + i * 2 });
    const due = upkeepOf(s, 0); expect(upkeepPay(s, 0)).toEqual({ food: due * grainPay!.rate, gold: 0 });
    c.stock.food = grainPay!.keep; expect(upkeepPay(s, 0)).toEqual({ food: 0, gold: due });
    c.stock.food = 4000; c.stock.gold = 0; run(s, 40); expect(c.debt ?? 0).toBe(0); expect(c.stock.food).toBeLessThan(4000);
  });
  it('기념비는 오래될수록 문화를 더 내고, 다시 지으면 처음부터 센다', () => {
    const { s, at } = land(EGYPT), b = done(s, 0, 'monument', { x: at.x + 13, z: at.z }), old = b.doneAt; b.doneAt = 0;
    const fresh = cultureRate({ ...s, time: 0 }, s.civs[0]), rate = (t: number) => { s.time = t; return cultureRate(s, s.civs[0]) / fresh; };
    expect(fresh).toBeGreaterThanOrEqual(CULTURE.monument);
    expect(rate(299)).toBeCloseTo(1); expect(rate(300)).toBeCloseTo(1.1); expect(rate(1500)).toBeCloseTo(1.5); expect(rate(3500)).toBeCloseTo(1.5);
    b.doneAt = 3400; expect(rate(3500)).toBeCloseTo(1); s.civs[0].factionId = ROME; b.doneAt = 0; expect(ageOf(s, b)).toBe(1); expect(old === undefined || old >= 0).toBe(true);
  });
  it('직접 다 지은 건물에는 지은 시각이 남는다', () => {
    const { s, me, at } = land(EGYPT); s.time = 100; me.job = 'builder';
    const p = { x: at.x + 13, z: at.z }; expect(applyCommand(s, { type: 'place', civId: 0, building: 'wall', at: p })).toBeNull();
    const b = s.buildings.find(x => x.type === 'wall')!; me.pos = { x: p.x, z: p.z + 2 }; applyCommand(s, { type: 'heroInput', unitId: me.id, input: input({ work: true }) });
    for (let i = 0; i < 2000 && b.progress < 1; i++) step(s, TICK); expect(b.progress).toBe(1); expect(b.doneAt).toBeGreaterThan(100);
  });
});

describe('중국', () => {
  it('만들 수 있는 재료를 두 가지 맡기면 가공이 빨라진다. 재료 없이 걸어만 두면 소용없다', () => {
    const { s, at } = land(CHINA), b = done(s, 0, 'workshop', { x: at.x + 13, z: at.z }), one = refineRate(s, b);
    b.queue = [{ good: 'plank', left: 5, wait: 0 }]; expect(divisionOf(s, b)).toBe(1);
    b.queue.push({ good: 'cloth', left: 5, wait: 0 }); expect(refineRate(s, b)).toBeCloseTo(one * 1.4);
    s.civs[0].stock.fiber = 0; expect(refineRate(s, b)).toBeCloseTo(one);
  });
  it('장비를 만들수록 용병이 튼튼하고 세지며 끝이 있다', () => {
    const { s, at } = land(CHINA), c = s.civs[0], m = merc(s, at), hp = maxHpOf(s, m), hit = damageOf(s, m);
    c.deeds.crafted = 4; expect(arsenalOf(c)).toBe(0); c.deeds.crafted = 10; expect(maxHpOf(s, m)).toBe(Math.round(hp * 1.08)); expect(damageOf(s, m)).toBeCloseTo(hit * 1.08);
    c.deeds.crafted = 500; expect(arsenalOf(c)).toBeCloseTo(0.16); run(s, 1.1); expect(m.maxHp).toBe(Math.round(hp * 1.16));
  });
  it('돌터부터 깨달으면 지식을 받고 절반 값에 배운다. 첫불에는 다른 문명과 같다', () => {
    const { s } = land(CHINA), c = s.civs[0]; c.insights = ['knap']; expect(techCost(c, 'knap')).toBe(Math.round(TECHS.knap.cost * 0.6));
    c.era = 1; expect(techCost(c, 'knap')).toBe(Math.round(TECHS.knap.cost * 0.5));
    const know = (f: FactionId, era: 0 | 1 = 1) => { const g = land(f), x = g.s.civs[0]; g.s.civs[1].era = x.era = era; x.deeds.mined = 9999; run(g.s, 1.1); expect(x.insights.length).toBeGreaterThan(0); return [x.knowledge, x.insights.length]; };
    const [a, n] = know(CHINA), [b] = know(ROME); expect(a - b).toBeCloseTo(records!.knowledge * n); expect(know(CHINA, 0)[0]).toBeCloseTo(know(ROME, 0)[0]);
    c.factionId = ROME; expect(techCost(c, 'knap')).toBe(Math.round(TECHS.knap.cost * 0.6));
  });
});

describe('아즈텍', () => {
  const camp = (level: number): Camp => ({ id: 900, pos: { x: 0, z: 0 }, level, cleared: true, respawnAt: 1e9, raidAt: 1e9, heldBy: 0 });
  it('몰아낸 야영지가 1분마다 자원을 보낸다. 구리는 돌터부터, 다른 문명의 땅이 되면 끊긴다', () => {
    const { s } = land(AZTEC), k = camp(2); s.camps = [k]; expect(tributeOf(s, k).copper).toBeUndefined();
    s.civs[0].era = 1; const was = { ...s.civs[0].stock }; run(s, 60); expect(s.civs[0].stock.copper - was.copper).toBeCloseTo(tribute![1].copper!, 0); expect(s.civs[0].stock.stone - was.stone).toBeCloseTo(tribute![1].stone!, 0);
    done(s, 1, 'outpost', { x: 4, z: 4 }); recomputeTerritory(s); expect(ownerAt(s, k.pos)).toBe(1); expect(tributeOf(s, k)).toEqual({});
  });
  it('야영지를 몰아낸 문명이 적히고, 야만인이 돌아오면 끝난다', () => {
    const { s, me } = land(AZTEC), k: Camp = { ...camp(1), cleared: false, heldBy: null, foughtBy: 0 }; s.camps = [k]; me.pos = { x: 5, z: 0 }; run(s, 1.1);
    expect(k.cleared).toBe(true); expect(k.heldBy).toBe(0); expect(s.events.some(e => e.text.includes('조공'))).toBe(true);
    me.pos = { ...hall(s).pos }; k.respawnAt = 0; run(s, 1.1); expect(k.cleared).toBe(false); expect(k.heldBy).toBeNull();
    const o = land(ROME), j: Camp = { ...camp(1), cleared: false, heldBy: null, foughtBy: 0 }; o.s.camps = [j]; run(o.s, 1.1); expect(j.cleared).toBe(true); expect(j.heldBy ?? null).toBeNull();
  });
  it('쓰러뜨리면 힘을 되찾고 빨라진다. 용병이 쓰러뜨린 것은 치지 않는다', () => {
    const { s, me } = land(AZTEC), w = s.civs.length - 1, foe = makeNpc(s, w, 'raider', { x: 1, z: 0 }); me.pos = { x: 0, z: 0 }; me.stamina = 10; me.hp = me.maxHp / 2; const pace = speedOf(s, me);
    hurtUnit(s, foe, { civId: 0, by: me, damage: 9999, from: me.pos }); expect(me.stamina).toBe(10 + momentum!.stamina); expect(me.hp).toBeCloseTo(me.maxHp * (0.5 + momentum!.hp)); expect(speedOf(s, me)).toBeCloseTo(pace * (1 + momentum!.speed));
    const m = merc(s, { x: 3, z: 0 }), foe2 = makeNpc(s, w, 'raider', { x: 4, z: 0 }); hurtUnit(s, foe2, { civId: 0, by: m, damage: 9999, from: m.pos }); expect(m.haste.until).toBe(0);
  });
  it('짐을 더 많이 든다', () => { const { s, me } = land(AZTEC), n = carryMax(s, me); s.civs[0].factionId = ROME; expect(n).toBe(Math.round(carryMax(s, me) * (1 + carry!))); });
});

it('네 문명이 함께 놀아도 상태를 그대로 저장할 수 있다', () => {
  for (const f of [ROME, EGYPT, CHINA, AZTEC] as FactionId[]) { const { s } = land(f); run(s, 5); expect(JSON.parse(JSON.stringify(s))).toEqual(s); }
});
