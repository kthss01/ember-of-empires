import { TICK } from '../src/sim/config';
import { applyCommand, step } from '../src/sim/step';
import type { Command, FactionId, GameState, HeroInput, Unit } from '../src/sim/types';
import { readMessage } from '../src/net/guard';
import { NetGame } from '../src/net/client';
import { Slow, type Bad } from '../src/net/link';
import { same } from '../src/net/pack';
import type { ModeId } from '../src/net/modes';
import type { ToClient, ToServer } from '../src/net/protocol';
import type { View } from '../src/net/view';
import { Room, WAIT, type Wire } from './room';

// 소켓 없이 서버와 화면 여럿을 한자리에서 돌린다. 시계도 가짜라 60분을 빨리 돌릴 수 있고, 같은 씨앗이면 늘 같은 결과가 나온다.

export function dice(seed: number): () => number { let a = seed | 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** 화면 하나와 그 길 */
export class Player {
  net: NetGame | null = null;
  room: Extract<ToClient, { t: 'room' }> | null = null;
  readonly refused: string[] = [];
  bye = '';
  down = 0; up = 0;
  /** 서버가 보낸 마지막 모습. 받은 쪽과 견준다. */
  private readonly toMe: Slow<string>; private readonly toServer: Slow<string>;
  seat = -1;
  readonly wire: Wire;
  constructor(readonly name: string, bad: Bad, random: () => number, private readonly clock: () => number) {
    this.toMe = new Slow(bad, random); this.toServer = new Slow(bad, random);
    this.wire = { send: t => { this.down += t.length; this.toMe.send(this.clock(), t); }, backlog: () => 0, close: () => {} };
  }
  say(m: ToServer): void { const t = JSON.stringify(m); this.up += t.length; this.toServer.send(this.clock(), t); }
  /** 서버에 닿은 말 */
  heard(room: Room): void { for (const t of this.toServer.take(this.clock())) { const m = readMessage(t); if (m) room.receive(this.seat, m); } }
  /** 화면에 닿은 말 */
  listen(): void {
    for (const t of this.toMe.take(this.clock())) {
      const m = JSON.parse(t) as ToClient;
      if (m.t === 'room') this.room = m;
      else if (m.t === 'bye') this.bye = m.why;
      else if (m.t === 'full' && !this.net) this.net = new NetGame(m, x => this.say(x), x => this.refused.push(x));
      else if (m.t === 'full' || m.t === 'd' || m.t === 'no') this.net?.receive(m);
    }
  }
}
export class Trial {
  now = 0;
  readonly room: Room;
  readonly players: Player[] = [];
  private readonly random: () => number;
  constructor(seed: number, factions: FactionId[], bad: Bad, every = 1, rule: { mode?: ModeId; fill?: boolean } = {}, most?: number) {
    this.random = dice(seed);
    let k = 0;
    this.room = new Room('TRIAL', () => `key${k++}`, () => seed, every, most);
    this.room.difficulty = 'normal'; this.room.mode = rule.mode ?? 'versus'; this.room.fill = rule.fill ?? false;
    for (const [i, faction] of factions.entries()) {
      const p = new Player(`사람${i + 1}`, bad, this.random, () => this.now);
      p.seat = this.room.join(p.wire, p.name) as number;
      this.room.receive(p.seat, { t: 'set', faction, ready: true });
      this.players.push(p);
    }
    this.room.receive(0, { t: 'start' });
  }
  /** 규칙의 한 틱만큼 모두 나아간다. drive는 화면마다 무엇을 누를지 정한다. */
  tick(drive?: (p: Player, i: number) => void): void {
    this.now += TICK * 1000;
    for (const [i, p] of this.players.entries()) { p.listen(); if (p.net && this.room.phase === 'playing') { drive?.(p, i); p.net.tick(); } }
    for (const p of this.players) p.heard(this.room);
    this.room.tick();
  }
  unit(i: number): Unit { return this.room.state!.units.find(u => u.id === this.room.seats[i].owner!.unitId)!; }
  /** 서버가 이 사람에게 마지막으로 보낸 모습 */
  sent(i: number): View | null { return this.room.seats[i].last; }
}
export const NONE: HeroInput = { dir: { x: 0, z: 0 }, sprint: false, work: false, attack: false, block: false, aiming: false, aim: { x: 0, z: 0 }, pitch: 0 };
/** AI의 머리를 빌려 사람처럼 누르는 화면. 머리는 서버의 판을 보고 생각하고, 손은 길을 거쳐 보낸다. */
export function borrowed(t: Trial, think: (s: GameState, u: Unit) => Command[]): (p: Player, i: number) => void {
  const heads = t.players.map(() => ({ thinkAt: 0, planAt: 0, goal: '', targetId: null, at: null, restUntil: 0, seenAct: 0, dodgeAt: 0 }) as NonNullable<Unit['bot']>), rngs = t.players.map((_, i) => 1000 + i), navs: Unit['nav'][] = t.players.map(() => null);
  return (p, i) => {
    const u = t.unit(i), s = t.room.state!;
    if (u.bot || u.activity === 'down') return;
    // 생각하는 동안 판에 흔적을 남기지 않는다. 주사위와 길도 제 것을 쓴다.
    const rng = s.rng, nav = u.nav;
    u.bot = heads[i]; s.rng = rngs[i]; u.nav = navs[i];
    const cmds = think(s, u);
    rngs[i] = s.rng; navs[i] = u.nav; u.bot = null; s.rng = rng; u.nav = nav;
    for (const c of cmds) if (c.type === 'heroInput') p.net!.hold(c.input); else p.net!.order(c);
  };
}
/** 두 상태가 저장했을 때도 똑같은가 */
export const alike = (a: unknown, b: unknown): boolean => same(a, b);
/** 어디가 다른지 첫 자리를 찾는다. */
export function differs(a: unknown, b: unknown, at = ''): string {
  if (alike(a, b)) return '';
  if (typeof a === 'object' && a && typeof b === 'object' && b) for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = differs((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${at}.${k}`); if (d) return d; }
  return `${at}: ${JSON.stringify(a)?.slice(0, 80)} / ${JSON.stringify(b)?.slice(0, 80)}`;
}
/** 규칙에 들어간 명령을 적어 두었다가 처음부터 되풀이한다. */
export function record(room: Room): { log: [number, Command][]; first: GameState } {
  const log: [number, Command][] = [], first = structuredClone(room.state!);
  room.tap = cmd => { log.push([room.state!.time, structuredClone(cmd)]); };
  return { log, first };
}
export { applyCommand, step, WAIT };
