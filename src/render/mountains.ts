import * as THREE from 'three';
import { MOOD, MOOD_GLSL } from './mood';

// 바다 건너의 산맥. 지도 밖 배경이라 게임 규칙과는 상관없다.
const IN = 222, OUT = 452, TURN = 640, RINGS = 62, SECTORS = 10;
const smooth = THREE.MathUtils.smoothstep, lerp = THREE.MathUtils.lerp;

function hash(x: number, z: number): number {
  const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return v - Math.floor(v);
}
function value(x: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return lerp(lerp(hash(i, j), hash(i + 1, j), a), lerp(hash(i, j + 1), hash(i + 1, j + 1), a), b);
}
/** 날카로운 능선과 그 사이 골짜기. 0~1 */
function ridges(x: number, z: number): number {
  let sum = 0, amp = 0.5, f = 1, carry = 1;
  for (let o = 0; o < 6; o++) {
    const n = 1 - Math.abs(value(x * f + o * 17.3, z * f - o * 9.1) * 2 - 1), r = n * n;
    sum += r * amp * carry; carry = Math.min(1, r * 1.6); amp *= 0.5; f *= 2.07;
  }
  return sum;
}

/** 앞쪽의 낮은 섬과 뒤쪽의 높은 산맥 */
function height(x: number, z: number): number {
  const r = Math.hypot(x, z), cx = x / r, cz = z / r;
  const bend = (value(cx * 2.2 + 5, cz * 2.2 + 5) - 0.5) * 34;
  const near = Math.exp(-(((r - 288 - bend * 0.5) / 26) ** 2)) * smooth(value(cx * 3.1 + 20, cz * 3.1 + 20), 0.36, 0.62);
  const far = Math.exp(-(((r - 374 - bend) / 42) ** 2)) * (0.35 + 0.65 * smooth(value(cx * 2.6 + 40, cz * 2.6 + 40), 0.25, 0.75));
  return -5 + near * (9 + 42 * ridges(x * 0.017, z * 0.017)) + far * (16 + 118 * ridges(x * 0.0105 + 7, z * 0.0105 + 3));
}

const C = (hex: string) => new THREE.Color(hex);
const SHORE = C('#d9c79a'), GRASS = C('#86a35c'), WOODS = C('#567d4c'), ROCK = C('#a1937f'), DARK = C('#75695f'), HIGH = C('#b9b0a4'), SNOW = C('#fbf6ee');

export function mountains(): THREE.Group {
  const group = new THREE.Group(), mat = rocky();
  const grid: THREE.Vector3[][] = [];
  for (let j = 0; j <= RINGS; j++) {
    const row: THREE.Vector3[] = [];
    for (let i = 0; i < TURN; i++) {
      // 격자가 눈에 띄지 않게 점을 조금씩 흩뜨린다.
      const a = ((i + (hash(i, j) - 0.5) * 0.7) / TURN) * Math.PI * 2, r = IN + ((j + (hash(j + 90, i) - 0.5) * 0.7) / RINGS) * (OUT - IN);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      row.push(new THREE.Vector3(x, height(x, z), z));
    }
    grid.push(row);
  }
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
  const trees: THREE.Vector3[] = [];
  for (let s = 0; s < SECTORS; s++) {
    const pos: number[] = [], col: number[] = [], from = (TURN / SECTORS) * s;
    const face = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3) => {
      const top = Math.max(p.y, q.y, r.y);
      if (top < -1) return; // 물속은 그리지 않는다
      n.crossVectors(ab.subVectors(q, p), ac.subVectors(r, p)).normalize();
      // 맵 안 어디에서도 등만 보이는 면은 만들지 않는다.
      if (-n.dot(p) + 205 * Math.hypot(n.x, n.z) + 45 * Math.max(0, n.y) < 0) return;
      const x = (p.x + q.x + r.x) / 3, y = (p.y + q.y + r.y) / 3, z = (p.z + q.z + r.z) / 3, flat = Math.abs(n.y);
      const patch = value(x * 0.07, z * 0.07), wear = value(x * 0.21 + 50, z * 0.21);
      // 바위 결: 높이를 따라 비스듬한 지층이 보인다
      const layer = Math.sin(y * 0.95 + x * 0.05 + patch * 5);
      c.copy(ROCK).lerp(DARK, 0.42 + 0.3 * layer).lerp(HIGH, smooth(y, 22, 55) * 0.7);
      const green = smooth(flat, 0.56, 0.76) * (1 - smooth(y + wear * 14, 26, 46));
      c.lerp(patch + wear * 0.3 > 0.55 ? WOODS : GRASS, green * 0.95);
      c.lerp(SNOW, smooth(y + wear * 16 + flat * 14, 50, 62) * smooth(flat, 0.3, 0.52));
      c.lerp(SHORE, 1 - smooth(y, 0.2, 2.2));
      c.offsetHSL(0, 0, (hash(x, z) - 0.5) * 0.022);
      for (const v of [p, q, r]) { pos.push(v.x, v.y, v.z); col.push(c.r, c.g, c.b); }
      if (green > 0.5 && y > 2.2 && y < 32 && Math.hypot(x, z) < 330) {
        const many = patch + wear * 0.3 > 0.55 ? 0.24 : 0.03;
        if (hash(z, x) < many) trees.push(new THREE.Vector3(x, y - 0.25, z));
      }
    };
    for (let j = 0; j < RINGS; j++) for (let i = from; i < from + TURN / SECTORS; i++) {
      const k = (i + 1) % TURN, a = grid[j][i], b = grid[j][k], d = grid[j + 1][i], e = grid[j + 1][k];
      if ((i + j) % 2) { face(a, b, d); face(b, e, d); } else { face(a, b, e); face(a, e, d); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    group.add(new THREE.Mesh(g, mat));
  }
  group.add(forest(trees));
  return group;
}

/** 가까운 면에는 바위 결과 골의 그늘을 새기고, 멀거나 낮은 곳은 하늘빛 안개에 잠기게 한다. */
function rocky(): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, MOOD);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${MOOD_GLSL}\nvarying vec3 vSpot;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec4 vein = texture2D(uNoise, vec2((vSpot.x - vSpot.z) * 0.011, vSpot.y * 0.021)), crack = texture2D(uNoise, vec2((vSpot.x + vSpot.z) * 0.034, vSpot.y * 0.05) + vein.r * 0.1);
        diffuseColor.rgb *= (0.62 + 0.76 * vein.r) * (1.0 - 0.34 * smoothstep(0.55, 0.8, crack.a) * smoothstep(0.35, 0.65, crack.r));
        diffuseColor.rgb *= cloudShade(vSpot.xz * 0.6);`)
      .replace('#include <fog_fragment>', `
        #ifdef USE_FOG
          float fogFactor = smoothstep(fogNear, fogFar, vFogDepth) * 0.86, low = smoothstep(30.0, 0.0, vSpot.y);
          // 산허리는 푸르게 멀어지고, 물가에는 안개가 띠처럼 깔린다.
          gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(uSky, uTop, 0.42), smoothstep(120.0, 480.0, vFogDepth) * 0.34);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, clamp(max(fogFactor, low * (0.3 + 0.55 * uMist + 0.2 * uRain) * smoothstep(60.0, 260.0, vFogDepth)), 0.0, 1.0));
        #endif`);
  };
  return mat;
}

/** 산기슭의 숲. 멀리 있으므로 나무 하나를 아주 단순하게 그린다. */
function forest(at: THREE.Vector3[]): THREE.InstancedMesh {
  const cone = (r: number, h: number, y: number) => new THREE.ConeGeometry(r, h, 5, 1, true).translate(0, y + h / 2, 0).toNonIndexed();
  const parts = [cone(1.05, 2.2, 0.3), cone(0.72, 1.9, 1.55)], pos: number[] = [];
  for (const g of parts) pos.push(...(g.getAttribute('position').array as Float32Array));
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ flatShading: true }), at.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(), c = new THREE.Color();
  at.forEach((p, i) => {
    const k = hash(i, 7), size = 0.8 + k * 0.75;
    mesh.setMatrixAt(i, m.compose(p, q.setFromAxisAngle(up, k * 6.28), s.set(size, size * (0.9 + hash(i, 3) * 0.5), size)));
    mesh.setColorAt(i, c.set(['#4a7348', '#5a834d', '#6b9152', '#3f6844'][i % 4]).offsetHSL(0, 0, (k - 0.5) * 0.05));
  });
  return mesh;
}
