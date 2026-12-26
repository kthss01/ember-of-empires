import * as THREE from 'three';
import { BARRIER, BODY, BUILDINGS } from '../sim/config';
import { hamletWalls } from '../sim/shape';
import { isBarrier, toLocal } from '../sim/shape';
import type { StyleId, Building, GameState, Unit, Vec2 } from '../sim/types';
import { clamp, length } from '../sim/util';
import { heightAt } from './terrain';

/** 겨누는 정도. 활과 총은 당겨 보고, 근접 무기는 조금만 다가간다. */
export type AimMode = 'none' | 'guard' | 'bow' | 'gun';
interface Pose { fov: number; distance: number; side: number; up: number }
const POSES: Record<Exclude<AimMode, 'none'>, Pose> = {
  guard: { fov: 52, distance: 5, side: 0.55, up: 1.75 },
  bow: { fov: 40, distance: 2.9, side: 0.98, up: 1.76 },
  gun: { fov: 32, distance: 2.6, side: 0.8, up: 1.7 },
};
/** 총마다 겨눌 때의 눈. 없는 것은 gun 그대로 */
export const SCOPES: Partial<Record<StyleId, Partial<Pose>>> = { pistol: { fov: 42, distance: 2.5 }, shotgun: { fov: 44, distance: 2.7 }, auto: { fov: 35, distance: 2.4 }, machine: { fov: 38, distance: 2.7, up: 1.5 }, sniper: { fov: 13, distance: 1.5, side: 0.8 } };
const FREE = { fov: 56, side: 0.5, up: 1.8 };
export const ZOOM = { min: 3.5, max: 26, base: 7.5 };
const SKIN = 0.3;
/** 연사의 반동이 쌓여도 시선이 이보다 크게 튀지 않는다(라디안). 화면이 느려 여러 발이 한꺼번에 와도 몸이 화면에 남는다. */
const KICK = 0.05;

export interface P3 { x: number; y: number; z: number }
/** 카메라와 시선을 막는 것. 벽은 half를 가진 상자, 나머지는 원기둥이다. */
export interface Block { id: number; pos: Vec2; top: number; radius: number; rot: number | null }

/** 시작점에서 dir로 뻗은 선이 처음 닿는 거리. 시작점이 이미 안쪽이면 막지 않는 것으로 본다. */
export function hitBlock(o: P3, d: P3, b: Block, grow = 0): number {
  let near = -Infinity, far = Infinity;
  if (b.rot === null) {
    const x = o.x - b.pos.x, z = o.z - b.pos.z, r = b.radius + grow, A = d.x * d.x + d.z * d.z, B = x * d.x + z * d.z, C = x * x + z * z - r * r;
    if (A < 1e-9) { if (C > 0) return Infinity; }
    else {
      const D = B * B - A * C;
      if (D <= 0) return Infinity;
      const q = Math.sqrt(D);
      near = (-B - q) / A; far = (-B + q) / A;
    }
  } else {
    const p = toLocal(b.pos, b.rot, o), q = toLocal(b.pos, b.rot, { x: o.x + d.x, z: o.z + d.z });
    for (const [s, v, half] of [[p.a, q.a - p.a, BARRIER.halfLength + grow], [p.c, q.c - p.c, BARRIER.halfThick + grow]]) {
      if (Math.abs(v) < 1e-9) { if (Math.abs(s) > half) return Infinity; continue; }
      const t1 = (-half - s) / v, t2 = (half - s) / v;
      near = Math.max(near, Math.min(t1, t2)); far = Math.min(far, Math.max(t1, t2));
    }
  }
  // 지붕보다 위로 지나가면 막지 않는다. 위에서 내려오며 지붕에 닿는 경우도 함께 본다.
  if (d.y < 0) near = Math.max(near, (b.top - o.y) / d.y); else if (d.y > 0) far = Math.min(far, (b.top - o.y) / d.y); else if (o.y > b.top) return Infinity;
  return near >= 0 && near < far ? near : Infinity;
}

/** 몸에서 카메라까지 막힘 없이 물러설 수 있는 거리 */
export function clearDistance(o: P3, d: P3, max: number, blocks: Block[], ground: (x: number, z: number) => number): number {
  let free = max;
  for (const b of blocks) free = Math.min(free, hitBlock(o, d, b, SKIN) - 0.05);
  for (let t = 0.4; t < free; t += 0.4) if (o.y + d.y * t < ground(o.x + d.x * t, o.z + d.z * t) + SKIN) { free = t - 0.4; break; }
  return Math.max(0.6, free);
}

/** 뒤가 막혀 카메라가 몸에 붙으면 머리 위로 비켜 오른다. 물러설 거리가 from보다 짧으면 오르기 시작해 full에서 height만큼 오른다. */
export const RISE = { from: 3, full: 1.4, height: 1.2 };
export const riseFor = (free: number): number => RISE.height * ease((RISE.from - free) / (RISE.from - RISE.full));
/** rise만큼 오른 자리에서 물러설 수 있는 거리. 언덕은 오른 만큼 더 물러서지만, 벽과 건물은 오르기 전에 닿던 곳을 넘지 않는다. 넘으면 벽 뒤에서 보게 된다. */
export function risenDistance(o: P3, d: P3, max: number, rise: number, blocks: Block[], ground: (x: number, z: number) => number): number {
  const wall = clearDistance(o, d, max, blocks, () => -Infinity);
  return clearDistance({ x: o.x, y: o.y + rise, z: o.z }, d, wall, blocks, ground);
}

export interface Look {
  /** 규칙에 넘길 방향과 위아래 각도 */
  dir: Vec2; pitch: number;
  at: P3; distance: number;
  unitId: number | null; buildingId: number | null;
}
/** 쏘는 눈높이. 전투 규칙의 EYE(shots.ts)와 같아야 십자선대로 날아간다. */
export const EYE = 1.45;

/** 몸이 선 곳에서 시선이 닿은 곳을 향하는 방향. 규칙의 높이는 땅에서 잰 것이라 언덕의 높이를 뺀다. */
export function toAim(from: Vec2, at: P3, ground: (x: number, z: number) => number, airborne: boolean): { dir: Vec2; pitch: number } {
  const dx = at.x - from.x, dz = at.z - from.z, d = length(dx, dz) || 1e-4;
  const base = airborne ? ground(from.x, from.z) : ground(at.x, at.z);
  return { dir: { x: dx / d, z: dz / d }, pitch: Math.atan2(at.y - base - EYE, d) };
}

/** 놀이 밖에서 정해 두고 보는 자리: 시작 화면과 결과 화면 */
export interface Stage {
  /** 바라보는 곳. 카메라는 여기서 yaw의 반대쪽으로 distance만큼 물러나 height만큼 올라간다. */
  at: Vec2; aim: number; yaw: number; distance: number; height: number; fov: number;
  /** 화면 가운데에서 비켜 놓는 정도 (화면 폭의 비율). 양수면 바라보는 것이 오른쪽에 온다. */
  shift: number;
  /** 장면의 이름. 이름이 바뀌면 이어서 옮겨 가지 않고 새 자리에서 바로 시작한다. */
  scene?: string;
}
/** 놀이 중에 잠깐 보여 주는 자리. go초 동안 다가가 hold초 머물고 back초 동안 돌아온다. */
export interface Shot { at: Vec2; aim: number; yaw: number; distance: number; height: number; go: number; hold: number; back: number; /** 머무는 동안 도는 빠르기 (라디안/초) */ spin?: number }
const UP = new THREE.Vector3(0, 1, 0);
/** ease를 거꾸로 푼다. */
const inverse = (w: number): number => { let lo = 0, hi = 1; for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2; if (m * m * (3 - 2 * m) < w) lo = m; else hi = m; } return (lo + hi) / 2; };
const ease = (t: number): number => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };

const roofs = new Map<string, number>();
/** 건물 모델의 높이. 모델을 읽는 함수를 장면이 넣어 준다. */
export type RoofOf = (b: Building, state: GameState) => number;

export class Rig {
  yaw = Math.PI * 0.75;
  /** 내려다보는 각도. 올려다보면 음수 */
  pitch = 0.3;
  distance = ZOOM.base;
  mode: AimMode = 'none';
  sprint = false;
  /** 큰 탈것을 탔을 때 더 올라가는 높이. 겨눈 곳이 탈것에 가리지 않게 한다. */
  tall = 0;
  /** 흔들림의 세기. 0이면 끈다. */
  shakeScale = 1;
  /** 화면 가운데에서 벗어난 조준점 (화면 비율 -1~1) */
  sway = { x: 0, y: 0 };
  /** 있으면 몸을 따라가지 않고 이 자리에서 본다. */
  stage: Stage | null = null;
  private staged: Stage | null = null;
  private shot: { s: Shot; t: number } | null = null;
  private offset = 0;
  private spot = new THREE.Vector3();
  private turnTo = new THREE.Quaternion();
  private matrix = new THREE.Matrix4();
  private pose: Pose = { ...FREE, distance: ZOOM.base };
  private reach: number = ZOOM.base;
  /** 뒤가 좁아 머리 위로 비켜 오른 높이 */
  private rise = 0;
  private trauma = 0;
  private kick = 0;
  private twist = 0;
  /** 지금 든 총의 눈 */
  scope: StyleId | null = null;
  private pulse = 0;
  private clock = 0;
  private pivot = new THREE.Vector3();
  private forward = new THREE.Vector3();
  private blocks: Block[] = [];
  private quiet = new THREE.Quaternion();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private v = new THREE.Vector3();

  constructor(private roofOf: RoofOf) {}

  /** 0~1. 겹치면 커지고 저절로 잦아든다. */
  shake(power: number): void { this.trauma = Math.min(1, this.trauma + power); }
  /** 총의 반동처럼 시선을 튕겨 올린다. side만큼 옆으로도 틀고, 넷 가운데 하나는 돌아오지 않아 손으로 내려야 한다. */
  recoil(angle: number, side = 0): void { const k = Math.max(0.35, this.shakeScale), most = Math.max(angle * k, KICK); this.kick = Math.min(this.kick + angle * k, most); this.twist = clamp(this.twist + side * k, -KICK / 2, KICK / 2); if (side) this.pitch -= angle * k * 0.25; }
  /** 화각을 잠깐 넓혔다가 되돌린다. 쏘는 순간의 튕김 */
  punch(degrees: number): void { this.pulse = Math.max(this.pulse, degrees * this.shakeScale); }
  turn(dx: number, dy: number): void {
    const slow = this.pose.fov / FREE.fov; // 당겨 볼수록 천천히 돈다.
    this.yaw -= dx * slow; this.pitch += dy * slow;
  }
  /** 잠깐 다른 곳을 보여 준다. */
  show(s: Shot): void { this.shot = { s, t: 0 }; }
  /** 보여 주던 것을 그만두고 빨리 돌아온다. 손이 조작을 시작하면 부른다. */
  cut(): void {
    if (!this.shot) return;
    const { s, t } = this.shot, w = this.weight();
    // 지금 보이는 곳에서 이어지도록, 남은 만큼만 0.35초에 걸쳐 돌아온다.
    if (t < s.go + s.hold || s.back - (t - s.go - s.hold) > 0.35) this.shot = { s: { ...s, go: 0, hold: 0, back: 0.35 }, t: 0.35 * (1 - inverse(w)) };
  }
  get showing(): boolean { return !!this.shot; }
  private weight(): number {
    if (!this.shot) return 0;
    const { s, t } = this.shot;
    return t < s.go ? ease(t / s.go) : t < s.go + s.hold ? 1 : 1 - ease((t - s.go - s.hold) / s.back);
  }
  zoom(delta: number): void { this.distance = clamp(this.distance * Math.exp(delta), ZOOM.min, ZOOM.max); }

  /** 화면 기준 입력을 땅 위의 방향으로 바꾼다. */
  toWorld(right: number, forward: number): Vec2 {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return { x: -s * forward + c * right, z: -c * forward - s * right };
  }

  /** 정해 둔 자리에서 at을 바라보게 놓는다. */
  private place(at: Vec2, aim: number, yaw: number, distance: number, height: number, out: THREE.Vector3, turn: THREE.Quaternion): void {
    const y = heightAt(at.x, at.z);
    out.set(at.x + Math.sin(yaw) * distance, y + height, at.z + Math.cos(yaw) * distance);
    out.y = Math.max(out.y, heightAt(out.x, out.z) + 0.6);
    this.v.set(at.x, y + aim, at.z);
    turn.setFromRotationMatrix(this.matrix.lookAt(out, this.v, UP));
  }
  private slide(camera: THREE.PerspectiveCamera, shift: number): void {
    if (Math.abs(this.offset - shift) < 1e-4) return;
    this.offset = shift;
    if (shift) camera.setViewOffset(1000 * camera.aspect, 1000, -shift * 1000 * camera.aspect, 0, 1000 * camera.aspect, 1000); else camera.clearViewOffset();
  }
  private onStage(camera: THREE.PerspectiveCamera, dt: number): void {
    const want = this.stage!;
    if (this.staged?.scene !== want.scene) this.staged = null;
    const now = (this.staged ??= { ...want }), k = 1 - Math.exp(-dt * 3.2);
    // 가까운 쪽으로 돌고, 나머지 값은 부드럽게 따라간다.
    now.yaw += Math.atan2(Math.sin(want.yaw - now.yaw), Math.cos(want.yaw - now.yaw)) * k;
    for (const key of ['aim', 'distance', 'height', 'fov', 'shift'] as const) now[key] += (want[key] - now[key]) * k;
    now.at = { x: now.at.x + (want.at.x - now.at.x) * k, z: now.at.z + (want.at.z - now.at.z) * k };
    this.place(now.at, now.aim, now.yaw, now.distance, now.height, camera.position, camera.quaternion);
    this.quiet.copy(camera.quaternion);
    this.slide(camera, now.shift);
    if (Math.abs(camera.fov - now.fov) > 0.02) { camera.fov = now.fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }

  update(camera: THREE.PerspectiveCamera, feet: THREE.Vector3, dt: number, state: GameState): void {
    this.clock += dt;
    if (this.stage) return this.onStage(camera, dt);
    this.staged = null; this.slide(camera, 0);
    const aim = this.mode !== 'none', shooting = this.mode === 'bow' || this.mode === 'gun', low = shooting ? -0.75 : -0.45;
    this.pitch = clamp(this.pitch, low, 1.3);
    const want: Pose = aim ? { ...POSES[this.mode as Exclude<AimMode, 'none'>], ...(this.mode === 'gun' && this.scope ? SCOPES[this.scope] : null) } : { ...FREE, up: FREE.up + this.tall, fov: FREE.fov + (this.sprint ? 5 : 0), distance: this.distance + this.tall * 1.6 };
    // 폭이 좁은 화면에서도 겨눈 몸이 왼쪽 밖으로 잘리지 않게 덜 비켜 선다. 조준경은 몸이 비키는 것이 맞다.
    if (shooting && want.fov > 20) want.side = Math.min(want.side, 0.6 * Math.tan(THREE.MathUtils.degToRad(want.fov / 2)) * camera.aspect * want.distance);
    const goal = this.mode === 'guard' ? { ...want, distance: Math.min(this.distance, want.distance + 1.5) } : want, k = 1 - Math.exp(-dt * (aim ? 13 : 8));
    for (const key of ['fov', 'distance', 'side', 'up'] as const) this.pose[key] += (goal[key] - this.pose[key]) * k;

    this.gather(state, feet);
    this.kick *= Math.exp(-dt * 9); this.twist *= Math.exp(-dt * 9); this.pulse *= Math.exp(-dt * 11);
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    this.quiet.setFromEuler(this.e.set(-this.pitch + this.kick, this.yaw + this.twist, 0));
    this.forward.set(0, 0, -1).applyQuaternion(this.quiet);
    // 어깨 옆으로 비켜 서되, 옆에 벽이 있으면 몸 쪽으로 붙는다.
    this.pivot.set(feet.x, feet.y + this.pose.up, feet.z);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw), side = Math.min(this.pose.side, clearDistance(this.pivot, { x: rx, y: 0, z: rz }, this.pose.side + 0.4, this.blocks, heightAt) - 0.2);
    this.pivot.x += rx * side; this.pivot.z += rz * side;
    const back = { x: -this.forward.x, y: -this.forward.y, z: -this.forward.z }, room = clearDistance(this.pivot, back, this.pose.distance, this.blocks, heightAt);
    // 오를 높이는 오르기 전의 자리로만 정한다. 그러지 않으면 오르내리기를 되풀이한다. 활과 총을 겨눌 때는 조준이 달라지지 않게 오르지 않는다.
    this.rise += ((shooting ? 0 : riseFor(room)) - this.rise) * (1 - Math.exp(-dt * 12));
    if (this.rise < 0.005) this.rise = 0;
    const free = this.rise ? risenDistance(this.pivot, back, this.pose.distance, this.rise, this.blocks, heightAt) : room;
    this.pivot.y += this.rise;
    // 막히면 바로 다가오고, 트이면 천천히 물러난다.
    this.reach = free < this.reach ? free : this.reach + (free - this.reach) * (1 - Math.exp(-dt * 5));
    camera.position.copy(this.pivot).addScaledVector(this.forward, -this.reach);
    camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + SKIN);

    const s = this.trauma * this.trauma * this.shakeScale, t = this.clock * 31;
    this.e.set(-this.pitch + this.kick + s * 0.045 * Math.sin(t * 1.13), this.yaw + this.twist + s * 0.045 * Math.sin(t * 0.87 + 2), s * 0.05 * Math.sin(t * 0.71 + 4));
    camera.quaternion.setFromEuler(this.e);
    if (this.shot) {
      const { s } = this.shot, w = this.weight(), spin = (s.spin ?? 0) * this.shot.t;
      this.place(s.at, s.aim, s.yaw + spin, s.distance, s.height, this.spot, this.turnTo);
      camera.position.lerp(this.spot, w); camera.quaternion.slerp(this.turnTo, w);
      camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 0.5);
      this.shot.t += dt;
      if (this.shot.t >= s.go + s.hold + s.back) this.shot = null;
    }
    const fov = this.pose.fov + (this.pulse > 0.02 ? this.pulse : 0);
    if (Math.abs(camera.fov - fov) > 0.02) { camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }

  /** 시야 가까이 있는 건물만 추린다. */
  private gather(state: GameState, at: P3): void {
    this.blocks.length = 0;
    if (state.hamlet) for (const w of hamletWalls(state.hamlet.pos)) if (w.r > 2) this.blocks.push({ id: -1, pos: w, top: heightAt(w.x, w.z) + 3, radius: w.r, rot: null });
    for (const b of state.buildings) {
      if (b.progress < 0.3 || length(b.pos.x - at.x, b.pos.z - at.z) > 70) continue;
      const line = isBarrier(b.type), era = state.civs[b.civId].era, key = `${b.type}${era}${state.civs[b.civId].factionId}${b.level}`;
      let h = roofs.get(key);
      if (h === undefined) roofs.set(key, (h = this.roofOf(b, state)));
      // 지붕은 위로 갈수록 좁아지므로 조금 낮게 본다. 그러지 않으면 카메라가 괜히 튄다.
      this.blocks.push({ id: b.id, pos: b.pos, top: heightAt(b.pos.x, b.pos.z) + h * 0.86 * Math.min(1, b.progress), radius: BUILDINGS[b.type].radius * 0.92, rot: line ? b.rot : null });
    }
  }

  /** 화면의 한 점(-1~1)이 가리키는 곳. shown은 화면에 보이는 사람의 위치 */
  look(camera: THREE.PerspectiveCamera, hero: Unit, state: GameState, shown: Map<number, { x: number; z: number }>, sx: number, sy: number, range = 70): Look {
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), o = camera.position;
    const d = this.v.set(sx * tan * camera.aspect, sy * tan, -1).normalize().applyQuaternion(this.quiet);
    const mine = shown.get(hero.id) ?? hero.pos;
    // 카메라와 몸 사이에 있는 것은 겨누지 않는다.
    const start = Math.max(0, (mine.x - o.x) * d.x + (mine.z - o.z) * d.z - 0.2);
    let t = range + start, unitId: number | null = null, buildingId: number | null = null, air = true;
    for (let s = start + 0.5, step = 0.5; s < t; s += step) {
      const gap = o.y + d.y * s - heightAt(o.x + d.x * s, o.z + d.z * s);
      if (gap <= 0) { t = s; air = false; break; }
      step = Math.max(0.3, Math.min(3, gap * 0.6));
    }
    for (const b of this.blocks) { const h = hitBlock(o, d, b); if (h > start && h < t) { t = h; buildingId = b.id < 0 ? null : b.id; air = false; } }
    for (const u of state.units) {
      if (u.id === hero.id || u.activity === 'down' || u.inside !== undefined || (hero.vehicleId !== null && u.vehicleId === hero.vehicleId)) continue; // 함께 탄 사람은 겨누지 않는다.
      const p = shown.get(u.id) ?? u.pos, base = heightAt(p.x, p.z);
      if (o.y + d.y * t > base + 40) continue;
      const h = hitBlock(o, d, { id: u.id, pos: p, top: base + BODY.height, radius: BODY.radius + 0.12, rot: null });
      if (h > start && h < t && o.y + d.y * h > base - 0.1) { t = h; unitId = u.id; buildingId = null; air = false; }
    }
    const at = { x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t };
    return { ...toAim(hero.pos, at, heightAt, air), at, distance: length(at.x - hero.pos.x, at.z - hero.pos.z), unitId, buildingId };
  }
}
