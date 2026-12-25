import { describe, expect, it } from 'vitest';
import { applyCommand } from '../src/sim/step';
import { mayHurt } from '../src/sim/law';
import { BUILDINGS, ERAS } from '../src/sim/config';
import { ITEMS } from '../src/sim/items';
import { arena, game, hall, hero, input, rich, rivalHero, run, startSiege } from './helpers';

describe('기본 규칙', () => {
  it('용병 없이 캐릭터 한 명씩으로 시작한다', () => {
    const s = game();
    expect(s.units.filter(u => u.kind === 'hero')).toHaveLength(2);
    expect(s.units.filter(u => u.squadId !== null)).toHaveLength(0);
  });
  it('같은 씨앗이면 같은 결과이고, 저장했다 불러와도 같다', () => {
    const a = game(), b = game();
    run(a, 30); run(b, 15);
    const c = JSON.parse(JSON.stringify(b)); run(c, 15);
    expect(c).toEqual(a);
  });
  it('직접 캐서 화톳마루에 맡긴다', () => {
    const s = arena(), u = hero(s), wood = s.civs[0].stock.wood;
    u.pos = { x: hall(s).pos.x, z: hall(s).pos.z - 25 };
    s.nodes = [{ id: 9001, kind: 'wood', pos: { x: u.pos.x, z: u.pos.z - 1.5 }, amount: 60, max: 60 }];
    applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ work: true }) });
    run(s, 5);
    expect(u.carry!.amount).toBeGreaterThan(8);
    u.pos = { x: hall(s).pos.x + 6, z: hall(s).pos.z };
    run(s, 0.1);
    expect(s.civs[0].stock.wood).toBeGreaterThan(wood + 8);
  });
  it('건물은 단계마다 자재가 있어야 올라간다', () => {
    const s = arena(), u = hero(s), h = hall(s);
    const at = { x: h.pos.x + 14, z: h.pos.z };
    s.civs[0].stock.wood = 20; s.civs[0].stock.fiber = 6;
    expect(applyCommand(s, { type: 'place', civId: 0, building: 'house', at })).toBeNull();
    const b = s.buildings.at(-1)!;
    u.pos = { x: at.x + 3, z: at.z };
    applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ work: true }) });
    run(s, 30);
    expect(b.progress).toBeCloseTo(0.2);
    rich(s); run(s, 30);
    expect(b.progress).toBe(1);
  });
  it('공방전 전에는 남의 영토에서 땅 주인을 다치게 할 수 없다', () => {
    const s = arena(), me = hero(s), foe = rivalHero(s);
    expect(mayHurt(s, me.civId, foe)).toBe(false);
    foe.pos = { x: 0, z: 0 };
    expect(mayHurt(s, me.civId, foe)).toBe(true);
    foe.pos = { ...hall(s, 0).pos };
    expect(mayHurt(s, me.civId, foe)).toBe(true);
    foe.pos = { ...hall(s, 1).pos }; startSiege(s);
    expect(mayHurt(s, me.civId, foe)).toBe(true);
  });
  it('휘두르면 앞의 적이 맞는다', () => {
    const s = arena(), me = hero(s), foe = rivalHero(s);
    me.pos = { x: 0, z: 0 }; foe.pos = { x: 0, z: 1.8 };
    applyCommand(s, { type: 'heroInput', unitId: me.id, input: input({ attack: true, aim: { x: 0, z: 1 } }) });
    run(s, 0.6);
    expect(foe.hp).toBeLessThan(foe.maxHp);
  });
  it('기술을 배워 시대를 연다', () => {
    const s = arena(); rich(s); const c = s.civs[0]; c.knowledge = 999;
    expect(applyCommand(s, { type: 'advanceEra', civId: 0 })).toMatch('기술');
    for (const tech of ['fire', 'knap', 'cord'] as const) expect(applyCommand(s, { type: 'learn', civId: 0, tech })).toBeNull();
    expect(applyCommand(s, { type: 'advanceEra', civId: 0 })).toBeNull();
    expect(c.era).toBe(1);
  });
  it('모든 건물과 장비의 비용은 그 시대에 구할 수 있다', () => {
    const late: Record<string, number> = { brick: 1, copper: 1, bronze: 1, iron: 2, steel: 2, powder: 2, coal: 3, parts: 3, oil: 4, fuel: 4, circuit: 4 };
    for (const b of Object.values(BUILDINGS)) for (const g of Object.keys(b.cost)) expect(late[g] ?? 0, b.name + g).toBeLessThanOrEqual(b.era);
    for (const i of Object.values(ITEMS)) for (const g of Object.keys(i.cost)) expect(late[g] ?? 0, i.name + g).toBeLessThanOrEqual(i.tier - 1);
    for (const [e, spec] of Object.entries(ERAS)) for (const g of Object.keys(spec.cost)) expect(late[g] ?? 0).toBeLessThanOrEqual(Number(e));
  });
});
