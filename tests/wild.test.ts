import { describe, expect, it } from 'vitest';
import { BEASTS, CAMPS, RAID, RELIC } from '../src/sim/config';
import { hurtUnit } from '../src/sim/combat';
import { isBeast } from '../src/sim/items';
import { landOf } from '../src/sim/land';
import { lookup } from '../src/sim/lookup';
import { makeNpc } from '../src/sim/npc';
import { applyCommand, step } from '../src/sim/step';
import type { Camp, GameState, Unit } from '../src/sim/types';
import { dist, nearest } from '../src/sim/util';
import { campPower, fillCamp } from '../src/sim/wild';
import { done, game, hall, hero, input, run } from './helpers';

/** 짐승을 치우고 고른 등급의 야영지 하나만 남긴다. */
function campOnly(level = 1): { s: GameState; camp: Camp; crew: () => Unit[]; me: Unit } {
  const s = game(), camp = nearest(s.camps, hall(s).pos, Infinity, c => c.level === level)!;
  delete s.landSeed; // 물과 벼랑이 끼지 않는 평평한 땅에서 본다.
  s.camps = [camp]; s.nodes = [];
  s.units = s.units.filter(u => u.kind === 'hero' || u.campId === camp.id);
  for (const u of s.units) if (u.bot) u.bot = { ...u.bot, thinkAt: 1e9 };
  return { s, camp, me: hero(s), crew: () => s.units.filter(u => u.campId === camp.id && u.activity !== 'down') };
}
const slay = (s: GameState, by: Unit, us: Unit[]) => { for (const u of us) hurtUnit(s, u, { damage: 9999, civId: by.civId, by, from: by.pos }); };
const wildCiv = (s: GameState) => s.civs.length - 1;

describe('야영지', () => {
  it('등급 1~3의 야영지가 마주 보게 놓이고, 가운데가 가장 세다', () => {
    const s = game();
    expect(s.camps).toHaveLength(11); // 가운데 하나, 사분면마다 둘, 빈 시작 자리 둘
    expect(new Set(s.camps.map(c => c.level))).toEqual(new Set([1, 2, 3]));
    const mid = s.camps.reduce((a, b) => (Math.abs(a.pos.x) + Math.abs(a.pos.z) < Math.abs(b.pos.x) + Math.abs(b.pos.z) ? a : b));
    expect(mid.level).toBe(3);
    for (const c of s.camps) {
      expect(s.camps.some(o => o.level === c.level && dist(o.pos, { x: -c.pos.x, z: -c.pos.z }) < 0.01)).toBe(true);
      expect(s.units.filter(u => u.campId === c.id)).toHaveLength(CAMPS[c.level].crew.length);
      expect(s.nodes.every(n => dist(n.pos, c.pos) >= 5)).toBe(true);
    }
  });
  it('가까이 가면 함께 깨어나고, 멀면 건드리지 않는다', () => {
    const { s, camp, crew, me } = campOnly();
    me.pos = { x: camp.pos.x + 20, z: camp.pos.z };
    run(s, 3);
    expect(crew().every(u => u.mind!.mode === 'rest')).toBe(true);
    me.pos = { x: camp.pos.x + 7, z: camp.pos.z };
    run(s, 0.5);
    expect(crew().every(u => u.mind!.mode !== 'rest')).toBe(true);
    run(s, 6);
    expect(me.hp).toBeLessThan(me.maxHp);
  });
  it('멀리 끌고 가면 돌아가며 체력을 채운다', () => {
    const { s, camp, crew, me } = campOnly();
    me.pos = { x: camp.pos.x + 7, z: camp.pos.z }; run(s, 1.5);
    const u = crew().find(x => x.kind === 'raider')!; u.hp = u.maxHp * 0.6;
    me.pos = { x: camp.pos.x + 60, z: camp.pos.z };
    run(s, 14);
    expect(u.mind!.mode).toBe('rest');
    expect(dist(u.pos, camp.pos)).toBeLessThan(8);
    expect(u.hp).toBeCloseTo(u.maxHp, 0);
  });
  it('모두 쓰러뜨리면 보상과 소식을 주고, 뒤에 더 강하게 되살아난다', () => {
    const { s, camp, crew, me } = campOnly(2), civ = s.civs[0], gold = civ.stock.gold, gem = civ.stock.gem, before = campPower(s, camp);
    me.pos = { x: camp.pos.x + 5, z: camp.pos.z };
    slay(s, me, crew()); run(s, 1.1);
    expect(camp.cleared).toBe(true);
    expect(civ.deeds.camps).toBe(1);
    expect(civ.stock.gold).toBeGreaterThan(gold + CAMPS[2].gold - 1); expect(civ.stock.gem).toBe(gem + 1);
    expect(s.events.some(e => e.kind === 'reward' && e.civId === 0)).toBe(true);
    me.pos = { ...hall(s).pos };
    s.time = camp.respawnAt; run(s, 1.1);
    expect(camp.cleared).toBe(false); expect(camp.strength).toBe(1);
    expect(crew().length).toBe(CAMPS[2].crew.length);
    expect(campPower(s, camp)).toBeGreaterThan(before);
    expect(crew()[0].maxHp).toBeGreaterThan(60 * before);
  });
  it('누군가의 땅이 된 야영지는 되살아나지 않는다', () => {
    const { s, camp, crew, me } = campOnly();
    slay(s, me, crew()); run(s, 1.1);
    s.tiles = s.tiles.map(() => 0); s.time = camp.respawnAt; run(s, 1.1);
    expect(camp.cleared).toBe(true);
  });
  it('한 사람에게 정해진 수까지만 한꺼번에 달려든다', () => {
    for (const [difficulty, most] of [['easy', 1], ['normal', 2]] as const) {
      const { s, camp, me } = campOnly(1);
      s.difficulty = difficulty; s.units = s.units.filter(u => u.kind === 'hero');
      for (let i = 0; i < 6; i++) { const u = makeNpc(s, wildCiv(s), 'raider', { x: camp.pos.x + 4 + i, z: camp.pos.z + 3 }); u.campId = camp.id; }
      me.pos = { ...camp.pos }; me.maxHp = me.hp = 1e6;
      let busiest = 0, swings = 0;
      for (let i = 0; i < 20 * 20; i++) {
        me.hp = 1e6; step(s, 0.05);
        const now = s.units.filter(u => u.campId === camp.id && u.act && !u.act.done).length;
        busiest = Math.max(busiest, now); if (now) swings++;
      }
      expect(busiest).toBeLessThanOrEqual(most); expect(swings).toBeGreaterThan(20);
    }
  });
  it('우두머리는 큰 공격의 자리와 시간을 먼저 보여 주고, 비키면 맞지 않는다', () => {
    const { s, camp, me } = campOnly(2);
    s.units = s.units.filter(u => u.kind === 'hero' || u.kind === 'chief');
    const chief = s.units.find(u => u.kind === 'chief')!;
    const wait = () => { me.pos = { x: camp.pos.x + 5, z: camp.pos.z }; chief.mind!.heavyAt = s.time; for (let i = 0; i < 400 && !s.dangers.length; i++) { me.hp = me.maxHp; me.pos = { x: camp.pos.x + 5, z: camp.pos.z }; step(s, 0.05); } };
    wait();
    const d = { ...s.dangers[0] };
    expect(d.until - s.time).toBeGreaterThan(1); expect(d.radius).toBeGreaterThan(2);
    me.pos = { x: d.at.x + d.radius + 3, z: d.at.z }; const hp = me.hp;
    while (s.time < d.until + 0.1) step(s, 0.05);
    expect(me.hp).toBeGreaterThanOrEqual(hp); expect(s.dangers).toHaveLength(0);
    run(s, 2); wait();
    const e = { ...s.dangers[0] }, full = me.hp;
    while (s.time < e.until + 0.1) { me.pos = { ...e.at }; step(s, 0.05); }
    expect(me.hp).toBeLessThan(full - 25);
  });
  it('비틀거리면 큰 공격이 끊긴다', () => {
    const { s, camp, me } = campOnly(2), chief = s.units.find(u => u.kind === 'chief')!;
    me.pos = { x: camp.pos.x + 5, z: camp.pos.z }; run(s, 1); chief.mind!.heavyAt = 0;
    for (let i = 0; i < 200 && !s.dangers.length; i++) { me.hp = me.maxHp; step(s, 0.05); }
    expect(s.dangers.length).toBe(1);
    chief.act = null; step(s, 0.05);
    expect(s.dangers).toHaveLength(0); expect(chief.mind!.slams).toHaveLength(0);
  });
});

describe('습격', () => {
  it('예고하고, 바깥 건물을 부수고, 화톳마루는 건드리지 않고 돌아간다', () => {
    const { s, camp, crew, me } = campOnly(1);
    me.pos = { x: 70, z: 70 };
    const h = hall(s), house = done(s, 0, 'house', { x: h.pos.x - 6, z: h.pos.z - 22 });
    camp.raidAt = 5; run(s, 6);
    const warn = s.events.find(e => e.kind === 'raid')!;
    expect(warn.civId).toBe(0); expect(camp.raid!.targetId).toBe(house.id);
    expect(crew().every(u => u.mind!.mode !== 'raid')).toBe(true);
    run(s, RAID.notice + 1);
    expect(crew().filter(u => u.mind!.mode === 'raid').length).toBeGreaterThanOrEqual(2);
    run(s, 45);
    expect(house.hp).toBeLessThan(house.maxHp); expect(h.hp).toBe(h.maxHp);
    run(s, RAID.length + 40);
    expect(camp.raid).toBeNull();
    expect(crew().every(u => dist(u.pos, camp.pos) < 12)).toBe(true);
  });
  it('막아 낸 문명은 금을 받는다', () => {
    const { s, camp, crew, me } = campOnly(1);
    done(s, 0, 'house', { x: hall(s).pos.x - 6, z: hall(s).pos.z - 22 });
    camp.raidAt = 5; run(s, 7 + RAID.notice);
    slay(s, me, crew().filter(u => u.mind!.mode === 'raid')); const gold = s.civs[0].stock.gold;
    run(s, 1.1);
    expect(s.civs[0].stock.gold).toBeGreaterThanOrEqual(gold + RAID.gold);
  });
});

describe('짐승', () => {
  const alone = (kind: 'deer' | 'boar' | 'wolf', n = 1) => {
    const { s, me } = campOnly(); s.camps = []; s.units = s.units.filter(u => u.kind === 'hero');
    const list = Array.from({ length: n }, (_, i) => makeNpc(s, wildCiv(s), kind, { x: i * 1.5, z: 0 }));
    for (const b of list) b.mind!.home = { x: 0, z: 0 };
    me.pos = { x: 30, z: 0 };
    return { s, me, list };
  };
  it('사슴은 다가가면 무리가 함께 달아난다', () => {
    const { s, me, list } = alone('deer', 3);
    me.pos = { x: -5, z: 0 }; applyCommand(s, { type: 'heroInput', unitId: me.id, input: input({ dir: { x: 1, z: 0 } }) });
    run(s, 2.5);
    for (const d of list) expect(dist(d.pos, me.pos)).toBeGreaterThan(7);
  });
  it('멧돼지는 가만히 있다가, 맞으면 겨눈 뒤 돌진한다', () => {
    const { s, me, list: [b] } = alone('boar');
    me.pos = { x: 6, z: 0 }; run(s, 4);
    expect(me.hp).toBe(me.maxHp);
    hurtUnit(s, b, { damage: 5, civId: 0, by: me, from: me.pos });
    let paw = false, charge = false;
    for (let i = 0; i < 120; i++) { step(s, 0.05); paw ||= b.mind!.mode === 'alert'; charge ||= b.mind!.mode === 'charge'; }
    expect(paw && charge).toBe(true); expect(me.hp).toBeLessThan(me.maxHp);
  });
  it('이리는 낮에는 쉬고 밤에는 무리로 덤비며, 불빛은 무서워한다', () => {
    const { s, me, list } = alone('wolf', 3);
    me.pos = { x: 18, z: 0 }; run(s, 5);
    expect(list.every(w => w.mind!.mode === 'rest')).toBe(true);
    s.time = 600 * 0.72; run(s, 8);
    expect(list.every(w => w.mind!.mode === 'fight' || w.act)).toBe(true); expect(me.hp).toBeLessThan(me.maxHp);
    const c = alone('wolf', 3); done(c.s, 0, 'cookfire', { x: 20, z: 0 }); c.me.pos = { x: 17, z: 0 };
    c.s.time = 600 * 0.72; run(c.s, 8);
    expect(c.me.hp).toBe(c.me.maxHp);
  });
  it('줄어든 무리는 다시 채워지지만 정한 수를 넘지 않는다', () => {
    const s = game(), total = landOf(s).herds.reduce((n, h) => n + h.count * h.spots.length, 0), deer = landOf(s).herds.filter(h => h.kind === 'deer').reduce((n, h) => n + h.count * h.spots.length, 0), beasts = () => s.units.filter(u => isBeast(u.kind) && u.activity !== 'down').length;
    expect(beasts()).toBe(total);
    s.units = s.units.filter(u => u.kind !== 'deer'); for (const u of s.units) if (u.bot) u.bot.thinkAt = 1e9;
    run(s, BEASTS.every * 5 + 1);
    expect(beasts()).toBe(total - deer + 5);
  });
});

describe('옛터', () => {
  it('곁에서 일하기를 누르고 있으면 한 번만 보상을 준다', () => {
    const s = game(), me = hero(s), r = s.relics[0], c = s.civs[0], gold = c.stock.gold;
    s.camps = []; s.units = s.units.filter(u => u.kind === 'hero'); for (const u of s.units) if (u.bot) u.bot.thinkAt = 1e9;
    me.pos = { x: r.pos.x + 1.5, z: r.pos.z };
    applyCommand(s, { type: 'heroInput', unitId: me.id, input: input({ work: true }) });
    run(s, RELIC.seconds / 2);
    expect(r.found).toBeNull(); expect(r.progress).toBeCloseTo(0.5, 1);
    run(s, RELIC.seconds);
    expect(r.found).toBe(0); expect(c.deeds.relics).toBe(1); expect(c.stock.gold).toBeGreaterThanOrEqual(gold + RELIC.gold);
    // 땅에서 들어오는 금보다 많이 늘지 않는다.
    const after = c.stock.gold; run(s, 5); expect(c.stock.gold).toBeLessThan(after + 5); expect(c.deeds.relics).toBe(1);
  });
});

it('야만인이 싸우는 중에도 저장했다 불러오면 똑같이 이어진다', () => {
  const { s, camp, me } = campOnly(3);
  me.pos = { x: camp.pos.x + 6, z: camp.pos.z }; run(s, 4);
  const t: GameState = JSON.parse(JSON.stringify(s));
  expect(lookup(t).units.length).toBe(lookup(s).units.length);
  run(s, 6); run(t, 6);
  expect(t).toEqual(s);
  fillCamp(s, camp);
});
