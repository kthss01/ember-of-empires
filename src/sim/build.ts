import { BUILDINGS, HERO, STAGES } from './config';
import { costEntries } from './goods';
import type { Lookup } from './lookup';
import { atWar } from './law';
import { gap } from './shape';
import { buildRate, train } from './stats';
import { recomputeTerritory } from './territory';
import type { Building, Command, GameState, Good, Unit } from './types';
import { dist, pushEvent } from './util';

/** 손댈 수 있는 가장 가까운 우리 건물: 짓는 중이거나, 올려 짓는 중이거나, 다친 곳 */
export function buildNear(L: Lookup, u: Unit): Building | null {
  let best: Building | null = null, bestD = 2.4;
  for (const b of L.buildings[u.civId]) {
    if (b.progress >= 1 && b.upgrade === null && b.hp >= b.maxHp) continue;
    const g = gap(b, u.pos);
    if (g < bestD) { bestD = g; best = b; }
  }
  return best;
}
export const stageOf = (b: Building): number => Math.max(0, STAGES.findIndex(s => b.progress < s.upto));
/** 현장에 온 자재의 비율. 가장 모자란 자재를 기준으로 한다. */
export const matsOf = (b: Building): number => costEntries(BUILDINGS[b.type].cost).reduce((m, [g, n]) => Math.min(m, (b.delivered[g] ?? 0) / n), 1);

/** 자재를 나르고 짓고 고친다. 단계(STAGES)마다 필요한 자재가 와 있어야 다음으로 넘어간다. */
export function workOn(state: GameState, u: Unit, b: Building, dt: number): void {
  const rate = buildRate(state, u);
  if (b.progress >= 1) { b.hp = Math.min(b.maxHp, b.hp + rate * (atWar(state) ? 6 : 14) * dt); train(u, 'builder', dt * 0.5); return; }
  const stage = STAGES[stageOf(b)], stock = state.civs[u.civId].stock;
  let room = HERO.deliver * dt;
  for (const [g, n] of costEntries(BUILDINGS[b.type].cost) as [Good, number][]) {
    const have = b.delivered[g] ?? 0, put = Math.min(room, n * stage.mats - have, stock[g]);
    if (put > 1e-9) { stock[g] -= put; b.delivered[g] = have + put; room -= put; }
  }
  if (matsOf(b) < stage.mats - 1e-6) return;
  const before = b.progress;
  b.progress = Math.min(stage.upto, b.progress + (rate * dt) / BUILDINGS[b.type].work);
  if (stage.upto - b.progress < 1e-6) b.progress = stage.upto;
  b.hp = Math.min(b.maxHp, b.hp + (b.progress - before) * b.maxHp * 0.9);
  train(u, 'builder', dt * 1.1);
  if (b.progress >= 1) finish(state, b);
}
function finish(state: GameState, b: Building): void {
  b.hp = b.maxHp; state.civs[b.civId].deeds.built++;
  if (BUILDINGS[b.type].claim) { recomputeTerritory(state); state.ruins = state.ruins.filter(r => dist(r.pos, b.pos) > BUILDINGS[b.type].radius * 2); }
  pushEvent(state, `${BUILDINGS[b.type].name} 완성`, b.civId, b.pos);
}
/** 올려 짓기와 허물기. 살림 세션이 채운다. */
export function buildCommand(_state: GameState, cmd: Command): string | null | undefined {
  return cmd.type === 'upgrade' || cmd.type === 'demolish' ? '아직 준비 중입니다' : undefined;
}
