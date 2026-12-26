import { wearNew } from './sandbox-gear';
import { MASTERY } from './config';
import { HIRABLE, NPCS, npcOf } from './items';
import { landOf, sample } from './land';
import { makeNpc } from './npc';
import { roomFor } from './ride-move';
import { around, clearPath } from './sandbox-build';
import { maxHpOf } from './stats';
import type { Era, GameState, Guest, TestAct, Unit, UnitKind, Vec2 } from './types';
import { dist } from './util';
import { makeUnit } from './world';

// 시험 모드에서 불러내는 사람들. 허수아비와 싸우는 상대는 캐릭터이고 나머지는 보통의 NPC다.

const WILD: UnitKind[] = ['raider', 'slinger', 'chief'];
/** 불러낼 수 있는 상대. 새 용병은 저절로 들어온다. */
export const GUESTS: { id: Guest; name: string; desc: string; side: 'both' | 'wild' }[] = [
  { id: 'dummy', name: '허수아비', desc: '가만히 서서 맞습니다. 쓰러지면 제자리에 다시 섭니다', side: 'both' },
  { id: 'fighter', name: '싸우는 상대', desc: '사람처럼 싸우고, 쓰러지면 다시 옵니다', side: 'both' },
  ...WILD.map(k => ({ id: k as Guest, name: NPCS[k as 'raider'].name, desc: k === 'chief' ? '크게 휘두르는 야만인의 우두머리' : k === 'slinger' ? '멀리서 돌, 활, 총을 쏘는 야만인. 시대에 따라 바뀝니다' : '떼를 지어 덤비는 야만인', side: 'wild' as const })),
  ...HIRABLE.map(k => ({ id: k as Guest, name: NPCS[k].name, desc: NPCS[k].desc, side: 'both' as const })),
  { id: 'villager', name: '주민', desc: '공방전을 끄면 일하고, 켜면 무기를 듭니다', side: 'both' },
];
/** 한 번에, 그리고 모두 합쳐 불러낼 수 있는 수 */
export const CROWD = { once: 20, most: 60 };
/** 시대마다 첫불 야만인의 몇 배로 튼튼한가. 시대의 차림(npcOf)이 이미 올려 준 몫은 나누어, 두 번 세지지 않게 한다. */
const POWER = [1, 1.25, 1.5, 1.8, 2.2];
const ARMS = [['blade', 'spear', 'bow'], ['blade', 'spear', 'cleaver', 'maul', 'bow'], ['blade', 'gun3', 'spear', 'cleaver', 'maul', 'bow'], ['rifle4', 'blade', 'pistol4', 'spear', 'maul'], ['auto5', 'shotgun5', 'blade', 'sniper5', 'spear']];

const guestOf = (state: GameState, u: Unit): Guest => (u.kind === 'hero' ? (state.sandbox!.posts?.some(p => p.id === u.id && p.still) ? 'dummy' : 'fighter') : (u.kind as Guest));
export const guestCount = (state: GameState, who: Guest): number => state.units.reduce((n, u) => n + (u.id !== state.sandbox!.by && u.activity !== 'down' && guestOf(state, u) === who ? 1 : 0), 0);

export function spawn(state: GameState, by: Unit, foe: number, t: Extract<TestAct, { act: 'spawn' }>): string | null {
  const spec = GUESTS.find(g => g.id === t.who), n = t.count;
  if (!spec) return '부를 수 없는 상대입니다';
  if (!Number.isInteger(n) || n < 1 || n > CROWD.once) return `한 번에 ${CROWD.once}명까지 부를 수 있습니다`;
  if (!(t.era in POWER)) return '없는 시대입니다';
  if (state.units.length + n > CROWD.most) return `모두 ${CROWD.most}명까지 부를 수 있습니다. 먼저 몇 명을 보내세요`;
  const wild = spec.side === 'wild', civ = wild ? state.civs.findIndex(c => c.wild) : t.mine ? by.civId : foe;
  if (!wild && !state.buildings.some(b => b.civId === civ && b.type === 'hall')) return '상대의 화톳마루가 무너졌습니다. 처음 상태로 되돌려 주세요';
  let put = 0;
  for (; put < n; put++) {
    const far = by.vehicleId === null ? 9 : 14, mid = { x: by.pos.x + Math.sin(by.facing) * far, z: by.pos.z + Math.cos(by.facing) * far };
    const at = around(mid, 18, 1.5, p => free(state, p) && dist(p, by.pos) > 4 && clearPath(state, by.pos, p));
    if (!at) break;
    summon(state, civ, t.who, at, t.era, put).facing = Math.atan2(by.pos.x - at.x, by.pos.z - at.z);
  }
  return put ? null : '둘레에 빈자리가 없습니다. 트인 곳으로 가세요';
}
const free = (state: GameState, p: Vec2): boolean => sample(landOf(state), p) >= 0.8 && roomFor(state, p, 0.7) && state.units.every(u => dist(u.pos, p) > 1.3);

/** 한 명을 그 자리에 세운다. i는 함께 온 차례로, 무기를 고루 나누는 데 쓴다. */
export function summon(state: GameState, civ: number, who: Guest, at: Vec2, era: Era, i = 0): Unit {
  if (who === 'dummy' || who === 'fighter') return stand(state, civ, who, at, era, i);
  const wild = state.civs[civ].wild, u = makeNpc(state, civ, who, at, wild ? (POWER[era] * npcOf({ kind: who, garb: 0 }).hp) / npcOf({ kind: who, garb: era }).hp : 1);
  if (wild) { u.garb = era; u.maxHp = u.hp = maxHpOf(state, u); } // 야영지의 무리처럼 그 시대의 옷과 무기, 싸우는 법을 갖춘다(wild.ts의 fillCamp)
  if (who === 'villager') {
    u.job = 'gatherer'; u.garb = state.civs[civ].era; u.maxHp = u.hp = maxHpOf(state, u);
    state.civs[civ].folk ??= { work: 'even', war: 'guard', nextAt: 1e9 };
  } else if (!wild) {
    let squad = state.squads.find(s => s.civId === civ && s.kind === who);
    // 우리 용병은 나를 따르고, 상대 용병은 불러낸 자리를 지킨다.
    if (!squad) state.squads.push((squad = { id: state.nextId++, civId: civ, name: `${NPCS[who].name} 조`, kind: who, order: civ === state.units.find(x => x.id === state.sandbox!.by)!.civId ? { type: 'follow', unitId: state.sandbox!.by } : { type: 'guard', at: { ...at } } }));
    u.squadId = squad.id;
  }
  return u;
}
function stand(state: GameState, civ: number, who: 'dummy' | 'fighter', at: Vec2, era: Era, i: number): Unit {
  const u = makeUnit(state, civ, 'hero', at, who === 'dummy' ? '허수아비' : '상대'), still = who === 'dummy';
  // 생각할 때가 오지 않는 AI는 가만히 서 있는다.
  u.bot = { thinkAt: still ? 1e12 : state.time + 0.5, planAt: 0, goal: '', targetId: null, at: null, restUntil: 0, seenAct: 0, dodgeAt: 0 };
  u.job = 'soldier'; u.mastery.soldier = MASTERY[era];
  if (u.cards) u.cards.level = 1 + era * 4;
  const arm = ARMS[era][i % ARMS[era].length], item = /\d$/.test(arm) ? arm : `${arm}${era + 1}`;
  for (const g of [item, `head${era + 1}`, `body${era + 1}`, `feet${era + 1}`, `cloak${era + 1}`]) wearNew(state, u, g);
  if (!still) { u.potions = era ? 2 : 0; u.ammo = 40; }
  u.maxHp = u.hp = maxHpOf(state, u);
  (state.sandbox!.posts ??= []).push({ id: u.id, at: { ...at }, ...(still && { still }) });
  return u;
}
/** 불러낸 사람을 보낸다. who가 없으면 모두 보낸다. */
export function sweep(state: GameState, who?: Guest): void {
  const box = state.sandbox!, gone = new Set(state.units.filter(u => u.id !== box.by && (!who || guestOf(state, u) === who)).map(u => u.id));
  for (const v of state.vehicles) { if (v.rider !== null && gone.has(v.rider)) v.rider = null; if (v.crew) v.crew = v.crew.map(id => (id !== null && gone.has(id) ? null : id)); }
  state.units = state.units.filter(u => !gone.has(u.id));
  box.posts = box.posts?.filter(p => !gone.has(p.id));
  state.squads = state.squads.filter(s => state.units.some(u => u.squadId === s.id));
}

/** 쓰러진 캐릭터를 불러낸 자리에 다시 세운다 (1초에 한 번). 규칙대로면 저마다의 화톳마루에서 일어난다. */
export function stepPosts(state: GameState): void {
  const box = state.sandbox!;
  for (const p of box.posts ?? []) {
    const u = state.units.find(x => x.id === p.id);
    if (!u) continue;
    if (u.activity === 'down') { p.fell = true; u.reviveAt = Math.min(u.reviveAt, state.time + 3); continue; }
    if (p.fell || (p.still && dist(u.pos, p.at) > 1 && state.time - u.hurtAt > 2)) { u.pos = { ...p.at }; u.nav = null; delete p.fell; }
    if (p.still) { u.fed = u.warmth = 100; if (state.time - u.hurtAt > 4) u.hp = u.maxHp; }
  }
  // 떠난 주민의 빈자리를 저절로 채우지 않는다. 부른 만큼만 있다.
  for (const c of state.civs) if (c.folk) c.folk.nextAt = 1e9;
}
