import * as THREE from 'three';
import { FACTIONS, WORLD } from '../sim/config';
import { landOf } from '../sim/land';
import type { BuildingType, GameState, ResourceNode, Unit, Vec2 } from '../sim/types';
import { Ambience } from './ambience';
import { ageTint } from './moment';
import { seasonal } from './season';
import { buildingModel } from './architecture';
import { Beasts } from './beasts';
import { Buildings, roofOf } from './buildings';
import { Rig } from './camera';
import { Daylight } from './daylight';
import { EngineAim } from './engineAim';
import { Effects } from './effects';
import { Grass } from './grass';
import { mountains } from './mountains';
import { Pageant } from './pageant';
import { People } from './people';
import { Placing, type PlaceSpot, type TaskView } from './placing';
import { Resources } from './resources';
import { Sites } from './sites';
import { Visitors } from './visitors';
import { heightAt, Terrain } from './terrain';
import { Town } from './town';
import { Vehicles } from './vehicles';

const SKY = '#f3d9b8';

export class GameView {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 640);
  readonly people = new People();
  readonly effects = new Effects();
  readonly rig = new Rig(roofOf);
  /** 시대가 바뀔 때와 불가사의가 완공될 때의 연출 */
  readonly pageant = new Pageant(this.effects, roofOf, civ => FACTIONS[civ.factionId].color);
  private scene = new THREE.Scene();
  private terrain = new Terrain();
  private sun = new THREE.DirectionalLight('#ffe2b8', 3.1);
  private solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true });
  private buildings = new Buildings(this.solid);
  private hemi = new THREE.HemisphereLight('#dcecff', '#8a7a52', 1.35);
  private beasts = new Beasts(this.solid);
  private engineAim = new EngineAim();
  private vehicles = new Vehicles(this.solid);
  private sites = new Sites(this.solid);
  private visitors = new Visitors(this.solid);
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
    this.renderer.localClippingEnabled = true; // 짓는 중인 건물을 높이로 잘라 보여 준다(buildings.ts).
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, 105, 560);
    this.day = new Daylight(this.scene, this.sun, this.hemi, this.renderer);
    this.scene.add(this.hemi, this.day.group, this.vehicles.group, this.beasts.group, this.sites.group, this.visitors.group, this.engineAim.group, this.town.group, this.buildings.group);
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
    // 새 시대의 모습은 화톳마루에서 물결처럼 퍼지고, 사라지는 건물은 기울며 가라앉는다(pageant.ts).
    this.buildings.eraAt = this.town.eraAt = (civ, at) => this.pageant.eraAt(civ, at);
    this.buildings.onGone = (body, at, state) => this.pageant.topple(body, at, state);
    // 휘두른 자국과 총구 불빛이 뼈대 모델의 실제 칼끝과 총구에서 나오게 한다.
    this.effects.bladeOf = (id, out) => this.people.heroes.bladeOf(id, out);
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  /** 새 판을 열면 땅에 맞춰 놓은 것을 모두 다시 놓는다. */
  private settle(state: GameState): void {
    if (!this.terrain.use(landOf(state))) return;
    this.buildings.reset(); this.ready = false;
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
    this.placing.show(type, type && buildingModel(type, state.civs[civId].factionId, state.civs[civId].era).solid, state, spots, clears, work);
  }

  /** ahead는 마지막 규칙 계산 뒤로 흐른 초 */
  render(state: GameState, hero: Unit, dt: number, selected: Set<number>, ahead = 0): void {
    this.clock += dt;
    this.adapt(dt);
    this.settle(state);
    this.terrain.update(state, this.look);
    this.visitors.update(state);
    this.people.update(this.visitors.cast(state, hero.pos), dt, this.camera, selected, ahead, hero.civId);
    this.beasts.update(state, this.people.shown, dt, state.time + ahead, this.look);
    this.vehicles.update(state, this.camera, dt, state.time + ahead);
    this.pageant.update(state, this.look, this.camera, dt, this.day.night);
    this.buildings.update(state, this.camera);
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
    this.sites.update(state, this.clock, this.day.night, this.camera);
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
