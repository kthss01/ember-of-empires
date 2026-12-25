import { describe, expect, it } from 'vitest';
import { hurtUnit } from '../src/sim/combat';
import { taskFor, tasksOf, workOn } from '../src/sim/build';
import { BUILDINGS, FOLK, STAGES } from '../src/sim/config';
import { folkOf, settle } from '../src/sim/folk';
import { NODES } from '../src/sim/goods';
import { mayHurt } from '../src/sim/law';
import { isMilitia } from '../src/sim/merc';
import { readCommand } from '../src/net/guard';
import { makeNpc } from '../src/sim/npc';
import { gatherRate, folkGather, maxHpOf } from '../src/sim/stats';
import { applyCommand } from '../src/sim/step';
import { folkLimit, mercLimit } from '../src/sim/territory';
import type { FolkWork, GameState, ResourceKind, Unit, UnitKind, Vec2 } from '../src/sim/types';
import { dist } from '../src/sim/util';
import { createGame, makeBuilding } from '../src/sim/world';
import { arena, done, game, hall, hero, input, rich, run, startSiege } from './helpers';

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

/** 무기를 든 주민 n명을 at에 세운다. */
function militia(s: GameState, civId: number, n: number, at: Vec2, era: 0 | 1 | 2 | 3 | 4 = 0): Unit[] {
  s.civs[civId].era = era; s.civs[civId].folk ??= { work: 'even', war: 'guard', nextAt: 1e9 };
  return Array.from({ length: n }, (_, i) => { const u = makeNpc(s, civId, 'villager', { x: at.x + i * 1.5, z: at.z }); u.job = 'soldier'; u.garb = era; u.hp = u.maxHp = maxHpOf(s, u); return u; });
}
function hired(s: GameState, civId: number, kind: UnitKind, at: Vec2): Unit {
  const u = makeNpc(s, civId, kind, at), squad = { id: s.nextId++, civId, name: '', kind, order: { type: 'attack' as const, at: { ...at } } };
  s.squads.push(squad); u.squadId = squad.id; return u;
}

describe('전쟁 때의 주민', () => {
  it('예고 종이 울리면 돌아와 무기를 들고, 끝나면 다시 일한다', () => {
    const s = village(), u = folkOf(s, 0)[0]; node(s, 'wood', near(s, 20, 0)); hero(s).pos = { x: 0, z: 60 }; u.pos = near(s, 22, 0);
    s.siege = { phase: 'warning', until: s.time + 60, round: 1 }; run(s, 15);
    expect(folkOf(s, 0).every(isMilitia)).toBe(true);
    s.siege = { phase: 'peace', until: s.time + 900, round: 1 }; run(s, 20);
    expect(folkOf(s, 0).some(isMilitia)).toBe(false); expect(folkOf(s, 0).some(x => x.job === 'gatherer' && x.target !== null)).toBe(true);
  });
  it('어느 시대에도 민병 둘이 같은 시대 용병 한 명을 못 이긴다', () => {
    for (const [era, kind] of [[0, 'pikeman'], [1, 'bulwark'], [2, 'bulwark'], [3, 'musketeer'], [4, 'musketeer']] as const) {
      let lost = 0;
      for (let seed = 1; seed <= 8; seed++) {
        const s = arena(); s.rng = seed * 977; startSiege(s); s.units = s.units.filter(u => !u.hero || (u.pos = { x: 100, z: 100 }, false));
        const us = militia(s, 0, 2, { x: hall(s).pos.x + 18, z: hall(s).pos.z }, era), foe = hired(s, 1, kind, { x: hall(s).pos.x + 24, z: hall(s).pos.z }); s.civs[0].folk!.nextAt = 1e9;
        for (let i = 0; i < 120 && foe.activity !== 'down' && us.some(u => u.activity !== 'down'); i++) run(s, 1);
        if (us.every(u => u.activity === 'down')) lost++;
      }
      expect(lost, `${era} ${kind}`).toBeGreaterThanOrEqual(6);
    }
  });
  it('우리 땅에 들어온 적을 막지만 남의 땅으로 쳐들어가지 않는다', () => {
    const s = village(); s.units = s.units.filter(u => u.kind !== 'villager'); const us = militia(s, 0, 3, near(s, 8, 0)), foe = hired(s, 1, 'pikeman', near(s, 22, 0)); startSiege(s);
    run(s, 8); expect(foe.hurtAt).toBeGreaterThan(0); foe.pos = { x: 48, z: -40 }; foe.hp = 95; run(s, 10);
    for (const u of us) if (u.activity !== 'down') expect(dist(u.pos, hall(s).pos)).toBeLessThan(45);
  });
  it('따라오라고 하면 나를 따라다닌다', () => {
    const s = village(), u = hero(s); s.units = s.units.filter(x => x.kind !== 'villager'); const us = militia(s, 0, 3, near(s, 8, 0));
    Object.assign(s.civs[0].folk!, { war: 'follow', leadId: u.id }); startSiege(s); u.pos = { x: 0, z: 0 }; run(s, 25);
    for (const x of us) expect(dist(x.pos, u.pos)).toBeLessThan(10);
  });
  it('숨으라고 하면 집에 들어가 다치지 않고, 끝나면 나온다', () => {
    const s = village(); s.civs[0].folk!.war = 'hide'; startSiege(s); run(s, 15);
    const u = folkOf(s, 0)[0]; expect(u.inside).toBe(hall(s).id); expect(mayHurt(s, 1, u)).toBe(false); expect(hurtUnit(s, u, { damage: 20, civId: 1, by: null, from: { x: 0, z: 0 } })).toBe('none');
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    s.siege = { phase: 'peace', until: s.time + 900, round: 1 }; run(s, 1); expect(folkOf(s, 0).every(x => x.inside === undefined)).toBe(true);
  });
  it('쓰러뜨려도 금을 주지 않고, 전쟁이 끝난 뒤에 돌아온다', () => {
    const s = village(); startSiege(s); run(s, 1.1); const u = folkOf(s, 0)[0], gold = s.civs[1].stock.gold; hurtUnit(s, u, { damage: 999, civId: 1, by: null, from: { x: 0, z: 0 } });
    expect(s.civs[1].stock.gold).toBe(gold); run(s, 60); expect(folkOf(s, 0)).toHaveLength(2); s.siege = { phase: 'peace', until: s.time + 900, round: 1 }; run(s, 15); expect(folkOf(s, 0)).toHaveLength(3);
  });
  it('평화에 우리 땅의 주민은 야만인 말고는 아무도 다치게 할 수 없다', () => {
    const s = village(), u = folkOf(s, 0)[0]; expect(mayHurt(s, 1, u)).toBe(false); expect(mayHurt(s, s.civs.length - 1, u)).toBe(true); startSiege(s); expect(mayHurt(s, 1, u)).toBe(true);
  });
});

describe('주민에게 내리는 명령', () => {
  it('평소의 명령에 따라 짓는 사람의 수가 달라진다', () => {
    const count = (work: FolkWork) => {
      const s = village(); rich(s); s.nodes = []; for (let i = 0; i < 4; i++) node(s, 'wood', near(s, 14, i * 4 - 6));
      for (const x of [-14, -20]) makeBuilding(s, 0, 'house', near(s, x, 12)).progress = 0.3;
      expect(applyCommand(s, { type: 'folkWork', civId: 0, work })).toBeNull(); run(s, 4);
      return folkOf(s, 0).filter(u => u.job === 'builder').length;
    };
    expect(count('gather')).toBe(0); expect(count('even')).toBe(2); expect(count('build')).toBe(3);
  });
  it('명령하면 쉬던 주민이 바로 일어나지만, 거듭 눌러 쉬는 시간을 없앨 수는 없다', () => {
    const s = village(); for (let i = 0; i < 4; i++) node(s, 'wood', near(s, 14, i * 4 - 6)); hero(s).pos = { x: 0, z: 60 };
    const idle = (work: FolkWork) => { for (const u of folkOf(s, 0)) { u.target = null; u.carry = null; u.mind!.until = s.time + 15; } applyCommand(s, { type: 'folkWork', civId: 0, work }); run(s, 1); return folkOf(s, 0).filter(u => u.target === null).length; };
    run(s, 1); expect(idle('gather')).toBe(0); expect(idle('even')).toBe(3); run(s, 60); expect(idle('gather')).toBe(0);
  });
  it('따라오기는 우리 편 캐릭터만 따른다', () => {
    const s = village(), u = hero(s), foe = s.units.find(x => x.bot)!;
    expect(applyCommand(s, { type: 'folkWar', civId: 0, war: 'follow', leadId: foe.id })).not.toBeNull(); expect(s.civs[0].folk!.war).toBe('guard');
    expect(applyCommand(s, { type: 'folkWar', civId: 0, war: 'follow', leadId: u.id })).toBeNull(); expect(s.civs[0].folk).toMatchObject({ war: 'follow', leadId: u.id });
    expect(applyCommand(s, { type: 'folkWar', civId: 0, war: 'hide' })).toBeNull(); expect(s.civs[0].folk!.leadId).toBeUndefined();
    const who = { unitId: u.id, civId: 0, allies: [u.id] };
    expect(readCommand({ type: 'folkWar', war: 'follow', leadId: foe.id }, who)).toBeNull(); expect(readCommand({ type: 'folkWork', work: 'constructor' }, who)).toBeNull();
    expect(readCommand({ type: 'folkWork', work: 'build', civId: 1 }, who)).toEqual({ type: 'folkWork', civId: 0, work: 'build' });
  });
  it('정복을 노리는 AI는 민병을 데리고 나선다', () => {
    const s = game(5, 'normal'), b = s.units.find(u => u.bot)!; b.bot!.aim = 'conquest'; s.civs[b.civId].era = 1; b.bot!.later = { aim: 1e9 }; s.siege = { ...s.siege, round: 2 }; run(s, 5);
    expect(s.civs[b.civId].folk).toMatchObject({ war: 'follow', leadId: b.id });
  });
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
  it('공사 둘레의 일감 자리에 서로 다르게 서고, 내가 하는 일감은 비켜 간다', () => {
    const s = village(), u = hero(s); rich(s); u.pos = { x: 0, z: 60 }; s.civs[0].folk!.work = 'build';
    const b = makeBuilding(s, 0, 'barracks', near(s, 0, 30)); b.progress = STAGES[0].upto; run(s, 25);
    const crew = () => folkOf(s, 0).filter(x => x.target === b.id && x.activity === 'build'), spots = () => crew().map(x => taskFor(tasksOf(b), x.pos)!);
    expect(crew()).toHaveLength(FOLK.crew); expect(b.progress).toBeGreaterThan(STAGES[0].upto);
    expect(spots().every(x => x.near)).toBe(true); expect(new Set(spots().map(x => x.index)).size).toBe(FOLK.crew);
    const mine = spots()[0].index, at = tasksOf(b)[mine].at; applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ work: true }) });
    let shared = 0; for (let i = 0; i < 12; i++) { u.pos = { ...at }; run(s, 1); if (i > 6 && spots().some(x => x.index === mine)) shared++; } expect(shared).toBe(0);
  });
  it('주민이 거든다고 내 손이 빨라지거나 느려지지 않는다', () => {
    const gain = (help: boolean) => {
      const s = village(), u = hero(s); rich(s); if (!help) s.units = s.units.filter(x => x.kind !== 'villager');
      const b = makeBuilding(s, 0, 'barracks', near(s, 0, 30)); b.progress = STAGES[0].upto; b.delivered = { ...BUILDINGS.barracks.cost }; u.pos = { ...tasksOf(b)[0].at };
      for (const x of folkOf(s, 0)) x.pos = { ...u.pos }; const before = b.progress; for (const x of folkOf(s, 0)) x.activity = 'build', x.workedAt = s.time, x.target = b.id;
      workOn(s, u, b, 0.05); return b.progress - before;
    };
    expect(gain(true)).toBeCloseTo(gain(false), 9);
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
