import { describe, expect, it } from 'vitest';
import { duel, storm } from '../src/sim/bot-fight';
import { SKILLS, type Ctx } from '../src/sim/bot-body';
import { TICK } from '../src/sim/config';
import { lookup } from '../src/sim/lookup';
import { applyCommand, step } from '../src/sim/step';
import type { Difficulty, GameState, Unit, VehicleType, WeaponKind } from '../src/sim/types';
import { dist } from '../src/sim/util';
import { makeVehicle } from '../src/sim/vehicle';
import { dress } from './combat-duel';
import { arena, done, hall, hero, rich, rivalHero, startSiege } from './helpers';

// AI가 대포와 탱크를 몰고, 적의 탱크를 막는다.

function field(level: Difficulty, tier: 1 | 2 | 3 | 4 | 5 = 4): { s: GameState; b: Unit; me: Unit } {
  const s = arena(), b = rivalHero(s), me = hero(s); s.nodes = []; s.difficulty = level; s.time = 100; startSiege(s, 3); s.time = 100; s.siege.until = 460;
  for (const [u, x] of [[b, 0], [me, 40]] as const) { arm(s, u, 'blade', tier); u.pos = { x, z: x * 1.5 }; }
  for (const c of [0, 1]) { if (c === 0) rich(s); s.civs[c].stock.fuel = 500; }
  return { s, b, me };
}
function arm(s: GameState, u: Unit, kind: WeaponKind, tier: 1 | 2 | 3 | 4 | 5): void { u.pos = { x: -60, z: u.civId * 9 }; dress(u, kind, tier); u.mastery.soldier = 500; if (u.bot) u.bot.thinkAt = 1e9; step(s, TICK); u.hp = u.maxHp; }
function drive(s: GameState, us: Unit[], seconds: number, act: (c: Ctx) => void, each?: () => boolean | void): number {
  const skill = SKILLS[s.difficulty], from = s.time; let next = 0;
  while (s.time - from < seconds) {
    if (s.time >= next) {
      next = s.time + skill.tick;
      for (const u of us) if (u.activity !== 'down') { const c: Ctx = { state: s, L: lookup(s), u, bot: u.bot!, civ: s.civs[u.civId], skill, hall: hall(s, u.civId), out: [] }; act(c); for (const x of c.out) applyCommand(s, x); }
    }
    step(s, TICK); if (each?.()) break;
  }
  return s.time - from;
}

describe('포로 건물 허물기', () => {
  const raze = (type: VehicleType, level: Difficulty) => {
    const { s, b } = field(level), post = done(s, 0, 'outpost', { x: 60, z: 0 }), v = makeVehicle(s, b.civId, type, { x: 3, z: 0 }); let near = 99;
    const took = drive(s, [b], 90, c => storm(c, post), () => { if (b.vehicleId !== null) near = Math.min(near, dist(v.pos, post.pos)); return !s.buildings.includes(post); });
    return { fell: !s.buildings.includes(post), took, near };
  };
  it.each(['tank', 'cannon'] as const)('%s: 멀리서 봉화대를 무너뜨린다', type => {
    const n = raze(type, 'normal'); expect(n.fell).toBe(true); expect(n.near).toBeGreaterThan(20);
    if (type === 'tank') { const e = raze(type, 'easy'); expect(e.near).toBeLessThan(n.near); }
  });
});

it('먼 길은 대포를 말에 걸어 끌고 가서 떼고 쏜다', () => {
  const { s, b } = field('normal'), post = done(s, 0, 'outpost', { x: 80, z: 0 }), v = makeVehicle(s, b.civId, 'cannon', { x: -80, z: 0 }), h = makeVehicle(s, b.civId, 'horse', { x: -84, z: 8 }); b.pos = { x: -80, z: 5 }; let towed = 0;
  const took = drive(s, [b], 90, c => storm(c, post), () => { if (h.tow === v.id) towed += TICK; return !s.buildings.includes(post); });
  expect(towed).toBeGreaterThan(5); expect(s.buildings.includes(post)).toBe(false); expect(took).toBeLessThan(75);
});

describe('탱크 막기', () => {
  /** 보병 셋이 혼자 온 탱크 하나와 싸운다. 탱크도 AI가 몬다. */
  const hunt = (kind: WeaponKind, bombs: number, tier: 1 | 2 | 3 | 4 | 5, n = 3) => {
    const { s, b, me } = field('normal', tier), v = makeVehicle(s, 0, 'tank', { x: 40, z: 0 }); me.pos = { x: 40, z: 3 }; applyCommand(s, { type: 'ride', unitId: me.id });
    arm(s, b, kind, tier); const us = [b];
    for (let i = 1; i < n; i++) { const u = structuredClone(b); u.id = s.nextId++; s.units.push(u); us.push(u); }
    us.forEach((u, i) => { u.pos = { x: 14, z: (i - 1) * 7 }; u.bombs = bombs; u.bot!.side = i % 2 ? 1 : -1; });
    me.bot = structuredClone(b.bot!);
    const took = drive(s, [...us, me], 90, c => { if (c.u === me) storm(c, hall(s, 1)); else duel(c, me); }, () => !s.vehicles.includes(v) || us.every(u => u.activity === 'down'));
    return { broke: !s.vehicles.includes(v), took, hp: v.hp, left: us.filter(u => u.activity !== 'down').length };
  };
  it('수류탄을 든 셋은 탱크 하나를 1분 안에 잡는다', () => { const r = hunt('blade', 2, 4); expect(r.broke).toBe(true); expect(r.took).toBeLessThan(60); });
  it('혼자서는 잡지 못한다', () => { const r = hunt('cleaver', 2, 4, 1); expect(r.broke).toBe(false); });
});
