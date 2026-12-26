import { WORLD } from '../sim/config';
import { RAW, RESOURCE_NAMES } from '../sim/goods';
import type { Vec2 } from '../sim/types';
import type { SquadView } from './command';
import { button, el, set } from './dom';
import { RES_COLOR } from './draw-map';
import type { HudActions } from './hud';
import { unitIcon } from './icons';
import { Sheet } from './sheet';

/** 지휘 지도. 용병이 있으면 여기서도 조를 골라 보낸다. */
export class MapSheet extends Sheet {
  readonly canvas: HTMLCanvasElement;
  private text: HTMLElement;
  private command: HTMLElement;
  private buttons: HTMLButtonElement[] = [];
  private cursor: Vec2 | null = null;

  constructor(act: HudActions) {
    const box = el('div', 'card map'), canvas = el('canvas'), side = el('div', 'mapside'), head = el('div', 'row', '<h2>지도</h2>'), command = el('div', 'mapcommand'), list = el('div', 'list'), row = el('div', 'orders'), text = el('p', 'mapnote');
    super(box, '지도', 'canvas');
    this.canvas = canvas; this.text = text; this.command = command;
    canvas.width = canvas.height = 960; canvas.tabIndex = 0;
    canvas.setAttribute('role', 'application'); canvas.setAttribute('aria-label', '지도. 화살표로 자리를 옮기고 Enter로 용병을 보냅니다');
    const at = (e: MouseEvent): Vec2 => { const r = canvas.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width - 0.5) * WORLD, z: ((e.clientY - r.top) / r.height - 0.5) * WORLD }; };
    canvas.addEventListener('click', e => act.orderAt(at(e)));
    canvas.addEventListener('pointermove', e => {
      // 지도가 열릴 때 가만히 있는 마우스에도 이 신호가 온다. 키보드로 고른 자리를 지우지 않게 거른다.
      if (this.cursor && !e.movementX && !e.movementY) return;
      this.cursor = null; act.hoverMap(at(e), e.clientX, e.clientY);
    });
    canvas.addEventListener('pointerleave', () => { if (!this.cursor) act.hoverMap(null, 0, 0); });
    canvas.addEventListener('blur', () => { if (this.cursor) { this.cursor = null; act.hoverMap(null, 0, 0); } });
    canvas.addEventListener('keydown', e => {
      const move = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.code];
      if (e.code === 'Enter' && this.cursor) { e.stopPropagation(); return act.orderAt(this.cursor); }
      if (!move) return;
      e.preventDefault(); e.stopPropagation();
      const c = this.cursor ?? { x: 0, z: 0 }, lim = WORLD / 2 - 2, r = canvas.getBoundingClientRect();
      this.cursor = { x: Math.max(-lim, Math.min(lim, c.x + move[0] * 4)), z: Math.max(-lim, Math.min(lim, c.z + move[1] * 4)) };
      act.hoverMap(this.cursor, r.left + (this.cursor.x / WORLD + 0.5) * r.width, r.top + (this.cursor.z / WORLD + 0.5) * r.height);
    });
    head.append(button('<kbd>M</kbd> 닫기', () => act.toggleMap(false), 'shut'));
    for (let i = 0; i < 4; i++) { const b = button('', e => act.selectSquad(i, e.shiftKey), 'squad'); this.buttons.push(b); list.append(b); }
    row.append(button('<kbd>Z</kbd> 고르기', () => act.selectAll()), button('<kbd>C</kbd> 따라와', () => act.orderSelected('follow')), button('<kbd>V</kbd> 알아서', () => act.orderSelected('auto')));
    command.append(el('p', 'dim', '용병 조를 고르고 지도를 누르세요. 커서 옆에 무엇을 할지 먼저 보입니다.'), list, row);
    const key = (cls: string, name: string, style = '') => `<span><i class="${cls}"${style && ` style="${style}"`}></i>${name}</span>`;
    side.append(head, command, text, el('div', 'legend', key('us', '우리') + key('foe', '상대') + key('camp', '야영지') + key('relic', '옛터') + key('trader', '상인') + key('hamlet', '이웃 마을') + key('ruin', '차지할 수 있는 터') + key('news', '최근 사건')), el('div', 'legend', RAW.map(k => key('', RESOURCE_NAMES[k], `background:${RES_COLOR[k]}`)).join('')));
    text.setAttribute('role', 'status');
    box.append(canvas, side);
  }
  note(text: string, bad: boolean): void { set(this.text, text); this.text.classList.toggle('bad', bad); }
  squads(list: SquadView[], selected: Set<number>): void {
    this.command.hidden = !list.length;
    this.buttons.forEach((b, i) => {
      const s = list[i];
      b.hidden = !s;
      if (!s) return;
      set(b, `${unitIcon(s.squad.kind)}<b>${s.squad.name}</b><span></span><span class="count">${s.up}/${s.pips.length}</span><span class="do">${s.doing}</span>`);
      b.setAttribute('aria-pressed', String(selected.has(i)));
    });
  }
}
