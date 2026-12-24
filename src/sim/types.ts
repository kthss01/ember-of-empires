// 게임 규칙의 공통 규약. 화면(three.js)이나 DOM에 의존하지 않는다.
// GameState는 그대로 JSON으로 바꿀 수 있어야 한다 (멀티 서버 전송, 저장).

export interface Vec2 { x: number; z: number }

export type FactionId = 'neoul' | 'moru' | 'irang' | 'seori';
export type ResourceKind = 'wood' | 'stone' | 'food';
export type Stock = Record<ResourceKind, number>;
export type Job = 'gatherer' | 'builder' | 'crafter' | 'soldier';
export type BuildingType = 'hall' | 'storehouse' | 'house' | 'barracks' | 'outpost' | 'tower' | 'workshop' | 'wall' | 'gate';
/** 0 첫불, 1 돌터, 2 큰길 */
export type Era = 0 | 1 | 2;
export interface Siege { phase: 'peace' | 'warning' | 'active'; /** 현재 단계가 끝나는 시각 */ until: number; round: number }
export type Difficulty = 'easy' | 'normal';
export type Policy = 'balanced' | 'food' | 'build' | 'defend';
export type Activity = 'idle' | 'walk' | 'gather' | 'build' | 'fight' | 'down';

export type Order =
  | { type: 'auto' }
  | { type: 'gather'; kind: ResourceKind; at?: Vec2 }
  | { type: 'build'; siteId?: number }
  | { type: 'guard'; at: Vec2 }
  | { type: 'attack'; at: Vec2 }
  | { type: 'follow'; unitId: number };

/** NPC가 따라가는 길. pts가 비면 곧장 간다. */
export interface Nav { to: Vec2; pts: Vec2[]; /** 길을 찾을 때의 건물 배치 번호 */ key: number; /** 다시 찾을 시각 */ until: number }

export interface HeroInput { dir: Vec2; sprint: boolean; work: boolean; attack: boolean }

export interface Unit {
  id: number;
  civId: number;
  /** 영웅(유저 캐릭터)은 조에 속하지 않는다. */
  squadId: number | null;
  /** 유저 캐릭터일 때만 입력을 가진다. */
  hero: HeroInput | null;
  job: Job;
  pos: Vec2;
  facing: number;
  hp: number;
  maxHp: number;
  carry: { kind: ResourceKind; amount: number } | null;
  activity: Activity;
  cooldown: number;
  reviveAt: number;
  /** 영웅이 마지막으로 일한 시각. 주변 NPC 협동 보너스에 쓴다. */
  workedAt: number;
  nav: Nav | null;
  /** 채집 중인 자원 id. 병사는 뚫고 있는 성벽이나 성문 id */
  target: number | null;
  /** 할 일을 다시 고르는 시각 */
  thinkAt: number;
}

export interface Squad { id: number; civId: number; name: string; job: Job; order: Order }

export interface Building {
  id: number;
  civId: number;
  type: BuildingType;
  pos: Vec2;
  hp: number;
  maxHp: number;
  /** 현장에 도착한 자재 */
  delivered: Stock;
  /** 0~1. 1이면 완성 */
  progress: number;
  cooldown: number;
  /** 성벽과 성문의 방향 (라디안) */
  rot: number;
  /** 마지막으로 피해를 준 문명. 봉화대를 무너뜨린 쪽을 가릴 때 쓴다. */
  hurtBy: number | null;
  /** 마지막으로 피해를 입은 시각 */
  hurtAt: number;
}

/** 무너진 봉화대 자리. until까지 byCiv 문명이 여기에 봉화대를 세울 수 있다. */
export interface Ruin { id: number; pos: Vec2; civId: number; byCiv: number; until: number }

/** 바닥난 자원이 at 시각에 다시 자란다. */
export interface Regrowth { kind: ResourceKind; pos: Vec2; max: number; at: number }

export interface ResourceNode { id: number; kind: ResourceKind; pos: Vec2; amount: number; max: number }

export interface Civ {
  id: number;
  factionId: FactionId;
  stock: Stock;
  era: Era;
  /** 다음 시대까지의 진행도 0~1 */
  research: number;
  policy: Policy;
  /** 유저 없이 AI 지휘관이 운영하는 문명 */
  ai: boolean;
  aiThinkAt: number;
}

/** 화면이 글을 읽지 않고도 소리와 표시를 고를 수 있게 붙이는 종류. 그 밖의 소식에는 없다. */
export type EventKind = 'attacked' | 'siege' | 'era';
export interface GameEvent { id: number; time: number; civId: number | null; text: string; at?: Vec2; kind?: EventKind; /** 시대를 연 문명 */ by?: number }

/** 이미 알린 공격. 이 근처가 until까지 조용해야 다시 알린다. */
export interface Alarm { civId: number; at: Vec2; until: number }

export interface GameState {
  time: number;
  rng: number;
  nextId: number;
  civs: Civ[];
  units: Unit[];
  squads: Squad[];
  buildings: Building[];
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
  winner: number | null;
  winReason: string;
}

/** 상태를 바꾸는 유일한 통로. 멀티에서는 이 명령을 서버로 보낸다. */
export type Command =
  | { type: 'heroInput'; unitId: number; input: HeroInput }
  | { type: 'squadOrder'; civId: number; squadId: number; order: Order }
  | { type: 'setPolicy'; civId: number; policy: Policy }
  | { type: 'place'; civId: number; building: BuildingType; at: Vec2; rot?: number }
  /** 우리 건물을 허물고 자재 절반을 돌려받는다. */
  | { type: 'demolish'; civId: number; buildingId: number };
