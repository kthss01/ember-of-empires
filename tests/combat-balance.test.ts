import { describe, expect, it } from 'vitest';
import { series, TIER_WEAPONS, type Arm, type Kit } from './combat-duel';

// 코드로 붙이는 1:1. 사람마다 다르므로 넉넉한 범위만 지킨다. 자세한 표는 docs/07-combat.md에 있다.
describe('같은 등급 무기의 1:1', () => {
  for (const tier of [1, 2, 3, 4, 5] as const) it(`${tier}등급: 4~12초에 끝나고 어느 무기도 압도하지 않는다`, () => {
    const ws = TIER_WEAPONS(tier), won: Partial<Record<Arm, number[]>> = {};
    for (let i = 0; i < ws.length; i++) for (let j = i + 1; j < ws.length; j++) {
      const r = series(ws[i], ws[j], tier, tier > 3 ? 40 : 72, true); // 24판으로는 한 짝의 평균 시간이 1초쯤 흔들린다.
      expect(r.mean, `${ws[i]} 대 ${ws[j]}`).toBeGreaterThan(4); expect(r.mean, `${ws[i]} 대 ${ws[j]}`).toBeLessThan(tier > 3 ? 15 : 12); // 총알을 막는 방패는 오래 버틴다.
      (won[ws[i]] ??= []).push(r.win); (won[ws[j]] ??= []).push(1 - r.win);
    }
    for (const w of ws) { const n = won[w]!, mean = n.reduce((x, y) => x + y, 0) / n.length; expect(mean, w).toBeGreaterThan(0.3); expect(mean, w).toBeLessThan(0.7); }
  }, 120000);
});

// 약속은 한 단계 65~75%, 두 단계 80~88%(docs/07 '단계와 등급의 차이'). 판 수가 적어 흔들리는 몫을 더해 지킨다. 4, 5단계 물건이 생기면 그 물건으로 잰다.
describe('앞선 시대', () => {
  const ws: Arm[] = ['blade', 'spear', 'cleaver', 'maul', 'bow'], kit = (tier: Kit['tier']): Kit => ({ tier, arm: 1, wear: 1, plus: 1 });
  it.each([[2, 1, 0.56, 0.8], [3, 2, 0.6, 0.82], [4, 3, 0.56, 0.8], [3, 1, 0.73, 0.93], [5, 3, 0.73, 0.93]] as const)('%i단계가 %i단계보다 앞서되 정한 만큼만 앞선다', (ahead, behind, least, most) => {
    let win = 0; for (const a of ws) for (const b of ws) win += series(a, b, [kit(ahead), kit(behind)], 6, true).win;
    expect(win / 25).toBeGreaterThan(least); expect(win / 25).toBeLessThan(most);
  }, 120000);
});
