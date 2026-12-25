import { cardSum, jobShare } from './cards';
import { itemOf, ownMark, specOfItem } from './arms';
import { BEAT, ERA_NAMES, HERO } from './config';
import { farmYield, stepTribute, tellFlood, traitOf } from './civs';
import { note } from './combat';
import { costEntries, GOOD_NAMES, MATERIALS, NODES, payCost, PRODUCE, RECIPES, scaleCost } from './goods';
import { AMMO, BAG, BOMBS, GEM_LUCK, gearWorth, GRADE_ODDS, GRADES, ITEMS, POTION, SLOT_NAMES, TEMPER, temperCost } from './items';
import { gatherProblem } from './law';
import type { Lookup } from './lookup';
import { gap } from './shape';
import { forgeHelp, level, levelPower, maxHpOf, powerOf, refineRate, thrift, train } from './stats';
import { cookCommand } from './survival';
import { knows, TECHS } from './techs';
import { canAfford, goldRate, landYield } from './territory';
import { settle, tradeCommand } from './trade';
import type { Building, BuildingType, Command, Cost, Era, FactionId, GameState, Gear, Good, Grade, ItemId, Material, Unit } from './types';
import { nearest, pushEvent, random } from './util';

/** 손이 닿는 곳에 있는 다 지은 우리 건물 */
export const stationNear = (state: GameState, u: Unit, type: BuildingType): Building | null =>
  nearest(state.buildings, u.pos, 30, b => b.civId === u.civId && b.type === type && b.progress >= 1 && gap(b, u.pos) < HERO.near);
const FAR = '벼림터 가까이에서 할 수 있습니다', SHORT = '재료가 모자랍니다';

// ---------- 가공 ----------

/** 한 벼림터에 줄 세울 수 있는 재료 종류와 한 종류의 수 */
export const QUEUE = { kinds: 5, count: 50 };

function refine(state: GameState, u: Unit, good: Material, count: number): string | null {
  const r = MATERIALS.includes(good) ? RECIPES[good] : null, civ = state.civs[u.civId], b = stationNear(state, u, 'workshop');
  if (!r) return '만들 수 없는 재료입니다';
  if (!b) return FAR;
  if (!Number.isInteger(count) || count < 0) return '만들 수가 잘못됐습니다';
  const old = b.queue.find(q => q.good === good);
  if (count === 0) { // 0개는 취소. 만들던 하나의 재료는 돌려받는다.
    if (!old) return '줄에 없는 재료입니다';
    if (old.wait > 0) payCost(civ.stock, r.cost, -1);
    b.queue = b.queue.filter(q => q !== old);
    return null;
  }
  if (civ.era < r.era) return `'${ERA_NAMES[r.era]}' 시대부터 만들 수 있습니다`;
  if (!knows(civ, r.tech)) return `'${TECHS[r.tech].name}' 기술을 먼저 배워야 합니다`;
  if (!old && b.queue.length >= QUEUE.kinds) return '벼림터의 줄이 가득 찼습니다';
  if (old && old.left >= QUEUE.count) return `한 번에 ${QUEUE.count}개까지 맡길 수 있습니다`;
  // 앞줄에서 만들고 있는 재료(부품에 드는 강철)는 기다렸다가 쓴다.
  if (costEntries(r.cost).some(([g, n]) => civ.stock[g] < n - 1e-6 && !b.queue.some(q => q.good === g))) return SHORT;
  if (old) old.left = Math.min(QUEUE.count, old.left + count); else b.queue.push({ good, left: Math.min(QUEUE.count, count), wait: 0 });
  return null;
}
/**
 * 가공을 seconds만큼 앞당긴다. 재료는 하나를 시작할 때마다 들어간다.
 * 재료가 떨어진 것은 wait가 0인 채로 기다리고, 그동안 만들 수 있는 다음 것을 먼저 만든다.
 */
export function hastenRefine(state: GameState, b: Building, seconds: number): void {
  const civ = state.civs[b.civId];
  let left = seconds;
  while (left > 1e-9 && b.queue.length) {
    let q = b.queue.find(x => x.wait > 0);
    if (!q) {
      q = b.queue.find(x => canAfford(civ.stock, RECIPES[x.good].cost));
      if (!q) return;
      payCost(civ.stock, RECIPES[q.good].cost); q.wait = RECIPES[q.good].seconds;
    }
    const use = Math.min(left, q.wait);
    q.wait -= use; left -= use;
    if (q.wait > 1e-9) return;
    q.wait = 0; q.left--; civ.stock[q.good]++; civ.deeds.refined++;
    for (const u of state.units) if (u.hero && u.civId === b.civId && u.activity !== 'down' && gap(b, u.pos) < HERO.near * 2) train(u, 'crafter', 1.2);
    note(state, { at: b.pos, kind: 'gain', amount: 1, by: b.id, to: b.id, good: q.good });
    if (q.left > 0) continue;
    b.queue = b.queue.filter(x => x !== q);
    if (!b.queue.length) pushEvent(state, `가공을 마쳤습니다: ${GOOD_NAMES[q.good]}`, b.civId, b.pos);
  }
}
/** 가공할 것이 있고 재료도 있는 가까운 벼림터 */
export function forgeNear(L: Lookup, u: Unit): Building | null {
  return nearest(L.buildings[u.civId], u.pos, 10, b => b.type === 'workshop' && b.progress >= 1 && b.queue.some(q => q.wait > 0) && gap(b, u.pos) < 2.4);
}
/** 일하기를 누르고 벼림터에서 함께 두드린다. */
export function forge(state: GameState, u: Unit, b: Building, dt: number): void {
  hastenRefine(state, b, dt * forgeHelp(u) * (1 + u.rhythm * BEAT.bonus));
  train(u, 'crafter', dt * 0.8);
}

// ---------- 장비 ----------

/** 이 사람이 만들 때 드는 재료. 장인은 덜 든다. 별돌을 더 넣으면 하나가 늘어난다. */
export function craftCost(u: Unit, item: ItemId | 'potion' | 'ammo' | 'bomb', gem = false, own?: FactionId): Cost {
  const cost = scaleCost(item === 'potion' ? POTION : item === 'ammo' ? AMMO.cost : item === 'bomb' ? BOMBS.cost : specOfItem(item, own).cost, 1 - thrift(u));
  if (item !== 'potion' && item !== 'ammo' && item !== 'bomb') { // 별돌은 아끼지 못한다.
    const gems = (specOfItem(item, own).cost.gem ?? 0) + (gem ? 1 : 0);
    if (gems) cost.gem = gems;
  }
  return cost;
}
/** 등급별 확률 [일반, 고급, 희귀, 최고급]. 장인 숙련, 진영 버릇, 벼림터 단계, 별돌이 좋은 쪽으로 민다. */
export function gradeOdds(state: GameState, u: Unit, gem = false): [number, number, number, number] {
  const odds = GRADE_ODDS[Math.max(1, Math.round(level(u, 'crafter') * jobShare(u, 'crafter'))) - 1], bench = stationNear(state, u, 'workshop');
  const luck = (1 + cardSum(u, 'grade') + (traitOf(state.civs[u.civId]).craft ?? 0) + (bench ? (bench.level - 1) * 0.15 : 0) + (powerOf(state, u.civId, 'glasshall') ? 0.3 : 0)) * (gem ? GEM_LUCK : 1);
  const best = Math.min(0.5, odds[2] * luck), rare = Math.min(1 - best, odds[1] * luck), fine = Math.min(1 - best - rare, odds[0] * luck);
  return [1 - best - rare - fine, fine, rare, best];
}
function rollGrade(state: GameState, u: Unit, gem: boolean): Grade {
  const odds = gradeOdds(state, u, gem);
  let r = random(state);
  for (const g of [3, 2, 1] as Grade[]) { if (r < odds[g]) return g; r -= odds[g]; }
  return 0;
}
/** 만들 수 없는 이유. 자리와 재료까지 살핀다. */
export function craftProblem(state: GameState, u: Unit, item: ItemId | 'potion' | 'ammo' | 'bomb', gem = false): string | null {
  const civ = state.civs[u.civId];
  if (item === 'potion') {
    if (!knows(civ, 'fire')) return `'${TECHS.fire.name}' 기술을 먼저 배워야 합니다`;
    if (!stationNear(state, u, 'workshop') && !stationNear(state, u, 'cookfire')) return '벼림터나 화덕 가까이에서 만들 수 있습니다';
    if (u.potions >= HERO.potionMax) return '물약을 더 들 수 없습니다';
  } else if (item === 'ammo') {
    if (!knows(civ, 'gunpowder')) return `'${TECHS.gunpowder.name}' 기술을 먼저 배워야 합니다`;
    if (!stationNear(state, u, 'workshop')) return FAR;
    if (u.ammo >= AMMO.max) return '총알을 더 들 수 없습니다';
  } else if (item === 'bomb') {
    if (!knows(civ, BOMBS.tech)) return `'${TECHS[BOMBS.tech].name}' 기술을 먼저 배워야 합니다`;
    if (!stationNear(state, u, 'workshop')) return FAR;
    if ((u.bombs ?? 0) >= BOMBS.max) return '수류탄을 더 들 수 없습니다';
  } else {
    const spec = ITEMS[item];
    if (!spec) return '없는 장비입니다';
    if (civ.era < spec.tier - 1) return `'${ERA_NAMES[(spec.tier - 1) as Era]}' 시대부터 만들 수 있습니다`;
    if (spec.tech && !knows(civ, spec.tech)) return `'${TECHS[spec.tech].name}' 기술을 먼저 배워야 합니다`;
    if (!stationNear(state, u, 'workshop')) return FAR;
    if (u.bag.length >= BAG && !wearNow(u, { item, plus: 0, grade: 0 })) return '가방이 가득 찼습니다';
  }
  return canAfford(civ.stock, craftCost(u, item, gem, civ.factionId)) ? null : SHORT;
}
/** 만들자마자 걸칠 것인가. 빈자리면 걸치고, 무기와 장신구가 아니면 더 좋은 것으로 갈아입는다. */
function wearNow(u: Unit, g: Gear): boolean {
  const { slot } = ITEMS[g.item], now = u.gear[slot];
  if (!now) return true;
  if (slot === 'weapon' || slot === 'charm' || u.bag.length >= BAG) return false;
  return gearWorth(g) > gearWorth(now);
}
/** 장비를 바꿔 걸친다. 갈아입어서 체력이 회복되는 일이 없도록 비율을 지킨다. */
function wear(state: GameState, u: Unit, g: Gear): void {
  const slot = ITEMS[g.item].slot, old = u.gear[slot], share = u.maxHp > 0 ? Math.min(1, u.hp / u.maxHp) : 1;
  u.gear[slot] = g;
  if (old) u.bag.push(old);
  u.maxHp = maxHpOf(state, u); u.hp = u.maxHp * share;
  if (slot === 'weapon') { u.combo = 0; u.comboUntil = 0; u.draw = 0; u.blocking = false; u.filling = false; u.heat = 0; delete u.set; }
}
function craft(state: GameState, u: Unit, item: ItemId | 'potion' | 'ammo' | 'bomb', gem: boolean): string | null {
  const problem = craftProblem(state, u, item, gem), civ = state.civs[u.civId];
  if (problem) return problem;
  payCost(civ.stock, craftCost(u, item, gem, civ.factionId));
  if (item === 'potion') { u.potions++; train(u, 'crafter', 3); return null; }
  if (item === 'ammo') { u.ammo = Math.min(AMMO.max, u.ammo + AMMO.count); train(u, 'crafter', 3); return null; }
  if (item === 'bomb') { u.bombs = Math.min(BOMBS.max, (u.bombs ?? 0) + BOMBS.count); train(u, 'crafter', 3); return null; }
  const g: Gear = { item, plus: 0, grade: rollGrade(state, u, gem), ...ownMark(state, u.civId, item) };
  if (wearNow(u, g)) wear(state, u, g); else u.bag.push(g);
  civ.deeds.crafted++; train(u, 'crafter', 9 * ITEMS[item].tier);
  if (g.grade === 3) civ.culture += MASTERWORK;
  pushEvent(state, `${GRADES[g.grade].name} ${itemOf(g).name}을(를) 만들었습니다`, u.civId, u.pos, g.grade >= 2 ? 'reward' : undefined);
  return null;
}
/** 최고급 장비를 만들 때마다 쌓이는 문화 */
export const MASTERWORK = 6;

/** 재료가 충분한지까지 살핀 벼리기 거절 이유 */
export function temperProblem(state: GameState, u: Unit, g: Gear | null): string | null {
  if (!g) return '차고 있는 장비가 없습니다';
  if (ITEMS[g.item].slot === 'charm') return '장신구는 벼릴 수 없습니다';
  if (g.plus >= TEMPER.max) return '더 벼릴 수 없습니다';
  if (!stationNear(state, u, 'workshop')) return FAR;
  return canAfford(state.civs[u.civId].stock, scaleCost(temperCost(g.item, g.plus), 1 - thrift(u))) ? null : SHORT;
}
/** 버릴 때 돌려받는 재료 */
export const discardGain = (g: Gear): Cost => scaleCost(itemOf(g).cost, 0.4, Math.floor);

/** 가공, 장비 제작과 등급, 벼리기, 장착, 장터, 요리. 다루지 않는 명령이면 undefined */
export function craftCommand(state: GameState, u: Unit, cmd: Command): string | null | undefined {
  switch (cmd.type) {
    case 'refine': return refine(state, u, cmd.good, cmd.count);
    case 'craft': return craft(state, u, cmd.item, !!cmd.gem && cmd.item !== 'potion' && cmd.item !== 'ammo' && cmd.item !== 'bomb');
    case 'temper': {
      if (!SLOT_NAMES[cmd.slot]) return '없는 자리입니다';
      const g = u.gear[cmd.slot], problem = temperProblem(state, u, g);
      if (problem || !g) return problem;
      payCost(state.civs[u.civId].stock, scaleCost(temperCost(g.item, g.plus), 1 - thrift(u)));
      const share = Math.min(1, u.hp / u.maxHp);
      g.plus++; u.maxHp = maxHpOf(state, u); u.hp = u.maxHp * share; train(u, 'crafter', 8);
      return null;
    }
    case 'equip': case 'discard': {
      const g = u.bag[cmd.index];
      if (!g) return '가방에 없는 장비입니다';
      if (cmd.type === 'equip' && u.act) return '지금은 갈아입을 수 없습니다';
      u.bag.splice(cmd.index, 1);
      if (cmd.type === 'equip') wear(state, u, g); else payCost(state.civs[u.civId].stock, discardGain(g), -1);
      return null;
    }
    case 'trade': return tradeCommand(state, u, cmd.good, cmd.buy);
    case 'cook': case 'eat': return cookCommand(state, u, cmd);
    default: return undefined;
  }
}

// ---------- 저절로 들어오는 것 ----------

/** 채굴장 둘레에서 지금 캘 자원. 창고에 모자란 것부터 고른다. 별돌과 금은 나오는 양만큼 적게 있어도 넉넉한 것으로 친다. */
function oreFor(state: GameState, b: Building) {
  const civ = state.civs[b.civId];
  const kinds = [...PRODUCE.mine.kinds].sort((a, b) => civ.stock[a] / oreYield(a) - civ.stock[b] / oreYield(b));
  for (const kind of kinds) {
    const tech = NODES[kind].tech;
    if (tech && !knows(civ, tech)) continue;
    const n = nearest(state.nodes, b.pos, PRODUCE.mine.range, x => x.kind === kind && x.amount > 0 && !gatherProblem(state, b.civId, x.pos));
    if (n) return n;
  }
  return null;
}
/** 별돌과 금은 한 자리에서 조금씩만 나온다. */
const oreYield = (g: Good): number => (g === 'gem' ? 0.06 : g === 'gold' ? 0.5 : 1);
/** 벼림터의 가공 줄, 밭과 채굴장의 생산, 땅과 장터의 금 (1초에 한 번) */
export function stepCraft(state: GameState, L: Lookup): void {
  stepTribute(state);
  for (const c of state.civs) if (!c.wild && L.halls[c.id]) {
    c.stock.gold += goldRate(state, c.id) / 60;
    const crop = farmYield(state, c), garden = powerOf(state, c.id, 'garden') ? 1.6 : 1, got: Cost = {};
    for (const [g, n] of costEntries(landYield(state, c.id))) c.stock[g] += n / 60;
    for (const b of L.buildings[c.id]) if (b.progress >= 1) {
      if (b.type === 'workshop') hastenRefine(state, b, refineRate(state, b));
      else if (b.type === 'farm') for (const [g, n] of costEntries(crop)) { const more = n * levelPower(b) * garden; c.stock[g] += more; got[g] = (got[g] ?? 0) + more; }
      else if (b.type === 'mine') {
        const node = oreFor(state, b);
        if (!node) continue;
        const n = Math.min(node.amount / PRODUCE.mine.use, (PRODUCE.mine.rate * oreYield(node.kind) * levelPower(b)) / 60);
        node.amount -= n * PRODUCE.mine.use; c.stock[node.kind] += n;
        if (node.amount < 1e-9) node.amount = 0;
      }
    }
    tellFlood(state, c, got);
    for (const [g, p] of Object.entries(c.prices) as [Good, number][]) c.prices[g] = settle(g, p);
  }
}
