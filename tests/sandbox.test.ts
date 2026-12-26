import { describe, expect, it } from 'vitest';
import { readCommand } from '../src/net/guard';
import { CARD_IDS } from '../src/sim/card-list';
import { dayPart, isNight } from '../src/sim/clock';
import { hurtUnit } from '../src/sim/combat';
import { MATCH_SECONDS } from '../src/sim/config';
import { ITEM_IDS, ITEMS, NPCS } from '../src/sim/items';
import { RIDE_IDS, SANDBOX_SEED, setUpSandbox } from '../src/sim/sandbox';
import { SITE, TEST_BUILDINGS, testIssue, topLevel } from '../src/sim/sandbox-build';
import { guestCount, GUESTS } from '../src/sim/sandbox-folk';
import { level, weaponOf } from '../src/sim/stats';
import { applyCommand, step } from '../src/sim/step';
import { TECHS } from '../src/sim/techs';
import type { Era, GameState, Guest, ItemId, Job, Mode, TestAct, Unit, Vec2 } from '../src/sim/types';
import { dist } from '../src/sim/util';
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
  const acts: TestAct[] = [{ act: 'era', era: 4 }, { act: 'civ', faction: 'seori' }, { act: 'fill' }, { act: 'techs', all: true }, { act: 'ride', vehicle: 'tank', sit: true }, { act: 'mendRides' }, { act: 'clearRides' }, { act: 'set', safe: true, speed: 10, war: true },
    { act: 'sky', part: 0.8 }, { act: 'job', job: 'soldier', rank: 5 }, { act: 'heroLevel', level: 30 }, { act: 'cards', all: true }, { act: 'gear', item: 'blade5', grade: 3, plus: 0 }, { act: 'supply' }, { act: 'emptyBag' },
    { act: 'build', building: 'tower', at: { x: 0, z: 0 } }, { act: 'level', buildingId: 1, level: 3 }, { act: 'mend', buildingId: 1 }, { act: 'raze', buildingId: 1 }, { act: 'razeAll', foe: true }, { act: 'spawn', who: 'fighter', count: 5, era: 4 }, { act: 'sweep' }];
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
  const hallOf = (s: GameState, civ: number) => s.buildings.find(b => b.type === 'hall' && b.civId === civ)!;
  const guests = (s: GameState) => s.units.filter(u => u.id !== me(s).id);
  it('직업, 단계, 레벨, 카드, 장비, 먹을 것을 바로 바꾼다', () => {
    const s = fresh(), u = me(s);
    for (const job of ['soldier', 'builder', 'crafter', 'gatherer'] as Job[]) for (const rank of [5, 1, 3]) { expect(test(s, { act: 'job', job, rank })).toBeNull(); expect([u.job, level(u)]).toEqual([job, rank]); }
    test(s, { act: 'heroLevel', level: 16 }); expect(u.cards!.level).toBe(16);
    test(s, { act: 'cards', all: true }); expect(CARD_IDS.every(id => u.cards!.own[id])).toBe(true);
    // 화톳불 곁이 아니어도 바로 꽂아 본다.
    expect(applyCommand(s, { type: 'card', unitId: u.id, act: 'auto' })).toBeNull(); expect(u.cards!.boards[u.job]!.body.length).toBeGreaterThan(0);
    test(s, { act: 'cards', all: false }); expect(Object.keys(u.cards!.own)).toEqual([]);
    for (const item of ITEM_IDS) { expect(test(s, { act: 'gear', item, grade: 2, plus: 0 }), item).toBeNull(); expect(u.gear[ITEMS[item].slot]!.item).toBe(item); step(s, 0.05); }
    expect(new Set([...Object.values(u.gear), ...u.bag].filter(Boolean).map(g => g!.id)).size).toBe([...Object.values(u.gear), ...u.bag].filter(Boolean).length);
    test(s, { act: 'supply' }); expect(u.potions * u.bombs! * u.dishes.feast!).toBeGreaterThan(0);
    test(s, { act: 'emptyBag' }); expect(u.bag).toEqual([]);
  });
  it('하루의 때를 바꿔도 시간은 뒤로 가지 않는다', () => {
    const s = fresh();
    for (const part of [0.8, 0.03, 0.32, 0.65]) { const was = s.time; expect(test(s, { act: 'sky', part })).toBeNull(); expect(s.time).toBeGreaterThan(was); expect(dayPart(s.time)).toBeCloseTo(part); expect(isNight(s.time)).toBe(part === 0.8); }
  });
  it('모든 건물을 재료 없이 바로 세우고, 단계를 바꾸고, 지운다', () => {
    for (const type of TEST_BUILDINGS) for (const foe of [false, true]) {
      const s = fresh(); test(s, { act: 'set', endless: false }); test(s, { act: 'razeAll', foe: true });
      const civ = foe ? 1 : 0, h = hallOf(s, 0).pos, stock = { ...s.civs[0].stock };
      let at: Vec2 | null = null;
      for (let r = 14; r < 70 && !at; r += 3) for (let k = 0; k < 16 && !at; k++) { const p = { x: h.x + Math.cos(k * 0.39) * r, z: h.z + Math.sin(k * 0.39) * r }; if (!testIssue(s, civ, type, p)) at = p; }
      expect(at, type).not.toBeNull();
      expect(test(s, { act: 'build', building: type, at: at!, foe }), type).toBeNull();
      const b = s.buildings[s.buildings.length - 1];
      expect([b.type, b.civId, b.progress, b.hp === b.maxHp]).toEqual([type, civ, 1, true]);
      expect(s.civs[0].stock).toEqual(stock);
      if (topLevel(type) > 1) { const hp = b.maxHp; expect(test(s, { act: 'level', buildingId: b.id, level: 3 })).toBeNull(); expect(b.level).toBe(3); expect(b.maxHp).toBeGreaterThan(hp); }
      else expect(test(s, { act: 'level', buildingId: b.id, level: 3 })).not.toBeNull();
      run(s, 1);
      expect(test(s, { act: 'raze', buildingId: b.id })).toBeNull(); expect(s.buildings).not.toContain(b);
    }
  });
  it('천천히 지으면 단계를 거쳐 저절로 다 서고, 천천히 올릴 수도 있다', () => {
    const s = fresh(), h = hallOf(s, 0).pos;
    let at = h; for (let k = 0; k < 40 && testIssue(s, 0, 'tower', at); k++) at = { x: h.x + Math.cos(k) * (12 + k), z: h.z + Math.sin(k) * (12 + k) };
    expect(test(s, { act: 'build', building: 'tower', at, slow: true })).toBeNull();
    const b = s.buildings[s.buildings.length - 1];
    run(s, SITE.seconds / 2); expect(b.progress).toBeGreaterThan(0.4); expect(b.progress).toBeLessThan(0.6);
    run(s, SITE.seconds / 2 + 1); expect(b.progress).toBe(1); expect(b.hp).toBe(b.maxHp);
    test(s, { act: 'level', buildingId: b.id, level: 2, slow: true }); expect(b.level).toBe(1);
    run(s, SITE.raise + 1); expect([b.level, b.upgrade]).toEqual([2, null]); expect(s.sandbox!.sites).toEqual([]);
  });
  it('화톳마루는 지울 수 없고, 겹치는 자리와 엉뚱한 값은 거절한다', () => {
    const s = fresh(), h = hallOf(s, 0), before = s.buildings.length;
    const bad: TestAct[] = [{ act: 'raze', buildingId: h.id }, { act: 'build', building: 'house', at: h.pos }, { act: 'build', building: 'hall', at: { x: 0, z: 0 } }, { act: 'build', building: 'house', at: { x: NaN, z: 0 } }, { act: 'build', building: 'house', at: { x: 9999, z: 0 } },
      { act: 'level', buildingId: h.id, level: 99 }, { act: 'spawn', who: 'dummy', count: 1e9, era: 0 }, { act: 'spawn', who: 'hero' as Guest, count: 1, era: 0 }, { act: 'spawn', who: 'dummy', count: 1, era: 7 as Era }, { act: 'gear', item: 'nope' as ItemId, grade: 0, plus: 0 }, { act: 'job', job: 'king' as Job }, { act: 'sky', part: NaN }, { act: 'set', speed: -1 }, { act: 'heroLevel', level: 1e6 }];
    for (const t of bad) expect(test(s, t), JSON.stringify(t)).not.toBeNull();
    expect(s.buildings.length).toBe(before);
  });
  it('불러낸 야만인은 고른 시대의 무기와 규칙을 갖추고, 세기는 한 번만 곱한다', () => {
    const power = [1, 1.25, 1.5, 1.8, 2.2], arms = { raider: ['blade', 'spear', 'blade', 'cleaver', 'blade'], slinger: ['bow', 'bow', 'bow', 'gun', 'gun'], chief: ['blade', 'cleaver', 'maul', 'cleaver', 'maul'] };
    for (const who of ['raider', 'slinger', 'chief'] as const) for (const era of [0, 1, 2, 3, 4] as const) {
      const s = fresh(); test(s, { act: 'razeAll', foe: true }); test(s, { act: 'sweep' }); expect(test(s, { act: 'spawn', who, count: 2, era })).toBeNull();
      for (const u of guests(s)) {
        expect([u.garb, weaponOf(u)], `${who} ${era}`).toEqual([era, arms[who][era]]); expect(u.hp).toBe(u.maxHp);
        expect(Math.abs(u.maxHp / (NPCS[who].hp * power[era]) - 1), `${who} ${era}`).toBeLessThan(0.02);
      }
    }
  });
  it('어떤 상대든 원하는 수만큼 불러내고 보낸다', () => {
    const s = fresh(); test(s, { act: 'razeAll', foe: true });
    for (const g of GUESTS) for (const mine of [false, true]) {
      test(s, { act: 'sweep' }); expect(guests(s)).toEqual([]);
      expect(test(s, { act: 'spawn', who: g.id, count: 5, era: 3, mine }), g.id).toBeNull();
      expect(guestCount(s, g.id)).toBe(5); expect(guests(s).every(u => u.civId === (g.side === 'wild' ? 2 : mine ? 0 : 1))).toBe(true);
      run(s, 2); expect(guestCount(s, g.id), g.id).toBe(5);
    }
    test(s, { act: 'spawn', who: 'dummy', count: 2, era: 0 }); test(s, { act: 'sweep', who: 'dummy' });
    expect(guestCount(s, 'dummy')).toBe(0); expect(guests(s).length).toBe(5);
  });
  it('허수아비는 서 있고, 쓰러지면 제자리에 다시 선다', () => {
    const s = fresh(); test(s, { act: 'sweep' }); test(s, { act: 'spawn', who: 'dummy', count: 1, era: 2 });
    const d = guests(s)[0], at = { ...d.pos };
    run(s, 5); expect(dist(d.pos, at)).toBeLessThan(0.1); expect(d.gear.body?.item).toBe('body3');
    hurtUnit(s, d, { damage: 1e6, civId: 0, by: me(s), from: me(s).pos, stagger: 0, push: 0, sure: true }); expect(d.activity).toBe('down');
    run(s, 6); expect(d.activity).not.toBe('down'); expect(dist(d.pos, at)).toBeLessThan(0.1);
  });
  it('싸우는 상대는 다가와 싸우지만 다치지 않기를 켠 나는 다치지 않는다', () => {
    const s = fresh(), u = me(s); test(s, { act: 'sweep' }); test(s, { act: 'spawn', who: 'fighter', count: 2, era: 0 });
    run(s, 15); expect(u.hp).toBe(u.maxHp); expect(u.hurtAt).toBeGreaterThan(0);
    test(s, { act: 'set', safe: false }); let low = u.hp; for (let i = 0; i < 25; i++) { run(s, 1); low = Math.min(low, u.hp); }
    expect(low).toBeLessThan(u.maxHp);
  });
  it('우리 용병은 나를 따르고 주민은 공방전을 끄면 일한다', () => {
    const s = fresh(), u = me(s); test(s, { act: 'sweep' }); test(s, { act: 'set', war: false });
    test(s, { act: 'spawn', who: 'pikeman', count: 3, era: 0, mine: true }); test(s, { act: 'spawn', who: 'villager', count: 3, era: 0, mine: true });
    u.pos = { x: hallOf(s, 0).pos.x, z: hallOf(s, 0).pos.z + 14 }; run(s, 40);
    expect(guests(s).filter(x => x.kind === 'pikeman').every(x => dist(x.pos, u.pos) < 9)).toBe(true);
    expect(guests(s).some(x => x.kind === 'villager' && x.workedAt > 0)).toBe(true); expect(guestCount(s, 'villager')).toBe(3);
  });
  it('모든 것을 한꺼번에 불러 놓고 돌려도 망가지지 않는다', () => {
    const s = fresh(); test(s, { act: 'era', era: 4 }); test(s, { act: 'era', era: 4, foe: true });
    for (const g of GUESTS) test(s, { act: 'spawn', who: g.id, count: 3, era: 4 });
    run(s, 40); expect(s.winner).toBeNull();
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    for (const u of s.units) expect(Number.isFinite(u.pos.x + u.pos.z + u.hp)).toBe(true);
  });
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
