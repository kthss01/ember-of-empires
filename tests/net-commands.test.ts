import { describe, expect, it } from 'vitest';
import { differs, Trial } from '../server/trial';
import type { ModeId } from '../src/net/modes';
import type { View } from '../src/net/view';
import { STONE } from '../src/sim/shots';
import { OWN, VEHICLES } from '../src/sim/rides';
import { siteIssue } from '../src/sim/territory';
import { TECH_IDS } from '../src/sim/techs';
import type { BuildingType, Command, FactionId, Vec2 } from '../src/sim/types';
import { makeBuilding } from '../src/sim/world';
import { hall, rich } from './helpers';

// 새 명령을 화면에서 누르고, 느린 길로 서버에 갔다가 두 화면에 돌아온 모습까지 본다.
const BAD = { rtt: 120, loss: 0.02, jitter: 12 };
function match(mode: ModeId, mine: FactionId) {
  const other = mode === 'coop' ? mine : mine === 'moru' ? 'irang' : 'moru', t = new Trial(5, [mine, other], BAD, 1, { mode, fill: false }), s = t.room.state!;
  const u = t.unit(0), civId = u.civId, home = hall(s, civId).pos;
  // 상대와 주민의 일이 끼어들지 않게 서버의 판을 정리한다.
  rich(s); s.nodes = []; for (const c of s.civs) { delete c.folk; if (!c.wild) { c.techs = [...TECH_IDS]; c.era = 4; } } s.units = s.units.filter(x => x.kind === 'hero');
  const still = () => t.players.forEach(p => p.net!.hold({ dir: { x: 0, z: 0 }, sprint: false, work: false, attack: false, block: false, aiming: false, aim: { x: 0, z: 1 }, pitch: 0 }));
  const pass = (seconds: number) => { for (let i = 0; i < seconds * 20; i++) t.tick(still); };
  const spot = (type: BuildingType, skip?: number): Vec2 => { for (let r = 12; r < 46; r += 3) for (let a = 0; a < 6.2; a += 0.3) { const at = { x: Math.round(home.x + Math.sin(a) * r), z: Math.round(home.z + Math.cos(a) * r) }; if (!siteIssue(s, civId, type, at, 0, skip) && !s.buildings.some(b => b.id === skip && b.pos.x === at.x && b.pos.z === at.z)) return at; } throw new Error(`${type}을 놓을 자리가 없다`); };
  for (let i = 0; i < 40; i++) t.tick(); pass(1);
  const net = (i: number) => t.players[i].net!, order = (cmd: Command) => { expect(net(0).order(cmd), cmd.type).toBeNull(); pass(1.5); expect(t.players[0].refused, cmd.type).toEqual([]); };
  /** 2초 동안 두 화면이 푼 모습이 서버가 그때 보낸 것과 늘 같은가 */
  const same = () => {
    const sent = t.players.map(() => new Map<number, View>()); let compared = 0;
    for (let k = 0; k < 40; k++) { t.tick(still); for (const i of [0, 1]) { const v = t.sent(i)!, got = net(i).view; sent[i].set(v.time, v); const was = sent[i].get(got.time); if (was) { compared++; expect(differs(was, got)).toBe(''); } } }
    expect(compared).toBeGreaterThan(40);
  };
  return { t, s, u, civId, spot, pass, net, order, same };
}

describe('새 명령이 두 놀이의 화면까지 간다', () => {
  for (const mode of ['versus', 'coop'] as const) {
    it(`${mode}: 밑그림을 놓고, 다 지은 건물을 옮겨 짓는다`, () => {
      const { s, civId, spot, order, net, pass, same } = match(mode, 'moru'), at = spot('house');
      const stock = s.civs[civId].stock, wood = stock.wood, stone = stock.stone; stock.wood = stock.stone = 0;
      order({ type: 'place', civId, building: 'house', at, rot: 0, plan: true });
      const real = s.buildings.find(b => b.civId === civId && b.type === 'house')!; expect(real.plan).toBe(true); expect(real.pos).toEqual(at);
      for (const i of [0, 1]) expect(net(i).view.buildings.find(b => b.id === real.id)?.plan, `화면 ${i}`).toBe(true);
      stock.wood = wood; stock.stone = stone; const b = makeBuilding(s, civId, 'workshop', spot('workshop'), true, 0), to = spot('workshop', b.id); pass(0.5);
      order({ type: 'move', civId, buildingId: b.id, at: to, rot: 0 });
      expect(b.pos).toEqual(to); expect(b.moved).toBe(true); for (const i of [0, 1]) expect(net(i).view.buildings.find(x => x.id === b.id)).toMatchObject({ pos: to, moved: true }); same();
    });
    it(`${mode}: 돌을 던지면 돌이 날아가고, 언제 또 던지는지는 나만 안다`, () => {
      const { t, s, u, net, pass } = match(mode, 'moru'), other = t.unit(1); u.gear.weapon = null; other.pos = { x: u.pos.x + 8, z: u.pos.z + 3 }; pass(0.5);
      expect(net(0).order({ type: 'stone', unitId: u.id })).toBeNull(); const flew = [false, false];
      for (let k = 0; k < 30; k++) { pass(0.05); for (const i of [0, 1]) flew[i] ||= net(i).view.shots.some(x => x.by === u.id); }
      expect(flew).toEqual([true, true]); expect(t.players[0].refused).toEqual([]); expect(u.stoneAt).toBeGreaterThan(s.time - STONE.wait);
      expect(net(0).view.units.find(x => x.id === u.id)!.stoneAt).toBeCloseTo(u.stoneAt!, 2); expect(net(1).view.units.find(x => x.id === u.id)!.stoneAt).toBeUndefined();
    });
    it(`${mode}: 상인과 바꾸고 마을의 부탁을 들어주면 두 화면이 함께 안다`, () => {
      const { t, s, u, civId, order, net, pass, same } = match(mode, 'moru'), other = t.unit(1), c = s.civs[civId], h = s.hamlet!, at = { x: u.pos.x + 2, z: u.pos.z };
      s.trader!.visit = { at, comeAt: s.time - 1, leaveAt: s.time + 170, offers: [{ pay: { wood: 40 }, get: { gem: 1 }, used: s.civs.slice(0, -1).map(() => 0) }] }; pass(0.5);
      const wood = c.stock.wood, gem = c.stock.gem; order({ type: 'swap', unitId: u.id, offer: 0 });
      expect(c.stock.gem).toBeGreaterThanOrEqual(gem + 1); expect(c.stock.wood).toBeLessThan(wood); for (const i of [0, 1]) expect(net(i).view.trader!.visit!.offers[0].used[civId], `화면 ${i}`).toBe(1);
      expect(net(0).view.trader!.visit!.at).toEqual(at);
      h.ask = { kind: 'carry', good: 'wood', need: 60, done: s.civs.slice(0, -1).map(() => 0) }; u.pos = { ...h.pos }; other.pos = { x: h.pos.x + 4, z: h.pos.z }; u.carry = { kind: 'wood', amount: 60 }; pass(0.5);
      order({ type: 'favor', unitId: u.id }); expect(u.carry).toBeNull();
      for (const i of [0, 1]) { const v = net(i).view.hamlet!; expect(v.bond[civId]).toBe(1); expect(v.friend).toBe(civId); expect(v.ask!.done[civId]).toBe(60); } same();
    });
    for (const f of Object.keys(OWN) as FactionId[]) it(`${mode}: ${f}의 고유 탈것을 만들어 탄다`, () => {
      const { s, u, civId, spot, order, net, pass, same, t } = match(mode, f), type = OWN[f][1], shop = makeBuilding(s, civId, VEHICLES[type].at, spot(VEHICLES[type].at), true, 0);
      for (let r = 5; r < 14; r++) { const p = { x: shop.pos.x, z: shop.pos.z + r }; if (!s.buildings.some(b => Math.hypot(b.pos.x - p.x, b.pos.z - p.z) < 5)) { u.pos = p; break; } } pass(1);
      order({ type: 'makeVehicle', unitId: u.id, vehicle: type }); const v = s.vehicles.find(x => x.civId === civId)!; expect(v.type).toBe(type);
      for (const i of [0, 1]) if (mode === 'coop' || i === 0) expect(net(i).view.vehicles.find(x => x.id === v.id)?.type).toBe(type);
      if (v.readyAt) { v.readyAt = s.time; pass(0.5); } u.pos = { x: v.pos.x + 1, z: v.pos.z }; pass(1); order({ type: 'ride', unitId: u.id });
      expect(v.rider).toBe(u.id); expect(net(0).view.vehicles.find(x => x.id === v.id)!.rider).toBe(u.id); if (mode === 'coop') expect(net(1).view.vehicles.find(x => x.id === v.id)!.rider).toBe(u.id);
      const from = { ...v.pos }; let far = 0; for (const [x, z] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { for (let k = 0; k < 40; k++) t.tick(p => p.net!.hold({ dir: { x, z }, sprint: false, work: false, attack: false, block: false, aiming: false, aim: { x, z }, pitch: 0 })); far = Math.max(far, Math.hypot(v.pos.x - from.x, v.pos.z - from.z)); }
      expect(far, `${type}이 간 거리`).toBeGreaterThan(1); same();
    });
  }
});
