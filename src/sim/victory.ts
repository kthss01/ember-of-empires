import { HALLS_WIN, LAND, LATE, MATCH_SECONDS, TERRITORY_WIN } from './config';
import { isNight, lateness } from './clock';
import { ageOf } from './civs';
import { civName } from './combat';
import { costEntries, GOOD_NAMES, payCost } from './goods';
import { feastFor, feastProblem, holdFor, launchProblem, ROCKET, rocketProblem, stepFeast, stepRocket } from './finale';
import { atWar } from './law';
import { linkPower } from './links';
import type { Lookup } from './lookup';
import { gap } from './shape';
import { callSiege } from './siege';
import { levelPower, powerOf, train } from './stats';
import { knows } from './techs';
import { tileShare } from './territory';
import type { Building, BuildingType, Civ, Cost, GameState, Unit } from './types';
import { byCount, civCount, nearest, pushEvent } from './util';
import { stepBig, wonderRate } from './wonders';

export { FINALE } from './finale';
export { civCount } from './util';

export type VictoryKind = 'conquest' | 'land' | 'culture' | 'science';
/** need는 지금 해야 할 일 한 줄, steps는 거쳐야 할 일들, left는 마지막 버티기에 남은 초 */
export interface VictoryView { kind: VictoryKind; name: string; share: number; need: string; steps: { text: string; done: boolean }[]; left?: number }

/** 문화 승리에 필요한 문화와 1분에 쌓이는 양. relic은 살펴본 옛터 하나마다. arts부터 shell까지는 기술과 불가사의가 더하는 비율 */
export const CULTURE = { goal: 2900, monument: 4, stage: 9, wonder: 14, relic: 1.2, arts: 0.5, press: 0.2, broadcast: 0.25, tower: 0.2, shell: 0.15, /** 걸작이 무너졌을 때 남는 비율 */ fall: 0.6 };
/** 지금 이기는 데 필요한 땅의 비율(문명이 많을수록 낮다)과 문화. 막바지에는 낮아진다. */
export const landGoal = (time: number, civs: number): number => byCount(TERRITORY_WIN, civs) * (1 - lateness(time) * (1 - LATE.land));
export const cultureGoal = (time: number): number => Math.round(CULTURE.goal * (1 - lateness(time) * (1 - LATE.culture)));
/** 별바라기터에서 거치는 네 단계. 재료를 넣어야 시작한다. 다 읽어야 우주선의 길잡이 장치를 만들 수 있다. */
export const OBSERVE: { name: string; cost: Cost; seconds: number }[] = [
  { name: '하늘 그림 그리기', cost: { cloth: 14, plank: 12 }, seconds: 150 },
  { name: '별길 재기', cost: { bronze: 12, brick: 16 }, seconds: 170 },
  { name: '별돌 거울 갈기', cost: { steel: 10, gem: 4 }, seconds: 190 },
  { name: '마지막 별자리 읽기', cost: { gold: 100, gem: 4, powder: 6 }, seconds: 170 },
];
/** 밤, 직접 읽기, 배움터가 관측에 주는 배율 */
export const STARGAZE = { night: 1.6, reading: 1.8, academy: 0.1, /** 한 단계를 다 읽을 때마다 얻는 지식 */ knowledge: 60 };

const built = (state: GameState, civId: number, type: BuildingType): Building | undefined => state.buildings.find(b => b.civId === civId && b.type === type && b.progress >= 1);
const site = (state: GameState, civId: number, type: BuildingType): number => state.buildings.reduce((m, b) => (b.civId === civId && b.type === type ? Math.max(m, b.progress) : m), 0);

/** 1분에 쌓이는 문화. 넓은 땅일수록 멀리 퍼진다. */
export function cultureRate(state: GameState, civ: Civ): number {
  const power = (t: BuildingType) => state.buildings.reduce((n, b) => n + (b.civId === civ.id && b.type === t && b.progress >= 1 ? levelPower(b) * ageOf(state, b) * (1 + linkPower(state, b, 'culture')) : 0), 0);
  const more = (['arts', 'press', 'broadcast'] as const).reduce((n, t) => n + (knows(civ, t) ? CULTURE[t] : 0), 0) + (power('irontower') ? CULTURE.tower : 0) + (power('shellhouse') ? CULTURE.shell : 0);
  return (power('monument') * CULTURE.monument + power('stage') * CULTURE.stage + power('wonder') * CULTURE.wonder + civ.deeds.relics * CULTURE.relic + wonderRate(state, civ.id)) * (1 + more + LAND.culture * tileShare(state, civ.id));
}

// ---------- 별 읽기 ----------

/** 손이 닿는 별바라기터. 별을 다 읽었으면 없음 */
export const starNear = (L: Lookup, u: Unit): Building | null => nearest(L.buildings[u.civId], u.pos, 18, b => b.type === 'observatory' && b.progress >= 1 && gap(b, u.pos) < 2.4);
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
  tell(state, civ, '별터', `${civName(state, civ.id)}, 별바라기터를 완성했습니다. 별을 모두 읽으면 우주선의 길을 압니다`);
  if (waiting(civ) || civ.observation >= 1) return;
  const reading = state.units.some(u => u.hero && u.civId === civ.id && u.activity !== 'down' && state.time - u.workedAt < 1.5 && gap(tower, u.pos) < 2.6);
  const speed = (isNight(state.time) ? STARGAZE.night : 1) * (reading ? STARGAZE.reading : 1) * (1 + powerOf(state, civ.id, 'academy') * STARGAZE.academy);
  civ.observation = Math.min(civ.starStage / n, civ.observation + speed / OBSERVE[civ.starStage - 1].seconds / n);
  if (civ.starStage / n - civ.observation > 1e-9) return;
  civ.observation = civ.starStage / n; civ.knowledge += STARGAZE.knowledge;
  const all = civ.starStage === n;
  pushEvent(state, all ? `${civName(state, civ.id)}, 별을 모두 읽었습니다. 이제 우주선의 길잡이를 만들 수 있습니다` : `'${OBSERVE[civ.starStage - 1].name}'을(를) 마쳤습니다. 지식 +${STARGAZE.knowledge}`, all ? null : civ.id, undefined, 'victory', civ.id);
}

// ---------- 소식과 마지막 버티기 ----------

/** 한 번만 모두에게 알린다. */
function tell(state: GameState, civ: Civ, key: string, text: string): void {
  if (civ.told.includes(key)) return;
  civ.told.push(key);
  pushEvent(state, text, null, undefined, 'victory', civ.id);
}
/** 땅이 충분히 넓어지면 공방전에서 그만큼을 지켜야 한다. 도중에 땅을 잃으면 처음부터 */
function stepLand(state: GameState, civ: Civ, share: number): void {
  const name = civName(state, civ.id), goal = landGoal(state.time, civCount(state)), pct = Math.round(goal * 100);
  for (const x of LAND_NEWS) if (share >= x * goal && share < goal) tell(state, civ, `땅 ${x}`, `${name}, 땅의 ${Math.floor(share * 100)}%를 차지했습니다. ${pct}%가 되면 승리가 눈앞입니다`);
  if (share < goal) {
    if (!civ.told.includes('땅 가득')) return;
    civ.told = civ.told.filter(t => t !== '땅 가득'); civ.landHold = 0;
    pushEvent(state, `${name}의 땅이 ${pct}% 아래로 줄었습니다`, null, undefined, 'victory', civ.id);
    return;
  }
  // 넓은 땅에 불을 밝혀 이어야 하나의 터전이 된다. 정복을 뺀 세 승리는 모두 마지막 시대의 기술로 끝난다.
  if (!knows(civ, 'electric')) return tell(state, civ, '전기 없음', `${name}, 땅의 ${pct}%를 차지했습니다. '전기'로 온 땅에 불을 밝히면 승리가 눈앞입니다`);
  tell(state, civ, '땅 가득', `${name}, 땅의 ${pct}%에 불을 밝혔습니다. 공방전에서 ${holdFor(state.time)}초 지키면 이깁니다`);
  if (callSiege(state)) civ.landHold++;
}
/** 문화를 쌓고 걸작을 지킨다. 온누리 잔치를 끝까지 지켰으면 true */
function stepCulture(state: GameState, civ: Civ): boolean {
  civ.culture += cultureRate(state, civ) / 60;
  const name = civName(state, civ.id), wonder = built(state, civ.id, 'wonder'), goal = cultureGoal(state.time);
  if (wonder && !civ.told.includes('걸작 완성')) civ.told.push('걸작 완성');
  if (!wonder && civ.told.includes('걸작 완성')) {
    civ.told = civ.told.filter(t => !t.startsWith('걸작') && !t.startsWith('문화')); civ.culture *= CULTURE.fall;
    pushEvent(state, `${name}의 천년화톳대가 무너졌습니다. 쌓은 문화도 흩어졌습니다.`, null, undefined, 'victory', civ.id);
    return stepFeast(state, civ, undefined);
  }
  if (civ.culture >= goal / 2) tell(state, civ, '문화 절반', `${name}의 문화가 절반을 넘었습니다`);
  if (civ.culture >= goal && wonder) tell(state, civ, '문화 가득', `${name}의 문화가 가득 찼습니다. 온누리 잔치를 열고 지켜 내면 이깁니다`);
  return stepFeast(state, civ, wonder);
}

/** 화면에 보일 승리 네 가지의 진행도와 지금 할 일 */
export function victories(state: GameState, civId: number): VictoryView[] {
  const civ = state.civs[civId], land = tileShare(state, civId), pct = (n: number) => `${Math.floor(n * 100)}%`, hold = holdFor(state.time), waitWar = atWar(state) ? '' : '공방전이 시작되면 ';
  const foes = state.civs.filter(c => !c.wild && c.id !== civId), halls = foes.map(c => state.buildings.find(b => b.civId === c.id && b.type === 'hall')), standing = halls.filter(h => h).length;
  const goal = cultureGoal(state.time), wide = landGoal(state.time, civCount(state)), culture = Math.min(1, civ.culture / goal), wonder = site(state, civId, 'wonder'), tower = site(state, civId, 'observatory'), pad = site(state, civId, 'launchpad'), n = OBSERVE.length;
  const party = feastFor(state, civId), sung = civ.feastHold, feastLeft = Math.max(0, party - (sung ?? 0)), r = civ.rocket, parts = r?.parts ?? 0, countLeft = Math.max(0, hold - (r?.count ?? 0)), landLeft = Math.max(0, hold - civ.landHold);
  const cultureNeed = !knows(civ, 'arts') ? "'예술' 기술 배우기" : wonder === 0 ? '천년화톳대 터 닦기' : wonder < 1 ? `천년화톳대 짓기 (${pct(wonder)})`
    : sung !== undefined ? `${waitWar}천년화톳대를 ${feastLeft}초 지키기` : culture < 1 ? `문화 쌓기 (${Math.floor(civ.culture)}/${goal}, 1분에 ${Math.round(cultureRate(state, civ))})` : feastProblem(state, civId, goal) ?? '천년화톳대에서 온누리 잔치 열기';
  const waits = waiting(civ), stars = !knows(civ, 'calendar') ? "'달력' 기술 배우기" : tower === 0 ? '별바라기터 터 닦기' : tower < 1 ? `별바라기터 짓기 (${pct(tower)})`
    : waits ? starProblem(state, civId) ?? `별바라기터에서 '${OBSERVE[civ.starStage].name}' 시작하기` : `${OBSERVE[Math.max(0, civ.starStage - 1)].name} (${pct(civ.observation * n - civ.starStage + 1)})`;
  const ship = r?.go ? `${waitWar}발사대를 ${countLeft}초 지키기` : parts >= ROCKET.length ? launchProblem(state, civId) ?? '발사 준비 시작하기' : rocketProblem(state, civId) ?? `발사대에서 '${ROCKET[parts].name}' 만들기 (${pct((r?.work ?? 0) / ROCKET[parts].seconds)})`;
  const space = !knows(civ, 'rocketry') ? (civ.era < 4 ? "'번갯불' 시대를 열고 '로켓' 기술 배우기" : "'로켓' 기술 배우기") : pad === 0 ? '발사대 터 닦기' : pad < 1 ? `발사대 짓기 (${pct(pad)})` : ship;
  // 별을 덜 읽었어도 발사대가 있으면 만들 수 있는 부품부터 알려 준다.
  const scienceNeed = civ.observation >= 1 || (pad >= 1 && parts !== ROCKET.length - 1) ? space : stars;
  // 정복: 무너뜨려야 할 수(todo)만큼, 가장 많이 다친 화톳마루부터 센다.
  const fall = byCount(HALLS_WIN, foes.length + 1), rest = Math.max(0, fall - (civ.razed ?? 0)), late = state.time >= LATE.from, todo = Math.min(standing, Math.ceil(rest / (late ? LATE.halls : 1))), worn = halls.map(h => (h ? 1 - Math.min(1, h.hp / h.maxHp) * (1 - (h.scar ?? 0)) : 0)).sort((a, b) => b - a).slice(0, todo).reduce((a, b) => a + b, 0);
  return [
    { kind: 'conquest', name: '정복', share: foes.length ? (fall - rest + (todo ? (worn / todo) * rest : rest)) / fall : 0, need: `공방전에서 상대 화톳마루${fall > 1 ? ` ${todo}곳` : ''} 무너뜨리기. ${todo > 1 ? `${LATE.from / 60}분부터는 1곳이면 되고, 넷째 공방전부터 더 크게 다칩니다` : '넷째 공방전부터 더 크게 다치고, 입힌 피해의 일부는 고쳐지지 않습니다'}`, steps: [...foes.map((c, i) => ({ text: `${civName(state, c.id)}의 화톳마루${halls[i]?.scar ? ` (상처 ${pct(halls[i]!.scar!)})` : ''}`, done: !halls[i] })), ...(fall > 1 ? [{ text: `우리 손으로 무너뜨리기 ${Math.min(fall, civ.razed ?? 0)}/${fall}`, done: (civ.razed ?? 0) >= fall }] : [])] },
    {
      kind: 'land', name: '터전', share: Math.min(1, land / wide) * 0.75 + (knows(civ, 'electric') ? 0.05 : 0) + Math.min(1, civ.landHold / hold) * 0.2, ...(land >= wide && knows(civ, 'electric') && { left: landLeft }),
      need: land >= wide ? (knows(civ, 'electric') ? `${waitWar}넓힌 땅을 ${landLeft}초 지키기` : civ.era < 4 ? "'번갯불' 시대를 열고 '전기' 기술 배우기" : "'전기' 기술 배우기") : `땅의 ${Math.round(wide * 100)}% 차지하기 (지금 ${pct(land)})`,
      steps: [...LAND_NEWS.map(x => x * wide), wide].map(x => ({ text: `땅의 ${Math.round(x * 100)}%`, done: land >= x })).concat({ text: "'전기' 기술", done: knows(civ, 'electric') }, { text: `공방전에서 ${hold}초 지키기`, done: civ.landHold >= hold }),
    },
    {
      kind: 'culture', name: '문화', share: culture * 0.6 + wonder * 0.15 + (knows(civ, 'broadcast') ? 0.05 : 0) + Math.min(1, (sung ?? 0) / party) * 0.2, need: cultureNeed, ...(sung !== undefined && { left: feastLeft }),
      steps: [{ text: "'예술' 기술", done: knows(civ, 'arts') }, { text: '천년화톳대', done: wonder >= 1 }, { text: `문화 ${goal}`, done: culture >= 1 }, { text: "'전파' 기술", done: knows(civ, 'broadcast') }, { text: `온누리 잔치를 ${party}초 지키기`, done: (sung ?? 0) >= party }],
    },
    {
      kind: 'science', name: '과학', share: tower * 0.1 + civ.observation * 0.3 + pad * 0.1 + (parts / ROCKET.length) * 0.3 + Math.min(1, (r?.count ?? 0) / hold) * 0.2, need: scienceNeed, ...(r?.go && { left: countLeft }),
      steps: [{ text: '별바라기터', done: tower >= 1 }, { text: `별 읽기 ${Math.floor(civ.observation * n + 1e-6)}/${n}`, done: civ.observation >= 1 }, { text: '발사대', done: pad >= 1 }, ...ROCKET.map((o, i) => ({ text: o.name, done: parts > i })), { text: `초읽기 ${hold}초`, done: (r?.count ?? 0) >= hold }],
    },
  ];
}
/** 이기는 데 필요한 땅을 이만큼 채우면 모두에게 알린다. */
const LAND_NEWS = [0.7, 0.85];
/** 네 승리 가운데 가장 많이 나아간 값. 시간이 끝났을 때 이긴 쪽을 가린다. */
export const standingOf = (state: GameState, civId: number): VictoryView => victories(state, civId).reduce((a, b) => (b.share > a.share ? b : a));

export function checkWinner(state: GameState, second: boolean): void {
  if (state.mode === 'duel' || state.mode === 'sandbox') return;
  const alive = state.civs.filter(c => !c.wild && state.buildings.some(b => b.civId === c.id && b.type === 'hall'));
  const win = (id: number, why: string) => { state.winner = id; state.winReason = why; pushEvent(state, `${civName(state, id)}의 승리`, null, undefined, 'victory', id); };
  if (alive.length === 1) return win(alive[0].id, '마지막까지 불씨를 지켰습니다');
  const fall = byCount(HALLS_WIN, civCount(state));
  for (const c of alive) {
    if ((c.razed ?? 0) >= fall) return win(c.id, '공방전에서 상대 화톳마루를 무너뜨렸습니다');
    if (c.razed) tell(state, c, `정복 ${c.razed}`, `${civName(state, c.id)}, 화톳마루 ${c.razed}곳을 무너뜨렸습니다. ${fall - c.razed}곳을 더 무너뜨리면 이깁니다`);
  }
  if (second) {
    stepBig(state);
    if (state.time >= LATE.from && state.time < LATE.from + 1.5 && !state.events.some(e => e.kind === 'late')) pushEvent(state, `막바지입니다. 이제부터 ${(LATE.to - LATE.from) / 60}분 동안 모든 승리의 문턱이 조금씩 낮아집니다.${fall > 1 ? ' 상대 화톳마루는 한 곳만 무너뜨려도 이깁니다.' : ''}`, null, undefined, 'late');
    for (const c of alive) {
      if (site(state, c.id, 'observatory') > 0) tell(state, c, '관측 시작', `${civName(state, c.id)}, 별바라기터를 짓기 시작했습니다`);
      stepLand(state, c, tileShare(state, c.id)); stepStars(state, c);
      const sung = stepCulture(state, c), flown = stepRocket(state, c);
      if (c.landHold >= holdFor(state.time)) return win(c.id, '대지 대부분을 터전으로 삼았습니다');
      if (flown) return win(c.id, '우주선을 쏘아 올려 별에 닿았습니다');
      if (sung) return win(c.id, '온누리 잔치의 노래가 온 땅을 물들였습니다');
    }
  }
  if (state.time >= MATCH_SECONDS) {
    // 하던 일을 끝까지 하게, 땅만이 아니라 승리에 가장 가까운 쪽이 이긴다. 같으면 땅이 넓은 쪽
    const best = alive.map(c => ({ c, v: standingOf(state, c.id), land: tileShare(state, c.id) })).sort((a, b) => b.v.share - a.v.share || b.land - a.land)[0];
    if (best) win(best.c.id, `시간이 끝났을 때 ${best.v.name} 승리에 가장 가까웠습니다 (${Math.floor(best.v.share * 100)}%)`);
  }
}
