import * as THREE from 'three';
import { BARRIER, BUILDINGS, FACTIONS, WORLD } from '../sim/config';
import { costEntries } from '../sim/goods';
import { landOf } from '../sim/land';
import { isBarrier } from '../sim/shape';
import type { BuildingType, Era, GameState, ResourceNode, Unit, Vec2 } from '../sim/types';
import { Ambience } from './ambience';
import { ageTint } from './moment';
import { seasonal } from './season';
import { buildingModel } from './architecture';
import { Beasts } from './beasts';
import { Rig } from './camera';
import { Daylight } from './daylight';
import { EngineAim } from './engineAim';
import { Effects } from './effects';
import { merge, paint } from './kit';
import { Grass } from './grass';
import { mountains } from './mountains';
import { Pageant } from './pageant';
import { People } from './people';
import { Placing, type PlaceSpot, type TaskView } from './placing';
import { Resources } from './resources';
import { Sites } from './sites';
import { heightAt, Terrain } from './terrain';
import { Town } from './town';
import { Vehicles } from './vehicles';

const SKY = '#f3d9b8';

function modelHeight(g: THREE.BufferGeometry): number {
  if (!g.boundingBox) g.computeBoundingBox();
  return g.boundingBox!.max.y;
}

/** 아직 모델이 없는 건물은 벼림터 모습으로 대신한다. 모델이 모두 갖춰지면 지워도 된다. */
const missing = new Set<BuildingType>();
const modelFor: typeof buildingModel = (type, ...rest) => {
  if (!missing.has(type)) try { return buildingModel(type, ...rest); } catch { missing.add(type); }
  return buildingModel('workshop', ...rest);
};

export class GameView {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 640);
  readonly people = new People();
  readonly effects = new Effects();
  readonly rig = new Rig((b, state) => modelHeight(modelFor(b.type, state.civs[b.civId].factionId, state.civs[b.civId].era).solid));
  /** 시대가 바뀔 때와 불가사의가 완공될 때의 연출 */
  readonly pageant = new Pageant(this.effects, (b, state) => modelHeight(modelFor(b.type, state.civs[b.civId].factionId, state.civs[b.civId].era).solid), civ => FACTIONS[civ.factionId].color);
  private scene = new THREE.Scene();
  private terrain = new Terrain();
  private sun = new THREE.DirectionalLight('#ffe2b8', 3.1);
  private solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true });
  private buildings = new Map<number, { root: THREE.Group; body: THREE.Mesh; glow: THREE.Mesh; era: Era; frame: THREE.Mesh; bar: THREE.Group; fill: THREE.Mesh }>();
  private glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  private hemi = new THREE.HemisphereLight('#dcecff', '#8a7a52', 1.35);
  private beasts = new Beasts(this.solid);
  private engineAim = new EngineAim();
  private vehicles = new Vehicles(this.solid);
  private sites = new Sites(this.solid);
  private town = new Town(this.solid);
  private day: Daylight;
  private grass = new Grass();
  private ambience = new Ambience();
  private resources = new Resources(this.solid);
  private placing = new Placing();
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
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, 105, 560);
    this.day = new Daylight(this.scene, this.sun, this.hemi, this.renderer);
    this.scene.add(this.hemi, this.day.group, this.vehicles.group, this.beasts.group, this.sites.group, this.engineAim.group, this.town.group);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.05;
    Object.assign(this.sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 150 });
    this.scene.add(this.sun, this.sun.target, this.terrain.group, this.people.group);
    this.scene.add(this.resources.group, this.grass.group, mountains(), this.ambience.group);
    seasonal(this.resources.group);
    this.marker = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.45, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff4d2', transparent: true, depthTest: false }));
    this.marker.visible = false; this.marker.renderOrder = 4;
    this.scene.add(this.placing.group, this.marker, this.effects.group, this.pageant.group);
    // 휘두른 자국과 총구 불빛이 뼈대 모델의 실제 칼끝과 총구에서 나오게 한다.
    this.effects.bladeOf = (id, out) => this.people.heroes.bladeOf(id, out);
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  /** 새 판을 열면 땅에 맞춰 놓은 것을 모두 다시 놓는다. */
  private settle(state: GameState): void {
    if (!this.terrain.use(landOf(state))) return;
    for (const v of this.buildings.values()) { this.scene.remove(v.root); v.frame.geometry.dispose(); }
    this.buildings.clear(); this.ready = false;
    this.scene.remove(this.sites.group); this.sites = new Sites(this.solid); this.scene.add(this.sites.group);
    this.grass.use();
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

  /** 시대가 바뀌는 순간의 하늘과 빛. step은 새 시대, last는 마지막 시대의 번호, at은 빛이 퍼지는 자리. 남의 시대면 power를 0.4쯤으로 준다. */
  ageSky(step: number, last: number, at: Vec2, power = 1): void { this.day.play({ tint: ageTint(step, last), at, power }); }

  mark(at: Vec2): void {
    this.marker.position.set(at.x, heightAt(at.x, at.z) + 0.25, at.z);
    this.markerUntil = this.clock + 1.2;
  }

  /** 놓으려는 건물과 걸리는 곳을 보여 준다. 고른 것이 없으면 곁에 있는 공사장의 일감을 보여 준다. */
  setGhost(type: BuildingType | null, state: GameState, civId: number, spots: PlaceSpot[], clears: ResourceNode[], work: TaskView | null = null): void {
    this.placing.show(type, type && modelFor(type, state.civs[civId].factionId, state.civs[civId].era).solid, state, spots, clears, work);
  }

  /** ahead는 마지막 규칙 계산 뒤로 흐른 초 */
  render(state: GameState, hero: Unit, dt: number, selected: Set<number>, ahead = 0): void {
    this.clock += dt;
    this.adapt(dt);
    this.settle(state);
    this.terrain.update(state, this.look);
    this.people.update(state, dt, this.camera, selected, ahead);
    this.beasts.update(state, this.people.shown, dt, state.time + ahead, this.look);
    this.vehicles.update(state, this.camera, dt, state.time + ahead);
    this.pageant.update(state, this.look, this.camera, dt, this.day.night);
    this.updateBuildings(state);
    const s = this.people.shown.get(hero.id)!;
    const target = new THREE.Vector3(s.x, heightAt(s.x, s.z), s.z);
    this.look.lerp(target, this.ready ? 1 - Math.exp(-dt * 20) : 1);
    this.ready = true;
    this.rig.update(this.camera, this.look, dt, state);
    const rich = this.sun.castShadow && this.ratio > 0.8 ? 1 : 0.5; // 그림자를 끄거나 해상도가 내려가면 배경도 가볍게 그린다.
    this.engineAim.update(state, hero);
    this.effects.aim = this.rig.mode === 'gun' || this.rig.mode === 'bow' ? this.rig.sway : null;
    this.effects.update(state, hero, this.people.shown, this.camera, dt, ahead);
    this.resources.update(state, this.look, this.clock, this.camera);
    this.grass.update(state, this.look, this.camera, rich);
    this.day.update(state, state.time + ahead, this.clock, this.look);
    this.ambience.update(state, hero, this.people.shown, this.look, this.clock, dt, rich);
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

  private updateBuildings(state: GameState): void {
    const live = new Set<number>();
    for (const b of state.buildings) {
      live.add(b.id);
      let v = this.buildings.get(b.id);
      if (!v) {
        const r = BUILDINGS[b.type].radius, root = new THREE.Group();
        const era = this.pageant.eraAt(state.civs[b.civId], b.pos), model = modelFor(b.type, state.civs[b.civId].factionId, era);
        const body = new THREE.Mesh(model.solid, this.solid), glow = new THREE.Mesh(model.glow ?? new THREE.BufferGeometry(), this.glow);
        body.castShadow = body.receiveShadow = true;
        const post = (x: number, z: number) => paint(new THREE.CylinderGeometry(0.07, 0.09, 3, 5).translate(x, 1.5, z), '#a67c4e');
        const rail = (w: number, d: number, x: number, y: number, z: number) => paint(new THREE.BoxGeometry(w, 0.1, d).translate(x, y, z), '#c49a65');
        const line = isBarrier(b.type), e = line ? BARRIER.halfLength - 0.05 : r * 0.8, q = line ? 0.7 : e; // 성벽은 길고 얇게 두른다.
        const frame = new THREE.Mesh(merge([post(e, q), post(-e, q), post(e, -q), post(-e, -q), rail(e * 2, 0.1, 0, 1.4, q), rail(e * 2, 0.1, 0, 1.4, -q), rail(0.1, q * 2, e, 2.4, 0), rail(0.1, q * 2, -e, 2.4, 0), rail(e * 2, q * 2, 0, 0.05, 0)]), this.solid);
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
      const done = b.progress >= 1, era = this.pageant.eraAt(state.civs[b.civId], b.pos);
      if (v.root.position.x !== b.pos.x || v.root.position.z !== b.pos.z || v.body.rotation.y !== b.rot) { // 옮긴 건물
        v.root.position.set(b.pos.x, heightAt(b.pos.x, b.pos.z), b.pos.z);
        v.body.rotation.y = v.glow.rotation.y = v.frame.rotation.y = b.rot;
      }
      if (v.era !== era) { // 시대가 오르면 건물도 새 모습이 된다.
        const model = modelFor(b.type, state.civs[b.civId].factionId, era);
        v.era = era; v.body.geometry = model.solid; v.glow.geometry = model.glow ?? new THREE.BufferGeometry();
        v.bar.position.y = modelHeight(model.solid) + 0.6;
      }
      v.glow.visible = done;
      v.frame.visible = !done;
      v.frame.scale.y = b.plan ? 0.3 : 1; // 밑그림은 낮은 말뚝과 줄만 보인다.
      v.body.visible = b.progress > 0.02;
      v.body.scale.y = done ? 1 : Math.max(0.05, b.progress);
      v.bar.visible = !b.plan && (!done || b.hp < b.maxHp * 0.98);
      if (v.bar.visible) {
        v.bar.quaternion.copy(this.camera.quaternion);
        const total = costEntries(BUILDINGS[b.type].cost).reduce((n, [, v]) => n + v, 0), got = costEntries(b.delivered).reduce((n, [, v]) => n + v, 0);
        v.fill.scale.x = Math.max(0.01, done ? b.hp / b.maxHp : (total ? got / total : 1) * 0.5 + b.progress * 0.5);
        (v.fill.material as THREE.MeshBasicMaterial).color.set(done ? FACTIONS[state.civs[b.civId].factionId].color : '#ffc860');
      }
    }
    for (const [id, v] of this.buildings) if (!live.has(id)) {
      this.scene.remove(v.root); v.frame.geometry.dispose(); this.buildings.delete(id);
      this.pageant.topple(v.body, v.root.position, state);
    }
  }
}
