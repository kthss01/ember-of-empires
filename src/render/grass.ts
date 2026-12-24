import * as THREE from 'three';
import { BUILDINGS, WORLD } from '../sim/config';
import { G, groundAt } from '../sim/land';
import type { GameState } from '../sim/types';
import { pebbles } from './nature';
import { groundTone, heightAt, pathSpots, shownLand } from './terrain';

// 들판의 풀과 꽃. 보기용이라 게임 규칙에는 영향이 없다.
const CHUNK = 16, SIDE = Math.ceil(WORLD / CHUNK), PER_CHUNK = 760;
/** 풀이 작아지기 시작하는 거리와 사라지는 거리. 절반은 가까이에만 심어 먼 곳을 가볍게 한다. */
const FAR = [25, 37], NEAR = [11, 20], WILD = [46, 60];
/** 들꽃과 키 큰 풀을 나누는 구역의 크기 */
const PLOT = 40;

const rnd = (n: number, salt: number) => { const v = Math.sin(n * 127.1 + salt * 311.7) * 43758.5453; return v - Math.floor(v); };

/** 잎을 한 장씩 그려 모으는 도구 */
class Leaves {
  private pos: number[] = [];
  private col: number[] = [];
  /** 뿌리에서 끝으로 갈수록 가늘어지며 휘는 잎 */
  blade(x: number, z: number, h: number, w: number, turn: number, bend: number, low: THREE.Color, high: THREE.Color, steps = 2, y0 = 0): this {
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
    const c = Math.cos(a), s = Math.sin(a), p = (out: number, side: number, up: number) => [x + c * out - s * side, y + up, z + s * out + c * side];
    const root = p(0, 0, 0), l = p(len * 0.62, -w, lift * 0.7), r = p(len * 0.62, w, lift * 0.7), tip = p(len, 0, lift);
    for (const [v, k] of [[root, low], [l, high], [r, high], [l, high], [tip, high], [r, high]] as [number[], THREE.Color][]) { this.pos.push(...v); this.col.push(k.r, k.g, k.b); }
    return this;
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = this.pos.length, up = new Float32Array(n);
    for (let i = 1; i < n; i += 3) up[i] = 1; // 모두 위를 보게 해 땅과 같은 밝기로 만든다
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
    return g;
  }
}

const grey = (v: number) => new THREE.Color().setRGB(v, v, v), hex = (c: string) => new THREE.Color(c);

/** 낮은 풀 한 포기. 색은 심는 땅에서 가져온다. */
function turf(seed: number): THREE.BufferGeometry {
  const l = new Leaves();
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + seed, r = 0.05 + rnd(i, seed) * 0.29, k = rnd(i, seed + 5);
    l.blade(Math.cos(a) * r, Math.sin(a) * r, 0.15 + k * 0.19, 0.024 + k * 0.01, a * 1.7, 0.07 + rnd(i, seed + 9) * 0.14, grey(0.74), grey(1.08 + k * 0.3));
  }
  return l.build();
}

/** 이삭이 달린 키 큰 풀숲 */
function tallGrass(): THREE.BufferGeometry {
  const l = new Leaves(), low = hex('#5d7f3b'), high = hex('#b9cb74'), ear = hex('#e0c98a');
  for (let i = 0; i < 17; i++) {
    const a = i * 2.4, r = 0.03 + rnd(i, 2) * 0.13, k = rnd(i, 4);
    l.blade(Math.cos(a) * r, Math.sin(a) * r, 0.38 + k * 0.36, 0.022, a - 1.57, 0.12 + k * 0.24, low, high, 3);
  }
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + 0.4, x = Math.cos(a) * 0.06, z = Math.sin(a) * 0.06, h = 0.74 + rnd(i, 8) * 0.18;
    l.blade(x, z, h, 0.008, a, 0.08, low, high);
    for (let j = 0; j < 5; j++) l.petal(x - Math.sin(a) * 0.075, h * 0.86 + j * 0.032, z + Math.cos(a) * 0.075, j * 2.4, 0.045 - j * 0.004, 0.012, 0.045, ear, ear);
  }
  return l.build();
}

/** 잎과 꽃잎, 꽃술이 있는 들꽃 다섯 송이 */
function flowers(petal: string, tip: string, heart: string, petals: number, spike = false): THREE.BufferGeometry {
  const l = new Leaves(), low = hex('#567a3a'), high = hex('#8fb054'), a0 = hex(petal), a1 = hex(tip), h0 = hex(heart);
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4, r = 0.05 + i * 0.045, x = Math.cos(a) * r, z = Math.sin(a) * r, h = 0.27 + rnd(i, petals) * 0.17;
    l.blade(x, z, h * 1.12, 0.014, a, 0, low, high, 3).blade(x, z, h * 1.12, 0.014, a + 1.57, 0, low, high, 3);
    for (let j = 0; j < 3; j++) l.blade(x, z, 0.13 + j * 0.025, 0.022, a + j * 2.1, 0.13, low, high);
    if (spike) { for (let j = 0; j < 10; j++) l.petal(x, h * 0.62 + j * 0.022, z, j * 2.4, 0.05 - j * 0.0032, 0.017, 0.018, a0, a1); continue; }
    for (let j = 0; j < petals; j++) l.petal(x, h - 0.012, z, (j / petals) * 6.283 + i, 0.082, 0.029, 0.026, a0, a1);
    for (let j = 0; j < 3; j++) l.petal(x, h - 0.002, z, j * 2.1, 0.03, 0.022, 0.016, h0, h0);
  }
  return l.build();
}

/** 바람에 흔들리고, 멀어지면 땅으로 스며들 듯 작아지는 재질 */
function windy(shared: { uTime: { value: number }; uLook: { value: THREE.Vector3 } }, fade: number, reach: number): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, shared, { uFade: { value: new THREE.Vector2(fade, reach) } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec3 uLook; uniform vec2 uFade;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 root = instanceMatrix[3].xyz;
        transformed *= 1.0 - smoothstep(uFade.x, uFade.y, distance(root.xz, uLook.xz));
        float gust = sin(uTime * 1.5 + root.x * 0.32 + root.z * 0.22) + 0.45 * sin(uTime * 3.7 + root.x * 1.1 - root.z * 0.9);
        float reachUp = transformed.y * transformed.y;
        mat3 turn = mat3(instanceMatrix);
        transformed += transpose(turn) * vec3(1.0, 0.0, 0.45) * gust * reachUp * 0.42 / dot(turn[0], turn[0]);`);
    // 뒷면도 같은 밝기로 보이게 한다.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
  };
  return mat;
}

interface Patch { mesh: THREE.InstancedMesh; reach: number; half: number; x: number; z: number; key: string; spots: Spot[] }
interface Clear { x: number; z: number; r: number }
const away = (p: { x: number; z: number; half: number }, look: THREE.Vector3) => Math.hypot(Math.max(0, Math.abs(p.x - look.x) - p.half), Math.max(0, Math.abs(p.z - look.z) - p.half));
interface Spot { x: number; z: number; turn: number; size: number; tone: THREE.Color | null }
/** 칸의 종류마다 풀이 자라는 정도 */
const LUSH: number[] = [];
LUSH[G.field] = 1; LUSH[G.forest] = 0.5; LUSH[G.rock] = 0.13; LUSH[G.hill] = 0.22; LUSH[G.shore] = 0.06; LUSH[G.road] = 0.05; LUSH[G.bridge] = LUSH[G.ford] = LUSH[G.water] = LUSH[G.cliff] = 0;
const lushAt = (x: number, z: number): number => LUSH[groundAt(shownLand(), { x, z })];

export class Grass {
  readonly group = new THREE.Group();
  private shared = { uTime: { value: 0 }, uLook: { value: new THREE.Vector3() } };
  /** 낮은 풀은 가까운 구역만 심고 멀어지면 치운다. 들꽃과 키 큰 풀은 자리를 미리 정해 둔다. */
  private plots = new Map<number, Patch[]>();
  private wild: Patch[] = [];
  private waiting: Patch[] = [];
  private clear: Clear[] = [];
  private key = '';
  private layers = [FAR, NEAR].map(([a, b]) => ({ mat: windy(this.shared, a, b), reach: b }));
  private stones = pebbles();
  private wide = windy(this.shared, WILD[0], WILD[1]);
  private kinds = [turf(1), turf(4)];
  private sets: [THREE.BufferGeometry, number, number, number][] = [
    [tallGrass(), 3200, 7, 0.4], [flowers('#f6d9e0', '#ffffff', '#f0b93c', 7), 900, 5, 0.9], [flowers('#e98f35', '#ffd05e', '#9a5426', 6), 760, 5, 0.2], [flowers('#7d5bb5', '#c3a2ea', '#ffffff', 0, true), 760, 6, 0.4], [flowers('#d8503f', '#f58a6b', '#4a2c2a', 5), 460, 4, 0.9],
  ];

  constructor(private solid: THREE.Material) {}

  /** 새 땅에 맞춰 처음부터 다시 심는다. */
  use(): void {
    for (const p of [...this.wild, ...[...this.plots.values()].flat()]) this.drop(p);
    this.plots.clear(); this.wild = []; this.waiting = []; this.key = '';
    // 마지막은 자갈이다. 풀처럼 구역으로 나누어 가까운 곳만 그린다.
    const sets: [THREE.BufferGeometry, number, number, number, THREE.Material][] = [...this.sets.map(([g, ...rest]) => [g, ...rest, this.wide] as [THREE.BufferGeometry, number, number, number, THREE.Material]), [this.stones, 900, 6, 0.04, this.solid]];
    sets.forEach(([geo, count, group, need, mat], kind) => {
      const plots = new Map<string, Spot[]>(), salt = kind * 13 + 20, middle = (v: number) => (Math.floor(v / PLOT) + 0.5) * PLOT;
      for (let i = 0; i < count; i++) { // 몇 포기씩 모여 자란다
        const c = Math.floor(i / group), a = rnd(i, salt) * 6.283, d = Math.sqrt(rnd(i, salt + 1)) * 1.9;
        const x = (rnd(c, salt + 2) - 0.5) * (WORLD - 6) + Math.cos(a) * d, z = (rnd(c, salt + 3) - 0.5) * (WORLD - 6) + Math.sin(a) * d;
        if (lushAt(x, z) < need) continue;
        const key = `${middle(x)},${middle(z)}`;
        if (!plots.has(key)) plots.set(key, []);
        plots.get(key)!.push({ x, z, turn: a, size: 0.8 + rnd(i, salt + 4) * 0.5, tone: null });
      }
      for (const [key, spots] of plots) { const [x, z] = key.split(',').map(Number); this.wild.push(this.patch(geo, mat, spots, x, z, WILD[1], PLOT / 2)); }
    });
  }

  /** 한 구역의 낮은 풀을 고른다. */
  private sow(i: number): Patch[] {
    const x = ((i % SIDE) + 0.5) * CHUNK - WORLD / 2, z = (Math.floor(i / SIDE) + 0.5) * CHUNK - WORLD / 2, halves: Spot[][] = [[], []];
    for (let j = 0; j < PER_CHUNK; j++) {
      const n = i * PER_CHUNK + j, px = x + (rnd(n, 1) - 0.5) * CHUNK, pz = z + (rnd(n, 2) - 0.5) * CHUNK, lush = lushAt(px, pz);
      // 군데군데 성기게 비워 풀이 뭉쳐 자란 듯 보이게 한다.
      const thick = 0.5 + 0.5 * Math.sin(px * 0.42 + Math.sin(pz * 0.31) * 2) * Math.cos(pz * 0.37 + px * 0.13);
      if (!lush || rnd(n, 3) > (0.5 + thick * 0.65) * lush) continue;
      halves[j % 2].push({ x: px, z: pz, turn: rnd(n, 4) * 6.283, size: 0.7 + thick * 0.4 + rnd(n, 5) * 0.35, tone: groundTone(px, pz, new THREE.Color()) });
    }
    return this.layers.map((l, k) => this.patch(this.kinds[(i + k) % 2], l.mat, halves[k], x, z, l.reach, CHUNK / 2));
  }
  private patch(geo: THREE.BufferGeometry, mat: THREE.Material, spots: Spot[], x: number, z: number, reach: number, half: number): Patch {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, spots.length));
    mesh.receiveShadow = true; mesh.count = 0;
    this.group.add(mesh);
    return { mesh, reach, half, x, z, key: '-', spots };
  }
  private drop(p: Patch): void { this.group.remove(p.mesh); p.mesh.dispose(); p.spots = []; }

  update(state: GameState, look: THREE.Vector3, time: number): void {
    this.shared.uTime.value = time; this.shared.uLook.value.copy(look);
    const key = state.buildings.map(b => `${b.id}${b.progress >= 1 ? '!' : ''}`).join(), first = !this.key;
    if (key !== this.key) this.replan(state, look, key);
    // 걸어가는 쪽의 구역을 미리 심고, 지나온 구역은 치운다.
    const cx = Math.floor((look.x + WORLD / 2) / CHUNK), cz = Math.floor((look.z + WORLD / 2) / CHUNK), r = Math.ceil((FAR[1] + 10) / CHUNK);
    for (const [i, list] of this.plots) if (away(list[0], look) > FAR[1] + 28) { list.forEach(p => this.drop(p)); this.plots.delete(i); }
    const from = performance.now(), busy = () => !first && performance.now() - from > 2;
    for (let z = Math.max(0, cz - r); z <= Math.min(SIDE - 1, cz + r); z++) for (let x = Math.max(0, cx - r); x <= Math.min(SIDE - 1, cx + r); x++) {
      const i = z * SIDE + x;
      if (this.plots.has(i) || busy() || away({ x: (x + 0.5) * CHUNK - WORLD / 2, z: (z + 0.5) * CHUNK - WORLD / 2, half: CHUNK / 2 }, look) > FAR[1] + 8) continue;
      const list = this.sow(i);
      this.plots.set(i, list); list.forEach(p => this.plant(p));
    }
    // 한꺼번에 다시 심으면 화면이 잠깐 멈추므로 가까운 곳부터 조금씩 심는다.
    while (this.waiting.length && !busy()) this.plant(this.waiting.pop()!);
    for (const c of this.wild) c.mesh.visible = away(c, look) < c.reach;
    for (const list of this.plots.values()) for (const c of list) c.mesh.visible = away(c, look) < c.reach;
  }

  private replan(state: GameState, look: THREE.Vector3, key: string): void {
    this.key = key;
    // 건물이 들어선 자리와 흙길의 풀은 치운다.
    this.clear = [...state.buildings.map(b => ({ x: b.pos.x, z: b.pos.z, r: BUILDINGS[b.type].radius + 0.75 })), ...pathSpots(state)];
    this.waiting = [...this.wild, ...[...this.plots.values()].flat()].sort((a, b) => away(b, look) - away(a, look));
  }

  private plant(p: Patch): void {
    if (!p.spots.length) return;
    const room = p.half + 2; // 포기가 구역 밖으로 조금 나갈 수 있다
    const clear = this.clear.filter(s => Math.abs(s.x - p.x) < room + s.r && Math.abs(s.z - p.z) < room + s.r), key = clear.map(s => `${s.x.toFixed(1)},${s.z.toFixed(1)}`).join();
    if (key === p.key) return;
    p.key = key;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3();
    let n = 0;
    for (const s of p.spots) {
      if (clear.some(c => (c.x - s.x) ** 2 + (c.z - s.z) ** 2 < c.r * c.r)) continue;
      p.mesh.setMatrixAt(n, m.compose(at.set(s.x, heightAt(s.x, s.z) - 0.03, s.z), q.setFromAxisAngle(up, s.turn), size.setScalar(s.size)));
      if (s.tone) p.mesh.setColorAt(n, s.tone);
      n++;
    }
    p.mesh.count = n;
    p.mesh.instanceMatrix.needsUpdate = true;
    if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true;
    p.mesh.computeBoundingSphere();
  }
}
