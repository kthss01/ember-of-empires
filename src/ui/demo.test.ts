import { describe, expect, it } from 'vitest';
import { Demo } from './demo';

const run = (d: Demo, seconds: number): void => { for (let i = 0; i < seconds * 30; i++) d.tick(1 / 30); };
const apart = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe('문명을 고르는 화면의 인물', () => {
  it('저절로 돌지 않는다', () => {
    const d = new Demo(); d.go('choose'); d.dress('moru', 0); d.tick(1 / 30);
    const was = d.hero.facing;
    run(d, 20);
    expect(d.hero.facing).toBe(was);
  });

  it('돌린 뒤 잡고 있으면 그대로 있고, 놓으면 몇 초 뒤 천천히 앞으로 돌아온다', () => {
    const d = new Demo(); d.go('choose'); d.dress('moru', 0); d.tick(1 / 30);
    const front = d.hero.facing;
    d.grab(true); d.spin(2.5); run(d, 10);
    expect(apart(d.hero.facing, front)).toBeCloseTo(2.5);
    d.grab(false); run(d, 3);
    expect(apart(d.hero.facing, front)).toBeCloseTo(2.5);
    let most = 0;
    for (let i = 0; i < 300; i++) { const was = d.hero.facing; d.tick(1 / 30); most = Math.max(most, apart(d.hero.facing, was) * 30); }
    expect(most).toBeLessThan(1.6); // 1초에 90도보다 느리다
    expect(apart(d.hero.facing, front)).toBeLessThan(0.02);
  });

  it('장면이 바뀌면 카메라가 이어서 날아가지 않는다', () => {
    const d = new Demo(), title = d.stage(0, 1.6).scene;
    d.go('choose');
    expect(d.stage(0, 1.6).scene).not.toBe(title);
  });
});
