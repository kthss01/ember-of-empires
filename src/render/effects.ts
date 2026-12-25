import * as THREE from 'three';
import { swingPose } from '../sim/combat';
import { armsOf } from '../sim/arms';
import { BUILDINGS } from '../sim/config';
import { ITEMS, WEAPONS, type WeaponSpec } from '../sim/items';
import { weaponOf } from '../sim/stats';
import type { Danger, GameState, Hit, Shot, SkillId, Unit, Vec2, WeaponKind } from '../sim/types';
import { barrelOf } from '../sim/ride-gun';
import { GUNS } from '../sim/rides';
import { length } from '../sim/util';
import { merge, paint } from './kit';
import { isBeast } from './beasts';
import { heightAt } from './terrain';
import { guessBlade, Trails, type Blade, type BladeOf, type TrailStyle } from './trail';

// 전투 효과. 종류마다 그리기 호출 하나로 끝내고, 투명한 면은 작게만 쓴다(내장 그래픽 배려).
const PARTICLES = 560, SWEEPS = 28, GLYPHS = 160, SHOTS = 64, STUCK = 24, HOLES = 90, ZONES = 10;
type Shape = 0 | 1 | 2 | 3;
/** 0 불티, 1 연기, 2 부스러기, 3 불꽃 */
const SPARK: Shape = 0, SMOKE: Shape = 1, CHIP: Shape = 2, FLAME: Shape = 3;
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

interface Puff { x: number; y: number; z: number; vx: number; vy: number; vz: number; at: number; life: number; size: number; grow: number; fall: number; drag: number; shape: Shape; r: number; g: number; b: number; alpha: number }
interface Sweep { x: number; y: number; z: number; facing: number; arc: number; inner: number; outer: number; from: number; time: number; tilt: number; side: number; kind: 0 | 1 | 2; color: THREE.Color; alpha: number }
interface Pop { x: number; y: number; z: number; text: string; from: number; life: number; size: number; color: THREE.Color; dx: number }
interface Stuck { m: THREE.Matrix4; until: number }

/**
 * 스킬의 빛깔과 먼지. 무기가 지나는 길과 닿는 거리는 규칙의 자세(swingPose)에서, 내리찍는 자리는 규칙이 표시한 자리(dangers)에서 읽는다.
 * ring은 무기 없이 둘레에 퍼지는 스킬에만 적는다. 규칙(skills.ts의 run)에 적힌 거리와 같다.
 */
interface SkillLook { ring?: number; dust?: number; flame?: number; /** 무기를 휘두르지 않는 스킬 */ plain?: boolean; color: string }
const LOOKS: Partial<Record<SkillId, SkillLook>> = {
  dash: { dust: 6, color: '#ffe0a3' }, bash: { plain: true, dust: 5, color: '#dfe9ec' }, whirl: { dust: 8, color: '#ffc46e' },
  pierce: { color: '#dff1ff' }, sweep: { dust: 6, color: '#c8e6ea' }, leap: { color: '#ffd28a' },
  cleave: { color: '#ffb074' }, hook: { color: '#e2c79a' }, frenzy: { color: '#ff9a62' },
  smash: { color: '#ffcf8f' }, quake: { color: '#d9b98a' }, roar: { plain: true, ring: 6, color: '#ffb347' },
  backstep: { plain: true, dust: 6, color: '#dff1ff' }, butt: { plain: true, dust: 4, color: '#e8e2d0' }, steady: { plain: true, ring: 1.4, color: '#bfe8f2' }, volley: { plain: true, ring: 1.2, color: '#ffe0a3' },
  heavy: { dust: 6, color: '#ffe0a3' }, wind: { plain: true, ring: 2, dust: 8, color: '#d5f2e4' }, harvest: { plain: true, ring: 7, color: '#c9ef9a' }, hammering: { dust: 6, color: '#ffe0a3' },
  reed: { dust: 5, color: '#d5f2e4' }, wave: { dust: 6, color: '#ffc46e' }, thorns: { color: '#ffd9a8' }, wheel: { dust: 8, color: '#d9d2c4' }, stump: { color: '#cfe3a8' }, grit: { plain: true, ring: 1.6, dust: 4, color: '#d9d2c4' },
  bell: { dust: 6, color: '#d5f2e4' }, crater: { color: '#c9d9a0' }, scatter: { plain: true, dust: 5, color: '#ffcf8f' }, seed: { plain: true, ring: 2, color: '#c9ef9a' }, float: { plain: true, ring: 2.2, dust: 8, color: '#d5f2e4' },
  raise: { plain: true, ring: 8, dust: 6, color: '#e6d9c0' }, stakes: { plain: true, dust: 8, color: '#d9c8a4' }, smoke: { plain: true, ring: 5, dust: 26, color: '#cfd6cf' }, bellows: { plain: true, ring: 14, flame: 12, color: '#ffc46e' },
  mend: { plain: true, ring: 10, color: '#a9da78' }, brace: { plain: true, ring: 12, color: '#9fd3e0' }, quick: { plain: true, ring: 2.4, flame: 8, color: '#ffc46e' }, whet: { plain: true, ring: 10, flame: 10, color: '#ffe6b0' },
};
/** 스킬의 무기가 훑는 각도와 가장 멀리 닿는 거리. 규칙을 고치면 저절로 따라간다. */
function swath(u: Unit): { shape: string; from: number; to: number; reach: number } | null {
  const a = u.act!;
  let out: { shape: string; from: number; to: number; reach: number } | null = null;
  for (let i = 0; i <= 16; i++) {
    const p = swingPose(u, a.hitAt - 0.05 + ((a.until - a.hitAt) * i) / 16);
    if (!p) continue;
    out ??= { shape: p.shape, from: p.angle, to: p.angle, reach: 0 };
    out.from = Math.min(out.from, p.angle, p.wide ? -p.wide : p.angle); out.to = Math.max(out.to, p.angle, p.wide ?? p.angle); out.reach = Math.max(out.reach, p.length);
  }
  return out;
}

/** 무기마다 다른 자국. 무거울수록 넓고 오래 남는다. */
const BLADES: Partial<Record<WeaponKind, TrailStyle>> = {
  blade: { color: '#fff4dc', alpha: 0.6, life: 0.12, width: 0.035, film: 0.34 }, spear: { color: '#eaf6ff', alpha: 0.6, life: 0.13, width: 0.05, film: 0.2 },
  cleaver: { color: '#ffe9c8', alpha: 0.6, life: 0.14, width: 0.045, film: 0.3 }, maul: { color: '#ffdfb4', alpha: 0.55, life: 0.17, width: 0.07, film: 0.3 },
};
const PEBBLE: TrailStyle = { color: '#f1ece0', alpha: 0.5, life: 0.24, width: 0.06, film: 0 };
const ARROW: TrailStyle = { color: '#fffaf0', alpha: 0.85, life: 0.3, width: 0.055, film: 0 }, PIERCER: TrailStyle = { color: '#bfe6ff', alpha: 0.7, life: 0.26, width: 0.06, film: 0 }, BALL: TrailStyle = { color: '#ffe9b8', alpha: 0.9, life: 0.13, width: 0.04, film: 0 };
const skillTrails = new Map<string, TrailStyle>();
const skillTrail = (color: string): TrailStyle => { let s = skillTrails.get(color); if (!s) skillTrails.set(color, (s = { color, alpha: 0.75, life: 0.19, width: 0.06, film: 0.42 })); return s; };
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
  private trails = new Trails();
  /** 화면에 그려진 무기의 밑동과 끝. 뼈대 모델이 알려 주고, 없으면 규칙의 각도로 어림한다. */
  bladeOf: BladeOf | null = null;
  private blade: Blade = { root: new THREE.Vector3(), tip: new THREE.Vector3() };
  private tips = new Map<number, { x: number; y: number; z: number; at: number; act: number }>();
  private pData = { pos: new Float32Array(PARTICLES * 3), color: new Float32Array(PARTICLES * 4), info: new Float32Array(PARTICLES * 3) };
  private arcs: THREE.InstancedBufferGeometry;
  private aData = { pos: new Float32Array(SWEEPS * 3), a: new Float32Array(SWEEPS * 4), b: new Float32Array(SWEEPS * 4), color: new Float32Array(SWEEPS * 4) };
  private glyphs: THREE.InstancedBufferGeometry;
  private gData = { pos: new Float32Array(GLYPHS * 3), box: new Float32Array(GLYPHS * 4), uv: new Float32Array(GLYPHS * 4), color: new Float32Array(GLYPHS * 4) };
  private atlas = new Atlas();
  private arrows: THREE.InstancedMesh;
  private spears: THREE.InstancedMesh;
  private balls: THREE.InstancedMesh;
  /** 총알 자국. 오래된 것부터 지운다. */
  private holes: THREE.InstancedMesh;
  private bored: { m: THREE.Matrix4; until: number; soil: boolean }[] = [];
  private zones: Zone[] = [];
  /** 실제로 그리는 화면의 높이. 느린 컴퓨터에서 해상도를 낮추면 함께 줄어야 조각이 커지지 않는다. */
  private tall = innerHeight;
  /** 겨누고 있으면 조준점 (화면 비율 -1~1). 그 둘레에는 먼지와 조각을 그리지 않는다. */
  aim: { x: number; y: number } | null = null;
  private size = new THREE.Vector2();
  private boredAt = -1;
  private stuck: Stuck[] = [];
  /** 던져서 땅에 떨어진 돌 */
  private pebbles: Stuck[] = [];
  private flying = new Map<number, { shot: Shot; x: number; y: number; z: number; x0: number; z0: number; puffAt: number; m: THREE.Matrix4 }>();
  private acts = new Map<number, number>();
  private landed = new Map<number, number>();
  private lastHit = -1;
  /** 조금 뒤에 이어질 것 */
  private later: { at: number; run: () => void }[] = [];
  private loads = new Map<number, number>();
  private booms = new Map<number, number>();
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
      ...flat, uniforms: { scale: { value: 600 }, tall: { value: 768 }, aim: { value: new THREE.Vector3(0, 0, -1) } },
      vertexShader: /* glsl */`
        attribute vec4 pColor; attribute vec3 pInfo; uniform float scale, tall; varying vec4 vColor; varying vec2 vInfo; varying float vBig;
        void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; vColor = pColor; vInfo = pInfo.yz;
          float px = clamp(pInfo.x * scale / max(0.1, -mv.z), 1.0, 140.0);
          // 부스러기는 코앞에 와도 화면 높이의 1.4%를 넘지 않고, 연기와 함께 가까울수록 옅어진다.
          if (pInfo.y > 1.5 && pInfo.y < 2.5) { px = min(px, tall * 0.014); vColor.a *= smoothstep(0.8, 3.0, -mv.z); }
          else if (pInfo.y > 0.5 && pInfo.y < 1.5) vColor.a *= smoothstep(0.5, 2.6, -mv.z);
          vBig = smoothstep(0.007, 0.02, px / tall); gl_PointSize = px; }`,
      fragmentShader: /* glsl */`
        uniform float tall; uniform vec3 aim; varying vec4 vColor; varying vec2 vInfo; varying float vBig;
        void main() {
          vec2 p = gl_PointCoord * 2.0 - 1.0; float a, glow = 0.0, lit = 1.0;
          if (vInfo.x < 0.5) { a = smoothstep(1.0, 0.25, length(p)); glow = 0.85; }
          else if (vInfo.x < 1.5) { a = smoothstep(1.0, 0.1, length(p) + 0.18 * sin(p.x * 5.0 + vInfo.y) * cos(p.y * 4.0 - vInfo.y)); a *= a; }
          else if (vInfo.x < 2.5) {
            // 저마다 다르게 깨진 알갱이. 위는 밝고 아래는 어두워 두께가 있어 보인다.
            float t = atan(p.y, p.x) + vInfo.y, id = floor(vInfo.y);
            a = smoothstep(0.08, -0.08, length(p * vec2(1.0, 1.25)) - 0.6 - 0.16 * sin(t * 3.0 + id) - 0.09 * sin(t * 5.0 + id * 2.0)); lit = 0.92 - 0.42 * p.y;
          }
          else { a = smoothstep(1.0, 0.0, length(vec2(p.x * (1.25 - p.y * 0.35), p.y))); glow = 0.7; }
          // 겨눌 때 조준점 둘레는 비워 둔다. 총알이 박힌 자리를 알리는 작은 먼지는 남긴다.
          if (aim.z > 0.0 && vInfo.x > 0.5 && vInfo.x < 2.5) a *= mix(1.0, smoothstep(0.045, 0.14, distance(gl_FragCoord.xy, aim.xy) / tall), vBig * (vInfo.x < 1.5 ? 0.85 : 1.0));
          a *= vColor.a; if (a < 0.01) discard;
          // 화면 색으로 바꾼 다음에 투명도를 곱한다. 거꾸로 하면 옅은 먼지가 하얗게 빛난다.
          gl_FragColor = vec4(vColor.rgb * lit, 1.0);
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - glow));
        }`,
    }));
    this.points.onBeforeRender = r => { this.tall = r.getDrawingBufferSize(this.size).y; };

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
          if (iB.z > 0.5 && iB.z < 1.5) p = vec3((w - 0.5) * 0.16 * (1.0 - u * 0.75), 0.0, mix(iA.z, iA.w, u));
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
    this.spears = new THREE.InstancedMesh(merge([paint(new THREE.CylinderGeometry(0.02, 0.016, 1.7, 5).rotateX(Math.PI / 2), '#8a6238'), paint(new THREE.ConeGeometry(0.045, 0.26, 4).rotateX(Math.PI / 2).translate(0, 0, 0.96), '#c3cace'), paint(new THREE.CylinderGeometry(0.028, 0.028, 0.16, 5).rotateX(Math.PI / 2).translate(0, 0, 0.05), '#5b3d25')]), lit, SHOTS);
    this.balls = new THREE.InstancedMesh(paint(new THREE.IcosahedronGeometry(1, 0), '#ffffff'), lit, SHOTS);
    this.balls.setColorAt(0, this.c.set('#ffffff'));
    this.holes = new THREE.InstancedMesh(new THREE.CircleGeometry(0.055, 7), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.78, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), HOLES);
    this.group.add(this.trails.mesh);
    for (const mesh of [this.points, arcMesh, glyphMesh, this.arrows, this.spears, this.balls, this.holes]) { mesh.frustumCulled = false; this.group.add(mesh); }
    arcMesh.renderOrder = 7; this.points.renderOrder = 8;
    for (const mesh of [this.arrows, this.spears, this.balls, this.holes]) { mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.count = 0; }
    for (let i = 0; i < ZONES; i++) { const z = new Zone(); this.zones.push(z); this.group.add(z.mesh); }
  }

  /** 새 판을 시작할 때 비운다. */
  reset(state: GameState): void {
    this.puffs = []; this.sweeps = []; this.pops = []; this.stuck = []; this.pebbles = []; this.bored = []; this.flying.clear(); this.marks.clear(); this.loads.clear(); this.acts.clear(); this.landed.clear(); this.trails.clear(); this.tips.clear(); this.later = [];
    this.lastHit = state.nextId - 1;
  }

  /** ahead는 마지막 규칙 계산 뒤로 흐른 초. 날아가는 것을 그만큼 앞에 그려 끊겨 보이지 않게 한다. */
  update(state: GameState, hero: Unit, shown: Map<number, { x: number; z: number; f: number }>, camera: THREE.PerspectiveCamera, dt: number, ahead: number): void {
    this.clock += dt;
    if (this.later.length) { const due = this.later.filter(l => l.at <= this.clock); if (due.length) { this.later = this.later.filter(l => l.at > this.clock); for (const l of due) l.run(); } }
    this.readHits(state, hero, shown);
    this.readActs(state, hero, shown, state.time + ahead);
    this.drawBlades(state, hero, shown, state.time + ahead);
    this.drawShots(state, ahead);
    this.trails.draw(state.time + ahead, camera);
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
      if (h.mark) { this.bore(h.at, h.mark, hero); continue; }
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
    // 불꽃은 칼끝이 지난 높이에서 튄다. 화살과 총알의 급소는 머리다.
    const tip = by && this.tips.get(by.id), foe = h.kind === 'building' ? undefined : state.units.find(u => u.id === h.to), mail = !!foe?.gear.body && ITEMS[foe.gear.body.item].tier >= 2;
    const high = h.kind === 'crit' && by && WEAPONS[weaponOf(by)].range ? 1.62 : tip ? THREE.MathUtils.clamp(tip.y, 0.55, 1.65) : 1.2;
    switch (h.kind) {
      case 'hit': case 'crit': case 'kill': {
        const big = h.kind !== 'hit', color = me ? '#ff7a5c' : mine ? (big ? '#ffb347' : '#fff1d6') : '#cfd3cc';
        if (h.amount > 0) this.pop(p, 2.05, h.kind === 'crit' ? `${h.amount}!` : `${h.amount}`, color, me || mine ? (big ? 0.62 : 0.44) : 0.3, big ? 1.05 : 0.8);
        if (h.kind === 'crit') this.pop(p, 2.55, '급소', '#ffb347', 0.36, 0.9);
        // 맞은 자리에 짧게 번쩍이는 빛과, 때린 방향을 가로지르는 한 줄기
        this.burst(x, high, z, 1, { color: big ? '#ffdf9c' : '#fff4dc', shape: SPARK, speed: 0, size: big ? 1.15 : 0.7, life: big ? 0.1 : 0.075, spread: 0 });
        if (by && (me || mine)) this.sweep({ x, z, up: high, facing: Math.atan2(-dx, -dz) + (h.id % 2 ? 1.15 : -1.15), arc: 0, inner: big ? -1 : -0.6, outer: big ? 1 : 0.6, time: big ? 0.16 : 0.12, kind: 1, color: big ? '#ffc46e' : '#fff1d6', alpha: 0.9 });
        this.burst(x, high, z, (big ? 12 : 7) + (mail ? 5 : 0), { color: mail ? '#fff0c4' : '#ffd9a0', shape: SPARK, speed: (big ? 5 : 3.6) + (mail ? 1.5 : 0), size: mail ? 0.07 : 0.1, life: 0.28, fall: 6, dir: [-dx, 0.35, -dz] });
        this.burst(x, high, z, big ? 6 : 3, { color: '#b5523a', shape: CHIP, speed: 2.6, size: by && WEAPONS[weaponOf(by)].range ? 0.035 : 0.055, life: 0.45, fall: 9 });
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
        this.burst(x, 1.2, z, 12, { color: '#c49a65', shape: CHIP, speed: 4, size: 0.06, life: 0.6, fall: 10 });
        break;
      case 'building': {
        const b = state.buildings.find(q => q.id === h.to), r = by ? Math.min(3, length(by.pos.x - h.at.x, by.pos.z - h.at.z)) : 1.6;
        if (h.amount >= 1) this.pop({ x: h.at.x + dx * r, z: h.at.z + dz * r }, 2.4, `${h.amount}`, '#f0c48c', 0.36, 0.75);
        this.burst(h.at.x + dx * r, 1.2, h.at.z + dz * r, 6, { color: b && (b.type === 'wall' || b.type === 'tower') ? '#b9b4a8' : '#b08a5a', shape: CHIP, speed: 3, size: 0.06, life: 0.6, fall: 9 });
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

  /** 대포와 탱크, 장갑차가 불을 뿜는다. */
  private cannonade(state: GameState, hero: Unit): void {
    for (const v of state.vehicles) {
      const g = GUNS[v.type], was = this.booms.get(v.id), at = v.firedAt;
      if (!g || at === undefined || at === was) continue;
      this.booms.set(v.id, at);
      if (state.time - at > 0.3 || length(v.pos.x - hero.pos.x, v.pos.z - hero.pos.z) > 120) continue;
      const w = barrelOf(v), dx = Math.sin(w), dz = Math.cos(w), l = g.ahead + 0.5, x = v.pos.x + dx * l, z = v.pos.z + dz * l, y = heightAt(v.pos.x, v.pos.z) + g.high, on = { exact: true } as const, k = g.shell ? 1 : 0.3;
      this.burst(x, y, z, 1, { color: '#fff3cf', shape: SPARK, speed: 0, size: 1.9 * k, life: 0.07, spread: 0, ...on });
      for (let i = 0; i < 4; i++) this.burst(x + dx * i * 0.3 * k, y, z + dz * i * 0.3 * k, 1, { color: i < 2 ? '#ffd27a' : '#ff9a3c', shape: FLAME, speed: 2, size: (1.1 - i * 0.18) * k, life: 0.09, spread: 0.02, dir: [dx, 0, dz], ...on });
      if (!g.shell) { this.burst(x, y, z, 1, { color: '#dcd9d1', shape: SMOKE, speed: 1.6, size: 0.22, grow: 0.9, life: 0.4, fall: -0.4, alpha: 0.3, dir: [dx, 0.2, dz], ...on }); continue; }
      this.burst(x, y, z, 14, { color: '#ffc46e', shape: SPARK, speed: 11, size: 0.07, life: 0.28, fall: 7, dir: [dx * 1.4, 0.05, dz * 1.4], ...on });
      // 연기는 양옆으로 갈라져 조준을 오래 가리지 않고, 땅의 먼지가 함께 인다.
      for (const s of [-1, 1]) for (let i = 0; i < 5; i++) this.burst(x + dx * i * 0.2, y, z + dz * i * 0.2, 1, { color: '#dedad0', shape: SMOKE, speed: 3.4 - i * 0.4, size: 0.6, grow: 1.7, life: 1.1, fall: -0.4, alpha: 0.5, dir: [dx * 0.5 - dz * s, 0.12, dz * 0.5 + dx * s], ...on });
      this.burst(v.pos.x + dx * 1.5, 0.2, v.pos.z + dz * 1.5, 10, { color: '#cbb892', shape: SMOKE, speed: 1.8, size: 0.6, grow: 1.3, life: 0.9, alpha: 0.35, spread: 1.6 });
    }
  }
  private readActs(state: GameState, hero: Unit, shown: Map<number, { x: number; z: number; f: number }>, now: number): void {
    this.cannonade(state, hero);
    for (const u of state.units) {
      const a = u.act, at = u.firedAt ?? u.reloadAt, was = this.loads.get(u.id) ?? (u.firedAt === undefined ? u.reloadAt : 0);
      if (u.firedAt !== undefined ? at > was && state.time - at < 0.2 : at > was + 0.5 && at > state.time + 0.5) this.muzzle(state, u, shown.get(u.id) ?? u.pos, now);
      this.loads.set(u.id, at);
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
  /** 큰메는 땅을 울리는 무기라 흙먼지를 낸다. 나머지 무기의 자국은 drawBlades가 칼끝을 따라 그린다. */
  private showSwing(u: Unit, p: Vec2, facing: number): void {
    if (weaponOf(u) === 'maul' && !u.act!.club) this.burst(p.x + Math.sin(facing) * 2, 0.15, p.z + Math.cos(facing) * 2, u.act!.step ? 9 : 4, { color: '#cbb98f', shape: SMOKE, speed: 1.3, size: 0.4, grow: 0.9, life: 0.55, alpha: 0.4 });
  }
  private showSkill(id: SkillId, u: Unit, p: Vec2, facing: number): void {
    const l = LOOKS[id], path = l && !l.plain ? swath(u) : null, { x, z } = p;
    if (!l) return;
    // 넓게 베는 스킬은 닿는 거리를 발밑 먼지로 알린다. 몸은 가리지 않는다.
    if (path?.shape === 'arc') for (let i = 0, n = Math.round(4 + (path.to - path.from) * 2); i < n; i++) {
      const a = facing + path.from + ((path.to - path.from) * i) / (n - 1), r = path.reach * 0.92;
      this.burst(x + Math.sin(a) * r, 0.1, z + Math.cos(a) * r, 1, { color: '#d8c69c', shape: SMOKE, speed: 1.2, size: 0.42, grow: 0.9, life: 0.5, alpha: 0.38, dir: [Math.sin(a), 0, Math.cos(a)] });
    }
    if (path?.shape === 'thrust') this.sweep({ x, z, up: 1.15, facing, arc: 0, inner: path.reach * 0.35, outer: path.reach, time: 0.2, kind: 1, color: l.color, alpha: 0.55 });
    if (l.ring) this.sweep({ x, z, up: 0.14, facing, arc: 6.28, inner: l.ring - Math.min(1.2, l.ring * 0.28), outer: l.ring, time: 0.5, kind: 2, color: l.color, alpha: 0.5 });
    if (l.dust) this.burst(x, 0.2, z, l.dust, { color: '#cdbb92', shape: SMOKE, speed: 2.2, size: 0.45, grow: 1, life: 0.7, alpha: 0.45, spread: 0.6 });
    if (l.flame) this.burst(x, 0.9, z, l.flame, { color: '#ffb347', shape: SPARK, speed: 2, size: 0.1, life: 0.6, fall: -1 });
  }
  /** 휘두르는 무기의 끝을 매 화면마다 읽어, 빠르게 지나간 만큼만 자국을 남긴다. */
  private drawBlades(state: GameState, hero: Unit, shown: Map<number, { x: number; z: number; f: number }>, now: number): void {
    for (const u of state.units) {
      const a = u.act;
      if (!a || (a.kind !== 'swing' && a.kind !== 'skill') || isBeast(u.kind) || now < a.hitAt - 0.1 || now > a.until || length(u.pos.x - hero.pos.x, u.pos.z - hero.pos.z) > 30) { this.tips.delete(u.id); continue; }
      const w = weaponOf(u), look = a.kind === 'skill' ? (a.skill && LOOKS[a.skill]) || null : null;
      if ((WEAPONS[w].range && !a.club) || (a.kind === 'skill' && (!look || look.plain))) continue;
      const p = shown.get(u.id) ?? { ...u.pos, f: u.facing }, y = heightAt(p.x, p.z), b = this.blade, real = this.bladeOf?.(u.id, b) ?? false;
      if (!real && !guessBlade(u, now, { x: p.x, y, z: p.z }, Math.atan2(a.dir.x, a.dir.z), b)) { this.tips.delete(u.id); continue; }
      // 몸이 옮겨 간 만큼은 빼고 잰 칼끝의 빠르기
      const was = this.tips.get(u.id), rel = { x: b.tip.x - p.x, y: b.tip.y - y, z: b.tip.z - p.z, at: now, act: a.at };
      if (was && now - was.at < 1e-4) continue;
      this.tips.set(u.id, rel);
      const speed = was && was.act === a.at ? Math.sqrt((rel.x - was.x) ** 2 + (rel.y - was.y) ** 2 + (rel.z - was.z) ** 2) / (now - was.at) : 0, k = real ? THREE.MathUtils.smoothstep(speed, 3, 9) : 1;
      this.trails.feed(`${u.id}:${a.at}`, now, b.tip, b.root, k, a.kind === 'skill' ? skillTrail(look!.color) : BLADES[w] ?? BLADES.blade!);
    }
  }

  // ---------- 날아가는 것 ----------

  private drawShots(state: GameState, ahead: number): void {
    let ns = 0, na = 0, nb = 0;
    const live = new Set<number>();
    for (const s of state.shots) {
      live.add(s.id);
      const x = s.pos.x + s.dir.x * s.speed * ahead, z = s.pos.z + s.dir.z * s.speed * ahead, y = heightAt(x, z) + Math.max(0, s.y + s.vy * ahead);
      let f = this.flying.get(s.id);
      if (!f) { this.flying.set(s.id, (f = { shot: s, x, y, z, x0: x, z0: z, puffAt: 0, m: new THREE.Matrix4() })); }
      f.shot = s; f.x = x; f.y = y; f.z = z;
      this.v.set(s.dir.x * s.speed, s.vy, s.dir.z * s.speed).normalize();
      this.q.setFromUnitVectors(this.s.set(0, 0, 1), this.v);
      this.v.set(x, y, z);
      if (s.kind === 'arrow') { this.trails.feed(`a${s.id}`, state.time + ahead, this.v, null, 1, s.pierce ? PIERCER : ARROW); if (na < SHOTS) { f.m.compose(this.v, this.q, this.s.set(1, 1, 1)); if (!s.spear) this.arrows.setMatrixAt(na++, f.m); else if (ns < SHOTS) this.spears.setMatrixAt(ns++, f.m); } }
      else if (s.kind === 'bullet') {
        // 총구에서 뻗은 줄기(muzzle)에 이어, 지나온 길의 끝 몇 미터만 밝힌다.
        const gone = length(x - f.x0, z - f.z0), tail = Math.min(5, gone);
        if (gone > 1) this.trails.streak(`b${s.id}`, state.time + ahead, this.s.set(x - s.dir.x * tail, y - (s.vy / s.speed) * tail, z - s.dir.z * tail), this.v, BALL);
      }
      else if (nb < SHOTS) {
        if (s.thrown) this.trails.feed(`a${s.id}`, state.time + ahead, this.v, null, 1, PEBBLE);
        const r = s.kind === 'boulder' ? 0.55 : s.kind === 'shell' ? 0.13 : s.kind === 'flask' ? 0.16 : s.kind === 'bomb' ? 0.09 : s.thrown ? 0.085 : 0.11;
        this.q.setFromAxisAngle(this.s.set(s.dir.z, 0, -s.dir.x), this.clock * 9);
        this.balls.setMatrixAt(nb, this.m.compose(this.v, this.q, this.s.set(r, r, r))); this.balls.setColorAt(nb++, this.c.set(s.kind === 'flask' ? '#e0702c' : s.kind === 'bomb' || s.kind === 'shell' ? '#3d443c' : '#8f8b83'));
      }
      if (this.clock > f.puffAt && s.kind !== 'bullet' && s.kind !== 'bomb') {
        f.puffAt = this.clock + (s.kind === 'flask' ? 0.03 : 0.045);
        if (s.kind === 'flask') this.burst(x, y, z, 1, { color: '#ff9a3c', shape: FLAME, speed: 0.3, size: 0.28, life: 0.35, fall: -1, exact: true });
        else if (s.kind === 'boulder') this.burst(x, y, z, 1, { color: '#c7bda6', shape: SMOKE, speed: 0.2, size: 0.6, grow: 0.8, life: 0.6, alpha: 0.35, exact: true });
        else if (s.kind === 'arrow' && s.pierce) this.burst(x, y, z, 1, { color: '#dff1ff', shape: SPARK, speed: 0.1, size: 0.14, life: 0.3, exact: true });
      }
    }
    for (const [id, f] of this.flying) if (!live.has(id)) { this.flying.delete(id); this.impact(f.shot, f, state); }
    this.stuck = this.stuck.filter(s => s.until > this.clock);
    for (const s of this.stuck) this.arrows.setMatrixAt(na++, s.m);
    this.pebbles = this.pebbles.filter(s => s.until > this.clock);
    for (const s of this.pebbles) if (nb < SHOTS) { this.balls.setMatrixAt(nb, s.m); this.balls.setColorAt(nb++, this.c.set('#8f8b83')); }
    // 던진 투창은 주울 때까지 땅에 비스듬히 꽂혀 있다.
    for (const u of state.units) for (const x of u.loose ?? []) if (x.at && ns < SHOTS) {
      this.q.setFromUnitVectors(this.s.set(0, 0, 1), this.v.set(Math.sin(x.id) * 0.45, -1, Math.cos(x.id) * 0.45).normalize());
      this.spears.setMatrixAt(ns++, this.m.compose(this.v.set(x.at.x, heightAt(x.at.x, x.at.z) + 0.8, x.at.z), this.q, this.s.set(1, 1, 1)));
    }
    if (this.bored.length && this.bored[0].until < this.clock) this.bored.shift();
    this.holes.count = this.bored.length;
    this.bored.forEach((h, i) => { this.holes.setMatrixAt(i, h.m); this.holes.setColorAt(i, this.c.set(h.soil ? '#5d472f' : '#1b1713')); });
    if (this.bored.length) { this.holes.instanceMatrix.needsUpdate = true; this.holes.instanceColor!.needsUpdate = true; }
    this.arrows.count = na; this.spears.count = ns; this.balls.count = nb;
    for (const mesh of [this.arrows, this.spears, this.balls]) if (mesh.count) mesh.instanceMatrix.needsUpdate = true;
    if (nb && this.balls.instanceColor) this.balls.instanceColor.needsUpdate = true;
  }
  /** 굴뚝과 번갯불의 총구. 연기는 적고 불꽃은 총마다 크기가 다르며, 탄피가 오른쪽으로 튄다. */
  private flash(u: Unit, arms: WeaponSpec, tip: THREE.Vector3, dx: number, dz: number, ball: Shot | undefined, hit: Hit | undefined, now: number): void {
    const { x, y, z } = tip, at = { exact: true } as const, k = THREE.MathUtils.clamp((arms.kick?.up ?? 0.03) / 0.045, 0.45, 1.25), quick = (arms.every ?? 9) < 0.3;
    this.burst(x + dx * 0.1, y, z + dz * 0.1, 1, { color: '#fff3cf', shape: SPARK, speed: 0, size: 0.34 + 0.36 * k, life: 0.045, spread: 0, ...at });
    for (let i = 0; i < 3; i++) this.burst(x + dx * (0.12 + i * 0.13 * k), y, z + dz * (0.12 + i * 0.13 * k), 1, { color: i ? '#ff9a3c' : '#ffd27a', shape: FLAME, speed: 1.2, size: (0.36 - i * 0.08) * k, life: 0.055, spread: 0.02, dir: [dx, 0, dz], ...at });
    if (!quick) this.burst(x, y, z, Math.round(6 * k), { color: '#ffc46e', shape: SPARK, speed: 7, size: 0.04, life: 0.16, fall: 7, dir: [dx * 1.3, 0.05, dz * 1.3], ...at });
    for (let i = 0; i < (quick ? 1 : 4); i++) this.burst(x + dx * i * 0.14, y, z + dz * i * 0.14, 1, { color: '#dcd9d1', shape: SMOKE, speed: 2.4 - i * 0.3, size: 0.2 + 0.14 * k, grow: 1.1, life: quick ? 0.45 : 0.85, fall: -0.4, alpha: quick ? 0.3 : 0.5, dir: [dx - dz * 0.3, 0.12, dz + dx * 0.3], ...at });
    if (arms.mag && arms.every! < 0.3 || arms.pellets) this.burst(x - dx * 0.62, y + 0.03, z - dz * 0.62, 1, { color: arms.pellets ? '#b8452f' : '#d9a441', shape: CHIP, speed: 2.4, size: arms.pellets ? 0.034 : 0.02, life: 0.6, fall: 9, dir: [-dz * 0.9, 0.75, dx * 0.9], ...at });
    const far = ball ? Math.min(12, Math.max(4, length(ball.pos.x - x, ball.pos.z - z))) : 0;
    if (ball) this.s.set(x + dx * far, y + (ball.vy / ball.speed) * far, z + dz * far); else if (hit) this.s.set(hit.at.x, heightAt(hit.at.x, hit.at.z) + (hit.mark?.y ?? 1.25), hit.at.z); else return;
    this.trails.streak(`ball${u.id}`, now, tip, this.s, BALL);
  }
  /** 총알이 박힌 자리. 흙은 솟고, 돌은 부스러지며 불꽃이 튀고, 나무는 조각이 난다. */
  private bore(at: Vec2, { y, dir, on, sticks }: NonNullable<Hit['mark']>, hero: Unit): void {
    if (length(at.x - hero.pos.x, at.z - hero.pos.z) > 90) return;
    // 연사하면 한 발마다 조금씩만 튄다.
    const few = this.clock - this.boredAt < 0.25; this.boredAt = this.clock;
    const base = heightAt(at.x, at.z), back: [number, number, number] = on === 'ground' ? [-dir.x * 0.35, 1, -dir.z * 0.35] : [-dir.x, 0.35, -dir.z];
    if (on === 'ground') {
      this.burst(at.x, 0.05, at.z, few ? 2 : 4, { color: '#8a5c38', shape: CHIP, speed: 2.8, size: 0.02, life: 0.3, fall: 11, spread: 0.03, dir: back });
      this.burst(at.x, 0.08, at.z, 1, { color: '#b08e64', shape: SMOKE, speed: 1.2, size: few ? 0.12 : 0.17, grow: 0.8, life: 0.35, fall: 1, alpha: 0.32, spread: 0.03, dir: back });
    } else {
      const chip = on === 'wood' ? '#c99a62' : on === 'stone' ? '#a7a196' : '#8d9298';
      this.burst(at.x, y, at.z, on === 'metal' ? 1 : few ? 2 : 4, { color: chip, shape: CHIP, speed: 3, size: on === 'wood' ? 0.026 : 0.02, life: 0.32, fall: 10, spread: 0.03, dir: back });
      this.burst(at.x, y, at.z, 1, { color: on === 'wood' ? '#d9c19a' : '#c9c4b8', shape: SMOKE, speed: 1, size: 0.14, grow: 0.7, life: 0.35, fall: 0.2, alpha: 0.32, spread: 0.03, dir: back });
      if (on !== 'wood') this.burst(at.x, y, at.z, on === 'metal' ? 6 : 3, { color: '#ffd58a', shape: SPARK, speed: 6, size: 0.03, life: 0.16, fall: 8, dir: back });
    }
    if (!sticks) return;
    if (this.bored.length >= HOLES) this.bored.shift();
    const flat = on === 'ground';
    this.v.set(at.x - (flat ? 0 : dir.x * 0.02), base + (flat ? 0.02 : y), at.z - (flat ? 0 : dir.z * 0.02));
    this.q.setFromUnitVectors(this.s.set(0, 0, 1), flat ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(-dir.x, 0, -dir.z).normalize());
    const k = flat ? 1.15 : 1;
    this.bored.push({ m: new THREE.Matrix4().compose(this.v, this.q, this.s.set(k, k, 1)), until: this.clock + 25, soil: flat });
  }
  /** 총구의 불꽃과 연기, 총알이 지나간 줄기. 총알은 한 틱 안에 맞고 사라지기도 해서 다시 재기 시작한 때를 본다. */
  private muzzle(state: GameState, u: Unit, p: Vec2, now: number): void {
    const ball = state.shots.find(s => s.by === u.id && s.kind === 'bullet'), hit = ball ? undefined : [...state.hits].reverse().find(h => h.by === u.id && state.time - h.time < 0.12 && h.kind !== 'gain');
    const dx = ball?.dir.x ?? Math.sin(u.facing), dz = ball?.dir.z ?? Math.cos(u.facing), b = this.blade, tip = b.tip;
    // 뼈대 모델이면 실제 총구에서, 아니면 어깨 높이의 어림한 자리에서 뿜는다.
    if (!this.bladeOf?.(u.id, b)) tip.set(p.x + dx * 1.15 - dz * 0.22, heightAt(p.x, p.z) + 1.4, p.z + dz * 1.15 + dx * 0.22);
    const { x, y, z } = tip, at = { exact: true } as const, arms = armsOf(u);
    if (arms.sight !== undefined) return this.flash(u, arms, tip, dx, dz, ball, hit, now);
    this.burst(x + dx * 0.12, y, z + dz * 0.12, 1, { color: '#fff3cf', shape: SPARK, speed: 0, size: 0.62, life: 0.06, spread: 0, ...at });
    for (let i = 0; i < 4; i++) this.burst(x + dx * (0.16 + i * 0.17), y, z + dz * (0.16 + i * 0.17), 1, { color: i < 2 ? '#ffd27a' : '#ff9a3c', shape: FLAME, speed: 1.4, size: 0.44 - i * 0.07, life: 0.085, spread: 0.02, dir: [dx, 0, dz], ...at });
    this.burst(x, y, z, 9, { color: '#ffc46e', shape: SPARK, speed: 8, size: 0.05, life: 0.22, fall: 7, dir: [dx * 1.3, 0.05, dz * 1.3], ...at });
    // 연기는 앞으로 뿜긴 뒤 옆으로 흘러 조준점을 오래 가리지 않는다.
    for (let i = 0; i < 9; i++) this.burst(x + dx * i * 0.13, y, z + dz * i * 0.13, 1, { color: '#e9e5db', shape: SMOKE, speed: 3.6 - i * 0.3, size: 0.42 + i * 0.03, grow: 1.6, life: 1.7, fall: -0.3, alpha: 0.85, dir: [dx - dz * 0.35, 0.1, dz + dx * 0.35], ...at });
    this.burst(x - dx * 0.75, y + 0.04, z - dz * 0.75, 3, { color: '#e8e4da', shape: SMOKE, speed: 0.7, size: 0.16, grow: 1.2, life: 0.6, fall: -0.9, alpha: 0.34, ...at }); // 화약 접시에서 오르는 연기
    const far = ball ? Math.min(14, Math.max(4, length(ball.pos.x - x, ball.pos.z - z))) : 0;
    if (ball) this.s.set(x + dx * far, y + (ball.vy / ball.speed) * far, z + dz * far); else if (hit) this.s.set(hit.at.x, heightAt(hit.at.x, hit.at.z) + 1.25, hit.at.z); else return;
    this.trails.streak(`ball${u.id}`, now, tip, this.s, BALL);
  }
  private impact(s: Shot, f: { x: number; y: number; z: number; m: THREE.Matrix4 }, state: GameState): void {
    const up = f.y - heightAt(f.x, f.z);
    if (s.kind === 'bullet') return; // 박힌 자리는 규칙이 알린다(bore).
    if (s.kind === 'bomb') { this.blast({ x: f.x, z: f.z }, 2.6, state); return; }
    if (s.kind === 'flask' || s.splash > 0) {
      const fire = s.kind === 'flask', r = Math.max(1.5, s.splash);
      if (fire) this.burst(f.x, 0.3, f.z, 26, { color: '#ff8a2c', shape: FLAME, speed: 2.4, size: 0.6, life: 0.7, fall: -2.4, spread: r * 0.6 });
      else this.blast({ x: f.x, z: f.z }, r, state);
      this.burst(f.x, 0.3, f.z, 10, { color: fire ? '#6b5a4c' : '#cdbb92', shape: SMOKE, speed: 1.8, size: 0.8, grow: 1.2, life: 1.1, fall: -0.6, alpha: 0.45, spread: r * 0.5 });
      this.sweep({ x: f.x, z: f.z, up: 0.16, facing: 0, arc: 6.28, inner: r * 0.6, outer: r, time: 0.4, kind: 2, color: fire ? '#ffb05c' : '#e2d2ae', alpha: 0.8 });
      return;
    }
    if (s.thrown) { // 흙을 톡 튀기고 그 자리에 남는다. 몸에 맞았으면 돌가루만 튄다.
      const soil = up < 0.5;
      this.burst(f.x, Math.max(0.1, up), f.z, 5, { color: soil ? '#7a6248' : '#a9a49a', shape: CHIP, speed: 1.9, size: 0.055, life: 0.45, fall: 9 });
      this.burst(f.x, Math.max(0.1, up), f.z, 3, { color: soil ? '#cdbb92' : '#d8d3c8', shape: SMOKE, speed: 0.7, size: 0.22, grow: 0.7, life: 0.4, alpha: 0.45 });
      if (soil) { if (this.pebbles.length >= 12) this.pebbles.shift(); this.pebbles.push({ m: new THREE.Matrix4().makeScale(0.085, 0.075, 0.085).setPosition(f.x, heightAt(f.x, f.z) + 0.05, f.z), until: this.clock + 9 }); }
      return;
    }
    if (s.kind === 'arrow' && !s.spear && up < 0.6) { if (this.stuck.length >= STUCK) this.stuck.shift(); f.m.elements[13] = heightAt(f.x, f.z) + 0.22; this.stuck.push({ m: f.m.clone(), until: this.clock + 9 }); }
    this.burst(f.x, Math.max(0.1, up), f.z, 4, { color: '#cdbb92', shape: up < 0.6 ? SMOKE : CHIP, speed: 1.4, size: up < 0.6 ? 0.3 : 0.08, grow: 0.6, life: 0.4, fall: up < 0.6 ? 0 : 8, alpha: 0.5 });
  }

  /** 큰칼이 힘을 한 단계 모았다. 칼날에서 불티가 인다. */
  charged(at: { x: number; z: number }, level: number): void { this.burst(at.x, heightAt(at.x, at.z) + 1.9, at.z, 5 + level * 5, { color: level > 2 ? '#ffd36b' : '#fff1cf', shape: SPARK, speed: 0.8 + level * 0.5, size: 0.1 + level * 0.03, life: 0.35, spread: 0.35 }); }
  /** 무거운 것이 떨어져 터질 때: 번쩍임, 튀어 오르는 흙과 돌, 늦게 걷히는 연기 */
  private blast(at: Vec2, r: number, state: GameState): void {
    // 가까운 건물이 있으면 그 건물의 조각이 흙에 섞인다.
    const hit = state.buildings.find(b => length(b.pos.x - at.x, b.pos.z - at.z) < BUILDINGS[b.type].radius + r * 0.6);
    this.burst(at.x, 0.7, at.z, 1, { color: '#ffe7b0', shape: SPARK, speed: 0, size: r * 1.9, life: 0.11, spread: 0 });
    this.burst(at.x, 0.4, at.z, 10, { color: '#ffb35c', shape: SPARK, speed: 8, size: 0.12, life: 0.4, fall: 9, spread: 0.5 });
    for (const [color, n, size] of [['#5f4228', 14, 0.075], ['#8a6544', 16, 0.045]] as const) this.burst(at.x, 0.3, at.z, n, { color, shape: CHIP, speed: 7, size, life: 0.75, fall: 13, spread: r * 0.35, dir: [0, 0.9, 0] });
    if (hit) this.burst(at.x, 0.7, at.z, 12, { color: hit.type === 'wall' || hit.type === 'tower' ? '#a7a196' : '#c99a62', shape: CHIP, speed: 6, size: 0.07, life: 0.8, fall: 12, spread: r * 0.35, dir: [0, 0.8, 0] });
    this.burst(at.x, 0.5, at.z, 9, { color: '#a8946f', shape: SMOKE, speed: 5, size: 0.8, grow: 1.1, life: 0.8, fall: 3, alpha: 0.6, spread: r * 0.3, dir: [0, 1, 0] });
    this.ringDust(at, r * 0.5, 14, 5);
    this.after(0.12, () => this.burst(at.x, 0.9, at.z, 8, { color: '#827a6a', shape: SMOKE, speed: 0.9, size: 1.5, grow: 1.4, life: 2.8, fall: -0.7, alpha: 0.6, spread: r * 0.4 }));
  }
  private after(seconds: number, run: () => void): void { if (this.later.length < 40) this.later.push({ at: this.clock + seconds, run }); }

  /** 건물이 무너진다. 위에서부터 부서져 내리고, 먼지가 바닥을 쓸며 퍼진 뒤 연기가 남는다. */
  collapse(at: Vec2, radius: number): void {
    const top = radius * 1.7;
    for (let i = 0; i < 4; i++) this.after(i * 0.2, () => {
      const y = top * (1 - i * 0.27);
      this.burst(at.x, y, at.z, 10, { color: '#b5a688', shape: SMOKE, speed: 2, size: 2.1, grow: 1.2, life: 1.9, alpha: 0.85, spread: radius * 0.8 });
      this.burst(at.x, y, at.z, 11, { color: i % 2 ? '#7a5a3c' : '#8f8676', shape: CHIP, speed: 4, size: 0.42, life: 1.4, fall: 11, spread: radius * 0.8 });
    });
    this.after(0.75, () => { this.ringDust(at, radius * 0.7, 26, 6.5, 2, 0.85); this.burst(at.x, 0.4, at.z, 14, { color: '#8a6a48', shape: CHIP, speed: 5, size: 0.3, life: 1.2, fall: 11, spread: radius * 0.7 }); });
    this.after(1.1, () => this.burst(at.x, 1, at.z, 12, { color: '#8d8374', shape: SMOKE, speed: 0.8, size: 2.1, grow: 1.5, life: 4, fall: -0.55, alpha: 0.6, spread: radius * 0.7 }));
  }
  /** 건물을 다 지었다. 비계가 떨어지고 먼지가 털리며 불티가 오른다. */
  complete(at: Vec2, radius: number): void {
    this.ringDust(at, radius, 16, 3.6);
    this.burst(at.x, radius * 1.1, at.z, 14, { color: '#c49a65', shape: CHIP, speed: 3, size: 0.2, life: 1.2, fall: 9, spread: radius });
    this.burst(at.x, 0.6, at.z, 26, { color: '#ffc46e', shape: SPARK, speed: 2.4, size: 0.15, life: 1.4, fall: -1.5, spread: radius });
    this.sweep({ x: at.x, z: at.z, up: 0.2, facing: 0, arc: 6.28, inner: radius + 0.6, outer: radius + 1.2, time: 0.7, kind: 2, color: '#ffc46e', alpha: 0.5 });
  }
  /** 망치질 한 번. 단계마다 날리는 것이 다르다: 흙먼지, 나무 부스러기, 돌가루, 못에서 튀는 불꽃. hand는 망치가 닿는 자리, up은 지금까지 올라간 높이 */
  hammer(hand: Vec2, site: Vec2, radius: number, up: number, stage: number): void {
    const [color, n] = ([['#a08a62', 4], ['#e6c48e', 6], ['#c9c2b2', 5], ['#e6c48e', 4]] as const)[Math.min(3, stage)], a = rnd(0, 6.28), sx = site.x + Math.sin(a) * radius * 0.85, sz = site.z + Math.cos(a) * radius * 0.85;
    this.burst(hand.x, 0.9, hand.z, n, { color, shape: CHIP, speed: 2.6, size: 0.1, life: 0.55, fall: 9, spread: 0.2 });
    this.burst(hand.x, stage ? 0.9 : 0.15, hand.z, 2, { color: '#d6c7a2', shape: SMOKE, speed: 0.6, size: stage ? 0.35 : 0.55, grow: 1, life: 0.8, alpha: 0.4, spread: 0.3 });
    if (stage > 1) this.burst(hand.x, 1, hand.z, stage === 3 ? 7 : 4, { color: '#ffd27a', shape: SPARK, speed: 3.4, size: 0.07, life: 0.32, fall: 8 });
    // 위쪽에서도 먼지가 조금 떨어져 건물이 자라는 자리를 알린다.
    if (stage) this.burst(sx, Math.max(0.6, up), sz, 2, { color: '#d9cdb2', shape: SMOKE, speed: 0.5, size: 0.5, grow: 1, life: 1, fall: 0.7, alpha: 0.4, spread: 0.4 });
  }
  /** 많이 상한 건물에서 오르는 연기. 곧 무너질 것 같으면 불도 붙는다. */
  smolder(at: Vec2, up: number, radius: number, burning: boolean): void {
    const a = rnd(0, 6.28), x = at.x + Math.sin(a) * radius * 0.5, z = at.z + Math.cos(a) * radius * 0.5;
    this.burst(x, up, z, 2, { color: burning ? '#3b3530' : '#6d675d', shape: SMOKE, speed: 0.5, size: 1.1, grow: 1.7, life: 2.8, fall: -1.1, alpha: burning ? 0.8 : 0.6, spread: 0.35 });
    if (burning) this.burst(x, up * rnd(0.5, 1.05), z, 3, { color: Math.random() < 0.5 ? '#ff7a26' : '#ffa53c', shape: FLAME, speed: 0.8, size: 0.95, life: 0.6, fall: -2.4, spread: 0.4 });
  }

  /** 탈것이 부서지거나 한 단계를 마쳤을 때의 작은 먼지와 불티 */
  dust(at: Vec2, radius: number, glad: boolean): void {
    if (glad) return this.burst(at.x, 0.6, at.z, 26, { color: '#ffc46e', shape: SPARK, speed: 2.4, size: 0.14, life: 1.1, fall: -1.2, spread: radius });
    this.burst(at.x, 0.8, at.z, 22, { color: '#cdbf9f', shape: SMOKE, speed: 2.2, size: 1.3, grow: 1.4, life: 1.6, alpha: 0.5, spread: radius * 0.8 });
    this.burst(at.x, 1.4, at.z, 22, { color: '#8a6a48', shape: CHIP, speed: 4.5, size: 0.26, life: 1.1, fall: 10, spread: radius * 0.7 });
  }
  // ---------- 큰 순간 (pageant.ts가 부른다) ----------

  /** 둘레에서 가운데로 모여드는 불티 */
  gather(at: Vec2, radius: number, n: number, color: string): void {
    for (let i = 0; i < n; i++) { const a = rnd(0, 6.28), s = Math.sin(a), c = Math.cos(a); this.burst(at.x + s * radius, rnd(0.4, 3), at.z + c * radius, 1, { color, shape: SPARK, speed: radius * 1.9, size: 0.2, life: 0.55, dir: [-s * 1.4, 0.35, -c * 1.4], spread: 0.6 }); }
  }
  /** 가운데에서 솟는 불꽃과 불티, 바깥으로 밀려나는 먼지 */
  fountain(at: Vec2, up: number, n: number): void {
    this.burst(at.x, up, at.z, n * 0.4, { color: '#ff9a3c', shape: FLAME, speed: 6, size: 1.5, life: 0.9, fall: -1.5, spread: 0.9, dir: [0, 1.1, 0] });
    this.burst(at.x, up, at.z, n, { color: '#ffd27a', shape: SPARK, speed: 9, size: 0.2, life: 1.8, fall: 4, spread: 0.8, dir: [0, 1, 0] });
    this.ringDust(at, 4.5, 20, 6);
  }
  private ringDust(at: Vec2, radius: number, n: number, speed: number, size = 1.2, alpha = 0.62): void {
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.28 + rnd(-0.1, 0.1), s = Math.sin(a), c = Math.cos(a); this.burst(at.x + s * radius, 0.35, at.z + c * radius, 1, { color: '#c9b991', shape: SMOKE, speed, size, grow: 1.3, life: 1.4, alpha, dir: [s, 0.08, c], spread: 0.3 }); }
  }
  /** 새 시대의 물결이 지나간 건물 */
  renew(at: Vec2, radius: number, color: string): void {
    this.burst(at.x, 0.6, at.z, 7, { color: '#dccdab', shape: SMOKE, speed: 1.6, size: 0.9, grow: 1.1, life: 0.9, alpha: 0.42, spread: radius });
    this.burst(at.x, radius * 0.8, at.z, 9, { color: '#ffd27a', shape: SPARK, speed: 2.2, size: 0.14, life: 1.1, fall: -1.4, spread: radius });
    this.burst(at.x, radius, at.z, 4, { color, shape: SPARK, speed: 1.6, size: 0.2, life: 1.2, fall: -1.2, spread: radius });
  }
  /** 레벨이 올랐다. 발밑에서 불씨 고리가 한 번 퍼진다. */
  grow(at: Vec2): void {
    for (const [inner, time] of [[0.5, 0.6], [1.2, 0.75]] as const) this.sweep({ x: at.x, z: at.z, up: 0.12, facing: 0, arc: 6.28, inner, outer: inner + 0.45, time, kind: 2, color: '#ffc46e', alpha: 0.65 });
    this.burst(at.x, 0.3, at.z, 14, { color: '#ffc46e', shape: SPARK, speed: 1.4, size: 0.13, life: 1.2, fall: -1.6, spread: 0.7 });
  }
  /** 가림막과 비계가 떨어지고 먼지가 바깥으로 퍼진다. */
  unveil(at: Vec2, radius: number, top: number): void {
    this.ringDust(at, radius, 26, 7); this.ringDust(at, radius * 0.7, 14, 4);
    for (let i = 0; i < 5; i++) this.burst(at.x, top * (0.2 + i * 0.17), at.z, 6, { color: i % 2 ? '#c49a65' : '#e3d6b8', shape: CHIP, speed: 3.6, size: 0.3, life: 1.6, fall: 8, spread: radius * 0.8 });
  }
  /** 훑고 올라가는 빛에서 흩어지는 불티 */
  climb(at: Vec2, radius: number, y: number, color: string): void {
    const a = rnd(0, 6.28), base = heightAt(at.x, at.z) + y;
    for (const k of [0, 3.14]) this.burst(at.x + Math.sin(a + k) * radius, base, at.z + Math.cos(a + k) * radius, 1, { color: k ? color : '#ffdc94', shape: SPARK, speed: 1.4, size: 0.2, life: 0.9, fall: 1.5, exact: true });
  }
  /** 꼭대기에서 터지는 빛 */
  crown(at: Vec2, top: number, color: string): void {
    this.burst(at.x, top, at.z, 46, { color: '#ffd98a', shape: SPARK, speed: 9, size: 0.24, life: 1.7, fall: 5, spread: 0.4 });
    this.burst(at.x, top, at.z, 26, { color, shape: SPARK, speed: 7, size: 0.3, life: 1.9, fall: 4.5, spread: 0.4 });
    this.burst(at.x, top, at.z, 1, { color: '#fff3cf', shape: SPARK, speed: 0, size: 5, life: 0.5, spread: 0 });
  }
  /** 천천히 떠오르는 불티 하나 */
  mote(at: Vec2, up: number, radius: number): void { this.burst(at.x, up, at.z, 1, { color: '#ffcf85', shape: SPARK, speed: 0.5, size: 0.13, life: 3.4, fall: -0.35, alpha: 0.85, spread: radius }); }

  /** 캐거나 지을 때 튀는 부스러기 */
  chips(at: Vec2, color: string, n: number): void { this.burst(at.x, 0.8, at.z, n, { color, shape: CHIP, speed: 2.4, size: 0.1, life: 0.5, fall: 9, spread: 0.25 }); }

  // ---------- 그리기 ----------

  /** 불타는 자리에는 불꽃을 피우고, 내리찍는 자리는 때가 되면 흙먼지를 올린다. */
  private drawGround(state: GameState): void {
    for (const [id, d] of this.marks) if (!state.dangers.some(x => x.id === id)) {
      this.marks.delete(id);
      if (!onFire(d) && state.time >= d.until - 0.06) {
        this.burst(d.at.x, 0.2, d.at.z, 14, { color: '#cdbf9f', shape: SMOKE, speed: 2.2, size: 0.7, grow: 1.2, life: 0.8, alpha: 0.42, spread: d.radius * 0.8 });
        this.burst(d.at.x, 0.2, d.at.z, 12, { color: '#7a5636', shape: CHIP, speed: 4, size: 0.06, life: 0.7, fall: 10, spread: d.radius * 0.6 });
        if (d.kind !== 'stone') this.sweep({ x: d.at.x, z: d.at.z, up: 0.14, facing: 0, arc: 6.28, inner: d.radius * 0.7, outer: d.radius, time: 0.4, kind: 2, color: '#ffd28a', alpha: 0.6 });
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
    const see = (this.points.material as THREE.ShaderMaterial).uniforms;
    see.scale.value = this.tall / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))); see.tall.value = this.tall;
    if (this.aim) see.aim.value.set((this.aim.x + 1) / 2 * this.size.x, (this.aim.y + 1) / 2 * this.size.y, 1); else see.aim.value.z = -1;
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
