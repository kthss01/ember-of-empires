import './folk.css';
import { FOLK_WARS } from '../sim/config';
import { folkOf } from '../sim/folk';
import { folkLimit } from '../sim/territory';
import type { GameState, Unit } from '../sim/types';
import { button, el, set } from './dom';
import { folkAtWar, folkChoices, folkDoing, type FolkChoice } from './folk-read';
import { unitIcon } from './icons';

/** 늘 보이는 주민 판. 명령 단추 셋과 주민이 지금 하는 일 */
export class FolkPanel {
  readonly root = el('section', 'panel folk');
  private head = el('div', 'row');
  private buttons: HTMLButtonElement[] = [];
  private note = el('p', 'dim');
  private choices: FolkChoice[] = [];
  private war = false;
  constructor(give: (c: FolkChoice) => void) {
    this.root.setAttribute('aria-label', '주민과 명령');
    const row = el('div', 'orders');
    for (let i = 0; i < 3; i++) { const b = button('', () => { const c = this.choices[i]; if (c) give(c); }); this.buttons.push(b); row.append(b); }
    this.root.append(this.head, row, this.note);
  }
  update(state: GameState, hero: Unit): void {
    this.choices = folkChoices(state, hero);
    this.root.hidden = !this.choices.length;
    if (this.root.hidden) return;
    const war = folkAtWar(state), folk = state.civs[hero.civId].folk!;
    set(this.head, `${unitIcon('villager')}<b>주민 ${folkOf(state, hero.civId).length}/${folkLimit(state, hero.civId)}</b><span class="dim">${folkDoing(state, hero.civId)}</span><kbd>U</kbd>`);
    this.choices.forEach((c, i) => { const b = this.buttons[i]; set(b, c.name); b.title = c.desc; b.setAttribute('aria-pressed', String(c.on)); });
    set(this.note, war ? '' : `종이 울리면: ${FOLK_WARS[folk.war].name}`); this.note.hidden = war;
    // 종이 울려 단추가 바뀌는 순간 한 번 눈에 띄게 한다.
    if (war && !this.war) this.root.animate([{ boxShadow: 'inset 0 0 0 99px rgb(255 179 71 / .6)' }, { boxShadow: 'inset 0 0 0 99px rgb(255 179 71 / 0)' }], { duration: 900, iterations: 2, easing: 'ease-out' });
    this.war = war;
  }
}
