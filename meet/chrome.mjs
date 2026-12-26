// 이 컴퓨터의 크롬(또는 엣지)을 빈 프로필로 띄워 부린다. 도구를 더 설치하지 않으려고 개발자 도구의 길을 바로 쓴다.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';

const PLACES = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'];
export const nap = ms => new Promise(ok => setTimeout(ok, ms));
export async function chrome(flags = []) {
  const where = PLACES.find(p => p && existsSync(p));
  if (!where) throw new Error('크롬을 찾지 못했습니다. CHROME에 자리를 적어 주세요');
  const dir = mkdtempSync(join(tmpdir(), 'game-chrome-')), file = join(dir, 'DevToolsActivePort');
  const child = spawn(where, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--disable-sync', '--disable-component-update', '--disable-background-networking', '--mute-audio', '--window-size=1280,720', ...(process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11'] : []), ...flags, 'about:blank'], { stdio: 'ignore' });
  while (!existsSync(file) || readFileSync(file, 'utf8').split('\n').length < 2) await nap(50);
  const [port, path] = readFileSync(file, 'utf8').split('\n'), socket = new WebSocket(`ws://127.0.0.1:${port}${path.trim()}`, { maxPayload: 2 ** 28 }), wait = new Map(), ears = new Map(); let id = 0;
  await new Promise((ok, no) => { socket.on('open', ok); socket.on('error', no); });
  socket.on('message', d => { const m = JSON.parse(d); if (m.method) ears.get(m.sessionId)?.(m); wait.get(m.id)?.(m); wait.delete(m.id); });
  const ask = (method, params = {}, sessionId) => new Promise((ok, no) => { wait.set(++id, m => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result))); socket.send(JSON.stringify({ id, method, params, sessionId })); });
  return {
    /** 새 탭. first는 화면보다 먼저 도는 글 */
    async page(url, first) {
      const { targetId } = await ask('Target.createTarget', { url: 'about:blank' }), { sessionId } = await ask('Target.attachToTarget', { targetId, flatten: true });
      // 화면이 남긴 말과 잘못을 때와 함께 모은다. 새로 고쳐도 이어진다.
      const log = [], t0 = Date.now(), note = text => { log.push(`${((Date.now() - t0) / 1000).toFixed(2)}초 ${text}`); if (log.length > 400) log.shift(); };
      ears.set(sessionId, ({ method, params: p }) => {
        if (method === 'Runtime.consoleAPICalled') note(p.args.map(a => a.value ?? a.description ?? '').join(' '));
        else if (method === 'Runtime.exceptionThrown') note(`잘못: ${p.exceptionDetails.exception?.description ?? p.exceptionDetails.text}`);
        else if (method === 'Page.frameNavigated' && !p.frame.parentId) note(`화면을 열었다 ${p.frame.url}`);
      });
      await ask('Page.enable', {}, sessionId); await ask('Runtime.enable', {}, sessionId); if (first) await ask('Page.addScriptToEvaluateOnNewDocument', { source: first }, sessionId);
      await ask('Page.navigate', { url }, sessionId);
      const run = async code => { const r = await ask('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text); return r.result.value; };
      /** 참이 될 때까지 기다린다. 화면이 바뀌는 중의 잘못은 넘긴다. */
      const until = async (code, ms = 30_000) => { for (const end = Date.now() + ms; Date.now() < end; await nap(100)) { const v = await run(`return ${code}`).catch(() => null); if (v) return v; } return null; };
      return { run, until, log, note, /** 화면만 이 배수로 느리게 한다. 컴퓨터를 바쁘게 하지 않고 느린 컴퓨터를 흉내 낸다. */ slow: rate => ask('Emulation.setCPUThrottlingRate', { rate }, sessionId), front: () => ask('Target.activateTarget', { targetId }), reload: () => ask('Page.reload', {}, sessionId), dialog: accept => ask('Page.handleJavaScriptDialog', { accept }, sessionId).catch(() => {}), close: () => ask('Target.closeTarget', { targetId }), picture: async () => Buffer.from((await ask('Page.captureScreenshot', { format: 'jpeg', quality: 60 }, sessionId)).data, 'base64') };
    },
    async close() { await Promise.race([ask('Browser.close').catch(() => {}), nap(2000)]); child.kill(); await nap(500); try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* 아직 쥐고 있으면 임시 폴더에 남는다. */ } },
  };
}
