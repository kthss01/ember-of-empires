import { Air, STILL, type Surround } from '../air';
import { Band } from '../band';
import type { Bank } from '../bank';
import { dB, loudness, peakOf } from '../dsp';
import { Mixer } from '../mixer';
import { Motors, type MotorKind } from '../motor';
import type { Cue, Scene } from '../score';
import { FLOORS, MATTERS, SWINGS, type Sfx } from '../sfx';
import type { Tribe } from '../styles';

// 확인용: 소리를 빠르게 뽑아 크기, 찢어짐, 드는 시간을 잰다. 완성된 게임에는 들어가지 않는다.

export const DAY_FIELD: Surround = { ...STILL, wind: 0.35, leaves: 0.4, wood: 0.4, home: 0.6, fire: { k: 0.4, pan: 0.3 } };
export const STORM: Surround = { ...DAY_FIELD, wind: 1, rain: 1, storm: 1, river: { k: 0.8, pan: -0.5 }, sea: { k: 0.7, pan: 0.5 }, fire: { k: 1, pan: 0.3 }, leaves: 1 };
const any = <T>(l: readonly T[]): T => l[Math.floor(Math.random() * l.length)];

/** 여럿이 뒤엉켜 싸울 때 dt초 동안 나는 소리. fighters명이 저마다 0.8초에 한 번 휘두른다. */
export function brawl(play: (name: Sfx, gain: number, pan: number, dull: number) => void, fighters: number, dt: number): number {
  let n = 0;
  const go = (name: Sfx, k = 1): void => { const far = Math.random(); n++; play(name, k * (1 - 0.8 * far), Math.random() * 1.6 - 0.8, 16000 * (1 - 0.8 * far)); };
  const often = (perSecond: number): number => { let c = 0, p = perSecond * dt; while (p > 0) { if (Math.random() < p) c++; p--; } return c; };
  for (let i = often(fighters / 0.8); i > 0; i--) {
    const w = any(SWINGS.slice(0, 4)), arm = w as Exclude<typeof w, 'club'>;
    go(`raise.${w}`); go(`swing.${w}`); go(Math.random() < 0.25 ? `block.${arm}.${any(['wood', 'iron'] as const)}` : `hit.${arm}.${any(MATTERS.slice(0, 3))}`);
    if (Math.random() < 0.08) go('crit'); if (Math.random() < 0.06) go('kill'); if (Math.random() < 0.05) go('parry');
  }
  for (let i = often(fighters * 1.8); i > 0; i--) go(`step.${any(FLOORS.slice(0, 4))}`);
  for (let i = often(fighters * 0.12); i > 0; i--) { go('loose'); go(`hit.arrow.${any(MATTERS)}`); }
  for (let i = often(0.5); i > 0; i--) go(any(['gun', 'slam', 'raider.cry', 'chief.roar', 'boom'] as const));
  return n;
}

export interface Trial { tribe: Tribe; seconds: number; scene?: Scene; /** 이 초에 바뀌는 상황 */ then?: [number, Scene][]; air?: Surround; fighters?: number; cue?: [number, Cue]; /** 신호는 내지 않고 낮추기만 한다 */ hush?: [number, number, number]; hurtEvery?: number; /** 바로 곁에서 달리는 탈것: 갈래, 그 순간의 빠르기, 가장 빠른 빠르기 */ rides?: [MotorKind, (t: number) => number, number][]; volume?: [sfx: number, nature: number, music: number]; seed?: number }
export interface Result { peak: number; loud: number; top: number; over: number; voices: number; dropped: number; cut: number; asked: number; tickMs: number; tickMax: number; left: Float32Array; right: Float32Array; rate: number; jump: number }

/** 실제 게임과 같은 섞기로 배열에 뽑는다. */
export async function render(bank: Bank, t: Trial): Promise<Result> {
  const rate = 44100, ctx = new OfflineAudioContext(2, Math.round(t.seconds * rate), rate), mixer = new Mixer(ctx, bank), band = new Band(ctx, bank, mixer.music, mixer.self, t.tribe, t.seed ?? 7), air = new Air(ctx, bank, mixer.nature), motors = new Motors(ctx, bank, mixer.world);
  mixer.out.connect(ctx.destination); mixer.volume(...(t.volume ?? [0.7, 0.6, 0.45]), 0);
  if (t.air) air.set(t.air);
  if (t.scene) band.set(t.scene);
  const times: number[] = [], step = 0.05, plan = [...(t.then ?? [])];
  let voices = 0, asked = 0, called = false, hushed = false, hurtAt = 0.5;
  const tick = (now: number): void => {
    const a = performance.now();
    while (plan.length && plan[0][0] <= now) band.set(plan.shift()![1]);
    if (t.scene) band.tick();
    if (t.air) air.tick();
    if (t.rides) motors.set(t.rides.map(([kind, speed, top], id) => ({ id, kind, motion: { speed: speed(now), top, on: true }, spot: { gain: 1, pan: 0, dull: 16000 } })));
    if (t.fighters) asked += brawl((name, gain, pan, dull) => mixer.play(name, { gain, pan, dull, lane: 'world' }), t.fighters, step);
    if (t.hurtEvery && now >= hurtAt) { hurtAt += t.hurtEvery; mixer.duck(0.4, 0.22); mixer.play('hurt', { lane: 'self' }); }
    if (t.cue && !called && now >= t.cue[0]) { called = true; band.cue(t.cue[1], 1, 0, t.scene?.era); }
    if (t.hush && !hushed && now >= t.hush[0]) { hushed = true; mixer.duck(t.hush[1], t.hush[2]); }
    times.push(performance.now() - a); voices = Math.max(voices, mixer.voices);
  };
  tick(0);
  for (let at = step; at < t.seconds; at += step) void ctx.suspend(at).then(() => { tick(ctx.currentTime); return ctx.resume(); });
  const out = await ctx.startRendering(), left = out.getChannelData(0), right = out.getChannelData(1);
  let over = 0, jump = 0;
  for (const c of [left, right]) for (let i = 1; i < c.length; i++) { if (Math.abs(c[i]) > 0.8) over++; const d = Math.abs(c[i] - c[i - 1]); if (d > jump) jump = d; }
  const sum = times.reduce((a, b) => a + b, 0), power = (a: number, b: number): number => 10 * Math.log10((10 ** (a / 10) + 10 ** (b / 10)) / 2);
  return { peak: Math.max(peakOf(left), peakOf(right)), loud: power(loudness(left, true, rate), loudness(right, true, rate)), top: Math.max(loudness(left, false, rate), loudness(right, false, rate)), over: over / left.length / 2, voices, dropped: mixer.dropped, cut: mixer.cut, asked, tickMs: sum / times.length, tickMax: Math.max(...times), left, right, rate, jump };
}
export const line = (name: string, r: Result): string => `${name}: 최고 ${r.peak.toFixed(3)} (${dB(r.peak).toFixed(1)}dB), 평균 크기 ${r.loud.toFixed(1)}dB, 가장 큰 50ms ${r.top.toFixed(1)}dB, 0.8 넘음 ${(r.over * 100).toFixed(3)}%, 동시 ${r.voices}개, 청한 소리 ${r.asked}, 못 냄 ${r.dropped}, 줄임 ${r.cut}, 거는 시간 평균 ${r.tickMs.toFixed(3)} 최대 ${r.tickMax.toFixed(2)}ms`;

/** 들어 볼 수 있게 WAV로 만든다. */
export function wav(channels: Float32Array[], rate: number): Blob {
  const n = channels[0].length, c = channels.length, d = new DataView(new ArrayBuffer(44 + n * c * 2)), text = (at: number, s: string): void => { for (let i = 0; i < s.length; i++) d.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); d.setUint32(4, 36 + n * c * 2, true); text(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, c, true); d.setUint32(24, rate, true); d.setUint32(28, rate * c * 2, true); d.setUint16(32, c * 2, true); d.setUint16(34, 16, true); text(36, 'data'); d.setUint32(40, n * c * 2, true);
  for (let i = 0; i < n; i++) for (let k = 0; k < c; k++) d.setInt16(44 + (i * c + k) * 2, Math.max(-1, Math.min(1, channels[k][i])) * 32767, true);
  return new Blob([d.buffer], { type: 'audio/wav' });
}
