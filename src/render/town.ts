import * as THREE from 'three';
import { BUILDINGS, FACTIONS, SIZE } from '../sim/config';
import { lookEra, type LookEra } from '../sim/era';
import { isBlocked } from '../sim/land';
import { gap, isBarrier, reachOf, toWorld } from '../sim/shape';
import { WONDER_IDS } from '../sim/techs';
import type { Building, BuildingType, Civ, Era, GameState, Vec2 } from '../sim/types';
import { MOOD } from './mood';
import { heightAt, pathSpots, shownLand } from './terrain';
import { townLook, type Banner, type PropKind, type Road } from './townKit';

// 마을의 길과 길가 소품. 규칙과는 상관없이 보기만 좋게 한다.
// 첫불에는 흙길에 돌 몇 개와 살림 시렁뿐이고, 돌터에는 자갈을 깔고 횃불을 세우며, 큰길에는 문명마다 다른 돌길과 등불, 깃발이 선다.
// 소품은 모두 건물의 테두리 밖, 길에서 비켜난 자리에 놓는다. 건물이 들어서면 그 자리의 소품은 사라진다.
// 시대가 바뀌면 새 모습의 물결(pageant.ts)이 지나간 자리부터 새 마을이 된다. 그래서 놓는 것을 가운데에서 가까운 차례로 늘어놓아 둔다.

/** 문명이 바뀌면(시험 모드) 마을도 다시 놓도록 열쇠에 넣는 차례 */
const FACTION_IDS = Object.keys(FACTIONS);
/** 돌을 까는 길이 닿는 건물. 덫이나 망루로 가는 길은 흙길로 둔다. */
const PAVED = new Set<BuildingType>(['storehouse', 'house', 'workshop', 'barracks', 'market', 'academy', 'stage', 'monument', 'wonder', 'observatory', 'stable', 'siegeyard', 'launchpad', ...WONDER_IDS]);
/** 길 끝, 건물 앞에 놓는 것. 첫 칸은 첫불, 둘째 칸은 그 뒤 시대 */
const AT_DOOR: Partial<Record<BuildingType, [PropKind[], PropKind[]]>> = {
  storehouse: [['cargo'], ['cargo']], market: [['cargo'], ['cargo', 'seat']], house: [['rack'], ['plant']], workshop: [['pile'], ['pile']],
  siegeyard: [['pile'], ['pile']], mine: [['pile'], ['pile']], barracks: [['arms'], ['arms']], stable: [['cargo'], ['cargo']], cookfire: [['seat'], ['seat']],
  academy: [['seat'], ['plant', 'seat']], stage: [['seat'], ['seat', 'plant']], monument: [[], ['plant']], wonder: [[], ['plant', 'plant']], observatory: [[], ['plant', 'seat']],
};
/** 길가에 울타리를 치는 건물과 칸 수 */
const FENCED: Partial<Record<BuildingType, number>> = { house: 2, farm: 3, stable: 3, storehouse: 2 };
/** 마을 가운데에서 이 거리 안의 건물까지만 돌을 깔고, 깐 길을 모두 더해 이 길이를 넘지 않는다. */
const REACH = 60, PAVE_MAX = 260, LAMP_MAX = 22;
/** 바람이 부는 쪽. 구름과 나뭇잎(mood.ts, leaves.ts)과 같은 방향이다: +x로, +z로는 그 절반쯤. 깃발은 모두 이쪽으로 나부낀다. */
const WIND = -Math.atan2(0.45, 1);

const rnd = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const tone = new THREE.Color();

interface Spot { x: number; z: number }
/** 화톳마루에서 건물 하나로 가는 길 */
interface Way { to: Building; /** 길 위의 점을 FINE 간격으로 다시 찍은 것: x, z가 번갈아 든다 */ fine: Float32Array; len: number; from: number; till: number; paved: boolean; n: number }
const FINE = 0.25;
/** 한 덩이로 구운 모양. far는 덩이마다 마을 가운데에서의 거리(가까운 차례), ends는 그 덩이까지의 꼭짓점 수 */
interface Part { mesh: THREE.Mesh; far: Float32Array; ends: Uint32Array }
interface View {
  key: number; era: Era; root: THREE.Group; x: number; z: number; r: number; fire: THREE.Mesh | null; pool: THREE.Mesh | null;
  /** 나부끼는 천: 처음 자리, 흔들리는 방향, 꼭짓점마다 [풀린 정도, 물결의 늦음, 늘어짐] */
  cloth: { mesh: THREE.Mesh; rest: Float32Array; dir: Float32Array; free: Float32Array } | null;
  /** 가까운 차례로 늘어놓은 것들, 깃발이 선 거리, 가장 먼 덩이의 거리 */
  parts: Part[]; flagsAt: number; far: number;
  /** 마지막으로 맞춘 물결의 거리 */
  front: number;
}

/** 여러 모양을 한 덩이로 모은다. */
class Bake {
  private pos: number[] = [];
  private col: number[] = [];
  /** 덩이마다 [가운데에서의 거리, 끝 꼭짓점] */
  private lumps: number[] = [];
  /** (cx, cz)는 마을의 가운데 */
  constructor(private cx: number, private cz: number) {}
  private end(x: number, z: number): void { this.lumps.push(Math.hypot(x - this.cx, z - this.cz), this.pos.length / 3); }
  /** 소품 하나를 놓는다. ry는 소품의 앞(z+)이 볼 방향 */
  put(g: THREE.BufferGeometry | null | undefined, x: number, z: number, ry: number, s = 1, y = heightAt(x, z)): void {
    if (!g) return;
    const p = g.getAttribute('position').array, c = g.getAttribute('color').array, cos = Math.cos(ry) * s, sin = Math.sin(ry) * s;
    for (let i = 0; i < p.length; i += 3) {
      const px = p[i], pz = p[i + 2];
      this.pos.push(x + px * cos + pz * sin, y + p[i + 1] * s, z - px * sin + pz * cos);
      this.col.push(c[i], c[i + 1], c[i + 2]);
    }
    this.end(x, z);
  }
  /** 위를 보는 세모 */
  tri(a: number[], b: number[], c: number[], color: THREE.Color): void {
    const up = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) >= 0;
    this.pos.push(...a, ...(up ? b : c), ...(up ? c : b));
    for (let i = 0; i < 3; i++) this.col.push(color.r, color.g, color.b);
    this.end(a[0], a[2]);
  }
  quad(a: number[], b: number[], c: number[], d: number[], color: THREE.Color): void { this.tri(a, b, c, color); this.tri(a, c, d, color); }
  /** 꼭짓점마다 색이 다른 세모. 색은 [r, g, b] */
  shade(a: number[], b: number[], c: number[], ca: number[], cb: number[], cc: number[]): void { this.pos.push(...a, ...b, ...c); this.col.push(...ca, ...cb, ...cc); this.end(a[0], a[2]); }
  get size(): number { return this.pos.length / 9; }
  /** sorted면 가운데에서 가까운 덩이부터 늘어놓는다. 꼭짓점의 차례를 따로 쓰는 천은 그대로 둔다. */
  part(material: THREE.Material, sorted = true): Part | null {
    if (!this.pos.length) return null;
    const lumps = this.lumps, n = lumps.length / 2, order = Array.from({ length: n }, (_, i) => i);
    if (sorted) order.sort((a, b) => lumps[a * 2] - lumps[b * 2]);
    const pos = new Float32Array(this.pos.length), col = new Float32Array(this.col.length), far = new Float32Array(n), ends = new Uint32Array(n);
    let at = 0;
    order.forEach((i, k) => {
      for (let j = (i ? lumps[i * 2 - 1] : 0) * 3, to = lumps[i * 2 + 1] * 3; j < to; j++) { pos[at] = this.pos[j]; col[at++] = this.col[j]; }
      far[k] = lumps[i * 2]; ends[k] = at / 3;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return { mesh: new THREE.Mesh(g, material), far, ends };
  }
}

/** 화톳마루 둘레 마당의 반지름. 테두리 돌의 너비는 문명이 더한다. */
const PLAZA = reachOf('hall') + 1.6;

/**
 * 풀을 심지 않을 자리(grass.ts가 쓴다). 풀은 건물마다 둥근 테두리(radius) 안만 치우는데, 그것으로는 모자란 곳을 더한다:
 * 화톳마루 둘레의 마당 전체, 그리고 네모난 밑변 가운데 그 원 밖으로 나가는 가장자리와 귀퉁이. 돌바닥과 마루 위로 풀이 솟지 않는다.
 */
export function bareSpots(state: GameState): { x: number; z: number; r: number }[] {
  const out: { x: number; z: number; r: number }[] = [];
  for (const b of state.buildings) {
    if (b.type === 'hall') { out.push({ x: b.pos.x, z: b.pos.z, r: PLAZA + 0.6 }); continue; }
    const { w, d, round } = SIZE[b.type], r0 = BUILDINGS[b.type].radius + 0.75;
    if (round || isBarrier(b.type)) continue;
    // 밑변을 3m쯤의 칸으로 나눠, 원 밖으로 나가는 칸만 작은 원으로 덮는다.
    const nx = Math.ceil(w / 3), nz = Math.ceil(d / 3), cw = w / nx, cd = d / nz, r = Math.hypot(cw, cd) / 2 + 0.4;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const a = (i + 0.5) * cw - w / 2, c = (j + 0.5) * cd - d / 2;
      if (Math.hypot(a, c) + r > r0) out.push({ ...toWorld(b.pos, b.rot, a, c), r });
    }
  }
  return out;
}

export class Town {
  readonly group = new THREE.Group();
  /** 마지막으로 놓은 것의 삼각형 수 (확인용) */
  triangles = 0;
  private views = new Map<number, View>();
  /** 새 시대의 물결이 다 지나갈 때까지 남겨 두는 앞 시대의 마을 */
  private fading = new Map<number, View>();
  /** 그릴 시대. 시대가 바뀔 때 새 모습이 화톳마루에서 물결처럼 퍼지도록 장면이 갈아 끼운다. */
  eraAt: (civ: Civ, at: Vec2) => Era = civ => civ.era;
  private job: { civId: number; steps: Generator<void, View | null, void> } | null = null;
  private fire = new THREE.MeshBasicMaterial({ vertexColors: true });
  private pool = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  private cloth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true, side: THREE.DoubleSide });

  constructor(private solid: THREE.Material) {}

  /** look은 화면 가운데의 땅, clock은 화면 시계(초), night는 0(낮)~1(밤) */
  update(state: GameState, look: THREE.Vector3, camera: THREE.Camera, clock: number, night: number): void {
    void camera;
    // 해가 지면 등불이 켜진다.
    const lit = Math.min(1, Math.max(0, (night - 0.1) / 0.3));
    this.fire.color.setScalar(0.5 + 0.7 * lit);
    this.pool.color.setScalar(0.3 * lit);
    const keys = new Map<number, number>();
    for (const b of state.buildings) keys.set(b.civId, (Math.imul(keys.get(b.civId) ?? 17, 31) + b.id * 2 + (b.progress >= 1 ? 1 : 0)) | 0);
    for (const [id, v] of this.views) if (!keys.has(id)) { this.drop(v); this.views.delete(id); this.fade(id, null); }
    // 놓던 마을이 있으면 한 걸음 더 놓는다. 다 놓으면 옛것과 바꾼다.
    if (this.job) {
      const step = this.job.steps.next();
      if (step.done) {
        const id = this.job.civId, old = this.views.get(id), fresh = step.value;
        // 시대가 바뀌었으면 옛 마을을 바로 치우지 않고, 물결이 지나간 자리부터 새 마을로 바꾼다.
        if (old && fresh && old.era !== fresh.era) this.fade(id, old);
        else if (old) this.drop(old);
        if (fresh) { this.views.set(id, fresh); this.group.add(fresh.root); } else { this.views.delete(id); this.fade(id, null); }
        this.job = null;
      }
    }
    for (const [civId, sum] of keys) {
      const civ = state.civs[civId], key = (Math.imul(sum, 31) + lookEra(civ.era) * 7 + FACTION_IDS.indexOf(civ.factionId) * 101 + (state.landSeed ?? 0)) | 0;
      const v = this.views.get(civId);
      const hall = v ? null : state.buildings.find(b => b.civId === civId && b.type === 'hall');
      if (!v && !hall) continue;
      const x = v ? v.x : hall?.pos.x ?? 0, z = v ? v.z : hall?.pos.z ?? 0, near = Math.hypot(look.x - x, look.z - z) < (v?.r ?? 60) + 150;
      // 보이는 마을만, 한 번에 하나씩 다시 놓는다. 놓는 일은 여러 장면에 나눠 한다.
      if (near && !this.job && (!v || v.key !== key)) this.job = { civId, steps: this.build(state, civId, lookEra(civ.era), key) };
      if (!v) continue;
      const old = this.fading.get(civId), front = old ? this.front(civ, v, Math.max(v.far, old.far) + 1) : Infinity;
      if (old && (front === Infinity || !near)) this.fade(civId, null);
      else if (old) this.light(old, lit, clock, front, false);
      v.root.visible = near;
      if (near) this.light(v, lit, clock, front, true);
    }
  }

  /** 등불과 깃발을 움직이고, 물결이 front까지 온 만큼만 그린다. inside면 물결 안쪽(새 마을), 아니면 바깥쪽(옛 마을)이다. */
  private light(v: View, lit: number, clock: number, front: number, inside: boolean): void {
    if (v.fire) v.fire.visible = lit > 0;
    if (v.pool) v.pool.visible = lit > 0;
    if (v.cloth) { v.cloth.mesh.visible = inside ? front >= v.flagsAt : front < v.flagsAt; if (v.cloth.mesh.visible) this.wave(v.cloth, clock); }
    if (v.front === front) return;
    v.front = front;
    for (const p of v.parts) {
      let lo = 0, hi = p.far.length; // front 안쪽에 있는 덩이의 수
      while (lo < hi) { const mid = (lo + hi) >> 1; if (p.far[mid] <= front) lo = mid + 1; else hi = mid; }
      const cut = lo ? p.ends[lo - 1] : 0, total = p.ends[p.ends.length - 1];
      if (inside) p.mesh.geometry.setDrawRange(0, cut); else p.mesh.geometry.setDrawRange(cut, total - cut);
    }
  }

  /** 새 시대의 물결이 마을 가운데에서 어디까지 갔는가. 다 지나갔거나 물결이 없으면 Infinity */
  private front(civ: Civ, v: View, reach: number): number {
    const at = { x: v.x, z: v.z }, fresh = (d: number) => { at.x = v.x + d; return this.eraAt(civ, at) === civ.era; };
    if (fresh(reach)) return Infinity;
    let lo = 0, hi = reach;
    for (let i = 0; i < 12; i++) { const mid = (lo + hi) / 2; if (fresh(mid)) lo = mid; else hi = mid; }
    return lo;
  }

  /** 앞 시대의 마을을 남겨 두거나(old), 치운다(null). */
  private fade(civId: number, old: View | null): void {
    const before = this.fading.get(civId);
    if (before) this.drop(before);
    if (old) this.fading.set(civId, old); else this.fading.delete(civId);
  }

  private drop(v: View): void {
    this.group.remove(v.root);
    v.root.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  }

  /** 깃발의 천을 바람에 흔든다. */
  private wave(c: NonNullable<View['cloth']>, t: number): void {
    const p = c.mesh.geometry.getAttribute('position') as THREE.BufferAttribute, a = p.array as Float32Array;
    // 바람이 세면 크게 펄럭이고, 잔잔하면 처진다.
    const wind = MOOD.uWind.value, gust = 0.55 + wind * 1.3, droop = 1.25 - wind * 0.6;
    for (let i = 0, n = p.count; i < n; i++) {
      const f = c.free[i * 3], late = c.free[i * 3 + 1], sag = c.free[i * 3 + 2];
      const off = (f * (0.11 * Math.sin(t * 3.1 - late) + 0.05 * Math.sin(t * 5.3 - late * 1.7)) + f * f * 0.1 * Math.sin(t * 0.9 + late * 0.2)) * gust;
      a[i * 3] = c.rest[i * 3] + c.dir[i * 3] * off;
      a[i * 3 + 1] = c.rest[i * 3 + 1] - sag * droop * f * f * (0.75 + 0.25 * Math.sin(t * 1.3 + late));
      a[i * 3 + 2] = c.rest[i * 3 + 2] + c.dir[i * 3 + 2] * off;
    }
    p.needsUpdate = true;
  }

  /** 마을 하나를 놓는다. 한 장면이 끊기지 않도록 2ms쯤 일하고 다음 장면으로 넘긴다. */
  private *build(state: GameState, civId: number, era: LookEra, key: number): Generator<void, View | null, void> {
    let mark = performance.now();
    const pause = function* (): Generator<void, void, void> { if (performance.now() - mark > 2) { yield; mark = performance.now(); } };
    const hall = state.buildings.find(b => b.civId === civId && b.type === 'hall');
    if (!hall) return null;
    const land = shownLand(), look = townLook(state.civs[civId].factionId, era), { props, road } = look;
    const mine = state.buildings.filter(b => b.civId === civId), ways = waysOf(state, hall);
    const hx = hall.pos.x, hz = hall.pos.z;
    const ground = new Bake(hx, hz), things = new Bake(hx, hz), fire = new Bake(hx, hz), pool = new Bake(hx, hz), cloth = new Bake(hx, hz);
    const rest: number[] = [], dir: number[] = [], free: number[] = [];
    // 마당은 화톳마루의 네 귀퉁이까지 두르는 원이다.
    const plaza = PLAZA + (road?.edge?.width ?? 0), half = road ? road.width / 2 : 0.85;

    // 지나다니는 자리. 소품은 여기를 비켜 놓는다. 2m 칸에 나눠 담아 가까운 점만 본다.
    const walked = new Map<number, number[]>(), cell = (x: number, z: number) => Math.floor(x / 2) * 4096 + Math.floor(z / 2);
    for (const w of ways) for (let i = 0; i < w.fine.length; i += 4) { // 0.5m마다 한 점
      const key = cell(w.fine[i], w.fine[i + 1]);
      let list = walked.get(key);
      if (!list) walked.set(key, (list = []));
      list.push(w.fine[i], w.fine[i + 1], w.n);
    }
    const taken: number[] = [];
    /** (x, z)에 반지름 r짜리 소품을 놓아도 되는가. own은 그 소품이 딸린 길 */
    const free_ = (x: number, z: number, r: number, own?: Way): boolean => {
      const p = { x, z };
      if (isBlocked(land, p) || Math.abs(heightAt(x + 0.6, z) - heightAt(x - 0.6, z)) + Math.abs(heightAt(x, z + 0.6) - heightAt(x, z - 0.6)) > 0.7) return false;
      for (const b of state.buildings) { const far = reachOf(b.type) + r + 0.3; if (Math.abs(b.pos.x - x) < far && Math.abs(b.pos.z - z) < far && gap(b, p) < r + 0.25) return false; }
      // 제 길에서는 길 너비만큼, 남의 길에서는 지나갈 틈만큼 비킨다.
      const mineR = (half + r * 0.6) ** 2, otherR = (0.75 + r) ** 2;
      for (let cx = -2; cx <= 2; cx += 2) for (let cz = -2; cz <= 2; cz += 2) {
        const list = walked.get(cell(x + cx, z + cz));
        if (list) for (let i = 0; i < list.length; i += 3) if ((list[i] - x) ** 2 + (list[i + 1] - z) ** 2 < (own && list[i + 2] === own.n ? mineR : otherR)) return false;
      }
      for (let i = 0; i < taken.length; i += 3) if ((taken[i] - x) ** 2 + (taken[i + 1] - z) ** 2 < (taken[i + 2] + r) ** 2) return false;
      return true;
    };
    const place = (kind: PropKind, x: number, z: number, ry: number, r: number, own?: Way, s = 1): boolean => {
      const prop = props[kind];
      if (!prop || !free_(x, z, r, own)) return false;
      things.put(prop.solid, x, z, ry, s); fire.put(prop.glow, x, z, ry, s);
      taken.push(x, z, r);
      return true;
    };

    // 어느 길에 돌을 깔지 고른다. 가까운 건물부터, 다른 건물이나 물에 막히지 않은 길만.
    let total = 0;
    for (const w of [...ways].sort((a, b) => a.len - b.len)) {
      w.from = reach(w, hall, plaza, true); w.till = Math.min(w.len, upTo(w, w.to, 0.05) + 0.35); // 길은 건물의 벽 바로 안쪽에서 끝난다
      if (!road || !PAVED.has(w.to.type) || Math.hypot(w.to.pos.x - hx, w.to.pos.z - hz) > REACH || w.till - w.from < 1 || total + w.till - w.from > PAVE_MAX) continue;
      let clear = true;
      for (let d = w.from; d <= w.till && clear; d += 0.9) { const p = along(w, d); clear = !isBlocked(land, p) && !mine.some(b => b !== hall && b !== w.to && gap(b, p) < half + 0.2); }
      if (clear) { w.paved = true; total += w.till - w.from; }
      yield* pause();
    }

    // 마당과 길
    if (road) {
      // 안쪽 끝은 화톳마루 밑에 숨는다. 돌 한 장이 너무 길어지지 않게 고리를 나눈다.
      const r0 = Math.min(SIZE.hall.w, SIZE.hall.d) / 2 - 0.8, r1 = plaza - (road.edge?.width ?? 0), rings = Math.max(road.lanes > 1 ? 2 : 1, Math.round((r1 - r0) / 1.7)), n = 40;
      // 돌길이 나가는 쪽. 마당의 테두리는 여기서 끊는다.
      const exits = ways.filter(w => w.paved).map(w => { const p = along(w, w.from); return Math.atan2(p.x - hx, p.z - hz); });
      const shut = (a: number) => exits.every(e => Math.abs(Math.atan2(Math.sin(a - e), Math.cos(a - e))) > (half + (road.edge?.width ?? 0)) / plaza + 0.03);
      for (let j = 0; j < rings; j++) for (let i = 0; i < n; i++) {
        const a0 = ((i + (j % 2) * 0.5) / n) * Math.PI * 2, a1 = a0 + (Math.PI * 2) / n, q0 = r0 + ((r1 - r0) * j) / rings, q1 = r0 + ((r1 - r0) * (j + 1)) / rings;
        const at = (a: number, r: number) => { const x = hx + Math.sin(a) * r, z = hz + Math.cos(a) * r; return [x, heightAt(x, z) + 0.05, z]; };
        ground.quad(at(a0, q0), at(a1, q0), at(a1, q1), at(a0, q1), stoneTone(road, civId * 91 + j * 37 + i));
      }
      if (road.edge) for (let i = 0; i < n; i++) {
        const a0 = (i / n) * Math.PI * 2, a1 = a0 + (Math.PI * 2) / n, e = road.edge;
        if (!shut((a0 + a1) / 2)) continue;
        const at = (a: number, r: number, up: number) => { const x = hx + Math.sin(a) * r, z = hz + Math.cos(a) * r; return [x, heightAt(x, z) + 0.05 + up, z]; };
        tone.set(e.color).multiplyScalar(0.94 + rnd(i + civId) * 0.1);
        if (e.rise) { ground.quad(at(a0, r1, 0), at(a1, r1, 0), at(a1, r1 + e.width * 0.4, e.rise), at(a0, r1 + e.width * 0.4, e.rise), tone); ground.quad(at(a0, r1 + e.width * 0.4, e.rise), at(a1, r1 + e.width * 0.4, e.rise), at(a1, r1 + e.width, -0.04), at(a0, r1 + e.width, -0.04), tone); }
        else ground.quad(at(a0, r1, 0.004), at(a1, r1, 0.004), at(a1, r1 + e.width, 0.004), at(a0, r1 + e.width, 0.004), tone);
      }
      let n2 = 0;
      for (const w of ways) if (w.paved) { pave(ground, w, road, 0.056 + (n2++ % 7) * 0.005, w.to.id, w.from - 0.7); yield* pause(); }
    }

    // 길가: 등불, 돌, 울타리, 건물 앞의 소품
    const lamps: number[] = [];
    let turn = 0;
    for (const w of ways) {
      yield* pause();
      const id = w.to.id, side = id % 2 ? 1 : -1, near = Math.hypot(w.to.pos.x - hx, w.to.pos.z - hz) <= REACH;
      if (w.till - w.from < 1.5 || !near) continue;
      if (w.paved && look.lampEvery) for (let d = w.from + 2.2 + rnd(id) * 2, q = turn++ % 2 ? 1 : -1; d < w.till - 1.5 && lamps.length < LAMP_MAX * 2; d += look.lampEvery, q = -q) {
        const p = beside(w, d, q * (half + 0.55));
        if (lamps.some((v, i) => i % 2 === 0 && (v - p.x) ** 2 + (lamps[i + 1] - p.z) ** 2 < 36) || !place('lamp', p.x, p.z, p.ry + (q > 0 ? Math.PI : 0), 0.3, w)) continue;
        lamps.push(p.x, p.z);
      }
      // 길가 돌: 첫불에는 흙길을 따라 드문드문, 돌터에는 자갈길 양옆에 나란히, 큰길에는 길 어귀에 하나
      if (PAVED.has(w.to.type)) {
        if (era === 2) { if (w.paved) { const p = beside(w, w.from + 1.1, -side * (half + 0.6)); place('stone', p.x, p.z, p.ry + (side > 0 ? 0 : Math.PI), 0.3, w); } }
        else if (era === 1) { // 자갈길 양옆에 돌을 나란히 박는다.
          if (w.paved) for (let d = w.from + 0.5, i = 0; d < w.till - 0.4; d += 1.9, i++) for (const q of [-1, 1]) {
            const p = beside(w, d, q * (half + 0.1));
            place('stone', p.x, p.z, p.ry, 0.16, w, 0.85 + rnd(id * 5 + i * 2 + q) * 0.3);
          }
        } else for (let d = w.from + 0.8 + rnd(id + 5) * 1.5, q = side, i = 0; d < w.till - 0.6; d += 3.6, q = -q, i++) {
          const p = beside(w, d, q * (half + 0.12 + rnd(id * 3 + i) * 0.18));
          place('stone', p.x, p.z, rnd(id + i * 7) * 6.3, 0.16, w, 0.75 + rnd(id * 5 + i) * 0.55);
        }
      }
      // 건물 앞: 길이 건물에 닿는 곳의 양옆
      const door = upTo(w, w.to, 0.95), kinds = AT_DOOR[w.to.type]?.[era ? 1 : 0] ?? [];
      kinds.forEach((kind, i) => {
        const q = i % 2 ? -side : side;
        for (const back of [0, 0.9, 1.8]) { const p = beside(w, door - back - i * 0.3, q * (half + 0.85)); if (place(kind, p.x, p.z, p.ry + (q > 0 ? Math.PI : 0), kind === 'cargo' || kind === 'pile' ? 0.62 : 0.5, w)) break; }
      });
      // 울타리: 길을 따라 몇 칸
      const cells = FENCED[w.to.type] ?? 0;
      for (const q of w.to.type === 'farm' ? [side, -side] : cells ? [-side] : []) for (let i = 0; i < cells; i++) {
        const p = beside(w, door - 1.9 - i * 1.4, q * (half + 1.05));
        if (door - 1.9 - i * 1.4 < w.from + 1 || !place('fence', p.x, p.z, p.ry + (q > 0 ? Math.PI : 0), 0.42, w)) break;
      }
    }

    yield* pause();
    // 마당 둘레: 깃발과 걸상, 화분. 길이 나가는 쪽은 비운다.
    if (road) {
      const open = (a: number) => ways.every(w => { const p = along(w, Math.min(w.len, plaza)), d = Math.atan2(p.x - hx, p.z - hz) - a; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) > 0.42; });
      const main = ways.filter(w => w.paved).slice(0, era === 2 ? 2 : 1).map(w => { const p = along(w, Math.min(w.len, plaza)); return Math.atan2(p.x - hx, p.z - hz); });
      const flags = main.length ? main.flatMap(a => [a - 0.5, a + 0.5]) : [-0.55, 0.55];
      for (const a of flags) {
        const x = hx + Math.sin(a) * (plaza + 0.45), z = hz + Math.cos(a) * (plaza + 0.45);
        if (!look.banner || !place('pole', x, z, a, 0.3)) continue;
        flag(cloth, rest, dir, free, look.banner, x, heightAt(x, z), z, a, rnd(x + z) * 6);
      }
      const around: PropKind[] = era === 2 ? ['seat', 'plant', 'seat', 'plant'] : ['seat', 'seat'];
      for (let i = 0, put = 0; i < 12 && put < around.length; i++) {
        const a = 0.9 + i * 0.524 * 1.7, x = hx + Math.sin(a) * (plaza + 0.6), z = hz + Math.cos(a) * (plaza + 0.6);
        if (open(a) && place(around[put], x, z, a + Math.PI, 0.55)) put++;
      }
    }

    // 등불 아래 땅에 비치는 빛
    for (let i = 0; i < lamps.length; i += 2) {
      const x = lamps[i], z = lamps[i + 1], c = [x, heightAt(x, z) + 0.14, z], warm = [1, 0.62, 0.3], dark = [0, 0, 0];
      for (let k = 0; k < 8; k++) {
        const at = (j: number) => { const a = (j / 8) * Math.PI * 2, px = x + Math.sin(a) * 3.6, pz = z + Math.cos(a) * 3.6; return [px, heightAt(px, pz) + 0.14, pz]; };
        pool.shade(c, at(k), at(k + 1), warm, dark, dark);
      }
    }

    yield;
    const root = new THREE.Group(), parts: Part[] = [], add = (b: Bake, material: THREE.Material, cast: boolean, receive: boolean, sorted = true) => {
      const part = b.part(material, sorted);
      if (!part) return null;
      part.mesh.castShadow = cast; part.mesh.receiveShadow = receive; root.add(part.mesh);
      if (sorted) parts.push(part);
      return part.mesh;
    };
    add(ground, this.solid, false, true); add(things, this.solid, true, true);
    const f = add(fire, this.fire, false, false), p = add(pool, this.pool, false, false), c = add(cloth, this.cloth, true, false, false);
    if (p) p.renderOrder = 1;
    if (c) c.frustumCulled = false;
    this.triangles = ground.size + things.size + fire.size + pool.size + cloth.size;
    let r = 12;
    for (const w of ways) if (w.paved || Math.hypot(w.to.pos.x - hx, w.to.pos.z - hz) <= REACH) r = Math.max(r, Math.hypot(w.to.pos.x - hx, w.to.pos.z - hz) + 6);
    const flagsAt = plaza + 0.45, far = Math.max(flagsAt, ...parts.map(q => q.far[q.far.length - 1]));
    return { key, era, root, x: hx, z: hz, r, fire: f, pool: p, cloth: c ? { mesh: c, rest: new Float32Array(rest), dir: new Float32Array(dir), free: new Float32Array(free) } : null, parts, flagsAt, far, front: Infinity };
  }
}

/** 화톳마루에서 나가는 길을 건물마다 하나씩 가른다. 땅에 그리는 흙길(terrain.ts의 pathSpots)과 같은 자리다. */
function waysOf(state: GameState, hall: Building): Way[] {
  const halls = state.buildings.filter(b => b.type === 'hall'), ways: Way[] = [];
  let pts: Spot[] | null = null;
  const close = () => {
    if (!pts || pts.length < 2) return;
    const end = pts[pts.length - 1], to = state.buildings.find(b => b.civId === hall.civId && Math.abs(b.pos.x - end.x) < 1e-3 && Math.abs(b.pos.z - end.z) < 1e-3);
    if (!to) return;
    const at = [0];
    for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
    const len = at[at.length - 1], count = Math.max(2, Math.ceil(len / FINE) + 1), fine = new Float32Array(count * 2);
    for (let k = 0, i = 1; k < count; k++) {
      const d = Math.min(len, k * FINE);
      while (i < at.length - 1 && at[i] < d) i++;
      const t = (d - at[i - 1]) / (at[i] - at[i - 1] || 1);
      fine[k * 2] = pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t; fine[k * 2 + 1] = pts[i - 1].z + (pts[i].z - pts[i - 1].z) * t;
    }
    ways.push({ to, fine, len, from: 0, till: 0, paved: false, n: ways.length });
  };
  for (const p of pathSpots(state)) {
    const h = halls.find(b => Math.abs(b.pos.x - p.x) < 1e-4 && Math.abs(b.pos.z - p.z) < 1e-4);
    if (h) { close(); pts = h === hall ? [] : null; }
    pts?.push(p);
  }
  close();
  return ways;
}

const here = { x: 0, z: 0, tx: 0, tz: 0 };
/** 길을 따라 d만큼 간 자리와 그곳의 방향. 돌려주는 것은 늘 같은 그릇이니 바로 읽어 쓴다. */
function along(w: Way, d: number): { x: number; z: number; tx: number; tz: number } {
  const f = w.fine, last = f.length / 2 - 2, v = Math.min(w.len, Math.max(0, d)) / FINE, i = Math.min(last, Math.floor(v)), t = Math.min(1, v - i);
  const ax = f[i * 2], az = f[i * 2 + 1], dx = f[i * 2 + 2] - ax, dz = f[i * 2 + 3] - az, span = Math.hypot(dx, dz) || 1;
  here.x = ax + dx * t; here.z = az + dz * t; here.tx = dx / span; here.tz = dz / span;
  return here;
}
/** 길에서 옆으로 side만큼 비켜난 자리. ry는 길 쪽을 등지지 않고 길을 따라 보는 방향 */
function beside(w: Way, d: number, side: number): { x: number; z: number; ry: number } {
  const p = along(w, d);
  return { x: p.x + p.tz * side, z: p.z - p.tx * side, ry: Math.atan2(p.tz, -p.tx) };
}
/** 길이 건물 b의 가운데에서 r만큼 떨어지는 곳까지의 거리. out이면 나가는 쪽에서, 아니면 들어가는 쪽에서 잰다. */
function reach(w: Way, b: Building, r: number, out: boolean): number {
  const far = (d: number) => { const p = along(w, d); return Math.hypot(p.x - b.pos.x, p.z - b.pos.z); };
  if (out) { for (let d = 0; d <= w.len; d += FINE) if (far(d) >= r) return d; return w.len; }
  for (let d = w.len; d >= 0; d -= FINE) if (far(d) >= r) return d;
  return 0;
}

/** 길이 건물 b의 겉에서 g만큼 떨어지는 곳까지의 거리. 들어가는 쪽에서 잰다. */
function upTo(w: Way, b: Building, g: number): number {
  for (let d = w.len; d >= 0; d -= FINE) { const p = along(w, d); if (gap(b, p) >= g) return d; }
  return 0;
}

function stoneTone(road: Road, n: number): THREE.Color {
  return tone.set(road.tones[Math.floor(rnd(n) * road.tones.length) % road.tones.length]).multiplyScalar(0.93 + rnd(n + 0.5) * 0.14);
}

/** 길 하나에 돌을 깐다. 줄마다 이음매를 어긋나게 놓는다. */
function pave(bake: Bake, w: Way, road: Road, lift: number, seed: number, from: number): void {
  const half = road.width / 2, lane = road.width / road.lanes;
  const at = (d: number, side: number, up = 0) => { const p = along(w, d), x = p.x + p.tz * side, z = p.z - p.tx * side; return [x, heightAt(x, z) + lift + up, z]; };
  for (let j = 0; j < road.lanes; j++) {
    const s0 = -half + j * lane, s1 = s0 + lane;
    for (let d = from - (j % 2 ? road.course / 2 : 0), n = 0; d < w.till; d += road.course, n++) {
      const a = Math.max(from, d), b = Math.min(w.till, d + road.course);
      if (b - a > 0.04) bake.quad(at(a, s0), at(a, s1), at(b, s1), at(b, s0), stoneTone(road, seed * 13 + j * 101 + n));
    }
  }
  const e = road.edge;
  if (e) for (const q of [-1, 1]) for (let d = w.from, n = 0; d < w.till; d += 1.7, n++) {
    const b = Math.min(w.till, d + 1.7), s0 = q * half, s1 = q * (half + e.width * 0.4), s2 = q * (half + e.width);
    tone.set(e.color).multiplyScalar(0.94 + rnd(seed + n * 3 + q) * 0.1);
    if (e.rise) { bake.quad(at(d, s0), at(d, s1, e.rise), at(b, s1, e.rise), at(b, s0), tone); bake.quad(at(d, s1, e.rise), at(d, s2, -0.04), at(b, s2, -0.04), at(b, s1, e.rise), tone); }
    else bake.quad(at(d, s0, 0.004), at(d, s2, 0.004), at(b, s2, 0.004), at(b, s0, 0.004), tone);
  }
}

/** 깃발의 천. hang이면 가로대에 드리워 앞뒤로 흔들리고, 아니면 바람 부는 쪽으로 나부낀다. */
function flag(bake: Bake, rest: number[], dir: number[], free: number[], b: Banner, x: number, y: number, z: number, face: number, phase: number): void {
  const ry = b.hang ? face : WIND, cos = Math.cos(ry), sin = Math.sin(ry), streamer = !b.hang && b.fly > b.drop;
  const nu = b.hang ? 1 : streamer ? b.bands.length : 2, nv = streamer ? 1 : b.bands.length;
  // 천 위의 한 점: u는 옆으로(0~1), v는 아래로(0~1)
  const point = (u: number, v: number) => {
    const lx = b.hang ? (u - 0.5) * b.fly : 0.04 + u * b.fly, ly = b.top - v * b.drop, lz = b.hang ? 0.05 : 0, f = b.hang ? v : u;
    return { p: [x + lx * cos + lz * sin, y + ly, z - lx * sin + lz * cos], f, late: phase + (b.hang ? v * 2.2 : u * 4.4 + v * 1.1), sag: streamer ? 0.85 : 0 };
  };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const c = tone.set(b.bands[streamer ? i : j]), q = [point(i / nu, j / nv), point((i + 1) / nu, j / nv), point((i + 1) / nu, (j + 1) / nv), point(i / nu, (j + 1) / nv)];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      rest.push(...q[k].p); dir.push(sin, 0, cos); free.push(q[k].f, q[k].late, q[k].sag);
    }
    bake.shade(q[0].p, q[1].p, q[2].p, [c.r, c.g, c.b], [c.r, c.g, c.b], [c.r, c.g, c.b]);
    bake.shade(q[0].p, q[2].p, q[3].p, [c.r, c.g, c.b], [c.r, c.g, c.b], [c.r, c.g, c.b]);
  }
}
