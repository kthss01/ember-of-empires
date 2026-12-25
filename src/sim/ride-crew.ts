import { baseOf, facingOf, GUNS, RIDES, ROOF } from './rides';
import type { GameState, Unit, Vec2, Vehicle } from './types';
import { dist } from './util';

// 누가 어디에 앉았는가. rider는 모는 사람이고, crew는 그 뒤의 자리다. 포가 있으면 crew의 0번이 쏘는 자리다.
// 모는 사람이 내리면 남은 사람이 고삐를 이어받는다. 그래서 rider가 null이면 빈 탈것이다.

export const vehicleOf = (state: Pick<GameState, 'vehicles'>, u: Unit): Vehicle | null => (u.vehicleId === null ? null : state.vehicles.find(v => v.id === u.vehicleId) ?? null);
/** 탄 사람의 아이디. 모는 사람이 먼저다. */
export const aboard = (v: Vehicle): number[] => [v.rider, ...(v.crew ?? [])].filter((x): x is number => x !== null);
/** 포를 맡은 사람. 따로 앉은 사람이 없으면 모는 사람이 함께 한다. */
export const gunnerOf = (v: Vehicle): number | null => (GUNS[v.type] ? v.crew?.[0] ?? v.rider : null);
/** 혼자서 몰며 쏘는가 */
export const alone = (v: Vehicle): boolean => RIDES[v.type].seats > 0 && (v.crew?.[0] ?? null) === null;
export const towedBy = (state: Pick<GameState, 'vehicles'>, v: Vehicle): Vehicle | null => state.vehicles.find(x => x.tow === v.id) ?? null;

/** 앉을 수 있는 자리. 0은 모는 자리, 그다음은 crew의 차례에 1을 더한 것, 없으면 -1 */
export function freeSeat(v: Vehicle): number {
  if (v.rider === null) return 0;
  for (let i = 0; i < RIDES[v.type].seats; i++) if ((v.crew?.[i] ?? null) === null) return i + 1;
  return -1;
}
export function sit(v: Vehicle, u: Unit, seat: number): void {
  if (seat === 0) v.rider = u.id;
  else (v.crew ??= Array.from({ length: RIDES[v.type].seats }, () => null))[seat - 1] = u.id;
  u.vehicleId = v.id;
}
/** 자리를 비운다. 모는 자리가 비면 다음 사람이 이어받는다. */
export function vacate(v: Vehicle, id: number): void {
  const at = v.crew?.indexOf(id) ?? -1;
  if (at >= 0) v.crew![at] = null;
  if (v.rider === id) {
    v.rider = null;
    const next = v.crew?.findIndex(x => x !== null) ?? -1;
    if (next >= 0) { v.rider = v.crew![next]; v.crew![next] = null; }
  }
  if (v.crew?.every(x => x === null)) delete v.crew;
}
/** 모는 자리와 그다음 자리를 맞바꾼다. */
export function swapSeats(v: Vehicle, u: Unit): string | null {
  const mate = v.crew?.[0] ?? null;
  if (!RIDES[v.type].seats) return '자리가 하나뿐입니다';
  if (v.rider === u.id) { if (mate === null) return '자리를 바꿀 사람이 없습니다'; v.crew![0] = u.id; v.rider = mate; return null; }
  if (mate === u.id) { v.crew![0] = v.rider; v.rider = u.id; return null; }
  if (mate !== null) return '앞자리에 다른 사람이 있습니다';
  vacate(v, u.id); sit(v, u, 1);
  return null;
}
/** 용병이 앉을 자리. 포와 총을 맡는 자리는 사람 몫으로 비워 둔다. 없으면 -1 */
export function mateSeat(v: Vehicle): number {
  if (v.rider === null) return -1;
  for (let i = GUNS[v.type] ? 1 : 0; i < RIDES[v.type].seats; i++) if ((v.crew?.[i] ?? null) === null) return i + 1;
  return -1;
}
/** 모는 사람 말고 함께 탄 수 */
export const mates = (v: Vehicle): number => v.crew?.reduce<number>((n, x) => n + (x === null ? 0 : 1), 0) ?? 0;
/** 모는 사람이 아닌 탄 사람. 겨누어 때린 것은 탈것의 몸을 대표하는 모는 사람에게 먼저 닿는다. */
export const seated = (state: Pick<GameState, 'vehicles'>, u: Unit): boolean => u.vehicleId !== null && vehicleOf(state, u)?.rider !== u.id;
/** 밖이 트인 자리에 앉아 제 활과 총을 쓸 수 있는가. 전차를 혼자 모는 사람은 고삐를 허리에 감고 쏜다. */
export function openSeat(state: Pick<GameState, 'vehicles'>, u: Unit): boolean { const v = vehicleOf(state, u); return !!v && !!RIDES[v.type].open && (v.rider !== u.id || (v.type === 'chariot' && alone(v))); }
/** 우리 편이 몰고 있는 싸움 탈것과 끄는 차. 말과 전차는 스스로 달아나므로 뺀다. */
export const escorted = (state: Pick<GameState, 'vehicles'>, civId: number, at: Vec2, range: number): Vehicle | null => {
  let best: Vehicle | null = null, bestD = range;
  for (const v of state.vehicles) if (v.rider !== null && v.civId === civId && baseOf(v.type) !== 'horse') { const d = dist(v.pos, at); if (d < bestD) { bestD = d; best = v; } }
  return best;
};
/** 우리 거북 충차의 지붕 아래나 뒤에 선 사람이 날아온 것에 받는 피해의 배율. 앞으로 나서면 가려 주지 않는다. */
export function roofOver(state: Pick<GameState, 'vehicles' | 'time'>, u: Unit): number {
  for (const v of state.vehicles) if (v.type === 'tortoise' && v.civId === u.civId && (v.readyAt === undefined || state.time >= v.readyAt) && dist(v.pos, u.pos) < ROOF.near && facingOf(v, u.pos) < 0.5) return 1 - ROOF.cut;
  return 1;
}
/** 쇠 안에 들어앉아 따로 맞지 않는 사람. 날아온 것은 모는 사람이 대표로 맞고, 그것은 모두 탈것이 받는다. */
export function sheltered(state: Pick<GameState, 'vehicles'>, u: Unit): boolean {
  if (u.vehicleId === null) return false;
  const v = vehicleOf(state, u);
  return !!v && v.rider !== u.id && RIDES[v.type].cover[1] >= 1;
}
