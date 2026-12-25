import { describe, expect, it } from 'vitest';
import { BEASTS, CAMPS, RAID, RELIC } from '../src/sim/config';
import { hurtUnit } from '../src/sim/combat';
import { isBeast } from '../src/sim/items';
import { landOf } from '../src/sim/land';
import { lookup } from '../src/sim/lookup';
import { makeNpc } from '../src/sim/npc';
import { applyCommand, step } from '../src/sim/step';
import type { Camp, Era, GameState, Unit } from '../src/sim/types';
import { dist, nearest } from '../src/sim/util';
import { weaponOf } from '../src/sim/stats';
import { createGame } from '../src/sim/world';
import { campName, campPower, fillCamp, wildEra } from '../src/sim/wild';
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
    expect(s.camps).toHaveLength(10); // 가운데 하나, 사분면마다 둘, 빈 시작 자리 하나. 다른 하나는 이웃 마을이다.
    expect(new Set(s.camps.map(c => c.level))).toEqual(new Set([1, 2, 3]));
    const mid = s.camps.reduce((a, b) => (Math.abs(a.pos.x) + Math.abs(a.pos.z) < Math.abs(b.pos.x) + Math.abs(b.pos.z) ? a : b));
    expect(mid.level).toBe(3);
    for (const c of s.camps) {
      const across = { x: -c.pos.x, z: -c.pos.z }; expect(dist(s.hamlet!.pos, across) < 0.01 || s.camps.some(o => o.level === c.level && dist(o.pos, across) < 0.01)).toBe(true);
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

describe('야만인의 시대', () => {
  const eras = (s: GameState, ...list: number[]) => list.forEach((e, i) => { s.civs[i].era = e as Era; });
  /** 그 시대의 무리 하나와 마주 선다. */
  const band = (era: number, level = 2) => { const t = campOnly(level); eras(t.s, era, era); t.s.units = t.s.units.filter(u => u.campId !== t.camp.id); fillCamp(t.s, t.camp); t.camp.raidAt = 1e9; return t; };
  it('살아 있는 문명들의 가운데 시대를 따르고, 짝수면 낮은 쪽을 고른다', () => {
    const two = game(); eras(two, 4, 1); expect(wildEra(two)).toBe(1);
    const four = createGame({ seed: 7, civs: (['neoul', 'moru', 'irang', 'seori'] as const).map(factionId => ({ factionId, heroes: 0 })) });
    eras(four, 4, 0, 2, 3); expect(wildEra(four)).toBe(2);
    eras(four, 4, 0, 0, 0); expect(wildEra(four)).toBe(0); // 혼자 앞서도 끌어올리지 못한다.
    eras(four, 3, 3, 3, 0); expect(wildEra(four)).toBe(3); // 꼴찌 하나가 멈춰 세우지 못한다.
    eras(four, 3, 0, 0, 3); four.buildings = four.buildings.filter(b => b.civId !== 1); expect(wildEra(four)).toBe(3); // 무너진 문명은 세지 않는다.
  });
  it('있던 무리는 그대로이고, 새로 모이는 무리부터 바뀐다', () => {
    const { s, camp, crew, me } = campOnly(1), was = crew().map(u => u.id);
    me.pos = { x: camp.pos.x + 30, z: camp.pos.z }; camp.raidAt = 1e9; eras(s, 2, 2); run(s, 5);
    expect(crew().map(u => u.id)).toEqual(was); expect(crew().every(u => u.garb === 0 && weaponOf(u) !== 'spear')).toBe(true); expect(camp.era).toBe(0);
    slay(s, me, crew()); run(s, 1.2); expect(camp.cleared).toBe(true);
    me.pos = { x: camp.pos.x + 90, z: camp.pos.z }; camp.respawnAt = s.time; s.tiles.fill(-1); run(s, 1.2);
    expect(camp.era).toBe(2); expect(crew().length).toBe(CAMPS[1].crew.length); expect(crew().every(u => u.garb === 2)).toBe(true); expect(campName(camp)).toBe(CAMPS[1].names[2]);
    eras(s, 0, 0); fillCamp(s, camp); expect(camp.era).toBe(2); // 거꾸로 돌아가지 않는다.
  });
  it('아무도 몰아내지 않은 무리는 보는 사람이 없을 때 새 무리와 바뀐다', () => {
    const { s, camp, crew, me } = campOnly(1), was = crew().map(u => u.id), stay = (d: number, sec: number) => { for (let i = 0; i < sec; i++) { me.pos = { x: camp.pos.x + d, z: camp.pos.z }; me.fed = me.warmth = 100; run(s, 1); } };
    s.siege.until = 1e9; camp.raidAt = 1e9; s.tiles.fill(-1); eras(s, 1, 1); for (const u of s.units) if (u.bot) u.pos = { x: 110, z: 110 };
    stay(40, 1); expect(camp.shiftAt).toBeGreaterThan(s.time + 50); camp.shiftAt = s.time;
    stay(40, 6); expect(crew().map(u => u.id)).toEqual(was);
    stay(80, 3); expect(crew().length).toBe(was.length); expect(crew().every(u => u.garb === 1 && !was.includes(u.id))).toBe(true); expect(camp.shiftAt).toBeUndefined();
  });
  it('무기가 시대를 따르고, 총의 시대에는 총 든 사람이 늘어난다', () => {
    const arms = [0, 1, 2, 3, 4].map(e => { const { crew } = band(e); return Object.fromEntries(crew().map(u => [u.kind, weaponOf(u)])); });
    expect(arms.map(a => a.raider)).toEqual(['blade', 'spear', 'blade', 'cleaver', 'blade']);
    expect(arms.map(a => a.slinger)).toEqual(['bow', 'bow', 'bow', 'gun', 'gun']);
    const guns = (e: number) => band(e, 3).crew().filter(u => u.kind === 'slinger').length; expect(guns(3)).toBe(guns(2) + 1);
  });
  it('쏘는 것이 돌, 화살, 총알로 바뀐다', () => {
    const shot = (e: number) => {
      const { s, camp, me } = band(e, 1); s.units = s.units.filter(u => u.kind !== 'raider');
      for (let i = 0; i < 300 && !s.shots.length; i++) { me.pos = { x: camp.pos.x + 9, z: camp.pos.z }; me.hp = me.maxHp; step(s, 0.05); }
      return s.shots[0]?.kind;
    };
    expect([0, 1, 2, 3, 4].map(shot)).toEqual(['stone', 'arrow', 'arrow', 'bullet', 'bullet']);
  });
  it('첫불의 떠돌이는 멀어지는 사람에게 돌을 던지고, 돌터부터는 던지지 않는다', () => {
    const stones = (e: number) => {
      const { s, camp, me } = band(e, 1); s.units = s.units.filter(u => u.kind !== 'slinger'); const seen = new Set<number>();
      for (let i = 0; i < 400; i++) { const u = s.units.find(x => x.kind === 'raider')!; me.pos = i < 20 ? { x: camp.pos.x + 7, z: camp.pos.z } : { x: u.pos.x + 9, z: u.pos.z }; if (Math.abs(me.pos.x - camp.pos.x) > 18) me.pos.x = camp.pos.x - 9; me.hp = me.maxHp; step(s, 0.05); for (const x of s.shots) if (x.thrown) seen.add(x.id); }
      return seen.size;
    };
    expect(stones(0)).toBeGreaterThan(0); expect(stones(0)).toBeLessThan(12); expect(stones(1)).toBe(0);
  });
  it('방패 든 도적은 막고, 첫불의 떠돌이는 막지 않는다', () => {
    const blocks = (e: number) => {
      const { s, camp, me } = band(e, 1); s.units = s.units.filter(u => u.kind !== 'slinger'); let n = 0;
      for (let i = 0; i < 300; i++) { me.pos = { x: camp.pos.x + 5, z: camp.pos.z }; me.hp = me.maxHp; step(s, 0.05); if (s.units.some(u => u.kind === 'raider' && u.blocking)) n++; }
      return n;
    };
    expect(blocks(0)).toBe(0); expect(blocks(2)).toBeGreaterThan(20); expect(blocks(4)).toBeGreaterThan(20);
  });
  it('화약을 쓰는 두목은 멀리서 화약 단지를 던지고, 떨어질 자리를 미리 보인다', () => {
    const thrown = (e: number) => {
      const { s, camp, me } = band(e); s.units = s.units.filter(u => u.kind === 'hero' || u.kind === 'chief');
      for (let i = 0; i < 200; i++) { me.pos = { x: camp.pos.x + (i < 10 ? 7 : 10), z: camp.pos.z }; me.hp = me.maxHp; step(s, 0.05); const b = s.shots.find(x => x.kind === 'bomb'); if (b) return s.dangers.some(d => d.by === b.id && d.until - s.time > 1); }
      return null;
    };
    expect(thrown(2)).toBeNull(); expect(thrown(3)).toBe(true); expect(thrown(4)).toBe(true);
  });
  it('몰아내면 무리와 이긴 문명 가운데 앞선 시대의 것을 떨어뜨린다', () => {
    const spoil = (wild: number, mine: number) => { const { s, crew, me } = band(wild), c = s.civs[0]; c.era = mine as Era; const was = { ...c.stock }; slay(s, me, crew()); run(s, 1.2); return { bronze: c.stock.bronze - was.bronze, steel: c.stock.steel - was.steel, powder: c.stock.powder - was.powder }; };
    expect(spoil(0, 0)).toEqual({ bronze: 0, steel: 0, powder: 0 });
    expect(spoil(1, 0).bronze).toBeGreaterThan(0); expect(spoil(0, 2).steel).toBeGreaterThan(0); expect(spoil(3, 0).powder).toBeGreaterThan(0);
  });
});
