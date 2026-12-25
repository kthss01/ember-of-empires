import { BUILDINGS, HERO, STAGES } from '../sim/config';
import { stageNeeds, stageOf } from '../sim/build';
import { costEntries, GOOD_NAMES, MATERIALS, NODES, RECIPES } from '../sim/goods';
import { ITEMS } from '../sim/items';
import { lookup } from '../sim/lookup';
import { gap } from '../sim/shape';
import { carryMax } from '../sim/stats';
import type { Building, GameState, Good, Material, ResourceKind, ResourceNode, Unit, Vec2 } from '../sim/types';
import { dist, nearest } from '../sim/util';
import { nodeNear, nodeProblem, sourceNear, storeNear } from '../sim/work';
import { goodIcon } from './icons';

// 지금 손에 닿는 일과 다음에 갈 곳을 말로 옮긴다. 상태를 읽기만 한다.

/** 3D 화면의 한 자리 위에 뜨는 이름표 */
export interface Tag { at: Vec2; /** 땅에서 띄우는 높이 */ up: number; html: string; bad?: boolean }
/** 가야 할 곳과 까닭 */
export interface Way { at: Vec2; text: string }

const SEE = 6.5;
const metres = (d: number): string => `${Math.max(1, Math.round(d))}m`;
const HIGH: Partial<Record<ResourceKind, number>> = { wood: 2.6, stone: 2, copper: 2, iron: 2, gold: 2, coal: 2, gem: 1.8 };

export const isFull = (state: GameState, h: Unit): boolean => !!h.carry && h.carry.amount >= carryMax(state, h) - 0.01;

/** 곁에 있어 캘 자원. 아직 손이 닿지 않아도 다가가는 동안 미리 보인다. */
export function aimedNode(state: GameState, h: Unit): ResourceNode | null {
  return nodeNear(state, h) ?? nearest(state.nodes, h.pos, SEE, n => n.amount > 0 && (!h.carry || h.carry.kind === n.kind));
}
/** 무엇을 캘지, 얼마나 남았는지, 무엇으로 캐는지 */
export function nodeTag(state: GameState, h: Unit, n: ResourceNode): Tag {
  const spec = NODES[n.kind], tool = h.gear[spec.by], bad = nodeProblem(state, h, n), want = spec.by === 'axe' ? '도끼' : '곡괭이', bare = n.kind === 'wood' || spec.by === 'pick';
  const how = bad ? `<em class="bad">${bad}</em>` : tool ? `<em>${ITEMS[tool.item].name}</em>` : `<em>맨손${bare ? ` · ${want}가 있으면 빨라요` : ''}</em>`;
  return { at: n.pos, up: HIGH[n.kind] ?? 1.5, bad: !!bad, html: `<b>${goodIcon(n.kind)}${GOOD_NAMES[n.kind]} ${Math.ceil(n.amount)}</b><i><u style="width:${Math.round((n.amount / n.max) * 100)}%"></u></i>${how}` };
}

/** 모자란 것을 얻을 가장 가까운 자리. 가공하는 것은 벼림터를 가리킨다. */
export function whereToGet(state: GameState, h: Unit, good: Good): Way | null {
  if ((MATERIALS as Good[]).includes(good)) {
    const shop = nearest(state.buildings, h.pos, Infinity, b => b.civId === h.civId && b.type === 'workshop' && b.progress >= 1);
    return shop && { at: shop.pos, text: `${GOOD_NAMES[good]} · 벼림터에서 가공 ${metres(gap(shop, h.pos))}` };
  }
  const n = sourceNear(state, h, good as ResourceKind);
  return n && { at: n.pos, text: `${GOOD_NAMES[good]} ${metres(dist(n.pos, h.pos))}` };
}
/** 짓기 창처럼 자리를 가리킬 수 없는 곳에 적는 말 */
export function howToGet(state: GameState, h: Unit, good: Good): string {
  if ((MATERIALS as Good[]).includes(good)) return `벼림터에서 가공 (${costEntries(RECIPES[good as Material].cost).map(([g]) => GOOD_NAMES[g]).join(', ')})`;
  const n = sourceNear(state, h, good as ResourceKind);
  if (n) return `${metres(dist(n.pos, h.pos))} 앞`;
  return good === 'gold' ? '땅과 장터에서 모임' : good === 'meat' || good === 'hide' ? '짐승을 사냥' : '가까이에 없음';
}

/** 공사에서 지금 모자란 것. 손에 든 것도 센다. */
export function siteShort(state: GameState, h: Unit, b: Building): [Good, number][] {
  const stock = state.civs[b.civId].stock, held = (g: Good) => (h.carry?.kind === g ? h.carry.amount : 0);
  return costEntries(stageNeeds(b)).map(([g, n]): [Good, number] => [g, Math.ceil(n - stock[g] - held(g) - 1e-6)]).filter(([, n]) => n > 0);
}
/** 공사터 위의 다음 할 일 하나 */
export function siteTag(state: GameState, h: Unit, b: Building, at: Vec2): Tag {
  const short = siteShort(state, h, b), stage = STAGES[stageOf(b)].name, up = 2.1;
  if (short.length) return { at, up, bad: true, html: `<b>${goodIcon(short[0][0])}${GOOD_NAMES[short[0][0]]} ${short[0][1]} 더</b><em>${stage}에 듭니다</em>` };
  return { at, up, html: `<b>${stage}</b><i><u style="width:${Math.round(b.progress * 100)}%"></u></i>${gap(b, h.pos) > 2.4 ? `<em>${BUILDINGS[b.type].name} 곁으로 가세요</em>` : ''}` };
}

/** 마지막으로 캔 것과 맡긴 때. 맡긴 뒤 하던 자리로 돌아가는 길을 알려 준다. */
export class Trail {
  private dug: { kind: ResourceKind; at: Vec2 } | null = null;
  private stored = -99;
  private had = false;
  /** 캐는 것 말고 다른 일을 시작했다. */
  reset(): void { this.dug = null; this.stored = -99; this.had = false; }
  update(state: GameState, h: Unit): void {
    if (h.activity === 'gather') { const n = nodeNear(state, h); if (n) this.dug = { kind: n.kind, at: { ...n.pos } }; }
    if (this.had && !h.carry && h.activity !== 'down') this.stored = state.time;
    if (h.activity === 'build') this.dug = null; // 짓기 시작했으면 캐던 자리는 잊는다.
    this.had = !!h.carry;
  }
  get kind(): ResourceKind | null { return this.dug?.kind ?? null; }
  /** 다음에 갈 곳 하나. 짐을 맡길 곳, 모자란 자재, 캐던 자리의 차례다. */
  way(state: GameState, h: Unit, site: Building | null): Way | null {
    if (h.activity === 'down' || h.vehicleId !== null) return null;
    if (isFull(state, h) && !(site && site.progress < 1 && (stageNeeds(site)[h.carry!.kind] ?? 0) > 0)) {
      const b = storeNear(lookup(state), h);
      return b && gap(b, h.pos) >= HERO.near ? { at: b.pos, text: `맡기기 · ${BUILDINGS[b.type].name} ${metres(gap(b, h.pos))}` } : null;
    }
    const short = site && site.progress < 1 && !h.carry ? siteShort(state, h, site)[0] : undefined;
    if (short) return whereToGet(state, h, short[0]);
    if (!this.dug || h.carry || state.time - this.stored > 14) return null;
    const n = nearest(state.nodes, this.dug.at, 25, x => x.kind === this.dug!.kind && x.amount > 0 && !nodeProblem(state, h, x));
    return n && dist(n.pos, h.pos) > 5 ? { at: n.pos, text: `${GOOD_NAMES[n.kind]} 이어 캐기 ${metres(dist(n.pos, h.pos))}` } : null;
  }
}
