import { MATCH_SECONDS, SIEGE } from '../sim/config';
import type { GameState } from '../sim/types';

// 날씨. 보기와 듣기에만 쓰고 규칙에는 영향이 없다.
// 게임 시간과 땅의 씨앗만으로 정해지므로 같은 판의 모든 사람이 같은 날씨를 본다. three.js를 쓰지 않아 소리에서도 그대로 부를 수 있다.

export type WeatherKind = 'clear' | 'cloudy' | 'rain' | 'mist';
export interface Weather {
  /** 지금 자리 잡은 날씨. 넘어가는 동안에는 새로 오는 쪽이다. */
  kind: WeatherKind;
  /** 모두 0~1이고 천천히 바뀐다. 구름의 양, 빗줄기의 세기, 안개의 짙기, 바람의 세기 */
  cloud: number; rain: number; mist: number; wind: number;
}

/** 날씨 하나가 이어지는 시간과 다음 날씨로 넘어가는 시간(초) */
export const SPELL = 150, SHIFT = 32;
const LOOK: Record<WeatherKind, Omit<Weather, 'kind'>> = {
  clear: { cloud: 0.22, rain: 0, mist: 0, wind: 0.3 },
  cloudy: { cloud: 0.72, rain: 0, mist: 0.08, wind: 0.7 },
  rain: { cloud: 0.95, rain: 1, mist: 0.3, wind: 0.85 },
  mist: { cloud: 0.5, rain: 0, mist: 1, wind: 0.08 },
};
const smooth = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
function hash(a: number, b: number): number {
  let h = Math.imul(a ^ 0x5bd1e995, 374761393) ^ Math.imul(b, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** 판은 늘 맑게 시작한다. 비 다음에는 비가 이어지지 않는다. */
function kindAt(seed: number, spell: number): WeatherKind {
  if (spell <= 0) return 'clear';
  const pick = (n: number): WeatherKind => { const v = hash(seed, n); return v < 0.44 ? 'clear' : v < 0.7 ? 'cloudy' : v < 0.87 ? 'rain' : 'mist'; };
  const now = pick(spell);
  return now === 'rain' && spell > 1 && pick(spell - 1) === 'rain' ? 'cloudy' : now;
}

export function weatherAt(seed: number, time: number): Weather {
  const spell = Math.floor(time / SPELL), kind = kindAt(seed, spell), a = LOOK[kindAt(seed, spell - 1)], b = LOOK[kind], t = smooth((time - spell * SPELL) / SHIFT), mix = (x: number, y: number) => x + (y - x) * t;
  return { kind, cloud: mix(a.cloud, b.cloud), rain: mix(a.rain, b.rain), mist: mix(a.mist, b.mist), wind: mix(a.wind, b.wind) };
}

/** 지금 이 판의 날씨. 전투 연습은 늘 맑고, 공방전에서는 싸움을 가리지 않도록 비와 안개가 옅어진다. */
export function weatherOf(state: GameState, time = state.time): Weather {
  if (state.mode === 'duel' || state.landSeed === undefined) return { kind: 'clear', ...LOOK.clear };
  const w = weatherAt(state.landSeed, time), war = tensionOf(state, time);
  return { ...w, rain: w.rain * (1 - 0.4 * war), mist: w.mist * (1 - 0.7 * war) };
}

/** 공방전의 긴장 0~1. 예고 1분 동안 절반까지 차오르고, 열리면 1, 끝나면 40초에 걸쳐 가라앉는다. */
export function tensionOf(state: GameState, time = state.time): number {
  if (state.mode === 'duel') return 0;
  const s = state.siege;
  if (s.phase === 'warning') return 0.5 * smooth(1 - (s.until - time) / SIEGE.warning);
  if (s.phase === 'active') return 0.5 + 0.5 * smooth((time - (s.until - SIEGE.length)) / 8);
  const ended = s.round > 0 ? SIEGE.starts[s.round - 1] + SIEGE.length : MATCH_SECONDS * 2;
  return time < ended ? 0 : 1 - smooth((time - ended) / 40);
}
