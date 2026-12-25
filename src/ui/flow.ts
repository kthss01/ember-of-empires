import { ERA_NAMES, TILE, WORLD } from '../sim/config';
import { stepCraft } from '../sim/craft';
import { eraCost as costOfEra } from '../sim/era';
import { costEntries, GOOD_NAMES, NODES, TITHE } from '../sim/goods';
import { lookup } from '../sim/lookup';
import { upkeepOf } from '../sim/merc';
import { landOf } from '../sim/land';
import { knows } from '../sim/techs';
import { claimedTiles } from '../sim/territory';
import type { BuildingType, Civ, Cost, Era, GameState, Good, ResourceKind, Vec2 } from '../sim/types';
import { tileIndex } from '../sim/util';

// 창고에 드나드는 것을 화면에 보일 숫자로 바꾼다. 상태를 바꾸지 않는다.

/**
 * 가만히 두면 앞으로 1분 동안 창고가 얼마나 늘고 주는지.
 * 규칙을 따로 옮겨 적지 않으려고, 우리 살림만 베낀 사본에서 살림 규칙을 1분 돌려 본다.
 */
export function flowOf(state: GameState, civId: number): Cost {
  const now = state.civs[civId];
  const copy: GameState = {
    ...state, hits: [], events: [],
    civs: state.civs.map(c => (c.id === civId ? { ...c, stock: { ...c.stock }, prices: { ...c.prices }, deeds: { ...c.deeds } } : { ...c, wild: true })),
    nodes: state.nodes.map(n => ({ ...n })),
    units: state.units.filter(u => u.hero && u.civId === civId).map(u => ({ ...u, mastery: { ...u.mastery } })),
    buildings: state.buildings.filter(b => b.civId === civId).map(b => ({ ...b, queue: b.queue.map(q => ({ ...q })) })),
  };
  const L = lookup(copy), after = copy.civs[civId].stock, out: Cost = {};
  for (let i = 0; i < 60; i++) stepCraft(copy, L);
  for (const g of Object.keys(after) as Good[]) { const d = after[g] - now.stock[g] - (g === 'gold' ? upkeepOf(state, civId) : 0); if (Math.abs(d) > 0.02) out[g] = d; }
  return out;
}
/** 1분에 바뀌는 양을 짧게 적는다. 아주 적은 양은 소수 한 자리까지. */
export const rateText = (n: number): string => { const a = Math.abs(n); return `${n < 0 ? '−' : '+'}${a < 0.95 ? a.toFixed(1) : Math.round(a)}`; };

/** 늘 보이는 좁은 칸에 적는 짧은 이름 */
export const shortName = (g: Good): string => (g === 'food' ? '곡식' : GOOD_NAMES[g]);

/** 이만큼 한꺼번에 바뀌어야 '방금 얻은 것'으로 친다. 땅에서 조금씩 모이는 것은 알리지 않는다. */
export const JUMP = 1.5;

export interface Lack { good: Good; name: string; left: number }
export const lacks = (civ: Civ, cost: Cost): Lack[] => costEntries(cost).filter(([g, n]) => civ.stock[g] < n - 1e-6).map(([good, n]) => ({ good, name: GOOD_NAMES[good], left: Math.ceil(n - civ.stock[good]) }));

/** 다음 시대. 마지막 시대면 null. 시대가 몇 개든 그대로 쓴다. */
export const ERA_LIST = Object.keys(ERA_NAMES).map(Number).sort((a, b) => a - b) as Era[];
export const nextEra = (civ: Civ): Era | null => ERA_LIST[ERA_LIST.indexOf(civ.era) + 1] ?? null;
export const eraCost = (state: GameState, civ: Civ): Cost => (nextEra(civ) === null ? {} : costOfEra(state, civ));

export interface ClaimView {
  /** 새로 우리 땅이 되는 칸 */
  tiles: number;
  /** 그 안에 있는 자원의 수와 1분에 저절로 모일 양. ready가 아니면 아직 캘 줄 모르는 자원 */
  goods: { kind: ResourceKind; count: number; rate: number; ready: boolean }[];
}
/** 여기에 세우면 새로 얻는 땅과 그 안의 자원. 땅을 넓히지 않는 건물이면 null */
export function claimView(state: GameState, civId: number, type: BuildingType, at: Vec2): ClaimView | null {
  if (Math.abs(at.x) >= WORLD / 2 || Math.abs(at.z) >= WORLD / 2) return null;
  const reach = claimedTiles(type, at);
  if (!reach.length) return null;
  const { livable } = landOf(state), fresh = new Set(reach.filter(i => livable[i] && state.tiles[i] === -1)), count = new Map<ResourceKind, number>();
  for (const n of [...state.nodes, ...state.regrowth]) if (fresh.has(tileIndex(n.pos))) count.set(n.kind, (count.get(n.kind) ?? 0) + 1);
  return {
    tiles: fresh.size,
    goods: [...count].map(([kind, n]) => { const tech = NODES[kind].tech, ready = !tech || knows(state.civs[civId], tech); return { kind, count: n, rate: ready ? n * TITHE[kind] : 0, ready }; }).sort((a, b) => b.count - a.count),
  };
}
/** 같은 칸을 가리키는 동안은 다시 세지 않게 하는 열쇠 */
export const claimKey = (state: GameState, type: BuildingType, at: Vec2): string => `${type}:${Math.floor(at.x / TILE)}:${Math.floor(at.z / TILE)}:${state.tileVersion}:${state.nodes.length}`;
