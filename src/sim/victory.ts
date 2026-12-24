import { MATCH_SECONDS, TERRITORY_WIN } from './config';
import { civName } from './combat';
import { tileShare } from './territory';
import type { GameState } from './types';
import { pushEvent } from './util';

export type VictoryKind = 'conquest' | 'land' | 'culture' | 'science';
export interface VictoryView { kind: VictoryKind; name: string; share: number; need: string }
/** 화면에 보일 승리 네 가지의 진행도. 살림 세션이 문화와 과학을 채운다. */
export function victories(state: GameState, civId: number): VictoryView[] {
  return [
    { kind: 'conquest', name: '정복', share: 0, need: '상대의 화톳마루를 무너뜨리기' },
    { kind: 'land', name: '터전', share: Math.min(1, tileShare(state, civId) / TERRITORY_WIN), need: `땅의 ${Math.round(TERRITORY_WIN * 100)}% 차지하기` },
    { kind: 'culture', name: '문화', share: 0, need: '천년화톳대를 세우고 문화를 가득 쌓기' },
    { kind: 'science', name: '과학', share: 0, need: '별바라기터에서 별을 모두 읽기' },
  ];
}
export function checkWinner(state: GameState, second: boolean): void {
  if (state.mode === 'duel') return;
  const alive = state.civs.filter(c => !c.wild && state.buildings.some(b => b.civId === c.id && b.type === 'hall'));
  const win = (id: number, why: string) => { state.winner = id; state.winReason = why; pushEvent(state, `${civName(state, id)}의 승리`, null, undefined, 'victory', id); };
  if (alive.length === 1) return win(alive[0].id, '마지막까지 불씨를 지켰습니다');
  if (second) for (const c of alive) if (tileShare(state, c.id) >= TERRITORY_WIN) return win(c.id, '대지 대부분을 터전으로 삼았습니다');
  if (state.time >= MATCH_SECONDS) {
    const best = [...alive].sort((a, b) => tileShare(state, b.id) - tileShare(state, a.id))[0];
    if (best) win(best.id, '시간이 끝났을 때 가장 넓은 터전을 가졌습니다');
  }
}
