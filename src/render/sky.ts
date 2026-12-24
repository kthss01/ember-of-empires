import * as THREE from 'three';
import { MOOD, MOOD_GLSL } from './mood';

// 하늘. 카메라를 따라다니는 둥근 천장 하나에 하늘빛, 해와 달, 흐르는 구름을 그린다.
// 땅과 건물을 모두 그린 뒤 비어 있는 곳에만 그리므로 가려진 하늘에는 비용이 들지 않는다.
const FAR = /* glsl */`gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vDir, 1.0); gl_Position.z = gl_Position.w * 0.99999;`;

function dome(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: MOOD,
    vertexShader: `varying vec3 vDir; void main() { vDir = position; ${FAR} }`,
    fragmentShader: /* glsl */`${MOOD_GLSL} varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir), s = normalize(uSunDir);
        float up = max(d.y, 0.0), toSun = max(dot(d, s), 0.0), clear = 1.0 - uCloud * 0.75;
        vec3 col = mix(uSky, uTop, 1.0 - exp(-up * 4.2));
        // 해나 달의 둘레가 환하다. 해가 낮을수록 넓게 번진다.
        float low = smoothstep(0.55, 0.0, s.y);
        col += uSunTint * (pow(toSun, 5.0) * (0.08 + 0.3 * low) + pow(toSun, 60.0) * 0.28) * clear * (1.0 - uNight * 0.55);
        // 밤하늘을 가로지르는 별무리
        if (uNight > 0.05) { float band = 1.0 - abs(dot(d, normalize(vec3(0.5, 0.35, -0.79)))) * 3.2; if (band > 0.0) col += vec3(0.13, 0.15, 0.22) * band * uNight * clear * smoothstep(0.3, 0.8, texture2D(uNoise, d.xz * 0.9 + d.y).r) * smoothstep(0.05, 0.3, up); }
        float disc = uNight > 0.5 ? smoothstep(0.99925, 0.9994, toSun) : smoothstep(0.99895, 0.9993, toSun);
        vec3 face = uNight > 0.5 ? vec3(0.93, 0.95, 1.0) * (0.78 + 0.22 * smoothstep(0.35, 0.6, texture2D(uNoise, d.xy * 3.0).r)) : mix(uSunTint, vec3(1.0), 0.6);
        col = mix(col, face, disc * clear);
        // 구름: 위로 볼수록 가깝다. 같은 무늬를 해 쪽으로 한 번 더 읽어 밝은 가장자리와 어두운 배를 만든다.
        if (d.y > 0.015) {
          vec2 at = d.xz / (d.y + 0.16) * 0.105, flow = vec2(uDrift, uDrift * 0.45) * 0.0021;
          float big = texture2D(uNoise, at + flow).r, n = big * 0.66 + texture2D(uNoise, at * 3.7 + flow * 1.9 + 0.37).r * 0.34;
          float edge = mix(0.6, 0.16, uCloud), body = smoothstep(edge, edge + mix(0.13, 0.3, uCloud), n);
          float lit = clamp(0.62 + (n - texture2D(uNoise, at + flow + s.xz * 0.035).r) * 2.4 - body * 0.34 * (0.5 + uCloud * 0.6), 0.0, 1.0);
          vec3 bright = mix(uSky, vec3(1.0), 0.55 * (1.0 - uNight * 0.8)) + uSunTint * 0.16 * pow(toSun, 3.0), dark = mix(uSky, uTop, 0.55) * (0.86 - 0.26 * uRain);
          dark = mix(dark, vec3(0.33, 0.12, 0.1) * (1.0 - uNight * 0.5), uWar * 0.6); bright = mix(bright, vec3(0.93, 0.5, 0.33) * (1.0 - uNight * 0.45), uWar * 0.55);
          col = mix(col, mix(dark, bright, lit), body * smoothstep(0.015, 0.13, d.y) * 0.94);
        }
        // 공방전: 지평선에 불빛이 어린다.
        col += vec3(0.5, 0.16, 0.05) * uWar * exp(-up * 9.0) * (0.42 + 0.12 * sin(uTime * 1.7 + d.x * 4.0) * sin(uTime * 0.9 + d.z * 3.0));
        // 시대가 바뀌는 순간: 하늘을 타고 오르는 빛고리와 머리 위에서 퍼지는 빛줄기
        if (uGlow > 0.0) {
          float rise = uRing.z / 300.0, turn = atan(d.z, d.x), wave = d.y - rise + 0.012 * sin(turn * 7.0 + uTime) , veil = texture2D(uNoise, vec2(turn * 1.2732, uTime * 0.012)).r;
          float core = exp(-wave * wave * 2600.0), halo = exp(-wave * wave * 130.0), below = smoothstep(rise, 0.0, d.y);
          col = mix(col, uMoment, clamp(uGlow * (0.5 * halo + below * (0.1 + 0.3 * smoothstep(0.35, 0.75, veil))), 0.0, 0.8));
          col += mix(uMoment, vec3(1.0), 0.45) * uGlow * core * 0.55;
        }
        col = mix(col, uSky, max(smoothstep(0.03, 0.0, d.y), uMist * smoothstep(0.75, 0.05, d.y) * 0.9));
        // 넓은 하늘빛에 줄무늬가 지지 않게 아주 조금 흩뜨린다.
        gl_FragColor = vec4(col + (fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.55) - 0.5) / 200.0, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), mat);
  mesh.frustumCulled = false; mesh.renderOrder = 50;
  return mesh;
}

function stars(): THREE.Points {
  const at: number[] = [], look: number[] = [], rnd = (n: number) => { const v = Math.sin(n * 91.7 + 13.1) * 43758.5453; return v - Math.floor(v); };
  for (let i = 0; i < 900; i++) {
    const a = rnd(i) * Math.PI * 2, y = 0.03 + rnd(i + 5000) * 0.95, r = Math.sqrt(1 - y * y), big = rnd(i + 9000) ** 7;
    at.push(Math.cos(a) * r, y, Math.sin(a) * r); look.push(1.1 + big * 2.6, rnd(i + 700), 0.35 + big * 0.65 + rnd(i + 40) * 0.2);
  }
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setAttribute('look', new THREE.Float32BufferAttribute(look, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, toneMapped: false, uniforms: MOOD,
    vertexShader: `${MOOD_GLSL} attribute vec3 look; varying vec3 vDir; varying vec4 vColor;
      void main() { float c = cos(uTime * 0.002), s = sin(uTime * 0.002); vDir = vec3(position.x * c + position.z * s, position.y, position.z * c - position.x * s); ${FAR} gl_PointSize = look.x * 1.3;
        vColor = vec4(mix(vec3(1.0, 0.86, 0.72), vec3(0.8, 0.88, 1.0), look.y), look.z * (0.8 + 0.2 * sin(uTime * (1.5 + look.y * 3.0) + look.y * 40.0)) * uNight * (1.0 - smoothstep(0.3, 0.85, uCloud) * 0.92) * smoothstep(0.02, 0.2, position.y)); }`,
    fragmentShader: 'varying vec4 vColor; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vColor.rgb, vColor.a * smoothstep(0.5, 0.2, d)); }',
  });
  const mesh = new THREE.Points(geo, mat);
  mesh.frustumCulled = false; mesh.renderOrder = -1;
  return mesh;
}

/** 겹겹이 멀어지는 산의 그림자. 아주 멀어서 걸어도 다가오지 않는다. */
function ridges(): THREE.Mesh {
  const pos: number[] = [], info: number[] = [], index: number[] = [], N = 420, R = 520, dice = (n: number) => { const v = Math.sin(n * 127.1 + 9.7) * 43758.5453; return v - Math.floor(v); };
  // 한 바퀴를 돌아 이어지는 뾰족한 능선. 크고 작은 봉우리를 겹친다.
  const crest = (a: number, salt: number) => [9, 22, 53, 130].reduce((sum, n, o) => { const x = (a / (Math.PI * 2)) * n, i = Math.floor(x), u = x - i; return sum + (dice(i + salt + o * 200) * (1 - u) + dice(((i + 1) % n) + salt + o * 200) * u) * [0.55, 0.27, 0.13, 0.06][o]; }, 0);
  [[26, 86, 11], [20, 66, 1300], [12, 50, 2700]].forEach(([low, swing, salt], layer) => {
    const from = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, r = R - layer * 12;
      pos.push(Math.cos(a) * r, -4, Math.sin(a) * r, Math.cos(a) * r, low + swing * crest(a % (Math.PI * 2), salt), Math.sin(a) * r); info.push(0, layer, 1, layer);
      if (i < N) { const k = from + i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
  });
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('info', new THREE.Float32BufferAttribute(info, 2));
  geo.setIndex(index);
  const mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    side: THREE.DoubleSide, fog: false, toneMapped: false, uniforms: MOOD,
    vertexShader: 'attribute vec2 info; varying vec2 vInfo; void main() { vInfo = info; gl_Position = projectionMatrix * viewMatrix * vec4(position.x + cameraPosition.x, position.y, position.z + cameraPosition.z, 1.0); gl_Position.z = gl_Position.w * (0.99998 - info.y * 0.000002); }',
    // 산꼭대기는 하늘빛보다 짙고, 아래로 갈수록 안개에 잠긴다.
    fragmentShader: `${MOOD_GLSL} varying vec2 vInfo; void main() { vec3 far = mix(uSky, uTop * 0.8, 0.46 + vInfo.y * 0.1); gl_FragColor = vec4(mix(uSky, far, smoothstep(0.1, 0.95, vInfo.x) * (1.0 - uMist * 0.9) * (1.0 - uRain * 0.6)), 1.0); }`,
  }));
  mesh.frustumCulled = false; mesh.renderOrder = 40;
  return mesh;
}

export function sky(): THREE.Group {
  const group = new THREE.Group();
  group.add(dome(), stars(), ridges());
  return group;
}
