import { describe, expect, it } from 'vitest';
import { HAMLET, TRADER } from '../src/sim/config';
import { PRICES } from '../src/sim/goods';
import { G, groundAt, landOf } from '../src/sim/land';
import { mercLimit, tileShare, goldRate, hamletTiles, landTotal, placementProblem } from '../src/sim/territory';
import { applyCommand } from '../src/sim/step';
import type { Cost, FactionId, GameState, Good, Vec2, VehicleType } from '../src/sim/types';
import type { Ctx } from '../src/sim/bot-body';
import { campReach } from '../src/sim/bot-fight';
import { detour } from '../src/sim/bot-visit';
import { dist, tileIndex } from '../src/sim/util';
import { hamletWalls } from '../src/sim/shape';
import { step } from '../src/sim/step';
import { campCleared, stepVisit, traderHere } from '../src/sim/visit';
import { createGame } from '../src/sim/world';
import { input, rich } from './helpers';
import { findPath } from '../src/sim/nav';
import { VEHICLES } from '../src/sim/rides';
import { makeVehicle } from '../src/sim/vehicle';

const FOUR: FactionId[] = ['neoul', 'moru', 'irang', 'seori'];
const match = (n: number, seed = 7): GameState => { const s = createGame({ seed, difficulty: 'normal', civs: FOUR.slice(0, n).map(factionId => ({ factionId, heroes: 1 })) }); rich(s); return s; };
/** 다른 일은 멈추고 상인과 마을의 시간만 흘린다. */
const pass = (s: GameState, seconds: number) => { for (let i = 0; i < seconds; i++) { s.time++; stepVisit(s); } };
const worth = (c: Cost) => Object.entries(c).reduce((n, [g, k]) => n + k! * PRICES[g as Good]!, 0);
const siege = (s: GameState, round: number, seconds = 300) => { s.siege = { phase: 'active', until: s.time + seconds, round }; pass(s, seconds); s.siege = { phase: 'peace', until: s.time + 540, round }; };
const heroOf = (s: GameState, civ: number) => s.units.find(u => u.hero && u.civId === civ)!;

describe('떠돌이 상인', () => {
  it('1분 전에 자리와 물건을 알리고, 7분에 와서 3분 머문다', () => {
    const s = match(2); pass(s, TRADER.first - TRADER.notice - 1); expect(s.trader!.visit).toBeNull();
    pass(s, 1); const v = s.trader!.visit!; expect(v.comeAt).toBe(TRADER.first); expect(traderHere(s)).toBeNull(); expect(s.events.at(-1)!.text).toContain('떠돌이 상인');
    pass(s, TRADER.notice); expect(traderHere(s)).toBe(v); expect(s.tiles[tileIndex(v.at)]).toBe(-1);
    pass(s, TRADER.stay); expect(s.trader!.visit).toBeNull(); pass(s, 60); expect(s.trader!.visit).toBeNull();
  });
  it('공방전이 나면 떠나고, 끝나고 2분 뒤에 다시 온다', () => {
    const s = match(2); pass(s, TRADER.first + 5); expect(traderHere(s)).not.toBeNull();
    siege(s, 1); expect(s.trader!.visit).toBeNull(); pass(s, TRADER.after - 1); expect(traderHere(s)).toBeNull(); pass(s, 2); expect(traderHere(s)).not.toBeNull();
  });
  it('문명이 몇이든 여러 번을 더하면 고르게 걷는다', () => {
    for (const n of [2, 3, 4]) for (const seed of [1, 2, 7, 12]) {
      const s = match(n, seed); s.siege.until = 1e9; let first = 0;
      for (let k = 0; k < 4; k++) { pass(s, k ? TRADER.stay + TRADER.notice + 5 : TRADER.first + 1); expect(s.trader!.visit, `${n}문명 ${k}번째`).not.toBeNull(); if (!k) first = Math.max(...s.trader!.walked) - Math.min(...s.trader!.walked); siege(s, k + 1, 5); s.siege.until = 1e9; }
      const w = s.trader!.walked; if (n < 4) expect(first).toBeLessThan(60); expect(Math.min(...w) / Math.max(...w), `${n}문명 씨앗 ${seed}: ${w.map(Math.round)}`).toBeGreaterThan(0.8);
    }
  });
  it('제값에 바꾸고, 문명마다 두 번까지, 뒤처진 문명보다 앞선 재료는 주지 않는다', () => {
    const s = match(2), u = heroOf(s, 0), other = heroOf(s, 1); s.civs[0].era = 3; s.civs[1].era = 1; pass(s, TRADER.first + 1);
    const v = traderHere(s)!; expect(applyCommand(s, { type: 'swap', unitId: u.id, offer: 0 })).toContain('가까이'); u.pos = { ...v.at }; other.pos = { ...v.at };
    expect(v.offers.some(o => o.get.bronze)).toBe(true);
    let gain = 0; for (const o of v.offers) { expect(worth(o.get) / worth(o.pay)).toBeGreaterThan(0.9); expect(worth(o.get) / worth(o.pay)).toBeLessThan(1.1); gain += worth(o.get) - worth(o.pay) * 0.75 / 1.15; }
    expect(gain * TRADER.times).toBeLessThan(45); // 장터를 거친 것보다 이만큼 이득이다.
    const [pay, n] = Object.entries(v.offers[0].pay)[0] as [Good, number], was = s.civs[0].stock[pay], gem = s.civs[0].stock.gem;
    for (let i = 0; i < TRADER.times; i++) expect(applyCommand(s, { type: 'swap', unitId: u.id, offer: 0 })).toBeNull();
    expect(s.civs[0].stock[pay]).toBe(was - n * TRADER.times); expect(s.civs[0].stock.gem).toBeGreaterThan(gem); expect(applyCommand(s, { type: 'swap', unitId: u.id, offer: 0 })).toContain('까지만');
    expect(applyCommand(s, { type: 'swap', unitId: other.id, offer: 0 })).toBeNull(); s.civs[1].stock[pay] = 0; expect(applyCommand(s, { type: 'swap', unitId: other.id, offer: 0 })).toContain('모자랍니다');
    expect(applyCommand(s, { type: 'swap', unitId: u.id, offer: 7 })).not.toBeNull();
  });
});

describe('이웃 마을', () => {
  it('세 문명이면 마을에서 대각선에 있는 문명의 짐을 덜어 준다', () => {
    const s = match(3); s.camps.forEach(c => { c.cleared = true; c.respawnAt = 1e9; }); pass(s, HAMLET.every);
    expect(s.hamlet!.ask).toMatchObject({ kind: 'carry', need: HAMLET.load, done: [0, 0, HAMLET.ease] });
    const two = match(2); two.camps.forEach(c => { c.cleared = true; c.respawnAt = 1e9; }); pass(two, HAMLET.every); expect(two.hamlet!.ask!.done).toEqual([0, 0]);
  });
  it('오두막은 길을 막지 않고, 사람은 오두막을 뚫고 지나가지 못한다', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const s = match(2, seed), L = landOf(s);
      for (const w of hamletWalls(s.hamlet!.pos)) { expect(groundAt(L, w), `씨앗 ${seed}`).not.toBe(G.road); expect(s.nodes.some(n => dist(n.pos, w) < w.r + 0.9)).toBe(false); }
    }
    const s = match(2), u = heroOf(s, 0), at = s.hamlet!.pos, w = hamletWalls(at)[1], dir = { x: (w.x - at.x) / dist(w, at), z: (w.z - at.z) / dist(w, at) };
    u.pos = { x: w.x - dir.x * 5, z: w.z - dir.z * 5 }; applyCommand(s, { type: 'heroInput', unitId: u.id, input: { dir, sprint: false, work: false, attack: false, block: false, aiming: false, aim: { ...w }, pitch: 0 } });
    for (let i = 0; i < 60; i++) { step(s, 0.05); expect(dist(u.pos, w)).toBeGreaterThan(w.r + 0.2); }
    expect(dist(u.pos, w)).toBeLessThan(4);
  });
  it('AI는 가운데 요새를 지나는 곧은 길 대신 다른 길목으로 돌아가고, 요새가 비면 곧장 간다', () => {
    const s = match(3), at = s.hamlet!.pos, u = heroOf(s, 2), c = { state: s, u } as Ctx, clear = (a: Vec2, b: Vec2) => {
      let least = Infinity;
      for (let t = 0; t <= 1; t += 0.01) for (const x of s.camps) if (!x.cleared) least = Math.min(least, dist(x.pos, { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }) - campReach(x));
      return least;
    };
    expect(clear(u.pos, at)).toBeLessThan(0);
    const via = detour(c, at); expect(via).not.toBe(at); expect(clear(u.pos, via)).toBeGreaterThan(0); expect(clear(via, at)).toBeGreaterThan(0);
    for (const x of s.camps) x.cleared = true;
    expect(detour(c, at)).toBe(at);
  });
  it('어떤 탈것도 오두막과 우물을 뚫지 못하고, 길찾기도 돌아간다', () => {
    for (const type of Object.keys(VEHICLES) as VehicleType[]) for (const k of [0, 1, 2, 3]) {
      const s = match(2); s.units = s.units.filter(u => u.hero); s.nodes = []; s.camps = [];
      const u = heroOf(s, 0), at = s.hamlet!.pos, w = hamletWalls(at)[k], r = VEHICLES[type].radius, d = dist(w, at), dir = { x: (w.x - at.x) / d, z: (w.z - at.z) / d }, away = w.r + r + 3;
      const v = makeVehicle(s, 0, type, { x: w.x - dir.x * away, z: w.z - dir.z * away }, Math.atan2(dir.x, dir.z)); v.rider = u.id; u.vehicleId = v.id; u.pos = { ...v.pos };
      const aim = { x: w.x + dir.x * 30, z: w.z + dir.z * 30 }, from = { ...v.pos };
      for (let i = 0; i < 120; i++) { applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ dir, aim }) }); step(s, 0.05); expect(dist(v.pos, w), `${type} ${k}`).toBeGreaterThan(w.r + r - 0.2); }
      if (type !== 'canoe') expect(dist(v.pos, from), type).toBeGreaterThan(0.5);
    }
    const s = match(2), at = s.hamlet!.pos, w = hamletWalls(at)[1], n = dist(w, at), dir = { x: (w.x - at.x) / n, z: (w.z - at.z) / n }, a = { x: w.x - dir.x * 6, z: w.z - dir.z * 6 }, b = { x: w.x + dir.x * 6, z: w.z + dir.z * 6 };
    const path = [a, ...findPath(s, a, b, 0.5, { civId: 0, breach: false }), b];
    for (let i = 1; i < path.length; i++) for (let t = 0; t <= 1; t += 0.05) expect(dist(w, { x: path[i - 1].x + (path[i].x - path[i - 1].x) * t, z: path[i - 1].z + (path[i].z - path[i - 1].z) * t })).toBeGreaterThan(w.r);
  });
  it('문명이 둘이나 셋이면 빈 시작 자리 하나에 서고, 그 자리에는 소굴이 없다. 넷이면 없다', () => {
    for (const n of [2, 3]) { const s = match(n), h = s.hamlet!; expect(s.camps.some(c => dist(c.pos, h.pos) < 5)).toBe(false); expect(s.buildings.some(b => dist(b.pos, h.pos) < 20)).toBe(false); }
    expect(match(4).hamlet).toBeUndefined(); expect(match(2, 1).hamlet!.pos).not.toEqual(match(2, 2).hamlet!.pos);
    expect(createGame({ seed: 7, mode: 'duel', civs: FOUR.slice(0, 2).map(factionId => ({ factionId, heroes: 1 })) }).hamlet).toBeUndefined();
  });
  it('누구의 땅도 되지 않고, 땅의 몫을 셀 때도 뺀다', () => {
    const s = match(2), h = s.hamlet!, tiles = hamletTiles(s); expect(tiles.length).toBeGreaterThan(5); expect(landTotal(s)).toBe(landOf(s).livableCount - tiles.length);
    expect(placementProblem(s, 0, 'outpost', { x: h.pos.x, z: h.pos.z })).toContain('마을'); for (const i of tiles) expect(s.tiles[i]).toBe(-1); expect(tileShare(s, 0)).toBeGreaterThan(0);
  });
  it('짐을 져다 주면 금과 정을 얻고, 정이 가장 많은 문명이 이웃이 된다', () => {
    const s = match(2), h = s.hamlet!, a = heroOf(s, 0), b = heroOf(s, 1); pass(s, HAMLET.every); expect(h.ask).not.toBeNull();
    h.ask = { kind: 'carry', good: 'wood', need: 60, done: [0, 0] };
    expect(applyCommand(s, { type: 'favor', unitId: a.id })).toContain('안에서'); a.pos = { ...h.pos }; b.pos = { ...h.pos };
    expect(applyCommand(s, { type: 'favor', unitId: a.id })).toContain('등짐'); a.carry = { kind: 'stone', amount: 30 }; expect(applyCommand(s, { type: 'favor', unitId: a.id })).toContain('등짐');
    const gold = s.civs[0].stock.gold, rate = goldRate(s, 0), mercs = mercLimit(s, 0);
    a.carry = { kind: 'wood', amount: 40 }; expect(applyCommand(s, { type: 'favor', unitId: a.id })).toBeNull(); expect(a.carry).toBeNull(); expect(h.ask.done).toEqual([40, 0]); expect(s.civs[0].stock.gold).toBe(gold);
    a.carry = { kind: 'wood', amount: 32 }; expect(applyCommand(s, { type: 'favor', unitId: a.id })).toBeNull(); expect(a.carry!.amount).toBe(12); expect(s.civs[0].stock.gold).toBe(gold + HAMLET.pay);
    expect(h.bond).toEqual([1, 0]); expect(h.friend).toBe(0); expect(goldRate(s, 0)).toBeCloseTo(rate + HAMLET.gold); expect(mercLimit(s, 0)).toBe(mercs + HAMLET.mercs);
    expect(applyCommand(s, { type: 'favor', unitId: a.id })).toContain('이미');
    // 같은 부탁을 상대도 들어줄 수 있고, 정이 같으면 이웃은 그대로다.
    b.carry = { kind: 'wood', amount: 60 }; expect(applyCommand(s, { type: 'favor', unitId: b.id })).toBeNull(); expect(h.bond).toEqual([1, 1]); expect(h.friend).toBe(0);
    h.ask = { kind: 'carry', good: 'wood', need: 60, done: [0, 0] }; b.carry = { kind: 'wood', amount: 60 }; applyCommand(s, { type: 'favor', unitId: b.id }); expect(h.friend).toBe(1); expect(goldRate(s, 0)).toBeCloseTo(rate);
  });
  it('야영지는 부탁을 받은 뒤 비운 것만 세고, 마을에 알려야 끝난다', () => {
    const s = match(2), h = s.hamlet!, a = heroOf(s, 0); a.pos = { ...h.pos }; campCleared(s, 0); h.ask = { kind: 'camp', need: 2, done: [0, 0] };
    expect(applyCommand(s, { type: 'favor', unitId: a.id })).toContain('비우고'); campCleared(s, 0); expect(h.bond[0]).toBe(0);
    expect(applyCommand(s, { type: 'favor', unitId: a.id })).toBeNull(); expect(h.bond).toEqual([1, 0]); expect(applyCommand(s, { type: 'favor', unitId: a.id })).toContain('이미');
  });
  it('정은 끝이 있고 공방전마다 하나씩 줄며, 공방전에는 새 부탁이 없다', () => {
    const s = match(2), h = s.hamlet!; h.bond = [1, 3]; h.friend = 1; const ask = h.ask; siege(s, 1, 600); expect(h.bond).toEqual([0, 2]); expect(h.friend).toBe(1); expect(h.ask).toBe(ask);
    h.bond = [HAMLET.most, 0]; h.ask = { kind: 'camp', need: 2, done: [1, 0] }; const a = heroOf(s, 0); a.pos = { ...h.pos }; applyCommand(s, { type: 'favor', unitId: a.id }); expect(h.bond[0]).toBe(HAMLET.most);
    h.bond = [0, 1]; h.friend = 1; siege(s, 2, 3); expect(h.bond).toEqual([0, 0]); expect(h.friend).toBe(1); // 앞지르는 문명이 나와야 바뀐다.
    s.buildings = s.buildings.filter(b => b.civId !== 1 || b.type !== 'hall'); pass(s, 1); expect(h.friend).toBeNull();
  });
  it('저장했다 불러와도 똑같이 이어지고, 옛 판에는 없어도 된다', () => {
    const s = match(3); pass(s, TRADER.first + 3); const t = JSON.parse(JSON.stringify(s)) as GameState; pass(s, 400); pass(t, 400); expect(JSON.stringify(t)).toBe(JSON.stringify(s));
    delete t.trader; delete t.hamlet; pass(t, 5); expect(t.trader).toBeUndefined();
  });
});
