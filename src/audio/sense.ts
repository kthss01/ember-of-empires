import { dayPart } from '../sim/clock';
import { BUILDINGS, DAY, MATCH_SECONDS, STAGES, WORLD } from '../sim/config';
import { ITEMS, VEHICLES, WEAPONS } from '../sim/items';
import { atWar } from '../sim/law';
import { gap } from '../sim/shape';
import { weaponOf } from '../sim/stats';
import { WONDER_IDS } from '../sim/techs';
import { tileShare } from '../sim/territory';
import type { Building, GameState, Hit, Unit, Vec2, WeaponKind } from '../sim/types';
import { clamp, dist } from '../sim/util';
import { victories } from '../sim/victory';
import type { Heard, Surround } from './air';
import type { Motion, MotorKind } from './motor';
import type { Scene } from './score';
import type { Arm, Floor, Matter, Sfx, Swing, Work } from './sfx';

// 판의 상태를 읽어 어떤 소리가 날지 고른다. 상태를 바꾸지 않는다.

// ---------- 땅과 날씨 (맵과 날씨 쪽에서 받는다) ----------

/** 맵의 땅 종류. 차례는 맵 세션의 `G`(src/sim/land.ts) 번호와 같다. */
export const GROUNDS = ['field', 'forest', 'rock', 'hill', 'shore', 'road', 'bridge', 'ford', 'water', 'cliff'] as const;
export type Ground = (typeof GROUNDS)[number];
/** 어느 자리의 땅이 무엇인지 알려 주는 함수. 땅 번호를 주는 맵이라면 `at => GROUNDS[groundAt(land, at)]` */
export type GroundOf = (at: Vec2) => Ground;
/** 날씨. 모두 0~1. storm은 천둥이 치는 정도 */
export interface Weather { rain: number; wind: number; storm: number }
export const FAIR: Weather = { rain: 0, wind: 0.3, storm: 0 };
/** 화면 쪽 날씨(`weatherOf`)를 소리에 맞춘다. 비와 바람이 함께 거셀 때만 천둥이 친다. */
export const fromSky = (w: { rain: number; wind: number }): Weather => ({ rain: w.rain, wind: w.wind, storm: clamp((w.rain - 0.7) / 0.3, 0, 1) * w.wind });
const FLOOR: Record<Ground, Floor> = { field: 'grass', forest: 'leaf', rock: 'stone', hill: 'grass', shore: 'sand', road: 'stone', bridge: 'wood', ford: 'water', water: 'water', cliff: 'stone' };

/** 발밑. 돌을 깐 건물 둘레는 돌바닥이다. */
export function floorAt(state: GameState, at: Vec2, ground: GroundOf): Floor {
  const g = ground(at);
  if (g === 'field' || g === 'road') for (const b of state.buildings) if (b.progress >= 1 && b.type !== 'farm' && b.type !== 'trap' && (state.civs[b.civId]?.era ?? 0) > 0 && Math.abs(b.pos.x - at.x) < 8 && Math.abs(b.pos.z - at.z) < 8 && gap(b, at) < 1.3) return 'stone';
  return FLOOR[g];
}

// ---------- 무엇이 무엇을 때렸나 ----------

const STONY = new Set<Building['type']>(['hall', 'tower', 'gate', 'monument', 'wonder', 'observatory', 'academy', 'mine', 'cookfire']);
export function buildingMatter(state: GameState, b: Building): Matter {
  const era = state.civs[b.civId]?.era ?? 0;
  return b.type === 'wall' ? (b.level > 1 ? 'stone' : 'wood') : era > 0 && STONY.has(b.type) ? 'stone' : 'wood';
}
/** 몸에 걸친 것의 재질. 짐승은 살가죽, 용병과 야만인은 종류로 고른다. */
export function unitMatter(u: Unit): Matter {
  if (u.kind === 'deer' || u.kind === 'wolf') return 'flesh';
  if (u.kind === 'boar') return 'hide';
  const tier = u.gear.body ? ITEMS[u.gear.body.item].tier : u.kind === 'bulwark' ? 2 : u.kind === 'hero' || u.kind === 'slinger' ? 0 : 1;
  return tier >= 2 ? 'iron' : tier === 1 ? 'hide' : 'flesh';
}
export function hitMatter(state: GameState, hit: Hit): Matter {
  if (hit.kind === 'building') { const b = state.buildings.find(x => x.id === hit.to); return b ? buildingMatter(state, b) : 'wood'; }
  const u = state.units.find(x => x.id === hit.to);
  if (!u) return 'flesh';
  const v = u.vehicleId === null ? undefined : state.vehicles.find(x => x.id === u.vehicleId);
  return v && v.type !== 'horse' ? 'wood' : unitMatter(u);
}
/** 막은 것: 검은 방패, 나머지는 자루로 막는다. */
export function guardMatter(state: GameState, hit: Hit): 'wood' | 'iron' {
  const u = state.units.find(x => x.id === hit.to), g = u?.gear.weapon;
  return u && (u.kind === 'bulwark' || (g && WEAPONS[weaponOf(u)].guard > 0.7 && ITEMS[g.item].tier >= 2)) ? 'iron' : 'wood';
}
/** 때린 것. 멀리서 쏜 것인지 휘두른 것인지는 club과 무기로 가린다. */
export function armOf(state: GameState, hit: Hit, weapon: WeaponKind | null, club: boolean): Arm {
  const by = state.units.find(x => x.id === hit.by);
  if (by && (by.kind === 'deer' || by.kind === 'boar' || by.kind === 'wolf')) return 'bite';
  if (hit.stone) return 'sling';
  if (club) return 'butt';
  if (by?.kind === 'slinger' && !by.garb) return 'sling';
  return weapon === 'bow' || weapon === null ? 'arrow' : weapon === 'gun' ? 'bullet' : weapon;
}
export const swingOf = (w: WeaponKind, club: boolean): Swing => (club || w === 'bow' || w === 'gun' ? 'club' : w);
/** 지금 짓는 건물의 단계에 맞는 망치 소리 */
export function buildSound(state: GameState, at: Vec2): Sfx {
  let near: Building | null = null, best = 9;
  for (const b of state.buildings) if (b.progress < 1 || b.upgrade !== null || b.hp < b.maxHp) { const d = gap(b, at); if (d < best) { best = d; near = b; } }
  if (!near) return 'build.frame';
  const p = near.progress < 1 ? near.progress : near.upgrade ?? 0.9;
  if (p >= 0.93) return 'build.finish';
  const step = STAGES.findIndex(s => p < s.upto);
  return step === 0 ? 'build.earth' : step === 1 ? 'build.frame' : step === 2 ? wallSound(state, near) : 'build.roof';
}
/** 벽은 자재로 가린다. 벽돌이 들면 벽돌, 돌이 나무만큼 들면 돌. 성벽은 단이 낮으면 나무 울타리다. */
function wallSound(state: GameState, b: Building): Sfx {
  const { brick = 0, stone = 0, wood = 0, plank = 0 } = BUILDINGS[b.type].cost;
  if (b.type === 'wall') return buildingMatter(state, b) === 'stone' ? 'build.wall' : 'build.plank';
  return brick ? 'build.brick' : stone >= wood + plank || buildingMatter(state, b) === 'stone' ? 'build.wall' : 'build.plank';
}
/** 단계 하나를 끝냈을 때 (1 터, 2 뼈대, 3 벽) */
export const stageSound = (stage: number): Sfx => (stage <= 1 ? 'stage.ground' : stage === 2 ? 'stage' : 'stage.wall');

/** 완공을 크게 알리는 건물 */
const GRAND = new Set<Building['type']>(['wonder', ...WONDER_IDS]);
export const isGrand = (b: Building): boolean => GRAND.has(b.type);
/** 남의 시대와 모두의 불가사의처럼 온 세상에 알릴 일을 상태에서 찾는다. */
export class Herald {
  private eras: number[] | null = null;
  private built = new Set<number>();
  news(state: GameState, me: number): ('eraFar' | 'wonder' | 'wonderFar')[] {
    const out: ('eraFar' | 'wonder' | 'wonderFar')[] = [], first = !this.eras, was = this.eras ?? [];
    for (const c of state.civs) if (!first && c.id !== me && !c.wild && c.era > (was[c.id] ?? 0)) out.push('eraFar');
    this.eras = []; for (const c of state.civs) this.eras[c.id] = c.era;
    for (const b of state.buildings) if (isGrand(b) && b.progress >= 1 && !this.built.has(b.id)) { this.built.add(b.id); if (!first) out.push(b.civId === me ? 'wonder' : 'wonderFar'); }
    return out;
  }
}

// ---------- 둘레의 자연 ----------

export interface Turn { /** 화면의 오른쪽 */ right: Vec2 }
const side = (d: Vec2, right: Vec2, l: number): number => (l < 0.5 ? 0 : clamp((d.x * right.x + d.z * right.z) / l, -1, 1) * Math.min(1, l / 6));
const RINGS = [0, 3, 7, 12, 18, 26, 36], SPOKES = 12;
const SPOTS = RINGS.flatMap(r => Array.from({ length: r ? SPOKES : 1 }, (_, i) => ({ r, x: Math.cos((i / SPOKES) * 2 * Math.PI) * r, z: Math.sin((i / SPOKES) * 2 * Math.PI) * r })));

/** 둘레를 훑어 바람, 숲, 물, 불이 어디에서 얼마나 들리는지 센다. 1초에 네 번쯤 부른다. */
export function surround(state: GameState, me: Vec2, view: Turn, ground: GroundOf, weather: Weather, hush: number): Surround {
  const t = dayPart(state.time), duel = state.mode === 'duel', half = WORLD / 2;
  const night = duel ? 0 : clamp((t - DAY.dusk) / (DAY.night - DAY.dusk), 0, 1) * clamp((1 - t) / (1 - DAY.dawn), 0, 1), dawn = duel ? 0 : Math.max(clamp((t - DAY.dawn) / (1 - DAY.dawn), 0, 1), clamp(1 - t / 0.07, 0, 1));
  const near = { river: 99, ford: 99, sea: 99 }, way = { river: { x: 0, z: 0 }, ford: { x: 0, z: 0 }, sea: { x: 0, z: 0 } }, sum = { forest: 0, rock: 0, shore: 0, all: 0 };
  for (const s of SPOTS) {
    const at = { x: me.x + s.x, z: me.z + s.z }, out = Math.abs(at.x) > half || Math.abs(at.z) > half, g = out ? null : ground(at), w = 1 / (1 + s.r / 6);
    // 맵의 가장자리 가까이에 있는 깊은 물은 바다, 안쪽의 물은 강이다.
    const kind = g === 'ford' ? 'ford' : g === 'water' || g === 'bridge' ? (Math.max(Math.abs(at.x), Math.abs(at.z)) > half - 14 && g === 'water' ? 'sea' : 'river') : null;
    if (kind) { const k = 1 / (1 + s.r * s.r * 0.04); way[kind].x += s.x * k; way[kind].z += s.z * k; near[kind] = Math.min(near[kind], s.r); }
    if (out || !g) continue;
    sum.all += w;
    if (g === 'forest') sum.forest += w; else if (g === 'rock' || g === 'cliff' || g === 'hill') sum.rock += w; else if (g === 'shore') sum.shore += w;
  }
  const heard = (d: number, v: Vec2, reach: number, top: number): Heard => { const l = Math.sqrt(v.x * v.x + v.z * v.z); return d > 90 ? { k: 0, pan: 0 } : { k: top * clamp(1 - d / reach, 0, 1) ** 1.6, pan: d < 1 ? 0 : 0.8 * side({ x: (v.x / (l || 1)) * 9, z: (v.z / (l || 1)) * 9 }, view.right, 9) }; };
  let trees = 0, fire = 0, fx = 0, home = 0;
  for (const n of state.nodes) if (n.kind === 'wood' && Math.abs(n.pos.x - me.x) < 14 && Math.abs(n.pos.z - me.z) < 14) trees += 1 - dist(n.pos, me) / 20;
  const flame = (at: Vec2, reach: number, size: number): void => { const d = dist(at, me); if (d > reach) return; const k = size * (1 - d / reach) ** 1.7; fire += k; fx += k * side({ x: at.x - me.x, z: at.z - me.z }, view.right, d); };
  for (const b of state.buildings) {
    if (b.progress < 1 || Math.abs(b.pos.x - me.x) > 24 || Math.abs(b.pos.z - me.z) > 24) continue;
    home += 0.2;
    if (b.type === 'hall') flame(b.pos, 20, 1); else if (b.type === 'cookfire') flame(b.pos, 13, 0.9); else if (b.type === 'workshop') flame(b.pos, 12, 0.6); else if (b.type === 'outpost') flame(b.pos, 12, 0.5);
  }
  for (const c of state.camps) if (!c.cleared) flame(c.pos, 15, 0.8);
  for (const d of state.dangers) if (d.kind === 'fire') flame(d.at, 18, 1);
  const wood = clamp(Math.max(trees / 5, sum.all ? (sum.forest / sum.all) * 1.5 : 0), 0, 1), rock = sum.all ? sum.rock / sum.all : 0, shore = sum.all ? clamp((sum.shore / sum.all) * 2, 0, 1) : 0;
  return {
    wind: clamp(weather.wind + 0.25 * rock + 0.2 * shore, 0, 1), leaves: wood, wood, rock, shore, home: clamp(home, 0, 1), night, dawn, hush, rain: duel ? 0 : weather.rain, storm: duel ? 0 : weather.storm,
    river: heard(near.river, way.river, 40, 0.95), ford: heard(near.ford, way.ford, 30, 0.9), sea: heard(near.sea, way.sea, 48, 1),
    fire: { k: clamp(fire, 0, 1), pan: fire ? clamp(fx / fire, -1, 1) * 0.7 : 0 },
  };
}

// ---------- 음악이 따를 상황 ----------

/** 싸움의 열기 0~1. 내가 싸우면 1, 곁에서 싸우면 0.75 */
export function heatOf(state: GameState, me: Unit): number {
  const t = state.time;
  if (t - Math.max(me.foughtAt, me.hurtAt) < 5) return 1;
  if (state.units.some(u => u.civId !== me.civId && u.activity !== 'down' && t - u.foughtAt < 4 && dist(u.pos, me.pos) < 26)) return 0.75;
  return state.alarms.some(a => a.civId === me.civId && a.until > t) ? 0.55 : atWar(state) && state.mode === 'match' ? 0.45 : 0;
}
/** 승리를 눈앞에 둔 문명. 마지막 버티기가 나아가는 중이거나 화톳마루가 거의 무너졌거나 판이 끝나 갈 때 */
export function finale(state: GameState, civId: number): 'final' | 'doom' | null {
  if (state.mode !== 'match') return null;
  let mine = 0, theirs = 0;
  for (const c of state.civs) if (!c.wild) for (const v of victories(state, c.id)) {
    const k = v.kind === 'conquest' ? (v.share > 0.8 ? v.share : 0) : v.left !== undefined && atWar(state) ? 1 - v.left / 360 : 0;
    if (c.id === civId) mine = Math.max(mine, k); else theirs = Math.max(theirs, k);
  }
  if (state.time > MATCH_SECONDS - 150) for (const c of state.civs) if (!c.wild) { const k = 0.3 + tileShare(state, c.id) * 0.5; if (c.id === civId) mine = Math.max(mine, k); else theirs = Math.max(theirs, k); } // 시간이 끝나면 땅이 넓은 쪽이 이긴다.
  return mine <= 0 && theirs <= 0 ? null : mine >= theirs ? 'final' : 'doom';
}
export function sceneOf(state: GameState, me: Unit, heat: number, last: 'final' | 'doom' | null): Scene {
  const era = state.civs[me.civId].era, t = dayPart(state.time), night = state.mode === 'match' && t >= DAY.night && t < DAY.dawn;
  const mode = state.winner !== null ? (state.winner === me.civId ? 'win' : 'lose') : last ?? (state.siege.phase === 'active' && state.mode === 'match' ? 'siege' : heat >= 0.5 ? 'fight' : state.siege.phase === 'warning' && state.mode === 'match' ? 'warning' : night ? 'night' : 'calm');
  return { mode, heat, era };
}

// ---------- 둘레의 다른 이들 ----------

// ---------- 바퀴와 엔진 ----------

/** 탈것마다의 몸. 아직 없는 탈것도 `docs/14-vehicles.md`의 이름으로 미리 적었다. 말과 배는 바퀴가 없다. */
const RIDE: Partial<Record<string, MotorKind>> = { cart: 'cart', chariot: 'chariot', ram: 'pushed', catapult: 'pushed', tortoise: 'pushed', puller: 'pushed', cannon: 'cannon', steamer: 'steam', truck: 'truck', armoured: 'armour', tank: 'tank' };
/** 탈것 설계가 앞으로 더할 값. 없으면 없는 대로 센다. */
interface Later { slip?: number; turret?: number; crashAt?: number }
const REACH: Partial<Record<MotorKind, number>> = { tank: 90, truck: 60, armour: 60, steam: 60, pushed: 45, cannon: 45 };
export interface Ride { id: number; kind: MotorKind; motion: Motion; at: Vec2; reach?: number }
/** 둘레의 탈것이 지금 어떻게 움직이는지 읽고, 시동과 부딪힘처럼 한 번 나는 소리를 찾는다. */
export class Garage {
  private was = new Map<number, { rider: number | null; turret: number; crash: number; time: number }>();
  look(state: GameState, me: Vec2, ground: GroundOf): { rides: Ride[]; noises: Noise[] } {
    const rides: Ride[] = [], noises: Noise[] = [], live = new Set<number>();
    for (const v of state.vehicles) {
      const kind = RIDE[v.type], more = v as typeof v & Later;
      live.add(v.id);
      if (!kind) continue;
      const old = this.was.get(v.id), dt = old ? state.time - old.time : 0, engine = kind === 'truck' || kind === 'armour' || kind === 'tank' || kind === 'steam', reach = REACH[kind];
      const turned = old && more.turret !== undefined ? Math.abs(((more.turret - old.turret + 3 * Math.PI) % (2 * Math.PI)) - Math.PI) : 0;
      this.was.set(v.id, { rider: v.rider, turret: more.turret ?? 0, crash: more.crashAt ?? -1, time: state.time });
      if (dist(v.pos, me) > (reach ?? 34)) continue;
      if (old && engine && (old.rider === null) !== (v.rider === null)) noises.push({ name: kind === 'steam' ? 'steam.vent' : v.rider === null ? 'motor.stop' : 'motor.start', at: v.pos, gain: 0.9 });
      if (old && (more.crashAt ?? -1) > old.crash) noises.push({ name: 'crash', at: v.pos, gain: 1 });
      if ((more.slip ?? 0) > 1.5) noises.push({ name: 'skid', at: v.pos, gain: Math.min(1, (more.slip ?? 0) / 4) });
      rides.push({ id: v.id, kind, at: { ...v.pos }, reach, motion: { speed: v.speed, top: VEHICLES[v.type].speed, on: v.rider !== null, slip: more.slip, turret: dt > 0 ? turned / dt : 0, floor: floorAt(state, v.pos, ground) } });
    }
    for (const id of this.was.keys()) if (!live.has(id)) this.was.delete(id);
    return { rides, noises };
  }
}

export interface Noise { name: Sfx; at: Vec2; gain: number; rate?: number }
const STEPS = 5, NEAR = 15;
/** 화면이 알려 주지 않는 둘레의 소리를 상태에서 찾는다: 남의 발소리, 야만인의 외침, 스쳐 가는 화살, 돌아가는 가공, 짐승의 먼 울음 */
export class Ears {
  private feet = new Map<number, { x: number; z: number; gone: number }>();
  private moods = new Map<number, string>();
  private flown = new Set<number>();
  private workAt = new Map<number, number>();
  private howlAt = 0;

  listen(state: GameState, me: Unit, ground: GroundOf): Noise[] {
    const out: Noise[] = [], t = state.time;
    let walkers = 0;
    for (const u of state.units) {
      if (u.id === me.id) continue;
      const d = dist(u.pos, me.pos);
      if (d > 32) { if (this.feet.size) this.feet.delete(u.id); this.moods.delete(u.id); continue; }
      const wild = u.kind === 'raider' || u.kind === 'slinger' || u.kind === 'chief', mode = u.activity === 'down' ? 'down' : u.mind?.mode ?? 'rest', was = this.moods.get(u.id);
      this.moods.set(u.id, mode);
      if (wild && was && was !== mode) {
        if (mode === 'down') out.push({ name: 'raider.hurt', at: u.pos, gain: 0.9, rate: u.kind === 'chief' ? 0.78 : 1 });
        else if ((mode === 'alert' || mode === 'raid' || (mode === 'fight' && was !== 'alert')) && was !== 'fight') out.push({ name: u.kind === 'chief' ? 'chief.roar' : 'raider.cry', at: u.pos, gain: 0.8 });
      }
      const f = this.feet.get(u.id);
      if (!f || d > NEAR || u.vehicleId !== null || mode === 'down') { this.feet.set(u.id, { x: u.pos.x, z: u.pos.z, gone: 0 }); continue; }
      const dx = u.pos.x - f.x, dz = u.pos.z - f.z, moved = Math.sqrt(dx * dx + dz * dz);
      f.x = u.pos.x; f.z = u.pos.z; f.gone += moved > 2 ? 0 : moved;
      if (f.gone < 1.6 || walkers >= STEPS) continue;
      f.gone = 0; walkers++;
      out.push({ name: `step.${floorAt(state, u.pos, ground)}`, at: { x: u.pos.x, z: u.pos.z }, gain: u.kind === 'chief' || u.kind === 'bulwark' || u.kind === 'boar' ? 0.95 : u.kind === 'deer' || u.kind === 'wolf' ? 0.45 : 0.7, rate: u.kind === 'chief' ? 0.8 : 1 });
    }
    for (const s of state.shots) if (s.by !== me.id && s.kind !== 'boulder' && s.kind !== 'flask' && !this.flown.has(s.id) && dist(s.pos, me.pos) < 3.6) { this.flown.add(s.id); out.push({ name: 'whiz', at: { ...s.pos }, gain: 0.9 }); }
    if (this.flown.size > 60) this.flown = new Set([...this.flown].slice(-20));
    for (const b of state.buildings) {
      const good = b.queue[0]?.good;
      if (!good || b.progress < 1 || Math.abs(b.pos.x - me.pos.x) > 18 || Math.abs(b.pos.z - me.pos.z) > 18 || t < (this.workAt.get(b.id) ?? 0)) continue;
      this.workAt.set(b.id, t + 1.6 + (((b.id * 7 + t * 13) % 10) / 10) * 1.8);
      out.push({ name: `work.${good as Work}`, at: b.pos, gain: 0.85 });
    }
    // 밤의 먼 이리 울음. 가까이에 있는 이리의 자리에서 들린다.
    if (t > this.howlAt) {
      const wolf = this.howlAt && dayPart(t) >= DAY.night && dayPart(t) < DAY.dawn ? state.units.find(u => u.kind === 'wolf' && u.activity !== 'down' && dist(u.pos, me.pos) > 14 && dist(u.pos, me.pos) < 90) : undefined;
      this.howlAt = t + 35 + ((t * 17) % 40);
      if (wolf) out.push({ name: 'wolf.howl', at: { ...wolf.pos }, gain: 0.8 });
    }
    return out;
  }
}
