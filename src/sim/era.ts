import { BUILDINGS, ERAS, ERA_NAMES, LAND, LAST_ERA, MATCH_SECONDS, UPGRADE } from './config';
import { eraCards } from './cards';
import { insightGift } from './civs';
import { civName } from './combat';
import { knows, TECHS, techCost, techsOf } from './techs';
import { linkedPower, linkPower } from './links';
import { powerOf } from './stats';
import { canAfford, tileShare } from './territory';
import type { Building, BuildingType, Civ, Command, Cost, Era, GameState, Vec2 } from './types';
import { payCost, scaleCost } from './goods';
import { revealSeam } from './seams';
import { dist, pushEvent } from './util';

/** 하늘 관문이 단단하게 하는 건물과 그 비율 */
const GATE: { types: BuildingType[]; hp: number } = { types: ['wall', 'gate', 'tower', 'slingtower', 'outpost'], hp: 0.35 };
export const gated = (state: GameState, civId: number): boolean => powerOf(state, civId, 'greatgate') > 0;
/** 이 건물이 가질 체력. 올려 지은 단계와 마무리 솜씨, 하늘 관문이 더해진다. */
/** tough는 이웃 덤이 더하는 비율 */
export const hpFor = (b: Building, era: Era, gate = false, tough = 0): number => (1 + tough) * (gate && GATE.types.includes(b.type) ? 1 + GATE.hp : 1) * buildingHp(b.type, era, b.level) * (1 + b.fine * UPGRADE.fine) * (1 - (b.scar ?? 0));
export const buildingHp = (type: BuildingType, era: Era, level = 1): number => BUILDINGS[type].hp * ERAS[era].buildingHp * (1 + (level - 1) * UPGRADE.hp);

/** 시대나 덤이 바뀌면 다친 비율을 그대로 두고 문명의 모든 건물의 체력을 다시 센다. */
export function refit(state: GameState, civId: number): void {
  const gate = gated(state, civId), era = state.civs[civId].era;
  for (const b of state.buildings) if (b.civId === civId) { const max = hpFor(b, era, gate, linkPower(state, b, 'tough')); b.hp *= max / b.maxHp; b.maxHp = max; }
}

/** 아무것도 없을 때와 배움터 하나마다 1초에 쌓이는 지식 */
export const STUDY = { base: 0.42, academy: 0.4, /** 새 시대를 열 때 한 번에 얻는 지식 */ dawn: 90, /** 세상에서 처음 연 시대가 주는 문화 */ first: 40, /** 누가 이미 연 시대는 자재가 이만큼 싸다 */ open: 0.2 };
/** 1초에 쌓이는 지식. 땅, 배움터, 정책, 기술이 더해진다. 뒤처진 문명은 조금 더 빨리 배운다. */
export function studyRate(state: GameState, civ: Civ): number {
  const lead = worldEra(state);
  return (STUDY.base + (powerOf(state, civ.id, 'academy') + linkedPower(state, civ.id, 'academy', 'study')) * STUDY.academy) * (1 + LAND.study * tileShare(state, civ.id) + (civ.policy === 'study' ? 0.25 : 0) + (knows(civ, 'writing') ? 0.25 : 0) + (knows(civ, 'press') ? 0.25 : 0) + (powerOf(state, civ.id, 'archive') ? 0.2 : 0) + (lead - civ.era) * 0.3);
}
/** 다음 시대를 여는 데 드는 자재. 누가 이미 연 시대는 싸다. */
export const eraCost = (state: GameState, civ: Civ): Cost => (worldEra(state) > civ.era ? scaleCost(ERAS[civ.era].cost, 1 - STUDY.open) : ERAS[civ.era].cost);
/** 다음 시대를 열 수 없는 이유 */
export function eraProblem(state: GameState, civ: Civ): string | null {
  if (civ.era >= LAST_ERA) return '마지막 시대입니다';
  const spec = ERAS[civ.era], left = spec.techs - techsOf(civ, civ.era);
  if (left > 0) return `이 시대의 기술을 ${left}개 더 배워야 합니다`;
  return canAfford(civ.stock, eraCost(state, civ)) ? null : '자재가 부족합니다';
}
/** 지식과 깨달음 (1초에 한 번) */
export function stepKnowledge(state: GameState): void {
  for (const c of state.civs) if (!c.wild) {
    c.knowledge += studyRate(state, c);
    c.research = c.era >= LAST_ERA ? 1 : Math.min(1, techsOf(c, c.era) / ERAS[c.era].techs);
    for (const [id, t] of Object.entries(TECHS) as [keyof typeof TECHS, (typeof TECHS)[keyof typeof TECHS]][]) if (t.era <= c.era && !c.insights.includes(id) && !c.techs.includes(id) && t.met(state, c)) {
      c.insights.push(id); c.knowledge += insightGift(c);
      pushEvent(state, `깨달음: '${t.name}'을(를) 싸게 배울 수 있습니다`, c.id, undefined, 'tech');
    }
  }
}
export function eraCommand(state: GameState, cmd: Command): string | null | undefined {
  if (cmd.type !== 'learn' && cmd.type !== 'advanceEra') return undefined;
  const c = state.civs[cmd.civId];
  if (!c || c.wild) return '없는 문명입니다';
  if (cmd.type === 'learn') {
    const t = TECHS[cmd.tech];
    if (!t) return '없는 기술입니다';
    if (knows(c, cmd.tech)) return '이미 배운 기술입니다';
    if (t.era > c.era) return `'${ERA_NAMES[t.era]}' 시대부터 배울 수 있습니다`;
    const price = techCost(c, cmd.tech, state.civs);
    if (c.knowledge < price) return '지식이 모자랍니다';
    c.knowledge -= price; c.techs.push(cmd.tech);
    pushEvent(state, `'${t.name}'을(를) 배웠습니다`, c.id, undefined, 'tech');
    return null;
  }
  const problem = eraProblem(state, c);
  if (problem) return problem;
  const first = worldEra(state) === c.era, hall = state.buildings.find(b => b.civId === c.id && b.type === 'hall');
  payCost(c.stock, eraCost(state, c));
  c.era = (c.era + 1) as Era; c.eraAt = state.time; c.research = 0; c.knowledge += STUDY.dawn;
  if (first) c.culture += STUDY.first;
  refit(state, c.id);
  eraCards(state, c.id);
  // 새 자원은 먼저 연 쪽만이 아니라 모두에게 함께 드러난다.
  const seam = c.era === 3 ? 'coal' : c.era === 4 ? 'oil' : null, found = first && seam ? revealSeam(state, seam).length : 0;
  pushEvent(state, `${civName(state, c.id)}, '${ERA_NAMES[c.era]}' 시대를 ${first ? '세상에서 처음 ' : ''}열었습니다`, null, hall?.pos, 'era', c.id, { era: c.era, first });
  if (found) pushEvent(state, seam === 'coal' ? '온 땅에서 석탄층이 드러났습니다. 지도에서 찾아보세요.' : '온 땅에서 석유가 솟았습니다. 지도에서 찾아보세요.');
  return null;
}

// ---------- 시간과 시대를 보이는 값 ----------

/** 세상에서 가장 앞선 문명의 시대. 배경과 음악, 함께 드러나는 자원이 이것을 따른다. */
export const worldEra = (state: GameState): Era => state.civs.reduce<Era>((m, c) => (!c.wild && c.era > m ? c.era : m), 0);
/** 세상의 햇수. 첫 불씨가 1년이고 판의 끝이 5000년이다. 뒤로 갈수록 천천히 흐른다. */
export const worldYear = (time: number): number => { const left = 1 - Math.min(1, Math.max(0, time / MATCH_SECONDS)); return Math.round(1 + 4999 * (1 - left * left)); };
/** 모습이 마련된 마지막 시대. 새 시대의 모델이 들어오면 3, 4로 올린다. 그 전에는 앞 시대의 모습으로 그린다. */
export const LOOK_ERA = 2;
/** 그릴 수 있는 시대 */
export type LookEra = 0 | 1 | 2;
export const lookEra = (era: Era): LookEra => Math.min(era, LOOK_ERA) as LookEra;
/** 새 시대의 모습이 화톳마루에서 퍼져 나가는 빠르기 (m/s) */
export const ERA_WAVE = 22;
/** 이 자리에 그릴 시대. 물결이 아직 닿지 않은 곳은 앞 시대로 남는다. */
export function lookEraAt(state: GameState, civId: number, at: Vec2): LookEra {
  const c = state.civs[civId];
  if (c.eraAt === undefined || state.time - c.eraAt > 20) return lookEra(c.era);
  const hall = state.buildings.find(b => b.civId === civId && b.type === 'hall');
  return lookEra(hall && dist(hall.pos, at) > (state.time - c.eraAt) * ERA_WAVE ? ((c.era - 1) as Era) : c.era);
}
/** 시대가 바뀌며 달라지는 건물 이름. [굴뚝, 번갯불]. 적지 않은 것은 그대로다. */
const RENAMED: Partial<Record<BuildingType, [string, string]>> = {
  workshop: ['공장', '공장'], stable: ['차고', '차고'], siegeyard: ['대포 공장', '전차 공장'], tower: ['총탑', '기관총탑'], slingtower: ['대포탑', '대포탑'], barracks: ['병영', '병영'],
  outpost: ['신호탑', '전파탑'], academy: ['학교', '연구소'], trap: ['땅폭탄', '땅폭탄'],
};
/** 그 시대에 부르는 건물 이름. 하는 일과 모습이 함께 바뀐 뒤에 화면이 쓴다. */
export const buildingName = (type: BuildingType, era: Era): string => (era >= 3 ? RENAMED[type]?.[era - 3] : undefined) ?? BUILDINGS[type].name;
