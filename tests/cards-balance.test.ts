import { describe, expect, it } from 'vitest';
import { CARD_IDS, CARDS } from '../src/sim/card-list';
import type { CardId, CardSkill, Unit, WeaponKind } from '../src/sim/types';
import { series, type Kit } from './combat-duel';

// 자세히 재는 값과 바라는 값은 docs/12-skills-and-cards.md 13절에 있다. 여기서는 크게 벗어나는 것만 잡는다.
const wear = (skills: CardSkill[], body: CardId[] = [], job: CardId[] = [], layer = 1) => (u: Unit): void => {
  u.cards!.level = 16; u.mastery.soldier = 900; u.cards!.skills = skills; u.cards!.boards.soldier = { body, job }; for (const id of [...skills, ...body, ...job]) u.cards!.own[id] = layer;
};
const kit = (w: WeaponKind, prep: (u: Unit) => void): Kit => ({ tier: w === 'gun' ? 3 : 2, prep });

describe('카드의 균형', () => {
  it('스킬 카드는 처음 스킬보다 크게 세지도 약하지도 않다', () => {
    for (const id of CARD_IDS) { const w = CARDS[id].weapon; if (w) { const { win } = series(w, w, [kit(w, wear([id as CardSkill])), kit(w, wear([]))], 60, true); expect(win, id).toBeGreaterThan(0.27); expect(win, id).toBeLessThan(0.73); } }
  }, 60000);
  it('세 겹으로 다 갖춰도 빈 판이 이길 틈이 있다', () => {
    for (const w of ['blade', 'maul'] as const) { const { win } = series(w, w, [kit(w, wear([], ['eye', 'hide', 'callus'], ['vanguard', 'laststand', 'shieldarm'], 3)), kit(w, wear([]))], 80, true); expect(win, w).toBeGreaterThan(0.55); expect(win, w).toBeLessThan(0.92); }
  }, 60000);
});
