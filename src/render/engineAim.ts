import * as THREE from 'three';
import type { GameState, Unit } from '../sim/types';
import { engineSpot } from '../sim/vehicle';
import { heightAt } from './terrain';

const SEG = 48, DOTS = 18, GRAVITY = 9.8, FROM = 3;

/** 투석기를 당기는 동안 돌이 떨어질 자리와 날아갈 길을 보여 준다. */
export class EngineAim {
  readonly group = new THREE.Group();
  private ring: THREE.Mesh;
  private dots: THREE.InstancedMesh;
  private m = new THREE.Matrix4();

  constructor() {
    const geo = new THREE.BufferGeometry(), idx: number[] = [];
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 1) * 6), 3));
    for (let i = 0; i < SEG; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ color: '#ffb35c', transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.ring = new THREE.Mesh(geo, mat);
    this.dots = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.13, 0), mat, DOTS);
    for (const o of [this.ring, this.dots]) { o.frustumCulled = false; o.renderOrder = 6; this.group.add(o); }
    this.group.visible = false;
  }

  update(state: GameState, hero: Unit): void {
    const v = hero.vehicleId === null ? undefined : state.vehicles.find(x => x.id === hero.vehicleId);
    this.group.visible = v?.type === 'catapult' && hero.draw > 0.02;
    if (!v || !this.group.visible) return;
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
