import { MATCH_SECONDS, SIEGE } from './config';
import type { GameState, Siege } from './types';
import { pushEvent } from './util';

export const firstSiege = (): Siege => ({ phase: 'peace', until: SIEGE.starts[0] - SIEGE.warning, round: 0 });
/** 건물은 공방전이 벌어지는 동안에만 피해를 입는다. */
export const canHurtBuildings = (state: GameState): boolean => state.siege.phase === 'active';

export function stepSiege(state: GameState): void {
  const s = state.siege;
  if (state.time < s.until) return;
  if (s.phase === 'peace') {
    if (s.round >= SIEGE.starts.length) return;
    state.siege = { phase: 'warning', until: SIEGE.starts[s.round], round: s.round + 1 };
    pushEvent(state, '1분 뒤 공방전이 시작됩니다. 병사를 모으고 건물을 고치세요.', null, undefined, 'siege');
  } else if (s.phase === 'warning') {
    state.siege = { phase: 'active', until: s.until + SIEGE.length, round: s.round };
    pushEvent(state, `${s.round}번째 공방전이 시작됐습니다. 이제 건물도 무너집니다.`, null, undefined, 'siege');
  } else {
    const next = SIEGE.starts[s.round];
    state.siege = { phase: 'peace', until: next === undefined ? MATCH_SECONDS : next - SIEGE.warning, round: s.round };
    // 평화 때는 건물을 부술 수 없으므로 공격하던 병사를 불러들인다.
    for (const q of state.squads) if (q.order.type === 'attack') q.order = { type: 'auto' };
    pushEvent(state, '공방전이 끝났습니다. 병사들이 돌아옵니다.', null, undefined, 'siege');
  }
}
