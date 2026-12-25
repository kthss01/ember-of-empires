export interface Settings {
  /** 마우스로 화면을 돌리는 빠르기. 1이 기본 */
  sens: number;
  /** 활과 총으로 겨눌 때의 빠르기 */
  aimSens: number;
  /** 위아래를 뒤집기 */
  invert: boolean;
  /** 마우스를 화면에 붙잡아 시점을 돌리기 */
  lock: boolean;
  /** 근접 공격이 앞의 적을 향하도록 돕기 */
  assist: boolean;
  /** E를 톡 눌러도 계속 일하기. 누르고 있는 것은 늘 된다. */
  autoWork: boolean;
  /** 화면 흔들림의 세기. 0이면 끔 */
  shake: number;
  /** 맞는 순간의 짧은 멈칫 */
  stall: boolean;
  sound: boolean;
  sfx: number;
  music: number;
  /** 바람, 새, 물, 비 같은 자연 소리의 크기 */
  nature: number;
  shadows: boolean;
  /** 처음 하는 사람을 위한 안내를 보일지 */
  guide: boolean;
}

const KEY = 'first-ember.settings';
const BASE: Settings = { sens: 1, aimSens: 0.8, invert: false, lock: true, assist: true, autoWork: true, shake: 0.7, stall: true, sound: true, sfx: 0.7, music: 0.45, nature: 0.6, shadows: true, guide: true };
export const RANGES = { sens: [0.2, 3], aimSens: [0.2, 2], shake: [0, 1], sfx: [0, 1], music: [0, 1], nature: [0, 1] } as const;

/** 저장된 값을 믿지 않고 범위와 종류를 맞춘다. */
export function readSettings(raw: Partial<Record<keyof Settings, unknown>>, calm = false): Settings {
  const base = calm ? { ...BASE, shake: 0, stall: false } : BASE, out = { ...base } as Record<string, unknown>;
  for (const key of Object.keys(BASE) as (keyof Settings)[]) {
    const v = raw[key];
    if (key in RANGES) { const [lo, hi] = RANGES[key as keyof typeof RANGES]; if (typeof v === 'number' && Number.isFinite(v)) out[key] = Math.min(hi, Math.max(lo, v)); }
    else if (typeof v === 'boolean') out[key] = v;
  }
  return out as unknown as Settings;
}

export function loadSettings(): Settings {
  let raw = {};
  try { raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* 저장소를 못 쓰면 기본값으로 시작한다 */ }
  return readSettings(raw, matchMedia('(prefers-reduced-motion: reduce)').matches);
}
export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 저장이 막혀도 이번 판에는 적용된다 */ }
}
