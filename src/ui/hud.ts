import './style.css';
import { BUILDINGS, DIFFICULTY_NAMES, ERA_NAMES, FACTIONS, MATCH_SECONDS, POLICY_NAMES, RESOURCE_NAMES, TERRITORY_WIN, WORLD } from '../sim/config';
import { buildingLimit, buildingLock, tileShare } from '../sim/territory';
import type { BuildingType, Civ, Difficulty, Era, FactionId, GameState, Policy, ResourceKind, Unit, Vec2 } from '../sim/types';
import type { SquadView } from './command';
import { button, clock, el, set } from './dom';
import { drawMap, RES_COLOR, type MapView, type Ping } from './draw-map';
import type { GoalView } from './guide';
import { canTurn } from './overlay';
import type { Settings } from './settings';

export const BUILD_MENU: BuildingType[] = ['storehouse', 'house', 'barracks', 'outpost', 'tower', 'workshop', 'wall', 'gate'];
const KINDS: ResourceKind[] = ['wood', 'stone', 'food'];

export interface HudActions {
  /** add면 이미 고른 조에 더하거나 뺀다. */
  selectSquad(index: number, add: boolean): void;
  selectAll(): void;
  orderSelected(kind: 'follow' | 'auto'): void;
  orderAt(at: Vec2): void;
  /** 지도 위에서 가리킨 곳. 벗어나면 null */
  hoverMap(at: Vec2 | null, x: number, y: number): void;
  setPolicy(p: Policy): void;
  pickBuilding(t: BuildingType): void;
  toggleMenu(): void;
  toggleMap(open: boolean): void;
  togglePause(open: boolean): void;
  change(patch: Partial<Settings>): void;
  restartGuide(): void;
  start(faction: FactionId, difficulty: Difficulty): void;
}

export interface HudView {
  selected: Set<number>;
  squads: SquadView[];
  placing: BuildingType | null;
  placeProblem: string | null;
  menu: boolean;
  map: boolean;
  paused: boolean;
  hint: string;
  goal: GoalView | null;
  goalsDone: boolean;
  look: Vec2;
  aims: Vec2[];
}

const KEY_HELP: [string, string][] = [
  ['W A S D', '이동'], ['Shift', '달리기'], ['끌기, 휠', '둘러보기, 거리'], ['E', '채집, 함께 짓기'], ['F, Space', '공격'],
  ['B', '건물 고르기'], ['1~8', '고르는 중: 건물'], ['R', '놓는 중: 성벽 돌리기'], ['P', '멈춤'], ['Esc', '닫기, 취소'],
  ['1~4', '조 고르기'], ['Shift+숫자', '조 더하기, 빼기'], ['0', '모든 조 고르기'], ['클릭, Enter', '고른 조에게 시키기'], ['Q', '나를 따라와'],
  ['R', '알아서 해'], ['M', '지휘 지도'], ['G', '처음 안내'], ['N', '소리 켜고 끄기'],
];

export class Hud {
  private game = el('div', 'hud');
  private top = el('div', 'panel stock');
  private age = el('div', 'panel age');
  private siege = el('div', 'panel siege');
  private banner = el('div', 'banner');
  private share = el('div', 'share');
  private log = el('div', 'log');
  private goal = el('section', 'panel goal');
  private goalBody = el('div');
  private me = el('div', 'me');
  private build = el('div', 'panel buildmenu');
  private tip = el('div', 'panel tip');
  private mini = el('canvas');
  private big = el('canvas');
  private mapSheet = el('div', 'sheet');
  private mapNote = el('p', 'mapnote');
  private pauseSheet = el('div', 'sheet');
  private squadButtons: HTMLButtonElement[][] = [];
  private policyButtons = new Map<Policy, HTMLButtonElement>();
  private buildButtons = new Map<BuildingType, HTMLButtonElement>();
  private inputs: { [K in keyof Settings]?: HTMLInputElement[] } = {};
  private toast = { text: '', bad: false, until: 0 };
  private bannerUntil = 0;
  private news: { title: string; text: string }[] = [];
  private orderPings: { at: Vec2; from: number }[] = [];
  private miniAt = 0;
  private siegeSeen = { key: '', from: 0 };
  private cursor: Vec2 | null = null;
  private returnTo: Element | null = null;
  private over = false;

  constructor(private root: HTMLElement, private act: HudActions, private settings: Settings) {
    this.game.hidden = true;
    this.tip.setAttribute('role', 'status');
    this.log.setAttribute('role', 'log');
    this.banner.setAttribute('role', 'status'); this.banner.hidden = true;

    const side = el('div', 'side'), miniButton = button('', () => act.toggleMap(true), 'panel mini');
    miniButton.setAttribute('aria-label', '지휘 지도 열기 (M)');
    this.mini.width = this.mini.height = 400;
    miniButton.append(this.mini);
    const sharePanel = el('div', 'panel'); sharePanel.append(this.share);
    side.append(miniButton, sharePanel, this.log);

    const squads = el('section', 'panel squads'); squads.setAttribute('aria-label', '조와 명령');
    const policy = el('div', 'policy');
    for (const p of Object.keys(POLICY_NAMES) as Policy[]) { const b = button(POLICY_NAMES[p], () => act.setPolicy(p)); this.policyButtons.set(p, b); policy.append(b); }
    squads.append(this.squadList(), this.orderRow(), policy);

    BUILD_MENU.forEach((t, i) => { const b = button('', () => act.pickBuilding(t)); b.dataset.i = String(i + 1); this.buildButtons.set(t, b); this.build.append(b); });
    const low = el('div', 'low'); low.append(this.tip, this.build);

    const mePanel = el('div', 'panel mine'), tools = el('div', 'tools');
    tools.append(button('<kbd>B</kbd> 짓기', () => act.toggleMenu()), button('<kbd>M</kbd> 지도', () => act.toggleMap(true)), button('<kbd>P</kbd> 멈춤', () => act.togglePause(true)));
    mePanel.append(this.me, tools);

    const hide = button('<kbd>G</kbd> 숨기기', () => act.change({ guide: false }));
    this.goal.setAttribute('aria-label', '처음 안내'); this.goal.append(this.goalBody, hide);
    const left = el('div', 'left'), middle = el('div', 'middle');
    left.append(this.top, this.goal); middle.append(this.age, this.siege, this.banner);
    this.game.append(left, middle, side, squads, low, mePanel);
    this.buildMap(); this.buildPause();
    root.append(this.game, this.mapSheet, this.pauseSheet);
  }

  private squadList(): HTMLElement {
    const list = el('div', 'list'), set: HTMLButtonElement[] = [];
    for (let i = 0; i < 4; i++) { const b = button('', e => this.act.selectSquad(i, e.shiftKey), 'squad'); set.push(b); list.append(b); }
    this.squadButtons.push(set);
    return list;
  }
  private orderRow(): HTMLElement {
    const row = el('div', 'orders');
    row.append(button('<kbd>0</kbd> 모두', () => this.act.selectAll()), button('<kbd>Q</kbd> 따라와', () => this.act.orderSelected('follow')), button('<kbd>R</kbd> 알아서 해', () => this.act.orderSelected('auto')));
    return row;
  }

  private buildMap(): void {
    this.big.width = this.big.height = 960;
    this.big.tabIndex = 0;
    this.big.setAttribute('role', 'application');
    this.big.setAttribute('aria-label', '지휘 지도. 화살표로 자리를 옮기고 Enter로 시킵니다');
    const at = (e: MouseEvent): Vec2 => { const r = this.big.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width - 0.5) * WORLD, z: ((e.clientY - r.top) / r.height - 0.5) * WORLD }; };
    this.big.addEventListener('click', e => this.act.orderAt(at(e)));
    this.big.addEventListener('pointermove', e => {
      // 지도가 열릴 때 가만히 있는 마우스에도 이 신호가 온다. 키보드로 고른 자리를 지우지 않게 거른다.
      if (this.cursor && !e.movementX && !e.movementY) return;
      this.cursor = null; this.act.hoverMap(at(e), e.clientX, e.clientY);
    });
    this.big.addEventListener('pointerleave', () => { if (!this.cursor) this.act.hoverMap(null, 0, 0); });
    this.big.addEventListener('blur', () => { if (this.cursor) { this.cursor = null; this.act.hoverMap(null, 0, 0); } });
    this.big.addEventListener('keydown', e => {
      const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
      if (e.code === 'Enter' && this.cursor) { e.stopPropagation(); return this.act.orderAt(this.cursor); }
      if (!move) return;
      e.preventDefault(); e.stopPropagation();
      const c = this.cursor ?? { x: 0, z: 0 }, lim = WORLD / 2 - 2, r = this.big.getBoundingClientRect();
      this.cursor = { x: Math.max(-lim, Math.min(lim, c.x + move[0] * 4)), z: Math.max(-lim, Math.min(lim, c.z + move[1] * 4)) };
      this.act.hoverMap(this.cursor, r.left + (this.cursor.x / WORLD + 0.5) * r.width, r.top + (this.cursor.z / WORLD + 0.5) * r.height);
    });
    const box = el('div', 'card map'), side = el('div', 'mapside'), head = el('div', 'row', '<h2>지휘 지도</h2>');
    head.append(button('<kbd>M</kbd> 닫기', () => this.act.toggleMap(false)));
    const legend = el('div', 'legend', `<span><i class="us"></i>우리</span><span><i class="foe"></i>상대</span>${KINDS.map(k => `<span><i style="background:${RES_COLOR[k]}"></i>${RESOURCE_NAMES[k]}</span>`).join('')}<span><i class="news"></i>최근 사건</span>`);
    side.append(head, el('p', 'dim', '조를 고르고 지도를 누르세요. 커서 옆에 무엇을 할지 먼저 보입니다.'), this.squadList(), this.orderRow(), this.mapNote, legend);
    this.mapNote.setAttribute('role', 'status');
    box.append(this.big, side); this.dialog(this.mapSheet, box, '지휘 지도');
  }

  private buildPause(): void {
    const box = el('div', 'card pause'), head = el('div', 'row', '<h2>잠시 멈춤</h2>'), body = el('div', 'cols');
    const set = el('section', 'options', '<h3>설정</h3>'), keys = el('section', '', `<h3>키 안내</h3><dl class="keys">${KEY_HELP.map(([k, t]) => `<div><dt><kbd>${k}</kbd></dt><dd>${t}</dd></div>`).join('')}</dl>`);
    const go = button('<kbd>P</kbd> 계속하기', () => this.act.togglePause(false), 'go');
    head.append(go);
    set.append(this.range('sens', '마우스 감도', 0.3, 2.5), this.check('sound', '소리 켜기'), this.range('sfx', '효과음', 0, 1), this.range('music', '배경음', 0, 1), this.check('shadows', '그림자 보이기'), this.check('guide', '처음 안내 보이기'),
      button('안내 처음부터 다시 보기', () => { this.act.restartGuide(); this.act.togglePause(false); }));
    body.append(set, keys); box.append(head, body); this.dialog(this.pauseSheet, box, '잠시 멈춤');
  }
  private range(key: 'sens' | 'sfx' | 'music', name: string, min: number, max: number): HTMLElement {
    const label = el('label', 'option', `<span>${name}</span>`), input = el('input');
    Object.assign(input, { type: 'range', min: String(min), max: String(max), step: '0.05' });
    input.addEventListener('input', () => this.act.change({ [key]: Number(input.value) }));
    label.append(input, el('output')); (this.inputs[key] ??= []).push(input);
    return label;
  }
  private check(key: 'sound' | 'shadows' | 'guide', name: string): HTMLElement {
    const label = el('label', 'option check'), input = el('input');
    input.type = 'checkbox';
    input.addEventListener('change', () => this.act.change({ [key]: input.checked }));
    label.append(input, el('span', '', name)); (this.inputs[key] ??= []).push(input);
    return label;
  }
  /** 바뀐 설정을 모든 조절 장치에 되비춘다. */
  showSettings(s: Settings): void {
    this.settings = s;
    for (const [key, list] of Object.entries(this.inputs) as [keyof Settings, HTMLInputElement[]][]) for (const i of list) {
      const v = s[key];
      if (typeof v === 'boolean') i.checked = v;
      else { i.value = String(v); i.nextElementSibling!.textContent = `${Math.round(v * 100)}%`; }
    }
  }

  private dialog(sheet: HTMLElement, box: HTMLElement, name: string): void {
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', name);
    sheet.append(box); sheet.hidden = true;
  }
  /** 창이 열리면 뒤쪽 버튼을 막고 초점을 창 안으로 옮긴다. */
  private reveal(sheet: HTMLElement, open: boolean, focus: string): void {
    if (sheet.hidden !== open) return;
    sheet.hidden = !open;
    if (open) { this.returnTo = document.activeElement; this.game.inert = true; sheet.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true }); return; }
    if (this.over) return; // 끝 화면이 이미 초점을 가지고 있다.
    this.game.inert = !this.mapSheet.hidden || !this.pauseSheet.hidden;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (this.returnTo instanceof HTMLElement && this.game.contains(this.returnTo)) this.returnTo.focus();
    this.returnTo = null;
  }

  showStart(): void {
    const s = el('div', 'sheet'), card = el('div', 'card start', '<h1>첫불</h1><p>작은 불씨에서 시작해 터전을 넓히세요. 직접 일하고 싸우면서, 24명의 시민을 이끕니다.</p>');
    let pick: FactionId = 'neoul';
    const grid = el('div', 'factions'), buttons = new Map<FactionId, HTMLButtonElement>();
    const mark = () => buttons.forEach((b, id) => b.setAttribute('aria-pressed', String(id === pick)));
    for (const [id, f] of Object.entries(FACTIONS) as [FactionId, (typeof FACTIONS)[FactionId]][]) {
      const b = button(`<b>${f.name}</b><span class="dim">${f.motto}</span>`, () => { pick = id; mark(); });
      b.style.setProperty('--c', f.color); buttons.set(id, b); grid.append(b);
    }
    mark();
    let level: Difficulty = 'easy';
    const levels = el('div', 'levels'), levelButtons = new Map<Difficulty, HTMLButtonElement>();
    levels.setAttribute('role', 'group'); levels.setAttribute('aria-label', '상대의 세기');
    const markLevel = () => levelButtons.forEach((b, id) => b.setAttribute('aria-pressed', String(id === level)));
    for (const [id, name] of Object.entries(DIFFICULTY_NAMES) as [Difficulty, string][]) { const b = button(`상대 ${name}`, () => { level = id; markLevel(); }); levelButtons.set(id, b); levels.append(b); }
    markLevel();
    const go = button('시작하기', () => { s.remove(); this.game.hidden = false; this.act.start(pick, level); }, 'go');
    card.append(grid, levels, this.check('guide', '처음이에요. 하나씩 알려 주세요'), go, el('p', 'dim', '이름과 진영은 임시안입니다.'));
    s.append(card); this.root.append(s);
    this.showSettings(this.settings);
    go.focus();
  }

  notify(text: string, bad = true): void { this.toast = { text, bad, until: performance.now() + 2600 }; }
  /** 큰 소식. 시대와 공방전 소식이 겹치면 차례로 보여 준다. */
  announce(news: { title: string; text: string }): void { this.news.push(news); }
  private showNews(now: number): void {
    if (now < this.bannerUntil) return;
    const next = this.news.shift();
    this.banner.hidden = !next;
    if (!next) return;
    set(this.banner, `<b>${next.title}</b><span>${next.text}</span>`);
    this.bannerUntil = now + 3600;
  }
  /** 명령이 먹힌 조와 자리를 눈에 띄게 한다. */
  confirmOrder(indexes: number[], at?: Vec2): void {
    if (at) this.orderPings.push({ at: { ...at }, from: performance.now() });
    for (const group of this.squadButtons) for (const i of indexes) group[i].animate([{ boxShadow: 'inset 0 0 0 99px rgb(255 179 71 / .75)' }, { boxShadow: 'inset 0 0 0 99px rgb(255 179 71 / 0)' }], { duration: 650, easing: 'ease-out' });
  }

  update(state: GameState, hero: Unit, v: HudView): void {
    const civ = state.civs[hero.civId], f = FACTIONS[civ.factionId], now = performance.now();
    this.root.style.setProperty('--civ', f.color);
    const people = state.units.filter(u => u.civId === civ.id && !u.hero).length;
    set(this.top, `<b class="name">${f.name}</b>${KINDS.map(k => `<span class="res"><i style="background:${RES_COLOR[k]}"></i>${RESOURCE_NAMES[k]} <strong>${Math.floor(civ.stock[k])}</strong></span>`).join('')}<span class="res">시민 <strong>${people}</strong></span>`);
    this.updateAge(state, civ);
    this.updateSiege(state);
    this.showNews(now);
    set(this.share, state.civs.map(c => { const s = tileShare(state, c.id), g = FACTIONS[c.factionId]; return `<div><span>${g.name}</span><div class="land"><i style="width:${(s * 100).toFixed(1)}%;background:${g.color}"></i><u style="left:${TERRITORY_WIN * 100}%"></u></div><b>${Math.round(s * 100)}%</b></div>`; }).join('') + `<p class="dim">영토 ${Math.round(TERRITORY_WIN * 100)}%를 먼저 채우면 승리</p>`);
    const events = state.events.filter(e => e.civId === null || e.civId === civ.id);
    // 공방전과 우리 시대 소식은 가운데에 크게 띄우므로 목록에서는 뺀다.
    const news = events.filter(e => state.time - e.time < 9 && e.kind !== 'siege' && !(e.kind === 'era' && e.by === civ.id)).slice(-4);
    set(this.log, news.map(e => `<div${e.kind === 'attacked' ? ' class="bad"' : ''}>${e.text}</div>`).join(''));

    this.updateGoal(v);
    for (const group of this.squadButtons) group.forEach((b, i) => this.updateSquad(b, i, v));
    this.policyButtons.forEach((b, p) => b.setAttribute('aria-pressed', String(civ.policy === p)));
    this.build.hidden = !v.menu && !v.placing;
    if (!this.build.hidden) this.buildButtons.forEach((b, t) => {
      const spec = BUILDINGS[t], cost = KINDS.filter(k => spec.cost[k] > 0).map(k => `<span class="${civ.stock[k] < spec.cost[k] ? 'short' : ''}">${RESOURCE_NAMES[k]} ${spec.cost[k]}</span>`).join(' ');
      const locked = !!buildingLock(state, civ.id, t), why = civ.era < spec.era ? `'${ERA_NAMES[spec.era]}' 시대부터` : `지금은 ${buildingLimit(t, civ.era)}개까지`;
      b.classList.toggle('locked', locked);
      set(b, `<span><kbd>${b.dataset.i}</kbd> <b>${spec.name}</b></span><span class="dim">${locked ? why : spec.desc}</span><span class="cost">${cost}</span>`);
      b.setAttribute('aria-pressed', String(v.placing === t));
    });

    const down = hero.activity === 'down';
    const load = hero.carry ? `${RESOURCE_NAMES[hero.carry.kind]} ${Math.floor(hero.carry.amount)}/20` : '빈손';
    set(this.me, `<div class="row"><b>나</b><span>${down ? `${Math.max(0, Math.ceil(hero.reviveAt - state.time))}초 뒤 일어남` : load}</span></div><div class="hp" role="img" aria-label="체력 ${Math.round((hero.hp / hero.maxHp) * 100)}%"><i style="width:${(hero.hp / hero.maxHp) * 100}%"></i></div>`);

    const live = now < this.toast.until ? this.toast : null;
    const place = v.placing && (v.placeProblem ?? `클릭하거나 Enter를 눌러 ${BUILDINGS[v.placing].name} 짓기${canTurn(v.placing) ? ' · <kbd>R</kbd> 돌리기' : ''} · <kbd>Esc</kbd> 그만두기`);
    const text = place || live?.text || v.hint;
    this.tip.hidden = !text; set(this.tip, text);
    this.tip.classList.toggle('bad', place ? !!v.placeProblem : !!live?.bad);

    set(this.mapNote, live?.text ?? ''); this.mapNote.classList.toggle('bad', !!live?.bad);
    this.reveal(this.mapSheet, v.map, 'canvas');
    this.reveal(this.pauseSheet, v.paused, '.go');
    if (now - this.miniAt > 90 || v.map) {
      this.miniAt = now;
      this.orderPings = this.orderPings.filter(p => now - p.from < 900);
      const pings: Ping[] = [
        ...events.filter(e => e.at).map(e => ({ at: e.at!, age: (state.time - e.time) / 12, kind: e.kind === 'attacked' ? 'danger' as const : 'news' as const })),
        ...this.orderPings.map(p => ({ at: p.at, age: (now - p.from) / 900, kind: 'order' as const })),
      ].filter(p => p.age < 1);
      const view: MapView = { hero, look: v.look, chosen: new Set([...v.selected].map(i => v.squads[i]?.squad.id)), pings, goal: v.goal?.at ?? null, aim: v.aims };
      if (v.map) drawMap(this.big.getContext('2d')!, state, view, false);
      else drawMap(this.mini.getContext('2d')!, state, view, true);
    }
  }

  private updateSquad(b: HTMLButtonElement, i: number, v: HudView): void {
    const s = v.squads[i];
    b.hidden = !s;
    if (!s) return;
    set(b, `<kbd>${i + 1}</kbd><b>${s.squad.name}</b><span class="pips" aria-hidden="true">${s.pips.map(p => `<i class="${p}"></i>`).join('')}</span><span class="count">${s.up}/${s.pips.length}명</span><span class="do">${s.doing}</span>${s.note ? `<em>${s.note}</em>` : ''}`);
    b.dataset.alert = s.alert;
    b.setAttribute('aria-pressed', String(v.selected.has(i)));
  }

  private updateAge(state: GameState, civ: Civ): void {
    const eras = [0, 1, 2] as Era[], done = Math.floor(Math.min(1, Math.max(0, civ.research)) * 100), last = civ.era === 2;
    const track = eras.map(e => `${e ? `<li class="way"><i style="width:${civ.era >= e ? 100 : civ.era === e - 1 ? done : 0}%"></i></li>` : ''}<li class="fire${civ.era >= e ? ' lit' : ''}${civ.era === e ? ' now' : ''}">${ERA_NAMES[e]}</li>`).join('');
    set(this.age, `<div class="time"><b>${clock(MATCH_SECONDS - state.time)}</b><span>남은 시간</span></div><div class="track"><ol aria-hidden="true">${track}</ol><span>${last ? `${ERA_NAMES[2]} 시대, 마지막 시대입니다` : `${ERA_NAMES[civ.era]} 시대, ${ERA_NAMES[(civ.era + 1) as Era]}까지 ${done}%`}</span></div>`);
  }

  private updateSiege(state: GameState): void {
    const { phase, until, round } = state.siege, left = until - state.time, key = `${phase}:${round}:${until}`;
    if (this.siegeSeen.key !== key) this.siegeSeen = { key, from: state.time };
    this.siege.hidden = left <= 0;
    if (left <= 0) return;
    this.siege.dataset.phase = phase;
    const text = { peace: '다음 공방전 예고까지', warning: '공방전 시작까지', active: '공방전 끝까지' }[phase];
    const part = Math.max(0, Math.min(1, left / Math.max(1, until - this.siegeSeen.from)));
    set(this.siege, `<span>${text}</span><b>${clock(left)}</b><i style="transform:scaleX(${part.toFixed(3)})"></i>`);
  }

  private updateGoal(v: HudView): void {
    this.goal.hidden = !v.goal && !v.goalsDone;
    if (v.goal) {
      const g = v.goal;
      set(this.goalBody, `<div class="row"><b>${g.title}</b><span class="steps" role="img" aria-label="${g.total}개 중 ${g.n}번째">${Array.from({ length: g.total }, (_, i) => `<i class="${i < g.n - 1 ? 'done' : i === g.n - 1 ? 'now' : ''}"></i>`).join('')}</span></div><p>${g.html}</p><div class="bar"><i style="width:${Math.round(Math.min(1, g.progress) * 100)}%"></i></div>`);
    } else if (v.goalsDone) set(this.goalBody, '<div class="row"><b>첫걸음을 마쳤습니다</b></div><p>이제 봉화대를 늘려 터전을 넓히세요. <kbd>P</kbd>에서 안내를 다시 볼 수 있습니다.</p>');
  }

  showEnd(state: GameState, civId: number, again: () => void): void {
    const won = state.winner === civId, s = el('div', 'sheet');
    const card = el('div', 'card', `<h1>${won ? '승리' : '패배'}</h1><p>${FACTIONS[state.civs[state.winner!].factionId].name}: ${state.winReason}.</p><p class="dim">걸린 시간 ${clock(state.time)}, 우리 영토 ${Math.round(tileShare(state, civId) * 100)}%</p>`);
    const b = button('다시 하기', again, 'go');
    card.append(b); this.dialog(s, card, won ? '승리' : '패배'); s.hidden = false;
    this.over = this.game.inert = true; this.root.append(s); b.focus();
  }
}
