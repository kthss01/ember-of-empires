import type { ToClient, ToServer } from '../net/protocol';
import { DeskLine } from './desk-line';
import { Peer } from './peer';
import type { FromRoom, ToRoom } from './room-host';
import { BUNDLE, LETTERS, type FromDesk } from './words';

/** 만남 서버와 다시 잇는 간격(ms). 하루 한도를 아끼려고 두 배씩 늘린다. */
const RETRY = 3000, SLOWEST = 60_000, /** 한꺼번에 맡는 손님. 자리는 셋이고, 끊겼다 돌아오는 사람이 겹칠 수 있다. */ CROWD = 8, /** 이만큼 쌓이면 일꾼에게 알려 그 손님을 건너뛰게 한다. */ FULL = 64 * 1024, /** 손님이 한 번에 보낼 수 있는 글자 */ WORDS = 16_384;
const some = (n: number): Uint8Array => crypto.getRandomValues(new Uint8Array(n));
export const newCode = (): string => [...some(5)].map(b => LETTERS[b % LETTERS.length]).join('');
export const newPass = (): string => [...some(18)].map(b => b.toString(16).padStart(2, '0')).join('');

/** 다시 열 때 필요한 것. 이 창에만 둔다. */
export interface HostTicket { code: string; pass: string }
/** 손님 하나. 바로 이어졌으면 peer가 열려 있고, 아니면 만남 서버를 거친다. */
interface Guest { peer: Peer | null; /** 일꾼에게 알렸다 */ in: boolean; relay: boolean; bundle: string[]; full: boolean }

/** 방장의 길. 이 창의 일꾼이 판을 돌리고, 손님들의 말을 그리로 나른다. 방장의 말은 바깥으로 나가지 않는다. */
export class HostLine {
  private worker: Worker | null = null;
  private desk: DeskLine | null = null;
  private readonly guests = new Map<number, Guest>();
  private ice: string[] = [];
  private over = false; private retry = 0; private wait = RETRY;
  constructor(private readonly base: string, private ticket: HostTicket, private readonly saved: string | null, private readonly stamp: string,
    private readonly on: { open(): void; say(m: ToClient): void; lost(): void; ticket(t: HostTicket): void; save(text: string): void }) {
    // 새로 고친 뒤라면 만남 서버를 기다리지 않고 판부터 이어 간다.
    if (saved) this.run();
    this.meet();
    // 갓 켠 브라우저는 첫 길을 만들 때 몇 초 멈추기도 한다. 판 도중에 손님이 올 때 멈추지 않게 미리 한 번 만든다.
    setTimeout(() => { if (typeof RTCPeerConnection !== 'undefined') new RTCPeerConnection().close(); });
  }
  /** 창이 떠 있는 동안 만남 서버와 이어 둔다. 끊겨도 하던 판은 이어지고, 새로 들어오는 사람만 기다린다. */
  private meet(): void {
    this.desk = new DeskLine(this.base, this.ticket.code, { t: 'host', pass: this.ticket.pass }, {
      hear: m => this.hear(m),
      lost: () => { if (this.over) return; if (!this.worker) { this.over = true; this.on.lost(); return; } for (const [id, g] of this.guests) if (g.relay || !g.peer?.open) this.drop(id); this.retry = window.setTimeout(() => this.meet(), this.wait); this.wait = Math.min(SLOWEST, this.wait * 2); },
    });
  }
  private run(): void {
    this.worker = new Worker(new URL('./host.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = e => this.work(e.data as FromRoom);
    this.worker.onerror = () => { this.on.say({ t: 'bye', why: '이 창에서 판을 돌리지 못했습니다. 창을 새로 고쳐 주세요' }); this.close(); };
    this.tell({ k: 'open', code: this.ticket.code, stamp: this.stamp, saved: this.saved }); this.tell({ k: 'come', id: 0 });
    this.on.ticket(this.ticket);
    // 만드는 도중에 부르면 쓰는 쪽이 아직 이 길을 쥐고 있지 않다.
    queueMicrotask(() => { if (!this.over) this.on.open(); });
  }
  private tell(m: ToRoom): void { this.worker?.postMessage(m); }

  private hear(m: FromDesk): void {
    switch (m.t) {
      case 'open': this.ice = m.ice; this.wait = RETRY; if (!this.worker) this.run(); return;
      case 'bye':
        this.desk?.close();
        // 이미 있는 이름이면 다른 이름으로 다시 연다.
        if (m.taken && !this.worker) { this.ticket = { ...this.ticket, code: newCode() }; this.meet(); return; }
        this.on.say({ t: 'bye', why: m.why }); this.close(false); return;
      case 'come':
        if (this.guests.size >= CROWD && !this.guests.has(m.id)) { this.desk?.send({ t: 'cut', id: m.id }); return; }
        if (!this.guests.has(m.id)) this.guests.set(m.id, { peer: null, in: false, relay: false, bundle: [], full: false }); return;
      // 바로 이어진 손님은 만남 서버를 떠난다.
      case 'gone': if (!this.guests.get(m.id)?.peer?.open) this.drop(m.id); return;
      case 'sign': {
        const id = m.id!, g = this.guests.get(id);
        if (!g) return;
        g.peer ??= new Peer(this.ice, false, {
          sign: d => this.desk?.send({ t: 'sign', id, d }), open: () => { if (g.relay) { g.relay = g.in = false; g.bundle = []; this.tell({ k: 'gone', id }); } this.enter(id); }, low: () => { if (g.full) { g.full = false; this.tell({ k: 'full', id, n: 0 }); } },
          hear: text => this.tell({ k: 'hear', id, m: text }), lost: () => { if (g.in && !g.relay) this.drop(id); else g.peer = null; },
        }, WORDS);
        void g.peer.take(m.d); return;
      }
      case 'say': {
        const g = this.guests.get(m.id!); if (!g || g.peer?.open) return;
        if (!g.relay) { g.relay = true; this.enter(m.id!); }
        for (const text of m.m) this.tell({ k: 'hear', id: m.id!, m: text });
        return;
      }
    }
  }
  private enter(id: number): void { const g = this.guests.get(id); if (g && !g.in) { g.in = true; this.tell({ k: 'come', id }); } }
  private drop(id: number): void { const g = this.guests.get(id); if (!g) return; this.guests.delete(id); g.peer?.close(); if (g.in) this.tell({ k: 'gone', id }); }

  private work(m: FromRoom): void {
    if (m.k === 'send') {
      if (m.id === 0) { if (!this.over) this.on.say(JSON.parse(m.m) as ToClient); return; }
      const g = this.guests.get(m.id); if (!g) return;
      if (!g.relay) { g.peer?.send(m.m); if (!g.full && (g.peer?.backlog ?? 0) > FULL) { g.full = true; this.tell({ k: 'full', id: m.id, n: 1e9 }); } return; }
      g.bundle.push(m.m);
      if (g.bundle.length >= BUNDLE || !m.m.startsWith('{"t":"d"')) this.desk?.send({ t: 'say', id: m.id, m: g.bundle.splice(0) });
    } else if (m.k === 'close') { if (m.id) { if (this.guests.get(m.id)?.relay) this.desk?.send({ t: 'cut', id: m.id }); this.drop(m.id); } }
    else if (m.k === 'save') this.on.save(m.text);
    else if (m.k === 'end') this.close();
  }
  send(m: ToServer): void { this.tell({ k: 'hear', id: 0, m: JSON.stringify(m) }); }
  /** 바로 이어진 손님과 만남 서버를 거치는 손님의 수 */
  get count(): { direct: number; relay: number } { let direct = 0, relay = 0; for (const g of this.guests.values()) if (g.in) g.relay ? relay++ : direct++; return { direct, relay }; }
  /** 방을 닫는다. 다른 창이 이어받았을 때는 손님들에게 끝났다고 하지 않는다. 저마다 새 창으로 다시 잇는다. */
  close(tell = true): void {
    if (this.over) return;
    this.over = true; clearTimeout(this.retry);
    const bye = JSON.stringify({ t: 'bye', why: '방장이 나가 방이 닫혔습니다' } satisfies ToClient);
    for (const g of this.guests.values()) { if (tell && !g.relay) g.peer?.send(bye); g.peer?.close(); }
    if (tell) this.desk?.send({ t: 'end' }); this.desk?.close(); this.worker?.terminate();
  }
}
