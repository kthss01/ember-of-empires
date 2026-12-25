import { describe, expect, it } from 'vitest';
import { hurtUnit, inArc, inLine, poiseOf, stagger, startSwing, swingPose, type Blow } from '../src/sim/combat';
import { COMBAT, HERO, TICK } from '../src/sim/config';
import { NPCS, WEAPONS } from '../src/sim/items';
import { applyCommand, step } from '../src/sim/step';
import type { GameState, HeroInput, Unit, Vec2, WeaponKind } from '../src/sim/types';
import { makeUnit } from '../src/sim/world';
import { dress, field } from './combat-duel';
import { done, input, run, startSiege } from './helpers';

const act = (s: GameState, u: Unit, over: Partial<HeroInput>) => applyCommand(s, { type: 'heroInput', unitId: u.id, input: input(over) });
const at = (deg: number, d: number): Vec2 => ({ x: Math.sin((deg * Math.PI) / 180) * d, z: Math.cos((deg * Math.PI) / 180) * d });
const kinds = (s: GameState, id: number) => s.hits.filter(h => h.by === id).map(h => h.kind);
/** 가운데 선 사람이 정면(+z)으로 한 번 휘두른다. 적은 where에 가만히 서 있다. */
function swing(w: WeaponKind, where: Vec2, step0 = 0): { hit: boolean; foe: Unit; me: Unit; s: GameState } {
  const { s, a, b } = field(3);
  dress(a, w, 1); dress(b, 'blade', 1);
  a.pos = { x: 0, z: 0 }; b.pos = { ...where };
  a.combo = step0; a.comboUntil = 99;
  act(s, a, { attack: true, aim: { x: 0, z: 1 } }); step(s, TICK); act(s, a, { aim: { x: 0, z: 1 } });
  const hp = b.hp; run(s, 0.8);
  return { hit: b.hp < hp, foe: b, me: a, s };
}

describe('무기가 지나간 자리', () => {
  it('검은 옆까지 베지만 길이 밖과 등 뒤는 맞지 않는다', () => {
    expect(swing('blade', at(0, 2.2)).hit).toBe(true);
    expect(swing('blade', at(45, 2.2)).hit).toBe(true);
    expect(swing('blade', at(0, 3.9)).hit).toBe(false);
    expect(swing('blade', at(120, 2)).hit).toBe(false);
  });
  it('창은 멀리 닿지만 옆은 비고, 파고든 적에게는 덜 아프다', () => {
    expect(swing('spear', at(0, 3.8)).hit).toBe(true);
    expect(swing('spear', at(45, 2.2)).hit).toBe(false);
    const far = swing('spear', at(0, 3)).foe, near = swing('spear', at(0, 0.95)).foe;
    expect((near.maxHp - near.hp) / (far.maxHp - far.hp)).toBeCloseTo(0.7, 1);
  });
  it('싸움도끼는 넓게 휘둘러 양옆을 함께 벤다', () => {
    expect(swing('cleaver', at(55, 2.2)).hit).toBe(true);
    expect(swing('cleaver', at(-55, 2.2)).hit).toBe(true);
    expect(swing('blade', at(55, 2.2)).hit).toBe(false);
  });
  it('큰메는 한참 치켜들었다가 때리고, 두 번째는 앞을 내려찍는다', () => {
    const { s, a, b } = field(3);
    dress(a, 'maul', 1); a.pos = { x: 0, z: 0 }; b.pos = at(0, 2);
    act(s, a, { attack: true, aim: { x: 0, z: 1 } });
    run(s, 0.3); expect(b.hp).toBe(b.maxHp);
    run(s, 0.3); expect(b.hp).toBeLessThan(b.maxHp);
    expect(swing('maul', at(0, 3), 1).hit).toBe(true);
    expect(swing('maul', at(60, 2.8), 1).hit).toBe(false);
  });
  it('궤적은 시간에 따라 움직여 먼저 지나간 쪽이 먼저 맞는다', () => {
    const { s, a, b } = field(3);
    dress(a, 'cleaver', 1); a.pos = { x: 0, z: 0 }; b.pos = at(-60, 2.3);
    const c = makeUnit(s, 1, 'raider', at(60, 2.3)); c.act = { kind: 'stagger', skill: null, step: 0, at: 0, hitAt: 0, until: 9, dir: { x: 0, z: 1 }, done: true, hit: [] };
    act(s, a, { attack: true, aim: { x: 0, z: 1 } });
    for (let i = 0; i < 20 && b.hp === b.maxHp; i++) step(s, TICK);
    expect(b.hp).toBeLessThan(b.maxHp); expect(c.hp).toBe(c.maxHp);
    run(s, 0.2); expect(c.hp).toBeLessThan(c.maxHp);
  });
  it('여럿을 벨수록 약해지며, 한 번에 한 사람은 한 번만 맞는다', () => {
    const { s, a } = field(3);
    dress(a, 'blade', 1); a.pos = { x: 0, z: 0 };
    const three = [-30, 0, 30].map(d => makeUnit(s, 1, 'bulwark', at(d, 2)));
    for (const u of three) stagger(s, u, 5);
    act(s, a, { attack: true, aim: { x: 0, z: 1 } }); step(s, TICK); act(s, a, { aim: { x: 0, z: 1 } }); run(s, 0.6);
    const hits = s.hits.filter(h => h.by === a.id);
    expect(hits).toHaveLength(3);
    expect(hits[2].amount).toBeLessThan(hits[0].amount);
  });
  it('성벽 너머의 적은 맞지 않고, 공방전에는 성벽이 대신 다친다', () => {
    const { s, a, b } = field(3);
    s.mode = 'match'; startSiege(s); done(s, 0, 'hall', { x: -60, z: -60 }); done(s, 1, 'hall', { x: 60, z: 60 });
    dress(a, 'spear', 1); a.pos = { x: 0, z: -1.1 }; b.pos = { x: 0, z: 1.1 };
    const wall = done(s, 1, 'wall', { x: 0, z: 0 });
    act(s, a, { attack: true, aim: { x: 0, z: 1 } }); run(s, 0.55);
    expect(b.hp).toBe(b.maxHp); expect(wall.hp).toBeLessThan(wall.maxHp);
  });
  it('판정 함수: 부채꼴은 뒤쪽 경계를 넘어도 맞고, 선분은 폭만큼만 맞는다', () => {
    const o = { x: 0, z: 0 }, f = { x: 0, z: 1 };
    expect(inArc(o, f, 2.8, 3.5, 3, at(-170, 2), 0.1)).toBe(true);
    expect(inArc(o, f, -0.5, 0.5, 3, at(170, 2), 0.1)).toBe(false);
    expect(inLine(o, f, 3, 0.1, { x: 0.5, z: 2 }, 0.45)).toBe(true);
    expect(inLine(o, f, 3, 0.1, { x: 0.7, z: 2 }, 0.45)).toBe(false);
  });
  it('화면이 쓸 무기 자세를 규칙과 같은 값으로 알려 준다', () => {
    const { s, a } = field(3); dress(a, 'blade', 1);
    act(s, a, { attack: true, aim: { x: 0, z: 1 } }); step(s, TICK);
    expect(swingPose(a, a.act!.at)).toMatchObject({ phase: 'windup', p: 0, shape: 'arc' });
    const mid = swingPose(a, a.act!.hitAt + WEAPONS.blade.active / 2)!;
    expect(mid.phase).toBe('active'); expect(mid.angle).toBeCloseTo(0); expect(mid.length).toBeCloseTo(WEAPONS.blade.reach);
  });
});

describe('이어 치기와 끊기', () => {
  it('누르고 있으면 순서대로 이어지고 마지막이 가장 아프다', () => {
    const { s, a, b } = field(3); dress(a, 'blade', 1); a.pos = { x: 0, z: 0 };
    const steps: number[] = [];
    act(s, a, { attack: true, aim: { x: 0, z: 1 } });
    for (let i = 0; i < 52; i++) { step(s, TICK); b.pos = { x: 0, z: 40 }; if (a.act && a.act.at === s.time) steps.push(a.act.step); }
    expect(steps.slice(0, 4)).toEqual([0, 1, 2, 0]);
  });
  it('짧게 눌렀다 떼도 놓치지 않고, 끝나기 직전에 누른 것은 이어진다', () => {
    const { s, a } = field(3); dress(a, 'blade', 1);
    act(s, a, { attack: true }); act(s, a, {}); step(s, TICK);
    expect(a.act?.kind).toBe('swing');
    const first = a.act!;
    run(s, 0.35); act(s, a, { attack: true }); act(s, a, {}); run(s, 0.3);
    expect(a.act).not.toBe(first); expect(a.act?.step).toBe(1);
    run(s, 2); expect(a.act).toBeNull();
  });
  it('휘두르다가 회피로 끊으면 때리지 않는다', () => {
    const { s, a, b } = field(3); dress(a, 'maul', 1); a.pos = { x: 0, z: 0 }; b.pos = at(0, 2);
    act(s, a, { attack: true, aim: { x: 0, z: 1 } }); run(s, 0.2); act(s, a, {});
    expect(applyCommand(s, { type: 'dodge', unitId: a.id, dir: { x: 0, z: -1 } })).toBeNull();
    run(s, 0.6);
    expect(b.hp).toBe(b.maxHp); expect(a.pos.z).toBeLessThan(-3);
  });
  it('구르거나 밀려나도 성벽을 뚫지 않는다', () => {
    const { s, a } = field(3); a.pos = { x: 0, z: -2 };
    done(s, 1, 'wall', { x: 0, z: 0 });
    applyCommand(s, { type: 'dodge', unitId: a.id, dir: { x: 0, z: 1 } }); run(s, 0.6);
    a.push = { x: 0, z: 30 }; run(s, 1);
    expect(a.pos.z).toBeLessThan(-0.9);
  });
});

describe('막기, 튕겨내기, 피하기, 비틀거림', () => {
  const pair = () => { const f = field(3); dress(f.a, 'blade', 1); dress(f.b, 'blade', 1); f.a.pos = { x: 0, z: 0 }; f.b.pos = { x: 0, z: 2 }; f.b.facing = Math.PI; step(f.s, TICK); f.a.hp = f.a.maxHp; f.b.hp = f.b.maxHp; return f; };
  const blow = (a: Unit, over: Partial<Blow> = {}): Blow => ({ damage: 20, civId: a.civId, by: a, from: a.pos, stagger: 1, ...over });
  const guard = (s: GameState, b: Unit, ago: number) => { b.blocking = true; b.blockAt = s.time - ago; };
  it('막으면 조금만 다치고 기력이 준다. 뒤에서 오는 것은 못 막는다', () => {
    const { s, a, b } = pair(); guard(s, b, 1);
    expect(hurtUnit(s, b, blow(a))).toBe('block');
    expect(b.maxHp - b.hp).toBeLessThan(4); expect(b.stamina).toBeLessThan(HERO.stamina);
    b.facing = 0;
    expect(hurtUnit(s, b, blow(a))).toBe('hit');
  });
  it('막기를 들자마자 맞으면 튕겨내고 때린 쪽이 비틀거린다', () => {
    const { s, a, b } = pair();
    act(s, a, { attack: true, aim: { x: 0, z: 1 } }); run(s, 0.15);
    act(s, b, { block: true, aim: { x: 0, z: -1 } }); run(s, 0.25);
    expect(kinds(s, a.id)).toContain('parry');
    expect(b.hp).toBe(b.maxHp); expect(a.act?.kind).toBe('stagger');
  });
  it('날아온 것을 튕겨내면 쏜 사람은 멀쩡하다', () => {
    const { s, a, b } = pair(); guard(s, b, 0.1);
    expect(hurtUnit(s, b, blow(a, { shot: true }))).toBe('parry');
    expect(a.act).toBeNull();
  });
  it('기력이 바닥나면 막기가 깨져 비틀거린다', () => {
    const { s, a, b } = pair(); guard(s, b, 1); b.stamina = 8;
    expect(hurtUnit(s, b, blow(a))).toBe('break');
    expect(b.act?.kind).toBe('stagger'); expect(b.blocking).toBe(false); expect(b.act!.until - s.time).toBeCloseTo(COMBAT.stagger.broken);
  });
  it('마구 눌러 튕겨내려 하면 기력이 준다', () => {
    const { s, b } = pair();
    for (let i = 0; i < 10; i++) { act(s, b, { block: true }); step(s, TICK); act(s, b, {}); step(s, TICK); }
    expect(b.stamina).toBeLessThan(75);
  });
  it('구르는 동안에는 맞지 않지만, 다 구르고 나면 맞는다', () => {
    const { s, a, b } = pair();
    applyCommand(s, { type: 'dodge', unitId: b.id, dir: { x: 1, z: 0 } }); run(s, 0.15);
    expect(hurtUnit(s, b, blow(a))).toBe('dodge'); expect(b.hp).toBe(b.maxHp);
    run(s, 0.25);
    expect(hurtUnit(s, b, blow(a))).toBe('hit');
  });
  it('뒤에서 때리면 더 아프고, 이리 송곳니가 있으면 더하다', () => {
    const { s, a, b } = pair(); a.bot = null; s.rng = 1;
    const cut = (facing: number, fang = false) => { b.hp = b.maxHp; b.poise = 0; b.act = null; b.facing = facing; a.gear.charm = fang ? { item: 'fang', plus: 0, grade: 0 } : null; hurtUnit(s, b, { ...blow(a), stagger: 0 }); return b.maxHp - b.hp; };
    const front = cut(Math.PI);
    expect(cut(0) / front).toBeCloseTo(COMBAT.back, 1); expect(cut(0, true) / front).toBeCloseTo(COMBAT.fangBack, 1);
    expect(s.hits.at(-1)!.kind).toBe('crit');
  });
  it('흔들림이 쌓이면 비틀거리고, 곧바로 다시 비틀거리지는 않는다', () => {
    const { s, a, b } = pair(), need = Math.ceil(poiseOf(b) / COMBAT.poise.per);
    for (let i = 0; i < need - 1; i++) hurtUnit(s, b, blow(a, { damage: 1 }));
    expect(b.act).toBeNull();
    hurtUnit(s, b, blow(a, { damage: 1 })); expect(b.act?.kind).toBe('stagger');
    b.act = null; for (let i = 0; i < 6; i++) hurtUnit(s, b, blow(a, { damage: 1 }));
    expect(b.act).toBeNull();
  });
  it('흔들림은 가만히 두면 가라앉고, 맞으면 밀려난다', () => {
    const { s, a, b } = pair(), z = b.pos.z;
    hurtUnit(s, b, blow(a, { push: 6 })); const p = b.poise; run(s, 1);
    expect(b.poise).toBeLessThan(p); expect(b.pos.z).toBeGreaterThan(z + 0.5); expect(b.push).toEqual({ x: 0, z: 0 });
  });
  it('큰메를 치켜든 동안에는 웬만해서 끊기지 않는다', () => {
    const { s, a, b } = pair(); dress(b, 'maul', 1);
    act(s, b, { attack: true, aim: { x: 0, z: -1 } }); run(s, 0.1);
    for (let i = 0; i < 3; i++) hurtUnit(s, b, blow(a, { damage: 1 }));
    expect(b.act?.kind).toBe('swing');
  });
  it('쓰러지면 기록이 남고 불씨 호리병은 때린 만큼 채운다', () => {
    const { s, a, b } = pair(); a.gear.charm = { item: 'ember', plus: 0, grade: 0 }; a.hp = 50;
    hurtUnit(s, b, blow(a, { damage: 9999 }));
    expect(b.activity).toBe('down'); expect(kinds(s, a.id)).toContain('kill'); expect(a.hp).toBeGreaterThan(50); expect(a.kills).toBe(1);
  });
  it('쓰러졌다는 소식에 누가 누구에게 쓰러졌는지 담긴다', () => {
    const { s, a, b } = field(); b.bot = null; hurtUnit(s, b, blow(a, { damage: 999 }));
    expect(s.events.find(e => e.fall)).toMatchObject({ civId: b.civId, fall: { who: b.id, civId: a.civId, by: a.id } });
    const t = field(); t.b.bot = null; hurtUnit(t.s, t.b, { ...blow(t.a, { damage: 999 }), by: null });
    expect(t.s.events.find(e => e.fall)!.fall).toEqual({ who: t.b.id, civId: t.a.civId }); // 건물이나 덫에 쓰러지면 사람은 없다.
  });
  it('물약은 다 마셔야 듣고, 비틀거리면 남는다', () => {
    const { s, a } = pair(); a.potions = 2; a.hp = 20;
    expect(applyCommand(s, { type: 'drink', unitId: a.id })).toBeNull(); run(s, 0.3); stagger(s, a, 0.3); run(s, 1);
    expect(a.potions).toBe(2);
    applyCommand(s, { type: 'drink', unitId: a.id }); run(s, 1);
    expect(a.potions).toBe(1); expect(a.hp).toBeGreaterThan(20 + a.maxHp * HERO.potionHeal - 1);
  });
});

describe('되풀이와 저장', () => {
  it('여럿이 뒤엉켜 싸워도 같은 결과이고, 싸움 도중에 저장했다 불러와도 같다', () => {
    const make = () => {
      const { s, a, b } = field(11); dress(a, 'bow', 1); dress(b, 'cleaver', 1);
      for (let i = 0; i < 12; i++) for (const c of [0, 1]) makeUnit(s, c, (['pikeman', 'archer', 'bulwark', 'slinger'] as const)[i % 4], { x: i - 6, z: c ? 8 : -8 });
      done(s, 1, 'tower', { x: 12, z: 12 }); done(s, 0, 'slingtower', { x: -12, z: -12 }); done(s, 0, 'trap', { x: 0, z: 0 });
      return s;
    };
    const play = (s: GameState, from: number, to: number) => { for (let i = from; i < to; i++) { const [a, b] = s.units.filter(u => u.kind === 'hero'); if (i % 7 === 0) act(s, a, { attack: i % 28 < 21 }); if (i % 11 === 0) act(s, b, { attack: true, dir: { x: 0, z: -1 } }); if (i % 60 === 0) applyCommand(s, { type: 'skill', unitId: a.id, slot: 0 }); step(s, TICK); } };
    const a = make(), b = make(); play(a, 0, 300); play(b, 0, 130);
    const c: GameState = JSON.parse(JSON.stringify(b)); expect(c).toEqual(b);
    play(c, 130, 300); expect(c).toEqual(a);
    expect(a.units.some(u => u.hp < u.maxHp)).toBe(true);
  });
  it('NPC의 무기도 같은 궤적을 쓴다', () => {
    const { s, a } = field(3); a.pos = { x: 0, z: 0 };
    const x = makeUnit(s, 1, 'raider', { x: 0, z: 2 }); expect(startSwing(s, x, { x: 0, z: -1 })).toBe(true); run(s, NPCS.raider.windup + 0.4);
    expect(a.hp).toBeLessThan(a.maxHp);
  });
});
