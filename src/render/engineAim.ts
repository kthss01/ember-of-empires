import * as THREE from 'three';
import { BARRIER, BUILDINGS } from '../sim/config';
import { VEHICLES } from '../sim/items';
import { baseOf } from '../sim/rides';
import { mayBreak } from '../sim/law';
import { lookup, nearBuildings } from '../sim/lookup';
import { along, gap, isBarrier } from '../sim/shape';
import type { Building, GameState, Unit, Vehicle } from '../sim/types';
import { engineSpot, ramTarget } from '../sim/vehicle';
import { heightAt } from './terrain';

const SEG = 48, DOTS = 18, GRAVITY = 9.8, FROM = 3;

/** 충차가 바라보는 건물. ready면 지금 들이받아 닿고, 아니면 앞에 있지만 아직 멀다. legal이 아니면 법으로 막혀 있다. */
export interface RamView { building: Building; ready: boolean; legal: boolean }
export function ramView(state: GameState, v: Vehicle): RamView | null {
  const L = lookup(state), hit = ramTarget(L, v), found = (building: Building, ready: boolean): RamView => ({ building, ready, legal: mayBreak(state, v.civId, building.civId, building) });
  if (hit) return found(hit, true);
  for (let d = VEHICLES[v.type].radius + 1; d < 13; d += 1) {
    const p = { x: v.pos.x + Math.sin(v.facing) * d, z: v.pos.z + Math.cos(v.facing) * d }, b = nearBuildings(L, p).find(x => x.civId !== v.civId && gap(x, p) < 0.8);
    if (b) return found(b, false);
  }
  return null;
}

/** 투석기를 당기는 동안 돌이 떨어질 자리와 날아갈 길을 보여 준다. */
export class EngineAim {
  readonly group = new THREE.Group();
  private ring: THREE.Mesh;
  private dots: THREE.InstancedMesh;
  private m = new THREE.Matrix4();
  /** 충차가 부술 건물의 둘레. 다시 들이받을 수 있을 때까지 조금씩 차오른다. */
  private mark: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private marked = -1;

  constructor() {
    const geo = new THREE.BufferGeometry(), idx: number[] = [];
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 1) * 6), 3));
    for (let i = 0; i < SEG; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffb35c', transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.ring = new THREE.Mesh(geo, mat);
    this.dots = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.13, 0), mat, DOTS);
    this.mark = new THREE.Mesh(geo.clone(), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false }));
    for (const o of [this.ring, this.dots, this.mark]) { o.frustumCulled = false; o.renderOrder = 6; this.group.add(o); }
    this.ring.visible = this.dots.visible = this.mark.visible = false;
  }

  /** 건물의 겉면을 따라 땅에 띠를 두른다. */
  private outline(b: Building): void {
    this.marked = b.id;
    const p = this.mark.geometry.getAttribute('position') as THREE.BufferAttribute, wall = isBarrier(b.type), a = along(b.rot), L = BARRIER.halfLength + 0.3, T = BARRIER.halfThick + 0.35, r0 = BUILDINGS[b.type].radius + 0.25;
    for (let i = 0; i <= SEG; i++) {
      const t = (i / SEG) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      for (const [k, wide] of [0, 0.3].entries()) {
        let x = c * (r0 + wide), z = s * (r0 + wide);
        if (wall) { const m = 1 / Math.max(Math.abs(c), Math.abs(s)), u = c * m * (L + wide), w = s * m * (T + wide); x = a.x * u - a.z * w; z = a.z * u + a.x * w; }
        p.setXYZ(i * 2 + k, b.pos.x + x, heightAt(b.pos.x + x, b.pos.z + z) + 0.16, b.pos.z + z);
      }
    }
    p.needsUpdate = true;
  }
  private ram(state: GameState, v: Vehicle | undefined): void {
    const view = v && baseOf(v.type) === 'ram' ? ramView(state, v) : null;
    this.mark.visible = !!view;
    if (!view) { this.marked = -1; return; }
    if (view.building.id !== this.marked) this.outline(view.building);
    const { color, opacity } = !view.legal ? { color: '#9fb1b5', opacity: 0.45 } : view.ready ? { color: '#ffb35c', opacity: 0.95 } : { color: '#ffd9a0', opacity: 0.4 };
    this.mark.material.color.set(color); this.mark.material.opacity = opacity;
    this.mark.geometry.setDrawRange(0, Math.round(SEG * (view.ready && view.legal ? 1 - v!.cooldown / VEHICLES[v!.type].cooldown : 1)) * 6);
  }

  update(state: GameState, hero: Unit): void {
    const v = hero.vehicleId === null ? undefined : state.vehicles.find(x => x.id === hero.vehicleId);
    this.ram(state, v);
    this.ring.visible = this.dots.visible = !!v && baseOf(v.type) === 'catapult' && hero.draw > 0.02;
    if (!v || !this.ring.visible) return;
    const { at, radius, seconds } = engineSpot(v, hero.draw), p = this.ring.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i <= SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      for (const [k, r] of [radius - 0.22, radius].entries()) { const x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r; p.setXYZ(i * 2 + k, x, heightAt(x, z) + 0.14, z); }
    }
    p.needsUpdate = true;
    const y0 = heightAt(v.pos.x, v.pos.z) + FROM, y1 = heightAt(at.x, at.z), up = (y1 - y0) / seconds + (GRAVITY * seconds) / 2;
    for (let i = 0; i < DOTS; i++) {
      const t = ((i + 1) / (DOTS + 1)) * seconds, k = t / seconds;
      this.dots.setMatrixAt(i, this.m.makeTranslation(v.pos.x + (at.x - v.pos.x) * k, y0 + up * t - (GRAVITY * t * t) / 2, v.pos.z + (at.z - v.pos.z) * k));
    }
    this.dots.instanceMatrix.needsUpdate = true;
  }
}
