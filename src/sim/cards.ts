import { changeJob as wearJob } from './bag';
import { note } from './combat';
import { HERO } from './config';
import { CARD_IDS, CARDS, CIV_SUIT, LAYERS, MAX_LAYER, SKILL_LAYERS, SUIT_IDS, SUITS, type CardKey, type CardSpec } from './card-list';
import { SKILL_LEVEL, skillsFor } from './items';
import { ownerAt } from './law';
import { lookup } from './lookup';
import { gap } from './shape';
import { skillWait } from './skills';
import { level, weaponOf } from './stats';
import { byFire } from './survival';
import type { CardBoard, CardBook, CardId, CardOffer, CardSkill, Command, GameState, Job, OfferFrom, SkillId, Suit, Unit, Vec2 } from './types';
import { dist, random } from './util';

// 캐릭터 레벨, 부직업, 카드. 카드의 표는 card-list.ts, 까닭은 docs/12-skills-and-cards.md에 있다.
// 여기서 능력치를 직접 바꾸지 않는다. stats.ts, skills.ts, combat.ts가 아래의 읽는 함수를 부른다.

export const LEVEL = {
  /** 다음 레벨까지 드는 양: base + step × 지금 레벨. max부터는 그릇이 커지지 않고 카드만 나온다. */
  base: 40, step: 8, max: 30, /** 레벨마다 오르는 체력 */ hp: 2,
  /** 작은 야영지, 다른 문명의 사람, 나보다 높은 사람을 쓰러뜨리면 그릇이 차는 양 */
  camp: 25, fell: 25, fellHigher: 50, /** 같은 사람은 이 초마다 한 번 */ fellRest: 120,
  /** 가장 높은 사람보다 이만큼 넘게 낮으면 그릇이 빨리 찬다. */
  behind: [{ gap: 8, boost: 1.5 }, { gap: 4, boost: 1.25 }],
};
/** 몸 칸이 열리는 캐릭터 레벨, 직업 칸이 열리는 직업 단계 */
export const BODY_LEVEL = [1, 8, 16], JOB_RANK = [1, 3, 5];
/** 부직업을 두는 데 드는 단계, 붙는 솜씨의 몫, 부직업과 다른 직업의 일을 할 때 쌓이는 숙련, 늦게 배우는 직업의 배율, 들에서 맞바꾸는 간격 */
export const SIDE = { main: 3, side: 2, share: 0.5, train: 0.7, other: 0.4, late: 1.5, rest: 30 };
export const OFFER = { size: 3, gold: 15, goldEra: 10, gem: 1, /** 함께 한 것으로 치는 거리 */ near: 32 };
/** 받는 피해를 줄이는 카드와 결을 모두 더해도 이만큼까지 */
export const GUARD_MAX = 0.15;
const GRADE_WEIGHT: Record<'plain' | 'fort', [number, number, number]> = { plain: [60, 30, 10], fort: [35, 40, 25] };
const WEIGHT = { job: 3, own: 1.6, suit: 1.4, civ: 2 };
const JOB_IDS: Job[] = ['gatherer', 'builder', 'crafter', 'soldier'];
/** '스친 바람'이 이어지는 초, '되돌려 받기'의 간격, '사냥의 끝'이 줄이는 초, 끝까지와 집 지킴이의 조건 */
export const TRIGGER = { gust: 3, returnRest: 5, hunt: 2, last: 0.35, keeper: 12, ranks: 8, ranksMax: 3 };

export const newBook = (): CardBook => ({ level: 1, pot: 0, work: {}, held: [], own: {}, boards: {}, skills: [], offers: [], side: null, swapAt: 0 });

// ---------- 레벨과 직업 ----------

/** 캐릭터 레벨. 직업 단계는 stats.ts의 level이다. */
export const heroLevel = (u: Unit): number => u.cards?.level ?? 1;
/** 다음 레벨까지 그릇을 채우는 양 */
export const potSize = (lv: number): number => LEVEL.base + LEVEL.step * Math.min(LEVEL.max, lv);
/** 두 직업의 단계가 부직업을 둘 만한가 */
const paired = (u: Unit, a: Job, b: Job): boolean => { const x = level(u, a), y = level(u, b); return a !== b && Math.max(x, y) >= SIDE.main && Math.min(x, y) >= SIDE.side; };
/** 지금 솜씨가 붙는 부직업. 정해 두었어도 단계가 모자란 직업으로 바꾸면 쉰다. */
export const sideOf = (u: Unit): Job | null => { const s = u.cards?.side; return s && paired(u, u.job, s) ? s : null; };
/** 이 직업의 솜씨가 얼마나 붙는가: 주직업 1, 부직업 절반, 아니면 0 */
export const jobShare = (u: Unit, job: Job): number => (u.job === job ? 1 : sideOf(u) === job ? SIDE.share : 0);
/** 일한 만큼 그릇을 채우고, 숙련에 곱할 값을 돌려준다 (stats.ts의 train). 레벨은 stepCards가 올린다. */
export function learn(u: Unit, job: Job, points: number): number {
  const b = u.cards, side = sideOf(u);
  if (b) { b.pot += points * (b.boost ?? 1); b.work[job] = (b.work[job] ?? 0) + points; }
  const share = u.job === job ? 1 : side === job ? SIDE.train : SIDE.other;
  return share * (share > SIDE.other && JOB_IDS.some(j => level(u, j) > level(u, job)) ? SIDE.late : 1);
}
/** 직업을 바꾼다. 그 직업에 꽂아 둔 판이 펼쳐지고, 처음이면 몸 칸을 앞 직업에서 베껴 온다. */
export function changeJob(u: Unit, job: Job): void {
  const b = u.cards, from = u.job;
  if (job === from) return;
  u.job = job;
  if (!b) return;
  if (b.side === job) b.side = from; // 부직업으로 바꾸면 주직업과 자리를 바꾼다.
  if (!b.boards[job]) b.boards[job] = { body: [...(b.boards[from]?.body ?? [])], job: [] };
}

// ---------- 칸 ----------

export const bodySlots = (u: Unit): number => BODY_LEVEL.filter(n => heroLevel(u) >= n).length;
export const jobSlots = (u: Unit, job: Job = u.job): number => JOB_RANK.filter(n => level(u, job) >= n).length;
const EMPTY: CardBoard = { body: [], job: [] };
export const boardOf = (u: Unit, job: Job = u.job): CardBoard => u.cards?.boards[job] ?? EMPTY;
export const layerOf = (u: Unit, id: CardId): number => u.cards?.own[id] ?? 0;
/** 직업 카드를 이 직업의 판 index번째 칸에 꽂을 수 있는가. 첫 칸은 그 직업의 것만, 나머지는 짝이 되는 직업의 것도 된다. */
const jobFits = (u: Unit, spec: CardSpec, job: Job, index: number): boolean => {
  if (spec.job === job) return true;
  const side = sideOf(u), mate = job === u.job ? side : job === side ? u.job : null;
  return index > 0 && spec.job === mate;
};
/** 이 스킬 카드가 지금 손에 맞는가 */
export const skillFits = (u: Unit, spec: CardSpec, job: Job = u.job): boolean => spec.kind === 'skill' && spec.job === job && (job !== 'soldier' || spec.weapon === weaponOf(u));
/** 이 자리에 골라 둔 스킬 카드. 없으면 처음 스킬을 쓴다. */
export const cardSkill = (u: Unit, slot: number): CardSkill | undefined => u.cards?.skills.find(id => CARDS[id].slot === slot && skillFits(u, CARDS[id]));
/** 스킬 카드의 겹이 곱하는 값. 처음 스킬은 1 */
export const skillPower = (u: Unit, id: SkillId): number => (id in CARDS ? SKILL_LAYERS[Math.max(1, layerOf(u, id as CardSkill)) - 1] : 1);

const NONE: CardId[] = [];
/** 지금 꽂혀서 힘을 내는 카드 */
export function activeCards(u: Unit): CardId[] {
  const b = u.cards;
  if (!b) return NONE;
  const out: CardId[] = [], board = b.boards[u.job];
  for (const id of b.skills) if (skillFits(u, CARDS[id]) && level(u) >= SKILL_LEVEL[CARDS[id].slot!]) out.push(id);
  if (board) {
    for (let i = 0, n = bodySlots(u); i < n; i++) { const id = board.body[i]; if (id) out.push(id); }
    for (let i = 0, n = jobSlots(u); i < n; i++) { const id = board.job[i]; if (id && jobFits(u, CARDS[id], u.job, i)) out.push(id); }
  }
  return out;
}
export const suitCount = (ids: readonly CardId[], suit: Suit): number => ids.reduce((n, id) => n + (CARDS[id].suit === suit ? 1 : 0), 0);
/** 꽂은 카드와 결이 주는 값의 합. 능력치는 모두 stats.ts가 이것으로 읽는다. */
export function cardSum(u: Unit, key: CardKey): number {
  if (!u.cards) return 0;
  const on = activeCards(u);
  if (!on.length) return 0;
  let n = 0;
  for (const id of on) { const v = CARDS[id].gives?.[key]; if (v) n += v * LAYERS[layerOf(u, id) - 1]; }
  if (on.length > 1) for (const s of SUIT_IDS) { const spec = SUITS[s], v2 = spec.two[key], v4 = spec.four[key]; if (v2 || v4) { const c = suitCount(on, s); n += c >= 4 ? v4 ?? 0 : c >= 2 ? v2 ?? 0 : 0; } }
  return n;
}

// ---------- 어떤 때에만 붙는 값 ----------

const atHome = (s: GameState, u: Unit): boolean => ownerAt(s, u.pos) === u.civId;
const when = (u: Unit, key: CardKey, ok: () => boolean): number => { const n = cardSum(u, key); return n && ok() ? n : 0; };
/** 때리는 사람의 형편만 보고 더하는 피해 */
export const cardDamage = (s: GameState, u: Unit): number => (u.cards ? cardSum(u, 'damage') + when(u, 'graze', () => s.time < (u.cards!.gustUntil ?? 0)) + when(u, 'laststand', () => u.hp < u.maxHp * TRIGGER.last) + when(u, 'beacon', () => atHome(s, u)) : 0);
/** 맞는 사람의 형편을 보고 곱하는 피해 */
export const cardStrike = (s: GameState, by: Unit, foe: Unit): number => (by.cards ? 1 + when(by, 'pounce', () => foe.act?.kind === 'stagger') + when(by, 'snare', () => s.time < foe.slow.until) : 1);
/** 받는 피해에서 빼는 비율. 장비의 막기와 따로 곱한다. */
export function cardGuard(s: GameState, u: Unit): number {
  if (!u.cards) return 0;
  const wall = cardSum(u, 'ranks');
  return Math.min(GUARD_MAX, cardSum(u, 'guard') + when(u, 'keeper', () => s.buildings.some(b => b.civId === u.civId && b.progress >= 1 && gap(b, u.pos) < TRIGGER.keeper))
    + (wall ? wall * Math.min(TRIGGER.ranksMax, s.units.filter(x => x !== u && x.civId === u.civId && x.activity !== 'down' && dist(x.pos, u.pos) < TRIGGER.ranks).length) : 0));
}
export const cardRegen = (u: Unit): number => (u.cards ? cardSum(u, 'regen') + when(u, 'warmth', () => u.hp < u.maxHp * 0.5) + when(u, 'mending', () => u.activity === 'build') : 0);
export const cardSpeed = (u: Unit): number => cardSum(u, 'speed') + when(u, 'loaded', () => !!u.carry);
export const cardGather = (s: GameState, u: Unit): number => cardSum(u, 'gather') + when(u, 'flood', () => atHome(s, u));

// ---------- 싸우다 일어나는 일 (combat.ts가 부른다) ----------

function mend(s: GameState, u: Unit, share: number): void {
  const n = Math.min(u.maxHp - u.hp, u.maxHp * share);
  if (n <= 0 || u.activity === 'down') return;
  u.hp += n; note(s, { at: u.pos, kind: 'heal', amount: Math.round(n), by: u.id, to: u.id });
}
export function onDodge(s: GameState, u: Unit): void { if (cardSum(u, 'graze')) u.cards!.gustUntil = s.time + TRIGGER.gust; }
export function onParry(s: GameState, u: Unit): void {
  const n = cardSum(u, 'return');
  if (n && s.time >= (u.cards!.returnAt ?? 0)) { u.cards!.returnAt = s.time + TRIGGER.returnRest; mend(s, u, n); }
}
export function onFell(s: GameState, by: Unit, foe: Unit): void {
  const b = by.cards, n = cardSum(by, 'hunt');
  if (!b || by.activity === 'down') return;
  if (n) { mend(s, by, n); for (const id of Object.keys(by.ready) as SkillId[]) by.ready[id]! -= TRIGGER.hunt; }
  if (foe.kind !== 'hero' || s.time < (b.fells?.[foe.id] ?? -LEVEL.fellRest) + LEVEL.fellRest) return;
  (b.fells ??= {})[foe.id] = s.time;
  fill(by, 'soldier', heroLevel(foe) > heroLevel(by) ? LEVEL.fellHigher : LEVEL.fell);
}
const fill = (u: Unit, job: Job, n: number): void => { const b = u.cards; if (b) { b.pot += n * (b.boost ?? 1); b.work[job] = (b.work[job] ?? 0) + n; } };

// ---------- 카드가 나오는 길 ----------

/** 이 사람에게 나올 수 있는 카드인가 */
function mayDraw(s: GameState, u: Unit, id: CardId): boolean {
  const c = CARDS[id], civ = s.civs[u.civId];
  return layerOf(u, id) < MAX_LAYER && (c.era ?? 0) <= civ.era && (!c.civ || c.civ === civ.factionId) && (!c.weapon || u.cards!.held.includes(c.weapon) || weaponOf(u) === c.weapon);
}
/** 지금 직업에서 바로 쓸 수 있는가 */
export const usable = (u: Unit, id: CardId): boolean => { const c = CARDS[id]; return c.kind === 'body' || (c.kind === 'skill' ? skillFits(u, c) : c.job === u.job || c.job === sideOf(u)); };
function weightOf(s: GameState, u: Unit, id: CardId, from: OfferFrom, busy: Job | null): number {
  const c = CARDS[id], side = sideOf(u), civ = s.civs[u.civId].factionId;
  const handy = c.job !== undefined && (c.job === busy || (c.kind === 'skill' && (skillFits(u, c) || (side !== null && skillFits(u, c, side)))));
  return GRADE_WEIGHT[from === 'fort' ? 'fort' : 'plain'][c.grade] * (handy ? WEIGHT.job : 1) * (layerOf(u, id) ? WEIGHT.own : 1) * (c.suit === CIV_SUIT[civ] ? WEIGHT.suit : 1) * (c.civ ? WEIGHT.civ : 1);
}
/** 서로 다른 카드를 n장까지 뽑는다. 첫 장은 지금 직업에서 쓸 수 있는 것이고, 시대를 열 때는 귀함이다. */
function draw(s: GameState, u: Unit, n: number, from: OfferFrom, skip: readonly CardId[] = []): CardId[] {
  const work = u.cards!.work, busy = JOB_IDS.reduce<Job | null>((m, j) => ((work[j] ?? 0) > (m ? work[m] ?? 0 : 0) ? j : m), null) ?? u.job;
  const pool = CARD_IDS.filter(id => !skip.includes(id) && mayDraw(s, u, id)), out: CardId[] = [];
  const pick = (ok: (id: CardId) => boolean): boolean => {
    const list = pool.filter(id => !out.includes(id) && ok(id)), weights = list.map(id => weightOf(s, u, id, from, busy));
    if (!list.length) return false;
    let r = random(s) * weights.reduce((x, y) => x + y, 0), i = 0;
    while (i < list.length - 1 && (r -= weights[i]) >= 0) i++;
    out.push(list[i]);
    return true;
  };
  if (from === 'era' && n === OFFER.size) pick(id => CARDS[id].grade === 2 && usable(u, id));
  if (!out.length) pick(id => usable(u, id));
  while (out.length < n && pick(() => true));
  return out;
}
/** 고를 거리를 하나 준다. 더 모을 카드가 없으면 금으로 준다. */
export function deal(s: GameState, u: Unit, from: OfferFrom): void {
  const b = u.cards;
  if (!b) return;
  const cards = draw(s, u, OFFER.size, from);
  if (cards.length) b.offers.push({ cards, from }); else s.civs[u.civId].stock.gold += offerGold(s, u);
}
export const offerGold = (s: GameState, u: Unit): number => OFFER.gold + OFFER.goldEra * s.civs[u.civId].era;
const together = (s: GameState, civId: number, at: Vec2): Unit[] => s.units.filter(u => u.cards && u.civId === civId && u.activity !== 'down' && dist(u.pos, at) < OFFER.near);
/** 야영지를 턴 곁의 우리 편 모두에게. 작은 곳은 그릇을 채우고, 소굴과 요새는 바로 고르게 한다. */
export function campCards(s: GameState, campLevel: number, civId: number, at: Vec2): void {
  for (const u of together(s, civId, at)) if (campLevel === 1) fill(u, 'soldier', LEVEL.camp); else deal(s, u, campLevel >= 3 ? 'fort' : 'den');
}
export function relicCards(s: GameState, civId: number, at: Vec2): void { for (const u of together(s, civId, at)) deal(s, u, 'relic'); }
export function eraCards(s: GameState, civId: number): void { for (const u of s.units) if (u.cards && u.civId === civId) deal(s, u, 'era'); }

/** 레벨 올리기와 들어 본 무기 (1초에 한 번) */
export function stepCards(s: GameState): void {
  if (s.mode !== 'match') return;
  const folk = s.units.filter(u => u.cards), top = folk.reduce((m, u) => Math.max(m, heroLevel(u)), 1);
  for (const u of folk) {
    const b = u.cards!, w = weaponOf(u);
    if (u.gear.weapon && !b.held.includes(w)) b.held.push(w);
    const boost = LEVEL.behind.find(x => top - b.level > x.gap)?.boost;
    if (boost) b.boost = boost; else delete b.boost;
    while (b.pot >= potSize(b.level)) {
      b.pot -= potSize(b.level);
      if (b.level < LEVEL.max) b.level++;
      deal(s, u, 'level');
      b.work = {};
    }
  }
}

// ---------- 꽂기 ----------

const calm = (s: GameState, u: Unit): boolean => s.time - u.foughtAt >= HERO.calm;
/** 꽂은 것을 바꾸거나 뺄 수 있는 자리인가. 연습에서는 어디서든 된다. */
export const mayRefit = (s: GameState, u: Unit): boolean => s.mode !== 'match' || byFire(lookup(s), u);
const AWAY = '우리 불 곁에서 바꿀 수 있습니다', BUSY = '싸움이 끝난 뒤에 할 수 있습니다';
const writable = (u: Unit, job: Job): CardBoard => (u.cards!.boards[job] ??= { body: [], job: [] });
const at = (list: (CardId | null)[], i: number): CardId | null => list[i] ?? null;
/** 뒤쪽 칸에 꽂아도 앞이 빈 채로 남지 않게 null로 채운다. */
const put = (list: (CardId | null)[], i: number, id: CardId | null): void => { while (list.length <= i) list.push(null); list[i] = id; };
/** 새로 쓰게 된 스킬은 기다리는 시간을 다 채운 뒤에 쓴다. */
const cool = (s: GameState, u: Unit, id: SkillId): void => { u.ready[id] = Math.max(u.ready[id] ?? 0, s.time + skillWait(u, id)); };

/** 이 카드를 이 판에 꽂을 수 없는 이유와, 꽂을 칸. index가 없으면 빈 칸을 찾는다. */
export function slotProblem(s: GameState, u: Unit, id: CardId, index?: number, job: Job = u.job): { why: string } | { index: number; old: CardId | null } {
  const c = CARDS[id];
  if (!c || !layerOf(u, id)) return { why: '가지지 않은 카드입니다' };
  if (!calm(s, u)) return { why: BUSY };
  if (c.kind === 'skill') {
    const old = u.cards!.skills.find(x => x !== id && CARDS[x].slot === c.slot && CARDS[x].job === c.job && CARDS[x].weapon === c.weapon) ?? null;
    return u.cards!.skills.includes(id as CardSkill) ? { why: '이미 꽂은 카드입니다' } : old && !mayRefit(s, u) ? { why: AWAY } : { index: c.slot!, old };
  }
  const list = boardOf(u, job)[c.kind], open = c.kind === 'body' ? bodySlots(u) : jobSlots(u, job), fits = (i: number) => c.kind === 'body' || jobFits(u, c, job, i);
  if (index === undefined) {
    if (list.slice(0, open).includes(id)) return { why: '이미 꽂은 카드입니다' };
    for (let i = 0; i < open; i++) if (!at(list, i) && fits(i)) return { index: i, old: null };
    return { why: c.kind === 'job' && !fits(1) ? '이 직업의 판에는 꽂을 수 없습니다' : '빈 칸이 없습니다' };
  }
  if (index < 0 || index >= open) return { why: c.kind === 'body' ? (BODY_LEVEL[index] ? `${BODY_LEVEL[index]}레벨에 열리는 칸입니다` : '없는 칸입니다') : JOB_RANK[index] ? `직업 ${JOB_RANK[index]}단계에 열리는 칸입니다` : '없는 칸입니다' };
  if (!fits(index)) return { why: c.kind === 'job' && fits(1) ? '첫 칸에는 이 직업의 카드만 꽂습니다' : '이 직업의 판에는 꽂을 수 없습니다' };
  const old = at(list, index);
  if (old === id) return { why: '이미 꽂은 카드입니다' };
  return (old || list.includes(id)) && !mayRefit(s, u) ? { why: AWAY } : { index, old };
}
function slot(s: GameState, u: Unit, id: CardId, index: number | undefined, job: Job): string | null {
  const r = slotProblem(s, u, id, index, job), c = CARDS[id], b = u.cards!;
  if ('why' in r) return r.why;
  if (c.kind === 'skill') { b.skills = [...b.skills.filter(x => x !== r.old), id as CardSkill]; cool(s, u, id as CardSkill); return null; }
  const list = writable(u, job)[c.kind], was = list.indexOf(id);
  if (was >= 0) list[was] = r.old && (c.kind === 'body' || jobFits(u, CARDS[r.old], job, was)) ? r.old : null; // 이미 꽂은 것을 옮기면 서로 자리를 바꾼다.
  put(list, r.index, id);
  return null;
}
function clear(s: GameState, u: Unit, id: CardId, job: Job): string | null {
  const c = CARDS[id], b = u.cards!;
  if (!calm(s, u)) return BUSY;
  if (!mayRefit(s, u)) return AWAY;
  if (c.kind === 'skill') {
    if (!b.skills.includes(id as CardSkill)) return '꽂지 않은 카드입니다';
    b.skills = b.skills.filter(x => x !== id);
    if (c.job !== 'soldier' || c.weapon) cool(s, u, skillsFor(c.job!, c.weapon ?? 'blade')[c.slot!]);
    return null;
  }
  const list = boardOf(u, job)[c.kind], i = list.indexOf(id);
  if (i < 0) return '꽂지 않은 카드입니다';
  list[i] = null;
  return null;
}

/** 이 카드가 지금 이 사람에게 얼마나 쓸모 있는가. '좋은 대로 꽂기'와 AI가 함께 쓴다. */
export function cardWorth(u: Unit, id: CardId, layer = layerOf(u, id)): number {
  const c = CARDS[id], fight = jobShare(u, 'soldier'), n = c.kind === 'skill' ? SKILL_LAYERS : LAYERS, value = [1, 1.2, 1.35][c.grade] * n[Math.max(1, Math.min(MAX_LAYER, layer)) - 1];
  if (c.kind === 'job') return value * (c.job === u.job ? 1.2 : 0.6 * (c.job === sideOf(u) ? 1 : 0));
  if (c.kind === 'skill') return value * (skillFits(u, c) ? 1 : 0);
  if (id === 'flood') return value * (0.3 + jobShare(u, 'gatherer'));
  return value * (c.war ? 0.35 + 0.8 * fight : id === 'hands' ? 0.8 : 1);
}
/** 결의 덤에 가까워지는 만큼 */
export const suitPull = (on: readonly CardId[], id: CardId): number => { const n = suitCount(on, CARDS[id].suit) + 1; return n === 2 || n === 4 ? 0.4 : n === 3 ? 0.15 : 0; };
/** 빈 칸을 채운다. 불 곁이면 판을 처음부터 다시 짠다. 골라 둔 스킬은 그대로 둔다. match가 false면 결을 보지 않는다. */
export function autoFill(s: GameState, u: Unit, match = true): string | null {
  const b = u.cards!;
  if (!calm(s, u)) return BUSY;
  const board = writable(u, u.job), before = JSON.stringify([board, b.skills]);
  for (let i = 0; i < SKILL_LEVEL.length; i++) if (!cardSkill(u, i)) {
    const best = (Object.keys(b.own) as CardId[]).find(id => CARDS[id].slot === i && skillFits(u, CARDS[id]));
    if (best) slot(s, u, best, undefined, u.job);
  }
  if (mayRefit(s, u)) { board.body = []; board.job = []; }
  const open = { body: bodySlots(u), job: jobSlots(u) }, on = activeCards(u).slice(), all = (Object.keys(b.own) as CardId[]).filter(id => CARDS[id].kind !== 'skill');
  // 첫 직업 칸은 그 직업의 카드만 받으므로 칸 차례대로 가장 좋은 것을 고른다.
  for (const [kind, i] of [['job', 0], ['body', 0], ['job', 1], ['body', 1], ['job', 2], ['body', 2]] as const) {
    if (i >= open[kind] || at(board[kind], i)) continue;
    let best: CardId | null = null, most = 0;
    for (const id of all) {
      if (CARDS[id].kind !== kind || on.includes(id) || (kind === 'job' && !jobFits(u, CARDS[id], u.job, i))) continue;
      const n = cardWorth(u, id) + (match ? suitPull(on, id) : 0);
      if (n > most) { most = n; best = id; }
    }
    if (best) { put(board[kind], i, best); on.push(best); }
  }
  return JSON.stringify([board, b.skills]) === before ? '지금이 가장 좋습니다' : null;
}

// ---------- 명령 ----------

function take(s: GameState, u: Unit, offer: CardOffer, index: number): string | null {
  const b = u.cards!, id = offer.cards[index];
  if (!id) return '없는 카드입니다';
  if (layerOf(u, id) >= MAX_LAYER) return '이미 세 겹을 다 쌓았습니다';
  b.offers.shift();
  const n = (b.own[id] = layerOf(u, id) + 1);
  // 세 겹이 찬 카드가 뒤에 기다리는 석 장에 있으면 다른 것으로 바꾼다.
  if (n >= MAX_LAYER) for (const o of [...b.offers]) if (o.cards.includes(id)) {
    const other = draw(s, u, 1, o.from, o.cards)[0];
    if (other) o.cards[o.cards.indexOf(id)] = other; else o.cards = o.cards.filter(x => x !== id);
    if (!o.cards.length) { b.offers.splice(b.offers.indexOf(o), 1); s.civs[u.civId].stock.gold += offerGold(s, u); }
  }
  // 맞는 빈 칸이 있으면 바로 꽂아, 고른 것을 곧장 써 보게 한다.
  if (n === 1 && usable(u, id)) slot(s, u, id, undefined, u.job);
  return null;
}
export function cardCommand(s: GameState, u: Unit, cmd: Command): string | null | undefined {
  if (cmd.type !== 'card' && cmd.type !== 'sideJob' && cmd.type !== 'swapJob') return undefined;
  const b = u.cards;
  if (!b) return '카드를 쓸 수 없습니다';
  if (cmd.type === 'swapJob') {
    const side = sideOf(u);
    if (!side) return '부직업을 먼저 정해야 합니다';
    if (!calm(s, u)) return BUSY;
    if (s.time < b.swapAt) return `${Math.ceil(b.swapAt - s.time)}초 뒤에 맞바꿀 수 있습니다`;
    wearJob(s, u, side); b.swapAt = s.time + SIDE.rest;
    return null;
  }
  if (cmd.type === 'sideJob') {
    if (!calm(s, u)) return BUSY;
    if (s.mode !== 'duel' && !nearHall(s, u)) return '화톳마루 가까이에서 바꿀 수 있습니다';
    if (cmd.job === null) { b.side = null; return null; }
    if (cmd.job === u.job) return '주직업과 다른 직업을 골라야 합니다';
    if (level(u) < SIDE.main) return `지금 직업이 ${SIDE.main}단계가 되면 부직업을 둘 수 있습니다`;
    if (level(u, cmd.job) < SIDE.side) return `${SIDE.side}단계가 넘은 직업만 부직업으로 둘 수 있습니다`;
    b.side = cmd.job;
    return null;
  }
  const offer = b.offers[0], job = cmd.job ?? u.job, civ = s.civs[u.civId];
  switch (cmd.act) {
    case 'pick': return offer ? take(s, u, offer, cmd.index ?? -1) : '고를 카드가 없습니다';
    case 'gold':
      if (!offer) return '고를 카드가 없습니다';
      b.offers.shift(); civ.stock.gold += offerGold(s, u);
      note(s, { at: u.pos, kind: 'gain', amount: offerGold(s, u), by: u.id, to: u.id, good: 'gold' });
      return null;
    case 'reroll': {
      if (!offer) return '고를 카드가 없습니다';
      if (civ.stock.gem < OFFER.gem) return '별돌이 모자랍니다';
      const gone = [...(offer.gone ?? []), ...offer.cards], cards = draw(s, u, OFFER.size, offer.from, gone);
      if (!cards.length) return '더 나올 카드가 없습니다';
      civ.stock.gem -= OFFER.gem; b.offers[0] = { cards, from: offer.from, gone };
      return null;
    }
    case 'slot': return cmd.card ? slot(s, u, cmd.card, cmd.index, job) : '없는 카드입니다';
    case 'clear': return cmd.card ? clear(s, u, cmd.card, job) : '없는 카드입니다';
    case 'auto': return autoFill(s, u);
  }
}
/** 직업을 바꾸거나 부직업을 정할 수 있는 자리인가 */
export function nearHall(s: GameState, u: Unit): boolean {
  const hall = s.buildings.find(b => b.civId === u.civId && b.type === 'hall');
  return !!hall && dist(hall.pos, u.pos) <= 4.2 + HERO.near + 6;
}
/** 판을 시작할 때 한 번 */
export function firstCards(s: GameState): void {
  if (s.mode !== 'match') return;
  for (const u of s.units) if (u.cards) deal(s, u, 'start');
}
