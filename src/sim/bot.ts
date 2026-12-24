import type { Lookup } from './lookup';
import type { Command, GameState, Unit } from './types';

/**
 * 상대 문명의 캐릭터를 조종한다. 사람과 똑같이 Command만 내보낼 수 있다.
 * NPC 세션이 채운다: 캐기, 짓기, 만들기, 배우기, 시대, 싸우기, 승리 노리기
 */
export function thinkBot(_state: GameState, _L: Lookup, _u: Unit): Command[] { return []; }
