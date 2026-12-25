// 서버를 어디서든 돌아가는 꾸러미로 묶는다: npm run build:server → dist-server/
// 이 폴더와 Node만 있으면 `node main.mjs`로 켜진다. Docker 그림도 이 폴더를 담는다.
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundle, ROOT } from './bundle.mjs';
import { stamp } from './stamp.mjs';

const out = process.argv[2] ?? join(ROOT, 'dist-server'), mark = stamp();
const rules = await bundle('server/lobby.ts', mark);
if (!process.argv[2]) rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'node_modules'), { recursive: true });
writeFileSync(join(out, 'rules.mjs'), rules);
writeFileSync(join(out, 'package.json'), '{ "private": true, "type": "module" }\n');
cpSync(join(ROOT, 'server', 'main.mjs'), join(out, 'main.mjs'));
cpSync(dirname(fileURLToPath(import.meta.resolve('ws/package.json'))), join(out, 'node_modules', 'ws'), { recursive: true });
console.log(`서버를 ${out} 에 묶었습니다. 판 도장 ${mark}`);
