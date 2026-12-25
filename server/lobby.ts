import { readMessage } from '../src/net/guard';
import { PROTOCOL } from '../src/net/protocol';
import { Room, tell, WAIT, type Wire } from './room';

export { isHome, mayRead, welcome } from './door';

/** 헷갈리는 글자(0과 O, 1과 I)를 뺀 방 이름의 글자 */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const LIMIT = { rooms: 20, /** 초당 받는 말. 넘으면 끊는다. */ messages: 60, /** 말이 틀린 횟수. 넘으면 끊는다. */ wrong: 20 };

export interface Chance { key(): string; seed(): number; pick(n: number): number }

/** 방들과 들어온 사람들. 소켓을 모른다(main.mjs가 이어 준다). */
export class Lobby {
  readonly rooms = new Map<string, Room>();
  constructor(private readonly chance: Chance, private readonly log: (text: string) => void = () => {}) {}

  /** 새로 이어진 사람. 돌려주는 것으로 받은 글과 끊김을 알린다. */
  connect(wire: Wire): { hear(text: string): void; gone(): void; second(): void } {
    let room: Room | null = null, heard = 0, wrong = 0;
    const bad = (why: string) => { tell(wire, { t: 'bye', why }); wire.close(); };
    const enter = (to: Room, name: string, key?: string): void => {
      const got = to.join(wire, name, key);
      if (typeof got === 'string') { tell(wire, { t: 'bye', why: got }); return; }
      room = to;
    };
    return {
      hear: text => {
        if (++heard > LIMIT.messages * 2) return bad('너무 많은 말을 보냈습니다');
        const m = readMessage(text);
        if (!m) { if (++wrong > LIMIT.wrong) bad('알아들을 수 없는 말입니다'); return; }
        if (m.t === 'new' || m.t === 'join') {
          if (room) return;
          if (m.v !== PROTOCOL) return bad('게임이 새로 바뀌었습니다. 창을 새로 고쳐 주세요');
          if (m.t === 'join') { const to = this.rooms.get(m.code); if (to) enter(to, m.name, m.key); else tell(wire, { t: 'bye', why: '그런 방이 없습니다' }); return; }
          if (this.rooms.size >= LIMIT.rooms) return bad('지금은 방을 더 만들 수 없습니다');
          const to = new Room(this.name(), this.chance.key, this.chance.seed);
          this.rooms.set(to.code, to); this.log(`방 ${to.code} 열림`);
          return enter(to, m.name);
        }
        if (!room) return;
        const you = room.seats.findIndex(s => s.wire === wire);
        if (you >= 0) room.receive(you, m);
        if (m.t === 'quit') room = null;
      },
      gone: () => { room?.drop(wire); room = null; },
      second: () => { heard = Math.max(0, heard - LIMIT.messages); },
    };
  }
  private name(): string { for (;;) { let s = ''; for (let i = 0; i < 5; i++) s += LETTERS[this.chance.pick(LETTERS.length)]; if (!this.rooms.has(s)) return s; } }
  tick(): void {
    for (const [code, r] of this.rooms) {
      // 한 방에서 잘못이 나도 다른 방은 이어 간다.
      try { r.tick(); } catch (e) { this.log(`방 ${code} 멈춤: ${e instanceof Error ? e.stack : String(e)}`); for (const s of r.seats) if (s.wire) { tell(s.wire, { t: 'bye', why: '서버에 문제가 생겨 판을 이어 갈 수 없습니다' }); s.wire.close(); } this.rooms.delete(code); continue; }
      if (r.empty > (r.phase === 'playing' ? WAIT.empty : WAIT.ai)) { this.rooms.delete(code); this.log(`방 ${code} 닫힘`); }
    }
  }
}
