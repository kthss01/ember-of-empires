import { bake } from './bake';

// 소리를 굽는 배경 작업자. 게임 화면이 도는 곳과 따로 돌아 굽는 동안에도 화면이 끊기지 않는다.
const port = self as unknown as { postMessage(m: unknown, move: Transferable[]): void; onmessage: ((e: MessageEvent<string[]>) => void) | null };
let queue: string[] = [], busy = false;

port.onmessage = e => { queue = e.data; if (!busy) { busy = true; next(); } }; // 새 일을 받으면 남은 일은 버린다.
function next(): void {
  const start = performance.now(), items: { id: string; waves: Float32Array[] }[] = [];
  while (queue.length && performance.now() - start < 60) { const id = queue.shift()!; items.push({ id, waves: bake(id) }); }
  busy = queue.length > 0;
  port.postMessage({ items, left: queue.length }, items.flatMap(i => i.waves.map(w => w.buffer as ArrayBuffer)));
  if (busy) setTimeout(next, 0);
}
