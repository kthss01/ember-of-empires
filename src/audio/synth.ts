// 모든 소리는 이 프로젝트에서 파형을 직접 합성한 것이다. 녹음이나 기존 곡의 선율은 쓰지 않는다.
export type Sfx =
  | 'wood' | 'stone' | 'food' | 'hammer' | 'fight'
  | 'complete' | 'collapse' | 'stored' | 'place' | 'attacked' | 'heroDown'
  | 'select' | 'order' | 'deny' | 'goal' | 'era' | 'warning' | 'siege' | 'peace';

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(ctx: BaseAudioContext): AudioBuffer {
  let b = noises.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noises.set(ctx, b);
  }
  return b;
}

/** 빠르게 커졌다가 사라지는 크기 곡선 */
function envelope(ctx: BaseAudioContext, out: AudioNode, t: number, peak: number, attack: number, length: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  g.connect(out);
  return g;
}
export function tone(ctx: BaseAudioContext, out: AudioNode, t: number, o: { f: number; to?: number; type?: OscillatorType; peak: number; attack?: number; length: number }): void {
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.f, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + o.length);
  osc.connect(envelope(ctx, out, t, o.peak, o.attack ?? 0.004, o.length));
  osc.start(t); osc.stop(t + o.length + 0.02);
}
export function burst(ctx: BaseAudioContext, out: AudioNode, t: number, o: { f: number; to?: number; q?: number; type?: BiquadFilterType; peak: number; attack?: number; length: number }): void {
  const src = ctx.createBufferSource(), flt = ctx.createBiquadFilter();
  src.buffer = noise(ctx); src.loop = true;
  flt.type = o.type ?? 'bandpass'; flt.Q.value = o.q ?? 1;
  flt.frequency.setValueAtTime(o.f, t);
  if (o.to) flt.frequency.exponentialRampToValueAtTime(o.to, t + o.length);
  src.connect(flt).connect(envelope(ctx, out, t, o.peak, o.attack ?? 0.002, o.length));
  src.start(t, Math.random() * 0.8); src.stop(t + o.length + 0.02);
}

/** 이 게임의 음계. 다섯 음만 써서 어떤 순서로 울려도 부딪히지 않는다. */
const ROOT = 146.83, SCALE = [0, 3, 5, 7, 10];
export const note = (step: number) => ROOT * 2 ** ((SCALE[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5)) / 12);

export function playSfx(ctx: BaseAudioContext, out: AudioNode, name: Sfx, t: number): void {
  const v = 0.92 + Math.random() * 0.16; // 같은 소리가 기계처럼 반복되지 않게 높이를 조금 흔든다.
  switch (name) {
    case 'wood':
      burst(ctx, out, t, { f: 1100 * v, to: 420, q: 1.6, peak: 0.7, length: 0.09 });
      tone(ctx, out, t, { f: 190 * v, to: 95, type: 'triangle', peak: 0.55, length: 0.14 });
      break;
    case 'stone':
      burst(ctx, out, t, { f: 3600 * v, q: 0.8, peak: 0.4, length: 0.05 });
      for (const [f, p] of [[1240, 0.2], [2130, 0.13], [3470, 0.08]]) tone(ctx, out, t, { f: f * v, peak: p, length: 0.16 });
      break;
    case 'food':
      burst(ctx, out, t, { f: 2600 * v, to: 4200, q: 0.7, peak: 0.24, attack: 0.03, length: 0.13 });
      burst(ctx, out, t + 0.08, { f: 1900 * v, q: 0.9, peak: 0.16, attack: 0.01, length: 0.08 });
      break;
    case 'hammer':
      burst(ctx, out, t, { f: 760 * v, q: 1.5, peak: 1.3, length: 0.07 });
      tone(ctx, out, t, { f: 330 * v, to: 210, type: 'triangle', peak: 0.4, length: 0.09 });
      break;
    case 'fight':
      burst(ctx, out, t, { f: 900 * v, to: 2800, q: 1.1, peak: 0.28, attack: 0.05, length: 0.12 });
      burst(ctx, out, t + 0.09, { f: 2400 * v, q: 3, peak: 0.42, length: 0.07 });
      tone(ctx, out, t + 0.09, { f: 150 * v, to: 70, type: 'triangle', peak: 0.5, length: 0.13 });
      break;
    case 'complete':
      [0, 2, 5].forEach((s, i) => tone(ctx, out, t + i * 0.11, { f: note(s + 5), type: 'triangle', peak: 0.32, attack: 0.01, length: 0.6 }));
      tone(ctx, out, t, { f: note(0), to: note(0) * 0.98, peak: 0.3, length: 0.5 });
      break;
    case 'collapse':
      burst(ctx, out, t, { f: 520, to: 90, type: 'lowpass', peak: 0.95, attack: 0.02, length: 0.9 });
      for (const d of [0.07, 0.19, 0.34]) burst(ctx, out, t + d, { f: 700 * v, q: 1.4, peak: 0.35, length: 0.1 });
      break;
    case 'stored':
      tone(ctx, out, t, { f: 150, to: 88, peak: 0.5, length: 0.13 });
      tone(ctx, out, t + 0.05, { f: note(7), type: 'triangle', peak: 0.16, length: 0.2 });
      break;
    case 'place':
      tone(ctx, out, t, { f: 120, to: 62, peak: 0.7, length: 0.2 });
      burst(ctx, out, t, { f: 480, q: 0.8, peak: 0.3, length: 0.1 });
      break;
    case 'attacked':
      for (const d of [0, 0.2]) tone(ctx, out, t + d, { f: note(1), to: note(0), type: 'sawtooth', peak: 0.17, attack: 0.015, length: 0.19 });
      break;
    case 'heroDown':
      tone(ctx, out, t, { f: note(5), to: note(-3), type: 'triangle', peak: 0.4, attack: 0.02, length: 0.95 });
      break;
    case 'select': tone(ctx, out, t, { f: note(6), type: 'triangle', peak: 0.18, length: 0.08 }); break;
    case 'order':
      tone(ctx, out, t, { f: note(3), type: 'triangle', peak: 0.3, length: 0.12 });
      tone(ctx, out, t + 0.075, { f: note(6), type: 'triangle', peak: 0.3, length: 0.18 });
      break;
    case 'deny': for (const d of [0, 0.1]) tone(ctx, out, t + d, { f: 116, type: 'square', peak: 0.12, length: 0.08 }); break;
    case 'goal': [4, 6, 9].forEach((s, i) => tone(ctx, out, t + i * 0.08, { f: note(s + 1), peak: 0.24, attack: 0.006, length: 0.45 })); break;
    case 'era':
      [0, 3, 5, 7, 10].forEach((s, i) => tone(ctx, out, t + i * 0.16, { f: note(s), type: 'triangle', peak: 0.3, attack: 0.02, length: 1.3 }));
      burst(ctx, out, t, { f: 300, to: 2400, q: 0.6, peak: 0.22, attack: 0.7, length: 1.1 });
      break;
    case 'warning': for (const d of [0, 0.75]) horn(ctx, out, t + d, note(-5), 0.6); break;
    case 'siege':
      for (const d of [0, 0.3, 0.6, 0.75]) { tone(ctx, out, t + d, { f: 92, to: 44, peak: 0.85, length: 0.26 }); burst(ctx, out, t + d, { f: 260, q: 0.7, peak: 0.25, length: 0.09 }); }
      horn(ctx, out, t + 0.95, note(-3), 1.1);
      break;
    case 'peace': [7, 5, 2].forEach((s, i) => tone(ctx, out, t + i * 0.24, { f: note(s), type: 'triangle', peak: 0.24, attack: 0.03, length: 0.9 })); break;
  }
}

/** 짐승 뿔을 부는 듯한 낮은 소리 */
function horn(ctx: BaseAudioContext, out: AudioNode, t: number, f: number, length: number): void {
  const low = ctx.createBiquadFilter();
  low.type = 'lowpass'; low.frequency.setValueAtTime(260, t); low.frequency.linearRampToValueAtTime(900, t + length * 0.4);
  low.connect(out);
  for (const d of [0.994, 1.006]) tone(ctx, low, t, { f: f * d * 2, type: 'sawtooth', peak: 0.26, attack: 0.09, length });
  tone(ctx, low, t, { f, type: 'triangle', peak: 0.3, attack: 0.09, length });
}
