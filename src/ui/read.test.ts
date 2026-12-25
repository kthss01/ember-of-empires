import { describe, expect, it } from 'vitest';
import { BUILDINGS, DAY } from '../sim/config';
import { PRICES } from '../sim/goods';
import { game, hero } from '../../tests/helpers';
import type { Building, BuildingType, Gear } from '../sim/types';
import { BUILD_GROUPS, dayView, dropAngle, fitJosa, gearStats, josa, landView, marketPrice, masteryView, needs, otherWeapon, quickDish, usefulGoods } from './read';
import { upgradeCost } from '../sim/build';
import { gradeOdds } from '../sim/craft';
import { readSettings } from './settings';

const start = () => { const s = game(); return { s, me: hero(s), civ: s.civs[0] }; };
const gear = (item: Gear['item'], grade: Gear['grade'] = 0): Gear => ({ item, plus: 0, grade });

describe('말과 숫자', () => {
  it('받침에 맞춰 조사를 붙인다', () => {
    expect(josa('나무', '을를')).toBe('나무를'); expect(josa('돌', '을를')).toBe('돌을');
    expect(fitJosa("깨달음: '불 다루기'을(를) 배우고 돌칼이(가) 부서졌습니다")).toBe("깨달음: '불 다루기'를 배우고 돌칼이 부서졌습니다");
    expect(fitJosa('방패(으)로, 창(으)로, 활(으)로')).toBe('방패로, 창으로, 활로');
    expect(josa('돌', '으로로')).toBe('돌로'); expect(josa('천', '으로로')).toBe('천으로'); expect(josa('벼림터', '이가')).toBe('벼림터가');
  });
  it('하루는 낮, 해 질 녘, 밤, 새벽 순서이고 남은 시간은 늘 양수다', () => {
    expect([0, DAY.dusk, DAY.night, DAY.dawn].map(t => dayView((t + 0.001) * DAY.length).part)).toEqual(['day', 'dusk', 'night', 'dawn']);
    for (let t = 0; t < DAY.length * 2; t += 7) { const v = dayView(t); expect(v.left).toBeGreaterThan(0); expect(v.left).toBeLessThanOrEqual(DAY.length); }
  });
  it('선 땅의 안전을 알려 준다', () => {
    const { s, me } = start(), hall = s.buildings.find(b => b.civId === 1 && b.type === 'hall')!;
    expect(landView(s, 0, me.pos).kind).toBe('home'); expect(landView(s, 0, hall.pos).kind).toBe('foe'); expect(landView(s, 0, { x: 0, z: 0 }).kind).toBe('wild');
    s.siege.phase = 'active'; expect(landView(s, 0, me.pos).kind).toBe('war');
    s.mode = 'duel'; expect(landView(s, 0, me.pos).kind).toBe('duel');
  });
  it('모자란 재료를 짚고, 지으려는 것에 드는 자원을 맨 앞에 보인다', () => {
    const { civ } = start(); civ.stock.wood = 5; civ.stock.gem = 9;
    expect(needs(civ.stock, { wood: 6, gem: 2 }).map(n => [n.good, n.short])).toEqual([['wood', true], ['gem', false]]);
    const list = usefulGoods(civ, { gem: 2 }, ['hide'], 6);
    expect(list.slice(0, 2)).toEqual(['gem', 'hide']); expect(list.length).toBeLessThanOrEqual(6); expect(new Set(list).size).toBe(list.length);
  });
});

describe('장비와 숙련', () => {
  it('지금 것과의 차이를 센다', () => {
    const [better] = gearStats(gear('blade2'), gear('blade1')), [same] = gearStats(gear('blade1'), gear('blade1'));
    expect(better.diff).toBeGreaterThan(0); expect(same.diff).toBe(0); expect(gearStats(gear('blade1'))[0].diff).toBeNull();
  });
  it('등급 확률의 합은 1이고 장인과 별돌이 좋은 쪽으로 옮긴다', () => {
    const { s, me } = start(), sum = (o: number[]) => o.reduce((a, b) => a + b, 0), plain = gradeOdds(s, me, false);
    me.job = 'crafter'; me.mastery.crafter = 9999;
    const best = gradeOdds(s, me, true);
    expect(sum(plain)).toBeCloseTo(1); expect(sum(best)).toBeCloseTo(1); expect(best[0]).toBeLessThan(plain[0]); expect(Math.min(...best)).toBeGreaterThanOrEqual(0);
  });
  it('바꿔 들 무기는 지금과 다른 종류에서 고른다', () => {
    const { me } = start(); me.gear.weapon = gear('blade1');
    me.bag = [gear('blade2')]; expect(otherWeapon(me)).toBeNull();
    me.bag.push(gear('bow1'), gear('bow2')); expect(otherWeapon(me)!.item).toBe('bow2');
  });
  it('다쳤을 때는 낫게 하는 요리부터 먹는다', () => {
    const { me } = start(); me.dishes = { stew: 1, tea: 1 };
    expect(quickDish(me)).toBe('stew'); me.hp = me.maxHp * 0.3; expect(quickDish(me)).toBe('tea'); me.dishes = {}; expect(quickDish(me)).toBeNull();
  });
  it('숙련 막대는 0과 1 사이다', () => {
    const { me } = start();
    for (const n of [0, 30, 100, 400, 99999]) { me.mastery.builder = n; const v = masteryView(me, 'builder'); expect(v.part).toBeGreaterThanOrEqual(0); expect(v.part).toBeLessThanOrEqual(1); expect(v.left).toBeGreaterThanOrEqual(0); }
  });
});

describe('건물과 장터', () => {
  it('짓기 창에는 화톳마루를 뺀 모든 건물이 한 번씩 있다', () => {
    const all = BUILD_GROUPS.flatMap(g => g.list);
    expect([...all].sort()).toEqual((Object.keys(BUILDINGS) as BuildingType[]).filter(t => t !== 'hall').sort());
  });
  it('올려 지을수록 비싸고, 살 때가 팔 때보다 비싸다', () => {
    expect(upgradeCost('house', 2).brick).toBeGreaterThan(0); expect(upgradeCost('house', 3).steel).toBeGreaterThan(0);
    const { civ } = start();
    for (const g of Object.keys(PRICES) as (keyof typeof PRICES)[]) for (const l of [1, 2, 3]) { const p = marketPrice(civ, g, { level: l } as Building); expect(p.buy).toBeGreaterThan(p.sell); expect(p.trend).toBeGreaterThan(0); }
  });
  it('활의 낙차는 멀수록 크다', () => { expect(dropAngle(20, 32)).toBeGreaterThan(dropAngle(10, 32)); expect(dropAngle(0, 32)).toBe(0); });
});

describe('설정', () => {
  it('엉뚱한 값은 버리고 범위를 넘으면 자른다', () => {
    const s = readSettings({ sens: 99, shake: 'x', invert: true, music: Number.NaN });
    expect(s.sens).toBe(3); expect(s.shake).toBe(0.7); expect(s.invert).toBe(true); expect(s.music).toBe(0.45);
  });
  it('움직임을 줄인 컴퓨터에서는 흔들림과 멈칫을 끄되, 고른 값은 따른다', () => {
    expect(readSettings({}, true)).toMatchObject({ shake: 0, stall: false }); expect(readSettings({ shake: 0.4 }, true).shake).toBe(0.4);
  });
});
