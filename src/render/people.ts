import * as THREE from 'three';
import { swingPose } from '../sim/combat';
import { BEAT, FACTIONS, WILD } from '../sim/config';
import { WEAPONS } from '../sim/items';
import { floating } from '../sim/ride-move';
import { weaponOf } from '../sim/stats';
import type { FactionId, GameState, Job, ResourceKind, SkillId, Unit, WeaponKind } from '../sim/types';
import { bandOf } from './bands';
import { isBeast } from './beasts';
import { ENGINES, seatSpot } from './engines';
import { aboard, ownSeat, ownTurn, OWN_RIDES, CARRY, type Aboard } from './own-rides';
import { openSeat } from '../sim/ride-crew';
import { follow, type Followed } from './follow';
import { cadence } from './gait';
import { Heroes } from './hero';
import { sendInstances } from './instances';
import { CIVS as DRESS } from './looks';
import { BOW, CROSSBOW, mask, tintMaterial, type BodyKind, type Mask, type Optional } from './npcParts';
import { CARGO, PERSON, SHADOW } from './person';
import { DETAIL } from './personDetail';
import { clamp, ease, lerp, TAU, type P3 } from './sculpt';
import { shadowOnly } from './shadowOnly';
import { heightAt } from './terrain';
import { floorOf } from './vehicles';

const CAP = 256;
/** 카메라 가까이 있는 사람만 세밀하게 그린다. */
const NEAR = 17, NEAR_MAX = 22, NEAR_CAP = NEAR_MAX * 2;
/** 뼈대 모델로 그리는 주인공의 수. 넘치면 가벼운 모델로 그린다. */
const RIG_MAX = 6;
/** 그림자만 드리우는 부품과 멀리 볼 부품의 이름 앞에 붙인다. */
const SHADE = 's:', FAR = 'f:';
/** 걸음이 이만큼(몸 크기로 나눈 m/s) 잦아들 때까지는 멈춘 뒤에도 걷는 모습으로 그린다. */
const SLOW = 0.15;
const tones = new Map<string, THREE.Color>();
const color = (hex: string): THREE.Color => { let c = tones.get(hex); if (!c) tones.set(hex, (c = new THREE.Color(hex))); return c; };
const SKINS = ['#e6b48c', '#d79e74', '#c08660', '#f0c6a2', '#a66f4d'].map(c => color(c)), HAIRS = ['#33241d', '#5a3a26', '#7b4f2e', '#211c1e', '#94683c', '#8d8780'].map(c => color(c));
const pick = <T>(list: readonly T[], id: number, salt: number): T => list[((id * 2654435761 + salt * 40503) >>> 7) % list.length];
const paint = <K extends string>(table: Record<K, string>) => Object.fromEntries(Object.entries<string>(table).map(([k, c]) => [k, color(c)])) as Record<K, THREE.Color>;
const CARGO_COLOR = paint<ResourceKind>({ wood: '#94663c', stone: '#9ba0a2', food: '#d5476a', meat: '#a8483c', hide: '#9b7350', herb: '#6fa35a', fiber: '#cdbf83', copper: '#c97b45', iron: '#737b86', gem: '#8fd6e8', gold: '#e8b54a', coal: '#2c2f35', oil: '#3a2f40' });
/** 시대마다 다른 날붙이의 재질: 뼈와 돌, 청동, 강철 */
const METALS = '#d9ccae #d3ab6e #b4bec6', METAL = METALS.split(' ').map(c => color(c));
/** 야만인이 시대마다 쓰는 재질: 돌, 돌, 낡은 쇠, 낡은 쇠, 거무스름한 쇠 */
const SCRAP = '#96918a #96918a #8b9197 #8b9197 #7d848a'.split(' ').map(c => color(c));
/** 옷 색 표가 없는 문명이 입는 물들이지 않은 천의 색 */
const LINEN = color('#d8cfb2');
/** 멀리서 주인공의 직업을 알려 주는 목도리 색 */
const JOB = paint<Job>({ gatherer: '#7fae5c', builder: '#d39a4a', crafter: '#8fc7dc', soldier: '#d8dde0' });
const WHITE = new THREE.Color('#ffffff'), GOOD = new THREE.Color('#8fd160'), BAD = new THREE.Color('#ec6a4c');
const ONE = new THREE.Vector3(1, 1, 1), DOWN = new THREE.Vector3(0, -1, 0), UP = new THREE.Vector3(0, 1, 0), FRONT = new THREE.Vector3(0, 0, 1);
const wrap = (a: number) => a - Math.floor(a / TAU) * TAU;

// 몸의 치수. 관절이 뼈대 모델과 같은 자리에 온다. 앞은 z+, 왼쪽은 x+.
const HIP = 0.95, HIP_X = 0.105, THIGH = 0.45, SHIN = 0.5, SH_Y = 1.36, SH_X = 0.262, UPPER = 0.26, FORE = 0.275;
/** 다리를 거의 다 편 길이, 발목에서 발끝까지의 길이, 한 발을 디디는 동안 몸이 갈 수 있는 가장 먼 거리 */
const REACH = HIP * 0.985, TOE = 0.19, STRIDE = 1.12;
/** 걸음 한 바퀴에서 한 발이 땅을 디디는 구간(라디안). 걸을 때는 반 바퀴를 넘어 두 발이 함께 닿는 때가 있고, 달릴 때는 모자라 두 발이 다 뜨는 때가 있다. */
const stanceOf = (run: number): number => lerp(1.12, 0.62, run) * Math.PI;
/** 발이 엉덩이보다 x만큼 뒤에 있을 때 발끝으로 디뎌 뒤꿈치가 들리는 높이 */
const heelOf = (x: number): number => (x > 0 ? (TOE * x) / HIP : 0);
/** 발이 엉덩이보다 x만큼 뒤에 있을 때 다리가 닿는 골반 높이 */
const roomAt = (x: number): number => Math.sqrt(Math.max(0.09, REACH * REACH - x * x)) + heelOf(x);
/** 발목이 엉덩이에서 뒤로 x, 아래로 h인 곳에 오게 하는 넓적다리 각도와 무릎 각도를 out[o], out[o + 1]에 적는다. 닿지 않으면 그쪽으로 다리를 편다. */
function legTo(x: number, h: number, out: Float32Array, o: number): void {
  const d = clamp(Math.sqrt(x * x + h * h), 0.2, HIP * 0.999);
  out[o] = Math.atan2(x, h) - Math.acos(clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1));
  out[o + 1] = Math.PI - Math.acos(clamp((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN), -1, 1));
}
const GAIT = new Float32Array(2);

type Held = 'none' | 'spear' | 'bow' | 'crossbow' | 'gun' | 'blade' | 'club' | 'sling';
/**
 * 입히는 색. c는 진영의 색, m과 l은 그 문명이 그 시대에 입는 옷의 바탕색과 물들이지 않은 천의 색(주인공의 옷과 같은 색),
 * g는 그 시대에 쓰는 날붙이의 재질, s는 살, h는 머리털, j는 직업의 색이고 나머지는 정해진 색이다.
 * 진영의 색은 깃, 띠, 방패처럼 작은 곳에만 쓰고 넓은 옷은 m이나 l, 정해진 색으로 칠한다.
 * 야만인에게 m은 그 무리가 그 시대에 입는 옷의 색(bands.ts)이고 l은 그것을 조금 밝힌 색이다.
 */
type Tint = THREE.Color | 'c' | 'm' | 'l' | 'g' | 's' | 'h' | 'j';
const tint = (t: string): Tint => {
  if (t.length > 1) return color(t);
  if (!'cmlgshj'.includes(t)) throw new Error(`모르는 색: ${t}`);
  return t as Tint;
};
const NONE: Mask = [0, 0];

/** 멀리 볼 무기의 치수: [손 뒤로 나온 길이, 전체 길이, 너비, 두께, 자루 색, 끝 색] */
type Far = [number, number, number, number, Tint, Tint];
/** 손에 드는 것: 드는 자세, 가까이 볼 부품과 거기서 켤 부분, 크기, 두 손으로 드는가, 멀리 볼 모양(없으면 활) */
interface Arm { held: Held; part: string; opts: Mask; big: number; two: boolean; far: Far | null }
const arm = (held: Held, part: string, opts: string, far: Far | null, big = 1, two = false): Arm => ({ held, part, opts: opts ? mask(part as Optional, opts) : NONE, big, two, far });
const WOOD = tint('#8a6a44'), SHAFT: Far = [0.8, 2.47, 0.05, 0.05, WOOD, 'g'], EDGE: Far = [0.1, 0.92, 0.055, 0.055, 'g', 'g'], HAFT: Far = [0.14, 0.86, 0.085, 0.085, tint('#7a5a3c'), 'g'];
/** 무기의 가짓수. 새 무기는 여기에 한 줄을 보탠다. */
const ARMS = {
  none: arm('none', '', '', null),
  spear: arm('spear', 'spear', 'leaf flag', SHAFT), // 잎 모양 날과 진영 색 깃
  lance: arm('spear', 'spear', 'leaf tuft', SHAFT, 0.94), // 날 밑에 술을 단 조금 짧은 창
  ji: arm('spear', 'spear', 'ji tuft', SHAFT, 1.06, true), // 옆으로 날이 뻗은 긴 창, 두 손으로 든다
  edged: arm('spear', 'spear', 'broad tuft', SHAFT, 0.97), // 검은 돌날을 두른 넓적한 창
  bow: arm('bow', 'bow', '', null),
  crossbow: arm('crossbow', 'bow', 'stock', null),
  gun: arm('gun', 'gun', '', [0.4, 1.36, 0.06, 0.06, tint('#6e4a30'), tint('#4a4c52')]),
  repeater: arm('gun', 'gun', 'box', [0.34, 1.12, 0.07, 0.07, tint('#4a3528'), tint('#4a4c52')], 0.82), // 짧고 굵은 연발총
  blade: arm('blade', 'blade', 'steel', EDGE),
  short: arm('blade', 'blade', 'steel', EDGE, 0.84), // 짧은 찌르는 칼
  saber: arm('blade', 'blade', 'steel', EDGE, 1.1), // 긴 칼
  khopesh: arm('blade', 'blade', 'khopesh', [0.1, 0.9, 0.08, 0.04, 'g', 'g']), // 낫처럼 휜 칼
  paddle: arm('blade', 'blade', 'paddle', [0.1, 0.9, 0.12, 0.035, WOOD, 'g']), // 검은 돌날을 박은 납작한 나무칼
  club: arm('club', 'club', 'stone', HAFT), // 돌을 동여맨 몽둥이
  axe: arm('club', 'club', 'axe', HAFT),
  maul: arm('club', 'club', 'maul', HAFT),
  pick: arm('club', 'club', 'pick', HAFT, 0.8), // 캘 때 쓰는 곡괭이
  hammer: arm('club', 'club', 'maul', HAFT, 0.62), // 지을 때 쓰는 망치
  flint: arm('spear', 'spear', 'leaf', SHAFT, 0.9), // 돌촉을 단 짧은 창
  sling: arm('sling', 'sling', '', [0, 0.6, 0.04, 0.04, tint('#d8ccaa'), tint('#7a5a3c')]),
} satisfies Record<string, Arm>;
/** 주인공이 든 무기 */
const HELD: Record<WeaponKind, Arm> = { blade: ARMS.blade, spear: ARMS.spear, cleaver: ARMS.axe, maul: ARMS.maul, bow: ARMS.bow, gun: ARMS.gun };

/** 방패: 켤 부분(가까이, 멀리), 크기를 맞추는 배율 [가로, 세로, 휜 정도], 바탕과 테의 색 */
interface Guard { opts: Mask; far: Mask; scale: P3; face: Tint; rim: Tint }
/** w와 h는 방패의 너비와 높이(m), deep은 휜 정도 */
const guard = (opts: string, w: number, h: number, deep: number, face: string, rim: string): Guard => ({ opts: mask('shield', opts), far: mask('shield', opts, true), scale: [w / 0.54, h / 0.84, deep], face: tint(face), rim: tint(rim) });
/** 주인공이 칼과 함께 드는 둥근 방패 */
const ROUND = guard('tRound bRound boss', 0.52, 0.52, 1, 'c', 'g');
/**
 * 야만인이 손에 든 것. 무엇을 들었는지는 규칙에서 읽어 이름으로 알려 주고(bands.ts의 bandOf), 여기서는 그 이름을 이 모델의 무기와 방패에 잇는다.
 * 방패는 널빤지를 쇠띠로 묶은 것과 주워 온 철판이다.
 */
const BAND_ARMS: Record<string, Arm> = { w_club: ARMS.club, w_sling: ARMS.sling, w_spear: ARMS.flint, w_sword: ARMS.blade, w_axe: ARMS.axe, w_maul: ARMS.maul, w_bow: ARMS.bow, w_gun: ARMS.gun, w_repeater: ARMS.repeater };
const BAND_GUARDS: Record<string, Guard> = { w_planks: guard('tFlat bFlat straps', 0.58, 0.68, 0.6, '#8a6a44', '#7d848a'), w_plate: guard('tFlat bFlat patch slit', 0.56, 0.95, 0.45, '#727a80', '#5c6368') };

/** 한 사람의 차림: 몸 부품과 거기서 켤 부분, 색, 든 것 */
interface Look {
  body: BodyKind; feats: Mask; far: Mask;
  top: Tint; bottom: Tint; trim: Tint; gear: Tint; head: Tint;
  sleeve: Tint; fore: Tint; cuff: Tint; thigh: Tint; shin: Tint; boot: Tint;
  arm: Arm; guard: Guard | null;
  /** 이 차림만 따로 쓰는 살색 */
  skins: THREE.Color[] | null;
}
/**
 * 차림 하나를 적는다. feats는 몸에서 켤 부분(npcParts의 OPTIONS.merc)이고,
 * colors는 '윗도리 아랫도리 꾸밈 장비 머리쓰개 | 소매 아래팔 소맷부리 넓적다리 정강이 신'의 색이다. t는 윗도리와 같은 색.
 * 머리쓰개 색은 머리털(hair, long, knot)과 투구(helm)에 함께 입힌다.
 */
function wear(feats: string, colors: string, held: keyof typeof ARMS = 'none', shield: Guard | null = null, skins = '', body: BodyKind = 'merc'): Look {
  const list = colors.replace('|', ' ').split(' ').filter(Boolean);
  if (list.length !== 11) throw new Error(`색은 열한 가지여야 한다: ${colors}`);
  const [top, bottom, trim, gear, head, sleeve, fore, cuff, thigh, shin, boot] = list.map(c => tint(c === 't' ? list[0] : c));
  const plain = body === 'hero';
  // 용병과 주민의 자락은 바지 차림(slim)이 아니면 늘 켠다. 큰길까지의 차림은 자락을 따로 적지 않는다.
  if (body === 'merc' && !feats.split(' ').includes('slim')) feats += ' skirt';
  return { body, feats: plain ? NONE : mask(body, feats), far: plain ? NONE : mask(body, feats, true), top, bottom, trim, gear, head, sleeve, fore, cuff, thigh, shin, boot, arm: ARMS[held], guard: shield, skins: skins ? skins.split(' ').map(c => color(c)) : null };
}
/** 멀리 보이는 주인공의 차림. 장비 갈래는 직업을 알려 주는 목도리다. */
const HERO = wear('', 'c c c j h | c s #6f4a33 #5b5048 #5b5048 #4a3628', 'none', null, '', 'hero');
/** 야만인의 차림 하나. 손에 든 것은 규칙에서 읽으므로 적지 않는다. */
const rag = (feats: string, colors: string): Look => wear(feats, colors, 'none', null, '', 'band');
type Wild = 'raider' | 'slinger' | 'chief';
/**
 * 야만인의 시대별 차림: 첫불, 돌터, 큰길, 굴뚝, 번갯불. 앞에 서는 사람(raider), 쏘는 사람(slinger), 두목(chief)이 같은 무리의 옷을 입는다.
 * 떠돌이와 도적 떼로만 그린다. 낡고 기운 옷과 주워 모은 물건뿐이고, 실제 민족의 옷이나 무늬, 표지는 쓰지 않는다(docs/15-npc.md).
 * 털가죽 어깨걸이 → 두건 → 가죽 모자와 징 박은 조끼 → 챙 모자와 목수건 → 앞챙 모자와 주머니 조끼. 두목은 누더기 망토를 두르고 화약을 쓰는 시대에는 화약 단지를 찬다.
 */
const RAGS: Record<Wild, Look[]> = {
  raider: [
    rag('hair mop fur', 's m #84493c #8d7558 h | s s #8a7459 s s #8a7459'),
    rag('hood mantle', 'm #9a7a4e #84493c #8a6c4a h | t s s s #8a7459 #6b543c'),
    rag('cap vest studs', 'm #7d6c5c #84493c #6a4f3a h | t t #6a4f3a #6f6558 #6f6558 #4a3a2c'),
    rag('hair brim scarf strap', 'm #5f584e #84493c #5a4b3f h | t t #5a4b3f #5f584e #5f584e #3f342b'),
    rag('hair peak vest pockets', 'm #4f5348 #84493c #5f6558 h | t t #5f6558 #4f5348 #4f5348 #38342e'),
  ],
  slinger: [
    rag('hair mop fur pouch', 's m #84493c #8d7558 h | s s #8a7459 s s #8a7459'),
    rag('hood mantle quiver', 'm #9a7a4e #84493c #8a6c4a h | t s s s #8a7459 #6b543c'),
    rag('cap vest quiver', 'm #7d6c5c #84493c #6a4f3a h | t t #6a4f3a #6f6558 #6f6558 #4a3a2c'),
    rag('hair brim scarf strap pouch', 'm #5f584e #84493c #5a4b3f h | t t #5a4b3f #5f584e #5f584e #3f342b'),
    rag('hair peak vest pockets strap', 'm #4f5348 #84493c #5f6558 h | t t #5f6558 #4f5348 #4f5348 #38342e'),
  ],
  chief: [
    rag('hair mop fur cape', 's m #84493c #8d7558 h | s s #8a7459 s s #8a7459'),
    rag('hood cape', 'm #9a7a4e #84493c #8a6c4a h | t s #6b543c s #8a7459 #6b543c'),
    rag('cap vest studs cape', 'm #7d6c5c #84493c #6a4f3a h | t t #6a4f3a #6f6558 #6f6558 #4a3a2c'),
    rag('hair brim scarf strap pouch jar cape', 'm #5f584e #84493c #5a4b3f h | t t #5a4b3f #5f584e #5f584e #3f342b'),
    rag('hair peak vest pockets strap jar cape', 'm #4f5348 #84493c #5f6558 h | t t #5f6558 #4f5348 #4f5348 #38342e'),
  ],
};
/** 종류마다 다른 몸집: [키, 팔다리의 굵기, 몸통의 너비]. 몸 부품은 너비 1로 만들고 그릴 때 이만큼 늘인다. */
const BUILD: Record<string, [number, number, number]> = {
  hero: [1.02, 1, 1], pikeman: [0.88, 1, 1], archer: [0.87, 0.94, 0.96], bulwark: [0.93, 1.2, 1.1], musketeer: [0.9, 1, 1], villager: [0.86, 0.95, 0.97],
  raider: [0.9, 1.06, 1.04], slinger: [0.84, 0.88, 0.9], chief: [1.16, 1.2, 1.15],
};
/** 걸음의 박자와 보폭을 잴 때 쓰는 몸의 크기 */
const tallOf = (u: Unit): number => (BUILD[u.kind] ?? BUILD.pikeman)[0];

type Merc = 'pikeman' | 'archer' | 'bulwark' | 'musketeer';
/** 문명마다 차림이 다른 사람: 용병 넷과 주민 */
type Folk = Merc | 'villager';
/**
 * 시대마다 한 칸씩 적는 표: 첫불, 돌터, 큰길, 굴뚝, 번갯불. 뒤의 두 칸이 없는 표는 큰길의 칸으로 그린다.
 * 주인공의 옷 색 표(looks의 tones)와 같은 방식이라, 종류 하나의 차림만 먼저 늘려도 되고 다른 문명을 기다릴 것이 없다.
 */
type Ages<T> = [T, T, T, ...T[]];
/** 이 시대에 쓸 칸. 그 시대의 칸을 아직 만들지 않았으면 가진 마지막 칸으로 그린다. */
const inAge = <T>(list: readonly T[], era: number): T => list[Math.min(era, list.length - 1)];
/** 한 문명의 사람들: 살색과 머리털 색, 시대마다 쓰는 날붙이의 재질, 용병 종류와 주민의 시대별 차림 */
interface CivLook { skins: THREE.Color[]; hairs: THREE.Color[]; metal: THREE.Color[]; kinds: Record<Folk, Ages<Look>> }
const people = (skins: string, hairs: string, metal: string, kinds: Record<Folk, Ages<Look>>): CivLook => ({ skins: skins.split(' ').map(c => color(c)), hairs: hairs.split(' ').map(c => color(c)), metal: metal.split(' ').map(c => color(c)), kinds });
const always = (l: Look): Ages<Look> => [l, l, l];
/**
 * 문명마다 다른 용병의 차림. 안쪽 아이디는 그대로이고 뜻은 moru 로마, irang 이집트, seori 중국, neoul 아즈텍이다.
 * 옷과 장비는 역사 자료의 규칙(재료, 윤곽, 색)만 따르고 가벼운 모델에 맞게 새로 그렸다. 임금만 쓰던 것과 해골 장식은 쓰지 않는다.
 * 문명을 더할 때는 여기에 한 덩어리를 보탠다. 전용 용병은 그 종류의 차림을 바꿔 적어 대신한다.
 * 주민(villager)은 갑옷 없이 그 문명의 여느 사람이 일할 때 입던 옷을 입는다. 손에 드는 것은 하는 일에 따라 그릴 때 정한다.
 */
const CIVS: Record<FactionId, CivLook> = {
  // 로마: 양털 통옷과 양가죽 → 청동 투구의 깃 셋과 가슴판 → 쇠 투구의 볏과 띠 갑옷. 돌터부터 방패잡이는 큰 방패를 든 군단병이다.
  moru: people('#e6b48c #d79e74 #c08660 #a66f4d', '#33241d #5a3a26 #211c1e #7b4f2e', '#d9ccae #d3ab6e #98a2aa', {
    pikeman: [
      wear('hair pelt girdle', 'l l c #e3d8c0 #d9cdb4 | s s s s s #8a6a4a', 'spear'),
      wear('helm plume plate scarf belt', 'l l c g g | t s s s s #7a5236', 'spear'),
      wear('helm crest scarf belt', '#8d949a m c g g | m s s s s #5a3524', 'spear'),
      // 굴뚝: 잿빛 모직 긴 겉옷과 붉은 짧은 망토, 놋쇠 단추, 긴 장화. 번갯불: 돌빛 웃옷과 바지, 붉은 목수건, 어깨의 판
      wear('hair pot kettle capelet buttons straps belt', '#6f6157 t c #59616a h | t t #3f363a #cfc5ad #4d3229 #4d3229', 'spear'),
      wear('hair pot scarf pads slim pockets straps pack belt', '#8f8875 #665e50 c #59616a h | t t #57524a #665e50 #665e50 #3d322c', 'spear'),
    ],
    archer: [
      wear('hair long pelt girdle quiver', 'l l c #e3d8c0 h | s s s s s #8a6a4a', 'bow'),
      wear('hair cloak quiver belt', 'l l #c98a48 c h | t s s s s #7a5236', 'bow'),
      wear('helm scarf quiver belt', 'm m c g g | t s s s s #5a3524', 'bow'),
      wear('hair crown scarf buttons quiver belt', '#6f6157 t c #564a43 h | t t #3f363a #cfc5ad #cfc5ad #4d3229', 'bow'),
      wear('hair cap peak scarf slim pockets quiver belt', '#8f8875 #665e50 c #756e5e h | t t #57524a #665e50 #665e50 #3d322c', 'bow'),
    ],
    bulwark: [
      wear('hair pelt girdle', 'l l c #e3d8c0 #d9cdb4 | s s s s s #8a6a4a', 'blade', guard('tRound bRound', 0.55, 0.8, 1, '#a07a54', '#8a6a4a')),
      wear('helm plume plate scarf belt', 'l l c g g | t s s s g #7a5236', 'short', guard('tRound bRound spine boss', 0.7, 1.15, 1.2, 'c', 'g')),
      wear('helm crest pads hoops belt', '#9aa3aa m c g g | m s s s s #5a3524', 'short', guard('tFlat bFlat boss', 0.78, 1.02, 2, 'c', '#d9ab4a')),
      // 굴뚝은 철판 방패, 번갯불은 내다보는 틈이 있는 방탄 방패
      wear('hair pot kettle hoops straps belt', '#6f6157 t c #59616a h | t t #3f363a #cfc5ad #4d3229 #4d3229', 'saber', guard('tFlat bFlat boss', 0.62, 0.95, 1, '#5f666b', 'c')),
      wear('hair pot scarf pads hoops slim straps belt', '#8f8875 #665e50 c #59616a h | t t #57524a #665e50 #665e50 #3d322c', 'short', guard('tFlat bFlat slit', 0.56, 1, 0.5, '#4b5157', 'c')),
    ],
    musketeer: [...always(wear('helm sash scarf belt', 'm m c g g | t s s s s #5a3524', 'gun')),
      wear('hair pot kettle scarf buttons straps belt', '#6f6157 t c #59616a h | t t #3f363a #cfc5ad #4d3229 #4d3229', 'gun'),
      wear('hair pot scarf pads slim pockets straps pack belt', '#8f8875 #665e50 c #59616a h | t t #57524a #665e50 #665e50 #3d322c', 'repeater'),
    ],
    // 주민: 양가죽을 걸친 양털 통옷 → 허리를 묶은 통옷 → 소매 달린 통옷과 일할 때 두르는 앞자락
    villager: [
      wear('hair pelt girdle', 'l l c #e3d8c0 h | s s s s s #8a6a4a'),
      wear('hair girdle', 'l l c g h | t s s s s #7a5236'),
      wear('hair belt apron', 'l l c g h | t s s s s #5a3524'),
      wear('hair crown scarf buttons belt', '#6f6157 t c #564a43 h | t t #3f363a #cfc5ad #cfc5ad #4d3229'),
      wear('hair cap peak scarf slim pockets belt', '#8f8875 #665e50 c #756e5e h | t t #57524a #665e50 #665e50 #3d322c'),
    ],
  }),
  // 이집트: 맨가슴에 아마포 치마, 문명 색 허리띠와 넓은 목걸이. 활잡이는 어느 시대나 누비아 활잡이다. 머리쓰개에 줄무늬는 넣지 않는다.
  irang: people('#c08660 #a66f4d #8a5638 #6b4029', '#1c1716 #2a201c', METALS, {
    pikeman: [
      wear('hair pelt girdle', 's l c #d9cba6 h | s s s s s s', 'lance'),
      wear('hair band sash girdle apron', 's l c g l | s s s s s s', 'lance'),
      wear('helm tuft girdle apron', '#c9a05a l c g #c9a05a | s s c s s s', 'lance'),
      // 굴뚝: 흰 아마 겉옷과 넓은 구슬 깃, 챙 넓은 모자. 번갯불: 모래빛 웃옷과 걷은 소매, 청금석 깃 띠, 금테 보안경. 꾸밈 색은 청금석 빛, 누비아 활잡이만 붉다
      wear('hair pot kettle collar straps belt', '#d8d0b6 t #27508c #8a7c5c h | t t #b5ad94 #d2c9ae #d2c9ae #9a7650', 'lance'),
      wear('hair pot goggles scarf slim pockets straps pack belt', '#c4ab7c #927c57 #27508c #8a7c5c h | t s s #927c57 #927c57 #8a6a48', 'lance'),
    ],
    archer: [
      wear('hair band girdle quiver', 's #b5432c c g h | s s s s s s', 'bow', null, '#6b4029 #54301f'),
      wear('hair band girdle quiver', 's #b5432c c g h | s s s s s s', 'bow', null, '#6b4029 #54301f'),
      wear('hair band girdle collar quiver', 's #b5432c c g h | s s c s s s', 'bow', null, '#6b4029 #54301f'),
      wear('hair crown brim collar quiver belt', '#d8d0b6 t #b5432c #d9cfae h | t t #b5ad94 #d2c9ae #d2c9ae #9a7650', 'bow', null, '#6b4029 #54301f'),
      wear('hair cap peak scarf slim pockets quiver belt', '#c4ab7c #927c57 #b5432c #bfa878 h | t s s #927c57 #927c57 #8a6a48', 'bow', null, '#6b4029 #54301f'),
    ],
    bulwark: [
      wear('hair pelt girdle', 's l c #d9cba6 h | s s s s s s', 'short', guard('tRound bFlat patch', 0.5, 0.75, 1, '#d8c7a4', '#a98358')),
      wear('hair band hoops girdle apron', 's l c #7a5233 l | s s s s s s', 'short', guard('tRound bFlat patch', 0.6, 1, 1, 'l', '#c9b79a')),
      wear('helm tuft girdle apron', '#c9a05a l c g #c9a05a | s s c s s s', 'khopesh', guard('tRound bFlat boss', 0.55, 0.95, 1, 'c', 'g')),
      wear('hair pot kettle collar hoops straps belt', '#d8d0b6 t #27508c #8a7c5c h | t t #b5ad94 #d2c9ae #d2c9ae #9a7650', 'saber', guard('tFlat bFlat boss', 0.6, 0.95, 1, '#8a7c5c', '#e2b23c')),
      wear('hair pot goggles scarf hoops slim straps belt', '#c4ab7c #927c57 #27508c #8a7c5c h | t s s #927c57 #927c57 #8a6a48', 'short', guard('tFlat bFlat slit', 0.56, 1, 0.5, '#6f6650', '#e2b23c')),
    ],
    musketeer: [...always(wear('hair long collar girdle apron', 'l l c g h | t s c s s s', 'gun')),
      wear('hair crown brim collar straps belt', '#d8d0b6 t #27508c #d9cfae h | t t #b5ad94 #d2c9ae #d2c9ae #9a7650', 'gun'),
      wear('hair cap peak goggles scarf slim pockets straps pack belt', '#c4ab7c #927c57 #27508c #bfa878 h | t s s #927c57 #927c57 #8a6a48', 'repeater'),
    ],
    // 주민: 맨가슴에 아마포 치마 → 앞자락을 늘어뜨린 치마 → 소매 없는 아마포 통옷
    villager: [
      wear('hair girdle', 's l c #d9cba6 h | s s s s s s'),
      wear('hair girdle apron', 's l c g h | s s s s s s'),
      wear('hair girdle apron', 'l l c g h | s s s s s s'),
      wear('hair crown brim collar belt', '#d8d0b6 t #27508c #d9cfae h | t t #b5ad94 #d2c9ae #d2c9ae #9a7650'),
      wear('hair cap peak goggles scarf slim pockets belt', '#c4ab7c #927c57 #27508c #bfa878 h | t s s #927c57 #927c57 #8a6a48'),
    ],
  }),
  // 중국: 거친 통옷과 풀 고깔 → 엇갈려 여민 웃옷과 옻칠 가죽 갑옷 → 긴 웃옷과 쇠 조각 갑옷. 돌터부터 창은 극, 활잡이는 쇠뇌잡이다.
  seori: people('#f0c6a2 #e6b48c #d79e74 #c08660', '#1a1616 #2a211e', METALS, {
    pikeman: [
      wear('hair knot hat girdle', 'l l c g h | t s s s s #b9a57a', 'spear'),
      wear('helm knot pads hoops girdle', '#4a1f1c m #b23a2e #4a1f1c #4a1f1c | m m c #5c5648 #5c5648 #362e2a', 'ji'),
      wear('helm long tuft pads hoops', '#4b5058 m #b23a2e #4b5058 #4b5058 | m m #b23a2e #3d4150 #3d4150 #343032', 'ji'),
      // 굴뚝: 엇갈려 여민 쪽빛 긴 겉옷(흰 깃 단), 둥근 모자, 흰 정강이 감개. 번갯불: 쪽빛 짧은 웃옷과 바지. 모자를 쓰므로 상투는 뺀다
      wear('hair pot kettle sash straps belt', '#40508c t #b23a2e #434a58 h | t t #e0d7c2 #5c5648 #d6cdb8 #2b2624', 'ji'),
      wear('hair pot sash slim straps pack belt', '#4a62a4 #434a61 #b23a2e #434a58 h | t t t #434a61 #cfc7b3 #2b2624', 'ji'),
    ],
    archer: [
      wear('hair knot girdle quiver', 'l l c g h | t s s s s #b9a57a', 'bow'),
      wear('hair knot sash belt quiver', 'm m #b23a2e g h | t t t #5c5648 #5c5648 #362e2a', 'crossbow'),
      wear('hair knot sash belt quiver robe', 'm m #b23a2e g #343032 | t t #b23a2e #3d4150 #3d4150 #343032', 'crossbow'),
      wear('hair cap sash quiver belt', '#40508c t #b23a2e #2c2b36 h | t t #e0d7c2 #5c5648 #d6cdb8 #2b2624', 'crossbow'),
      wear('hair cap sash slim pockets quiver belt', '#4a62a4 #434a61 #b23a2e #3b4568 h | t t t #434a61 #cfc7b3 #2b2624', 'crossbow'),
    ],
    bulwark: [
      wear('hair knot girdle', 'l l c g h | t s s s s #b9a57a', 'blade', guard('tFlat bFlat', 0.45, 0.8, 1, '#98774f', '#6d5a48')),
      wear('helm knot pads hoops girdle', '#4a1f1c m #b23a2e #4a1f1c #4a1f1c | m m c #5c5648 #5c5648 #362e2a', 'blade', guard('tLobed bFlat', 0.5, 0.75, 1.2, '#4a1f1c', '#343032')),
      wear('helm long tuft pads hoops', '#4b5058 m #b23a2e #4b5058 #4b5058 | m m #b23a2e #3d4150 #3d4150 #343032', 'saber', guard('tLobed bFlat boss', 0.5, 0.85, 1.2, 'c', '#4b5058')),
      wear('hair pot kettle sash hoops straps belt', '#40508c t #b23a2e #434a58 h | t t #e0d7c2 #5c5648 #d6cdb8 #2b2624', 'saber', guard('tFlat bFlat boss', 0.58, 0.92, 1, '#434a58', '#b23a2e')),
      wear('hair pot sash hoops slim straps belt', '#4a62a4 #434a61 #b23a2e #434a58 h | t t t #434a61 #cfc7b3 #2b2624', 'short', guard('tFlat bFlat slit', 0.56, 1, 0.5, '#3c4460', '#b23a2e')),
    ],
    musketeer: [...always(wear('hair knot sash belt robe', 'm m #b23a2e g #343032 | t t #b23a2e #3d4150 #3d4150 #343032', 'gun')),
      wear('hair cap sash straps belt', '#40508c t #b23a2e #2c2b36 h | t t #e0d7c2 #5c5648 #d6cdb8 #2b2624', 'gun'),
      wear('hair pot sash slim pockets straps pack belt', '#4a62a4 #434a61 #b23a2e #434a58 h | t t t #434a61 #cfc7b3 #2b2624', 'repeater'),
    ],
    // 주민: 풀 고깔과 거친 통옷 → 엇갈려 여민 짧은 웃옷과 바지 → 긴 웃옷
    villager: [
      wear('hair knot hat girdle', 'l l c g h | t s s s s #b9a57a'),
      wear('hair knot sash belt', 'l l c g h | t t t #5c5648 #5c5648 #362e2a'),
      wear('hair knot sash belt robe', 'l l c g h | t t t #3d4150 #3d4150 #343032'),
      wear('hair cap sash belt', '#40508c t #b23a2e #2c2b36 h | t t #e0d7c2 #5c5648 #d6cdb8 #2b2624'),
      wear('hair cap sash slim pockets belt', '#4a62a4 #434a61 #b23a2e #3b4568 h | t t t #434a61 #cfc7b3 #2b2624'),
    ],
  }),
  // 아즈텍: 가죽 어깨걸이와 허리옷 → 누빈 무명 갑옷과 둥근 투구 → 깃털 옷과 부리 모양 투구. 쇠 대신 검은 돌날을 쓴다. 돌터부터 방패잡이는 재규어 전사다.
  neoul: people('#c08660 #b5764a #9c6240 #83502f', '#16110f #241a17', '#96918a #1d2226 #1d2226 #9aa3ab #9aa3ab', {
    pikeman: [
      wear('hair long band pelt girdle', 's #a9794c c #a9794c h | s s s s s s', 'lance'),
      wear('helm band fan girdle', '#e2d7ba l #e0b34a g c | s s s s s s', 'edged'),
      wear('helm jaws fan girdle', 'm m #e6b83f g #7b5a3c | m m #e6b83f m m s', 'edged'),
      // 굴뚝: 청록 겉옷과 문명 색 어깨 망토, 깃 꽂은 챙 모자. 번갯불: 비취색 웃옷과 넓은 흰 배띠, 깃 꽂은 투구. 날붙이는 강철이다
      wear('hair pot kettle feather capelet straps belt', '#3a7f70 t c #3f5d56 h | t t #e2d6b4 #d3c5a0 #d3c5a0 #74502f', 'spear'),
      wear('hair pot feather girdle slim straps pack', '#3a9a84 #b5a47c #e7dcc0 #3f5d56 h | t t t #b5a47c #b5a47c #6b4a2f', 'spear'),
    ],
    archer: [
      wear('hair long band pelt girdle quiver', 's #a9794c c #a9794c h | s s s s s s', 'bow'),
      wear('hair long cloak girdle quiver', 's l c #d8c8a0 h | s s s s s s', 'bow'),
      wear('hair knot quill cloak girdle quiver', 's l c l h | s s #e6b83f s s s', 'bow'),
      wear('hair crown brim feather girdle quiver', '#3a7f70 t c #3b302a h | t t #e2d6b4 #d3c5a0 #d3c5a0 #74502f', 'bow'),
      wear('hair cap peak feather girdle slim pockets quiver', '#3a9a84 #b5a47c #e7dcc0 #2f6f62 h | t t t #b5a47c #b5a47c #6b4a2f', 'bow'),
    ],
    bulwark: [
      wear('hair long band pelt girdle', 's #a9794c c #a9794c h | s s s s s s', 'blade', guard('tRound bRound', 0.55, 0.55, 0.6, '#b9a06a', '#8c6239')),
      // 재규어 전사: 노란 바탕에 검은 얼룩을 넣은 천과 깃털의 옷. 턱 모양 투구 사이로 얼굴이 다 보인다.
      wear('helm jaws fan spots', '#d9a441 c #f0d9a0 g #d9a441 | t t t t t s', 'paddle', guard('tRound bRound', 0.65, 0.65, 0.6, 'c', '#e0b34a')),
      wear('helm jaws fan spots girdle', '#d9a441 c #f0d9a0 g #d9a441 | t t #e6b83f t t s', 'paddle', guard('tRound bRound fringe', 0.72, 0.72, 0.6, 'c', '#e6b83f')),
      wear('hair pot kettle feather hoops straps belt', '#3a7f70 t c #3f5d56 h | t t #e2d6b4 #d3c5a0 #d3c5a0 #74502f', 'saber', guard('tFlat bFlat boss', 0.6, 0.9, 1, '#3f5d56', '#e6b83f')),
      wear('hair pot feather pads girdle slim straps', '#3a9a84 #b5a47c #e7dcc0 #3f5d56 h | t t t #b5a47c #b5a47c #6b4a2f', 'short', guard('tFlat bFlat slit', 0.56, 1, 0.5, '#33504a', '#e6b83f')),
    ],
    musketeer: [...always(wear('hair knot quill cloak girdle', 's l c l h | s s #e6b83f s s s', 'gun')),
      wear('hair crown brim feather capelet straps belt', '#3a7f70 t c #3b302a h | t t #e2d6b4 #d3c5a0 #d3c5a0 #74502f', 'gun'),
      wear('hair pot feather girdle slim pockets straps pack', '#3a9a84 #b5a47c #e7dcc0 #3f5d56 h | t t t #b5a47c #b5a47c #6b4a2f', 'repeater'),
    ],
    // 주민: 가죽 허리옷 → 어깨에서 여민 무명 망토 → 머리를 묶어 올리고 두른 망토
    villager: [
      wear('hair long girdle', 's #a9794c c #a9794c h | s s s s s s'),
      wear('hair long cloak girdle', 's l c #d8c8a0 h | s s s s s s'),
      wear('hair knot cloak girdle', 's l c l h | s s s s s s'),
      wear('hair crown brim feather capelet belt', '#3a7f70 t c #3b302a h | t t #e2d6b4 #d3c5a0 #d3c5a0 #74502f'),
      wear('hair cap peak girdle slim pockets', '#3a9a84 #b5a47c #e7dcc0 #2f6f62 h | t t t #b5a47c #b5a47c #6b4a2f'),
    ],
  }),
};

/**
 * 무기를 드는 자세: 쉴 때(rest)와 겨룰 때(ready)의 손 자리, 무기가 가리키는 쪽(dir)과 무기의 위쪽(up).
 * left면 왼손에 든다. grip은 겨룰 때 반대 손이 자루를 받치는 자리(0이면 놓는다).
 */
interface Hold { left?: boolean; rest: P3; restDir: P3; restUp: P3; ready: P3; dir: P3; up: P3; grip: number; twist: number }
const HOLDS: Record<Held, Hold> = {
  none: { rest: [-0.31, 0.9, 0.04], restDir: [0, -1, 0.1], restUp: [1, 0, 0], ready: [-0.3, 1.14, 0.26], dir: [0, 0.4, 0.9], up: [1, 0, 0], grip: 0, twist: -0.15 },
  spear: { rest: [-0.31, 1.06, 0.14], restDir: [0.02, 1, 0.07], restUp: [0, 0, -1], ready: [-0.2, 1.12, -0.05], dir: [0.22, 0.03, 0.975], up: [0, 1, 0], grip: 0.4, twist: -0.3 },
  bow: { left: true, rest: [0.32, 0.98, 0.1], restDir: [0.8, -0.1, 0.6], restUp: [0.1, 1, 0.1], ready: [0.2, 1.24, 0.42], dir: [0.25, -0.12, 0.96], up: [0, 1, 0], grip: 0, twist: -0.2 },
  crossbow: { rest: [-0.27, 1.02, 0.16], restDir: [0.1, -0.35, 0.93], restUp: [0, 1, 0], ready: [-0.2, 1.2, 0.16], dir: [0.15, 0.1, 0.98], up: [0, 1, 0], grip: 0.3, twist: -0.25 },
  gun: { rest: [-0.27, 1.13, 0.2], restDir: [0, 0.88, -0.47], restUp: [0, 0.5, 0.9], ready: [-0.2, 1.06, 0.14], dir: [0.5, 0.62, 0.6], up: [0, 1, 0], grip: 0.34, twist: -0.25 },
  blade: { rest: [-0.33, 0.93, 0.08], restDir: [0.08, -0.3, 0.95], restUp: [0, 1, 0], ready: [-0.36, 1.16, 0.2], dir: [0.25, 0.75, 0.6], up: [0, 1, -0.6], grip: 0, twist: -0.18 },
  club: { rest: [-0.29, 1.28, 0.17], restDir: [-0.08, 0.72, -0.68], restUp: [1, 0, 0], ready: [-0.34, 1.3, 0.14], dir: [0.1, 0.92, -0.36], up: [1, 0, 0], grip: 0, twist: 0.12 },
  sling: { rest: [-0.31, 0.92, 0.05], restDir: [0, -1, 0.06], restUp: [1, 0, 0], ready: [-0.33, 1, 0.1], dir: [0, -1, 0.12], up: [1, 0, 0], grip: 0, twist: -0.1 },
};
/** 내려찍는 스킬과 찌르며 파고드는 스킬. 나머지는 크게 휘두른다. */
const SLAMS: (SkillId | null)[] = ['leap', 'smash', 'quake', 'heavy'], LUNGES: (SkillId | null)[] = ['dash', 'pierce', 'hook', 'bash', 'butt'];

// 자세 값의 자리: 무기 든 손, 반대 손, 무기가 가리키는 쪽과 위쪽, 방패가 보는 쪽, 몸통의 기울기와 자리, 다리, 시위
const M_ = 0, O_ = 3, WD = 6, WU = 9, SN = 12, LEAN = 15, TWIST = 16, ROLL = 17, PY = 18, PZ = 19, STANCE = 20, CROUCH = 21, PULL = 22, SEAT = 23, POSE = 24;
/** 한 번에 그리는 부품 하나. tints는 사람마다 입히는 색, look은 사람마다 켜는 부분, n은 이번 장면에 놓은 수 */
interface Part { mesh: THREE.InstancedMesh; tints: THREE.InstancedBufferAttribute[] | null; look: THREE.InstancedBufferAttribute | null; n: number }
/** 가벼운 모델 한 사람이 이어 가는 값 */
interface Body {
  x: number; z: number;
  /** 몸 기준으로 앞과 왼쪽으로 가는 빠르기(m/s). 가는 쪽을 읽는 데만 쓴다. */
  vf: number; vs: number;
  /** 걸음: 팔과 몸을 흔드는 크기, 달리는 정도(0~1), 가는 쪽(앞, 왼쪽), 한 발을 디디는 동안 몸이 가는 거리(몸 크기 1일 때의 m) */
  amp: number; run: number; dirF: number; dirS: number; stride: number;
  /** 무기를 들고 살피는 정도, 쓰러진 정도 (0~1) */
  ready: number; fall: number;
  /** 화면에 보이는 자세. 정해진 자세를 부드럽게 따라간다. */
  v: Float32Array; fresh: boolean;
}

/** 화면에 보이는 한 사람의 자리 */
type Shown = Followed & { f: number; phase: number; pace?: number };

/** 모든 사람을 부품별로 한 번에 그린다. 사람이 늘어도 그리기 호출은 늘지 않는다. */
export class People {
  readonly group = new THREE.Group();
  /** 화면에 보이는 위치. 규칙 계산 사이를 부드럽게 잇는다. phase는 걸음의 박자, pace는 몸 크기로 나눈 걷는 빠르기다. */
  readonly shown = new Map<number, Shown>();
  /** 가까이 있는 주인공은 뼈대가 있는 모델로 따로 그린다. */
  readonly heroes = new Heroes();
  /** 이름으로 찾는 부품. 멀리 볼 것은 'f:', 그림자는 's:'가 앞에 붙는다. */
  private parts = new Map<string, THREE.InstancedMesh>();
  private list: Part[] = [];
  // 가까이 볼 부품, 멀리 볼 부품, 그림자만 드리우는 부품
  private fine: Record<string, Part> = {};
  private far: Record<string, Part> = {};
  private shade: Record<string, Part> = {};
  private cargo: Part;
  private ring: Part;
  private hpBack: Part;
  private hpFill: Part;
  private bodies = new Map<number, Body>();
  private near = new Set<number>();
  private rigs = new Set<number>();
  /** 문명 고유 탈것에 탄 사람의 자리와 자세. 자리가 바뀌면(배를 메고 가다 물에 띄울 때) 미끄러지듯 옮겨 간다. */
  private seats = new Map<number, number[]>();
  private poses = new Map<number, Aboard>();
  private frustum = new THREE.Frustum();
  private ball = new THREE.Sphere(new THREE.Vector3(), 2.6);
  private clock = 0;
  private dt = 0;
  private now = 0;
  /** 보고 있는 사람의 문명 번호. 체력 막대의 색을 가른다. */
  private mine = 0;
  /** 차에 탄 사람이 땅에서 떠 있는 높이 */
  private lift = new Map<number, number>();
  private root = new THREE.Matrix4();
  private m = new THREE.Matrix4();
  private a = new THREE.Matrix4();
  private w = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private v = new THREE.Vector3();
  private t1 = new THREE.Vector3();
  private t2 = new THREE.Vector3();
  private t3 = new THREE.Vector3();
  /** 사람마다 밝기를 달리한 옷 색을 잠깐 담는다. */
  private dyeA = new THREE.Color();
  private dyeB = new THREE.Color();
  private dyeC = new THREE.Color();
  private dyeD = new THREE.Color();
  private dyeE = new THREE.Color();
  // 이번에 정한 자세
  private T = new Float32Array(POSE);
  private M = new THREE.Vector3();
  private O = new THREE.Vector3();
  private wd = new THREE.Vector3();
  private wu = new THREE.Vector3();
  private sn = new THREE.Vector3();
  private arrow = false;
  // 관절의 자리. [오른쪽, 왼쪽]
  private jBody = new THREE.Matrix4();
  private jThigh = [new THREE.Matrix4(), new THREE.Matrix4()];
  private jShin = [new THREE.Matrix4(), new THREE.Matrix4()];
  private jUpper = [new THREE.Matrix4(), new THREE.Matrix4()];
  private jFore = [new THREE.Matrix4(), new THREE.Matrix4()];
  private jWeapon = new THREE.Matrix4();
  private jShield = new THREE.Matrix4();
  private joint = [this.jBody, ...this.jThigh, ...this.jShin, ...this.jUpper, ...this.jFore, this.jWeapon, this.jShield];
  private sh = [new THREE.Vector3(), new THREE.Vector3()];
  private elbow = [new THREE.Vector3(), new THREE.Vector3()];
  private hand = [new THREE.Vector3(), new THREE.Vector3()];
  private leg = new Float32Array(6);

  constructor() {
    const mat = tintMaterial(), dark = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    for (const [name, make] of Object.entries(DETAIL)) this.fine[name] = this.add(name, make(), mat, NEAR_CAP, true);
    for (const [name, make] of Object.entries(PERSON)) this.far[name] = this.add(FAR + name, make(), mat, name === 'limb' ? CAP * 8 : CAP, true);
    this.cargo = this.add('cargo', CARGO(), mat, CAP, true);
    // 그림자는 누구에게나 같은 단순한 모양이 대신 드리운다
    for (const [name, make] of Object.entries(SHADOW)) shadowOnly((this.shade[name] = this.add(SHADE + name, make(), dark, name === 'limb' ? CAP * 8 : CAP)).mesh);
    this.ring = this.add('ring', new THREE.RingGeometry(0.5, 0.64, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff4d2', transparent: true, opacity: 0.9, depthWrite: false }), CAP);
    this.hpBack = this.add('hpBack', new THREE.PlaneGeometry(0.96, 0.13), new THREE.MeshBasicMaterial({ color: '#1d2526', depthTest: false, transparent: true }), CAP, false, 5);
    this.hpFill = this.add('hpFill', new THREE.PlaneGeometry(0.9, 0.08).translate(0.45, 0, 0), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true }), CAP, false, 6);
    this.hpFill.mesh.setColorAt(0, WHITE);
    this.group.add(this.heroes.group);
  }

  /** tinted면 사람마다 색을 입히는 부품이다. 도형이 쓰는 색 갈래와 선택 부분에 맞춰 사람마다 다른 값을 담을 자리를 만든다. */
  private add(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, tinted = false, order = 0): Part {
    const mesh = new THREE.InstancedMesh(geo, mat, cap), part: Part = { mesh, tints: null, look: null, n: 0 };
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; mesh.castShadow = false; mesh.renderOrder = order; mesh.count = 0;
    if (tinted) {
      mesh.setColorAt(0, WHITE);
      mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      const tone = geo.getAttribute('tone'), per = (key: string, size: number, fill: number) => {
        const at = new THREE.InstancedBufferAttribute(new Float32Array(cap * size).fill(fill), size);
        at.setUsage(THREE.DynamicDrawUsage); geo.setAttribute(key, at);
        return at;
      };
      let deep = false, choice = false;
      for (let i = 0; i < tone.count; i++) { if (tone.getX(i) > 4.5) deep = true; if (tone.getY(i) > 0.5) choice = true; }
      part.tints = (deep ? ['tintB', 'tintC', 'tintD', 'tintE', 'tintF'] : ['tintB', 'tintC', 'tintD']).map(key => per(key, 3, 1));
      if (choice) part.look = per('look', 2, 0);
    }
    this.parts.set(name, mesh); this.list.push(part); this.group.add(mesh);
    return part;
  }

  /** 부품 하나를 놓고 놓은 자리의 번호를 돌려준다(자리가 없으면 -1). a~d는 색 갈래 1~4에 입힐 색 */
  private put(p: Part, m: THREE.Matrix4, a?: THREE.Color, b = WHITE, c = WHITE, d = WHITE): number {
    const i = p.n, mesh = p.mesh, t = p.tints;
    if (i >= mesh.instanceMatrix.count) return -1;
    mesh.setMatrixAt(i, m);
    if (a || t) mesh.setColorAt(i, a ?? WHITE);
    if (t) { b.toArray(t[0].array, i * 3); c.toArray(t[1].array, i * 3); d.toArray(t[2].array, i * 3); }
    if (p.look) p.look.array[i * 2] = p.look.array[i * 2 + 1] = 0;
    p.n = i + 1;
    return i;
  }

  /** 방금 놓은 부품(i번)에서 켤 부분을 고르고, 색 갈래 5와 6에 입힐 색을 정한다. */
  private more(p: Part, i: number, opts: Mask, e = WHITE, f = WHITE): void {
    if (i < 0) return;
    if (p.look) { p.look.array[i * 2] = opts[0]; p.look.array[i * 2 + 1] = opts[1]; }
    if (p.tints && p.tints.length > 3) { e.toArray(p.tints[3].array, i * 3); f.toArray(p.tints[4].array, i * 3); }
  }

  /** ahead는 마지막 규칙 계산 뒤로 흐른 초. 동작을 규칙 계산 사이에도 매끄럽게 잇는다. mine은 보고 있는 사람의 문명 번호다. */
  update(state: GameState, dt: number, camera: THREE.Camera, selected: Set<number>, ahead = 0, mine = 0): void {
    for (const p of this.list) p.n = 0;
    this.lift.clear(); this.poses.clear(); this.mine = mine;
    this.clock += dt; this.dt = dt; this.now = state.time + ahead;
    this.chooseNear(state, camera);
    this.frustum.setFromProjectionMatrix(this.a.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const k = 1 - Math.exp(-dt * 16), alive = new Set<number>();
    for (const u of state.units) {
      if (u.inside !== undefined) continue; // 집에 숨어 있다
      alive.add(u.id);
      let s = this.shown.get(u.id);
      if (!s) this.shown.set(u.id, (s = { x: u.pos.x, z: u.pos.z, f: u.facing, phase: u.id }));
      follow(s, u.pos.x, u.pos.z, state.time, ahead, dt); // 규칙 계산 사이를 고르게 이어, 달리는 몸이 잘게 끊기지 않게 한다
      const on = u.vehicleId === null ? undefined : state.vehicles.find(v => v.id === u.vehicleId);
      // 문명 고유 탈것에 탄 사람은 탈것을 따라 선다(줄을 당기는 이는 기계를 마주 본다). 활을 쏠 수 있는 자리에서 쏠 때만 겨눈 쪽을 본다.
      const face = on && on.type in OWN_RIDES && !(openSeat(state, u) && (!!u.act || u.draw > 0.02 || !!u.hero?.aiming)) ? on.facing + ownTurn(on, u.id) : u.facing;
      s.f += Math.atan2(Math.sin(face - s.f), Math.cos(face - s.f)) * k;
      // 걸음의 박자와 보폭은 실제로 가는 빠르기를 따른다(gait.ts). 느리게 가면 걸음도 느리고 작아져서 발이 땅에서 밀려 보이지 않는다.
      const own = on && on.type in OWN_RIDES ? on : undefined, wet = !!own && floating(state, own), pose = own && aboard(own, u.id, wet, this.now, own.speed);
      const afoot = !!pose && !pose.deck; // 탈것을 밀거나 메고 함께 걷는다
      const tread = u.activity === 'walk' || (afoot && u.activity !== 'down');
      const going = tread ? Math.hypot(s.vx ?? 0, s.vz ?? 0) / tallOf(u) : 0, was = s.pace ?? 0, pace = (s.pace = was + (going - was) * (1 - Math.exp(-dt * (going > was ? 12 : 25)))); // 멈출 때는 몸이 서는 만큼 빨리 걸음을 거둔다
      s.phase += dt * (tread || (u.activity === 'idle' && pace > SLOW) ? TAU * cadence(pace) : 7);
      let seat = own ? ownSeat(own, u.id, wet) : on && on.type in ENGINES ? seatSpot(on, u.id) : undefined;
      if (own && seat) {
        const was = this.seats.get(u.id), e = 1 - Math.exp(-dt * 6);
        if (was) seat = [was[0] + (seat[0] - was[0]) * e, was[1] + (seat[1] - was[1]) * e, was[2] + (seat[2] - was[2]) * e];
        this.seats.set(u.id, seat); this.poses.set(u.id, pose!);
      } else this.seats.delete(u.id);
      if (seat === null) continue; // 쇠 안에 들어앉아 보이지 않는다.
      if (seat) { // 차에 탄 사람은 제 자리에 선다.
        const [x, y, z] = seat, sin = Math.sin(on!.facing), cos = Math.cos(on!.facing), at = { ...s, x: s.x + x * cos + z * sin, z: s.z - x * sin + z * cos };
        this.lift.set(u.id, y + floorOf(on!.type, s.x, s.z) - heightAt(at.x, at.z));
        if (Math.hypot(at.x - camera.position.x, at.z - camera.position.z) < 170) this.person(state, u, at, camera, selected);
        continue;
      }
      if (Math.hypot(s.x - camera.position.x, s.z - camera.position.z) < 170) this.person(state, u, s, camera, selected);
    }
    for (const id of this.shown.keys()) if (!alive.has(id)) { this.shown.delete(id); this.bodies.delete(id); this.seats.delete(id); }
    this.heroes.sweep(alive);
    // 이번에 쓴 만큼만 그래픽 카드로 보낸다. 하나도 쓰지 않은 부품은 그리지도 올리지도 않는다.
    const some = (at: THREE.BufferAttribute, n: number) => { at.clearUpdateRanges(); at.addUpdateRange(0, n * at.itemSize); at.needsUpdate = true; };
    for (const { mesh, tints, look, n } of this.list) {
      sendInstances(mesh, n); // 자리와 색 갈래 1
      if (!n) continue;
      if (tints) for (const at of tints) some(at, n); // 사람마다 입히는 나머지 색
      if (look) some(look, n); // 사람마다 켜는 부분
    }
  }

  private chooseNear(state: GameState, camera: THREE.Camera): void {
    const c = camera.position, list: [number, number][] = [], heroes: [number, number][] = [];
    for (const u of state.units) {
      if (u.inside !== undefined) continue;
      const d = Math.hypot(u.pos.x - c.x, heightAt(u.pos.x, u.pos.z) + 1 - c.y, u.pos.z - c.z);
      if (u.kind === 'hero' && d < NEAR * 2) heroes.push([d, u.id]);
      // 이미 세밀한 사람은 조금 더 멀어져야 바뀐다. 경계에서 깜박이지 않게 한다.
      if (u.hero ? d < NEAR * 2 : d < NEAR + (this.near.has(u.id) ? 1.5 : 0)) list.push([u.hero ? -1 : d, u.id]);
    }
    list.sort((p, q) => p[0] - q[0]);
    this.near = new Set(list.slice(0, NEAR_MAX).map(p => p[1]));
    this.rigs = new Set(heroes.sort((p, q) => p[0] - q[0]).slice(0, RIG_MAX).map(p => p[1]));
  }

  private person(state: GameState, u: Unit, s: Shown, camera: THREE.Camera, selected: Set<number>): void {
    const lift = this.lift.get(u.id) ?? 0, y = heightAt(s.x, s.z) + lift, down = u.activity === 'down', beast = isBeast(u.kind); // 짐승은 beasts.ts가 그린다. 여기서는 체력만 보여 준다.
    this.ball.center.set(s.x, y + 1, s.z);
    const seen = this.frustum.intersectsSphere(this.ball), near = this.near.has(u.id), rigged = near && this.rigs.has(u.id);
    let size = 1.02;
    if (rigged) { this.heroes.show(state, u, s, seen, this.dt, this.now, lift, this.seats.get(u.id)); this.bodies.delete(u.id); }
    else if (!beast) size = this.light(state, u, s, y, seen ? (near ? 2 : 1) : 0); // 화면 밖에 있으면 그림자만 남긴다
    if (!seen) return;
    if (u.squadId !== null && selected.has(u.squadId) && !down) {
      this.m.makeTranslation(s.x, y + 0.14, s.z); this.put(this.ring, this.m);
    }
    // 겨눌 때 카메라 코앞에 온 내 체력 막대는 화면을 가린다.
    if (u.hp < u.maxHp && !down && Math.hypot(camera.position.x - s.x, camera.position.z - s.z) > 3.4) {
      const r = Math.max(0.02, u.hp / u.maxHp);
      this.m.compose(this.v.set(s.x, y + (beast ? 1.75 : 2.35 * size), s.z), camera.quaternion, ONE);
      this.put(this.hpBack, this.m);
      this.m.multiply(this.a.makeTranslation(-0.45, 0, 0.01)).multiply(this.a.makeScale(r, 1, 1));
      this.put(this.hpFill, this.m, u.civId === this.mine ? GOOD : BAD); // 우리 편은 풀빛, 남은 붉은빛
    }
  }

  /** 가벼운 모델로 한 사람을 그린다. lod 2는 가까이, 1은 멀리, 0은 그림자만. 몸집을 돌려준다. */
  private light(state: GameState, u: Unit, s: Shown, y: number, lod: number): number {
    // 차림: 주인공은 정해져 있고, 용병과 주민은 그 문명과 시대를, 야만인은 그 무리의 시대를 따른다
    const civ = state.civs[u.civId], hero = u.kind === 'hero', folk = u.kind === 'villager', band = bandOf(u), C = CIVS[civ.factionId] ?? CIVS.moru;
    // 굴뚝과 번갯불처럼 차림을 아직 만들지 않은 시대에는 가진 마지막 칸(큰길)의 차림을 입는다. age는 그 칸의 번호
    const rows: readonly Look[] = band ? RAGS[u.kind as Wild] : C.kinds[u.kind as Folk] ?? C.kinds.pikeman, age = Math.min(band ? band.era : folk ? u.garb ?? civ.era : civ.era, rows.length - 1);
    const L = hero ? HERO : rows[age], civil = L.body === 'merc';
    // 줄지어 선 사람들이 똑같아 보이지 않게 사람마다 키와 옷의 밝기를 조금씩 달리한다. 주인공은 그대로 둔다.
    const odd = hero ? 0 : (((u.id * 2654435761) >>> 11) % 9) / 4 - 1, lit = hero ? 1 : 1 + ((((u.id * 40503 + 7) >>> 3) % 7) / 3 - 1) * 0.05;
    const [tall, thick, wide] = BUILD[u.kind] ?? BUILD.pikeman, size = tall * (1 + odd * 0.035);
    let arm = L.arm, big = arm.big, two = arm.two, guard = L.guard;
    const working = (hero || folk) && !u.act && (u.activity === 'gather' || u.activity === 'build');
    if (working) { arm = u.activity === 'build' ? ARMS.hammer : ARMS.pick; big = arm.big; two = false; guard = null; } // 일할 때는 연장을 든다
    else if (hero && u.gear.weapon) { const w = weaponOf(u); arm = HELD[w]; big = w === 'maul' ? 1.4 : w === 'cleaver' ? 1.15 : 1; two = w === 'maul' || w === 'spear'; guard = w === 'blade' ? ROUND : null; }
    else if (band) { // 야만인이 든 것은 규칙에서 읽는다. 두목은 같은 것을 크게 만들어 두 손으로 든다.
      const heavy = band.chief && (band.tool === 'w_club' || band.tool === 'w_axe' || band.tool === 'w_maul');
      arm = BAND_ARMS[band.tool] ?? ARMS.club; big = arm.big * (heavy ? 1.45 : 1); two = arm.two || heavy; guard = (band.shield && BAND_GUARDS[band.shield]) || null;
    } else if (folk && u.job === 'soldier') { arm = weaponOf(u) === 'gun' ? ARMS.gun : ARMS.spear; big = arm.big; two = arm.two; } // 전쟁 때 무기를 든 주민
    const held = arm.held, far = arm.far;
    let b = this.bodies.get(u.id);
    if (!b) this.bodies.set(u.id, (b = { x: s.x, z: s.z, vf: 0, vs: 0, amp: 0, run: 0, dirF: 1, dirS: 0, stride: 0, ready: 0, fall: u.activity === 'down' ? 1 : 0, v: new Float32Array(POSE), fresh: true }));
    this.pose(state, u, s, b, held, two, !!guard, wide, civ.wild, working);
    this.joints(u, s, y, b, size, wide, !!HOLDS[held].left, !!guard);

    // 사람마다 다른 색
    const cloth = color(civ.wild ? WILD.color : FACTIONS[civ.factionId].color), metal = band ? inAge(SCRAP, band.era) : civil ? inAge(C.metal, age) : inAge(METAL, civ.era);
    const skin = pick(L.skins ?? (civil ? C.skins : SKINS), u.id, 1), hair = pick(civil ? C.hairs : HAIRS, u.id, 2);
    // 옷 색은 입은 차림의 칸을 따른다. 주인공의 옷 색 표에 새 시대의 칸이 먼저 생겨도, 그 시대의 용병 차림을 만들기 전에는 큰길의 색 그대로다.
    const tones = civ.wild ? undefined : DRESS[civ.factionId]?.tones, tone = tones && inAge(tones, civil ? age : civ.era);
    const main = band ? color(band.cloth) : tone ? color(tone.main) : cloth, linen = band ? this.dyeE.copy(main).lerp(WHITE, 0.25) : tone ? color(tone.linen) : civ.wild ? cloth : LINEN;
    const tok = (t: Tint) => (typeof t !== 'string' ? t : t === 'c' ? cloth : t === 'm' ? main : t === 'l' ? linen : t === 'g' ? metal : t === 's' ? skin : t === 'h' ? hair : JOB[u.job]);
    /** 옷의 색. 살과 머리털, 쇠붙이는 그대로 두고 천만 사람마다 조금 밝거나 어둡게 한다. */
    const dye = (t: Tint, to: THREE.Color) => (t === 's' || t === 'h' || t === 'g' || lit === 1 ? tok(t) : to.copy(tok(t)).multiplyScalar(lit));
    const N = this.fine, F = this.far, S = this.shade;
    const limb = (to: Part, joint: THREE.Matrix4, w: number, len: number, c?: THREE.Color) => this.put(to, this.m.copy(joint).scale(this.v.set(w * thick, len, w * thick)), c);
    /** 몸은 한 벌을 종류에 따라 옆과 앞뒤로 늘여 쓴다 */
    const bodyAt = () => this.m.copy(this.jBody).scale(this.v.set(wide, 1, 1 + (wide - 1) * 0.7));
    /** 든 것의 자리. 쇠뇌는 활 부품을 눕혀 손 앞에 놓는다. */
    const W = this.w.copy(this.jWeapon);
    if (held === 'crossbow') W.multiply(CROSSBOW); else W.scale(this.v.setScalar(big));
    /** 멀리 볼 무기와 그림자의 자리 */
    const poleAt = () => (far
      ? this.m.copy(this.jWeapon).multiply(this.a.makeScale(far[2] * big, far[3] * big, far[1] * big).setPosition(0, 0, -far[0] * big))
      : held === 'crossbow' ? this.m.copy(this.jWeapon).multiply(this.a.makeScale(0.05, 0.05, 0.62).setPosition(0, 0, -0.25))
      : this.m.copy(this.jWeapon).multiply(this.a.makeRotationX(-Math.PI / 2)).multiply(this.a.makeScale(0.04, 0.04, BOW.tipY * 2).setPosition(0, 0, -BOW.tipY)));
    const shieldAt = () => this.m.copy(this.jShield).scale(this.v.fromArray(guard!.scale));

    // 그림자: 가까운 사람은 팔다리의 마디마다, 먼 사람은 곧게 편 다리 둘만 드리운다
    this.put(S.body, this.m.copy(this.jBody).scale(this.v.set(wide, 1, wide)));
    for (let i = 0; i < 2; i++) {
      if (lod === 2) { limb(S.limb, this.jThigh[i], 0.17, THIGH); limb(S.limb, this.jShin[i], 0.125, SHIN); limb(S.limb, this.jUpper[i], 0.12, UPPER); limb(S.limb, this.jFore[i], 0.1, FORE + 0.05); continue; }
      const hip = this.t1.setFromMatrixPosition(this.jThigh[i]), leg = this.t2.set(0, -SHIN, 0).applyMatrix4(this.jShin[i]).sub(hip), len = leg.length(), w = 0.17 * thick * size;
      this.put(S.limb, this.m.compose(hip, this.q.setFromUnitVectors(DOWN, leg.divideScalar(len)), this.v.set(w, len, w)));
    }
    if (held !== 'none') this.put(S.pole, poleAt());
    if (guard) this.put(S.shield, shieldAt());
    if (!lod) return size;

    const top = dye(L.top, this.dyeA), bottom = dye(L.bottom, this.dyeB), sleeve = dye(L.sleeve, this.dyeC), gear = tok(L.gear), head = tok(L.head);
    if (lod === 2) {
      const th = this.t3.set(thick, 1, thick), part = N[L.body];
      this.more(part, this.put(part, bodyAt(), top, gear, skin, head), L.feats, bottom, tok(L.trim));
      for (let i = 0; i < 2; i++) {
        this.put(N.thigh, this.m.copy(this.jThigh[i]).scale(th), dye(L.thigh, this.dyeD));
        this.put(N.shin, this.m.copy(this.jShin[i]).scale(th), dye(L.shin, this.dyeD), tok(L.boot));
        this.put(N.upperArm, this.m.copy(this.jUpper[i]).scale(th), sleeve);
        this.put(N.forearm, this.m.copy(this.jFore[i]).scale(th), dye(L.fore, this.dyeD), tok(L.cuff), skin);
      }
      if (arm.part) this.more(N[arm.part], this.put(N[arm.part], W, cloth, metal), arm.opts);
      if (arm.part === 'bow') { // 시위는 활의 두 끝에서 오늬까지 꺾인다
        const nock = BOW.tipZ - BOW.draw * b.v[PULL];
        for (let q = -1; q <= 1; q += 2) {
          const from = this.t1.set(0, q * BOW.tipY, BOW.tipZ), to = this.t2.set(0, 0, nock).sub(from), len = to.length();
          this.put(N.string, this.m.compose(from, this.q.setFromUnitVectors(FRONT, to.divideScalar(len)), this.v.set(1, 1, len)).premultiply(W));
        }
        if (this.arrow) this.put(N.arrow, this.m.makeTranslation(0, 0, nock).premultiply(W), cloth, metal);
      }
      if (guard) this.more(N.shield, this.put(N.shield, shieldAt(), tok(guard.face), tok(guard.rim)), guard.opts);
    } else {
      const part = F[L.body];
      this.more(part, this.put(part, bodyAt(), top, gear, skin, head), L.far, bottom, tok(L.trim));
      for (let i = 0; i < 2; i++) { limb(F.limb, this.jThigh[i], 0.17, THIGH, dye(L.thigh, this.dyeD)); limb(F.limb, this.jShin[i], 0.125, SHIN, dye(L.shin, this.dyeD)); limb(F.limb, this.jUpper[i], 0.12, UPPER, sleeve); limb(F.limb, this.jFore[i], 0.1, FORE + 0.05, dye(L.fore, this.dyeD)); }
      if (far) this.put(F.pole, poleAt(), tok(far[4]), tok(far[5]));
      else if (arm.part === 'bow') this.more(F.bow, this.put(F.bow, W), arm.opts);
      if (guard) this.more(F.shield, this.put(F.shield, shieldAt(), tok(guard.face)), guard.far);
    }
    if ((hero || folk) && u.carry && u.carry.amount >= 1 && u.activity !== 'down') this.put(this.cargo, this.m.copy(this.jBody).multiply(this.a.makeTranslation(0, 1.2, -0.26)), CARGO_COLOR[u.carry.kind]);
    return size;
  }

  /**
   * 지금 취할 자세를 규칙의 상태에서 정한다. 손 자리는 골반을 따라 움직이는 몸 기준으로 잰다.
   * 휘두르기는 규칙이 맞았다고 세는 때와 같은 값(swingPose)을 읽고, 쏘는 무기는 맞는 때(hitAt)에 놓는다.
   */
  private pose(state: GameState, u: Unit, s: Shown, b: Body, held: Held, two: boolean, shield: boolean, wide: number, wild: boolean, working: boolean): void {
    const dt = this.dt, now = this.now, T = this.T, { M, O, wd, wu, sn, t1 } = this;
    // 가는 쪽은 화면에 보이는 자리의 변화에서 읽는다
    const step = Math.max(dt, 1e-3), sin = Math.sin(s.f), cos = Math.cos(s.f), k = 1 - Math.exp(-dt * 10);
    let dx = (s.x - b.x) / step, dz = (s.z - b.z) / step;
    if (dx * dx + dz * dz > 400) dx = dz = 0; // 한순간에 옮겨졌다
    b.vf += (dx * sin + dz * cos - b.vf) * k; b.vs += (dx * cos - dz * sin - b.vs) * k; b.x = s.x; b.z = s.z;
    const act = u.act, down = u.activity === 'down', mind = u.mind?.mode, hero = u.kind === 'hero', pitch = u.hero?.pitch ?? 0;
    b.fall = clamp(b.fall + (down ? dt / 0.5 : -dt / 0.3), 0, 1);
    // 걸음의 박자(gait.ts의 cadence)와 크기는 실제로 가는 빠르기(pace)에서 나온다.
    // 한 발을 디디는 동안 몸이 가는 거리(stride)만큼 디딘 발이 몸 뒤로 물러나야 발이 땅에서 밀려 보이지 않는다. 다리는 joints에서 그렇게 놓는다.
    const pace = down ? 0 : s.pace ?? 0, speed = Math.sqrt(b.vf * b.vf + b.vs * b.vs), run = ease(pace, 2, 3.6), g = s.phase;
    const stride = Math.min(STRIDE, (pace * stanceOf(run)) / (TAU * cadence(pace))), amp = Math.min(0.8, stride / (1.8 * HIP));
    const move = Math.min(1, amp / 0.3), dirF = speed > 0.05 ? b.vf / speed : 1;
    b.amp = amp; b.run = run; b.dirF = dirF; b.dirS = speed > 0.05 ? b.vs / speed : 0; b.stride = stride;
    const part = (from: number, to: number) => clamp((now - from) / Math.max(1e-3, to - from), 0, 1);
    const aiming = hero && !act && !down && (held === 'bow' || held === 'gun') && (!!u.hero?.aiming || u.draw > 0.02);
    const reload = hero && held === 'gun' && !act && !down && u.ammo > 0 && now < u.reloadAt ? clamp(1 - (u.reloadAt - now) / WEAPONS.gun.reload!, 0, 1) : -1;
    const fight = !down && !working && (!!act || u.blocking || aiming || reload >= 0 || now - u.foughtAt < 4 || mind === 'fight' || mind === 'charge' || mind === 'alert' || mind === 'raid');
    b.ready = act || u.blocking ? 1 : b.ready + ((fight ? 1 : 0) - b.ready) * Math.min(1, dt * 7);

    // 바탕: 쉴 때와 겨룰 때 사이. 걸으면 팔을 다리와 엇갈려 흔든다.
    const rd = b.ready, H = HOLDS[held], side = H.left ? 1 : -1, grip = two ? Math.max(H.grip, 0.2) : H.grip;
    const sw = lerp(0.32, 0.7, run) * move * dirF * Math.cos(g) * 0.42, lift = 0.15 * run * move;
    M.set(lerp(H.rest[0], H.ready[0], rd) * wide, lerp(H.rest[1], H.ready[1], rd) + lift * (held === 'none' ? 1 : 0.3), lerp(H.rest[2], H.ready[2], rd) - side * sw * (held === 'none' ? 1 : 0.3 * (1 - rd * 0.5)));
    wd.set(lerp(H.restDir[0], H.dir[0], rd), lerp(H.restDir[1], H.dir[1], rd), lerp(H.restDir[2], H.dir[2], rd)).normalize();
    wu.set(lerp(H.restUp[0], H.up[0], rd), lerp(H.restUp[1], H.up[1], rd), lerp(H.restUp[2], H.up[2], rd));
    O.set(-side * (SH_X * wide + 0.05), 0.9 + lift, 0.04 + 0.1 * run * move + side * sw);
    if (grip > 0) O.lerp(t1.copy(M).addScaledVector(wd, grip), rd);
    if (shield) { O.set(lerp(0.34, 0.3, rd) * wide, lerp(1, 1.16, rd), lerp(0.1, 0.3, rd) - 0.5 * sw * (1 - rd)); sn.set(lerp(0.9, 0.5, rd), 0, lerp(0.45, 0.87, rd)); } else sn.set(0.9, 0, 0.45);
    // 쇠뇌는 시위를 걸고 살을 얹은 채로 들고 다닌다
    const bolt = held === 'crossbow';
    let lean = lerp(0.04, 0.17, run) * move * dirF, twist = H.twist * rd * (1 - 0.5 * move) + 0.1 * Math.cos(g) * move * dirF, roll = 0, py = 0, pz = 0, stance = rd, crouch = 0, pull = bolt ? 1 : 0;
    /** 정한 자세를 따라가는 빠르기. 0이면 곧바로 맞춘다. */
    let rate = 14;
    this.arrow = bolt && !down;

    if (down) { // 뒤로 넘어져 팔을 벌리고 눕는다
      const e = b.fall;
      M.lerp(t1.set(side * 0.46 * wide, 1.22, -0.1), e); O.lerp(t1.set(-side * 0.48 * wide, 1.16, -0.1), e);
      wd.lerp(t1.set(side * 0.45, 0.89, 0), e).normalize(); wu.lerp(FRONT, e); sn.lerp(FRONT, e);
      lean = twist = 0; stance = 0;
    } else if (act && (act.kind === 'swing' || act.kind === 'skill')) {
      const wind = act.hitAt > act.at ? part(act.at, act.hitAt) : 1, since = now - act.hitAt, after = since < 0 ? 0 : Math.max(0.001, part(act.hitAt, act.until)), sp = swingPose(u, now);
      const shoot = !act.club && (held === 'bow' || held === 'crossbow' || held === 'gun' || held === 'sling');
      // 스킬은 맞는 때 바로 뒤의 짧은 동안 무기가 지나간다
      let ph: 'windup' | 'active' | 'recover' = sp?.phase ?? 'windup', p = sp?.p ?? wind;
      if (!sp && since >= 0) { const pass = Math.min(0.16, (act.until - act.hitAt) * 0.4); if (since < pass) { ph = 'active'; p = since / pass; } else { ph = 'recover'; p = part(act.hitAt + pass, act.until); } }
      const shape = sp ? sp.shape : SLAMS.includes(act.skill) ? 'slam' : LUNGES.includes(act.skill) ? 'thrust' : 'arc';
      rate = 30; stance = 1;
      if (!hero && act.kind === 'skill') { // 우두머리의 큰 공격: 치켜들고, 노린 자리로 뛰어들어, 맞는 때에 내려찍는다
        const next = u.mind?.slams.find(x => x.actAt === act.at)?.hitAt ?? null;
        let up = 0, e = 1;
        if (next !== null) {
          const left = next - now, first = now < act.hitAt, prev = next - 0.45;
          up = (first ? ease(now, act.at, act.at + 0.5) : ease(now, prev + 0.05, prev + 0.25)) * (1 - ease(left, 0.1, 0.01));
          e = first ? ease(now, act.at, act.at + 0.35) : 1;
          if (left < 0.4) py = 0.45 * Math.max(0, Math.sin(Math.PI * (1 - left / 0.4)));
        } else e = 1 - ease(now, act.until - 0.65, act.until);
        this.slam(up, e, side, wide);
        if (grip > 0) O.copy(M).addScaledVector(wd, 0.2);
        lean = lerp(lean, lerp(0.45, -0.12, up), e); crouch = (1 - up) * 0.3 * e; rate = 40;
      } else if (shoot && held === 'bow') { // 화살을 메겨 당기고, 맞는 때에 놓는다
        const on = since < 0 ? ease(wind, 0, 0.3) : 1 - ease(after, 0.3, 0.75);
        pull = since < 0 ? ease(wind, 0.25, 0.92) : 0;
        this.aimBow(on, since < 0 ? pull : 1, since < 0 ? 1 - ease(wind, 0.05, 0.28) : ease(after, 0.02, 0.3), pitch, wide);
        this.arrow = since < 0 && wind > 0.2;
        twist = lerp(twist, -0.4, on); lean = lerp(lean, -0.03, on); rate = since < 0 ? 30 : 60;
      } else if (shoot && bolt) { // 쇠뇌: 어깨에 붙여 겨누다가 맞는 때에 놓고, 남은 동안 숙여 들고 시위를 다시 건다
        if (since < 0.2) {
          const on = since < 0 ? ease(wind, 0, 0.5) : 1, kick = since > 0 ? Math.sin((since / 0.2) * Math.PI) : 0;
          this.aimGun(on, kick * 0.4, pitch, wide);
          pull = since < 0 ? 1 : 0; this.arrow = since < 0;
          twist = lerp(twist, -0.42, on); lean = lerp(lean, 0.03 - 0.04 * kick, on);
          if (since >= 0) rate = 60;
        } else {
          const r = part(act.hitAt + 0.2, act.until - 0.1), e = ease(r, 0, 0.15) * (1 - ease(r, 0.88, 1));
          pull = ease(r, 0.2, 0.72); this.arrow = r > 0.82;
          M.lerp(t1.set(-0.16 * wide, 1.06, 0.2), e); wd.lerp(t1.set(0.1, -0.5, 0.86), e).normalize(); wu.lerp(UP, e);
          // 반대 손이 시위를 따라 손잡이 쪽으로 온다
          O.lerp(t1.copy(M).addScaledVector(wd, 0.33 + 0.67 * (BOW.tipZ - BOW.draw * pull)).addScaledVector(UP, 0.03), e);
          twist = lerp(twist, -0.1, e); lean = lerp(lean, 0.2, e); rate = 18;
        }
      } else if (shoot && held === 'gun') { // 어깨에 붙여 겨누고, 쏜 뒤에는 남은 동안 다시 잰다
        if (hero || since < 0.3) {
          const kick = since > 0 && since < 0.25 ? Math.sin((since / 0.25) * Math.PI) : 0, on = since < 0 ? (hero ? 1 : ease(wind, 0, 0.5)) : hero ? 1 - ease(after, 0.6, 1) : 1;
          this.aimGun(on, kick, pitch, wide);
          twist = lerp(twist, -0.42, on); lean = lerp(lean, 0.03 - 0.1 * kick, on);
          if (kick > 0) rate = 60;
        } else { const e = this.loadGun(part(act.hitAt + 0.3, act.until - 0.15), wide); twist = lerp(twist, -0.12, e); lean = lerp(lean, 0.1, e); rate = 16; }
      } else if (shoot) { // 돌팔매: 머리 위에서 점점 빠르게 돌리다가, 맞는 때에 앞으로 뿌린다
        const cast = ease(since, -0.05, 0.1), e = since < 0 ? ease(wind, 0, 0.22) : 1 - ease(after, 0.35, 0.8), phi = Math.PI * 1.8 + TAU * (1.1 * wind + 1.5 * wind * wind), psi = lerp(Math.PI, -0.4, cast);
        M.lerp(t1.set(-0.2 * wide + Math.sin(phi) * 0.05 * (1 - cast), lerp(1.9, 1.45, cast), lerp(-0.02, 0.42, cast) + Math.cos(phi) * 0.05 * (1 - cast)), e);
        if (cast > 0) { wd.lerp(t1.set(0, Math.sin(psi), Math.cos(psi)), e); wu.lerp(t1.set(1, 0, 0), e); } else { wd.lerp(t1.set(Math.sin(phi) * 0.97, 0.18, Math.cos(phi) * 0.97), e); wu.lerp(UP, e); }
        wd.normalize();
        lean = lerp(lean, lerp(-0.1, 0.25, cast), e); twist = lerp(twist, lerp(-0.3, 0.3, cast), e); rate = 45;
      } else if (shape === 'thrust') { // 당겼다가 몸을 실어 곧게 찌른다
        const t = ph === 'windup' ? -ease(p, 0, 0.75) : ph === 'active' ? -1 + 2 * ease(p, 0, 0.7) : 1 - ease(p, 0.1, 0.9), fwd = Math.max(0, t), back = Math.max(0, -t);
        M.x -= side * 0.04 * fwd; M.y += 0.03 * fwd - 0.02 * back; M.z += 0.3 * fwd - 0.2 * back;
        wd.lerp(t1.set(0.05, 0.01, 1), Math.abs(t)).normalize(); wu.lerp(UP, Math.abs(t));
        if (grip > 0) O.copy(M).addScaledVector(wd, grip - 0.22 * fwd + 0.12 * back);
        pz = 0.28 * fwd; lean += 0.2 * fwd - 0.06 * back; twist += 0.5 * fwd - 0.12 * back; crouch = 0.12 * fwd;
        if (ph === 'active') rate = 0;
      } else if (shape === 'slam') { // 머리 위로 들었다가 내려찍는다
        const up = ph === 'windup' ? ease(p, 0, 0.8) : ph === 'active' ? 1 - ease(p, 0, 0.7) : 0, e = ph === 'windup' ? ease(p, 0, 0.5) : ph === 'recover' ? 1 - ease(p, 0.3, 1) : 1;
        this.slam(up, e, side, wide);
        if (grip > 0) O.copy(M).addScaledVector(wd, 0.2);
        lean = lerp(lean, lerp(0.45, -0.12, up), e); crouch = (1 - up) * 0.3 * e;
        if (act.kind === 'skill' && since < 0) py = (act.skill === 'leap' ? 0.8 : 0.2) * Math.sin(Math.PI * ease(wind, 0.1, 1));
        if (ph === 'active') rate = 0;
      } else { // 가로로 벤다. 무기가 지나는 동안에는 규칙이 세는 각도를 그대로 따른다.
        const w = weaponOf(u), spec = WEAPONS[w].strokes[act.step % WEAPONS[w].strokes.length], a0 = sp ? spec.from * WEAPONS[w].arc : -1.1, a1 = sp ? spec.to * WEAPONS[w].arc : 1.3, turn = a1 >= a0 ? 1 : -1;
        let a: number, tilt: number, e: number;
        if (ph === 'windup') { e = ease(p, 0, 0.6); const cock = e * (1 - ease(p, 0.82, 1)); a = a0 - turn * 0.5 * cock; tilt = 0.8 * cock; }
        else if (ph === 'active') { e = 1; a = sp ? sp.angle : lerp(a0, a1, p); tilt = 0; rate = 0; }
        else { e = 1 - ease(p, 0.3, 0.95); a = a1 + turn * 0.3 * ease(p, 0, 0.35); tilt = -0.2 * ease(p, 0, 0.35); }
        this.sweepAt(a, tilt, e, side, wide);
        if (grip > 0) O.copy(M).addScaledVector(wd, 0.18);
        else if (shield) { O.lerp(t1.set(0.33 * wide, 1.08, 0.14), e); sn.lerp(t1.set(0.85, 0, 0.5), e); }
        twist = lerp(twist, a * 0.42, e); lean = lerp(lean, 0.1, e);
      }
    } else if (act?.kind === 'throw') { // 빈손을 어깨 뒤로 젖혔다가, 놓는 때(hitAt)에 앞으로 뿌린다. 돌과 화약 단지, 던지는 창이 같은 몸짓이다
      const wind = part(act.at, act.hitAt), cast = ease(now, act.hitAt - 0.09, act.hitAt + 0.07), e = ease(wind, 0, 0.3) * (1 - ease(now, act.hitAt + 0.1, act.until));
      O.lerp(t1.set(-side * lerp(0.36, 0.1, cast) * wide, lerp(1.68, 1.44, cast), lerp(-0.2, 0.5, cast)), e);
      if (shield) sn.lerp(t1.set(0.85, 0, 0.5), e);
      twist = lerp(twist, -side * lerp(0.55, -0.45, cast), e); lean = lerp(lean, lerp(-0.14, 0.24, cast), e); pz = 0.1 * cast * e; stance = 1; rate = 30;
    } else if (act?.kind === 'stagger') { // 비틀거린다
      const hit = Math.sin(Math.PI * Math.min(1, part(act.at, act.until) * 1.15)) ** 0.6;
      rate = 30; lean -= 0.38 * hit; pz = -0.12 * hit; crouch = 0.22 * hit; twist += 0.2 * hit;
      M.x += side * 0.14 * hit; M.y += 0.1 * hit; M.z -= 0.14 * hit; O.lerp(t1.set(-side * 0.44 * wide, 1.2, -0.06), hit);
      wd.lerp(t1.set(side * 0.4, -0.3, 0.7), hit * 0.7).normalize();
    } else if (act?.kind === 'dodge') { // 몸을 낮추고 구르는 쪽으로 기운다
      const air = Math.sin(Math.PI * part(act.at, act.until)), df = act.dir.x * sin + act.dir.z * cos, ds = act.dir.x * cos - act.dir.z * sin;
      rate = 30; crouch = 0.8 * air; lean += 0.5 * air * df; roll = -0.5 * air * ds; py = 0.1 * air;
    } else if (act?.kind === 'drink') { // 빈손을 입으로 가져간다
      const p = part(act.at, act.until), e = ease(p, 0, 0.3) * (1 - ease(p, 0.75, 1));
      O.lerp(t1.set(-side * 0.05, 1.56, 0.18), e); lean -= 0.12 * e;
    } else if (u.blocking) { // 방패를 앞에 세우거나, 긴 무기를 가로로 들어 막는다
      rate = 22; stance = 1; crouch = 0.3; lean += 0.1;
      if (shield) { O.set(0.07 * wide, 1.28, 0.42); sn.set(-0.1, 0.06, 1); M.set(-0.35 * wide, 1, 0.02); wd.set(0.3, 0.6, 0.74).normalize(); twist = -0.22; }
      else { M.set(side * 0.26 * wide, 1.3, 0.36); wd.set(-side * 0.98, 0.16, 0.06).normalize(); wu.copy(UP); O.copy(M).addScaledVector(wd, 0.44); twist = 0; }
    } else if (aiming) {
      stance = 1; rate = 24;
      if (held === 'bow') { pull = u.draw; this.aimBow(1, pull, 0, pitch, wide); this.arrow = true; twist = -0.4; } else { this.aimGun(1, 0, pitch, wide); twist = -0.42; }
    } else if (reload >= 0) {
      const e = this.loadGun(reload, wide);
      twist = lerp(twist, -0.12, e); lean = lerp(lean, 0.1, e); stance = 1;
    } else if (working) { // 박자에 맞춰 연장을 들었다가 내려친다. 주인공은 규칙의 박자를 따르고, 주민은 저마다 제 박자로 친다
      const beat = (hero ? u.beat + Math.max(0, now - state.time) / BEAT.every : now / (BEAT.every * 1.15) + u.id * 0.37) % 1, t = (beat < 0.62 ? ease(beat, 0.06, 0.62) : 1) * (1 - (beat < 0.78 ? 0 : ((beat - 0.78) / 0.22) ** 2));
      M.set(-0.16 * wide, lerp(1, 1.72, t), lerp(0.42, 0.02, t)); wd.set(0, lerp(-0.25, 0.9, t), lerp(0.97, -0.3, t)).normalize(); wu.set(1, 0, 0);
      lean += lerp(0.3, -0.05, t); stance = 1; rate = 30;
    } else if (wild && mind === 'alert') { // 알아챈 야만인은 무기를 치켜들고 흔든다
      rate = 20; lean -= 0.1;
      if (held === 'sling') { M.set(-0.22 * wide, 1.88, 0); wd.set(Math.sin(this.clock * 9), 0.15, Math.cos(this.clock * 9)).normalize(); wu.copy(UP); }
      else { const shake = Math.sin(this.clock * 13 + u.id); M.set(side * 0.3 * wide, 1.9 + 0.05 * shake, 0.06); wd.set(0.12 * shake, 1, -0.2).normalize(); wu.set(1, 0, 0); if (grip > 0) O.copy(M).addScaledVector(wd, 0.2); }
    }
    // 맞은 순간 움찔한다
    const hurt = down ? 0 : clamp(1 - (now - u.hurtAt) / 0.35, 0, 1);
    lean -= 0.16 * hurt; twist += 0.12 * hurt;
    const ride = down || u.vehicleId === null ? undefined : state.vehicles.find(x => x.id === u.vehicleId), seat = ride?.type === 'horse' ? 1 : 0;
    if (seat) stance = crouch = 0;
    // 뭍에서 배를 멘 사람은 빈손을 올려 배를 받친다
    if (ride?.type === 'canoe' && !act && !floating(state, ride)) {
      const top = Math.min(1.86, (CARRY - 0.05) / tallOf(u));
      if (!shield) O.set(-side * 0.2 * wide, top, 0.05);
      if (held === 'none') M.set(side * 0.2 * wide, top, 0.05);
    }

    M.toArray(T, M_); O.toArray(T, O_); wd.toArray(T, WD); wu.toArray(T, WU); sn.toArray(T, SN);
    T[LEAN] = lean; T[TWIST] = twist; T[ROLL] = roll; T[PY] = py + seat * 0.42; T[PZ] = pz; T[STANCE] = stance; T[CROUCH] = crouch; T[PULL] = pull; T[SEAT] = seat;
    const follow = b.fresh || rate === 0 ? 1 : 1 - Math.exp(-dt * rate);
    for (let i = 0; i < POSE; i++) b.v[i] += (T[i] - b.v[i]) * follow;
    b.fresh = false;
  }

  /** 무기를 몸 둘레의 각도 a(정면 0, 왼쪽 +)에 눕혀 든다. tilt만큼 끝을 치켜든다. e는 이 자세에 든 정도 */
  private sweepAt(a: number, tilt: number, e: number, side: number, wide: number): void {
    const { M, wd, wu, t1 } = this, ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(tilt);
    M.lerp(t1.set(side * 0.1 * wide + sa * 0.34, 1.22 + tilt * 0.3, 0.05 + ca * 0.34), e);
    wd.lerp(t1.set(sa * ct, Math.sin(tilt), ca * ct), e).normalize(); wu.lerp(UP, e);
  }

  /** 머리 위로 치켜들었다가(up 1) 앞에 내려찍는다(up 0). */
  private slam(up: number, e: number, side: number, wide: number): void {
    const { M, wd, wu, t1 } = this;
    M.lerp(t1.set(side * 0.1 * wide, lerp(0.92, 1.93, up), lerp(0.46, -0.04, up)), e);
    wd.lerp(t1.set(0, lerp(-0.42, 0.75, up), lerp(0.9, -0.66, up)), e).normalize(); wu.lerp(t1.set(1, 0, 0), e);
  }

  /** 활을 들어 겨눈다. pull은 시위를 당긴 정도, free는 시위에서 손을 뗀 정도 */
  private aimBow(on: number, pull: number, free: number, pitch: number, wide: number): void {
    const { M, O, wd, wu, t1 } = this;
    M.lerp(t1.set(0.1 * wide, 1.4, 0.5), on);
    wd.lerp(t1.set(0, Math.sin(pitch), Math.cos(pitch)), on).normalize(); wu.lerp(t1.set(-0.1, 1, 0), on);
    O.lerp(t1.copy(M).addScaledVector(wd, BOW.tipZ - BOW.draw * pull), on * (1 - free));
  }

  /** 총을 어깨에 붙여 겨눈다. kick은 쏜 직후의 반동 */
  private aimGun(on: number, kick: number, pitch: number, wide: number): void {
    const { M, O, wd, wu, t1 } = this;
    M.lerp(t1.set(-0.15 * wide, 1.4 + 0.02 * kick, 0.13 - 0.06 * kick), on);
    wd.lerp(t1.set(0.03, Math.sin(pitch) + 0.1 * kick, Math.cos(pitch)), on).normalize(); wu.lerp(UP, on);
    O.lerp(t1.copy(M).addScaledVector(wd, 0.34), on);
  }

  /** 총을 세워 들고 다시 잰다. r은 진행 0~1: 허리에서 화약을 꺼내 총구에 붓고, 꽂을대로 다진다. 이 자세에 든 정도를 돌려준다. */
  private loadGun(r: number, wide: number): number {
    const { M, O, wd, wu, t1 } = this, e = ease(r, 0, 0.1) * (1 - ease(r, 0.9, 1));
    M.lerp(t1.set(-0.2 * wide, 1, 0.12), e); wd.lerp(t1.set(0.22, 0.92, 0.32), e).normalize(); wu.lerp(t1.set(0, 0.3, -1), e);
    if (r < 0.24) O.lerp(t1.set(0.24 * wide, 0.95, 0.1), e * ease(r, 0.04, 0.14));
    else O.lerp(t1.copy(M).addScaledVector(wd, r < 0.38 ? 0.6 : r < 0.86 ? 0.47 + 0.14 * Math.sin(((r - 0.38) / 0.48) * TAU * 5) : 0.34), e);
    return e;
  }

  /** 자세 값에서 몸통과 팔다리, 든 것의 자리를 구한다. */
  private joints(u: Unit, s: Shown, y: number, b: Body, size: number, wide: number, left: boolean, shield: boolean): void {
    const P = b.v, L = this.leg, { q, e, v, t1, t2, t3 } = this;
    // 쓰러질 때는 발꿈치를 축으로 뒤로 넘어가 눕는다. 곧 사라질 NPC는 땅으로 가라앉는다.
    const f2 = b.fall * b.fall, sink = u.kind !== 'hero' && b.fall >= 1 ? ease(this.now, u.reviveAt - 0.7, u.reviveAt) : 0;
    this.root.compose(v.set(s.x, y + size * (0.15 * f2 - 0.5 * sink), s.z), q.setFromEuler(e.set((-Math.PI / 2) * f2, s.f, 0, 'YXZ')), t1.setScalar(size));

    // 다리: 걸음에 선 자세와 웅크림을 더한다. 걸음의 박자(phase)와 한 발을 디디는 동안 몸이 가는 거리(stride)는 실제로 가는 빠르기에서 나온다.
    const up = 1 - b.fall, run = b.run, dirS = b.dirS, A = b.amp * up, G = GAIT, far = b.stride * up, move = Math.min(1, far / 0.15);
    const stanceEnd = stanceOf(run), clear = lerp(0.09, 0.36, run) * Math.min(1, far / 0.45), st = P[STANCE], cr = P[CROUCH], seat = P[SEAT];
    // 디딘 발은 몸 앞(lead)에서 뒤(back)까지 땅의 한 자리에 머문다. 골반은 그 두 끝에서 다리가 닿는 높이 안에서 걸음마다 한 번 오르내린다.
    // 걸을 때는 두 발이 함께 닿을 때, 달릴 때는 디딘 가운데쯤에서 가장 낮고, 달릴 때 두 발이 다 뜬 동안 가장 높다.
    const reach = far * b.dirF, lead = lerp(0.5, 0.42, run) * reach, back = reach - lead, squat = 0.135 * cr * cr;
    const lowAt = lerp(0.06 * Math.PI, stanceEnd / 2, run), bumpOn = Math.sin(lowAt) ** 2, bumpOff = Math.sin(stanceEnd - lowAt) ** 2;
    const ends = Math.min(roomAt(-lead), roomAt(back)), sway = lerp(Math.min(0.05, REACH - ends), 0.035, run), base = ends - sway * Math.max(bumpOn, bumpOff) - squat;
    const hip = base + sway * Math.sin((wrap(s.phase) % Math.PI) - lowAt) ** 2;
    let stand = 0;
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, a = wrap(s.phase + (i ? 0 : Math.PI)), w = clamp((a - stanceEnd) / (TAU - stanceEnd), 0, 1);
      let rz = sd * (0.03 + st * (1 - move) * 0.05 + b.fall * 0.1) - A * 0.5 * Math.cos(a) * dirS;
      const th0 = st * (i ? -0.3 : 0.24) - cr * 0.55, kn0 = st * (i ? 0.3 : 0.26) + cr * 1.05 + 0.03;
      stand = Math.max(stand, THIGH * Math.cos(th0) * Math.cos(rz) + SHIN * Math.cos(th0 + kn0));
      // 디딘 발은 땅에, 내딛는 발은 뗀 자리에서 디딜 자리까지 땅 위로 들려 간다
      const x = a < stanceEnd ? (a / stanceEnd) * reach - lead : lerp(back, -lead, ease(w, 0, 0.92));
      const lift = a < stanceEnd ? heelOf(x) : lerp(heelOf(back), heelOf(-lead), w) + clear * Math.sin(Math.PI * w ** 0.75) ** 1.3;
      legTo(x, (hip - lift) / Math.cos(rz), G, 0);
      let th = lerp(th0, G[0], move), kn = lerp(kn0, G[1], move);
      if (seat > 0.01) { th = lerp(th, -1.2, seat); kn = lerp(kn, 1.25, seat); rz = lerp(rz, sd * 0.42, seat); }
      L[i * 3] = th; L[i * 3 + 1] = kn; L[i * 3 + 2] = rz;
    }
    // 서 있을 때는 낮은 발이 땅에 닿는 높이에, 걸을 때는 걸음의 높이에 골반을 둔다
    const drop = (lerp(stand, hip, move) - HIP) * (1 - seat), py = HIP + drop + P[PY], pz = P[PZ];
    this.jBody.compose(v.set(0, py, pz), q.setFromEuler(e.set(P[LEAN], P[TWIST], P[ROLL], 'YXZ')), ONE).multiply(this.a.makeTranslation(0, -HIP, 0));
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1;
      this.sh[i].set(sd * SH_X * wide, SH_Y, 0).applyMatrix4(this.jBody);
      this.jThigh[i].compose(v.set(sd * HIP_X * wide, py, pz), q.setFromEuler(e.set(L[i * 3], 0, L[i * 3 + 2], 'XYZ')), ONE);
      this.jShin[i].copy(this.jThigh[i]).multiply(this.a.makeRotationX(L[i * 3 + 1]).setPosition(0, -THIGH, 0));
    }
    // 팔: 어깨에서 손 자리까지 두 마디로 잇는다
    const mi = left ? 1 : 0, fy = drop + P[PY];
    this.reach(mi, P[M_], P[M_ + 1] + fy, P[M_ + 2] + pz);
    this.reach(1 - mi, P[O_], P[O_ + 1] + fy, P[O_ + 2] + pz);
    // 든 것: 손에서 wd 쪽으로 뻗고 wu 쪽이 위다
    const z = t1.set(P[WD], P[WD + 1], P[WD + 2]);
    if (z.lengthSq() < 1e-6) z.set(0, 0, 1);
    z.normalize();
    const x = t2.set(P[WU], P[WU + 1], P[WU + 2]).cross(z);
    if (x.lengthSq() < 1e-5) x.set(z.z, 0, -z.x);
    if (x.lengthSq() < 1e-5) x.set(1, 0, 0);
    x.normalize();
    this.jWeapon.makeBasis(x, v.crossVectors(z, x), z).setPosition(this.hand[mi]);
    if (shield) { // 방패는 왼팔에 차고 sn 쪽을 본다
      z.set(P[SN], P[SN + 1], P[SN + 2]).normalize(); x.crossVectors(UP, z).normalize();
      this.jShield.makeBasis(x, v.crossVectors(z, x), z).setPosition(t3.copy(this.elbow[1]).lerp(this.hand[1], 0.55).addScaledVector(z, 0.055));
    }
    for (const m of this.joint) m.premultiply(this.root);
  }

  /** 어깨에서 (x, y, z)까지 위팔과 아래팔을 잇는다. 닿지 않으면 그쪽으로 팔을 뻗는다. 팔꿈치는 아래, 뒤, 바깥으로 굽는다. */
  private reach(i: number, x: number, y: number, z: number): void {
    const sh = this.sh[i], d = this.t1.set(x, y, z).sub(sh), len = d.length(), dist = clamp(len, 0.1, UPPER + FORE - 0.004);
    d.divideScalar(len || 1);
    const ca = (UPPER * UPPER + dist * dist - FORE * FORE) / (2 * UPPER * dist), sa = Math.sqrt(Math.max(0, 1 - ca * ca));
    const pole = this.t2.set(i ? 0.5 : -0.5, -0.65, -0.55);
    pole.addScaledVector(d, -pole.dot(d));
    if (pole.lengthSq() < 1e-6) pole.set(0, 0, -1);
    pole.normalize();
    const elbow = this.elbow[i].copy(sh).addScaledVector(d, UPPER * ca).addScaledVector(pole, UPPER * sa), hand = this.hand[i].copy(sh).addScaledVector(d, dist);
    this.jUpper[i].compose(sh, this.q.setFromUnitVectors(DOWN, this.t2.copy(elbow).sub(sh).normalize()), ONE);
    this.jFore[i].compose(elbow, this.q.setFromUnitVectors(DOWN, this.t2.copy(hand).sub(elbow).normalize()), ONE);
  }
}
