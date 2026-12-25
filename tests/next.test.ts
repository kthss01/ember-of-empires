import { describe, expect, it } from 'vitest';
import { lookup } from '../src/sim/lookup';
import { step } from '../src/sim/step';
import { HOP, sourceNear, storeNear } from '../src/sim/work';
import { aimedNode, isFull, nodeTag, Trail, whereToGet } from '../src/ui/next';
import { arena, hall, hero } from './helpers';

describe('다음에 할 일 알려 주기', () => {
  const world = () => {
    const s = arena(), u = hero(s), at = hall(s).pos;
    u.pos = { x: at.x + 30, z: at.z };
    s.nodes = [[1, 1.5], [2, 6], [3, 40]].map(([id, d]) => ({ id: 9000 + id, kind: 'wood' as const, pos: { x: u.pos.x + d, z: u.pos.z }, amount: 60, max: 60 }));
    return { s, u };
  };
  it('다한 것 곁의 같은 자원만 잇는다', () => {
    const { s, u } = world(); s.nodes[0].amount = 0;
    expect(sourceNear(s, u, 'wood', HOP)?.id).toBe(9002);
    s.nodes[1].amount = 0; expect(sourceNear(s, u, 'wood', HOP)).toBeNull(); expect(sourceNear(s, u, 'wood')?.id).toBe(9003);
    expect(sourceNear(s, u, 'stone')).toBeNull();
  });
  it('캘 것의 이름과 남은 양과 연장을 적는다', () => {
    const { s, u } = world(), n = aimedNode(s, u)!;
    expect(n.id).toBe(9001); expect(nodeTag(s, u, n).html).toMatch(/나무 60/); expect(nodeTag(s, u, n).html).toMatch('맨손');
    n.kind = 'iron'; expect(nodeTag(s, u, n).bad).toBe(true);
  });
  it('짐이 차면 맡길 곳을, 맡기면 캐던 자리를 가리킨다', () => {
    const { s, u } = world(), t = new Trail();
    u.hero!.work = true; step(s, 0.05); t.update(s, u); expect(t.kind).toBe('wood'); expect(t.way(s, u, null)).toBeNull();
    u.carry = { kind: 'wood', amount: 999 }; expect(isFull(s, u)).toBe(true); expect(t.way(s, u, null)?.text).toMatch('맡기기'); expect(storeNear(lookup(s), u)).toBe(hall(s));
    t.update(s, u); u.hero!.work = false; u.pos = { x: hall(s).pos.x + 10, z: hall(s).pos.z }; step(s, 0.05); expect(u.carry).toBeNull();
    t.update(s, u); expect(t.way(s, u, null)?.text).toMatch('이어 캐기');
    s.time += 20; expect(t.way(s, u, null)).toBeNull();
  });
  it('모자란 자재를 얻을 곳을 가리킨다', () => { const { s, u } = world(); expect(whereToGet(s, u, 'wood')?.text).toBe('나무 2m'); expect(whereToGet(s, u, 'plank')).toBeNull(); });
});
