import { ERA_NAMES } from '../sim/config';
import type { Era, GameState, ResourceKind, Siege, Unit, Vec2 } from '../sim/types';
import { dist } from '../sim/util';

/** 상태가 바뀐 것을 보고 화면과 소리가 반응할 일을 알려 준다. */
export type Signal =
  | { kind: 'wood' | 'stone' | 'food' | 'hammer' | 'fight'; at: Vec2 }
  | { kind: 'complete' | 'collapse' | 'attacked'; at: Vec2 }
  | { kind: 'stored' | 'heroDown' }
  | { kind: 'era'; era: Era }
  | { kind: 'siege'; phase: Siege['phase'] };

const HEAR = 26;

export class Watcher {
  private lastEvent = 0;
  private works = new Map<number, { hp: number; done: boolean; at: Vec2; civId: number }>();
  private swings = new Map<number, number>();
  private era: Era;
  private phase: Siege['phase'];
  private carried = 0;
  private down = false;

  constructor(state: GameState, civId: number) {
    this.era = state.civs[civId].era; this.phase = state.siege.phase;
    for (const b of state.buildings) this.works.set(b.id, { hp: b.hp, done: b.progress >= 1, at: b.pos, civId: b.civId });
  }

  /** phases는 화면에 보이는 몸짓의 박자. 팔을 내려치는 순간에 소리를 맞춘다. */
  update(state: GameState, hero: Unit, phases: Map<number, { phase: number }>): Signal[] {
    const out: Signal[] = [], civId = hero.civId;
    for (const u of state.units) {
      const beat = Math.floor(((phases.get(u.id)?.phase ?? 0) - Math.PI / 2) / (Math.PI * 2)), struck = this.swings.get(u.id) !== beat;
      this.swings.set(u.id, beat);
      if (!struck || dist(u.pos, hero.pos) > HEAR) continue;
      if (u.activity === 'gather' && u.carry) out.push({ kind: VOICE[u.carry.kind], at: u.pos });
      else if (u.activity === 'build') out.push({ kind: 'hammer', at: u.pos });
      else if (u.activity === 'fight') out.push({ kind: 'fight', at: u.pos });
    }
    const live = new Set<number>();
    for (const b of state.buildings) {
      live.add(b.id);
      const was = this.works.get(b.id), done = b.progress >= 1;
      if (was && b.civId === civId) {
        if (done && !was.done) out.push({ kind: 'complete', at: b.pos });
      }
      this.works.set(b.id, { hp: b.hp, done, at: b.pos, civId: b.civId });
    }
    for (const [id, w] of this.works) if (!live.has(id)) { this.works.delete(id); out.push({ kind: 'collapse', at: w.at }); }
    const down = hero.activity === 'down';
    if (down && !this.down) out.push({ kind: 'heroDown' });
    else if (!down && !hero.carry && this.carried >= 1) out.push({ kind: 'stored' });
    this.down = down; this.carried = hero.carry?.amount ?? 0;
    const era = state.civs[civId].era;
    if (era !== this.era) { this.era = era; out.push({ kind: 'era', era }); }
    if (state.siege.phase !== this.phase) { this.phase = state.siege.phase; out.push({ kind: 'siege', phase: this.phase }); }
    for (const e of state.events) {
      if (e.id <= this.lastEvent) continue;
      this.lastEvent = e.id;
      if (e.kind === 'attacked' && e.civId === civId && e.at) out.push({ kind: 'attacked', at: { ...e.at } });
    }
    return out;
  }

}

/** 자원마다 가장 가까운 소리. 화면 세션이 자원별 소리를 만든다. */
const VOICE: Record<ResourceKind, 'wood' | 'stone' | 'food'> = { wood: 'wood', stone: 'stone', copper: 'stone', iron: 'stone', gem: 'stone', gold: 'stone', food: 'food', meat: 'food', hide: 'food', herb: 'food', fiber: 'food' };
export const eraNews = (era: Era) => ({ title: `${ERA_NAMES[era]} 시대`, text: '새로운 시대가 열렸습니다' });
export const siegeNews: Record<Siege['phase'], { title: string; text: string }> = {
  peace: { title: '공방전이 끝났습니다', text: '무너진 곳을 고치고 터전을 넓히세요' },
  warning: { title: '곧 공방전이 시작됩니다', text: '용병을 모으고 성벽을 살피세요' },
  active: { title: '공방전이 시작됐습니다', text: '불씨를 지키고 상대 터전을 노리세요' },
};
