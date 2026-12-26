import './style.css';
import { armsOf, itemOf, roundsOf, spearsOf } from '../sim/arms';
import { BELT, SWAP } from '../sim/bag';
import { STONE } from '../sim/shots';
import { BUILDINGS, DAY, ERA_NAMES, ERAS, FACTIONS, HERO, JOBS, MATCH_SECONDS, SIEGE, SURVIVAL } from '../sim/config';
import { studyRate } from '../sim/era';
import { GOOD_NAMES, MATERIALS, RAW } from '../sim/goods';
import { AMMO, BOMBS, DISHES, GRADES, ITEMS, npcOf, SKILL_LEVEL, SKILLS, VEHICLES } from '../sim/items';
import { breathOf } from '../sim/ride-move';
import { heroLevel } from '../sim/cards';
import { skillAt, skillStamina } from '../sim/skills';
import { carryMax, weaponOf } from '../sim/stats';
import { knows, TECH_IDS, techsOf } from '../sim/techs';
import { landGains, tileShare } from '../sim/territory';
import type { Building, BuildingType, Civ, Cost, Era, FactionId, GameState, Good, Unit, Vec2 } from '../sim/types';
import { dist } from '../sim/util';
import { civCount, cultureRate, landGoal } from '../sim/victory';
import { levelRing } from './cards-window';
import type { SquadView } from './command';
import { button, clock, el, patch, set } from './dom';
import { drawMap, type MapView, type Ping } from './draw-map';
import { EraCard } from './era-card';
import { eraTodo, todoLine } from './era-coach';
import { ERA_LIST, flowOf, JUMP, lacks, nextEra, rateText, shortName, type ClaimView } from './flow';
import { FolkPanel } from './folk-panel';
import type { FolkChoice } from './folk-read';
import type { GoalView } from './guide';
import { buildingIcon, dishIcon, goodIcon, itemIcon, jobIcon, skillIcon, uiIcon, unitIcon, vehicleIcon, type IconName } from './icons';
import { MapSheet } from './map-sheet';
import { canTurn } from './overlay';
import { PauseSheet } from './pause-sheet';
import { dayView, fallText, gradeColor, landView, masteryView, otherWeapon, quickDish, usefulGoods } from './read';
import type { Settings } from './settings';
import { techMood } from './tech-window';
import type { WinId } from './windows';
import { meter, stageHtml } from './windows';
import { RIDES } from '../sim/rides';

export interface HudActions {
  /** add면 이미 고른 조에 더하거나 뺀다. */
  selectSquad(index: number, add: boolean): void;
  selectAll(): void;
  orderSelected(kind: 'follow' | 'auto'): void;
  orderAt(at: Vec2): void;
  /** 주민에게 명령한다. */
  orderFolk(c: FolkChoice): void;
  /** 지도 위에서 가리킨 곳. 벗어나면 null */
  hoverMap(at: Vec2 | null, x: number, y: number): void;
  toggleWindow(id: WinId): void;
  toggleMap(open: boolean): void;
  togglePause(open: boolean): void;
  change(patch: Partial<Settings>): void;
  restartGuide(): void;
  skill(slot: number): void;
  /** 4~7 키의 빠른 칸 */
  belt(index: number): void;
  swap(): void;
}

/** 화면 가운데가 가리키는 것 */
export type Target = { kind: 'unit'; unit: Unit; safe: boolean } | { kind: 'building'; building: Building; safe: boolean };
export interface Prompt { html: string; bad?: boolean }
/** 탈것을 짜 맞추거나 고치거나 빼앗는 일의 진행 */
export interface RideJob { name: string; what: string; part: number; text: string }
export interface HudView {
  selected: Set<number>;
  squads: SquadView[];
  placing: BuildingType | null;
  placeProblem: string | null;
  /** 새로 놓지 않고 옮기는 중 */
  moving?: boolean;
  /** 놓기 전에 덧붙일 말 */
  placeNote?: string;
  /** 지으려는 것과 아직 더 드는 자재 */
  pinned: { name: string; cost: Cost } | null;
  /** 봉화대를 놓으려는 자리에서 새로 얻는 땅 */
  claim: ClaimView | null;
  window: WinId | null;
  /** 아직 살펴보지 않은 새 장비의 수 */
  news: number;
  map: boolean;
  paused: boolean;
  prompts: Prompt[];
  rideJob?: RideJob | null;
  site: Building | null;
  target: Target | null;
  goal: GoalView | null;
  goalsDone: boolean;
  look: Vec2;
  aims: Vec2[];
  /** 마우스를 붙잡지 않아 화면을 눌러야 이어지는 때 */
  loose: boolean;
}

/** 공방전이 이만큼(초) 남으면 가운데에 따로 띄운다. */
const WAR_NEAR = 180;

const TOOLS: [string, IconName, string, (a: HudActions) => void][] = [
  ['B', 'auto', '짓기', a => a.toggleWindow('build')], ['I', 'bag', '가방', a => a.toggleWindow('bag')], ['K', 'card', '카드', a => a.toggleWindow('card')], ['T', 'book', '기술', a => a.toggleWindow('tech')], ['J', 'follow', '직업', a => a.toggleWindow('job')],
  ['O', 'hand', '시험', a => a.toggleWindow('test')], ['L', 'trophy', '승리', a => a.toggleWindow('victory')], ['M', 'map', '지도', a => a.toggleMap(true)], ['P', 'gear', '멈춤', a => a.togglePause(true)],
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
  /** 시대가 바뀌는 것과 다른 문명의 큰 소식 */
  readonly eras = new EraCard();
  private target = el('div', 'panel target');
  private share = el('div', 'share');
  private landNote = el('p', 'land-note');
  private landSeen = { kind: '', at: 0 };
  private land = el('div', 'land-now');
  private dial = el('div', 'dial');
  private log = el('div', 'log');
  private goal = el('section', 'panel goal');
  private goalBody = el('div');
  private self = el('div', 'panel self');
  private squads = el('section', 'panel squads');
  private squadButtons: HTMLButtonElement[] = [];
  private folk: FolkPanel;
  private deck = el('div', 'panel deck');
  private slots = el('div', 'slots');
  private hpFill!: HTMLElement; private hpLag!: HTMLElement; private hpText!: HTMLElement; private stFill!: HTMLElement;
  private site = el('div', 'panel site');
  private tip = el('div', 'panel tip');
  private gains = el('div', 'gains');
  private toolRow = el('div', 'panel tools');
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

  constructor(private root: HTMLElement, act: HudActions) {
    this.game.hidden = true;
    this.tip.setAttribute('role', 'status'); this.log.setAttribute('role', 'log');
    this.banner.setAttribute('role', 'status'); this.banner.hidden = true;

    const side = el('div', 'side'), miniButton = button('', () => act.toggleMap(true), 'mini');
    miniButton.setAttribute('aria-label', '지휘 지도 열기 (M)');
    this.mini.width = this.mini.height = 360;
    miniButton.append(this.mini);
    const place = el('div', 'where'); place.append(this.dial, this.land, this.landNote, this.share);
    const chart = el('div', 'panel chart'); chart.append(miniButton, place);
    side.append(chart, this.log);

    this.squads.setAttribute('aria-label', '용병과 명령');
    const list = el('div', 'list'), row = el('div', 'orders');
    for (let i = 0; i < 4; i++) { const b = button('', e => act.selectSquad(i, e.shiftKey), 'squad'); this.squadButtons.push(b); list.append(b); }
    row.append(button('<kbd>Z</kbd> 고르기', () => act.selectAll()), button('<kbd>C</kbd> 따라와', () => act.orderSelected('follow')), button('<kbd>V</kbd> 알아서', () => act.orderSelected('auto')));
    this.squads.append(list, row, el('p', 'dim', '<kbd>X</kbd> 가리킨 곳으로 보내기'));

    this.folk = new FolkPanel(act.orderFolk);

    this.deck.innerHTML = '<div class="bars"><div class="hp" role="img"><u></u><i></i><span></span></div><div class="stamina"><i></i></div></div>';
    this.hpFill = this.deck.querySelector('.hp i')!; this.hpLag = this.deck.querySelector('.hp u')!; this.hpText = this.deck.querySelector('.hp span')!; this.stFill = this.deck.querySelector('.stamina i')!;
    this.deck.append(this.slots);
    this.slots.addEventListener('click', e => {
      const what = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-do]')?.dataset.do : undefined;
      if (what?.startsWith('belt')) act.belt(Number(what.slice(4))); else if (what === 'swap') act.swap(); else if (what) act.skill(Number(what));
    });

    for (const [key, icon, name, run] of TOOLS) { const b = button(`${uiIcon(icon)}<kbd>${key}</kbd><span>${name}</span>`, () => run(act)); b.dataset.key = key; this.toolRow.append(b); }

    const hide = button('<kbd>G</kbd> 숨기기', () => act.change({ guide: false }));
    this.goal.setAttribute('aria-label', '처음 안내'); this.goal.append(this.goalBody, hide); this.goalBody.className = 'goal-body';
    const left = el('div', 'left'), middle = el('div', 'middle'), low = el('div', 'low'), corner = el('div', 'corner'), top = el('div', 'panel stock');
    top.append(this.stock, this.lack, this.more);
    left.append(top, this.goal); middle.append(this.age, this.siege, this.eras.brief, this.target, this.eras.root, this.banner); low.append(this.scout, this.site, this.tip, this.deck); corner.append(this.squads, this.folk.root, this.self);
    this.game.append(this.eras.light, left, middle, side, corner, low, this.gains, this.toolRow);
    this.map = new MapSheet(act); this.pause = new PauseSheet(act);
    root.append(this.game, this.map.root, this.pause.root);
  }

  showSettings(s: Settings): void { this.pause.show(s); }
  notify(text: string, bad = true): void { this.toast = { text, bad, until: performance.now() + 2600 }; this.drawn = 0; }
  /** 큰 소식. 시대와 공방전 소식이 겹치면 차례로 보여 준다. */
  announce(news: { title: string; text: string }): void { if (this.news.length < 4) this.news.push(news); }
  private showNews(now: number): void {
    this.eras.tick(now);
    if (now < this.bannerUntil || this.eras.busy) return;
    const next = this.news.shift();
    this.banner.hidden = !next;
    if (!next) return;
    set(this.banner, `<b>${next.title}</b><span>${next.text}</span>`);
    this.bannerUntil = now + 3400;
  }
  /** 우리 시대가 바뀌었다. calm이면 화면 전체의 빛은 뺀다. */
  turnEra(era: Era, faction: FactionId, first: boolean, calm: boolean): void {
    this.eras.ours(era, faction, first, calm); this.banner.hidden = true; this.bannerUntil = 0;
    this.age.classList.remove('turned'); void this.age.offsetWidth; this.age.classList.add('turned');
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
    const news = state.events.filter(e => (e.civId === null || e.civId === civ.id) && state.time - e.time < 9 && e.kind !== 'siege' && e.kind !== 'era').slice(-3);
    set(this.log, news.map(e => `<div${e.kind === 'attacked' || e.kind === 'raid' ? ' class="bad"' : ''}>${e.fall ? fallText(state, e, hero) : e.text}</div>`).join(''));
    this.squads.hidden = !v.squads.length;
    this.squadButtons.forEach((b, i) => this.updateSquad(b, i, v));
    this.folk.update(state, hero);
    this.updateSelf(state, hero);
    this.updateDeck(state, hero, civ);
    this.updateTarget(state, v);
    this.updateTools(state, civ, hero, v.news);

    this.scout.hidden = !v.claim;
    if (v.claim) set(this.scout, claimHtml(v.claim));
    const job = v.site ? null : v.rideJob;
    this.site.hidden = (!v.site && !job) || !!v.window || !!v.claim;
    if (job && !this.site.hidden) patch(this.site, `<div class="row"><b>${job.name}</b></div>${meter(job.what, job.part, job.text)}`);
    if (v.site && !this.site.hidden) patch(this.site, `<div class="row"><b>${BUILDINGS[v.site.type].name}</b><span>${v.site.progress < 1 ? `${Math.round(v.site.progress * 100)}%` : v.site.upgrade !== null ? '올려 짓는 중' : `체력 ${Math.round((v.site.hp / v.site.maxHp) * 100)}%`}</span></div>${stageHtml(v.site, civ)}`);
    const live = now < this.toast.until ? this.toast : null;
    const place = v.placing && (v.placeProblem ?? `<kbd>클릭</kbd> ${BUILDINGS[v.placing].name} ${v.moving ? '옮기기' : '놓기'}${canTurn(v.placing) ? ' <kbd>R</kbd> 돌리기' : ''}${v.moving ? '' : ' <kbd>Shift</kbd> 이어 놓기'} <kbd>Esc</kbd> 취소${v.placeNote ? ` · ${v.placeNote}` : ''}`);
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
    const pinned = v.pinned?.cost ?? {};
    const row = (g: Good) => {
      const need = pinned[g] ?? 0, have = Math.floor(civ.stock[g]), rate = this.flow.rate[g] ?? 0, jump = this.jumps.get(g);
      const side = jump ? `<u class="${jump.amount > 0 ? 'got' : 'paid'}">${rateText(jump.amount)}</u>` : Math.abs(rate) >= 0.05 ? `<small class="${rate > 0 ? 'up' : 'down'}">${rateText(rate)}</small>` : '<small></small>';
      return `<span class="res${need > civ.stock[g] ? ' short' : ''}${have < 1 && !need ? ' zero' : ''}${need ? ' need' : ''}">${goodIcon(g)}<span><strong>${have}${need ? `<i>/${Math.ceil(need)}</i>` : ''}</strong>${side}</span><em>${this.wide ? GOOD_NAMES[g] : shortName(g)}</em></span>`;
    };
    // 접었을 때는 여섯 가지만. 자리가 자꾸 바뀌지 않게 늘 같은 순서로 놓는다.
    const few = new Set(usefulGoods(civ, v.pinned?.cost ?? null, this.changed.map(c => c.good), 6));
    patch(this.stock, this.wide ? `<h3>원재료</h3><div>${RAW.map(row).join('')}</div><h3>만든 재료</h3><div>${MATERIALS.map(row).join('')}</div>${this.landHtml(state, civ)}` : `<div>${order.filter(g => few.has(g)).map(row).join('')}</div>`);
    // 다음 시대에 모자란 것은 가운데 위의 시대 표시가 알린다.
    const want = v.pinned, short = want ? lacks(civ, want.cost) : [];
    this.lack.hidden = !short.length;
    if (want && short.length) set(this.lack, `<span>${want.name}에 모자란 것</span>${short.map(x => `<b>${goodIcon(x.good)}${x.name} ${x.left}</b>`).join('')}`);
    set(this.more, `<span>${this.wide ? '작은 숫자는 1분에 늘고 주는 양' : ''}</span><b><kbd>Y</kbd> ${this.wide ? '접기' : '모두 보기'}</b>`);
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
    const track = ERA_LIST.map((e, i) => `${i === at + 1 ? `<li class="way"><i style="width:${done}%"></i></li>` : ''}<li class="fire${i <= at ? ' lit' : ''}${i === at ? ' now' : ''}" title="${ERA_NAMES[e]}">${i === at || i === at + 1 ? ERA_NAMES[e] : ''}</li>`).join('');
    const ready = learnable(state, civ), todo = eraTodo(state, civ), study = `<span>지식 <b>${Math.floor(civ.knowledge)}</b> <small class="up">${rateText(studyRate(state, civ) * 60)}</small></span>`;
    const say = ready ? `<kbd>T</kbd> 배울 기술 ${ready}개` : todo?.learn ? `다음 기술까지 ${clock(todo.learn.wait)}` : '';
    const test = state.mode === 'sandbox', time = test ? '<b>시험 모드</b><span><kbd>O</kbd> 시험 창</span>' : `<b>${clock(MATCH_SECONDS - state.time)}</b><span>남은 시간</span>`;
    set(this.age, `<div class="time">${time}</div><div class="track"><ol aria-label="${ERA_NAMES[civ.era]} 시대">${track}</ol><p>${study}<span class="${ready ? 'ready' : ''}">${say}</span></p>${todo ? `<p class="toward">${todoLine(todo)}</p>` : ''}</div>${test ? '' : `<div class="flow">${this.reel(state)}${this.nextWar(state)}</div>`}`);
  }
  /** 한 판의 흐름: 지난 시간과 공방전이 열리는 때 */
  private reel(state: GameState): string {
    const at = (t: number) => `${((t / MATCH_SECONDS) * 100).toFixed(2)}%`, wars = SIEGE.starts.map((t, i) => `<u class="${state.siege.round > i && state.time > t + SIEGE.length ? 'past' : ''}" style="left:${at(t)};width:${at(Math.min(SIEGE.length, MATCH_SECONDS - t))}"></u>`).join('');
    return `<div class="reel" role="img" aria-label="한 판의 흐름. 붉은 칸은 공방전"><i style="width:${at(Math.min(state.time, MATCH_SECONDS))}"></i>${wars}<b style="left:${at(Math.min(state.time, MATCH_SECONDS))}"></b></div>`;
  }
  /** 다음 공방전까지. 가까워지면 큰 줄(updateSiege)이 대신 알리므로, 창이 큰 줄을 가릴 때만 보인다. */
  private nextWar(state: GameState): string {
    const { phase, until, round } = state.siege, end = phase === 'peace' ? SIEGE.starts[round] : until;
    if (end === undefined || end <= state.time) return '';
    const near = phase !== 'peace' || end - state.time <= WAR_NEAR;
    return `<span class="${near ? 'near' : ''}">${uiIcon('attack')}${phase === 'active' ? '공방전 끝까지' : '공방전'} <b>${clock(end - state.time)}</b></span>`;
  }
  private updateSiege(state: GameState): void {
    const { phase, until, round } = state.siege, left = until - state.time, key = `${phase}:${round}:${until}`;
    if (this.siegeSeen.key !== key) this.siegeSeen = { key, from: state.time };
    const calm = phase === 'peace' && (SIEGE.starts[round] === undefined || SIEGE.starts[round] - state.time > WAR_NEAR);
    this.siege.hidden = left <= 0 || calm || state.mode === 'sandbox';
    if (this.siege.hidden) return;
    this.siege.dataset.phase = phase;
    // 평화로울 때는 예고가 아니라 공방전이 열리는 때까지를 센다. 사람이 궁금한 것은 그 시각이다.
    const start = phase === 'peace' ? SIEGE.starts[round] : undefined, shown = start === undefined ? left : start - state.time;
    const text = { peace: `${round + 1}번째 공방전까지`, warning: '곧 공방전입니다', active: '공방전이 끝날 때까지' }[phase];
    const part = Math.max(0, Math.min(1, left / Math.max(1, until - this.siegeSeen.from)));
    set(this.siege, `${uiIcon(phase === 'peace' ? 'shield' : 'attack')}<span>${text}</span><b>${clock(shown)}</b><i style="transform:scaleX(${part.toFixed(3)})"></i>`);
  }
  private updateTarget(state: GameState, v: HudView): void {
    const t = v.target;
    this.target.hidden = !t || !!v.window;
    if (!t) return;
    if (t.kind === 'building') {
      const b = t.building;
      return patch(this.target, `<div class="row">${buildingIcon(b.type)}<b>${BUILDINGS[b.type].name}</b><span class="dim">${FACTIONS[state.civs[b.civId].factionId].name} ${b.level}단계</span></div><div class="hp foe"><i style="width:${((b.hp / b.maxHp) * 100).toFixed(1)}%"></i></div>`);
    }
    const u = t.unit, c = state.civs[u.civId], hero = u.kind === 'hero', name = u.kind === 'hero' ? (u.name || `${FACTIONS[c.factionId].name} ${JOBS[u.job].name}`) : npcOf(u).name;
    patch(this.target, `<div class="row">${hero ? itemIcon(u.gear.weapon?.item ?? 'blade1') : unitIcon(u.kind)}<b>${name}</b>${u.cards ? `<small class="foelv">${heroLevel(u)}레벨</small>` : ''}<span class="dim">${c.wild ? '' : FACTIONS[c.factionId].name}${hero && u.gear.weapon ? ` ${ITEMS[u.gear.weapon.item].name}` : ''}${u.blocking ? ' 막는 중' : ''}</span></div><div class="hp foe"><i style="width:${((u.hp / u.maxHp) * 100).toFixed(1)}%"></i></div>`);
  }

  // ---------- 오른쪽 위 ----------

  private updateWhere(state: GameState, hero: Unit): void {
    const d = dayView(state.time), l = landView(state, hero.civId, hero.pos), night = d.part === 'night', turn = d.t * 360;
    set(this.dial, `<div class="sky" style="--t:${turn.toFixed(0)}deg;--dusk:${DAY.dusk * 360}deg;--night:${DAY.night * 360}deg;--dawn:${DAY.dawn * 360}deg"><i></i></div><span>${d.name}</span>${night || d.left < 90 ? `<small>${clock(d.left)}</small>` : ''}`);
    this.dial.title = `${night ? '날이 밝기까지' : '밤까지'} ${clock(d.left)}`;
    // 싸워도 되는 땅인지는 땅이 바뀐 뒤 잠시, 위험한 곳에서는 내내 적어 둔다.
    const now = performance.now();
    if (this.landSeen.kind !== l.kind) this.landSeen = { kind: l.kind, at: now };
    this.land.dataset.kind = this.landNote.dataset.kind = l.kind;
    this.landNote.hidden = l.kind !== 'foe' && l.kind !== 'war' && now - this.landSeen.at > 7000; set(this.landNote, l.text);
    set(this.land, `${uiIcon(l.kind === 'home' ? 'shield' : l.kind === 'foe' ? 'lock' : 'attack')}<b>${l.name}</b>`);
    this.share.hidden = state.mode === 'duel';
    // 우리 땅을 맨 앞에 두고 한 줄로 잇는다. 세로줄까지 닿으면 이긴다.
    const parts = state.civs.filter(c => !c.wild).sort((a, b) => Number(b.id === hero.civId) - Number(a.id === hero.civId)).map(c => ({ name: FACTIONS[c.factionId].name, color: FACTIONS[c.factionId].color, s: tileShare(state, c.id) }));
    set(this.share, `<div class="land" role="img" aria-label="차지한 땅 ${parts.map(p => `${p.name} ${Math.round(p.s * 100)}%`).join(', ')}">${parts.map(p => `<i style="width:${(p.s * 100).toFixed(1)}%;background:${p.color}"></i>`).join('')}<u style="left:${landGoal(state.time, civCount(state)) * 100}%"></u></div><b>${Math.round((parts[0]?.s ?? 0) * 100)}%</b>`);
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
    patch(this.self, `<div class="job leveled">${levelRing(u)}${jobIcon(u.job)}<b>${JOBS[u.job].name}</b><small>${m.level}단계</small><div class="xp"><i style="width:${(m.part * 100).toFixed(0)}%"></i></div></div>
      ${state.mode === 'duel' ? '' : `<div class="needs">${gauge('fed', '배부름', u.fed, SURVIVAL.weak)}${gauge('warm', '온기', u.warmth, SURVIVAL.weak)}</div>
      <div class="load${full ? ' full' : ''}">${load ? `${goodIcon(load.kind)}<span>${GOOD_NAMES[load.kind]} <b>${Math.floor(load.amount)}</b>/${max}</span>` : `${uiIcon('bag')}<span class="dim">빈손</span>`}<div><i style="width:${load ? Math.min(100, (load.amount / max) * 100).toFixed(0) : 0}%"></i></div></div>`}
      ${meal ? `<div class="meal">${dishIcon(meal.dish)}<span>${DISHES[meal.dish].name}</span><small>${clock(meal.until - state.time)}</small></div>` : ''}
      ${this.effects(state, u)}`);
  }
  private effects(state: GameState, u: Unit): string {
    const t = state.time, out: string[] = [], ride = u.vehicleId === null ? undefined : state.vehicles.find(v => v.id === u.vehicleId), burn = ride && RIDES[ride.type].burn;
    if (ride && burn) { const left = state.civs[u.civId].stock[burn[0]]; out.push(`<span class="${left > burn[1] ? '' : 'bad'}">${GOOD_NAMES[burn[0]]} ${left <= 0 ? '떨어짐' : Math.floor(left)}</span>`); }
    if (ride?.stuckUntil && ride.stuckUntil > t) out.push(`<span class="bad">${ride.type === 'tank' ? '궤도' : '바퀴'} 걸림 ${Math.ceil(ride.stuckUntil - t)}</span>`);
    if (ride?.heat && ride.heat > 0.5) out.push(`<span class="${ride.heat > 0.8 ? 'bad' : ''}">총열 ${Math.round(ride.heat * 100)}%</span>`);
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
    const part = Math.max(0, u.hp / u.maxHp), down = u.activity === 'down', kind = weaponOf(u), arms = armsOf(u), ride = state.vehicles.find(x => x.id === u.vehicleId);
    this.hpFill.style.width = this.hpLag.style.width = `${(part * 100).toFixed(1)}%`;
    this.hpText.textContent = down ? `${Math.max(0, Math.ceil(u.reviveAt - state.time))}초 뒤 일어남` : `${Math.ceil(u.hp)} / ${u.maxHp}`;
    this.deck.classList.toggle('low', !down && part < 0.3);
    // 말을 타면 기력 막대가 말의 숨을 보여 준다.
    const wind = ride && RIDES[ride.type].body === 'beast' ? breathOf(ride) : null;
    this.stFill.style.width = `${(wind ?? (u.stamina / HERO.stamina) * 100).toFixed(1)}%`;
    this.stFill.parentElement!.classList.toggle('low', wind === null ? u.stamina < HERO.dodge.cost : wind < 15);
    const skills = [0, 1, 2].map(i => skillAt(u, i)!), rank = masteryView(u, u.job).level, slotHtml = (body: string, key: string, what: string, name: string, o: { cd?: number; total?: number; off?: boolean; count?: string; color?: string } = {}) => {
      const cd = o.cd ?? 0;
      return `<button type="button" class="slot${o.off || cd > 0 ? ' off' : ''}" data-do="${what}" title="${name}"${o.color ? ` style="--g:${o.color}"` : ''}>${body}<kbd>${key}</kbd>${o.count !== undefined ? `<b>${o.count}</b>` : ''}${cd > 0 ? `<i class="cool" style="--c:${((cd / (o.total || 1)) * 360).toFixed(0)}deg"></i><em>${cd >= 1 ? Math.ceil(cd) : cd.toFixed(1)}</em>` : ''}<span>${name}</span></button>`;
    };
    const g = u.gear.weapon, reload = arms.reload && (!arms.mag || u.filling) ? Math.max(0, u.reloadAt - state.time) : 0, other = u.spare?.weapon ?? otherWeapon(u), swapping = Math.max(0, (u.swapAt ?? 0) - state.time);
    const weapon = ride ? slotHtml(vehicleIcon(ride.type), 'R', 'none', VEHICLES[ride.type].name, { count: `${Math.round((ride.hp / ride.maxHp) * 100)}%` })
      : slotHtml(`${itemIcon(g?.item ?? 'blade1')}${other ? `<i class="other">${itemIcon(other.item)}</i>` : ''}`, other ? 'Q' : '', 'swap', g ? itemOf(g).name : '맨손', { cd: swapping || reload, total: swapping ? SWAP : arms.each ?? arms.reload, color: g ? gradeColor(g) : GRADES[0].color, count: arms.toss ? `${spearsOf(u)}/${arms.toss.count}` : arms.mag && g ? `${roundsOf(u)}/${u.ammo}` : kind === 'gun' ? `${u.ammo}/${AMMO.max}` : g?.plus ? `+${g.plus}` : undefined });
    patch(this.slots, `${weapon}<i class="split"></i>${skills.map((s, i) => { const lock = rank < SKILL_LEVEL[i], spec = SKILLS[s]; return slotHtml(lock ? uiIcon('lock') : skillIcon(s), String(i + 1), String(i), lock ? `${SKILL_LEVEL[i]}단계` : spec.name, { cd: lock ? 0 : Math.max(0, (u.ready[s] ?? 0) - state.time), total: spec.cooldown, off: lock || u.stamina < skillStamina(u, s) }); }).join('')}<i class="split"></i>${(u.belt ?? BELT).map((b, i) => {
      if (!b || (b === 'bomb' && !u.bombs && !knows(civ, BOMBS.tech))) return '';
      if (b === 'bomb') return slotHtml(itemIcon('bomb'), String(i + 4), `belt${i}`, '수류탄', { count: String(u.bombs ?? 0), off: !u.bombs });
      if (b === 'stone') return slotHtml(itemIcon('pebble'), String(i + 4), `belt${i}`, '돌던지기', { cd: Math.max(0, (u.stoneAt ?? 0) - state.time), total: STONE.wait, off: u.vehicleId !== null });
      const dish = b === 'meal' ? quickDish(u) : b === 'potion' ? null : b, n = b === 'potion' ? u.potions : dish ? u.dishes[dish] ?? 0 : 0;
      return slotHtml(b === 'potion' ? itemIcon('potion') : dishIcon(dish ?? 'stew'), String(i + 4), `belt${i}`, b === 'potion' ? '물약' : dish ? DISHES[dish].name : '음식', { count: String(n), off: !n });
    }).join('')}`);
  }
  private updateTools(state: GameState, civ: Civ, hero: Unit, news: number): void {
    const ready = learnable(state, civ) > 0 || !!eraTodo(state, civ)?.ready;
    const hall = state.buildings.find(b => b.civId === civ.id && b.type === 'hall');
    const picks = hero.cards?.offers.length ?? 0;
    for (const [key, n] of [['K', picks], ['I', news]] as const) {
      const tag = this.toolRow.querySelector<HTMLElement>(`[data-key="${key}"]`)!, many = tag.querySelector('.many') ?? tag.appendChild(el('i', 'many'));
      set(many, n ? String(n) : ''); (many as HTMLElement).hidden = !n;
    }
    // 시험 모드에는 승패가 없어 그 자리에 시험 창을 둔다. 단추 수가 같아야 좁은 화면에서 무기 칸을 덮지 않는다.
    this.toolRow.querySelector<HTMLElement>('[data-key="O"]')!.hidden = state.mode !== 'sandbox'; this.toolRow.querySelector<HTMLElement>('[data-key="L"]')!.hidden = state.mode === 'sandbox';
    for (const b of this.toolRow.children as unknown as HTMLElement[]) b.classList.toggle('news', (b.dataset.key === 'T' && ready) || (b.dataset.key === 'K' && picks > 0) || (b.dataset.key === 'J' && !!hall && dist(hall.pos, hero.pos) < 12 && hero.mastery[hero.job] < 1 && state.time < 60));
  }

  // ---------- 시작과 끝 ----------

  /** 새 판을 연다. 앞 판에서 보던 것을 모두 지운다. */
  open(): void {
    this.over = this.game.inert = false; this.game.hidden = false; this.wide = false;
    this.last.clear(); this.jumps.clear(); this.changed = []; this.flow = { at: -Infinity, key: '', rate: {} }; this.siegeSeen = { key: '', from: 0 };
    this.eras.clear(); this.age.classList.remove('turned');
    this.news = []; this.bannerUntil = 0; this.banner.hidden = true; this.toast.until = 0; this.orderPings = [];
    for (const r of this.gainRows.values()) r.node.remove();
    this.gainRows.clear(); this.drawn = 0;
  }
  close(): void { this.over = this.game.inert = true; this.game.hidden = true; }
  /** 자리를 보여 주는 동안 화면 표시를 숨긴다. */
  arriving(on: boolean): void { this.game.classList.toggle('arriving', on); }
  /** 시작 화면에서 여는 설정 */
  options(open: boolean): void { this.pause.name(open ? '설정과 조작' : '잠시 멈춤', open ? '닫기' : '계속하기'); this.pause.reveal(open, this.game, true); }
  /** 시작 화면에도 놓는 '처음이에요' 칸 */
  guideCheck(): HTMLElement { return this.pause.check('guide', '처음이에요. 하나씩 알려 주세요'); }
}

/** 지금 가진 지식으로 배울 수 있는 기술의 수 */
const learnable = (state: GameState, civ: Civ): number => TECH_IDS.filter(t => techMood(state, civ, t) === 'can').length;

/** 봉화대를 놓으면 얻는 것. 아직 캘 줄 모르는 자원은 흐리게 적는다. */
function claimHtml(c: ClaimView): string {
  if (!c.tiles) return '<b>새로 얻는 땅이 없습니다</b>';
  return `<div class="row"><b>새 땅 ${c.tiles}칸</b><span class="dim">${c.goods.length ? '자리 수와 1분에 저절로 모이는 양' : '자원이 없는 땅'}</span></div>${c.goods.length ? `<div class="finds">${c.goods.map(g => `<span class="${g.ready ? '' : 'later'}">${goodIcon(g.kind)}${GOOD_NAMES[g.kind]} <b>${g.count}</b>${g.ready ? (g.rate ? `<small class="up">${rateText(g.rate)}</small>` : '') : '<small>기술 필요</small>'}</span>`).join('')}</div>` : ''}`;
}
