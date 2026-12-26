import { firstCards, newBook } from './cards';
import { GRID, HAMLET, HERO, noStock, TRADER } from './config';
import { BUILDINGS } from './config';
import { buildingHp } from './era';
import { settle } from './folk';
import { NODES } from './goods';
import { HOME, landOf } from './land';
import { firstSiege } from './siege';
import { maxHpOf } from './stats';
import { recomputeTerritory } from './territory';
import { fillBeasts, fillCamp } from './wild';
import type { Building, BuildingType, Civ, Difficulty, FactionId, GameState, Mode, ResourceKind, Unit, UnitKind, Vec2 } from './types';
import { hamletWalls } from './shape';
import { dist, pushEvent } from './util';

export interface CivSetup { factionId: FactionId; /** 사람이 조종하는 캐릭터 수. 0이면 AI가 하나를 조종한다. */ heroes: number }
export interface GameSetup { seed: number; civs: CivSetup[]; difficulty?: Difficulty; mode?: Mode }

/** 시작 자리. 두 명이면 마주 보는 모서리에서 시작한다. */
export const STARTS: Vec2[] = [{ x: -HOME, z: HOME }, { x: HOME, z: -HOME }, { x: -HOME, z: -HOME }, { x: HOME, z: HOME }];

export function makeUnit(state: GameState, civId: number, kind: UnitKind, pos: Vec2, name = ''): Unit {
  const hero = kind === 'hero';
  const u: Unit = {
    id: state.nextId++, civId, kind, name, squadId: null, hero: hero ? { dir: { x: 0, z: 0 }, sprint: false, work: false, attack: false, block: false, aiming: false, aim: { x: 0, z: 0 }, pitch: 0 } : null,
    bot: null, job: hero ? 'gatherer' : 'soldier', pos: { ...pos }, facing: 0, hp: 1, maxHp: 1, stamina: HERO.stamina, carry: null, activity: 'idle', act: null,
    push: { x: 0, z: 0 }, draw: 0, reloadAt: 0, ammo: 0, blocking: false, blockAt: 0, cooldown: 0, combo: 0, comboUntil: 0,
    mastery: { gatherer: 0, builder: 0, crafter: 0, soldier: 0 }, ready: {}, gear: { weapon: null, head: null, body: null, feet: null, cloak: null, axe: null, pick: null, hammer: null, charm: null, charm2: null },
    bag: [], potions: 0, fed: 80, warmth: 100, meal: null, dishes: {}, slow: { until: 0, power: 0 }, haste: { until: 0, power: 0 }, sharpUntil: 0, tough: { until: 0, power: 0 }, focus: { until: 0, power: 0 }, poise: 0, queued: null,
    reviveAt: 0, hurtAt: -99, foughtAt: -99, staggerAt: -99, beat: 0, rhythm: 0, struck: false, idleBeats: 0, workedAt: -99, kills: 0, deaths: 0, nav: null, target: null, thinkAt: 0, campId: null, vehicleId: null, ...(hero && { cards: newBook() }),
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
export function createGame(setup: GameSetup): GameState {
  if (setup.civs.length < 2 || setup.civs.length > STARTS.length) throw new Error('문명은 2~4개여야 합니다');
  const state: GameState = {
    time: 0, rng: setup.seed | 0, nextId: 1, mode: setup.mode ?? 'match', civs: [], units: [], squads: [], buildings: [], vehicles: [], nodes: [],
    tiles: new Array(GRID * GRID).fill(-1), tileVersion: 0, events: [], siege: firstSiege(), difficulty: setup.difficulty ?? 'easy',
    ruins: [], alarms: [], regrowth: [], camps: [], relics: [], shots: [], hits: [], dangers: [], drops: [], winner: null, winReason: '', landSeed: setup.seed | 0,
  };
  const land = landOf(state);
  setup.civs.forEach((c, id) => {
    const home = STARTS[id];
    state.civs.push(makeCiv(id, c.factionId, false));
    makeBuilding(state, id, 'hall', home, true);
    for (let h = 0; h < Math.max(1, c.heroes); h++) {
      const u = makeUnit(state, id, 'hero', { x: home.x + 6 + h * 2, z: home.z - 9 });
      if (!c.heroes) u.bot = { thinkAt: 1, planAt: 0, goal: '', targetId: null, at: null, restUntil: 0, seenAct: 0, dodgeAt: 0 };
    }
  });
  // 자원, 야영지, 옛터는 맵이 정한 자리에 놓는다. 네 자리가 똑같다.
  const camp = (level: number, at: Vec2, raidAt: number) => state.camps.push({ id: state.nextId++, pos: { ...at }, level, cleared: false, respawnAt: 0, raidAt, strength: 0, foughtBy: null, raid: null });
  const node = (kind: ResourceKind, at: Vec2) => { const amount = NODES[kind].amount; state.nodes.push({ id: state.nextId++, kind, pos: { ...at }, amount, max: amount }); };
  for (const c of land.camps) camp(c.level, c.at, c.raidAt);
  for (const at of land.relics) state.relics.push({ id: state.nextId++, pos: { ...at }, found: null, progress: 0 });
  for (const n of land.nodes) node(n.kind, n.at);
  // 아무도 시작하지 않은 자리는 소굴이 지키는 빈 터다. 금이 더 있어 가장 좋은 두 번째 터전이 된다.
  // 그 가운데 하나에는 소굴 대신 이웃 마을이 선다. 문명이 둘이면 두 자리가 똑같이 머니 씨앗으로 고른다.
  const empty = STARTS.slice(setup.civs.length), town = state.mode === 'match' && empty.length ? empty[Math.abs(setup.seed | 0) % empty.length] : null;
  if (town) state.hamlet = { pos: { ...town }, ask: null, nextAt: HAMLET.every, bond: setup.civs.map(() => 0), friend: null, round: 0 };
  if (town) state.nodes = state.nodes.filter(n => !hamletWalls(town).some(w => dist(w, n.pos) < w.r + 1)); // 오두막에 깔린 자원은 치운다
  if (state.mode === 'match') state.trader = { nextAt: TRADER.first, walked: setup.civs.map(() => 0), visit: null };
  for (const at of empty) {
    if (at === town) continue;
    camp(2, at, 700);
    for (const [x, z] of [[9, 3], [-4, 9]]) node('gold', { x: at.x + x * Math.sign(at.x), z: at.z + z * Math.sign(at.z) });
  }
  // 야만인은 맨 끝 번호의 문명이다. 움직임은 wild.ts가 맡는다.
  state.civs.push(makeCiv(state.civs.length, 'moru', true));
  for (const c of state.camps) fillCamp(state, c);
  fillBeasts(state);
  firstCards(state);
  recomputeTerritory(state);
  if (state.mode === 'match') settle(state);
  pushEvent(state, '첫 불씨가 켜졌습니다. 자원을 모아 터전을 넓히세요.');
  return state;
}
