import { FOLK_WARS, FOLK_WORKS } from '../sim/config';
import { folkOf } from '../sim/folk';
import { isMilitia } from '../sim/merc';
import type { Command, FolkWar, FolkWork, GameState, Unit } from '../sim/types';

// 주민에게 내리는 명령. 평소에는 할 일 셋, 종이 울리면 전쟁 때의 셋만 보여 준다.

const WORKS = Object.keys(FOLK_WORKS) as FolkWork[], WARS = Object.keys(FOLK_WARS) as FolkWar[];
/** 종이 울린 뒤부터 공방전이 끝날 때까지 */
export const folkAtWar = (state: GameState): boolean => state.siege.phase !== 'peace';

export interface FolkChoice { id: FolkWork | FolkWar; name: string; desc: string; on: boolean; cmd: Command }
/** 지금 고를 수 있는 명령 셋. 주민이 없는 판이면 빈 목록 */
export function folkChoices(state: GameState, hero: Unit): FolkChoice[] {
  const civId = hero.civId, folk = state.civs[civId].folk;
  if (!folk) return [];
  if (!folkAtWar(state)) return WORKS.map(work => ({ id: work, ...FOLK_WORKS[work], on: folk.work === work, cmd: { type: 'folkWork', civId, work } }));
  // 다른 사람을 따라가는 중이면 '따라오기'를 눌러 나에게 부를 수 있다.
  return WARS.map(war => ({ id: war, ...FOLK_WARS[war], on: folk.war === war && (war !== 'follow' || folk.leadId === hero.id), cmd: war === 'follow' ? { type: 'folkWar', civId, war, leadId: hero.id } : { type: 'folkWar', civId, war } }));
}
/** U를 누르면 넘어가는 다음 명령 */
export function nextFolk(state: GameState, hero: Unit): FolkChoice | null {
  const list = folkChoices(state, hero);
  return list.length ? list[(list.findIndex(c => c.on) + 1) % list.length] : null;
}
/** 주민이 지금 무엇을 하는지 한 줄로 */
export function folkDoing(state: GameState, civId: number): string {
  const all = folkOf(state, civId), n = (ok: (u: Unit) => boolean): number => all.filter(ok).length;
  const busy = (u: Unit): boolean => u.target !== null || u.carry !== null, builds = (u: Unit): boolean => u.job === 'builder' && u.carry === null;
  const parts: [string, number][] = folkAtWar(state)
    ? [['무장', n(isMilitia)], ['숨음', n(u => u.inside !== undefined)], ['오는 중', n(u => !isMilitia(u) && u.inside === undefined)]]
    : [['캐기', n(u => !builds(u) && busy(u))], ['짓기', n(u => builds(u) && busy(u))], ['쉬기', n(u => !busy(u))]];
  return parts.filter(p => p[1] > 0).map(p => `${p[0]} ${p[1]}`).join(', ') || '돌아올 때까지 기다립니다';
}
/** 종이 울릴 때 주민이 무엇을 할지 알린다. */
export function bellText(state: GameState, civId: number): string {
  const folk = state.civs[civId].folk;
  if (!folk || !folkOf(state, civId).length) return '장비와 물약을 챙기고 성벽을 살피세요';
  const plan: Record<FolkWar, string> = { guard: '주민이 무기를 들고 화톳마루를 지킵니다', follow: '주민이 무기를 들고 따라나섭니다', hide: '주민이 집으로 들어가 숨습니다' };
  return `${plan[folk.war]}. <kbd>U</kbd> 바꾸기`;
}
