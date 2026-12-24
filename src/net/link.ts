// 일부러 느리고 끊기는 길. 웹소켓은 순서를 지키므로, 빠진 조각은 사라지는 대신 다시 올 때까지 뒤의 것까지 모두 기다리게 한다.

export interface Bad { /** 왕복 밀리초 */ rtt: number; /** 빠지는 비율 0~1 */ loss: number; /** 들쭉날쭉한 폭 밀리초 */ jitter: number }
/** 뒤따라온 조각 셋을 보고 빠진 것을 알아채 다시 보내는 데 걸리는 밀리초. 늦어도 시간이 다 되면 다시 보낸다. */
const again = (b: Bad): number => Math.min(200 + b.rtt, 150 + b.rtt);

/** 보낸 순서대로 늦게 건네는 한쪽 길 */
export class Slow<T> {
  private last = 0;
  constructor(private readonly bad: Bad, private readonly random: () => number) {}
  /** now에 보낸 것이 닿는 때 */
  arrive(now: number): number {
    const { rtt, loss, jitter } = this.bad;
    const wait = rtt / 2 + this.random() * jitter + (this.random() < loss ? again(this.bad) : 0);
    return (this.last = Math.max(this.last, now + wait));
  }
  private queue: { at: number; what: T }[] = [];
  send(now: number, what: T): void { this.queue.push({ at: this.arrive(now), what }); }
  /** now까지 닿은 것을 차례대로 꺼낸다. */
  take(now: number): T[] { let n = 0; while (n < this.queue.length && this.queue[n].at <= now) n++; return this.queue.splice(0, n).map(q => q.what); }
}
