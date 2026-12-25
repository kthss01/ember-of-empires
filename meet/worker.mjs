// 만남 서버. Cloudflare Workers의 무료 요금제에서 돈다. 방 하나마다 Durable Object 하나가 맡는다.
// 하는 일은 방 이름으로 서로를 찾아 주는 것뿐이고, 판은 방장의 브라우저가 돌린다. 올리는 방법은 docs/20-server.md
import { DurableObject } from 'cloudflare:workers';
import { isCode, PING, PONG } from '../src/p2p/words.ts';
import { Desk } from './desk.ts';

const listOf = text => (text ?? '').split(',').map(t => t.trim()).filter(Boolean);
export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    // 살아 있는지 묻는 말에는 잠든 채로 답한다. 깨지 않으므로 한도를 쓰지 않는다.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    const { kv } = ctx.storage;
    this.desk = new Desk(() => ctx.getWebSockets().map(ws => this.seat(ws)), {
      pass: () => kv.get('pass'), keep: pass => kv.put('pass', pass), clear: () => { kv.delete('pass'); },
      wake: ms => { ctx.waitUntil(ms === null ? ctx.storage.deleteAlarm() : ctx.storage.setAlarm(Date.now() + ms)); },
    }, listOf(env.STUN), () => Date.now(), () => crypto.getRandomValues(new Uint32Array(1))[0]);
  }
  /** 소켓에 쪽지를 붙여 둔다. 잠들었다 깨어도 누가 누구인지 안다. */
  seat(ws) {
    return {
      get note() { return ws.deserializeAttachment() ?? { who: 'new' }; }, set note(n) { ws.serializeAttachment(n); },
      send: text => { try { ws.send(text); } catch { /* 이미 끊긴 소켓 */ } }, close: () => { try { ws.close(1000); } catch { /* 이미 끊긴 소켓 */ } },
    };
  }
  fetch() {
    if (!this.desk.room()) return new Response('가득 찼습니다', { status: 503 });
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws, text) { this.desk.hear(this.seat(ws), text); }
  webSocketClose(ws) { this.desk.gone(this.seat(ws)); try { ws.close(1000); } catch { /* 이미 닫힘 */ } }
  webSocketError(ws) { this.desk.gone(this.seat(ws)); }
  alarm() { this.desk.ring(); }
}
export default {
  fetch(req, env) {
    const { pathname } = new URL(req.url), code = pathname.startsWith('/room/') ? pathname.slice(6) : '';
    if (pathname === '/health') return Response.json({ ok: true });
    if (!isCode(code) || req.headers.get('upgrade') !== 'websocket') return new Response('없는 주소입니다\n', { status: 404 });
    // 우리 화면에서 온 것만 받는다. 방은 처음 연 사람의 가까이에 생긴다.
    if (!listOf(env.ALLOW_ORIGINS).includes(req.headers.get('origin') ?? '')) return new Response('이 화면에서는 들어올 수 없습니다\n', { status: 403 });
    return env.ROOMS.get(env.ROOMS.idFromName(code), { locationHint: 'apac-ne' }).fetch(req);
  },
};
