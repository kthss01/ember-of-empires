import { describe, expect, it } from 'vitest';
import { CARD_IDS, CARDS, cardText, SUIT_IDS } from '../src/sim/card-list';
import { activeCards, autoFill, bodySlots, campCards, cardGuard, cardSum, deal, eraCards, GUARD_MAX, heroLevel, jobShare, jobSlots, LEVEL, OFFER, potSize, SIDE, sideOf, stepCards } from '../src/sim/cards';
import { MASTERY, TICK } from '../src/sim/config';
import { SKILLS } from '../src/sim/items';
import { skillAt } from '../src/sim/skills';
import { damageOf, gatherRate, level, maxHpOf, speedOf, train } from '../src/sim/stats';
import { applyCommand, step } from '../src/sim/step';
import type { CardId, CardSkill, GameState, Job, Unit } from '../src/sim/types';
import { arena, game, hall, hero, rich, rivalHero, run } from './helpers';

const ranks = (u: Unit, g: number, b = g, c = g, s = g): void => { u.mastery = { gatherer: MASTERY[g - 1], builder: MASTERY[b - 1], crafter: MASTERY[c - 1], soldier: MASTERY[s - 1] }; };
/** 불 곁에 선 사람 */
function home(): { s: GameState; u: Unit } { const s = arena(), u = hero(s), h = hall(s).pos; u.pos = { x: h.x + 5, z: h.z }; u.cards!.offers = []; u.foughtAt = -99; return { s, u }; }
const give = (u: Unit, ...ids: CardId[]): void => { for (const id of ids) u.cards!.own[id] = (u.cards!.own[id] ?? 0) + 1; };
const card = (s: GameState, u: Unit, act: 'pick' | 'gold' | 'reroll' | 'slot' | 'clear' | 'auto', more: { index?: number; card?: CardId; job?: Job } = {}) => applyCommand(s, { type: 'card', unitId: u.id, act, ...more });

describe('카드의 표', () => {
  it('쉰 장이고, 결이 고르게 나뉘며, 이름과 설명이 겹치지 않는다', () => {
    expect(CARD_IDS).toHaveLength(50); expect(new Set(CARD_IDS.map(id => CARDS[id].name)).size).toBe(50);
    for (const suit of SUIT_IDS) { const n = CARD_IDS.filter(id => CARDS[id].suit === suit).length; expect(n).toBeGreaterThanOrEqual(12); expect(n).toBeLessThanOrEqual(13); }
    for (const id of CARD_IDS) for (const n of [1, 2, 3]) expect(cardText(id, n), id).not.toMatch(/[{}]|NaN|undefined/);
    expect(cardText('eye', 3)).toBe('피해 +7.2%'); expect(cardText('hide')).toBe('체력 +14');
  });
  it('무기마다 바뀌지 않는 자리가 하나는 남는다', () => {
    for (const w of ['blade', 'spear', 'cleaver', 'maul', 'bow', 'gun']) expect(CARD_IDS.filter(id => CARDS[id].weapon === w)).toHaveLength(2);
    for (const id of CARD_IDS) if (CARDS[id].kind === 'skill') expect(SKILLS[id as CardSkill]).toBeTruthy();
  });
});

describe('레벨과 직업', () => {
  it('일한 만큼 그릇이 차고, 가득 차면 레벨이 오르며 석 장이 나온다', () => {
    const { s, u } = home(); u.job = 'gatherer';
    train(u, 'builder', potSize(1) - 1); stepCards(s); expect(heroLevel(u)).toBe(1); expect(u.mastery.builder).toBeCloseTo((potSize(1) - 1) * SIDE.other);
    const hp = maxHpOf(s, u); train(u, 'gatherer', 2); stepCards(s);
    expect(heroLevel(u)).toBe(2); expect(u.cards!.pot).toBeCloseTo(1); expect(u.cards!.offers).toHaveLength(1); expect(maxHpOf(s, u)).toBe(hp + LEVEL.hp);
  });
  it('30레벨이 끝이지만 카드는 계속 나온다', () => {
    const { s, u } = home(); u.cards!.level = 30; train(u, 'gatherer', potSize(30) + 1); stepCards(s); expect(heroLevel(u)).toBe(30); expect(u.cards!.offers).toHaveLength(1);
  });
  it('많이 뒤처지면 그릇이 빨리 찬다', () => {
    const { s, u } = home(); rivalHero(s).cards!.level = 6; stepCards(s); expect(u.cards!.boost).toBe(1.25);
    rivalHero(s).cards!.level = 12; stepCards(s); train(u, 'gatherer', 10); expect(u.cards!.pot).toBeCloseTo(15); rivalHero(s).cards!.level = 2; stepCards(s); expect(u.cards!.boost).toBeUndefined();
  });
  it('싸움 연습에서는 레벨이 오르지 않는다', () => { const { s, u } = home(); s.mode = 'duel'; train(u, 'soldier', 999); stepCards(s); expect(heroLevel(u)).toBe(1); });
  it('전사의 솜씨는 전사일 때만, 부직업이면 절반 붙는다', () => {
    const { s, u } = home(); ranks(u, 3); u.job = 'soldier'; const full = damageOf(s, u); u.job = 'gatherer'; const none = damageOf(s, u); u.cards!.side = 'soldier'; const half = damageOf(s, u);
    expect(full / none).toBeGreaterThan(1.2); expect(half).toBeGreaterThan(none * 1.05); expect(half).toBeLessThan(none + (full - none) * 0.55);
    expect(jobShare(u, 'soldier')).toBe(0.5); expect(jobShare(u, 'builder')).toBe(0);
  });
  it('부직업은 화톳마루 곁에서, 3단계와 2단계가 되어야 둔다', () => {
    const { s, u } = home(); u.job = 'gatherer'; ranks(u, 2, 2); const side = (job: Job | null) => applyCommand(s, { type: 'sideJob', unitId: u.id, job });
    expect(side('builder')).toMatch('3단계'); ranks(u, 3, 1); expect(side('builder')).toMatch('2단계'); ranks(u, 3, 2); expect(side('gatherer')).toMatch('다른 직업');
    const at = u.pos; u.pos = { x: at.x + 60, z: at.z }; expect(side('builder')).toMatch('화톳마루'); u.pos = at; expect(side('builder')).toBeNull(); expect(sideOf(u)).toBe('builder');
  });
  it('들에서도 맞바꾸되 30초에 한 번이고, 싸우는 중에는 안 된다', () => {
    const { s, u } = home(); u.job = 'gatherer'; ranks(u, 3, 2); u.cards!.side = 'builder'; u.pos = { x: 0, z: 0 }; const swap = () => applyCommand(s, { type: 'swapJob', unitId: u.id });
    u.foughtAt = s.time; expect(swap()).toMatch('싸움'); u.foughtAt = -99; expect(swap()).toBeNull(); expect([u.job, sideOf(u)]).toEqual(['builder', 'gatherer']);
    expect(swap()).toMatch('초 뒤'); run(s, SIDE.rest + 0.1); expect(swap()).toBeNull(); expect(u.job).toBe('gatherer');
  });
  it('늦게 배우는 직업은 숙련이 1.5배로 쌓인다', () => {
    const { u } = home(); ranks(u, 1, 1, 1, 4); u.job = 'builder'; const n = u.mastery.builder; train(u, 'builder', 10); expect(u.mastery.builder - n).toBeCloseTo(15);
    u.job = 'soldier'; const m = u.mastery.soldier; train(u, 'soldier', 10); expect(u.mastery.soldier - m).toBeCloseTo(10);
  });
  it('직업을 바꾸면 그 직업의 판이 펼쳐지고, 처음이면 몸 칸만 베껴 온다', () => {
    const { s, u } = home(); u.job = 'gatherer'; give(u, 'hide', 'pickaxe', 'hammer'); card(s, u, 'slot', { card: 'hide' }); card(s, u, 'slot', { card: 'pickaxe' });
    expect(activeCards(u).sort()).toEqual(['hide', 'pickaxe']); applyCommand(s, { type: 'setJob', unitId: u.id, job: 'builder' }); expect(activeCards(u)).toEqual(['hide']);
    card(s, u, 'slot', { card: 'hammer' }); applyCommand(s, { type: 'setJob', unitId: u.id, job: 'gatherer' }); expect(activeCards(u).sort()).toEqual(['hide', 'pickaxe']);
  });
});

describe('카드 고르기', () => {
  it('판을 시작하면 모두 한 번 고른다', () => { const s = game(3); for (const u of s.units) if (u.kind === 'hero') { expect(u.cards!.offers).toHaveLength(1); expect(u.cards!.offers[0].cards).toHaveLength(OFFER.size); } else expect(u.cards).toBeUndefined(); });
  it('석 장은 서로 다르고, 다른 문명의 것과 아직 없는 시대의 것, 들어 본 적 없는 무기의 것은 나오지 않는다', () => {
    const { s, u } = home(); u.job = 'gatherer'; const seen = new Set<CardId>();
    for (let i = 0; i < 400; i++) { deal(s, u, 'level'); const { cards } = u.cards!.offers.pop()!; expect(new Set(cards).size).toBe(3); for (const id of cards) { seen.add(id); const c = CARDS[id]; expect(!c.civ || c.civ === s.civs[0].factionId).toBe(true); expect(!c.weapon || c.weapon === 'blade', id).toBe(true); } }
    expect(seen.size).toBeGreaterThan(30);
  });
  it('하던 일의 카드가 더 자주 나온다', () => {
    const { s, u } = home(); u.job = 'builder'; let own = 0, other = 0;
    for (let i = 0; i < 300; i++) { u.cards!.work = { builder: 50 }; deal(s, u, 'level'); for (const id of u.cards!.offers.pop()!.cards) if (CARDS[id].job === 'builder') own++; else if (CARDS[id].job === 'crafter') other++; }
    expect(own).toBeGreaterThan(other * 2);
  });
  it('고르면 가지고, 맞는 빈 칸이 있으면 바로 꽂힌다', () => {
    const { s, u } = home(); u.job = 'gatherer'; u.cards!.offers = [{ cards: ['pickaxe', 'hide', 'eye'], from: 'level' }]; const rate = gatherRate(s, u, 'wood');
    expect(card(s, u, 'pick', { index: 5 })).toMatch('없는'); expect(card(s, u, 'pick', { index: 0 })).toBeNull(); expect(gatherRate(s, u, 'wood')).toBeGreaterThan(rate * 1.03); expect(card(s, u, 'pick', { index: 0 })).toMatch('고를 카드');
  });
  it('싸우는 중에 고르면 가지기만 한다', () => { const { s, u } = home(); u.foughtAt = s.time; u.cards!.offers = [{ cards: ['hide'], from: 'level' }]; expect(card(s, u, 'pick', { index: 0 })).toBeNull(); expect(activeCards(u)).toEqual([]); expect(u.cards!.own.hide).toBe(1); });
  it('금으로 받거나, 별돌로 다시 뽑는다', () => {
    const { s, u } = home(), stock = s.civs[0].stock; stock.gold = 0; stock.gem = 0; deal(s, u, 'level'); deal(s, u, 'level'); expect(card(s, u, 'gold')).toBeNull(); expect(stock.gold).toBe(OFFER.gold);
    const was = u.cards!.offers[0].cards; expect(card(s, u, 'reroll')).toMatch('별돌'); stock.gem = 1; expect(card(s, u, 'reroll')).toBeNull(); expect(stock.gem).toBe(0); for (const id of u.cards!.offers[0].cards) expect(was).not.toContain(id);
  });
  it('세 겹이 차면 더 나오지 않고, 기다리던 석 장에서도 바뀐다', () => {
    const { s, u } = home(); give(u, 'hide', 'hide'); u.cards!.offers = [{ cards: ['hide'], from: 'level' }, { cards: ['hide', 'eye', 'foot'], from: 'level' }]; card(s, u, 'pick', { index: 0 });
    expect(u.cards!.own.hide).toBe(3); expect(u.cards!.offers[0].cards).toHaveLength(3); expect(u.cards!.offers[0].cards).not.toContain('hide');
    for (let i = 0; i < 100; i++) { deal(s, u, 'den'); expect(u.cards!.offers.pop()!.cards).not.toContain('hide'); }
  });
  it('모을 카드가 없으면 금으로 준다', () => { const { s, u } = home(); for (const id of CARD_IDS) u.cards!.own[id] = 3; const g = s.civs[0].stock.gold; deal(s, u, 'level'); expect(u.cards!.offers).toHaveLength(0); expect(s.civs[0].stock.gold).toBe(g + OFFER.gold); });
  it('작은 야영지는 그릇을 채우고, 소굴은 바로 고르게 하며, 시대를 열면 귀함이 하나 있다', () => {
    const { s, u } = home(); campCards(s, 1, 0, u.pos); expect(u.cards!.pot).toBe(LEVEL.camp); expect(u.cards!.offers).toHaveLength(0); campCards(s, 2, 0, u.pos); expect(u.cards!.offers[0].from).toBe('den'); campCards(s, 3, 0, { x: 40, z: 40 }); expect(u.cards!.offers).toHaveLength(1);
    for (let i = 0; i < 40; i++) { eraCards(s, 0); expect(u.cards!.offers.pop()!.cards.some(id => CARDS[id].grade === 2)).toBe(true); }
  });
});

describe('꽂기', () => {
  it('칸은 레벨과 단계로 열린다', () => {
    const { u } = home(); u.job = 'gatherer'; expect([bodySlots(u), jobSlots(u)]).toEqual([1, 1]); u.cards!.level = 8; ranks(u, 3); expect([bodySlots(u), jobSlots(u)]).toEqual([2, 2]); u.cards!.level = 16; ranks(u, 5); expect([bodySlots(u), jobSlots(u)]).toEqual([3, 3]);
  });
  it('빈 칸은 들에서도 채우지만, 바꾸고 빼는 것은 불 곁에서 한다', () => {
    const { s, u } = home(), fire = u.pos; give(u, 'hide', 'foot'); u.pos = { x: 0, z: 0 }; expect(card(s, u, 'slot', { card: 'hide' })).toBeNull(); expect(card(s, u, 'slot', { card: 'foot' })).toMatch('빈 칸');
    expect(card(s, u, 'slot', { card: 'foot', index: 0 })).toMatch('불 곁'); expect(card(s, u, 'clear', { card: 'hide' })).toMatch('불 곁'); expect(card(s, u, 'slot', { card: 'foot', index: 1 })).toMatch('8레벨');
    u.pos = fire; expect(card(s, u, 'slot', { card: 'foot', index: 0 })).toBeNull(); expect(activeCards(u)).toEqual(['foot']); expect(card(s, u, 'clear', { card: 'foot' })).toBeNull(); expect(activeCards(u)).toEqual([]);
    u.foughtAt = s.time; expect(card(s, u, 'slot', { card: 'foot' })).toMatch('싸움'); expect(card(s, u, 'slot', { card: 'eye' })).toMatch('가지지');
  });
  it('첫 직업 칸에는 그 직업의 것만, 뒤의 칸에는 부직업의 것도 꽂는다', () => {
    const { s, u } = home(); u.job = 'gatherer'; ranks(u, 5, 2); give(u, 'hammer', 'pickaxe', 'vanguard'); expect(card(s, u, 'slot', { card: 'hammer' })).toMatch('꽂을 수 없'); u.cards!.side = 'builder';
    expect(card(s, u, 'slot', { card: 'hammer', index: 0 })).toMatch('첫 칸'); expect(card(s, u, 'slot', { card: 'hammer' })).toBeNull(); expect(u.cards!.boards.gatherer!.job).toEqual([null, 'hammer']); expect(card(s, u, 'slot', { card: 'vanguard' })).toMatch('꽂을 수 없');
    expect(activeCards(u)).toEqual(['hammer']); u.cards!.side = null; expect(activeCards(u)).toEqual([]);
  });
  it('같은 판에 같은 카드는 한 번만 있고, 옮기면 자리를 바꾼다', () => {
    const { s, u } = home(); u.cards!.level = 16; give(u, 'hide', 'foot'); card(s, u, 'slot', { card: 'hide' }); card(s, u, 'slot', { card: 'foot' }); expect(card(s, u, 'slot', { card: 'hide' })).toMatch('이미'); expect(card(s, u, 'slot', { card: 'hide', index: 1 })).toBeNull();
    expect(u.cards!.boards[u.job]!.body).toEqual(['foot', 'hide']); card(s, u, 'slot', { card: 'foot', index: 2 }); expect(u.cards!.boards[u.job]!.body).toEqual([null, 'hide', 'foot']);
  });
  it('스킬 카드는 그 무기를 들었을 때 그 자리의 스킬을 바꾸고, 처음에는 기다려야 한다', () => {
    const { s, u } = home(); u.job = 'soldier'; u.gear.weapon = { item: 'blade1', plus: 0, grade: 0 }; give(u, 'reed'); expect(card(s, u, 'slot', { card: 'reed' })).toBeNull();
    expect(skillAt(u, 0)).toBe('reed'); expect(applyCommand(s, { type: 'skill', unitId: u.id, slot: 0 })).toMatch('초 뒤'); u.gear.weapon = { item: 'spear1', plus: 0, grade: 0 }; expect(skillAt(u, 0)).toBe('pierce'); expect(activeCards(u)).toEqual([]);
    u.gear.weapon = { item: 'blade1', plus: 0, grade: 0 }; card(s, u, 'clear', { card: 'reed' }); expect(skillAt(u, 0)).toBe('dash'); expect(u.ready.dash).toBeGreaterThan(s.time);
  });
  it('같은 결 2장, 4장에 덤이 붙는다', () => {
    const { u } = home(); u.job = 'gatherer'; u.cards!.level = 16; ranks(u, 5); const b = (u.cards!.boards.gatherer = { body: ['warmth'] as CardId[], job: ['pickaxe'] as CardId[] }); give(u, 'warmth', 'pickaxe', 'rack', 'glitter');
    expect(cardSum(u, 'gather')).toBeCloseTo(0.16); expect(cardSum(u, 'regen')).toBeCloseTo(0.6); b.job.push('rack'); expect(cardSum(u, 'gather')).toBeCloseTo(0.16); b.job.push('glitter'); expect(cardSum(u, 'gather')).toBeCloseTo(0.25); expect(cardSum(u, 'carry')).toBe(16);
    give(u, 'pickaxe', 'pickaxe'); expect(cardSum(u, 'gather')).toBeCloseTo(0.33);
  });
  it('좋은 대로 꽂기는 열린 칸을 채우고, 두 번 누르면 바꿀 것이 없다', () => {
    const { s, u } = home(); u.job = 'gatherer'; u.cards!.level = 16; ranks(u, 5); give(u, 'warmth', 'pickaxe', 'rack', 'glitter', 'eye', 'hide', 'seed', 'hammer'); expect(autoFill(s, u)).toBeNull();
    expect(activeCards(u).sort()).toEqual(['glitter', 'hide', 'pickaxe', 'rack', 'seed', 'warmth', 'eye'].sort()); expect(autoFill(s, u)).toMatch('가장 좋');
  });
  it('받는 피해를 줄이는 것은 15%를 넘지 않는다', () => {
    const { s, u } = home(); u.job = 'builder'; u.cards!.level = 16; ranks(u, 5); u.cards!.boards.builder = { body: ['callus', 'ranks', 'hide'], job: ['keeper', 'hammer', null] }; for (const id of ['callus', 'ranks', 'hide', 'keeper', 'hammer'] as CardId[]) u.cards!.own[id] = 3;
    expect(cardGuard(s, u)).toBe(GUARD_MAX);
  });
  it('판을 저장했다가 열어도 같다', () => { const s = game(5); run(s, 20); const copy: GameState = JSON.parse(JSON.stringify(s)); expect(copy).toEqual(s); for (let i = 0; i < 200; i++) { step(s, TICK); step(copy, TICK); } expect(JSON.stringify(copy)).toBe(JSON.stringify(s)); });
  it('싸우지 않는 카드도 제 값이 stats.ts로 붙는다', () => {
    const { s, u } = home(); u.job = 'gatherer'; rich(s); ranks(u, 5); give(u, 'homeward'); card(s, u, 'slot', { card: 'homeward' }); const v = speedOf(s, u); u.carry = { kind: 'wood', amount: 3 }; expect(speedOf(s, u) / v).toBeCloseTo(1.07); expect(level(u)).toBe(5);
  });
});
