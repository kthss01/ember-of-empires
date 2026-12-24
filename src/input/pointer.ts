export interface PointerHooks {
  /** 마우스를 붙잡아도 되는 때인가 (설정, 창이 닫힘) */
  mayLock(): boolean;
  /** 시점을 돌린다. */
  look(dx: number, dy: number): void;
  wheel(delta: number): void;
  press(button: number): void;
  /** Esc 따위로 사람이 직접 풀었을 때 */
  freed(): void;
  /** 브라우저가 마우스를 붙잡지 못하게 할 때 */
  refused(): void;
}

/**
 * 마우스. 붙잡은 상태에서는 움직임이 곧 시점이고, 붙잡지 않은 상태에서는
 * 오른쪽이나 가운데 버튼을 누른 채 끌어 시점을 돌린다. 브라우저가 붙잡지 못하게 하면
 * 화면 위에서 움직이는 대로 시점을 돌리고, 가장자리에 대면 그쪽으로 계속 돈다.
 */
export class Pointer {
  x = innerWidth / 2;
  y = innerHeight / 2;
  inside = false;
  left = false;
  right = false;
  locked = false;
  /** 한 번 거절당하면 이번 판에는 다시 붙잡지 않는다. */
  broken = false;
  private middle = false;
  private releasing = false;
  private asked = 0;

  /** 마우스가 곧 시점인가. 붙잡았거나, 붙잡을 수 없어 대신하는 중이다. */
  get steering(): boolean { return this.locked || (this.broken && this.inside && this.hooks.mayLock()); }
  /** 붙잡지 못할 때 화면 가장자리에 댄 만큼 시점을 돌린다. 한 장면에 한 번 부른다. */
  tick(dt: number): void {
    if (this.locked || !this.steering) return;
    const push = (v: number, size: number) => { const zone = size * 0.12, d = v < zone ? v / zone - 1 : v > size - zone ? 1 - (size - v) / zone : 0; return d * Math.abs(d); };
    const x = push(this.x, innerWidth), y = push(this.y, innerHeight);
    if (x || y) this.hooks.look(x * 700 * dt, y * 260 * dt);
  }

  constructor(private canvas: HTMLElement, private hooks: PointerHooks) {
    canvas.addEventListener('pointerdown', e => {
      this.at(e);
      if (hooks.mayLock() && !this.locked && !this.broken) { this.lock(); return; } // 붙잡는 첫 클릭은 공격이 아니다.
      if (e.button === 0) this.left = true; else if (e.button === 2) this.right = true; else if (e.button === 1) { this.middle = true; e.preventDefault(); }
      hooks.press(e.button);
      if (!this.locked) canvas.setPointerCapture(e.pointerId);
    });
    // 누른 채 다른 버튼을 더 누르면 pointerdown이 오지 않아 mousedown으로 채운다.
    canvas.addEventListener('mousedown', e => {
      if (e.button === 0 && !this.left && (this.right || this.middle)) { this.left = true; hooks.press(0); }
      else if (e.button === 2 && !this.right && (this.left || this.middle)) { this.right = true; hooks.press(2); }
    });
    const up = (e: MouseEvent) => { if (e.button === 0) this.left = false; else if (e.button === 2) this.right = false; else if (e.button === 1) this.middle = false; };
    addEventListener('mouseup', up);
    addEventListener('pointercancel', () => this.clear());
    addEventListener('blur', () => this.clear());
    addEventListener('contextmenu', e => { if (e.target === canvas) e.preventDefault(); });
    canvas.addEventListener('pointermove', e => {
      this.at(e);
      // 붙잡은 직후 브라우저가 한꺼번에 큰 값을 보낼 때가 있어 버린다.
      if (Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      if (this.steering || this.right || this.middle) hooks.look(e.movementX, e.movementY);
    });
    canvas.addEventListener('pointerleave', () => { this.inside = false; });
    canvas.addEventListener('wheel', e => { e.preventDefault(); hooks.wheel(e.deltaY); }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      const now = document.pointerLockElement === canvas;
      if (this.locked && !now) { this.clear(); if (!this.releasing) hooks.freed(); }
      this.locked = now; this.releasing = false;
    });
    document.addEventListener('pointerlockerror', () => this.fail());
  }

  /** 창을 닫거나 화면을 눌렀을 때 다시 붙잡는다. */
  lock(): void {
    if (this.broken || this.locked) return;
    this.asked = performance.now();
    try { void Promise.resolve(this.canvas.requestPointerLock() as unknown).catch((e: DOMException) => this.fail(e?.name)); } catch { this.fail(); }
  }
  /** 창을 열 때 스스로 푼다. */
  release(): void {
    this.clear();
    if (!this.locked) return;
    this.releasing = true; document.exitPointerLock();
  }
  clear(): void { this.left = this.right = this.middle = false; }

  private at(e: MouseEvent): void { if (!this.locked) { this.x = e.clientX; this.y = e.clientY; } this.inside = true; }
  /** 방금 Esc로 풀었으면 브라우저가 1초 남짓 거절한다. 그때는 다음 클릭을 기다린다. */
  private fails: number[] = [];
  private fail(why?: string): void {
    if (this.locked || this.broken) return;
    this.fails = [...this.fails.filter(t => this.asked - t < 15000), this.asked];
    if (why === 'WrongDocumentError' || why === 'NotSupportedError' || new Set(this.fails).size >= 3) { this.broken = true; this.hooks.refused(); }
  }
}
