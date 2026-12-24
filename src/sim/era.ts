import { BUILDINGS, ERAS, ERA_NAMES, LAND, UPGRADE } from './config';
import { traitOf } from './civs';
import { civName } from './combat';
import { knows, TECHS, techCost, techsOf } from './techs';
import { powerOf } from './stats';
import { canAfford, tileShare } from './territory';
import type { Building, BuildingType, Civ, Command, Era, GameState } from './types';
import { costEntries } from './goods';
import { pushEvent } from './util';

/** 이 건물이 가질 체력. 올려 지은 단계와 마무리 솜씨가 더해진다. */
export const hpFor = (b: Building, era: Era): number => buildingHp(b.type, era, b.level) * (1 + b.fine * UPGRADE.fine) * (1 - (b.scar ?? 0));
export const buildingHp = (type: BuildingType, era: Era, level = 1): number => BUILDINGS[type].hp * ERAS[era].buildingHp * (1 + (level - 1) * UPGRADE.hp);

/** 아무것도 없을 때와 배움터 하나마다 1초에 쌓이는 지식 */
export const STUDY = { base: 0.42, academy: 0.4, /** 새 시대를 열 때 한 번에 얻는 지식 */ dawn: 90 };
/** 1초에 쌓이는 지식. 땅, 배움터, 정책, 기술이 더해진다. 뒤처진 문명은 조금 더 빨리 배운다. */
export function studyRate(state: GameState, civ: Civ): number {
  const lead = Math.max(...state.civs.filter(c => !c.wild).map(c => c.era));
  return (STUDY.base + powerOf(state, civ.id, 'academy') * STUDY.academy) * (1 + LAND.study * tileShare(state, civ.id) + (civ.policy === 'study' ? 0.25 : 0) + (knows(civ, 'writing') ? 0.25 : 0) + (lead - civ.era) * 0.3);
}
/** 다음 시대를 열 수 없는 이유 */
export function eraProblem(_state: GameState, civ: Civ): string | null {
  if (civ.era === 2) return '마지막 시대입니다';
  const spec = ERAS[civ.era], left = spec.techs - techsOf(civ, civ.era);
  if (left > 0) return `이 시대의 기술을 ${left}개 더 배워야 합니다`;
  return canAfford(civ.stock, spec.cost) ? null : '자재가 부족합니다';
}
/** 지식과 깨달음 (1초에 한 번) */
export function stepKnowledge(state: GameState): void {
  for (const c of state.civs) if (!c.wild) {
    c.knowledge += studyRate(state, c);
    c.research = c.era === 2 ? 1 : Math.min(1, techsOf(c, c.era) / ERAS[c.era].techs);
    for (const [id, t] of Object.entries(TECHS) as [keyof typeof TECHS, (typeof TECHS)[keyof typeof TECHS]][]) if (t.era <= c.era && !c.insights.includes(id) && !c.techs.includes(id) && t.met(state, c)) {
      c.insights.push(id); c.knowledge += traitOf(c).records?.knowledge ?? 0;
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
    if (c.knowledge < techCost(c, cmd.tech)) return '지식이 모자랍니다';
    c.knowledge -= techCost(c, cmd.tech); c.techs.push(cmd.tech);
    pushEvent(state, `'${t.name}'을(를) 배웠습니다`, c.id, undefined, 'tech');
    return null;
  }
  const problem = eraProblem(state, c);
  if (problem) return problem;
  for (const [g, n] of costEntries(ERAS[c.era].cost)) c.stock[g] -= n;
  c.era = (c.era + 1) as Era; c.research = 0; c.knowledge += STUDY.dawn;
  for (const b of state.buildings) if (b.civId === c.id) { const max = hpFor(b, c.era); b.hp *= max / b.maxHp; b.maxHp = max; }
  pushEvent(state, `${civName(state, c.id)}, '${ERA_NAMES[c.era]}' 시대를 열었습니다`, null, undefined, 'era', c.id);
  return null;
}
