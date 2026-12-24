import { GRID, HERO, noStock, WORLD } from './config';
import { BUILDINGS } from './config';
import { buildingHp } from './era';
import { NODES } from './goods';
import { firstSiege } from './siege';
import { maxHpOf } from './stats';
import { recomputeTerritory } from './territory';
import { fillBeasts, fillCamp } from './wild';
import type { Building, BuildingType, Civ, Difficulty, FactionId, GameState, Mode, ResourceKind, Unit, UnitKind, Vec2 } from './types';
import { dist, pushEvent, random } from './util';

export interface CivSetup { factionId: FactionId; /** 사람이 조종하는 캐릭터 수. 0이면 AI가 하나를 조종한다. */ heroes: number }
export interface GameSetup { seed: number; civs: CivSetup[]; difficulty?: Difficulty; mode?: Mode }

export const STARTS: Vec2[] = [{ x: -48, z: 48 }, { x: 48, z: -48 }, { x: -48, z: -48 }, { x: 48, z: 48 }];

export function makeUnit(state: GameState, civId: number, kind: UnitKind, pos: Vec2, name = ''): Unit {
  const hero = kind === 'hero';
  const u: Unit = {
    id: state.nextId++, civId, kind, name, squadId: null, hero: hero ? { dir: { x: 0, z: 0 }, sprint: false, work: false, attack: false, block: false, aiming: false, aim: { x: 0, z: 0 }, pitch: 0 } : null,
    bot: null, job: hero ? 'gatherer' : 'soldier', pos: { ...pos }, facing: 0, hp: 1, maxHp: 1, stamina: HERO.stamina, carry: null, activity: 'idle', act: null,
    push: { x: 0, z: 0 }, draw: 0, reloadAt: 0, ammo: 0, blocking: false, blockAt: 0, cooldown: 0, combo: 0, comboUntil: 0,
    mastery: { gatherer: 0, builder: 0, crafter: 0, soldier: 0 }, ready: {}, gear: { weapon: null, head: null, body: null, feet: null, cloak: null, axe: null, pick: null, hammer: null, charm: null },
    bag: [], potions: 0, fed: 80, warmth: 100, meal: null, dishes: {}, slow: { until: 0, power: 0 }, haste: { until: 0, power: 0 }, sharpUntil: 0, tough: { until: 0, power: 0 }, focus: { until: 0, power: 0 }, poise: 0, queued: null,
    reviveAt: 0, hurtAt: -99, foughtAt: -99, staggerAt: -99, beat: 0, rhythm: 0, struck: false, idleBeats: 0, workedAt: -99, kills: 0, deaths: 0, nav: null, target: null, thinkAt: 0, campId: null, vehicleId: null,
  };
  u.maxHp = u.hp = maxHpOf(state, u);
  state.units.push(u);
  return u;
}
export function makeBuilding(state: GameState, civId: number, type: BuildingType, pos: Vec2, done = false, rot = 0): Building {
  const maxHp = buildingHp(type, state.civs[civId].era);
  const b: Building = {
    id: state.nextId++, civId, type, pos: { ...pos }, maxHp, hp: done ? maxHp : maxHp * 0.1, delivered: done ? { ...BUILDINGS[type].cost } : {},
    progress: done ? 1 : 0, level: 1, upgrade: null, cooldown: 0, rot, hurtBy: null, hurtAt: -99, queue: [], braceUntil: 0, fine: 0,
  };
  state.buildings.push(b);
  return b;
}
function makeCiv(id: number, factionId: FactionId, wild: boolean): Civ {
  return {
    id, factionId, wild, stock: { ...noStock(), ...(wild ? {} : { wood: 30, stone: 20, food: 40, fiber: 10, gold: 20 }) }, era: 0, research: 0, knowledge: wild ? 0 : 40, techs: [], insights: [],
    culture: 0, observation: 0, starStage: 0, hold: 0, landHold: 0, told: [], policy: 'labour', policyAt: 0, deeds: { mined: 0, built: 0, crafted: 0, camps: 0, relics: 0, kills: 0, refined: 0, traded: 0, hired: 0 }, prices: {},
  };
}
/** 야영지와 옛터의 자리. 지도 한가운데를 두고 마주 보게 놓아 두 문명에게 공평하다. */
const CAMP_SPOTS: { level: number; at: Vec2; raidAt: number }[] = [
  { level: 3, at: { x: 0, z: 0 }, raidAt: 900 },
  { level: 2, at: { x: 36, z: 15 }, raidAt: 600 }, { level: 2, at: { x: -36, z: -15 }, raidAt: 600 },
  { level: 1, at: { x: -62, z: 4 }, raidAt: 330 }, { level: 1, at: { x: 62, z: -4 }, raidAt: 330 },
  { level: 1, at: { x: 4, z: 62 }, raidAt: 450 }, { level: 1, at: { x: -4, z: -62 }, raidAt: 450 },
];
const RELIC_SPOTS: Vec2[] = [{ x: -40, z: 11 }, { x: 40, z: -11 }, { x: -4, z: 44 }, { x: 4, z: -44 }, { x: -70, z: -16 }, { x: 70, z: 16 }, { x: -16, z: 19 }, { x: 16, z: -19 }];

function addPatch(state: GameState, kind: ResourceKind, center: Vec2, count: number, spread: number): void {
  const limit = WORLD / 2 - 4, amount = NODES[kind].amount;
  for (let i = 0, tries = 0; i < count && tries < count * 12; tries++) {
    const a = random(state) * Math.PI * 2, r = Math.sqrt(random(state)) * spread, pos = { x: center.x + Math.cos(a) * r, z: center.z + Math.sin(a) * r };
    if (Math.abs(pos.x) > limit || Math.abs(pos.z) > limit || state.nodes.some(n => dist(n.pos, pos) < 2.1) || state.buildings.some(b => dist(b.pos, pos) < 9)
      || state.camps.some(c => dist(c.pos, pos) < 5) || state.relics.some(r => dist(r.pos, pos) < 4)) continue;
    state.nodes.push({ id: state.nextId++, kind, pos, amount, max: amount });
    i++;
  }
}

export function createGame(setup: GameSetup): GameState {
  if (setup.civs.length < 2 || setup.civs.length > STARTS.length) throw new Error('문명은 2~4개여야 합니다');
  const state: GameState = {
    time: 0, rng: setup.seed | 0, nextId: 1, mode: setup.mode ?? 'match', civs: [], units: [], squads: [], buildings: [], vehicles: [], nodes: [],
    tiles: new Array(GRID * GRID).fill(-1), tileVersion: 0, events: [], siege: firstSiege(), difficulty: setup.difficulty ?? 'easy',
    ruins: [], alarms: [], regrowth: [], camps: [], relics: [], shots: [], hits: [], dangers: [], winner: null, winReason: '',
  };
  setup.civs.forEach((c, id) => {
    const home = STARTS[id];
    state.civs.push(makeCiv(id, c.factionId, false));
    makeBuilding(state, id, 'hall', home, true);
    for (let h = 0; h < Math.max(1, c.heroes); h++) {
      const u = makeUnit(state, id, 'hero', { x: home.x + 6 + h * 2, z: home.z - 9 });
      if (!c.heroes) u.bot = { thinkAt: 1, planAt: 0, goal: '', targetId: null, at: null, restUntil: 0, seenAct: 0, dodgeAt: 0 };
    }
  });
  for (const c of CAMP_SPOTS) state.camps.push({ id: state.nextId++, pos: { ...c.at }, level: c.level, cleared: false, respawnAt: 0, raidAt: c.raidAt, strength: 0, foughtBy: null, raid: null });
  for (const at of RELIC_SPOTS) state.relics.push({ id: state.nextId++, pos: { ...at }, found: null, progress: 0 });
  // 시작 지점마다 같은 양의 기본 자원을 두고, 귀한 자원은 두 문명 사이의 빈 땅에 둔다.
  for (const civ of state.civs) {
    const h = STARTS[civ.id], ix = -Math.sign(h.x), iz = -Math.sign(h.z);
    addPatch(state, 'wood', { x: h.x + ix * 22, z: h.z - iz * 8 }, 14, 11);
    addPatch(state, 'food', { x: h.x - ix * 10, z: h.z + iz * 20 }, 7, 7);
    addPatch(state, 'stone', { x: h.x + ix * 18, z: h.z + iz * 22 }, 7, 6);
    addPatch(state, 'fiber', { x: h.x - ix * 4, z: h.z - iz * 16 }, 5, 6);
    addPatch(state, 'herb', { x: h.x + ix * 30, z: h.z + iz * 6 }, 3, 5);
  }
  addPatch(state, 'copper', { x: -22, z: 4 }, 4, 6); addPatch(state, 'copper', { x: 22, z: -4 }, 4, 6);
  addPatch(state, 'iron', { x: 0, z: 0 }, 6, 9); addPatch(state, 'gold', { x: -6, z: -14 }, 2, 4); addPatch(state, 'gold', { x: 6, z: 14 }, 2, 4);
  addPatch(state, 'gem', { x: 30, z: 24 }, 2, 6); addPatch(state, 'gem', { x: -30, z: -24 }, 2, 6);
  addPatch(state, 'wood', { x: -14, z: -30 }, 16, 13); addPatch(state, 'wood', { x: 14, z: 30 }, 16, 13);
  addPatch(state, 'food', { x: 34, z: 8 }, 6, 8); addPatch(state, 'food', { x: -34, z: -8 }, 6, 8);
  // 야만인은 맨 끝 번호의 문명이다. 움직임은 wild.ts가 맡는다.
  state.civs.push(makeCiv(state.civs.length, 'moru', true));
  for (const c of state.camps) fillCamp(state, c);
  fillBeasts(state);
  recomputeTerritory(state);
  pushEvent(state, '첫 불씨가 켜졌습니다. 자원을 모아 터전을 넓히세요.');
  return state;
}
