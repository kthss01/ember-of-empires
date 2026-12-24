import { describe, expect, it } from 'vitest';
import { MERC, TICK } from '../src/sim/config';
import { NPCS } from '../src/sim/items';
import { hireProblem, mercCount, mercLimit, upkeepOf } from '../src/sim/merc';
import { makeNpc } from '../src/sim/npc';
import { applyCommand, step } from '../src/sim/step';
import type { GameState, Order, Unit, UnitKind, Vec2 } from '../src/sim/types';
import { dist } from '../src/sim/util';
import { makeVehicle } from '../src/sim/vehicle';
import { arena, done, hall, hero, input, rich, rivalHero, run, startSiege } from './helpers';

/** 수련터 곁에 선 부자 문명 */
function camp(era: 0 | 1 | 2 = 2): { s: GameState; me: Unit; at: Vec2 } {
  const s = arena(), me = hero(s), h = hall(s), at = { x: h.pos.x + 14, z: h.pos.z };
  rich(s); s.civs[0].era = era; s.civs[0].techs.push('gunpowder');
  done(s, 0, 'barracks', at); me.pos = { x: at.x + 5, z: at.z };
  return { s, me, at };
}
const hire = (s: GameState, me: Unit, kind: UnitKind, n = 1) => { for (let i = 0; i < n; i++) expect(applyCommand(s, { type: 'hire', unitId: me.id, kind })).toBeNull(); };
const mercs = (s: GameState) => s.units.filter(u => u.squadId !== null && u.activity !== 'down');
const order = (s: GameState, o: Order) => { for (const q of s.squads) expect(applyCommand(s, { type: 'squadOrder', civId: 0, squadId: q.id, order: o })).toBeNull(); };
const raider = (s: GameState, at: Vec2, hp = 60) => { const u = makeNpc(s, s.civs.length - 1, 'raider', at); u.mind!.mode = 'fight'; u.hp = u.maxHp = hp; return u; };

describe('고용', () => {
  it('수련터 곁에서 금을 내고 고용하며, 종류마다 한 조가 된다', () => {
    const { s, me } = camp(), gold = s.civs[0].stock.gold;
    hire(s, me, 'pikeman', 2); hire(s, me, 'archer');
    expect(s.civs[0].stock.gold).toBe(gold - 2 * NPCS.pikeman.gold - NPCS.archer.gold);
    expect(s.squads.map(q => q.kind)).toEqual(['pikeman', 'archer']);
    expect(s.civs[0].deeds.hired).toBe(3);
    me.pos = { x: 0, z: 0 };
    expect(applyCommand(s, { type: 'hire', unitId: me.id, kind: 'pikeman' })).toMatch('수련터');
  });
  it('시대, 기술, 자리, 금이 모자라면 이유를 알려 준다', () => {
    const { s, me } = camp(0), c = s.civs[0];
    expect(hireProblem(s, me, 'bulwark')).toMatch('시대');
    expect(hireProblem(s, me, 'raider')).toMatch('고용할 수 없는');
    hire(s, me, 'pikeman', mercLimit(s, 0));
    expect(hireProblem(s, me, 'pikeman')).toMatch('명까지');
    done(s, 0, 'house', { x: me.pos.x, z: me.pos.z + 14 }); expect(hireProblem(s, me, 'pikeman')).toBeNull();
    c.stock.gold = 3; expect(hireProblem(s, me, 'pikeman')).toMatch('금이');
    c.era = 2; c.techs = []; c.stock.gold = 999; expect(hireProblem(s, me, 'musketeer')).toMatch('화약');
  });
  it('맞바꿈은 값을 깎고, 진법은 자리와 체력을 늘린다', () => {
    const { s, me } = camp(), c = s.civs[0], limit = mercLimit(s, 0);
    c.techs.push('trade'); const gold = c.stock.gold; hire(s, me, 'pikeman');
    expect(gold - c.stock.gold).toBe(Math.round(NPCS.pikeman.gold * MERC.discount));
    const hp = mercs(s)[0].maxHp; c.techs.push('drill'); run(s, 1.1);
    expect(mercLimit(s, 0)).toBe(limit + 2); expect(mercs(s)[0].maxHp).toBeGreaterThan(hp);
  });
  it('유지비를 내고, 못 내면 경고한 뒤 비싼 용병부터 떠난다', () => {
    const { s, me } = camp(); hire(s, me, 'pikeman', 2); hire(s, me, 'bulwark');
    // 땅에서 들어오는 금은 용병이 없는 같은 판과 견줘 뺀다.
    const free = JSON.parse(JSON.stringify(s)) as GameState, due = upkeepOf(s, 0); free.squads = []; free.units = free.units.filter(u => u.squadId === null);
    run(s, 60); run(free, 60);
    expect(due).toBeGreaterThan(5); expect(free.civs[0].stock.gold - s.civs[0].stock.gold).toBeCloseTo(due, 0);
    s.civs[0].stock.gold = 0; run(s, 3);
    expect(s.events.some(e => e.text.includes('금이 떨어졌습니다'))).toBe(true); expect(mercCount(s, 0)).toBe(3);
    for (let i = 0; i < MERC.leave; i++) { s.civs[0].stock.gold = 0; run(s, 1); }
    expect(mercs(s).map(u => u.kind)).toEqual(['pikeman', 'pikeman']);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});

describe('명령', () => {
  it('지키기는 자리를 떠나지 않고, 공격은 찾아가 싸운다', () => {
    for (const type of ['guard', 'attack'] as const) {
      const { s, me } = camp(); hire(s, me, 'pikeman', 3); me.pos = { ...hall(s).pos, x: -60 };
      order(s, { type, at: type === 'guard' ? { x: 0, z: 20 } : { x: 0, z: 0 } }); run(s, 22);
      const foe = raider(s, { x: 0, z: 0 }, 5000); foe.mind!.home = { x: 0, z: 0 }; foe.power = 0.01; foe.slow = { until: 1e9, power: 1 };
      run(s, 15);
      if (type === 'guard') { expect(foe.hp).toBe(5000); for (const u of mercs(s)) expect(dist(u.pos, { x: 0, z: 20 })).toBeLessThan(9); }
      else { expect(foe.hp).toBeLessThan(5000); for (const u of mercs(s)) expect(dist(u.pos, foe.pos)).toBeLessThan(9); }
    }
  });
  it('마을 지키기는 우리 땅에 들어온 적을 쫓아낸 뒤 돌아온다', () => {
    const { s, me } = camp(); hire(s, me, 'pikeman', 4); me.pos = { x: 70, z: 70 }; run(s, 12);
    const far = raider(s, { x: 60, z: 20 }), foe = raider(s, { x: hall(s).pos.x, z: hall(s).pos.z + 20 });
    far.power = foe.power = 0.1; far.slow = foe.slow = { until: 1e9, power: 1 };
    run(s, 25);
    expect(foe.activity === 'down' || !s.units.includes(foe)).toBe(true); expect(far.hp).toBe(far.maxHp);
    run(s, 15); for (const u of mercs(s)) expect(dist(u.pos, hall(s).pos)).toBeLessThan(20);
  });
  it('따라가기는 앞장선 사람 곁에 머물고, 가는 길에 흩어지지 않는다', () => {
    const { s, me } = camp(); hire(s, me, 'bulwark', 2); hire(s, me, 'pikeman', 2); hire(s, me, 'archer', 2);
    order(s, { type: 'follow', unitId: me.id });
    applyCommand(s, { type: 'heroInput', unitId: me.id, input: input({ dir: { x: 1, z: -0.4 } }) }); run(s, 8);
    applyCommand(s, { type: 'heroInput', unitId: me.id, input: input() }); run(s, 4);
    for (const u of mercs(s)) expect(dist(u.pos, me.pos)).toBeLessThan(9);
  });
  it('방패잡이는 앞줄에, 활잡이는 뒷줄에 선다', () => {
    const { s, me } = camp(); hire(s, me, 'archer', 2); hire(s, me, 'pikeman', 2); hire(s, me, 'bulwark', 2);
    const post = { x: 0, z: 0 }, h = hall(s).pos, d = Math.sqrt(h.x * h.x + h.z * h.z), ahead = (u: Unit) => (-u.pos.x * h.x - u.pos.z * h.z) / d;
    order(s, { type: 'guard', at: post }); me.pos = { x: 70, z: 70 }; run(s, 30);
    const of = (k: UnitKind) => mercs(s).filter(u => u.kind === k).map(ahead);
    expect(Math.min(...of('bulwark'))).toBeGreaterThan(Math.max(...of('pikeman'))); expect(Math.min(...of('pikeman'))).toBeGreaterThan(Math.max(...of('archer')));
    const all = mercs(s); for (const a of all) for (const b of all) if (a !== b) expect(dist(a.pos, b.pos)).toBeGreaterThan(0.7);
  });
  it('지키기 중에도 쳐들어온 상대 용병에게 맞서 싸운다', () => {
    const { s, me } = camp(); hire(s, me, 'bulwark', 2); startSiege(s); const mine = mercs(s), at = { ...mine[0].pos };
    order(s, { type: 'guard', at });
    const q = { id: s.nextId++, civId: 1, name: '적', kind: 'pikeman' as UnitKind, order: { type: 'attack', at } as Order }; s.squads.push(q);
    const foes = [0, 1].map(i => { const u = makeNpc(s, 1, 'pikeman', { x: at.x + 7, z: at.z + i * 2 }); u.squadId = q.id; return u; });
    run(s, 8); expect(foes.some(u => u.hp < u.maxHp || u.activity === 'down')).toBe(true); expect(mine.some(u => u.foughtAt > s.time - 8)).toBe(true);
  });
  it('창잡이는 달려드는 말 앞에서 창을 버틴다', () => {
    const { s, me } = camp(); hire(s, me, 'pikeman'); startSiege(s); const p = mercs(s)[0], foe = rivalHero(s); p.pos = { x: 0, z: 0 }; me.pos = { x: -30, z: 0 };
    order(s, { type: 'guard', at: { x: 0, z: 0 } }); foe.pos = { x: 22, z: 1.5 };
    const v = makeVehicle(s, 1, 'horse', { x: 22, z: 0 }, -Math.PI / 2), hp = v.hp; expect(applyCommand(s, { type: 'ride', unitId: foe.id })).toBeNull();
    let held = false;
    for (let i = 0; i < 80; i++) { applyCommand(s, { type: 'heroInput', unitId: foe.id, input: input({ dir: { x: p.pos.x - v.pos.x, z: p.pos.z - v.pos.z }, sprint: true }) }); step(s, TICK); held ||= p.blocking; }
    expect(held).toBe(true); expect(v.hp).toBeLessThan(hp);
  });
  it('활잡이는 다가오는 적에게서 물러나며 쏜다', () => {
    const { s, me } = camp(); hire(s, me, 'archer'); me.pos = { x: 70, z: 70 };
    const a = mercs(s)[0]; a.pos = { x: 0, z: 0 }; order(s, { type: 'attack', at: { x: 0, z: 0 } });
    const foe = raider(s, { x: 0, z: 9 }, 400); foe.slow = { until: 1e9, power: 0.6 };
    let near = 99; for (let i = 0; i < 200; i++) { step(s, 0.05); near = Math.min(near, dist(a.pos, foe.pos)); }
    expect(foe.hp).toBeLessThan(400); expect(near).toBeGreaterThan(2.5);
  });
});

describe('공방전', () => {
  it('성벽에 막히면 뚫고 들어가 건물을 부순다. 평화 때는 부수지 않는다', () => {
    for (const war of [false, true]) {
      const { s, me } = camp(); hire(s, me, 'pikeman', 6); const h = hall(s, 1), base = h.pos;
      const house = done(s, 1, 'house', { x: base.x - 14, z: base.z + 14 }), at = house.pos;
      const ring = [-1.5, -0.5, 0.5, 1.5].flatMap(i => [done(s, 1, 'wall', { x: at.x + i * 3.5, z: at.z + 7 }), done(s, 1, 'wall', { x: at.x + i * 3.5, z: at.z - 7 }), done(s, 1, 'wall', { x: at.x - 7, z: at.z + i * 3.5 }, Math.PI / 2), done(s, 1, 'wall', { x: at.x + 7, z: at.z + i * 3.5 }, Math.PI / 2)]);
      for (const w of ring) w.hp = 150; house.hp = 200; h.cooldown = 1e9;
      s.units.filter(u => u.bot).forEach(u => { u.pos = { x: 70, z: 70 }; }); me.pos = { x: -70, z: 70 };
      mercs(s).forEach((u, i) => { u.pos = { x: at.x - 14 + i, z: at.z + 14 }; });
      if (war) startSiege(s); order(s, { type: 'attack', at: { ...at } }); run(s, 60);
      if (war) { expect(s.buildings.includes(house)).toBe(false); expect(s.buildings.filter(b => b.type === 'wall').length).toBeLessThan(16); expect(s.buildings.filter(b => b.type === 'wall').length).toBeGreaterThan(5); }
      else expect(house.hp).toBe(200);
    }
  });
});
