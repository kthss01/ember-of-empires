import { ITEMS, slash, thrust, WEAPONS, type ItemSpec, type WeaponSpec } from './items';
import { weaponOf } from './stats';
import type { FactionId, Gear, GameState, ItemId, StyleId, Unit } from './types';

// 손에 든 무기가 실제로 어떻게 움직이는지는 armsOf 하나로 읽는다.
// 기본은 items.ts의 WEAPONS다. 문명 전용 무기(UNIQUE)와 새 종류(STYLES)는 거기서 다른 것만 덮어쓴다.

/** 문명 전용 무기. 있는 물건의 이름, 값, 쓰는 법을 바꾼다. 어느 문명이 만들었는지는 Gear.own에 남아, 남의 손에 넘어가도 그대로다. */
export interface Unique { item: Partial<ItemSpec>; use: Partial<WeaponSpec> }
const HALBERD: Partial<WeaponSpec> = { name: '극', pull: { reach: 1.5, slow: 0.4, seconds: 0.8 } };
const MACUAHUITL: Partial<WeaponSpec> = { name: '마콰위틀', breaks: 1.1, bleed: { share: 0.25, seconds: 4 } };
export const UNIQUE: Partial<Record<FactionId, Partial<Record<ItemId, Unique>>>> = {
  moru: {
    blade3: {
      item: { name: '군단검과 큰 방패', damage: 42, cost: { steel: 10, plank: 6, leather: 2 }, desc: '큰 방패로 더 많이 막고, 막은 채로도 성큼성큼 나아갑니다. 마지막 찌르기가 더 멀리 닿습니다' },
      use: { name: '군단검과 큰 방패', guard: 0.92, guardPace: 0.65, strokes: [WEAPONS.blade.strokes[0], WEAPONS.blade.strokes[1], thrust(1.29, 1.4)] },
    },
  },
  seori: {
    spear2: { item: { name: '청동극', damage: 37, cost: { bronze: 7, plank: 6 }, desc: '마지막 찌르기를 거두며 옆날로 적을 끌어당겨 느리게 합니다' }, use: HALBERD },
    spear3: { item: { name: '강철극', damage: 55, cost: { steel: 9, plank: 8, cloth: 2 }, desc: '마지막 찌르기를 거두며 옆날로 적을 끌어당겨 느리게 합니다' }, use: HALBERD },
  },
  neoul: {
    cleaver2: { item: { name: '마콰위틀', damage: 40, cost: { plank: 6, stone: 40, bronze: 2 }, desc: '흑요석 날에 맞은 적은 4초 동안 피를 더 흘립니다. 막기를 깨는 힘은 약합니다' }, use: MACUAHUITL },
    cleaver3: { item: { name: '별돌 마콰위틀', damage: 59, cost: { plank: 8, stone: 50, gem: 1, steel: 3 }, desc: '흑요석 날에 맞은 적은 4초 동안 피를 더 흘립니다. 막기를 깨는 힘은 약합니다' }, use: MACUAHUITL },
  },
};
export const uniqueOf = (own: FactionId | undefined, item: ItemId): Unique | undefined => (own ? UNIQUE[own]?.[item] : undefined);

/** 새 종류. 물건은 닮은 무기의 weapon과 이 style을 함께 적는다. 스킬과 모델은 weapon을, 싸움은 style을 따른다. */
export const STYLES: Record<StyleId, Partial<WeaponSpec>> = {
  dagger: { name: '단검', reach: 1.5, arc: 1.2, windup: 0.13, active: 0.1, total: 0.4, combo: [1, 1, 1.05, 1.5], strokes: [thrust(1, 0.7), thrust(1, 0.7), slash(0.5, -0.5, 0.6), thrust(1.15, 1)], through: 0.5, guard: 0.4, siege: 0.7, stagger: 0.6, back: 1.8, dodge: 0.75, dart: 2.2 },
  flail: { name: '도리깨', reach: 2.2, arc: 1.9, windup: 0.3, active: 0.18, total: 0.75, combo: [1, 1.05, 1.5], strokes: [slash(-0.5, 0.5, 0.8), slash(0.5, -0.5, 0.8), slash(-0.7, 0.7, 1.1)], through: 0.8, guard: 0.75, siege: 1, stagger: 1.2, breaks: 1, over: 0.5 },
  crossbow: { name: '쇠뇌', draw: undefined, range: 40, speed: 48, reload: 2.4, recoil: 0.3, stagger: 1.1, breaks: 1.5, hip: 0.05 },
  scatter: { name: '나팔총', range: 12, speed: 90, reload: 4, recoil: 0.55, stagger: 3, pellets: { count: 8, spread: 0.2, aimed: 0.11 } },
};

const merged = new Map<object, WeaponSpec>();
/** 물건 하나의 쓰는 법. own은 만든 문명 */
export function useOf(item: ItemId, own?: FactionId): WeaponSpec {
  const { style, weapon } = ITEMS[item], base = WEAPONS[weapon ?? 'blade'], over = uniqueOf(own, item)?.use ?? (style && STYLES[style]);
  if (!over) return base;
  // 극처럼 두 등급이 같은 덮어쓰기를 함께 쓰면 바탕도 같다.
  let spec = merged.get(over);
  if (!spec) merged.set(over, (spec = { ...base, ...over }));
  return spec;
}
/** 이 사람이 든 무기의 수치와 쓰는 법 */
export const armsOf = (u: Unit): WeaponSpec => { const g = u.kind === 'hero' ? u.gear.weapon : null; return g ? useOf(g.item, g.own) : WEAPONS[weaponOf(u)]; };
/** 만든 문명까지 살핀 물건의 이름, 값, 피해 */
export const specOfItem = (item: ItemId, own?: FactionId): ItemSpec => { const x = uniqueOf(own, item); return x ? { ...ITEMS[item], ...x.item } : ITEMS[item]; };
export const itemOf = (g: Gear): ItemSpec => specOfItem(g.item, g.own);
/** 이 문명이 만들면 붙는 표시. 전용이 아니면 아무것도 남기지 않는다. */
export const ownMark = (s: GameState, civId: number, item: ItemId): Pick<Gear, 'own'> => { const c = s.civs[civId]; return !c.wild && uniqueOf(c.factionId, item) ? { own: c.factionId } : {}; };
/** 지금 다시 재는 중인가. 총은 총알이 있어야 잰다. */
export const reloading = (u: Unit, time: number): boolean => !!armsOf(u).reload && time < u.reloadAt && (weaponOf(u) !== 'gun' || u.ammo > 0);
