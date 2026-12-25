// 꾸러미를 묶어 진짜 서버로 켜고 웹소켓으로 붙어 본다: npm run check:server
// 이 컴퓨터 안(127.0.0.1)에서만 열고, 빈 번호를 골라 쓴다.
import { fork, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const PAGE = 'https://game.example', HERE = 'http://localhost:5173';
const nap = ms => new Promise(ok => setTimeout(ok, ms));
/** 바쁜 컴퓨터에서도 되게 넉넉히 기다린다. 되면 바로 넘어간다. */
async function until(what, ms = 40_000) { for (const end = Date.now() + ms; Date.now() < end; await nap(15)) { const v = what(); if (v) return v; } return null; }

/** 서버 하나를 켠다. 켜지지 않고 끝나면 port가 0이다. */
export async function start(dir, env = {}) {
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(HOST|PORT|ALLOW_ORIGINS|MAX_\w+|CLIENT_IP_HEADER|SAVE_DIR|STOP_SECONDS)$/.test(k)));
  const child = fork(join(dir, 'main.mjs'), { env: { ...clean, PORT: '0', ...env }, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] }), s = { child, text: '', port: 0, code: null };
  child.stdout.on('data', d => { s.text += d; }); child.stderr.on('data', d => { s.text += d; });
  child.on('exit', code => { s.code = code; });
  await until(() => { s.port = Number(/:(\d+)\/play/.exec(s.text)?.[1] ?? 0); return s.port || s.code !== null; });
  s.stop = async () => { if (s.code !== null) return s.code; if (process.platform === 'win32') child.send('stop'); else child.kill('SIGTERM'); await until(() => s.code !== null); if (s.code === null) child.kill('SIGKILL'); return s.code; };
  s.health = () => fetch(`http://127.0.0.1:${s.port}/health`).then(async r => ({ status: r.status, ...(await r.json()) }));
  return s;
}
/** 손님 하나 */
export function guest(port, { origin = HERE, headers = {}, path = '/play' } = {}) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}${path}`, { origin, headers }), g = { socket, heard: [], refused: 0, closed: 0, bytes: 0 };
  socket.on('message', d => { g.bytes += d.length; g.heard.push(JSON.parse(d.toString())); });
  socket.on('unexpected-response', (_, res) => { g.refused = res.statusCode; res.resume(); socket.terminate(); });
  socket.on('error', () => {}); socket.on('close', code => { g.closed = code; });
  g.say = m => { if (socket.readyState === 1) socket.send(typeof m === 'string' || Buffer.isBuffer(m) ? m : JSON.stringify(m)); };
  g.last = t => g.heard.findLast(m => m.t === t);
  g.wait = (t, ms) => until(() => g.last(t), ms);
  g.ready = until(() => socket.readyState === 1 || g.refused || g.closed);
  return g;
}

export async function smoke(log = () => {}) {
  const home = mkdtempSync(join(tmpdir(), 'game-server-')), dir = join(home, 'app'), wrong = [], servers = [];
  const ok = (what, good, why = '') => { log(`${good ? '됨  ' : '틀림'} ${what}`); if (!good) wrong.push(why ? `${what} (${why})` : what); };
  const on = async env => { const s = await start(dir, env); servers.push(s); return s; };
  try {
    const made = spawnSync(process.execPath, [fileURLToPath(new URL('./build.mjs', import.meta.url)), dir], { encoding: 'utf8' });
    if (made.status !== 0) return [`꾸러미를 묶지 못했습니다: ${made.stderr}`];
    const { PROTOCOL: v } = await import(new URL(`file:///${join(dir, 'rules.mjs').replaceAll('\\', '/')}`).href);
    const enter = async (port, first, opt) => { const g = guest(port, opt); await g.ready; g.say({ v, name: '손님', ...first }); await until(() => g.last('room') || g.last('bye') || g.closed || g.refused); return g; };

    const inside = async () => {
      const s = await on({});
      const a = await enter(s.port, { t: 'new' }); ok('아무것도 정하지 않으면 이 컴퓨터의 화면이 들어온다', !!a.last('room'));
      const b = guest(s.port, { origin: PAGE }); await b.ready; ok('다른 누리집은 못 들어온다', b.refused === 403);
      const p = guest(s.port, { headers: { 'x-forwarded-for': '203.0.113.9' } }); await p.ready; ok('인터넷용으로 켜지 않으면 중계를 거쳐 온 사람은 못 들어온다', p.refused === 403);
      const h = await s.health(); ok('살아 있는지 알려 준다', h.status === 200 && h.ok && h.rooms === 1 && h.people === 1);
      await s.stop();
      const shut = await on({ HOST: '0.0.0.0' }); ok('허용할 주소 없이 바깥에 열려 하면 켜지지 않는다', shut.port === 0 && shut.code === 1 && shut.text.includes('ALLOW_ORIGINS'));
    };
    const outside = async () => {
      const s = await on({ ALLOW_ORIGINS: PAGE, MAX_PER_ADDRESS: '3', CLIENT_IP_HEADER: 'x-forwarded-for' }), from = ip => ({ origin: PAGE, headers: { 'x-forwarded-for': ip } });
      const a = await enter(s.port, { t: 'new' }, from('203.0.113.1')); ok('허용한 화면은 들어온다', !!a.last('room'));
      for (const origin of [HERE, 'https://game.example.evil.test', 'http://game.example', '']) { const g = guest(s.port, { origin }); await g.ready; ok(`'${origin}' 화면은 못 들어온다`, g.refused === 403); }
      const crowd = [await enter(s.port, { t: 'new' }, from('203.0.113.2')), await enter(s.port, { t: 'new' }, from('203.0.113.2')), await enter(s.port, { t: 'new' }, from('203.0.113.2')), await enter(s.port, { t: 'new' }, from('9.9.9.9, 203.0.113.2'))];
      ok('한 주소에서는 셋까지만 들어온다. 앞에 지어낸 주소는 믿지 않는다', crowd.slice(0, 3).every(g => g.last('room')) && !crowd[3].last('room') && !!crowd[3].last('bye'));
      let g = await enter(s.port, { t: 'join', code: 'AAAA' }, from('203.0.113.3'));
      for (let i = 0; i < 10; i++) g.say({ t: 'join', v, name: 'x', code: `AAA${i}` });
      ok('없는 방 이름을 자꾸 대면 끊는다', !!(await until(() => g.closed)) && g.last('bye').why.includes('너무 많이'));
      g = await enter(s.port, { t: 'join', code: a.last('room').room.code }, from('203.0.113.3')); ok('끊긴 사람은 맞는 이름을 대도 한동안 못 들어온다', !g.last('room'));
      g = await enter(s.port, { t: 'join', code: a.last('room').room.code }, from('203.0.113.4')); ok('다른 사람은 그 방에 들어온다', !!g.last('room') && !JSON.stringify(g.heard).includes(a.last('room').key));
      for (const [what, bad] of [['4KB보다 큰 말', `{"t":"set","name":"${'가'.repeat(5000)}"}`], ['글자가 아닌 것', Buffer.from([1, 2, 3])], ['너무 잦은 말', null]]) {
        g = guest(s.port, from('203.0.113.5')); await g.ready;
        if (bad) g.say(bad); else for (let i = 0; i < 200; i++) g.say({ t: 'ping', at: 1 });
        ok(`${what}은 끊는다`, !!(await until(() => g.closed)));
      }
      g = await enter(s.port, { t: 'new', b: '0123456789ab' }, from('203.0.113.6')); ok('판이 다르면 새로 고치라고 한다', !!g.last('bye')?.why.includes('새로 고쳐'));
      g = await enter(s.port, { t: 'new', b: (await s.health()).stamp }, from('203.0.113.6')); ok('판이 같으면 들어온다', !!g.last('room'));
      ok('기록에 주소, 이름, 방 이름이 남지 않는다', !/203\.0\.113|손님/.test(s.text) && !s.text.includes(a.last('room').room.code));
      await s.stop();
    };
    const again = async () => {
      const env = { ALLOW_ORIGINS: PAGE, SAVE_DIR: join(home, 'save') }, opt = { origin: PAGE };
      let s = await on(env);
      const a = await enter(s.port, { t: 'new' }, opt), { code } = a.last('room').room, b = await enter(s.port, { t: 'join', code }, opt);
      a.say({ t: 'rule', fill: true }); a.say({ t: 'set', faction: 'moru' }); b.say({ t: 'set', faction: 'irang' }); b.say({ t: 'set', ready: true });
      await until(() => a.last('room').room.seats[1]?.ready); a.say({ t: 'start' });
      const was = await b.wait('full'); ok('둘이 판을 시작한다', !!was && !!(await a.wait('full')));
      let n = 0; const walk = setInterval(() => { n++; for (const g of [a, b]) g.say({ t: 'f', n, i: [1, 0, 0, 0, 1, 0], s: 0 }); }, 50);
      ok('판이 흐른다', !!(await until(() => b.heard.filter(m => m.t === 'd' && m.n > 0).length > 10))); const { key } = b.last('room'); clearInterval(walk);
      // 길만 끊겼다가 돌아오기
      b.socket.terminate(); await until(() => a.last('room').room.seats[1]?.state === 'off');
      const c = await enter(s.port, { t: 'join', code, key }, opt), back = await c.wait('full'); ok('끊겼다 돌아오면 같은 캐릭터를 되찾는다', !!back && back.heroId === was.heroId && back.view.time > was.view.time);
      const t = back?.view.time ?? 0;
      ok('끄면 판을 적어 둔다', (await s.stop()) === 0 && existsSync(join(env.SAVE_DIR, 'rooms.json')) && !c.last('bye'));
      s = await on(env); const h = await s.health(); ok('다시 켜면 하던 판이 있다', h.playing === 1 && !existsSync(join(env.SAVE_DIR, 'rooms.json')));
      const d = await enter(s.port, { t: 'join', code, key }, opt), more = await d.wait('full'); ok('다시 켠 뒤에도 같은 캐릭터로 이어 한다', !!more && more.heroId === was.heroId && more.view.time >= t);
      const e = await enter(s.port, { t: 'join', code, key: 'x'.repeat(24) }, opt); ok('열쇠가 틀리면 못 돌아온다', !e.last('room') && !!e.last('bye'));
      await s.stop();
    };
    const plain = async () => {
      const s = await on({ STOP_SECONDS: '1' }), a = await enter(s.port, { t: 'new' }); a.say({ t: 'rule', fill: true }); a.say({ t: 'start' }); await a.wait('full');
      const code = await s.stop(); await a.wait('bye'); ok('적어 둘 곳이 없으면 알리고 끈다', code === 0 && !!a.last('no')?.text.includes('꺼집니다') && !!a.last('bye'), `끝난 번호 ${code}, 들은 말 ${a.heard.map(m => m.t).filter(t => t !== 'd').join(' ')}, 닫힘 ${a.closed}, ${s.text.slice(-300)}`);
    };
    await Promise.all([inside(), outside(), again(), plain()]);
  } catch (e) { wrong.push(e.stack); } finally {
    for (const s of servers) if (s.code === null) s.child.kill('SIGKILL');
    await until(() => servers.every(s => s.code !== null || s.child.signalCode), 3000);
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
  return wrong;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) { const wrong = await smoke(console.log); if (wrong.length) { console.error('\n틀린 것:\n' + wrong.join('\n')); process.exitCode = 1; } else console.log('\n모두 됩니다'); }
