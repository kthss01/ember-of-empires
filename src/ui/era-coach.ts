import { ERA_NAMES, ERAS } from '../sim/config';
import { studyRate } from '../sim/era';
import { costEntries, GOOD_NAMES, MATERIALS } from '../sim/goods';
import { knows, techCost, TECH_IDS, TECHS, techsOf } from '../sim/techs';
import type { Civ, Era, GameState, Good, TechId } from '../sim/types';
import { clock } from './dom';
import { eraCost, lacks, nextEra, type Lack } from './flow';
import { goodIcon } from './icons';
import { josa } from './read';

// 다음 시대로 가려면 무엇이 남았는지 세고, 알맞은 때에 한 번씩 귀띔한다. 상태를 바꾸지 않는다.

export interface EraTodo {
  next: Era;
  /** 이 시대에서 배워야 할 기술 수와 배운 수 */
  need: number; got: number;
  /** 아직 모자란 자재 */
  goods: Lack[];
  ready: boolean;
  /** 기술과 자재를 합쳐 얼마나 왔나 (0~1) */
  part: number;
  /** 이 시대에서 가장 싸게 배울 수 있는 기술과, 지식이 모일 때까지의 초 */
  learn: { id: TechId; price: number; wait: number } | null;
}
export function eraTodo(state: GameState, civ: Civ): EraTodo | null {
  const next = nextEra(civ);
  if (next === null) return null;
  const need = ERAS[civ.era].techs, got = Math.min(need, techsOf(civ, civ.era)), cost = eraCost(state, civ), goods = lacks(civ, cost), parts = [got / need, ...costEntries(cost).map(([g, n]) => Math.min(1, civ.stock[g] / n))];
  return { next, need, got, goods, ready: got >= need && !goods.length, part: parts.reduce((a, b) => a + b, 0) / parts.length, learn: got < need ? cheapest(state, civ) : null };
}
function cheapest(state: GameState, civ: Civ): EraTodo['learn'] {
  let best: EraTodo['learn'] = null;
  for (const id of TECH_IDS) if (TECHS[id].era === civ.era && !knows(civ, id)) { const price = techCost(civ, id, state.civs); if (!best || price < best.price) best = { id, price, wait: waitFor(state, civ, price) }; }
  return best;
}
/** 이만큼의 지식이 모일 때까지의 초 */
export const waitFor = (state: GameState, civ: Civ, price: number): number => Math.max(0, price - civ.knowledge) / Math.max(0.01, studyRate(state, civ));

/** 시대 표시 아래 한 줄: 남은 기술 수와 모자란 자재 */
export function todoLine(t: EraTodo): string {
  if (t.ready) return `<b class="open"><kbd>T</kbd> 눌러 '${ERA_NAMES[t.next]}' 시대 열기</b>`;
  const left = t.need - t.got;
  return `<span>'${ERA_NAMES[t.next]}'까지</span>${left ? `<b>기술 ${left}개</b>` : ''}${t.goods.map(g => `<b title="${g.name}" aria-label="${g.name} ${g.left}">${goodIcon(g.good)}${g.left}</b>`).join('')}`;
}

const made = (g: Good): boolean => (MATERIALS as Good[]).includes(g);
/** 지금 무엇을 하면 되는지 한마디 */
export function nextStep(state: GameState, civ: Civ, t: EraTodo): string {
  if (t.ready) return `<kbd>T</kbd>로 기술 창을 열고 <kbd>Enter</kbd>를 누르면 '${ERA_NAMES[t.next]}' 시대가 열립니다`;
  if (t.learn) {
    const name = TECHS[t.learn.id].name;
    if (!t.learn.wait) return `지식이 모였습니다. <kbd>T</kbd>에서 ${josa(name, '을를')} 배우세요`;
    if (knows(civ, 'writing') && !state.buildings.some(b => b.civId === civ.id && b.type === 'academy')) return '배움터를 지으면 지식이 빨리 모입니다';
    return civ.insights.includes(t.learn.id) ? `${clock(t.learn.wait)} 뒤면 ${josa(name, '을를')} 배울 지식이 모입니다` : `'${name}' 기술은 깨달음을 얻으면 싸집니다: ${TECHS[t.learn.id].hint}`;
  }
  const g = t.goods[0];
  return `${josa(GOOD_NAMES[g.good], '이가')} ${g.left} 모자랍니다. ${made(g.good) ? '벼림터에서 만드세요' : g.good === 'gold' ? '땅을 넓히거나 장터에서 팔면 모입니다' : '캐서 모으세요'}`;
}

/** 시대마다 이만큼(초) 지나도 다음 시대를 열지 못하면 늦은 것으로 본다. 설계한 걸음보다 두세 분 늦은 때다. */
const LATE: Record<Era, number> = { 0: 13 * 60, 1: 16 * 60, 2: 17 * 60, 3: 17 * 60, 4: Infinity };
export interface Nudge { kind: 'ready' | 'late'; title: string; text: string }
/** 다음 시대를 열 수 있게 된 때와 늦어지는 때를 시대마다 한 번씩만 알린다. */
export class EraCoach {
  private told = new Set<string>();
  reset(): void { this.told.clear(); }
  /** busy면(싸우는 중, 창을 연 때) 끼어들지 않고 미룬다. */
  update(state: GameState, civ: Civ, busy: boolean): Nudge | null {
    if (busy) return null;
    const t = eraTodo(state, civ), once = (kind: string) => { const key = `${kind}${civ.era}`; return !this.told.has(key) && !!this.told.add(key); };
    if (!t) return null;
    const name = `'${ERA_NAMES[t.next]}' 시대`;
    if (t.ready) return once('ready') ? { kind: 'ready', title: `${name}를 열 수 있습니다`, text: '<kbd>T</kbd>로 기술 창을 열고 <kbd>Enter</kbd>를 누르세요' } : null;
    if (state.time - (civ.eraAt ?? 0) < LATE[civ.era]) return null;
    return once('late') ? { kind: 'late', title: `${name}가 늦어지고 있습니다`, text: nextStep(state, civ, t) } : null;
  }
}
