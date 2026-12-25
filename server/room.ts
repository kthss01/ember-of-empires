import { FACTIONS, TICK } from '../src/sim/config';
import { applyCommand, step } from '../src/sim/step';
import type { Bot, Command, Difficulty, FactionId, GameState } from '../src/sim/types';
import { createGame } from '../src/sim/world';
import { readCommand, type Owner, type Read } from '../src/net/guard';
import { MODES, SEATS, type ModeId } from '../src/net/modes';
import { FRAME_COMMANDS, pressed, SEND_EVERY, ticks, unpress, type Pressed, type RoomView, type ToClient } from '../src/net/protocol';
import { REWIND, Rewind } from '../src/net/rewind';
import { diffView, Lens, type View } from '../src/net/view';

/** 사람 하나와 이어진 길. 웹소켓이든 시험용이든 이 모양이면 된다. */
export interface Wire { send(text: string): void; /** 아직 나가지 못하고 쌓인 바이트 */ backlog(): number; close(): void }

/** 끊긴 자리를 AI가 맡기까지, 아무도 없는 방을 치우기까지, 답이 없을 때 손을 놓기까지 (틱) */
export const WAIT = { /** 대기방에서 창을 새로 고쳐도 자리를 지켜 주는 동안 */ seat: ticks(10), ai: ticks(20), empty: ticks(180), idle: ticks(0.5), most: 10, backlog: 96 * 1024 };
/** 사람마다 초당 명령 수의 한도 */
const COMMANDS = 20;

interface Seat {
  name: string; faction: FactionId; ready: boolean; key: string; wire: Wire | null;
  /** 끊기거나 조용해진 뒤 지난 틱 */
  gone: number; left: boolean;
  owner: Owner | null; queue: { n: number; i: Pressed; s: number; c: unknown[] }[]; done: number; quiet: number;
  /** 마지막으로 보낸 모습. 없으면 처음부터 보낸다. */
  last: View | null;
  /** 이번 1초에 더 할 수 있는 명령 */
  credit: number;
  /** 소식이 없어 누르던 것을 이어 간 틱. 늦게 온 차례를 그만큼 합쳐 되갚는다. */
  owed: number;
  /** 처음 모습을 다시 달라고 했는가, 마지막으로 다시 보낸 틱. 처음 모습은 커서 1초에 한 번만 보낸다. */
  again: boolean; full: number;
  /** 최근 1초 동안 가장 적게 남은 차례 */
  low: number;
}
/** 꺼질 때 적어 두는 방 하나. 이름과 자리 열쇠 말고는 사람에 대한 것이 없다. */
export interface SavedRoom { code: string; phase: RoomView['phase']; mode: ModeId; difficulty: Difficulty; fill: boolean; state: GameState | null; seats: Pick<Seat, 'name' | 'faction' | 'ready' | 'key' | 'left' | 'owner' | 'done'>[] }
const newBot = (time: number): Bot => ({ thinkAt: time, planAt: 0, goal: '', targetId: null, at: null, restUntil: 0, seenAct: 0, dodgeAt: 0 });
const names = Object.keys(FACTIONS) as FactionId[];
const STILL: Pressed = [0, 0, 0, 0, 0, 0], ATTACK = pressed({ ...unpress(STILL), attack: true })[2];

/** 방 하나와 그 안의 한 판. 시계도 길도 모르고, 밖에서 틱마다 tick을 부른다. */
export class Room {
  phase: RoomView['phase'] = 'lobby';
  state: GameState | null = null;
  readonly seats: Seat[] = [];
  difficulty: Difficulty = 'easy';
  mode: ModeId = 'versus';
  /** 빈자리를 AI로 채운다. */
  fill = true;
  empty = 0;
  /** 판을 하지 않는 동안 아무도 아무것도 누르지 않은 틱 */
  idle = 0;
  private lens = new Lens();
  private rewind: Rewind | null = null;
  private count = 0;
  /** 시험에서 판을 되풀이해 보려고 규칙에 들어간 명령을 엿듣는 곳 */
  tap: ((cmd: Command) => void) | null = null;

  constructor(readonly code: string, private readonly makeKey: () => string, private readonly makeSeed: () => number, /** 규칙 몇 틱마다 보내는가 */ private readonly every = SEND_EVERY, private readonly most = REWIND) {}

  // ---------- 적어 두기 ----------

  save(): SavedRoom {
    const { code, phase, mode, difficulty, fill, state } = this;
    return { code, phase, mode, difficulty, fill, state, seats: this.seats.map(({ name, faction, ready, key, left, owner, done }) => ({ name, faction, ready, key, left, owner, done })) };
  }
  /** 적어 둔 방. 아무도 이어져 있지 않은 채로 시작하고, 자리 열쇠를 가진 사람이 돌아온다. 돌아오지 않으면 끊긴 때와 똑같이 AI가 맡는다. */
  static load(r: SavedRoom, makeKey: () => string, makeSeed: () => number): Room {
    const to = new Room(r.code, makeKey, makeSeed);
    to.phase = r.phase; to.mode = r.mode; to.difficulty = r.difficulty; to.fill = r.fill; to.state = r.state;
    if (r.state) to.rewind = new Rewind(r.state);
    to.seats.push(...r.seats.map(s => ({ ...s, wire: null, gone: 0, queue: [], quiet: 0, last: null, credit: COMMANDS, owed: 0, low: 9, again: false, full: -99 })));
    return to;
  }

  // ---------- 들어오고 나가기 ----------

  /** 자리 번호. 들어올 수 없으면 까닭 */
  join(wire: Wire, name: string, key?: string): number | string {
    const back = key ? this.seats.findIndex(s => s.key === key && !s.left) : -1;
    if (back >= 0) {
      if (this.phase === 'over') this.reopen();
      const s = this.seats[back];
      if (s.wire && s.wire !== wire) { tell(s.wire, { t: 'bye', why: '다른 창에서 이어서 하고 있습니다' }); s.wire.close(); }
      s.wire = wire; s.last = null; s.queue = []; s.gone = 0; s.quiet = 0; this.wake(s);
      this.announce();
      return back;
    }
    if (this.phase !== 'lobby') return '이미 시작한 방입니다';
    if (this.seats.length >= SEATS) return '방이 가득 찼습니다';
    this.seats.push({ name, faction: MODES[this.mode].shared && this.seats.length ? this.seats[Math.max(0, this.host)].faction : names.find(f => !this.seats.some(s => s.faction === f)) ?? names[0], ready: false, key: this.makeKey(), wire, gone: 0, left: false, owner: null, queue: [], done: 0, quiet: 0, last: null, credit: COMMANDS, owed: 0, low: 9, again: false, full: -99 });
    this.announce();
    return this.seats.length - 1;
  }
  /** 길이 끊겼다. 돌아올 때까지 자리를 맡아 둔다. 대기방에서는 잠깐만 맡는다(tick). */
  drop(wire: Wire): void {
    const s = this.seats.find(x => x.wire === wire);
    if (!s) return;
    s.wire = null; s.queue = []; s.last = null; s.gone = 0; s.ready = false;
    this.announce();
  }
  private quit(s: Seat): void {
    const w = s.wire;
    s.left = true;
    if (this.phase === 'lobby') this.seats.splice(this.seats.indexOf(s), 1); else this.hand(s);
    s.wire = null; s.queue = []; s.last = null;
    if (w) tell(w, { t: 'bye', why: '' });
    this.announce();
  }
  /** 자리를 AI에게 맡긴다. */
  private hand(s: Seat): void { const u = this.state?.units.find(x => x.id === s.owner?.unitId); if (u && !u.bot) { u.bot = newBot(this.state!.time); if (u.hero) u.hero = unpress(STILL); this.rewind?.lag.delete(u.id); this.announce(); } }
  private wake(s: Seat): void { const u = this.state?.units.find(x => x.id === s.owner?.unitId); if (u?.bot) { u.bot = null; u.nav = null; if (u.hero) u.hero = unpress(STILL); } }

  /** 방장은 이어져 있는 맨 앞 사람이다. */
  get host(): number { return this.seats.findIndex(s => s.wire); }
  announce(): void {
    for (const [you, s] of this.seats.entries()) if (s.wire) tell(s.wire, { t: 'room', key: s.key, room: this.show(you) });
  }
  show(you: number): RoomView {
    const host = this.host;
    return { code: this.code, phase: this.phase, you, difficulty: this.difficulty, mode: this.mode, fill: this.fill, seats: this.seats.map((s, i) => ({ name: s.name, faction: s.faction, ready: s.ready, state: s.wire ? 'on' : this.state?.units.find(u => u.id === s.owner?.unitId)?.bot ? 'ai' : 'off', host: i === host })) };
  }

  // ---------- 받은 말 ----------

  receive(you: number, m: Read): void {
    const s = this.seats[you];
    if (!s?.wire) return;
    if (m.t !== 'ping') this.idle = 0;
    const no = (text: string) => tell(s.wire!, { t: 'no', text });
    switch (m.t) {
      case 'f': return this.frame(s, m);
      case 'ping': return tell(s.wire, { t: 'pong', at: m.at });
      case 'sync': s.again = true; return;
      case 'quit': return this.quit(s);
      case 'set':
        if (this.phase !== 'lobby') return;
        if (m.name !== undefined) s.name = m.name;
        if (m.faction && MODES[this.mode].shared) { if (you === this.host) for (const x of this.seats) { x.faction = m.faction; x.ready = false; } } else if (m.faction) { s.faction = m.faction; s.ready = false; }
        if (m.ready !== undefined) s.ready = m.ready;
        return this.announce();
      case 'rule':
        if (this.phase !== 'lobby') return;
        if (you !== this.host) return no('방장만 바꿀 수 있습니다');
        if (m.difficulty) this.difficulty = m.difficulty;
        if (m.fill !== undefined) this.fill = m.fill;
        // 놀이가 바뀌면 문명을 한곳으로 모으거나 다시 흩는다.
        if (m.mode && m.mode !== this.mode) { this.mode = m.mode; for (const [i, x] of this.seats.entries()) x.faction = MODES[m.mode].shared ? s.faction : names[(names.indexOf(s.faction) + i) % names.length]; }
        for (const x of this.seats) x.ready = false;
        return this.announce();
      case 'start': {
        if (this.phase !== 'lobby') return;
        if (you !== this.host) return no('방장만 시작할 수 있습니다');
        if (this.seats.some((x, i) => x.wire && !x.ready && i !== you)) return no('아직 준비하지 않은 사람이 있습니다');
        const problem = this.start();
        return problem ? no(problem) : undefined;
      }
      case 'again': {
        if (this.phase !== 'over') return;
        this.reopen();
        return this.announce();
      }
    }
  }
  /** 끝난 판을 치우고 같은 사람들로 다시 고른다. */
  private reopen(): void {
    this.phase = 'lobby'; this.state = null; this.rewind = null;
    for (let i = this.seats.length - 1; i >= 0; i--) if (this.seats[i].left) this.seats.splice(i, 1);
    for (const x of this.seats) { x.ready = false; x.owner = null; x.last = null; x.queue = []; x.done = 0; x.gone = 0; }
  }
  private frame(s: Seat, m: Extract<Read, { t: 'f' }>): void {
    if (this.phase !== 'playing' || !s.owner) return;
    if (m.n <= (s.queue.at(-1)?.n ?? s.done)) return; // 되돌아간 차례는 버린다.
    s.queue.push(m);
    // 한꺼번에 몰려온 것은 합친다. 빨리 보내도 한 틱에 한 번만 움직이므로 이득이 없다.
    while (s.queue.length > WAIT.most) this.merge(s);
  }
  /** 가장 오래된 두 차례를 하나로 합친다. 누르고 있는 것은 뒤의 것을, 짧게 누른 공격과 명령은 둘 다 남긴다. */
  private merge(s: Seat): void { const [a, b] = s.queue; if (!b) return; b.i[2] |= a.i[2] & ATTACK; b.c = [...a.c, ...b.c].slice(0, FRAME_COMMANDS * 4); s.queue.shift(); }

  // ---------- 판 ----------

  /** 같은 문명을 고른 사람은 한편이 된다. AI의 수와 세기는 놀이(net/modes.ts)가 정한다. 시작할 수 없으면 까닭을 돌려준다. */
  start(): string | null {
    for (let i = this.seats.length - 1; i >= 0; i--) if (!this.seats[i].wire) this.seats.splice(i, 1);
    const plan = MODES[this.mode].plan({ picks: this.seats.map(s => s.faction), fill: this.fill, difficulty: this.difficulty });
    if (typeof plan === 'string') return plan;
    const state = this.state = createGame({ seed: this.makeSeed(), civs: plan.civs, difficulty: plan.difficulty });
    this.lens = new Lens(); this.rewind = new Rewind(state, this.most); this.count = 0;
    for (const [civId, { factionId }] of plan.civs.entries()) {
      const heroes = state.units.filter(u => u.civId === civId && u.kind === 'hero'), seats = this.seats.filter(s => s.faction === factionId);
      seats.forEach((s, i) => { heroes[i].name = s.name; s.owner = { unitId: heroes[i].id, civId, allies: heroes.map(h => h.id) }; s.last = null; s.queue = []; s.done = 0; s.quiet = 0; s.gone = 0; s.full = -99; });
      if (plan.mates[civId]) heroes.slice(seats.length).forEach((h, i) => { h.name = `동료 ${i + 1}`; h.bot = newBot(1 + i * 0.5); });
    }
    this.phase = 'playing';
    this.announce();
    return null;
  }

  tick(): void {
    this.empty = this.seats.some(s => s.wire) ? 0 : this.empty + 1;
    if (this.phase === 'lobby' && this.seats.some(s => !s.wire && ++s.gone > WAIT.seat)) { for (let i = this.seats.length - 1; i >= 0; i--) if (!this.seats[i].wire && this.seats[i].gone > WAIT.seat) this.seats.splice(i, 1); this.announce(); }
    const state = this.state;
    this.idle = this.phase === 'playing' ? 0 : this.idle + 1;
    if (this.phase !== 'playing' || !state) return;
    for (const s of this.seats) if (s.owner) this.play(state, s);
    step(state, TICK, this.rewind!);
    this.rewind!.remember();
    this.count++;
    const over = state.winner !== null;
    if (over || this.count % this.every === 0) this.publish(state);
    if (over) { this.phase = 'over'; this.announce(); }
  }
  private play(state: GameState, s: Seat): void {
    const who = s.owner!, u = state.units.find(x => x.id === who.unitId);
    if (!u) return;
    if (this.count % 20 === 0) s.credit = COMMANDS;
    if (!s.wire || !s.queue.length) {
      s.quiet++; s.low = 0; if (s.owed < WAIT.most) s.owed++;
      // 잠깐 늦으면 누르던 것을 이어 가고, 길어지면 손을 놓고, 더 길어지면 AI가 맡는다.
      if (s.quiet === WAIT.idle && !u.bot) this.apply(state, { type: 'heroInput', unitId: u.id, input: unpress(STILL) });
      if (++s.gone === WAIT.ai && !u.bot) this.hand(s);
      return;
    }
    if (u.bot) { this.wake(s); this.announce(); }
    s.quiet = 0; s.gone = 0;
    // 이어 간 동안의 차례는 이미 움직인 셈이므로 합친다. 그대로 쌓아 두면 한 번 끊길 때마다 그만큼 계속 늦어진다.
    for (; s.owed > 0 && s.queue.length > 2; s.owed--) this.merge(s);
    if (this.count % 20 === 0) { if (s.low > 1) this.merge(s); s.low = 9; s.owed = 0; } // 1초 내내 남아도는 차례가 있었다.
    s.low = Math.min(s.low, s.queue.length);
    const f = s.queue.shift()!;
    s.done = f.n; this.rewind!.lag.set(u.id, f.s / 4);
    for (const raw of f.c) {
      if (s.credit <= 0) { this.no(s, '너무 빨리 누르고 있습니다'); break; }
      s.credit--;
      const cmd = readCommand(raw, who), problem = cmd ? this.apply(state, cmd) : '알 수 없는 명령입니다';
      if (problem) this.no(s, problem);
    }
    this.apply(state, { type: 'heroInput', unitId: u.id, input: unpress(f.i) });
  }
  private no(s: Seat, text: string): void { if (s.wire) tell(s.wire, { t: 'no', text }); }
  private apply(state: GameState, cmd: Command): string | null { this.tap?.(cmd); return applyCommand(state, cmd); }

  private publish(state: GameState): void {
    this.lens.begin(state);
    for (const s of this.seats) {
      if (!s.wire || !s.owner || s.wire.backlog() > WAIT.backlog) continue; // 밀린 사람은 건너뛰고, 다음에 지난번과의 차이를 한꺼번에 보낸다.
      if (s.again && this.count - s.full >= 20) { s.last = null; s.again = false; }
      if (!s.last) s.full = this.count;
      const view = this.lens.look(state, { civId: s.owner.civId, heroId: s.owner.unitId }, s.last);
      if (s.last) tell(s.wire, { t: 'd', n: s.done, p: diffView(s.last, view) });
      else tell(s.wire, { t: 'full', n: s.done, civId: s.owner.civId, heroId: s.owner.unitId, view });
      s.last = view;
    }
  }
}
export const tell = (wire: Wire, m: ToClient): void => wire.send(JSON.stringify(m));
