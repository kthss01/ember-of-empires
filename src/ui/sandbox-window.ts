import './sandbox.css';
import { ERA_NAMES, FACTIONS } from '../sim/config';
import { VEHICLES } from '../sim/items';
import { atWar } from '../sim/law';
import { RIDE_IDS } from '../sim/sandbox';
import { TECH_IDS } from '../sim/techs';
import type { FactionId, GameState, TestAct, Unit } from '../sim/types';
import type { Tools } from './cards-window';
import { ERA_LIST } from './flow';
import { vehicleIcon } from './icons';

/** 시험 창의 갈래. 창 틀은 windows.ts가 그린다. */
export const TEST_TABS = [{ id: 'world', name: '시대와 판' }, { id: 'ride', name: '탈것' }];
export type TestPage = 'world' | 'ride';
export interface TestHook { close(): void; /** 처음 상태로 새로 시작한다. */ reset(): void }
/** 시간의 빠르기 */
const SPEEDS: [number, string][] = [[0, '멈춤'], [0.25, '느리게'], [1, '보통'], [3, '3배'], [10, '10배']];

/** 시험 모드의 창. 누르면 모두 규칙의 시험 명령(sandbox.ts)으로 나간다. */
export class SandboxView {
  constructor(private hook: TestHook) {}

  render(s: GameState, u: Unit, t: Tools, page: TestPage): string {
    const send = (test: TestAct): boolean => t.send({ type: 'test', unitId: u.id, test });
    return page === 'ride' ? this.rides(s, u, t, send) : this.world(s, u, t, send);
  }

  private world(s: GameState, u: Unit, t: Tools, send: (a: TestAct) => boolean): string {
    const box = s.sandbox!, me = s.civs[u.civId], foe = s.civs.find(c => !c.wild && c.id !== me.id)!, row = (name: string, html: string) => `<b>${name}</b><div>${html}</div>`;
    const flip = (on: boolean, run: (on: boolean) => void) => t.btn('켜기', () => run(true), { on }) + t.btn('끄기', () => run(false), { on: !on });
    return `<div class="opts">
      ${row('우리 시대', ERA_LIST.map((e, i) => t.btn(ERA_NAMES[e], () => send({ act: 'era', era: e }), { on: me.era === e, n: i + 1 })).join(''))}
      ${row('상대 시대', ERA_LIST.map(e => t.btn(ERA_NAMES[e], () => send({ act: 'era', era: e, foe: true }), { on: foe.era === e })).join(''))}
      ${row('우리 문명', (Object.keys(FACTIONS) as FactionId[]).map(f => t.btn(`<i class="chip" style="background:${FACTIONS[f].color}"></i>${FACTIONS[f].name}`, () => send({ act: 'civ', faction: f }), { on: me.factionId === f })).join(''))}
      ${row('기술', `${t.btn('모두 배우기', () => send({ act: 'techs', all: true }))}${t.btn('모두 잊기', () => send({ act: 'techs', all: false }))}<span class="dim">${me.techs.length}/${TECH_IDS.length} 배움</span>`)}
      ${row('자재와 지식', `${t.btn('가득 채우기', () => send({ act: 'fill' }))}<span class="dim">저절로 채우기</span>${flip(box.endless, on => send({ act: 'set', endless: on }))}`)}
      ${row('다치지 않기', `${flip(box.safe, on => send({ act: 'set', safe: on }))}<span class="dim">배고픔과 추위도 막아 줍니다</span>`)}
      ${row('공방전', `${flip(atWar(s), on => send({ act: 'set', war: on }))}<span class="dim">켜야 상대 건물이 부서집니다</span>`)}
      ${row('시간 빠르기', SPEEDS.map(([n, name]) => t.btn(name, () => send({ act: 'set', speed: n }), { on: box.speed === n })).join(''))}
    </div><p class="dim">시대를 바꾸면 그 시대까지의 기술을 배우고, 그 시대의 옷과 무기로 갈아입습니다.</p>
    <div class="acts">${t.btn('처음 상태로 되돌리기', () => this.hook.reset())}</div>`;
  }

  private rides(s: GameState, u: Unit, t: Tools, send: (a: TestAct) => boolean): string {
    const own = s.vehicles.filter(v => v.civId === u.civId);
    return `<p class="dim">바로 타면 창이 닫힙니다. 내리고 타는 키는 <kbd>R</kbd>입니다. 시대와 상관없이 모두 탈 수 있습니다.</p><div class="rides">${RIDE_IDS.map((v, i) => {
      const spec = VEHICLES[v], n = own.filter(x => x.type === v).length;
      return `<div class="ride"><div>${vehicleIcon(v)}<b>${spec.name}</b><small>빠르기 ${spec.speed}${spec.damage ? `, 피해 ${spec.damage}` : ''}${n ? `, 놓인 것 ${n}` : ''}</small></div><small>${spec.desc}</small><div>${t.btn('바로 타기', () => { if (send({ act: 'ride', vehicle: v, sit: true })) this.hook.close(); }, { n: i + 1 })}${t.btn('앞에 꺼내기', () => send({ act: 'ride', vehicle: v, sit: false }))}</div></div>`;
    }).join('')}</div><div class="acts">${t.btn('모두 고치기', () => send({ act: 'mendRides' }))}${t.btn('빈 탈것 모두 치우기', () => send({ act: 'clearRides' }))}</div>`;
  }
}
