// 따로 띄운 브라우저 둘로 서버 없이 판을 해 본다: npm run check:p2p -- [versus|coop]
// 방에 들어가는 것만 여러 번: npm run check:p2p -- join [번=30] [화면을 느리게 하는 배수=1] [바로 가는 길의 소식이 방장에게 늦게 닿는 ms=0]
// 들어가지 못했을 때 손님에게 까닭과 다시 해 보기가 보이는지: npm run check:p2p -- fail
// 틀린 것이 있으면 그때 두 화면에 있던 것과 길에서 있었던 일을 적고, 그림과 함께 임시 폴더에 남긴다.
// 이 컴퓨터 안에서만 돈다. 화면을 임시 폴더에 묶고, 만남 서버도 빈 번호에 켠다.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { build } from 'vite';
import { ROOT } from '../server/bundle.mjs';
import { chrome, nap } from './chrome.mjs';
import { open } from './local.mjs';

const only = process.argv[2], modes = only ? [only] : ['versus', 'coop'], left = [], shots = process.env.SHOTS, wrong = [];
const home = mkdtempSync(join(tmpdir(), 'game-p2p-')), meet = await open(0);
// 공개판과 같게 묶되, 판을 들여다볼 수 있게(window.__game) 개발용 표시만 켠다.
process.env.VITE_MEET_URL = `ws://127.0.0.1:${meet.port}`; process.env.NODE_ENV = 'development';
await build({ root: ROOT, mode: 'production', logLevel: 'error', build: { outDir: home, emptyOutDir: false, minify: false } });
const KIND = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const web = createServer((req, res) => { const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)), file = join(home, path.endsWith('\\') || path.endsWith('/') ? 'index.html' : path); try { const body = readFileSync(file); res.writeHead(200, { 'content-type': KIND[extname(file)] ?? 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); } });
await new Promise(ok => web.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${web.address().port}/`;

/** 화면 안에서 길에 있었던 일을 적는다. 판의 말은 너무 많아 빼고, 이어지고 끊기는 일만 적는다. */
const WATCH = `{
  const note = (...a) => console.debug('길:', ...a), kind = d => { try { const m = JSON.parse(d); return m.t === 'sign' ? 'sign ' + (m.d.sdp?.type ?? 'ice') : m.t + (m.why ? ' ' + m.why : ''); } catch { return ''; } }, tell = (way, d) => { const k = kind(d); if (k && k !== 'say') note(way, k); };
  const Socket = WebSocket, Pc = window.RTCPeerConnection;
  window.WebSocket = class extends Socket { constructor(...a) { super(...a); note('만남 서버에 거는 중'); this.addEventListener('open', () => note('만남 서버와 이어짐')); this.addEventListener('close', e => note('만남 서버와 끊김', e.code)); this.addEventListener('message', e => tell('만남 서버에서 받음', e.data)); } send(d) { tell('만남 서버로 보냄', d); super.send(d); } };
  const channel = c => { for (const t of ['open', 'close', 'error']) c.addEventListener(t, () => note('바로 가는 길', t)); return c; };
  if (Pc) window.RTCPeerConnection = class extends Pc { constructor(...a) { super(...a); this.addEventListener('connectionstatechange', () => note('바로 잇기', this.connectionState)); this.addEventListener('datachannel', e => { note('바로 가는 길을 받음'); channel(e.channel); slowly(e.channel); }); } createDataChannel(...a) { return channel(super.createDataChannel(...a)); } close() { note('바로 잇기를 닫음'); super.close(); } };
  // 바로 가는 길이 만남 서버보다 느린 집을 흉내 낸다. 그 길로 오는 것은 순서대로 모두 늦게 닿는다.
  const wait = window.__slowly, slowly = c => { if (wait) for (const t of ['open', 'message']) Object.defineProperty(c, 'on' + t, { set: f => c.addEventListener(t, e => setTimeout(() => c['off' + t] || f?.(e), wait)) }); };
  let last = performance.now(); setInterval(() => { const now = performance.now(); if (now - last > 700 && !document.hidden) note('화면이 멈칫함', Math.round(now - last) + 'ms'); last = now; }, 100);
}`;
/** 지금 화면에 보이는 것 */
const SEEN = `const q = s => document.querySelector(s), b = q('.net-sheet') ?? q('.net-strip:not([hidden])') ?? q('.opening'); return JSON.stringify({ 방: q('.code')?.textContent ?? null, 알림: q('.say')?.textContent ?? null, 자리: [...document.querySelectorAll('.seats li')].map(x => x.innerText.replace(/\\s+/g, ' ')), 단추: [...(b?.querySelectorAll('button') ?? [])].map(x => x.innerText.split('\\n')[0] + (x.disabled ? '(꺼짐)' : '')), 적은방이름: q('input[name=code]')?.value ?? null, 판: window.__game?.net?.view.time ?? null });`;
/** 틀린 그때의 두 화면을 남긴다. */
async function keep(mode, what, pages, code) {
  const dir = left[0] ??= mkdtempSync(join(tmpdir(), 'game-p2p-wrong-')), n = left.push(what) - 1, out = [`${mode}: ${what}`, `만남 서버의 방 ${code}: ${JSON.stringify([...(meet.rooms.get(code)?.seats ?? [])].map(s => s.note.who))}`];
  for (const [who, p] of pages) {
    out.push(`[${who}] ${await p.run(SEEN).catch(e => `화면을 읽지 못함: ${e.message}`)}`, ...p.log.slice(-60).map(t => `  ${t}`));
    const shot = await Promise.race([p.picture().catch(() => null), nap(5000)]); if (shot) writeFileSync(join(dir, `${n}-${mode}-${who}.jpg`), shot);
  }
  writeFileSync(join(dir, `${n}-${mode}.txt`), out.join('\n')); console.log(out.join('\n'));
}
/** 두 브라우저를 새로 띄워 한 방에 들어간다. */
async function meetUp(mode, say, slow = 1, late = 0) {
  const both = await Promise.all([chrome(), chrome()]), [a, b] = both, close = () => Promise.all(both.map(x => x.close()));
  try {
    // 손님의 창은 far를 켜면 바로 이어지지 못하는 집이 된다.
    const far = `if (sessionStorage.getItem('far')) window.RTCPeerConnection = undefined;`;
    const [h, g] = await Promise.all([a.page(url, `window.__slowly = ${late};` + WATCH), b.page(url, WATCH + far)]), press = async (p, what) => { if (!await p.run(`const b = document.querySelector('[data-do=${what}]'); if (!b || b.disabled) return false; b.click(); return true;`)) throw new Error(`누를 단추가 없다: ${what}`); };
    const room = { a, b, h, g, press, code: null, close };
    room.say = async (what, good, more) => { say(what, good, more); if (!good) await keep(mode, what, [['방장', h], ['손님', g]], room.code); return good; };
    if (slow > 1) await Promise.all([h.slow(slow), g.slow(slow)]);
    const enter = (p, name) => p.until(`(() => { const b = [...document.querySelectorAll('.opening button')].find(b => b.textContent.includes('함께 하기')); if (!b) return false; b.click(); const n = document.querySelector('input[name=name]'); if (n) n.value = '${name}'; return !!n; })()`);
    await Promise.all([enter(h, '방장'), enter(g, '손님')]);
    await press(h, 'new'); const code = room.code = await h.until(`document.querySelector('.code')?.textContent`); room.in = await room.say('방을 연다', !!code);
    if (!room.in) return room;
    room.enter = async () => {
      await g.run(`document.querySelector('input[name=code]').value = '${code}'`); await press(g, 'join');
      // 들어왔거나, 안 된다는 말이 떴거나. 안 된다는 말이 뜨면 더 기다리지 않는다.
      const t = Date.now(), end = await g.until(`document.querySelector('.code')?.textContent === '${code}' ? 'in' : !document.querySelector('[data-do=join]')?.disabled && document.querySelector('.say')?.textContent`);
      return room.say('손님이 들어온다', end === 'in', `${((Date.now() - t) / 1000).toFixed(1)}초${end && end !== 'in' ? `, ${end}` : ''}`);
    };
    room.in = await room.enter();
    return room;
  } catch (e) { await close(); throw e; }
}
/** 들어가는 것만 거듭한다. 같은 방에서 손님이 나갔다가 다시 들어온다. */
async function joins(times, slow, late) {
  let good = 0, i = 1;
  const say = (what, ok, more = '') => { if (!ok) wrong.push(`${i}번째: ${what}`); if (!ok || i === 1) console.log(`${i}번째 ${ok ? '됨  ' : '틀림'} ${what} (${more})`); };
  const room = await meetUp('join', say, slow, late), { g, press, code } = room; if (room.in) good++;
  try {
    for (i = 2; i <= times; i++) {
      if (await g.run(`return !!document.querySelector('.code')`)) await press(g, 'quit');
      if (!await g.until(`document.querySelector('[data-do=join]') && !document.querySelector('[data-do=join]').disabled`)) throw new Error('나간 뒤 첫 화면으로 돌아오지 않는다');
      g.note(`${i}번째 들어가기`); room.h.note(`${i}번째 들어가기`);
      if (await room.enter()) good++;
    }
  } catch (e) { say('도는 중에 잘못됨', false, e.stack); }
  await room.close(); console.log(`${times}번 가운데 ${good}번 들어왔다`);
}
/** 일부러 들어가지 못하게 하고 손님의 화면을 본다. */
async function fails() {
  const log = (what, good, more = '') => { console.log(`${good ? '됨  ' : '틀림'} ${what}${more && ` (${more})`}`); if (!good) wrong.push(what); };
  const { g, press, code, say, close, in: came } = await meetUp('fail', log);
  try {
    if (!came) return;
    const door = `document.querySelector('[data-do=join]') && !document.querySelector('[data-do=join]').disabled`;
    const out = async () => { await press(g, 'quit'); await g.until(door); };
    /** 이 이름으로 들어가 본다. 까닭이 뜨고, 이 글이 적힌 단추를 누를 수 있어야 한다. */
    const refused = async (what, name, why, button) => {
      await g.run(`document.querySelector('input[name=code]').value = '${name}'`); await press(g, 'join');
      const seen = await g.until(`${door} && document.querySelector('.say').textContent && [document.querySelector('.say').textContent, document.querySelector('[data-do=join]').textContent, document.querySelector('input[name=code]').value]`);
      await say(what, !!seen && seen[0].includes(why) && seen[1] === button && seen[2] === name, seen?.join(' | ') ?? '아무 말도 없다');
      if (shots) writeFileSync(join(shots, `fail-${why.slice(0, 4).trim()}.jpg`), await g.picture());
    };
    await out(); await refused('없는 방이라고 알린다', code === 'ZZZZZ' ? 'YYYYY' : 'ZZZZZ', '그런 방이 없습니다', '들어가기');
    await g.run(`const P = RTCPeerConnection; window.RTCPeerConnection = class extends P { createDataChannel(...a) { const c = super.createDataChannel(...a); c.addEventListener('open', () => { window.RTCPeerConnection = P; c.close(); }); return c; } };`);
    await refused('방장과 이어지지 못했다고 알린다', code, '방은 찾았는데', '다시 해 보기');
    await press(g, 'join'); await say('다시 해 보기를 누르면 들어간다', !!(await g.until(`document.querySelector('.code')?.textContent === '${code}'`)));
    await out(); meet.close();
    await refused('만남 서버에 닿지 못했다고 알린다', code, '만남 서버에', '다시 해 보기');
  } catch (e) { await say('도는 중에 잘못됨', false, e.stack); } finally { await close(); }
}
async function match(mode) {
  const log = (what, good, more = '') => { console.log(`${mode} ${good ? '됨  ' : '틀림'} ${what}${more && ` (${more})`}`); if (!good) wrong.push(`${mode}: ${what}`); };
  const room = await meetUp(mode, log).catch(e => { log('도는 중에 잘못됨', false, e.stack); return null; });
  if (!room?.in) return room?.close(); // 들어오지 못했으면 뒤의 것은 볼 수 없다.
  const { a, h, g, press, code, say: tell } = room, say = (...x) => { const p = tell(...x); if (!x[1]) late.push(p); }, late = [];
  try {
    await h.run(`document.querySelector('[data-do=mode][data-v=${mode}]').click()`); await nap(300);
    if (shots) for (const [n, p] of [['host', h], ['guest', g]]) writeFileSync(join(shots, `${mode}-room-${n}.jpg`), await p.picture());
    await press(g, 'ready'); await h.until(`!document.querySelector('[data-do=start]').disabled`); await press(h, 'start');
    const time = p => p.run('return window.__game?.net?.view.time ?? -1'), playing = p => p.until('window.__game?.net?.view.time > 0', 60_000);
    say('둘 다 판에 들어간다', !!(await playing(h)) && !!(await playing(g)));
    const sides = await Promise.all([h, g].map(p => p.run('const n = __game.net; return n.view.units.find(u => u.id === n.heroId).civId'))); say(mode === 'coop' ? '같은 문명이다' : '다른 문명이다', (sides[0] === sides[1]) === (mode === 'coop'));
    /** 손님이 걸으면 방장의 판에서도 움직인다. 함께 하기에서는 방장 화면에서, 겨루기에서는 손님이 되돌려받은 자리로 본다. */
    const walk = async () => { const at = () => g.run('const n = __game.net, p = n.view.units.find(u => u.id === n.heroId).pos; return [p.x, p.z]'), from = await at(); let far = 0; for (const [x, z] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { await g.run(`const n = __game.net, t0 = performance.now(); while (performance.now() - t0 < 700) { n.hold({ dir: { x: ${x}, z: ${z} }, sprint: false, work: false, attack: false, block: false, aiming: false, aim: { x: 0, z: 0 }, pitch: 0 }); n.tick(); await new Promise(r => setTimeout(r, 50)); }`); const p = await at(); far = Math.max(far, Math.hypot(p[0] - from[0], p[1] - from[1])); } return far; };
    const far1 = await walk(); say('손님의 걸음이 방장의 판에 닿는다', far1 > 0.5, `${far1.toFixed(1)}m`);
    const flows = async (what, p = g) => { const x = await time(p); await nap(3000); const d = (await time(p)) - x; say(what, d > 2.4, `3초에 ${d.toFixed(1)}초`); };
    await flows('판이 제 빠르기로 흐른다');
    const heard = () => meet.rooms.get(code)?.heard ?? 0, n0 = heard(); await nap(2000); say('바로 이어져 만남 서버를 쓰지 않는다', heard() === n0, `${heard() - n0}마디`);
    const cover = await a.page('about:blank'); await cover.front(); await flows(`방장의 창이 뒤로 가도 흐른다 (가려짐 ${await h.run('return document.hidden')})`); await cover.close(); await h.front();
    const back = async (what, p) => { const t = await time(p); await Promise.all([p.reload(), nap(200).then(() => p.dialog(true))]); await nap(1200); const ok = !!(await playing(h)) && !!(await playing(g)); await nap(2500); const now = await Promise.all([time(h), time(g)]); say(what, ok && Math.min(...now) > t - 6 && Math.abs(now[0] - now[1]) < 1.5, `${t.toFixed(1)}초 → ${now.map(x => x.toFixed(1))}`); };
    await nap(3000); await back('손님이 새로 고쳐도 제자리로 온다', g); await back('방장이 새로 고쳐도 둘 다 이어 간다', h);
    await g.run(`sessionStorage.setItem('far', '1')`); await back('바로 잇지 못하는 집은 만남 서버를 거친다', g); const far2 = await walk(); say('거쳐 가는 길로도 걷는다', far2 > 0.5, `${far2.toFixed(1)}m`); const n1 = heard(); await flows('거쳐 가도 제 빠르기로 흐른다'); console.log(`${mode}      거쳐 가는 동안 만남 서버가 받은 말: 초마다 ${((heard() - n1) / 3).toFixed(0)}마디`);
    // 판의 끝까지: 적어 둔 판의 시계를 끝나기 조금 전으로 돌리거나(기본), 진짜로 끝까지 온 판을 준다(END=폴더).
    const last = process.env.END && readFileSync(join(process.env.END, `end-${mode}.json`), 'utf8');
    await nap(5500); await h.run(`const s = JSON.parse(sessionStorage.getItem('ember-net-room')), r = s.rooms[0], last = ${last || 'null'}; if (last) { r.state = last.state; last.seats.forEach((x, i) => { r.seats[i].owner = x.owner; r.seats[i].faction = x.faction; }); } else r.state.time = 75 * 60 - 12; const text = JSON.stringify(s); addEventListener('pagehide', () => sessionStorage.setItem('ember-net-room', text));`);
    await g.run(`sessionStorage.removeItem('far')`); await Promise.all([h.reload(), nap(200).then(() => h.dialog(true))]); await nap(1000);
    const end = await Promise.all([h, g].map(p => p.until('typeof window.__game?.net?.view.winner === "number"', 90_000).then(async () => p.run('return window.__game.net.view.winner')))); await nap(1500);
    say('판이 끝까지 가고 둘이 같은 끝을 본다', typeof end[0] === 'number' && end[0] === end[1], `이긴 문명 ${end}`);
    if (shots) for (const [n, p] of [['host', h], ['guest', g]]) { await p.front(); writeFileSync(join(shots, `${mode}-end-${n}.jpg`), await p.picture()); }
    // 끝난 뒤 둘 다 다시 하기를 누르면 같은 방으로 돌아온다.
    await Promise.all([h.reload(), g.reload()]); say('같은 방에서 다시 고른다', !!(await h.until(`document.querySelector('.code')?.textContent === '${code}'`)) && !!(await g.until(`document.querySelectorAll('.seats li:not(.free)').length === 2`)));
    await press(h, 'quit'); say('방장이 나가면 손님에게 알린다', !!(await g.until(`document.querySelector('.say')?.textContent.includes('방장이 나가')`)));
  } catch (e) { say('도는 중에 잘못됨', false, e.stack); }
  await Promise.all(late); await room.close();
}
if (only === 'fail') await fails(); else if (only === 'join') await joins(...[30, 1, 0].map((n, i) => Number(process.argv[3 + i] ?? n))); else await Promise.all(modes.map(match));
web.close(); meet.close(); rmSync(home, { recursive: true, force: true });
if (left.length) console.log(`틀린 때의 화면: ${left[0]}`);
console.log(wrong.length ? `틀린 것 ${wrong.length}개` : '모두 됩니다'); process.exit(wrong.length ? 1 : 0);
