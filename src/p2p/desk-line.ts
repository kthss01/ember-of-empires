import { PING, PONG, type FromDesk, type ToDesk } from './words';

/** 묻는 간격과, 이만큼 답이 없으면 끊긴 것으로 보는 횟수. 답은 만남 서버가 잠든 채로 해 준다. */
const ASK = 25_000, SILENT = 2;
/** 만남 서버와 이어진 길. 끊기면 lost를 한 번 부르고 끝난다. */
export class DeskLine {
  private readonly socket: WebSocket; private timer = 0; private asked = 0; private over = false;
  constructor(base: string, code: string, first: ToDesk, private readonly on: { hear(m: FromDesk): void; lost(): void }) {
    const s = this.socket = new WebSocket(`${base}/room/${code}`);
    s.onopen = () => { this.send(first); this.timer = window.setInterval(() => { if (++this.asked > SILENT) this.cut(); else s.send(PING); }, ASK); };
    s.onmessage = e => { this.asked = 0; if (this.over || typeof e.data !== 'string' || e.data === PONG) return; on.hear(JSON.parse(e.data) as FromDesk); };
    s.onclose = () => this.cut();
  }
  private cut(): void { const { over } = this; this.close(); if (!over) this.on.lost(); }
  send(m: ToDesk): void { if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(m)); }
  close(): void { this.over = true; clearInterval(this.timer); this.socket.close(); }
}
