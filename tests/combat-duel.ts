import { armsOf, heatOf, spearsOf } from '../src/sim/arms';
import { EYE, lead } from '../src/sim/shots';
import { TICK, TRAITS } from '../src/sim/config';
import { ITEMS, SKILLS, WEAPONS, type ItemSpec } from '../src/sim/items';
import { skillAt, skillProblem } from '../src/sim/skills';
import { weaponOf } from '../src/sim/stats';
import { applyCommand, step } from '../src/sim/step';
import type { FactionId, GameState, Gear, Grade, ItemId, SkillId, StyleId, Unit, Vec2, WeaponKind } from '../src/sim/types';
import { createGame } from '../src/sim/world';
import { dist, random } from '../src/sim/util';
import { input } from './helpers';

// 두 사람을 빈 들판에 세워 코드로 싸움을 붙인다. 사람처럼 반응이 늦고 가끔 헛손질한다.
export const gear = (item: ItemId): Gear => ({ item, plus: 0, grade: 0 });
/** 새 종류의 물건은 인벤토리 세션이 넣는다. 그 전에는 여기의 피해로 잰다. */
export const NEW: Partial<Record<StyleId, { like: WeaponKind; damage: [number, number, number] }>> = {
  dagger: { like: 'blade', damage: [21, 24, 27] }, flail: { like: 'cleaver', damage: [36, 40, 45] }, crossbow: { like: 'bow', damage: [30, 34, 38] }, scatter: { like: 'gun', damage: [0, 0, 128] },
};
for (const [style, x] of Object.entries(NEW)) for (const t of [1, 2, 3] as const) (ITEMS as Record<string, ItemSpec>)[`${style}${t}`] ??= { name: style, slot: 'weapon', tier: t, weapon: x.like, style: style as StyleId, damage: x.damage[t - 1], cost: {}, desc: '' };
/** 한 사람의 차림. 무기와 옷의 등급을 따로 준다. */
export interface Kit { tier: 1 | 2 | 3 | 4 | 5; arm?: Grade; wear?: Grade; plus?: number; /** 카드를 꽂거나 단계를 올리는 일 */ prep?: (u: Unit) => void }
/** 무기 종류, 새 종류, 또는 '문명:종류' */
export type Arm = WeaponKind | StyleId | `${FactionId}:${WeaponKind}`;
export function dress(u: Unit, arm: Arm, as: Kit['tier'] | Kit, armour = true): void {
  const kit: Kit = typeof as === 'number' ? { tier: as } : as, tier = kit.tier, worn = (item: string): Gear => ({ item: item as ItemId, plus: kit.plus ?? 0, grade: kit.wear ?? 0 });
  const [own, weapon] = arm.includes(':') ? arm.split(':') : [undefined, arm];
  u.gear.weapon = { ...worn(`${weapon}${tier}`), grade: kit.arm ?? 0, ...(own && { own: own as FactionId }) };
  if (armour) { u.gear.head = worn(`head${tier}`); u.gear.body = worn(`body${tier}`); u.gear.feet = worn(`feet${tier}`); }
  u.job = 'soldier'; u.ammo = 40;
  kit.prep?.(u);
}
/** 능력이 하나도 없는 시험용 문명. 문명의 능력을 고쳐도 무기의 균형 시험이 흔들리지 않게 한다. */
const PLAIN = 'plain' as FactionId;
TRAITS[PLAIN] = { name: '시험', desc: '', perks: [] };
/** 자원도 건물도 없는 싸움터 */
export function field(seed = 1): { s: GameState; a: Unit; b: Unit } {
  const s = createGame({ seed: 1, mode: 'duel', civs: [{ factionId: 'neoul', heroes: 1 }, { factionId: 'neoul', heroes: 1 }] });
  delete s.landSeed; // 평평한 빈 땅. 싸움의 씨앗은 아래 s.rng다. 판마다 땅을 새로 만들지 않게 createGame의 씨앗은 하나로 둔다.
  s.nodes = []; s.camps = []; s.relics = []; s.buildings = []; s.units.length = 2; s.rng = seed; s.tiles.fill(-1);
  for (const c of s.civs) c.factionId = PLAIN;
  const [a, b] = s.units;
  a.pos = { x: 0, z: -5 }; b.pos = { x: 0, z: 5 };
  return { s, a, b };
}
/** 카드로 얻는 스킬을 쓰는 거리 */
const CARD_NEAR: Partial<Record<SkillId, number>> = { reed: 5, wave: 3.4, thorns: 3.2, wheel: 2.8, stump: 2.8, grit: 12, bell: 2.8, crater: 3.8, string: 16, emberfall: 20, nail: 20, scatter: 5, stakes: 3.8, smoke: 5 };
interface Mind { block: number; until: number; seen: number; act: number; strafe: number; held: number }
const mind = (): Mind => ({ block: 0, until: 0, seen: -1, act: 0, strafe: 1, held: 0 });

function think(s: GameState, u: Unit, foe: Unit, m: Mind, rng: { rng: number }, skills: boolean): void {
  const w = weaponOf(u), spec = armsOf(u), d = dist(u.pos, foe.pos) || 1, to: Vec2 = { x: (foe.pos.x - u.pos.x) / d, z: (foe.pos.z - u.pos.z) / d };
  const range = !!spec.range, side = { x: -to.z * m.strafe, z: to.x * m.strafe };
  if (random(rng) < 0.03) m.strafe = -m.strafe;
  // 상대가 휘두르기 시작한 것을 보고 0.15초쯤 뒤에 열에 셋은 막거나 피한다.
  const a = foe.act, danger = a && !a.done && (a.kind === 'swing' || a.kind === 'skill') && d < 5;
  if (danger && m.seen !== a.at && s.time - a.at > 0.12) {
    m.seen = a.at;
    const r = random(rng);
    if (r < 0.14 && u.stamina > 40) applyCommand(s, { type: 'dodge', unitId: u.id, dir: random(rng) < 0.5 ? side : { x: -to.x, z: -to.z } });
    else if (r < 0.42 && (spec.guard > 0 || spec.slip)) m.block = s.time + 0.35;
  }
  if (skills && !u.act && s.time > m.act) {
    const own = (i: number) => (skillAt(u, i)! in CARD_NEAR ? 1 : 0), order = [2, 1, 0].filter(i => skillProblem(s, u, i) === null).sort((x, y) => own(y) - own(x)), near: Partial<Record<SkillId, number>> = { dash: 6, bash: 2.2, whirl: 2.6, pierce: 5, sweep: 3.4, leap: 7, cleave: 2.6, hook: 4.8, frenzy: 3, smash: 3, quake: 6, roar: 5, fan: 14, backstep: 7, longshot: 25, steady: 40, butt: 1.9, volley: 40, ...CARD_NEAR };
    const slot = order.find(i => { const id = skillAt(u, i)!; return d < near[id]! && !(id === 'volley' && s.time >= u.reloadAt) && !(id === 'steady' && u.reloadAt - s.time > 1) && !(id === 'grit' && u.hp > u.maxHp * 0.6); });
    if (slot !== undefined && random(rng) < 0.25) { applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ aim: to }) }); applyCommand(s, { type: 'skill', unitId: u.id, slot }); m.act = s.time + SKILLS[skillAt(u, slot)!].total + 0.6; return; }
  }
  const block = s.time < m.block, wobble = (random(rng) - 0.5) * 0.24, aim = { x: to.x * Math.cos(wobble) + to.z * Math.sin(wobble), z: to.z * Math.cos(wobble) - to.x * Math.sin(wobble) };
  if (range) {
    // 굴뚝과 번갯불의 총은 사람처럼 조금 어긋나게 손수 겨눈다. 기관총은 멈춰서 받침을 세우고, 연발총은 끊어 쏜다.
    if (spec.sight !== undefined && (d > 3.2 || spec.brace)) {
      const best = lead(s, u.pos, EYE, foe, spec.speed!, 0.7), yaw = Math.atan2(best.dir.x, best.dir.z) + (random(rng) - 0.5) * 0.09, melee = !armsOf(foe).range, near = spec.pellets ? 3.5 : 9, back = melee && d < near ? -0.8 : d > (spec.pellets ? 5 : 16) ? 0.8 : 0;
      if (melee && d < 2.8 && !u.act && u.stamina > 45 && random(rng) < 0.12) { applyCommand(s, { type: 'dodge', unitId: u.id, dir: { x: -to.x * 0.8 + side.x * 0.6, z: -to.z * 0.8 + side.z * 0.6 } }); return; }
      if (spec.spry && u.reloadAt - s.time > 0.2 && u.stamina > 20 && d < 12) { applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ sprint: true, dir: { x: -to.x * 0.7 + side.x * 0.7, z: -to.z * 0.7 + side.z * 0.7 } }) }); return; } // 손총은 달아나며 잰다.
      const still = (!!spec.brace || !!spec.walk) && d < 40 && (!melee || d > 5 || !!spec.brace);
      applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ attack: !spec.heat || d < 7 || heatOf(u, s.time) < spec.heat.most * 0.6, aiming: true, aim: { x: Math.sin(yaw), z: Math.cos(yaw) }, pitch: best.pitch + (random(rng) - 0.5) * 0.04, dir: still ? { x: 0, z: 0 } : { x: to.x * back + side.x * 0.6, z: to.z * back + side.z * 0.6 } }) });
      return;
    }
    // 거리를 벌리며 쏜다. 멀면 끝까지 당기고, 붙으면 짧게 당겨 쏘거나 구르고 달려서 빠져나간다.
    if (u.draw <= 0) m.held = d < 6 ? 0.5 + random(rng) * 0.25 : 0.8 + random(rng) * 0.2;
    const melee = !armsOf(foe).range;
    if (melee && d < 2.6 && !u.act && u.stamina > 45 && random(rng) < 0.12) { applyCommand(s, { type: 'dodge', unitId: u.id, dir: { x: -to.x * 0.8 + side.x * 0.6, z: -to.z * 0.8 + side.z * 0.6 } }); return; }
    if (melee && d < 5 && w === 'bow' && u.draw <= 0 && u.stamina > 35 && random(rng) < 0.25) { applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ sprint: true, dir: { x: -to.x + side.x * 0.5, z: -to.z + side.z * 0.5 } }) }); return; }
    const far = armsOf(foe).range && w === 'bow' ? 5 : spec.pellets ? 4 : 9, back = d < far ? -0.8 : d > far + 4 ? 0.8 : 0, attack = spec.draw ? u.draw < m.held : true;
    applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ attack, dir: { x: to.x * back + side.x * 0.6, z: to.z * back + side.z * 0.6 } }) });
    return;
  }
  // 방패를 들었으면 화승총이 재어져 있는 동안 두 번에 한 번은 막고 다가가다가, 쏘고 나면 달려든다.
  if (w === 'blade' && spec.guard > 0.8 && !spec.ward && weaponOf(foe) === 'gun' && !armsOf(foe).mag && foe.ammo > 0 && Math.floor(foe.reloadAt * 20) % 2 === 0 && s.time >= foe.reloadAt - 0.15 && d > spec.reach + 0.3 && d < 16 && u.stamina > 25) { applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ block: true, aim: to, dir: { x: to.x + side.x * 0.3, z: to.z + side.z * 0.3 } }) }); return; }
  // 총알을 막는 방패를 들었으면 막은 채로 다가간다.
  if (spec.ward && armsOf(foe).range && d > spec.reach + 0.6 && d < 14 && u.stamina > 30 && !foe.filling) { applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ block: true, aim: to, dir: { x: to.x + side.x * 0.3, z: to.z + side.z * 0.3 } }) }); return; }
  // 투창은 다가오는 동안 겨누어 던지고, 큰칼은 상대가 막거나 비틀거릴 때, 그리고 가끔 힘을 모은다.
  if (spec.toss && !u.act && !block && spearsOf(u) > 0 && d > 4.5 && d < 20) { const best = lead(s, u.pos, EYE, foe, spec.toss.speed, 0.7), yaw = Math.atan2(best.dir.x, best.dir.z) + (random(rng) - 0.5) * 0.09; applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ attack: true, aiming: true, aim: { x: Math.sin(yaw), z: Math.cos(yaw) }, pitch: best.pitch, dir: { x: side.x * 0.6, z: side.z * 0.6 } }) }); return; }
  const keep = !spec.charge || !u.act || foe.blocking || foe.act?.kind === 'stagger' || Math.floor(u.act.at * 20) % 5 === 0;
  const close = d > spec.reach * 0.85, wait = s.time < m.until;
  if (!wait && u.combo && !u.act && random(rng) < 0.06) m.until = s.time + 0.35; // 가끔 숨을 고른다
  const go = close ? 1 : d < (w === 'spear' ? 2.6 : 1.2) ? -0.7 : 0;
  applyCommand(s, { type: 'heroInput', unitId: u.id, input: input({ attack: keep && !wait && !block && d < spec.reach + 0.5, block, aim, sprint: (d > 6 || (!!foe.filling && d > spec.reach + 0.5)) && u.stamina > 45, dir: { x: to.x * go + side.x * 0.35, z: to.z * go + side.z * 0.35 } }) });
}
export interface Result { winner: 0 | 1 | -1; seconds: number }
/** 한 판. 처음 거리는 10m이고 먼저 쓰러지면 진다. */
/** tier에 [왼쪽, 오른쪽]을 주면 서로 다른 차림으로 싸운다. */
export function duel(wa: Arm, wb: Arm, tier: Kit['tier'] | [Kit, Kit], seed: number, skills = false, armour = true, watch?: (s: GameState) => void): Result {
  const { s, a, b } = field(seed), ma = mind(), mb = mind(), rng = { rng: seed * 7919 };
  dress(a, wa, Array.isArray(tier) ? tier[0] : tier, armour); dress(b, wb, Array.isArray(tier) ? tier[1] : tier, armour);
  if (skills) for (const u of [a, b]) u.mastery.soldier = Math.max(500, u.mastery.soldier);
  step(s, TICK); a.hp = a.maxHp; b.hp = b.maxHp;
  // 싸우는 시간은 처음 피해가 난 때부터 센다.
  let first = -1;
  for (let i = 0; i < 60 / TICK; i++) {
    if (i % 2 === 0) { think(s, a, b, ma, rng, skills); think(s, b, a, mb, rng, skills); }
    step(s, TICK);
    watch?.(s);
    if (first < 0 && (a.hp < a.maxHp || b.hp < b.maxHp)) first = s.time;
    if (a.activity === 'down' || b.activity === 'down') return { winner: a.activity === 'down' ? 1 : 0, seconds: s.time - first };
  }
  return { winner: -1, seconds: 60 };
}
export function series(wa: Arm, wb: Arm, tier: Kit['tier'] | [Kit, Kit], n: number, skills = false): { win: number; mean: number; lo: number; hi: number } {
  const times: number[] = [];
  let win = 0;
  for (let i = 0; i < n; i++) {
    // 자리와 순서의 이득이 없게 번갈아 바꾼다.
    const swap = i % 2 === 1, r = swap ? duel(wb, wa, Array.isArray(tier) ? [tier[1], tier[0]] : tier, i + 1, skills) : duel(wa, wb, tier, i + 1, skills);
    win += r.winner === -1 ? 0.5 : (r.winner === 0) !== swap ? 1 : 0; times.push(r.seconds);
  }
  times.sort((x, y) => x - y);
  return { win: win / n, mean: times.reduce((x, y) => x + y, 0) / n, lo: times[Math.floor(n * 0.1)], hi: times[Math.floor(n * 0.9)] };
}
/** 이 단계에 나오는 무기. 4, 5단계의 총은 종류(StyleId)로 적는다. */
export const TIER_WEAPONS = (tier: Kit['tier']): Arm[] => ([...Object.keys(WEAPONS), 'rifle', 'pistol', 'shotgun', 'auto', 'machine', 'sniper'] as Arm[]).filter(w => `${w}${tier}` in ITEMS);
