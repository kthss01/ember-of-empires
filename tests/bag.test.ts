import { describe, expect, it } from 'vitest';
import { readCommand } from '../src/net/guard';
import { BELT, bagSize, CHEST, chestSize, giveGear, outdated, outdatedIn, settleBag, STALL, stallPrice, traderGold, WEAR_SLOTS, wornAt } from '../src/sim/bag';
import { armsOf, loaded, roundsOf } from '../src/sim/arms';
import { craftCost, PITY } from '../src/sim/craft';
import { hurtUnit } from '../src/sim/combat';
import { BAG, gearWorth, ITEM_IDS } from '../src/sim/items';
import { PERK_IDS, PERKS, perksFor, rollPerks } from '../src/sim/perks';
import { applyCommand, step } from '../src/sim/step';
import { damageOf, guardOf, maxHpOf } from '../src/sim/stats';
import type { Command, FactionId, GameState, Gear, Grade, ItemId, Job, TechId, Unit } from '../src/sim/types';
import { LOOK_IDS, shown } from '../src/sim/wardrobe';
import { createGame } from '../src/sim/world';
import { arena, done, game, hall, hero, input, rich, rivalHero, run, startSiege } from './helpers';

const TECH: TechId[] = ['fire', 'frame', 'cord', 'kiln', 'bronze', 'ironwork', 'gunpowder', 'trade'];
const gear = (item: ItemId, more: Partial<Gear> = {}): Gear => ({ item, plus: 0, grade: 0, ...more });
const doer = (s: GameState, u: Unit) => (c: Record<string, unknown>): string | null => applyCommand(s, { unitId: u.id, ...c } as unknown as Command);
/** 벼림터와 장터가 나란히 있는 자리 */
const bench = (era: 0 | 1 | 2 = 2) => {
  const s = arena(), u = hero(s);
  done(s, 0, 'workshop', { x: -30, z: 48 }); done(s, 0, 'market', { x: -22, z: 48 });
  rich(s); s.civs[0].era = era; s.civs[0].techs = [...TECH]; u.pos = { x: -26, z: 48 }; u.foughtAt = u.hurtAt = -99;
  return { s, u, send: doer(s, u), stock: s.civs[0].stock, civ: s.civs[0], put: (...list: Gear[]) => { u.bag.push(...list); settleBag(s, u); return list.map(g => g.id!); } };
};
/** 네 사람이 두 문명 또는 한 문명에 나뉘어 있는 판 */
const four = (together: boolean) => {
  const ids: FactionId[] = ['moru', 'irang', 'seori', 'neoul'];
  const s = createGame({ seed: 11, difficulty: 'easy', civs: together ? [{ factionId: 'moru', heroes: 4 }, { factionId: 'irang', heroes: 0 }] : ids.map(factionId => ({ factionId, heroes: 1 })) } as Parameters<typeof createGame>[0]);
  s.units = s.units.filter(u => u.hero); for (const u of s.units) u.bot = null;
  rich(s);
  return { s, us: s.units };
};
const all = (s: GameState): Gear[] => [...s.units.flatMap(u => [...u.bag, ...WEAR_SLOTS.map(at => wornAt(u, at))]), ...s.civs.flatMap(c => [...(c.chest ?? []), ...(c.stall ?? []).map(x => x.gear)])].filter((g): g is Gear => !!g);

describe('가방의 칸', () => {
  it('놓은 자리를 지키고, 옮기고, 가지런히 한다', () => {
    const { u, send, put } = bench(), [a, b, c] = put(gear('axe1'), gear('blade1'), gear('body2'));
    expect(u.bag.map(g => g.cell)).toEqual([0, 1, 2]);
    expect(send({ type: 'arrange', id: a, cell: 9 })).toBeNull(); expect(u.bag.map(g => g.cell)).toEqual([9, 1, 2]);
    expect(send({ type: 'arrange', id: a, cell: 1 })).toBeNull(); expect(u.bag.map(g => g.cell)).toEqual([1, 9, 2]);
    expect(send({ type: 'arrange', id: b, cell: 16 })).toMatch('없는 칸');
    send({ type: 'lock', id: c, on: true }); send({ type: 'tidy' });
    expect(u.bag.map(g => g.cell)).toEqual([1, 0, 2]); // 무기, 도구 차례. 잠근 갑옷은 제자리에 있다.
  });
  it('가죽과 천으로 두 번 키운다', () => {
    const { s, u, send, stock, civ } = bench(0); expect(bagSize(u)).toBe(BAG); expect(send({ type: 'growBag' })).toMatch('돌터');
    civ.era = 1; const leather = stock.leather; expect(send({ type: 'growBag' })).toBeNull(); expect(bagSize(u)).toBe(20); expect(stock.leather).toBe(leather - 6);
    expect(send({ type: 'growBag' })).toMatch('큰길'); civ.era = 2; expect(send({ type: 'growBag' })).toBeNull(); expect(bagSize(u)).toBe(24); expect(send({ type: 'growBag' })).toMatch('더');
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
  it('빈자리가 없으면 보관함으로, 그것도 차면 재료로 돌아온다', () => {
    const { s, u, civ, stock, put } = bench(); u.gear.weapon = gear('blade1'); u.spare = { weapon: gear('bow1') }; put(...Array.from({ length: BAG }, () => gear('spear1')));
    expect(giveGear(s, u, gear('maul1'))).toBe('chest'); expect(civ.chest).toHaveLength(1);
    civ.chest = Array.from({ length: chestSize(s, 0) }, () => gear('axe1')); const stone = stock.stone;
    expect(giveGear(s, u, gear('maul1'))).toBe('melted'); expect(stock.stone).toBe(stone + 10); expect(s.events.at(-1)!.text).toMatch('녹였습니다');
  });
});

describe('걸치기', () => {
  it('두 벌을 맞바꾸고, 그동안은 때리지 못한다', () => {
    const { s, u, send } = bench(); u.gear.weapon = gear('blade1'); expect(send({ type: 'swapArms' })).toMatch('둘째');
    u.spare = { weapon: gear('bow1') }; expect(send({ type: 'swapArms' })).toBeNull(); expect(u.gear.weapon.item).toBe('bow1'); expect(u.spare!.weapon!.item).toBe('blade1');
    send({ type: 'swapArms' }); expect(u.gear.weapon.item).toBe('bow1'); // 바꿔 드는 중에는 또 바꾸지 않는다.
    expect(send({ type: 'skill', slot: 0 })).toMatch('바꿔');
    run(s, 0.4); send({ type: 'swapArms' }); run(s, 0.4); expect(u.gear.weapon.item).toBe('blade1');
    applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ attack: true }) }); run(s, 0.05); expect(u.act?.kind).toBe('swing');
    expect(send({ type: 'swapArms' })).toBeNull(); expect(u.gear.weapon.item).toBe('blade1'); // 휘두르던 것이 끝나면 이어서 바꾼다.
    applyCommand(s, { type: 'heroInput', unitId: u.id, input: input() }); run(s, 1.6); expect(u.gear.weapon.item).toBe('bow1');
  });
  it('싸우는 동안에는 갈아입지 못하지만 무기는 바꿔 든다', () => {
    const { s, u, send, put } = bench(); u.gear.body = gear('body1'); u.gear.weapon = gear('blade1'); u.spare = { weapon: gear('spear1') }; const [id] = put(gear('body2')); u.hurtAt = s.time;
    expect(send({ type: 'equip', index: 0, id })).toMatch('초 뒤'); expect(send({ type: 'unequip', slot: 'body' })).toMatch('초 뒤'); expect(send({ type: 'swapArms' })).toBeNull();
    run(s, 4.1); expect(send({ type: 'equip', index: 0, id })).toBeNull(); expect(u.gear.body!.item).toBe('body2');
  });
  it('벗으면 가방으로 가고 같은 장신구 둘은 찰 수 없다', () => {
    const { u, send, put } = bench(); u.gear.head = gear('head1'); expect(send({ type: 'unequip', slot: 'head', cell: 5 })).toBeNull(); expect(u.gear.head).toBeNull(); expect(u.bag[0].cell).toBe(5);
    expect(send({ type: 'unequip', slot: 'head' })).toMatch('없습니다');
    const [a, b, c] = put(gear('fang'), gear('shell'), gear('fang', { grade: 2 }));
    expect(send({ type: 'equip', index: 0, id: a })).toBeNull(); expect(send({ type: 'equip', index: 0, id: b })).toBeNull(); expect([u.gear.charm!.item, u.gear.charm2!.item]).toEqual(['fang', 'shell']);
    expect(send({ type: 'equip', index: 0, id: c, slot: 'charm2' })).toMatch('같은 장신구'); expect(send({ type: 'equip', index: 0, id: c, slot: 'head' })).toMatch('그 자리');
    expect(send({ type: 'equip', index: 0, id: c })).toBeNull(); expect(u.gear.charm!.grade).toBe(2);
  });
  it('헌것은 저절로 녹지만 잠갔거나 덤이 있거나 종류가 다르면 남는다', () => {
    const { u, send, put } = bench(), wear = (old: Gear, now: Gear) => { u.bag = []; u.gear.body = u.gear.weapon = null; u.spare = { weapon: null }; const at = old.item.startsWith('body') ? 'body' : 'weapon'; u.gear[at] = old; const [id] = put(now); expect(send({ type: 'equip', index: 0, id, slot: at })).toBeNull(); return u.bag.length; };
    expect(wear(gear('body1'), gear('body2'))).toBe(0); expect(wear(gear('body1', { lock: true }), gear('body2'))).toBe(1); expect(wear(gear('body1', { grade: 2, perks: ['thick'] }), gear('body2'))).toBe(1);
    expect(wear(gear('blade1'), gear('spear2'))).toBe(1); expect(wear(gear('body2'), gear('body1'))).toBe(1);
    send({ type: 'keepOld', on: true }); expect(wear(gear('body1'), gear('body2'))).toBe(1);
    expect(outdated(gear('blade1'), gear('blade1', { grade: 1 }))).toBe(true); expect(outdated(gear('blade1', { grade: 1 }), gear('blade1'))).toBe(false);
  });
  it('여럿을 한꺼번에 녹이고, 좋은 등급은 조금 더 돌려준다', () => {
    const { u, send, stock, put } = bench(); u.gear.weapon = gear('maul2'); const ids = put(gear('maul1'), gear('maul1'), gear('spear1'), gear('maul1', { lock: true }));
    expect(outdatedIn(u).map(g => g.id)).toEqual([ids[0], ids[1]]); const { stone } = stock;
    expect(send({ type: 'melt', ids })).toBeNull(); expect(u.bag.map(g => g.id)).toEqual([ids[3]]); expect(stock.stone).toBeGreaterThanOrEqual(stone + 20); expect(send({ type: 'melt', ids })).toMatch('잠근');
  });
  it('직업마다 마지막으로 차고 있던 것을 다시 입는다', () => {
    const { s, u, send, put } = bench(), job = (j: Job) => { u.pos = { x: -42, z: 48 }; expect(send({ type: 'setJob', job: j })).toBeNull(); };
    u.job = 'gatherer'; u.gear.weapon = gear('blade1'); u.gear.charm = gear('feather'); const [spear, fang] = put(gear('spear1'), gear('fang'));
    job('soldier'); send({ type: 'equip', index: 0, id: spear, slot: 'weapon' }); send({ type: 'equip', index: 0, id: fang, slot: 'charm' });
    job('gatherer'); expect(u.gear.weapon!.item).toBe('blade1'); expect(u.gear.charm!.item).toBe('feather');
    u.foughtAt = s.time; job('soldier'); expect(u.gear.weapon!.item).toBe('blade1'); run(s, 5.2); expect(u.gear.weapon!.item).toBe('spear1'); expect(u.gear.charm!.item).toBe('fang');
  });
});

describe('등급과 덤', () => {
  it('덤은 붙을 자리에만 붙고 겹치지 않는다', () => {
    const s = { rng: 5 };
    for (const item of ITEM_IDS) for (const grade of [0, 1, 2, 3] as Grade[]) for (let i = 0; i < 6; i++) { const got = rollPerks(s, item, grade); expect(got).toHaveLength(Math.min(perksFor(item).length, Math.max(0, grade - 1))); expect(new Set(got).size).toBe(got.length); expect(got.every(p => perksFor(item).includes(p))).toBe(true); }
    expect(PERK_IDS.every(p => PERKS[p].desc && ITEM_IDS.some(i => perksFor(i).includes(p)))).toBe(true);
  });
  it('덤이 능력치에 더해진다', () => {
    const { s, u } = bench(); u.gear.weapon = gear('blade2'); const plain = damageOf(s, u), hp = maxHpOf(s, u), guard = guardOf(u);
    u.gear.weapon.perks = ['sharp']; expect(damageOf(s, u) / plain).toBeCloseTo(1.06); u.gear.body = gear('body1'); const worn = maxHpOf(s, u); u.gear.body.perks = ['thick']; expect(maxHpOf(s, u)).toBe(worn + 12);
    expect(hp).toBeLessThan(worn); expect(guard).toBeLessThan(guardOf(u));
  });
  it('일반이 이어지면 다음은 고급 이상이다', () => {
    const { u, send, stock } = bench(); u.job = 'gatherer'; let row = 0;
    for (let i = 0; i < 80; i++) { u.gear.axe = null; send({ type: 'craft', item: 'axe1' }); row = u.gear.axe!.grade ? 0 : row + 1; expect(row).toBeLessThanOrEqual(PITY); stock.wood = stock.stone = 500; }
  });
  it('올려 벼리면 등급과 덤이 남고, 다시 새기면 고른 덤만 바뀐다', () => {
    const { u, send, stock, civ, put } = bench(1), g = gear('body1', { grade: 3, plus: 2, perks: ['thick', 'cozy'] }), [id] = put(g); u.job = 'gatherer';
    expect(send({ type: 'reforge', id })).toBeNull(); expect(g).toMatchObject({ item: 'body2', grade: 3, plus: 0, perks: ['thick', 'cozy'] }); expect(send({ type: 'reforge', id })).toMatch('큰길');
    civ.era = 2; expect(send({ type: 'reforge', id })).toBeNull(); expect(send({ type: 'reforge', id })).toMatch('굴뚝'); const [top] = put(gear('blade5')); expect(send({ type: 'reforge', id: top })).toMatch('더'); const gem = stock.gem;
    expect(send({ type: 'reroll', id, perk: 'cozy' })).toBeNull(); expect(g.perks).toEqual(['thick', 'knot']); expect(stock.gem).toBe(gem - 1); expect(send({ type: 'reroll', id, perk: 'cozy' })).toMatch('없는');
  });
  it('올려 벼리는 것이 새로 만드는 것보다 싸다', () => {
    const { u, send, stock, put } = bench(), [id] = put(gear('maul1')), before = { ...stock }; u.job = 'gatherer'; send({ type: 'reforge', id });
    for (const [k, n] of Object.entries(craftCost(u, 'maul2')) as ['wood', number][]) expect(before[k] - stock[k]).toBeLessThan(n);
  });
});

describe('쓰러졌을 때', () => {
  it('등짐만 떨어뜨리고 아무나 줍는다', () => {
    const { s, u, put } = bench(), foe = s.units.find(x => x.bot)!; startSiege(s); put(gear('body2')); u.gear.weapon = gear('blade1'); u.carry = { kind: 'wood', amount: 20 };
    foe.pos = { x: u.pos.x + 1, z: u.pos.z }; hurtUnit(s, u, { damage: 9999, civId: 1, by: foe, from: foe.pos }); expect(u.activity).toBe('down'); expect(u.carry).toBeNull(); expect(u.bag).toHaveLength(1); expect(u.gear.weapon.item).toBe('blade1');
    expect(s.drops).toMatchObject([{ kind: 'wood', amount: 20 }]); foe.carry = { kind: 'stone', amount: 3 };
    foe.hero = input({ work: true }); run(s, 0.1); expect(s.drops).toHaveLength(1); foe.carry = null; run(s, 0.1); expect(foe.carry).toMatchObject({ kind: 'wood', amount: 20 }); expect(s.drops).toEqual([]);
  });
  it('1분 뒤에 사라진다', () => { const { s } = bench(); s.drops = [{ id: 1, pos: { x: 0, z: 0 }, kind: 'wood', amount: 5, until: s.time + 60 }]; run(s, 58); expect(s.drops).toHaveLength(1); run(s, 4); expect(s.drops).toHaveLength(0); });
});

describe('보관함과 부탁', () => {
  it('우리 편만 화톳마루에서 맡기고 꺼내며, 둘이 함께 꺼내도 하나만 받는다', () => {
    const { s, us } = four(true), [a, b] = us, home = s.buildings.find(x => x.civId === 0 && x.type === 'hall')!.pos;
    a.bag = [gear('axe1'), gear('maul1', { lock: true })]; settleBag(s, a); const ids = a.bag.map(g => g.id!); a.pos = { x: home.x + 60, z: home.z }; expect(doer(s, a)({ type: 'stash', ids })).toMatch('화톳마루');
    for (const u of [a, b]) u.pos = { x: home.x + 7, z: home.z };
    expect(doer(s, a)({ type: 'stash', ids })).toBeNull(); expect(a.bag).toHaveLength(1); expect(s.civs[0].chest).toHaveLength(1);
    expect(doer(s, b)({ type: 'unstash', id: ids[0] })).toBeNull(); expect(doer(s, a)({ type: 'unstash', id: ids[0] })).toMatch('다른 사람'); expect(b.bag).toHaveLength(1);
  });
  it('부탁을 들어주면 이름표가 붙어 받을 사람만 꺼낸다', () => {
    const { s, us } = four(true), [a, b, c] = us, home = s.buildings.find(x => x.civId === 0 && x.type === 'hall')!.pos, shop = done(s, 0, 'workshop', { x: home.x + 14, z: home.z });
    s.civs[0].era = 2; s.civs[0].techs = [...TECH]; b.pos = { x: shop.pos.x + 4, z: shop.pos.z }; c.pos = { x: home.x + 7, z: home.z }; a.pos = { x: home.x + 70, z: home.z };
    const say = doer(s, a); expect(say({ type: 'ask', item: 'body2', on: true })).toBeNull(); say({ type: 'ask', item: 'axe2', on: true }); expect(say({ type: 'ask', item: 'maul2', on: true })).toMatch('2개');
    expect(doer(s, b)({ type: 'craft', item: 'maul2', for: a.id })).toMatch('부탁'); expect(doer(s, b)({ type: 'craft', item: 'body2', for: a.id })).toBeNull(); expect(s.civs[0].asks).toHaveLength(1);
    const g = s.civs[0].chest![0]; expect(g.keep!.unit).toBe(a.id); expect(doer(s, c)({ type: 'unstash', id: g.id })).toMatch('이름표'); expect(say({ type: 'unstash', id: g.id })).toBeNull(); expect(a.bag[0].keep).toBeUndefined();
    doer(s, b)({ type: 'craft', item: 'axe2', for: a.id }); const h = s.civs[0].chest![0]; s.time += CHEST.keep + 1; expect(doer(s, c)({ type: 'unstash', id: h.id })).toBeNull();
  });
  it('혼자면 부탁할 수 없다', () => { expect(bench().send({ type: 'ask', item: 'axe1', on: true })).toMatch('우리 편'); });
});

describe('장터에 내놓기', () => {
  const pair = () => { const { s, us } = four(false), [a, b, c] = us; [a, b, c].forEach((u, i) => { done(s, u.civId, 'market', { x: u.pos.x + 4, z: u.pos.z }); void i; }); return { s, a, b, c }; };
  it('다른 문명이 제 장터에서 사고, 둘이 다투면 먼저 온 쪽이 산다', () => {
    const { s, a, b, c } = pair(); a.bag = [gear('maul2', { grade: 2 })]; settleBag(s, a); const id = a.bag[0].id!, price = stallPrice(a.bag[0], 1);
    expect(doer(s, a)({ type: 'sell', id, price: 1 })).toBeNull(); const [x, y] = [s.civs[a.civId].stock.gold, s.civs[b.civId].stock.gold];
    expect(doer(s, b)({ type: 'buyGear', civ: a.civId, id })).toBeNull(); expect(doer(s, c)({ type: 'buyGear', civ: a.civId, id })).toMatch('팔렸');
    expect(s.civs[a.civId].stock.gold).toBe(x + price); expect(s.civs[b.civId].stock.gold).toBe(y - price); expect(b.bag[0]).toMatchObject({ item: 'maul2', grade: 2 });
  });
  it('공방전에는 다른 문명과 사고팔지 못하고, 우리 것은 도로 거둔다', () => {
    const { s, a, b } = pair(); a.bag = [gear('maul2')]; settleBag(s, a); const id = a.bag[0].id!; doer(s, a)({ type: 'sell', id, price: 0 }); startSiege(s);
    expect(doer(s, b)({ type: 'buyGear', civ: a.civId, id })).toMatch('공방전'); const gold = s.civs[a.civId].stock.gold; expect(doer(s, a)({ type: 'buyGear', civ: a.civId, id })).toBeNull(); expect(s.civs[a.civId].stock.gold).toBe(gold);
  });
  it('팔리지 않으면 떠돌이 상인이 가져간다. 만들어 되파는 것은 늘 손해다', () => {
    const { s, u, send, put, civ } = bench(), [id, locked] = put(gear('maul2'), gear('axe1', { lock: true })), g = u.bag[0]; expect(send({ type: 'sell', id: locked, price: 1 })).toMatch('잠근'); expect(send({ type: 'sell', id, price: 1 })).toBeNull();
    const gold = civ.stock.gold; run(s, STALL.seconds + 2); expect(civ.stall).toEqual([]); expect(civ.stock.gold).toBeGreaterThanOrEqual(gold + traderGold(g)); expect(traderGold(g)).toBeLessThan(stallPrice(g, 0));
  });
});

describe('의상', () => {
  it('모습만 바뀌고 능력은 그대로다', () => {
    const { s, u, send, stock } = bench(); u.gear.body = gear('body3'); run(s, 1.2); const hp = maxHpOf(s, u), damage = damageOf(s, u);
    expect(send({ type: 'dressUp', part: 'body', look: 'era1' })).toBeNull(); expect(shown(u)).toEqual({ era: 1, body: 0 }); expect(maxHpOf(s, u)).toBe(hp); expect(damageOf(s, u)).toBe(damage);
    expect(send({ type: 'dressUp', part: 'body', look: 'job-soldier' })).toMatch('숙련 3'); expect(send({ type: 'dressUp', part: 'head', look: 'era1' })).toMatch('없는');
    const { cloth } = stock; expect(send({ type: 'dressUp', part: 'dye', look: 'dye-moss' })).toBeNull(); expect(stock.cloth).toBe(cloth - 2); send({ type: 'dressUp', part: 'dye', look: null }); send({ type: 'dressUp', part: 'dye', look: 'dye-moss' }); expect(stock.cloth).toBe(cloth - 2);
    expect(send({ type: 'dressUp', part: 'body', look: null })).toBeNull(); expect(shown(u)).not.toHaveProperty('body'); expect(u.looks).toContain('body3'); expect(LOOK_IDS.length).toBeGreaterThan(20);
  });
});

describe('뒤섞어도', () => {
  it('장비가 겹치거나 말없이 사라지지 않고, 저장했다 불러와도 똑같이 흘러간다', () => {
    const { s, us } = four(true), home = s.buildings.find(x => x.civId === 0 && x.type === 'hall')!.pos;
    done(s, 0, 'market', { x: home.x + 11, z: home.z }); done(s, 0, 'workshop', { x: home.x + 7, z: home.z + 8 }); s.civs[0].era = 2; s.civs[0].techs = [...TECH]; s.camps = [];
    let copy = JSON.parse(JSON.stringify(s)) as GameState, seed = 3; const roll = (n: number) => { seed = (seed * 48271) % 2147483647; return seed % n; };
    for (let i = 0; i < 1500; i++) {
      const u = us[roll(4)]; u.pos = { x: home.x + 7, z: home.z + 1 }; copy.units.find(x => x.id === u.id)!.pos = { ...u.pos }; u.foughtAt = u.hurtAt = copy.units.find(x => x.id === u.id)!.foughtAt = copy.units.find(x => x.id === u.id)!.hurtAt = -99;
      const ids = all(s).map(g => g.id ?? 0), id = ids[roll(ids.length || 1)] ?? 0, slot = WEAR_SLOTS[roll(WEAR_SLOTS.length)], n = roll(13);
      const cmd = { unitId: u.id, ...[{ type: 'craft', item: ITEM_IDS[roll(ITEM_IDS.length)] }, { type: 'craft', item: ITEM_IDS[roll(ITEM_IDS.length)] }, { type: 'equip', index: roll(16) }, { type: 'equip', index: 0, id, slot }, { type: 'unequip', slot, cell: roll(20) }, { type: 'swapArms' }, { type: 'arrange', id, cell: roll(20) }, { type: 'tidy' }, { type: 'stash', ids: [id] }, { type: 'unstash', id }, { type: 'sell', id, price: roll(3) }, { type: 'buyGear', civ: 0, id }, { type: 'setJob', job: (['gatherer', 'soldier', 'crafter', 'builder'] as Job[])[roll(4)] }][n] } as Command;
      const made = s.civs[0].deeds.crafted, before = all(s).length, told = s.events.at(-1)?.id ?? 0, r = applyCommand(s, cmd); expect(applyCommand(copy, cmd)).toBe(r);
      for (const x of s.units) settleBag(s, x); for (const x of copy.units) settleBag(copy, x);
      const after = all(s); expect(new Set(after.map(g => g.id)).size).toBe(after.length);
      const lost = before + (s.civs[0].deeds.crafted - made) - after.length; expect(lost).toBeGreaterThanOrEqual(0); if (lost) expect(s.events.some(e => e.id > told && e.text.includes('녹였'))).toBe(true); // 사라졌으면 녹인 것이고, 꼭 알린다.
      for (const x of s.units) { expect(x.bag.length).toBeLessThanOrEqual(bagSize(x)); expect(new Set(x.bag.map(g => g.cell)).size).toBe(x.bag.length); }
      if (i % 50 === 0) { step(s, 0.05); step(copy, 0.05); rich(s); rich(copy); copy = JSON.parse(JSON.stringify(copy)); }
    }
    expect(JSON.parse(JSON.stringify(s))).toEqual(copy); expect(all(s).length).toBeGreaterThan(20); void gearWorth;
  });
});

describe('AI의 장비 장터', () => {
  it('헌것은 내놓고, 다른 문명이 내놓은 더 좋은 것을 산다', () => {
    const s = game(5), bot = rivalHero(s), civ = s.civs[bot.civId], home = hall(s, bot.civId).pos, us = s.civs[0];
    civ.era = 1; us.era = 1; civ.techs = [...TECH]; for (const k of ['gold', 'food', 'wood', 'stone'] as const) civ.stock[k] = 900;
    done(s, bot.civId, 'market', { x: home.x + 12, z: home.z }); done(s, bot.civId, 'workshop', { x: home.x, z: home.z + 14 });
    bot.gear.weapon = gear('blade2', { grade: 1 }); bot.gear.head = gear('head1'); bot.keepOld = true; bot.bag = [gear('blade1'), gear('blade1')]; bot.fed = 100; settleBag(s, bot);
    us.stall = [{ gear: gear('head2', { id: 90001, grade: 2 }), price: 60, until: 9999, by: hero(s).id }, { gear: gear('body1', { id: 90002 }), price: 99999, until: 9999, by: hero(s).id }];
    let sold = 0; for (let i = 0; i < 120 && (us.stall.length > 1 || !sold); i++) { run(s, 1); sold = Math.max(sold, civ.stall?.length ?? 0); }
    expect(sold).toBeGreaterThan(0); expect(us.stall.map(x => x.gear.id)).toEqual([90002]);
    run(s, 8); expect(bot.gear.head?.id).toBe(90001);
  });
});

describe('총에 남은 알', () => {
  const shoot = (s: GameState, u: Unit) => { applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ attack: true, aiming: true, aim: { x: 1, z: 0 } }) }); step(s, 1 / 30); applyCommand(s, { type: 'heroInput', unitId: u.id, input: input() }); };
  const swap = (s: GameState, u: Unit) => { expect(doer(s, u)({ type: 'swapArms' })).toBeNull(); run(s, 0.5); };
  it('두 총을 바꿔 들어도 저마다 남은 알이 그대로고, 공짜로 채워지지 않는다', () => {
    const { s, u } = bench(); u.ammo = 20; u.gear.weapon = gear('auto5', { load: 7 }); u.spare = { weapon: gear('pistol4', { load: 2 }) }; settleBag(s, u);
    swap(s, u); expect([u.gear.weapon!.item, roundsOf(u)]).toEqual(['pistol4', 2]);
    shoot(s, u); expect(roundsOf(u)).toBe(1); run(s, 0.6);
    swap(s, u); expect([u.gear.weapon!.item, roundsOf(u)]).toEqual(['auto5', 7]); swap(s, u); expect(roundsOf(u)).toBe(1); expect(u.ammo).toBe(20);
  });
  it('채우던 것은 바꿔 들면 멈추고, 넣은 알과 남은 총알은 맞다', () => {
    const { s, u, send } = bench(); u.ammo = 20; u.gear.weapon = gear('auto5', { load: 6 }); u.spare = { weapon: gear('blade2') }; settleBag(s, u);
    expect(send({ type: 'reload' })).toBeNull(); run(s, 1); expect(u.filling).toBe(true);
    swap(s, u); expect(u.filling).toBe(false); run(s, 4); swap(s, u); expect([roundsOf(u), u.ammo]).toEqual([6, 20]);
    expect(send({ type: 'reload' })).toBeNull(); run(s, 2.6); expect([roundsOf(u), u.ammo]).toEqual([24, 17]);
  });
  it('한 발씩 재는 총은 쏘고 넣으면 비어 있고, 꺼내면 처음부터 다시 잰다', () => {
    const { s, u } = bench(); u.ammo = 5; u.gear.weapon = gear('rifle4'); u.spare = { weapon: gear('gun3') }; settleBag(s, u);
    shoot(s, u); expect(u.ammo).toBe(4); run(s, 0.6); swap(s, u);
    expect(u.gear.weapon!.item).toBe('gun3'); expect(loaded(u, s.time)).toBe(true); // 쏘지 않은 총은 재어져 있다.
    run(s, 5); swap(s, u); expect(u.gear.weapon!.item).toBe('rifle4'); expect(loaded(u, s.time)).toBe(false); // 넣어 둔 동안에는 재지지 않는다.
    run(s, armsOf(u).reload!); expect(loaded(u, s.time)).toBe(true); swap(s, u); swap(s, u); expect(loaded(u, s.time)).toBe(true);
  });
  it('저격총을 쏘고 넣었다 꺼내도 다음 알까지의 시간은 줄지 않고, 다른 총을 막지도 않는다', () => {
    const { s, u } = bench(); u.ammo = 5; u.gear.weapon = gear('sniper5'); u.spare = { weapon: gear('pistol4') }; settleBag(s, u);
    shoot(s, u); const next = u.fireAt!; run(s, 0.6); swap(s, u); expect(loaded(u, s.time)).toBe(true);
    swap(s, u); expect(u.gear.weapon!.item).toBe('sniper5'); expect(s.time).toBeLessThan(next); expect(loaded(u, s.time)).toBe(false); run(s, next - s.time + 0.1); expect(loaded(u, s.time)).toBe(true);
  });
  it('가방, 보관함, 장터를 오가도 남은 알이 그대로다', () => {
    const s = four(false).s, [a, b] = s.units, base = hall(s, a.civId).pos, there = hall(s, b.civId).pos;
    done(s, a.civId, 'market', { x: base.x + 12, z: base.z }); done(s, b.civId, 'market', { x: there.x + 12, z: there.z });
    a.pos = { x: base.x + 6, z: base.z }; b.pos = { x: there.x + 6, z: there.z }; a.foughtAt = a.hurtAt = b.foughtAt = b.hurtAt = -99;
    const A = doer(s, a), B = doer(s, b); a.gear.weapon = gear('auto5', { load: 9 }); a.bag = []; settleBag(s, a); const id = a.gear.weapon.id!;
    expect(A({ type: 'unequip', slot: 'weapon' })).toBeNull(); expect(a.bag[0].load).toBe(9);
    expect(A({ type: 'stash', ids: [id] })).toBeNull(); const saved = JSON.parse(JSON.stringify(s)) as GameState; expect(saved.civs[a.civId].chest![0].load).toBe(9);
    expect(A({ type: 'unstash', id })).toBeNull(); expect(A({ type: 'sell', id, price: 0 })).toBeNull();
    expect(B({ type: 'buyGear', civ: a.civId, id })).toBeNull(); b.gear.weapon = null;
    expect(B({ type: 'equip', index: 0, id, slot: 'weapon' })).toBeNull(); expect([b.gear.weapon!.item, roundsOf(b)]).toEqual(['auto5', 9]);
  });
  it('AI는 총알이 떨어지면 둘째 무기를 들고, 총알이 생기면 총을 다시 든다', () => {
    const s = game(5), bot = rivalHero(s); bot.gear.weapon = gear('auto5', { load: 0 }); bot.spare = { weapon: gear('blade3') }; bot.ammo = 0; settleBag(s, bot);
    run(s, 12); expect(bot.gear.weapon!.item).toBe('blade3'); bot.ammo = 20; run(s, 12); expect(bot.gear.weapon!.item).toBe('auto5');
  });
});

describe('빠른 칸의 수류탄', () => {
  it('처음에는 4 물약, 5 음식, 6 수류탄, 7 돌던지기이고, 옮기거나 비울 수 있다', () => {
    const { u, send } = bench(); expect(BELT).toEqual(['potion', 'meal', 'bomb', 'stone']);
    expect(send({ type: 'belt', key: 0, what: 'bomb' })).toBeNull(); expect(u.belt).toEqual(['bomb', 'meal', 'potion', 'stone']);
    expect(send({ type: 'throw' })).toMatch('없습니다'); u.bombs = 1; expect(send({ type: 'throw' })).toBeNull();
    expect(readCommand({ type: 'belt', key: 2, what: 'bomb' }, { unitId: u.id, civId: 0, allies: [] })).toMatchObject({ what: 'bomb' }); expect(readCommand({ type: 'belt', key: 2, what: 'nope' }, { unitId: u.id, civId: 0, allies: [] })).toBeNull();
  });
});
