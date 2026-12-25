import { describe, expect, it } from 'vitest';
import { hurtUnit } from '../src/sim/combat';
import { TICK } from '../src/sim/config';
import { groundAt, G, isCliff, isWater, landOf, nearOpen, sample } from '../src/sim/land';
import { makeNpc } from '../src/sim/npc';
import { openSeat } from '../src/sim/ride-crew';
import { topSpeed } from '../src/sim/ride-move';
import { baseOf, makes, OWN, PULL, rideFor, RIDES, ROOF, VEHICLES } from '../src/sim/rides';
import { applyCommand, step } from '../src/sim/step';
import type { FactionId, GameState, HeroInput, Unit, Vec2, VehicleType } from '../src/sim/types';
import { dist } from '../src/sim/util';
import { dismount, hurtVehicle, landing, makeVehicle, reloadOf } from '../src/sim/vehicle';
import { createGame } from '../src/sim/world';
import { dress, field } from './combat-duel';
import { arena, done, hall, hero, input, rich, run } from './helpers';

const act = (s: GameState, u: Unit, over: Partial<HeroInput>) => applyCommand(s, { type: 'heroInput', unitId: u.id, input: input(over) });
const ride = (s: GameState, u: Unit) => applyCommand(s, { type: 'ride', unitId: u.id });
const N = { x: 0, z: 1 }, E = { x: 1, z: 0 };
const TYPES = Object.keys(VEHICLES) as VehicleType[], FACTIONS = Object.keys(OWN) as FactionId[];
function board(type: VehicleType, at: Vec2 = { x: 0, z: 0 }) {
  const { s, a, b } = field(4); s.nodes = []; rich(s); dress(a, 'blade', 4); dress(b, 'blade', 4); a.pos = { ...at }; b.pos = { x: 40, z: 40 };
  const v = makeVehicle(s, 0, type, at); expect(ride(s, a)).toBeNull(); step(s, TICK);
  const mate = () => { const u = structuredClone(a); u.id = s.nextId++; u.vehicleId = null; s.units.push(u); u.pos = { ...v.pos }; expect(ride(s, u)).toBeNull(); return u; };
  return { s, a, b, v, mate };
}

describe('문명의 고유 탈것', () => {
  it('문명마다 하나씩 있고, 바탕 대신 그것만 만든다', () => {
    for (const f of FACTIONS) {
      const [base, own] = OWN[f]; expect(makes(f, own)).toBe(true); expect(makes(f, base)).toBe(false); expect(rideFor(f, base)).toBe(own); expect(baseOf(own)).toBe(base);
      expect(VEHICLES[own].at).toBe(VEHICLES[base].at); expect(VEHICLES[own].tech).toBe(VEHICLES[base].tech);
      for (const g of FACTIONS) if (g !== f) expect(makes(g, own)).toBe(false);
      expect(TYPES.filter(t => makes(f, t))).toHaveLength(9);
    }
  });
  it('바탕 이름으로 부탁해도 제 문명 것을 만들고, 남의 것은 만들지 못한다', () => {
    const s = arena(), u = hero(s), c = s.civs[0], h = hall(s).pos, yard = done(s, 0, 'stable', { x: h.x + 14, z: h.z }); rich(s); c.techs.push(VEHICLES.cart.tech); u.pos = { x: yard.pos.x - 5, z: yard.pos.z };
    expect(c.factionId).toBe('neoul'); expect(applyCommand(s, { type: 'makeVehicle', unitId: u.id, vehicle: 'chariot' })).toContain('우리 문명');
    expect(applyCommand(s, { type: 'makeVehicle', unitId: u.id, vehicle: 'cart' })).toBeNull(); expect(s.vehicles.map(v => v.type)).toEqual(['canoe']);
  });
  it('빼앗은 남의 고유 탈것은 그대로 탄다', () => { const { a, v } = board('puller'); expect(v.rider).toBe(a.id); });
});

describe('두 바퀴 전차', () => {
  it('혼자면 달리며 활을 쏘고, 활잡이가 타면 고삐만 잡는다', () => {
    const { s, a, b, v, mate } = board('chariot'); dress(a, 'bow', 4); expect(openSeat(s, a)).toBe(true); b.pos = { x: 9, z: 6 }; const hp = b.hp;
    for (let i = 0; i < 60; i++) { const d = dist(b.pos, a.pos); act(s, a, { dir: N, aiming: true, attack: a.draw < 0.95, aim: { x: (b.pos.x - a.pos.x) / d, z: (b.pos.z - a.pos.z) / d } }); step(s, TICK); }
    expect(v.pos.z).toBeGreaterThan(8); expect(b.hp).toBeLessThan(hp);
    const m = mate(); expect(openSeat(s, a)).toBe(false); expect(openSeat(s, m)).toBe(true);
  });
  it('말처럼 빠르지만 비틀거리면 떨어진다', () => {
    const { s, a, b, v } = board('chariot'); act(s, a, { dir: N, sprint: true }); run(s, 4); expect(v.speed).toBeGreaterThan(9); expect(v.speed).toBeLessThan(VEHICLES.horse.speed);
    hurtUnit(s, a, { damage: 5, civId: 1, by: b, from: { x: 0, z: 99 }, stagger: 9, breaks: 9 }); expect(a.vehicleId).toBeNull();
  });
});

describe('거북 충차', () => {
  it('곁과 뒤의 우리 편을 화살에서 가려 주지만 앞은 아니다', () => {
    const loss = (at: Vec2, shot: boolean, type: VehicleType = 'tortoise') => { const { s, b } = board(type), m = makeNpc(s, 0, 'pikeman', at), hp = m.hp; hurtUnit(s, m, { damage: 20, civId: 1, by: b, from: { x: 30, z: 0 }, shot }); return hp - m.hp; };
    const bare = loss({ x: 0, z: -3 }, true, 'ram'); expect(loss({ x: 0, z: -3 }, true)).toBeCloseTo(bare * (1 - ROOF.cut), 3); expect(loss({ x: 3, z: 0 }, true)).toBeCloseTo(bare * (1 - ROOF.cut), 3);
    expect(loss({ x: 0, z: 3.5 }, true)).toBeCloseTo(bare, 3); expect(loss({ x: 0, z: -3 }, false)).toBeCloseTo(loss({ x: 0, z: -3 }, false, 'ram'), 3);
  });
  it('함께 밀수록 빠르다', () => { const { s, v, mate } = board('tortoise'), one = topSpeed(s, v, false); mate(); mate(); mate(); expect(topSpeed(s, v, false)).toBeCloseTo(one + ROOF.push * 3, 3); expect(topSpeed(s, v, false)).toBeLessThan(VEHICLES.ram.speed + 0.5); });
});

describe('줄당김 투석기', () => {
  it('당기는 손이 많을수록 빨리 던진다', () => {
    const { v, mate } = board('puller'); expect(reloadOf(v)).toBe(7); mate(); expect(reloadOf(v)).toBeCloseTo(7 - PULL); mate(); mate(); expect(reloadOf(v)).toBeCloseTo(7 - PULL * 3); expect(reloadOf(v)).toBeGreaterThan(3);
  });
});

describe('통나무배', () => {
  /** 강을 사이에 둔 두 물가와 그 가운데. 다리와 여울에서 떨어진 곳을 고른다. */
  function river() {
    const s = createGame({ seed: 7, difficulty: 'easy', civs: [{ factionId: 'neoul', heroes: 1 }, { factionId: 'moru', heroes: 0 }] }), land = landOf(s);
    s.units = s.units.filter(u => u.kind === 'hero'); s.camps = []; s.nodes = []; for (const c of s.civs) delete c.folk; for (const u of s.units) u.bot = u.bot && { ...u.bot, thinkAt: 1e9 };
    for (let z = -100; z <= 100; z += 4) for (let x = -100; x <= 100; x += 4) {
      const mid = { x, z }; if (groundAt(land, mid) !== G.water) continue;
      for (const d of [N, E]) {
        const reach = (k: number) => { for (let i = 1; i < 16; i++) { const p = { x: x + d.x * i * k, z: z + d.z * i * k }; if (isCliff(land, p)) return null; if (sample(land, p) > 2.5) return p; } return null; }, from = reach(-1), to = reach(1);
        if (!from || !to || s.buildings.some(b => dist(b.pos, mid) < 30)) continue;
        const deep = { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 };
        if (groundAt(land, deep) === G.water && dist(nearOpen(land, deep), deep) > 4) return { s, land, mid: deep, d, from, to };
      }
    }
    throw new Error('강이 없다');
  }
  const launch = (type: VehicleType = 'canoe') => { const r = river(), u = hero(r.s); u.pos = { ...r.from }; const v = makeVehicle(r.s, 0, type, r.from, Math.atan2(r.d.x, r.d.z)); expect(ride(r.s, u)).toBeNull(); return { ...r, u, v }; };
  it('강을 건너고, 짐수레는 건너지 못한다', () => {
    const cross = (type: VehicleType) => { const { s, u, v, d, to, from, land } = launch(type); let wet = false; for (let i = 0; i < 400 && dist(v.pos, to) > 2.5; i++) { act(s, u, { dir: d }); step(s, TICK); wet ||= isWater(land, v.pos); } return { left: dist(v.pos, to), wide: dist(from, to), wet }; };
    const c = cross('canoe'); expect(c.left).toBeLessThan(2.5); expect(c.wet).toBe(true); expect(cross('cart').left).toBeGreaterThan(c.wide * 0.4);
  });
  it('물 위에서 빠르고 땅에서 느리다', () => { const { s, v, mid } = launch(); expect(topSpeed(s, v, false)).toBeLessThan(4); v.pos = { ...mid }; expect(topSpeed(s, v, false)).toBeGreaterThan(7); });
  it('물 한가운데서는 내리지 못하고, 부서지면 물가로 나온다', () => {
    const { s, u, v, mid, land } = launch(); v.pos = { ...mid }; step(s, TICK);
    expect(landing(s, v)).toBeNull(); expect(ride(s, u)).toContain('물가'); s.civs[1].wild = false; s.siege = { phase: 'active', until: 1e9, round: 1 }; const foe = s.units.find(x => x.civId === 1)!; hurtVehicle(s, v, 1e6, 1, foe);
    expect(u.vehicleId).toBeNull(); expect(sample(land, u.pos)).toBeGreaterThan(0);
  });
  it('물에 빈 배로 남으면 물가로 밀려온다', () => { const { s, u, v, mid } = launch(); dismount(s, u); u.pos = { x: 0, z: 0 }; v.pos = { ...mid }; v.speed = 0; run(s, 25); expect(landing(s, v)).not.toBeNull(); });
  it('벼랑은 지나지 못한다', () => {
    const { s, u, v, land } = launch(); let k = 0;
    for (let z = -100; z < 100 && k < 12; z += 5) for (let x = -100; x < 100 && k < 12; x += 5) if (isCliff(land, { x, z })) { k++; for (const at of [{ x: x + 5, z }, { x, z: z + 5 }]) if (!isCliff(land, at)) { v.pos = { ...at }; v.speed = 0; for (let i = 0; i < 40; i++) { const l = dist(at, { x, z }); act(s, u, { dir: { x: (x - at.x) / l, z: (z - at.z) / l } }); step(s, TICK); expect(isCliff(land, v.pos)).toBe(false); } } }
    expect(k).toBeGreaterThan(0);
  });
});

it('자리 수와 몸이 모든 종류에 있다', () => { for (const t of TYPES) { expect(RIDES[t].seats).toBeGreaterThanOrEqual(0); expect(VEHICLES[t].hp).toBeGreaterThan(0); } });
