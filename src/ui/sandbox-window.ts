import './sandbox.css';
import { CARD_IDS } from '../sim/card-list';
import { dayPart } from '../sim/clock';
import { BUILDINGS, ERA_NAMES, FACTIONS, JOBS, MASTERY } from '../sim/config';
import { GRADES, ITEM_IDS, ITEMS, VEHICLES } from '../sim/items';
import { atWar } from '../sim/law';
import { RIDE_IDS } from '../sim/sandbox';
import { TEST_BUILDINGS, topLevel } from '../sim/sandbox-build';
import { guestCount, GUESTS } from '../sim/sandbox-folk';
import { gap } from '../sim/shape';
import { level } from '../sim/stats';
import { TECH_IDS } from '../sim/techs';
import type { BuildingType, Era, FactionId, GameState, Grade, Job, TestAct, Tier, Unit } from '../sim/types';
import type { Tools } from './cards-window';
import { ERA_LIST } from './flow';
import { buildingIcon, itemIcon, jobIcon, uiIcon, unitIcon, vehicleIcon } from './icons';

/** 시험 창의 갈래. 창 틀은 windows.ts가 그린다. */
export const TEST_TABS = [{ id: 'world', name: '시대와 판' }, { id: 'body', name: '몸과 장비' }, { id: 'ride', name: '탈것' }, { id: 'build', name: '건물' }, { id: 'folk', name: '상대' }];
export type TestPage = 'world' | 'body' | 'ride' | 'build' | 'folk';
/** 시험으로 세우는 건물의 주인과 짓는 모습 */
export interface Trial { foe: boolean; slow: boolean }
export interface TestHook { close(): void; /** 처음 상태로 새로 시작한다. */ reset(): void; /** 세울 건물을 골랐다. 자리는 땅에서 고른다. */ pick(type: BuildingType, trial: Trial): void }
type Send = (test: TestAct) => boolean;

/** 시간의 빠르기 */
const SPEEDS: [number, string][] = [[0, '멈춤'], [0.25, '느리게'], [1, '보통'], [3, '3배'], [10, '10배']];
/** 하루의 때: 옮겨 갈 자리와, 그때로 치는 끝 (clock.ts의 dayPart) */
const HOURS: { name: string; at: number; upto: number }[] = [{ name: '아침', at: 0.03, upto: 0.2 }, { name: '한낮', at: 0.32, upto: 0.6 }, { name: '해 질 녘', at: 0.65, upto: 0.7 }, { name: '한밤', at: 0.8, upto: 0.96 }];
const LEVELS = [1, 8, 16, 30], COUNTS = [1, 3, 5, 10];
const JOB_IDS = Object.keys(JOBS) as Job[];
/** 시험 창에서 고칠 수 있는 건물의 거리 */
const NEAR = 22;

const row = (name: string, html: string): string => `<b>${name}</b><div>${html}</div>`;
const dim = (text: string): string => `<span class="dim">${text}</span>`;

/** 시험 모드의 창. 누르면 모두 규칙의 시험 명령(sandbox.ts)으로 나간다. 여기에는 다음에 누를 때 쓸 고른 값만 둔다. */
export class SandboxView {
  private grade: Grade = 0;
  private tier: Tier | null = null;
  private trial: Trial = { foe: false, slow: false };
  private folk: { count: number; era: Era | null; mine: boolean } = { count: 1, era: null, mine: false };

  constructor(private hook: TestHook) {}

  render(s: GameState, u: Unit, t: Tools, page: TestPage): string {
    const send: Send = test => t.send({ type: 'test', unitId: u.id, test });
    switch (page) {
      case 'body': return this.body(s, u, t, send);
      case 'ride': return this.rides(s, u, t, send);
      case 'build': return this.build(s, u, t, send);
      case 'folk': return this.guests(s, u, t, send);
      default: return this.world(s, u, t, send);
    }
  }
  /** 하나를 고르는 단추 줄 */
  private pick<T>(t: Tools, list: readonly (readonly [T, string])[], now: T, set: (v: T) => void): string { return list.map(([v, name]) => t.btn(name, () => { set(v); t.tick(); }, { on: v === now })).join(''); }
  private flip(t: Tools, on: boolean, run: (on: boolean) => void): string { return t.btn('켜기', () => run(true), { on }) + t.btn('끄기', () => run(false), { on: !on }); }

  private world(s: GameState, u: Unit, t: Tools, send: Send): string {
    const box = s.sandbox!, me = s.civs[u.civId], foe = s.civs.find(c => !c.wild && c.id !== me.id)!, now = dayPart(s.time), hour = HOURS.find(h => now < h.upto) ?? HOURS[0];
    return `<div class="opts">
      ${row('우리 시대', ERA_LIST.map((e, i) => t.btn(ERA_NAMES[e], () => send({ act: 'era', era: e }), { on: me.era === e, n: i + 1 })).join(''))}
      ${row('상대 시대', ERA_LIST.map(e => t.btn(ERA_NAMES[e], () => send({ act: 'era', era: e, foe: true }), { on: foe.era === e })).join(''))}
      ${row('우리 문명', (Object.keys(FACTIONS) as FactionId[]).map(f => t.btn(`<i class="chip" style="background:${FACTIONS[f].color}"></i>${FACTIONS[f].name}`, () => send({ act: 'civ', faction: f }), { on: me.factionId === f })).join(''))}
      ${row('기술', `${t.btn('모두 배우기', () => send({ act: 'techs', all: true }))}${t.btn('모두 잊기', () => send({ act: 'techs', all: false }))}${dim(`${me.techs.length}/${TECH_IDS.length} 배움`)}`)}
      ${row('자재와 지식', `${t.btn('가득 채우기', () => send({ act: 'fill' }))}${dim('저절로 채우기')}${this.flip(t, box.endless, on => send({ act: 'set', endless: on }))}`)}
      ${row('다치지 않기', `${this.flip(t, box.safe, on => send({ act: 'set', safe: on }))}${dim('배고픔과 추위도 막아 줍니다')}`)}
      ${row('공방전', `${this.flip(t, atWar(s), on => send({ act: 'set', war: on }))}${dim('켜야 상대의 땅에서 싸우고 건물을 부술 수 있습니다')}`)}
      ${row('하루의 때', HOURS.map(h => t.btn(h.name, () => send({ act: 'sky', part: h.at }), { on: h === hour })).join(''))}
      ${row('시간 빠르기', SPEEDS.map(([n, name]) => t.btn(name, () => send({ act: 'set', speed: n }), { on: box.speed === n })).join(''))}
    </div><p class="dim">시대를 바꾸면 그 시대까지의 기술을 배우고, 그 시대의 옷과 무기로 갈아입습니다.</p>
    <div class="t-acts">${t.btn('처음 상태로 되돌리기', () => this.hook.reset())}</div>`;
  }

  private body(s: GameState, u: Unit, t: Tools, send: Send): string {
    const tier = this.tier ?? ((s.civs[u.civId].era + 1) as Tier), rank = level(u), own = CARD_IDS.filter(id => u.cards?.own[id]).length;
    const list = ITEM_IDS.filter(i => ITEMS[i].tier === tier);
    return `<div class="opts">
      ${row('직업', JOB_IDS.map(j => t.btn(`${jobIcon(j)}${JOBS[j].name}`, () => send({ act: 'job', job: j }), { on: u.job === j })).join(''))}
      ${row('직업 단계', MASTERY.map((_, i) => t.btn(`${i + 1}단계`, () => send({ act: 'job', job: u.job, rank: i + 1 }), { on: rank === i + 1 })).join(''))}
      ${row('캐릭터 레벨', LEVELS.map(n => t.btn(String(n), () => send({ act: 'heroLevel', level: n }), { on: u.cards?.level === n })).join('') + (LEVELS.includes(u.cards?.level ?? 1) ? '' : dim(`지금 ${u.cards?.level}`)))}
      ${row('카드', `${t.btn('모두 갖기', () => send({ act: 'cards', all: true }))}${t.btn('모두 비우기', () => send({ act: 'cards', all: false }))}${dim(`${own}/${CARD_IDS.length}장. 꽂는 것은 <kbd>K</kbd> 카드 창에서 합니다`)}`)}
      ${row('먹고 던지는 것', `${t.btn('물약, 요리, 탄약, 수류탄 채우기', () => send({ act: 'supply' }))}${t.btn('가방 비우기', () => send({ act: 'emptyBag' }), { off: !u.bag.length })}`)}
      ${row('장비 시대', this.pick(t, ERA_LIST.map(e => [(e + 1) as Tier, ERA_NAMES[e]] as const), tier, v => { this.tier = v; }))}
      ${row('장비 등급', this.pick(t, ([0, 1, 2, 3] as Grade[]).map(g => [g, GRADES[g].name] as const), this.grade, v => { this.grade = v; }))}
    </div><div class="picks">${list.map(i => t.btn(`${itemIcon(i)}<span>${ITEMS[i].name}</span>`, () => send({ act: 'gear', item: i, grade: this.grade, plus: 0 }), { on: Object.values(u.gear).some(g => g?.item === i && g.grade === this.grade) })).join('')}</div>
    <p class="dim">누르면 바로 걸칩니다. 걸치던 것은 가방에 들어가고, 가방이 차면 버립니다.</p>`;
  }

  private rides(s: GameState, u: Unit, t: Tools, send: Send): string {
    const own = s.vehicles.filter(v => v.civId === u.civId);
    return `<p class="dim">바로 타면 창이 닫힙니다. 내리고 타는 키는 <kbd>R</kbd>입니다. 시대와 상관없이 모두 탈 수 있습니다.</p><div class="rides">${RIDE_IDS.map((v, i) => {
      const spec = VEHICLES[v], n = own.filter(x => x.type === v).length;
      return `<div class="ride"><div>${vehicleIcon(v)}<b>${spec.name}</b><small>빠르기 ${spec.speed}${spec.damage ? `, 피해 ${spec.damage}` : ''}${n ? `, 놓인 것 ${n}` : ''}</small></div><small>${spec.desc}</small><div>${t.btn('바로 타기', () => { if (send({ act: 'ride', vehicle: v, sit: true })) this.hook.close(); }, { n: i + 1 })}${t.btn('앞에 꺼내기', () => send({ act: 'ride', vehicle: v, sit: false }))}</div></div>`;
    }).join('')}</div><div class="t-acts">${t.btn('모두 고치기', () => send({ act: 'mendRides' }))}${t.btn('빈 탈것 모두 치우기', () => send({ act: 'clearRides' }))}</div>`;
  }

  private build(s: GameState, u: Unit, t: Tools, send: Send): string {
    const { foe, slow } = this.trial, b = s.buildings.filter(x => gap(x, u.pos) < NEAR).sort((x, y) => gap(x, u.pos) - gap(y, u.pos))[0];
    const near = b ? `<b>${BUILDINGS[b.type].name}</b>${dim(`${b.civId === u.civId ? '우리' : '상대'}, 체력 ${Math.round(b.hp)}/${Math.round(b.maxHp)}`)}${b.progress < 1 ? dim(`짓는 중 ${Math.floor(b.progress * 100)}%`) : topLevel(b.type) > 1 ? Array.from({ length: topLevel(b.type) }, (_, i) => t.btn(`${i + 1}단계`, () => send({ act: 'level', buildingId: b.id, level: i + 1, slow }), { on: b.level === i + 1 })).join('') : ''}${b.progress < 1 ? '' : t.btn('고치기', () => send({ act: 'mend', buildingId: b.id }))}${b.type === 'hall' ? '' : t.btn('지우기', () => send({ act: 'raze', buildingId: b.id }))}` : dim('둘레에 건물이 없습니다');
    return `<div class="opts">
      ${row('누구의 건물', this.pick(t, [[false, '우리'], [true, '상대']], foe, v => { this.trial = { ...this.trial, foe: v }; }))}
      ${row('짓는 모습', this.pick(t, [[false, '바로 세우기'], [true, '천천히 짓기']], slow, v => { this.trial = { ...this.trial, slow: v }; }))}
      ${row('가까운 건물', near)}
    </div><div class="picks">${TEST_BUILDINGS.map(x => t.btn(`${buildingIcon(x)}<span>${BUILDINGS[x].name}</span>`, () => this.hook.pick(x, { ...this.trial }))).join('')}</div>
    <p class="dim">건물을 고르면 창이 닫힙니다. 땅을 가리켜 누르면 재료 없이 섭니다.</p>
    <div class="t-acts">${t.btn('우리 건물 모두 지우기', () => send({ act: 'razeAll', foe: false }))}${t.btn('상대 건물 모두 지우기', () => send({ act: 'razeAll', foe: true }))}</div>`;
  }

  private guests(s: GameState, u: Unit, t: Tools, send: Send): string {
    const { count, mine } = this.folk, era = this.folk.era ?? s.civs[u.civId].era;
    return `<div class="opts">
      ${row('한 번에', this.pick(t, COUNTS.map(n => [n, `${n}명`] as const), count, v => { this.folk.count = v; }))}
      ${row('시대', this.pick(t, ERA_LIST.map(e => [e, ERA_NAMES[e]] as const), era, v => { this.folk.era = v; }))}
      ${row('누구 편', this.pick(t, [[false, '상대 편'], [true, '우리 편']], mine, v => { this.folk.mine = v; }))}
    </div><div class="rides t-folk">${GUESTS.map(g => {
      const n = guestCount(s, g.id), icon = g.id === 'dummy' ? uiIcon('shield') : g.id === 'fighter' ? uiIcon('attack') : unitIcon(g.id);
      return `<div class="ride"><div>${icon}<b>${g.name}</b><small>${n ? `지금 ${n}명` : '없음'}</small></div><small>${g.desc}</small><div>${t.btn('부르기', () => send({ act: 'spawn', who: g.id, count, era, mine }))}${t.btn('보내기', () => send({ act: 'sweep', who: g.id }), { off: !n })}</div></div>`;
    }).join('')}</div><p class="dim">보고 있는 쪽 앞에 나타납니다. 용병과 주민은 그 편의 시대를 따르고, 야만인은 누구 편도 아닙니다.</p>
    <div class="t-acts">${t.btn('모두 보내기', () => send({ act: 'sweep' }))}</div>`;
  }
}
