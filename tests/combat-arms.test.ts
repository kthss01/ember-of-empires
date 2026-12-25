import { describe, expect, it } from 'vitest';
import { armsOf, itemOf, UNIQUE, useOf } from '../src/sim/arms';
import { guardPower, hurtUnit, paceOf } from '../src/sim/combat';
import { HERO, TICK } from '../src/sim/config';
import { craftCost } from '../src/sim/craft';
import { gearPower, GRADES, ITEMS, WEAPONS } from '../src/sim/items';
import { applyCommand, step } from '../src/sim/step';
import type { FactionId, GameState, ItemId, Unit } from '../src/sim/types';
import { dist } from '../src/sim/util';
import { dress, field, gear, type Arm } from './combat-duel';
import { arena, done, hall, hero, input, rich, run } from './helpers';

const steps = (s: GameState, seconds: number, each?: () => void) => { for (let i = 0; i < Math.round(seconds / TICK); i++) { step(s, TICK); each?.(); } };
/** 두 사람을 d만큼 떨어뜨려 마주 세운다. */
function pair(arm: Arm, d: number, tier: 1 | 2 | 3 = 3): { s: GameState; a: Unit; b: Unit } {
  const f = field(); dress(f.a, arm, tier); dress(f.b, 'blade', tier);
  f.a.pos = { x: 0, z: 0 }; f.b.pos = { x: 0, z: d }; f.a.facing = 0; f.b.facing = Math.PI;
  step(f.s, TICK); f.a.hp = f.a.maxHp; f.b.hp = f.b.maxHp;
  return f;
}
const aim = { x: 0, z: 1 };
const hold = (s: GameState, u: Unit, over: Parameters<typeof input>[0]) => applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ aim, ...over }) });
/** 연속 공격을 n번까지 이어 한다. */
function combo(s: GameState, u: Unit, n: number, each?: () => void): void {
  hold(s, u, { attack: true });
  for (let i = 0, seen = -1, count = 0; i < 200; i++) { step(s, TICK); each?.(); if (u.act?.kind === 'swing' && u.act.at !== seen) { seen = u.act.at; if (++count === n) hold(s, u, {}); } if (count >= n && !u.act) return; }
}

describe('문명 전용 무기', () => {
  it('만든 문명의 이름과 값이 붙고, 다른 문명과 야만인이 가진 같은 물건은 그대로다', () => {
    const s = arena(), me = hero(s); rich(s); s.civs[0].era = 2; s.civs[0].techs = ['bronze', 'ironwork']; done(s, 0, 'workshop', { x: hall(s).pos.x + 12, z: hall(s).pos.z });
    me.pos = { x: hall(s).pos.x + 9, z: hall(s).pos.z }; me.gear.weapon = null; s.civs[0].factionId = 'moru';
    const steel = s.civs[0].stock.steel, leather = s.civs[0].stock.leather;
    expect(applyCommand(s, { type: 'craft', unitId: me.id, item: 'blade3' })).toBeNull();
    expect(me.gear.weapon).toMatchObject({ item: 'blade3', own: 'moru' }); expect(itemOf(me.gear.weapon!).name).toBe('군단검과 큰 방패');
    expect(steel - s.civs[0].stock.steel).toBe(craftCost(me, 'blade3', false, 'moru').steel); expect(s.civs[0].stock.leather).toBeLessThan(leather);
    expect(applyCommand(s, { type: 'craft', unitId: me.id, item: 'spear3' })).toBeNull(); expect(me.spare!.weapon).not.toHaveProperty('own');
    expect(itemOf(gear('blade3')).name).toBe('강철검'); expect(armsOf({ ...me, gear: { ...me.gear, weapon: gear('blade3') } } as Unit)).toBe(WEAPONS.blade);
    expect(JSON.parse(JSON.stringify(s.units))).toEqual(s.units);
  });
  it('전용은 있는 물건만 바꾸고, 보통 것보다 한쪽으로만 세지 않다', () => {
    for (const [own, list] of Object.entries(UNIQUE)) for (const [id, x] of Object.entries(list!)) {
      const was = ITEMS[id as ItemId]; expect(was.slot).toBe('weapon'); expect(Math.abs(x.item.damage! / was.damage! - 1)).toBeLessThan(0.1); expect(useOf(id as ItemId, own as FactionId)).not.toEqual(useOf(id as ItemId));
    }
  });
  it('군단검은 더 많이 막고, 막은 채 더 빨리 걷고, 마지막 찌르기가 0.3m 더 닿는다', () => {
    const reach = (arm: Arm) => { let far = 0; for (let d = 2.5; d < 5.4; d += 0.05) { const { s, a, b } = pair(arm, d); a.combo = 2; a.comboUntil = s.time + 1; hold(s, a, { attack: true }); step(s, TICK); hold(s, a, {}); steps(s, 1); if (b.hp < b.maxHp) far = d; } return far; };
    expect(reach('moru:blade') - reach('blade')).toBeCloseTo(0.3, 1);
    const { s, a } = pair('moru:blade', 8), plain = pair('blade', 8); hold(s, a, { block: true }); hold(plain.s, plain.a, { block: true }); step(s, TICK); step(plain.s, TICK);
    expect(guardPower(a)).toBe(0.92); expect(paceOf(s, a)).toBe(0.65); expect(paceOf(plain.s, plain.a)).toBe(0.5);
  });
  it('극의 마지막 찌르기를 맞으면 1.5m쯤 끌려오고 잠깐 느려진다. 막으면 끌려오지 않는다', () => {
    const pulled = (arm: Arm, block: boolean) => { const { s, a, b } = pair(arm, 3.6); if (block) { hold(s, b, { block: true, aim: { x: 0, z: -1 } }); steps(s, 0.5); } a.combo = 2; a.comboUntil = s.time + 1; hold(s, a, { attack: true }); step(s, TICK); hold(s, a, {}); const z = b.pos.z; let slow = false; steps(s, 1.2, () => { slow ||= b.slow.until > s.time; }); return { by: z - b.pos.z, slow, gap: dist(a.pos, b.pos) }; };
    const hit = pulled('seori:spear', false); expect(hit.by).toBeGreaterThan(0.7); expect(hit.by).toBeLessThan(1.6); expect(hit.slow).toBe(true); expect(hit.gap).toBeGreaterThan(0.8);
    expect(pulled('spear', false).by).toBeLessThan(0); const held = pulled('seori:spear', true); expect(held.by).toBeLessThan(0.1); expect(held.slow).toBe(false);
  });
  it('코페시의 마지막 공격을 막으면 방패가 걸려 내려가 0.9초 동안 막지 못한다. 앞의 두 번은 괜찮다', () => {
    const held = (arm: Arm, step0: number) => { const { s, a, b } = pair(arm, 2); hold(s, b, { block: true, aim: { x: 0, z: -1 } }); steps(s, 0.5); a.combo = step0; a.comboUntil = s.time + 1; hold(s, a, { attack: true }); step(s, TICK); hold(s, a, {}); steps(s, 0.6); const open = !b.blocking; steps(s, 1); return { open, again: b.blocking, json: JSON.stringify(b).includes('openUntil') }; };
    expect(held('irang:blade', 2)).toEqual({ open: true, again: true, json: true }); expect(held('irang:blade', 0).open).toBe(false); expect(held('blade', 2).open).toBe(false);
  });
  it('마콰위틀에 베이면 4초에 걸쳐 25%를 더 잃는다. 겹치지 않고, 막으면 나지 않고, 구르기로 피할 수 없다', () => {
    const { s, a, b } = pair('neoul:cleaver', 2); combo(s, a, 1); a.pos = { x: 0, z: -30 };
    const first = b.maxHp - b.hp; expect(first).toBeGreaterThan(0); expect(b.bleed).toBeDefined(); expect(JSON.parse(JSON.stringify(b))).toEqual(b);
    applyCommand(s, { type: 'dodge', unitId: b.id, dir: { x: 1, z: 0 } }); steps(s, 5); const all = b.maxHp - b.hp;
    expect(all / first).toBeGreaterThan(1.2); expect(all / first).toBeLessThan(1.3); expect(b.bleed).toBeUndefined();
    const two = pair('neoul:cleaver', 2); combo(two.s, two.a, 2); expect(two.b.bleed!.damage).toBeLessThan(first * 0.25 * 1.5);
    const g = pair('neoul:cleaver', 2); hold(g.s, g.b, { block: true, aim: { x: 0, z: -1 } }); steps(g.s, 0.5); combo(g.s, g.a, 1); expect(g.b.bleed).toBeUndefined();
  });
  it('상처는 쓰러뜨릴 수 있고, 쓰러지면 사라지며, 다칠 수 없는 때에는 멈춘다', () => {
    const { s, a, b } = pair('neoul:cleaver', 2); b.hp = 5; b.bleed = { by: a.id, civId: a.civId, damage: 20, next: s.time + 0.1, until: s.time + 4 }; steps(s, 0.3); expect(b.activity).toBe('down'); expect(b.bleed).toBeUndefined(); expect(a.kills).toBe(1);
    const t = arena(), me = hero(t); me.pos = { ...hall(t).pos, x: hall(t).pos.x + 6 }; const hp = me.hp; me.bleed = { by: 0, civId: 1, damage: 20, next: t.time, until: t.time + 4 }; run(t, 5); expect(me.hp).toBeGreaterThanOrEqual(hp); expect(me.bleed).toBeUndefined();
  });
});

describe('새 종류의 무기', () => {
  it('단검: 뒤에서 크게 아프고, 구르는 데 기력이 덜 들고, 구른 바로 뒤에는 멀리 파고든다', () => {
    const hurt = (arm: Arm, back: boolean) => { const { s, a, b } = pair(arm, 1.3); s.rng = 5; b.facing = back ? 0 : Math.PI; const hp = b.hp; hurtUnit(s, b, { damage: 20, civId: a.civId, by: a, from: a.pos, back: armsOf(a).back }); return hp - b.hp; };
    expect(hurt('dagger', true) / hurt('blade', true)).toBeCloseTo(1.8 / 1.3, 1);
    const { s, a } = pair('dagger', 20), was = a.stamina; applyCommand(s, { type: 'dodge', unitId: a.id, dir: { x: 0, z: 1 } }); step(s, TICK); expect(was - a.stamina).toBeCloseTo(HERO.dodge.cost * 0.75, 0);
    const went = (rolled: boolean) => { const f = pair('dagger', 25); if (rolled) { applyCommand(f.s, { type: 'dodge', unitId: f.a.id, dir: { x: 0, z: 1 } }); steps(f.s, HERO.dodge.time + 0.05); } const z = f.a.pos.z; hold(f.s, f.a, { attack: true }); step(f.s, TICK); hold(f.s, f.a, {}); steps(f.s, 0.6); return f.a.pos.z - z; };
    expect(went(true) - went(false)).toBeGreaterThan(1.8);
  });
  it('도리깨: 막은 방패를 넘어 피해의 절반이 들어간다', () => {
    const lost = (arm: Arm) => { const { s, a, b } = pair(arm, 2); hold(s, b, { block: true, aim: { x: 0, z: -1 } }); steps(s, 0.5); hurtUnit(s, b, { damage: 40, civId: a.civId, by: a, from: a.pos, over: armsOf(a).over }); return b.maxHp - b.hp; };
    expect(lost('flail') / lost('cleaver')).toBeCloseTo(0.5 / 0.15, 1);
  });
  it('쇠뇌: 당기지 않고 바로 나가고, 총알 없이 2.4초마다 다시 재며, 달리면 재기가 멈춘다', () => {
    const { s, a } = pair('crossbow', 30); a.ammo = 0; hold(s, a, { attack: true, aiming: true }); step(s, TICK); expect(s.shots).toHaveLength(1); expect(s.shots[0]).toMatchObject({ kind: 'arrow', breaks: 1.5 }); expect(a.ammo).toBe(0);
    const at: number[] = []; let last = s.nextId; steps(s, 5, () => { const x = s.shots.find(v => v.id >= last); if (x) { at.push(s.time); last = s.nextId; } }); expect(at).toHaveLength(2); expect(at[1] - at[0]).toBeCloseTo(2.4, 1);
    hold(s, a, { sprint: true, dir: { x: 1, z: 0 } }); const left = a.reloadAt - s.time; steps(s, 1); expect(a.reloadAt - s.time).toBeCloseTo(left, 1);
  });
  it('나팔총: 여덟 알이 퍼져 가까우면 크게 아프고, 멀면 크게 약해지며, 겨누면 덜 퍼진다', () => {
    const harm = (d: number, aiming: boolean) => { let sum = 0; for (let i = 0; i < 12; i++) { const { s, a, b } = pair('scatter', d); s.rng = i * 77 + 1; hold(s, a, { attack: true, aiming, pitch: -0.02 }); step(s, TICK); hold(s, a, {}); if (!i) expect(a.ammo).toBe(39); steps(s, 0.6); sum += b.maxHp - b.hp; } return sum / 12; };
    const near = harm(2, false), mid = harm(8, false), aimed = harm(8, true), far = harm(17, true);
    expect(near).toBeGreaterThan(mid * 1.6); expect(aimed).toBeGreaterThan(mid * 1.3); expect(far).toBeLessThan(near * 0.5);
  });
});

describe('등급', () => {
  const at = (item: ItemId, grade: 0 | 3) => gearPower({ item, plus: 0, grade });
  it('싸움에 쓰는 것은 조금만, 도구와 장신구는 전처럼 크게 좋아진다', () => {
    for (const item of ['blade3', 'head2', 'body3', 'feet1'] as const) expect(at(item, 3), item).toBeCloseTo(GRADES[3].power);
    for (const item of ['axe2', 'pick3', 'hammer1', 'fang'] as const) expect(at(item, 3), item).toBeCloseTo(GRADES[3].work);
    expect(GRADES[3].power).toBeCloseTo(1.2); expect(GRADES[3].work).toBeCloseTo(1.45);
  });
});
