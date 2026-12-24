export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

const shown = new WeakMap<Element, string>();
/** 내용이 바뀔 때만 DOM을 고친다. */
export function set(e: Element, html: string): void {
  if (shown.get(e) === html) return;
  shown.set(e, html); e.innerHTML = html;
}

export function button(html: string, click: (e: MouseEvent) => void, cls = ''): HTMLButtonElement {
  const b = el('button', cls, html);
  b.type = 'button';
  // 마우스로 누른 뒤에는 초점을 돌려줘 Space와 Enter가 다시 게임 조작이 되게 한다. 키보드로 눌렀으면 초점을 지킨다.
  b.addEventListener('click', e => { click(e); if (e.detail > 0) b.blur(); });
  return b;
}

export const clock = (s: number) => { const t = Math.max(0, Math.ceil(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
