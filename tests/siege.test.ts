import { describe, expect, it } from 'vitest';
import { ALARM, MATCH_SECONDS, SIEGE } from '../src/sim/config';
import { applyCommand } from '../src/sim/step';
import { placementProblem, recomputeTerritory, tileShare } from '../src/sim/territory';
import { tileIndex } from '../src/sim/util';
import { makeUnit } from '../src/sim/world';
import { arena, done, hall, hero, input, rich, run, startSiege } from './helpers';

const soldiers = (s: ReturnType<typeof arena>, civId: number, n: number, at: { x: number; z: number }) => {
  const q = s.squads.find(x => x.civId === civId && x.job === 'soldier')!;
  return Array.from({ length: n }, (_, i) => makeUnit(s, civId, q.id, 'soldier', { x: at.x + (i % 4), z: at.z + Math.floor(i / 4) }));
};
const attack = (s: ReturnType<typeof arena>, civId: number, at: { x: number; z: number }) => {
  const q = s.squads.find(x => x.civId === civId && x.job === 'soldier')!;
  expect(applyCommand(s, { type: 'squadOrder', civId, squadId: q.id, order: { type: 'attack', at } })).toBeNull();
  return q;
};

describe('공방전', () => {
  it('첫 공방전은 12~15분에 시작하고 모두 판 안에서 끝난다', () => {
    expect(SIEGE.starts[0]).toBeGreaterThanOrEqual(12 * 60);
    expect(SIEGE.starts[0]).toBeLessThanOrEqual(15 * 60);
    SIEGE.starts.forEach((t, i) => expect(t + SIEGE.length).toBeLessThanOrEqual(SIEGE.starts[i + 1] - SIEGE.warning || MATCH_SECONDS));
  });

  it('평화, 60초 예고, 공방전, 평화 순서로 돌고 그때마다 알린다', () => {
    const s = arena(), said = () => s.events.at(-1)!.text;
    expect(s.siege).toMatchObject({ phase: 'peace', until: SIEGE.starts[0] - 60 });
    s.time = s.siege.until - 0.5; run(s, 1);
    expect(s.siege).toMatchObject({ phase: 'warning', until: SIEGE.starts[0], round: 1 });
    expect(said()).toMatch(/1분 뒤/);
    s.time = s.siege.until - 0.5; run(s, 1);
    expect(s.siege).toMatchObject({ phase: 'active', until: SIEGE.starts[0] + SIEGE.length, round: 1 });
    expect(said()).toMatch(/시작/);
    s.time = s.siege.until - 0.5; run(s, 1);
    expect(s.siege).toMatchObject({ phase: 'peace', until: SIEGE.starts[1] - 60, round: 1 });
    expect(said()).toMatch(/끝났습니다/);
  });

  it('건물은 공방전일 때만 피해를 입는다', () => {
    const s = arena(), h = hero(s), house = done(s, 1, 'house', { x: 0, z: 0 });
    h.pos = { x: 0, z: 3.4 };
    applyCommand(s, { type: 'heroInput', unitId: h.id, input: input({ attack: true }) });
    run(s, 3);
    expect(house.hp).toBe(house.maxHp);
    startSiege(s); run(s, 3);
    expect(house.hp).toBeLessThan(house.maxHp);
    expect(house.hurtBy).toBe(0);
  });

  it('평화 때 병사끼리는 싸우지만 일꾼은 다치지 않는다', () => {
    const s = arena();
    const mine = soldiers(s, 0, 4, { x: 0, z: 0 }), foes = soldiers(s, 1, 4, { x: 0, z: 5 });
    const worker = makeUnit(s, 1, s.squads.find(q => q.civId === 1 && q.job === 'builder')!.id, 'builder', { x: 2, z: 2 });
    attack(s, 0, { x: 0, z: 5 }); attack(s, 1, { x: 0, z: 0 });
    run(s, 6);
    expect(Math.min(...foes.map(u => u.hp / u.maxHp))).toBeLessThan(1);
    expect(Math.min(...mine.map(u => u.hp / u.maxHp))).toBeLessThan(1);
    expect(worker.hp).toBe(worker.maxHp);
  });

  it('공방전이 끝나면 공격하던 조가 돌아온다', () => {
    const s = arena(); soldiers(s, 0, 2, { x: 0, z: 0 });
    startSiege(s);
    const q = attack(s, 0, { x: 20, z: 0 });
    s.siege.until = s.time + 1; run(s, 2);
    expect(q.order.type).toBe('auto');
  });
});

describe('공격 소식', () => {
  const news = (s: ReturnType<typeof arena>, civId: number) => s.events.filter(e => e.kind === 'attacked' && e.civId === civId);

  it('건물이 맞기 시작할 때 한 번 알리고, 잠잠했다가 다시 맞으면 또 알린다', () => {
    const s = arena(), h = hero(s), swing = (attack: boolean) => applyCommand(s, { type: 'heroInput', unitId: h.id, input: input({ attack }) });
    done(s, 1, 'storehouse', { x: 0, z: 0 });
    h.pos = { x: 0, z: 3.6 };
    swing(true); run(s, 3);
    expect(news(s, 1)).toHaveLength(0); // 평화 때는 다치지 않으니 알리지 않는다.
    startSiege(s); run(s, ALARM.quiet + 5);
    expect(news(s, 1)).toMatchObject([{ at: { x: 0, z: 0 }, text: '공격받고 있습니다: 곳간' }]);
    expect(news(s, 0)).toHaveLength(0);
    swing(false); run(s, ALARM.quiet + 1);
    swing(true); run(s, 2);
    expect(news(s, 1)).toHaveLength(2);
  });

  it('멀리 떨어진 곳이 맞으면 따로 알린다', () => {
    const s = arena(); startSiege(s);
    done(s, 1, 'house', { x: -20, z: 0 }); done(s, 1, 'house', { x: 20, z: 0 });
    const h = hero(s);
    applyCommand(s, { type: 'heroInput', unitId: h.id, input: input({ attack: true }) });
    for (const x of [-20, 20]) { h.pos = { x, z: 3.4 }; run(s, 1); }
    expect(news(s, 1)).toHaveLength(2);
  });

  it('시민이 맞으면 알리고, 공격하러 간 병사가 맞는 것은 알리지 않는다', () => {
    const s = arena(); startSiege(s);
    const q = s.squads.find(x => x.civId === 0 && x.job === 'builder')!;
    applyCommand(s, { type: 'squadOrder', civId: 0, squadId: q.id, order: { type: 'guard', at: { x: 0, z: 0 } } });
    makeUnit(s, 0, q.id, 'builder', { x: 0, z: 0 });
    soldiers(s, 1, 2, { x: 0, z: 2 }); attack(s, 1, { x: 0, z: 0 });
    run(s, 3);
    expect(news(s, 0).map(e => e.text)).toEqual(['시민이 공격받고 있습니다']);
    soldiers(s, 0, 4, { x: 1, z: 1 }); attack(s, 0, { x: 0, z: 2 });
    run(s, 3);
    expect(news(s, 0)).toHaveLength(1);
    expect(news(s, 1)).toHaveLength(0);
  });
});

describe('봉화대 뺏기', () => {
  const setup = () => {
    const s = arena(), at = { x: 20, z: -20 };
    rich(s);
    const fort = done(s, 1, 'outpost', at); recomputeTerritory(s);
    return { s, at, fort };
  };

  it('무너지면 영토가 줄고, 무너뜨린 쪽만 그 자리에 세울 수 있다', () => {
    const { s, at, fort } = setup(), before = tileShare(s, 1);
    soldiers(s, 0, 8, { x: at.x - 5, z: at.z + 5 });
    expect(placementProblem(s, 0, 'outpost', at)).not.toBeNull();
    startSiege(s); attack(s, 0, at); run(s, 60);
    expect(s.buildings).not.toContain(fort);
    expect(tileShare(s, 1)).toBeLessThan(before);
    expect(s.ruins).toMatchObject([{ civId: 1, byCiv: 0, pos: at }]);
    expect(placementProblem(s, 0, 'house', at)).toMatch(/영토/);
    expect(applyCommand(s, { type: 'place', civId: 0, building: 'outpost', at })).toBeNull();
    const h = hero(s); h.pos = { x: at.x + 2.6, z: at.z };
    applyCommand(s, { type: 'heroInput', unitId: h.id, input: input({ work: true }) });
    run(s, 60);
    expect(s.tiles[tileIndex(at)]).toBe(0);
    expect(s.ruins).toHaveLength(0);
  });

  it('시간이 지나면 차지할 권리가 사라진다', () => {
    const { s, at, fort } = setup();
    fort.hp = 0; fort.hurtBy = 0; run(s, 0.1);
    expect(placementProblem(s, 0, 'outpost', at)).toBeNull();
    s.time += 300; run(s, 0.1);
    expect(s.ruins).toHaveLength(0);
    expect(placementProblem(s, 0, 'outpost', at)).toMatch(/멉니다/);
  });

  it('상대 화톳마루 영토 안이라도 무너뜨린 봉화대 칸은 우리 땅이 된다', () => {
    const s = arena(), h = hall(s, 1).pos, at = { x: h.x - 14, z: h.z + 6 };
    rich(s);
    const fort = done(s, 1, 'outpost', at);
    fort.hp = 0; fort.hurtBy = 0; run(s, 0.1);
    expect(placementProblem(s, 0, 'outpost', at)).toBeNull();
    done(s, 0, 'outpost', at); recomputeTerritory(s);
    expect(s.tiles[tileIndex(at)]).toBe(0);
    expect(s.tiles[tileIndex(h)]).toBe(1);
  });
});
