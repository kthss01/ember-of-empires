import { describe, expect, it } from 'vitest';
import { game as fresh, hero } from '../../tests/helpers';
import { loudness, peakOf, pitchOf, RATE } from './dsp';
import { bakeDrum, bakeNote, DRUMS, hz, PITCHED, rangeOf } from './instruments';
import { bakeCall, BEDS, CALLS, callLoud, LOOPS } from './nature';
import { Composer, CUES, cue, type Mode, type Scene } from './score';
import { FAIR, floorAt, fromSky, heatOf, sceneOf, surround, type Ground } from './sense';
import { bakeSfx, recipe, sfxNames } from './sfx';
import { STYLES, type Tribe } from './styles';

// 소리는 들어 볼 수 없으니 숫자로 지킨다: 찢어짐, 크기, 음높이, 이음매
const whole = (w: Float32Array): boolean => w.every(Number.isFinite);

describe('구운 소리', () => {
  it('효과음은 찢어지지 않고 맞춘 크기로 끝까지 잦아든다', () => {
    for (const n of sfxNames()) { const w = bakeSfx(n, 0), p = peakOf(w); expect(whole(w), n).toBe(true); expect(p, n).toBeLessThan(0.98); expect(p, n).toBeGreaterThan(0.02); expect(Math.abs(loudness(w) - recipe(n).loud), n).toBeLessThan(2.5); expect(Math.abs(w[w.length - 1]), n).toBeLessThan(0.01); }
  });
  it('자연의 바탕은 이음매가 튀지 않는다', () => {
    for (const b of BEDS) for (const w of LOOPS[b].make()) {
      let step = 0; for (let i = 1; i < w.length; i++) step = Math.max(step, Math.abs(w[i] - w[i - 1]));
      expect(whole(w), b).toBe(true); expect(peakOf(w), b).toBeLessThan(0.98); expect(Math.abs(w[0] - w[w.length - 1]), b).toBeLessThanOrEqual(step);
    }
  });
  it('새와 벌레와 북도 찢어지지 않는다', () => {
    for (const c of CALLS) { const w = bakeCall(c, 0); expect(peakOf(w), c).toBeLessThan(0.98); expect(Math.abs(loudness(w) - callLoud(c)), c).toBeLessThan(2.5); }
    for (const d of DRUMS) expect(peakOf(bakeDrum(d, 0)), d).toBeLessThan(0.98);
  });
  it('악기의 음이 맞는다', () => {
    for (const i of PITCHED) { const [lo, hi] = rangeOf(i), m = Math.round((lo + hi) / 2), f = pitchOf(bakeNote(i, m), hz(m)); expect(Math.abs(1200 * Math.log2(f / hz(m))), i).toBeLessThan(15); }
  });
  it('같은 이름은 언제나 같은 소리, 다른 벌은 조금 다른 소리다', () => {
    expect(bakeSfx('swing.blade', 1)).toEqual(bakeSfx('swing.blade', 1));
    expect(bakeSfx('swing.blade', 1)).not.toEqual(bakeSfx('swing.blade', 0));
    expect(RATE).toBe(32000);
  });
});

describe('음악', () => {
  const tribes = Object.keys(STYLES) as Tribe[], play = (t: Tribe, s: Scene, bars: number, seed = 5) => { const c = new Composer(STYLES[t], seed); return Array.from({ length: bars }, () => c.bar(s)); };
  it('어떤 상황에서도 음표가 마디 안에서 바른 음계로 나온다', () => {
    for (const t of tribes) for (const mode of ['title', 'calm', 'night', 'warning', 'fight', 'siege', 'final', 'doom', 'win', 'lose'] as Mode[]) {
      const bars = play(t, { mode, heat: 0.8, era: 2 }, 24);
      expect(bars.some(b => b.notes.length > 0), `${t} ${mode}`).toBe(true);
      for (const b of bars) { expect(b.seconds).toBeGreaterThan(0.5); for (const [i, n] of b.notes.entries()) { expect(n.at).toBeGreaterThanOrEqual(0); expect(n.at).toBeLessThanOrEqual(b.seconds + 0.05); expect(n.gain).toBeLessThanOrEqual(1.2); if (i) expect(n.at).toBeGreaterThanOrEqual(b.notes[i - 1].at); } }
    }
  });
  it('싸움은 평화로운 때보다 촘촘하다', () => {
    const rate = (t: Tribe, mode: Mode): number => { const b = play(t, { mode, heat: 1, era: 2 }, 40); return b.reduce((a, x) => a + x.notes.length, 0) / b.reduce((a, x) => a + x.seconds, 0); };
    for (const t of tribes) expect(rate(t, 'fight'), t).toBeGreaterThan(rate(t, 'calm') * 2);
  });
  it('시대가 갈수록 음악과 새 시대의 신호가 두터워지고, 남의 불가사의는 다르게 들린다', () => {
    const thick = (t: Tribe, era: number): number => { const b = play(t, { mode: 'calm', heat: 0, era }, 200); return b.reduce((a, x) => a + x.notes.length, 0); };
    for (const t of tribes.filter(x => x !== 'ember')) {
      expect(thick(t, 4), t).toBeGreaterThan(thick(t, 0));
      const n = [1, 2, 3, 4].map(e => cue(STYLES[t], 'era', e).length);
      for (let i = 1; i < 4; i++) expect(n[i], t).toBeGreaterThan(n[i - 1]);
      expect(cue(STYLES[t], 'wonder').length).toBeGreaterThan(cue(STYLES[t], 'wonderFar').length * 2);
    }
  });
  it('문명마다 신호의 음이 다르고 모든 신호가 있다', () => {
    const seen = new Set(tribes.map(t => cue(STYLES[t], 'era').map(n => `${n.inst}${n.midi}`).join()));
    expect(seen.size).toBe(tribes.length);
    for (const t of tribes) for (const c of CUES) expect(cue(STYLES[t], c).length, `${t} ${c}`).toBeGreaterThan(0);
  });
});

describe('자리와 상황', () => {
  const field = (): Ground => 'field', right = { x: 1, z: 0 };
  const game = () => { const s = fresh(3); return { s, h: hero(s) }; };
  it('강은 가까울수록 크고 있는 쪽에서 들린다', () => {
    const { s, h } = game(), me = { x: 0, z: 0 }, river = (from: number) => (at: { x: number }): Ground => (at.x > from ? 'water' : 'field'), near = surround(s, me, { right }, river(5), FAIR, 0).river, far = surround(s, me, { right }, river(20), FAIR, 0).river;
    expect(near.k).toBeGreaterThan(far.k); expect(far.k).toBeGreaterThan(0); expect(near.pan).toBeGreaterThan(0.3);
    expect(surround(s, h.pos, { right }, field, FAIR, 0).river.k).toBe(0);
    expect(surround(s, me, { right: { x: -1, z: 0 } }, river(5), FAIR, 0).river.pan).toBeLessThan(-0.3);
  });
  it('비와 바람은 날씨를, 발소리는 땅을 따른다', () => {
    const { s } = game(), me = { x: 0, z: 0 }, a = surround(s, me, { right }, field, { rain: 0.8, wind: 0.9, storm: 0.5 }, 0);
    expect(a.rain).toBe(0.8); expect(a.storm).toBe(0.5); expect(a.wind).toBeGreaterThan(surround(s, me, { right }, field, FAIR, 0).wind);
    expect(floorAt(s, { x: 90, z: 90 }, () => 'ford')).toBe('water'); expect(floorAt(s, { x: 90, z: 90 }, () => 'bridge')).toBe('wood');
  });
  it('비와 바람이 함께 거셀 때만 천둥이 친다', () => { expect(fromSky({ rain: 0.5, wind: 1 }).storm).toBe(0); expect(fromSky({ rain: 1, wind: 0.8 }).storm).toBeCloseTo(0.8); });
  it('싸우면 싸움 음악, 공방전이면 공방전 음악을 고른다', () => {
    const { s, h } = game();
    expect(sceneOf(s, h, 0, null).mode).toBe('calm');
    h.foughtAt = s.time; expect(heatOf(s, h)).toBe(1);
    expect(sceneOf(s, h, 1, null).mode).toBe('fight');
    s.siege.phase = 'active'; expect(sceneOf(s, h, 1, null).mode).toBe('siege'); expect(sceneOf(s, h, 1, 'doom').mode).toBe('doom');
    s.winner = h.civId; expect(sceneOf(s, h, 1, 'doom').mode).toBe('win');
  });
});
