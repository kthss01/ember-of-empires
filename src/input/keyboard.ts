/** 누르고 있는 키를 기억한다. 한글 입력 상태에서도 동작하도록 물리 키(code)를 쓴다. */
export class Keys {
  private down = new Set<string>();
  /** onPress는 누르고 있을 때의 반복도 받는다. 필요 없으면 e.repeat으로 거른다. */
  constructor(onPress: (code: string, e: KeyboardEvent) => void) {
    addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey || usedByControl(e)) return;
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      onPress(e.code, e);
      this.down.add(e.code);
    });
    addEventListener('keyup', e => this.down.delete(e.code));
    addEventListener('blur', () => this.clear());
  }
  has(...codes: string[]): boolean { return codes.some(c => this.down.has(c)); }
  clear(): void { this.down.clear(); }
}

/** 버튼이나 조절 막대를 키보드로 쓰는 중이면 게임 조작으로 받지 않는다. */
function usedByControl(e: KeyboardEvent): boolean {
  const t = e.target instanceof Element ? e.target : null;
  if (t?.closest('button') && /^(Space|Enter|NumpadEnter)$/.test(e.code)) return true;
  return !!t?.closest('input') && /^(Space|Enter|NumpadEnter|Arrow.*|Home|End|Page.*)$/.test(e.code);
}
