// 진짜 서버에 손님을 붙여 힘을 잰다: npm run load:server -- [몇 분째 판] [초] [방 수들...]
// 한 방에 네 사람이 걷고 싸운다. CPU와 메모리는 서버 것만, 주고받는 양은 압축한 뒤의 것을 잰다.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { load, ROOT } from './bundle.mjs';
import { guest, start } from './smoke.mjs';
import { stamp } from './stamp.mjs';

const [minutes = 30, seconds = 12, ...counts] = process.argv.slice(2).map(Number);
const { PROTOCOL: v, roomAt } = await load('server/load.ts');
// 판을 거기까지 돌리는 데 오래 걸리므로, 규칙이 그대로면 지난번 것을 다시 쓴다.
const kept = join(ROOT, 'node_modules', '.server', `room-${minutes}-${stamp()}.json`);
if (!existsSync(kept)) { mkdirSync(dirname(kept), { recursive: true }); writeFileSync(kept, JSON.stringify(roomAt(minutes))); }
const room = readFileSync(kept, 'utf8'), nap = ms => new Promise(ok => setTimeout(ok, ms));
console.log(`${minutes}분째 판(사람과 짐승 ${JSON.parse(room).state.units.length}, 건물 ${JSON.parse(room).state.buildings.length}), ${seconds}초씩`);
for (const n of counts.length ? counts : [1, 3, 6]) {
  const dir = mkdtempSync(join(tmpdir(), 'game-load-'));
  writeFileSync(join(dir, 'rooms.json'), JSON.stringify({ stamp: '', v, at: Date.now(), rooms: Array.from({ length: n }, (_, i) => ({ ...JSON.parse(room), code: `R${i}` })) }));
  const s = await start(dirname(fileURLToPath(import.meta.url)), { SAVE_DIR: dir, MAX_ROOMS: String(n) });
  const use = () => new Promise(ok => { s.child.once('message', ok); s.child.send('usage'); });
  const all = Array.from({ length: n * 4 }, () => guest(s.port)); await Promise.all(all.map(g => g.ready));
  all.forEach((g, i) => g.say({ t: 'join', v, name: '손님', code: `R${Math.floor(i / 4)}`, key: `k${i % 4}` }));
  await Promise.all(all.map(g => g.wait('full')));
  let t = 0; const turn = setInterval(() => { t++; all.forEach((g, i) => { const a = t / 40 + i; g.heard.length = 0; g.say({ t: 'f', n: t, i: [Math.sin(a), Math.cos(a), t % 30 < 3 ? 5 : 1, Math.sin(a), Math.cos(a), 0], s: 6 }); }); }, 50);
  await nap(3000);
  const wire = k => all.reduce((sum, g) => sum + g.socket._socket[k], 0);
  const a = await use(), from = performance.now(), got = wire('bytesRead'), sent = wire('bytesWritten');
  await nap(seconds * 1000);
  const b = await use(), span = performance.now() - from, down = (wire('bytesRead') - got) / span, up = (wire('bytesWritten') - sent) / span, cpu = (b.cpu.user + b.cpu.system - a.cpu.user - a.cpu.system) / span / 10;
  console.log(`방 ${n} (사람 ${n * 4}): CPU 코어 하나의 ${cpu.toFixed(0)}% (방마다 ${(cpu / n).toFixed(1)}%), 메모리 ${(b.rss / 2 ** 20).toFixed(0)}MB, 가장 긴 틱 ${b.longest.toFixed(0)}ms, 놓친 틱 ${b.skipped}, 내보냄 ${down.toFixed(1)}KB/s (한 사람 ${(down / n / 4).toFixed(2)}), 받음 ${up.toFixed(1)}KB/s, 이어진 사람 ${all.filter(g => g.socket.readyState === 1).length}`);
  clearInterval(turn); all.forEach(g => g.socket.terminate()); s.child.kill('SIGKILL'); await nap(300); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
process.exit(0);
