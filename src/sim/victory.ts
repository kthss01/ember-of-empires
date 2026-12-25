import { LAND, MATCH_SECONDS, SIEGE, TERRITORY_WIN } from './config';
import { isNight } from './clock';
import { ageOf } from './civs';
import { civName } from './combat';
import { costEntries, GOOD_NAMES, payCost } from './goods';
import { atWar } from './law';
import type { Lookup } from './lookup';
import { gap } from './shape';
import { levelPower, powerOf, train } from './stats';
import { knows } from './techs';
import { tileShare } from './territory';
import type { Building, BuildingType, Civ, Cost, GameState, Unit } from './types';
import { nearest, pushEvent } from './util';

export type VictoryKind = 'conquest' | 'land' | 'culture' | 'science';
/** need는 지금 해야 할 일 한 줄, steps는 거쳐야 할 일들, left는 마지막 버티기에 남은 초 */
export interface VictoryView { kind: VictoryKind; name: string; share: number; need: string; steps: { text: string; done: boolean }[]; left?: number }

/** 땅, 문화, 과학 승리의 마지막 단계는 공방전 시간에만 나아간다. 이만큼 지켜 내면 이긴다. */
export const FINALE = 180;
/** 문화 승리에 필요한 문화와 1분에 쌓이는 양. relic은 살펴본 옛터 하나마다 */
export const CULTURE = { goal: 1150, monument: 4, stage: 9, wonder: 14, relic: 1.2, arts: 0.5, /** 걸작이 무너졌을 때 남는 비율 */ fall: 0.6 };
/** 별바라기터에서 거치는 네 단계. 재료를 넣어야 시작하고, 마지막 단계는 FINALE만큼 지켜야 한다. */
export const OBSERVE: { name: string; cost: Cost; seconds: number }[] = [
  { name: '하늘 그림 그리기', cost: { cloth: 14, plank: 12 }, seconds: 150 },
  { name: '별길 재기', cost: { bronze: 12, brick: 16 }, seconds: 170 },
  { name: '별돌 거울 갈기', cost: { steel: 10, gem: 4 }, seconds: 190 },
  { name: '마지막 별자리 읽기', cost: { gold: 100, gem: 4, powder: 6 }, seconds: FINALE },
];
/** 밤, 직접 읽기, 배움터가 관측에 주는 배율 */
export const STARGAZE = { night: 1.6, reading: 1.8, academy: 0.1 };

const built = (state: GameState, civId: number, type: BuildingType): Building | undefined => state.buildings.find(b => b.civId === civId && b.type === type && b.progress >= 1);
const site = (state: GameState, civId: number, type: BuildingType): number => state.buildings.reduce((m, b) => (b.civId === civId && b.type === type ? Math.max(m, b.progress) : m), 0);

/** 1분에 쌓이는 문화. 넓은 땅일수록 멀리 퍼진다. */
export function cultureRate(state: GameState, civ: Civ): number {
  const power = (t: BuildingType) => state.buildings.reduce((n, b) => n + (b.civId === civ.id && b.type === t && b.progress >= 1 ? levelPower(b) * ageOf(state, b) : 0), 0);
  return (power('monument') * CULTURE.monument + power('stage') * CULTURE.stage + power('wonder') * CULTURE.wonder + civ.deeds.relics * CULTURE.relic) * (1 + (knows(civ, 'arts') ? CULTURE.arts : 0) + LAND.culture * tileShare(state, civ.id));
}

// ---------- 별 읽기 ----------

/** 손이 닿는 별바라기터. 별을 다 읽었으면 없음 */
export const starNear = (L: Lookup, u: Unit): Building | null => nearest(L.buildings[u.civId], u.pos, 10, b => b.type === 'observatory' && b.progress >= 1 && gap(b, u.pos) < 2.4);
const waiting = (civ: Civ): boolean => civ.starStage < OBSERVE.length && civ.observation >= civ.starStage / OBSERVE.length - 1e-9;
/** 별을 읽을 수 없는 이유. 다음 단계의 재료가 모자랄 때 알려 준다. */
export function starProblem(state: GameState, civId: number): string | null {
  const civ = state.civs[civId];
  if (!waiting(civ)) return null;
  const next = OBSERVE[civ.starStage], short = costEntries(next.cost).filter(([g, n]) => civ.stock[g] < n - 1e-6);
  return short.length ? `${next.name}: ${short.map(([g, n]) => `${GOOD_NAMES[g]} ${Math.ceil(n - civ.stock[g])}`).join(', ')} 더 필요합니다` : null;
}
/** 별바라기터에서 일하기를 누르는 동안. 다음 단계의 재료를 넣고 별을 읽는다. 할 일이 없으면 false */
export function tendStars(state: GameState, u: Unit, _b: Building, dt: number): boolean {
  const civ = state.civs[u.civId];
  if (starProblem(state, u.civId)) return false;
  if (waiting(civ)) {
    const next = OBSERVE[civ.starStage];
    payCost(civ.stock, next.cost); civ.starStage++;
    tell(state, civ, `별 ${civ.starStage}`, `${civName(state, civ.id)}, 별바라기터에서 '${next.name}' 시작 (${civ.starStage}/${OBSERVE.length})`);
  }
  train(u, 'crafter', dt * 0.8);
  return true;
}
function stepStars(state: GameState, civ: Civ): void {
  const tower = built(state, civ.id, 'observatory'), n = OBSERVE.length;
  if (!tower) { // 별바라기터가 무너지면 읽던 단계와 그 앞 단계를 잃는다.
    if (!civ.told.includes('별터')) return;
    civ.starStage = Math.max(0, civ.starStage - 2); civ.observation = Math.min(civ.observation, civ.starStage / n);
    civ.told = civ.told.filter(t => !t.startsWith('별') && t !== '관측 시작');
    for (let i = 1; i <= civ.starStage; i++) civ.told.push(`별 ${i}`);
    pushEvent(state, `${civName(state, civ.id)}의 별바라기터가 무너져 관측이 뒤로 밀렸습니다`, null, undefined, 'victory', civ.id);
    return;
  }
  tell(state, civ, '별터', `${civName(state, civ.id)}, 별바라기터를 완성했습니다. 별을 모두 읽으면 이깁니다`);
  if (waiting(civ) || civ.observation >= 1) return;
  const last = civ.starStage === n;
  if (last && !callSiege(state)) return;
  const reading = state.units.some(u => u.hero && u.civId === civ.id && u.activity !== 'down' && state.time - u.workedAt < 1.5 && gap(tower, u.pos) < 2.6);
  const speed = last ? 1 : (isNight(state.time) ? STARGAZE.night : 1) * (reading ? STARGAZE.reading : 1) * (1 + powerOf(state, civ.id, 'academy') * STARGAZE.academy);
  civ.observation = Math.min(civ.starStage / n, civ.observation + speed / OBSERVE[civ.starStage - 1].seconds / n);
  if (civ.starStage / n - civ.observation < 1e-9) civ.observation = civ.starStage / n;
}

// ---------- 소식과 마지막 버티기 ----------

/** 한 번만 모두에게 알린다. */
function tell(state: GameState, civ: Civ, key: string, text: string): void {
  if (civ.told.includes(key)) return;
  civ.told.push(key);
  pushEvent(state, text, null, undefined, 'victory', civ.id);
}
/** 마지막 버티기에 들어가면 상대가 막을 수 있도록 공방전을 연다. 이미 공방전이면 true */
function callSiege(state: GameState): boolean {
  const s = state.siege;
  if (s.phase === 'active') return true;
  if (s.phase === 'peace') {
    const until = state.time + SIEGE.warning, next = SIEGE.starts[s.round];
    // 그 사이에 열릴 공방전이 있으면 하나로 합친다.
    state.siege = { phase: 'warning', until, round: next !== undefined && next < until + SIEGE.length ? s.round + 1 : s.round };
    pushEvent(state, '한 문명이 승리를 눈앞에 뒀습니다. 곧 공방전이 열립니다.', null, undefined, 'siege');
  }
  return false;
}
/** 땅이 충분히 넓어지면 공방전에서 그만큼을 지켜야 한다. 도중에 땅을 잃으면 처음부터 */
function stepLand(state: GameState, civ: Civ, share: number): void {
  const name = civName(state, civ.id), pct = Math.round(TERRITORY_WIN * 100);
  for (const x of LAND_NEWS) if (share >= x) tell(state, civ, `땅 ${x}`, `${name}, 땅의 ${Math.round(x * 100)}%를 차지했습니다. ${pct}%가 되면 승리가 눈앞입니다`);
  if (share < TERRITORY_WIN) {
    if (!civ.told.includes('땅 가득')) return;
    civ.told = civ.told.filter(t => t !== '땅 가득'); civ.landHold = 0;
    pushEvent(state, `${name}의 땅이 ${pct}% 아래로 줄었습니다`, null, undefined, 'victory', civ.id);
    return;
  }
  tell(state, civ, '땅 가득', `${name}, 땅의 ${pct}%를 차지했습니다. 공방전에서 ${FINALE / 60}분 지키면 이깁니다`);
  if (callSiege(state)) civ.landHold++;
}
function stepCulture(state: GameState, civ: Civ): void {
  civ.culture += cultureRate(state, civ) / 60;
  const name = civName(state, civ.id), wonder = built(state, civ.id, 'wonder');
  if (!wonder && civ.told.includes('걸작 완성')) {
    civ.told = civ.told.filter(t => !t.startsWith('걸작') && !t.startsWith('문화')); civ.culture *= CULTURE.fall; civ.hold = 0;
    pushEvent(state, `${name}의 천년화톳대가 무너졌습니다. 쌓은 문화도 흩어졌습니다.`, null, undefined, 'victory', civ.id);
    return;
  }
  if (site(state, civ.id, 'wonder') > 0) tell(state, civ, '걸작 시작', `${name}, 걸작 천년화톳대를 짓기 시작했습니다`);
  if (wonder) tell(state, civ, '걸작 완성', `${name}, 천년화톳대를 완성했습니다. 문화가 가득 차면 이깁니다`);
  if (civ.culture >= CULTURE.goal / 2) tell(state, civ, '문화 절반', `${name}의 문화가 절반을 넘었습니다`);
  if (civ.culture < CULTURE.goal || !wonder) return;
  tell(state, civ, '문화 가득', `${name}의 문화가 가득 찼습니다. 공방전에서 천년화톳대를 ${FINALE / 60}분 지키면 이깁니다`);
  if (callSiege(state)) civ.hold++;
}

/** 화면에 보일 승리 네 가지의 진행도와 지금 할 일 */
export function victories(state: GameState, civId: number): VictoryView[] {
  const civ = state.civs[civId], land = tileShare(state, civId), pct = (n: number) => `${Math.floor(n * 100)}%`;
  const foes = state.civs.filter(c => !c.wild && c.id !== civId), halls = foes.map(c => state.buildings.find(b => b.civId === c.id && b.type === 'hall')), standing = halls.filter(h => h).length;
  const culture = Math.min(1, civ.culture / CULTURE.goal), wonder = site(state, civId, 'wonder'), tower = site(state, civId, 'observatory'), n = OBSERVE.length;
  const cultureLeft = Math.max(0, FINALE - civ.hold), starLeft = Math.ceil((1 - civ.observation) * n * FINALE - 1e-6), waitWar = atWar(state) ? '' : '공방전이 시작되면 ';
  const wide = land >= TERRITORY_WIN;
  const cultureNeed = !knows(civ, 'arts') ? "'예술' 기술 배우기" : wonder === 0 ? '천년화톳대 터 닦기' : wonder < 1 ? `천년화톳대 짓기 (${pct(wonder)})`
    : culture < 1 ? `문화 쌓기 (${Math.floor(civ.culture)}/${CULTURE.goal}, 1분에 ${Math.round(cultureRate(state, civ))})` : `${waitWar}천년화톳대를 ${Math.ceil(cultureLeft)}초 지키기`;
  const stage = OBSERVE[Math.max(0, civ.starStage - 1)], starNeed = !knows(civ, 'calendar') ? "'달력' 기술 배우기" : tower === 0 ? '별바라기터 터 닦기' : tower < 1 ? `별바라기터 짓기 (${pct(tower)})`
    : waiting(civ) ? starProblem(state, civId) ?? `별바라기터에서 '${OBSERVE[civ.starStage].name}' 시작하기` : civ.starStage === n ? `${waitWar}별바라기터를 ${starLeft}초 지키기` : `${stage.name} (${pct(civ.observation * n - civ.starStage + 1)})`;
  return [
    { kind: 'conquest', name: '정복', share: foes.length ? halls.reduce((sum, h) => sum + (h ? 1 - (h.hp / h.maxHp) * (1 - (h.scar ?? 0)) : 1), 0) / foes.length : 0, need: `공방전에서 상대 화톳마루 무너뜨리기 (${standing}곳 남음). 입힌 피해의 일부는 고쳐지지 않습니다`, steps: foes.map((c, i) => ({ text: `${civName(state, c.id)}의 화톳마루${halls[i]?.scar ? ` (상처 ${pct(halls[i]!.scar!)})` : ''}`, done: !halls[i] })) },
    {
      kind: 'land', name: '터전', share: Math.min(1, land / TERRITORY_WIN) * 0.85 + Math.min(1, civ.landHold / FINALE) * 0.15, ...(wide && { left: FINALE - civ.landHold }),
      need: wide ? `${waitWar}넓힌 땅을 ${FINALE - civ.landHold}초 지키기` : `땅의 ${Math.round(TERRITORY_WIN * 100)}% 차지하기 (지금 ${pct(land)})`,
      steps: [...LAND_NEWS, TERRITORY_WIN].map(x => ({ text: `땅의 ${Math.round(x * 100)}%`, done: land >= x })).concat({ text: `공방전에서 ${FINALE / 60}분 지키기`, done: civ.landHold >= FINALE }),
    },
    {
      kind: 'culture', name: '문화', share: culture * 0.7 + wonder * 0.15 + Math.min(1, civ.hold / FINALE) * 0.15, need: cultureNeed, ...(culture >= 1 && wonder >= 1 && { left: cultureLeft }),
      steps: [{ text: "'예술' 기술", done: knows(civ, 'arts') }, { text: '천년화톳대', done: wonder >= 1 }, { text: `문화 ${CULTURE.goal}`, done: culture >= 1 }, { text: `공방전에서 ${FINALE / 60}분 지키기`, done: civ.hold >= FINALE }],
    },
    {
      kind: 'science', name: '과학', share: tower * 0.2 + civ.observation * 0.8, need: starNeed, ...(civ.starStage === n && tower >= 1 && { left: starLeft }),
      steps: [{ text: "'달력' 기술", done: knows(civ, 'calendar') }, { text: '별바라기터', done: tower >= 1 }, ...OBSERVE.map((o, i) => ({ text: o.name, done: civ.observation >= (i + 1) / n - 1e-9 }))],
    },
  ];
}
/** 땅을 이만큼 차지하면 모두에게 알린다. */
const LAND_NEWS = [0.35, 0.45];

export function checkWinner(state: GameState, second: boolean): void {
  if (state.mode === 'duel') return;
  const alive = state.civs.filter(c => !c.wild && state.buildings.some(b => b.civId === c.id && b.type === 'hall'));
  const win = (id: number, why: string) => { state.winner = id; state.winReason = why; pushEvent(state, `${civName(state, id)}의 승리`, null, undefined, 'victory', id); };
  if (alive.length === 1) return win(alive[0].id, '마지막까지 불씨를 지켰습니다');
  if (second) for (const c of alive) {
    const share = tileShare(state, c.id);
    if (site(state, c.id, 'observatory') > 0) tell(state, c, '관측 시작', `${civName(state, c.id)}, 별바라기터를 짓기 시작했습니다`);
    stepLand(state, c, share); stepStars(state, c); stepCulture(state, c);
    if (c.landHold >= FINALE) return win(c.id, '대지 대부분을 터전으로 삼았습니다');
    if (c.observation >= 1) return win(c.id, '별을 모두 읽어 세상의 이치를 밝혔습니다');
    if (c.hold >= FINALE) return win(c.id, '천년화톳대의 불빛이 온 땅을 물들였습니다');
  }
  if (state.time >= MATCH_SECONDS) {
    const best = [...alive].sort((a, b) => tileShare(state, b.id) - tileShare(state, a.id))[0];
    if (best) win(best.id, '시간이 끝났을 때 가장 넓은 터전을 가졌습니다');
  }
}
