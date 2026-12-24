import * as THREE from 'three';
import { BUILDINGS, FACTIONS } from '../sim/config';
import type { BuildingType, Era, GameState, ResourceKind, Unit, Vec2 } from '../sim/types';
import { clamp } from '../sim/util';
import { buildingModel } from './architecture';
import { merge, paint } from './kit';
import { farHills, meadowGeometries, nodeGeometries } from './nature';
import { People } from './people';
import { heightAt, Terrain } from './terrain';

const SKY = '#f3d9b8';

function modelHeight(g: THREE.BufferGeometry): number {
  if (!g.boundingBox) g.computeBoundingBox();
  return g.boundingBox!.max.y;
}

export class GameView {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 420);
  readonly people = new People();
  yaw = Math.PI * 0.75;
  pitch = 0.42;
  distance = 13;
  private scene = new THREE.Scene();
  private terrain = new Terrain();
  private sun = new THREE.DirectionalLight('#ffe2b8', 3.1);
  private solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true });
  private buildings = new Map<number, { root: THREE.Group; body: THREE.Mesh; glow: THREE.Mesh; era: Era; frame: THREE.Mesh; bar: THREE.Group; fill: THREE.Mesh }>();
  private glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  private meadow: { mesh: THREE.InstancedMesh; spots: { x: number; z: number; r: number; s: number }[] }[] = [];
  private meadowKey = '';
  private nodes: { kind: ResourceKind; meshes: THREE.InstancedMesh[] }[] = [];
  private ghost = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false }));
  private marker: THREE.Mesh;
  private markerUntil = 0;
  private clock = 0;
  private look = new THREE.Vector3();
  private ready = false;
  private slow = 0;
  private ratio = Math.min(devicePixelRatio, 1.75);

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, 70, 210);
    this.scene.add(new THREE.HemisphereLight('#dcecff', '#8a7a52', 1.35));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.05;
    Object.assign(this.sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 150 });
    this.scene.add(this.sun, this.sun.target, this.terrain.group, this.people.group);
    for (const kind of ['wood', 'stone', 'food'] as const) {
      const meshes = nodeGeometries(kind).map(g => {
        const m = new THREE.InstancedMesh(g, this.solid, 200);
        m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0;
        this.scene.add(m);
        return m;
      });
      this.nodes.push({ kind, meshes });
    }
    meadowGeometries().forEach(({ geo, count }, kind) => {
      const mesh = new THREE.InstancedMesh(geo, this.solid, count), spots = [];
      const rnd = (n: number) => { const v = Math.sin(n * 127.1 + kind * 311.7) * 43758.5453; return v - Math.floor(v); };
      for (let i = 0; i < count; i++) {
        // 몇 포기씩 모여 자라게 한다.
        const c = Math.floor(i / 6), a = rnd(i * 3 + 1) * 6.283, d = rnd(i * 3 + 2) * 3.2;
        spots.push({ x: (rnd(c + 900) - 0.5) * 154 + Math.cos(a) * d, z: (rnd(c + 1900) - 0.5) * 154 + Math.sin(a) * d, r: a, s: 0.75 + rnd(i * 3) * 0.6 });
      }
      mesh.frustumCulled = false; mesh.receiveShadow = true;
      this.meadow.push({ mesh, spots }); this.scene.add(mesh);
    });
    this.scene.add(new THREE.Mesh(farHills(), this.solid));
    this.ghost.visible = false;
    this.marker = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.45, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff4d2', transparent: true, depthTest: false }));
    this.marker.visible = false; this.marker.renderOrder = 4;
    this.scene.add(this.ghost, this.marker);
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize(): void {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  /** 화면 기준 입력을 땅 위의 방향으로 바꾼다. */
  toWorld(right: number, forward: number): Vec2 {
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    return { x: -s * forward + c * right, z: -c * forward - s * right };
  }

  groundAt(clientX: number, clientY: number): Vec2 | null {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((clientX / innerWidth) * 2 - 1, 1 - (clientY / innerHeight) * 2), this.camera);
    const hit = ray.intersectObject(this.terrain.ground, false)[0];
    return hit ? { x: hit.point.x, z: hit.point.z } : null;
  }

  mark(at: Vec2): void {
    this.marker.position.set(at.x, heightAt(at.x, at.z) + 0.25, at.z);
    this.markerUntil = this.clock + 1.2;
  }

  setGhost(type: BuildingType | null, state?: GameState, civId = 0, at?: Vec2, ok = true): void {
    this.ghost.visible = !!type;
    if (!type || !state || !at) return;
    this.ghost.geometry = buildingModel(type, state.civs[civId].factionId, state.civs[civId].era).solid;
    (this.ghost.material as THREE.MeshBasicMaterial).color.set(ok ? '#b9f28c' : '#ff7a5c');
    this.ghost.position.set(at.x, heightAt(at.x, at.z) + 0.05, at.z);
  }

  render(state: GameState, hero: Unit, dt: number, selected: Set<number>): void {
    this.clock += dt;
    this.adapt(dt);
    this.terrain.update(state);
    this.people.update(state, dt, this.camera, selected);
    this.updateNodes(state);
    this.updateBuildings(state);
    this.updateMeadow(state);
    const s = this.people.shown.get(hero.id)!;
    const target = new THREE.Vector3(s.x, heightAt(s.x, s.z) + 1.7, s.z);
    this.look.lerp(target, this.ready ? 1 - Math.exp(-dt * 12) : 1);
    this.ready = true;
    this.pitch = clamp(this.pitch, 0.12, 1.25);
    const flat = Math.cos(this.pitch) * this.distance;
    this.camera.position.set(this.look.x + Math.sin(this.yaw) * flat, this.look.y + Math.sin(this.pitch) * this.distance, this.look.z + Math.cos(this.yaw) * flat);
    this.camera.position.y = Math.max(this.camera.position.y, heightAt(this.camera.position.x, this.camera.position.z) + 0.6);
    this.camera.lookAt(this.look);
    this.sun.target.position.copy(this.look);
    this.sun.position.set(this.look.x + 38, this.look.y + 46, this.look.z + 22);
    const left = this.markerUntil - this.clock;
    this.marker.visible = left > 0;
    if (left > 0) { this.marker.scale.setScalar(0.7 + left * 0.5); (this.marker.material as THREE.MeshBasicMaterial).opacity = Math.min(1, left * 1.6); }
    this.renderer.render(this.scene, this.camera);
  }

  /** 건물이 들어선 자리의 풀은 치운다. */
  private updateMeadow(state: GameState): void {
    const key = state.buildings.map(b => b.id).join();
    if (key === this.meadowKey) return;
    this.meadowKey = key;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3();
    for (const { mesh, spots } of this.meadow) {
      let n = 0;
      for (const s of spots) {
        if (state.buildings.some(b => Math.hypot(b.pos.x - s.x, b.pos.z - s.z) < BUILDINGS[b.type].radius + 0.9)) continue;
        mesh.setMatrixAt(n++, m.compose(p.set(s.x, heightAt(s.x, s.z) - 0.02, s.z), q.setFromAxisAngle(up, s.r), sc.setScalar(s.s)));
      }
      mesh.count = n; mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** 느린 상태가 몇 초 이어지면 해상도를 한 단계 낮춘다. */
  private adapt(dt: number): void {
    this.slow = Math.max(0, this.slow + (dt > 0.036 ? dt : -dt * 2));
    if (this.slow < 4 || this.ratio <= 0.7) return;
    this.slow = 0;
    this.ratio = Math.max(0.7, this.ratio * 0.85);
    this.renderer.setPixelRatio(this.ratio);
    this.resize();
  }

  private updateNodes(state: GameState): void {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3();
    for (const { kind, meshes } of this.nodes) {
      const n = meshes.map(() => 0);
      for (const node of state.nodes) {
        if (node.kind !== kind) continue;
        const v = node.id % meshes.length;
        if (n[v] >= 200) continue;
        const s = (0.85 + ((node.id * 37) % 50) / 130) * (0.45 + 0.55 * (node.amount / node.max));
        m.compose(p.set(node.pos.x, heightAt(node.pos.x, node.pos.z) - 0.05, node.pos.z), q.setFromAxisAngle(up, node.id * 1.7), sc.setScalar(s));
        meshes[v].setMatrixAt(n[v]++, m);
      }
      meshes.forEach((mesh, i) => { mesh.count = n[i]; mesh.instanceMatrix.needsUpdate = true; });
    }
  }

  private updateBuildings(state: GameState): void {
    const live = new Set<number>();
    for (const b of state.buildings) {
      live.add(b.id);
      let v = this.buildings.get(b.id);
      if (!v) {
        const r = BUILDINGS[b.type].radius, root = new THREE.Group();
        const era = state.civs[b.civId].era, model = buildingModel(b.type, state.civs[b.civId].factionId, era);
        const body = new THREE.Mesh(model.solid, this.solid), glow = new THREE.Mesh(model.glow ?? new THREE.BufferGeometry(), this.glow);
        body.castShadow = body.receiveShadow = true;
        const post = (x: number, z: number) => paint(new THREE.CylinderGeometry(0.07, 0.09, 3, 5).translate(x, 1.5, z), '#a67c4e');
        const rail = (w: number, d: number, x: number, y: number, z: number) => paint(new THREE.BoxGeometry(w, 0.1, d).translate(x, y, z), '#c49a65');
        const e = r * 0.8;
        const frame = new THREE.Mesh(merge([post(e, e), post(-e, e), post(e, -e), post(-e, -e), rail(e * 2, 0.1, 0, 1.4, e), rail(e * 2, 0.1, 0, 1.4, -e), rail(0.1, e * 2, e, 2.4, 0), rail(0.1, e * 2, -e, 2.4, 0), rail(e * 2, e * 2, 0, 0.05, 0)]), this.solid);
        frame.castShadow = true;
        const bar = new THREE.Group();
        const back = new THREE.Mesh(new THREE.PlaneGeometry(3.12, 0.32), new THREE.MeshBasicMaterial({ color: '#1d2526', depthTest: false, transparent: true }));
        const fill = new THREE.Mesh(new THREE.PlaneGeometry(3, 0.2).translate(1.5, 0, 0), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }));
        fill.position.set(-1.5, 0, 0.01); back.renderOrder = 5; fill.renderOrder = 6;
        bar.add(back, fill); bar.position.y = b.type === 'wall' ? 3.4 : modelHeight(model.solid) + 0.6;
        root.position.set(b.pos.x, heightAt(b.pos.x, b.pos.z), b.pos.z);
        root.add(body, glow, frame, bar);
        body.rotation.y = glow.rotation.y = frame.rotation.y = b.rot;
        this.scene.add(root);
        this.buildings.set(b.id, (v = { root, body, glow, era, frame, bar, fill }));
      }
      const done = b.progress >= 1, era = state.civs[b.civId].era;
      if (v.era !== era) { // 시대가 오르면 건물도 새 모습이 된다.
        const model = buildingModel(b.type, state.civs[b.civId].factionId, era);
        v.era = era; v.body.geometry = model.solid; v.glow.geometry = model.glow ?? new THREE.BufferGeometry();
        v.bar.position.y = modelHeight(model.solid) + 0.6;
      }
      v.glow.visible = done;
      v.frame.visible = !done;
      v.body.visible = b.progress > 0.02;
      v.body.scale.y = done ? 1 : Math.max(0.05, b.progress);
      v.bar.visible = !done || b.hp < b.maxHp * 0.98;
      if (v.bar.visible) {
        v.bar.quaternion.copy(this.camera.quaternion);
        const cost = BUILDINGS[b.type].cost, total = cost.wood + cost.stone + cost.food;
        const got = b.delivered.wood + b.delivered.stone + b.delivered.food;
        v.fill.scale.x = Math.max(0.01, done ? b.hp / b.maxHp : (total ? got / total : 1) * 0.5 + b.progress * 0.5);
        (v.fill.material as THREE.MeshBasicMaterial).color.set(done ? FACTIONS[state.civs[b.civId].factionId].color : '#ffc860');
      }
    }
    for (const [id, v] of this.buildings) if (!live.has(id)) {
      this.scene.remove(v.root); v.frame.geometry.dispose(); this.buildings.delete(id);
    }
  }
}
