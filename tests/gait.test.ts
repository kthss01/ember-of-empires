import { describe, expect, it } from 'vitest';
import { cadence, swingOf } from '../src/render/gait';

// 뼈대 없이 그리는 사람들(people.ts)은 다리를 sin(걸음)으로 흔든다. 걸음은 1초에 2π × cadence(v)씩 돈다.
describe('걸음의 박자와 보폭', () => {
  it('빨리 갈수록 걸음이 잦아지고, 박자가 뚝 끊기는 데가 없다', () => {
    for (let v = 0; v < 12; v += 0.05) {
      expect(cadence(v + 0.05)).toBeGreaterThan(cadence(v));
      expect(cadence(v + 0.05) - cadence(v)).toBeLessThan(0.03);
    }
    expect(cadence(0)).toBeGreaterThan(0.5); // 아주 느려도 걸음이 멎은 듯 늘어지지 않는다
    expect(cadence(4.4 / 0.88)).toBeGreaterThan(1.3); // 주민이 뛰는 빠르기
    expect(cadence(4.4 / 0.88)).toBeLessThan(1.8);
  });

  it('발이 몸 바로 아래를 지날 때 땅에서 밀리지 않는다', () => {
    // 다리의 각도가 A·sin(걸음)이면 발이 몸 아래를 지나는 빠르기는 다리 길이 × A × 2π × 박자다. 이것이 몸이 가는 빠르기와 같아야 한다.
    for (const leg of [0.73, 0.95]) {
      for (let v = 0.2; v <= 6.6; v += 0.2) {
        const swing = swingOf(v, leg);
        if (swing >= 0.8) continue; // 다리를 더 벌릴 수 없는 빠르기
        expect(leg * swing * 2 * Math.PI * cadence(v)).toBeCloseTo(v, 6);
      }
    }
  });

  it('서 있으면 다리를 흔들지 않고, 아무리 빨라도 다리를 지나치게 벌리지 않는다', () => {
    expect(swingOf(0, 0.95)).toBe(0);
    for (let v = 0; v < 20; v += 0.5) expect(swingOf(v, 0.73)).toBeLessThanOrEqual(0.8);
    // 느리게 걸으면 보폭이 작고, 뛰면 크다
    expect(swingOf(1.5, 0.95)).toBeLessThan(0.3);
    expect(swingOf(5, 0.95)).toBeGreaterThan(0.45);
  });
});
