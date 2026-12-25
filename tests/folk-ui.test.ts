import { describe, expect, it } from 'vitest';
import { applyCommand } from '../src/sim/step';
import { bellText, folkChoices, folkDoing, nextFolk } from '../src/ui/folk-read';
import { unitIcon } from '../src/ui/icons';
import { arena, game, hero, run, startSiege } from './helpers';

describe('주민 판', () => {
  it('평소에는 할 일 셋, 종이 울리면 전쟁 때의 셋을 보인다', () => {
    const s = game(3), u = hero(s); expect(folkChoices(s, u).map(c => c.id)).toEqual(['even', 'gather', 'build']);
    s.siege = { phase: 'warning', until: s.time + 60, round: 1 }; expect(folkChoices(s, u).map(c => c.id)).toEqual(['guard', 'follow', 'hide']);
    startSiege(s); expect(folkChoices(s, u).map(c => c.id)).toEqual(['guard', 'follow', 'hide']);
  });
  it('키를 세 번 누르면 셋을 모두 거쳐 처음으로 돌아온다', () => {
    const s = game(3), u = hero(s);
    for (const phase of ['peace', 'active'] as const) {
      s.siege = { phase, until: s.time + 200, round: 1 }; const seen: string[] = [];
      for (let i = 0; i < 3; i++) { const c = nextFolk(s, u)!; expect(applyCommand(s, c.cmd)).toBeNull(); seen.push(c.id); expect(folkChoices(s, u).filter(x => x.on).map(x => x.id)).toEqual([c.id]); }
      expect(new Set(seen).size).toBe(3);
    }
  });
  it('우리 편을 따라가던 주민은 한 번에 나에게 부를 수 있다', () => {
    const s = game(3), u = hero(s); startSiege(s); Object.assign(s.civs[u.civId].folk!, { war: 'follow', leadId: 99999 });
    const follow = folkChoices(s, u).find(c => c.id === 'follow')!; expect(follow.on).toBe(false);
    expect(applyCommand(s, follow.cmd)).toBeNull(); expect(s.civs[u.civId].folk!.leadId).toBe(u.id);
  });
  it('종이 울리면 정해 둔 대로 무엇을 할지 말하고, 주민의 형편을 센다', () => {
    const s = game(3), u = hero(s); run(s, 5); const texts = (['guard', 'follow', 'hide'] as const).map(war => { s.civs[u.civId].folk!.war = war; return bellText(s, u.civId); });
    expect(new Set(texts).size).toBe(3); s.civs[u.civId].folk!.war = 'hide'; startSiege(s); run(s, 25); expect(folkDoing(s, u.civId)).toBe('숨음 3');
  });
  it('주민이 없는 판에는 판이 없다', () => {
    const s = arena(), u = hero(s); expect(folkChoices(s, u)).toEqual([]); expect(nextFolk(s, u)).toBeNull(); expect(bellText(s, u.civId)).not.toMatch('주민'); expect(unitIcon('villager')).not.toBe(unitIcon('chief'));
  });
});
