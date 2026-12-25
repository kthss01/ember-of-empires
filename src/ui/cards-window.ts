import './cards.css';
import { CARD_GRADES, CARD_IDS, CARDS, cardText, givesText, MAX_LAYER, SUIT_IDS, SUITS } from '../sim/card-list';
import { activeCards, BODY_LEVEL, boardOf, bodySlots, cardGuard, cardSum, heroLevel, JOB_RANK, jobSlots, layerOf, mayRefit, OFFER, offerGold, potSize, sideOf, skillFits, slotProblem, suitCount } from '../sim/cards';
import { HERO, JOBS } from '../sim/config';
import { SKILL_LEVEL, SKILLS, skillsFor, WEAPONS } from '../sim/items';
import { buildRate, carryMax, damageOf, gatherRate, level, maxHpOf, speedOf, staminaRegen, weaponOf } from '../sim/stats';
import type { CardId, Command, GameState, Job, OfferFrom, SkillId, Suit, Unit } from '../sim/types';
import { cardArt } from './card-art';
import { jobIcon, skillIcon, uiIcon } from './icons';

/** 창이 빌려주는 것. windows.ts의 단추와 명령 */
export interface Tools {
  btn(html: string, click: (e: MouseEvent) => void, o?: { cls?: string; on?: boolean; off?: boolean; n?: number; label?: string; data?: string }): string;
  send(cmd: Command): boolean;
  tick(): void;
}
type Kind = 'skill' | 'body' | 'job';
const KINDS: { id: Kind | 'all'; name: string }[] = [{ id: 'all', name: '모두' }, { id: 'skill', name: '스킬' }, { id: 'body', name: '몸' }, { id: 'job', name: '직업' }];
const FROM: Record<OfferFrom, string> = { start: '첫 카드입니다', level: '레벨이 올랐습니다', den: '소굴을 비웠습니다', fort: '요새를 무너뜨렸습니다', relic: '옛터에서 찾았습니다', era: '새 시대를 열었습니다' };
export const jobsOf = Object.keys(JOBS) as Job[];

const dots = (n: number): string => `<span class="layers" role="img" aria-label="${n}겹">${Array.from({ length: MAX_LAYER }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
/** 어디에 쓰는 카드인가 */
function useOfCard(id: CardId): string {
  const c = CARDS[id];
  if (c.kind === 'body') return '몸 카드';
  if (c.kind === 'job') return `${JOBS[c.job!].name} 카드`;
  return `${c.weapon ? WEAPONS[c.weapon].name : JOBS[c.job!].name} ${c.slot! + 1}번 스킬`;
}
/** 카드 한 장. big이면 설명까지 적는다. */
export function cardFace(id: CardId, layer: number, o: { big?: boolean; note?: string } = {}): string {
  const c = CARDS[id];
  return `<span class="face suit-${c.suit} grade-${c.grade}">${cardArt(id, c.suit)}<span class="plate"><b>${c.name}</b>${dots(layer)}</span>${o.big ? `<span class="kind"><em>${SUITS[c.suit].name}</em>${CARD_GRADES[c.grade]} · ${useOfCard(id)}</span><span class="text">${cardText(id, Math.max(1, layer))}</span>` : ''}${o.note ? `<span class="after">${o.note}</span>` : ''}</span>`;
}

// ---------- 고르면 무엇이 달라지나 ----------

const pct = (a: number, b: number): string => `${b >= a ? '+' : ''}${Math.round((b / a - 1) * 1000) / 10}%`;
/** 화면에 앞뒤로 보일 값. 셈은 모두 stats.ts와 cards.ts가 한다. */
function measure(s: GameState, u: Unit): { name: string; value: number; show: (a: number, b: number) => string }[] {
  const round = (a: number, b: number) => `${Math.round(a)} → ${Math.round(b)}`;
  return [
    { name: '피해', value: damageOf(s, u), show: pct }, { name: '체력', value: maxHpOf(s, u), show: round }, { name: '이동 속도', value: speedOf(s, u), show: pct },
    { name: '캐기', value: gatherRate(s, u, 'wood'), show: pct }, { name: '드는 양', value: carryMax(s, u), show: round }, { name: '짓기', value: buildRate(s, u), show: pct },
    { name: '기력 회복', value: staminaRegen(u), show: pct }, { name: '받는 피해', value: 1 - cardGuard(s, u), show: pct }, { name: '스킬 기다림', value: 1 - cardSum(u, 'wait'), show: pct },
  ];
}
/** 지금 고르면 어디에 꽂히고 무엇이 달라지는가 */
export function pickNote(s: GameState, u: Unit, id: CardId): string {
  const c = CARDS[id], was = layerOf(u, id), next: Unit = { ...u, cards: structuredClone(u.cards) }, b = next.cards!;
  b.own[id] = was + 1;
  if (!activeCards(next).includes(id)) {
    const r = slotProblem(s, next, id);
    if ('why' in r || r.old) return was ? `${was}겹 → ${was + 1}겹` : c.kind !== 'body' && !(c.kind === 'skill' ? skillFits(u, c) : c.job === u.job || c.job === sideOf(u)) ? `지금은 넣어 둡니다` : '빈 칸이 없어 넣어 둡니다';
    if (c.kind === 'skill') { const old = skillsFor(c.job!, c.weapon ?? weaponOf(u))[c.slot!]; return `${c.weapon ? `${WEAPONS[c.weapon].name} ` : ''}${c.slot! + 1}번 ${SKILLS[old].name} → ${c.name}`; }
    const from = boardOf(next), board = b.boards[next.job] = { body: [...from.body], job: [...from.job] }, list = board[c.kind];
    while (list.length <= r.index) list.push(null);
    list[r.index] = id;
  }
  const a = measure(s, u), z = measure(s, next), out = a.flatMap((x, i) => (Math.abs(x.value - z[i].value) > 1e-6 ? [`${x.name} ${x.show(x.value, z[i].value)}`] : [])).slice(0, 2);
  const n = suitCount(activeCards(u), c.suit), m = suitCount(activeCards(next), c.suit);
  if (was) out.push(`${was}겹 → ${was + 1}겹`);
  if (m > n) out.push(`${SUITS[c.suit].name} ${n} → ${m}`);
  return out.join('<br>') || '바로 꽂습니다';
}

// ---------- 창 ----------

interface Slot { kind: Kind; index: number }
export class CardsView {
  private filter: Kind | 'all' = 'all';
  /** 보고 있는 판. 없으면 지금 직업 */
  private board: Job | null = null;
  /** 채우려고 누른 칸 */
  private slot: Slot | null = null;

  /** 창을 새로 열면 지금 직업의 판부터 보인다. */
  reset(): void { this.board = null; this.slot = null; }

  render(s: GameState, u: Unit, t: Tools): string {
    if (!u.cards) return '<p class="dim">카드를 쓸 수 없습니다.</p>';
    return `${this.offer(s, u, t)}${this.deck(s, u, t)}${this.owned(s, u, t)}`;
  }

  private offer(s: GameState, u: Unit, t: Tools): string {
    const b = u.cards!, now = b.offers[0], gem = s.civs[u.civId].stock.gem;
    if (!now) return s.mode === 'duel' ? '' : `<p class="dim offer-none">불씨 그릇이 차면 카드 석 장이 나옵니다. 캐고 짓고 만들고 싸우는 모든 일로 찹니다. <b>${Math.floor((b.pot / potSize(b.level)) * 100)}%</b></p>`;
    return `<section class="offer"><h3>석 장 가운데 하나를 고르세요 <small>${FROM[now.from]}${b.offers.length > 1 ? ` · 뒤에 ${b.offers.length - 1}번 더` : ''}</small></h3><div class="three-cards">${now.cards.map((id, i) =>
      t.btn(`<kbd>${i + 1}</kbd>${cardFace(id, layerOf(u, id) + 1, { big: true, note: pickNote(s, u, id) })}`, () => t.send({ type: 'card', unitId: u.id, act: 'pick', index: i }), { cls: 'skillcard full', n: i + 1 })).join('')}
      <div class="else">${t.btn(`금 <b>${offerGold(s, u)}</b>으로 받기`, () => t.send({ type: 'card', unitId: u.id, act: 'gold' }))}${t.btn(`별돌 <b class="${gem < OFFER.gem ? 'short' : ''}">${OFFER.gem}</b>로 다시 뽑기`, () => t.send({ type: 'card', unitId: u.id, act: 'reroll' }), { off: gem < OFFER.gem })}<small class="dim">시간 제한은 없습니다. 고르면 맞는 빈 칸에 바로 꽂힙니다.</small></div></div></section>`;
  }

  private deck(s: GameState, u: Unit, t: Tools): string {
    const job = this.board ?? u.job, side = sideOf(u), b = u.cards!, board = boardOf(u, job), free = mayRefit(s, u), busy = s.time - u.foughtAt < HERO.calm;
    const seat = (kind: Kind, index: number, id: CardId | null, lock: string, empty: string): string => {
      const on = this.slot?.kind === kind && this.slot.index === index;
      if (lock) return `<span class="seat locked">${uiIcon('lock')}<small>${lock}</small></span>`;
      const pick = () => { this.slot = on ? null : { kind, index }; t.tick(); };
      return `<span class="seat">${t.btn(id ? cardFace(id, layerOf(u, id)) : `<span class="hole">${empty}</span>`, pick, { cls: `skillcard${id ? '' : ' empty'}`, on, label: id ? CARDS[id].name : '빈 칸' })}${id && on ? t.btn('빼기', () => { if (t.send({ type: 'card', unitId: u.id, act: 'clear', card: id, job })) this.slot = null; }, { cls: 'pull' }) : ''}</span>`;
    };
    const skills = skillsFor(job, weaponOf(u)).map((base: SkillId, i) => {
      const id = b.skills.find(x => CARDS[x].slot === i && skillFits(u, CARDS[x], job)) ?? null;
      return seat('skill', i, id, level(u, job) < SKILL_LEVEL[i] ? `${SKILL_LEVEL[i]}단계` : '', `${skillIcon(base)}<small>${SKILLS[base].name}</small>`);
    }).join('');
    const body = BODY_LEVEL.map((n, i) => seat('body', i, i < bodySlots(u) ? board.body[i] ?? null : null, i < bodySlots(u) ? '' : `${n}레벨`, '<small>빈 칸</small>')).join('');
    const own = JOB_RANK.map((n, i) => seat('job', i, i < jobSlots(u, job) ? board.job[i] ?? null : null, i < jobSlots(u, job) ? '' : `${n}단계`, '<small>빈 칸</small>')).join('');
    const on = job === u.job ? activeCards(u) : [...board.body, ...board.job].filter((x): x is CardId => !!x), pressed = this.slot ? slotNote(this.slot, u, job) : '';
    return `<section class="deckbox"><div class="row"><div class="seg jobseg" role="group" aria-label="직업의 판">${jobsOf.map(j => t.btn(`${jobIcon(j)}${JOBS[j].name}${j === u.job ? '<small>지금</small>' : j === side ? '<small>부직업</small>' : ''}`, () => { this.board = j; this.slot = null; t.tick(); }, { on: j === job })).join('')}</div>${job === u.job ? t.btn('좋은 대로 꽂기', () => t.send({ type: 'card', unitId: u.id, act: 'auto' }), { cls: 'auto' }) : '<small class="dim">이 직업이 되면 펼쳐지는 판입니다</small>'}</div>
      <div class="seats"><div><h4>스킬 <small>${job === 'soldier' ? `${WEAPONS[weaponOf(u)].name}을 들었을 때` : '1 2 3 키'}</small></h4><div>${skills}</div></div><div><h4>몸 <small>어떤 직업이든</small></h4><div>${body}</div></div><div><h4>직업 <small>${JOBS[job].name}일 때</small></h4><div>${own}</div></div></div>
      <div class="suits">${SUIT_IDS.map(x => suitLine(x, suitCount(on, x))).join('')}</div>
      <p class="dim hintline">${busy ? '싸움이 끝나면 카드를 만질 수 있습니다.' : pressed || (free ? '칸을 누르면 꽂을 수 있는 카드가 밝아집니다.' : '여기서는 빈 칸만 채울 수 있습니다. 바꾸고 빼는 것은 화톳마루나 요리 불 곁에서 합니다.')}</p></section>`;
  }

  private owned(s: GameState, u: Unit, t: Tools): string {
    const job = this.board ?? u.job, all = CARD_IDS.filter(id => layerOf(u, id)), list = all.filter(id => this.filter === 'all' || CARDS[id].kind === this.filter), on = new Set<CardId>([...u.cards!.skills.filter(id => skillFits(u, CARDS[id], job)), ...boardOf(u, job).body, ...boardOf(u, job).job].filter((x): x is CardId => !!x));
    const slot = this.slot, fits = (id: CardId): boolean => {
      const c = CARDS[id];
      if (slot && (c.kind !== slot.kind || (c.kind === 'skill' && c.slot !== slot.index))) return false;
      if (c.kind === 'skill') return skillFits(u, c, job);
      const r = slotProblem(s, u, id, slot?.index, job);
      return !('why' in r) || (!slot && on.has(id)) || r.why === '빈 칸이 없습니다';
    };
    const click = (id: CardId) => () => {
      const c = CARDS[id];
      if (on.has(id) && !slot) { this.slot = { kind: c.kind, index: c.kind === 'skill' ? c.slot! : boardOf(u, job)[c.kind].indexOf(id) }; return t.tick(); }
      if (t.send({ type: 'card', unitId: u.id, act: 'slot', card: id, job, index: slot && slot.kind === c.kind && c.kind !== 'skill' ? slot.index : undefined })) this.slot = null;
    };
    const cards = [...list].sort((a, b) => Number(fits(b)) - Number(fits(a)) || CARDS[b].grade - CARDS[a].grade).map(id => t.btn(cardFace(id, layerOf(u, id), { big: true }), click(id), { cls: `skillcard mid${fits(id) ? '' : ' dimmed'}${on.has(id) ? ' worn' : ''}`, label: `${CARDS[id].name}. ${cardText(id, layerOf(u, id))}` })).join('');
    return `<section class="ownbox"><div class="row"><h3>가진 카드 <small>${all.length}/${CARD_IDS.length}장</small></h3><div class="seg">${KINDS.map(k => t.btn(k.name, () => { this.filter = k.id; t.tick(); }, { on: this.filter === k.id })).join('')}</div></div>${cards ? `<div class="own-cards">${cards}</div>` : '<p class="dim">아직 없습니다.</p>'}</section>`;
  }
}
function slotNote(slot: Slot, u: Unit, job: Job): string {
  if (slot.kind === 'skill') return `${slot.index + 1}번 스킬을 바꿀 카드를 고르세요. ${job === 'soldier' ? '무기마다 따로 꽂습니다.' : ''}`;
  if (slot.kind === 'body') return '이 칸에 꽂을 몸 카드를 고르세요.';
  return slot.index === 0 ? `첫 칸에는 ${JOBS[job].name} 카드만 꽂습니다.` : sideOf(u) ? '이 칸에는 부직업의 카드도 꽂을 수 있습니다.' : '부직업을 두면 이 칸에 부직업의 카드도 꽂을 수 있습니다.';
}
function suitLine(suit: Suit, n: number): string {
  const x = SUITS[suit], next = n < 2 ? 2 : 4;
  return `<div class="suit suit-${suit}${n >= 2 ? ' lit' : ''}"><i class="mark" aria-hidden="true"></i><b>${x.name} ${n}${n >= 4 ? '' : `/${next}`}</b><small>${n >= 2 ? givesText(n >= 4 ? x.four : x.two) : x.desc}</small></div>`;
}
/** 레벨 고리: 숫자 둘레로 불씨 그릇이 찬다. */
export function levelRing(u: Unit): string {
  const b = u.cards;
  return b ? `<span class="lvring" style="--p:${((Math.min(1, b.pot / potSize(b.level))) * 100).toFixed(0)}%" role="img" aria-label="${heroLevel(u)}레벨"><b>${heroLevel(u)}</b></span>` : '';
}
/** 레벨이 오를 때 알릴 말 */
export const levelNews = (n: number): string => (BODY_LEVEL.includes(n) ? '몸 카드 칸이 하나 더 열렸습니다. ' : '') + 'K를 눌러 카드를 고르세요';
