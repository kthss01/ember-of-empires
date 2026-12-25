import * as THREE from 'three';
import { SIZE } from '../sim/config';
import type { Task } from '../sim/build';
import type { PlaceIssue } from '../sim/territory';
import type { BuildingType, GameState, ResourceNode, Vec2 } from '../sim/types';
import { heightAt } from './terrain';

/** 놓으려는 한 채. 성벽을 끌 때는 여러 칸이다. */
export interface PlaceSpot { at: Vec2; rot: number; issue: PlaceIssue | null; /** 덤을 주고받을 이웃의 자리 */ ties?: Vec2[] }

const SEG = 40, OK = new THREE.Color('#b9f28c'), BAD = new THREE.Color('#ff5a3c'), CLEAR = new THREE.Color('#ffd36b'), MAX = 60;
const ghostMat = (c: THREE.Color) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.5, depthWrite: false });

/** 짓는 곳의 일감: 지금 맡은 것은 크게 뛰는 고리, 하다 만 것은 작은 고리, 끝난 것은 작은 초록 점 */
export interface TaskView { tasks: Task[]; mine: number; now: number }

/** 건설 미리 보기: 반투명한 건물, 밑변의 띠, 걸리는 귀퉁이와 건물과 돌(붉은색), 치워질 나무와 풀(노란색) */
export class Placing {
  readonly group = new THREE.Group();
  private ghosts: THREE.Mesh[] = [];
  private mats = { ok: ghostMat(OK), bad: ghostMat(BAD) };
  private pos = new THREE.BufferAttribute(new Float32Array(MAX * (SEG + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage);
  private col = new THREE.BufferAttribute(new Float32Array(MAX * (SEG + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage);
  private lines: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private rings = 0;

  constructor() {
    const g = new THREE.BufferGeometry(), idx: number[] = [];
    for (let r = 0; r < MAX; r++) for (let i = 0; i < SEG; i++) { const o = (r * (SEG + 1) + i) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    g.setAttribute('position', this.pos); g.setAttribute('color', this.col); g.setIndex(idx);
    this.lines = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
    this.lines.frustumCulled = false; this.lines.renderOrder = 5;
    this.group.add(this.lines); this.group.visible = false;
  }

  /** 땅에 붙는 띠 하나. 네모면 반 너비 a와 반 깊이 c, 둥글면 a가 반지름이다. */
  private ring(at: Vec2, rot: number, a: number, c: number, round: boolean, wide: number, color: THREE.Color): void {
    if (this.rings >= MAX) return;
    const cos = Math.cos(rot), sin = Math.sin(rot), base = this.rings++ * (SEG + 1) * 2;
    for (let i = 0; i <= SEG; i++) {
      const t = (i / SEG) * Math.PI * 2, x = Math.cos(t), z = Math.sin(t), m = round ? 1 : 1 / Math.max(Math.abs(x), Math.abs(z));
      for (let k = 0; k < 2; k++) {
        const u = x * m * (a + k * wide), w = z * m * (c + k * wide), px = at.x + u * cos + w * sin, pz = at.z - u * sin + w * cos;
        this.pos.setXYZ(base + i * 2 + k, px, heightAt(px, pz) + 0.14, pz); this.col.setXYZ(base + i * 2 + k, color.r, color.g, color.b);
      }
    }
  }
  /** 두 자리를 잇는 곧은 띠 */
  private bar(a: Vec2, b: Vec2, wide: number, color: THREE.Color): void {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    if (this.rings >= MAX || d < 0.1) return;
    const nx = (-(b.z - a.z) / d) * wide / 2, nz = ((b.x - a.x) / d) * wide / 2, base = this.rings++ * (SEG + 1) * 2;
    for (let i = 0; i <= SEG; i++) for (let k = 0; k < 2; k++) {
      const t = i / SEG, s = k ? 1 : -1, px = a.x + (b.x - a.x) * t + nx * s, pz = a.z + (b.z - a.z) * t + nz * s;
      this.pos.setXYZ(base + i * 2 + k, px, heightAt(px, pz) + 0.3, pz); this.col.setXYZ(base + i * 2 + k, color.r, color.g, color.b);
    }
  }
  private around(type: BuildingType, at: Vec2, rot: number, out: number, wide: number, color: THREE.Color): void {
    const { w, d, round } = SIZE[type]; this.ring(at, rot, w / 2 + out, d / 2 + out, !!round, wide, color);
  }

  show(type: BuildingType | null, model: THREE.BufferGeometry | null, state: GameState, spots: PlaceSpot[], clears: ResourceNode[], work: TaskView | null): void {
    this.rings = 0; this.group.visible = (!!type && spots.length > 0) || !!work;
    if (!this.group.visible) return;
    if (type && model) this.preview(type, model, state, spots, clears);
    else { for (const m of this.ghosts) m.visible = false; if (work) this.tasks(work); }
    this.lines.geometry.setDrawRange(0, this.rings * SEG * 6); this.pos.needsUpdate = this.col.needsUpdate = true;
  }
  private tasks({ tasks, mine, now }: TaskView): void {
    tasks.forEach((t, i) => {
      if (t.done >= 1) { this.ring(t.at, 0, 0, 0, true, 0.22, OK); return; }
      if (i !== mine && t.done <= 0) return; // 다음 할 일은 하나만 빛난다.
      const r = i === mine ? 0.62 + 0.07 * Math.sin(now * 5) : 0.42;
      this.ring(t.at, 0, r, r, true, i === mine ? 0.16 : 0.09, CLEAR);
      if (t.done > 0) this.ring(t.at, 0, 0, 0, true, r * Math.sqrt(t.done), CLEAR); // 안쪽이 차오른다.
    });
  }
  private preview(type: BuildingType, model: THREE.BufferGeometry, state: GameState, spots: PlaceSpot[], clears: ResourceNode[]): void {
    while (this.ghosts.length < spots.length) { const m = new THREE.Mesh(model, this.mats.ok); this.ghosts.push(m); this.group.add(m); }
    this.ghosts.forEach((m, i) => {
      const s = spots[i]; m.visible = !!s;
      if (!s) return;
      m.geometry = model; m.material = s.issue ? this.mats.bad : this.mats.ok;
      m.position.set(s.at.x, heightAt(s.at.x, s.at.z) + 0.05, s.at.z); m.rotation.y = s.rot;
      this.around(type, s.at, s.rot, 0, 0.16, s.issue ? BAD : OK);
    });
    for (const s of spots) if (!s.issue) for (const to of s.ties ?? []) this.bar(s.at, to, 0.35, CLEAR);
    // 여러 칸이 같은 것에 걸리면 한 번만 두른다.
    const homes = new Set(spots.flatMap(s => s.issue?.buildings ?? [])), rocks = new Set(spots.flatMap(s => s.issue?.nodes ?? []));
    for (const s of spots) for (const p of s.issue?.corners ?? []) this.ring(p, 0, 0, 0, true, 0.85, BAD);
    for (const b of state.buildings) if (homes.has(b.id)) this.around(b.type, b.pos, b.rot, 0.2, 0.4, BAD);
    for (const n of state.nodes) if (rocks.has(n.id)) this.ring(n.pos, 0, 1, 1, true, 0.4, BAD);
    for (const n of clears) this.ring(n.pos, 0, 0.7, 0.7, true, 0.22, CLEAR);
  }
}
