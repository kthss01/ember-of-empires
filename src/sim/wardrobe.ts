import { stationNear } from './craft';
import { ERA_NAMES, JOBS } from './config';
import { payCost } from './goods';
import { ITEMS } from './items';
import { level } from './stats';
import { canAfford } from './territory';
import type { Cost, Era, GameState, Job, LookId, LookPart, Slot, Unit } from './types';
import { pushEvent } from './util';

// 의상. 겉모습만 바꾸고 능력은 건드리지 않는다. 무기는 늘 실제로 든 것이 보인다.
// 모습(render의 Look)이 준비된 것만 적는다. 새 모습이 생기면 여기에 한 줄을 더한다.

export interface LookSpec {
  part: LookPart; name: string; how: string;
  /** 겉모습에 덮어쓰는 값. 단계 0은 그 장비를 그리지 않는다. */
  show: { era?: 0 | 1 | 2; job?: Job; body?: number; head?: number; cloak?: number; dye?: string };
  /** 얻는 길: 연 시대, 숙련 3단계가 된 직업, 걸쳐 본 장비의 단계, 처음부터, 물들이는 값 */
  era?: Era; job?: Job; worn?: [Slot, number]; cost?: Cost;
}
const DYE: Cost = { cloth: 2, herb: 4 };
const JOB_IDS = Object.keys(JOBS) as Job[];
const TIERS = [1, 2, 3] as const;
export const LOOKS: Record<LookId, LookSpec> = {
  ...Object.fromEntries(([0, 1, 2] as const).map(e => [`era${e}`, { part: 'body', name: `${ERA_NAMES[e]} 시대 옷`, how: e ? `'${ERA_NAMES[e]}' 시대를 열면` : '처음부터', era: e, show: { era: e, body: 0 } }])),
  ...Object.fromEntries(JOB_IDS.map(j => [`job-${j}`, { part: 'body', name: `${JOBS[j].name} 옷`, how: `${JOBS[j].name} 숙련 3단계가 되면`, job: j, show: { job: j, body: 0 } }])),
  ...Object.fromEntries(TIERS.map(t => [`body${t}`, { part: 'body', name: `${ITEMS[`body${t}`].name} 차림`, how: `${ITEMS[`body${t}`].name}을(를) 입어 보면`, worn: ['body', t], show: { body: t } }])),
  head0: { part: 'head', name: '맨머리', how: '처음부터', show: { head: 0 } },
  ...Object.fromEntries(TIERS.map(t => [`head${t}`, { part: 'head', name: ITEMS[`head${t}`].name, how: `${ITEMS[`head${t}`].name}을(를) 써 보면`, worn: ['head', t], show: { head: t } }])),
  back0: { part: 'back', name: '빈 등', how: '처음부터', show: { cloak: 0 } },
  ...Object.fromEntries(TIERS.map(t => [`back${t}`, { part: 'back', name: ITEMS[`cloak${t}`].name, how: `${ITEMS[`cloak${t}`].name}을(를) 걸쳐 보면`, worn: ['cloak', t], show: { cloak: t } }])),
  ...Object.fromEntries(([
    ['moss', '이끼', '#5f7044'], ['clay', '구운 흙', '#a5603f'], ['ash', '재', '#77736f'], ['night', '밤하늘', '#33415f'],
    ['plum', '자두', '#6d4059'], ['sand', '흰 모래', '#d6c8a6'], ['mud', '진흙', '#6a5240'], ['straw', '마른 풀', '#b59a55'],
  ] as const).map(([id, name, dye]) => [`dye-${id}`, { part: 'dye', name: `${name} 물감`, how: '벼림터에서 천과 약초로 물들이면', cost: DYE, show: { dye } }])),
} as Record<LookId, LookSpec>;
export const LOOK_IDS = Object.keys(LOOKS);
export const LOOK_PARTS: Record<LookPart, string> = { body: '옷차림', head: '머리', back: '등', dye: '물들이기' };

const free = (s: LookSpec): boolean => s.show.head === 0 || s.show.cloak === 0 || s.era === 0;
export const hasLook = (u: Unit, id: LookId): boolean => !!LOOKS[id] && (free(LOOKS[id]) || !!u.looks?.includes(id));
/** 고른 의상이 겉모습에 덮어쓰는 값. 화면이 lookOf에서 읽는다. */
export function shown(u: Unit): LookSpec['show'] {
  const out: LookSpec['show'] = {};
  for (const p of Object.keys(LOOK_PARTS) as LookPart[]) { const id = u.wear?.[p]; if (id && LOOKS[id]) Object.assign(out, LOOKS[id].show); }
  return out;
}
/** 새로 얻은 의상을 옷장에 넣는다. 1초에 한 번 */
export function grantLooks(state: GameState, u: Unit): void {
  if (u.bot) return;
  const civ = state.civs[u.civId];
  for (const id of LOOK_IDS) {
    const s = LOOKS[id];
    if (s.cost || hasLook(u, id)) continue;
    const g = s.worn && u.gear[s.worn[0]];
    if (!(s.era !== undefined ? civ.era >= s.era : s.job ? level(u, s.job) >= 3 : g && Math.min(3, ITEMS[g.item].tier) === s.worn![1])) continue; // 4, 5단계는 아직 3단계의 모습으로 보인다(render의 tierOf).
    (u.looks ??= []).push(id);
    if (s.job) pushEvent(state, `옷장에 새 옷이 들어왔습니다: ${s.name}`, u.civId, u.pos, 'reward');
  }
}
export function dyeProblem(state: GameState, u: Unit, id: LookId): string | null {
  const cost = LOOKS[id]?.cost;
  if (!cost || hasLook(u, id)) return null;
  if (!stationNear(state, u, 'workshop')) return '벼림터 가까이에서 물들일 수 있습니다';
  return canAfford(state.civs[u.civId].stock, cost) ? null : '재료가 모자랍니다';
}
/** 의상을 고른다. null이면 입은 장비가 그대로 보인다. 아직 없는 물감은 벼림터에서 재료를 내고 만든다. */
export function wardrobeCommand(state: GameState, u: Unit, part: LookPart, id: LookId | null): string | null {
  if (!LOOK_PARTS[part]) return '없는 자리입니다';
  if (id === null) { if (u.wear) delete u.wear[part]; return null; }
  const s = LOOKS[id];
  if (!s || s.part !== part) return '없는 의상입니다';
  if (!hasLook(u, id)) {
    if (!s.cost) return `아직 없는 의상입니다. ${s.how} 얻습니다`;
    const problem = dyeProblem(state, u, id);
    if (problem) return problem;
    payCost(state.civs[u.civId].stock, s.cost); (u.looks ??= []).push(id);
  }
  (u.wear ??= {})[part] = id;
  return null;
}
