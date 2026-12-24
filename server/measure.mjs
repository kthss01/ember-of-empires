// 진짜 판의 상태와 보내는 양을 잰다: node server/measure.mjs [씨앗] [문명 수] [분]
import { constants, createDeflateRaw, gzipSync } from 'node:zlib';
import { load } from './bundle.mjs';

const [seed = 3, civs = 4, minutes = 60] = process.argv.slice(2).map(Number);
const R = await load('server/measure.ts');
/** 웹소켓의 압축(permessage-deflate)처럼 앞에 보낸 것을 기억하며 줄인다. */
function squeezer() {
  const z = createDeflateRaw({ level: 1, memLevel: 7, flush: constants.Z_SYNC_FLUSH });
  let n = 0; z.on('data', c => { n += c.length; });
  return text => new Promise(ok => { n = 0; z.write(text); z.flush(constants.Z_SYNC_FLUSH, () => ok(Math.max(0, n - 4))); });
}
await R.measure({ seed, civs, minutes, squeezer, gzip: t => gzipSync(t).length, now: () => { const c = process.threadCpuUsage(); return (c.user + c.system) / 1000; }, log: t => console.log(t) });
process.exit(0);
