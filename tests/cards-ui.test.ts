import { describe, expect, it } from 'vitest';
import { CARD_IDS, CARDS } from '../src/sim/card-list';
import { buildRate, gatherRate } from '../src/sim/stats';
import { MASTERY } from '../src/sim/config';
import type { CardId, Unit } from '../src/sim/types';
import { step } from '../src/sim/step';
import { TICK } from '../src/sim/config';
import { cardArt } from '../src/ui/card-art';
import { pickNote } from '../src/ui/cards-window';
import { rankNews } from '../src/ui/jobs-window';
import { arena, game, hall, hero } from './helpers';

const five = MASTERY[4];
function person(): { s: ReturnType<typeof arena>; u: Unit } { const s = arena(), u = hero(s), h = hall(s).pos; u.pos = { x: h.x + 5, z: h.z }; u.foughtAt = -99; u.job = 'gatherer'; return { s, u }; }

describe('카드의 화면', () => {
  it('쉰 장 모두 저마다 다른 그림이 있고, 깨진 글자가 없다', () => {
    const all = CARD_IDS.map(id => cardArt(id, CARDS[id].suit)); expect(new Set(all).size).toBe(50);
    for (const [i, svg] of all.entries()) { expect(svg, CARD_IDS[i]).not.toMatch(/undefined|NaN/); expect(svg.split('<g').length, CARD_IDS[i]).toBe(svg.split('</g>').length); }
  });
  it('고르면 달라지는 값을 앞뒤로 말하고, 상태는 건드리지 않는다', () => {
    const { s, u } = person(), was = JSON.stringify(s);
    expect(pickNote(s, u, 'hide')).toMatch(/체력 \d+ → \d+/); expect(pickNote(s, u, 'eye')).toMatch(/피해 \+[\d.]+%/); expect(pickNote(s, u, 'eye')).toMatch('불꽃 0 → 1'); expect(pickNote(s, u, 'seed')).toMatch('→ 씨 남기기'); expect(pickNote(s, u, 'thorns')).toMatch('창 2번 발목걸이'); expect(pickNote(s, u, 'hammer')).toMatch('넣어');
    expect(JSON.stringify(s)).toBe(was);
  });
  it('직업 단계가 오르면 바뀐 값과 열린 것을 말한다', () => {
    const { s, u } = person(); u.mastery.gatherer = MASTERY[2]; const text = rankNews(s, u, 'gatherer', 3); expect(text).toMatch(/캐기 \+\d+% → \+\d+%/); expect(text).toMatch('부직업'); expect(rankNews(s, { ...u, mastery: { ...u.mastery, gatherer: MASTERY[1] } }, 'gatherer', 2)).toMatch('바람걸음');
  });
});
describe('카드의 쏠림', () => {
  const full = (u: Unit, body: CardId[], job: CardId[]) => { u.cards!.level = 30; for (const id of [...body, ...job]) u.cards!.own[id] = 3; u.cards!.boards[u.job] = { body, job }; };
  it('다 갖춘 채집가와 건축가도 빈 판의 1.45배를 넘지 않는다', () => {
    const { s, u } = person(); u.mastery = { gatherer: five, builder: five, crafter: five, soldier: five }; const g = gatherRate(s, u, 'wood'); full(u, ['flood', 'warmth', 'snare'], ['pickaxe', 'rack', 'glitter']); const gr = gatherRate(s, u, 'wood') / g; expect(gr).toBeGreaterThan(1.15); expect(gr).toBeLessThan(1.45);
    u.job = 'builder'; const b = buildRate(s, u); full(u, ['hide', 'callus', 'return'], ['hammer', 'keeper', 'cart']); const br = buildRate(s, u) / b; expect(br).toBeGreaterThan(1.1); expect(br).toBeLessThan(1.45);
  });
  it('AI도 카드를 고르고, 꽂고, 부직업을 둔다', () => {
    const s = game(7); for (let i = 0; i < 660 / TICK; i++) step(s, TICK);
    for (const u of s.units) if (u.hero && u.bot) { expect(Object.keys(u.cards!.own).length).toBeGreaterThan(2); expect(u.cards!.level).toBeGreaterThan(4); expect(u.cards!.offers.length).toBeLessThan(4); expect(Object.values(u.cards!.boards).some(b => b!.body.some(Boolean) || b!.job.some(Boolean)) || u.cards!.skills.length > 0).toBe(true); }
  }, 60000);
});
