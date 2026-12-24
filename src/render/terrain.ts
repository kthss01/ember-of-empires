import * as THREE from 'three';
import { FACTIONS, GRID, WORLD } from '../sim/config';
import type { Building, GameState, Vec2 } from '../sim/types';
import { BUILDINGS } from '../sim/config';

// 지형 높이는 보기용이다. 게임 규칙은 평면에서 계산한다.
function noise(x: number, z: number): number {
  return Math.sin(x * 0.061 + 1.3) * Math.cos(z * 0.053 - 0.4) + 0.5 * Math.sin(x * 0.13 - z * 0.11 + 2.1) + 0.22 * Math.sin(x * 0.31 + z * 0.27);
}
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export function heightAt(x: number, z: number): number {
  const edge = Math.max(Math.abs(x), Math.abs(z)) + noise(z * 1.7, x * 1.7) * 2.2;
  const shore = smooth(WORLD / 2 - 1, WORLD / 2 + 13, edge);
  return (1.6 + noise(x, z) * 0.75) * (1 - shore) - 3.2 * shore;
}

const MEADOW = new THREE.Color('#8fae5d'), DRY = new THREE.Color('#b9b266'), DEEP = new THREE.Color('#6f9a58');
/** 그 자리 들판의 색. 땅과 풀이 같은 색을 쓴다. */
export function groundTone(x: number, z: number, out: THREE.Color): THREE.Color {
  const n = noise(x * 1.9 + 9, z * 1.9);
  return out.copy(MEADOW).lerp(n > 0 ? DRY : DEEP, Math.min(0.75, Math.abs(n) * 0.55));
}

export class Terrain {
  readonly group = new THREE.Group();
  readonly ground: THREE.Mesh;
  private canvas = document.createElement('canvas');
  private overlay: THREE.CanvasTexture;
  private version = '';

  constructor() {
    const size = WORLD + 44, seg = 136;
    const geo = new THREE.PlaneGeometry(size, size, seg, seg).rotateX(-Math.PI / 2);
    const p = geo.getAttribute('position');
    for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i)));
    const col = new Float32Array(p.count * 3);
    const sand = new THREE.Color('#dcc894'), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      groundTone(x, z, c).lerp(sand, 1 - smooth(0.1, 0.75, p.getY(i)));
      c.offsetHSL(0, 0, Math.sin(x * 12.9 + z * 78.2) * 0.006).toArray(col, i * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    this.ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
    this.ground.receiveShadow = true;

    this.canvas.width = this.canvas.height = GRID * 64;
    this.overlay = new THREE.CanvasTexture(this.canvas);
    this.overlay.colorSpace = THREE.SRGBColorSpace;
    this.overlay.anisotropy = 4;
    const lay = new THREE.PlaneGeometry(WORLD, WORLD, 120, 120).rotateX(-Math.PI / 2);
    const lp = lay.getAttribute('position');
    for (let i = 0; i < lp.count; i++) lp.setY(i, heightAt(lp.getX(i), lp.getZ(i)) + 0.09);
    const land = new THREE.Mesh(lay, new THREE.MeshStandardMaterial({ map: this.overlay, roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    land.renderOrder = 1; land.receiveShadow = true;

    const sea = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4d9aa6', roughness: 0.35, metalness: 0.05 }));
    sea.position.y = -0.35;
    this.group.add(this.ground, land, sea);
  }

  update(state: GameState): void {
    const done = state.buildings.filter(b => b.progress >= 1);
    const version = `${state.tileVersion}:${done.map(b => b.id).join()}`;
    if (version === this.version) return;
    this.version = version;
    const g = this.canvas.getContext('2d')!, S = this.canvas.width;
    g.clearRect(0, 0, S, S);
    drawPaths(g, state, S);
    drawTerritory(g, state, S, 0.07, 5, false);
    this.overlay.needsUpdate = true;
  }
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
