import { HERO, POLICIES, POLICY_WAIT } from './config';
import { bagCommand, changeJob, pickUp, stepBag, stepSwap, swapping } from './bag';
import { botHeard, thinkBot } from './bot';
import { buildCommand } from './build';
import { cardCommand, stepCards } from './cards';
import { clearFallen, combatCommand, paceOf, pressAttack, revive, slide, stepAct, stepDefence, stepGuard, stepHands, stepWounds } from './combat';
import { craftCommand, stepCraft } from './craft';
import { eraCommand, stepKnowledge } from './era';
import { lookup, type Lookup } from './lookup';
import { mercCommand, stepMercs } from './merc';
import { separate, steer } from './move';
import { stepNpc } from './npc';
import { stepSiege } from './siege';
import { stepShots } from './shots';
import { maxHpOf, regenOf, speedOf, staminaRegen } from './stats';
import { stepSurvival } from './survival';
import { placementProblem, planIssue, wallLine } from './territory';
import type { Building, Command, GameState, Unit } from './types';
import { clamp, dist, length } from './util';
import { drive, stepVehicles, vehicleCommand } from './vehicle';
import { openSeat } from './ride-crew';
import { armsOf } from './arms';
import { finaleCommand } from './finale';
import { folkCommand, stepFolk } from './folk';
import { stepSandbox, testCommand } from './sandbox';
import { checkWinner, cultureGoal } from './victory';
import { stepVisit, visitCommand } from './visit';
import { searchRelic, stepWild } from './wild';
import { beatHit, deposit, heroWork, stepNodes } from './work';
import { makeBuilding } from './world';

/** 밑그림은 한 번만 건드려도 지워진다. 적을 속이는 과녁으로 쓰지 못하게 한다. */
const sketch = (b: Building): void => { b.plan = true; b.hp = 1; };

export function applyCommand(state: GameState, cmd: Command): string | null {
  if (state.winner !== null) return '이미 끝난 판입니다';
  if (cmd.type === 'test') return testCommand(state, cmd.unitId, cmd.test);
  if ('unitId' in cmd) {
    const u = state.units.find(x => x.id === cmd.unitId);
    if (!u?.hero) return '조종할 수 없는 대상입니다';
    if (cmd.type === 'heroInput') return setInput(state, u, cmd.input);
    if (u.activity === 'down') return '쓰러져 있습니다';
    if (cmd.type === 'beat') return beatHit(state, u);
    if (cmd.type === 'setJob') {
      const hall = state.buildings.find(b => b.civId === u.civId && b.type === 'hall');
      if (!hall || dist(hall.pos, u.pos) > 4.2 + HERO.near + 6) return '화톳마루 가까이에서 바꿀 수 있습니다';
      changeJob(state, u, cmd.job);
      return null;
    }
    for (const run of [combatCommand, bagCommand, craftCommand, mercCommand, vehicleCommand, cardCommand, visitCommand]) { const r = run(state, u, cmd); if (r !== undefined) return r; }
    return '알 수 없는 명령입니다';
  }
  const civ = state.civs[cmd.civId];
  if (!civ || civ.wild) return '없는 문명입니다';
  switch (cmd.type) {
    case 'squadOrder': {
      const s = state.squads.find(x => x.id === cmd.squadId && x.civId === cmd.civId);
      if (!s) return '우리 용병이 아닙니다';
      s.order = cmd.order;
      for (const u of state.units) if (u.squadId === s.id) { u.target = null; u.nav = null; u.thinkAt = 0; }
      return null;
    }
    case 'setPolicy':
      if (!POLICIES[cmd.policy]) return '없는 정책입니다';
      if (civ.policy === cmd.policy) return null;
      if (state.time < civ.policyAt) return `${Math.ceil(civ.policyAt - state.time)}초 뒤에 바꿀 수 있습니다`;
      civ.policy = cmd.policy; civ.policyAt = state.time + POLICY_WAIT;
      return null;
    case 'place': {
      const rot = cmd.rot ?? 0, problem = cmd.plan ? planIssue(state, cmd.civId, cmd.building, cmd.at, rot)?.text ?? null : placementProblem(state, cmd.civId, cmd.building, cmd.at, rot);
      if (problem) return problem;
      const b = makeBuilding(state, cmd.civId, cmd.building, cmd.at, false, rot);
      if (cmd.plan) sketch(b);
      return null;
    }
    case 'placeLine': {
      let put = 0, why: string | null = null;
      for (const l of wallLine(state, cmd.civId, cmd.from, cmd.to, cmd.plan)) { // 앞 칸을 놓은 뒤의 땅에서 다시 본다.
        const problem = cmd.plan ? planIssue(state, cmd.civId, 'wall', l.at, l.rot)?.text ?? null : placementProblem(state, cmd.civId, 'wall', l.at, l.rot);
        if (problem) why ??= problem; else { const b = makeBuilding(state, cmd.civId, 'wall', l.at, false, l.rot); if (cmd.plan) sketch(b); put++; }
      }
      return put ? null : why ?? '성벽을 이을 만큼 끌어 주세요';
    }
  }
  for (const run of [eraCommand, buildCommand, folkCommand, (s: GameState, c: Command) => finaleCommand(s, c, cultureGoal(s.time))]) { const r = run(state, cmd); if (r !== undefined) return r; }
  return null;
}
function setInput(state: GameState, u: Unit, input: import('./types').HeroInput): string | null {
  const unit = (v: { x: number; z: number }) => { const l = length(v.x, v.z), k = l > 1 ? 1 / l : 1; return { x: v.x * k, z: v.z * k }; };
  const { dir, aim, pitch } = input;
  if (![dir.x, dir.z, aim.x, aim.z, pitch].every(Number.isFinite)) return '잘못된 입력입니다';
  const fresh = input.attack && !u.hero!.attack && u.activity !== 'down';
  u.hero = { ...input, dir: unit(dir), aim: unit(aim), pitch: clamp(pitch, -1.2, 1.2) };
  if (fresh) pressAttack(state, u);
  return null;
}

/** 서버가 규칙의 둘레에 끼어드는 자리. 싱글은 쓰지 않는다. 늦게 보이는 상대를 때린 사람이 본 자리에서 가리는 데 쓴다(net/rewind.ts). */
export interface Around { act(u: Unit, run: () => void): void; shots(run: () => void): void }
export function step(state: GameState, dt: number, around?: Around): void {
  if (state.winner !== null) return;
  const second = Math.floor(state.time);
  state.time += dt;
  const passed = Math.floor(state.time) - second; // 영토 비율처럼 천천히 변하는 것은 1초에 한 번만 센다.
  if (state.mode === 'match') stepSiege(state);
  for (const u of [...state.units]) if (u.bot && u.activity !== 'down') for (const cmd of thinkBot(state, lookup(state), u)) botHeard(state, u, cmd, applyCommand(state, cmd));
  const L = lookup(state);
  if (passed) { stepKnowledge(state); stepCraft(state, L); stepSurvival(state, L); stepMercs(state); stepFolk(state); stepWild(state); stepVisit(state); stepCards(state); stepBag(state); }
  if (state.mode === 'sandbox') stepSandbox(state, dt, passed > 0);
  // 틱마다 순서를 뒤집어 먼저 움직이는 이득을 없앤다.
  const n = state.units.length, flip = Math.round(state.time / dt) % 2 === 1;
  for (let i = 0; i < n; i++) stepUnit(state, L, state.units[flip ? n - 1 - i : i], dt, around);
  separate(state, L, passed > 0);
  stepVehicles(state, dt);
  if (around) around.shots(() => stepShots(state, L, dt)); else stepShots(state, L, dt);
  for (const list of L.buildings) for (const b of list) stepDefence(state, L, b, dt);
  clearFallen(state);
  if (passed) stepNodes(state);
  checkWinner(state, passed > 0);
}

/** 한 사람의 한 틱. 멀티의 화면은 서버의 답을 기다리는 동안 내 몸만 이것으로 먼저 움직인다(net/predict.ts). */
export function stepUnit(state: GameState, L: Lookup, u: Unit, dt: number, around?: Around): void {
  if (u.activity === 'down') { revive(state, L, u); return; }
  u.cooldown = Math.max(0, u.cooldown - dt);
  slide(L, u, dt); stepWounds(state, u);
  if (u.activity as string === 'down') return;
  if (u.hero) stepHero(state, L, u, dt); else stepNpc(state, L, u, dt);
  if (u.activity as string === 'down') return;
  if (around && u.hero) around.act(u, () => stepAct(state, L, u)); else stepAct(state, L, u);
}

function stepHero(state: GameState, L: Lookup, u: Unit, dt: number): void {
  const h = u.hero!, max = maxHpOf(state, u), moving = length(h.dir.x, h.dir.z) > 0.01, sprint = h.sprint && moving && u.stamina > 1 && !u.act && !h.block && u.vehicleId === null; // 말은 제 숨으로 달린다(ride-move.ts).
  if (max !== u.maxHp) { u.hp = Math.min(max, u.hp + Math.max(0, max - u.maxHp)); u.maxHp = max; }
  u.stamina = clamp(u.stamina + (sprint ? -HERO.sprintDrain : u.act || u.blocking ? 0 : staminaRegen(u)) * dt, 0, HERO.stamina);
  if (state.time - u.foughtAt > HERO.calm) u.hp = Math.min(u.maxHp, u.hp + regenOf(state, u) * dt);
  u.activity = 'idle';
  if (u.vehicleId !== null) {
    drive(state, L, u, dt);
    // 트인 짐칸에 앉은 사람은 제 활과 총을 쏠 수 있다.
    if (u.vehicleId !== null && openSeat(state, u) && armsOf(u).range && !armsOf(u).toss) { stepSwap(state, u); if (!swapping(state, u)) stepHands(state, L, u, dt); }
    return;
  }
  stepSwap(state, u);
  const swap = swapping(state, u), guard = stepGuard(state, u, h.block && !swap);
  if (!u.act || u.act.kind === 'swing' || u.act.kind === 'drink' || u.act.stone) steer(L, u, h.dir, speedOf(state, u) * (sprint ? HERO.sprint : paceOf(state, u)), dt);
  if ((h.aiming || guard) && length(h.aim.x, h.aim.z) > 0.01) u.facing = Math.atan2(h.aim.x, h.aim.z);
  if (u.act) u.facing = u.act.kind === 'dodge' ? u.facing : Math.atan2(u.act.dir.x, u.act.dir.z);
  deposit(state, L, u);
  if (h.work && !u.act && !guard) pickUp(state, u);
  if (!swap && !stepHands(state, L, u, dt) && h.work && !u.act && !guard && !moving && !searchRelic(state, u, dt)) heroWork(state, L, u, dt);
  if (state.time - u.workedAt > 1.2) u.rhythm = 0;
}
