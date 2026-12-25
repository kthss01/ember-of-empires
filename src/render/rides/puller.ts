import * as THREE from 'three';
import type { Model } from '../engines';
import type { Kit, P3 } from '../kit';
import { BRONZE, DARK, HIDE, IRON, loft, make, PALE, plankWheel, REED, ROPE, rope, STONE, tone, tube, WOOD } from './parts';

// 중국의 줄당김 투석기. 네 다리를 위로 모은 높은 틀 꼭대기에 긴 장대를 걸고, 짧은 쪽에 맨 줄을 여럿이 당겨 긴 쪽 끝의 돌을 던진다.
// 장대는 가는 나무 여럿을 줄로 묶어 만들었고, 줄은 앞의 가로대에 걸쳐 손잡이가 늘어진다.

/**
 * 자리: 굴대의 높이, 장대의 긴 쪽(뒤)과 줄을 매는 가로대(앞)까지의 길이, 쉴 때 장대가 누운 각, 바퀴.
 * 가로대의 0.84와 쉴 때의 각 -0.72, 바퀴 반지름 0.44는 그리는 쪽(vehicles.ts)이 움직일 때 쓰는 값과 같아야 한다.
 */
export const PULLER = { top: 3.1, long: 2.9, yoke: 0.84, rest: -0.72, r: 0.44, track: 1.05, front: 1.0, rear: -1.4, rail: 1.7 } as const;

const { top: TOP, long: LONG, yoke: YOKE, rest: REST } = PULLER;
/** 쉴 때 가로대(줄을 맨 곳)의 높이와 앞뒤 자리 */
const HANG: [number, number] = [TOP - Math.sin(REST) * YOKE, Math.cos(REST) * YOKE];
/** 쉴 때 땅을 향하는 쪽을 장대의 자리로 옮긴 것. 돌 주머니가 이쪽으로 드리운다. */
const DOWN: P3 = [0, -Math.cos(REST), Math.sin(REST)];
const SLING = 0.55, POUCH: P3 = [0, DOWN[1] * SLING, -LONG + DOWN[2] * SLING];
/** 줄 여섯 가닥: 가로대에 맨 자리와, 앞 가로대에 걸친 자리(x) */
const LINES: [number, number][] = [[-0.3, -0.72], [-0.18, -0.52], [-0.06, -0.1], [0.06, 0.1], [0.18, 0.52], [0.3, 0.72]];
const RAIL_Y = 1.74;
/** 앞 가로대에서 손잡이까지 늘어진 길이. 가닥마다 조금씩 다르다. */
const DROP = (i: number): number => 0.34 + (i % 3) * 0.07;

/** 들보 끝에 칠한 문명 빛깔 마구리 */
const cap = (k: Kit, x: number, y: number, z: number, w: number, h: number, d: number, color: string) => k.box(w, h, d, color, x, y - h / 2, z);

function frame(k: Kit, cloth: string, trim: string): void {
  // 바닥 틀: 긴 들보 둘과 가로 들보, 굴대
  for (const s of [-1, 1]) {
    k.box(0.2, 0.2, 3.85, WOOD, s * 0.85, 0.45, -0.025);
    for (const z of [-1.97, 1.92]) cap(k, s * 0.85, 0.555, z, 0.215, 0.215, 0.06, cloth);
  }
  for (const z of [-1.72, -0.3, 1.42]) { k.box(2.05, 0.16, 0.18, DARK, 0, 0.48, z); for (const s of [-1, 1]) cap(k, s * 1.04, 0.565, z, 0.05, 0.18, 0.2, cloth); }
  for (const z of [PULLER.front, PULLER.rear]) tube(k, [[-1.22, PULLER.r, z], [1.22, PULLER.r, z]], 0.055, DARK, 6);

  // 네 다리: 옆에서 보면 ㅅ꼴이고, 꼭대기에서 엇갈려 굴대를 받는다.
  const foot = 1.15, leg = (s: number, e: number, t: number): P3 => [s * (0.85 - 0.37 * t), 0.65 + (TOP - 0.65) * t, e * foot * (1 - t)];
  for (const s of [-1, 1]) {
    for (const e of [-1, 1]) {
      tube(k, [leg(s, e, 0), leg(s, e, 1.1)], t => 0.085 - 0.02 * t, DARK, 6);
      k.add(new THREE.CylinderGeometry(0.11, 0.12, 0.1, 6).translate(...leg(s, e, 0.02)), IRON);
    }
    // 옆 가로대 둘과 엇댄 버팀
    for (const t of [0.34, 0.68]) { const a = leg(s, -1, t), b = leg(s, 1, t); tube(k, [[a[0], a[1], a[2] - 0.16], [b[0], b[1], b[2] + 0.16]], 0.055, WOOD, 6); for (const e of [-1, 1]) cap(k, a[0], a[1], e * (b[2] + 0.18), 0.13, 0.13, 0.05, cloth); }
    tube(k, [leg(s, -1, 0.34), leg(s, 1, 0.68)], 0.035, PALE, 5); tube(k, [leg(s, 1, 0.34), leg(s, -1, 0.68)], 0.035, PALE, 5);
    // 꼭대기를 묶은 줄과 굴대 받침
    k.add(new THREE.CylinderGeometry(0.13, 0.13, 0.2, 7).translate(s * 0.48, TOP - 0.2, 0), ROPE);
    k.add(new THREE.CylinderGeometry(0.11, 0.11, 0.14, 8).rotateZ(Math.PI / 2).translate(s * 0.47, TOP, 0), BRONZE);
  }
  // 앞뒤로 두 틀을 잇는 가로대(장대가 지나는 길은 비운다)와 앞면의 엇댄 버팀
  for (const e of [-1, 1]) { const a = leg(-1, e, 0.34), b = leg(1, e, 0.34); tube(k, [[a[0] - 0.14, a[1] - 0.1, a[2]], [b[0] + 0.14, b[1] - 0.1, b[2]]], 0.05, WOOD, 6); for (const s of [-1, 1]) cap(k, s * (b[0] + 0.16), a[1] - 0.1, a[2], 0.05, 0.12, 0.12, cloth); }
  tube(k, [leg(-1, 1, 0.02), leg(1, 1, 0.33)], 0.03, PALE, 5); tube(k, [leg(1, 1, 0.02), leg(-1, 1, 0.33)], 0.03, PALE, 5);

  // 줄을 걸쳐 두는 앞 가로대: 당기는 사람들이 그 앞에 선다.
  for (const s of [-1, 1]) { tube(k, [[s * 0.85, 0.65, PULLER.rail], [s * 0.85, RAIL_Y + 0.12, PULLER.rail]], 0.05, DARK, 6); tube(k, [[s * 0.85, 0.66, 1.3], [s * 0.85, 1.25, PULLER.rail]], 0.03, PALE, 5); }
  tube(k, [[-1.0, RAIL_Y - 0.03, PULLER.rail], [1.0, RAIL_Y - 0.03, PULLER.rail]], 0.04, WOOD, 6);
  for (const s of [-1, 1]) cap(k, s * 1.02, RAIL_Y - 0.03, PULLER.rail, 0.05, 0.1, 0.1, cloth);

  // 뒤에 실은 돌 바구니와 꼭대기의 세모 깃발
  k.add(new THREE.CylinderGeometry(0.3, 0.22, 0.34, 9).translate(-0.42, 0.82, -1.62), REED).add(new THREE.CylinderGeometry(0.235, 0.235, 0.04, 9).translate(-0.42, 0.67, -1.62), tone(REED, -0.12));
  k.add(new THREE.TorusGeometry(0.3, 0.025, 4, 9).rotateX(Math.PI / 2).translate(-0.42, 0.99, -1.62), tone(REED, -0.12));
  for (const [x, y, z, r] of [[-0.52, 1.0, -1.56, 0.14], [-0.31, 1.01, -1.7, 0.13], [-0.4, 1.12, -1.6, 0.13], [-0.36, 1.0, -1.5, 0.11]] as const) k.add(new THREE.IcosahedronGeometry(r, 0).translate(x, y, z), STONE);
  const tip = leg(1, 1, 1.1);
  tube(k, [tip, [tip[0], tip[1] + 0.85, tip[2]]], 0.02, PALE, 4);
  k.add(loft([[[tip[0], tip[1] + 0.82, tip[2]], [tip[0], tip[1] + 0.42, tip[2]], [tip[0], tip[1] + 0.6, tip[2] - 0.62]], [[tip[0] + 0.012, tip[1] + 0.82, tip[2]], [tip[0] + 0.012, tip[1] + 0.42, tip[2]], [tip[0] + 0.012, tip[1] + 0.6, tip[2] - 0.62]]]), cloth);
  k.add(loft([[[tip[0] - 0.002, tip[1] + 0.82, tip[2] - 0.001], [tip[0] - 0.002, tip[1] + 0.76, tip[2] - 0.001], [tip[0] - 0.002, tip[1] + 0.6, tip[2] - 0.63]], [[tip[0] + 0.014, tip[1] + 0.82, tip[2] - 0.001], [tip[0] + 0.014, tip[1] + 0.76, tip[2] - 0.001], [tip[0] + 0.014, tip[1] + 0.6, tip[2] - 0.63]]]), trim);
}

/** 장대: 굴대가 원점이고 긴 쪽이 뒤(z-)다. 가는 나무 셋을 줄로 묶었고, 끝에 돌 주머니가 달렸다. */
function arm(k: Kit): void {
  tube(k, [[0, 0, YOKE + 0.14], [0, 0, 0], [0, 0, -LONG]], t => 0.085 - 0.04 * Math.max(0, t - 0.25) / 0.75, PALE, 7, 8);
  for (const s of [-1, 1]) tube(k, [[s * 0.075, -0.05, YOKE + 0.05], [s * 0.085, -0.05, -0.2], [s * 0.05, -0.03, -LONG * 0.62]], t => 0.05 - 0.02 * t, tone(PALE, -0.06), 6, 6);
  for (const z of [YOKE - 0.12, 0.3, -0.32, -0.95, -1.6, -2.3]) { const r = z < -LONG * 0.62 ? 0.075 : 0.135 + z * 0.012; k.add(new THREE.CylinderGeometry(r, r, 0.09, 7).rotateX(Math.PI / 2).scale(1, z < -LONG * 0.62 ? 1 : 0.82, 1).translate(0, z < -LONG * 0.62 ? 0 : -0.02, z), ROPE); }
  // 굴대와 줄을 매는 가로대
  tube(k, [[-0.4, 0, 0], [0.4, 0, 0]], 0.07, DARK, 8);
  tube(k, [[-0.42, 0, YOKE], [0.42, 0, YOKE]], 0.048, DARK, 6);
  for (const [x] of LINES) k.add(new THREE.CylinderGeometry(0.062, 0.062, 0.05, 6).rotateZ(Math.PI / 2).translate(x, 0, YOKE), ROPE);
  // 끝의 쇠갈고리와 돌 주머니. 쉴 때 땅 쪽으로 곧게 드리운다.
  tube(k, [[0, 0, -LONG + 0.1], [0, 0.02, -LONG - 0.08], [0, 0.1, -LONG - 0.12]], 0.022, IRON, 4, 4);
  for (const s of [-1, 1]) rope(k, [0, 0, -LONG], [POUCH[0] + s * 0.17, POUCH[1] - DOWN[1] * 0.04, POUCH[2] - DOWN[2] * 0.04], 0.014, 0, ROPE, 3);
  k.add(new THREE.IcosahedronGeometry(0.2, 1).scale(1, 0.32, 1).rotateX(-REST).translate(...POUCH), tone(HIDE, -0.06));
}

/** 줄: 장대의 가로대가 원점이다. 앞 가로대에 걸쳐 손잡이가 늘어진다. */
function lines(k: Kit): void {
  const over: P3 = [0, RAIL_Y + 0.03 - HANG[0], PULLER.rail - HANG[1]];
  LINES.forEach(([x0, x1], i) => {
    const drop = DROP(i);
    tube(k, [[x0, 0, 0], [(x0 + x1) / 2, over[1] * 0.56, over[2] * 0.4], [x1, over[1], over[2]], [x1, over[1] - 0.06, over[2] + 0.07], [x1, over[1] - drop, over[2] + 0.09]], 0.02, ROPE, 4, 12);
    k.add(new THREE.CylinderGeometry(0.03, 0.03, 0.17, 5).rotateZ(Math.PI / 2).translate(x1, over[1] - drop - 0.02, over[2] + 0.09), WOOD);
  });
}

/** 장대가 a만큼 돌았을 때 돌 주머니의 자리(탈것 기준). 돌을 싣는 사람의 손이 여기로 간다. */
export const pouchAt = (a: number): P3 => [0, TOP + POUCH[1] * Math.cos(a) - POUCH[2] * Math.sin(a), POUCH[1] * Math.sin(a) + POUCH[2] * Math.cos(a)];
/** 장대가 a만큼 돌았을 때 i번째 줄 손잡이의 자리(탈것 기준). 줄은 가로대를 따라 통째로 오르내린다. */
export const toggleAt = (i: number, a: number): P3 => [LINES[i][1], TOP - Math.sin(a) * YOKE + RAIL_Y + 0.01 - HANG[0] - DROP(i), Math.cos(a) * YOKE + PULLER.rail - HANG[1] + 0.09];

export function puller(cloth: string, trim: string): Model {
  const { r, track, front, rear } = PULLER, wheel = plankWheel(r, 0.16);
  const parts: Model['parts'] = {
    arm: { geo: make(arm), at: [0, TOP, 0] },
    stone: { geo: make(k => k.add(new THREE.IcosahedronGeometry(0.17, 1).translate(POUCH[0], POUCH[1] - DOWN[1] * 0.16, POUCH[2] - DOWN[2] * 0.16), STONE)), at: [0, TOP, 0] },
    ropes: { geo: make(lines), at: [0, TOP, YOKE] },
  };
  for (const [n, x, z] of [['wheelL', track, front], ['wheelR', -track, front], ['wheelBL', track, rear], ['wheelBR', -track, rear]] as const) parts[n] = { geo: wheel, at: [x, r, z] };
  return { body: make(k => frame(k, cloth, trim)), top: TOP + 1.0, parts };
}
