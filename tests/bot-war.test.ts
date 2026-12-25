import { describe, expect, it } from 'vitest';
import { duel, pickTarget, storm } from '../src/sim/bot-fight';
import { SKILLS, walk, type Ctx } from '../src/sim/bot-body';
import { TICK } from '../src/sim/config';
import { lookup } from '../src/sim/lookup';
import { applyCommand, step } from '../src/sim/step';
import type { Building, Difficulty, GameState, Unit, VehicleType, WeaponKind } from '../src/sim/types';
import { dist } from '../src/sim/util';
import { makeVehicle } from '../src/sim/vehicle';
import { dress } from './combat-duel';
import { arena, done, hall, hero, input, rivalHero, startSiege } from './helpers';

/** 봇이 할 일을 시험이 정해 주는 빈 들판. 두 사람은 멀리 떨어져 있다. */
function field(level: Difficulty = 'normal'): { s: GameState; b: Unit; me: Unit } {
  const s = arena(), b = rivalHero(s), me = hero(s);
  s.difficulty = level; s.time = 100; startSiege(s, 3); s.time = 100; s.siege.until = 460;
  arm(s, b, 'blade'); arm(s, me, 'blade'); b.pos = { x: 0, z: 0 }; me.pos = { x: 40, z: 60 };
  return { s, b, me };
}
/** 무기와 갑옷을 갖추고 체력을 채운다. */
function arm(s: GameState, u: Unit, kind: WeaponKind): void { u.pos = { x: -60, z: u.civId * 9 }; dress(u, kind, 2); u.mastery.soldier = 500; if (u.bot) u.bot.thinkAt = 1e9; step(s, TICK); u.hp = u.maxHp; }
/** 봇의 솜씨로 한 가지 일만 시킨다. 봇은 명령으로만 움직인다. */
function drive(s: GameState, b: Unit, seconds: number, act: (c: Ctx) => void, each?: () => boolean | void): void {
  const skill = SKILLS[s.difficulty]; let next = 0;
  for (let i = 0; i < seconds / TICK; i++) {
    if (s.time >= next && b.activity !== 'down') {
      next = s.time + skill.tick;
      const c: Ctx = { state: s, L: lookup(s), u: b, bot: b.bot!, civ: s.civs[b.civId], skill, hall: hall(s, b.civId), out: [] };
      act(c); for (const x of c.out) applyCommand(s, x);
    }
    step(s, TICK); if (each?.()) return;
  }
}
const own = (s: GameState, b: Unit, type: VehicleType, x: number, z: number) => makeVehicle(s, b.civId, type, { x, z });

describe('말', () => {
  it('먼 길은 말을 타고 가고, 닿으면 내린다', () => {
    const { s, b } = field(); own(s, b, 'horse', 2.5, 0); b.pos = { x: -40, z: 0 }; s.vehicles[0].pos = { x: -38, z: 1 };
    let rode = 0; const to = { x: 40, z: 5 };
    drive(s, b, 14, c => { walk(c, to, 3); }, () => { if (b.vehicleId !== null) rode += TICK; });
    expect(rode).toBeGreaterThan(4); expect(b.vehicleId).toBeNull(); expect(dist(b.pos, to)).toBeLessThan(8);
  });
  it('가까운 길에는 말을 찾지 않는다', () => {
    const { s, b } = field(); own(s, b, 'horse', 2, 0); let rode = false;
    drive(s, b, 5, c => { walk(c, { x: 12, z: 0 }, 1); }, () => { rode ||= b.vehicleId !== null; });
    expect(rode).toBe(false); expect(dist(b.pos, { x: 12, z: 0 })).toBeLessThan(2);
  });
  it('보통은 말로 들이받고, 쉬움은 내려서 싸운다', () => {
    const [normal, easy] = (['normal', 'easy'] as const).map(level => {
      const { s, b, me } = field(level); own(s, b, 'horse', 1.5, 0); applyCommand(s, { type: 'ride', unitId: b.id }); me.pos = { x: 26, z: 0 };
      let fast = false; const hp = me.hp;
      drive(s, b, 5, c => duel(c, me), () => { const v = s.vehicles[0]; fast ||= b.vehicleId !== null && v.speed > 6.5 && me.hp < hp; });
      return { fast, off: b.vehicleId === null };
    });
    expect(normal.fast).toBe(true); expect(easy.fast).toBe(false); expect(easy.off).toBe(true);
  });
  it('창 든 사람은 달려드는 말 앞에서 창을 버틴다', () => {
    let braced = 0;
    for (let k = 0; k < 10; k++) {
      const { s, b, me } = field(); s.rng = 1000 + k * 77; arm(s, b, 'spear'); b.pos = { x: 0, z: 0 }; me.pos = { x: 24, z: 0 };
      const v = makeVehicle(s, me.civId, 'horse', { x: 24, z: 1.5 }, -Math.PI / 2); applyCommand(s, { type: 'ride', unitId: me.id });
      const hp = v.hp; let held = false;
      drive(s, b, 3, c => { applyCommand(s, { type: 'heroInput', unitId: me.id, input: input({ dir: { x: b.pos.x - v.pos.x, z: b.pos.z - v.pos.z }, sprint: true }) }); duel(c, me); }, () => { held ||= b.blocking && v.speed > 6; });
      if (held && v.hp < hp) braced++;
    }
    expect(braced).toBeGreaterThanOrEqual(2);
  });
});

describe('투석기', () => {
  const siege = (level: Difficulty): { left: number; shots: number; near: number; house: Building } => {
    const { s, b } = field(level); s.civs[b.civId].techs.push('siegecraft');
    const house = done(s, 0, 'house', { x: 50, z: 0 }), max = (house.hp = house.maxHp = 3000); own(s, b, 'catapult', 2.8, 0); let near = 99;
    drive(s, b, 60, c => storm(c, house), () => { if (b.vehicleId !== null) near = Math.min(near, dist(b.pos, house.pos)); return !s.buildings.includes(house); });
    return { left: s.buildings.includes(house) ? house.hp / max : 0, shots: b.bot!.tally?.hurled ?? 0, near, house };
  };
  it('사거리에 세우고 던져 건물을 부순다. 쉬움은 더 다가가고 덜 맞힌다', () => {
    const n = siege('normal'), e = siege('easy');
    expect(n.shots).toBeGreaterThan(2); expect(e.shots).toBeGreaterThan(1);
    expect(n.left).toBeLessThan(0.75); expect(e.left).toBeGreaterThanOrEqual(n.left);
    expect(n.near).toBeGreaterThan(28); expect(e.near).toBeLessThan(n.near);
  });
  it('짐을 들고 있으면 먼저 맡기고 탄다', () => {
    const { s, b } = field(), h = hall(s, b.civId); s.units = s.units.filter(u => u === b); b.bot!.aim = 'conquest'; s.civs[b.civId].techs.push('siegecraft');
    b.pos = { x: h.pos.x - 6, z: h.pos.z + 6 }; own(s, b, 'catapult', b.pos.x - 3, b.pos.z + 3); b.carry = { kind: 'wood', amount: 12 }; b.bot!.thinkAt = 0;
    let rode = false; for (let i = 0; i < 25 / TICK && !rode; i++) { step(s, TICK); rode = b.vehicleId !== null; }
    expect(rode).toBe(true); expect(b.carry).toBeNull();
  });
  it('정복을 노리면 세 번째 공방전부터 화톳마루로 곧장 간다', () => {
    const { s, b } = field(), aim = (round: number, engine: boolean) => {
      s.siege.round = round; s.vehicles = []; if (engine) own(s, b, 'catapult', 2.8, 0);
      const c: Ctx = { state: s, L: lookup(s), u: b, bot: b.bot!, civ: s.civs[b.civId], skill: SKILLS.normal, hall: hall(s, b.civId), out: [] };
      return pickTarget(c)?.type;
    };
    s.units = s.units.filter(u => u === b); b.bot!.aim = 'conquest'; done(s, 0, 'outpost', { x: 12, z: 0 }); b.pos = { x: 0, z: 0 };
    expect(aim(3, true)).toBe('hall');
  });
});

describe('무기마다 다른 싸움', () => {
  /** 봇끼리 붙여 손놀림을 센다. */
  const spar = (kind: WeaponKind, level: Difficulty = 'normal') => {
    const n = { block: 0, aim: 0, act: 0, roll: 0, skill: 0, gap: 0, t: 0 };
    for (let k = 0; k < 10; k++) {
      const { s, b, me } = field(level); s.rng = 500 + k * 991; arm(s, b, kind); b.pos = { x: 0, z: 0 }; me.pos = { x: 15, z: 0 }; let last = -1;
      const foe = me; foe.bot = { ...b.bot!, thinkAt: 1e9 };
      drive(s, b, 14, c => {
        duel(c, foe);
        if (foe.activity !== 'down') { const o: Ctx = { ...c, u: foe, bot: foe.bot!, civ: s.civs[0], hall: hall(s, 0), out: [] }; duel(o, b); for (const x of o.out) applyCommand(s, x); }
      }, () => {
        if (b.activity === 'down' || foe.activity === 'down') return true;
        n.t += TICK; n.gap += dist(b.pos, foe.pos) * TICK; if (b.blocking) n.block += TICK; if (b.hero!.aiming) n.aim += TICK;
        if (b.act && b.act.at !== last) { last = b.act.at; if (b.act.kind === 'swing') n.act++; else if (b.act.kind === 'dodge') n.roll++; else if (b.act.kind === 'skill') n.skill++; }
        return false;
      });
    }
    return n;
  };
  it('칼은 때리고, 막고, 구르고, 스킬을 섞어 쓴다', () => {
    const n = spar('blade');
    expect(n.act).toBeGreaterThan(10); expect(n.block / n.t).toBeGreaterThan(0.03); expect(n.block / n.t).toBeLessThan(0.4); expect(n.roll).toBeGreaterThan(0); expect(n.skill).toBeGreaterThan(2);
  });
  it('활은 겨누고 쏘며 칼보다 멀리서 싸운다', () => {
    const bow = spar('bow'), blade = spar('blade');
    expect(bow.aim / bow.t).toBeGreaterThan(0.08); expect(blade.aim).toBe(0); expect(bow.gap / bow.t).toBeGreaterThan(blade.gap / blade.t + 1.2);
  });
});
