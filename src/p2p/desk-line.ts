import { PING, PONG, type FromDesk, type ToDesk } from './words';

/** 묻는 간격과, 이만큼 답이 없으면 끊긴 것으로 보는 횟수. 답은 만남 서버가 잠든 채로 해 준다. */
const ASK = 25_000, SILENT = 2, /** 걸고 나서 첫 답을 기다리는 간격과 횟수. 한 번에 재면 화면이 잠깐 굳은 것도 답이 없는 것으로 본다. */ KNOCK = 3000, KNOCKS = 5;
/** 만남 서버와 이어진 길. 끊기면 lost를 한 번 부르고 끝난다. */
export class DeskLine {
  private readonly socket: WebSocket; private timer = 0; private knock = 0; private asked = 0; private over = false;
  constructor(base: string, code: string, first: ToDesk, private readonly on: { hear(m: FromDesk): void; lost(): void }) {
    const s = this.socket = new WebSocket(`${base}/room/${code}`); let knocks = 0;
    this.knock = window.setInterval(() => { if (++knocks >= KNOCKS) this.cut(); }, KNOCK);
    s.onopen = () => { this.send(first); this.timer = window.setInterval(() => { if (++this.asked > SILENT) this.cut(); else s.send(PING); }, ASK); };
    s.onmessage = e => { this.asked = 0; clearInterval(this.knock); if (this.over || typeof e.data !== 'string' || e.data === PONG) return; on.hear(JSON.parse(e.data) as FromDesk); };
    s.onclose = () => this.cut();
  }
  private cut(): void { const { over } = this; this.close(); if (!over) this.on.lost(); }
  send(m: ToDesk): void { if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(m)); }
  close(): void { this.over = true; clearInterval(this.timer); clearInterval(this.knock); this.socket.close(); }
}
