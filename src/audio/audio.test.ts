import { describe, expect, it } from 'vitest';
import { game as fresh, hero } from '../../tests/helpers';
import { loudness, peakOf, pitchOf, RATE } from './dsp';
import { bakeDrum, bakeNote, DRUMS, hz, PITCHED, rangeOf } from './instruments';
import { bakeCall, BEDS, CALLS, callLoud, LOOPS } from './nature';
import { bakeTurn, drive, revs, TURNS, type MotorKind } from './motor';
import { Composer, CUES, cue, type Mode, type Scene } from './score';
import { buildSound, FAIR, floorAt, fromSky, Garage, Herald, heatOf, sceneOf, surround, type Ground } from './sense';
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
  it('바퀴와 엔진의 돌림 소리도 이음매가 튀지 않는다', () => {
    for (const t of TURNS) for (const w of bakeTurn(t)) {
      let step = 0; for (let i = 1; i < w.length; i++) step = Math.max(step, Math.abs(w[i] - w[i - 1]));
      expect(whole(w), t).toBe(true); expect(peakOf(w), t).toBeLessThan(0.98); expect(Math.abs(w[0] - w[w.length - 1]), t).toBeLessThanOrEqual(step);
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
      const fight = [0, 1, 2, 3, 4].map(e => { const b = play(t, { mode: 'fight', heat: 1, era: e }, 80); return b.reduce((n, x) => n + x.notes.length, 0) / b.reduce((n, x) => n + x.seconds, 0); });
      for (let i = 1; i < 5; i++) expect(fight[i], `${t} ${i}`).toBeGreaterThan(fight[i - 1]);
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

describe('바퀴와 엔진', () => {
  const kinds: MotorKind[] = ['cart', 'chariot', 'pushed', 'cannon', 'steam', 'truck', 'armour', 'tank'];
  it('빠를수록 바퀴가 높고 커지며, 갑자기 뛰지 않는다', () => {
    for (const k of kinds) {
      let last = drive(k, { speed: 0.2, top: 10, on: true })[0];
      for (let v = 0.3; v <= 10; v += 0.1) { const now = drive(k, { speed: v, top: 10, on: true })[0]; expect(now.gain, k).toBeGreaterThanOrEqual(last.gain - 1e-9); expect(now.rate, k).toBeGreaterThanOrEqual(last.rate - 1e-9); expect(now.gain - last.gain, k).toBeLessThan(0.12); last = now; }
    }
  });
  it('서 있으면 엔진만 낮게 돌고, 끄면 조용하다', () => {
    expect(drive('tank', { speed: 0, top: 7, on: true }).map(l => l.turn)).toEqual(['diesel']);
    expect(drive('cart', { speed: 0, top: 5, on: true })).toEqual([]);
    for (const k of kinds) expect(drive(k, { speed: 0, top: 7, on: false }), k).toEqual([]);
    expect(drive('tank', { speed: 0, top: 7, on: true, turret: 0.5 }).some(l => l.turn === 'turret')).toBe(true);
  });
  it('단이 바뀌면 회전이 내려갔다가 다시 오른다', () => { const g = [0.3, 1]; expect(revs(0.3, g)).toBeCloseTo(1); expect(revs(0.31, g)).toBeLessThan(0.5); expect(revs(1, g)).toBeCloseTo(1); });
  it('둘레의 수레만 읽고, 말은 발굽에 맡긴다', () => {
    const s = fresh(), h = hero(s), ride = (id: number, type: 'cart' | 'horse', x: number) => ({ ...s.vehicles[0], id, type, pos: { x: h.pos.x + x, z: h.pos.z }, speed: 3, rider: null });
    s.vehicles = [ride(901, 'cart', 4), ride(902, 'horse', 4), ride(903, 'cart', 300)] as typeof s.vehicles;
    expect(new Garage().look(s, h.pos, () => 'field').rides.map(r => r.id)).toEqual([901]);
  });
});

describe('짓는 소리', () => {
  it('단계와 자재마다 다르다', () => {
    const s = fresh(), h = hero(s), base = s.buildings[0], at = { x: h.pos.x, z: h.pos.z };
    const hear = (type: typeof base.type, progress: number): string => { s.buildings = [{ ...base, type, civId: h.civId, pos: at, progress, level: 1 }]; return buildSound(s, at); };
    expect(new Set([0.1, 0.3, 0.6, 0.85, 0.95].map(p => hear('house', p))).size).toBe(5);
    expect([hear('house', 0.6), hear('outpost', 0.6), hear('monument', 0.6)]).toEqual(['build.plank', 'build.wall', 'build.brick']);
  });
});

describe('온 세상에 알리는 소리', () => {
  it('남이 시대를 열면 종소리, 내가 열면 화면의 신호에 맡긴다', () => {
    const s = fresh(), h = hero(s), her = new Herald(), rival = s.civs.find(c => c.id !== h.civId && !c.wild)!;
    expect(her.news(s, h.civId)).toEqual([]); rival.era = 1; s.civs[h.civId].era = 1;
    expect(her.news(s, h.civId)).toEqual(['eraFar']); expect(her.news(s, h.civId)).toEqual([]);
  });
  it('불가사의는 우리 것과 남의 것이 다르고 한 번만 울린다', () => {
    const s = fresh(), h = hero(s), her = new Herald(), rival = s.civs.find(c => c.id !== h.civId && !c.wild)!, base = s.buildings[0];
    her.news(s, h.civId);
    s.buildings.push({ ...base, id: 9001, type: 'wonder', civId: h.civId, progress: 1 }, { ...base, id: 9002, type: 'wonder', civId: rival.id, progress: 1 });
    expect(her.news(s, h.civId)).toEqual(['wonder', 'wonderFar']); expect(her.news(s, h.civId)).toEqual([]);
  });
});
