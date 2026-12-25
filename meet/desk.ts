import { type FromDesk, type Sign, type ToDesk } from '../src/p2p/words';

/** 소켓 하나. 어디서 돌든(Cloudflare든 이 컴퓨터든) 이 모양이면 된다. note는 만남 서버가 잠들었다 깨도 남는다. */
export interface Seat { note: Note; send(text: string): void; close(): void }
export type Note = { who: 'new' } | { who: 'host' } | { who: 'guest'; id: number } | { who: 'out' };
/** 방의 열쇠를 적어 두는 곳과 자명종 */
export interface Shelf { pass(): string | undefined; keep(pass: string): void; clear(): void; /** 이만큼 뒤에 ring을 불러 달라. null이면 끈다. */ wake(ms: number | null): void }

export const LIMIT = { /** 한 방에 한꺼번에 이어진 소켓 */ seats: 10, /** 손님과 방장이 한 번에 보낼 수 있는 글자 */ guest: 20_000, host: 1_500_000, /** 초마다의 말 수 */ rate: 80, /** 방장이 끊긴 뒤 기다려 주는 동안 */ away: 180_000 };
const short = (v: unknown, most: number): v is string => typeof v === 'string' && v.length <= most;
/** 손님의 쪽지에서 아는 것만 남긴다. */
function sign(raw: unknown): Sign | null {
  const d = raw as Sign | null;
  if (typeof d !== 'object' || d === null) return null;
  if (d.sdp && (d.sdp.type === 'offer' || d.sdp.type === 'answer') && short(d.sdp.sdp, 16_000)) return { sdp: { type: d.sdp.type, sdp: d.sdp.sdp } };
  const c = d.ice;
  if (c && short(c.candidate, 1000) && (c.sdpMid === null || short(c.sdpMid, 50)) && (c.sdpMLineIndex === null || Number.isInteger(c.sdpMLineIndex))) return { ice: { candidate: c.candidate, sdpMid: c.sdpMid, sdpMLineIndex: c.sdpMLineIndex } };
  return null;
}

/** 방 하나의 만남 자리. 판에 대해서는 아무것도 모르고, 방장과 손님의 쪽지를 서로에게 건네기만 한다. */
export class Desk {
  /** 잠들었다 깨면 처음부터 센다. 말이 많은 동안에는 잠들지 않는다. */
  private rate = new Map<Seat | string, { at: number; n: number }>();
  constructor(private readonly seats: () => Seat[], private readonly shelf: Shelf, private readonly ice: string[], private readonly now: () => number, private readonly id: () => number) {}
  private say(to: Seat, m: FromDesk): void { to.send(JSON.stringify(m)); }
  private bye(to: Seat, why: string, taken?: boolean): void { this.say(to, { t: 'bye', why, ...(taken && { taken }) }); to.note = { who: 'out' }; to.close(); }
  private get host(): Seat | undefined { return this.seats().find(s => s.note.who === 'host'); }
  private guests(): { seat: Seat; id: number }[] { return this.seats().flatMap(seat => (seat.note.who === 'guest' ? [{ seat, id: seat.note.id }] : [])); }

  /** 새 소켓을 받아도 되는가 */
  room(): boolean { return this.seats().length < LIMIT.seats; }
  hear(seat: Seat, text: unknown): void {
    const who = seat.note.who;
    if (who === 'out') return;
    const key = who === 'guest' ? `${seat.note.who}${(seat.note as { id: number }).id}` : who, r = this.rate.get(key), now = this.now();
    if (r && now - r.at < 1000) r.n++; else this.rate.set(key, { at: now, n: 1 });
    if (who !== 'host' && (r?.n ?? 0) > LIMIT.rate) return this.bye(seat, '너무 많은 말을 보냈습니다');
    if (typeof text !== 'string' || text.length > (who === 'host' ? LIMIT.host : LIMIT.guest)) return this.bye(seat, '너무 긴 말입니다');
    let m: ToDesk;
    try { m = JSON.parse(text) as ToDesk; } catch { return this.bye(seat, '알아들을 수 없는 말입니다'); }
    if (typeof m !== 'object' || m === null) return;
    if (who === 'new') { if (m.t === 'host' && short(m.pass, 64) && m.pass.length >= 16) this.open(seat, m.pass); else if (m.t === 'join') this.join(seat); return; }
    if (who === 'guest') {
      const host = this.host, id = (seat.note as { id: number }).id;
      if (!host) return;
      if (m.t === 'sign') { const d = sign(m.d); if (d) this.say(host, { t: 'sign', id, d }); }
      else if (m.t === 'say' && Array.isArray(m.m) && m.m.length <= 20 && m.m.every(x => typeof x === 'string')) this.say(host, { t: 'say', id, m: m.m });
      return;
    }
    if (m.t === 'end') { for (const g of this.guests()) this.bye(g.seat, '방장이 나가 방이 닫혔습니다'); this.shelf.clear(); this.shelf.wake(null); return; }
    if (m.t !== 'sign' && m.t !== 'say' && m.t !== 'cut') return;
    const to = this.guests().find(g => g.id === m.id)?.seat;
    if (!to) return;
    if (m.t === 'sign') this.say(to, { t: 'sign', d: m.d }); else if (m.t === 'say') this.say(to, { t: 'say', m: m.m }); else { to.note = { who: 'out' }; to.close(); }
  }
  private open(seat: Seat, pass: string): void {
    const kept = this.shelf.pass();
    if (kept !== undefined && kept !== pass) return this.bye(seat, '이미 있는 방 이름입니다', true);
    const old = this.host;
    if (old) this.bye(old, '다른 창에서 이 방을 이어서 열었습니다');
    if (kept === undefined) this.shelf.keep(pass);
    this.shelf.wake(null);
    seat.note = { who: 'host' }; this.say(seat, { t: 'open', ice: this.ice });
    // 방장을 기다리던 손님들을 잇는다.
    for (const g of this.guests()) { this.say(seat, { t: 'come', id: g.id }); this.say(g.seat, { t: 'here', ice: this.ice }); }
  }
  private join(seat: Seat): void {
    if (this.shelf.pass() === undefined) return this.bye(seat, '그런 방이 없습니다');
    const id = this.id(), host = this.host;
    seat.note = { who: 'guest', id };
    if (!host) return this.say(seat, { t: 'wait' });
    this.say(host, { t: 'come', id }); this.say(seat, { t: 'here', ice: this.ice });
  }
  /** 소켓이 끊겼다. 부를 때 그 소켓은 seats에 없거나 있어도 된다. */
  gone(seat: Seat): void {
    const note = seat.note; seat.note = { who: 'out' };
    if (note.who === 'guest') { const h = this.host; if (h) this.say(h, { t: 'gone', id: note.id }); return; }
    if (note.who !== 'host' || this.host || this.shelf.pass() === undefined) return;
    for (const g of this.guests()) this.say(g.seat, { t: 'wait' });
    this.shelf.wake(LIMIT.away);
  }
  /** 자명종이 울렸다. 방장이 돌아오지 않았으면 방을 치운다. */
  ring(): void { if (this.host) return; for (const g of this.guests()) this.bye(g.seat, '방장이 돌아오지 않아 방을 닫았습니다'); this.shelf.clear(); }
}
