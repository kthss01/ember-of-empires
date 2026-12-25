import { bigDone, bigFell } from './wonders';
import { BUILDINGS, STAGES, UPGRADE, WORLD } from './config';
import { gated, hpFor } from './era';
import { gap, isBarrier, reachOf } from './shape';
import { clearedBy, recomputeTerritory, siteIssue, type PlaceIssue } from './territory';
import type { Building, BuildingType, GameState, TestAct, Vec2 } from './types';
import { dist } from './util';
import { makeBuilding } from './world';

// 시험 모드의 건물. 재료와 시대와 땅 주인은 보지 않고 자리만 본다. 부르는 곳은 sandbox.ts 하나다.

/** 시험으로 세울 수 있는 건물. 새 건물이 생기면 저절로 들어온다. 화톳마루는 판의 바탕이라 뺀다. */
export const TEST_BUILDINGS: BuildingType[] = (Object.keys(BUILDINGS) as BuildingType[]).filter(t => t !== 'hall');
/** 천천히 지을 때 처음부터 끝까지, 한 단계 올릴 때 걸리는 초. 한 판에 세울 수 있는 수 */
export const SITE = { seconds: 24, raise: 8, most: 160 };
/** 이 건물이 오를 수 있는 가장 높은 단계 */
export const topLevel = (type: BuildingType): number => (UPGRADE.types.includes(type) ? UPGRADE.max[4] : 1);

/** 땅 주인과 자재를 빼고 자리만 보아, 걸리는 까닭을 돌려준다. 화면의 밑그림도 이것을 쓴다. */
export function testIssue(state: GameState, civId: number, type: BuildingType, at: Vec2, rot = 0): PlaceIssue | null {
  // 온 땅이 우리 것이고 광산 곁에는 늘 돌이 있는 셈으로 친다.
  const ore = type === 'mine' ? [{ kind: 'stone' as const, pos: at, max: 1, at: 0 }] : state.regrowth;
  return siteIssue({ ...state, tiles: state.tiles.map(() => civId), regrowth: ore }, civId, type, at, rot);
}

export function buildAct(state: GameState, mine: number, foe: number, t: Extract<TestAct, { act: 'build' | 'level' | 'raze' | 'mend' }>): string | null {
  if (t.act === 'build') {
    const civ = t.foe ? foe : mine, rot = isBarrier(t.building) && Number.isFinite(t.rot) ? t.rot! : 0;
    if (!TEST_BUILDINGS.includes(t.building)) return '세울 수 없는 건물입니다';
    if (!t.at || !Number.isFinite(t.at.x) || !Number.isFinite(t.at.z)) return '지도 밖입니다';
    if (state.buildings.length >= SITE.most) return '건물이 너무 많습니다. 몇 채를 지우고 다시 하세요';
    const issue = testIssue(state, civ, t.building, t.at, rot);
    if (issue) return issue.text;
    const b = makeBuilding(state, civ, t.building, t.at, false, rot);
    b.delivered = { ...BUILDINGS[t.building].cost };
    if (t.slow) (state.sandbox!.sites ??= []).push(b.id); else done(state, b);
    return null;
  }
  const b = state.buildings.find(x => x.id === t.buildingId);
  if (!b) return '없는 건물입니다';
  if (t.act === 'mend') { delete b.scar; b.hp = b.maxHp = hpFor(b, state.civs[b.civId].era, gated(state, b.civId)); return null; }
  if (t.act === 'raze') {
    if (b.type === 'hall') return '화톳마루는 지울 수 없습니다';
    remove(state, [b]);
    return null;
  }
  if (b.progress < 1) return '먼저 다 지어야 합니다';
  if (!Number.isInteger(t.level) || t.level < 1 || t.level > topLevel(b.type)) return '없는 단계입니다';
  if (t.slow && t.level > b.level) { b.upgrade = 0; (state.sandbox!.sites ??= []).push(b.id); return null; }
  setLevel(state, b, t.level);
  return null;
}
/** 화톳마루만 남기고 모두 지운다. */
export function razeAll(state: GameState, civ: number): void { remove(state, state.buildings.filter(b => b.civId === civ && b.type !== 'hall')); }
function remove(state: GameState, gone: Building[]): void {
  state.buildings = state.buildings.filter(b => !gone.includes(b));
  for (const b of gone) bigFell(state, b, null, true);
  recomputeTerritory(state);
}
function setLevel(state: GameState, b: Building, level: number): void {
  const part = b.hp / b.maxHp;
  b.level = level; b.upgrade = null;
  b.maxHp = hpFor(b, state.civs[b.civId].era, gated(state, b.civId)); b.hp = b.maxHp * part;
  recomputeTerritory(state);
}
/** 다 지었을 때. build.ts의 끝맺음과 같은 일을 하되 지은 공은 세지 않는다. */
function done(state: GameState, b: Building): void {
  clear(state, b);
  b.progress = 1; delete b.tasks; b.doneAt = state.time;
  b.maxHp = b.hp = hpFor(b, state.civs[b.civId].era, gated(state, b.civId));
  recomputeTerritory(state);
  bigDone(state, b);
}
const clear = (state: GameState, b: Building): void => { const gone = clearedBy(state, b.type, b.pos, b.rot); if (gone.length) state.nodes = state.nodes.filter(n => !gone.includes(n)); };

/** 천천히 짓는 곳의 한 틱 */
export function stepSites(state: GameState, dt: number): void {
  const box = state.sandbox;
  if (!box?.sites?.length) return;
  box.sites = box.sites.filter(id => {
    const b = state.buildings.find(x => x.id === id);
    if (!b) return false;
    if (b.progress < 1) {
      const from = b.progress;
      b.progress = Math.min(1, from + dt / SITE.seconds);
      b.hp = Math.min(b.maxHp, b.hp + (b.progress - from) * b.maxHp * 0.9);
      if (from < STAGES[0].upto && b.progress >= STAGES[0].upto) clear(state, b);
      if (b.progress >= 1) { done(state, b); return false; }
      return true;
    }
    if (b.upgrade === null) return false;
    b.upgrade = Math.min(1, b.upgrade + dt / SITE.raise);
    if (b.upgrade < 1) return true;
    setLevel(state, b, b.level + 1);
    return false;
  });
}

// ---------- 빈자리 찾기 ----------

/** 가운데에서 바깥으로 돌며 알맞은 자리를 찾는다. */
export function around(mid: Vec2, most: number, step: number, ok: (p: Vec2) => boolean): Vec2 | null {
  for (let r = 0; r <= most; r += step) for (let i = 0, n = r ? 12 : 1; i < n; i++) {
    const a = (i / n) * Math.PI * 2, p = { x: mid.x + Math.sin(a) * r, z: mid.z + Math.cos(a) * r };
    if (Math.max(Math.abs(p.x), Math.abs(p.z)) < WORLD / 2 - 4 && ok(p)) return p;
  }
  return null;
}
/** a에서 b까지 건물에 막히지 않는가 */
export function clearPath(state: GameState, a: Vec2, b: Vec2): boolean {
  const n = Math.ceil(dist(a, b)), near = state.buildings.filter(x => dist(x.pos, a) < n + reachOf(x.type) + 1);
  for (let i = 1; i < n; i++) { const p = { x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }; if (near.some(x => gap(x, p) < 0.2)) return false; }
  return true;
}
