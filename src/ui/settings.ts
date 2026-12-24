export interface Settings {
  /** 마우스로 화면을 돌리는 빠르기. 1이 기본 */
  sens: number;
  sound: boolean;
  sfx: number;
  music: number;
  shadows: boolean;
  /** 처음 하는 사람을 위한 안내를 보일지 */
  guide: boolean;
}

const KEY = 'first-ember.settings';
const BASE: Settings = { sens: 1, sound: true, sfx: 0.7, music: 0.45, shadows: true, guide: true };
const within = (v: unknown, lo: number, hi: number, base: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : base);
const flag = (v: unknown, base: boolean) => (typeof v === 'boolean' ? v : base);

export function loadSettings(): Settings {
  let raw: Partial<Record<keyof Settings, unknown>> = {};
  try { raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* 저장소를 못 쓰면 기본값으로 시작한다 */ }
  return {
    sens: within(raw.sens, 0.3, 2.5, BASE.sens), sound: flag(raw.sound, BASE.sound),
    sfx: within(raw.sfx, 0, 1, BASE.sfx), music: within(raw.music, 0, 1, BASE.music),
    shadows: flag(raw.shadows, BASE.shadows), guide: flag(raw.guide, BASE.guide),
  };
}

export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 저장이 막혀도 이번 판에는 적용된다 */ }
}
