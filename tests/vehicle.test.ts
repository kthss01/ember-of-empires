import { describe, expect, it } from 'vitest';
import { hurtUnit, stagger, swingPose } from '../src/sim/combat';
import { BODY, HERO, TICK } from '../src/sim/config';
import { VEHICLES, WEAPONS } from '../src/sim/items';
import { lookup } from '../src/sim/lookup';
import { gap } from '../src/sim/shape';
import { applyCommand, step } from '../src/sim/step';
import type { GameState, HeroInput, Unit, Vec2, VehicleType } from '../src/sim/types';
import { dist, tileIndex } from '../src/sim/util';
import { engineSpot, hurtVehicle, loadOf, makeVehicle, ramTarget } from '../src/sim/vehicle';
import { makeUnit } from '../src/sim/world';
import { dress, field } from './combat-duel';
import { arena, done, hall, hero, input, rich, rivalHero, run, startSiege } from './helpers';

const act = (s: GameState, u: Unit, over: Partial<HeroInput>) => applyCommand(s, { type: 'heroInput', unitId: u.id, input: input(over) });
const ride = (s: GameState, u: Unit) => applyCommand(s, { type: 'ride', unitId: u.id });
/** 빈 들판에서 이미 올라탄 상태 */
function saddle(type: VehicleType, at: Vec2 = { x: 0, z: 0 }) {
  const { s, a, b } = field(4); dress(a, 'blade', 2); dress(b, 'spear', 2); a.pos = { ...at }; b.pos = { x: 40, z: 40 };
  const v = makeVehicle(s, 0, type, at); expect(ride(s, a)).toBeNull(); step(s, TICK); a.hp = a.maxHp; b.hp = b.maxHp;
  return { s, a, b, v };
}
/** 두 문명이 있는 공방전. 가운데 빈 땅에 탈것을 둔다. */
function war(type: VehicleType) { const s = arena(); startSiege(s); s.mode = 'match'; const a = hero(s), b = rivalHero(s); a.pos = { x: 0, z: 0 }; b.pos = { x: 40, z: 40 }; const v = makeVehicle(s, 0, type, { x: 0, z: 0 }); ride(s, a); step(s, TICK); return { s, a, b, v }; }

describe('마련하고 타기', () => {
  it('기술, 건물, 재료, 개수를 보고 만든다', () => {
    const s = arena(), u = hero(s), h = hall(s).pos, make = (vehicle: VehicleType) => applyCommand(s, { type: 'makeVehicle', unitId: u.id, vehicle });
    expect(make('horse')).toMatch('길들이기'); s.civs[0].techs.push('tame', 'bronze', 'siegecraft');
    expect(make('horse')).toMatch('마구간'); const st = done(s, 0, 'stable', { x: h.x + 16, z: h.z }); u.pos = { x: st.pos.x + 4, z: st.pos.z };
    expect(make('horse')).toMatch('재료'); rich(s); const food = s.civs[0].stock.food;
    expect(make('horse')).toBeNull(); expect(s.civs[0].stock.food).toBe(food - 60); expect(make('horse')).toBeNull(); expect(make('horse')).toMatch('까지'); expect(make('cart')).toBeNull();
    expect(make('ram')).toMatch('공성터'); const y = done(s, 0, 'siegeyard', { x: h.x, z: h.z - 18 }); u.pos = { x: y.pos.x, z: y.pos.z - 4.5 };
    expect(make('ram')).toBeNull(); expect(make('catapult')).toBeNull(); expect(s.vehicles).toHaveLength(5);
    for (const v of s.vehicles) { expect(s.buildings.every(b => gap(b, v.pos) > 0)).toBe(true); expect(s.vehicles.every(o => o === v || dist(o.pos, v.pos) > 1.5)).toBe(true); }
  });
  it('타고 내리며, 내리면 옆에 선다', () => {
    const { s, a, v } = saddle('horse'); expect(v.rider).toBe(a.id); expect(a.vehicleId).toBe(v.id);
    expect(ride(s, a)).toBeNull(); expect(v.rider).toBeNull(); expect(a.vehicleId).toBeNull(); expect(dist(a.pos, v.pos)).toBeCloseTo(VEHICLES.horse.radius + BODY.radius + 0.15);
    a.pos = { x: 20, z: 0 }; expect(ride(s, a)).toMatch('가까이');
  });
  it('남의 탈것이나 누가 탄 탈것에는 타지 못하고, 타고는 구르지 못한다', () => {
    const { s, a, b } = saddle('horse'); b.pos = { x: 1.5, z: 0 }; expect(ride(s, b)).toMatch('가까이'); expect(applyCommand(s, { type: 'dodge', unitId: a.id, dir: { x: 1, z: 0 } })).toMatch('내려야');
  });
  it('성벽 너머로 내리지 않는다', () => { const { s, a, v } = saddle('horse', { x: 0, z: -1.6 }); v.facing = Math.PI / 2; done(s, 1, 'wall', { x: 0, z: 0 }); ride(s, a); expect(a.pos.z).toBeLessThan(-0.9); });
});
describe('말', () => {
  it('서서히 빨라지고 서서히 멈추며, 크게 돌아야 하면 느려진다', () => {
    const { s, a, v } = saddle('horse'); act(s, a, { dir: { x: 0, z: 1 }, sprint: true }); run(s, 0.5); const early = v.speed; expect(early).toBeLessThan(4); run(s, 2);
    expect(v.speed).toBeCloseTo(VEHICLES.horse.speed); expect(a.pos).toEqual(v.pos); act(s, a, {}); run(s, 0.3); expect(v.speed).toBeGreaterThan(5); run(s, 1.2); expect(v.speed).toBe(0);
    act(s, a, { dir: { x: 0, z: 1 }, sprint: true }); run(s, 2); act(s, a, { dir: { x: 0, z: -1 }, sprint: true }); run(s, 0.4); expect(v.speed).toBeLessThan(9); run(s, 2.5); expect(Math.cos(v.facing)).toBeCloseTo(-1, 2);
  });
  it('사람이 뛰는 것보다 빠르다', () => { expect(VEHICLES.horse.speed).toBeGreaterThan(HERO.speed * HERO.sprint); });
  it('달려와 부딪치면 넘어뜨리지만 걸어서는 아니다', () => {
    const { s, a, b } = saddle('horse', { x: 0, z: -14 }); b.pos = { x: 0, z: 0 }; act(s, a, { dir: { x: 0, z: 1 }, sprint: true }); run(s, 2);
    expect(b.hp).toBeLessThan(b.maxHp); expect(s.hits.some(h => h.by === a.id) || b.staggerAt > 0).toBe(true);
    const w = saddle('horse', { x: 0, z: -5 }); w.b.pos = { x: 0, z: 0 }; act(w.s, w.a, { dir: { x: 0, z: 1 } }); run(w.s, 1.2); expect(w.b.hp).toBe(w.b.maxHp);
  });
  it('창으로 막아선 적에게 달려들면 말이 다치고 떨어진다', () => {
    const { s, a, b, v } = saddle('horse', { x: 0, z: -14 }); b.pos = { x: 0, z: 0 }; act(s, b, { block: true, aim: { x: 0, z: -1 } }); act(s, a, { dir: { x: 0, z: 1 }, sprint: true }); run(s, 2.3);
    expect(v.hp).toBeLessThan(v.maxHp - 30); expect(a.vehicleId).toBeNull(); expect(b.hp).toBe(b.maxHp);
  });
  it('성벽을 뚫지 못하고 우리 성문은 지나간다', () => {
    const { s, a, v } = saddle('horse', { x: 0, z: -14 }); const g = done(s, 1, 'gate', { x: 0, z: 0 }); act(s, a, { dir: { x: 0, z: 1 }, sprint: true }); run(s, 3); expect(v.pos.z).toBeLessThan(-1.2); expect(v.speed).toBeLessThan(1);
    g.civId = 0; const t = saddle('horse', { x: 0, z: -14 }); done(t.s, 0, 'gate', { x: 0, z: 0 }); act(t.s, t.a, { dir: { x: 0, z: 1 }, sprint: true }); run(t.s, 3); expect(t.v.pos.z).toBeGreaterThan(3);
  });
  it('탄 채로 무기를 휘두르고, 피해는 말과 나눠 받으며, 비틀거리면 떨어진다', () => {
    const { s, a, b, v } = saddle('horse'); b.pos = { x: 0, z: 2.6 }; act(s, a, { attack: true, aim: { x: 0, z: 1 } }); run(s, 0.45); expect(b.hp).toBeLessThan(b.maxHp);
    const hp = a.hp; b.act = null; hurtUnit(s, a, { damage: 40, civId: 1, by: b, from: b.pos, stagger: 0 }); expect(a.hp).toBeGreaterThan(hp - 40 * 0.56); expect(v.hp).toBeLessThan(v.maxHp - 15);
    stagger(s, a, 0.5); expect(a.vehicleId).toBeNull(); expect(v.rider).toBeNull();
  });
});
describe('말 위의 무기', () => {
  it('서서도 달리면서도 자세가 있고, 그 길이만큼만 닿으며, 말은 떠밀리지 않는다', () => {
    for (const weapon of ['blade', 'spear', 'cleaver', 'maul'] as const) for (const side of [1, -1]) {
      const { s, a, b, v } = saddle('horse'); dress(a, weapon, 2); const try1 = (d: number) => { a.act = null; a.comboUntil = 0; b.act = null; b.hp = b.maxHp; b.pos = { x: side * d, z: 0 }; b.push = { x: 0, z: 0 }; act(s, a, { attack: true, aim: { x: side, z: 0 } }); step(s, TICK); act(s, a, { aim: { x: side, z: 0 } }); const swing = a.act!; let long = 0; for (let i = 0; i < 30 && a.act; i++) { long = Math.max(long, swingPose(a, s.time)!.length); step(s, TICK); } expect((swing as { kind: string }).kind).toBe('swing'); return { hit: b.hp < b.maxHp, long }; };
      const near = try1(2); expect(near.hit, weapon).toBe(true); expect(near.long).toBeCloseTo(WEAPONS[weapon].reach + 0.4, 1); expect(try1(near.long + BODY.radius + 0.2).hit, weapon).toBe(false); expect(v.pos).toEqual({ x: 0, z: 0 });
    }
  });
  it('달리며 지나치는 적을 옆으로 벤다', () => {
    const { s, a, b } = saddle('horse', { x: 0, z: -14 }); dress(a, 'cleaver', 2); b.pos = { x: 2, z: 0 }; act(s, a, { dir: { x: 0, z: 1 }, sprint: true }); let hit = 0;
    for (let i = 0; i < 70; i++) { if (a.pos.z > -4.5) act(s, a, { dir: { x: 0, z: 1 }, sprint: true, attack: true, aim: { x: 1, z: 0 } }); step(s, TICK); if (!hit && b.hp < b.maxHp) hit = dist(a.pos, b.pos); }
    expect(hit).toBeGreaterThan(0); expect(hit).toBeLessThan(WEAPONS.cleaver.reach + 0.4 + BODY.radius + 0.6); expect(a.pos.z).toBeGreaterThan(6);
  });
});
describe('짐수레', () => {
  it('곁에서 캔 것을 싣고, 곳간 앞에서 모두 맡긴다', () => {
    const s = arena(), u = hero(s), h = hall(s).pos; u.pos = { x: h.x, z: h.z - 20 }; const v = makeVehicle(s, 0, 'cart', { x: u.pos.x + 2.5, z: u.pos.z });
    s.nodes = [{ id: 900, kind: 'wood', pos: { x: u.pos.x - 1.5, z: u.pos.z }, amount: 500, max: 500 }]; act(s, u, { work: true }); run(s, 25);
    expect(loadOf(v)).toBeGreaterThan(40); expect(u.carry?.amount ?? 0).toBeLessThan(10);
    act(s, u, {}); step(s, TICK); const wood = s.civs[0].stock.wood; run(s, 0.1); const load = loadOf(v); expect(ride(s, u)).toBeNull(); act(s, u, { dir: { x: 0, z: 1 } }); run(s, 6); act(s, u, {}); run(s, 1);
    // 우리 땅의 나무가 저절로 조금 모이므로 하나 안쪽의 차이는 둔다.
    expect(loadOf(v)).toBe(0); expect(s.civs[0].stock.wood).toBeGreaterThanOrEqual(wood + load - 1e-6); expect(s.civs[0].stock.wood).toBeLessThan(wood + load + 0.5);
  });
  it('200을 넘겨 싣지 않고, 무거우면 느리며, 부서지면 절반을 빼앗긴다', () => {
    const { s, a, b, v } = saddle('cart'); act(s, a, { dir: { x: 0, z: 1 } }); run(s, 3); const fast = v.speed; v.load = { stone: 195 }; run(s, 2); expect(v.speed).toBeLessThan(fast * 0.75);
    a.carry = { kind: 'stone', amount: 20 }; step(s, TICK); expect(loadOf(v)).toBe(200); expect(a.carry?.amount).toBeCloseTo(15);
    const stone = s.civs[1].stock.stone; hurtVehicle(s, v, 9999, 1, b); expect(s.vehicles).toHaveLength(0); expect(s.civs[1].stock.stone).toBe(stone + 100); expect(a.vehicleId).toBeNull(); expect(a.act?.kind).toBe('stagger');
  });
});
describe('충차', () => {
  it('성벽과 성문을 들이받고, 탄 사람은 화살과 칼에서 안전하다', () => {
    const { s, a, b, v } = war('ram'), wall = done(s, 1, 'gate', { x: 0, z: 6 }); act(s, a, { dir: { x: 0, z: 1 } }); run(s, 5); expect(ramTarget(lookup(s), v)?.id).toBe(wall.id);
    act(s, a, { attack: true }); run(s, 0.3); expect(wall.hp).toBe(wall.maxHp); expect(v.strikeAt).toBeDefined(); run(s, 0.5); expect(wall.maxHp - wall.hp).toBeCloseTo(VEHICLES.ram.damage); expect(v.strikeAt).toBeUndefined();
    run(s, 12); expect(s.buildings.includes(wall)).toBe(false);
    const hp = a.hp; hurtUnit(s, a, { damage: 50, civId: 1, by: b, from: b.pos }); expect(a.hp).toBe(hp); expect(v.hp).toBeLessThan(v.maxHp);
  });
  it.each([[1, true], [-1, false]])('평화 때 주인의 땅에 선 성벽은 다치지 않고, 땅 밖에 선 성벽은 다친다 (땅 %i)', (owner, safe) => { const { s, a } = war('ram'); s.siege.phase = 'peace'; s.siege.until = 1e9; const wall = done(s, 1, 'wall', { x: 0, z: 4 }); s.tiles[tileIndex(wall.pos)] = owner; act(s, a, { dir: { x: 0, z: 1 } }); run(s, 3); act(s, a, { attack: true }); run(s, 2); expect(wall.hp === wall.maxHp).toBe(safe); });
});
describe('투석기', () => {
  const throwAt = (hold: number, prepare?: (s: GameState, at: Vec2) => void) => {
    const f = war('catapult'), { s, a, v } = f; const spot = engineSpot(v, Math.min(1, hold / 2.2)).at; prepare?.(s, spot); act(s, a, { attack: true, aim: { x: 0, z: 1 } }); run(s, hold); act(s, a, { aim: { x: 0, z: 1 } }); run(s, 0.5); return { ...f, spot };
  };
  it('오래 당길수록 멀리 던지고, 떨어질 자리를 미리 알린다', () => {
    const near = throwAt(0.5), far = throwAt(2); expect(near.s.shots[0].kind).toBe('boulder'); expect(far.s.dangers[0].at.z).toBeGreaterThan(near.s.dangers[0].at.z + 15); expect(dist(far.s.dangers[0].at, far.spot)).toBeLessThan(1);
  });
  it('건물을 크게 부수고 뭉친 적도 다친다', () => {
    let b!: ReturnType<typeof done>; const { s, spot } = throwAt(1.5, (st, at) => { b = done(st, 1, 'house', at); }); const u = makeUnit(s, 1, 'bulwark', { x: spot.x + 3, z: spot.z }); u.act = { kind: 'stagger', skill: null, step: 0, at: 0, hitAt: 0, until: 1e9, dir: { x: 0, z: 1 }, done: true, hit: [] };
    run(s, 3); expect(b.maxHp - b.hp).toBeGreaterThan(VEHICLES.catapult.damage * 0.9); expect(u.hp).toBeLessThan(u.maxHp);
  });
  it('노리는 쪽으로 천천히 돌고, 다시 던지려면 기다려야 한다', () => {
    const { s, a, v } = war('catapult'); act(s, a, { attack: true, aim: { x: 1, z: 0 } }); run(s, 1); expect(v.facing).toBeCloseTo(VEHICLES.catapult.turn, 1); act(s, a, {}); run(s, 0.5); act(s, a, { attack: true }); run(s, 1); expect(a.draw).toBe(0); expect(v.cooldown).toBeGreaterThan(3);
  });
});
describe('탈것과 영토의 법', () => {
  it('평화 때 주인 땅에 세워 둔 탈것은 안전하고, 공방전에는 부서진다', () => {
    const s = arena(), h = hall(s, 1).pos, v = makeVehicle(s, 1, 'horse', { x: h.x + 8, z: h.z }); hurtVehicle(s, v, 50, 0, null); expect(v.hp).toBe(v.maxHp);
    v.pos = { x: 0, z: 0 }; hurtVehicle(s, v, 50, 0, null); expect(v.hp).toBe(v.maxHp - 50); v.pos = { x: h.x + 8, z: h.z }; startSiege(s); hurtVehicle(s, v, 500, 0, null); expect(s.vehicles).toHaveLength(0);
  });
  it('빈 탈것도 무기와 화살에 다치고, 만든 곳 곁에서 낫는다', () => {
    const { s, b, v, a } = saddle('horse'); ride(s, a); a.pos = { x: -30, z: 0 }; b.pos = { x: 0, z: 3 }; act(s, b, { attack: true, aim: { x: 0, z: -1 } }); run(s, 0.5); act(s, b, {}); expect(v.hp).toBeLessThan(v.maxHp);
    const hp = v.hp; b.pos = { x: 40, z: 0 }; done(s, 0, 'stable', { x: 0, z: -7 }); run(s, 8); expect(v.hp).toBeGreaterThan(hp);
  });
  it('쓰러지면 탈것에서 떨어지고, 몰다가 저장했다 불러와도 같다', () => {
    const { s, a, b, v } = saddle('horse'); act(s, a, { dir: { x: 0.6, z: 1 }, sprint: true }); run(s, 1); const c: GameState = JSON.parse(JSON.stringify(s)); expect(c).toEqual(s); run(s, 1); run(c, 1); expect(c).toEqual(s);
    hurtUnit(s, a, { damage: 9999, civId: 1, by: b, from: b.pos }); expect(a.activity).toBe('down'); expect(v.rider).toBeNull(); expect(a.vehicleId).toBeNull();
  });
});
