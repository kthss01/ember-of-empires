import { describe, expect, it } from 'vitest';
import { playAddress } from '../src/net/address';
import { readMessage } from '../src/net/guard';
import { PROTOCOL, type ToClient } from '../src/net/protocol';
import { addressOf, Gate, RATES } from '../server/gate';
import { Lobby, LIMIT, type Pass } from '../server/lobby';
import { WAIT, type Wire } from '../server/room';
import { readSettings, welcomes, type Settings } from '../server/settings';
import { smoke } from '../server/smoke.mjs';

class Ear implements Wire { heard: ToClient[] = []; closed = false; send(t: string): void { this.heard.push(JSON.parse(t) as ToClient); } backlog(): number { return 0; } close(): void { this.closed = true; } last<T extends ToClient['t']>(t: T) { return this.heard.filter(m => m.t === t).at(-1) as Extract<ToClient, { t: T }> | undefined; } }
const lobby = (stamp = '') => { let k = 0; return new Lobby({ key: () => `key${k++}`, seed: () => 7, pick: () => k++ % 30 }, () => {}, { rooms: 3, stamp }); };
const enter = (l: Lobby, m: object, pass?: Pass) => { const ear = new Ear(), who = l.connect(ear, pass); who.hear(JSON.stringify({ v: PROTOCOL, name: '손님', ...m })); return { ear, who }; };

describe('서버의 설정', () => {
  it('아무것도 정하지 않으면 이 컴퓨터 안에서만 열린다', () => {
    const s = readSettings({}) as Settings; expect(s).toMatchObject({ host: '127.0.0.1', port: 5190, pages: [], saveDir: null });
    expect(welcomes(s, 'http://localhost:5173')).toBe(true); for (const o of [undefined, 'null', 'https://example.com', 'http://localhost.example.com', 'http://192.168.0.2']) expect(welcomes(s, o)).toBe(false);
  });
  it('바깥에 열려면 허용할 주소가 있어야 하고, 잘못 적으면 켜지 않는다', () => {
    for (const bad of [{ HOST: '0.0.0.0' }, { HOST: '::' }, { ALLOW_ORIGINS: '*' }, { ALLOW_ORIGINS: 'https://*.example.com' }, { ALLOW_ORIGINS: 'http://example.com' }, { ALLOW_ORIGINS: 'example.com' }, { PORT: '9e9' }, { PORT: '-1' }, { MAX_ROOMS: '0' }, { MAX_ROOMS: '많이' }, { CLIENT_IP_HEADER: 'x forwarded' }]) expect(Array.isArray(readSettings(bad)), JSON.stringify(bad)).toBe(true);
    const s = readSettings({ HOST: '0.0.0.0', ALLOW_ORIGINS: ' https://a.example/game/ , https://b.example', MAX_ROOMS: '3', PORT: '' }) as Settings;
    expect(s).toMatchObject({ pages: ['https://a.example', 'https://b.example'], rooms: 3, people: 15, port: 5190 });
    expect(welcomes(s, 'https://a.example')).toBe(true); for (const o of ['http://a.example', 'https://a.example:444', 'https://a.example.evil.test', 'http://localhost:5173', undefined]) expect(welcomes(s, o)).toBe(false);
  });
  it('화면에 넣는 서버 주소는 암호화한 것만 받는다', () => {
    for (const raw of ['play.example.com', 'wss://play.example.com', 'https://play.example.com/', ' wss://play.example.com/play ']) expect(playAddress(raw, 'https:')).toBe('wss://play.example.com/play');
    for (const raw of [undefined, '', '  ', 'ws://play.example.com', 'http://play.example.com', 'wss://a:b@play.example.com', 'javascript://x', 'wss://']) expect(playAddress(raw, 'https:'), raw).toBeNull();
    expect(playAddress('ws://127.0.0.1:5190/play', 'http:')).toBe('ws://127.0.0.1:5190/play');
  });
});

describe('한 주소에서 너무 많이', () => {
  it('같은 집은 하나로 세고, 손님이 지어낸 주소는 믿지 않는다', () => {
    expect(addressOf('::ffff:203.0.113.7', undefined)).toBe('203.0.113.7'); expect(addressOf('10.0.0.1', '1.1.1.1, 203.0.113.7')).toBe('203.0.113.7');
    expect(addressOf('2001:db8:1:2:aaaa::1', undefined)).toBe(addressOf('2001:0db8:1:2:bbbb:cccc::9', undefined)); expect(addressOf('2001:db8:1:3::1', undefined)).not.toBe(addressOf('2001:db8:1:2::1', undefined));
  });
  it('한도를 넘으면 막고, 시간이 지나면 풀리고, 떠난 주소는 잊는다', () => {
    let now = 0; const g = new Gate(2, () => now);
    expect([g.enter('a'), g.enter('a'), g.enter('a'), g.enter('b')]).toEqual([true, true, false, true]); g.leave('a'); expect(g.enter('a')).toBe(true);
    for (let i = 0; i < RATES.miss.most; i++) expect(g.spend('a', 'miss')).toBe(true);
    expect(g.may('a', 'miss')).toBe(false); expect(g.may('b', 'miss')).toBe(true); now += RATES.miss.seconds; expect(g.may('a', 'miss')).toBe(true);
    g.leave('a'); g.leave('a'); g.leave('b'); now += 10_000; g.sweep(); expect(g.size).toBe(0);
  });
  it('방을 자주 만들거나 방 이름을 짐작하면 막힌다', () => {
    const l = lobby(), no: Pass = { room: () => false, guess: () => true, missed: () => {} };
    expect(enter(l, { t: 'new' }, no).ear.last('bye')?.why).toContain('자주'); expect(l.rooms.size).toBe(0);
    const { ear } = enter(l, { t: 'new' }), code = ear.last('room')!.room.code;
    const g = enter(l, { t: 'join', code }, { ...no, guess: () => false }).ear; expect(g.closed).toBe(true); expect(g.last('room')).toBeUndefined();
    let missed = 0; enter(l, { t: 'join', code: 'ZZZZZ' }, { ...no, missed: () => missed++ }); expect(missed).toBe(1);
    enter(l, { t: 'new' }); enter(l, { t: 'new' }); expect(enter(l, { t: 'new' }).ear.last('bye')?.why).toContain('가득');
  });
  it('방에 들지 않고 버티거나 시작하지 않는 방은 닫는다', () => {
    const l = lobby(), ear = new Ear(), who = l.connect(ear); for (let i = 0; i <= LIMIT.outside; i++) who.second(); expect(ear.closed).toBe(true);
    const a = enter(l, { t: 'new' }); for (let i = 0; i < LIMIT.idle; i++) l.tick(); a.who.hear('{"t":"set","ready":true}'); for (let i = 0; i < LIMIT.idle; i++) l.tick(); expect(l.rooms.size).toBe(1);
    a.who.hear('{"t":"ping","at":1}'); l.tick(); expect(l.rooms.size).toBe(0); expect(a.ear.last('bye')?.why).toContain('오래');
  });
  it('짧은 말도 글자가 너무 많으면 끊고, 처음 모습은 1초에 한 번만 다시 준다', () => {
    const l = lobby(), a = enter(l, { t: 'new' }), long = JSON.stringify({ t: 'set', name: 'a'.repeat(3900) }); for (let i = 0; i < 18; i++) a.who.hear(long); expect(a.ear.closed).toBe(true);
    const b = enter(l, { t: 'new' }); b.who.hear('{"t":"start"}'); for (let i = 0; i < 100; i++) { b.who.hear('{"t":"sync"}'); if (i % 20 === 0) b.who.second(); l.tick(); }
    const full = b.ear.heard.filter(m => m.t === 'full').length; expect(full).toBeGreaterThan(2); expect(full).toBeLessThanOrEqual(6);
  });
});

describe('판이 다를 때와 다시 켤 때', () => {
  it('판 도장이 다르면 새로 고치라고 하고, 도장이 없는 개발 화면은 받는다', () => {
    const l = lobby('abc123'); expect(enter(l, { t: 'new', b: 'abc999' }).ear.last('bye')?.why).toContain('새로 고쳐');
    expect(enter(l, { t: 'new', b: 'abc123' }).ear.last('room')).toBeDefined(); expect(enter(l, { t: 'new' }).ear.last('room')).toBeDefined();
    expect(readMessage(JSON.stringify({ t: 'new', v: 1, name: 'a', b: '<b>' }))).not.toHaveProperty('b');
  });
  it('적어 둔 방을 되살리면 열쇠를 가진 사람은 돌아오고, 오지 않은 사람은 AI가 맡는다', () => {
    const l = lobby('abc'), a = enter(l, { t: 'new' }), { code } = a.ear.last('room')!.room, b = enter(l, { t: 'join', code }), key = b.ear.last('room')!.key;
    b.who.hear('{"t":"set","ready":true}'); a.who.hear('{"t":"start"}'); for (let i = 0; i < 30; i++) l.tick();
    const saved = JSON.parse(JSON.stringify(l.save(1000))), text = JSON.stringify(saved.rooms[0].seats); expect(text).toContain('손님'); expect(Object.keys(saved.rooms[0].seats[0]).sort()).toEqual(['done', 'faction', 'key', 'left', 'name', 'owner', 'ready']);
    expect(lobby('다른 판').restore(saved, 1000)).toBe(0); expect(lobby('abc').restore(saved, 1000 + 3600_000)).toBe(0);
    const n = lobby('abc'); expect(n.restore(saved, 2000)).toBe(1); const back = enter(n, { t: 'join', code, key }); n.tick();
    const heroId = b.ear.last('full')!.heroId; expect(back.ear.last('full')?.heroId).toBe(heroId);
    for (let i = 0, k = 1; i < WAIT.ai + 5; i++) { back.who.hear(JSON.stringify({ t: 'f', n: k++, i: [0, 0, 0, 0, 0, 0], s: 0 })); if (i % 20 === 0) back.who.second(); n.tick(); }
    const r = n.rooms.get(code)!, bot = (i: number) => !!r.state!.units.find(u => u.id === r.seats[i].owner!.unitId)!.bot; expect([bot(0), bot(1)]).toEqual([true, false]);
  });
  it('꾸러미를 묶어 진짜로 켜고 붙어 본다', async () => { expect(await smoke()).toEqual([]); }, 120_000);
});
