import { describe, expect, it } from 'vitest';
import { TICK } from '../src/sim/config';
import { CARDS } from '../src/sim/card-list';
import { SKILL_LEVEL, SKILLS, skillsFor } from '../src/sim/items';
import { skillProblem, skillWait } from '../src/sim/skills';
import { maxHpOf } from '../src/sim/stats';
import { applyCommand, step } from '../src/sim/step';
import type { GameState, HeroInput, Job, SkillId, Unit, WeaponKind } from '../src/sim/types';
import { makeUnit } from '../src/sim/world';
import { dress, field } from './combat-duel';
import { arena, done, hall, hero, input, rich, run, startSiege } from './helpers';

const act = (s: GameState, u: Unit, over: Partial<HeroInput>) => applyCommand(s, { type: 'heroInput', unitId: u.id, input: input(over) });
const use = (s: GameState, u: Unit, slot: number) => applyCommand(s, { type: 'skill', unitId: u.id, slot });
/** 숙련을 다 올린 전사가 (0,0)에서 +z를 보고, 적은 z만큼 앞에 서 있다. */
function ring(w: WeaponKind, z: number): { s: GameState; a: Unit; b: Unit } {
  const f = field(9); dress(f.a, w, w === 'gun' ? 3 : 1); dress(f.b, 'blade', 1);
  f.a.mastery.soldier = 700; f.a.pos = { x: 0, z: 0 }; f.b.pos = { x: 0, z }; f.b.facing = Math.PI;
  act(f.s, f.a, { aim: { x: 0, z: 1 } }); step(f.s, TICK);
  for (const u of [f.a, f.b]) u.hp = u.maxHp = maxHpOf(f.s, u);
  return f;
}
const lost = (u: Unit) => u.maxHp - u.hp;

describe('스킬을 쓸 수 있는 때', () => {
  it('숙련 단계, 기력, 재사용 시간, 무기를 본다', () => {
    const { s, a } = ring('blade', 30); a.mastery.soldier = 0;
    expect(use(s, a, 1)).toMatch('숙련 2단계'); expect(use(s, a, 2)).toMatch(`숙련 ${SKILL_LEVEL[2]}단계`); expect(use(s, a, 3)).toMatch('없는');
    a.stamina = 5; expect(use(s, a, 0)).toMatch('기력'); a.stamina = 100;
    expect(use(s, a, 0)).toBeNull(); expect(a.stamina).toBe(100 - SKILLS.dash.stamina); run(s, 1);
    expect(use(s, a, 0)).toMatch('초 뒤에'); run(s, SKILLS.dash.cooldown); expect(use(s, a, 0)).toBeNull();
    run(s, 1); a.gear.weapon = null; expect(use(s, a, 0)).toMatch('무기');
  });
  it('별새 깃은 다시 쓰는 시간을 12% 줄인다', () => {
    const { a } = ring('blade', 30); a.gear.charm = { item: 'feather', plus: 0, grade: 0 };
    expect(skillWait(a, 'whirl')).toBeCloseTo(SKILLS.whirl.cooldown * 0.88);
  });
  it('휘두르는 중에 누르면 기억했다가 이어서 쓴다', () => {
    const { s, a } = ring('blade', 30); act(s, a, { attack: true, aim: { x: 0, z: 1 } }); run(s, 0.3); act(s, a, { aim: { x: 0, z: 1 } });
    expect(use(s, a, 0)).toBeNull(); run(s, 0.4); expect(a.act?.skill).toBe('dash');
  });
  it('비틀거리면 스킬도 끊긴다', () => {
    const { s, a, b } = ring('maul', 2.5); use(s, a, 0); run(s, 0.1); a.act = { ...a.act!, kind: 'stagger', done: true }; run(s, 1); expect(lost(b)).toBe(0);
  });
  it('직업과 무기의 모든 스킬이 끝까지 돌아간다', () => {
    const seen = new Set<SkillId>();
    for (const w of ['blade', 'spear', 'cleaver', 'maul', 'bow', 'gun'] as WeaponKind[]) for (const job of ['soldier', 'gatherer', 'builder', 'crafter'] as Job[]) for (const slot of [0, 1, 2]) {
      const { s, a } = ring(w, 2.5); a.job = job; a.mastery = { gatherer: 700, builder: 700, crafter: 700, soldier: 700 }; a.reloadAt = 99;
      s.nodes.push({ id: 900, kind: 'wood', pos: { x: 1.5, z: 0 }, amount: 60, max: 60 }); rich(s);
      const shop = done(s, 0, 'workshop', { x: -4.6, z: 0 }); shop.queue = [{ good: 'plank', left: 3, wait: 2 }]; shop.hp *= 0.5;
      const id = skillsFor(job, w)[slot]; expect(use(s, a, slot), id).toBeNull(); expect(a.act?.skill).toBe(id); run(s, SKILLS[id].total + 0.15);
      expect(a.act, id).toBeNull(); expect(a.ready[id]).toBeGreaterThan(s.time); expect(JSON.parse(JSON.stringify(s))).toEqual(s); seen.add(id);
    }
    expect([...seen].sort()).toEqual(Object.keys(SKILLS).filter(id => !(id in CARDS)).sort());
  });
});

describe('검과 창', () => {
  it('내달려베기는 6m를 파고들며 지나는 적을 벤다', () => { const { s, a, b } = ring('blade', 4); use(s, a, 0); run(s, 0.6); expect(a.pos.z).toBeGreaterThan(5); expect(lost(b)).toBeGreaterThan(5); });
  it('방패치기는 밀치고 비틀거리게 한다', () => { const { s, a, b } = ring('blade', 2); use(s, a, 1); run(s, 0.3); expect(b.act?.kind).toBe('stagger'); run(s, 0.4); expect(b.pos.z).toBeGreaterThan(2.5); });
  it('회오리베기는 뒤의 적도 벤다', () => { const { s, a, b } = ring('blade', -2); const c = makeUnit(s, 1, 'bulwark', { x: 2, z: 0 }); use(s, a, 2); run(s, 0.8); expect(lost(b)).toBeGreaterThan(5); expect(c.hp).toBeLessThan(c.maxHp); });
  it('꿰뚫기는 줄지어 선 적을 모두 찌른다', () => { const { s, a, b } = ring('spear', 2); const c = makeUnit(s, 1, 'bulwark', { x: 0, z: 4.6 }); c.act = { kind: 'stagger', skill: null, step: 0, at: 0, hitAt: 0, until: 9, dir: { x: 0, z: 1 }, done: true, hit: [] }; use(s, a, 0); run(s, 0.5); expect(lost(b)).toBeGreaterThan(5); expect(c.hp).toBeLessThan(c.maxHp); });
  it('발목걸이는 느리게 한다', () => { const { s, a, b } = ring('spear', 3); use(s, a, 1); run(s, 0.5); expect(b.slow.power).toBe(0.45); expect(b.slow.until).toBeGreaterThan(s.time + 2); });
  it('내려찍기는 떨어질 자리를 알리고 거기의 적을 비틀거리게 한다', () => { const { s, a, b } = ring('spear', 7.5); use(s, a, 2); expect(s.dangers[0]).toMatchObject({ kind: 'leap' }); run(s, 0.5); expect(lost(b)).toBe(0); run(s, 0.15); expect(b.act?.kind).toBe('stagger'); expect(lost(b)).toBeGreaterThan(5); });
  it('돌진은 성벽에서 멈춘다', () => { const { s, a, b } = ring('blade', 5); done(s, 1, 'wall', { x: 0, z: 3 }); use(s, a, 0); run(s, 0.6); expect(a.pos.z).toBeLessThan(2.1); expect(lost(b)).toBe(0); });
});
describe('싸움도끼와 큰메', () => {
  it('가로베기는 막은 적도 멀리 밀어낸다', () => { const { s, a, b } = ring('cleaver', 2); act(s, b, { block: true, aim: { x: 0, z: -1 } }); run(s, 0.4); use(s, a, 0); run(s, 0.8); expect(b.pos.z).toBeGreaterThan(2.7); expect(b.stamina).toBeLessThan(60); });
  it('걸어당기기는 적을 코앞으로 끌어온다', () => { const { s, a, b } = ring('cleaver', 4.6); use(s, a, 1); run(s, 1); expect(b.pos.z - a.pos.z).toBeLessThan(1.7); expect(b.pos.z - a.pos.z).toBeGreaterThan(0.7); expect(lost(b)).toBeGreaterThan(3); });
  it('몰아베기는 네 번 때린다', () => { const { s, a, b } = ring('cleaver', 2); b.gear.body = { item: 'body3', plus: 0, grade: 3 }; b.staggerAt = 1e9; const seen = new Set<number>(); use(s, a, 2); for (let i = 0; i < 26; i++) { step(s, TICK); for (const h of s.hits) if (h.by === a.id && h.to === b.id) seen.add(h.id); } expect(seen.size).toBe(4); });
  it('무너뜨리기는 막기를 깨고 건물에 세 배로 아프다', () => {
    const { s, a, b } = ring('maul', 3); act(s, b, { block: true, aim: { x: 0, z: -1 } }); run(s, 0.4); use(s, a, 0); run(s, 0.6); expect(s.hits.some(h => h.kind === 'break')).toBe(true);
    const g = ring('maul', 40); g.s.mode = 'match'; startSiege(g.s); done(g.s, 0, 'hall', { x: -60, z: 0 }); done(g.s, 1, 'hall', { x: 60, z: 0 }); const wall = done(g.s, 1, 'wall', { x: 0, z: 3 }); use(g.s, g.a, 0); run(g.s, 0.7);
    expect(wall.maxHp - wall.hp).toBeGreaterThan(100);
  });
  it('땅울림은 가까운 적부터 차례로 맞고 옆은 맞지 않는다', () => { const { s, a, b } = ring('maul', 7), near = makeUnit(s, 1, 'bulwark', { x: 0, z: 2 }), off = makeUnit(s, 1, 'bulwark', { x: 5, z: 1 }); for (const u of [near, off]) u.act = { kind: 'stagger', skill: null, step: 0, at: 0, hitAt: 0, until: 9, dir: { x: 0, z: 1 }, done: true, hit: [] }; use(s, a, 1); run(s, 0.65); expect(near.hp).toBeLessThan(near.maxHp); expect(lost(b)).toBe(0); run(s, 0.4); expect(lost(b)).toBeGreaterThan(5); expect(off.hp).toBe(off.maxHp); });
  it('큰 외침은 받는 피해를 줄이고 둘레의 적을 느리게 한다', () => { const { s, a, b } = ring('maul', 4); use(s, a, 2); run(s, 0.4); expect(a.tough).toMatchObject({ power: 0.35 }); expect(b.slow.power).toBe(0.3); });
});
describe('활과 총', () => {
  it('겹화살은 세 대가 벌어져 나간다', () => { const { s, a } = ring('bow', 25); use(s, a, 0); run(s, SKILLS.fan.windup + TICK / 2); expect(s.shots).toHaveLength(3); expect(new Set(s.shots.map(x => Math.sign(Math.round(x.dir.x * 20)))).size).toBe(3); });
  it('물러쏘기는 뒤로 뛰며 느리게 하는 화살을 쏜다', () => { const { s, a, b } = ring('bow', 5); use(s, a, 1); run(s, 0.8); expect(a.pos.z).toBeLessThan(-3.5); expect(b.slow.power).toBe(0.4); });
  it('꿰는 화살은 줄지어 선 적을 뚫는다', () => { const { s, a, b } = ring('bow', 8), c = makeUnit(s, 1, 'bulwark', { x: 0, z: 12 }); for (const u of [c]) u.act = { kind: 'stagger', skill: null, step: 0, at: 0, hitAt: 0, until: 9, dir: { x: 0, z: 1 }, done: true, hit: [] }; use(s, a, 2); run(s, 1.4); expect(lost(b)).toBeGreaterThan(10); expect(c.hp).toBeLessThan(c.maxHp); });
  it('숨 고르기는 다음 한 발만 40% 더 아프게 한다', () => {
    const shoot = (calm: boolean) => { const { s, a } = ring('gun', 40); if (calm) { use(s, a, 0); run(s, SKILLS.steady.total + 0.1); } act(s, a, { attack: true, aiming: true, aim: { x: 0, z: 1 } }); step(s, TICK); return { damage: s.shots[0].damage, a, x: s.shots[0].dir.x }; };
    const on = shoot(true); expect(on.damage / shoot(false).damage).toBeCloseTo(1.4); expect(on.x).toBeCloseTo(0, 9); expect(on.a.focus.until).toBe(0);
  });
  it('개머리치기는 밀쳐 내고, 재빨리 재기는 바로 쏠 수 있게 한다', () => {
    const { s, a, b } = ring('gun', 1.6); use(s, a, 1); run(s, 0.7); expect(b.pos.z).toBeGreaterThan(2.6);
    a.reloadAt = s.time + 4; a.stamina = 100; expect(use(s, a, 2)).toBeNull(); run(s, SKILLS.volley.windup + 0.1); expect(a.reloadAt).toBeLessThanOrEqual(s.time);
    a.ammo = 0; a.ready = {}; expect(skillProblem(s, a, 2)).toMatch('총알');
  });
});
describe('일하는 스킬', () => {
  const worker = (job: Job) => { const s = arena(), u = hero(s), h = hall(s).pos; u.job = job; u.mastery[job] = 700; u.pos = { x: h.x + 14, z: h.z }; return { s, u, civ: s.civs[0] }; };
  it('힘껏 캐기, 바람걸음, 훑어 캐기', () => {
    const { s, u, civ } = worker('gatherer'), wood = civ.stock.wood;
    expect(use(s, u, 0)).toMatch('캘 것'); s.nodes = [1.5, -4].map((x, i) => ({ id: 900 + i, kind: 'wood' as const, pos: { x: u.pos.x + x, z: u.pos.z }, amount: 60, max: 60 }));
    expect(use(s, u, 0)).toBeNull(); run(s, 0.8); expect(u.carry!.amount).toBeGreaterThan(10); expect(s.nodes[0].amount).toBeCloseTo(60 - u.carry!.amount);
    use(s, u, 1); run(s, 0.3); expect(u.haste.power).toBe(0.4);
    u.stamina = 100; use(s, u, 2); run(s, 1.1); expect(civ.stock.wood).toBeGreaterThan(wood + 10); expect(s.nodes[1].amount).toBeLessThan(60);
  });
  it('남의 땅에서는 스킬로도 캘 수 없다', () => { const { s, u } = worker('gatherer'), h = hall(s, 1).pos; u.pos = { x: h.x + 14, z: h.z }; s.nodes = [{ id: 900, kind: 'wood', pos: { x: h.x + 15, z: h.z }, amount: 60, max: 60 }]; expect(use(s, u, 0)).toMatch('다른 문명'); use(s, u, 2); run(s, 1); expect(s.nodes[0].amount).toBe(60); });
  it('몰아치기, 급한 손질, 버팀목', () => {
    const { s, u } = worker('builder'); rich(s); applyCommand(s, { type: 'place', civId: 0, building: 'house', at: { x: u.pos.x + 3.5, z: u.pos.z } }); const b = s.buildings.at(-1)!; expect(b.type).toBe('house');
    use(s, u, 0); run(s, 1); expect(b.progress).toBeGreaterThan(0.3);
    const h = hall(s); h.hp = h.maxHp * 0.5; u.pos = { x: h.pos.x + 6, z: h.pos.z }; u.stamina = 100; use(s, u, 1); run(s, 1); expect(h.hp / h.maxHp).toBeCloseTo(0.7);
    u.stamina = 100; use(s, u, 2); run(s, 1); expect(h.braceUntil).toBeGreaterThan(s.time + 10);
  });
  it('불꽃병은 불길을 남겨 막아도 계속 다친다', () => {
    const { s, a, b } = ring('blade', 7); a.job = 'crafter'; act(s, b, { block: true, aim: { x: 0, z: -1 } });
    use(s, a, 0); run(s, 1.2); const fire = s.dangers.find(d => d.kind === 'fire'); expect(fire?.burn).toBeTruthy(); const hp = b.hp; expect(hp).toBeLessThan(b.maxHp);
    run(s, 1); expect(b.hp).toBeLessThan(hp); run(s, 4); expect(s.dangers).toHaveLength(0);
  });
  it('빠른 손은 가공을 20초 앞당기고, 숫돌 갈기는 가까운 용병까지 날을 세운다', () => {
    const { s, u, civ } = worker('crafter'), shop = done(s, 0, 'workshop', { x: u.pos.x + 4, z: u.pos.z }), plank = civ.stock.plank;
    expect(use(s, u, 1)).toMatch('벼림터'); shop.queue = [{ good: 'plank', left: 20, wait: 2.2 }]; expect(use(s, u, 1)).toBeNull(); run(s, 0.6);
    expect(civ.stock.plank - plank).toBeGreaterThanOrEqual(8); expect(shop.queue[0].left).toBeLessThanOrEqual(12);
    const m = makeUnit(s, 0, 'pikeman', { x: u.pos.x - 2, z: u.pos.z }), far = makeUnit(s, 0, 'pikeman', { x: u.pos.x, z: u.pos.z - 25 }); u.stamina = 100; run(s, 0.4); use(s, u, 2); run(s, 0.6);
    expect(m.sharpUntil).toBeGreaterThan(s.time + 15); expect(u.sharpUntil).toBeGreaterThan(s.time); expect(far.sharpUntil).toBe(0);
  });
});
