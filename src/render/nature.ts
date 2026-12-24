import * as THREE from 'three';
import type { ResourceKind } from '../sim/types';
import { Kit } from './kit';

/** 겉면을 울퉁불퉁하게 만든 덩어리. 나뭇잎과 바위에 쓴다. */
function lump(r: number, seed: number, rough: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(r, 1), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + rough * Math.sin(x * 5.1 / r + seed) * Math.cos(z * 4.3 / r - seed * 1.7) + rough * 0.6 * Math.sin(y * 6.7 / r + seed * 2.3);
    p.setXYZ(i, x * k * sx, y * k * sy, z * k * sz);
  }
  return g;
}

function broadleaf(seed: number, tones: string[]): THREE.BufferGeometry {
  const k = new Kit();
  k.beam([0, 0, 0], [0.12, 1.3, 0.05], 0.36, '#6b4a35').beam([0.12, 1.2, 0.05], [-0.05, 2.4, 0], 0.26, '#775540');
  k.beam([0.08, 1.5, 0], [0.85, 2.35, 0.25], 0.14, '#775540').beam([0.05, 1.7, 0], [-0.7, 2.5, -0.3], 0.13, '#775540');
  for (let i = 0; i < 3; i++) { const a = i * 2.1 + seed; k.beam([0, 0.22, 0], [Math.cos(a) * 0.42, -0.05, Math.sin(a) * 0.42], 0.15, '#5f4230'); }
  const crown: [number, number, number, number][] = [[0, 3.05, 0, 1.1], [0.85, 2.65, 0.3, 0.75], [-0.8, 2.8, -0.35, 0.78], [0.15, 2.6, -0.85, 0.68], [-0.25, 2.55, 0.8, 0.7], [0.25, 3.85, 0.1, 0.68]];
  crown.forEach(([x, y, z, r], i) => k.add(lump(r, seed + i, 0.1, 1, 0.8, 1).translate(x, y, z), tones[i % tones.length]));
  return k.build().solid;
}

function tallTree(seed: number): THREE.BufferGeometry {
  const k = new Kit();
  k.cyl(0.1, 0.24, 1.3, 7, '#8a6d55').cyl(0.06, 0.1, 2.4, 6, '#8a6d55', 0, 1.2, 0);
  const tones = ['#3f7350', '#4c8558', '#5b9660'];
  for (let i = 0; i < 5; i++) {
    const r = 1.12 - i * 0.19;
    k.add(lump(r, seed + i * 1.3, 0.12, 1, 0.42, 1).translate(Math.sin(i * 2 + seed) * 0.1, 1.35 + i * 0.66, Math.cos(i * 2 + seed) * 0.1), tones[i % 3]);
  }
  return k.build().solid;
}

function rock(seed: number, tones: string[], vein: string): THREE.BufferGeometry {
  const k = new Kit();
  k.add(lump(0.95, seed, 0.16, 1.05, 0.95, 0.9).translate(0, 0.5, 0), tones[0]);
  k.add(lump(0.62, seed + 2, 0.18, 1, 1.2, 1).translate(0.85, 0.35, 0.3), tones[1]);
  k.add(lump(0.48, seed + 5, 0.18).translate(-0.72, 0.25, 0.55), tones[2]);
  k.add(lump(0.26, seed + 7, 0.2).translate(0.2, 0.12, 1.05), tones[1]).add(lump(0.2, seed + 8, 0.2).translate(-1.15, 0.1, -0.1), tones[0]);
  for (const [x, y, z] of [[0.35, 0.95, 0.68], [-0.25, 0.75, 0.78], [0.05, 1.32, 0.2]]) k.add(new THREE.OctahedronGeometry(0.15).scale(0.8, 1.4, 0.8).rotateZ(x).translate(x, y, z), vein);
  k.add(lump(0.4, seed + 9, 0.1, 1.3, 0.25, 1).translate(-0.15, 1.22, -0.25), '#7f9a5c');
  return k.build().solid;
}

function berryBush(seed: number): THREE.BufferGeometry {
  const k = new Kit();
  const lumps: [number, number, number, number][] = [[0, 0.5, 0, 0.62], [0.52, 0.38, 0.25, 0.46], [-0.48, 0.4, 0.15, 0.48], [0.05, 0.36, -0.5, 0.45]];
  lumps.forEach(([x, y, z, r], i) => k.add(lump(r, seed + i, 0.12, 1, 0.85, 1).translate(x, y, z), ['#4e8246', '#619650', '#578c48'][i % 3]));
  for (let i = 0; i < 16; i++) {
    const a = i * 2.4 + seed, h = 0.35 + ((i * 7) % 10) / 16, r = 0.78 - h * 0.28;
    k.add(new THREE.IcosahedronGeometry(0.085, 0).translate(Math.cos(a) * r, h + 0.08, Math.sin(a) * r * 0.9), i % 4 ? '#d3436a' : '#f08a6a');
  }
  return k.build().solid;
}

export function nodeGeometries(kind: ResourceKind): THREE.BufferGeometry[] {
  if (kind === 'wood') return [broadleaf(1, ['#578f48', '#6aa253', '#4b8145']), tallTree(2), broadleaf(4, ['#84a64a', '#96b655', '#749941'])];
  if (kind === 'stone') return [rock(1, ['#9a9c9b', '#aeb0ac', '#85898c'], '#d8c79a'), rock(6, ['#8d9195', '#a2a5a5', '#7b8086'], '#a9cfd6')];
  return [berryBush(1), berryBush(5)];
}

/** 들판을 채우는 풀과 꽃. 게임 규칙에는 영향이 없다. */
export function meadowGeometries(): { geo: THREE.BufferGeometry; count: number }[] {
  const tuft = new Kit();
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05, lean = 0.12 + (i % 3) * 0.05;
    tuft.add(new THREE.ConeGeometry(0.045, 0.42 + (i % 3) * 0.1, 3).translate(0, 0.2, 0).rotateZ(lean * 1.8).rotateY(a).translate(Math.cos(a) * 0.09, 0, Math.sin(a) * 0.09), ['#9fbd5f', '#86a950', '#b4c46c'][i % 3]);
  }
  const flower = (petal: string) => {
    const k = new Kit();
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1, x = Math.cos(a) * 0.17, z = Math.sin(a) * 0.17, h = 0.26 + i * 0.07;
      k.cyl(0.012, 0.016, h, 3, '#7a9a4a', x, 0, z).add(new THREE.OctahedronGeometry(0.075).scale(1, 0.55, 1).translate(x, h + 0.02, z), petal);
    }
    return k.build().solid;
  };
  const pebble = new Kit();
  pebble.add(lump(0.17, 3, 0.2, 1.2, 0.6, 1).translate(0, 0.05, 0), '#a9a79c').add(lump(0.1, 6, 0.2, 1, 0.7, 1).translate(0.24, 0.03, 0.1), '#95968f');
  return [
    { geo: tuft.build().solid, count: 1500 },
    { geo: flower('#f3efe2'), count: 180 },
    { geo: flower('#efb14e'), count: 160 },
    { geo: flower('#b58ad0'), count: 110 },
    { geo: pebble.build().solid, count: 150 },
  ];
}

/** 바다 건너 보이는 먼 산. 지도 밖의 배경이다. */
export function farHills(): THREE.BufferGeometry {
  const k = new Kit();
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + Math.sin(i * 5) * 0.1, r = 178 + Math.sin(i * 3.7) * 16, h = 13 + Math.abs(Math.sin(i * 2.3)) * 24;
    k.add(lump(1, i, 0.12, 15 + Math.abs(Math.cos(i * 1.9)) * 15, h, 13).translate(Math.cos(a) * r, -5, Math.sin(a) * r), ['#8ea37e', '#9bab88', '#879a83'][i % 3]);
  }
  return k.build().solid;
}
