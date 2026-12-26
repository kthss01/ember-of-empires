import { count, may, press, putOff, ready, walk, work, type Ctx } from './bot-body';
import { findNode, setGoal } from './bot-plan';
import { HAMLET, TRADER } from './config';
import { costEntries } from './goods';
import { landOf } from './land';
import { carryMax } from './stats';
import type { Good, Vec2 } from './types';
import { dist, length } from './util';
import { favorDone, swapProblem } from './visit';
import { campReach } from './bot-fight';

// 상인과 이웃 마을에 들르기. 바꿀 것이 넉넉하고 다녀올 때가 있을 때만 간다. 사람과 같은 명령만 쓴다.

/** 바꾸고도 남겨 둘 양, 공방전까지 남아 있어야 하는 초, 나서는 거리(m), 가는 시간을 빼고 부탁 하나에 쓰는 가장 긴 시간(초). 마을은 대각선 끝(294m)에서도 간다.
 * 나르는 부탁은 EVERY초에 한 번만 받는다. 부탁마다 나서면 시대가 몇 분씩 늦어진다.
 * 한 곳에 나선 뒤 TOUR초는 다른 곳에 가지 않는다. 연달아 돌면 자원이 모자란데 빈손으로 2분을 보낸다. */
const KEEP = 60, SPARE = 120, FAR = 160, TOWN = 330, LONG = 150, EVERY = 600, TOUR = 120;
const RUN = 5; // 1초에 가는 거리를 낮게 어림한 값

const swaps = (c: Ctx): number[] => (c.state.trader?.visit?.offers ?? []).flatMap((o, i) => (o.used[c.civ.id] < TRADER.times && costEntries(o.pay).every(([g, n]) => c.civ.stock[g] >= n + KEEP) ? [i] : []));

/** 살아 있는 야영지를 스치는 길인가 */
const rough = (c: Ctx, a: Vec2, b: Vec2): boolean => c.state.camps.some(x => {
  if (x.cleared) return false;
  const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x.pos.x - a.x) * dx + (x.pos.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return length(a.x + dx * t - x.pos.x, a.z + dz * t - x.pos.z) < campReach(x) + 6;
});
/** at까지 가려면 먼저 들를 곳. 곧은 길이 야영지를 지나면 다른 길목으로 돌아간다. 마을과 대각선에 있으면 맵 가운데의 요새를 지나게 된다. */
export function detour(c: Ctx, at: Vec2): Vec2 {
  const here = c.u.pos;
  if (!rough(c, here, at)) return at;
  let best = at, far = Infinity;
  for (const { at: x } of landOf(c.state).crossings) {
    const d = dist(here, x) + dist(x, at);
    if (d < far && dist(here, x) > 6 && !rough(c, here, x) && !rough(c, x, at)) { far = d; best = x; }
  }
  return best;
}
/** 야영지를 피해 간다. 다 왔으면 true */
const reach = (c: Ctx, at: Vec2, near: number): boolean => { const next = detour(c, at); return next === at ? walk(c, at, near) : (walk(c, next, 3), false); };

/** 들를 곳이 있으면 나선다. */
export function visiting(c: Ctx): boolean {
  const { state, u, civ, bot } = c, { phase, until } = state.siege, v = state.trader?.visit, h = state.hamlet, a = h?.ask;
  if (phase !== 'peace' || until - state.time < SPARE || civ.era < 1 || !ready(c, 'tour')) return false; // 첫 시대는 살림이 먼저다
  if (v && ready(c, 'trader')) {
    const d = dist(v.at, u.pos), there = state.time + d / RUN;
    if (d < FAR && there > v.comeAt - 5 && there < v.leaveAt - 10 && swaps(c).length > 1) { putOff(state, bot, 'trader', 60); putOff(state, bot, 'tour', TOUR); setGoal(c, 'visit', 'trader', null, v.at); return true; }
  }
  if (!h || !a || !ready(c, 'errand') || favorDone(a, civ.id) || dist(h.pos, u.pos) > TOWN || until - state.time < SPARE + dist(h.pos, u.pos) / RUN) return false;
  // 앞선 이웃이거나 따라잡기 어려우면 나르느라 때를 쓰지 않는다.
  const rival = Math.max(0, ...h.bond.filter((_, i) => i !== civ.id));
  if (a.kind === 'camp' ? !a.done[civ.id] : h.bond[civ.id] > rival || h.bond[civ.id] < rival - 2 || (u.carry && u.carry.kind !== a.good)) return false;
  putOff(state, bot, 'errand', 90); putOff(state, bot, 'tour', TOUR); setGoal(c, 'visit', 'hamlet', null, h.pos);
  return true;
}
/** 들른 곳에서 할 일을 한 걸음 한다. 끝났으면 true */
export function visitStep(c: Ctx): boolean {
  const { state, u, bot, civ } = c;
  const over = state.siege.phase !== 'peace' || state.time - (bot.beganAt ?? 0) > LONG + (bot.kind === 'hamlet' ? 60 : 0);
  // 나르는 부탁에 때를 다 썼으면 한동안 쉰다. 길에서 쫓겨 닿지 못한 것은 곧 다시 나선다.
  if (bot.kind === 'hamlet' && state.hamlet?.ask?.kind === 'carry' && (over || favorDone(state.hamlet.ask, civ.id))) putOff(state, bot, 'errand', EVERY);
  if (over) return true;
  if (bot.kind === 'trader') {
    const v = state.trader?.visit;
    if (!v) return true;
    if (!reach(c, v.at, TRADER.near - 2)) return false;
    press(c);
    if (state.time < v.comeAt || !ready(c, 'swapped')) return false;
    const i = swaps(c).find(x => !swapProblem(state, u, x));
    if (i === undefined) return true;
    c.out.push({ type: 'swap', unitId: u.id, offer: i }); putOff(state, bot, 'swapped', 0.8);
    return false;
  }
  const h = state.hamlet, a = h?.ask;
  if (!h || !a || favorDone(a, civ.id)) return true;
  const tell = (): boolean => { if (reach(c, h.pos, HAMLET.near - 3)) { press(c); if (may(c, { type: 'favor', unitId: u.id })) c.out.push({ type: 'favor', unitId: u.id }); } return false; };
  if (a.kind === 'camp') return a.done[civ.id] ? tell() : true;
  const good: Good = a.good!;
  if (u.carry && u.carry.kind !== good) { setGoal(c, 'store'); return false; }
  if (u.carry && u.carry.amount >= Math.min(a.need - a.done[civ.id], carryMax(state, u) - 0.05)) return tell();
  // 마을 둘레의 들판에서 캐어 나른다. 창고에 있는 것은 등짐으로 되가져올 수 없다.
  const old = state.nodes.find(n => n.id === bot.targetId && n.amount > 0), node = old ?? findNode(c, a.good!, h.pos);
  if (!node || dist(node.pos, h.pos) > HAMLET.fields) { if (u.carry) return tell(); count(bot, 'nofield'); return true; }
  bot.targetId = node.id;
  if (reach(c, node.pos, 1.05)) work(c);
  return false;
}
