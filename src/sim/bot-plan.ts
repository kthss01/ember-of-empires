import { traitOf } from './civs';
import { visiting, visitStep } from './bot-visit';
import { roundsOf } from './arms';
import { campReach, canClear } from './bot-fight';
import { feastProblem, launchProblem, padNear, ROCKET, rocketProblem, WORLD_FEAST, YARD, yardNear, yardProblem } from './finale';
import { civCount, cultureGoal, landGoal, OBSERVE, starNear, starProblem, victories, type VictoryKind } from './victory';
import { cardChores, swapTo } from './bot-cards';
import { skillAt } from './skills';
import { bagSize, changeWait, outdatedIn, spotFor, STALL, wornAt } from './bag';
import { may, mine, press, putOff, ready, walk, walkTo, work, type Ctx } from './bot-body';
import { isNight } from './clock';
import { BUILDINGS, ERAS, LAND, LAST_ERA, SIEGE, SPACING, TILE, UPGRADE } from './config';
import { stageNeeds, standBy, taskFor, tasksOf } from './build';
import { eraCost } from './era';
import { costEntries, LOT, NODES, PRICES, RECIPES, startCost } from './goods';
import { DISHES, gearWorth, ITEMS, SKILL_LEVEL, TEMPER, temperCost, VEHICLES, WEAPONS, BOMBS } from './items';
import { mercCount, mercLimit, mercPrice, upkeepPay } from './merc';
import { needsHands } from './folk';
import { between, gap, isBarrier } from './shape';
import { carryMax, level, weaponOf } from './stats';
import { knows, TECHS, techCost, techsOf, WONDER_IDS } from './techs';
import { buildingCount, buildingLock, canAfford, claimedTiles, placementProblem, siteIssue, tileShare } from './territory';
import { baseOf, rideFor } from './rides';
import type { Bot, Building, BuildingType, Civ, Command, Cost, DishId, FolkWar, FolkWork, Good, ItemId, Job, Material, Policy, ResourceKind, ResourceNode, Slot, TechId, UnitKind, Vec2, VehicleType, WeaponKind, WonderId, Tier, GunId, Gear, Unit, WearSlot } from './types';
import { dist, nearest, random } from './util';
import { isBig, isWonder } from './wonders';
import { nodeNear, nodeProblem } from './work';

// 살림: 갖고 싶은 것을 순서대로 적고, 첫 번째로 이룰 수 있는 것에 필요한 일을 한다.

const has = (c: Ctx, type: BuildingType, n = 1): boolean => c.L.buildings[c.u.civId].filter(b => b.type === type && b.progress >= 1).length >= n;
const station = (c: Ctx, type: BuildingType): Building | null => nearest(c.L.buildings[c.u.civId], c.u.pos, Infinity, b => b.type === type && b.progress >= 1);
export function setGoal(c: Ctx, goal: string, kind = '', targetId: number | null = null, at: Vec2 | null = null): void {
  const b = c.bot;
  b.beganAt = c.state.time; b.goal = goal; b.kind = kind; b.targetId = targetId; b.at = at && { ...at }; b.mark = -1e9; b.markAt = c.state.time;
}

// ---------- 재료 셈 ----------

/** 가공한 재료로 다시 만드는 것은 1, 캔 것으로 바로 만드는 것은 0 */
const depth = (g: Good): number => (Object.keys(RECIPES[g as Material]?.cost ?? {}).some(x => x in RECIPES) ? 1 : 0);
interface Need { raw: [ResourceKind, number][]; make: [Material, number][]; ok: boolean }
/** 이 비용을 치르려면 더 캐야 할 것과 가공해야 할 것 */
function needOf(c: Ctx, cost: Cost): Need {
  const { civ, u } = c, raw = new Map<ResourceKind, number>(), make: [Material, number][] = [];
  let ok = true;
  const add = (g: ResourceKind, n: number) => raw.set(g, (raw.get(g) ?? 0) + n);
  // 부품처럼 가공한 재료로 다시 만드는 것부터 풀고, 줄은 먼저 만들 것(강철)이 앞에 서게 한다.
  const want = new Map<Good, number>(costEntries(cost));
  for (const g of [...want.keys(), ...(Object.keys(RECIPES) as Good[])].filter(x => x in RECIPES).sort((a, b) => depth(b) - depth(a))) {
    const n = want.get(g) ?? 0, r = RECIPES[g as Material], lack = Math.ceil(n - civ.stock[g]);
    want.delete(g);
    if (lack <= 0) continue;
    if (civ.era < r.era || !knows(civ, r.tech) || !has(c, 'workshop') || !ready(c, '*refine')) ok = false;
    make.unshift([g as Material, lack]);
    for (const [x, k] of costEntries(r.cost)) want.set(x, (want.get(x) ?? 0) + k * lack);
  }
  for (const [g, n] of want) add(g as ResourceKind, n);
  const out: [ResourceKind, number][] = [];
  for (const [g, n] of raw) { const lack = n - civ.stock[g] - (u.carry?.kind === g ? u.carry.amount : 0); if (lack > 0) out.push([g, lack]); }
  return { raw: out, make, ok };
}

// ---------- 자원 찾기 ----------

/** 잠들지 않은 야영지 곁은 혼자 일하러 가지 않는다. */
const risky = (c: Ctx, at: Vec2): boolean => c.state.camps.some(x => !x.cleared && dist(x.pos, at) < campReach(x)) || shunned(c, at);
/** 물러난 목적지에서 이만큼 안쪽은 같은 길로 가게 된다고 본다. */
const SHUN = { near: 20, wait: 80, most: 3, keep: 6 };
const shunned = (c: Ctx, at: Vec2): boolean => !!c.bot.shun?.some(x => c.state.time < x.until && dist(x.at, at) < SHUN.near);
/** 가던 곳을 한동안 접는다. 기억하지 않으면 길을 막은 적에게 물러났다 다시 가기를 되풀이한다. 거푸 막히면 더 오래 접는다. */
export function shun(c: Ctx): void {
  const { bot, state } = c;
  if (!bot.at || (bot.goal !== 'build' && bot.goal !== 'gather' && bot.goal !== 'relic') || dist(bot.at, c.hall.pos) < 30) return;
  const at = bot.at, old = bot.shun?.find(x => dist(x.at, at) < SHUN.near), times = Math.min(SHUN.most, (old?.times ?? 0) + 1);
  bot.shun = [...(bot.shun ?? []).filter(x => x !== old), { at: { ...at }, until: state.time + SHUN.wait * times, times }].slice(-SHUN.keep);
}
export function findNode(c: Ctx, kind: ResourceKind, from: Vec2 = c.u.pos): ResourceNode | null {
  let best: ResourceNode | null = null, bestScore = Infinity;
  const stores = c.L.stores[c.u.civId];
  for (const n of c.state.nodes) {
    if (n.kind !== kind || n.amount < 1 || !ready(c, `node:${n.id}`) || nodeProblem(c.state, c.u, n) || risky(c, n.pos)) continue;
    const home = stores.reduce((m, b) => Math.min(m, gap(b, n.pos)), 99), score = dist(n.pos, from) + home * 0.9 - Math.min(10, n.amount * 0.15);
    if (score < bestScore) { bestScore = score; best = n; }
  }
  return best;
}
/** 바로 캘 수 없는 것은 사냥하거나 장터에서 산다. 방법이 없으면 false */
function obtain(c: Ctx, kind: ResourceKind, amount: number): boolean {
  const { state, u } = c, node = findNode(c, kind);
  if (u.carry && u.carry.kind !== kind) { setGoal(c, 'store'); return true; }
  if (node) { setGoal(c, 'gather', kind, node.id, node.pos); c.bot.restUntil = 0; c.bot.tally = { ...c.bot.tally, aimFor: Math.ceil(amount) + 8 }; return true; }
  if ((kind === 'meat' || kind === 'hide') && ready(c, 'hunt')) {
    // 사슴은 걸어서 따라잡기 어렵다. 활이나 총이 없으면 아주 가까운 것만 노린다.
    const far = !!WEAPONS[weaponOf(u)].range, prey = nearest(state.units, u.pos, 70, x => ((x.kind === 'deer' && (far || dist(x.pos, u.pos) < 14)) || (x.kind === 'boar' && !!u.gear.weapon && u.hp > u.maxHp * 0.7)) && x.activity !== 'down' && !risky(c, x.pos));
    if (prey) { setGoal(c, 'hunt', prey.kind, prey.id); return true; }
  }
  return buy(c, kind);
}
function buy(c: Ctx, good: Good): boolean {
  const price = (c.civ.prices[good] ?? PRICES[good] ?? 1e9) * (LOT[good] ?? 1e9) * 1.3;
  if (!has(c, 'market') || c.civ.stock.gold < price + 15 + (c.keep?.gold ?? 0) || !may(c, { type: 'trade', unitId: c.u.id, good, buy: true })) return false;
  setGoal(c, 'market', good);
  return true;
}

/** 쓰고 남는 금. 승리와 시대의 몫, 늘 두는 몫을 빼고, 공방전이 가까우면 빈 용병 자리를 채울 금도 뺀다. */
const SPARE = { keep: 150, merc: 32, market: 150, dear: 1.5 };
function spareGold(c: Ctx): number {
  const { state, civ } = c, empty = has(c, 'barracks') && warNear(c, 300) ? Math.max(0, mercLimit(state, civ.id) - mercCount(state, civ.id)) : 0;
  return civ.stock.gold - Math.max(SPARE.keep, c.keep?.gold ?? 0) - empty * SPARE.merc;
}
/** 금이 남으면 모자란 것 가운데 값이 가장 많이 나가는 것부터 장터에서 산다. 캐고 굽는 시간을 아낀다. 값이 많이 올랐으면 그만둔다. */
function shop(c: Ctx, need: Need): boolean {
  if (c.state.difficulty === 'easy' || !has(c, 'market')) return false;
  const spare = spareGold(c), list = ([...need.make, ...need.raw] as [Good, number][]).filter(([g]) => g !== 'gold' && LOT[g] && (c.civ.prices[g] ?? PRICES[g]!) <= PRICES[g]! * SPARE.dear);
  for (const [g] of list.sort((a, b) => b[1] * PRICES[b[0]]! - a[1] * PRICES[a[0]]!)) if (spare >= PRICES[g]! * SPARE.dear * LOT[g]! && buy(c, g)) return true;
  return false;
}

// ---------- 갖고 싶은 것 ----------

interface Want { key: string; cost: Cost; /** 승리로 가는 걸음이라 남겨 둔 몫을 써도 된다 */ due?: true; /** 이만큼만 있어도 시작한다 */ start?: Cost; act(): void }
const item = (c: Ctx, id: ItemId): Want | null => {
  const spec = ITEMS[id];
  if ([c.u.gear[spec.slot], spec.slot === 'weapon' ? wornAt(c.u, 'spare') : null, ...c.u.bag].some(g => g && ITEMS[g.item].slot === spec.slot && ITEMS[g.item].tier >= spec.tier)) return null;
  if (!has(c, 'workshop') || c.civ.era < spec.tier - 1 || (spec.tech && !knows(c.civ, spec.tech)) || !may(c, { type: 'craft', unitId: c.u.id, item: id })) return null;
  return { key: id, cost: spec.cost, act: () => setGoal(c, 'craft', id) };
};
/** 장터에서 헌 장비를 내놓고, 다른 문명이 내놓은 것 가운데 지금 것보다 뚜렷이 나은 것을 산다. */
const wares = (c: Ctx): Gear[] => outdatedIn(c.u).filter(g => !g.lock).slice(0, Math.max(0, STALL.max - (c.civ.stall?.length ?? 0)));
const bargain = (c: Ctx): { civ: number; id: number } | null => {
  if (c.state.siege.phase === 'active' || c.u.bag.length >= bagSize(c.u)) return null;
  let best: { civ: number; id: number } | null = null, gain = 1.12;
  for (const o of c.state.civs) if (o !== c.civ && !o.wild) for (const { gear: g, price } of o.stall ?? []) {
    const old = wornAt(c.u, botSpot(c.u, g)), more = old ? gearWorth(g) / Math.max(1, gearWorth(old)) : 1.5;
    if (more > gain && price <= c.civ.stock.gold * 0.5 && ITEMS[g.item].weapon !== 'gun') { gain = more; best = { civ: o.id, id: g.id! }; }
  }
  return best;
};
const stallTrip = (c: Ctx): Want | null => (has(c, 'market') && ready(c, 'stall') && (wares(c).length > 0 || bargain(c)) ? { key: 'stall', cost: {}, act: () => { putOff(c.state, c.bot, 'stall', 150); setGoal(c, 'market', 'stall'); } } : null);
/** 밭이 많은 문명은 쓰고 남는 곡식을 장터에 판다. 값이 떨어지면 그만두고 시세가 돌아올 때까지 둔다. */
const GRAIN = { keep: 300, low: 0.6, wait: 200 };
const sellGrain = (c: Ctx): Want | null => (traitOf(c.civ).flood && c.state.difficulty !== 'easy' && has(c, 'market') && ready(c, 'grain') && c.civ.stock.food > GRAIN.keep + 150 ? { key: 'grain', cost: {}, act: () => { putOff(c.state, c.bot, 'grain', GRAIN.wait); setGoal(c, 'market', 'grain'); } } : null);
const building = (c: Ctx, type: BuildingType, n = 1, toward?: ResourceKind): Want | null => {
  const { state, u } = c;
  if (buildingCount(state, u.civId, type) >= n || buildingLock(state, u.civId, type) || !ready(c, `place:${type}`)) return null;
  const big = isBig(type);
  return {
    key: type, cost: BUILDINGS[type].cost, ...(big && { start: startCost(type) }), act: () => {
      const spot = findSpot(c, type, toward);
      if (!spot) { putOff(state, c.bot, `place:${type}`, 25); return; }
      c.out.push({ type: 'place', civId: u.civId, building: type, at: spot.at, rot: spot.rot });
      c.bot.planAt = state.time + 0.3; // 놓인 것을 보고 다음 일을 정한다.
    },
  };
};
const raise = (c: Ctx, type: BuildingType, to: number): Want | null => {
  if (UPGRADE.max[c.civ.era] < to || !ready(c, '*upgrade')) return null;
  const list = c.L.buildings[c.u.civId].filter(x => x.type === type && x.progress >= 1 && x.upgrade === null && x.level === to - 1 && ready(c, `upgrade:${x.id}`));
  // 봉화대는 다 올렸을 때 땅이 가장 많이 느는 것부터 올린다.
  const gain = (x: Building): number => claimedTiles('outpost', x.pos, UPGRADE.reach).filter(t => c.state.tiles[t] === -1).length;
  const b = type === 'outpost' ? list.sort((a, z) => gain(z) - gain(a) || a.id - z.id)[0] : list[0];
  if (!b) return null;
  const cost: Cost = {}, spec = BUILDINGS[type];
  for (const [g, n] of costEntries(spec.cost)) cost[g] = Math.ceil(n * UPGRADE.cost * (to >= 3 ? 1.5 : 1));
  // 올려 지을 때는 단단한 재료가 더 든다.
  if (to >= 3) cost.steel = (cost.steel ?? 0) + Math.ceil(spec.work / 12); else cost.brick = (cost.brick ?? 0) + Math.ceil(spec.work / 6);
  return { key: `upgrade:${type}`, cost, act: () => { c.out.push({ type: 'upgrade', civId: c.u.civId, buildingId: b.id }); setGoal(c, 'build', type, b.id, b.pos); } };
};
/** 봉화대가 한도까지 찼는데 땅이 모자라면, 겹쳐서 쓸모가 적은 것을 허물고 빈 땅 쪽에 다시 세운다. */
const relocate = (c: Ctx): Want | null => {
  const { state, u, civ } = c, all = c.L.buildings[u.civId].filter(b => BUILDINGS[b.type].claim > 0 && b.progress >= 1), posts = all.filter(b => b.type === 'outpost');
  if (state.siege.phase === 'active' || civ.era < 2 || !buildingLock(state, u.civId, 'outpost') || posts.length < 8 || !ready(c, 'move')) return null;
  const cover = new Map<number, number>();
  for (const b of all) for (const t of claimedTiles(b.type, b.pos, b.level)) cover.set(t, (cover.get(t) ?? 0) + 1);
  const only = (b: Building): number => claimedTiles(b.type, b.pos, b.level).filter(t => cover.get(t) === 1 && state.tiles[t] === u.civId).length;
  const worst = posts.filter(b => b.upgrade === null).sort((a, b) => only(a) - only(b) || a.id - b.id)[0];
  if (!worst || only(worst) > 9) return null;
  return { key: 'move:outpost', cost: BUILDINGS.outpost.cost, act: () => { putOff(state, c.bot, 'move', 100); c.out.push({ type: 'demolish', civId: u.civId, buildingId: worst.id }); c.bot.planAt = state.time + 0.3; } };
};
/** 이 시대에 배울 것이 없는데 지식만 쌓이고 있다. 지는 쪽이 용병과 봉화대에 다 써 버려 뒤처지지 않게, 이때는 시대부터 연다. */
const overdue = (civ: Civ): boolean => civ.era > 0 && civ.era < LAST_ERA && techsOf(civ, civ.era) >= ERAS[civ.era].techs && civ.knowledge >= 500;
const hire = (c: Ctx, n: number): Want | null => {
  const { state, u, civ } = c, have = mercCount(state, u.civId);
  if (!has(c, 'barracks') || have >= Math.min(n, mercLimit(state, u.civId)) || !ready(c, '*hire')) return null;
  // 유지비를 감당할 수 있을 때만 늘린다.
  const land = state.tiles.reduce((k, t) => k + (t === u.civId ? 1 : 0), 0);
  if (c.bot.aim === 'science' && has(c, 'observatory') && civ.stock.gold < STARS[3].gold! + 60) return null;
  // 다음 시대를 열 준비가 됐으면 그 금은 남겨 둔다.
  if (civ.era > 0 && civ.era < LAST_ERA && techsOf(civ, civ.era) >= ERAS[civ.era].techs && (have >= 3 || overdue(civ)) && civ.stock.gold < (eraCost(state, civ).gold ?? 0) + 60) return null;
  // 승리의 마지막 걸음에 쓸 금은 지킬 이가 몇 없을 때만 헐어 쓴다.
  if (have >= KEEP.guards && civ.stock.gold < (c.keep?.gold ?? 0) + 60) return null;
  if (civ.debt || upkeepPay(state, u.civId).gold > land * LAND.gold + civ.stock.gold / 8) return null;
  const mix = state.units.filter(x => x.civId === u.civId && x.squadId !== null && x.activity !== 'down').map(x => x.kind), of = (k: UnitKind) => mix.filter(x => x === k).length;
  const kind = civ.era >= 2 && knows(civ, 'gunpowder') && of('musketeer') < 2 ? 'musketeer' : civ.era >= 1 && of('bulwark') < 2 ? 'bulwark' : of('archer') < of('pikeman') ? 'archer' : 'pikeman';
  return may(c, { type: 'hire', unitId: u.id, kind }) ? { key: `hire:${kind}`, cost: { gold: mercPrice(civ, kind) + 12 }, act: () => setGoal(c, 'hire', kind) } : null;
};
/** 다음 공방전이 곧 시작되거나 한창인가 */
const warNear = (c: Ctx, seconds: number): boolean => { const { phase, until, round } = c.state.siege; return phase === 'peace' ? round < SIEGE.starts.length && until + SIEGE.warning - c.state.time < seconds : phase === 'warning' || until - c.state.time > 120; };
/** 공방전을 앞두고 금이 닿는 만큼 용병을 채운다. */
const muster = (c: Ctx, seconds: number): Want | null => { if (arming(c).some(Boolean) && mercCount(c.state, c.civ.id) >= 4) return null; const w = warNear(c, seconds) ? hire(c, c.state.difficulty === 'easy' ? 3 + c.civ.era : 99) : null; return w && canAfford(c.civ.stock, w.cost) ? w : null; };
const vehicle = (c: Ctx, base: VehicleType, keep = 1, type = rideFor(c.civ.factionId, base)): Want | null => // 문명의 고유 탈것이 있으면 그 값으로 모은다.
  !has(c, VEHICLES[type].at) || !knows(c.civ, VEHICLES[type].tech) || !may(c, { type: 'makeVehicle', unitId: c.u.id, vehicle: type }) || c.state.vehicles.filter(v => v.civId === c.civ.id && v.type === type).length >= keep ? null : { key: `ride:${type}`, cost: VEHICLES[type].cost, act: () => setGoal(c, 'engine', type) };
/** 지금 만들 수 있는 가장 나은 포. 탱크는 연료가 나야 굴린다. */
const gunFor = (c: Ctx): VehicleType => (knows(c.civ, 'tracks') && knows(c.civ, 'drilling') ? 'tank' : knows(c.civ, 'ordnance') ? 'cannon' : 'catapult');
/** 적이 쇠 몸을 굴리는가. 그러면 수류탄부터 챙긴다. */
const ironNear = (c: Ctx): boolean => c.state.vehicles.some(v => v.civId !== c.civ.id && (v.type === 'tank' || v.type === 'armoured'));
/** 탱크를 다 만들고 나면 연료가 바닥나 있다. 싸움터까지 다녀올 만큼은 채워 둔다. */
const petrol = (c: Ctx): Want | null => (c.civ.stock.fuel < TANKFUL / 2 && c.state.vehicles.some(v => v.civId === c.civ.id && v.type === 'tank') ? { key: 'fuel', cost: { fuel: TANKFUL }, act: () => {} } : null), TANKFUL = 24;
/** 정복을 노리면 굴뚝 시대부터는 공방전을 기다리지 않고 포부터 갖춘다. 그동안 금을 용병에 다 쓰지 않는다. */
const arming = (c: Ctx): (Want | null)[] => (c.bot.aim !== 'conquest' || c.civ.era < 3 || c.state.difficulty === 'easy' ? [] : gunFor(c) === 'catapult' ? [building(c, 'siegeyard')] : [building(c, 'siegeyard'), vehicle(c, gunFor(c)), petrol(c), ...mount(c)]);
/** 화톳마루를 무너뜨리는 데 쓸 충차와 투석기. 공방전이 가까울 때 만든다. 쉬움은 마지막 공방전에만 투석기를 꺼낸다. */
const engines = (c: Ctx): (Want | null)[] => {
  if (!warNear(c, 300)) return [];
  if (c.state.difficulty === 'easy') return c.state.siege.round >= SIEGE.starts.length - 1 ? [building(c, 'siegeyard'), vehicle(c, gunFor(c))] : [];
  const gun = gunFor(c);
  return [building(c, 'siegeyard'), ...(gun === 'catapult' ? [vehicle(c, 'ram')] : []), vehicle(c, gun), ...(gun === 'tank' && c.bot.aim === 'conquest' ? [vehicle(c, 'armoured')] : [])];
};
/** 멀리 다닐 말. 쉬움은 큰길 시대가 되어서야 마련한다. */
const mount = (c: Ctx): (Want | null)[] => (c.civ.era < (c.state.difficulty === 'easy' ? 2 : 1) ? [] : [building(c, 'stable'), ready(c, 'remount') ? vehicle(c, 'horse') : null]);
/** 별바라기터의 단계마다 드는 재료 */
const STARS: Cost[] = OBSERVE.map(o => o.cost);
const stars = (c: Ctx, idle = false): Want | null => {
  if (!has(c, 'observatory') || c.civ.observation >= 1) return null;
  const stage = c.civ.starStage, waiting = stage < STARS.length && c.civ.observation >= stage / STARS.length - 1e-9;
  // 별은 내버려 두어도 천천히 읽힌다. 손으로 거드는 것(idle)은 밤에, 급한 일이 없을 때만 한다.
  if (!waiting && (!idle || !isNight(c.state.time))) return null;
  return { key: 'stars', due: true, cost: waiting ? STARS[stage] : {}, act: () => setGoal(c, 'observe', '', station(c, 'observatory')!.id) };
};
/** 발사대가 있으면 다음 부품을, 다 만들었으면 발사 준비를 */
const rocket = (c: Ctx): Want | null => {
  const pad = station(c, 'launchpad'), r = c.civ.rocket, parts = r?.parts ?? 0;
  if (!pad || r?.go) return null;
  if (parts >= ROCKET.length) return { key: 'launch', due: true, cost: {}, act: () => { if (!launchProblem(c.state, c.civ.id)) c.out.push({ type: 'launch', civId: c.civ.id }); } };
  if (parts === ROCKET.length - 1 && c.civ.observation < 1) return null;
  return { key: `rocket:${parts}`, due: true, cost: r?.paid ? {} : ROCKET[parts].cost, act: () => setGoal(c, 'observe', 'rocket', pad.id) };
};
/** 문화를 노리면 날마다 마당 잔치를, 가득 차면 온누리 잔치를 연다. */
const yard = (c: Ctx): Want | null => {
  const { state, civ } = c, at = station(c, 'stage'), why = yardProblem(state, civ.id);
  return !at || (why && civ.yard && why.startsWith('오늘')) ? null : { key: 'yard', ...(civ.culture < cultureGoal(state.time) * FEAST && { due: true as const }), cost: why ? YARD.cost : {}, act: () => setGoal(c, 'observe', 'yard', at.id) };
};
/** 문화가 이만큼 차면 온누리 잔치의 천과 회로, 금을 모으기 시작한다. 가득 찬 뒤에 모으면 그 공방전을 놓친다. */
const FEAST = 0.7;
const worldFeast = (c: Ctx): Want | null => {
  const { state, civ } = c;
  if (civ.feastHold !== undefined || !has(c, 'wonder') || !knows(civ, 'broadcast') || civ.culture < cultureGoal(state.time) * (state.difficulty === 'easy' ? 0.85 : FEAST)) return null;
  return { key: 'feast', due: true, cost: WORLD_FEAST, act: () => { if (!feastProblem(state, civ.id, cultureGoal(state.time))) c.out.push({ type: 'worldFeast', civId: civ.id }); } };
};
/** 몫을 남기기 시작하는 때와, 몫이 있어도 꼭 두는 용병 수. culture는 다음에 쌓일 문화까지 본 비율, stars는 읽은 별의 비율, land는 넓혀야 할 땅의 비율 */
const KEEP = { culture: 0.6, stars: 0.5, land: 0.8, guards: 4 };
/** 승리가 가까우면 마지막 걸음에 드는 것을 따로 남긴다. 마지막 시대를 열기 전에는 시대를 여는 값이, 그 뒤에는 잔치와 우주선의 값이 그 몫이다. */
export function dues(c: Ctx): Cost {
  const { state, civ, bot } = c, aim = bot.aim;
  if (state.difficulty === 'easy' || civ.era < 2 || !aim || aim === 'conquest') return {};
  const near = aim === 'culture' ? has(c, 'wonder') && civ.culture >= cultureGoal(state.time) * KEEP.culture : aim === 'science' ? civ.observation >= KEEP.stars : tileShare(state, civ.id) >= landGoal(state.time, civCount(state)) * KEEP.land;
  if (!near) return {};
  if (civ.era < LAST_ERA) return eraCost(state, civ);
  if (aim === 'culture') return civ.feastHold === undefined ? WORLD_FEAST : {};
  if (aim !== 'science' || civ.rocket?.go) return {};
  const r = civ.rocket, next = ROCKET.slice((r?.parts ?? 0) + (r?.paid ? 1 : 0)), sum: Cost = has(c, 'launchpad') ? {} : { ...BUILDINGS.launchpad.cost };
  // 부품 둘의 몫까지만 남긴다. 다섯을 다 남기면 지킬 힘이 없다.
  for (const part of next.slice(0, 2)) for (const [g, n] of costEntries(part.cost)) sum[g] = (sum[g] ?? 0) + n;
  return sum;
}
/** 이것을 사면 남겨 둔 몫이 모자라는가 */
const eats = (c: Ctx, cost: Cost): boolean => costEntries(cost).some(([g, n]) => (c.keep?.[g] ?? 0) > 0 && c.civ.stock[g] - n < c.keep![g]!);
/** 노리는 승리에 맞는 불가사의부터 */
const LIKES: Record<string, WonderId[]> = {
  culture: ['shellhouse', 'irontower', 'archive', 'garden', 'lighthouse', 'glasshall', 'greatgate', 'skyear'], science: ['skyear', 'archive', 'glasshall', 'lighthouse', 'garden', 'irontower'],
  land: ['greatgate', 'lighthouse', 'garden'], conquest: ['glasshall', 'lighthouse', 'greatgate'],
};
/** 불가사의를 n개까지 갖는다. */
const marvel = (c: Ctx, n: number): Want | null => {
  const own = c.L.buildings[c.civ.id].filter(b => isWonder(b.type));
  if (own.length >= n || own.some(b => b.progress < 1)) return null;
  const pick = LIKES[c.bot.aim ?? 'land'].find(w => WONDER_IDS.includes(w) && !buildingLock(c.state, c.civ.id, w) && ready(c, `place:${w}`));
  return pick ? building(c, pick) : null;
};
const potion = (c: Ctx, n: number): Want | null =>
  c.u.potions >= n || !knows(c.civ, 'fire') || !(has(c, 'workshop') || has(c, 'cookfire')) || !may(c, { type: 'craft', unitId: c.u.id, item: 'potion' }) ? null : { key: 'potion', cost: { herb: 5, food: 6 }, act: () => setGoal(c, 'craft', 'potion') };
const ammo = (c: Ctx): Want | null =>
  ![c.u.gear.weapon, wornAt(c.u, 'spare'), ...c.u.bag].some(g => g && ITEMS[g.item].weapon === 'gun') || c.u.ammo >= 12 || !may(c, { type: 'craft', unitId: c.u.id, item: 'ammo' }) ? null : { key: 'ammo', cost: { powder: 2, bronze: 1 }, act: () => setGoal(c, 'craft', 'ammo') };
const bombs = (c: Ctx): Want | null => ((c.u.bombs ?? 0) > 0 || !knows(c.civ, BOMBS.tech) || !may(c, { type: 'craft', unitId: c.u.id, item: 'bomb' }) ? null : { key: 'bomb', cost: BOMBS.cost, act: () => setGoal(c, 'craft', 'bomb') });
const temper = (c: Ctx, slot: Slot, to: number): Want | null => {
  const g = c.u.gear[slot];
  return !g || g.plus >= Math.min(to, TEMPER.max) || !has(c, 'workshop') || !may(c, { type: 'temper', unitId: c.u.id, slot }) ? null : { key: `temper:${slot}`, cost: temperCost(g.item, g.plus), act: () => setGoal(c, 'temper', slot) };
};
/** 배가 고프면 만들 요리 */
function dish(c: Ctx, n = 1): Want | null {
  const list = (['feast', 'stew', 'roast', 'bread'] as DishId[]).filter(d => c.civ.era >= DISHES[d].era && may(c, { type: 'cook', unitId: c.u.id, dish: d }));
  if (!has(c, 'cookfire') || !list.length || Object.values(c.u.dishes).reduce((a, b) => a + b, 0) >= n) return null;
  const pick = list.find(d => canAfford(c.civ.stock, DISHES[d].cost)) ?? (list.includes('stew') ? 'stew' : list[list.length - 1]);
  return { key: `dish:${pick}`, cost: DISHES[pick].cost, act: () => setGoal(c, 'cook', pick) };
}
/** 캐릭터마다 손에 익은 무기가 다르다. */
const FAVORITE: Exclude<WeaponKind, 'gun'>[] = ['blade', 'spear', 'bow', 'cleaver', 'maul'];
/** 굴뚝과 번갯불에서는 활과 창, 싸움도끼를 들던 캐릭터가 총으로 바꾼다. 검과 방패, 큰메는 그대로 쓴다. */
const GUNS: Partial<Record<WeaponKind, [GunId, GunId]>> = { bow: ['rifle4', 'auto5'], spear: ['rifle4', 'sniper5'], cleaver: ['pistol4', 'shotgun5'] };
/** 둘 가운데 하나는 닮은 새 종류를 든다. AI가 여느 무기만큼 다루는 것만 넣는다. */
const KIN: Partial<Record<string, ItemId>> = { blade2: 'twin2', blade3: 'twin3', cleaver1: 'flail1', cleaver2: 'flail2', cleaver3: 'flail3' };
function weapon(c: Ctx, tier: Tier): Want | null {
  let kind = FAVORITE[(c.u.id + c.civ.id) % FAVORITE.length];
  if (c.bot.aim === 'conquest' && tier >= 3) kind = 'maul'; // 건물을 무너뜨리기 좋다.
  if (kind === 'bow' && tier === 1 && !knows(c.civ, 'cord')) kind = 'spear';
  const gun = tier >= 4 ? GUNS[kind]?.[tier - 4] : undefined;
  return item(c, gun && knows(c.civ, 'gunpowder') && knows(c.civ, ITEMS[gun].tech!) ? gun : (Math.floor((c.u.id + c.civ.id) / FAVORITE.length) % 2 ? KIN[`${kind}${tier}`] : undefined) ?? `${kind}${tier}`);
}

/** 갖고 싶은 것을 급한 순서로. 앞의 것이 막히면 뒤의 것을 한다. */
function wants(c: Ctx): (Want | null)[] {
  const { civ, state, bot, u } = c, era = civ.era, easy = state.difficulty === 'easy', aim = bot.aim ?? 'land', food = u.fed < 55 ? dish(c, 2) : null, /** 상대가 걸작이나 별바라기터를 세우면 충차를 마련해 막으러 간다. */ stop = !easy && era > 0 && state.buildings.some(b => b.civId !== civ.id && (b.type === 'wonder' || b.type === 'observatory' || b.type === 'launchpad')), n = (e: number, h: number) => (easy ? e : h);
  const techsDone = era < LAST_ERA && techsOf(civ, era) >= ERAS[era].techs, dawn: Want | null = techsDone && may(c, { type: 'advanceEra', civId: civ.id }) ? { key: 'era', due: true, cost: eraCost(state, civ), act: () => c.out.push({ type: 'advanceEra', civId: civ.id }) } : null;
  // 수련터는 어느 승리를 노려도 일찍 짓는다. 밭과 큰 건축에 밀리면 용병 없이 금만 쌓인다. 장터는 금이 남을 때 짓는다.
  // 강이 넘치는 문명은 새벽마다 밭 수만큼 거두므로 돌터에서 둘째 밭을 짓는다. 첫불에 지으면 다음 시대가 늦어진다(36판을 견준 값).
  const camp = era > 0 ? building(c, 'barracks') : null, /** 문화는 날마다 쌓이므로 싸고 빨리 서는 기념비부터 세운다. 걸작 하나를 지을 일이면 기념비 열둘이 선다. */ stone = aim === 'culture' && era > 0 ? building(c, 'monument', n(2, 6)) : null, trade = !easy && era > 0 && spareGold(c) > SPARE.market ? building(c, 'market') : null, fields = traitOf(civ).flood && !easy && era > 0 ? building(c, 'farm', civ.stock.food < 150 ? 3 : 2) : null, stall = traitOf(civ).flood && !easy && era > 0 && civ.stock.food > GRAIN.keep ? building(c, 'market') : null;
  if (era === 0) return [
    building(c, 'workshop'), item(c, 'axe1'), item(c, 'pick1'), food, building(c, 'storehouse'), weapon(c, 1), building(c, 'cookfire'), building(c, 'outpost'), building(c, 'house'), dawn,
    item(c, 'hammer1'), building(c, 'farm'), item(c, 'body1'), building(c, 'outpost', 2), item(c, 'feet1'), item(c, 'head1'), dish(c), item(c, 'cloak1'), building(c, 'barracks'), hire(c, n(1, 2)), potion(c, 1), building(c, 'outpost', 3),
    building(c, 'house', 2), temper(c, 'axe', 1),
  ];
  const base = [
    food, muster(c, 200), ironNear(c) ? bombs(c) : null, ...arming(c), dawn, stallTrip(c), sellGrain(c), ...(stop || easy ? engines(c) : []), building(c, 'workshop'), building(c, 'storehouse'), building(c, 'cookfire'), item(c, 'axe1'), item(c, 'pick1'), weapon(c, 1), building(c, 'outpost', 3), building(c, 'academy'), camp, era === 1 ? stone : null, trade, fields, stall, item(c, 'pick2'), hire(c, n(2, 4)), ...mount(c), item(c, 'cloak2'),
    building(c, 'house', 2), building(c, 'mine', 1, era ? 'copper' : undefined), item(c, 'axe2'), weapon(c, 2), item(c, 'body2'), building(c, 'outpost', 5), dish(c, 2), item(c, 'body1'), item(c, 'head1'), item(c, 'feet1'),
  ];
  if (era === 1) return [
    ...base, ...(aim === 'conquest' ? engines(c) : []), aim === 'culture' ? building(c, 'monument', 2) : aim === 'science' ? building(c, 'academy', 2) : aim === 'land' ? building(c, 'outpost', n(5, 6)) : null, aim === 'land' && !easy ? raise(c, 'outpost', 2) : null, building(c, 'tower', n(1, 2)), item(c, 'head2'), item(c, 'feet2'), item(c, 'hammer2'), potion(c, 2), building(c, 'farm', 2), building(c, 'market'),
    building(c, 'house', 3), building(c, 'storehouse', 2), hire(c, n(3, 6)), building(c, 'outpost', n(6, 9)), temper(c, 'weapon', n(1, 2)), marvel(c, easy && aim !== 'culture' ? 0 : 1), building(c, 'monument', 1), raise(c, 'workshop', 2), raise(c, 'house', 2),
    ...(easy ? [] : [building(c, 'gate'), building(c, 'wall', 4)]), building(c, 'outpost', 20), raise(c, 'farm', 2), raise(c, 'tower', 2),
  ];
  const army = [weapon(c, 3), item(c, 'body3'), ammo(c), hire(c, n(4, 9)), item(c, 'head3'), item(c, 'feet3'), ...(era >= 3 ? [weapon(c, 4), item(c, 'body4'), item(c, 'head4')] : []), ...(era >= 4 ? [weapon(c, 5), item(c, 'body5'), item(c, 'head5'), bombs(c)] : [])], finish: (Want | null)[] =
    aim === 'culture' ? [worldFeast(c), building(c, 'stage'), yard(c), stone, building(c, 'wonder'), building(c, 'stage', 3), easy ? null : raise(c, 'stage', 2), marvel(c, era - 1), easy ? null : raise(c, 'monument', 2), building(c, 'monument', 6), marvel(c, era), building(c, 'academy', 3), marvel(c, 8)]
      : aim === 'science' ? [rocket(c), building(c, 'launchpad'), building(c, 'observatory'), stars(c), marvel(c, 1), building(c, 'market'), building(c, 'academy', 4), raise(c, 'academy', 2), marvel(c, 1), stars(c, true)]
        : aim === 'conquest' ? [...engines(c), ...army, building(c, 'barracks', 3), building(c, 'house', 5)]
          : [building(c, 'outpost', 13), easy ? null : relocate(c), raise(c, 'outpost', 3), raise(c, 'outpost', 2)];
  // 평화 때 용병을 채우려고 금을 캐러 다니지는 않는다. 그동안 큰 건축이 멈춘다. 공방전이 가까우면 muster가 채운다.
  const squad = hire(c, n(2, 4)), guard = squad && (easy || canAfford(civ.stock, squad.cost)) ? squad : null;
  // 새 시대의 재료: 석탄과 석유가 나는 땅에 채굴장을 세운다.
  const modern = [era >= 3 && knows(civ, 'steam') ? building(c, 'mine', 3, 'iron') : null, era >= 4 && knows(civ, 'drilling') ? building(c, 'mine', 4, 'oil') : null, era >= 3 ? building(c, 'academy', 3) : null];
  return [
    ...(overdue(civ) ? [food, dawn] : []),
    // 땅을 노리면 먹을 것과 최소한의 용병만 챙기고 봉화대부터 늘리고 올린다.
    ...(aim === 'land' && !easy ? [food, muster(c, 200), camp, trade, fields, stall, weapon(c, 2), item(c, 'pick2'), item(c, 'axe2'), hire(c, 4), stallTrip(c), sellGrain(c), ...finish.slice(0, 2), building(c, 'academy', 2), dawn, ...finish.slice(2)] : []),
    // 문화와 과학은 큰 건축이 오래 걸리므로 갖출 것만 갖추면 곧바로 시작한다.
    ...(aim === 'culture' || aim === 'science' ? [food, aim === 'culture' && !easy ? worldFeast(c) : null, muster(c, 200), aim === 'science' ? stars(c) : worldFeast(c), aim === 'science' ? rocket(c) : null, camp, dawn, trade, fields, stall, stallTrip(c), sellGrain(c), item(c, 'pick2'), item(c, 'axe2'), building(c, 'academy', 2), building(c, 'mine', 1), guard, ...modern, ...finish.slice(0, 7)] : []), ...base, item(c, 'pick3'), ...modern, ...finish, ...army, ...engines(c), ...(era >= 4 && !easy ? [vehicle(c, 'truck')] : []), building(c, 'tower', n(2, 5)), potion(c, 3), building(c, 'house', 5), building(c, 'farm', 3), building(c, 'mine', 2, 'iron'), building(c, 'outpost', 30), item(c, 'axe3'), item(c, 'cloak3'),
    temper(c, 'weapon', 3), temper(c, 'body', 2), building(c, 'slingtower', n(0, 2)), building(c, 'market'), marvel(c, easy ? 0 : 1), raise(c, 'house', 2), raise(c, 'barracks', 2), raise(c, 'tower', 2), building(c, 'monument', 2), building(c, 'stage'),
    ...(easy ? [] : [building(c, 'gate'), building(c, 'wall', 6)]),
  ];
}

// ---------- 자리 고르기 ----------

/** 승리가 걸린 가장 큰 건축. 설 자리를 일찍 봐 두고 그때까지 비워 둔다. */
const KEY: Partial<Record<NonNullable<Bot['aim']>, BuildingType>> = { science: 'launchpad', culture: 'wonder' };
function plotOf(c: Ctx): Vec2 | null {
  const { state, civ, bot, hall } = c, key = bot.aim && KEY[bot.aim], own = c.L.buildings[civ.id];
  if (!key || !civ.era || own.some(b => b.type === key)) { delete bot.plot; return null; }
  if (bot.plot && !siteIssue(state, civ.id, key, bot.plot)) return bot.plot;
  delete bot.plot;
  const claims = own.filter(b => BUILDINGS[b.type].claim > 0 && b.progress >= 1);
  for (let i = 0; i < 80; i++) {
    const b = claims[Math.floor(random(state) * claims.length)] ?? hall, a = random(state) * Math.PI * 2, r = BUILDINGS[b.type].radius + BUILDINGS[key].radius + SPACING.gap + random(state) * 20, at = { x: b.pos.x + Math.cos(a) * r, z: b.pos.z + Math.sin(a) * r };
    if ((!bot.plot || dist(at, hall.pos) < dist(bot.plot, hall.pos)) && !siteIssue(state, civ.id, key, at)) bot.plot = at;
  }
  return bot.plot ?? null;
}
function findSpot(c: Ctx, type: BuildingType, toward?: ResourceKind): { at: Vec2; rot: number } | null {
  const { state, civ, hall } = c, own = c.L.buildings[civ.id], claims = own.filter(b => BUILDINGS[b.type].claim > 0 && b.progress >= 1), wide = type === 'outpost';
  if (isBarrier(type)) return wallSpot(c, type);
  const plot = plotOf(c), key = plot && KEY[c.bot.aim!]!;
  if (plot && type === key && !placementProblem(state, civ.id, type, plot)) return { at: { ...plot }, rot: 0 };
  if (wide) { const ruin = state.ruins.find(r => r.byCiv === civ.id && r.until > state.time); if (ruin && !placementProblem(state, civ.id, type, ruin.pos)) return { at: { ...ruin.pos }, rot: 0 }; }
  // 아직 우리 땅에 없는 광석 쪽으로 넓힌다.
  const rich: Partial<Record<ResourceKind, number>> = { copper: civ.era >= 1 ? 3 : 1.5, iron: civ.era >= 1 ? 2.5 : 1, gem: 2, gold: 2, food: 0.4, wood: 0.25, stone: 0.4, herb: 0.4, fiber: 0.4, coal: civ.era >= 3 ? 3 : 2, oil: civ.era >= 4 ? 3 : 2 };
  const goal = toward ? state.nodes.filter(n => n.kind === toward && mine(c, n.pos)) : [];
  // 땅을 노리면 다 올렸을 때 닿을 칸까지 보고 서로 띄워 세운다.
  const greedy = wide && c.bot.aim === 'land' && civ.era > 0;
  let best: Vec2 | null = null, bestScore = -Infinity;
  // 큰 건축은 처음 땅에 한둘밖에 못 서므로 봉화대로 넓힌 땅까지 더 오래 찾는다.
  const huge = isBig(type), tries = wide ? (greedy ? 90 : 44) : huge ? 80 : 40;
  for (let i = 0; i < tries; i++) {
    const from = wide || huge || i >= 20 || type === 'tower' || type === 'storehouse' || type === 'farm' ? claims[Math.floor(random(state) * claims.length)] ?? hall : hall, base = goal.length ? goal[Math.floor(random(state) * goal.length)].pos : from.pos;
    const a = random(state) * Math.PI * 2, r = goal.length ? 3 + random(state) * 9 : wide ? TILE * (1.75 + random(state) * 3) : BUILDINGS[from.type].radius + BUILDINGS[type].radius + SPACING.gap + random(state) * (i % 2 ? 12 : 22), at = { x: base.x + Math.cos(a) * r, z: base.z + Math.sin(a) * r };
    if (plot && type !== key && between(key!, plot, 0, type, at, 0) < SPACING.gap) continue;
    // 이웃에 붙여 지어 큰 건축이 설 자리를 남긴다.
    let score = -dist(at, hall.pos) * 0.1 - (wide ? 0 : own.reduce((m, b) => Math.min(m, between(b.type, b.pos, b.rot, type, at, 0)), 20) * 0.5);
    if (wide) {
      const gain = claimedTiles(type, at).filter(t => state.tiles[t] === -1).length;
      if (gain < 3 || shunned(c, at) || state.camps.some(x => !x.cleared && dist(x.pos, at) < campReach(x) + 1)) continue;
      const later = greedy ? claimedTiles(type, at, UPGRADE.reach).filter(t => state.tiles[t] === -1).length : 0;
      score = gain + later - dist(at, hall.pos) * (greedy ? 0.03 : 0.09) + state.nodes.reduce((k, x) => k + (dist(x.pos, at) < 14 && !mine(c, x.pos) ? rich[x.kind] ?? 0 : 0), 0) * 0.35;
    } else if (type === 'storehouse') score = state.nodes.reduce((k, x) => k + (dist(x.pos, at) < 13 ? 1 : 0), 0) - (nearest(c.L.stores[civ.id], at, 20) ? 20 : 0);
    else if (type === 'tower') score = Math.min(24, dist(at, hall.pos)) * 0.2 - (nearest(own, at, 14, b => b.type === 'tower') ? 10 : 0);
    if (score > bestScore && !placementProblem(state, civ.id, type, at)) { best = at; bestScore = score; }
  }
  return best && { at: best, rot: 0 };
}
/** 지도 가운데를 보는 쪽에 성문을 두고 양옆으로 성벽을 잇는다. */
function wallSpot(c: Ctx, type: BuildingType): { at: Vec2; rot: number } | null {
  const { state, civ, hall } = c, d = dist(hall.pos, { x: 0, z: 0 }) || 1, dx = -hall.pos.x / d, dz = -hall.pos.z / d, rot = Math.atan2(-dx, -dz), dir = { x: Math.cos(rot), z: -Math.sin(rot) };
  const gate = c.L.buildings[civ.id].find(b => b.type === 'gate');
  for (let i = 0; i < 9; i++) {
    const spots = type === 'gate' ? [{ x: hall.pos.x + dx * (14 + i), z: hall.pos.z + dz * (14 + i) }] : gate ? [1, -1].map(s => ({ x: gate.pos.x + dir.x * 3.5 * (i + 1) * s, z: gate.pos.z + dir.z * 3.5 * (i + 1) * s })) : [];
    for (const at of spots) if (!placementProblem(state, civ.id, type, at, rot)) return { at, rot };
  }
  return null;
}

// ---------- 다음 일 고르기 ----------

/** 직업은 화톳마루 곁을 지날 때 일에 맞게 바꾼다. */
const JOB: Record<string, Job> = { gather: 'gatherer', store: 'gatherer', build: 'builder', craft: 'crafter', refine: 'crafter', temper: 'crafter', camp: 'soldier', hunt: 'soldier' };
export function changeJob(c: Ctx, job: Job | undefined): void {
  if (job && c.u.job !== job && swapTo(c, job)) return;
  if (job && c.u.job !== job && dist(c.u.pos, c.hall.pos) < 14 && may(c, { type: 'setJob', unitId: c.u.id, job })) { c.out.push({ type: 'setJob', unitId: c.u.id, job }); putOff(c.state, c.bot, 'setJob', 8); }
}
/** 비용을 마련하는 다음 걸음. 다 갖췄으면 'ready', 방법이 없으면 'stuck' */
function pursue(c: Ctx, cost: Cost): 'ready' | 'going' | 'stuck' {
  const need = needOf(c, cost);
  if (!need.raw.length && !need.make.length) {
    // 들고 있는 것까지 합쳐야 채워지면 먼저 맡긴다.
    if (!c.u.carry || canAfford(c.civ.stock, cost)) return 'ready';
    setGoal(c, 'store');
    return 'going';
  }
  if (shop(c, need)) return 'going';
  if (!need.ok) { for (const [g] of need.make) if (buy(c, g)) return 'going'; return 'stuck'; }
  for (const [g, n] of need.raw.sort((a, b) => b[1] - a[1])) if (obtain(c, g, n)) return 'going';
  if (need.raw.length) return 'stuck';
  if (c.u.carry) { setGoal(c, 'store'); return 'going'; } // 들고 있는 것은 맡겨야 가공할 수 있다.
  setGoal(c, 'refine', need.make.map(([g, n]) => `${g}:${n}`).join(','));
  return 'going';
}
export function choose(c: Ctx): void {
  const { state, u, civ, bot } = c;
  bot.goal = ''; bot.targetId = null;
  if (u.warmth < 28 && isNight(state.time)) return setGoal(c, 'warm');
  if (u.carry && u.carry.amount >= carryMax(state, u) * 0.6) return setGoal(c, 'store');
  // 큰 건축은 공사가 길다. 그동안에도 이따금 모자란 자원을 채운다.
  const filling = topUp(c);
  // 벌여 놓은 공사부터 끝낸다. 많이 다친 건물도 고친다.
  const own = c.L.buildings[civ.id], sites = own.filter(b => (b.progress < 1 || b.upgrade !== null || (b.hp < b.maxHp * 0.7 && state.time - b.hurtAt > 15)) && ready(c, `site:${b.id}`) && !risky(c, b.pos)).sort((a, b) => dist(a.pos, u.pos) - dist(b.pos, u.pos));
  if (!filling) for (const b of sites) {
    const step = b.progress < 1 ? pursue(c, stageNeeds(b)) : 'ready';
    if (step === 'ready') { setGoal(c, 'build', b.type, b.id, b.pos); break; }
    if (step === 'going') break;
    putOff(state, bot, `site:${b.id}`, 40);
  }
  c.keep = dues(c);
  if (!bot.goal && !filling && !outing(c)) {
    for (const w of wants(c)) {
      if (!w || !ready(c, `want:${w.key}`) || (!w.due && w.key !== KEY[bot.aim ?? 'land'] && !w.key.startsWith('hire') && !w.key.startsWith('dish') && eats(c, w.cost))) continue;
      const step = pursue(c, w.start ?? w.cost);
      if (step === 'stuck') { putOff(state, bot, `want:${w.key}`, 30); continue; }
      if (step === 'ready') { w.act(); if (!bot.goal && bot.planAt <= state.time && !c.out.length) continue; }
      bot.want = w.key;
      break;
    }
    if (!bot.goal && !c.out.length) stockpile(c);
  }
  changeJob(c, JOB[bot.goal]);
}
/** 바깥나들이: 옛터를 살피고 야영지를 몰아낸다. */
function outing(c: Ctx): boolean {
  const { state, u, bot, skill } = c, { phase, until } = state.siege;
  if (state.time < 90 || u.fed < 25 || (isNight(state.time) && u.warmth < 60) || phase === 'warning' || (phase === 'peace' && until - state.time < 45 && state.siege.round < 4)) return false;
  if (visiting(c)) return true;
  if (ready(c, 'relic')) {
    const r = nearest(state.relics, u.pos, 100, x => x.found === null && !risky(c, x.pos) && ready(c, `relic:${x.id}`));
    if (r) { putOff(state, bot, 'relic', skill.pause > 1 ? 150 : 75); setGoal(c, 'relic', '', r.id, r.pos); return true; }
  }
  if (!ready(c, 'camp') || u.hp < u.maxHp * 0.85 || !u.gear.weapon && state.time < 420 || phase === 'active') return false;
  const camp = nearest(state.camps, u.pos, 140, x => !x.cleared && ready(c, `camp:${x.id}`) && canClear(c, x));
  if (!camp) return false;
  putOff(state, bot, 'camp', skill.hunt); setGoal(c, 'camp', '', camp.id, camp.pos);
  return true;
}
/** 넉넉하다고 여기는 재고. 금은 공방전마다 용병 자리를 다시 채울 만큼 둔다. */
const plenty = (civ: Civ): Partial<Record<ResourceKind, number>> => ({ wood: 220, stone: 220, food: 120, fiber: 90, herb: 25, copper: 90, iron: 90, gem: 12, gold: [120, 200, 420][Math.min(civ.era, 2)], ...(knows(civ, 'steam') && { coal: 90 }), ...(knows(civ, 'drilling') && { oil: 60 }) });
/** 재고가 가장 모자란 자원부터 */
const scarce = (c: Ctx): ResourceKind[] => { const goal = plenty(c.civ); return (Object.keys(goal) as ResourceKind[]).filter(k => NODES[k]).sort((a, b) => c.civ.stock[a] / goal[a]! - c.civ.stock[b] / goal[b]!); };
/** 땅이 흔한 자원을 대 주어도, 넓은 땅에서 잘 나지 않는 것은 틈틈이 직접 캔다. 그러지 않으면 나무만 쌓이고 금과 철이 모자라 늦어진다. */
function topUp(c: Ctx): boolean {
  const { state, u, bot, civ, skill } = c;
  if (civ.era < 1 || state.siege.phase !== 'peace' || !ready(c, 'topup')) return false;
  putOff(state, bot, 'topup', skill.pause > 1 ? 150 : 110);
  const goal = plenty(civ);
  for (const k of scarce(c)) {
    if (civ.stock[k] > goal[k]! * 0.6) return false;
    const node = findNode(c, k);
    if (node && dist(node.pos, u.pos) < 120 && obtain(c, k, 40)) return true;
  }
  return false;
}
/** 할 일이 없으면 모자란 자원을 쌓아 둔다. */
function stockpile(c: Ctx): void {
  const list = scarce(c);
  for (const k of list) if (obtain(c, k, 60)) return;
  setGoal(c, 'rest');
}

// ---------- 일하기 ----------

/** 지금 일을 한 걸음 한다. 끝났으면 true */
export function perform(c: Ctx): boolean {
  const { state, u, bot, civ } = c, b = bot.targetId === null ? null : state.buildings.find(x => x.id === bot.targetId) ?? null;
  switch (bot.goal) {
    case 'gather': {
      const n = state.nodes.find(x => x.id === bot.targetId), kind = bot.kind as ResourceKind, full = (u.carry?.amount ?? 0) >= Math.min(carryMax(state, u) - 0.05, bot.tally?.aimFor ?? 99);
      if (u.carry && (full || u.carry.kind !== n?.kind)) { if (!full && u.carry.kind === kind) { const next = findNode(c, kind); if (next && dist(next.pos, u.pos) < 16) { bot.targetId = next.id; return false; } } setGoal(c, 'store'); return false; }
      if (!n || n.amount <= 0 || nodeProblem(state, u, n)) return true;
      // 바로 곁까지 가야 다른 자원을 건드리지 않는다.
      if (!walk(c, n.pos, 1.05)) { if (dist(n.pos, u.pos) > 28) trick(c, 1); return false; }
      if (trick(c, 0) || (state.nodes.filter(x => x.amount > 0 && dist(x.pos, u.pos) < 7).length >= 3 && skillAt(u, 2) !== 'float' && trick(c, 2))) press(c); else work(c);
      return false;
    }
    case 'store': {
      if (!u.carry) return true;
      const s = c.L.stores[u.civId].reduce<Building | null>((m, x) => (!m || gap(x, u.pos) < gap(m, u.pos) ? x : m), null);
      if (!s) return true;
      if (gap(s, u.pos) > 22 && skillAt(u, 2) === 'float' && trick(c, 2)) { press(c); return false; }
      if (walkTo(c, s, 3)) press(c);
      return false;
    }
    case 'build': {
      if (!b || (b.progress >= 1 && b.upgrade === null && b.hp >= b.maxHp - 0.5)) return true;
      if (b.progress < 1 && !canAfford(civ.stock, stageNeeds(b)) && costEntries(stageNeeds(b)).some(([g, n]) => n - civ.stock[g] > 1e-6 && civ.stock[g] < 0.01)) return true; // 자재가 떨어졌으니 다시 마련한다.
      const tasks = tasksOf(b), next = taskFor(tasks, u.pos); // 일감이 끝나면 다음 자리로 옮겨 간다. 자리가 막혔으면 닿은 데서 한다.
      if (next && !next.near && !u.nav?.stuck && !walk(c, tasks[next.index].at, 1.5)) return false;
      if (walkTo(c, b, 1.5)) { if (trick(c, 0)) press(c); else work(c); }
      return false;
    }
    case 'engine': {
      const type = bot.kind as VehicleType, yard = station(c, VEHICLES[type].at);
      if (!yard) return true;
      if (!walkTo(c, yard, 2.5)) return false;
      press(c); c.out.push({ type: 'makeVehicle', unitId: u.id, vehicle: type }); if (baseOf(type) === 'horse') putOff(state, bot, 'remount', 300);
      return true;
    }
    case 'craft': case 'temper': case 'cook': case 'hire': case 'market': {
      const at = station(c, bot.goal === 'cook' ? 'cookfire' : bot.goal === 'hire' ? 'barracks' : bot.goal === 'market' ? 'market' : has(c, 'workshop') ? 'workshop' : 'cookfire');
      if (!at) return true;
      if (!walkTo(c, at, 2.5)) return false;
      press(c);
      if (bot.kind === 'stall') {
        for (const g of wares(c)) c.out.push({ type: 'sell', unitId: u.id, id: g.id!, price: 0 });
        const buy = bargain(c);
        if (buy) c.out.push({ type: 'buyGear', unitId: u.id, ...buy });
        return true;
      }
      if (bot.kind === 'grain') { // 손이 닿는 만큼 한 묶음씩 판다.
        if (civ.stock.food < GRAIN.keep + LOT.food! || (civ.prices.food ?? PRICES.food!) < PRICES.food! * GRAIN.low || !may(c, { type: 'trade', unitId: u.id, good: 'food', buy: false })) return true;
        c.out.push({ type: 'trade', unitId: u.id, good: 'food', buy: false }); return false;
      }
      const id = u.id, kind = bot.kind!, cmd: Command = bot.goal === 'cook' ? { type: 'cook', unitId: id, dish: kind as DishId } : bot.goal === 'hire' ? { type: 'hire', unitId: id, kind: kind as UnitKind } : bot.goal === 'market' ? { type: 'trade', unitId: id, good: kind as Good, buy: true }
        : bot.goal === 'temper' ? { type: 'temper', unitId: id, slot: kind as Slot } : { type: 'craft', unitId: id, item: kind as ItemId, ...(civ.stock.gem > 9 && ITEMS[kind as ItemId]?.tier > 1 && { gem: true }) };
      if (may(c, cmd)) c.out.push(cmd);
      return true;
    }
    case 'refine': {
      const shop = station(c, 'workshop');
      if (!shop) return true;
      if (!walkTo(c, shop, 1.6)) return false;
      if (bot.at === null) { // 맡길 것을 한 번에 줄 세운다.
        bot.at = { ...shop.pos };
        for (const part of bot.kind!.split(',')) { const [good, n] = part.split(':') as [Material, string], lack = Number(n) - (shop.queue.find(q => q.good === good)?.left ?? 0), cmd: Command = { type: 'refine', unitId: u.id, good, count: Math.max(1, Math.min(50, lack)) }; if (lack > 0 && may(c, cmd)) c.out.push(cmd); }
        press(c);
        return false;
      }
      if (!shop.queue.some(q => q.wait > 0 || canAfford(civ.stock, RECIPES[q.good].cost)) && state.time - (bot.markAt ?? 0) > 0.6) return true;
      if (!besideOnly(c, shop)) return false;
      if (trick(c, 1)) press(c); else work(c);
      return false;
    }
    case 'observe': if (!b || (bot.kind === 'rocket' ? rocketProblem(state, u.civId) : bot.kind === 'yard' ? yardProblem(state, u.civId) : starProblem(state, u.civId))) return true; if (walkTo(c, b, 1.5) && besideOnly(c, b)) work(c); return state.time - (bot.markAt ?? 0) > 25;
    case 'visit': return visitStep(c);
    case 'relic': {
      const r = state.relics.find(x => x.id === bot.targetId);
      if (!r || r.found !== null) return true;
      if (walk(c, r.pos, 1.8)) work(c);
      return false;
    }
    case 'warm': {
      if (u.warmth > 75 || (!isNight(state.time) && u.warmth > 30)) return true;
      const fire = nearest(c.L.buildings[u.civId], u.pos, Infinity, x => (x.type === 'cookfire' || x.type === 'hall') && x.progress >= 1);
      if (fire && walkTo(c, fire, 1.8)) press(c);
      return false;
    }
    default: press(c); return state.time - (bot.markAt ?? 0) > 3;
  }
}
/** 건물 곁에서 일한다. 손 닿는 곳에 자원이나 별바라기터가 있으면 손이 그쪽으로 가므로, 아무것도 없는 쪽으로 돌아가 선다. 자리를 잡았으면 true */
function besideOnly(c: Ctx, b: Building): boolean {
  const { state, u } = c;
  const star = b.type === 'observatory' ? null : c.L.buildings[u.civId].find(x => x.type === 'observatory' && x.progress >= 1) ?? null;
  const busy = (b.type !== 'launchpad' && padNear(c.L, u) && !rocketProblem(state, u.civId)) || (b.type !== 'stage' && yardNear(c.L, u) && !yardProblem(state, u.civId));
  if (!nodeNear(state, u) && !(star && starNear(c.L, u)) && !busy) return true;
  // 자리는 건물 둘레의 정해진 곳에서만 고른다. 내가 선 곳을 따라 바뀌면 두 자리를 오가게 된다.
  let best: Vec2 | null = null;
  for (let i = 0; i < 8; i++) {
    const p = standBy(b, i, 1.3);
    if (state.nodes.some(n => n.amount > 0 && dist(n.pos, p) < 3) || state.buildings.some(x => x !== b && gap(x, p) < (x === star ? 2.6 : 0.8))) continue;
    if (!best || dist(p, u.pos) < dist(best, u.pos)) best = p;
  }
  return !best || walk(c, best, 0.5);
}
/** 일하는 직업의 스킬을 쓴다. 썼으면 true */
function trick(c: Ctx, slot: number): boolean {
  const { u } = c;
  if (u.job === 'soldier' || u.act || u.vehicleId !== null || u.stamina < 45 || level(u) < SKILL_LEVEL[slot] || !ready(c, '*skill') || !ready(c, `skill:${slot}`) || !ready(c, `trick:${slot}`)) return false;
  c.out.push({ type: 'skill', unitId: u.id, slot });
  putOff(c.state, c.bot, `trick:${slot}`, 8);
  return true;
}

// ---------- 걸으면서도 하는 일 ----------

const EARLY: TechId[] = ['knap', 'frame', 'cord', 'fire', 'track'], MIDDLE: TechId[] = ['kiln', 'writing', 'mining', 'bronze', 'tame', 'trade', 'wheel'];
/** 싸진 다른 기술이 있어도 건너뛰지 않는 것. 벽돌과 배움터가 있어야 지식이 쌓이고, 나머지는 노리는 승리의 건물을 여는 기술이다. */
const ROOTS: TechId[] = ['kiln', 'writing'], PATH: Record<string, TechId[]> = { culture: ['arts', 'broadcast', 'electric'], science: ['calendar', 'rocketry', 'drilling', 'electric'], land: ['electric'], conquest: ['siegecraft', 'ordnance'] };
const LATE: Record<string, TechId[]> = {
  culture: ['arts', 'ironwork', 'drill', 'gunpowder', 'siegecraft', 'calendar'], science: ['ironwork', 'calendar', 'gunpowder', 'drill', 'siegecraft', 'arts'],
  land: ['ironwork', 'drill', 'siegecraft', 'gunpowder', 'arts', 'calendar'], conquest: ['ironwork', 'siegecraft', 'drill', 'gunpowder', 'arts', 'calendar'],
};
const LATER: Record<string, TechId[]> = {
  culture: ['steam', 'press', 'rail', 'assembly', 'rifling', 'ordnance', 'broadcast', 'electric', 'drilling', 'autofire', 'tracks', 'rocketry'], science: ['steam', 'press', 'assembly', 'rail', 'rifling', 'ordnance', 'rocketry', 'drilling', 'electric', 'autofire', 'tracks', 'broadcast'],
  land: ['rail', 'steam', 'press', 'ordnance', 'rifling', 'assembly', 'electric', 'drilling', 'tracks', 'autofire', 'broadcast', 'rocketry'], conquest: ['ordnance', 'steam', 'rifling', 'press', 'assembly', 'rail', 'drilling', 'tracks', 'autofire', 'electric', 'rocketry', 'broadcast'],
};
/** 1초에 한 번: 배우기, 시대, 정책, 먹기, 갈아입기 */
export function chores(c: Ctx): void {
  const { state, u, civ, bot } = c, send = (cmd: Command) => { if (may(c, cmd)) c.out.push(cmd); };
  pickAim(c); cardChores(c);
  const list = [...EARLY, ...(civ.era >= 1 ? MIDDLE : []), ...(civ.era >= 2 ? LATE[bot.aim ?? 'land'] : []), ...(civ.era >= 3 ? LATER[bot.aim ?? 'land'].filter(t => TECHS[t].era <= civ.era) : [])].filter(t => !knows(civ, t));
  // 이 시대에 꼭 필요한 기술부터. 깨달음을 얻어 싸진 것이 있으면 먼저 배운다.
  const now = list.filter(t => TECHS[t].era === civ.era), left = civ.era < LAST_ERA ? ERAS[civ.era].techs - techsOf(civ, civ.era) : 1, pool = left > 0 && now.length ? now : list;
  // 정복을 노리면 대포와 탱크로 가는 기술은 미루지 않는다.
  const must = [...ROOTS, ...PATH[bot.aim ?? 'land']].find(t => TECHS[t].era <= civ.era && !knows(civ, t));
  const next = must ? must : bot.aim === 'conquest' && civ.era >= 3 ? pool[0] : civ.era < LAST_ERA && left > 0 ? pool.slice(0, left + 1).find(t => civ.insights.includes(t)) ?? pool[0] : pool[0];
  if (next && civ.knowledge >= techCost(civ, next, state.civs)) send({ type: 'learn', civId: civ.id, tech: next });
  // 온누리 잔치는 어디서든 열 수 있다. 하던 공사와 채집을 마칠 때까지 미루지 않는다.
  if (state.difficulty !== 'easy' && civ.culture > 0 && !feastProblem(state, civ.id, cultureGoal(state.time))) send({ type: 'worldFeast', civId: civ.id });
  const { phase } = state.siege, policy: Policy = phase !== 'peace' && mercCount(state, civ.id) ? 'arms' : civ.debt ? 'trade' : civ.era >= 1 && bot.aim === 'science' ? 'study' : 'labour';
  if (policy !== civ.policy && state.time >= civ.policyAt) send({ type: 'setPolicy', civId: civ.id, policy });
  villageOrders(c, send);
  if (u.fed < 55 && state.time - u.foughtAt > 7) { const d = (['feast', 'stew', 'bread', 'roast', 'tea'] as DishId[]).find(x => (u.dishes[x] ?? 0) > 0 && ready(c, `eat:${x}`)); if (d) send({ type: 'eat', unitId: u.id, dish: d }); }
  // 장터가 생기면 헌것을 녹이지 않고 모아 두었다가 내놓는다.
  if (has(c, 'market') !== !!u.keepOld) send({ type: 'keepOld', unitId: u.id, on: has(c, 'market') });
  if (u.act || !ready(c, '*equip')) return;
  // 총은 총알이 넉넉할 때 들고, 다 떨어지면 다른 무기로 바꾼다.
  const spare = wornAt(u, 'spare'), hand = u.gear.weapon, fit = (g: Gear) => ITEMS[g.item].weapon !== 'gun' || u.ammo >= 10, dry = !!hand && ITEMS[hand.item].weapon === 'gun' && u.ammo <= 0 && roundsOf(u) <= 0;
  if (spare && fit(spare) && (dry || gearWorth(spare) > (hand ? gearWorth(hand) : 0))) { send({ type: 'swapArms', unitId: u.id }); return; }
  if (!u.bag.length || changeWait(state, u) > 0) return;
  const better = u.bag.findIndex(g => { const old = wornAt(u, botSpot(u, g)); return fit(g) && (!old || (dry && old === hand) || gearWorth(g) > gearWorth(old)); });
  if (better >= 0) send({ type: 'equip', unitId: u.id, index: better, slot: botSpot(u, u.bag[better]) });
  else if (u.bag.length > 8) { const old = outdatedIn(u)[0]; send(old ? { type: 'melt', unitId: u.id, ids: [old.id!] } : { type: 'discard', unitId: u.id, index: 0 }); }
}
/** 상대 AI는 좋은 무기를 곧바로 손에 든다. */
const botSpot = (u: Unit, g: Gear): WearSlot => (ITEMS[g.item].slot === 'weapon' ? 'weapon' : spotFor(u, g));
/** 주민에게 내리는 명령 둘. 정복을 노리면 무기를 든 주민을 데리고 나선다. */
function villageOrders(c: Ctx, send: (cmd: Command) => void): void {
  const { state, u, civ, bot } = c, folk = civ.folk;
  if (!folk) return;
  const war: FolkWar = bot.aim === 'conquest' && state.difficulty !== 'easy' && state.siege.round >= 2 ? 'follow' : 'guard';
  if (war !== folk.war) send(war === 'follow' ? { type: 'folkWar', civId: civ.id, war, leadId: u.id } : { type: 'folkWar', civId: civ.id, war });
  if (!ready(c, 'folk')) return;
  const works = c.L.buildings[civ.id].filter(b => needsHands(state, b)).length, work: FolkWork = Math.min(civ.stock.wood, civ.stock.stone) < 60 ? 'gather' : works > 2 ? 'build' : 'even';
  if (work !== folk.work) { putOff(state, bot, 'folk', 45); send({ type: 'folkWork', civId: civ.id, work }); }
}
/** 돌터부터 노릴 승리를 정하고, 형편이 바뀌면 고친다. */
function pickAim(c: Ctx): void {
  const { state, civ, bot } = c;
  if (civ.era < 1 || !ready(c, 'aim')) return;
  putOff(state, bot, 'aim', 120);
  if (!bot.aim) { const r = random(state), list = state.difficulty === 'easy' ? (['land', 'culture', 'land'] as const) : (['science', 'culture', 'land', 'conquest'] as const).filter(a => !state.units.some(x => x.bot?.aim === a && x.civId !== civ.id)); // 저마다 다른 승리를 노린다.
    bot.aim = list[Math.floor(r * list.length)]; }
  // 땅이 거의 다 찼고 노리던 승리보다 앞서 있을 때만 터전으로 바꾼다.
  const near = (k: VictoryKind): number => victories(state, civ.id).find(v => v.kind === k)?.share ?? 0;
  if (near('land') >= 0.7 && near('land') > near(bot.aim)) bot.aim = 'land';
  // 이미 걸작이나 별바라기터를 세웠으면 바꾸지 않는다.
  if (has(c, 'launchpad')) bot.aim = 'science'; else if (has(c, 'wonder')) bot.aim = 'culture'; else if (has(c, 'observatory')) bot.aim = 'science';
}
