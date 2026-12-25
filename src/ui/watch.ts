import { GRAND } from '../render/pageant';
import { armsOf, itemOf } from '../sim/arms';
import { BUILDINGS, MASTERY, STAGES } from '../sim/config';
import { isBeast, ITEMS, WEAPONS, type WeaponSpec } from '../sim/items';
import { baseOf } from '../sim/rides';
import { weaponOf } from '../sim/stats';
import type { Act, BuildingType, Danger, Era, GameState, Gear, Good, Grade, Hit, Job, ResourceKind, Shot, Siege, SkillId, Slot, StyleId, Unit, UnitKind, Vec2, Vehicle, VehicleType, WeaponKind } from '../sim/types';
import { dist } from '../sim/util';
import { dayView, type DayPart } from './read';

/** 상태가 바뀐 것을 보고 화면과 소리가 반응할 일을 알려 준다. */
export type Signal =
  | { kind: 'strike'; good: ResourceKind; at: Vec2; mine: boolean }
  | { kind: 'hammer'; at: Vec2; facing: number; mine: boolean }
  | { kind: 'act'; act: Act['kind']; skill: SkillId | null; weapon: WeaponKind; step: number; at: Vec2; mine: boolean }
  /** 큰칼이 힘을 한 단계 더 모았다. */
  | { kind: 'charge'; level: number; at: Vec2; mine: boolean }
  /** 무기가 실제로 지나가기 바로 앞. act는 동작을 시작할 때 온다. */
  | { kind: 'blow'; skill: SkillId | null; weapon: WeaponKind; club: boolean; at: Vec2; mine: boolean }
  /** 큰 공격이 땅에 떨어진 순간 */
  | { kind: 'slam'; at: Vec2; radius: number; mine: boolean }
  | { kind: 'beast'; beast: BeastKind; mood: 'alert' | 'charge' | 'bite' | 'hurt' | 'dead' | 'flee'; at: Vec2 }
  /** 말발굽과 바퀴. 조금 굴러갈 때마다 온다. */
  | { kind: 'gait'; vehicle: VehicleType | null; speed: number; at: Vec2; mine: boolean }
  /** 충차와 투석기의 장치: haul 뒤로 당김, crank 시위 감기, latch 걸쇠, ready 다시 쓸 수 있음 */
  | { kind: 'engine'; part: 'haul' | 'crank' | 'latch' | 'ready'; at: Vec2; mine: boolean }
  | { kind: 'wreck'; vehicle: VehicleType; at: Vec2 }
  /** 총을 재는 단계: powder 화약 붓기, rod 꽂을대로 다지기, cock 다 잼, out과 in 탄창 빼고 끼우기, shell 총알 하나 넣기 */
  | { kind: 'load'; part: 'powder' | 'rod' | 'cock' | 'out' | 'in' | 'shell'; at: Vec2; mine: boolean }
  | { kind: 'hit'; hit: Hit; /** 충차가 들이받았거나 탈것으로 친 것 */ engine: VehicleType | null; beast: BeastKind | null; club: boolean; at: Vec2; weapon: WeaponKind | null; /** 갑옷이나 건물처럼 단단한 것 */ hard: boolean; dealt: boolean; taken: boolean; from: Vec2 | null }
  /** by는 총을 쏜 사람의 총. 산탄처럼 한 번에 여러 알이 나가도 한 번만 온다. */
  | { kind: 'shot'; shot: Shot['kind']; speed: number; at: Vec2; mine: boolean; by?: WeaponSpec; style?: StyleId }
  /** 총알이 땅이나 벽에 박혔다. */
  | { kind: 'mark'; on: NonNullable<Hit['mark']>['on']; at: Vec2 }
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
  | { kind: 'refined' | 'brew' | 'cook' | 'eat' | 'coin' | 'heroDown' | 'heroUp' | 'tech' | 'insight' | 'unmount' | 'taut' }
  | { kind: 'mount'; vehicle: VehicleType }
  | { kind: 'level'; job: Job; level: number }
  /** 캐릭터 레벨이 올랐다. 누구의 것이든 */
  | { kind: 'grow'; level: number; mine: boolean; at: Vec2 }
  /** 레벨이 아닌 일로 고를 카드가 생겼다. */
  | { kind: 'offer' }
  | { kind: 'day'; part: DayPart }
  /** 어느 문명이든 새 시대를 열었을 때. first는 세상에서 처음 */
  | { kind: 'era'; era: Era; from: Era; civId: number; mine: boolean; first: boolean; at: Vec2 | null }
  | { kind: 'wonder'; id: number; civId: number; mine: boolean; at: Vec2; building: BuildingType }
  | { kind: 'siege'; phase: Siege['phase'] };

type BeastKind = Extract<UnitKind, 'deer' | 'boar' | 'wolf'>;
const HEAR = 30;
/** 투석기의 돌이 떨어지는 소리는 훨씬 멀리서도 들린다. */
const FAR = 80;
/** 말이 이보다 빠르면 달리는 발굽 소리로 바뀐다 (m/s). */
export const HORSE_RUN = 6.5;
/** 총을 재는 동안 소리가 나는 때 (진행 비율). 꽂을대는 화면의 손동작과 맞춘다. */
const LOADING: [number, 'powder' | 'rod'][] = [[0.1, 'powder'], [0.27, 'rod'], [0.45, 'rod'], [0.65, 'rod'], [0.82, 'rod']];
const MAG: [number, 'out' | 'in'][] = [[0.14, 'out'], [0.62, 'in']], EACH: [number, 'shell'][] = [[0.6, 'shell']];
const beastOf = (u: Unit | undefined): BeastKind | null => (u && isBeast(u.kind) ? (u.kind as BeastKind) : null);
interface Seen { gear: string; slots: Record<string, string>; ids: (number | undefined)[]; crafted: number; potions: number; ammo: number; dishes: number; meal: number; techs: number; ideas: number; refined: number; coin: number; levels: Record<string, number>; vehicle: number | null }

/** 이 탈것이 하는 일의 종류. 고유 탈것은 그 바탕으로 센다. */
const baseAt = (state: GameState, id: number): VehicleType | null => { const v = state.vehicles.find(x => x.id === id); return v ? baseOf(v.type) : null; };

export class Watcher {
  private lastEvent = 0;
  private lastHit = 0;
  private works = new Map<number, { done: boolean; stage: number; at: Vec2; radius: number; civId: number }>();
  private beats = new Map<number, number>();
  private acts = new Map<number, number>();
  private shots = new Map<number, Shot>();
  /** 사람마다 본 레벨과 고를 것의 수 */
  private lives = new Map<number, { level: number; offers: number }>();
  private blows = new Map<number, number>();
  private slams = new Map<number, Danger>();
  private moods = new Map<number, string>();
  private loads = new Map<number, number>();
  private fired = new Map<number, number>();
  private rides = new Map<number, { type: VehicleType; at: Vec2; gone: number; strike: boolean; busy: boolean; crank: number; far: boolean }>();
  private walked = 0;
  private from: Vec2 | null = null;
  private eras = new Map<number, Era>();
  private phase: Siege['phase'];
  private part: DayPart;
  private down = false;
  private drawing = false;
  private taut = false;
  private charges = new Map<number, number>();
  private seen: Seen | null = null;

  constructor(state: GameState) {
    for (const c of state.civs) if (!c.wild) this.eras.set(c.id, c.era);
    this.phase = state.siege.phase; this.part = dayView(state.time).part;
    this.lastHit = this.lastEvent = state.nextId - 1;
    for (const b of state.buildings) this.works.set(b.id, { done: b.progress >= 1, stage: 0, at: b.pos, radius: BUILDINGS[b.type].radius, civId: b.civId });
  }

  update(state: GameState, hero: Unit): Signal[] {
    const out: Signal[] = [], near = (p: Vec2) => dist(p, hero.pos) <= HEAR;
    this.units(state, hero, out, near);
    this.shotsIn(state, hero, out, near);
    this.vehicles(state, hero, out, near);
    this.ground(state, hero, out, near);
    for (const h of state.hits) {
      if (h.id <= this.lastHit) continue;
      this.lastHit = h.id;
      if (h.kind === 'gain') { if (h.to === hero.id && h.good) out.push({ kind: 'gain', good: h.good, amount: h.amount, stored: dist(h.at, hero.pos) < 0.5 }); continue; }
      if (h.kind === 'beat') { if (h.to === hero.id) out.push({ kind: 'beat', rhythm: h.amount }); continue; }
      if (!near(h.at)) continue;
      if (h.kind === 'mark') { out.push({ kind: 'mark', on: h.mark!.on, at: h.at }); continue; }
      const by = state.units.find(u => u.id === h.by), to = h.kind === 'building' ? undefined : state.units.find(u => u.id === h.to);
      const beast = beastOf(by), engine = by && by.vehicleId !== null ? baseAt(state, by.vehicleId) : null;
      const prey = beastOf(to);
      if (prey && h.amount > 0 && h.kind !== 'heal') out.push({ kind: 'beast', beast: prey, mood: h.kind === 'kill' ? 'dead' : 'hurt', at: h.at });
      out.push({ kind: 'hit', hit: h, engine: engine === 'ram' || engine === 'catapult' || (engine === 'horse' && !by?.act) ? engine : null, beast, club: !!by?.act?.club, at: h.at, weapon: by && !beast ? weaponOf(by) : null, hard: h.kind === 'building' || (!!to?.gear.body && ITEMS[to.gear.body.item].tier >= 2), dealt: h.by === hero.id, taken: h.to === hero.id && h.kind !== 'building', from: by ? { ...by.pos } : null });
    }
    this.buildings(state, hero, out);
    this.own(state, hero, out);
    const part = dayView(state.time).part;
    for (const c of state.civs) {
      const from = this.eras.get(c.id);
      if (from === undefined || from === c.era) continue;
      const first = ![...this.eras.values()].some(e => e >= c.era);
      this.eras.set(c.id, c.era);
      out.push({ kind: 'era', era: c.era, from, civId: c.id, mine: c.id === hero.civId, first, at: state.buildings.find(b => b.civId === c.id && b.type === 'hall')?.pos ?? null });
    }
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
        else if (u.activity === 'build') out.push({ kind: 'hammer', at: u.pos, facing: u.facing, mine });
      }
      const beast = beastOf(u);
      if (beast) this.beast(u, beast, out, near);
      if (u.hero && weaponOf(u) === 'gun' && u.activity !== 'down') this.loading(state, u, out, near, mine);
      if (!u.act) { this.acts.delete(u.id); this.blows.delete(u.id); continue; }
      const a = u.act, shot = a.toss || (!!WEAPONS[weaponOf(u)].range && !a.club), step = a.hold !== undefined && a.charge === undefined ? armsOf(u).charge : undefined;
      if (step) { const level = Math.min(step.levels.length - 1, Math.floor((state.time - a.hold! + 1e-6) / step.step)); if (level > (this.charges.get(u.id) ?? 0) && near(u.pos)) out.push({ kind: 'charge', level, at: u.pos, mine }); this.charges.set(u.id, level); } else this.charges.delete(u.id);
      if ((a.kind === 'swing' ? !shot : a.kind === 'skill') && this.blows.get(u.id) !== a.at && state.time >= a.hitAt - 0.06) {
        this.blows.set(u.id, a.at);
        if (near(u.pos)) out.push(beast ? { kind: 'beast', beast, mood: 'bite', at: u.pos } : { kind: 'blow', skill: a.skill, weapon: weaponOf(u), club: !!a.club, at: u.pos, mine });
      }
      if (this.acts.get(u.id) === u.act.at) continue;
      this.acts.set(u.id, u.act.at);
      if (near(u.pos) && !beast) out.push({ kind: 'act', act: u.act.kind, skill: u.act.skill, weapon: weaponOf(u), step: u.act.step, at: u.pos, mine });
    }
  }
  /** 짐승이 마음을 바꾸는 순간에 운다. 가만히 쉬거나 돌아갈 때는 조용하다. */
  private beast(u: Unit, beast: BeastKind, out: Signal[], near: (p: Vec2) => boolean): void {
    const mode = u.mind?.mode ?? 'rest', was = this.moods.get(u.id);
    this.moods.set(u.id, mode);
    if (was === undefined || was === mode || !near(u.pos)) return;
    if (mode === 'alert' || mode === 'charge' || mode === 'flee') out.push({ kind: 'beast', beast, mood: mode, at: u.pos });
  }
  private loading(state: GameState, u: Unit, out: Signal[], near: (p: Vec2) => boolean, mine: boolean): void {
    const w = armsOf(u), p = w.mag && !u.filling ? 1 : Math.min(1, 1 - (u.reloadAt - state.time) / (w.each ?? w.reload ?? 1)), was = this.loads.get(u.id) ?? 1;
    this.loads.set(u.id, p);
    if (p <= was || !near(u.pos)) return;
    if (p - was < 0.3) for (const [at, part] of w.each ? EACH : w.mag ? MAG : LOADING) if (was < at && p >= at) out.push({ kind: 'load', part, at: u.pos, mine });
    if (was < 1 && p >= 1) out.push({ kind: 'load', part: 'cock', at: u.pos, mine });
  }
  private vehicles(state: GameState, hero: Unit, out: Signal[], near: (p: Vec2) => boolean): void {
    const live = new Set<number>();
    for (const v of state.vehicles) {
      live.add(v.id);
      const was = this.rides.get(v.id), mine = v.rider === hero.id, strike = v.strikeAt !== undefined, busy = v.cooldown > 0, moved = was ? dist(was.at, v.pos) : 0;
      const type = baseOf(v.type), now = { type, at: { ...v.pos }, gone: (was?.gone ?? 0) + (moved < 4 ? moved : 0), strike, busy, crank: was?.crank ?? 0, far: !near(v.pos) };
      this.rides.set(v.id, now);
      if (now.far || !was) continue;
      const pace = type !== 'horse' ? 1.5 : Math.abs(v.speed) > HORSE_RUN ? 3.4 : 1.9;
      if (now.gone >= pace) { now.gone %= pace; out.push({ kind: 'gait', vehicle: type, speed: Math.abs(v.speed), at: now.at, mine }); }
      if (type !== 'ram' && type !== 'catapult') continue;
      if (strike && !was.strike) out.push({ kind: 'engine', part: type === 'ram' ? 'haul' : 'latch', at: now.at, mine });
      if (mine && was.busy && !busy) out.push({ kind: 'engine', part: 'ready', at: now.at, mine });
      this.crank(state, v, now, out, mine);
    }
    for (const [id, r] of this.rides) if (!live.has(id)) { this.rides.delete(id); if (!r.far) out.push({ kind: 'wreck', vehicle: r.type, at: r.at }); }
    // 내 발소리
    const step = this.from ? dist(this.from, hero.pos) : 0;
    this.from = { ...hero.pos };
    if (hero.vehicleId !== null || hero.activity === 'down' || hero.act || step > 2) { this.walked = 0; return; }
    this.walked += step;
    if (this.walked > 1.55) { this.walked = 0; out.push({ kind: 'gait', vehicle: null, speed: 0, at: hero.pos, mine: true }); }
  }
  /** 투석기는 당기는 만큼 톱니가 걸리는 소리가 난다. */
  private crank(state: GameState, v: Vehicle, now: { crank: number }, out: Signal[], mine: boolean): void {
    const draw = baseOf(v.type) === 'catapult' && v.rider !== null ? state.units.find(u => u.id === v.rider)?.draw ?? 0 : 0, notch = Math.floor(draw * 11);
    if (notch > now.crank) out.push({ kind: 'engine', part: 'crank', at: v.pos, mine });
    now.crank = notch;
  }
  /** 표시해 둔 자리에 큰 공격이 떨어지는 순간. 투석기의 돌은 날아온 돌이 스스로 알린다. */
  private ground(state: GameState, hero: Unit, out: Signal[], near: (p: Vec2) => boolean): void {
    for (const [id, d] of this.slams) if (!state.dangers.some(x => x.id === id)) { this.slams.delete(id); if (state.time >= d.until - 0.06 && near(d.at)) out.push({ kind: 'slam', at: d.at, radius: d.radius, mine: d.by === hero.id }); }
    for (const d of state.dangers) if (d.kind !== 'fire' && d.kind !== 'stone') this.slams.set(d.id, d);
  }
  private shotsIn(state: GameState, hero: Unit, out: Signal[], near: (p: Vec2) => boolean): void {
    const live = new Set<number>();
    for (const u of state.units) if (u.cards) {
      const was = this.lives.get(u.id), now = { level: u.cards.level, offers: u.cards.offers.length }, up = !!was && now.level > was.level, mine = u.id === hero.id;
      if (up && (mine || near(u.pos))) out.push({ kind: 'grow', level: now.level, mine, at: { ...u.pos } });
      else if (was && mine && now.offers > was.offers) out.push({ kind: 'offer' });
      this.lives.set(u.id, now);
    }
    // 사람이 쏜 총은 총알이 한 틱 안에 맞고 사라지기도 해서 쏜 때를 본다.
    for (const u of state.units) if (u.firedAt !== undefined) {
      if (u.firedAt !== (this.fired.get(u.id) ?? u.firedAt) || (!this.fired.has(u.id) && state.time - u.firedAt < 0.1)) if (near(u.pos)) out.push({ kind: 'shot', shot: 'bullet', speed: armsOf(u).speed ?? 60, at: { ...u.pos }, mine: u.id === hero.id, by: armsOf(u), style: (u.gear.weapon && ITEMS[u.gear.weapon.item].style) ?? undefined });
      this.fired.set(u.id, u.firedAt);
    }
    for (const s of state.shots) {
      live.add(s.id);
      if (!this.shots.has(s.id) && !(s.kind === 'bullet' && this.fired.has(s.by!)) && near(s.pos)) out.push({ kind: 'shot', shot: s.kind, speed: s.speed, at: { ...s.pos }, mine: s.by === hero.id, ...(s.kind === 'bullet' && state.units.some(u => u.id === s.by && u.vehicleId !== null) && { style: 'machine' as const }) });
      this.shots.set(s.id, s);
    }
    for (const [id, s] of this.shots) if (!live.has(id)) { this.shots.delete(id); if ((near(s.pos) && s.kind !== 'bullet') || ((s.kind === 'boulder' || s.kind === 'shell') && dist(s.pos, hero.pos) < FAR)) out.push({ kind: 'land', shot: s.kind, splash: s.splash, at: { ...s.pos } }); }
  }
  private buildings(state: GameState, hero: Unit, out: Signal[]): void {
    const live = new Set<number>();
    for (const b of state.buildings) {
      live.add(b.id);
      const was = this.works.get(b.id), done = b.progress >= 1, stage = STAGES.filter(s => b.progress >= s.upto - 1e-6).length;
      const grand = GRAND.has(b.type);
      if (was && done && !was.done && grand) out.push({ kind: 'wonder', id: b.id, civId: b.civId, mine: b.civId === hero.civId, at: b.pos, building: b.type });
      if (was && b.civId === hero.civId) {
        if (done && !was.done && !grand) out.push({ kind: 'complete', at: b.pos, radius: BUILDINGS[b.type].radius, mine: true });
        else if (!done && stage > was.stage) out.push({ kind: 'stage', stage, at: b.pos });
      }
      this.works.set(b.id, { done, stage, at: b.pos, radius: BUILDINGS[b.type].radius, civId: b.civId });
    }
    for (const [id, w] of this.works) if (!live.has(id)) { this.works.delete(id); out.push({ kind: 'collapse', at: w.at, radius: w.radius, mine: w.civId === hero.civId }); }
  }
  /** 내 몸과 우리 문명에서 달라진 것 */
  private own(state: GameState, u: Unit, out: Signal[]): void {
    const c = state.civs[u.civId], down = u.activity === 'down', count = (o: object) => Object.values(o).reduce((n: number, v) => n + (v as number), 0);
    if (down !== this.down) { out.push({ kind: down ? 'heroDown' : 'heroUp' }); this.down = down; }
    const drawing = u.draw > 0.02;
    if (drawing && !this.drawing && u.vehicleId === null) out.push({ kind: 'draw', at: u.pos });
    this.drawing = drawing;
    if (u.vehicleId === null && u.draw >= 1 && !this.taut) out.push({ kind: 'taut' });
    this.taut = u.draw >= 1;
    const slots = Object.fromEntries(Object.entries(u.gear).map(([k, g]) => [k, g ? `${g.item}${g.grade}${g.plus}` : '']));
    const mine = [...u.bag, ...Object.values(u.gear), u.spare?.weapon].filter((g): g is Gear => !!g);
    const now: Seen = {
      gear: JSON.stringify(slots), slots, ids: mine.map(g => g.id), crafted: c.deeds.crafted, potions: u.potions, ammo: u.ammo, dishes: count(u.dishes), meal: u.meal?.until ?? 0, techs: c.techs.length, ideas: c.insights.length, refined: c.deeds.refined, coin: c.deeds.traded + c.deeds.hired,
      levels: Object.fromEntries((Object.keys(u.mastery) as Job[]).map(j => [j, MASTERY.filter(m => u.mastery[j] >= m).length])), vehicle: u.vehicleId,
    }, was = this.seen;
    this.seen = now;
    if (!was) return;
    // 만들면 가방에 들어오거나 바로 걸친다. 보관함에서 꺼낸 것은 만든 수가 늘지 않는다.
    const made = now.crafted > was.crafted ? mine.find(g => !was.ids.includes(g.id)) : undefined;
    if (made) out.push({ kind: 'made', grade: made.grade, name: itemOf(made).name });
    else if (now.gear !== was.gear) out.push({ kind: 'equip', slot: Object.keys(slots).find(k => slots[k] !== was.slots[k]) as Slot });
    if (now.potions > was.potions || now.ammo > was.ammo + 1) out.push({ kind: 'brew' });
    if (now.dishes > was.dishes) out.push({ kind: 'cook' });
    if (now.meal > was.meal) out.push({ kind: 'eat' });
    if (now.techs > was.techs) out.push({ kind: 'tech' });
    if (now.ideas > was.ideas) out.push({ kind: 'insight' });
    if (now.refined > was.refined) out.push({ kind: 'refined' });
    if (now.coin > was.coin) out.push({ kind: 'coin' });
    if (now.vehicle !== was.vehicle) { const v = state.vehicles.find(x => x.id === now.vehicle); out.push(v ? { kind: 'mount', vehicle: v.type } : { kind: 'unmount' }); }
    for (const j of Object.keys(now.levels) as Job[]) if (now.levels[j] > was.levels[j]) out.push({ kind: 'level', job: j, level: now.levels[j] });
  }
}

export const siegeNews: Record<Siege['phase'], { title: string; text: string }> = {
  peace: { title: '공방전이 끝났습니다', text: '무너진 곳을 고치고 터전을 넓히세요. 주민은 일터로 돌아갑니다' },
  warning: { title: '곧 공방전이 시작됩니다', text: '장비와 물약을 챙기고 성벽을 살피세요' },
  active: { title: '공방전이 시작됐습니다', text: '우리 땅도 안전하지 않습니다' },
};
export const dayNews: Record<DayPart, string> = { day: '날이 밝았습니다', dusk: '해가 집니다. 불 곁으로 가거나 겉옷을 챙기세요', night: '밤입니다. 추위에 몸이 식습니다', dawn: '곧 날이 밝습니다' };
