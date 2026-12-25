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
      const a = ((i + (hash(i, j) - 0.5) * 0.5) / TURN) * Math.PI * 2, r = IN + ((j + (hash(j + 90, i) - 0.5) * 0.5) / RINGS) * (OUT - IN);
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      row.push(new THREE.Vector3(x, height(x, z), z));
    }
    grid.push(row);
  }
  // 점마다 둘레 면을 모아 방향을 정해, 면과 면이 부드럽게 이어진다. 바위의 잔결은 재질이 점마다 새긴다.
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3(), sum = grid.map(row => row.map(() => new THREE.Vector3())), faces: [number, number][][] = [];
  for (let j = 0; j < RINGS; j++) for (let i = 0; i < TURN; i++) {
    const k = (i + 1) % TURN, a: [number, number] = [j, i], b: [number, number] = [j, k], d: [number, number] = [j + 1, i], e: [number, number] = [j + 1, k];
    for (const f of (i + j) % 2 ? [[a, b, d], [b, e, d]] : [[a, b, e], [a, e, d]]) {
      const [p, q, r] = f.map(([y, x]) => grid[y][x]);
      n.crossVectors(ab.subVectors(q, p), ac.subVectors(r, p));
      for (const [y, x] of f) sum[y][x].add(n);
      n.normalize();
      if (Math.max(p.y, q.y, r.y) < -1) continue; // 물속은 그리지 않는다
      // 맵 안 어디에서도 등만 보이는 면은 만들지 않는다.
      if (-n.dot(p) + 205 * Math.hypot(n.x, n.z) + 45 * Math.max(0, n.y) < 0) continue;
      (faces[Math.floor(i / (TURN / SECTORS))] ??= []).push(...f);
    }
  }
  const trees: THREE.Vector3[] = [];
  for (const list of faces) {
    const pos: number[] = [], nor: number[] = [], index: number[] = [], seen = new Map<number, number>();
    list.forEach(([j, i]) => {
      const id = j * TURN + i;
      if (!seen.has(id)) { seen.set(id, pos.length / 3); const p = grid[j][i]; pos.push(p.x, p.y, p.z); n.copy(sum[j][i]).normalize(); nor.push(n.x, n.y, n.z); }
      index.push(seen.get(id)!);
    });
    for (let f = 0; f < list.length; f += 3) {
      const [p, q, r] = [0, 1, 2].map(o => grid[list[f + o][0]][list[f + o][1]]), x = (p.x + q.x + r.x) / 3, y = (p.y + q.y + r.y) / 3, z = (p.z + q.z + r.z) / 3;
      n.crossVectors(ab.subVectors(q, p), ac.subVectors(r, p)).normalize();
      if (y < 2.2 || y > 32 || n.y < 0.62 || Math.hypot(x, z) > 335) continue;
      if (hash(z, x) < (woods(x, z) > 0.5 ? 0.34 : 0.035)) trees.push(new THREE.Vector3(x, y - 0.25, z));
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    // 숲이 우거진 정도는 나무를 심은 자리와 맞아야 하므로 여기서 정해 넘긴다.
    g.setAttribute('woods', new THREE.Float32BufferAttribute(Array.from({ length: pos.length / 3 }, (_, i) => woods(pos[i * 3], pos[i * 3 + 2])), 1));
    g.setIndex(index);
    group.add(new THREE.Mesh(g, mat));
  }
  group.add(forest(trees));
  return group;
}
/** 산기슭에 숲이 우거진 정도 0~1 */
const woods = (x: number, z: number): number => smooth(value(x * 0.05, z * 0.05) * 0.8 + value(x * 0.17 + 50, z * 0.17) * 0.3, 0.46, 0.62);

/** 점마다 높이와 비탈을 보고 바위, 풀밭, 눈을 나누고 갈라진 결을 새긴다. 멀거나 낮은 곳은 하늘빛 안개에 잠긴다. */
function rocky(): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial(), rgb = (c: THREE.Color) => `vec3(${[c.r, c.g, c.b].map(v => v.toFixed(4)).join(', ')})`;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, MOOD);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float woods; varying vec3 vSpot, vFace; varying float vWoods;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position; vFace = normal; vWoods = woods;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${MOOD_GLSL}\nvarying vec3 vSpot, vFace; varying float vWoods;`)
      .replace('#include <color_fragment>', `
        vec3 face = normalize(vFace);
        // 비탈을 따라 흘러내린 결과 가로지르는 지층. 옆면은 보는 쪽에 맞는 두 평면의 무늬를 섞는다.
        vec2 side = abs(face.xz) + 0.001; side /= side.x + side.y;
        vec4 big = texture2D(uNoise, vec2(vSpot.z, vSpot.y * 0.55) * 0.013) * side.x + texture2D(uNoise, vec2(vSpot.x, vSpot.y * 0.55) * 0.013 + 0.31) * side.y;
        vec4 fine = texture2D(uNoise, vec2(vSpot.z + vSpot.y * 0.3, vSpot.y * 0.42) * 0.052 + big.r * 0.06) * side.x + texture2D(uNoise, vec2(vSpot.x - vSpot.y * 0.3, vSpot.y * 0.42) * 0.052 + big.r * 0.06 + 0.57) * side.y;
        float bed = sin(vSpot.y * 0.85 + big.r * 9.0 + (vSpot.x + vSpot.z) * 0.03), cut = smoothstep(0.42, 0.68, fine.r), slope = face.y + (fine.r - 0.5) * 0.3 + (big.r - 0.5) * 0.16;
        vec3 stone = mix(${rgb(DARK)}, ${rgb(ROCK)}, clamp(0.25 + 0.55 * cut + 0.16 * bed + (big.r - 0.5) * 0.7, 0.0, 1.0));
        stone = mix(stone, ${rgb(HIGH)}, smoothstep(20.0, 56.0, vSpot.y) * 0.65);
        vec3 turf = mix(${rgb(GRASS)}, ${rgb(WOODS)}, clamp(vWoods + (big.r - 0.5) * 0.8, 0.0, 1.0)) * (0.82 + 0.36 * fine.r);
        turf = season(turf);
        float grassy = smoothstep(0.55, 0.74, slope) * (1.0 - smoothstep(24.0, 46.0, vSpot.y + big.r * 16.0)), snowy = smoothstep(46.0, 60.0, vSpot.y + big.r * 18.0 + face.y * 10.0) * smoothstep(0.4, 0.62, slope);
        vec3 land = mix(mix(stone, turf, grassy), ${rgb(SNOW)}, snowy);
        diffuseColor.rgb = mix(${rgb(SHORE)}, land, smoothstep(0.3, 2.4, vSpot.y + (fine.r - 0.5) * 1.6));
        // 골은 어둡고 등성이는 밝다.
        diffuseColor.rgb *= mix(1.0, 0.5 + 0.55 * smoothstep(0.3, 0.62, big.r) + 0.42 * smoothstep(0.34, 0.66, fine.r), 1.0 - 0.7 * max(grassy, snowy));
        float rough = (1.0 - grassy * 0.75) * (1.0 - snowy * 0.7);
        diffuseColor.rgb *= cloudShade(vSpot.xz * 0.6);`)
      .replace('#include <normal_fragment_maps>', `
        // 무늬의 높낮이로 면의 방향을 비틀어 바위가 울퉁불퉁해 보이게 한다.
        float bump = (fine.r * 2.4 + big.r * 5.0) * rough;
        vec3 px = dFdx(vSpot), py = dFdy(vSpot), rx = cross(py, face), ry = cross(face, px);
        float det = dot(px, rx);
        vec3 bent = normalize(abs(det) * face - sign(det) * (dFdx(bump) * rx + dFdy(bump) * ry) * 1.25);
        normal = normalize((viewMatrix * vec4(mix(bent, face, smoothstep(300.0, 460.0, vFogDepth) * 0.6), 0.0)).xyz);`)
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
