import { BUILDINGS, ERAS, ERA_NAMES, FACTIONS, RESEARCH, UNIT } from './config';
import { tileShare } from './territory';
import type { BuildingType, Civ, Era, GameState, Job } from './types';
import { pushEvent } from './util';

const START_NPC = 24;

export const buildingHp = (type: BuildingType, era: Era): number => BUILDINGS[type].hp * ERAS[era].buildingHp;
export const npcHp = (job: Job, era: Era): number => (job === 'soldier' ? Math.round(UNIT.soldierHp * ERAS[era].soldierHp) : UNIT.workerHp);

/** 연구가 기본보다 몇 배 빠른가 */
export function researchSpeed(state: GameState, civId: number): number {
  const people = state.units.reduce((n, u) => n + (u.civId === civId && !u.hero ? 1 : 0), 0);
  const shops = state.buildings.reduce((n, b) => n + (b.civId === civId && b.type === 'workshop' && b.progress >= 1 ? 1 : 0), 0);
  return 1 + RESEARCH.people * Math.max(0, people / START_NPC - 1) + RESEARCH.land * tileShare(state, civId) + RESEARCH.workshop * shops;
}

export function stepResearch(state: GameState, civ: Civ, dt: number): void {
  const need = ERAS[civ.era].research;
  if (!need) return;
  civ.research = Math.min(1, civ.research + (dt * researchSpeed(state, civ.id)) / need);
  if (civ.research >= 1) advanceEra(state, civ);
}

function advanceEra(state: GameState, civ: Civ): void {
  civ.era = (civ.era + 1) as Era;
  civ.research = ERAS[civ.era].research ? 0 : 1;
  for (const b of state.buildings) if (b.civId === civ.id) {
    const max = buildingHp(b.type, civ.era);
    b.hp *= max / b.maxHp; b.maxHp = max;
  }
  for (const u of state.units) if (u.civId === civ.id && !u.hero) {
    const max = npcHp(u.job, civ.era);
    if (u.activity !== 'down') u.hp += max - u.maxHp;
    u.maxHp = max;
  }
  pushEvent(state, `${FACTIONS[civ.factionId].name}, '${ERA_NAMES[civ.era]}' 시대를 열었습니다`, null, undefined, 'era', civ.id);
}
