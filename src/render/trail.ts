import * as THREE from 'three';
import { swingPose } from '../sim/combat';
import { SKILLS } from '../sim/items';
import type { Unit } from '../sim/types';

// 칼끝, 화살, 총알이 지나간 길에 남는 얇은 자국. 모두 모아 그리기 호출 하나로 끝낸다.
const POINTS = 26, TRACKS = 40, STEPS = 4;

/** 무기의 밑동과 끝 (세계 좌표) */
export interface Blade { root: THREE.Vector3; tip: THREE.Vector3 }
/** 화면에 그려진 무기의 자리를 읽는다. 그 사람을 뼈대 모델로 그리고 있지 않으면 false */
export type BladeOf = (unitId: number, out: Blade) => boolean;

export interface TrailStyle { color: string; alpha: number; /** 자국이 사라지는 초 */ life: number; /** 가장 얇을 때의 너비 (미터) */ width: number; /** 날을 따라 안쪽으로 번지는 비율 */ film: number }
interface Mark { x: number; y: number; z: number; /** 끝에서 밑동 쪽으로 향하는 자국의 너비 */ bx: number; by: number; bz: number; at: number; a: number }
interface Track { marks: Mark[]; style: TrailStyle; tint: THREE.Color }

/** 스킬마다 무기가 지나는 길. 뼈대 모델이 없는 사람에게만 쓴다. */
export interface SkillPath { arc?: number; thrust?: number; reach?: number; repeat?: number }

/** 규칙의 각도로 어림한 무기의 자리. 무기가 지나가는 동안이 아니면 false. facing은 때리는 쪽 */
export function guessBlade(u: Unit, now: number, at: { x: number; y: number; z: number }, facing: number, path: SkillPath | null, out: Blade): boolean {
  const a = u.act;
  if (!a) return false;
  let angle = 0, reach = 0, lift = 0;
  const pose = swingPose(u, now);
  if (pose) {
    if (pose.phase !== 'active') return false;
    angle = pose.angle; reach = pose.length;
    if (pose.shape === 'slam') { lift = (1 - pose.p * pose.p) * 1.9 - 0.35; reach = 2.6; }
  } else if (a.kind === 'skill' && a.skill && path) {
    const span = path.arc && path.arc > 6 ? 0.34 : path.repeat ? SKILLS[a.skill].total - SKILLS[a.skill].windup : 0.18, p = (now - a.hitAt) / span;
    if (p < 0 || p > 1) return false;
    const turn = p * (path.repeat ?? 1), q = Math.min(1, turn - Math.floor(turn)), side = Math.floor(turn) % 2 ? -1 : 1;
    if (path.arc) { angle = (q - 0.5) * path.arc * side; reach = path.reach ?? 2.5; } else reach = (path.thrust ?? 3) * (0.35 + 0.65 * q);
  } else return false;
  // 규칙이 닿는다고 보는 거리는 무기보다 조금 길다.
  const far = Math.min(2.6, reach * 0.78), dir = facing + angle, flat = Math.cos(lift);
  const put = (v: THREE.Vector3, r: number) => v.set(at.x + Math.sin(dir) * r * flat, at.y + 1.15 + Math.sin(lift) * r + (lift ? 0 : angle * 0.16), at.z + Math.cos(dir) * r * flat);
  put(out.tip, far); put(out.root, far * 0.4);
  return true;
}

export class Trails {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private tracks = new Map<string, Track>();
  private pos = new Float32Array(TRACKS * POINTS * 6);
  private col = new Float32Array(TRACKS * POINTS * 8);
  private idx = new Uint16Array(TRACKS * POINTS * 6);
  private used = 0;
  private t = new THREE.Vector3();
  private b = new THREE.Vector3();
  private s = new THREE.Vector3();
  private eye = new THREE.Vector3();

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('tint', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(this.idx, 1).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 tint; varying vec4 vTint; void main() { vTint = tint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`
        varying vec4 vTint;
        void main() { if (vTint.a < 0.008) discard; gl_FragColor = vec4(vTint.rgb, 1.0);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * vTint.a, vTint.a * 0.45);
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 7; this.mesh.visible = false;
  }
  clear(): void { this.tracks.clear(); }

  /** 자국에 점 하나를 잇는다. root가 있으면 날을 따라 조금 번지고, 없으면 늘 화면을 보는 실이 된다. strength는 0~1 */
  feed(key: string, now: number, tip: THREE.Vector3, root: THREE.Vector3 | null, strength: number, style: TrailStyle): void {
    let t = this.tracks.get(key);
    if (!t) { if (this.tracks.size >= TRACKS || strength <= 0) return; this.tracks.set(key, (t = { marks: [], style, tint: new THREE.Color(style.color) })); }
    const last = t.marks[t.marks.length - 1];
    if (last && now - last.at < 1e-4) return;
    const f = root ? style.film : 0;
    t.marks.push({ x: tip.x, y: tip.y, z: tip.z, bx: f && (root!.x - tip.x) * f, by: f && (root!.y - tip.y) * f, bz: f && (root!.z - tip.z) * f, at: now, a: strength });
  }
  /** 한순간에 지나간 곧은 길 */
  streak(key: string, now: number, from: THREE.Vector3, to: THREE.Vector3, style: TrailStyle): void {
    this.tracks.delete(key);
    this.feed(key, now - style.life * 0.55, from, null, 1, style); this.feed(key, now, to, null, 1, style);
  }

  draw(now: number, camera: THREE.Camera): void {
    let v = 0;
    this.used = 0;
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    for (const [key, t] of this.tracks) {
      t.marks = t.marks.filter(m => now - m.at < t.style.life && now - m.at > -1);
      if (!t.marks.length) { this.tracks.delete(key); continue; }
      if (t.marks.length > 1) v = this.ribbon(t, now, v);
    }
    const g = this.mesh.geometry;
    this.mesh.visible = v > 0;
    g.setDrawRange(0, this.used);
    if (!v) return;
    const send = (a: THREE.BufferAttribute, count: number) => { a.clearUpdateRanges(); a.addUpdateRange(0, count); a.needsUpdate = true; };
    send(g.getAttribute('position') as THREE.BufferAttribute, v * 3); send(g.getAttribute('tint') as THREE.BufferAttribute, v * 4); send(g.index!, this.used);
  }

  /** 띄엄띄엄 적힌 점 사이를 부드러운 곡선으로 잇는다. */
  private ribbon(t: Track, now: number, v: number): number {
    const m = t.marks.slice(-Math.floor((POINTS - 2) / STEPS)), n = (m.length - 1) * STEPS, at = (i: number) => m[Math.max(0, Math.min(m.length - 1, i))], { width, life, alpha } = t.style;
    for (let i = 0; i <= n; i++) {
      const k = Math.min(m.length - 2, Math.floor(i / STEPS)), f = i / STEPS - k, p0 = at(k - 1), p1 = at(k), p2 = at(k + 1), p3 = at(k + 2);
      const c = (a: number, b: number, d: number, e: number) => 0.5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f * f + (3 * b - a - 3 * d + e) * f * f * f);
      const g = (a: number, b: number, d: number, e: number) => (d - a) + 2 * (2 * a - 5 * b + 4 * d - e) * f + 3 * (3 * b - a - 3 * d + e) * f * f;
      const mix = (a: number, b: number) => a + (b - a) * f, x = c(p0.x, p1.x, p2.x, p3.x), y = c(p0.y, p1.y, p2.y, p3.y), z = c(p0.z, p1.z, p2.z, p3.z);
      const fresh = Math.max(0, 1 - (now - mix(p1.at, p2.at)) / life), a = alpha * mix(p1.a, p2.a) * fresh * fresh;
      // 너비: 지나온 길에 곧게 선 날의 폭. 찌르기처럼 날이 길과 나란하면 화면을 보는 얇은 실로 바꾼다.
      this.t.set(g(p0.x, p1.x, p2.x, p3.x), g(p0.y, p1.y, p2.y, p3.y), g(p0.z, p1.z, p2.z, p3.z)).normalize();
      this.b.set(mix(p1.bx, p2.bx), mix(p1.by, p2.by), mix(p1.bz, p2.bz)); this.b.addScaledVector(this.t, -this.b.dot(this.t));
      const thin = width * (0.35 + 0.65 * fresh), have = this.b.length();
      if (have < thin) {
        this.s.set(this.eye.x - x, this.eye.y - y, this.eye.z - z).cross(this.t).normalize();
        if (have > thin * 0.5 && this.s.dot(this.b) < 0) this.s.negate();
        this.b.addScaledVector(this.s, thin - have);
      }
      const wide = have >= thin;
      this.put(v, x, y, z, t.tint, wide ? a : a * 0.8); this.put(v + 1, x + this.b.x, y + this.b.y, z + this.b.z, t.tint, wide ? 0 : a * 0.8);
      if (i) for (const k of [v - 2, v - 1, v, v - 1, v + 1, v]) this.idx[this.used++] = k;
      v += 2;
    }
    return v;
  }
  private put(i: number, x: number, y: number, z: number, c: THREE.Color, a: number): void {
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.col[i * 4] = c.r; this.col[i * 4 + 1] = c.g; this.col[i * 4 + 2] = c.b; this.col[i * 4 + 3] = a;
  }
}
