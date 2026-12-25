import { describe, expect, it } from 'vitest';
import { stagger, swingPose } from '../src/sim/combat';
import { BODY, TICK } from '../src/sim/config';
import { SKILLS, skillsFor, WEAPONS } from '../src/sim/items';
import { applyCommand, step } from '../src/sim/step';
import type { SkillId, Unit, Vec2, WeaponKind } from '../src/sim/types';
import { makeUnit } from '../src/sim/world';
import { CARDS } from '../src/sim/card-list';
import type { CardSkill } from '../src/sim/types';
import { dress, field } from './combat-duel';
import { done, input } from './helpers';

// 화면이 읽는 자세(swingPose)만 보고 '언제 어디에 닿는가'를 따로 계산해, 규칙이 실제로 맞힌 것과 견준다.

type Move = { weapon: WeaponKind; step?: number; skill?: SkillId };
const MELEE: WeaponKind[] = ['blade', 'spear', 'cleaver', 'maul'];
const swings: Move[] = MELEE.flatMap(weapon => WEAPONS[weapon].strokes.map((_, step) => ({ weapon, step })));
/** 칼날이 직접 때리는 스킬 */
const cuts: Move[] = ([['blade', ['dash', 'bash', 'whirl']], ['spear', ['pierce', 'sweep']], ['cleaver', ['cleave', 'frenzy']], ['gun', ['butt']], ['blade', ['reed', 'wave']], ['spear', ['thorns', 'wheel']], ['maul', ['bell']]] as [WeaponKind, SkillId[]][]).flatMap(([weapon, ids]) => ids.map(skill => ({ weapon, skill })));
/** 이 스킬을 쓰는 자리. 카드로 얻는 스킬이면 먼저 꽂는다. */
const slotOf = (u: Unit, weapon: WeaponKind, skill: SkillId): number => { const c = CARDS[skill as CardSkill]; if (!c) return skillsFor('soldier', weapon).indexOf(skill); u.cards!.own[skill as CardSkill] = 1; u.cards!.skills = [skill as CardSkill]; return c.slot!; };
const nameOf = (m: Move) => (m.skill ? SKILLS[m.skill].name : `${WEAPONS[m.weapon].name} ${m.step! + 1}번째`);

/** (0,0)에서 +z를 보고 한 번 한다. 맞아도 꿈쩍 않는 과녁을 spots에 세운다. */
function perform(m: Move, spots: Vec2[]) {
  const { s, a, b } = field(3);
  dress(a, m.weapon, m.weapon === 'gun' ? 3 : 1); a.mastery.soldier = 700; a.pos = { x: 0, z: 0 }; a.facing = 0; b.pos = { x: 60, z: 60 };
  const foes = spots.map(p => { const u = makeUnit(s, 1, 'bulwark', p); u.hp = u.maxHp = 1e6; return u; });
  const hold = () => foes.forEach((u, i) => { u.pos = { ...spots[i] }; u.push = { x: 0, z: 0 }; u.poise = 0; u.act = { kind: 'stagger', skill: null, step: 0, at: 0, hitAt: 0, until: 1e9, dir: { x: 0, z: 1 }, done: true, hit: [] }; });
  hold();
  if (m.skill) { applyCommand(s, { type: 'heroInput', unitId: a.id, input: input({ aim: { x: 0, z: 1 } }) }); step(s, TICK); expect(applyCommand(s, { type: 'skill', unitId: a.id, slot: slotOf(a, m.weapon, m.skill) })).toBeNull(); }
  else { a.combo = m.step!; a.comboUntil = 99; applyCommand(s, { type: 'heroInput', unitId: a.id, input: input({ attack: true, aim: { x: 0, z: 1 } }) }); step(s, TICK); applyCommand(s, { type: 'heroInput', unitId: a.id, input: input({ aim: { x: 0, z: 1 } }) }); }
  const act = a.act!, hits = new Map<number, number[]>(), log: { from: Vec2; to: Vec2; t: number }[] = [], was = foes.map(() => 1e6);
  for (let i = 0; i < 60 && a.act === act; i++) {
    const from = { ...a.pos }; step(s, TICK); hold(); log.push({ from, to: { ...a.pos }, t: s.time });
    foes.forEach((u, i) => { if (u.hp < was[i]) { hits.set(i, [...(hits.get(i) ?? []), s.time]); was[i] = u.hp; } });
  }
  expect(a.act).not.toBe(act);
  a.act = act; // 자세를 되짚어 읽기 위해 돌려놓는다
  return { s, a, act, hits, log };
}
/** 점 p에서 선분(원점에서 길이 len, 각도 angle)까지의 거리 */
function off(p: Vec2, angle: number, len: number): number {
  const dx = Math.sin(angle), dz = Math.cos(angle), k = Math.max(0, Math.min(len, p.x * dx + p.z * dz));
  return Math.sqrt((p.x - dx * k) ** 2 + (p.z - dz * k) ** 2);
}
/** 그림의 무기가 과녁에 처음 닿는 때. 번갈아 베는 스킬은 베기마다 하나씩, 닿지 않으면 없다. 옆으로 베는 동안 몸이 한 틱에 나아가는 만큼은 어느 쪽으로도 틀릴 수 있다. */
function touches(run: ReturnType<typeof perform>, spot: Vec2, sign: 1 | -1, half: number): number[] {
  const out = new Map<number, number>(), { a, act, log } = run;
  for (const { from, to, t } of log) for (let i = 1; i <= 25; i++) {
    const r = BODY.radius + sign * (0.14 + (swingPose(a, t)!.shape === 'arc' ? Math.abs(to.z - from.z) : 0)), time = t - TICK + (TICK * i) / 25, pose = swingPose(a, time)!;
    if (pose.phase !== 'active' && !(pose.phase === 'recover' && time - TICK / 25 < act.until && pose.p < 0.06)) continue;
    const beat = pose.beat ?? 0;
    if (out.has(beat) || (pose.wide && pose.cut < 0.999)) continue; // 밀치기는 다 뻗은 순간에 민다.
    const at = { x: from.x + ((to.x - from.x) * i) / 25, z: from.z + ((to.z - from.z) * i) / 25 }, p = { x: spot.x - at.x, z: spot.z - at.z };
    const angles = pose.wide ? Array.from({ length: 41 }, (_, k) => -pose.wide! + (pose.wide! * k) / 20) : [pose.angle];
    if (angles.some(angle => off(p, angle, pose.length) <= r + half)) out.set(beat, time);
  }
  return [...out.values()];
}
const ringOf = (far: number): Vec2[] => { const out: Vec2[] = []; for (let d = 1; d <= far; d += 0.45) for (let k = 0; k < 24; k++) { const g = (k * Math.PI) / 12; out.push({ x: Math.sin(g) * d, z: Math.cos(g) * d }); } return out; };

describe('무기가 지나는 길과 맞는 자리', () => {
  it.each([...swings, ...cuts].filter(m => !(m.weapon === 'maul' && m.step === 1)).map(m => [nameOf(m), m] as const))('%s: 그림의 칼날이 닿은 것만, 닿은 때에, 닿은 순서대로 맞는다', (_name, m) => {
    // 앞에 적이 있으면 나아가지 않는 동작이 있어 한 번에 하나씩 세운다.
    const spots = ringOf(m.skill === 'dash' ? 8 : m.skill ? 6.4 : 4.8), half = m.skill === 'dash' ? 0.45 : m.skill === 'pierce' ? 0.2 : m.weapon === 'spear' || m.step === 2 ? 0.18 : 0;
    let hit = 0;
    for (const spot of spots) {
      const r = perform(m, [spot]), got = r.hits.get(0) ?? [], sure = touches(r, spot, -1, Math.max(0, half - 0.02)), maybe = touches(r, spot, 1, half + 0.02), note = `${spot.x.toFixed(2)}, ${spot.z.toFixed(2)}`;
      expect(got.length, `${note} 닿았으면 맞는다`).toBeGreaterThanOrEqual(sure.length);
      expect(got.length, `${note} 닿지 않았으면 안 맞는다`).toBeLessThanOrEqual(maybe.length);
      // 규칙은 한 틱(0.05초)마다 세므로, 맞는 때는 닿은 뒤 한 틱 안이다.
      if (sure.length === maybe.length) got.forEach((t, i) => { expect(t, `${note} 너무 이르다`).toBeGreaterThan(maybe[i] - 0.012); expect(t, `${note} 너무 늦다`).toBeLessThan(sure[i] + TICK + 0.012); });
      hit += got.length;
    }
    expect(hit).toBeGreaterThan(3);
  });
  it('여럿이 둘러서면 칼날이 지나가는 순서대로 맞는다', () => {
    const order = (m: Move, degrees: number[], d: number) => { const r = perform(m, degrees.map(g => ({ x: Math.sin((g * Math.PI) / 180) * d, z: Math.cos((g * Math.PI) / 180) * d }))); return degrees.map((_, i) => r.hits.get(i)?.[0] ?? Infinity); };
    const rising = (t: number[]) =>  t.every((x, i) => i === 0 || x >= t[i - 1]) && t[0] < t[t.length - 1] && t[t.length - 1] < Infinity;
    expect(rising(order({ weapon: 'cleaver', step: 0 }, [-55, 0, 55], 2.2))).toBe(true); // 오른쪽에서 왼쪽으로
    expect(rising(order({ weapon: 'cleaver', step: 1 }, [55, 0, -55], 2.2))).toBe(true); // 두 번째는 거꾸로
    expect(rising(order({ weapon: 'blade', skill: 'whirl' }, [45, 90, 180, 270], 1.8))).toBe(true); // 왼쪽으로 한 바퀴
    expect(rising(order({ weapon: 'cleaver', skill: 'cleave' }, [45, 90, 180, 270], 1.5))).toBe(true);
    expect(rising(order({ weapon: 'spear', skill: 'sweep' }, [-80, 0, 80], 3))).toBe(true);
  });
});

describe('내려찍기와 걸기, 알린 자리', () => {
  it.each([['maul', 'smash'], ['spear', 'leap'], ['maul', 'quake'], ['cleaver', 'stump']] as const)('%s %s: 무기가 땅에 닿는 순간에 처음 맞고, 알린 자리에서만, 알린 때에 맞는다', (weapon, skill) => {
    let hit = 0;
    for (const spot of ringOf(10)) {
      const { s, a, b } = field(3); dress(a, weapon, 1); a.mastery.soldier = 700; a.pos = { x: 0, z: 0 }; b.pos = { x: 60, z: 60 };
      const u = makeUnit(s, 1, 'bulwark', spot); u.hp = u.maxHp = 1e6;
      applyCommand(s, { type: 'heroInput', unitId: a.id, input: input({ aim: { x: 0, z: 1 } }) }); step(s, TICK);
      expect(applyCommand(s, { type: 'skill', unitId: a.id, slot: slotOf(a, weapon, skill) })).toBeNull();
      const act = a.act!; let marks = s.dangers.map(d => ({ ...d, at: { ...d.at } })), when = 0;
      expect(marks.length).toBeGreaterThan(0);
      for (let i = 0; i < 60 && a.act === act && !when; i++) { u.pos = { ...spot }; step(s, TICK); if (s.time < act.hitAt + 0.01 && s.dangers.length) marks = s.dangers.map(d => ({ ...d, at: { ...d.at } })); if (u.hp < 1e6) when = s.time; }
      const near = marks.map(d => ({ d, gap: Math.sqrt((d.at.x - spot.x) ** 2 + (d.at.z - spot.z) ** 2) - d.radius })), under = near.filter(x => x.gap < -0.35), best = Math.min(...near.map(x => x.gap));
      const note = `${spot.x.toFixed(2)}, ${spot.z.toFixed(2)}`;
      if (when) {
        hit++;
        expect(when, note).toBeGreaterThanOrEqual(act.hitAt - 1e-6);
        expect(best, `${note} 알리지 않은 자리에서 맞았다`).toBeLessThan(BODY.radius + 0.1);
        expect(Math.min(...near.filter(x => x.gap < BODY.radius + 0.1).map(x => Math.abs(x.d.until - when))), `${note} 알린 때와 다르다`).toBeLessThan(skill === 'quake' ? 0.16 : 0.06);
      } else if (skill !== 'quake') expect(under.length, `${note} 알린 자리 한가운데인데 맞지 않았다`).toBe(0);
      // 내려찍는 무기는 처음 맞는 때에 땅에 닿는다.
      a.act = act; expect(swingPose(a, act.hitAt)!.cut).toBeCloseTo(1); expect(swingPose(a, act.hitAt - 0.13)!.cut).toBe(0);
    }
    expect(hit).toBeGreaterThan(5);
  });
  it('큰메의 두 번째는 머리 위에서 내려와 땅에 닿을 때 맞는다', () => {
    const r = perform({ weapon: 'maul', step: 1 }, [{ x: 0, z: 2.6 }]), t = r.hits.get(0)![0], end = r.act.hitAt + WEAPONS.maul.active;
    expect(Math.abs(t - end)).toBeLessThan(TICK + 1e-6); expect(swingPose(r.a, r.act.hitAt)!.length).toBe(0); expect(swingPose(r.a, end)!.length).toBeCloseTo(WEAPONS.maul.reach);
  });
  it('걸어당기기는 도끼날이 닿은 가장 가까운 하나만 건다', () => {
    const reach = (z: number) => { const r = perform({ weapon: 'cleaver', skill: 'hook' }, [{ x: 0, z }]); return { hit: r.hits.has(0), tip: Math.max(...r.log.map(l => l.to.z + (swingPose(r.a, l.t)?.length ?? 0))) }; };
    for (const z of [1.5, 3, 4.5]) expect(reach(z).hit).toBe(true);
    const far = reach(6.5); expect(far.hit).toBe(false); expect(far.tip).toBeLessThan(6.5 - BODY.radius);
    const two = perform({ weapon: 'cleaver', skill: 'hook' }, [{ x: 0.2, z: 3.6 }, { x: 0, z: 2.8 }]); expect(two.hits.has(1)).toBe(true); expect(two.hits.has(0)).toBe(false);
  });
  it('끊긴 큰 공격은 알린 자리를 지운다', () => {
    const { s, a, b } = field(3); dress(a, 'maul', 1); a.mastery.soldier = 700; a.pos = { x: 0, z: 0 }; b.pos = { x: 0, z: 3 };
    step(s, TICK); applyCommand(s, { type: 'skill', unitId: a.id, slot: 1 }); expect(s.dangers).toHaveLength(3); stagger(s, a, 0.5); expect(s.dangers).toHaveLength(0);
  });
});

describe('보이는 시간', () => {
  const plain = (w: WeaponKind) => { const s = WEAPONS[w]; return [s.windup, s.active, s.total - s.windup - s.active]; };
  it('치켜들기, 베기, 거두기가 저마다 눈에 보일 만큼 길다', () => {
    for (const w of MELEE) { const [up, cut, back] = plain(w); expect(up, w).toBeGreaterThanOrEqual(0.2); expect(cut, w).toBeGreaterThanOrEqual(0.15); expect(back, w).toBeGreaterThanOrEqual(0.2); }
    for (const w of MELEE) for (const id of skillsFor('soldier', w)) { expect(SKILLS[id].windup, id).toBeGreaterThanOrEqual(0.2); expect(SKILLS[id].total - SKILLS[id].windup, id).toBeGreaterThanOrEqual(0.25); }
  });
  it('자세는 끊기지 않고 이어진다', () => {
    for (const m of [...swings, ...cuts, { weapon: 'maul', skill: 'smash' }, { weapon: 'spear', skill: 'leap' }] as Move[]) {
      const { a, act } = perform(m, []); let last = swingPose(a, act.at)!, phase = 0, beat = 0;
      expect(last.phase, nameOf(m)).toBe('windup'); expect(last.p).toBeCloseTo(0);
      for (let t = act.at; t <= act.until; t += 0.002) {
        const now = swingPose(a, t)!, k = ['windup', 'active', 'recover'].indexOf(now.phase);
        if ((now.beat ?? 0) === beat) { expect(k, nameOf(m)).toBeGreaterThanOrEqual(phase); expect(Math.abs(now.angle - last.angle), nameOf(m)).toBeLessThan(0.1); expect(Math.abs(now.length - last.length), nameOf(m)).toBeLessThan(0.15); }
        phase = k; beat = now.beat ?? 0; last = now;
      }
      expect(last.phase).toBe('recover'); expect(last.cut).toBeCloseTo(1);
    }
  });
  it('벽에 박힌 무기는 그 자리에서 멈춰 보인다', () => {
    const { s, a } = field(3); dress(a, 'blade', 1); a.pos = { x: 0, z: 0 }; s.siege = { phase: 'active', until: 999, round: 1 };
    done(s, 1, 'wall', { x: 0, z: 1.6 });
    applyCommand(s, { type: 'heroInput', unitId: a.id, input: input({ attack: true, aim: { x: 0, z: 1 } }) }); step(s, TICK); applyCommand(s, { type: 'heroInput', unitId: a.id, input: input() });
    const act = a.act!; for (let i = 0; i < 20 && !act.done; i++) step(s, TICK);
    expect(act.swept).toBeLessThan(1); expect(swingPose(a, act.until)!.cut).toBeCloseTo(act.swept!);
  });
});
