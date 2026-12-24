// 서버가 한 판에 쓰는 CPU: node server/cost.mjs [몇 분부터] [초]
import { load } from './bundle.mjs';
const [from = 28, seconds = 120] = process.argv.slice(2).map(Number);
(await load('server/cost.ts')).run(from, seconds, () => { const c = process.threadCpuUsage(); return (c.user + c.system) / 1000; }, t => console.log(t));
