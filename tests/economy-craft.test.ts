import { describe, expect, it } from 'vitest';
import { craftCost, gradeOdds, hastenRefine } from '../src/sim/craft';
import { LOT, PRICES } from '../src/sim/goods';
import { BAG } from '../src/sim/items';
import { lotPrice, MARKET, priceOf } from '../src/sim/trade';
import { applyCommand } from '../src/sim/step';
import type { Command, Good, ItemId, Job, Slot, TechId } from '../src/sim/types';
import { arena, done, hero, input, rich, run } from './helpers';

const bench = (era: 0 | 1 | 2 = 2, techs: TechId[] = ['fire', 'frame', 'cord', 'kiln', 'bronze', 'ironwork', 'gunpowder', 'trade']) => {
  const s = arena(), u = hero(s), b = done(s, 0, 'workshop', { x: -30, z: 48 });
  rich(s); s.civs[0].era = era; s.civs[0].techs = [...techs]; u.pos = { x: -26, z: 48 };
  const send = (c: Record<string, unknown>): string | null => applyCommand(s, { unitId: u.id, ...c } as unknown as Command);
  return { s, u, b, send, stock: s.civs[0].stock, craft: (item: ItemId | 'potion' | 'ammo', gem = false) => send({ type: 'craft', item, gem }) };
};

describe('가공', () => {
  it('재료를 넣고 시간이 지나면 하나씩 나온다', () => {
    const { s, b, send, stock } = bench();
    expect(send({ type: 'refine', good: 'plank', count: 5 })).toBeNull();
    run(s, 5.1); expect(stock.plank).toBe(5002); expect(b.queue[0].left).toBe(3);
    run(s, 10); expect(stock.plank).toBe(5005); expect(stock.wood).toBe(4985); expect(b.queue).toEqual([]); expect(s.civs[0].deeds.refined).toBe(5);
  });
  it('장인이 곁에 있으면 더 빠르고, 함께 두드리면 더욱 빠르다', () => {
    const made = (job: Job, help: boolean) => { const { s, u, send } = bench(); u.job = job; send({ type: 'refine', good: 'steel', count: 50 }); if (help) { u.pos = { x: -26.2, z: 48 }; applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ work: true }) }); } run(s, 40); return s.civs[0].deeds.refined; };
    const plain = made('gatherer', false), crafter = made('crafter', false), both = made('crafter', true);
    expect(crafter).toBeGreaterThan(plain); expect(both).toBeGreaterThan(crafter);
  });
  it('재료가 떨어지면 기다리면서 다음 것을 만들고, 채워지면 이어 간다', () => {
    const { s, b, send, stock } = bench(); stock.stone = 3;
    send({ type: 'refine', good: 'brick', count: 3 }); send({ type: 'refine', good: 'cloth', count: 2 });
    run(s, 20); expect(stock.brick).toBe(5001); expect(stock.cloth).toBe(5002); expect(b.queue).toEqual([{ good: 'brick', left: 2, wait: 0 }]);
    stock.stone = 6; run(s, 10); expect(stock.brick).toBe(5003); expect(stock.stone).toBe(0);
  });
  it('취소하면 만들던 재료를 돌려받는다', () => {
    const { s, b, send, stock } = bench(); send({ type: 'refine', good: 'steel', count: 4 }); run(s, 1.1); expect(stock.iron).toBe(4997);
    expect(send({ type: 'refine', good: 'steel', count: 0 })).toBeNull(); expect(stock.iron).toBe(5000); expect(stock.wood).toBe(5000); expect(b.queue).toEqual([]);
    expect(send({ type: 'refine', good: 'steel', count: 0 })).toMatch('줄에 없는');
  });
  it('안 되는 까닭을 알려 준다', () => {
    const { u, send, stock } = bench(0, []);
    expect(send({ type: 'refine', good: 'plank', count: 1 })).toMatch('짜맞춤'); expect(send({ type: 'refine', good: 'steel', count: 1 })).toMatch('큰길');
    expect(send({ type: 'refine', good: 'wood', count: 1 })).toMatch('없는 재료'); expect(send({ type: 'refine', good: 'plank', count: 1.5 })).toMatch('수가');
    const b = bench(); b.stock.wood = 1; expect(b.send({ type: 'refine', good: 'plank', count: 1 })).toMatch('모자랍니다');
    u.pos = { x: 0, z: 0 }; expect(send({ type: 'refine', good: 'plank', count: 1 })).toMatch('벼림터'); expect(stock.wood).toBe(5000);
  });
  it('빠른 손처럼 한꺼번에 앞당길 수 있다', () => {
    const { s, b, send, stock } = bench(); send({ type: 'refine', good: 'plank', count: 20 }); hastenRefine(s, b, 22.1); expect(stock.plank).toBe(5010);
  });
});

describe('장비 만들기', () => {
  it('재료를 쓰고 만들며 빈자리에는 바로 찬다. 무기는 가방에 넣는다', () => {
    const { u, craft, stock, send, s } = bench();
    expect(craft('blade1')).toBeNull(); expect(u.gear.weapon!.item).toBe('blade1'); expect(stock.wood).toBe(4990);
    expect(craft('spear1')).toBeNull(); expect(u.gear.weapon!.item).toBe('blade1'); expect(u.spare!.weapon!.item).toBe('spear1'); // 다른 종류의 무기는 둘째 자리로 간다.
    expect(craft('maul1')).toBeNull(); expect(u.bag).toHaveLength(1);
    expect(send({ type: 'equip', index: 0, slot: 'weapon' })).toBeNull(); expect(u.gear.weapon!.item).toBe('maul1'); expect(u.bag[0].item).toBe('blade1');
    expect(s.civs[0].deeds.crafted).toBe(3); expect(send({ type: 'equip', index: 9 })).toMatch('가방');
  });
  it('갈아입어도 체력 비율은 그대로다', () => {
    const { s, u, craft, send } = bench(); u.keepOld = true; craft('body1'); craft('body3'); run(s, 0.1); u.hp = u.maxHp / 2; u.foughtAt = s.time - 4.5;
    for (let i = 0; i < 6; i++) { expect(send({ type: 'equip', index: 0 })).toBeNull(); run(s, 0.05); u.foughtAt = s.time - 4.5; }
    expect(u.hp / u.maxHp).toBeCloseTo(0.5, 5);
  });
  it('장인은 재료를 덜 쓴다. 별돌은 아끼지 못한다', () => {
    const { u } = bench(); u.job = 'gatherer'; const plain = craftCost(u, 'body3'); u.job = 'crafter'; u.mastery.crafter = 700;
    expect(craftCost(u, 'body3').steel!).toBeLessThan(plain.steel!); expect(craftCost(u, 'fang', true).gem).toBe(3);
  });
  it('등급 확률은 숙련, 별돌, 진영 버릇으로 좋아지고 합이 1이다', () => {
    const { s, u } = bench(); u.job = 'crafter';
    const good = (gem = false) => { const o = gradeOdds(s, u, gem); expect(o.reduce((a, b) => a + b)).toBeCloseTo(1); expect(Math.min(...o)).toBeGreaterThanOrEqual(0); return o[2] + o[3]; };
    const a = good(), withGem = good(true); u.mastery.crafter = 700; const master = good(); s.civs[0].factionId = 'seori'; const china = good(); good(true);
    expect(withGem).toBeGreaterThan(a); expect(master).toBeGreaterThan(withGem); expect(china).toBeGreaterThan(master);
  });
  it('많이 만들면 실제로 나온 등급이 확률과 비슷하고, 같은 씨앗이면 같다', () => {
    const roll = () => { const { s, u, craft } = bench(); u.job = 'crafter'; u.mastery.crafter = 900; const n = [0, 0, 0, 0], want = gradeOdds(s, u); for (let i = 0; i < 600; i++) { u.bag = []; u.gear.axe = null; craft('axe1'); n[u.gear.axe!.grade]++; s.civs[0].stock.wood = s.civs[0].stock.stone = 500; } return { n, want }; };
    const { n, want } = roll(); expect(roll().n).toEqual(n);
    want.forEach((p, i) => expect(Math.abs(n[i] / 600 - p)).toBeLessThan(0.07));
  });
  it('최고급을 만들면 문화가 쌓인다', () => {
    const { s, u, craft } = bench(); u.job = 'crafter'; u.mastery.crafter = 700;
    for (let i = 0; i < 40 && u.gear.axe?.grade !== 3; i++) { u.gear.axe = null; craft('axe1', true); }
    expect(u.gear.axe!.grade).toBe(3); expect(s.civs[0].culture).toBeGreaterThanOrEqual(6);
  });
  it('기술, 시대, 자리, 가방을 살핀다', () => {
    const a = bench(0, []); expect(a.craft('blade2')).toMatch('돌터'); expect(a.craft('bow1')).toMatch('매듭'); expect(a.craft('potion')).toMatch('불 다루기');
    const b = bench(); b.craft('blade1'); b.craft('bow1'); b.u.bag = Array.from({ length: BAG }, () => ({ item: 'spear1', plus: 0, grade: 0 as const })); const wood = b.stock.wood;
    expect(b.craft('maul1')).toMatch('가방'); expect(b.stock.wood).toBe(wood); expect(b.craft('axe1')).toBeNull();
    b.u.pos = { x: 0, z: 0 }; expect(b.craft('pick1')).toMatch('벼림터'); expect(b.craft('nope' as ItemId)).toMatch('없는');
  });
  it('물약과 총알은 정해진 만큼만 든다', () => {
    const { u, craft } = bench(); for (let i = 0; i < 5; i++) expect(craft('potion')).toBeNull(); expect(craft('potion')).toMatch('더 들 수'); expect(u.potions).toBe(5);
    for (let i = 0; i < 4; i++) expect(craft('ammo')).toBeNull(); expect(u.ammo).toBe(40); expect(craft('ammo')).toMatch('더 들 수');
  });
  it('벼리기는 세 번까지이고 갈수록 비싸다', () => {
    const { u, craft, send, stock } = bench(), temper = (slot: Slot) => send({ type: 'temper', slot }); u.job = 'gatherer';
    expect(temper('weapon')).toMatch('없습니다'); craft('blade1'); const gold = [stock.gold];
    for (let i = 0; i < 3; i++) { expect(temper('weapon')).toBeNull(); gold.push(stock.gold); }
    expect(gold[1] - gold[2]).toBeGreaterThan(gold[0] - gold[1]); expect(u.gear.weapon!.plus).toBe(3); expect(temper('weapon')).toMatch('더 벼릴');
    craft('fang'); expect(temper('charm')).toMatch('장신구');
  });
  it('녹이면 재료 일부를 돌려받는다', () => {
    const { u, send, stock } = bench(); u.bag = [{ item: 'maul1', plus: 0, grade: 0 }];
    expect(send({ type: 'discard', index: 0 })).toBeNull(); expect(stock.stone).toBe(5010); expect(stock.wood).toBe(5006); expect(u.bag).toEqual([]);
  });
});

describe('장터', () => {
  const stall = () => { const t = bench(); done(t.s, 0, 'market', { x: -30, z: 58 }); t.u.pos = { x: -26, z: 58 }; return { ...t, civ: t.s.civs[0], trade: (good: Good, buy: boolean) => t.send({ type: 'trade', good, buy }) }; };
  it('사면 오르고 팔면 내리고 천천히 돌아온다', () => {
    const { s, civ, trade, stock } = stall(), base = PRICES.wood!;
    const cost = lotPrice(civ, 'wood', true); expect(trade('wood', true)).toBeNull(); expect(stock.wood).toBe(5000 + LOT.wood!); expect(stock.gold).toBe(5000 - cost);
    const high = priceOf(civ, 'wood'); expect(high).toBeGreaterThan(base); run(s, 120); expect(priceOf(civ, 'wood')).toBeLessThan(high); expect(priceOf(civ, 'wood')).toBeGreaterThanOrEqual(base);
    trade('stone', false); expect(priceOf(civ, 'stone')).toBeLessThan(PRICES.stone!);
    for (let i = 0; i < 60; i++) trade('stone', false); expect(priceOf(civ, 'stone')).toBeCloseTo(PRICES.stone! * MARKET.min);
  });
  it('샀다 바로 팔면 어느 물건이든 손해다', () => {
    for (const good of Object.keys(PRICES) as Good[]) for (const level of [1, 2, 3]) { // 모든 물건이 나오는 마지막 시대에서 본다.
      const { s, civ, trade, stock } = stall(); civ.era = 4; s.buildings.at(-1)!.level = level; const gold = stock.gold;
      expect(trade(good, true)).toBeNull(); expect(trade(good, false)).toBeNull(); expect(stock.gold, good + level).toBeLessThan(gold);
    }
  });
  it('금과 물건이 모자라거나 장터가 멀면 거절한다', () => {
    const { u, civ, trade, stock } = stall(); stock.gold = 0; expect(trade('wood', true)).toMatch('금이'); stock.wood = 3; expect(trade('wood', false)).toMatch('있어야');
    stock.gold = 500; civ.era = 1; expect(trade('steel', true)).toMatch('큰길'); expect(trade('gold', true)).toMatch('없는'); u.pos = { x: 0, z: 0 }; expect(trade('wood', true)).toMatch('장터');
  });
});
