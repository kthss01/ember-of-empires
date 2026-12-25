import type { FactionId, Vec2 } from '../sim/types';
import { Air, STILL, type Surround } from './air';
import { Band } from './band';
import { Bank } from './bank';
import { Motors, type MotorKind, type Motion } from './motor';
import { Mixer, type Shot, type Voice } from './mixer';
import type { Cue, Scene } from './score';
import type { Sfx } from './sfx';

/** 이만큼 멀어지면 들리지 않는다 (m). 큰 소리는 부를 때 reach로 늘린다. */
const HEAR = 34;
/** 놓치면 안 되는 신호. 나는 동안 다른 갈래를 이만큼 낮춘다. */
const URGENT: Partial<Record<Cue, number>> = { warning: 0.35, siege: 0.3, raid: 0.35, heroDown: 0.4, era: 0.2, wonder: 0.12, wonderFar: 0.4 };

/** 어느 쪽에서 얼마나 들리는가. 등 뒤와 먼 곳은 먹먹하다. */
export function placed(at: Vec2, me: Vec2, right: Vec2, reach = HEAR): { gain: number; pan: number; dull: number } {
  const dx = at.x - me.x, dz = at.z - me.z, d = Math.sqrt(dx * dx + dz * dz), edge = Math.max(0, 1 - d / reach);
  if (d < 1) return { gain: 1, pan: 0, dull: 20000 };
  const across = (dx * right.x + dz * right.z) / d, ahead = (dx * right.z - dz * right.x) / d, back = ahead < 0 ? 1 + ahead * 0.35 : 1;
  return { gain: (Math.min(1, edge * 2.2) / (1 + (d / (reach * 0.24)) ** 1.5)) * (0.86 + 0.14 * back), pan: across * Math.min(1, d / 7) * 0.8, dull: 20000 * Math.exp(-d / (reach * 0.5)) * back };
}

/** 게임이 쓰는 소리의 문. 브라우저 규칙에 따라 첫 클릭이나 키 입력 뒤에만 연다. */
export class Sound {
  private ctx: AudioContext | null = null;
  private bank = new Bank();
  private mixer!: Mixer;
  private band!: Band;
  private air!: Air;
  private engines!: Motors;
  private level = { on: true, sfx: 0.7, music: 0.45, nature: 0.6 };
  private tribe: FactionId | 'ember' = 'ember';
  private scene: Scene = { mode: 'title', heat: 0, era: 0 };
  private around: Surround = STILL;
  private me: Vec2 = { x: 0, z: 0 };
  private right: Vec2 = { x: 1, z: 0 };
  private drawn: Voice | null = null;

  constructor() {
    this.bank.want('ember');
    // Esc처럼 브라우저가 소리를 허락하지 않는 입력도 있어, 실제로 열릴 때까지 기다린다.
    const open = () => {
      this.open(); this.wake();
      if (this.ctx?.state === 'running') { removeEventListener('pointerdown', open, true); removeEventListener('keydown', open, true); }
    };
    addEventListener('pointerdown', open, true); addEventListener('keydown', open, true);
    document.addEventListener('visibilitychange', () => this.wake());
    setInterval(() => { if (this.ctx?.state !== 'running') return; if (this.level.music > 0) this.band.tick(); if (this.level.nature > 0) this.air.tick(); }, 100);
  }
  private open(): void {
    if (this.ctx) return;
    const ctx = (this.ctx = new AudioContext());
    this.mixer = new Mixer(ctx, this.bank); this.mixer.out.connect(ctx.destination);
    this.band = new Band(ctx, this.bank, this.mixer.music, this.mixer.self, this.tribe); this.air = new Air(ctx, this.bank, this.mixer.nature); this.engines = new Motors(ctx, this.bank, this.mixer.world);
    this.band.set(this.scene); this.air.set(this.around); this.mix(0.4);
  }
  private wake(): void {
    if (!this.ctx) return;
    if (document.hidden || !this.level.on) void this.ctx.suspend(); else void this.ctx.resume();
  }
  private mix(soon = 0.05): void { if (this.ctx) this.mixer.volume(this.level.sfx, this.level.nature, this.level.music, soon); }
  private get live(): boolean { return this.ctx?.state === 'running' && this.level.sfx > 0; }

  volume(on: boolean, sfx: number, music: number, nature: number): void { this.level = { on, sfx, music, nature }; this.mix(); this.wake(); }
  /** 문명의 악기와 가락으로 바꾼다. */
  civ(id: FactionId): void { if (id === this.tribe) return; this.tribe = id; this.bank.want(id); if (this.ctx) this.band.use(id); }
  /** 듣는 이의 자리와 화면의 오른쪽 */
  listen(me: Vec2, right: Vec2): void { this.me = { x: me.x, z: me.z }; this.right = right; }
  mood(scene: Scene): void { this.scene = scene; if (this.ctx) this.band.set(scene); }
  nature(s: Surround): void { this.around = s; if (this.ctx) this.air.set(s); }

  /** 내 손과 화면에서 나는 소리 */
  play(name: Sfx, gain = 1, o: Shot = {}): Voice | null { return this.live ? this.mixer.play(name, { lane: 'self', ...o, gain }) : null; }
  /** 어느 자리에서 나는 소리. reach는 들리는 거리(m) */
  at(name: Sfx, where: Vec2, gain = 1, o: Shot & { reach?: number } = {}): Voice | null {
    if (!this.live) return null;
    const p = placed(where, this.me, this.right, o.reach);
    return this.mixer.play(name, { ...o, gain: gain * p.gain, pan: p.pan, dull: p.dull });
  }
  /** 문명의 악기로 내는 짧은 신호 */
  cue(name: Cue, gain = 1, era?: number): void {
    if (!this.live) return;
    const long = this.band.cue(name, gain, 0, era), low = URGENT[name];
    this.mixer.duck(low ?? 0.6, Math.max(0.4, long * 0.8), undefined, low ? undefined : ['music']);
  }
  /** 둘레의 바퀴와 엔진. 1초에 열 번쯤 지금 모습을 모두 준다. 빈 목록이면 모두 멈춘다. */
  motors(rides: readonly { id: number; kind: MotorKind; motion: Motion; at: Vec2; reach?: number }[]): void {
    if (this.live || !rides.length) this.engines?.set(rides.map(r => { const p = placed(r.at, this.me, this.right, r.reach); return { ...r, spot: { gain: p.gain, pan: p.pan, dull: p.dull } }; }));
  }
  /** 내가 맞은 소리. 둘레의 싸움 소리를 눌러 또렷이 들리게 한다. */
  hurt(power: number): void { if (!this.live) return; this.mixer.duck(0.5 - 0.2 * Math.min(1, power * 3), 0.16 + power * 0.4); this.mixer.play('hurt', { lane: 'self', gain: 0.75 + Math.min(0.45, power * 1.6), rate: 1.05 - power * 0.35 }); }
  /** 시위를 당기는 소리는 놓거나 그만두면 끊긴다. */
  draw(on: boolean): void { if (on) this.drawn = this.play('draw'); else { this.drawn?.stop(0.04); this.drawn = null; } }
}
