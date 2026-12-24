import type { Bank } from './bank';
import { fromDb, seeded } from './dsp';
import { recipe, type Sfx } from './sfx';

// 소리를 섞는 곳. 갈래: 둘레의 일(world), 나와 알림(self), 자연(nature), 음악(music)
export type Lane = 'world' | 'self' | 'nature' | 'music';
export interface Shot { /** 크기 배율 */ gain?: number; /** 왼쪽 -1, 오른쪽 1 */ pan?: number; /** 높은 소리를 깎는 높이 (Hz). 멀거나 등 뒤일 때 */ dull?: number; /** 이만큼 뒤에 울린다 (초). */ wait?: number; /** 높이 배율 */ rate?: number; lane?: 'world' | 'self' }
export interface Voice { stop(fade?: number): void }
interface Live { src: AudioBufferSourceNode; g: GainNode; kind: string; score: number; end: number }

/** 한꺼번에 내는 효과음의 수와, 같은 갈래(맞기, 발소리)끼리의 수 */
export const LIMIT = { all: 30, kind: 9 };
/** 설정의 0~1을 크기로. 손잡이 가운데가 절반쯤으로 들리게 한다. */
const taper = (v: number): number => v ** 1.6;
/** 갈래마다의 기준 크기. 확인 화면에서 잰 값으로 맞췄다. */
const BASE: Record<'sfx' | 'nature' | 'music', number> = { sfx: 1.8, nature: 2.5, music: 3.6 };
const CEILING = { threshold: -7, knee: 5, ratio: 14, attack: 0.002, release: 0.16 };
/** 브라우저의 눌러 주는 장치는 규격대로 저절로 키우므로, 그만큼 되돌린다. */
function makeup(c: { threshold: number; knee: number; ratio: number }): number {
  // 규격의 곡선: 무릎까지는 지수로 휘고 그 뒤는 ratio로 눕는다. 여기서는 0dB에서의 줄어드는 양만 필요하다.
  const T = c.threshold, W = c.knee, x0 = fromDb(T), slope = 1 / c.ratio, end = fromDb(T + W), f = (x: number, k: number): number => x0 + (1 - Math.exp(-k * (x - x0))) / k;
  let lo = 0.1, hi = 10000;
  for (let i = 0; i < 40; i++) { const k = Math.sqrt(lo * hi), a = 20 * Math.log10(f(end, k)), b = 20 * Math.log10(f(end * 1.001, k)), s = (b - a) / (20 * Math.log10(1.001)); if (s < slope) hi = k; else lo = k; }
  const at = 20 * Math.log10(f(end, lo)), full = at + slope * (0 - (T + W));
  return fromDb(-full * 0.6);
}

export class Mixer {
  readonly world: GainNode; readonly self: GainNode; readonly nature: GainNode; readonly music: GainNode;
  private volumes: Record<'sfx' | 'nature' | 'music', GainNode[]>;
  private ducks: Record<'world' | 'nature' | 'music', GainNode>;
  private live: Live[] = [];
  private last = new Map<Sfx, number>();
  readonly out: GainNode;
  /** 자리가 없어 내지 못한 수. 확인 화면에서 본다. */
  dropped = 0; cut = 0; played = 0;

  constructor(readonly ctx: BaseAudioContext, private bank: Bank) {
    const gain = (v = 1): GainNode => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const sum = gain(), limit = ctx.createDynamicsCompressor(), trim = gain(1 / makeup(CEILING)), clip = ctx.createWaveShaper();
    for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release'] as const) limit[k].value = CEILING[k];
    // 마지막 울타리: 0.8까지는 그대로, 그 위는 둥글게 눌러 어떤 때에도 1을 넘지 않는다.
    clip.curve = Float32Array.from({ length: 4097 }, (_, i) => { const x = (i / 2048 - 1) * 2, a = Math.abs(x); return a <= 0.8 ? x : Math.sign(x) * (0.8 + 0.18 * Math.tanh((a - 0.8) / 0.18)); });
    const half = gain(0.5); // 울타리의 곡선은 입력 -2~2를 담는다.
    this.out = gain();
    sum.connect(limit).connect(trim).connect(half).connect(clip).connect(this.out);

    this.world = gain(); this.self = gain(); this.nature = gain(); this.music = gain();
    const press = ctx.createDynamicsCompressor(), c = { threshold: -20, knee: 10, ratio: 3.5, attack: 0.004, release: 0.14 };
    for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release'] as const) press[k].value = c[k];
    const even = gain(1 / makeup(c));
    this.ducks = { world: gain(), nature: gain(), music: gain() };
    this.volumes = { sfx: [gain(0), gain(0)], nature: [gain(0)], music: [gain(0)] };
    this.world.connect(press).connect(even).connect(this.ducks.world).connect(this.volumes.sfx[0]);
    this.self.connect(this.volumes.sfx[1]);
    this.nature.connect(this.ducks.nature).connect(this.volumes.nature[0]);
    this.music.connect(this.ducks.music).connect(this.volumes.music[0]);

    const room = ctx.createConvolver(), wet = gain(0.9);
    room.normalize = false; room.buffer = valley(ctx); room.connect(wet).connect(sum);
    for (const [from, send] of [[this.volumes.sfx[0], 0.16], [this.volumes.sfx[1], 0.05], [this.volumes.nature[0], 0.25], [this.volumes.music[0], 0.3]] as const) { from.connect(sum); from.connect(gain(send)).connect(room); }
    for (const g of [...this.volumes.sfx, ...this.volumes.nature, ...this.volumes.music]) g.gain.value = 0;
  }
  volume(sfx: number, nature: number, music: number, soon = 0.05): void {
    const t = this.ctx.currentTime, set = (list: GainNode[], v: number): void => { for (const g of list) if (soon) g.gain.setTargetAtTime(v, t, soon); else g.gain.value = v; };
    set(this.volumes.sfx, taper(sfx) * BASE.sfx); set(this.volumes.nature, taper(nature) * BASE.nature); set(this.volumes.music, taper(music) * BASE.music);
  }
  /** 중요한 소리가 들리도록 다른 갈래를 잠깐 낮춘다. */
  duck(depth: number, hold: number, at = this.ctx.currentTime, what: readonly (keyof Mixer['ducks'])[] = ['world', 'nature', 'music']): void {
    for (const k of what) { const p = this.ducks[k].gain; p.cancelScheduledValues(at); p.setTargetAtTime(depth, at, 0.02); p.setTargetAtTime(1, at + hold, 0.3); }
  }
  play(name: Sfx, o: Shot = {}): Voice | null {
    const ctx = this.ctx, now = ctx.currentTime, r = recipe(name), gain = o.gain ?? 1, wait = o.wait ?? 0;
    if (gain < 0.012 || (!wait && now - (this.last.get(name) ?? -99) < r.gap)) return null;
    const buffer = this.bank.some(`s|${name}`);
    if (!buffer) return null;
    const score = r.rank + gain * 2 + (o.lane === 'self' ? 2 : 0);
    if (!this.room(r.kind, score, now)) { this.dropped++; return null; }
    this.last.set(name, now); this.played++;
    const src = ctx.createBufferSource(), g = ctx.createGain(), side = ctx.createStereoPanner(), at = now + 0.004 + wait, rate = (o.rate ?? 1) * (1 + (Math.random() * 2 - 1) * r.sway);
    src.buffer = buffer; src.playbackRate.value = rate; g.gain.value = gain * (0.9 + Math.random() * 0.2); side.pan.value = Math.max(-0.85, Math.min(0.85, o.pan ?? 0));
    let head: AudioNode = src;
    if (o.dull && o.dull < 11000) { const low = ctx.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = o.dull; low.Q.value = 0.4; head = src.connect(low); }
    head.connect(g).connect(side).connect(o.lane === 'self' ? this.self : this.world);
    const v: Live = { src, g, kind: r.kind, score, end: at + buffer.duration / rate };
    this.live.push(v);
    src.onended = () => { side.disconnect(); const i = this.live.indexOf(v); if (i >= 0) this.live.splice(i, 1); };
    src.start(at);
    return { stop: (fade = 0.03) => this.stop(v, fade) };
  }
  private stop(v: Live, fade: number): void {
    const t = this.ctx.currentTime;
    if (v.end <= t) return;
    v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, fade / 3); v.src.stop(t + fade * 1.6); v.end = t;
  }
  /** 자리가 차면 가장 덜 중요한 소리를 짧게 줄여 자리를 낸다. 새 소리가 가장 덜 중요하면 내지 않는다. */
  private room(kind: string, score: number, now: number): boolean {
    let all = 0, same = 0, worst: Live | null = null, worstSame: Live | null = null;
    for (const v of this.live) {
      if (v.end <= now) continue;
      all++;
      if (!worst || v.score < worst.score) worst = v;
      if (v.kind === kind) { same++; if (!worstSame || v.score < worstSame.score) worstSame = v; }
    }
    const out = same >= LIMIT.kind ? worstSame : all >= LIMIT.all ? worst : null;
    if (!out) return true;
    if (out.score > score) return false;
    this.stop(out, 0.03); this.cut++;
    return true;
  }
  get voices(): number { const now = this.ctx.currentTime; return this.live.filter(v => v.end > now).length; }
}

/** 트인 골짜기의 되울림. 가까운 언덕에서 돌아오는 소리 몇 개와 옅은 꼬리 */
function valley(ctx: BaseAudioContext): AudioBuffer {
  const rate = ctx.sampleRate, n = Math.round(rate * 1.5), b = ctx.createBuffer(2, n, rate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c), r = seeded(77 + c);
    let low = 0, power = 0;
    for (let i = Math.round(rate * 0.018); i < n; i++) { const x = i / n; low += (r() * 2 - 1 - low) * (0.5 * (1 - x) ** 1.5 + 0.06); d[i] = low * Math.exp(-5.2 * x) * Math.min(1, x * 30) * (1 - x); }
    for (const [t, g] of [[0.031, 0.5], [0.047, -0.42], [0.073, 0.34], [0.112, -0.26]]) { const at = Math.round((t + c * 0.0057) * rate); for (let i = 0; i < 24; i++) d[at + i] += g * 0.12 * Math.sin((Math.PI * i) / 24); }
    for (let i = 0; i < n; i++) power += d[i] * d[i];
    const k = 1 / Math.sqrt(power);
    for (let i = 0; i < n; i++) d[i] *= k;
  }
  return b;
}
