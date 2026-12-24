import { el } from './dom';

/** 게임 화면을 덮는 큰 창(지도, 멈춤). 열리면 뒤쪽 버튼을 막고 초점을 옮긴다. */
export class Sheet {
  readonly root = el('div', 'sheet');
  private returnTo: Element | null = null;
  constructor(box: HTMLElement, name: string, private focus: string) {
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', name);
    this.root.append(box); this.root.hidden = true;
  }
  reveal(open: boolean, behind: HTMLElement, over: boolean): void {
    if (this.root.hidden !== open) return;
    this.root.hidden = !open;
    if (open) { this.returnTo = document.activeElement; behind.inert = true; this.root.querySelector<HTMLElement>(this.focus)?.focus({ preventScroll: true }); return; }
    if (over) return; // 끝 화면이 이미 초점을 가지고 있다.
    behind.inert = false;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (this.returnTo instanceof HTMLElement && behind.contains(this.returnTo)) this.returnTo.focus();
    this.returnTo = null;
  }
}
