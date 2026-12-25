// 걸음의 박자와 보폭. 뼈대로 움직이는 주인공(heroMotion.ts)과 부품을 흔들어 그리는 사람들(people.ts)이 같은 값을 쓴다.
// 빠르기는 모두 몸의 크기로 나눈 값(m/s)이다.

/** 1초에 걸음이 도는 바퀴 수(왼발과 오른발 한 걸음씩이 한 바퀴). 빨리 갈수록 걸음이 잦아진다. */
export const cadence = (v: number): number => (v < 1 ? 0.7 + 0.365 * v : 0.95 + 0.115 * v);

/**
 * 뼈대 없이 다리를 앞뒤로 흔들어 걷는 사람이 다리를 흔드는 각도(라디안)다.
 * 다리가 sin(걸음)으로 흔들릴 때, 발이 몸 바로 아래를 지나는 빠르기가 몸이 가는 빠르기와 같아야 디딘 발이 땅에서 밀려 보이지 않는다.
 * leg는 엉덩이에서 발바닥까지의 길이(m)다.
 */
export const swingOf = (v: number, leg: number): number => Math.min(0.8, v / (2 * Math.PI * cadence(v) * leg));
