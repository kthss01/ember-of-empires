import { describe, expect, it } from 'vitest';
import { arena, game, hero, rich } from '../../tests/helpers';
import { BUILDINGS, ERA_IDS, ERAS } from '../sim/config';
import { applyCommand } from '../sim/step';
import { NEEDS, TECH_IDS, TECHS, techCost } from '../sim/techs';
import type { Era, GameState } from '../sim/types';
import type { Tools } from './cards-window';
import { EraCoach, eraTodo, nextStep, todoLine } from './era-coach';
import { Guide } from './guide';
import { techMood, TechView, unlocks } from './tech-window';

const learn = (s: GameState, n: number): void => { const c = s.civs[0]; c.techs.push(...TECH_IDS.filter(t => TECHS[t].era === c.era && !c.techs.includes(t)).slice(0, n)); };
const plain = (html: string): string => html.replace(/<[^>]*>/g, '');

describe('다음 시대로 가는 길', () => {
  it('남은 기술 수와 모자란 자재를 세고, 다 되면 규칙도 시대를 열어 준다', () => {
    const s = arena(), c = s.civs[0], was = JSON.stringify(s), t = eraTodo(s, c)!;
    expect([t.next, t.got, t.need, t.ready]).toEqual([1, 0, 3, false]); expect(plain(todoLine(t))).toContain('기술 3개');
    expect(t.goods.find(g => g.good === 'wood')!.left).toBe(Math.ceil(ERAS[0].cost.wood! - c.stock.wood)); expect(JSON.stringify(s)).toBe(was);
    rich(s); learn(s, 2); expect(eraTodo(s, c)!.ready).toBe(false); learn(s, 1);
    expect(eraTodo(s, c)).toMatchObject({ ready: true, part: 1, goods: [] }); expect(plain(todoLine(eraTodo(s, c)!))).toContain('T 눌러');
    expect(applyCommand(s, { type: 'advanceEra', civId: 0 })).toBeNull(); expect(eraTodo(s, c)!.next).toBe(2);
    c.era = 4; expect(eraTodo(s, c)).toBeNull();
  });
  it('기다릴 시간만큼 지나면 정말 그 기술을 배울 지식이 모인다', () => {
    const s = arena(), c = s.civs[0]; c.knowledge = 0; const { id, price, wait } = eraTodo(s, c)!.learn!;
    expect(price).toBe(techCost(c, id, s.civs)); expect(wait).toBeGreaterThan(60); expect(wait).toBeLessThan(600);
  });
  it('기술이 모자라면 기술을, 다 배웠으면 모자란 자재와 얻는 길을 말한다', () => {
    const s = arena(), c = s.civs[0]; c.knowledge = 999; expect(plain(nextStep(s, c, eraTodo(s, c)!))).toContain('배우세요');
    learn(s, 3); c.stock.wood = 40; expect(nextStep(s, c, eraTodo(s, c)!)).toBe('나무가 160 모자랍니다. 캐서 모으세요');
    c.era = 1; learn(s, 4); c.stock.plank = 5; expect(nextStep(s, c, eraTodo(s, c)!)).toContain('벼림터에서 만드세요');
  });
});

describe('귀띔', () => {
  it('열 수 있게 되면 한 번 알리고, 바쁠 때는 미루고, 시대마다 되풀이하지 않는다', () => {
    const s = arena(), c = s.civs[0], coach = new EraCoach(); s.time = 300;
    expect(coach.update(s, c, false)).toBeNull(); rich(s); learn(s, 3);
    expect(coach.update(s, c, true)).toBeNull(); expect(coach.update(s, c, false)).toMatchObject({ kind: 'ready', title: "'돌터' 시대를 열 수 있습니다" });
    const wood = c.stock.wood; c.stock.wood = 0; expect(coach.update(s, c, false)).toBeNull(); c.stock.wood = wood; expect(coach.update(s, c, false)).toBeNull();
    applyCommand(s, { type: 'advanceEra', civId: 0 }); rich(s); learn(s, 4); expect(coach.update(s, c, false)?.kind).toBe('ready');
  });
  it('늦어지면 시대마다 한 번만 귀띔한다', () => {
    const s = arena(), c = s.civs[0], coach = new EraCoach(), told: number[] = [];
    for (s.time = 0; s.time < 70 * 60; s.time += 5) if (coach.update(s, c, false)) told.push(s.time);
    expect(told).toEqual([13 * 60]);
    c.era = 1; c.eraAt = s.time; expect(coach.update(s, c, false)).toBeNull(); s.time += 16 * 60; expect(coach.update(s, c, false)?.kind).toBe('late');
    coach.reset(); expect(coach.update(s, c, false)?.kind).toBe('late');
  });
  it('처음 안내의 기술과 시대 걸음이 그때그때 할 일을 말한다', () => {
    const s = game(), u = hero(s), c = s.civs[0], g = new Guide(); g.restart(s); g.step = 7; c.knowledge = 0;
    expect(plain(g.view(s, u)!.html)).toMatch(/\d:\d\d 뒤에 T에서/); c.knowledge = 500; expect(plain(g.view(s, u)!.html)).toContain('T를 눌러');
    expect(applyCommand(s, { type: 'learn', civId: 0, tech: 'knap' })).toBeNull(); expect(g.update(s, u)).toBe('기술 배우기');
    g.step = 9; expect(plain(g.view(s, u)!.html)).toContain('기술 2개'); rich(s); learn(s, 3); expect(plain(g.view(s, u)!.html)).toContain('Enter'); expect(g.view(s, u)!.progress).toBe(1);
    applyCommand(s, { type: 'advanceEra', civId: 0 }); expect(g.update(s, u)).toBe('시대 열기');
  });
});

describe('기술 창', () => {
  const tools = (clicks: (() => void)[] = []): Tools => ({ btn: (html, click, o) => { clicks.push(click as () => void); return `<button class="${o?.cls ?? ''}"${o?.data ?? ''}>${html}</button>`; }, send: () => true, tick: () => {} });
  it('건물을 여는 기술에는 그 건물이 모두 적힌다', () => {
    for (const [b, t] of Object.entries(NEEDS)) expect(unlocks(t!).map(u => u.name), b).toContain(BUILDINGS[b as keyof typeof BUILDINGS].name);
    for (const t of TECH_IDS) for (const u of unlocks(t)) { expect(u.icon, t).toContain('<svg'); expect(u.name, t).not.toMatch(/undefined|NaN/); }
  });
  it('배운 것, 배울 수 있는 것, 지식이 모자란 것, 먼 시대의 것이 갈린다', () => {
    const s = arena(), c = s.civs[0]; c.techs = ['knap']; c.knowledge = 185;
    expect((['knap', 'fire', 'cord', 'kiln'] as const).map(t => techMood(s, c, t))).toEqual(['done', 'can', 'short', 'later']);
    const html = new TechView().render(s, c, tools()); for (const m of ['tw-done', 'tw-can', 'tw-short']) expect(html).toContain(m); expect(html).not.toContain('tw-later'); expect(html).not.toContain('data-enter');
  });
  it('모든 시대에서 시대마다 제 기술만 보이고, 깨진 글자가 없다', () => {
    const s = arena(), c = s.civs[0];
    for (const era of ERA_IDS as Era[]) { c.era = era; for (const e of ERA_IDS) { const view = new TechView(), clicks: (() => void)[] = []; view.render(s, c, tools(clicks)); clicks[e](); const html = view.render(s, c, tools()); expect(html).not.toMatch(/undefined|NaN|Infinity/); expect(html.split('tw-tile').length - 1).toBe(TECH_IDS.filter(t => TECHS[t].era === e).length); } }
  });
  it('조건이 다 되면 Enter로 누를 단추가 생긴다', () => { const s = arena(); rich(s); learn(s, 3); expect(new TechView().render(s, s.civs[0], tools())).toContain('data-enter'); });
});
