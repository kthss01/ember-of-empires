import { Lobby } from '../../server/lobby';
import type { Wire } from '../../server/room';
import { TICK } from '../sim/config';

/** 방장의 창에서 규칙을 도는 일꾼(host.worker.ts)에게 하는 말. 0번은 방장 자신이다. */
export type ToRoom =
  | { k: 'open'; code: string; stamp: string; saved: string | null }
  | { k: 'come'; id: number } | { k: 'hear'; id: number; m: string } | { k: 'gone'; id: number }
  /** 이 손님에게 아직 나가지 못하고 쌓인 바이트 */
  | { k: 'full'; id: number; n: number };
export type FromRoom =
  | { k: 'send'; id: number; m: string } | { k: 'close'; id: number }
  /** 창을 새로 고쳐도 이어 가게 적어 둔 판 */
  | { k: 'save'; text: string }
  /** 방이 닫혔다 */ | { k: 'end' };

const STEP = TICK * 1000, /** 판을 적어 두는 간격 */ KEEP = 5000, /** 닫힌 창이 적어 둔 판을 되살릴 수 있는 동안 */ OLDEST = 30 * 60_000;
export interface Clock { now(): number; date(): number; pick(n: number): number; key(): string }

/** 방 하나를 맡는다. 서버(server/main.mjs)가 하는 일을 방장의 창에서 한다. 규칙과 보내는 법은 서버의 것을 그대로 쓴다. */
export class RoomHost {
  private lobby: Lobby | null = null;
  private readonly people = new Map<number, { who: ReturnType<Lobby['connect']>; full: number }>();
  private next = 0; private second = 0; private kept = 0; private opened = false; private phase = '';
  /** 한 틱에 든 시간을 재는 곳 */
  readonly cost = { ticks: 0, busy: 0, longest: 0, skipped: 0 };
  constructor(private readonly out: (m: FromRoom) => void, private readonly clock: Clock) {}

  hear(m: ToRoom): void {
    if (m.k === 'open') {
      const { key, pick } = this.clock, code = () => m.code;
      this.lobby = new Lobby({ key, pick, seed: () => pick(2 ** 31), code }, () => {}, { rooms: 1, stamp: m.stamp });
      if (m.saved) try { this.lobby.restore(JSON.parse(m.saved), this.clock.date(), OLDEST); } catch { /* 못 읽으면 새로 시작한다. */ }
      this.opened = this.lobby.rooms.size > 0;
      this.next = this.second = this.kept = this.clock.now();
      return;
    }
    const p = this.people.get(m.id);
    switch (m.k) {
      case 'come': {
        if (p || !this.lobby) return;
        const wire: Wire = { send: text => this.out({ k: 'send', id: m.id, m: text }), backlog: () => this.people.get(m.id)?.full ?? 0, close: () => this.out({ k: 'close', id: m.id }) };
        this.people.set(m.id, { who: this.lobby.connect(wire), full: 0 });
        return;
      }
      case 'hear':
        // 손님이 새 방을 만들지는 못한다. 방은 방장의 것 하나뿐이다.
        try { p?.who.hear(m.m); } catch { this.out({ k: 'close', id: m.id }); }
        if (!this.opened && this.lobby?.rooms.size) this.opened = true;
        return;
      case 'full': if (p) p.full = m.n; return;
      case 'gone': this.people.delete(m.id); p?.who.gone(); return;
    }
  }
  /** 때가 된 틱을 돈다. 다음에 부를 때까지의 밀리초를 돌려준다. */
  run(): number {
    if (!this.lobby) return STEP;
    const now = this.clock.now(), c = this.cost;
    if (now - this.next > STEP * 5) { c.skipped += Math.floor((now - this.next) / STEP) - 5; this.next = now - STEP * 5; }
    while (this.next <= now) { const a = this.clock.now(); this.lobby.tick(); const took = this.clock.now() - a; c.ticks++; c.busy += took; c.longest = Math.max(c.longest, took); this.next += STEP; }
    if (now - this.second >= 1000) { this.second = now; for (const p of this.people.values()) p.who.second(); }
    // 방이 열리거나 판이 시작되고 끝나면 바로 적는다. 끝난 직후에 새로 고쳐도 끝나기 전으로 돌아가지 않는다.
    const phase = [...this.lobby.rooms.values()][0]?.phase ?? '';
    if (phase !== this.phase) { this.phase = phase; this.kept = -Infinity; }
    if (now - this.kept >= KEEP) { this.kept = now; if (this.lobby.rooms.size) this.out({ k: 'save', text: JSON.stringify(this.lobby.save(this.clock.date())) }); }
    if (this.opened && !this.lobby.rooms.size) { this.opened = false; this.out({ k: 'end' }); }
    return Math.max(0, this.next - this.clock.now());
  }
}
