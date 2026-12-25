import { describe, expect, it } from 'vitest';
import { TICK } from '../src/sim/config';
import { makeNpc } from '../src/sim/npc';
import { aboard } from '../src/sim/ride-crew';
import { applyCommand, step } from '../src/sim/step';
import type { GameState, HeroInput, Order, Unit, UnitKind, Vec2, VehicleType } from '../src/sim/types';
import { dist } from '../src/sim/util';
import { makeVehicle } from '../src/sim/vehicle';
import { dress, field } from './combat-duel';
import { input, rich, run } from './helpers';

const act = (s: GameState, u: Unit, over: Partial<HeroInput>) => applyCommand(s, { type: 'heroInput', unitId: u.id, input: input(over) });
const ride = (s: GameState, u: Unit) => applyCommand(s, { type: 'ride', unitId: u.id });
const N = { x: 0, z: 1 };
function board(type: VehicleType, at: Vec2 = { x: 0, z: 0 }) {
  const { s, a, b } = field(4); s.nodes = []; rich(s); dress(a, 'blade', 4); dress(b, 'blade', 4); a.pos = { ...at }; b.pos = { x: 40, z: 40 };
  const v = makeVehicle(s, 0, type, at); expect(ride(s, a)).toBeNull(); step(s, TICK);
  const mate = () => { const u = structuredClone(a); u.id = s.nextId++; u.vehicleId = null; s.units.push(u); u.pos = { ...v.pos }; expect(ride(s, u)).toBeNull(); return u; };
  return { s, a, b, v, mate };
}
function follow(s: GameState, u: Unit, kinds: UnitKind[], at: Vec2 = { x: -5, z: 0 }): Unit[] {
  return kinds.map((kind, i) => { const m = makeNpc(s, 0, kind, { x: at.x, z: at.z + i * 1.2 }), id = s.nextId++; s.squads.push({ id, civId: 0, name: 'x', kind, order: { type: 'follow', unitId: u.id } }); m.squadId = id; return m; });
}
const orders = (s: GameState, order: Order) => { for (const q of s.squads) q.order = order; };

describe('용병 태우기', () => {
  it('트럭이 서면 따라오던 용병이 타고, 내리면 함께 내린다', () => {
    const { s, a, v } = board('truck'), m = follow(s, a, ['archer', 'pikeman', 'archer']); run(s, 5); expect(m.map(x => x.vehicleId)).toEqual([v.id, v.id, v.id]); expect(v.rider).toBe(a.id);
    act(s, a, { dir: N }); run(s, 4); expect(m[0].pos).toEqual(v.pos); expect(v.pos.z).toBeGreaterThan(10); act(s, a, {}); run(s, 3);
    expect(ride(s, a)).toBeNull(); run(s, 0.5); expect(aboard(v)).toEqual([]); for (const x of m) { expect(x.vehicleId).toBeNull(); expect(dist(x.pos, v.pos)).toBeLessThan(5); }
  });
  it('다른 명령을 받으면 내린다', () => { const { s, a, v } = board('truck'), m = follow(s, a, ['archer']); run(s, 4); expect(m[0].vehicleId).toBe(v.id); orders(s, { type: 'guard', at: { x: -20, z: 0 } }); run(s, 1); expect(m[0].vehicleId).toBeNull(); });
  it('총탑과 모는 자리는 비워 두고, 사람이 타려 하면 비켜 준다', () => {
    const { s, a, v } = board('armoured'); follow(s, a, ['pikeman', 'pikeman', 'pikeman']); run(s, 5); expect(v.crew?.[0]).toBeNull(); expect(aboard(v)).toHaveLength(3); expect(v.rider).toBe(a.id);
    const t = board('truck'); follow(t.s, t.a, ['archer', 'archer', 'archer', 'archer']); run(t.s, 5); expect(aboard(t.v)).toHaveLength(5); t.mate(); expect(aboard(t.v)).toHaveLength(5);
  });
  it('짐칸의 활잡이는 앉은 채 쏘고, 전차에는 활잡이만 탄다', () => {
    const { s, a, b, v } = board('truck'), [m] = follow(s, a, ['archer']); run(s, 4); expect(m.vehicleId).toBe(v.id); s.siege = { phase: 'active', until: 1e9, round: 1 }; b.pos = { x: 12, z: 0 }; const hp = b.hp; run(s, 6); expect(b.hp).toBeLessThan(hp); expect(m.vehicleId).toBe(v.id);
    const c = board('chariot'), [p, q] = follow(c.s, c.a, ['pikeman', 'archer']); run(c.s, 5); expect(p.vehicleId).toBeNull(); expect(q.vehicleId).toBe(c.v.id);
  });
  it('병기에는 둘을 곁에 남기고 탄다', () => { const { s, a, v } = board('tortoise'), m = follow(s, a, ['pikeman', 'pikeman', 'pikeman', 'pikeman']); run(s, 6); expect(m.filter(x => x.vehicleId === v.id)).toHaveLength(2); });
  it('줄당김 투석기에는 하나만 남기고 줄을 당긴다', () => { const { s, a, v } = board('puller'), m = follow(s, a, ['pikeman', 'pikeman', 'pikeman']); run(s, 6); expect(m.filter(x => x.vehicleId === v.id)).toHaveLength(2); });
  it('저장했다 불러와도 똑같이 이어진다', () => {
    const { s, a } = board('truck'); follow(s, a, ['archer', 'pikeman']); run(s, 2); act(s, a, { dir: N }); const t = JSON.parse(JSON.stringify(s)) as GameState; run(s, 3); run(t, 3); expect(JSON.stringify(t)).toBe(JSON.stringify(s));
  });
});
