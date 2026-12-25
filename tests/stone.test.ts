import { describe, expect, it } from 'vitest';
import { BELT } from '../src/sim/bag';
import { COMBAT, TICK } from '../src/sim/config';
import { ITEMS } from '../src/sim/items';
import { STONE, pitchFor, EYE } from '../src/sim/shots';
import { applyCommand, step } from '../src/sim/step';
import type { GameState, HeroInput, Unit, UnitKind } from '../src/sim/types';
import { pressed, unpress, type Frame } from '../src/net/protocol';
import { readCommand, readMessage } from '../src/net/guard';
import { Predictor } from '../src/net/predict';
import { Lens } from '../src/net/view';
import { Room } from '../server/room';
import { makeNpc } from '../src/sim/npc';
import { dist } from '../src/sim/util';
import { field } from './combat-duel';
import { game, hero, input, run } from './helpers';

const act = (s: GameState, u: Unit, over: Partial<HeroInput>) => applyCommand(s, { type: 'heroInput', unitId: u.id, input: input(over) });
const toss = (s: GameState, u: Unit) => applyCommand(s, { type: 'stone', unitId: u.id });
/** 맨손으로 z미터 앞의 상대를 바라본다. */
const bare = (z: number) => {
  const f = field(5); f.a.gear.weapon = null; f.a.pos = { x: 0, z: 0 }; f.b.pos = { x: 0, z }; f.b.facing = Math.PI; f.a.facing = 0;
  step(f.s, TICK); f.b.hp = f.b.maxHp; act(f.s, f.a, { aim: { x: 0, z: 1 } }); return f;
};

describe('돌던지기', () => {
  it('무기도 직업도 없이 처음부터 던지고, 조금 다치고 발이 잠깐 늦어진다', () => {
    const { s, a, b } = bare(9);
    expect(BELT).toContain('stone'); expect(toss(s, a)).toBeNull(); run(s, 1);
    const lost = b.maxHp - b.hp;
    expect(lost).toBeGreaterThan(2); expect(lost).toBeLessThan(b.maxHp * 0.08);
    expect(b.slow.until).toBeGreaterThan(s.time); expect(b.act?.kind).not.toBe('stagger');
    expect(s.hits.some(h => h.stone && h.to === b.id)).toBe(true);
  });
  it('이어 던지려면 기다려야 하고, 무기의 피해나 단계로 세지지 않는다', () => {
    const { s, a } = bare(9); toss(s, a); run(s, 0.8); expect(toss(s, a)).toMatch(/줍는/); run(s, STONE.wait); expect(toss(s, a)).toBeNull();
    const lost = (armed: boolean) => { const f = bare(9); if (armed) f.a.gear.weapon = { item: 'maul5', plus: 5, grade: 2 }; toss(f.s, f.a); run(f.s, 1); return f.b.maxHp - f.b.hp; };
    expect(lost(true)).toBeCloseTo(lost(false), 5);
  });
  it('겨누면 겨눈 각도대로 떨어지며 날아간다', () => {
    const at = (pitch: number) => { const { s, a, b } = bare(15); act(s, a, { aim: { x: 0, z: 1 }, aiming: true, stone: true, pitch }); toss(s, a); run(s, 1.8); return b.maxHp - b.hp; };
    expect(at(pitchFor(15, 1.1 - EYE, STONE.speed) - STONE.lift)).toBeGreaterThan(0); expect(at(-0.25)).toBe(0); expect(at(0.75)).toBe(0);
  });
  it('가까이서는 조준점을 몸에 대면 맞는다', () => {
    for (const d of [5, 7, 9, 10]) { const { s, a, b } = bare(d); act(s, a, { aim: { x: 0, z: 1 }, aiming: true, stone: true, pitch: Math.atan2(1.1 - EYE, d) }); toss(s, a); run(s, 1.5); expect(b.maxHp - b.hp, `${d}m`).toBeGreaterThan(0); }
  });
  it('겨눠 던지면 옆으로 조금 비낀 것은 맞춰 주지만 크게 비끼면 빗나간다', () => {
    const at = (off: number) => { const { s, a, b } = bare(12), l = Math.hypot(off, 12); act(s, a, { aim: { x: off / l, z: 12 / l }, aiming: true, stone: true, pitch: pitchFor(12, 1.1 - EYE, STONE.speed) - STONE.lift }); toss(s, a); run(s, 1.5); return b.maxHp - b.hp; };
    expect(at(0.8)).toBeGreaterThan(0); expect(at(1.8)).toBe(0);
  });
  it('막으면 발이 느려지지 않는다', () => {
    const { s, a, b } = bare(9); act(s, b, { aim: { x: 0, z: -1 }, block: true }); run(s, 0.5); toss(s, a); run(s, 1);
    expect(b.slow.until).toBeLessThanOrEqual(s.time);
  });
  it('당기던 시위를 흐트러뜨린다', () => {
    const { s, a, b } = bare(9); b.gear.weapon = { item: 'bow1', plus: 0, grade: 0 }; act(s, b, { aim: { x: 1, z: 0 }, attack: true, aiming: true }); run(s, 1.5);
    const full = b.draw; toss(s, a); let least = full; for (let i = 0; i < 20; i++) { step(s, TICK); least = Math.min(least, b.draw); }
    expect(full).toBeGreaterThan(0.9); expect(least).toBeLessThan(full - COMBAT.flinch.draw + 0.15);
  });
  it('짐승은 맞으면 멈칫한 뒤, 멧돼지는 덤벼들고 사슴은 달아난다', () => {
    const wild = (kind: UnitKind) => {
      const s = game(), a = hero(s); delete s.landSeed; s.camps = []; s.nodes = []; s.units = s.units.filter(u => u.kind === 'hero');
      const x = makeNpc(s, s.civs.length - 1, kind, { x: 0, z: 0 }); x.mind!.home = { x: 0, z: 0 }; a.pos = { x: 11, z: 0 }; a.gear.weapon = null;
      act(s, a, { aim: { x: -1, z: 0 } }); toss(s, a);
      let stunned = false, near = 99, far = 0;
      for (let i = 0; i < 24; i++) { step(s, TICK); stunned ||= x.act?.kind === 'stagger'; }
      expect(x.hp, kind).toBeLessThan(x.maxHp); expect(x.hp, kind).toBeGreaterThan(0); expect(stunned, kind).toBe(true);
      for (let i = 0; i < 100; i++) { step(s, TICK); const d = dist(x.pos, a.pos); near = Math.min(near, d); far = Math.max(far, d); }
      return { near, far };
    };
    expect(wild('boar').near).toBeLessThan(5); expect(wild('deer').far).toBeGreaterThan(16);
  });
  it('탈것 위에서는 던지지 못하고, 서버도 돌 명령과 겨눔을 안다', () => {
    expect(readCommand({ type: 'stone' }, { unitId: 3, civId: 0, allies: [] })).toEqual({ type: 'stone', unitId: 3, aimed: false });
    expect(unpress(pressed(input({ aiming: true, stone: true })))).toMatchObject({ aiming: true, stone: true }); expect(unpress(pressed(input({})))).not.toHaveProperty('stone');
  });
  it('돌촉 투창과 돌팔매는 기술 없이 만든다', () => { expect(ITEMS.javelin1.tech).toBeUndefined(); expect(ITEMS.sling1.tech).toBeUndefined(); expect(ITEMS.bow1.tech).toBe('cord'); });
});

describe('함께 하기의 돌던지기', () => {
  it('서버가 겨눈 돌을 받아 던지고, 상대에게도 보이며, 내 화면은 답을 기다리지 않는다', () => {
    const heard: string[][] = [[], []], ears = heard.map(h => ({ send: (t: string) => { h.push(t); }, backlog: () => 0, close: () => {} }));
    let k = 0; const r = new Room('ABCDE', () => `key${k++}`, () => 7);
    ears.forEach((e, i) => r.join(e, `사람${i}`)); ears.forEach((_, i) => r.receive(i, { t: 'set', ready: true }));
    r.receive(0, readMessage('{"t":"rule","mode":"versus"}')!); ears.forEach((_, i) => r.receive(i, { t: 'set', ready: true })); r.receive(0, { t: 'start' });
    expect(r.phase).toBe('playing');
    const s = r.state!, me = s.units.find(u => u.kind === 'hero' && !u.bot)!, aim = input({ aim: { x: 0, z: 1 }, aiming: true, stone: true, pitch: 0.1 });
    const lens = new Lens(); lens.begin(s); const mine = new Predictor(); mine.reset(lens.look(s, { civId: me.civId, heroId: me.id }, null), me.id, []);
    expect(mine.peek({ type: 'stone', unitId: me.id })).toBeNull();
    const frame = (n: number, c: unknown[] = []) => readMessage(JSON.stringify({ t: 'f', n, i: pressed(aim), s: 0, c }))!;
    const first = frame(1), second = frame(2, [{ type: 'stone', unitId: me.id, aimed: true }]); expect(first).not.toBeNull(); expect(second).not.toBeNull();
    mine.run(first as Frame); mine.run(second as Frame); expect(mine.me.act?.stone).toEqual({ aimed: true });
    r.receive(0, first); r.receive(0, second); for (let i = 0; i < 4; i++) r.tick();
    expect(me.act?.stone).toEqual({ aimed: true });
    const other = s.units.find(u => u.kind === 'hero' && !u.bot && u.civId !== me.civId)!; other.pos = { x: me.pos.x + 6, z: me.pos.z }; lens.begin(s);
    const seen = lens.look(s, { civId: other.civId, heroId: other.id }, null).units.find(u => u.id === me.id)!; expect(seen.hero?.stone).toBe(true); expect(seen.stoneAt).toBeUndefined();
    let flew = false; for (let i = 0; i < 10; i++) { r.tick(); flew ||= s.shots.some(x => x.thrown && x.by === me.id); }
    expect(flew).toBe(true);
  });
});
