// 두 놀이를 60분씩 빨리 돌려 서버와 화면이 같은지 본다. 6~8분 걸린다: npm run check:net [분]
import { spawn } from 'node:child_process';
const minutes = process.argv[2] ?? '60', runs = [['versus', '5', '120', '2'], ['coop', '9', '250', '3']].map(([mode, seed, rtt, loss]) => new Promise(done => spawn(process.execPath, ['server/soak.mjs', minutes, seed, rtt, loss, mode], { stdio: 'inherit' }).on('close', done)));
process.exit(Math.max(...(await Promise.all(runs))));
