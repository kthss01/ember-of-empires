import * as THREE from 'three';
import type { Model } from '../engines';
import type { Kit, P3 } from '../kit';
import { DARK, HIDE, loft, make, PALE, REED, ROPE, tone, tube, WOOD } from './parts';

// 아즈텍의 통나무배. 통나무 하나를 파내 만든, 바닥이 납작한 호수의 배다.
// 앞뒤 머리가 네모나게 솟아 있고, 옆면에 문명 빛깔의 계단 무늬 띠를 칠했다. 짐을 싣고 서서 노를 젓는다.

/** 자리: 배의 반 길이, 속을 판 바닥의 두께, 물에 잠기는 깊이, 짐과 노가 놓이는 자리. 바닥이 잠기는 깊이보다 두꺼워야 배 안으로 물이 비치지 않는다. */
export const CANOE = { end: 2.35, floor: 0.13, draft: 0.1, load: 0.8, paddle: [0.42, 0.95, -1.15] } as const;

const END = CANOE.end, WALL = 0.055;
const ease = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c); };
/** 뱃전에서 잰 너비의 반. 양 끝으로 조금 좁아진다. */
const beam = (z: number) => 0.5 * (1 - 0.22 * (Math.abs(z) / END) ** 2.2);
/** 밑바닥의 높이. 가운데는 납작하고 양 끝으로 솟는다. */
const keel = (z: number) => 0.47 * ease((Math.abs(z) - 1.2) / (END - 1.2)) ** 1.25;
/** 뱃전의 높이 */
const sheer = (z: number) => 0.42 + 0.36 * (Math.abs(z) / END) ** 2.6;
/** 속 바닥의 높이. 양 끝은 파내지 않아 뱃전 가까이까지 차 있다. */
const deck = (z: number) => { const low = keel(z) + CANOE.floor, top = sheer(z) - 0.03; return low + (top - low) * ease((Math.abs(z) - 1.62) / 0.3); };
/** 물에 뜬 배의 z 자리에서 사람이 디디는 높이. 배는 물 위로 0.02만큼 떠서 그려지고(vehicles.ts), 양 끝으로 갈수록 바닥이 조금 솟는다. */
export const floorAt = (z: number): number => deck(z) - CANOE.draft + 0.02;
/** 뱃전의 반너비와 높이(탈것 기준). 앉은 사람이 여기를 잡는다. */
export const gunwale = (z: number): [number, number] => [beam(z), sheer(z) - CANOE.draft];
/** 노를 잡는 두 자리(노의 원점에서 위로): 손잡이 끝과, 노가 도는 축인 자루의 가운데. 서서 젓는 긴 노라 손잡이가 얼굴 높이에 온다. */
export const PADDLE = { top: 0.67, low: 0 } as const;
const STATIONS = [-2.35, -2.15, -1.95, -1.8, -1.62, -1.3, -0.9, -0.45, 0, 0.45, 0.9, 1.3, 1.62, 1.8, 1.95, 2.15, 2.35];

/** 한 자리의 단면: 바깥 여섯 점(왼쪽 뱃전에서 밑을 돌아 오른쪽 뱃전), 안쪽 여섯 점(오른쪽 뱃전에서 속 바닥을 지나 왼쪽 뱃전), 그 사이 벽 속의 여섯 점 */
function section(z: number): { out: P3[]; inn: P3[]; mid: P3[] } {
  const wg = beam(z), wb = wg - 0.1, yb = keel(z), yg = sheer(z), yi = deck(z), lift = Math.min(yg - 0.004, yi + 0.03);
  const out: P3[] = [[-wg, yg, z], [-wb - 0.02, yb + 0.07, z], [-wb + 0.04, yb, z], [wb - 0.04, yb, z], [wb + 0.02, yb + 0.07, z], [wg, yg, z]];
  const inn: P3[] = [[wg - WALL, yg, z], [wb - WALL * 0.9, lift, z], [wb - WALL - 0.06, yi, z], [-(wb - WALL - 0.06), yi, z], [-(wb - WALL * 0.9), lift, z], [-(wg - WALL), yg, z]];
  const mid = out.map((p, i): P3 => { const q = inn[5 - i]; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, z]; });
  return { out, inn, mid };
}
/** 뱃전에서 아래로 f만큼 내려간 옆면 위의 점. 바깥으로 lift만큼 띄운다. */
function side(s: number, z: number, f: number, lift: number): P3 {
  const wg = beam(z), wb = wg - 0.1, yb = keel(z), yg = sheer(z);
  return [s * (wg + (wb + 0.02 - wg) * f + lift), yg + (yb + 0.07 - yg) * f, z];
}
/** 바깥(out)을 보는 네모 판 */
function plate(a: P3, b: P3, c: P3, d: P3, out: P3): THREE.BufferGeometry {
  const v = (p: P3) => new THREE.Vector3(...p), n = v(b).sub(v(a)).cross(v(c).sub(v(a))), pts = n.dot(v(out)) < 0 ? [a, d, c, a, c, b] : [a, b, c, a, c, d];
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3));
}

function hull(k: Kit, cloth: string, trim: string): void {
  const rings = STATIONS.map(section);
  k.add(loft(rings.map(r => [...r.out, ...[...r.mid].reverse()])), tone(WOOD, -0.04));
  k.add(loft(rings.map(r => [...r.mid, ...r.inn])), '#b88d5b');
  // 뱃전을 두른 테
  for (const s of [-1, 1]) tube(k, STATIONS.map((z): P3 => [s * (beam(z) - WALL / 2), sheer(z) + 0.012, z]), 0.034, DARK, 4, 20);
  for (const e of [-1, 1]) tube(k, [[-(beam(END) - 0.03), sheer(END) + 0.012, e * END], [beam(END) - 0.03, sheer(END) + 0.012, e * END]], 0.034, DARK, 4);

  // 옆면의 띠: 문명 빛깔 바탕에 밝은 네모를 위아래로 어긋나게 놓아 계단 무늬를 만든다.
  for (const s of [-1, 1]) {
    const zs = Array.from({ length: 15 }, (_, i) => -1.96 + i * 0.28);
    k.add(loft(zs.map(z => [side(s, z, 0.1, 0.012), side(s, z, 0.56, 0.012), side(s, z, 0.56, -0.01), side(s, z, 0.1, -0.01)])), cloth);
    for (let i = 0; i < 14; i++) {
      const a = zs[i], b = zs[i + 1], m = (a + b) / 2, up = i % 2 === 0;
      k.add(plate(side(s, a + 0.02, up ? 0.14 : 0.33, 0.02), side(s, m, up ? 0.14 : 0.33, 0.02), side(s, m, up ? 0.33 : 0.52, 0.02), side(s, a + 0.02, up ? 0.33 : 0.52, 0.02), [s, 0, 0]), trim);
      k.add(plate(side(s, m, 0.24, 0.02), side(s, b - 0.02, 0.24, 0.02), side(s, b - 0.02, 0.42, 0.02), side(s, m, 0.42, 0.02), [s, 0, 0]), trim);
    }
  }
  // 네모난 머리의 마구리에도 같은 빛깔을 칠했다.
  for (const e of [-1, 1]) {
    const w = beam(END) - 0.07, y0 = keel(END) + 0.06, y1 = sheer(END) - 0.05, z = e * (END + 0.008);
    k.add(plate([-w, y0, z], [w, y0, z], [w, y1, z], [-w, y1, z], [0, 0, e]), cloth);
    k.add(plate([-w * 0.5, y0 + 0.05, z + e * 0.006], [w * 0.5, y0 + 0.05, z + e * 0.006], [w * 0.5, y1 - 0.05, z + e * 0.006], [-w * 0.5, y1 - 0.05, z + e * 0.006], [0, 0, e]), trim);
  }

  // 속: 바닥에 깐 갈대 자리, 뱃전 밑에 뉘어 둔 삿대, 고물에 사려 둔 줄
  k.box(0.5, 0.014, 1.5, REED, 0, CANOE.floor, 0.42);
  for (let i = 0; i < 6; i++) k.box(0.5, 0.004, 0.03, tone(REED, -0.12), 0, CANOE.floor + 0.014, -0.2 + i * 0.25);
  tube(k, [-1.5, -0.75, 0, 0.75, 1.5].map((z): P3 => [-0.24, deck(z) + 0.03, z]), 0.02, PALE, 5, 8);
  for (let i = 0; i < 3; i++) k.add(new THREE.TorusGeometry(0.13 - i * 0.012, 0.026, 4, 9).rotateX(Math.PI / 2).translate(0, sheer(2.12) - 0.01 + i * 0.045, -2.12), ROPE);
}

/** 짐: 바구니 둘과 물동이, 묶은 보따리. 밑이 0.02에 놓이게 빚고, 배에 실을 때 속 바닥의 높이로 옮긴다. */
function cargo(k: Kit, cloth: string, trim: string): void {
  const basket = (x: number, z: number, r: number, h: number) => {
    k.add(new THREE.CylinderGeometry(r, r * 0.78, h, 9).translate(x, 0.02 + h / 2, z), REED);
    for (const y of [0.3, 0.68]) k.add(new THREE.TorusGeometry(r * (0.82 + 0.18 * y) + 0.004, 0.014, 4, 9).rotateX(Math.PI / 2).translate(x, 0.02 + h * y, z), tone(REED, -0.14));
    k.add(new THREE.TorusGeometry(r, 0.022, 4, 9).rotateX(Math.PI / 2).translate(x, 0.02 + h, z), tone(REED, -0.08));
  };
  // 옥수수 바구니
  basket(-0.15, -0.2, 0.19, 0.22);
  for (let i = 0; i < 7; i++) { const a = i * 2.4, r = i ? 0.09 : 0; k.add(new THREE.CylinderGeometry(0.02, 0.038, 0.17, 5).rotateZ(Math.cos(a) * 0.7).rotateX(Math.sin(a) * 0.7).translate(-0.15 + Math.cos(a) * r, 0.3, -0.2 + Math.sin(a) * r), i % 3 ? '#e2c04c' : '#cfa63a'); }
  // 고추와 호박 바구니
  basket(0.17, 0.1, 0.17, 0.18);
  for (let i = 0; i < 8; i++) { const a = i * 2.1, r = i ? 0.085 : 0; k.add(new THREE.IcosahedronGeometry(i % 3 === 0 ? 0.06 : 0.045, 0).translate(0.17 + Math.cos(a) * r, 0.235 + (i % 2) * 0.02, 0.1 + Math.sin(a) * r), ['#c2452f', '#7f9d43', '#d8742c'][i % 3]); }
  // 물동이와 보따리
  k.jar(-0.13, 0.02, 0.3, 0.72, '#b5683c', cloth);
  k.add(new THREE.IcosahedronGeometry(0.2, 1).scale(0.95, 0.62, 1.2).translate(0.15, 0.14, -0.3), '#d8ccae');
  for (const z of [-0.38, -0.22]) k.add(new THREE.TorusGeometry(0.2, 0.014, 4, 10).scale(0.95, 0.66, 1).translate(0.15, 0.14, z), ROPE);
  k.add(new THREE.BoxGeometry(0.24, 0.05, 0.3).translate(0.15, 0.29, -0.3), cloth).add(new THREE.BoxGeometry(0.245, 0.02, 0.08).translate(0.15, 0.3, -0.3), trim);
}

/** 노: 손으로 쥐는 곳이 원점이다. 잎 모양의 넓은 날이 앞뒤(z)를 본다. */
function paddle(k: Kit): void {
  tube(k, [[0, 0.56, 0], [0, -0.78, 0]], 0.024, PALE, 6);
  tube(k, [[-0.07, 0.57, 0], [0.07, 0.57, 0]], 0.026, WOOD, 5);
  const blade: [number, number, number][] = [[-0.74, 0.028, 0.022], [-0.9, 0.085, 0.018], [-1.1, 0.115, 0.014], [-1.28, 0.08, 0.012], [-1.4, 0.02, 0.01]];
  k.add(loft(blade.map(([y, w, t]) => [[-w, y, 0], [0, y, t], [w, y, 0], [0, y, -t]] as P3[])), tone(WOOD, 0.03));
  k.add(new THREE.CylinderGeometry(0.03, 0.03, 0.05, 6).translate(0, -0.72, 0), HIDE);
}

export function canoe(cloth: string, trim: string): Model {
  return {
    // 배가 물에 조금 잠기도록 모두 draft만큼 내려 둔다. 땅에서 멜 때는 CARRY가 그만큼 더 올린다.
    body: make(k => hull(k, cloth, trim)).translate(0, -CANOE.draft, 0), top: 2.4,
    parts: {
      load: { geo: make(k => cargo(k, cloth, trim)).translate(0, CANOE.floor - CANOE.draft - 0.07, 0), at: [0, 0.05, CANOE.load] },
      paddle: { geo: make(paddle).translate(0, PADDLE.top - 0.57, 0), at: [...CANOE.paddle] },
    },
  };
}
