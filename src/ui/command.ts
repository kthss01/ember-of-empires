import { describeOrder, orderAt } from '../sim/orders';
import type { GameState, Order, Squad, Vec2 } from '../sim/types';

export type Verb = 'guard' | 'attack';
export interface Plan { squad: Squad; order: Order; verb: Verb; at: Vec2; text: string; note: string }

/** 가리킨 곳에서 각 용병 조가 실제로 무엇을 하게 되는지. 미리보기와 실제 명령이 같은 결과를 쓴다. */
export function planAt(state: GameState, squads: Squad[], at: Vec2): Plan[] {
  return squads.map(squad => {
    const order = orderAt(state, squad, at), attack = order.type === 'attack';
    return { squad, order, verb: attack ? 'attack' : 'guard', at, text: attack ? '공격' : '지키기', note: '' };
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
export const orderSpot = (_state: GameState, o: Order): Vec2 | null => ('at' in o ? o.at : null);

export type Pip = 'busy' | 'idle' | 'down';
export interface SquadView { squad: Squad; pips: Pip[]; up: number; doing: string; alert: '' | 'down' | 'idle'; note: string }

export class SquadReader {
  read(state: GameState, squad: Squad): SquadView {
    const pips = state.units.filter(u => u.squadId === squad.id).map((u): Pip => (u.activity === 'down' ? 'down' : 'busy'));
    const down = pips.filter(p => p === 'down').length, hurt = down > 0 && down >= pips.length / 2;
    return { squad, pips, up: pips.length - down, doing: describeOrder(squad.order), alert: hurt ? 'down' : '', note: hurt ? `${down}명 쓰러짐` : '' };
  }
}
