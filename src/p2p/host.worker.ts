import { RoomHost, type ToRoom } from './room-host';

// 방장의 창에서 화면과 따로 도는 일꾼. 화면이 무거워지거나 창이 뒤로 가도 판은 제 빠르기로 흐른다.
const pick = (n: number): number => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const key = (): string => [...crypto.getRandomValues(new Uint8Array(18))].map(b => b.toString(16).padStart(2, '0')).join('');
const room = new RoomHost(m => postMessage(m), { now: () => performance.now(), date: () => Date.now(), pick, key });
addEventListener('message', e => { const m = e.data as ToRoom | { k: 'cost' }; if (m.k === 'cost') postMessage({ k: 'cost', ...room.cost }); else room.hear(m); });
const loop = (): void => { setTimeout(loop, room.run()); };
loop();
