import { BEAT } from './config';
import { ownerAt } from './law';
import type { Lookup } from './lookup';
import { route } from './move';
import { gap } from './shape';
import { canter, horseOf, mountUp } from './bot-ride';
import { rideFor } from './rides';
import type { Bot, Building, Civ, Command, Cost, Difficulty, GameState, HeroInput, Unit, Vec2, VehicleType } from './types';
import { dist, length, random } from './util';

/** 난이도는 손놀림과 부지런함만 바꾼다. 자원이나 규칙은 사람과 같다. */
export interface Skill {
  /** 생각하는 간격과 상대의 동작을 알아채는 데 걸리는 초 */
  tick: number; react: number;
  /** 알아챈 공격을 피하거나 막을 확률, 박자를 맞출 확률, 스킬을 떠올릴 확률 */
  dodge: number; block: number; beat: number; cast: number;
  /** 일을 하나 끝낼 때마다 쉬는 최대 초 */
  pause: number;
  /** 야영지에 다시 나서기까지의 초, 공방전에서 얼마나 유리해야 나서는가, 화톳마루를 노리는 차수 */
  hunt: number; courage: number; hallRound: number;
  /** 이보다 먼 길이면 말을 탄다. 말을 탄 채 들이받으며 싸우는 초 (0이면 늘 내려서 싸움) */
  saddle: number; charge: number;
  /** 겨눌 때 어긋나는 각도(라디안)와, 움직이는 상대를 앞질러 겨누는 정도 */
  sway: number; lead: number;
  /** 투석기: 세우는 거리, 처음 던질 때 빗나가는 거리와 각도, 던질 때마다 나아지는 정도, 적이 이만큼 오면 내려서 싸움 */
  lob: { range: number; miss: number; yaw: number; learn: number; wary: number };
}
export const SKILLS: Record<Difficulty, Skill> = {
  easy: { tick: 0.2, react: 0.5, dodge: 0.2, block: 0.25, beat: 0.35, cast: 0.05, pause: 4, hunt: 330, courage: 1.5, hallRound: 4, saddle: 55, charge: 0, sway: 0.11, lead: 0.35, lob: { range: 23, miss: 8, yaw: 0.16, learn: 0.25, wary: 4.5 } },
  normal: { tick: 0.1, react: 0.26, dodge: 0.4, block: 0.45, beat: 0.85, cast: 0.2, pause: 0.8, hunt: 150, courage: 1.05, hallRound: 2, saddle: 30, charge: 9, sway: 0.055, lead: 0.8, lob: { range: 36, miss: 4.5, yaw: 0.07, learn: 0.9, wary: 9 } },
};

/** 한 번 생각하는 동안 쓰는 것. 봇은 out에 명령을 넣기만 하고 상태는 고치지 않는다. */
export interface Ctx { state: GameState; L: Lookup; u: Unit; bot: Bot; civ: Civ; skill: Skill; hall: Building; out: Command[]; /** 승리의 마지막 걸음에 쓸 몫. 다른 데 쓰지 않는다. */ keep?: Cost }

const REST: HeroInput = { dir: { x: 0, z: 0 }, sprint: false, work: false, attack: false, block: false, aiming: false, aim: { x: 0, z: 0 }, pitch: 0 };
/** 누르고 있는 단추와 방향. 달라졌을 때만 보낸다. */
export function press(c: Ctx, over: Partial<HeroInput> = {}): void {
  const next = { ...REST, ...over }, now = c.u.hero!, near = (a: Vec2, b: Vec2) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z) < 0.02;
  if (now.sprint === next.sprint && now.work === next.work && now.attack === next.attack && now.block === next.block && now.aiming === next.aiming && Math.abs(now.pitch - next.pitch) < 0.004 && near(now.dir, next.dir) && near(now.aim, next.aim)) return;
  c.out.push({ type: 'heroInput', unitId: c.u.id, input: next });
}
/** at 쪽으로 걷는다. 길은 NPC와 같은 길찾기로 고른다. 도착했으면 true */
export function walk(c: Ctx, at: Vec2, reach: number, hurry = false, over: Partial<HeroInput> = {}): boolean {
  const { u } = c, horse = horseOf(c);
  if (horse) { canter(c, horse, at, reach, hurry); return false; }
  if (dist(u.pos, at) <= reach) return true;
  if (mountUp(c, at)) return false;
  const next = route(c.state, c.L, u, at, reach), dx = next.x - u.pos.x, dz = next.z - u.pos.z, d = length(dx, dz) || 1;
  // 기력을 조금 남기며 뛴다. 뛰던 중이면 더 낮아질 때까지 이어서 뛴다.
  const sprint = dist(u.pos, at) > 5 && u.stamina > (hurry ? 6 : u.hero!.sprint ? 32 : 75);
  press(c, { dir: { x: dx / d, z: dz / d }, sprint, ...over });
  return false;
}
export const walkTo = (c: Ctx, b: Building, near: number, hurry = false): boolean =>
  (gap(b, c.u.pos) <= near && !horseOf(c)) || walk(c, b.pos, Math.max(1, dist(b.pos, c.u.pos) - gap(b, c.u.pos)) + near - 0.1, hurry);

/** 일하기를 누르고, 박자에 맞춰 두드린다. */
export function work(c: Ctx): void {
  const { u, bot, state } = c;
  press(c, { work: true });
  if (u.activity !== 'gather' && u.activity !== 'build') return;
  if (state.time < (bot.beatAt ?? 0) || u.beat < BEAT.from + 0.06) return;
  bot.beatAt = state.time + BEAT.every * 0.6;
  if (random(state) < c.skill.beat) c.out.push({ type: 'beat', unitId: u.id });
}

// ---------- 거절당한 일 기억하기 ----------

export const ready = (c: Ctx, key: string): boolean => c.state.time >= (c.bot.later?.[key] ?? 0);
export function putOff(state: GameState, bot: Bot, key: string, seconds: number): void {
  const later = (bot.later ??= {});
  later[key] = state.time + seconds;
  // 지난 기억은 버려 상태가 끝없이 커지지 않게 한다.
  if (Object.keys(later).length > 40) for (const k of Object.keys(later)) if (later[k] <= state.time) delete later[k];
}
export function count(bot: Bot, key: string, n = 1): void { const t = (bot.tally ??= {}); t[key] = (t[key] ?? 0) + n; }
/** 명령마다 붙는 이름. 같은 이름은 거절당한 뒤 한동안 다시 하지 않는다. */
export function keyOf(cmd: Command): string {
  switch (cmd.type) {
    case 'craft': return `craft:${cmd.item}`; case 'refine': return `refine:${cmd.good}`; case 'cook': return `cook:${cmd.dish}`; case 'eat': return `eat:${cmd.dish}`;
    case 'place': return `place:${cmd.building}`; case 'hire': return `hire:${cmd.kind}`; case 'trade': return `trade:${cmd.good}`; case 'learn': return `learn:${cmd.tech}`;
    case 'temper': return `temper:${cmd.slot}`; case 'skill': return `skill:${cmd.slot}`; case 'makeVehicle': return `make:${cmd.vehicle}`; case 'upgrade': return `upgrade:${cmd.buildingId}`;
    default: return cmd.type;
  }
}
/** 문명의 고유 탈것이 있으면 그 바탕을 또 만들러 가지 않는다. */
const owned = (c: Ctx, type: VehicleType): boolean => { const own = rideFor(c.civ.factionId, type); return own !== type && c.state.vehicles.some(v => v.civId === c.civ.id && v.type === own); };
/** 이 명령을 내려도 되는가. 종류 전체가 막혔거나 같은 것이 방금 거절당했으면 아니다. */
export const may = (c: Ctx, cmd: Command): boolean => (cmd.type !== 'makeVehicle' || !owned(c, cmd.vehicle)) && ready(c, `*${cmd.type}`) && ready(c, keyOf(cmd));
/** 사람이 화면의 글을 읽듯, 명령이 거절된 이유를 듣는다. */
export function botHeard(state: GameState, u: Unit, cmd: Command, reply: string | null): void {
  const bot = u.bot;
  if (!bot) return;
  if (reply === null) { if (cmd.type !== 'heroInput' && cmd.type !== 'beat') count(bot, cmd.type); return; }
  // 아직 없는 기능이면 그 종류를 통째로 1분 미룬다.
  if (reply.startsWith('아직 준비 중')) putOff(state, bot, `*${cmd.type}`, 60);
  else putOff(state, bot, keyOf(cmd), cmd.type === 'dodge' ? 0.5 : cmd.type === 'skill' ? 2 : cmd.type === 'place' ? 6 : 15);
}

export const mine = (c: Ctx, at: Vec2): boolean => ownerAt(c.state, at) === c.u.civId;
