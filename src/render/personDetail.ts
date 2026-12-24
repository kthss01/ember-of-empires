import * as THREE from 'three';
import { Kit, type P2, type P3 } from './kit';

// 가까이서 보이는 세밀한 사람. 이 게임을 위해 새로 디자인했다.
// 흰색(TINT)으로 칠한 곳에는 진영 색, 피부색, 머리색이 입혀진다.
const TINT = '#ffffff', LEATHER = '#6b4731', LEATHER2 = '#8c6242', LINEN = '#eee2c8', STEEL = '#98a1a7', STEEL2 = '#737c83', GOLD = '#e3ae48', WOOD = '#7d5939', RED = '#c9523a';

const make = (f: (k: Kit) => void) => () => { const k = new Kit(true); f(k); return k.build().solid; };
const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, seg = 12) => new THREE.SphereGeometry(r, seg, Math.max(6, Math.round(seg * 0.7))).scale(sx, sy, sz).translate(x, y, z);
const tube = (r0: number, r1: number, y0: number, y1: number, seg = 12) => new THREE.CylinderGeometry(r1, r0, y1 - y0, seg).translate(0, (y0 + y1) / 2, 0);
/** 아래에서 위로 적은 단면을 돌린다. 이음매는 등 쪽에 둔다. */
const lathe = (points: P2[], seg = 20, z = 1) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), seg).rotateY(Math.PI).scale(1, 1, z);
const ring = (r: number, t: number, y: number, z = 1, seg = 20) => new THREE.TorusGeometry(r, t, 6, seg).rotateX(Math.PI / 2).scale(1, 1, z).translate(0, y, 0);
const curve = (pts: P3[], r: number, seg = 10) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => new THREE.Vector3(...p))), seg, r, 6);

/** 아래로 갈수록 깊어지는 옷 주름 */
function folds(g: THREE.BufferGeometry, top: number, depth: number, n: number): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const k = Math.max(0, top - p.getY(i));
    if (!k) continue;
    const a = Math.atan2(p.getX(i), p.getZ(i)), m = 1 + k * depth * (Math.sin(a * n) + 0.4 * Math.sin(a * n * 2 + 1));
    p.setX(i, p.getX(i) * m); p.setZ(i, p.getZ(i) * m);
  }
  g.computeVertexNormals();
  return g;
}

/** 이마는 둥글고 턱으로 갈수록 좁아지는 머리 */
function skull(w = 28, h = 22): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.165, w, h).rotateY(Math.PI), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const t = Math.max(0, -y / 0.165);
    x *= 0.95 * (1 - 0.2 * t ** 2);
    z = z > 0 ? z * (0.98 - 0.06 * t) + 0.02 * t : z * (1.06 - 0.22 * t);
    y *= y < 0 ? 1.15 : 1.1;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g.translate(0, 1.7, 0);
}

/** 턱선을 덮는 수염. 귀밑에서 입 아래로 이어진다. */
function beard(): THREE.BufferGeometry {
  const g = skull(40, 32), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) - 1.7, z = p.getZ(i), a = Math.abs(Math.atan2(x, z));
    const edge = -0.1 + 0.1 * THREE.MathUtils.smoothstep(a, 0.25, 1.25);
    const on = a > 1.75 ? 0 : THREE.MathUtils.smoothstep(edge - y, -0.008, 0.02);
    const m = 0.95 + on * (0.125 + 0.012 * Math.sin(a * 16));
    p.setXYZ(i, x * m, 1.7 + y * m, z * m);
  }
  g.computeVertexNormals();
  return g;
}

/** 두피에 붙는 머리카락 덩어리. front는 이마 선의 높이 */
function scalp(k: Kit, front: number, back: number): void {
  const g = new THREE.SphereGeometry(0.18, 20, 14).rotateY(Math.PI), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), a = Math.atan2(x, z), f = (Math.cos(a) + 1) / 2;
    const low = back + (front - back) * Math.min(1, f * 1.35), y = Math.max(p.getY(i) * 1.13, low);
    const wave = 1 + 0.02 * Math.sin(a * 13);
    p.setXYZ(i, x * 0.97 * wave, y, (z > 0 ? z * 0.98 : z * 1.1) * wave);
  }
  g.computeVertexNormals();
  k.add(g.translate(0, 1.71, -0.004), TINT);
}

/** 허리에서 무릎 위까지 반 바퀴 자락. hem이면 밑단에 덧댄 밝은 천만 만든다. */
function skirt(k: Kit, turn: number, hem = false): void {
  const half = (pts: P2[]) => folds(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 20, turn - 1.72, 3.44).scale(1, 1, 0.68), 0.96, 0.24, 9);
  if (hem) k.add(half([[0.331, 0.594], [0.336, 0.6], [0.327, 0.65], [0.322, 0.651]]), LINEN);
  else k.add(half([[0.325, 0.605], [0.315, 0.66], [0.285, 0.76], [0.245, 0.87], [0.207, 0.97], [0.2, 1.0]]), TINT);
}

export const DETAIL: Record<string, () => THREE.BufferGeometry> = {
  // ---------- 몸 ----------
  /** 주름진 웃옷. 진영 색 */
  dTorso: make(k => {
    k.add(lathe([[0.215, 0.93], [0.203, 0.98], [0.2, 1.02], [0.222, 1.1], [0.248, 1.2], [0.258, 1.29], [0.245, 1.37], [0.2, 1.435], [0.12, 1.475], [0.09, 1.49]], 30, 0.68), TINT);
    for (const q of [-1, 1]) k.add(ball(0.095, q * 0.225, 1.385, 0, 1, 0.92, 0.95), TINT);
  }),
  /** 치마 앞자락과 뒷자락. 걸을 때 다리를 따라 따로 움직인다. 진영 색 */
  dSkirtF: make(k => skirt(k, 0)),
  dSkirtB: make(k => skirt(k, Math.PI)),
  dHemF: make(k => skirt(k, 0, true)),
  dHemB: make(k => skirt(k, Math.PI, true)),
  /** 깃, 여밈, 허리띠, 자수 단 */
  dTrim: make(k => {
    k.add(ring(0.103, 0.022, 1.478, 0.82), LINEN);
    k.add(curve([[0.085, 1.478, 0.075], [0.05, 1.41, 0.152], [0.01, 1.3, 0.184], [-0.025, 1.16, 0.172], [-0.045, 1.02, 0.146]], 0.014, 16), LINEN);
    k.add(lathe([[0.212, 0.955], [0.218, 0.96], [0.215, 1.02], [0.206, 1.025]], 26, 0.7), LEATHER);
    k.add(ring(0.216, 0.006, 0.964, 0.7, 26), LEATHER2).add(ring(0.213, 0.006, 1.016, 0.7, 26), LEATHER2);
    k.add(new THREE.TorusGeometry(0.03, 0.008, 6, 4).rotateZ(Math.PI / 4).translate(0.02, 0.99, 0.158), GOLD).box(0.05, 0.012, 0.012, GOLD, 0.02, 0.984, 0.16);
    k.add(curve([[0.05, 0.99, 0.15], [0.1, 0.92, 0.165], [0.105, 0.82, 0.19]], 0.014), LEATHER);
    k.add(ball(0.055, -0.15, 0.91, 0.125, 1, 1.05, 0.6, 10), LEATHER2).box(0.09, 0.035, 0.03, LEATHER, -0.15, 0.935, 0.135, -0.5).add(ball(0.01, -0.15, 0.925, 0.166, 1, 1, 1, 6), GOLD);
    for (let i = 0; i < 3; i++) k.add(ball(0.011, 0.018 - i * 0.022, 1.32 - i * 0.075, 0.18 - (i ? 0 : 0.006), 1, 1, 0.6, 7), GOLD);
  }),

  // ---------- 머리 ----------
  /** 얼굴, 코, 귀, 목. 피부색 */
  dHead: make(k => {
    k.add(tube(0.075, 0.062, 1.43, 1.58, 12), TINT).add(skull(), TINT);
    // 코: 콧대는 낮게 묻고 코끝만 둥글게
    k.add(ball(0.0175, 0, 1.671, 0.165, 1.05, 0.82, 0.85, 12), TINT).add(ball(0.017, 0, 1.695, 0.152, 0.7, 1.9, 0.75, 12), TINT);
    for (const q of [-1, 1]) {
      k.add(ball(0.0105, q * 0.0155, 1.668, 0.159, 1, 0.8, 0.9, 8), '#f7e6df');
      k.add(ball(0.034, q * 0.158, 1.695, -0.008, 0.38, 1.05, 0.72, 9), TINT).add(ball(0.019, q * 0.167, 1.695, -0.003, 0.35, 1, 0.7, 7), '#e2b9ad');
      // 윗눈꺼풀과 속눈썹 선
      k.add(new THREE.SphereGeometry(0.032, 14, 6, 0, Math.PI * 2, 0, Math.PI * 0.3).scale(1.12, 0.98, 0.6).translate(q * 0.06, 1.706, 0.138), '#efd2c6');
      k.add(curve([[q * 0.031, 1.713, 0.155], [q * 0.047, 1.7245, 0.1565], [q * 0.066, 1.7255, 0.153], [q * 0.085, 1.717, 0.142], [q * 0.094, 1.714, 0.134]], 0.0032, 10), '#4a302a');
    }
    // 입: 끝이 살짝 올라간 윗입술과 도톰한 아랫입술
    k.add(curve([[-0.033, 1.632, 0.15], [-0.015, 1.627, 0.1535], [0, 1.6255, 0.1545], [0.015, 1.627, 0.1535], [0.033, 1.632, 0.15]], 0.0046, 10), '#c98078').add(ball(0.0145, 0, 1.617, 0.1465, 1.45, 0.5, 0.6, 10), '#e5a197');
  }),
  /** 눈동자. 깜박일 때는 그리지 않는다 */
  dEyes: make(k => {
    for (const q of [-1, 1]) {
      k.add(ball(0.0305, q * 0.06, 1.704, 0.139, 1.06, 0.76, 0.58, 14), '#fbf8f1').add(ball(0.0185, q * 0.06, 1.7045, 0.149, 0.95, 1.05, 0.5, 14), '#6b4530').add(ball(0.0108, q * 0.06, 1.7045, 0.1542, 1, 1.05, 0.45, 10), '#1c1512');
      k.add(ball(0.0045, q * 0.06 + 0.006, 1.7115, 0.158, 1, 1, 0.5, 6), '#ffffff');
    }
  }),
  dBrows: make(k => { for (const q of [-1, 1]) k.add(curve([[q * 0.032, 1.751, 0.15], [q * 0.06, 1.7585, 0.1435], [q * 0.093, 1.748, 0.124]], 0.0058, 8), TINT); }),
  hair0: make(k => { // 짧은 머리
    scalp(k, 0.062, -0.075);
    for (let i = 0; i < 6; i++) k.add(ball(0.045, -0.095 + i * 0.038, 1.8 + Math.sin(i * 1.4) * 0.008, 0.112 - Math.abs(i - 2.5) * 0.012, 0.75, 0.6, 0.9, 8), TINT);
  }),
  hair1: make(k => { // 올려 묶은 머리
    scalp(k, 0.07, -0.07);
    k.add(ball(0.072, 0, 1.915, -0.05, 1, 0.85, 1, 12), TINT).add(ring(0.047, 0.012, 0).translate(0, 1.875, -0.045), RED).add(new THREE.CylinderGeometry(0.006, 0.006, 0.23, 5).rotateZ(1.35).translate(0, 1.92, -0.05), GOLD);
    for (const q of [-1, 1]) k.add(curve([[q * 0.135, 1.77, 0.08], [q * 0.16, 1.7, 0.062], [q * 0.15, 1.63, 0.06]], 0.0095, 8), TINT).add(ball(0.0095, q * 0.15, 1.628, 0.06, 1, 1.6, 1, 8), TINT);
  }),
  hair2: make(k => { // 땋아 내린 머리
    scalp(k, 0.066, -0.11);
    for (let i = 0; i < 7; i++) k.add(ball(0.043 - i * 0.0025, Math.sin(i * 2.6) * 0.012 + 0.012 * i, 1.6 - i * 0.055, -0.165 - Math.sin(i * 0.5) * 0.025, 1, 0.85, 0.8, 8), TINT);
    k.add(ring(0.026, 0.01, 0).translate(0.075, 1.25, -0.172), RED).add(ball(0.028, 0.08, 1.215, -0.17, 0.8, 1.4, 0.8, 7), TINT);
    k.add(ball(0.06, 0.06, 1.8, 0.095, 1.1, 0.55, 0.8, 9), TINT).add(ball(0.06, -0.055, 1.805, 0.095, 1.1, 0.5, 0.8, 9), TINT);
  }),
  hair3: make(k => { // 짧은 머리와 수염
    scalp(k, 0.074, -0.06);
    k.add(beard(), TINT);
    for (const q of [-1, 1]) k.add(curve([[q * 0.002, 1.642, 0.16], [q * 0.022, 1.641, 0.159], [q * 0.043, 1.632, 0.151]], 0.0068, 6), TINT);
  }),
  hair4: make(k => { // 어깨에 닿는 머리
    scalp(k, 0.062, -0.12);
    for (let i = 0; i < 15; i++) { const a = Math.PI * (0.6 + (i / 14) * 0.8), x = Math.sin(a) * 0.162, z = Math.cos(a) * 0.168, d = (i * 5) % 3; k.add(curve([[x, 1.7, z], [x * (1.08 + d * 0.02), 1.57, z * 1.08], [x * (0.98 + d * 0.05), 1.46 - d * 0.018, z * (1.06 + d * 0.05)]], 0.029, 5), TINT); }
    k.add(ball(0.07, -0.05, 1.803, 0.09, 1.3, 0.5, 0.8, 9), TINT);
  }),

  // ---------- 팔다리. 원점은 관절 ----------
  dUpperArm: make(k => {
    k.add(lathe([[0.066, -0.26], [0.082, -0.25], [0.088, -0.2], [0.076, -0.12], [0.08, -0.02], [0.074, 0.05], [0.03, 0.085]], 14), LINEN);
    k.add(ring(0.079, 0.009, -0.225, 1, 14), LEATHER2);
  }),
  /** 아래팔과 손가락. 피부색 */
  dForearm: make(k => {
    k.add(lathe([[0.034, -0.24], [0.04, -0.18], [0.052, -0.08], [0.052, 0], [0.03, 0.04]], 12), TINT).add(ball(0.043, 0, -0.283, 0.004, 0.72, 1.05, 0.95, 10), TINT);
    for (let i = 0; i < 4; i++) k.add(curve([[0, -0.305, -0.03 + i * 0.021], [0.028, -0.332, -0.03 + i * 0.021], [0.036, -0.31, -0.03 + i * 0.021]], 0.0105, 5), TINT);
    k.add(curve([[0, -0.262, 0.036], [0.026, -0.278, 0.052], [0.043, -0.297, 0.038]], 0.0115, 5), TINT);
  }),
  dBracer: make(k => {
    k.add(lathe([[0.046, -0.215], [0.05, -0.21], [0.061, -0.09], [0.056, -0.085]], 12), LEATHER);
    k.add(ring(0.05, 0.006, -0.2, 1, 12), LEATHER2).add(ring(0.059, 0.006, -0.1, 1, 12), LEATHER2);
    for (let i = 0; i < 3; i++) k.box(0.006, 0.01, 0.05, LINEN, 0.055 - i * 0.003, -0.125 - i * 0.032, 0);
  }),
  dThigh: make(k => { k.add(lathe([[0.066, -0.45], [0.079, -0.4], [0.086, -0.28], [0.104, -0.1], [0.106, 0], [0.06, 0.07]], 14), '#74604d'); }),
  /** 정강이와 장화 */
  dShin: make(k => {
    k.add(lathe([[0.05, -0.4], [0.055, -0.32], [0.072, -0.18], [0.07, -0.08], [0.075, 0.0], [0.05, 0.04]], 14), LEATHER);
    k.add(lathe([[0.078, -0.09], [0.087, -0.085], [0.088, -0.035], [0.076, -0.03]], 14), LINEN);
    for (const y of [-0.17, -0.27]) k.add(ring(y > -0.2 ? 0.073 : 0.064, 0.008, y, 1, 14), LEATHER2).add(ball(0.013, 0, y, y > -0.2 ? 0.079 : 0.07, 1, 1, 0.6, 6), GOLD);
    k.add(ball(0.066, 0, -0.415, 0.005, 0.9, 0.95, 1.05, 12), LEATHER).add(ball(0.07, 0, -0.44, 0.085, 0.86, 0.62, 1.35, 12), LEATHER);
    k.add(new THREE.CapsuleGeometry(0.057, 0.13, 3, 10).rotateX(Math.PI / 2).scale(1.08, 0.32, 1).translate(0, -0.482, 0.05), '#3d2a20');
  }),

  // ---------- 진영 복식 ----------
  /** 너울: 산호색 어깨띠와 조개 목걸이 */
  gear_neoul: make(k => {
    k.add(new THREE.TorusGeometry(0.262, 0.032, 6, 28).scale(1, 1.12, 1).rotateX(Math.PI / 2).scale(1, 0.55, 0.72).rotateZ(0.72).translate(0, 1.215, 0.004), '#e07a55');
    k.add(curve([[-0.09, 1.475, 0.075], [-0.055, 1.395, 0.17], [0, 1.352, 0.196], [0.055, 1.395, 0.17], [0.09, 1.475, 0.075]], 0.006, 16), '#f1e4c4');
    for (let i = -2; i <= 2; i++) k.add(ball(0.019, i * 0.032, 1.347 + Math.abs(i) * 0.016, 0.198 - Math.abs(i) * 0.008, 1, 1.15, 0.5, 7), i ? '#fbf3e0' : '#8fd3d1');
    k.add(curve([[0.19, 0.98, 0.08], [0.235, 0.88, 0.09], [0.245, 0.76, 0.11]], 0.022, 6), '#e07a55');
  }),
  /** 모루: 엇갈린 가죽끈과 구리 어깨판 */
  gear_moru: make(k => {
    for (const q of [-1, 1]) k.add(curve([[q * 0.16, 1.445, 0.03], [q * 0.1, 1.33, 0.172], [0, 1.2, 0.187], [q * -0.13, 1.05, 0.13]], 0.017, 12), LEATHER);
    k.add(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 14).rotateX(Math.PI / 2).translate(0, 1.205, 0.196), '#c9793c').add(new THREE.ConeGeometry(0.022, 0.05, 6).translate(0, 1.21, 0.212), '#ffb35a');
    for (let i = 0; i < 3; i++) k.add(new THREE.SphereGeometry(0.118 - i * 0.008, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.46).scale(1, 0.72, 1).rotateZ(-0.35 - i * 0.16).translate(0.245 + i * 0.022, 1.392 - i * 0.042, 0), i % 2 ? '#a95f2e' : '#cc8045');
  }),
  /** 이랑: 세모 무늬 어깨덮개와 술 */
  gear_irang: make(k => {
    k.add(lathe([[0.325, 1.215], [0.332, 1.225], [0.315, 1.33], [0.25, 1.425], [0.125, 1.485]], 24, 0.74), '#efdcae').add(ring(0.329, 0.011, 1.235, 0.74, 24), '#b64a31').add(ring(0.312, 0.009, 1.33, 0.74, 24), '#4f7d4b');
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2, x = Math.sin(a), z = Math.cos(a) * 0.74;
      k.add(new THREE.ConeGeometry(0.03, 0.055, 3).scale(1, 1, 0.3).rotateY(a).translate(x * 0.331, 1.284, z * 0.331), i % 2 ? '#b64a31' : '#4f7d4b').add(new THREE.CylinderGeometry(0.008, 0.004, 0.06, 4).translate(x * 0.33, 1.19, z * 0.33), '#d9b765');
    }
  }),
  /** 서리: 두툼한 털깃과 은빛 걸쇠 */
  gear_seori: make(k => {
    for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; k.add(ball(0.058, Math.sin(a) * 0.185, 1.44 - Math.cos(a) * 0.02 + (i % 2) * 0.014, Math.cos(a) * 0.135, 1, 0.9 + (i % 3) * 0.12, 1, 7), ['#e9edf2', '#d3dae2', '#f6f8fa'][i % 3]); }
    k.add(new THREE.OctahedronGeometry(0.034).scale(1, 1.2, 0.5).translate(0, 1.395, 0.193), '#8cc0d6').add(new THREE.TorusGeometry(0.042, 0.007, 6, 12).translate(0, 1.395, 0.188), '#dfe6ec');
  }),

  // ---------- 직업 복장 ----------
  job_gatherer: make(k => {
    k.add(lathe([[0.4, 1.795], [0.405, 1.803], [0.3, 1.815], [0.197, 1.835], [0.185, 1.9], [0.15, 1.955], [0.05, 1.975], [0, 1.975]], 26), '#dcb866');
    for (const r of [0.245, 0.29, 0.335, 0.38]) k.add(ring(r, 0.0055, 1.826 - (r - 0.245) * 0.12, 1, 26), '#b8923f');
    k.add(lathe([[0.2, 1.835], [0.203, 1.84], [0.194, 1.88], [0.186, 1.88]], 24), '#a34d35').add(curve([[0.18, 1.86, 0.06], [0.23, 1.93, 0.04], [0.25, 2.02, -0.02]], 0.008, 6), '#6da24e');
    // 엮어 만든 등바구니
    k.at(0, 0, -0.285, 0, () => {
      k.add(tube(0.12, 0.165, 0.98, 1.36, 14), '#b3854a');
      for (let i = 0; i < 6; i++) k.add(ring(0.128 + i * 0.0075, 0.0085, 1.0 + i * 0.066, 1, 14), i % 2 ? '#8b6335' : '#d0a263');
      k.add(ring(0.168, 0.014, 1.365, 1, 14), '#8b6335');
      for (let i = 0; i < 6; i++) k.add(ball(0.045, Math.sin(i * 1.05) * 0.085, 1.375 + (i % 2) * 0.02, Math.cos(i * 1.05) * 0.085, 1, 0.8, 1, 7), ['#6da24e', '#d5476a', '#a87443'][i % 3]);
    });
    for (const q of [-1, 1]) k.add(curve([[q * 0.13, 1.33, -0.19], [q * 0.165, 1.455, -0.03], [q * 0.165, 1.34, 0.155], [q * 0.19, 1.12, 0.09]], 0.014, 12), LEATHER);
  }),
  job_builder: make(k => {
    k.add(new THREE.SphereGeometry(0.193, 18, 9, 0, Math.PI * 2, 0, Math.PI * 0.42).scale(1, 1.08, 1.05).translate(0, 1.735, -0.006), LINEN);
    k.add(ring(0.187, 0.018, 1.79, 1.04, 22), '#d8c7a3').add(ring(0.189, 0.014, 1.768, 1.04, 22), LINEN);
    k.add(curve([[0.04, 1.78, -0.19], [0.09, 1.7, -0.23], [0.07, 1.6, -0.215]], 0.02, 6), LINEN).add(curve([[0.0, 1.78, -0.19], [-0.03, 1.69, -0.24], [-0.02, 1.62, -0.22]], 0.017, 6), '#d8c7a3');
    k.add(new THREE.CylinderGeometry(0.262, 0.226, 0.32, 12, 2, true, -0.5, 1.0).scale(1, 1, 0.72).translate(0, 1.17, 0.012), '#9a6a42');
    for (const q of [-1, 1]) k.add(curve([[q * 0.12, 1.32, 0.165], [q * 0.12, 1.45, 0.09], [q * 0.08, 1.46, -0.06]], 0.011, 8), LEATHER);
    k.add(curve([[0.21, 0.98, 0.06], [0.265, 0.88, 0.05], [0.225, 0.82, 0.02], [0.2, 0.92, 0.0]], 0.01, 12), '#d9c08a'); // 줄
  }),
  lap_builder: make(k => {
    k.add(new THREE.CylinderGeometry(0.236, 0.33, 0.36, 12, 3, true, -0.72, 1.44).scale(1, 1, 0.72).translate(0, 0.8, 0.014), '#9a6a42');
    k.box(0.12, 0.09, 0.02, '#7c5233', -0.03, 0.76, 0.232).box(0.014, 0.13, 0.014, '#d8c08a', -0.055, 0.79, 0.246).box(0.014, 0.11, 0.014, STEEL, -0.02, 0.79, 0.246);
  }),
  job_crafter: make(k => {
    k.add(lathe([[0.19, 1.79], [0.196, 1.8], [0.2, 1.86], [0.17, 1.93], [0.06, 1.955], [0, 1.955]], 20), '#7b5a88').add(ring(0.195, 0.012, 1.8, 1, 20), GOLD);
    for (const q of [-1, 1]) k.add(new THREE.TorusGeometry(0.034, 0.009, 6, 12).translate(q * 0.045, 1.83, 0.185), GOLD);
  }),
  lap_crafter: make(k => { k.add(new THREE.CylinderGeometry(0.236, 0.33, 0.36, 12, 3, true, -0.72, 1.44).scale(1, 1, 0.72).translate(0, 0.8, 0.014), '#5f4b66'); }),
  job_soldier: make(k => {
    // 투구: 능선, 볼가리개, 술
    k.add(new THREE.SphereGeometry(0.202, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.47).scale(1, 1.12, 1.06).translate(0, 1.745, -0.004), STEEL);
    k.add(ring(0.204, 0.015, 1.768, 1.06, 24), GOLD).add(curve([[0, 1.79, 0.215], [0, 1.93, 0.14], [0, 1.976, 0], [0, 1.92, -0.15], [0, 1.78, -0.215]], 0.014, 14), GOLD);
    for (const q of [-1, 1]) { k.add(ball(0.06, q * 0.168, 1.665, 0.035, 0.3, 1.35, 0.95, 9), STEEL2); k.add(ball(0.012, q * 0.188, 1.75, 0.03, 1, 1, 1, 6), GOLD); }
    k.add(new THREE.CylinderGeometry(0.2, 0.225, 0.13, 16, 1, true, Math.PI * 0.62, Math.PI * 0.76).translate(0, 1.69, -0.01), STEEL2);
    for (let i = 0; i < 8; i++) { const t = i / 7; k.add(new THREE.ConeGeometry(0.024, 0.13, 5).rotateX(-0.5 - t * 1.1).translate(0, 2.015 - t * t * 0.11, 0.1 - t * 0.29), i % 2 ? RED : '#e0694b'); }
    // 미늘 갑옷
    k.add(lathe([[0.222, 1.05], [0.238, 1.1], [0.268, 1.2], [0.276, 1.29], [0.258, 1.37], [0.2, 1.43], [0.19, 1.43]], 26, 0.7), STEEL2);
    for (let r = 0; r < 6; r++) for (let i = 0; i < 13; i++) {
      const a = ((i + (r % 2) * 0.5) / 13 - 0.5) * 3.0, y = 1.075 + r * 0.05, R = [0.237, 0.253, 0.269, 0.279, 0.281, 0.271][r];
      // 위쪽은 네모나고 아래쪽은 둥근 얇은 쇳조각
      const plate = new THREE.CylinderGeometry(0.034, 0.034, 0.009, 6).rotateX(Math.PI / 2).rotateZ(Math.PI / 6).scale(0.95, 1.15, 1).rotateX(-0.2).rotateY(a);
      k.add(plate.translate(Math.sin(a) * R, y, Math.cos(a) * R * 0.71), ['#a7b0b5', '#8d979d', '#b7bfc3'][(i * 2 + r) % 3]);
    }
    for (const q of [-1, 1]) for (let i = 0; i < 3; i++) k.add(new THREE.SphereGeometry(0.117 - i * 0.006, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.45).scale(1, 0.75, 1).rotateZ(q * (-0.3 - i * 0.2)).translate(q * (0.25 + i * 0.022), 1.4 - i * 0.045, 0), i % 2 ? STEEL2 : STEEL);
  }),
  lap_soldier: make(k => {
    for (let i = 0; i < 7; i++) { const a = (i / 6 - 0.5) * 2.5; k.add(new THREE.BoxGeometry(0.075, 0.2, 0.014).translate(0, -0.1, 0).rotateX(-0.2).rotateY(a).translate(Math.sin(a) * 0.222, 0.955, Math.cos(a) * 0.155), i % 2 ? LEATHER : LEATHER2); }
  }),
  /** 불씨지기: 불꽃 관, 겹망토, 금빛 어깨 장식 */
  job_hero: make(k => {
    k.add(lathe([[0.18, 1.785], [0.189, 1.79], [0.19, 1.83], [0.181, 1.832]], 24, 1.05), GOLD);
    for (let i = -3; i <= 3; i++) { const a = i * 0.36, h = 0.2 - Math.abs(i) * 0.032; k.add(new THREE.ConeGeometry(0.027, h, 6).rotateZ(-a * 0.35).translate(Math.sin(a) * 0.187, 1.83 + h / 2, Math.cos(a) * 0.196), Math.abs(i) % 2 ? '#ffc861' : '#ff9440'); }
    k.add(ball(0.021, 0, 1.808, 0.201, 1, 1.2, 0.6, 8), '#ff5f3a');
    const cape = folds(new THREE.CylinderGeometry(0.2, 0.42, 1.12, 26, 8, true, Math.PI * 0.6, Math.PI * 0.8).scale(1, 1, 0.92).translate(0, 0.86, -0.05), 1.2, 0.12, 11);
    k.add(cape.clone(), '#a83a33'); // 안감은 면을 뒤집어 만든다
    const lining = cape.clone().toNonIndexed(), p = lining.getAttribute('position');
    for (let i = 0; i < p.count; i += 3) { const a: P3 = [p.getX(i), p.getY(i), p.getZ(i)]; p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1)); p.setXYZ(i + 1, ...a); }
    lining.scale(0.98, 1, 0.98).computeVertexNormals();
    k.add(lining, '#e2b25a');
    for (let i = 0; i < 9; i++) { const a = Math.PI * (0.64 + (i / 8) * 0.72); k.add(ball(0.017, Math.sin(a) * 0.4, 0.4, -0.05 + Math.cos(a) * 0.38, 1, 1.4, 1, 6), GOLD); }
    for (const q of [-1, 1]) {
      k.add(new THREE.SphereGeometry(0.115, 14, 7, 0, Math.PI * 2, 0, Math.PI * 0.45).scale(1, 0.7, 1).rotateZ(q * -0.32).translate(q * 0.24, 1.402, 0), GOLD).add(new THREE.SphereGeometry(0.08, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.45).scale(1, 0.7, 1).rotateZ(q * -0.32).translate(q * 0.246, 1.438, 0), '#ff9440');
      k.add(ball(0.028, q * 0.13, 1.435, 0.1, 1, 1, 0.6, 9), GOLD);
    }
    k.add(curve([[-0.13, 1.435, 0.1], [-0.06, 1.39, 0.17], [0, 1.378, 0.19], [0.06, 1.39, 0.17], [0.13, 1.435, 0.1]], 0.008, 14), GOLD);
    k.add(new THREE.OctahedronGeometry(0.03).scale(1, 1.4, 0.6).translate(0, 1.345, 0.196), '#ff7a3a');
  }),

  // ---------- 손에 드는 것. 원점은 손아귀, 앞(z+)이 끝 ----------
  t_pick: make(k => {
    k.beam([0, 0, -0.16], [0, 0, 0.6], 0.032, WOOD).add(ring(0.024, 0.008, 0).rotateX(Math.PI / 2).translate(0, 0, 0.06), LEATHER);
    k.add(curve([[0, -0.28, 0.44], [0, -0.13, 0.57], [0, 0, 0.6], [0, 0.13, 0.57], [0, 0.26, 0.46]], 0.021, 14), STEEL).box(0.052, 0.075, 0.07, STEEL2, 0, -0.037, 0.585);
  }),
  t_hammer: make(k => {
    k.beam([0, 0, -0.12], [0, 0, 0.42], 0.032, WOOD);
    k.add(new THREE.CylinderGeometry(0.052, 0.052, 0.21, 12).translate(0, -0.01, 0.42), STEEL2).add(ring(0.054, 0.009, 0.07, 1, 12).translate(0, 0, 0.42), GOLD).add(ring(0.054, 0.009, -0.09, 1, 12).translate(0, 0, 0.42), GOLD);
  }),
  t_spear: make(k => {
    k.beam([0, 0, -0.75], [0, 0, 1.12], 0.028, WOOD).add(new THREE.CylinderGeometry(0.02, 0.026, 0.12, 8).rotateX(Math.PI / 2).translate(0, 0, 1.13), GOLD);
    k.add(new THREE.ConeGeometry(0.052, 0.3, 4).scale(1, 1, 0.35).rotateX(Math.PI / 2).translate(0, 0, 1.33), '#d3dadd');
    for (let i = 0; i < 6; i++) k.add(new THREE.ConeGeometry(0.014, 0.12, 4).rotateX(-Math.PI / 2).translate(Math.sin(i * 1.05) * 0.026, Math.cos(i * 1.05) * 0.026, 1.02), RED);
    for (let i = 0; i < 4; i++) k.add(new THREE.TorusGeometry(0.02, 0.006, 5, 8).translate(0, 0, -0.05 + i * 0.035), LEATHER);
  }),
  /** 가운데에 진영 색이 도는 둥근 방패. 원점은 방패 중심 */
  dShield: make(k => {
    k.add(new THREE.SphereGeometry(0.62, 24, 6, 0, Math.PI * 2, 0, 0.5).rotateX(Math.PI / 2).translate(0, 0, -0.53), TINT);
    k.add(new THREE.TorusGeometry(0.298, 0.021, 7, 26).translate(0, 0, 0.012), '#c79a4e').add(new THREE.TorusGeometry(0.17, 0.009, 6, 22).translate(0, 0, 0.07), LINEN);
    k.add(new THREE.SphereGeometry(0.07, 14, 7).scale(1, 1, 0.6).translate(0, 0, 0.09), GOLD);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; k.add(ball(0.015, Math.cos(a) * 0.24, Math.sin(a) * 0.24, 0.044, 1, 1, 0.6, 6), GOLD); }
    k.add(new THREE.CylinderGeometry(0.29, 0.29, 0.02, 20).rotateX(Math.PI / 2).translate(0, 0, -0.005), WOOD);
  }),
  c_wood: make(k => {
    for (let i = 0; i < 5; i++) { const x = ((i % 3) - 1) * 0.105 + (i > 2 ? 0.052 : 0), y = i > 2 ? 0.09 : 0; k.add(new THREE.CylinderGeometry(0.054, 0.057, 0.62, 9).rotateZ(Math.PI / 2).translate(0, y, x), i % 2 ? '#80573a' : '#946a47'); for (const q of [-1, 1]) k.add(new THREE.CylinderGeometry(0.044, 0.044, 0.012, 9).rotateZ(Math.PI / 2).translate(q * 0.312, y, x), '#e0bd85'); }
    for (const q of [-1, 1]) k.add(new THREE.TorusGeometry(0.155, 0.012, 5, 14).rotateY(Math.PI / 2).scale(1, 0.75, 1).translate(q * 0.16, 0.04, 0), '#d9c08a');
  }),
  c_stone: make(k => { [[-0.09, 0, 0, 0.13], [0.12, -0.01, 0.03, 0.115], [0.01, 0.13, -0.01, 0.105]].forEach(([x, y, z, r], i) => k.add(new THREE.DodecahedronGeometry(r).scale(1.1, 0.85, 1).rotateY(i).translate(x, y, z), ['#9ea2a3', '#868b90', '#b0b2ae'][i])); }),
  c_food: make(k => {
    k.add(tube(0.14, 0.2, -0.08, 0.08, 16), '#b88a4f').add(ring(0.2, 0.014, 0.08, 1, 18), '#8b6335').add(ring(0.17, 0.009, 0, 1, 18), '#d6ab6b');
    for (let i = 0; i < 12; i++) { const a = i * 2.4, r = 0.045 * Math.sqrt(i + 0.5); k.add(ball(0.042, Math.cos(a) * r, 0.105 + 0.035 * (1 - r / 0.16), Math.sin(a) * r, 1, 1, 1, 7), i % 4 === 3 ? '#79ab52' : i % 2 ? '#d5476a' : '#e2683f'); }
  }),
};
