import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FACTIONS } from '../sim/config';
import type { BuildingType, FactionId, ResourceKind } from '../sim/types';

// 모든 모델은 이 프로젝트에서 도형을 조합해 직접 만든 것이다.
type Part = THREE.BufferGeometry;

export function paint(geo: THREE.BufferGeometry, color: string): Part {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const c = new THREE.Color(color), n = g.getAttribute('position').count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.computeVertexNormals();
  return g;
}
const box = (w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0, ry = 0) => paint(new THREE.BoxGeometry(w, h, d).rotateY(ry).translate(x, y + h / 2, z), color);
const cyl = (rt: number, rb: number, h: number, seg: number, color: string, x = 0, y = 0, z = 0, ry = 0) => paint(new THREE.CylinderGeometry(rt, rb, h, seg).rotateY(ry).translate(x, y + h / 2, z), color);
const ball = (r: number, color: string, x: number, y: number, z: number, sy = 1) => paint(new THREE.IcosahedronGeometry(r, 0).scale(1, sy, 1).translate(x, y, z), color);
export const merge = (parts: Part[]) => mergeGeometries(parts)!;

/** 진영마다 지붕 윤곽이 다르다. 멀리서도 누구의 건물인지 알아볼 수 있게 한다. */
function roof(f: FactionId, w: number, d: number, y: number, h: number, color: string): Part[] {
  if (f === 'neoul') { // 뒤집은 배 모양
    const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.quadraticCurveTo(-w * 0.36, h * 0.95, 0, h * 1.12); s.quadraticCurveTo(w * 0.36, h * 0.95, w / 2, 0);
    return [paint(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 5 }).translate(0, y, -d / 2), color), box(0.22, 0.35, d + 0.9, '#e9e0c8', 0, y + h * 1.02, 0)];
  }
  if (f === 'moru') // 계단식 돌 지붕
    return [box(w, h * 0.34, d, color, 0, y), box(w * 0.74, h * 0.34, d * 0.74, color, 0, y + h * 0.34), box(w * 0.42, h * 0.4, d * 0.42, '#4b4541', 0, y + h * 0.68)];
  if (f === 'irang') // 둥근 짚 지붕
    return [paint(new THREE.SphereGeometry(1, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(w * 0.58, h * 1.05, d * 0.58).translate(0, y, 0), color), cyl(0.12, 0.2, 0.6, 5, '#7a5a2a', 0, y + h, 0)];
  // 서리: 눈이 흘러내리는 가파른 지붕
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(0, h * 1.75); s.lineTo(w / 2, 0);
  return [paint(new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, y, -d / 2), color), box(0.3, 0.3, d + 0.3, '#eef3f7', 0, y + h * 1.62, 0)];
}

const WALL: Record<FactionId, string> = { neoul: '#e4dcc3', moru: '#a79c90', irang: '#dcb980', seori: '#8b6f58' };
const buildingCache = new Map<string, THREE.BufferGeometry>();

export function buildingGeometry(type: BuildingType, f: FactionId): THREE.BufferGeometry {
  const key = type + f, hit = buildingCache.get(key);
  if (hit) return hit;
  const wall = WALL[f], { color, roof: rc } = FACTIONS[f], wood = '#765137', stone = '#8d8a82';
  const flag = (x: number, y: number, z: number, h: number) => [cyl(0.07, 0.09, h, 5, wood, x, y, z), box(1.1, 0.7, 0.06, color, x + 0.6, y + h - 0.85, z)];
  let p: Part[];
  switch (type) {
    case 'hall':
      p = [cyl(4.3, 4.7, 0.7, 10, stone), box(5, 2.3, 4.2, wall, 0, 0.7), ...roof(f, 6, 5.2, 3, 1.9, rc), box(1.3, 1.7, 0.2, '#4a3528', 0, 0.7, 2.12),
        cyl(0.75, 0.95, 0.5, 8, '#5f5a55', 0, 0.7, 3.3), paint(new THREE.ConeGeometry(0.5, 1.3, 6).translate(0, 1.8, 3.3), '#ffab3d'), ...flag(-3.2, 0.6, 2, 4.6), ...flag(2.6, 0.6, 2.6, 4)];
      break;
    case 'storehouse':
      p = [box(4, 0.35, 3.4, wood, 0, 0.35), ...[-1.6, 1.6].flatMap(x => [-1.3, 1.3].map(z => cyl(0.16, 0.2, 0.5, 5, wood, x, 0, z))), box(3.4, 1.5, 2.8, wall, 0, 0.7), ...roof(f, 4.1, 3.5, 2.2, 1.1, rc),
        box(0.8, 0.8, 0.8, '#a9793f', 2.3, 0, 1.4, 0.3), cyl(0.38, 0.42, 0.9, 7, '#94642f', -2.3, 0, 1.3)];
      break;
    case 'house':
      p = [box(3, 1.6, 2.6, wall, 0, 0), ...roof(f, 3.7, 3.2, 1.6, 1.15, rc), box(0.75, 1.15, 0.12, '#4a3528', -0.4, 0, 1.3), box(0.6, 0.5, 0.1, '#ffd98a', 0.85, 0.75, 1.3)];
      break;
    case 'barracks':
      p = [box(5.2, 0.25, 4.4, '#b99b6b'), box(4.6, 1.9, 1.9, wall, 0, 0.2, -1.1), ...roof(f, 5.2, 2.5, 2.1, 1, rc).map(g => g.translate(0, 0, -1.1)),
        ...[-1.6, 0, 1.6].flatMap(x => [cyl(0.09, 0.1, 1.5, 5, wood, x, 0.2, 1.3), box(0.9, 0.16, 0.16, wood, x, 1.15, 1.3), ball(0.24, '#d8c08a', x, 1.8, 1.3)]), ...flag(2.5, 0.2, 0.6, 3.4)];
      break;
    case 'outpost':
      p = [cyl(1.35, 1.8, 2.6, 7, stone), cyl(1.65, 1.5, 0.4, 7, wood, 0, 2.6), cyl(0.6, 0.35, 0.55, 7, '#4b4541', 0, 3), paint(new THREE.ConeGeometry(0.48, 1.4, 6).translate(0, 4.2, 0), '#ffab3d'), ...flag(1.35, 2.9, 0, 2.6)];
      break;
    case 'workshop': p = [box(4.4, 1.9, 3.4, wall), ...roof(f, 5, 4, 1.9, 1.1, rc)]; break;
    case 'wall': p = [box(3.4, 2.4, 1, stone)]; break;
    case 'gate': p = [box(0.8, 3, 1.1, stone, -1.3), box(0.8, 3, 1.1, stone, 1.3), box(3.4, 0.5, 1.1, wood, 0, 2.6)]; break;
    case 'tower':
      p = [...[-1, 1].flatMap(x => [-1, 1].map(z => cyl(0.14, 0.2, 4.2, 5, wood, x, 0, z))), box(2.2, 0.16, 0.16, wood, 0, 1.6, 1), box(2.2, 0.16, 0.16, wood, 0, 1.6, -1), box(2.9, 0.25, 2.9, wood, 0, 4.2),
        box(2.9, 0.7, 0.16, wall, 0, 4.4, 1.38), box(2.9, 0.7, 0.16, wall, 0, 4.4, -1.38), box(0.16, 0.7, 2.9, wall, 1.38, 4.4), box(0.16, 0.7, 2.9, wall, -1.38, 4.4),
        ...[-1.2, 1.2].map(x => cyl(0.08, 0.08, 1.6, 4, wood, x, 4.4, 0)), ...roof(f, 3.2, 3, 6, 0.9, rc)];
      break;
  }
  const g = merge(p);
  buildingCache.set(key, g);
  return g;
}

export function nodeGeometries(kind: ResourceKind): THREE.BufferGeometry[] {
  if (kind === 'wood') return [
    merge([cyl(0.16, 0.28, 1.7, 5, '#6d4b35'), ball(1.15, '#4f8a4c', 0, 2.5, 0, 0.9), ball(0.8, '#65a057', 0.6, 3.15, 0.2), ball(0.65, '#437a48', -0.65, 2.9, -0.3)]),
    merge([cyl(0.13, 0.22, 2.2, 5, '#8c6a4c'), ball(0.95, '#7fa84a', 0, 2.9, 0, 1.45), ball(0.5, '#96b957', 0.35, 4, 0.1)]),
  ];
  if (kind === 'stone') return [
    merge([ball(0.95, '#8f9396', 0, 0.45, 0, 0.8), ball(0.6, '#a6a9a8', 0.85, 0.3, 0.3), ball(0.45, '#777c82', -0.6, 0.3, 0.65)]),
    merge([ball(0.75, '#9a9ea0', 0, 0.6, 0, 1.35), ball(0.55, '#7f858a', 0.7, 0.25, -0.2)]),
  ];
  return [merge([ball(0.62, '#5b8f45', 0, 0.45, 0, 0.85), ball(0.42, '#6da24e', 0.5, 0.35, 0.25), ...[[0.2, 0.85, 0.35], [-0.3, 0.75, 0.35], [0.62, 0.62, 0.45], [0, 0.6, 0.62], [-0.45, 0.6, -0.3]].map(([x, y, z]) => ball(0.12, '#d5476a', x, y, z))])];
}

/** 사람을 이루는 부품. 원점은 각 부품이 움직이는 관절이다. */
export const PERSON = {
  body: () => merge([cyl(0.24, 0.36, 0.72, 7, '#ffffff', 0, 0.55, 0), cyl(0.33, 0.33, 0.1, 7, '#6b4d35', 0, 0.72, 0)]),
  head: () => merge([ball(0.25, '#e2ae84', 0, 1.5, 0, 1.05), ball(0.255, '#4a3329', 0, 1.58, -0.06, 0.8)]),
  leg: () => paint(new THREE.CylinderGeometry(0.1, 0.12, 0.58, 5).translate(0, -0.29, 0), '#5b493d'),
  arm: () => merge([paint(new THREE.CylinderGeometry(0.075, 0.085, 0.5, 5).translate(0, -0.25, 0), '#d9cdb4'), ball(0.09, '#e2ae84', 0, -0.52, 0)]),
  gatherer: () => merge([cyl(0.06, 0.52, 0.26, 8, '#d9b45c', 0, 1.62, 0)]),
  builder: () => merge([cyl(0.27, 0.27, 0.12, 7, '#e8e2d0', 0, 1.6, 0), box(0.12, 0.3, 0.05, '#e8e2d0', 0.14, 1.4, -0.24)]),
  crafter: () => merge([cyl(0.24, 0.27, 0.22, 7, '#7d5a86', 0, 1.62, 0)]),
  soldier: () => merge([paint(new THREE.SphereGeometry(0.3, 7, 4, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.55, 0), '#7e868c'), cyl(0.02, 0.05, 0.28, 4, '#c9b27a', 0, 1.82, 0)]),
  hero: () => merge([cyl(0.28, 0.28, 0.1, 8, '#f0c14b', 0, 1.62, 0), paint(new THREE.ConeGeometry(0.1, 0.5, 5).translate(0, 1.93, -0.1), '#ff8a3c'), paint(new THREE.CylinderGeometry(0.26, 0.5, 0.95, 7, 1, true, Math.PI * 0.6, Math.PI * 0.8).translate(0, 0.9, -0.06), '#f2e6cf')]),
  pick: () => merge([paint(new THREE.CylinderGeometry(0.035, 0.035, 0.8, 5).rotateX(Math.PI / 2).translate(0, -0.52, 0.3), '#7a5636'), box(0.5, 0.1, 0.1, '#878d92', 0, -0.57, 0.66)]),
  hammer: () => merge([paint(new THREE.CylinderGeometry(0.035, 0.035, 0.65, 5).rotateX(Math.PI / 2).translate(0, -0.52, 0.25), '#7a5636'), box(0.2, 0.32, 0.18, '#6f757a', 0, -0.68, 0.55)]),
  spear: () => merge([paint(new THREE.CylinderGeometry(0.03, 0.03, 1.9, 5).rotateX(Math.PI / 2).translate(0, -0.5, 0.35), '#7a5636'), paint(new THREE.ConeGeometry(0.08, 0.32, 4).rotateX(Math.PI / 2).translate(0, -0.5, 1.45), '#c5ccd0')]),
};
