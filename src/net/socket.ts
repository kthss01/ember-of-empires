import { Slow, type Bad } from './link';
import type { ToClient, ToServer } from './protocol';

/** 서버와 이어진 길 하나. 끊기면 lost를 한 번 부르고 끝난다. 다시 잇는 일은 쓰는 쪽이 새로 만들어 한다. */
export class Line {
  private readonly socket: WebSocket;
  private readonly out: Slow<string> | null; private readonly in: Slow<string> | null;
  private pump = 0;
  private closed = false;
  constructor(url: string, on: { open(): void; say(m: ToClient): void; lost(): void }, /** 시험용으로 일부러 느리게 한다. */ bad: Bad | null = null) {
    const s = this.socket = new WebSocket(url), hear = (text: string) => { if (!this.closed) on.say(JSON.parse(text) as ToClient); };
    this.out = bad && new Slow(bad, Math.random); this.in = bad && new Slow(bad, Math.random);
    if (bad) this.pump = window.setInterval(() => {
      const now = performance.now();
      for (const t of this.out!.take(now)) if (s.readyState === WebSocket.OPEN) s.send(t);
      for (const t of this.in!.take(now)) hear(t);
    }, 4);
    s.onopen = () => on.open();
    s.onmessage = e => { if (typeof e.data !== 'string') return; if (this.in) this.in.send(performance.now(), e.data); else hear(e.data); };
    s.onclose = () => { clearInterval(this.pump); if (!this.closed) { this.closed = true; on.lost(); } };
  }
  send(m: ToServer): void {
    const text = JSON.stringify(m);
    if (this.out) this.out.send(performance.now(), text); else if (this.socket.readyState === WebSocket.OPEN) this.socket.send(text);
  }
  close(): void { this.closed = true; clearInterval(this.pump); this.socket.close(); }
}
/** 주소에 ?lag=120&loss=2 를 붙이면 왕복 120ms에 100번 가운데 2번 빠지는 길이 된다. 개발 때만 쓴다. */
export function badFrom(query: string): Bad | null {
  const q = new URLSearchParams(query), rtt = Number(q.get('lag') ?? 0), loss = Number(q.get('loss') ?? 0);
  return rtt > 0 || loss > 0 ? { rtt: Math.min(2000, Math.max(0, rtt)), loss: Math.min(0.5, Math.max(0, loss / 100)), jitter: rtt * 0.1 } : null;
}
