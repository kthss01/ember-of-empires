import { describe, expect, it } from 'vitest';
import { DAY, MATCH_SECONDS } from '../src/sim/config';
import { createGame } from '../src/sim/game';
import { hourOf, seasonOf } from '../src/render/hours';
import { ageTint, momentAt, MOMENT_SECONDS } from '../src/render/moment';

describe('하루의 때와 계절', () => {
  it('하루가 아침에서 새벽까지 차례로 지나고 정도는 늘 0~1이다', () => {
    const seen: string[] = [];
    for (let t = 0; t < DAY.length; t++) { const h = hourOf(t); expect(h.t).toBeGreaterThanOrEqual(0); expect(h.t).toBeLessThanOrEqual(1); if (seen.at(-1) !== h.hour) seen.push(h.hour); }
    expect(seen).toEqual(['morning', 'noon', 'afternoon', 'dusk', 'night', 'dawn']);
  });
  it('계절은 뚝 끊기지 않고 봄에서 늦가을로 간다', () => {
    const s = createGame({ difficulty: 'normal', mode: 'standard', seed: 3, civs: [{ factionId: 'neoul', heroes: 1 }, { factionId: 'moru', heroes: 0 }] }), seen: string[] = [];
    let last = seasonOf(s, 0).turn;
    for (let t = 0; t <= MATCH_SECONDS; t += 10) { const n = seasonOf(s, t); n.turn.forEach((v, i) => expect(Math.abs(v - last[i])).toBeLessThan(0.02)); last = n.turn; if (seen.at(-1) !== n.season) seen.push(n.season); }
    expect(seen).toEqual(['spring', 'summer', 'autumn', 'late']);
    expect(seasonOf(s, MATCH_SECONDS * 2).turn).toEqual(last);
  });
});
describe('시대가 바뀌는 순간', () => {
  it('시대의 수가 몇이든 저마다 다른 빛깔이다', () => {
    for (const last of [2, 5, 7]) expect(new Set(Array.from({ length: last + 1 }, (_, i) => ageTint(i, last))).size).toBe(last + 1);
  });
  it('끝나면 아무 흔적도 남지 않는다', () => {
    for (const t of [-1, 0, MOMENT_SECONDS]) { const m = momentAt(t); expect(m.glow).toBe(0); expect(m.hush).toBeCloseTo(0); }
    expect(momentAt(2).glow).toBeGreaterThan(0.8);
    expect(momentAt(MOMENT_SECONDS - 0.01).glow).toBeLessThan(0.01);
  });
});
