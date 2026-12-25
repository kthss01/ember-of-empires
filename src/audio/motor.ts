import type { Bank } from './bank';
import { between, blank, hashOf, hiss, loop, loudness, fromDb, pass, peakOf, RATE, ring, scatter, seeded, tone, type Rnd, type Wave } from './dsp';
import type { Floor } from './sfx';

// 바퀴와 엔진. 짧은 돌림 소리를 이어 틀며 빠르기에 따라 높이와 크기를 바꾼다.
// 무엇을 얼마나 틀지는 순수한 함수 drive가 정하고, Motors가 그대로 튼다.

// ---------- 돌림 소리 굽기 ----------

export const TURNS = ['wood', 'heavy', 'groan', 'tire', 'track', 'steam', 'petrol', 'diesel', 'turret'] as const;
export type Turn = (typeof TURNS)[number];
/** 한 번씩 나는 소리를 둥글게 이어 붙인다. 끝을 넘어간 꼬리는 앞에 더해 이음매가 없다. */
function round(name: string, seconds: number, loud: number, make: (out: Wave, r: Rnd) => void, bed?: (out: Wave, r: Rnd) => void): Wave[] {
  const r = seeded(hashOf(`turn.${name}`)), n = Math.round(seconds * RATE), long = blank(seconds + 0.6), y = new Float32Array(n);
  make(long, r);
  for (let i = 0; i < long.length; i++) y[i % n] += long[i];
  if (bed) { const x = blank(seconds + 0.4); bed(x, r); const l = loop(x, 0.4, -24); for (let i = 0; i < n; i++) y[i] += l[i % l.length] * 4; }
  const g = Math.min(fromDb(loud - loudness(y, true)), 0.95 / peakOf(y));
  for (let i = 0; i < n; i++) y[i] *= g;
  return [y];
}
const noise = (out: Wave, r: Rnd, f: number, gain: number, kind: 'low' | 'band' = 'low', q = 0.7): void => hiss(out, r, { len: out.length / RATE, f, q, kind, gain, shape: 'hold', attack: 0.002, release: 0.002 });
/** 터지는 박자: 초당 fire번, 네 번마다 세기가 조금씩 다르다. */
function firing(out: Wave, r: Rnd, seconds: number, fire: number, body: readonly (readonly [number, number, number])[], rough: number): void {
  const force = [1, 0.82, 0.94, 0.76];
  for (let i = 0; i < Math.round(seconds * fire); i++) {
    const t = i / fire, k = force[i % 4] * between(r, 0.94, 1.06);
    ring(out, body, { t, gain: k }); hiss(out, r, { t, len: 0.6 / fire, f: 420, to: 180, kind: 'low', gain: k * rough });
  }
}
const MAKE: Record<Turn, () => Wave[]> = {
  // 나무 바퀴: 굵은 구름, 돌에 튀는 소리, 한 바퀴에 한 번 삐걱
  wood: () => round('wood', 3, -25, (o, r) => { scatter(r, 26, 0, 2.95, t => ring(o, [[between(r, 210, 460), 1, 0.05], [between(r, 560, 900), 0.4, 0.03]], { t, gain: 0.5 * between(r, 0.3, 1) })); for (let k = 0; k < 3; k++) for (let i = 0; i < 9; i++) ring(o, [[610 + i * 9, 1, 0.025], [1390, 0.4, 0.015]], { t: k + 0.3 + i * 0.021, gain: 0.13 }); }, (o, r) => noise(o, r, 240, 1)),
  heavy: () => round('heavy', 4, -21, (o, r) => { scatter(r, 18, 0, 3.9, t => ring(o, [[between(r, 95, 190), 1, 0.12], [between(r, 260, 420), 0.5, 0.06]], { t, gain: between(r, 0.4, 1) })); }, (o, r) => noise(o, r, 130, 1.4)),
  /** 무거운 축이 우는 소리 */
  groan: () => round('groan', 4, -26, (o, r) => { for (const [t0, len, f] of [[0.2, 0.7, 168], [1.5, 0.5, 215], [2.5, 0.9, 150]]) for (let t = 0; t < len; t += between(r, 0.014, 0.024)) ring(o, [[f * (1 + (0.35 * t) / len), 1, 0.04], [f * 2.4, 0.5, 0.025]], { t: t0 + t, gain: Math.sin((Math.PI * t) / len) }); }),
  tire: () => round('tire', 3, -28, (o, r) => scatter(r, 40, 0, 2.95, t => hiss(o, r, { t, len: 0.02, f: between(r, 900, 2600), q: 1.2, gain: 0.3 * r() })), (o, r) => { noise(o, r, 520, 1); noise(o, r, 1500, 0.35, 'band'); }),
  // 무한궤도: 마디가 바퀴에 걸리는 소리가 고르게 이어지고 쇠가 가늘게 운다.
  track: () => round('track', 2, -22, (o, r) => { for (let i = 0; i < 24; i++) { const t = i / 12, m = i % 2 ? 0.9 : 1; ring(o, [[330 * m, 1, 0.05], [780 * m, 0.8, 0.045], [1420 * m, 0.45, 0.03], [2650, 0.25, 0.02]], { t: t + between(r, 0, 0.006), tune: between(r, 0.97, 1.03), gain: between(r, 0.7, 1) }); hiss(o, r, { t, len: 0.03, f: 2400, q: 0.8, gain: 0.35 }); } tone(o, { t: 0.5, len: 0.6, f: 1180, to: 1290, gain: 0.07, attack: 0.25, shape: 'hump', vib: [7, 0.02] }); }, (o, r) => noise(o, r, 190, 1.1)),
  // 증기: 한 바퀴에 네 번 뿜고 쇠막대가 밀고 당긴다.
  steam: () => round('steam', 2, -22, (o, r) => { for (let i = 0; i < 8; i++) { const t = i / 4, k = i % 4 ? 0.75 : 1; hiss(o, r, { t, len: 0.17, f: 1500, to: 520, q: 0.6, gain: k, attack: 0.012 }); hiss(o, r, { t, len: 0.13, f: 260, to: 120, kind: 'low', gain: 0.9 * k }); ring(o, [[410, 1, 0.06], [1130, 0.6, 0.05], [2210, 0.3, 0.03]], { t: t + 0.12, gain: 0.3 }); } }, (o, r) => noise(o, r, 3200, 0.12, 'band')),
  petrol: () => round('petrol', 2, -23, (o, r) => { firing(o, r, 2, 30, [[62, 1, 0.07], [124, 0.7, 0.05], [310, 0.35, 0.02]], 0.7); scatter(r, 50, 0, 1.95, t => ring(o, [[between(r, 1700, 3100), 1, 0.008]], { t, gain: 0.1 })); }),
  diesel: () => round('diesel', 2, -19, (o, r) => { firing(o, r, 2, 22, [[44, 1.2, 0.1], [88, 0.9, 0.07], [205, 0.5, 0.035], [470, 0.25, 0.015]], 1.1); for (let i = 0; i < 44; i++) ring(o, [[1250, 1, 0.012], [2300, 0.5, 0.008]], { t: i / 22 + 0.006, tune: between(r, 0.95, 1.05), gain: 0.16 }); }),
  /** 포탑이 도는 소리: 톱니가 고르게 감긴다. */
  turret: () => round('turret', 1.5, -27, (o, r) => { for (let i = 0; i < 60; i++) ring(o, [[520, 1, 0.02], [1040, 0.5, 0.014]], { t: i / 40, gain: between(r, 0.8, 1) }); tone(o, { len: 1.5, f: 240, wave: 'tri', gain: 0.3, attack: 0.001, release: 0.001, shape: 'hold' }); }),
};
export const bakeTurn = (t: Turn): Wave[] => MAKE[t]().map(w => { const x = new Float32Array(w.length * 2); x.set(w); x.set(w, w.length); return pass(x, 'low', 9000).slice(w.length); }); // 두 번 이어 거른 뒤쪽을 써서 이음매를 지킨다.

// ---------- 빠르기에 따라 ----------

/** 몸의 갈래. 짐승은 발굽 소리를 따로 낸다. */
export type MotorKind = 'cart' | 'chariot' | 'pushed' | 'steam' | 'truck' | 'armour' | 'tank' | 'cannon';
export interface Motion {
  /** 지금 빠르기와 낼 수 있는 가장 빠른 빠르기 (m/s) */
  speed: number; top: number;
  /** 엔진이 켜져 있는가. 바퀴만 있는 것은 상관없다. */
  on: boolean;
  /** 힘을 쓰는 정도 -1(멈추려 함)~1(빨라짐). 언덕을 오르거나 출발할 때 크다. */
  push?: number;
  /** 옆으로 미끄러지는 빠르기, 포탑이 도는 빠르기 (라디안/초) */
  slip?: number; turret?: number; floor?: Floor;
}
export interface Layer { turn: Turn; gain: number; rate: number; /** 이보다 높은 소리를 깎는다 (Hz) */ dull: number }
const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));
/** 바닥마다 구르는 소리의 크기와 밝기 */
const GROUND: Record<Floor, [number, number]> = { stone: [1.15, 1], wood: [1.2, 0.75], grass: [0.8, 0.5], leaf: [0.85, 0.55], sand: [0.75, 0.4], water: [0.7, 0.35] };
/** 단을 바꾸며 달리는 엔진의 회전 0~1. 한 단의 끝에 가까울수록 높이 돌고, 단이 바뀌면 뚝 내려간다. */
export function revs(x: number, gears: readonly number[]): number {
  let from = 0;
  for (const to of gears) { if (x <= to) return from ? 0.42 + 0.58 * ((x - from) / (to - from)) : x / to; from = to; }
  return 1;
}
const ENGINE: Partial<Record<MotorKind, { turn: Turn; gain: number; gears: readonly number[]; low: number; high: number }>> = {
  truck: { turn: 'petrol', gain: 0.9, gears: [0.22, 0.5, 1], low: 0.72, high: 2 }, armour: { turn: 'petrol', gain: 1, gears: [0.28, 0.6, 1], low: 0.6, high: 1.7 }, tank: { turn: 'diesel', gain: 1, gears: [0.4, 1], low: 0.7, high: 1.55 },
};
const ROLL: Record<MotorKind, { turn: Turn; gain: number; /** 이 빠르기에서 구운 높이 그대로 */ base: number }> = {
  cart: { turn: 'wood', gain: 0.9, base: 3.4 }, chariot: { turn: 'wood', gain: 1, base: 5.5 }, pushed: { turn: 'heavy', gain: 1, base: 2 }, cannon: { turn: 'heavy', gain: 0.85, base: 2.6 },
  steam: { turn: 'heavy', gain: 0.7, base: 4 }, truck: { turn: 'tire', gain: 0.9, base: 7 }, armour: { turn: 'tire', gain: 1, base: 6 }, tank: { turn: 'track', gain: 1.1, base: 4 },
};
/** 이 빠르기에서 나는 소리들. 빠를수록 높고 크며, 멈추면 바퀴는 조용하고 엔진은 낮게 돈다. */
export function drive(kind: MotorKind, m: Motion): Layer[] {
  const v = Math.abs(m.speed), x = clamp(v / Math.max(0.1, m.top), 0, 1.15), push = clamp(m.push ?? 0, -1, 1), out: Layer[] = [], roll = ROLL[kind], [loud, bright] = GROUND[m.floor ?? 'grass'];
  if (v > 0.12) {
    const go = clamp(v / roll.base, 0, 2);
    out.push({ turn: roll.turn, gain: roll.gain * loud * clamp(go * 1.6) * (0.45 + 0.4 * Math.sqrt(go)), rate: clamp(0.5 + 0.5 * go, 0.5, 1.6), dull: (1800 + 6500 * clamp(go / 1.6)) * (0.5 + 0.5 * bright) });
    if (kind === 'pushed' || kind === 'cannon') out.push({ turn: 'groan', gain: clamp(go * 2) * (0.45 + 0.4 * Math.max(0, push)), rate: clamp(0.75 + 0.3 * go, 0.7, 1.3), dull: 5000 });
  }
  const e = ENGINE[kind];
  if (m.on && e) { const spin = revs(clamp(x), e.gears), work = clamp(0.55 + 0.3 * spin + 0.25 * push, 0.35, 1.1); out.push({ turn: e.turn, gain: e.gain * work, rate: e.low + (e.high - e.low) * clamp(spin + 0.12 * Math.max(0, push) * (1 - spin)), dull: 900 + 5200 * clamp(0.35 * spin + 0.5 * work) }); }
  // 증기는 바퀴와 곧장 이어져 빠르기만큼 자주 뿜는다. 서 있으면 새는 김만 남는다.
  if (m.on && kind === 'steam') out.push({ turn: 'steam', gain: v > 0.12 ? clamp(0.55 + 0.35 * push + 0.2 * x, 0.3, 1.1) : 0.22, rate: clamp(0.4 + 1.5 * x, 0.4, 1.9), dull: v > 0.12 ? 3200 + 4200 * x : 1800 });
  const turn = Math.abs(m.turret ?? 0);
  if (turn > 0.03) out.push({ turn: 'turret', gain: clamp(turn * 1.4, 0.2, 0.8), rate: clamp(0.7 + turn * 0.6, 0.7, 1.5), dull: 5000 });
  return out;
}

// ---------- 틀기 ----------

/** 소리가 놓이는 자리 */
export interface Spot { gain: number; pan: number; dull: number }
interface Loop { src: AudioBufferSourceNode; low: BiquadFilterNode; g: GainNode }
interface Running { side: StereoPannerNode; loops: Map<Turn, Loop>; speed: number; push: number; at: number }
/** 한꺼번에 소리를 내는 탈것의 수. 가까운 것부터 고른다. */
export const NEAREST = 4;

/** 탈것마다 돌림 소리를 이어 튼다. 1초에 열 번쯤 부르면 된다. */
export class Motors {
  private live = new Map<number, Running>();
  constructor(private ctx: BaseAudioContext, private bank: Bank, private out: AudioNode) {}
  /** 이번에 나와야 할 탈것 모두를 준다. 빠진 것은 스르르 멈춘다. */
  set(rides: readonly { id: number; kind: MotorKind; motion: Motion; spot: Spot }[]): void {
    const t = this.ctx.currentTime, pick = [...rides].filter(r => r.spot.gain > 0.015).sort((a, b) => b.spot.gain - a.spot.gain).slice(0, NEAREST), ids = new Set(pick.map(r => r.id));
    for (const [id, l] of this.live) if (!ids.has(id)) { for (const turn of [...l.loops.keys()]) this.drop(l, turn, t); const side = l.side; this.live.delete(id); setTimeout(() => side.disconnect(), 1500); }
    for (const r of pick) {
      let l = this.live.get(r.id);
      if (!l) { const side = this.ctx.createStereoPanner(); side.pan.value = r.spot.pan; side.connect(this.out); l = { side, loops: new Map(), speed: r.motion.speed, push: 0, at: t }; this.live.set(r.id, l); }
      // 힘을 쓰는 정도를 주지 않으면 빠르기가 바뀌는 것에서 짐작한다.
      const dt = t - l.at;
      if (dt > 0.02) { const pull = (Math.abs(r.motion.speed) - Math.abs(l.speed)) / dt / 3; l.push += (clamp(pull, -1, 1) - l.push) * Math.min(1, dt * 5); l.speed = r.motion.speed; l.at = t; }
      const layers = drive(r.kind, { ...r.motion, push: r.motion.push ?? l.push });
      l.side.pan.setTargetAtTime(r.spot.pan, t, 0.08);
      for (const turn of [...l.loops.keys()]) if (!layers.some(x => x.turn === turn)) this.drop(l, turn, t);
      for (const x of layers) {
        const k = l.loops.get(x.turn) ?? this.begin(l, x, t);
        if (!k) continue;
        k.g.gain.setTargetAtTime(x.gain * r.spot.gain, t, 0.1); k.src.playbackRate.setTargetAtTime(x.rate, t, 0.09); k.low.frequency.setTargetAtTime(Math.min(x.dull, r.spot.dull), t, 0.1);
      }
    }
  }
  private begin(l: Running, x: Layer, t: number): Loop | null {
    const b = this.bank.get(`m|${x.turn}`);
    if (!b) return null;
    const src = this.ctx.createBufferSource(), low = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    src.buffer = b; src.loop = true; src.playbackRate.value = x.rate; low.type = 'lowpass'; low.Q.value = 0.4; low.frequency.value = x.dull; g.gain.value = 0;
    src.connect(low).connect(g).connect(l.side); src.start(t, Math.random() * b.duration);
    const k = { src, low, g }; l.loops.set(x.turn, k);
    return k;
  }
  private drop(l: Running, turn: Turn, t: number): void {
    const k = l.loops.get(turn)!;
    l.loops.delete(turn); k.g.gain.cancelScheduledValues(t); k.g.gain.setTargetAtTime(0, t, 0.12); k.src.stop(t + 0.9); k.src.onended = () => k.g.disconnect();
  }
  get count(): number { let n = 0; for (const l of this.live.values()) n += l.loops.size; return n; }
}
