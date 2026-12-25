import { WORLD } from './config';
import { NODES } from './goods';
import { landOf, siteProblem } from './land';
import type { GameState, Vec2 } from './types';
import { dist, length, random } from './util';

// 땅에 묻혀 있던 석탄과 석유. 세상의 누군가 그 시대를 처음 열면 온 맵에 함께 드러난다.

/** 한 사분면에 놓는 무더기: 화톳마루에서의 거리와 한 무더기의 자원 수 */
const SEAMS: Record<'coal' | 'oil', { far: [number, number]; count: number }[]> = {
  coal: [{ far: [26, 42], count: 3 }, { far: [48, 66], count: 4 }, { far: [58, 80], count: 4 }],
  oil: [{ far: [34, 52], count: 3 }, { far: [66, 92], count: 4 }],
};
const turn = (p: Vec2, k: number): Vec2 => { let { x, z } = p; for (let i = 0; i < k; i++) [x, z] = [-z, x]; return { x, z }; };

/** 드러난 자리의 가운데들을 돌려준다. 네 사분면이 똑같고, 건물이 선 곳만 조금씩 비켜난다. */
export function revealSeam(state: GameState, kind: 'coal' | 'oil'): Vec2[] {
  if (state.nodes.some(n => n.kind === kind) || state.regrowth.some(r => r.kind === kind)) return [];
  const land = landOf(state), home = land.homes[0] ?? { x: WORLD * 0.325, z: WORLD * 0.325 }, corner = { x: Math.abs(home.x), z: Math.abs(home.z) }, out: Vec2[] = [];
  const dry = (at: Vec2, room: number) => Math.max(Math.abs(at.x), Math.abs(at.z)) < WORLD / 2 - 10 && !siteProblem(land, at, room);
  const clear = (at: Vec2, room: number) => dry(at, 1.2) && !state.nodes.some(n => n.amount > 0 && dist(n.pos, at) < room) && !state.regrowth.some(r => dist(r.pos, at) < room) && !state.buildings.some(b => dist(b.pos, at) < 6) && !state.camps.some(c => dist(c.pos, at) < 7);
  for (const seam of SEAMS[kind]) {
    let best: Vec2 | null = null, bestScore = -Infinity;
    for (let i = 0; i < 90; i++) {
      const a = random(state) * Math.PI * 2, r = seam.far[0] + random(state) * (seam.far[1] - seam.far[0]), at = { x: corner.x + Math.cos(a) * r, z: corner.z + Math.sin(a) * r };
      if (at.x < 6 || at.z < 6 || out.some(o => dist(o, at) < 24)) continue; // 제 사분면 안에서, 서로 떨어져
      // 네 곳을 모두 보아 가장 많은 곳에서 비어 있는 자리를 고른다.
      const score = [0, 1, 2, 3].reduce((n, k) => { const p = turn(at, k); return n + (dry(p, 5) ? 3 : dry(p, 2) ? 1 : -4) + (clear(p, 4) ? 1 : 0); }, 0) + random(state) * 0.5;
      if (score > bestScore) { bestScore = score; best = at; }
    }
    if (best) out.push(best);
  }
  const all: Vec2[] = [];
  out.forEach((mid, s) => { for (let k = 0; k < 4; k++) {
    const at = turn(mid, k); all.push(at);
    for (let i = 0, put = 0; i < 80 && put < SEAMS[kind][s].count; i++) { // 가운데에서 바깥으로 돌며 빈자리에 놓는다.
      const r = 1.6 + i * 0.16, p = { x: at.x + Math.cos(i * 2.4) * r, z: at.z + Math.sin(i * 2.4) * r };
      if (length(p.x, p.z) < 8 || !clear(p, 2.6)) continue;
      state.nodes.push({ id: state.nextId++, kind, pos: p, amount: NODES[kind].amount, max: NODES[kind].amount }); put++;
    }
  } });
  return all;
}
