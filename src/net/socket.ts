import { Slow, type Bad } from './link';
import type { ToClient, ToServer } from './protocol';

/** 이 화면이 이을 서버. 공유기 안의 주소로 열었으면 화면을 내준 그 컴퓨터(npm run server:lan)에, 내 컴퓨터에서 열었으면 내 컴퓨터에 잇는다. 그 밖에는 서버가 없다. */
export function serverFor(page: Pick<Location, 'protocol' | 'hostname' | 'host'>, dev: boolean): string | null {
  if (page.protocol === 'http:' && /^(10\.\d+|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(page.hostname)) return `ws://${page.host}/play`;
  return dev || ['localhost', '127.0.0.1', '[::1]'].includes(page.hostname) ? 'ws://127.0.0.1:5190/play' : null;
}
/** 물음(ping)을 이만큼 잇달아 보내도록 아무 말도 없으면 끊긴 것으로 본다. 물음은 2초마다 간다. */
const SILENT = 4;
/** 서버와 이어진 길 하나. 끊기면 lost를 한 번 부르고 끝난다. 다시 잇는 일은 쓰는 쪽이 새로 만들어 한다. */
export class Line {
  private readonly socket: WebSocket;
  private readonly out: Slow<string> | null; private readonly in: Slow<string> | null;
  private pump = 0;
  private closed = false;
  /** 마지막 말을 들은 뒤 보낸 물음의 수. 시계로 재면 화면이 잠깐 굳은 것도 끊김으로 본다. */
  private asked = 0;
  constructor(url: string, on: { open(): void; say(m: ToClient): void; lost(): void }, /** 시험용으로 일부러 느리게 한다. */ bad: Bad | null = null) {
    const s = this.socket = new WebSocket(url), hear = (text: string) => { this.asked = 0; if (!this.closed) on.say(JSON.parse(text) as ToClient); };
    this.out = bad && new Slow(bad, Math.random); this.in = bad && new Slow(bad, Math.random);
    if (bad) this.pump = window.setInterval(() => {
      const now = performance.now();
      for (const t of this.out!.take(now)) if (s.readyState === WebSocket.OPEN) s.send(t);
      for (const t of this.in!.take(now)) hear(t);
    }, 4);
    s.onopen = () => on.open();
    s.onmessage = e => { if (typeof e.data !== 'string') return; if (this.in) this.in.send(performance.now(), e.data); else hear(e.data); };
    s.onclose = () => this.cut();
    this.lost = on.lost;
  }
  private readonly lost: () => void;
  private cut(): void { clearInterval(this.pump); if (!this.closed) { this.closed = true; this.lost(); } }
  send(m: ToServer): void {
    // 와이파이가 바뀌거나 잠들었다 깨면 브라우저가 끊긴 것을 한참 모른다. 물음에 답이 없으면 스스로 끊고 다시 잇게 한다.
    if (m.t === 'ping' && ++this.asked > SILENT) { this.socket.close(); this.cut(); return; }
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
