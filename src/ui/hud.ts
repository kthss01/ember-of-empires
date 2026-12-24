import './style.css';
import { titleHtml } from './title';
import { BUILDINGS, DAY, DIFFICULTY_NAMES, ERA_NAMES, ERAS, FACTIONS, HERO, JOBS, MATCH_SECONDS, SIEGE, SURVIVAL, TERRITORY_WIN, TRAITS } from '../sim/config';
import { eraProblem, studyRate } from '../sim/era';
import { GOOD_NAMES, MATERIALS, RAW } from '../sim/goods';
import { AMMO, DISHES, GRADES, ITEMS, NPCS, SKILL_LEVEL, SKILLS, skillsFor, VEHICLES, WEAPONS } from '../sim/items';
import { carryMax, weaponOf } from '../sim/stats';
import { techCost, TECH_IDS, TECHS, techsOf } from '../sim/techs';
import { landGains, tileShare } from '../sim/territory';
import type { Building, BuildingType, Civ, Cost, Difficulty, FactionId, GameState, Good, Mode, Unit, Vec2 } from '../sim/types';
import { dist } from '../sim/util';
import { cultureRate } from '../sim/victory';
import type { SquadView } from './command';
import { button, clock, el, patch, set } from './dom';
import { drawMap, type MapView, type Ping } from './draw-map';
import { ERA_LIST, eraCost, flowOf, JUMP, lacks, nextEra, rateText, type ClaimView } from './flow';
import type { GoalView } from './guide';
import { buildingIcon, dishIcon, goodIcon, itemIcon, jobIcon, skillIcon, uiIcon, unitIcon, vehicleIcon, type IconName } from './icons';
import { MapSheet } from './map-sheet';
import { canTurn } from './overlay';
import { PauseSheet } from './pause-sheet';
import { dayView, gradeColor, landView, masteryView, otherWeapon, quickDish, usefulGoods } from './read';
import type { Settings } from './settings';
import type { WinId } from './windows';
import { stageHtml } from './windows';

export interface HudActions {
  /** add면 이미 고른 조에 더하거나 뺀다. */
  selectSquad(index: number, add: boolean): void;
  selectAll(): void;
  orderSelected(kind: 'follow' | 'auto'): void;
  orderAt(at: Vec2): void;
  /** 지도 위에서 가리킨 곳. 벗어나면 null */
  hoverMap(at: Vec2 | null, x: number, y: number): void;
  toggleWindow(id: WinId): void;
  toggleMap(open: boolean): void;
  togglePause(open: boolean): void;
  change(patch: Partial<Settings>): void;
  restartGuide(): void;
  skill(slot: number): void;
  drink(): void;
  eat(): void;
  swap(): void;
  start(faction: FactionId, difficulty: Difficulty, mode: Mode): void;
}

/** 화면 가운데가 가리키는 것 */
export type Target = { kind: 'unit'; unit: Unit; safe: boolean } | { kind: 'building'; building: Building; safe: boolean };
export interface Prompt { html: string; bad?: boolean }
export interface HudView {
  selected: Set<number>;
  squads: SquadView[];
  placing: BuildingType | null;
  placeProblem: string | null;
  /** 지으려는 것과 아직 더 드는 자재 */
  pinned: { name: string; cost: Cost } | null;
  /** 봉화대를 놓으려는 자리에서 새로 얻는 땅 */
  claim: ClaimView | null;
  window: WinId | null;
  map: boolean;
  paused: boolean;
  prompts: Prompt[];
  site: Building | null;
  target: Target | null;
  goal: GoalView | null;
  goalsDone: boolean;
  look: Vec2;
  aims: Vec2[];
  /** 마우스를 붙잡지 않아 화면을 눌러야 이어지는 때 */
  loose: boolean;
}

const TOOLS: [string, IconName, string, (a: HudActions) => void][] = [
  ['B', 'auto', '짓기', a => a.toggleWindow('build')], ['I', 'bag', '가방', a => a.toggleWindow('bag')], ['T', 'book', '기술', a => a.toggleWindow('tech')], ['J', 'follow', '직업', a => a.toggleWindow('job')],
  ['L', 'trophy', '승리', a => a.toggleWindow('victory')], ['M', 'map', '지도', a => a.toggleMap(true)], ['P', 'gear', '멈춤', a => a.togglePause(true)],
];

export class Hud {
  private game = el('div', 'hud');
  private stock = el('div', 'goods');
  private lack = el('p', 'lack');
  private scout = el('div', 'panel scout');
  private more = button('', () => { this.wide = !this.wide; this.drawn = 0; }, 'more');
  private wide = false;
  private age = el('div', 'panel age');
  private siege = el('div', 'panel siege');
  private banner = el('div', 'banner');
  private target = el('div', 'panel target');
  private share = el('div', 'share');
  private land = el('div', 'land-now');
  private dial = el('div', 'dial');
  private log = el('div', 'log');
  private goal = el('section', 'panel goal');
  private goalBody = el('div');
  private self = el('div', 'panel self');
  private squads = el('section', 'panel squads');
  private squadButtons: HTMLButtonElement[] = [];
  private deck = el('div', 'panel deck');
  private slots = el('div', 'slots');
  private hpFill!: HTMLElement; private hpLag!: HTMLElement; private hpText!: HTMLElement; private stFill!: HTMLElement;
  private site = el('div', 'panel site');
  private tip = el('div', 'panel tip');
  private gains = el('div', 'gains');
  private toolRow = el('div', 'tools');
  private mini = el('canvas');
  private map: MapSheet;
  private pause: PauseSheet;
  private toast = { text: '', bad: false, until: 0 };
  private bannerUntil = 0;
  private news: { title: string; text: string }[] = [];
  private orderPings: { at: Vec2; from: number }[] = [];
  private miniAt = 0;
  private drawn = 0;
  private siegeSeen = { key: '', from: 0 };
  private last = new Map<Good, number>();
  private changed: { good: Good; at: number }[] = [];
  /** 방금 한꺼번에 바뀐 양. 잠깐 수 옆에 띄운다. */
  private jumps = new Map<Good, { amount: number; at: number }>();
  private flow: { at: number; key: string; rate: Cost } = { at: -Infinity, key: '', rate: {} };
  private gainRows = new Map<Good, { node: HTMLElement; amount: number; until: number }>();
  private over = false;

  constructor(private root: HTMLElement, private act: HudActions, private settings: Settings) {
    this.game.hidden = true;
    this.tip.setAttribute('role', 'status'); this.log.setAttribute('role', 'log');
    this.banner.setAttribute('role', 'status'); this.banner.hidden = true;

    const side = el('div', 'side'), miniButton = button('', () => act.toggleMap(true), 'panel mini');
    miniButton.setAttribute('aria-label', '지휘 지도 열기 (M)');
    this.mini.width = this.mini.height = 360;
    miniButton.append(this.mini);
    const place = el('div', 'panel where'); place.append(this.dial, this.land, this.share);
    side.append(miniButton, place, this.log);

    this.squads.setAttribute('aria-label', '용병과 명령');
    const list = el('div', 'list'), row = el('div', 'orders');
    for (let i = 0; i < 4; i++) { const b = button('', e => act.selectSquad(i, e.shiftKey), 'squad'); this.squadButtons.push(b); list.append(b); }
    row.append(button('<kbd>Z</kbd> 고르기', () => act.selectAll()), button('<kbd>C</kbd> 따라와', () => act.orderSelected('follow')), button('<kbd>V</kbd> 알아서', () => act.orderSelected('auto')));
    this.squads.append(list, row, el('p', 'dim', '<kbd>X</kbd> 가리킨 곳으로 보내기'));

    this.deck.innerHTML = '<div class="bars"><div class="hp" role="img"><u></u><i></i><span></span></div><div class="stamina"><i></i></div></div>';
    this.hpFill = this.deck.querySelector('.hp i')!; this.hpLag = this.deck.querySelector('.hp u')!; this.hpText = this.deck.querySelector('.hp span')!; this.stFill = this.deck.querySelector('.stamina i')!;
    this.deck.append(this.slots);
    this.slots.addEventListener('click', e => {
      const what = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-do]')?.dataset.do : undefined;
      if (what === 'drink') act.drink(); else if (what === 'eat') act.eat(); else if (what === 'swap') act.swap(); else if (what) act.skill(Number(what));
    });

    for (const [key, icon, name, run] of TOOLS) { const b = button(`${uiIcon(icon)}<kbd>${key}</kbd><span>${name}</span>`, () => run(act)); b.dataset.key = key; this.toolRow.append(b); }

    const hide = button('<kbd>G</kbd> 숨기기', () => act.change({ guide: false }));
    this.goal.setAttribute('aria-label', '처음 안내'); this.goal.append(this.goalBody, hide);
    const left = el('div', 'left'), middle = el('div', 'middle'), low = el('div', 'low'), corner = el('div', 'corner'), top = el('div', 'panel stock');
    top.append(this.stock, this.lack, this.more);
    left.append(top, this.goal); middle.append(this.age, this.siege, this.target, this.banner); low.append(this.scout, this.site, this.tip, this.deck); corner.append(this.squads, this.self);
    this.game.append(left, middle, side, corner, low, this.gains, this.toolRow);
    this.map = new MapSheet(act); this.pause = new PauseSheet(act);
    root.append(this.game, this.map.root, this.pause.root);
  }

  showSettings(s: Settings): void { this.settings = s; this.pause.show(s); }
  notify(text: string, bad = true): void { this.toast = { text, bad, until: performance.now() + 2600 }; this.drawn = 0; }
  /** 큰 소식. 시대와 공방전 소식이 겹치면 차례로 보여 준다. */
  announce(news: { title: string; text: string }): void { if (this.news.length < 4) this.news.push(news); }
  private showNews(now: number): void {
    if (now < this.bannerUntil) return;
    const next = this.news.shift();
    this.banner.hidden = !next;
    if (!next) return;
    set(this.banner, `<b>${next.title}</b><span>${next.text}</span>`);
    this.bannerUntil = now + 3400;
  }
  /** 명령이 먹힌 조와 자리를 눈에 띄게 한다. */
  confirmOrder(indexes: number[], at?: Vec2): void {
    if (at) this.orderPings.push({ at: { ...at }, from: performance.now() });
    for (const i of indexes) this.squadButtons[i]?.animate([{ boxShadow: 'inset 0 0 0 99px rgb(255 179 71 / .75)' }, { boxShadow: 'inset 0 0 0 99px rgb(255 179 71 / 0)' }], { duration: 650, easing: 'ease-out' });
  }
  /** 얻은 자원을 화면 옆에 쌓아 보여 준다. 같은 자원은 한 줄에 더한다. */
  gain(good: Good, amount: number): void {
    let r = this.gainRows.get(good);
    if (!r) { r = { node: el('div'), amount: 0, until: 0 }; this.gains.append(r.node); this.gainRows.set(good, r); }
    r.amount += amount; r.until = performance.now() + 2400;
    set(r.node, `${goodIcon(good)}<b>+${Math.round(r.amount)}</b> ${GOOD_NAMES[good]}`);
    r.node.animate([{ scale: 1.18 }, { scale: 1 }], { duration: 180 });
  }
  /** 스킬이 막혔을 때 그 칸을 흔든다. */
  refuse(slot: string): void { this.slots.querySelector(`[data-do="${slot}"]`)?.animate([{ translate: '-3px' }, { translate: '3px' }, { translate: '0' }], { duration: 160 }); }

  update(state: GameState, hero: Unit, v: HudView): void {
    const now = performance.now();
    this.map.reveal(v.map, this.game, this.over); this.pause.reveal(v.paused, this.game, this.over);
    if (v.map || now - this.miniAt > 110) this.drawMaps(state, hero, v, now);
    if (now - this.drawn < 90) return;
    this.drawn = now;
    const civ = state.civs[hero.civId], duel = state.mode === 'duel';
    this.root.style.setProperty('--civ', FACTIONS[civ.factionId].color);
    this.game.classList.toggle('duel', duel); this.game.classList.toggle('busy', !!v.window);
    for (const [good, r] of this.gainRows) if (now > r.until) { r.node.remove(); this.gainRows.delete(good); }
    if (!duel) { this.updateStock(state, civ, v, now); this.updateAge(state, civ); this.updateSiege(state); this.updateGoal(v); }
    else { this.goal.hidden = this.siege.hidden = true; }
    this.showNews(now);
    this.updateWhere(state, hero);
    // 공방전과 우리 시대 소식은 가운데에 크게 띄우므로 목록에서는 뺀다.
    const news = state.events.filter(e => (e.civId === null || e.civId === civ.id) && state.time - e.time < 9 && e.kind !== 'siege' && !(e.kind === 'era' && e.by === civ.id)).slice(-4);
    set(this.log, news.map(e => `<div${e.kind === 'attacked' || e.kind === 'raid' ? ' class="bad"' : ''}>${e.text}</div>`).join(''));
    this.squads.hidden = !v.squads.length;
    this.squadButtons.forEach((b, i) => this.updateSquad(b, i, v));
    this.updateSelf(state, hero);
    this.updateDeck(state, hero, civ);
    this.updateTarget(state, v);
    this.updateTools(state, civ, hero);

    this.scout.hidden = !v.claim;
    if (v.claim) set(this.scout, claimHtml(v.claim));
    this.site.hidden = !v.site || !!v.window || !!v.claim;
    if (v.site && !this.site.hidden) patch(this.site, `<div class="row"><b>${BUILDINGS[v.site.type].name}</b><span>${v.site.progress < 1 ? `${Math.round(v.site.progress * 100)}%` : v.site.upgrade !== null ? '올려 짓는 중' : `체력 ${Math.round((v.site.hp / v.site.maxHp) * 100)}%`}</span></div>${stageHtml(v.site, civ)}`);
    const live = now < this.toast.until ? this.toast : null;
    const place = v.placing && (v.placeProblem ?? `<kbd>클릭</kbd> ${BUILDINGS[v.placing].name} 놓기${canTurn(v.placing) ? ' <kbd>R</kbd> 돌리기' : ''} <kbd>Esc</kbd> 그만두기`);
    const text = place || live?.text || (v.loose ? '화면을 누르면 다시 조종합니다' : v.prompts.map(p => `<span class="${p.bad ? 'bad' : ''}">${p.html}</span>`).join(''));
    this.tip.hidden = !text || (!!v.window && !live && !place); set(this.tip, text);
    this.tip.classList.toggle('bad', place ? !!v.placeProblem : !!live?.bad);
    this.map.note(live?.text ?? '', !!live?.bad);
  }

  private drawMaps(state: GameState, hero: Unit, v: HudView, now: number): void {
    this.miniAt = now;
    this.orderPings = this.orderPings.filter(p => now - p.from < 900);
    const pings: Ping[] = [
      ...state.events.filter(e => e.at && (e.civId === null || e.civId === hero.civId)).map(e => ({ at: e.at!, age: (state.time - e.time) / 12, kind: e.kind === 'attacked' || e.kind === 'raid' ? 'danger' as const : 'news' as const })),
      ...this.orderPings.map(p => ({ at: p.at, age: (now - p.from) / 900, kind: 'order' as const })),
    ].filter(p => p.age < 1);
    const view: MapView = { hero, look: v.look, chosen: new Set([...v.selected].map(i => v.squads[i]?.squad.id)), pings, goal: v.goal?.at ?? null, aim: v.aims };
    if (v.map) { this.map.squads(v.squads, v.selected); drawMap(this.map.canvas.getContext('2d')!, state, view, false); }
    else drawMap(this.mini.getContext('2d')!, state, view, true);
  }

  // ---------- 왼쪽 위 ----------

  private updateStock(state: GameState, civ: Civ, v: HudView, now: number): void {
    const order = [...RAW, ...MATERIALS];
    for (const g of order) {
      const n = civ.stock[g], d = n - (this.last.get(g) ?? n), old = this.jumps.get(g);
      this.last.set(g, n);
      if (old && now - old.at > 2200) this.jumps.delete(g);
      // 만든 재료는 하나씩 나오므로 하나만 늘어도 알린다.
      if (Math.abs(d) < (MATERIALS.includes(g as (typeof MATERIALS)[number]) ? 0.9 : JUMP)) continue;
      const same = old && now - old.at < 2200 && Math.sign(old.amount) === Math.sign(d);
      this.jumps.set(g, { amount: d + (same ? old.amount : 0), at: now });
      this.changed = [{ good: g, at: now }, ...this.changed.filter(c => c.good !== g)];
    }
    this.changed = this.changed.filter(c => now - c.at < 25000);
    const key = `${state.tileVersion}:${civ.techs.length}:${civ.policy}:${state.buildings.length}`;
    if (now - this.flow.at > 2500 || key !== this.flow.key) this.flow = { at: now, key, rate: flowOf(state, civ.id) };
    const pinned = v.pinned?.cost ?? {}, next = nextEra(civ), ripe = next !== null && techsOf(civ, civ.era) >= ERAS[civ.era].techs;
    const row = (g: Good) => {
      const need = pinned[g] ?? 0, have = Math.floor(civ.stock[g]), rate = this.flow.rate[g] ?? 0, jump = this.jumps.get(g);
      const side = jump ? `<u class="${jump.amount > 0 ? 'got' : 'paid'}">${rateText(jump.amount)}</u>` : rate ? `<small class="${rate > 0 ? 'up' : 'down'}">${rateText(rate)}</small>` : '<small></small>';
      return `<span class="res${need > civ.stock[g] ? ' short' : ''}${have < 1 && !need ? ' zero' : ''}${need ? ' need' : ''}">${goodIcon(g)}<em>${GOOD_NAMES[g]}</em><strong>${have}${need ? `<i>/${Math.ceil(need)}</i>` : ''}</strong>${side}</span>`;
    };
    // 접었을 때는 여섯 가지만. 자리가 자꾸 바뀌지 않게 늘 같은 순서로 놓는다.
    const few = new Set(usefulGoods(civ, v.pinned?.cost ?? null, this.changed.map(c => c.good), 6));
    patch(this.stock, this.wide ? `<h3>원재료</h3><div>${RAW.map(row).join('')}</div><h3>만든 재료</h3><div>${MATERIALS.map(row).join('')}</div>${this.landHtml(state, civ)}` : `<div>${order.filter(g => few.has(g)).map(row).join('')}</div>`);
    // 지으려는 것이 먼저, 없으면 기술을 다 배운 다음 시대에 모자란 것을 알린다.
    const want = v.pinned ? { name: v.pinned.name, cost: v.pinned.cost } : ripe ? { name: `'${ERA_NAMES[next]}' 시대`, cost: eraCost(civ) } : null, short = want ? lacks(civ, want.cost) : [];
    this.lack.hidden = !short.length;
    if (want && short.length) set(this.lack, `<span>${want.name}에 모자란 것</span>${short.map(x => `<b>${goodIcon(x.good)}${x.name} ${x.left}</b>`).join('')}`);
    set(this.more, `<span>${this.wide ? '작은 숫자는 1분에 늘고 주는 양' : '1분에 늘고 주는 양'}</span><b><kbd>Y</kbd> ${this.wide ? '접기' : '모두 보기'}</b>`);
    this.more.setAttribute('aria-expanded', String(this.wide));
  }
  /** 우리 땅이 주는 이득 */
  private landHtml(state: GameState, civ: Civ): string {
    const l = landGains(state, civ.id), goods = Object.entries(l.goods) as [Good, number][], culture = cultureRate(state, civ), up = (v: number) => `+${Math.round(v * 100)}%`;
    return `<h3>우리 땅 ${l.tiles}칸이 1분에 주는 것</h3><p class="yield"><b>${goodIcon('gold')}금 ${rateText(l.gold)}</b>${goods.map(([g, n]) => `<b>${goodIcon(g)}${GOOD_NAMES[g]} ${rateText(n)}</b>`).join('')}</p>
      <p class="yield dim"><span>지식 ${up(l.study)}</span><span>문화 ${up(l.culture)}${culture > 0 ? ` (1분에 ${culture.toFixed(1)})` : ''}</span><span>${l.next}칸 더 넓히면 건물과 용병 자리 +1</span></p>`;
  }
  toggleStock(): void { this.wide = !this.wide; this.drawn = 0; }

  private updateGoal(v: HudView): void {
    this.goal.hidden = (!v.goal && !v.goalsDone) || this.wide;
    if (v.goal) {
      const g = v.goal;
      set(this.goalBody, `<div class="row"><b>${g.title}</b><span class="steps" role="img" aria-label="${g.total}개 중 ${g.n}번째">${Array.from({ length: g.total }, (_, i) => `<i class="${i < g.n - 1 ? 'done' : i === g.n - 1 ? 'now' : ''}"></i>`).join('')}</span></div><p>${g.html}</p><div class="bar"><i style="width:${Math.round(Math.min(1, g.progress) * 100)}%"></i></div>`);
    } else if (v.goalsDone) set(this.goalBody, '<div class="row"><b>첫걸음을 마쳤습니다</b></div><p>이제 <kbd>L</kbd>에서 승리 하나를 골라 나아가세요. 안내는 <kbd>P</kbd>에서 다시 볼 수 있습니다.</p>');
  }

  // ---------- 가운데 위 ----------

  private updateAge(state: GameState, civ: Civ): void {
    const next = nextEra(civ), at = ERA_LIST.indexOf(civ.era), done = next === null ? 100 : Math.floor(Math.min(1, techsOf(civ, civ.era) / ERAS[civ.era].techs) * 100);
    // 시대가 많아져도 줄이 길어지지 않게 지금과 다음 시대만 이름을 적고 나머지는 불씨로만 둔다.
    const track = ERA_LIST.map((e, i) => `${i === at + 1 ? `<li class="way"><i style="width:${done}%"></i></li>` : ''}<li class="fire${i <= at ? ' lit' : ''}${i === at ? ' now' : ''}" title="${ERA_NAMES[e]}">${i === at || i === at + 1 || ERA_LIST.length <= 3 ? ERA_NAMES[e] : ''}</li>`).join('');
    const ready = TECH_IDS.some(t => TECHS[t].era <= civ.era && !civ.techs.includes(t) && civ.knowledge >= techCost(civ, t)), open = next !== null && !eraProblem(state, civ);
    const left = next === null ? 0 : Math.max(0, ERAS[civ.era].techs - techsOf(civ, civ.era)), study = `지식 <b>${Math.floor(civ.knowledge)}</b> <small class="up">${rateText(studyRate(state, civ) * 60)}</small>`;
    const say = open ? `<kbd>T</kbd> '${ERA_NAMES[next]}' 시대를 열 수 있습니다` : ready ? '<kbd>T</kbd> 배울 수 있는 기술이 있습니다' : next === null ? '' : left ? `다음 시대까지 기술 ${left}개` : '자재를 모으면 새 시대를 엽니다';
    set(this.age, `<div class="time"><b>${clock(MATCH_SECONDS - state.time)}</b><span>남은 시간</span></div><div class="track"><ol aria-label="${ERA_NAMES[civ.era]} 시대">${track}</ol><p>${study}<span class="${ready || open ? 'ready' : ''}">${say}</span></p></div>${this.reel(state)}`);
  }
  /** 한 판의 흐름: 지난 시간과 공방전이 열리는 때 */
  private reel(state: GameState): string {
    const at = (t: number) => `${((t / MATCH_SECONDS) * 100).toFixed(2)}%`, wars = SIEGE.starts.map((t, i) => `<u class="${state.siege.round > i && state.time > t + SIEGE.length ? 'past' : ''}" style="left:${at(t)};width:${at(Math.min(SIEGE.length, MATCH_SECONDS - t))}"></u>`).join('');
    return `<div class="reel" role="img" aria-label="한 판의 흐름. 붉은 칸은 공방전"><i style="width:${at(Math.min(state.time, MATCH_SECONDS))}"></i>${wars}<b style="left:${at(Math.min(state.time, MATCH_SECONDS))}"></b></div>`;
  }
  private updateSiege(state: GameState): void {
    const { phase, until, round } = state.siege, left = until - state.time, key = `${phase}:${round}:${until}`;
    if (this.siegeSeen.key !== key) this.siegeSeen = { key, from: state.time };
    this.siege.hidden = left <= 0;
    if (left <= 0) return;
    this.siege.dataset.phase = phase;
    // 평화로울 때는 예고가 아니라 공방전이 열리는 때까지를 센다. 사람이 궁금한 것은 그 시각이다.
    const start = phase === 'peace' ? SIEGE.starts[round] : undefined, last = phase === 'peace' && start === undefined, shown = start === undefined ? left : start - state.time;
    const text = { peace: last ? '마지막 공방전이 끝났습니다' : `${round + 1}번째 공방전까지`, warning: '곧 공방전입니다', active: '공방전이 끝날 때까지' }[phase];
    const part = Math.max(0, Math.min(1, left / Math.max(1, until - this.siegeSeen.from)));
    set(this.siege, `${uiIcon(phase === 'peace' ? 'shield' : 'attack')}<span>${text}</span>${last ? '' : `<b>${clock(shown)}</b>`}<i style="transform:scaleX(${part.toFixed(3)})"></i>`);
  }
  private updateTarget(state: GameState, v: HudView): void {
    const t = v.target;
    this.target.hidden = !t || !!v.window;
    if (!t) return;
    if (t.kind === 'building') {
      const b = t.building;
      return patch(this.target, `<div class="row">${buildingIcon(b.type)}<b>${BUILDINGS[b.type].name}</b><span class="dim">${FACTIONS[state.civs[b.civId].factionId].name} ${b.level}단계</span></div><div class="hp foe"><i style="width:${((b.hp / b.maxHp) * 100).toFixed(1)}%"></i></div>`);
    }
    const u = t.unit, c = state.civs[u.civId], hero = u.kind === 'hero', name = u.kind === 'hero' ? (u.name || `${FACTIONS[c.factionId].name} ${JOBS[u.job].name}`) : NPCS[u.kind].name;
    patch(this.target, `<div class="row">${hero ? itemIcon(u.gear.weapon?.item ?? 'blade1') : unitIcon(u.kind)}<b>${name}</b><span class="dim">${c.wild ? '' : FACTIONS[c.factionId].name}${hero && u.gear.weapon ? ` ${ITEMS[u.gear.weapon.item].name}` : ''}${u.blocking ? ' 막는 중' : ''}</span></div><div class="hp foe"><i style="width:${((u.hp / u.maxHp) * 100).toFixed(1)}%"></i></div>`);
  }

  // ---------- 오른쪽 위 ----------

  private updateWhere(state: GameState, hero: Unit): void {
    const d = dayView(state.time), l = landView(state, hero.civId, hero.pos), night = d.part === 'night', turn = d.t * 360;
    set(this.dial, `<div class="sky" style="--t:${turn.toFixed(0)}deg;--dusk:${DAY.dusk * 360}deg;--night:${DAY.night * 360}deg;--dawn:${DAY.dawn * 360}deg"><i></i></div><span>${d.name}</span><small>${night ? '날이 밝기까지' : '밤까지'} ${clock(d.left)}</small>`);
    this.land.dataset.kind = l.kind;
    set(this.land, `${uiIcon(l.kind === 'home' ? 'shield' : l.kind === 'foe' ? 'lock' : 'attack')}<b>${l.name}</b><small>${l.text}</small>`);
    this.share.hidden = state.mode === 'duel';
    set(this.share, state.civs.filter(c => !c.wild).map(c => { const s = tileShare(state, c.id), g = FACTIONS[c.factionId]; return `<div><span>${g.name}</span><div class="land"><i style="width:${(s * 100).toFixed(1)}%;background:${g.color}"></i><u style="left:${TERRITORY_WIN * 100}%"></u></div><b>${Math.round(s * 100)}%</b></div>`; }).join(''));
  }

  // ---------- 아래 ----------

  private updateSquad(b: HTMLButtonElement, i: number, v: HudView): void {
    const s = v.squads[i];
    b.hidden = !s;
    if (!s) return;
    set(b, `${unitIcon(s.squad.kind)}<b>${s.squad.name}</b><span class="pips" aria-hidden="true">${s.pips.map(p => `<i class="${p}"></i>`).join('')}</span><span class="count">${s.up}/${s.pips.length}</span><span class="do">${s.doing}</span>${s.note ? `<em>${s.note}</em>` : ''}`);
    b.dataset.alert = s.alert;
    b.setAttribute('aria-pressed', String(v.selected.has(i)));
  }
  /** 직업과 숙련, 짐, 배부름과 온기, 음식 */
  private updateSelf(state: GameState, u: Unit): void {
    const m = masteryView(u, u.job), max = carryMax(state, u), load = u.carry, full = !!load && load.amount >= max - 0.01, meal = u.meal && u.meal.until > state.time ? u.meal : null;
    const gauge = (icon: IconName, name: string, value: number, low: number) => `<div class="gauge${value <= low ? ' low' : ''}" role="img" aria-label="${name} ${Math.round(value)}">${uiIcon(icon)}<div><i style="width:${Math.max(0, Math.min(100, value)).toFixed(0)}%"></i></div></div>`;
    patch(this.self, `<div class="job">${jobIcon(u.job)}<b>${JOBS[u.job].name}</b><small>${m.level}단계</small><div class="xp"><i style="width:${(m.part * 100).toFixed(0)}%"></i></div></div>
      ${state.mode === 'duel' ? '' : `<div class="needs">${gauge('fed', '배부름', u.fed, SURVIVAL.weak)}${gauge('warm', '온기', u.warmth, SURVIVAL.weak)}</div>
      <div class="load${full ? ' full' : ''}">${load ? `${goodIcon(load.kind)}<span>${GOOD_NAMES[load.kind]} <b>${Math.floor(load.amount)}</b>/${max}</span>` : `${uiIcon('bag')}<span class="dim">빈손</span>`}<div><i style="width:${load ? Math.min(100, (load.amount / max) * 100).toFixed(0) : 0}%"></i></div></div>`}
      ${meal ? `<div class="meal">${dishIcon(meal.dish)}<span>${DISHES[meal.dish].name}</span><small>${clock(meal.until - state.time)}</small></div>` : ''}
      ${this.effects(state, u)}`);
  }
  private effects(state: GameState, u: Unit): string {
    const t = state.time, out: string[] = [];
    if (u.haste.until > t) out.push(`<span class="good">빨라짐 ${Math.ceil(u.haste.until - t)}</span>`);
    // 전투 규칙이 더하는 효과. 아직 없는 판에서도 그대로 돌아간다.
    const { tough, focus } = u as Unit & { tough?: Unit['haste']; focus?: Unit['haste'] };
    if (tough && tough.until > t) out.push(`<span class="good">단단해짐 ${Math.ceil(tough.until - t)}</span>`);
    if (focus && focus.until > t) out.push(`<span class="good">숨 고름 ${Math.ceil(focus.until - t)}</span>`);
    if (u.sharpUntil > t) out.push(`<span class="good">날 세움 ${Math.ceil(u.sharpUntil - t)}</span>`);
    if (u.slow.until > t) out.push(`<span class="bad">느려짐 ${Math.ceil(u.slow.until - t)}</span>`);
    if (state.mode === 'match' && u.fed <= 0) out.push('<span class="bad">굶주림</span>');
    if (state.mode === 'match' && u.warmth <= 0) out.push('<span class="bad">얼어붙음</span>');
    return out.length ? `<div class="effects">${out.join('')}</div>` : '';
  }
  private updateDeck(state: GameState, u: Unit, civ: Civ): void {
    const part = Math.max(0, u.hp / u.maxHp), down = u.activity === 'down', kind = weaponOf(u), w = WEAPONS[kind], ride = state.vehicles.find(x => x.id === u.vehicleId);
    this.hpFill.style.width = this.hpLag.style.width = `${(part * 100).toFixed(1)}%`;
    this.hpText.textContent = down ? `${Math.max(0, Math.ceil(u.reviveAt - state.time))}초 뒤 일어남` : `${Math.ceil(u.hp)} / ${u.maxHp}`;
    this.deck.classList.toggle('low', !down && part < 0.3);
    this.stFill.style.width = `${((u.stamina / HERO.stamina) * 100).toFixed(1)}%`;
    this.stFill.parentElement!.classList.toggle('low', u.stamina < HERO.dodge.cost);
    const skills = skillsFor(u.job, kind), rank = masteryView(u, u.job).level, slotHtml = (body: string, key: string, what: string, name: string, o: { cd?: number; total?: number; off?: boolean; count?: string; color?: string } = {}) => {
      const cd = o.cd ?? 0;
      return `<button type="button" class="slot${o.off || cd > 0 ? ' off' : ''}" data-do="${what}" title="${name}"${o.color ? ` style="--g:${o.color}"` : ''}>${body}<kbd>${key}</kbd>${o.count !== undefined ? `<b>${o.count}</b>` : ''}${cd > 0 ? `<i class="cool" style="--c:${((cd / (o.total || 1)) * 360).toFixed(0)}deg"></i><em>${cd >= 1 ? Math.ceil(cd) : cd.toFixed(1)}</em>` : ''}<span>${name}</span></button>`;
    };
    const g = u.gear.weapon, reload = kind === 'gun' ? Math.max(0, u.reloadAt - state.time) : 0, dish = quickDish(u), swap = otherWeapon(u);
    const weapon = ride ? slotHtml(vehicleIcon(ride.type), 'R', 'none', VEHICLES[ride.type].name, { count: `${Math.round((ride.hp / ride.maxHp) * 100)}%` })
      : slotHtml(itemIcon(g?.item ?? 'blade1'), swap >= 0 ? 'Q' : '', 'swap', g ? ITEMS[g.item].name : '맨손', { cd: reload, total: w.reload, color: g ? gradeColor(g) : GRADES[0].color, count: kind === 'gun' ? `${u.ammo}/${AMMO.max}` : g?.plus ? `+${g.plus}` : undefined });
    void civ;
    patch(this.slots, `${weapon}<i class="split"></i>${skills.map((s, i) => { const lock = rank < SKILL_LEVEL[i], spec = SKILLS[s]; return slotHtml(lock ? uiIcon('lock') : skillIcon(s), String(i + 1), String(i), lock ? `${SKILL_LEVEL[i]}단계` : spec.name, { cd: lock ? 0 : Math.max(0, (u.ready[s] ?? 0) - state.time), total: spec.cooldown, off: lock || u.stamina < spec.stamina }); }).join('')}<i class="split"></i>${slotHtml(itemIcon('potion'), '4', 'drink', '물약', { count: String(u.potions), off: !u.potions })}${slotHtml(dishIcon(dish ?? 'stew'), '5', 'eat', dish ? DISHES[dish].name : '음식', { count: String(dish ? u.dishes[dish] : 0), off: !dish })}`);
  }
  private updateTools(state: GameState, civ: Civ, hero: Unit): void {
    const ready = civ.era < 2 && !eraProblem(state, civ) || TECH_IDS.some(t => TECHS[t].era <= civ.era && !civ.techs.includes(t) && civ.knowledge >= techCost(civ, t));
    const hall = state.buildings.find(b => b.civId === civ.id && b.type === 'hall');
    for (const b of this.toolRow.children as unknown as HTMLElement[]) b.classList.toggle('news', (b.dataset.key === 'T' && ready) || (b.dataset.key === 'J' && !!hall && dist(hall.pos, hero.pos) < 12 && hero.mastery[hero.job] < 1 && state.time < 60));
  }

  // ---------- 시작과 끝 ----------

  showStart(): void {
    const s = el('div', 'sheet first'), card = el('div', 'card start');
    let pick: FactionId = 'neoul', level: Difficulty = 'easy', mode: Mode = 'match';
    const choices = <T extends string>(name: string, list: [T, string][], get: () => T, put: (v: T) => void, cls: string, paint?: (id: T, b: HTMLButtonElement) => void) => {
      const box = el('div', cls), all = new Map<T, HTMLButtonElement>(), mark = () => all.forEach((b, id) => b.setAttribute('aria-pressed', String(id === get())));
      box.setAttribute('role', 'group'); box.setAttribute('aria-label', name);
      for (const [id, html] of list) { const b = button(html, () => { put(id); mark(); }); paint?.(id, b); all.set(id, b); box.append(b); }
      mark();
      return box;
    };
    const intro = el('div', 'intro', `${titleHtml()}<p>작은 불씨 하나로 시작해 60분 동안 문명을 키웁니다. 직접 캐고, 만들고, 짓고, 싸우세요.</p>`);
    const factions = choices('진영', (Object.keys(FACTIONS) as FactionId[]).map(id => [id, `<b>${FACTIONS[id].name}</b><small>${FACTIONS[id].motto}</small><span><em>${TRAITS[id].name}</em> ${TRAITS[id].desc}</span>`]), () => pick, v => { pick = v; }, 'factions', (id, b) => b.style.setProperty('--c', FACTIONS[id].color));
    const modes = choices<Mode>('놀이', [['match', `${uiIcon('auto')}<b>문명 한 판</b><small>60분. 네 가지 승리</small>`], ['duel', `${uiIcon('attack')}<b>전투 연습</b><small>한 명과 겨루며 손에 익히기</small>`]], () => mode, v => { mode = v; card.classList.toggle('practice', v === 'duel'); }, 'modes');
    const levels = choices('상대의 세기', (Object.entries(DIFFICULTY_NAMES) as [Difficulty, string][]).map(([id, n]) => [id, `상대 ${n}`]), () => level, v => { level = v; }, 'levels');
    const go = button('시작하기', () => { s.remove(); this.game.hidden = false; this.act.start(pick, level, mode); }, 'go');
    const foot = el('div', 'row'); foot.append(this.pause.check('guide', '처음이에요. 하나씩 알려 주세요'), go);
    card.append(intro, modes, el('h3', '', '진영'), factions, levels, foot, el('p', 'dim', '이름과 진영은 임시안입니다.'));
    s.append(card); this.root.append(s);
    this.showSettings(this.settings);
    go.focus({ preventScroll: true });
  }

  showEnd(state: GameState, civId: number, again: () => void): void {
    const won = state.winner === civId, s = el('div', 'sheet'), c = state.civs[civId], u = state.units.find(x => x.civId === civId && x.hero);
    const facts: [string, string][] = [['걸린 시간', clock(state.time)], ['우리 땅', `${Math.round(tileShare(state, civId) * 100)}%`], ['캔 자원', `${Math.round(c.deeds.mined)}`], ['지은 건물', `${c.deeds.built}`], ['만든 장비', `${c.deeds.crafted}`], ['쓰러뜨린 적', `${c.deeds.kills}`], ['몰아낸 야영지', `${c.deeds.camps}`], ['배운 기술', `${c.techs.length}`], ['쓰러진 횟수', `${u?.deaths ?? 0}`]];
    const card = el('div', 'card end', `<h1>${won ? '승리' : '패배'}</h1><p>${FACTIONS[state.civs[state.winner!].factionId].name}: ${state.winReason}.</p><dl class="stats">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`);
    const b = button('다시 하기', again, 'go');
    card.append(b); card.setAttribute('role', 'dialog'); card.setAttribute('aria-modal', 'true'); card.setAttribute('aria-label', won ? '승리' : '패배');
    s.append(card); this.over = this.game.inert = true; this.root.append(s); b.focus();
  }
}

/** 봉화대를 놓으면 얻는 것. 아직 캘 줄 모르는 자원은 흐리게 적는다. */
function claimHtml(c: ClaimView): string {
  if (!c.tiles) return '<b>새로 얻는 땅이 없습니다</b>';
  return `<div class="row"><b>새 땅 ${c.tiles}칸</b><span class="dim">${c.goods.length ? '자리 수와 1분에 저절로 모이는 양' : '자원이 없는 땅'}</span></div>${c.goods.length ? `<div class="finds">${c.goods.map(g => `<span class="${g.ready ? '' : 'later'}">${goodIcon(g.kind)}${GOOD_NAMES[g.kind]} <b>${g.count}</b>${g.ready ? (g.rate ? `<small class="up">${rateText(g.rate)}</small>` : '') : '<small>기술 필요</small>'}</span>`).join('')}</div>` : ''}`;
}
