import type { BuildingType, Cost, Difficulty, Era, FactionId, FolkWar, FolkWork, Good, Job, Policy, ResourceKind, Stock, UnitKind } from './types';

export const TICK = 1 / 20;
/** 칸 하나의 한 변(m). 맵의 크기를 바꿀 때 칸의 수(GRID)를 그대로 두면 땅에 관한 수치를 다시 맞추지 않아도 된다. */
export const TILE = 16;
export const GRID = 20;
export const WORLD = TILE * GRID;
export const MATCH_SECONDS = 75 * 60;
/** 터전 승리에 필요한 땅의 비율. 문명이 둘, 셋, 넷일 때. 여럿이 나눠 가질수록 낮다. */
export const TERRITORY_WIN = [0.55, 0.45, 0.36];
/** 정복에 필요한 상대 화톳마루의 수. 문명이 둘, 셋, 넷일 때. 우리 손으로 무너뜨린 것만 센다. 끝까지 홀로 남아도 이긴다. */
export const HALLS_WIN = [1, 2, 2];
/** 막바지: from부터 to까지 승리의 문턱이 고르게 낮아진다. 땅, 문화, 버티는 초에 곱하는 마지막 값과 화톳마루에 남는 상처의 한도에 더하는 값. halls는 막바지에 무너뜨린 화톳마루 한 곳을 몇 곳으로 치는가 */
export const LATE = { from: 60 * 60, to: 70 * 60, land: 0.8, culture: 0.75, hold: 2 / 3, scar: 0.2, halls: 2 };

export const FACTIONS: Record<FactionId, { name: string; color: string; roof: string; motto: string }> = {
  // 아이디는 옛 이름 그대로다. moru 로마, irang 이집트, seori 중국, neoul 아즈텍 (docs/08-civilizations.md)
  moru: { name: '로마', color: '#a8282c', roof: '#b4573a', motto: '길이 닿는 곳까지가 우리 땅이다' },
  irang: { name: '이집트', color: '#e2b23c', roof: '#d8bf92', motto: '물이 물러난 자리에 돌이 선다' },
  seori: { name: '중국', color: '#3a55b4', roof: '#5f676f', motto: '어제 적어 둔 것에서 오늘을 시작한다' },
  neoul: { name: '아즈텍', color: '#25a88c', roof: '#cdb98f', motto: '호수 위에 세운 도시, 못 갈 곳이 없다' },
};
export const WILD = { name: '야만인', color: '#6d5a48' };

export const ERA_NAMES: Record<Era, string> = { 0: '첫불', 1: '돌터', 2: '큰길', 3: '굴뚝', 4: '번갯불' };
export const ERA_IDS: Era[] = [0, 1, 2, 3, 4];
export const LAST_ERA: Era = 4;
export const DIFFICULTY_NAMES: Record<Difficulty, string> = { easy: '쉬움', normal: '보통' };

/**
 * 문명마다 다른 능력. 새 문명을 더할 때는 FACTIONS와 여기에 한 줄씩 넣으면 된다.
 * 야만인에게 붙지 않도록 civs.ts의 traitOf로만 읽는다. 능력이 하는 일도 civs.ts에 있다.
 */
export interface Trait {
  name: string; desc: string; gather?: Partial<Record<ResourceKind, number>>; build?: number; damage?: number; speed?: number; study?: number; craft?: number; cold?: number;
  /** 능력의 이름과 설명. 화면은 이것을 그대로 보인다. */
  perks: { name: string; desc: string }[];
  /** 드는 양에 더하는 비율 */
  carry?: number;
  /** 우리 땅 위에서 걷는 속도 */
  road?: number;
  /** 전사가 지을 때 받는 건축가 덤의 비율, 성벽을 세울 수 있는 땅 밖의 거리 */
  spade?: { builder: number; reach: number };
  /** near 안에 모인 용병이 count명 이상이면 받는 피해가 cut만큼 준다. */
  shields?: { near: number; count: number; cut: number };
  /** 밤에 빨라지는 짓기, 새벽에 밭마다 거두는 양과 얻는 지식(fields채까지), 더 지을 수 있는 밭 */
  flood?: { build: number; crop: Cost; lore: { each: number; fields: number }; farms: number };
  /** 금 1을 갚는 곡식과 남겨 두는 곡식 */
  grainPay?: { rate: number; keep: number };
  /** 기념비와 걸작이 every초를 견딜 때마다 문화가 gain씩, max까지 */
  lasting?: { every: number; gain: number; max: number };
  /** 벼림터에 재료를 두 가지 이상 맡겼을 때 빨라지는 가공 */
  division?: number;
  /** 장비를 every개 만들 때마다 용병의 체력과 피해가 gain씩, max까지 */
  arsenal?: { every: number; gain: number; max: number };
  /** era 시대부터 깨달은 기술을 깎아 주는 비율과 깨달을 때마다 얻는 지식 */
  records?: { off: number; knowledge: number; era: Era };
  /** 몰아낸 야영지가 1분마다 보내는 자원. 작은 야영지, 소굴, 요새 차례 */
  tribute?: Cost[];
  /** 쓰러뜨렸을 때 되찾는 기력과 체력(비율), 빨라지는 정도와 시간 */
  momentum?: { stamina: number; hp: number; speed: number; seconds: number };
}
export const TRAITS: Record<FactionId, Trait> = {
  moru: {
    name: '길과 진영', desc: '우리 땅에서 빨리 걷고, 땅 밖에도 성벽을 세우고, 뭉친 용병이 단단합니다',
    perks: [
      { name: '돌로 놓은 길', desc: '우리 땅 위에서 나와 용병이 20% 빨리 걷습니다' },
      { name: '군단의 삽', desc: '누구나 20% 빨리 짓고, 전사도 건축가처럼 짓습니다. 우리 땅에서 24m 안의 빈 땅에 성벽, 성문, 가시덫을 세웁니다. 공방전 중에도 빨리 고칩니다' },
      { name: '맞댄 방패', desc: '용병이 셋 이상 붙어 서면 받는 피해가 30% 줄어듭니다' },
    ],
    build: 0.2, road: 0.2, spade: { builder: 0.6, reach: 24 }, shields: { near: 4, count: 3, cut: 0.3 },
  },
  irang: {
    name: '넘침과 거둠', desc: '밤에 빨리 짓고 새벽에 한꺼번에 거둡니다. 용병에게 곡식을 주고, 오래된 기념비가 문화를 더 냅니다',
    perks: [
      { name: '넘침과 거둠', desc: '밤에는 밭이 쉬는 대신 50% 빨리 짓습니다. 새벽에 밭마다 곡식 50을 거두고, 강물의 높이를 적어 지식 35를 얻습니다(지식은 밭 넷까지). 밭을 하나 더 짓습니다' },
      { name: '곡식 품삯', desc: '용병 유지비를 금 대신 곡식으로 냅니다. 금 2에 곡식 3. 곡식이 150 아래면 금으로 냅니다' },
      { name: '오래가는 돌', desc: '기념비와 걸작은 5분마다 문화를 10%씩 더 냅니다. 50%까지' },
    ],
    flood: { build: 0.5, crop: { food: 50 }, lore: { each: 35, fields: 4 }, farms: 1 }, grainPay: { rate: 1.5, keep: 150 }, lasting: { every: 300, gain: 0.1, max: 0.5 },
  },
  seori: {
    name: '틀과 글', desc: '재료를 나눠 맡겨 빨리 가공하고, 장비를 만들수록 용병이 강해지고, 깨달음의 이득이 큽니다',
    perks: [
      { name: '나눠 맡기', desc: '벼림터에 재료를 두 가지 이상 맡기면 가공이 40% 빨라집니다' },
      { name: '나라 병기고', desc: '장비를 5개 만들 때마다 용병의 체력과 피해가 4% 커집니다. 16%까지. 좋은 등급도 더 잘 나옵니다' },
      { name: '적어 두는 나라', desc: '돌터부터 깨달은 기술을 절반 값에 배우고, 깨달을 때마다 지식 15를 받습니다' },
    ],
    craft: 0.25, division: 0.4, arsenal: { every: 5, gain: 0.04, max: 0.16 }, records: { off: 0.5, knowledge: 15, era: 1 },
  },
  neoul: {
    name: '조공과 기세', desc: '몰아낸 야영지에서 자원이 들어오고, 적을 쓰러뜨리면 힘이 솟고, 짐을 많이 듭니다',
    perks: [
      { name: '조공 장부', desc: '몰아낸 야영지가 야만인이 돌아올 때까지 1분마다 자원을 보냅니다. 다른 문명의 땅이 되면 끊깁니다' },
      { name: '이어지는 기세', desc: '적이나 짐승을 쓰러뜨리면 기력 35와 체력 4%를 되찾고 5초 동안 20% 빨라집니다' },
      { name: '짐꾼의 걸음', desc: '한 번에 드는 양이 20% 많습니다' },
    ],
    carry: 0.2, tribute: [{ wood: 6, food: 4, fiber: 2 }, { stone: 7, hide: 2, copper: 3, gold: 2 }, { gold: 5, copper: 5, gem: 0.2 }],
    momentum: { stamina: 35, hp: 0.04, speed: 0.2, seconds: 5 },
  },
};

export const JOBS: Record<Job, { name: string; desc: string }> = {
  gatherer: { name: '채집가', desc: '캐는 속도와 드는 양이 크게 늘어납니다' },
  builder: { name: '건축가', desc: '짓고 고치는 속도가 크게 빨라집니다' },
  crafter: { name: '장인', desc: '가공이 빠르고 장비를 싸게 만듭니다' },
  soldier: { name: '전사', desc: '무기마다 다른 전투 스킬을 씁니다' },
};
export const JOB_NAMES: Record<Job, string> = { gatherer: '채집가', builder: '건축가', crafter: '장인', soldier: '전사' };
/** 숙련 1~5단계에 필요한 점수 */
export const MASTERY = [0, 60, 180, 420, 850];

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
  starts: [13 * 60, 27 * 60, 42 * 60, 58 * 60, 70 * 60],
  /** 마지막 버티기가 연 공방전에서 끝나지 않으면, 이만큼 지나야 다시 열 수 있다. */
  rest: 120,
  /** 화톳마루가 입은 피해 가운데 고쳐지지 않는 비율과 그 한도. 공방전이 거듭될수록 정복에 가까워진다. */
  scar: { share: 0.85, max: 0.75 },
  /** 공방전의 차례마다 화톳마루가 받는 피해에 곱하는 값. 끝을 볼 때가 된 넷째부터 크게 다친다. */
  breach: [1, 1, 1, 1.35, 1.6],
};

/** 봉화대가 하나 무너지면 남은 봉화대에 불이 올라, 그 공방전 동안 하나마다 이만큼 배로 더 단단해진다. 한 번에 쓸어 가지 못하고 어디를 칠지 골라야 한다. */
export const BEACON = { rouse: 1.5 };

/** 성벽과 성문의 충돌 모양 (길이, 두께의 절반) */
export const BARRIER = { halfLength: 3, halfThick: 1 };
/** 건물이 땅에서 차지하는 밑변(m). w는 너비, d는 깊이(앞은 +z). round는 지름 w인 원, open은 밟고 지나다니는 곳 */
export interface Footprint { w: number; d: number; round?: true; open?: true }
export const SIZE: Record<BuildingType, Footprint> = {
  hall: { w: 16, d: 14 }, storehouse: { w: 8, d: 7 }, house: { w: 7, d: 6 }, workshop: { w: 10, d: 8 },
  barracks: { w: 12, d: 10 }, outpost: { w: 6, d: 6, round: true }, wall: { w: 6, d: 2 }, gate: { w: 12, d: 3 },
  cookfire: { w: 3.6, d: 3.6, round: true }, farm: { w: 12, d: 10, open: true }, trap: { w: 2, d: 2, round: true, open: true }, mine: { w: 8, d: 7 },
  stable: { w: 12, d: 8 }, siegeyard: { w: 14, d: 12 }, slingtower: { w: 6.5, d: 6.5, round: true }, stage: { w: 15, d: 13 },
  tower: { w: 5, d: 5, round: true }, academy: { w: 12, d: 9 }, market: { w: 12, d: 10 }, monument: { w: 5, d: 5 },
  wonder: { w: 24, d: 24 }, observatory: { w: 18, d: 18 },
  // 발사대와 불가사의. docs/11-eras-and-victory.md의 '크기와 자리'
  launchpad: { w: 24, d: 24 }, lighthouse: { w: 18, d: 18 }, garden: { w: 24, d: 24 }, archive: { w: 24, d: 20 }, greatgate: { w: 24, d: 14 }, glasshall: { w: 24, d: 24 }, irontower: { w: 22, d: 22 }, skyear: { w: 24, d: 24 }, shellhouse: { w: 24, d: 22 },
};
/** 처음 지었을 때의 꼭대기 높이(m): 첫불, 돌터, 큰길부터. 한 단계 올릴 때마다 10%쯤 높아진다. 모델과 화면이 쓴다. */
export const HEIGHT: Record<BuildingType, [number, number, number]> = {
  hall: [14, 18, 24], storehouse: [6, 7, 8], house: [5.5, 7, 9], workshop: [7, 8, 9], barracks: [7, 8, 9], outpost: [13, 15, 18], wall: [3.2, 4.6, 6], gate: [6, 8, 10],
  cookfire: [3, 3, 3], farm: [2.5, 2.5, 2.5], trap: [0.9, 0.9, 0.9], mine: [8, 8, 9], stable: [7, 7, 8], siegeyard: [9, 9, 11], slingtower: [13, 13, 13], stage: [10, 10, 10],
  tower: [14, 14, 17], academy: [10, 10, 13], market: [6, 6, 7], monument: [12, 12, 15], wonder: [44, 44, 44], observatory: [28, 28, 28],
  launchpad: [55, 55, 55], lighthouse: [52, 52, 52], garden: [40, 40, 40], archive: [40, 40, 40], greatgate: [42, 42, 42], glasshall: [40, 40, 40], irontower: [55, 55, 55], skyear: [44, 44, 44], shellhouse: [42, 42, 42],
};
/** 놓을 때 띄울 거리(m): 건물끼리, 성벽과 건물, 우리 봉화대끼리. way는 성문 가운데 뚫린 길의 너비, node는 자원과의 틈 */
export const SPACING = { gap: 2.4, barrier: 0.2, outpost: 24, way: 6, node: 0.8, /** 나란한 성벽 두 칸이 겹쳐도 되는 길이 */ overlap: 2.8, /** 터를 닦으며 치운 것에서 곳간으로 들어오는 몫 */ clear: 0.25 };
/** 한 번에 끌어 놓는 성벽의 칸 수 */
export const LINE_MAX = 12;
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
  hall: { name: '화톳마루', desc: '문명의 중심. 직업을 바꾸고 다시 일어나는 곳', cost: {}, hp: 5000, work: 1, radius: 7, claim: 3, era: 0 },
  storehouse: { name: '곳간', desc: '숲이나 바위 곁에 지으면 멀리 나르지 않고, 더 빨리 캡니다', cost: { wood: 40, stone: 20 }, hp: 500, work: 16, radius: 3.5, claim: 0, era: 0, limit: per(2, 4, 6, 7, 8) },
  house: { name: '살림집', desc: '주민과 용병이 한 명씩 더 오고, 문간에서 쉬며 낫습니다', cost: { wood: 45, fiber: 20 }, hp: 450, work: 18, radius: 3, claim: 0, era: 0, limit: per(2, 4, 6, 7, 8) },
  workshop: { name: '벼림터', desc: '연장과 무기를 만들고, 나무와 돌을 더 좋은 재료로 바꿉니다', cost: { wood: 55, stone: 45 }, hp: 650, work: 24, radius: 4, claim: 0, era: 0, limit: per(1, 2, 2, 3, 3) },
  barracks: { name: '수련터', desc: '함께 싸울 용병을 금으로 고용합니다. 나도 조금 세집니다', cost: { wood: 60, stone: 45, fiber: 10 }, hp: 750, work: 28, radius: 5, claim: 0, era: 0, limit: per(1, 2, 3) },
  outpost: { name: '봉화대', desc: '땅을 넓힙니다. 그 안의 자원이 저절로 모입니다', cost: { wood: 85, stone: 105 }, hp: 650, work: 36, radius: 3, claim: 2, era: 0, limit: per(3, 6, 7, 9, 11) },
  wall: { name: '성벽', desc: '적의 길을 막습니다. 끌면 한 줄로 이어집니다', cost: { stone: 36 }, hp: 1100, work: 12, radius: 1, claim: 0, era: 0 },
  gate: { name: '성문', desc: '우리 편만 지나가는 문입니다', cost: { wood: 44, stone: 36 }, hp: 900, work: 20, radius: 1.5, claim: 0, era: 0 },
  cookfire: { name: '화덕', desc: '요리해서 배를 채우고, 밤에 몸을 녹입니다', cost: { wood: 20, stone: 15 }, hp: 250, work: 8, radius: 1.8, claim: 0, era: 0, limit: per(2, 4, 6) },
  farm: { name: '밭', desc: '곡식과 섬유가 저절로 모이고, 1분마다 손으로 더 거둡니다', cost: { wood: 30, fiber: 15 }, hp: 300, work: 16, radius: 5, claim: 0, era: 0, limit: per(1, 3, 5, 6, 7) },
  trap: { name: '가시덫', desc: '밟은 적이 다치고 느려집니다', cost: { wood: 18, stone: 8 }, hp: 150, work: 5, radius: 1, claim: 0, era: 0, limit: per(4, 8, 14, 18, 22) },
  mine: { name: '채굴장', desc: '곁의 돌과 광석을 저절로 캡니다. 모자란 것부터', cost: { plank: 10, stone: 40 }, hp: 500, work: 26, radius: 3.5, claim: 0, era: 1, limit: per(0, 2, 4, 5, 6) },
  stable: { name: '마구간', desc: '말로 빨리 다니고, 짐수레로 많이 나릅니다', cost: { plank: 14, fiber: 30 }, hp: 550, work: 28, radius: 4, claim: 0, era: 1, limit: per(0, 1, 1) },
  siegeyard: { name: '공성터', desc: '성벽을 부술 충차와 투석기를 만듭니다. 나중에는 대포와 탱크', cost: { plank: 18, bronze: 6, stone: 40 }, hp: 650, work: 34, radius: 6, claim: 0, era: 1, limit: per(0, 1, 2) },
  slingtower: { name: '투석탑', desc: '몰려온 적을 한꺼번에 때립니다. 느립니다', cost: { brick: 20, plank: 14, steel: 4 }, hp: 950, work: 38, radius: 3.25, claim: 0, era: 2, limit: per(0, 0, 4, 6, 8) },
  stage: { name: '놀이마당', desc: '문화가 쌓이고 용병 유지비가 줄어듭니다', cost: { plank: 20, cloth: 10, brick: 10 }, hp: 600, work: 50, radius: 6.5, claim: 0, era: 2, limit: per(0, 0, 2, 3, 3) },
  tower: { name: '화살탑', desc: '다가온 적에게 저절로 활을 쏩니다', cost: { brick: 14, plank: 8 }, hp: 700, work: 26, radius: 2.5, claim: 0, era: 1, limit: per(0, 4, 8, 10, 12) },
  academy: { name: '배움터', desc: '기술을 빨리 배웁니다. 앞에서 책을 읽으면 더 빨라집니다', cost: { plank: 14, brick: 10 }, hp: 600, work: 34, radius: 4.5, claim: 0, era: 1, limit: per(0, 2, 3, 4, 4) },
  market: { name: '장터', desc: '남는 것을 팔아 모자란 것을 삽니다. 금도 벌어 옵니다', cost: { plank: 12, stone: 40, cloth: 4 }, hp: 550, work: 28, radius: 5, claim: 0, era: 1, limit: per(0, 1, 2, 2, 3) },
  monument: { name: '기념비', desc: '문화가 쌓여 문화 승리에 다가갑니다', cost: { brick: 16, gem: 2 }, hp: 600, work: 34, radius: 2.5, claim: 0, era: 1, limit: per(0, 2, 4, 5, 6) },
  wonder: { name: '천년화톳대', desc: '걸작. 문화 승리에 꼭 필요함', cost: { brick: 50, plank: 40, bronze: 16, gem: 6 }, hp: 2600, work: 420, radius: 12, claim: 1, era: 2, limit: per(0, 0, 1) },
  observatory: { name: '별바라기터', desc: '별을 읽어 지식을 얻음. 우주선의 길잡이가 됨 (과학 승리)', cost: { brick: 40, plank: 30, steel: 14, gem: 5 }, hp: 2200, work: 380, radius: 9, claim: 0, era: 2, limit: per(0, 0, 1) },
  launchpad: { name: '발사대', desc: '우주선을 만들어 쏘아 올리면 과학 승리', cost: { brick: 28, steel: 16, parts: 8 }, hp: 2200, work: 280, radius: 12, claim: 0, era: 4, limit: per(0, 0, 0, 0, 1) },
  // 불가사의. 세상에 하나뿐이다. 규칙과 덤은 wonders.ts에 있다.
  lighthouse: { name: '밤바다 등대', desc: '땅과 장터에서 걷는 금 +40%', cost: { brick: 36, plank: 30, bronze: 8, gold: 40 }, hp: 2200, work: 280, radius: 9, claim: 0, era: 1, limit: per(0, 1, 1) },
  garden: { name: '층층 뜰', desc: '밭의 거둠 +60%, 배가 30% 천천히 고픔', cost: { brick: 36, plank: 30, food: 120, fiber: 60 }, hp: 2200, work: 280, radius: 12, claim: 0, era: 1, limit: per(0, 1, 1) },
  archive: { name: '두루마리 큰집', desc: '지식 +20%', cost: { brick: 50, plank: 40, cloth: 24, gold: 60 }, hp: 2200, work: 340, radius: 10, claim: 0, era: 2, limit: per(0, 0, 1) },
  greatgate: { name: '하늘 관문', desc: '성벽, 성문, 탑, 봉화대 체력 +35%', cost: { brick: 60, plank: 30, steel: 12, stone: 120 }, hp: 2600, work: 340, radius: 7, claim: 0, era: 2, limit: per(0, 0, 1) },
  glasshall: { name: '유리 큰집', desc: '벼림터 가공 +40%, 좋은 등급이 더 잘 나옴', cost: { brick: 50, steel: 24, parts: 16, gem: 4 }, hp: 2200, work: 400, radius: 12, claim: 0, era: 3, limit: per(0, 0, 0, 1) },
  irontower: { name: '쇠그물탑', desc: '문화 +20%', cost: { steel: 44, parts: 20, plank: 30 }, hp: 2200, work: 400, radius: 11, claim: 0, era: 3, limit: per(0, 0, 0, 1) },
  skyear: { name: '하늘 귀', desc: '우주선 부품을 30% 빨리 만듦. 상대 발사대가 늘 지도에 보임', cost: { steel: 36, parts: 20, circuit: 12 }, hp: 2200, work: 440, radius: 12, claim: 0, era: 4, limit: per(0, 0, 0, 0, 1) },
  shellhouse: { name: '조개 노래집', desc: '문화 +15%, 온누리 잔치를 45초 짧게 지킴', cost: { brick: 60, steel: 24, cloth: 30, circuit: 8 }, hp: 2200, work: 440, radius: 11, claim: 0, era: 4, limit: per(0, 0, 0, 0, 1) },
};

/** 올려 지을 수 있는 건물의 최고 단계와 한 단계마다 좋아지는 비율. 비용은 처음 값의 cost배 */
export const UPGRADE = { max: { 0: 1, 1: 2, 2: 3, 3: 3, 4: 3 } as Record<Era, number>, cost: 0.9, hp: 0.4, power: 0.5, /** 처음 지을 때보다 드는 일의 비율 */ work: 0.9, /** 잘 마무리한 건물이 더 갖는 체력 */ fine: 0.15, /** 이 단계부터 봉화대가 한 칸 더 멀리 닿는다. */ reach: 3, types: ['outpost', 'house', 'storehouse', 'workshop', 'barracks', 'farm', 'mine', 'tower', 'slingtower', 'wall', 'gate', 'academy', 'market', 'monument'] as BuildingType[] };

/** 짓는 네 단계. upto까지 일하려면 mats 비율만큼 자재가 와 있어야 한다. by는 그 단계에서 함께 도움이 되는 도구 */
export const STAGES = [
  { name: '터 닦기', upto: 0.2, mats: 0.25, by: 'pick' }, { name: '뼈대 세우기', upto: 0.5, mats: 0.55, by: 'axe' },
  { name: '벽 올리기', upto: 0.8, mats: 0.85, by: 'pick' }, { name: '지붕과 마무리', upto: 1, mats: 1, by: 'hammer' },
] as const;

/** 자재가 터, 뼈대, 벽, 지붕에 들어가는 몫. 적지 않은 것은 OTHER를 따른다. */
export const PARTS: Partial<Record<Good, readonly number[]>> = {
  wood: [0.15, 0.55, 0, 0.3], plank: [0.15, 0.4, 0, 0.45], stone: [0.5, 0, 0.5, 0], brick: [0.2, 0, 0.8, 0], fiber: [0, 0, 0.4, 0.6],
  bronze: [0, 1, 0, 0], steel: [0.1, 0.9, 0, 0], cloth: [0, 0, 0, 1], gem: [0, 0, 0, 1], parts: [0, 0.4, 0, 0.6], circuit: [0, 0, 0, 1],
};
export const PARTS_OTHER = [0.25, 0.3, 0.3, 0.15];
const SMALL = [1, 1, 1, 1], USUAL = [2, 2, 2, 1], LARGE = [2, 4, 4, 1], GRAND = [4, 8, 8, 4];
/** 단계마다 건물 둘레에 생기는 일감의 수 */
export const TASKS: Record<BuildingType, readonly number[]> = {
  hall: LARGE, storehouse: USUAL, house: USUAL, workshop: LARGE, barracks: LARGE, outpost: USUAL, wall: SMALL, gate: LARGE, cookfire: SMALL, farm: USUAL, trap: SMALL, mine: USUAL,
  stable: LARGE, siegeyard: LARGE, slingtower: USUAL, stage: LARGE, tower: USUAL, academy: LARGE, market: LARGE, monument: USUAL, wonder: GRAND, observatory: GRAND,
  launchpad: GRAND, lighthouse: GRAND, garden: GRAND, archive: GRAND, greatgate: GRAND, glasshall: GRAND, irontower: GRAND, skyear: GRAND, shellhouse: GRAND,
};
/** 일감 곁(reach m)을 벗어나 건물 옆에서 하면 off만큼만, 남이 하던 일감에 붙으면 same만큼만 나아간다. 서로 다른 일감을 하면 한 사람마다 crew를 더한다. walk는 걷는 몫으로 뺀 일의 비율 */
export const TASK = { reach: 2.8, off: 0.7, same: 0.4, crew: 0.1, walk: 0.85 };

export const HERO = {
  speed: 5.6, sprint: 1.5, hp: 180, stamina: 100, staminaRegen: 24, sprintDrain: 9,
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
  /** 우리 탈것을 지키는 거리: 이 안의 용병이, 탈것에서 이만큼 가까운 적을 먼저 막는다. */
  escort: { from: 16, foe: 7, hit: 4.5 },
  leash: { auto: 16, guard: 9, attack: 20, follow: 13, /** 지키는 민병이 화톳마루에서 벗어나지 않는 거리 */ folk: 34 },
};

/**
 * 주민: 평소에 일하고 전쟁 때 민병이 된다. 규칙은 folk.ts, 정한 까닭은 docs/15-npc.md.
 * gather와 build는 맨손 플레이어에 견준 솜씨, use는 캔 양에 비해 자원이 줄어드는 비율, crew는 한 공사에 붙는 수,
 * shy는 캐는 플레이어와 야영지에서 떨어지는 거리, fear는 덤비는 적을 보고 달아나는 거리, want는 창고에 바라는 양의 비
 */
export const FOLK = {
  first: 3, gather: 0.25, build: 0.25, carry: 5, use: 0.4, crew: 2, rest: 13, pace: 0.8, shy: 5, fear: 12, patience: 40,
  /** 빈자리에 다음 사람이 오기까지의 초. 공방전 중에는 아무도 오지 않는다. */
  back: 12,
  /** 명령으로 쉬는 주민을 깨울 수 있는 사이. 단추를 거듭 눌러 쉬는 시간을 없애지 못하게 한다. */
  wake: 60,
  want: { wood: 200, stone: 180, food: 110, fiber: 60 } as Partial<Record<ResourceKind, number>>,
  /** 문명 수마다, 시대별 주민의 한도와 용병까지 더한 한도 */
  cap: { 2: [5, 6, 7, 8, 8], 3: [5, 5, 6, 7, 7], 4: [4, 4, 5, 5, 5] } as Record<number, number[]>,
  total: { 2: 18, 3: 15, 4: 11 } as Record<number, number>,
};

export const FOLK_WORKS: Record<FolkWork, { name: string; desc: string }> = {
  even: { name: '고르게', desc: '절반까지 공사를 거들고 나머지는 자원을 캡니다' },
  gather: { name: '자원 먼저', desc: '모두 나무, 돌, 곡식, 섬유를 캡니다' },
  build: { name: '짓기 먼저', desc: '공사와 고치기부터 합니다' },
};
export const FOLK_WARS: Record<FolkWar, { name: string; desc: string }> = {
  guard: { name: '지키기', desc: '무기를 들고 화톳마루 둘레로 들어온 적을 막습니다' },
  follow: { name: '따라오기', desc: '무기를 들고 나를 따라다닙니다. 마을은 빕니다' },
  hide: { name: '숨기', desc: '집에 들어가 다치지 않습니다. 싸우지도 않습니다' },
};

export interface CampSpec { /** 시대마다 부르는 이름 */ names: string[]; crew: UnitKind[]; power: number; /** 다시 모이는 초 */ back: number; /** 알아채는 거리 */ wake: number; gold: number; loot: Cost; /** 장비가 나올 확률 */ gear: number; /** 큰 공격의 반경 */ slam: number }
/** 야영지의 등급. 중앙과 귀한 자원 곁일수록 세다. */
export const CAMPS: Record<number, CampSpec> = {
  1: { names: ['작은 야영지', '떠돌이 야영지', '도적 야영지', '총잡이 은신처', '무법자 은신처'], crew: ['raider', 'raider', 'slinger'], power: 1, back: 240, wake: 9, gold: 25, loot: { wood: 20, stone: 20, fiber: 12, herb: 4 }, gear: 0.2, slam: 0 },
  2: { names: ['야만인 소굴', '말뚝 두른 소굴', '도적 산채', '화약 소굴', '무법자 소굴'], crew: ['raider', 'raider', 'slinger', 'raider', 'chief'], power: 1.3, back: 330, wake: 10, gold: 60, loot: { stone: 30, hide: 10, herb: 8, gem: 1 }, gear: 0.45, slam: 2.6 },
  3: { names: ['우두머리의 요새', '우두머리의 울타리성', '도적 두목의 산성', '화약 두목의 요새', '무법자 두목의 요새'], crew: ['raider', 'raider', 'slinger', 'raider', 'chief', 'slinger', 'raider'], power: 1.5, back: 420, wake: 11, gold: 120, loot: { stone: 40, hide: 16, copper: 20, gem: 3 }, gear: 0.8, slam: 3.2 },
};
export const CAMP = {
  /** 야영지에서 이만큼 벗어나면 돌아간다. */
  leash: 27,
  /** 되살아날 때마다, 그리고 판이 끝날 때까지 시간이 흐르며 늘어나는 세기 */
  grow: 0.06, growMax: 0.35, late: 0.28,
  /** 뒤처진 무리가 떠나기까지의 초(가장 짧게, 야영지마다 더해지는 폭)와, 떠나고 오는 것이 보이지 않을 거리 */
  shift: { wait: 60, spread: 180, unseen: 60 },
  /** 총 든 무리가 쏘는 거리, 두목이 화약 단지를 던지는 거리 */
  gun: 15, bomb: { from: 4.5, to: 15 },
  /** 첫불의 떠돌이가 돌을 던지는 거리와 쉬는 초. 사람보다 느리게 치켜들어 보고 피할 수 있다. */
  stone: { from: 6.5, to: 13, wait: 6, windup: 0.5 },
};
/** 무리의 시대마다 더 얻는 것. 야영지 등급을 곱한다. */
export const SPOILS: Cost[] = [{}, { bronze: 2 }, { bronze: 1, steel: 2 }, { steel: 2, powder: 2 }, { steel: 3, parts: 1 }];
export const RAID = {
  /** 첫 습격 시각과 간격, 예고부터 출발까지, 습격이 이어지는 초, 노리는 거리 */
  first: 330, every: 540, notice: 30, length: 80, reach: 95,
  /** 한 습격과 다음 습격 사이의 최소 간격 */
  rest: { easy: 200, normal: 110 } as Record<Difficulty, number>,
  gold: 20,
};
/** 떠돌이 상인. first에 처음 오고, 그 뒤로는 공방전이 끝나고 after초 뒤. notice초 전에 알리고 stay초 머문다. */
export const TRADER = {
  first: 7 * 60, after: 120, notice: 60, stay: 180,
  /** 바꿀 수 있는 거리, 길 가운데에서 비켜 서는 거리 */
  near: 5, aside: 3.4,
  /** 제안 하나가 바꾸는 값(금으로), 문명마다 한 제안을 받을 수 있는 횟수 */
  worth: 20, times: 2,
};
/** 이웃 마을. 문명이 둘이나 셋인 판의 빈 시작 자리 하나에 선다. */
export const HAMLET = {
  /** 부탁이 나오는 간격(초), 져다 줄 양, 부탁할 자원을 찾아보는 거리 */
  every: 240, load: 60, fields: 60,
  /** 시작 자리가 이보다 먼 문명(m)은 져다 줄 양을 이만큼 덜어 준다. 세 문명이면 마을과 대각선에 있는 문명이 여기에 든다. */
  far: 250, ease: 20,
  /** 부탁 하나를 들어준 값(금), 정의 끝, 공방전마다 줄어드는 정 */
  pay: 30, most: 6, fade: 1,
  /** 이웃이 1분마다 받는 금과 더 거느리는 용병 */
  gold: 6, mercs: 1,
  /** 부탁을 들어줄 수 있는 거리, 누구의 땅도 되지 않는 둘레(칸) */
  near: 9, ring: 1,
  /** 오두막 셋과 우물: 맵 가운데를 등진 쪽에서 벌어진 각과 거리. 그쪽으로는 길이 지나지 않는다. */
  huts: [{ turn: -0.62, away: 11.6 }, { turn: 0.02, away: 12.4 }, { turn: 0.63, away: 11.8 }], well: { turn: 0.32, away: 7 },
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
