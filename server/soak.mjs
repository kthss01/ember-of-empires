// 60분을 빨리 돌려 서버와 화면이 같은지 본다: node server/soak.mjs [분] [씨앗] [왕복 ms] [빠짐 %]
import { load } from './bundle.mjs';
const [minutes = 60, seed = 5, rtt = 120, loss = 2] = process.argv.slice(2).map(Number), at = performance.now();
console.log((await load('server/soak.ts')).soak(minutes, { rtt, loss: loss / 100, jitter: rtt / 10 }, seed), `${((performance.now() - at) / 1000).toFixed(0)}초 걸림`);
