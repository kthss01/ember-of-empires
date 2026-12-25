// 게임의 판 도장. 규칙(src/sim)과 주고받는 모양(src/net)이 한 글자라도 다르면 달라진다.
// 공개 화면과 서버를 따로 올리므로, 서로 다른 판이 붙어 어긋나는 것을 이것으로 알아챈다.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
/** 화면만의 일이라 달라도 되는 파일 */
const FREE = new Set(['online.ts', 'address.ts', 'socket.ts', 'link.ts']);
export function stamp() {
  const hash = createHash('sha256');
  for (const dir of ['src/sim', 'src/net']) for (const f of readdirSync(join(ROOT, dir)).filter(f => f.endsWith('.ts') && !f.endsWith('.test.ts') && !FREE.has(f)).sort()) hash.update(`${dir}/${f}\n`).update(readFileSync(join(ROOT, dir, f), 'utf8').replaceAll('\r', ''));
  return hash.digest('hex').slice(0, 12);
}
