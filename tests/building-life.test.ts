import { describe, expect, it } from 'vitest';
import { FIRST, moveCost, workOn } from '../src/sim/build';
import { readCommand } from '../src/net/guard';
import { BUILDINGS, SPACING, TICK } from '../src/sim/config';
import { LINK_MAX, LINKS, linkPower, linksAt, linksOf } from '../src/sim/links';
import { lookup } from '../src/sim/lookup';
import { NOOK, nookNear, reapOf } from '../src/sim/nook';
import { gap, toLocal } from '../src/sim/shape';
import { applyCommand } from '../src/sim/step';
import { maxHpOf, refineRate } from '../src/sim/stats';
import { NUDGE, nudge, PLAN_MAX, siteIssue } from '../src/sim/territory';
import type { BuildingType } from '../src/sim/types';
import { dist } from '../src/sim/util';
import { arena, done, hero, input, rich, run, startSiege } from './helpers';

const AT = { x: -20, z: 48 };
const poor = () => { const s = arena(), stock = s.civs[0].stock; for (const k of Object.keys(stock)) stock[k as 'wood'] = 0; return s; };

describe('놓기', () => {
  it('자재가 없어도 밑그림을 놓고, 아무도 막지 않는다', () => {
    const s = poor(), u = hero(s);
    expect(applyCommand(s, { type: 'place', civId: 0, building: 'house', at: AT })).toMatch('부족');
    expect(applyCommand(s, { type: 'place', civId: 0, building: 'house', at: AT, plan: true })).toBeNull();
    const b = s.buildings.at(-1)!; u.pos = { ...AT }; run(s, 1); expect(b.plan).toBe(true); expect(dist(u.pos, AT)).toBeLessThan(0.1);
    s.civs[0].stock.wood = 7; u.hero = input({ work: true }); run(s, 1); expect(b.plan).toBeUndefined(); u.hero = input(); run(s, 1); expect(gap(b, u.pos)).toBeGreaterThan(0);
  });
  it('밑그림의 수에는 한도가 있고 저장해도 남는다', () => {
    const s = poor(); let n = 0;
    for (let i = 0; i < 30; i++) if (!applyCommand(s, { type: 'place', civId: 0, building: 'wall', at: { x: -75 + (i % 10) * 6, z: 62 + Math.floor(i / 10) * 4 }, plan: true })) n++;
    expect(n).toBe(PLAN_MAX); expect(JSON.parse(JSON.stringify(s)).buildings.filter((b: { plan?: boolean }) => b.plan)).toHaveLength(PLAN_MAX);
  });
  it('어느 건물이나 돌려 놓는다', () => {
    const s = arena(); rich(s); expect(applyCommand(s, { type: 'place', civId: 0, building: 'house', at: AT, rot: 0.5 })).toBeNull(); expect(s.buildings.at(-1)!.rot).toBe(0.5);
  });
  it('막힌 자리를 가리키면 가까운 빈자리로 비킨다', () => {
    const s = arena(); done(s, 0, 'workshop', AT); const want = { x: AT.x + 5 + 3.5 + 1, z: AT.z }, at = nudge(s, 0, 'house', want);
    expect(siteIssue(s, 0, 'house', want)).not.toBeNull(); expect(siteIssue(s, 0, 'house', at)).toBeNull(); expect(dist(at, want)).toBeLessThan(NUDGE);
    expect(nudge(s, 0, 'house', { x: AT.x, z: AT.z + 13 })).toEqual({ x: AT.x, z: AT.z + 13 });
    const me = { x: AT.x, z: AT.z + 30 }, deep = nudge(s, 0, 'house', AT, 0, me); expect(siteIssue(s, 0, 'house', deep)).toBeNull(); expect(deep.z).toBeGreaterThan(AT.z + 5); // 건물 한가운데를 가리키면 내 쪽으로 나온다.
  });
});

describe('옮기기', () => {
  it('서버도 밑그림과 옮기기를 받고, 이상한 값은 버린다', () => {
    const who = { unitId: 1, civId: 0, allies: [] }, move = { type: 'move', civId: 3, buildingId: 9, at: AT, rot: 1 };
    expect(readCommand({ type: 'place', building: 'house', at: AT, rot: 1, plan: true }, who)).toEqual({ type: 'place', civId: 0, building: 'house', at: AT, rot: 1, plan: true });
    expect(readCommand(move, who)).toEqual({ ...move, civId: 0 }); expect(readCommand({ ...move, rot: 'x' }, who)).toBeNull(); expect(readCommand({ ...move, at: { x: 1e9, z: 0 } }, who)).toBeNull();
  });
  it('값의 일부와 일의 40%로 단계를 지킨 채 다시 선다', () => {
    const s = arena(); rich(s); const u = hero(s), b = done(s, 0, 'workshop', AT), built = s.civs[0].deeds.built, wood = s.civs[0].stock.wood; b.level = 2; b.hp = b.maxHp / 2;
    const to = { x: -20, z: 66 }; expect(applyCommand(s, { type: 'move', civId: 0, buildingId: b.id, at: to, rot: 1 })).toBeNull();
    expect(b.pos).toEqual(to); expect(b.progress).toBe(0.6); expect(wood - s.civs[0].stock.wood).toBe(moveCost(b).wood);
    u.pos = { x: to.x, z: to.z + 8 }; let t = 0; while (b.progress < 1 && t < 60) { workOn(s, u, b, TICK); t += TICK; }
    expect(b).toMatchObject({ progress: 1, level: 2, rot: 1 }); expect(b.moved).toBeUndefined(); expect(b.hp).toBeLessThan(b.maxHp); expect(s.civs[0].deeds.built).toBe(built);
  });
  it('화톳마루와 봉화대와 큰 건축은 못 옮기고, 공방전에도 못 옮긴다', () => {
    const s = arena(); rich(s); const go = (id: number) => applyCommand(s, { type: 'move', civId: 0, buildingId: id, at: { x: -20, z: 66 }, rot: 0 });
    expect(go(s.buildings.find(b => b.type === 'hall' && b.civId === 0)!.id)).toMatch('옮길 수 없'); expect(go(done(s, 0, 'outpost', AT).id)).toMatch('옮길 수 없'); expect(go(s.buildings.find(b => b.civId === 1)!.id)).toMatch('우리 건물이');
    const b = done(s, 0, 'house', { x: -40, z: 66 }); startSiege(s); expect(go(b.id)).toMatch('공방전');
  });
  it('조금만 옮겨도 제 자리에 걸리지 않고, 터만 있는 곳은 거저 옮긴다', () => {
    const s = poor(); applyCommand(s, { type: 'place', civId: 0, building: 'house', at: AT, plan: true }); const b = s.buildings.at(-1)!;
    expect(applyCommand(s, { type: 'move', civId: 0, buildingId: b.id, at: { x: AT.x + 1, z: AT.z }, rot: 0 })).toBeNull(); expect(b.pos.x).toBe(AT.x + 1); expect(b.progress).toBe(0);
  });
});

describe('이웃 덤', () => {
  it('6m 안의 다 지은 이웃에게서만 받는다', () => {
    const s = arena(), shop = done(s, 0, 'workshop', AT), alone = refineRate(s, shop), store = done(s, 0, 'storehouse', { x: AT.x + 5 + 4 + SPACING.gap, z: AT.z });
    expect(linksOf(s, shop).map(l => l.to)).toEqual([store]); expect(refineRate(s, shop)).toBeCloseTo(alone * 1.15);
    store.progress = 0.5; expect(linksOf(s, shop)).toEqual([]); store.progress = 1; store.pos = { x: AT.x + 5 + 4 + 6.5, z: AT.z }; expect(linkPower(s, shop, 'refine')).toBe(0);
  });
  it('두 개까지 받고, 놓기 전에 받을 덤과 줄 덤을 미리 안다', () => {
    const s = arena(), a = done(s, 0, 'house', AT), hp = maxHpOf(s, hero(s));
    const see = linksAt(s, 0, 'house', { x: AT.x + 10, z: AT.z }, 0); expect(see.gets.map(l => l.to)).toEqual([a]); expect(see.gives.map(l => l.to)).toEqual([a]);
    for (const dx of [-10, 10]) done(s, 0, 'house', { x: AT.x + dx, z: AT.z }); done(s, 0, 'house', { x: AT.x, z: AT.z + 9 });
    expect(linksOf(s, a)).toHaveLength(LINK_MAX); expect(maxHpOf(s, hero(s))).toBeGreaterThan(hp + 36);
  });
  it('덤을 주는 건물은 모두 지을 수 있는 것이다', () => { for (const rules of Object.values(LINKS)) for (const r of rules!) for (const t of r.from) expect(BUILDINGS[t as BuildingType]).toBeDefined(); });
});

describe('건물 곁에서 하는 일', () => {
  const beside = (type: BuildingType) => { const s = arena(), u = hero(s), b = done(s, 0, type, AT); u.pos = { x: AT.x, z: AT.z + 8 }; while (gap(b, u.pos) > 1.2) u.pos.z -= 0.2; u.hero = input({ work: true }); return { s, u, b }; };
  it('밭은 1분에 한 번 손으로 거둔다', () => {
    const { s, u, b } = beside('farm'), had = s.civs[0].stock.food, crop = reapOf(s, b).food!; expect(crop).toBeGreaterThan(5);
    run(s, 5); expect(s.civs[0].stock.food - had).toBeGreaterThan(crop); expect(s.civs[0].stock.food - had).toBeLessThan(crop * 2);
    expect(nookNear(s, lookup(s), u)!.wait).toBeGreaterThan(50); s.time += NOOK.reap.every; expect(nookNear(s, lookup(s), u)!.wait).toBe(0);
  });
  it('배움터 앞에서 읽으면 지식이 더 쌓인다', () => {
    const { s, u } = beside('academy'); const know = () => { const k = s.civs[0].knowledge; run(s, 10); return s.civs[0].knowledge - k; }, reading = know(); u.hero = input(); run(s, 1); expect(reading).toBeGreaterThan(know() + 1.5);
  });
  it('집 앞에서 쉬면 낫고, 화덕 곁의 집은 두 배로 낫는다', () => {
    const heal = (fire: boolean) => { const { s, u } = beside('house'); if (fire) done(s, 0, 'cookfire', { x: AT.x + 3.5 + 1.8 + 2.5, z: AT.z }); u.maxHp = maxHpOf(s, u); u.hp = 20; run(s, 2); return u.hp - 20; };
    expect(heal(false)).toBeGreaterThan(25); expect(heal(true)).toBeGreaterThan(heal(false) * 1.6);
    const { s, u } = beside('house'); u.hp = 20; u.foughtAt = s.time; expect(nookNear(s, lookup(s), u)).toBeNull();
  });
  it('첫 채만 선물을 준다', () => {
    const s = arena(); rich(s); const u = hero(s), build = (x: number) => { applyCommand(s, { type: 'place', civId: 0, building: 'cookfire', at: { x, z: 48 } }); const b = s.buildings.at(-1)!; u.pos = { x, z: 51 }; for (let i = 0; i < 2000 && b.progress < 1; i++) workOn(s, u, b, TICK); return b; };
    expect(build(-20).progress).toBe(1); expect(u.dishes.roast).toBe(1); build(-10); expect(u.dishes.roast).toBe(1); expect(FIRST.cookfire).toBeDefined();
  });
  it('돌려 놓은 건물도 제 방향으로 재어 닿는다', () => { const s = arena(), b = done(s, 0, 'farm', AT, 0.6), p = { x: AT.x + 5, z: AT.z + 5 }; expect(gap(b, p)).toBeCloseTo(Math.hypot(Math.max(0, Math.abs(toLocal(AT, 0.6, p).a) - 6), Math.max(0, Math.abs(toLocal(AT, 0.6, p).c) - 5))); });
});
