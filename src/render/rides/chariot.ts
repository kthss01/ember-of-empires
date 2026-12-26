import * as THREE from 'three';
import type { Model } from '../engines';
import { horseBody, horseLegs } from '../horse';
import { merge, type Kit, type P3 } from '../kit';
import { BRONZE, DARK, HIDE, loft, make, PALE, REED, rope, spokedWheel, tone, tube, WOOD } from './parts';

// 이집트의 두 바퀴 전차. 휜 나무로 테를 두르고 가죽을 댄 가벼운 몸, 살이 여섯인 바퀴 둘, 말 두 마리.
// 굴대가 몸의 맨 뒤에 있어 타는 사람이 바퀴 위에 선다. 임금의 전차가 아니라 싸움터의 전차라 금박과 임금의 표지는 없다.

/** 자리: 바닥 높이, 굴대의 앞뒤 자리, 바퀴의 좌우 자리와 반지름, 말이 서는 앞뒤 자리와 크기 */
export const CHARIOT = { floor: 0.6, axle: -0.86, track: 0.82, r: 0.5, team: 1.55, size: 0.86, apart: 0.46 } as const;

const BACK = -1.02, MID = -0.62, RX = 0.5, RZ = 0.42, SIDE = MID - BACK, ARC = 1.45;
/** 뒤가 트인 바닥의 테두리를 오른쪽 뒤 모서리에서 앞을 돌아 왼쪽 뒤 모서리까지 걷는다(u는 0~1). [x, z] */
function edge(u: number): [number, number] {
  const d = u * (SIDE * 2 + ARC);
  if (d <= SIDE) return [RX, BACK + d];
  if (d >= SIDE + ARC) return [-RX, MID - (d - SIDE - ARC)];
  const a = ((d - SIDE) / ARC) * Math.PI;
  return [RX * Math.cos(a), MID + RZ * Math.sin(a)];
}
/** 가죽 옆판의 높이. 뒤 모서리에서는 낮고 앞으로 갈수록 높다. */
const panel = (u: number) => 0.5 * (1 - (1 - Math.min(u, 1 - u) * 2) ** 3) + 0.03;
const mirror = (half: P3[]): P3[] => [...half, ...half.slice(0, -1).reverse().map(([x, y, z]): P3 => [-x, y, z])];

function body(k: Kit, cloth: string, trim: string): void {
  const F = CHARIOT.floor, N = 22, us = Array.from({ length: N + 1 }, (_, i) => i / N), inner = ([x, z]: [number, number], by: number): [number, number] => [x * by, -0.72 + (z + 0.72) * by];
  // 바닥: 휜 나무 테 안에 가죽끈을 엮었다.
  k.add(loft([us.map(u => { const [x, z] = edge(u); return [x, F - 0.045, z] as P3; }), us.map(u => { const [x, z] = edge(u); return [x, F, z] as P3; })]), tone(HIDE, 0.05));
  for (let i = 0; i < 6; i++) { const z = BACK + 0.09 + i * 0.13, half = z <= MID ? RX : RX * Math.sqrt(Math.max(0, 1 - ((z - MID) / RZ) ** 2)); k.box(half * 1.9, 0.008, 0.035, tone(HIDE, -0.07), 0, F, z); }
  tube(k, [...us.map(u => { const [x, z] = edge(u); return [x, F - 0.025, z] as P3; }), [RX, F - 0.025, BACK]], 0.032, PALE, 5, 24);

  // 옆판: 바깥은 문명 빛깔로 물들인 가죽, 안은 민가죽. 위 가장자리를 밝은 띠로 감쌌다.
  const wall = (by0: number, by1: number, color: string) => k.add(loft(us.map(u => { const p = edge(u), [x0, z0] = inner(p, by0), [x1, z1] = inner(p, by1), top = F + panel(u); return [[x0, F, z0], [x0, top, z0], [x1, top, z1], [x1, F, z1]] as P3[]; })), color);
  wall(1, 0.975, cloth); wall(0.975, 0.955, tone(HIDE, -0.04));
  k.add(loft(us.map(u => { const [x, z] = edge(u), [x1, z1] = inner([x, z], 1.01), y = F + Math.min(0.07, panel(u) * 0.5); return [[x1, F - 0.01, z1], [x1, y, z1], [x, y, z], [x, F - 0.01, z]] as P3[]; })), tone(cloth, -0.2));
  tube(k, us.map(u => { const [x, z] = edge(u); return [x, F + panel(u), z] as P3; }), 0.021, trim, 4, 22);
  k.add(loft(us.map(u => { const [x, z] = edge(u), [x1, z1] = inner([x, z], 1.012), y = F + panel(u) * 0.46; return [[x1, y - 0.03, z1], [x1, y + 0.03, z1], [x, y + 0.03, z], [x, y - 0.03, z]] as P3[]; })), trim);

  // 위 테: 뒤 모서리에서 솟아 앞을 한 바퀴 두르는 휜 나무. 옆판과의 사이는 뚫려 있다.
  const rail = mirror([[RX, F, BACK], [RX, 0.96, BACK + 0.02], [RX, 1.22, -0.88], [RX, 1.34, MID], [0.433, 1.38, -0.41], [0.25, 1.41, -0.256], [0, 1.42, -0.2]]);
  tube(k, rail, 0.03, PALE, 6, 30);
  for (const [x, z, y] of [[0, -0.2, 1.42], [0.354, -0.323, 1.395], [-0.354, -0.323, 1.395], [RX, -0.76, 1.3], [-RX, -0.76, 1.3]] as const) tube(k, [[x, F, z], [x, y, z]], 0.022, DARK, 5);
  for (const s of [-1, 1]) tube(k, [[s * RX, F + 0.02, -0.98], [s * RX, 0.92, -0.9], [s * RX, 1.26, -0.72]], 0.016, DARK, 4, 6);

  // 굴대와 채. 채는 바닥 밑에서 나와 말의 목 높이까지 휘어 오른다.
  tube(k, [[-0.99, CHARIOT.r, CHARIOT.axle], [0.99, CHARIOT.r, CHARIOT.axle]], 0.042, DARK, 8);
  for (const s of [-1, 1]) { k.box(0.1, 0.07, 0.16, WOOD, s * 0.36, CHARIOT.r + 0.01, CHARIOT.axle); k.box(0.025, 0.11, 0.025, BRONZE, s * 0.985, CHARIOT.r - 0.055, CHARIOT.axle); }
  tube(k, [[0, 0.53, -1.0], [0, 0.53, -0.3], [0, 0.6, 0.45], [0, 0.82, 1.2], [0, 1.1, 1.75], [0, 1.25, 2.0]], t => 0.047 - 0.015 * t, WOOD, 7, 18);
  for (const s of [-1, 1]) tube(k, [[s * 0.2, 1.4, -0.24], [s * 0.1, 1.02, 0.3], [0, 0.7, 0.82]], 0.013, DARK, 4, 6);
  for (const z of [0.82, 1.5]) k.add(new THREE.CylinderGeometry(0.052, 0.052, 0.07, 6).rotateX(1.25).translate(0, z > 1 ? 0.94 : 0.7, z), HIDE);

  // 오른쪽 활집, 왼쪽 화살통. 둘 다 아가리가 타는 사람 손 가까이에 온다.
  const along = (from: P3, to: P3, rings: [number, number, number][]) => {
    const dy = to[1] - from[1], dz = to[2] - from[2], l = Math.sqrt(dy * dy + dz * dz), py = dz / l, pz = -dy / l, x = from[0];
    return loft(rings.map(([t, w, h]) => { const y = from[1] + dy * t, z = from[2] + dz * t; return [[x - h, y + w * py, z + w * pz], [x + h, y + w * py, z + w * pz], [x + h, y - w * py, z - w * pz], [x - h, y - w * py, z - w * pz]] as P3[]; }));
  };
  const CASE: [P3, P3] = [[0.565, 1.26, -0.9], [0.565, 0.76, -0.1]];
  k.add(along(...CASE, [[0, 0.07, 0.028], [0.12, 0.078, 0.032], [0.55, 0.06, 0.03], [0.88, 0.034, 0.024], [1, 0.012, 0.016]]), tone(HIDE, -0.07));
  for (const [t0, t1, w, c] of [[0.04, 0.1, 0.082, trim], [0.4, 0.47, 0.07, cloth], [0.8, 0.84, 0.046, trim]] as const) k.add(along(...CASE, [[t0, w, 0.036], [t1, w * 0.97, 0.036]]), c);
  const quiver = (t: number): P3 => [-0.585, 1.27 + (0.74 - 1.27) * t, -0.9 + (-0.28 + 0.9) * t];
  tube(k, [quiver(0), quiver(1)], t => 0.075 - 0.02 * t, tone(HIDE, -0.02), 7);
  for (const t of [0.06, 0.62]) tube(k, [quiver(t), quiver(t + 0.07)], 0.08 - 0.02 * t, t < 0.3 ? trim : cloth, 7);
  for (const [dx, dz] of [[0.02, 0], [-0.025, 0.02], [0, -0.03], [0.03, 0.03]] as const) {
    const a = quiver(-0.02), b = quiver(-0.3);
    tube(k, [[a[0] + dx, a[1], a[2] + dz], [b[0] + dx * 1.6, b[1], b[2] + dz * 1.6]], 0.007, REED, 3);
    k.add(new THREE.BoxGeometry(0.004, 0.1, 0.05).rotateX(-0.75).translate(b[0] + dx * 1.6, b[1] + 0.03, b[2] + dz * 1.6 + 0.02), '#efe6d2');
  }
}

/** 말 한 마리에 얹는 것: 목에 걸치는 멍에 받침, 가슴띠, 머리의 깃. 말의 제자리(발밑 가운데)가 원점이고 말의 크기 그대로 적는다. */
function tack(k: Kit, cloth: string, trim: string): void {
  // 멍에 받침: 목뒤에 올라타고 어깨로 내려오는 갈래
  for (const s of [-1, 1]) tube(k, [[0, 1.4, 0.5], [s * 0.19, 1.3, 0.52], [s * 0.3, 1.08, 0.56]], 0.026, PALE, 5, 6);
  k.add(new THREE.SphereGeometry(0.042, 6, 4).translate(0, 1.47, 0.5), BRONZE);
  // 가슴띠: 어깨에서 가슴 앞을 돌아 간다. 넓은 면이 바깥을 본다.
  tube(k, [[-0.3, 1.08, 0.56], [-0.275, 1.03, 0.7], [0, 0.99, 0.8], [0.275, 1.03, 0.7], [0.3, 1.08, 0.56]], [0.012, 0.05], cloth, 6, 10, new THREE.Vector3(0, 1, 0));
  for (const s of [-1, 1]) k.add(new THREE.SphereGeometry(0.034, 6, 4).scale(0.5, 1, 1).translate(s * 0.305, 1.07, 0.58), BRONZE);
  // 줄무늬 덮개: 등에 덮은 천에 어두운 줄을 둘렀다.
  for (const z of [-0.2, 0, 0.2]) k.add(new THREE.CylinderGeometry(0.381, 0.381, 0.07, 12, 1, true, -1.75, 3.5).rotateX(-Math.PI / 2).rotateZ(Math.PI).translate(0, 0.99, z), tone(cloth, -0.24));
  // 머리의 깃: 굴레 꼭대기에 꽂은 짧은 깃 셋
  for (const [dx, lean, len, c] of [[0, -0.2, 0.34, cloth], [-0.05, -0.5, 0.26, trim], [0.05, -0.5, 0.26, trim]] as const) k.add(new THREE.ConeGeometry(0.04, len, 4).scale(1, 1, 0.5).translate(0, len / 2, 0).rotateX(lean).translate(dx, 1.9, 1.04), c);
}

export function chariot(cloth: string, trim: string): Model {
  const { size: S, team: Z, apart: X, track, r, axle } = CHARIOT;
  const horse = horseBody(cloth, trim, false), legs = horseLegs();
  const wheel = spokedWheel(r, 0.052, 6, { rim: PALE, tyre: tone(DARK, -0.06), spoke: PALE, hub: WOOD }, 0.34);
  const parts: Model['parts'] = { wheelL: { geo: wheel, at: [track, r, axle] }, wheelR: { geo: wheel, at: [-track, r, axle] } };
  for (const [n, x] of [['', X], ['2', -X]] as const) {
    const gear = make(k => {
      tack(k, cloth, trim);
      // 멍에는 두 말의 목에 함께 얹힌다. 말이 뛰면 같이 들썩이도록 한쪽 말에 붙인다. 가운데가 채에 묶이고 양 끝이 들린다.
      if (!n) { const w = (X * 2) / S; tube(k, [[-w - 0.4, 1.5, 0.5], [-w - 0.24, 1.44, 0.5], [-w, 1.435, 0.5], [-w / 2, 1.5, 0.5], [0, 1.435, 0.5], [0.24, 1.44, 0.5], [0.4, 1.5, 0.5]], 0.034, WOOD, 6, 18); k.add(new THREE.SphereGeometry(0.07, 6, 4).translate(-w / 2, 1.49, 0.5), HIDE); }
    });
    const team = merge([horse.clone(), gear]).scale(S, S, S);
    parts[`team${n}`] = { geo: team, at: [x, 0, Z] };
    for (const [name, p] of Object.entries(legs)) parts[name + n] = { geo: p.geo.clone().scale(S, S, S), at: [x + p.at[0] * S, p.at[1] * S, Z + p.at[2] * S] };
  }
  const geo = make(k => {
    body(k, cloth, trim);
    // 고삐: 말의 어깨에서 앞 테까지 늘어진다.
    for (const s of [-1, 1]) for (const e of [-1, 1]) rope(k, [s * X + e * 0.086, 1.29, Z + 0.26], [s * 0.1 + e * 0.035, 1.45, -0.19], 0.009, 0.07, DARK, 3);
  });
  return { body: geo, top: 2.8, parts };
}
