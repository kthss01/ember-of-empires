import { describe, expect, it } from 'vitest';
import { MATCH_SECONDS, TICK } from '../src/sim/config';
import { step } from '../src/sim/step';
import type { Civ, Difficulty, ResourceKind, Unit } from '../src/sim/types';
import { createGame } from '../src/sim/world';

/** 이보다 적으면 모자라다고 본다. 구리는 돌터, 철은 큰길부터 */
const FLOOR: [ResourceKind, number, number][] = [['wood', 100, 0], ['stone', 100, 0], ['food', 60, 0], ['gold', 100, 0], ['copper', 50, 1], ['iron', 50, 2]];
const lacking = (c: Civ): boolean => FLOOR.some(([k, n, era]) => c.era >= era && c.stock[k] < n);

/** AI끼리 한 판을 끝까지 둔다. spans는 10분마다 캔 양의 합, 자원이 모자랐던 초, 손을 움직여 일하거나 싸운 초. idle은 저마다 가장 오래 멈춰 있던 초 */
function match(seed: number, difficulty: Difficulty, civs: number) {
  const s = createGame({ seed, difficulty, civs: (['neoul', 'moru', 'irang', 'seori'] as const).slice(0, civs).map(factionId => ({ factionId, heroes: 0 })) });
  const us = s.units.filter(u => u.bot), idle = us.map(() => 0), still = us.map(() => 0), last = us.map(u => ({ ...u.pos })), spans: { mined: number; lack: number; work: number }[][] = [], now = us.map(() => ({ lack: 0, work: 0 }));
  const busy = (u: Unit, i: number): boolean => u.activity === 'down' || !!u.act || s.time - u.workedAt < 1.5 || s.time - u.foughtAt < 3 || Math.abs(u.pos.x - last[i].x) + Math.abs(u.pos.z - last[i].z) > 0.3;
  // 벼림터에 붙어 줄 선 재료를 만드는 것도 일이다. 줄이 정말 줄어들 때만 친다.
  const lines = us.map(() => ''), most = us.map(() => 0);
  const refining = (u: Unit, i: number): boolean => {
    const shop = s.buildings.find(b => b.civId === u.civId && b.type === 'workshop' && Math.hypot(b.pos.x - u.pos.x, b.pos.z - u.pos.z) < 8), now = shop?.queue.length ? JSON.stringify(shop.queue) : '', moved = !!u.hero?.work && now !== '' && now !== lines[i];
    lines[i] = now;
    return moved;
  };
  let ticks = 0;
  while (s.winner === null && ticks < (MATCH_SECONDS + 5) / TICK) {
    step(s, TICK); ticks++;
    if (ticks % 20 === 0) us.forEach((u, i) => { const making = refining(u, i); still[i] = busy(u, i) || making ? 0 : still[i] + 1; last[i] = { ...u.pos }; idle[i] = Math.max(idle[i], still[i]); if (lacking(s.civs[u.civId])) now[i].lack++; if (making || s.time - u.workedAt < 1.5 || s.time - u.foughtAt < 3) now[i].work++; most[i] = Math.max(most[i], s.buildings.filter(b => b.civId === u.civId && b.progress >= 1).length); });
    if (ticks % (20 * 600) === 0) spans.push(us.map((u, i) => ({ mined: Math.round(s.civs[u.civId].deeds.mined), ...now[i] }))), now.forEach(n => { n.lack = n.work = 0; });
  }
  return { s, us, idle, spans, most };
}

describe('AI끼리 한 판', () => {
  it.each([[1, 'normal', 2], [2, 'easy', 2], [3, 'normal', 4]] as const)('씨앗 %i, %s, %i명: 멈추거나 갇히지 않고 끝까지 살림을 키운다', (seed, level, civs) => {
    const { s, us, idle, spans, most } = match(seed, level, civs);
    expect(s.winner).not.toBeNull(); expect(s.time).toBeGreaterThan(30 * 60);
    for (const [i, u] of us.entries()) {
      const c = s.civs[u.civId], note = `문명 ${c.id}`;
      expect(idle[i], `${note} 멈춤`).toBeLessThan(75);
      expect(c.era, `${note} 시대`).toBeGreaterThanOrEqual(1);
      if (level === 'normal' && s.time > 60 * 60) expect(c.era, `${note} 한 시간 뒤의 시대`).toBeGreaterThanOrEqual(3);
      expect(most[i], `${note} 건물`).toBeGreaterThanOrEqual(8);
      if (!s.buildings.some(b => b.civId === c.id && b.type === 'hall')) continue; // 싸움에 져서 나라가 무너진 쪽
      // 10분마다 캔 양이 계속 늘어난다. 하나도 안 캤다면 그동안 모자란 자원이 한 번도 없었고, 짓고 만들고 싸우느라 바빴어야 한다.
      for (let k = 1; k < spans.length; k++) {
        const { mined, lack, work } = spans[k][i], when = `${note} ${k * 10}~${k * 10 + 10}분`;
        if (mined > spans[k - 1][i].mined) continue;
        expect(lack, `${when} 하나도 안 캤는데 자원이 모자랐던 초`).toBe(0);
        expect(work, `${when} 하나도 안 캔 동안 일하거나 싸운 초`).toBeGreaterThan(180);
      }
      for (const n of Object.values(c.stock)) expect(n).toBeGreaterThanOrEqual(-1e-6);
    }
  }, 240_000);
});
