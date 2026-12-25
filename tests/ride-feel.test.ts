import { describe, expect, it } from 'vitest';
import { hurtUnit } from '../src/sim/combat';
import { BUILDINGS, TICK } from '../src/sim/config';
import { breathOf, hurtVehicle, loadOf, makeVehicle, mountNear } from '../src/sim/vehicle';
import { mendable } from '../src/sim/ride-care';
import { CARE, HORSE, RIDES, VEHICLES } from '../src/sim/rides';
import { applyCommand, step } from '../src/sim/step';
import type { GameState, HeroInput, ResourceKind, Unit, Vec2, VehicleType } from '../src/sim/types';
import { dist } from '../src/sim/util';
import { dress, field } from './combat-duel';
import { arena, done, hall, hero, input, rich, rivalHero, run, startSiege } from './helpers';

const act = (s: GameState, u: Unit, over: Partial<HeroInput>) => applyCommand(s, { type: 'heroInput', unitId: u.id, input: input(over) });
const ride = (s: GameState, u: Unit) => applyCommand(s, { type: 'ride', unitId: u.id });
const N = { x: 0, z: 1 }, S = { x: 0, z: -1 };
function saddle(type: VehicleType, at: Vec2 = { x: 0, z: 0 }) {
  const { s, a, b } = field(4); s.nodes = []; dress(a, 'blade', 2); dress(b, 'blade', 2); a.pos = { ...at }; b.pos = { x: 40, z: 40 };
  const v = makeVehicle(s, 0, type, at); expect(ride(s, a)).toBeNull(); step(s, TICK);
  return { s, a, b, v };
}
const node = (s: GameState, kind: ResourceKind, x: number, z: number) => s.nodes.push({ id: s.nextId++, kind, pos: { x, z }, amount: 60 } as GameState['nodes'][number]);

describe('모는 느낌', () => {
  it('뒤로 당기면 돌지 않고 물러난다', () => {
    for (const type of ['horse', 'cart', 'ram', 'catapult'] as const) {
      const { s, a, v } = saddle(type); act(s, a, { dir: S, aim: N }); run(s, 2);
      expect(v.speed).toBeLessThan(0); expect(v.pos.z).toBeLessThan(-0.8); expect(Math.abs(v.facing)).toBeLessThan(0.05);
      expect(-v.speed).toBeLessThanOrEqual(VEHICLES[type].speed * RIDES[type].back + 0.01);
    }
  });
  it('말은 달릴수록 크게 돌고, 수레는 서서는 거의 돌지 못한다', () => {
    const turned = (type: VehicleType, warm: number) => { const { s, a, v } = saddle(type); act(s, a, { dir: N, sprint: true }); run(s, warm); const f = v.facing; act(s, a, { dir: { x: 1, z: 0 }, sprint: true }); run(s, 0.35); return Math.abs(v.facing - f); };
    expect(turned('horse', 0)).toBeGreaterThan(turned('horse', 3) * 1.4); expect(turned('cart', 0)).toBeLessThan(0.3);
  });
  it('말은 제 숨으로 달린다. 탄 사람은 지치지 않고, 숨이 다하면 속보가 된다', () => {
    const { s, a, v } = saddle('horse', { x: 0, z: -100 }), before = a.stamina; act(s, a, { dir: N, sprint: true }); run(s, 4);
    expect(a.stamina).toBeGreaterThanOrEqual(before); expect(breathOf(v)).toBeLessThan(90); v.breath = 0; run(s, 2);
    expect(v.speed).toBeLessThan(VEHICLES.horse.speed * (HORSE.trot + 0.15)); act(s, a, {}); run(s, HORSE.rest + 1); expect(breathOf(v)).toBe(100);
  });
});

describe('부딪침', () => {
  it('나무를 뚫지 않는다. 덤불은 밟고 간다', () => {
    const { s, a, v } = saddle('ram'); for (let x = -4; x <= 4; x++) node(s, 'wood', x * 0.7, 5); act(s, a, { dir: N }); run(s, 6); expect(v.pos.z).toBeLessThan(5);
    const f = saddle('ram'); for (let x = -4; x <= 4; x++) node(f.s, 'fiber', x * 0.7, 5); act(f.s, f.a, { dir: N }); run(f.s, 6); expect(f.v.pos.z).toBeGreaterThan(8);
  });
  it('외딴 나무는 비켜 간다', () => {
    for (const type of ['horse', 'cart', 'ram'] as const) for (const x of [0, 0.3, -0.5]) { const { s, a, v } = saddle(type); node(s, 'wood', x, 7); act(s, a, { dir: N, sprint: true }); run(s, 9); expect(v.pos.z).toBeGreaterThan(12); }
  });
  it('말은 벽 앞에서 스스로 서고, 다치지 않는다', () => {
    const { s, a, v } = saddle('horse', { x: 0, z: -30 }); done(s, 0, 'house', { x: 0, z: 0 }); act(s, a, { dir: N, sprint: true });
    let top = 0; for (let i = 0; i < 120; i++) { step(s, TICK); top = Math.max(top, v.speed); }
    expect(top).toBeGreaterThan(9); expect(v.pos.z).toBeLessThan(-1); expect(v.hp).toBe(v.maxHp); expect(v.crashAt).toBeUndefined();
  });
  it('탈것끼리 겹치지 않고, 빈 수레는 밀려난다', () => {
    const { s, a, v } = saddle('ram'), cart = makeVehicle(s, 0, 'cart', { x: 0.3, z: 5 }); act(s, a, { dir: N }); run(s, 5);
    expect(dist(cart.pos, v.pos)).toBeGreaterThan((VEHICLES.ram.radius + VEHICLES.cart.radius) * 0.8); expect(dist(cart.pos, { x: 0.3, z: 5 })).toBeGreaterThan(1);
  });
});

describe('맞은 곳과 맞은 것', () => {
  const hurt = (type: VehicleType, from: Vec2, harm: 'cut' | 'arrow' | 'fire') => { const { s, v } = saddle(type); hurtVehicle(s, v, 40, 1, null, { from, harm }); return v.maxHp - v.hp; };
  it('충차는 앞이 단단하고 뒤가 약하다. 나무는 화살에 강하고 불에 약하다', () => {
    const front = hurt('ram', { x: 0, z: 5 }, 'cut'), side = hurt('ram', { x: 5, z: 0 }, 'cut'), back = hurt('ram', { x: 0, z: -5 }, 'cut');
    expect(side).toBeGreaterThan(front * 1.4); expect(back).toBeGreaterThan(side * 1.2);
    expect(hurt('cart', { x: 5, z: 0 }, 'fire')).toBeGreaterThan(hurt('cart', { x: 5, z: 0 }, 'arrow') * 5);
  });
  it('투석기의 막이판은 앞에서 온 화살을 더 막아 준다', () => {
    const lost = (z: number) => { const { s, a, b } = saddle('catapult'), hp = a.hp; hurtUnit(s, a, { damage: 40, civId: 1, by: b, from: { x: 0, z }, stagger: 0, push: 0, shot: true }); return hp - a.hp; };
    expect(lost(-8)).toBeGreaterThan(lost(8) * 1.8);
  });
});

describe('세워 둔 탈것', () => {
  it('짜 맞추는 데 시간이 들고, 곁에서 일하면 빨라진다', () => {
    const wait = (help: boolean) => {
      const s = arena(), u = hero(s), h = hall(s).pos; s.nodes = []; s.civs[0].techs.push('bronze'); rich(s); const y = done(s, 0, 'siegeyard', { x: h.x, z: h.z - 20 }); u.pos = { x: y.pos.x, z: y.pos.z - 4.5 };
      expect(applyCommand(s, { type: 'makeVehicle', unitId: u.id, vehicle: 'ram' })).toBeNull(); const v = s.vehicles[0]; expect(mountNear(s, u)).toBeNull();
      u.pos = { x: v.pos.x, z: v.pos.z - VEHICLES.ram.radius - 0.9 }; if (help) act(s, u, { work: true });
      const t0 = s.time; while (v.readyAt !== undefined && s.time - t0 < 30) step(s, TICK); return s.time - t0;
    };
    expect(wait(false)).toBeCloseTo(RIDES.ram.build, 0); expect(wait(true)).toBeLessThan(RIDES.ram.build * 0.6);
  });
  it('들에서 나무를 들여 고친다. 맞은 직후에는 못 고친다', () => {
    const { s, a, v } = saddle('cart'); rich(s); ride(s, a); v.hp = 100; v.hurtAt = s.time; expect(mendable(s, a)).toBeNull();
    run(s, CARE.calm + 0.2); const wood = s.civs[0].stock.wood; expect(mendable(s, a)).toBe(v); act(s, a, { work: true }); run(s, 5); expect(v.hp).toBeGreaterThan(120); expect(s.civs[0].stock.wood).toBeLessThan(wood);
  });
  it('짐수레는 짓는 곳 앞에 서면 자재를 내린다', () => {
    const { s, a, v } = saddle('cart'), b = done(s, 0, 'house', { x: 6, z: 0 }); b.progress = 0; b.delivered = {}; v.load = { wood: 60 }; act(s, a, {}); run(s, 4);
    const put = b.delivered.wood ?? 0; expect(put).toBeGreaterThan(0); expect(put).toBeLessThanOrEqual(BUILDINGS.house.cost.wood ?? 0); expect(loadOf(v) + put).toBeCloseTo(60);
  });
  it('빈 적의 탈것은 곁에서 3초를 버티면 우리 것이 된다. 평화 때 남의 땅에서는 안 된다', () => {
    const s = arena(); startSiege(s); s.mode = 'match'; s.nodes = []; const a = hero(s), b = rivalHero(s), v = makeVehicle(s, 1, 'ram', { x: 0, z: 0 }); a.pos = { x: 0, z: -2.6 }; b.pos = { x: 40, z: 40 };
    expect(ride(s, a)).toBeNull(); expect(a.vehicleId).toBeNull(); run(s, 1); expect(v.civId).toBe(1); a.hurtAt = s.time; run(s, 0.2); expect(v.seize).toBeUndefined();
    run(s, 0.5); expect(ride(s, a)).toBeNull(); run(s, CARE.seize + 0.2); expect(v.civId).toBe(0); expect(ride(s, a)).toBeNull(); expect(a.vehicleId).toBe(v.id);
    const p = arena(), u = hero(p), h = hall(p, 1).pos; p.mode = 'match'; p.nodes = []; makeVehicle(p, 1, 'cart', { x: h.x + 12, z: h.z }); u.pos = { x: h.x + 12, z: h.z - 2.4 }; expect(ride(p, u)).toMatch('가까이');
  });
  it('저장했다 불러와도 똑같이 이어진다', () => {
    const { s, a, v } = saddle('horse'); node(s, 'wood', 0.2, 12); act(s, a, { dir: { x: 0.4, z: 1 }, sprint: true }); run(s, 1); const t = JSON.parse(JSON.stringify(s)) as GameState; run(s, 2); run(t, 2); expect(t.vehicles[0]).toEqual(JSON.parse(JSON.stringify(v)));
  });
});
