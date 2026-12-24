import * as THREE from 'three';
import { FACTIONS, GRID, WORLD } from '../sim/config';
import { G, heightOf, landOf, WATER, type Land } from '../sim/land';
import type { Building, GameState, Vec2 } from '../sim/types';
import { BUILDINGS } from '../sim/config';
import { bridges, stepping } from './crossings';

// 땅의 높이와 물은 규칙(sim/land.ts)이 정한다. 여기서는 그대로 그리기만 한다.
let land: Land | null = null;
/** 지금 화면에 그리는 땅 */
export const shownLand = (): Land => (land ??= landOf({}));
export const heightAt = (x: number, z: number): number => heightOf(shownLand(), x, z);

const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
function noise(x: number, z: number): number {
  return Math.sin(x * 0.061 + 1.3) * Math.cos(z * 0.053 - 0.4) + 0.5 * Math.sin(x * 0.13 - z * 0.11 + 2.1) + 0.22 * Math.sin(x * 0.31 + z * 0.27);
}

const C = (hex: string) => new THREE.Color(hex);
const MEADOW = C('#8fae5d'), DRY = C('#b9b266'), DEEP = C('#6f9a58'), MOSS = C('#5f8648'), LEAF = C('#7b8a4b'), GRAVEL = C('#ab9c7c'), LICHEN = C('#93976f'), EARTH = C('#b98f5e'), SAND = C('#dcc894'), ROAD = C('#cbb083'), BED = C('#8d9070');
/** 칸의 종류마다 [바탕색, 섞는 색, 들판 색이 남는 정도] */
const TONES: [THREE.Color, THREE.Color, number][] = [];
TONES[G.field] = [MEADOW, MEADOW, 1]; TONES[G.forest] = [MOSS, LEAF, 0.12]; TONES[G.rock] = [GRAVEL, LICHEN, 0.18]; TONES[G.hill] = [EARTH, LICHEN, 0.15]; TONES[G.shore] = [SAND, SAND, 0.12];
TONES[G.road] = [ROAD, ROAD, 0.12]; TONES[G.bridge] = [ROAD, ROAD, 0]; TONES[G.ford] = [SAND, BED, 0]; TONES[G.water] = [BED, SAND, 0]; TONES[G.cliff] = [LICHEN, GRAVEL, 0.35];
const half = new THREE.Color();
/** 그 자리 땅의 색. 땅과 풀이 같은 색을 쓴다. */
export function groundTone(x: number, z: number, out: THREE.Color): THREE.Color {
  const l = shownLand(), n = noise(x * 1.9 + 9, z * 1.9), px = Math.min(WORLD - 1.001, Math.max(0, x + WORLD / 2 - 0.5)), pz = Math.min(WORLD - 1.001, Math.max(0, z + WORLD / 2 - 0.5)), i = px | 0, j = pz | 0, u = px - i, v = pz - j;
  let r = 0, g = 0, b = 0;
  half.copy(MEADOW).lerp(n > 0 ? DRY : DEEP, Math.min(0.75, Math.abs(n) * 0.55));
  for (let k = 0; k < 4; k++) { // 이웃한 칸의 색을 부드럽게 잇는다.
    const w = (k & 1 ? u : 1 - u) * (k > 1 ? v : 1 - v), [a, c, keep] = TONES[l.kind[(j + (k >> 1)) * WORLD + i + (k & 1)]], m = Math.min(1, Math.abs(n) * 0.8);
    r += w * ((a.r + (c.r - a.r) * m) * (1 - keep) + half.r * keep); g += w * ((a.g + (c.g - a.g) * m) * (1 - keep) + half.g * keep); b += w * ((a.b + (c.b - a.b) * m) * (1 - keep) + half.b * keep);
  }
  return out.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
}

/** 땅을 나눠 그리는 덩이의 크기와, 거리마다 쓰는 점의 간격(m) */
const CHUNK = 32, EDGE = 192, STEPS = [1, 2, 4], REACH = [44, 130];
interface Chunk { mesh: THREE.Mesh; x: number; z: number; shapes: (THREE.BufferGeometry | null)[]; level: number }

export class Terrain {
  readonly group = new THREE.Group();
  private canvas = document.createElement('canvas');
  private overlay: THREE.CanvasTexture;
  private material: THREE.MeshStandardMaterial;
  private water: THREE.MeshStandardMaterial;
  private time = { value: 0 };
  private chunks: Chunk[] = [];
  private built: Land | null = null;
  private version = '';

  constructor() {
    this.canvas.width = this.canvas.height = GRID * 96;
    this.overlay = new THREE.CanvasTexture(this.canvas);
    this.overlay.colorSpace = THREE.SRGBColorSpace; this.overlay.anisotropy = 4; this.overlay.flipY = false;
    this.material = this.soil(); this.water = this.stream();
  }

  /** 새 판의 땅으로 바꾼다. 이미 그 땅이면 아무 일도 하지 않고 false를 돌려준다. */
  use(next: Land): boolean {
    if (this.built === next) return false;
    this.built = land = next; this.version = '';
    this.group.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    for (const c of this.chunks) for (const g of c.shapes) g?.dispose();
    this.group.clear(); this.chunks = [];
    for (let z = -EDGE; z < EDGE; z += CHUNK) for (let x = -EDGE; x < EDGE; x += CHUNK) {
      const far = patch(x, z, STEPS[2]), mesh = new THREE.Mesh(far, this.material);
      mesh.receiveShadow = true;
      this.chunks.push({ mesh, x: x + CHUNK / 2, z: z + CHUNK / 2, shapes: [null, null, far], level: 2 });
      this.group.add(mesh);
    }
    const river = new THREE.Mesh(waterSurface(next), this.water); river.renderOrder = 1; river.receiveShadow = true; this.group.add(river);
    // 맵 둘레의 먼바다. 물속이 비치지 않으므로 단단하게 그린다.
    const seaMat = new THREE.MeshStandardMaterial({ color: '#4794a3', roughness: 0.35, metalness: 0.05 }), OUT = 760, wide = OUT - EDGE;
    for (const [w, d, x, z] of [[OUT * 2, wide, 0, EDGE + wide / 2], [OUT * 2, wide, 0, -EDGE - wide / 2], [wide, EDGE * 2, EDGE + wide / 2, 0], [wide, EDGE * 2, -EDGE - wide / 2, 0]]) {
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2).translate(x, WATER, z), seaMat); this.group.add(sea);
    }
    const wood = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true });
    for (const g of [bridges(next), stepping(next)]) { const m = new THREE.Mesh(g, wood); m.castShadow = m.receiveShadow = true; this.group.add(m); }
    return true;
  }

  /** look에서 가까운 덩이는 촘촘하게, 먼 덩이는 성기게 그린다. */
  update(state: GameState, look: THREE.Vector3, clock: number): void {
    this.time.value = clock;
    let made = 0;
    for (const c of this.chunks) {
      const away = Math.hypot(Math.max(0, Math.abs(c.x - look.x) - CHUNK / 2), Math.max(0, Math.abs(c.z - look.z) - CHUNK / 2)), slack = c.level < 2 ? 6 : 0;
      const level = away < REACH[0] + (c.level === 0 ? slack : 0) ? 0 : away < REACH[1] + slack ? 1 : 2;
      if (level === c.level) continue;
      // 새 모양은 한 장면에 몇 개씩만 만들어 화면이 멈추지 않게 한다. 바로 곁은 기다리지 않는다.
      if (!c.shapes[level]) { if (made >= 2 && away > 12) continue; c.shapes[level] = patch(c.x - CHUNK / 2, c.z - CHUNK / 2, STEPS[level]); made++; }
      c.mesh.geometry = c.shapes[level]!; c.level = level;
    }
    const done = state.buildings.filter(b => b.progress >= 1);
    const version = `${state.tileVersion}:${done.map(b => b.id).join()}`;
    if (version === this.version) return;
    this.version = version;
    const g = this.canvas.getContext('2d')!, S = this.canvas.width;
    g.clearRect(0, 0, S, S);
    drawPaths(g, state, S);
    drawTerritory(g, state, S, 0.07, 4, false);
    this.overlay.needsUpdate = true;
  }

  /** 흙. 가파른 곳은 지층이 보이는 바위로 바뀌고, 흙길과 영토의 금을 한 번에 입힌다. */
  private soil(): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { uLay: { value: this.overlay } });
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSpot; varying float vFlat;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position; vFlat = normal.y;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uLay; varying vec3 vSpot; varying float vFlat; float crag;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float grain = sin(vSpot.x * 1.7 + sin(vSpot.z * 1.3) * 1.6) * sin(vSpot.z * 1.9 + sin(vSpot.x * 0.9) * 1.4);
          crag = smoothstep(0.84, 0.7, vFlat + grain * 0.035);
          // 삼각형마다 조금 다른 색이라 깎인 돌처럼 보인다.
          vec3 facet = normalize(cross(dFdx(vSpot), dFdy(vSpot)));
          float layer = sin(vSpot.y * 1.5 + sin(vSpot.x * 0.21 + vSpot.z * 0.17) * 1.6), chip = sin(facet.x * 9.0 + facet.z * 13.0 + facet.y * 7.0);
          vec3 stone = mix(vec3(0.37, 0.31, 0.24), vec3(0.2, 0.165, 0.135), 0.42 + 0.17 * smoothstep(-0.25, 0.25, layer) + 0.3 * chip);
          stone = mix(stone, vec3(0.5, 0.45, 0.37), smoothstep(5.0, 13.0, vSpot.y) * 0.6);
          diffuseColor.rgb *= 1.0 + grain * 0.035;
          diffuseColor.rgb = mix(diffuseColor.rgb, stone, crag);
          diffuseColor.rgb *= mix(0.62, 1.0, smoothstep(${(WATER - 0.12).toFixed(2)}, ${(WATER + 0.3).toFixed(2)}, vSpot.y));
          vec4 lay = texture2D(uLay, vSpot.xz / ${WORLD.toFixed(1)} + 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, lay.rgb, lay.a * step(abs(vSpot.x), ${(WORLD / 2).toFixed(1)}) * step(abs(vSpot.z), ${(WORLD / 2).toFixed(1)}));`)
        // 바위는 면이 각지게 보이도록 삼각형마다 한 방향으로 비춘다.
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (crag > 0.0) normal = normalize(mix(normal, normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), crag));');
    };
    return mat;
  }
  /** 얕으면 바닥이 비치고 깊으면 짙은 물. 잔물결이 천천히 흐른다. */
  private stream(): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.3, metalness: 0.05, depthWrite: false });
    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { uTime: this.time });
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSpot;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSpot = position.xz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime; varying vec2 vSpot;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          float rip = sin(vSpot.x * 1.3 + vSpot.y * 0.7 + uTime * 0.9 + sin(vSpot.y * 0.8 - uTime * 0.5) * 1.4) * sin(vSpot.y * 1.7 - vSpot.x * 0.5 - uTime * 0.7);
          diffuseColor.rgb += smoothstep(0.55, 0.95, rip) * 0.07;`)
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + vec3(rip * 0.05, 0.0, cos(vSpot.x * 1.9 + uTime) * 0.03));');
    };
    return mat;
  }
}

/** 땅 한 덩이. 둘레에 치마를 달아 촘촘함이 다른 덩이 사이의 틈을 가린다. */
function patch(x0: number, z0: number, step: number): THREE.BufferGeometry {
  const l = shownLand(), n = CHUNK / step, row = n + 1, count = row * row + n * 4, pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), col = new Float32Array(count * 3), c = new THREE.Color(), e = step * 0.5 + 0.25, h = (x: number, z: number) => heightOf(l, x, z, l.bed);
  for (let j = 0; j < row; j++) for (let i = 0; i < row; i++) {
    const x = x0 + i * step, z = z0 + j * step, k = (j * row + i) * 3, nx = h(x - e, z) - h(x + e, z), nz = h(x, z - e) - h(x, z + e), y = h(x, z), d = Math.hypot(nx, 2 * e, nz);
    pos[k] = x; pos[k + 1] = y; pos[k + 2] = z; nor[k] = nx / d; nor[k + 1] = (2 * e) / d; nor[k + 2] = nz / d;
    groundTone(x, z, c).lerp(SAND, (1 - smooth(WATER, WATER + 0.7, y)) * 0.75).multiplyScalar(1 + Math.sin(x * 12.9 + z * 78.2) * 0.02).toArray(col, k);
  }
  const index: number[] = [], rim: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * row + i; index.push(a, a + row, a + 1, a + 1, a + row, a + row + 1); }
  for (let i = 0; i < n; i++) rim.push(i);
  for (let i = 0; i < n; i++) rim.push(i * row + n);
  for (let i = n; i > 0; i--) rim.push(n * row + i);
  for (let i = n; i > 0; i--) rim.push(i * row);
  rim.forEach((v, i) => {
    const low = row * row + i, next = row * row + ((i + 1) % rim.length), w = rim[(i + 1) % rim.length];
    for (let k = 0; k < 3; k++) { pos[low * 3 + k] = pos[v * 3 + k] - (k === 1 ? step * 0.7 : 0); nor[low * 3 + k] = nor[v * 3 + k]; col[low * 3 + k] = col[v * 3 + k]; }
    index.push(v, w, low, w, next, low);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(index);
  g.computeBoundingSphere();
  return g;
}

/** 물이 있는 곳에만 까는 수면. 깊이에 따라 색과 비침을 정한다. */
function waterSurface(l: Land): THREE.BufferGeometry {
  const step = 2, n = (EDGE * 2) / step, row = n + 1, deep = new Float32Array(row * row), pos: number[] = [], col: number[] = [], index: number[] = [], id = new Int32Array(row * row).fill(-1);
  for (let j = 0; j < row; j++) for (let i = 0; i < row; i++) deep[j * row + i] = WATER - heightOf(l, i * step - EDGE, j * step - EDGE, l.bed);
  const pale = C('#8fcfc6'), blue = C('#4794a3'), c = new THREE.Color();
  const point = (k: number): number => {
    if (id[k] >= 0) return id[k];
    const d = deep[k], t = smooth(0.1, 1.5, d);
    pos.push((k % row) * step - EDGE, WATER, Math.floor(k / row) * step - EDGE); c.copy(pale).lerp(blue, t); col.push(c.r, c.g, c.b, 0.38 + 0.57 * t);
    return (id[k] = pos.length / 3 - 1);
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * row + i, q = [a, a + 1, a + row, a + row + 1];
    if (q.every(k => deep[k] < -0.35)) continue;
    const [p0, p1, p2, p3] = q.map(point);
    index.push(p0, p2, p1, p1, p2, p3);
  }
  const g = new THREE.BufferGeometry(), up = new Float32Array(pos.length);
  for (let i = 1; i < up.length; i += 3) up[i] = 1;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(up, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(index);
  return g;
}

/** 거점에서 건물로 가는 길이 휘는 지점 */
function bendOf(b: Building, hall: Building): Vec2 {
  const bend = ((b.id % 5) - 2) * 0.07;
  return { x: (b.pos.x + hall.pos.x) / 2 - (hall.pos.z - b.pos.z) * bend, z: (b.pos.z + hall.pos.z) / 2 + (hall.pos.x - b.pos.x) * bend };
}
const hallOf = (state: GameState, b: Building) => state.buildings.find(h => h.civId === b.civId && h.type === 'hall');

/** 흙길이 지나는 자리. 여기에는 풀을 심지 않는다. */
export function pathSpots(state: GameState): { x: number; z: number; r: number }[] {
  const out: { x: number; z: number; r: number }[] = [];
  for (const b of state.buildings) {
    const hall = hallOf(state, b);
    if (b.progress < 1 || b.type === 'wall' || !hall || hall === b) continue;
    const c = bendOf(b, hall), steps = Math.ceil(Math.hypot(hall.pos.x - b.pos.x, hall.pos.z - b.pos.z) / 0.8);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, u = 1 - t;
      out.push({ x: u * u * hall.pos.x + 2 * u * t * c.x + t * t * b.pos.x, z: u * u * hall.pos.z + 2 * u * t * c.z + t * t * b.pos.z, r: 0.85 });
    }
  }
  return out;
}

/** 사람이 오간 자리에 흙길과 마당이 생긴다. */
function drawPaths(g: CanvasRenderingContext2D, state: GameState, S: number): void {
  const p = (v: number) => (v / WORLD + 0.5) * S, u = S / WORLD;
  g.lineCap = 'round';
  for (const b of state.buildings) {
    if (b.progress < 1 || b.type === 'wall') continue;
    const hall = hallOf(state, b);
    const r = BUILDINGS[b.type].radius, x = p(b.pos.x), y = p(b.pos.z);
    const spot = g.createRadialGradient(x, y, r * u * 0.7, x, y, r * u * 1.55);
    spot.addColorStop(0, 'rgb(196 164 112 / .85)'); spot.addColorStop(0.6, 'rgb(190 164 108 / .5)'); spot.addColorStop(1, 'rgb(180 164 100 / 0)');
    g.fillStyle = spot; g.beginPath(); g.arc(x, y, r * u * 1.55, 0, 7); g.fill();
    if (!hall || hall === b) continue;
    const hx = p(hall.pos.x), hy = p(hall.pos.z), c = bendOf(b, hall), cx = p(c.x), cy = p(c.z);
    for (const [w, a] of [[2.5, 0.22], [1.8, 0.4], [1.15, 0.55]]) {
      g.strokeStyle = `rgb(200 169 118 / ${a})`; g.lineWidth = w * u; g.beginPath(); g.moveTo(hx, hy); g.quadraticCurveTo(cx, cy, x, y); g.stroke();
    }
  }
}

/** 땅 위와 지휘 지도에서 같은 방식으로 영토를 그린다. */
export function drawTerritory(g: CanvasRenderingContext2D, state: GameState, size: number, fill: number, line: number, clear = true): void {
  const s = size / GRID;
  if (clear) g.clearRect(0, 0, size, size);
  const at = (x: number, z: number) => (x < 0 || z < 0 || x >= GRID || z >= GRID ? -1 : state.tiles[z * GRID + x]);
  for (let z = 0; z < GRID; z++) for (let x = 0; x < GRID; x++) {
    const o = at(x, z);
    if (o < 0) continue;
    g.fillStyle = g.strokeStyle = FACTIONS[state.civs[o].factionId].color;
    g.globalAlpha = fill; g.fillRect(x * s, z * s, s, s);
    g.globalAlpha = 0.9; g.lineWidth = line; g.beginPath();
    const i = line / 2, x0 = x * s + i, x1 = (x + 1) * s - i, z0 = z * s + i, z1 = (z + 1) * s - i;
    if (at(x, z - 1) !== o) { g.moveTo(x0, z0); g.lineTo(x1, z0); }
    if (at(x, z + 1) !== o) { g.moveTo(x0, z1); g.lineTo(x1, z1); }
    if (at(x - 1, z) !== o) { g.moveTo(x0, z0); g.lineTo(x0, z1); }
    if (at(x + 1, z) !== o) { g.moveTo(x1, z0); g.lineTo(x1, z1); }
    g.stroke();
  }
  g.globalAlpha = 1;
}
