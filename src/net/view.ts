import { noStock } from '../sim/config';
import { G, groundAt, landOf } from '../sim/land';
import { knownBy, knows, TECH_IDS, TECHS } from '../sim/techs';
import type { Building, Civ, GameState, TechId, Unit, Vec2, Vehicle } from '../sim/types';
import { dist, length } from '../sim/util';
import { diff, diffList, fresh, patch, patchList, same, type Entity, type ListPatch, type Patch } from './pack';

// 한 사람에게 보일 모습. 모양은 GameState 그대로라 화면 코드가 싱글과 똑같이 읽는다.
// 모르는 것은 지우거나 빈 값으로 바꿔서 보낸다. 화면에서 가리는 것이 아니라 아예 가지 않는다.

/** 사람이 보이는 끝(render/people.ts가 그리는 거리), 자주 보내는 거리, 우리 편과 건물이 대신 봐 주는 거리(m) */
export const SIGHT = { far: 170, near: 60, eyes: 48, /** 숲에 숨은 상대가 보이는 거리. ui/draw-map.ts의 HIDE와 같다. */ forest: 16, /** 숲에서 뛰거나 싸우면 이만큼 드러난다. */ loud: 40, hits: 45, shots: 110 };
/** 멀리 있는 사람은 몇 번에 한 번만 새로 보낸다. */
export const SLOW = 4;

const LISTS = ['units', 'buildings', 'vehicles', 'nodes', 'squads', 'camps', 'relics', 'ruins', 'shots', 'hits', 'dangers', 'events', 'drops'] as const;
type List = (typeof LISTS)[number];
const PLAIN = ['mode', 'difficulty', 'siege', 'civs', 'alarms', 'tileVersion', 'nextId', 'winner', 'winReason', 'landSeed', 'trader', 'hamlet'] as const;
export type View = GameState;

const at0: Vec2 = Object.freeze({ x: 0, z: 0 });
const NO_READY = Object.freeze({}), NO_MASTERY = Object.freeze({ gatherer: 0, builder: 0, crafter: 0, soldier: 0 });
/** 남의 몸에서 겉으로 보이는 것만 남긴다. 가방, 기력, 숙련, 배고픔, 생각은 비운다. */
function outside(u: Unit): Unit {
  const m = u.mind, h = u.hero, c = u.cards, g = u.gear.weapon;
  return {
    ...u, bot: null, stamina: 100, ammo: u.ammo > 0 ? 1 : 0, cooldown: 0, poise: 0, combo: 0, comboUntil: 0, mastery: NO_MASTERY, ready: NO_READY, bag: [], spare: undefined, bagLevel: undefined, belt: undefined, plain: undefined, kits: undefined, kitDue: undefined, keepOld: undefined, looks: undefined, swapNext: undefined, potions: 0, bombs: 0, stoneAt: undefined, fed: 100, warmth: 100, meal: null, dishes: NO_READY,
    // 남은 총알의 수는 쏘는 사람만 안다.
    ...(g?.load !== undefined && { gear: { ...u.gear, weapon: { ...g, load: undefined } } }),
    queued: null, nav: null, target: null, thinkAt: 0, rhythm: 0, struck: false, idleBeats: 0, deaths: 0, kills: 0, push: at0,
    hero: h && { dir: h.dir, sprint: h.sprint, work: h.work, attack: false, block: h.block, aiming: h.aiming, aim: h.aiming ? h.aim : at0, pitch: h.aiming ? h.pitch : 0, ...(h.stone && { stone: true }) },
    // 레벨만 보인다. 무엇을 꽂았는지는 싸워 보고 안다.
    ...(c && { cards: { level: c.level, pot: 0, work: {}, held: [], own: {}, boards: {}, skills: [], offers: [], side: null, swapAt: 0 } }),
    ...(m && { mind: { mode: m.mode, until: 0, home: at0, turnUntil: 0, turnAt: 0, heavyAt: 0, side: 1, spot: null, slams: [] } }),
  };
}
const own = (u: Unit): Unit => ({ ...u, bot: null });
/** 상대 문명은 모두에게 알리는 승리 진행만 보인다. 판이 끝나면 결과 화면에서 견줄 수 있게 다 보여 준다. */
const rival = (c: Civ): Civ => ({ ...c, chest: undefined, asks: undefined, stock: noStock(), knowledge: 0, research: 0, techs: [], insights: [], policy: 'labour', policyAt: 0, prices: {}, debt: 0, deeds: { mined: 0, built: 0, crafted: 0, camps: 0, relics: 0, kills: 0, refined: 0, traded: 0, hired: 0 }, ...(c.folk && { folk: { work: 'even' as const, war: 'guard' as const, nextAt: 0 } }) });
/** 내 연구 값을 세는 데 드는 것. 지금 배울 수 있는 기술만, 몇 문명이 아는지만 적는다. 누가 아는지와 아직 못 배우는 시대의 것은 가지 않는다. */
function spreadFor(c: Civ, civs: Civ[]): Partial<Record<TechId, number>> {
  const out: Partial<Record<TechId, number>> = {};
  for (const t of TECH_IDS) if (TECHS[t].era <= c.era && !knows(c, t)) { const n = knownBy(c, t, civs); if (n) out[t] = n; }
  return out;
}
const rivalWork = (b: Building): Building => ({ ...b, cooldown: 0, queue: [], braceUntil: 0 });
const ownWork = (b: Building): Building => (b.cooldown ? { ...b, cooldown: 0 } : b);
const rivalRide = (v: Vehicle): Vehicle => ({ ...v, load: {} });

/** 같은 것을 여러 사람에게 보낼 때 한 번만 베끼려고, 물건마다 마지막 모습을 기억한다. */
class Copies<T extends Entity> {
  private last = new Map<number, { copy: T; tick: number }>();
  constructor(private readonly mask: (e: T) => T) {}
  get(e: T, tick: number): T {
    const was = this.last.get(e.id);
    if (was?.tick === tick) return was.copy;
    const copy = fresh(was?.copy, this.mask(e));
    this.last.set(e.id, { copy, tick });
    return copy;
  }
  sweep(tick: number): void { for (const [id, c] of this.last) if (tick - c.tick > 400) this.last.delete(id); }
}
const id = <T>(e: T): T => e;

export interface Eye { civId: number; heroId: number }

/** 판 하나의 모습을 사람마다 잘라 낸다. 한 번 보낼 때마다 begin을 부른 뒤 사람마다 look을 부른다. */
export class Lens {
  private tick = 0;
  private readonly mine = new Copies<Unit>(own); private readonly body = new Copies<Unit>(outside);
  private readonly works = new Copies<Building>(ownWork); private readonly rivalWorks = new Copies<Building>(rivalWork);
  private readonly rides = new Copies<Vehicle>(id); private readonly rivalRides = new Copies<Vehicle>(rivalRide);
  private readonly rest = new Copies<Entity>(id);
  private all: Civ[] = [];
  private readonly civs = new Copies<Civ>(id); private readonly home = new Copies<Civ>(c => ({ ...c, spread: spreadFor(c, this.all) })); private readonly rivals = new Copies<Civ>(rival);
  private tiles: number[] = []; private tileVersion = -1;

  /** 모두에게 똑같이 보이는 목록은 한 번만 만든다. */
  private common = new Map<string, unknown>();
  private once<T>(key: string, make: () => T): T { let v = this.common.get(key) as T | undefined; if (v === undefined) this.common.set(key, v = make()); return v; }

  begin(state: GameState): void {
    this.tick++; this.common.clear(); this.all = state.civs;
    if (this.tick % 200 === 0) for (const c of [this.mine, this.body, this.works, this.rivalWorks, this.rides, this.rivalRides, this.rest]) c.sweep(this.tick);
    if (this.tileVersion !== state.tileVersion || !same(this.tiles, state.tiles)) { this.tiles = [...state.tiles]; this.tileVersion = state.tileVersion; }
  }
  look(state: GameState, eye: Eye, last: View | null): View {
    const T = this.tick, me = state.units.find(u => u.id === eye.heroId)!, wild = state.civs.length - 1;
    const old = new Map(last?.units.map(u => [u.id, u])), sorted = <E extends Entity>(list: E[]): E[] => { for (let i = 1; i < list.length; i++) if (list[i].id < list[i - 1].id) return list.sort((a, b) => a.id - b.id); return list; };
    const units: Unit[] = [], seen = new Set<number>(), near = (p: Vec2, r: number) => { const dx = p.x - me.pos.x, dz = p.z - me.pos.z; return dx * dx + dz * dz < r * r; };
    const scouts = this.scouts(state, eye);
    for (const u of state.units) {
      if (u.id === me.id) { units.push(this.mine.get(u, T)); seen.add(u.id); continue; }
      if (u.civId !== eye.civId && !visible(state, me.pos, scouts, u, wild)) continue;
      seen.add(u.id);
      const was = old.get(u.id);
      units.push(was && !near(u.pos, SIGHT.near) && (T + u.id) % SLOW ? was : this.body.get(u, T));
    }
    const list = <E extends Entity>(all: E[], ok: (e: E) => boolean): E[] => sorted(all.filter(ok).map(e => this.rest.get(e, T) as E));
    const vehicles = sorted(state.vehicles.filter(v => v.civId === eye.civId || (v.rider === null ? near(v.pos, SIGHT.far) : seen.has(v.rider))).map(v => (v.civId === eye.civId ? this.rides : this.rivalRides).get(v, T)));
    return {
      time: Math.round(state.time * 1000) / 1000, rng: 0, nextId: state.nextId, mode: state.mode, difficulty: state.difficulty, siege: fresh(last?.siege, state.siege),
      civs: this.once(`civs${eye.civId}`, () => state.civs.map(c => (state.winner !== null ? this.civs : c.id === eye.civId ? this.home : this.rivals).get(c, T))),
      units: sorted(units), vehicles, buildings: this.once(`works${eye.civId}`, () => sorted(state.buildings.map(b => (b.civId === eye.civId ? this.works : this.rivalWorks).get(b, T)))),
      squads: list(state.squads, s => s.civId === eye.civId), nodes: this.once('nodes', () => list(state.nodes, () => true)),
      tiles: this.tiles, tileVersion: state.tileVersion,
      events: list(state.events, e => e.civId === null || e.civId === eye.civId), alarms: fresh(last?.alarms, state.alarms.filter(a => a.civId === eye.civId)),
      camps: this.once('camps', () => list(state.camps, () => true)), relics: this.once('relics', () => list(state.relics, () => true)), ruins: this.once('ruins', () => list(state.ruins, () => true)), regrowth: [],
      shots: list(state.shots, s => near(s.pos, SIGHT.shots)), hits: list(state.hits, h => h.to === me.id || h.by === me.id ? true : h.kind !== 'gain' && h.kind !== 'beat' && near(h.at, SIGHT.hits)), dangers: list(state.dangers, d => near(d.at, SIGHT.shots)), drops: list(state.drops ?? [], d => near(d.pos, SIGHT.far)),
      winner: state.winner, winReason: state.winReason, ...(state.landSeed !== undefined && { landSeed: state.landSeed }), ...(state.trader && { trader: fresh(last?.trader, state.trader) }), ...(state.hamlet && { hamlet: fresh(last?.hamlet, state.hamlet) }),
    };
  }
  private scouts(state: GameState, eye: Eye): Vec2[] {
    const out: Vec2[] = [];
    for (const u of state.units) if (u.civId === eye.civId && u.activity !== 'down' && u.id !== eye.heroId) out.push(u.pos);
    for (const b of state.buildings) if (b.civId === eye.civId && b.progress >= 1 && b.type !== 'wall') out.push(b.pos);
    return out;
  }
}
/** 이 사람이 저 유닛을 볼 수 있는가. 남에게 보내지 않을 것은 모두 여기서 정한다. */
export function visible(state: GameState, me: Vec2, scouts: Vec2[], u: Unit, wild: number): boolean {
  const d = dist(me, u.pos);
  if (u.inside !== undefined) return false;
  if (d <= SIGHT.forest) return true;
  if (u.civId === wild) return d < SIGHT.far;
  const eyes = (r: number) => d < r || scouts.some(p => dist(p, u.pos) < Math.min(r, SIGHT.eyes));
  if (groundAt(landOf(state), u.pos) !== G.forest) return eyes(SIGHT.far);
  const loud = state.time - Math.max(u.foughtAt, u.workedAt) < 2 || u.vehicleId !== null || (!!u.hero && u.hero.sprint && length(u.hero.dir.x, u.hero.dir.z) > 0.01);
  return eyes(loud ? SIGHT.loud : SIGHT.forest);
}

// ---------- 보내기와 받기 ----------

/** 한 번 보내는 변화. s는 큰 값, l은 목록, g는 땅 주인이 바뀐 칸 [칸, 주인, …] */
export interface ViewPatch { t: number; s?: Patch; l?: Partial<Record<List, ListPatch>>; g?: number[] }

export function diffView(a: View, b: View): ViewPatch {
  const out: ViewPatch = { t: b.time }, x: Record<string, unknown> = {}, y: Record<string, unknown> = {};
  for (const k of PLAIN) { const v = b[k]; if (a[k] !== v) { x[k] = a[k]; y[k] = v; } }
  // 문명은 목록이지만 수가 변하지 않으므로 번호로 견준다.
  if (y.civs) { const p = Object.assign({}, a.civs), q = Object.assign({}, b.civs); x.civs = p; y.civs = q; }
  const s = diff(x, y); if (s) out.s = s;
  for (const k of LISTS) { const d = diffList(a[k] ?? [], b[k] ?? []); if (d) (out.l ??= {})[k] = d; }
  if (a.tiles !== b.tiles) for (let i = 0; i < b.tiles.length; i++) if (a.tiles[i] !== b.tiles[i]) (out.g ??= []).push(i, b.tiles[i]);
  return out;
}
export function patchView(a: View, p: ViewPatch): View {
  const out: View = { ...a };
  if (p.s) {
    const deep = p.s[1] ? { ...p.s[1] } : undefined, civs = deep?.civs;
    if (deep) delete deep.civs;
    Object.assign(out, patch(a, [p.s[0], deep, p.s[2]]));
    if (civs) { const all = patch(Object.assign({}, a.civs) as unknown as Record<string, unknown>, civs); out.civs = a.civs.map((_, i) => all[i] as Civ); }
  }
  if (p.l) for (const k in p.l) (out as unknown as Record<string, Entity[]>)[k] = patchList((a[k as List] ?? []) as Entity[], p.l[k as List]!);
  if (p.g) { out.tiles = [...a.tiles]; for (let i = 0; i < p.g.length; i += 2) out.tiles[p.g[i]] = p.g[i + 1]; }
  out.time = p.t;
  return out;
}
