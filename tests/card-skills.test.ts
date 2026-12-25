import { describe, expect, it } from 'vitest';
import { CARD_IDS, CARDS } from '../src/sim/card-list';
import { cardStrike, TRIGGER } from '../src/sim/cards';
import { hurtUnit } from '../src/sim/combat';
import { MASTERY, TICK } from '../src/sim/config';
import { SKILLS } from '../src/sim/items';
import { skillProblem, skillWait } from '../src/sim/skills';
import { damageOf, maxHpOf } from '../src/sim/stats';
import { applyCommand, step } from '../src/sim/step';
import type { CardId, CardSkill, GameState, Unit, WeaponKind } from '../src/sim/types';
import { makeUnit } from '../src/sim/world';
import { dress, field } from './combat-duel';
import { arena, done, hall, hero, input, rich, run } from './helpers';

/** 이 카드를 꽂은 사람이 (0,0)에서 +z를 보고, 적은 z만큼 앞에 서 있다. */
function ring(id: CardSkill, z: number, layer = 1): { s: GameState; a: Unit; b: Unit; use: () => string | null } {
  const c = CARDS[id], w: WeaponKind = c.weapon ?? 'blade', f = field(9); dress(f.a, w, w === 'gun' ? 3 : 1); dress(f.b, 'blade', 1);
  f.a.job = c.job!; f.a.mastery = { gatherer: 900, builder: 900, crafter: 900, soldier: 900 }; f.a.cards!.own[id] = layer; f.a.cards!.skills = [id];
  f.a.pos = { x: 0, z: 0 }; f.b.pos = { x: 0, z }; f.b.facing = Math.PI; applyCommand(f.s, { type: 'heroInput', unitId: f.a.id, input: input({ aim: { x: 0, z: 1 } }) }); step(f.s, TICK);
  for (const u of [f.a, f.b]) u.hp = u.maxHp = maxHpOf(f.s, u);
  return { ...f, use: () => applyCommand(f.s, { type: 'skill', unitId: f.a.id, slot: c.slot! }) };
}
const lost = (u: Unit) => u.maxHp - u.hp, reel = (u: Unit) => { u.act = { kind: 'stagger', skill: null, step: 0, at: 0, hitAt: 0, until: 99, dir: { x: 0, z: 1 }, done: true, hit: [] }; };
const SKILL_CARDS = CARD_IDS.filter(id => CARDS[id].kind === 'skill') as CardSkill[];

describe('카드로 얻는 스킬', () => {
  it.each(SKILL_CARDS)('%s: 끝까지 돌아가고, 저장할 수 있고, 다시 쓰려면 기다린다', id => {
    const { s, a, use } = ring(id, 2.2); rich(s); s.nodes.push({ id: 900, kind: 'wood', pos: { x: 1.5, z: 0 }, amount: 60, max: 60 }); if (id === 'float') a.carry = { kind: 'wood', amount: 9 };
    const shop = done(s, 0, 'workshop', { x: -5, z: -2 }); shop.queue = [{ good: 'plank', left: 30, wait: 2 }]; if (id === 'raise') { const h = done(s, 0, 'house', { x: 5, z: -3 }); h.progress = 0; h.delivered = {}; }
    expect(use(), id).toBeNull(); expect(a.act?.skill).toBe(id); run(s, SKILLS[id].total + 0.15); expect(a.act).toBeNull(); expect(a.ready[id]).toBeGreaterThan(s.time); expect(JSON.parse(JSON.stringify(s))).toEqual(s); expect(use()).toMatch('초 뒤');
  });
  it('갈대 베기는 파고들어 베고 나서 물러나고, 비틀거리는 적에게 더 아프다', () => {
    const plain = ring('reed', 4); plain.use(); run(plain.s, 0.36); const deep = plain.a.pos.z; expect(deep).toBeGreaterThan(1.8); run(plain.s, 0.9); expect(plain.a.pos.z).toBeLessThan(deep - 1.2); const one = lost(plain.b); expect(one).toBeGreaterThan(5);
    const open = ring('reed', 4); reel(open.b); open.use(); run(open.s, 1.2); expect(lost(open.b)).toBeGreaterThan(one * 1.35);
  });
  it('잇단 물결은 세 번, 가시 세우기는 세 번, 창 바퀴는 두 번 때린다', () => {
    for (const [id, z, n] of [['wave', 2, 3], ['thorns', 2.2, 3], ['wheel', 1.8, 2]] as const) {
      const { s, a, b, use } = ring(id, z); b.hp = b.maxHp = 1e6; use(); const seen = new Set<number>(); for (let i = 0; i < 30; i++) { b.pos = { x: 0, z: a.pos.z + z }; b.push = { x: 0, z: 0 }; step(s, TICK); b.maxHp = 1e6; for (const h of s.hits) if (h.to === b.id && h.by === a.id && h.amount > 0) seen.add(h.id); }
      expect(seen.size, id).toBe(n);
    }
  });
  it('창 바퀴는 도는 동안만 덜 다친다', () => { const { s, a, use } = ring('wheel', 9); use(); run(s, 0.45); expect(a.tough.power).toBe(0.3); run(s, 1); expect(s.time).toBeGreaterThan(a.tough.until); });
  it('그루터기 찍기는 느려진 적에게 더 아프다', () => { const one = ring('stump', 2); one.use(); run(one.s, 0.6); const two = ring('stump', 2); two.b.slow = { until: 99, power: 0.3 }; two.use(); run(two.s, 0.6); expect(lost(one.b)).toBeGreaterThan(5); expect(lost(two.b) / lost(one.b)).toBeCloseTo(1.4, 1); });
  it('이 악물기는 잃은 체력을 되찾는다', () => { const { s, a, use } = ring('grit', 9); a.hp = 40; const gone = a.maxHp - 40; use(); run(s, 0.6); expect(a.hp).toBeCloseTo(40 + gone * 0.25, 0); expect(a.tough.power).toBe(0.2); });
  it('종치기는 멀리 날리고, 구덩이는 둘레를 느리게 한다', () => { const x = ring('bell', 2); x.use(); run(x.s, 1.4); expect(x.b.pos.z).toBeGreaterThan(3.5); const y = ring('crater', -3); y.use(); run(y.s, 0.7); expect(y.b.slow.power).toBe(0.45); expect(lost(y.b)).toBeGreaterThan(3); });
  it('이어 쏘기는 세 대가 차례로 나가고, 불씨 화살은 불길을 남긴다', () => {
    const x = ring('string', 25); x.use(); const at: number[] = []; let n = 0; for (let i = 0; i < 20; i++) { step(x.s, TICK); if (x.s.shots.length > n) { n = x.s.shots.length; at.push(x.s.time); } } expect(at).toHaveLength(3);
    const y = ring('emberfall', 14); y.use(); expect(y.a.act).toBeTruthy(); run(y.s, 1.9); expect(y.s.dangers.some(d => d.kind === 'fire')).toBe(true); expect(lost(y.b)).toBeGreaterThan(8);
  });
  it('총 카드는 총알을 하나 쓰고, 총알이 없으면 쓸 수 없다', () => {
    const x = ring('nail', 10), n = x.a.ammo; x.use(); run(x.s, 0.9); expect(x.a.ammo).toBe(n - 1); expect(x.b.slow.power).toBe(0.3); x.a.ammo = 0; x.a.ready = {}; x.a.stamina = 100; expect(skillProblem(x.s, x.a, 0)).toMatch('총알');
    const y = ring('scatter', 3); y.use(); run(y.s, 0.35); expect(lost(y.b)).toBeGreaterThan(30); const far = ring('scatter', 14); far.use(); run(far.s, 0.9); expect(lost(far.b)).toBe(0);
  });
  it('씨 남기기는 캔 것의 절반만 줄이고, 짐 띄우기는 곳간으로 보낸다', () => {
    const { s, a, use } = ring('seed', 30); s.nodes.push({ id: 900, kind: 'wood', pos: { x: 1.5, z: 0 }, amount: 60, max: 60 }); use(); run(s, 0.8); expect(a.carry!.amount).toBeGreaterThan(8); expect(60 - s.nodes[0].amount).toBeCloseTo(a.carry!.amount / 2);
    const y = ring('float', 30); expect(y.use()).toMatch('들고 있는'); y.a.carry = { kind: 'wood', amount: 12 }; const w = y.s.civs[0].stock.wood; expect(y.use()).toBeNull(); run(y.s, 1); expect(y.a.carry).toBeNull(); expect(y.s.civs[0].stock.wood).toBe(w + 12);
    const z = ring('float', 30, 3); z.a.carry = { kind: 'wood', amount: 10 }; const was = z.s.civs[0].stock.wood; z.use(); run(z.s, 1); expect(z.s.civs[0].stock.wood).toBeCloseTo(was + 12);
  });
  it('한꺼번에 세우기는 짓는 곳 모두를, 말뚝 박기는 둘레의 적을 붙든다', () => {
    const { s, use } = ring('raise', 30); rich(s); expect(use()).toMatch('짓고 있는'); const two = [5, -5].map(x => { const b = done(s, 0, 'house', { x, z: 0 }); b.progress = 0; b.delivered = {}; return b; }); expect(use()).toBeNull(); run(s, 1); for (const b of two) expect(b.progress).toBeGreaterThan(0.15);
    const y = ring('stakes', -3); y.use(); run(y.s, 0.6); expect(y.b.slow.power).toBe(0.5); expect(lost(y.b)).toBeGreaterThan(3);
  });
  it('매운 연기는 적을 느리게 나를 빠르게 하고, 풀무질은 벼림터를 모두 당긴다', () => {
    const x = ring('smoke', 4); x.use(); run(x.s, 0.5); expect(x.b.slow.power).toBe(0.45); expect(x.a.haste.power).toBe(0.25); expect(lost(x.b)).toBe(0);
    const y = ring('bellows', 40); expect(y.use()).toMatch('벼림터'); const shops = [6, -6].map(z => { const b = done(y.s, 0, 'workshop', { x: 0, z }); b.queue = [{ good: 'plank', left: 20, wait: 2 }]; return b; }); rich(y.s); expect(y.use()).toBeNull(); run(y.s, 0.6); for (const b of shops) expect(b.queue[0].left).toBeLessThan(17);
  });
  it('겹을 쌓으면 10%씩 세진다', () => { const hit = (n: number) => { const r = ring('stump', 2, n); r.use(); run(r.s, 0.6); return lost(r.b); }; expect(hit(3) / hit(1)).toBeCloseTo(1.2, 2); });
});

describe('싸울 때 터지는 카드', () => {
  const wear = (u: Unit, ...ids: CardId[]) => { u.cards!.level = 16; u.cards!.boards.soldier = { body: ids, job: [] }; for (const id of ids) u.cards!.own[id] = 1; };
  const swing = (s: GameState, by: Unit, foe: Unit, damage = 10) => hurtUnit(s, foe, { damage, civId: by.civId, by, from: by.pos, stagger: 0, sure: true });
  it('넘어진 데 덮치기와 발목 잡힌 사냥감은 그런 적에게만 붙는다', () => { const { s, a, b } = field(1); dress(a, 'blade', 1); wear(a, 'pounce', 'snare'); expect(cardStrike(s, a, b)).toBe(1); reel(b); expect(cardStrike(s, a, b)).toBeCloseTo(1.12); b.slow = { until: 9, power: 0.3 }; expect(cardStrike(s, a, b)).toBeCloseTo(1.22); });
  it('스친 바람은 피한 뒤 3초 동안 세진다', () => {
    const { s, a, b } = field(1); dress(a, 'blade', 1); dress(b, 'blade', 1); wear(a, 'graze'); step(s, TICK); const was = damageOf(s, a); a.stamina = 100; applyCommand(s, { type: 'dodge', unitId: a.id, dir: { x: 1, z: 0 } }); run(s, 0.1); expect(hurtUnit(s, a, { damage: 10, civId: 1, by: b, from: b.pos })).toBe('dodge');
    expect(damageOf(s, a) / was).toBeCloseTo(1.13, 1); run(s, TRIGGER.gust + 0.1); expect(damageOf(s, a)).toBeCloseTo(was);
  });
  it('되돌려 받기는 5초에 한 번 낫게 한다', () => {
    const { s, a, b } = field(1); dress(a, 'blade', 1); wear(a, 'return'); step(s, TICK); a.pos = { x: 0, z: 0 }; b.pos = { x: 0, z: 1.5 }; a.facing = 0; a.hp = 50;
    const parry = () => { a.blocking = true; a.blockAt = s.time; return hurtUnit(s, a, { damage: 5, civId: 1, by: b, from: b.pos }); }; expect(parry()).toBe('parry'); const hp = a.hp; expect(hp).toBeCloseTo(50 + a.maxHp * 0.06); parry(); expect(a.hp).toBe(hp);
  });
  it('사냥의 끝은 쓰러뜨리면 낫고 기다림을 줄인다. 사람을 쓰러뜨리면 그릇도 찬다', () => {
    const { s, a, b } = field(1); dress(a, 'blade', 1); wear(a, 'hunt'); step(s, TICK); a.hp = 50; a.ready.dash = 10; b.hp = 1; swing(s, a, b); expect(b.activity).toBe('down'); expect(a.hp).toBeCloseTo(50 + a.maxHp * 0.1); expect(a.ready.dash).toBe(8);
    const pot = a.cards!.pot; expect(pot).toBeGreaterThanOrEqual(25); b.activity = 'idle'; b.hp = 1; swing(s, a, b); expect(a.cards!.pot - pot).toBeLessThan(5);
  });
  it('끝까지는 많이 다쳤을 때, 봉홧불은 우리 땅에서만 세진다', () => {
    const { s, a } = field(1); dress(a, 'blade', 1); a.mastery.soldier = MASTERY[4]; a.maxHp = maxHpOf(s, a); a.hp = a.maxHp; const base = damageOf(s, a); a.cards!.boards.soldier = { body: ['beacon'], job: ['laststand'] }; a.cards!.own = { beacon: 1, laststand: 1 };
    const calm = damageOf(s, a); s.tiles.fill(0); const near = damageOf(s, a); a.hp = 10; const last = damageOf(s, a); expect(calm).toBeGreaterThan(base); expect(near).toBeGreaterThan(calm); expect(last).toBeGreaterThan(near);
  });
  it('빠른 손놀림은 기다림을 줄인다', () => { const { a } = field(1); dress(a, 'blade', 1); wear(a, 'hands'); expect(skillWait(a, 'whirl')).toBeCloseTo(SKILLS.whirl.cooldown * 0.93); });
  it('방패잡이처럼 카드가 없는 용병도 그대로 싸운다', () => { const s = arena(), u = hero(s), m = makeUnit(s, 0, 'bulwark', { ...hall(s).pos }); expect(m.cards).toBeUndefined(); expect(damageOf(s, m)).toBeGreaterThan(0); swing(s, m, u, 1); });
});
