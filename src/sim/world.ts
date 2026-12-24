import { BUILDINGS, GRID, JOB_NAMES, UNIT, WORLD } from './config';
import { buildingHp, npcHp } from './era';
import { firstSiege } from './siege';
import { recomputeTerritory } from './territory';
import type { Building, BuildingType, Difficulty, FactionId, GameState, Job, ResourceKind, Unit, Vec2 } from './types';
import { dist, pushEvent, random } from './util';

export interface CivSetup { factionId: FactionId; heroes: number }
export interface GameSetup { seed: number; civs: CivSetup[]; /** AI 문명의 실력. 기본은 쉬움 */ difficulty?: Difficulty }

const STARTS: Vec2[] = [{ x: -48, z: 48 }, { x: 48, z: -48 }, { x: -48, z: -48 }, { x: 48, z: 48 }];

export function makeUnit(state: GameState, civId: number, squadId: number | null, job: Job, pos: Vec2, hero = false): Unit {
  const maxHp = hero ? UNIT.heroHp : npcHp(job, state.civs[civId].era);
  const u: Unit = {
    id: state.nextId++, civId, squadId, job, pos: { ...pos }, facing: 0, hp: maxHp, maxHp,
    hero: hero ? { dir: { x: 0, z: 0 }, sprint: false, work: false, attack: false } : null,
    carry: null, activity: 'idle', cooldown: 0, reviveAt: 0, workedAt: -99, nav: null, target: null, thinkAt: 0,
  };
  state.units.push(u);
  return u;
}

export function makeBuilding(state: GameState, civId: number, type: BuildingType, pos: Vec2, done = false, rot = 0): Building {
  const maxHp = buildingHp(type, state.civs[civId].era);
  const b: Building = {
    id: state.nextId++, civId, type, pos: { ...pos }, maxHp, hp: done ? maxHp : maxHp * 0.1,
    delivered: done ? { ...BUILDINGS[type].cost } : { wood: 0, stone: 0, food: 0 }, progress: done ? 1 : 0, cooldown: 0, rot, hurtBy: null, hurtAt: -99,
  };
  state.buildings.push(b);
  return b;
}

function addPatch(state: GameState, kind: ResourceKind, center: Vec2, count: number, spread: number): void {
  const amount = { wood: 40, stone: 70, food: 45 }[kind];
  const limit = WORLD / 2 - 4;
  for (let i = 0, tries = 0; i < count && tries < count * 12; tries++) {
    const a = random(state) * Math.PI * 2, r = Math.sqrt(random(state)) * spread;
    const pos = { x: center.x + Math.cos(a) * r, z: center.z + Math.sin(a) * r };
    if (Math.abs(pos.x) > limit || Math.abs(pos.z) > limit) continue;
    if (state.nodes.some(n => dist(n.pos, pos) < 2.1)) continue;
    if (state.buildings.some(b => dist(b.pos, pos) < 9)) continue;
    state.nodes.push({ id: state.nextId++, kind, pos, amount, max: amount });
    i++;
  }
}

export function createGame(setup: GameSetup): GameState {
  if (setup.civs.length < 2 || setup.civs.length > STARTS.length) throw new Error('문명은 2~4개여야 합니다');
  const state: GameState = {
    time: 0, rng: setup.seed | 0, nextId: 1, civs: [], units: [], squads: [], buildings: [], nodes: [],
    tiles: new Array(GRID * GRID).fill(-1), tileVersion: 0, events: [], siege: firstSiege(),
    difficulty: setup.difficulty ?? 'easy', ruins: [], alarms: [], regrowth: [], winner: null, winReason: '',
  };
  setup.civs.forEach((c, id) => {
    const home = STARTS[id];
    state.civs.push({ id, factionId: c.factionId, stock: { wood: 90, stone: 60, food: 80 }, era: 0, research: 0, policy: 'balanced', ai: c.heroes === 0, aiThinkAt: 8 + random(state) * 4 });
    makeBuilding(state, id, 'hall', home, true);
    const jobs: Job[] = ['gatherer', 'gatherer', 'builder', 'soldier'];
    jobs.forEach((job, n) => {
      const same = jobs.slice(0, n).filter(j => j === job).length + 1;
      const count = jobs.filter(j => j === job).length;
      const squad = { id: state.nextId++, civId: id, name: count > 1 ? `${JOB_NAMES[job]} ${same}조` : `${JOB_NAMES[job]}조`, job, order: { type: 'auto' as const } };
      state.squads.push(squad);
      for (let k = 0; k < 6; k++) {
        const a = ((n * 6 + k) / 24) * Math.PI * 2;
        makeUnit(state, id, squad.id, job, { x: home.x + Math.cos(a) * 7, z: home.z + Math.sin(a) * 7 });
      }
    });
    for (let h = 0; h < c.heroes; h++) makeUnit(state, id, null, 'gatherer', { x: home.x + 6 + h * 2, z: home.z - 9 }, true);
  });
  // 시작 지점마다 같은 양의 자원을 두어 출발 조건을 맞춘다.
  for (const civ of state.civs) {
    const h = STARTS[civ.id], ix = -Math.sign(h.x), iz = -Math.sign(h.z);
    addPatch(state, 'wood', { x: h.x + ix * 22, z: h.z - iz * 8 }, 16, 11);
    addPatch(state, 'food', { x: h.x - ix * 10, z: h.z + iz * 20 }, 9, 7);
    addPatch(state, 'stone', { x: h.x + ix * 18, z: h.z + iz * 22 }, 8, 6);
  }
  addPatch(state, 'stone', { x: 0, z: 0 }, 14, 13);
  addPatch(state, 'wood', { x: -14, z: -26 }, 20, 15);
  addPatch(state, 'wood', { x: 14, z: 26 }, 20, 15);
  addPatch(state, 'food', { x: 30, z: 8 }, 8, 8);
  addPatch(state, 'food', { x: -30, z: -8 }, 8, 8);
  recomputeTerritory(state);
  pushEvent(state, '첫 불씨가 켜졌습니다. 자원을 모아 터전을 넓히세요.');
  return state;
}
