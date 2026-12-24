import { NPC } from './config';
import { nearestFoe, startSwing } from './combat';
import { NPCS, WEAPONS } from './items';
import type { Lookup } from './lookup';
import { face, goTo } from './move';
import type { GameState, Unit } from './types';
import { dist } from './util';

/** 용병과 야만인의 몸놀림. NPC 세션이 채운다: 성벽 뚫기, 원거리 거리 두기, 공격 예고(dangers), 짐승, 습격 */
export function stepNpc(state: GameState, L: Lookup, u: Unit, dt: number): void {
  if (u.act) return;
  u.activity = 'idle';
  const foe = nearestFoe(state, L, u.civId, u.pos, NPC.aggro);
  if (foe) {
    const w = WEAPONS[NPCS[u.kind as keyof typeof NPCS].weapon], reach = w.range ? 14 : w.reach - 0.4;
    if (dist(foe.pos, u.pos) > reach) goTo(state, L, u, foe.pos, reach, dt);
    else { face(u, foe.pos); startSwing(state, u, { x: foe.pos.x - u.pos.x, z: foe.pos.z - u.pos.z }); }
    return;
  }
  const order = u.squadId === null ? null : L.squads.get(u.squadId)?.order, camp = state.camps.find(c => c.id === u.campId), hall = L.halls[u.civId];
  const lead = order?.type === 'follow' ? state.units.find(x => x.id === order.unitId && x.activity !== 'down') : null;
  const post = lead?.pos ?? (order && 'at' in order ? order.at : camp?.pos ?? hall?.pos);
  if (post) goTo(state, L, u, post, lead ? 3 : camp ? 3 + (u.id % 3) : 8 + (u.id % 3), dt);
}
