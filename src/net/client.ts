import { TICK } from '../sim/config';
import { applyCommand } from '../sim/step';
import { gunnerOf } from '../sim/ride-crew';
import type { Command, GameState, HeroInput, Unit, Vec2 } from '../sim/types';
import { Predictor } from './predict';
import { FRAME_COMMANDS, pressed, type Frame, type ToClient, type ToServer } from './protocol';
import { lagTicks } from './rewind';
import { patchView, type View } from './view';

/** 상대를 이만큼(초) 지난 모습으로 보여 준다. 늦게 오는 소식이 있어도 끊기지 않게 하는 여유이고, 길이 들쭉날쭉하면 스스로 늘린다. */
const DELAY = { least: 0.075, most: 0.3 };
/** 어긋난 자리를 이만큼씩 줄이며 바로잡는다. 이보다 멀면 바로 옮긴다(m). */
const HEAL = 0.8, JUMP = 3, /** 자리를 바꾼 뒤에는 더 천천히 */ EASE = 0.88;
const folded = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** 이만큼(틱) 답이 없으면 더 미리 움직이지 않는다. */
const PATIENCE = 40;

/** 자리 x, z와 보는 쪽, 포탑이 보는 쪽 */
type Spot = [number, number, number, number?];

export interface NetStats { /** 아직 답이 오지 않은 내 틱 수 */ pending: number; /** 상대를 보여 주는 늦춤(초) */ delay: number; /** 상대가 지금보다 얼마나 늦게 보이는가(초) */ behind: number; /** 이번에 어긋난 거리(m) */ slip: number; bytes: number; messages: number }

/**
 * 서버의 판을 내 화면에 보여 주는 쪽. main.ts는 싱글의 상태 대신 state를 읽고, 틱마다 tick을 부른다.
 * 내 몸은 지금, 상대의 자리는 조금 전, 상대의 동작은 지금 시각으로 보여 준다.
 */
export class NetGame {
  state: GameState;
  readonly stats: NetStats = { pending: 0, delay: DELAY.least, behind: 0, slip: 0, bytes: 0, messages: 0 };
  /** 서버의 모습 그대로 */
  view: View;
  private readonly predictor = new Predictor();
  private pending: Frame[] = [];
  private queue: Command[] = [];
  private seq: number;
  private past: { time: number; at: Map<number, Spot>; view: View }[] = [];
  /** 상대를 보여 주는 시각 */
  private shownTime: number;
  private late = 0;
  private stale = false;
  private slip: Vec2 = { x: 0, z: 0 };
  /** 내가 탄 탈것의 몸과 포탑이 어긋난 각도. 자리처럼 조금씩 바로잡는다. */
  private turn = { body: 0, gun: 0 };
  /** 마지막으로 그린 내 탈것. 모는 자리와 쏘는 자리를 바꾸면 보여 주는 시각이 달라지므로, 여기서부터 부드럽게 옮겨 간다. */
  private seat: { id: number; drives: boolean; pos: Vec2; facing: number; gun: number } | null = null;
  private ease = { x: 0, z: 0, body: 0, gun: 0 };
  private held: HeroInput = { dir: { x: 0, z: 0 }, sprint: false, work: false, attack: false, block: false, aiming: false, aim: { x: 0, z: 0 }, pitch: 0 };

  constructor(first: Extract<ToClient, { t: 'full' }>, private readonly send: (m: ToServer) => void, private readonly refuse: (text: string) => void) {
    this.view = first.view; this.heroId = first.heroId; this.seq = first.n;
    this.shownTime = first.view.time - DELAY.least;
    this.predictor.reset(this.view, this.heroId, []);
    this.keep(); this.state = this.compose();
  }
  heroId: number;

  /** 서버가 보낸 것. 놓친 뒤의 처음 모습도 여기로 온다. */
  receive(m: Extract<ToClient, { t: 'full' | 'd' | 'no' }>): void {
    if (m.t === 'no') { this.refuse(m.text); return; }
    this.stats.messages++;
    if (m.t === 'full') { this.view = m.view; this.heroId = m.heroId; this.past = []; this.pending = []; this.shownTime = m.view.time - this.stats.delay; if (m.n > this.seq) this.seq = m.n; } else this.view = patchView(this.view, m.p);
    this.pending = this.pending.filter(f => f.n > m.n);
    this.keep(); this.stale = true;
  }
  /** 받은 모습에 내 몸을 맞춘다. 소식이 한꺼번에 몰려와도 틱마다 한 번만 한다. 올 때마다 하면 밀렸을 때 계산이 따라잡지 못한다. */
  private settle(): void {
    if (!this.stale) return;
    this.stale = false;
    const was = this.predictor.me.pos, old = this.predictor.vehicle, mine = (v: typeof old) => (v ? `${v.id} ${v.rider === this.heroId}` : ''), role = mine(old);
    this.predictor.reset(this.view, this.heroId, this.pending);
    const now = this.predictor.me.pos, ride = this.predictor.vehicle, same = mine(ride) === role;
    if (ride && old && same) this.turn = { body: folded(old.facing + this.turn.body - ride.facing), gun: folded((old.turret ?? old.facing) + this.turn.gun - (ride.turret ?? ride.facing)) }; else this.turn = { body: 0, gun: 0 };
    // 남이 모는 차에 앉아 있으면 자리는 서버가 보낸 것을 따르므로 어긋날 것이 없다.
    if (ride && (!same || ride.rider !== this.heroId)) { this.slip = { x: 0, z: 0 }; this.stats.slip = 0; return; }
    const dx = was.x + this.slip.x - now.x, dz = was.z + this.slip.z - now.z;
    this.stats.slip = Math.hypot(was.x - now.x, was.z - now.z);
    this.slip = Math.hypot(dx, dz) < JUMP ? { x: dx, z: dz } : { x: 0, z: 0 };
  }
  /** 이번 틱에 누르고 있는 것 */
  hold(input: HeroInput): void { this.held = input; }
  /** 한 번 하는 명령. 될 일인지는 지금 보이는 모습으로 먼저 살펴 바로 알려 준다. 마지막 판정은 서버가 한다. */
  order(cmd: Command): string | null {
    if (cmd.type === 'heroInput') { this.hold(cmd.input); return null; }
    if (this.queue.length >= FRAME_COMMANDS * 2) return '너무 빨리 누르고 있습니다';
    const quick = this.predictor.peek(cmd), problem = quick === undefined ? applyCommand(structuredClone(this.state), cmd) : quick;
    if (!problem) this.queue.push(cmd);
    return problem;
  }
  /** 규칙의 한 틱마다 부른다. */
  tick(): void {
    this.settle();
    if (this.pending.length > PATIENCE) { this.state = this.compose(); return; } // 2초 넘게 답이 없다. 몸을 멈추고 기다린다.
    const f: Frame = { t: 'f', n: ++this.seq, i: pressed(this.held), s: Math.min(1000, lagTicks(this.stats.behind) * 4) };
    if (this.queue.length) f.c = this.queue.splice(0, FRAME_COMMANDS);
    this.send(f);
    this.pending.push(f); this.predictor.run(f);
    this.slip = { x: this.slip.x * HEAL, z: this.slip.z * HEAL };
    this.turn = { body: this.turn.body * HEAL, gun: this.turn.gun * HEAL };
    const e = this.ease; this.ease = { x: e.x * EASE, z: e.z * EASE, body: e.body * EASE, gun: e.gun * EASE };
    this.flow();
    this.state = this.compose();
  }

  // ---------- 상대를 부드럽게 ----------

  private keep(): void {
    const at = new Map<number, Spot>();
    for (const u of this.view.units) at.set(u.id, [u.pos.x, u.pos.z, u.facing]);
    for (const v of this.view.vehicles) at.set(v.id, [v.pos.x, v.pos.z, v.facing, v.turret]);
    this.past.push({ time: this.view.time, at, view: this.view });
    if (this.past.length > 24) this.past.shift();
  }
  /** 보여 주는 시각을 흐르게 한다. 소식이 바닥나면 늦춤을 늘리고, 넉넉하면 조금씩 줄인다. */
  private flow(): void {
    const newest = this.view.time;
    this.shownTime += TICK;
    const room = newest - this.shownTime;
    this.late = Math.max(this.late * 0.985, -room);
    const goal = Math.min(DELAY.most, DELAY.least + this.late), off = room - goal;
    if (Math.abs(off) > 0.6) this.shownTime = newest - goal; else this.shownTime += off * 0.08;
    this.stats.delay = goal; this.stats.pending = this.pending.length;
    this.stats.behind = Math.max(0, this.predictor.time - Math.min(this.shownTime, newest));
  }
  private place(id: number, pos: Vec2, facing: number, turret?: number): { pos: Vec2; facing: number; turret?: number } {
    const t = this.shownTime, list = this.past, put = (s: Spot) => ({ pos: { x: s[0], z: s[1] }, facing: s[2], ...(s[3] !== undefined && { turret: s[3] }) });
    let i = list.length - 1;
    while (i > 0 && list[i].time > t) i--;
    const a = list[i], b = list[i + 1], p = a?.at.get(id), q = b?.at.get(id);
    if (!p || !b || !q) return p && !b ? put(p) : q ? put(q) : { pos, facing, ...(turret !== undefined && { turret }) };
    if (Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > 8) return put(q);
    const k = Math.min(1, Math.max(0, (t - a.time) / (b.time - a.time))), mix = (x: number, y: number) => x + folded(y - x) * k;
    return put([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, mix(p[2], q[2]), q[3] === undefined ? undefined : mix(p[3] ?? p[2], q[3])]);
  }
  /** 화면이 읽을 모습 하나로 합친다. */
  private compose(): GameState {
    const v = this.view, mine = v.units.find(u => u.id === this.heroId)!, me = this.predictor.me, ride = this.predictor.vehicle, pos = { x: me.pos.x + this.slip.x, z: me.pos.z + this.slip.z };
    // 몸이 닿은 뒤의 일(체력, 가방, 쓰러짐)은 서버의 것을, 움직임과 동작은 미리 움직인 내 몸의 것을 쓴다.
    const hero: Unit = mine.activity === 'down' ? mine : {
      ...mine, pos, facing: me.facing, act: me.act, push: me.push, stamina: me.stamina, draw: me.draw, blocking: me.blocking, blockAt: me.blockAt, combo: me.combo, comboUntil: me.comboUntil, reloadAt: me.reloadAt, filling: me.filling, low: me.low, openUntil: me.openUntil, slip: me.slip, flow: me.flow, fireAt: me.fireAt, firedAt: me.firedAt, heat: me.heat, heatAt: me.heatAt, set: me.set, ammo: me.ammo, gear: { ...mine.gear, weapon: me.gear.weapon }, spare: me.spare, swapAt: me.swapAt, swapNext: me.swapNext, queued: me.queued, bag: me.bag,
      activity: me.activity, beat: me.beat, rhythm: me.rhythm, struck: me.struck, idleBeats: me.idleBeats, workedAt: me.workedAt, ready: me.ready, hero: me.hero,
    };
    const riders = new Map<number, Vec2>(); let seat: typeof this.seat = null;
    const vehicles = v.vehicles.map(x => {
      const p = this.place(x.id, x.pos, x.facing, x.turret);
      if (!ride || x.id !== ride.id || hero === mine) { riders.set(x.id, p.pos); return { ...x, ...p }; }
      // 모는 사람은 몸을, 쏘는 사람은 포탑을 먼저 움직인다. 남이 맡은 쪽은 서버가 보낸 것을 부드럽게 잇는다.
      const drives = ride.rider === this.heroId, shoots = gunnerOf(ride) === this.heroId, was = this.seat;
      const to = { pos: drives ? { ...pos } : p.pos, facing: drives ? ride.facing + this.turn.body : p.facing, gun: shoots ? (ride.turret ?? ride.facing) + this.turn.gun : p.turret ?? p.facing };
      if (was?.id === x.id && was.drives !== drives) this.ease = { x: was.pos.x - to.pos.x, z: was.pos.z - to.pos.z, body: folded(was.facing - to.facing), gun: folded(was.gun - to.gun) };
      else if (was?.id !== x.id) this.ease = { x: 0, z: 0, body: 0, gun: 0 };
      const at = { x: to.pos.x + this.ease.x, z: to.pos.z + this.ease.z }, facing = to.facing + this.ease.body, gun = to.gun + this.ease.gun;
      seat = { id: x.id, drives, pos: at, facing, gun };
      riders.set(x.id, at); hero.pos = { ...at };
      return { ...x, pos: at, facing, ...(x.turret !== undefined || ride.turret !== undefined ? { turret: gun } : {}), ...(shoots && { heat: ride.heat, cooldown: ride.cooldown }), ...(drives && { speed: ride.speed, cooldown: ride.cooldown, strikeAt: ride.strikeAt, steer: ride.steer, breath: ride.breath }) };
    });
    this.seat = seat;
    const units = v.units.map(u => {
      if (u.id === this.heroId) return hero;
      const p = this.place(u.id, u.pos, u.facing), on = u.vehicleId === null ? undefined : riders.get(u.vehicleId);
      return on ? { ...u, facing: p.facing, pos: { ...on } } : { ...u, ...p };
    });
    return { ...v, time: this.predictor.time, units, vehicles };
  }
}
