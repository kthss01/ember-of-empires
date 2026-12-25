// 서버 코드(타입스크립트)를 한 파일로 묶어 돌려준다. 게임을 묶는 vite를 그대로 써서 도구를 더하지 않는다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'vite';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/** stamp를 주면 판 도장을 새긴다. 개발 때는 새기지 않아 서로 다른 판도 붙는다. */
export async function bundle(entry, stamp = '') {
  const made = await build({ root: ROOT, configFile: false, logLevel: 'error', define: { 'import.meta.env.VITE_STAMP': JSON.stringify(stamp) }, build: { ssr: join(ROOT, entry), write: false, minify: false, target: 'esnext' } });
  return (Array.isArray(made) ? made[0] : made).output[0].code;
}
export async function load(entry) {
  const code = await bundle(entry), out = join(ROOT, 'node_modules', '.server', `${entry.replace(/\W+/g, '-')}-${process.pid}.mjs`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, code);
  return import(pathToFileURL(out).href);
}
