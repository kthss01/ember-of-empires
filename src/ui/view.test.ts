import { describe, expect, it } from 'vitest';
import { clearDistance, EYE, hitBlock, toAim, type Block } from '../render/camera';
import { step } from '../sim/step';
import { dist } from '../sim/util';
import { game, hero } from '../../tests/helpers';
import { Guide } from './guide';
import { setUpPractice } from './practice';
import { Watcher } from './watch';

const flat = () => 0, round: Block = { id: 1, pos: { x: 0, z: -10 }, top: 5, radius: 2, rot: null }, eye = { x: 0, y: 1.5, z: 0 };

describe('카메라', () => {
  it('둥근 건물 앞에서 멈추고 지붕 위로는 지나간다', () => {
    expect(hitBlock(eye, { x: 0, y: 0, z: -1 }, round)).toBeCloseTo(8); expect(hitBlock(eye, { x: 0, y: 0, z: 1 }, round)).toBe(Infinity);
    expect(hitBlock({ ...eye, y: 6 }, { x: 0, y: 0, z: -1 }, round)).toBe(Infinity); expect(hitBlock(eye, { x: 1, y: 0, z: 0 }, round)).toBe(Infinity);
  });
  it('안에 갇히면 막지 않는다', () => { expect(hitBlock({ x: 0, y: 1, z: -10 }, { x: 0, y: 0, z: -1 }, round)).toBe(Infinity); });
  it('땅과 건물에 파묻히지 않는다', () => {
    expect(clearDistance(eye, { x: 0, y: 0, z: -1 }, 12, [round], flat)).toBeLessThan(8); expect(clearDistance(eye, { x: 0, y: 0, z: 1 }, 12, [round], flat)).toBe(12);
    const down = clearDistance(eye, { x: 0, y: -0.5, z: 0.866 }, 12, [], flat); expect(eye.y - down * 0.5).toBeGreaterThan(0); expect(down).toBeLessThan(3);
  });
  it('눈높이의 점을 겨누면 각도가 0이고, 위를 겨누면 양수다', () => {
    const a = toAim({ x: 0, z: 0 }, { x: 3, y: EYE, z: -4 }, flat, false); expect(a.dir.x).toBeCloseTo(0.6); expect(a.dir.z).toBeCloseTo(-0.8); expect(a.pitch).toBeCloseTo(0);
    expect(toAim({ x: 0, z: 0 }, { x: 0, y: 5, z: -4 }, flat, false).pitch).toBeGreaterThan(0);
    // 언덕 위에 선 상대는 언덕의 높이를 빼고 잰다.
    expect(toAim({ x: 0, z: 0 }, { x: 0, y: 3 + EYE, z: -10 }, () => 3, false).pitch).toBeCloseTo(0);
  });
});

describe('처음 안내', () => {
  it('걸으면 다음으로 넘어가고, 상태를 바꾸지 않는다', () => {
    const s = game(), me = hero(s), g = new Guide(); g.restart(s);
    me.hero!.dir = { x: 1, z: 0 };
    let done: string | null = null;
    for (let i = 0; i < 60 && !done; i++) { me.pos.x += 0.5; const before = JSON.stringify(s); g.view(s, me); done = g.update(s, me); expect(JSON.stringify(s)).toBe(before); }
    expect(done).toBe('움직이기'); expect(g.view(s, me)!.title).toBe('캐기'); expect(g.view(s, me)!.at).not.toBeNull();
  });
  it('일어날 때의 순간 이동은 걸은 것으로 치지 않는다', () => {
    const s = game(), me = hero(s), g = new Guide(); g.restart(s);
    me.hero!.dir = { x: 1, z: 0 }; g.update(s, me); me.pos.x += 60; expect(g.update(s, me)).toBeNull();
  });
});

describe('전투 연습', () => {
  it('두 캐릭터를 가까이 세우고, 저장할 수 있는 상태로 둔다', () => {
    const s = game(); s.mode = 'duel'; setUpPractice(s);
    const [a, b] = s.units; expect(s.units).toHaveLength(2); expect(dist(a.pos, b.pos)).toBeLessThan(9); expect(a.job).toBe('soldier'); expect(a.gear.weapon).not.toBeNull();
    expect(JSON.parse(JSON.stringify(s))).toEqual(s); for (let i = 0; i < 100; i++) step(s, 0.05); expect(s.winner).toBeNull();
  });
});

describe('신호 읽기', () => {
  it('소식과 시대를 한 번씩만 알린다', () => {
    const s = game(), me = hero(s), w = new Watcher(s, 0); w.update(s, me);
    s.civs[0].era = 1; s.events.push({ id: s.nextId++, time: s.time, civId: 0, kind: 'raid', text: '야만인', at: { x: 1, z: 1 } } as (typeof s.events)[number]);
    const kinds = w.update(s, me).map(x => x.kind); expect(kinds).toContain('era'); expect(kinds).toContain('raid');
    expect(w.update(s, me).filter(x => x.kind === 'era' || x.kind === 'raid')).toEqual([]);
  });
});
