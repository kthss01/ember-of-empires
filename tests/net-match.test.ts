import { describe, expect, it } from 'vitest';
import { load } from '../server/bundle.mjs';
import type { Soak } from '../server/soak';

// 두 화면이 나쁜 길로 붙은 판을 빨리 돌려, 화면이 푼 모습이 서버가 보낸 것과 늘 같은지 본다. 묶어서 돌려야 몇 배 빠르다.
// 여기서는 짧게 돌린다. 60분을 다 돌리려면 npm run check:net 을 쓴다.
const minutes = 5.5;
describe('서버와 화면이 같은 판을 본다', () => {
  for (const [mode, rtt, loss] of [['versus', 120, 0.02], ['coop', 250, 0.03]] as const) it(`${mode}: 왕복 ${rtt}ms, 빠짐 ${loss * 100}%, ${minutes}분`, async () => {
    const r = (await load('server/soak.ts')).soak(minutes, { rtt, loss, jitter: rtt / 10 }, 5, 10, mode) as Soak;
    expect(r.wrong).toEqual([]); expect(r.replayed).toBe(true); expect(r.saved).toBe(true);
    expect(r.compared).toBeGreaterThan(minutes * 200); expect(r.seen.mined).toBeGreaterThan(50 * minutes);
  }, 3_600_000);
});
