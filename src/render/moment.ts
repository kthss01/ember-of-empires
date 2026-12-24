import * as THREE from 'three';

/** 하늘과 빛이 잠깐 달라지는 순간. 시대가 바뀔 때와 불가사의가 완공될 때 쓴다. */
export interface Moment {
  /** 빛의 색 */
  tint: string;
  /** 빛고리가 퍼져 나가는 자리 */
  at: { x: number; z: number };
  /** 세기 0~1. 남의 일이면 0.4쯤으로 옅게 부른다. */
  power?: number;
}
/** 첫 불씨의 주황에서 먼 시대의 흰빛까지. 시대가 몇이든 처음과 끝 사이를 고르게 나눠 쓴다. */
const AGES = ['#ff8a3c', '#ffc65c', '#9fe08c', '#6fd0f0', '#b9b4ff', '#f4f7ff'].map(c => new THREE.Color(c));
/** step번째 시대의 빛깔. last는 마지막 시대의 번호 */
export function ageTint(step: number, last: number): string {
  const v = Math.min(1, Math.max(0, step / Math.max(1, last))) * (AGES.length - 1), i = Math.min(AGES.length - 2, Math.floor(v));
  return `#${AGES[i].clone().lerp(AGES[i + 1], v - i).getHexString()}`;
}

/** 순간이 이어지는 시간(초). 처음 HUSH초는 빛이 숨을 죽이고, 어둑한 땅 위로 빛고리가 번진 뒤 천천히 밝아진다.
 * 시작과 빠르기는 pageant.ts의 TIDE(0.6초 뒤, 초속 22m)와 같아야 땅의 물결과 하늘의 고리가 함께 퍼진다. */
export const MOMENT_SECONDS = 8.5, HUSH = 0.6;
const ease = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 시작한 뒤 t초의 모습. hush는 어두워진 정도, glow는 빛의 세기, ring은 빛고리의 반지름(m) */
export function momentAt(t: number): { hush: number; glow: number; ring: number } {
  if (t < 0 || t >= MOMENT_SECONDS) return { hush: 0, glow: 0, ring: 0 };
  const after = t - HUSH;
  return { hush: ease(0, HUSH * 0.8, t) * (1 - ease(HUSH + 1.6, HUSH + 4.2, t)), glow: after < 0 ? 0 : ease(0, 0.35, after) * (1 - ease(2, MOMENT_SECONDS - HUSH, after)), ring: after < 0 ? 0 : after * 22 };
}
