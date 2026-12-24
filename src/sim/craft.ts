import type { Lookup } from './lookup';
import type { Command, GameState, Unit } from './types';

/** 가공, 장비 제작과 등급, 벼리기, 장착, 장터, 요리. 살림 세션이 채운다. 다루지 않는 명령이면 undefined */
export function craftCommand(_state: GameState, _u: Unit, cmd: Command): string | null | undefined {
  switch (cmd.type) {
    case 'craft': case 'temper': case 'refine': case 'equip': case 'discard': case 'trade': case 'cook': case 'eat': return '아직 준비 중입니다';
    default: return undefined;
  }
}
/** 벼림터의 가공 줄, 밭과 채굴장의 생산 (1초에 한 번) */
export function stepCraft(_state: GameState, _L: Lookup): void {}
