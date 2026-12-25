import * as THREE from 'three';
import { WORLD } from '../sim/config';
import { G, groundAt, heightOf, WATER, type Land } from '../sim/land';
import type { GameState, Unit } from '../sim/types';
import { MOOD, MOOD_GLSL } from './mood';
import { seasonOf } from './hours';
import { heightAt, shownLand } from './terrain';

// 공기 속의 것: 빗줄기, 새 떼, 나비, 날리는 잎, 반딧불, 공방전의 불티, 여울의 물방울.
// 종류마다 그리기 한 번이고, 싸울 때 적과 화살을 가리지 않도록 작고 옅게만 그린다.

const rnd = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const any = (a: number, b: number) => a + Math.random() * (b - a);
const LINEAR_OUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';

/** 카메라 둘레의 상자 안을 되풀이해 떨어지는 빗줄기. 코앞의 빗줄기는 지워 겨눌 때 거슬리지 않는다. */
function rain(count: number): THREE.LineSegments {
  const seed: number[] = [], end: number[] = [];
  for (let i = 0; i < count; i++) for (const e of [0, 1]) { seed.push(rnd(i), rnd(i + 3000), rnd(i + 6000)); end.push(e); }
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(seed, 3)).setAttribute('end', new THREE.Float32BufferAttribute(end, 1));
  const mesh = new THREE.LineSegments(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, toneMapped: false, uniforms: MOOD,
    vertexShader: `${MOOD_GLSL} attribute float end; varying float vA;
      void main() {
        vec3 box = vec3(38.0, 17.0, 38.0), fall = vec3(uWind * 0.22, -1.0, uWind * 0.1), p = position * box;
        p += fall * uTime * (19.0 + position.x * 5.0);
        p = mod(p - cameraPosition + box * 0.5, box) - box * 0.5 + cameraPosition;
        float away = distance(p, cameraPosition);
        p += fall * end * (0.42 + position.z * 0.4);
        vA = uRain * (0.4 - 0.16 * uNight) * smoothstep(3.0, 7.0, away) * smoothstep(19.0, 12.0, away) * (1.0 - end * 0.7);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `${MOOD_GLSL} varying float vA; void main() { gl_FragColor = vec4(mix(uSky, vec3(0.92, 0.96, 1.0), 0.6), vA); }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 6;
  return mesh;
}

/** 날개 달린 것과 잎. 한 마리는 접히는 날개 두 장과 몸통이다. */
const FLIERS = 96;
class Fliers {
  readonly mesh: THREE.Mesh;
  private geo = new THREE.InstancedBufferGeometry();
  private at = new THREE.InstancedBufferAttribute(new Float32Array(FLIERS * 4), 4);
  private pose = new THREE.InstancedBufferAttribute(new Float32Array(FLIERS * 4), 4);
  private hue = new THREE.InstancedBufferAttribute(new Float32Array(FLIERS * 4), 4);
  private n = 0;
  constructor() {
    // 앞은 z+. 세 번째 값 side는 날개가 접히는 쪽이고 0은 몸통이다.
    const v = [[0, 0.45, 0.02], [0.5, 0.2, 1], [1, -0.32, 1], [0, 0.45, 0.02], [1, -0.32, 1], [0, -0.4, 0.02]], pos: number[] = [];
    for (const s of [1, -1]) for (const [x, z, k] of v) pos.push(x * s, k === 1 ? 1 : 0, z);
    pos.push(0.09, 0, 0.35, -0.09, 0, 0.35, 0, 0, -0.75, 0, 0, 0.7, 0.09, 0, 0.35, -0.09, 0, 0.35);
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    for (const [name, a] of [['iAt', this.at], ['iPose', this.pose], ['iHue', this.hue]] as const) { a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(name, a); }
    this.mesh = new THREE.Mesh(this.geo, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { ...MOOD, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) }, fog: true,
      // iAt: 자리와 크기, iPose: 방향, 기울기, 날개의 각, 앞뒤로 구르는 각
      vertexShader: `${MOOD_GLSL} attribute vec4 iAt, iPose, iHue; varying vec4 vHue;
        #include <fog_pars_vertex>
        void main() {
          float w = iPose.z * position.y, x = position.x, y = 0.0, z = position.z;
          if (position.y > 0.5) { y = abs(x) * sin(w); x *= cos(w); }
          vec2 roll = vec2(cos(iPose.y), sin(iPose.y)), nod = vec2(cos(iPose.w), sin(iPose.w)), yaw = vec2(cos(iPose.x), sin(iPose.x));
          vec3 p = vec3(x * roll.x - y * roll.y, x * roll.y + y * roll.x, z);
          p = vec3(p.x, p.y * nod.x - p.z * nod.y, p.y * nod.y + p.z * nod.x);
          p = vec3(p.x * yaw.x + p.z * yaw.y, p.y, p.z * yaw.x - p.x * yaw.y) * iAt.w + iAt.xyz;
          vHue = vec4(iHue.rgb * (0.78 + 0.3 * abs(sin(iPose.z)) ) * (1.0 - 0.55 * uNight), 1.0);
          vec4 mvPosition = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `varying vec4 vHue;\n#include <fog_pars_fragment>\nvoid main() { gl_FragColor = vHue;\n${LINEAR_OUT}\n#include <fog_fragment>\n}`,
    }));
    this.mesh.frustumCulled = false;
  }
  start(): void { this.n = 0; }
  add(x: number, y: number, z: number, size: number, yaw: number, bank: number, wing: number, nod: number, c: THREE.Color): void {
    if (this.n >= FLIERS || size < 0.004) return;
    this.at.setXYZW(this.n, x, y, z, size); this.pose.setXYZW(this.n, yaw, bank, wing, nod); this.hue.setXYZW(this.n++, c.r, c.g, c.b, 1);
  }
  end(): void { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; for (const a of [this.at, this.pose, this.hue]) a.needsUpdate = true; }
}

/** 반딧불, 불티, 물방울처럼 작은 점 */
const MOTES = 320;
class Motes {
  readonly points: THREE.Points;
  private geo = new THREE.BufferGeometry();
  private at = new THREE.BufferAttribute(new Float32Array(MOTES * 3), 3);
  private size = new THREE.BufferAttribute(new Float32Array(MOTES), 1);
  private hue = new THREE.BufferAttribute(new Float32Array(MOTES * 4), 4);
  private n = 0;
  constructor() {
    this.geo.setAttribute('position', this.at).setAttribute('size', this.size).setAttribute('hue', this.hue);
    for (const a of [this.at, this.size, this.hue]) a.setUsage(THREE.DynamicDrawUsage);
    // 알파가 음수면 빛나는 점이라 더해서 그린다.
    this.points = new THREE.Points(this.geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 hue; attribute float size; varying vec4 vHue; void main() { vec4 mv = viewMatrix * vec4(position, 1.0); vHue = hue; gl_Position = projectionMatrix * mv; gl_PointSize = clamp(size * projectionMatrix[1][1] * 420.0 / -mv.z, 1.0, 26.0); }',
      fragmentShader: 'varying vec4 vHue; void main() { float d = length(gl_PointCoord - 0.5) * 2.0, a = abs(vHue.a) * (vHue.a < 0.0 ? smoothstep(1.0, 0.0, d) * 0.5 + smoothstep(0.35, 0.1, d) : smoothstep(1.0, 0.6, d)); if (a < 0.01) discard; gl_FragColor = vec4(vHue.rgb * a, vHue.a < 0.0 ? 0.0 : a); }',
    }));
    this.points.frustumCulled = false; this.points.renderOrder = 3;
  }
  start(): void { this.n = 0; }
  /** 색은 화면에 보이는 색 그대로다. glow면 빛난다. */
  add(x: number, y: number, z: number, size: number, r: number, g: number, b: number, a: number, glow: boolean): void {
    if (this.n >= MOTES || a < 0.01) return;
    this.at.setXYZ(this.n, x, y, z); this.size.setX(this.n, size); this.hue.setXYZW(this.n++, r, g, b, glow ? -a : a);
  }
  end(): void { this.geo.setDrawRange(0, this.n); this.points.visible = this.n > 0; this.at.needsUpdate = this.hue.needsUpdate = this.size.needsUpdate = true; }
}

const C = (hex: string) => new THREE.Color(hex);
const WINGS = ['#f2c14e', '#e9ecf2', '#e2794b', '#8fb6e8'].map(C), LEAVES = ['#c98a35', '#a9b04c', '#b8602e', '#7f9a45'].map(C), CROW = C('#3a3d47'), GULL = C('#eef1f2'), FINCH = C('#8a6242');
interface Flock { x: number; z: number; r: number; y: number; speed: number; count: number; phase: number; tone: THREE.Color; size: number }
interface Drift { x: number; y: number; z: number; ground: number; phase: number; tone: THREE.Color; on: boolean }
interface Finch { x: number; y: number; z: number; ox: number; oz: number; yaw: number; phase: number }
interface Drop { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number }
/** 나비, 잎, 반딧불이 사는 거리 */
const NEAR = 24;

export class Ambience {
  readonly group = new THREE.Group();
  private rain = rain(1000);
  private fliers = new Fliers();
  private motes = new Motes();
  private flocks: Flock[] = [];
  private butterflies = drifts(14, WINGS);
  private leaves = drifts(34, LEAVES);
  private fireflies = drifts(84, WINGS);
  private embers = drifts(30, WINGS);
  /** 땅에서 모이를 쪼다가 사람이 다가오면 날아오르는 작은 새들 */
  private finches: { birds: Finch[]; x: number; z: number; fled: number } = { birds: Array.from({ length: 7 }, (_, i) => ({ x: 0, y: 0, z: 0, ox: Math.cos(i * 2.4) * (0.6 + i * 0.28), oz: Math.sin(i * 2.4) * (0.6 + i * 0.28), yaw: i * 1.9, phase: i * 0.7 })), x: 1e9, z: 0, fled: -1 };
  private drops: Drop[] = [];
  private stones: { x: number; z: number; phase: number }[] = [];
  private land: Land | null = null;
  private spray = 0;

  constructor() { this.group.add(this.rain, this.fliers.mesh, this.motes.points); }

  private settle(l: Land): void {
    this.land = l; this.drops = []; this.finches.x = 1e9;
    // 여울에서 물이 튀는 자리
    this.stones = l.crossings.filter(c => c.kind === 'ford').flatMap((c, id) => Array.from({ length: 16 }, (_, i) => { const t = (rnd(id * 50 + i) * 2 - 1) * c.reach * 0.85, w = (rnd(id * 50 + i + 900) * 2 - 1) * c.half; return { x: c.at.x + c.dir.x * t + c.dir.z * w, z: c.at.z + c.dir.z * t - c.dir.x * w, phase: rnd(i + id * 7 + 77) }; }));
    this.flocks = [[-40, 60, 58, 24, 7, 9, CROW, 0.55], [70, -50, 74, 30, 6, 11, CROW, 0.6], [150, 40, 46, 13, 6, 6, GULL, 0.62], [-60, -152, 52, 12, 5.5, 6, GULL, 0.62]].map(([x, z, r, y, speed, count, tone, size], i) => ({ x, z, r, y, speed, count, tone, size, phase: i * 1.7 }) as Flock);
  }

  /** rich는 화면의 넉넉함 0~1 */
  update(state: GameState, hero: Unit, shown: Map<number, { x: number; z: number }>, look: THREE.Vector3, clock: number, dt: number, rich: number): void {
    const l = shownLand(), night = MOOD.uNight.value, wet = MOOD.uRain.value, wind = MOOD.uWind.value, war = MOOD.uWar.value, f = this.fliers, m = this.motes;
    if (this.land !== l) this.settle(l);
    this.rain.visible = wet > 0.02; this.rain.geometry.setDrawRange(0, Math.floor(1000 * wet * rich) * 2);
    f.start(); m.start();

    const awake = Math.max(0, 1 - night * 1.6) * Math.max(0, 1 - wet * 1.4);
    if (awake > 0.05) for (const k of this.flocks) for (let i = 0; i < k.count; i++) {
      // 무리는 넓은 원을 그리고, 한 마리씩은 조금씩 처지거나 앞선다.
      const a = (clock * k.speed) / k.r + k.phase - i * 0.05 - rnd(i) * 0.05, side = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 1.6 + Math.sin(clock * 0.7 + i) * 0.7, r = k.r + side + Math.sin(a * 3 + k.phase) * 14, beat = clock * 7.5 + i * 1.3, glide = Math.sin(clock * 0.5 + i * 0.9 + k.phase) > 0.35;
      f.add(k.x + Math.cos(a) * r, k.y + Math.sin(a * 2.3) * 4 + Math.sin(clock * 0.9 + i * 2) * 0.8 + (glide ? 0 : Math.sin(beat) * 0.12), k.z + Math.sin(a) * r, k.size * awake, -a, 0.24, glide ? 0.18 + Math.sin(beat * 0.2) * 0.05 : Math.sin(beat) * 0.75, 0, k.tone);
    }
    this.finch(state, shown, look, clock, dt, awake);

    const zone = (x: number, z: number) => groundAt(l, { x, z }), inside = (x: number, z: number) => Math.abs(x) < WORLD / 2 - 4 && Math.abs(z) < WORLD / 2 - 4;
    const fall = seasonOf(state).fall, flutter = awake * (1 - fall * 0.8) * Math.max(0, 1 - wind * 0.5);
    if (flutter > 0.2) for (const d of this.butterflies) {
      this.keep(d, look, 0.6, (x, z) => inside(x, z) && zone(x, z) <= G.forest);
      if (!d.on) continue;
      const t = clock * 0.55 + d.phase * 40, x = d.x + Math.sin(t) * 1.6 + Math.sin(t * 2.7) * 0.5, z = d.z + Math.cos(t * 0.83) * 1.6, vx = Math.cos(t) + Math.cos(t * 2.7) * 0.85, vz = -Math.sin(t * 0.83) * 0.83;
      f.add(x, d.ground + 0.62 + Math.sin(t * 2.1) * 0.28 + Math.sin(clock * 9 + d.phase * 20) * 0.04, z, 0.085, Math.atan2(vx, vz), 0, 0.35 + Math.sin(clock * 17 + d.phase * 50) * 0.95, -0.25, d.tone);
    }
    const many = Math.floor(this.leaves.length * Math.min(1, 0.35 + wind * 0.8 + fall * 0.5) * (0.4 + 0.6 * rich));
    if (wet < 0.7) this.leaves.slice(0, many).forEach((d, i) => {
      // 숲에서는 늘 잎이 지고, 들에서는 바람이 셀 때만 날린다.
      this.keep(d, look, 5, (x, z) => inside(x, z) && (zone(x, z) === G.forest || (i % (fall > 0.4 ? 2 : 4) === 0 && (wind > 0.55 || fall > 0.4) && zone(x, z) < G.water)));
      if (!d.on) return;
      d.y -= dt * (0.55 + d.phase * 0.3); d.x += dt * (0.4 + wind * 2.6); d.z += dt * (0.2 + wind * 1.1);
      if (d.y < d.ground + 0.03) { d.on = false; d.x = 1e9; return; }
      const s = clock * (1.6 + d.phase * 1.4) + d.phase * 30;
      f.add(d.x + Math.sin(s) * 0.45, d.y, d.z + Math.cos(s * 0.8) * 0.35, 0.075 * Math.min(1, (d.y - d.ground) * 3), s, Math.sin(s * 1.3) * 1.2, 0.35, Math.cos(s) * 1.1, d.tone);
    });

    if (night > 0.35 && wet < 0.4) for (const d of rich > 0.5 ? this.fireflies : this.fireflies.slice(0, 40)) {
      this.keep(d, look, 0.8, (x, z) => { const k = inside(x, z) ? zone(x, z) : G.cliff; return k === G.forest || k === G.shore || (k === G.field && d.phase < 0.3); });
      if (!d.on) continue;
      const t = clock * 0.4 + d.phase * 50, blink = Math.max(0, Math.sin(clock * (0.9 + d.phase) + d.phase * 40)) ** 1.4;
      m.add(d.x + Math.sin(t) * 1.3, d.ground + 0.5 + d.phase * 0.7 + Math.sin(t * 1.7) * 0.3, d.z + Math.cos(t * 0.7) * 1.3, 0.16, 0.78, 0.95, 0.35, blink * Math.min(1, (night - 0.35) * 2.5) * 0.9, true);
    }
    if (war > 0.55) this.embers.slice(0, Math.floor(this.embers.length * (war - 0.4) * 1.7 * rich)).forEach(d => {
      this.keep(d, look, 0.3, inside);
      if (!d.on) return;
      d.y += dt * (0.7 + d.phase * 0.9); d.x += dt * (0.5 + wind); d.z += dt * 0.4;
      const up = (d.y - d.ground) / 6;
      if (up > 1) { d.on = false; d.x = 1e9; return; }
      m.add(d.x + Math.sin(clock * 1.7 + d.phase * 30) * 0.3, d.y, d.z + Math.cos(clock * 1.3 + d.phase * 20) * 0.3, 0.05, 1, 0.5, 0.18, Math.sin(Math.min(1, up * 1.1) * Math.PI) * 0.65 * (0.6 + 0.4 * Math.sin(clock * 8 + d.phase * 60)), true);
    });
    this.water(state, hero, shown, look, clock, dt, l);
    f.end(); m.end();
  }

  /** 너무 멀어지면 보는 이의 둘레에서 알맞은 땅을 골라 다시 놓는다. 한 번에 한 자리만 살펴 비용을 아낀다. */
  private keep(d: Drift, look: THREE.Vector3, high: number, fits: (x: number, z: number) => boolean): void {
    if (d.on && Math.abs(d.x - look.x) < NEAR * 1.25 && Math.abs(d.z - look.z) < NEAR * 1.25) return;
    const a = Math.random() * 6.283, r = 3 + Math.sqrt(Math.random()) * NEAR, x = look.x + Math.cos(a) * r, z = look.z + Math.sin(a) * r;
    d.on = fits(x, z);
    if (!d.on) return;
    d.x = x; d.z = z; d.ground = Math.max(WATER, heightAt(x, z)); d.y = d.ground + any(0.3, 1) * high;
  }

  private finch(state: GameState, shown: Map<number, { x: number; z: number }>, look: THREE.Vector3, clock: number, dt: number, awake: number): void {
    const g = this.finches, far = Math.hypot(g.x - look.x, g.z - look.z);
    if (awake < 0.4 && g.fled < 0) return;
    if (far > 46 || (g.fled >= 0 && clock - g.fled > 5)) {
      const a = Math.random() * 6.283, r = any(15, 30), x = look.x + Math.cos(a) * r, z = look.z + Math.sin(a) * r;
      g.x = 1e9; g.fled = -1;
      if (Math.abs(x) > 150 || Math.abs(z) > 150 || Math.random() > dt * 0.6) return; // 가끔만 새로 내려앉는다.
      const k = groundAt(shownLand(), { x, z });
      if (k !== G.field && k !== G.road) return;
      g.x = x; g.z = z;
      for (const b of g.birds) { b.x = x + b.ox; b.z = z + b.oz; b.y = heightAt(b.x, b.z) + 0.07; }
    }
    if (g.x > 1e8) return;
    if (g.fled < 0) for (const u of state.units) { const p = shown.get(u.id); if (p && Math.abs(p.x - g.x) < 6 && Math.abs(p.z - g.z) < 6) { g.fled = clock; const a = Math.atan2(g.x - p.x, g.z - p.z); for (const b of g.birds) b.yaw = a + (b.phase - 2) * 0.28; break; } }
    for (const b of g.birds) {
      if (g.fled < 0) { const hop = Math.max(0, Math.sin(clock * 2.1 + b.phase * 9)); this.fliers.add(b.x, b.y + (hop > 0.96 ? 0.05 : 0), b.z, 0.13, b.yaw + Math.sin(clock * 0.3 + b.phase * 5) * 0.8, 0, -1.2, Math.sin(clock * 3 + b.phase * 11) > 0.6 ? 0.7 : 0.1, FINCH); continue; }
      const t = clock - g.fled, go = Math.max(0, t - b.phase * 0.07);
      b.x += Math.sin(b.yaw) * dt * Math.min(9, go * 14); b.z += Math.cos(b.yaw) * dt * Math.min(9, go * 14); b.y += dt * Math.min(4.5, go * 9);
      this.fliers.add(b.x, b.y, b.z, 0.13 * Math.min(1, 5 - t), b.yaw, Math.sin(t * 3 + b.phase) * 0.3, Math.sin(clock * 34 + b.phase * 7) * 1.1, -0.35, FINCH);
    }
  }

  /** 여울의 돌에서 튀는 물과, 물을 헤치는 사람의 발치에서 튀는 물 */
  private water(state: GameState, hero: Unit, shown: Map<number, { x: number; z: number }>, look: THREE.Vector3, clock: number, dt: number, l: Land): void {
    const light = 1 - MOOD.uNight.value * 0.55, put = (x: number, y: number, z: number, s: number, a: number) => this.motes.add(x, y, z, s, 0.88 * light, 0.95 * light, light, a, false);
    for (const s of this.stones) {
      const far = Math.abs(s.x - look.x) + Math.abs(s.z - look.z);
      if (far > 60) continue;
      for (let i = 0; i < 2; i++) { const t = (clock * 1.15 + s.phase + i * 0.5) % 1, cycle = Math.floor(clock * 1.15 + s.phase + i * 0.5), a = rnd(cycle * 3 + s.phase * 99 + i) * 6.283; put(s.x + Math.cos(a) * t * 0.34, WATER + 0.06 + 1.35 * t - 1.5 * t * t, s.z + Math.sin(a) * t * 0.34, 0.045, 0.7 * (1 - t)); }
    }
    if (l.flat) return;
    if ((this.spray -= dt) <= 0) {
      this.spray = 0.07;
      for (const u of state.units) {
        const p = shown.get(u.id);
        if (!p || (u !== hero && Math.abs(p.x - look.x) + Math.abs(p.z - look.z) > 40) || this.drops.length > 70) continue;
        if (groundAt(l, p) !== G.ford || WATER - heightOf(l, p.x, p.z) < 0.02 || !moved(u, p)) continue;
        for (let i = 0; i < 3; i++) { const a = Math.random() * 6.283; this.drops.push({ x: p.x + Math.cos(a) * 0.25, y: WATER + 0.03, z: p.z + Math.sin(a) * 0.25, vx: Math.cos(a) * any(0.4, 1.3), vy: any(1.4, 2.7), vz: Math.sin(a) * any(0.4, 1.3), t: 0, life: any(0.35, 0.6) }); }
      }
    }
    this.drops = this.drops.filter(d => (d.t += dt) < d.life);
    for (const d of this.drops) put(d.x + d.vx * d.t, d.y + d.vy * d.t - 4.9 * d.t * d.t, d.z + d.vz * d.t, 0.05, 0.8 * (1 - d.t / d.life));
  }
}
const before = new Map<number, { x: number; z: number }>();
/** 지난번에 본 뒤로 걸었는가 */
function moved(u: Unit, p: { x: number; z: number }): boolean {
  const b = before.get(u.id);
  before.set(u.id, { x: p.x, z: p.z });
  return !!b && Math.abs(b.x - p.x) + Math.abs(b.z - p.z) > 0.04;
}
const drifts = (count: number, tones: THREE.Color[]): Drift[] => Array.from({ length: count }, (_, i) => ({ x: 1e9, y: 0, z: 0, ground: 0, phase: rnd(i + 40), tone: tones[i % tones.length], on: false }));
