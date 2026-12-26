import { describe, expect, it } from 'vitest';
import { LAND, LATE, MATCH_SECONDS, SIEGE, TERRITORY_WIN } from '../src/sim/config';
import { STUDY, studyRate } from '../src/sim/era';
import { lookup } from '../src/sim/lookup';
import { applyCommand } from '../src/sim/step';
import { WORLD_FEAST, ROCKET } from '../src/sim/finale';
import { TECHS } from '../src/sim/techs';
import { tileShare } from '../src/sim/territory';
import { holdFor } from '../src/sim/finale';
import { CULTURE, cultureGoal, cultureRate, FINALE, landGoal, OBSERVE, standingOf, victories, type VictoryKind, starProblem } from '../src/sim/victory';
import type { BuildingType, GameState } from '../src/sim/types';
import { createGame } from '../src/sim/world';
import { workProblem } from '../src/sim/work';
import { arena, done, hall, hero, input, rich, run, startSiege } from './helpers';

const WIDE = TERRITORY_WIN[0];
const view = (s: GameState, kind: VictoryKind) => victories(s, 0).find(v => v.kind === kind)!;
const four = () => { const s = createGame({ seed: 7, difficulty: 'easy', civs: (['moru', 'irang', 'seori', 'neoul'] as const).map((factionId, i) => ({ factionId, heroes: i ? 0 : 1 })) }); for (const u of s.units) if (u.bot) u.bot.thinkAt = 1e9; return s; };
const news = (s: GameState) => s.events.filter(e => e.kind === 'victory').map(e => e.text).join('\n');
const late = (type: BuildingType, at = { x: -30, z: 48 }) => { const s = arena(); rich(s); s.time = 15 * 60; s.siege = { phase: 'peace', until: 27 * 60, round: 1 }; s.civs[0].era = 4; s.civs[0].techs = ['arts', 'calendar', 'broadcast', 'rocketry']; const b = done(s, 0, type, at), u = hero(s); u.pos = { x: at.x + 5.4, z: at.z }; return { s, b, u, civ: s.civs[0] }; };

describe('문화 승리', () => {
  it('기념비, 놀이마당, 걸작, 옛터, 예술이 문화를 쌓는다', () => {
    const s = arena(), c = s.civs[0], land = 1 + LAND.culture * tileShare(s, 0); expect(cultureRate(s, c)).toBe(0);
    done(s, 0, 'monument', { x: -30, z: 48 }); expect(cultureRate(s, c)).toBeCloseTo(CULTURE.monument * land);
    done(s, 0, 'stage', { x: -58, z: 48 }); c.deeds.relics = 2; const rate = cultureRate(s, c); expect(rate).toBeCloseTo((CULTURE.monument + CULTURE.stage + CULTURE.relic * 2) * land);
    c.techs.push('arts'); const more = cultureRate(s, c); expect(more).toBeCloseTo(rate * (land + CULTURE.arts) / land); run(s, 60); expect(c.culture).toBeCloseTo(more, 0);
    s.tiles.fill(0, 0, 200); expect(cultureRate(s, c)).toBeGreaterThan(more);
  });
  it('가득 채우고 온누리 잔치를 열어 공방전에서 지켜야 이긴다. 평화 때면 공방전이 열린다', () => {
    const { s, civ } = late('wonder'), feast = () => applyCommand(s, { type: 'worldFeast', civId: 0 }); expect(feast()).toMatch('문화'); civ.culture = CULTURE.goal; run(s, 2);
    expect(s.siege.phase).toBe('peace'); expect(news(s)).toMatch('가득'); const gold = civ.stock.gold; expect(feast()).toBeNull(); expect(civ.stock.gold).toBe(gold - WORLD_FEAST.gold!); expect(feast()).toMatch('이미');
    expect(s.siege.phase).toBe('warning'); run(s, 62); expect(s.siege.phase).toBe('active'); expect(civ.feastHold).toBeGreaterThan(0); expect(view(s, 'culture').left).toBeLessThan(FINALE); expect(view(s, 'culture').need).toMatch('지키기');
    run(s, FINALE - 10); expect(s.winner).toBeNull(); run(s, 12); expect(s.winner).toBe(0); expect(s.winReason).toMatch('잔치');
  });
  it('걸작이 무너지면 문화가 흩어지고 잔치도 처음부터 다시 연다', () => {
    const { s, b, civ } = late('wonder'); civ.culture = CULTURE.goal; startSiege(s); applyCommand(s, { type: 'worldFeast', civId: 0 }); run(s, 30); expect(civ.feastHold).toBeGreaterThan(20);
    b.hp = 0; run(s, 2); expect(civ.feastHold).toBeUndefined(); expect(civ.culture).toBeCloseTo(CULTURE.goal * CULTURE.fall, -2); expect(news(s)).toMatch('무너졌습니다');
    const left = civ.culture; run(s, 5); expect(civ.culture).toBeCloseTo(left); expect(s.winner).toBeNull();
  });
  it('걸작 없이 문화만으로는 이기지 못한다', () => {
    const s = arena(); s.civs[0].culture = 9999; startSiege(s); run(s, FINALE + 5); expect(s.winner).toBeNull(); expect(view(s, 'culture').need).toMatch('예술');
  });
});

describe('과학 승리', () => {
  it('단계마다 재료를 넣고 별을 읽는다', () => {
    const { s, u, civ } = late('observatory'), stock = civ.stock, cloth = stock.cloth;
    run(s, 5); expect(civ.starStage).toBe(0); expect(view(s, 'science').need).toMatch(OBSERVE[0].name);
    applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ work: true }) }); run(s, 1);
    expect(civ.starStage).toBe(1); expect(stock.cloth).toBe(cloth - OBSERVE[0].cost.cloth!); expect(news(s)).toMatch(OBSERVE[0].name);
    stock.bronze = 0; run(s, OBSERVE[0].seconds); expect(civ.observation).toBeCloseTo(0.25); expect(civ.starStage).toBe(1);
    expect(workProblem(s, lookup(s), u)).toMatch('청동'); expect(view(s, 'science').need).toMatch('청동');
    stock.bronze = 50; run(s, 1); expect(civ.starStage).toBe(2);
  });
  it('셈의 끝자리가 아주 조금 모자라도 별을 읽는다', () => {
    const { s, u, civ } = late('observatory'); civ.starStage = 2; civ.observation = 0.5; civ.stock.steel = 9.9999999; civ.stock.gem = 3.9999999;
    applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ work: true }) }); run(s, 0.5);
    expect(civ.starStage).toBe(3); expect(civ.stock.gem).toBeGreaterThanOrEqual(0);
    civ.stock.gem = 3.9; civ.starStage = 2; expect(starProblem(s, 0)).toMatch('별돌');
  });
  it('직접 읽으면 더 빠르고 배움터도 돕는다', () => {
    const read = (help: boolean, school: boolean) => { const { s, u, civ } = late('observatory'); civ.starStage = 1; if (school) done(s, 0, 'academy', { x: -48, z: 66 }); if (help) applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ work: true }) }); else u.pos = { x: 0, z: 0 }; run(s, 30); return civ.observation; };
    const alone = read(false, false); expect(alone).toBeGreaterThan(0); expect(read(false, true)).toBeGreaterThan(alone); expect(read(true, false)).toBeGreaterThan(alone * 1.5);
  });
  it('별을 다 읽으면 지식을 얻지만 그것만으로는 이기지 못한다', () => {
    const { s, civ } = late('observatory'); civ.starStage = 4; civ.observation = 0.99; const know = civ.knowledge; run(s, 60);
    expect(civ.observation).toBe(1); expect(civ.knowledge).toBeGreaterThan(know + 60); expect(s.winner).toBeNull(); expect(s.siege.phase).toBe('peace');
  });
  it('부품을 차례로 만들고, 길잡이는 별을 읽어야 만든다', () => {
    const { s, u, civ } = late('launchpad'), steel = civ.stock.steel, work = () => applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ work: true }) });
    expect(applyCommand(s, { type: 'launch', civId: 0 })).toMatch('부품'); work(); run(s, 2); expect(civ.stock.steel).toBe(steel - ROCKET[0].cost.steel!);
    run(s, ROCKET[0].seconds * 3); expect(civ.rocket!.parts).toBeGreaterThanOrEqual(1); expect(view(s, 'science').share).toBeGreaterThan(0.1);
    civ.rocket = { parts: 4, work: 0, paid: false, go: false, count: 0 }; run(s, 1); expect(workProblem(s, lookup(s), u)).toMatch('별'); civ.observation = 1; civ.starStage = 4; civ.told.push('별터'); done(s, 0, 'observatory', { x: -48, z: 70 });
    run(s, ROCKET[4].seconds * 3); expect(civ.rocket.parts).toBe(5); expect(view(s, 'science').need).toMatch('발사 준비');
  });
  const ready = (over = {}) => { const g = late('launchpad'); g.civ.rocket = { parts: 5, work: 0, paid: false, go: false, count: 0, ...over }; run(g.s, 1.1); return g; };
  it('초읽기는 공방전에서만 흐르고, 맞는 동안 멈추고, 다 세면 이긴다', () => {
    const { s, b, civ } = ready(); expect(applyCommand(s, { type: 'launch', civId: 0 })).toBeNull(); expect(s.siege.phase).toBe('warning'); expect(applyCommand(s, { type: 'launch', civId: 0 })).toMatch('이미');
    run(s, 40); expect(civ.rocket!.count).toBe(0); run(s, 30); const count = civ.rocket!.count; expect(count).toBeGreaterThan(0);
    for (let i = 0; i < 10; i++) { b.hurtAt = s.time; run(s, 1); } expect(civ.rocket!.count).toBeLessThanOrEqual(count + 1);
    run(s, FINALE - count - 8); expect(s.winner).toBeNull(); run(s, 14); expect(s.winner).toBe(0); expect(s.winReason).toMatch('우주선');
  });
  it('발사대가 무너지면 부품의 절반을 한 번만 잃는다', () => {
    const { s, b, civ } = ready({ go: true, count: 50 }); startSiege(s); b.hp = 0; run(s, 5);
    expect(civ.rocket).toEqual({ parts: 2, work: 0, paid: false, go: false, count: 0 }); expect(s.winner).toBeNull();
  });
  it('별바라기터가 무너지면 관측이 뒤로 밀린다. 한 번만 밀린다', () => {
    const { s, b, civ } = late('observatory'); civ.starStage = 3; civ.observation = 0.6; startSiege(s); run(s, 2);
    b.hp = 0; run(s, 5); expect(civ.starStage).toBe(1); expect(civ.observation).toBe(0.25); expect(news(s)).toMatch('뒤로 밀렸습니다');
  });
});

describe('터전과 정복', () => {
  const wide = (s: GameState, n: number) => { for (let i = 0; i < s.tiles.length; i++) s.tiles[i] = i < n ? 0 : -1; };
  const share = (s: GameState, want: number) => { for (let n = 1; n <= s.tiles.length; n++) { wide(s, n); if (tileShare(s, 0) >= want) return n; } return s.tiles.length; };
  it('땅이 넓어지면 미리 알리고, 공방전에서 지켜야 이긴다', () => {
    const { s, civ } = late('house'); civ.techs.push('electric'); wide(s, share(s, WIDE * 0.72)); run(s, 2); expect(news(s)).toMatch(/땅의 \d+%를 차지했습니다\. 55%가 되면/); expect(s.siege.phase).toBe('peace');
    wide(s, share(s, WIDE + 0.005)); run(s, 2); expect(s.siege.phase).toBe('warning'); expect(view(s, 'land').left).toBe(FINALE);
    run(s, 80); expect(civ.landHold).toBeGreaterThan(5); wide(s, share(s, WIDE - 0.01)); run(s, 2); expect(civ.landHold).toBe(0);
    wide(s, share(s, WIDE + 0.005)); run(s, FINALE + 3); expect(s.winner).toBe(0); expect(s.winReason).toMatch('대지');
  });
  it('전기를 배우기 전에는 땅이 넓어도 버티기가 시작되지 않는다', () => {
    const { s, civ } = late('house'); wide(s, share(s, WIDE + 0.05)); startSiege(s); run(s, 5); expect(civ.landHold).toBe(0); expect(view(s, 'land').need).toMatch('전기'); civ.techs.push('electric'); run(s, 5); expect(civ.landHold).toBeGreaterThan(2);
  });
  it('상대 화톳마루가 모두 무너지면 이긴다', () => {
    const { s } = late('house'); startSiege(s); hall(s, 1).hp *= 0.5; expect(view(s, 'conquest').share).toBeCloseTo(0.5);
    hall(s, 1).hp = 0; run(s, 0.1); expect(s.winner).toBe(0); expect(view(s, 'conquest').steps[0].done).toBe(true);
  });
  it('문명이 많으면 땅의 문턱이 낮고, 무너진 문명이 있어도 바뀌지 않는다', () => {
    const goals = [2, 3, 4].map(n => landGoal(0, n)); expect(goals).toEqual(TERRITORY_WIN); expect(goals[0]).toBeGreaterThan(goals[1]); expect(goals[1]).toBeGreaterThan(goals[2]);
    const s = four(), need = view(s, 'land').need; expect(need).toMatch(`${Math.round(TERRITORY_WIN[2] * 100)}%`); hall(s, 3).hp = 0; run(s, 1); expect(view(s, 'land').need).toBe(need);
  });
  it('넷이 겨루면 상대 화톳마루 둘을 우리 손으로 무너뜨려도 이긴다', () => {
    const s = four(), fell = (id: number, by: number) => { const h = hall(s, id); h.hp = 0; h.hurtBy = by; run(s, 1.1); };
    fell(1, 2); expect(s.winner).toBeNull(); expect(view(s, 'conquest').share).toBe(0); // 남이 무너뜨린 것은 세지 않는다.
    fell(2, 0); expect(s.civs[0].razed).toBe(1); expect(view(s, 'conquest').share).toBeCloseTo(0.5); expect(news(s)).toMatch('1곳을 더'); fell(3, 0); expect(s.winner).toBe(0);
    const t = four(); for (const id of [1, 2]) { const h = hall(t, id); h.hp = 0; h.hurtBy = 0; } run(t, 1.1); expect(t.winner).toBe(0); expect(t.winReason).toMatch('화톳마루'); expect(hall(t, 3)).toBeDefined();
    const late = (time: number) => { const x = four(); x.time = time; expect(view(x, 'conquest').need).toMatch(time < LATE.from ? '2곳 무너뜨리기. 60분부터는 1곳' : '1곳 무너뜨리기. 넷째'); const h = hall(x, 1); h.hp = 0; h.hurtBy = 0; run(x, 1.1); return x.winner; };
    expect(late(LATE.from - 60)).toBeNull(); expect(late(LATE.from + 60)).toBe(0);
  });
  it('진행도는 언제나 0과 1 사이이고 할 일을 알려 준다', () => {
    const { s, civ } = late('wonder'); for (const c of [0, 300, 5000]) { civ.culture = c; for (const v of victories(s, 0)) { expect(v.share).toBeGreaterThanOrEqual(0); expect(v.share).toBeLessThanOrEqual(1); expect(v.need.length).toBeGreaterThan(3); expect(v.steps.length).toBeGreaterThan(0); } }
  });
  it('마지막 버티기로 열린 공방전도 끝나면 다음 일정으로 돌아간다', () => {
    const { s, civ, b } = late('wonder'); civ.culture = CULTURE.goal; applyCommand(s, { type: 'worldFeast', civId: 0 }); run(s, 70); expect(s.siege.phase).toBe('active'); b.hp = 0; run(s, 380);
    expect(s.siege.phase).toBe('peace'); expect(s.siege.round).toBe(1); expect(s.siege.until).toBe(SIEGE.starts[1] - SIEGE.warning);
  });
});

describe('기술과 시대', () => {
  it('해낸 일로 깨달으면 싸게 배운다', () => {
    const s = arena(), c = s.civs[0]; c.deeds.built = 3; run(s, 1.1); expect(c.insights).toContain('frame');
    c.knowledge = Math.round(TECHS.frame.cost * 0.6); expect(applyCommand(s, { type: 'learn', civId: 0, tech: 'frame' })).toBeNull(); expect(c.knowledge).toBe(0);
    c.knowledge = 100; expect(applyCommand(s, { type: 'learn', civId: 0, tech: 'fire' })).toMatch('지식'); expect(applyCommand(s, { type: 'learn', civId: 0, tech: 'kiln' })).toMatch('돌터');
  });
  it('땅, 배움터, 글자, 정책이 지식을 늘리고 새 시대는 지식을 준다', () => {
    const s = arena(), c = s.civs[0], rates = [studyRate(s, c)]; const more = () => { rates.push(studyRate(s, c)); expect(rates.at(-1)!).toBeGreaterThan(rates.at(-2)!); };
    done(s, 0, 'academy', { x: -30, z: 48 }); more(); c.techs.push('writing'); more(); c.policy = 'study'; more(); for (let i = 0; i < 100; i++) s.tiles[i] = 0; more();
    rich(s); c.techs.push('fire', 'knap', 'cord'); c.knowledge = 5; expect(applyCommand(s, { type: 'advanceEra', civId: 0 })).toBeNull(); expect(c.knowledge).toBe(5 + STUDY.dawn); expect(c.stock.wood).toBeLessThan(5000);
  });
});

describe('막바지와 시간 종료', () => {
  it('막바지에는 땅, 문화, 지키는 시간의 문턱이 낮아진다', () => {
    expect(landGoal(LATE.from, 2)).toBe(WIDE); expect(landGoal(LATE.to, 2)).toBeCloseTo(WIDE * LATE.land); expect(cultureGoal(LATE.to)).toBe(CULTURE.goal * LATE.culture);
    expect(holdFor(0)).toBe(FINALE); expect(holdFor(LATE.to)).toBe(Math.round(FINALE * LATE.hold));
    const { s } = late('house'); s.time = LATE.from - 1; run(s, 3); expect(s.events.filter(e => e.kind === 'late')).toHaveLength(1);
  });
  it('시간이 끝나면 땅이 아니라 어느 승리에든 가장 가까운 쪽이 이긴다', () => {
    const { s } = late('launchpad'); s.civs[0].rocket = { parts: 4, work: 0, paid: false, go: false, count: 0 }; s.civs[0].observation = 1; for (let i = 0; i < 60; i++) s.tiles[i] = 1;
    s.time = MATCH_SECONDS - 1; expect(standingOf(s, 0).kind).toBe('science'); run(s, 2); expect(s.winner).toBe(0); expect(s.winReason).toMatch('과학');
  });
});
