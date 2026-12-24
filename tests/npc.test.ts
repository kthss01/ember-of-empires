import { describe, expect, it } from 'vitest';
import { lookup } from '../src/sim/lookup';
import { bodyOf, goTo, separate } from '../src/sim/move';
import { makeNpc } from '../src/sim/npc';
import { step } from '../src/sim/step';
import { gap } from '../src/sim/shape';
import { dist } from '../src/sim/util';
import { arena, done, game, hall, hero, run } from './helpers';

const wild = (s: ReturnType<typeof game>) => s.civs.length - 1;

describe('길찾기와 이동', () => {
  it('건물 사이를 돌아 목적지까지 간다', () => {
    const s = arena(), u = makeNpc(s, wild(s), 'raider', { x: -20, z: 0 });
    for (let i = -3; i <= 3; i++) done(s, 1, 'house', { x: 0, z: i * 6.2 });
    for (let i = 0; i < 20 * 25 && !goTo(s, lookup(s), u, { x: 20, z: 0 }, 1, 0.05); i++) { s.time += 0.05; separate(s, lookup(s), false); for (const b of s.buildings) expect(gap(b, u.pos)).toBeGreaterThan(0.3); }
    expect(dist(u.pos, { x: 20, z: 0 })).toBeLessThan(1.1);
  });
  it('좁은 곳에 끼면 비켜 나온다', () => {
    const s = arena(), u = makeNpc(s, wild(s), 'raider', { x: 0, z: 0 });
    // 길을 찾은 뒤에 앞이 막힌 셈으로, 낡은 길을 억지로 쥐여 준다.
    done(s, 1, 'house', { x: 0, z: 5 });
    const L = lookup(s); u.nav = { to: { x: 0, z: 14 }, pts: [], key: ~L.key, until: 1e9 };
    for (let i = 0; i < 20 * 15; i++) { s.time += 0.05; goTo(s, L, u, { x: 0, z: 14 }, 1, 0.05); separate(s, L, false); }
    expect(dist(u.pos, { x: 0, z: 14 })).toBeLessThan(1.2);
  });
  it('겹친 몸은 떨어지고, 우리 용병은 나를 밀지 않는다', () => {
    const s = arena(), me = hero(s); me.pos = { x: 0, z: 0 };
    const m = makeNpc(s, 0, 'pikeman', { x: 0.1, z: 0 }), foe = makeNpc(s, wild(s), 'chief', { x: 10, z: 0 }), small = makeNpc(s, wild(s), 'raider', { x: 10.2, z: 0 });
    for (let i = 0; i < 20; i++) separate(s, lookup(s), true);
    expect(me.pos).toEqual({ x: 0, z: 0 }); expect(dist(m.pos, me.pos)).toBeGreaterThan(0.7);
    expect(dist(foe.pos, small.pos)).toBeGreaterThan(bodyOf(foe) + bodyOf(small) - 0.05);
    expect(Math.abs(foe.pos.x - 10)).toBeLessThan(Math.abs(small.pos.x - 10.2));
  });
  it('밀려나도 건물 속으로 들어가지 않는다', () => {
    const s = arena(), u = hero(s), h = hall(s); u.pos = { x: h.pos.x, z: h.pos.z + 5 }; u.push = { x: 0, z: -9 };
    for (let i = 0; i < 10; i++) { step(s, 0.05); expect(gap(h, u.pos)).toBeGreaterThan(0.4); }
  });
});

it('유닛이 60명이 넘게 싸워도 한 틱이 가볍다', () => {
  const s = game(); for (const u of s.units) if (u.bot) u.bot.thinkAt = 1e9;
  for (let i = 0; i < 24; i++) { const u = makeNpc(s, i % 2, i % 3 ? 'pikeman' : 'archer', { x: (i % 6) * 2 - 6, z: Math.floor(i / 6) * 2 - 6 }); u.squadId = 9000 + (i % 2); }
  s.squads.push({ id: 9000, civId: 0, name: '', kind: 'pikeman', order: { type: 'attack', at: { x: 0, z: 0 } } }, { id: 9001, civId: 1, name: '', kind: 'pikeman', order: { type: 'attack', at: { x: 0, z: 0 } } });
  expect(s.units.length).toBeGreaterThan(60);
  run(s, 2); for (const u of s.units) { u.hp = u.maxHp = 1e6; }
  const t = performance.now(); run(s, 20);
  // 목표는 1ms. 테스트 도구가 함수 호출을 감싸 느려지는 몫을 넉넉히 둔다.
  expect((performance.now() - t) / 400).toBeLessThan(2.5);
});
