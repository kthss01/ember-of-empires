import { expect } from 'vitest';
import { MATCH_SECONDS, TICK } from '../src/sim/config';
import { step } from '../src/sim/step';
import type { BuildingType, Difficulty, Era, FactionId, GameState, HeroInput, Unit, Vec2 } from '../src/sim/types';
import { createGame, makeBuilding } from '../src/sim/world';
import { loadRules } from './bundled';

export const game = (seed = 7, difficulty?: Difficulty): GameState =>
  createGame({ seed, difficulty, civs: [{ factionId: 'neoul', heroes: 1 }, { factionId: 'moru', heroes: 0 }] });
export const run = (s: GameState, seconds: number): void => { for (let i = 0; i < seconds / TICK; i++) step(s, TICK); };
export const hero = (s: GameState): Unit => s.units.find(u => u.hero)!;
export const hall = (s: GameState, civId = 0) => s.buildings.find(b => b.civId === civId && b.type === 'hall')!;
export const input = (over: Partial<HeroInput> = {}): HeroInput => ({ dir: { x: 0, z: 0 }, sprint: false, work: false, attack: false, ...over });
export const done = (s: GameState, civId: number, type: BuildingType, at: Vec2, rot = 0) => makeBuilding(s, civId, type, at, true, rot);
export const rich = (s: GameState): void => { for (const c of s.civs) c.stock = { wood: 5000, stone: 5000, food: 5000 }; };

/** 사람과 자원을 치워 규칙 하나만 볼 수 있게 한 판. AI는 멈춰 둔다. */
export function arena(): GameState {
  const s = game();
  s.units = s.units.filter(u => u.hero); s.nodes = [];
  for (const c of s.civs) c.aiThinkAt = 1e9;
  return s;
}
/** 공방전이 막 시작된 때로 옮긴다. */
export function startSiege(s: GameState, round = 1): void {
  s.siege = { phase: 'active', until: s.time + 360, round };
}

export interface Match { state: GameState; eras: number[][]; sieges: number[]; /** 공방전 차수별로 가장 낮았던 화톳마루 체력 비율 */ hallLow: number[][] }
/** AI끼리 끝까지 두고, 도중에 값이 깨지지 않는지 계속 본다. */
export async function playMatch(seed: number, difficulty: Difficulty, civs = 2, heroes = 0): Promise<Match> {
  const { step, createGame } = await loadRules();
  const names: FactionId[] = ['irang', 'seori', 'moru', 'neoul'];
  const state = createGame({ seed, difficulty, civs: names.slice(0, civs).map((factionId, i) => ({ factionId, heroes: i === 0 ? heroes : 0 })) });
  const eras: number[][] = state.civs.map(() => []), sieges: number[] = [], hallLow = [0, 1, 2, 3, 4].map(() => state.civs.map(() => 1));
  const last: Era[] = state.civs.map(() => 0);
  let phase = state.siege.phase;
  for (let i = 0; i < (MATCH_SECONDS + 1) / TICK && state.winner === null; i++) {
    step(state, TICK);
    if (state.siege.phase !== phase && (phase = state.siege.phase) === 'active') sieges.push(state.time);
    state.civs.forEach((c, n) => { if (c.era !== last[n]) { last[n] = c.era; eras[n].push(state.time); } });
    for (const b of state.buildings) if (b.type === 'hall') hallLow[state.siege.round][b.civId] = Math.min(hallLow[state.siege.round][b.civId], b.hp / b.maxHp);
    if (i % 1200) continue;
    expect(state.units.every(u => Number.isFinite(u.pos.x) && Number.isFinite(u.pos.z) && Number.isFinite(u.hp))).toBe(true);
    expect(state.civs.every(c => c.stock.wood >= -1e-6 && c.stock.stone >= -1e-6 && c.stock.food >= -1e-6)).toBe(true);
  }
  expect(state.winner).not.toBeNull();
  expect(JSON.parse(JSON.stringify(state))).toEqual(state);
  return { state, eras, sieges, hallLow };
}
