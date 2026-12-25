import * as THREE from 'three';
import { SWAY, type Spot, type SpotKind } from './kit';
import { MOOD } from './mood';

// 살아 있는 건물: 다 지은 건물에 붙는 가벼운 움직임. 규칙과는 상관없이 보기만 좋게 한다.
//  - 연기와 김, 불의 빛무리와 불티: 모델이 알려 준 자리(BuildingModel.life)에서 난다. 네모 한 장을 여러 번 그리고(인스턴스),
//    한 알 한 알의 움직임은 셰이더가 시각만으로 셈한다. 자리가 바뀌거나 보는 곳이 옮겨 갈 때만 그래픽 카드에 다시 올린다.
//  - 불빛의 일렁임: 빛나는 부품에 적힌 갈래(lit 속성)를 읽어 불꽃은 춤추고, 창과 등불은 해가 지면 하나씩 켜지며, 화로는 숨 쉬듯 밝아진다.
//  - 천의 흔들림: 천 부품에 적힌 움직임(sway 속성)을 읽어 깃발은 바람 부는 쪽으로 나부끼고, 드리운 천과 천막은 흔들린다.
// 바람과 밤, 시계는 하늘과 풀이 읽는 값(mood.ts)을 함께 읽는다. 바람은 구름과 길가의 깃발(town.ts)과 같은 쪽으로 분다: +x로, +z로는 그 절반쯤.

const WIND = /* glsl */`vec3(0.912, 0.0, 0.410)`;
/** 건물마다 박자가 다르게: 선 자리에서 얻는 수(0~1) */
const OWN = (model: string) => /* glsl */`fract(sin(dot(${model}[3].xz, vec2(12.99, 78.23))) * 43758.5)`;

// ---------- 천 ----------

const SWAY_GLSL = /* glsl */`
  attribute vec4 sway;
  uniform float uTime, uWind;
  // 천이 아닌 꼭짓점은 sway가 0이라 제자리에 있다.
  vec3 swayed(vec3 p, mat4 model) {
    float own = ${OWN('model')} * 6.2832, gust = (0.55 + uWind * 1.3) * (0.82 + 0.26 * sin(uTime * 0.37 + own));
    if (sway.w >= 0.0) { // 드리운 천과 천막: 적힌 방향으로 흔들린다. 벽에 드리운 천(0.5부터)은 바깥으로만 들썩인다.
      float wall = step(0.5, sway.w), late = (sway.w - 0.5 * wall) * ${SWAY.late.toFixed(1)} - own;
      float wave = 0.62 * sin(uTime * 2.3 - late) + 0.38 * sin(uTime * 3.7 - late * 1.6);
      return p + sway.xyz * (${SWAY.reach.toFixed(1)} * gust * mix(wave, 0.5 + 0.5 * wave, wall));
    }
    // 깃발: 깃대를 축으로 바람 부는 쪽으로 돌아서 나부낀다. 바람이 잔잔하면 처진다.
    float late = -sway.w * ${SWAY.late.toFixed(1)} - own, d = sway.y * ${SWAY.far.toFixed(1)}, turn = sway.x * 3.14159265;
    vec2 pole = p.xz - vec2(cos(turn), sin(turn)) * d, wind = normalize((${WIND} * mat3(model)).xz), side = vec2(-wind.y, wind.x);
    float limp = clamp(0.6 - uWind * 1.5, 0.0, 0.6);
    float off = (d * (0.11 * sin(uTime * 3.1 - late) + 0.05 * sin(uTime * 5.3 - late * 1.7)) + d * sqrt(d) * 0.05 * sin(uTime * 0.9 + late * 0.2)) * gust;
    vec2 at = pole + wind * d * (1.0 - 0.3 * limp) + side * off;
    return vec3(at.x, p.y - d * limp * (0.7 + 0.12 * sin(uTime * 1.3 + late)), at.y);
  }`;
function sway(shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string }): void {
  shader.uniforms.uTime = MOOD.uTime; shader.uniforms.uWind = MOOD.uWind;
  shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${SWAY_GLSL}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n  transformed = swayed(transformed, modelMatrix);`);
}
/** 천이 움직이는 재질. base를 베껴서 만들므로 빛과 색은 base와 같다. sway 속성이 있는 도형(천이 있는 건물)에 쓴다. */
export function swaying(base: THREE.Material): THREE.Material {
  // 베낄 때 셰이더를 고치는 함수는 따라오지 않아 손수 잇는다.
  const mat = base.clone(), before = base.onBeforeCompile, key = base.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => { before.call(base, shader, renderer); sway(shader); };
  mat.customProgramCacheKey = () => `sway:${key}`;
  return mat;
}
/** 천의 그림자도 함께 움직이게 하는 재질. 몸의 customDepthMaterial에 건다. */
export function swayingDepth(): THREE.Material {
  const mat = new THREE.MeshDepthMaterial();
  mat.onBeforeCompile = sway;
  mat.customProgramCacheKey = () => 'sway';
  return mat;
}

// ---------- 불빛 ----------

const LIT_GLSL = /* glsl */`
  {
    // 건물마다, 부품마다 박자가 다르다.
    float own = ${OWN('modelMatrix')}, late = (lit.z + own) * 6.2832;
    if (lit.x > 2.5) { // 화로: 숨 쉬듯 밝아졌다 어두워진다
      vColor.rgb *= 0.9 + 0.2 * sin(uTime * 1.7 + late) + 0.07 * sin(uTime * 9.0 + late * 3.0);
    } else if (lit.x > 1.5) { // 창과 등불: 낮에는 어둡고, 해가 지면 하나씩 켜져 은은하게 일렁인다
      float on = smoothstep(0.0, 0.12, uNight - 0.05 - 0.2 * fract(lit.z * 7.0 + own * 3.0));
      vColor.rgb *= mix(0.5, 1.1 + 0.07 * sin(uTime * 2.3 + late) * sin(uTime * 0.61 + late * 1.7), on);
    } else if (lit.x > 0.5) { // 불꽃: 끝으로 갈수록 크게 흔들리고 높이가 들쭉날쭉하다
      float up = lit.y, bend = up * min(up, 1.0) * 0.15;
      transformed.x += bend * sin(uTime * 6.1 + late + up * 0.4);
      transformed.z += bend * sin(uTime * 4.7 + late * 1.3 + up * 0.3);
      transformed.y += up * (0.1 * sin(uTime * 8.3 + late * 2.0) + 0.07 * sin(uTime * 13.1 + late));
      vColor.rgb *= 0.94 + 0.13 * sin(uTime * 10.7 + late * 3.0) * sin(uTime * 3.9 + late);
    }
  }`;
/**
 * 건물의 빛나는 부품을 그리는 재질. lit 속성([갈래, 불꽃 밑에서의 높이, 물결의 늦음])을 읽는다(갈래는 kit.ts의 GLOW).
 * 이 재질로 그리는 도형에는 lit이 꼭 있어야 한다: 없는 도형은 steady로 채워서 쓴다.
 */
export function glowing(): THREE.Material {
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = MOOD.uTime; shader.uniforms.uNight = MOOD.uNight;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n  attribute vec3 lit;\n  uniform float uTime, uNight;`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${LIT_GLSL}`);
  };
  mat.customProgramCacheKey = () => 'lit';
  return mat;
}
/** 갈래가 적히지 않은 빛(불가사의처럼 다른 곳에서 만든 모델)을 늘 같은 빛으로 채운다. 이미 적혀 있으면 그대로 둔다. */
export function steady<T extends THREE.BufferGeometry | null>(glow: T): T {
  if (glow && !glow.getAttribute('lit')) glow.setAttribute('lit', new THREE.BufferAttribute(new Float32Array(glow.getAttribute('position').count * 3), 3));
  return glow;
}

// ---------- 연기와 김, 빛무리와 불티 ----------

/** 한 화면에 그리는 알의 수. 가까운 것부터 채우고, 봉화처럼 멀리서 보여야 하는 빛은 먼저 챙긴다. */
const MOST = 240;
const SMOKE = 0, HALO = 1, SPARK = 2;
/**
 * 자리 한 곳에서 나는 것. n 알의 수, size 처음 크기(m, 반지름), grow 끝날 때의 배율, rise 오르는 높이(m), life 한 알이 사는 시간(초),
 * drift 바람에 밀리는 정도, sway 좌우로 흔들리는 폭(m), alpha 짙기, far 이 거리(m)부터는 그리지 않는다, keep 고를 때 덜어 주는 거리(m),
 * near 가까이에서 옅어지는 정도(0~0.9): 30m 안으로 들어오면 옅어지기 시작해 10m 안에서 가장 옅다. 굵은 연기가 높은 카메라 앞에서 뒤의 건물을 가리지 않게 한다.
 */
interface Puff { form: number; n: number; size: number; grow: number; rise: number; life: number; drift: number; sway: number; alpha: number; color: THREE.Color; far: number; keep: number; near?: number }
const C = (hex: string) => new THREE.Color(hex);
const PUFFS: Record<SpotKind, Puff[]> = {
  thin: [{ form: SMOKE, n: 5, size: 0.52, grow: 2.6, rise: 5, life: 5.6, drift: 0.5, sway: 0.35, alpha: 0.52, color: C('#ebe7dd'), far: 170, keep: 0, near: 0.3 }],
  smoke: [{ form: SMOKE, n: 6, size: 0.52, grow: 2.5, rise: 7.5, life: 6.4, drift: 0.5, sway: 0.4, alpha: 0.6, color: C('#c9c4b8'), far: 190, keep: 10, near: 0.5 }],
  // 벼림터의 짙은 연기: 멀리서는 가늘고 긴 검은 기둥으로 읽히고, 가까이에서는 옅어진다.
  thick: [{ form: SMOKE, n: 16, size: 0.62, grow: 2.2, rise: 13, life: 7.6, drift: 0.45, sway: 0.4, alpha: 0.84, color: C('#35322f'), far: 260, keep: 50, near: 0.7 }],
  steam: [{ form: SMOKE, n: 4, size: 0.34, grow: 2.6, rise: 2.2, life: 2.3, drift: 0.3, sway: 0.16, alpha: 0.62, color: C('#f7f6f0'), far: 110, keep: 0 }],
  fire: [
    { form: HALO, n: 1, size: 2.3, grow: 1, rise: 0, life: 0, drift: 0, sway: 0, alpha: 0.5, color: C('#ffa24a'), far: 460, keep: 0 },
    { form: SPARK, n: 2, size: 0.07, grow: 0.5, rise: 2.4, life: 1.3, drift: 0.5, sway: 0.3, alpha: 1, color: C('#ffc060'), far: 80, keep: 0 },
  ],
  ember: [{ form: HALO, n: 1, size: 1.7, grow: 1, rise: 0, life: 0, drift: 0, sway: 0, alpha: 0.42, color: C('#ff6a2a'), far: 220, keep: 0 }],
};
const rnd = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
interface Home { spots: Spot[]; x: number; y: number; z: number; rot: number; seed: number }

/** 다 지은 건물들의 연기와 김, 불의 빛무리와 불티. 장면마다 begin, 건물마다 add, 끝에 end를 부른다. */
export class Life {
  readonly mesh: THREE.Mesh;
  /** 지금 그리는 알의 수 (확인용) */
  count = 0;
  private geo = new THREE.InstancedBufferGeometry();
  private at = new Float32Array(MOST * 4);
  private move = new Float32Array(MOST * 4);
  private tint = new Float32Array(MOST * 4);
  private form = new Float32Array(MOST * 4);
  private homes: Home[] = [];
  private n = 0;
  private used = -1;
  private dirty = true;
  private eye = new THREE.Vector3();
  private here = new THREE.Vector3();
  private picks: number[] = [];
  private order: number[] = [];

  constructor() {
    const quad = new THREE.PlaneGeometry(2, 2), g = this.geo;
    g.index = quad.index; g.setAttribute('position', quad.getAttribute('position'));
    for (const [name, a] of [['iAt', this.at], ['iMove', this.move], ['iTint', this.tint], ['iForm', this.form]] as const) g.setAttribute(name, new THREE.InstancedBufferAttribute(a, 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false, fog: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: MOOD.uTime, uWind: MOOD.uWind, uNight: MOOD.uNight },
      vertexShader: /* glsl */`
        // iAt 자리와 처음 크기, iMove 오르는 높이·사는 시간·박자·바람에 밀리는 정도, iTint 색과 짙기, iForm 끝 크기의 배율·보이는 거리·꼴(0 연기, 1 빛무리, 2 불티. 소수 자리는 가까이에서 옅어지는 정도의 절반)·흔들리는 폭
        attribute vec4 iAt, iMove, iTint, iForm;
        uniform float uTime, uWind, uNight;
        varying vec4 vTint; varying vec3 vUse; varying vec2 vAt;
        #include <fog_pars_vertex>
        void main() {
          float life = iMove.y, beat = iMove.z, form = floor(iForm.z), near = fract(iForm.z) * 2.0, turn = life > 0.0 ? uTime / life + beat : 0.0, age = fract(turn), size = iAt.w, alpha = iTint.a, push = 0.0;
          float roll = fract(sin((beat * 37.0 + floor(turn)) * 12.9898) * 43758.5453); // 한 알이 새로 날 때마다 달라지는 수
          vec3 p = iAt.xyz, tint = iTint.rgb;
          // 처음에는 빨리 오르다 느려지고, 오를수록 바람에 밀리며 퍼진다.
          p.y += iMove.x * age * (1.5 - 0.5 * age) * (0.85 + 0.3 * roll);
          p.xz += ${WIND}.xz * (iMove.w * iMove.x * age * age * (0.3 + uWind * 1.5));
          p.x += sin(age * 5.3 + roll * 6.2832) * iForm.w * age; p.z += cos(age * 4.1 + roll * 9.4) * iForm.w * age;
          size *= mix(1.0, iForm.x, age) * (0.85 + 0.3 * roll);
          if (form < 0.5) { alpha *= smoothstep(0.0, 0.1, age) * (1.0 - smoothstep(0.4, 1.0, age)); tint *= 1.0 - 0.62 * uNight; } // 연기와 김: 밤에는 어둡게 묻힌다
          else if (form < 1.5) { // 빛무리: 일렁이며, 밤에 크고 밝다. 불 그릇이나 가까운 벽에 잘리지 않게 보는 쪽으로 조금 당긴다.
            float beatNow = 0.86 + 0.14 * sin(uTime * 9.0 + beat * 50.0) * sin(uTime * 3.7 + beat * 20.0);
            size *= (1.0 + 0.9 * uNight) * beatNow; alpha *= (0.26 + 0.74 * uNight) * beatNow; push = min(size * 0.3, 1.2);
          } else alpha *= 1.0 - age * age; // 불티
          vec4 mvPosition = viewMatrix * vec4(p, 1.0);
          alpha *= 1.0 - smoothstep(iForm.y * 0.72, iForm.y, -mvPosition.z); // 멀어지면 옅어지다 사라진다
          if (form < 0.5) alpha *= (1.0 - near * (1.0 - smoothstep(10.0, 30.0, -mvPosition.z))) * smoothstep(0.8, 3.5, -mvPosition.z); // 연기는 가까이에서 옅어지고, 코앞에서는 사라진다
          mvPosition.xy += position.xy * size; mvPosition.z += push;
          gl_Position = projectionMatrix * mvPosition;
          vAt = position.xy; vTint = vec4(tint, alpha); vUse = vec3(step(0.5, form), form, roll * 40.0);
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */`
        varying vec4 vTint; varying vec3 vUse; varying vec2 vAt;
        #include <fog_pars_fragment>
        void main() {
          float r = length(vAt), a;
          if (vUse.y < 0.5) a = 1.0 - smoothstep(0.5, 1.0, r + 0.16 * sin(vAt.x * 4.0 + vUse.z) * cos(vAt.y * 3.4 - vUse.z)); // 가장자리가 울퉁불퉁한 연기 덩이. 속이 차 있어야 멀리서도 보인다.
          else if (vUse.y < 1.5) a = max(0.0, exp(-r * r * 4.2) - 0.015);
          else a = 1.0 - smoothstep(0.3, 1.0, r);
          a *= vTint.a; if (a < 0.004) discard;
          // 화면 색으로 바꾼 다음에 투명도를 곱한다. 거꾸로 하면 옅은 연기가 하얗게 뜬다.
          gl_FragColor = vec4(vTint.rgb * (1.0 + 0.14 * vAt.y * (1.0 - vUse.x)), 1.0); // 연기는 위쪽이 조금 밝다
          #include <colorspace_fragment>
          #ifdef USE_FOG
            #ifdef FOG_EXP2
              float fogFactor = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
            #else
              float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
            #endif
            gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor * (1.0 - vUse.x)); a *= 1.0 - 0.7 * fogFactor * vUse.x; // 빛은 안개 색에 물들지 않고 옅어지기만 한다
          #endif
          gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - vUse.x)); // 빛(vUse.x가 1)은 더해지고 연기는 덮는다
        }`,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.visible = false;
  }

  begin(): void { this.n = 0; }
  /** 다 지은 건물 하나: 모델의 자리 목록(BuildingModel.life), 건물이 선 곳, 돌린 각. seed는 건물마다 다른 수(번호) */
  add(spots: Spot[], x: number, y: number, z: number, rot: number, seed: number): void {
    const i = this.n++, h = this.homes[i];
    if (h && h.spots === spots && h.x === x && h.y === y && h.z === z && h.rot === rot && h.seed === seed) return;
    this.homes[i] = { spots, x, y, z, rot, seed }; this.dirty = true;
  }
  /** 자리가 바뀌었거나 보는 곳이 옮겨 갔을 때만 다시 고르고 올린다. */
  end(camera: THREE.Camera): void {
    camera.getWorldPosition(this.here);
    if (this.n !== this.used) { this.used = this.n; this.dirty = true; }
    if (!this.dirty && this.here.distanceToSquared(this.eye) < 36) return;
    this.dirty = false; this.eye.copy(this.here);
    // 알마다 [건물, 자리, 갈래 안의 차례, 몇째 알, 고르는 거리]를 모아 가까운 것부터 MOST개를 고른다.
    const picks = this.picks, order = this.order;
    picks.length = 0; order.length = 0;
    for (let i = 0; i < this.n; i++) {
      const h = this.homes[i], cos = Math.cos(h.rot), sin = Math.sin(h.rot);
      h.spots.forEach((s, j) => {
        const far = Math.hypot(h.x + s.x * cos + s.z * sin - this.here.x, h.y + s.y - this.here.y, h.z - s.x * sin + s.z * cos - this.here.z);
        PUFFS[s.kind].forEach((p, k) => {
          if (far > p.far * 1.15 || (p.form === SPARK && s.size < 0.85)) return; // 작은 불에서는 불티가 날지 않는다
          const keep = p.form === HALO && s.size >= 1 ? 1000 : p.keep;
          for (let m = 0; m < p.n; m++) { order.push(picks.length / 5); picks.push(i, j, k, m, far - keep + m * 3); }
        });
      });
    }
    order.sort((a, b) => picks[a * 5 + 4] - picks[b * 5 + 4]);
    const count = Math.min(MOST, order.length), { at, move, tint, form } = this;
    for (let c = 0; c < count; c++) {
      const o = order[c] * 5, h = this.homes[picks[o]], s = h.spots[picks[o + 1]], p = PUFFS[s.kind][picks[o + 2]], m = picks[o + 3], cos = Math.cos(h.rot), sin = Math.sin(h.rot);
      const own = rnd(h.seed * 3.7 + picks[o + 1] * 11.3 + picks[o + 2] * 5.1), size = p.form === SMOKE ? Math.sqrt(s.size) : s.size, q = c * 4;
      at[q] = h.x + s.x * cos + s.z * sin; at[q + 1] = h.y + s.y; at[q + 2] = h.z - s.x * sin + s.z * cos; at[q + 3] = p.size * size;
      move[q] = p.rise * size; move[q + 1] = p.life * (0.9 + 0.2 * own); move[q + 2] = (m + own) / p.n; move[q + 3] = p.drift;
      tint[q] = p.color.r; tint[q + 1] = p.color.g; tint[q + 2] = p.color.b; tint[q + 3] = p.alpha;
      form[q] = p.grow; form[q + 1] = p.far; form[q + 2] = p.form + (p.near ?? 0) * 0.5; form[q + 3] = p.sway * size;
    }
    this.count = this.geo.instanceCount = count;
    this.mesh.visible = count > 0;
    if (count) for (const name of ['iAt', 'iMove', 'iTint', 'iForm']) { const a = this.geo.getAttribute(name) as THREE.InstancedBufferAttribute; a.clearUpdateRanges(); a.addUpdateRange(0, count * 4); a.needsUpdate = true; }
  }
}
