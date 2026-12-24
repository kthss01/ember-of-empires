import './style.css';
import { BUILDINGS, FACTIONS, GRID, MATCH_SECONDS, POLICY_NAMES, RESOURCE_NAMES, WORLD } from '../sim/config';
import { describeOrder } from '../sim/orders';
import { tileShare } from '../sim/territory';
import type { BuildingType, FactionId, GameState, Policy, ResourceKind, Unit, Vec2 } from '../sim/types';
import { drawTerritory } from '../render/terrain';

export const RES_COLOR: Record<ResourceKind, string> = { wood: '#a87443', stone: '#a9b0b3', food: '#e0607e' };
export const BUILD_MENU: BuildingType[] = ['storehouse', 'house', 'barracks', 'outpost', 'tower'];

export interface HudActions {
  selectSquad(index: number): void;
  orderSelected(kind: 'follow' | 'auto'): void;
  orderAt(at: Vec2): void;
  setPolicy(p: Policy): void;
  pickBuilding(t: BuildingType): void;
  toggleMap(open: boolean): void;
  start(faction: FactionId): void;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}
/** 내용이 바뀔 때만 DOM을 고친다. */
function set(e: HTMLElement, html: string): void { if (e.dataset.v !== html) { e.dataset.v = html; e.innerHTML = html; } }
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Hud {
  private game = el('div');
  private top = el('div', 'panel top');
  private clock = el('div', 'panel clock');
  private log = el('div', 'log');
  private hero = el('div', 'panel hero');
  private squads = el('div', 'panel squads');
  private squadButtons: HTMLButtonElement[] = [];
  private policyButtons = new Map<Policy, HTMLButtonElement>();
  private build = el('div', 'panel build');
  private buildButtons = new Map<BuildingType, HTMLButtonElement>();
  private tip = el('div', 'panel tip');
  private sheet = el('div', 'sheet');
  private map = el('canvas');
  private mapSquads = el('div', 'mapbar');
  private toastUntil = 0;
  private toast = '';

  constructor(private root: HTMLElement, private act: HudActions) {
    this.game.hidden = true;
    this.tip.setAttribute('role', 'status');
    const orders = el('div', 'orders');
    orders.append(this.button('<kbd>Q</kbd> 나를 따라와', () => act.orderSelected('follow')), this.button('<kbd>R</kbd> 알아서 해', () => act.orderSelected('auto')));
    const list = el('div', ''); list.style.cssText = 'display:grid;gap:6px';
    for (let i = 0; i < 4; i++) { const b = this.button('', () => act.selectSquad(i)); b.classList.add('squad'); this.squadButtons.push(b); list.append(b); }
    const policy = el('div', 'policy');
    for (const p of Object.keys(POLICY_NAMES) as Policy[]) { const b = this.button(POLICY_NAMES[p], () => act.setPolicy(p)); this.policyButtons.set(p, b); policy.append(b); }
    this.squads.append(list, orders, policy);
    BUILD_MENU.forEach((t, i) => { const b = this.button('', () => act.pickBuilding(t)); b.dataset.i = String(i + 1); this.buildButtons.set(t, b); this.build.append(b); });
    this.map.width = this.map.height = 720;
    const box = el('div', 'map');
    const head = el('div', 'row', '<h2>지휘 지도</h2>');
    head.append(this.button('<kbd>M</kbd> 닫기', () => act.toggleMap(false)));
    box.append(head, this.mapSquads, this.map, el('div', 'dim', '조를 고르고 지도를 누르세요. 자원, 공사장, 적을 누르면 직업에 맞게 일합니다.'));
    this.sheet.append(box); this.sheet.hidden = true;
    this.map.addEventListener('click', e => {
      const r = this.map.getBoundingClientRect();
      act.orderAt({ x: ((e.clientX - r.left) / r.width - 0.5) * WORLD, z: ((e.clientY - r.top) / r.height - 0.5) * WORLD });
    });
    this.game.append(this.top, this.clock, this.log, this.squads, this.build, this.hero, this.tip, this.sheet);
    root.append(this.game);
  }

  private button(html: string, click: () => void): HTMLButtonElement {
    const b = el('button', '', html);
    b.type = 'button';
    b.addEventListener('click', () => { click(); b.blur(); });
    return b;
  }

  showStart(): void {
    const s = el('div', 'sheet'), card = el('div', 'card', '<h1>첫불</h1><p>작은 불씨에서 시작해 터전을 넓히세요. 직접 일하고 싸우면서, 24명의 시민을 이끕니다.</p>');
    let pick: FactionId = 'neoul';
    const grid = el('div', 'factions'), buttons = new Map<FactionId, HTMLButtonElement>();
    const mark = () => buttons.forEach((b, id) => b.setAttribute('aria-pressed', String(id === pick)));
    for (const [id, f] of Object.entries(FACTIONS) as [FactionId, (typeof FACTIONS)[FactionId]][]) {
      const b = this.button(`<b>${f.name}</b><br><span class="dim">${f.motto}</span>`, () => { pick = id; mark(); });
      b.style.setProperty('--c', f.color); buttons.set(id, b); grid.append(b);
    }
    mark();
    const go = this.button('시작하기', () => { s.remove(); this.game.hidden = false; this.act.start(pick); });
    go.classList.add('go');
    card.append(grid, go, el('p', 'dim', '이름과 진영은 임시안입니다.'));
    s.append(card); this.root.append(s);
  }

  notify(text: string): void { this.toast = text; this.toastUntil = performance.now() + 2600; }

  update(state: GameState, hero: Unit, ui: { selected: number | null; placing: BuildingType | null; placeProblem: string | null; menu: boolean; map: boolean; hint: string }): void {
    const civ = state.civs[hero.civId], f = FACTIONS[civ.factionId];
    this.root.style.setProperty('--civ', f.color);
    const npcs = state.units.filter(u => u.civId === civ.id && !u.hero);
    const kinds: ResourceKind[] = ['wood', 'stone', 'food'];
    set(this.top, `<b>${f.name}</b>${kinds.map(k => `<span class="res"><i style="background:${RES_COLOR[k]}"></i>${RESOURCE_NAMES[k]} <strong>${Math.floor(civ.stock[k])}</strong></span>`).join('')}<span>시민 <strong>${npcs.length}</strong></span>`);
    const shares = state.civs.map(c => ({ c, s: tileShare(state, c.id) }));
    set(this.clock, `<div class="row"><b>남은 시간</b><b>${clock(Math.max(0, MATCH_SECONDS - state.time))}</b></div><div class="share">${shares.map(x => `<div style="width:${x.s * 100}%;background:${FACTIONS[x.c.factionId].color}"></div>`).join('')}</div>${shares.map(x => `<div class="row dim"><span>${FACTIONS[x.c.factionId].name}</span><span>영토 ${Math.round(x.s * 100)}%</span></div>`).join('')}`);
    set(this.log, state.events.filter(e => (e.civId === null || e.civId === civ.id) && state.time - e.time < 9).slice(-4).map(e => `<div>${e.text}</div>`).join(''));
    const squads = state.squads.filter(s => s.civId === civ.id);
    this.squadButtons.forEach((b, i) => {
      const s = squads[i];
      const n = npcs.filter(u => u.squadId === s.id), up = n.filter(u => u.activity !== 'down').length;
      set(b, `<kbd>${i + 1}</kbd><b>${s.name}</b><span>${up}/${n.length}명</span><span class="dim">${describeOrder(s.order)}</span>`);
      b.setAttribute('aria-pressed', String(ui.selected === i));
    });
    this.policyButtons.forEach((b, p) => b.setAttribute('aria-pressed', String(civ.policy === p)));
    this.build.hidden = !ui.menu && !ui.placing;
    this.buildButtons.forEach((b, t) => {
      const spec = BUILDINGS[t];
      const cost = (['wood', 'stone'] as const).map(k => `<span class="${civ.stock[k] < spec.cost[k] ? 'short' : ''}">${RESOURCE_NAMES[k]} ${spec.cost[k]}</span>`).join(' ');
      set(b, `<span><kbd>${b.dataset.i}</kbd> <b>${spec.name}</b></span><span class="dim">${spec.desc}</span><span class="cost">${cost}</span>`);
      b.setAttribute('aria-pressed', String(ui.placing === t));
    });
    const down = hero.activity === 'down';
    const carry = hero.carry ? `${RESOURCE_NAMES[hero.carry.kind]} ${Math.floor(hero.carry.amount)}/20 운반 중` : '빈손';
    set(this.hero, `<div class="row"><b>나</b><span class="dim">${down ? `${Math.ceil(hero.reviveAt - state.time)}초 뒤 일어남` : carry}</span></div><div class="hp"><div style="width:${(hero.hp / hero.maxHp) * 100}%"></div></div><div class="keys"><span><kbd>WASD</kbd> 이동</span><span><kbd>Shift</kbd> 달리기</span><span><kbd>E</kbd> 일하기</span><span><kbd>F</kbd> 공격</span><span><kbd>B</kbd> 짓기</span><span><kbd>M</kbd> 지휘 지도</span></div>`);
    const toast = performance.now() < this.toastUntil ? this.toast : '';
    const text = ui.placing ? ui.placeProblem ?? `클릭하거나 Enter를 눌러 ${BUILDINGS[ui.placing].name} 짓기 (Esc 취소)` : toast || ui.hint;
    this.tip.hidden = !text; set(this.tip, text);
    this.tip.classList.toggle('bad', !!ui.placing && !!ui.placeProblem);
    this.sheet.hidden = !ui.map;
    if (ui.map) this.drawMap(state, hero, squads.map((s, i) => ({ id: s.id, i, name: s.name })), ui.selected);
  }

  private drawMap(state: GameState, hero: Unit, squads: { id: number; i: number; name: string }[], selected: number | null): void {
    if (!this.mapSquads.childElementCount) for (const s of squads) this.mapSquads.append(this.button(`<kbd>${s.i + 1}</kbd> ${s.name}`, () => this.act.selectSquad(s.i)));
    [...this.mapSquads.children].forEach((b, i) => b.setAttribute('aria-pressed', String(selected === i)));
    const g = this.map.getContext('2d')!, S = this.map.width, p = (v: number) => (v / WORLD + 0.5) * S;
    g.fillStyle = '#6e8a5c'; g.fillRect(0, 0, S, S);
    g.strokeStyle = 'rgb(255 255 255 / .06)'; g.lineWidth = 1;
    for (let i = 1; i < GRID; i++) { g.beginPath(); g.moveTo((i * S) / GRID, 0); g.lineTo((i * S) / GRID, S); g.moveTo(0, (i * S) / GRID); g.lineTo(S, (i * S) / GRID); g.stroke(); }
    drawTerritory(g, state, S, 0.3, 4, false);
    for (const n of state.nodes) { g.fillStyle = RES_COLOR[n.kind]; g.beginPath(); g.arc(p(n.pos.x), p(n.pos.z), 4.5, 0, 7); g.fill(); }
    for (const b of state.buildings) {
      const r = (BUILDINGS[b.type].radius / WORLD) * S * 1.1, x = p(b.pos.x), y = p(b.pos.z);
      g.fillStyle = FACTIONS[state.civs[b.civId].factionId].color; g.strokeStyle = '#f4eee0'; g.lineWidth = 2;
      g.globalAlpha = b.progress < 1 ? 0.55 : 1;
      g.fillRect(x - r, y - r, r * 2, r * 2); g.strokeRect(x - r, y - r, r * 2, r * 2); g.globalAlpha = 1;
      if (b.type === 'hall' || b.type === 'outpost') { g.fillStyle = '#ffb347'; g.beginPath(); g.arc(x, y, r * 0.45, 0, 7); g.fill(); }
    }
    const chosen = selected === null ? null : squads[selected]?.id;
    for (const u of state.units) {
      if (u.hero || u.activity === 'down') continue;
      g.fillStyle = u.squadId === chosen ? '#fff4d2' : FACTIONS[state.civs[u.civId].factionId].color;
      g.strokeStyle = '#182628'; g.lineWidth = 1.5; g.beginPath(); g.arc(p(u.pos.x), p(u.pos.z), 5, 0, 7); g.fill(); g.stroke();
    }
    g.save(); g.translate(p(hero.pos.x), p(hero.pos.z)); g.rotate(Math.PI - hero.facing);
    g.fillStyle = '#ffb347'; g.strokeStyle = '#182628'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.fill(); g.stroke(); g.restore();
    const o = state.squads.find(s => s.id === chosen)?.order;
    if (o && 'at' in o && o.at) { g.strokeStyle = '#fff4d2'; g.lineWidth = 3; g.beginPath(); g.arc(p(o.at.x), p(o.at.z), 14, 0, 7); g.stroke(); }
  }

  showEnd(state: GameState, civId: number, again: () => void): void {
    const won = state.winner === civId, s = el('div', 'sheet');
    const card = el('div', 'card', `<h1>${won ? '승리' : '패배'}</h1><p>${FACTIONS[state.civs[state.winner!].factionId].name}: ${state.winReason}.</p><p class="dim">걸린 시간 ${clock(state.time)}, 우리 영토 ${Math.round(tileShare(state, civId) * 100)}%</p>`);
    const b = this.button('다시 하기', again); b.classList.add('go');
    card.append(b); s.append(card); this.root.append(s);
  }
}
