import { TICK } from '../src/sim/config';
import { step } from '../src/sim/step';
import type { BuildingType, Difficulty, GameState, Good, HeroInput, Unit, Vec2 } from '../src/sim/types';
import { recomputeTerritory } from '../src/sim/territory';
import { createGame, makeBuilding } from '../src/sim/world';

export const game = (seed = 7, difficulty: Difficulty = 'easy'): GameState =>
  createGame({ seed, difficulty, civs: [{ factionId: 'neoul', heroes: 1 }, { factionId: 'moru', heroes: 0 }] });
export const run = (s: GameState, seconds: number): void => { for (let i = 0; i < seconds / TICK; i++) step(s, TICK); };
export const hero = (s: GameState): Unit => s.units.find(u => u.hero && !u.bot)!;
export const rivalHero = (s: GameState): Unit => s.units.find(u => u.bot)!;
export const hall = (s: GameState, civId = 0) => s.buildings.find(b => b.civId === civId && b.type === 'hall')!;
export const input = (over: Partial<HeroInput> = {}): HeroInput => ({ dir: { x: 0, z: 0 }, sprint: false, work: false, attack: false, block: false, aiming: false, aim: { x: 0, z: 0 }, pitch: 0, ...over });
export const done = (s: GameState, civId: number, type: BuildingType, at: Vec2, rot = 0) => makeBuilding(s, civId, type, at, true, rot);
export const rich = (s: GameState): void => { for (const c of s.civs) if (!c.wild) for (const k of Object.keys(c.stock) as Good[]) c.stock[k] = 5000; };

/** 평평한 빈 땅에 두 본진이 가까이 선 판. 자원, 야만인, 주민을 치우고 상대 AI를 멈춘다. 규칙 하나만 볼 때 쓴다. */
export function arena(): GameState {
  const s = game();
  s.units = s.units.filter(u => u.kind === 'hero'); s.nodes = []; s.camps = []; s.relics = []; delete s.trader; delete s.hamlet;
  for (const c of s.civs) delete c.folk;
  for (const u of s.units) u.bot = u.bot && { ...u.bot, thinkAt: 1e9 };
  delete s.landSeed;
  for (const h of s.buildings) {
    const at = h.civId ? { x: 48, z: -48 } : { x: -48, z: 48 }, dx = at.x - h.pos.x, dz = at.z - h.pos.z;
    for (const u of s.units) if (u.civId === h.civId) u.pos = { x: u.pos.x + dx, z: u.pos.z + dz };
    h.pos = at;
  }
  recomputeTerritory(s);
  return s;
}
/** 공방전이 막 시작된 때로 옮긴다. */
export function startSiege(s: GameState, round = 1): void { s.siege = { phase: 'active', until: s.time + 360, round }; }
