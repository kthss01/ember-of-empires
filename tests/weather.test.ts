import { describe, expect, it } from 'vitest';
import { SPELL, tensionOf, weatherAt, weatherOf, type WeatherKind } from '../src/render/weather';
import { SIEGE } from '../src/sim/config';
import { firstSiege, stepSiege } from '../src/sim/siege';
import type { GameState } from '../src/sim/types';

/** 날씨가 읽는 것만 담은 판 */
const at = (time: number, landSeed = 31): GameState => {
  const s = { time: 0, landSeed, mode: 'match', siege: firstSiege(), events: [], nextId: 1, units: [], buildings: [], squads: [], civs: [] } as unknown as GameState;
  for (; s.time < time; s.time++) stepSiege(s);
  s.time = time;
  return s;
};

describe('날씨', () => {
  it('같은 씨앗과 시각이면 누구에게나 같고, 처음에는 맑다', () => {
    for (const t of [0, 77, 803.5, 2999]) expect(weatherAt(7, t)).toEqual(weatherAt(7, t));
    for (const seed of [1, 7, 31, 20261224]) expect(weatherAt(seed, SPELL - 1).kind).toBe('clear');
  });
  it('값은 0~1이고 갑자기 바뀌지 않는다', () => {
    for (const seed of [3, 31, 88]) for (let t = 0; t < 3600; t += 0.5) {
      const a = weatherAt(seed, t), b = weatherAt(seed, t + 0.5);
      for (const k of ['cloud', 'rain', 'mist', 'wind'] as const) { expect(a[k]).toBeGreaterThanOrEqual(0); expect(a[k]).toBeLessThanOrEqual(1); expect(Math.abs(a[k] - b[k])).toBeLessThan(0.03); }
    }
  });
  it('네 가지가 모두 오고, 맑은 때가 가장 많고, 비는 이어지지 않는다', () => {
    const n: Record<WeatherKind, number> = { clear: 0, cloudy: 0, rain: 0, mist: 0 };
    for (let seed = 0; seed < 60; seed++) for (let i = 1; i < 24; i++) {
      const now = weatherAt(seed, (i + 0.5) * SPELL).kind;
      n[now]++;
      if (now === 'rain') expect(weatherAt(seed, (i - 0.5) * SPELL).kind).not.toBe('rain');
    }
    for (const k of ['cloudy', 'rain', 'mist'] as const) { expect(n[k]).toBeGreaterThan(60); expect(n[k]).toBeLessThan(n.clear); }
  });
  it('공방전에는 긴장이 차오르고, 끝나면 가라앉는다', () => {
    const open = SIEGE.starts[0], end = open + SIEGE.length;
    expect(tensionOf(at(open - SIEGE.warning - 5))).toBe(0);
    expect(tensionOf(at(open - 5))).toBeGreaterThan(0.4);
    expect(tensionOf(at(open + 30))).toBe(1);
    expect(tensionOf(at(end + 20))).toBeCloseTo(0.5, 1);
    expect(tensionOf(at(end + 60))).toBe(0);
  });
  it('싸움을 가리지 않도록 공방전에는 비와 안개가 옅다', () => {
    for (let seed = 0; seed < 40; seed++) { const w = weatherOf(at(SIEGE.starts[0] + 100, seed)); expect(w.mist).toBeLessThanOrEqual(0.31); expect(w.rain).toBeLessThanOrEqual(0.61); }
  });
});
