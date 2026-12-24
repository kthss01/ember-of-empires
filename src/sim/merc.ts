import type { Command, GameState, Unit } from './types';

/** 용병 고용과 유지비. NPC 세션이 채운다. 다루지 않는 명령이면 undefined */
export function mercCommand(_state: GameState, _u: Unit, cmd: Command): string | null | undefined {
  return cmd.type === 'hire' ? '아직 준비 중입니다' : undefined;
}
/** 유지비 (1초에 한 번). 금이 없으면 떠난다. */
export function stepMercs(_state: GameState): void {}
