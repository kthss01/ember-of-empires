import { TICK } from '../sim/config';
import type { Command, Difficulty, FactionId, HeroInput } from '../sim/types';
import type { ModeId } from './modes';
import { round } from './pack';
import type { View, ViewPatch } from './view';

/** 서로 다른 판본끼리 붙지 않게 하는 번호. 주고받는 모양이나 규칙의 수치를 바꾸면 올린다. */
export const PROTOCOL = 3;
/** 서버가 규칙 몇 틱마다 한 번 보내는가. 1이면 초당 20번 */
export const SEND_EVERY = 1;
/** 한 틱에 함께 보낼 수 있는 명령의 수 */
export const FRAME_COMMANDS = 4;

/** 누르고 있는 것을 짧게 적은 것: [가는 쪽 x, z, 단추, 노리는 쪽 x, z, 위아래 각도] */
export type Pressed = [number, number, number, number, number, number];
const BUTTONS = ['sprint', 'work', 'attack', 'block', 'aiming', 'stone'] as const;
export const pressed = (h: HeroInput): Pressed => [round(h.dir.x), round(h.dir.z), BUTTONS.reduce((n, k, i) => n | (h[k] ? 1 << i : 0), 0), round(h.aim.x), round(h.aim.z), round(h.pitch)];
export function unpress(p: Pressed): HeroInput {
  const on = (i: number) => (p[2] & (1 << i)) !== 0;
  return { dir: { x: p[0], z: p[1] }, sprint: on(0), work: on(1), attack: on(2), block: on(3), aiming: on(4), aim: { x: p[3], z: p[4] }, pitch: p[5], ...(on(5) && { stone: true }) };
}

/** 내 화면의 한 틱. n은 차례, s는 상대를 얼마나 전의 모습으로 보고 있는가(4분의 1틱) */
export interface Frame { t: 'f'; n: number; i: Pressed; s: number; c?: Command[] }

export type ToServer =
  | Frame
  | { t: 'new'; v: number; name: string; /** 판 도장(server/stamp.mjs). 개발 때는 비어 있다. */ b?: string }
  | { t: 'join'; v: number; name: string; code: string; /** 끊겼던 자리로 돌아가는 열쇠 */ key?: string; b?: string }
  | { t: 'set'; name?: string; faction?: FactionId; ready?: boolean }
  /** 방장만: 놀이, 빈자리를 AI로 채울지, AI의 세기 */
  | { t: 'rule'; mode?: ModeId; fill?: boolean; difficulty?: Difficulty }
  | { t: 'start' } | { t: 'again' } | { t: 'quit' }
  /** 모습이 어긋났으니 처음부터 다시 보내 달라 */
  | { t: 'sync' }
  | { t: 'ping'; at: number };

export interface SeatView { name: string; faction: FactionId; ready: boolean; /** on 들어와 있음, off 끊김, ai 나가서 AI가 맡음 */ state: 'on' | 'off' | 'ai'; host: boolean }
export interface RoomView { code: string; phase: 'lobby' | 'playing' | 'over'; seats: SeatView[]; you: number; mode: ModeId; fill: boolean; difficulty: Difficulty }

export type ToClient =
  | { t: 'room'; room: RoomView; key: string }
  | { t: 'full'; n: number; civId: number; heroId: number; view: View }
  /** n은 서버가 마지막으로 쓴 내 차례 */
  | { t: 'd'; n: number; p: ViewPatch }
  /** 거절당한 명령의 까닭 */
  | { t: 'no'; text: string }
  | { t: 'pong'; at: number }
  | { t: 'bye'; why: string };

export const ticks = (seconds: number): number => Math.round(seconds / TICK);
