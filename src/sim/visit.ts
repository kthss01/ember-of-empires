import { FACTIONS, HAMLET, TRADER } from './config';
import { note } from './combat';
import { costEntries, costText, GOOD_NAMES, payCost, PRICES } from './goods';
import { landOf, nearOpen } from './land';
import { ownerAt } from './law';
import { canAfford } from './territory';
import type { Command, Cost, Era, Favor, GameState, Good, Hamlet, Offer, ResourceKind, Unit, Vec2 } from './types';
import { dist, pushEvent, random } from './util';
import { STARTS } from './world';

// 평화 때 집을 나설 까닭 둘: 때를 맞춰 모이는 떠돌이 상인과, 아무 때나 들르는 이웃 마을.
// 둘 다 싸우지 않고 다치지 않는다. 값은 모두 config.ts의 TRADER와 HAMLET에 있다.

const players = (state: GameState) => state.civs.filter(c => !c.wild);
const homeOf = (state: GameState, civId: number): Vec2 | null => state.buildings.find(b => b.civId === civId && b.type === 'hall')?.pos ?? null;

// ---------- 떠돌이 상인 ----------

/** 지금 와 있는 상인. 오는 길이거나 없으면 null */
export const traderHere = (state: GameState): NonNullable<NonNullable<GameState['trader']>['visit']> | null => { const v = state.trader?.visit; return v && state.time >= v.comeAt ? v : null; };

/** 세상에 많이 쌓인 것부터 */
const piled = (state: GameState, list: Good[]): Good[] => { const sum = (g: Good) => players(state).reduce((n, c) => n + c.stock[g], 0); return [...list].sort((a, b) => sum(b) - sum(a)); };
/** 시대마다 주는 재료. 가장 뒤처진 문명의 시대를 보므로 누구에게도 앞선 시대의 것이 가지 않는다. */
const MADE: Record<Era, Good> = { 0: 'plank', 1: 'bronze', 2: 'steel', 3: 'parts', 4: 'circuit' };
/** 금 worth어치쯤을 제값에 바꾸는 제안. 내는 쪽은 다섯 개씩 센다. */
function offer(pay: Good, get: Good[]): Offer {
  const out: Cost = {}; let worth = 0;
  for (const g of get) { const n = Math.max(1, Math.round(TRADER.worth / get.length / PRICES[g]!)); out[g] = n; worth += n * PRICES[g]!; }
  return { pay: { [pay]: Math.round(worth / PRICES[pay]! / 5) * 5 }, get: out, used: [] };
}
function offersFor(state: GameState): Offer[] {
  const era = players(state).reduce<Era>((m, c) => (homeOf(state, c.id) && c.era < m ? c.era : m), 4), [most, next] = piled(state, ['wood', 'stone', 'food', 'fiber', 'copper', 'iron']);
  return [offer(most, ['gem']), offer(next, [MADE[era]]), offer(piled(state, ['meat', 'hide'])[0], ['herb', 'cloth'])].map(o => ({ ...o, used: players(state).map(() => 0) }));
}
/** 상인이 설 길목. 주인 없는 다리, 여울, 고개 가운데 여러 번을 더해 모두가 고르게 걷게 되는 곳. 없으면 null */
function meeting(state: GameState): { at: Vec2; walked: number[] } | null {
  const land = landOf(state), civs = players(state), homes = civs.map(c => homeOf(state, c.id)), before = state.trader!.walked;
  let best: { at: Vec2; walked: number[] } | null = null, least = Infinity;
  for (const c of land.crossings) {
    const at = nearOpen(land, { x: c.at.x + c.dir.z * TRADER.aside, z: c.at.z - c.dir.x * TRADER.aside }, 0.8);
    if (ownerAt(state, c.at) !== -1 || ownerAt(state, at) !== -1) continue;
    const walked = homes.map((h, i) => before[i] + (h ? dist(h, at) : 0)), alive = walked.filter((_, i) => homes[i]);
    // 고른 정도가 먼저이고, 같으면 가까운 곳이다.
    const score = Math.max(...alive) - Math.min(...alive) + alive.reduce((a, b) => a + b, 0) / alive.length * 0.05 + random(state) * 0.5;
    if (score < least) { least = score; best = { at, walked }; }
  }
  return best;
}
function stepTrader(state: GameState): void {
  const t = state.trader!, now = state.time, { phase, until } = state.siege, v = t.visit;
  if (phase === 'active') { // 싸움이 나면 자리를 뜨고, 끝난 뒤에 다시 온다.
    if (v) { t.visit = null; pushEvent(state, '공방전을 피해 떠돌이 상인이 떠났습니다', null, v.at); }
    t.nextAt = now + TRADER.after; return;
  }
  if (v) {
    if (now >= v.comeAt && now - 1 < v.comeAt) pushEvent(state, `떠돌이 상인이 왔습니다. ${TRADER.stay / 60}분 동안 머뭅니다`, null, v.at);
    if (now >= v.leaveAt) { t.visit = null; pushEvent(state, '떠돌이 상인이 떠났습니다', null, v.at); }
    return;
  }
  // 공방전 전에 다 머물 수 있을 때만 온다.
  if (t.nextAt < 0 || phase !== 'peace' || now < t.nextAt - TRADER.notice || until - now < TRADER.notice + TRADER.stay) return;
  const spot = meeting(state);
  t.nextAt = -1; // 한 번의 평화에 한 번. 다음 때는 공방전이 정한다.
  if (!spot) return;
  t.walked = spot.walked; t.visit = { at: spot.at, comeAt: now + TRADER.notice, leaveAt: now + TRADER.notice + TRADER.stay, offers: offersFor(state) };
  pushEvent(state, `1분 뒤 떠돌이 상인이 옵니다. 바꿔 주는 것: ${t.visit.offers.map(o => costText(o.get)).join(', ')}`, null, spot.at);
}
/** 이 제안을 지금 받을 수 없는 까닭 */
export function swapProblem(state: GameState, u: Unit, index: number): string | null {
  const v = traderHere(state), o = v?.offers[index];
  if (!v || dist(v.at, u.pos) > TRADER.near) return '떠돌이 상인 가까이에서 바꿀 수 있습니다';
  if (!o) return '상인에게 없는 물건입니다';
  if (o.used[u.civId] >= TRADER.times) return `문명마다 ${TRADER.times}번까지만 바꿔 줍니다`;
  return canAfford(state.civs[u.civId].stock, o.pay) ? null : `모자랍니다: ${costText(o.pay)}`;
}
function swap(state: GameState, u: Unit, index: number): string | null {
  const problem = swapProblem(state, u, index);
  if (problem) return problem;
  const o = traderHere(state)!.offers[index], civ = state.civs[u.civId];
  payCost(civ.stock, o.pay);
  for (const [g, n] of costEntries(o.get)) { civ.stock[g] += n; note(state, { at: u.pos, kind: 'gain', amount: n, by: u.id, to: u.id, good: g }); }
  o.used[u.civId]++; civ.deeds.traded++;
  return null;
}

// ---------- 이웃 마을 ----------

/** 부탁을 한 줄로 */
export const askText = (a: Favor): string => (a.kind === 'carry' ? `${GOOD_NAMES[a.good!]} ${a.need}개 져다 주기` : '야영지 하나 비우고 알리기');
const CARRIED: ResourceKind[] = ['wood', 'stone', 'food', 'fiber'];
/** 정이 가장 많은 문명이 이웃이다. 앞지르는 문명이 나올 때까지 지금 이웃이 그대로다. */
function befriend(state: GameState, h: Hamlet): void {
  const was = h.friend; let now = was !== null && homeOf(state, was) ? was : null;
  h.bond.forEach((b, i) => { if (b > (now === null ? 0 : h.bond[now])) now = i; });
  if (now === was) return;
  h.friend = now;
  if (now !== null) pushEvent(state, `이웃 마을이 ${FACTIONS[state.civs[now].factionId].name}의 이웃이 됐습니다. 1분마다 금 ${HAMLET.gold}, 용병 자리 ${HAMLET.mercs}`, null, h.pos);
}
function stepHamlet(state: GameState): void {
  const h = state.hamlet!, { phase, round } = state.siege;
  if (phase === 'active' && h.round !== round) { h.round = round; h.bond = h.bond.map(b => Math.max(0, b - HAMLET.fade)); befriend(state, h); }
  if (h.friend !== null && !homeOf(state, h.friend)) { h.bond[h.friend] = 0; befriend(state, h); }
  if (phase !== 'peace' || state.time < h.nextAt) return;
  const zero = () => players(state).map(() => 0), near = CARRIED.filter(k => state.nodes.some(n => n.kind === k && n.amount > 0 && dist(n.pos, h.pos) < HAMLET.fields)), pool = near.length ? near : CARRIED;
  h.nextAt = state.time + HAMLET.every;
  h.ask = random(state) < 0.5 && state.camps.some(c => !c.cleared) ? { kind: 'camp', need: 2, done: zero() } : { kind: 'carry', good: pool[Math.floor(random(state) * pool.length)], need: HAMLET.load, done: zero().map((_, i) => (dist(STARTS[i], h.pos) > HAMLET.far ? HAMLET.ease : 0)) };
  pushEvent(state, `이웃 마을의 부탁: ${askText(h.ask)}`, null, h.pos);
}
/** 야영지를 비운 문명을 적어 둔다. 마을에 가서 알려야 끝난다. */
export function campCleared(state: GameState, civId: number): void {
  const a = state.hamlet?.ask;
  if (a?.kind === 'camp' && a.done[civId] === 0) { a.done[civId] = 1; pushEvent(state, '이웃 마을에 야영지를 비웠다고 알려 주세요', civId, state.hamlet!.pos); }
}
export const favorDone = (a: Favor, civId: number): boolean => a.done[civId] >= a.need - 1e-6;
export function favorProblem(state: GameState, u: Unit): string | null {
  const h = state.hamlet, a = h?.ask;
  if (!h || dist(h.pos, u.pos) > HAMLET.near) return '이웃 마을 안에서 할 수 있습니다';
  if (!a) return '아직 부탁이 없습니다';
  if (favorDone(a, u.civId)) return '이미 들어준 부탁입니다. 다음 부탁을 기다려 주세요';
  if (a.kind === 'camp') return a.done[u.civId] ? null : '야영지를 하나 비우고 와야 합니다';
  return u.carry?.kind === a.good ? null : `등짐으로 지고 와야 합니다: ${GOOD_NAMES[a.good!]}`;
}
function favor(state: GameState, u: Unit): string | null {
  const problem = favorProblem(state, u);
  if (problem) return problem;
  const h = state.hamlet!, a = h.ask!, civ = state.civs[u.civId];
  if (a.kind === 'camp') a.done[u.civId] = a.need;
  else {
    const n = Math.min(u.carry!.amount, a.need - a.done[u.civId]);
    a.done[u.civId] += n; u.carry!.amount -= n;
    if (u.carry!.amount < 0.05) u.carry = null;
  }
  if (!favorDone(a, u.civId)) return null;
  civ.stock.gold += HAMLET.pay; h.bond[u.civId] = Math.min(HAMLET.most, h.bond[u.civId] + 1);
  note(state, { at: u.pos, kind: 'gain', amount: HAMLET.pay, by: u.id, to: u.id, good: 'gold' });
  pushEvent(state, `부탁을 들어줬습니다. 금 ${HAMLET.pay}, 정 ${h.bond[u.civId]}`, u.civId, h.pos, 'reward');
  befriend(state, h);
  return null;
}

// ---------- 둘 다 ----------

/** 상인과 마을 (1초에 한 번) */
export function stepVisit(state: GameState): void {
  if (state.trader) stepTrader(state);
  if (state.hamlet) stepHamlet(state);
}
/** 다루지 않는 명령이면 undefined */
export function visitCommand(state: GameState, u: Unit, cmd: Command): string | null | undefined {
  return cmd.type === 'swap' ? swap(state, u, cmd.offer) : cmd.type === 'favor' ? favor(state, u) : undefined;
}
