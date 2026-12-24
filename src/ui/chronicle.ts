import type { Era, GameState } from '../sim/types';
import { tileShare } from '../sim/territory';

/** 한 판의 발자취. 결과 화면에 그릴 땅의 넓이와 시대를 연 때를 적어 둔다. 상태를 바꾸지 않는다. */
export class Chronicle {
  readonly times: number[] = [];
  /** 문명 번호마다 그때의 땅 비율 */
  readonly shares = new Map<number, number[]>();
  readonly eras: { civId: number; era: Era; time: number }[] = [];
  private seen = new Map<number, Era>();
  private nextAt = 0;

  constructor(private every = 15) {}
  /** 매 화면 불러도 된다. 정한 간격마다 한 번만 적는다. */
  sample(state: GameState, force = false): void {
    for (const c of state.civs) if (!c.wild) {
      const was = this.seen.get(c.id);
      if (was !== c.era) { this.seen.set(c.id, c.era); if (was !== undefined) this.eras.push({ civId: c.id, era: c.era, time: state.time }); }
    }
    if (!force && state.time < this.nextAt) return;
    this.nextAt = state.time + this.every;
    this.times.push(state.time);
    for (const c of state.civs) if (!c.wild) { const list = this.shares.get(c.id) ?? []; list.push(tileShare(state, c.id)); this.shares.set(c.id, list); }
  }
}
