import { placementProblem } from './territory';
import type { BuildingType, Civ, Command, GameState } from './types';
import { random } from './util';

const PLAN: BuildingType[] = ['house', 'storehouse', 'barracks', 'outpost', 'tower', 'house', 'outpost', 'barracks', 'outpost'];

/** 상대 문명의 기본 AI 지휘관. 유저와 똑같이 명령만 내린다. */
export function thinkRival(state: GameState, civ: Civ): Command[] {
  const out: Command[] = [];
  const mine = state.buildings.filter(b => b.civId === civ.id);
  const hall = mine.find(b => b.type === 'hall');
  if (!hall) return out;
  if (!mine.some(b => b.progress < 1)) {
    const counts = new Map<BuildingType, number>();
    for (const b of mine) counts.set(b.type, (counts.get(b.type) ?? 0) + 1);
    const next = PLAN.find(t => { const n = counts.get(t) ?? 0; counts.set(t, n - 1); return n <= 0; }) ?? 'outpost';
    for (let i = 0; i < 24; i++) {
      const base = next === 'outpost' ? mine[Math.floor(random(state) * mine.length)] : hall;
      const a = random(state) * Math.PI * 2, r = next === 'outpost' ? 14 + random(state) * 18 : 9 + random(state) * 13;
      const at = { x: base.pos.x + Math.cos(a) * r, z: base.pos.z + Math.sin(a) * r };
      if (placementProblem(state, civ.id, next, at) === null) { out.push({ type: 'place', civId: civ.id, building: next, at }); break; }
    }
  }
  const squad = state.squads.find(s => s.civId === civ.id && s.job === 'soldier');
  const ready = state.units.filter(u => u.civId === civ.id && u.job === 'soldier' && u.activity !== 'down').length;
  if (squad) {
    if (squad.order.type !== 'attack' && ready >= 10 && state.time > 300) {
      const targets = state.buildings.filter(b => b.civId !== civ.id);
      const t = targets.sort((a, b) => Math.hypot(a.pos.x - hall.pos.x, a.pos.z - hall.pos.z) - Math.hypot(b.pos.x - hall.pos.x, b.pos.z - hall.pos.z))[0];
      if (t) out.push({ type: 'squadOrder', civId: civ.id, squadId: squad.id, order: { type: 'attack', at: { ...t.pos } } });
    } else if (squad.order.type === 'attack' && ready <= 3) {
      out.push({ type: 'squadOrder', civId: civ.id, squadId: squad.id, order: { type: 'auto' } });
    }
  }
  return out;
}
