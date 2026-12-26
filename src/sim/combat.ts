import { lateness } from './clock';
import { ALARM, BEACON, BODY, BUILDINGS, COMBAT, ERAS, FACTIONS, HERO, LATE, NPC, RUIN, SIEGE, TICK, TOWER, WILD, WORLD } from './config';
import { armsOf, braced, heatOf, loaded, reloading, roundsOf, spearsOf } from './arms';
import { dropLoad, swapping } from './bag';
import { cardGuard, cardStrike, cardSum, onDodge, onFell, onParry } from './cards';
import { feelMomentum, wallOfShields } from './civs';
import { FINISH, isBeast, npcOf, VEHICLES, type Stroke, type WeaponSpec } from './items';
import { keepOff } from './land';
import { atWar, mayBreak, mayHurt, mayWreck, unharmed } from './law';
import { lookup, nearBuildings, type Lookup } from './lookup';
import { aimShot, bodyOf, fire, firstWall, launch, launchLob, lead, pickTarget, lowCover, regain, STONE, throwBomb, throwStone, toss } from './shots';
import { gap, isBarrier, pushOut, pushPosts } from './shape';
import { perkOf, perkSum } from './perks';
import { skillPose, stepSkill, useSkill } from './skills';
import { charmPower, damageOf, guardOf, maxHpOf, train, weaponOf, wreckPower } from './stats';
import { bigFell } from './wonders';
import { recomputeTerritory } from './territory';
import type { Act, Building, Command, GameState, Hit, Unit, Vec2 } from './types';
import { clamp, dist, length, pushEvent, random } from './util';
import { coverOf, facingOf, RIDES, type Harm } from './rides';
import { dismount, hurtVehicle, snag } from './vehicle';
import { openSeat, roofOver, seated, vehicleOf } from './ride-crew';

export const civName = (state: GameState, id: number) => (state.civs[id].wild ? WILD.name : FACTIONS[state.civs[id].factionId].name);

export function note(state: GameState, hit: Omit<Hit, 'id' | 'time'>): void {
  state.hits.push({ id: state.nextId++, time: state.time, ...hit, at: { ...hit.at } });
}
export function nearestFoe(state: GameState, L: Lookup, civId: number, from: Vec2, range: number): Unit | null {
  let best: Unit | null = null, bestD = range * range;
  for (let c = 0; c < L.units.length; c++) if (c !== civId) for (const u of L.units[c]) {
    if (u.kind === 'deer') continue; // 사슴은 일부러 겨눌 때만 맞는다.
    const dx = u.pos.x - from.x, dz = u.pos.z - from.z, d = dx * dx + dz * dz;
    if (d < bestD && mayHurt(state, civId, u)) { bestD = d; best = u; }
  }
  return best;
}
/** 공격받기 시작했다고 한 번 알린다. 계속 맞는 동안에는 되풀이하지 않는다. */
export function alarm(state: GameState, civId: number, at: Vec2, text: string): void {
  if (state.civs[civId].wild) return;
  const until = state.time + ALARM.quiet, known = state.alarms.find(a => a.civId === civId && a.until > state.time && dist(a.at, at) < ALARM.radius);
  if (known) { known.until = until; return; }
  state.alarms = state.alarms.filter(a => a.until > state.time);
  state.alarms.push({ civId, at: { ...at }, until });
  pushEvent(state, text, civId, at, 'attacked');
}

export interface Blow {
  damage: number; civId: number; by: Unit | null; from: Vec2;
  /** 비틀거리게 하는 힘(1이 검 한 번, 4면 무조건)과 미는 속도(m/s). 음수면 당긴다. */
  stagger?: number; push?: number;
  /** 막는 적의 기력을 깎는 배율 */
  breaks?: number;
  /** 막은 방패를 넘어 들어가는 피해 비율, 뒤에서 맞혔을 때의 배율 */
  over?: number; back?: number;
  /** 이미 난 상처에서 흐르는 피. 피하거나 막을 수 없고 손을 흔들지도 않는다. */
  wound?: boolean;
  /** 막거나 튕겨낼 수 없다 */
  sure?: boolean;
  head?: boolean;
  /** 맨손으로 던진 돌. 아프지는 않지만 움찔하고 발이 늦어진다. */
  stone?: boolean;
  /** 멀리서 날아온 것. 튕겨내도 쏜 사람은 비틀거리지 않는다. */
  shot?: boolean;
  /** 총알. 굴뚝과 번갯불의 방패가 잘 막는다. */
  bullet?: boolean;
  /** 탈것이 무엇에 맞았는지 가린다. 없으면 때린 사람의 무기로 짐작한다. */
  harm?: Harm;
  /** 탄 것이 받는 피해에만 곱하는 값 */
  ride?: number;
}
export type BlowResult = 'none' | 'dodge' | 'parry' | 'block' | 'break' | 'hit';
/** 막을 때 줄어드는 피해 비율. 맨손이면 조금만 막는다. */
export const guardPower = (u: Unit): number => (u.kind === 'hero' && !u.gear.weapon ? 0.3 : Math.max(0, armsOf(u).guard - (u.pinned?.power ?? 0)));
/** 흔들림이 이만큼 쌓이면 비틀거린다. */
export const poiseOf = (u: Unit): number => (u.kind === 'hero' ? COMBAT.poise.base + guardOf(u) * COMBAT.poise.guard : 40 + npcOf(u).hp * 0.5);
/** 하던 동작을 끊고 seconds초 동안 비틀거리게 한다. 말을 타고 있었으면 떨어진다. */
export function stagger(state: GameState, u: Unit, seconds: number): void {
  if (u.activity === 'down') return;
  if (u.vehicleId !== null && state.vehicles.some(v => v.id === u.vehicleId && RIDES[v.type].body === 'beast')) dismount(state, u);
  if (u.act?.kind === 'skill') state.dangers = state.dangers.filter(d => d.by !== u.id || (d.kind !== 'leap' && d.kind !== 'quake')); // 끊긴 공격의 예고는 지운다.
  u.act = { kind: 'stagger', skill: null, step: 0, at: state.time, hitAt: state.time, until: state.time + seconds, dir: { x: Math.sin(u.facing), z: Math.cos(u.facing) }, done: true, hit: [] };
  u.staggerAt = state.time; u.poise = 0; u.draw = 0; u.blocking = false; u.combo = 0; u.queued = null;
}
/** 유닛이 다치는 유일한 길. 막기, 튕겨내기, 피하기를 모두 여기서 가린다. */
export function hurtUnit(state: GameState, foe: Unit, blow: Blow): BlowResult {
  if (!mayHurt(state, blow.civId, foe)) return 'none';
  const act = foe.act, id = blow.by?.id ?? 0, by = blow.by, tell = (kind: Hit['kind'], amount = 0) => note(state, { at: foe.pos, kind, amount: Math.round(amount), by: id, to: foe.id, ...(blow.stone && { stone: true as const }) });
  if (act?.kind === 'dodge' && !blow.wound && state.time - act.at >= HERO.dodge.from && state.time - act.at <= HERO.dodge.to) { tell('dodge'); onDodge(state, foe); return 'dodge'; }
  let damage = blow.damage, power = (blow.stagger ?? 0.6) * (1 + (blow.wound ? 0 : perkOf(by?.gear.weapon, 'heavy'))), push = blow.push ?? 1.5, kind: Hit['kind'] = 'hit', result: BlowResult = 'hit';
  if (by && !blow.wound) by.foughtAt = state.time;
  foe.foughtAt = state.time;
  const ride = foe.vehicleId === null || blow.wound ? undefined : state.vehicles.find(v => v.id === foe.vehicleId);
  if (blow.shot && foe.vehicleId === null) damage *= roofOver(state, foe);
  if (ride) { // 타고 있는 것이 피해를 나누어 받는다. 충차의 지붕 아래는 안전하다.
    const cover = coverOf(ride.type, facingOf(ride, blow.from));
    if (ride.rider === foe.id) hurtVehicle(state, ride, damage * cover * (blow.ride ?? 1), blow.civId, by, blow); // 여럿이 타도 탈것은 한 번만 다친다.
    if (cover >= 1) return 'hit';
    damage *= 1 - cover;
  }
  const dx = blow.from.x - foe.pos.x, dz = blow.from.z - foe.pos.z, d = length(dx, dz), front = d < 0.05 ? 0 : (dx * Math.sin(foe.facing) + dz * Math.cos(foe.facing)) / d;
  if (foe.blocking && front > 0.25 && !blow.sure) {
    if (state.time - foe.blockAt <= (armsOf(foe).slip?.seconds ?? HERO.parry)) {
      foe.stamina = Math.min(HERO.stamina, foe.stamina + COMBAT.block.parryGain);
      if (by && !blow.shot && dist(by.pos, foe.pos) < 6) { stagger(state, by, COMBAT.stagger.parried); by.push.x += (dx / d) * 2.5; by.push.z += (dz / d) * 2.5; }
      onParry(state, foe);
      tell('parry'); return 'parry';
    }
    const guard = guardPower(foe);
    foe.stamina -= (power * COMBAT.block.power + (damage / foe.maxHp) * COMBAT.block.damage) * (1.4 - guard) * 1.6 * (blow.breaks ?? 1) * (blow.bullet ? armsOf(foe).ward ?? 1 : 1) * (1 - cardSum(foe, 'brace')) * (1 - perkSum(foe, 'knot'));
    if (foe.stamina <= 0) { foe.stamina = 0; damage *= 0.6; result = kind = 'break'; }
    else { damage *= Math.max(1 - guard, blow.over ?? 0); push *= 0.5; result = kind = 'block'; }
  } else {
    let k = 1;
    if (blow.head) { k *= COMBAT.head; kind = 'crit'; }
    if (front < -0.35 && !blow.sure) { k *= Math.max(blow.back ?? COMBAT.back, by && charmPower(by, 'fang') ? COMBAT.fangBack : 0); kind = 'crit'; }
    if (act?.kind === 'stagger' && !blow.wound) k *= COMBAT.reel;
    if (kind === 'hit' && by?.hero && !blow.sure && random(state) < COMBAT.luck.chance) { k *= COMBAT.luck.power; kind = 'crit'; }
    damage *= k;
  }
  if (by && !blow.wound) damage *= cardStrike(state, by, foe);
  damage *= 1 - cardGuard(state, foe);
  damage *= (1 - guardOf(foe)) * (state.time < foe.tough.until ? 1 - foe.tough.power : 1) * wallOfShields(state, foe);
  if (foe.hero && (!blow.shot || blow.stone) && !blow.wound && result !== 'block') flinch(state, foe);
  if (d > 0.05) { foe.push.x -= (dx / d) * push; foe.push.z -= (dz / d) * push; }
  if (unharmed(state, foe.id)) damage = 0;
  foe.hp -= damage; foe.hurtAt = state.time;
  if (by) {
    train(by, 'soldier', damage * 0.06);
    const ember = charmPower(by, 'ember');
    if (ember && by.activity !== 'down') by.hp = Math.min(by.maxHp, by.hp + damage * 0.06 * ember);
  }
  tell(foe.hp <= 0 ? 'kill' : kind, damage);
  if (foe.hero && by?.civId !== foe.civId) alarm(state, foe.civId, foe.pos, '공격받고 있습니다');
  if (foe.hp <= 0) { fell(state, foe, blow); return result; }
  if (result === 'break') stagger(state, foe, COMBAT.stagger.broken);
  else if (result === 'hit' && power > 0 && state.time - foe.staggerAt > COMBAT.stagger.rest) {
    // 싸움도끼와 큰메는 치켜들고 내려칠 때 웬만해서는 끊기지 않는다.
    const w = weaponOf(foe), heavy = (w === 'cleaver' || w === 'maul') && !!act && !act.done && act.kind !== 'drink';
    foe.poise += power * COMBAT.poise.per * (heavy ? 0.35 : 1);
    if (foe.poise >= poiseOf(foe)) stagger(state, foe, COMBAT.stagger.hit + 0.08 * Math.min(4, power));
  }
  return result;
}
/** 가까이서 맞으면 활시위가 풀리고 총을 재던 손이 늦어진다. 붙은 쪽이 멀리서 쏘는 쪽을 몰아붙일 수 있다. */
function flinch(state: GameState, u: Unit): void {
  u.draw = Math.max(0, u.draw - COMBAT.flinch.draw);
  if (reloading(u, state.time)) u.reloadAt = Math.min(state.time + armsOf(u).reload!, u.reloadAt + COMBAT.flinch.reload);
  if (armsOf(u).mag) warm(u, state.time, 0.03); // 총구가 튄다.
}
function warm(u: Unit, time: number, more: number, most = 0.08): void { u.heat = Math.min(Math.max(most, heatOf(u, time)), heatOf(u, time) + more); u.heatAt = time; }
/** 날에 베인 자리에서 피가 이어 흐른다. 겹치지 않고 센 것 하나만 남는다. */
function wound(state: GameState, foe: Unit, by: Unit, damage: number, seconds: number): void {
  if (foe.activity === 'down') return;
  const old = foe.bleed, each = damage / seconds;
  foe.bleed = { by: by.id, civId: by.civId, damage: Math.max(each, old?.damage ?? 0), next: old?.next ?? state.time + 1, until: state.time + seconds };
}
/** 이어지는 상처를 1초마다 센다. */
export function stepWounds(state: GameState, u: Unit): void {
  const w = u.bleed;
  if (!w) return;
  if (state.time >= w.next - TINY) { w.next += 1; hurtUnit(state, u, { damage: w.damage, civId: w.civId, by: state.units.find(x => x.id === w.by) ?? null, from: u.pos, stagger: 0, push: 0, sure: true, wound: true }); }
  if (state.time >= w.until - TINY) delete u.bleed;
}
function fell(state: GameState, foe: Unit, blow: Blow): void {
  dropLoad(state, foe);
  foe.hp = 0; foe.activity = 'down'; foe.act = null; foe.blocking = false; foe.carry = null; foe.nav = null; foe.target = null; foe.deaths++;
  delete foe.bleed; foe.draw = 0; foe.poise = 0; foe.queued = null; foe.push = { x: 0, z: 0 };
  if (foe.vehicleId !== null) dismount(state, foe);
  foe.reviveAt = state.time + (foe.kind === 'hero' ? HERO.revive : state.civs[foe.civId].wild || foe.kind === 'villager' ? 4 : NPC.revive);
  const killer = state.civs[blow.civId];
  if (blow.by) { blow.by.kills++; feelMomentum(state, blow.by, HERO.stamina); onFell(state, blow.by, foe); }
  if (!killer.wild) {
    killer.deeds.kills++;
    if (state.civs[foe.civId].wild && foe.kind !== 'hero') killer.stock.gold += npcOf(foe).gold;
  }
  if (isBeast(foe.kind)) state.nodes.push({ id: state.nextId++, kind: 'meat', pos: { ...foe.pos }, amount: foe.kind === 'boar' ? 14 : 9, max: 14 });
  if (foe.hero && !foe.bot) {
    const fall = { who: foe.id, civId: blow.civId, ...(blow.by && { by: blow.by.id }), ...(foe.name && { name: foe.name }), ...(blow.by?.hero && blow.by.name && { byName: blow.by.name }) };
    pushEvent(state, '쓰러졌습니다. 곧 화톳마루에서 일어납니다.', foe.civId, foe.pos, undefined, undefined, { fall });
    if (foe.name && !killer.wild && blow.civId !== foe.civId) pushEvent(state, `${foe.name}을(를) 쓰러뜨렸습니다`, blow.civId, foe.pos, undefined, undefined, { fall: { ...fall } });
  }
}
/** 봉화대가 지금 몇 배로 단단한가. 화면도 이것으로 불이 오른 정도를 그린다. */
export const rousedOf = (state: GameState, b: Building): number => (b.type === 'outpost' && b.progress >= 1 ? 1 + (state.siege.lost?.[b.civId] ?? 0) * BEACON.rouse : 1);
/** 지금 공방전에서 화톳마루가 몇 배로 다치는가 */
export const breachOf = (state: GameState): number => SIEGE.breach[Math.min(SIEGE.breach.length, Math.max(1, state.siege.round)) - 1];
/** 건물이 다치는 유일한 길 */
export function hurtBuilding(state: GameState, b: Building, damage: number, civId: number, by: Unit | null = null, at: Vec2 = b.pos): void {
  if (!mayBreak(state, civId, b.civId, b) || (state.civs[civId].wild && b.type === 'hall')) return;
  alarm(state, b.civId, b.pos, `공격받고 있습니다: ${BUILDINGS[b.type].name}`);
  damage /= rousedOf(state, b);
  damage *= 1 + (by ? cardSum(by, 'siege') + (by.vehicleId === null ? perkOf(by.gear.weapon, 'breaker') : 0) : 0);
  const dealt = damage * (state.time < b.braceUntil ? 0.5 : 1) * wreckPower(state.civs[civId]) * (b.type === 'hall' ? breachOf(state) : 1);
  b.hp -= dealt; b.hurtBy = civId; b.hurtAt = state.time;
  if (b.type === 'hall') {
    const full = b.maxHp / (1 - (b.scar ?? 0));
    b.scar = Math.min(SIEGE.scar.max + LATE.scar * lateness(state.time), (b.scar ?? 0) + (dealt / full) * SIEGE.scar.share);
    b.maxHp = full * (1 - b.scar); b.hp = Math.min(b.hp, b.maxHp);
  }
  if (by) by.foughtAt = state.time;
  note(state, { at, kind: 'building', amount: Math.round(dealt), by: by?.id ?? 0, to: b.id });
}

// ---------- 몸의 움직임 ----------

/** 겹친 건물 밖으로 밀어낸다. 자기 편 성문과, NPC가 넘는 자기 편 성벽은 지나간다. */
export function settle(L: Lookup, u: Unit): void {
  for (const b of nearBuildings(L, u.pos)) {
    const ours = isBarrier(b.type) && b.civId === u.civId;
    if (!ours) pushOut(b, u.pos, BODY.radius); else if (u.hero) (b.type === 'gate' ? pushPosts : pushOut)(b, u.pos, BODY.radius);
  }
  keepOff(L.land, u.pos, BODY.radius);
  const limit = WORLD / 2 - 1.5;
  u.pos.x = clamp(u.pos.x, -limit, limit); u.pos.z = clamp(u.pos.z, -limit, limit);
}
/** 빠르게 옮겨 가도 벽을 뚫지 않게 잘게 나누어 움직인다. */
export function glide(L: Lookup, u: Unit, x: number, z: number): void {
  const n = Math.ceil(length(x, z) / 0.4);
  for (let i = 0; i < n; i++) { u.pos.x += x / n; u.pos.z += z / n; settle(L, u); }
}
/** 맞아서 밀려나고 구르는 몸. 마찰로 빠르게 멈춘다. 흔들림도 여기서 가라앉는다. */
export function slide(L: Lookup, u: Unit, dt: number): void {
  if (u.poise > 0) u.poise = Math.max(0, u.poise - COMBAT.poise.decay * dt);
  if (!u.hero && !u.blocking) u.stamina = Math.min(HERO.stamina, u.stamina + 20 * dt);
  if (u.act?.kind === 'dodge') glide(L, u, u.act.dir.x * HERO.dodge.speed * dt, u.act.dir.z * HERO.dodge.speed * dt);
  if (!u.push.x && !u.push.z) return;
  glide(L, u, u.push.x * dt, u.push.z * dt);
  const k = Math.max(0, 1 - 7 * dt);
  u.push.x *= k; u.push.z *= k;
  if (length(u.push.x, u.push.z) < 0.05) u.push = { x: 0, z: 0 };
}

// ---------- 휘두르기 ----------

const strokeOf = (u: Unit, step: number): Stroke => { const all = armsOf(u).strokes; return all[step % all.length]; };
/** 맨손은 짧다. 말 위에서는 발을 내딛지 못하는 대신 몸을 기울여 조금 더 멀리 닿는다. */
const reachOf = (u: Unit, stroke: Stroke): number => (u.kind === 'hero' && !u.gear.weapon ? 1.5 : armsOf(u).reach) * stroke.reach + (u.vehicleId === null ? 0 : 0.4);
/** 무기가 길을 p(0~1)만큼 지났을 때의 각도(정면 0, +가 왼쪽)와 몸 가운데에서 잰 길이 */
function bladeAt(u: Unit, stroke: Stroke, p: number): { angle: number; length: number } {
  const w = armsOf(u), reach = reachOf(u, stroke);
  if (stroke.shape === 'arc') return { angle: (stroke.from + (stroke.to - stroke.from) * p) * w.arc, length: reach };
  return { angle: 0, length: stroke.shape === 'thrust' ? reach * (0.35 + 0.65 * p) : reach * p * p };
}
export interface SwingPose {
  shape: Stroke['shape']; phase: 'windup' | 'active' | 'recover';
  /** 그 구간의 진행 0~1 */
  p: number;
  /** 무기가 길을 지나온 만큼 0~1. 벽에 박히면 거기서 멈춘다. */
  cut: number;
  /** 정면 0, +가 왼쪽 (라디안) */
  angle: number;
  /** 몸 가운데에서 잰 길이 */
  length: number;
  /** 방패나 개머리처럼 한꺼번에 미는 것의 양옆 각도 */
  wide?: number;
  /** 잇달아 베는 스킬에서 몇 번째인가 (0부터) */
  beat?: number;
}
/** 화면이 무기를 규칙과 똑같이 움직이게 하는 값. 무기를 휘두르는 동작이나 스킬이 아니면 null */
export function swingPose(u: Unit, time: number): SwingPose | null {
  const a = u.act;
  if (a?.kind === 'skill') return skillPose(a, time);
  if (a?.kind !== 'swing') return null;
  const stroke = strokeOf(u, a.step), end = a.hitAt + armsOf(u).active, part = (from: number, to: number) => clamp((time - from) / Math.max(1e-6, to - from), 0, 1);
  const phase = time < a.hitAt ? 'windup' : time < end ? 'active' : 'recover', cut = Math.min(part(a.hitAt, end), a.done ? a.swept ?? 1 : 1);
  return { shape: stroke.shape, phase, p: phase === 'windup' ? part(a.at, a.hitAt) : phase === 'active' ? part(a.hitAt, end) : part(end, a.until), cut, ...bladeAt(u, stroke, cut) };
}
export interface ShotPose {
  /** 활: draw 당김, hold 끝까지 당긴 채 버팀, loose 놓은 뒤. 총: ready 쏠 수 있음, recoil 반동, load 다시 재기 */
  phase: 'draw' | 'hold' | 'loose' | 'ready' | 'recoil' | 'load';
  /** 그 단계의 진행 0~1 */
  p: number;
  /** 시위를 당긴 정도 0~1. 놓은 뒤에는 놓을 때의 값이고 총은 늘 1 */
  power: number;
  /** 재는 차례: 화약을 붓고, 꽂을대로 다지고, 심지를 문다. */
  stage?: 'pour' | 'ram' | 'prime';
  /** 달리느라 재기가 멈춰 있다. */
  paused?: boolean;
  /** 화약을 재지 않고 탄창을 갈거나(mag) 총알을 하나씩 넣는(each) 총 */
  way?: 'mag' | 'each';
}
/** 화면이 활과 총을 그릴 단계. 활이나 총을 쓰는 중이 아니면 null */
export function shotPose(u: Unit, time: number): ShotPose | null {
  const a = u.act, w = weaponOf(u), spec = armsOf(u), part = (from: number, to: number) => clamp((time - from) / Math.max(1e-6, to - from), 0, 1);
  if ((w !== 'bow' && w !== 'gun') || u.vehicleId !== null || u.activity === 'down') return null;
  const load = (p: number, paused = false): ShotPose => ({ phase: 'load', p, power: 1, stage: p < LOAD[0] ? 'pour' : p < LOAD[1] ? 'ram' : 'prime', paused });
  if (spec.mag && u.kind === 'hero') {
    if (a || !u.gear.weapon) return a?.kind === 'swing' && !a.club ? { phase: 'recoil', p: part(a.hitAt, a.until), power: 1 } : null;
    if (u.firedAt !== undefined && time - u.firedAt < KICK) return { phase: 'recoil', p: part(u.firedAt, u.firedAt + KICK), power: 1 };
    const total = spec.each ?? spec.reload!, p = clamp(1 - (u.reloadAt - time) / total, 0, 1);
    return u.filling ? { phase: 'load', p, power: 1, stage: p < LOAD[0] ? 'pour' : p < LOAD[1] ? 'ram' : 'prime', way: spec.each ? 'each' : 'mag', paused: !!u.hero && u.hero.sprint && length(u.hero.dir.x, u.hero.dir.z) > 0.01 } : roundsOf(u) > 0 ? { phase: 'ready', p: 1, power: 1 } : null;
  }
  // 반동이 끝난 때를 0으로 센다. 달리느라 늦어지면 그 자리에 머문다.
  const reload = (spec.reload ?? 1) - (spec.recoil ?? 0), loaded = (at: number) => clamp(1 - (u.reloadAt - at) / reload, 0, 1);
  if (a) {
    if (a.club || (a.kind !== 'swing' && a.kind !== 'skill')) return null;
    if (w === 'gun') return a.skill === 'volley' && u.ammo > 0 ? (time < a.hitAt - TINY ? load(loaded(a.at) + (1 - loaded(a.at)) * part(a.at, a.hitAt)) : { phase: 'ready', p: 1, power: 1 }) : a.kind === 'swing' ? { phase: 'recoil', p: part(a.hitAt, a.until), power: 1 } : null;
    if (a.skill && a.skill !== 'fan' && a.skill !== 'backstep' && a.skill !== 'longshot' && a.skill !== 'string' && a.skill !== 'emberfall') return null;
    return time < a.hitAt - TINY ? { phase: 'draw', p: part(a.at, a.hitAt), power: part(a.at, a.hitAt) } : { phase: 'loose', p: part(a.hitAt, a.until), power: a.draw ?? 1 };
  }
  if (!spec.reload) return u.draw > 0 ? { phase: u.draw < 1 ? 'draw' : 'hold', p: u.draw, power: u.draw } : null;
  if (!u.gear.weapon || (w === 'gun' && u.ammo <= 0)) return null;
  return time < u.reloadAt ? load(loaded(time), !!u.hero && u.hero.sprint && length(u.hero.dir.x, u.hero.dir.z) > 0.01) : { phase: 'ready', p: 1, power: 1 };
}
/** 화약을 다 부은 때와 다 다진 때 */
const LOAD = [0.3, 0.8];
/** 잇달아 쏘는 총의 반동이 한 번 튀었다 가라앉는 초 */
const KICK = 0.1;
/** 무기를 휘두르기 시작한다. 실제로 맞는 것은 stepAct가 무기가 지나가는 동안 가린다. */
export function startSwing(state: GameState, u: Unit, dir: Vec2, club = false): boolean {
  if (u.act || u.cooldown > 0) return false;
  const w = armsOf(u), npc = u.kind === 'hero' ? null : npcOf(u);
  const step = npc || state.time >= u.comboUntil ? 0 : u.combo % w.combo.length, last = step > 0 && step === w.combo.length - 1;
  const quick = w.flow && u.flow && state.time < u.flow.until ? 1 - w.flow.each * u.flow.n : 1;
  const windup = (npc?.windup ?? w.windup) * quick, total = (npc?.total ?? w.total) * quick * (last ? FINISH : 1), len = length(dir.x, dir.z);
  const to = len > 1e-4 ? { x: dir.x / len, z: dir.z / len } : { x: Math.sin(u.facing), z: Math.cos(u.facing) };
  u.facing = Math.atan2(to.x, to.z);
  u.act = { kind: 'swing', skill: null, step, at: state.time, hitAt: state.time + windup, until: state.time + total, dir: to, done: false, hit: [], ...(club && { club }), ...(w.dart && step === 0 && u.rolledAt !== undefined && state.time - u.rolledAt < HERO.dodge.time + 0.4 && { dart: w.dart }) };
  u.combo = step + 1; u.comboUntil = state.time + total + 0.45; u.blocking = false;
  return true;
}
/** 0.05초씩 더하며 생기는 소수 오차. 이것 때문에 한 틱 늦게 맞지 않게 한다. */
export const TINY = 1e-6;
/** 진행 중인 동작을 한 틱 나아가게 한다. */
export function stepAct(state: GameState, L: Lookup, u: Unit): void {
  const a = u.act;
  if (!a) return;
  u.activity = 'fight';
  if (a.kind === 'skill') stepSkill(state, L, u, a);
  else {
    const swinging = a.kind === 'swing' && !a.toss && (a.club || !armsOf(u).range);
    if (swinging && !a.done && gather(state, u, a)) return;
    if (swinging && !a.done && u.vehicleId === null) stride(state, L, u, a);
    if (!a.done && state.time >= a.hitAt - TINY) {
      if (swinging) sweep(state, L, u, a);
      else { a.done = true; if (a.toss) toss(state, L, u); else if (a.kind === 'swing') fire(state, L, u, 1); else if (a.kind === 'drink') sip(state, u); else if (a.kind === 'throw') { if (a.stone) throwStone(state, L, u, a); else throwBomb(state, L, u, a.dir); } }
    }
  }
  if (u.vehicleId === null) settle(L, u);
  if (u.act === a && state.time >= a.until - TINY) u.act = null;
}
/** 큰칼은 치켜든 채 단추를 누르고 있으면 힘을 모은다. 떼거나 다 모으고 조금 지나면 내려친다. 모으는 중이면 true */
function gather(state: GameState, u: Unit, a: Act): boolean {
  const c = armsOf(u).charge;
  if (!c || !u.hero || a.charge !== undefined || (a.hold === undefined && state.time < a.hitAt - TINY)) return false;
  a.hold ??= state.time;
  const spent = state.time - a.hold, most = c.levels.length - 1;
  if (u.hero.attack && spent < c.step * most + 0.4) { a.hitAt = state.time + 2 * TICK; a.until += TICK; u.comboUntil += TICK; u.foughtAt = state.time; return true; }
  a.charge = Math.min(most, Math.floor((spent + TINY) / c.step));
  if (spent > TINY) { a.hitAt = state.time + STEP; a.until += STEP; u.comboUntil += STEP; } // 내딛으며 내려친다.
  return false;
}
function sip(state: GameState, u: Unit): void {
  if (u.potions <= 0) return;
  const heal = Math.min(u.maxHp - u.hp, u.maxHp * HERO.potionHeal);
  u.potions--; u.hp += heal;
  note(state, { at: u.pos, kind: 'heal', amount: Math.round(heal), by: u.id, to: u.id });
}

/** 한 번의 동작으로 때릴 것들. inside는 몸이, touches는 건물이 닿았는지를 본다. 같은 대상은 a.hit에 남아 한 번만 맞는다. */
export interface Strike { inside(p: Vec2, r: number): boolean; /** 이 적에게만 곱하는 피해 */ each?(foe: Unit): number; touches?(b: Building): boolean; damage: number; siege: number; /** 탈것에 주는 피해 배율 */ ride?: number; through?: number; blow?: Partial<Blow>; onHit?(foe: Unit, result: BlowResult): void }
/** 돌려주는 값이 false면 튕겨나거나 쓰러져 동작이 끊긴 것이다. */
export function strike(state: GameState, L: Lookup, u: Unit, a: Act, s: Strike): boolean {
  const from = { x: u.pos.x, z: u.pos.z }, near = nearBuildings(L, from).length > 0;
  /** 벽 너머는 맞지 않는다. */
  const open = (p: Vec2, r: number) => { const dx = p.x - from.x, dz = p.z - from.z, d = length(dx, dz); return !near || d <= r || !firstWall(L, from, (dx * (d - r)) / d, (dz * (d - r)) / d); };
  const amount = () => s.damage * (s.through ?? 1) ** a.hit.length;
  for (let c = 0; c < L.units.length; c++) if (c !== u.civId) for (const foe of L.units[c]) {
    if (foe.activity === 'down' || a.hit.includes(foe.id) || seated(state, foe)) continue;
    const r = foe.vehicleId === null ? BODY.radius : bodyOf(state, foe).r;
    if (!s.inside(foe.pos, r) || !mayHurt(state, u.civId, foe) || !open(foe.pos, r)) continue;
    const damage = amount() * (s.each?.(foe) ?? 1);
    a.hit.push(foe.id);
    const result = hurtUnit(state, foe, { damage, civId: u.civId, by: u, from, ...s.blow });
    s.onHit?.(foe, result);
    if (u.act !== a) return false;
  }
  for (const v of [...state.vehicles]) if (v.rider === null && !a.hit.includes(v.id) && mayWreck(state, u.civId, v) && s.inside(v.pos, VEHICLES[v.type].radius) && open(v.pos, VEHICLES[v.type].radius)) { a.hit.push(v.id); hurtVehicle(state, v, amount() * (s.ride ?? 1), u.civId, u); }
  if (s.touches) for (const b of nearBuildings(L, from)) if (b.civId !== u.civId && !a.hit.includes(b.id) && s.touches(b)) { a.hit.push(b.id); hurtBuilding(state, b, s.damage * s.siege * HERO.buildingDamage, u.civId, u); }
  return true;
}
const turned = (dir: Vec2, angle: number): Vec2 => { const s = Math.sin(angle), c = Math.cos(angle); return { x: dir.x * c + dir.z * s, z: dir.z * c - dir.x * s }; };
/** p에 있는 반지름 r의 몸이, dir에서 lo~hi 각도로 쓸린 길이 reach의 부채꼴에 닿는가 */
export function inArc(from: Vec2, dir: Vec2, lo: number, hi: number, reach: number, p: Vec2, r: number): boolean {
  const dx = p.x - from.x, dz = p.z - from.z, d = length(dx, dz);
  if (d > reach + r) return false;
  if (d <= r + 0.1) return true;
  const angle = Math.atan2(dx * dir.z - dz * dir.x, dx * dir.x + dz * dir.z), slack = Math.asin(Math.min(1, r / d)), full = Math.PI * 2;
  // 한 바퀴를 도는 길에서는 같은 방향을 다른 각도로도 센다.
  return [angle, angle + full, angle - full].some(a => a >= lo - slack && a <= hi + slack);
}
/** 앞으로 뻗은 길이 reach, 두께 half인 선분에 닿는가 */
export function inLine(from: Vec2, dir: Vec2, reach: number, half: number, p: Vec2, r: number): boolean {
  const dx = p.x - from.x, dz = p.z - from.z, ahead = dx * dir.x + dz * dir.z;
  return ahead > -0.2 && ahead - r <= reach && Math.abs(dx * dir.z - dz * dir.x) <= r + half;
}
/** 지난 틱부터 지금까지 무기가 지나간 자리를 훑는다. */
function sweep(state: GameState, L: Lookup, u: Unit, a: Act): void {
  const spec = armsOf(u), club = a.club ? (spec.club ?? 0.3) * (spec.heft ?? 1) : 1, stroke = strokeOf(u, a.step), p0 = a.swept ?? 0, p1 = clamp((state.time - a.hitAt) / spec.active, 0, 1);
  const now = bladeAt(u, stroke, p1), old = bladeAt(u, stroke, p0), last = a.step > 0 && a.step === spec.combo.length - 1, from = { x: u.pos.x, z: u.pos.z };
  let reach = now.length, end = now.angle, went = p1, stop = false;
  // 무기가 건물에 부딪히면 거기까지만 닿고, 깊이 박히면 멈춘다.
  const wall = (angle: number) => { const d = turned(a.dir, angle), hit = firstWall(L, from, d.x * now.length, d.z * now.length); if (hit && hit.b.civId !== u.civId && !a.hit.includes(hit.b.id)) { a.hit.push(hit.b.id); hurtBuilding(state, hit.b, damageOf(state, u) * spec.combo[a.step % spec.combo.length] * spec.siege * HERO.buildingDamage * club, u.civId, u, { x: from.x + d.x * now.length * hit.t, z: from.z + d.z * now.length * hit.t }); } return hit ? hit.t * now.length : Infinity; };
  if (nearBuildings(L, from).some(b => gap(b, from) < now.length)) {
    if (stroke.shape !== 'arc') { const t = wall(0); if (t < reach) { reach = t; stop = true; } }
    else for (let i = 1, n = Math.max(1, Math.ceil(Math.abs(now.angle - old.angle) / 0.2)); i <= n; i++) { const angle = old.angle + ((now.angle - old.angle) * i) / n; if (wall(angle) < now.length * 0.55) { end = angle; went = p0 + ((p1 - p0) * i) / n; stop = true; break; } }
  }
  const lo = Math.min(old.angle, end), hi = Math.max(old.angle, end), tip = { x: from.x + a.dir.x * reach * 0.72, z: from.z + a.dir.z * reach * 0.72 };
  const inside = (p: Vec2, r: number): boolean => stroke.shape === 'arc' ? inArc(from, a.dir, lo, hi, reach, p, r) : stroke.shape === 'thrust' ? inLine(from, a.dir, reach, 0.18, p, r) : p1 >= 1 && (dist(p, tip) < 1.05 + r || inLine(from, a.dir, reach, 0.2, p, r));
  const full = !!spec.charge && a.charge === spec.charge.levels.length - 1; // 모은 힘은 연속 공격의 배율에 곱하지 않고 더 큰 쪽을 쓴다.
  const power = (a.club && spec.mag ? 1 : spec.stagger) * (a.club && spec.stab ? 0.6 : 1) * (last ? 1.5 : 1) * (full ? 1.8 : 1), damage = damageOf(state, u) * Math.max(spec.combo[a.step % spec.combo.length], spec.charge?.levels[a.charge ?? 0] ?? 0) * club, close = spec.close;
  const far = !close || !L.units.some((list, c) => c !== u.civId && list.some(f => f.activity !== 'down' && dist(f.pos, from) < close.under && inside(f.pos, BODY.radius)));
  const ok = strike(state, L, u, a, { inside, damage: damage * (far ? 1 : close!.power), siege: spec.siege, ride: spec.ride, through: spec.through, blow: { stagger: power, push: 1.6 * power, breaks: full ? spec.charge!.breaks : spec.breaks ?? 1, over: spec.over, back: spec.back }, onHit: spec.pull || spec.bleed || spec.unhook || spec.flow ? (foe, got) => {
    if (spec.unhook && last && got === 'block') { foe.blocking = false; foe.openUntil = state.time + spec.unhook; }
    if (got !== 'hit') return;
    if (spec.flow) u.flow = { n: Math.min(spec.flow.most, (u.flow && state.time < u.flow.until ? u.flow.n : 0) + 1), until: state.time + 1.3 };
    if (spec.bleed) wound(state, foe, u, damage * spec.bleed.share, spec.bleed.seconds);
    if (spec.pull && last && foe.vehicleId === null) drag(state, u, foe, spec.pull);
  } : undefined });
  if (!ok) return;
  a.swept = went;
  if (p1 >= 1 || stop) a.done = true;
}
/** 옆날로 걸어 끌어온다. 몸이 겹치는 데까지는 당기지 않는다. */
function drag(state: GameState, u: Unit, foe: Unit, p: { reach: number; slow: number; seconds: number }): void {
  if (foe.activity === 'down') return;
  const dx = u.pos.x - foe.pos.x, dz = u.pos.z - foe.pos.z, d = length(dx, dz), far = Math.min(p.reach, d - 1.2);
  if (far > 0) foe.push = { x: (dx / d) * far * 7, z: (dz / d) * far * 7 }; // 미는 힘은 1초에 7배씩 줄어 모두 합치면 far만큼 간다(slide).
  foe.slow = { until: state.time + p.seconds, power: p.slow };
}
/** 휘두르며 내딛는다. 옆으로 벨 때는 칼날이 지나가기 직전에 발을 디디고, 찌르고 내려찍을 때는 무기와 함께 나아간다. 바로 앞에 적이 있으면 멈춰 겹치지 않는다. */
function stride(state: GameState, L: Lookup, u: Unit, a: Act): void {
  const w = armsOf(u), stroke = strokeOf(u, a.step), dart = a.dart ?? 0, from = dart ? a.at : stroke.shape === 'arc' ? a.hitAt - STEP : a.hitAt, span = dart ? a.hitAt + w.active - a.at : stroke.shape === 'arc' ? STEP : w.active;
  const went = clamp((state.time - from) / span, 0, 1), d = (stroke.lunge + dart) * (went - (a.went ?? 0));
  if (d <= 0) return;
  a.went = went;
  if (!pickTarget(state, L, u, a.dir, 1.2, 0.8)) glide(L, u, a.dir.x * d, a.dir.z * d);
}
/** 베기 전에 발을 내딛는 초 */
const STEP = 0.15;

// ---------- 직접 조종하는 캐릭터의 손 ----------

/** 공격 단추를 새로 눌렀다. 다른 동작 중이어도 잠깐 기억해 두었다가 이어서 한다. */
export function pressAttack(state: GameState, u: Unit): void { u.queued = { kind: 'swing', slot: 0, dir: { ...u.hero!.aim }, until: state.time + HERO.buffer }; }
/** 노리는 방향. aim이 0이면 가까운 적, 적이 없으면 가는 쪽, 그것도 없으면 보는 쪽 */
export function aimOf(state: GameState, L: Lookup, u: Unit, range: number): Vec2 {
  const h = u.hero, len = h ? length(h.aim.x, h.aim.z) : 0;
  if (h && len > 0.01) return { x: h.aim.x / len, z: h.aim.z / len };
  const foe = nearestFoe(state, L, u.civId, u.pos, range), d = foe ? dist(foe.pos, u.pos) : 0;
  if (foe && d > 0.01) return { x: (foe.pos.x - u.pos.x) / d, z: (foe.pos.z - u.pos.z) / d };
  const run = h ? length(h.dir.x, h.dir.z) : 0;
  return h && run > 0.01 ? { x: h.dir.x / run, z: h.dir.z / run } : { x: Math.sin(u.facing), z: Math.cos(u.facing) };
}
/** 뛰지 않을 때 걷는 빠르기의 비율. 막고, 겨누고, 당기고, 총을 재고, 휘두르는 동안 느려진다. */
export function paceOf(state: GameState, u: Unit): number {
  if (u.blocking) return armsOf(u).guardPace ?? 0.5;
  if (u.act?.stone) return 0.8; // 돌은 걸으며 던진다. 쫓으면서 쓰는 것이라 발을 묶지 않는다.
  if (u.hero?.aiming || u.draw > 0) return 0.5;
  if (u.act) return 0.35;
  if (armsOf(u).mag && u.firedAt !== undefined && state.time - u.firedAt < 0.25) return 0.5;
  return reloading(u, state.time) ? (armsOf(u).spry ? 0.8 : 0.68) : 1;
}
/** 막기를 들고 내린다. 새로 들 때마다 기력이 조금 들어 마구 눌러서는 튕겨낼 수 없다. */
export function stepGuard(state: GameState, u: Unit, wants: boolean): boolean {
  const slip = u.gear.weapon ? armsOf(u).slip : undefined;
  if (!wants) delete u.slip;
  if (slip) {
    if (u.blocking) return (u.blocking = !u.act && state.time - u.blockAt < slip.seconds - TINY);
    if (!wants || u.slip || u.act || state.time - u.blockAt < slip.wait || u.stamina <= slip.cost) return false;
    u.slip = true; u.blockAt = state.time; u.stamina -= slip.cost;
    return (u.blocking = true);
  }
  const on = wants && !u.act && state.time >= (u.openUntil ?? 0) && guardPower(u) > 0 && (u.blocking || u.stamina > COMBAT.block.raise);
  if (on && !u.blocking) { u.blockAt = state.time; u.stamina -= COMBAT.block.raise; u.draw = 0; }
  return (u.blocking = on);
}
/** 누르고 있는 공격과 미리 눌러 둔 동작을 처리한다. 손이 바쁘면 true */
export function stepHands(state: GameState, L: Lookup, u: Unit, dt: number): boolean {
  const h = u.hero!, w = weaponOf(u), spec = armsOf(u);
  if (u.queued && u.queued.until < state.time) u.queued = null;
  hide(state, L, u); regain(state, u);
  if (u.pinned && state.time >= u.pinned.until) delete u.pinned;
  if (spec.reload && h.sprint && state.time < u.reloadAt && (!spec.mag || u.filling) && length(h.dir.x, h.dir.z) > 0.01) u.reloadAt += spec.spry ? dt / 2 : dt; // 달리면서는 재지 못한다. 손총은 절반 빠르기로 잰다.
  if (u.act) { if (u.act.kind === 'swing' && state.time < u.act.hitAt) track(state, L, u, u.act, dt); return true; }
  const next = u.queued;
  if (next && next.kind !== 'swing') { u.queued = null; u.draw = 0; return (next.kind === 'dodge' ? dodge(state, u, next.dir) : useSkill(state, L, u, next.slot)) === null; }
  const want = (h.attack || !!next) && !u.blocking;
  if (!spec.draw) u.draw = 0;
  else {
    if (want || (u.draw > 0 && u.draw < 0.25)) {
      u.queued = null;
      u.draw = Math.min(1, u.draw + dt / spec.draw);
      if (u.draw >= 1) u.stamina = Math.max(0, u.stamina - 34 * dt * (spec.hold ?? 1)); // 끝까지 당긴 채 버티면 숨이 찬다. 회복보다 조금 빠르게 준다.
      const at = aimShot(state, L, u);
      u.facing = Math.atan2(at.dir.x, at.dir.z); u.foughtAt = state.time; u.activity = 'fight';
      if (u.stamina > 0 || u.draw < 1) return true;
    }
    if (u.draw <= 0) return false;
    release(state, u, fire(state, L, u, u.draw).dir, spec.recoil!, u.draw);
    u.draw = 0;
    return true;
  }
  // 총검: 겨누지 않고 때리면 코앞의 적을 찌른다.
  if (want && spec.stab && !h.aiming) { const to = aimOf(state, L, u, spec.reach + 1); if (pickTarget(state, L, u, to, spec.reach + 0.5, 0.6)) { u.queued = null; return startSwing(state, u, to, true); } }
  if (spec.mag) { const busy = stepMag(state, L, u, spec, want); if (busy !== null) return busy; }
  if (!want) return false;
  if (spec.toss && h.aiming && spearsOf(u) > 0) {
    const dir = aimShot(state, L, u).dir, at = state.time + spec.toss.windup;
    u.queued = null; u.facing = Math.atan2(dir.x, dir.z); u.act = { kind: 'swing', skill: null, step: 0, at: state.time, hitAt: at, until: at + spec.toss.rest, dir, done: false, hit: [], toss: true };
    return true;
  }
  if (spec.reload && !spec.mag && (w !== 'gun' || u.ammo > 0)) {
    if (state.time < u.reloadAt) return true;
    u.queued = null; if (w === 'gun') u.ammo--; u.reloadAt = state.time + spec.reload; u.firedAt = state.time;
    release(state, u, fire(state, L, u, 1).dir, spec.recoil!, 1);
    return true;
  }
  u.queued = null;
  return startSwing(state, u, aimOf(state, L, u, spec.reach + 2.5), w === 'gun');
}
/** 탄창이 있는 총. 누르고 있으면 every마다 나가고, 비면 저절로 채운다. 총알이 하나도 없어 휘둘러야 하면 null */
function stepMag(state: GameState, L: Lookup, u: Unit, spec: WeaponSpec, want: boolean): boolean | null {
  const now = state.time, g = u.gear.weapon!;
  if (u.filling && now >= u.reloadAt - TINY) fillUp(state, u);
  if (spec.brace) stand(state, L, u, want);
  if (want && roundsOf(u) > 0 && !(u.filling && !spec.each)) {
    u.foughtAt = now;
    if (!loaded(u, now + TINY) || braced(u, now) < 1) return true;
    u.queued = null; u.filling = false; g.load = roundsOf(u) - 1; u.fireAt = now + spec.every!; u.firedAt = now;
    const { dir } = fire(state, L, u, 1);
    if (spec.heat) warm(u, now, spec.heat.each, spec.heat.most);
    if (spec.recoil) release(state, u, dir, spec.recoil, 1); else { u.facing = Math.atan2(dir.x, dir.z); u.activity = 'fight'; }
    if (g.load <= 0) startFill(state, u);
    return true;
  }
  if (roundsOf(u) <= 0 && !u.filling) startFill(state, u);
  return want ? (roundsOf(u) > 0 || u.filling ? true : null) : false;
}
/** 채우던 것을 끝낸다. 하나씩 넣는 총은 가득 찰 때까지 이어서 넣는다. */
export function fillUp(state: GameState, u: Unit): void {
  const w = armsOf(u), g = u.gear.weapon!, per = w.rounds ?? 1, use = Math.min(u.ammo, w.each ? 1 : Math.ceil((w.mag! - roundsOf(u)) / per));
  g.load = Math.min(w.mag!, roundsOf(u) + use * per); u.ammo -= use; u.filling = false;
  if (w.each && g.load < w.mag!) startFill(state, u);
}
/** 탄창을 채우기 시작한다. 채울 것이 없으면 거절 이유 */
export function startFill(state: GameState, u: Unit): string | null {
  const w = armsOf(u);
  if (!u.gear.weapon || !w.mag) return '재어 둘 수 없는 무기입니다';
  if (u.filling) return null;
  if (roundsOf(u) >= w.mag) return '가득 차 있습니다';
  if (u.ammo <= 0) return '총알이 없습니다';
  u.filling = true; u.reloadAt = state.time + (w.each ?? w.reload!);
  return null;
}
/** 총을 들고 낮은 것 곁에 멈춰 서면 저절로 숙인다. 겨누거나 쏘거나 움직이거나 일하면 바로 선다. */
function hide(state: GameState, L: Lookup, u: Unit): void {
  const h = u.hero!, busy = weaponOf(u) !== 'gun' || !u.gear.weapon || !!u.act || h.aiming || h.attack || !!u.queued || h.work || h.block || length(h.dir.x, h.dir.z) > 0.01;
  if (busy) { delete u.low; return; }
  if (u.low !== undefined) return;
  if (lowCover(state, L, u.pos) && (state.time - u.foughtAt < 10 || nearestFoe(state, L, u.civId, u.pos, 45))) u.low = state.time;
}
/** 기관총의 받침. 멈춰서 겨누거나 쏘려 하면 세우고, 걷거나 구르거나 너무 돌면 거둔다. */
function stand(state: GameState, L: Lookup, u: Unit, want: boolean): void {
  const h = u.hero!, yaw = (): number => { const d = aimOf(state, L, u, armsOf(u).range!); return Math.atan2(d.x, d.z); };
  if (length(h.dir.x, h.dir.z) > 0.01 || !(want || h.aiming || u.filling)) { delete u.set; return; }
  const at = yaw(), off = u.set ? Math.atan2(Math.sin(at - u.set.yaw), Math.cos(at - u.set.yaw)) : 9;
  if (Math.abs(off) > armsOf(u).brace!.arc) u.set = { at: state.time, yaw: at };
}
/** 치켜드는 동안에는 상대를 따라 조금 돌 수 있다. 내려치기 시작하면 방향이 굳는다. */
function track(state: GameState, L: Lookup, u: Unit, a: Act, dt: number): void {
  const to = aimOf(state, L, u, armsOf(u).reach + 2.5), off = Math.atan2(to.x * a.dir.z - to.z * a.dir.x, to.x * a.dir.x + to.z * a.dir.z), most = COMBAT.track * dt;
  a.dir = turned(a.dir, clamp(off, -most, most)); u.facing = Math.atan2(a.dir.x, a.dir.z);
}
function release(state: GameState, u: Unit, dir: Vec2, seconds: number, draw: number): void {
  u.facing = Math.atan2(dir.x, dir.z); u.foughtAt = state.time;
  u.act = { kind: 'swing', skill: null, step: 0, at: state.time, hitAt: state.time, until: state.time + seconds, dir: { ...dir }, done: true, hit: [], draw };
}
function dodge(state: GameState, u: Unit, to: Vec2): string | null {
  const cost = HERO.dodge.cost * (armsOf(u).dodge ?? 1);
  if (u.stamina < cost) return '기력이 모자랍니다';
  const len = length(to.x, to.z), dir = len > 1e-4 ? { x: to.x / len, z: to.z / len } : { x: -Math.sin(u.facing), z: -Math.cos(u.facing) };
  u.stamina -= cost; u.rolledAt = state.time; delete u.pinned; u.blocking = false; u.draw = 0; u.queued = null;
  u.act = { kind: 'dodge', skill: null, step: 0, at: state.time, hitAt: state.time, until: state.time + HERO.dodge.time, dir, done: true, hit: [] };
  return null;
}

export function revive(state: GameState, L: Lookup, u: Unit): void {
  if (state.time < u.reviveAt || u.kind !== 'hero') return;
  const hall = L.halls[u.civId];
  if (!hall) return;
  const a = (u.id * 2.4) % (Math.PI * 2);
  u.pos = { x: hall.pos.x + Math.cos(a) * 6.5, z: hall.pos.z + Math.sin(a) * 6.5 };
  u.maxHp = maxHpOf(state, u); u.hp = u.maxHp; u.stamina = HERO.stamina; u.activity = 'idle'; u.push = { x: 0, z: 0 }; u.poise = 0; u.act = null;
  u.fed = Math.max(u.fed, 50); u.warmth = 100; delete u.pinned; delete u.loose; delete u.flow;
}
/** 화살탑과 화톳마루는 화살을, 투석탑은 넓게 터지는 돌을 쏘고, 가시덫은 밟은 적을 문다. */
export function stepDefence(state: GameState, L: Lookup, b: Building, dt: number): void {
  if (b.progress < 1 || (b.type !== 'tower' && b.type !== 'hall' && b.type !== 'slingtower' && b.type !== 'trap')) return;
  b.cooldown = Math.max(0, b.cooldown - dt);
  if (b.cooldown > 0) return;
  const power = ERAS[state.civs[b.civId].era].hallShot * (1 + (b.level - 1) * 0.5), extra = (b.level - 1) * TOWER.levelRange;
  if (b.type === 'trap') {
    let bit = false;
    for (let c = 0; c < L.units.length; c++) if (c !== b.civId) for (const u of L.units[c]) if (dist(u.pos, b.pos) < BUILDINGS.trap.radius + BODY.radius * 0.6 && mayHurt(state, b.civId, u)) {
      const got = hurtUnit(state, u, { damage: TOWER.trapDamage * power, civId: b.civId, by: null, from: b.pos, stagger: 1, push: 0, sure: true, harm: 'stab' }), on = vehicleOf(state, u);
      if (on) snag(state, on);
      if (got === 'hit') { u.slow = { until: state.time + 3, power: 0.5 }; bit = true; }
    }
    b.cooldown = bit ? TOWER.trapWait : 0;
    return;
  }
  const range = b.type === 'tower' ? TOWER.range : b.type === 'hall' ? TOWER.hallRange : TOWER.slingRange;
  const foe = b.type === 'slingtower' ? clump(state, L, b, range + extra) : nearestFoe(state, L, b.civId, b.pos, range + extra);
  b.cooldown = foe ? (b.type === 'slingtower' ? TOWER.slingWait : TOWER.wait) : 0.25;
  if (!foe) return;
  const d = dist(b.pos, foe.pos) || 1, edge = BUILDINGS[b.type].radius + 0.15, out = { x: (foe.pos.x - b.pos.x) / d, z: (foe.pos.z - b.pos.z) / d };
  const from = { x: b.pos.x + out.x * edge, z: b.pos.z + out.z * edge };
  if (b.type === 'slingtower') { launchLob(state, from, 9, foe.pos, 1.1 + d * 0.035, { civId: b.civId, by: b.id, damage: TOWER.slingDamage * power, kind: 'boulder', splash: TOWER.slingSplash, stagger: 3 }); return; }
  const y = 10, speed = 36, a = lead(state, from, y, foe, speed, 0.8);
  launch(state, { from, y, speed, ...a }, { civId: b.civId, by: b.id, damage: (b.type === 'tower' ? TOWER.damage : TOWER.hallDamage) * power, kind: 'arrow', left: range * 1.6, stagger: 0.4 });
}
/** 투석탑은 가장 많이 뭉친 적을 노린다. 너무 가까운 적은 맞히지 못한다. */
function clump(state: GameState, L: Lookup, b: Building, range: number): Unit | null {
  let best: Unit | null = null, bestN = 0;
  const foes = L.units.flatMap((list, c) => (c === b.civId ? [] : list.filter(u => u.kind !== 'deer' && dist(u.pos, b.pos) < range + TOWER.slingSplash && mayHurt(state, b.civId, u))));
  for (const u of foes) {
    const d = dist(u.pos, b.pos);
    if (d < TOWER.slingNear || d > range) continue;
    const n = foes.reduce((k, x) => k + (dist(x.pos, u.pos) < TOWER.slingSplash ? 1 : 0), 0) - d * 0.001;
    if (n > bestN) { bestN = n; best = u; }
  }
  return best;
}
/** 무너진 건물을 치운다. 봉화대 자리는 무너뜨린 쪽이 한동안 차지할 수 있다. */
export function clearFallen(state: GameState): void {
  if (state.ruins.some(r => r.until <= state.time)) state.ruins = state.ruins.filter(r => r.until > state.time);
  if (state.hits.length && state.hits[0].time < state.time - 1.2) state.hits = state.hits.filter(h => h.time >= state.time - 1.2);
  // 쓰러진 용병과 야만인은 잠시 뒤 사라진다. 용병은 다시 고용해야 하고, 주민은 folk.ts가 하나씩 돌려보낸다.
  if (state.units.some(u => u.activity === 'down' && u.kind !== 'hero' && state.time > u.reviveAt)) state.units = state.units.filter(u => u.activity !== 'down' || u.kind === 'hero' || state.time <= u.reviveAt);
  if (!state.buildings.some(b => b.hp <= 0)) return;
  for (const b of state.buildings) if (b.hp <= 0) {
    pushEvent(state, `${civName(state, b.civId)}의 ${BUILDINGS[b.type].name} 무너짐`, b.progress >= 1 ? null : b.civId, b.pos);
    const by = b.hurtBy === null || b.hurtBy === b.civId ? null : state.civs[b.hurtBy];
    bigFell(state, b, by && !by.wild ? by : null);
    if (by && !by.wild && !by.insights.includes('siegecraft')) by.insights.push('siegecraft');
    if (b.type === 'hall') { // 중심을 잃은 문명은 물러나고 땅이 빈다.
      if (by && !by.wild) by.razed = (by.razed ?? 0) + (state.time >= LATE.from ? LATE.halls : 1);
      for (const x of state.buildings) if (x.civId === b.civId) x.hp = 0;
      for (const u of state.units) if (u.civId === b.civId && u.activity !== 'down') { u.hp = 0; u.activity = 'down'; u.act = null; u.reviveAt = state.time; }
    } else if (b.type === 'outpost' && b.progress >= 1 && by && !by.wild) {
      const lost = (state.siege.lost ??= {}); lost[b.civId] = (lost[b.civId] ?? 0) + 1;
      if (lost[b.civId] === 1) pushEvent(state, '봉화대 하나가 무너져 남은 봉화대에 불이 올랐습니다. 이번 공방전 동안 더 단단합니다.', b.civId, b.pos);
      state.ruins.push({ id: state.nextId++, pos: { ...b.pos }, civId: b.civId, byCiv: by.id, until: state.time + RUIN.seconds });
      pushEvent(state, '봉화대를 무너뜨렸습니다. 그 자리에 우리 봉화대를 세울 수 있습니다.', by.id, b.pos);
    }
  }
  state.buildings = state.buildings.filter(b => b.hp > 0);
  recomputeTerritory(state);
}
export const inWar = atWar;

/** 전투 명령. 다루지 않는 명령이면 undefined. 스킬은 skills.ts, 활과 총의 투사체는 shots.ts에 있다. */
export function combatCommand(state: GameState, u: Unit, cmd: Command): string | null | undefined {
  if (cmd.type !== 'dodge' && cmd.type !== 'skill' && cmd.type !== 'drink' && cmd.type !== 'reload' && cmd.type !== 'throw' && cmd.type !== 'stone') return undefined;
  if (u.vehicleId !== null && !(cmd.type === 'reload' && openSeat(state, u))) return '내려야 할 수 있습니다';
  if (cmd.type === 'reload') return startFill(state, u);
  /** 곧 끝나는 동작이면 기억해 두었다가 이어서 한다. */
  const wait = (kind: 'dodge' | 'skill', dir: Vec2, slot: number, text: string): string | null => {
    if (!u.act || u.act.until - state.time > HERO.buffer) return text;
    u.queued = { kind, slot, dir: { ...dir }, until: u.act.until + 0.1 };
    return null;
  };
  if (cmd.type === 'dodge') {
    // 휘두르던 것과 마시던 것은 언제든, 스킬은 때린 뒤에 회피로 끊는다.
    if (![cmd.dir.x, cmd.dir.z].every(Number.isFinite)) return '잘못된 입력입니다';
    if (u.act && !(u.act.kind === 'swing' || u.act.kind === 'drink' || (u.act.kind === 'throw' && !u.act.done) || (u.act.kind === 'skill' && u.act.done))) return wait('dodge', cmd.dir, 0, '지금은 피할 수 없습니다');
    return dodge(state, u, cmd.dir);
  }
  if (swapping(state, u)) return '무기를 바꿔 드는 중입니다';
  if (cmd.type === 'skill') {
    // 휘두르기를 다 맞힌 뒤라면 남은 동작을 끊고 바로 이어 쓴다.
    if (u.act && !(u.act.kind === 'swing' && u.act.done)) return wait('skill', { x: 0, z: 0 }, cmd.slot, '지금은 쓸 수 없습니다');
    return useSkill(state, lookup(state), u, cmd.slot);
  }
  if (cmd.type === 'throw') {
    if (!u.bombs) return '수류탄이 없습니다';
    if (u.act) return '지금은 던질 수 없습니다';
    const dir = aimOf(state, lookup(state), u, 20);
    u.blocking = false; u.draw = 0; u.foughtAt = state.time; u.facing = Math.atan2(dir.x, dir.z);
    u.act = { kind: 'throw', skill: null, step: 0, at: state.time, hitAt: state.time + 0.4, until: state.time + 0.75, dir, done: false, hit: [] };
    return null;
  }
  if (cmd.type === 'stone') {
    // 휘두르기를 다 맞힌 뒤라면 남은 동작을 끊고 바로 던진다.
    if (u.act && !(u.act.kind === 'swing' && u.act.done)) return '지금은 던질 수 없습니다';
    if (state.time < (u.stoneAt ?? 0) - TINY) return '돌을 줍는 중입니다';
    const dir = aimOf(state, lookup(state), u, STONE.range);
    u.stoneAt = state.time + STONE.wait; u.blocking = false; u.draw = 0; u.queued = null; u.foughtAt = state.time; u.facing = Math.atan2(dir.x, dir.z);
    u.act = { kind: 'throw', skill: null, step: 0, at: state.time, hitAt: state.time + STONE.windup, until: state.time + STONE.windup + STONE.rest, dir, done: false, hit: [], stone: { aimed: cmd.aimed ?? !!u.hero?.aiming } };
    return null;
  }
  if (u.potions <= 0) return '물약이 없습니다';
  if (u.act) return '지금은 마실 수 없습니다';
  if (u.hp >= u.maxHp) return '체력이 가득합니다';
  u.blocking = false; u.draw = 0;
  u.act = { kind: 'drink', skill: null, step: 0, at: state.time, hitAt: state.time + 0.65, until: state.time + 0.9, dir: { x: Math.sin(u.facing), z: Math.cos(u.facing) }, done: false, hit: [] };
  return null;
}
