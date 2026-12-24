import { describe, expect, it } from 'vitest';
import { applyCommand, step } from '../sim/step';
import type { GameState } from '../sim/types';
import { createGame, makeBuilding } from '../sim/world';
import { groupPlans, planAt, SquadReader } from './command';
import { Guide } from './guide';

const game = () => createGame({ seed: 7, civs: [{ factionId: 'neoul', heroes: 1 }, { factionId: 'moru', heroes: 0 }] });
const hero = (s: GameState) => s.units.find(u => u.hero)!;
const run = (s: GameState, seconds: number) => { for (let i = 0; i < seconds * 20; i++) step(s, 1 / 20); };

describe('명령 미리보기', () => {
  it('가리킨 곳과 직업에 따라 네 가지로 나뉘고, 그대로 명령할 수 있다', () => {
    const s = game(), squads = s.squads.filter(q => q.civId === 0), [gatherer, , builder, soldier] = squads;
    const site = makeBuilding(s, 0, 'house', { x: -48, z: 36 }), foe = s.buildings.find(b => b.civId === 1)!;
    expect(planAt(s, [gatherer], s.nodes[0].pos)[0].verb).toBe('gather');
    expect(planAt(s, [builder], site.pos)[0]).toMatchObject({ verb: 'build', text: '살림집 짓기' });
    expect(planAt(s, [soldier], foe.pos)[0].verb).toBe('attack');
    const all = planAt(s, squads, { x: 70, z: 70 });
    expect(all.every(p => p.verb === 'guard')).toBe(true);
    expect(groupPlans(all).map(g => g.names.length)).toEqual([3, 1]); // 일을 멈추는 조와 병사는 나눠 보여 준다
    for (const p of [...planAt(s, squads, site.pos), ...planAt(s, squads, foe.pos)]) expect(applyCommand(s, { type: 'squadOrder', civId: 0, squadId: p.squad.id, order: p.order })).toBeNull();
  });
});

describe('조의 형편', () => {
  it('지을 것이 없는 건설꾼과 많이 쓰러진 조를 알린다', () => {
    const s = game(), reader = new SquadReader(), builder = s.squads[2], soldier = s.squads[3];
    let views = [builder, soldier].map(q => reader.read(s, q));
    expect(views.map(v => v.alert)).toEqual(['', '']);
    for (let i = 0; i < 12; i++) { run(s, 0.5); views = [builder, soldier].map(q => reader.read(s, q)); }
    expect(views.map(v => v.note)).toEqual(['할 일 없음', '']);
    s.units.filter(u => u.squadId === soldier.id).slice(0, 3).forEach(u => { u.activity = 'down'; u.reviveAt = s.time + 9; });
    expect(reader.read(s, soldier)).toMatchObject({ alert: 'down', up: 3, note: '3명 쓰러짐' });
  });
});

describe('처음 안내', () => {
  it('해낸 것만 차례로 넘기고, 다시 시작하면 전에 지은 건물은 세지 않는다', () => {
    const s = game(), g = new Guide(), h = hero(s);
    g.restart(s); g.update(s, h);
    const walk = () => { h.hero!.dir = { x: 1, z: 0 }; for (let i = 0; i < 20; i++) { h.pos.x += 0.5; g.update(s, h); } h.hero!.dir = { x: 0, z: 0 }; };
    h.pos.x += 2; g.update(s, h); // 떠밀린 것은 걸은 것이 아니다
    expect(g.step).toBe(0);
    walk(); expect(g.step).toBe(1);
    h.carry = { kind: 'wood', amount: 12 }; g.update(s, h); h.carry = null;
    expect(g.update(s, h)).toBe('자원 모으기');
    makeBuilding(s, 0, 'house', { x: -48, z: 36 }, true); g.update(s, h);
    expect(g.step).toBe(3);
    g.noteOrder(); g.update(s, h);
    const fire = makeBuilding(s, 0, 'outpost', { x: -30, z: 40 }); g.update(s, h);
    expect(g.finished).toBe(false);
    fire.progress = 1; g.update(s, h);
    expect(g.finished).toBe(true); expect(g.view(s, h, false)).toBeNull();
    g.restart(s); walk(); h.carry = { kind: 'wood', amount: 12 }; g.update(s, h); h.carry = null; g.update(s, h); g.update(s, h);
    expect(g.view(s, h, false)).toMatchObject({ n: 3, title: '집 짓기' });
  });
});
