import { describe, expect, it } from 'vitest';
import { armsOf, braced, heatOf, loaded, roundsOf, spreadOf } from '../src/sim/arms';
import { TICK } from '../src/sim/config';
import { ITEMS } from '../src/sim/items';
import { bodyOf, EYE, isLow, lead } from '../src/sim/shots';
import { applyCommand, step } from '../src/sim/step';
import type { GameState, HeroInput, ItemId, Unit } from '../src/sim/types';
import { makeBuilding } from '../src/sim/world';
import { duel, field, gear, series } from './combat-duel';
import { input } from './helpers';

/** 이 사람이 받은 피해를 모두 더한다. */
const taken = (s: GameState, u: Unit): number => s.hits.filter(h => h.to === u.id && h.kind !== 'gain').reduce((n, h) => n + h.amount, 0);
const go = (s: GameState, seconds: number, each?: () => void): void => { for (let i = 0; i < Math.round(seconds / TICK); i++) { each?.(); step(s, TICK); } };
const press = (s: GameState, u: Unit, more: Partial<HeroInput> = {}): void => { applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ aim: { x: 0, z: 1 }, ...more }) }); };
/** 가까이 선 두 사람. 왼쪽이 무기를 들고 오른쪽은 가만히 맞는다. */
function range(item: ItemId, d: number, seed = 1): { s: GameState; a: Unit; b: Unit; aim(): Partial<HeroInput> } {
  const { s, a, b } = field(seed);
  a.gear.weapon = gear(item); a.ammo = 40; a.pos = { x: 0, z: 0 }; b.pos = { x: 0, z: d }; b.facing = Math.PI;
  step(s, TICK); b.maxHp = b.hp = 5000;
  return { s, a, b, aim: () => { const l = lead(s, a.pos, EYE, b, armsOf(a).speed!, 0); return { aiming: true, aim: l.dir, pitch: l.pitch }; } };
}

describe('굴뚝과 번갯불의 총', () => {
  it('누르고 있으면 잇달아 나가고, 비면 저절로 탄창을 간다', () => {
    const { s, a, aim } = range('auto5', 10);
    press(s, a, { attack: true, ...aim() }); go(s, 1);
    expect(24 - roundsOf(a)).toBeGreaterThanOrEqual(6); expect(24 - roundsOf(a)).toBeLessThanOrEqual(10); expect(a.ammo).toBe(40);
    go(s, 2.8); expect(a.filling).toBe(true); expect(loaded(a, s.time)).toBe(false);
    press(s, a, aim()); go(s, 2.5);
    expect(a.filling).toBe(false); expect(roundsOf(a)).toBe(24); expect(a.ammo).toBe(36);
    expect(JSON.parse(JSON.stringify(s)).units[0].gear.weapon.load).toBe(24);
  });
  it('미리 채울 수 있고, 권총은 채우다가도 쏜다', () => {
    const { s, a, aim } = range('pistol4', 8), load = () => applyCommand(s, { type: 'reload', unitId: a.id });
    expect(load()).toMatch('가득'); a.gear.weapon!.load = 2;
    expect(load()).toBeNull(); go(s, 0.9); expect(roundsOf(a)).toBe(4); expect(a.filling).toBe(true);
    press(s, a, { attack: true, ...aim() }); step(s, TICK); expect(a.filling).toBe(false); expect(roundsOf(a)).toBe(3);
    a.ammo = 0; expect(load()).toMatch('총알');
  });
  it('총알이 하나도 없으면 휘두른다', () => {
    const { s, a, b } = range('auto5', 1.4); a.ammo = 0; a.gear.weapon!.load = 0;
    press(s, a, { attack: true }); go(s, 0.8); expect(a.act?.club ?? b.hp < 5000).toBeTruthy(); expect(b.hp).toBeLessThan(5000);
  });
  it('잇달아 쏘면 퍼지고 쉬면 모인다', () => {
    const { s, a, aim } = range('auto5', 10), cold = spreadOf(a, s.time, true, false);
    press(s, a, { attack: true, ...aim() }); go(s, 1); expect(spreadOf(a, s.time, true, false)).toBeGreaterThan(cold * 4);
    press(s, a, aim()); go(s, 0.8); expect(heatOf(a, s.time)).toBe(0);
  });
  it('멀수록 약해진다', () => {
    const hurt = (d: number) => { const { s, a, b, aim } = range('pistol4', d); let shots = 0; for (let i = 0; i < 40 && b.hp === 5000; i++) { a.heat = 0; press(s, a, { attack: true, ...aim() }); step(s, TICK); shots++; } go(s, 0.4); return Math.min(...s.hits.filter(h => h.to === b.id && h.kind === 'hit').map(h => h.amount), 999) + shots * 0; };
    expect(hurt(26)).toBeLessThan(hurt(8) * 0.75);
  });
  it('기관총은 멈춰서 받침을 세워야 나가고, 걸으면 거둔다', () => {
    const { s, a, aim } = range('machine5', 12);
    press(s, a, { attack: true, ...aim() }); go(s, 0.6); expect(roundsOf(a)).toBe(60); expect(braced(a, s.time)).toBeLessThan(1);
    go(s, 0.6); expect(roundsOf(a)).toBeLessThan(60);
    press(s, a, { attack: true, ...aim(), dir: { x: 1, z: 0 } }); step(s, TICK); const left = roundsOf(a); go(s, 0.5); expect(roundsOf(a)).toBe(left);
  });
  it('저격총은 사람과 나무를 꿰뚫고 강선총은 한 사람까지만 뚫는다', () => { // 씨앗은 운 좋은 한 방이 끼지 않는 것으로 골랐다.
    const line = (item: ItemId) => {
      const { s, a, b, aim } = range(item, 8, 2), c = { ...structuredClone(b), id: s.nextId++, pos: { x: 0, z: 11 } }, d = { ...structuredClone(b), id: s.nextId++, pos: { x: 0, z: 14 } };
      s.units.push(c, d); press(s, a, { attack: true, ...aim() }); step(s, TICK); press(s, a, aim()); go(s, 0.5);
      return [b, c, d].map(x => taken(s, x));
    };
    const [n1, n2, n3] = line('sniper5'), [r1, r2, r3] = line('rifle4');
    expect(n1).toBeGreaterThan(n2); expect(n2).toBeGreaterThan(n3); expect(n3).toBeGreaterThan(0);
    expect(r1).toBeGreaterThan(r2); expect(r2).toBeGreaterThan(0); expect(r3).toBe(0);
  });
  it('강선총은 겨누지 않고 때리면 붙은 적을 총검으로 찌른다', () => {
    const { s, a, b } = range('rifle4', 2.6); press(s, a, { attack: true }); go(s, 0.5);
    expect(a.ammo).toBe(40); expect(a.act?.club).toBe(true); expect(b.hp).toBeLessThan(5000);
    const far = range('rifle4', 9); press(far.s, far.a, { attack: true }); go(far.s, 0.3); expect(far.a.ammo).toBe(39);
  });
  it('굴뚝과 번갯불의 방패는 총알을 오래 막는다', () => {
    const hold = (item: ItemId) => { const { s, a, b, aim } = range('auto5', 9); b.maxHp = b.hp = 300; b.gear.weapon = gear(item); applyCommand(s, { type: 'heroInput', unitId: b.id, input: input({ block: true, aim: { x: 0, z: -1 } }) }); go(s, 0.4); let t = 0; while (b.blocking && t < 6) { a.gear.weapon!.load = 24; press(s, a, { attack: true, ...aim() }); step(s, TICK); t += TICK; } return t; };
    const old = hold('blade3'), four = hold('blade4'), five = hold('blade5');
    expect(four).toBeGreaterThan(old * 1.5); expect(five).toBeGreaterThan(four);
  });
  it('누구도 0.8초 안에 쓰러지지 않고, 같은 단계의 싸움은 평균 4초를 넘는다', () => {
    for (const w of ['auto', 'shotgun', 'sniper', 'machine'] as const) { let least = 99; for (let i = 1; i <= 24; i++) least = Math.min(least, duel(w, 'maul', 5, i, true).seconds); expect(least, w).toBeGreaterThan(1.6); }
    expect(series('auto', 'sniper', 5, 24, true).mean).toBeGreaterThan(4);
  }, 60000);
});

describe('엄폐와 자국', () => {
  const rock = (s: GameState, z: number) => { s.nodes.push({ id: s.nextId++, kind: 'stone', pos: { x: 0, z }, amount: 50, max: 50 }); };
  it('총을 들고 바위 곁에 멈추면 숙이고, 겨누거나 움직이면 선다', () => {
    const { s, a, b, aim } = range('rifle4', 20); rock(s, 2);
    press(s, a); go(s, 0.2); expect(isLow(a)).toBe(true); expect(bodyOf(s, a).h).toBeLessThan(1.2);
    press(s, a, aim()); step(s, TICK); expect(isLow(a)).toBe(false);
    press(s, a); go(s, 0.1); expect(isLow(a)).toBe(true);
    press(s, a, { dir: { x: 1, z: 0 } }); step(s, TICK); expect(isLow(a)).toBe(false);
    a.gear.weapon = gear('blade4'); a.pos = { x: 0, z: 0 }; press(s, a); go(s, 0.2); expect(isLow(a)).toBe(false); expect(b.hp).toBeGreaterThan(0);
  });
  it('숙인 동안에는 바위가 총알을 막고, 옆에서는 맞는다', () => {
    const shot = (from: { x: number; z: number }) => {
      const { s, a, b } = range('rifle4', 20); b.gear.weapon = gear('rifle4'); rock(s, 18); a.pos = { ...from }; press(s, b, { aim: { x: 0, z: -1 } }); go(s, 0.2); expect(isLow(b)).toBe(true);
      const l = lead(s, a.pos, EYE, b, armsOf(a).speed!, 0); press(s, a, { attack: true, aiming: true, aim: l.dir, pitch: l.pitch }); step(s, TICK); press(s, a); go(s, 0.4); return { hurt: taken(s, b), mark: s.hits.find(h => h.kind === 'mark')?.mark };
    };
    const front = shot({ x: 0, z: 0 }), side = shot({ x: 14, z: 20 });
    expect(front.hurt).toBe(0); expect(front.mark?.on).toBe('stone'); expect(side.hurt).toBeGreaterThan(0);
  });
  it('빗나간 총알은 땅에 자국을 남긴다', () => {
    const { s, a } = range('auto5', 30); press(s, a, { attack: true, aiming: true, pitch: -0.2 }); step(s, TICK); press(s, a); go(s, 0.4);
    expect(s.hits.find(h => h.kind === 'mark')?.mark).toMatchObject({ on: 'ground', sticks: true });
  });
});

describe('수류탄', () => {
  const lob = (d: number, before?: (s: GameState, b: Unit) => void) => {
    const { s, a, b } = range('blade5', d); a.bombs = 2; before?.(s, b);
    press(s, a); expect(applyCommand(s, { type: 'throw', unitId: a.id })).toBeNull();
    go(s, 0.6); expect(a.bombs).toBe(1); expect(s.dangers).toHaveLength(1); expect(s.shots[0].kind).toBe('bomb');
    go(s, 1.8); expect(s.shots).toHaveLength(0); return taken(s, b);
  };
  it('떨어질 자리를 미리 알리고, 잠시 뒤 발밑에서 터진다', () => { expect(lob(9)).toBeGreaterThan(35); });
  it('벽 뒤에 있으면 다치지 않고, 바위 뒤에서는 덜 다친다', () => {
    const open = lob(9);
    expect(lob(9, s => { s.buildings.push({ ...makeBuilding(s, 1, 'wall', { x: 0, z: 7.6 }, true), progress: 1 }); })).toBe(0);
    const low = lob(9, s => { s.nodes.push({ id: s.nextId++, kind: 'stone', pos: { x: 0, z: 7.4 }, amount: 50, max: 50 }); });
    expect(low).toBeGreaterThan(0); expect(low).toBeLessThan(open * 0.6);
  });
  it('없으면 던지지 못한다', () => { const { s, a } = range('blade5', 9); expect(applyCommand(s, { type: 'throw', unitId: a.id })).toMatch('수류탄'); });
});

it('4, 5단계의 옷과 근접 무기가 모두 있다', () => {
  for (const k of ['blade', 'spear', 'cleaver', 'maul', 'bow', 'head', 'body', 'feet', 'cloak']) for (const t of [4, 5]) expect(ITEMS[`${k}${t}` as ItemId], `${k}${t}`).toMatchObject({ tier: t });
});
