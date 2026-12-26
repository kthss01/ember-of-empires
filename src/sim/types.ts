// 게임 규칙의 공통 규약. 화면(three.js)이나 DOM에 의존하지 않는다.
// GameState는 그대로 JSON으로 바꿀 수 있어야 한다 (멀티 서버 전송, 저장).

export interface Vec2 { x: number; z: number }

export type FactionId = 'neoul' | 'moru' | 'irang' | 'seori';
/** 땅에서 캐는 원재료 */
export type ResourceKind = 'wood' | 'stone' | 'food' | 'meat' | 'hide' | 'herb' | 'fiber' | 'copper' | 'iron' | 'gem' | 'gold' | 'coal' | 'oil';
/** 원재료를 가공한 재료 */
export type Material = 'plank' | 'brick' | 'cloth' | 'leather' | 'bronze' | 'steel' | 'powder' | 'parts' | 'fuel' | 'circuit';
export type Good = ResourceKind | Material;
export type Stock = Record<Good, number>;
export type Cost = Partial<Stock>;

export type Job = 'gatherer' | 'builder' | 'crafter' | 'soldier';
export type BuildingType =
  | 'hall' | 'storehouse' | 'house' | 'barracks' | 'outpost' | 'tower' | 'workshop' | 'wall' | 'gate'
  | 'cookfire' | 'farm' | 'mine' | 'stable' | 'siegeyard' | 'slingtower' | 'trap'
  | 'market' | 'academy' | 'monument' | 'stage' | 'wonder' | 'observatory' | 'launchpad' | WonderId;
/** 세상에 하나뿐인 불가사의. BuildingType의 'wonder'는 문명마다 하나씩 짓는 걸작이다. */
export type WonderId = 'lighthouse' | 'garden' | 'archive' | 'greatgate' | 'glasshall' | 'irontower' | 'skyear' | 'shellhouse';
/** 0 첫불, 1 돌터, 2 큰길, 3 굴뚝, 4 번갯불 */
export type Era = 0 | 1 | 2 | 3 | 4;
export interface Siege { phase: 'peace' | 'warning' | 'active'; /** 현재 단계가 끝나는 시각 */ until: number; round: number; /** 마지막 버티기가 연 공방전인가 */ called?: boolean; /** 이때까지는 마지막 버티기로 공방전을 다시 열 수 없다 */ rest?: number; /** 이번 공방전에서 문명마다 무너진 봉화대 수 */ lost?: Record<number, number> }
export type Difficulty = 'easy' | 'normal';
/** match는 문명 한 판, duel은 전투 연습, sandbox는 시험 모드 */
export type Mode = 'match' | 'duel' | 'sandbox';
/** 시험 모드의 설정. 그 판에만 있다. by는 시험하는 사람, speed는 시간의 빠르기(화면이 읽는다), endless는 자재를 저절로 채우기 */
export interface Sandbox {
  by: number; speed: number; safe: boolean; endless: boolean;
  /** 천천히 짓거나 올리는 건물의 id */ sites?: number[];
  /** 불러낸 캐릭터가 다시 일어날 자리. still은 움직이지 않는 허수아비 */ posts?: { id: number; at: Vec2; still?: boolean; fell?: boolean }[];
}
/** 시험 모드에서 불러내는 것: 허수아비, 싸우는 캐릭터, NPC */
export type Guest = 'dummy' | 'fighter' | Exclude<UnitKind, 'hero'>;
/** 시험 모드에서만 통하는 일. 뜻은 sandbox.ts에 있다. */
export type TestAct =
  | { act: 'era'; era: Era; /** 상대 문명의 시대를 바꾼다. */ foe?: boolean }
  | { act: 'civ'; faction: FactionId }
  | { act: 'techs'; all: boolean }
  | { act: 'fill' }
  | { act: 'ride'; vehicle: VehicleType; /** 꺼내자마자 올라탄다. */ sit: boolean }
  | { act: 'mendRides' } | { act: 'clearRides' }
  | { act: 'set'; speed?: number; safe?: boolean; endless?: boolean; war?: boolean }
  /** 하루의 때를 바꾼다. part는 clock.ts의 dayPart */
  | { act: 'sky'; part: number }
  | { act: 'job'; job: Job; /** 그 직업의 단계 1~5 */ rank?: number } | { act: 'heroLevel'; level: number } | { act: 'cards'; all: boolean }
  | { act: 'gear'; item: ItemId; grade: Grade; plus: number } | { act: 'supply' } | { act: 'emptyBag' }
  /** 건물. slow면 짓는 모습을 천천히 보인다. foe면 상대의 것으로 세운다. */
  | { act: 'build'; building: BuildingType; at: Vec2; rot?: number; slow?: boolean; foe?: boolean }
  | { act: 'level'; buildingId: number; level: number; slow?: boolean } | { act: 'mend'; buildingId: number } | { act: 'raze'; buildingId: number } | { act: 'razeAll'; foe: boolean }
  /** 사람을 불러낸다. mine이면 우리 편이다. era는 캐릭터의 장비와 야만인의 세기 */
  | { act: 'spawn'; who: Guest; count: number; era: Era; mine?: boolean } | { act: 'sweep'; who?: Guest };
/** 문명이 힘을 쏟는 방향 */
export type Policy = 'labour' | 'arms' | 'study' | 'trade';
export type Activity = 'idle' | 'walk' | 'gather' | 'build' | 'fight' | 'down';

export type TechId =
  | 'fire' | 'knap' | 'cord' | 'frame' | 'track'
  | 'kiln' | 'mining' | 'bronze' | 'wheel' | 'writing' | 'trade'
  | 'tame' | 'gunpowder' | 'ironwork' | 'siegecraft' | 'calendar' | 'arts' | 'drill'
  | 'steam' | 'rifling' | 'rail' | 'press' | 'assembly' | 'ordnance'
  | 'electric' | 'drilling' | 'tracks' | 'autofire' | 'rocketry' | 'broadcast';

/** axe는 나무를 베는 도구라 싸움도끼는 cleaver라고 부른다. */
export type WeaponKind = 'blade' | 'spear' | 'cleaver' | 'maul' | 'bow' | 'gun';
export type Slot = 'weapon' | 'head' | 'body' | 'feet' | 'cloak' | 'axe' | 'pick' | 'hammer' | 'charm' | 'charm2';
export type Tier = 1 | 2 | 3 | 4 | 5;
/** 도구는 아직 3단계까지다. */
export type ToolTier = 1 | 2 | 3;
/** 총은 종류마다 나오는 시대가 다르다. 쓰는 법은 arms.ts의 STYLES */
export type GunId = 'gun3' | 'rifle4' | 'pistol4' | 'shotgun5' | 'auto5' | 'machine5' | 'sniper5';
/** 쓰는 법이 다른 새 종류의 물건. 규격은 arms.ts의 STYLES */
export type StyleItemId = `${'dagger' | 'flail' | 'javelin'}${ToolTier}` | `${'crossbow' | 'twin' | 'longblade'}${2 | 3}` | 'sling1' | 'handgun3' | 'scatter3';
export type ItemId = GunId | StyleItemId | `${Exclude<WeaponKind, 'gun'> | 'head' | 'body' | 'feet' | 'cloak'}${Tier}` | `${'axe' | 'pick' | 'hammer'}${ToolTier}` | 'fang' | 'shell' | 'ember' | 'feather';
/** 0 일반, 1 고급, 2 희귀, 3 최고급 */
export type Grade = 0 | 1 | 2 | 3;
/** 가진 장비 하나. plus는 벼린 횟수 */
/** 쓰는 법이 다른 새 무기 종류. 수치는 arms.ts의 STYLES */
export type StyleId = 'dagger' | 'flail' | 'crossbow' | 'scatter' | 'rifle' | 'pistol' | 'shotgun' | 'auto' | 'machine' | 'sniper' | 'twin' | 'longblade' | 'javelin' | 'sling' | 'handgun';
export interface Gear {
  item: ItemId; plus: number; grade: Grade;
  /** 문명 전용으로 만든 것이면 만든 문명. 이름과 쓰는 법이 달라진다(arms.ts) */
  own?: FactionId;
  /** 총에 남은 알. 없으면 가득 차 있다. 탄창이 없는 총은 비었을 때만 0이다. */
  load?: number;
  /** 장비마다 붙는 번호. 여럿이 함께 쓰는 보관함에서 같은 것을 가리킨다. 없으면 bag.ts가 붙인다. */
  id?: number;
  perks?: PerkId[];
  /** 잠근 것은 녹이거나 팔거나 맡기지 못한다. */
  lock?: boolean;
  /** 가방 창에서 놓인 자리 */
  cell?: number;
  /** 만든 사람의 이름. 희귀 이상에만 남는다. */
  by?: string;
  /** 보관함에서 받을 사람의 이름표. until까지 그 사람만 꺼낸다. */
  keep?: { unit: number; until: number };
}
/** 희귀와 최고급에 붙는 덤. 뜻은 perks.ts에 있다. */
export type PerkId = 'sharp' | 'heavy' | 'breaker' | 'light' | 'thick' | 'knot' | 'cozy' | 'swift' | 'breath' | 'handy' | 'thrifty' | 'sack';
/** 장비를 걸치는 자리. spare는 쉬고 있는 둘째 무기 */
export type WearSlot = Slot | 'spare';
/** 빠른 칸에 넣는 것. meal은 그때 가장 알맞은 요리 */
export type BeltId = 'potion' | 'meal' | 'bomb' | 'stone' | DishId;
/** 의상을 입는 자리와 의상의 이름. 목록은 wardrobe.ts에 있다. */
export type LookPart = 'body' | 'head' | 'back' | 'dye';
export type LookId = string;
/** 장터에 내놓은 장비. until까지 팔리지 않으면 떠돌이 상인이 가져간다. */
export interface StallItem { gear: Gear; price: number; until: number; by: number }
/** 땅에 떨어진 등짐 */
export interface Drop { id: number; pos: Vec2; kind: ResourceKind; amount: number; until: number }

/** 타고 다니는 것. 말은 이동과 돌격, 짐수레는 운반, 충차와 투석기는 공성에 쓴다. */
export type VehicleType = 'horse' | 'cart' | 'ram' | 'catapult' | 'cannon' | 'steamer' | 'truck' | 'armoured' | 'tank' | 'chariot' | 'tortoise' | 'puller' | 'canoe';
export interface Vehicle { id: number; civId: number; type: VehicleType; pos: Vec2; facing: number; hp: number; maxHp: number; rider: number | null; cooldown: number; speed: number; load: Cost; /** 충차가 들이받거나 투석기가 놓는 시각. 그 전까지는 뒤로 당기는 중 */ strikeAt?: number; hurtAt?: number;
  /** 핸들이 꺾인 정도 -1~1. +가 왼쪽 */ steer?: number; /** 말의 숨 0~100. 없으면 가득하다. */ breath?: number; /** 다 짜 맞추는 시각. 그 전에는 탈 수 없다. */ readyAt?: number;
  /** 빼앗는 중인 사람과 흐른 초 */ seize?: { civId: number; by: number; done: number }; /** 마지막으로 세게 박은 시각 */ crashAt?: number;
  /** 모는 사람 말고 함께 탄 사람. 포탑이 있으면 0번이 쏘는 자리다. */ crew?: (number | null)[]; /** 포탑이 향한 쪽 (땅 기준 각도). 없으면 몸과 같다. */ turret?: number; /** 총열이 달아오른 정도 0~1 */ heat?: number; /** 마지막으로 포나 총을 쏜 시각 */ firedAt?: number;
  /** 마지막으로 이 탈것을 다치게 한 사람 */ hurtBy?: number; /** 이때까지 바퀴나 궤도가 걸려 가지 못한다. */ stuckUntil?: number; /** 뒤에 걸고 가는 대포 */ tow?: number; /** 다시 사람을 칠 수 있는 시각 */ bumpAt?: number }

export type SkillId =
  | 'dash' | 'bash' | 'whirl' | 'pierce' | 'sweep' | 'leap' | 'fan' | 'backstep' | 'longshot'
  | 'cleave' | 'hook' | 'frenzy' | 'smash' | 'quake' | 'roar' | 'steady' | 'butt' | 'volley'
  | 'heavy' | 'wind' | 'harvest' | 'hammering' | 'mend' | 'brace' | 'flask' | 'quick' | 'whet' | CardSkill;
/** 카드로 얻는 스킬. 카드의 아이디와 같다. */
export type CardSkill =
  | 'reed' | 'wave' | 'thorns' | 'wheel' | 'stump' | 'grit' | 'bell' | 'crater' | 'string' | 'emberfall' | 'nail' | 'scatter'
  | 'seed' | 'float' | 'raise' | 'stakes' | 'smoke' | 'bellows';

/** 카드. 뜻과 수치는 card-list.ts에 있다. */
export type CardId = CardSkill
  | 'hide' | 'eye' | 'foot' | 'breath' | 'callus' | 'hands' | 'warmth' | 'pounce' | 'snare' | 'graze' | 'return' | 'hunt'
  | 'pickaxe' | 'rack' | 'homeward' | 'glitter' | 'hammer' | 'cart' | 'mending' | 'keeper' | 'saver' | 'blast' | 'sidefire' | 'temperer' | 'vanguard' | 'shieldarm' | 'breaker' | 'laststand'
  | 'causeway' | 'ranks' | 'flood' | 'beacon';
/** 카드의 결: 불꽃, 바위, 바람, 뿌리 */
export type Suit = 'flame' | 'rock' | 'wind' | 'root';
/** 카드 석 장이 나온 까닭 */
export type OfferFrom = 'start' | 'level' | 'den' | 'fort' | 'relic' | 'era';
export interface CardOffer { cards: CardId[]; from: OfferFrom; /** 다시 뽑아 치운 것. 이번에는 다시 나오지 않는다. */ gone?: CardId[] }
/** 직업 하나의 판. 칸은 cards.ts가 정한 때에 열린다. */
export interface CardBoard { body: (CardId | null)[]; job: (CardId | null)[] }
/** 캐릭터의 레벨과 카드 */
export interface CardBook {
  /** 캐릭터 레벨과 불씨 그릇에 모인 양. 직업 단계(stats.ts의 level)와 다르다. */
  level: number; pot: number;
  /** 이번 그릇을 채운 일. 많이 한 일의 카드가 더 잘 나온다. */
  work: Partial<Record<Job, number>>;
  /** 이 판에서 들어 본 무기 */
  held: WeaponKind[];
  /** 가진 카드와 겹 1~3 */
  own: Partial<Record<CardId, number>>;
  boards: Partial<Record<Job, CardBoard>>;
  /** 골라 둔 스킬 카드. 무기(일하는 직업은 직업)와 자리마다 하나 */
  skills: CardSkill[];
  offers: CardOffer[];
  /** 부직업과, 다시 맞바꿀 수 있는 때 */
  side: Job | null; swapAt: number;
  /** 뒤처져서 그릇이 더 빨리 차는 배율 */
  boost?: number;
  /** '스친 바람'이 끝나는 때, '되돌려 받기'를 다시 쓸 수 있는 때 */
  gustUntil?: number; returnAt?: number;
  /** 이 사람을 쓰러뜨려 그릇을 채운 때 */
  fells?: Record<number, number>;
}

export type DishId = 'roast' | 'stew' | 'bread' | 'tea' | 'feast';
/** 요리를 먹고 얻은 효과 */
export interface Meal { dish: DishId; until: number }

/** hero는 사람이나 AI가 조종하는 캐릭터. villager는 주민, 나머지는 용병과 야만인 */
export type UnitKind = 'hero' | 'pikeman' | 'archer' | 'bulwark' | 'musketeer' | 'raider' | 'slinger' | 'chief' | 'deer' | 'boar' | 'wolf' | 'villager';

export type Order =
  | { type: 'auto' }
  | { type: 'guard'; at: Vec2 }
  | { type: 'attack'; at: Vec2 }
  | { type: 'follow'; unitId: number };

/** NPC가 따라가는 길. pts가 비면 곧장 간다. */
export interface Nav { to: Vec2; pts: Vec2[]; /** 길을 찾을 때의 건물 배치 번호 */ key: number; /** 다시 찾을 시각 */ until: number; /** 끼었는지 가리려고 적어 둔 자리와 시각, 잇달아 끼인 횟수 */ mark?: Vec2; markAt?: number; stuck?: number }

export interface HeroInput { dir: Vec2; sprint: boolean; work: boolean; attack: boolean; /** 누르고 있는 동안 막는다 */ block: boolean; /** 어깨 너머로 겨누는 중 */ aiming: boolean; /** 노리는 방향. 0이면 가까운 적을 고른다 */ aim: Vec2; /** 위아래로 겨눈 각도 (라디안). 위가 + */ pitch: number; /** 무기 대신 돌을 들고 겨누는 중 */ stone?: boolean }

/** 지금 하고 있는 동작. 끝날 때까지 다른 동작을 시작할 수 없다. */
export interface Act {
  /** throw는 수류탄이나 돌 던지기 */
  kind: 'swing' | 'skill' | 'dodge' | 'stagger' | 'drink' | 'throw';
  skill: SkillId | null;
  /** 연속 공격의 몇 번째인가 */
  step: number;
  at: number; hitAt: number; until: number;
  dir: Vec2;
  done: boolean;
  /** 무기가 지나가며 이미 맞힌 대상 */
  hit: number[];
  /** 무기가 여기까지 훑었다 0~1. 그림은 combat.ts의 swingPose로 읽는다. */
  swept?: number;
  /** 동작에 딸린 이동을 여기까지 했다 0~1 */
  went?: number;
  /** 활이나 총을 쏘지 않고 몽둥이처럼 휘두르는 중 */
  club?: boolean;
  /** 활을 놓을 때 당기고 있던 정도 0~1. 그림은 combat.ts의 shotPose로 읽는다. */
  draw?: number;
  /** 구르기에서 이어 파고드는 거리 (단검) */
  dart?: number;
  /** 큰칼을 치켜든 채 힘을 모으기 시작한 때와 모은 단계 0~3 */
  hold?: number; charge?: number;
  /** 휘두르지 않고 던지는 중 (투창) */
  toss?: boolean;
  /** 수류탄이 아니라 돌을 던지는 중. aimed면 겨눈 대로 날아간다. */
  stone?: { aimed: boolean };
}

/** 다른 동작 중에 미리 누른 것. until 전에 손이 비면 바로 한다. */
export interface Queued { kind: 'swing' | 'skill' | 'dodge'; slot: number; dir: Vec2; until: number }

/** AI가 조종하는 캐릭터의 생각 */
export interface Bot {
  thinkAt: number; planAt: number; goal: string; targetId: number | null; at: Vec2 | null; restUntil: number; seenAct: number; dodgeAt: number;
  /** 지금 모으거나 만들려는 것 */
  kind?: string;
  /** 거절당했거나 소용없던 일을 다시 해 볼 시각 */
  later?: Record<string, number>;
  /** 일이 나아가는지 살피는 값과 마지막으로 나아간 시각 */
  mark?: number; markAt?: number;
  /** 노리는 승리와 싸움에 나설지 다시 정할 시각 */
  aim?: 'conquest' | 'land' | 'culture' | 'science'; warAt?: number; /** 가장 큰 건축을 세우려고 비워 둔 터의 가운데 */ plot?: Vec2;
  /** 싸우는 상대, 물러나는 중인 끝 시각, 맴도는 방향, 다음 박자를 누를 때 */
  foeId?: number | null; fleeUntil?: number; side?: 1 | -1; beatAt?: number;
  /** 지금 일을 시작한 때와 이루려는 것, 같은 일이 헛돈 횟수 */
  beganAt?: number; want?: string; spin?: number; spinKey?: string;
  /** 충차가 마지막으로 나아가거나 때린 자리와 시각 */
  ramAt?: { x: number; z: number; time: number };
  /** 말로 들이받는 중: 시작한 때와, 지나친 뒤 돌아설 자리 */
  charge?: { from: number; past: Vec2 | null } | null;
  /** 투석기로 노리는 건물과 이번 돌이 빗나갈 각도와 거리, 지금까지 던진 수 */
  /** 포로 노리는 건물, 쏠 거리, 그 자리에서 쏘기 시작한 때, 겨눔의 흔들림, 총열을 식히는 중 */
  gun?: { id?: number; range?: number; since?: number; off?: number; rest?: boolean; /** 앞이 트여 그 건물을 곧장 맞힐 자리. 없으면 null */ spot?: Vec2 | null };
  lob?: { id: number; yaw: number; far: number; shots: number; /** 이 자리에서 던지기 시작한 수와 시각 */ from?: number; since?: number; /** 앞이 막혀 옮겨 갈 자리 */ side?: Vec2 };
  /** 싸우는 가락(몰아치기, 막기, 물러나기)과 바꿀 때, 막아 설 말 탄 적 */
  mood?: { kind: 'press' | 'guard' | 'back'; until: number }; guardId?: number | null;
  /** 활과 총: 이번에 어긋난 각도와 고쳐 겨눌 때, 이번에 시위를 당길 정도 */
  sight?: { yaw: number; pitch: number; until: number }; pull?: number;
  /** 가다가 못 이길 적을 만나 물러난 목적지. until까지 다시 가지 않는다. times는 거푸 물러난 횟수 */
  shun?: { at: Vec2; until: number; times: number }[];
  /** 한 일의 수. 살림이 멈췄는지 볼 때 쓴다. */
  tally?: Record<string, number>;
}
/** NPC의 생각. 종류마다 다른 버릇은 wild.ts와 merc.ts에 있다. */
export interface Mind {
  /** rest 쉼, alert 알아챔(곧 덤빔), fight 싸움, charge 돌진, flee 달아남, back 자리로 돌아감, raid 습격 */
  mode: 'rest' | 'alert' | 'fight' | 'charge' | 'flee' | 'back' | 'raid';
  until: number;
  /** 돌아갈 자리 */
  home: Vec2;
  /** 때릴 차례를 쥔 끝 시각과, 다음 차례를 청할 수 있는 시각 */
  turnUntil: number; turnAt: number;
  /** 큰 공격을 다시 쓸 수 있는 시각 */
  heavyAt: number;
  /** 맴도는 방향 */
  side: 1 | -1;
  /** 어슬렁거리거나 달아나거나 돌진하는 곳 */
  spot: Vec2 | null;
  /** 준비 중인 큰 공격. dangers에 같은 자리를 표시한다. */
  slams: Slam[];
}
export interface Slam { at: Vec2; radius: number; hitAt: number; dangerId: number; /** 이 동작이 끊기면 함께 사라진다 */ actAt: number }

export interface Unit {
  id: number;
  civId: number;
  kind: UnitKind;
  name: string;
  /** 용병은 조에 속한다. 캐릭터와 야만인은 null */
  squadId: number | null;
  /** 직접 조종하는 캐릭터일 때만 입력을 가진다. */
  hero: HeroInput | null;
  bot: Bot | null;
  job: Job;
  pos: Vec2;
  facing: number;
  hp: number;
  maxHp: number;
  stamina: number;
  carry: { kind: ResourceKind; amount: number } | null;
  activity: Activity;
  act: Act | null;
  /** 밀려나는 속도. 마찰로 줄어든다. */
  push: Vec2;
  /** 활시위를 당긴 정도 0~1, 총을 다시 쏠 수 있는 시각 */
  draw: number;
  reloadAt: number;
  ammo: number;
  /** 가진 수류탄 */
  bombs?: number;
  /** 돌을 다시 던질 수 있는 시각 */
  stoneAt?: number;
  /** 탄창을 채우는 중. 끝나는 때는 reloadAt */
  filling?: boolean;
  /** 쌍칼이 잇달아 맞힌 수와, 이어지는 때 */
  flow?: { n: number; until: number };
  /** 흘리기 단추를 누르고 있다. 떼었다 다시 눌러야 또 흘린다. */
  slip?: true;
  /** 방패에 투창이 박혀 막는 힘이 준다. 구르면 떨어진다. */
  pinned?: { until: number; power: number };
  /** 던진 투창. 날아가는 동안에는 자리가 없고, 떨어진 것은 가까이 가면 줍는다. until이 지나면 새것이 손에 돌아온다. */
  loose?: { id: number; at: Vec2 | null; until: number }[];
  /** 방패가 걸려 내려가 이때까지 막지 못한다. */
  openUntil?: number;
  /** 낮은 것 뒤에 몸을 숙인 시각. 총을 들고 멈춰 서면 저절로 숙이고, 움직이거나 겨누면 선다. */
  low?: number;
  /** 마지막으로 총을 쏜 시각과 다음 알을 쏠 수 있는 시각 */
  firedAt?: number;
  fireAt?: number;
  /** 잇달아 쏘아 달아오른 정도(라디안)와 그것을 잰 시각. arms.ts의 heatOf로 읽는다. */
  heat?: number;
  heatAt?: number;
  /** 기관총의 받침을 세우기 시작한 시각과 향한 각도 */
  set?: { at: number; yaw: number };
  blocking: boolean;
  blockAt: number;
  cooldown: number;
  /** 다음 연속 공격의 순서와 이어지는 시각 */
  combo: number;
  comboUntil: number;
  /** 직업별 숙련 점수 */
  mastery: Record<Job, number>;
  /** 레벨과 카드. 캐릭터에게만 있다. */
  cards?: CardBook;
  /** 스킬을 다시 쓸 수 있는 시각 */
  ready: Partial<Record<SkillId, number>>;
  gear: Record<Slot, Gear | null>;
  bag: Gear[];
  /** 쉬고 있는 둘째 무기. Q로 손에 든 것과 맞바꾼다. 손에 든 것은 늘 gear.weapon이다. */
  spare?: { weapon: Gear | null; /** 방금 쏘고 넣은 총을 다시 쏠 수 있는 시각 */ fireAt?: number };
  /** 바꿔 드는 동작이 끝나는 시각, 하던 동작이 끝나면 바꿔 들기로 한 것이 풀리는 시각 */
  swapAt?: number;
  swapNext?: number;
  /** 가방을 키운 횟수 */
  bagLevel?: number;
  /** 4~7 키에 놓은 것 */
  belt?: (BeltId | null)[];
  /** 일반 등급이 이어서 나온 수 */
  plain?: number;
  /** 직업마다 마지막으로 차고 있던 장비의 번호. kitDue면 싸움에서 벗어나는 대로 갈아입는다. */
  kits?: Partial<Record<Job, Partial<Record<WearSlot, number>>>>;
  kitDue?: boolean;
  /** 헌것을 저절로 녹이지 않는다. */
  keepOld?: boolean;
  /** 가진 의상과 입은 의상. 능력과 상관없다. */
  looks?: LookId[];
  wear?: Partial<Record<LookPart, LookId>>;
  potions: number;
  /** 배부름과 온기 0~100 */
  fed: number;
  warmth: number;
  meal: Meal | null;
  dishes: Partial<Record<DishId, number>>;
  slow: { until: number; power: number };
  haste: { until: number; power: number };
  /** 숫돌 갈기처럼 피해를 올리는 효과가 끝나는 시각 */
  sharpUntil: number;
  /** 받는 피해를 줄이는 효과(큰 외침)와, 다음 한 발을 세게 하고 흔들림을 없애는 효과(숨 고르기) */
  tough: { until: number; power: number };
  focus: { until: number; power: number };
  /** 맞을수록 쌓이고 저절로 빠지는 흔들림. 한도(combat.ts의 poiseOf)를 넘으면 비틀거린다. */
  poise: number;
  queued: Queued | null;
  reviveAt: number;
  /** 마지막으로 맞은 시각, 마지막으로 싸운 시각 */
  hurtAt: number;
  foughtAt: number;
  staggerAt: number;
  /** 마지막으로 구르기 시작한 시각. 단검은 구른 바로 뒤에 파고든다. */
  rolledAt?: number;
  /** 이어지는 상처: 1초마다 damage만큼 다친다. */
  bleed?: { by: number; civId: number; damage: number; next: number; until: number };
  /** 일할 때의 박자 0~1과 박자를 이어 맞힌 수 */
  beat: number;
  rhythm: number;
  /** 이번 박자를 이미 맞혔는가, 누르지 않고 흘려보낸 박자 수 */
  struck: boolean;
  idleBeats: number;
  workedAt: number;
  kills: number;
  deaths: number;
  nav: Nav | null;
  target: number | null;
  /** 할 일을 다시 고르는 시각 */
  thinkAt: number;
  /** 야만인이 돌아갈 야영지 */
  campId: number | null;
  /** 타고 있는 것 */
  vehicleId: number | null;
  /** NPC만 가진다. */
  mind?: Mind | null;
  /** 야만인과 짐승의 센 정도. 체력과 피해에 곱한다. 없으면 1 */
  power?: number;
  /** 주민과 야만인의 무기와 옷이 따르는 시대. 야만인은 태어날 때 한 번 정해지고 바뀌지 않는다. */
  garb?: Era;
  /** 숨어 들어간 건물. 그동안 다치지 않고 보이지 않는다. */
  inside?: number;
}

export interface Squad { id: number; civId: number; name: string; kind: UnitKind; order: Order }

export interface Batch { good: Material; left: number; /** 지금 만드는 하나의 남은 초 */ wait: number }

export interface Building {
  id: number;
  civId: number;
  type: BuildingType;
  pos: Vec2;
  hp: number;
  maxHp: number;
  /** 현장에 도착한 자재 */
  delivered: Cost;
  /** 0~1. 1이면 완성 */
  progress: number;
  /** 지금 단계의 일감마다 0~1. 아직 손대지 않았거나 단계가 바뀌면 없다. progress는 여기서 셈한다. */
  tasks?: number[];
  /** 1~3. 올려 짓는 동안에는 upgrade가 0~1로 찬다. */
  level: number;
  upgrade: number | null;
  cooldown: number;
  /** 성벽과 성문의 방향 (라디안) */
  rot: number;
  /** 마지막으로 피해를 준 문명. 봉화대를 무너뜨린 쪽을 가릴 때 쓴다. */
  hurtBy: number | null;
  /** 마지막으로 피해를 입은 시각 */
  hurtAt: number;
  /** 가공 중인 재료 */
  queue: Batch[];
  /** 버팀목 효과가 끝나는 시각 */
  braceUntil: number;
  /** 공방전에서 입은 상처. 고쳐도 낫지 않는 체력의 비율. 화톳마루에만 남는다. */
  scar?: number;
  /** 다 지은 시각. 완공 그림을 이어 그리고, 오래될수록 좋아지는 건물에 쓴다. */
  doneAt?: number;
  /** 아직 아무 자재도 닿지 않은 밑그림. 아무도 막지 않는다. */
  plan?: boolean;
  /** 옮겨 온 건물이 다시 서는 중 */
  moved?: boolean;
  /** 밭을 손으로 마지막에 거둔 때 */
  reapedAt?: number;
  /** 마무리 솜씨 0~1. 지붕을 올릴 때 박자를 잘 맞추면 더 튼튼해진다. */
  fine: number;
}

/** 무너진 봉화대 자리. until까지 byCiv 문명이 여기에 봉화대를 세울 수 있다. */
export interface Ruin { id: number; pos: Vec2; civId: number; byCiv: number; until: number }

/** 바닥난 자원이 at 시각에 다시 자란다. */
export interface Regrowth { kind: ResourceKind; pos: Vec2; max: number; at: number }

export interface ResourceNode { id: number; kind: ResourceKind; pos: Vec2; amount: number; max: number }

/** 야만인 야영지. 비면 respawnAt에 다시 모인다. */
export interface Camp { id: number; pos: Vec2; level: number; cleared: boolean; respawnAt: number; raidAt: number; /** 되살아난 횟수. 그만큼 강해진다. */ strength?: number; /** 마지막으로 싸운 문명. 비우면 이 문명이 보상을 받는다. */ foughtBy?: number | null; raid?: Raid | null; /** 몰아낸 뒤 조공을 받는 문명. 야만인이 돌아오면 비운다. */ heldBy?: number | null; /** 지금 있는 무리의 시대. 무리가 새로 올 때만 오른다. */ era?: Era; /** 뒤처진 무리가 떠나고 새 무리가 오는 때 */ shiftAt?: number }
/** 예고했거나 벌이고 있는 습격. goAt에 떠나서 until까지 싸운다. */
export interface Raid { civId: number; targetId: number; goAt: number; until: number }
/** 상인이 바꿔 주는 것 하나. used는 문명마다 바꾼 횟수 */
export interface Offer { pay: Cost; get: Cost; used: number[] }
/** 떠돌이 상인. nextAt에 오고(음수면 다음 공방전이 끝나야 정해진다), walked는 문명마다 지금까지 상인에게서 떨어져 있던 거리의 합 */
export interface Trader { nextAt: number; walked: number[]; visit: { at: Vec2; comeAt: number; leaveAt: number; offers: Offer[] } | null }
/** 마을의 부탁. carry는 등짐으로 져다 주기, camp는 야영지 비우기. done은 문명마다 해낸 양이고, camp는 비우면 1, 마을에 알리면 2 */
export interface Favor { kind: 'carry' | 'camp'; good?: ResourceKind; need: number; done: number[] }
/** 이웃 마을. bond는 문명마다 쌓은 정, friend는 지금의 이웃, round는 정을 줄인 마지막 공방전 */
export interface Hamlet { pos: Vec2; ask: Favor | null; nextAt: number; bond: number[]; friend: number | null; round: number }
/** 한 번 살펴볼 수 있는 옛터 */
export interface Relic { id: number; pos: Vec2; found: number | null; progress: number }

/** 주민에게 평소에 먼저 시킬 일: 고르게, 자원 먼저, 짓기 먼저 */
export type FolkWork = 'even' | 'gather' | 'build';
/** 전쟁 때 주민이 할 일: 우리 땅 지키기, 따라오기, 집에 숨기 */
export type FolkWar = 'guard' | 'follow' | 'hide';
/** leadId는 따라갈 캐릭터, nextAt은 다음 주민이 올 수 있는 시각 */
export interface Folk { work: FolkWork; war: FolkWar; leadId?: number; nextAt: number;
  /** 이때부터 명령으로 쉬는 주민을 다시 깨울 수 있다. */
  wakeAt?: number;
}

export interface Civ {
  id: number;
  factionId: FactionId;
  /** 야만인 무리는 영토도 승리도 없는 문명으로 다룬다. */
  wild: boolean;
  stock: Stock;
  era: Era;
  /** 다음 시대까지의 진행도 0~1 */
  research: number;
  knowledge: number;
  techs: TechId[];
  /** 해낸 일로 싸게 배울 수 있게 된 기술 */
  insights: TechId[];
  /** 멀티의 화면에만 있다: 지금 배울 수 있는 기술마다, 이미 아는 다른 문명의 수. 누가 아는지는 담지 않는다. */
  spread?: Partial<Record<TechId, number>>;
  culture: number;
  /** 별바라기터의 관측 진행도 0~1 */
  observation: number;
  /** 재료를 넣은 관측 단계의 수 */
  starStage: number;
  /** 가득 찬 문화를 공방전 동안 지켜 낸 초 */
  hold: number;
  /** 이길 만큼 넓은 땅을 공방전 동안 지켜 낸 초 */
  landHold: number;
  /** 이미 모두에게 알린 승리 소식 */
  told: string[];
  policy: Policy;
  policyAt: number;
  /** 지금까지 한 일의 수. 깨달음과 점수에 쓴다. */
  deeds: { mined: number; built: number; crafted: number; camps: number; relics: number; kills: number; refined: number; traded: number; hired: number };
  /** 우리 손으로 무너뜨린 상대 화톳마루의 수. 막바지에 무너뜨린 곳은 LATE.halls만큼 센다. */
  razed?: number;
  /** 용병 유지비를 내지 못한 초. 0이면 잘 내고 있다. */
  debt?: number;
  /** 장터 시세. 사면 오르고 팔면 내린다. */
  prices: Partial<Stock>;
  /** 지금 시대를 연 시각. 시대 물결을 그릴 때 쓴다. */
  eraAt?: number;
  /** 불가사의를 다 지어 들뜬 마음이 끝나는 시각 */
  joy?: number;
  /** 한 번이라도 다 지어 본 건물. 첫 채를 지었을 때만 선물이 있다. */
  firsts?: BuildingType[];
  rocket?: Rocket;
  /** 온누리 잔치를 지켜 낸 초. 열지 않았으면 없다. */
  feastHold?: number;
  yard?: YardFeast;
  /** 없으면 주민이 없는 판이다. */
  folk?: Folk;
  /** 문명이 함께 쓰는 장비 보관함 */
  chest?: Gear[];
  /** 만들어 달라고 부탁한 것 */
  asks?: { unit: number; item: ItemId }[];
  /** 장터에 내놓은 장비 */
  stall?: StallItem[];
}
/** 만드는 우주선. work는 지금 부품에 들인 초, paid는 그 재료를 넣었는가, count는 센 초 */
export interface Rocket { parts: number; work: number; paid: boolean; /** 발사 준비를 눌렀는가 */ go: boolean; count: number }
/** 마당 잔치. day는 연 날(0부터), done은 흐른 초, rhythm은 가락을 더한 값, by는 함께한 사람 */
export interface YardFeast { day: number; done: number; rhythm: number; by: number[] }

/** 화면이 글을 읽지 않고도 소리와 표시를 고를 수 있게 붙이는 종류. 그 밖의 소식에는 없다. */
export type EventKind = 'attacked' | 'siege' | 'era' | 'tech' | 'victory' | 'reward' | 'raid' | 'wonder' | 'launch' | 'feast' | 'late';
/** 큰일의 걸음. 뜻은 docs/11의 8절에 있다. */
export type EventStep = 'start' | 'half' | 'done' | 'lost' | 'fallen' | 'part' | 'count' | 'stop' | 'go';
export interface GameEvent { id: number; time: number; civId: number | null; text: string; at?: Vec2; kind?: EventKind; /** 일을 벌인 문명 */ by?: number; /** 새로 연 시대와, 세상에서 처음인가 */ era?: Era; first?: boolean; building?: BuildingType; step?: EventStep; /** 초읽기에 남은 초 */ left?: number; /** 쓰러진 사람(유닛 번호)과 쓰러뜨린 문명, 사람. 쓰러졌다는 소식에만 있다. 문명 소식은 같은 편 모두가 받으므로 who로 내 일인지 가린다. */ fall?: { who: number; civId: number; by?: number; /** 사람 이름. 멀티에서 이름을 지은 사람만 있고, 이때는 쓰러뜨린 문명도 같은 소식을 받는다. */ name?: string; byName?: string } }

/** 이미 알린 공격. 이 근처가 until까지 조용해야 다시 알린다. */
export interface Alarm { civId: number; at: Vec2; until: number }

/** 날아가는 화살, 돌, 불꽃병 */
export interface Shot { id: number; civId: number; by: number; pos: Vec2; /** 땅에서 잰 높이와 위로 향한 속도 */ y: number; vy: number; dir: Vec2; speed: number; left: number; damage: number; kind: 'arrow' | 'bullet' | 'stone' | 'flask' | 'boulder' | 'bomb' | 'shell'; /** 떨어진 자리에서 터지는 반경 */ splash: number; pierce: boolean; slow: number; hit: number[]; /** 건물에 주는 피해 배율. 없으면 0 */ siege?: number; /** 화톳마루와 큰 건축에 또 곱하는 값 */ hall?: number; /** 비틀거리게 하는 힘 */ stagger?: number; /** 막는 적의 기력을 깎는 배율 */ breaks?: number; /** 터진 자리에 남는 불길이 0.5초마다 주는 피해 */ fire?: number; /** 더 뚫고 갈 힘. 사람은 1, 나무는 1.5를 쓴다. */ power?: number; /** 멀수록 약해진다: out은 날아갈 수 있던 거리, 그 뒤는 온전한 거리, 다 약해지는 거리, 그때의 비율 */ fade?: { out: number; from: number; to: number; least: number }; /** 이때 터진다. 그 전에는 튀고 구른다. */ fuse?: number; /** 던진 투창. 떨어진 자리에 남고, 막은 방패에 박힌다. */ spear?: boolean; /** 맨손으로 던진 돌. 맞으면 움찔한다. */ thrown?: boolean }
/** 화면이 숫자와 불꽃을 띄우게 하는 짧은 기록. 1초 남짓 뒤 지워진다. */
export interface Hit { id: number; time: number; at: Vec2; kind: 'hit' | 'crit' | 'block' | 'parry' | 'dodge' | 'break' | 'kill' | 'building' | 'heal' | 'gain' | 'beat' | 'mark'; amount: number; by: number; to: number; good?: Good; /** 총알이 박힌 자리(kind가 mark일 때): 높이, 날아온 쪽, 박힌 것 */ mark?: { y: number; dir: Vec2; on: 'ground' | 'wood' | 'stone' | 'metal'; /** 자국이 남는 반듯한 겉면 */ sticks?: true }; /** 맨손으로 던진 돌에 맞았다 */ stone?: true }
/** 곧 때릴 자리. 피할 수 있게 땅에 표시한다. */
export interface Danger { id: number; by: number; civId: number; at: Vec2; radius: number; from: number; until: number; /** 그림을 고르는 종류. 없으면 그냥 때릴 자리 */ kind?: 'stone' | 'fire' | 'leap' | 'quake'; /** 타오르는 자리. until까지 0.5초마다 damage만큼 다친다. */ burn?: { damage: number; next: number } }

export interface GameState {
  time: number;
  rng: number;
  nextId: number;
  mode: Mode;
  civs: Civ[];
  units: Unit[];
  squads: Squad[];
  buildings: Building[];
  vehicles: Vehicle[];
  nodes: ResourceNode[];
  /** 칸별 소유 문명 id. 없으면 -1 */
  tiles: number[];
  tileVersion: number;
  events: GameEvent[];
  siege: Siege;
  difficulty: Difficulty;
  ruins: Ruin[];
  alarms: Alarm[];
  regrowth: Regrowth[];
  camps: Camp[];
  relics: Relic[];
  shots: Shot[];
  hits: Hit[];
  dangers: Danger[];
  /** 쓰러진 사람이 떨어뜨린 등짐 */
  drops?: Drop[];
  winner: number | null;
  winReason: string;
  /** 맵의 씨앗. 땅은 저장하지 않고 이 값에서 다시 만든다(land.ts). 없으면 평평한 빈 땅이다. */
  landSeed?: number;
  /** 시험 모드의 판에만 있다. */
  sandbox?: Sandbox;
  /** 떠돌이 상인과 이웃 마을(visit.ts). 옛 판에는 없다. */
  trader?: Trader;
  hamlet?: Hamlet;
}

/** 상태를 바꾸는 유일한 통로. 멀티에서는 이 명령을 서버로 보낸다. */
export type Command =
  | { type: 'heroInput'; unitId: number; input: HeroInput }
  | { type: 'dodge'; unitId: number; dir: Vec2 }
  | { type: 'skill'; unitId: number; slot: number }
  | { type: 'drink'; unitId: number }
  /** 탄창을 미리 채운다. */
  | { type: 'reload'; unitId: number }
  /** 수류탄을 던진다. */
  | { type: 'throw'; unitId: number }
  /** 돌을 던진다. 무기도 직업도 필요 없다. aimed면 겨눈 대로, 아니면 앞쪽의 적을 어림해 던진다. */
  | { type: 'stone'; unitId: number; aimed?: boolean }
  /** 일하는 박자에 맞춰 한 번 누른다. */
  | { type: 'beat'; unitId: number }
  | { type: 'setJob'; unitId: number; job: Job }
  /** 카드 석 장에서 고르기(pick), 금으로 받기, 다시 뽑기, 꽂기, 빼기, 좋은 대로 꽂기. job은 고칠 판이고 없으면 지금 직업 */
  | { type: 'card'; unitId: number; act: 'pick' | 'gold' | 'reroll' | 'slot' | 'clear' | 'auto'; index?: number; card?: CardId; job?: Job }
  | { type: 'sideJob'; unitId: number; job: Job | null }
  /** 주직업과 부직업을 맞바꾼다. */
  | { type: 'swapJob'; unitId: number }
  /** 가방의 장비를 걸친다. id가 있으면 번호로 찾고, slot이 없으면 알맞은 자리에 */
  | { type: 'equip'; unitId: number; index: number; id?: number; slot?: WearSlot }
  | { type: 'unequip'; unitId: number; slot: WearSlot; /** 놓을 칸 */ cell?: number }
  /** 손에 든 무기와 둘째 무기를 맞바꾼다. */
  | { type: 'swapArms'; unitId: number }
  | { type: 'arrange'; unitId: number; id: number; cell: number }
  | { type: 'tidy'; unitId: number }
  | { type: 'melt'; unitId: number; ids: number[] }
  | { type: 'keepOld'; unitId: number; on: boolean }
  | { type: 'lock'; unitId: number; id: number; on: boolean }
  | { type: 'growBag'; unitId: number }
  | { type: 'belt'; unitId: number; key: number; what: BeltId | null }
  /** 보관함에 맡기고 꺼낸다. */
  | { type: 'stash'; unitId: number; ids: number[] }
  | { type: 'unstash'; unitId: number; id: number }
  | { type: 'ask'; unitId: number; item: ItemId; on: boolean }
  /** 장터에 내놓기. price는 싸게, 제값, 비싸게(0, 1, 2) */
  | { type: 'sell'; unitId: number; id: number; price: number }
  /** 장터에서 사기. 우리 문명 것이면 도로 거둔다. */
  | { type: 'buyGear'; unitId: number; civ: number; id: number }
  /** 윗단계로 올려 벼리기, 덤 하나를 다시 새기기 */
  | { type: 'reforge'; unitId: number; id: number }
  | { type: 'reroll'; unitId: number; id: number; perk: PerkId }
  | { type: 'dressUp'; unitId: number; part: LookPart; look: LookId | null }
  | { type: 'craft'; unitId: number; item: ItemId | 'potion' | 'ammo' | 'bomb'; /** 별돌을 하나 더 넣어 좋은 등급을 노린다 */ gem?: boolean; /** 부탁한 사람. 보관함에 이름표를 달아 넣는다 */ for?: number }
  | { type: 'cook'; unitId: number; dish: DishId }
  | { type: 'eat'; unitId: number; dish: DishId }
  | { type: 'temper'; unitId: number; slot: Slot; /** 있으면 자리 대신 이 번호의 장비 */ id?: number }
  | { type: 'refine'; unitId: number; good: Material; count: number }
  | { type: 'trade'; unitId: number; good: Good; buy: boolean }
  /** 떠돌이 상인과 물건을 바꾼다. */
  | { type: 'swap'; unitId: number; offer: number }
  /** 이웃 마을의 부탁을 들어준다: 진 짐을 건네거나, 야영지를 비웠다고 알린다. */
  | { type: 'favor'; unitId: number }
  | { type: 'hire'; unitId: number; kind: UnitKind }
  | { type: 'makeVehicle'; unitId: number; vehicle: VehicleType }
  /** 가까운 탈것에 타거나, 타고 있으면 내린다. */
  | { type: 'ride'; unitId: number }
  /** 여럿이 탄 탈것에서 모는 자리와 쏘는 자리를 맞바꾼다. */
  | { type: 'seat'; unitId: number }
  /** 타고 있는 것 뒤에 가까운 대포를 걸거나 뗀다. */
  | { type: 'hitch'; unitId: number }
  /** 다 지은 건물을 한 단계 올려 짓기 시작한다. */
  | { type: 'upgrade'; civId: number; buildingId: number }
  | { type: 'discard'; unitId: number; index: number }
  | { type: 'learn'; civId: number; tech: TechId }
  | { type: 'advanceEra'; civId: number }
  /** 다 만든 우주선의 초읽기를 시작한다. 되돌릴 수 없다. */
  | { type: 'launch'; civId: number }
  /** 문화가 가득 찬 뒤 걸작에서 온누리 잔치를 연다. 되돌릴 수 없다. */
  | { type: 'worldFeast'; civId: number }
  | { type: 'squadOrder'; civId: number; squadId: number; order: Order }
  | { type: 'setPolicy'; civId: number; policy: Policy }
  /** 주민에게 평소에 먼저 할 일을 시킨다. */
  | { type: 'folkWork'; civId: number; work: FolkWork }
  /** 전쟁 때 주민이 할 일을 정한다. 따라오기는 누구를 따를지 함께 보낸다. */
  | { type: 'folkWar'; civId: number; war: FolkWar; leadId?: number }
  | { type: 'place'; civId: number; building: BuildingType; at: Vec2; rot?: number; /** 자재가 없어도 밑그림으로 놓는다. */ plan?: boolean }
  /** 다 지은 건물을 새 자리로 옮긴다. 값의 일부를 내고 벽부터 다시 세운다. 터만 닦던 곳은 거저 옮긴다. */
  | { type: 'move'; civId: number; buildingId: number; at: Vec2; rot: number }
  /** from에서 to까지 성벽을 한 줄로 놓는다. 걸리는 칸은 건너뛰고, 한 칸도 못 놓으면 까닭을 돌려준다. */
  | { type: 'placeLine'; civId: number; from: Vec2; to: Vec2; plan?: boolean }
  /** 우리 건물을 허물고 자재 절반을 돌려받는다. */
  | { type: 'demolish'; civId: number; buildingId: number }
  /** 시험 모드의 명령. 다른 판에서는 거절된다. */
  | { type: 'test'; unitId: number; test: TestAct };
