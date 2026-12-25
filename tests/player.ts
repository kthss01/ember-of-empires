import { BEAT, BUILDINGS, SURVIVAL, TICK, UPGRADE } from '../src/sim/config';
import { landOf } from '../src/sim/land';
import { buildProblem, upgradeCost } from '../src/sim/build';
import { eraCost } from '../src/sim/era';
import { craftCost, stationNear } from '../src/sim/craft';
import { costEntries, MATERIALS, NODES, RECIPES } from '../src/sim/goods';
import { DISHES, ITEMS } from '../src/sim/items';
import { lookup } from '../src/sim/lookup';
import { findPath } from '../src/sim/nav';
import { gap } from '../src/sim/shape';
import { applyCommand, step } from '../src/sim/step';
import { claimedTiles, placementProblem } from '../src/sim/territory';
import { knows } from '../src/sim/techs';
import type { Building, BuildingType, Cost, GameState, Good, HeroInput, ItemId, Job, Material, ResourceKind, TechId, Unit, Vec2 } from '../src/sim/types';
import { dist, length, nearest, tileIndex } from '../src/sim/util';
import { nodeProblem } from '../src/sim/work';
import { cultureGoal } from '../src/sim/victory';
import { hall, hero, input } from './helpers';

/**
 * 사람처럼 걸어가 캐고 짓는 대본. 규칙의 속도를 잴 때 쓴다.
 * 상태를 직접 고치지 않고 화면과 똑같이 명령만 보낸다. 박자는 skill만큼만 맞힌다.
 */
export class Player {
  u: Unit;
  marks: Record<string, number> = {};
  wants: TechId[] = [];
  /** 잡아 둔 시각이 지나면 대본을 그만둔다. */
  until = 75 * 60;
  constructor(public s: GameState, public skill = 0.7, civId = 0) { this.u = civId ? s.units.find(u => u.civId === civId && u.hero)! : hero(s); }
  get civ() { return this.s.civs[this.u.civId]; }
  get over() { return this.s.winner !== null || this.s.time >= this.until; }
  mark(name: string): void { this.marks[name] ??= Math.round(this.s.time); }
  tick(over: Partial<HeroInput> = {}): void {
    if (this.over) return;
    applyCommand(this.s, { type: 'heroInput', unitId: this.u.id, input: input(over) });
    // 박자 끝에 맞춰 누른다. 놓치는 박자는 사람마다 다르므로 번호로 고르게 흩는다.
    if (over.work && !this.u.struck && this.u.beat >= BEAT.from + 0.1 && (Math.floor(this.s.time / BEAT.every) * 0.618) % 1 < this.skill) applyCommand(this.s, { type: 'beat', unitId: this.u.id });
    step(this.s, TICK);
    if (Math.floor(this.s.time) !== Math.floor(this.s.time - TICK)) this.chores();
  }
  /** 걷는 중에도 하는 일: 배우기, 먹기 */
  chores(): void {
    if (this.civ.culture >= cultureGoal(this.s.time)) this.mark('문화 가득');
    const next = this.wants.find(t => !knows(this.civ, t));
    if (next) applyCommand(this.s, { type: 'learn', civId: this.civ.id, tech: next });
    if (this.u.fed < SURVIVAL.well + 5) for (const dish of ['feast', 'stew', 'bread', 'roast'] as const) if (this.u.dishes[dish]) { applyCommand(this.s, { type: 'eat', unitId: this.u.id, dish }); break; }
  }
  wait(seconds: number): void { for (let i = 0; i < seconds / TICK && !this.over; i++) this.tick(); }
  /** 물과 벼랑을 돌아 걷는다. there가 참이 되면 멈춘다. */
  walk(at: Vec2, reach: number, there: () => boolean): void {
    let pts: Vec2[] = [];
    for (let i = 0; i < 150 / TICK && !this.over && !there(); i++) {
      if (i % 40 === 0) pts = findPath(this.s, this.u.pos, at, reach, { civId: this.civ.id, breach: false });
      while (pts.length && dist(pts[0], this.u.pos) < 0.8) pts.shift();
      const to = pts[0] ?? at, dx = to.x - this.u.pos.x, dz = to.z - this.u.pos.z, d = length(dx, dz) || 1;
      this.tick({ dir: { x: dx / d, z: dz / d }, sprint: this.u.stamina > 25 });
    }
    this.wait(0.4);
  }
  go(at: Vec2, reach = 1.6): void { this.walk(at, reach, () => dist(this.u.pos, at) <= reach); }
  visit(b: Building): void { this.walk(b.pos, BUILDINGS[b.type].radius + 1, () => gap(b, this.u.pos) <= 1.2); }
  home(): void {
    const store = nearest(lookup(this.s).stores[this.civ.id], this.u.pos);
    if (store) this.visit(store);
    this.wait(0.2);
  }
  gather(kind: ResourceKind, amount: number): boolean {
    const goal = this.civ.stock[kind] + amount;
    while (!this.over && this.civ.stock[kind] + (this.u.carry?.kind === kind ? this.u.carry.amount : 0) < goal) {
      if (this.u.carry && this.u.carry.kind !== kind) this.home();
      const n = nearest(this.s.nodes, this.u.pos, Infinity, x => x.kind === kind && !nodeProblem(this.s, this.u, x));
      if (!n) { if (this.u.carry) this.home(); return false; }
      this.go(n.pos);
      // 곳간 곁에서는 캐는 대로 맡겨지므로, 손에 든 것이 아니라 자원이 줄어드는지를 본다.
      let last = Infinity;
      while (!this.over && n.amount > 0 && n.amount < last) { last = n.amount; this.tick({ work: true }); if (this.civ.stock[kind] + (this.u.carry?.amount ?? 0) >= goal) break; }
      if (n.amount > 0 && n.amount >= last) this.home();
    }
    if (this.u.carry) this.home();
    return !this.over;
  }
  /** 재료를 갖춘다. 캘 것은 캐고 가공할 것은 벼림터에서 가공한다. */
  ensure(cost: Cost): boolean {
    // 부품처럼 가공한 재료로 다시 만드는 것은 그 재료(강철)부터 줄에 세운다.
    const made = (g: Good) => (MATERIALS as Good[]).includes(g), twice = (g: Good) => made(g) && Object.keys(RECIPES[g as Material].cost).some(x => made(x as Good)), all = new Map(costEntries(cost));
    for (const [g, n] of costEntries(cost)) if (twice(g)) for (const [r, k] of costEntries(RECIPES[g as Material].cost)) if (made(r)) all.set(r, (all.get(r) ?? 0) + Math.max(0, Math.ceil(n - this.civ.stock[g])) * k);
    const make = ([...all].filter(([g, n]) => made(g) && this.civ.stock[g] < n) as [Material, number][]).sort((a, b) => Number(twice(a[0])) - Number(twice(b[0])));
    const need: Cost = {};
    const add = (g: Good, n: number) => { need[g] = (need[g] ?? 0) + n; };
    for (const [g, n] of costEntries(cost)) if (!(MATERIALS as Good[]).includes(g)) add(g, n);
    for (const [g, n] of make) for (const [r, k] of costEntries(RECIPES[g].cost)) if (!made(r)) add(r, Math.ceil(n - this.civ.stock[g]) * k);
    for (const [g, n] of costEntries(need)) {
      const short = n - this.civ.stock[g];
      if (short <= 0) continue;
      if (!(g in NODES)) return false;
      if (!this.gather(g as ResourceKind, short + 1)) { if (!this.over) this.mark(`바닥남 ${g} ${this.civ.stock[g].toFixed(0)}/${n}`); return false; }
    }
    if (make.length) {
      const shop = nearest(this.s.buildings, this.u.pos, Infinity, b => b.civId === this.civ.id && b.type === 'workshop' && b.progress >= 1);
      if (!shop) return false;
      this.visit(shop);
      for (const [g, n] of make) { const left = Math.ceil(n - this.civ.stock[g]); if (applyCommand(this.s, { type: 'refine', unitId: this.u.id, good: g, count: left })) { this.mark(`가공 못함 ${g}`); return false; } }
      for (let idle = 0; !this.over && shop.queue.length && idle < 3; idle = shop.queue.some(q => q.wait > 0) ? 0 : idle + TICK) this.tick({ work: true });
    }
    return !this.over && costEntries(cost).every(([g, n]) => this.civ.stock[g] >= n - 1e-6);
  }
  /** 지을 자리. toward를 주면 그쪽으로 붙여 짓는다. 봉화대는 땅이 가장 많이 느는 곳 */
  spot(type: BuildingType, toward?: Vec2): Vec2 | null {
    const h = hall(this.s, this.civ.id).pos, want = toward ?? h;
    const land = landOf(this.s);
    let best: Vec2 | null = null, score = -Infinity;
    for (let x = -148; x <= 148; x += 4) for (let z = -148; z <= 148; z += 4) {
      const at = { x, z }, d = dist(at, want);
      if (type !== 'outpost' && d > 60) continue;
      let v = -d;
      if (type === 'outpost' && !toward) { // 화면에서 보듯 살 만한 칸만 세고, 큰길에는 다 올렸을 때 닿을 칸까지 본다.
        const fresh = (level: number) => claimedTiles(type, at, level).filter(i => this.s.tiles[i] === -1 && land.livable[i]).length;
        v = (this.civ.era > 1 ? fresh(1) * 0.4 + fresh(UPGRADE.reach) * 0.7 : fresh(1)) * 12 - dist(at, h) * 0.5;
      }
      if (v <= score || this.s.tiles[tileIndex(at)] === undefined) continue;
      const problem = placementProblem(this.s, this.civ.id, type, at);
      if (problem === null) { best = at; score = v; }
    }
    return best;
  }
  build(type: BuildingType, toward?: Vec2): Building | null {
    if (!this.ensure(BUILDINGS[type].cost)) { this.mark(`재료 없음 ${type}`); return null; }
    const at = this.spot(type, toward);
    if (!at || applyCommand(this.s, { type: 'place', civId: this.civ.id, building: type, at })) { this.mark(`자리 없음 ${type}`); return null; }
    const b = this.s.buildings.at(-1)!;
    this.visit(b);
    while (!this.over && b.progress < 1) { if (buildProblem(this.s, b)) { if (!this.ensure(BUILDINGS[type].cost)) return null; this.visit(b); } this.tick({ work: true }); }
    this.wait(0.8);
    this.mark(type);
    return b;
  }
  upgrade(type: BuildingType): boolean {
    const b = this.s.buildings.filter(x => x.civId === this.civ.id && x.type === type && x.progress >= 1).sort((a, c) => (type === 'outpost' ? c.level - a.level : a.level - c.level) || dist(a.pos, this.u.pos) - dist(c.pos, this.u.pos)).find(x => x.level < 3);
    if (!b || !this.ensure(upgradeCost(type, b.level + 1)) || applyCommand(this.s, { type: 'upgrade', civId: this.civ.id, buildingId: b.id })) return false;
    this.visit(b);
    while (!this.over && b.upgrade !== null) this.tick({ work: true });
    return true;
  }
  shop(): boolean {
    if (stationNear(this.s, this.u, 'workshop')) return true;
    const b = nearest(this.s.buildings, this.u.pos, Infinity, x => x.civId === this.civ.id && x.type === 'workshop' && x.progress >= 1);
    if (b) this.visit(b);
    return !!b;
  }
  craft(...items: ItemId[]): void {
    for (const item of items) {
      if (!this.ensure(craftCost(this.u, item)) || !this.shop()) continue;
      const problem = applyCommand(this.s, { type: 'craft', unitId: this.u.id, item });
      if (problem) { this.mark(`실패 ${item}: ${problem}`); continue; }
      const at = this.u.bag.findIndex(g => g.item === item);
      if (at >= 0 && (this.u.gear[ITEMS[item].slot] ? ITEMS[this.u.gear[ITEMS[item].slot]!.item].tier : 0) < ITEMS[item].tier) applyCommand(this.s, { type: 'equip', unitId: this.u.id, index: at, slot: ITEMS[item].slot });
      this.wait(1);
    }
  }
  /** 가까운 화덕에서 먹을 것을 마련한다. */
  cook(count = 2): void {
    const fire = nearest(this.s.buildings, this.u.pos, Infinity, b => b.civId === this.civ.id && b.type === 'cookfire' && b.progress >= 1);
    if (!fire || !this.ensure(Object.fromEntries(costEntries(DISHES.stew.cost).map(([g, n]) => [g, n * count])))) return;
    this.visit(fire);
    for (let i = 0; i < count; i++) applyCommand(this.s, { type: 'cook', unitId: this.u.id, dish: 'stew' });
  }
  job(job: Job): void { this.visit(hall(this.s, this.civ.id)); applyCommand(this.s, { type: 'setJob', unitId: this.u.id, job }); }
  /** 자재를 갖추고, 기술이 모일 때까지 할 일을 하며 다음 시대를 연다. */
  advance(meanwhile: () => boolean): void {
    const price = () => eraCost(this.s, this.civ);
    this.ensure(price());
    while (!this.over && applyCommand(this.s, { type: 'advanceEra', civId: this.civ.id })) {
      if (!this.ensure(price()) || !meanwhile()) this.wait(5);
    }
    this.mark(`시대 ${this.civ.era}`);
  }
}
