import type { Command, GameState, Unit } from './types';

/** 말, 짐수레, 충차, 투석기. 전투 세션이 채운다. 다루지 않는 명령이면 undefined */
export function vehicleCommand(_state: GameState, _u: Unit, cmd: Command): string | null | undefined {
  return cmd.type === 'makeVehicle' || cmd.type === 'ride' ? '아직 준비 중입니다' : undefined;
}
export function stepVehicles(_state: GameState, _dt: number): void {}
