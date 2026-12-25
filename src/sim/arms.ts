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
      item: { name: '군단검과 큰 방패', damage: 32, cost: { steel: 10, plank: 6, leather: 2 }, desc: '큰 방패로 더 많이 막고, 막은 채로도 성큼성큼 나아갑니다. 마지막 찌르기가 더 멀리 닿습니다' },
      use: { name: '군단검과 큰 방패', guard: 0.92, guardPace: 0.65, strokes: [WEAPONS.blade.strokes[0], WEAPONS.blade.strokes[1], thrust(1.29, 1.4)] },
    },
  },
  irang: {
    blade3: {
      item: { name: '코페시와 방패', damage: 33, cost: { steel: 9, plank: 6, leather: 2 }, desc: '낫처럼 휜 칼입니다. 세 번째 공격을 막은 적의 방패를 걸어 내려 잠깐 막지 못하게 합니다' },
      use: { name: '코페시와 방패', unhook: 0.9, breaks: 1.15 },
    },
  },
  seori: {
    spear2: { item: { name: '청동극', damage: 37, cost: { bronze: 7, plank: 6 }, desc: '마지막 찌르기를 거두며 옆날로 적을 끌어당겨 느리게 합니다' }, use: HALBERD },
    spear3: { item: { name: '강철극', damage: 42, cost: { steel: 9, plank: 8, cloth: 2 }, desc: '마지막 찌르기를 거두며 옆날로 적을 끌어당겨 느리게 합니다' }, use: HALBERD },
  },
  neoul: {
    cleaver2: { item: { name: '마콰위틀', damage: 40, cost: { plank: 6, stone: 40, bronze: 2 }, desc: '흑요석 날에 맞은 적은 4초 동안 피를 더 흘립니다. 막기를 깨는 힘은 약합니다' }, use: MACUAHUITL },
    cleaver3: { item: { name: '별돌 마콰위틀', damage: 45, cost: { plank: 8, stone: 50, gem: 1, steel: 3 }, desc: '흑요석 날에 맞은 적은 4초 동안 피를 더 흘립니다. 막기를 깨는 힘은 약합니다' }, use: MACUAHUITL },
  },
};
export const uniqueOf = (own: FactionId | undefined, item: ItemId): Unique | undefined => (own ? UNIQUE[own]?.[item] : undefined);

/** 새 종류. 물건은 닮은 무기의 weapon과 이 style을 함께 적는다. 스킬과 모델은 weapon을, 싸움은 style을 따른다. */
export const STYLES: Record<StyleId, Partial<WeaponSpec>> = {
  dagger: { name: '단검', reach: 1.5, arc: 1.2, windup: 0.13, active: 0.1, total: 0.4, combo: [1, 1, 1.05, 1.5], strokes: [thrust(1, 0.7), thrust(1, 0.7), slash(0.5, -0.5, 0.6), thrust(1.15, 1)], through: 0.5, guard: 0.4, siege: 0.7, stagger: 0.6, back: 1.8, dodge: 0.75, dart: 2.2 },
  flail: { name: '도리깨', reach: 2.2, arc: 1.9, windup: 0.3, active: 0.18, total: 0.75, combo: [1, 1.05, 1.5], strokes: [slash(-0.5, 0.5, 0.8), slash(0.5, -0.5, 0.8), slash(-0.7, 0.7, 1.1)], through: 0.8, guard: 0.75, siege: 1, stagger: 1.2, breaks: 1, over: 0.5 },
  crossbow: { name: '쇠뇌', draw: undefined, range: 40, speed: 48, reload: 2.4, recoil: 0.3, stagger: 1.1, breaks: 1.5, hip: 0.05 },
  // 굴뚝과 번갯불의 총. 누르고 있으면 every마다 나가고, 잇달아 쏠수록 퍼지고 총구가 들린다. 방패는 총알에 기력이 많이 깎인다(breaks).
  rifle: { name: '강선총', reach: 2.8, windup: 0.22, active: 0.14, total: 0.66, combo: [1, 1.15], strokes: [thrust(1, 0.8), thrust(1.05, 1)], club: 0.6, stab: true, range: 90, speed: 170, reload: 2.8, recoil: 0.4, sight: 0.002, hip: 0.07, kick: { up: 0.05, side: 0.012 }, fade: { from: 60, to: 90, least: 0.8 }, power: 1, breaks: 1.2 },
  pistol: { name: '권총', range: 30, speed: 110, reload: 0.8, each: 0.8, recoil: undefined, mag: 6, rounds: 2, every: 0.35, sight: 0.012, hip: 0.035, heat: { each: 0.012, most: 0.05, cool: 0.12 }, kick: { up: 0.022, side: 0.008 }, fade: { from: 12, to: 28, least: 0.5 }, stagger: 0.7, breaks: 1.5, heft: 2.6 },
  shotgun: { name: '산탄총', range: 18, speed: 110, reload: 0.55, each: 0.55, recoil: 0.35, mag: 6, rounds: 1, every: 1.2, sight: 0.004, hip: 0.03, kick: { up: 0.055, side: 0.014 }, pellets: { count: 8, spread: 0.13, aimed: 0.08 }, fade: { from: 6, to: 16, least: 0.25 }, stagger: 2.4, breaks: 1.6 },
  auto: { name: '자동 소총', range: 60, speed: 180, reload: 2.4, recoil: undefined, mag: 24, rounds: 6, every: 0.15, sight: 0.006, hip: 0.045, heat: { each: 0.007, most: 0.06, cool: 0.16 }, kick: { up: 0.009, side: 0.006 }, fade: { from: 30, to: 60, least: 0.6 }, stagger: 0.28, breaks: 1.6, heft: 5 },
  machine: { name: '기관총', range: 60, speed: 140, reload: 5, recoil: undefined, mag: 60, rounds: 10, every: 0.15, sight: 0.02, hip: 0.05, heat: { each: 0.002, most: 0.03, cool: 0.05 }, kick: { up: 0.004, side: 0.005 }, fade: { from: 35, to: 60, least: 0.5 }, stagger: 0.4, breaks: 1.8, heft: 5, brace: { seconds: 0.8, arc: 0.87 } },
  sniper: { name: '저격총', range: 130, speed: 240, reload: 3.2, recoil: 0.5, mag: 5, rounds: 1, every: 2.2, sight: 0, hip: 0.12, walk: 0.08, kick: { up: 0.06, side: 0.01 }, fade: { from: 100, to: 140, least: 0.9 }, power: 2.5, stagger: 2.4, breaks: 1.6, heft: 0.8 },
  twin: { name: '쌍칼', reach: 1.95, arc: 1.8, windup: 0.16, active: 0.12, total: 0.46, combo: [1, 1, 1.1, 1.5], strokes: [slash(-0.5, 0.5, 0.7), slash(0.5, -0.5, 0.7), slash(-0.5, 0.5, 0.8), slash(0.6, -0.6, 1.2)], through: 0.7, guard: 0, siege: 0.9, stagger: 0.7, flow: { each: 0.07, most: 4 }, slip: { seconds: 0.3, wait: 0.9, cost: 12 } },
  longblade: { name: '큰칼', reach: 2.8, arc: 2.2, windup: 0.32, active: 0.18, total: 0.95, combo: [1, 1.1, 1.5], strokes: [slash(-0.5, 0.5, 0.8), slash(0.5, -0.5, 0.8), slash(-0.6, 0.6, 1.2)], through: 0.85, guard: 0.5, siege: 1.2, stagger: 1.3, breaks: 1.2, charge: { step: 0.4, levels: [1, 1.35, 1.75, 2.2], breaks: 4 } },
  javelin: { name: '투창', reach: 2.6, close: { under: 1.1, power: 0.8 }, guard: 0, siege: 0.7, sight: 0.01, hip: 0.03, toss: { speed: 24, range: 25, power: 1.6, windup: 0.3, rest: 0.35, count: 3, back: 20 } },
  sling: { name: '돌팔매', draw: 0.7, hold: 0.2, recoil: 0.35, speed: 26, range: 28, stagger: 1.2, siege: 0.5, stone: true },
  handgun: { name: '손총', reach: 1.9, range: 18, reload: 2.4, recoil: 0.25, club: 0.5, stab: true, stagger: 1.4, hip: 0.035, sight: 0.012, walk: 0.008, fade: { from: 10, to: 18, least: 0.6 }, spry: true },
  scatter: { name: '나팔총', range: 12, speed: 90, reload: 4, recoil: 0.55, stagger: 3, pellets: { count: 8, spread: 0.2, aimed: 0.11 } },
};

/** 같은 종류라도 굴뚝과 번갯불에서 쓰는 법이 달라지는 물건 */
const MODERN: Partial<Record<ItemId, Partial<WeaponSpec>>> = {
  blade4: { name: '군도와 철판 방패', ward: 0.5 },
  blade5: { name: '짧은 칼과 방탄 방패', ward: 0.35, guardPace: 0.65 },
  spear5: { dart: 1.8 },
  cleaver5: { name: '야전삽', reach: 2.2, windup: 0.24, active: 0.16, total: 0.68 },
  maul5: { name: '문 부수는 망치', siege: 2.6, ride: 2 },
  bow5: { name: '도르래활', draw: 0.72, hold: 0.25 },
};

const merged = new Map<object, WeaponSpec>();
/** 물건 하나의 쓰는 법. own은 만든 문명 */
export function useOf(item: ItemId, own?: FactionId): WeaponSpec {
  const { style, weapon } = ITEMS[item], base = WEAPONS[weapon ?? 'blade'], over = uniqueOf(own, item)?.use ?? (style ? STYLES[style] : MODERN[item]);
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
/** 탄창에 남은 알. 탄창이 없는 무기는 0 */
export const roundsOf = (u: Unit): number => { const mag = armsOf(u).mag ?? 0; return Math.min(mag, u.gear.weapon?.load ?? mag); };
/** 지금 다시 재는 중인가. 총은 총알이 있어야 잰다. 탄창이 있는 총은 채우고 있을 때만 그렇다. */
export const reloading = (u: Unit, time: number): boolean => { const w = armsOf(u); return !!w.reload && time < u.reloadAt && (w.mag && u.kind === 'hero' ? !!u.filling : weaponOf(u) !== 'gun' || u.ammo > 0); };
/** 방아쇠를 당기면 바로 나가는가. 활은 늘 그렇다. */
export const loaded = (u: Unit, time: number): boolean => { const w = armsOf(u); return !w.reload || (w.mag ? roundsOf(u) > 0 && time >= (u.fireAt ?? 0) && !(u.filling && !w.each) : time >= u.reloadAt && (weaponOf(u) !== 'gun' || u.ammo > 0)); };
/** 다시 쏠 수 있을 때까지 남은 초. 총알이 없으면 Infinity */
export const waitOf = (u: Unit, time: number): number => {
  const w = armsOf(u);
  if (!w.reload) return 0;
  if (!w.mag) return weaponOf(u) === 'gun' && u.ammo <= 0 ? Infinity : Math.max(0, u.reloadAt - time);
  return roundsOf(u) > 0 && !(u.filling && !w.each) ? Math.max(0, (u.fireAt ?? 0) - time) : u.filling ? Math.max(0, u.reloadAt - time) : u.ammo > 0 ? w.reload : Infinity;
};
/** 잇달아 쏘아 달아오른 만큼 더 퍼지는 각도 */
export const heatOf = (u: Unit, time: number): number => Math.max(0, (u.heat ?? 0) - (armsOf(u).heat?.cool ?? 1) * Math.max(0, time - (u.heatAt ?? 0) - 0.15));
/** 지금 쏘면 총알이 어긋날 수 있는 각도(라디안). 규칙과 조준점이 함께 쓴다. */
export function spreadOf(u: Unit, time: number, aiming: boolean, walking: boolean): number {
  const w = armsOf(u);
  return (aiming ? w.sight ?? 0.004 : w.hip ?? 0.06) + (walking ? w.walk ?? 0.02 : 0) + heatOf(u, time);
}
/** 기관총의 받침이 선 정도 0~1. 받침이 필요 없는 무기는 1 */
export const braced = (u: Unit, time: number): number => { const b = armsOf(u).brace; return !b ? 1 : u.set ? Math.min(1, (time - u.set.at) / b.seconds) : 0; };
/** 손에 남은 투창. 던질 수 없는 무기면 0 */
export const spearsOf = (u: Unit): number => Math.max(0, (armsOf(u).toss?.count ?? 0) - (u.loose?.length ?? 0));
/** 쉬지 않고 쏠 때 1초에 주는 피해가 한 발의 몇 배인가. AI가 힘을 잴 때 쓴다. */
export const rateOf = (w: WeaponSpec): number => (w.mag ? w.mag / (w.mag * w.every! + (w.each ? (w.mag / (w.rounds ?? 1)) * w.each : w.reload!)) : w.combo.reduce((a, b) => a + b, 0) / w.combo.length / ((w.stab ? w.recoil! : w.total) + (w.reload ?? 0)));
