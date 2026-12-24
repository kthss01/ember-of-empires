import { between, blank, finish, hashOf, hiss, loop, pass, RATE, scatter, seeded, throat, tone, type Rnd, type Wave } from './dsp';

// 자연의 소리. bed는 끊김 없이 이어 트는 바탕이고, call은 한 번씩 우는 소리다.
export const BEDS = ['wind', 'leaves', 'river', 'ford', 'sea', 'fire', 'rain', 'pour', 'insects'] as const;
export type Bed = (typeof BEDS)[number];
/** 새 이름은 지어낸 것이다. 실제 새의 녹음이나 악보를 옮기지 않았다. */
export const CALLS = ['bird.trill', 'bird.whistle', 'bird.chatter', 'bird.pair', 'bird.dove', 'bird.water', 'bird.rook', 'cricket', 'katydid', 'frog', 'owl', 'pop', 'drip', 'thunder.near', 'thunder.far', 'gust'] as const;
export type Call = (typeof CALLS)[number];

/** 두 귀에 서로 다른 잡음을 넣어 넓게 들리게 한다. */
const wide = (seconds: number, blend: number, loud: number, make: (out: Wave, r: Rnd, side: number) => void, name: string): Wave[] =>
  [0, 1].map(side => { const out = blank(seconds + blend); make(out, seeded(hashOf(name) + side * 101), side); return loop(out, blend, loud); });
/** 느리게 흔들리는 0~1의 값. 바람과 물의 굽이치는 크기에 쓴다. */
function sway(r: Rnd, n: number, every: number): (i: number) => number {
  const step = Math.max(1, Math.round(every * RATE)), v = Array.from({ length: Math.ceil(n / step) + 2 }, () => r());
  return i => { const x = i / step, k = Math.floor(x), u = x - k, s = u * u * (3 - 2 * u); return v[k] * (1 - s) + v[k + 1] * s; };
}
const steady = (out: Wave, r: Rnd, f: number, q: number, gain: number, kind: 'band' | 'low' | 'high' = 'band'): void => { const x = blank(out.length / RATE); hiss(x, r, { len: out.length / RATE, f, q, gain, kind, shape: 'hold', attack: 0.001, release: 0.001 }); for (let i = 0; i < out.length; i++) out[i] += x[i]; };
const swell = (out: Wave, r: Rnd, every: number, low: number): void => { const s = sway(r, out.length, every); for (let i = 0; i < out.length; i++) out[i] *= low + (1 - low) * s(i); };
const bubble = (out: Wave, r: Rnd, t: number, from: number, to: number, gain: number): void => { const f = between(r, from, to); tone(out, { t, len: between(r, 0.03, 0.08), f, to: f * between(r, 1.2, 1.8), gain: gain * between(r, 0.3, 1), attack: 0.006 }); };
const drops = (out: Wave, r: Rnd, perSecond: number, from: number, to: number, gain: number): void => scatter(r, Math.round((perSecond * out.length) / RATE), 0, out.length / RATE - 0.03, t => hiss(out, r, { t, len: between(r, 0.006, 0.02), f: between(r, from, to), q: 1.5, gain: gain * r() ** 2 }));

export const LOOPS: Record<Bed, { seconds: number; make: () => Wave[] }> = {
  wind: { seconds: 11, make: () => wide(11, 1.5, -30, (o, r) => { const hum = blank(o.length / RATE); steady(o, r, 260, 0.7, 1); swell(o, r, 1.6, 0.45); steady(hum, r, 720, 2.2, 0.35); swell(hum, r, 0.9, 0.05); for (let i = 0; i < o.length; i++) o[i] += hum[i]; }, 'wind') },
  leaves: { seconds: 9, make: () => wide(9, 1.2, -32, (o, r) => { steady(o, r, 3600, 0.6, 0.7); swell(o, r, 0.7, 0.15); const x = blank(o.length / RATE); drops(x, r, 90, 2600, 6800, 0.9); swell(x, r, 0.7, 0.1); for (let i = 0; i < o.length; i++) o[i] += x[i]; }, 'leaves') },
  river: { seconds: 9, make: () => wide(9, 1.2, -28, (o, r) => { steady(o, r, 480, 0.6, 0.8, 'low'); steady(o, r, 1500, 0.8, 0.35); swell(o, r, 0.5, 0.65); scatter(r, 150, 0, 9.9, t => bubble(o, r, t, 260, 900, 0.5)); }, 'river') },
  ford: { seconds: 8, make: () => wide(8, 1, -27, (o, r) => { steady(o, r, 1900, 0.6, 0.55); steady(o, r, 4200, 0.7, 0.2); swell(o, r, 0.3, 0.55); scatter(r, 330, 0, 8.7, t => bubble(o, r, t, 420, 2100, 0.6)); }, 'ford') },
  sea: { // 물결이 밀려와 부서지고 쓸려 나간다. 간격이 고르지 않은 물결 셋
    seconds: 22, make: () => wide(22, 2, -27, (o, r, side) => {
      steady(o, r, 170, 0.7, 0.35, 'low');
      for (const [t0, k] of [[0.5, 0.9], [7.6, 1], [15.4, 0.75]]) { const t = t0 + side * 0.25; hiss(o, r, { t, len: 4.6, f: 300, to: 1100, q: 0.5, gain: 0.8 * k, attack: 2.7, shape: 'hump' }); hiss(o, r, { t: t + 2.3, len: 4.2, f: 3600, to: 1500, q: 0.6, gain: 0.55 * k, attack: 0.7, shape: 'hump' }); }
    }, 'sea'),
  },
  fire: { seconds: 7, make: () => { const r = seeded(hashOf('fire')), o = blank(7.8); steady(o, r, 230, 0.6, 0.5, 'low'); swell(o, r, 0.25, 0.4); drops(o, r, 26, 1200, 5200, 4); scatter(r, 9, 0, 7.6, t => { hiss(o, r, { t, len: 0.03, f: between(r, 700, 1900), q: 1, gain: 2.6 }); drops(o.subarray(Math.round(t * RATE), Math.round((t + 0.12) * RATE)), r, 90, 2400, 6500, 2); }); return [loop(o, 0.8, -29)]; } },
  rain: { seconds: 8, make: () => wide(8, 1, -29, (o, r) => { steady(o, r, 5200, 0.5, 0.35); steady(o, r, 1500, 0.6, 0.14); drops(o, r, 420, 1800, 7000, 1.6); }, 'rain') },
  pour: { seconds: 8, make: () => wide(8, 1, -25, (o, r) => { steady(o, r, 2600, 0.45, 0.8); steady(o, r, 480, 0.7, 0.4, 'low'); swell(o, r, 0.8, 0.75); drops(o, r, 500, 900, 5200, 1.8); }, 'pour') },
  insects: { // 멀리 깔리는 풀벌레 떼
    seconds: 9, make: () => wide(9, 1.2, -38, (o, r) => { for (let k = 0; k < 7; k++) { const f = between(r, 3300, 5600), rate = between(r, 11, 24), g = between(r, 0.3, 1); let t = r() * 0.8; while (t < 9.6) { const n = 6 + Math.floor(r() * 14); for (let i = 0; i < n && t + i / rate < 10; i++) tone(o, { t: t + i / rate, len: 0.6 / rate, f, gain: g, attack: 0.2 / rate, shape: 'hump' }); t += n / rate + between(r, 0.15, 1.1); } } }, 'insects'),
  },
};

/** 새의 한 음: 높이가 휘는 맑은 소리 */
const chirp = (o: Wave, t: number, len: number, from: number, to: number, gain: number, vib?: [number, number]): void => { tone(o, { t, len, f: from, to, gain, attack: len * 0.3, shape: 'hump', vib }); tone(o, { t, len, f: from * 2, to: to * 2, gain: gain * 0.1, attack: len * 0.3, shape: 'hump' }); };
const VOICE: Record<Call, [loud: number, takes: number, seconds: number, make: (o: Wave, r: Rnd, v: number) => void]> = {
  'bird.trill': [-26, 4, 2, (o, r) => { const f = between(r, 3300, 4100), n = 9 + Math.floor(r() * 8); chirp(o, 0, 0.14, f * 0.8, f * 1.05, 0.7); for (let i = 0; i < n; i++) chirp(o, 0.2 + i * 0.075, 0.055, f * (1.1 - i * 0.012), f * (0.92 - i * 0.012), 0.6 + 0.4 * Math.sin((Math.PI * i) / n)); }],
  'bird.whistle': [-26, 4, 2.2, (o, r) => { const f = between(r, 2100, 2700), step = [1, 1.19, 0.84, 1.33, 0.94]; let t = 0; for (let i = 0; i < 3 + Math.floor(r() * 2); i++) { const len = between(r, 0.16, 0.42), a = f * step[Math.floor(r() * 5)]; chirp(o, t, len, a, a * between(r, 0.9, 1.14), 0.9, [9, 0.008]); t += len + between(r, 0.03, 0.14); } }],
  'bird.chatter': [-28, 4, 1.6, (o, r) => { let t = 0; for (let i = 0; i < 7 + r() * 6; i++) { const f = between(r, 3600, 5600); chirp(o, t, 0.045, f, f * between(r, 0.65, 1.3), between(r, 0.5, 1)); t += between(r, 0.07, 0.15); } }],
  'bird.pair': [-27, 3, 1.5, (o, r) => { const f = between(r, 2900, 3500); for (const t of [0, 0.62]) { chirp(o, t, 0.17, f * 1.22, f * 1.18, 0.9); chirp(o, t + 0.2, 0.24, f, f * 0.97, 0.8); } }],
  'bird.dove': [-29, 3, 2.6, (o, r) => { const f = between(r, 430, 500); for (const [t, len, k] of [[0, 0.24, 0.9], [0.36, 0.62, 1.12], [1.12, 0.3, 0.94], [1.52, 0.3, 0.94]]) tone(o, { t, len, f: f * k * 0.95, to: f * k, gain: 0.8, attack: len * 0.35, shape: 'hump', trem: [23, 0.25] }); }],
  'bird.water': [-28, 3, 1.4, (o, r) => { for (let i = 0; i < 3; i++) { const f = between(r, 1500, 1750); chirp(o, i * 0.3, 0.2, f, f * 1.45, 0.9); } }],
  'bird.rook': [-29, 3, 1.4, (o, r) => { for (const t of [0, between(r, 0.42, 0.55)]) throat(o, r, { t, len: 0.3, gain: 1, attack: 0.04, pitch: [430, 390, 340], mouth: [[1150, 3, 1], [1900, 4, 0.8], [3000, 5, 0.3]], breath: 0.4, rough: 1, purr: [62, 0.6] }); }],
  cricket: [-33, 4, 1.2, (o, r) => { const f = between(r, 4000, 4700); for (let c = 0; c < 3; c++) for (let i = 0; i < 4; i++) tone(o, { t: c * 0.34 + i * 0.042, len: 0.034, f, to: f * 0.985, gain: 0.6 + i * 0.13, attack: 0.012, shape: 'hump' }); }],
  katydid: [-35, 3, 1.9, (o, r) => { const f = between(r, 5400, 6600), rate = between(r, 28, 40); for (let i = 0; i < 1.6 * rate; i++) tone(o, { t: i / rate, len: 0.7 / rate, f, gain: Math.sin((Math.PI * i) / (1.6 * rate)), attack: 0.25 / rate, shape: 'hump' }); }],
  frog: [-29, 3, 1, (o, r) => { for (const t of r() < 0.5 ? [0] : [0, 0.4]) throat(o, r, { t, len: 0.3, gain: 1, attack: 0.05, shape: 'hump', pitch: [between(r, 105, 150), 170], mouth: [[620, 4, 1], [1450, 5, 0.6], [2300, 6, 0.15]], breath: 0.08, rough: 0.2, purr: [34, 0.85] }); }],
  owl: [-30, 2, 2.6, (o, r, v) => { const f = v ? 345 : 372; for (const [t, len] of v ? [[0, 0.5], [0.9, 0.22], [1.2, 0.8]] : [[0, 0.24], [0.4, 0.24], [0.86, 0.95]]) { tone(o, { t, len, f: f * 0.95, to: f, bend: 0.3, gain: 0.9, attack: len * 0.3, shape: 'hump', vib: [6, 0.008] }); hiss(o, r, { t, len, f: 500, q: 1.5, gain: 0.06, attack: len * 0.3, shape: 'hump' }); } }],
  pop: [-27, 4, 0.5, (o, r) => { hiss(o, r, { len: 0.02, f: between(r, 900, 2200), q: 1, gain: 1.4 }); scatter(r, 9, 0.01, 0.3, (t, k) => hiss(o, r, { t, len: 0.012, f: between(r, 2200, 6200), q: 1.6, gain: 0.7 * (1 - k) })); }],
  drip: [-33, 4, 0.3, (o, r) => { const f = between(r, 750, 1500); tone(o, { len: 0.06, f, to: f * 1.8, gain: 1, attack: 0.005 }); hiss(o, r, { len: 0.012, f: 4200, q: 1, gain: 0.5 }); }],
  'thunder.near': [-14, 2, 5.5, (o, r) => { for (let i = 0; i < 7; i++) hiss(o, r, { t: r() * 0.25, len: 0.12, f: between(r, 1200, 3600), to: 500, q: 0.6, gain: between(r, 0.6, 1.3) }); rumble(o, r, 0.05, 5, 1.2); }],
  'thunder.far': [-22, 3, 7, (o, r) => rumble(o, r, 0, 6.6, 1)],
  gust: [-28, 3, 4.6, (o, r) => { hiss(o, r, { len: 4.4, f: 260, to: 480, q: 0.9, gain: 1, attack: 1.9, shape: 'hump' }); hiss(o, r, { t: 0.2, len: 4, f: 620, to: 980, q: 3, gain: 0.3, attack: 1.9, shape: 'hump' }); }],
};
function rumble(o: Wave, r: Rnd, t: number, len: number, gain: number): void {
  for (let i = 0; i < 9; i++) { const at = t + (i ? r() ** 1.4 * len * 0.6 : 0); hiss(o, r, { t: at, len: Math.min(len - at + t, between(r, 1.2, 2.8)), f: between(r, 90, 260), to: 60, kind: 'low', gain: gain * between(r, 0.4, 1), attack: between(r, 0.02, 0.4), shape: 'hump' }); }
  o.set(pass(o, 'low', 2600));
}
export const callTakes = (c: Call): number => VOICE[c][1];
export const callLoud = (c: Call): number => VOICE[c][0];
export function bakeCall(c: Call, v: number): Wave { const [loud, , seconds, make] = VOICE[c], o = blank(seconds); make(o, seeded(hashOf(c) + v * 7919), v); return finish(o, loud); }
