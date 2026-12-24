import * as THREE from 'three';
import { WORLD } from '../sim/config';
import type { BuildingType, GameState, Unit, Vec2 } from '../sim/types';
import { buildingModel } from './architecture';
import { Beasts } from './beasts';
import { Buildings, roofOf } from './buildings';
import { Rig } from './camera';
import { Daylight } from './daylight';
import { Effects } from './effects';
import { Grass } from './grass';
import { mountains } from './mountains';
import { pebbles } from './nature';
import { People } from './people';
import { Resources } from './resources';
import { Sites } from './sites';
import { heightAt, Terrain } from './terrain';
import { Town } from './town';
import { Vehicles } from './vehicles';

const SKY = '#f3d9b8';

export class GameView {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 460);
  readonly people = new People();
  readonly effects = new Effects();
  readonly rig = new Rig(roofOf);
  private scene = new THREE.Scene();
  private terrain = new Terrain();
  private sun = new THREE.DirectionalLight('#ffe2b8', 3.1);
  private solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true });
  private buildings = new Buildings(this.solid);
  private hemi = new THREE.HemisphereLight('#dcecff', '#8a7a52', 1.35);
  private beasts = new Beasts(this.solid);
  private vehicles = new Vehicles(this.solid);
  private sites = new Sites(this.solid);
  private town = new Town(this.solid);
  private day: Daylight;
  private grass = new Grass();
  private resources = new Resources(this.solid);
  private ghost = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false }));
  private marker: THREE.Mesh;
  private markerUntil = 0;
  private clock = 0;
  private look = new THREE.Vector3();
  private ray = new THREE.Raycaster();
  private ready = false;
  private slow = 0;
  private ratio = Math.min(devicePixelRatio, 1.75);

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.localClippingEnabled = true; // 짓는 중인 건물을 높이로 잘라 보여 준다(buildings.ts).
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, 85, 390);
    this.day = new Daylight(this.scene, this.sun, this.hemi, this.renderer);
    this.scene.add(this.hemi, this.day.group, this.vehicles.group, this.beasts.group, this.sites.group, this.town.group, this.buildings.group);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.05;
    Object.assign(this.sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 150 });
    this.scene.add(this.sun, this.sun.target, this.terrain.group, this.people.group);
    const stones = new THREE.InstancedMesh(pebbles(), this.solid, 150), at = new THREE.Matrix4();
    const rnd = (n: number) => { const v = Math.sin(n * 127.1 + 1246.8) * 43758.5453; return v - Math.floor(v); };
    for (let i = 0; i < 150; i++) {
      const c = Math.floor(i / 6), x = (rnd(c + 900) - 0.5) * 154 + (rnd(i) - 0.5) * 5, z = (rnd(c + 1900) - 0.5) * 154 + (rnd(i + 300) - 0.5) * 5;
      stones.setMatrixAt(i, at.makeRotationY(i).scale(new THREE.Vector3().setScalar(0.75 + rnd(i + 600) * 0.6)).setPosition(x, heightAt(x, z) - 0.02, z));
    }
    stones.receiveShadow = true;
    this.scene.add(this.resources.group, this.grass.group, stones, mountains());
    this.ghost.visible = false;
    this.marker = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.45, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff4d2', transparent: true, depthTest: false }));
    this.marker.visible = false; this.marker.renderOrder = 4;
    this.scene.add(this.ghost, this.marker, this.effects.group);
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  resize(): void {
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.camera.aspect = innerWidth / innerHeight;
    this.camera.updateProjectionMatrix();
  }

  /** 가리킨 땅. 땅의 삼각형을 모두 검사하면 10ms가 넘어, 높이 함수를 따라가며 찾는다. */
  groundAt(clientX: number, clientY: number): Vec2 | null {
    this.ray.setFromCamera(new THREE.Vector2((clientX / innerWidth) * 2 - 1, 1 - (clientY / innerHeight) * 2), this.camera);
    const { origin: o, direction: d } = this.ray.ray, above = (t: number) => o.y + d.y * t - heightAt(o.x + d.x * t, o.z + d.z * t);
    let t = 0, before = 0, gap = above(0);
    while (gap > 0) {
      before = t; t += Math.max(0.25, gap * 0.7);
      if (t > 300) return null;
      gap = above(t);
    }
    for (let i = 0; i < 12; i++) { const mid = (before + t) / 2; if (above(mid) > 0) before = mid; else t = mid; }
    const at = { x: o.x + d.x * t, z: o.z + d.z * t }, edge = WORLD / 2 + 22;
    return Math.abs(at.x) < edge && Math.abs(at.z) < edge ? at : null;
  }

  /** 그림자 지도만 끄면 마지막 그림자가 굳어 남으므로 빛의 그림자까지 함께 바꾼다. */
  setShadows(on: boolean): void { this.renderer.shadowMap.enabled = this.sun.castShadow = on; }

  mark(at: Vec2): void {
    this.marker.position.set(at.x, heightAt(at.x, at.z) + 0.25, at.z);
    this.markerUntil = this.clock + 1.2;
  }

  setGhost(type: BuildingType | null, state?: GameState, civId = 0, at?: Vec2, ok = true, rot = 0): void {
    this.ghost.visible = !!type;
    if (!type || !state || !at) return;
    this.ghost.geometry = buildingModel(type, state.civs[civId].factionId, state.civs[civId].era).solid;
    (this.ghost.material as THREE.MeshBasicMaterial).color.set(ok ? '#b9f28c' : '#ff7a5c');
    this.ghost.position.set(at.x, heightAt(at.x, at.z) + 0.05, at.z);
    this.ghost.rotation.y = rot;
  }

  /** ahead는 마지막 규칙 계산 뒤로 흐른 초 */
  render(state: GameState, hero: Unit, dt: number, selected: Set<number>, ahead = 0): void {
    this.clock += dt;
    this.adapt(dt);
    this.terrain.update(state);
    this.people.update(state, dt, this.camera, selected, ahead);
    this.beasts.update(state, this.people.shown, dt, state.time + ahead);
    this.vehicles.update(state, this.people.shown, this.camera, dt, state.time + ahead);
    this.buildings.update(state, this.camera);
    const s = this.people.shown.get(hero.id)!;
    const target = new THREE.Vector3(s.x, heightAt(s.x, s.z), s.z);
    this.look.lerp(target, this.ready ? 1 - Math.exp(-dt * 20) : 1);
    this.ready = true;
    this.rig.update(this.camera, this.look, dt, state);
    this.effects.update(state, hero, this.people.shown, this.camera, dt, ahead);
    this.resources.update(state, this.look, this.clock, this.camera);
    this.grass.update(state, this.look, this.clock);
    this.day.update(state.time + ahead, this.look, this.camera);
    this.sites.update(state, this.clock, this.day.night);
    this.town.update(state, this.look, this.camera, this.clock, this.day.night);
    const left = this.markerUntil - this.clock;
    this.marker.visible = left > 0;
    if (left > 0) { this.marker.scale.setScalar(0.7 + left * 0.5); (this.marker.material as THREE.MeshBasicMaterial).opacity = Math.min(1, left * 1.6); }
    this.renderer.render(this.scene, this.camera);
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
}
