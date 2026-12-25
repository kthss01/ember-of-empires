// 만남 서버를 이 컴퓨터 안에서만 켠다: npm run meet
// Cloudflare 없이 시험하는 용도이고, 하는 일(desk.ts)은 진짜와 같다. 바깥에는 열지 않는다.
import { randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { load } from '../server/bundle.mjs';

export async function open(port = 5195) {
  const { Desk, isCode, PING, PONG } = await load('meet/index.ts'), rooms = new Map();
  /** 방 하나의 소켓들과 열쇠. Durable Object 하나와 같다. */
  const room = code => {
    if (!rooms.has(code)) {
      const r = { seats: new Set(), pass: undefined, timer: 0, heard: 0 };
      r.desk = new Desk(() => [...r.seats], { pass: () => r.pass, keep: p => { r.pass = p; }, clear: () => { r.pass = undefined; }, wake: ms => { clearTimeout(r.timer); if (ms !== null) r.timer = setTimeout(() => r.desk.ring(), ms).unref(); } }, [], Date.now, () => randomInt(2 ** 32));
      rooms.set(code, r);
    }
    return rooms.get(code);
  };
  const http = createServer((_, res) => { res.writeHead(404); res.end(); }), wss = new WebSocketServer({ noServer: true, maxPayload: 2 ** 21 });
  http.on('upgrade', (req, socket, head) => {
    const code = (req.url ?? '').slice(6), home = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.origin ?? '');
    if (!req.url?.startsWith('/room/') || !isCode(code) || !home || !room(code).desk.room()) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, ws => {
      const r = room(code), seat = { note: { who: 'new' }, send: text => { if (ws.readyState === 1) ws.send(text); }, close: () => ws.close(1000) };
      r.seats.add(seat);
      ws.on('error', () => ws.terminate());
      ws.on('message', (data, binary) => { const text = data.toString(); if (text === PING) { ws.send(PONG); return; } r.heard++; r.desk.hear(seat, binary ? null : text); });
      ws.on('close', () => { r.desk.gone(seat); r.seats.delete(seat); if (!r.seats.size && r.pass === undefined) rooms.delete(code); });
    });
  });
  await new Promise((ok, no) => { http.once('error', no); http.listen(port, '127.0.0.1', ok); });
  return { port: http.address().port, rooms, close: () => { for (const c of wss.clients) c.terminate(); http.close(); } };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(`만남 서버가 ws://127.0.0.1:${(await open(Number(process.env.PORT ?? 5195))).port} 에서 기다립니다`);
