import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CARRY, OWN_RIDES, ownSeat } from '../src/render/own-rides';
import { CANOE } from '../src/render/rides/canoe';
import type { Vehicle } from '../src/sim/types';

// 문명 고유 탈것의 모델이 그리는 쪽(vehicles.ts)과 한 약속을 지키는지 본다.
// 그리는 쪽은 부품을 이름으로 찾아 움직이고, 바퀴를 정해진 반지름으로 굴린다.

type Name = keyof typeof OWN_RIDES;
const NAMES = Object.keys(OWN_RIDES) as Name[];
const LEGS = ['legFL', 'legFR', 'legBL', 'legBR', 'tail'];
const NEED: Record<Name, string[]> = {
  chariot: ['wheelL', 'wheelR', 'team', 'team2', ...LEGS, ...LEGS.map(n => n + '2')],
  tortoise: ['log', 'wheelL', 'wheelR', 'wheelBL', 'wheelBR'],
  puller: ['arm', 'stone', 'ropes', 'wheelL', 'wheelR', 'wheelBL', 'wheelBR'],
  canoe: ['load', 'paddle'],
};
/** vehicles.ts가 바퀴를 굴릴 때 쓰는 반지름 */
const ROLL: Partial<Record<Name, number>> = { chariot: 0.5, tortoise: 0.46, puller: 0.44 };
const model = (n: Name) => OWN_RIDES[n]('#a8282c', '#f0dca8');
const tris = (g: THREE.BufferGeometry) => g.getAttribute('position').count / 3;
const box = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!; };

describe('문명 고유 탈것의 모델', () => {
  it('넷 모두 몸과 부품이 색과 면을 갖고, 빈 값이 없다', () => {
    for (const n of NAMES) {
      const m = model(n);
      for (const g of [m.body, ...Object.values(m.parts).map(p => p.geo)]) {
        for (const a of ['position', 'normal', 'color']) expect(g.getAttribute(a), `${n} ${a}`).toBeTruthy();
        expect(tris(g), n).toBeGreaterThan(0);
        expect(Array.from(g.getAttribute('position').array as Float32Array).every(Number.isFinite), n).toBe(true);
      }
    }
  });

  it('그리는 쪽이 움직이는 부품이 이름 그대로 있다', () => {
    for (const n of NAMES) for (const part of NEED[n]) expect(model(n).parts[part], `${n} ${part}`).toBeTruthy();
  });

  it('바퀴는 굴리는 반지름과 같은 크기이고 땅에 닿는다', () => {
    for (const n of NAMES) {
      const r = ROLL[n];
      if (!r) continue;
      for (const [name, p] of Object.entries(model(n).parts)) {
        if (!name.startsWith('wheel')) continue;
        const b = box(p.geo);
        expect(Math.max(b.max.y, -b.min.y, b.max.z, -b.min.z), `${n} ${name}`).toBeCloseTo(r, 1);
        expect(p.at[1], `${n} ${name}`).toBeCloseTo(r, 2);
      }
    }
  });

  it('줄당김 투석기의 줄은 굴대에서 0.84m 앞의 가로대에 매인다', () => {
    const { arm, stone, ropes } = model('puller').parts;
    expect(ropes.at[2] - arm.at[2]).toBeCloseTo(0.84, 5);
    expect(ropes.at[1]).toBeCloseTo(arm.at[1], 5);
    expect(stone.at).toEqual(arm.at);
  });

  it('몸은 땅 위에 서고, 체력 막대는 몸보다 위에 뜬다', () => {
    for (const n of NAMES) {
      const m = model(n), b = box(m.body);
      expect(b.min.y, n).toBeGreaterThan(-0.2);
      expect(m.top, n).toBeGreaterThan(b.max.y - 0.6);
    }
  });

  it('통나무배는 물에 조금 잠기되 속 바닥은 물 위에 남고, 멜 때는 머리 위에 온다', () => {
    const b = box(model('canoe').body), bob = 0.03, afloat = 0.02; // vehicles.ts는 뜬 배를 물 위로 0.02 ± 0.03만큼 올려 그린다.
    expect(b.min.y + afloat + bob).toBeLessThan(0); // 밑은 늘 물 아래
    expect(CANOE.floor - CANOE.draft + afloat - bob).toBeGreaterThan(0); // 속 바닥이 물 아래로 가면 배 안으로 물이 비친다.
    expect(ownSeat({ type: 'canoe', rider: 1 } as Vehicle, 1, true)[1]).toBeCloseTo(CANOE.floor - CANOE.draft + afloat, 5);
    expect(ownSeat({ type: 'canoe', rider: 1 } as Vehicle, 1, false)[1]).toBe(0);
    expect(CARRY + 0.05 + b.min.y).toBeGreaterThan(1.6); // 멘 배의 밑이 머리보다 위
  });

  it('한 대가 너무 무겁지 않다', () => {
    for (const n of NAMES) {
      const m = model(n), all = tris(m.body) + Object.values(m.parts).reduce((s, p) => s + tris(p.geo), 0);
      expect(all, n).toBeLessThan(12000);
    }
  });
});
