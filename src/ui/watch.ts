import { ERA_NAMES, MASTERY, STAGES } from '../sim/config';
import { ITEMS } from '../sim/items';
import { weaponOf } from '../sim/stats';
import type { Act, Era, GameState, Good, Grade, Hit, Job, ResourceKind, Shot, Siege, SkillId, Slot, Unit, Vec2, WeaponKind } from '../sim/types';
import { dist } from '../sim/util';
import { dayView, type DayPart } from './read';

/** 상태가 바뀐 것을 보고 화면과 소리가 반응할 일을 알려 준다. */
export type Signal =
  | { kind: 'strike'; good: ResourceKind; at: Vec2; mine: boolean }
  | { kind: 'hammer'; at: Vec2; mine: boolean }
  | { kind: 'act'; act: Act['kind']; skill: SkillId | null; weapon: WeaponKind; step: number; at: Vec2; mine: boolean }
  | { kind: 'hit'; hit: Hit; at: Vec2; weapon: WeaponKind | null; /** 갑옷이나 건물처럼 단단한 것 */ hard: boolean; dealt: boolean; taken: boolean; from: Vec2 | null }
  | { kind: 'shot'; shot: Shot['kind']; at: Vec2; mine: boolean }
  | { kind: 'land'; shot: Shot['kind']; splash: number; at: Vec2 }
  | { kind: 'draw'; at: Vec2 }
  | { kind: 'gain'; good: Good; amount: number; stored: boolean }
  | { kind: 'beat'; rhythm: number }
  | { kind: 'complete' | 'collapse'; at: Vec2; radius: number; mine: boolean }
  | { kind: 'stage'; stage: number; at: Vec2 }
  | { kind: 'attacked'; at: Vec2; text: string }
  | { kind: 'raid'; at: Vec2 | null; text: string }
  | { kind: 'made'; grade: Grade; name: string }
  | { kind: 'equip'; slot: Slot }
  | { kind: 'refined' | 'brew' | 'cook' | 'eat' | 'coin' | 'heroDown' | 'heroUp' | 'tech' | 'insight' | 'mount' | 'unmount' | 'reloaded' | 'empty' }
  | { kind: 'level'; job: Job; level: number }
  | { kind: 'day'; part: DayPart }
  | { kind: 'era'; era: Era }
  | { kind: 'siege'; phase: Siege['phase'] };

const HEAR = 30;
interface Seen { gear: string; slots: Record<string, string>; bag: number; potions: number; ammo: number; dishes: number; meal: number; techs: number; ideas: number; refined: number; coin: number; levels: Record<string, number>; vehicle: number | null; reload: boolean }

export class Watcher {
  private lastEvent = 0;
  private lastHit = 0;
  private works = new Map<number, { done: boolean; stage: number; at: Vec2; radius: number; civId: number }>();
  private beats = new Map<number, number>();
  private acts = new Map<number, number>();
  private shots = new Map<number, Shot>();
  private era: Era;
  private phase: Siege['phase'];
  private part: DayPart;
  private down = false;
  private drawing = false;
  private seen: Seen | null = null;

  constructor(state: GameState, civId: number) {
    this.era = state.civs[civId].era; this.phase = state.siege.phase; this.part = dayView(state.time).part;
    this.lastHit = this.lastEvent = state.nextId - 1;
    for (const b of state.buildings) this.works.set(b.id, { done: b.progress >= 1, stage: 0, at: b.pos, radius: 3, civId: b.civId });
  }

  update(state: GameState, hero: Unit): Signal[] {
    const out: Signal[] = [], near = (p: Vec2) => dist(p, hero.pos) <= HEAR;
    this.units(state, hero, out, near);
    this.shotsIn(state, hero, out, near);
    for (const h of state.hits) {
      if (h.id <= this.lastHit) continue;
      this.lastHit = h.id;
      if (h.kind === 'gain') { if (h.to === hero.id && h.good) out.push({ kind: 'gain', good: h.good, amount: h.amount, stored: dist(h.at, hero.pos) < 0.5 }); continue; }
      if (h.kind === 'beat') { if (h.to === hero.id) out.push({ kind: 'beat', rhythm: h.amount }); continue; }
      if (!near(h.at)) continue;
      const by = state.units.find(u => u.id === h.by), to = h.kind === 'building' ? undefined : state.units.find(u => u.id === h.to);
      out.push({ kind: 'hit', hit: h, at: h.at, weapon: by ? weaponOf(by) : null, hard: h.kind === 'building' || (!!to?.gear.body && ITEMS[to.gear.body.item].tier >= 2), dealt: h.by === hero.id, taken: h.to === hero.id && h.kind !== 'building', from: by ? { ...by.pos } : null });
    }
    this.buildings(state, hero, out);
    this.own(state, hero, out);
    const era = state.civs[hero.civId].era, part = dayView(state.time).part;
    if (era !== this.era) { this.era = era; out.push({ kind: 'era', era }); }
    if (part !== this.part) { this.part = part; out.push({ kind: 'day', part }); }
    if (state.siege.phase !== this.phase) { this.phase = state.siege.phase; out.push({ kind: 'siege', phase: this.phase }); }
    for (const e of state.events) {
      if (e.id <= this.lastEvent) continue;
      this.lastEvent = e.id;
      if (e.civId !== null && e.civId !== hero.civId) continue;
      if (e.kind === 'attacked' && e.at) out.push({ kind: 'attacked', at: { ...e.at }, text: e.text });
      else if (e.kind === 'raid') out.push({ kind: 'raid', at: e.at ? { ...e.at } : null, text: e.text });
    }
    return out;
  }

  private units(state: GameState, hero: Unit, out: Signal[], near: (p: Vec2) => boolean): void {
    for (const u of state.units) {
      const mine = u.id === hero.id, before = this.beats.get(u.id) ?? 0;
      this.beats.set(u.id, u.beat);
      if (u.beat < before && near(u.pos)) { // 박자가 한 바퀴 돌면 내려친 것이다.
        if (u.activity === 'gather' && u.carry) out.push({ kind: 'strike', good: u.carry.kind, at: u.pos, mine });
        else if (u.activity === 'build') out.push({ kind: 'hammer', at: u.pos, mine });
      }
      if (!u.act) { this.acts.delete(u.id); continue; }
      if (this.acts.get(u.id) === u.act.at) continue;
      this.acts.set(u.id, u.act.at);
      if (near(u.pos)) out.push({ kind: 'act', act: u.act.kind, skill: u.act.skill, weapon: weaponOf(u), step: u.act.step, at: u.pos, mine });
    }
  }
  private shotsIn(state: GameState, hero: Unit, out: Signal[], near: (p: Vec2) => boolean): void {
    const live = new Set<number>();
    for (const s of state.shots) {
      live.add(s.id);
      if (!this.shots.has(s.id) && near(s.pos)) out.push({ kind: 'shot', shot: s.kind, at: { ...s.pos }, mine: s.by === hero.id });
      this.shots.set(s.id, s);
    }
    for (const [id, s] of this.shots) if (!live.has(id)) { this.shots.delete(id); if (near(s.pos)) out.push({ kind: 'land', shot: s.kind, splash: s.splash, at: { ...s.pos } }); }
  }
  private buildings(state: GameState, hero: Unit, out: Signal[]): void {
    const live = new Set<number>();
    for (const b of state.buildings) {
      live.add(b.id);
      const was = this.works.get(b.id), done = b.progress >= 1, stage = STAGES.filter(s => b.progress >= s.upto - 1e-6).length;
      if (was && b.civId === hero.civId) {
        if (done && !was.done) out.push({ kind: 'complete', at: b.pos, radius: 3, mine: true });
        else if (!done && stage > was.stage) out.push({ kind: 'stage', stage, at: b.pos });
      }
      this.works.set(b.id, { done, stage, at: b.pos, radius: 3, civId: b.civId });
    }
    for (const [id, w] of this.works) if (!live.has(id)) { this.works.delete(id); out.push({ kind: 'collapse', at: w.at, radius: w.radius, mine: w.civId === hero.civId }); }
  }
  /** 내 몸과 우리 문명에서 달라진 것 */
  private own(state: GameState, u: Unit, out: Signal[]): void {
    const c = state.civs[u.civId], down = u.activity === 'down', count = (o: object) => Object.values(o).reduce((n: number, v) => n + (v as number), 0);
    if (down !== this.down) { out.push({ kind: down ? 'heroDown' : 'heroUp' }); this.down = down; }
    const drawing = u.draw > 0.02;
    if (drawing && !this.drawing) out.push({ kind: 'draw', at: u.pos });
    this.drawing = drawing;
    const slots = Object.fromEntries(Object.entries(u.gear).map(([k, g]) => [k, g ? `${g.item}${g.grade}${g.plus}` : '']));
    const now: Seen = {
      gear: JSON.stringify(slots), slots, bag: u.bag.length, potions: u.potions, ammo: u.ammo, dishes: count(u.dishes), meal: u.meal?.until ?? 0, techs: c.techs.length, ideas: c.insights.length, refined: c.deeds.refined, coin: c.deeds.traded + c.deeds.hired,
      levels: Object.fromEntries((Object.keys(u.mastery) as Job[]).map(j => [j, MASTERY.filter(m => u.mastery[j] >= m).length])), vehicle: u.vehicleId, reload: u.reloadAt > state.time,
    }, was = this.seen;
    this.seen = now;
    if (!was) return;
    const total = (s: Seen) => s.bag + Object.values(s.slots).filter(Boolean).length;
    if (total(now) > total(was)) {
      // 만들면 가방에 들어오거나, 빈자리면 바로 입는다.
      const slot = Object.keys(slots).find(k => slots[k] && !was.slots[k]) as Slot | undefined, g = now.bag > was.bag ? u.bag[u.bag.length - 1] : slot && u.gear[slot];
      if (g) out.push({ kind: 'made', grade: g.grade, name: ITEMS[g.item].name });
    } else if (now.gear !== was.gear) out.push({ kind: 'equip', slot: Object.keys(slots).find(k => slots[k] !== was.slots[k]) as Slot });
    if (now.potions > was.potions || now.ammo > was.ammo + 1) out.push({ kind: 'brew' });
    if (now.dishes > was.dishes) out.push({ kind: 'cook' });
    if (now.meal > was.meal) out.push({ kind: 'eat' });
    if (now.techs > was.techs) out.push({ kind: 'tech' });
    if (now.ideas > was.ideas) out.push({ kind: 'insight' });
    if (now.refined > was.refined) out.push({ kind: 'refined' });
    if (now.coin > was.coin) out.push({ kind: 'coin' });
    if (now.vehicle !== was.vehicle) out.push({ kind: now.vehicle === null ? 'unmount' : 'mount' });
    if (was.reload && !now.reload && weaponOf(u) === 'gun') out.push({ kind: 'reloaded' });
    for (const j of Object.keys(now.levels) as Job[]) if (now.levels[j] > was.levels[j]) out.push({ kind: 'level', job: j, level: now.levels[j] });
  }
}

export const eraNews = (era: Era) => ({ title: `${ERA_NAMES[era]} 시대`, text: '새 건물과 장비가 열렸습니다' });
export const siegeNews: Record<Siege['phase'], { title: string; text: string }> = {
  peace: { title: '공방전이 끝났습니다', text: '무너진 곳을 고치고 터전을 넓히세요' },
  warning: { title: '곧 공방전이 시작됩니다', text: '장비와 물약을 챙기고 성벽을 살피세요' },
  active: { title: '공방전이 시작됐습니다', text: '우리 땅도 안전하지 않습니다' },
};
export const dayNews: Record<DayPart, string> = { day: '날이 밝았습니다', dusk: '해가 집니다. 불 곁으로 가거나 겉옷을 챙기세요', night: '밤입니다. 추위에 몸이 식습니다', dawn: '곧 날이 밝습니다' };
