import { ERAS, HERO } from './config';
import { buildNear, workOn } from './build';
import { aimOf, glide, inArc, inLine, note, strike, type Strike } from './combat';
import { RECIPES } from './goods';
import { SKILL_LEVEL, SKILLS, skillsFor, WEAPONS } from './items';
import type { Lookup } from './lookup';
import { EYE, fire, launchLob, pickTarget } from './shots';
import { gap } from './shape';
import { carryMax, damageOf, gatherRate, level, train, weaponOf } from './stats';
import type { Act, Danger, GameState, SkillId, Unit, Vec2 } from './types';
import { clamp, dist } from './util';
import { nodeNear, nodeProblem } from './work';

// 스킬 하나는 '언제 움직이고, 언제부터 얼마 동안 때리며, 무엇을 하는가'로 적는다.
interface Play {
  /** 나아가는 구간 (시작부터 센 초). 없으면 치켜드는 동안 나아간다. */
  move?: [number, number];
  /** hitAt부터 때리고 있는 초. 없으면 한 번에 끝난다. */
  active?: number;
  /** 시작할 때 (예고, 바로 쓰는 효과) */
  begin?(c: Ctx): void;
  /** p0에서 p1까지(0~1) 나아간 만큼 한다. from은 이번 틱에 움직이기 전의 자리 */
  run(c: Ctx & { p0: number; p1: number; from: Vec2 }): void;
}
interface Ctx { state: GameState; L: Lookup; u: Unit; a: Act }

const ahead = (u: Unit, a: Act, d: number): Vec2 => ({ x: u.pos.x + a.dir.x * d, z: u.pos.z + a.dir.z * d });
const warn = (c: Ctx, at: Vec2, radius: number, kind: Danger['kind']): void => { c.state.dangers.push({ id: c.state.nextId++, by: c.u.id, civId: c.u.civId, at, radius, from: c.state.time, until: c.a.hitAt, kind }); };
const siegeOf = (u: Unit): number => WEAPONS[weaponOf(u)].siege;
const hit = (c: Ctx, power: number, s: Omit<Strike, 'damage' | 'siege'> & { siege?: number }): boolean => strike(c.state, c.L, c.u, c.a, { siege: siegeOf(c.u), ...s, damage: damageOf(c.state, c.u) * power });
/** 중심에서 반지름 radius 안 */
const round = (at: Vec2, radius: number): Pick<Strike, 'inside' | 'touches'> => ({ inside: (p, r) => dist(p, at) < radius + r, touches: b => gap(b, at) < radius });
/** 정면에서 양옆으로 half 라디안, 길이 reach */
const cone = (c: Ctx, half: number, reach: number): Pick<Strike, 'inside' | 'touches'> => ({ inside: (p, r) => inArc(c.u.pos, c.a.dir, -half, half, reach, p, r), touches: b => gap(b, ahead(c.u, c.a, reach * 0.5)) < reach * 0.5 });
const slowBy = (c: Ctx, power: number, seconds: number): Strike['onHit'] => (foe, got) => { if (got === 'hit' && foe.activity !== 'down') foe.slow = { until: c.state.time + seconds, power }; };
const friends = (c: Ctx, radius: number): Unit[] => c.L.units[c.u.civId].filter(x => x.activity !== 'down' && dist(x.pos, c.u.pos) < radius);
const homes = (c: Ctx, radius: number) => c.L.buildings[c.u.civId].filter(b => b.progress >= 1 && gap(b, c.u.pos) < radius);
const again = 0.23; // 몰아베기의 한 번과 다음 한 번 사이

const PLAYS: Record<SkillId, Play> = {
  // 검과 방패
  dash: { move: [0.18, 0.4], active: 0.18, run: c => { const from = c.from, d = dist(from, c.u.pos); hit(c, 1.5, { inside: (p, r) => inLine(from, c.a.dir, d + 0.9, 0.55, p, r), touches: b => gap(b, c.u.pos) < 1, blow: { stagger: 1.4, push: 2 } }); } },
  bash: { run: c => { hit(c, 0.8, { ...cone(c, 0.9, 2.1), blow: { stagger: 4, push: 7, breaks: 2 } }); } },
  whirl: { active: 0.25, run: c => { const w = WEAPONS.blade.reach + 0.5, lo = -Math.PI + c.p0 * Math.PI * 2, hi = -Math.PI + c.p1 * Math.PI * 2; hit(c, 1.9, { inside: (p, r) => inArc(c.u.pos, c.a.dir, lo, hi, w, p, r), touches: b => c.p1 >= 1 && gap(b, c.u.pos) < w, blow: { stagger: 1.8, push: 3.5 } }); } },
  // 창
  pierce: { move: [0.16, 0.34], active: 0.12, run: c => { const len = 5 * (0.4 + 0.6 * c.p1); hit(c, 1.85, { inside: (p, r) => inLine(c.u.pos, c.a.dir, len, 0.2, p, r), touches: b => gap(b, ahead(c.u, c.a, len)) < 0.5, blow: { stagger: 1.5, push: 2.5 } }); } },
  sweep: { active: 0.16, run: c => { const lo = -1.5 + 3 * c.p0, hi = -1.5 + 3 * c.p1; hit(c, 1.1, { inside: (p, r) => inArc(c.u.pos, c.a.dir, lo, hi, WEAPONS.spear.reach, p, r), blow: { stagger: 1.6, push: 1 }, onHit: slowBy(c, 0.45, 3) }); } },
  leap: { move: [0.15, 0.55], begin: c => warn(c, ahead(c.u, c.a, SKILLS.leap.move!), 2.6, 'leap'), run: c => { hit(c, 1.7, { ...round(c.u.pos, 2.6), blow: { stagger: 4, push: 3 } }); } },
  // 싸움도끼
  cleave: { active: 0.2, run: c => { const lo = -Math.PI + c.p0 * Math.PI * 2, hi = -Math.PI + c.p1 * Math.PI * 2, w = WEAPONS.cleaver.reach + 0.3; hit(c, 1.9, { inside: (p, r) => inArc(c.u.pos, c.a.dir, lo, hi, w, p, r), touches: b => c.p1 >= 1 && gap(b, c.u.pos) < w, blow: { stagger: 2, push: 6, breaks: 2.2 }, onHit: (foe, got) => { if (got === 'block') { const d = dist(foe.pos, c.u.pos) || 1; foe.push.x += ((foe.pos.x - c.u.pos.x) / d) * 4; foe.push.z += ((foe.pos.z - c.u.pos.z) / d) * 4; } } }); } },
  hook: { active: 0.12, run: c => {
    if (c.a.hit.length) return;
    const foe = pickTarget(c.state, c.L, c.u, c.a.dir, 5 * (0.4 + 0.6 * c.p1), 0.45);
    if (!foe) return;
    // 마찰(초당 7)로 멈출 때까지 가는 거리에 맞추어 코앞까지 끌어온다.
    hit(c, 1.1, { inside: (p, r) => dist(p, foe.pos) < 0.01 && r > 0, blow: { stagger: 1.5, push: -clamp((dist(foe.pos, c.u.pos) - 1.3) * 7.5, 0, 30) }, onHit: slowBy(c, 0.3, 1) });
  } },
  frenzy: { move: [0.15, 0.95], active: again * 3 + 0.01, run: c => {
    // 네 번의 베기. 새로 벨 때마다 맞은 기록을 비워 같은 적도 다시 맞는다.
    const n = Math.min(4, Math.floor((c.p1 * (again * 3 + 0.01)) / again + 1e-6) + 1);
    if (n <= c.a.step) return;
    c.a.step = n; c.a.hit = [];
    hit(c, n === 4 ? 1.3 : 0.85, { ...cone(c, 1.2, WEAPONS.cleaver.reach), blow: { stagger: n === 4 ? 2 : 0.8, push: 1.2, breaks: 1.3 } });
  } },
  // 큰메
  smash: { begin: c => warn(c, ahead(c.u, c.a, 2 + SKILLS.smash.move!), 1.6, 'leap'), run: c => { hit(c, 1.5, { ...round(ahead(c.u, c.a, 2), 1.6), siege: siegeOf(c.u) * 3, blow: { stagger: 3, push: 2, breaks: 99 } }); } },
  quake: { active: 0.35, begin: c => { for (const d of [2.5, 5, 7.3]) warn(c, ahead(c.u, c.a, d), 0.8 + d * 0.28, 'quake'); }, run: c => { const near = 7.5 * c.p0 - 0.6, far = 0.8 + 7.5 * c.p1; hit(c, 1.3, { inside: (p, r) => dist(p, c.u.pos) + r > near && inArc(c.u.pos, c.a.dir, -0.5, 0.5, far, p, r), touches: b => gap(b, ahead(c.u, c.a, far * 0.7)) < far * 0.3, blow: { stagger: 3, push: 3, breaks: 1.5 } }); } },
  roar: { run: c => {
    c.u.tough = { until: c.state.time + 6, power: 0.35 };
    hit(c, 0, { inside: (p, r) => dist(p, c.u.pos) < 6 + r, blow: { stagger: 0.5, push: 1, sure: true }, onHit: slowBy(c, 0.3, 3) });
  } },
  // 활
  fan: { run: c => { for (const turn of [-0.13, 0, 0.13]) fire(c.state, c.L, c.u, 0.85, { damage: 0.5, turn }); } },
  backstep: { move: [0, 0.3], run: c => { fire(c.state, c.L, c.u, 0.9, { damage: 0.85, slow: 0.4, stagger: 1 }); } },
  longshot: { run: c => { fire(c.state, c.L, c.u, 1, { damage: 1.5, speed: 1.6, pierce: true, stagger: 2.5 }); } },
  // 총
  steady: { run: c => { c.u.focus = { until: c.state.time + 8, power: 0.4 }; } },
  butt: { run: c => { hit(c, 0.3, { ...cone(c, 0.9, 2), siege: 0, blow: { stagger: 3.6, push: 10, breaks: 2 } }); } },
  volley: { run: c => { c.u.reloadAt = c.state.time; } },
  // 채집가
  heavy: { run: c => {
    const { state, u } = c, node = nodeNear(state, u);
    if (!node || nodeProblem(state, u, node) || (u.carry && u.carry.kind !== node.kind)) return;
    const have = u.carry?.amount ?? 0, n = Math.min(node.amount, gatherRate(state, u, node.kind) * 5, carryMax(state, u) - have);
    if (n <= 0) return;
    node.amount -= n; u.carry = { kind: node.kind, amount: have + n }; u.workedAt = state.time;
    state.civs[u.civId].deeds.mined += n; train(u, 'gatherer', n * 0.22);
    note(state, { at: node.pos, kind: 'gain', amount: Math.round(n), by: u.id, to: u.id, good: node.kind });
  } },
  wind: { run: c => { c.u.haste = { until: c.state.time + 6, power: 0.4 }; } },
  harvest: { run: c => {
    const { state, u } = c, civ = state.civs[u.civId];
    for (const n of state.nodes) {
      if (n.amount <= 0 || dist(n.pos, u.pos) > 7 || nodeProblem(state, u, n)) continue;
      const got = Math.min(n.amount, gatherRate(state, u, n.kind) * 2.5);
      n.amount -= got; civ.stock[n.kind] += got; civ.deeds.mined += got; train(u, 'gatherer', got * 0.15);
      note(state, { at: n.pos, kind: 'gain', amount: Math.round(got), by: u.id, to: u.id, good: n.kind });
    }
  } },
  // 건축가
  hammering: { run: c => {
    const b = buildNear(c.L, c.u);
    // 자재를 나르고 짓기를 되풀이해, 자재만 있으면 단계가 바뀌어도 이어서 올라간다.
    if (b) { for (let i = 0; i < 6; i++) workOn(c.state, c.u, b, 1); c.u.workedAt = c.state.time; }
  } },
  mend: { run: c => { for (const b of homes(c, 10)) if (b.hp < b.maxHp) { const n = Math.min(b.maxHp - b.hp, b.maxHp * 0.2); b.hp += n; train(c.u, 'builder', 2); note(c.state, { at: b.pos, kind: 'heal', amount: Math.round(n), by: c.u.id, to: b.id }); } } },
  brace: { run: c => { for (const b of homes(c, 12)) b.braceUntil = c.state.time + 12; } },
  // 장인
  flask: { run: c => {
    const { state, L, u, a } = c, h = u.hero!, foe = h.aiming ? null : pickTarget(state, L, u, a.dir, 14, 0.5);
    // 겨누는 중에는 높이 들수록 멀리 던진다.
    const d = foe ? dist(foe.pos, u.pos) : h.aiming ? clamp(9 + h.pitch * 14, 3, 16) : 8, to = foe ? { ...foe.pos } : ahead(u, a, d);
    launchLob(state, u.pos, EYE, to, 0.45 + d * 0.035, { civId: u.civId, by: u.id, damage: (4 + level(u) * 0.8) * ERAS[state.civs[u.civId].era].hallShot, kind: 'flask', splash: 2.4 });
  } },
  quick: { run: c => {
    const b = homes(c, HERO.near + 2).find(x => x.type === 'workshop' && x.queue.length), stock = c.state.civs[c.u.civId].stock;
    let time = 20;
    while (b?.queue.length && time > 0) {
      const q = b.queue[0];
      if (q.wait > time) { q.wait -= time; break; }
      time -= Math.max(0.01, q.wait); stock[q.good]++; c.state.civs[c.u.civId].deeds.refined++; train(c.u, 'crafter', 1);
      if (--q.left <= 0) b.queue.shift(); else q.wait = RECIPES[q.good].seconds;
    }
  } },
  whet: { run: c => { for (const x of friends(c, 10)) if (x === c.u || x.kind !== 'hero') x.sharpUntil = c.state.time + 20; } },
};

/** 지금 이 칸의 스킬. 직업과 든 무기에 따라 바뀐다. */
export const skillAt = (u: Unit, slot: number): SkillId | undefined => skillsFor(u.job, weaponOf(u))[slot];
/** 스킬을 쓸 수 없는 이유. 화면의 스킬 칸도 이것을 쓴다. */
export function skillProblem(state: GameState, u: Unit, slot: number): string | null {
  const id = skillAt(u, slot);
  if (!id) return '없는 스킬입니다';
  if (u.job === 'soldier' && u.kind === 'hero' && !u.gear.weapon) return '무기를 들어야 쓸 수 있습니다';
  if (level(u) < SKILL_LEVEL[slot]) return `숙련 ${SKILL_LEVEL[slot]}단계부터 쓸 수 있습니다`;
  const wait = (u.ready[id] ?? 0) - state.time;
  if (wait > 0) return `${Math.ceil(wait)}초 뒤에 쓸 수 있습니다`;
  if (u.stamina < SKILLS[id].stamina) return '기력이 모자랍니다';
  if (id === 'volley' && u.ammo <= 0) return '총알이 없습니다';
  if (id === 'heavy') { const n = nodeNear(state, u); return !n ? '가까이에 캘 것이 없습니다' : nodeProblem(state, u, n); }
  if (id === 'quick' && !state.buildings.some(b => b.civId === u.civId && b.type === 'workshop' && b.queue.length && gap(b, u.pos) < HERO.near + 2)) return '가공 중인 벼림터 가까이에서 쓸 수 있습니다';
  if (id === 'hammering' && !state.buildings.some(b => b.civId === u.civId && (b.progress < 1 || b.upgrade !== null || b.hp < b.maxHp) && gap(b, u.pos) < 2.4)) return '짓거나 고칠 건물 가까이에서 쓸 수 있습니다';
  return null;
}
/** 다시 쓰는 데 걸리는 초. 별새 깃을 달면 짧아진다. */
export const skillWait = (u: Unit, id: SkillId): number => SKILLS[id].cooldown * (u.gear.charm?.item === 'feather' ? 0.88 : 1);

export function useSkill(state: GameState, L: Lookup, u: Unit, slot: number): string | null {
  const problem = skillProblem(state, u, slot);
  if (problem) return problem;
  const id = skillAt(u, slot)!, spec = SKILLS[id], dir = aimOf(state, L, u, id === 'fan' || id === 'backstep' || id === 'longshot' ? 24 : 8);
  u.stamina -= spec.stamina; u.ready[id] = state.time + skillWait(u, id);
  u.blocking = false; u.draw = 0; u.queued = null; u.combo = 0; u.facing = Math.atan2(dir.x, dir.z);
  const a: Act = { kind: 'skill', skill: id, step: 0, at: state.time, hitAt: state.time + spec.windup, until: state.time + spec.total, dir, done: false, hit: [], swept: 0, went: 0 };
  u.act = a;
  if (u.job === 'soldier') { u.foughtAt = state.time; train(u, 'soldier', 1); }
  PLAYS[id].begin?.({ state, L, u, a });
  return null;
}
export function stepSkill(state: GameState, L: Lookup, u: Unit, a: Act): void {
  const id = a.skill!, play = PLAYS[id], spec = SKILLS[id], from = { x: u.pos.x, z: u.pos.z };
  if (spec.move) {
    const [m0, m1] = play.move ?? [0, spec.windup], went = clamp((state.time - a.at - m0) / (m1 - m0), 0, 1), d = spec.move * (went - (a.went ?? 0));
    // 앞에 적이 있으면 그 앞에서 멈춘다. 돌진베기는 지나가며 벤다.
    if (d && (d < 0 || id === 'dash' || id === 'leap' || !pickTarget(state, L, u, a.dir, 1.2, 0.8))) glide(L, u, a.dir.x * d, a.dir.z * d);
    a.went = went;
  }
  if (a.done || state.time < a.hitAt) return;
  const p0 = a.swept ?? 0, p1 = play.active ? clamp((state.time - a.hitAt) / play.active, 0, 1) : 1;
  play.run({ state, L, u, a, p0, p1, from });
  a.swept = p1;
  if (p1 >= 1) a.done = true;
}
