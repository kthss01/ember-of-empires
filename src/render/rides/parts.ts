import * as THREE from 'three';
import { Kit, type P3 } from '../kit';
import { sweep } from '../sculpt';

// 문명 고유 탈것이 함께 쓰는 부품. 앞은 z+, 바퀴의 굴대는 x로 눕는다.

export const WOOD = '#9a6f42', DARK = '#6d4c30', PALE = '#c49a65', ROPE = '#c9b07a', BRONZE = '#b8823c', HIDE = '#a5805a', IRON = '#5a5f63', REED = '#c8b070', STONE = '#8d8a80';
export const make = (f: (k: Kit) => void): THREE.BufferGeometry => { const k = new Kit(); f(k); return k.build().solid; };
/** 색을 밝게(+) 또는 어둡게(-) */
export const tone = (color: string, by: number): string => `#${new THREE.Color(color).offsetHSL(0, 0, by).getHexString()}`;

type Size = number | [number, number];
/**
 * 길을 따라가는 막대. 점이 셋 이상이면 부드럽게 휜다. r은 반지름이거나 [너비의 반, 두께의 반]이고, 길을 따라 바뀌어도 된다.
 * 띠처럼 납작한 것은 face로 넓은 면이 바라볼 쪽을 정한다.
 */
export function tube(k: Kit, path: P3[], r: Size | ((t: number) => Size), color: string, sides = 6, steps = 0, face?: THREE.Vector3 | ((p: THREE.Vector3) => THREE.Vector3)): Kit {
  return k.add(sweep(path, typeof r === 'function' ? r : () => r, sides, steps || (path.length > 2 ? (path.length - 1) * 3 : 1), face), color);
}

/** 두 점 사이에 늘어진 줄 */
export function rope(k: Kit, a: P3, b: P3, r: number, sag: number, color = ROPE, sides = 4): Kit {
  return tube(k, [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag, (a[2] + b[2]) / 2], b], r, color, sides, sag ? 5 : 1);
}

/**
 * 점의 수가 같은 닫힌 테두리들을 차례로 이어 속이 찬 덩어리를 만든다. 양 끝은 막는다.
 * 면이 바깥을 보도록 부피의 부호를 보고 스스로 뒤집으니, 테두리를 도는 방향은 한쪽으로만 맞추면 된다.
 */
export function loft(rings: P3[][], caps = true): THREE.BufferGeometry {
  const m = rings[0].length, pos: number[] = [], idx: number[] = [];
  for (const r of rings) for (const p of r) pos.push(...p);
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < m; j++) {
    const a = i * m + j, b = i * m + ((j + 1) % m), c = a + m, d = b + m;
    idx.push(a, b, c, b, d, c);
  }
  if (caps) for (const i of [0, rings.length - 1]) {
    const base = pos.length / 3, mid = rings[i].reduce((s, p) => [s[0] + p[0] / m, s[1] + p[1] / m, s[2] + p[2] / m], [0, 0, 0]);
    pos.push(...mid);
    for (let j = 0; j < m; j++) { const a = i * m + j, b = i * m + ((j + 1) % m); if (i) idx.push(base, a, b); else idx.push(base, b, a); }
  }
  const n = pos.length / 3, mid = [0, 0, 0];
  for (let i = 0; i < pos.length; i++) mid[i % 3] += pos[i] / n;
  const at = (i: number) => new THREE.Vector3(pos[i * 3] - mid[0], pos[i * 3 + 1] - mid[1], pos[i * 3 + 2] - mid[2]);
  let volume = 0;
  for (let t = 0; t < idx.length; t += 3) volume += at(idx[t]).dot(at(idx[t + 1]).cross(at(idx[t + 2])));
  if (volume < 0) for (let t = 0; t < idx.length; t += 3) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}

/** 굴대를 도는 물레 꼴(바퀴의 테, 통, 쇠머리). 옆모습은 [반지름, 굴대를 따라간 자리]를 바깥 면이 위로 가게 적는다. */
export function turned(profile: [number, number][], seg: number, axis: 'x' | 'z' = 'x'): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), seg);
  return axis === 'x' ? g.rotateZ(-Math.PI / 2) : g.rotateX(Math.PI / 2);
}
/** 네모난 단면의 고리(바퀴의 테, 쇠테). 안쪽 반지름 r0, 바깥 r1, 너비 w */
export const hoop = (r0: number, r1: number, w: number, seg: number, axis: 'x' | 'z' = 'x') => turned([[r0, -w / 2], [r1, -w / 2], [r1, w / 2], [r0, w / 2], [r0, -w / 2]], seg, axis);

export interface WheelTones { rim: string; tyre: string; spoke: string; hub: string }
/** 살이 있는 가벼운 바퀴. 굴대는 x, 가운데가 원점이다. */
export function spokedWheel(r: number, w: number, spokes: number, c: WheelTones, hubLen = 0.32): THREE.BufferGeometry {
  return make(k => {
    const felloe = Math.max(0.05, r * 0.12), skin = 0.014, h = hubLen / 2;
    k.add(hoop(r - felloe, r - skin, w, 24), c.rim).add(hoop(r - skin, r, w * 1.14, 24), c.tyre);
    for (let i = 0; i < spokes; i++) k.add(new THREE.CylinderGeometry(0.017, 0.027, r - felloe - 0.05, 5, 1, true).translate(0, (r - felloe + 0.05) / 2, 0).rotateX((i / spokes) * Math.PI * 2), c.spoke);
    k.add(turned([[0, -h], [0.036, -h], [0.05, -h * 0.5], [0.088, -0.05], [0.088, 0.05], [0.05, h * 0.5], [0.036, h], [0, h]], 8), c.hub);
  });
}

/** 널빤지를 이어 붙인 통바퀴. 쇠테를 두르고 가로 덧대를 댔다. 굴대는 x, 가운데가 원점이다. */
export function plankWheel(r: number, w: number, wood = WOOD, batten = DARK, band = IRON): THREE.BufferGeometry {
  return make(k => {
    k.add(turned([[0, -w / 2], [r - 0.03, -w / 2], [r - 0.03, w / 2], [0, w / 2]], 16), wood);
    k.add(hoop(r - 0.045, r, w * 1.12, 16), band);
    for (const s of [-1, 1]) {
      // 널의 이음매와 덧대
      for (const z of [-r * 0.34, r * 0.34]) k.add(new THREE.BoxGeometry(0.012, Math.sqrt(r * r - z * z) * 1.86, 0.02).translate(s * (w / 2 + 0.002), 0, z), tone(wood, -0.1));
      for (const y of [-r * 0.42, r * 0.42]) k.add(new THREE.BoxGeometry(0.035, 0.09, Math.sqrt(r * r - y * y) * 1.7).translate(s * (w / 2 + 0.016), y, 0), batten);
    }
    k.add(turned([[0, -w / 2 - 0.09], [0.07, -w / 2 - 0.09], [0.1, -w / 2 - 0.02], [0.1, w / 2 + 0.02], [0.07, w / 2 + 0.09], [0, w / 2 + 0.09]], 8), band);
  });
}
