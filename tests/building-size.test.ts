import { describe, expect, it } from 'vitest';
import { BODY, BUILDINGS, HEIGHT, LINE_MAX, SIZE, SPACING, TICK } from '../src/sim/config';
import { between, corners, gap, gapTo, pushOut } from '../src/sim/shape';
import { standBy } from '../src/sim/build';
import { padNear } from '../src/sim/finale';
import { lookup } from '../src/sim/lookup';
import { findPath } from '../src/sim/nav';
import { WONDER_IDS } from '../src/sim/techs';
import { starNear } from '../src/sim/victory';
import { applyCommand, step } from '../src/sim/step';
import { clearedBy, placementIssue, placementProblem, recomputeTerritory, siteIssue, snapBarrier, wallLine } from '../src/sim/territory';
import { lowCover, tallOf } from '../src/sim/shots';
import { loadOf, makeVehicle } from '../src/sim/vehicle';
import { createGame, makeBuilding } from '../src/sim/world';
import { dist } from '../src/sim/util';
import type { BuildingType, Good } from '../src/sim/types';
import { arena, done, hall, hero, input, rich, run, startSiege } from './helpers';

const TYPES = Object.keys(BUILDINGS) as BuildingType[];

describe('건물의 밑변', () => {
  it('모든 건물에 밑변과 높이가 있고, radius는 밑변 안에 드는 가장 큰 원이다', () => {
    for (const t of TYPES) { const f = SIZE[t]; expect(BUILDINGS[t].radius, t).toBe(Math.min(f.w, f.d) / 2); expect(HEIGHT[t][0], t).toBeLessThanOrEqual(HEIGHT[t][2]); }
  });
  it('겉면까지의 거리와 밀어내기가 네모를 따른다', () => {
    const s = arena(), h = hall(s), c = h.pos;
    expect(gap(h, { x: c.x + 10, z: c.z })).toBeCloseTo(2); expect(gap(h, { x: c.x, z: c.z + 10 })).toBeCloseTo(3); expect(gap(h, { x: c.x + 7, z: c.z + 6 })).toBe(0);
    const p = { x: c.x + 7.5, z: c.z + 2 }; pushOut(h, p, BODY.radius); expect(gap(h, p)).toBeCloseTo(BODY.radius); expect(p.z).toBeCloseTo(c.z + 2);
  });
  it('돌려 놓은 네모 사이의 거리는 어느 쪽에서 재도 같다', () => {
    const o = { x: 0, z: 0 };
    for (const [rot, x] of [[0, 14], [0.6, 15], [Math.PI / 2, 13], [2.2, 16]] as const) expect(between('workshop', o, 0, 'house', { x, z: 3 }, rot)).toBeCloseTo(between('house', { x, z: 3 }, rot, 'workshop', o, 0));
    expect(between('workshop', o, 0, 'house', { x: 10.9, z: 0 }, 0)).toBeCloseTo(10.9 - 5 - 3.5); expect(between('workshop', o, 0, 'house', { x: 4, z: 0 }, 0.7)).toBe(0);
    expect(between('workshop', o, 0, 'tower', { x: 0, z: 10 }, 0)).toBeCloseTo(10 - 4 - 2.5);
  });
});

describe('새 크기로 놓기', () => {
  const ready = () => { const s = arena(); rich(s); s.civs[0].era = 2; return s; };
  it('건물 사이는 2.4m 넘게 띄운다', () => {
    const s = ready(), h = hall(s).pos, x = SIZE.hall.w / 2 + SIZE.house.w / 2;
    expect(placementProblem(s, 0, 'house', { x: h.x + x + SPACING.gap - 0.1, z: h.z })).toMatch('가깝');
    expect(placementProblem(s, 0, 'house', { x: h.x + x + SPACING.gap + 0.1, z: h.z })).toBeNull();
  });
  it('네 귀퉁이가 모두 우리 땅이어야 한다', () => {
    const s = ready(), edge = Math.max(...s.tiles.map((t, i) => (t === 0 && Math.floor(i / 20) === 13 ? ((i % 20) + 1) * 16 - 160 : -999))); // 화톳마루가 선 줄의 끝
    expect(placementProblem(s, 0, 'house', { x: edge - 3, z: 56 })).toMatch('귀퉁이'); expect(placementProblem(s, 0, 'house', { x: edge - 4, z: 56 })).toBeNull();
  });
  it('우리 봉화대끼리는 24m 넘게 띄운다', () => {
    const s = ready(); done(s, 0, 'outpost', { x: -20, z: 48 }); recomputeTerritory(s);
    expect(placementProblem(s, 0, 'outpost', { x: -20, z: 26 })).toMatch('24m'); expect(placementProblem(s, 0, 'outpost', { x: -20, z: 23 })).toBeNull();
  });
  it('터를 닦으면 나무와 풀을 치워 일부를 얻고, 돌은 먼저 캐야 한다. 허물면 다시 자란다', () => {
    const s = ready(), at = { x: -28, z: 48 }, node = (kind: Good, x: number) => { const n = { id: s.nextId++, kind: kind as 'wood', pos: { x, z: 48 }, amount: 60, max: 60 }; s.nodes = [...s.nodes, n]; return n; };
    const rock = node('stone', -29); expect(placementProblem(s, 0, 'house', at)).toMatch('돌'); s.nodes = s.nodes.filter(n => n !== rock);
    node('wood', -27); node('herb', -30); const far = node('wood', -22); expect(clearedBy(s, 'house', at)).toHaveLength(2);
    expect(applyCommand(s, { type: 'place', civId: 0, building: 'house', at })).toBeNull(); expect(s.nodes).toHaveLength(3); // 놓기만 해서는 그대로다.
    const b = s.buildings.at(-1)!, u = hero(s), herb = s.civs[0].stock.herb; u.pos = { x: -28, z: 52 };
    applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ work: true }) }); while (b.progress < 0.3) step(s, TICK);
    expect(s.nodes).toEqual([far]); expect(s.regrowth).toHaveLength(2); expect(s.civs[0].stock.herb).toBeCloseTo(herb + 15, 0); expect(JSON.parse(JSON.stringify(s))).toEqual(s);
    applyCommand(s, { type: 'heroInput', unitId: u.id, input: input() }); run(s, 1); for (const r of s.regrowth) r.at = s.time; run(s, 1); expect(s.nodes).toHaveLength(1);
    applyCommand(s, { type: 'demolish', civId: 0, buildingId: b.id }); u.pos = { x: -10, z: 60 }; for (const r of s.regrowth) r.at = s.time; run(s, 1); expect(s.nodes).toHaveLength(3);
  });
  it('성벽과 성문이 끝을 맞대어 이어진다', () => {
    const s = ready(); done(s, 0, 'gate', { x: -48, z: 24 });
    const at = snapBarrier(s, 0, { x: -38.2, z: 24.6 }, 0, 'wall'); expect(at.x).toBeCloseTo(-39); expect(at.z).toBeCloseTo(24); expect(placementProblem(s, 0, 'wall', at)).toBeNull();
    done(s, 0, 'wall', at); expect(snapBarrier(s, 0, { x: -34, z: 24 }, 0, 'wall').x).toBeCloseTo(-33);
  });
});

describe('새 크기로 지나가기', () => {
  it('우리 성문은 가운데 6m로 지나가고 문루는 막는다. 적은 문 전체에 막힌다', () => {
    for (const [civ, x, through] of [[0, 0, true], [0, 2.4, true], [0, 4.5, false], [1, 0, false]] as const) {
      const s = arena(); startSiege(s); makeBuilding(s, civ, 'gate', { x: 0, z: 0 }, true); const u = hero(s); u.pos = { x, z: 5 };
      applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ dir: { x: 0, z: -1 } }) }); run(s, 3); expect(u.pos.z < -3, `문명${civ} x${x}`).toBe(through);
    }
  });
  it('밭은 걸어서 지나간다', () => {
    const s = arena(); done(s, 0, 'farm', { x: 0, z: 0 }); const u = hero(s); u.pos = { x: 0, z: 8 };
    expect(findPath(s, u.pos, { x: 0, z: -8 }, 1, { civId: 0, breach: false })).toEqual([]);
    applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ dir: { x: 0, z: -1 } }) }); run(s, 5); expect(u.pos.z).toBeLessThan(-6); expect(Math.abs(u.pos.x)).toBeLessThan(0.1);
  });
  it('무너진 성벽 한 칸으로 충차와 투석기가 지나간다', () => {
    for (const type of ['ram', 'catapult'] as const) {
      const s = arena(); startSiege(s); for (const i of [-2, -1, 1, 2]) makeBuilding(s, 1, 'wall', { x: i * 6, z: 0 }, true);
      const u = hero(s), v = makeVehicle(s, 0, type, { x: 0, z: 8 }, Math.PI); v.rider = u.id; u.vehicleId = v.id; u.pos = { ...v.pos };
      applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ dir: { x: 0, z: -1 } }) }); run(s, 14); expect(v.pos.z, type).toBeLessThan(-4);
    }
  });
  it('본진마다 불가사의가 설 자리가 있고, 둘레에서 화톳마루까지 걸어갈 수 있다', () => {
    const s = createGame({ seed: 8, difficulty: 'easy', civs: [{ factionId: 'neoul', heroes: 1 }, { factionId: 'moru', heroes: 0 }] }); rich(s); recomputeTerritory(s);
    for (const c of s.civs.filter(x => !x.wild)) {
      c.era = 2; c.techs.push('arts'); const h = hall(s, c.id).pos; let at = null;
      for (let x = -48; x <= 48 && !at; x += 4) for (let z = -48; z <= 48 && !at; z += 4) if (!placementProblem(s, c.id, 'wonder', { x: h.x + x, z: h.z + z })) at = { x: h.x + x, z: h.z + z };
      expect(at, `문명 ${c.id}`).not.toBeNull(); makeBuilding(s, c.id, 'wonder', at!, true);
      for (const p of corners('wonder', at!, 0)) { 
        const out = { x: p.x + Math.sign(p.x - at!.x), z: p.z + Math.sign(p.z - at!.z) }, path = findPath(s, out, h, 9.5, { civId: c.id, breach: false }), end = path.at(-1) ?? out;
        for (const n of path) for (const b of s.buildings) expect(gapTo(b.type, b.pos, b.rot, n)).toBeGreaterThan(0.2);
        if (path.length) expect(dist(end, h)).toBeLessThan(11);
      }
    }
  });
});

describe('놓을 수 없는 까닭과 걸리는 곳', () => {
  const ready = () => { const s = arena(); rich(s); s.civs[0].era = 2; return s; };
  it('가까운 건물은 어느 것에서 얼마나 띄울지 알려 준다', () => {
    const s = ready(), b = done(s, 0, 'workshop', { x: -20, z: 48 }), at = { x: -20 + 5 + 3.5 + 1.2, z: 48 }, issue = placementIssue(s, 0, 'house', at)!;
    expect(issue.buildings).toEqual([b.id]); expect(issue.text).toContain(BUILDINGS.workshop.name); expect(issue.text).toContain('1.2m 더');
    expect(placementProblem(s, 0, 'house', { x: at.x + 1.21, z: at.z })).toBeNull();
  });
  it('땅 밖으로 나간 귀퉁이와 막고 있는 돌을 짚는다', () => {
    const s = ready(), out = placementIssue(s, 0, 'house', { x: Math.max(...s.tiles.map((t, i) => (t === 0 && Math.floor(i / 20) === 13 ? ((i % 20) + 1) * 16 - 160 : -999))) - 3, z: 56 })!;
    expect(out.corners).toHaveLength(2); for (const p of out.corners!) expect(s.tiles[Math.floor((p.z + 160) / 16) * 20 + Math.floor((p.x + 160) / 16)]).not.toBe(0);
    const n = { id: s.nextId++, kind: 'stone' as const, pos: { x: -28, z: 48 }, amount: 9, max: 9 }; s.nodes = [n];
    expect(placementIssue(s, 0, 'house', { x: -27, z: 48 })).toMatchObject({ nodes: [n.id], text: expect.stringContaining('캐면') });
  });
  it('물이나 비탈에 걸린 자리도 귀퉁이를 짚는다', () => {
    const s = createGame({ seed: 8, difficulty: 'easy', civs: [{ factionId: 'neoul', heroes: 1 }, { factionId: 'moru', heroes: 0 }] }); rich(s); s.tiles = s.tiles.map(() => 0); s.nodes = []; let seen = 0;
    for (let x = -150; x < 150; x += 7) for (let z = -150; z < 150; z += 7) { const i = placementIssue(s, 0, 'house', { x, z }); if (i?.text.includes('비탈') && i.corners) { seen++; expect(i.corners.length).toBeGreaterThan(0); expect(i.corners.length).toBeLessThan(5); } }
    expect(seen).toBeGreaterThan(0);
  });
});

describe('성벽 이어서 놓기', () => {
  const ready = () => { const s = arena(); rich(s); return s; }, walls = (s: ReturnType<typeof ready>) => s.buildings.filter(b => b.type === 'wall');
  /** 사람이 빠져나갈 틈이 없는가: 줄을 따라가며 어느 성벽에도 몸이 닿지 않는 곳이 있는지 본다. */
  const sealed = (s: ReturnType<typeof ready>, a: { x: number; z: number }, b: { x: number; z: number }) => { for (let k = 0; k <= 200; k++) { const p = { x: a.x + ((b.x - a.x) * k) / 200, z: a.z + ((b.z - a.z) * k) / 200 }; if (!s.buildings.some(w => gap(w, p) < BODY.radius)) return false; } return true; };
  it('끌어 놓은 줄은 틈 없이 이어지고, 한 번에 열두 칸까지다', () => {
    const s = ready(), from = { x: -72, z: 30 }, to = { x: -41, z: 34 };
    expect(applyCommand(s, { type: 'placeLine', civId: 0, from, to })).toBeNull(); expect(walls(s)).toHaveLength(5);
    for (let i = 1; i < 5; i++) expect(dist(walls(s)[i].pos, walls(s)[i - 1].pos)).toBeCloseTo(6);
    expect(wallLine(s, 0, { x: -150, z: 0 }, { x: 150, z: 0 })).toHaveLength(LINE_MAX);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
  it('이미 선 성벽 사이의 틈은 길이가 어떻든 사람이 못 지나가게 메운다', () => {
    for (let far = 1.2; far < 26; far += 0.7) {
      const s = ready(), a = { x: -66, z: 30 }, b = { x: a.x + far, z: 30 }; done(s, 0, 'wall', { x: a.x - 3, z: 30 }); done(s, 0, 'wall', { x: b.x + 3, z: 30 }); const before = walls(s).length;
      expect(applyCommand(s, { type: 'placeLine', civId: 0, from: { x: a.x + 0.4, z: 30.5 }, to: { x: b.x - 0.4, z: 29.6 } }), `틈 ${far}`).toBeNull();
      expect(sealed(s, a, b), `틈 ${far}`).toBe(true); expect(walls(s).length - before, `틈 ${far}`).toBe(wallsFor(far));
    }
  });
  const wallsFor = (far: number) => Math.max(1, Math.ceil(far / 6 - 0.05));
  it('꺾어서 이어도 모서리에 틈이 없다', () => {
    const s = ready(); applyCommand(s, { type: 'placeLine', civId: 0, from: { x: -66, z: 30 }, to: { x: -48, z: 30 } });
    expect(applyCommand(s, { type: 'placeLine', civId: 0, from: { x: -48.8, z: 29 }, to: { x: -48, z: 18 } })).toBeNull();
    const last = walls(s).at(-2)!; expect(gap(last, { x: -48, z: 30 })).toBeCloseTo(0); expect(sealed(s, { x: -48, z: 30 }, { x: -48, z: 20 })).toBe(true);
  });
  it('걸리는 칸은 건너뛰고, 한 칸도 놓지 못하면 까닭을 돌려준다', () => {
    const s = ready(); s.nodes = [{ id: s.nextId++, kind: 'stone', pos: { x: -57, z: 30 }, amount: 9, max: 9 }];
    const line = wallLine(s, 0, { x: -66, z: 30 }, { x: -48, z: 30 }); expect(line.map(l => !!l.issue)).toEqual([false, true, false]);
    applyCommand(s, { type: 'placeLine', civId: 0, from: { x: -66, z: 30 }, to: { x: -48, z: 30 } }); expect(walls(s)).toHaveLength(2);
    expect(applyCommand(s, { type: 'placeLine', civId: 0, from: { x: 40, z: -30 }, to: { x: 58, z: -30 } })).toMatch('다른 문명'); expect(walls(s)).toHaveLength(2);
    expect(applyCommand(s, { type: 'placeLine', civId: 0, from: { x: -60, z: 40 }, to: { x: -60, z: 40 } })).toMatch('끌어'); expect(applyCommand(s, { type: 'placeLine', civId: 0, from: { x: NaN, z: 0 }, to: { x: 0, z: 0 } })).toMatch('끌어');
  });
  it('두 배로 쌓은 성벽은 놓지 못한다', () => {
    const s = ready(); done(s, 0, 'wall', { x: -60, z: 30 }); expect(placementProblem(s, 0, 'wall', { x: -59, z: 30 })).toMatch('겹칩'); expect(placementProblem(s, 0, 'wall', { x: -60, z: 31 })).toMatch('겹칩');
  });
});

describe('새 시대의 큰 건축', () => {
  const GREAT: BuildingType[] = ['observatory', 'launchpad', 'wonder', ...WONDER_IDS];
  it('화톳마루의 처음 땅에 저마다 설 자리가 있다', () => {
    for (const seed of [5, 7, 31]) {
      const s = createGame({ seed, civs: [{ factionId: 'moru', heroes: 1 }, { factionId: 'irang', heroes: 0 }] }), h = hall(s).pos;
      for (const t of GREAT) { let n = 0; for (let x = -44; x <= 44; x += 4) for (let z = -44; z <= 44; z += 4) if (!siteIssue(s, 0, t, { x: h.x + x, z: h.z + z })) n++; expect(n, `${seed} ${t}`).toBeGreaterThan(5); }
    }
  });
  it('어느 면에 서도 손이 닿는다', () => {
    const s = arena(), u = hero(s), pad = done(s, 0, 'launchpad', { x: -30, z: 50 }), star = done(s, 0, 'observatory', { x: -62, z: 50 });
    for (let k = 0; k < 8; k++) { const L = lookup(s); u.pos = standBy(pad, k, 1); expect(padNear(L, u), `발사대 ${k}`).toBe(pad); u.pos = standBy(star, k, 1); expect(starNear(L, u), `별바라기터 ${k}`).toBe(star); }
  });
  it('과학과 문화를 노리는 AI는 큰 건축이 설 터를 비워 두었다가 세운다', () => {
    for (const [seed, aim, key] of [[5, 'science', 'launchpad'], [7, 'culture', 'wonder']] as const) {
      const s = createGame({ seed, difficulty: 'normal', civs: [{ factionId: 'moru', heroes: 0 }, { factionId: 'irang', heroes: 0 }] }), b = s.units.find(u => u.bot)!, c = s.civs[b.civId];
      s.units = s.units.filter(u => u.civId === c.id); s.camps = []; c.era = 1; s.siege = { phase: 'peace', until: 1e9, round: 1 };
      for (let i = 0; i < 300; i++) { b.bot!.aim = aim; b.bot!.later = { ...b.bot!.later, aim: 1e9 }; for (const k in c.stock) c.stock[k as Good] = 5000; run(s, 1); if (b.bot!.plot) break; }
      const plot = b.bot!.plot!; expect(plot, aim).toBeTruthy(); expect(siteIssue(s, c.id, key, plot)).toBeNull();
      run(s, 120); for (const x of s.buildings) expect(between(x.type, x.pos, x.rot, key, plot, 0), `${aim} ${x.type}`).toBeGreaterThanOrEqual(SPACING.gap - 1e-6);
    }
  }, 60000);
});

describe('새 크기와 탈것, 엄폐', () => {
  const saddle = (type: 'horse' | 'cart' | 'ram', b: BuildingType, from: { x: number; z: number }) => {
    const s = arena(); s.nodes = []; const u = hero(s), x = done(s, 0, b, { x: 0, z: 0 }), v = makeVehicle(s, 0, type, from); u.pos = { ...from };
    expect(applyCommand(s, { type: 'ride', unitId: u.id })).toBeNull();
    return { s, x, v, go: (dir: { x: number; z: number }, seconds: number) => { for (let k = 0; k < seconds / TICK; k++) { applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ dir }) }); step(s, TICK); } } };
  };
  it('비스듬히 다가간 말과 짐수레는 큰 벽을 따라 돌고, 똑바로 다가가면 선다', () => {
    for (const type of ['horse', 'cart'] as const) {
      const slant = saddle(type, 'barracks', { x: -5.4, z: -15 }); slant.go({ x: 0.6, z: 0.8 }, 9); expect(slant.v.pos.z, type).toBeGreaterThan(SIZE.barracks.d / 2); expect(slant.v.hp).toBe(slant.v.maxHp);
      const front = saddle(type, 'barracks', { x: 0, z: -15 }); front.go({ x: 0, z: 1 }, 9); expect(front.v.pos.z, type).toBeLessThan(-SIZE.barracks.d / 2);
    }
  });
  it('우리 성문은 가운데로 지나가고 문루에는 부딪힌다', () => {
    const way = saddle('ram', 'gate', { x: 0.8, z: -9 }); way.go({ x: 0, z: 1 }, 14); expect(way.v.pos.z).toBeGreaterThan(5);
    const post = saddle('cart', 'gate', { x: SIZE.gate.w / 2 - 0.6, z: -9 }); post.go({ x: 0, z: 1 }, 8); expect(post.v.pos.z).toBeGreaterThan(-5); expect(post.v.pos.z).toBeLessThan(0);
  });
  it('짐수레는 큰 공사터의 어느 면과 귀퉁이에서도 자재를 내린다', () => {
    const f = SIZE.greatgate;
    for (const [a, c] of [[0, 1], [1, 0], [1, 1]]) { const { s, x, v, go } = saddle('cart', 'greatgate', { x: a * (f.w / 2 + 1.8), z: c * (f.d / 2 + 1.8) }); x.progress = 0; x.delivered = {}; v.load = { stone: 40 }; go({ x: 0, z: 0 }, 6); expect(x.delivered.stone).toBeCloseTo(40); expect(loadOf(v)).toBeCloseTo(0); expect(s.buildings).toContain(x); }
  });
  it('터만 닦은 큰 건축은 화살을 막지 않고, 가슴 높이로 올라간 벽 뒤에는 숨을 수 있다', () => {
    const s = arena(); s.nodes = []; const pad = done(s, 0, 'launchpad', { x: 0, z: 0 }); pad.progress = 0.1; expect(tallOf(pad)).toBeLessThanOrEqual(0.5);
    s.buildings.pop(); const b = done(s, 0, 'barracks', { x: 0, z: 0 }), at = { x: 0, z: SIZE.barracks.d / 2 + 0.6 }; b.progress = 0.25; expect(lowCover(s, lookup(s), at)).toBe(true); b.progress = 1; expect(lowCover(s, lookup(s), at)).toBe(false);
  });
});
