import './start.css';
import { DIFFICULTY_NAMES, ERA_NAMES, FACTIONS, MATCH_SECONDS, TRAITS } from '../sim/config';
import { LOOK_ERA } from '../sim/era';
import type { Difficulty, Era, FactionId, Mode } from '../sim/types';
import { button, el, set } from './dom';
import type { DemoStep } from './demo';
import { emblemSvg } from './emblem-svg';
import { ERA_LIST } from './flow';
import { uiIcon } from './icons';
import { titleHtml } from './title';

export interface StartChoice { faction: FactionId; /** 겨룰 문명 */ rival: FactionId; difficulty: Difficulty; mode: Mode }
export interface StartHook {
  /** 고르는 동안 뒤에 세워 둔 인물과 마을을 바꾼다. */
  show(step: DemoStep, faction: FactionId, era: Era): void;
  /** 인물을 끌어서 돌린다 (px) */
  spin(px: number): void;
  /** 인물을 잡거나 놓는다. */
  grab(on: boolean): void;
  tick(): void;
  settings(): void;
  start(choice: StartChoice): void;
  /** 막이 걷히기 시작할 때. 이때부터 판의 시간이 흐른다. */
  raise(): void;
}

const IDS = Object.keys(FACTIONS) as FactionId[];
const KEY = 'first-ember.last';
/** 막이 다 덮였다는 소식이 이만큼(ms) 지나도 없으면 그냥 장면을 바꾼다. */
const DIM_MOST = 600;
/** 문명 규칙이 능력을 하나씩 나눠 적어 두었으면 그대로 보인다. */
const perksOf = (id: FactionId): { name: string; desc: string }[] => (TRAITS[id] as { perks?: { name: string; desc: string }[] }).perks ?? [];

/** 제목 화면과 문명 고르기. 뒤에는 3D 장면이 그대로 보인다. */
export class StartScreen {
  readonly root = el('div', 'opening');
  private title = el('section', 'title-page');
  private choose = el('section', 'choose');
  private about = el('div', 'panel about');
  private rivals = el('div', 'seg rivals');
  private choice: { faction: FactionId; rival: FactionId | null; difficulty: Difficulty; mode: Mode };
  private era: Era = ERA_LIST[0];
  private step: DemoStep = 'title';
  private paint: (() => void)[] = [];
  private first: HTMLButtonElement;
  /** 장면을 갈아 끼우는 동안 3D 화면만 어둡게 덮는 막 */
  private dim = el('div', 'dim-out');
  private swap = 0;
  private busy = false;

  constructor(private hook: StartHook, guide: HTMLElement) {
    this.choice = { rival: null, mode: 'match', ...last() };
    // 제목
    const menu = el('nav', 'menu');
    this.first = button(`${uiIcon('auto')}<b>문명 한 판</b><small>AI 문명과 겨루는 ${Math.round(MATCH_SECONDS / 60)}분</small>`, () => this.open('match'), 'big-go');
    menu.append(this.first, button(`${uiIcon('attack')}<b>전투 연습</b><small>한 명과 겨루며 손에 익히기</small>`, () => this.open('duel')), button(`${uiIcon('auto')}<b>시험 모드</b><small>시대와 탈것을 마음대로 바꿔 보기</small>`, () => this.open('sandbox')), button(`${uiIcon('gear')}<b>설정과 조작</b><small>소리, 화면, 키 안내</small>`, () => hook.settings()));
    this.title.append(el('div', 'name', `${titleHtml()}<p>작은 불씨 하나로 시작해 문명을 키웁니다.<br>직접 캐고, 만들고, 짓고, 싸우세요.</p>`), menu);
    // 화면 아래에서 피어오르는 불티. 자리와 때는 번호로 흩어 놓는다.
    const sparks = el('div', 'sparks', Array.from({ length: 16 }, (_, i) => `<i style="left:${(i * 61.8) % 100}%;--s:${(6 + ((i * 37) % 50) / 10).toFixed(1)}s;--d:-${((i * 53) % 90) / 10}s;--x:${((i * 29) % 90) - 30}px;--z:${(0.5 + ((i * 17) % 10) / 12).toFixed(2)}"></i>`).join(''));
    sparks.setAttribute('aria-hidden', 'true'); this.title.prepend(sparks);
    // 문명 고르기
    const civs = el('div', 'civs');
    civs.setAttribute('role', 'group'); civs.setAttribute('aria-label', '우리 문명');
    for (const id of IDS) {
      const b = button(`${emblemSvg(id)}<b>${FACTIONS[id].name}</b><small>${TRAITS[id].name}</small>`, () => { this.choice.faction = id; if (this.choice.rival === id) this.choice.rival = null; this.refresh(); }, 'civ');
      b.style.setProperty('--c', FACTIONS[id].color);
      this.paint.push(() => b.setAttribute('aria-pressed', String(this.choice.faction === id)));
      civs.append(b);
    }
    const head = el('header', 'row', '<h2></h2>'), back = button('<kbd>Esc</kbd> 처음으로', () => this.go('title'), 'quiet');
    this.paint.push(() => set(head.querySelector('h2')!, this.choice.mode === 'sandbox' ? '누구로 시험할까요?' : this.choice.mode === 'duel' ? '누구로 연습할까요?' : '어느 문명을 이끌까요?'));
    head.append(back);
    const eras = el('div', 'seg eras');
    eras.setAttribute('role', 'group'); eras.setAttribute('aria-label', '시대별 모습');
    // 모습이 마련된 시대만 보여 준다.
    for (const e of ERA_LIST.filter(x => x <= LOOK_ERA)) { const b = button(ERA_NAMES[e], () => { this.era = e; this.refresh(); }); this.paint.push(() => b.setAttribute('aria-pressed', String(this.era === e))); eras.append(b); }
    const turn = el('div', 'turntable'), foot = el('footer', 'panel foot'), levels = el('div', 'seg');
    levels.setAttribute('role', 'group'); levels.setAttribute('aria-label', '상대의 세기'); this.rivals.setAttribute('role', 'group'); this.rivals.setAttribute('aria-label', '겨룰 문명');
    for (const [id, name] of Object.entries(DIFFICULTY_NAMES) as [Difficulty, string][]) { const b = button(name, () => { this.choice.difficulty = id; this.refresh(); }); this.paint.push(() => b.setAttribute('aria-pressed', String(this.choice.difficulty === id))); levels.append(b); }
    turn.setAttribute('aria-hidden', 'true');
    turn.addEventListener('pointermove', e => { if (e.buttons & 1) hook.spin(e.movementX); });
    turn.addEventListener('pointerdown', e => { turn.setPointerCapture(e.pointerId); hook.grab(true); });
    turn.addEventListener('lostpointercapture', () => hook.grab(false));
    const look = el('div', 'look-row', '<span class="dim">시대별 모습</span>'); look.append(eras, el('span', 'dim', '끌어서 돌려 보기'));
    const set1 = el('div', 'set', '<h3>상대</h3>'), set2 = el('div', 'set', '<h3>상대의 세기</h3>');
    set1.append(this.rivals); set2.append(levels);
    const go = button('시작하기', () => void this.launch(), 'go');
    foot.append(set1, set2, guide, go);
    this.choose.append(head, civs, this.about, turn, look, foot);
    this.choose.hidden = true;
    this.paint.push(() => { guide.hidden = this.choice.mode !== 'match'; });
    this.dim.setAttribute('aria-hidden', 'true');
    this.dim.addEventListener('transitionend', () => { if (this.dim.classList.contains('on')) this.turnOver(); });
    this.root.append(this.dim, this.title, this.choose);
    this.root.addEventListener('keydown', e => { if (e.code === 'Escape' && this.step === 'choose' && !this.busy) this.go('title'); });
    this.refresh();
  }

  focus(): void { if (this.step === 'title') this.first.focus({ preventScroll: true }); }
  private open(mode: Mode): void { this.choice.mode = mode; this.go('choose'); }
  private go(step: DemoStep): void {
    this.step = step; this.title.hidden = step !== 'title'; this.choose.hidden = step === 'title';
    this.hook.tick(); this.write();
    // 카메라가 인물을 뚫고 지나가지 않게, 막이 다 덮은 사이에 자리를 옮긴다(turnOver).
    this.dim.classList.add('on'); clearTimeout(this.swap);
    this.swap = window.setTimeout(() => this.turnOver(), DIM_MOST);
    if (step === 'title') this.first.focus({ preventScroll: true }); else this.choose.querySelector<HTMLElement>('.civ[aria-pressed="true"]')?.focus({ preventScroll: true });
  }

  /** 막 뒤에서 장면을 바꾸고, 새 장면이 그려진 다음에 막을 걷는다. */
  private turnOver(): void {
    if (!this.swap) return;
    clearTimeout(this.swap); this.swap = 0; this.show();
    requestAnimationFrame(() => requestAnimationFrame(() => { if (!this.swap) this.dim.classList.remove('on'); }));
  }
  private refresh(): void { this.write(); this.show(); }
  private show(): void { this.hook.show(this.step, this.choice.faction, this.era); }
  private write(): void {
    const { faction } = this.choice, t = TRAITS[faction], f = FACTIONS[faction], perks = perksOf(faction);
    for (const p of this.paint) p();
    this.root.style.setProperty('--civ', f.color);
    set(this.about, `<div class="who">${emblemSvg(faction)}<div><h1>${f.name}</h1><p>${f.motto}</p></div></div><h3>${t.name}</h3>${perks.length ? `<ul>${perks.map(p => `<li><b>${p.name}</b><span>${p.desc}</span></li>`).join('')}</ul>` : `<p>${t.desc}</p>`}`);
    this.rivals.replaceChildren(...[null, ...IDS.filter(id => id !== faction)].map(id => {
      const b = button(id ? `<i style="background:${FACTIONS[id].color}"></i>${FACTIONS[id].name}` : '아무나', () => { this.choice.rival = id; this.refresh(); });
      b.setAttribute('aria-pressed', String(this.choice.rival === id));
      return b;
    }));
  }

  /** 새 땅을 만드는 동안 화면을 덮어 두었다가, 다 되면 걷는다. */
  private async launch(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const { faction, difficulty, mode } = this.choice, others = IDS.filter(id => id !== faction), rival = this.choice.rival ?? others[Math.floor(Math.random() * others.length)];
    remember(this.choice);
    const veil = veilFor(faction, mode === 'sandbox' ? '시험 땅으로 갑니다' : mode === 'duel' ? '연습터로 갑니다' : `${FACTIONS[rival].name}${josaWa(FACTIONS[rival].name)} 겨룹니다`);
    this.root.after(veil);
    await pause(520);
    const from = performance.now();
    this.root.remove();
    this.hook.start({ faction, rival, difficulty, mode });
    await pause(Math.max(700, 1500 - (performance.now() - from)));
    veil.classList.add('lift'); this.hook.raise();
    setTimeout(() => veil.remove(), 900);
  }
}
const josaWa = (w: string): string => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c < 11172 && c % 28 ? '과' : '와'; };
const pause = (ms: number) => new Promise<void>(done => setTimeout(done, ms));
/** 화면을 덮는 막. 문양과 첫 시대의 이름을 보여 준다. */
export function veilFor(faction: FactionId, line: string): HTMLElement {
  const f = FACTIONS[faction], v = el('div', 'veil', `<div>${emblemSvg(faction)}<b>${f.name}</b><p>${f.motto}</p><span>${line}</span></div>`);
  v.style.setProperty('--c', f.color); v.setAttribute('role', 'status');
  return v;
}

/** 지난번에 고른 것. 저장된 값은 믿지 않고 아는 것만 쓴다. */
function last(): { faction: FactionId; difficulty: Difficulty } {
  let raw: { faction?: unknown; difficulty?: unknown } = {};
  try { raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* 처음이거나 저장소를 못 쓰면 첫 문명으로 둔다 */ }
  return { faction: IDS.find(x => x === raw.faction) ?? IDS[0], difficulty: (Object.keys(DIFFICULTY_NAMES) as Difficulty[]).find(x => x === raw.difficulty) ?? 'easy' };
}
function remember(c: { faction: FactionId; difficulty: Difficulty }): void { try { localStorage.setItem(KEY, JSON.stringify({ faction: c.faction, difficulty: c.difficulty })); } catch { /* 저장이 막혀도 놀이에는 지장이 없다 */ } }
