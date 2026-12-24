import { burst, note, playSfx, tone, type Sfx } from './synth';

/** 한꺼번에 많이 나는 소리는 이 간격(초)보다 자주 울리지 않는다. */
const GAP: Partial<Record<Sfx, number>> = { wood: 0.09, stone: 0.09, food: 0.12, hammer: 0.09, fight: 0.08, attacked: 6, collapse: 0.2 };
/** 잔잔한 화음의 바탕음 순서를 고를 후보 (음계의 칸) */
const ROOTS = [0, -2, 1, -1, 3];

/** 브라우저 규칙에 따라 첫 클릭이나 키 입력 뒤에만 소리를 연다. */
export class Sound {
  private ctx: AudioContext | null = null;
  private sfx!: GainNode;
  private music!: GainNode;
  private echo!: GainNode;
  private level = { on: true, sfx: 0.7, music: 0.45 };
  private last = new Map<Sfx, number>();
  private nextPad = 0;
  private nextPluck = 0;
  private nextCrackle = 0;
  private nextBeat = 0;
  private root = 0;
  private tense = false;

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
    this.sfx = ctx.createGain(); this.music = ctx.createGain(); this.echo = ctx.createGain();
    const delay = ctx.createDelay(1), back = ctx.createGain(), soft = ctx.createBiquadFilter();
    delay.delayTime.value = 0.43; back.gain.value = 0.38; soft.type = 'lowpass'; soft.frequency.value = 1500;
    this.echo.connect(delay).connect(soft).connect(back).connect(delay);
    soft.connect(this.music); this.echo.connect(this.music);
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
  /** 공방전 중에는 낮은 북소리를 더한다. */
  mood(tense: boolean): void { this.tense = tense; }

  play(name: Sfx, gain = 1, pan = 0): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.level.sfx <= 0) return;
    const t = ctx.currentTime;
    if (t - (this.last.get(name) ?? -99) < (GAP[name] ?? 0.03)) return;
    this.last.set(name, t);
    const g = ctx.createGain(), side = ctx.createStereoPanner();
    g.gain.value = gain; side.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    g.connect(side).connect(this.sfx);
    playSfx(ctx, g, name, t + 0.005);
    setTimeout(() => side.disconnect(), 4000);
  }

  /** 배경음은 정해진 곡 없이 그때그때 음계 안에서 고른다. */
  private compose(): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.level.music <= 0) return;
    const now = ctx.currentTime, until = now + 0.9, any = <T>(a: T[]) => a[Math.floor(Math.random() * a.length)];
    // 오래 멈췄다가 돌아오면 밀린 소리를 한꺼번에 내지 않는다.
    for (const k of ['nextPad', 'nextPluck', 'nextCrackle', 'nextBeat'] as const) if (this[k] < now) this[k] = now + 0.05;
    while (this.nextPad < until) {
      const t = this.nextPad, length = 9 + Math.random() * 3;
      this.root = any(ROOTS.filter(r => r !== this.root));
      for (const [s, peak] of [[this.root - 5, 0.16], [this.root, 0.1], [this.root + 2, 0.07], [this.root + 4, 0.05]]) {
        tone(ctx, this.music, t, { f: note(s) * 0.998, type: 'triangle', peak, attack: length * 0.4, length });
        tone(ctx, this.music, t, { f: note(s) * 1.003, peak: peak * 0.8, attack: length * 0.45, length });
      }
      this.nextPad += length * 0.62;
    }
    while (this.nextPluck < until) {
      const s = this.root + 5 + any([0, 2, 3, 4, 5, 7]);
      tone(ctx, this.echo, this.nextPluck, { f: note(s), type: 'triangle', peak: 0.13 + Math.random() * 0.06, attack: 0.008, length: 1.5 });
      this.nextPluck += any([0.86, 0.86, 1.29, 2.58, 3.44, 5.16]);
    }
    while (this.nextCrackle < until) { // 화톳불이 타닥거리는 소리
      burst(ctx, this.music, this.nextCrackle, { f: 1400 + Math.random() * 3600, q: 2.5, peak: 0.03 + Math.random() ** 3 * 0.16, length: 0.018 + Math.random() * 0.03 });
      this.nextCrackle += 0.05 + Math.random() ** 2 * 0.9;
    }
    while (this.tense && this.nextBeat < until) {
      for (const d of [0, 0.24]) tone(ctx, this.music, this.nextBeat + d, { f: 78, to: 42, peak: d ? 0.4 : 0.7, length: 0.3 });
      this.nextBeat += 1.72;
    }
  }
}
