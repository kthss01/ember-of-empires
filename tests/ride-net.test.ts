import { expect, it } from 'vitest';
import { Predictor } from '../src/net/predict';
import { readCommand } from '../src/net/guard';
import { pressed, type Frame } from '../src/net/protocol';
import { Lens } from '../src/net/view';
import { TICK } from '../src/sim/config';
import { barrelOf } from '../src/sim/ride-gun';
import { applyCommand, step } from '../src/sim/step';
import { makeNpc } from '../src/sim/npc';
import { mates, sit } from '../src/sim/ride-crew';
import type { GameState, Unit, VehicleType } from '../src/sim/types';
import { dist } from '../src/sim/util';
import { makeVehicle } from '../src/sim/vehicle';
import { field } from './combat-duel';
import { input, rich } from './helpers';

// 여럿이 탄 탱크도 저장과 멀티에서 같게 움직인다.

function crewed(): { s: GameState; a: Unit; m: Unit } {
  const { s, a, b } = field(4); s.nodes = []; rich(s); a.pos = { x: 0, z: 0 }; b.pos = { x: 40, z: 40 };
  makeVehicle(s, 0, 'tank', { x: 0, z: 0 }); applyCommand(s, { type: 'ride', unitId: a.id });
  const m = structuredClone(a); m.id = s.nextId++; m.vehicleId = null; s.units.push(m); applyCommand(s, { type: 'ride', unitId: m.id }); step(s, TICK);
  return { s, a, m };
}
const go = (s: GameState, u: Unit, k: number) => applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ dir: { x: Math.sin(k / 30), z: Math.cos(k / 30) } }) });
const lay = (s: GameState, u: Unit) => applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ aim: { x: 1, z: 0 }, attack: true }) });

it('저장했다 불러와도 둘이 탄 탱크가 똑같이 간다', () => {
  const { s, a, m } = crewed(); for (let k = 0; k < 40; k++) { go(s, a, k); lay(s, m); step(s, TICK); }
  const t: GameState = JSON.parse(JSON.stringify(s));
  for (let k = 40; k < 160; k++) for (const x of [s, t]) { go(x, x.units.find(u => u.id === a.id)!, k); lay(x, x.units.find(u => u.id === m.id)!); step(x, TICK); }
  expect(t.vehicles).toEqual(s.vehicles); expect(s.vehicles[0].firedAt).toBeDefined();
});
it('모는 사람은 몸을, 쏘는 사람은 포탑을 서버와 같게 먼저 움직인다', () => {
  for (const who of ['a', 'm'] as const) {
    const all = crewed(), { s, a, m } = all, me = all[who], lens = new Lens(), p = new Predictor(), frames: Frame[] = [];
    lens.begin(s); p.reset(JSON.parse(JSON.stringify(lens.look(s, { civId: 0, heroId: me.id }, null))), me.id, []);
    for (let k = 0; k < 40; k++) { const i = who === 'a' ? input({ dir: { x: 0, z: 1 } }) : input({ aim: { x: 1, z: 0 } }); frames.push({ t: 'f', n: k, i: pressed(i), s: 0 }); applyCommand(s, { type: 'heroInput', unitId: me.id, input: i }); step(s, TICK); p.run(frames[k]); }
    const v = s.vehicles[0], g = p.vehicle!;
    if (who === 'a') { expect(dist(v.pos, { x: 0, z: 0 })).toBeGreaterThan(3); expect(dist(g.pos, v.pos)).toBeLessThan(0.3); expect(g.rider).toBe(a.id); }
    else { expect(barrelOf(v)).toBeGreaterThan(1); expect(barrelOf(g)).toBeCloseTo(barrelOf(v), 1); expect(g.crew).toEqual([m.id]); }
  }
});
it('용병을 태운 고유 탈것도 내 화면에서 서버와 같게 먼저 간다', () => {
  for (const type of ['chariot', 'tortoise', 'puller', 'canoe', 'truck'] as VehicleType[]) {
    const { s, a, b } = field(4), lens = new Lens(), p = new Predictor(); s.nodes = []; rich(s); a.pos = { x: 0, z: 0 }; b.pos = { x: 40, z: 40 };
    const v = makeVehicle(s, 0, type, { x: 0, z: 0 }), m = makeNpc(s, 0, 'archer', { x: 1, z: 0 }); applyCommand(s, { type: 'ride', unitId: a.id });
    m.squadId = s.nextId++; s.squads.push({ id: m.squadId, civId: 0, name: 'x', kind: 'archer', order: { type: 'follow', unitId: a.id } }); sit(v, m, 1); step(s, TICK);
    lens.begin(s); p.reset(JSON.parse(JSON.stringify(lens.look(s, { civId: 0, heroId: a.id }, null))), a.id, []);
    for (let k = 0; k < 60; k++) { const i = input({ dir: { x: 0, z: 1 } }); applyCommand(s, { type: 'heroInput', unitId: a.id, input: i }); step(s, TICK); p.run({ t: 'f', n: k, i: pressed(i), s: 0 }); }
    const g = p.vehicle!; expect(v.pos.z, type).toBeGreaterThan(2.5); expect(dist(g.pos, v.pos), type).toBeLessThan(0.3); expect(mates(g), type).toBe(1); expect(g.rider).toBe(a.id); expect(m.vehicleId).toBe(v.id);
  }
});
it('자리 바꾸기와 대포 걸기를 멀티에서도 받는다', () => {
  for (const type of ['seat', 'hitch'] as const) expect(readCommand({ type }, { civId: 0, unitId: 7 } as never)).toEqual({ type, unitId: 7 });
});
