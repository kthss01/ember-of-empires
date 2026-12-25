import { fitJosa } from './read';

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
  shown.set(e, html); e.innerHTML = fitJosa(html);
}

let mold: HTMLTemplateElement | undefined;
/** 바뀐 곳만 고친다. 초점, 스크롤, 누르고 있는 버튼이 그대로 남아 창을 자주 다시 그려도 된다. */
export function patch(e: Element, html: string): void {
  if (shown.get(e) === html) return;
  shown.set(e, html); mold ??= document.createElement('template'); mold.innerHTML = fitJosa(html); sync(e, mold.content);
}
function sync(old: ParentNode, next: ParentNode): void {
  const a = [...old.childNodes], b = [...next.childNodes];
  b.forEach((n, i) => {
    const o = a[i];
    if (!o) old.appendChild(n);
    else if (o.nodeName !== n.nodeName || !(o instanceof Element) !== !(n instanceof Element)) o.replaceWith(n);
    else if (o instanceof Element && n instanceof Element) {
      const keep = o.hasAttribute('data-keep') && n.hasAttribute('data-keep'); // 따로 그리는 자리(내 모습)는 속을 건드리지 않는다.
      for (const at of [...o.attributes]) if (!n.hasAttribute(at.name)) o.removeAttribute(at.name);
      for (const at of [...n.attributes]) if (o.getAttribute(at.name) !== at.value) o.setAttribute(at.name, at.value);
      if (!keep) sync(o, n);
    } else if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue;
  });
  for (const o of a.slice(b.length)) o.remove();
}

export function button(html: string, click: (e: MouseEvent) => void, cls = ''): HTMLButtonElement {
  const b = el('button', cls, html);
  b.type = 'button';
  // 마우스로 누른 뒤에는 초점을 돌려줘 Space와 Enter가 다시 게임 조작이 되게 한다. 키보드로 눌렀으면 초점을 지킨다.
  b.addEventListener('click', e => { click(e); if (e.detail > 0) b.blur(); });
  return b;
}

/** 화살표를 누른 쪽에서 가장 가까운 버튼으로 초점을 옮긴다. */
export function moveFocus(root: Element, code: string): boolean {
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[code];
  if (!dir) return false;
  const all = [...root.querySelectorAll<HTMLElement>('button, input')].filter(b => b.offsetParent), now = document.activeElement;
  if (!(now instanceof HTMLElement) || !root.contains(now) || now === root) { all[0]?.focus(); return true; }
  const c = (e: Element) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, [x, y] = c(now);
  let best: HTMLElement | null = null, score = Infinity;
  for (const b of all) {
    if (b === now) continue;
    const [bx, by] = c(b), along = (bx - x) * dir[0] + (by - y) * dir[1], off = Math.abs((bx - x) * dir[1]) + Math.abs((by - y) * dir[0]);
    if (along < 4) continue;
    if (along + off * 2.5 < score) { score = along + off * 2.5; best = b; }
  }
  best?.focus(); best?.scrollIntoView({ block: 'nearest' });
  return true;
}

export const clock = (s: number) => { const t = Math.max(0, Math.ceil(s)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
