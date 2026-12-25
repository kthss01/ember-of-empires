import { describe, expect, it } from 'vitest';
import { MATCH_SECONDS, TICK } from '../src/sim/config';
import { step } from '../src/sim/step';
import type { Civ, Difficulty, ResourceKind, Unit } from '../src/sim/types';
import { createGame } from '../src/sim/world';

/** 이보다 적으면 모자라다고 본다. 구리는 돌터, 철은 큰길부터 */
const FLOOR: [ResourceKind, number, number][] = [['wood', 100, 0], ['stone', 100, 0], ['food', 60, 0], ['gold', 100, 0], ['copper', 50, 1], ['iron', 50, 2]];
const lacking = (c: Civ): boolean => FLOOR.some(([k, n, era]) => c.era >= era && c.stock[k] < n);

/** AI끼리 한 판을 끝까지 둔다. spans는 10분마다 캔 양의 합과, 손을 움직여 일하거나 싸운 초.
 * empty는 평화로운데 자원이 모자란 채로 빈손으로 보낸 초를, 캐거나 짓거나 고용하거나 야영지와 옛터를 끝내거나 넉넉해질 때까지 더한 것 가운데 가장 긴 것.
 * 멈춰 선 것뿐 아니라 같은 길을 오가며 헛도는 것도 잡는다. 공방전과 그 예고 동안은 싸우고 돌아오느라 못 캐는 것이 당연해 세지 않는다. idle은 저마다 가장 오래 멈춰 있던 초 */
function match(seed: number, difficulty: Difficulty, civs: number) {
  const s = createGame({ seed, difficulty, civs: (['neoul', 'moru', 'irang', 'seori'] as const).slice(0, civs).map(factionId => ({ factionId, heroes: 0 })) });
  const us = s.units.filter(u => u.bot), idle = us.map(() => 0), still = us.map(() => 0), last = us.map(u => ({ ...u.pos })), spans: { mined: number; work: number }[][] = [], now = us.map(() => ({ work: 0, dug: 0, empty: 0 })), empty = us.map(() => 0);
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
    if (ticks % 20 === 0) us.forEach((u, i) => { const making = refining(u, i); still[i] = busy(u, i) || making ? 0 : still[i] + 1; last[i] = { ...u.pos }; idle[i] = Math.max(idle[i], still[i]); 
      const c = s.civs[u.civId], n = now[i], hands = making || s.time - u.workedAt < 1.5 || s.time - u.foughtAt < 3;
      if (hands) n.work++;
      const d = c.deeds, got = d.mined + 1e4 * (d.built + d.hired + d.camps + d.relics);
      if (got > n.dug || !lacking(c)) { n.dug = got; n.empty = 0; } else if (!hands && s.siege.phase === 'peace' && u.activity !== 'down') empty[i] = Math.max(empty[i], ++n.empty);
      most[i] = Math.max(most[i], s.buildings.filter(b => b.civId === u.civId && b.progress >= 1).length); });
    if (ticks % (20 * 600) === 0) spans.push(us.map((u, i) => ({ mined: Math.round(s.civs[u.civId].deeds.mined), work: now[i].work }))), now.forEach(n => { n.work = 0; });
  }
  return { s, us, idle, spans, empty, most };
}

describe('AI끼리 한 판', () => {
  it.each([[1, 'normal', 2], [2, 'easy', 2], [3, 'normal', 4], [4, 'normal', 2]] as const)('씨앗 %i, %s, %i명: 멈추거나 갇히지 않고 끝까지 살림을 키운다', (seed, level, civs) => {
    const { s, us, idle, spans, empty, most } = match(seed, level, civs);
    expect(s.winner).not.toBeNull(); expect(s.time).toBeGreaterThan(30 * 60);
    for (const [i, u] of us.entries()) {
      const c = s.civs[u.civId], note = `문명 ${c.id}`;
      expect(idle[i], `${note} 멈춤`).toBeLessThan(75);
      expect(c.era, `${note} 시대`).toBeGreaterThanOrEqual(1);
      expect(most[i], `${note} 건물`).toBeGreaterThanOrEqual(8);
      if (!s.buildings.some(b => b.civId === c.id && b.type === 'hall')) continue; // 싸움에 져서 나라가 무너진 쪽
      if (level === 'normal' && s.time > 60 * 60) expect(c.era, `${note} 한 시간 뒤의 시대`).toBeGreaterThanOrEqual(3);
      // 건강한 판은 가장 길어야 54초, 막힌 공사터를 오가며 헛돌던 판은 163초였다(씨앗 1~6).
      expect(empty[i], `${note} 자원이 모자란데 빈손으로 보낸 초`).toBeLessThan(100);
      // 위의 기준은 손이 노는 시간만 센다. 짓고 가공하느라 바쁜 채 한 번도 캐지 않는 것(철 3개로 10분)은 놓치므로 이것을 따로 본다.
      // 주민이 거들어도 손으로 캐기를 잊지 않는다. 곳간이 다 찬 채 공방전이 끼면 10분을 넘기기도 해서 20분씩 본다.
      for (let k = 2; k < spans.length; k++) expect(spans[k][i].mined, `${note} ${k * 10 - 10}~${k * 10 + 10}분에 손으로 캔 양. 일하거나 싸운 초 ${spans[k - 1][i].work + spans[k][i].work}`).toBeGreaterThan(spans[k - 2][i].mined);
      for (const n of Object.values(c.stock)) expect(n).toBeGreaterThanOrEqual(-1e-6);
    }
  }, 240_000);
});
