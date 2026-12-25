import { lookup } from '../src/sim/lookup';
import { thinkBot } from '../src/sim/bot';
import { TICK } from '../src/sim/config';
import { step } from '../src/sim/step';
import type { FactionId } from '../src/sim/types';
import type { Bad } from '../src/net/link';
import type { ModeId } from '../src/net/modes';
import type { View } from '../src/net/view';
import type { Read } from '../src/net/guard';
import { Room } from './room';
import { alike, borrowed, Trial } from './trial';

export interface Soak { minutes: number; matches: number; ended: string[]; /** 견준 횟수와 그 가운데 다른 것 */ compared: number; wrong: string[]; /** 받은 말을 되풀이한 판이 같은가 */ replayed: boolean; /** 저장했다가 연 판이 이어서도 같은가 */ saved: boolean; refused: Record<string, number>; seen: Record<string, number> }

/** 어디가 다른지 첫 자리를 찾는다. */
export function differs(a: unknown, b: unknown, at = ''): string {
  if (alike(a, b)) return '';
  if (typeof a === 'object' && a && typeof b === 'object' && b) for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const d = differs((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${at}.${k}`); if (d) return d; }
  return `${at}: ${JSON.stringify(a)?.slice(0, 80)} / ${JSON.stringify(b)?.slice(0, 80)}`;
}
/**
 * 두 화면이 나쁜 길로 붙은 판을 minutes분 동안 빨리 돌린다. 먼저 끝나면 새 판을 이어서 한다.
 * 화면이 풀어낸 모습이 서버가 보낸 모습과 같은지 보낼 때마다 견주고, 받은 말을 다시 넣어 서버의 판이 되풀이되는지 본다.
 */
export function soak(minutes: number, bad: Bad, seed: number, every = 10, mode: ModeId = 'versus'): Soak {
  const factions: FactionId[] = mode === 'coop' ? ['neoul', 'neoul'] : ['neoul', 'moru'], rule = { mode, fill: mode === 'coop' };
  const out: Soak = { minutes: 0, matches: 0, ended: [], compared: 0, wrong: [], replayed: true, saved: true, refused: {}, seen: {} };
  let left = Math.round((minutes * 60) / TICK);
  for (let round = 0; left > 0; round++) {
    const t = new Trial(seed + round, factions, bad, every, rule), room = t.room, drive = borrowed(t, (s, u) => thinkBot(s, lookup(s), u));
    const log: [number, number, Read][] = [], hear = room.receive.bind(room), sent = t.players.map(() => new Map<number, View>()), checked = t.players.map(() => -1);
    let n = 0;
    room.receive = (you, m) => { log.push([n, you, structuredClone(m)]); hear(you, m); };
    // 절반쯤에서 저장했다가 연 판을 잠깐 따로 돌려 본다.
    const saveAt = Math.round(300 / TICK);
    for (; left > 0 && room.phase === 'playing'; n++, left--) {
      t.tick(drive);
      t.players.forEach((p, i) => {
        const v = t.sent(i); if (v && !sent[i].has(v.time)) sent[i].set(v.time, v);
        if (!p.net || p.net.view.time === checked[i]) return;
        const theirs = sent[i].get(p.net.view.time); checked[i] = p.net.view.time; out.compared++;
        const d = theirs ? differs(theirs, p.net.view) : '보낸 적 없는 모습'; if (d && out.wrong.length < 5) out.wrong.push(`${round}판 ${p.net.view.time}초 사람${i + 1} ${d}`);
        for (const k of sent[i].keys()) if (k <= p.net.view.time) sent[i].delete(k);
      });
      if (n === saveAt) { const a = structuredClone(room.state!), b = JSON.parse(JSON.stringify(room.state)); for (let k = 0; k < 400; k++) { step(a, TICK); step(b, TICK); } if (differs(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)))) out.saved = false; /* 값이 없는 칸(undefined)은 저장할 때 빠지므로 저장한 모양끼리 견준다. */ }
    }
    // 같은 말을 같은 차례에 넣으면 같은 판이 나와야 한다.
    const again = new Trial(seed + round, factions, bad, every, rule).room;
    for (const s of again.seats) s.wire = { send() {}, close() {}, backlog: () => Infinity };
    let k = 0;
    for (let i = 0; i < n; i++) { for (; k < log.length && log[k][0] === i; k++) again.receive(log[k][1], log[k][2]); again.tick(); }
    const d = differs(room.state, again.state); if (d) { out.replayed = false; out.wrong.push(`되풀이 ${d}`); }
    out.matches++; out.minutes += (n * TICK) / 60; if (room.state!.winner !== null) out.ended.push(`${(room.state!.time / 60).toFixed(0)}분 ${room.state!.winReason}`);
    for (const p of t.players) for (const r of p.refused) out.refused[r] = (out.refused[r] ?? 0) + 1;
    for (const c of room.state!.civs.slice(0, -1)) for (const [key, v] of Object.entries(c.deeds)) if (typeof v === 'number') out.seen[key] = (out.seen[key] ?? 0) + Math.round(v);
  }
  return out;
}
export { Room };
