// 멀티 서버. 아무것도 정하지 않으면 내 컴퓨터에서만 열린다: npm run server
// 같은 공유기의 다른 컴퓨터도 들어오게 하려면: npm run server:lan (화면까지 함께 내준다)
// 인터넷에 올릴 때의 설정(환경 변수)과 방법은 docs/21-rented-server.md에 있다.
import { randomBytes, randomInt } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

// 꾸러미(server/build.mjs)에는 묶어 둔 rules.mjs가 곁에 있고, 개발 때는 그때그때 묶는다.
const packed = new URL('./rules.mjs', import.meta.url);
const { addressOf, Gate, isHome, Lobby, mayRead, PROTOCOL, readSettings, STAMP, welcome, welcomes } = existsSync(packed) ? await import(packed.href) : await (await import('./bundle.mjs')).load('server/lobby.ts');

const TICK = 50;
const say = text => console.log(`${new Date().toISOString().slice(0, 19)}Z ${text}`);
const set = readSettings(process.env);
if (Array.isArray(set)) { for (const why of set) console.error(why); process.exit(1); }
/** 인터넷에 여는 서버인가. 이 컴퓨터에서 혼자 시험할 때는 주소마다의 한도를 두지 않는다. */
const open = set.pages.length > 0;
/** 같은 공유기에 여는 것은 이렇게 켤 때만이다. 인터넷에 여는 것과 섞지 않는다. */
const LAN = process.argv.includes('--lan'), HOST = LAN ? '0.0.0.0' : set.host;
if (LAN && open) { console.error('--lan은 ALLOW_ORIGINS와 함께 쓸 수 없습니다'); process.exit(1); }
/** 다른 컴퓨터에 내줄 화면(vite build가 묶은 것). 켤 때 한 번 읽어 두고 여기 있는 것만 내준다. */
const KINDS = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', ico: 'image/x-icon', md: 'text/plain; charset=utf-8', json: 'application/json', woff2: 'font/woff2' };
const DIST = fileURLToPath(new URL('../dist', import.meta.url)), files = new Map();
if (LAN) {
  if (!existsSync(join(DIST, 'index.html'))) { console.error('묶어 둔 화면이 없습니다. npm run server:lan 으로 켜 주세요'); process.exit(1); }
  for (const f of readdirSync(DIST, { recursive: true, withFileTypes: true })) if (f.isFile()) { const full = join(f.parentPath, f.name); files.set(`/${relative(DIST, full).replaceAll('\\', '/')}`, { body: readFileSync(full), type: KINDS[f.name.split('.').at(-1)] ?? 'application/octet-stream' }); }
  files.set('/', files.get('/index.html'));
}

const lobby = new Lobby({ key: () => randomBytes(18).toString('base64url'), seed: () => randomInt(2 ** 31), pick: n => randomInt(n) }, say, { rooms: set.rooms, stamp: STAMP });
const gate = new Gate(set.perAddress, () => performance.now() / 1000);
/** 중계를 거쳐 온 것인가. 같은 컴퓨터의 중계는 바깥 사람을 127.0.0.1로 보이게 하므로, 인터넷용으로 켜지 않은 서버는 이런 것을 받지 않는다. */
const relayed = req => ['x-forwarded-for', 'forwarded', 'x-real-ip', 'cf-connecting-ip'].some(h => req.headers[h] !== undefined);
const homeOf = req => addressOf(req.socket.remoteAddress, set.addressHeader ? req.headers[set.addressHeader] : undefined);

// ---------- 하던 판 이어 가기 ----------

const file = set.saveDir && join(set.saveDir, 'rooms.json');
if (file) {
  mkdirSync(set.saveDir, { recursive: true });
  if (existsSync(file)) {
    try { say(`하던 방 ${lobby.restore(JSON.parse(readFileSync(file, 'utf8')), Date.now())}개를 이어 갑니다`); } catch (e) { say(`적어 둔 판을 읽지 못했습니다: ${e.message}`); }
    rmSync(file, { force: true });
  }
}
/** 방들을 적어 둔다. 쓰다가 꺼져도 앞의 것이 남게 새로 쓴 뒤 바꾼다. */
function keep() {
  if (!lobby.rooms.size) { rmSync(file, { force: true }); return; }
  writeFileSync(`${file}.new`, JSON.stringify(lobby.save(Date.now())), { mode: 0o600 }); renameSync(`${file}.new`, file);
}

// ---------- 문 ----------

const http = createServer((req, res) => {
  if (!open && (relayed(req) || !mayRead(req.socket.remoteAddress, LAN))) { res.destroy(); return; }
  const path = (req.url ?? '/').split('?')[0], state = lobby.count(), page = files.get(path);
  res.setHeader('x-content-type-options', 'nosniff');
  if (page) { res.writeHead(200, { 'content-type': page.type, 'cache-control': 'no-cache' }); res.end(req.method === 'HEAD' ? undefined : page.body); return; }
  res.setHeader('cache-control', 'no-store');
  if (path === '/health') { res.writeHead(lobby.closing ? 503 : 200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: !lobby.closing, protocol: PROTOCOL, stamp: STAMP, ...state })); return; }
  res.writeHead(path === '/' ? 200 : 404, { 'content-type': 'text/plain; charset=utf-8' }); res.end(path === '/' ? `방 ${state.rooms}\n` : '없는 주소입니다\n');
});
http.headersTimeout = 10_000; http.requestTimeout = 15_000; http.maxConnections = set.people + 50;
const wss = new WebSocketServer({
  server: http, path: '/play', maxPayload: 4096, clientTracking: true,
  // 바뀐 것만 보내도 이름이 되풀이되어 압축이 잘 듣는다. 아주 짧은 글은 그대로 보낸다.
  perMessageDeflate: { zlibDeflateOptions: { level: 1, memLevel: 7 }, threshold: 128, concurrencyLimit: 4 },
  verifyClient: ({ origin, req }, answer) => {
    if (!(open ? welcomes(set, origin) : !relayed(req) && welcome({ origin, host: req.headers.host, from: req.socket.remoteAddress }, LAN))) return answer(false, 403);
    if (lobby.closing || wss.clients.size >= set.people) return answer(false, 503);
    if (open && !gate.spend(homeOf(req), 'come')) return answer(false, 429);
    answer(true);
  },
});
wss.on('connection', (socket, req) => {
  socket.on('error', () => socket.terminate());
  const home = homeOf(req);
  if (open && !gate.enter(home)) { socket.send(JSON.stringify({ t: 'bye', why: '한 인터넷 주소에서 너무 많이 들어와 있습니다' })); socket.close(); return; }
  const wire = { send: text => { if (socket.readyState === 1) socket.send(text); }, backlog: () => socket.bufferedAmount, close: () => socket.close() };
  const who = lobby.connect(wire, open ? { room: () => gate.spend(home, 'room'), guess: () => gate.may(home, 'miss'), missed: () => void gate.spend(home, 'miss') } : undefined);
  socket.alive = true; socket.who = who;
  socket._socket?.setNoDelay(true);
  // 한 사람의 말에서 잘못이 나도 서버와 다른 방은 이어 간다.
  socket.on('message', (data, binary) => { if (binary) { socket.close(); return; } try { who.hear(data.toString()); } catch (e) { say(`말을 듣다 잘못됨: ${e.stack}`); socket.terminate(); } });
  socket.on('pong', () => { socket.alive = true; });
  socket.on('close', () => { who.gone(); if (open) gate.leave(home); });
});
setInterval(() => { for (const s of wss.clients) s.who?.second(); }, 1000);
setInterval(() => { for (const s of wss.clients) { if (!s.alive) { s.terminate(); continue; } s.alive = false; s.ping(); } }, 10_000);

// ---------- 시계 ----------

// 늦어진 만큼 따라잡되, 한 번에 다섯 틱을 넘기지 않는다.
/** 마지막 인사를 하는 동안에는 판을 더 돌리지 않는다. */
let ended = false;
let next = performance.now(), busy = 0, longest = 0, skipped = 0, cpu = process.cpuUsage(), since = performance.now();
const loop = () => {
  if (ended) return;
  const now = performance.now();
  if (now - next > TICK * 5) { skipped += Math.floor((now - next) / TICK) - 5; next = now - TICK * 5; }
  while (next <= now) { const a = performance.now(); lobby.tick(); const took = performance.now() - a; busy += took; longest = Math.max(longest, took); next += TICK; }
  setTimeout(loop, Math.max(0, next - performance.now()));
};
/** 1분마다 서버의 형편을 적는다. 누가 있는지는 적지 않고 수만 적는다. */
setInterval(() => {
  gate.sweep();
  // 갑자기 꺼져도 1분 전의 판으로 돌아올 수 있게 한다.
  if (file && !stopping) try { keep(); } catch (e) { say(`판을 적어 두지 못했습니다: ${e.message}`); }
  const c = lobby.count(), used = process.cpuUsage(cpu), span = performance.now() - since;
  if (c.people) say(`방 ${c.rooms} (판 ${c.playing}), 사람 ${c.people}, CPU ${((used.user + used.system) / span / 10).toFixed(0)}%, 틱 평균 ${((busy / span) * TICK).toFixed(1)}ms 최대 ${longest.toFixed(0)}ms, 놓친 틱 ${skipped}, 메모리 ${(process.memoryUsage().rss / 2 ** 20).toFixed(0)}MB`);
  busy = longest = skipped = 0; cpu = process.cpuUsage(); since = performance.now();
}, 60_000);

// ---------- 끄기 ----------

let stopping = false;
/** 하던 판을 적어 두고 끈다. 적어 둘 곳이 없으면 미리 알리고 조금 기다린다. 한 번 더 부르면 바로 끈다. */
async function stop() {
  if (stopping) process.exit(1);
  stopping = lobby.closing = true;
  const { rooms, playing } = lobby.count();
  if (file && rooms) {
    // 끊긴 화면은 저마다 다시 잇는다. 켜지면 같은 자리로 돌아온다.
    try { keep(); say(`방 ${rooms}개를 적어 두고 끕니다`); process.exit(0); } catch (e) { say(`판을 적어 두지 못했습니다: ${e.message}`); }
  }
  if (playing && set.stopSeconds) { say(`판 ${playing}개에 알리고 ${set.stopSeconds}초 뒤에 끕니다`); lobby.notice(`서버가 ${set.stopSeconds}초 뒤에 꺼집니다. 이 판은 이어 갈 수 없습니다`); await new Promise(ok => setTimeout(ok, set.stopSeconds * 1000)); }
  ended = true;
  for (const s of wss.clients) { if (s.readyState === 1) s.send(JSON.stringify({ t: 'bye', why: '서버가 꺼졌습니다. 잠시 뒤에 다시 해 주세요' })); s.close(1001); }
  // 마지막 말이 다 나갈 때까지만 기다린다.
  for (const end = Date.now() + 3000; wss.clients.size && Date.now() < end;) await new Promise(ok => setTimeout(ok, 20));
  say('끕니다'); process.exit(0);
}
for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, stop);
// 이 서버를 켠 프로그램만 할 수 있는 말. Windows에는 부드럽게 끄라는 신호가 없어 시험에서는 이것으로 끄고, 힘을 잴 때도 쓴다.
process.on('message', m => { if (m === 'stop') void stop(); else if (m === 'usage') process.send({ cpu: process.cpuUsage(), rss: process.memoryUsage().rss, busy, longest, skipped }); });

http.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `${set.port}번을 이미 쓰고 있습니다` : e); process.exit(1); });
http.listen(set.port, HOST, () => {
  const { port } = http.address();
  if (LAN) {
    say('같은 공유기의 컴퓨터에 열었습니다. 끝나면 Ctrl+C로 꺼 주세요. 모두 이 주소로 들어옵니다:');
    for (const list of Object.values(networkInterfaces())) for (const n of list ?? []) if (isHome(n.address)) say(`  http://${n.address}:${port}`);
  } else say(`멀티 서버가 ws://${HOST}:${port}/play 에서 기다립니다`);
  if (open) say(`들이는 화면: ${set.pages.join(', ')}, 방 ${set.rooms}개까지, 판 도장 ${STAMP || '없음'}`);
  loop();
});
