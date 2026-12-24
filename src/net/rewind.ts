import { TICK } from '../sim/config';
import type { Around } from '../sim/step';
import type { GameState, Shot, Unit } from '../sim/types';

// 때린 사람이 본 자리에서 맞았는지 가리기. 상대는 내 화면에 조금 늦게 보이므로,
// 내 무기가 지나가는 동안만 상대를 내가 보고 있던 자리로 되돌렸다가 제자리에 놓는다.

/** 이보다 오래 되돌리지는 않는다(틱). 느린 사람 때문에 다른 사람이 억울하게 맞지 않게 하는 한도 */
export const REWIND = 7;
/** 화살은 떠난 뒤 이만큼(초)에 걸쳐 되돌리기를 거둔다. 멀리서 쏜 화살은 피할 수 있어야 한다. 총알은 보고 피할 수 없으므로 끝까지 되돌린다. */
const FADE = 0.3;
const fade = (x: Shot, age: number): number => (x.kind === 'bullet' ? 1 : Math.max(0, 1 - age / FADE));

export class Rewind implements Around {
  /** 틱마다의 자리. 가장 새것이 앞에 온다. */
  private past: Map<number, [number, number]>[] = [];
  private born = new Map<number, number>();
  /** 사람이 조종하는 캐릭터 id → 몇 틱 전을 보고 있는가 */
  readonly lag = new Map<number, number>();
  constructor(private readonly state: GameState, /** 되돌리는 한도(틱). 0이면 되돌리지 않는다. */ private readonly most = REWIND) {}

  /** 규칙이 한 틱 나아간 뒤에 부른다. */
  remember(): void {
    const now = this.past.length > this.most ? this.past.pop()! : new Map<number, [number, number]>();
    now.clear();
    for (const u of this.state.units) now.set(u.id, [u.pos.x, u.pos.z]);
    this.past.unshift(now);
  }
  private back(ticks: number, civId: number, run: () => void): void {
    const t = Math.min(this.most, ticks) - 1, n = Math.floor(t), part = t - n, a = this.past[n], b = this.past[n + 1] ?? a; // past[0]은 한 틱 전이다.
    if (!a) return run();
    const moved: [Unit, Unit['pos'], number, number, number, number][] = [];
    for (const u of this.state.units) {
      const p = a.get(u.id), q = b.get(u.id) ?? p;
      if (!p || !q || u.civId === civId || u.vehicleId !== null) continue;
      const x = p[0] + (q[0] - p[0]) * part, z = p[1] + (q[1] - p[1]) * part, pos = u.pos;
      if (Math.abs(x - pos.x) + Math.abs(z - pos.z) > 6) continue; // 다시 일어났거나 멀리 옮겨졌다.
      moved.push([u, pos, pos.x, pos.z, x, z]); pos.x = x; pos.z = z;
    }
    run();
    for (const [u, pos, x, z, bx, bz] of moved) if (u.pos === pos) { pos.x = x + (pos.x - bx); pos.z = z + (pos.z - bz); }
  }
  act(u: Unit, run: () => void): void { this.back(u.act && u.act.kind !== 'dodge' ? this.lag.get(u.id) ?? 0 : 0, u.civId, run); }
  shots(run: () => void): void {
    const s = this.state, groups = new Map<number, Shot[]>();
    for (const x of s.shots) {
      let t = this.born.get(x.id);
      if (t === undefined) this.born.set(x.id, t = s.time);
      const lag = (this.lag.get(x.by) ?? 0) * fade(x, s.time - t), who = lag > 0 && !x.splash ? x.by : -1;
      const g = groups.get(who); if (g) g.push(x); else groups.set(who, [x]);
    }
    if (groups.size === 0 || (groups.size === 1 && groups.has(-1))) { run(); this.forget(); return; }
    const keep: Shot[] = [];
    for (const [who, list] of groups) {
      s.shots = list;
      if (who < 0) run(); else this.back(this.lag.get(who)! * Math.min(...list.map(x => fade(x, s.time - this.born.get(x.id)!))), list[0].civId, run);
      keep.push(...s.shots);
    }
    s.shots = keep.sort((a, b) => a.id - b.id);
    this.forget();
  }
  private forget(): void { if (this.born.size > this.state.shots.length + 32) { const live = new Set(this.state.shots.map(x => x.id)); for (const id of this.born.keys()) if (!live.has(id)) this.born.delete(id); } }
}
/** 상대를 보고 있는 때와의 차이(초)를 틱으로 */
export const lagTicks = (seconds: number): number => Math.max(0, Math.round((seconds / TICK) * 4) / 4);
