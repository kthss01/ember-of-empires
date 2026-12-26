import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Desk, LIMIT, type Note, type Seat } from '../meet/desk';
import { open } from '../meet/local.mjs';
import { playAddress } from '../src/net/address';
import { PROTOCOL, type ToClient } from '../src/net/protocol';
import { guest } from '../server/smoke.mjs';
import { cut, Joiner } from '../src/p2p/pieces';
import { GuestLine } from '../src/p2p/guest-line';
import { RoomHost, type FromRoom } from '../src/p2p/room-host';
import { isCode, type FromDesk } from '../src/p2p/words';

const PASS = 'a-long-enough-pass';
function desk() {
  const seats: (Seat & { heard: FromDesk[]; closed: boolean })[] = [], shelf = { pass: undefined as string | undefined, wake: null as number | null };
  let id = 0, now = 0;
  const d = new Desk(() => seats.filter(s => !s.closed), { pass: () => shelf.pass, keep: p => { shelf.pass = p; }, clear: () => { shelf.pass = undefined; }, wake: ms => { shelf.wake = ms; } }, ['stun:x'], () => now, () => ++id);
  const come = (first?: object) => { const s = { note: { who: 'new' } as Note, heard: [] as FromDesk[], closed: false, send(t: string) { s.heard.push(JSON.parse(t) as FromDesk); }, close() { s.closed = true; } }; seats.push(s); if (first) d.hear(s, JSON.stringify(first)); return s; };
  return { d, shelf, come, leave: (s: (typeof seats)[number]) => { s.closed = true; d.gone(s); }, later: (ms: number) => { now += ms; } };
}

describe('만남 서버', () => {
  it('방 이름으로 방장과 손님을 찾아 주고 쪽지를 서로에게만 건넨다', () => {
    const { d, come } = desk(), h = come({ t: 'host', pass: PASS }), a = come({ t: 'join' }), b = come({ t: 'join' });
    expect(h.heard).toEqual([{ t: 'open', ice: ['stun:x'] }, { t: 'come', id: 1 }, { t: 'come', id: 2 }]); expect(a.heard).toEqual([{ t: 'here', ice: ['stun:x'] }]);
    d.hear(a, JSON.stringify({ t: 'sign', id: 2, d: { sdp: { type: 'offer', sdp: 'v=0', more: 1 } } })); expect(h.heard.at(-1)).toEqual({ t: 'sign', id: 1, d: { sdp: { type: 'offer', sdp: 'v=0' } } });
    d.hear(h, JSON.stringify({ t: 'say', id: 2, m: ['x'] })); expect(b.heard.at(-1)).toEqual({ t: 'say', m: ['x'] }); expect(a.heard).toHaveLength(1);
    d.hear(h, JSON.stringify({ t: 'end' })); expect([a.closed, b.closed]).toEqual([true, true]); expect(come({ t: 'join' }).heard).toMatchObject([{ t: 'bye' }]);
  });
  it('방장이 끊기면 손님은 기다리고, 열쇠를 가진 방장만 돌아온다', () => {
    const { d, come, leave, shelf } = desk(), h = come({ t: 'host', pass: PASS }), a = come({ t: 'join' });
    leave(h); expect(a.heard.at(-1)).toEqual({ t: 'wait' }); expect(shelf.wake).toBe(LIMIT.away);
    const thief = come({ t: 'host', pass: 'some-other-long-pass' }); expect(thief.heard).toMatchObject([{ t: 'bye', taken: true }]); expect(come({ t: 'join' }).heard).toEqual([{ t: 'wait' }]);
    const back = come({ t: 'host', pass: PASS }); expect(back.heard.filter(m => m.t === 'come')).toHaveLength(2); expect(a.heard.at(-1)?.t).toBe('here'); expect(shelf.wake).toBeNull();
    const twin = come({ t: 'host', pass: PASS }); expect(back.closed).toBe(true); expect(twin.closed).toBe(false);
    leave(twin); d.ring(); expect(a.closed).toBe(true); expect(shelf.pass).toBeUndefined();
  });
  it('없는 방, 이상한 말, 너무 많거나 긴 말을 받지 않는다', () => {
    const { d, come, later } = desk(); expect(come({ t: 'join' }).heard).toMatchObject([{ t: 'bye', why: '그런 방이 없습니다' }]);
    const h = come({ t: 'host', pass: PASS }), n = h.heard.length, a = come({ t: 'join' }), seen = () => h.heard.filter(m => m.t !== 'come' && m.t !== 'gone').length;
    for (const bad of [{ t: 'end' }, { t: 'cut', id: 1 }, { t: 'say', m: 'x' }, { t: 'say', m: [1] }, { t: 'sign', d: null }, { t: 'sign', d: { ice: { candidate: 5 } } }, { t: 'host', pass: PASS }, null, 7]) d.hear(a, JSON.stringify(bad));
    expect(seen()).toBe(n); expect(h.closed).toBe(false); expect(a.closed).toBe(false);
    later(1500); for (let i = 0; i <= LIMIT.rate + 1; i++) d.hear(a, '{"t":"x"}'); expect(a.closed).toBe(true);
    const b = come({ t: 'join' }); d.hear(b, 'x'.repeat(LIMIT.guest + 1)); expect(b.closed).toBe(true); const c = come({ t: 'join' }); d.hear(c, '{'); expect(c.closed).toBe(true);
    expect(come({ t: 'host', pass: 'short' }).heard).toEqual([]); while (d.room()) come(); expect(d.room()).toBe(false);
  });
  it('주소와 방 이름은 맞는 모양만 받는다', () => {
    expect(playAddress('meet.example.workers.dev', 'https:', '')).toBe('wss://meet.example.workers.dev'); expect(playAddress('ws://127.0.0.1:5195', 'http:', '')).toBe('ws://127.0.0.1:5195'); expect(playAddress('ws://x.example', 'https:', '')).toBeNull();
    expect(isCode('ABCDE')).toBe(true); for (const t of ['ABCD', 'ABCDO', 'abcde', '../ab', 'ABCDEF']) expect(isCode(t)).toBe(false);
  });
});

describe('조각', () => {
  it('긴 글을 잘라 보내고 그대로 잇는다. 끝없이 오는 조각은 끊는다', () => {
    for (const text of ['', '가', 'a'.repeat(5000), '한글🙂'.repeat(40_000)]) { const j = new Joiner(), got = cut(text).map(p => j.push(p)); expect(got.at(-1)).toBe(text); expect(got.slice(0, -1).every(x => x === null)).toBe(true); }
    expect(Math.max(...cut('힣'.repeat(20_000)).map(p => new TextEncoder().encode(p).length))).toBeLessThan(16_384);
    expect(new Joiner().push('x')).toBe(false); const j = new Joiner(100); expect(j.push('+' + 'a'.repeat(60))).toBeNull(); expect(j.push('+' + 'a'.repeat(60))).toBe(false);
  });
});

describe('방장의 창이 돌리는 방', () => {
  const make = () => { let now = 0, n = 0; const out: FromRoom[] = [], room = new RoomHost(m => out.push(m), { now: () => now, date: () => 1000 + now, pick: k => n++ % k, key: () => `key-${n++}` }); return { out, room, pass: (ms: number) => { for (let t = 0; t < ms; t += 50) { now += 50; room.run(); } }, to: (id: number) => out.flatMap(m => (m.k === 'send' && m.id === id ? [JSON.parse(m.m) as ToClient] : [])), hear: (id: number, m: object) => room.hear({ k: 'hear', id, m: JSON.stringify(m) }) }; };
  it('손님은 방을 만들지 못하고, 판을 시작하면 모두에게 보내고, 새로 고친 방장이 이어 간다', () => {
    const a = make(), code = 'ABCDE';
    a.room.hear({ k: 'open', code, stamp: 'abc123', saved: null }); for (const id of [0, 7]) a.room.hear({ k: 'come', id });
    a.hear(0, { t: 'new', v: PROTOCOL, name: '방장', b: 'abc123' }); expect(a.to(0).at(-1)).toMatchObject({ t: 'room', room: { code } });
    a.room.hear({ k: 'come', id: 8 }); a.hear(8, { t: 'new', v: PROTOCOL, name: '남', b: 'abc123' }); expect(a.to(8)).toMatchObject([{ t: 'bye' }]); expect(a.out).toContainEqual({ k: 'close', id: 8 });
    a.hear(7, { t: 'join', v: PROTOCOL, name: '옛 판', code, b: 'abc999' }); expect(a.to(7).at(-1)?.t).toBe('bye'); a.room.hear({ k: 'gone', id: 7 }); a.room.hear({ k: 'come', id: 9 });
    a.hear(9, { t: 'join', v: PROTOCOL, name: '손님', code, b: 'abc123' }); a.hear(9, { t: 'set', ready: true }); a.hear(0, { t: 'start' }); a.pass(6000);
    expect(a.to(9).some(m => m.t === 'full')).toBe(true); expect(a.to(9).filter(m => m.t === 'd').length).toBeGreaterThan(80);
    const sent = a.to(9).length; a.room.hear({ k: 'full', id: 9, n: 1e9 }); a.pass(500); expect(a.to(9)).toHaveLength(sent); a.room.hear({ k: 'full', id: 9, n: 0 }); a.pass(100); expect(a.to(9).length).toBeGreaterThan(sent);
    const saved = (a.out.filter(m => m.k === 'save').at(-1) as { text: string }).text, keys = [0, 9].map(id => (a.to(id).filter(m => m.t === 'room').at(-1) as { key: string }).key);
    const b = make(); b.room.hear({ k: 'open', code, stamp: 'abc123', saved }); [0, 3].forEach((id, i) => { b.room.hear({ k: 'come', id }); b.hear(id, { t: 'join', v: PROTOCOL, name: '', code, key: keys[i], b: 'abc123' }); }); b.pass(200);
    expect([0, 3].map(id => b.to(id).filter(m => m.t === 'full').length)).toEqual([1, 1]);
    b.hear(0, { t: 'quit' }); b.hear(3, { t: 'quit' }); b.pass(190_000); expect(b.out).toContainEqual({ k: 'end' });
  });
});

describe('손님의 길', () => {
  /** 가짜 소켓과 가짜 바로 가는 길. 언제 무엇이 닿는지를 시험이 정한다. */
  class Socket { static OPEN = 1; static last: Socket; readyState = 0; sent: string[] = []; onopen?: () => void; onmessage?: (e: { data: string }) => void; onclose?: () => void; constructor() { Socket.last = this; } send(t: string) { this.sent.push(t); } close() { this.readyState = 3; } open() { this.readyState = 1; this.onopen!(); } hear(m: FromDesk) { this.onmessage!({ data: JSON.stringify(m) }); } }
  class Channel { readyState = 'connecting'; bufferedAmount = 0; sent: string[] = []; onopen?: () => void; onmessage?: (e: { data: string }) => void; onclose?: () => void; send(t: string) { this.sent.push(t); } close() {} open() { this.readyState = 'open'; this.onopen!(); } }
  class Pc { static last: Pc; channel = new Channel(); connectionState = 'new'; remoteDescription = null; constructor() { Pc.last = this; } createDataChannel() { return this.channel; } createOffer() { return Promise.resolve({ type: 'offer', sdp: 'v=0' }); } setLocalDescription() { return Promise.resolve(); } close() {} }
  beforeEach(() => { vi.useFakeTimers(); vi.stubGlobal('window', globalThis); vi.stubGlobal('WebSocket', Socket); vi.stubGlobal('RTCPeerConnection', Pc); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const call = () => { const seen: string[] = [], line = new GuestLine('ws://x', 'ABCDE', { open: () => { seen.push('open'); line.send({ t: 'join', v: PROTOCOL, name: '손님', code: 'ABCDE' }); }, say: m => seen.push(m.t), lost: found => seen.push(found ? '방장과 끊김' : '만남 서버에 못 닿음'), wait: () => seen.push('wait') }); return { seen, line, desk: Socket.last }; };
  it('방장의 답을 바로 가는 길로 들은 뒤에야 만남 서버를 떠난다', () => {
    const { seen, desk } = call(); desk.open(); desk.hear({ t: 'here', ice: [] });
    const { channel } = Pc.last; channel.open();
    // 방장 쪽 길은 아직 열리지 않았을 수 있다. 지금 나가면 방장은 손님이 떠난 줄 알고 길을 닫는다.
    expect(seen).toEqual(['open']); expect(channel.sent.length).toBeGreaterThan(0); expect(desk.readyState).toBe(1);
    channel.onmessage!({ data: cut('{"t":"pong","at":1}')[0] }); expect(seen).toEqual(['open', 'pong']); expect(desk.readyState).toBe(3);
  });
  it('이어지지 못하면 방을 찾았는지에 따라 까닭을 다르게 알리고, 답이 없으면 끝없이 기다리지 않는다', () => {
    const a = call(); a.desk.open(); a.desk.hear({ t: 'here', ice: [] }); Pc.last.channel.open(); Pc.last.channel.onclose!(); expect(a.seen).toEqual(['open', '방장과 끊김']);
    const b = call(); b.desk.onclose!(); expect(b.seen).toEqual(['만남 서버에 못 닿음']);
    const c = call(); vi.advanceTimersByTime(14_000); expect(c.seen).toEqual([]); vi.advanceTimersByTime(2000); expect(c.seen).toEqual(['만남 서버에 못 닿음']);
    const d = call(); d.desk.open(); d.desk.hear({ t: 'wait' }); vi.advanceTimersByTime(20_000); expect(d.seen).toEqual(['wait']);
  });
});

describe('이 컴퓨터의 만남 서버', () => {
  let s: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => { s = await open(0); }); afterAll(() => s.close());
  const line = async (path: string, origin?: string) => { const g = guest(s.port, { path, origin: origin ?? '' }); await g.ready; return g; };
  it('우리 화면에서 온 것만 받고, 살아 있는지 묻는 말은 세지 않는다', async () => {
    for (const [path, origin] of [['/room/ABCDE', 'https://evil.example'], ['/room/ABCDE', ''], ['/room/abc', 'http://localhost:5196'], ['/other', 'http://localhost:5196']]) expect((await line(path, origin)).closed, path + origin).not.toBe(0);
    const h = await line('/room/ABCDE', 'http://localhost:5196'); h.say({ t: 'host', pass: PASS }); await h.wait('open'); expect(h.heard).toEqual([{ t: 'open', ice: [] }]); expect(s.rooms.get('ABCDE')!.heard).toBe(1);
  });
});
