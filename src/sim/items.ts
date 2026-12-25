import type { StyleId, Cost, DishId, Era, Gear, Grade, GunId, ItemId, Job, SkillId, Slot, TechId, Tier, ToolTier, UnitKind, WeaponKind } from './types';

export interface ItemSpec {
  name: string; slot: Slot; tier: Tier; cost: Cost; tech?: TechId; desc: string;
  weapon?: WeaponKind; damage?: number;
  /** 새 종류의 무기. weapon은 닮은 종류를 적고, 쓰는 법은 arms.ts의 STYLES에서 읽는다. */
  style?: StyleId;
  /** 방어구: 늘어나는 체력과 줄여 주는 피해 비율 */
  hp?: number; guard?: number;
  /** 겉옷: 추위를 막는 비율 */
  warm?: number;
  /** 신: 빨라지는 비율 */
  speed?: number;
  /** 도구: 빨라지는 비율 */
  work?: number;
}
const TIERS: Tier[] = [1, 2, 3, 4, 5], AGE = ['', '돌', '청동', '강철'], TECH: (TechId | undefined)[] = [undefined, undefined, 'bronze', 'ironwork', 'steam', 'electric'];
const WEAPON_DESC: Record<WeaponKind, string> = { blade: '빠른 3연속 베기와 단단한 방패', spear: '긴 찌르기로 거리를 둠', cleaver: '넓게 휘둘러 여럿을 베고 방패를 밀어냄', maul: '느리지만 크게 비틀거리게 하고 건물에 강함', bow: '당겼다 놓아 쏨. 멀수록 떨어짐', gun: '한 발이 아주 세지만 다시 재는 데 오래 걸림' };
// 한 단계에 피해는 1.12배, 옷까지 갖추면 1:1에서 앞선 쪽이 셋 중 둘을 이긴다(docs/07-combat.md '단계와 등급의 차이'). 새 단계의 기쁨은 수치보다 새 동작으로 준다.
// 4단계는 3단계 재료의 8할에 부품을, 5단계는 거기에 회로를 더한다. 야전삽은 빨라진 만큼 피해가 낮다(arms.ts의 MODERN).
const MODERN_DESC: Record<string, string> = {
  blade4: '철판 방패로 총알까지 막으며 다가가 벰', blade5: '방탄 방패로 총알을 오래 막고, 막은 채로도 빨리 걸음',
  spear5: '구른 바로 뒤에 멀리 파고들어 찌름', cleaver5: '짧고 빨라 붙으면 잇달아 벰', maul5: '문과 건물, 탈것을 부수는 데 가장 좋음',
  bow4: '당겼다 놓아 쏨. 소리가 거의 나지 않음', bow5: '도르래가 받쳐 주어, 끝까지 당긴 채로 오래 겨눌 수 있음',
};
const STYLE_DESC: Partial<Record<StyleId, string>> = {
  dagger: '짧고 빠름. 뒤에서 찌르면 크게 아프고, 구른 바로 뒤에 멀리 파고듦', twin: '맞힐수록 빨라짐. 막지 못하는 대신 막기 단추로 0.3초 동안 흘려 냄', longblade: '길고 무거움. 누르고 있으면 힘을 모으고, 끝까지 모으면 막기를 깨뜨림',
  flail: '사슬이 방패를 넘어가, 막아도 피해의 절반이 들어감', javelin: '붙으면 찌르고 겨누면 던짐. 세 자루를 들고, 던진 것은 주워 씀. 막은 방패에 박힘', sling: '돌려서 던짐. 활보다 느리고 휘지만 맞으면 비틀거림',
  crossbow: '당기지 않고 바로 곧게 쏨. 다시 재는 데 오래 걸림', handgun: '짧은 거리에 한 발. 달리면서도 천천히 다시 잼', scatter: '여덟 알이 퍼져 나감. 코앞에서 가장 셈',
};
const gun = (name: string, tier: Tier, style: StyleId | undefined, damage: number, tech: TechId, cost: Cost, desc: string): ItemSpec => ({ name, slot: 'weapon', tier, weapon: 'gun', ...(style && { style }), damage, tech, cost, desc });
/** 총. 피해는 한 발(산탄총은 여덟 알을 모두 맞혔을 때)이고, 탄창과 퍼짐은 arms.ts의 STYLES에 있다. */
const guns: Record<GunId, ItemSpec> = {
  gun3: gun('화승총', 3, undefined, 76, 'gunpowder', { steel: 10, plank: 8, bronze: 3 }, WEAPON_DESC.gun),
  rifle4: gun('강선총', 4, 'rifle', 72, 'rifling', { steel: 8, plank: 6, parts: 4 }, '멀리까지 곧게 나가는 한 발. 붙은 적은 총검으로 찌름'),
  pistol4: gun('권총', 4, 'pistol', 20, 'rifling', { steel: 5, plank: 2, parts: 4 }, '여섯 발을 채워 두고 걸으며 쏨. 멀면 약함'),
  shotgun5: gun('산탄총', 5, 'shotgun', 60, 'autofire', { steel: 7, plank: 4, parts: 4, circuit: 2 }, '여덟 알이 퍼져 나감. 코앞에서 가장 셈'),
  auto5: gun('자동 소총', 5, 'auto', 12, 'autofire', { steel: 8, parts: 5, circuit: 3 }, '누르고 있으면 잇달아 나감. 끊어 쏠수록 잘 맞음'),
  machine5: gun('기관총', 5, 'machine', 11, 'autofire', { steel: 12, parts: 8, circuit: 2 }, '멈춰서 받침을 세워야 쏨. 길목을 오래 막음'),
  sniper5: gun('저격총', 5, 'sniper', 84, 'autofire', { steel: 8, plank: 3, parts: 4, circuit: 4 }, '아주 멀리까지 나가고 사람을 꿰뚫음. 겨누지 않으면 맞지 않음'),
};
/** 쓰는 법이 다른 새 종류. [이름, 단계, 닮은 종류, 피해, 값, 기술(없으면 단계의 기술)] */
const kinds = Object.fromEntries(([
  ['dagger1', '뼈단검', 1, 'blade', 21, { wood: 6, stone: 9 }], ['dagger2', '청동 단검', 2, 'blade', 24, { bronze: 4, plank: 2 }], ['dagger3', '강철 단검', 3, 'blade', 27, { steel: 5, plank: 3, cloth: 2 }],
  ['twin2', '청동 쌍칼', 2, 'blade', 25, { bronze: 10, plank: 5 }], ['twin3', '강철 쌍칼', 3, 'blade', 28, { steel: 13, plank: 6, cloth: 4 }],
  ['longblade2', '청동 큰칼', 2, 'cleaver', 43, { bronze: 11, plank: 5 }], ['longblade3', '강철 큰칼', 3, 'cleaver', 49, { steel: 14, plank: 6, leather: 3 }],
  ['flail1', '나무 도리깨', 1, 'cleaver', 36, { wood: 16, fiber: 10 }], ['flail2', '청동 도리깨', 2, 'cleaver', 40, { bronze: 7, plank: 5 }], ['flail3', '강철 도리깨', 3, 'cleaver', 45, { steel: 9, plank: 6, leather: 1 }],
  ['javelin1', '돌촉 투창', 1, 'spear', 28, { wood: 16, stone: 6 }, 'cord'], ['javelin2', '청동 투창', 2, 'spear', 33, { bronze: 5, plank: 5 }], ['javelin3', '강철 투창', 3, 'spear', 38, { steel: 6, plank: 7, cloth: 2 }],
  ['sling1', '돌팔매', 1, 'bow', 34, { fiber: 14, hide: 2 }, 'cord'],
  ['crossbow2', '나무 쇠뇌', 2, 'bow', 34, { bronze: 5, plank: 10, fiber: 10 }], ['crossbow3', '강철 쇠뇌', 3, 'bow', 38, { steel: 8, plank: 10, cloth: 4 }],
  ['handgun3', '손총', 3, 'gun', 44, { steel: 7, plank: 5, bronze: 2 }, 'gunpowder'], ['scatter3', '나팔총', 3, 'gun', 128, { steel: 11, plank: 8, bronze: 4 }, 'gunpowder'],
] as [ItemId, string, Tier, WeaponKind, number, Cost, TechId?][]).map(([id, name, tier, weapon, damage, cost, tech]) => { const style = id.slice(0, -1) as StyleId; return [id, { name, slot: 'weapon', tier, weapon, style, damage, tech: tech ?? TECH[tier], cost, desc: STYLE_DESC[style] }]; }));
const table = {
  blade: { name: ['', '돌날검', '청동검', '강철검', '군도와 철판 방패', '짧은 칼과 방탄 방패'], damage: [0, 27, 30, 33, 37, 41], cost: [{}, { wood: 10, stone: 15 }, { bronze: 7, plank: 4 }, { steel: 9, plank: 5, cloth: 3 }, { steel: 8, plank: 3, parts: 4 }, { steel: 7, parts: 4, circuit: 2 }] },
  spear: { name: ['', '돌창', '청동창', '강철창', '담금 창', '합금 창'], damage: [0, 35, 39, 44, 49, 55], cost: [{}, { wood: 18, stone: 10 }, { bronze: 6, plank: 6 }, { steel: 8, plank: 8, cloth: 2 }, { steel: 7, plank: 6, parts: 3 }, { steel: 6, plank: 4, parts: 3, circuit: 2 }] },
  cleaver: { name: ['', '돌도끼날', '청동 싸움도끼', '강철 싸움도끼', '담금 도끼', '야전삽'], damage: [0, 37, 41, 46, 52, 56], cost: [{}, { wood: 14, stone: 20 }, { bronze: 8, plank: 4 }, { steel: 10, plank: 6, leather: 2 }, { steel: 8, plank: 5, parts: 4 }, { steel: 7, plank: 3, parts: 3, circuit: 2 }] },
  maul: { name: ['', '돌메', '청동메', '강철메', '담금 메', '문 부수는 망치'], damage: [0, 49, 55, 62, 69, 78], cost: [{}, { wood: 16, stone: 26 }, { bronze: 9, plank: 5 }, { steel: 12, plank: 6, cloth: 2 }, { steel: 10, plank: 5, parts: 5 }, { steel: 9, plank: 3, parts: 5, circuit: 2 }] },
  bow: { name: ['', '나무활', '뿔활', '겹활', '강철활', '도르래활'], damage: [0, 40, 44, 49, 55, 61], cost: [{}, { wood: 18, fiber: 14 }, { bronze: 4, plank: 6, cloth: 5 }, { steel: 5, plank: 9, cloth: 7 }, { steel: 6, plank: 5, cloth: 5, parts: 3 }, { steel: 5, cloth: 4, parts: 4, circuit: 2 }] },
} as const;
const wear = (slot: 'head' | 'body' | 'feet', names: string[], hp: number[], guard: number[], speed: number[], costs: Cost[]): Partial<Record<ItemId, ItemSpec>> =>
  Object.fromEntries(TIERS.map(t => [`${slot}${t}`, { name: names[t], slot, tier: t, hp: hp[t], guard: guard[t], speed: speed[t], tech: TECH[t], cost: costs[t], desc: [`체력 +${hp[t]}`, guard[t] ? `피해 ${Math.round(guard[t] * 100)}% 감소` : '', speed[t] ? `이동 +${Math.round(speed[t] * 100)}%` : ''].filter(Boolean).join(', ') }]));
const tool = (slot: 'axe' | 'pick' | 'hammer', noun: string, use: string): Partial<Record<ItemId, ItemSpec>> =>
  Object.fromEntries(([1, 2, 3] as ToolTier[]).map(t => { const work = [0, 0.25, 0.6, 1.1][t]; return [`${slot}${t}`, { name: AGE[t] + noun, slot, tier: t, work, tech: TECH[t], cost: [{}, { wood: 8, stone: 10 }, { bronze: 4, plank: 3 }, { steel: 4, plank: 4 }][t], desc: `${use} +${Math.round(work * 100)}%` }]; }));
const cloaks: Partial<Record<ItemId, ItemSpec>> = {
  cloak1: { name: '털가죽 덧옷', slot: 'cloak', tier: 1, warm: 0.5, cost: { hide: 8, fiber: 6 }, desc: '추위를 절반 막음' },
  cloak2: { name: '누빈 겉옷', slot: 'cloak', tier: 2, warm: 0.75, hp: 8, tech: 'cord', cost: { cloth: 6, leather: 3 }, desc: '추위를 대부분 막음, 체력 +8' },
  cloak3: { name: '긴 털망토', slot: 'cloak', tier: 3, warm: 1, hp: 18, speed: 0.03, tech: 'ironwork', cost: { cloth: 8, leather: 6, gem: 1 }, desc: '추위를 모두 막음, 체력 +18, 이동 +3%' },
  cloak4: { name: '모직 긴 겉옷', slot: 'cloak', tier: 4, warm: 1, hp: 22, speed: 0.03, tech: 'steam', cost: { cloth: 10, leather: 5, parts: 1 }, desc: '추위를 모두 막음, 체력 +22, 이동 +3%' },
  cloak5: { name: '물 막는 겉옷', slot: 'cloak', tier: 5, warm: 1, hp: 26, speed: 0.04, tech: 'drilling', cost: { cloth: 9, leather: 3, oil: 4 }, desc: '추위를 모두 막음, 체력 +26, 이동 +4%' },
};
const arms = Object.fromEntries((Object.keys(table) as (keyof typeof table)[]).flatMap(w => TIERS.map(t => [`${w}${t}`, { name: table[w].name[t], slot: 'weapon', tier: t, weapon: w, damage: table[w].damage[t], tech: w === 'bow' && t === 1 ? 'cord' : TECH[t], cost: table[w].cost[t], desc: MODERN_DESC[`${w}${t}`] ?? WEAPON_DESC[w] }])));
export const ITEMS = {
  ...arms,
  ...guns,
  ...kinds,
  ...cloaks,
  ...wear('head', ['', '엮은 모자', '청동 투구', '강철 투구', '철모', '헬멧'], [0, 15, 22, 28, 34, 40], [0, 0.03, 0.04, 0.05, 0.05, 0.05], [0, 0, 0, 0, 0, 0], [{}, { fiber: 14 }, { bronze: 4, cloth: 2 }, { steel: 5, cloth: 3 }, { steel: 5, cloth: 2, parts: 1 }, { steel: 4, cloth: 3, parts: 1, circuit: 1 }]),
  ...wear('body', ['', '엮은 갑옷', '청동 비늘옷', '강철판옷', '철판 댄 가죽옷', '방탄 조끼'], [0, 29, 43, 55, 66, 79], [0, 0.09, 0.11, 0.12, 0.12, 0.12], [0, 0, 0, 0, 0, 0], [{}, { fiber: 26, wood: 8 }, { bronze: 8, cloth: 6 }, { steel: 11, cloth: 8 }, { steel: 8, leather: 6, cloth: 4, parts: 3 }, { steel: 7, cloth: 8, parts: 3, circuit: 2 }]),
  ...wear('feet', ['', '짚신', '가죽 덧신', '징 박은 신', '목 긴 구두', '무릎 보호대와 군화'], [0, 8, 10, 14, 17, 20], [0, 0.01, 0.01, 0.02, 0.02, 0.02], [0, 0.04, 0.07, 0.1, 0.11, 0.12], [{}, { fiber: 12 }, { leather: 3, cloth: 2, bronze: 1 }, { leather: 4, cloth: 3, steel: 2 }, { leather: 5, cloth: 2, steel: 2, parts: 1 }, { leather: 4, cloth: 3, steel: 2, circuit: 1 }]),
  ...tool('axe', '도끼', '나무, 식량, 섬유 캐기'), ...tool('pick', '곡괭이', '돌과 광석 캐기'), ...tool('hammer', '망치', '짓고 고치기'),
  fang: { name: '이리 송곳니', slot: 'charm', tier: 1, cost: { gem: 2, fiber: 10 }, desc: '피해 +6%, 뒤에서 때리면 더 아픔' },
  shell: { name: '물결 조개', slot: 'charm', tier: 1, cost: { gem: 2, stone: 20 }, desc: '기력이 30% 빨리 참' },
  ember: { name: '불씨 호리병', slot: 'charm', tier: 1, cost: { gem: 2, food: 30 }, desc: '준 피해의 6%만큼 회복' },
  feather: { name: '별새 깃', slot: 'charm', tier: 1, cost: { gem: 3, cloth: 4 }, desc: '스킬을 12% 빨리 다시 씀' },
} as Record<ItemId, ItemSpec>;
export const ITEM_IDS = Object.keys(ITEMS) as ItemId[];
export const SLOT_NAMES: Record<Slot, string> = { weapon: '무기', head: '머리', body: '몸', feet: '발', cloak: '겉옷', axe: '도끼', pick: '곡괭이', hammer: '망치', charm: '장신구', charm2: '장신구' };
export const SLOTS = Object.keys(SLOT_NAMES) as Slot[];

/** 만들 때 정해지는 등급. power는 싸움에 쓰는 수치(피해, 체력, 피해 감소)에, work는 도구의 일 빠르기, 장신구, 추위 막기에 곱한다. */
export const GRADES: Record<Grade, { name: string; power: number; work: number; color: string }> = {
  0: { name: '일반', power: 1, work: 1, color: '#d9d5c8' }, 1: { name: '고급', power: 1.06, work: 1.12, color: '#8fd16a' }, 2: { name: '희귀', power: 1.12, work: 1.26, color: '#6fb4ff' }, 3: { name: '최고급', power: 1.2, work: 1.45, color: '#ffb347' },
};
/** 숙련 1~5단계 장인이 고급, 희귀, 최고급을 만들 확률. 다른 직업은 1단계로 친다. */
export const GRADE_ODDS: [number, number, number][] = [[0.18, 0.04, 0], [0.26, 0.07, 0.01], [0.34, 0.12, 0.02], [0.4, 0.18, 0.05], [0.42, 0.26, 0.1]];
export const GEM_LUCK = 1.8; // 별돌을 하나 더 넣으면 좋은 등급의 확률이 이만큼 커진다.
/** 가방의 처음 칸 수. 늘리는 것은 bag.ts */
export const BAG = 16;
export const POTION: Cost = { herb: 5, food: 6 };
/** 총알과 화약 열 발 */
export const AMMO = { cost: { powder: 2, bronze: 1 } as Cost, count: 10, max: 40 };
/** 수류탄 두 개. 터지는 크기는 shots.ts의 BOMB */
export const BOMBS = { cost: { powder: 4, steel: 1, parts: 1 } as Cost, count: 2, max: 3, tech: 'autofire' as TechId };
/** 화덕에서 만드는 요리. 하나만 효과가 남고 새로 먹으면 바뀐다. */
export interface DishSpec { name: string; desc: string; cost: Cost; era: Era; fed: number; seconds: number; heal?: number; warm?: number; work?: number; damage?: number; stamina?: number; regen?: number }
export const DISHES: Record<DishId, DishSpec> = {
  roast: { name: '꼬치구이', desc: '체력을 조금씩 채우고 피해 +8%', cost: { meat: 4 }, era: 0, fed: 35, seconds: 180, damage: 0.08, regen: 1 },
  stew: { name: '들나물죽', desc: '몸이 따뜻해지고 일하는 속도 +12%', cost: { food: 14, herb: 2 }, era: 0, fed: 40, seconds: 210, work: 0.12, warm: 0.5 },
  bread: { name: '화덕빵', desc: '배가 아주 든든하고 기력이 20% 빨리 참', cost: { food: 22, wood: 3 }, era: 1, fed: 70, seconds: 300, stamina: 0.2 },
  tea: { name: '약초차', desc: '바로 체력 30%를 채우고, 하룻밤 추위를 잊음', cost: { herb: 5 }, era: 1, fed: 5, seconds: 180, heal: 0.3, regen: 2, warm: 1 },
  feast: { name: '잔칫상', desc: '피해, 일, 기력이 모두 12% 좋아짐', cost: { meat: 8, food: 26, herb: 4 }, era: 2, fed: 100, seconds: 360, damage: 0.12, work: 0.12, stamina: 0.12, regen: 1 },
};
/** 벼리기는 세 번까지. 한 번에 8%씩 좋아진다. */
export const TEMPER = { max: 3, power: 0.08 };
export const temperCost = (item: ItemId, plus: number): Cost => {
  const t = ITEMS[item].tier, n = plus + 1;
  return t === 1 ? { stone: 12 * n, gold: 6 * n } : t === 2 ? { bronze: 2 * n, gold: 12 * n } : t === 3 ? { steel: 2 * n, gold: 20 * n } : t === 4 ? { steel: 2 * n, parts: n, gold: 24 * n } : { parts: 2 * n, circuit: n, gold: 28 * n };
};
const FIGHTING: Slot[] = ['weapon', 'head', 'body', 'feet', 'cloak'];
/** 등급과 벼린 횟수를 더한 배율. 도구와 장신구는 일하는 배율을 쓴다. */
export const gearPower = (g: Gear, use: 'power' | 'work' = FIGHTING.includes(ITEMS[g.item].slot) ? 'power' : 'work'): number => GRADES[g.grade][use] * (1 + g.plus * TEMPER.power);
/** 같은 칸의 두 장비 가운데 어느 것이 나은지 견주는 값. 단계가 낮아도 등급이 높으면 앞설 수 있다. 무기는 종류가 달라도 단계와 등급만 본다. */
export function gearWorth(g: Gear): number {
  const s = ITEMS[g.item], p = gearPower(g);
  if (s.slot === 'weapon') return 1.12 ** s.tier * p;
  if (s.work) return s.work * p;
  if (s.slot === 'charm') return p;
  return ((s.hp ?? 0) + (s.guard ?? 0) * 250) * p + (s.speed ?? 0) * 150 + (s.warm ?? 0) * 100;
}

/** 탈것의 수치는 rides.ts에 있다. */
export { VEHICLES, type VehicleSpec } from './rides';

/** 한 번 휘두를 때 무기가 지나는 길. arc는 옆으로 베고(각도는 arc에 곱하는 비율, +가 왼쪽), thrust는 앞으로 뻗고, slam은 머리 위에서 내려찍는다. */
export interface Stroke { shape: 'arc' | 'thrust' | 'slam'; from: number; to: number; /** 길이 배율 */ reach: number; /** 휘두르며 내딛는 거리 */ lunge: number }
export const slash = (from: number, to: number, lunge: number, reach = 1): Stroke => ({ shape: 'arc', from, to, reach, lunge });
export const thrust = (reach: number, lunge: number): Stroke => ({ shape: 'thrust', from: 0, to: 0, reach, lunge });
export interface WeaponSpec {
  name: string; reach: number;
  /** 베는 각도 (라디안) */
  arc: number;
  /** 치켜드는 초, 무기가 지나가는 초, 다 끝나는 초 */
  windup: number; active: number; total: number;
  /** 연속 공격마다의 피해 배율과 무기의 길 */
  combo: number[]; strokes: Stroke[];
  /** 하나를 맞힐 때마다 다음 적에게 남는 피해 비율 */
  through: number;
  /** 이 거리 안으로 파고든 적에게는 덜 아프다. */
  close?: { under: number; power: number };
  /** 막았을 때 줄어드는 피해. 0이면 막을 수 없다. */
  guard: number;
  range?: number;
  /** 화살과 총알의 처음 속도(m/s)와 다시 재는 초 */
  speed?: number; reload?: number;
  /** 시위를 끝까지 당기는 초, 쏜 뒤 반동이 가라앉아 다시 움직일 수 있는 초 */
  draw?: number; recoil?: number;
  /** 건물에 주는 피해 배율과 비틀거리게 하는 힘 */
  siege: number; stagger: number;
  /** 막는 적의 기력을 깎는 배율, 막은 방패를 넘어 들어가는 피해 비율 */
  breaks?: number; over?: number;
  /** 뒤에서 맞혔을 때의 배율 */
  back?: number;
  /** 막은 채 걷는 빠르기의 비율 */
  guardPace?: number;
  /** 잇달아 맞힐 때마다 빨라지는 비율과 그 한도(번) */
  flow?: { each: number; most: number };
  /** 막는 대신 흘린다: 흘리는 초, 다시 흘릴 수 있을 때까지의 초, 드는 기력. 흘리면 튕겨낸 것과 같다. */
  slip?: { seconds: number; wait: number; cost: number };
  /** 누르고 있으면 힘을 모은다: 한 단계의 초와 단계마다의 피해 배율. 끝까지 모으면 막기를 깨는 힘이 breaks배가 된다. */
  charge?: { step: number; levels: number[]; breaks: number };
  /** 겨누고 때리면 던진다: 속도, 거리, 피해 배율, 던지기까지와 던진 뒤의 초, 들고 다니는 수, 잃은 것이 돌아오는 초 */
  toss?: { speed: number; range: number; power: number; windup: number; rest: number; count: number; back: number };
  /** 화살이 아니라 돌을 쏜다. 달리면서도 절반 빠르기로 다시 재고 걸음이 덜 느려진다. */
  stone?: boolean; spry?: boolean;
  /** 연속 공격의 마지막을 막으면 방패를 걸어 내려, 이만큼(초) 다시 들지 못하게 한다. */
  unhook?: number;
  /** 연속 공격의 마지막을 맞히면 끌어당기는 거리(m)와 느려지는 비율, 초 */
  pull?: { reach: number; slow: number; seconds: number };
  /** 맞은 적이 seconds초에 걸쳐 더 잃는 피해의 비율. 겹치지 않고 센 것 하나만 남는다. */
  bleed?: { share: number; seconds: number };
  /** 구르는 데 드는 기력의 배율과, 구른 바로 뒤 첫 공격이 더 파고드는 거리 */
  dodge?: number; dart?: number;
  /** 겨누지 않고 쏠 때의 흔들림. 없으면 총의 값 */
  hip?: number;
  /** 한 번에 나가는 알의 수, 퍼지는 각도, 겨눴을 때 퍼지는 각도 */
  pellets?: { count: number; spread: number; aimed: number };
  /** 겨눴을 때의 흔들림. 없으면 0.004 */
  sight?: number;
  /** 걸으며 쏠 때 더 흔들리는 각도. 없으면 0.02 */
  walk?: number;
  /** 탄창에 드는 알, 다음 알까지의 초, 총알 하나(Unit.ammo)로 채우는 알의 수 */
  mag?: number; every?: number; rounds?: number;
  /** 총알 하나씩 채우는 초. 채우다가도 쏠 수 있다. 없으면 reload초에 탄창을 통째로 간다. */
  each?: number;
  /** 한 발마다 달아올라 퍼지는 각도, 그 한도, 쏘지 않을 때 1초에 식는 정도 */
  heat?: { each: number; most: number; cool: number };
  /** 한 발마다 총구가 들리는 각도와 옆으로 흔들리는 각도. 화면이 겨눈 곳을 그만큼 옮긴다. */
  kick?: { up: number; side: number };
  /** 온전히 아픈 거리, 다 약해지는 거리, 그때의 비율 */
  fade?: { from: number; to: number; least: number };
  /** 꿰뚫는 힘. 사람은 1, 나무는 1.5를 쓰고, 지날 때마다 피해가 7할로 준다. */
  power?: number;
  /** 멈춰서 받침을 세워야 쏜다: 세우는 초, 받침을 옮기지 않고 돌 수 있는 각도 */
  brace?: { seconds: number; arc: number };
  /** 스킬과 몽둥이질의 피해가 한 발의 몇 배인가. 한 발이 약한 연발총도 스킬은 제값을 한다. */
  heft?: number;
  /** 휘두르거나 총검으로 찌를 때의 피해 비율. 없으면 0.3. stab이면 겨누지 않고 때릴 때 붙은 적을 찌른다. */
  club?: number; stab?: boolean;
  /** 막을 때 총알이 깎는 기력의 배율 */
  ward?: number;
  /** 시위를 끝까지 당긴 채 버틸 때 드는 기력의 배율, 탈것에 주는 피해 배율 */
  hold?: number; ride?: number;
}
export const WEAPONS: Record<WeaponKind, WeaponSpec> = {
  blade: { name: '검과 방패', reach: 2.1, arc: 1.9, windup: 0.2, active: 0.15, total: 0.58, combo: [1, 1.1, 1.7], strokes: [slash(-0.5, 0.5, 0.8), slash(0.5, -0.5, 0.8), thrust(1.15, 1.4)], through: 0.75, guard: 0.85, siege: 1, stagger: 1 },
  spear: { name: '창', reach: 3.2, arc: 0.75, windup: 0.24, active: 0.15, total: 0.68, combo: [1, 1.05, 1.5], strokes: [thrust(1, 0.6), thrust(1, 0.6), thrust(1.12, 1.4)], through: 0.65, close: { under: 1.3, power: 0.7 }, guard: 0.55, siege: 0.9, stagger: 1 },
  cleaver: { name: '싸움도끼', reach: 2.3, arc: 2.5, windup: 0.32, active: 0.2, total: 0.82, combo: [1, 1.15, 1.6], strokes: [slash(-0.5, 0.5, 0.8), slash(0.5, -0.5, 0.8), slash(-0.75, 0.75, 1.1)], through: 0.95, guard: 0.45, siege: 1.4, stagger: 1.4, breaks: 1.35 },
  maul: { name: '큰메', reach: 2.5, arc: 1.7, windup: 0.42, active: 0.2, total: 1.02, combo: [1, 1.5], strokes: [slash(-0.5, 0.5, 0.9), { shape: 'slam', from: 0, to: 0, reach: 1, lunge: 1.3 }], through: 0.85, guard: 0.4, siege: 1.8, stagger: 2 },
  bow: { name: '활', reach: 1.5, arc: 1, windup: 0.34, active: 0.12, total: 0.72, combo: [1], strokes: [slash(-0.5, 0.5, 0)], through: 0.6, draw: 0.85, recoil: 0.35, guard: 0, range: 34, speed: 38, siege: 0.35, stagger: 0.5 },
  gun: { name: '화승총', reach: 1.6, arc: 1, windup: 0.24, active: 0.15, total: 0.65, combo: [1], strokes: [slash(-0.5, 0.5, 0.3)], through: 0.6, guard: 0, range: 60, speed: 120, reload: 3.6, recoil: 0.5, siege: 0.5, stagger: 2 },
};
/** 연속 공격의 마지막 한 방은 조금 더 느리다. */
export const FINISH = 1.45;

export interface SkillSpec { name: string; desc: string; cooldown: number; stamina: number; windup: number; total: number; /** 앞으로 나가는 거리. 음수면 뒤로 */ move?: number }
export const SKILLS: Record<SkillId, SkillSpec> = {
  dash: { name: '내달려베기', desc: '앞으로 파고들며 지나는 적을 벱니다', cooldown: 7, stamina: 18, windup: 0.24, total: 0.62, move: 6 },
  bash: { name: '방패치기', desc: '앞의 적을 밀치고 잠깐 비틀거리게 합니다', cooldown: 10, stamina: 16, windup: 0.24, total: 0.6, move: 1.9 },
  whirl: { name: '회오리베기', desc: '둘레의 모든 적을 크게 벱니다', cooldown: 15, stamina: 28, windup: 0.34, total: 0.98, move: 0.8 },
  pierce: { name: '꿰뚫기', desc: '일직선의 적을 모두 깊이 찌릅니다', cooldown: 7, stamina: 18, windup: 0.28, total: 0.7, move: 3 },
  sweep: { name: '발목걸이', desc: '넓게 쓸어 적을 느리게 합니다', cooldown: 10, stamina: 16, windup: 0.3, total: 0.75, move: 0.6 },
  leap: { name: '내려찍기', desc: '뛰어올라 떨어진 자리의 적을 비틀거리게 합니다', cooldown: 16, stamina: 28, windup: 0.55, total: 1, move: 6.5 },
  cleave: { name: '가로베기', desc: '크게 한 바퀴 휘둘러 막은 적도 밀어냅니다', cooldown: 7, stamina: 20, windup: 0.34, total: 0.88, move: 1.4 },
  hook: { name: '걸어당기기', desc: '도끼날로 걸어 적을 끌어옵니다', cooldown: 11, stamina: 16, windup: 0.28, total: 0.68, move: 2 },
  frenzy: { name: '몰아베기', desc: '잇달아 네 번 베며 나아갑니다', cooldown: 16, stamina: 30, windup: 0.24, total: 1.28, move: 4 },
  smash: { name: '무너뜨리기', desc: '크게 내려쳐 막기를 깨뜨리고 건물에 세 배로 아픕니다', cooldown: 8, stamina: 22, windup: 0.5, total: 0.95, move: 1.6 },
  quake: { name: '땅울림', desc: '땅을 쳐 앞쪽으로 퍼지는 충격을 보냅니다', cooldown: 12, stamina: 24, windup: 0.55, total: 1.05 },
  roar: { name: '큰 외침', desc: '6초 동안 피해를 35% 덜 받고 둘레의 적을 느리게 합니다', cooldown: 22, stamina: 20, windup: 0.25, total: 0.6 },
  fan: { name: '겹화살', desc: '화살 세 대를 부채꼴로 쏩니다', cooldown: 11, stamina: 26, windup: 0.45, total: 0.85 },
  backstep: { name: '물러쏘기', desc: '뒤로 뛰며 적을 느리게 하는 화살을 쏩니다', cooldown: 14, stamina: 32, windup: 0.24, total: 0.6, move: -4 },
  longshot: { name: '꿰는 화살', desc: '힘껏 당겨 멀리 있는 적까지 꿰뚫습니다', cooldown: 15, stamina: 26, windup: 0.85, total: 1.2 },
  steady: { name: '숨 고르기', desc: '8초 동안 흔들림이 사라지고 다음 한 발이 40% 더 아픕니다', cooldown: 20, stamina: 20, windup: 0.5, total: 0.7 },
  butt: { name: '개머리치기', desc: '붙은 적을 밀쳐 거리를 벌립니다', cooldown: 11, stamina: 26, windup: 0.22, total: 0.55, move: 1.4 },
  volley: { name: '재빨리 재기', desc: '바로 다시 재어 쏠 수 있습니다', cooldown: 30, stamina: 40, windup: 0.9, total: 1.1 },
  heavy: { name: '힘껏 캐기', desc: '앞의 자원을 한 번에 많이 캡니다', cooldown: 8, stamina: 20, windup: 0.4, total: 0.75 },
  wind: { name: '바람걸음', desc: '6초 동안 40% 빨라집니다', cooldown: 20, stamina: 10, windup: 0.1, total: 0.25 },
  harvest: { name: '훑어 캐기', desc: '둘레의 자원을 모두 조금씩 캐 곳간으로 보냅니다', cooldown: 32, stamina: 30, windup: 0.5, total: 1 },
  hammering: { name: '몰아치기', desc: '짓는 건물을 한 번에 크게 진행합니다', cooldown: 11, stamina: 22, windup: 0.4, total: 0.8 },
  mend: { name: '급한 손질', desc: '둘레 건물의 체력을 20% 고칩니다', cooldown: 30, stamina: 26, windup: 0.5, total: 0.9 },
  brace: { name: '버팀목', desc: '12초 동안 둘레 건물이 받는 피해를 절반으로 줄입니다', cooldown: 45, stamina: 26, windup: 0.4, total: 0.8 },
  flask: { name: '불꽃병', desc: '떨어진 자리에 불길을 일으킵니다', cooldown: 8, stamina: 16, windup: 0.3, total: 0.6 },
  quick: { name: '빠른 손', desc: '가까운 벼림터의 가공을 20초 앞당깁니다', cooldown: 26, stamina: 16, windup: 0.4, total: 0.8 },
  whet: { name: '숫돌 갈기', desc: '20초 동안 나와 가까운 용병의 피해가 25% 커집니다', cooldown: 45, stamina: 20, windup: 0.5, total: 0.9 },
  // 카드로 얻는 스킬. 무기와 자리는 card-list.ts에 있다.
  reed: { name: '갈대 베기', desc: '파고들어 한 번 베고 뒤로 물러납니다. 비틀거리는 적에게 훨씬 아픕니다', cooldown: 6, stamina: 14, windup: 0.24, total: 0.66, move: 3.5 },
  wave: { name: '잇단 물결', desc: '앞으로 나아가며 좌우로 세 번 벱니다', cooldown: 14, stamina: 28, windup: 0.26, total: 1.22, move: 3 },
  thorns: { name: '가시 세우기', desc: '제자리에서 세 번 빠르게 찌릅니다', cooldown: 10, stamina: 20, windup: 0.26, total: 0.98 },
  wheel: { name: '창 바퀴', desc: '창을 두 바퀴 돌려 둘레를 밀어냅니다. 도는 동안 피해를 30% 덜 받습니다', cooldown: 16, stamina: 28, windup: 0.34, total: 1.16 },
  stump: { name: '그루터기 찍기', desc: '앞을 내려찍습니다. 느려진 적에게 훨씬 아픕니다', cooldown: 8, stamina: 20, windup: 0.42, total: 0.86, move: 1.2 },
  grit: { name: '이 악물기', desc: '잃은 체력의 25%를 되찾고 4초 동안 피해를 20% 덜 받습니다', cooldown: 24, stamina: 24, windup: 0.4, total: 0.7 },
  bell: { name: '종치기', desc: '옆으로 크게 휘둘러 멀리 날려 보냅니다', cooldown: 9, stamina: 22, windup: 0.42, total: 0.95, move: 1 },
  crater: { name: '구덩이', desc: '발밑을 찍어 둘레의 적을 3초 동안 크게 느리게 합니다', cooldown: 13, stamina: 26, windup: 0.5, total: 1 },
  string: { name: '이어 쏘기', desc: '한 곳으로 화살 세 대를 잇달아 쏩니다', cooldown: 8, stamina: 18, windup: 0.4, total: 0.95 },
  emberfall: { name: '불씨 화살', desc: '높이 쏘아 떨어진 자리를 불태웁니다', cooldown: 16, stamina: 26, windup: 0.6, total: 0.95 },
  nail: { name: '못박는 총알', desc: '맞은 적을 잠깐 30% 느리게 합니다. 총알을 하나 씁니다', cooldown: 12, stamina: 16, windup: 0.4, total: 0.75 },
  scatter: { name: '흩어 쏘기', desc: '가까이에 총알 다섯 알을 흩뿌립니다. 총알을 하나 씁니다', cooldown: 11, stamina: 20, windup: 0.32, total: 0.75 },
  seed: { name: '씨 남기기', desc: '한 번에 많이 캐는데 자원은 절반만 줄어듭니다', cooldown: 14, stamina: 20, windup: 0.4, total: 0.75 },
  float: { name: '짐 띄우기', desc: '들고 있는 것을 그 자리에서 곳간으로 보냅니다', cooldown: 40, stamina: 24, windup: 0.5, total: 0.9 },
  raise: { name: '한꺼번에 세우기', desc: '8m 안의 짓는 건물을 모두 한 번에 진행합니다', cooldown: 16, stamina: 24, windup: 0.45, total: 0.85 },
  stakes: { name: '말뚝 박기', desc: '둘레의 적을 때리고 4초 동안 절반으로 느리게 합니다', cooldown: 18, stamina: 24, windup: 0.45, total: 0.85 },
  smoke: { name: '매운 연기', desc: '둘레의 적을 3초 동안 느리게 하고 나는 빨라집니다', cooldown: 16, stamina: 18, windup: 0.3, total: 0.6 },
  bellows: { name: '풀무질', desc: '14m 안의 모든 벼림터 가공을 14초씩 앞당기고 곁의 우리 편 기력을 40 채웁니다', cooldown: 30, stamina: 20, windup: 0.45, total: 0.85 },
};
/** 스킬 칸이 열리는 숙련 단계 */
export const SKILL_LEVEL = [1, 2, 4];
const WORK_SKILLS: Record<Exclude<Job, 'soldier'>, SkillId[]> = { gatherer: ['heavy', 'wind', 'harvest'], builder: ['hammering', 'mend', 'brace'], crafter: ['flask', 'quick', 'whet'] };
const FIGHT_SKILLS: Record<WeaponKind, SkillId[]> = { blade: ['dash', 'bash', 'whirl'], spear: ['pierce', 'sweep', 'leap'], cleaver: ['cleave', 'hook', 'frenzy'], gun: ['steady', 'butt', 'volley'], maul: ['smash', 'quake', 'roar'], bow: ['fan', 'backstep', 'longshot'] };
export const skillsFor = (job: Job, weapon: WeaponKind): SkillId[] => (job === 'soldier' ? FIGHT_SKILLS[weapon] : WORK_SKILLS[job]);

export interface NpcSpec { name: string; desc: string; hp: number; damage: number; weapon: WeaponKind; windup: number; total: number; speed: number; /** 고용할 때와 1분마다 드는 금 */ gold: number; upkeep: number; era: Era; wild: boolean }
export const NPCS: Record<Exclude<UnitKind, 'hero'>, NpcSpec> = {
  pikeman: { name: '창잡이', desc: '값싸고 무난한 근접 용병', hp: 95, damage: 9, weapon: 'spear', windup: 0.42, total: 1.15, speed: 4.7, gold: 35, upkeep: 3, era: 0, wild: false },
  archer: { name: '활잡이', desc: '멀리서 화살을 쏘지만 약함', hp: 65, damage: 10, weapon: 'bow', windup: 0.6, total: 1.6, speed: 4.5, gold: 45, upkeep: 4, era: 0, wild: false },
  bulwark: { name: '방패잡이', desc: '앞에서 버티는 단단한 용병', hp: 190, damage: 12, weapon: 'blade', windup: 0.5, total: 1.35, speed: 4.2, gold: 80, upkeep: 6, era: 1, wild: false },
  musketeer: { name: '총잡이', desc: '한 발이 센 큰길 시대 용병', hp: 85, damage: 33, weapon: 'gun', windup: 0.9, total: 4.6, speed: 4.3, gold: 140, upkeep: 9, era: 2, wild: false },
  raider: { name: '야만인', desc: '', hp: 72, damage: 11, weapon: 'blade', windup: 0.5, total: 1.4, speed: 4.6, gold: 5, upkeep: 0, era: 0, wild: true },
  slinger: { name: '돌팔매꾼', desc: '', hp: 50, damage: 10, weapon: 'bow', windup: 0.75, total: 2, speed: 4.2, gold: 6, upkeep: 0, era: 0, wild: true },
  chief: { name: '우두머리', desc: '', hp: 290, damage: 24, weapon: 'blade', windup: 0.75, total: 1.9, speed: 4.1, gold: 30, upkeep: 0, era: 0, wild: true },
  deer: { name: '사슴', desc: '', hp: 36, damage: 0, weapon: 'blade', windup: 1, total: 2, speed: 7, gold: 0, upkeep: 0, era: 0, wild: true },
  boar: { name: '멧돼지', desc: '', hp: 84, damage: 17, weapon: 'blade', windup: 0.6, total: 1.6, speed: 6, gold: 0, upkeep: 0, era: 0, wild: true },
  wolf: { name: '이리', desc: '', hp: 60, damage: 13, weapon: 'blade', windup: 0.4, total: 1.3, speed: 6.6, gold: 0, upkeep: 0, era: 0, wild: true },
  villager: { name: '주민', desc: '', hp: 36, damage: 4, weapon: 'spear', windup: 0.55, total: 1.6, speed: 4.3, gold: 0, upkeep: 0, era: 0, wild: false },
};
export const HIRABLE: Exclude<UnitKind, 'hero'>[] = ['pikeman', 'archer', 'bulwark', 'musketeer'];
/** 시대마다 주민이 드는 무기. 같은 시대 용병의 절반이 안 되게 둔다. */
const MILITIA: Pick<NpcSpec, 'hp' | 'damage' | 'weapon' | 'windup' | 'total'>[] = [
  { hp: 36, damage: 4, weapon: 'spear', windup: 0.55, total: 1.6 }, { hp: 40, damage: 5, weapon: 'spear', windup: 0.55, total: 1.6 }, { hp: 44, damage: 6, weapon: 'spear', windup: 0.5, total: 1.5 },
  { hp: 46, damage: 11, weapon: 'gun', windup: 1.1, total: 5.4 }, { hp: 50, damage: 13, weapon: 'gun', windup: 1, total: 5 },
];
const VILLAGERS: NpcSpec[] = MILITIA.map(m => ({ ...NPCS.villager, ...m }));
type WildKind = 'raider' | 'slinger' | 'chief';
/** 시대마다 달라지는 야만인. 무리의 세기는 야영지(campPower)가 따로 키우므로 여기서는 무기와 싸우는 결을 바꾸고 조금만 세진다. */
const WILDS: Record<WildKind, NpcSpec[]> = {
  raider: ([
    { name: '몽둥이 떠돌이' },
    { name: '창 든 떠돌이', hp: 74, damage: 12, weapon: 'spear', windup: 0.55, total: 1.5 },
    { name: '방패 든 도적', hp: 74, damage: 12, weapon: 'blade', windup: 0.5, total: 1.45, speed: 4.4 },
    { name: '도끼 든 도적', hp: 78, damage: 14, weapon: 'cleaver', windup: 0.55, total: 1.55, speed: 4.8 },
    { name: '철판 방패 무법자', hp: 84, damage: 13, weapon: 'blade', windup: 0.5, total: 1.45, speed: 4.3 },
  ] as Partial<NpcSpec>[]).map(x => ({ ...NPCS.raider, ...x })),
  slinger: ([
    {},
    { name: '활 든 떠돌이', hp: 52, damage: 11, windup: 0.75, total: 2 },
    { name: '활 든 도적', hp: 56, damage: 13, windup: 0.75, total: 2 },
    { name: '화승총 든 도적', hp: 54, damage: 16, weapon: 'gun', windup: 1.1, total: 4.2 },
    { name: '총 든 무법자', hp: 56, damage: 12, weapon: 'gun', windup: 0.85, total: 3 },
  ] as Partial<NpcSpec>[]).map(x => ({ ...NPCS.slinger, ...x })),
  chief: ([
    {},
    { name: '떠돌이 우두머리', hp: 300, damage: 25, weapon: 'cleaver' },
    { name: '도적 두목', hp: 300, damage: 25, weapon: 'maul', windup: 0.8, total: 2 },
    { name: '화약 두목', hp: 305, damage: 25, weapon: 'cleaver' },
    { name: '무법자 두목', hp: 300, damage: 25, weapon: 'maul', windup: 0.8, total: 2 },
  ] as Partial<NpcSpec>[]).map(x => ({ ...NPCS.chief, ...x })),
};
const isWildKind = (k: UnitKind): k is WildKind => k === 'raider' || k === 'slinger' || k === 'chief';
/** NPC 하나의 능력. 주민과 야만인은 시대(garb)에 따라 달라지므로 NPCS를 바로 읽지 않고 이것으로 읽는다. */
export const npcOf = (u: { kind: UnitKind; garb?: Era }): NpcSpec => (u.kind === 'villager' ? VILLAGERS[u.garb ?? 0] : isWildKind(u.kind) ? WILDS[u.kind][u.garb ?? 0] : NPCS[u.kind as Exclude<UnitKind, 'hero'>]);
/** 짐승도 유닛으로 다룬다. 쓰러뜨리면 그 자리에 고기(meat) 자원이 남는다. */
export const isBeast = (k: UnitKind): boolean => k === 'deer' || k === 'boar' || k === 'wolf';
