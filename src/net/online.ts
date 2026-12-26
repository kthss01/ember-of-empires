import './online.css';
import { DIFFICULTY_NAMES, FACTIONS, TRAITS } from '../sim/config';
import type { Difficulty, FactionId } from '../sim/types';
import { button, el, patch } from '../ui/dom';
import { uiIcon } from '../ui/icons';
import { playAddress } from './address';
import { GuestLine } from '../p2p/guest-line';
import { HostLine, newCode, newPass, type HostTicket } from '../p2p/host-line';
import { isCode } from '../p2p/words';
import { NetGame } from './client';
import { MODES, SEATS, type ModeId } from './modes';
import { PROTOCOL, type RoomView, type ToClient, type ToServer } from './protocol';
import { badFrom, Line, serverFor } from './socket';

/** 서버의 주소. 인터넷의 서버는 빌드할 때 VITE_PLAY_URL로 넣는다. 넣지 않은 공개판에서는 null이고, 잇지 않고 안내만 한다. */
const SERVER = playAddress(import.meta.env.VITE_PLAY_URL as string | undefined, location.protocol);
/** 만남 서버의 주소(VITE_MEET_URL). 이것이 있으면 서버 없이 방을 만든 사람의 창이 판을 돌리고, 친구들은 그 창에 바로 이어진다. */
const MEET = SERVER ? null : playAddress(import.meta.env.VITE_MEET_URL as string | undefined, location.protocol, '');
const URL_ = SERVER ?? (MEET ? null : serverFor(location, import.meta.env.DEV)), READY = !!(URL_ || MEET);
/** 이 화면의 판 도장. 묶을 때 vite.config.ts가 넣고, 개발 때는 비어 있다. */
const STAMP = import.meta.env.VITE_STAMP as string | undefined;
const STORE = 'ember-net', ROOM = 'ember-net-room', NAME = 'ember-net-name';
/** 끊긴 뒤 다시 잇는 간격(ms). 첫 번은 바로 잇는다. 어떤 서버는 한 시간마다 길을 끊는다. */
const RETRY = 1500, FIRST = 150, /** 만남 서버에는 하루 한도가 있어 점점 드물게 잇는다. */ SLOWEST = 15_000;
/** 돌아올 자리. 창마다 따로 둔다. 열쇠가 있어야만 그 자리로 돌아갈 수 있다. */
interface Ticket { code: string; key: string; /** 이 창이 판을 돌리던 방장이면 */ host?: HostTicket }

const safe = (t: string): string => t.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const names = Object.keys(FACTIONS) as FactionId[];

/** 화면 쪽에 부탁하는 일 */
export interface Host { /** 판이 시작됐다(또는 하던 판으로 돌아왔다). */ enter(game: NetGame): void; /** 할 수 없는 일의 까닭 */ refuse(text: string): void }

/** 멀티의 방 화면과 서버와의 길. 판이 시작되면 NetGame을 넘기고, 그 뒤로는 끊김만 알린다. */
export class Online {
  private line: Line | HostLine | GuestLine | null = null;
  private game: NetGame | null = null;
  private room: RoomView | null = null;
  private ticket: Ticket | null = null;
  private sheet: HTMLElement | null = null;
  private body = el('div', 'card net');
  private strip = el('div', 'panel net-strip');
  private say = '';
  private busy = false;
  /** 들어가다가 길이 끊겼다. 적은 방 이름 그대로 다시 해 볼 수 있다. */
  private again = false;
  private menu_ = false;
  private rtt = 0; private pinger = 0; private retry = 0; private tries = 0;
  /** 첫 말. 길이 열리면 보낸다. */
  private hello: ToServer | null = null;

  constructor(private readonly root: HTMLElement, private readonly host: Host) {
    this.strip.hidden = true; root.append(this.strip);
    // 방장이 창을 닫으면 모두의 판이 끝나므로 한 번 묻는다.
    addEventListener('beforeunload', e => { if (this.line instanceof HostLine && this.room?.phase === 'playing' && this.room.seats.some((s, i) => i !== this.room!.you && s.state === 'on')) e.preventDefault(); });
    this.body.addEventListener('click', e => { const b = (e.target as Element).closest<HTMLButtonElement>('button[data-do]'); if (b && !b.disabled) this.press(b.dataset.do!, b.dataset.v ?? ''); });
    this.body.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) this.press(e.target.name === 'code' ? 'join' : 'new', ''); });
    this.strip.addEventListener('click', e => { if ((e.target as Element).closest('button')) this.leave(); });
  }

  /** 시작 화면에 '함께 하기'를 놓는다. 하던 판이 있으면 바로 돌아간다. */
  offer(): void {
    this.root.querySelector('.opening .menu')?.insertBefore(button(`${uiIcon('follow')}<b>함께 하기</b><small>${READY ? '친구와 겨루거나 한편이 되어' : '시험 중. 이 주소에서는 아직 안 됩니다'}</small>`, () => this.open(), 'online'), this.root.querySelector('.opening .menu > :last-child'));
    if (!READY) return;
    try { this.ticket = JSON.parse(sessionStorage.getItem(STORE) ?? 'null') as Ticket | null; } catch { /* 못 읽으면 새로 시작한다. */ }
    if (this.ticket) { this.open(); this.back(); }
  }
  private open(): void {
    if (this.sheet) return;
    this.sheet = el('div', 'sheet net-sheet'); this.sheet.append(this.body); this.root.append(this.sheet);
    this.draw(); this.body.querySelector<HTMLElement>('input, button')?.focus();
  }
  private close(): void { this.sheet?.remove(); this.sheet = null; }
  private get name(): string { return this.body.querySelector<HTMLInputElement>('input[name=name]')?.value ?? localStorage.getItem(NAME) ?? ''; }

  // ---------- 길 ----------

  private connect(first: ToServer): void {
    if (!READY) return;
    this.line?.close(); this.hello = STAMP && (first.t === 'new' || first.t === 'join') ? { ...first, b: STAMP } : first; this.busy = true; this.again = false;
    const on = {
      open: () => {
        // 거쳐 가던 길에서 바로 가는 길로 옮기면 자리 열쇠로 다시 들어간다.
        if (this.ticket && this.hello?.t === 'join') this.hello = { ...this.hello, code: this.ticket.code, key: this.ticket.key };
        this.send(this.hello!); clearInterval(this.pinger); this.pinger = window.setInterval(() => this.send({ t: 'ping', at: Math.round(performance.now()) }), 2000); },
      say: (m: ToClient) => this.hear(m), lost: (found?: boolean) => this.lost(found),
    };
    this.line = !MEET ? new Line(URL_!, on, import.meta.env.DEV ? badFrom(location.search) : null)
      : first.t === 'new' || this.ticket?.host ? this.hosting(MEET, on)
      : new GuestLine(MEET, first.t === 'join' ? first.code : '', { ...on, wait: () => { this.say = '방장이 돌아오기를 기다리고 있습니다'; this.draw(); } }, import.meta.env.DEV && location.search.includes('relay'));
    this.draw();
  }
  /** 이 창에서 판을 돌린다. 창을 새로 고친 뒤라면 적어 둔 판을 이어 간다. */
  private hosting(meet: string, on: { open(): void; say(m: ToClient): void; lost(): void }): HostLine {
    const was = this.ticket?.host, saved = was ? sessionStorage.getItem(ROOM) : null;
    if (was && !saved && this.hello?.t === 'join') this.hello = { t: 'new', v: this.hello.v, name: this.hello.name, b: this.hello.b };
    this.hosted = was ?? { code: newCode(), pass: newPass() };
    // 적어 두지 못하면(자리가 모자라면) 새로 고침 뒤에 이어 가지 못할 뿐이다.
    return new HostLine(meet, this.hosted, saved, STAMP ?? '', { ...on, ticket: t => { this.hosted = t; }, save: text => { try { sessionStorage.setItem(ROOM, text); } catch { /* 자리가 없다 */ } } });
  }
  private hosted: HostTicket | null = null;
  private send(m: ToServer): void { this.line?.send(m); }
  private back(): void { const t = this.ticket; if (t) this.connect({ t: 'join', v: PROTOCOL, name: this.name, code: t.code, key: t.key }); }
  private lost(found = false): void {
    clearInterval(this.pinger); this.line = null; this.busy = false; this.again = !this.ticket && this.hello?.t === 'join';
    if (this.ticket) { this.say = '연결이 끊겼습니다. 다시 잇고 있습니다'; clearTimeout(this.retry); this.retry = window.setTimeout(() => this.back(), this.tries++ ? (MEET ? Math.min(SLOWEST, RETRY * 2 ** Math.min(this.tries - 2, 5)) : RETRY) : FIRST); }
    else if (found) this.say = '방은 찾았는데 방장의 창과 이어지지 못했습니다. 다시 해 보고, 그래도 안 되면 방장이 창을 열어 두었는지 물어봐 주세요';
    else if (MEET) this.say = '만남 서버에 닿지 못했습니다. 잠시 뒤에 다시 해 주세요. 하루에 쓸 수 있는 만큼을 다 썼다면 아침 9시에 다시 열립니다';
    else this.say = URL_?.startsWith('wss:') ? '서버에 닿지 못했습니다. 잠시 뒤에 다시 해 주세요' : '서버에 닿지 못했습니다. 멀티 서버가 켜져 있는지 확인해 주세요';
    this.draw();
  }
  private forget(): void { this.ticket = this.hosted = null; sessionStorage.removeItem(STORE); sessionStorage.removeItem(ROOM); clearTimeout(this.retry); clearInterval(this.pinger); this.line?.close(); this.line = null; this.busy = this.again = false; }
  /** 판이나 방에서 나간다. 하던 판의 자리는 AI가 맡는다. */
  leave(): void { const { line } = this, inGame = !!this.game; this.send({ t: 'quit' }); window.setTimeout(() => { /* 그사이 다른 방에 들어가고 있으면 건드리지 않는다. */ if (this.line && this.line !== line) return; this.forget(); this.room = null; this.say = ''; if (inGame) location.reload(); else this.draw(); }, 60); }

  private hear(m: ToClient): void {
    this.busy = false;
    switch (m.t) {
      case 'room':
        this.room = m.room; this.say = ''; this.tries = 0; this.ticket = { code: m.room.code, key: m.key, ...(this.hosted && { host: this.hosted }) }; sessionStorage.setItem(STORE, JSON.stringify(this.ticket));
        if (m.room.phase !== 'playing' && !this.game) this.open();
        break;
      case 'full':
        if (this.game) { this.game.receive(m); break; }
        this.game = new NetGame(m, x => this.send(x), text => this.host.refuse(text));
        this.close(); this.root.querySelector('.opening')?.remove();
        this.host.enter(this.game);
        break;
      case 'd': this.game?.receive(m); return;
      case 'no': if (this.game) this.game.receive(m); else this.say = m.text; break;
      case 'pong': this.rtt = performance.now() - m.at; break;
      case 'bye': this.forget(); this.room = null; this.say = m.why; break;
    }
    this.draw();
  }

  // ---------- 누르기 ----------

  private press(what: string, v: string): void {
    const r = this.room;
    if (what === 'new' || what === 'join') {
      if (this.busy || r) return;
      const name = this.name, code = this.body.querySelector<HTMLInputElement>('input[name=code]')?.value.trim().toUpperCase() ?? '';
      localStorage.setItem(NAME, name); this.say = '';
      if (what === 'new') return this.connect({ t: 'new', v: PROTOCOL, name });
      if (!code) { this.say = '방 이름을 적어 주세요'; return this.draw(); }
      if (MEET && !isCode(code)) { this.say = '방 이름은 영어 글자와 숫자 다섯 개입니다. 0, 1, I, O는 쓰지 않습니다'; return this.draw(); }
      return this.connect({ t: 'join', v: PROTOCOL, name, code });
    }
    this.say = '';
    if (what === 'close') { this.forget(); this.room = null; this.close(); }
    else if (what === 'quit') this.leave();
    else if (what === 'copy' && r) void navigator.clipboard?.writeText(r.code).then(() => { this.say = ''; this.host.refuse('방 이름을 복사했습니다'); }, () => {});
    else if (what === 'faction') this.send({ t: 'set', faction: v as FactionId });
    else if (what === 'ready' && r) this.send({ t: 'set', ready: !r.seats[r.you].ready });
    else if (what === 'start') this.send({ t: 'start' });
    else if (what === 'level') this.send({ t: 'rule', difficulty: v as Difficulty });
    else if (what === 'fill') this.send({ t: 'rule', fill: v === '1' });
    else if (what === 'mode') this.send({ t: 'rule', mode: v as ModeId });
    this.draw();
  }

  // ---------- 그리기 ----------

  /** 멈춤 화면을 열면 누가 함께 있는지와 나가기를 보여 준다. */
  menu(open: boolean): void {
    this.menu_ = open && !!this.game;
    // 멈춤 화면 위에 떠서 조작 안내를 가리지 않게, 그동안은 그 화면 안의 제목 아래에 놓는다.
    const head = this.menu_ ? this.root.querySelector('.pause > .row') : null;
    if (head) head.after(this.strip); else if (this.strip.parentElement !== this.root) this.root.append(this.strip);
    this.draw();
  }
  private draw(): void {
    const cut = !!this.game && (!this.line || (this.busy && !!this.say)), gone = !!this.game && !this.ticket;
    this.strip.hidden = !this.game || !(this.menu_ || cut || gone);
    if (!this.strip.hidden) patch(this.strip, cut || gone ? `<div class="row"><b>${safe(this.say)}</b><button type="button">처음 화면으로</button></div>`
      : `<div class="row"><b>함께 하는 판</b><small class="dim">${this.path()}</small><button type="button">나가기</button></div><ul>${this.room?.seats.map(s => `<li><span>${safe(s.name)}</span><span class="dim">${FACTIONS[s.faction].name}</span><small>${{ on: '함께 하는 중', off: '끊김', ai: 'AI가 맡음' }[s.state]}</small></li>`).join('') ?? ''}</ul><p class="dim">멈춤 화면을 열어도 판은 계속 흐릅니다.${this.line instanceof HostLine ? ' 이 창을 닫거나 나가면 모두의 판이 끝납니다.' : ''}</p>`);
    if (this.sheet) patch(this.body, this.room ? this.roomHtml(this.room) : this.doorHtml());
  }
  /** 지금 어떤 길로 이어져 있는가 */
  private path(): string {
    const trip = `왕복 ${Math.round(this.rtt)}ms`;
    return this.line instanceof HostLine ? '이 창이 판을 돌리고 있습니다' : this.line instanceof GuestLine ? `${this.line.how === 'relay' ? '만남 서버를 거쳐' : '방장과 바로'} 이어짐 · ${trip}` : trip;
  }
  private doorHtml(): string {
    if (!READY) return `<div class="intro"><h2>함께 하기</h2><p>아직 시험 중이라 한 컴퓨터에서 창을 여러 개 띄워야만 할 수 있습니다. 인터넷에서 만나는 서버는 아직 없습니다. 지금은 혼자 AI 문명과 겨루는 판을 즐겨 주세요.</p></div>
      <div class="row"><button type="button" class="go" data-do="close">뒤로</button></div>`;
    const off = this.busy ? ' disabled' : '';
    return `<div class="intro"><h2>함께 하기</h2><p>최대 네 명이 한 판을 함께 합니다. 같은 문명을 고르면 한편입니다.</p>${MEET ? '<p class="dim">방을 만든 사람의 창이 판을 돌리고 친구들은 그 창에 바로 이어집니다. 그래서 서로의 인터넷 주소가 상대에게 보일 수 있습니다. 아는 사람과 해 주세요.</p>' : ''}</div>
      <label class="field"><span>내 이름</span><input type="text" name="name" maxlength="12" autocomplete="off" value="${safe(localStorage.getItem(NAME) ?? '')}"></label>
      <label class="field"><span>방 이름</span><input type="text" name="code" maxlength="5" autocomplete="off" spellcheck="false" placeholder="받은 다섯 글자"><button type="button" data-do="join"${off}>${this.again ? '다시 해 보기' : '들어가기'}</button></label>
      <p class="say" role="status">${safe(this.say || (this.busy ? '잇고 있습니다' : ''))}</p>
      <div class="row"><button type="button" data-do="close">뒤로</button><button type="button" class="go" data-do="new"${off}>새 방 만들기</button></div>`;
  }
  private roomHtml(r: RoomView): string {
    const me = r.seats[r.you], boss = me.host, waiting = r.seats.filter(s => s.state === 'on' && !s.host && !s.ready).length;
    const pick = (what: string, v: string, on: boolean, html: string, may: boolean, style = '') => `<button type="button" data-do="${what}" data-v="${v}" aria-pressed="${on}"${may ? '' : ' disabled'}${style}>${html}</button>`;
    const seats = r.seats.map((s, i) => `<li class="${i === r.you ? 'me' : ''}" style="--c:${FACTIONS[s.faction].color}"><i></i><b>${safe(s.name)}</b><small>${FACTIONS[s.faction].name}</small><small>${s.state !== 'on' ? '돌아오기를 기다리는 중' : s.host ? '방장' : s.ready ? '준비했습니다' : '고르는 중'}</small></li>`).join('') + '<li class="free">빈자리</li>'.repeat(SEATS - r.seats.length);
    const mode = MODES[r.mode], here = r.seats.filter(s => s.state === 'on'), plan = mode.plan({ picks: here.map(s => s.faction), fill: r.fill, difficulty: r.difficulty }), ready = typeof plan !== 'string';
    const lineup = ready ? plan.civs.map((c, i) => { const people = here.filter(s => s.faction === c.factionId).length, ai = plan.mates[i]; return `<li style="--c:${FACTIONS[c.factionId].color}"><i></i><b>${FACTIONS[c.factionId].name}</b><small>${people ? `${people}명${ai ? `과 AI 동료 ${ai}명` : ''}` : 'AI'}</small></li>`; }).join('') : '';
    return `<div class="row"><h2>방 <span class="code">${r.code}</span></h2><button type="button" data-do="copy">방 이름 복사</button></div>
      <ul class="seats">${seats}</ul>
      <div class="modes" role="group" aria-label="놀이">${(Object.keys(MODES) as ModeId[]).map(id => pick('mode', id, r.mode === id, `${uiIcon(MODES[id].icon)}<b>${MODES[id].name}</b><small>${MODES[id].desc}</small>`, boss)).join('')}</div>
      <div class="factions" role="group" aria-label="진영">${names.map(id => pick('faction', id, me.faction === id, `<b>${FACTIONS[id].name}</b><small>${FACTIONS[id].motto}</small><span><em>${TRAITS[id].name}</em> ${TRAITS[id].desc}</span>`, !mode.shared || boss, ` style="--c:${FACTIONS[id].color}"`)).join('')}</div>
      <div class="option-row" role="group" aria-label="빈자리"><span>빈자리<small>${r.fill ? mode.fill : '비워 둡니다'}</small></span>${pick('fill', '0', !r.fill, '비워 두기', boss)}${pick('fill', '1', r.fill, 'AI로 채우기', boss)}</div>
      ${mode.level ? (r.fill ? `<div class="option-row" role="group" aria-label="AI의 세기"><span>AI의 세기</span>${(Object.entries(DIFFICULTY_NAMES) as [Difficulty, string][]).map(([id, n]) => pick('level', id, r.difficulty === id, n, boss)).join('')}</div>` : '') : `<div class="option-row"><span>AI의 수와 세기<small>사람 수에 맞춥니다</small></span>${ready ? `<b>${plan.civs.length - 1}문명 · ${DIFFICULTY_NAMES[plan.difficulty]}</b>` : ''}</div>`}
      ${ready ? `<ul class="sides" aria-label="겨루는 문명">${lineup}</ul>` : ''}
      ${MEET ? `<p class="dim">${this.line instanceof HostLine ? '이 창이 판을 돌립니다. 판이 끝날 때까지 닫지 말아 주세요. ' : ''}서로의 인터넷 주소가 상대에게 보일 수 있습니다.</p>` : ''}
      <p class="say" role="status">${safe(this.say || (ready ? '' : plan))}</p>
      <div class="row"><button type="button" data-do="quit">나가기</button>${boss ? `<button type="button" class="go" data-do="start"${waiting || !ready ? ' disabled' : ''}>${waiting ? `${waiting}명을 기다리는 중` : '시작하기'}</button>` : `<button type="button" class="go" data-do="ready" aria-pressed="${me.ready}">${me.ready ? '준비 풀기' : '준비하기'}</button>`}</div>`;
  }
}
