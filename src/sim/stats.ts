import { ERAS, FOLK, HERO, MASTERY, POLICIES, SURVIVAL, UPGRADE } from './config';
import { cardDamage, cardGather, cardRegen, cardSpeed, cardSum, heroLevel, jobShare, learn, LEVEL } from './cards';
import { arsenalOf, divisionOf, floodBuild, roadPace, traitOf } from './civs';
import { itemOf } from './arms';
import { DISHES, gearPower, ITEMS, npcOf } from './items';
import { landOf, paceAt } from './land';
import { perkOf, perkSum } from './perks';
import { ownerAt } from './law';
import { knows } from './techs';
import type { BuildingType, Building, Civ, Gear, GameState, ItemId, Job, ResourceKind, Slot, Unit, WeaponKind } from './types';
import { NODES } from './goods';
import { linkPower } from './links';
import { gap } from './shape';

// 장비, 숙련, 기술, 정책, 음식이 더해진 값은 모두 여기서 센다. 다른 파일에서 따로 곱하지 않는다.
export function level(u: Unit, job: Job = u.job): number { let n = 1; while (n < MASTERY.length && u.mastery[job] >= MASTERY[n]) n++; return n; }
export const weaponOf = (u: Unit): WeaponKind => (u.kind === 'hero' ? (u.gear.weapon ? ITEMS[u.gear.weapon.item].weapon! : 'blade') : npcOf(u).weapon);
const sum = (u: Unit, key: 'hp' | 'guard' | 'speed' | 'warm'): number => (Object.values(u.gear) as (Gear | null)[]).reduce((n, g) => n + (g ? (ITEMS[g.item][key] ?? 0) * (key === 'speed' ? 1 : gearPower(g, key === 'warm' ? 'work' : undefined)) : 0), 0);
const meal = (u: Unit) => (u.meal ? DISHES[u.meal.dish] : null);
/** 올려 지은 단계가 건물의 효과에 주는 배율 */
export const levelPower = (b: Building): number => 1 + (b.level - 1) * UPGRADE.power;
/** 다 지은 이 종류 건물의 힘을 모두 더한 값. 올려 지은 건물은 더 크게 친다. */
export const powerOf = (s: GameState, id: number, type: BuildingType): number => s.buildings.reduce((n, b) => n + (b.civId === id && b.type === type && b.progress >= 1 ? levelPower(b) : 0), 0);

/** 배와 몸의 상태. cozy면 여러모로 좋아지고, weak면 느려지고, 배부름이나 온기가 바닥난 spent면 크게 처지고 상처가 낫지 않는다. */
export type Comfort = 'cozy' | 'plain' | 'weak' | 'spent';
export const comfortOf = (u: Unit): Comfort => (u.fed <= 0 || u.warmth <= 0 ? 'spent' : u.fed < SURVIVAL.weak || u.warmth < SURVIVAL.weak ? 'weak' : u.fed >= SURVIVAL.well && u.warmth >= SURVIVAL.well ? 'cozy' : 'plain');
const byComfort = (u: Unit, cozy: number, weak: number, spent: number): number => ({ cozy, plain: 0, weak, spent })[comfortOf(u)];
/** 이 장신구를 찼으면 등급 배율(1 이상), 아니면 0. 장신구 효과에 곱해 쓴다. 두 자리 가운데 어디에 차도 같다. */
export const charmPower = (u: Unit, item: ItemId): number => { const g = u.gear.charm?.item === item ? u.gear.charm : u.gear.charm2; return g?.item === item ? gearPower(g) : 0; };

/** 줄지어 선 살림집이 더하는 체력과, 벼림터 곁의 수련터가 용병에게 더하는 체력 */
const lifeLinks = (s: GameState, id: number): number => s.buildings.reduce((n, b) => n + (b.civId === id && b.type === 'house' ? linkPower(s, b, 'life') : 0), 0);
const drillLink = (s: GameState, id: number): number => s.buildings.reduce((n, b) => (b.civId === id && b.type === 'barracks' ? Math.max(n, linkPower(s, b, 'drill')) : n), 0);
export const maxHpOf = (s: GameState, u: Unit): number =>
  u.kind === 'hero' ? Math.round(HERO.hp + sum(u, 'hp') + powerOf(s, u.civId, 'house') * 12 + lifeLinks(s, u.civId) + (heroLevel(u) - 1) * LEVEL.hp + cardSum(u, 'hp') + perkSum(u, 'thick'))
    : Math.round(npcOf(u).hp * (u.power ?? 1) * (knows(s.civs[u.civId], 'drill') ? 1.2 : 1) * (1 + arsenalOf(s.civs[u.civId]) + (s.civs[u.civId].wild ? 0 : drillLink(s, u.civId))));
export const guardOf = (u: Unit): number => Math.min(0.6, sum(u, 'guard'));
export const warmOf = (s: GameState, u: Unit): number => Math.min(1, sum(u, 'warm') + perkSum(u, 'cozy') + (traitOf(s.civs[u.civId]).cold ?? 0) + (meal(u)?.warm ?? 0));

/** 한 번 때릴 때의 기본 피해 */
export function damageOf(s: GameState, u: Unit): number {
  const c = s.civs[u.civId], w = u.gear.weapon;
  let k = 1 + (s.time < u.sharpUntil ? 0.25 : 0) + (c.policy === 'arms' && !c.wild ? 0.1 : 0);
  if (u.kind !== 'hero') return npcOf(u).damage * (u.power ?? 1) * (k + (knows(c, 'drill') ? 0.2 : 0) + arsenalOf(c));
  k += (level(u, 'soldier') - 1) * 0.06 * jobShare(u, 'soldier') + cardDamage(s, u) + (traitOf(c).damage ?? 0) + (meal(u)?.damage ?? 0) + powerOf(s, u.civId, 'barracks') * 0.05 + charmPower(u, 'fang') * 0.06 + byComfort(u, 0.05, 0, -0.15);
  return (w ? itemOf(w).damage! * gearPower(w) : 8) * k * (1 + 0.1 * jobShare(u, 'soldier')) * (1 + perkOf(w, 'sharp'));
}
export function speedOf(s: GameState, u: Unit): number {
  let v = u.kind === 'hero' ? HERO.speed * (1 + sum(u, 'speed') + perkSum(u, 'swift') + cardSpeed(u) + (traitOf(s.civs[u.civId]).speed ?? 0) + (knows(s.civs[u.civId], 'track') ? 0.06 : 0)) : npcOf(u).speed;
  v *= paceAt(landOf(s), u.pos) * roadPace(s, u);
  if (s.time < u.slow.until) v *= 1 - u.slow.power;
  if (s.time < u.haste.until) v *= 1 + u.haste.power;
  if (u.kind === 'hero') v *= 1 + byComfort(u, 0, -0.12, -0.22);
  const c = s.civs[u.civId];
  if (joyful(s, c)) v *= 1 + JOY.speed;
  if (knows(c, 'rail') && ownerAt(s, u.pos) === u.civId) v *= 1.1;
  return v;
}
export const staminaRegen = (u: Unit): number => HERO.staminaRegen * (1 + charmPower(u, 'shell') * 0.3 + cardSum(u, 'stamina') + perkSum(u, 'breath') + (meal(u)?.stamina ?? 0) + byComfort(u, 0.1, -0.25, -0.45));
export const regenOf = (s: GameState, u: Unit): number => HERO.regen * (knows(s.civs[u.civId], 'fire') ? 2 : 1) * (1 + byComfort(u, 0.5, -0.6, -1)) + (meal(u)?.regen ?? 0) + cardRegen(u);

const toolWork = (u: Unit, slot: Slot) => { const g = u.gear[slot]; return g ? ITEMS[g.item].work! * gearPower(g) + perkOf(g, 'handy') : 0; };
/** 불가사의를 다 지으면 온 문명이 한동안 들뜬다. */
export const JOY = { seconds: 90, work: 0.2, speed: 0.1 };
export const joyful = (s: GameState, c: Civ): boolean => (c.joy ?? 0) > s.time;
/** 캐기와 짓기에 똑같이 붙는 것: 정책, 음식, 배와 몸의 상태, 들뜬 마음 */
const labour = (s: GameState, c: Civ, u: Unit) => (joyful(s, c) ? JOY.work : 0) + (c.policy === 'labour' ? 0.12 : 0) + (meal(u)?.work ?? 0) + byComfort(u, 0.1, -0.2, -0.45);
export const toolTier = (u: Unit, slot: Slot): number => (u.gear[slot] ? ITEMS[u.gear[slot]!.item].tier : 0);
/** 곳간 둘레에서는 더 빨리 캔다. */
export const STORE_AURA = { range: 14, work: 0.12 };
const storeHelp = (s: GameState, u: Unit): number => s.buildings.reduce((m, b) => (b.type === 'storehouse' && b.civId === u.civId && b.progress >= 1 && gap(b, u.pos) < STORE_AURA.range ? Math.max(m, STORE_AURA.work * levelPower(b)) : m), 0);
export function gatherRate(s: GameState, u: Unit, kind: ResourceKind): number {
  const c = s.civs[u.civId], job = (0.5 + (level(u, 'gatherer') - 1) * 0.12) * jobShare(u, 'gatherer');
  return HERO.gather * ERAS[c.era].gather * NODES[kind].rate * (1 + job + toolWork(u, NODES[kind].by) + (knows(c, 'knap') ? 0.2 : 0) + labour(s, c, u) + cardGather(s, u) + (traitOf(c).gather?.[kind] ?? 0) + storeHelp(s, u));
}
/** 주민이 1초에 캐는 양. 숙련과 도구가 없어 플레이어와 차이가 벌어진다. */
export const folkGather = (s: GameState, u: Unit, kind: ResourceKind): number => HERO.gather * FOLK.gather * ERAS[s.civs[u.civId].era].gather * NODES[kind].rate * (s.civs[u.civId].policy === 'labour' ? 1.12 : 1);
/** 짓는 속도. 망치가 가장 큰 도움이 되고, 단계에 맞는 도구(by)도 절반만큼 돕는다. */
export function buildRate(s: GameState, u: Unit, by: 'axe' | 'pick' | 'hammer' = 'hammer'): number {
  if (u.kind === 'villager') return HERO.build * FOLK.build * (knows(s.civs[u.civId], 'frame') ? 1.2 : 1);
  const c = s.civs[u.civId], job = (0.6 + (level(u, 'builder') - 1) * 0.12) * Math.max(jobShare(u, 'builder'), u.job === 'soldier' ? traitOf(c).spade?.builder ?? 0 : 0);
  return HERO.build * (1 + job + toolWork(u, 'hammer') + (by === 'hammer' ? 0 : toolWork(u, by) * 0.5) + (knows(c, 'frame') ? 0.2 : 0) + labour(s, c, u) + cardSum(u, 'build') + (traitOf(c).build ?? 0) + floodBuild(s, c));
}
/** 1초에 현장으로 나르는 자재 */
export const deliverRate = (s: GameState, u: Unit): number => HERO.deliver * (knows(s.civs[u.civId], 'wheel') ? 2 : 1) * (1 + 0.5 * jobShare(u, 'builder') + cardSum(u, 'deliver'));
export const carryMax = (s: GameState, u: Unit): number => Math.round((HERO.carry + (knows(s.civs[u.civId], 'cord') ? 8 : 0) + (knows(s.civs[u.civId], 'wheel') ? 14 : 0) + (knows(s.civs[u.civId], 'rail') ? 20 : 0) + (8 + level(u, 'gatherer') * 2) * jobShare(u, 'gatherer') + cardSum(u, 'carry') + perkSum(u, 'sack')) * (1 + (traitOf(s.civs[u.civId]).carry ?? 0)));

/** 벼림터가 재료를 가공하는 빠르기. 곁에 장인이 있으면 크게 빨라진다. */
export function refineRate(s: GameState, b: Building): number {
  let help = 1;
  for (const u of s.units) if (u.hero && u.civId === b.civId && u.activity !== 'down' && jobShare(u, 'crafter') && gap(b, u.pos) < HERO.near * 2) help = Math.max(help, 1 + (0.5 + (level(u, 'crafter') - 1) * 0.15) * jobShare(u, 'crafter') + cardSum(u, 'sidefire'));
  return levelPower(b) * (1 + linkPower(s, b, 'refine')) * help * (1 + (knows(s.civs[b.civId], 'assembly') ? 0.4 : 0) + (powerOf(s, b.civId, 'glasshall') ? 0.4 : 0)) * divisionOf(s, b);
}
/** 건물에 주는 피해에 기술이 곱하는 값 */
export const wreckPower = (c: Civ): number => 1 + (knows(c, 'siegecraft') ? 0.5 : 0);
/** 직접 두드려 가공을 돕는 빠르기 */
export const forgeHelp = (u: Unit): number => (0.6 + (0.6 + (level(u, 'crafter') - 1) * 0.15) * jobShare(u, 'crafter')) * (1 + cardSum(u, 'forge') + byComfort(u, 0.1, -0.2, -0.45));
/** 장인이 재료를 아끼는 비율 */
export const thrift = (u: Unit): number => (0.1 + (level(u, 'crafter') - 1) * 0.04) * jobShare(u, 'crafter') + cardSum(u, 'thrift');
/** 용병 유지비 배율. 정책과 놀이마당이 줄여 준다. */
export const upkeepRate = (s: GameState, civId: number): number => (s.civs[civId].policy === 'arms' ? 0.5 : 1) * Math.max(0.5, 1 - powerOf(s, civId, 'stage') * 0.2);
export const POLICY_IDS = Object.keys(POLICIES) as (keyof typeof POLICIES)[];
/** 일이나 싸움을 해서 숙련을 쌓고 레벨의 그릇을 채운다. */
export function train(u: Unit, job: Job, points: number): void { if (u.kind === 'hero') u.mastery[job] += points * learn(u, job, points); }
