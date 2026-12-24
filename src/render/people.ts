import * as THREE from 'three';
import { FACTIONS } from '../sim/config';
import type { GameState, ResourceKind, Unit } from '../sim/types';
import { paint } from './kit';
import { PERSON } from './person';
import { heightAt } from './terrain';

const CAP = 256;
const CARGO: Record<ResourceKind, string> = { wood: '#94663c', stone: '#9ba0a2', food: '#d5476a' };

/** 모든 사람을 부품별로 한 번에 그린다. 사람이 늘어도 그리기 호출은 늘지 않는다. */
export class People {
  readonly group = new THREE.Group();
  /** 화면에 보이는 위치. 규칙 계산 사이를 부드럽게 잇는다. */
  readonly shown = new Map<number, { x: number; z: number; f: number; phase: number }>();
  private parts = new Map<string, THREE.InstancedMesh>();
  private counts = new Map<string, number>();
  private root = new THREE.Matrix4();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  private c = new THREE.Color();

  constructor() {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
    for (const [name, make] of Object.entries(PERSON)) this.add(name, make(), mat, true);
    this.add('cargo', paint(new THREE.BoxGeometry(0.46, 0.4, 0.36), '#ffffff'), mat, true);
    this.add('ring', new THREE.RingGeometry(0.5, 0.64, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff4d2', transparent: true, opacity: 0.9, depthWrite: false }), false);
    this.add('hpBack', new THREE.PlaneGeometry(0.96, 0.13), new THREE.MeshBasicMaterial({ color: '#1d2526', depthTest: false, transparent: true }), false, 5);
    this.add('hpFill', new THREE.PlaneGeometry(0.9, 0.08).translate(0.45, 0, 0), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }), false, 6);
  }

  private add(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean, order = 0): void {
    const mesh = new THREE.InstancedMesh(geo, mat, CAP);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, new THREE.Color('#ffffff'));
    mesh.frustumCulled = false; mesh.castShadow = shadow; mesh.renderOrder = order; mesh.count = 0;
    this.parts.set(name, mesh); this.group.add(mesh);
  }

  private put(name: string, m: THREE.Matrix4, color = '#ffffff'): void {
    const i = this.counts.get(name) ?? 0;
    if (i >= CAP) return;
    const mesh = this.parts.get(name)!;
    mesh.setMatrixAt(i, m); mesh.setColorAt(i, this.c.set(color));
    this.counts.set(name, i + 1);
  }

  private joint(name: string, x: number, y: number, z: number, rx: number, color?: string): void {
    this.q.setFromEuler(this.e.set(rx, 0, 0));
    this.m.compose(this.v.set(x, y, z), this.q, this.one).premultiply(this.root);
    this.put(name, this.m, color);
  }

  update(state: GameState, dt: number, camera: THREE.Camera, selected: Set<number>): void {
    this.counts.clear();
    const k = 1 - Math.exp(-dt * 16), alive = new Set<number>();
    for (const u of state.units) {
      alive.add(u.id);
      let s = this.shown.get(u.id);
      if (!s) this.shown.set(u.id, (s = { x: u.pos.x, z: u.pos.z, f: u.facing, phase: u.id }));
      if (Math.hypot(u.pos.x - s.x, u.pos.z - s.z) > 6) { s.x = u.pos.x; s.z = u.pos.z; }
      s.x += (u.pos.x - s.x) * k; s.z += (u.pos.z - s.z) * k;
      s.f += Math.atan2(Math.sin(u.facing - s.f), Math.cos(u.facing - s.f)) * k;
      s.phase += dt * (u.activity === 'walk' ? (u.hero ? 11 : 9) : 7);
      this.person(state, u, s, camera, selected);
    }
    for (const id of this.shown.keys()) if (!alive.has(id)) this.shown.delete(id);
    for (const [name, mesh] of this.parts) {
      mesh.count = this.counts.get(name) ?? 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private person(state: GameState, u: Unit, s: { x: number; z: number; f: number; phase: number }, camera: THREE.Camera, selected: Set<number>): void {
    const y = heightAt(s.x, s.z), down = u.activity === 'down', walk = u.activity === 'walk';
    const work = u.activity === 'gather' || u.activity === 'build' || u.activity === 'fight';
    const swing = walk ? Math.sin(s.phase) * 0.75 : 0;
    const strike = work ? -1.5 + Math.max(0, Math.sin(s.phase)) * 1.4 : -swing;
    const size = u.hero ? 1.02 : 0.88;
    this.q.setFromEuler(this.e.set(down ? -Math.PI / 2 : 0, s.f, 0, 'YXZ'));
    this.e.order = 'XYZ';
    this.root.compose(this.v.set(s.x, y + (down ? 0.25 : walk ? Math.abs(Math.sin(s.phase)) * 0.05 : 0), s.z), this.q, new THREE.Vector3(size, size, size));
    const color = FACTIONS[state.civs[u.civId].factionId].color;
    this.put('body', this.root, color);
    this.put('trim', this.root); this.put('head', this.root);
    this.put(u.hero ? 'hero' : u.job, this.root);
    this.joint('leg', -0.12, 0.73, 0, swing); this.joint('leg', 0.12, 0.73, 0, -swing);
    const carrying = !!u.carry && u.carry.amount >= 1 && !work;
    this.joint('arm', -0.32, 1.3, 0, carrying ? -1.15 : swing);
    if (u.job === 'soldier' && !u.hero && !carrying) this.joint('shield', -0.32, 1.3, 0, u.activity === 'fight' ? -0.5 : swing * 0.5);
    this.joint('arm', 0.32, 1.3, 0, carrying ? -1.15 : strike);
    if (carrying) this.joint('cargo', 0, 1.06, 0.45, 0, CARGO[u.carry!.kind]);
    else if (!down) {
      const tool = u.activity === 'gather' ? 'pick' : u.activity === 'build' ? 'hammer' : u.job === 'soldier' || u.activity === 'fight' ? 'spear' : u.job === 'builder' ? 'hammer' : 'pick';
      this.joint(tool, 0.32, 1.3, 0, strike);
    }
    if (u.squadId !== null && selected.has(u.squadId) && !down) {
      this.m.makeTranslation(s.x, y + 0.14, s.z); this.put('ring', this.m);
    }
    if (u.hp < u.maxHp && !down) {
      const r = Math.max(0.02, u.hp / u.maxHp);
      this.m.compose(this.v.set(s.x, y + 2.35 * size, s.z), camera.quaternion, this.one);
      this.put('hpBack', this.m);
      this.m.multiply(new THREE.Matrix4().makeTranslation(-0.45, 0, 0.01)).multiply(new THREE.Matrix4().makeScale(r, 1, 1));
      this.put('hpFill', this.m, u.civId === 0 ? '#8fd160' : '#ec6a4c');
    }
  }
}
