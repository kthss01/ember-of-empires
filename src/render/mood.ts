import * as THREE from 'three';

// 하늘, 땅, 물, 풀이 함께 읽는 값. daylight.ts가 매 화면 한 번 채운다.
// uSky, uTop, uSunTint는 화면에 보이는 색(sRGB) 그대로다. 안개처럼 색 변환이 끝난 뒤에 섞는 데 쓴다.
export const MOOD = {
  uTime: { value: 0 },
  /** 구름과 물결이 흘러간 거리. 바람이 세면 빨리 는다. */
  uDrift: { value: 0 },
  uCloud: { value: 0.2 }, uRain: { value: 0 }, uMist: { value: 0 }, uWind: { value: 0.3 },
  /** 땅이 젖은 정도. 비가 그친 뒤 천천히 마른다. */
  uWet: { value: 0 },
  uNight: { value: 0 }, uWar: { value: 0 },
  /** 구름 그림자의 짙기 */
  uShade: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0.4, 0.6, 0.5) },
  uSunTint: { value: new THREE.Color('#fff0d2') }, uSky: { value: new THREE.Color('#d9e6ea') }, uTop: { value: new THREE.Color('#6fa8d6') },
  /** 계절에 물든 풀빛 rgb와 물든 정도 a */
  uSeason: { value: new THREE.Vector4(1, 1, 1, 0) },
  /** 시대가 바뀌는 순간의 빛: 색, 세기, 땅 위로 번지는 빛고리의 가운데와 반지름(m) */
  uMoment: { value: new THREE.Color('#ffd070') }, uGlow: { value: 0 }, uRing: { value: new THREE.Vector3(0, 0, 0) },
  uNoise: { value: null as THREE.Texture | null },
};

const SIZE = 256;
const hash = (x: number, z: number, s: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** 가장자리가 이어지는 구름 무늬. cells는 가장 큰 덩이의 수 */
function tile(cells: number, octaves: number, salt: number): Float32Array {
  const out = new Float32Array(SIZE * SIZE);
  for (let o = 0, amp = 0.5; o < octaves; o++, amp *= 0.5) {
    const n = cells << o, step = n / SIZE, grid = Float32Array.from({ length: n * n }, (_, i) => hash(i % n, (i / n) | 0, salt + o));
    for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
      const x = i * step, z = j * step, a = x | 0, b = z | 0, u = x - a, v = z - b, p = u * u * (3 - 2 * u), q = v * v * (3 - 2 * v), c = (a + 1) % n, d = (b + 1) % n;
      out[j * SIZE + i] += amp * ((grid[b * n + a] * (1 - p) + grid[b * n + c] * p) * (1 - q) + (grid[d * n + a] * (1 - p) + grid[d * n + c] * p) * q);
    }
  }
  let lo = Infinity, hi = -Infinity;
  for (const v of out) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  return out.map(v => (v - lo) / (hi - lo));
}
/** r 구름 무늬, g와 b 물결의 기울기, a 자갈처럼 나뉜 조각의 가운데까지의 거리 */
function noiseTexture(): THREE.DataTexture {
  const data = new Uint8Array(SIZE * SIZE * 4), cloud = tile(4, 6, 1), wave = tile(8, 4, 20), CELLS = 24, w = SIZE / CELLS;
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const k = j * SIZE + i, at = (x: number, z: number) => wave[((z + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)], ci = Math.floor(i / w), cj = Math.floor(j / w);
    let near = 9;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const x = ci + a, z = cj + b, hx = (x + CELLS) % CELLS, hz = (z + CELLS) % CELLS;
      near = Math.min(near, Math.hypot(x + 0.15 + hash(hx, hz, 50) * 0.7 - i / w, z + 0.15 + hash(hx, hz, 51) * 0.7 - j / w));
    }
    data[k * 4] = cloud[k] * 255;
    data[k * 4 + 1] = Math.min(255, Math.max(0, 128 + (at(i + 1, j) - at(i - 1, j)) * 900)); data[k * 4 + 2] = Math.min(255, Math.max(0, 128 + (at(i, j + 1) - at(i, j - 1)) * 900));
    data[k * 4 + 3] = Math.min(1, near) * 255;
  }
  const t = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
MOOD.uNoise.value = noiseTexture();

/** 초록빛만 골라 계절의 빛깔로 물들인다. 흙, 돌, 꽃, 이미 마른 풀은 그대로 둔다. */
export const SEASON_GLSL = /* glsl */`
  uniform vec4 uSeason;
  vec3 turnLeaf(vec3 c, vec4 to) { float g = max(c.g, 0.001); return mix(c, to.rgb * dot(c, vec3(0.3, 0.59, 0.11)), smoothstep(0.02, 0.28, (c.g - c.r) / g) * smoothstep(0.42, 0.68, (c.g - c.b) / g) * to.a); }`;
/** 셰이더에 붙이는 선언. 쓰는 재질은 uniforms에 MOOD를 함께 넣는다. */
export const MOOD_GLSL = /* glsl */`${SEASON_GLSL}
  uniform vec3 uMoment, uRing; uniform float uGlow;
  vec3 season(vec3 c) { return turnLeaf(c, uSeason); }
  // 시대가 바뀌는 순간 땅 위를 훑고 지나가는 빛고리. 지나간 자리에는 빛이 잠깐 남는다.
  vec3 momentLight(vec2 p) { if (uGlow <= 0.0) return vec3(1.0); float d = distance(p, uRing.xy) - uRing.z; return vec3(1.0) + uMoment * uGlow * (3.2 * exp(-d * d * 0.045) + 0.7 * smoothstep(0.0, -4.0, d) * smoothstep(-46.0, -4.0, d)); }
  uniform float uTime, uDrift, uCloud, uRain, uMist, uWind, uWet, uNight, uWar, uShade; uniform vec3 uSunDir, uSunTint, uSky, uTop; uniform sampler2D uNoise;
  // 들판을 지나가는 구름 그림자. 땅과 풀이 같은 식을 쓴다.
  float cloudShade(vec2 p) { vec2 q = p * 0.017 - vec2(uDrift, uDrift * 0.45) * 0.09; return 1.0 - uShade * smoothstep(0.1, 0.75, sin(q.x + 1.3 * sin(q.y * 0.8)) * sin(q.y * 1.2 + 1.6 * sin(q.x * 0.6 + 1.0))); }`;
/** 안개. 물가와 낮은 땅의 먼 곳에는 옅은 안개가 더 깔린다. 색 변환이 끝난 뒤라 하늘빛을 그대로 섞는다. */
export const LOW_FOG = (height: string) => /* glsl */`
  #ifdef USE_FOG
    float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
    fogFactor = max(fogFactor, uMist * 0.55 * smoothstep(45.0, 130.0, vFogDepth) * smoothstep(4.0, -0.5, ${height}));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
  #endif`;
