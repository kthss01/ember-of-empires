import { describe, expect, it } from 'vitest';
import { TICK } from '../src/sim/config';
import { applyCommand, step } from '../src/sim/step';
import { placementProblem, tileShare } from '../src/sim/territory';
import type { BuildingType, GameState, Vec2 } from '../src/sim/types';
import { createGame } from '../src/sim/world';

const game = (seed = 7) => createGame({ seed, civs: [{ factionId: 'neoul', heroes: 1 }, { factionId: 'moru', heroes: 0 }] });
const run = (s: GameState, seconds: number) => { for (let i = 0; i < seconds / TICK; i++) step(s, TICK); };
const hero = (s: GameState) => s.units.find(u => u.hero)!;
const squad = (s: GameState, job: string, civId = 0) => s.squads.find(x => x.civId === civId && x.job === job)!;
function spot(s: GameState, type: BuildingType, civId = 0): Vec2 {
  const h = s.buildings.find(b => b.civId === civId && b.type === 'hall')!.pos;
  for (let r = 8; r < 34; r++) for (let a = 0; a < 6.28; a += 0.3) {
    const at = { x: h.x + Math.cos(a) * r, z: h.z + Math.sin(a) * r };
    if (!placementProblem(s, civId, type, at)) return at;
  }
  throw new Error('자리 없음');
}

describe('게임 규칙', () => {
  it('같은 씨앗이면 같은 결과가 나온다', () => {
    const a = game(), b = game();
    run(a, 60); run(b, 60);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('저장했다가 불러와도 이어서 같은 결과가 나온다', () => {
    const a = game(); run(a, 30);
    const b = JSON.parse(JSON.stringify(a)) as GameState;
    run(a, 30); run(b, 30);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('채집꾼이 명령받은 자원을 모은다', () => {
    const s = game(), before = s.civs[0].stock.stone;
    for (const q of s.squads.filter(x => x.civId === 0 && x.job === 'gatherer'))
      expect(applyCommand(s, { type: 'squadOrder', civId: 0, squadId: q.id, order: { type: 'gather', kind: 'stone' } })).toBeNull();
    run(s, 60);
    expect(s.civs[0].stock.stone).toBeGreaterThan(before + 30);
  });

  it('건설꾼이 자재를 날라 건물을 완성한다', () => {
    const s = game(), at = spot(s, 'house');
    expect(applyCommand(s, { type: 'place', civId: 0, building: 'house', at })).toBeNull();
    expect(s.buildings.at(-1)!.progress).toBe(0);
    run(s, 60);
    expect(s.buildings.find(b => b.civId === 0 && b.type === 'house')!.progress).toBe(1);
    run(s, 40);
    expect(s.units.filter(u => u.civId === 0 && !u.hero).length).toBeGreaterThan(24);
  });

  it('봉화대를 완성하면 영토가 넓어진다', () => {
    const s = game(), before = tileShare(s, 0), h = s.buildings[0].pos;
    let at: Vec2 | null = null;
    for (let r = 34; r > 20 && !at; r--) for (let a = 0; a < 6.28; a += 0.2) {
      const p = { x: h.x + Math.cos(a) * r, z: h.z + Math.sin(a) * r };
      if (!placementProblem(s, 0, 'outpost', p)) { at = p; break; }
    }
    applyCommand(s, { type: 'place', civId: 0, building: 'outpost', at: at! });
    run(s, 90);
    expect(tileShare(s, 0)).toBeGreaterThan(before);
  });

  it('우리 영토 밖에는 집을 지을 수 없다', () => {
    const s = game();
    expect(applyCommand(s, { type: 'place', civId: 0, building: 'house', at: { x: 48, z: -36 } })).toMatch(/영토/);
  });

  it('직업에 맞지 않는 명령과 다른 문명의 조는 거부한다', () => {
    const s = game();
    expect(applyCommand(s, { type: 'squadOrder', civId: 0, squadId: squad(s, 'builder').id, order: { type: 'attack', at: { x: 0, z: 0 } } })).toBeTruthy();
    expect(applyCommand(s, { type: 'squadOrder', civId: 0, squadId: squad(s, 'soldier', 1).id, order: { type: 'auto' } })).toBeTruthy();
  });

  it('조가 영웅을 따라온다', () => {
    const s = game(), h = hero(s), q = squad(s, 'soldier');
    applyCommand(s, { type: 'squadOrder', civId: 0, squadId: q.id, order: { type: 'follow', unitId: h.id } });
    applyCommand(s, { type: 'heroInput', unitId: h.id, input: { dir: { x: 1, z: -1 }, sprint: false, work: false, attack: false } });
    run(s, 5);
    applyCommand(s, { type: 'heroInput', unitId: h.id, input: { dir: { x: 0, z: 0 }, sprint: false, work: false, attack: false } });
    run(s, 8);
    for (const u of s.units.filter(x => x.squadId === q.id)) expect(Math.hypot(u.pos.x - h.pos.x, u.pos.z - h.pos.z)).toBeLessThan(8);
  });

  it('화톳마루가 무너지면 승패가 난다', () => {
    const s = game();
    s.buildings.find(b => b.civId === 1 && b.type === 'hall')!.hp = 0;
    step(s, TICK);
    expect(s.winner).toBe(0);
  });
});
