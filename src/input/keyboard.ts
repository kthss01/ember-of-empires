/** 누르고 있는 키를 기억한다. 한글 입력 상태에서도 동작하도록 물리 키(code)를 쓴다. */
export class Keys {
  private down = new Set<string>();
  constructor(onPress: (code: string, e: KeyboardEvent) => void) {
    addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!e.repeat) onPress(e.code, e);
      this.down.add(e.code);
    });
    addEventListener('keyup', e => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
  }
  has(...codes: string[]): boolean { return codes.some(c => this.down.has(c)); }
}
