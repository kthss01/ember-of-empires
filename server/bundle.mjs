// 서버 코드(타입스크립트)를 한 파일로 묶어 돌려준다. 게임을 묶는 vite를 그대로 써서 도구를 더하지 않는다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export async function load(entry) {
  const made = await build({ root: ROOT, configFile: false, logLevel: 'error', build: { ssr: join(ROOT, entry), write: false, minify: false, target: 'esnext' } });
  const out = join(ROOT, 'node_modules', '.server', `${entry.replace(/\W+/g, '-')}-${process.pid}.mjs`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, (Array.isArray(made) ? made[0] : made).output[0].code);
  return import(pathToFileURL(out).href);
}
