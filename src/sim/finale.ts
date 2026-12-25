import { BEAT, DAY, LATE } from './config';
import { lateness } from './clock';
import { civName } from './combat';
import { costEntries, GOOD_NAMES, payCost } from './goods';
import type { Lookup } from './lookup';
import { atWar } from './law';
import { gap, reachOf } from './shape';
import { callSiege } from './siege';
import { forgeHelp, powerOf, train } from './stats';
import { knows } from './techs';
import type { Building, BuildingType, Civ, Command, Cost, GameState, Unit, YardFeast } from './types';
import { nearest, pushEvent } from './util';

// 끝을 내는 일: 우주선 만들기와 초읽기, 온누리 잔치, 그리고 날마다 여는 마당 잔치.

/** 땅, 문화, 과학 승리의 마지막은 공방전 시간에만 흐른다. 이만큼 지켜 내면 이긴다. 막바지에는 짧아진다. */
export const FINALE = 180;
export const holdFor = (time: number): number => Math.round(FINALE * (1 - lateness(time) * (1 - LATE.hold)));

const short = (civ: Civ, cost: Cost): string => costEntries(cost).filter(([g, n]) => civ.stock[g] < n).map(([g, n]) => `${GOOD_NAMES[g]} ${Math.ceil(n - civ.stock[g])}`).join(', ');
const built = (state: GameState, civId: number, type: BuildingType): Building | undefined => state.buildings.find(b => b.civId === civId && b.type === type && b.progress >= 1);
const beside = (L: Lookup, u: Unit, type: BuildingType): Building | null => nearest(L.buildings[u.civId], u.pos, reachOf(type) + 2.4, b => b.type === type && b.progress >= 1 && gap(b, u.pos) < 2.4);

// ---------- 우주선 ----------

/** 차례로 만드는 부품. seconds는 한 사람이 가락 없이 일할 때 걸리는 초 */
export const ROCKET: { name: string; cost: Cost; seconds: number }[] = [
  { name: '몸통', cost: { steel: 12, parts: 4 }, seconds: 45 },
  { name: '엔진', cost: { parts: 9, steel: 4 }, seconds: 50 },
  { name: '연료통', cost: { fuel: 12, steel: 4 }, seconds: 50 },
  { name: '사람 타는 방', cost: { cloth: 10, parts: 5, circuit: 3 }, seconds: 50 },
  { name: '길잡이 장치', cost: { circuit: 7, gem: 3 }, seconds: 55 },
];
/** 발사대가 맞은 뒤 초읽기가 멈추는 초와, 하늘 귀가 부품 만들기를 앞당기는 비율 */
export const PAD = { pause: 3, skyear: 0.3 };
export const padNear = (L: Lookup, u: Unit): Building | null => beside(L, u, 'launchpad');
/** 지금 부품을 만들 수 없는 이유 */
export function rocketProblem(state: GameState, civId: number): string | null {
  const civ = state.civs[civId], r = civ.rocket, next = ROCKET[r?.parts ?? 0];
  if (!next) return r!.go ? '초읽기를 하고 있습니다. 발사대를 지키세요' : '우주선을 다 만들었습니다. 발사 준비를 시작하세요';
  if (r?.paid) return null;
  if (next === ROCKET[ROCKET.length - 1] && civ.observation < 1) return `${next.name}: 별바라기터에서 별을 모두 읽어야 만들 수 있습니다`;
  const lack = short(civ, next.cost);
  return lack ? `${next.name}: ${lack} 더 필요합니다` : null;
}
/** 발사대 곁에서 일하는 동안. 재료를 넣고 부품을 만든다. 여럿이 함께하면 그만큼 빨라진다. 할 일이 없으면 false */
export function tendRocket(state: GameState, u: Unit, pad: Building, dt: number): boolean {
  if (rocketProblem(state, u.civId)) return false;
  const civ = state.civs[u.civId], r = (civ.rocket ??= { parts: 0, work: 0, paid: false, go: false, count: 0 }), part = ROCKET[r.parts];
  if (!r.paid) { payCost(civ.stock, part.cost); r.paid = true; r.work = 0; }
  r.work += dt * (0.4 + forgeHelp(u)) * (1 + u.rhythm * BEAT.bonus) * (powerOf(state, civ.id, 'skyear') ? 1 + PAD.skyear : 1);
  train(u, 'crafter', dt * 0.8);
  if (r.work < part.seconds) return true;
  r.parts++; r.work = 0; r.paid = false;
  pushEvent(state, `${civName(state, civ.id)}, 우주선의 '${part.name}' 완성 (${r.parts}/${ROCKET.length})`, null, pad.pos, 'launch', civ.id, { step: 'part' });
  return true;
}
/** 초읽기를 시작할 수 없는 이유 */
export function launchProblem(state: GameState, civId: number): string | null {
  const r = state.civs[civId].rocket;
  if (!built(state, civId, 'launchpad')) return '발사대가 있어야 합니다';
  if (!r || r.parts < ROCKET.length) return `우주선 부품을 ${ROCKET.length - (r?.parts ?? 0)}개 더 만들어야 합니다`;
  return r.go ? '이미 초읽기를 시작했습니다' : null;
}
/** 남은 초가 이만큼이 되면 다시 알린다. */
const MARKS = [60, 30, 10];
/** 초읽기와 잔치가 똑같이 쓰는 알림. 같은 것은 한 번만 */
function countNews(state: GameState, civ: Civ, at: Building, kind: 'launch' | 'feast', left: number, what: string): void {
  for (const m of MARKS) if (left <= m && left > 0 && !civ.told.includes(`${kind} ${m}`)) {
    civ.told.push(`${kind} ${m}`);
    pushEvent(state, `${civName(state, civ.id)}의 ${what}까지 ${m}초`, null, at.pos, kind, civ.id, { step: 'count', left: m });
    return;
  }
}
const forget = (civ: Civ, kind: string): void => { civ.told = civ.told.filter(t => !t.startsWith(`${kind} `)); };
/** 초읽기 (1초에 한 번). 날아오르면 true */
export function stepRocket(state: GameState, civ: Civ): boolean {
  const r = civ.rocket, pad = built(state, civ.id, 'launchpad');
  if (!r) return false;
  if (pad && !civ.told.includes('발사대')) civ.told.push('발사대');
  if (!pad) { // 발사대가 무너지면 만들던 부품의 절반을 한 번 잃는다.
    if (!civ.told.includes('발사대')) return false;
    civ.told = civ.told.filter(t => t !== '발사대'); forget(civ, 'launch');
    pushEvent(state, `${civName(state, civ.id)}의 발사대가 무너져 우주선이 부서졌습니다`, null, undefined, 'launch', civ.id, { step: 'stop' });
    civ.rocket = { parts: Math.floor(r.parts / 2), work: 0, paid: false, go: false, count: 0 };
    return false;
  }
  if (!r.go || !callSiege(state) || state.time - pad.hurtAt < PAD.pause) return false;
  r.count++;
  const left = holdFor(state.time) - r.count;
  countNews(state, civ, pad, 'launch', left, '발사');
  if (left > 0) return false;
  pushEvent(state, `${civName(state, civ.id)}의 우주선이 날아올랐습니다`, null, pad.pos, 'launch', civ.id, { step: 'go' });
  return true;
}

// ---------- 온누리 잔치 ----------

export const WORLD_FEAST: Cost = { food: 300, cloth: 24, circuit: 5, gold: 120 };
/** 조개 노래집이 있으면 이만큼 짧게 지킨다. */
export const SHELL = 45;
export const feastFor = (state: GameState, civId: number): number => Math.max(60, holdFor(state.time) - (powerOf(state, civId, 'shellhouse') ? SHELL : 0));
/** 온누리 잔치를 열 수 없는 이유 */
export function feastProblem(state: GameState, civId: number, goal: number): string | null {
  const civ = state.civs[civId];
  if (civ.feastHold !== undefined) return '이미 온누리 잔치를 열었습니다';
  if (!built(state, civId, 'wonder')) return '걸작을 먼저 세워야 합니다';
  if (civ.culture < goal) return `문화를 ${Math.ceil(goal - civ.culture)} 더 쌓아야 합니다`;
  if (!knows(civ, 'broadcast')) return "'전파' 기술을 먼저 배워야 합니다";
  const lack = short(civ, WORLD_FEAST);
  return lack ? `온누리 잔치: ${lack} 더 필요합니다` : null;
}
/** 잔치를 지켜 낸다 (1초에 한 번). 끝까지 지키면 true. 걸작이 무너졌을 때는 victory.ts가 부른다. */
export function stepFeast(state: GameState, civ: Civ, wonder: Building | undefined): boolean {
  if (civ.feastHold === undefined) return false;
  if (!wonder) {
    delete civ.feastHold; forget(civ, 'feast');
    pushEvent(state, `걸작이 무너져 ${civName(state, civ.id)}의 온누리 잔치가 멈췄습니다`, null, undefined, 'feast', civ.id, { step: 'stop' });
    return false;
  }
  if (!callSiege(state)) return false;
  civ.feastHold++;
  const left = feastFor(state, civ.id) - civ.feastHold;
  countNews(state, civ, wonder, 'feast', left, '온누리 잔치 끝');
  if (left > 0) return false;
  pushEvent(state, `${civName(state, civ.id)}의 노래가 온 누리에 울려 퍼졌습니다`, null, wonder.pos, 'feast', civ.id, { step: 'go' });
  return true;
}

/** 되돌릴 수 없는 마지막 두 명령. 다루지 않는 명령이면 undefined */
export function finaleCommand(state: GameState, cmd: Command, goal: number): string | null | undefined {
  if (cmd.type !== 'launch' && cmd.type !== 'worldFeast') return undefined;
  const civ = state.civs[cmd.civId], name = civName(state, civ.id), rocket = cmd.type === 'launch', left = rocket ? holdFor(state.time) : feastFor(state, civ.id);
  const problem = rocket ? launchProblem(state, civ.id) : feastProblem(state, civ.id, goal);
  if (problem) return problem;
  if (rocket) civ.rocket!.go = true; else { payCost(civ.stock, WORLD_FEAST); civ.feastHold = 0; }
  const at = built(state, civ.id, rocket ? 'launchpad' : 'wonder')!;
  const when = atWar(state) ? '' : ' 공방전이 열리면 시작합니다.';
  pushEvent(state, rocket ? `${name}, 우주선 발사 준비. ${left}초를 세면 날아오릅니다.${when}` : `${name}, 온누리 잔치를 엽니다. ${left}초 동안 지키면 이깁니다.${when}`, null, at.pos, rocket ? 'launch' : 'feast', civ.id, { step: 'count', left });
  callSiege(state);
  return null;
}

// ---------- 마당 잔치 ----------

/** 놀이마당에서 하루에 한 번 여는 잔치. rhythm은 가락을 끝까지 이었을 때, helper는 한 사람이 더 도울 때마다 문화에 더하는 비율 */
export const YARD = { cost: { food: 60, cloth: 6 } as Cost, seconds: 20, culture: 35, rhythm: 0.5, helper: 0.25 };
export const today = (time: number): number => Math.floor(time / DAY.length);
export const yardNear = (L: Lookup, u: Unit): Building | null => beside(L, u, 'stage');
/** 벌여 놓고 아직 마치지 않은 잔치인가 */
const open = (y: YardFeast | undefined): boolean => !!y && y.done < YARD.seconds;
/** 마당 잔치를 열 수 없는 이유 */
export function yardProblem(state: GameState, civId: number): string | null {
  const civ = state.civs[civId];
  if (open(civ.yard)) return null;
  if (civ.yard && civ.yard.day >= today(state.time)) return '오늘의 마당 잔치는 마쳤습니다. 내일 아침에 다시 열 수 있습니다';
  const lack = short(civ, YARD.cost);
  return lack ? `마당 잔치: ${lack} 더 필요합니다` : null;
}
/** 놀이마당 곁에서 박자에 맞춰 일하는 동안. 할 일이 없으면 false */
export function tendYard(state: GameState, u: Unit, at: Building, dt: number): boolean {
  if (yardProblem(state, u.civId)) return false;
  const civ = state.civs[u.civId];
  if (!open(civ.yard)) { payCost(civ.stock, YARD.cost); civ.yard = { day: today(state.time), done: 0, rhythm: 0, by: [] }; }
  const y = civ.yard!;
  if (!y.by.includes(u.id)) y.by.push(u.id);
  y.done += dt; y.rhythm += (u.rhythm / BEAT.max) * dt;
  if (y.done < YARD.seconds) return true;
  const gain = Math.round(YARD.culture * (1 + YARD.rhythm * Math.min(1, y.rhythm / y.done)) * (1 + YARD.helper * (y.by.length - 1)));
  civ.culture += gain;
  pushEvent(state, `마당 잔치를 마쳤습니다. 문화 +${gain}`, civ.id, at.pos, 'feast', civ.id, { step: 'done' });
  return true;
}
