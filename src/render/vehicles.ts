import * as THREE from 'three';
import { FACTIONS } from '../sim/config';
import type { FactionId, GameState, VehicleType } from '../sim/types';
import { barrelOf } from '../sim/ride-gun';
import { GUNS, RIDES, VEHICLES } from '../sim/rides';
import { Kit } from './kit';
import { ENGINES, type Part } from './engines';
import { sweep } from './sculpt';
import { heightAt } from './terrain';

// 탈것과 공성병기. 앞은 z+이고, 타는 사람은 가운데(0, 0)에 선다.
interface Model { body: THREE.BufferGeometry; parts: Record<string, Part>; top: number }
interface Seen { root: THREE.Group; body: THREE.Mesh; parts: Record<string, THREE.Mesh>; bar: THREE.Group; fill: THREE.Mesh; x: number; z: number; f: number; roll: number; gait: number; speed: number; tilt: number; lean: number; aim: number; type: VehicleType; civId: number; whole: boolean }

const WOOD = '#9a6f42', DARK = '#6d4c30', PALE = '#c49a65', IRON = '#5a5f63', ROPE = '#c9b07a', BRONZE = '#b8823c', COAT = '#8a5a34', MANE = '#3a2a20', HOOF = '#2c2420', HIDE = '#a5805a';
const make = (f: (k: Kit) => void) => { const k = new Kit(); f(k); return k.build().solid; };

function wheel(r: number, w: number): THREE.BufferGeometry {
  return make(k => {
    k.add(new THREE.TorusGeometry(r - 0.06, 0.07, 5, 16).scale(1, 1, w / 0.14).rotateY(Math.PI / 2), DARK);
    k.add(new THREE.CylinderGeometry(0.13, 0.13, w + 0.12, 8).rotateZ(Math.PI / 2), IRON);
    for (let i = 0; i < 4; i++) k.add(new THREE.BoxGeometry(w * 0.55, r * 1.9, 0.08).rotateX((i * Math.PI) / 4), WOOD);
  });
}

function horse(cloth: string, trim: string): Model {
  const body = make(k => {
    // 몸통, 목, 머리
    k.add(sweep([[0, 1.02, -0.92], [0, 1.06, -0.62], [0, 1.0, -0.1], [0, 1.0, 0.42], [0, 1.08, 0.74]], t => [0.2 + 0.13 * Math.sin(Math.PI * (0.18 + t * 0.7)), 0.2 + 0.14 * Math.sin(Math.PI * (0.16 + t * 0.72))], 10, 12), COAT);
    k.add(sweep([[0, 1.08, 0.6], [0, 1.4, 0.9], [0, 1.74, 1.1]], t => [0.17 - 0.06 * t, 0.25 - 0.1 * t], 8, 6), COAT);
    k.add(sweep([[0, 1.8, 1.02], [0, 1.74, 1.22], [0, 1.54, 1.52]], t => [0.115 - 0.035 * t, 0.15 - 0.055 * t], 8, 5), COAT);
    k.box(0.15, 0.1, 0.1, '#4a3226', 0, 1.45, 1.5);
    for (const s of [-1, 1]) {
      k.add(new THREE.ConeGeometry(0.045, 0.17, 4).translate(s * 0.07, 1.97, 1.02), COAT);
      k.add(new THREE.IcosahedronGeometry(0.026, 0).translate(s * 0.108, 1.76, 1.2), '#17120f');
    }
    // 갈기
    for (let i = 0; i < 7; i++) { const t = i / 6; k.add(new THREE.BoxGeometry(0.06, 0.2, 0.17).rotateX(0.55).translate(0, 1.36 + t * 0.52, 0.62 + t * 0.34), MANE); }
    // 깔개와 안장
    k.add(new THREE.CylinderGeometry(0.375, 0.375, 0.78, 12, 1, true, -1.75, 3.5).rotateX(-Math.PI / 2).rotateZ(Math.PI).translate(0, 0.99, 0), cloth);
    for (const z of [-0.38, 0.38]) k.add(new THREE.CylinderGeometry(0.382, 0.382, 0.06, 12, 1, true, -1.75, 3.5).rotateX(-Math.PI / 2).rotateZ(Math.PI).translate(0, 0.99, z), trim);
    k.box(0.36, 0.08, 0.5, DARK, 0, 1.31, -0.02); k.box(0.34, 0.16, 0.08, DARK, 0, 1.33, -0.27); k.box(0.12, 0.14, 0.07, DARK, 0, 1.35, 0.24);
    // 굴레와 고삐
    k.box(0.2, 0.035, 0.14, trim, 0, 1.63, 1.4); k.box(0.25, 0.035, 0.2, trim, 0, 1.83, 1.08);
    for (const s of [-1, 1]) { k.beam([s * 0.1, 1.62, 1.4], [s * 0.17, 1.48, 0.6], 0.022, DARK); k.beam([s * 0.17, 1.48, 0.6], [s * 0.1, 1.5, 0.3], 0.022, DARK); k.beam([s * 0.36, 1.1, 0.08], [s * 0.4, 0.84, 0.24], 0.03, DARK); k.box(0.12, 0.04, 0.14, IRON, s * 0.4, 0.8, 0.26); }
  });
  const leg = (front: boolean) => make(k => {
    k.add(sweep([[0, 0.14, front ? 0 : 0.03], [0, -0.3, front ? 0 : 0.05], [0, -0.42, front ? 0.01 : -0.06], [0, -0.78, front ? 0 : -0.03]], t => (front ? 0.13 : 0.155) * (1 - t) ** 1.2 + 0.052, 7, 8), COAT);
    k.cyl(0.062, 0.085, 0.12, 7, HOOF, 0, -0.9, front ? 0.01 : -0.02);
  });
  const tail = make(k => k.add(sweep([[0, 0, 0], [0, -0.12, -0.16], [0, -0.5, -0.24], [0, -0.78, -0.2]], t => 0.035 + 0.06 * Math.sin(Math.PI * Math.min(1, t * 0.95)), 6, 7), MANE));
  const fore = leg(true), hind = leg(false);
  return { body, top: 2.3, parts: { legFL: { geo: fore, at: [0.17, 0.9, 0.58] }, legFR: { geo: fore, at: [-0.17, 0.9, 0.58] }, legBL: { geo: hind, at: [0.17, 0.9, -0.68] }, legBR: { geo: hind, at: [-0.17, 0.9, -0.68] }, tail: { geo: tail, at: [0, 1.16, -0.94] } } };
}

function cart(cloth: string, trim: string): Model {
  const body = make(k => {
    k.box(1.3, 0.1, 1.9, WOOD, 0, 0.62, -1.45);
    for (let i = 0; i < 5; i++) k.box(0.03, 0.02, 1.86, DARK, -0.52 + i * 0.26, 0.715, -1.45);
    for (const s of [-1, 1]) {
      k.box(0.07, 0.34, 1.9, PALE, s * 0.64, 0.72, -1.45); k.box(0.09, 0.06, 2, DARK, s * 0.64, 1.05, -1.45);
      for (const z of [-2.3, -1.45, -0.6]) k.box(0.1, 0.5, 0.1, DARK, s * 0.68, 0.6, z);
      k.beam([s * 0.5, 0.66, -0.6], [s * 0.4, 0.98, 0.42], 0.08, WOOD);
    }
    k.box(1.3, 0.34, 0.07, PALE, 0, 0.72, -2.38); k.box(1.3, 0.34, 0.07, PALE, 0, 0.72, -0.52);
    k.beam([-0.42, 0.98, 0.4], [0.42, 0.98, 0.4], 0.07, DARK); k.beam([-0.75, 0.5, -1.45], [0.75, 0.5, -1.45], 0.1, DARK);
    k.box(0.72, 0.26, 0.03, cloth, 0, 0.76, -2.43); k.box(0.72, 0.05, 0.04, trim, 0, 0.8, -2.43);
  });
  const load = make(k => {
    k.crate(-0.3, 0, 0.45, 0.44, PALE, 0.1); k.crate(0.28, 0, 0.5, 0.36, WOOD, -0.2);
    for (const [x, z, s] of [[-0.25, -0.35, 1], [0.27, -0.2, 0.9], [0.05, -0.65, 0.8]] as const) k.ball(0.29 * s, HIDE, x, 0.2 * s, z, 0.85).box(0.1, 0.12, 0.1, ROPE, x, 0.4 * s, z);
  });
  const w = wheel(0.56, 0.12);
  return { body, top: 1.7, parts: { wheelL: { geo: w, at: [0.84, 0.56, -1.45] }, wheelR: { geo: w, at: [-0.84, 0.56, -1.45] }, load: { geo: load, at: [0, 0.72, -1.45] } } };
}

function ram(cloth: string, trim: string): Model {
  const body = make(k => {
    for (const s of [-1, 1]) {
      k.beam([s * 1.02, 0.5, -1.7], [s * 1.02, 0.5, 1.7], 0.2, WOOD);
      for (const z of [-1.55, 0, 1.55]) k.beam([s * 1.02, 0.5, z], [s * 0.98, 2.1, z], 0.16, DARK);
      k.beam([s * 0.98, 2.1, -1.8], [s * 0.98, 2.1, 1.8], 0.14, WOOD);
      k.beam([s * 1.0, 0.6, -1.5], [s * 1.0, 2.0, -0.1], 0.08, PALE); k.beam([s * 1.0, 0.6, 1.5], [s * 1.0, 2.0, 0.1], 0.08, PALE);
    }
    for (const z of [-1.55, 1.55]) k.beam([-1.02, 0.5, z], [1.02, 0.5, z], 0.14, WOOD);
    for (const z of [-1.55, 0, 1.55]) k.beam([-0.98, 2.1, z], [0.98, 2.1, z], 0.12, DARK);
    // 젖은 가죽을 덧댄 지붕
    k.roof(2.7, 3.9, 0.85, [[0, 1], [0.55, 0.42], [1, 0]], HIDE, 0, 4, 2.12);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) k.beam([0, 3.0, -1.7 + i * 0.85], [s * 1.36, 2.16, -1.7 + i * 0.85], 0.06, DARK);
    k.beam([0, 3.0, -2], [0, 3.0, 2], 0.12, DARK);
    for (const z of [-1.97, 1.97]) k.box(0.8, 0.55, 0.05, cloth, 0, 2.2, z).box(0.8, 0.07, 0.07, trim, 0, 2.3, z);
  });
  const log = make(k => {
    k.add(new THREE.CylinderGeometry(0.21, 0.24, 3.7, 10).rotateX(Math.PI / 2).translate(0.5, 0, 0.1), WOOD);
    for (const z of [-1.2, 0, 1.2]) k.add(new THREE.CylinderGeometry(0.26, 0.26, 0.12, 10).rotateX(Math.PI / 2).translate(0.5, 0, z), BRONZE);
    k.add(new THREE.CylinderGeometry(0.14, 0.31, 0.5, 8).rotateX(Math.PI / 2).translate(0.5, 0, 2.1), BRONZE);
    for (const z of [-1.2, 1.2]) for (const s of [-1, 1]) k.beam([0.5 + s * 0.2, 0.1, z], [0.5 + s * 0.12, 1.05, z], 0.04, ROPE);
  });
  const w = wheel(0.5, 0.2), parts: Model['parts'] = { log: { geo: log, at: [0, 1.08, 0] } };
  for (const [n, x, z] of [['wheelL', 1.25, 1.1], ['wheelR', -1.25, 1.1], ['wheelBL', 1.25, -1.1], ['wheelBR', -1.25, -1.1]] as const) parts[n] = { geo: w, at: [x, 0.5, z] };
  return { body, top: 3.5, parts };
}

function catapult(cloth: string, trim: string): Model {
  const body = make(k => {
    for (const s of [-1, 1]) {
      k.beam([s * 0.8, 0.62, -2], [s * 0.8, 0.62, 2], 0.22, WOOD);
      k.beam([s * 0.8, 0.7, 0.5], [s * 0.72, 2.15, 0.9], 0.18, DARK); k.beam([s * 0.8, 0.7, 1.75], [s * 0.72, 2.15, 0.95], 0.14, DARK);
      k.add(new THREE.CylinderGeometry(0.2, 0.2, 0.2, 10).rotateZ(Math.PI / 2).translate(s * 0.98, 0.82, 0.62), BRONZE);
    }
    for (const z of [-1.85, 1.85]) k.beam([-0.8, 0.62, z], [0.8, 0.62, z], 0.18, WOOD);
    k.beam([-0.95, 0.82, 0.62], [0.95, 0.82, 0.62], 0.2, ROPE); k.beam([-0.8, 2.15, 0.92], [0.8, 2.15, 0.92], 0.24, HIDE);
    k.add(new THREE.CylinderGeometry(0.13, 0.13, 1.5, 8).rotateZ(Math.PI / 2).translate(0, 0.78, -1.7), DARK);
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) k.add(new THREE.BoxGeometry(0.05, 0.75, 0.06).rotateX((i * Math.PI) / 2).translate(s * 0.95, 0.78, -1.7), PALE);
    for (const [x, y, z] of [[0.5, 0.86, 1.4], [0.15, 0.86, 1.5], [0.35, 1.1, 1.45]] as const) k.ball(0.18, '#8d8a80', x, y, z);
    k.box(0.9, 0.42, 0.05, cloth, 0, 1.68, 1.05).box(0.9, 0.06, 0.07, trim, 0, 1.76, 1.05);
  });
  // 팔은 꼬인 줄에 꽂혀 있고, 누우면 뒤(z-)로 내려간다.
  const arm = make(k => { k.beam([0, 0, 0], [0, 2.15, 0], 0.17, WOOD); for (const y of [0.5, 1, 1.5]) k.box(0.21, 0.08, 0.21, ROPE, 0, y, 0); k.add(new THREE.SphereGeometry(0.3, 9, 5, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).rotateX(Math.PI / 2).translate(0, 2.3, 0.08), DARK); });
  const stone = make(k => k.ball(0.22, '#8d8a80', 0, 2.3, 0.12));
  const w = wheel(0.52, 0.2), parts: Model['parts'] = { arm: { geo: arm, at: [0, 0.82, 0.62] }, stone: { geo: stone, at: [0, 0.82, 0.62] } };
  for (const [n, x, z] of [['wheelL', 1.06, 1.25], ['wheelR', -1.06, 1.25], ['wheelBL', 1.06, -1.25], ['wheelBR', -1.06, -1.25]] as const) parts[n] = { geo: w, at: [x, 0.52, z] };
  return { body, top: 2.9, parts };
}

const MAKE: Record<VehicleType, (cloth: string, trim: string) => Model> = { horse, cart, ram, catapult, ...ENGINES };
const cache = new Map<string, Model>();
export function vehicleModel(type: VehicleType, faction: FactionId): Model {
  const key = `${type}:${faction}`;
  let m = cache.get(key);
  if (!m) cache.set(key, (m = MAKE[type](FACTIONS[faction].color, '#f0dca8')));
  return m;
}

/** 말의 네 다리가 땅을 딛는 차례. 걸을 때는 하나씩, 달릴 때는 앞뒤가 둘씩 모인다. */
const LEGS = [['legFL', 0, 0], ['legFR', Math.PI, 0.7], ['legBL', Math.PI * 1.5, Math.PI], ['legBR', Math.PI * 0.5, Math.PI + 0.7]] as const;

export class Vehicles {
  readonly group = new THREE.Group();
  private seen = new Map<number, Seen>();
  private back = new THREE.MeshBasicMaterial({ color: '#1d2526', depthTest: false, transparent: true });

  constructor(private solid: THREE.Material) {}

  /** 사람(people.ts)과 같은 빠르기로 제자리를 따라간다. 그래서 탄 사람과 겹치고, 올라탈 때는 사람만 움직인다. now는 규칙 계산 사이까지 이은 시각 */
  update(state: GameState, camera: THREE.Camera, dt: number, now: number): void {
    const live = new Set<number>(), k = 1 - Math.exp(-dt * 16);
    for (const v of state.vehicles) {
      live.add(v.id);
      let old = this.seen.get(v.id);
      if (old && old.civId !== v.civId) { this.drop(v.id, old); old = undefined; } // 빼앗은 쪽의 빛깔로 다시 만든다.
      const s = old ?? this.build(state, v.id, v.type, v.civId, v.pos, v.facing), rider = v.rider !== null;
      const wasX = s.x, wasZ = s.z;
      if (Math.abs(v.pos.x - s.x) + Math.abs(v.pos.z - s.z) > 6) { s.x = v.pos.x; s.z = v.pos.z; }
      else { s.x += (v.pos.x - s.x) * k; s.z += (v.pos.z - s.z) * k; }
      s.f += Math.atan2(Math.sin(v.facing - s.f), Math.cos(v.facing - s.f)) * k;
      const sin = Math.sin(s.f), cos = Math.cos(s.f), ahead = (s.x - wasX) * sin + (s.z - wasZ) * cos, move = Math.abs(ahead) > 3 ? 0 : ahead;
      s.speed += (move / Math.max(dt, 1e-3) - s.speed) * (1 - Math.exp(-dt * 8));
      const reach = v.type === 'horse' ? 0.7 : 1.2, front = heightAt(s.x + sin * reach, s.z + cos * reach), rear = heightAt(s.x - sin * reach, s.z - cos * reach);
      s.tilt += (Math.atan2(rear - front, reach * 2) - s.tilt) * (1 - Math.exp(-dt * 10));
      s.root.position.set(s.x, heightAt(s.x, s.z), s.z);
      // 달리는 말은 도는 쪽으로 몸을 기울인다.
      s.lean += ((v.type === 'horse' ? -(v.steer ?? 0) * Math.min(0.09, Math.abs(s.speed) * 0.01) : 0) - s.lean) * (1 - Math.exp(-dt * 6));
      s.root.rotation.set(rider && v.type === 'horse' ? s.tilt * 0.4 : s.tilt, s.f, s.lean, 'YXZ');
      s.roll += move;
      this.pose(s, v.type, now, v.strikeAt, v.cooldown, Object.values(v.load).reduce((n, x) => n + (x ?? 0), 0), dt);
      if (GUNS[v.type]) this.gun(s, barrelOf(v), v.firedAt === undefined ? 9 : now - v.firedAt, k);
      this.assemble(s, v.readyAt === undefined ? 1 : THREE.MathUtils.clamp(1 - (v.readyAt - now) / RIDES[v.type].build, 0, 1));
      s.bar.visible = v.hp < v.maxHp * 0.98 && v.hurtAt !== undefined && now - v.hurtAt < 8;
      if (s.bar.visible) {
        s.bar.quaternion.copy(s.root.quaternion).invert().multiply(camera.quaternion);
        s.fill.scale.x = Math.max(0.01, v.hp / v.maxHp);
      }
    }
    for (const [id, s] of this.seen) if (!live.has(id)) this.drop(id, s);
  }
  private drop(id: number, s: Seen): void { this.group.remove(s.root); (s.fill.material as THREE.Material).dispose(); this.seen.delete(id); }
  /** 짜 맞추는 동안 몸통이 먼저 서고, 바퀴와 나머지가 하나씩 붙는다. */
  private assemble(s: Seen, p: number): void {
    if (p >= 1 && s.whole) return;
    const names = Object.keys(s.parts), each = 0.75 / names.length;
    s.body.scale.y = 0.35 + 0.65 * THREE.MathUtils.smoothstep(p, 0, 0.25);
    names.forEach((n, i) => s.parts[n].scale.setScalar(Math.max(0.001, THREE.MathUtils.smoothstep(p, 0.25 + each * i, 0.25 + each * (i + 1)))));
    s.whole = p >= 1;
  }

  private build(state: GameState, id: number, type: VehicleType, civId: number, pos: { x: number; z: number }, f: number): Seen {
    const faction = state.civs[civId].factionId, model = vehicleModel(type, faction), root = new THREE.Group(), parts: Record<string, THREE.Mesh> = {};
    const mesh = (geo: THREE.BufferGeometry) => { const m = new THREE.Mesh(geo, this.solid); m.castShadow = m.receiveShadow = true; root.add(m); return m; };
    const body = mesh(model.body);
    for (const [name, p] of Object.entries(model.parts)) { parts[name] = mesh(p.geo); parts[name].position.set(...p.at); }
    const bar = new THREE.Group(), fill = new THREE.Mesh(FILL, new THREE.MeshBasicMaterial({ color: FACTIONS[faction].color, depthTest: false, transparent: true })), back = new THREE.Mesh(BACK, this.back);
    fill.position.set(-0.8, 0, 0.01); back.renderOrder = 5; fill.renderOrder = 6;
    bar.add(back, fill); bar.position.y = model.top; root.add(bar);
    this.group.add(root);
    const s: Seen = { root, body, parts, bar, fill, x: pos.x, z: pos.z, f, roll: 0, gait: id, speed: 0, tilt: 0, lean: 0, aim: f, type, civId, whole: true };
    this.seen.set(id, s);
    return s;
  }

  /** 포탑과 포신을 돌리고, 쏜 뒤 포신이 물러났다 돌아온다. */
  private gun(s: Seen, way: number, ago: number, k: number): void {
    s.aim += Math.atan2(Math.sin(way - s.aim), Math.cos(way - s.aim)) * k;
    const g = GUNS[s.type]!, off = g.turret ? s.aim - s.f : 0, b = s.parts.barrel, kick = ago < 0 || ago > 1.2 ? 0 : (g.shell ? 0.42 : 0.07) * Math.min(1, ago / 0.04) * Math.exp(-Math.max(0, ago - 0.04) * (g.shell ? 5 : 30)), [, , z0] = vehicleModelAt(s.type);
    if (s.parts.turret) s.parts.turret.rotation.y = off;
    b.rotation.y = off; b.position.x = -Math.sin(off) * kick; b.position.z = z0 - Math.cos(off) * kick;
    s.body.position.z = g.shell ? -kick * 0.12 : 0; s.body.rotation.x = g.shell ? -kick * 0.05 : 0;
  }

  private pose(s: Seen, type: VehicleType, now: number, strikeAt: number | undefined, cooldown: number, load: number, dt: number): void {
    const P = s.parts;
    if (type === 'horse') {
      const v = Math.abs(s.speed), run = THREE.MathUtils.smoothstep(v, 5, 9), go = Math.min(1, v / 1.6);
      s.gait += dt * Math.sign(s.speed || 1) * (v * (1.9 - run * 0.75));
      for (const [name, walk, gallop] of LEGS) P[name].rotation.x = -Math.sin(s.gait + walk + (gallop - walk) * run) * (0.42 + 0.34 * run) * go;
      const bob = Math.sin(s.gait * (2 - run)) * (0.018 + 0.05 * run) * go;
      s.body.position.y = bob; P.tail.position.y = 1.16 + bob;
      s.body.rotation.x = Math.sin(s.gait + 1) * 0.05 * run;
      P.tail.rotation.set(-0.7 * run * go, 0, Math.sin(now * 1.7 + s.gait * 0.2) * 0.14);
      return;
    }
    if (type in ENGINES) {
      for (const n in P) if (n.startsWith('wheel')) P[n].rotation.x = s.roll / Math.max(0.3, P[n].position.y);
      if (P.load) { P.load.visible = load > 0.5; P.load.scale.setScalar(0.62 + 0.38 * Math.min(1, load / VEHICLES[type].load)); }
      return;
    }
    const r = type === 'cart' ? 0.56 : type === 'ram' ? 0.5 : 0.52;
    for (const n of ['wheelL', 'wheelR', 'wheelBL', 'wheelBR']) if (P[n]) P[n].rotation.x = s.roll / r;
    if (type === 'cart') { P.load.visible = load > 0.5; P.load.scale.setScalar(0.62 + 0.38 * Math.min(1, load / 200)); return; }
    if (type === 'ram') {
      // 뒤로 당겼다가(0.55초) 들이받고, 흔들리며 멎는다.
      const left = strikeAt === undefined ? -1 : strikeAt - now, since = 2.6 - 0.55 - cooldown;
      P.log.position.z = left > 0.12 ? -0.85 * THREE.MathUtils.smoothstep(0.55 - left, 0, 0.36) : left >= 0 ? -0.85 + 1.5 * (1 - left / 0.12) : cooldown > 0 && since < 2 ? 0.65 * Math.cos(since * 4.6) * Math.exp(-Math.max(0, since) * 2.4) : 0;
      return;
    }
    // 투석기: 놓는 순간 팔이 가로대까지 튀어 오르고, 다시 감는 동안 천천히 눕는다.
    const REST = -1.32, UP = 0.12, left = strikeAt === undefined ? -1 : strikeAt - now, wound = 1 - THREE.MathUtils.clamp((cooldown - 0.6) / 3.6, 0, 1);
    const a = left >= 0 ? (left < 0.12 ? REST + (UP - REST) * (1 - left / 0.12) : REST) : cooldown > 0 ? UP + (REST - UP) * wound : REST;
    P.arm.rotation.x = P.stone.rotation.x = a;
    P.stone.visible = left >= 0.02 || (left < 0 && wound > 0.96);
  }
}
const vehicleModelAt = (type: VehicleType) => vehicleModel(type, 'moru').parts.barrel.at;
const BACK = new THREE.PlaneGeometry(1.68, 0.2), FILL = new THREE.PlaneGeometry(1.6, 0.12).translate(0.8, 0, 0);
