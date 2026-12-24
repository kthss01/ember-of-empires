import type { Bank } from './bank';
import type { Bed, Call } from './nature';

/** 어디에서 얼마나 들리는가 */
export interface Heard { k: number; pan: number }
/** 지금 선 곳의 자연. 모두 0~1 */
export interface Surround {
  wind: number; leaves: number; river: Heard; ford: Heard; sea: Heard; fire: Heard;
  rain: number; storm: number;
  /** 밤의 깊이와 새벽빛 */
  night: number; dawn: number;
  /** 가까이에서 싸우는 정도. 새와 벌레가 숨을 죽인다. */
  hush: number;
  /** 숲, 물가, 바위와 언덕, 마을에 가까운 정도 */
  wood: number; shore: number; rock: number; home: number;
}
export const STILL: Surround = { wind: 0, leaves: 0, river: { k: 0, pan: 0 }, ford: { k: 0, pan: 0 }, sea: { k: 0, pan: 0 }, fire: { k: 0, pan: 0 }, rain: 0, storm: 0, night: 0, dawn: 0, hush: 0, wood: 0, shore: 0, rock: 0, home: 0 };

/** 1분에 몇 번 우는가 */
export function callRates(s: Surround): Partial<Record<Call, number>> {
  const quiet = (1 - 0.92 * s.hush) * (1 - 0.88 * s.rain), day = (1 - s.night) * quiet, dark = s.night * quiet, green = 0.35 + 0.65 * s.wood, wet = Math.max(s.river.k, s.ford.k, s.shore);
  return {
    'bird.trill': day * green * (5 + 6 * s.dawn), 'bird.whistle': day * green * (5 + 7 * s.dawn), 'bird.chatter': day * (2 + 4 * s.wood + 2 * s.home + 4 * s.dawn), 'bird.pair': day * (1.2 + 3 * s.wood + 3 * s.dawn),
    'bird.dove': day * (0.6 + 2 * s.home + 1.5 * s.wood), 'bird.water': day * wet * 5, 'bird.rook': day * (0.4 + 3 * s.rock),
    cricket: dark * (30 - 12 * s.shore), katydid: dark * (3 + 8 * s.wood), frog: dark * wet * 24, owl: dark * (0.4 + 2.2 * s.wood),
    pop: s.fire.k * 24, drip: s.rain * s.wood * 40, gust: Math.max(0, s.wind - 0.35) * 9 + s.storm * 5,
    'thunder.near': s.storm > 0.6 ? s.storm * 1.1 : 0, 'thunder.far': s.storm * 2.6,
  };
}
const FAR = new Set<Call>(['thunder.near', 'thunder.far', 'gust', 'owl', 'bird.dove']);

interface Loop { src: AudioBufferSourceNode; g: GainNode; side: StereoPannerNode; idle: number }
/** 자연 소리를 튼다. 바탕은 크기만 천천히 바꾸고, 새와 벌레는 때때로 아무 데서나 운다. */
export class Air {
  private loops = new Map<Bed, Loop>();
  private now: Surround = STILL;
  private at = 0;
  constructor(private ctx: BaseAudioContext, private bank: Bank, private out: AudioNode) {}
  set(s: Surround): void { this.now = s; }

  tick(): void {
    const t = this.ctx.currentTime, dt = Math.min(0.5, Math.max(0, t - this.at)), s = this.now, calm = 1 - 0.35 * s.hush;
    this.at = t;
    const want: Record<Bed, Heard> = {
      wind: { k: (0.22 + 0.78 * s.wind) * (0.75 + 0.25 * s.night) * calm, pan: 0 }, leaves: { k: s.leaves * (0.3 + 0.7 * s.wind) * calm, pan: 0 },
      river: s.river, ford: s.ford, sea: s.sea, fire: s.fire, rain: { k: Math.min(1, s.rain * 1.5), pan: 0 }, pour: { k: Math.max(0, s.rain - 0.45) * 1.8, pan: 0 },
      insects: { k: s.night * (1 - 0.8 * s.rain) * (1 - 0.8 * s.hush) * 0.9, pan: 0 },
    };
    for (const bed of Object.keys(want) as Bed[]) this.loop(bed, want[bed], t);
    for (const [call, rate] of Object.entries(callRates(s)) as [Call, number][]) if (rate > 0 && Math.random() < 1 - Math.exp((-rate / 60) * dt)) this.call(call);
  }
  private loop(bed: Bed, h: Heard, t: number): void {
    let l = this.loops.get(bed);
    if (!l) {
      const b = h.k > 0.01 ? this.bank.get(`b|${bed}`) : undefined;
      if (!b) return;
      const src = this.ctx.createBufferSource(), g = this.ctx.createGain(), side = this.ctx.createStereoPanner();
      src.buffer = b; src.loop = true; src.playbackRate.value = 0.97 + Math.random() * 0.06; g.gain.value = 0;
      src.connect(g).connect(side).connect(this.out); src.start(t, Math.random() * b.duration);
      l = { src, g, side, idle: 0 }; this.loops.set(bed, l);
    }
    l.g.gain.setTargetAtTime(h.k, t, 0.7); l.side.pan.setTargetAtTime(Math.max(-0.7, Math.min(0.7, h.pan)), t, 0.35);
    if (h.k > 0.01) l.idle = 0;
    else if (!l.idle) l.idle = t;
    else if (t - l.idle > 6) { l.src.stop(); l.side.disconnect(); this.loops.delete(bed); } // 다 사라진 바탕은 치운다.
  }
  private call(name: Call): void {
    const b = this.bank.some(`c|${name}`);
    if (!b) return;
    const ctx = this.ctx, src = ctx.createBufferSource(), g = ctx.createGain(), side = ctx.createStereoPanner(), near = name === 'pop', far = FAR.has(name) ? 0.8 : 0.25 + 0.75 * Math.random() ** 1.4;
    src.buffer = b; src.playbackRate.value = 0.94 + Math.random() * 0.12; g.gain.value = near ? this.now.fire.k : far; side.pan.value = near ? this.now.fire.pan : Math.random() * 1.7 - 0.85;
    src.connect(g).connect(side).connect(this.out); src.onended = () => side.disconnect(); src.start();
  }
}
