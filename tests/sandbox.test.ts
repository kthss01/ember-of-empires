import { describe, expect, it } from 'vitest';
import { readCommand } from '../src/net/guard';
import { MATCH_SECONDS } from '../src/sim/config';
import { RIDE_IDS, SANDBOX_SEED, setUpSandbox } from '../src/sim/sandbox';
import { applyCommand, step } from '../src/sim/step';
import { TECHS } from '../src/sim/techs';
import type { Era, GameState, Mode, TestAct, Unit } from '../src/sim/types';
import { createGame } from '../src/sim/world';

const fresh = (mode: Mode = 'sandbox'): GameState => {
  const s = createGame({ seed: SANDBOX_SEED, mode, civs: [{ factionId: 'moru', heroes: 1 }, { factionId: 'irang', heroes: 0 }] });
  if (mode === 'sandbox') setUpSandbox(s);
  return s;
};
const me = (s: GameState): Unit => s.units.find(u => u.hero && !u.bot)!;
const test = (s: GameState, t: TestAct): string | null => applyCommand(s, { type: 'test', unitId: me(s).id, test: t });
const run = (s: GameState, seconds: number): void => { for (let i = 0; i < seconds * 20; i++) step(s, 0.05); };

describe('시험 명령은 시험 모드에서만 통한다', () => {
  const acts: TestAct[] = [{ act: 'era', era: 4 }, { act: 'civ', faction: 'seori' }, { act: 'fill' }, { act: 'techs', all: true }, { act: 'ride', vehicle: 'tank', sit: true }, { act: 'mendRides' }, { act: 'clearRides' }, { act: 'set', safe: true, speed: 10, war: true }];
  it('보통 판과 전투 연습은 모두 거절하고 아무것도 바꾸지 않는다', () => {
    for (const mode of ['match', 'duel'] as Mode[]) {
      const s = fresh(mode), before = JSON.stringify(s);
      for (const t of acts) expect(test(s, t)).toBe('시험 모드에서만 할 수 있습니다');
      expect(JSON.stringify(s)).toBe(before);
    }
  });
  it('보통 판에 설정만 끼워 넣어도 거절한다', () => {
    const s = fresh('match'); s.sandbox = { by: me(s).id, speed: 1, safe: true, endless: true };
    for (const t of acts) expect(test(s, t)).not.toBeNull();
    expect(s.civs[0].era).toBe(0);
  });
  it('멀티 서버는 시험 명령을 읽지 않는다', () => {
    for (const t of acts) expect(readCommand({ type: 'test', unitId: 1, test: t }, { unitId: 1, civId: 0, allies: [1] })).toBeNull();
  });
});

describe('시험 모드', () => {
  it('시간이 다 지나도 끝나지 않고, 저장했다 불러와도 같다', () => {
    const s = fresh(); s.time = MATCH_SECONDS + 5; run(s, 3);
    expect(s.winner).toBeNull();
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
  it('어느 시대로든 오가고 그 시대까지의 기술과 장비를 갖춘다', () => {
    const s = fresh();
    for (const era of [4, 1, 3, 0, 2] as Era[]) {
      expect(test(s, { act: 'era', era })).toBeNull(); run(s, 1);
      expect(s.civs[0].era).toBe(era);
      expect(Math.max(...s.civs[0].techs.map(t => TECHS[t].era))).toBe(era);
      expect(me(s).gear.body?.item).toBe(`body${era + 1}`);
    }
    expect(test(s, { act: 'era', era: 9 as Era })).not.toBeNull();
  });
  it('모든 탈것이 놓여 있고, 하나씩 바로 타고 몰 수 있다', () => {
    const first = fresh();
    for (const v of RIDE_IDS) expect(first.vehicles.some(x => x.type === v), v).toBe(true);
    for (const v of RIDE_IDS) {
      const s = fresh();
      test(s, { act: 'clearRides' });
      expect(test(s, { act: 'ride', vehicle: v, sit: true }), v).toBeNull();
      const u = me(s), car = s.vehicles.find(x => x.id === u.vehicleId)!, at = { ...car.pos };
      expect(car.type).toBe(v);
      applyCommand(s, { type: 'heroInput', unitId: u.id, input: { dir: { x: 1, z: 0 }, sprint: false, work: false, attack: false, block: false, aiming: false, aim: { x: 1, z: 0 }, pitch: 0 } });
      run(s, 9); // 끄는 대포는 천천히 돈다.
      expect(Math.abs(car.pos.x - at.x) + Math.abs(car.pos.z - at.z), v).toBeGreaterThan(2);
    }
  });
});
