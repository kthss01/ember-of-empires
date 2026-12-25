import { readMessage } from '../src/net/guard';
import { PROTOCOL, ticks } from '../src/net/protocol';
import { LETTERS } from '../src/p2p/words';
import { Room, tell, WAIT, type SavedRoom, type Wire } from './room';

export { addressOf, Gate, RATES } from './gate';
export { readSettings, welcomes } from './settings';
/** 이 서버의 판 도장. 꾸러미로 묶을 때 새긴다(server/build.mjs). */
export const STAMP = (import.meta.env.VITE_STAMP as string | undefined) ?? '';
export { PROTOCOL };

export { isHome, mayRead, welcome } from './door';

export const LIMIT = { rooms: 20, /** 초당 받는 말. 넘으면 끊는다. */ messages: 60, /** 초당 받는 글자. 네 배까지는 몰려와도 된다. */ letters: 16_000, /** 말이 틀린 횟수. 넘으면 끊는다. */ wrong: 20, /** 방에 들어가지 않고 머물 수 있는 초 */ outside: 30, /** 시작하지 않은 방에서 아무도 아무것도 누르지 않아도 되는 틱 */ idle: ticks(1200) };

/** 이 사람에게 더 허락할 수 있는가. 주소마다의 한도(gate.ts)를 세는 쪽이 건네준다. */
export interface Pass { /** 새 방을 만들어도 되는가. 되면 하나 쓴 것으로 센다. */ room(): boolean; /** 방 이름을 대 보아도 되는가 */ guess(): boolean; /** 없는 방을 댔다 */ missed(): void }
const FREE: Pass = { room: () => true, guess: () => true, missed: () => {} };
/** 꺼질 때 적어 두는 것 */
export interface Saved { stamp: string; v: number; at: number; rooms: SavedRoom[] }

export interface Chance { key(): string; seed(): number; pick(n: number): number; /** 방 이름을 밖에서 정할 때. 없으면 아무렇게나 짓는다. */ code?(): string }

/** 기록에는 방 이름을 다 적지 않는다. 기록을 본 사람이 들어갈 수 있기 때문이다. */
const veil = (code: string): string => `${code.slice(0, 2)}***`;
/** 방들과 들어온 사람들. 소켓을 모른다(main.mjs가 이어 준다). */
export class Lobby {
  readonly rooms = new Map<string, Room>();
  /** 끄는 중이면 새 방을 받지 않는다. */
  closing = false;
  constructor(private readonly chance: Chance, private readonly log: (text: string) => void = () => {}, private readonly rule: { rooms: number; /** 서버의 판 도장. 비어 있으면 견주지 않는다. */ stamp: string } = { rooms: LIMIT.rooms, stamp: '' }) {}
  /** 들어와 있는 사람과 돌고 있는 판의 수 */
  count(): { rooms: number; playing: number; people: number } { const all = [...this.rooms.values()]; return { rooms: all.length, playing: all.filter(r => r.phase === 'playing').length, people: all.reduce((n, r) => n + r.seats.filter(s => s.wire).length, 0) }; }

  /** 새로 이어진 사람. 돌려주는 것으로 받은 글과 끊김을 알린다. */
  connect(wire: Wire, pass: Pass = FREE): { hear(text: string): void; gone(): void; second(): void } {
    let room: Room | null = null, heard = 0, letters = 0, wrong = 0, outside = 0;
    const bad = (why: string) => { tell(wire, { t: 'bye', why }); wire.close(); };
    const enter = (to: Room, name: string, key?: string): void => {
      const got = to.join(wire, name, key);
      if (typeof got === 'string') { tell(wire, { t: 'bye', why: got }); return; }
      room = to;
    };
    return {
      hear: text => {
        if (++heard > LIMIT.messages * 2 || (letters += text.length) > LIMIT.letters * 4) return bad('너무 많은 말을 보냈습니다');
        const m = readMessage(text);
        if (!m) { if (++wrong > LIMIT.wrong) bad('알아들을 수 없는 말입니다'); return; }
        if (m.t === 'new' || m.t === 'join') {
          if (room) return;
          if (m.v !== PROTOCOL || (this.rule.stamp && m.b && m.b !== this.rule.stamp)) return bad('게임이 새로 바뀌었습니다. 창을 새로 고쳐 주세요. 그래도 같으면 서버가 아직 새 판을 준비하는 중입니다');
          if (m.t === 'join') { 
            if (!pass.guess()) return bad('없는 방 이름을 너무 많이 넣었습니다. 몇 분 뒤에 다시 해 주세요');
            const to = this.rooms.get(m.code); if (to) enter(to, m.name, m.key); else { pass.missed(); tell(wire, { t: 'bye', why: '그런 방이 없습니다' }); }
            return;
          }
          if (this.closing) return bad('서버가 곧 다시 켜집니다. 잠시 뒤에 해 주세요');
          if (this.rooms.size >= this.rule.rooms) return bad('지금은 방이 가득합니다. 잠시 뒤에 다시 해 주세요');
          if (!pass.room()) return bad('방을 너무 자주 만들었습니다. 몇 분 뒤에 다시 해 주세요');
          const to = new Room(this.name(), this.chance.key, this.chance.seed);
          this.rooms.set(to.code, to); this.log(`방 ${veil(to.code)} 열림`);
          return enter(to, m.name);
        }
        if (!room) return;
        const you = room.seats.findIndex(s => s.wire === wire);
        if (you >= 0) room.receive(you, m);
        if (m.t === 'quit') room = null;
      },
      gone: () => { room?.drop(wire); room = null; },
      second: () => { heard = Math.max(0, heard - LIMIT.messages); letters = Math.max(0, letters - LIMIT.letters); if (room) outside = 0; else if (++outside > LIMIT.outside) wire.close(); },
    };
  }
  private name(): string { if (this.chance.code) return this.chance.code(); for (;;) { let s = ''; for (let i = 0; i < 5; i++) s += LETTERS[this.chance.pick(LETTERS.length)]; if (!this.rooms.has(s)) return s; } }
  tick(): void {
    for (const [code, r] of this.rooms) {
      // 한 방에서 잘못이 나도 다른 방은 이어 간다.
      try { r.tick(); } catch (e) { this.log(`방 ${veil(code)} 멈춤: ${e instanceof Error ? e.stack : String(e)}`); for (const s of r.seats) if (s.wire) { tell(s.wire, { t: 'bye', why: '서버에 문제가 생겨 판을 이어 갈 수 없습니다' }); s.wire.close(); } this.rooms.delete(code); continue; }
      const idle = r.idle > LIMIT.idle;
      if (idle) for (const s of r.seats) if (s.wire) { tell(s.wire, { t: 'bye', why: '오래 시작하지 않아 방을 닫았습니다' }); s.wire.close(); }
      if (idle || r.empty > (r.phase === 'playing' ? WAIT.empty : WAIT.ai)) { this.rooms.delete(code); this.log(`방 ${veil(code)} 닫힘`); }
    }
  }
  /** 모두에게 한마디. 판을 끊지 않는다. */
  notice(text: string): void { for (const r of this.rooms.values()) for (const s of r.seats) if (s.wire) tell(s.wire, { t: 'no', text }); }
  /** 끌 때 방들을 적는다. 다시 켜서 restore하면 저마다의 화면이 자리 열쇠로 알아서 돌아온다. */
  save(at: number): Saved { return { stamp: this.rule.stamp, v: PROTOCOL, at, rooms: [...this.rooms.values()].map(r => r.save()) }; }
  /** 적어 둔 방들을 되살린다. 다른 판의 것이거나 오래된 것은 버린다. 되살린 수를 돌려준다. */
  restore(saved: Saved, now: number, oldest = 600_000): number {
    if (saved.v !== PROTOCOL || saved.stamp !== this.rule.stamp || !(now - saved.at < oldest)) return 0;
    for (const r of saved.rooms) this.rooms.set(r.code, Room.load(r, this.chance.key, this.chance.seed));
    return saved.rooms.length;
  }
}
