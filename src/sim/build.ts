import { BEAT, BUILDINGS, ERA_NAMES, SIZE, SPACING, STAGES, SURVIVAL, TASK, TASKS, UPGRADE } from './config';
import { jobShare } from './cards';
import { traitOf } from './civs';
import { addCost, costEntries, GOOD_NAMES, NODES, partBy, payCost, RECIPES, scaleCost } from './goods';
import type { Lookup } from './lookup';
import { atWar } from './law';
import { gated, hpFor, refit } from './era';
import { linkPower } from './links';
import { bigDone, bigFell, isBig } from './wonders';
import { gap, isBarrier, toWorld } from './shape';
import { buildRate, deliverRate, maxHpOf, train } from './stats';
import { canAfford, clearedBy, landGains, recomputeTerritory, siteIssue } from './territory';
import type { Building, BuildingType, Command, Cost, DishId, Era, GameState, Good, Unit, Vec2 } from './types';
import { dist, length, pushEvent } from './util';

/** 겉면에서 이만큼 안이면 짓고 고칠 수 있다. */
const NEAR = 2.4;
/** 손댈 수 있는 가장 가까운 우리 건물: 짓는 중이거나, 올려 짓는 중이거나, 다친 곳 */
export function buildNear(L: Lookup, u: Unit): Building | null {
  let best: Building | null = null, bestD = NEAR;
  for (const b of L.buildings[u.civId]) {
    if (b.progress >= 1 && b.upgrade === null && b.hp >= b.maxHp) continue;
    const g = gap(b, u.pos);
    if (g < bestD) { bestD = g; best = b; }
  }
  return best;
}
export const stageOf = (b: Building): number => { const i = STAGES.findIndex(s => b.progress < s.upto); return i < 0 ? STAGES.length - 1 : i; };
/** 지금 단계를 끝내려면 현장에 더 와야 하는 자재 */
export function stageNeeds(b: Building): Cost {
  const out: Cost = {}, stage = stageOf(b);
  if (b.progress < 1) for (const [g, n] of costEntries(BUILDINGS[b.type].cost)) { const left = n * partBy(g, stage) - (b.delivered[g] ?? 0); if (left > 1e-6) out[g] = left; }
  return out;
}

// ---------- 일감 ----------

const fromOf = (stage: number): number => (stage ? STAGES[stage - 1].upto : 0);
/** 둘레의 자리. 짝수는 귀퉁이, 홀수는 면의 가운데이고 1이 문 앞(+z)이다. */
const SPOTS: readonly (readonly [number, number])[] = [[1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1], [1, 0]];
/** 터와 기둥은 귀퉁이에서, 벽과 지붕은 면에서 한다. 둘뿐이면 마주 보는 곳에 둔다. */
function spotsFor(stage: number, n: number): number[] {
  if (n >= 8) return [0, 1, 2, 3, 4, 5, 6, 7];
  if (stage < 2) return n >= 4 ? [0, 2, 4, 6] : n === 2 ? (stage ? [2, 6] : [0, 4]) : [0];
  return n >= 4 ? [1, 3, 5, 7] : n === 2 ? [3, 7] : [1];
}
/** 건물 둘레의 여덟 자리 가운데 k번째. 겉면에서 out m 밖이다. */
export function standBy(b: Building, k: number, out = 0.8): Vec2 {
  const { w, d, round } = SIZE[b.type], [x, z] = SPOTS[k % SPOTS.length], l = round ? length(x, z) : 1;
  return toWorld(b.pos, b.rot, (x / l) * (w / 2 + out), (z / l) * (d / 2 + out));
}
export interface Task { at: Vec2; /** 0~1 */ done: number }
/** 지금 단계의 일감과 그 자리. 다 지은 건물에는 없다. */
export function tasksOf(b: Building): Task[] {
  if (b.progress >= 1) return [];
  const stage = stageOf(b), done = shares(b, stage);
  return spotsFor(stage, done.length).map((k, i) => ({ at: standBy(b, k), done: done[i] }));
}
/** 일감마다의 몫. 다른 까닭으로 progress가 바뀌었으면 고르게 나눠 다시 맞춘다. */
function shares(b: Building, stage: number): number[] {
  const n = TASKS[b.type][stage], part = (b.progress - fromOf(stage)) / (STAGES[stage].upto - fromOf(stage));
  return b.tasks?.length === n && Math.abs(b.tasks.reduce((x, y) => x + y, 0) / n - part) < 1e-6 ? b.tasks : Array.from({ length: n }, () => part);
}
/** 이 사람이 맡을 일감: 끝나지 않은 것 가운데 가장 가까운 것. near면 손이 닿는다. */
export function taskFor(tasks: Task[], at: Vec2): { index: number; near: boolean } | null {
  let index = -1, best = Infinity;
  tasks.forEach((t, i) => { const d = dist(t.at, at); if (t.done < 1 && d < best) { best = d; index = i; } });
  return index < 0 ? null : { index, near: tasks.length === 1 || best <= TASK.reach };
}
/** 자리와 함께 짓는 사람에 따라 일이 나아가는 비율. 주민은 손발 맞음에 들지 않고, 사람의 일감에 붙어도 사람을 늦추지 않는다. */
function teamwork(state: GameState, u: Unit, b: Building, tasks: Task[], mine: { index: number; near: boolean }): number {
  let same = false, apart = 0;
  for (const o of state.units) if (o !== u && (o.hero || !u.hero) && o.civId === u.civId && o.activity === 'build' && state.time - o.workedAt < 0.3 && gap(b, o.pos) < NEAR) {
    if (taskFor(tasks, o.pos)?.index !== mine.index) { if (o.hero && u.hero) apart++; } else if (o.id < u.id || (o.hero && !u.hero)) same = true;
  }
  return (mine.near ? 1 : TASK.off) * (same ? TASK.same : 1) * (1 + apart * TASK.crew);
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
    } else { b.hp = Math.min(b.maxHp, b.hp + rate * (atWar(state) && !traitOf(state.civs[u.civId]).spade ? 11 : 26) * dt); train(u, 'builder', dt * 0.5); }
    return;
  }
  const at = stageOf(b), stage = STAGES[at], stock = state.civs[u.civId].stock;
  let room = deliverRate(state, u) * dt;
  for (const [g, n] of costEntries(BUILDINGS[b.type].cost)) {
    const have = b.delivered[g] ?? 0, held = u.carry?.kind === g ? u.carry.amount : 0, put = Math.min(room, n * partBy(g, at) - have, stock[g] + held);
    if (put <= 1e-9) continue;
    const hand = Math.min(held, put);
    if (hand > 0) { u.carry!.amount -= hand; if (u.carry!.amount < 1e-6) u.carry = null; }
    stock[g] = Math.max(0, stock[g] - (put - hand)); b.delivered[g] = have + put; room -= put;
    if (b.plan) { delete b.plan; b.hp = b.maxHp * 0.1; } // 첫 자재가 닿으면 그때부터 건물이다.
  }
  if (costEntries(stageNeeds(b)).length) return;
  const before = b.progress;
  const tasks = tasksOf(b), n = tasks.length, unit = (stage.upto - fromOf(at)) / n;
  let mine = taskFor(tasks, u.pos), left = mine ? (buildRate(state, u, stage.by) * lilt * dt * teamwork(state, u, b, tasks, mine)) / (BUILDINGS[b.type].work * (TASKS[b.type][1] > 1 ? TASK.walk : 1)) : 0;
  for (; mine && left > 1e-12; mine = taskFor(tasks, u.pos)) { // 하나가 끝나고 남은 힘은 다음 일감에 쓴다.
    const t = tasks[mine.index], put = Math.min(left, (1 - t.done) * unit);
    t.done += put / unit; left -= put;
    if (1 - t.done < 1e-6) t.done = 1;
  }
  if (mine) { b.tasks = tasks.map(t => t.done); b.progress = fromOf(at) + unit * b.tasks.reduce((x, y) => x + y, 0); }
  else { b.progress = stage.upto; delete b.tasks; }
  if (before < STAGES[0].upto && b.progress >= STAGES[0].upto) clearSite(state, b);
  const gain = b.progress - before;
  b.hp = Math.min(b.maxHp, b.hp + gain * b.maxHp * 0.9);
  // 지붕을 올릴 때 가락이 이어질수록 솜씨 좋게 끝난다.
  if (stage === STAGES[STAGES.length - 1]) b.fine = Math.min(1, b.fine + (gain / (1 - STAGES[STAGES.length - 2].upto)) * Math.min(1, (u.rhythm + jobShare(u, 'builder')) / BEAT.max));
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
  if (!state.buildings.includes(b)) return; // 같은 순간 다른 문명이 먼저 지은 불가사의
  const whole = b.moved ? Math.min(1, b.hp / b.maxHp) : 1;
  b.maxHp = hpFor(b, civ.era, gated(state, civ.id), linkPower(state, b, 'tough')); b.hp = b.maxHp * whole;
  if (isBarrier(b.type)) refit(state, civ.id); // 곁의 탑이 단단해진다.
  if (b.moved) { delete b.moved; b.doneAt ??= state.time; pushEvent(state, `${BUILDINGS[b.type].name}을(를) 옮겨 지었습니다`, b.civId, b.pos); return; }
  b.doneAt = state.time; civ.deeds.built++;
  const before = landGains(state, b.civId);
  if (BUILDINGS[b.type].claim) { recomputeTerritory(state); state.ruins = state.ruins.filter(r => dist(r.pos, b.pos) > BUILDINGS[b.type].radius * 2); }
  const now = landGains(state, b.civId), more = costEntries(now.goods).map(([g, n]): [Good, number] => [g, n - (before.goods[g] ?? 0)]).filter(([g, n]) => g !== 'gem' && n > 0.1).sort((x, y) => y[1] - x[1]).slice(0, 3);
  if (now.tiles > before.tiles) pushEvent(state, `땅이 ${now.tiles - before.tiles}칸 넓어졌습니다${more.length ? `. 1분마다 ${more.map(([g, n]) => `${GOOD_NAMES[g]} ${Math.round(n * 10) / 10}`).join(', ')}씩 더 모입니다` : ''}`, b.civId, b.pos);
  pushEvent(state, `${BUILDINGS[b.type].name} 완성${b.fine >= 0.7 ? '. 솜씨가 좋아 더 튼튼합니다' : ''}`, b.civId, b.pos);
  bigDone(state, b);
  firstGift(state, b);
}
/** 처음 지은 건물이 바로 주는 것. 허물고 다시 지어도 또 주지 않는다. */
export const FIRST: Partial<Record<BuildingType, { text: string; goods?: Cost; knowledge?: number; dish?: DishId; heal?: boolean }>> = {
  cookfire: { text: '구운 요리 하나씩', dish: 'roast' }, workshop: { text: '첫 연장을 만들 나무 15와 돌 15', goods: { wood: 15, stone: 15 } }, storehouse: { text: '나무 15와 섬유 10', goods: { wood: 15, fiber: 10 } },
  house: { text: '모두의 체력이 가득 참', heal: true }, barracks: { text: '첫 용병에 보탤 금 20', goods: { gold: 20 } }, academy: { text: '지식 25', knowledge: 25 }, market: { text: '금 25', goods: { gold: 25 } }, mine: { text: '돌 25', goods: { stone: 25 } },
};
function firstGift(state: GameState, b: Building): void {
  const civ = state.civs[b.civId], gift = FIRST[b.type];
  if (civ.firsts?.includes(b.type)) return;
  (civ.firsts ??= []).push(b.type);
  if (!gift) return;
  if (gift.goods) payCost(civ.stock, gift.goods, -1);
  civ.knowledge += gift.knowledge ?? 0;
  for (const u of state.units) if (u.hero && u.civId === b.civId && u.activity !== 'down') {
    if (gift.dish) u.dishes[gift.dish] = Math.min(SURVIVAL.dishes, (u.dishes[gift.dish] ?? 0) + 1);
    if (gift.heal) { u.maxHp = maxHpOf(state, u); u.hp = u.maxHp; }
  }
  pushEvent(state, `첫 ${BUILDINGS[b.type].name}: ${gift.text}`, b.civId, b.pos, 'reward');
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
  b.level++; b.upgrade = null; b.maxHp = hpFor(b, state.civs[b.civId].era, gated(state, b.civId), linkPower(state, b, 'tough')); b.hp = Math.min(b.maxHp, b.hp + b.maxHp - old);
  if (BUILDINGS[b.type].claim) recomputeTerritory(state);
  pushEvent(state, `${BUILDINGS[b.type].name} ${b.level}단계 완성`, b.civId, b.pos);
}
/** 허물면 돌려받는 자재. 터만 닦은 곳은 모두, 그 밖에는 들인 자재의 절반. 큰 건축은 돌려받지 못한다. */
export function refundOf(b: Building): Cost {
  if (b.progress < STAGES[0].upto) return { ...b.delivered };
  if (isBig(b.type)) return {};
  let spent: Cost = { ...b.delivered };
  for (let to = 2; to <= b.level + (b.upgrade === null ? 0 : 1); to++) spent = addCost(spent, upgradeCost(b.type, to));
  return scaleCost(spent, 0.5, Math.floor);
}
/** 다 지은 건물을 옮기는 값: 처음 자재의 4분의 1. 벽부터 다시 세우므로 일은 40%가 든다. */
export const MOVE = { cost: 0.25, from: 0.6 };
export const moveCost = (b: Building): Cost => (b.progress < STAGES[0].upto ? {} : scaleCost(BUILDINGS[b.type].cost, MOVE.cost));
/** 자리와 상관없이 지금 옮길 수 없는 까닭 */
export function moveProblem(state: GameState, b: Building): string | null {
  if (b.type === 'hall' || BUILDINGS[b.type].claim > 0 || isBig(b.type) || isBarrier(b.type)) return `${BUILDINGS[b.type].name}은(는) 옮길 수 없습니다`;
  if (state.siege.phase !== 'peace') return '공방전이 끝나야 옮길 수 있습니다';
  if (b.progress >= STAGES[0].upto && b.progress < 1) return '다 지은 뒤에 옮길 수 있습니다';
  if (b.upgrade !== null) return '올려 짓기를 마치고 옮길 수 있습니다';
  return canAfford(state.civs[b.civId].stock, moveCost(b)) ? null : '옮길 자재가 부족합니다';
}
function move(state: GameState, b: Building, at: Vec2, rot: number): string | null {
  const problem = moveProblem(state, b) ?? siteIssue(state, b.civId, b.type, at, rot, b.id)?.text ?? null;
  if (problem) return problem;
  const built = b.progress >= 1;
  payCost(state.civs[b.civId].stock, moveCost(b));
  b.pos = { ...at }; b.rot = rot;
  if (built) {
    b.progress = MOVE.from; b.delivered = { ...BUILDINGS[b.type].cost }; b.moved = true; delete b.tasks;
    for (const u of state.units) if (u.inside === b.id) delete u.inside;
    clearSite(state, b);
  }
  return null;
}
export function buildCommand(state: GameState, cmd: Command): string | null | undefined {
  if (cmd.type !== 'upgrade' && cmd.type !== 'demolish' && cmd.type !== 'move') return undefined;
  const civ = state.civs[cmd.civId], b = state.buildings.find(x => x.id === cmd.buildingId && x.civId === cmd.civId);
  if (!civ || !b) return '우리 건물이 아닙니다';
  if (cmd.type === 'move') return move(state, b, cmd.at, cmd.rot);
  if (cmd.type === 'upgrade') {
    const problem = upgradeProblem(state, b);
    if (problem) return problem;
    payCost(civ.stock, upgradeCost(b.type, b.level + 1));
    b.upgrade = 0;
    return null;
  }
  if (b.type === 'hall') return '화톳마루는 허물 수 없습니다';
  if (atWar(state) && b.progress >= 1 && !isBarrier(b.type)) return '공방전 중에는 성벽과 성문만 허물 수 있습니다';
  if (isBig(b.type) && state.siege.phase !== 'peace') return `공방전이 끝날 때까지 ${BUILDINGS[b.type].name}은(는) 허물 수 없습니다`;
  payCost(civ.stock, refundOf(b), -1);
  for (const q of b.queue) if (q.wait > 0) payCost(civ.stock, RECIPES[q.good].cost, -1);
  state.buildings = state.buildings.filter(x => x !== b);
  bigFell(state, b, null, true);
  recomputeTerritory(state);
  pushEvent(state, `${BUILDINGS[b.type].name}을(를) 허물었습니다`, b.civId, b.pos);
  return null;
}
