import { describe, expect, it } from 'vitest';
import { shotPose } from '../src/sim/combat';
import { BODY, ERAS, TICK, TOWER } from '../src/sim/config';
import { AMMO, WEAPONS } from '../src/sim/items';
import { hurtUnit, startSwing } from '../src/sim/combat';
import { lookup } from '../src/sim/lookup';
import { aimShot, drawPower, EYE, launch, launchLob, pitchFor, previewShot } from '../src/sim/shots';
import { applyCommand, step } from '../src/sim/step';
import type { GameState, HeroInput, Shot, Unit } from '../src/sim/types';
import { makeUnit } from '../src/sim/world';
import { dress, field } from './combat-duel';
import { arena, done, hall, hero, input, rivalHero, run, startSiege } from './helpers';

const act = (s: GameState, u: Unit, over: Partial<HeroInput>) => applyCommand(s, { type: 'heroInput', unitId: u.id, input: input(over) });
const arrow = (s: GameState, over: { z?: number; pitch?: number; speed?: number; y?: number; damage?: number; kind?: Shot['kind']; pierce?: boolean; siege?: number } = {}) =>
  launch(s, { from: { x: 0, z: over.z ?? 0 }, y: over.y ?? EYE, dir: { x: 0, z: 1 }, pitch: over.pitch ?? 0, speed: over.speed ?? 30 }, { civId: 0, by: s.units[0].id, damage: over.damage ?? 20, kind: over.kind ?? 'arrow', left: 80, pierce: over.pierce ?? false, siege: over.siege });
const setup = (z: number) => { const f = field(5); f.a.pos = { x: 20, z: -20 }; f.b.pos = { x: 0, z }; f.b.facing = Math.PI; step(f.s, TICK); f.b.hp = f.b.maxHp; return f; };

describe('날아가는 것', () => {
  it('화살은 중력으로 떨어져, 똑바로 쏘면 멀리서는 땅에 박힌다', () => {
    const { s, b } = setup(8); arrow(s); run(s, 1); expect(b.hp).toBeLessThan(b.maxHp);
    const far = setup(26); arrow(far.s); run(far.s, 0.3);
    expect(far.s.shots[0].y).toBeCloseTo(EYE - (BODY.gravity / 2) * 0.09, 5);
    run(far.s, 1.5); expect(far.b.hp).toBe(far.b.maxHp); expect(far.s.shots).toHaveLength(0);
  });
  it('거리에 맞게 들어 쏘면 멀리서도 가슴에 맞는다', () => {
    for (const d of [6, 15, 24, 32]) { const { s, b } = setup(d); arrow(s, { pitch: pitchFor(d, BODY.chest - EYE, 30) }); run(s, 1.6); expect(b.hp, `${d}m`).toBeLessThan(b.maxHp); }
  });
  it('너무 높이 쏘면 머리 위로 넘어가고, 머리에 맞으면 더 아프다', () => {
    const over = setup(8); arrow(over.s, { pitch: 0.25 }); run(over.s, 0.5); expect(over.b.hp).toBe(over.b.maxHp);
    const body = setup(6), top = setup(6); arrow(body.s, { y: 1 }); arrow(top.s, { y: 1.75 }); run(body.s, 0.5); run(top.s, 0.5);
    expect((top.b.maxHp - top.b.hp) / (body.b.maxHp - body.b.hp)).toBeGreaterThan(1.3);
    expect(top.s.hits.some(h => h.kind === 'crit')).toBe(true);
  });
  it('총알은 한 틱에 6m를 가도 사람을 건너뛰지 않는다', () => {
    for (let d = 5; d < 25; d += 0.7) { const { s, b } = setup(d); arrow(s, { speed: 120, kind: 'bullet' }); run(s, 0.4); expect(b.hp, `${d}m`).toBeLessThan(b.maxHp); }
  });
  it('성벽과 건물에 막히지만, 높이 쏘면 성벽을 넘는다', () => {
    const low = setup(12); done(low.s, 1, 'wall', { x: 0, z: 6 }); arrow(low.s); run(low.s, 1); expect(low.b.hp).toBe(low.b.maxHp); expect(low.s.shots).toHaveLength(0);
    const bullet = setup(12); done(bullet.s, 1, 'wall', { x: 0, z: 6 }); arrow(bullet.s, { speed: 120 }); run(bullet.s, 1); expect(bullet.b.hp).toBe(bullet.b.maxHp);
    const side = setup(12); done(side.s, 1, 'wall', { x: 0, z: 6 }, Math.PI / 2); side.s.buildings[0].pos.x = 2; arrow(side.s); run(side.s, 1); expect(side.b.hp).toBeLessThan(side.b.maxHp);
    const high = setup(18); done(high.s, 1, 'wall', { x: 0, z: 9 }); const v = 18, d = 18, g = BODY.gravity, up = Math.atan2(v * v + Math.sqrt(v ** 4 - g * (g * d * d + 2 * (BODY.chest - EYE) * v * v)), g * d);
    arrow(high.s, { speed: v, pitch: up }); run(high.s, 4); expect(high.b.hp).toBeLessThan(high.b.maxHp);
    const house = setup(14); done(house.s, 1, 'house', { x: 0, z: 7 }); arrow(house.s); run(house.s, 1); expect(house.b.hp).toBe(house.b.maxHp);
  });
  it('나무 뒤에 숨으면 화살을 피하고, 바위는 낮게 나는 것만 막는다', () => {
    const put = (s: GameState, kind: 'wood' | 'stone', x: number, z: number) => s.nodes.push({ id: s.nextId++, kind, pos: { x, z }, amount: 50, max: 50 });
    const hid = setup(8); put(hid.s, 'wood', 0, 5); arrow(hid.s); run(hid.s, 1); expect(hid.b.hp).toBe(hid.b.maxHp); expect(hid.s.shots).toHaveLength(0);
    const beside = setup(8); put(beside.s, 'wood', 0.6, 5); arrow(beside.s); run(beside.s, 1); expect(beside.b.hp).toBeLessThan(beside.b.maxHp);
    const over = setup(6); put(over.s, 'stone', 0, 3); arrow(over.s); run(over.s, 1); expect(over.b.hp).toBeLessThan(over.b.maxHp);
    const low = setup(6); put(low.s, 'stone', 0, 3); arrow(low.s, { y: 0.8 }); run(low.s, 1); expect(low.b.hp).toBe(low.b.maxHp);
  });
  it('방패로 막으면 거의 안 다치고, 등 뒤에서 오면 막지 못한다', () => {
    const front = setup(8); dress(front.b, 'blade', 1); act(front.s, front.b, { block: true, aim: { x: 0, z: -1 } }); run(front.s, 0.5); arrow(front.s); run(front.s, 0.6);
    expect(front.s.hits.at(-1)?.kind).toBe('block'); expect(front.b.maxHp - front.b.hp).toBeLessThan(6);
    const back = setup(8); dress(back.b, 'blade', 1); act(back.s, back.b, { block: true, aim: { x: 0, z: 1 } }); run(back.s, 0.5); arrow(back.s); run(back.s, 0.6);
    expect(back.b.maxHp - back.b.hp).toBeGreaterThan(15);
  });
  it('구르는 몸을 지나간 화살은 뒤의 적을 맞힐 수 있다', () => {
    const { s, b } = setup(6), back = makeUnit(s, 1, 'bulwark', { x: 0, z: 9 }); back.act = { kind: 'stagger', skill: null, step: 0, at: 0, hitAt: 0, until: 9, dir: { x: 0, z: -1 }, done: true, hit: [] };
    b.act = { kind: 'dodge', skill: null, step: 0, at: s.time - 0.05, hitAt: 0, until: s.time + 0.4, dir: { x: 0, z: 0 }, done: true, hit: [] };
    arrow(s); run(s, 0.5);
    expect(b.hp).toBe(b.maxHp); expect(back.hp).toBeLessThan(back.maxHp);
  });
  it('꿰뚫는 화살은 줄지어 선 적을 모두 맞힌다', () => {
    const { s, b } = setup(6), more = [8, 10].map(z => makeUnit(s, 1, 'bulwark', { x: 0, z }));
    for (const u of more) u.act = { kind: 'stagger', skill: null, step: 0, at: 0, hitAt: 0, until: 9, dir: { x: 0, z: -1 }, done: true, hit: [] };
    arrow(s, { pierce: true, speed: 50 }); run(s, 0.6);
    for (const u of [b, ...more]) expect(u.hp).toBeLessThan(u.maxHp);
  });
  it('던진 돌은 알린 자리와 때에 떨어지고, 성벽에 막히면 그 자리에서 터진다', () => {
    const { s, b } = setup(20); launchLob(s, { x: 0, z: 0 }, 3, { x: 0, z: 20 }, 1.5, { civId: 0, by: 1, damage: 30, kind: 'boulder', splash: 3 });
    expect(s.dangers[0]).toMatchObject({ at: { x: 0, z: 20 }, radius: 3 });
    run(s, 1.35); expect(b.hp).toBe(b.maxHp); run(s, 0.3); expect(b.hp).toBeLessThan(b.maxHp); expect(s.dangers).toHaveLength(0);
  });
  it('평화 때 자기 땅에 있는 사람은 화살에도 다치지 않는다', () => {
    const s = arena(), foe = rivalHero(s), h = hall(s, 1).pos; foe.pos = { x: h.x, z: h.z + 10 };
    launch(s, { from: { x: h.x, z: h.z + 16 }, y: EYE, dir: { x: 0, z: -1 }, pitch: 0, speed: 30 }, { civId: 0, by: hero(s).id, damage: 50, kind: 'arrow', left: 40 }); run(s, 0.6);
    expect(foe.hp).toBe(foe.maxHp);
  });
});

describe('활과 총', () => {
  it('활은 누르는 동안 당기고 놓으면 나가며, 많이 당길수록 빠르고 아프다', () => {
    const shoot = (hold: number) => { const { s, a, b } = field(5); dress(a, 'bow', 1); a.pos = { x: 0, z: 0 }; b.pos = { x: 30, z: 0 }; act(s, a, { attack: true, aiming: true, aim: { x: 0, z: 1 } }); run(s, hold); expect(s.shots).toHaveLength(0); const draw = a.draw; act(s, a, { aiming: true, aim: { x: 0, z: 1 } }); step(s, TICK); return { draw, shot: s.shots[0], after: a.draw }; };
    const weak = shoot(0.3), full = shoot(1);
    expect(weak.draw).toBeLessThan(0.5); expect(full.draw).toBe(1); expect(full.after).toBe(0);
    expect(full.shot.speed).toBeGreaterThan(weak.shot.speed * 1.2); expect(full.shot.damage).toBeGreaterThan(weak.shot.damage * 1.5);
  });
  it('겨누는 중에는 aim과 pitch 그대로, 아니면 가까운 적을 도와 겨눈다', () => {
    const { s, a, b } = field(5); dress(a, 'bow', 1); a.pos = { x: 0, z: 0 }; b.pos = { x: 3, z: 14 };
    act(s, a, { aiming: true, aim: { x: 0, z: 1 }, pitch: 0.2 });
    expect(aimShot(s, lookup(s), a, 1)).toMatchObject({ dir: { x: 0, z: 1 }, pitch: 0.2, y: EYE });
    act(s, a, { aim: { x: 0, z: 1 } }); const help = aimShot(s, lookup(s), a, 1);
    expect(help.dir.x / help.dir.z).toBeCloseTo(3 / 14); expect(help.pitch).toBeGreaterThan(0);
    act(s, a, { aim: { x: 0, z: -1 } }); expect(aimShot(s, lookup(s), a, 1).dir.z).toBe(-1);
  });
  it('미리 보기는 상태를 바꾸지 않고 실제로 맞을 곳을 알려 준다', () => {
    const { s, a, b } = field(5); dress(a, 'bow', 1); a.pos = { x: 0, z: 0 }; b.pos = { x: 0, z: 12 };
    act(s, a, { aiming: true, aim: { x: 0, z: 1 }, pitch: 0.05 });
    const before = JSON.stringify(s), { points, end } = previewShot(s, lookup(s), a);
    expect(JSON.stringify(s)).toBe(before); expect(points.length).toBeGreaterThan(4);
    expect(end && 'unit' in end && end.unit.id).toBe(b.id);
    act(s, a, { aiming: true, aim: { x: 1, z: 0 }, pitch: 0 }); const miss = previewShot(s, lookup(s), a).end;
    expect(miss && 'ground' in miss).toBe(true);
  });
  it('총은 한 발씩 쏘고 다시 잰다. 뛰는 동안에는 재지 못하고, 총알이 없으면 휘두른다', () => {
    const { s, a, b } = field(5); dress(a, 'gun', 3); a.pos = { x: 0, z: 0 }; b.pos = { x: 0, z: 12 }; a.ammo = 2;
    act(s, a, { attack: true, aiming: true, aim: { x: 0, z: 1 } }); run(s, 0.3);
    expect(a.ammo).toBe(1); expect(b.hp).toBeLessThan(b.maxHp); const ready = a.reloadAt; expect(ready - s.time).toBeGreaterThan(WEAPONS.gun.reload! - 0.5);
    act(s, a, { attack: true, aiming: true, aim: { x: 0, z: 1 } }); run(s, 2); expect(a.ammo).toBe(1);
    act(s, a, { sprint: true, dir: { x: 1, z: 0 } }); run(s, 1); expect(a.reloadAt).toBeGreaterThan(ready + 0.8);
    a.ammo = 0; a.reloadAt = 0; a.pos = { x: 0, z: 0 }; b.pos = { x: 0, z: 1.5 }; b.act = null; b.hp = 150; b.activity = 'idle'; const hp = b.hp;
    act(s, a, { attack: true, aim: { x: 0, z: 1 } }); run(s, 0.4); expect(a.act?.club).toBe(true); expect(b.hp).toBeLessThan(hp); expect(AMMO.max).toBe(40);
  });
  it('활잡이와 돌팔매꾼도 투사체를 쏘고, 옆으로 피하면 빗나간다', () => {
    const { s, a } = field(5); a.pos = { x: 0, z: 0 }; const toward = { x: 0, z: -1 }; startSwing(s, makeUnit(s, 1, 'archer', { x: 0, z: 12 }), toward);
    run(s, 1.4); expect(a.hp).toBeLessThan(a.maxHp);
    const t = field(5); t.a.pos = { x: 0, z: 0 }; startSwing(t.s, makeUnit(t.s, 1, 'slinger', { x: 0, z: 11 }), toward); run(t.s, 0.85); expect(t.s.shots[0]?.kind).toBe('stone');
    t.a.pos = { x: 4, z: 0 }; run(t.s, 0.9); expect(t.a.hp).toBe(t.a.maxHp);
  });
});

describe('방어 건물', () => {
  /** 0번의 건물과 1번의 침입자 */
  const post = (type: 'tower' | 'hall' | 'slingtower' | 'trap', d: number) => { const { s, a, b } = field(5); a.pos = { x: 50, z: 50 }; const t = done(s, 0, type, { x: 0, z: 0 }); b.pos = { x: 0, z: d }; step(s, TICK); b.hp = b.maxHp; return { s, b, t }; };
  it('화살탑과 화톳마루가 화살을 쏘고, 올려 지으면 더 아프고 멀리 닿는다', () => {
    for (const type of ['tower', 'hall'] as const) { const { s, b } = post(type, 12); run(s, 1); expect(s.hits.some(h => h.to === b.id), type).toBe(true); expect(b.hp).toBeLessThan(b.maxHp); }
    const out = post('tower', TOWER.range + 2); run(out.s, 2); expect(out.b.hp).toBe(out.b.maxHp);
    const up = post('tower', TOWER.range + 2); up.t.level = 3; run(up.s, 2); expect(up.b.hp).toBeLessThan(up.b.maxHp);
    const one = post('tower', 10), three = post('tower', 10); three.t.level = 3; three.t.cooldown = 0; three.s.shots = []; one.s.shots = []; one.t.cooldown = 0; step(one.s, TICK); step(three.s, TICK);
    expect(three.s.shots[0].damage / one.s.shots[0].damage).toBeCloseTo(2); expect(one.s.shots[0].damage).toBeCloseTo(TOWER.damage * ERAS[0].hallShot);
  });
  it('화살탑의 화살도 성벽에 막힌다', () => {
    const { s, b } = post('tower', 15); done(s, 1, 'house', { x: 0, z: 11.5 }); s.shots = []; run(s, 3); expect(b.hp).toBe(b.maxHp);
  });
  it('투석탑은 자리를 알리고 뭉친 적을 함께 때리며, 비켜서면 피한다', () => {
    const { s, b } = post('slingtower', 14), c = makeUnit(s, 1, 'bulwark', { x: 1.5, z: 14 }); c.act = { kind: 'stagger', skill: null, step: 0, at: 0, hitAt: 0, until: 99, dir: { x: 0, z: 1 }, done: true, hit: [] };
    expect(s.dangers.length).toBeGreaterThan(0); run(s, 2.2);
    expect(b.hp).toBeLessThan(b.maxHp); expect(c.hp).toBeLessThan(c.maxHp);
    const run2 = post('slingtower', 14); run2.b.pos = { x: 8, z: 14 }; run(run2.s, 1.7); expect(run2.b.hp).toBe(run2.b.maxHp);
    const near = post('slingtower', 3.5); run(near.s, 2); expect(near.s.shots).toHaveLength(0);
  });
  it('가시덫은 밟아야 물고, 느려지며, 잠시 뒤 다시 선다', () => {
    const { s, b, t } = post('trap', 6); run(s, 1); expect(b.hp).toBe(b.maxHp);
    act(s, b, { dir: { x: 0, z: -1 } }); run(s, 1.1);
    expect(b.pos.z).toBeLessThan(1.4); expect(b.maxHp - b.hp).toBeGreaterThan(10); expect(b.slow.power).toBe(0.5); expect(t.cooldown).toBeGreaterThan(3);
    const hp = b.hp; act(s, b, {}); b.pos = { x: 0, z: 0 }; run(s, 2); expect(b.hp).toBe(hp); run(s, 3); expect(b.hp).toBeLessThan(hp);
  });
  it('짓는 중인 탑은 쏘지 않고, 공방전에는 화살이 건물도 조금 다치게 한다', () => {
    const { s, b, t } = post('tower', 10); s.shots = []; t.progress = 0.5; run(s, 2); expect(b.hp).toBe(b.maxHp);
    const g = arena(); startSiege(g); const h = hall(g, 1), hp = h.hp; launch(g, { from: { x: h.pos.x, z: h.pos.z + 9 }, y: EYE, dir: { x: 0, z: -1 }, pitch: 0, speed: 30 }, { civId: 0, by: hero(g).id, damage: 50, kind: 'arrow', left: 40, siege: 0.2 }); run(g, 0.5);
    expect(h.hp).toBeCloseTo(hp - 10);
  });
});

describe('화면이 그릴 활과 총의 단계', () => {
  it('활: 당김 → 버팀 → 놓음으로 이어지고, 놓은 뒤에도 얼마나 당겼는지 남는다', () => {
    const { s, a, b } = field(5); dress(a, 'bow', 1); a.pos = { x: 0, z: 0 }; b.pos = { x: 40, z: 40 }; expect(shotPose(a, s.time)).toBeNull();
    const seen: string[] = [], look = () => { const p = shotPose(a, s.time); if (p && seen[seen.length - 1] !== p.phase) seen.push(p.phase); return p; };
    act(s, a, { attack: true, aim: { x: 0, z: 1 } }); let last = 0;
    for (let i = 0; i < 24; i++) { step(s, TICK); const p = look()!; expect(p.power).toBeGreaterThanOrEqual(last); last = p.power; }
    act(s, a, { aim: { x: 0, z: 1 } }); step(s, TICK); expect(look()).toMatchObject({ phase: 'loose', power: 1 }); run(s, WEAPONS.bow.recoil! / 2); expect(shotPose(a, s.time)!.p).toBeGreaterThan(0.3); run(s, 0.4); expect(seen).toEqual(['draw', 'hold', 'loose']); expect(shotPose(a, s.time)).toBeNull();
    act(s, a, { attack: true, aim: { x: 0, z: 1 } }); run(s, 0.4); act(s, a, { aim: { x: 0, z: 1 } }); step(s, TICK); const half = shotPose(a, s.time)!; expect(half.phase).toBe('loose'); expect(half.power).toBeGreaterThan(0.3); expect(half.power).toBeLessThan(0.7);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
  it('활 스킬도 당겼다가 쏘는 순간에 화살이 나간다', () => {
    for (const slot of [0, 1, 2]) {
      const { s, a, b } = field(5); dress(a, 'bow', 1); a.mastery.soldier = 700; a.pos = { x: 0, z: 0 }; b.pos = { x: 0, z: 30 }; step(s, TICK); expect(applyCommand(s, { type: 'skill', unitId: a.id, slot })).toBeNull();
      const act = a.act!; for (let i = 0; i < 30 && !s.shots.length; i++) { expect(shotPose(a, s.time)!.phase).toBe('draw'); step(s, TICK); }
      expect(Math.abs(s.time - act.hitAt)).toBeLessThan(TICK + 1e-6); expect(shotPose(a, s.time)).toMatchObject({ phase: 'loose', power: 1 });
    }
  });
  it('총: 반동 → 화약 붓기 → 다지기 → 심지 물기 → 쏠 수 있음. 달리면 재던 데서 멈춘다', () => {
    const { s, a, b } = field(5); dress(a, 'gun', 3); a.pos = { x: 0, z: 0 }; b.pos = { x: 40, z: 40 }; expect(shotPose(a, s.time)!.phase).toBe('ready');
    act(s, a, { attack: true, aiming: true, aim: { x: 0, z: 1 } }); step(s, TICK); expect(shotPose(a, s.time)!.phase).toBe('recoil'); act(s, a, {});
    const seen: string[] = []; let p = -1;
    for (let i = 0; i < 100 && shotPose(a, s.time)!.phase !== 'ready'; i++) {
      if (i === 40) { act(s, a, { sprint: true, dir: { x: 1, z: 0 } }); const was = shotPose(a, s.time)!.p; run(s, 0.5); expect(shotPose(a, s.time)).toMatchObject({ paused: true }); expect(shotPose(a, s.time)!.p).toBeCloseTo(was); act(s, a, {}); }
      const now = shotPose(a, s.time)!, name = now.stage ?? now.phase; if (seen[seen.length - 1] !== name) seen.push(name);
      if (now.phase === 'load') { if (p < 0) expect(now.p).toBeLessThan(0.05); expect(now.p).toBeGreaterThanOrEqual(p); p = now.p; } step(s, TICK);
    }
    expect(seen).toEqual(['recoil', 'pour', 'ram', 'prime']); expect(p).toBeGreaterThan(0.95);
  });
  it('재빨리 재기는 재던 데서 이어 빠르게 끝까지 간다', () => {
    const { s, a, b } = field(5); dress(a, 'gun', 3); a.mastery.soldier = 700; a.pos = { x: 0, z: 0 }; b.pos = { x: 40, z: 40 }; act(s, a, { attack: true, aiming: true, aim: { x: 0, z: 1 } }); step(s, TICK); act(s, a, {}); run(s, 1.5);
    const from = shotPose(a, s.time)!.p; expect(applyCommand(s, { type: 'skill', unitId: a.id, slot: 2 })).toBeNull(); expect(shotPose(a, s.time)!.p).toBeCloseTo(from); const at = a.act!.hitAt;
    expect(shotPose(a, at - 0.001)!.p).toBeGreaterThan(0.99); run(s, 1); expect(shotPose(a, s.time)!.phase).toBe('ready');
  });
});

describe('붙었을 때의 활과 총', () => {
  it('가까이서 맞으면 시위가 풀리고 재던 손이 늦어진다. 멀리서 맞은 화살로는 그렇지 않다', () => {
    const { s, a, b } = field(5); dress(a, 'bow', 1); a.draw = 0.9; hurtUnit(s, a, { damage: 5, civId: 1, by: b, from: b.pos, stagger: 0, shot: true }); expect(a.draw).toBe(0.9);
    hurtUnit(s, a, { damage: 5, civId: 1, by: b, from: b.pos, stagger: 0 }); expect(a.draw).toBeCloseTo(0.3); hurtUnit(s, a, { damage: 5, civId: 1, by: b, from: b.pos, stagger: 0 }); expect(a.draw).toBe(0);
    dress(a, 'gun', 3); a.reloadAt = s.time + 1; for (let i = 0; i < 40; i++) { hurtUnit(s, a, { damage: 0.1, civId: 1, by: b, from: b.pos, stagger: 0 }); if (!i) expect(a.reloadAt - s.time).toBeCloseTo(1.3); } expect(a.reloadAt - s.time).toBeLessThanOrEqual(WEAPONS.gun.reload!);
  });
  it('짧게 당겨 마구 쏘는 것보다 끝까지 당기는 쪽이 초마다 더 아프다', () => {
    const rate = (draw: number) => drawPower(draw) / (draw * WEAPONS.bow.draw! + WEAPONS.bow.recoil!); expect(drawPower(1)).toBe(1); for (const d of [0.3, 0.5, 0.7]) expect(rate(d)).toBeLessThan(rate(1) * 0.92);
  });
});
