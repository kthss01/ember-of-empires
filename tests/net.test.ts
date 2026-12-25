import { describe, expect, it } from 'vitest';
import { cleanName, readCommand, readMessage, type Read } from '../src/net/guard';
import { COOP, MODES } from '../src/net/modes';
import { diff, patch, same } from '../src/net/pack';
import { PROTOCOL, type ToClient } from '../src/net/protocol';
import { diffView, Lens, patchView, visible } from '../src/net/view';
import { G, groundAt, landOf } from '../src/sim/land';
import { step } from '../src/sim/step';
import { TICK } from '../src/sim/config';
import { createGame } from '../src/sim/world';
import { Lobby, LIMIT } from '../server/lobby';
import { Room, WAIT, type Wire } from '../server/room';

const game = () => createGame({ seed: 11, civs: [{ factionId: 'neoul', heroes: 2 }, { factionId: 'moru', heroes: 1 }] });
const eye = (s: ReturnType<typeof game>, i: number) => { const u = s.units.filter(x => x.kind === 'hero')[i]; return { civId: u.civId, heroId: u.id }; };
class Ear implements Wire {
  heard: ToClient[] = []; closed = false; full = 0;
  send(t: string): void { this.heard.push(JSON.parse(t) as ToClient); }
  backlog(): number { return this.full; }
  close(): void { this.closed = true; }
  last<T extends ToClient['t']>(t: T): Extract<ToClient, { t: T }> | undefined { return this.heard.filter(m => m.t === t).at(-1) as Extract<ToClient, { t: T }> | undefined; }
}
function room(people: number, set: Read[] = []): { room: Room; ears: Ear[] } {
  let k = 0;
  const r = new Room('ABCDE', () => `key${k++}`, () => 7), ears = Array.from({ length: people }, () => new Ear());
  ears.forEach((e, i) => r.join(e, `사람${i}`));
  for (const m of set) r.receive(0, m);
  ears.forEach((_, i) => r.receive(i, { t: 'set', ready: true }));
  return { room: r, ears };
}
const run = (r: Room, n: number) => { for (let i = 0; i < n; i++) r.tick(); };

describe('바뀐 것만 보내기', () => {
  it('차이를 덧입히면 새것과 같다', () => {
    const a = { x: 1, y: { p: [1, 2], q: null as number | null }, gone: 3 } as Record<string, unknown>, b = { x: 1, y: { p: [1, 2, 3], q: 4 }, fresh: 'a' } as Record<string, unknown>;
    expect(patch(a, diff(a, b)!)).toEqual(b);
    expect(diff(b, structuredClone(b))).toBeNull();
  });
  it('판이 흐르는 동안 받은 쪽의 모습이 보낸 쪽과 늘 같다', () => {
    const s = game(), lens = new Lens(), me = eye(s, 0);
    lens.begin(s); let sent = lens.look(s, me, null), got = JSON.parse(JSON.stringify(sent)) as typeof sent;
    for (let i = 0; i < 400; i++) {
      step(s, TICK); lens.begin(s);
      const next = lens.look(s, me, sent); got = patchView(got, JSON.parse(JSON.stringify(diffView(sent, next)))); sent = next;
      if (!same(sent, got)) expect(got).toEqual(sent);
    }
    expect(got.time).toBeCloseTo(s.time, 2);
  });
});

describe('숨길 것', () => {
  it('상대의 창고, 기술, 가방, AI의 생각과 주사위를 보내지 않는다', () => {
    const s = game(), foe = s.units.find(u => u.kind === 'hero' && u.civId === 1)!, me = s.units.find(u => u.id === eye(s, 0).heroId)!;
    s.civs[1].stock.gold = 987; s.civs[1].techs = ['axe' as never]; foe.pos = { x: me.pos.x + 5, z: me.pos.z }; foe.potions = 7; foe.stamina = 13;
    const lens = new Lens(); lens.begin(s); const v = lens.look(s, eye(s, 0), null), seen = v.units.find(u => u.id === foe.id)!;
    expect(v.civs[1].stock.gold).toBe(0); expect(v.civs[1].techs).toEqual([]);
    expect(seen.potions).toBe(0); expect(seen.stamina).not.toBe(13); expect(seen.bot).toBeNull(); expect(v.rng).toBe(0);
    expect(v.civs[0].stock).toEqual(s.civs[0].stock);
    s.winner = 0; lens.begin(s); expect(lens.look(s, eye(s, 0), v).civs[1].techs).toEqual(['axe']); // 끝나면 결과를 견준다
  });
  it('숲에 가만히 숨은 상대는 가까이 가야 보인다', () => {
    const s = game(), land = landOf(s), foe = s.units.find(u => u.kind === 'hero' && u.civId === 1)!, wild = s.civs.length - 1;
    let at: { x: number; z: number } | null = null;
    for (let x = -120; x < 120 && !at; x += 3) for (let z = -120; z < 120; z += 3) if (groundAt(land, { x, z }) === G.forest) { at = { x, z }; break; }
    expect(at).not.toBeNull(); foe.pos = at!; foe.foughtAt = foe.workedAt = -99; s.time = 100;
    expect(visible(s, { x: at!.x + 25, z: at!.z }, [], foe, wild)).toBe(false);
    expect(visible(s, { x: at!.x + 10, z: at!.z }, [], foe, wild)).toBe(true);
    foe.foughtAt = 99.5; expect(visible(s, { x: at!.x + 25, z: at!.z }, [], foe, wild)).toBe(true);
  });
});

describe('받은 명령 의심하기', () => {
  const who = { unitId: 5, civId: 1, allies: [5, 6] };
  it('남의 캐릭터나 문명을 적어 보내도 내 것으로 바뀐다', () => {
    expect(readCommand({ type: 'skill', unitId: 99, slot: 0 }, who)).toEqual({ type: 'skill', unitId: 5, slot: 0 });
    expect(readCommand({ type: 'demolish', civId: 0, buildingId: 3 }, who)).toEqual({ type: 'demolish', civId: 1, buildingId: 3 });
  });
  it('모양이 틀린 것은 버린다', () => {
    for (const bad of [null, 3, [], {}, { type: 'nope' }, { type: '__proto__' }, { type: 'constructor' }, { type: 'dodge', dir: { x: NaN, z: 0 } }, { type: 'dodge', dir: { x: 1e9, z: 0 } }, { type: 'setJob', job: 'toString' }, { type: 'equip', index: -1 }, { type: 'equip', index: 1.5 }, { type: 'refine', good: 'plank', count: 1e6 }, { type: 'heroInput', input: {} }, { type: 'squadOrder', squadId: 1, order: { type: 'follow', unitId: 77 } }])
      expect(readCommand(bad, who), JSON.stringify(bad)).toBeNull();
    for (const bad of ['', '{', '[]', '{"t":"f"}', '{"t":"f","n":1,"s":0,"i":[0,0,99,0,0,0]}', '{"t":"f","n":1,"s":0,"i":[0,0,0,0,0,0],"c":[1,2,3,4,5]}', '{"t":"toString"}']) expect(readMessage(bad), bad).toBeNull();
  });
  it('이름에는 글자와 숫자만 남는다', () => {
    expect(cleanName('<img onerror=1>하나')).toBe('img onerror1');
    expect(cleanName('   ')).toBe('이름 없는 불씨'); expect(cleanName({})).toBe('이름 없는 불씨');
  });
  it('말이 너무 많거나 계속 틀리면 끊는다', () => {
    const make = () => { const e = new Ear(), l = new Lobby({ key: () => 'k', seed: () => 1, pick: () => 0 }); return { e, c: l.connect(e), l }; };
    const a = make(); for (let i = 0; i <= LIMIT.messages * 2; i++) a.c.hear('{"t":"sync"}'); expect(a.e.closed).toBe(true);
    const b = make(); for (let i = 0; i <= LIMIT.wrong; i++) b.c.hear('?'); expect(b.e.closed).toBe(true);
    const c = make(); c.c.hear(JSON.stringify({ t: 'new', v: PROTOCOL + 1, name: 'a' })); expect(c.e.closed).toBe(true); expect(c.l.rooms.size).toBe(0);
  });
});

describe('두 가지 놀이', () => {
  it('겨루기는 2대2도 되고, 한 문명뿐이면 빈자리를 채워야 시작한다', () => {
    const two = MODES.versus.plan({ picks: ['moru', 'neoul', 'moru', 'neoul'], fill: true, difficulty: 'easy' });
    expect(two).toMatchObject({ civs: [{ factionId: 'moru', heroes: 2 }, { factionId: 'neoul', heroes: 2 }] });
    expect(typeof MODES.versus.plan({ picks: ['moru', 'moru'], fill: false, difficulty: 'easy' })).toBe('string');
    const alone = MODES.versus.plan({ picks: ['moru'], fill: true, difficulty: 'normal' });
    expect(typeof alone !== 'string' && alone.civs.map(c => c.heroes)).toEqual([1, 0, 0, 0]);
  });
  it('함께 하는 판은 사람 수에 맞춰 AI가 늘고, 빈자리는 동료가 된다', () => {
    for (const n of [1, 2, 3, 4]) {
      const p = MODES.coop.plan({ picks: Array(n).fill('irang'), fill: true, difficulty: 'easy' });
      if (typeof p === 'string') throw new Error(p);
      expect(p.civs.length - 1).toBe(COOP[n].rivals); expect(p.difficulty).toBe(COOP[n].difficulty);
      expect(p.civs[0]).toEqual({ factionId: 'irang', heroes: 4 }); expect(p.mates[0]).toBe(4 - n);
    }
  });
  it('함께 하는 방에서는 모두 방장의 문명이 되고, 남은 자리를 AI가 조종한다', () => {
    const { room: r, ears } = room(2, [{ t: 'rule', mode: 'coop', fill: true }, { t: 'set', faction: 'seori' }]);
    r.receive(1, { t: 'set', faction: 'moru' }); expect(r.seats.map(s => s.faction)).toEqual(['seori', 'seori']);
    r.receive(1, { t: 'start' }); expect(r.phase).toBe('lobby'); expect(ears[1].last('no')?.text).toContain('방장');
    r.receive(0, { t: 'start' }); expect(r.phase).toBe('playing');
    const mine = r.state!.units.filter(u => u.kind === 'hero' && u.civId === 0);
    expect(mine.map(u => !!u.bot)).toEqual([false, false, true, true]);
    run(r, 2); expect(ears[1].last('full')?.civId).toBe(0);
  });
});

describe('자리', () => {
  const versus: Read[] = [{ t: 'rule', fill: false }];
  it('끊기면 AI가 맡고, 열쇠가 맞을 때만 되찾는다', () => {
    const { room: r, ears } = room(2, versus), key = ears[1].last('room')!.key; r.receive(0, { t: 'start' }); run(r, 5);
    const u = () => r.state!.units.find(x => x.id === r.seats[1].owner!.unitId)!;
    r.drop(ears[1]); run(r, WAIT.ai - 2); expect(u().bot).toBeNull(); run(r, 4); expect(u().bot).not.toBeNull();
    expect(r.join(new Ear(), '남', '틀린 열쇠')).toBe('이미 시작한 방입니다');
    const back = new Ear(); expect(r.join(back, '사람1', key)).toBe(1); expect(u().bot).toBeNull();
    run(r, 1); expect(back.last('full')?.heroId).toBe(u().id);
  });
  it('나간 사람의 자리는 바로 AI가 맡고 돌아올 수 없다', () => {
    const { room: r, ears } = room(2, versus), key = ears[1].last('room')!.key; r.receive(0, { t: 'start' }); run(r, 2);
    r.receive(1, { t: 'quit' }); expect(r.state!.units.find(x => x.id === r.seats[1].owner!.unitId)!.bot).not.toBeNull();
    expect(typeof r.join(new Ear(), '사람1', key)).toBe('string');
  });
  it('대기방에서는 잠깐 지켜 주다 비우고, 방장이 넘어간다', () => {
    const { room: r, ears } = room(2); r.drop(ears[0]); expect(r.host).toBe(1); expect(r.seats.length).toBe(2);
    run(r, WAIT.seat + 2); expect(r.seats.map(s => s.name)).toEqual(['사람1']);
  });
  it('판이 끝나면 같은 방에서 다시 고르고 시작할 수 있다', () => {
    const { room: r, ears } = room(2, versus), key = ears[0].last('room')!.key; r.receive(0, { t: 'start' }); run(r, 3);
    r.state!.winner = 0; r.tick(); expect(r.phase).toBe('over'); expect(ears[1].heard.some(m => m.t === 'd' && JSON.stringify(m.p).includes('winner'))).toBe(true);
    r.drop(ears[0]); const e = new Ear(); r.join(e, '사람0', key); expect(r.phase).toBe('lobby'); expect(r.seats.every(s => !s.ready)).toBe(true);
    r.receive(1, { t: 'set', ready: true }); r.receive(0, { t: 'start' }); expect(r.phase).toBe('playing'); run(r, 2); expect(e.last('full')).toBeDefined();
  });
  it('길이 밀린 사람은 건너뛰었다가 달라진 것을 한꺼번에 받는다', () => {
    const { room: r, ears } = room(2, versus); r.receive(0, { t: 'start' }); run(r, 1);
    let view = ears[1].last('full')!.view; ears[1].heard = []; ears[1].full = 1e6; run(r, 40); expect(ears[1].heard.length).toBe(0);
    ears[1].full = 0; run(r, 1); for (const m of ears[1].heard) if (m.t === 'd') view = patchView(view, m.p);
    expect(same(view, r.seats[1].last)).toBe(true);
  });
  it('명령을 빨리 쏟아도 초당 한도를 넘지 못하고, 차례가 되돌아간 것은 버린다', () => {
    const { room: r, ears } = room(2, versus); r.receive(0, { t: 'start' });
    const f = (n: number): Read => ({ t: 'f', n, i: [0, 0, 0, 0, 0, 0], s: 0, c: Array(4).fill({ type: 'drink' }) });
    for (let n = 1; n <= 10; n++) { r.receive(0, f(n)); r.receive(0, f(n)); r.tick(); }
    expect(ears[0].heard.filter(m => m.t === 'no' && m.text.includes('빨리')).length).toBeGreaterThan(0);
    expect(r.seats[0].done).toBe(10);
  });
});
