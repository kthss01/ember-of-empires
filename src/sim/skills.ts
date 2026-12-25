import { BODY, ERAS, HERO } from './config';
import { buildNear, workOn } from './build';
import { cardSkill, cardSum, skillPower } from './cards';
import { aimOf, fillUp, glide, inArc, inLine, note, startFill, strike, TINY, type Strike, type SwingPose } from './combat';
import { hastenRefine } from './craft';
import { armsOf } from './arms';
import { SKILL_LEVEL, SKILLS, skillsFor, WEAPONS, type Stroke } from './items';
import { mayHurt } from './law';
import type { Lookup } from './lookup';
import { EYE, fire, launchLob, pickTarget } from './shots';
import { gap } from './shape';
import { perkOf } from './perks';
import { charmPower, damageOf, gatherRate, level, train, weaponOf } from './stats';
import type { Act, Building, Danger, GameState, SkillId, Unit, Vec2, WeaponKind } from './types';
import { clamp, dist, nearest } from './util';
import { nodeNear, nodeProblem, takeFrom } from './work';

// 스킬 하나는 '언제 움직이고, 무기가 언제 어디를 지나며, 무엇을 하는가'로 적는다.
/** 무기가 지나는 길. 맞는 범위와 화면의 자세(swingPose)가 모두 여기서 나온다. */
interface Path {
  /** arc는 옆으로 베고, thrust는 앞으로 뻗고, slam은 머리 위에서 내려찍는다. */
  shape: Stroke['shape'];
  /** arc가 시작하고 끝나는 각도 (라디안, +가 왼쪽) */
  from: number; to: number;
  /** 몸 가운데에서 잰 길이, 뻗은 무기의 두께 절반 */
  reach: number; half: number;
  /** hitAt에서 잰, 무기가 움직이기 시작하는 초와 지나가는 초. 내려찍기와 밀치기는 hitAt에 닿도록 먼저 움직인다. */
  start: number; time: number;
  /** 한꺼번에 미는 양옆 각도 */
  wide?: number;
  /** 좌우로 번갈아 잇달아 베는 횟수와 간격 */
  beats?: { count: number; every: number };
  /** 번갈아 돌지 않고 늘 같은 쪽으로 돈다. */
  same?: boolean;
}
interface Play {
  /** 나아가는 구간 (시작부터 센 초). 없으면 치켜드는 동안 나아간다. */
  move?: [number, number];
  path?: Path;
  /** hitAt부터 때리고 있는 초. 없으면 path가 끝날 때까지, path도 없으면 한 번에 끝난다. */
  active?: number;
  /** 예고할 자리: 몸에서 앞으로 잰 거리와 반지름, hitAt에서 잰 맞는 초 */
  warn?: { kind: Danger['kind']; spots: { d: number; radius: number; late?: number }[] };
  /** p0에서 p1까지(0~1) 나아간 만큼 한다. from은 이번 틱에 움직이기 전의 자리 */
  run(c: Ctx & { p0: number; p1: number; from: Vec2 }): void;
}
interface Ctx { state: GameState; L: Lookup; u: Unit; a: Act }

const ahead = (u: Unit, a: Act, d: number, angle = 0): Vec2 => { const s = Math.sin(angle), k = Math.cos(angle); return { x: u.pos.x + (a.dir.x * k + a.dir.z * s) * d, z: u.pos.z + (a.dir.z * k - a.dir.x * s) * d }; };
const siegeOf = (u: Unit): number => WEAPONS[weaponOf(u)].siege;
const hit = (c: Ctx, power: number, s: Omit<Strike, 'damage' | 'siege'> & { siege?: number }): boolean => strike(c.state, c.L, c.u, c.a, { siege: siegeOf(c.u), ...s, damage: damageOf(c.state, c.u) * (armsOf(c.u).heft ?? 1) * power * skillPower(c.u, c.a.skill!) });
/** 중심에서 반지름 radius 안 */
const round = (at: Vec2, radius: number): Pick<Strike, 'inside' | 'touches'> => ({ inside: (p, r) => dist(p, at) < radius + r, touches: b => gap(b, at) < radius });
/** 길을 p0에서 p1까지 지나는 동안 무기에 닿는 것 */
const blade = (c: Ctx & { from: Vec2 }, path: Path, p0: number, p1: number): Pick<Strike, 'inside' | 'touches'> => {
  const { u, a, from } = c, now = bladeAt(path, p1, 0), old = bladeAt(path, p0, 0), lo = path.wide ? -path.wide : Math.min(old.angle, now.angle), hi = path.wide ?? Math.max(old.angle, now.angle), n = Math.ceil((hi - lo) / 0.25);
  // 나아가며 찌르면 이번 틱에 몸이 지나온 자리도 무기가 훑은 것이다.
  const inside = path.shape === 'arc' || path.wide ? (p: Vec2, r: number) => inArc(u.pos, a.dir, lo, hi, now.length, p, r) : (p: Vec2, r: number) => inLine(from, a.dir, dist(from, u.pos) + now.length, path.half, p, r);
  const touches = (b: Building): boolean => { for (let i = 0; i <= n; i++) for (const k of [0.4, 0.7, 1]) if (gap(b, ahead(u, a, now.length * k, lo + ((hi - lo) * i) / Math.max(1, n))) < 0.25) return true; return false; };
  return { inside, touches };
};
const slowBy = (c: Ctx, power: number, seconds: number): Strike['onHit'] => (foe, got) => { if (got === 'hit' && foe.activity !== 'down') foe.slow = { until: c.state.time + seconds, power }; };
const friends = (c: Ctx, radius: number): Unit[] => c.L.units[c.u.civId].filter(x => x.activity !== 'down' && dist(x.pos, c.u.pos) < radius);
const homes = (c: Ctx, radius: number) => c.L.buildings[c.u.civId].filter(b => b.progress >= 1 && gap(b, c.u.pos) < radius);
const arc = (from: number, to: number, reach: number, time: number, more: Partial<Path> = {}): Path => ({ shape: 'arc', from, to, reach, half: 0, start: 0, time, ...more });
const thrust = (reach: number, half: number, time: number): Path => ({ shape: 'thrust', from: 0, to: 0, reach, half, start: 0, time });
const slam = (reach: number, time = 0.12): Path => ({ shape: 'slam', from: 0, to: 0, reach, half: 0, start: -time, time });
const shove = (reach: number, wide: number, time = 0.1): Path => ({ shape: 'thrust', from: 0, to: 0, reach, half: 0, start: -time, time, wide });
/** 몸을 돌려 한 바퀴 베는 길. 앞에서 시작해 왼쪽으로 돈다. */
const TURN = Math.PI * 2, REACH = Object.fromEntries((Object.keys(WEAPONS) as WeaponKind[]).map(w => [w, WEAPONS[w].reach])) as Record<WeaponKind, number>;
const every = (SKILLS.frenzy.total - SKILLS.frenzy.windup) / 4; // 몰아베기의 한 번과 다음 한 번 사이
/** 잇달아 때리는 스킬. 새로 때릴 때마다 맞은 기록을 비워 같은 적도 다시 맞는다. */
function flurry(c: Parameters<Play['run']>[0], powers: readonly number[], blow: (n: number) => Strike['blow']): void {
  const play = PLAYS[c.a.skill!], path = play.path!, whole = spanOf(play);
  for (let n = beatAt(path, c.p0 * whole); n <= beatAt(path, c.p1 * whole); n++) {
    const p0 = cutAt(path, c.p0 * whole, n), p1 = cutAt(path, c.p1 * whole, n);
    if (c.a.step !== n + 1 && p1 > 0) { c.a.step = n + 1; c.a.hit = []; }
    if (p1 > p0 && !hit(c, powers[n], { ...blade(c, turned(path, n), p0, p1), blow: blow(n) })) return;
  }
}
/** 세기가 다른 효과를 함께 쓸 때 더 센 쪽을 남긴다. */
const harden = (c: Ctx, power: number, seconds: number): void => { const t = c.u.tough, now = c.state.time; if (now >= t.until || t.power <= power) c.u.tough = { until: now + seconds, power }; };
const slowed = (c: Ctx) => (foe: Unit): boolean => c.state.time < foe.slow.until;
/** 한 번에 n번 나누어 쏜다. 처음은 hitAt, 끝은 active가 지난 때 */
const volleys = (c: Parameters<Play['run']>[0], n: number, shoot: () => void): void => { while (c.a.step < n && c.p1 >= c.a.step / (n - 1) - 1e-6) { shoot(); c.a.step++; } };

/** 던지거나 높이 쏠 자리. 겨누는 중에는 높이 들수록 멀리 간다. */
function lobSpot({ state, L, u, a }: Ctx, range: number): { to: Vec2; d: number } {
  const h = u.hero!, foe = h.aiming ? null : pickTarget(state, L, u, a.dir, range, 0.5), far = range + 2;
  const d = foe ? dist(foe.pos, u.pos) : h.aiming ? clamp(9 + h.pitch * range, 3, far) : 8;
  return { to: foe ? { ...foe.pos } : ahead(u, a, d), d };
}
/** 한꺼번에 세울 수 있는 건물 */
const sitesNear = (state: GameState, u: Unit): Building[] => state.buildings.filter(b => b.civId === u.civId && (b.progress < 1 || b.upgrade !== null) && gap(b, u.pos) < 8);

const PLAYS: Record<SkillId, Play> = {
  // 검과 방패
  dash: { move: [0.24, 0.44], path: thrust(1.7, 0.45, 0.2), run: c => { hit(c, 1.35, { ...sweep(c), blow: { stagger: 1.4, push: 2 } }); } },
  bash: { path: shove(1.6, 0.9), run: c => { hit(c, 0.6, { ...sweep(c), blow: { stagger: 4, push: 7, breaks: 2 } }); } },
  whirl: { path: arc(0, TURN, REACH.blade + 0.3, 0.32), run: c => { hit(c, 1.55, { ...sweep(c), blow: { stagger: 1.8, push: 3.5 } }); } },
  // 파고들어 베고 물러난다. 미는 힘은 1초에 7배씩 줄어 모두 합치면 1.8m다.
  reed: { move: [0.06, 0.24], path: arc(1.1, -1.1, REACH.blade, 0.16), run: c => { hit(c, 1.8, { ...sweep(c), each: foe => (foe.act?.kind === 'stagger' ? 1.4 : 1), blow: { stagger: 2, push: 1.5 } }); if (c.p1 >= 1) c.u.push = { x: 0 - c.a.dir.x * 1.8 * 7, z: 0 - c.a.dir.z * 1.8 * 7 }; } },
  wave: { move: [0.15, 0.95], path: arc(-1.2, 1.2, REACH.blade, 0.17, { start: 0.08, beats: { count: 3, every: 0.32 } }), run: c => flurry(c, [0.7, 0.7, 1.05], n => ({ stagger: n === 2 ? 2 : 0.8, push: 1.2 })) },
  // 창
  pierce: { move: [0.14, 0.38], path: thrust(REACH.spear + 0.6, 0.2, 0.14), run: c => { hit(c, 1.65, { ...sweep(c), blow: { stagger: 1.5, push: 2.5 } }); } },
  sweep: { path: arc(-1.5, 1.5, REACH.spear, 0.2), run: c => { hit(c, 0.9, { ...sweep(c), blow: { stagger: 1.6, push: 1 }, onHit: slowBy(c, 0.45, 3) }); } },
  leap: { move: [0.15, 0.55], path: slam(REACH.spear), warn: { kind: 'leap', spots: [{ d: 0, radius: 2.6 }] }, run: c => { hit(c, 1.5, { ...round(c.u.pos, 2.6), blow: { stagger: 4, push: 3 } }); } },
  thorns: { path: { ...thrust(REACH.spear, 0.2, 0.1), start: 0.04, beats: { count: 3, every: 0.2 } }, run: c => flurry(c, [0.45, 0.45, 0.45], n => ({ stagger: n === 2 ? 1.2 : 0.6, push: 0.6 })) },
  wheel: { path: arc(0, TURN, REACH.spear, 0.28, { beats: { count: 2, every: 0.3 }, same: true }), run: c => { harden(c, 0.3, Math.max(0.05, c.a.until - c.state.time)); flurry(c, [0.75, 0.75], () => ({ stagger: 1.2, push: 4.5 })); } },
  // 싸움도끼
  cleave: { path: arc(0, TURN, REACH.cleaver + 0.2, 0.28), run: c => { hit(c, 1.75, { ...sweep(c), blow: { stagger: 2, push: 6, breaks: 2.2 }, onHit: (foe, got) => { if (got === 'block') { const d = dist(foe.pos, c.u.pos) || 1; foe.push.x += ((foe.pos.x - c.u.pos.x) / d) * 4; foe.push.z += ((foe.pos.z - c.u.pos.z) / d) * 4; } } }); } },
  hook: { move: [0.1, 0.28], path: thrust(REACH.cleaver + 0.7, 0.4, 0.12), run: c => {
    if (c.a.hit.length) return;
    // 도끼날에 걸린 가장 가까운 하나만 끌어온다.
    const { inside } = sweep(c), foe = nearest(c.L.units.flatMap((list, i) => (i === c.u.civId ? [] : list)), c.u.pos, 9, x => x.activity !== 'down' && inside(x.pos, BODY.radius) && mayHurt(c.state, c.u.civId, x));
    if (!foe) return;
    // 마찰(초당 7)로 멈출 때까지 가는 거리에 맞추어 코앞까지 끌어온다.
    hit(c, 1.05, { inside: (p, r) => dist(p, foe.pos) < 0.01 && r > 0, blow: { stagger: 1.5, push: -clamp((dist(foe.pos, c.u.pos) - 1.3) * 7.5, 0, 30) }, onHit: slowBy(c, 0.3, 1) });
  } },
  frenzy: { move: [0.15, 1], path: arc(-1.2, 1.2, REACH.cleaver, every * 0.55, { start: every * 0.25, beats: { count: 4, every } }), run: c => flurry(c, [0.74, 0.74, 0.74, 1.15], n => ({ stagger: n === 3 ? 2 : 0.8, push: 1.2, breaks: 1.3 })) },
  stump: { path: slam(REACH.cleaver - 0.4), warn: { kind: 'leap', spots: [{ d: 1.8, radius: 1.2 }] }, run: c => { hit(c, 1.5, { ...round(ahead(c.u, c.a, 1.8), 1.2), each: foe => (slowed(c)(foe) ? 1.4 : 1), blow: { stagger: 2, push: 1.5, breaks: 2 } }); } },
  grit: { run: c => {
    const { state, u } = c, n = (u.maxHp - u.hp) * 0.25 * skillPower(u, 'grit');
    if (n >= 1) { u.hp += n; note(state, { at: u.pos, kind: 'heal', amount: Math.round(n), by: u.id, to: u.id }); }
    harden(c, 0.2, 4);
  } },
  // 큰메
  smash: { path: slam(REACH.maul), warn: { kind: 'leap', spots: [{ d: 2, radius: 1.6 }] }, run: c => { hit(c, 1.15, { ...round(ahead(c.u, c.a, 2), 1.6), siege: siegeOf(c.u) * 3, blow: { stagger: 3, push: 2, breaks: 99 } }); } },
  quake: { active: 0.35, path: slam(REACH.maul), warn: { kind: 'quake', spots: [2.2, 4.6, 7].map(d => ({ d, radius: 1.1 + d * 0.28, late: 0.35 * clamp((d + 0.6) / 7.5, 0, 1) })) }, run: c => { const near = 7.5 * c.p0 - 0.6, far = 0.8 + 7.5 * c.p1; hit(c, 1, { inside: (p, r) => dist(p, c.u.pos) + r > near && inArc(c.u.pos, c.a.dir, -0.42, 0.42, far, p, r), touches: b => gap(b, ahead(c.u, c.a, far * 0.7)) < far * 0.3, blow: { stagger: 3, push: 3, breaks: 1.5 } }); } },
  roar: { run: c => {
    c.u.tough = { until: c.state.time + 6, power: 0.35 };
    hit(c, 0, { inside: (p, r) => dist(p, c.u.pos) < 6 + r, blow: { stagger: 0.5, push: 1, sure: true }, onHit: slowBy(c, 0.3, 3) });
  } },
  bell: { path: arc(-1.6, 1.6, REACH.maul, 0.22), run: c => { hit(c, 1.05, { ...sweep(c), blow: { stagger: 2.4, push: 12, breaks: 1.8 } }); } },
  crater: { path: slam(REACH.maul), warn: { kind: 'quake', spots: [{ d: 0, radius: 4 }] }, run: c => { hit(c, 0.9, { ...round(c.u.pos, 4), blow: { stagger: 1.5, push: 1 }, onHit: slowBy(c, 0.45, 3) }); } },
  // 활
  fan: { run: c => { for (const turn of [-0.13, 0, 0.13]) fire(c.state, c.L, c.u, 0.85, { damage: 0.42, turn }); } },
  backstep: { move: [0, 0.3], run: c => { fire(c.state, c.L, c.u, 0.9, { damage: 0.7, slow: 0.4, stagger: 1 }); } },
  longshot: { run: c => { fire(c.state, c.L, c.u, 1, { damage: 1.25, speed: 1.6, pierce: true, stagger: 2.5 }); } },
  string: { active: 0.3, run: c => volleys(c, 3, () => { fire(c.state, c.L, c.u, 0.9, { damage: 0.28 * skillPower(c.u, 'string'), stagger: 0.4 }); }) },
  emberfall: { run: c => {
    const { state, u, a } = c, { to, d } = lobSpot(c, 22), power = damageOf(state, u) * skillPower(u, 'emberfall');
    launchLob(state, { x: u.pos.x + a.dir.x * 0.5, z: u.pos.z + a.dir.z * 0.5 }, EYE, to, 0.5 + d * 0.03, { civId: u.civId, by: u.id, damage: power * 0.36, kind: 'arrow', splash: 2.6, stagger: 1.5, fire: power * 0.08 });
  } },
  // 총
  steady: { run: c => { c.u.focus = { until: c.state.time + 8, power: 0.4 }; } },
  butt: { path: shove(1.6, 0.9), run: c => { hit(c, 0.3, { ...sweep(c), siege: 0, blow: { stagger: 3.6, push: 10, breaks: 2 } }); } },
  volley: { run: c => { const { u, state } = c, mag = armsOf(u).mag; u.reloadAt = state.time; if (mag && startFill(state, u) === null) for (let i = 0; i < 20 && u.filling; i++) fillUp(state, u); } },
  nail: { run: c => { c.u.ammo--; fire(c.state, c.L, c.u, 1, { damage: 0.62 * skillPower(c.u, 'nail'), slow: 0.3, stagger: 1 }); } },
  scatter: { run: c => { c.u.ammo--; for (const turn of [-0.16, -0.08, 0, 0.08, 0.16]) fire(c.state, c.L, c.u, 1, { damage: 0.21 * skillPower(c.u, 'scatter'), turn, left: 9, stagger: 0.5 }); } },
  // 채집가
  seed: { run: c => {
    const { state, u } = c, node = nodeNear(state, u);
    if (!node) return;
    const n = takeFrom(state, u, node, gatherRate(state, u, node.kind) * 4 * skillPower(u, 'seed'));
    if (n <= 0) return;
    node.amount += n / 2; u.workedAt = state.time;
    note(state, { at: node.pos, kind: 'gain', amount: Math.round(n), by: u.id, to: u.id, good: node.kind });
  } },
  float: { run: c => {
    const { state, u } = c, load = u.carry;
    if (!load) return;
    const n = load.amount * skillPower(u, 'float');
    state.civs[u.civId].stock[load.kind] += n; u.carry = null;
    note(state, { at: u.pos, kind: 'gain', amount: Math.round(n), by: u.id, to: u.id, good: load.kind });
  } },
  heavy: { run: c => {
    const { state, u } = c, node = nodeNear(state, u);
    if (!node || nodeProblem(state, u, node) || (u.carry && u.carry.kind !== node.kind)) return;
    const n = takeFrom(state, u, node, gatherRate(state, u, node.kind) * 5);
    if (n <= 0) return;
    u.workedAt = state.time;
    note(state, { at: node.pos, kind: 'gain', amount: Math.round(n), by: u.id, to: u.id, good: node.kind });
  } },
  wind: { run: c => { c.u.haste = { until: c.state.time + 6, power: 0.4 }; } },
  harvest: { run: c => {
    const { state, u } = c;
    for (const n of state.nodes) {
      if (n.amount <= 0 || dist(n.pos, u.pos) > 7 || nodeProblem(state, u, n)) continue;
      const got = takeFrom(state, u, n, gatherRate(state, u, n.kind) * 2.5, true);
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
  raise: { run: c => {
    const n = Math.round(6 * skillPower(c.u, 'raise')), sites = sitesNear(c.state, c.u);
    for (const b of sites) for (let i = 0; i < n; i++) workOn(c.state, c.u, b, 0.5);
    if (sites.length) c.u.workedAt = c.state.time;
  } },
  stakes: { warn: { kind: 'quake', spots: [{ d: 0, radius: 4 }] }, run: c => { hit(c, 0.7, { ...round(c.u.pos, 4), blow: { stagger: 1.5, push: 2 }, onHit: slowBy(c, 0.5, 4) }); } },
  // 장인
  smoke: { run: c => {
    hit(c, 0, { inside: (p, r) => dist(p, c.u.pos) < 5 + r, blow: { stagger: 0, push: 0, sure: true }, onHit: slowBy(c, 0.45, 3 * skillPower(c.u, 'smoke')) });
    c.u.haste = { until: c.state.time + 3 * skillPower(c.u, 'smoke'), power: 0.25 };
  } },
  bellows: { run: c => {
    for (const b of homes(c, 14)) if (b.type === 'workshop' && b.queue.length) hastenRefine(c.state, b, 14 * skillPower(c.u, 'bellows'));
    for (const x of friends(c, 14)) if (x.hero && x !== c.u) x.stamina = Math.min(HERO.stamina, x.stamina + 40);
  } },
  flask: { run: c => {
    const { state, u } = c, { to, d } = lobSpot(c, 14);
    launchLob(state, u.pos, EYE, to, 0.45 + d * 0.035, { civId: u.civId, by: u.id, damage: (4 + level(u) * 0.8) * ERAS[state.civs[u.civId].era].hallShot, kind: 'flask', splash: 2.4 });
  } },
  quick: { run: c => {
    const b = homes(c, HERO.near + 2).find(x => x.type === 'workshop' && x.queue.length);
    if (b) hastenRefine(c.state, b, 20);
  } },
  whet: { run: c => { for (const x of friends(c, 10)) if (x === c.u || x.kind !== 'hero') x.sharpUntil = c.state.time + 20; } },
};

// ---------- 무기가 지나는 길 ----------

/** 번갈아 베는 스킬은 홀수 번째에 거꾸로 지난다. */
const turned = (path: Path, beat: number): Path => (beat % 2 && !path.same ? { ...path, from: path.to, to: path.from } : path);
/** hitAt에서 t초 지난 때가 몇 번째 베기인가 */
const beatAt = (path: Path, t: number): number => (path.beats ? clamp(Math.floor(t / path.beats.every + 1e-6), 0, path.beats.count - 1) : 0);
/** beat번째 베기가 길을 지난 만큼 0~1 */
const cutAt = (path: Path, t: number, beat = 0): number => clamp((t - path.start - beat * (path.beats?.every ?? 0)) / path.time, 0, 1);
/** hitAt부터 때리고 있는 초 */
const spanOf = (play: Play): number => play.active ?? (play.path ? Math.max(0, play.path.start + play.path.time + ((play.path.beats?.count ?? 1) - 1) * (play.path.beats?.every ?? 0)) : 0);
function bladeAt(path: Path, p: number, beat: number): { angle: number; length: number } {
  const { from, to } = turned(path, beat);
  return { angle: from + (to - from) * p, length: path.shape === 'arc' ? path.reach : path.shape === 'thrust' ? path.reach * (0.35 + 0.65 * p) : path.reach * p * p };
}
/** 이번 틱에 무기가 훑은 자리 */
function sweep(c: Ctx & { p0: number; p1: number; from: Vec2 }): Pick<Strike, 'inside' | 'touches'> {
  const play = PLAYS[c.a.skill!], path = play.path!, whole = spanOf(play);
  return blade(c, path, cutAt(path, c.p0 * whole), whole ? cutAt(path, c.p1 * whole) : 1);
}
/** combat.ts의 swingPose가 스킬일 때 돌려주는 값. 무기로 때리지 않는 스킬이면 null */
export function skillPose(a: Act, time: number): SwingPose | null {
  const path = a.skill && PLAYS[a.skill].path;
  if (!path) return null;
  const t = time - a.hitAt, beat = beatAt(path, t), begin = path.start + beat * (path.beats?.every ?? 0), end = begin + path.time, cut = cutAt(path, t, beat), part = (from: number, to: number) => clamp((t - from) / Math.max(1e-6, to - from), 0, 1);
  const phase = t < begin ? 'windup' : t < end ? 'active' : 'recover', last = !path.beats || beat === path.beats.count - 1;
  const p = phase === 'windup' ? part(beat ? begin - path.start : a.at - a.hitAt, begin) : phase === 'active' ? cut : part(end, last ? a.until - a.hitAt : begin - path.start + path.beats!.every);
  return { shape: path.shape, phase, p, cut, ...bladeAt(path, cut, beat), ...(path.wide && { wide: path.wide }), ...(path.beats && { beat }) };
}

/** 지금 이 칸의 스킬. 직업과 든 무기, 골라 둔 스킬 카드에 따라 바뀐다. */
export const skillAt = (u: Unit, slot: number): SkillId | undefined => cardSkill(u, slot) ?? skillsFor(u.job, weaponOf(u))[slot];
/** 스킬을 쓸 수 없는 이유. 화면의 스킬 칸도 이것을 쓴다. */
export function skillProblem(state: GameState, u: Unit, slot: number): string | null {
  const id = skillAt(u, slot);
  if (!id) return '없는 스킬입니다';
  if (u.job === 'soldier' && u.kind === 'hero' && !u.gear.weapon) return '무기를 들어야 쓸 수 있습니다';
  if (level(u) < SKILL_LEVEL[slot]) return `숙련 ${SKILL_LEVEL[slot]}단계부터 쓸 수 있습니다`;
  const wait = (u.ready[id] ?? 0) - state.time;
  if (wait > 0) return `${Math.ceil(wait)}초 뒤에 쓸 수 있습니다`;
  if (u.stamina < skillStamina(u, id)) return '기력이 모자랍니다';
  if ((id === 'volley' || id === 'nail' || id === 'scatter') && u.ammo <= 0) return '총알이 없습니다';
  if (id === 'float' && !u.carry) return '들고 있는 것이 없습니다';
  if (id === 'raise' && !sitesNear(state, u).length) return '짓고 있는 건물 가까이에서 쓸 수 있습니다';
  if (id === 'bellows' && !state.buildings.some(b => b.civId === u.civId && b.type === 'workshop' && b.queue.length && gap(b, u.pos) < 14)) return '가공 중인 벼림터 가까이에서 쓸 수 있습니다';
  if (id === 'heavy' || id === 'seed') { const n = nodeNear(state, u); return !n ? '가까이에 캘 것이 없습니다' : nodeProblem(state, u, n); }
  if (id === 'quick' && !state.buildings.some(b => b.civId === u.civId && b.type === 'workshop' && b.queue.length && gap(b, u.pos) < HERO.near + 2)) return '가공 중인 벼림터 가까이에서 쓸 수 있습니다';
  if (id === 'hammering' && !state.buildings.some(b => b.civId === u.civId && (b.progress < 1 || b.upgrade !== null || b.hp < b.maxHp) && gap(b, u.pos) < 2.4)) return '짓거나 고칠 건물 가까이에서 쓸 수 있습니다';
  return null;
}
/** 드는 기력. 무기에 가뿐함이 붙으면 덜 든다. */
export const skillStamina = (u: Unit, id: SkillId): number => SKILLS[id].stamina * (1 - perkOf(u.gear.weapon, 'light'));
/** 다시 쓰는 데 걸리는 초. 별새 깃과 카드가 줄인다. */
export const skillWait = (u: Unit, id: SkillId): number => SKILLS[id].cooldown * (1 - 0.12 * charmPower(u, 'feather')) * (1 - cardSum(u, 'wait'));

/** 멀리 겨누는 스킬 */
const FAR = new Set<SkillId>(['fan', 'backstep', 'longshot', 'string', 'emberfall', 'nail']);
export function useSkill(state: GameState, L: Lookup, u: Unit, slot: number): string | null {
  const problem = skillProblem(state, u, slot);
  if (problem) return problem;
  const id = skillAt(u, slot)!, spec = SKILLS[id], dir = aimOf(state, L, u, FAR.has(id) ? 24 : 8);
  u.stamina -= skillStamina(u, id); u.ready[id] = state.time + skillWait(u, id);
  u.blocking = false; u.draw = 0; u.queued = null; u.combo = 0; u.facing = Math.atan2(dir.x, dir.z);
  const a: Act = { kind: 'skill', skill: id, step: 0, at: state.time, hitAt: state.time + spec.windup, until: state.time + spec.total, dir, done: false, hit: [], swept: 0, went: 0 };
  u.act = a;
  if (u.job === 'soldier') { u.foughtAt = state.time; train(u, 'soldier', 1); }
  if (id === 'butt') a.club = true;
  const mark = PLAYS[id].warn;
  if (mark) for (const s of mark.spots) state.dangers.push({ id: state.nextId++, by: u.id, civId: u.civId, at: ahead(u, a, s.d + Math.max(0, spec.move ?? 0)), radius: s.radius, from: state.time, until: a.hitAt + (s.late ?? 0), kind: mark.kind });
  return null;
}
export function stepSkill(state: GameState, L: Lookup, u: Unit, a: Act): void {
  const id = a.skill!, play = PLAYS[id], spec = SKILLS[id], from = { x: u.pos.x, z: u.pos.z };
  if (spec.move) {
    const [m0, m1] = play.move ?? [0, spec.windup], went = clamp((state.time - a.at - m0) / (m1 - m0), 0, 1), d = spec.move * (went - (a.went ?? 0));
    // 앞에 적이 있으면 그 앞에서 멈춘다. 내달려베기는 지나가며 벤다.
    if (d && (d < 0 || id === 'dash' || id === 'leap' || !pickTarget(state, L, u, a.dir, 1.2, 0.8))) glide(L, u, a.dir.x * d, a.dir.z * d);
    a.went = went;
  }
  // 벽이나 적에 막혀 덜 나아가면 예고한 자리도 실제로 떨어질 자리로 옮긴다.
  if (play.warn && state.time < a.hitAt + TINY) {
    const mine = state.dangers.filter(d => d.by === u.id && d.kind === play.warn!.kind && d.from === a.at);
    play.warn.spots.forEach((s, i) => { if (mine[i]) mine[i].at = ahead(u, a, s.d + Math.max(0, spec.move ?? 0) * (1 - (a.went ?? 0))); });
  }
  if (a.done || state.time < a.hitAt - TINY) return;
  const whole = spanOf(play), p0 = a.swept ?? 0, p1 = whole ? clamp((state.time - a.hitAt) / whole, 0, 1) : 1;
  play.run({ state, L, u, a, p0, p1, from });
  a.swept = p1;
  if (p1 >= 1) a.done = true;
}
