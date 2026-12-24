import type { BuildingType, Cost, Difficulty, Era, FactionId, Job, Policy, ResourceKind, Stock, UnitKind } from './types';

export const TICK = 1 / 20;
/** 칸 하나의 한 변(m). 맵의 크기를 바꿀 때 칸의 수(GRID)를 그대로 두면 땅에 관한 수치를 다시 맞추지 않아도 된다. */
export const TILE = 16;
export const GRID = 20;
export const WORLD = TILE * GRID;
export const MATCH_SECONDS = 75 * 60;
export const TERRITORY_WIN = 0.5;
/** 막바지: from부터 to까지 승리의 문턱이 고르게 낮아진다. 땅, 문화, 버티는 초에 곱하는 마지막 값과 화톳마루에 남는 상처의 한도에 더하는 값 */
export const LATE = { from: 60 * 60, to: 70 * 60, land: 0.8, culture: 0.75, hold: 2 / 3, scar: 0.2 };

export const FACTIONS: Record<FactionId, { name: string; color: string; roof: string; motto: string }> = {
  neoul: { name: '너울', color: '#1f8a8c', roof: '#2c6f86', motto: '물길을 읽는 사람들' },
  moru: { name: '모루', color: '#c4512d', roof: '#8d3b2a', motto: '산을 두드리는 사람들' },
  irang: { name: '이랑', color: '#c99a1e', roof: '#9a7424', motto: '땅을 일구는 사람들' },
  seori: { name: '서리', color: '#5b62b8', roof: '#454b8c', motto: '긴 겨울을 난 사람들' },
};
export const WILD = { name: '야만인', color: '#6d5a48' };

export const ERA_NAMES: Record<Era, string> = { 0: '첫불', 1: '돌터', 2: '큰길', 3: '굴뚝', 4: '번갯불' };
export const ERA_IDS: Era[] = [0, 1, 2, 3, 4];
export const LAST_ERA: Era = 4;
export const DIFFICULTY_NAMES: Record<Difficulty, string> = { easy: '쉬움', normal: '보통' };

/** 진영마다 다른 버릇. 새 문명을 더할 때는 FACTIONS와 여기에 한 줄씩 넣으면 된다. */
export interface Trait { name: string; desc: string; gather?: Partial<Record<ResourceKind, number>>; build?: number; damage?: number; speed?: number; study?: number; craft?: number; cold?: number }
export const TRAITS: Record<FactionId, Trait> = {
  neoul: { name: '물길잡이', desc: '이동 속도 +5%, 식량과 고기 +15%', speed: 0.05, gather: { food: 0.15, meat: 0.15 } },
  moru: { name: '달군 망치', desc: '돌과 광석 +15%, 좋은 등급이 더 잘 나옴', gather: { stone: 0.15, copper: 0.15, iron: 0.15 }, craft: 0.25 },
  irang: { name: '두레', desc: '짓는 속도 +15%, 섬유와 나무 +10%', build: 0.15, gather: { fiber: 0.1, wood: 0.1 } },
  seori: { name: '겨울나기', desc: '추위를 절반만 타고, 피해 +5%', cold: 0.5, damage: 0.05 },
};

export const JOBS: Record<Job, { name: string; desc: string }> = {
  gatherer: { name: '채집가', desc: '캐는 속도와 드는 양이 크게 늘어납니다' },
  builder: { name: '건축가', desc: '짓고 고치는 속도가 크게 빨라집니다' },
  crafter: { name: '장인', desc: '가공이 빠르고 장비를 싸게 만듭니다' },
  soldier: { name: '전사', desc: '무기마다 다른 전투 스킬을 씁니다' },
};
export const JOB_NAMES: Record<Job, string> = { gatherer: '채집가', builder: '건축가', crafter: '장인', soldier: '전사' };
/** 숙련 1~5단계에 필요한 점수 */
export const MASTERY = [0, 60, 170, 360, 640];

export const POLICIES: Record<Policy, { name: string; desc: string }> = {
  labour: { name: '부지런한 손', desc: '채집과 건설이 12% 빨라집니다' },
  arms: { name: '날 선 창', desc: '주는 피해 10% 증가, 용병 유지비 절반' },
  study: { name: '밝은 눈', desc: '지식이 25% 빨리 쌓입니다' },
  trade: { name: '열린 길', desc: '영토에서 걷는 금이 60% 늘어납니다' },
};
/** 정책을 바꾼 뒤 다시 바꿀 수 있을 때까지의 초 */
export const POLICY_WAIT = 180;

export interface EraSpec { buildingHp: number; gather: number; hallShot: number; /** 다음 시대를 여는 데 드는 자재 */ cost: Cost; /** 이 시대에서 배워야 하는 기술 수 */ techs: number; mercs: number }
export const ERAS: Record<Era, EraSpec> = {
  0: { buildingHp: 1, gather: 1, hallShot: 1, cost: { wood: 200, stone: 200, food: 120 }, techs: 3, mercs: 2 },
  1: { buildingHp: 1.4, gather: 1.15, hallShot: 1.4, cost: { plank: 45, brick: 45, bronze: 10, food: 240, gold: 80 }, techs: 4, mercs: 5 },
  2: { buildingHp: 1.9, gather: 1.3, hallShot: 1.9, cost: { brick: 50, steel: 18, cloth: 14, food: 260, gold: 120 }, techs: 4, mercs: 8 },
  3: { buildingHp: 2.15, gather: 1.5, hallShot: 2.3, cost: { steel: 22, parts: 12, coal: 40, food: 280, gold: 160 }, techs: 4, mercs: 9 },
  4: { buildingHp: 2.4, gather: 1.7, hallShot: 2.7, cost: {}, techs: 4, mercs: 10 },
};

export const SIEGE = {
  /** 예고 시간 */
  warning: 60,
  /** 공방전 시간 */
  length: 5 * 60,
  /** 공방전이 시작되는 시각. 마지막은 판의 끝과 함께 끝난다. */
  starts: [13 * 60, 27 * 60, 41 * 60, 55 * 60, 70 * 60],
  /** 마지막 버티기가 연 공방전에서 끝나지 않으면, 이만큼 지나야 다시 열 수 있다. */
  rest: 120,
  /** 화톳마루가 입은 피해 가운데 고쳐지지 않는 비율과 그 한도. 공방전이 거듭될수록 정복에 가까워진다. */
  scar: { share: 0.85, max: 0.75 },
};

/** 봉화대가 하나 무너지면 남은 봉화대에 불이 올라, 그 공방전 동안 하나마다 이만큼 배로 더 단단해진다. 한 번에 쓸어 가지 못하고 어디를 칠지 골라야 한다. */
export const BEACON = { rouse: 1.5 };

/** 성벽과 성문의 충돌 모양 (길이, 두께의 절반) */
export const BARRIER = { halfLength: 1.75, halfThick: 0.55 };
/** 공격 소식: radius 안에서는 한 번만 알리고, quiet초 동안 잠잠하면 다시 알린다. */
export const ALARM = { radius: 30, quiet: 15 };
export const RUIN = { seconds: 240, radius: 5 };

export interface BuildingSpec {
  name: string; desc: string; cost: Cost; hp: number;
  /** 기본 속도로 완성하는 데 걸리는 초 */
  work: number;
  radius: number;
  /** 완성하면 차지하는 칸 반경. 0이면 영토를 넓히지 않음 */
  claim: number;
  /** 지을 수 있게 되는 시대 */
  era: Era;
  /** 시대별로 지을 수 있는 최대 수. 없으면 제한이 없다. */
  limit?: Record<Era, number>;
}
const per = (a: number, b: number, c: number, d = c, e = d): Record<Era, number> => ({ 0: a, 1: b, 2: c, 3: d, 4: e });
export const BUILDINGS: Record<BuildingType, BuildingSpec> = {
  hall: { name: '화톳마루', desc: '문명의 중심. 직업을 바꾸고 다시 일어나는 곳', cost: {}, hp: 5000, work: 1, radius: 4.2, claim: 3, era: 0 },
  storehouse: { name: '곳간', desc: '자원을 맡기는 곳', cost: { wood: 40, stone: 20 }, hp: 500, work: 16, radius: 2.6, claim: 0, era: 0, limit: per(2, 4, 6, 7, 8) },
  house: { name: '살림집', desc: '체력 +12, 용병 자리 +1', cost: { wood: 45, fiber: 20 }, hp: 450, work: 18, radius: 2.4, claim: 0, era: 0, limit: per(2, 4, 6, 7, 8) },
  workshop: { name: '벼림터', desc: '재료를 가공하고 장비를 만드는 곳', cost: { wood: 55, stone: 45 }, hp: 650, work: 24, radius: 3, claim: 0, era: 0, limit: per(1, 2, 2, 3, 3) },
  barracks: { name: '수련터', desc: '금으로 용병을 고용, 피해 +5%', cost: { wood: 60, stone: 45, fiber: 10 }, hp: 750, work: 28, radius: 3.2, claim: 0, era: 0, limit: per(1, 2, 3) },
  outpost: { name: '봉화대', desc: '영토를 넓힘. 땅 안의 자원이 저절로 조금씩 모임', cost: { wood: 60, stone: 70 }, hp: 650, work: 26, radius: 1.8, claim: 2, era: 0, limit: per(3, 6, 8, 10, 12) },
  wall: { name: '성벽', desc: '적의 길을 막음', cost: { stone: 24 }, hp: 900, work: 9, radius: 1.6, claim: 0, era: 0 },
  gate: { name: '성문', desc: '우리 편만 지나감', cost: { wood: 24, stone: 20 }, hp: 700, work: 12, radius: 1.6, claim: 0, era: 0 },
  cookfire: { name: '화덕', desc: '요리를 하고 밤에 몸을 녹이는 곳', cost: { wood: 20, stone: 15 }, hp: 250, work: 8, radius: 1.3, claim: 0, era: 0, limit: per(2, 4, 6) },
  farm: { name: '밭', desc: '식량과 섬유가 저절로 모임', cost: { wood: 30, fiber: 15 }, hp: 300, work: 16, radius: 2.8, claim: 0, era: 0, limit: per(1, 3, 5, 6, 7) },
  trap: { name: '가시덫', desc: '밟은 적을 다치게 하고 느리게 함', cost: { wood: 18, stone: 8 }, hp: 150, work: 5, radius: 1, claim: 0, era: 0, limit: per(4, 8, 14, 18, 22) },
  mine: { name: '채굴장', desc: '가까운 돌과 광석 가운데 모자란 것부터 저절로 캠', cost: { plank: 10, stone: 40 }, hp: 500, work: 26, radius: 2.4, claim: 0, era: 1, limit: per(0, 2, 4, 5, 6) },
  stable: { name: '마구간', desc: '말과 짐수레를 마련', cost: { plank: 14, fiber: 30 }, hp: 550, work: 28, radius: 3, claim: 0, era: 1, limit: per(0, 1, 1) },
  siegeyard: { name: '공성터', desc: '충차와 투석기를 만듦', cost: { plank: 18, bronze: 6, stone: 40 }, hp: 650, work: 34, radius: 3.2, claim: 0, era: 1, limit: per(0, 1, 2) },
  slingtower: { name: '투석탑', desc: '느리지만 넓은 자리를 때림', cost: { brick: 20, plank: 14, steel: 4 }, hp: 950, work: 38, radius: 2, claim: 0, era: 2, limit: per(0, 0, 4, 6, 8) },
  stage: { name: '놀이마당', desc: '문화가 쌓이고 용병 유지비가 줄어듦', cost: { plank: 20, cloth: 10, brick: 10 }, hp: 600, work: 50, radius: 3.4, claim: 0, era: 2, limit: per(0, 0, 2, 3, 3) },
  tower: { name: '화살탑', desc: '가까운 적에게 화살을 쏨', cost: { brick: 14, plank: 8 }, hp: 700, work: 26, radius: 1.8, claim: 0, era: 1, limit: per(0, 4, 8, 10, 12) },
  academy: { name: '배움터', desc: '지식이 빨리 쌓임', cost: { plank: 14, brick: 10 }, hp: 600, work: 34, radius: 2.9, claim: 0, era: 1, limit: per(0, 2, 3, 4, 4) },
  market: { name: '장터', desc: '금으로 사고팔고 금을 벎', cost: { plank: 12, stone: 40, cloth: 4 }, hp: 550, work: 28, radius: 2.9, claim: 0, era: 1, limit: per(0, 1, 2, 2, 3) },
  monument: { name: '기념비', desc: '문화가 쌓임', cost: { brick: 16, gem: 2 }, hp: 600, work: 34, radius: 2, claim: 0, era: 1, limit: per(0, 2, 4, 5, 6) },
  wonder: { name: '천년화톳대', desc: '걸작. 문화 승리에 꼭 필요함', cost: { brick: 50, plank: 40, bronze: 16, gem: 6 }, hp: 2600, work: 420, radius: 4.4, claim: 1, era: 2, limit: per(0, 0, 1) },
  observatory: { name: '별바라기터', desc: '별을 읽어 지식을 얻음. 우주선의 길잡이가 됨 (과학 승리)', cost: { brick: 40, plank: 30, steel: 14, gem: 5 }, hp: 2200, work: 380, radius: 3.8, claim: 0, era: 2, limit: per(0, 0, 1) },
  launchpad: { name: '발사대', desc: '우주선을 만들어 쏘아 올리면 과학 승리', cost: { brick: 28, steel: 16, parts: 8 }, hp: 2200, work: 280, radius: 4.4, claim: 0, era: 4, limit: per(0, 0, 0, 0, 1) },
  // 불가사의. 세상에 하나뿐이다. 규칙과 덤은 wonders.ts에 있다.
  lighthouse: { name: '밤바다 등대', desc: '땅과 장터에서 걷는 금 +40%', cost: { brick: 36, plank: 30, bronze: 8, gold: 40 }, hp: 2200, work: 280, radius: 4.4, claim: 0, era: 1, limit: per(0, 1, 1) },
  garden: { name: '층층 뜰', desc: '밭의 거둠 +60%, 배가 30% 천천히 고픔', cost: { brick: 36, plank: 30, food: 120, fiber: 60 }, hp: 2200, work: 280, radius: 4.4, claim: 0, era: 1, limit: per(0, 1, 1) },
  archive: { name: '두루마리 큰집', desc: '지식 +20%', cost: { brick: 50, plank: 40, cloth: 24, gold: 60 }, hp: 2200, work: 340, radius: 4.4, claim: 0, era: 2, limit: per(0, 0, 1) },
  greatgate: { name: '하늘 관문', desc: '성벽, 성문, 탑, 봉화대 체력 +35%', cost: { brick: 60, plank: 30, steel: 12, stone: 120 }, hp: 2600, work: 340, radius: 4.4, claim: 0, era: 2, limit: per(0, 0, 1) },
  glasshall: { name: '유리 큰집', desc: '벼림터 가공 +40%, 좋은 등급이 더 잘 나옴', cost: { brick: 50, steel: 24, parts: 16, gem: 4 }, hp: 2200, work: 400, radius: 4.4, claim: 0, era: 3, limit: per(0, 0, 0, 1) },
  irontower: { name: '쇠그물탑', desc: '문화 +20%', cost: { steel: 44, parts: 20, plank: 30 }, hp: 2200, work: 400, radius: 4.4, claim: 0, era: 3, limit: per(0, 0, 0, 1) },
  skyear: { name: '하늘 귀', desc: '우주선 부품을 30% 빨리 만듦. 상대 발사대가 늘 지도에 보임', cost: { steel: 36, parts: 20, circuit: 12 }, hp: 2200, work: 440, radius: 4.4, claim: 0, era: 4, limit: per(0, 0, 0, 0, 1) },
  shellhouse: { name: '조개 노래집', desc: '문화 +15%, 온누리 잔치를 45초 짧게 지킴', cost: { brick: 60, steel: 24, cloth: 30, circuit: 8 }, hp: 2200, work: 440, radius: 4.4, claim: 0, era: 4, limit: per(0, 0, 0, 0, 1) },
};

/** 올려 지을 수 있는 건물의 최고 단계와 한 단계마다 좋아지는 비율. 비용은 처음 값의 cost배 */
export const UPGRADE = { max: { 0: 1, 1: 2, 2: 3, 3: 3, 4: 3 } as Record<Era, number>, cost: 0.9, hp: 0.4, power: 0.5, /** 처음 지을 때보다 드는 일의 비율 */ work: 0.9, /** 잘 마무리한 건물이 더 갖는 체력 */ fine: 0.15, /** 이 단계부터 봉화대가 한 칸 더 멀리 닿는다. */ reach: 3, types: ['outpost', 'house', 'storehouse', 'workshop', 'barracks', 'farm', 'mine', 'tower', 'slingtower', 'wall', 'gate', 'academy', 'market', 'monument'] as BuildingType[] };

/** 짓는 네 단계. upto까지 일하려면 mats 비율만큼 자재가 와 있어야 한다. by는 그 단계에서 함께 도움이 되는 도구 */
export const STAGES = [
  { name: '터 닦기', upto: 0.2, mats: 0.25, by: 'pick' }, { name: '뼈대 세우기', upto: 0.5, mats: 0.55, by: 'axe' },
  { name: '벽 올리기', upto: 0.8, mats: 0.85, by: 'pick' }, { name: '지붕과 마무리', upto: 1, mats: 1, by: 'hammer' },
] as const;

export const HERO = {
  speed: 5.6, sprint: 1.5, hp: 150, stamina: 100, staminaRegen: 24, sprintDrain: 9,
  carry: 32, gather: 2.4, build: 1, deliver: 14,
  /** 싸움에서 벗어났다고 보는 초와 그때의 초당 회복 */
  calm: 6, regen: 3, revive: 7,
  dodge: { cost: 24, time: 0.46, speed: 11.5, from: 0.03, to: 0.34 },
  /** 동작이 끝나기 전에 미리 누른 것을 기억하는 초 */
  buffer: 0.4,
  parry: 0.24, buildingDamage: 0.5, potionHeal: 0.45, potionMax: 5,
  /** 가까운 건물에서 할 수 있는 일의 거리 */
  near: 4.5,
};
export const NPC = {
  speed: 4.4, climb: 0.3, aggro: 13, revive: 60,
  /** 싸움에서 벗어난 뒤 1초마다 채우는 체력의 비율. 야영지로 돌아가는 길에는 back만큼 빨리 찬다. */
  regen: 0.02, back: 0.12,
  /** 캐릭터 한 명에게 동시에 달려들 수 있는 근접과 원거리의 수. 나머지는 둘레를 맴돌며 차례를 기다린다. */
  turns: { easy: { melee: 1, ranged: 1 }, normal: { melee: 2, ranged: 2 } } as Record<Difficulty, { melee: number; ranged: number }>,
  /** 활잡이와 총잡이가 지키려는 거리 */
  range: { near: 6.5, far: 13 },
};
/** 용병: 종류마다 한 조. 유지비가 밀리면 warn초마다 알리고, leave초가 지나면 비싼 용병부터 every초마다 한 명씩 떠난다. */
export const MERC = {
  gap: 1.5, discount: 0.8, warn: 30, leave: 60, every: 15,
  /** 명령마다 적을 쫓아가는 한계 거리 */
  leash: { auto: 16, guard: 9, attack: 20, follow: 13 },
};

export interface CampSpec { name: string; crew: UnitKind[]; power: number; /** 다시 모이는 초 */ back: number; /** 알아채는 거리 */ wake: number; gold: number; loot: Cost; /** 장비가 나올 확률 */ gear: number; /** 큰 공격의 반경 */ slam: number }
/** 야영지의 등급. 중앙과 귀한 자원 곁일수록 세다. */
export const CAMPS: Record<number, CampSpec> = {
  1: { name: '작은 야영지', crew: ['raider', 'raider', 'slinger'], power: 1, back: 240, wake: 9, gold: 25, loot: { wood: 20, stone: 20, fiber: 12, herb: 4 }, gear: 0.2, slam: 0 },
  2: { name: '야만인 소굴', crew: ['raider', 'raider', 'slinger', 'raider', 'chief'], power: 1.2, back: 330, wake: 10, gold: 60, loot: { stone: 30, hide: 10, herb: 8, gem: 1 }, gear: 0.45, slam: 2.6 },
  3: { name: '우두머리의 요새', crew: ['raider', 'raider', 'slinger', 'raider', 'chief', 'slinger', 'raider'], power: 1.5, back: 420, wake: 11, gold: 120, loot: { stone: 40, hide: 16, copper: 20, gem: 3 }, gear: 0.8, slam: 3.2 },
};
export const CAMP = {
  /** 야영지에서 이만큼 벗어나면 돌아간다. */
  leash: 27,
  /** 되살아날 때마다, 그리고 판이 끝날 때까지 시간이 흐르며 늘어나는 세기 */
  grow: 0.15, growMax: 0.9, late: 1.1,
};
export const RAID = {
  /** 첫 습격 시각과 간격, 예고부터 출발까지, 습격이 이어지는 초, 노리는 거리 */
  first: 330, every: 540, notice: 30, length: 80, reach: 95,
  /** 한 습격과 다음 습격 사이의 최소 간격 */
  rest: { easy: 200, normal: 110 } as Record<Difficulty, number>,
  gold: 20,
};
/** 살펴보는 데 걸리는 초와 보상 */
export const RELIC = { seconds: 6, near: 2.8, gold: 25, knowledge: 45, gem: 1 };
/** 짐승: 다시 나타나는 간격과 사람에게서 떨어질 거리. 무리의 자리는 맵(land.ts)이 정한다. */
export const BEASTS = {
  every: 20, clear: 24,
  /** 불빛 둘레 이 거리 안으로는 이리가 들어오지 않는다. */
  fire: 9,
};
/** 영토 한 칸이 1분에 주는 금과, 영토 비율이 지식과 문화에 주는 배율 */
export const LAND = { gold: 0.22, study: 1.6, culture: 1, /** 이만큼 칸이 늘 때마다 용병 자리와 건물 한도가 1 늘어난다 */ step: 40 };
export const TOWER = { slingDamage: 34, slingRange: 24, slingNear: 5, slingSplash: 3.2, slingWait: 4.5, trapDamage: 22, trapWait: 5, wait: 1.2, levelRange: 1.5, damage: 13, range: 18, hallDamage: 12, hallRange: 16 };
/** 맞고 막고 비틀거리는 수치. 무기마다 다른 값은 items.ts의 WEAPONS에 있다. */
export const COMBAT = {
  /** 흔들림: 힘 1마다 쌓이는 양, 초당 빠지는 양, 한도, 방어구가 더하는 한도 */
  poise: { per: 34, decay: 16, base: 75, guard: 150 },
  /** 비틀거리는 초: 보통, 튕겨났을 때, 막기가 깨졌을 때, 다시 비틀거리지 않는 초 */
  stagger: { hit: 0.5, parried: 1, broken: 1.1, rest: 1.8 },
  /** 막을 때 드는 기력: 힘 1마다, 체력 대비 피해마다. 막기를 새로 들 때마다 raise가 든다. */
  block: { power: 13, damage: 70, raise: 5, parryGain: 15 },
  /** 치켜드는 동안 노리는 쪽으로 몸을 돌리는 빠르기 (초당 라디안) */
  track: 4.5,
  /** 가까이서 얻어맞으면 당기던 시위가 이만큼 풀리고(0~1), 총을 재던 손이 이만큼(초) 늦어진다. */
  flinch: { draw: 0.6, reload: 0.3 },
  /** 활의 피해: 당기지 않았을 때의 몫과, 덜 당길수록 더 약해지는 굽이. 짧게 당겨 마구 쏘는 것보다 끝까지 당기는 쪽이 낫다. */
  pull: { least: 0.2, bend: 1.6 },
  /** 뒤에서, 비틀거리는 적에게, 머리에, 운 좋게 맞혔을 때의 배율 */
  back: 1.3, fangBack: 1.5, reel: 1.2, head: 1.6, luck: { chance: 0.05, power: 1.5 },
};
/** 박자: 한 번 내려치는 초, 맞은 것으로 보는 구간(from부터 다음 박자의 late까지), 이어 맞힐 때마다 붙는 속도, 맞힌 순간 더 하는 일(박자 하나의 비율), 누르지 않아도 가락이 버티는 박자 수 */
export const BEAT = { every: 0.78, from: 0.7, late: 0.1, bonus: 0.1, max: 5, burst: 0.25, rest: 4 };

/** 하루의 길이와 밤이 시작되는 때. 밤에는 불과 겉옷이 없으면 추워진다. */
export const DAY = { length: 600, dusk: 0.62, night: 0.7, dawn: 0.96 };
/** 배부름과 온기가 모두 well을 넘으면 든든해서 일, 회복, 피해가 좋아지고, 하나라도 weak 아래면 느려지고, 바닥나면 크게 처지고 상처가 낫지 않는다. 죽지는 않는다. */
export const SURVIVAL = { hungerPerMin: 6, /** 일하거나 싸울 때 */ toil: 1.3, coldPerMin: 110, warmPerSec: 5, sunPerSec: 1.5, well: 60, weak: 20, dishes: 5 };
/** 몸을 녹일 수 있는 건물과 겉면에서의 거리 */
export const FIRES: Partial<Record<BuildingType, number>> = { hall: 5, cookfire: 6, workshop: 3, house: 2.5, barracks: 2.5 };
/** 몸의 높이와 화살이 떨어지는 힘 (m/s²) */
export const BODY = { radius: 0.45, height: 1.8, chest: 1.25, gravity: 9.8 };
/** 우리 영토는 공방전 전까지 안전하다. 규칙은 law.ts에 있다. */

export const noStock = (): Stock => ({ wood: 0, stone: 0, food: 0, meat: 0, hide: 0, herb: 0, fiber: 0, copper: 0, iron: 0, gem: 0, gold: 0, plank: 0, brick: 0, cloth: 0, leather: 0, bronze: 0, steel: 0, powder: 0, coal: 0, oil: 0, parts: 0, fuel: 0, circuit: 0 });
