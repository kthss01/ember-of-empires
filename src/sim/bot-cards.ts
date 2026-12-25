import { count, putOff, ready, type Ctx } from './bot-body';
import { CARDS, MAX_LAYER } from './card-list';
import { activeCards, bodySlots, boardOf, cardSkill, jobSlots, layerOf, mayRefit, nearHall, SIDE, sideOf, suitPull } from './cards';
import { HERO } from './config';
import { level } from './stats';
import type { CardId, Job, Unit } from './types';
import { random } from './util';

// AI가 카드를 고르고 꽂고 부직업을 정한다. 얻는 길과 꽂는 규칙은 사람과 같고, 모두 명령으로 한다.

const JOBS: Job[] = ['gatherer', 'builder', 'crafter', 'soldier'];
/** 노리는 승리마다 더 쓸 일이 많은 직업 */
const FOCUS: Record<string, Partial<Record<Job, number>>> = { conquest: { soldier: 0.3, builder: 0.1 }, science: { crafter: 0.2, gatherer: 0.15 }, culture: { builder: 0.25, gatherer: 0.1 }, land: { builder: 0.2, soldier: 0.1 } };

/** 석 장 가운데 하나의 점수. 많이 하는 일, 겹, 결, 빈 칸을 본다. 쉬움은 결과 겹을 따지지 않는다. */
function score(c: Ctx, id: CardId): number {
  const { u, skill } = c, spec = CARDS[id], best = Math.max(1, ...JOBS.map(j => u.mastery[j])), use = (j: Job) => 0.45 + 0.6 * (u.mastery[j] / best) + (FOCUS[c.bot.aim ?? '']?.[j] ?? 0);
  if (layerOf(u, id) >= MAX_LAYER) return -9;
  let n = [1, 1.15, 1.3][spec.grade] * (spec.job ? use(spec.job) : spec.war ? 0.55 + 0.35 * use('soldier') : 1);
  if (skill.charge) {
    const on = activeCards(u);
    if (on.includes(id)) n += 0.3; else if (!layerOf(u, id)) n += suitPull(on, id) * 0.6;
    if (spec.kind === 'body' && boardOf(u).body.filter(Boolean).length < bodySlots(u) && !layerOf(u, id)) n += 0.35;
    if (spec.kind === 'job' && spec.job && boardOf(u, spec.job).job.filter(Boolean).length < jobSlots(u, spec.job) && !layerOf(u, id)) n += 0.3;
    if (spec.kind === 'skill' && cardSkill(u, spec.slot!) && !layerOf(u, id)) n -= 0.5; // 그 자리는 이미 골라 두었다.
  }
  return n + random(c.state) * (skill.charge ? 0.2 : 0.8);
}
/** 주직업이 자주 바뀌므로 곁에 두면 가장 쓸모 있는 직업을 고른다. */
function partner(u: Unit, aim: string | undefined): Job | null {
  if (level(u) < SIDE.main) return null;
  let best: Job | null = null, most = 0;
  for (const j of JOBS) { const n = j === u.job || level(u, j) < SIDE.side ? 0 : level(u, j) + (FOCUS[aim ?? '']?.[j] ?? 0) * 4 + (j === 'soldier' ? 0.5 : 0); if (n > most) { most = n; best = j; } }
  return best;
}
/** 1초에 한 번. 싸우지 않을 때 밀린 것을 고르고, 불 곁에 들르면 판을 다시 맞춘다. */
export function cardChores(c: Ctx): void {
  const { state, u, bot } = c, b = u.cards;
  if (!b || state.time - u.foughtAt < HERO.calm + 0.5) return;
  const offer = b.offers[0];
  if (offer && ready(c, 'offer')) {
    // 사람처럼 잠깐 들여다보고 고른다.
    putOff(state, bot, 'offer', 2);
    let best = 0, most = -Infinity;
    offer.cards.forEach((id, i) => { const n = score(c, id); if (n > most) { most = n; best = i; } });
    c.out.push(most < 0 ? { type: 'card', unitId: u.id, act: 'gold' } : { type: 'card', unitId: u.id, act: 'pick', index: best });
    count(bot, 'cards'); putOff(state, bot, 'fit', 1);
    return;
  }
  if (!ready(c, 'fit')) return;
  putOff(state, bot, 'fit', mayRefit(state, u) ? 45 : 15);
  if (Object.keys(b.own).length) c.out.push({ type: 'card', unitId: u.id, act: 'auto' });
  if (nearHall(state, u)) { const side = partner(u, bot.aim); if (side && side !== sideOf(u)) c.out.push({ type: 'sideJob', unitId: u.id, job: side }); }
}
/** 부직업이면 들에서도 바꾼다. 바꿨으면 true */
export function swapTo(c: Ctx, job: Job): boolean {
  const { state, u } = c;
  if (sideOf(u) !== job || state.time < u.cards!.swapAt || state.time - u.foughtAt < HERO.calm) return false;
  c.out.push({ type: 'swapJob', unitId: u.id });
  return true;
}
