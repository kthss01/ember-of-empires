import { BEASTS, BUILDINGS, CAMP, CAMPS, MATCH_SECONDS, NPC, RAID, RELIC, SPOILS, WORLD } from './config';
import { campCards, relicCards } from './cards';
import { holdCamp } from './civs';
import { isNight } from './clock';
import { hurtUnit, note, startSwing } from './combat';
import { costEntries, GOOD_NAMES } from './goods';
import { giveGear } from './bag';
import { isBeast, ITEMS, WEAPONS } from './items';
import { rollPerks } from './perks';
import { ownerAt } from './law';
import { landOf, sample } from './land';
import type { Lookup } from './lookup';
import { face, goTo, sidle } from './move';
import { batter, brawl, circle, endTurn, isRanged, leaveDanger, makeNpc, mindOf, seek, skirmish, takeTurn, unitById } from './npc';
import { gap, isBarrier } from './shape';
import { STONE } from './shots';
import { damageOf, maxHpOf, weaponOf } from './stats';
import { campCleared } from './visit';
import type { Building, Camp, Cost, Era, GameState, Grade, ItemId, Mind, Unit, UnitKind, Vec2 } from './types';
import { clamp, dist, length, nearest, pushEvent, random } from './util';

// 야만인과 짐승은 civs의 맨 끝에 있는 wild 문명이다. 1초마다 하는 일은 stepWild, 한 틱의 몸놀림은 wildMove가 맡는다.

const wildId = (state: GameState): number => state.civs.findIndex(c => c.wild);
const crewOf = (state: GameState, camp: Camp): Unit[] => state.units.filter(u => u.campId === camp.id && u.activity !== 'down');
const people = (state: GameState): Unit[] => state.units.filter(u => u.activity !== 'down' && !state.civs[u.civId].wild);

// ---------- 야영지 ----------

/**
 * 새로 모이는 야만인의 시대. 살아 있는 문명들의 시대를 줄 세운 가운데(짝수면 낮은 쪽)를 따른다.
 * 둘이면 뒤처진 쪽, 셋이면 가운데, 넷이면 뒤에서 둘째다. 앞선 한 문명이 혼자 끌어올리지 못하고, 꼴찌 하나가 멈춰 세우지도 못한다.
 */
export function wildEra(state: GameState): Era {
  const eras = state.civs.filter(c => !c.wild && state.buildings.some(b => b.civId === c.id && b.type === 'hall')).map(c => c.era).sort((a, b) => a - b);
  return eras[(eras.length - 1) >> 1] ?? 0;
}
export const campName = (camp: Camp): string => CAMPS[camp.level].names[camp.era ?? 0];

/** 야영지의 세기. 되살아난 횟수와 흐른 시간만큼 강해진다. */
export const campPower = (state: GameState, camp: Camp): number =>
  CAMPS[camp.level].power * (1 + Math.min(CAMP.growMax, (camp.strength ?? 0) * CAMP.grow) + (state.time / MATCH_SECONDS) * CAMP.late);

/** 야영지에 무리를 채운다. 우두머리는 가운데, 나머지는 둘레에 앉는다. */
export function fillCamp(state: GameState, camp: Camp): void {
  const spec = CAMPS[camp.level], civ = wildId(state), power = campPower(state, camp), crew = [...spec.crew], era = camp.era = Math.max(camp.era ?? 0, wildEra(state)) as Era;
  delete camp.shiftAt;
  // 총의 시대에는 앞에 서던 사람 하나가 총을 든다.
  if (era >= 3) crew[crew.indexOf('raider')] = 'slinger';
  // 두 번 넘게 되살아난 곳에는 한 명이 더 온다.
  if ((camp.strength ?? 0) >= 2) crew.push(camp.level === 1 ? 'chief' : 'slinger');
  crew.forEach((kind, i) => {
    const a = (i / crew.length) * Math.PI * 2 + camp.id, r = kind === 'chief' ? 1.8 : 3.4;
    const u = makeNpc(state, civ, kind, { x: camp.pos.x + Math.cos(a) * r, z: camp.pos.z + Math.sin(a) * r }, power * (kind === 'chief' && camp.level === 1 ? 0.7 : 1));
    u.garb = era; u.maxHp = u.hp = maxHpOf(state, u);
    u.campId = camp.id; u.facing = Math.atan2(Math.cos(a), Math.sin(a));
  });
  camp.cleared = false; camp.foughtBy = null; camp.heldBy = null;
}

/** 등급에 맞는 보상. 넉넉함은 되살아난 횟수만큼 커진다. */
function reward(state: GameState, camp: Camp, civId: number): void {
  // 앞선 문명이 뒤처진 무리를 몰아내도 제 시대의 것을 얻고, 뒤처진 문명이 앞선 무리를 몰아내면 그 무리의 것을 얻는다.
  const spec = CAMPS[camp.level], civ = state.civs[civId], era = Math.max(civ.era, camp.era ?? 0) as Era, k = 1 + 0.2 * Math.min(5, camp.strength ?? 0), got: Cost = {};
  got.gold = Math.round(spec.gold * k * (1 + 0.1 * (camp.era ?? 0)));
  for (const [g, n] of costEntries(spec.loot)) got[g] = g === 'gem' ? n : Math.round(n * k);
  if (camp.level === 1 && random(state) < 0.35) got.gem = 1;
  if (camp.level > 1 || camp.era) for (const [g, n] of costEntries(SPOILS[era])) got[g] = (got[g] ?? 0) + n * camp.level;
  for (const [g, n] of costEntries(got)) civ.stock[g] += n;
  civ.deeds.camps++; campCleared(state, civ.id);
  campCards(state, camp.level, civId, camp.pos);
  const near = people(state).filter(u => u.hero && u.civId === civId && dist(u.pos, camp.pos) < 32);
  let gear = '';
  if (near.length && random(state) < spec.gear) {
    const u = near[Math.floor(random(state) * near.length)], item = lootItem(state, u, era);
    if (item) {
      const luck = random(state) * (0.7 + camp.level * 0.3), grade: Grade = luck > 1.25 ? 3 : luck > 0.8 ? 2 : 1;
      giveGear(state, u, { item, plus: 0, grade, ...(grade >= 2 && { perks: rollPerks(state, item, grade) }) }); gear = `, ${ITEMS[item].name}`;
    }
  }
  for (const u of near) note(state, { at: u.pos, kind: 'gain', amount: got.gold, by: u.id, to: u.id, good: 'gold' });
  pushEvent(state, `야만인을 몰아냈습니다. ${campName(camp)}에서 얻은 것: ${costEntries(got).map(([g, n]) => `${GOOD_NAMES[g]} ${n}`).join(', ')}${gear}`, civId, camp.pos, 'reward');
}
/** 그 시대에 쓸 만한 무기나 옷, 가끔 장신구 */
function lootItem(state: GameState, u: Unit, era: number): ItemId | null {
  if (random(state) < 0.25) return (['fang', 'shell', 'ember', 'feather'] as ItemId[])[Math.floor(random(state) * 4)];
  const tier = era + 1, slots = ['weapon', 'head', 'body', 'feet', 'cloak'] as const, slot = slots[Math.floor(random(state) * slots.length)];
  const all = (Object.keys(ITEMS) as ItemId[]).filter(i => ITEMS[i].slot === slot && ITEMS[i].tier === tier), mine = u.gear.weapon && ITEMS[u.gear.weapon.item].weapon;
  const pick = slot === 'weapon' && mine ? all.filter(i => ITEMS[i].weapon === mine) : all;
  return pick.length ? pick[Math.floor(random(state) * pick.length)] : null;
}

function stepCamp(state: GameState, camp: Camp): void {
  if (camp.cleared) {
    if (state.time < camp.respawnAt) return;
    // 누군가의 땅이 되었거나 사람이 곁에 있으면 돌아오지 않는다.
    if (ownerAt(state, camp.pos) !== -1 || people(state).some(u => dist(u.pos, camp.pos) < 25)) { camp.respawnAt = state.time + 30; return; }
    camp.strength = (camp.strength ?? 0) + 1;
    fillCamp(state, camp);
    camp.raidAt = Math.max(camp.raidAt, state.time + RAID.every * 0.5);
    return;
  }
  const crew = crewOf(state, camp);
  // 무리를 때린 문명을 기억해 둔다. 맞은 기록(hits)은 1초 남짓 남는다.
  for (const h of state.hits) if (h.by && h.kind !== 'gain' && state.units.some(u => u.id === h.to && u.campId === camp.id)) {
    const by = state.units.find(u => u.id === h.by);
    if (by && !state.civs[by.civId].wild) camp.foughtBy = by.civId;
  }
  if (!crew.length) {
    const winner = camp.foughtBy ?? nearest(people(state), camp.pos, 40)?.civId ?? null;
    if (camp.raid) pushEvent(state, '습격해 온 야만인을 모두 물리쳤습니다', camp.raid.civId, undefined, 'reward');
    camp.cleared = true; camp.raid = null; camp.respawnAt = state.time + CAMPS[camp.level].back;
    if (winner !== null) { reward(state, camp, winner); holdCamp(state, camp, winner); }
    return;
  }
  stepRaid(state, camp, crew);
  if (!camp.raid && (camp.era ?? 0) < wildEra(state)) shift(state, camp, crew);
}
/** 아무도 몰아내지 않은 무리도 시대에 뒤처지면 떠나고, 그 자리에 새 무리가 온다. 보는 앞에서는 바뀌지 않는다. */
function shift(state: GameState, camp: Camp, crew: Unit[]): void {
  camp.shiftAt ??= state.time + CAMP.shift.wait + random(state) * CAMP.shift.spread;
  if (state.time < camp.shiftAt || ownerAt(state, camp.pos) !== -1 || crew.some(u => mindOf(u).mode !== 'rest')) return;
  if (people(state).some(u => u.hero && dist(u.pos, camp.pos) < CAMP.shift.unseen)) return;
  state.units = state.units.filter(u => u.campId !== camp.id);
  fillCamp(state, camp);
}

// ---------- 습격 ----------

/** 습격할 건물: 가깝고 화톳마루에서 먼 바깥 건물 */
function raidTarget(state: GameState, camp: Camp): Building | null {
  let best: Building | null = null, bestScore = Infinity;
  for (const b of state.buildings) {
    if (b.type === 'hall' || isBarrier(b.type) || b.type === 'trap' || b.progress < 1 || state.civs[b.civId].wild) continue;
    const d = dist(b.pos, camp.pos), hall = state.buildings.find(x => x.civId === b.civId && x.type === 'hall');
    if (d > RAID.reach || !hall || state.camps.some(c => c.raid?.civId === b.civId)) continue;
    const score = d - dist(b.pos, hall.pos) * 0.7;
    if (score < bestScore) { bestScore = score; best = b; }
  }
  return best;
}
function stepRaid(state: GameState, camp: Camp, crew: Unit[]): void {
  const raid = camp.raid;
  if (!raid) {
    if (state.time < camp.raidAt || state.siege.phase !== 'peace') return;
    if (state.camps.some(c => c.raid) || crew.some(u => mindOf(u).mode !== 'rest')) { camp.raidAt = state.time + 20; return; }
    const b = raidTarget(state, camp);
    if (!b) { camp.raidAt = state.time + 60; return; }
    camp.raid = { civId: b.civId, targetId: b.id, goAt: state.time + RAID.notice, until: state.time + RAID.notice + RAID.length + dist(b.pos, camp.pos) / 4 };
    // 다른 야영지가 곧바로 이어서 오지 않게 미룬다.
    for (const c of state.camps) if (c !== camp) c.raidAt = Math.max(c.raidAt, state.time + RAID.rest[state.difficulty]);
    pushEvent(state, `야만인이 습격을 준비합니다. ${RAID.notice}초 뒤 몰려옵니다. 노리는 곳: ${BUILDINGS[b.type].name}`, b.civId, b.pos, 'raid');
    return;
  }
  const raiders = crew.filter(u => mindOf(u).mode === 'raid');
  if (state.time >= raid.goAt && state.time < raid.goAt + 1.01 && !raiders.length) {
    // 셋 가운데 둘이 떠나고 나머지는 야영지를 지킨다.
    crew.slice(0, Math.max(2, Math.ceil(crew.length * 0.67))).forEach(u => { const m = mindOf(u); if (m.mode === 'rest') { m.mode = 'raid'; u.nav = null; u.target = null; } });
    pushEvent(state, '야만인이 몰려옵니다', raid.civId, camp.pos, 'raid');
    return;
  }
  if (state.time < raid.goAt) return;
  let b = state.buildings.find(x => x.id === raid.targetId);
  if (!b) { // 노리던 곳이 무너지면 곁의 건물로 옮겨 간다.
    const lead = raiders[0];
    b = lead && nearest(state.buildings, lead.pos, 22, x => x.civId === raid.civId && x.type !== 'hall' && !isBarrier(x.type) && x.progress >= 1) || undefined;
    if (b) raid.targetId = b.id;
  }
  if (b && raiders.length && state.time < raid.until && state.siege.phase !== 'active') return;
  for (const u of raiders) { mindOf(u).mode = 'back'; u.target = null; u.nav = null; }
  pushEvent(state, raiders.length ? '습격이 끝났습니다. 야만인이 돌아갑니다' : '습격해 온 야만인을 물리쳤습니다', raid.civId, undefined, raiders.length ? undefined : 'reward');
  if (!raiders.length) state.civs[raid.civId].stock.gold += RAID.gold;
  camp.raid = null; camp.raidAt = state.time + RAID.every;
}

// ---------- 짐승 떼 ----------

export function fillBeasts(state: GameState): void {
  for (const h of landOf(state).herds) for (const spot of h.spots) for (let i = 0; i < h.count; i++) spawnBeast(state, h.kind, spot, i);
}
function spawnBeast(state: GameState, kind: UnitKind, spot: Vec2, i: number): void {
  const a = i * 2.1 + spot.x, u = makeNpc(state, wildId(state), kind, { x: spot.x + Math.cos(a) * 2.2, z: spot.z + Math.sin(a) * 2.2 }, kind === 'deer' ? 1 : 1 + (state.time / MATCH_SECONDS) * 0.9);
  mindOf(u).home = { ...spot };
}
/** 줄어든 무리를 한 마리씩 채운다. 사람이 보는 앞이나 누군가의 땅에는 나타나지 않는다. */
function stepBeasts(state: GameState): void {
  const beasts = state.units.filter(u => isBeast(u.kind) && u.activity !== 'down'), folk = people(state);
  for (const h of landOf(state).herds) for (const spot of h.spots) {
    const have = beasts.filter(u => u.kind === h.kind && dist(mindOf(u).home, spot) < 1).length;
    if (have >= h.count || ownerAt(state, spot) !== -1 || folk.some(u => dist(u.pos, spot) < BEASTS.clear)) continue;
    spawnBeast(state, h.kind, spot, have);
    return;
  }
}

// ---------- 옛터 ----------

/** 곁의 옛터를 살펴본다. 일하기를 누르고 있는 동안 부른다. 살펴보는 중이면 true */
export function searchRelic(state: GameState, u: Unit, dt: number): boolean {
  const r = nearest(state.relics, u.pos, RELIC.near, x => x.found === null);
  if (!r) return false;
  face(u, r.pos); u.activity = 'gather'; u.workedAt = state.time;
  r.progress = Math.min(1, r.progress + dt / RELIC.seconds);
  if (r.progress < 1) return true;
  const civ = state.civs[u.civId], late = 1 + state.time / MATCH_SECONDS, gold = Math.round(RELIC.gold * late), know = Math.round(RELIC.knowledge * late);
  r.found = u.civId; civ.deeds.relics++;
  relicCards(state, u.civId, r.pos);
  civ.stock.gold += gold; civ.stock.gem += RELIC.gem; civ.knowledge += know;
  note(state, { at: r.pos, kind: 'gain', amount: gold, by: u.id, to: u.id, good: 'gold' });
  pushEvent(state, `옛터에서 찾은 것: 금 ${gold}, 별돌 ${RELIC.gem}, 지식 ${know}`, u.civId, r.pos, 'reward');
  return true;
}

/** 야영지 되살아남, 습격, 짐승 떼 (1초에 한 번) */
export function stepWild(state: GameState): void {
  if (state.dangers.length) state.dangers = state.dangers.filter(d => d.until > state.time - 0.5);
  if (state.mode !== 'match' || !state.camps.length) return;
  for (const c of state.camps) stepCamp(state, c);
  if (Math.floor(state.time) % BEASTS.every === 0) stepBeasts(state);
}

// ---------- 한 틱의 몸놀림 ----------

export function wildMove(state: GameState, L: Lookup, u: Unit, dt: number): void {
  const m = mindOf(u);
  if (m.slams.length) stepSlams(state, L, u, m, dt);
  if (u.act) return;
  u.activity = 'idle'; u.blocking = false;
  switch (u.kind) {
    case 'deer': return deer(state, L, u, m, dt);
    case 'boar': return boar(state, L, u, m, dt);
    case 'wolf': return wolf(state, L, u, m, dt);
    default: return raider(state, L, u, m, dt);
  }
}
const recent = (state: GameState, u: Unit, s = 1): boolean => state.time - u.hurtAt < s;
/** 야생이 아닌 가장 가까운 사람 */
function nearFolk(L: Lookup, u: Unit, range: number, ok?: (x: Unit) => boolean): Unit | null {
  let best: Unit | null = null, bestD = range;
  for (let c = 0; c < L.units.length; c++) if (c !== u.civId) for (const x of L.units[c]) {
    if (x.activity === 'down') continue;
    const d = dist(x.pos, u.pos);
    if (d < bestD && (!ok || ok(x))) { bestD = d; best = x; }
  }
  return best;
}
/** 제자리 둘레를 어슬렁거린다. */
function idle(state: GameState, L: Lookup, u: Unit, m: Mind, range: number, dt: number): void {
  if (state.time >= m.until) {
    m.until = state.time + 4 + random(state) * 7;
    const a = random(state) * Math.PI * 2, r = Math.sqrt(random(state)) * range;
    m.spot = random(state) < 0.5 || dist(u.pos, m.home) > range + 2 ? { x: m.home.x + Math.cos(a) * r, z: m.home.z + Math.sin(a) * r } : null;
  }
  if (m.spot && goTo(state, L, u, m.spot, 0.6, dt, 0.35)) m.spot = null;
}
const goBack = (u: Unit, m: Mind): void => { m.mode = 'back'; m.turnUntil = 0; m.spot = null; u.target = null; u.nav = null; };
/** 겁을 먹고 away에서 멀리 달아난다. 지도 끝에 몰리면 옆으로 꺾는다. */
export function runFrom(state: GameState, u: Unit, m: Mind, away: Vec2, seconds: number, far: number): void {
  const limit = WORLD / 2 - 5, base = Math.atan2(u.pos.z - away.z, u.pos.x - away.x);
  let best = u.pos, bestD = -1;
  for (const turn of [0, 0.5, -0.5, 1.1, -1.1, 1.7, -1.7]) {
    const a = base + turn, p = { x: clamp(u.pos.x + Math.cos(a) * far, -limit, limit), z: clamp(u.pos.z + Math.sin(a) * far, -limit, limit) }, d = dist(p, away) - Math.abs(turn);
    if (d > bestD + 1 && sample(landOf(state), p) > 0.5) { bestD = d; best = p; }
  }
  m.mode = 'flee'; m.until = state.time + seconds; m.spot = { x: best.x, z: best.z }; m.turnUntil = 0; u.nav = null; u.target = null;
}

// ---------- 야만인 무리 ----------

/** 한 명이 알아채면 무리가 함께 일어난다. 조금씩 늦게 덤벼서 다가오는 것이 보인다. */
function wake(state: GameState, L: Lookup, campId: number): void {
  for (const x of L.units[wildId(state)]) if (x.campId === campId && x.activity !== 'down') {
    const m = mindOf(x);
    if (m.mode !== 'rest') continue;
    m.mode = 'alert'; m.until = state.time + 0.45 + (x.id % 5) * 0.17; m.heavyAt = x.kind === 'chief' ? state.time + ((x.garb ?? 0) >= 3 ? 0.6 : 3) : 0; // 화약을 쓰는 두목은 다가오기 전에 먼저 던진다.
    x.nav = null; x.target = null; x.thinkAt = 0;
  }
}

function raider(state: GameState, L: Lookup, u: Unit, m: Mind, dt: number): void {
  const camp = state.camps.find(c => c.id === u.campId), spec = camp ? CAMPS[camp.level] : null, base = camp?.pos ?? m.home;
  if (m.mode === 'back') { if (goTo(state, L, u, m.home, 0.9, dt, 1.25)) { m.mode = 'rest'; m.until = 0; } return; }
  if (leaveDanger(state, u, dt)) return;
  if (m.mode === 'rest') {
    if (state.time >= u.thinkAt || recent(state, u, 0.2)) {
      u.thinkAt = state.time + 0.35;
      // 밤에는 졸고 있어서 더 가까이 가야 알아챈다.
      const near = nearFolk(L, u, (spec?.wake ?? NPC.aggro) * (isNight(state.time) ? 0.75 : 1));
      if (near || recent(state, u)) { if (camp) wake(state, L, camp.id); else m.mode = 'fight'; if (near) face(u, near.pos); return; }
    }
    return idle(state, L, u, m, 2, dt);
  }
  if (m.mode === 'alert') {
    const near = nearFolk(L, u, 32);
    if (near) face(u, near.pos);
    if (state.time >= m.until) m.mode = 'fight';
    return;
  }
  if (m.mode === 'flee') { if (state.time >= m.until || !m.spot) { m.mode = camp?.raid && state.time < camp.raid.until && camp.raid.goAt < state.time ? 'raid' : 'fight'; m.spot = null; return; } goTo(state, L, u, m.spot, 1, dt, 1.1); return; }
  const raid = m.mode === 'raid' ? camp?.raid ?? null : null;
  if (m.mode === 'raid' && !raid) return goBack(u, m);
  if (!raid && dist(u.pos, base) > CAMP.leash) return goBack(u, m);
  let foe = unitById(L, u.target);
  if (state.time >= u.thinkAt) {
    u.thinkAt = state.time + 0.4;
    foe = raid ? seek(state, L, u, u.pos, recent(state, u, 3) ? 15 : 8) : seek(state, L, u, base, CAMP.leash - 2);
    if (foe || !raid) u.target = foe?.id ?? null;
  }
  if (!foe) {
    if (!raid) { if (state.time >= m.until + 1.5) goBack(u, m); return; }
    const b = state.buildings.find(x => x.id === raid.targetId);
    if (b) batter(state, L, u, b, dt);
    return;
  }
  m.until = state.time;
  const era = u.garb ?? 0, shield = era >= 2 && weaponOf(u) === 'blade';
  if (isRanged(u)) return skirmish(state, L, u, foe, 0.9, dt, WEAPONS[weaponOf(u)].draw ? 11.5 : CAMP.gun);
  if (u.kind === 'chief') {
    const angry = u.hp < u.maxHp * 0.5, radius = spec?.slam || 2.3;
    const far = dist(foe.pos, u.pos);
    if (era >= 3 && state.time >= m.heavyAt && far > CAMP.bomb.from && far < CAMP.bomb.to) return hurlBomb(state, u, m, foe.pos, angry ? 6 : 9);
    if (state.time >= m.heavyAt && far < 7.5) return startSlam(state, u, m, foe.pos, radius, angry && camp?.level === 3 ? 3 : 1, angry ? 6 : 9);
    m.turnUntil = Math.max(m.turnUntil, state.time < m.turnAt ? 0 : state.time + 0.1); // 우두머리는 차례를 기다리지 않는다.
    return brawl(state, L, u, foe, { rest: angry ? 0.4 : 0.9, ring: 3, rush: angry ? 1.25 : 1.05 }, dt);
  }
  // 크게 다치면 잠깐 달아났다가 돌아온다. 같은 사람이 되풀이하지는 않는다.
  if (u.hp < u.maxHp * 0.28 && state.time >= m.heavyAt) { m.heavyAt = state.time + 30; return runFrom(state, u, m, foe.pos, 3, 11); }
  // 첫불의 떠돌이는 멀어지는 사람에게 돌을 던진다. 누구나 쓰는 돌던지기(throwStone) 그대로이고, 더 뜸하게 던진다.
  if (!era && !u.act && state.time >= (u.stoneAt ?? 0) && dist(foe.pos, u.pos) > CAMP.stone.from && dist(foe.pos, u.pos) < CAMP.stone.to && takeTurn(state, L, u, foe)) return hurlStone(state, u, foe.pos);
  // 몽둥이는 때리고 빠지고, 창은 조금 떨어져 찌르고, 방패는 막으며 버티고, 도끼는 쉬지 않고 달려든다.
  const spear = weaponOf(u) === 'spear', axe = weaponOf(u) === 'cleaver';
  brawl(state, L, u, foe, shield ? { rest: 1, ring: 3.4, shield } : { rest: axe ? 0.75 : 0.9, ring: spear ? 4.6 : 3.9, dart: true, rush: axe ? 1.2 : 1.1 }, dt);
}

function hurlStone(state: GameState, u: Unit, at: Vec2): void {
  const d = dist(at, u.pos) || 1, dir = { x: (at.x - u.pos.x) / d, z: (at.z - u.pos.z) / d };
  face(u, at); u.nav = null; u.stoneAt = state.time + CAMP.stone.wait * (0.8 + random(state) * 0.4);
  u.act = { kind: 'throw', skill: null, step: 0, at: state.time, hitAt: state.time + CAMP.stone.windup, until: state.time + CAMP.stone.windup + STONE.rest, dir, done: false, hit: [], stone: { aimed: false } };
  endTurn(state, u, 0.9);
}
/** 화약을 쓰는 두목은 멀리 있는 사람의 발밑으로 화약 단지를 던진다. 떨어질 자리는 던지는 순간 땅에 표시된다(throwBomb). */
function hurlBomb(state: GameState, u: Unit, m: Mind, at: Vec2, wait: number): void {
  const d = dist(at, u.pos) || 1, dir = { x: (at.x - u.pos.x) / d, z: (at.z - u.pos.z) / d };
  face(u, at); u.nav = null; u.bombs = 1; u.blocking = false;
  u.act = { kind: 'throw', skill: null, step: 0, at: state.time, hitAt: state.time + 0.8, until: state.time + 1.3, dir, done: false, hit: [] };
  m.heavyAt = state.time + wait; m.turnUntil = 0;
}

/** 우두머리의 큰 공격. 노리는 자리를 먼저 땅에 표시하고, 그 자리로 뛰어들어 내려찍는다. */
function startSlam(state: GameState, u: Unit, m: Mind, at: Vec2, radius: number, count: number, wait: number): void {
  const windup = 1.25, dx = at.x - u.pos.x, dz = at.z - u.pos.z, d = length(dx, dz), dir = d > 0.01 ? { x: dx / d, z: dz / d } : { x: Math.sin(u.facing), z: Math.cos(u.facing) };
  face(u, at); u.nav = null;
  for (let i = 0; i < count; i++) {
    const spot = { x: at.x + dir.x * radius * 1.5 * i, z: at.z + dir.z * radius * 1.5 * i }, hitAt = state.time + windup + i * 0.45, dangerId = state.nextId++;
    state.dangers.push({ id: dangerId, by: u.id, civId: u.civId, at: { ...spot }, radius, from: state.time, until: hitAt });
    m.slams.push({ at: spot, radius, hitAt, dangerId, actAt: state.time });
  }
  const last = windup + (count - 1) * 0.45;
  // done을 켜 두면 combat.ts는 판정하지 않고 동작만 이어 간다. 피해는 stepSlams가 준다.
  u.act = { kind: 'skill', skill: 'smash', step: 0, at: state.time, hitAt: state.time + windup, until: state.time + last + 0.9, dir, done: true, hit: [] };
  m.heavyAt = state.time + last + wait; m.turnUntil = 0;
}
function stepSlams(state: GameState, L: Lookup, u: Unit, m: Mind, dt: number): void {
  const now = m.slams[0], drop = (id: number) => { state.dangers = state.dangers.filter(d => d.id !== id); };
  if (u.act?.at !== now.actAt) { for (const s of m.slams) drop(s.dangerId); m.slams = []; return; } // 비틀거리면 끊긴다.
  const left = now.hitAt - state.time;
  if (left > 0) {
    if (left < 0.4) { const k = Math.min(1, dt / left); u.pos.x += (now.at.x - u.pos.x) * k; u.pos.z += (now.at.z - u.pos.z) * k; }
    return;
  }
  const damage = damageOf(state, u) * 1.9;
  for (let c = 0; c < L.units.length; c++) if (c !== u.civId) for (const foe of L.units[c])
    if (foe.activity !== 'down' && dist(foe.pos, now.at) < now.radius + 0.3) hurtUnit(state, foe, { damage, civId: u.civId, by: u, from: now.at, stagger: 2.2, push: 7 });
  drop(now.dangerId); m.slams.shift();
}

// ---------- 짐승 ----------

/** 사슴: 가까이 가면 무리가 함께 달아난다. 천천히 다가가거나 멀리서 쏘아야 한다. */
function deer(state: GameState, L: Lookup, u: Unit, m: Mind, dt: number): void {
  if (state.time >= u.thinkAt || recent(state, u, 0.1)) {
    u.thinkAt = state.time + 0.25;
    const scare = nearFolk(L, u, 8, x => dist(x.pos, u.pos) < (x.hero && (x.hero.aiming || length(x.hero.dir.x, x.hero.dir.z) < 0.5) ? 4.5 : 8)) ?? (recent(state, u, 0.5) ? nearFolk(L, u, 45) : null);
    if (scare) for (const x of L.units[u.civId]) if (x.kind === 'deer' && x.activity !== 'down' && dist(x.pos, u.pos) < 10) { const xm = mindOf(x); if (xm.mode !== 'flee' || xm.until < state.time + 1.5) runFrom(state, x, xm, scare.pos, 3 + (x.id % 3) * 0.4, 17); }
  }
  if (m.mode === 'flee') {
    if (state.time < m.until && m.spot) { goTo(state, L, u, m.spot, 1, dt); return; }
    m.mode = 'rest'; m.until = state.time + 3; m.spot = null;
  }
  idle(state, L, u, m, 7, dt);
}

/** 멧돼지: 맞으면 화를 낸다. 발을 구르며 겨눈 뒤 곧게 돌진하고, 지나치면 멈춰 숨을 고른다. */
function boar(state: GameState, L: Lookup, u: Unit, m: Mind, dt: number): void {
  if (m.mode === 'back') { if (goTo(state, L, u, m.home, 2, dt, 0.8)) { m.mode = 'rest'; m.until = 0; } return; }
  if (m.mode === 'flee') { if (state.time < m.until && m.spot) goTo(state, L, u, m.spot, 1, dt); else goBack(u, m); return; }
  if (m.mode === 'rest') {
    if (!recent(state, u, 0.5)) return idle(state, L, u, m, 5, dt);
    m.mode = 'fight'; m.until = state.time + 14; m.turnAt = 0;
  }
  if (recent(state, u, 0.5)) m.until = Math.max(m.until, state.time + 9);
  const foe = nearFolk(L, u, 22);
  if (m.mode === 'fight') {
    if (!foe || state.time > m.until || dist(u.pos, m.home) > 38) return goBack(u, m);
    if (u.hp < u.maxHp * 0.2 && state.time >= m.heavyAt) { m.heavyAt = state.time + 60; return runFrom(state, u, m, foe.pos, 5, 20); }
    face(u, foe.pos);
    if (state.time < m.turnAt) return;
    if (dist(foe.pos, u.pos) > 11) { goTo(state, L, u, foe.pos, 9, dt); return; }
    m.mode = 'alert'; m.turnUntil = state.time + 0.8;
    return;
  }
  if (m.mode === 'alert') {
    if (foe) face(u, foe.pos);
    if (state.time < m.turnUntil) return;
    // 이제부터는 방향을 바꾸지 못한다. 옆으로 비키면 지나친다.
    const at = foe?.pos ?? m.home, d = dist(at, u.pos) || 1;
    m.spot = { x: at.x + ((at.x - u.pos.x) / d) * 5, z: at.z + ((at.z - u.pos.z) / d) * 5 };
    m.mode = 'charge'; m.turnUntil = state.time + 1.5;
    return;
  }
  const spot = m.spot ?? m.home, dir = { x: spot.x - u.pos.x, z: spot.z - u.pos.z }, left = length(dir.x, dir.z);
  const hit = nearFolk(L, u, 2.1, x => ((x.pos.x - u.pos.x) * dir.x + (x.pos.z - u.pos.z) * dir.z) > 0);
  if (hit && startSwing(state, u, dir)) { u.push = { x: (dir.x / (left || 1)) * 5, z: (dir.z / (left || 1)) * 5 }; m.mode = 'fight'; m.turnAt = state.time + 2.4; m.spot = null; return; }
  if (left < 0.8 || state.time > m.turnUntil) { m.mode = 'fight'; m.turnAt = state.time + 1.5; m.spot = null; return; }
  sidle(state, u, dir, spot, 1.9, dt);
}

/** 불빛(화톳마루와 화덕) 가까이인가 */
function byFire(L: Lookup, at: Vec2): Building | null {
  for (const list of L.buildings) for (const b of list) if ((b.type === 'hall' || b.type === 'cookfire') && b.progress >= 1 && gap(b, at) < BEASTS.fire) return b;
  return null;
}
/** 이리: 낮에는 보금자리에서 쉬고, 밤에는 불빛에서 떨어진 사람을 무리로 에워싸 번갈아 문다. */
function wolf(state: GameState, L: Lookup, u: Unit, m: Mind, dt: number): void {
  if (m.mode === 'back') { if (goTo(state, L, u, m.home, 2, dt, 0.9)) { m.mode = 'rest'; m.until = 0; } return; }
  if (m.mode === 'flee') { if (state.time < m.until && m.spot) goTo(state, L, u, m.spot, 1, dt, 1.1); else goBack(u, m); return; }
  const night = isNight(state.time), pack = L.units[u.civId].filter(x => x.kind === 'wolf' && x.activity !== 'down' && x.mind && dist(x.mind.home, m.home) < 1);
  if (m.mode === 'rest') {
    if (state.time >= u.thinkAt || recent(state, u, 0.1)) {
      u.thinkAt = state.time + 0.5;
      const prey = recent(state, u) ? nearFolk(L, u, 40) : nearFolk(L, u, night ? 30 : 5.5, x => !byFire(L, x.pos));
      if (prey) for (const x of pack) { const xm = mindOf(x); if (xm.mode === 'rest') { xm.mode = 'alert'; xm.until = state.time + (night ? 0.4 : 1.1) + (x.id % 3) * 0.2; x.target = prey.id; x.nav = null; } }
    }
    if (m.mode === 'rest') return idle(state, L, u, m, 4, dt);
    return;
  }
  const foe = unitById(L, u.target);
  if (m.mode === 'alert') { // 이를 드러내고 으르렁거린다. 물러나면 낮에는 덤비지 않는다.
    if (foe) face(u, foe.pos);
    if (state.time >= m.until) { if (!night && !recent(state, u, 3) && (!foe || dist(foe.pos, u.pos) > 7)) goBack(u, m); else { m.mode = 'fight'; m.turnAt = state.time + (u.id % 3) * 0.5; } }
    return;
  }
  if (u.hp < u.maxHp * 0.3 || (pack.length === 1 && u.hp < u.maxHp * 0.6)) return runFrom(state, u, m, foe?.pos ?? m.home, 5, 22);
  let prey = foe;
  if (state.time >= u.thinkAt) {
    u.thinkAt = state.time + 0.4;
    prey = seek(state, L, u, u.pos, 28, x => !byFire(L, x.pos)); u.target = prey?.id ?? null;
  }
  const fire = byFire(L, u.pos);
  if (!prey || fire || dist(u.pos, m.home) > 55 || (!night && !pack.some(x => state.time - x.foughtAt < 7))) return goBack(u, m);
  if (state.time - u.foughtAt < 1.2 && state.time < m.turnAt && dist(prey.pos, u.pos) < 5) { circle(state, L, u, prey.pos, 5.4, 0.95, dt); return; } // 물고 나면 재빨리 떨어진다.
  brawl(state, L, u, prey, { rest: 1.1, ring: 5.4, dart: true, rush: 1.2 }, dt);
}
