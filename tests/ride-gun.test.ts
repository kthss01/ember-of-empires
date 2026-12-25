import { describe, expect, it } from 'vitest';
import { TICK } from '../src/sim/config';
import { lookup } from '../src/sim/lookup';
import { aboard, alone, gunnerOf } from '../src/sim/ride-crew';
import { barrelOf } from '../src/sim/ride-gun';
import { CARE, GUNS, SNAG, VEHICLES } from '../src/sim/rides';
import { makeNpc } from '../src/sim/npc';
import { BOMB, explode } from '../src/sim/shots';
import { applyCommand, step } from '../src/sim/step';
import type { GameState, HeroInput, ResourceKind, Unit, Vec2, VehicleType } from '../src/sim/types';
import { dist } from '../src/sim/util';
import { dismount, hurtVehicle, makeVehicle } from '../src/sim/vehicle';
import { dress, field } from './combat-duel';
import { done, input, rich, run, startSiege } from './helpers';

const act = (s: GameState, u: Unit, over: Partial<HeroInput>) => applyCommand(s, { type: 'heroInput', unitId: u.id, input: input(over) });
const ride = (s: GameState, u: Unit) => applyCommand(s, { type: 'ride', unitId: u.id });
const N = { x: 0, z: 1 }, S = { x: 0, z: -1 }, E = { x: 1, z: 0 };
function board(type: VehicleType, at: Vec2 = { x: 0, z: 0 }) {
  const { s, a, b } = field(4); s.nodes = []; rich(s); dress(a, 'blade', 4); dress(b, 'blade', 4); a.pos = { ...at }; b.pos = { x: 40, z: 40 };
  const v = makeVehicle(s, 0, type, at); expect(ride(s, a)).toBeNull(); step(s, TICK);
  /** 같은 편 한 사람을 더 태운다. */
  const mate = () => { const u = structuredClone(a); u.id = s.nextId++; u.vehicleId = null; s.units.push(u); u.pos = { ...v.pos }; expect(ride(s, u)).toBeNull(); return u; };
  return { s, a, b, v, mate };
}
const node = (s: GameState, kind: ResourceKind, x: number, z: number) => s.nodes.push({ id: s.nextId++, kind, pos: { x, z }, amount: 60, max: 60 } as GameState['nodes'][number]);

describe('자리', () => {
  it('둘이 타면 하나는 몰고 하나는 쏜다. 모는 사람이 내리면 남은 사람이 이어받는다', () => {
    const { s, a, v, mate } = board('tank'); expect(gunnerOf(v)).toBe(a.id); expect(alone(v)).toBe(true);
    const m = mate(); expect(gunnerOf(v)).toBe(m.id); expect(aboard(v)).toEqual([a.id, m.id]);
    act(s, a, { dir: N }); act(s, m, { aim: E }); run(s, 3); expect(v.pos.z).toBeGreaterThan(4); expect(barrelOf(v)).toBeCloseTo(Math.PI / 2, 1); expect(m.pos).toEqual(v.pos);
    dismount(s, a); expect(v.rider).toBe(m.id); expect(v.crew).toBeUndefined();
  });
  it('자리를 맞바꾸고, 다 차면 더 타지 못한다', () => {
    const { s, a, v, mate } = board('tank'), m = mate(); expect(applyCommand(s, { type: 'seat', unitId: a.id })).toBeNull(); expect(v.rider).toBe(m.id); expect(gunnerOf(v)).toBe(a.id);
    const x = structuredClone(a); x.id = s.nextId++; x.vehicleId = null; s.units.push(x); expect(ride(s, x)).not.toBeNull();
  });
  it('부서지면 모두 밖으로 튕겨 나온다', () => {
    const { s, a, b, v, mate } = board('tank'), m = mate(); hurtVehicle(s, v, 1e6, 1, b); expect(s.vehicles).toHaveLength(0);
    for (const u of [a, m]) { expect(u.vehicleId).toBeNull(); expect(u.act?.kind).toBe('stagger'); expect(u.activity).not.toBe('down'); }
  });
  it('짐칸에 탄 사람은 제 총을 쏜다', () => {
    const { s, b, v, mate } = board('truck'), m = mate(); dress(m, 'rifle', 4); m.ammo = 30; b.pos = { x: 10, z: 0 }; const hp = b.hp; act(s, m, { aim: E, attack: true, aiming: true, pitch: -0.05 }); run(s, 3);
    expect(b.hp).toBeLessThan(hp); expect(m.vehicleId).toBe(v.id);
  });
});

describe('포탑과 포', () => {
  it('포탑은 몸과 따로 돌고, 혼자면 느리다', () => {
    const turn = (two: boolean) => { const { s, a, v, mate } = board('tank'); const g = two ? mate() : a; act(s, g, { aim: S }); run(s, 1); expect(v.facing).toBeCloseTo(0); return Math.abs(barrelOf(v)); };
    expect(turn(true)).toBeCloseTo(GUNS.tank!.turn, 1); expect(turn(false)).toBeCloseTo(GUNS.tank!.turn * 0.6, 1);
  });
  it('탱크의 포탄은 뭉친 적을 날리고, 다시 재기까지 5초가 걸린다', () => {
    const { s, b, v, mate } = board('tank'), m = mate(); b.pos = { x: 0, z: 30 }; const hp = b.hp; act(s, m, { aim: N, attack: true }); run(s, 1); expect(b.hp).toBeLessThan(hp - 60);
    expect(v.cooldown).toBeGreaterThan(3.5); expect(v.cooldown).toBeLessThan(5);
  });
  it('끄는 대포는 멈춰야 쏘고, 멀리 있는 성벽을 허문다', () => {
    const { s, a } = board('cannon'), wall = done(s, 1, 'wall', { x: 0, z: 50 }); startSiege(s); const hp = wall.hp; act(s, a, { aim: N, attack: true }); run(s, 1.5);
    expect(hp - wall.hp).toBeGreaterThan(VEHICLES.cannon.damage);
  });
  it('장갑차의 총은 잇달아 쏘면 달아올라 쉰다', () => {
    const { s, v, mate } = board('armoured'), m = mate(); act(s, m, { aim: N, attack: true }); let top = 0, rest = 0; for (let i = 0; i < 160; i++) { step(s, TICK); top = Math.max(top, v.heat ?? 0); rest = Math.max(rest, v.cooldown); } expect(top).toBe(1); expect(rest).toBeGreaterThan(GUNS.armoured!.heat!.rest - 0.1);
  });
});

describe('쇠 몸', () => {
  it('뒤가 가장 약하고, 화살은 튕기고 총알은 거의 듣지 않는다', () => {
    const hurt = (from: Vec2, harm: 'blast' | 'arrow' | 'bullet') => { const { s, b, v } = board('tank'); hurtVehicle(s, v, 100, 1, b, { from, harm }); return v.maxHp - v.hp; };
    expect(hurt({ x: 0, z: -9 }, 'blast')).toBeGreaterThan(hurt({ x: 9, z: 0 }, 'blast') * 1.8); expect(hurt({ x: 9, z: 0 }, 'blast')).toBeGreaterThan(hurt({ x: 0, z: 9 }, 'blast'));
    expect(hurt({ x: 9, z: 0 }, 'arrow')).toBe(0); expect(hurt({ x: 9, z: 0 }, 'bullet')).toBeLessThan(5);
  });
  it('여럿이 타도 터진 것 하나에 탈것은 한 번만 다치고, 안에 탄 사람은 멀쩡하다', () => {
    const loss = (two: boolean) => { const { s, a, b, v, mate } = board('tank'), m = two ? mate() : a, hp = m.hp; explode(s, lookup(s), { x: 2.2, z: 0 }, 0.1, BOMB, b, 1); expect(m.hp).toBe(hp); return v.maxHp - v.hp; };
    expect(loss(true)).toBeCloseTo(loss(false)); expect(loss(false)).toBeGreaterThan(120);
  });
  it('수류탄에 궤도가 걸려 서고, 풀린 뒤 잠시는 다시 걸리지 않는다', () => {
    const { s, a, b, v } = board('tank'); act(s, a, { dir: N }); run(s, 2); expect(v.speed).toBeGreaterThan(2);
    const bang = () => explode(s, lookup(s), { x: v.pos.x + 2.2, z: v.pos.z }, 0.1, BOMB, b, 1); bang(); run(s, 2); expect(v.speed).toBe(0);
    run(s, SNAG.track - 1); expect(v.speed).toBeGreaterThan(0); bang(); run(s, 1); expect(v.speed).toBeGreaterThan(0.5);
  });
  it('탱크는 나무를 넘어뜨리며 간다', () => {
    const { s, a, v } = board('tank'); for (let x = -2; x <= 2; x++) node(s, 'wood', x, 8); act(s, a, { dir: N }); run(s, 5); expect(v.pos.z).toBeGreaterThan(12); expect(s.nodes.filter(n => n.amount > 0).length).toBeLessThan(4);
  });
  it('연료가 떨어지면 기어가고 포탑은 돈다', () => {
    const { s, a, v } = board('tank'), before = s.civs[0].stock.fuel; act(s, a, { dir: N, aim: E }); run(s, 5); expect(s.civs[0].stock.fuel).toBeLessThan(before);
    s.civs[0].stock.fuel = 0; run(s, 5); expect(v.speed).toBeLessThanOrEqual(1); expect(v.speed).toBeGreaterThan(0.5); expect(barrelOf(v)).toBeCloseTo(Math.PI / 2, 1);
  });
  it('차는 앞에 선 사람을 치고 지나간다', () => {
    const { s, a, b } = board('truck'); b.pos = { x: 0, z: 25 }; const hp = b.hp; act(s, a, { dir: N }); run(s, 4); expect(b.hp).toBeLessThan(hp - 10);
  });
});

describe('끌기', () => {
  it('말과 차는 대포를 걸고 끌며, 떼면 곧 쏠 수 있다', () => {
    for (const type of ['horse', 'truck', 'steamer'] as const) {
      const { s, a, v } = board(type), gun = makeVehicle(s, 0, 'cannon', { x: 0, z: -4 }); expect(applyCommand(s, { type: 'hitch', unitId: a.id })).toBeNull(); expect(v.tow).toBe(gun.id);
      act(s, a, { dir: N, sprint: true }); run(s, 6); expect(v.pos.z).toBeGreaterThan(15); expect(dist(gun.pos, v.pos)).toBeLessThan(5); expect(Math.cos(gun.facing)).toBeLessThan(-0.9);
      act(s, a, { dir: E }); run(s, 4); expect(dist(gun.pos, v.pos)).toBeLessThan(5);
      expect(applyCommand(s, { type: 'hitch', unitId: a.id })).toBeNull(); expect(v.tow).toBeUndefined(); expect(gun.cooldown).toBeCloseTo(1.5);
    }
  });
});

describe('탈것 지키기', () => {
  it('용병은 우리 탈것을 친 적을 먼저 노리고, 곁을 지키면 맞붙은 피해가 준다', () => {
    const { s, a, b, v } = board('ram'); startSiege(s); s.siege.until = 1e9; b.pos = { x: 0, z: -3 };
    const before = v.hp; hurtVehicle(s, v, 100, 1, b); const bare = before - v.hp;
    const mine = makeNpc(s, 0, 'pikeman', { x: -4, z: -1 }), near = makeNpc(s, 1, 'pikeman', { x: -5, z: 1 });
    mine.squadId = s.nextId++; s.squads.push({ id: mine.squadId, civId: 0, name: 'x', kind: 'pikeman', order: { type: 'follow', unitId: a.id } }); near.thinkAt = 1e9;
    const mid = v.hp; hurtVehicle(s, v, 100, 1, b); expect(mid - v.hp).toBeCloseTo(bare * (1 - CARE.escort), 3);
    step(s, TICK); expect(mine.target).toBe(b.id);
  });
});
