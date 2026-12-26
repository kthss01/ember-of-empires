import type * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { campLook } from '../src/render/camps';
import { CAMPS } from '../src/sim/config';

// 야만인 야영지의 시대별 모습(src/render/camps.ts)이 싸우는 가운데를 비우고, 등급과 시대에 따라 달라지는지 본다.
const LEVELS = [1, 2, 3], ERAS = [0, 1, 2, 3, 4];
const tris = (g: THREE.BufferGeometry | null): number => (g ? g.getAttribute('position').count / 3 : 0);
/** 가운데에서 잰 거리들: 불 둘레(1.4m 안)를 뺀 것 가운데 가장 가까운 곳, 가장 먼 곳, 가장 높은 곳 */
function span(g: THREE.BufferGeometry | null): { near: number; far: number; top: number } {
  let near = Infinity, far = 0, top = 0;
  if (!g) return { near, far, top };
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const r = Math.hypot(p.getX(i), p.getZ(i));
    if (r > 1.4) near = Math.min(near, r);
    far = Math.max(far, r); top = Math.max(top, p.getY(i));
  }
  return { near, far, top };
}

describe('야만인 야영지의 모델', () => {
  it('등급 셋과 시대 다섯이 모두 지어지고, 이름이 있는 만큼 모습이 있다', () => {
    for (const level of LEVELS) {
      expect(CAMPS[level].names.length).toBe(ERAS.length);
      for (const era of ERAS) {
        const look = campLook(level, era);
        for (const g of [look.live, look.dead]) {
          for (const name of ['position', 'normal', 'color']) expect(g.getAttribute(name), `${level}/${era} ${name}`).toBeTruthy();
          expect(tris(g), `${level}/${era}`).toBeGreaterThan(40);
        }
        expect(look.glow, `${level}/${era} 불`).toBeTruthy();
      }
    }
  });

  it('사람이 싸우는 가운데는 불 하나만 두고 비운다', () => {
    for (const level of LEVELS) for (const era of ERAS) {
      const look = campLook(level, era);
      // 무리는 가운데에서 3.4m에 선다(camps.ts의 fillCamp). 그 안쪽에는 불(반지름 1.4m 안)밖에 없어야 한다.
      for (const g of [look.live, look.glow, look.dead]) expect(span(g).near, `${level}/${era}`).toBeGreaterThanOrEqual(3.5);
    }
  });

  it('등급이 오르면 넓어지고, 요새가 가장 높다', () => {
    for (const era of ERAS) {
      const [a, b, c] = LEVELS.map(level => span(campLook(level, era).live));
      expect(b.far, `${era}`).toBeGreaterThan(a.far);
      expect(c.far, `${era}`).toBeGreaterThan(b.far);
      expect(c.top, `${era}`).toBeGreaterThan(a.top);
      expect(c.far, `${era}`).toBeLessThan(15); // 건물을 못 짓는 둘레(7m)보다는 넓어도, 잠을 깨는 거리(11m)를 크게 넘지 않는다
    }
  });

  it('시대마다 모습이 다르다', () => {
    for (const level of LEVELS) {
      const seen = new Set(ERAS.map(era => { const look = campLook(level, era); return `${tris(look.live)}/${tris(look.glow)}/${span(look.live).top.toFixed(2)}`; }));
      expect(seen.size, `${level}`).toBe(ERAS.length);
    }
  });

  it('천과 가죽이 바람에 흔들리고, 불에서 빛과 연기가 난다', () => {
    for (const level of LEVELS) for (const era of ERAS) {
      const look = campLook(level, era), sway = look.live.getAttribute('sway');
      expect(sway, `${level}/${era} 흔들림`).toBeTruthy();
      let moving = 0;
      for (let i = 0; i < sway.count; i++) if (sway.getX(i) || sway.getY(i) || sway.getZ(i)) moving++;
      expect(moving, `${level}/${era}`).toBeGreaterThan(30);
      expect(look.life.some(s => s.kind === 'fire'), `${level}/${era} 불빛`).toBe(true);
      expect(look.life.some(s => s.kind === 'smoke' || s.kind === 'thin' || s.kind === 'thick'), `${level}/${era} 연기`).toBe(true);
      expect(look.dead.getAttribute('sway'), `${level}/${era} 몰아낸 뒤`).toBeFalsy(); // 몰아낸 뒤에는 움직이는 것이 없다
    }
  });

  it('한 곳의 삼각형이 넉넉한 한도 안이다', () => {
    // 지금 가장 무거운 것은 굴뚝 시대의 요새(자루 담)로 11,000개쯤이다. 몰아낸 뒤의 모습은 훨씬 가볍다.
    for (const level of LEVELS) for (const era of ERAS) {
      const look = campLook(level, era);
      expect(tris(look.live) + tris(look.glow), `${level}/${era}`).toBeLessThanOrEqual([0, 4800, 7800, 12000][level]);
      expect(tris(look.dead), `${level}/${era}`).toBeLessThanOrEqual(1800);
    }
  });
});
