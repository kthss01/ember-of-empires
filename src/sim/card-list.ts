import { SKILLS } from './items';
import type { CardId, CardSkill, Era, FactionId, Job, Suit, WeaponKind } from './types';

// 카드의 표. 카드 하나는 한 줄이고, 하는 일은 cards.ts와 stats.ts가 gives의 이름으로 읽는다.
// 뜻과 고른 까닭은 docs/12-skills-and-cards.md에 있다.

/** 카드와 결이 주는 값. 비율은 0.1이 10%다. */
export type CardKey =
  // 늘 붙는 것
  | 'hp' | 'damage' | 'speed' | 'stamina' | 'guard' | 'wait' | 'regen' | 'gather' | 'carry' | 'build' | 'deliver' | 'thrift' | 'forge' | 'sidefire' | 'grade' | 'brace' | 'siege' | 'gold'
  // 어떤 때에만 붙는 것
  | 'warmth' | 'pounce' | 'snare' | 'graze' | 'return' | 'hunt' | 'loaded' | 'mending' | 'keeper' | 'laststand' | 'ranks' | 'flood' | 'beacon';
export type Gives = Partial<Record<CardKey, number>>;
/** 0 흔함, 1 드묾, 2 귀함 */
export type CardGrade = 0 | 1 | 2;
export interface CardSpec {
  name: string; kind: 'skill' | 'body' | 'job'; grade: CardGrade; suit: Suit;
  /** {gather}처럼 적은 곳에 겹을 곱한 값이 들어간다. */
  desc: string; gives?: Gives;
  /** 직업 카드의 직업, 일하는 스킬의 직업. 싸우는 스킬은 soldier와 무기 */
  job?: Job; weapon?: WeaponKind;
  /** 스킬 카드가 바꾸는 자리 0~2 */
  slot?: number;
  /** 이 문명에게만 나온다. */
  civ?: FactionId;
  /** 나오기 시작하는 시대 */
  era?: Era;
  /** 싸울 때만 쓸모 있는 몸 카드 */
  war?: boolean;
}

const skill = (id: CardSkill, of: WeaponKind | Exclude<Job, 'soldier'>, slot: number, grade: CardGrade, suit: Suit, era?: Era): CardSpec => {
  const work = of === 'gatherer' || of === 'builder' || of === 'crafter';
  return { name: SKILLS[id].name, desc: SKILLS[id].desc, kind: 'skill', slot, grade, suit, job: work ? of : 'soldier', ...(!work && { weapon: of }), ...(era !== undefined && { era }) };
};
const body = (name: string, grade: CardGrade, suit: Suit, gives: Gives, desc: string, more: Partial<CardSpec> = {}): CardSpec => ({ name, kind: 'body', grade, suit, gives, desc, ...more });
const job = (name: string, of: Job, grade: CardGrade, suit: Suit, gives: Gives, desc: string): CardSpec => ({ name, kind: 'job', job: of, grade, suit, gives, desc });
const war = { war: true };

export const CARDS: Record<CardId, CardSpec> = {
  // 스킬 카드
  reed: skill('reed', 'blade', 0, 1, 'wind'), wave: skill('wave', 'blade', 2, 2, 'flame'),
  thorns: skill('thorns', 'spear', 1, 1, 'flame'), wheel: skill('wheel', 'spear', 2, 2, 'rock'),
  stump: skill('stump', 'cleaver', 0, 1, 'root'), grit: skill('grit', 'cleaver', 2, 2, 'rock'),
  bell: skill('bell', 'maul', 0, 1, 'wind'), crater: skill('crater', 'maul', 1, 1, 'root'),
  string: skill('string', 'bow', 0, 1, 'wind'), emberfall: skill('emberfall', 'bow', 2, 2, 'flame'),
  nail: skill('nail', 'gun', 0, 1, 'root', 2), scatter: skill('scatter', 'gun', 1, 2, 'flame', 2),
  seed: skill('seed', 'gatherer', 0, 1, 'root'), float: skill('float', 'gatherer', 2, 2, 'wind'),
  raise: skill('raise', 'builder', 0, 1, 'rock'), stakes: skill('stakes', 'builder', 2, 2, 'rock'),
  smoke: skill('smoke', 'crafter', 0, 1, 'wind'), bellows: skill('bellows', 'crafter', 1, 2, 'flame'),
  // 몸 카드
  hide: body('두툼한 살갗', 0, 'rock', { hp: 12 }, '체력 +{hp}'),
  eye: body('날 선 눈', 0, 'flame', { damage: 0.04 }, '피해 +{damage}', war),
  foot: body('가벼운 발', 0, 'wind', { speed: 0.025 }, '이동 속도 +{speed}'),
  breath: body('긴 숨', 0, 'wind', { stamina: 0.12 }, '기력 회복 +{stamina}'),
  callus: body('굳은살', 1, 'rock', { guard: 0.025 }, '받는 피해 -{guard}'),
  hands: body('빠른 손놀림', 1, 'wind', { wait: 0.07 }, '스킬을 기다리는 시간 -{wait}'),
  warmth: body('더운 피', 0, 'root', { warmth: 1.5 }, '체력이 절반 아래면 1초에 {warmth}씩 더 낫습니다'),
  pounce: body('넘어진 데 덮치기', 2, 'flame', { pounce: 0.12 }, '비틀거리는 적에게 주는 피해 +{pounce}', war),
  snare: body('발목 잡힌 사냥감', 2, 'root', { snare: 0.1 }, '느려진 적에게 주는 피해 +{snare}', war),
  graze: body('스친 바람', 2, 'wind', { graze: 0.15 }, '공격을 피하면 3초 동안 피해 +{graze}', war),
  return: body('되돌려 받기', 2, 'rock', { return: 0.06 }, '공격을 튕겨내면 체력 {return} 회복. 5초에 한 번', war),
  hunt: body('사냥의 끝', 2, 'flame', { hunt: 0.1 }, '쓰러뜨리면 체력 {hunt} 회복, 스킬을 기다리는 시간 2초 줄어듦', war),
  // 직업 카드
  pickaxe: job('깊은 곡괭이', 'gatherer', 0, 'root', { gather: 0.1 }, '캐기 +{gather}'),
  rack: job('넓은 지게', 'gatherer', 0, 'root', { carry: 8 }, '드는 양 +{carry}'),
  homeward: job('돌아오는 길', 'gatherer', 1, 'wind', { loaded: 0.07 }, '짐을 들고 있으면 이동 속도 +{loaded}'),
  glitter: job('반짝이는 것', 'gatherer', 2, 'root', { gold: 0.04 }, '캔 양의 {gold}만큼 금을 얻습니다'),
  hammer: job('곧은 망치', 'builder', 0, 'rock', { build: 0.1 }, '짓기 +{build}'),
  cart: job('가벼운 수레', 'builder', 0, 'wind', { deliver: 0.3 }, '현장에 자재 나르기 +{deliver}'),
  mending: job('일하며 낫기', 'builder', 1, 'root', { mending: 2 }, '짓고 고치는 동안 1초에 {mending}씩 더 낫습니다'),
  keeper: job('집 지킴이', 'builder', 2, 'rock', { keeper: 0.08 }, '우리 건물 12m 안에서 받는 피해 -{keeper}'),
  saver: job('아끼는 손', 'crafter', 0, 'root', { thrift: 0.03 }, '만들 때 드는 재료 -{thrift}'),
  blast: job('센 풀무', 'crafter', 0, 'flame', { forge: 0.15 }, '직접 두드려 돕는 가공 +{forge}'),
  sidefire: job('곁불', 'crafter', 1, 'flame', { sidefire: 0.1 }, '곁에 있는 벼림터의 가공 +{sidefire}'),
  temperer: job('눈썰미', 'crafter', 2, 'wind', { grade: 0.15 }, '좋은 등급이 {grade} 더 잘 나옵니다'),
  vanguard: job('앞장', 'soldier', 0, 'flame', { damage: 0.04 }, '피해 +{damage}'),
  shieldarm: job('방패 버릇', 'soldier', 0, 'rock', { brace: 0.12 }, '막을 때 드는 기력 -{brace}'),
  breaker: job('문 부수기', 'soldier', 1, 'rock', { siege: 0.15 }, '건물에 주는 피해 +{siege}'),
  laststand: job('끝까지', 'soldier', 2, 'flame', { laststand: 0.09 }, '체력이 35% 아래면 피해 +{laststand}'),
  // 문명 카드
  causeway: body('호수 둑길', 1, 'wind', { speed: 0.02, stamina: 0.08 }, '이동 속도 +{speed}, 기력 회복 +{stamina}', { civ: 'neoul' }),
  ranks: body('나란히 선 방패', 1, 'rock', { ranks: 0.02 }, '8m 안의 우리 편 하나마다 받는 피해 -{ranks}. 셋까지', { civ: 'moru', war: true }),
  flood: body('넘치는 강', 1, 'root', { flood: 0.1 }, '우리 땅에서 캐기 +{flood}', { civ: 'irang' }),
  beacon: body('봉홧불', 1, 'flame', { beacon: 0.06 }, '우리 땅에서 피해 +{beacon}', { civ: 'seori', war: true }),
};
export const CARD_IDS = Object.keys(CARDS) as CardId[];

export const CARD_GRADES = ['흔함', '드묾', '귀함'] as const;
/** 겹이 쌓일 때 수치와 스킬에 곱하는 값 */
export const LAYERS = [1, 1.3, 1.6], SKILL_LAYERS = [1, 1.1, 1.2];
export const MAX_LAYER = LAYERS.length;

/** 같은 결을 2장, 4장 꽂으면 붙는 덤. 4장이면 2장의 것 대신 4장의 것이 붙는다. */
export interface SuitSpec { name: string; desc: string; two: Gives; four: Gives }
export const SUITS: Record<Suit, SuitSpec> = {
  flame: { name: '불꽃', desc: '때리고 벼리는 결', two: { damage: 0.02, forge: 0.1 }, four: { damage: 0.05, forge: 0.25 } },
  rock: { name: '바위', desc: '버티고 쌓는 결', two: { hp: 10, build: 0.06 }, four: { hp: 16, guard: 0.02, build: 0.15 } },
  wind: { name: '바람', desc: '빠르고 이어지는 결', two: { speed: 0.02, wait: 0.04 }, four: { speed: 0.04, wait: 0.09 } },
  root: { name: '뿌리', desc: '캐고 낫고 붙드는 결', two: { gather: 0.06, regen: 0.6 }, four: { gather: 0.15, regen: 1.2, carry: 8 } },
};
export const SUIT_IDS = Object.keys(SUITS) as Suit[];
/** 문명마다 더 자주 나오는 결 */
export const CIV_SUIT: Record<FactionId, Suit> = { neoul: 'wind', moru: 'rock', irang: 'root', seori: 'flame' };

/** 값의 이름. 결의 덤과 달라진 값을 보일 때 쓴다. down은 줄수록 좋은 것 */
export const GIVE_NAMES: Partial<Record<CardKey, { name: string; down?: boolean }>> = {
  hp: { name: '체력' }, damage: { name: '피해' }, speed: { name: '이동 속도' }, stamina: { name: '기력 회복' }, guard: { name: '받는 피해', down: true }, wait: { name: '스킬 기다림', down: true }, regen: { name: '1초 회복' },
  gather: { name: '캐기' }, carry: { name: '드는 양' }, build: { name: '짓기' }, forge: { name: '가공 돕기' },
};
const PLAIN: CardKey[] = ['hp', 'carry', 'warmth', 'mending', 'regen'];
/** 0.056 → '5.6%', 14 → '14' */
export const giveText = (key: CardKey, value: number): string => (PLAIN.includes(key) ? String(key === 'hp' || key === 'carry' ? Math.round(value) : Math.round(value * 10) / 10) : `${Math.round(value * 1000) / 10}%`);
export const givesText = (gives: Gives): string => (Object.keys(gives) as CardKey[]).map(k => `${GIVE_NAMES[k]?.name ?? k} ${GIVE_NAMES[k]?.down ? '-' : '+'}${giveText(k, gives[k]!)}`).join(', ');
/** 겹까지 셈한 카드의 설명. 스킬 카드는 겹마다 세지는 만큼을 덧붙인다. */
export function cardText(id: CardId, layer = 1): string {
  const c = CARDS[id], n = Math.max(1, Math.min(MAX_LAYER, layer)) - 1;
  if (c.kind === 'skill') return n ? `${c.desc}. ${id === 'float' ? '보내는 양' : '피해와 효과'} +${Math.round((SKILL_LAYERS[n] - 1) * 100)}%` : c.desc;
  return c.desc.replace(/\{(\w+)\}/g, (_, k: CardKey) => giveText(k, (c.gives?.[k] ?? 0) * LAYERS[n]));
}
