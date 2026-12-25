import * as THREE from 'three';
import { MOOD, MOOD_GLSL } from './mood';

// 풀과 꽃을 잎 한 장씩 그리는 도구. 낮은 풀(grass.ts)과 들꽃, 풀숲(flora.ts)이 함께 쓴다.
export const rnd = (n: number, salt: number) => { const v = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };

/** 잎을 한 장씩 그려 모으는 도구 */
export class Leaves {
  private pos: number[] = [];
  private col: number[] = [];
  /** 잎마다 시작하는 자리 */
  private marks: number[] = [];
  /** 뿌리에서 끝으로 갈수록 가늘어지며 휘는 잎 */
  blade(x: number, z: number, h: number, w: number, turn: number, bend: number, low: THREE.Color, high: THREE.Color, steps = 2, y0 = 0): this {
    this.marks.push(this.pos.length);
    const cx = Math.cos(turn), sz = Math.sin(turn), at = (t: number, side: number) => {
      const half = w * (1 - t ** 1.7) * side, out = bend * t * t;
      return [x + cx * half - sz * out, y0 + h * t * (1 - 0.18 * bend * t), z + sz * half + cx * out];
    };
    const put = (t: number, side: number) => { this.pos.push(...at(t, side)); const c = low.clone().lerp(high, t); this.col.push(c.r, c.g, c.b); };
    for (let i = 0; i < steps; i++) {
      const a = i / steps, b = (i + 1) / steps;
      put(a, -1); put(a, 1); put(b, 1);
      if (i < steps - 1) { put(a, -1); put(b, 1); put(b, -1); }
    }
    return this;
  }
  /** 꽃잎이나 꽃술처럼 납작한 조각 */
  petal(x: number, y: number, z: number, a: number, len: number, w: number, lift: number, low: THREE.Color, high: THREE.Color): this {
    this.marks.push(this.pos.length);
    const c = Math.cos(a), s = Math.sin(a), p = (out: number, side: number, up: number) => [x + c * out - s * side, y + up, z + s * out + c * side];
    const root = p(0, 0, 0), l = p(len * 0.62, -w, lift * 0.7), r = p(len * 0.62, w, lift * 0.7), tip = p(len, 0, lift);
    for (const [v, k] of [[root, low], [l, high], [r, high], [l, high], [tip, high], [r, high]] as [number[], THREE.Color][]) { this.pos.push(...v); this.col.push(k.r, k.g, k.b); }
    return this;
  }
  /** 줄기 끝의 부들처럼 곧게 선 납작한 조각 */
  quad(a: [number, number, number], b: [number, number, number], half: number, turn: number, tone: THREE.Color): this {
    this.marks.push(this.pos.length);
    const x = Math.cos(turn) * half, z = Math.sin(turn) * half, l0 = [a[0] - x, a[1], a[2] - z], r0 = [a[0] + x, a[1], a[2] + z], l1 = [b[0] - x, b[1], b[2] - z], r1 = [b[0] + x, b[1], b[2] + z];
    for (const v of [l0, r0, r1, l0, r1, l1]) { this.pos.push(...v); this.col.push(tone.r, tone.g, tone.b); }
    return this;
  }
  /** 한쪽이 갈라진 둥근 잎 */
  fan(x: number, y: number, z: number, r: number, turn: number, mid: THREE.Color, rim: THREE.Color): this {
    this.marks.push(this.pos.length);
    for (let i = 0; i < 9; i++) { const a = turn + 0.25 + (i / 9) * 5.8, b = turn + 0.25 + ((i + 1) / 9) * 5.8; this.pos.push(x, y, z, x + Math.cos(b) * r, y, z + Math.sin(b) * r, x + Math.cos(a) * r, y, z + Math.sin(a) * r); this.col.push(mid.r, mid.g, mid.b, rim.r, rim.g, rim.b, rim.r, rim.g, rim.b); }
    return this;
  }
  /** 멀리서 쓸, 잎이 절반인 모양을 userData.thin에 함께 담는다. */
  build(): THREE.BufferGeometry {
    const half = (from: number[]) => this.marks.flatMap((at, i) => (i % 4 < 2 ? from.slice(at, this.marks[i + 1] ?? from.length) : [])), full = this.shape(this.pos, this.col);
    full.userData.thin = this.shape(half(this.pos), half(this.col));
    return full;
  }
  private shape(pos: number[], col: number[]): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = pos.length, up = new Float32Array(n);
    for (let i = 1; i < n; i += 3) up[i] = 1; // 모두 위를 보게 해 땅과 같은 밝기로 만든다
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
    return g;
  }
}

export const grey = (v: number) => new THREE.Color().setRGB(v, v, v), hex = (c: string) => new THREE.Color(c);

/** 바람에 흔들리고, 멀어지면 땅으로 스며들 듯 작아지는 재질. stiff는 돌과 나무토막처럼 흔들리지 않는 것 */
export function windy(look: { value: THREE.Vector3 }, fade: number, reach: number, stiff = false, turf = false): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: stiff ? THREE.FrontSide : THREE.DoubleSide });
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, MOOD, { uLook: look, uFade: { value: new THREE.Vector2(fade, reach) } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${MOOD_GLSL}\nuniform vec3 uLook; uniform vec2 uFade; varying float vShade; varying vec3 vTurf;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 root = instanceMatrix[3].xyz;
        transformed *= 1.0 - smoothstep(uFade.x, uFade.y, distance(root.xz, uLook.xz));
        vShade = cloudShade(root.xz) * (1.0 - 0.18 * uWet);
        vColor.rgb = season(vColor.rgb) * momentLight(root.xz);
        ${turf ? '// 땅의 얼룩과 같은 빛깔로 자란다.\nvTurf = 1.0 + vec3(0.45, 0.28, 0.12) * (textureLod(uNoise, root.xz * 0.023, 0.0).r - 0.5);' : ''}
        ${stiff ? '' : `float gust = sin(uTime * 1.5 + root.x * 0.32 + root.z * 0.22) + 0.45 * sin(uTime * 3.7 + root.x * 1.1 - root.z * 0.9);
        gust = gust * (0.55 + uWind * 0.75) + uWind * 0.5;
        float reachUp = transformed.y * transformed.y;
        mat3 turn = mat3(instanceMatrix);
        transformed += transpose(turn) * vec3(1.0, 0.0, 0.45) * gust * reachUp * 0.42 / dot(turn[0], turn[0]);`}`);
    // 뒷면도 같은 밝기로 보이게 한다.
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShade; varying vec3 vTurf;').replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.rgb *= vShade${turf ? ' * vTurf' : ''};`);
    if (!stiff) shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  mat.customProgramCacheKey = () => (stiff ? 'stiff' : turf ? 'turf' : 'windy');
  return mat;
}

