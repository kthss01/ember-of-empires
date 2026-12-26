import './visit.css';
import { FACTIONS, HAMLET, TRADER } from '../sim/config';
import { costEntries, GOOD_NAMES } from '../sim/goods';
import type { Cost, GameState, Unit } from '../sim/types';
import { dist } from '../sim/util';
import { askText, favorDone, favorProblem, swapProblem, traderHere } from '../sim/visit';
import { STARTS } from '../sim/world';
import type { Tools } from './cards-window';
import { clock } from './dom';
import { goodIcon, uiIcon } from './icons';
import { josa } from './read';

export type VisitKind = 'trader' | 'hamlet';
/** 곁에 있는 상인이나 마을 */
export function visitNear(state: GameState, h: Unit): VisitKind | null {
  const v = traderHere(state);
  return v && dist(v.at, h.pos) <= TRADER.near ? 'trader' : state.hamlet && dist(state.hamlet.pos, h.pos) <= HAMLET.near ? 'hamlet' : null;
}
/** 곁에서 F로 할 일 */
export function visitText(state: GameState, h: Unit, kind: VisitKind): string {
  if (kind === 'trader') return '떠돌이 상인과 바꾸기';
  const a = state.hamlet!.ask;
  return favorProblem(state, h) !== null ? '이웃 마을 살펴보기' : a!.kind === 'carry' ? `${josa(GOOD_NAMES[a!.good!], '을를')} 마을에 건네기` : '야영지를 비웠다고 알리기';
}
export const visitTitle = (kind: VisitKind): string => (kind === 'trader' ? '떠돌이 상인' : '이웃 마을');

const goods = (c: Cost, have?: Record<string, number>): string => costEntries(c).map(([g, n]) => `<span class="${have && have[g] < n ? 'short' : ''}">${goodIcon(g)}<span>${GOOD_NAMES[g]}</span> <b>${n}</b></span>`).join('');

export function visitHtml(state: GameState, h: Unit, kind: VisitKind, t: Tools): string {
  const civ = state.civs[h.civId];
  if (kind === 'trader') {
    const v = traderHere(state)!;
    return `<div class="row"><p><b>${clock(v.leaveAt - state.time)}</b> 뒤에 떠납니다</p><p class="dim">장터처럼 손해 보지 않고 제값에 바꿉니다. 문명마다 한 가지를 ${TRADER.times}번까지 바꿔 줍니다.</p></div><div class="swaps">${v.offers.map((o, i) => {
      const why = swapProblem(state, h, i), left = TRADER.times - o.used[h.civId];
      return t.btn(`<span class="cost">${goods(o.pay, civ.stock)}</span>${uiIcon('swap')}<span class="cost">${goods(o.get)}</span><small>${left ? `${left}번 남음` : '다 바꿨습니다'}</small>`, () => t.send({ type: 'swap', unitId: h.id, offer: i }), { cls: 'swap', off: !!why, n: i + 1 });
    }).join('')}</div>`;
  }
  const m = state.hamlet!, a = m.ask, done = a && favorDone(a, h.civId), wait = clock(Math.max(0, m.nextAt - state.time)), calm = state.siege.phase === 'peace';
  const ask = !a ? `<p class="dim">${wait} 뒤에 첫 부탁이 나옵니다.</p>`
    : `<p><b>${askText(a)}</b></p>${done ? '<p class="good">들어줬습니다.</p>' : a.kind === 'carry' ? `<p>${Math.floor(a.done[h.civId])}/${a.need} 건넸습니다. 창고의 것은 안 되고, 캐서 지고 온 것만 받습니다.${dist(STARTS[h.civId], m.pos) > HAMLET.far ? ` 먼 길이라 ${HAMLET.ease}은 덜어 줬습니다.` : ''}</p>` : `<p>${a.done[h.civId] ? '야영지를 비웠습니다. 이제 알려 주세요.' : '부탁을 받은 뒤에 비운 야영지만 셉니다.'}</p>`}
      ${done ? '' : t.btn(a.kind === 'carry' ? '진 짐 건네기' : '알려 주기', () => t.send({ type: 'favor', unitId: h.id }), { cls: 'go', off: !!favorProblem(state, h), n: 1 })}
      <p class="dim">${calm ? `다음 부탁은 ${wait} 뒤에 나옵니다.` : '공방전이 끝나면 다음 부탁이 나옵니다.'}</p>`;
  return `<div class="hamlet"><section><h3>부탁</h3><p class="dim">들어주면 금 ${HAMLET.pay}과 정 1을 얻습니다.</p>${ask}</section><section><h3>정</h3>${state.civs.filter(c => !c.wild).map(c => {
    const f = FACTIONS[c.factionId], n = m.bond[c.id];
    return `<div class="bond"><span>${c.id === h.civId ? '우리' : f.name}</span><i>${Array.from({ length: HAMLET.most }, (_, i) => `<u style="${i < n ? `background:${f.color}` : ''}"></u>`).join('')}</i><b>${m.friend === c.id ? '이웃' : ''}</b></div>`;
  }).join('')}<p class="dim">정이 가장 많은 문명이 이웃이 되어 1분마다 금 ${HAMLET.gold}과 용병 자리 ${HAMLET.mercs}개를 얻습니다. 공방전마다 정이 하나씩 줍니다.</p></section></div>`;
}
