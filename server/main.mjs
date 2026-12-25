// 멀티 서버. 내 컴퓨터에서만 열린다: npm run server
// 같은 공유기의 다른 컴퓨터도 들어오게 하려면: npm run server:lan (화면까지 함께 내준다)
import { randomBytes, randomInt } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { join, relative } from 'node:path';
import { WebSocketServer } from 'ws';
import { load, ROOT } from './bundle.mjs';

/** 같은 공유기에 여는 것은 이렇게 켤 때만이다. */
const LAN = process.argv.includes('--lan');
const HOST = LAN ? '0.0.0.0' : '127.0.0.1', PORT = Number(process.env.PORT ?? 5190), TICK = 50;
/** 다른 컴퓨터에 내줄 화면(vite build가 묶은 것). 켤 때 한 번 읽어 두고 여기 있는 것만 내준다. */
const KINDS = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', md: 'text/plain; charset=utf-8', json: 'application/json', woff2: 'font/woff2' };
const DIST = join(ROOT, 'dist'), files = new Map();
if (LAN) {
  if (!existsSync(join(DIST, 'index.html'))) { console.error('묶어 둔 화면이 없습니다. npm run server:lan 으로 켜 주세요'); process.exit(1); }
  for (const f of readdirSync(DIST, { recursive: true, withFileTypes: true })) if (f.isFile()) { const full = join(f.parentPath, f.name); files.set(`/${relative(DIST, full).replaceAll('\\', '/')}`, { body: readFileSync(full), type: KINDS[f.name.split('.').at(-1)] ?? 'application/octet-stream' }); }
  files.set('/', files.get('/index.html'));
}

const { Lobby, isHome, mayRead, welcome } = await load('server/lobby.ts');
const say = text => console.log(`${new Date().toISOString().slice(11, 19)} ${text}`);
const lobby = new Lobby({ key: () => randomBytes(18).toString('base64url'), seed: () => randomInt(2 ** 31), pick: n => randomInt(n) }, say);

const http = createServer((req, res) => {
  if (!mayRead(req.socket.remoteAddress, LAN)) { res.destroy(); return; }
  const file = files.get((req.url ?? '/').split('?')[0]);
  if (file) { res.writeHead(200, { 'content-type': file.type, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' }); res.end(req.method === 'HEAD' ? undefined : file.body); return; }
  res.writeHead(LAN ? 404 : 200, { 'content-type': 'text/plain; charset=utf-8' }); res.end(`방 ${lobby.rooms.size}\n`);
});
const wss = new WebSocketServer({
  server: http, path: '/play', maxPayload: 4096, clientTracking: true,
  // 바뀐 것만 보내도 이름이 되풀이되어 압축이 잘 듣는다. 아주 짧은 글은 그대로 보낸다.
  perMessageDeflate: { zlibDeflateOptions: { level: 1, memLevel: 7 }, threshold: 128, concurrencyLimit: 4 },
  verifyClient: ({ origin, req }) => welcome({ origin, host: req.headers.host, from: req.socket.remoteAddress }, LAN) && wss.clients.size < 100,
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
http.listen(PORT, HOST, () => {
  if (!LAN) say(`멀티 서버가 ws://${HOST}:${PORT}/play 에서 기다립니다`);
  else {
    say('같은 공유기의 컴퓨터에 열었습니다. 끝나면 Ctrl+C로 꺼 주세요. 모두 이 주소로 들어옵니다:');
    for (const list of Object.values(networkInterfaces())) for (const n of list ?? []) if (isHome(n.address)) say(`  http://${n.address}:${PORT}`);
  }
  loop();
});
