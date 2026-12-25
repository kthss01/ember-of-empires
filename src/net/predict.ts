import { TICK } from '../sim/config';
import { lookup } from '../sim/lookup';
import { separate } from '../sim/move';
import { applyCommand, stepUnit } from '../sim/step';
import type { Command, GameState, Unit, Vec2, Vehicle } from '../sim/types';
import { stepVehicles } from '../sim/vehicle';
import { unpress, type Frame } from './protocol';
import type { View } from './view';

// 내 몸 미리 움직이기. 서버의 답을 기다리지 않고 같은 규칙으로 내 몸 하나만 먼저 나아가게 한다.
// 답이 오면 그때의 모습에서 다시 시작해, 서버가 아직 쓰지 않은 내 입력만 되풀이한다. 그래서 어긋나도 쌓이지 않는다.

/** 이 안의 건물과 자원은 베껴 두고 일한다. 받은 모습은 고치지 않는다. */
const HANDS = 24;
/** 바로 보여도 괜찮은 명령. 나머지(만들기, 사고팔기, 짓기)는 서버의 답을 기다린다. */
const QUICK = new Set<Command['type']>(['dodge', 'skill', 'drink', 'beat', 'swapArms', 'reload', 'throw', 'arrange', 'stone']);
const close = (a: Vec2, b: Vec2): boolean => Math.abs(a.x - b.x) < HANDS && Math.abs(a.z - b.z) < HANDS;

/** 내 몸과 손 닿는 곳만 베낀 작은 판. 나머지는 읽기만 한다. */
function small(view: GameState, heroId: number): GameState {
  const me = structuredClone(view.units.find(u => u.id === heroId)!), own = <T extends { pos: Vec2 }>(list: readonly T[]): T[] => list.map(e => (close(e.pos, me.pos) ? structuredClone(e) : e));
  return {
    ...view, units: [me], squads: [], shots: [], hits: [], dangers: [], events: [], alarms: [], camps: [], ruins: [], regrowth: [],
    civs: view.civs.map(c => (c.id === me.civId ? structuredClone(c) : c)), // 곁의 탈것도 있어야 서로 밀리는 것이 맞는다. 그리는 것은 내 것뿐이다.
    vehicles: view.vehicles.filter(v => v.id === me.vehicleId || (me.vehicleId !== null && close(v.pos, me.pos))).map(v => structuredClone(v)),
    buildings: own(view.buildings), nodes: own(view.nodes), relics: own(view.relics), drops: own(view.drops ?? []),
  };
}

export class Predictor {
  private state!: GameState;
  me!: Unit;
  get time(): number { return this.state.time; }
  get vehicle(): Vehicle | null { return this.state.vehicles.find(v => v.id === this.me.vehicleId) ?? null; }

  /** 받은 모습에서 다시 시작해, 서버가 아직 쓰지 않은 입력을 되풀이한다. */
  reset(view: View, heroId: number, pending: readonly Frame[]): void {
    this.state = small(view, heroId); this.me = this.state.units[0];
    for (const f of pending) this.run(f);
  }
  /** 바로 보여도 되는 명령이 지금 될 일인지 살핀다. 상태는 바꾸지 않는다. */
  peek(cmd: Command): string | null | undefined { return QUICK.has(cmd.type) ? applyCommand(small(this.state, this.me.id), cmd) : undefined; }
  run(f: Frame): void {
    const s = this.state, u = this.me;
    if (s.winner !== null) return;
    for (const c of f.c ?? []) if (QUICK.has(c.type)) applyCommand(s, c);
    applyCommand(s, { type: 'heroInput', unitId: u.id, input: unpress(f.i) });
    const second = Math.floor(s.time);
    s.time += TICK;
    if (u.activity === 'down') return; // 일어나는 자리는 서버가 정한다.
    const L = lookup(s);
    stepUnit(s, L, u, TICK);
    separate(s, L, Math.floor(s.time) !== second);
    if (s.vehicles.length) stepVehicles(s, TICK, u.vehicleId);
    s.shots.length = 0; s.dangers.length = 0; s.hits.length = 0;
  }
}
