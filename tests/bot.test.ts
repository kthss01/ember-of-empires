import { describe, expect, it } from 'vitest';
import { botHeard, thinkBot } from '../src/sim/bot';
import { SKILLS } from '../src/sim/bot-body';
import { ERAS, TICK } from '../src/sim/config';
import { eraCost } from '../src/sim/era';
import { mercCount } from '../src/sim/merc';
import { cultureGoal } from '../src/sim/victory';
import { WORLD_FEAST } from '../src/sim/finale';
import { dues } from '../src/sim/bot-plan';
import { startSwing } from '../src/sim/combat';
import { lookup } from '../src/sim/lookup';
import { makeNpc } from '../src/sim/npc';
import { applyCommand, step } from '../src/sim/step';
import { TECHS } from '../src/sim/techs';
import type { Command, Danger, Difficulty, GameState, TechId, Unit } from '../src/sim/types';
import { dist } from '../src/sim/util';
import { arena, done, game, hall, hero, rich, rivalHero, run, startSiege } from './helpers';

/** 상대 캐릭터만 깨어 있는 빈 판 */
function duelGround(level: Difficulty = 'normal'): { s: GameState; b: Unit; me: Unit } {
  const s = arena(), b = rivalHero(s), me = hero(s);
  s.difficulty = level; b.bot!.thinkAt = 0; s.time = 100;
  return { s, b, me };
}
/** 봇이 스스로 바꿔도 되는 것(기억, 길, 난수)을 뺀 나머지 상태 */
const outside = (s: GameState) => JSON.stringify({ ...s, rng: 0, units: s.units.map(u => ({ ...u, bot: null, nav: null })) });

describe('사람과 같은 규칙', () => {
  it('생각하는 동안 상태를 고치지 않고 명령만 내보낸다', () => {
    const s = game(3, 'normal'), b = rivalHero(s), seen = new Set<string>();
    for (let i = 0; i < 20 * 240; i++) {
      b.bot!.thinkAt = 0;
      const before = i % 10 ? '' : outside(s), cmds: Command[] = thinkBot(s, lookup(s), b);
      if (before) expect(outside(s)).toBe(before);
      for (const c of cmds) { seen.add(c.type); expect('unitId' in c ? c.unitId : 'civId' in c ? c.civId : -1).toBe('unitId' in c ? b.id : b.civId); botHeard(s, b, c, applyCommand(s, c)); }
      b.bot!.thinkAt = 1e9; step(s, TICK);
    }
    for (const t of ['heroInput', 'place', 'learn'] as const) expect(seen).toContain(t);
  });
  it('난이도는 손놀림만 바꾸고 자재는 똑같이 준다', () => {
    const [a, b] = (['easy', 'normal'] as const).map(d => { const s = game(5, d); for (const u of s.units) if (u.bot) u.bot.thinkAt = 1e9; run(s, 60); return s; });
    expect(b.civs[1].stock).toEqual(a.civs[1].stock); expect(b.civs[1].knowledge).toBe(a.civs[1].knowledge);
    expect(rivalHero(b).maxHp).toBe(rivalHero(a).maxHp);
    expect(SKILLS.easy.react).toBeGreaterThan(SKILLS.normal.react); expect(SKILLS.normal.react).toBeGreaterThan(0.2);
  });
  it('저장했다 불러와도 똑같이 이어서 생각한다', () => {
    const a = game(9, 'normal'); run(a, 150);
    const b = JSON.parse(JSON.stringify(a)) as GameState;
    run(a, 60); run(b, 60);
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });
});

describe('살림', () => {
  it('캐서 맡기고 건물을 짓고, 옛터를 뒤지고 야영지를 몰아낸다', () => {
    const s = game(1, 'normal'), civ = s.civs[1]; run(s, 60 * 9);
    expect(civ.deeds.mined).toBeGreaterThan(500);
    expect(s.buildings.filter(b => b.civId === 1 && b.progress >= 1).length).toBeGreaterThanOrEqual(6);
    expect(civ.techs.length).toBeGreaterThanOrEqual(3); expect(civ.deeds.relics).toBeGreaterThan(0); expect(civ.deeds.camps).toBeGreaterThan(0);
  });
  it('쉬움은 보통보다 느리지만 멈추지 않는다', () => {
    const [e, n] = (['easy', 'normal'] as const).map(d => [1, 2].reduce((sum, seed) => { const s = game(seed, d); run(s, 60 * 6); return sum + s.civs[1].deeds.mined; }, 0));
    expect(e).toBeGreaterThan(400); expect(n).toBeGreaterThan(e);
  });
  it('아직 안 되는 일이 많아도 할 수 있는 일을 계속한다', () => {
    const s = game(2, 'normal'), b = rivalHero(s);
    b.bot!.later = Object.fromEntries(['craft', 'refine', 'cook', 'eat', 'trade', 'temper', 'upgrade', 'skill', 'drink', 'hire', 'equip'].map(k => [`*${k}`, 1e9]));
    run(s, 60 * 6);
    expect(s.civs[1].deeds.mined).toBeGreaterThan(350); expect(s.buildings.filter(x => x.civId === 1 && x.progress >= 1).length).toBeGreaterThanOrEqual(5);
  });
  it('거절당한 명령은 미루고, 없는 기능은 그 종류를 통째로 미룬다', () => {
    const { s, b } = duelGround();
    botHeard(s, b, { type: 'craft', unitId: b.id, item: 'axe1' }, '자재가 부족합니다');
    botHeard(s, b, { type: 'refine', unitId: b.id, good: 'plank', count: 1 }, '아직 준비 중입니다');
    expect(b.bot!.later!['craft:axe1']).toBeGreaterThan(s.time); expect(b.bot!.later!['*craft']).toBeUndefined(); expect(b.bot!.later!['*refine']).toBeGreaterThan(s.time + 30);
  });
  it('들고 있는 것까지 합쳐야 자재가 되면 먼저 맡기고 짓는다', () => {
    const { s, b } = duelGround(), h = hall(s, 1), site = done(s, 1, 'storehouse', { x: h.pos.x + 14, z: h.pos.z });
    Object.assign(site, { progress: 0, delivered: {} }); b.pos = { x: site.pos.x + 5, z: site.pos.z };
    Object.assign(s.civs[1].stock, { wood: 30, stone: 40 }); b.carry = { kind: 'wood', amount: 14 };
    run(s, 60);
    expect(site.progress).toBe(1);
  });
  it('이집트는 남는 곡식을 장터에 판다', () => {
    const play = (factionId: 'irang' | 'moru', food: number) => {
      const { s, b } = duelGround('normal'), h = hall(s, 1), c = s.civs[1]; rich(s); c.factionId = factionId; c.era = 1; c.stock.food = food;
      done(s, 1, 'farm', { x: h.pos.x + 13, z: h.pos.z }); done(s, 1, 'market', { x: h.pos.x - 13, z: h.pos.z });
      b.bot!.later = Object.fromEntries(['craft', 'cook', 'hire', 'refine', 'learn', 'era', 'temper'].map(k => [`*${k}`, 1e9]));
      for (const t of ['workshop', 'cookfire', 'house', 'outpost', 'storehouse', 'barracks', 'academy', 'tower', 'mine', 'monument', 'stable'] as const) b.bot!.later[`place:${t}`] = 1e9;
      run(s, 60); return food - c.stock.food;
    };
    expect(play('irang', 900)).toBeGreaterThan(95); expect(play('moru', 900)).toBeLessThan(40);
  });
  it('금이 모이면 수련터에서 용병을 고용한다', () => {
    const { s, b } = duelGround(), h = hall(s, 1); rich(s);
    done(s, 1, 'barracks', { x: h.pos.x + 13, z: h.pos.z }); b.bot!.later = Object.fromEntries(['craft', 'place', 'cook'].map(k => [`*${k}`, 1e9]));
    for (const t of ['workshop', 'cookfire', 'house', 'outpost', 'storehouse', 'farm'] as const) b.bot!.later[`place:${t}`] = 1e9;
    run(s, 40);
    expect(s.units.some(u => u.civId === 1 && u.squadId !== null)).toBe(true);
  });
});

describe('싸움', () => {
  it('상대의 동작을 본 뒤 반응 시간이 지나야 막거나 피한다', () => {
    const rate = (level: Difficulty): number => {
      let hit = 0;
      for (let k = 0; k < 60; k++) {
        const { s, b, me } = duelGround(level); s.rng = k * 7919; me.pos = { x: 0, z: 0 }; b.pos = { x: 0, z: 2.2 }; b.stamina = 100;
        startSwing(s, me, { x: 0, z: 1 }); me.act!.hitAt = s.time + 0.9; me.act!.until = s.time + 1.3;
        const from = s.time;
        for (; s.time < from + 0.85; s.time += TICK) {
          b.bot!.thinkAt = 0; b.act = null;
          const answer = thinkBot(s, lookup(s), b).some(c => c.type === 'dodge' || (c.type === 'heroInput' && c.input.block));
          if (!answer) continue;
          expect(s.time - from).toBeGreaterThanOrEqual(SKILLS[level].react - 1e-9); hit++; break;
        }
      }
      return hit / 60;
    };
    const easy = rate('easy'), normal = rate('normal');
    expect(easy).toBeGreaterThan(0.15); expect(normal).toBeGreaterThan(easy + 0.1); expect(normal).toBeLessThan(1);
  });
  it('큰 공격이 떨어질 자리에서 벗어난다', () => {
    const { s, b, me } = duelGround(); me.pos = { x: 60, z: 60 }; b.pos = { x: 0, z: 0 }; const wild = s.civs.length - 1;
    makeNpc(s, wild, 'raider', { x: 0, z: 3 });
    s.dangers.push({ id: 999, at: { x: 0, z: 0 }, radius: 3.5, from: s.time, until: s.time + 1.3, civId: wild } as Danger); run(s, 1.25);
    expect(dist(b.pos, { x: 0, z: 0 })).toBeGreaterThan(3.5);
  });
  it('크게 밀리면 화톳마루로 물러난다', () => {
    const { s, b, me } = duelGround(), h = hall(s, 1); me.pos = { x: 60, z: 60 }; b.pos = { x: h.pos.x - 40, z: h.pos.z }; b.hp = b.maxHp * 0.25;
    for (let i = 0; i < 4; i++) { const w = makeNpc(s, s.civs.length - 1, 'raider', { x: b.pos.x - 6, z: b.pos.z + i }); w.mind = { ...w.mind!, mode: 'fight', until: 1e9 }; }
    const far = dist(b.pos, h.pos); run(s, 3);
    expect(b.activity === 'down' || dist(b.pos, h.pos) < far - 8).toBe(true); expect(b.bot!.tally!.fled).toBeGreaterThan(0);
  });
  it('공사터로 가다 못 이길 적에게 막히면 그곳을 한동안 접는다', () => {
    const { s, b } = duelGround(), wild = s.civs.length - 1, site = done(s, b.civId, 'outpost', { x: 0, z: 0 });
    site.progress = 0.5; b.pos = { x: 10, z: -10 };
    Object.assign(b.bot!, { goal: 'build', kind: 'outpost', targetId: site.id, at: { ...site.pos }, planAt: 1e9 });
    for (let i = 0; i < 6; i++) { const f = makeNpc(s, wild, 'chief', { x: 4 + i, z: -5 }, 3); f.mind = { ...f.mind!, mode: 'raid' }; }
    run(s, 1);
    expect(b.bot!.goal).not.toBe('build'); expect(b.bot!.shun).toHaveLength(1);
    // 적이 사라져도 접어 둔 동안에는 가지 않고, 때가 지나면 다시 간다.
    s.units = s.units.filter(u => u.kind !== 'chief'); b.hp = b.maxHp; b.bot!.planAt = 0; const until = b.bot!.shun![0].until;
    while (s.time < until - 1) { run(s, 1); expect(b.bot!.targetId).not.toBe(site.id); }
    let back = false; for (let i = 0; i < 60 && !back; i++) { run(s, 1); back = b.bot!.targetId === site.id; }
    expect(back).toBe(true);
  });
  it('덤비는 야만인과 싸워 이긴다', () => {
    const { s, b, me } = duelGround(); me.pos = { x: 60, z: 60 }; b.pos = { x: 0, z: 0 };
    const w = makeNpc(s, s.civs.length - 1, 'raider', { x: 5, z: 0 }); run(s, 40);
    expect(s.units.includes(w) && w.activity !== 'down').toBe(false); expect(b.kills).toBe(1);
  });
});

describe('공방전', () => {
  it('이길 만하면 가까운 봉화대로 쳐들어간다', () => {
    const { s, b, me } = duelGround(); me.pos = { x: -70, z: 70 }; b.pos = { x: 6, z: 0 };
    const post = done(s, 0, 'outpost', { x: -8, z: 0 }); startSiege(s); run(s, 30);
    expect(b.bot!.tally!.sorties).toBeGreaterThan(0); expect(post.hp).toBeLessThan(post.maxHp);
  });
  it('평화 때는 남의 건물을 치러 가지 않는다', () => {
    const { s, b, me } = duelGround(); me.pos = { x: -70, z: 70 }; b.pos = { x: 6, z: 0 };
    const post = done(s, 0, 'outpost', { x: -8, z: 0 }); run(s, 30);
    expect(post.hp).toBe(post.maxHp); expect(b.bot!.tally?.sorties).toBeUndefined();
  });
  it('우리 건물이 맞으면 지키러 온다', () => {
    const { s, b, me } = duelGround(), h = hall(s, 1), post = done(s, 1, 'outpost', { x: h.pos.x - 30, z: h.pos.z });
    b.pos = { x: h.pos.x + 6, z: h.pos.z }; me.pos = { x: post.pos.x - 3, z: post.pos.z }; me.hp = me.maxHp = 1e5; startSiege(s);
    for (let i = 0; i < 8; i++) { post.hurtAt = s.time; run(s, 1); }
    expect(dist(b.pos, post.pos)).toBeLessThan(12);
  });
});

describe('뒤처진 AI', () => {
  it('배울 것이 없는데 지식만 쌓이면, 용병이 거듭 쓰러져도 금을 남겨 시대부터 연다', () => {
    const s = game(3, 'normal'), b = s.units.find(u => u.bot)!, c = s.civs[b.civId], h = hall(s, b.civId).pos; b.pos = { x: h.x + 6, z: h.z }; b.bot!.aim = 'land'; b.bot!.later = { aim: 1e9 };
    c.era = 2; c.techs = (Object.keys(TECHS) as TechId[]).filter(t => TECHS[t].era <= 2); c.knowledge = 900; done(s, c.id, 'barracks', { x: h.x + 14, z: h.z }); done(s, c.id, 'workshop', { x: h.x, z: h.z + 14 });
    // 금만 조금 모자라다. 전에는 용병이 셋보다 적으면 이 금으로 용병을 샀다.
    Object.assign(c.stock, { ...ERAS[2].cost, wood: 200, stone: 200, gold: 100 });
    let hired = 0; for (let i = 0; i < 240 && c.era < 3; i++) { run(s, 1); hired = Math.max(hired, c.deeds.hired); }
    expect(hired).toBe(0); expect(c.era).toBe(3);
  });
});

describe('승리로 가는 길', () => {
  /** 이 승리를 노리는 AI가 지금 배우려는 것 */
  const learns = (aim: NonNullable<NonNullable<Unit['bot']>['aim']>, era: 1 | 2 | 4, known: TechId[], insights: TechId[] = []): TechId[] => {
    const s = game(3, 'normal'), b = s.units.find(u => u.bot)!, c = s.civs[b.civId]; b.bot!.aim = aim; b.bot!.later = { aim: 1e9 }; b.bot!.thinkAt = 0;
    c.era = era; c.techs = known; c.insights = insights; c.knowledge = 5000;
    return thinkBot(s, lookup(s), b).flatMap(x => (x.type === 'learn' ? [x.tech] : []));
  };
  const upTo = (era: number): TechId[] => (Object.keys(TECHS) as TechId[]).filter(t => TECHS[t].era < era);
  it('다른 기술이 싸졌어도 배움터를 여는 글자와 승리의 기술을 건너뛰지 않는다', () => {
    expect(learns('land', 1, [...upTo(1), 'kiln'], ['tame', 'wheel', 'trade'])).toEqual(['writing']);
    // 이미 다음 시대로 넘어왔어도 돌아가서 배운다.
    expect(learns('land', 2, [...upTo(1), 'kiln', 'mining', 'tame', 'wheel'], ['drill'])).toEqual(['writing']);
    expect(learns('culture', 2, upTo(2), ['gunpowder', 'drill'])).toEqual(['arts']);
    expect(learns('science', 2, upTo(2), ['gunpowder', 'arts'])).toEqual(['calendar']);
    expect(learns('culture', 4, upTo(4), ['tracks'])).toEqual(['broadcast']);
  });
  it('승리가 가까우면 마지막 걸음의 몫을 남기고, 멀거나 쉬우면 남기지 않는다', () => {
    const s = game(3, 'normal'), b = s.units.find(u => u.bot)!, c = s.civs[b.civId], h = hall(s, b.civId).pos; b.bot!.aim = 'culture'; c.era = 4;
    const keep = () => dues({ state: s, L: lookup(s), u: b, bot: b.bot!, civ: c, skill: SKILLS[s.difficulty], hall: hall(s, b.civId), out: [] });
    c.culture = 3000; expect(keep()).toEqual({}); // 걸작이 없으면 아직 멀다.
    done(s, c.id, 'wonder', { x: h.x + 40, z: h.z }); expect(keep()).toEqual(WORLD_FEAST);
    c.era = 3; expect(keep()).toEqual(eraCost(s, c)); c.culture = 500; expect(keep()).toEqual({});
    c.culture = 3000; s.difficulty = 'easy'; expect(keep()).toEqual({});
    s.difficulty = 'normal'; b.bot!.aim = 'science'; c.era = 4; c.observation = 1; done(s, c.id, 'launchpad', { x: h.x - 40, z: h.z });
    expect(keep()).toEqual({ steel: 16, parts: 13 }); c.rocket = { parts: 5, work: 0, paid: false, go: true, count: 0 }; expect(keep()).toEqual({});
  });
  it('남겨 둔 몫을 헐지 않고, 문화가 차면 하던 일을 두고 곧바로 잔치를 연다', () => {
    const s = game(3, 'normal'), b = s.units.find(u => u.bot)!, c = s.civs[b.civId], h = hall(s, b.civId).pos; b.pos = { x: h.x + 6, z: h.z }; b.bot!.aim = 'culture'; b.bot!.later = { aim: 1e9 };
    c.era = 4; c.techs = (Object.keys(TECHS) as TechId[]).filter(t => t !== 'electric'); c.knowledge = 0; rich(s);
    done(s, c.id, 'wonder', { x: h.x + 45, z: h.z }); done(s, c.id, 'workshop', { x: h.x, z: h.z + 16 }); done(s, c.id, 'barracks', { x: h.x + 18, z: h.z + 4 });
    // 창고는 넉넉하고 금만 잔치 값보다 조금 많다. 지킬 용병 넷을 갖춘 뒤에는 어디에도 그 아래로 쓰지 않는다.
    c.stock.gold = 900; let least = Infinity, full = false;
    for (let i = 0; i < 240 && mercCount(s, c.id) < 4; i++) { c.culture = cultureGoal(s.time) - 100; run(s, 1); }
    expect(mercCount(s, c.id)).toBeGreaterThanOrEqual(4); c.stock.gold = WORLD_FEAST.gold! + 40;
    // 공방전이 곧이라 전에는 이 금으로 용병을 더 샀다.
    for (let i = 0; i < 150; i++) { c.culture = cultureGoal(s.time) - 100; s.siege = { phase: 'peace', until: s.time + 100, round: 3 }; run(s, 1); if (mercCount(s, c.id) >= 4) least = Math.min(least, c.stock.gold); }
    expect(least).toBeGreaterThanOrEqual(WORLD_FEAST.gold!);
    for (let i = 0; i < 5 && !full; i++) { c.culture = cultureGoal(s.time) + 5; run(s, 1); full = c.feastHold !== undefined; }
    expect(full).toBe(true);
  });
  /** 큰길까지 연 넉넉한 AI가 차례로 터를 닦은 건물 */
  const order = (aim: NonNullable<NonNullable<Unit['bot']>['aim']>, seconds: number): string[] => {
    const { s, b } = duelGround(), c = s.civs[1], h = hall(s, 1).pos, had = new Set<number>(); rich(s); c.factionId = 'irang'; c.era = 2; c.techs = upTo(3); b.bot!.aim = aim; b.bot!.later = { aim: 1e9 };
    for (const [t, x, z] of [['workshop', 0, 16], ['storehouse', 14, 8], ['cookfire', -14, 8], ['academy', 16, -8]] as const) done(s, 1, t, { x: h.x + x, z: h.z + z });
    for (const x of s.buildings) had.add(x.id);
    const out: string[] = [];
    for (let k = 0; k < seconds; k++) { run(s, 1); for (const x of s.buildings) if (x.civId === 1 && !had.has(x.id)) { had.add(x.id); out.push(x.type); x.progress = 1; } }
    return out;
  };
  it('어느 승리를 노려도 밭과 큰 건축보다 수련터를 먼저 짓는다', () => {
    for (const aim of ['land', 'culture', 'science'] as const) { const list = order(aim, 60), at = list.indexOf('barracks'); expect(at, `${aim}: ${list}`).toBeGreaterThanOrEqual(0); for (const t of ['farm', 'market', 'wonder', 'observatory']) expect(list.slice(0, at), aim).not.toContain(t); }
  });
  it('문화를 노리면 걸작보다 기념비를 먼저 세운다', () => {
    const list = order('culture', 150), at = list.indexOf('wonder'); expect(at, `${list}`).toBeGreaterThan(0);
    expect(list.indexOf('monument'), `${list}`).toBeGreaterThan(-1); expect(list.indexOf('monument')).toBeLessThan(at);
  });
  it('금이 남으면 모자란 재료를 장터에서 사고, 빠듯하면 사지 않는다', () => {
    const bought = (gold: number): number => {
      const { s, b } = duelGround(), c = s.civs[1], h = hall(s, 1).pos; rich(s); c.era = 2; c.techs = upTo(3); b.bot!.aim = 'science'; b.bot!.later = { aim: 1e9, '*hire': 1e9 };
      for (const [t, x, z] of [['workshop', 0, 16], ['market', 14, 8], ['barracks', -16, 8]] as const) done(s, 1, t, { x: h.x + x, z: h.z + z });
      Object.assign(c.stock, { brick: 0, plank: 0, gold }); run(s, 40); return c.deeds.traded;
    };
    expect(bought(900)).toBeGreaterThan(1); expect(bought(140)).toBe(0);
  });
});
