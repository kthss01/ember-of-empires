import { CARD_IDS } from '../sim/card-list';
import { AMMO } from '../sim/items';
import { settleBag } from '../sim/bag';
import { recomputeTerritory } from '../sim/territory';
import type { GameState, Gear, ItemId } from '../sim/types';
import { dist } from '../sim/util';

const gear = (item: ItemId): Gear => ({ item, plus: 0, grade: 1 });
const RACK: ItemId[] = ['blade2', 'spear2', 'cleaver2', 'maul2', 'bow2', 'gun3', 'rifle4', 'pistol4', 'auto5', 'shotgun5', 'sniper5', 'machine5'];

/**
 * 전투 연습판의 첫 자리를 꾸민다. 판을 만든 직후 한 번만 부른다.
 * 두 캐릭터를 가까이 세우고 모든 무기와 스킬을 바로 써 볼 수 있게 한다.
 */
export function setUpPractice(state: GameState): void {
  const mid = { x: 0, z: 0 };
  state.nodes = state.nodes.filter(n => dist(n.pos, mid) > 30);
  state.camps = []; state.relics = []; state.regrowth = [];
  state.units = state.units.filter(u => u.kind === 'hero');
  for (const b of state.buildings) if (b.type === 'hall') b.pos = { x: 0, z: b.civId ? -27 : 27 };
  for (const u of state.units) {
    const side = u.civId ? -1 : 1;
    u.pos = { x: 0, z: side * 4 }; u.facing = side > 0 ? Math.PI : 0;
    u.job = 'soldier';
    u.mastery = { gatherer: 900, builder: 900, crafter: 900, soldier: 900 };
    u.gear = { ...u.gear, weapon: gear(u.civId ? 'spear2' : 'blade2'), head: gear('head2'), body: gear('body2'), feet: gear('feet2') };
    if (!u.bot) { u.spare = { weapon: gear('bow2') }; u.bag = RACK.filter(i => i !== 'blade2' && i !== 'bow2').map(gear); settleBag(state, u); }
    // 모든 카드를 바로 꽂아 볼 수 있다. 상대는 처음 스킬로 싸운다.
    if (u.cards) { u.cards.level = 16; if (!u.bot) for (const id of CARD_IDS) u.cards.own[id] = 1; }
    u.potions = 5; u.ammo = AMMO.max; u.bombs = 3; u.fed = u.warmth = 100;
  }
  state.events = [];
  recomputeTerritory(state);
}
