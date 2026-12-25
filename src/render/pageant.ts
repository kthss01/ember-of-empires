import * as THREE from 'three';
import { WATER } from '../sim/land';
import { WONDER_IDS } from '../sim/techs';
import type { Building, BuildingType, Civ, Era, GameState, Vec2 } from '../sim/types';
import { length } from '../sim/util';
import type { Effects } from './effects';
import { heightAt } from './terrain';

// 큰 순간의 연출: 시대를 열 때 화톳마루에서 솟는 불기둥과 퍼지는 물결, 불가사의가 완공되는 순간과 그 뒤에 남는 빛.
// 투명한 면은 얇게만 쓰고, 땅을 덮는 것은 띠 하나로 끝낸다(내장 그래픽 배려).

/** 새 모습이 퍼져 나가는 빠르기 (m/s)와 끝나는 거리 */
export const TIDE = { speed: 22, wait: 0.6, reach: 130 };
/** 완공을 크게 알리는 건물 */
export const GRAND: ReadonlySet<BuildingType> = new Set<BuildingType>(['wonder', ...WONDER_IDS]);
const SEG = 72, NOISE = /* glsl */`float hash(float n) { return fract(sin(n * 91.7) * 4375.85); } float soft(float n) { float i = floor(n), f = fract(n); return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f)); }`;
const glow = { transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const TAIL = /* glsl */`gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * dense); }`;
const smooth = (a: number, b: number, v: number): number => THREE.MathUtils.smoothstep(v, a, b);
type Lit = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

/** 하늘로 솟는 빛기둥. 늘 카메라를 보는 얇은 면 하나다. */
function pillar(color: string, width: number, height: number): Lit {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, height).translate(0, height / 2, 0), new THREE.ShaderMaterial({
    ...glow, uniforms: { t: { value: 0 }, grow: { value: 0 }, power: { value: 0 }, tint: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`uniform float t, grow, power; uniform vec3 tint; varying vec2 vUv; ${NOISE}
      void main() {
        float x = vUv.x * 2.0 - 1.0, y = vUv.y, flare = exp(-y * 16.0), sway = (soft(y * 9.0 - t * 3.0) - 0.5) * 0.16 * (1.0 - flare);
        float r = abs(x + sway) / (0.42 + flare * 0.5), core = exp(-r * r * 26.0), halo = exp(-r * r * 4.6);
        float streak = 0.62 + 0.38 * soft(x * 11.0 + soft(y * 13.0 - t * 7.0) * 3.0);
        float a = (halo * 0.5 * streak + core * 0.85) * power * smoothstep(grow, grow - 0.16, y) * (1.0 - smoothstep(0.35, 1.0, y)) * (1.0 - smoothstep(0.82, 1.0, abs(x)));
        if (a < 0.008) discard;
        float dense = 0.55; vec3 c = mix(tint, vec3(1.0, 0.94, 0.78), core); ${TAIL}`,
  }));
  m.frustumCulled = false; m.renderOrder = 7;
  return m;
}
/** 땅을 따라 바깥으로 퍼지는 물결: 뒤로 옅어지는 띠와 앞머리의 낮은 빛벽 */
function tide(color: string): Lit {
  const g = new THREE.BufferGeometry(), idx: number[] = [], edge = new Float32Array((SEG + 1) * 4 * 2);
  for (let i = 0; i <= SEG; i++) for (let k = 0; k < 4; k++) {
    edge.set([[0, 0.34, 1, 0][k], i], (i * 4 + k) * 2);
    if (i < SEG && k < 3) { const a = i * 4 + k, b = a + 4; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((SEG + 1) * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('edge', new THREE.BufferAttribute(edge, 2)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    ...glow, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, uniforms: { t: { value: 0 }, power: { value: 0 }, tint: { value: new THREE.Color(color) } },
    vertexShader: 'attribute vec2 edge; varying vec2 vAt; void main() { vAt = edge; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`uniform float t, power; uniform vec3 tint; varying vec2 vAt; ${NOISE}
      void main() { float a = vAt.x * vAt.x * power * (0.72 + 0.28 * soft(vAt.y * 1.7 + t * 5.0)); if (a < 0.008) discard;
        float dense = 0.6; vec3 c = mix(tint, vec3(1.0, 0.86, 0.58), smoothstep(0.55, 1.0, vAt.x)); ${TAIL}`,
  }));
  m.frustumCulled = false; m.renderOrder = 3;
  return m;
}
/** 띠를 반지름 r의 둘레에 맞춘다. 언덕을 따라가고 물 위에서는 물낯에 얹힌다. */
function spread(m: Lit, at: Vec2, r: number, tail: number, wall: number): void {
  const p = m.geometry.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i <= SEG; i++) {
    const a = (i / SEG) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a);
    for (let k = 0; k < 4; k++) {
      const d = Math.max(0.1, k === 0 ? r - tail : k === 1 ? r - tail * 0.3 : r), x = at.x + s * d, z = at.z + c * d;
      p.setXYZ(i * 4 + k, x, Math.max(WATER, heightAt(x, z)) + 0.12 + (k === 3 ? wall : 0), z);
    }
  }
  p.needsUpdate = true;
}
/** 건물을 아래에서 위로 훑는 빛의 띠와, 꼭대기에 남아 천천히 도는 고리 */
function hoop(color: string, ring: boolean): Lit {
  const m = new THREE.Mesh(ring ? new THREE.RingGeometry(0.86, 1, 56, 1).rotateX(-Math.PI / 2) : new THREE.CylinderGeometry(1, 1, 1, 32, 1, true), new THREE.ShaderMaterial({
    ...glow, uniforms: { t: { value: 0 }, power: { value: 0 }, tint: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec3 vP; varying vec2 vUv; varying float vFace; void main() { vP = position; vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vFace = abs(dot(normalize(normalMatrix * normal), normalize(mv.xyz))); gl_Position = projectionMatrix * mv; }',
    fragmentShader: /* glsl */`uniform float t, power; uniform vec3 tint; varying vec3 vP; varying vec2 vUv; varying float vFace;
      void main() { ${ring
    ? 'float g = atan(vP.x, vP.z) / 6.2832 + t * 0.03, d = abs(fract(g * 12.0) - 0.5) * 2.0, l = (length(vP.xz) - 0.86) / 0.14, a = smoothstep(0.24, 0.42, d) * (1.0 - abs(l * 2.0 - 1.0)) * power;'
    : 'float a = smoothstep(0.0, 0.8, vUv.y) * (1.0 - smoothstep(0.8, 1.0, vUv.y)) * smoothstep(0.05, 0.75, vFace) * power;'}
        if (a < 0.008) discard; float dense = 0.5; vec3 c = mix(tint, vec3(1.0, 0.92, 0.7), 0.45); ${TAIL}`,
  }));
  m.frustumCulled = false; m.renderOrder = 7;
  return m;
}
/** 꼭대기에 어린 빛. 밤에 멀리서도 보인다. */
function lantern(color: string): Lit {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    ...glow, uniforms: { power: { value: 0 }, tint: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); mv.xy += position.xy * modelMatrix[0][0]; gl_Position = projectionMatrix * mv; }',
    fragmentShader: /* glsl */`uniform float power; uniform vec3 tint; varying vec2 vP;
      void main() { float d = length(vP), a = exp(-d * d * 5.0) * (1.0 - smoothstep(0.7, 1.0, d)) * power; if (a < 0.008) discard; float dense = 0.25; vec3 c = mix(tint, vec3(1.0, 0.88, 0.6), 0.6); ${TAIL}`,
  }));
  m.frustumCulled = false; m.renderOrder = 7;
  return m;
}

interface Turn { civId: number; from: Era; at: Vec2; start: number; color: string; own: boolean; column: Lit; wave: Lit; burst: boolean; touched: Set<number> }
interface Rise { id: number; at: Vec2; start: number; radius: number; top: number; color: string; own: boolean; column: Lit; wave: Lit; band: Lit; step: number }
interface Rest { id: number; ring: Lit; light: Lit; top: number; radius: number; moteAt: number }

export class Pageant {
  readonly group = new THREE.Group();
  private clock = 0;
  private turns: Turn[] = [];
  private rises: Rise[] = [];
  private rests = new Map<number, Rest>();
  private falls: { mesh: THREE.Mesh; start: number; top: number; y: number; lean: number }[] = [];
  private smokeAt = 0;

  /** roof는 건물의 높이, tint는 문명의 색 */
  constructor(private effects: Effects, private roof: (b: Building, state: GameState) => number, private tint: (civ: Civ) => string) {}

  reset(): void {
    for (const t of this.turns) this.drop(t.column, t.wave);
    for (const r of this.rises) this.drop(r.column, r.wave, r.band);
    for (const r of this.rests.values()) this.drop(r.ring, r.light);
    for (const f of this.falls) this.group.remove(f.mesh);
    this.turns = []; this.rises = []; this.falls = []; this.rests.clear();
  }
  /** 무너진 건물의 모습을 넘겨받아 기울며 가라앉게 한다. 장면이 건물을 치울 때 부른다. 모양은 함께 쓰는 것이라 버리지 않는다. */
  topple(mesh: THREE.Mesh, at: THREE.Vector3, state: GameState): void {
    if (!mesh.visible || state.buildings.some(b => b.pos.x === at.x && b.pos.z === at.z)) return;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const spin = mesh.rotation.y;
    mesh.position.copy(at); mesh.rotation.set(0, spin, 0, 'YXZ'); this.group.add(mesh);
    this.falls.push({ mesh, start: this.clock, top: mesh.geometry.boundingBox!.max.y * mesh.scale.y, y: at.y, lean: (Math.abs(Math.round(at.x * 7 + at.z * 13)) % 2 ? 1 : -1) * 0.16 });
  }
  private sink(): void {
    this.falls = this.falls.filter(f => {
      const t = (this.clock - f.start) / 1.15;
      if (t >= 1) { this.group.remove(f.mesh); return false; }
      f.mesh.position.y = f.y - f.top * t * t; f.mesh.rotation.x = f.lean * t; f.mesh.rotation.z = Math.sin(this.clock * 60) * 0.012 * (1 - t);
      return true;
    });
  }
  /** 체력이 절반 아래면 연기가, 네 번에 하나 아래면 불길이 오른다. */
  private smoke(state: GameState, look: THREE.Vector3): void {
    if (this.clock < this.smokeAt) return;
    this.smokeAt = this.clock + 0.24;
    let n = 0;
    for (const b of state.buildings) {
      if (b.progress < 1 || b.hp > b.maxHp * 0.5 || length(b.pos.x - look.x, b.pos.z - look.z) > 60 || ++n > 5) continue;
      const top = this.roof(b, state);
      this.effects.smolder(b.pos, top * 0.7, Math.max(0.8, top * 0.3), b.hp < b.maxHp * 0.25);
    }
  }
  private drop(...list: Lit[]): void { for (const m of list) { this.group.remove(m); m.geometry.dispose(); m.material.dispose(); } }

  /** 시대를 연 순간에 부른다. from은 지금까지의 시대 */
  dawn(civ: Civ, from: Era, at: Vec2, own: boolean): void {
    const color = this.tint(civ), t: Turn = { civId: civ.id, from, at: { ...at }, start: this.clock, color, own, column: pillar(own ? '#ff9a3c' : color, own ? 13 : 18, own ? 52 : 90), wave: tide(color), burst: false, touched: new Set() };
    this.turns.push(t); this.group.add(t.column, t.wave);
  }
  /** 그릴 시대. 물결이 아직 닿지 않은 곳은 앞 시대의 모습 그대로다. */
  eraAt(civ: Civ, at: Vec2): Era {
    for (const t of this.turns) if (t.civId === civ.id && length(at.x - t.at.x, at.z - t.at.z) > this.front(t)) return t.from;
    return civ.era;
  }
  private front(t: { start: number }): number { return Math.max(0, this.clock - t.start - TIDE.wait) * TIDE.speed; }

  /** 불가사의가 완공된 순간에 부른다. */
  finish(b: Building, state: GameState, own: boolean): void {
    const color = this.tint(state.civs[b.civId]), top = this.roof(b, state), r: Rise = { id: b.id, at: { ...b.pos }, start: this.clock, radius: Math.max(3.5, top * 0.42), top, color, own, column: pillar(color, own ? 14 : 20, 110), wave: tide(color), band: hoop(color, false), step: 0 };
    this.rises.push(r); this.group.add(r.column, r.wave, r.band);
  }

  update(state: GameState, look: THREE.Vector3, camera: THREE.Camera, dt: number, night: number): void {
    this.clock += dt;
    const face = (m: Lit, at: Vec2) => { m.position.set(at.x, heightAt(at.x, at.z), at.z); m.rotation.y = Math.atan2(camera.position.x - at.x, camera.position.z - at.z); m.material.uniforms.t.value = this.clock; };
    this.turns = this.turns.filter(t => this.turn(t, state, face));
    this.rises = this.rises.filter(r => this.rise(r, face));
    this.rest(state, look, night); this.sink(); this.smoke(state, look);
  }

  private turn(t: Turn, state: GameState, face: (m: Lit, at: Vec2) => void): boolean {
    const age = this.clock - t.start, last = t.own ? 4 : 6, r = this.front(t), u = t.column.material.uniforms, fx = this.effects;
    if (age > Math.max(last, TIDE.wait + TIDE.reach / TIDE.speed)) { this.drop(t.column, t.wave); return false; }
    face(t.column, t.at);
    u.grow.value = smooth(TIDE.wait - 0.05, TIDE.wait + 0.5, age) * 1.2; u.power.value = smooth(TIDE.wait - 0.1, TIDE.wait + 0.1, age) * (1 - smooth(last - 1.8, last, age)); t.column.visible = age < last;
    t.wave.visible = r > 1 && r < TIDE.reach;
    if (t.wave.visible) { spread(t.wave, t.at, r, 9, 1.5); t.wave.material.uniforms.t.value = this.clock; t.wave.material.uniforms.power.value = 0.85 * (1 - smooth(TIDE.reach * 0.45, TIDE.reach, r)); }
    if (age < TIDE.wait) fx.gather(t.at, 7, 3, '#ffc46e');
    else if (!t.burst) { t.burst = true; fx.fountain(t.at, 5.5, t.own ? 60 : 30); }
    // 물결이 지나간 건물마다 먼지를 털며 새 모습이 된다.
    for (const b of state.buildings) if (b.civId === t.civId && !t.touched.has(b.id) && length(b.pos.x - t.at.x, b.pos.z - t.at.z) <= r) { t.touched.add(b.id); if (b.progress >= 1) fx.renew(b.pos, Math.max(1.4, Math.min(4, this.roof(b, state) * 0.4)), t.color); }
    return true;
  }
  /** 먼지가 퍼지고(0~1.5초), 빛이 아래에서 위로 훑어 꼭대기에서 터지고(~4초), 하늘에 한 줄기가 선다(~8초). */
  private rise(r: Rise, face: (m: Lit, at: Vec2) => void): boolean {
    const age = this.clock - r.start, u = r.column.material.uniforms, fx = this.effects, y = heightAt(r.at.x, r.at.z), p = (age - 1.3) / 1.9, ringed = (age - 3.2) * 26;
    if (age > 9) { this.drop(r.column, r.wave, r.band); return false; }
    if (r.step === 0) { r.step = 1; fx.unveil(r.at, r.radius, r.top); }
    r.band.visible = p > 0 && p < 1;
    if (r.band.visible) {
      const h = p * p * (3 - 2 * p) * r.top, wide = r.radius * (1.25 - p * 0.75);
      r.band.position.set(r.at.x, y + h, r.at.z); r.band.scale.set(wide, 1.6 + r.top * 0.1, wide); r.band.material.uniforms.power.value = Math.min(1, p * 5) * 0.8;
      fx.climb(r.at, wide, h, r.color);
    }
    if (p >= 1 && r.step === 1) { r.step = 2; fx.crown(r.at, r.top, r.color); }
    r.wave.visible = ringed > 1 && ringed < 60;
    if (r.wave.visible) { spread(r.wave, r.at, ringed, 7, 1.1); r.wave.material.uniforms.t.value = this.clock; r.wave.material.uniforms.power.value = 0.8 * (1 - smooth(24, 60, ringed)); }
    r.column.visible = age > 3.1;
    face(r.column, r.at); r.column.position.y += r.top * 0.8;
    u.grow.value = smooth(3.1, 3.9, age) * 1.2; u.power.value = smooth(3.1, 3.4, age) * (1 - smooth(6.6, 9, age));
    return true;
  }
  /** 다 지은 불가사의 꼭대기에는 은은한 빛과 천천히 도는 고리가 남고, 이따금 불티가 오른다. */
  private rest(state: GameState, look: THREE.Vector3, night: number): void {
    const live = new Set<number>();
    for (const b of state.buildings) {
      if (!GRAND.has(b.type) || b.progress < 1 || this.rises.some(r => r.id === b.id && this.clock - r.start < 3.2)) continue;
      live.add(b.id);
      let s = this.rests.get(b.id);
      if (!s) {
        const color = this.tint(state.civs[b.civId]), top = this.roof(b, state);
        this.rests.set(b.id, (s = { id: b.id, ring: hoop(color, true), light: lantern('#ffb347'), top, radius: Math.max(1.6, top * 0.22), moteAt: 0 }));
        this.group.add(s.ring, s.light);
      }
      const y = heightAt(b.pos.x, b.pos.z) + s.top, far = length(b.pos.x - look.x, b.pos.z - look.z), beat = 0.5 + 0.5 * Math.sin(this.clock * 1.1);
      s.ring.position.set(b.pos.x, y + 0.25 + beat * 0.15, b.pos.z); s.ring.scale.setScalar(s.radius); s.ring.visible = far < 120;
      s.ring.material.uniforms.t.value = this.clock; s.ring.material.uniforms.power.value = 0.42 + night * 0.35;
      s.light.position.set(b.pos.x, y, b.pos.z); s.light.scale.setScalar(s.radius * (1.7 + night * 1.6 + beat * 0.15)); s.light.material.uniforms.power.value = 0.3 + night * 0.5 + beat * 0.08;
      if (far < 55 && this.clock > s.moteAt) { s.moteAt = this.clock + 0.4; this.effects.mote(b.pos, s.top * 0.45, s.radius * 1.5); }
    }
    for (const [id, s] of this.rests) if (!live.has(id)) { this.drop(s.ring, s.light); this.rests.delete(id); }
  }
}
