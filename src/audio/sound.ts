import { burst, note, playSfx, tone, type Sfx } from './synth';

/** 한꺼번에 많이 나는 소리는 이 간격(초)보다 자주 울리지 않는다. */
const GAP: Partial<Record<Sfx, number>> = { wood: 0.09, stone: 0.09, ore: 0.09, leaf: 0.12, flesh: 0.12, hammer: 0.09, step: 0.16, clank: 0.06, land: 0.07, refined: 0.5, attacked: 6, raid: 8, collapse: 0.2, coin: 0.12, insight: 0.6,
  slam: 0.12, growl: 0.35, bite: 0.08, yelp: 0.15, grunt: 0.3, charge: 0.4, squeal: 0.25, bleat: 0.5, patter: 0.3, hoof: 0.12, gallop: 0.12, neigh: 1.2, wheel: 0.18, heavyWheel: 0.3, rod: 0.1, crank: 0.05 };
/** 좁은 대역만 써서 작게 들리는 소리를 키워 다른 소리와 맞춘다. */
const BOOST: Partial<Record<Sfx, number>> = { step: 2, patter: 4, draw: 3, land: 2.4, taut: 1.6, powder: 1.9, rod: 2.2, cock: 1.6, squeal: 1.9, neigh: 2.6, wheel: 2, heavyWheel: 1.9, haul: 2.6, crank: 3.2 };
/** 잔잔한 화음의 바탕음 순서를 고를 후보 (음계의 칸) */
const ROOTS = [0, -2, 1, -1, 3];

/** 브라우저 규칙에 따라 첫 클릭이나 키 입력 뒤에만 소리를 연다. */
export class Sound {
  private ctx: AudioContext | null = null;
  private sfx!: GainNode;
  private music!: GainNode;
  private echo!: GainNode;
  /** 평화와 전투의 배경 음악. 서로 천천히 넘어간다. */
  private calm!: GainNode;
  private fight!: GainNode;
  private level = { on: true, sfx: 0.7, music: 0.45 };
  private last = new Map<Sfx, number>();
  private nextPad = 0;
  private nextPluck = 0;
  private nextCrackle = 0;
  private nextBeat = 0;
  private nextNight = 0;
  private bar = 0;
  private root = 0;
  private heat = 0;
  private hotUntil = 0;
  private night = false;

  constructor() {
    // Esc처럼 브라우저가 소리를 허락하지 않는 입력도 있어, 실제로 열릴 때까지 기다린다.
    const open = () => {
      this.open(); this.wake();
      if (this.ctx?.state === 'running') { removeEventListener('pointerdown', open, true); removeEventListener('keydown', open, true); }
    };
    addEventListener('pointerdown', open, true); addEventListener('keydown', open, true);
    document.addEventListener('visibilitychange', () => this.wake());
    setInterval(() => this.compose(), 400);
  }

  private open(): void {
    if (this.ctx) return;
    const ctx = (this.ctx = new AudioContext()), glue = ctx.createDynamicsCompressor(), master = ctx.createGain();
    master.gain.value = 0.8;
    this.sfx = ctx.createGain(); this.music = ctx.createGain(); this.echo = ctx.createGain(); this.calm = ctx.createGain(); this.fight = ctx.createGain();
    this.calm.connect(this.music); this.fight.connect(this.music); this.fight.gain.value = 0;
    const delay = ctx.createDelay(1), back = ctx.createGain(), soft = ctx.createBiquadFilter();
    delay.delayTime.value = 0.43; back.gain.value = 0.38; soft.type = 'lowpass'; soft.frequency.value = 1500;
    this.echo.connect(delay).connect(soft).connect(back).connect(delay);
    soft.connect(this.calm); this.echo.connect(this.calm);
    this.sfx.connect(master); this.music.connect(master);
    master.connect(glue).connect(ctx.destination);
    this.sfx.gain.value = this.music.gain.value = 0;
    this.nextPad = this.nextCrackle = ctx.currentTime + 0.3; this.nextPluck = ctx.currentTime + 4;
    this.mix(); this.wake();
  }

  private wake(): void {
    if (!this.ctx) return;
    if (document.hidden || !this.level.on) void this.ctx.suspend(); else void this.ctx.resume();
  }
  private mix(): void {
    if (!this.ctx) return;
    this.sfx.gain.setTargetAtTime(this.level.sfx ** 1.6 * 0.9, this.ctx.currentTime, 0.04);
    this.music.gain.setTargetAtTime(this.level.music ** 1.6 * 0.55, this.ctx.currentTime, 0.2);
  }
  volume(on: boolean, sfx: number, music: number): void { this.level = { on, sfx, music }; this.mix(); this.wake(); }
  /** heat는 싸움이 얼마나 뜨거운지 0~1. 식을 때는 천천히 물러난다. */
  mood(heat: number, night: boolean): void {
    this.night = night;
    if (!this.ctx || Math.abs(heat - this.heat) < 0.05) return;
    const t = this.ctx.currentTime;
    if (heat < this.heat) this.hotUntil = t + 9;
    this.fight.gain.setTargetAtTime(heat, t, heat > this.heat ? 0.7 : 2.6);
    this.calm.gain.setTargetAtTime(1 - heat * 0.72, t, heat > this.heat ? 0.7 : 2.6);
    this.heat = heat;
  }

  /** wait는 이만큼 뒤에 울린다 (초). */
  play(name: Sfx, gain = 1, pan = 0, wait = 0): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.level.sfx <= 0) return;
    const t = ctx.currentTime;
    if (!wait && t - (this.last.get(name) ?? -99) < (GAP[name] ?? 0.03)) return;
    this.last.set(name, t);
    const g = ctx.createGain(), side = ctx.createStereoPanner();
    g.gain.value = gain * (BOOST[name] ?? 1); side.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    g.connect(side).connect(this.sfx);
    playSfx(ctx, g, name, t + 0.005 + wait);
    setTimeout(() => side.disconnect(), 4000);
  }

  /** 배경음은 정해진 곡 없이 그때그때 음계 안에서 고른다. */
  private compose(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.level.music <= 0) return;
    const now = ctx.currentTime, until = now + 0.9, any = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
    // 오래 멈췄다가 돌아오면 밀린 소리를 한꺼번에 내지 않는다.
    for (const k of ['nextPad', 'nextPluck', 'nextCrackle', 'nextBeat', 'nextNight'] as const) if (this[k] < now) this[k] = now + 0.05;
    while (this.nextPad < until) {
      const t = this.nextPad, length = 9 + Math.random() * 3, low = this.night ? 0.5 : 1;
      this.root = any(ROOTS.filter(r => r !== this.root));
      for (const [s, peak] of [[this.root - 5, 0.16], [this.root, 0.1], [this.root + 2, 0.07], [this.root + 4, 0.05]]) {
        tone(ctx, this.calm, t, { f: note(s) * 0.998 * low, type: 'triangle', peak, attack: length * 0.4, length });
        tone(ctx, this.calm, t, { f: note(s) * 1.003 * low, peak: peak * 0.8, attack: length * 0.45, length });
      }
      this.nextPad += length * 0.62;
    }
    while (this.nextPluck < until) {
      const s = this.root + 5 + any([0, 2, 3, 4, 5, 7]);
      tone(ctx, this.echo, this.nextPluck, { f: note(s), type: 'triangle', peak: 0.13 + Math.random() * 0.06, attack: 0.008, length: 1.5 });
      this.nextPluck += any([0.86, 0.86, 1.29, 2.58, 3.44, 5.16]) * (this.night ? 1.8 : 1);
    }
    while (this.nextCrackle < until) { // 화톳불이 타닥거리는 소리
      burst(ctx, this.calm, this.nextCrackle, { f: 1400 + Math.random() * 3600, q: 2.5, peak: 0.03 + Math.random() ** 3 * 0.16, length: 0.018 + Math.random() * 0.03 });
      this.nextCrackle += 0.05 + Math.random() ** 2 * 0.9;
    }
    while (this.nextNight < until) { // 밤에는 풀벌레가 운다.
      if (this.night) for (let i = 0; i < 4; i++) tone(ctx, this.calm, this.nextNight + i * 0.055, { f: 3900 + (this.bar % 3) * 160, peak: 0.022, attack: 0.012, length: 0.045 });
      this.nextNight += 0.7 + Math.random() * 1.6;
    }
    if (this.heat <= 0 && now > this.hotUntil) return;
    while (this.nextBeat < until) { this.battle(ctx, this.nextBeat); this.nextBeat += BEAT * 16; }
  }

  /** 전투 음악 한 마디: 가죽북, 낮은 줄 소리, 짧게 오르내리는 가락 */
  private battle(ctx: AudioContext, t: number): void {
    const out = this.fight, n = this.bar++, drum = (d: number, f: number, peak: number) => tone(ctx, out, t + d * BEAT, { f, to: f * 0.5, peak, length: 0.26 });
    for (const d of [0, 6, 8, 14]) drum(d, 82, d % 8 ? 0.5 : 0.8);
    for (const d of n % 2 ? [3, 11, 13, 15] : [3, 10, 11]) drum(d, 138, 0.34);
    for (let d = 0; d < 16; d += 2) burst(ctx, out, t + d * BEAT, { f: 5200, q: 1.2, peak: d % 4 ? 0.07 : 0.03, length: 0.035 });
    const base = [0, 0, -2, 1][n % 4];
    for (let d = 0; d < 16; d += 2) tone(ctx, out, t + d * BEAT, { f: note(base - 5 + (d % 8 === 6 ? 2 : 0)), type: 'triangle', peak: 0.2, attack: 0.006, length: BEAT * 1.7 });
    if (this.heat > 0.7) for (const [d, s] of [[0, 5], [3, 7], [6, 8], [8, 7], [11, 5], [14, 4]]) if (Math.random() < 0.8) tone(ctx, out, t + d * BEAT, { f: note(base + s), type: 'sawtooth', peak: 0.05, attack: 0.012, length: BEAT * 2.4 });
  }
}
/** 전투 음악의 가장 짧은 박 (초) */
const BEAT = 0.112;
