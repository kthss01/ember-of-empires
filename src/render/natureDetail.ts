import * as THREE from 'three';
import type { ResourceKind } from '../sim/types';

// 가까이서 보이는 나무, 바위, 열매 덤불. 윤곽은 nature.ts의 단순한 모델과 맞춘다.
type V = THREE.Vector3;
type Lump = [x: number, y: number, z: number, r: number];
const vec = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const hex = (c: string) => new THREE.Color(c);
const UP = vec(0, 1, 0);

function randomizer(seed: number): () => number {
  let s = seed * 7919 + 13;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

/** 삼각형을 하나씩 모은다. 색과 빛 방향을 직접 정할 수 있다. */
class Mesh3 {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  tri(a: V, b: V, c: V, ca: THREE.Color, cb = ca, cc = ca, na?: V, nb = na, nc = na): this {
    const flat = na ?? b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    for (const [p, n, k] of [[a, na ?? flat, ca], [b, nb ?? flat, cb], [c, nc ?? flat, cc]] as [V, V, THREE.Color][]) {
      this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.col.push(k.r, k.g, k.b);
    }
    return this;
  }
  /** 두 삼각형으로 된 잎. root에서 along으로 뻗고 side로 벌어진다. */
  leaf(root: V, along: V, side: V, n: V, low: THREE.Color, high: THREE.Color): this {
    const mid = root.clone().addScaledVector(along, 0.45), l = mid.clone().sub(side), r = mid.add(side), tip = root.clone().add(along), m = low.clone().lerp(high, 0.55);
    return this.tri(root, r, l, low, m, m, n).tri(l, r, tip, m, m, high, n);
  }
  /** 굵기가 변하는 줄기. 나무껍질처럼 세로 골이 진다. */
  limb(path: V[], radii: number[], sides: number, dark: THREE.Color, light: THREE.Color, groove = 0.14, seed = 0): this {
    const curve = new THREE.CatmullRomCurve3(path), steps = (path.length - 1) * 3, rings: V[][] = [], outs: V[][] = [], cols: THREE.Color[][] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, at = curve.getPoint(t), dir = curve.getTangent(t), u = dir.clone().cross(Math.abs(dir.x) > 0.8 ? vec(0, 0, 1) : vec(1, 0, 0)).normalize(), w = dir.clone().cross(u);
      const k = t * (radii.length - 1), j = Math.min(radii.length - 2, Math.floor(k)), r = THREE.MathUtils.lerp(radii[j], radii[j + 1], k - j);
      const ring: V[] = [], out: V[] = [], col: THREE.Color[] = [];
      for (let q = 0; q < sides; q++) {
        const a = (q / sides) * Math.PI * 2, g = q % 2 ? 1 : 0, o = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a));
        ring.push(at.clone().addScaledVector(o, r * (1 - groove * g))); out.push(o);
        col.push(light.clone().lerp(dark, Math.min(1, g * 0.75 + 0.25 * Math.abs(Math.sin(i * 2.7 + q * 1.9 + seed)))));
      }
      rings.push(ring); outs.push(out); cols.push(col);
    }
    for (let i = 0; i < steps; i++) for (let q = 0; q < sides; q++) {
      const p = (q + 1) % sides, [a, b, c, d] = [rings[i][q], rings[i][p], rings[i + 1][q], rings[i + 1][p]];
      this.tri(a, b, c, cols[i][q], cols[i][p], cols[i + 1][q], outs[i][q], outs[i][p], outs[i + 1][q]).tri(b, d, c, cols[i][p], cols[i + 1][p], cols[i + 1][q], outs[i][p], outs[i + 1][p], outs[i + 1][q]);
    }
    return this;
  }
  /** 이미 있는 도형을 색칠해 넣는다. */
  shape(g: THREE.BufferGeometry, paint: (at: V, n: V) => THREE.Color, soft = false): this {
    const s = g.index ? g.toNonIndexed() : g, p = s.getAttribute('position'), o = s.getAttribute('normal');
    const get = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) => vec(a.getX(i), a.getY(i), a.getZ(i));
    for (let i = 0; i < p.count; i += 3) {
      const [a, b, c] = [get(p, i), get(p, i + 1), get(p, i + 2)];
      if (soft) { const [x, y, z] = [get(o, i), get(o, i + 1), get(o, i + 2)]; this.tri(a, b, c, paint(a, x), paint(b, y), paint(c, z), x, y, z); continue; }
      const n = b.clone().sub(a).cross(c.clone().sub(a)).normalize(), at = a.clone().add(b).add(c).divideScalar(3);
      this.tri(a, b, c, paint(at, n));
    }
    return this;
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

/** 덩어리마다 어두운 속을 두고 겉에 잎을 촘촘히 붙인다. */
function foliage(m: Mesh3, lumps: Lump[], squash: number, perArea: number, size: number, tones: [string, string, string], seed: number): void {
  const rnd = randomizer(seed), [shade, mid, light] = tones.map(hex);
  const lowest = Math.min(...lumps.map(l => l[1] - l[3])), highest = Math.max(...lumps.map(l => l[1] + l[3]));
  const middle = vec(0, (lowest + highest) / 2, 0), tall = highest - lowest;
  for (const [x, y, z, r] of lumps) {
    m.shape(new THREE.IcosahedronGeometry(r * 0.86, 1).scale(1, squash, 1).translate(x, y, z), at => shade.clone().lerp(mid, Math.max(0, (at.y - lowest) / tall - 0.25) * 0.6));
    const count = Math.round(r * r * perArea);
    for (let i = 0; i < count; i++) {
      // 고르게 퍼지는 나선 위에 잎을 놓는다
      const h = 1 - (2 * (i + 0.5)) / count, a = i * 2.39996 + seed, ring = Math.sqrt(1 - h * h);
      const out = vec(Math.cos(a) * ring, h, Math.sin(a) * ring), at = vec(x, y, z).add(vec(out.x * r, out.y * r * squash, out.z * r).multiplyScalar(0.9 + rnd() * 0.1));
      if (lumps.some(l => l[0] !== x && (((at.x - l[0]) / l[3]) ** 2 + ((at.y - l[1]) / (l[3] * squash)) ** 2 + ((at.z - l[2]) / l[3]) ** 2) < 0.7)) continue;
      const side = out.clone().cross(vec(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5)).normalize(), len = size * (0.75 + rnd() * 0.6);
      const along = side.clone().cross(out).multiplyScalar(len).addScaledVector(out, len * 0.55); along.y -= len * 0.22;
      const n = at.clone().sub(middle).normalize().multiplyScalar(0.6).addScaledVector(out, 0.5).addScaledVector(UP, 0.25).normalize();
      const lit = THREE.MathUtils.clamp((at.y - lowest) / tall * 0.75 + out.y * 0.3 + (rnd() - 0.5) * 0.3, 0, 1);
      m.leaf(at.addScaledVector(along, -0.4), along, side.multiplyScalar(len * 0.36), n, shade.clone().lerp(mid, 0.25 + lit * 0.75), mid.clone().lerp(light, lit));
    }
  }
}

const CROWN: Lump[] = [[0, 3.05, 0, 1.1], [0.85, 2.65, 0.3, 0.75], [-0.8, 2.8, -0.35, 0.78], [0.15, 2.6, -0.85, 0.68], [-0.25, 2.55, 0.8, 0.7], [0.25, 3.85, 0.1, 0.68]];

function broadleaf(seed: number, tones: [string, string, string], bark: [string, string]): THREE.BufferGeometry {
  const m = new Mesh3(), dark = hex(bark[0]), light = hex(bark[1]);
  m.limb([vec(0, -0.1, 0), vec(0.03, 0.5, 0.02), vec(0.12, 1.3, 0.05), vec(-0.05, 2.7, 0)], [0.34, 0.2, 0.17, 0.09], 12, dark, light, 0.16, seed);
  const boughs: [V, V, V][] = [[vec(0.08, 1.4, 0.03), vec(0.45, 1.85, 0.18), vec(0.88, 2.6, 0.3)], [vec(0.06, 1.55, 0), vec(-0.32, 2, -0.15), vec(-0.78, 2.7, -0.33)], [vec(0.05, 1.7, 0), vec(0.12, 2.0, -0.4), vec(0.14, 2.5, -0.8)], [vec(0.04, 1.65, 0.02), vec(-0.1, 2.0, 0.38), vec(-0.24, 2.5, 0.75)]];
  boughs.forEach((b, i) => m.limb(b, [0.095, 0.06, 0.03], 7, dark, light, 0.1, seed + i));
  for (let i = 0; i < 5; i++) { // 땅을 움켜쥔 뿌리
    const a = i * 1.257 + seed, c = Math.cos(a), s = Math.sin(a);
    m.limb([vec(c * 0.1, 0.42, s * 0.1), vec(c * 0.3, 0.1, s * 0.3), vec(c * (0.6 + (i % 2) * 0.18), -0.08, s * (0.6 + (i % 2) * 0.18))], [0.11, 0.085, 0.03], 6, dark, light, 0.1, i);
  }
  foliage(m, CROWN, 0.82, 350, 0.235, tones, seed);
  return m.build();
}

/** 층층이 늘어진 가지에 바늘잎이 달린 나무 */
function layered(seed: number): THREE.BufferGeometry {
  const m = new Mesh3(), rnd = randomizer(seed + 3), dark = hex('#5b4434'), light = hex('#8f6f55'), shade = hex('#28513c'), mid = hex('#47805a'), tip = hex('#8fbb74');
  m.limb([vec(0, -0.1, 0), vec(0.03, 0.6, 0), vec(-0.02, 2.2, 0.02), vec(0, 4.3, 0)], [0.27, 0.17, 0.11, 0.03], 10, dark, light, 0.15, seed);
  for (let i = 0; i < 4; i++) { const a = i * 1.6 + 0.5; m.limb([vec(Math.cos(a) * 0.08, 0.32, Math.sin(a) * 0.08), vec(Math.cos(a) * 0.45, -0.07, Math.sin(a) * 0.45)], [0.09, 0.03], 5, dark, light); }
  const tiers = 11;
  for (let t = 0; t < tiers; t++) {
    const k = t / (tiers - 1), y = 1.3 + 2.9 * k ** 0.82, long = 1.24 - k * 0.86, count = Math.round(14 - k * 5);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + t * 0.9 + (rnd() - 0.5) * 0.25, len = long * (0.82 + rnd() * 0.3), dir = vec(Math.cos(a), 0, Math.sin(a)), side = vec(-dir.z, 0, dir.x);
      const at = (s: number) => dir.clone().multiplyScalar(len * s).add(vec(0, y + 0.13 * s - 0.42 * len * s * s, 0));
      const n = dir.clone().multiplyScalar(0.55).add(vec(0, 0.85, 0)).normalize(), bright = 0.3 + k * 0.5 + rnd() * 0.2;
      // 가지 한 줄: 양쪽으로 바늘잎 다발이 촘촘하다
      for (let j = 0; j < 5; j++) {
        const s = 0.12 + j * 0.18, root = at(s), w = (0.4 - j * 0.055) * (0.45 + len * 0.6), c0 = shade.clone().lerp(mid, s * 0.8), c1 = mid.clone().lerp(tip, s * bright);
        for (const q of [-1, 1]) {
          const along = dir.clone().multiplyScalar(w * 0.85).addScaledVector(side, q * w * 0.8).add(vec(0, -w * 0.28, 0));
          m.leaf(root, along, side.clone().multiplyScalar(w * 0.27).addScaledVector(dir, -q * w * 0.27), n, c0, c1);
        }
      }
      const end = at(0.78), along = at(1.08).sub(end);
      m.leaf(end, along, side.clone().multiplyScalar(0.05 + len * 0.045), n, mid, tip.clone().lerp(mid, 0.6 - bright * 0.6));
    }
  }
  for (let i = 0; i < 5; i++) { const a = i * 1.257; m.leaf(vec(0, 4.15, 0), vec(Math.cos(a) * 0.1, 0.42, Math.sin(a) * 0.1), vec(-Math.sin(a) * 0.05, 0, Math.cos(a) * 0.05), vec(Math.cos(a) * 0.5, 0.86, Math.sin(a) * 0.5), mid, tip); }
  return m.build();
}

/** 여러 평면으로 깎아 낸 바위. 모서리는 닳아 밝고 위쪽에는 이끼가 낀다. */
function boulder(m: Mesh3, at: V, r: number, stretch: V, detail: number, cuts: number, seed: number, tones: [string, string, string], moss = 0.74): void {
  const rnd = randomizer(seed), planes: [V, number][] = [], [dark, body, edge] = tones.map(hex), green = hex('#7d9a52'), green2 = hex('#5c7d42');
  for (let i = 0; i < cuts; i++) { // 고르게 퍼진 방향에서 조금씩 어긋나게 자른다
    const h = 1 - (2 * (i + 0.5)) / cuts, a = i * 2.39996 + seed, s = Math.sqrt(1 - h * h);
    planes.push([vec(Math.cos(a) * s + (rnd() - 0.5) * 0.5, h + (rnd() - 0.5) * 0.5, Math.sin(a) * s + (rnd() - 0.5) * 0.5).normalize(), 0.78 + rnd() * 0.24]);
  }
  const gap = (d: V) => { let a = 9, b = 9; for (const [n, k] of planes) { const c = d.dot(n); if (c < 0.15) continue; const v = k / c; if (v < a) { b = a; a = v; } else if (v < b) b = v; } return [Math.min(a, 1.25), b - a]; };
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const d = vec(p.getX(i), p.getY(i), p.getZ(i)).normalize(), rough = 1 + 0.006 * Math.sin(d.x * 23 + seed) * Math.sin(d.y * 19) + 0.005 * Math.sin(d.z * 31 + d.y * 27);
    const v = d.multiplyScalar(gap(d.clone())[0] * r * rough).multiply(stretch).add(at);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  m.shape(g, (q, n) => {
    const d = q.clone().sub(at).divide(stretch).normalize(), near = gap(d)[1], grain = Math.sin(q.x * 37.1 + q.z * 53.7 + q.y * 29.3) * 0.5 + 0.5;
    const c = body.clone().lerp(dark, Math.max(0, 0.42 - n.y * 0.4) * 0.8 + grain * 0.05);
    if (Math.sin(q.y * 13 / r + q.x * 1.6 + seed) > 0.86) c.lerp(dark, 0.45); // 가는 지층
    c.lerp(edge, Math.max(0, 1 - near * 15) * 0.9);
    const wet = n.y - 0.62 + 0.3 * Math.sin(q.x * 4.3 + seed) * Math.cos(q.z * 5.1);
    if (wet > 1 - moss) c.lerp(grain > 0.5 ? green : green2, Math.min(0.9, (wet - 1 + moss) * 7));
    return c.lerp(dark, Math.max(0, 0.22 - q.y) * 1.6);
  });
}

/** 바위틈에서 자란 육각 결정 다발 */
function crystals(m: Mesh3, at: V, dir: V, size: number, count: number, seed: number, low: string, high: string): void {
  const rnd = randomizer(seed), a = hex(low), b = hex(high);
  for (let i = 0; i < count; i++) {
    const h = size * (0.6 + rnd() * 0.7) * (i ? 0.75 : 1.15), w = h * 0.2, lean = dir.clone().add(vec(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(i ? 1.0 : 0.2)).normalize();
    const g = new THREE.CylinderGeometry(w * 0.9, w, h * 0.72, 6, 1, true).translate(0, h * 0.36, 0), cap = new THREE.ConeGeometry(w * 0.9, h * 0.34, 6, 1, true).translate(0, h * 0.89, 0);
    const turn = new THREE.Quaternion().setFromUnitVectors(UP, lean), mat = new THREE.Matrix4().compose(at.clone().addScaledVector(vec(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5), size * 0.5), turn, vec(1, 1, 1));
    for (const s of [g, cap]) m.shape(s.applyMatrix4(mat), (_, n) => a.clone().lerp(b, 0.5 + 0.5 * Math.sin(n.x * 5 + n.z * 7 + n.y * 3)));
  }
}

function rock(seed: number, tones: [string, string, string], vein: [string, string]): THREE.BufferGeometry {
  const m = new Mesh3(), rnd = randomizer(seed + 40);
  boulder(m, vec(0, 0.5, 0), 0.98, vec(1.05, 0.98, 0.92), 7, 15, seed, tones);
  boulder(m, vec(0.86, 0.32, 0.32), 0.64, vec(1, 1.18, 1), 5, 13, seed + 2, tones);
  boulder(m, vec(-0.74, 0.24, 0.55), 0.5, vec(1.05, 0.95, 1), 4, 12, seed + 5, tones);
  boulder(m, vec(-0.45, 0.2, -0.72), 0.44, vec(1, 0.9, 1), 3, 11, seed + 6, tones);
  for (let i = 0; i < 9; i++) { const a = i * 2.4 + seed, d = 1.15 + rnd() * 0.42; boulder(m, vec(Math.cos(a) * d, 0.04, Math.sin(a) * d), 0.08 + rnd() * 0.13, vec(1.1, 0.75, 1), 1, 9, seed + 10 + i, tones, 0); }
  crystals(m, vec(0.32, 0.86, 0.72), vec(0.35, 0.55, 0.75).normalize(), 0.42, 6, seed + 1, ...vein);
  crystals(m, vec(-0.42, 0.72, 0.66), vec(-0.4, 0.45, 0.8).normalize(), 0.33, 5, seed + 2, ...vein);
  crystals(m, vec(-0.1, 1.36, -0.12), vec(-0.1, 1, -0.1).normalize(), 0.3, 4, seed + 3, ...vein);
  return m.build();
}

const BUSH: Lump[] = [[0, 0.5, 0, 0.62], [0.52, 0.38, 0.25, 0.46], [-0.48, 0.4, 0.15, 0.48], [0.05, 0.36, -0.5, 0.45]];

function berryBush(seed: number): THREE.BufferGeometry {
  const m = new Mesh3(), rnd = randomizer(seed + 70);
  foliage(m, BUSH, 0.88, 560, 0.18, ['#2f5a35', '#549048', '#a5c966'], seed);
  for (let i = 0; i < 4; i++) { const a = i * 1.7 + seed; m.limb([vec(0, -0.05, 0), vec(Math.cos(a) * 0.2, 0.25, Math.sin(a) * 0.2)], [0.05, 0.03], 5, hex('#5b4030'), hex('#80604a')); }
  // 세 알씩 달린 열매 송이와 꼭지 잎
  for (let i = 0; i < 15; i++) {
    const l = BUSH[i % BUSH.length], a = i * 2.4 + seed, h = 0.05 + rnd() * 0.75, s = Math.sqrt(1 - h * h), out = vec(Math.cos(a) * s, h, Math.sin(a) * s);
    const at = vec(l[0] + out.x * l[3] * 1.03, l[1] + out.y * l[3] * 0.93, l[2] + out.z * l[3] * 1.03);
    if (BUSH.some(o => o !== l && Math.hypot(at.x - o[0], at.y - o[1], at.z - o[2]) < o[3] * 0.92)) continue;
    const ripe = i % 4 ? hex('#d3305c') : hex('#f0764f'), shine = hex('#ffc2c2');
    for (let j = 0; j < 3; j++) {
      const b = j * 2.1 + i, c = at.clone().add(vec(Math.cos(b) * 0.052, -0.02 * j, Math.sin(b) * 0.052));
      m.shape(new THREE.IcosahedronGeometry(0.056, 1).translate(c.x, c.y, c.z), (_, n) => ripe.clone().lerp(shine, Math.max(0, n.dot(vec(0.5, 0.78, 0.37)) - 0.8) * 3.4), true);
    }
    for (let j = 0; j < 3; j++) { const b = j * 2.1 + 1 + i, d = vec(Math.cos(b), 0.15, Math.sin(b)); m.leaf(at.clone().add(vec(0, 0.05, 0)), d.multiplyScalar(0.12), vec(-Math.sin(b) * 0.032, 0, Math.cos(b) * 0.032), UP, hex('#4c7d3d'), hex('#9cc35e')); }
  }
  return m.build();
}

/** 바위에 박힌 쇳덩이. 울퉁불퉁한 알갱이가 띠처럼 이어진다. */
function nuggets(m: Mesh3, from: V, to: V, out: V, size: number, count: number, seed: number, low: string, high: string): void {
  const rnd = randomizer(seed), a = hex(low), b = hex(high);
  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0.5, r = size * (0.6 + rnd() * 0.75), at = from.clone().lerp(to, t).addScaledVector(out, Math.sin(Math.PI * t) * size * 1.2).add(vec(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(size * 1.3));
    const g = new THREE.IcosahedronGeometry(r, 0).scale(1, 0.75 + rnd() * 0.4, 1).rotateX(rnd() * 3).rotateZ(rnd() * 3).translate(at.x, at.y, at.z);
    m.shape(g, (_, n) => a.clone().lerp(b, Math.max(0, n.dot(vec(0.42, 0.8, 0.42))) ** 1.5));
  }
}
interface Ore { tones: [string, string, string]; metal: [string, string]; moss?: number }
const ORES: Record<'copper' | 'iron' | 'gold' | 'coal' | 'oil', Ore> = {
  copper: { tones: ['#55695f', '#7f9a8a', '#b3c7ad'], metal: ['#8f4a26', '#ffb27a'], moss: 0 },
  iron: { tones: ['#5a4038', '#8f6450', '#bd9074'], metal: ['#5c6672', '#e6eef6'], moss: 0 },
  coal: { tones: ['#23252a', '#3f424a', '#6b6f78'], metal: ['#0d0e11', '#5a6070'], moss: 0 },
  oil: { tones: ['#352d39', '#5a4e60', '#8a7d90'], metal: ['#0f0b12', '#6e4f8a'], moss: 0 },
  gold: { tones: ['#6c6a62', '#a39c8a', '#d4cab0'], metal: ['#a86a12', '#ffdf72'], moss: 0 },
};
function ore(kind: keyof typeof ORES, seed: number): THREE.BufferGeometry {
  const m = new Mesh3(), rnd = randomizer(seed + 90), o = ORES[kind], tall = kind === 'iron';
  boulder(m, vec(0, 0.5, 0), 0.95, tall ? vec(0.9, 1.25, 0.86) : vec(1.15, 0.85, 1), 6, 14, seed, o.tones, o.moss);
  boulder(m, vec(0.82, 0.3, 0.28), 0.58, tall ? vec(0.85, 1.4, 0.85) : vec(1.1, 0.95, 1), 4, 13, seed + 2, o.tones, o.moss);
  boulder(m, vec(-0.74, 0.24, 0.5), 0.5, vec(1, 0.95, 1), 4, 12, seed + 5, o.tones, o.moss);
  for (let i = 0; i < 6; i++) { const a = i * 2.4 + seed, d = 1.15 + rnd() * 0.35; boulder(m, vec(Math.cos(a) * d, 0.04, Math.sin(a) * d), 0.09 + rnd() * 0.12, vec(1.1, 0.75, 1), 1, 9, seed + 10 + i, o.tones, 0); }
  const top = tall ? 1.35 : 1;
  // 네 면을 비스듬히 가로지르는 쇳줄
  for (let i = 0; i < 4; i++) {
    const a = i * 1.62 + seed, b = a + 0.75, r = tall ? 0.78 : 0.98, out = vec(Math.cos(a + 0.37), 0.25, Math.sin(a + 0.37)).normalize();
    nuggets(m, vec(Math.cos(a) * r, 0.22, Math.sin(a) * r * 0.9), vec(Math.cos(b) * r * 0.72, top * 0.82, Math.sin(b) * r * 0.66), out, 0.175, 9, seed + i, ...o.metal);
  }
  nuggets(m, vec(-0.2, top + 0.17, 0.1), vec(0.25, top + 0.1, -0.12), UP, 0.16, 5, seed + 7, ...o.metal);
  nuggets(m, vec(0.75, 0.75, 0.55), vec(1.12, 0.35, 0.6), vec(0.5, 0.3, 0.8), 0.1, 4, seed + 8, ...o.metal);
  return m.build();
}
/** 어두운 바위를 뚫고 나온 큰 수정 */
function gems(seed: number, low: string, high: string): THREE.BufferGeometry {
  const m = new Mesh3(), tones: [string, string, string] = ['#3d3f4c', '#62657a', '#8d90a2'];
  boulder(m, vec(0, 0.32, 0), 0.82, vec(1.15, 0.8, 1), 5, 13, seed, tones, 0);
  boulder(m, vec(0.72, 0.2, 0.35), 0.45, vec(1, 0.9, 1), 3, 12, seed + 2, tones, 0); boulder(m, vec(-0.68, 0.18, -0.3), 0.42, vec(1, 0.9, 1), 3, 12, seed + 4, tones, 0);
  crystals(m, vec(0, 0.75, 0), vec(0.05, 1, 0.05).normalize(), 1.05, 7, seed + 1, low, high);
  crystals(m, vec(0.55, 0.5, 0.4), vec(0.7, 0.7, 0.45).normalize(), 0.6, 5, seed + 2, low, high);
  crystals(m, vec(-0.55, 0.45, 0.35), vec(-0.7, 0.6, 0.5).normalize(), 0.55, 5, seed + 3, low, high);
  crystals(m, vec(-0.1, 0.45, -0.6), vec(-0.1, 0.6, -0.8).normalize(), 0.55, 4, seed + 4, low, high);
  return m.build();
}
/** 넓은 잎 사이로 꽃대가 올라온 약초 무더기 */
function herbs(seed: number, petal: [string, string]): THREE.BufferGeometry {
  const m = new Mesh3(), rnd = randomizer(seed + 120), low = hex('#2c6650'), high = hex('#8fd0a0'), stem = hex('#4f8a5c'), p0 = hex(petal[0]), p1 = hex(petal[1]);
  for (let c = 0; c < 6; c++) {
    const a = c * 2.4 + seed, d = c ? 0.3 + 0.13 * c * 0.8 : 0, at = vec(Math.cos(a) * d, 0, Math.sin(a) * d);
    for (let i = 0; i < 11; i++) {
      const b = i * 2.4 + c, h = 0.35 + rnd() * 0.55, dir = vec(Math.cos(b), h, Math.sin(b)).normalize(), len = 0.34 + rnd() * 0.2;
      m.leaf(at.clone().add(vec(0, 0.03, 0)), dir.multiplyScalar(len), vec(-Math.sin(b) * 0.085, 0, Math.cos(b) * 0.085), UP, low, high);
    }
    for (let s = 0; s < 2; s++) {
      const b = c * 1.9 + s * 3, lean = 0.1 + rnd() * 0.08, h = 0.62 + rnd() * 0.32, top = at.clone().add(vec(Math.cos(b) * lean, h, Math.sin(b) * lean));
      m.limb([at.clone(), at.clone().lerp(top, 0.5).add(vec(0, 0.03, 0)), top], [0.018, 0.01], 3, stem, stem);
      for (let i = 0; i < 14; i++) { const e = i * 2.4, k = i / 13, q = at.clone().lerp(top, 0.62 + 0.4 * k), w = 0.095 * (1.15 - k * 0.75); m.leaf(q, vec(Math.cos(e) * w, 0.045, Math.sin(e) * w), vec(-Math.sin(e) * w * 0.42, 0, Math.cos(e) * w * 0.42), UP, p0, p1); }
    }
  }
  return m.build();
}
/** 솜털 이삭이 달린 키 큰 억새. 섬유를 얻는다. */
function reeds(seed: number): THREE.BufferGeometry {
  const m = new Mesh3(), rnd = randomizer(seed + 150), low = hex('#7b8a45'), high = hex('#d6cf7c'), stalk = hex('#b9ab62'), fluff = hex('#cbb592'), tip = hex('#fff3da');
  for (let i = 0; i < 90; i++) {
    const a = i * 2.4, d = Math.sqrt(i / 90) * 0.72, at = vec(Math.cos(a) * d, -0.03, Math.sin(a) * d), b = a + rnd() - 0.5, h = 0.75 + rnd() * 0.75, out = 0.18 + rnd() * 0.38, w = 0.026 + rnd() * 0.014, side = vec(-Math.sin(b) * w, 0, Math.cos(b) * w);
    const mid = at.clone().add(vec(Math.cos(b) * out * 0.3, h * 0.7, Math.sin(b) * out * 0.3)), end = at.clone().add(vec(Math.cos(b) * out, h, Math.sin(b) * out)), half = low.clone().lerp(high, 0.6);
    m.tri(at.clone().sub(side), at.clone().add(side), mid.clone().add(side), low, low, half, UP).tri(at.clone().sub(side), mid.clone().add(side), mid.clone().sub(side), low, half, half, UP).tri(mid.clone().sub(side), mid.clone().add(side), end, half, half, high, UP);
  }
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4 + seed, d = Math.sqrt(i / 13) * 0.55, h = 1.45 + rnd() * 0.5, at = vec(Math.cos(a) * d, 0, Math.sin(a) * d), top = vec(Math.cos(a) * (d + 0.24), h, Math.sin(a) * (d + 0.24));
    m.limb([at, at.clone().lerp(top, 0.55).add(vec(-Math.cos(a) * 0.05, 0.05, -Math.sin(a) * 0.05)), top], [0.018, 0.009], 3, stalk, stalk);
    for (let j = 0; j < 16; j++) { const e = j * 2.4, k = j / 15, q = top.clone().add(vec(Math.cos(a) * k * 0.1, k * 0.36 - 0.1, Math.sin(a) * k * 0.1)), w = 0.1 * (1.05 - k * 0.7); m.leaf(q, vec(Math.cos(e) * w, 0.13, Math.sin(e) * w), vec(-Math.sin(e) * 0.022, 0, Math.cos(e) * 0.022), UP, fluff, tip); }
  }
  return m.build();
}

export function detailedNodes(kind: ResourceKind): THREE.BufferGeometry[] {
  if (kind === 'copper' || kind === 'iron' || kind === 'gold' || kind === 'coal' || kind === 'oil') return [ore(kind, 1), ore(kind, 4)];
  if (kind === 'gem') return [gems(2, '#7a3fb0', '#f0c4ff'), gems(5, '#1f8d8b', '#c6fff0')];
  if (kind === 'herb') return [herbs(1, ['#c9a6e8', '#ffffff']), herbs(4, ['#e8b23c', '#fff3b0'])];
  if (kind === 'fiber') return [reeds(1), reeds(5)];
  if (kind === 'wood') return [broadleaf(1, ['#2f5c36', '#569047', '#a3c862'], ['#4b3427', '#8a6750']), layered(2), broadleaf(4, ['#55752f', '#8fae48', '#dbdc7d'], ['#7a7166', '#d9d0c0'])];
  if (kind === 'stone') return [rock(1, ['#6c6f73', '#a3a4a1', '#d0cec6'], ['#b98d4b', '#ffe5a6']), rock(6, ['#636a71', '#949a9d', '#c7ccca'], ['#5f9fb3', '#d6f5f7'])];
  return [berryBush(1), berryBush(5)];
}
