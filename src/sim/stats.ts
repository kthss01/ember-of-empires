import { HERO, MASTERY, POLICIES, SURVIVAL, TRAITS } from './config';
import { DISHES, gearPower, ITEMS, NPCS } from './items';
import { knows } from './techs';
import type { Civ, Gear, GameState, Job, ResourceKind, Slot, Unit, WeaponKind } from './types';
import { NODES } from './goods';

// 장비, 숙련, 기술, 정책, 음식이 더해진 값은 모두 여기서 센다. 다른 파일에서 따로 곱하지 않는다.
export function level(u: Unit, job: Job = u.job): number { let n = 1; while (n < MASTERY.length && u.mastery[job] >= MASTERY[n]) n++; return n; }
export const weaponOf = (u: Unit): WeaponKind => (u.kind === 'hero' ? (u.gear.weapon ? ITEMS[u.gear.weapon.item].weapon! : 'blade') : NPCS[u.kind].weapon);
const sum = (u: Unit, key: 'hp' | 'guard' | 'speed' | 'warm'): number => (Object.values(u.gear) as (Gear | null)[]).reduce((n, g) => n + (g ? (ITEMS[g.item][key] ?? 0) * (key === 'speed' || key === 'warm' ? 1 : gearPower(g)) : 0), 0);
const meal = (u: Unit) => (u.meal ? DISHES[u.meal.dish] : null);
const houses = (s: GameState, id: number, type: string) => s.buildings.reduce((n, b) => n + (b.civId === id && b.type === type && b.progress >= 1 ? 1 + (b.level - 1) * 0.5 : 0), 0);

export const maxHpOf = (s: GameState, u: Unit): number =>
  u.kind === 'hero' ? Math.round(HERO.hp + sum(u, 'hp') + houses(s, u.civId, 'house') * 12 + (level(u, 'soldier') - 1) * 10)
    : Math.round(NPCS[u.kind].hp * (u.power ?? 1) * (knows(s.civs[u.civId], 'drill') ? 1.2 : 1));
export const guardOf = (u: Unit): number => Math.min(0.6, sum(u, 'guard'));
export const warmOf = (s: GameState, u: Unit): number => Math.min(1, sum(u, 'warm') + (TRAITS[s.civs[u.civId].factionId].cold ?? 0) + (meal(u)?.warm ?? 0));

/** 한 번 때릴 때의 기본 피해 */
export function damageOf(s: GameState, u: Unit): number {
  const c = s.civs[u.civId], w = u.gear.weapon;
  let k = 1 + (s.time < u.sharpUntil ? 0.25 : 0) + (c.policy === 'arms' && !c.wild ? 0.1 : 0);
  if (u.kind !== 'hero') return NPCS[u.kind].damage * (u.power ?? 1) * (k + (knows(c, 'drill') ? 0.2 : 0));
  k += (level(u, 'soldier') - 1) * 0.06 + (TRAITS[c.factionId].damage ?? 0) + (meal(u)?.damage ?? 0) + houses(s, u.civId, 'barracks') * 0.05 + (u.gear.charm?.item === 'fang' ? 0.06 : 0);
  return (w ? ITEMS[w.item].damage! * gearPower(w) : 8) * k * (u.job === 'soldier' ? 1.1 : 1);
}
export function speedOf(s: GameState, u: Unit): number {
  let v = u.kind === 'hero' ? HERO.speed * (1 + sum(u, 'speed') + (TRAITS[s.civs[u.civId].factionId].speed ?? 0) + (knows(s.civs[u.civId], 'track') ? 0.06 : 0)) : NPCS[u.kind].speed;
  if (s.time < u.slow.until) v *= 1 - u.slow.power;
  if (s.time < u.haste.until) v *= 1 + u.haste.power;
  if (u.kind === 'hero' && (u.fed <= 0 || u.warmth <= 0)) v *= 0.85;
  return v;
}
export const staminaRegen = (u: Unit): number => HERO.staminaRegen * (1 + (u.gear.charm?.item === 'shell' ? 0.3 : 0) + (meal(u)?.stamina ?? 0)) * (u.fed <= 0 ? 0.6 : 1);
export const regenOf = (s: GameState, u: Unit): number => (u.warmth <= 0 ? 0 : HERO.regen * (knows(s.civs[u.civId], 'fire') ? 2 : 1) * (u.fed >= SURVIVAL.well ? 1.5 : u.fed <= 0 ? 0.3 : 1) + (meal(u)?.regen ?? 0));

const toolWork = (u: Unit, slot: Slot) => { const g = u.gear[slot]; return g ? ITEMS[g.item].work! * gearPower(g) : 0; };
const labour = (c: Civ) => (c.policy === 'labour' ? 0.12 : 0);
export const toolTier = (u: Unit, slot: Slot): number => (u.gear[slot] ? ITEMS[u.gear[slot]!.item].tier : 0);
export function gatherRate(s: GameState, u: Unit, kind: ResourceKind): number {
  const c = s.civs[u.civId], job = u.job === 'gatherer' ? 0.5 + (level(u) - 1) * 0.12 : 0;
  return HERO.gather * NODES[kind].rate * (1 + job + toolWork(u, NODES[kind].by) + (knows(c, 'knap') ? 0.2 : 0) + labour(c) + (TRAITS[c.factionId].gather?.[kind] ?? 0) + (meal(u)?.work ?? 0));
}
export function buildRate(s: GameState, u: Unit): number {
  const c = s.civs[u.civId], job = u.job === 'builder' ? 0.6 + (level(u) - 1) * 0.12 : 0;
  return HERO.build * (1 + job + toolWork(u, 'hammer') + (knows(c, 'frame') ? 0.2 : 0) + labour(c) + (TRAITS[c.factionId].build ?? 0) + (meal(u)?.work ?? 0));
}
export const carryMax = (s: GameState, u: Unit): number => HERO.carry + (knows(s.civs[u.civId], 'cord') ? 8 : 0) + (knows(s.civs[u.civId], 'wheel') ? 14 : 0) + (u.job === 'gatherer' ? 8 + level(u) * 2 : 0);
export const POLICY_IDS = Object.keys(POLICIES) as (keyof typeof POLICIES)[];
/** 일이나 싸움을 해서 숙련을 쌓는다. */
export function train(u: Unit, job: Job, points: number): void { if (u.kind === 'hero') u.mastery[job] += points * (u.job === job ? 1 : 0.4); }
