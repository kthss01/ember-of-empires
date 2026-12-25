import { BUILDINGS } from './config';
import { civName } from './combat';
import { refit } from './era';
import { payCost, scaleCost } from './goods';
import { JOY } from './stats';
import { WONDER_IDS } from './techs';
import type { Building, BuildingType, Civ, GameState, WonderId } from './types';
import { pushEvent } from './util';

// 불가사의: 세상에 하나뿐이라 먼저 다 지은 문명이 갖는다. 덤은 stats.ts, territory.ts, craft.ts처럼 그 값을 세는 곳에서 powerOf로 읽는다.

/** 다 지은 순간 받는 문화와 그 뒤 1분마다 쌓이는 문화 */
export const WONDERS: Record<WonderId, { done: number; rate: number }> = {
  lighthouse: { done: 50, rate: 4 }, garden: { done: 50, rate: 4 }, archive: { done: 80, rate: 6 }, greatgate: { done: 80, rate: 6 },
  glasshall: { done: 120, rate: 8 }, irontower: { done: 120, rate: 8 }, skyear: { done: 160, rate: 10 }, shellhouse: { done: 160, rate: 10 },
};
/** 남이 먼저 지었을 때: 돌려받는 자재의 비율과, 다 지었을 때를 1로 본 지식과 문화. 무너졌을 때: 잃는 문화의 비율과 무너뜨린 쪽이 얻는 문화 */
export const RIVALRY = { refund: 0.75, knowledge: 80, culture: 40, fall: 0.5, raze: 30 };

export const isWonder = (t: BuildingType): t is WonderId => (WONDER_IDS as BuildingType[]).includes(t);
/** 승리가 걸린 큰 건축. 공방전 동안 허물 수 없고, 허물어도 자재를 돌려받지 않는다. */
export const isBig = (t: BuildingType): boolean => t === 'wonder' || t === 'observatory' || t === 'launchpad' || isWonder(t);
/** 이 불가사의를 가진 문명의 번호. 아직 아무도 다 짓지 못했으면 null */
export const holderOf = (state: GameState, type: WonderId): number | null => state.buildings.find(b => b.type === type && b.progress >= 1)?.civId ?? null;
/** 불가사의를 지금 지을 수 없는 이유 */
export function wonderLock(state: GameState, civId: number, type: BuildingType): string | null {
  if (!isWonder(type)) return null;
  const holder = holderOf(state, type);
  if (holder !== null) return holder === civId ? '이미 우리가 가진 불가사의입니다' : `${civName(state, holder)}이(가) 먼저 지었습니다`;
  const busy = state.buildings.find(b => b.civId === civId && b.type !== type && b.progress < 1 && isWonder(b.type));
  return busy ? `불가사의는 한 번에 하나만 짓습니다. 지금은 ${BUILDINGS[busy.type].name}을(를) 짓고 있습니다` : null;
}

/** 큰 건축을 다 지은 순간. 불가사의면 남들의 터를 정리한다. */
export function bigDone(state: GameState, b: Building): void {
  if (!isBig(b.type) || b.type === 'observatory') return;
  const civ = state.civs[b.civId], name = civName(state, civ.id), spec = BUILDINGS[b.type];
  if (b.type === 'launchpad') { pushEvent(state, `${name}, 발사대를 완성했습니다. 우주선을 쏘아 올리면 이깁니다`, null, b.pos, 'launch', civ.id, { step: 'done' }); return; }
  civ.joy = state.time + JOY.seconds;
  for (const u of state.units) if (u.civId === civ.id && u.activity !== 'down') u.hp = u.maxHp;
  pushEvent(state, isWonder(b.type) ? `${name}, 불가사의 '${spec.name}' 완성. ${spec.desc}` : `${name}, 걸작 ${spec.name}을(를) 완성했습니다. 온누리 잔치를 열 곳입니다`, null, b.pos, 'wonder', civ.id, { building: b.type, step: 'done' });
  if (!isWonder(b.type)) return;
  civ.culture += WONDERS[b.type].done;
  if (b.type === 'greatgate') refit(state, civ.id);
  const lost = state.buildings.filter(x => x.type === b.type && x !== b);
  for (const x of lost) {
    const loser = state.civs[x.civId], know = Math.round(RIVALRY.knowledge * x.progress), culture = Math.round(RIVALRY.culture * x.progress);
    payCost(loser.stock, scaleCost(x.delivered, RIVALRY.refund, Math.floor), -1); loser.knowledge += know; loser.culture += culture;
    pushEvent(state, `${name}이(가) ${spec.name}을(를) 먼저 지었습니다. 자재 ${Math.round(RIVALRY.refund * 100)}%${know ? `와 지식 ${know}, 문화 ${culture}` : ''}을(를) 얻고 터를 정리합니다`, loser.id, x.pos, 'wonder', civ.id, { building: b.type, step: 'lost' });
  }
  if (lost.length) state.buildings = state.buildings.filter(x => !lost.includes(x));
}
/** 큰 건축이 무너지거나 헐린 순간. 덤과 완공 때 받은 문화의 절반이 사라지고, 불가사의는 다시 누구나 지을 수 있다. */
export function bigFell(state: GameState, b: Building, by: Civ | null, razed = false): void {
  if (!isWonder(b.type) || b.progress < 1) return;
  const civ = state.civs[b.civId], spec = BUILDINGS[b.type];
  civ.culture = Math.max(0, civ.culture - WONDERS[b.type].done * RIVALRY.fall);
  if (by) by.culture += RIVALRY.raze;
  pushEvent(state, `${civName(state, civ.id)}의 불가사의 '${spec.name}'이(가) ${razed ? '헐렸습니다' : '무너졌습니다'}. 이제 누구나 다시 지을 수 있습니다`, null, b.pos, 'wonder', by?.id ?? civ.id, { building: b.type, step: 'fallen' });
  if (b.type === 'greatgate') refit(state, civ.id);
}
/** 터를 닦고 절반을 넘긴 소식 (1초에 한 번) */
export function stepBig(state: GameState): void {
  for (const b of state.buildings) {
    if (b.progress >= 1 || b.progress <= 0 || !isBig(b.type) || b.type === 'observatory') continue;
    const civ = state.civs[b.civId], name = civName(state, civ.id), what = BUILDINGS[b.type].name, pad = b.type === 'launchpad';
    const once = (key: string, text: string, step: 'start' | 'half') => { if (civ.told.includes(key)) return; civ.told.push(key); pushEvent(state, text, null, b.pos, pad ? 'launch' : 'wonder', civ.id, { building: b.type, step }); };
    once(`터 ${b.id}`, `${name}, ${isWonder(b.type) ? '불가사의 ' : ''}'${what}' 터를 닦기 시작했습니다`, 'start');
    if (b.progress >= 0.5 && !pad) once(`반 ${b.id}`, `${name}의 '${what}'이(가) 절반을 넘었습니다`, 'half');
  }
}
/** 가진 불가사의가 1분마다 쌓는 문화 */
export const wonderRate = (state: GameState, civId: number): number => state.buildings.reduce((n, b) => n + (b.civId === civId && b.progress >= 1 && isWonder(b.type) ? WONDERS[b.type].rate : 0), 0);
