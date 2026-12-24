import { BUILDINGS, RESOURCE_NAMES } from '../sim/config';
import { describeOrder, orderAt } from '../sim/orders';
import type { GameState, Order, ResourceKind, Squad, Unit, Vec2 } from '../sim/types';

export type Verb = 'gather' | 'build' | 'guard' | 'attack';
export interface Plan { squad: Squad; order: Order; verb: Verb; at: Vec2; text: string; note: string }

/** 가리킨 곳에서 각 조가 실제로 무엇을 하게 되는지. 미리보기와 실제 명령이 같은 결과를 쓴다. */
export function planAt(state: GameState, squads: Squad[], at: Vec2): Plan[] {
  return squads.map(squad => {
    const order = orderAt(state, squad, at);
    switch (order.type) {
      case 'gather': return { squad, order, verb: 'gather', at: order.at ?? at, text: `${RESOURCE_NAMES[order.kind]} 채집`, note: '' };
      case 'build': {
        const site = state.buildings.find(b => b.id === order.siteId);
        return { squad, order, verb: 'build', at: site?.pos ?? at, text: `${site ? BUILDINGS[site.type].name : '건물'} 짓기`, note: '' };
      }
      case 'attack': return { squad, order, verb: 'attack', at: order.at, text: '공격', note: '' };
      default: return { squad, order, verb: 'guard', at, text: '지키기', note: squad.job === 'soldier' ? '' : '하던 일은 멈춥니다' };
    }
  });
}

export interface PlanGroup { verb: Verb; text: string; note: string; names: string[]; at: Vec2 }
/** 같은 일을 하게 될 조끼리 묶는다. */
export function groupPlans(plans: Plan[]): PlanGroup[] {
  const out: PlanGroup[] = [];
  for (const p of plans) {
    const same = out.find(g => g.text === p.text && g.note === p.note);
    if (same) same.names.push(p.squad.name);
    else out.push({ verb: p.verb, text: p.text, note: p.note, names: [p.squad.name], at: p.at });
  }
  return out;
}

/** 조가 명령받은 곳. 정해진 곳이 없으면 null */
export function orderSpot(state: GameState, o: Order): Vec2 | null {
  if (o.type === 'build') return state.buildings.find(b => b.id === o.siteId && b.progress < 1)?.pos ?? null;
  return 'at' in o && o.at ? o.at : null;
}

export type Pip = 'busy' | 'idle' | 'down';
export interface SquadView { squad: Squad; pips: Pip[]; up: number; doing: string; alert: '' | 'down' | 'idle'; note: string }

/** 조의 형편을 읽는다. 일과 일 사이의 짧은 멈춤은 쉬는 것으로 보지 않는다. */
export class SquadReader {
  private busyAt = new Map<number, number>();

  read(state: GameState, squad: Squad): SquadView {
    const members = state.units.filter(u => u.squadId === squad.id);
    // 병사가 서 있는 것은 경계이고, 지키기와 따라오기는 시킨 대로 서 있는 것이다.
    const mayRest = squad.job !== 'soldier' && squad.order.type !== 'guard' && squad.order.type !== 'follow';
    const pips = members.map(u => this.pip(state, u, mayRest));
    const down = pips.filter(p => p === 'down').length, idle = pips.filter(p => p === 'idle').length, up = members.length - down;
    const view: SquadView = { squad, pips, up, doing: describeOrder(squad.order), alert: '', note: '' };
    if (down >= Math.max(2, members.length / 2)) {
      view.alert = 'down';
      const starving = members.some(u => u.activity === 'down' && state.time > u.reviveAt + 0.5);
      view.note = starving ? '식량 부족' : `${down}명 쓰러짐`;
    } else if (idle > 0 && idle >= up / 2) {
      view.alert = 'idle';
      view.note = this.shortage(state, squad) ?? '할 일 없음';
    }
    return view;
  }

  private pip(state: GameState, u: Unit, mayRest: boolean): Pip {
    if (u.activity === 'down') { this.busyAt.set(u.id, state.time); return 'down'; }
    if (u.activity !== 'idle' || !mayRest || !this.busyAt.has(u.id)) this.busyAt.set(u.id, state.time);
    return state.time - this.busyAt.get(u.id)! > 2.5 ? 'idle' : 'busy';
  }

  private shortage(state: GameState, squad: Squad): string | null {
    if (squad.job !== 'builder') return null;
    const site = state.buildings.find(b => b.civId === squad.civId && b.progress < 1);
    if (!site) return null;
    const cost = BUILDINGS[site.type].cost, stock = state.civs[squad.civId].stock;
    const lack = (['wood', 'stone', 'food'] as ResourceKind[]).find(k => site.delivered[k] < cost[k] && stock[k] < 1);
    return lack ? `${RESOURCE_NAMES[lack]} 모자람` : null;
  }
}
