import { between, blank, finish, hashOf, hiss, pass, pluck, ring, scatter, seeded, tone, type Rnd, type Wave } from './dsp';

// 악기. 실제 유물의 크기와 재료에서 짐작한 느낌을 흉내 낸 것이고, 옛 소리를 되살렸다는 뜻은 아니다.
/** 음높이가 있는 악기: 줄(lyre harp silk bass), 부는 것(reeds flute clay horn shell trumpet), 두드리는 것(bell chime slit), 바탕(hum). 뒤 시대의 것: 증기 풍금(bellows), 전자음(glass spark) */
export const PITCHED = ['lyre', 'harp', 'silk', 'bass', 'reeds', 'flute', 'clay', 'horn', 'shell', 'trumpet', 'bell', 'chime', 'slit', 'hum', 'bellows', 'glass', 'spark'] as const;
export const DRUMS = ['great', 'skin', 'frame', 'rim', 'rattle', 'sistrum', 'clap', 'wood', 'cymbal', 'piston', 'anvil', 'kick', 'tick'] as const;
export type Pitched = (typeof PITCHED)[number];
export type Drum = (typeof DRUMS)[number];
export type Inst = Pitched | Drum;
export const isDrum = (i: Inst): i is Drum => (DRUMS as readonly string[]).includes(i);
export const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);

type Make = (o: Wave, r: Rnd, f: number) => void;
/** 배음을 하나씩 쌓는다. 높은 배음은 늦게 열리고 먼저 닫혀, 세게 불 때만 밝아진다. */
function stack(o: Wave, f: number, len: number, parts: number[], opt: { attack: number; release: number; open?: number; scoop?: number; vib?: [number, number]; gain?: number }): void {
  parts.forEach((a, k) => { if (a && f * (k + 1) < 14000) tone(o, { len: len * (1 - k * 0.012), f: f * (k + 1) * (1 - (opt.scoop ?? 0)), to: f * (k + 1), bend: 0.045, gain: a * (opt.gain ?? 1), attack: opt.attack * (1 + k * (opt.open ?? 0)), release: opt.release, shape: 'hold', vib: opt.vib }); });
}
const body = (o: Wave, peaks: [number, number, number][]): void => { const parts = peaks.map(([f, q, g]) => { const y = pass(o, 'band', f, q); return { y, g }; }); for (let i = 0; i < o.length; i++) { let s = o[i]; for (const p of parts) s += p.y[i] * p.g; o[i] = s; } };

/** 악기마다: 길이(초), 크기(dB), 낼 수 있는 낮은 음과 높은 음(midi), 만드는 법 */
const KIT: Record<Pitched, [seconds: number, loud: number, low: number, high: number, make: Make]> = {
  lyre: [2, -18, 45, 84, (o, r, f) => { pluck(o, r, { f, gain: 0.7, bright: 0.55, hold: 1.5, spot: 0.22 }); body(o, [[310, 2, 0.6], [720, 2.5, 0.35]]); hiss(o, r, { len: 0.012, f: 2600, q: 1, gain: 0.1 }); }],
  harp: [2.8, -18, 40, 88, (o, r, f) => { pluck(o, r, { f, gain: 0.7, bright: 0.3, hold: 2.6, spot: 0.42 }); body(o, [[190, 1.5, 0.7], [430, 2, 0.3]]); }],
  silk: [3, -18, 36, 84, (o, r, f) => { pluck(o, r, { f, gain: 0.7, bright: 0.42, hold: 2.8, spot: 0.11 }); body(o, [[240, 2, 0.5], [560, 3, 0.3]]); hiss(o, r, { len: 0.05, f: 1500, to: 2600, q: 2, gain: 0.05, attack: 0.02, shape: 'hump' }); }],
  bass: [1.9, -17, 24, 60, (o, r, f) => { pluck(o, r, { f, gain: 0.8, bright: 0.22, hold: 1.6, spot: 0.3 }); tone(o, { len: 0.7, f, gain: 0.35, attack: 0.006 }); }],
  reeds: [2.6, -20, 48, 86, (o, r, f) => { for (const [d, g] of [[1, 0.5], [1.0035, 0.4]]) tone(o, { len: 2.5, f: f * d * 0.985, to: f * d, bend: 0.03, wave: 'saw', gain: g, attack: 0.035, release: 0.12, shape: 'hold', vib: [5.1, 0.0035] }); const x = pass(o, 'low', Math.min(5200, f * 9), 0.7); o.set(x); body(o, [[980, 2.5, 0.9], [1900, 3, 0.5]]); hiss(o, r, { len: 2.4, f: 2400, q: 0.8, gain: 0.02, attack: 0.05, shape: 'hold' }); }],
  flute: [2.8, -20, 50, 90, (o, r, f) => { stack(o, f, 2.7, [0.9, 0.2, 0.1, 0.03], { attack: 0.06, release: 0.18, scoop: 0.008, open: 0.4, vib: [4.7, 0.005] }); hiss(o, r, { len: 2.6, f, q: 5, gain: 0.14, attack: 0.07, shape: 'hold', release: 0.2 }); hiss(o, r, { len: 0.09, f: f * 2.1, q: 1.4, gain: 0.2, attack: 0.02 }); }],
  clay: [2.4, -20, 55, 91, (o, r, f) => { for (const [d, g] of [[1, 0.6], [1.0045, 0.45]]) stack(o, f * d, 2.3, [1, 0.03, 0.07], { attack: 0.045, release: 0.13, scoop: 0.012, vib: [5.4, 0.004], gain: g }); hiss(o, r, { len: 2.2, f: f * 1.5, q: 1.2, gain: 0.06, attack: 0.05, shape: 'hold', release: 0.15 }); }],
  horn: [2.8, -17, 34, 74, (o, r, f) => { stack(o, f, 2.7, [0.8, 1, 0.85, 0.6, 0.42, 0.28, 0.18, 0.11, 0.06], { attack: 0.07, release: 0.22, scoop: 0.022, open: 0.38, vib: [4.4, 0.0025], gain: 0.4 }); hiss(o, r, { len: 0.12, f: f * 3, q: 1, gain: 0.08, attack: 0.03 }); body(o, [[420, 1.2, 0.5]]); }],
  shell: [2.9, -17, 34, 74, (o, r, f) => { stack(o, f, 2.8, [1, 0.62, 0.3, 0.1, 0.05], { attack: 0.13, release: 0.3, scoop: 0.045, open: 0.3, vib: [3.6, 0.003], gain: 0.5 }); hiss(o, r, { len: 2.6, f: f * 2, q: 1.5, gain: 0.07, attack: 0.15, shape: 'hold', release: 0.3 }); body(o, [[360, 1.5, 0.6]]); }],
  trumpet: [2, -18, 48, 82, (o, _r, f) => { stack(o, f, 1.9, [0.6, 0.9, 1, 0.85, 0.7, 0.5, 0.36, 0.24, 0.15, 0.09], { attack: 0.035, release: 0.12, scoop: 0.02, open: 0.25, vib: [5, 0.003], gain: 0.32 }); body(o, [[1300, 1.4, 0.4]]); }],
  bell: [2.6, -20, 48, 90, (o, r, f) => { ring(o, [[f, 1, 1.9], [f * 1.006, 0.35, 1.6], [f * 1.5, 0.28, 0.8], [f * 2.42, 0.4, 0.7], [f * 3.31, 0.2, 0.4], [f * 4.7, 0.12, 0.2]], { gain: 0.6 }); hiss(o, r, { len: 0.012, f: 2600, q: 1, gain: 0.16 }); }],
  chime: [1.6, -21, 60, 96, (o, r, f) => { ring(o, [[f, 1, 1], [f * 1.52, 0.4, 0.5], [f * 2.31, 0.3, 0.34], [f * 3.88, 0.16, 0.12]], { gain: 0.7 }); hiss(o, r, { len: 0.01, f: 3600, q: 1, gain: 0.2 }); }],
  slit: [0.7, -18, 43, 79, (o, r, f) => { ring(o, [[f, 1, 0.42], [f * 2.73, 0.32, 0.12], [f * 5.2, 0.14, 0.05]], { gain: 0.9 }); hiss(o, r, { len: 0.012, f: 1700, q: 1.2, gain: 0.25 }); }],
  hum: [7, -24, 36, 72, (o, r, f) => { for (const [d, g] of [[0.997, 0.5], [1.0035, 0.45], [2.001, 0.16], [3.004, 0.05]]) tone(o, { len: 6.9, f: f * d, wave: d < 2 ? 'tri' : 'sine', gain: g, attack: 2.1, release: 3, shape: 'hold' }); hiss(o, r, { len: 6.8, f: f * 2, q: 6, gain: 0.05, attack: 2.4, shape: 'hold', release: 3 }); }],
  bellows: [3.8, -23, 36, 72, (o, r, f) => { for (const [d, g] of [[1, 0.5], [2.003, 0.22], [2.997, 0.1]]) tone(o, { len: 3.7, f: f * d, wave: 'pulse', gain: g, attack: 0.22, release: 0.5, shape: 'hold', trem: [5.6, 0.12] }); o.set(pass(o, 'low', Math.min(2600, f * 7), 0.7)); hiss(o, r, { len: 3.6, f: 900, q: 0.7, gain: 0.02, attack: 0.3, shape: 'hold', release: 0.5 }); }],
  glass: [4.2, -25, 48, 84, (o, _r, f) => { for (const [d, g] of [[0.996, 0.4], [1.004, 0.4], [2.002, 0.12]]) tone(o, { len: 4.1, f: f * d, wave: 'saw', gain: g, attack: 0.9, release: 1.3, shape: 'hold' }); o.set(pass(pass(o, 'low', f * 3.2, 0.8), 'low', f * 5, 0.7)); }],
  spark: [0.6, -23, 55, 91, (o, _r, f) => { tone(o, { len: 0.5, f, wave: 'pulse', gain: 0.6, attack: 0.003 }); const x = pass(o, 'low', f * 4, 1.2); o.set(x); tone(o, { len: 0.3, f: f * 2, gain: 0.14, attack: 0.003 }); }],
};
const SKINS: Record<Drum, [seconds: number, loud: number, make: (o: Wave, r: Rnd) => void]> = {
  great: [1.4, -14, (o, r) => { tone(o, { len: 0.9, f: 96, to: 52, bend: 0.12, gain: 1.4, attack: 0.002 }); ring(o, [[88, 0.6, 0.45], [121, 0.4, 0.3], [167, 0.25, 0.2]], { gain: 0.7 }); hiss(o, r, { len: 0.05, f: 700, to: 250, kind: 'low', gain: 0.9 }); }],
  skin: [0.7, -17, (o, r) => { tone(o, { len: 0.34, f: 190, to: 118, bend: 0.14, gain: 1, attack: 0.0015 }); ring(o, [[196, 0.6, 0.18], [287, 0.4, 0.12], [401, 0.25, 0.08]], { gain: 0.7 }); hiss(o, r, { len: 0.035, f: 1500, q: 0.8, gain: 0.7 }); }],
  frame: [0.8, -18, (o, r) => { ring(o, [[118, 1, 0.42], [201, 0.6, 0.26], [296, 0.4, 0.17], [388, 0.25, 0.1]], { tune: between(r, 0.98, 1.02), gain: 1 }); hiss(o, r, { len: 0.03, f: 1100, q: 0.8, gain: 0.5 }); }],
  rim: [0.3, -20, (o, r) => { ring(o, [[430, 1, 0.07], [812, 0.8, 0.05], [1390, 0.5, 0.03]], { gain: 0.9 }); hiss(o, r, { len: 0.02, f: 2700, q: 1, gain: 0.7 }); }],
  rattle: [0.25, -27, (o, r) => { scatter(r, 22, 0, 0.09, t => hiss(o, r, { t, len: 0.016, f: between(r, 3600, 6800), q: 2, gain: 0.6 })); }],
  sistrum: [0.5, -28, (o, r) => { scatter(r, 9, 0, 0.08, t => ring(o, [[between(r, 4200, 5200), 1, 0.12], [between(r, 6600, 8600), 0.8, 0.09]], { t, gain: 0.35 })); hiss(o, r, { len: 0.09, f: 6800, q: 1, gain: 0.3, attack: 0.02 }); }],
  clap: [0.3, -22, (o, r) => { for (const d of [0, 0.011, 0.019]) hiss(o, r, { t: d, len: 0.06, f: between(r, 1200, 1700), q: 1.3, gain: 0.9 }); }],
  wood: [0.25, -22, (o, r) => { ring(o, [[1130 * between(r, 0.98, 1.02), 1, 0.07], [2480, 0.5, 0.04]], { gain: 1 }); hiss(o, r, { len: 0.008, f: 3200, q: 1, gain: 0.4 }); }],
  cymbal: [2.2, -24, (o, r) => { ring(o, [421, 598, 887, 1311, 1897, 2714, 3820, 5290, 7100].map((f, i) => [f * between(r, 0.98, 1.02), 0.4 + i * 0.07, 1.8 - i * 0.13] as const), { gain: 0.25 }); hiss(o, r, { len: 1.1, f: 6200, q: 0.6, gain: 0.3, attack: 0.012 }); }],
  piston: [0.4, -22, (o, r) => { hiss(o, r, { len: 0.16, f: 2200, to: 700, q: 0.6, gain: 0.9, attack: 0.01 }); hiss(o, r, { len: 0.1, f: 240, kind: 'low', gain: 0.6 }); ring(o, [[390, 1, 0.05], [905, 0.5, 0.04]], { t: 0.11, gain: 0.4 }); }],
  anvil: [0.7, -24, (o, r) => { ring(o, [[1310, 1, 0.4], [2170, 0.7, 0.28], [3480, 0.5, 0.16], [5120, 0.25, 0.08]], { tune: between(r, 0.99, 1.01), gain: 0.6 }); hiss(o, r, { len: 0.01, f: 4200, q: 1, gain: 0.4 }); }],
  kick: [0.4, -17, o => { tone(o, { len: 0.32, f: 128, to: 46, bend: 0.22, gain: 1.3, attack: 0.002 }); }],
  tick: [0.12, -30, (o, r) => { hiss(o, r, { len: 0.045, f: 7600, q: 0.8, kind: 'high', gain: 0.8 }); }],
};

/** 반음 넷마다 하나씩 구워 두고 사이는 조금 늘리거나 줄여 튼다. */
const EVERY = 4;
/** 길게 까는 바탕은 늘려도 티가 덜 나서 드물게 굽는다. */
const gapOf = (inst: Pitched): number => (inst === 'bellows' || inst === 'glass' ? 8 : EVERY);
export const slotOf = (inst: Pitched, midi: number): number => { const [, , lo, hi] = KIT[inst], m = Math.max(lo, Math.min(hi, midi)), e = gapOf(inst); return lo + Math.round((m - lo) / e) * e; };
/** 이 음역에서 구울 음들 */
export const slots = (inst: Pitched, low: number, high: number): number[] => [...new Set(Array.from({ length: Math.max(1, high - low + 1) }, (_, i) => slotOf(inst, low + i)))];
export const rangeOf = (inst: Pitched): [number, number] => [KIT[inst][2], KIT[inst][3]];
/** 이보다 길게 끌 수 없다 (초). 뜯거나 두드리는 악기는 저절로 사라진다. */
export const reach = (inst: Inst): number => (isDrum(inst) ? SKINS[inst][0] : KIT[inst][0]);
/** 음이 끝나면 스스로 멈춰야 하는 악기 (부는 것과 바탕) */
export const blown = (inst: Inst): boolean => ['reeds', 'flute', 'clay', 'horn', 'shell', 'trumpet', 'hum', 'bellows', 'glass'].includes(inst);
export const DRUM_TAKES = 3;
export function bakeNote(inst: Pitched, midi: number): Wave { const [seconds, loud, , , make] = KIT[inst], o = blank(seconds); make(o, seeded(hashOf(inst) + midi), hz(midi)); return finish(o, loud); }
export function bakeDrum(inst: Drum, take: number): Wave { const [seconds, loud, make] = SKINS[inst], o = blank(seconds); make(o, seeded(hashOf(inst) + take * 7919)); return finish(o, loud); }
