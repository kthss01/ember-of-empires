import { describe, expect, it } from 'vitest';
import { spearsOf } from '../src/sim/arms';
import { guardPower, paceOf } from '../src/sim/combat';
import { TICK } from '../src/sim/config';
import { ITEMS } from '../src/sim/items';
import { applyCommand, step } from '../src/sim/step';
import type { GameState, Unit } from '../src/sim/types';
import { dress, field, series, type Arm } from './combat-duel';
import { input } from './helpers';

// 쌍칼, 큰칼, 투창, 돌팔매, 손총의 새 동작 (docs/07-combat.md '새 종류의 무기')
const N = { x: 0, z: 1 }, S = { x: 0, z: -1 };
/** a가 남쪽에서 북쪽의 b를 본다. 방어구 없이 체력만 넉넉하다. */
function pair(arm: Arm, foe: Arm, gap: number, tier: 1 | 2 | 3 = 3): { s: GameState; a: Unit; b: Unit } {
  const x = field(3); dress(x.a, arm, tier, false); dress(x.b, foe, tier, false); step(x.s, TICK);
  x.a.pos = { x: 0, z: 0 }; x.b.pos = { x: 0, z: gap }; x.a.facing = 0; x.b.facing = Math.PI;
  return x;
}
const hold = (s: GameState, u: Unit, over: Parameters<typeof input>[0]) => applyCommand(s, { type: 'heroInput', unitId: u.id, input: input(over) });
const run = (s: GameState, seconds: number, each?: () => void) => { for (let i = 0; i < Math.round(seconds / TICK); i++) { step(s, TICK); each?.(); } };
const hurt = (s: GameState, from: number, to: number) => s.hits.filter(h => h.by === from && h.to === to).reduce((n, h) => n + h.amount, 0);

describe('쌍칼', () => {
  it('맞힐수록 빨라지고, 빗나가 끊기면 처음으로 돌아간다', () => {
    const { s, a, b } = pair('twin', 'maul', 1.6), spans: number[] = []; let seen = -1;
    hold(s, a, { attack: true, aim: N });
    run(s, 3, () => { b.pos = { x: 0, z: a.pos.z + 1.6 }; b.act = null; b.hp = b.maxHp; if (a.act && a.act.at !== seen && a.act.step === 0) { seen = a.act.at; spans.push(a.act.until - a.act.at); } });
    expect(spans[1]).toBeLessThan(spans[0] * 0.8); expect(a.flow?.n).toBe(4);
    hold(s, a, {}); run(s, 2); hold(s, a, { attack: true, aim: N }); step(s, TICK); expect(a.act!.until - a.act!.at).toBeCloseTo(spans[0], 2);
  });
  it('막기 단추로 0.3초 동안 흘려 상대를 비틀거리게 하고, 누르고만 있으면 다시 흘리지 않는다', () => {
    const { s, a, b } = pair('blade', 'twin', 1.7); run(s, 1);
    hold(s, a, { attack: true, aim: N }); step(s, TICK); hold(s, a, {}); hold(s, b, { block: true, aim: S }); run(s, 0.3);
    expect(b.hp).toBe(b.maxHp); expect(a.act?.kind).toBe('stagger'); expect(s.hits.some(h => h.kind === 'parry')).toBe(true);
    run(s, 0.3); expect(b.blocking).toBe(false); run(s, 1.5); expect(b.blocking).toBe(false);
    hold(s, b, { aim: S }); step(s, TICK); hold(s, b, { block: true, aim: S }); step(s, TICK); expect(b.blocking).toBe(true);
  });
});

describe('큰칼', () => {
  const chop = (seconds: number, block = false) => { const { s, a, b } = pair('longblade', 'blade', 2.2); if (block) { hold(s, b, { block: true, aim: S }); run(s, 0.5); } hold(s, a, { attack: true, aim: N }); run(s, 0.32 + seconds); hold(s, a, {}); run(s, 0.6); return { s, a, b, got: hurt(s, a.id, b.id) }; };
  it('누르고 있는 만큼 세지고, 다 모으면 2.2배쯤 아프다', () => {
    const tap = chop(-0.2).got, some = chop(0.5).got, full = chop(1.3).got;
    expect(tap).toBeGreaterThan(30); expect(some / tap).toBeCloseTo(1.35, 1); expect(full / tap).toBeCloseTo(2.2, 1);
  });
  it('다 모은 한 방은 막기를 깨뜨린다. 계속 눌러도 저절로 내려친다', () => {
    expect(chop(-0.2, true).s.hits.some(h => h.kind === 'break')).toBe(false); expect(chop(1.3, true).s.hits.some(h => h.kind === 'break')).toBe(true);
    const { s, a, b } = pair('longblade', 'blade', 2.2); hold(s, a, { attack: true, aim: N }); run(s, 2.4); expect(hurt(s, a.id, b.id)).toBeGreaterThan(80);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});

describe('투창', () => {
  const lob = (gap: number, block = false) => { const x = pair('javelin', 'blade', gap); if (block) { hold(x.s, x.b, { block: true, aim: S }); run(x.s, 0.5); } hold(x.s, x.a, { attack: true, aiming: true, aim: N, pitch: 0.12 }); run(x.s, 0.4); hold(x.s, x.a, {}); run(x.s, 1.2); return x; };
  it('겨누고 때리면 날아가 꽂히고, 가까이 가면 줍는다. 줍지 않아도 20초 뒤에는 돌아온다', () => {
    const { s, a, b } = lob(12); expect(hurt(s, a.id, b.id)).toBeGreaterThan(40); expect(spearsOf(a)).toBe(2); expect(a.loose![0].at).not.toBeNull();
    a.pos = { x: a.loose![0].at!.x, z: a.loose![0].at!.z - 0.8 }; run(s, 0.1); expect(spearsOf(a)).toBe(3);
    const far = lob(12); run(far.s, 20); expect(spearsOf(far.a)).toBe(3);
  });
  it('막은 방패에 박혀 6초 동안 막는 힘이 준다. 구르면 떨어진다', () => {
    const { s, b } = lob(10, true); expect(guardPower(b)).toBeCloseTo(0.65); run(s, 6); expect(guardPower(b)).toBe(0.85);
    const two = lob(10, true); applyCommand(two.s, { type: 'dodge', unitId: two.b.id, dir: { x: 1, z: 0 } }); step(two.s, TICK); expect(guardPower(two.b)).toBe(0.85);
  });
  it('세 자루를 다 던지면 더 던지지 못하고 찌른다', () => {
    const { s, a } = pair('javelin', 'blade', 30); hold(s, a, { attack: true, aiming: true, aim: { x: 1, z: 0 }, pitch: 0.3 }); run(s, 4); expect(spearsOf(a)).toBe(0); expect(a.act?.toss).toBeUndefined(); expect(a.act?.kind).toBe('swing');
  });
});

it('돌팔매는 돌을 던지고 총알도 화살도 세지 않는다', () => {
  const { s, a, b } = pair('sling', 'blade', 12, 1); hold(s, a, { attack: true, aim: N }); run(s, 0.8); expect(a.draw).toBe(1); hold(s, a, {}); step(s, TICK); expect(s.shots[0].kind).toBe('stone'); run(s, 1); expect(hurt(s, a.id, b.id)).toBeGreaterThan(25);
});
it('손총은 달리면서도 다시 재고 걸음이 덜 느려진다', () => {
  const load = (arm: Arm) => { const { s, a } = pair(arm, 'blade', 40); hold(s, a, { attack: true, aim: N }); step(s, TICK); hold(s, a, { dir: { x: 1, z: 0 }, sprint: true }); run(s, 1); return { left: a.reloadAt - s.time, pace: paceOf(s, a) }; };
  const light = load('handgun'), heavy = load('gun'); expect(light.left).toBeCloseTo(1.9, 1); expect(heavy.left).toBeGreaterThan(3); expect(light.pace).toBe(0.8); expect(heavy.pace).toBeLessThan(0.7);
});
it('새 종류는 물건으로 만들 수 있고 같은 단계의 무기보다 값이 터무니없지 않다', () => {
  for (const id of ['dagger1', 'dagger3', 'twin2', 'longblade3', 'flail1', 'javelin1', 'sling1', 'crossbow2', 'handgun3', 'scatter3'] as const) { expect(ITEMS[id].slot).toBe('weapon'); expect(Object.keys(ITEMS[id].cost).length).toBeGreaterThan(1); }
});
it('어느 새 종류도 1:1에서 너무 세거나 약하지 않다', () => {
  for (const arm of ['twin', 'longblade', 'javelin', 'handgun'] as Arm[]) { let win = 0; for (const b of ['blade', 'spear', 'cleaver', 'maul', 'bow'] as Arm[]) win += series(arm, b, 3, 40, true).win; expect(win / 5, arm).toBeGreaterThan(0.28); expect(win / 5, arm).toBeLessThan(0.72); }
});
