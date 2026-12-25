import './tech.css';
import { insightOff } from '../sim/civs';
import { BUILDINGS, ERA_IDS, ERA_NAMES, ERAS } from '../sim/config';
import { eraCost, eraProblem } from '../sim/era';
import { costEntries, GOOD_NAMES, NODES, RECIPES } from '../sim/goods';
import { BOMBS, ITEMS, NPCS, VEHICLES } from '../sim/items';
import { knows, NEEDS, SPREAD, techCost, TECH_IDS, TECHS, techsOf } from '../sim/techs';
import type { BuildingType, Civ, Era, GameState, Good, ItemId, ResourceKind, TechId, VehicleType } from '../sim/types';
import type { Tools } from './cards-window';
import { clock } from './dom';
import { opens } from './era-card';
import { waitFor } from './era-coach';
import { nextEra } from './flow';
import { buildingIcon, goodIcon, itemIcon, techIcon, uiIcon, unitIcon, vehicleIcon } from './icons';

export interface Unlock { icon: string; name: string }
/** 이 기술을 배우면 새로 짓고, 캐고, 만들 수 있는 것. 규칙의 표에서 바로 읽는다. */
export function unlocks(t: TechId): Unlock[] {
  const gear = (Object.keys(ITEMS) as ItemId[]).filter(i => ITEMS[i].tech === t), few = gear.length <= 2 ? gear : [];
  return [
    ...(Object.keys(NEEDS) as BuildingType[]).filter(b => NEEDS[b] === t).map(b => ({ icon: buildingIcon(b), name: BUILDINGS[b].name })),
    ...(Object.keys(NODES) as ResourceKind[]).filter(g => NODES[g].tech === t).map(g => ({ icon: goodIcon(g), name: `${GOOD_NAMES[g]} 캐기` })),
    ...Object.values(RECIPES).filter(r => r.tech === t).map(r => ({ icon: goodIcon(r.good as Good), name: GOOD_NAMES[r.good as Good] })),
    ...(Object.keys(VEHICLES) as VehicleType[]).filter(v => VEHICLES[v].tech === t).map(v => ({ icon: vehicleIcon(v), name: VEHICLES[v].name })),
    ...few.map(i => ({ icon: itemIcon(i), name: ITEMS[i].name })),
    ...(gear.length > 2 ? [{ icon: itemIcon(gear.find(i => ITEMS[i].slot === 'weapon') ?? gear[0]), name: `장비 ${gear.length}가지` }] : []),
    ...(BOMBS.tech === t ? [{ icon: itemIcon('bomb'), name: '수류탄' }] : []),
    ...(t === 'gunpowder' ? [{ icon: unitIcon('musketeer'), name: NPCS.musketeer.name }] : []),
  ];
}
/** 배웠나, 지금 배울 수 있나, 지식이 모자라나, 아직 먼 시대인가 */
export type TechMood = 'done' | 'can' | 'short' | 'later';
export const techMood = (state: GameState, civ: Civ, t: TechId): TechMood => (knows(civ, t) ? 'done' : TECHS[t].era > civ.era ? 'later' : civ.knowledge >= techCost(civ, t, state.civs) ? 'can' : 'short');
const inEra = (e: Era): TechId[] => TECH_IDS.filter(t => TECHS[t].era === e);

/** 기술 창. 위에서 시대를 고르고, 한 번에 한 시대의 기술만 보여 준다. */
export class TechView {
  private seen: Era | null = null;
  reset(): void { this.seen = null; }

  render(state: GameState, civ: Civ, t: Tools): string {
    const shown = this.seen ?? civ.era, can = (e: Era) => inEra(e).filter(x => techMood(state, civ, x) === 'can').length;
    const ages = ERA_IDS.map(e => {
      const n = can(e), mark = e > civ.era ? uiIcon('lock') : e === civ.era ? '<em>지금</em>' : '';
      return t.btn(`<b>${ERA_NAMES[e]}</b>${mark}<small>${techsOf(civ, e)}/${inEra(e).length}</small>${n ? `<i class="tw-n" aria-label="배울 수 있는 기술 ${n}개">${n}</i>` : ''}`, () => { this.seen = e === civ.era ? null : e; t.tick(); }, { cls: `tw-age${e === civ.era ? ' tw-now' : ''}`, on: e === shown });
    }).join('');
    const ahead = shown > civ.era ? `<p class="tw-ahead">${uiIcon('lock')}'${ERA_NAMES[shown]}' 시대를 연 뒤에 배울 수 있습니다</p>` : '';
    return `<nav class="tw-ages" aria-label="시대">${ages}</nav>${ahead}<div class="tw-list">${inEra(shown).map((x, i) => this.tile(state, civ, x, i, t)).join('')}</div>${this.gate(state, civ, t)}`;
  }

  private tile(state: GameState, civ: Civ, id: TechId, i: number, t: Tools): string {
    const s = TECHS[id], mood = techMood(state, civ, id), price = techCost(civ, id, state.civs), idea = civ.insights.includes(id), off = Math.round(insightOff(civ) * 100), gets = unlocks(id);
    const known = state.civs.filter(c => c.id !== civ.id && !c.wild && c.techs.includes(id)).length, was = price < s.cost ? `<s>${s.cost}</s>` : '';
    const badge = { done: '<em class="tw-got">배움</em>', can: `<em class="tw-buy"><kbd>${i + 1}</kbd> 배우기 ${was}${price}</em>`, short: `<em class="tw-cost"><small>${clock(waitFor(state, civ, price))} 뒤</small>지식 ${was}${price}</em>`, later: `<em class="tw-cost">${uiIcon('lock')}${was}${price}</em>` }[mood];
    const cheap = mood === 'done' ? '' : `<small class="tw-tip${idea ? ' tw-idea' : ''}">${idea ? `깨달음을 얻어 ${off}% 싸졌습니다` : `깨달음(−${off}%): ${s.hint}`}${known ? `<br>${known}개 문명이 알아 ${Math.round(Math.min(SPREAD.max, known * SPREAD.each) * 100)}% 쌉니다` : ''}</small>`;
    return t.btn(`${techIcon(id)}<span class="tw-head"><b>${s.name}</b>${badge}</span><span class="tw-desc">${s.desc}</span>${gets.length ? `<span class="tw-gets">${gets.map(g => `<span>${g.icon}${g.name}</span>`).join('')}</span>` : ''}${cheap}`,
      () => { if (mood !== 'done') t.send({ type: 'learn', civId: civ.id, tech: id }); }, { cls: `tw-tile tw-${mood}`, n: i + 1 });
  }

  /** 다음 시대를 여는 조건과 열면 생기는 것 */
  private gate(state: GameState, civ: Civ, t: Tools): string {
    const next = nextEra(civ);
    if (next === null) return '<footer class="tw-gate"><p>마지막 시대입니다. <kbd>L</kbd>에서 승리 하나를 골라 마무리하세요.</p></footer>';
    const need = ERAS[civ.era].techs, got = Math.min(need, techsOf(civ, civ.era)), problem = eraProblem(state, civ), name = `'${ERA_NAMES[next]}' 시대`;
    const goods = costEntries(eraCost(state, civ)).map(([g, n]) => { const ok = civ.stock[g] >= n - 1e-6; return `<li class="${ok ? 'tw-ok' : 'tw-lack'}">${goodIcon(g)}<span>${GOOD_NAMES[g]} <b>${Math.min(Math.floor(civ.stock[g]), Math.ceil(n))}</b>/${Math.ceil(n)}</span></li>`; }).join('');
    return `<footer class="tw-gate${problem ? '' : ' tw-ready'}"><div><h3>${name}로 가려면</h3><ul><li class="${got >= need ? 'tw-ok' : 'tw-lack'}">${uiIcon('book')}<span>${ERA_NAMES[civ.era]} 기술 <b>${got}</b>/${need}</span></li>${goods}</ul></div>
      ${t.btn(problem ? `${name} 열기` : `<kbd>Enter</kbd> ${name} 열기`, () => t.send({ type: 'advanceEra', civId: civ.id }), { cls: 'go', off: !!problem, data: problem ? '' : ' data-enter=""' })}
      <p class="tw-opens"><b>열면</b>${opens(next).map(o => `<span>${o.icon}${o.title}${o.title.startsWith('새 기술') ? '' : `: ${o.text}`}</span>`).join('')}</p></footer>`;
  }
}
