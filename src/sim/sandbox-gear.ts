import { ownMark } from './arms';
import { bagSize, changeJob, giveGear } from './bag';
import { CARD_IDS, MAX_LAYER } from './card-list';
import { newBook } from './cards';
import { HERO, JOBS, MASTERY } from './config';
import { AMMO, BOMBS, DISHES, ITEM_IDS, ITEMS, TEMPER } from './items';
import { maxHpOf } from './stats';
import type { DishId, Era, GameState, Grade, ItemId, TestAct, Unit } from './types';

// 시험하는 사람의 몸: 직업, 레벨, 카드, 장비, 먹고 던지는 것.

export const SUPPLY = { dishes: 5, bombs: BOMBS.max, ammo: AMMO.max, potions: HERO.potionMax, /** 고를 수 있는 가장 높은 캐릭터 레벨 */ level: 30 };

/** 새 장비를 바로 걸친다. 앞의 것은 keep이면 가방에 두고, 자리가 없으면 버린다. */
export function wearNew(state: GameState, u: Unit, name: string, keep = false, plus = 0, grade: Grade = 0): void {
  const item = name as ItemId, slot = ITEMS[item]?.slot;
  if (!slot) return;
  const old = u.gear[slot];
  u.gear[slot] = { item, plus, grade, id: state.nextId++, ...ownMark(state, u.civId, item) };
  if (slot === 'weapon') { u.act = null; u.queued = null; u.draw = 0; u.blocking = false; u.reloadAt = u.fireAt = state.time; delete u.filling; delete u.loose; if (ITEMS[item].weapon === 'gun') u.ammo = AMMO.max; }
  if (old && keep && u.bag.length < bagSize(u)) giveGear(state, u, old);
}
/** 그 시대의 옷과 무기로 갈아입힌다. 무기는 들고 있던 종류를 지키고, 입던 것은 버린다. */
export function dress(state: GameState, u: Unit, era: Era): void {
  const held = u.gear.weapon && ITEMS[u.gear.weapon.item].weapon, kind = held && held !== 'gun' ? held : 'blade';
  for (const part of [kind, 'head', 'body', 'feet', 'cloak']) wearNew(state, u, `${part}${era + 1}`);
}

export function bodyAct(state: GameState, u: Unit, t: Extract<TestAct, { act: 'job' | 'heroLevel' | 'cards' | 'gear' | 'supply' | 'emptyBag' }>): string | null {
  switch (t.act) {
    case 'job': {
      if (!Object.prototype.hasOwnProperty.call(JOBS, t.job)) return '없는 직업입니다';
      if (t.rank !== undefined && !(Number.isInteger(t.rank) && t.rank >= 1 && t.rank <= MASTERY.length)) return '없는 단계입니다';
      if (t.rank !== undefined) u.mastery[t.job] = MASTERY[t.rank - 1];
      changeJob(state, u, t.job);
      return null;
    }
    case 'heroLevel':
      if (!u.cards || !Number.isInteger(t.level) || t.level < 1 || t.level > SUPPLY.level) return '없는 레벨입니다';
      u.cards.level = t.level; u.cards.pot = 0; u.maxHp = maxHpOf(state, u); u.hp = Math.min(u.hp, u.maxHp);
      return null;
    case 'cards': {
      if (!u.cards) return '카드를 쓸 수 없습니다';
      if (t.all) for (const id of CARD_IDS) u.cards.own[id] = MAX_LAYER;
      else u.cards = { ...newBook(), level: u.cards.level, held: u.cards.held };
      return null;
    }
    case 'gear': {
      const { grade, plus } = t;
      if (!ITEM_IDS.includes(t.item)) return '없는 장비입니다';
      if (![0, 1, 2, 3].includes(grade) || !Number.isInteger(plus) || plus < 0 || plus > TEMPER.max) return '없는 등급입니다';
      wearNew(state, u, t.item, true, plus, grade);
      return null;
    }
    case 'supply': supply(u); return null;
    case 'emptyBag': u.bag = []; return null;
  }
}
/** 물약, 총알, 수류탄, 요리를 가득 채운다. */
function supply(u: Unit): void {
  u.potions = SUPPLY.potions; u.ammo = SUPPLY.ammo; u.bombs = SUPPLY.bombs;
  for (const d of Object.keys(DISHES) as DishId[]) u.dishes[d] = SUPPLY.dishes;
}
