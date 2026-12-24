// 멀티 서버. 내 컴퓨터에서만 열린다: npm run server
import { randomBytes, randomInt } from 'node:crypto';
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { load } from './bundle.mjs';

const HOST = '127.0.0.1', PORT = Number(process.env.PORT ?? 5190), TICK = 50;
/** 이 주소에서 열린 화면만 붙을 수 있다. 다른 누리집이 몰래 붙는 것을 막는다. */
const PAGES = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const { Lobby } = await load('server/lobby.ts');
const say = text => console.log(`${new Date().toISOString().slice(11, 19)} ${text}`);
const lobby = new Lobby({ key: () => randomBytes(18).toString('base64url'), seed: () => randomInt(2 ** 31), pick: n => randomInt(n) }, say);

const http = createServer((_, res) => { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }); res.end(`방 ${lobby.rooms.size}\n`); });
const wss = new WebSocketServer({
  server: http, path: '/play', maxPayload: 4096, clientTracking: true,
  // 바뀐 것만 보내도 이름이 되풀이되어 압축이 잘 듣는다. 아주 짧은 글은 그대로 보낸다.
  perMessageDeflate: { zlibDeflateOptions: { level: 1, memLevel: 7 }, threshold: 128, concurrencyLimit: 4 },
  verifyClient: ({ origin }) => PAGES.test(origin ?? '') && wss.clients.size < 100,
});
wss.on('connection', socket => {
  const wire = { send: text => { if (socket.readyState === 1) socket.send(text); }, backlog: () => socket.bufferedAmount, close: () => socket.close() };
  const who = lobby.connect(wire);
  socket.alive = true; socket.who = who;
  socket._socket?.setNoDelay(true);
  socket.on('message', (data, binary) => { if (binary) socket.close(); else who.hear(data.toString()); });
  socket.on('pong', () => { socket.alive = true; });
  socket.on('close', () => who.gone());
  socket.on('error', () => socket.terminate());
});
setInterval(() => { for (const s of wss.clients) s.who?.second(); }, 1000);
setInterval(() => { for (const s of wss.clients) { if (!s.alive) { s.terminate(); continue; } s.alive = false; s.ping(); } }, 10_000);

// 늦어진 만큼 따라잡되, 한 번에 다섯 틱을 넘기지 않는다.
let next = performance.now();
const loop = () => {
  const now = performance.now();
  if (now - next > TICK * 5) next = now - TICK * 5;
  while (next <= now) { lobby.tick(); next += TICK; }
  setTimeout(loop, Math.max(0, next - performance.now()));
};
http.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `${PORT}번을 이미 쓰고 있습니다` : e); process.exit(1); });
http.listen(PORT, HOST, () => { say(`멀티 서버가 ws://${HOST}:${PORT}/play 에서 기다립니다`); loop(); });
