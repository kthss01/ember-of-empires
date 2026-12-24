import { describe, expect, it } from 'vitest';
import { BUILDINGS, SIEGE } from '../src/sim/config';
import { thinkRival } from '../src/sim/rival';
import { applyCommand } from '../src/sim/step';
import type { GameState } from '../src/sim/types';
import { dist } from '../src/sim/util';
import { makeUnit } from '../src/sim/world';
import { done, game, hall, rich, run, startSiege } from './helpers';

const troop = (s: GameState) => s.squads.find(q => q.civId === 1 && q.job === 'soldier')!;
const reinforce = (s: GameState, n: number) => { for (let i = 0; i < n; i++) makeUnit(s, 1, troop(s).id, 'soldier', { x: 36, z: -40 + i }); };
const think = (s: GameState) => { for (const c of thinkRival(s, s.civs[1])) applyCommand(s, c); };

describe('AI 지휘관', () => {
  it('난이도를 고르지 않으면 쉬움이다', () => {
    expect(game().difficulty).toBe('easy');
    expect(game(7, 'normal').difficulty).toBe('normal');
  });

  it('자재가 모자라면 그 자원을 캐게 하고, 넉넉하면 짓는다', () => {
    const s = game();
    s.civs[1].stock = { wood: 0, stone: 500, food: 500 };
    think(s);
    expect(s.buildings.filter(b => b.civId === 1)).toHaveLength(1);
    expect(s.squads.find(q => q.civId === 1 && q.job === 'gatherer')!.order).toMatchObject({ type: 'gather', kind: 'wood' });
    rich(s); think(s);
    expect(s.buildings.filter(b => b.civId === 1).length).toBeGreaterThan(1);
    expect(s.squads.find(q => q.civId === 1 && q.job === 'gatherer')!.order.type).toBe('auto');
  });

  it('예고 때 병력을 지도 가운데 쪽 길목에 모은다', () => {
    const s = game(), h = hall(s, 1).pos;
    s.siege = { phase: 'warning', until: s.time + 60, round: 1 };
    think(s);
    const o = troop(s).order;
    expect(o.type).toBe('guard');
    expect(o.type === 'guard' && dist(o.at, { x: 0, z: 0 }) < dist(h, { x: 0, z: 0 }) - 10).toBe(true);
  });

  it('공방전에 봉화대를 공격하고, 쉬움에서는 초반에 화톳마루를 노리지 않는다', () => {
    const s = game(); reinforce(s, 14); startSiege(s, 1);
    think(s);
    expect(troop(s).order.type).not.toBe('attack');
    const fort = done(s, 0, 'outpost', { x: -20, z: 20 });
    think(s);
    expect(troop(s).order).toMatchObject({ type: 'attack', at: fort.pos });
  });

  it('보통은 두 번째 공방전부터 화톳마루도 노린다', () => {
    const s = game(7, 'normal'); reinforce(s, 24); startSiege(s, 2);
    think(s);
    expect(troop(s).order).toMatchObject({ type: 'attack', at: hall(s).pos });
  });

  it('공격받으면 막으러 간다', () => {
    const s = game(), h = hall(s, 1).pos; startSiege(s);
    const foe = makeUnit(s, 0, s.squads.find(q => q.civId === 0 && q.job === 'soldier')!.id, 'soldier', { x: h.x - 14, z: h.z });
    think(s);
    expect(troop(s).order).toMatchObject({ type: 'guard', at: foe.pos });
  });

  it('무너뜨린 봉화대 자리에 자기 봉화대를 세운다', () => {
    const s = game(); rich(s);
    const at = { x: 8, z: 12 };
    s.nodes = []; s.ruins.push({ id: 9999, pos: at, civId: 0, byCiv: 1, until: 200 });
    think(s);
    expect(s.buildings.find(b => b.civId === 1 && b.type === 'outpost')?.pos).toEqual(at);
  });

  it('쉬움: 아무것도 안 해도 첫 공방전이 끝날 때까지 화톳마루가 버틴다', () => {
    const s = game(41);
    run(s, SIEGE.starts[0] + SIEGE.length + 5);
    expect(s.winner).toBeNull();
    expect(hall(s).hp).toBeGreaterThan(BUILDINGS.hall.hp * 0.7);
  }, 60000);
});
