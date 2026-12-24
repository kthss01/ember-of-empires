import { ALARM, BODY, BUILDINGS, ERAS, FACTIONS, HERO, NPC, RUIN, TOWER, WILD } from './config';
import { isBeast, NPCS, WEAPONS, FINISH } from './items';
import { atWar, mayBreak, mayHurt } from './law';
import type { Lookup } from './lookup';
import { damageOf, guardOf, maxHpOf, train, weaponOf } from './stats';
import { recomputeTerritory } from './territory';
import type { Building, Command, GameState, Hit, Unit, Vec2 } from './types';
import { gap } from './shape';
import { dist, length, pushEvent } from './util';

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

export interface Blow { damage: number; civId: number; by: Unit | null; from: Vec2; /** 비틀거리게 하는 힘과 미는 속도(m/s) */ stagger?: number; push?: number }
/** 유닛이 다치는 유일한 길. 막기, 튕겨내기, 피하기를 모두 여기서 가린다. */
export function hurtUnit(state: GameState, foe: Unit, blow: Blow): void {
  if (!mayHurt(state, blow.civId, foe)) return;
  const act = foe.act, id = blow.by?.id ?? 0;
  if (act?.kind === 'dodge' && state.time - act.at >= HERO.dodge.from && state.time - act.at <= HERO.dodge.to) { note(state, { at: foe.pos, kind: 'dodge', amount: 0, by: id, to: foe.id }); return; }
  let damage = blow.damage * (1 - guardOf(foe)), kind: Hit['kind'] = 'hit';
  const dx = blow.from.x - foe.pos.x, dz = blow.from.z - foe.pos.z, d = length(dx, dz) || 1, front = (dx * Math.sin(foe.facing) + dz * Math.cos(foe.facing)) / d;
  if (foe.blocking && front > 0.25) { damage *= 1 - WEAPONS[weaponOf(foe)].guard; foe.stamina = Math.max(0, foe.stamina - blow.damage * 0.6); kind = 'block'; }
  foe.push.x -= (dx / d) * (blow.push ?? 1.5); foe.push.z -= (dz / d) * (blow.push ?? 1.5);
  foe.hp -= damage; foe.hurtAt = foe.foughtAt = state.time;
  if (blow.by) { blow.by.foughtAt = state.time; train(blow.by, 'soldier', damage * 0.06); }
  note(state, { at: foe.pos, kind: foe.hp <= 0 ? 'kill' : kind, amount: Math.round(damage), by: id, to: foe.id });
  if (foe.hero && blow.by?.civId !== foe.civId) alarm(state, foe.civId, foe.pos, '공격받고 있습니다');
  if (foe.hp <= 0) fell(state, foe, blow);
}
function fell(state: GameState, foe: Unit, blow: Blow): void {
  foe.hp = 0; foe.activity = 'down'; foe.act = null; foe.blocking = false; foe.carry = null; foe.nav = null; foe.target = null; foe.deaths++;
  foe.reviveAt = state.time + (foe.kind === 'hero' ? HERO.revive : state.civs[foe.civId].wild ? 4 : NPC.revive);
  const killer = state.civs[blow.civId];
  if (blow.by) blow.by.kills++;
  if (!killer.wild) {
    killer.deeds.kills++;
    if (state.civs[foe.civId].wild && foe.kind !== 'hero') killer.stock.gold += NPCS[foe.kind].gold;
  }
  if (isBeast(foe.kind)) state.nodes.push({ id: state.nextId++, kind: 'meat', pos: { ...foe.pos }, amount: foe.kind === 'boar' ? 14 : 9, max: 14 });
  if (foe.hero && !foe.bot) pushEvent(state, '쓰러졌습니다. 곧 화톳마루에서 일어납니다.', foe.civId, foe.pos);
}
/** 건물이 다치는 유일한 길 */
export function hurtBuilding(state: GameState, b: Building, damage: number, civId: number): void {
  if (!mayBreak(state, civId, b.civId) || (state.civs[civId].wild && b.type === 'hall')) return;
  alarm(state, b.civId, b.pos, `공격받고 있습니다: ${BUILDINGS[b.type].name}`);
  const dealt = damage * (state.time < b.braceUntil ? 0.5 : 1) * (state.civs[civId].techs.includes('siegecraft') ? 1.5 : 1);
  b.hp -= dealt; b.hurtBy = civId; b.hurtAt = state.time;
  note(state, { at: b.pos, kind: 'building', amount: Math.round(dealt), by: 0, to: b.id });
}

// ---------- 동작 ----------

/** 무기를 휘두르기 시작한다. 실제로 맞는 것은 stepAct가 windup 뒤에 가린다. */
export function startSwing(state: GameState, u: Unit, dir: Vec2): boolean {
  if (u.act || u.cooldown > 0) return false;
  const w = WEAPONS[weaponOf(u)], npc = u.kind === 'hero' ? null : NPCS[u.kind];
  const step = npc || state.time >= u.comboUntil ? 0 : u.combo % w.combo.length, last = step > 0 && step === w.combo.length - 1;
  const windup = npc?.windup ?? w.windup, total = (npc?.total ?? w.total) * (last ? FINISH : 1), len = length(dir.x, dir.z);
  const to = len > 1e-4 ? { x: dir.x / len, z: dir.z / len } : { x: Math.sin(u.facing), z: Math.cos(u.facing) };
  u.facing = Math.atan2(to.x, to.z);
  u.act = { kind: 'swing', skill: null, step, at: state.time, hitAt: state.time + windup, until: state.time + total, dir: to, done: false, hit: [] };
  u.combo = step + 1; u.comboUntil = state.time + total + 0.45; u.blocking = false;
  return true;
}
/** 진행 중인 동작을 한 틱 나아가게 한다. */
export function stepAct(state: GameState, L: Lookup, u: Unit): void {
  const a = u.act;
  if (!a) return;
  u.activity = 'fight';
  if (!a.done && state.time >= a.hitAt) { a.done = true; if (a.kind === 'swing') land(state, L, u); }
  if (state.time >= a.until) u.act = null;
}
/** 임시: 앞쪽 부채꼴을 한 번에 때린다. 전투 세션이 무기 궤적 판정과 투사체로 바꾼다. */
function land(state: GameState, L: Lookup, u: Unit): void {
  const w = WEAPONS[weaponOf(u)], reach = w.range ? w.range * 0.5 : w.reach, damage = damageOf(state, u) * w.combo[u.act!.step], dir = u.act!.dir;
  const inside = (p: Vec2, extra: number) => { const dx = p.x - u.pos.x, dz = p.z - u.pos.z, d = length(dx, dz); return d < reach + extra && (d < 0.6 || (dx * dir.x + dz * dir.z) / d > Math.cos(w.arc / 2)); };
  for (let c = 0; c < L.units.length; c++) if (c !== u.civId) for (const foe of L.units[c]) if (inside(foe.pos, BODY.radius)) {
    hurtUnit(state, foe, { damage, civId: u.civId, by: u, from: u.pos, stagger: w.stagger, push: 2 * w.stagger });
    if (w.range) return;
  }
  for (let c = 0; c < L.buildings.length; c++) if (c !== u.civId) for (const b of L.buildings[c]) if (gap(b, u.pos) < w.reach) hurtBuilding(state, b, damage * w.siege * HERO.buildingDamage, u.civId);
}

export function revive(state: GameState, L: Lookup, u: Unit): void {
  if (state.time < u.reviveAt || u.kind !== 'hero') return;
  const hall = L.halls[u.civId];
  if (!hall) return;
  const a = (u.id * 2.4) % (Math.PI * 2);
  u.pos = { x: hall.pos.x + Math.cos(a) * 6.5, z: hall.pos.z + Math.sin(a) * 6.5 };
  u.maxHp = maxHpOf(state, u); u.hp = u.maxHp; u.stamina = HERO.stamina; u.activity = 'idle'; u.push = { x: 0, z: 0 };
  u.fed = Math.max(u.fed, 50); u.warmth = 100;
}
/** 화살탑과 화톳마루가 가까운 적을 쏜다. 투석탑과 가시덫은 전투 세션이 채운다. */
export function stepDefence(state: GameState, L: Lookup, b: Building, dt: number): void {
  if (b.progress < 1 || (b.type !== 'tower' && b.type !== 'hall')) return;
  b.cooldown = Math.max(0, b.cooldown - dt);
  if (b.cooldown > 0) return;
  const tower = b.type === 'tower', foe = nearestFoe(state, L, b.civId, b.pos, tower ? TOWER.range : TOWER.hallRange);
  b.cooldown = foe ? 1.2 : 0.25;
  if (foe) hurtUnit(state, foe, { damage: (tower ? TOWER.damage : TOWER.hallDamage) * ERAS[state.civs[b.civId].era].hallShot * (1 + (b.level - 1) * 0.5), civId: b.civId, by: null, from: b.pos, push: 0.5 });
}
/** 무너진 건물을 치운다. 봉화대 자리는 무너뜨린 쪽이 한동안 차지할 수 있다. */
export function clearFallen(state: GameState): void {
  if (state.ruins.some(r => r.until <= state.time)) state.ruins = state.ruins.filter(r => r.until > state.time);
  if (state.hits.length && state.hits[0].time < state.time - 1.2) state.hits = state.hits.filter(h => h.time >= state.time - 1.2);
  // 쓰러진 용병과 야만인은 잠시 뒤 사라진다. 용병은 다시 고용해야 한다.
  if (state.units.some(u => u.activity === 'down' && u.kind !== 'hero' && state.time > u.reviveAt)) state.units = state.units.filter(u => u.activity !== 'down' || u.kind === 'hero' || state.time <= u.reviveAt);
  if (!state.buildings.some(b => b.hp <= 0)) return;
  for (const b of state.buildings) if (b.hp <= 0) {
    pushEvent(state, `${civName(state, b.civId)}의 ${BUILDINGS[b.type].name} 무너짐`, b.progress >= 1 ? null : b.civId, b.pos);
    const by = b.hurtBy === null || b.hurtBy === b.civId ? null : state.civs[b.hurtBy];
    if (by && !by.wild && !by.insights.includes('siegecraft')) by.insights.push('siegecraft');
    if (b.type === 'hall') { // 중심을 잃은 문명은 물러나고 땅이 빈다.
      for (const x of state.buildings) if (x.civId === b.civId) x.hp = 0;
      for (const u of state.units) if (u.civId === b.civId && u.activity !== 'down') { u.hp = 0; u.activity = 'down'; u.act = null; u.reviveAt = state.time; }
    } else if (b.type === 'outpost' && b.progress >= 1 && by && !by.wild) {
      state.ruins.push({ id: state.nextId++, pos: { ...b.pos }, civId: b.civId, byCiv: by.id, until: state.time + RUIN.seconds });
      pushEvent(state, '봉화대를 무너뜨렸습니다. 그 자리에 우리 봉화대를 세울 수 있습니다.', by.id, b.pos);
    }
  }
  state.buildings = state.buildings.filter(b => b.hp > 0);
  recomputeTerritory(state);
}
export const inWar = atWar;

/** 전투 명령. 다루지 않는 명령이면 undefined. 스킬은 skills.ts, 활과 총의 투사체는 shots.ts에 만든다. */
export function combatCommand(state: GameState, u: Unit, cmd: Command): string | null | undefined {
  switch (cmd.type) {
    case 'dodge': {
      if (u.act && u.act.kind !== 'swing') return '지금은 피할 수 없습니다';
      if (u.stamina < HERO.dodge.cost) return '기력이 모자랍니다';
      const len = length(cmd.dir.x, cmd.dir.z), dir = len > 1e-4 ? { x: cmd.dir.x / len, z: cmd.dir.z / len } : { x: -Math.sin(u.facing), z: -Math.cos(u.facing) };
      u.stamina -= HERO.dodge.cost; u.blocking = false;
      u.act = { kind: 'dodge', skill: null, step: 0, at: state.time, hitAt: state.time, until: state.time + HERO.dodge.time, dir, done: true, hit: [] };
      return null;
    }
    case 'skill': return '아직 준비 중인 스킬입니다';
    case 'drink': return '아직 준비 중입니다';
    default: return undefined;
  }
}
