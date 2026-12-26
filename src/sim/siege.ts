import { MATCH_SECONDS, SIEGE } from './config';
import type { GameState, Siege } from './types';
import { pushEvent } from './util';

export const firstSiege = (): Siege => ({ phase: 'peace', until: SIEGE.starts[0] - SIEGE.warning, round: 0 });

export function stepSiege(state: GameState): void {
  const s = state.siege;
  if (state.time < s.until) return;
  if (s.phase === 'peace') {
    if (s.round >= SIEGE.starts.length) return;
    state.siege = { phase: 'warning', until: SIEGE.starts[s.round], round: s.round + 1 };
    pushEvent(state, '1분 뒤 공방전이 시작됩니다. 용병을 모으고 건물을 고치세요.', null, undefined, 'siege');
  } else if (s.phase === 'warning') {
    state.siege = { phase: 'active', until: s.until + SIEGE.length, round: s.round, ...(s.called && { called: true }) };
    pushEvent(state, `${s.round}번째 공방전이 시작됐습니다. 이제 건물도 무너집니다.${SIEGE.breach[Math.min(SIEGE.breach.length, s.round) - 1] > 1 ? ' 화톳마루가 전보다 크게 다칩니다.' : ''}`, null, undefined, 'siege');
  } else {
    const next = SIEGE.starts[s.round];
    state.siege = { phase: 'peace', until: next === undefined ? MATCH_SECONDS : Math.max(next - SIEGE.warning, state.time), round: s.round, ...(s.called && { rest: state.time + SIEGE.rest }) };
    // 평화 때는 건물을 부술 수 없으므로 공격하던 용병을 불러들인다.
    for (const q of state.squads) if (q.order.type === 'attack') q.order = { type: 'auto' };
    pushEvent(state, '공방전이 끝났습니다. 용병들이 돌아옵니다.', null, undefined, 'siege');
  }
}
/** 마지막 버티기에 들어가면 상대가 막을 수 있도록 공방전을 연다. 이미 공방전이면 true */
export function callSiege(state: GameState): boolean {
  const s = state.siege;
  if (s.phase !== 'peace') return s.phase === 'active';
  if (state.time < (s.rest ?? 0)) return false;
  const until = state.time + SIEGE.warning, next = SIEGE.starts[s.round];
  // 그 사이에 열릴 공방전이 있으면 하나로 합친다.
  state.siege = { phase: 'warning', until, round: next !== undefined && next < until + SIEGE.length ? s.round + 1 : s.round, called: true };
  pushEvent(state, '한 문명이 승리를 눈앞에 뒀습니다. 곧 공방전이 열립니다.', null, undefined, 'siege');
  return false;
}
