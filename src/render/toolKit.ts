import * as THREE from 'three';
import type { WeaponKind } from '../sim/types';
import { blend, GLOW, METAL, SkinKit, SOFT } from './rig';
import { ball, facet } from './sculpt';

// 손에 드는 것들. 손아귀가 원점이고 자루는 z+로 뻗으며, 날은 y- 쪽을 본다.
// 단계가 오르면 돌과 끈에서 청동, 강철로 바뀐다. 0단계는 장비 없이 주워 쓰는 막대와 돌이다.
export type ToolKind = 'axe' | 'pick' | 'hammer' | WeaponKind;
export interface ToolModel { geo: THREE.BufferGeometry; /** 두 손으로 쥘 때 왼손이 잡는 자리. 한 손 도구는 null */ support: number | null }

export const WOOD = ['#8a6243', '#80593a', '#6f4a33', '#5e3b29'], STONE = '#8d9093', FLINT = '#565c63', CORD = '#d6c39a';
export const METALS = ['', '', '#c98a48', '#b9c3ca'], EDGES = ['', '', '#e0b06a', '#e4ebef'];
/** 등급을 알리는 색 끈: 일반은 없고 고급, 희귀, 최고급 */
export const GRADE = ['', '#8fd16a', '#6fb4ff', '#ffb347'];

export const rod = (z0: number, z1: number, r0: number, r1 = r0, sides = 6) => new THREE.CylinderGeometry(r1, r0, z1 - z0, sides).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2);
export const wrap = (z: number, r: number, thick = 0.005) => new THREE.TorusGeometry(r, thick, 4, 8).translate(0, 0, z);
/** 날처럼 납작한 판. 점은 [z, y]이고 가장자리를 얇게 깎는다. */
export function plate(points: [number, number][], thick: number, bevel = 0.012): THREE.BufferGeometry {
  const s = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: thick * 0.3, bevelEnabled: true, bevelThickness: thick * 0.35, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1 });
  g.deleteAttribute('uv');
  return facet(g.translate(0, 0, -thick * 0.15).rotateY(-Math.PI / 2));
}
export const rock = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, turn = 0) => facet(new THREE.DodecahedronGeometry(r, 0).rotateZ(turn).scale(sx, sy, sz).translate(x, y, z));

/** 도구 하나를 만드는 틀. 단계(tier)에 맞는 쇠 색과 재질을 고른다. */
export class Maker {
  k = new SkinKit();
  constructor(readonly tier: number, readonly grade: number) {}
  get metal(): string { return METALS[this.tier]; }
  get edge(): string { return EDGES[this.tier]; }
  soft(g: THREE.BufferGeometry, color: string): this { this.k.add(g, color, 'root', SOFT); return this; }
  /** 쇠붙이. 돌 단계까지는 빛나지 않는다. */
  hard(g: THREE.BufferGeometry, color: string): this { this.k.add(g, color, 'root', this.tier > 1 ? METAL : SOFT); return this; }
  /** 나무 자루와 손잡이 감개, 등급 끈 */
  shaft(z0: number, z1: number, r: number, mark = z1 * 0.45): this {
    this.soft(rod(z0, z1, r * 1.08, r * 0.92), WOOD[this.tier]).soft(rod(-0.055, 0.055, r + 0.003, r + 0.003, 7), this.tier ? blend(WOOD[this.tier], '#2a2030', 0.35) : WOOD[0]);
    if (this.tier === 3) this.hard(rod(z0 - 0.012, z0 + 0.02, r * 1.3, r * 1.15), this.metal);
    if (this.grade > 0) for (let i = 0; i < this.grade; i++) this.soft(wrap(mark + i * 0.02, r + 0.003, 0.006), GRADE[this.grade]);
    if (this.grade === 3) this.k.add(ball(0.012, 0, r + 0.012, mark - 0.03, 1, 1, 1, 6), '#ffd27a', 'root', GLOW);
    return this;
  }
  /** 돌머리를 자루에 묶은 끈 */
  lash(z: number, r: number): this { for (const d of [-0.022, 0, 0.022]) this.soft(wrap(z + d, r + 0.004, 0.006), CORD); return this; }
}

/** 활의 끝과 시위가 걸리는 자리 */
export const BOW = { tipY: 0.13, tipZ: 0.6 };
