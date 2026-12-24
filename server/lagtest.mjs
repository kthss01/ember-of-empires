// 느리고 끊기는 길에서 재기: node server/lagtest.mjs smooth 3 / node server/lagtest.mjs duel 120 blade1
import { load } from './bundle.mjs';
const [what = 'smooth', ...args] = process.argv.slice(2);
await (await load('server/lagtest.ts')).run(what, args, t => console.log(t));
