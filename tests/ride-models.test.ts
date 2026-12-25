import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { aboard, CARRY, OWN_RIDES, ownSeat, ownTurn, pullerArm } from '../src/render/own-rides';
import { CANOE, floorAt } from '../src/render/rides/canoe';
import { PULLER } from '../src/render/rides/puller';
import { reloadOf } from '../src/sim/vehicle';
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
    expect(floorAt(0)).toBeCloseTo(CANOE.floor - CANOE.draft + afloat, 5);
    const full = { type: 'canoe', rider: 1, crew: [2, 3, 4] } as Vehicle;
    for (const id of [1, 2, 3, 4]) { // 누구나 제 자리의 속 바닥을 딛고, 그 바닥은 물 위에 있다
      const [x, y, z] = ownSeat(full, id, true);
      expect(x).toBe(0); expect(y).toBeCloseTo(floorAt(z), 5); expect(y - bob).toBeGreaterThan(0);
      expect(ownSeat(full, id, false)[1]).toBe(0);
    }
    expect(Math.abs(ownSeat({ type: 'canoe', rider: 1 } as Vehicle, 1, false)[2])).toBeLessThan(0.3); // 혼자 멜 때는 배의 가운데를 받친다
    expect(CARRY + 0.05 + b.min.y).toBeGreaterThan(1.6); // 멘 배의 밑이 머리보다 위
  });

  const ride = (type: Name, more: Partial<Vehicle> = {}): Vehicle => ({ id: 7, type, rider: 1, crew: [2, 3, 4], speed: 0, cooldown: 0, facing: 0, pos: { x: 0, z: 0 }, ...more }) as unknown as Vehicle;

  it('탄 사람의 손은 제 몸이 닿는 곳을 잡는다', () => {
    // 모델의 손잡이, 고삐, 줄, 노가 자리를 옮기면 손이 허공을 잡게 된다. 어깨에서 팔 길이 안에 있는지 본다.
    for (const n of NAMES) for (const afloat of n === 'canoe' ? [true, false] : [false]) for (const id of [1, 2, 3, 4]) {
      if (n === 'chariot' && id > 2) continue;
      const v = ride(n, n === 'chariot' ? { crew: [2] } : {}), [sx, sy, sz] = ownSeat(v, id, afloat), turn = Math.cos(ownTurn(v, id));
      for (const speed of [0, 2]) {
        const p = aboard(v, id, afloat, 3.3, speed), high = p.stance === 'kneel' ? 0.95 : 1.36;
        p.hands.forEach((h, i) => {
          if (!h || p.grip < 0.5) return;
          const d = Math.hypot(h[0] - (sx + (i ? -0.26 : 0.26) * turn), h[1] - (sy + high), h[2] - sz);
          expect(d, `${n} ${id} ${p.stance} ${i ? '오른손' : '왼손'}`).toBeLessThan(p.stance === 'lift' ? 0.62 : 0.86); // 몸을 숙이고 틀어 닿는 만큼까지
        });
        expect(p.grip).toBeGreaterThanOrEqual(0); expect(p.effort).toBeGreaterThanOrEqual(0); expect(p.effort).toBeLessThanOrEqual(1);
      }
    }
  });

  it('줄을 당기는 이는 기계를 마주 보고, 장대가 치솟으면 주저앉았다가 일어나 다시 줄을 잡는다', () => {
    const rest = ride('puller'), whole = reloadOf(rest);
    expect(ownTurn(rest, 1)).toBe(0); expect(ownTurn(rest, 2)).toBeCloseTo(Math.PI);
    expect(ownTurn(ride('puller', { speed: 1 }), 2)).toBe(0); // 굴러갈 때는 줄을 놓고 앞을 보고 걷는다
    expect(aboard(ride('puller', { speed: 1 }), 2, false, 0, 1).stance).toBe('walk');
    expect(pullerArm(rest, 0)).toBeCloseTo(PULLER.rest);
    const ready = aboard(rest, 3, false, 0, 0);
    expect(ready.stance).toBe('pull'); expect(ready.grip).toBeCloseTo(1); expect(ready.effort).toBeLessThan(0.15);
    expect(ready.hands[0]![0]).toBeLessThan(ready.hands[1]![0]); // 기계를 마주 보면 왼손이 x가 작은 쪽이다
    // 쏘는 순간: 장대가 치솟고 손잡이는 땅 가까이 내려간다
    const shot = aboard(ride('puller', { strikeAt: 10, cooldown: whole - 0.35 }), 3, false, 10, 0);
    expect(shot.effort).toBeGreaterThan(0.9); expect(shot.grip).toBeLessThan(0.1);
    // 쏜 뒤 1초: 줄은 아직 아래에 있고 사람은 일어섰다
    const stood = aboard(ride('puller', { cooldown: whole - 0.35 - 1 }), 3, false, 11, 0);
    expect(stood.effort).toBeLessThan(0.05);
    // 다 내려온 뒤에는 다시 잡는다
    const again = aboard(ride('puller', { cooldown: whole - 0.35 - 2 }), 3, false, 12, 0);
    expect(again.grip).toBeCloseTo(1); expect(again.effort).toBeLessThan(0.15);
    // 돌을 싣는 이는 주머니를 붙들었다가 쏠 때 놓는다
    expect(aboard(rest, 1, false, 0, 0).grip).toBeCloseTo(1);
    expect(aboard(ride('puller', { strikeAt: 10, cooldown: whole - 0.35 }), 1, false, 10, 0).grip).toBeLessThan(0.05);
  });

  it('한 대가 너무 무겁지 않다', () => {
    for (const n of NAMES) {
      const m = model(n), all = tris(m.body) + Object.values(m.parts).reduce((s, p) => s + tris(p.geo), 0);
      expect(all, n).toBeLessThan(12000);
    }
  });
});
