// 따로 띄운 브라우저 둘로 서버 없이 판을 해 본다: npm run check:p2p -- [versus|coop]
// 이 컴퓨터 안에서만 돈다. 화면을 임시 폴더에 묶고, 만남 서버도 빈 번호에 켠다.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { build } from 'vite';
import { ROOT } from '../server/bundle.mjs';
import { chrome, nap } from './chrome.mjs';
import { open } from './local.mjs';

const only = process.argv[2], modes = only ? [only] : ['versus', 'coop'], shots = process.env.SHOTS, wrong = [];
const home = mkdtempSync(join(tmpdir(), 'game-p2p-')), meet = await open(0);
// 공개판과 같게 묶되, 판을 들여다볼 수 있게(window.__game) 개발용 표시만 켠다.
process.env.VITE_MEET_URL = `ws://127.0.0.1:${meet.port}`; process.env.NODE_ENV = 'development';
await build({ root: ROOT, mode: 'production', logLevel: 'error', build: { outDir: home, emptyOutDir: false, minify: false } });
const KIND = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const web = createServer((req, res) => { const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)), file = join(home, path.endsWith('\\') || path.endsWith('/') ? 'index.html' : path); try { const body = readFileSync(file); res.writeHead(200, { 'content-type': KIND[extname(file)] ?? 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); } });
await new Promise(ok => web.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${web.address().port}/`;

async function match(mode) {
  const say = (what, good, more = '') => { console.log(`${mode} ${good ? '됨  ' : '틀림'} ${what}${more && ` (${more})`}`); if (!good) wrong.push(`${mode}: ${what}`); };
  const [a, b] = await Promise.all([chrome(), chrome()]);
  try {
    // 손님의 창은 window.__far를 켜면 바로 이어지지 못하는 집이 된다.
    const far = `if (sessionStorage.getItem('far')) window.RTCPeerConnection = undefined;`;
    const [h, g] = await Promise.all([a.page(url), b.page(url, far)]), press = (p, what) => p.run(`document.querySelector('[data-do=${what}]').click()`);
    const enter = (p, name) => p.until(`(() => { const b = [...document.querySelectorAll('.opening button')].find(b => b.textContent.includes('함께 하기')); if (!b) return false; b.click(); const n = document.querySelector('input[name=name]'); if (n) n.value = '${name}'; return !!n; })()`);
    await Promise.all([enter(h, '방장'), enter(g, '손님')]);
    await press(h, 'new'); const code = await h.until(`document.querySelector('.code')?.textContent`); say('방을 연다', !!code);
    await g.run(`document.querySelector('input[name=code]').value = '${code}'`); await press(g, 'join'); say('손님이 들어온다', !!(await g.until(`document.querySelector('.code')?.textContent === '${code}'`)));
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
  await Promise.all([a.close(), b.close()]);
}
await Promise.all(modes.map(match));
web.close(); meet.close(); rmSync(home, { recursive: true, force: true });
console.log(wrong.length ? `틀린 것 ${wrong.length}개` : '모두 됩니다'); process.exit(wrong.length ? 1 : 0);
