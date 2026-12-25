import * as THREE from 'three';
import { FACTIONS } from '../sim/config';
import type { LookEra } from '../sim/era';
import type { FactionId } from '../sim/types';
import { CIVS } from './builds';
import type { Style } from './builds/types';
import { Kit, type P2, type P3 } from './kit';

// 마을 길과 길가 소품의 생김새. 문명과 시대마다 다르다.
// 건물 마당 안의 살림 소품은 건물 모델(builds/*.ts의 clutter)이 맡고, 여기는 건물 밖의 길가만 맡는다.
// 모습의 기준은 문명 설계 글(docs/08-civilizations.md)의 건물 표와 꾸밈 줄이다.
// 지킬 것: 신의 얼굴, 임금만 쓰던 것, 해골이나 제물은 그리지 않는다. 유물 하나를 베끼지 않고 재료와 비례의 규칙만 쓴다.

/**
 * 길가 소품의 종류. 모두 발밑 가운데가 원점이고 길 쪽이 z+다.
 * lamp 등불, cargo 짐, plant 화분, fence 울타리 한 칸(x로 1.4m), seat 걸터앉는 곳, pile 일감 더미,
 * rack 살림 시렁, arms 무기 걸이, stone 길가 돌, pole 깃대(천은 따로 그려 나부낀다)
 */
export type PropKind = 'lamp' | 'cargo' | 'plant' | 'fence' | 'seat' | 'pile' | 'rack' | 'arms' | 'stone' | 'pole';
export interface Prop { solid: THREE.BufferGeometry; glow: THREE.BufferGeometry | null; /** 불꽃의 높이. 불이 없으면 0 */ fire: number }

/** 길을 까는 법 */
export interface Road {
  /** 깐 길의 너비 */
  width: number;
  /** 나란한 돌 줄의 수와 돌 한 장의 길이 */
  lanes: number; course: number;
  /** 돌의 색. 장마다 하나씩 골라 쓴다. */
  tones: string[];
  /** 가장자리 띠의 색과 너비, 솟은 높이(0이면 납작한 띠). 없으면 두르지 않는다. */
  edge?: { color: string; width: number; rise: number };
}
/** 깃발. hang이면 가로대에 드리우고, 아니면 장대 옆으로 나부낀다. */
export interface Banner {
  /** 천의 위 끝 높이, 아래로 드리운 길이, 옆으로 나간 길이 */
  top: number; drop: number; fly: number; hang: boolean;
  /** 천의 색. 긴 쪽을 따라 차례로 쓴다(드리운 깃발은 위에서 아래로). */
  bands: string[];
}
export interface TownLook { props: Partial<Record<PropKind, Prop>>; road: Road | null; banner: Banner | null; /** 등불 사이의 거리. 0이면 세우지 않는다. */ lampEvery: number }

type Draw = (k: Kit, s: Style, cloth: string) => void;
type Kinds = Partial<Record<PropKind, Draw>>;
interface Era3 { kinds: Kinds; road: (s: Style) => Road | null; banner: (s: Style, cloth: string) => Banner | null; lampEvery: number }

const CREAM = '#e9e0cb', TERRA = '#b5653f', LEAF = '#5d8a4a', DARK = '#3d6b40', REED = '#c2ad6a', LOG = '#8b6343', LOG2 = '#a57a53', IRON = '#3a3532', STEEL = '#9aa0a6';

/** 돌림판으로 빚은 모양. 옆모습 [반지름, 높이]을 아래에서 위로 적는다. tilt만큼 뒤(z-)로 눕힌다. */
const turn = (k: Kit, side: P2[], seg: number, color: string, x = 0, y = 0, z = 0, tilt = 0, glow = false) =>
  k.add(new THREE.LatheGeometry(side.map(([r, h]) => new THREE.Vector2(r, h)), seg).rotateX(-tilt).translate(x, y, z), color, glow);
/** 밑이 없는 상자 */
const slab = (k: Kit, w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0) => k.frustum(w, d, h, w, d, color, x, y, z);
const post = (k: Kit, h: number, color: string, x = 0, z = 0, t = 0.09) => k.frustum(t, t, h, t * 0.75, t * 0.75, color, x, 0, z);
const flame = (k: Kit, y: number, s = 1, x = 0, z = 0) => k.cone(0.1 * s, 0.34 * s, 5, '#ffc766', x, y, z, true);
/** 양쪽에서 보이는 잎 한 장 */
const leaf = (k: Kit, a: P3, b: P3, c: P3, color: string) => k.tri(a, b, c, color).tri(a, c, b, color);
const logs = (k: Kit, x: number, z: number, len = 0.72) => k.box(0.13, 0.13, len, LOG, x - 0.075, 0, z).box(0.13, 0.13, len, LOG2, x + 0.075, 0, z).box(0.13, 0.13, len, LOG, x, 0.125, z);
const basket = (k: Kit, x: number, z: number, s: number, color: string, fill?: string) => { k.drum(0.26 * s, 0.19 * s, 0.24 * s, 7, color, x, 0, z, !fill); if (fill) k.bead(0.2 * s, fill, x, 0.24 * s, z, 0.55); };
const sack = (k: Kit, x: number, z: number, s: number, color: string) => k.bead(0.25 * s, color, x, 0.17 * s, z, 0.78);
const chest = (k: Kit, x: number, z: number, w: number, h: number, d: number, color: string, lid: string, ry = 0) => k.at(x, 0, z, ry, () => { slab(k, w, h, d, color); slab(k, w + 0.05, 0.07, d + 0.05, lid, 0, h); });
/** 기둥 둘 사이에 가로대를 건 틀 */
const frame = (k: Kit, w: number, h: number, wood: string, z = 0) => { for (const q of [-1, 1]) post(k, h, wood, (q * w) / 2, z); k.box(w + 0.16, 0.06, 0.06, wood, 0, h - 0.07, z); };
const shrub = (k: Kit, x: number, y: number, z: number, r: number, color: string, sy = 1) => k.bead(r, color, x, y + r * sy * 0.8, z, sy);
/** 길가의 들돌: 납작하게 눌러 땅에 반쯤 묻은 각진 덩이. 네모난 토막으로 그리면 흙길에 떨어진 나무토막처럼 보인다. */
const stone: Draw = k => { k.add(new THREE.IcosahedronGeometry(0.21, 0).scale(1.05, 0.6, 0.8).rotateY(0.5).translate(0, 0.035, 0), '#8e8b82'); };
const logSeat: Draw = k => k.add(new THREE.CylinderGeometry(0.17, 0.19, 1, 6).rotateZ(Math.PI / 2).translate(0, 0.17, 0), LOG);
/** 걸이에 기대 세운 판(방패). 옆모습을 [x, y]로 적는다. */
const plate = (k: Kit, pts: P2[], color: string, x: number) =>
  k.add(new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([px, py]) => new THREE.Vector2(px, py))), { depth: 0.06, bevelEnabled: false }).rotateX(-0.28).translate(x, 0.04, 0.2), color);
const ROUND: P2[] = [0, 1, 2, 3, 4, 5, 6].map(i => [Math.sin(i * 0.898) * 0.27, 0.3 - Math.cos(i * 0.898) * 0.27]);
const ARCHED: P2[] = [[-0.2, 0], [0.2, 0], [0.2, 0.5], [0.1, 0.7], [-0.1, 0.7], [-0.2, 0.5]];
/** 기대 세운 창 */
const spears = (k: Kit, xs: number[], wood: string, tip = STEEL, h = 1.75) => { for (const x of xs) { k.beam([x, 0, 0.26], [x * 0.9, h, -0.06], 0.035, wood); k.cone(0.035, 0.2, 4, tip, x * 0.9, h - 0.03, -0.06); } };
const palm = (k: Kit, x: number, y: number, z: number, h: number, trunk: string, green: string) => {
  k.drum(0.045, 0.07, h, 5, trunk, x, y, z, false);
  for (let i = 0; i < 5; i++) { const a = i * 1.257 + 0.3, c = Math.cos(a), n = Math.sin(a); leaf(k, [x, y + h, z], [x + c * 0.5 - n * 0.14, y + h + 0.14, z + n * 0.5 + c * 0.14], [x + c * 0.82, y + h - 0.26, z + n * 0.82], green); }
};
const pine = (k: Kit, x: number, y: number, z: number, h: number, trunk: string, green: string) => {
  k.drum(0.04, 0.06, h * 0.35, 5, trunk, x, y, z, false).cone(h * 0.34, h * 0.45, 6, green, x, y + h * 0.28, z).cone(h * 0.24, h * 0.42, 6, green, x, y + h * 0.58, z);
};
/** 용설란: 뾰족한 잎이 둥글게 돌려 난다. */
const agave = (k: Kit, x: number, y: number, z: number, s: number, green: string) => {
  for (let i = 0; i < 7; i++) { const a = i * 0.898, c = Math.cos(a), n = Math.sin(a), up = i % 2 ? 0.52 : 0.3; leaf(k, [x - n * 0.07 * s, y, z + c * 0.07 * s], [x + n * 0.07 * s, y, z - c * 0.07 * s], [x + c * 0.5 * s, y + up * s, z + n * 0.5 * s], green); }
};
/** 납작한 선인장 한 그루 */
const nopal = (k: Kit, x: number, y: number, z: number, s: number, green: string) => {
  const pad = (px: number, py: number, r: number, tilt: number) => k.add(new THREE.IcosahedronGeometry(r * s, 0).scale(1, 1.25, 0.3).rotateZ(tilt).translate(x + px * s, y + py * s, z), green);
  pad(0, 0.24, 0.2, 0); pad(-0.16, 0.56, 0.15, 0.5); pad(0.17, 0.52, 0.13, -0.6);
};

// ───────── 로마 (`moru`): 통나무와 양털에서 구운 흙판, 흰 돌과 놋쇠로 ─────────
const rome: [Era3, Era3, Era3] = [
  {
    lampEvery: 0, road: () => null, banner: () => null,
    kinds: {
      cargo: (k, s) => { k.pot(-0.3, 0, 0.05, 1.2, TERRA, s.trim).pot(0.12, 0, 0.32, 0.9, '#c08350', s.trim).bead(0.24, CREAM, 0.5, 0.17, -0.12, 0.75).bead(0.2, '#ddd3bd', 0.15, 0.14, -0.38, 0.75); },
      rack: (k, s) => { frame(k, 0.95, 1.05, s.frame); k.box(0.66, 0.52, 0.1, CREAM, 0, 0.46).box(0.5, 0.2, 0.12, '#ddd3bd', 0.04, 0.3); }, // 양털 말리는 틀
      fence: (k, s) => { for (const q of [-1, 1]) post(k, 0.86, s.frame, q * 0.62); k.box(1.4, 0.07, 0.05, LOG2, 0, 0.62).box(1.4, 0.07, 0.05, LOG, 0, 0.3); },
      seat: logSeat,
      pile: (k, s) => { logs(k, -0.25, 0); slab(k, 0.4, 0.26, 0.34, s.base, 0.4, 0, 0.05); },
      arms: (k, s) => { post(k, 1.3, s.frame, 0, 0, 0.13); k.box(0.72, 0.08, 0.08, s.frame, 0, 0.95); turn(k, [[0.16, 0.42], [0.2, 0.72], [0.14, 1.04]], 6, '#c9b77a'); }, // 짚을 감은 허수아비 말뚝
      stone,
    },
  },
  {
    lampEvery: 12, banner: (s, cloth) => ({ top: 2.98, fly: 0.78, drop: 0.86, hang: true, bands: [cloth, cloth, s.trim] }),
    road: s => ({ width: 1.5, lanes: 1, course: 1.5, tones: ['#b3a58a', '#a99b80', s.pave] }),
    kinds: {
      lamp: (k, s) => { post(k, 1.5, s.frame, 0, 0, 0.1); turn(k, [[0.07, 1.46], [0.17, 1.66]], 6, IRON); flame(k, 1.56, 1.25); }, // 쇠 바구니 횃불
      cargo: (k, s) => { // 기름 항아리를 기대 세운 틀과 곡식 자루
        frame(k, 1, 0.56, s.frame, -0.12);
        for (const x of [-0.26, 0.08]) turn(k, [[0.03, 0], [0.13, 0.42], [0.05, 0.62], [0.06, 0.76]], 6, x < 0 ? TERRA : '#c27a4c', x, 0.02, 0.14, 0.33);
        sack(k, 0.52, 0.2, 1, '#cdbb92');
      },
      plant: k => { turn(k, [[0.15, 0], [0.24, 0.3]], 6, TERRA, -0.22); shrub(k, -0.22, 0.26, 0, 0.3, LEAF, 1.1); turn(k, [[0.11, 0], [0.17, 0.22]], 6, '#c27a4c', 0.3, 0, 0.12); shrub(k, 0.3, 0.2, 0.12, 0.2, '#7a9a4a'); },
      fence: (k, s) => { k.frustum(1.4, 0.36, 0.46, 1.36, 0.26, s.base); for (const q of [-1, 1]) post(k, 0.84, s.frame, q * 0.58); k.box(1.3, 0.06, 0.05, s.frame, 0, 0.7); }, // 돌 아래에 말뚝
      seat: (k, s) => { slab(k, 1, 0.1, 0.36, s.wall, 0, 0.34); for (const q of [-1, 1]) slab(k, 0.14, 0.34, 0.3, s.base, q * 0.36); },
      pile: (k, s) => { for (let i = 0; i < 3; i++) k.box(0.56, 0.1, 0.4, i % 2 ? s.accent : s.trim, -0.2 + i * 0.02, i * 0.1, 0, 0.1 * i); slab(k, 0.42, 0.3, 0.36, s.base, 0.48, 0, 0.05); }, // 붉고 검은 구운 흙판 더미
      arms: (k, s) => { frame(k, 1.1, 1, s.frame); spears(k, [-0.3, 0, 0.3], LOG2); },
      stone,
      pole: (k, s) => { k.drum(0.04, 0.06, 3.2, 5, s.frame, 0, 0, 0, false).box(0.9, 0.05, 0.05, s.frame, 0, 2.98).bead(0.08, '#c99a4a', 0, 3.26, 0); },
    },
  },
  {
    lampEvery: 9, banner: (s, cloth) => ({ top: 3.38, fly: 0.84, drop: 0.95, hang: true, bands: [cloth, cloth, cloth, s.trim] }),
    road: () => ({ width: 2.1, lanes: 3, course: 0.95, tones: ['#77767a', '#6b6a70', '#84827f', '#737079', '#7d7a76'], edge: { color: '#b9b2a4', width: 0.2, rise: 0.09 } }),
    kinds: {
      lamp: (k, s) => { k.frustum(0.34, 0.34, 0.16, 0.26, 0.26, s.base); turn(k, [[0.045, 0.16], [0.03, 1.36], [0.06, 1.42]], 5, s.trim); turn(k, [[0.05, 1.42], [0.17, 1.5]], 6, s.trim); flame(k, 1.46); }, // 놋쇠 등잔
      cargo: (k, s) => {
        frame(k, 0.8, 0.56, s.leaf, -0.12);
        for (const x of [-0.2, 0.14]) turn(k, [[0.03, 0], [0.13, 0.42], [0.05, 0.62], [0.06, 0.76]], 6, x < 0 ? TERRA : '#c27a4c', x - 0.1, 0.02, 0.14, 0.33);
        chest(k, 0.55, 0.12, 0.5, 0.36, 0.38, LOG2, s.leaf, 0.2);
      },
      plant: (k, s) => { // 다듬은 월계수와 돌 화분
        slab(k, 0.62, 0.36, 0.62, s.base, -0.15); slab(k, 0.7, 0.07, 0.7, s.wall, -0.15, 0.36); k.drum(0.035, 0.045, 0.3, 4, LOG, -0.15, 0.43, 0, false).cone(0.3, 0.85, 6, DARK, -0.15, 0.66, 0);
        slab(k, 0.36, 0.26, 0.36, s.base, 0.5, 0, 0.14); shrub(k, 0.5, 0.2, 0.14, 0.2, LEAF);
      },
      fence: (k, s) => { k.frustum(1.4, 0.3, 0.6, 1.4, 0.26, s.wall); slab(k, 1.44, 0.07, 0.36, s.base, 0, 0.6); k.box(1.41, 0.1, 0.31, s.accent, 0, 0.12); },
      seat: (k, s) => { slab(k, 1.1, 0.1, 0.4, s.wall, 0, 0.36); for (const q of [-1, 1]) slab(k, 0.16, 0.36, 0.34, s.base, q * 0.4); },
      pile: (k, s) => { k.drum(0.2, 0.2, 0.3, 7, s.wall, -0.3, 0, 0).drum(0.2, 0.2, 0.3, 7, CREAM, -0.28, 0.3, 0.02); slab(k, 0.5, 0.34, 0.4, s.base, 0.35); }, // 기둥 돌과 다듬은 돌
      arms: (k, s) => { // 네모 방패와 창을 기댄 걸이
        frame(k, 1.2, 1, s.leaf);
        plate(k, [[-0.23, 0], [0.23, 0], [0.23, 0.8], [-0.23, 0.8]], s.accent, -0.3);
        spears(k, [0.1, 0.42], LOG2);
      },
      stone: (k, s) => { slab(k, 0.4, 0.1, 0.4, s.base); k.drum(0.14, 0.16, 0.6, 6, s.wall, 0, 0.1, 0); }, // 이정표 돌
      pole: (k, s) => { k.drum(0.04, 0.06, 3.6, 5, s.leaf, 0, 0, 0, false).box(0.96, 0.05, 0.05, s.trim, 0, 3.38).bead(0.09, s.trim, 0, 3.67, 0); },
    },
  },
];

// ───────── 이집트 (`irang`): 갈대와 진흙에서 흰 회벽, 색띠를 칠한 돌로 ─────────
const egypt: [Era3, Era3, Era3] = [
  {
    lampEvery: 0, road: () => null, banner: () => null,
    kinds: {
      cargo: (k, s) => { k.pot(-0.32, 0, 0, 1.3, '#e0c79a', s.trim).pot(0.1, 0, 0.3, 0.95, '#d9bd8c', s.trim); basket(k, 0.5, -0.1, 1, REED, '#d9c08c'); },
      rack: (k, s) => { for (let i = 0; i < 3; i++) { const a = i * 2.094; k.add(new THREE.ConeGeometry(0.11, 1.15, 5, 1, true).translate(0, 0.575, 0).rotateZ(0.2).rotateY(a).translate(Math.cos(a) * 0.16, 0, -Math.sin(a) * 0.16), i % 2 ? REED : '#b59d58'); } k.drum(0.12, 0.13, 0.06, 6, s.trim, 0, 0.72, 0, false); }, // 세워 말리는 갈대 묶음
      fence: (k, s) => { for (const q of [-1, 1]) post(k, 1, s.frame, q * 0.64, 0, 0.07); k.box(1.4, 0.9, 0.04, REED, 0, 0.02).box(1.42, 0.05, 0.06, s.accent, 0, 0.62); }, // 갈대 발 울타리
      seat: (k, s) => { k.frustum(0.95, 0.4, 0.26, 0.88, 0.32, s.wall); },
      pile: (k, s) => { for (let i = 0; i < 4; i++) slab(k, 0.3, 0.12, 0.16, i % 2 ? s.wall : '#b99866', -0.3 + (i % 2) * 0.36, 0, -0.14 + (i >> 1) * 0.26); sack(k, 0.48, 0.1, 0.9, '#a58a5c'); }, // 볕에 말리는 흙벽돌
      arms: (k, s) => { post(k, 1.3, s.frame, 0, 0, 0.12); k.box(0.7, 0.07, 0.07, s.frame, 0, 0.95); turn(k, [[0.15, 0.4], [0.19, 0.72], [0.13, 1.02]], 6, REED); },
      stone,
    },
  },
  {
    lampEvery: 12, banner: (s, cloth) => ({ top: 3.66, drop: 0.3, fly: 1.5, hang: false, bands: [cloth, s.trim, cloth, '#f1e7cf'] }),
    road: s => ({ width: 1.5, lanes: 1, course: 1.5, tones: ['#d9c79e', '#cfbc90', s.pave] }),
    kinds: {
      lamp: (k, s) => { k.frustum(0.3, 0.3, 0.92, 0.22, 0.22, s.wall); k.box(0.31, 0.1, 0.31, s.accent, 0, 0.06); turn(k, [[0.09, 0.92], [0.2, 1.02]], 6, '#c9b48a'); flame(k, 0.98, 1.2); }, // 흰 돌기둥 위의 기름 그릇
      cargo: (k, s) => { k.pot(-0.36, 0, 0, 1.3, '#d7b98a', s.trim); basket(k, 0.12, 0.26, 1, REED, '#d9c08c'); slab(k, 0.5, 0.3, 0.34, '#f1e7cf', 0.5, 0, -0.12); k.box(0.52, 0.05, 0.36, s.accent, 0.5, 0.12, -0.12); }, // 항아리, 바구니, 아마포 묶음
      plant: k => { turn(k, [[0.17, 0], [0.25, 0.32]], 6, '#c9a06a', -0.2); palm(k, -0.2, 0.28, 0, 1.15, '#8a6a44', LEAF); turn(k, [[0.11, 0], [0.16, 0.2]], 6, '#c9a06a', 0.34, 0, 0.14); shrub(k, 0.34, 0.18, 0.14, 0.17, '#6f9a4f'); }, // 대추야자 화분
      fence: (k, s) => { k.frustum(1.4, 0.32, 0.62, 1.4, 0.2, s.wall); k.box(1.42, 0.14, 0.34, '#3a3230', 0, 0); }, // 아래에 검은 띠를 두른 흰 흙담
      seat: (k, s) => { slab(k, 1, 0.09, 0.36, s.frame, 0, 0.32); for (const q of [-1, 1]) slab(k, 0.1, 0.32, 0.3, s.frame, q * 0.4); },
      pile: k => { for (const q of [-1, 1]) k.box(0.08, 0.08, 1.1, LOG, q * 0.22, 0, 0); slab(k, 0.6, 0.4, 0.5, '#efe4cb', 0, 0.08, -0.1); }, // 썰매에 실은 돌덩이
      arms: (k, s) => { frame(k, 1.1, 1, s.frame); plate(k, ARCHED, '#c9a06a', -0.3); spears(k, [0.1, 0.42], LOG2, '#b5743a'); }, // 위가 둥근 소가죽 방패
      stone: (k, s) => k.frustum(0.3, 0.24, 0.2, 0.2, 0.16, s.wall),
      pole: (k, s) => { k.frustum(0.3, 0.3, 0.2, 0.22, 0.22, s.wall); k.drum(0.03, 0.065, 3.5, 5, s.frame, 0, 0.2, 0, false); },
    },
  },
  {
    lampEvery: 9, banner: (s, cloth) => ({ top: 4.52, drop: 0.3, fly: 1.9, hang: false, bands: [cloth, s.accent, cloth, s.trim, '#f1e7cf'] }),
    road: () => ({ width: 2.2, lanes: 2, course: 1.3, tones: ['#e6d5ae', '#dcc99c', '#ead9b6', '#e1cfa6'], edge: { color: '#f1e7cf', width: 0.18, rise: 0.06 } }),
    kinds: {
      lamp: (k, s) => { k.frustum(0.36, 0.36, 0.14, 0.3, 0.3, s.base); turn(k, [[0.07, 0.14], [0.05, 1.2], [0.2, 1.42]], 6, s.wall); k.drum(0.2, 0.2, 0.05, 6, s.trim, 0, 1.3, 0, false); flame(k, 1.38, 1.1); }, // 꽃봉오리 모양으로 벌어진 등잔 기둥
      cargo: (k, s) => { chest(k, -0.3, -0.05, 0.56, 0.38, 0.4, s.wall, s.trim, 0.15); k.box(0.58, 0.06, 0.42, s.accent, -0.3, 0.14, -0.05, 0.15); k.pot(0.3, 0, 0.22, 1.5, s.wall, s.trim); basket(k, 0.62, -0.2, 0.9, REED, '#d9c08c'); }, // 색띠를 칠한 궤와 긴 항아리
      plant: (k, s) => { slab(k, 0.66, 0.4, 0.66, s.wall, -0.12); k.box(0.68, 0.08, 0.68, s.trim, -0.12, 0.3); palm(k, -0.12, 0.4, 0, 1.5, '#8a6a44', LEAF); slab(k, 0.34, 0.24, 0.34, s.wall, 0.52, 0, 0.16); shrub(k, 0.52, 0.2, 0.16, 0.18, '#6f9a4f'); },
      fence: (k, s) => { k.frustum(1.4, 0.3, 0.7, 1.4, 0.24, s.wall); k.frustum(1.4, 0.24, 0.1, 1.46, 0.36, s.frame, 0, 0.7); for (const x of [-0.35, 0.35]) k.box(0.16, 0.44, 0.32, x < 0 ? s.trim : s.accent, x, 0.14); }, // 세로 색띠와 벌어진 처마 돌
      seat: (k, s) => { slab(k, 1.1, 0.1, 0.4, s.wall, 0, 0.34); for (const q of [-1, 1]) slab(k, 0.16, 0.34, 0.34, s.base, q * 0.4); },
      pile: (k, s) => { for (const q of [-1, 1]) k.box(0.08, 0.08, 1.2, LOG, q * 0.24, 0, 0); slab(k, 0.64, 0.44, 0.56, s.wall, 0, 0.08, -0.1); slab(k, 0.4, 0.3, 0.4, s.base, 0.62, 0, 0.2); },
      arms: (k, s) => { frame(k, 1.2, 1, s.frame); plate(k, ARCHED, '#e8dcc0', -0.32); spears(k, [0.1, 0.44], LOG2, '#b5743a'); },
      stone: (k, s) => { k.frustum(0.34, 0.14, 0.6, 0.28, 0.1, s.wall); k.box(0.35, 0.07, 0.15, s.trim, 0, 0.36); }, // 위가 좁은 경계 돌
      pole: (k, s) => { k.frustum(0.36, 0.36, 0.26, 0.26, 0.26, s.wall); k.drum(0.03, 0.075, 4.3, 5, s.frame, 0, 0.26, 0, false).bead(0.06, s.frame, 0, 4.6, 0); },
    },
  },
];

// ───────── 중국 (`seori`): 움집과 붉은 항아리에서 다진 흙담과 기와, 붉은 기둥으로 ─────────
const TILE = '#6e757c';
/** 담 위에 얹는 기와 지붕 한 칸 */
const tileCap = (k: Kit, y: number, color: string, ridge: string) => { k.frustum(1.44, 0.46, 0.13, 1.44, 0, color, 0, y); k.box(1.44, 0.05, 0.07, ridge, 0, y + 0.1); };
const china: [Era3, Era3, Era3] = [
  {
    lampEvery: 0, road: () => null, banner: () => null,
    kinds: {
      cargo: (k, s) => { k.pot(-0.3, 0, 0.02, 1.3, s.accent, s.trim).pot(0.14, 0, 0.3, 0.95, '#b25a3a', s.trim); logs(k, 0.52, -0.1); }, // 검은 무늬를 두른 붉은 항아리와 땔감
      rack: (k, s) => { frame(k, 1, 1.15, s.frame); [-0.3, -0.1, 0.1, 0.3].forEach((x, i) => k.add(new THREE.ConeGeometry(0.07, 0.42, 4, 1, true).rotateX(Math.PI).translate(x, 0.84, 0), i % 2 ? '#d9b84e' : '#c9a63e')); }, // 조 이삭을 거꾸로 건 시렁
      fence: (k, s) => { for (const x of [-0.6, 0, 0.6]) post(k, 0.9, s.frame, x, 0, 0.07); k.box(1.4, 0.5, 0.05, '#8f7550', 0, 0.2).box(1.42, 0.05, 0.07, s.leaf, 0, 0.44); }, // 싸리를 엮은 울타리
      seat: logSeat,
      pile: (k, s) => { logs(k, -0.28, 0); k.bead(0.24, '#9a6a4a', 0.35, 0.12, 0.05, 0.6); k.pot(0.42, 0, -0.3, 0.7, s.accent, s.trim); }, // 땔감과 빚을 흙
      arms: (k, s) => { post(k, 1.3, s.frame, 0, 0, 0.12); k.box(0.7, 0.07, 0.07, s.frame, 0, 0.95); turn(k, [[0.15, 0.4], [0.19, 0.72], [0.13, 1.02]], 6, '#c9b77a'); },
      stone,
    },
  },
  {
    lampEvery: 12, banner: (s, cloth) => ({ top: 3.7, fly: 0.5, drop: 1.7, hang: false, bands: [cloth, cloth, cloth, s.trim] }),
    road: s => ({ width: 1.5, lanes: 1, course: 1.5, tones: ['#a9a08e', '#9f9684', s.pave] }),
    kinds: {
      lamp: (k, s) => { slab(k, 0.3, 0.16, 0.3, s.base); k.drum(0.045, 0.06, 1.3, 5, s.frame, 0, 0.16, 0, false); turn(k, [[0.05, 1.44], [0.16, 1.52]], 6, s.trim); flame(k, 1.48, 1.15); }, // 나무 기둥 위의 청동 등잔
      cargo: (k, s) => { k.pot(-0.34, 0, 0.02, 1.5, '#7d6b58', s.trim); slab(k, 0.5, 0.3, 0.36, '#c8b06a', 0.24, 0, -0.1); k.box(0.52, 0.05, 0.38, s.frame, 0.24, 0.13, -0.1); chest(k, 0.36, 0.34, 0.4, 0.24, 0.3, LOG2, s.frame, -0.3); }, // 물독, 짚으로 싼 짐, 나무 궤
      plant: (k, s) => { slab(k, 0.6, 0.3, 0.44, s.base, -0.12); pine(k, -0.12, 0.28, 0, 1.05, '#6a4a34', DARK); k.bead(0.17, '#8c8a84', 0.42, 0.1, 0.14, 0.8); }, // 돌 화분의 작은 소나무
      fence: (k, s) => { k.frustum(1.4, 0.34, 0.58, 1.4, 0.28, s.base); k.box(1.41, 0.03, 0.33, '#8f7a55', 0, 0.28); tileCap(k, 0.58, TILE, '#565c63'); }, // 다진 흙담과 기와
      seat: (k, s) => { for (const q of [-1, 1]) k.drum(0.17, 0.2, 0.36, 6, s.base, q * 0.3, 0, 0); }, // 돌 걸상
      pile: (k, s) => { for (let i = 0; i < 3; i++) k.box(0.5, 0.09, 0.34, i % 2 ? s.roof2 : s.roof, -0.25, i * 0.09, 0, 0.08 * i); k.box(0.16, 0.16, 1.1, s.frame, 0.35, 0, 0).box(0.16, 0.16, 1.1, LOG2, 0.52, 0, 0.05); }, // 기와 더미와 들보
      arms: (k, s) => { frame(k, 1.1, 1, s.frame); spears(k, [-0.3, 0, 0.3], LOG2, '#b08a48'); for (const x of [-0.3, 0, 0.3]) k.cone(0.05, 0.14, 4, s.leaf, x * 0.92, 1.36, 0); },
      stone,
      pole: (k, s) => { slab(k, 0.3, 0.18, 0.3, s.base); k.drum(0.035, 0.06, 3.6, 5, s.frame, 0, 0.18, 0, false).bead(0.07, s.trim, 0, 3.82, 0); },
    },
  },
  {
    lampEvery: 9, banner: (s, cloth) => ({ top: 4.34, fly: 0.55, drop: 2.1, hang: false, bands: [cloth, cloth, cloth, cloth, s.trim] }),
    road: () => ({ width: 2, lanes: 3, course: 0.62, tones: ['#8f9296', '#858a8f', '#989a9c', '#7f8388'], edge: { color: '#63686e', width: 0.14, rise: 0.03 } }),
    kinds: {
      lamp: (k, s) => { slab(k, 0.34, 0.18, 0.34, s.base); turn(k, [[0.06, 0.18], [0.045, 1.38], [0.1, 1.44]], 6, s.frame); turn(k, [[0.06, 1.44], [0.18, 1.53]], 6, s.trim); flame(k, 1.49, 1.1); }, // 붉은 등 받침
      cargo: (k, s) => { chest(k, -0.3, -0.05, 0.56, 0.34, 0.4, '#4a1f1c', '#1c1a1b', 0.12); for (let i = 0; i < 3; i++) k.box(0.13, 0.13, 0.6, ['#8c2f26', s.accent, '#d9b24c'][i], [0.2, 0.34, 0.27][i], i > 1 ? 0.13 : 0, 0.22); k.pot(0.6, 0, -0.22, 1.4, '#6f6a64', s.trim); }, // 옻칠한 궤, 비단 필, 물독
      plant: (k, s) => { slab(k, 0.64, 0.34, 0.5, s.base, -0.12); k.box(0.68, 0.06, 0.54, s.roof2, -0.12, 0.3); pine(k, -0.12, 0.34, 0, 1.25, '#6a4a34', DARK); k.bead(0.2, '#8c8a84', 0.46, 0.12, 0.14, 0.9); },
      fence: (k, s) => { k.frustum(1.4, 0.26, 0.74, 1.4, 0.24, s.wall); k.box(1.41, 0.12, 0.28, s.base, 0, 0); tileCap(k, 0.74, s.roof, s.roof2); post(k, 0.86, s.frame, 0.7, 0, 0.1); }, // 흰 담, 기와, 붉은 기둥
      seat: (k, s) => { slab(k, 1.1, 0.1, 0.38, s.base, 0, 0.34); for (const q of [-1, 1]) slab(k, 0.18, 0.34, 0.32, '#8c8a84', q * 0.38); },
      pile: (k, s) => { for (let i = 0; i < 4; i++) slab(k, 0.44, 0.12, 0.22, i % 2 ? '#8f9296' : '#7f8388', -0.28 + (i % 2) * 0.03, (i >> 1) * 0.12, -0.12 + (i % 2) * 0.24); k.box(0.16, 0.16, 1.2, s.frame, 0.4, 0, 0).box(0.16, 0.16, 1.2, s.frame, 0.58, 0, 0.04); }, // 잿빛 벽돌과 붉은 들보
      arms: (k, s) => { frame(k, 1.2, 1, s.frame); spears(k, [-0.32, 0, 0.32], '#3a2a24', STEEL, 1.9); for (const x of [-0.32, 0, 0.32]) k.cone(0.055, 0.16, 4, '#b02a22', x * 0.92, 1.46, 0); },
      stone: (k, s) => { slab(k, 0.44, 0.12, 0.26, s.base); slab(k, 0.34, 0.6, 0.1, '#8c8a84', 0, 0.12); }, // 글 없는 돌패
      pole: (k, s) => { slab(k, 0.34, 0.22, 0.34, s.base); k.drum(0.035, 0.065, 4.2, 5, s.frame, 0, 0.22, 0, false).bead(0.075, s.trim, 0, 4.46, 0); },
    },
  },
];

// ───────── 아즈텍 (`neoul`): 풀집과 옥수수에서 회칠한 길, 붉은 띠와 꽃으로 ─────────
const MAIZE = '#e3c04a', BLOOM = '#f0a030', CACTUS = '#5f9a5a';
const aztec: [Era3, Era3, Era3] = [
  {
    lampEvery: 0, road: () => null, banner: () => null,
    kinds: {
      cargo: (k, s) => { logs(k, -0.3, 0); basket(k, 0.3, 0.2, 1, s.roof2, MAIZE); k.bead(0.15, '#c9a24c', 0.56, 0.13, -0.2, 0.9).bead(0.11, '#b98a3c', 0.36, 0.1, -0.3, 0.9); }, // 땔감, 옥수수 바구니, 조롱박
      rack: (k, s) => { frame(k, 1, 1.15, s.frame); [-0.3, -0.1, 0.1, 0.3].forEach((x, i) => k.add(new THREE.ConeGeometry(0.075, 0.4, 4, 1, true).rotateX(Math.PI).translate(x, 0.86, 0), i % 2 ? MAIZE : '#d9a83e')); }, // 말리는 옥수수
      fence: (k, s) => { for (const q of [-1, 1]) post(k, 1, s.frame, q * 0.64, 0, 0.07); k.box(1.4, 0.86, 0.04, '#b5a468', 0, 0.02).box(1.42, 0.05, 0.06, s.trim, 0, 0.56); }, // 수숫대 울타리
      seat: logSeat,
      pile: (k, s) => { slab(k, 0.42, 0.26, 0.36, s.base, -0.25); k.bead(0.13, '#2c2a30', 0.2, 0.07, 0.1, 0.6).bead(0.1, '#3a3840', 0.4, 0.06, -0.12, 0.6).bead(0.08, '#2c2a30', 0.14, 0.05, -0.2, 0.6); }, // 떼어 낸 검은 돌날
      arms: (k, s) => { post(k, 1.3, s.frame, 0, 0, 0.12); k.box(0.7, 0.07, 0.07, s.frame, 0, 0.95); turn(k, [[0.15, 0.4], [0.19, 0.72], [0.13, 1.02]], 6, '#c9b77a'); },
      stone,
    },
  },
  {
    lampEvery: 12, banner: (s, cloth) => ({ top: 3.42, fly: 0.46, drop: 1.4, hang: false, bands: [cloth, '#f4eee0', cloth, s.trim] }),
    road: s => ({ width: 1.5, lanes: 1, course: 1.5, tones: ['#cfc4a6', '#c8bc9c', s.pave] }),
    kinds: {
      lamp: (k, s) => { k.frustum(0.36, 0.36, 0.7, 0.28, 0.28, s.wall); k.box(0.34, 0.1, 0.34, s.trim, 0, 0.42); turn(k, [[0.13, 0.7], [0.25, 0.86]], 6, '#6a645e'); flame(k, 0.78, 1.5); }, // 붉은 띠를 두른 돌 화로
      cargo: (k, s) => { basket(k, -0.34, 0, 1.1, '#b59a5c', '#f0ead8'); basket(k, 0.1, 0.3, 0.9, '#a88a4c', '#6a4630'); for (let i = 0; i < 3; i++) k.box(0.5, 0.07, 0.36, [s.accent, '#f0ead8', s.trim][i], 0.5, i * 0.07, -0.14); }, // 목화와 카카오 바구니, 개어 쌓은 천
      plant: k => { turn(k, [[0.13, 0], [0.22, 0.26]], 6, TERRA, -0.3); nopal(k, -0.3, 0.2, 0, 1, CACTUS); turn(k, [[0.12, 0], [0.19, 0.22]], 6, '#c27a4c', 0.26, 0, 0.14); shrub(k, 0.26, 0.2, 0.14, 0.16, '#6f9a4f'); for (const [x, z] of [[0.2, 0.2], [0.34, 0.1], [0.26, 0.02]]) k.cone(0.06, 0.09, 4, BLOOM, x, 0.46, z); }, // 선인장과 꽃 화분
      fence: k => { for (const [x, h] of [[-0.54, 1.05], [-0.18, 1.3], [0.18, 1.12], [0.54, 1.24]]) k.drum(0.075, 0.085, h, 5, CACTUS, x, 0, 0); }, // 기둥선인장 울타리
      seat: (k, s) => { slab(k, 1, 0.3, 0.4, s.wall); k.box(1.02, 0.07, 0.42, s.trim, 0, 0.1); },
      pile: k => { slab(k, 0.46, 0.3, 0.36, '#8a4a40', -0.28); slab(k, 0.4, 0.26, 0.32, '#7a4038', -0.2, 0.3, 0.02); sack(k, 0.4, 0.1, 1, '#f0ead8'); }, // 붉은 구멍돌과 회 자루
      arms: (k, s) => { frame(k, 1.1, 1, s.frame); plate(k, ROUND, s.accent, -0.3); spears(k, [0.1, 0.42], LOG2, '#2c2a30'); }, // 둥근 방패와 창
      stone: (k, s) => k.frustum(0.3, 0.24, 0.2, 0.2, 0.16, s.wall),
      pole: (k, s) => { k.frustum(0.3, 0.3, 0.2, 0.22, 0.22, s.wall); k.drum(0.03, 0.055, 3.3, 5, s.frame, 0, 0.2, 0, false).bead(0.09, '#f4eee0', 0, 3.56, 0, 1.3); },
    },
  },
  {
    lampEvery: 9, banner: (s, cloth) => ({ top: 4.08, fly: 0.5, drop: 1.8, hang: false, bands: [cloth, '#f4eee0', cloth, s.roof2, '#f4eee0'] }),
    road: s => ({ width: 2.2, lanes: 1, course: 1.8, tones: ['#efe9da', '#e8e1cf', '#f2ecdf'], edge: { color: s.roof2, width: 0.22, rise: 0 } }),
    kinds: {
      lamp: (k, s) => { slab(k, 0.6, 0.18, 0.6, s.wall); slab(k, 0.42, 0.3, 0.42, s.wall, 0, 0.18); k.box(0.44, 0.08, 0.44, s.roof2, 0, 0.3); turn(k, [[0.15, 0.48], [0.29, 0.68]], 6, '#6a645e'); flame(k, 0.58, 1.7); }, // 단 위의 돌 화로
      cargo: (k, s) => { basket(k, -0.36, 0, 1.15, '#b59a5c', '#f0ead8'); basket(k, 0.08, 0.3, 0.95, '#a88a4c', '#6a4630'); for (let i = 0; i < 3; i++) slab(k, 0.5, 0.09, 0.36, [s.trim, '#f0ead8', s.roof2][i], 0.5, i * 0.09, -0.14); k.pot(0.58, 0, 0.3, 0.9, s.roof2, s.wall); },
      plant: (k, s) => { slab(k, 0.66, 0.34, 0.66, s.wall, -0.12); k.box(0.68, 0.08, 0.68, s.roof2, -0.12, 0.2); agave(k, -0.12, 0.34, 0, 1.15, '#4f9a7a'); slab(k, 0.34, 0.24, 0.34, s.wall, 0.52, 0, 0.16); for (const [x, z] of [[0.46, 0.2], [0.58, 0.12], [0.5, 0.06]]) k.cone(0.08, 0.11, 4, BLOOM, x, 0.24, z); }, // 용설란과 꽃 화분
      fence: (k, s) => { k.frustum(1.4, 0.3, 0.6, 1.4, 0.26, s.wall); k.box(1.42, 0.13, 0.31, s.roof2, 0, 0.4); for (const x of [-0.42, 0, 0.42]) k.box(0.1, 0.1, 0.34, s.wall, x, 0.415); }, // 붉은 띠에 둥근 돌을 한 줄로 박은 담
      seat: (k, s) => { slab(k, 1.1, 0.34, 0.42, s.wall); k.box(1.12, 0.08, 0.44, s.trim, 0, 0.12); },
      pile: (k, s) => { slab(k, 0.5, 0.32, 0.4, s.wall, -0.28); slab(k, 0.44, 0.28, 0.36, '#8a4a40', 0.3, 0, 0.06); slab(k, 0.36, 0.24, 0.3, '#7a4038', 0.26, 0.28, 0.04); },
      arms: (k, s) => { frame(k, 1.2, 1, s.frame); plate(k, ROUND, s.trim, -0.32); spears(k, [0.1, 0.44], LOG2, '#2c2a30'); },
      stone: (k, s) => { k.frustum(0.34, 0.3, 0.34, 0.26, 0.22, s.wall); k.box(0.35, 0.07, 0.31, s.roof2, 0, 0.16); },
      pole: (k, s) => { slab(k, 0.4, 0.26, 0.4, s.wall); k.drum(0.03, 0.06, 3.9, 5, s.frame, 0, 0.26, 0, false).bead(0.1, s.trim, 0, 4.22, 0, 1.4); },
    },
  },
];

const LOOKS: Record<FactionId, [Era3, Era3, Era3]> = { moru: rome, irang: egypt, seori: china, neoul: aztec };
const made = new Map<string, TownLook>();

/** 한 문명, 한 시대의 길과 소품. 한 번 만든 것은 다시 쓴다. */
export function townLook(f: FactionId, era: LookEra): TownLook {
  const key = `${f}${era}`;
  let look = made.get(key);
  if (!look) {
    const e = LOOKS[f][era], s = CIVS[f].styles[era], cloth = FACTIONS[f].color, props: TownLook['props'] = {};
    for (const [kind, draw] of Object.entries(e.kinds) as [PropKind, Draw][]) {
      const k = new Kit();
      draw(k, s, cloth);
      const g = k.build();
      let fire = 0;
      if (g.glow) { g.glow.computeBoundingBox(); fire = g.glow.boundingBox!.min.y; }
      props[kind] = { ...g, fire };
    }
    made.set(key, (look = { props, road: e.road(s), banner: e.banner(s, cloth), lampEvery: e.lampEvery }));
  }
  return look;
}
