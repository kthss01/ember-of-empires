import * as THREE from 'three';
import { SKILLS, WEAPONS } from '../sim/items';
import { weaponOf } from '../sim/stats';
import type { Danger, GameState, Hit, Shot, SkillId, Unit, Vec2 } from '../sim/types';
import { length } from '../sim/util';
import { merge, paint } from './kit';
import { isBeast } from './beasts';
import { heightAt } from './terrain';

// 전투 효과. 종류마다 그리기 호출 하나로 끝내고, 투명한 면은 작게만 쓴다(내장 그래픽 배려).
const PARTICLES = 420, SWEEPS = 28, GLYPHS = 160, SHOTS = 64, STUCK = 24, ZONES = 10;
type Shape = 0 | 1 | 2 | 3;
/** 0 불티, 1 연기, 2 부스러기, 3 불꽃 */
const SPARK: Shape = 0, SMOKE: Shape = 1, CHIP: Shape = 2, FLAME: Shape = 3;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; at: number; life: number; size: number; grow: number; fall: number; drag: number; shape: Shape; r: number; g: number; b: number; alpha: number }
interface Sweep { x: number; y: number; z: number; facing: number; arc: number; inner: number; outer: number; from: number; time: number; tilt: number; side: number; kind: 0 | 1 | 2; color: THREE.Color; alpha: number }
interface Pop { x: number; y: number; z: number; text: string; from: number; life: number; size: number; color: THREE.Color; dx: number }
interface Stuck { m: THREE.Matrix4; until: number }

/** 스킬이 화면에 남기는 모양. 실제로 맞는 범위는 규칙(skills.ts)이 정한다. */
interface SkillLook { arc?: number; reach?: number; thrust?: number; ring?: number; dust?: number; flame?: number; repeat?: number; color: string }
const LOOKS: Partial<Record<SkillId, SkillLook>> = {
  dash: { arc: 2, reach: 3, dust: 6, color: '#ffe0a3' }, bash: { arc: 1.3, reach: 1.9, dust: 5, color: '#dfe9ec' }, whirl: { arc: 6.28, reach: 3.3, dust: 8, color: '#ffc46e' },
  pierce: { thrust: 6, color: '#dff1ff' }, sweep: { arc: 3.4, reach: 3.9, dust: 6, color: '#c8e6ea' }, leap: { ring: 3.4, dust: 14, color: '#ffd28a' },
  cleave: { arc: 6.28, reach: 3.4, color: '#ffb074' }, hook: { thrust: 4.6, color: '#e2c79a' }, frenzy: { arc: 2.6, reach: 3, repeat: 4, color: '#ff9a62' },
  smash: { ring: 2.6, dust: 14, color: '#ffcf8f' }, quake: { ring: 5, dust: 20, color: '#d9b98a' }, roar: { ring: 6, color: '#ffb347' },
  backstep: { dust: 6, color: '#dff1ff' }, butt: { arc: 1.2, reach: 1.8, dust: 4, color: '#e8e2d0' }, steady: { ring: 1.4, color: '#bfe8f2' }, volley: { ring: 1.2, color: '#ffe0a3' },
  heavy: { arc: 1.8, reach: 2.4, dust: 6, color: '#ffe0a3' }, wind: { ring: 2, dust: 8, color: '#d5f2e4' }, harvest: { ring: 5, color: '#c9ef9a' }, hammering: { arc: 1.6, reach: 2.2, dust: 6, color: '#ffe0a3' },
  mend: { ring: 6, color: '#a9da78' }, brace: { ring: 6, color: '#9fd3e0' }, quick: { ring: 2.4, flame: 8, color: '#ffc46e' }, whet: { ring: 2.4, flame: 10, color: '#ffe6b0' },
};

const billboard = /* glsl */`
  attribute vec3 iPos; attribute vec4 iBox; attribute vec4 iUv; attribute vec4 iColor;
  varying vec2 vUv; varying vec4 vColor;
  void main() {
    vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
    // 멀어도 읽히도록 거리만큼 키운다.
    float k = clamp(-mv.z / 9.0, 0.55, 3.2);
    mv.xy += (iBox.xy + position.xy * iBox.zw) * k;
    vUv = mix(iUv.xy, iUv.zw, uv); vColor = iColor;
    gl_Position = projectionMatrix * mv;
  }`;

export class Effects {
  readonly group = new THREE.Group();
  private clock = 0;
  private puffs: Puff[] = [];
  private sweeps: Sweep[] = [];
  private pops: Pop[] = [];
  private points: THREE.Points;
  private pData = { pos: new Float32Array(PARTICLES * 3), color: new Float32Array(PARTICLES * 4), info: new Float32Array(PARTICLES * 3) };
  private arcs: THREE.InstancedBufferGeometry;
  private aData = { pos: new Float32Array(SWEEPS * 3), a: new Float32Array(SWEEPS * 4), b: new Float32Array(SWEEPS * 4), color: new Float32Array(SWEEPS * 4) };
  private glyphs: THREE.InstancedBufferGeometry;
  private gData = { pos: new Float32Array(GLYPHS * 3), box: new Float32Array(GLYPHS * 4), uv: new Float32Array(GLYPHS * 4), color: new Float32Array(GLYPHS * 4) };
  private atlas = new Atlas();
  private arrows: THREE.InstancedMesh;
  private balls: THREE.InstancedMesh;
  private tracers: THREE.InstancedMesh;
  private zones: Zone[] = [];
  private stuck: Stuck[] = [];
  private flying = new Map<number, { shot: Shot; x: number; y: number; z: number; puffAt: number; m: THREE.Matrix4 }>();
  private acts = new Map<number, number>();
  private landed = new Map<number, number>();
  private lastHit = -1;
  private loads = new Map<number, number>();
  private marks = new Map<number, Danger>();
  private flameAt = 0;
  private dustAt = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private c = new THREE.Color();

  constructor() {
    const dyn = (a: Float32Array, n: number, Kind: typeof THREE.BufferAttribute | typeof THREE.InstancedBufferAttribute = THREE.InstancedBufferAttribute) => new Kind(a, n).setUsage(THREE.DynamicDrawUsage);
    const flat = { transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;

    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', dyn(this.pData.pos, 3, THREE.BufferAttribute)); pg.setAttribute('pColor', dyn(this.pData.color, 4, THREE.BufferAttribute)); pg.setAttribute('pInfo', dyn(this.pData.info, 3, THREE.BufferAttribute));
    this.points = new THREE.Points(pg, new THREE.ShaderMaterial({
      ...flat, uniforms: { scale: { value: 600 } },
      vertexShader: /* glsl */`
        attribute vec4 pColor; attribute vec3 pInfo; uniform float scale; varying vec4 vColor; varying vec2 vInfo;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vColor = pColor; vInfo = pInfo.yz;
          gl_PointSize = clamp(pInfo.x * scale / max(0.1, -mv.z), 1.0, 90.0); }`,
      fragmentShader: /* glsl */`
        varying vec4 vColor; varying vec2 vInfo;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0; float a, glow = 0.0;
          if (vInfo.x < 0.5) { a = smoothstep(1.0, 0.25, length(p)); glow = 0.85; }
          else if (vInfo.x < 1.5) { a = smoothstep(1.0, 0.1, length(p) + 0.18 * sin(p.x * 5.0 + vInfo.y) * cos(p.y * 4.0 - vInfo.y)); a *= a; }
          else if (vInfo.x < 2.5) { float s = sin(vInfo.y), c = cos(vInfo.y); vec2 r = abs(vec2(p.x * c - p.y * s, p.x * s + p.y * c)); a = step(max(r.x, r.y * 1.5), 0.66); }
          else { a = smoothstep(1.0, 0.0, length(vec2(p.x * (1.25 - p.y * 0.35), p.y))); glow = 0.7; }
          a *= vColor.a; if (a < 0.01) discard;
          // 화면 색으로 바꾼 다음에 투명도를 곱한다. 거꾸로 하면 옅은 먼지가 하얗게 빛난다.
          gl_FragColor = vec4(vColor.rgb, 1.0);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - glow));
        }`,
    }));

    this.arcs = new THREE.InstancedBufferGeometry();
    const strip = new THREE.PlaneGeometry(1, 1, 24, 1);
    this.arcs.index = strip.index; this.arcs.setAttribute('position', strip.getAttribute('position'));
    this.arcs.setAttribute('iPos', dyn(this.aData.pos, 3)); this.arcs.setAttribute('iA', dyn(this.aData.a, 4)); this.arcs.setAttribute('iB', dyn(this.aData.b, 4)); this.arcs.setAttribute('iColor', dyn(this.aData.color, 4));
    const arcMesh = new THREE.Mesh(this.arcs, new THREE.ShaderMaterial({
      ...flat, side: THREE.DoubleSide,
      // iA: 방향, 벌린 각, 안쪽, 바깥쪽 / iB: 진행, 기울기, 종류, 도는 쪽
      vertexShader: /* glsl */`
        attribute vec3 iPos; attribute vec4 iA, iB, iColor; varying vec2 vAt; varying vec4 vColor; varying vec2 vKind;
        void main() {
          float u = position.x + 0.5, w = position.y + 0.5; vAt = vec2(u, w); vColor = iColor; vKind = iB.xz; vec3 p;
          if (iB.z > 0.5 && iB.z < 1.5) p = vec3((w - 0.5) * 0.34 * (1.0 - u * 0.75), 0.0, mix(iA.z, iA.w, u));
          else { float a = iA.y * (u - 0.5) * iB.w, r = mix(iA.z, iA.w, w); p = vec3(sin(a) * r, 0.0, cos(a) * r); p.y = p.x * iB.y; }
          float s = sin(iA.x), c = cos(iA.x);
          p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p + iPos, 1.0);
        }`,
      fragmentShader: /* glsl */`
        varying vec2 vAt; varying vec4 vColor; varying vec2 vKind;
        void main() {
          float a;
          if (vKind.y > 1.5) a = smoothstep(0.0, 0.7, vAt.y) * (1.0 - smoothstep(0.86, 1.0, vAt.y));
          else { float head = vKind.x * 1.7, tail = head - 0.85; a = smoothstep(tail, head, vAt.x) * step(vAt.x, head); a *= vKind.y > 0.5 ? 1.0 - abs(vAt.y - 0.5) * 1.8 : smoothstep(0.0, 0.8, vAt.y) * (1.0 - smoothstep(0.93, 1.0, vAt.y) * 0.5); }
          a *= vColor.a; if (a < 0.01) discard;
          gl_FragColor = vec4(vColor.rgb * a, a * 0.35);
          #include <colorspace_fragment>
        }`,
    }));

    this.glyphs = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    this.glyphs.index = quad.index; this.glyphs.setAttribute('position', quad.getAttribute('position')); this.glyphs.setAttribute('uv', quad.getAttribute('uv'));
    this.glyphs.setAttribute('iPos', dyn(this.gData.pos, 3)); this.glyphs.setAttribute('iBox', dyn(this.gData.box, 4)); this.glyphs.setAttribute('iUv', dyn(this.gData.uv, 4)); this.glyphs.setAttribute('iColor', dyn(this.gData.color, 4));
    const glyphMesh = new THREE.Mesh(this.glyphs, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, toneMapped: false, uniforms: { map: { value: this.atlas.texture } }, vertexShader: billboard,
      // 그림의 빨강은 글자, 초록은 테두리다.
      fragmentShader: /* glsl */`
        uniform sampler2D map; varying vec2 vUv; varying vec4 vColor;
        void main() { vec4 t = texture2D(map, vUv); float a = max(t.r, t.g) * vColor.a; if (a < 0.02) discard; gl_FragColor = vec4(mix(vec3(0.012, 0.02, 0.022), vColor.rgb, t.r), a);
          #include <colorspace_fragment>
        }`,
    }));
    glyphMesh.renderOrder = 9;

    const lit = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const shaft = merge([paint(new THREE.CylinderGeometry(0.018, 0.018, 0.85, 4).rotateX(Math.PI / 2), '#b88a55'), paint(new THREE.ConeGeometry(0.045, 0.16, 4).rotateX(Math.PI / 2).translate(0, 0, 0.5), '#cfd6d8'),
      paint(new THREE.BoxGeometry(0.12, 0.012, 0.2).translate(0, 0, -0.36), '#f0e6cf'), paint(new THREE.BoxGeometry(0.012, 0.12, 0.2).translate(0, 0, -0.36), '#d9583b')]);
    this.arrows = new THREE.InstancedMesh(shaft, lit, SHOTS + STUCK);
    this.balls = new THREE.InstancedMesh(paint(new THREE.IcosahedronGeometry(1, 0), '#ffffff'), lit, SHOTS);
    this.balls.setColorAt(0, this.c.set('#ffffff'));
    this.tracers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.035, 1).translate(0, 0, -0.5), new THREE.MeshBasicMaterial({ color: '#fff1c4', toneMapped: false }), SHOTS);
    for (const mesh of [this.points, arcMesh, glyphMesh, this.arrows, this.balls, this.tracers]) { mesh.frustumCulled = false; this.group.add(mesh); }
    arcMesh.renderOrder = 7; this.points.renderOrder = 8;
    for (const mesh of [this.arrows, this.balls, this.tracers]) { mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.count = 0; }
    for (let i = 0; i < ZONES; i++) { const z = new Zone(); this.zones.push(z); this.group.add(z.mesh); }
  }

  /** 새 판을 시작할 때 비운다. */
  reset(state: GameState): void {
    this.puffs = []; this.sweeps = []; this.pops = []; this.stuck = []; this.flying.clear(); this.marks.clear(); this.loads.clear(); this.acts.clear(); this.landed.clear();
    this.lastHit = state.nextId - 1;
  }

  /** ahead는 마지막 규칙 계산 뒤로 흐른 초. 날아가는 것을 그만큼 앞에 그려 끊겨 보이지 않게 한다. */
  update(state: GameState, hero: Unit, shown: Map<number, { x: number; z: number; f: number }>, camera: THREE.PerspectiveCamera, dt: number, ahead: number): void {
    this.clock += dt;
    this.readHits(state, hero, shown);
    this.readActs(state, hero, shown);
    this.drawShots(state, ahead);
    this.zones.forEach((z, i) => z.update(state.dangers[i], state.time + ahead, hero.civId));
    this.drawGround(state);
    if (hero.activity === 'walk' && hero.hero?.sprint && hero.stamina > 1 && this.clock > this.dustAt) {
      this.dustAt = this.clock + 0.2;
      const p = shown.get(hero.id) ?? hero.pos;
      this.burst(p.x, 0.12, p.z, 2, { color: '#cbb98f', shape: SMOKE, speed: 0.5, size: 0.3, grow: 0.8, life: 0.55, alpha: 0.35 });
    }
    this.drawPuffs(dt, camera);
    this.drawSweeps();
    this.drawPops(camera);
  }

  // ---------- 읽기 ----------

  private readHits(state: GameState, hero: Unit, shown: Map<number, { x: number; z: number }>): void {
    for (const h of state.hits) {
      if (h.id <= this.lastHit) continue;
      this.lastHit = h.id;
      const u = h.kind === 'building' ? undefined : state.units.find(x => x.id === h.to), p = (u && shown.get(u.id)) ?? h.at;
      if (length(p.x - hero.pos.x, p.z - hero.pos.z) > 48) continue;
      this.showHit(h, p, hero, state);
    }
  }
  private showHit(h: Hit, p: Vec2, hero: Unit, state: GameState): void {
    const mine = h.by === hero.id, me = h.to === hero.id, by = state.units.find(u => u.id === h.by);
    // 때린 쪽으로 조금 앞에 불꽃을 놓는다.
    let dx = 0, dz = 0;
    if (by) { const d = length(by.pos.x - p.x, by.pos.z - p.z) || 1; dx = (by.pos.x - p.x) / d; dz = (by.pos.z - p.z) / d; }
    const x = p.x + dx * 0.4, z = p.z + dz * 0.4;
    switch (h.kind) {
      case 'hit': case 'crit': case 'kill': {
        const big = h.kind !== 'hit', color = me ? '#ff7a5c' : mine ? (big ? '#ffb347' : '#fff1d6') : '#cfd3cc';
        if (h.amount > 0) this.pop(p, 2.05, h.kind === 'crit' ? `${h.amount}!` : `${h.amount}`, color, me || mine ? (big ? 0.62 : 0.44) : 0.3, big ? 1.05 : 0.8);
        if (h.kind === 'crit') this.pop(p, 2.55, '급소', '#ffb347', 0.36, 0.9);
        this.burst(x, 1.2, z, big ? 12 : 7, { color: '#ffd9a0', shape: SPARK, speed: big ? 5 : 3.6, size: 0.1, life: 0.28, fall: 6, dir: [-dx, 0.35, -dz] });
        this.burst(x, 1.15, z, big ? 6 : 3, { color: '#b5523a', shape: CHIP, speed: 2.6, size: 0.09, life: 0.45, fall: 9 });
        if (h.kind === 'kill') this.burst(p.x, 0.5, p.z, 8, { color: '#d8c9a4', shape: SMOKE, speed: 1.1, size: 0.55, grow: 0.9, life: 0.8, alpha: 0.4 });
        break;
      }
      case 'block':
        this.pop(p, 2.05, h.amount > 0 ? `막음${h.amount}` : '막음', me ? '#bfe0ea' : '#cfd3cc', me || mine ? 0.36 : 0.28, 0.75);
        this.burst(x, 1.2, z, 8, { color: '#ffe2a8', shape: SPARK, speed: 4, size: 0.08, life: 0.25, fall: 8, dir: [dx, 0.3, dz] });
        break;
      case 'parry': {
        this.pop(p, 2.2, '튕겨냄', '#ffdf8f', 0.56, 1);
        this.burst(x, 1.3, z, 18, { color: '#fff0c0', shape: SPARK, speed: 6.5, size: 0.11, life: 0.35, fall: 7, dir: [dx, 0.4, dz] });
        this.sweep({ x, z, up: 1.25, facing: Math.atan2(dx, dz), arc: 6.28, inner: 0.25, outer: 1.1, time: 0.22, kind: 2, color: '#fff0c0', alpha: 0.8 });
        break;
      }
      case 'dodge': this.pop(p, 2.05, '피함', '#d5f2e4', me ? 0.44 : 0.3, 0.7); break;
      case 'break':
        this.pop(p, 2.3, '막기 깨짐', '#ff8a6b', 0.48, 1);
        this.burst(x, 1.2, z, 12, { color: '#c49a65', shape: CHIP, speed: 4, size: 0.12, life: 0.6, fall: 10 });
        break;
      case 'building': {
        const b = state.buildings.find(q => q.id === h.to), r = by ? Math.min(3, length(by.pos.x - h.at.x, by.pos.z - h.at.z)) : 1.6;
        if (h.amount >= 1) this.pop({ x: h.at.x + dx * r, z: h.at.z + dz * r }, 2.4, `${h.amount}`, '#f0c48c', 0.36, 0.75);
        this.burst(h.at.x + dx * r, 1.2, h.at.z + dz * r, 6, { color: b && (b.type === 'wall' || b.type === 'tower') ? '#b9b4a8' : '#b08a5a', shape: CHIP, speed: 3, size: 0.13, life: 0.6, fall: 9 });
        this.burst(h.at.x + dx * r, 1, h.at.z + dz * r, 3, { color: '#d9cdb2', shape: SMOKE, speed: 0.7, size: 0.5, grow: 0.9, life: 0.7, alpha: 0.35 });
        break;
      }
      case 'heal':
        if (h.amount > 0) this.pop(p, 2.05, `+${h.amount}`, '#a9da78', 0.4, 0.9);
        this.burst(p.x, 0.6, p.z, 8, { color: '#b9f28c', shape: SPARK, speed: 0.6, size: 0.1, life: 0.9, fall: -1.6, spread: 0.45 });
        break;
      case 'beat':
        if (!me) break;
        this.burst(p.x + Math.sin(hero.facing) * 1, 1, p.z + Math.cos(hero.facing) * 1, 5 + h.amount * 2, { color: h.amount > 3 ? '#ffb347' : '#ffe0a3', shape: SPARK, speed: 2.4 + h.amount * 0.4, size: 0.09, life: 0.35, fall: 5 });
        break;
      case 'gain': break; // 얻은 것은 화면 가장자리의 목록이 알린다.
    }
  }

  private readActs(state: GameState, hero: Unit, shown: Map<number, { x: number; z: number; f: number }>): void {
    for (const u of state.units) {
      const a = u.act, was = this.loads.get(u.id) ?? u.reloadAt;
      if (u.reloadAt > was + 0.5 && u.reloadAt > state.time + 0.5) this.muzzle(u, shown.get(u.id) ?? u.pos);
      this.loads.set(u.id, u.reloadAt);
      if (!a) { this.acts.delete(u.id); continue; }
      if (length(u.pos.x - hero.pos.x, u.pos.z - hero.pos.z) > 40) continue;
      const p = shown.get(u.id) ?? { ...u.pos, f: u.facing }, facing = Math.atan2(a.dir.x, a.dir.z);
      // 무기 궤적은 실제로 맞는 순간에 가운데를 지나도록 조금 먼저 띄운다.
      if (this.acts.get(u.id) !== a.at && state.time >= a.hitAt - 0.07) {
        this.acts.set(u.id, a.at);
        if (a.kind === 'swing' && !isBeast(u.kind)) this.showSwing(u, p, facing);
        else if (a.kind === 'skill' && a.skill) this.showSkill(a.skill, u, p, facing);
        else if (a.kind === 'dodge') this.burst(p.x, 0.15, p.z, 6, { color: '#cbb98f', shape: SMOKE, speed: 1, size: 0.42, grow: 0.8, life: 0.55, alpha: 0.4 });
        else if (a.kind === 'stagger') this.burst(p.x, 2, p.z, 5, { color: '#ffe6a0', shape: SPARK, speed: 1, size: 0.12, life: 0.7, fall: 0, spread: 0.3 });
      }
    }
    if (this.acts.size > 200) this.acts.clear();
  }
  private showSwing(u: Unit, p: Vec2, facing: number): void {
    const kind = weaponOf(u), w = WEAPONS[kind];
    if (w.range) return; // 활과 총은 날아가는 것으로 보인다.
    const step = u.act!.step, last = w.combo.length > 1 && step === w.combo.length - 1, color = u.civId < 0 ? '#fff' : kind === 'maul' ? '#ffd9a8' : '#fff4dc';
    if (kind === 'spear' && !last) return this.sweep({ x: p.x, z: p.z, up: 1.15, facing, arc: 0, inner: 0.7, outer: w.reach + 0.3, time: 0.16, kind: 1, color, alpha: 0.75 });
    // 번갈아 좌우로 베고, 마지막은 위에서 아래로 크게 내려친다.
    this.sweep({ x: p.x, z: p.z, up: 1.15, facing, arc: Math.max(1.5, w.arc), inner: w.reach * 0.38, outer: w.reach + 0.1, time: kind === 'maul' ? 0.24 : 0.18, tilt: last ? 0.75 : step % 2 ? 0.28 : -0.22, side: step % 2 ? 1 : -1, kind: 0, color, alpha: last ? 0.85 : 0.6 });
    if (kind === 'maul') this.burst(p.x + Math.sin(facing) * 2.2, 0.15, p.z + Math.cos(facing) * 2.2, 5, { color: '#cbb98f', shape: SMOKE, speed: 1.3, size: 0.4, grow: 0.9, life: 0.55, alpha: 0.4 });
  }
  private showSkill(id: SkillId, u: Unit, p: Vec2, facing: number): void {
    const l = LOOKS[id];
    if (!l) return;
    const ahead = id === 'leap' || id === 'smash' ? 1.6 : 0, x = p.x + Math.sin(facing) * ahead, z = p.z + Math.cos(facing) * ahead;
    if (l.arc) for (let i = 0; i < (l.repeat ?? 1); i++) this.sweep({ x, z, up: id === 'sweep' ? 0.45 : 1.1, facing, arc: l.arc, inner: l.reach! * 0.35, outer: l.reach!, time: l.arc > 6 ? 0.34 : 0.22, tilt: i % 2 ? 0.4 : -0.3, side: i % 2 ? 1 : -1, kind: 0, color: l.color, alpha: 0.9, wait: i * ((SKILLS[id].total - SKILLS[id].windup) / (l.repeat ?? 1)) });
    if (l.thrust) this.sweep({ x, z, up: 1.15, facing, arc: 0, inner: 0.6, outer: l.thrust, time: 0.26, kind: 1, color: l.color, alpha: 0.95 });
    if (l.ring) this.sweep({ x, z, up: 0.14, facing, arc: 6.28, inner: l.ring * 0.55, outer: l.ring, time: 0.5, kind: 2, color: l.color, alpha: 0.75 });
    if (l.dust) this.burst(x, 0.2, z, l.dust, { color: '#cdbb92', shape: SMOKE, speed: 2.2, size: 0.45, grow: 1, life: 0.7, alpha: 0.45, spread: 0.6 });
    if (l.flame) this.burst(p.x, 0.9, p.z, l.flame, { color: '#ffb347', shape: SPARK, speed: 2, size: 0.1, life: 0.6, fall: -1 });
    void u;
  }

  // ---------- 날아가는 것 ----------

  private drawShots(state: GameState, ahead: number): void {
    let na = 0, nb = 0, nt = 0;
    const live = new Set<number>();
    for (const s of state.shots) {
      live.add(s.id);
      const x = s.pos.x + s.dir.x * s.speed * ahead, z = s.pos.z + s.dir.z * s.speed * ahead, y = heightAt(x, z) + Math.max(0, s.y + s.vy * ahead);
      let f = this.flying.get(s.id);
      if (!f) { this.flying.set(s.id, (f = { shot: s, x, y, z, puffAt: 0, m: new THREE.Matrix4() })); }
      f.shot = s; f.x = x; f.y = y; f.z = z;
      this.v.set(s.dir.x * s.speed, s.vy, s.dir.z * s.speed).normalize();
      this.q.setFromUnitVectors(this.s.set(0, 0, 1), this.v);
      this.v.set(x, y, z);
      if (s.kind === 'arrow') { if (na < SHOTS) { f.m.compose(this.v, this.q, this.s.set(1, 1, 1)); this.arrows.setMatrixAt(na++, f.m); } }
      else if (s.kind === 'bullet') { if (nt < SHOTS) this.tracers.setMatrixAt(nt++, this.m.compose(this.v, this.q, this.s.set(1, 1, Math.min(4.5, s.speed * 0.035)))); }
      else if (nb < SHOTS) {
        const r = s.kind === 'boulder' ? 0.55 : s.kind === 'flask' ? 0.16 : 0.11;
        this.q.setFromAxisAngle(this.s.set(s.dir.z, 0, -s.dir.x), this.clock * 9);
        this.balls.setMatrixAt(nb, this.m.compose(this.v, this.q, this.s.set(r, r, r))); this.balls.setColorAt(nb++, this.c.set(s.kind === 'flask' ? '#e0702c' : '#8f8b83'));
      }
      if (this.clock > f.puffAt && s.kind !== 'bullet') {
        f.puffAt = this.clock + (s.kind === 'flask' ? 0.03 : 0.045);
        if (s.kind === 'flask') this.burst(x, y, z, 1, { color: '#ff9a3c', shape: FLAME, speed: 0.3, size: 0.28, life: 0.35, fall: -1, exact: true });
        else if (s.kind === 'boulder') this.burst(x, y, z, 1, { color: '#c7bda6', shape: SMOKE, speed: 0.2, size: 0.6, grow: 0.8, life: 0.6, alpha: 0.35, exact: true });
        else if (s.kind === 'arrow' && s.pierce) this.burst(x, y, z, 1, { color: '#dff1ff', shape: SPARK, speed: 0.1, size: 0.14, life: 0.3, exact: true });
      }
    }
    for (const [id, f] of this.flying) if (!live.has(id)) { this.flying.delete(id); this.impact(f.shot, f); }
    this.stuck = this.stuck.filter(s => s.until > this.clock);
    for (const s of this.stuck) this.arrows.setMatrixAt(na++, s.m);
    this.arrows.count = na; this.balls.count = nb; this.tracers.count = nt;
    for (const mesh of [this.arrows, this.balls, this.tracers]) if (mesh.count) mesh.instanceMatrix.needsUpdate = true;
    if (nb && this.balls.instanceColor) this.balls.instanceColor.needsUpdate = true;
  }
  /** 총구의 불꽃과 옆으로 흐르는 연기 */
  /** 총구의 불꽃과 연기. 총알은 한 틱 안에 맞고 사라지기도 해서 다시 재기 시작한 때를 본다. */
  private muzzle(u: Unit, p: Vec2): void {
    const dx = Math.sin(u.facing), dz = Math.cos(u.facing), x = p.x + dx * 1.15 - dz * 0.22, z = p.z + dz * 1.15 + dx * 0.22;
    this.burst(x, 1.4, z, 5, { color: '#ffb347', shape: FLAME, speed: 2.5, size: 0.45, life: 0.09, dir: [dx, 0, dz] });
    this.burst(x, 1.4, z, 10, { color: '#d9d5cb', shape: SMOKE, speed: 1.6, size: 0.36, grow: 1.1, life: 1.5, fall: -0.25, alpha: 0.5, dir: [dx, 0.12, dz] });
  }
  private impact(s: Shot, f: { x: number; y: number; z: number; m: THREE.Matrix4 }): void {
    const up = f.y - heightAt(f.x, f.z);
    if (s.kind === 'flask' || s.splash > 0) {
      const fire = s.kind === 'flask', r = Math.max(1.5, s.splash);
      if (fire) this.burst(f.x, 0.3, f.z, 26, { color: '#ff8a2c', shape: FLAME, speed: 2.4, size: 0.6, life: 0.7, fall: -2.4, spread: r * 0.6 });
      else this.burst(f.x, 0.4, f.z, 16, { color: '#8f8778', shape: CHIP, speed: 6, size: 0.24, life: 0.9, fall: 11, spread: 0.6 });
      this.burst(f.x, 0.3, f.z, 10, { color: fire ? '#6b5a4c' : '#cdbb92', shape: SMOKE, speed: 1.8, size: 0.8, grow: 1.2, life: 1.1, fall: -0.6, alpha: 0.45, spread: r * 0.5 });
      this.sweep({ x: f.x, z: f.z, up: 0.16, facing: 0, arc: 6.28, inner: r * 0.6, outer: r, time: 0.4, kind: 2, color: fire ? '#ffb05c' : '#e2d2ae', alpha: 0.8 });
      return;
    }
    if (s.kind === 'arrow' && up < 0.6) { if (this.stuck.length >= STUCK) this.stuck.shift(); f.m.elements[13] = heightAt(f.x, f.z) + 0.22; this.stuck.push({ m: f.m.clone(), until: this.clock + 9 }); }
    this.burst(f.x, Math.max(0.1, up), f.z, 4, { color: '#cdbb92', shape: up < 0.6 ? SMOKE : CHIP, speed: 1.4, size: up < 0.6 ? 0.3 : 0.08, grow: 0.6, life: 0.4, fall: up < 0.6 ? 0 : 8, alpha: 0.5 });
  }

  /** 건물이 무너지거나 완성될 때 */
  dust(at: Vec2, radius: number, glad: boolean): void {
    if (glad) return this.burst(at.x, 0.6, at.z, 26, { color: '#ffc46e', shape: SPARK, speed: 2.4, size: 0.14, life: 1.1, fall: -1.2, spread: radius });
    this.burst(at.x, 0.8, at.z, 22, { color: '#cdbf9f', shape: SMOKE, speed: 2.2, size: 1.3, grow: 1.4, life: 1.6, alpha: 0.5, spread: radius * 0.8 });
    this.burst(at.x, 1.4, at.z, 22, { color: '#8a6a48', shape: CHIP, speed: 4.5, size: 0.26, life: 1.1, fall: 10, spread: radius * 0.7 });
  }
  /** 캐거나 지을 때 튀는 부스러기 */
  chips(at: Vec2, color: string, n: number): void { this.burst(at.x, 0.8, at.z, n, { color, shape: CHIP, speed: 2.4, size: 0.1, life: 0.5, fall: 9, spread: 0.25 }); }

  // ---------- 그리기 ----------

  /** 불타는 자리에는 불꽃을 피우고, 내리찍는 자리는 때가 되면 흙먼지를 올린다. */
  private drawGround(state: GameState): void {
    for (const [id, d] of this.marks) if (!state.dangers.some(x => x.id === id)) {
      this.marks.delete(id);
      if (!onFire(d) && state.time >= d.until - 0.06) {
        this.burst(d.at.x, 0.2, d.at.z, 14, { color: '#cdbf9f', shape: SMOKE, speed: 2.2, size: 0.7, grow: 1.2, life: 0.8, alpha: 0.42, spread: d.radius * 0.8 });
        this.burst(d.at.x, 0.2, d.at.z, 12, { color: '#8a7458', shape: CHIP, speed: 4, size: 0.14, life: 0.7, fall: 10, spread: d.radius * 0.6 });
      }
    }
    for (const d of state.dangers) this.marks.set(d.id, d);
    if (this.clock < this.flameAt) return;
    this.flameAt = this.clock + 0.07;
    for (const d of state.dangers) if (onFire(d)) this.burst(d.at.x, 0.15, d.at.z, 3, { color: Math.random() < 0.5 ? '#ff6a1f' : '#ff9d33', shape: FLAME, speed: 1.1, size: 0.55, life: 0.55, fall: -2.4, spread: d.radius * 0.85 });
  }

  /** exact면 y를 바다에서 잰 높이로, 아니면 땅에서 잰 높이로 읽는다. */
  private burst(x: number, y: number, z: number, n: number, o: { color: string; shape: Shape; speed: number; size: number; life: number; grow?: number; fall?: number; alpha?: number; spread?: number; dir?: [number, number, number]; exact?: boolean }): void {
    this.c.set(o.color);
    const base = o.exact ? y : heightAt(x, z) + y, sp = o.spread ?? 0.08;
    for (let i = 0; i < n; i++) {
      if (this.puffs.length >= PARTICLES) this.puffs.shift();
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * sp, v = o.speed * rnd(0.45, 1), k = o.dir ? 0.45 : 1, shade = rnd(0.82, 1.12);
      this.puffs.push({
        x: x + Math.cos(a) * r, y: base + rnd(-0.1, 0.1), z: z + Math.sin(a) * r, vx: (Math.cos(a) * k + (o.dir?.[0] ?? 0)) * v, vy: (rnd(0, 0.9) * k + (o.dir?.[1] ?? 0)) * v, vz: (Math.sin(a) * k + (o.dir?.[2] ?? 0)) * v,
        at: this.clock, life: o.life * rnd(0.7, 1.15), size: o.size * rnd(0.7, 1.2), grow: o.grow ?? 0, fall: o.fall ?? 0, drag: o.shape === SMOKE ? 2.6 : 1.2, shape: o.shape, r: this.c.r * shade, g: this.c.g * shade, b: this.c.b * shade, alpha: o.alpha ?? 1,
      });
    }
  }
  private drawPuffs(dt: number, camera: THREE.PerspectiveCamera): void {
    const { pos, color, info } = this.pData;
    let n = 0;
    this.puffs = this.puffs.filter(p => {
      const age = (this.clock - p.at) / p.life;
      if (age >= 1) return false;
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vz *= k; p.vy = p.vy * k - p.fall * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.shape === CHIP && p.fall > 0) { const g = heightAt(p.x, p.z) + 0.04; if (p.y < g) { p.y = g; p.vy = Math.abs(p.vy) * 0.3; p.vx *= 0.5; p.vz *= 0.5; } }
      pos[n * 3] = p.x; pos[n * 3 + 1] = p.y; pos[n * 3 + 2] = p.z;
      color[n * 4] = p.r; color[n * 4 + 1] = p.g; color[n * 4 + 2] = p.b; color[n * 4 + 3] = p.alpha * (p.shape === CHIP ? Math.min(1, (1 - age) * 4) : 1 - age);
      info[n * 3] = p.size * (1 + p.grow * age * 1.6) * (p.shape === FLAME ? 1 - age * 0.6 : 1); info[n * 3 + 1] = p.shape; info[n * 3 + 2] = p.at * 13 + p.life * 40 + (p.shape === CHIP ? age * 7 : 0);
      n++;
      return true;
    });
    const g = this.points.geometry;
    g.setDrawRange(0, n); this.points.visible = n > 0;
    if (!n) return;
    for (const [name, size] of [['position', 3], ['pColor', 4], ['pInfo', 3]] as const) touch(g.getAttribute(name) as THREE.BufferAttribute, n * size);
    (this.points.material as THREE.ShaderMaterial).uniforms.scale.value = innerHeight * Math.min(devicePixelRatio, 1.5) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  }

  private sweep(o: { x: number; z: number; up: number; facing: number; arc: number; inner: number; outer: number; time: number; tilt?: number; side?: number; kind: 0 | 1 | 2; color: string; alpha: number; wait?: number }): void {
    if (this.sweeps.length >= SWEEPS) this.sweeps.shift();
    this.sweeps.push({ x: o.x, y: heightAt(o.x, o.z) + o.up, z: o.z, facing: o.facing, arc: o.arc, inner: o.inner, outer: o.outer, from: this.clock + (o.wait ?? 0), time: o.time, tilt: o.tilt ?? 0, side: o.side ?? 1, kind: o.kind, color: new THREE.Color(o.color), alpha: o.alpha });
  }
  private drawSweeps(): void {
    this.sweeps = this.sweeps.filter(s => this.clock - s.from < s.time);
    const { pos, a, b, color } = this.aData;
    let n = 0;
    for (const s of this.sweeps) {
      const t = (this.clock - s.from) / s.time;
      if (t < 0) continue;
      const wide = s.kind === 2 ? 0.35 + 0.65 * (1 - (1 - t) ** 3) : 1;
      pos.set([s.x, s.y, s.z], n * 3); a.set([s.facing, s.arc, s.inner * wide, s.outer * wide], n * 4); b.set([t, s.tilt, s.kind, s.side], n * 4);
      color.set([s.color.r, s.color.g, s.color.b, s.alpha * (s.kind === 2 ? 1 - t : Math.min(1, (1 - t) * 2.2))], n * 4);
      n++;
    }
    this.arcs.instanceCount = n;
    if (n) for (const [name, size] of [['iPos', 3], ['iA', 4], ['iB', 4], ['iColor', 4]] as const) touch(this.arcs.getAttribute(name) as THREE.BufferAttribute, n * size);
  }

  /** 숫자나 짧은 말을 띄운다. up은 땅에서 잰 높이 */
  pop(p: Vec2, up: number, text: string, color: string, size: number, life: number): void {
    if (this.pops.length > 30) this.pops.shift();
    const near = this.pops.filter(q => this.clock - q.from < 0.25 && length(q.x - p.x, q.z - p.z) < 0.8).length;
    this.pops.push({ x: p.x, y: heightAt(p.x, p.z) + up + near * 0.3, z: p.z, text, from: this.clock, life, size, color: new THREE.Color(color), dx: rnd(-0.35, 0.35) });
  }
  private drawPops(camera: THREE.PerspectiveCamera): void {
    this.pops = this.pops.filter(p => this.clock - p.from < p.life);
    const { pos, box, uv, color } = this.gData, zoom = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / 0.53;
    let n = 0;
    for (const p of this.pops) {
      const t = (this.clock - p.from) / p.life, punch = t < 0.12 ? 1.5 - (t / 0.12) * 0.5 : 1, h = p.size * punch * zoom, cells = this.atlas.split(p.text);
      let x = -cells.reduce((w, c) => w + c.w, 0) * h / 2 + p.dx * t * 1.2;
      for (const c of cells) {
        if (n >= GLYPHS) break;
        const w = c.w * h;
        pos.set([p.x, p.y, p.z], n * 3); box.set([x + w / 2, (1 - (1 - t) ** 2) * 0.75, c.full * h, h * 1.25], n * 4); uv.set(c.uv, n * 4);
        color.set([p.color.r, p.color.g, p.color.b, Math.min(1, (1 - t) * 3)], n * 4);
        x += w; n++;
      }
    }
    this.glyphs.instanceCount = n;
    if (n) for (const [name, size] of [['iPos', 3], ['iBox', 4], ['iUv', 4], ['iColor', 4]] as const) touch(this.glyphs.getAttribute(name) as THREE.BufferAttribute, n * size);
  }
}

/** 쓴 만큼만 그래픽 카드로 보낸다. */
function touch(a: THREE.BufferAttribute, count: number): void { a.clearUpdateRanges(); a.addUpdateRange(0, count); a.needsUpdate = true; }

/** 전투 규칙이 붙이는 종류. 없을 수도 있다. */
const onFire = (d: Danger): boolean => (d as Danger & { kind?: string }).kind === 'fire';

/** 곧 때릴 자리. 언덕을 따라 휘어진 원이 가운데에서 바깥으로 차오른다. */
class Zone {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private id = -1;
  private fire = false;
  private static flat: THREE.BufferGeometry | null = null;

  constructor() {
    Zone.flat ??= new THREE.RingGeometry(0.02, 1, 32, 3).rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(Zone.flat.clone(), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      uniforms: { t: { value: 0 }, tint: { value: new THREE.Color('#ff5a3c') } },
      vertexShader: 'varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`
        uniform float t; uniform vec3 tint; varying vec2 vAt;
        void main() { float r = length(vAt), rim = smoothstep(0.9, 0.95, r), fill = 1.0 - smoothstep(t - 0.02, t, r); gl_FragColor = vec4(tint, 0.13 + rim * 0.62 + fill * 0.24);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.visible = false; this.mesh.renderOrder = 2;
  }
  update(d: Danger | undefined, now: number, civId: number): void {
    this.mesh.visible = !!d;
    if (!d) return;
    if (d.id !== this.id) {
      this.id = d.id;
      const p = this.mesh.geometry.getAttribute('position'), flat = Zone.flat!.getAttribute('position');
      for (let i = 0; i < p.count; i++) { const x = flat.getX(i) * d.radius, z = flat.getZ(i) * d.radius; p.setXYZ(i, x, heightAt(d.at.x + x, d.at.z + z) + 0.09, z); }
      p.needsUpdate = true; this.mesh.geometry.computeBoundingSphere();
      this.mesh.position.set(d.at.x, 0, d.at.z);
      this.mesh.material.uniforms.tint.value.set(d.civId === civId ? '#8fd4e6' : '#ff5a3c'); this.fire = onFire(d);
    }
    this.mesh.material.uniforms.t.value = this.fire ? 0 : Math.min(1, Math.max(0, (now - d.from) / Math.max(0.05, d.until - d.from)));
  }
}

const WORDS = ['막음', '튕겨냄', '피함', '급소', '막기 깨짐'], SIGNS = '0123456789+!';
interface Cell { uv: [number, number, number, number]; /** 다음 글자까지의 너비와 그림의 너비. 높이가 1일 때 */ w: number; full: number }
/** 숫자와 짧은 말을 미리 그려 둔 그림 한 장 */
class Atlas {
  readonly texture: THREE.CanvasTexture;
  private cells = new Map<string, Cell>();
  constructor() {
    const H = 64, c = document.createElement('canvas'), g = c.getContext('2d')!;
    c.width = 768; c.height = 256;
    const font = '800 46px "Pretendard Variable", Pretendard, "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    g.font = font; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 9;
    let x = 0, y = 0;
    for (const text of [...SIGNS, ...WORDS]) {
      const w = Math.ceil(g.measureText(text).width), full = w + 14;
      if (x + full > c.width) { x = 0; y += H; }
      g.strokeStyle = '#0f0'; g.strokeText(text, x + 7, y + H / 2 + 2); g.fillStyle = '#ff0'; g.fillText(text, x + 7, y + H / 2 + 2);
      this.cells.set(text, { uv: [x / c.width, 1 - (y + H) / c.height, (x + full) / c.width, 1 - y / c.height], w: w / 51, full: full / 51 });
      x += full;
    }
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.NoColorSpace;
  }
  split(text: string): Cell[] {
    const out: Cell[] = [], word = WORDS.find(w => text.startsWith(w));
    if (word) out.push(this.cells.get(word)!);
    for (const ch of text.slice(word?.length ?? 0)) { const c = this.cells.get(ch); if (c) out.push(c); }
    return out;
  }
}
