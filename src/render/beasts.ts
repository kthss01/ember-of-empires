import * as THREE from 'three';
import type { GameState, Unit, UnitKind } from '../sim/types';
import { Kit, type P3 } from './kit';
import { sweep } from './sculpt';
import { heightAt } from './terrain';

// 들짐승. 앞은 z+이고 몸통, 머리, 다리, 꼬리를 따로 움직인다.
export type BeastKind = 'deer' | 'boar' | 'wolf';
export const isBeast = (kind: UnitKind): kind is BeastKind => kind === 'deer' || kind === 'boar' || kind === 'wolf';
interface Body { torso: THREE.BufferGeometry; head: THREE.BufferGeometry; fore: THREE.BufferGeometry; hind: THREE.BufferGeometry; tail: THREE.BufferGeometry; /** 목이 붙은 자리 */ neck: P3; /** 어깨와 엉덩이 [좌우, 높이, 앞뒤] */ shoulder: P3; hip: P3; rump: P3; /** 한 걸음의 빠르기 */ pace: number }
const make = (f: (k: Kit) => void) => { const k = new Kit(); f(k); return k.build().solid; };
const eyes = (k: Kit, x: number, y: number, z: number, r: number, c = '#17120f') => { for (const s of [-1, 1]) k.add(new THREE.IcosahedronGeometry(r, 0).translate(s * x, y, z), c); };
const bulge = (t: number, a: number, b: number) => a + b * Math.sin(Math.PI * Math.min(1, Math.max(0, t)));

function deer(): Body {
  const coat = '#a8703f', pale = '#e2c79c', dark = '#5b3c26', horn = '#d3bd94';
  return {
    torso: make(k => {
      k.add(sweep([[0, 0.96, -0.56], [0, 0.98, -0.3], [0, 0.93, 0.1], [0, 0.98, 0.5]], t => [bulge(0.15 + t * 0.72, 0.08, 0.13), bulge(0.15 + t * 0.72, 0.09, 0.15)], 9, 9), coat);
      k.add(sweep([[0, 0.83, -0.32], [0, 0.78, 0.05], [0, 0.83, 0.38]], t => [bulge(t, 0.03, 0.09), bulge(t, 0.02, 0.05)], 7, 5), pale);
      for (const [x, y, z] of [[0.17, 1.08, -0.3], [0.19, 1.02, -0.1], [0.18, 1.1, 0.02], [0.18, 1.04, 0.2], [0.16, 1.12, -0.16]]) for (const s of [-1, 1]) k.add(new THREE.IcosahedronGeometry(0.026, 0).translate(s * x, y, z), pale);
    }),
    head: make(k => {
      k.add(sweep([[0, -0.08, -0.08], [0, 0.2, 0.1], [0, 0.46, 0.2]], t => [0.13 - 0.055 * t, 0.16 - 0.075 * t], 8, 5), coat);
      k.add(sweep([[0, 0.52, 0.13], [0, 0.5, 0.28], [0, 0.42, 0.48]], t => [0.082 - 0.035 * t, 0.092 - 0.045 * t], 8, 4), coat).box(0.07, 0.05, 0.05, dark, 0, 0.395, 0.475);
      eyes(k, 0.074, 0.53, 0.27, 0.02);
      for (const s of [-1, 1]) {
        k.add(new THREE.ConeGeometry(0.045, 0.2, 5).rotateZ(-s * 1.05).translate(s * 0.15, 0.6, 0.15), coat);
        k.beam([s * 0.04, 0.58, 0.17], [s * 0.15, 0.84, 0.06], 0.032, horn).beam([s * 0.15, 0.84, 0.06], [s * 0.24, 1.08, 0.16], 0.027, horn).beam([s * 0.1, 0.72, 0.11], [s * 0.13, 0.86, 0.27], 0.022, horn).beam([s * 0.18, 0.92, 0.09], [s * 0.32, 1.0, 0.04], 0.022, horn);
      }
    }),
    fore: make(k => k.add(sweep([[0, 0.08, 0], [0, -0.32, 0.01], [0, -0.42, 0.02], [0, -0.8, 0]], t => 0.03 + 0.055 * (1 - t) ** 1.6, 6, 6), coat).cyl(0.03, 0.045, 0.09, 6, dark, 0, -0.88, 0.01)),
    hind: make(k => k.add(sweep([[0, 0.1, 0.02], [0, -0.25, 0.05], [0, -0.42, -0.08], [0, -0.8, -0.03]], t => 0.03 + 0.09 * (1 - t) ** 1.7, 6, 7), coat).cyl(0.03, 0.045, 0.09, 6, dark, 0, -0.88, -0.02)),
    tail: make(k => k.add(new THREE.ConeGeometry(0.06, 0.2, 6).rotateX(2.7).translate(0, -0.06, -0.05), pale)),
    neck: [0, 1.0, 0.46], shoulder: [0.11, 0.88, 0.36], hip: [0.12, 0.88, -0.42], rump: [0, 1.02, -0.58], pace: 2.5,
  };
}
function boar(): Body {
  const coat = '#5a4636', dark = '#33271f', skin = '#8d6a55', tusk = '#efe4c8';
  return {
    torso: make(k => {
      k.add(sweep([[0, 0.6, -0.62], [0, 0.64, -0.3], [0, 0.68, 0.12], [0, 0.66, 0.5]], t => [bulge(0.14 + t * 0.62, 0.1, 0.2), bulge(0.14 + t * 0.62, 0.1, 0.23)], 9, 8), coat);
      for (let i = 0; i < 9; i++) { const t = i / 8; k.add(new THREE.ConeGeometry(0.05, 0.2 + 0.08 * Math.sin(Math.PI * t), 4).rotateX(-0.5).translate(0, 0.93 + 0.08 * Math.sin(Math.PI * (0.2 + t * 0.7)), -0.42 + t * 0.85), dark); }
    }),
    head: make(k => {
      k.add(sweep([[0, 0.02, -0.1], [0, -0.02, 0.18], [0, -0.13, 0.42], [0, -0.17, 0.56]], t => [0.22 - 0.14 * t, 0.24 - 0.16 * t], 8, 6), coat).add(new THREE.CylinderGeometry(0.085, 0.09, 0.06, 8).rotateX(Math.PI / 2 + 0.25).translate(0, -0.18, 0.58), skin);
      eyes(k, 0.13, 0.05, 0.24, 0.022);
      for (const s of [-1, 1]) { k.add(new THREE.ConeGeometry(0.07, 0.17, 4).rotateZ(-s * 0.5).translate(s * 0.15, 0.22, 0.02), dark); k.beam([s * 0.08, -0.2, 0.46], [s * 0.16, -0.12, 0.52], 0.035, tusk).beam([s * 0.16, -0.12, 0.52], [s * 0.165, 0.0, 0.5], 0.026, tusk); }
    }),
    fore: make(k => k.add(sweep([[0, 0.08, 0], [0, -0.2, 0.01], [0, -0.42, 0]], t => 0.045 + 0.07 * (1 - t) ** 1.4, 6, 5), coat).cyl(0.045, 0.06, 0.08, 6, dark, 0, -0.5, 0.01)),
    hind: make(k => k.add(sweep([[0, 0.1, 0], [0, -0.16, 0.03], [0, -0.28, -0.05], [0, -0.42, -0.02]], t => 0.045 + 0.095 * (1 - t) ** 1.5, 6, 6), coat).cyl(0.045, 0.06, 0.08, 6, dark, 0, -0.5, -0.01)),
    tail: make(k => k.beam([0, 0, 0], [0, -0.16, -0.1], 0.03, coat).ball(0.04, dark, 0, -0.2, -0.11)),
    neck: [0, 0.68, 0.52], shoulder: [0.16, 0.5, 0.36], hip: [0.16, 0.5, -0.4], rump: [0, 0.7, -0.64], pace: 3.4,
  };
}
function wolf(): Body {
  const coat = '#74777c', pale = '#c9c6bd', dark = '#43464c';
  return {
    torso: make(k => {
      k.add(sweep([[0, 0.68, -0.52], [0, 0.69, -0.25], [0, 0.68, 0.1], [0, 0.71, 0.44]], t => [bulge(0.12 + t * 0.6, 0.06, 0.12), bulge(0.12 + t * 0.6, 0.07, 0.15)], 9, 8), coat);
      k.add(sweep([[0, 0.82, -0.4], [0, 0.85, 0], [0, 0.9, 0.38]], t => [bulge(t, 0.03, 0.08), 0.05], 6, 5), dark).add(sweep([[0, 0.55, -0.1], [0, 0.55, 0.2], [0, 0.64, 0.5]], t => [bulge(0.2 + t * 0.5, 0.02, 0.09), 0.06], 6, 4), pale);
    }),
    head: make(k => {
      k.add(sweep([[0, -0.06, -0.12], [0, 0.08, 0.06], [0, 0.18, 0.18]], t => [0.16 - 0.05 * t, 0.18 - 0.06 * t], 8, 4), coat).ball(0.13, coat, 0, 0.2, 0.2, 0.92);
      k.add(sweep([[0, 0.17, 0.26], [0, 0.14, 0.38], [0, 0.12, 0.47]], t => [0.068 - 0.022 * t, 0.062 - 0.02 * t], 7, 3), pale).add(new THREE.IcosahedronGeometry(0.03, 0).translate(0, 0.145, 0.48), '#1c1a19');
      eyes(k, 0.068, 0.235, 0.3, 0.018, '#e5b64a');
      for (const s of [-1, 1]) { k.add(new THREE.ConeGeometry(0.05, 0.15, 4).translate(s * 0.075, 0.35, 0.15), dark); k.ball(0.07, pale, s * 0.1, 0.13, 0.2, 1.1); }
    }),
    fore: make(k => k.add(sweep([[0, 0.06, 0], [0, -0.26, -0.01], [0, -0.56, 0]], t => 0.032 + 0.05 * (1 - t) ** 1.5, 6, 5), coat).box(0.085, 0.05, 0.13, pale, 0, -0.63, 0.025)),
    hind: make(k => k.add(sweep([[0, 0.08, 0.02], [0, -0.18, 0.05], [0, -0.32, -0.08], [0, -0.56, -0.02]], t => 0.032 + 0.075 * (1 - t) ** 1.6, 6, 6), coat).box(0.085, 0.05, 0.13, pale, 0, -0.63, 0.005)),
    tail: make(k => k.add(sweep([[0, 0, 0], [0, -0.1, -0.2], [0, -0.28, -0.36]], t => 0.03 + 0.06 * Math.sin(Math.PI * (0.15 + t * 0.75)), 6, 5), coat)),
    neck: [0, 0.76, 0.42], shoulder: [0.1, 0.63, 0.34], hip: [0.1, 0.63, -0.4], rump: [0, 0.76, -0.52], pace: 3.1,
  };
}

const PARTS = ['torso', 'head', 'fore', 'hind', 'tail'] as const, CAP = 24;
interface Seen { x: number; z: number; gait: number; speed: number; graze: number; fall: number }

export class Beasts {
  readonly group = new THREE.Group();
  private kinds: Record<BeastKind, { body: Body; mesh: Record<(typeof PARTS)[number], THREE.InstancedMesh> }>;
  private seen = new Map<number, Seen>();
  private root = new THREE.Matrix4();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);

  constructor(solid: THREE.Material) {
    const load = (body: Body) => {
      const mesh = {} as Record<(typeof PARTS)[number], THREE.InstancedMesh>;
      for (const p of PARTS) {
        const m = new THREE.InstancedMesh(body[p], solid, p === 'fore' || p === 'hind' ? CAP * 2 : CAP);
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.count = 0;
        this.group.add(m); mesh[p] = m;
      }
      return { body, mesh };
    };
    this.kinds = { deer: load(deer()), boar: load(boar()), wolf: load(wolf()) };
  }

  /** shown은 화면에 보이는 자리, now는 규칙 계산 사이까지 이은 시각 */
  update(state: GameState, shown: Map<number, { x: number; z: number; f: number }>, dt: number, now: number, look?: THREE.Vector3): void {
    for (const k of Object.values(this.kinds)) for (const p of PARTS) k.mesh[p].count = 0;
    const live = new Set<number>();
    for (const u of state.units) {
      const at = shown.get(u.id);
      if (!isBeast(u.kind) || !at) continue;
      live.add(u.id);
      let s = this.seen.get(u.id);
      if (!s) this.seen.set(u.id, (s = { x: at.x, z: at.z, gait: u.id, speed: 0, graze: 0, fall: 0 }));
      const v = Math.min(12, Math.hypot(at.x - s.x, at.z - s.z) / Math.max(dt, 1e-3));
      s.x = at.x; s.z = at.z;
      if (look && Math.hypot(at.x - look.x, at.z - look.z) > 120) continue; // 점으로도 안 보이는 거리
      s.speed += (v - s.speed) * (1 - Math.exp(-dt * 8));
      this.pose(u, u.kind, at, s, dt, now);
    }
    for (const id of this.seen.keys()) if (!live.has(id)) this.seen.delete(id);
    for (const k of Object.values(this.kinds)) for (const p of PARTS) { k.mesh[p].visible = k.mesh[p].count > 0; k.mesh[p].instanceMatrix.needsUpdate = true; }
  }

  private pose(u: Unit, kind: BeastKind, at: { x: number; z: number; f: number }, s: Seen, dt: number, now: number): void {
    const { body } = this.kinds[kind], down = u.activity === 'down', go = Math.min(1, s.speed / 1.2), run = THREE.MathUtils.smoothstep(s.speed, 3, 6);
    s.gait += dt * s.speed * body.pace * (1 - run * 0.4);
    s.fall += ((down ? 1 : 0) - s.fall) * (1 - Math.exp(-dt * 9));
    // 한가하면 고개를 숙여 풀을 뜯거나 냄새를 맡는다.
    const calm = !down && go < 0.15 && !u.act && now - u.hurtAt > 6 && (now * 0.13 + u.id * 0.37) % 1 < 0.6;
    s.graze += ((calm ? 1 : 0) - s.graze) * (1 - Math.exp(-dt * 2.5));
    // 덤빌 때: 몸을 낮춰 뒤로 당겼다가 맞는 때에 앞으로 튀어 나간다.
    let back = 0, lunge = 0;
    if (u.act?.kind === 'swing') {
      const up = THREE.MathUtils.clamp((now - u.act.at) / Math.max(0.05, u.act.hitAt - u.act.at), 0, 1), out = THREE.MathUtils.clamp((now - u.act.hitAt) / 0.35, 0, 1);
      back = up < 0.8 ? THREE.MathUtils.smoothstep(up, 0, 0.7) : 1 - (up - 0.8) / 0.2; lunge = up >= 0.8 ? (up < 1 ? (up - 0.8) / 0.2 : 1 - out) : 0;
    }
    const reach = -0.16 * back + 0.5 * lunge, sin = Math.sin(at.f), cos = Math.cos(at.f), side = u.id % 2 ? 1 : -1, bounce = Math.abs(Math.sin(s.gait)) * (0.02 + 0.09 * run) * go;
    const slope = Math.atan2(heightAt(at.x - sin * 0.5, at.z - cos * 0.5) - heightAt(at.x + sin * 0.5, at.z + cos * 0.5), 1);
    this.q.setFromEuler(this.e.set(slope + Math.sin(s.gait) * 0.1 * run + 0.12 * back - 0.16 * lunge, at.f, side * s.fall * 1.45, 'YXZ'));
    const lift = heightAt(at.x, at.z) + bounce + s.fall * 0.12 + 0.12 * lunge - 0.05 * back;
    this.root.compose(this.v.set(at.x + sin * reach, lift, at.z + cos * reach), this.q, this.one);
    const breath = Math.sin(now * 2.2 + u.id) * 0.012;
    this.part(kind, 'torso', [0, breath, 0], 0, 0);
    const [low, high] = kind === 'deer' ? [1.75, -0.12] : kind === 'boar' ? [0.55, 0] : [0.85, 0.1];
    const nod = s.graze * low + (1 - s.graze) * high + Math.sin(s.gait + 0.6) * 0.09 * go + (kind === 'boar' ? 0.5 * back - 0.6 * lunge : 0.25 * back - 0.25 * lunge) + s.fall * 0.3 + (calm ? Math.sin(now * 5 + u.id) * 0.04 : 0);
    this.part(kind, 'head', [body.neck[0], body.neck[1] + breath, body.neck[2]], nod, (1 - s.graze) * (1 - go) * Math.sin(now * 0.6 + u.id) * 0.4);
    for (const q of [-1, 1]) {
      const walkF = s.gait + (q > 0 ? 0 : Math.PI), galF = s.gait + (q > 0 ? 0 : 0.6), swing = 0.45 + 0.4 * run, f = Math.sin(walkF + (galF - walkF) * run), h = Math.sin(walkF + Math.PI / 2 + (galF + Math.PI - walkF - Math.PI / 2) * run);
      this.part(kind, 'fore', [q * body.shoulder[0], body.shoulder[1], body.shoulder[2]], -f * swing * go * (1 - s.fall) - 0.8 * lunge + 0.25 * back - s.fall * 0.35 * (q > 0 ? 1 : 0.4), 0);
      this.part(kind, 'hind', [q * body.hip[0], body.hip[1], body.hip[2]], -h * swing * go * (1 - s.fall) + 0.6 * lunge - 0.15 * back + s.fall * 0.3 * (q > 0 ? 1 : 0.4), 0);
    }
    this.part(kind, 'tail', body.rump, (kind === 'wolf' ? -0.55 * run - 0.7 * back : kind === 'deer' ? -1.3 * run : 0) , Math.sin(now * (kind === 'wolf' ? 3 : 7) + u.id) * 0.25 * (1 - s.fall));
  }

  private part(kind: BeastKind, name: (typeof PARTS)[number], at: P3, rx: number, ry: number): void {
    const mesh = this.kinds[kind].mesh[name];
    if (mesh.count >= mesh.instanceMatrix.count) return;
    this.q.setFromEuler(this.e.set(rx, ry, 0, 'YXZ'));
    mesh.setMatrixAt(mesh.count++, this.m.compose(this.v.set(...at), this.q, this.one).premultiply(this.root));
  }
}
