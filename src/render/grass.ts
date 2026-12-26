import * as THREE from 'three';
import { BUILDINGS, WORLD } from '../sim/config';
import { G, groundAt } from '../sim/land';
import type { GameState } from '../sim/types';
import { Flora } from './flora';
import { grey, Leaves, rnd, windy } from './leaves';
import { groundTone, heightAt, pathSpots, shownLand } from './terrain';
import { bareSpots } from './town';

// 땅을 덮는 낮은 풀. 들꽃과 풀숲, 돌은 flora.ts가 맡는다. 보기용이라 게임 규칙에는 영향이 없다.
const CHUNK = 16, SIDE = Math.ceil(WORLD / CHUNK), PER_CHUNK = 760;
/** 풀이 작아지기 시작하는 거리와 사라지는 거리. 절반은 가까이에만 심어 먼 곳을 가볍게 한다. */
const FAR = [25, 37], NEAR = [11, 20];

/** 낮은 풀 한 포기. 색은 심는 땅에서 가져온다. */
function turf(seed: number): THREE.BufferGeometry {
  const l = new Leaves();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + seed, r = 0.05 + rnd(i, seed) * 0.29, k = rnd(i, seed + 5);
    l.blade(Math.cos(a) * r, Math.sin(a) * r, 0.15 + k * 0.19, 0.024 + k * 0.01, a * 1.7, 0.07 + rnd(i, seed + 9) * 0.14, grey(0.74), grey(1.08 + k * 0.3));
  }
  return l.build();
}

interface Patch { mesh: THREE.InstancedMesh; reach: number; half: number; x: number; z: number; key: string; spots: Spot[] }
export interface Clear { x: number; z: number; r: number }
const away = (p: { x: number; z: number; half: number }, look: THREE.Vector3) => Math.hypot(Math.max(0, Math.abs(p.x - look.x) - p.half), Math.max(0, Math.abs(p.z - look.z) - p.half));
interface Spot { x: number; z: number; turn: number; size: number; tone: THREE.Color | null }
/** 칸의 종류마다 풀이 자라는 정도 */
const LUSH: number[] = [];
LUSH[G.field] = 1; LUSH[G.forest] = 0.13; LUSH[G.rock] = 0.13; LUSH[G.hill] = 0.22; LUSH[G.shore] = 0.06; LUSH[G.road] = 0.05; LUSH[G.bridge] = LUSH[G.ford] = LUSH[G.water] = LUSH[G.cliff] = 0;
const lushAt = (x: number, z: number): number => LUSH[groundAt(shownLand(), { x, z })];

export class Grass {
  readonly group = new THREE.Group();
  private look = { value: new THREE.Vector3() };
  private flora = new Flora(this.look);
  /** 가까운 구역만 심고 멀어지면 치운다. */
  private plots = new Map<number, Patch[]>();
  private waiting: Patch[] = [];
  private clear: Clear[] = [];
  private key = '';
  private layers = [FAR, NEAR].map(([a, b]) => ({ mat: windy(this.look, a, b, false, true), reach: b }));
  private kinds = [turf(1), turf(4)];

  constructor() { this.group.add(this.flora.group); }

  /** 새 땅에 맞춰 처음부터 다시 심는다. */
  use(): void {
    for (const p of [...this.plots.values()].flat()) this.drop(p);
    this.plots.clear(); this.waiting = []; this.key = '';
    this.flora.use();
  }

  /** 한 구역의 낮은 풀을 고른다. */
  private sow(i: number): Patch[] {
    const x = ((i % SIDE) + 0.5) * CHUNK - WORLD / 2, z = (Math.floor(i / SIDE) + 0.5) * CHUNK - WORLD / 2, halves: Spot[][] = [[], []];
    for (let j = 0; j < PER_CHUNK; j++) {
      const n = i * PER_CHUNK + j, px = x + (rnd(n, 1) - 0.5) * CHUNK, pz = z + (rnd(n, 2) - 0.5) * CHUNK, lush = lushAt(px, pz);
      // 군데군데 성기게 비워 풀이 뭉쳐 자란 듯 보이게 한다.
      const thick = 0.5 + 0.5 * Math.sin(px * 0.42 + Math.sin(pz * 0.31) * 2) * Math.cos(pz * 0.37 + px * 0.13);
      if (!lush || rnd(n, 3) > (0.5 + thick * 0.65) * lush) continue;
      halves[j % 2].push({ x: px, z: pz, turn: rnd(n, 4) * 6.283, size: 0.7 + thick * 0.4 + rnd(n, 5) * 0.35, tone: groundTone(px, pz, new THREE.Color()) });
    }
    return this.layers.map((l, k) => this.patch(this.kinds[(i + k) % 2], l.mat, halves[k], x, z, l.reach, CHUNK / 2));
  }
  private patch(geo: THREE.BufferGeometry, mat: THREE.Material, spots: Spot[], x: number, z: number, reach: number, half: number): Patch {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length));
    mesh.receiveShadow = true; mesh.count = 0;
    this.group.add(mesh);
    return { mesh, reach, half, x, z, key: '-', spots };
  }
  private drop(p: Patch): void { this.group.remove(p.mesh); p.mesh.dispose(); p.spots = []; }

  /** rich는 화면의 넉넉함 0~1. 낮으면 풀을 성기게 그린다. */
  update(state: GameState, look: THREE.Vector3, camera: THREE.Camera, rich: number): void {
    this.look.value.copy(look);
    const key = state.buildings.map(b => `${b.id}${b.progress >= 1 ? '!' : ''}`).join(), first = !this.key;
    if (key !== this.key) this.replan(state, look, key);
    // 걸어가는 쪽의 구역을 미리 심고, 지나온 구역은 치운다.
    const cx = Math.floor((look.x + WORLD / 2) / CHUNK), cz = Math.floor((look.z + WORLD / 2) / CHUNK), r = Math.ceil((FAR[1] + 10) / CHUNK);
    for (const [i, list] of this.plots) if (away(list[0], look) > FAR[1] + 28) { list.forEach(p => this.drop(p)); this.plots.delete(i); }
    const from = performance.now(), busy = () => !first && performance.now() - from > 2;
    for (let z = Math.max(0, cz - r); z <= Math.min(SIDE - 1, cz + r); z++) for (let x = Math.max(0, cx - r); x <= Math.min(SIDE - 1, cx + r); x++) {
      const i = z * SIDE + x;
      if (this.plots.has(i) || busy() || away({ x: (x + 0.5) * CHUNK - WORLD / 2, z: (z + 0.5) * CHUNK - WORLD / 2, half: CHUNK / 2 }, look) > FAR[1] + 8) continue;
      const list = this.sow(i);
      this.plots.set(i, list); list.forEach(p => this.plant(p));
    }
    // 한꺼번에 다시 심으면 화면이 잠깐 멈추므로 가까운 곳부터 조금씩 심는다.
    while (this.waiting.length && !busy()) this.plant(this.waiting.pop()!);
    for (const list of this.plots.values()) list.forEach((c, k) => { c.mesh.visible = away(c, look) < c.reach && (rich > 0.5 || k === 0); });
    this.flora.update(look, camera, rich);
  }

  private replan(state: GameState, look: THREE.Vector3, key: string): void {
    this.key = key;
    // 건물이 들어선 자리와 흙길의 풀은 치운다.
    this.clear = [...state.buildings.map(b => ({ x: b.pos.x, z: b.pos.z, r: BUILDINGS[b.type].radius + 0.75 })), ...bareSpots(state), ...pathSpots(state)];
    this.flora.keepClear(this.clear);
    this.waiting = [...this.plots.values()].flat().sort((a, b) => away(b, look) - away(a, look));
  }

  private plant(p: Patch): void {
    if (!p.spots.length) return;
    const room = p.half + 2; // 포기가 구역 밖으로 조금 나갈 수 있다
    const clear = this.clear.filter(s => Math.abs(s.x - p.x) < room + s.r && Math.abs(s.z - p.z) < room + s.r), key = clear.map(s => `${s.x.toFixed(1)},${s.z.toFixed(1)}`).join();
    if (key === p.key) return;
    p.key = key;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3();
    let n = 0;
    for (const s of p.spots) {
      if (clear.some(c => (c.x - s.x) ** 2 + (c.z - s.z) ** 2 < c.r * c.r)) continue;
      p.mesh.setMatrixAt(n, m.compose(at.set(s.x, heightAt(s.x, s.z) - 0.03, s.z), q.setFromAxisAngle(up, s.turn), size.setScalar(s.size)));
      if (s.tone) p.mesh.setColorAt(n, s.tone);
      n++;
    }
    p.mesh.count = n;
    p.mesh.instanceMatrix.needsUpdate = true;
    if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true;
    p.mesh.computeBoundingSphere();
  }
}
