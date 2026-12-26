import * as THREE from 'three';
import type { Model } from '../engines';
import type { Kit, P3 } from '../kit';
import { BRONZE, DARK, HIDE, IRON, loft, make, PALE, plankWheel, ROPE, tone, tube, turned, WOOD } from './parts';

// 로마의 거북 충차. 둥글게 휜 지붕에 젖은 가죽판을 비늘처럼 겹쳐 덮고, 그 아래에 숫양 머리를 단 통나무를 매달았다.
// 지붕 밑은 사람이 서서 밀 만큼 높다. 앞은 통나무가 나오도록 트였고 뒤로 드나든다.

/** 자리: 바퀴의 반지름과 좌우·앞뒤 자리, 통나무가 매달린 높이 */
export const TORTOISE = { r: 0.46, track: 1.12, front: 1.25, rear: -1.35, log: 1.05 } as const;

const Z0 = -2.0, Z1 = 1.95, SKINS = [HIDE, '#8f6c4a', '#b89268', '#7f5f40'];
/** 지붕의 옆모습(오른쪽 반): 마루에서 처마까지 [x, y]. 네 칸이 가죽판 네 줄이 된다. */
const ARCH: [number, number][] = [[0, 2.98], [0.5, 2.82], [1.0, 2.42], [1.42, 1.84], [1.66, 1.22]];
const curve = new THREE.CatmullRomCurve3([...ARCH.slice(1).reverse().map(([x, y]) => new THREE.Vector3(-x, y, 0)), ...ARCH.map(([x, y]) => new THREE.Vector3(x, y, 0))]);
/** 지붕 위의 한 점. u는 -1(왼쪽 처마)에서 1(오른쪽 처마)이고, lift만큼 바깥으로 띄운다. */
function arch(u: number, lift = 0): [number, number] {
  const t = THREE.MathUtils.clamp((u + 1) / 2, 0, 1), p = curve.getPoint(t), d = curve.getTangent(t);
  return [p.x - d.y * lift, p.y + d.x * lift];
}
/** 지붕을 따라 휜 띠. 두께는 lift0에서 lift1까지, 앞뒤로는 z0에서 z1까지 */
const band = (u0: number, u1: number, lift0: number, lift1: number, z0: number, z1: number, steps: number) => loft(Array.from({ length: steps + 1 }, (_, i) => {
  const u = u0 + ((u1 - u0) * i) / steps, [x0, y0] = arch(u, lift0), [x1, y1] = arch(u, lift1);
  return [[x1, y1, z0], [x1, y1, z1], [x0, y0, z1], [x0, y0, z0]] as P3[];
}));

/** 가죽판 하나: 가장자리를 비스듬히 죽인 도톰한 판. top과 low는 지붕 옆모습 위의 두 점이다. */
function scute(k: Kit, top: [number, number], low: [number, number], za: number, zb: number, side: number, color: string): void {
  const dx = low[0] - top[0], dy = low[1] - top[1], l = Math.sqrt(dx * dx + dy * dy), nx = (side * -dy) / l, ny = (side * dx) / l, e = 0.05 / l, h = 0.032;
  const a = [top[0] + dx * e + nx * h, top[1] + dy * e + ny * h], b = [low[0] - dx * e + nx * h, low[1] - dy * e + ny * h];
  k.add(loft([[[top[0], top[1], za], [top[0], top[1], zb], [low[0], low[1], zb], [low[0], low[1], za]], [[a[0], a[1], za + 0.04], [a[0], a[1], zb - 0.04], [b[0], b[1], zb - 0.04], [b[0], b[1], za + 0.04]]]), color);
}

function roof(k: Kit, cloth: string, trim: string): void {
  // 널을 댄 바탕과 앞뒤의 테
  k.add(band(-1, 1, -0.05, 0, Z0, Z1, 16), tone(DARK, -0.03));
  for (const [a, b] of [[Z0 - 0.1, Z0 + 0.03], [Z1 - 0.03, Z1 + 0.1]]) k.add(band(-1, 1, -0.12, 0.08, a, b, 16), DARK);
  // 가죽판: 아래쪽 가장자리가 다음 줄 위로 덮이고, 줄마다 반 칸씩 어긋나게 놓는다.
  const L = (Z1 - Z0) / 7;
  for (const s of [-1, 1]) for (let c = 0; c < 4; c++) {
    const odd = c % 2 === 1, n = odd ? 8 : 7, top = arch((s * c) / 4, c ? 0.055 : 0.02), low = arch((s * (c + 1.1)) / 4, 0.065);
    for (let j = 0; j < n; j++) scute(k, top, low, Math.max(Z0, Z0 + (j - (odd ? 0.5 : 0)) * L) + 0.012, Math.min(Z1, Z0 + (j + (odd ? 0.5 : 1)) * L) - 0.012, s, SKINS[(c * 5 + j * 3 + (s > 0 ? 2 : 0)) % 4]);
  }
  // 처마 아래로 늘어뜨린 가죽 자락. 서로 조금씩 겹치고 길이가 다르다.
  for (const s of [-1, 1]) for (let j = 0; j < 7; j++) {
    const [x, y] = arch(s, 0.05), za = Z0 + j * L - 0.02, zb = za + L + 0.04, end = 0.56 + ((j * 5 + (s > 0 ? 3 : 0)) % 4) * 0.045, out = j % 2 ? 0.02 : 0;
    k.add(loft([za, (za + zb) / 2, zb].map((z, i) => [[x + s * out, y + 0.04, z], [x + s * (0.03 + out), end - (i === 1 ? 0.06 : 0), z], [x + s * (out - 0.005), end - (i === 1 ? 0.06 : 0), z], [x + s * (out - 0.035), y + 0.04, z]] as P3[])), SKINS[(j * 3 + (s > 0 ? 1 : 0)) % 4]);
  }
  // 가죽을 누르는 가로대 둘과 마룻대. 마룻대는 앞으로 더 나와 통나무 머리를 가린다.
  for (const z of [-1.16, 0.96]) {
    k.add(band(-0.985, 0.985, 0.06, 0.115, z - 0.04, z + 0.04, 14), DARK);
    // 가로대를 박은 청동 못머리
    for (let i = -4; i <= 4; i++) { if (!i) continue; const [x, y] = arch(i / 4 - Math.sign(i) * 0.03, 0.12); k.add(new THREE.SphereGeometry(0.055, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(-Math.atan2(arch(i / 4, 1)[0] - arch(i / 4, 0)[0], arch(i / 4, 1)[1] - arch(i / 4, 0)[1])).translate(x, y, z), BRONZE); }
  }
  tube(k, [[0, 3.12, Z0 - 0.16], [0, 3.12, Z1 + 0.62]], 0.085, WOOD, 7);
  for (let i = 0; i < 8; i++) k.add(new THREE.CylinderGeometry(0.1, 0.1, 0.07, 7).rotateX(Math.PI / 2).translate(0, 3.12, Z0 + 0.02 + i * L), ROPE);
  k.add(band(-0.4, 0.4, -0.09, -0.04, Z1 + 0.02, Z1 + 0.56, 8), tone(HIDE, -0.05)).add(band(-0.4, 0.4, -0.13, 0.0, Z1 + 0.54, Z1 + 0.62, 8), DARK);
  // 옆구리의 문명 빛깔 천
  for (const s of [-1, 1]) { k.add(band(s * 0.79, s * 0.96, 0.1, 0.115, -0.62, 0.42, 3), cloth); for (const u of [0.8, 0.95]) k.add(band(s * (u - 0.012), s * (u + 0.012), 0.105, 0.125, -0.64, 0.44, 1), trim); }
}

function frame(k: Kit, cloth: string, trim: string): void {
  const mid = (Z0 + Z1) / 2, len = Z1 - Z0;
  for (const s of [-1, 1]) {
    k.box(0.2, 0.22, len + 0.1, WOOD, s * 1.3, 0.34, mid);
    for (const z of [-1.8, 0, 1.75]) { k.beam([s * 1.3, 0.56, z], [s * 1.08, 1.95, z], 0.15, DARK); k.beam([s * 1.22, 1.25, z], [s * 0.75, 1.95, z], 0.07, PALE); }
    k.beam([s * 1.08, 1.98, Z0], [s * 1.08, 1.98, Z1], 0.13, WOOD);
    // 바퀴는 틀 안쪽의 짧은 굴대에 끼운다. 가운데는 사람이 걷도록 비워 둔다.
    for (const z of [TORTOISE.front, TORTOISE.rear]) { tube(k, [[s * 0.92, TORTOISE.r, z], [s * 1.3, TORTOISE.r, z]], 0.06, DARK, 6); k.box(0.1, 0.32, 0.2, WOOD, s * 0.95, 0.36, z); for (const e of [-0.58, 0.58]) k.beam([s * 0.95, 0.66, z + e], [s * 1.3, 0.5, z + e], 0.08, WOOD); k.beam([s * 0.95, 0.66, z - 0.62], [s * 0.95, 0.66, z + 0.62], 0.1, WOOD); }
    // 안에서 미는 손잡이
    for (const z of [0.32, -0.78]) tube(k, [[s * 1.26, 1.18, z], [s * 0.42, 1.18, z]], 0.034, PALE, 6);
  }
  for (const z of [-1.8, 0, 1.75]) { k.beam([-1.08, 1.98, z], [1.08, 1.98, z], 0.12, DARK); k.beam([0, 2.0, z], [0, 2.9, z], 0.1, DARK); }
  for (const z of [Z0 + 0.1, Z1 - 0.07]) k.beam([-1.3, 0.45, z], [1.3, 0.45, z], 0.16, WOOD);
  // 앞 들보에 드리운 천: 톱니처럼 끝을 냈다.
  k.box(1.9, 0.16, 0.025, cloth, 0, 1.76, Z1 + 0.075).box(1.92, 0.045, 0.035, trim, 0, 1.885, Z1 + 0.075);
  for (let i = 0; i < 5; i++) { const x = -0.76 + i * 0.38; k.add(loft([[[x - 0.19, 1.76, Z1 + 0.063], [x + 0.19, 1.76, Z1 + 0.063], [x, 1.56, Z1 + 0.063]], [[x - 0.19, 1.76, Z1 + 0.087], [x + 0.19, 1.76, Z1 + 0.087], [x, 1.56, Z1 + 0.087]]]), i % 2 ? tone(cloth, -0.06) : cloth); }
}

/** 통나무와 숫양 머리. 매단 자리(높이 TORTOISE.log)가 원점이고 앞뒤(z)로 흔들린다. */
function ramLog(k: Kit): void {
  k.add(turned([[0, -1.72], [0.19, -1.72], [0.205, -1.6], [0.22, 1.74], [0, 1.74]], 10, 'z'), WOOD);
  for (const z of [-1.5, -0.6, 0.6, 1.4]) k.add(turned([[0.2, z - 0.06], [0.245, z - 0.06], [0.245, z + 0.06], [0.2, z + 0.06]], 10, 'z'), IRON);
  // 매단 줄: 두 군데에서 마룻대 쪽으로 오른다.
  for (const z of [-1.05, 1.0]) { k.add(turned([[0.2, z - 0.08], [0.25, z - 0.08], [0.25, z + 0.08], [0.2, z + 0.08]], 8, 'z'), ROPE); for (const s of [-1, 1]) tube(k, [[s * 0.2, 0.14, z], [s * 0.06, 1.86, z]], 0.028, ROPE, 4); }
  // 청동 머리: 목 테, 이마에서 주둥이로 좁아지는 얼굴, 뒤로 감겨 내려오는 뿔 둘
  const gold = '#d2a55a', face: [number, number, number, number][] = [[1.7, 0.26, 0.26, 0], [1.86, 0.275, 0.285, 0.01], [2.03, 0.25, 0.27, 0.02], [2.2, 0.185, 0.2, -0.03], [2.36, 0.125, 0.135, -0.075], [2.43, 0.085, 0.085, -0.085]];
  k.add(loft(face.map(([z, w, h, cy]) => Array.from({ length: 8 }, (_, i): P3 => { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; return [Math.cos(a) * w, cy + Math.sin(a) * h, z]; }))), BRONZE);
  k.add(turned([[0.22, 1.66], [0.3, 1.66], [0.3, 1.78], [0.22, 1.78]], 10, 'z'), gold);
  for (const s of [-1, 1]) {
    tube(k, [[s * 0.13, 0.2, 2.0], [s * 0.27, 0.3, 1.9], [s * 0.39, 0.24, 1.74], [s * 0.43, 0.06, 1.7], [s * 0.41, -0.1, 1.82], [s * 0.36, -0.12, 1.97], [s * 0.33, -0.02, 2.05]], t => 0.082 - 0.058 * t, gold, 6, 16);
    k.add(new THREE.SphereGeometry(0.03, 5, 4).translate(s * 0.19, 0.08, 2.17), '#3a2a20');
  }
}

export function tortoise(cloth: string, trim: string): Model {
  const { r, track, front, rear, log } = TORTOISE, wheel = plankWheel(r, 0.18);
  const parts: Model['parts'] = { log: { geo: make(ramLog), at: [0, log, 0] } };
  for (const [n, x, z] of [['wheelL', track, front], ['wheelR', -track, front], ['wheelBL', track, rear], ['wheelBR', -track, rear]] as const) parts[n] = { geo: wheel, at: [x, r, z] };
  return { body: make(k => { frame(k, cloth, trim); roof(k, cloth, trim); }), top: 3.5, parts };
}
