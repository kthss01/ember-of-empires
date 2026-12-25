import { describe, expect, it } from 'vitest';
import { play, type Goal } from './plan';
import { Player } from './player';
import { game } from './helpers';

/** 혼자 부지런히 꾸리는 한 판. 야만인과 상대는 멈춰 둔다. 수치를 바꾸면 여기서 속도가 어긋난 것을 알 수 있다. */
const match = (goal: Goal) => {
  const s = game(7); s.units = s.units.filter(u => u.kind === 'hero'); s.camps = []; for (const u of s.units) if (u.bot) u.bot.thinkAt = 1e9;
  const p = new Player(s, 0.7); play(p, goal); return { s, p, at: (k: string) => (p.marks[k] ?? Infinity) / 60, end: s.time / 60 };
};
describe.each([['culture', '잔치'], ['science', '우주선'], ['land', '대지']] as [Goal, string][])('%s 승리까지의 속도', (goal, why) => {
  it('시대와 승리가 정한 시각에 온다', () => {
    const { s, at, end } = match(goal);
    expect(at('첫불 장비')).toBeLessThan(9);
    expect(at('시대 1')).toBeGreaterThan(11); expect(at('시대 1')).toBeLessThan(15);
    expect(at('청동 장비')).toBeLessThan(30);
    expect(at('시대 2')).toBeGreaterThan(27); expect(at('시대 2')).toBeLessThan(35);
    expect(s.winner).toBe(0); expect(s.winReason).toMatch(why);
    expect(end).toBeGreaterThan(44); expect(end).toBeLessThan(75);
    for (const n of Object.values(s.civs[0].stock)) expect(n).toBeGreaterThanOrEqual(0);
  }, 180_000);
});
