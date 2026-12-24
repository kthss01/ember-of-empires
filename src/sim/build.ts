import { BEAT, BUILDINGS, ERA_NAMES, SPACING, STAGES, UPGRADE } from './config';
import { addCost, costEntries, GOOD_NAMES, NODES, payCost, RECIPES, scaleCost } from './goods';
import type { Lookup } from './lookup';
import { atWar } from './law';
import { hpFor } from './era';
import { gap, isBarrier } from './shape';
import { buildRate, deliverRate, train } from './stats';
import { canAfford, clearedBy, landGains, recomputeTerritory } from './territory';
import type { Building, BuildingType, Command, Cost, Era, GameState, Good, Unit } from './types';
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
export const stageOf = (b: Building): number => { const i = STAGES.findIndex(s => b.progress < s.upto); return i < 0 ? STAGES.length - 1 : i; };
/** 현장에 온 자재의 비율. 가장 모자란 자재를 기준으로 한다. */
export const matsOf = (b: Building): number => costEntries(BUILDINGS[b.type].cost).reduce((m, [g, n]) => Math.min(m, (b.delivered[g] ?? 0) / n), 1);
/** 지금 단계를 끝내려면 현장에 더 와야 하는 자재 */
export function stageNeeds(b: Building): Cost {
  const out: Cost = {}, mats = STAGES[stageOf(b)].mats;
  if (b.progress < 1) for (const [g, n] of costEntries(BUILDINGS[b.type].cost)) { const left = n * mats - (b.delivered[g] ?? 0); if (left > 1e-6) out[g] = left; }
  return out;
}
/** 자재가 없어 공사가 멈췄으면 그 이유. by를 주면 그 사람이 들고 온 것까지 센다. */
export function buildProblem(state: GameState, b: Building, by?: Unit): string | null {
  const stock = { ...state.civs[b.civId].stock };
  if (by?.carry) stock[by.carry.kind] += by.carry.amount;
  const short = costEntries(stageNeeds(b)).filter(([g, n]) => stock[g] < n - 1e-6);
  return short.length ? `${STAGES[stageOf(b)].name}: ${short.map(([g, n]) => `${GOOD_NAMES[g]} ${Math.ceil(n - stock[g])}`).join(', ')} 더 필요합니다` : null;
}

/** 자재를 나르고 짓고 고친다. 손에 든 것을 먼저 쓰고 모자라면 창고에서 가져온다. 단계(STAGES)마다 필요한 자재가 와 있어야 다음으로 넘어간다. */
export function workOn(state: GameState, u: Unit, b: Building, dt: number): void {
  const lilt = 1 + u.rhythm * BEAT.bonus;
  if (b.progress >= 1) {
    const rate = buildRate(state, u) * lilt;
    if (b.upgrade !== null) {
      b.upgrade = Math.min(1, b.upgrade + (rate * dt) / upgradeWork(b.type, b.level + 1));
      train(u, 'builder', dt * 1.1);
      if (b.upgrade >= 1 - 1e-9) raise(state, b);
    } else { b.hp = Math.min(b.maxHp, b.hp + rate * (atWar(state) ? 11 : 26) * dt); train(u, 'builder', dt * 0.5); }
    return;
  }
  const stage = STAGES[stageOf(b)], stock = state.civs[u.civId].stock;
  let room = deliverRate(state, u) * dt;
  for (const [g, n] of costEntries(BUILDINGS[b.type].cost)) {
    const have = b.delivered[g] ?? 0, held = u.carry?.kind === g ? u.carry.amount : 0, put = Math.min(room, n * stage.mats - have, stock[g] + held);
    if (put <= 1e-9) continue;
    const hand = Math.min(held, put);
    if (hand > 0) { u.carry!.amount -= hand; if (u.carry!.amount < 1e-6) u.carry = null; }
    stock[g] = Math.max(0, stock[g] - (put - hand)); b.delivered[g] = have + put; room -= put;
  }
  if (matsOf(b) < stage.mats - 1e-6) return;
  const before = b.progress;
  b.progress = Math.min(stage.upto, b.progress + (buildRate(state, u, stage.by) * lilt * dt) / BUILDINGS[b.type].work);
  if (stage.upto - b.progress < 1e-6) b.progress = stage.upto;
  if (before < STAGES[0].upto && b.progress >= STAGES[0].upto) clearSite(state, b);
  const gain = b.progress - before;
  b.hp = Math.min(b.maxHp, b.hp + gain * b.maxHp * 0.9);
  // 지붕을 올릴 때 가락이 이어질수록 솜씨 좋게 끝난다.
  if (stage === STAGES[STAGES.length - 1]) b.fine = Math.min(1, b.fine + (gain / (1 - STAGES[STAGES.length - 2].upto)) * Math.min(1, (u.rhythm + (u.job === 'builder' ? 1 : 0)) / BEAT.max));
  train(u, 'builder', dt * 1.1);
  if (b.progress >= 1) finish(state, b);
}
/** 터를 다 닦으면 걸린 나무와 풀이 없어지고 일부가 곳간으로 들어온다. 건물이 사라지면 다시 자란다. */
function clearSite(state: GameState, b: Building): void {
  const gone = clearedBy(state, b.type, b.pos, b.rot), got: Cost = {};
  if (!gone.length) return;
  for (const n of gone) {
    got[n.kind] = (got[n.kind] ?? 0) + Math.floor(n.amount * SPACING.clear);
    if (n.kind !== 'meat' && n.kind !== 'hide') state.regrowth.push({ kind: n.kind, pos: { ...n.pos }, max: n.max, at: state.time + NODES[n.kind].regrow });
  }
  state.nodes = state.nodes.filter(n => !gone.includes(n));
  payCost(state.civs[b.civId].stock, got, -1);
  pushEvent(state, `터를 닦으며 ${costEntries(got).map(([g, n]) => `${GOOD_NAMES[g]} ${n}`).join(', ')}을(를) 얻었습니다`, b.civId, b.pos);
}
function finish(state: GameState, b: Building): void {
  const civ = state.civs[b.civId];
  b.maxHp = b.hp = hpFor(b, civ.era); civ.deeds.built++;
  const before = landGains(state, b.civId);
  if (BUILDINGS[b.type].claim) { recomputeTerritory(state); state.ruins = state.ruins.filter(r => dist(r.pos, b.pos) > BUILDINGS[b.type].radius * 2); }
  const now = landGains(state, b.civId), more = costEntries(now.goods).map(([g, n]): [Good, number] => [g, n - (before.goods[g] ?? 0)]).filter(([g, n]) => g !== 'gem' && n > 0.25).sort((x, y) => y[1] - x[1]).slice(0, 3);
  if (now.tiles > before.tiles) pushEvent(state, `땅이 ${now.tiles - before.tiles}칸 넓어졌습니다${more.length ? `. 1분마다 ${more.map(([g, n]) => `${GOOD_NAMES[g]} ${Math.round(n * 10) / 10}`).join(', ')}씩 더 모입니다` : ''}`, b.civId, b.pos);
  pushEvent(state, `${BUILDINGS[b.type].name} 완성${b.fine >= 0.7 ? '. 솜씨가 좋아 더 튼튼합니다' : ''}`, b.civId, b.pos);
}

// ---------- 올려 짓기와 허물기 ----------

/** to단계로 올려 짓는 데 드는 자재. 2단계에는 벽돌, 3단계에는 강철이 함께 든다. */
export function upgradeCost(type: BuildingType, to: number): Cost {
  const spec = BUILDINGS[type], cost = scaleCost(spec.cost, UPGRADE.cost * (to >= 3 ? 1.5 : 1));
  return addCost(cost, to >= 3 ? { steel: Math.ceil(spec.work / 12) } : { brick: Math.ceil(spec.work / 6) });
}
export const upgradeWork = (type: BuildingType, to: number): number => BUILDINGS[type].work * UPGRADE.work * (to >= 3 ? 1.5 : 1);
/** 올려 지을 수 없는 이유 */
export function upgradeProblem(state: GameState, b: Building): string | null {
  const civ = state.civs[b.civId];
  if (!UPGRADE.types.includes(b.type)) return '올려 지을 수 없는 건물입니다';
  if (b.progress < 1) return '먼저 다 지어야 합니다';
  if (b.upgrade !== null) return '이미 올려 짓고 있습니다';
  if (b.level >= UPGRADE.max[2]) return '가장 높은 단계입니다';
  if (b.level >= UPGRADE.max[civ.era]) return `'${ERA_NAMES[(civ.era + 1) as Era]}' 시대에 더 올려 지을 수 있습니다`;
  return canAfford(civ.stock, upgradeCost(b.type, b.level + 1)) ? null : '자재가 부족합니다';
}
function raise(state: GameState, b: Building): void {
  const old = b.maxHp;
  b.level++; b.upgrade = null; b.maxHp = hpFor(b, state.civs[b.civId].era); b.hp = Math.min(b.maxHp, b.hp + b.maxHp - old);
  if (BUILDINGS[b.type].claim) recomputeTerritory(state);
  pushEvent(state, `${BUILDINGS[b.type].name} ${b.level}단계 완성`, b.civId, b.pos);
}
/** 허물면 돌려받는 자재. 터만 닦은 곳은 모두, 그 밖에는 들인 자재의 절반 */
export function refundOf(b: Building): Cost {
  if (b.progress < STAGES[0].upto) return { ...b.delivered };
  let spent: Cost = { ...b.delivered };
  for (let to = 2; to <= b.level + (b.upgrade === null ? 0 : 1); to++) spent = addCost(spent, upgradeCost(b.type, to));
  return scaleCost(spent, 0.5, Math.floor);
}
export function buildCommand(state: GameState, cmd: Command): string | null | undefined {
  if (cmd.type !== 'upgrade' && cmd.type !== 'demolish') return undefined;
  const civ = state.civs[cmd.civId], b = state.buildings.find(x => x.id === cmd.buildingId && x.civId === cmd.civId);
  if (!civ || !b) return '우리 건물이 아닙니다';
  if (cmd.type === 'upgrade') {
    const problem = upgradeProblem(state, b);
    if (problem) return problem;
    payCost(civ.stock, upgradeCost(b.type, b.level + 1));
    b.upgrade = 0;
    return null;
  }
  if (b.type === 'hall') return '화톳마루는 허물 수 없습니다';
  if (atWar(state) && b.progress >= 1 && !isBarrier(b.type)) return '공방전 중에는 성벽과 성문만 허물 수 있습니다';
  payCost(civ.stock, refundOf(b), -1);
  for (const q of b.queue) if (q.wait > 0) payCost(civ.stock, RECIPES[q.good].cost, -1);
  state.buildings = state.buildings.filter(x => x !== b);
  recomputeTerritory(state);
  pushEvent(state, `${BUILDINGS[b.type].name}을(를) 허물었습니다`, b.civId, b.pos);
  return null;
}
