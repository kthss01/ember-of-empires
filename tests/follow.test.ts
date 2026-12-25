import { describe, expect, it } from 'vitest';
import { TICK } from '../src/sim/config';
import { FOLLOW, LEAD, follow, type Followed } from '../src/render/follow';

/** 규칙은 TICK마다, 화면은 fps로 돈다. speed(t)로 +x로 가는 사람을 secs초 동안 쫓아, 프레임마다 보이는 자리를 돌려준다. */
function chase(speed: (t: number) => number, secs: number, fps = 60): { xs: number[]; real: number[] } {
  const s: Followed = { x: 0, z: 0 }, dt = 1 / fps, xs: number[] = [], real: number[] = [];
  let x = 0, time = 0, debt = 0;
  for (let f = 0; f < secs * fps; f++) {
    for (debt += dt; debt >= TICK - 1e-9; debt -= TICK) { x += speed(time) * TICK; time += TICK; }
    follow(s, x, 0, time, debt, dt);
    xs.push(s.x); real.push(x);
  }
  return { xs, real };
}
const steps = (xs: number[]) => xs.slice(1).map((x, i) => x - xs[i]);

describe('보이는 자리가 규칙 계산 사이를 잇는다', () => {
  it('한결같이 달리면 프레임마다 같은 거리를 간다', () => {
    for (const fps of [60, 30, 144]) {
      const d = steps(chase(() => 5.6, 3, fps).xs).slice(fps), want = 5.6 / fps;
      for (const step of d) expect(Math.abs(step - want)).toBeLessThan(want * 0.02);
    }
  });

  it('규칙의 자리에서 0.1초 거리 넘게 처지지 않는다', () => {
    const { xs, real } = chase(() => 5.6, 3);
    expect(real[real.length - 1] - xs[xs.length - 1]).toBeLessThan(5.6 * 0.1);
    expect(real[real.length - 1] - xs[xs.length - 1]).toBeGreaterThan(0);
  });

  it('멈춘 자리를 지나치지 않고 뒤로 물러나지도 않는다', () => {
    const { xs, real } = chase(t => (t < 1 ? 7.5 : 0), 2);
    const end = real[real.length - 1];
    expect(Math.max(...xs)).toBeLessThanOrEqual(end + 1e-6);
    for (const step of steps(xs)) expect(step).toBeGreaterThanOrEqual(-1e-9);
    expect(end - xs[xs.length - 1]).toBeLessThan(0.01);
    // 게임은 규칙이 한 번 도는 사이(TICK)까지만 내다본다. 그 거리가 처진 거리(1/FOLLOW초)보다 짧아야 지나치지 않는다.
    expect(TICK).toBeLessThan(1 / FOLLOW);
    expect(LEAD).toBeGreaterThanOrEqual(TICK);
  });

  it('떠날 때 빠르기가 오르기만 하고, 달리는 빠르기를 넘어 튀어 나가지 않는다', () => {
    const d = steps(chase(t => (t < 0.5 ? 0 : 5.6), 1.5).xs), want = 5.6 / 60;
    for (let i = 1; i < d.length; i++) { expect(d[i]).toBeGreaterThanOrEqual(d[i - 1] - 1e-4); expect(d[i]).toBeLessThan(want * 1.02); }
    expect(d[d.length - 1]).toBeGreaterThan(want * 0.98);
  });

  it('프레임 길이가 달라도 같은 자리에 온다', () => {
    const a = chase(t => (t < 1 ? 5.6 : 0), 1.3, 60).xs, b = chase(t => (t < 1 ? 5.6 : 0), 1.3, 120).xs;
    expect(Math.abs(a[a.length - 1] - b[b.length - 1])).toBeLessThan(0.02);
  });

  it('멀리 옮겨지면 바로 옮기고, 새 판에서 시각이 되돌아가도 튀지 않는다', () => {
    const s: Followed = { x: 0, z: 0 };
    follow(s, 0, 0, 10, 0, 1 / 60); follow(s, 0.3, 0, 10.05, 0, 1 / 60);
    follow(s, 40, 5, 10.1, 0.01, 1 / 60);
    expect(s.x).toBeCloseTo(40); expect(s.z).toBeCloseTo(5);
    follow(s, 41, 5, 0, 0.02, 1 / 60); // 새 판
    expect(s.x).toBeGreaterThanOrEqual(40); expect(s.x).toBeLessThan(41.01);
  });
});
