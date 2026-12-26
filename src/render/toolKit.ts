import * as THREE from 'three';
import type { WeaponKind } from '../sim/types';
import { blend, GLOW, METAL, SkinKit, SOFT } from './rig';
import { ball, facet } from './sculpt';

// 손에 드는 것들. 손아귀가 원점이고 자루는 z+로 뻗으며, 날은 y- 쪽을 본다.
// 단계가 오르면 돌과 끈에서 청동, 강철로 바뀐다. 0단계는 장비 없이 주워 쓰는 막대와 돌이다.
// 4단계(굴뚝)는 공장에서 찍어 낸 검푸른 쇠와 칠한 나무, 5단계(번갯불)는 덧칠한 합금과 수지다.
// 총과 쇠뇌는 +z 끝이 총구이고 y+가 위(가늠쇠 쪽), y-가 아래(방아쇠와 탄창 쪽)다.
export type ToolKind = 'axe' | 'pick' | 'hammer' | WeaponKind;
export interface ToolModel {
  geo: THREE.BufferGeometry;
  /** 두 손으로 쥘 때 왼손이 잡는 자리. 한 손 도구는 null */
  support: number | null;
  /** 총구의 자리 [y, z]. 총검처럼 총구보다 앞으로 나간 것이 달린 총만 준다. 없으면 +z 끝이 총구다. */
  muzzle?: [number, number];
  /** 탄창을 뺀 모습. 다시 잴 때 탄창 조각(arms.ts의 magazineModel)과 함께 쓴다. 쇠뇌는 쏘고 나서 시위가 풀린 모습, 돌팔매는 돌이 떠난 빈 주머니(곧게 뻗은 모습)다. */
  bare?: THREE.BufferGeometry;
  /** 쇠뇌의 시위는 걸었지만 살은 아직 메기지 않은 모습 */
  half?: THREE.BufferGeometry;
  /** 쓰지 않을 때 힘없이 늘어뜨린 모습. 돌팔매는 돌리지 않는 동안의 모습이고(geo는 돌리는 동안 팽팽하게 뻗은 모습), 도리깨는 등에 멨을 때 추가 아래로 늘어진 모습이다. */
  slack?: THREE.BufferGeometry;
  /** 받침다리를 땅에 세워 놓고 쏠 때 쓰는 것(기관총): 다리를 뺀 총(geo), 탄창까지 뺀 총(bare), 다리가 물린 자리 [y, z]. 세운 다리는 arms.ts의 restModel로 따로 그린다. */
  prop?: { geo: THREE.BufferGeometry; bare: THREE.BufferGeometry; at: [number, number] };
}

export const WOOD = ['#8a6243', '#80593a', '#6f4a33', '#5e3b29', '#7b4a2b', '#5d6253'], STONE = '#8d9093', FLINT = '#565c63', CORD = '#d6c39a';
export const METALS = ['', '', '#c98a48', '#b9c3ca', '#74808e', '#5a626b'], EDGES = ['', '', '#e0b06a', '#e4ebef', '#d5dde3', '#cbd3d8'];
/** 굴뚝과 번갯불의 재료: 놋쇠, 검푸르게 입힌 쇠, 기름 먹인 가죽, 수지(검회색과 풀빛), 고무 */
export const BRASS = '#c9a04a', BLUED = '#56616d', OILED = '#4a3526', RESIN = '#4b5158', OLIVE = '#5f6650', RUBBER = '#393d42', BORE = '#2b2a2c';
/** 등급을 알리는 색 끈: 일반은 없고 고급, 희귀, 최고급 */
export const GRADE = ['', '#8fd16a', '#6fb4ff', '#ffb347'];

export const rod = (z0: number, z1: number, r0: number, r1 = r0, sides = 6) => new THREE.CylinderGeometry(r1, r0, z1 - z0, sides).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2);
export const wrap = (z: number, r: number, thick = 0.005) => new THREE.TorusGeometry(r, thick, 4, 8).translate(0, 0, z);
/** 날처럼 납작한 판. 점은 [z, y]이고 가장자리를 얇게 깎는다. holes는 뚫린 구멍들이다. */
export function plate(points: [number, number][], thick: number, bevel = 0.012, holes: [number, number][][] = []): THREE.BufferGeometry {
  const s = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([z, y]) => new THREE.Vector2(z, y))));
  const g = new THREE.ExtrudeGeometry(s, { depth: thick * 0.3, bevelEnabled: true, bevelThickness: thick * 0.35, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 1 });
  g.deleteAttribute('uv');
  return facet(g.translate(0, 0, -thick * 0.15).rotateY(-Math.PI / 2));
}
export const rock = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, turn = 0) => facet(new THREE.DodecahedronGeometry(r, 0).rotateZ(turn).scale(sx, sy, sz).translate(x, y, z));
/** 한쪽 날의 길을 따라 붙이는 밝은 날 끝의 윤곽. 점은 날을 따라 [z, y]이고 width만큼 날 안쪽(y+)으로 들어온다. */
export const lip = (edge: [number, number][], width: number): [number, number][] => [...edge, ...edge.slice(1, -1).reverse().map(([z, y], i, all): [number, number] => [z, y + width * (0.55 + 0.45 * Math.sin((Math.PI * (i + 1)) / (all.length + 1)))])];
/** z축을 따라 깎아 돌린 것. 점은 [z, 반지름]. 나팔 총구, 총열의 마디, 손잡이 끝처럼 굵기가 변하는 둥근 것에 쓴다. */
export const turned = (points: [number, number][], sides = 8) => new THREE.LatheGeometry(points.map(([z, r]) => new THREE.Vector2(Math.max(r, 1e-4), z)), sides).rotateX(Math.PI / 2);
/** 모서리를 깎은 납작한 덩이. z0~z1, y0~y1을 채우고 두께는 x다. */
export const slab = (z0: number, z1: number, y0: number, y1: number, thick: number, bevel = 0.006) => plate([[z0, y0], [z1, y0], [z1, y1], [z0, y1]], thick, bevel);
/** 두 점을 잇는 곧은 막대. 총의 다리, 끈, 버팀대처럼 비스듬한 것에 쓴다. */
export function strut(a: [number, number, number], b: [number, number, number], r0: number, r1 = r0, sides = 6): THREE.BufferGeometry {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), len = from.distanceTo(to);
  const g = new THREE.CylinderGeometry(r1, r0, len, sides).translate(0, len / 2, 0);
  return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.sub(from).normalize())).translate(...a);
}

/** 도구 하나를 만드는 틀. 단계(tier)에 맞는 쇠 색과 재질을 고른다. */
export class Maker {
  k = new SkinKit();
  constructor(readonly tier: number, readonly grade: number) {}
  get metal(): string { return METALS[Math.min(this.tier, METALS.length - 1)]; }
  get edge(): string { return EDGES[Math.min(this.tier, EDGES.length - 1)]; }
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
  /**
   * 굴뚝과 번갯불의 자루. 4단계는 선반으로 깎아 칠한 나무에 쇠 물미와 가죽 손잡이, 5단계는 수지 자루에 골이 진 고무 손잡이다.
   * 손잡이는 원점 둘레에 놓이고, 등급 끈은 mark에 감는다.
   */
  haft(z0: number, z1: number, r: number, mark = z1 * 0.45): this {
    const late = this.tier >= 5, grip = late ? RUBBER : OILED;
    this.soft(rod(z0, z1, r * 1.08, r * 0.94, late ? 8 : 6), WOOD[late ? 5 : 4]);
    for (let i = -2; i <= 2; i++) this.soft(rod(i * 0.024 - 0.011, i * 0.024 + 0.011, r + (late ? 0.0045 : 0.0035), r + (late ? 0.0045 : 0.0035), 7), i % 2 ? blend(grip, '#8d8f8a', 0.18) : grip);
    this.hard(turned([[z0 - 0.014, r * 0.7], [z0 - 0.006, r * 1.32], [z0 + 0.03, r * 1.22], [z0 + 0.036, r * 1.08]], 6), late ? BLUED : this.metal);
    if (this.grade > 0) for (let i = 0; i < this.grade; i++) this.soft(wrap(mark + i * 0.02, r + 0.003, 0.006), GRADE[this.grade]);
    if (this.grade === 3) this.k.add(ball(0.012, 0, r + 0.012, mark - 0.03, 1, 1, 1, 6), '#ffd27a', 'root', GLOW);
    return this;
  }
  /** 총과 쇠뇌에 감는 등급 끈. 자루가 없는 것에 쓴다. (y, z)를 지나는 축에 감는다. */
  mark(z: number, y: number, r: number): this {
    if (this.grade > 0) for (let i = 0; i < this.grade; i++) this.soft(wrap(z + i * 0.02, r, 0.006).translate(0, y, 0), GRADE[this.grade]);
    if (this.grade === 3) this.k.add(ball(0.012, 0, y + r + 0.01, z - 0.03, 1, 1, 1, 6), '#ffd27a', 'root', GLOW);
    return this;
  }
}

/** 활의 끝과 시위가 걸리는 자리 */
export const BOW = { tipY: 0.13, tipZ: 0.6 };
