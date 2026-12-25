import * as THREE from 'three';
import { FACTIONS } from '../sim/config';
import type { GameState, ResourceKind, Unit } from '../sim/types';
import { bandOf, BANDS, type Band } from './bands';
import { isBeast } from './beasts';
import { ENGINES, seatSpot } from './engines';
import { aboard, ownSeat, ownTurn, OWN_RIDES, type Aboard } from './own-rides';
import { openSeat } from '../sim/ride-crew';
import { floating } from '../sim/ride-move';
import { floorOf } from './vehicles';
import { follow, type Followed } from './follow';
import { cadence, swingOf } from './gait';
import { Heroes } from './hero';
import { sendInstances } from './instances';
import { paint } from './kit';
import { PERSON } from './person';
import { DETAIL } from './personDetail';
import { shadowOnly } from './shadowOnly';
import { heightAt } from './terrain';

const CAP = 256;
/** 카메라 가까이 있는 사람만 세밀하게 그린다. */
const NEAR = 17, NEAR_MAX = 22, NEAR_CAP = NEAR_MAX * 2;
/** 뼈대 모델로 그리는 주인공의 수. 넘치면 가벼운 모델로 그린다. */
const RIG_MAX = 6;
/** 그림자만 드리우는 단순한 부품의 이름 앞에 붙인다. */
const SHADE = 's:';
/** 걸음이 이만큼(몸 크기로 나눈 m/s) 잦아들 때까지는 멈춘 뒤에도 걷는 모습으로 그린다. */
const SLOW = 0.15;
const SKINS = ['#e6b48c', '#d79e74', '#c08660', '#f0c6a2', '#a66f4d'];
const HAIRS = ['#33241d', '#5a3a26', '#7b4f2e', '#211c1e', '#94683c', '#8d8780'];
const pick = <T>(list: readonly T[], id: number, salt: number): T => list[((id * 2654435761 + salt * 40503) >>> 7) % list.length];
const CARGO: Record<ResourceKind, string> = { wood: '#94663c', stone: '#9ba0a2', food: '#d5476a', meat: '#a8483c', hide: '#9b7350', herb: '#6fa35a', fiber: '#cdbf83', copper: '#c97b45', iron: '#737b86', gem: '#8fd6e8', gold: '#e8b54a', coal: '#2c2f35', oil: '#3a2f40' };
/** 세밀한 짐 모델이 아직 없는 자원은 비슷한 것으로 보여 준다. */
const CARGO_MODEL: Record<ResourceKind, 'wood' | 'stone' | 'food'> = { wood: 'wood', stone: 'stone', food: 'food', meat: 'food', hide: 'food', herb: 'food', fiber: 'wood', copper: 'stone', iron: 'stone', gem: 'stone', gold: 'stone', coal: 'stone', oil: 'stone' };

/** 모든 사람을 부품별로 한 번에 그린다. 사람이 늘어도 그리기 호출은 늘지 않는다. */
export class People {
  readonly group = new THREE.Group();
  /** 화면에 보이는 위치. 규칙 계산 사이를 부드럽게 잇는다. */
  readonly shown = new Map<number, Followed & { f: number; phase: number; pace?: number }>();
  /** 가까이 있는 주인공은 뼈대가 있는 모델로 따로 그린다. */
  readonly heroes = new Heroes();
  private parts = new Map<string, THREE.InstancedMesh>();
  private counts = new Map<string, number>();
  private root = new THREE.Matrix4();
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private one = new THREE.Vector3(1, 1, 1);
  private c = new THREE.Color();
  private near = new Set<number>();
  private rigs = new Set<number>();
  /** 문명 고유 탈것에 탄 사람의 자리와 자세. 자리가 바뀌면(배를 메고 가다 물에 띄울 때) 미끄러지듯 옮겨 간다. */
  private seats = new Map<number, number[]>();
  private poses = new Map<number, Aboard>();
  private frustum = new THREE.Frustum();
  private ball = new THREE.Sphere(new THREE.Vector3(), 2.6);
  private clock = 0;
  private dt = 0;
  private now = 0;
  /** 보고 있는 사람의 문명 번호. 체력 막대의 색을 가른다. */
  private mine = 0;
  private upper = new THREE.Matrix4();
  private a = new THREE.Matrix4();
  private b = new THREE.Matrix4();

  constructor() {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true });
    const simple = (name: string, geo: THREE.BufferGeometry) => { this.add(name, geo, mat, true); this.add(SHADE + name, geo, mat, true); shadowOnly(this.parts.get(SHADE + name)!); };
    for (const [name, make] of Object.entries(PERSON)) simple(name, make());
    for (const [name, make] of Object.entries(BANDS)) simple(name, make());
    const fine = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
    const cloth = fine.clone(); cloth.side = THREE.DoubleSide; // 자락 안쪽도 보인다
    for (const [name, make] of Object.entries(DETAIL)) {
      const geo = make();
      this.add(name, geo, /^(dSkirt|dHem|lap_)/.test(name) ? cloth : fine, false, 0, NEAR_CAP); // 그림자는 단순한 모델이 대신한다
      if (name === 'dForearm' || name === 'dBracer') this.add(name + 'L', mirrored(geo), fine, false, 0, NEAR_CAP);
    }
    simple('cargo', paint(new THREE.BoxGeometry(0.46, 0.4, 0.36), '#ffffff'));
    this.add('ring', new THREE.RingGeometry(0.5, 0.64, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff4d2', transparent: true, opacity: 0.9, depthWrite: false }), false);
    this.add('hpBack', new THREE.PlaneGeometry(0.96, 0.13), new THREE.MeshBasicMaterial({ color: '#1d2526', depthTest: false, transparent: true }), false, 5);
    this.add('hpFill', new THREE.PlaneGeometry(0.9, 0.08).translate(0.45, 0, 0), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }), false, 6);
    this.group.add(this.heroes.group);
  }

  /** 차에 탄 사람이 땅에서 떠 있는 높이 */
  private lift = new Map<number, number>();
  private add(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean, order = 0, cap = CAP): void {
    const mesh = new THREE.InstancedMesh(geo, mat, cap);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, new THREE.Color('#ffffff'));
    mesh.frustumCulled = false; mesh.castShadow = shadow; mesh.renderOrder = order; mesh.count = 0;
    this.parts.set(name, mesh); this.group.add(mesh);
  }

  private put(name: string, m: THREE.Matrix4, color = '#ffffff'): void {
    const i = this.counts.get(name) ?? 0, mesh = this.parts.get(name)!;
    if (i >= mesh.instanceMatrix.count) return;
    mesh.setMatrixAt(i, m); mesh.setColorAt(i, this.c.set(color));
    this.counts.set(name, i + 1);
  }

  private joint(name: string, x: number, y: number, z: number, rx: number, color?: string): void {
    this.q.setFromEuler(this.e.set(rx, 0, 0));
    this.m.compose(this.v.set(x, y, z), this.q, this.one).premultiply(this.root);
    this.put(name, this.m, color);
  }

  /** 어깨에서 rx만큼 돌린 팔 끝에 쥔 것 */
  private held(name: string, x: number, rx: number, y: number, z: number): void {
    this.q.setFromEuler(this.e.set(rx, 0, 0));
    this.m.compose(this.v.set(x, 1.3, 0), this.q, this.one).multiply(this.a.makeTranslation(0, y, z)).premultiply(this.root);
    this.put(name, this.m);
  }

  /** ahead는 마지막 규칙 계산 뒤로 흐른 초. 동작을 규칙 계산 사이에도 매끄럽게 잇는다. mine은 보고 있는 사람의 문명 번호다. */
  update(state: GameState, dt: number, camera: THREE.Camera, selected: Set<number>, ahead = 0, mine = 0): void {
    this.lift.clear(); this.poses.clear();
    this.counts.clear(); this.mine = mine;
    this.clock += dt; this.dt = dt; this.now = state.time + ahead;
    this.chooseNear(state, camera);
    this.frustum.setFromProjectionMatrix(this.a.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const k = 1 - Math.exp(-dt * 16), alive = new Set<number>();
    for (const u of state.units) {
      if (u.inside !== undefined) continue; // 집에 숨어 있다
      alive.add(u.id);
      let s = this.shown.get(u.id);
      if (!s) this.shown.set(u.id, (s = { x: u.pos.x, z: u.pos.z, f: u.facing, phase: u.id }));
      follow(s, u.pos.x, u.pos.z, state.time, ahead, dt); // 규칙 계산 사이를 고르게 이어, 달리는 몸이 잘게 끊기지 않게 한다
      const on = u.vehicleId === null ? undefined : state.vehicles.find(v => v.id === u.vehicleId);
      // 문명 고유 탈것에 탄 사람은 탈것을 따라 선다(줄을 당기는 이는 기계를 마주 본다). 활을 쏠 수 있는 자리에서 쏠 때만 겨눈 쪽을 본다.
      const face = on && on.type in OWN_RIDES && !(openSeat(state, u) && (!!u.act || u.draw > 0.02 || !!u.hero?.aiming)) ? on.facing + ownTurn(on, u.id) : u.facing;
      s.f += Math.atan2(Math.sin(face - s.f), Math.cos(face - s.f)) * k;
      // 걸음의 박자와 보폭은 실제로 가는 빠르기를 따른다(gait.ts). 느리게 가면 걸음도 느리고 작아져서 발이 땅에서 밀려 보이지 않는다.
      const own = on && on.type in OWN_RIDES ? on : undefined, wet = !!own && floating(state, own), pose = own && aboard(own, u.id, wet, this.now, own.speed);
      const afoot = !!pose && !pose.deck; // 탈것을 밀거나 메고 함께 걷는다
      const going = u.activity === 'walk' || afoot ? Math.hypot(s.vx ?? 0, s.vz ?? 0) / (u.hero ? 1.02 : 0.88) : 0, was = s.pace ?? 0, pace = (s.pace = was + (going - was) * (1 - Math.exp(-dt * (going > was ? 12 : 25)))); // 멈출 때는 몸이 서는 만큼 빨리 걸음을 거둔다
      s.phase += dt * (u.activity === 'walk' || ((u.activity === 'idle' || afoot) && pace > SLOW) ? 2 * Math.PI * cadence(pace) : 7);
      let seat = own ? ownSeat(own, u.id, wet) : on && on.type in ENGINES ? seatSpot(on, u.id) : undefined;
      if (own && seat) {
        const was = this.seats.get(u.id), e = 1 - Math.exp(-dt * 6);
        if (was) seat = [was[0] + (seat[0] - was[0]) * e, was[1] + (seat[1] - was[1]) * e, was[2] + (seat[2] - was[2]) * e];
        this.seats.set(u.id, seat); this.poses.set(u.id, pose!);
      } else this.seats.delete(u.id);
      if (seat === null) continue; // 쇠 안에 들어앉아 보이지 않는다.
      if (seat) { // 차에 탄 사람은 제 자리에 선다.
        const [x, y, z] = seat, sin = Math.sin(on!.facing), cos = Math.cos(on!.facing), at = { ...s, x: s.x + x * cos + z * sin, z: s.z - x * sin + z * cos };
        this.lift.set(u.id, y + floorOf(on!.type, s.x, s.z) - heightAt(at.x, at.z));
        if (Math.hypot(at.x - camera.position.x, at.z - camera.position.z) < 170) this.person(state, u, at, camera, selected);
        continue;
      }
      if (Math.hypot(s.x - camera.position.x, s.z - camera.position.z) < 170) this.person(state, u, s, camera, selected);
    }
    for (const id of this.shown.keys()) if (!alive.has(id)) { this.shown.delete(id); this.seats.delete(id); }
    this.heroes.sweep(alive);
    for (const [name, mesh] of this.parts) sendInstances(mesh, this.counts.get(name) ?? 0);
  }

  private chooseNear(state: GameState, camera: THREE.Camera): void {
    const c = camera.position, list: [number, number][] = [], heroes: [number, number][] = [];
    for (const u of state.units) {
      const d = Math.hypot(u.pos.x - c.x, heightAt(u.pos.x, u.pos.z) + 1 - c.y, u.pos.z - c.z);
      if (u.kind === 'hero' && d < NEAR * 2) heroes.push([d, u.id]);
      // 이미 세밀한 사람은 조금 더 멀어져야 바뀐다. 경계에서 깜박이지 않게 한다.
      if (u.hero ? d < NEAR * 2 : d < NEAR + (this.near.has(u.id) ? 1.5 : 0)) list.push([u.hero ? -1 : d, u.id]);
    }
    list.sort((p, q) => p[0] - q[0]);
    this.near = new Set(list.slice(0, NEAR_MAX).map(p => p[1]));
    this.rigs = new Set(heroes.sort((p, q) => p[0] - q[0]).slice(0, RIG_MAX).map(p => p[1]));
  }

  /** 부모 관절에 이어진 다음 관절의 위치 */
  private bone(out: THREE.Matrix4, parent: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry = 0, rz = 0): THREE.Matrix4 {
    this.q.setFromEuler(this.e.set(rx, ry, rz));
    return out.compose(this.v.set(x, y, z), this.q, this.one).premultiply(parent);
  }

  private fine(u: Unit, phase: number, pace: number, walk: boolean, faction: string, color: string, band: Band | null, pose?: Aboard): void {
    const act = u.activity, down = act === 'down', fight = act === 'fight';
    const work = act === 'gather' || act === 'build', guard = u.job === 'soldier' && !u.hero;
    const load = u.carry && u.carry.amount >= 1 && !work && !fight ? u.carry.kind : null;
    const wave = Math.sin(phase), hit = (wave + 1) / 2, breath = Math.sin(this.clock * 1.8 + u.id) * 0.012;
    const skin = pick(SKINS, u.id, 1), hair = pick(HAIRS, u.id, 2);

    // 문명 고유 탈것에 탄 자세(own-rides.ts의 aboard). 주인공만큼 손을 정확히 맞추지는 않고, 무엇을 하는지 알아보게 팔다리를 둔다.
    const st = down || pose?.stance === 'walk' ? undefined : pose?.stance, eff = pose?.effort ?? 0, busy = !!st && !fight;
    /** 굽힌 다리 [왼 허벅지, 왼 무릎, 오른 허벅지, 오른 무릎] */
    const bent = st === 'pull' ? [-1.15 * eff, 1.75 * eff, -1.0 * eff, 1.7 * eff] : st === 'kneel' ? [-0.9, 2.45, -0.9, 2.45] : st === 'drive' || st === 'hold' || st === 'paddle' ? [-0.3, 0.45, -0.15, 0.35] : null;
    if (bent) { // 굽힌 만큼 몸을 내려 발이 바닥에 남게 한다
      const e = this.root.elements, reach = Math.max(0.45 * Math.cos(bent[0]) + 0.5 * Math.cos(bent[0] + bent[1]), 0.45 * Math.cos(bent[2]) + 0.5 * Math.cos(bent[2] + bent[3]));
      e[13] -= (0.95 - reach) * Math.hypot(e[4], e[5], e[6]);
    }
    // 다리: 앞으로 내디딜 때 무릎을 굽힌다
    // 다리를 흔드는 각도는 가는 빠르기에서 나온다. 떠날 때와 멈출 때는 걸음이 작게 시작하고 작게 끝난다(full).
    const stride = swingOf(pace, 0.95), full = Math.min(1, stride / 0.3);
    for (const q of [-1, 1]) {
      const thigh = bent ? bent[q > 0 ? 0 : 2] : walk ? wave * q * stride - 0.1 * full : work || fight ? (q < 0 ? 0.24 : -0.3) : down ? q * 0.08 : 0;
      const knee = bent ? bent[q > 0 ? 1 : 3] : walk ? 0.02 + full * (0.12 + 0.95 * Math.max(0, -Math.cos(phase) * q)) : work || fight ? (q < 0 ? 0.12 : 0.34) : 0.02;
      this.bone(this.a, this.root, q * 0.105, 0.95, 0, thigh, 0, down ? q * 0.14 : q * 0.025); this.put('dThigh', this.a);
      this.bone(this.b, this.a, 0, -0.45, 0, knee); this.put('dShin', this.b);
    }

    // 몸통: 허리를 축으로 숙이고 비튼다
    const lean = st === 'push' ? 0.2 + 0.1 * eff : st === 'pull' ? 0.22 * eff - 0.12 : st === 'load' ? 0.3 * pose!.grip : st === 'paddle' ? 0.08 + 0.14 * eff : walk ? (u.hero ? 0.12 : 0.07) * full + breath * (1 - full) : work ? 0.04 + hit * 0.2 : fight ? 0.05 + hit * 0.12 : breath;
    const twist = walk ? wave * 0.09 * full : fight ? 0.25 - hit * 0.4 : 0;
    this.bone(this.upper, this.root, 0, 0.95, 0, lean, twist);
    this.upper.multiply(this.a.makeTranslation(0, -0.95, 0));
    this.put('dTorso', this.upper, color); this.put('dTrim', this.upper); this.put('dHead', this.upper, skin);
    const part = walk ? Math.abs(wave) * stride * 0.78 : work || fight ? 0.16 : 0;
    this.bone(this.a, this.upper, 0, 0.97, 0, -part - lean * 0.5); this.a.multiply(this.b.makeTranslation(0, -0.97, 0));
    this.put('dSkirtF', this.a, color); this.put('dHemF', this.a); if (!u.hero && !band && u.job !== 'gatherer') this.put('lap_' + u.job, this.a);
    this.bone(this.a, this.upper, 0, 0.97, 0, part * 0.8 - lean * 0.5); this.a.multiply(this.b.makeTranslation(0, -0.97, 0));
    this.put('dSkirtB', this.a, color); this.put('dHemB', this.a);
    if (!down && (this.clock + u.id * 1.37) % 4.1 > 0.13) this.put('dEyes', this.upper);
    this.put('dBrows', this.upper, hair);
    this.put(u.hero ? 'hair1' : pick(['hair0', 'hair2', 'hair3', 'hair4'], u.id, 3), this.upper, hair);
    if (!guard) this.put('gear_' + faction, this.upper); // 병사는 갑옷이 대신한다
    if (band) { this.put(band.wear, this.upper); if (band.chief) this.put('b_chief', this.upper); }
    else this.put(u.hero ? 'job_hero' : 'job_' + u.job, this.upper);

    // 팔: [어깨, 팔꿈치, 손목]
    const arm = 0.15 * full + 0.7 * stride, elbow = -0.24 - 0.31 * (walk ? full : 0); // 팔도 걸음만큼 흔든다
    let right = [walk ? wave * arm : 0.04 + breath, elbow, 0.42];
    let left = [walk ? -wave * arm : 0.04 - breath, elbow, 0];
    if (busy) { // 줄을 당기고, 손잡이를 밀고, 배를 받쳐 든다
      const up = Math.max(pose!.grip, eff); // 줄을 놓고 일어선 동안에는 팔을 내린다
      right = left = st === 'pull' ? [(-2.75 + 1.95 * eff) * up + 0.04 * (1 - up), (-0.3 - 1.15 * eff) * up - 0.24 * (1 - up), 0] : st === 'push' ? [-1.25, -0.45, 0] : st === 'lift' ? [-2.85, -0.3, 0] : st === 'drive' ? [-0.75, -0.8, 0]
        : st === 'kneel' ? [-0.2, -0.55, 0] : st === 'load' ? [-0.9 * pose!.grip, -0.3 - 0.3 * pose!.grip, 0] : [-0.95, -0.5, 0];
      if (st === 'paddle') { right = [-1.7 + 0.3 * Math.sin(this.now * 4.2) * eff, -0.7, 0]; left = [-0.75 - 0.3 * Math.sin(this.now * 4.2) * eff, -0.4, 0]; }
    } else if (load) right = left = [-0.55, -1.0, 0];
    else if (work) { right = [-2.1 + hit * 1.35, -1.1 + hit * 0.85, 0.2 + hit * 1.0]; left = [-0.75, -0.6, 0]; }
    else if (fight) { const s = 0.45 - hit * 1.45, e = -1.5 + hit * 1.25; right = [s, e, -s - e - lean]; left = [-0.7, -1.0, 0]; }
    else if (guard) { const s = walk ? wave * 0.15 - 0.2 : -0.2; right = [s, -0.95, -Math.PI / 2 + 0.95 - s]; }
    for (const q of [-1, 1]) {
      const [s, e] = q < 0 ? right : left;
      this.bone(this.a, this.upper, q * 0.262, 1.36, 0, s, 0, q * (load ? -0.05 : down ? 0.5 : 0.1)); this.put('dUpperArm', this.a);
      this.bone(this.b, this.a, 0, -0.25, 0, e);
      this.put(q < 0 ? 'dForearm' : 'dForearmL', this.b, skin); this.put(q < 0 ? 'dBracer' : 'dBracerL', this.b);
      if (q > 0 || down || load || busy || (u.hero && !work && !fight)) continue; // 주인공은 평소에 빈손이다. 탈것을 붙든 손도 비어 있다.
      const tool = band ? band.tool : act === 'gather' ? 't_pick' : act === 'build' ? 't_hammer' : guard || fight ? 't_spear' : u.job === 'builder' ? 't_hammer' : 't_pick';
      this.bone(this.a, this.b, 0.022, -0.305, 0, right[2]); this.put(tool, this.a);
    }
    if (load && !busy) { const as = CARGO_MODEL[load]; this.bone(this.a, this.upper, 0, as === 'stone' ? 1.17 : 1.15, 0.43, 0); this.put('c_' + as, this.a); }
    else if (guard && !down && !busy && (!band || band.shield)) {
      if (fight) this.bone(this.a, this.upper, 0.2, 1.16, 0.46, 0, 0.25); else this.bone(this.a, this.upper, 0.4, 1.0, 0.1, 0, 1.15);
      this.put(band?.shield ?? 'dShield', this.a, band ? undefined : color);
    }
  }

  private person(state: GameState, u: Unit, s: { x: number; z: number; f: number; phase: number; pace?: number }, camera: THREE.Camera, selected: Set<number>): void {
    const y = heightAt(s.x, s.z) + (this.lift.get(u.id) ?? 0), down = u.activity === 'down', pace = s.pace ?? 0;
    const pose = this.poses.get(u.id);
    const walk = pose ? !pose.deck && pace > SLOW : u.activity === 'walk' || (u.activity === 'idle' && pace > SLOW); // 멈춘 뒤에도 걸음이 잦아들 때까지는 걷는 모습이다
    const work = u.activity === 'gather' || u.activity === 'build' || u.activity === 'fight';
    const wave = Math.sin(s.phase), swing = walk ? wave * swingOf(pace, 0.73) : 0, run = Math.min(1, Math.max(0, (pace - 2.6) / 2.4));
    const strike = work ? -1.5 + Math.max(0, Math.sin(s.phase)) * 1.4 : -swing;
    const band = bandOf(u), size = u.hero ? 1.02 : band?.chief ? 1.04 : 0.88;
    this.q.setFromEuler(this.e.set(down ? -Math.PI / 2 : 0, s.f, 0, 'YXZ'));
    this.e.order = 'XYZ';
    // 걸을 때는 두 다리를 벌린 때에 몸이 낮아져 발이 땅에 닿고, 달릴 때는 그때 두 발이 떠서 몸이 떠오른다
    const bob = walk ? Math.abs(wave) * (0.05 * run - (1 - run) * 0.95 * (1 - Math.cos(swingOf(pace, 0.95)))) * size : 0;
    this.root.compose(this.v.set(s.x, y + (down ? 0.25 : bob), s.z), this.q, new THREE.Vector3(size, size, size));
    const color = band ? band.cloth : FACTIONS[state.civs[u.civId].factionId].color;
    this.ball.center.set(s.x, y + 1, s.z);
    const seen = this.frustum.intersectsSphere(this.ball), near = this.near.has(u.id);
    const rigged = near && this.rigs.has(u.id), beast = isBeast(u.kind); // 짐승은 beasts.ts가 그린다. 여기서는 체력만 보여 준다.
    if (rigged) this.heroes.show(state, u, s, seen, this.dt, this.now, this.lift.get(u.id) ?? 0, this.seats.get(u.id));
    else if (!beast) this.simple(u, swing, strike, work, down, color, seen && !near ? '' : SHADE, band);
    if (!seen) return; // 화면 밖에 있으면 그림자만 남긴다
    if (near && !rigged && !beast) this.fine(u, s.phase, pace, walk, state.civs[u.civId].factionId, color, band, pose);
    if (u.squadId !== null && selected.has(u.squadId) && !down) {
      this.m.makeTranslation(s.x, y + 0.14, s.z); this.put('ring', this.m);
    }
    // 겨눌 때 카메라 코앞에 온 내 체력 막대는 화면을 가린다.
    if (u.hp < u.maxHp && !down && Math.hypot(camera.position.x - s.x, camera.position.z - s.z) > 3.4) {
      const r = Math.max(0.02, u.hp / u.maxHp);
      this.m.compose(this.v.set(s.x, y + (beast ? 1.75 : 2.35 * size), s.z), camera.quaternion, this.one);
      this.put('hpBack', this.m);
      this.m.multiply(new THREE.Matrix4().makeTranslation(-0.45, 0, 0.01)).multiply(new THREE.Matrix4().makeScale(r, 1, 1));
      this.put('hpFill', this.m, u.civId === this.mine ? '#8fd160' : '#ec6a4c'); // 우리 편은 풀빛, 남은 붉은빛
    }
  }

  /** 멀리 있는 사람. 가까운 사람의 그림자도 이 모습으로 만든다. */
  private simple(u: Unit, swing: number, strike: number, work: boolean, down: boolean, color: string, to: string, band: Band | null): void {
    this.put(to + 'body', this.root, color);
    this.put(to + 'trim', this.root); this.put(to + 'head', this.root);
    this.put(to + (band ? band.wear : u.hero ? 'hero' : u.job), this.root); if (band?.chief) this.put(to + 'b_chief', this.root);
    this.joint(to + 'leg', -0.12, 0.73, 0, swing); this.joint(to + 'leg', 0.12, 0.73, 0, -swing);
    const carrying = !!u.carry && u.carry.amount >= 1 && !work;
    this.joint(to + 'arm', 0.32, 1.3, 0, carrying ? -1.15 : swing);
    if (band) {
      if (band.shield) this.held(to + band.shield, 0.32, u.activity === 'fight' ? -0.5 : swing * 0.5, -0.34, 0.2);
      if (!down) this.held(to + band.tool, -0.32, strike, -0.53, 0);
    } else if (u.job === 'soldier' && !u.hero && !carrying) this.joint(to + 'shield', 0.32, 1.3, 0, u.activity === 'fight' ? -0.5 : swing * 0.5);
    this.joint(to + 'arm', -0.32, 1.3, 0, carrying ? -1.15 : strike);
    if (carrying) this.joint(to + 'cargo', 0, 1.06, 0.45, 0, CARGO[u.carry!.kind]);
    else if (!down && !band) {
      const tool = u.activity === 'gather' ? 'pick' : u.activity === 'build' ? 'hammer' : u.job === 'soldier' || u.activity === 'fight' ? 'spear' : u.job === 'builder' ? 'hammer' : 'pick';
      this.joint(to + tool, -0.32, 1.3, 0, strike);
    }
  }
}

/** 왼손처럼 좌우가 뒤집힌 부품. 면이 뒤집히지 않게 꼭짓점 순서도 바꾼다. */
function mirrored(source: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = source.clone();
  for (const name of ['position', 'normal', 'color']) {
    const at = g.getAttribute(name), v = at.array as Float32Array;
    for (let i = 0; i < v.length; i += 9) for (let j = 0; j < 3; j++) { const t = v[i + 3 + j]; v[i + 3 + j] = v[i + 6 + j]; v[i + 6 + j] = t; }
    if (name !== 'color') for (let i = 0; i < v.length; i += 3) v[i] = -v[i];
  }
  return g;
}
