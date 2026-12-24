import { HERO, POLICIES, POLICY_WAIT } from './config';
import { botHeard, thinkBot } from './bot';
import { buildCommand } from './build';
import { clearFallen, combatCommand, revive, startSwing, stepAct, stepDefence } from './combat';
import { craftCommand, stepCraft } from './craft';
import { eraCommand, stepKnowledge } from './era';
import { lookup, type Lookup } from './lookup';
import { mercCommand, stepMercs } from './merc';
import { separate, steer } from './move';
import { stepNpc } from './npc';
import { isBarrier } from './shape';
import { stepSiege } from './siege';
import { maxHpOf, regenOf, speedOf, staminaRegen, weaponOf } from './stats';
import { stepSurvival } from './survival';
import { placementProblem } from './territory';
import { WEAPONS } from './items';
import type { Command, GameState, Unit } from './types';
import { clamp, dist, length } from './util';
import { stepVehicles, vehicleCommand } from './vehicle';
import { checkWinner } from './victory';
import { searchRelic, stepWild } from './wild';
import { beatHit, deposit, heroWork, stepNodes } from './work';
import { makeBuilding } from './world';

export function applyCommand(state: GameState, cmd: Command): string | null {
  if (state.winner !== null) return '이미 끝난 판입니다';
  if ('unitId' in cmd) {
    const u = state.units.find(x => x.id === cmd.unitId);
    if (!u?.hero) return '조종할 수 없는 대상입니다';
    if (cmd.type === 'heroInput') return setInput(u, cmd.input);
    if (u.activity === 'down') return '쓰러져 있습니다';
    if (cmd.type === 'beat') return beatHit(state, u);
    if (cmd.type === 'setJob') {
      const hall = state.buildings.find(b => b.civId === u.civId && b.type === 'hall');
      if (!hall || dist(hall.pos, u.pos) > 4.2 + HERO.near + 6) return '화톳마루 가까이에서 바꿀 수 있습니다';
      u.job = cmd.job;
      return null;
    }
    for (const run of [combatCommand, craftCommand, mercCommand, vehicleCommand]) { const r = run(state, u, cmd); if (r !== undefined) return r; }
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
      const rot = cmd.rot ?? 0, problem = placementProblem(state, cmd.civId, cmd.building, cmd.at, rot);
      if (problem) return problem;
      makeBuilding(state, cmd.civId, cmd.building, cmd.at, false, isBarrier(cmd.building) ? rot : 0);
      return null;
    }
  }
  return eraCommand(state, cmd) ?? buildCommand(state, cmd) ?? null;
}
function setInput(u: Unit, input: import('./types').HeroInput): string | null {
  const unit = (v: { x: number; z: number }) => { const l = length(v.x, v.z), k = l > 1 ? 1 / l : 1; return { x: v.x * k, z: v.z * k }; };
  const { dir, aim, pitch } = input;
  if (![dir.x, dir.z, aim.x, aim.z, pitch].every(Number.isFinite)) return '잘못된 입력입니다';
  u.hero = { ...input, dir: unit(dir), aim: unit(aim), pitch: clamp(pitch, -1.2, 1.2) };
  return null;
}

export function step(state: GameState, dt: number): void {
  if (state.winner !== null) return;
  const second = Math.floor(state.time);
  state.time += dt;
  const passed = Math.floor(state.time) - second; // 영토 비율처럼 천천히 변하는 것은 1초에 한 번만 센다.
  if (state.mode === 'match') stepSiege(state);
  for (const u of [...state.units]) if (u.bot && u.activity !== 'down') for (const cmd of thinkBot(state, lookup(state), u)) botHeard(state, u, cmd, applyCommand(state, cmd));
  const L = lookup(state);
  if (passed) { stepKnowledge(state); stepCraft(state, L); stepSurvival(state, L); stepMercs(state); stepWild(state); }
  // 틱마다 순서를 뒤집어 먼저 움직이는 이득을 없앤다.
  const n = state.units.length, flip = Math.round(state.time / dt) % 2 === 1;
  for (let i = 0; i < n; i++) {
    const u = state.units[flip ? n - 1 - i : i];
    if (u.activity === 'down') { revive(state, L, u); continue; }
    u.cooldown = Math.max(0, u.cooldown - dt);
    slide(u, dt);
    if (u.hero) stepHero(state, L, u, dt); else stepNpc(state, L, u, dt);
    if (u.activity as string !== 'down') stepAct(state, L, u);
  }
  stepVehicles(state, dt);
  separate(state, L, passed > 0);
  for (const list of L.buildings) for (const b of list) stepDefence(state, L, b, dt);
  clearFallen(state);
  if (passed) stepNodes(state);
  checkWinner(state, passed > 0);
}

/** 맞아서 밀려나는 몸. 마찰로 빠르게 멈춘다. */
function slide(u: Unit, dt: number): void {
  if (u.act?.kind === 'dodge') { u.pos.x += u.act.dir.x * HERO.dodge.speed * dt; u.pos.z += u.act.dir.z * HERO.dodge.speed * dt; }
  if (!u.push.x && !u.push.z) return;
  u.pos.x += u.push.x * dt; u.pos.z += u.push.z * dt;
  const k = Math.max(0, 1 - 7 * dt);
  u.push.x *= k; u.push.z *= k;
  if (length(u.push.x, u.push.z) < 0.05) u.push = { x: 0, z: 0 };
}

function stepHero(state: GameState, L: Lookup, u: Unit, dt: number): void {
  const h = u.hero!, max = maxHpOf(state, u), moving = length(h.dir.x, h.dir.z) > 0.01, sprint = h.sprint && moving && u.stamina > 1 && !u.act && !h.block;
  if (max !== u.maxHp) { u.hp = Math.min(max, u.hp + Math.max(0, max - u.maxHp)); u.maxHp = max; }
  u.stamina = clamp(u.stamina + (sprint ? -HERO.sprintDrain : u.act || u.blocking ? 0 : staminaRegen(u)) * dt, 0, HERO.stamina);
  if (state.time - u.foughtAt > HERO.calm) u.hp = Math.min(u.maxHp, u.hp + regenOf(state, u) * dt);
  u.activity = 'idle';
  const guard = WEAPONS[weaponOf(u)].guard > 0 && h.block && !u.act;
  if (guard && !u.blocking) u.blockAt = state.time;
  u.blocking = guard;
  if (!u.act || u.act.kind === 'swing') steer(L, u, h.dir, speedOf(state, u) * (sprint ? HERO.sprint : guard || h.aiming ? 0.5 : u.act ? 0.35 : 1), dt);
  if ((h.aiming || guard) && length(h.aim.x, h.aim.z) > 0.01) u.facing = Math.atan2(h.aim.x, h.aim.z);
  if (u.act) u.facing = u.act.kind === 'dodge' ? u.facing : Math.atan2(u.act.dir.x, u.act.dir.z);
  deposit(state, L, u);
  if (h.attack && !guard) startSwing(state, u, h.aim);
  else if (h.work && !u.act && !guard && !moving && !searchRelic(state, u, dt)) heroWork(state, L, u, dt);
  if (state.time - u.workedAt > 1.2) u.rhythm = 0;
}
