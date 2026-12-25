import { step } from '../src/sim/step';
import { TICK } from '../src/sim/config';
import { createGame } from '../src/sim/world';
import { PROTOCOL } from '../src/net/protocol';
import type { SavedRoom } from './room';

export { PROTOCOL };
const picks = ['neoul', 'moru', 'irang', 'seori'] as const;
/** 네 사람이 저마다 한 문명을 맡아 minutes분까지 온 방. 사람이 돌아오기 전까지는 AI가 한 것으로 친다. */
export function roomAt(minutes: number, seed = 3): SavedRoom {
  const state = createGame({ seed, difficulty: 'normal', civs: picks.map(factionId => ({ factionId, heroes: 0 })) });
  while (state.time < minutes * 60 && state.winner === null) step(state, TICK);
  return { code: '', phase: 'playing', mode: 'versus', difficulty: 'normal', fill: false, state, seats: picks.map((faction, i) => { const u = state.units.find(x => x.kind === 'hero' && x.civId === i)!; return { name: `손님 ${i + 1}`, faction, ready: true, key: `k${i}`, left: false, owner: { unitId: u.id, civId: i, allies: [u.id] }, done: 0 }; }) };
}
