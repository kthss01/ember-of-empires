import * as THREE from 'three';
import type { SkillId, StyleId, WeaponKind } from '../sim/types';
import { BONE_COUNT, BONE_INDEX, REST, type BoneName, type Rig, type Side } from './rig';
import { POSES as K, type PoseDef } from './heroPoses';
import { clamp, ease, lerp, TAU } from './sculpt';
import { cadence, FOLLOW } from './gait';

// 주인공의 몸짓. 뼈마다 [x, y, z] 각도를 정한 자세를 섞어 만든다.
// 앞은 z+, 왼쪽은 x+. 팔다리는 x가 -면 앞으로 들리고, 무릎은 +, 팔꿈치는 -로 굽는다.
// 오른팔은 z가 -면 옆으로 벌어지고 왼팔은 +면 벌어진다.

const N = BONE_COUNT * 3;
/** 뼈 말고도 자세에 딸린 값: 몸 전체의 자리와 기울기, 왼손이 자루를 잡는 정도, 도구를 겨누는 정도, 무기 끝을 규칙의 길로 보내는 정도, 자루가 손 안에서 미끄러진 정도 */
const X = N, Y = N + 1, Z = N + 2, PITCH = N + 3, YAW = N + 4, ROLL = N + 5, HOLD = N + 6, AIM = N + 7, REACH = N + 8, SLIDE = N + 9, SIZE = N + 10;
const at = (b: BoneName) => BONE_INDEX[b] * 3;

class Pose {
  v = new Float32Array(SIZE);
  add(b: BoneName, x: number, y = 0, z = 0): this { const i = at(b); this.v[i] += x; this.v[i + 1] += y; this.v[i + 2] += z; return this; }
  /** 정해 둔 자세로 w만큼 다가간다. */
  to(def: PoseDef, w = 1): this {
    for (const name in def) { const d = def[name as BoneName]!, i = at(name as BoneName); for (let k = 0; k < 3; k++) this.v[i + k] += (d[k] - this.v[i + k]) * w; }
    return this;
  }
  /** 두 자세 사이의 t 지점으로 w만큼 다가간다. 한쪽에만 있는 뼈는 지금 값에서 시작한다. */
  between(a: PoseDef, b: PoseDef, t: number, w = 1): this {
    for (const name in { ...a, ...b }) {
      const i = at(name as BoneName), p = a[name as BoneName], q = b[name as BoneName];
      for (let k = 0; k < 3; k++) { const from = p ? p[k] : this.v[i + k], to = q ? q[k] : this.v[i + k]; this.v[i + k] += (from + (to - from) * t - this.v[i + k]) * w; }
    }
    return this;
  }
}


// ---------- 일 ----------

// ---------- 싸움 ----------
type Strike = [up: PoseDef, hit: PoseDef, through: PoseDef];
const SLASH_R: Strike = [K.SLASH_R_UP, K.SLASH_R_HIT, K.SLASH_R_END];
const SLASH_L: Strike = [K.SLASH_L_UP, K.SLASH_L_HIT, K.SLASH_L_END];
const CLEAVE: Strike = [K.CLEAVE_UP, K.CLEAVE_HIT, K.CLEAVE_END];
const THRUST: Strike = [K.THRUST_UP, K.THRUST_HIT, K.THRUST_END];
const STROKES: Record<Drive['stroke'], Strike> = { left: SLASH_R, right: SLASH_L, thrust: THRUST, slam: CLEAVE };


/** 스킬마다 쓰는 몸짓의 갈래 */
const SKILL_MOVE: Record<SkillId, 'lunge' | 'bash' | 'spin' | 'low' | 'slam' | 'flurry' | 'shout' | 'throw' | 'shoot'> = {
  dash: 'lunge', bash: 'bash', whirl: 'spin', pierce: 'lunge', sweep: 'low', leap: 'slam', fan: 'shoot', backstep: 'shoot', longshot: 'shoot',
  cleave: 'spin', hook: 'lunge', frenzy: 'flurry', smash: 'slam', quake: 'slam', roar: 'shout', steady: 'shout', butt: 'bash', volley: 'shout',
  heavy: 'slam', wind: 'shout', harvest: 'spin', hammering: 'flurry', mend: 'shout', brace: 'shout', flask: 'throw', quick: 'shout', whet: 'shout',
  reed: 'spin', wave: 'flurry', thorns: 'flurry', wheel: 'spin', stump: 'slam', grit: 'shout', bell: 'spin', crater: 'slam', string: 'shoot', emberfall: 'shoot', nail: 'shoot', scatter: 'shoot',
  seed: 'slam', float: 'throw', raise: 'flurry', stakes: 'slam', smoke: 'throw', bellows: 'shout',
};
/** 온몸으로 돌지 않고 무기만 옆으로 지나가는 스킬 */
const SIDEWAYS: Partial<Record<SkillId, 'left' | 'right'>> = { reed: 'left', bell: 'right' };

/** 한 프레임에 몸짓을 정하는 값. hero.ts가 유닛의 상태에서 뽑아 준다. */
export interface Drive {
  /** 동작 이름. 바뀌면 지금 자세에서 부드럽게 넘어간다. */
  mode: string;
  /** 몸 기준으로 앞과 왼쪽으로 가는 빠르기(m/s), 도는 빠르기(rad/s) */
  fwd: number; side: number; turn: number;
  /** 동작의 진행(모두 0~1): 치켜드는 동안, 무기가 지나가는 동안, 거두는 동안. after는 맞는 때부터 끝까지 */
  wind: number; sweep: number; follow: number; after: number;
  /** 무기가 지나는 길. left는 오른쪽에서 왼쪽으로 벤다. */
  stroke: 'left' | 'right' | 'thrust' | 'slam';
  /** 활이나 총을 몽둥이처럼 휘두르는 중 */
  club: boolean;
  /** 총을 재는 진행 0~1. 재지 않으면 null */
  reload: number | null;
  /** 다시 재는 법. ball은 화약을 붓고 다지고, mag는 탄창을 갈고, each는 총알을 하나씩 넣고, span은 쇠뇌의 시위를 당겨 건다. */
  way?: 'ball' | 'mag' | 'each' | 'span';
  /** 방금 쏜 총의 반동이 몸에 남은 정도 0~1.2 */
  kick?: number;
  /** 낮은 것 뒤에 숙이거나(1) 받침을 세우고 무릎을 꿇은(0.7) 정도 */
  low?: number;
  /** 일하는 박자 0~1. 1이 되는 순간 내려친다. */
  beat: number;
  weapon: WeaponKind; step: number; skill: SkillId | null;
  /** 무기를 쓰는 법. 돌팔매와 권총처럼 제 몸짓이 따로 있는 것을 가린다. */
  style?: StyleId | null;
  /** 총알이 들어가는 자리(손아귀에서 앞으로, m). 없으면 WELL이다. */
  well?: number;
  /** 받침다리를 땅에 세우고 총을 올려놓은 정도 0~1 */
  prop?: number;
  /** 손아귀에서 개머리 끝까지의 길이(m). 개머리가 긴 총은 그만큼 손을 앞으로 내밀어 어깨에 댄다. */
  butt?: number;
  /**
   * 규칙이 정한 무기의 길(swingPose). 없으면 null. angle은 몸이 보는 쪽에서 잰 각도(+가 왼쪽), length는 몸 가운데에서 잰 지금의 길이, far는 다 뻗은 길이,
   * p는 길을 지나온 만큼(0~1), turn은 옆으로 벨 때 도는 방향(+1이면 왼쪽으로), more는 잇달아 베는 중이라 다음 베기가 남았는지
   */
  cut: { shape: 'arc' | 'thrust' | 'slam'; angle: number; length: number; far: number; p: number; turn: number; more: boolean } | null;
  /** 손아귀에서 무기 끝까지의 길이, 찌를 때 자루가 손 안에서 앞으로 미끄러지는 길이, 동작이 끝날 때까지 남은 초 */
  tool: number; slip: number; rest: number;
  /** 잇달아 때리는 스킬의 몇 번째인가(0부터)와, 다음 것을 위해 되돌리는 진행 0~1 */
  nth?: number; back?: number;
  /** 오른손에 든 것이 있는가, 왼손이 잡을 자루의 자리(없으면 null) */
  held: boolean; support: number | null;
  /** 무기를 들고 살피는 정도, 진 짐의 무게, 활시위를 당긴 정도 (모두 0~1) */
  ready: number; load: number; draw: number;
  /** 겨눈 높이(라디안)와 구르는 방향(몸 기준 앞, 왼쪽) */
  pitch: number; dodge: [number, number];
  /** 탈것에 앉은 높이. 0이면 타지 않았다. */
  seat: number;
  /**
   * 문명 고유 탈것에 탄 자세(own-rides.ts의 aboard). hands는 두 손이 잡을 곳 [왼손, 오른손]이고 서 있는 사람 기준이다(발밑이 원점, 앞이 z+, 왼쪽이 x+).
   * grip은 손이 그 자리를 붙드는 정도, effort는 힘을 쓰는 정도(0~1)
   */
  aboard?: { stance: 'drive' | 'hold' | 'push' | 'pull' | 'load' | 'kneel' | 'paddle' | 'lift' | 'walk'; hands: [number[] | null, number[] | null]; grip: number; effort: number } | null;
  /** 세계 좌표 (x, z)의 땅 높이. 제 발로 땅을 딛고 있을 때만 준다. 없으면 발을 땅에 맞추지 않는다(탈것 위에 서 있을 때). */
  ground?: ((x: number, z: number) => number) | null;
  /**
   * 사람이 실제로 가는 빠르기(세계 기준 m/s)와, 보이는 자리가 참 자리에 못 미친 거리(m).
   * 보이는 몸은 참 자리를 늦게 따라가므로, 떠날 때와 멈출 때 발을 디딜 자리를 이 값으로 미리 헤아린다. 없으면 보이는 몸의 빠르기를 쓴다.
   */
  goX?: number; goZ?: number; restX?: number; restZ?: number;
  /** 방금 맞은 정도 0~1 */
  hurt: number;
  /** 보여 주려고 세워 둔 몸. 숨만 쉬고, 몸이 돌면 발을 옮겨 딛지 않고 받침대 위의 인형처럼 통째로 돈다(시작 화면). */
  posed?: boolean;
  dt: number;
}

class Spring {
  x = 0; v = 0;
  step(to: number, stiff: number, damp: number, dt: number): number { this.v += ((to - this.x) * stiff - this.v * damp) * dt; this.x += this.v * dt; return this.x; }
}

const LID_OPEN = -0.92;
/** 손아귀가 쥔 것을 앞으로 기울인 정도 */
const GRIP = 0.35;
/** 손목에서 손바닥 가운데까지의 길이(m). 잡을 자리보다 이만큼 못 미치게 손목을 둔다. */
const PALM = 0.07;
/** 탄창을 갈 때 총을 세우고, 오른쪽으로 틀고, 눕히는 각도. 뒤에서 보아도 총의 옆이 보인다. */
const TILT = [-0.55, -0.6, -0.5];
/** 꽂을대로 다지는 총은 더 세우되, 몸에 가리지 않게 오른쪽으로 기울인다. */
const TILT_BALL = [-0.95, -0.95, -0.2];
/** 탄창이 들어가는 자리와, 탄창을 빼며 왼손이 총에서 멀어지는 길이(m). 총의 아래쪽으로 곧게 빼야 몸에 가리지 않는다. */
export const WELL = 0.16, FETCH = 0.17;
/** 쇠뇌를 잴 때 총머리를 땅으로 내리는 각도와, 살을 메길 때 들고 있는 각도 */
const SPAN_DOWN = [1.3, 0, 0], SPAN_LOAD = [0.1, -0.3, -0.25];
/** 받침다리에 올려놓은 총을 쏠 때 왼손이 받치는 개머리 밑의 자리(손아귀에서 뒤로, 축에서 아래로, m) */
const STOCK = -0.27, STOCK_UNDER = 0.05;
/** 어깨 위로 든 투창은 끝을 조금 들어 과녁을 본다 */
const DART = [-0.1, 0, 0];
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), e1 = new THREE.Euler(), e2 = new THREE.Euler(0, 0, 0, 'YXZ');
const [v5, v6, v7, v8, v9, v10, v11] = Array.from({ length: 7 }, () => new THREE.Vector3());
const [q3, q4, q5, q6, q7, q8, qa, qb, qc, qd] = Array.from({ length: 10 }, () => new THREE.Quaternion());
const UP = new THREE.Vector3(0, 1, 0);

// ---------- 걸음 ----------
// 디딘 발은 세계의 제자리에 박아 두고 다리를 거기에 맞춰 푼다. 몸이 얼마나 빨리 가든 디딘 발은 땅에서 밀리지 않는다.
// 걸음 수는 빠르기를 따르고, 발이 땅에 붙어 있는 동안 몸이 가는 길이는 다리가 닿는 데까지다. 더 빨리 가면 두 발이 다 뜨는 사이가 길어진다.
/** 허벅지와 정강이의 길이, 발목의 높이, 발목에서 발볼 마디까지 앞으로 나간 거리와 그 마디의 높이, 발목에서 뒤꿈치가 땅에 닿는 데까지의 거리 */
const THIGH = 0.45, SHIN = 0.4, ANKLE = 0.1, BALL = 0.1, BALL_UP = 0.03, HEEL = 0.045;
/** 다리를 뻗을 수 있는 길이와, 디딘 다리가 쓰는 길이. 무릎이 다 펴지기 조금 전까지만 써야 무릎이 튀지 않는다. */
const LEG_MAX = (THIGH + SHIN) * 0.998, LEG_STAND = (THIGH + SHIN) * 0.992;
/** 달릴 때 뗀 다리를 뻗는 길이. 디딜 자리로 다리를 내뻗어도 무릎이 조금 굽어 있어서, 딛는 순간에 무릎이 꺾이듯 튀지 않는다. */
const LEG_AIR = (THIGH + SHIN) * 0.972;
/** 발목에서 발볼 마디와 뒤꿈치 바닥까지의 거리와 각도. 떠 있는 발이 땅에 묻히지 않게 눕힐 때 쓴다. */
const BALL_FAR = Math.hypot(ANKLE - BALL_UP, BALL), BALL_AT = Math.atan2(ANKLE - BALL_UP, BALL), HEEL_FAR = Math.hypot(ANKLE, HEEL), HEEL_AT = Math.atan2(HEEL, ANKLE);
/** 발끝이 바깥으로 벌어진 각도, 옆으로 갈 때 아랫몸이 가는 쪽으로 도는 각도, 뒤꿈치를 가장 높이 든 각도와 앞꿈치를 든 각도 */
const TOE_OUT = 0.1, TWIST = 0.7, PUSH_OFF = 1, TOES_UP = 0.42;
/** 뿌리에서 두 발까지 이어지는 뼈. 가만히 선 자세의 발 자리를 잴 때 이 뼈들만 푼다. */
const LEG_CHAIN: BoneName[] = ['root', 'pelvis', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
/** 서 있을 때 발이 제자리에서 이만큼 벗어나면 옮겨 딛는다(m. 돌아간 각도는 0.18을 곱해 더한다) */
const NEAR = 0.075;
// 가다가 멈출 때 앞서 나가 있던 발: 내려오는 동안 떠 있는 높이의 PULL배까지만 몸 쪽으로 당겨 딛고,
// 제자리보다 KEEP까지(몸보다는 STAGGER까지) 나간 채로 서 있어도 된다. 디딘 발을 뒤로 끌어오는 길이 그만큼 짧아진다.
const PULL = 1, KEEP = 0.2, STAGGER = 0.12;
/** 서 있을 때 엉덩이 관절이 발목보다 높은 만큼 */
const HIP_UP = THIGH + SHIN;
/** 두 발로 땅을 딛고 하는 몸짓. 이때만 걸음을 다리에 입힌다. */
const WALKS = new Set(['move', 'block', 'aim', 'reload', 'swing', 'skill', 'throw', 'drink', 'work', 'ride']);
/** 서 있을 때에도 발을 땅에 박아 두는 몸짓. 몸을 돌리면 발을 옮겨 딛는다. 나머지는 정해 둔 자세의 다리를 그대로 쓴다. */
const STANDS = new Set(['move', 'block', 'aim', 'reload', 'drink', 'ride']);
const wrap1 = (a: number) => a - Math.floor(a);
/** 각도를 -π~π로 */
const near = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const e3 = new THREE.Euler(0, 0, 0, 'YZX');
/** 발을 굴릴 때 발목이 디딘 자리에서 앞으로, 위로 옮겨 가는 거리. 뒤꿈치를 들면 발볼을, 앞꿈치를 들면 뒤꿈치를 축으로 돈다. */
let rollAhead = 0, rollUp = ANKLE;
function roll(pitch: number): void {
  const s = Math.sin(Math.abs(pitch)), c = Math.cos(pitch);
  if (pitch >= 0) { rollAhead = BALL * (1 - c) + (ANKLE - BALL_UP) * s; rollUp = BALL_UP + (ANKLE - BALL_UP) * c + BALL * s; }
  else { rollAhead = HEEL * (c - 1) - ANKLE * s; rollUp = ANKLE * c + HEEL * s; }
}
/** 땅이 발끝 쪽으로 오르는 기울기를 돌려주고, 왼쪽으로 오르는 기울기는 bankAt에 둔다. */
let bankAt = 0;
function slopeAt(ground: (x: number, z: number) => number, x: number, z: number, yaw: number): number {
  const s = Math.sin(yaw), c = Math.cos(yaw);
  bankAt = clamp(Math.atan2(ground(x + c * 0.07, z - s * 0.07) - ground(x - c * 0.07, z + s * 0.07), 0.14), -0.6, 0.6);
  return clamp(Math.atan2(ground(x + s * 0.14, z + c * 0.14) - ground(x - s * 0.06, z - c * 0.06), 0.2), -0.6, 0.6);
}
/** 디딘 자리에서 발목이 놓일 자리를 spotX, spotY, spotZ에 둔다. ahead와 up은 땅을 따라 앞으로, 땅에서 위로 떨어진 거리다. 땅이 기울었으면 그 기울기만큼 눕혀서 둔다. */
let spotX = 0, spotY = 0, spotZ = 0;
function place(x: number, y: number, z: number, yaw: number, slope: number, bank: number, ahead: number, up: number, size: number): void {
  const sy = Math.sin(yaw), cy = Math.cos(yaw), fw = ahead * Math.cos(slope) - up * Math.sin(slope), h = ahead * Math.sin(slope) + up * Math.cos(slope), side = -h * Math.sin(bank);
  spotX = x + (sy * fw + cy * side) * size; spotZ = z + (cy * fw - sy * side) * size; spotY = y + h * Math.cos(bank) * size;
}
/** 디딘 발의 기울기. 엉덩이보다 뒤에 남은 발은 뒤꿈치가 들리고(+), 앞에 내디딘 발은 앞꿈치가 들린다(-). behind는 발이 엉덩이보다 뒤에 있는 거리다. toes는 앞꿈치를 드는 정도다(걸을 때 1, 서면 발바닥을 다 붙인다). */
const footPitch = (behind: number, run: number, toes = 1) => PUSH_OFF * clamp((behind - 0.14) / 0.36, 0, 1) ** 1.3 - TOES_UP * toes * (1 - 0.6 * run) * clamp((-behind - 0.16) / 0.2, 0, 1);
/** 허벅지가 앞뒤로 기운 각도. 앞으로 들리면 -다. */
const thighPitch = (q: THREE.Quaternion) => Math.atan2(2 * (q.y * q.z + q.w * q.x), 1 - 2 * (q.x * q.x + q.z * q.z));

/** 한쪽 발. 자리는 모두 세계 좌표다. */
class Foot {
  /** 디딘 자리(발바닥을 다 붙였을 때 발목 바로 아래의 땅)와 발끝이 향한 쪽, 땅이 앞으로와 왼쪽으로 오르는 기울기 */
  x = 0; y = 0; z = 0; yaw = 0; slope = 0; bank = 0;
  /** 떠 있는가, 내딛는 진행 0~1과 그 빠르기(1/초), 드는 높이, 박자에 맞춰 내딛는 중인가, 지난번에 이 발의 박자가 있던 곳, 가다가 멈출 때 떠 있던 발인가 */
  air = false; s = 0; rate = 4; lift = 0; due = false; ph = 0; halt = false;
  /** 뗄 때의 발 기울기와 정강이에 견준 발의 각도, 내디딘 길의 어디까지 왔는가(0~1) */
  pitch0 = 0; rel0 = 0; e = 0;
  /** 디딜 자리와 그곳의 땅 높이와 기울기, 디딜 때까지 남은 초 */
  tx = 0; tz = 0; tyaw = 0; ty = 0; tsl = 0; tbk = 0; wait = 0;
  /** 정해 둔 자세가 발을 둔 자리(서 있을 때 돌아갈 곳)와 엉덩이 관절의 자리, 제자리에서 벗어난 정도 */
  hx = 0; hz = 0; hyaw = 0; jx = 0; jy = 0; jz = 0; off = 0;
  /** 가다가 멈출 때 제자리보다 가던 쪽으로 나가서 디딜 길이와 그렇게 나간 채로 서 있어도 되는 길이(몸 크기로 나눈 값), 그래서 지금 돌아가 설 자리 */
  land = 0; keep = 0; ex = 0; ez = 0;
  /** 이번 프레임에 발목이 갈 자리와 그 아래 땅의 높이, 발의 방향, 땅의 기울기 */
  ax = 0; ay = 0; az = 0; gy = 0; dir = 0; sl = 0; bk = 0;
  /** 땅에 댄 발의 기울기(+면 뒤꿈치가 들린다), 지난번에 실제로 놓인 기울기와 정강이가 뒤로 누운 각도 */
  pitch = 0; tilt = 0; lean = 0;
}

export class Motion {
  /** 개발 중에 자세를 손으로 맞춰 보는 값 */
  static poses: Record<string, PoseDef> = K;
  static debug: { pose?: PoseDef; drive?: Partial<Drive> } | null = null;
  private shown = new Pose();
  private from = new Pose();
  private target = new Pose();
  private mode = '';
  private mix = 1;
  private fade = 0.16;
  /** 걸음 한 바퀴의 어디인가(0~1. 0에서 왼발이, 0.5에서 오른발이 딛는다), 1초의 걸음 바퀴 수, 발이 땅에 붙어 있는 비율, 그동안 몸이 가는 길이(m) */
  private phase = 0;
  private beat = 1;
  private duty = 0.62;
  private span = 0;
  /** 몸의 크기로 나눈 빠르기(m/s)와 가는 쪽(몸 기준 앞, 왼쪽), 돌아간 아랫몸에서 본 가는 쪽 */
  private speed = 0;
  private dirF = 1;
  private dirS = 0;
  private legF = 1;
  private legS = 0;
  /** 보이는 몸이 옮겨 가는 빠르기(세계 기준 m/s)와 지난번 자리 */
  private vx = 0;
  private vz = 0;
  private px = 0;
  private pz = 0;
  private tracked = false;
  /** 사람이 실제로 가는 빠르기(세계 기준 m/s), 보이는 몸이 참 자리에 못 미친 거리, 조금 뒤에 몸이 가 있을 거리를 셈해 두는 곳 */
  private wx = 0;
  private wz = 0;
  private rx = 0;
  private rz = 0;
  private mx = 0;
  private mz = 0;
  private lag = 1 / FOLLOW;
  /** 가는 쪽으로 땅이 오르는 기울기(높이/거리) */
  private rise = 0;
  /** 서 있다가 걷기 시작한 뒤로 흐른 초, 가만히 선 자세를 헤아리는 중인가 */
  private fresh = 9;
  private quiet = false;
  /** 걷는 중인가, 걸음을 입힐 수 있는 몸짓인가, 걷는 정도 0~1, 다리를 걸음에 맡긴 정도 0~1 */
  private going = false;
  private can = false;
  private go = 0;
  private walk = 0;
  /** 발의 자리를 잡아 두었는가, 걷지도 서지도 않는 몸짓에서 발을 옮겨 딛느라 보낸 초 */
  private placed = false;
  private linger = 0;
  /** 방금 멈췄는가, 멈출 때 가던 쪽(몸 기준 앞과 옆) */
  private halted = false;
  private haltF = 0;
  private haltS = 0;
  /** 옆으로 갈 때 아랫몸이 돈 각도, 걸음 때문에 골반이 내려간 높이, 지난번 몸의 자리 */
  private twist = 0;
  private drop = 0;
  private hx = 0;
  private hz = 0;
  private wind = 0;
  private feet = [new Foot(), new Foot()];
  private clock = 0;
  private effort = 0;
  private seed: number;
  private blinkAt = 1;
  private blink = 0;
  private gaze: [number, number] = [0, 0];
  private gazeAt = 0;
  private cape = [new Spring(), new Spring()];
  private tail = [new Spring(), new Spring()];
  private hang = new Spring();
  /** 무기 끝이 갈 자리, 손이 앞서 나가는 쪽, 날이 향할 쪽 (모두 서 있는 사람 기준) */
  private tip = new THREE.Vector3();
  private lead = new THREE.Vector3(0, 0, 1);
  private edge = new THREE.Vector3(0, -1, 0);
  private aimed = false;
  /** 찌를 때 자루가 손 안에서 앞으로 미끄러진 정도 0~1. hero.ts가 무기를 그만큼 옮겨 그린다. */
  slide = 0;
  private tilt = [0, 0, 0];
  /** 왼손이 탄창 자리로 간 정도와 허리춤으로 내려간 정도 0~1 */
  private reachIn = 0;
  private well = WELL;
  reachDown = 0;
  /** 재는 몸짓이 따로 정한 것: 총을 기울일 각도, 왼손이 총의 축에서 아래로와 왼쪽으로 벗어난 거리(m) */
  private cant: number[] | null = null;
  private under: number | null = null;
  private out = 0;
  /** 겨누는 몸짓이 따로 정한 것: 왼손이 받칠 자리(손아귀에서 앞으로, m)와 축에서 아래로 내려 쥐는 거리 */
  private hold: number | null = null;
  private below = 0;
  /** 받침다리를 세운 정도. 꿇어앉는 다리를 고를 때 쓴다. */
  private propped = 0;
  private canted = [0, 0, 0];
  /** 탈것의 손잡이를 잡은 두 손(왼손, 오른손): 잡은 자리(서 있는 사람 기준)와 붙든 정도 */
  private grips = [{ spot: new THREE.Vector3(), w: 0 }, { spot: new THREE.Vector3(), w: 0 }];
  /** 왼손이 가 있는 자리(오른손 손아귀 기준). hero.ts가 왼손에 든 것을 여기에 그린다. */
  palm = new THREE.Vector3();
  /** 돌팔매가 머리 위에서 돌아간 각도. 0이면 앞이고, 위에서 보아 시계 반대로 돈다. hero.ts가 끈을 이 쪽으로 그린다. */
  whirl = 0;

  constructor(id: number) { this.seed = id * 7.13; this.clock = id; }
  private random(): number { this.seed = (this.seed * 9301 + 49297) % 233280; return this.seed / 233280; }

  update(rig: Rig, drive: Drive): void {
    const d = Motion.debug?.drive ? { ...drive, ...Motion.debug.drive } : drive, T = this.target, kind = d.mode.split(':')[0];
    this.clock += d.dt; this.propped = d.prop ?? 0;
    this.stride(rig, d, kind);
    this.stance(rig, d, kind);
    T.v.fill(0);
    this.effort = 0; this.cant = this.under = this.hold = null; this.out = this.below = 0;
    this.base(T, d);
    this.act(T, d, kind);
    if (d.low) this.crouch(T, d.low, kind === 'aim');
    if (d.kick) this.jolt(T, d.kick);
    if (d.hurt > 0) T.add('chest', -0.16 * d.hurt, 0.1 * d.hurt).add('head', -0.2 * d.hurt, 0, 0.12 * d.hurt);
    if (Motion.debug?.pose) T.to(Motion.debug.pose);
    if (d.mode !== this.mode) {
      const first = this.mode === '';
      this.from.v.set(this.shown.v); this.mode = d.mode; this.mix = first ? 1 : 0;
      for (const i of [YAW, PITCH]) this.from.v[i] -= Math.round(this.from.v[i] / TAU) * TAU; // 한 바퀴 돈 뒤에는 거꾸로 풀지 않는다
      this.fade = kind === 'swing' || kind === 'skill' ? 0.07 : kind === 'stagger' || kind === 'dodge' ? 0.06 : kind === 'down' ? 0.3 : 0.18;
    }
    this.mix = Math.min(1, this.mix + d.dt / this.fade);
    const k = this.mix * this.mix * (3 - 2 * this.mix), s = this.shown.v, f = this.from.v;
    for (let i = 0; i < SIZE; i++) s[i] = f[i] + (T.v[i] - f[i]) * k;
    // 뼈에 옮긴다
    for (let i = 1; i < BONE_COUNT; i++) rig.list[i].rotation.set(s[i * 3], s[i * 3 + 1], s[i * 3 + 2]);
    rig.root.position.set(s[X], s[Y], s[Z]);
    rig.root.rotation.set(s[PITCH], s[YAW], s[ROLL]);
    rig.by.pelvis.position.y = REST.pelvis.y + (d.seat > 0 || kind === 'down' || kind === 'dodge' ? 0 : this.ground(s));
    this.sway(rig, d, kind);
    this.face(rig, d, kind);
    rig.root.parent?.updateMatrixWorld(true);
    this.legs(rig, d, kind, s);
    // 옷자락은 내디딘 다리에 밀려 앞뒤로 벌어진다. 다리가 실제로 놓인 각도를 읽는다.
    const tl = thighPitch(rig.by.thighL.quaternion), tr = thighPitch(rig.by.thighR.quaternion);
    rig.by.skirtF.rotation.set(Math.min(0, tl, tr) * 0.8, 0, 0); rig.by.skirtB.rotation.set(Math.max(0, tl, tr) * 0.72 + this.wind * 0.15, 0, 0);
    const fill = kind === 'reload', tilt = this.cant ?? (d.way === 'ball' ? TILT_BALL : TILT), ease14 = Math.min(1, d.dt * 14);
    this.tilt.forEach((x, i) => { this.tilt[i] += ((fill || this.cant ? tilt[i] : 0) - x) * ease14; });
    if (!fill) this.reachDown = this.reachIn = 0;
    if (d.style === 'sling' && kind === 'aim') this.whirl = (this.whirl + d.dt * (6 + 10 * d.draw)) % TAU;
    if (s[AIM] > 0.01) this.aim(rig, d, s[AIM]);
    this.slide = s[SLIDE];
    if (s[REACH] > 0.01 && this.aimed && d.tool > 0) this.reach(rig, d, s[REACH], d.tool + s[SLIDE] * d.slip);
    // 한 손으로 쏘는 권총도 총알을 넣을 때는 왼손이 총으로 온다
    const support = this.hold ?? d.support ?? (fill && d.style === 'pistol' ? 0.05 : null);
    if (s[HOLD] > 0.01 && support !== null) {
      const under = this.under ?? (fill && d.way === 'ball' ? 0 : this.reachIn * 0.12 + this.reachDown * FETCH) + this.below * (1 - this.reachIn);
      this.palm.set(this.out, -under, lerp(support, this.well, this.reachIn));
      this.grasp(rig, this.palm, s[HOLD]);
    }
    // 탈것의 손잡이, 고삐, 줄, 노를 잡은 손. 탈것에서 내리거나 무기를 들면 천천히 놓는다.
    const r = kind === 'ride' ? d.aboard : null;
    for (let i = 0; i < 2; i++) {
      const spot = r?.hands[i], g = this.grips[i];
      if (spot) g.spot.set(spot[0], spot[1], spot[2]);
      g.w += ((spot ? r!.grip : 0) - g.w) * Math.min(1, d.dt * 10);
      if (g.w > 0.01) this.take(rig, i === 1, g.spot, g.w);
    }
  }

  /** 서기, 걷기, 달리기. 빠르기에 따라 저절로 넘어간다. */
  private base(P: Pose, d: Drive): void {
    const v = Math.hypot(d.fwd, d.side), move = ease(v, 0.2, 1.4), run = ease(v, 2.8, 5.2), sprint = ease(v, 6.4, 8), t = this.clock;
    const dirF = v > 0.05 ? d.fwd / v : 1, still = 1 - move;
    // 다리는 legs가 땅에 맞춰 푼다. 여기서는 같은 박자로 몸통과 팔을 움직인다.
    const g = this.phase * TAU, lean = (lerp(0.04, 0.17, run) + 0.13 * sprint) * move * dirF + d.load * 0.1;
    P.to(K.IDLE, still);
    P.v[at('gripR')] = P.v[at('gripL')] = GRIP;
    if (d.held) P.to(K.FIST, 1);
    // 숨쉬기와 무게 옮기기, 가끔 둘러보기
    const breath = Math.sin(t * 1.7), shift = this.quiet || d.posed ? 0 : Math.sin(t * 0.47), look = d.posed ? 0 : Math.sin(t * 0.23 + 1) * Math.sin(t * 0.37);
    P.add('chest', -0.018 * breath).add('shoulderL', 0, 0, 0.02 * breath).add('shoulderR', 0, 0, -0.02 * breath).add('upperArmL', 0, 0, 0.012 * breath).add('upperArmR', 0, 0, -0.012 * breath);
    P.add('pelvis', 0, 0, 0.022 * shift * still).add('spine', 0, 0, -0.02 * shift * still).add('head', 0.03 * shift * still, 0.3 * look * still * (1 - d.ready), 0);
    // 몸통: 골반은 내딛는 다리를 따라 돌고 가슴은 반대로 돈다. 디딘 다리 쪽으로 무게가 실리고 뗀 다리 쪽 골반이 조금 내려간다.
    const c = Math.cos(g) * move * this.legF, sn = Math.sin(g) * move, bank = clamp(-d.turn * 0.05 * (0.4 + run), -0.22, 0.22), tw = this.quiet ? 0 : this.twist;
    P.add('pelvis', lean * 0.35, -0.13 * c + tw, 0.05 * sn).add('spine', lean * 0.4, 0.11 * c - tw * 0.5, -0.04 * sn).add('chest', lean * 0.25, 0.13 * c - tw * 0.5, -0.03 * sn);
    P.add('neck', -lean * 0.35, -0.06 * c).add('head', -lean * 0.3, -0.05 * c);
    P.v[ROLL] += bank * move; P.v[X] += 0.02 * sn * (1 - 0.6 * run);
    // 팔: 다리와 엇갈려 흔든다. 든 것이 있으면 덜 흔든다.
    const S = (lerp(0.32, 0.7, run) + 0.2 * sprint) * move * dirF, bend = lerp(0.3, 1.4, run) * move;
    for (const q of [1, -1]) {
      const s: Side = q > 0 ? 'L' : 'R', calm = q < 0 && d.held ? 0.45 : 1, a = q * S * Math.cos(g) * calm;
      P.add(`upperArm${s}`, a + 0.08 * run * move, -q * 0.22 * run * move, q * 0.07 * run * move).add(`foreArm${s}`, -bend - 0.3 * run * Math.max(0, -a));
    }
    if (d.load > 0) P.add('spine', 0.04 * d.load).add('upperArmL', -0.25 * d.load, 0, 0).add('foreArmL', -0.9 * d.load).add('upperArmR', -0.25 * d.load * (d.held ? 0 : 1)).add('foreArmR', -0.9 * d.load * (d.held ? 0 : 1));
    // 무기를 들고 살필 때
    if (d.ready > 0) {
      const long = d.weapon !== 'blade', bow = d.weapon === 'bow', heavy = d.weapon === 'cleaver' || d.weapon === 'maul', sling = d.style === 'sling';
      // 창은 두 손으로 붙들고 달리므로 팔을 덜 젓는다. 그래야 몸이 낮아지는 걸음에도 자루 끝이 땅에 닿지 않는다.
      P.to(sling ? K.GUARD_SLING : bow ? K.GUARD_BOW : heavy ? K.GUARD_HEAVY : long ? K.GUARD_LONG : K.GUARD_SHIELD, d.ready * (1 - (d.weapon === 'spear' ? 0.25 : 0.6) * run * move)).to(K.BRACE, d.ready * still * 0.7);
      if (long && !bow && d.support !== null) P.v[HOLD] = d.ready;
    }
  }

  /**
   * 가만히 섰을 때의 자세에서 두 발이 놓일 자리를 잰다. 서 있을 때 발이 돌아갈 곳이고, 멈추는 걸음이 디딜 곳이다.
   * 보이는 자세는 걸음에 맞춰 골반이 기울고 돌며, 멈춘 뒤에도 그 기운이 한동안 남는다. 거기서 재면 멈춘 뒤에 설 자리가 조금씩 달라져서 발을 다시 옮겨 딛게 된다.
   */
  private stance(rig: Rig, d: Drive, kind: string): void {
    const holder = rig.root.parent, P = this.target, v = P.v, by = rig.by;
    if (!holder || (!this.can && this.walk <= 0)) return;
    const fwd = d.fwd, side = d.side;
    d.fwd = d.side = 0; this.quiet = true;
    v.fill(0);
    this.base(P, d);
    this.act(P, d, kind);
    if (d.low) this.crouch(P, d.low, kind === 'aim');
    if (Motion.debug?.pose) P.to(Motion.debug.pose);
    d.fwd = fwd; d.side = side; this.quiet = false;
    rig.root.position.set(v[X], v[Y], v[Z]);
    rig.root.rotation.set(v[PITCH], v[YAW], v[ROLL]);
    by.pelvis.position.y = REST.pelvis.y + (d.seat > 0 || kind === 'down' || kind === 'dodge' ? 0 : this.ground(v));
    holder.updateWorldMatrix(true, false);
    for (const name of LEG_CHAIN) {
      const b = by[name], i = at(name);
      if (name !== 'root') b.rotation.set(v[i], v[i + 1], v[i + 2]);
      b.updateMatrix(); b.matrixWorld.multiplyMatrices(b.parent!.matrixWorld, b.matrix);
    }
    for (let i = 0; i < 2; i++) { const f = this.feet[i], e = (i ? by.footR : by.footL).matrixWorld.elements; f.hx = e[12]; f.hz = e[14]; f.hyaw = Math.atan2(e[8], e[10]); }
  }

  /** 걸음의 박자를 센다. 빠르기에서 걸음 수와, 발이 땅에 붙어 있는 비율을 정한다. */
  private stride(rig: Rig, d: Drive, kind: string): void {
    const holder = rig.root.parent, was = this.going, dt = Math.min(d.dt, 0.1);
    const ok = !!holder && !!d.ground && WALKS.has(kind) && d.seat <= 0;
    if (!holder) { this.can = this.going = false; return; }
    const size = holder.scale.x, hx = holder.position.x, hz = holder.position.z, yaw = holder.rotation.y, sin = Math.sin(yaw), cos = Math.cos(yaw);
    // 보이는 몸이 옮겨 간 거리에서 잰 빠르기
    if (!this.tracked || Math.hypot(hx - this.px, hz - this.pz) > 3) { this.vx = this.vz = 0; this.tracked = true; }
    else if (d.dt > 1e-4) { const k = 1 - Math.exp(-d.dt * 30); this.vx += ((hx - this.px) / d.dt - this.vx) * k; this.vz += ((hz - this.pz) / d.dt - this.vz) * k; }
    this.px = hx; this.pz = hz;
    // 걸음은 사람이 실제로 가는 빠르기를 따른다. 보이는 몸은 그 빠르기를 늦게 따라가므로, 이렇게 해야 떠나는 첫걸음부터 제 걸음이 나오고 멈추는 바로 그때 멈추는 걸음을 딛는다.
    // 한결같이 갈 때 보이는 몸이 처져 있는 거리는 빠르기에 lag를 곱한 값이다(프레임마다 따라붙으므로 프레임의 길이에 따라 조금 다르다).
    this.lag = d.dt > 1e-5 ? d.dt / Math.expm1(FOLLOW * d.dt) : 1 / FOLLOW;
    if (d.goX !== undefined && d.goZ !== undefined) { this.wx = d.goX; this.wz = d.goZ; this.rx = d.restX ?? 0; this.rz = d.restZ ?? 0; }
    else { this.wx = this.vx; this.wz = this.vz; this.rx = this.vx * this.lag; this.rz = this.vz * this.lag; }
    const fwd = (this.wx * sin + this.wz * cos) / size, side = (this.wx * cos - this.wz * sin) / size, now = Math.hypot(fwd, side);
    this.going = ok && now > (was ? 0.22 : 0.4);
    // 무릎을 꿇고 앉은 자세는 정해 둔 다리를 그대로 쓴다. 걸음을 떼면 바로 다리를 걸음에 맡겨서, 앉은 채로 밀려가지 않고 일어서며 걷는다.
    this.can = ok && (this.going || (d.low ?? 0) < 0.3);
    this.speed += (now - this.speed) * (1 - Math.exp(-dt * 20));
    const v = this.speed;
    if (now > 0.08) { this.dirF = fwd / now; this.dirS = side / now; }
    // 가는 쪽으로 땅이 오르는 기울기(오르막이 +). 비탈에서는 발을 디디고 떼는 자리를 오르는 쪽으로 옮긴다.
    let rise = 0;
    if (ok && now > 0.08) { const g = d.ground!, ux = (this.wx / (now * size)) * 0.3, uz = (this.wz / (now * size)) * 0.3; rise = clamp((g(hx + ux, hz + uz) - g(hx - ux, hz - uz)) / 0.6, -0.7, 0.7); }
    this.rise += (rise - this.rise) * (1 - Math.exp(-dt * 8));
    // 옆으로 갈 때는 아랫몸이 가는 쪽으로 돈다. 그래야 다리가 엇갈려 지나가며 앞으로 걷듯이 디딘다. 곧장 뒤로 갈 때는 돌지 않는다.
    this.twist += ((this.going ? TWIST * this.dirS * Math.min(1, 1 + this.dirF) * ease(v, 0.3, 1.2) : 0) - this.twist) * (1 - Math.exp(-dt * 9));
    const ct = Math.cos(this.twist), st = Math.sin(this.twist), F = (this.legF = this.dirF * ct + this.dirS * st), S = (this.legS = this.dirS * ct - this.dirF * st), run = ease(v, 2.6, 5);
    // 발이 땅에 붙어 있는 동안 몸이 갈 수 있는 길이: 앞으로는 길고 옆과 뒤로는 짧다. 옆과 뒤로는 걸음이 조금 더 잦다.
    const far = Math.hypot(F * (F > 0 ? lerp(0.78, 0.75, run) : 0.56), S * 0.46) * (1 - 0.08 * d.load);
    this.beat = cadence(v) * (1 + 0.2 * (1 - Math.max(0, F) ** 2)) * (1 + 0.6 * Math.abs(this.rise)); // 비탈에서는 걸음이 짧고 잦다
    this.span = Math.min((0.62 * v) / this.beat, far);
    // 서 있다가 떠날 때는 남은 발이 땅을 밀고 있다가, 먼저 나간 발이 디딜 즈음에 뗀다
    this.fresh += dt;
    this.duty = Math.max(clamp((this.span * this.beat) / Math.max(v, 1e-3), 0.14, 0.62), 0.54 * (1 - ease(this.fresh, 0.1, 0.25)));
    this.go += ((this.going ? 1 : 0) - this.go) * (1 - Math.exp(-dt * 12));
    if (was && !this.going) { this.halted = true; for (const f of this.feet) { f.halt = f.air; if (f.air) f.rate = 0; } } // 멈출 때 떠 있던 발은 디딜 자리와 내려 디딜 빠르기를 새로 잡는다(legs)
    if (!this.going) return;
    if (!was) this.begin(holder);
    this.phase = wrap1(this.phase + this.beat * dt);
  }

  /** 걷기 시작할 때 먼저 뗄 발을 고른다. 가는 쪽에서 뒤에 처진 발이 먼저 나가고, 옆으로 갈 때는 가는 쪽 발이 먼저 나간다. */
  private begin(holder: THREE.Object3D): void {
    const L = this.feet[0], R = this.feet[1], D = this.duty;
    L.keep = R.keep = L.land = R.land = 0;
    if (this.placed && L.air !== R.air) { this.phase = wrap1(D + (L.air ? L.s : R.s) * (1 - D) - (L.air ? 0 : 0.5)); return; }
    const yaw = holder.rotation.y, sin = Math.sin(yaw), cos = Math.cos(yaw), tx = this.dirF * sin + this.dirS * cos, tz = this.dirF * cos - this.dirS * sin;
    const lead = this.placed ? ((L.x - R.x) * tx + (L.z - R.z) * tz) / holder.scale.x - 0.5 * this.dirS : 0;
    // 먼저 나가는 발은 곧바로 떼어 짧게 내딛고(걸음 한 바퀴의 0.2), 남는 발은 그동안 땅을 민다
    this.fresh = 0;
    this.phase = wrap1(0.3 - (lead <= 0 ? 0.5 : 0));
  }

  /** 발을 뗀다. lift는 드는 높이, rate는 내딛는 빠르기(1/초)다. */
  private raise(f: Foot, lift: number, rate: number): void {
    f.air = true; f.s = f.e = 0; f.rate = rate; f.lift = lift; f.due = f.halt = false;
    f.pitch0 = f.pitch; f.rel0 = f.tilt - f.lean;
  }

  /** 발이 디딘 자리의 땅 높이와 기울기를 잰다. */
  private rest(f: Foot, ground: (x: number, z: number) => number): void {
    f.y = ground(f.x, f.z); f.slope = slopeAt(ground, f.x, f.z, f.yaw); f.bank = bankAt;
  }

  /** t초 뒤에 보이는 몸이 지금보다 가 있을 거리를 mx, mz에 둔다. 보이는 몸은 참 자리를 FOLLOW의 빠르기로 따라간다. */
  private ahead(t: number): void {
    const k = 1 - Math.exp(-FOLLOW * Math.max(t, -0.05));
    this.mx = this.wx * t + (this.rx - this.wx * this.lag) * k; this.mz = this.wz * t + (this.rz - this.wz * this.lag) * k;
  }

  /**
   * 다리를 땅에 맞춰 푼다. 디딘 발은 세계의 제자리에 두고, 뗀 발은 다음에 디딜 자리까지 옮긴다.
   * 걸을 때는 박자가 발을 떼고 딛는 때를 정하고, 서 있을 때는 제자리에서 벗어난 발을 하나씩 옮겨 딛는다(멈출 때의 마무리 걸음, 제자리에서 돌 때의 걸음).
   */
  private legs(rig: Rig, d: Drive, kind: string, s: Float32Array): void {
    const holder = rig.root.parent, ground = d.ground, by = rig.by, feet = this.feet, dt = Math.min(d.dt, 0.1);
    const can = this.can && Math.abs(near(s[YAW])) < 0.9, halted = this.halted; // 온몸으로 도는 몸짓은 정해 둔 다리를 쓴다
    this.halted = false;
    if (!holder || !ground || (!can && this.walk <= 0)) { this.walk = 0; this.placed = false; return; }
    const size = holder.scale.x, hx = holder.position.x, hz = holder.position.z, yaw = holder.rotation.y, sin = Math.sin(yaw), cos = Math.cos(yaw);
    // 엉덩이 관절의 자리. 서 있을 때 발이 돌아갈 자리(hx, hz)는 stance가 재 두었다.
    let lost = !this.placed;
    for (let i = 0; i < 2; i++) {
      const f = feet[i], j = (i ? by.thighR : by.thighL).matrixWorld.elements;
      f.jx = j[12]; f.jy = j[13]; f.jz = j[14];
      if (Math.hypot(f.x - f.jx, f.z - f.jz) > 1.7 * size) lost = true;
    }
    if (lost) { // 처음이거나 멀리 옮겨졌으면 지금 발이 있는 자리에서 다시 시작한다
      for (let i = 0; i < 2; i++) { const f = feet[i]; f.x = f.hx; f.z = f.hz; f.yaw = f.hyaw; f.air = f.due = f.halt = false; f.s = f.keep = f.land = 0; f.pitch = f.tilt = f.lean = 0; this.rest(f, ground); }
      this.placed = true; this.drop = 0; this.hx = hx; this.hz = hz;
    }
    if (d.posed) for (const f of feet) { f.x = f.hx; f.z = f.hz; f.yaw = f.hyaw; f.air = f.due = f.halt = false; f.s = f.keep = f.land = 0; this.rest(f, ground); } // 세워 둔 몸의 발은 늘 제자리에 붙어 있다
    // 서 있을 때 발이 돌아갈 자리는 몸이 멈춰 설 곳에서 잰다. 멈출 때 보이는 몸은 조금 더 가서 서므로, 발도 거기에 맞춰 딛는다.
    this.ahead(0.3);
    const ox = this.going ? 0 : this.mx, oz = this.going ? 0 : this.mz;
    // 달리다 멈추면 몸은 바로 서는데 앞서 나간 발은 멀리 나가 있어서, 디딘 뒤에 제자리까지 뒤로 끌어와야 한다. 그 길을 줄인다:
    // 떠 있던 발은 내려오는 동안 높이만큼만 몸 쪽으로 당겨 딛고(land), 가던 쪽으로 조금 나간 채로 서 있어도 되게 한다(keep).
    if (halted) {
      this.haltF = this.dirF; this.haltS = this.dirS;
      const ux = this.dirF * sin + this.dirS * cos, uz = this.dirF * cos - this.dirS * sin;
      for (const f of feet) {
        const past = ((f.x - f.hx - ox) * ux + (f.z - f.hz - oz) * uz) / size, stood = ((f.hx - hx) * ux + (f.hz - hz) * uz) / size;
        f.land = Math.max(0, past - (f.air ? PULL * f.lift * Math.sin(Math.PI * f.s ** 0.75) : 0));
        f.keep = Math.min(f.land, clamp(STAGGER - stood, 0, KEEP));
      }
    }
    const gx = size * (this.haltF * sin + this.haltS * cos), gz = size * (this.haltF * cos - this.haltS * sin);
    let worst = 0, most = 0;
    for (let i = 0; i < 2; i++) {
      const f = feet[i];
      if (kind !== 'move') f.keep = 0; // 겨누거나 막는 자세는 정해 둔 자리에 그대로 선다
      f.ex = f.hx + ox + f.keep * gx; f.ez = f.hz + oz + f.keep * gz;
      f.off = Math.hypot(f.ex - f.x, f.ez - f.z) / size + 0.18 * Math.abs(near(f.hyaw - f.yaw));
      if (!f.air && f.off > most) { most = f.off; worst = i; }
    }
    const stand = STANDS.has(kind), active = can && (this.going || feet[0].air || feet[1].air || stand || (most > NEAR && this.linger < 0.8));
    this.linger = this.going || stand ? 0 : this.linger + dt;
    this.walk = active ? Math.min(1, this.walk + dt / 0.1) : this.walk - dt / 0.14;
    if (this.walk <= 0) { this.walk = 0; this.placed = false; return; }
    const v = this.speed, run = ease(v, 2.6, 5), D = this.duty, F = this.legF, S = this.legS, front = F >= 0 ? lerp(0.38, 0.36, run) : 0.42;
    // 가는 쪽(세계 기준)과, 디딜 때 발이 몸보다 앞서는 정도. 옆으로 갈 때는 가는 쪽 발이 더 멀리 나가 딛는다.
    // 비탈에서는 다리가 닿는 땅이 오르는 쪽으로 치우친다. 오르막에서는 더 앞에 디디고 일찍 떼며, 내리막에서는 몸 가까이에 디딘다.
    const uphill = (0.7 * this.rise) / (1 + this.rise * this.rise) / Math.max(this.span, 0.25);
    const tx = this.dirF * sin + this.dirS * cos, tz = this.dirF * cos - this.dirS * sin, leadL = clamp(lerp(front, 0.5 + 0.3 * Math.sign(S), S * S) + uphill, 0.15, 0.8), leadR = clamp(lerp(front, 0.5 - 0.3 * Math.sign(S), S * S) + uphill, 0.15, 0.8);
    // 걸을 때 발을 드는 높이와, 보이는 몸이 지금 가는 빠르기
    // 드는 높이는 사람이 실제로 가는 빠르기로도 정한다. 서 있다가 뛰어나가는 첫걸음부터 발이 땅을 스치지 않고 제 높이로 뜬다.
    const fast = Math.max(v, Math.hypot(this.wx, this.wz) / size), coast = (Math.hypot(this.rx, this.rz) * FOLLOW) / size;
    const high = (lerp(0.045, 0.13, ease(fast, 0.8, 3)) + 0.25 * ease(fast, 2.6, 5) + 0.07 * ease(fast, 6.4, 8)) * (1 - 0.25 * d.load);
    if (active) {
      // 디딘 발이 뗄 자리를 지나 처졌으면(갑자기 빨라졌을 때) 박자를 당겨 바로 뗀다
      if (this.going) for (let i = 0; i < 2; i++) {
        const f = feet[i], back = ((f.jx - f.x) * tx + (f.jz - f.z) * tz) / size;
        if (!f.air && wrap1(this.phase + i * 0.5) < D && (back > (1 - (i ? leadR : leadL)) * this.span + 0.04 || Math.hypot(f.x - f.jx, f.z - f.jz) > 0.62 * size)) this.phase = wrap1(D - i * 0.5);
      }
      for (let i = 0; i < 2; i++) {
        const f = feet[i], ph = wrap1(this.phase + i * 0.5), round = f.ph - ph > 0.5;
        f.ph = ph;
        if (!this.going) { // 멈출 때 떠 있던 발은 몸이 멈춰 설 자리에 서둘러 내려 딛는다
          f.due = false;
          if (f.air) {
            if (!f.halt) f.rate = Math.max(f.rate, lerp(3.4, 6.5, ease(coast, 0.5, 3)));
            f.s = Math.min(1, f.s + f.rate * dt);
            if (f.halt) f.lift += (Math.min(f.lift, 0.1) - f.lift) * (1 - Math.exp(-dt * 7)); // 달리며 높이 들었던 발은 낮춰서 내려 딛는다
          }
          continue;
        }
        if (!f.air && ph >= D) this.raise(f, this.fresh < 0.25 ? Math.min(high, 0.12) : high, 4); // 떠나는 첫걸음은 낮게 떼어서 발이 튀어 오르지 않게 한다
        if (!f.air) continue;
        // 떠 있는 동안 빨라지면 그만큼 더 높이 든다
        f.lift += Math.min((high - f.lift) * (1 - Math.exp(-dt * (high > f.lift ? 25 : 8))), 2.2 * dt);
        // 박자가 한 바퀴를 채우면 딛는다. 느려져서 발이 땅에 있어야 할 때가 되었으면 서둘러 내린다.
        if (f.due && round) f.s = 1;
        else if (ph >= D) { f.rate = (this.beat * (1 - f.s)) / Math.max(1 - ph, 1e-3); f.s = Math.min(0.999, f.s + f.rate * dt); f.due = true; }
        else { f.due = false; f.rate = Math.max(f.rate, 7); f.s = Math.min(1, f.s + f.rate * dt); }
      }
      // 서 있을 때는 제자리에서 가장 많이 벗어난 발부터 하나씩 옮겨 딛는다. 다른 발이 떠 있으면 기다리지만, 몸이 휙 돌았거나 다리가 닿지 않을 만큼 처졌으면 바로 뗀다.
      if (!this.going && most > NEAR) {
        const f = feet[worst];
        if (!feet[1 - worst].air || Math.abs(near(f.hyaw - f.yaw)) > 1 || Math.hypot(f.x - f.jx, f.z - f.jz) > 0.5 * size) { const far = Math.min(0.6, most); this.raise(f, 0.035 + 0.1 * far, 1 / clamp(0.14 + 0.22 * far, 0.16, 0.27)); }
      }
    } else for (let i = 0; i < 2; i++) { const f = feet[i]; f.x += hx - this.hx; f.z += hz - this.hz; } // 다른 몸짓으로 넘어가는 동안에는 발이 몸을 따라간다
    this.hx = hx; this.hz = hz;

    // 발목이 갈 자리
    const toes = this.going ? 1 : this.go, half = lerp(0.085, 0.05, run) + 0.09 * Math.abs(S), m0 = this.going ? lerp(0.15, 0.3, ease(v, 1.4, 2.8)) : 0, m1 = this.going ? 0.4 * ease(v, 1.4, 3) * Math.max(0, F) ** 2 : 0;
    const long = size * Math.max(this.going ? (1.5 * v) / this.beat : 0, 1.8); // 뗀 발이 한 번에 갈 수 있는 가장 긴 길(m)
    for (let i = 0; i < 2; i++) {
      const f = feet[i], q = i ? -1 : 1;
      if (f.air) {
        const px = f.tx, pz = f.tz; // 앞 프레임에 디디려던 자리
        if (this.going) { // 디딜 때 몸이 가 있을 자리에서, 가는 쪽으로 내디딘 곳
          // 디딜 때까지 남은 시간. 박자가 한 바퀴를 채운 때는 프레임 사이에 있으므로, 디디는 프레임에서는 조금 전에 디딘 것으로 쳐서(-) 자리가 튀지 않게 한다.
          const ph = wrap1(this.phase + i * 0.5), left = ph >= D ? (1 - ph) / this.beat : f.due ? -ph / this.beat : (1 - f.s) / Math.max(f.rate, 1), fy = yaw + this.twist + clamp(d.turn * left, -0.5, 0.5), fs = Math.sin(fy), fc = Math.cos(fy);
          const out = this.span * (i ? leadR : leadL), lx = q * half + out * S, lz = out * F; // 돌아간 아랫몸을 기준으로 놓는다. 옆으로 갈 때는 두 발을 더 벌려서 엇갈리는 다리가 서로 스치지 않게 한다.
          this.ahead(left);
          f.tx = hx + this.mx + size * (lx * fc + lz * fs); f.tz = hz + this.mz + size * (lz * fc - lx * fs); f.tyaw = fy + q * TOE_OUT; f.wait = Math.max(0, left);
          // 디딜 때가 다 되어 방향이 뒤집히면 발이 새 자리까지 갈 틈이 없다. 디딜 자리는 발이 갓 떴을 때는 마음대로 옮기지만, 다 가서는 가던 길 위에서만(더 짧게 딛는 쪽으로만) 옮긴다.
          // 그래서 거의 다 간 발은 가던 자리에 그대로 딛고, 다음 걸음에서 따라잡는다.
          if (f.e > 0) {
            const sx = px - f.x, sz = pz - f.z, len = sx * sx + sz * sz, u = len > 1e-8 ? clamp(((f.tx - f.x) * sx + (f.tz - f.z) * sz) / len, 0, 1) : 0;
            const cx = f.x + sx * u, cz = f.z + sz * u, off = Math.hypot(f.tx - cx, f.tz - cz), most = 3 * (1 - f.e) ** 2 * long + 0.01;
            if (off > most) { const c = most / off; f.tx = cx + (f.tx - cx) * c; f.tz = cz + (f.tz - cz) * c; }
          }
        } else {
          // 가다가 멈출 때 떠 있던 발은 멈추는 그때 잡아 둔 자리에 내려 딛는다(멈추는 걸음). 서서 옮겨 딛는 발은 지금 설 자리로 간다.
          const out = f.halt ? f.land : f.keep;
          f.tx = f.hx + ox + out * gx; f.tz = f.hz + oz + out * gz; f.tyaw = f.hyaw; f.wait = (1 - f.s) / Math.max(f.rate, 0.5);
        }
        // 디딜 때 엉덩이에서 다리가 닿는 데까지만 내디딘다. 갑자기 멈추거나 돌아서면 몸이 거기까지 가지 않으므로, 멀리 나가 있던 발은 닿는 데로 당겨서 딛는다.
        const kx = f.jx + (this.going ? this.mx : ox), kz = f.jz + (this.going ? this.mz : oz), away = Math.hypot(f.tx - kx, f.tz - kz);
        const deep = HIP_UP - (this.going ? 0.2 : 0.13) - (ground(f.tx, f.tz) - ground(kx, kz)) / size, lim = size * clamp(Math.sqrt(Math.max(0, LEG_MAX * LEG_MAX - deep * deep)), 0.15, 0.6);
        if (away > lim) { const c = lim / away; f.tx = kx + (f.tx - kx) * c; f.tz = kz + (f.tz - kz) * c; }
        if (f.halt) {
          // 멈출 때 거의 다 내려와 있던 발은 그 자리에 딛는다. 떠 있는 높이만큼만 더 가므로, 땅에 닿은 채로 끌려가지 않는다.
          const up = f.lift * Math.sin(Math.PI * f.s ** 0.75), far = (6 * (f.s < 0.4 ? f.lift : up) + 0.02) * size, gap = Math.hypot(f.tx - f.x, f.tz - f.z);
          if (gap > far) { const c = far / gap; f.tx = f.x + (f.tx - f.x) * c; f.tz = f.z + (f.tz - f.z) * c; }
          // 갈 길과 떠 있는 높이, 몸이 낮아져야 하는 만큼에 맞춰 내려 딛는 시간을 잡는다
          if (f.rate <= 0) f.rate = (1 - f.s) / Math.max(Math.min(gap, far) / (5 * size), up / 3.5, up > 0.02 ? 0.05 + 0.1 * Math.min(1, away / (0.45 * size)) ** 2 : 0.004);
        }
        f.ty = ground(f.tx, f.tz); f.tsl = slopeAt(ground, f.tx, f.tz, f.tyaw); f.tbk = bankAt;
        // 뗀 발은 발끝으로 밀던 빠르기를 이어서 나가고, 달릴 때는 디딜 자리에 미리 가서 기다리지 않게 끝까지 앞으로 가다가 딛는다.
        // 남은 길을 나아간 만큼씩 줄여 가므로, 빠르기나 방향이 바뀌어 디딜 자리가 옮겨져도 발이 튀지 않는다.
        const e = f.s >= 1 ? 1 : f.s * f.s * (3 - 2 * f.s) + f.s * (1 - f.s) * (m0 * (1 - f.s) - m1 * f.s), k = clamp((e - f.e) / Math.max(1 - f.e, 1e-4), 0, 1);
        f.e = e;
        f.x += (f.tx - f.x) * k; f.z += (f.tz - f.z) * k; f.y += (f.ty - f.y) * k; f.yaw += near(f.tyaw - f.yaw) * k; f.slope += (f.tsl - f.slope) * k; f.bank += (f.tbk - f.bank) * k;
        if (f.s >= 1) { f.air = f.due = f.halt = false; this.rest(f, ground); }
      } else { const turn = near(f.yaw - yaw); if (Math.abs(turn) > 1.2) f.yaw = yaw + Math.sign(turn) * 1.2; } // 몸이 많이 돌면 디딘 발도 그 자리에서 따라 돈다
      const sy = Math.sin(f.yaw), cy = Math.cos(f.yaw);
      f.dir = f.yaw; f.sl = f.slope; f.bk = f.bank;
      f.pitch = footPitch(((f.jx - f.x) * sy + (f.jz - f.z) * cy) / size, run, toes); // 디딘 발의 기울기. 뗀 발에서는 지금 디딘다면 놓일 기울기다.
      if (f.air) {
        // 땅이 솟은 곳을 지날 때는 그 위로 넘어간다
        roll(f.pitch0); const a0 = rollAhead, u0 = rollUp; roll(f.pitch);
        place(f.x, Math.max(f.y, ground(f.x, f.z)), f.z, f.dir, f.sl, f.bk, lerp(a0, rollAhead, f.e), lerp(u0, rollUp, f.e), size);
        f.ax = spotX; f.az = spotZ; f.ay = spotY + f.lift * Math.sin(Math.PI * f.s ** 0.75) * size; f.gy = ground(f.ax, f.az);
      } else {
        roll(f.pitch); place(f.x, f.y, f.z, f.dir, f.sl, f.bk, rollAhead, rollUp, size);
        f.ax = spotX; f.az = spotZ; f.ay = spotY;
      }
    }

    // 골반의 높이. 걸을 때는 두 발이 다 닿은 때에 가장 낮고 한 발로 설 때 가장 높다.
    // 달릴 때는 발을 딛고 떼는 높이에서, 한 발로 몸을 받치는 동안 더 내려갔다가 두 발이 뜬 동안 떠오른다.
    const even = ease(D, 0.42, 0.56), since = wrap1(this.phase * 2) / 2, air = Math.max(0, 0.5 - D), hop = Math.min(0.04, (9.8 * (air / this.beat) ** 2) / 8);
    const dipWalk = 0.01 + 0.035 * Math.min(1, (this.span / 0.75) ** 2) * (0.5 + 0.5 * Math.cos(2 * TAU * (this.phase - (D - 0.5) / 2)));
    const dipRun = 0.052 + (since < D ? 0.025 * Math.sin((Math.PI * since) / D) : -hop * (1 - ((2 * (since - D)) / Math.max(air, 1e-3) - 1) ** 2));
    let room = -lerp(dipRun, dipWalk, even) * this.go * ease(v, 0.2, 1.4);
    for (let i = 0; i < 2; i++) {
      // 디딘 다리가 닿는 데까지만 오른다.
      const f = feet[i];
      let dx = f.ax - f.jx, dz = f.az - f.jz, up = f.ay - f.jy, slack = 0;
      if (f.air) {
        // 곧 디딜 발은 디딜 때의 자리와 발 모양으로 미리 헤아린다. 디딜 때가 다가올수록 그 높이로 천천히 내려가서, 딛는 순간에 골반이 뚝 떨어지지 않는다.
        this.ahead(f.wait);
        const sy = Math.sin(f.tyaw), cy = Math.cos(f.tyaw), jx = f.jx + this.mx, jz = f.jz + this.mz;
        roll(footPitch(((jx - f.tx) * sy + (jz - f.tz) * cy) / size, run, toes));
        place(f.tx, f.ty, f.tz, f.tyaw, f.tsl, f.tbk, rollAhead, rollUp, size);
        dx = spotX - jx; dz = spotZ - jz; up = spotY - f.jy - (ground(hx + this.mx, hz + this.mz) - ground(hx, hz)); slack = 0.3 * (1 - f.s) ** 2;
      }
      room = Math.min(room, up / size + Math.sqrt(Math.max(0.02, LEG_STAND * LEG_STAND - (dx * dx + dz * dz) / (size * size))) + slack);
    }
    // 내려갈 때는 바로 따르고 올라올 때는 조금 늦게 따른다. 서서 발을 옮겨 디딜 때는 더 천천히 일어난다.
    this.drop = room < this.drop ? Math.max(room, this.drop - 1.5 * dt) : this.drop + Math.min((room - this.drop) * (1 - Math.exp(-dt * lerp(6, 22, this.go))), 1.2 * dt);
    by.pelvis.position.y += this.drop * this.walk;
    by.pelvis.updateMatrixWorld(true);
    for (let i = 0; i < 2; i++) this.leg(rig, i, feet[i], this.walk, run, size);
  }

  /** 한쪽 다리를 푼다. 엉덩이에서 발목까지의 거리로 무릎의 굽힘을 정하고, 무릎은 발끝이 보는 쪽으로 낸다. */
  private leg(rig: Rig, i: number, f: Foot, w: number, run: number, size: number): void {
    const by = rig.by, pelvis = by.pelvis, thigh = i ? by.thighR : by.thighL, shin = i ? by.shinR : by.shinL, foot = i ? by.footR : by.footL, toe = i ? by.toeR : by.toeL;
    qa.copy(thigh.quaternion); qb.copy(shin.quaternion); qc.copy(foot.quaternion);
    const T = pelvis.worldToLocal(v1.set(f.ax, f.ay, f.az)).sub(thigh.position), far = T.length(), u = T.divideScalar(far || 1);
    const r = clamp(far, 0.3, f.air ? lerp(LEG_MAX, lerp(LEG_STAND, LEG_AIR, run), ease(f.s, 0, 0.25)) : LEG_MAX);
    const bend = Math.acos(clamp((r * r - THIGH * THIGH - SHIN * SHIN) / (2 * THIGH * SHIN), -1, 1)), lead = Math.atan2(SHIN * Math.sin(bend), THIGH + SHIN * Math.cos(bend));
    const n = v2.set(Math.sin(f.dir), 0, Math.cos(f.dir)).applyQuaternion(pelvis.getWorldQuaternion(q3).invert());
    n.addScaledVector(u, -n.dot(u));
    if (n.lengthSq() < 1e-4) n.set(0, 0, 1).addScaledVector(u, -u.z);
    n.normalize();
    // 허벅지는 발목 쪽에서 무릎 쪽으로 lead만큼 벗어나 있고, 정강이가 그만큼을 되돌린다
    const c = Math.cos(lead), sn = Math.sin(lead), y = v3.copy(u).multiplyScalar(-c).addScaledVector(n, -sn), z = v4.copy(n).multiplyScalar(c).addScaledVector(u, -sn);
    thigh.quaternion.setFromRotationMatrix(m1.makeBasis(v5.crossVectors(y, z), y, z));
    shin.quaternion.set(Math.sin(bend / 2), 0, 0, Math.cos(bend / 2));
    if (w < 1) { thigh.quaternion.copy(qa.slerp(thigh.quaternion, w)); shin.quaternion.copy(qb.slerp(shin.quaternion, w)); }
    thigh.updateMatrixWorld(true);
    // 발: 디딘 발은 땅에 붙인다. 뗀 발은 정강이에 매달린 채 가다가 디딜 모양으로 돌아온다.
    const e = shin.matrixWorld.elements, lean = Math.atan2(e[4] * Math.sin(f.dir) + e[6] * Math.cos(f.dir), e[5]);
    let tilt = f.pitch - f.sl, curl = clamp(f.pitch, 0, 0.9);
    if (f.air) {
      tilt = lerp(lean + lerp(f.rel0, lerp(0.25, 0.5, run), ease(f.s, 0, 0.35)), tilt, ease(f.s, 0.6, 1));
      curl = clamp(f.pitch0, 0, 0.9) * (1 - ease(f.s, 0, 0.3));
      // 발볼과 뒤꿈치가 땅에 묻히지 않는 데까지만 발끝을 숙이거나 든다. h는 발목이 땅에서 떠 있는 높이다.
      const h = ((f.ay - f.gy) / size) * Math.cos(f.sl) - 0.02 * Math.sin(Math.PI * f.s), most = h - BALL_UP >= BALL_FAR ? 9 : Math.asin(Math.max(-1, (h - BALL_UP) / BALL_FAR)) - BALL_AT, least = h >= HEEL_FAR ? -9 : Math.acos(Math.max(-1, h / HEEL_FAR)) - HEEL_AT;
      tilt = (least > most ? (least + most) / 2 : clamp(tilt + f.sl, least, most)) - f.sl;
    }
    f.lean = lean; f.tilt = tilt;
    foot.quaternion.copy(shin.getWorldQuaternion(q4).invert().multiply(q5.setFromEuler(e3.set(tilt, f.dir, f.bk))));
    if (w < 1) foot.quaternion.copy(qc.slerp(foot.quaternion, w));
    toe.rotation.x = lerp(toe.rotation.x, -curl, w);
  }

  /** 지금 하는 일이나 싸움의 몸짓을 덧입힌다. */
  private act(P: Pose, d: Drive, kind: string): void {
    const still = 1 - ease(Math.hypot(d.fwd, d.side), 0.2, 1.4), w = d.wind, f = d.follow;
    if (kind === 'work') {
      const what = d.mode.split(':')[1], b = d.beat, lift = b < 0.62 ? ease(b, 0.06, 0.62) : 1, drop = b < 0.78 ? 0 : ((b - 0.78) / 0.22) ** 2, t = lift * (1 - drop);
      this.effort = Math.max(drop, 1 - ease(b, 0, 0.12));
      P.to(K.FIST).to(K.BRACE, still);
      if (what === 'chop') { P.between(K.CHOP_HIT, K.CHOP_UP, t); P.v[HOLD] = 1; }
      else if (what === 'mine') { P.between(K.MINE_HIT, K.MINE_UP, t); P.v[HOLD] = 1; }
      else if (what === 'reap') P.to(K.REAP_KNEEL, still).between(K.REAP_HIT, K.REAP_UP, t);
      else P.between(K.NAIL_HIT, K.NAIL_UP, t);
      // 내려친 순간 몸이 살짝 울린다
      const jolt = b < 0.14 ? Math.sin((b / 0.14) * Math.PI) : 0;
      P.add('chest', 0.05 * jolt).add('foreArmR', 0.12 * jolt).add('head', 0.04 * jolt);
    } else if (kind === 'swing' || kind === 'skill') {
      const move = d.skill ? SKILL_MOVE[d.skill] : null, g = d.after, shooter = (d.weapon === 'bow' || d.weapon === 'gun') && !d.club, c = d.cut, seated = d.seat > 0;
      P.to(K.FIST).to(K.BRACE, still);
      if (shooter && (!move || move === 'shoot')) { if (d.weapon === 'gun') this.fire(P, d, g); else if (d.style === 'sling') this.sling(P, d, 1, g); else this.shoot(P, d, g > 0 ? 1 : ease(w, 0, 0.85), g); }
      else if (d.skill && SIDEWAYS[d.skill]) this.strike(P, SIDEWAYS[d.skill] === 'left' ? SLASH_L : SLASH_R, w, d.sweep, f, d);
      else if (d.skill === 'wheel') { // 창을 눕혀 잡고 제자리에서 두 바퀴 돈다
        this.strike(P, SLASH_R, w, d.nth ? 1 : ease(d.sweep, 0, 0.3), f, d); if (!seated) P.v[YAW] = d.sweep * TAU; P.to(K.BRACE, 0.6);
      } else if (move === 'spin') { // 크게 한 바퀴 돌며 휘두른다. 몸은 규칙의 칼끝보다 조금 앞서 돈다.
        this.strike(P, SLASH_R, w, d.sweep, f, d);
        if (c && !seated) { P.v[YAW] = c.angle + 0.4 * ease(w, 0.7, 1) * (1 - ease(f, 0.3, 1)) - 0.55 * ease(w, 0, 0.6) * (1 - ease(w, 0.7, 1)); this.wield(P, d, 'spin'); }
        else if (!seated) P.v[YAW] = (ease(w, 0.5, 1) * 0.2 + d.sweep * 0.65 + ease(f, 0, 0.5) * 0.15) * TAU;
        P.to(K.BRACE, 0.6);
      } else if (move === 'low') { // 낮게 웅크려 앞쪽 발목 높이를 훑는다
        this.strike(P, SLASH_R, w, d.sweep, f, d);
        P.to(K.CROUCH, ease(w, 0, 0.6) * (1 - ease(f, 0.45, 1)));
        if (c) this.wield(P, d, 'low');
      } else if (move === 'slam') { // 뛰어올라 내려찍는다
        this.strike(P, CLEAVE, w, d.sweep, f, d);
        if (!seated) P.v[Y] += (d.skill === 'leap' ? 0.9 : 0.25) * Math.sin(Math.PI * ease(w, 0.1, 1)) * (g > 0 ? 0 : 1);
        P.to(K.MINE_HIT, d.sweep * (1 - ease(f, 0.4, 1)) * 0.8);
        if (c) this.wield(P, d, 'plain');
      } else if (move === 'flurry' && d.nth !== undefined) { // 규칙이 세는 번째와 진행을 그대로 따른다
        const n = d.nth, thorn = d.skill === 'thorns';
        this.strike(P, thorn ? THRUST : n % 2 ? SLASH_L : SLASH_R, n ? 1 : w, thorn && d.back !== undefined ? 1 - ease(d.back, 0, 0.8) : d.sweep, f, d);
        if (thorn) P.v[AIM] = ease(w, 0.6, 1) * (1 - ease(f, 0.3, 0.9));
      } else if (move === 'flurry') { // 좌우로 잇달아 벤다
        const n = Math.min(3, Math.floor(g * 4)), u = g * 4 - n;
        if (g <= 0) this.strike(P, SLASH_R, w, 0, 0, d); else this.strike(P, n % 2 ? SLASH_L : SLASH_R, 1, ease(u, 0.25, 0.8), n === 3 ? ease(u, 0.8, 1) : 0, d);
        if (c) this.wield(P, d, 'plain');
      } else if (move === 'bash') { const on = ease(w, 0.3, 1) * (1 - ease(g, 0.35, 1)); P.to(K.BASH, on); P.v[Z] += 0.25 * ease(w, 0.5, 1) * (1 - ease(g, 0.35, 1)); this.effort = on; }
      else if (move === 'shout') { const up = ease(w, 0, 0.8) * (1 - ease(g, 0.5, 1)); P.to(K.SHOUT, up); this.effort = up; }
      else if (move === 'throw') { P.between(K.THROW_UP, K.THROW_OUT, g > 0 ? 1 : ease(w, 0.7, 1) ** 2, ease(w, 0, 0.5) * (1 - ease(g, 0.4, 1))); this.effort = ease(w, 0.7, 1) * (1 - g); }
      else {
        const thrust = move === 'lunge' || d.stroke === 'thrust';
        this.strike(P, thrust ? THRUST : STROKES[d.stroke], w, d.sweep, f, d);
        if (c) this.wield(P, d, 'plain');
        else if (thrust) { P.v[AIM] = ease(w, 0.6, 1) * (1 - ease(f, 0.3, 0.9)); P.v[Z] += 0.16 * d.sweep * (1 - ease(f, 0.2, 1)); }
      }
      // 말 위에서는 다리와 엉덩이를 안장에 두고 윗몸만 쓴다
      if (seated) {
        P.to(K.SADDLE); if (d.support === null || P.v[HOLD] < 0.5) P.to(K.REINS);
        P.v[X] = P.v[Z] = P.v[PITCH] = P.v[YAW] = P.v[ROLL] = 0; P.v[Y] = d.seat;
      }
    } else if (kind === 'block') {
      const long = d.weapon !== 'blade';
      P.to(K.FIST).to(long ? K.BLOCK_LONG : K.BLOCK_SHIELD, 1).to(K.BRACE, still);
      if (long) P.v[HOLD] = 1;
    } else if (kind === 'aim') {
      if (d.weapon === 'gun') this.fire(P, d, 1); else if (d.style === 'sling') this.sling(P, d, d.draw, 0); else this.shoot(P, d, d.draw, 0);
    } else if (kind === 'reload') { // 총을 세워 들고 꽂을대로 다진다
      if (d.way === 'mag' || d.way === 'each') { this.refill(P, d); return; }
      if (d.way === 'span') { this.cock(P, d); return; }
      const r = d.reload ?? 0, ram = Math.sin(r * TAU * 5) * ease(r, 0.25, 0.4) * (1 - ease(r, 0.8, 0.9));
      // 화약 접시(처음)에서 총열 위쪽으로 손을 옮겨 다지고, 다시 자루로 돌아온다.
      P.to(K.FIST).to(K.GUARD_LONG).to({ upperArmR: [0.05, 0.6, -0.15], foreArmR: [-1.35, -0.45, 0], fingersL: [0, 0, -1.3] }).add('spine', 0.06 + 0.05 * ram, -0.25).add('chest', 0.05 + 0.07 * ram, -0.35).add('neck', 0.08, 0.35).add('head', 0.12 + 0.05 * ram, 0.05).add('upperArmR', 0.08 * ram);
      this.well = lerp(WELL, 0.5 + 0.13 * ram, ease(r, 0.18, 0.28) * (1 - ease(r, 0.82, 0.92))); this.reachIn = ease(r, 0, 0.1) * (1 - ease(r, 0.92, 1));
      P.v[HOLD] = 1; P.v[AIM] = 1; P.v[Y] -= 0.015 * ram;
    } else if (kind === 'throw') { // 뒤로 젖혔다가 온몸으로 던진다
      const g = d.after, up = ease(w, 0, 0.6), on = up * (1 - ease(g, 0.5, 1)), out = g > 0 ? 1 : ease(w, 0.75, 1) ** 2;
      P.to(K.FIST).to(K.BRACE, still).between(K.THROW_UP, K.THROW_OUT, out, on).add('spine', (0.22 * out - 0.12) * on).add('pelvis', 0, 0.2 * out * on);
      P.v[Z] += (0.12 * out - 0.05) * on; this.effort = on;
      if (d.held && d.style === 'javelin') { P.v[AIM] = on; this.cant = DART; } // 투창은 젖힌 동안에도 끝이 과녁을 본다
    } else if (kind === 'dodge') {
      const [df, ds] = d.dodge, t = w, air = Math.sin(Math.PI * t);
      if (Math.abs(df) > 0.6) { // 앞이나 뒤로 몸을 말아 구른다
        const turn = Math.sign(df) * TAU * ease(t, 0.05, 0.95), h = 0.45 * ease(t, 0, 0.2) * (1 - ease(t, 0.8, 1));
        P.to(K.TUCK, ease(t, 0, 0.25) * (1 - ease(t, 0.75, 1)));
        P.v[PITCH] = turn; P.v[Y] += h - h * Math.cos(turn); P.v[Z] += -h * Math.sin(turn);
      } else { P.to(K.HOP, air); P.v[ROLL] += -Math.sign(ds) * 0.45 * air; P.v[Y] += 0.12 * air; }
    } else if (kind === 'stagger') {
      const hit = Math.sin(Math.PI * Math.min(1, w * 1.15)) ** 0.6;
      P.to(K.STAGGER, hit); P.v[Z] -= 0.12 * hit; this.effort = hit;
    } else if (kind === 'drink') P.to(K.DRINK, ease(w, 0, 0.3) * (1 - ease(w, 0.75, 1)));
    else if (kind === 'down') { P.to(K.DOWN); P.v[PITCH] = -Math.PI / 2; P.v[Y] = 0.17; }
    else if (kind === 'ride') {
      if (d.seat > 0) { P.to(K.SEAT); P.add('spine', 0.04 * Math.sin(this.clock * 9) * ease(Math.abs(d.fwd), 1, 6)); P.v[Y] = d.seat; }
      else if (d.aboard) this.board(P, d, d.aboard);
      else P.to(K.PUSH, 0.9);
    }
  }

  /** 문명 고유 탈것에 탄 자세. 여기서는 다리와 몸통을 잡고, 두 손은 update의 끝에서 잡을 자리에 맞춘다(take). */
  private board(P: Pose, d: Drive, r: NonNullable<Drive['aboard']>): void {
    const go = r.effort, jog = Math.sin(this.clock * 9) * go, sway = Math.sin(this.clock * 2.3);
    if (r.stance === 'drive') { // 달릴수록 몸을 뒤로 실어 고삐를 당기고, 무릎으로 흔들림을 받는다.
      P.to(K.DRIVE).add('pelvis', -0.05 * go).add('spine', -0.05 * go + 0.02 * jog).add('chest', 0.015 * jog).add('thighL', -0.05 * jog).add('shinL', 0.1 * jog).add('footL', -0.05 * jog).add('thighR', -0.04 * jog).add('shinR', 0.08 * jog).add('footR', -0.04 * jog);
    } else if (r.stance === 'hold') P.to(K.ABOARD).add('spine', 0.015 * jog, 0, 0.02 * sway * go).add('shinL', 0.08 * jog).add('thighL', -0.04 * jog).add('footL', -0.04 * jog);
    else if (r.stance === 'push') P.to(K.PUSH, 0.55 + 0.4 * go);
    else if (r.stance === 'pull') { // 줄을 놓은 동안에는 팔을 내리고 서서 날아가는 돌을 올려다본다
      P.to(K.PULL_UP, r.grip).to(K.PULL_DOWN, go).add('neck', -0.22 * (1 - r.grip) * (1 - go)).add('head', -0.2 * (1 - r.grip) * (1 - go)); this.effort = go;
    } else if (r.stance === 'walk') return;
    else if (r.stance === 'load') { P.to(K.LOAD, r.grip); P.add('neck', -0.3 * go).add('head', -0.25 * go); } // 놓은 뒤에는 몸을 펴고 날아가는 돌을 올려다본다
    else if (r.stance === 'kneel') P.to(K.KNEEL).add('spine', 0, 0, 0.02 * sway).add('head', 0, 0.25 * Math.sin(this.clock * 0.37 + this.seed));
    else if (r.stance === 'paddle') { // 젓는 박자에 맞춰 윗몸을 숙였다 편다. 박자는 손이 따라가는 노에서 온다.
      const [low, top] = r.hands, pull = low && top ? clamp((top[2] - low[2]) / 0.25, -1, 1) : 0; // 손잡이 끝이 앞으로 가면 노의 날은 뒤로 물을 민다
      P.to(K.ABOARD).to(K.PADDLE, 0.15 + 0.85 * go).add('spine', 0.1 * pull * go).add('chest', 0.08 * pull * go, 0.14 * pull * go).add('pelvis', 0, 0.05 * pull * go); // 윗손을 내밀 때 그쪽 어깨가 따라 나간다
    } else if (r.stance === 'lift') P.to(K.LIFT);
  }

  /** 치켜들었다가(w) 무기가 길을 지나고(s) 거둔다(f). 무기가 지나는 때는 규칙이 맞았다고 세는 때와 같다. */
  private strike(P: Pose, [up, hit, through]: Strike, w: number, s: number, f: number, d: Drive): void {
    if (s <= 0) P.to(up, ease(w, 0, 0.8));
    else if (s < 0.5) P.between(up, hit, s * 2);
    else P.between(hit, through, s * 2 - 1, 1 - ease(f, 0.25, 1));
    this.effort = s > 0 ? 1 - ease(f, 0, 0.6) : ease(w, 0.5, 1);
    if (d.support !== null) P.v[HOLD] = 1;
  }

  /**
   * 무기 끝이 규칙이 정한 길(swingPose)을 지나게 한다. 여기서는 끝이 갈 자리를 정하고 몸을 실어 주며, 팔은 reach가 편다.
   * 치켜든 자세에서 길의 처음으로 뻗어 나가고, 지나는 동안에는 규칙의 각도와 길이를 그대로 따르며, 끝난 뒤에는 조금 더 흘려보내고 놓는다.
   */
  private wield(P: Pose, d: Drive, kind: 'plain' | 'spin' | 'low'): void {
    const c = d.cut!, f = d.follow, seated = d.seat > 0, T = this.tip, two = d.support !== null;
    /** 무기가 길을 다 지난 뒤로 흐른 초. 거두는 동안이 짧은 동작은 다 놓기 전에 끝나고, 그 뒤는 다음 몸짓으로 넘어가며 부드럽게 풀린다. */
    const since = f <= 0 || c.more ? 0 : f < 0.999 ? (f * d.rest) / (1 - f) : 1;
    let k = d.sweep > 0 ? 1 - ease(since, 0.015, 0.15) : ease(d.wind, 0.5, 1) ** 2;
    if (c.shape === 'arc') {
      const a = c.angle + (kind === 'spin' ? 0 : c.turn * 0.3 * ease(since, 0, 0.1)), sin = Math.sin(a), cos = Math.cos(a), side = Math.atan2(sin, cos);
      if (seated) k *= 1 - ease(Math.abs(side), 1.7, 2.4); // 안장에서는 등 뒤까지 돌지 못한다
      // 오른쪽에서 벨 때는 위에서 아래로, 되받아 벨 때는 아래에서 위로 비스듬히 지난다
      T.set(sin * c.length, kind === 'low' ? 0.2 : kind === 'spin' ? 1.15 : c.turn > 0 ? 1.34 - 0.32 * c.p : 1.02 + 0.32 * c.p, cos * c.length);
      this.lead.set(cos * c.turn, 0, -sin * c.turn);
      this.edge.set(cos * c.turn, kind === 'plain' ? -0.3 * c.turn : 0, -sin * c.turn);
      if (kind !== 'spin') {
        const turn = clamp(side, -1.9, 1.9) * k;
        if (seated) P.add('spine', 0, 0.14 * turn).add('chest', 0, 0.22 * turn); else P.v[YAW] += (kind === 'low' ? 0.34 : 0.26) * turn;
      }
      P.add('spine', 0.07 * k * cos, 0, -0.06 * k * sin).add('chest', 0.07 * k * cos, 0, -0.05 * k * sin);
      // 자루 끝을 왼손으로 잡는 무기는 가슴이 무기보다 조금 늦게 돌아야 두 팔이 다 펴진다
      if (two && d.support! < 0 && kind !== 'spin') P.add('spine', 0, -0.2 * k).add('chest', 0, -0.35 * k);
      if (kind === 'low' && d.slip > 0) P.v[SLIDE] = k;
    } else if (c.shape === 'thrust') {
      T.set(Math.sin(c.angle) * c.length, two ? 1.08 : 1.2, Math.cos(c.angle) * c.length);
      this.lead.set(-0.35, -0.6, -0.7); this.edge.set(0, -1, 0);
      // 두 손으로 찌를 때는 앞 손인 왼손 쪽 어깨가 나간다
      if (two && d.support! > 0) P.add('spine', 0, -0.25 * k).add('chest', 0, -0.45 * k);
      if (seated) P.add('spine', 0.12 * k).add('chest', 0.1 * k);
      if (d.slip > 0) P.v[SLIDE] = ease(c.p, 0, 0.8) * (1 - ease(f, 0.25, 0.85));
    } else {
      // 머리 위 뒤쪽에서 앞의 땅까지 크게 넘겨 내리찍는다. 처음에는 느리고 끝으로 갈수록 빠르다.
      const B = d.tool, sin = Math.sin(c.angle), cos = Math.cos(c.angle), flat = Math.min(c.far * 0.8, 0.4 + Math.sqrt(Math.max(0.2, (0.5 + B) ** 2 - 0.9)));
      // 어깨 언저리를 축으로 한 둥근 길: 뒤쪽 위(a0)에서 머리 위와 앞을 지나 땅(a1)까지
      const a0 = Math.atan2(0.6 + 0.55 * B, -0.15 - 0.83 * B), r0 = Math.hypot(0.6 + 0.55 * B, 0.15 + 0.83 * B), a1 = Math.atan2(-1.22, flat - 0.15), r1 = Math.hypot(1.22, flat - 0.15);
      const at = (e: number, out: THREE.Vector3) => {
        const ang = lerp(a0, a1, e), r = lerp(r0, r1, e), ahead = Math.cos(ang) * r;
        return out.set(-0.15 + lerp(0.03, 0.15, e) + sin * ahead, 1.25 + Math.sin(ang) * r, 0.15 + cos * ahead);
      };
      const e = c.p ** 1.5;
      at(e, T); at(Math.min(1, e + 0.04) + 0.001, this.edge).sub(T).normalize();
      this.lead.set(0, -0.2, 1);
      if (!seated) P.v[Z] += 0.15 * k * e;
    }
    // 내디디며 몸을 싣는다. 찌를 때 가장 깊다.
    const deep = k * (c.shape === 'thrust' ? 1 : c.shape === 'arc' ? (two ? 0.9 : 0.6) : 0);
    if (!seated && kind === 'plain' && deep > 0) { P.to(K.LUNGE, deep); P.v[Z] += 0.2 * deep; }
    P.v[REACH] = k; this.aimed = true;
  }

  /** 활: 화살을 메긴 자세에서 몸을 옆으로 돌리며 시위를 당긴다. 놓은 뒤에는 잠깐 그대로 있다가 푼다. */
  private shoot(P: Pose, d: Drive, draw: number, after: number): void {
    const on = 1 - ease(after, 0.5, 1), pull = after > 0 ? 1 - ease(after, 0, 0.1) * 0.15 : draw;
    P.between(K.BOW_NOCK, K.BOW_DRAWN, pull, on).add('upperArmL', 0, 0, d.pitch * on * pull);
    P.v[AIM] = on;
    this.effort = draw * 0.6 * on;
  }

  /** 돌팔매: 오른손을 머리 위로 들어 끈을 돌리다가(draw), 놓는 순간(after) 팔을 앞으로 뿌린다. 끈은 hero.ts가 whirl을 읽어 그린다. */
  private sling(P: Pose, d: Drive, draw: number, after: number): void {
    const up = after > 0 ? 1 : 0.35 + 0.65 * ease(draw, 0, 0.3), out = ease(after, 0, 0.28), on = 1 - ease(after, 0.6, 1), a = this.whirl, r = 0.1 * up * (1 - out);
    P.to(K.FIST).to(K.BRACE, 1 - ease(Math.hypot(d.fwd, d.side), 0.2, 1.4)).between(K.SLING_WHIRL, K.SLING_CAST, out, up * on);
    // 손이 끈을 이끌며 작은 원을 그리고, 몸이 그 박자에 조금 흔들린다
    P.add('upperArmR', r * Math.cos(a), 0, r * Math.sin(a)).add('chest', 0, 0.04 * Math.sin(a) * up * (1 - out));
    this.effort = (after > 0 ? 1 - after : draw * 0.5) * on;
  }

  /** 쇠뇌를 다시 잰다: 앞을 땅으로 내리고 몸을 숙여 시위를 걸쇠까지 끌어올린 뒤, 들어 올려 살을 메긴다. */
  private cock(P: Pose, d: Drive): void {
    const r = d.reload ?? 0, down = ease(r, 0, 0.14) * (1 - ease(r, 0.56, 0.68)), pull = ease(r, 0.2, 0.54), heave = Math.sin(Math.PI * pull) * down;
    const load = ease(r, 0.56, 0.62), fetch = ease(r, 0.6, 0.7) * (1 - ease(r, 0.76, 0.86)), back = ease(r, 0.93, 1);
    P.to(K.FIST).to(K.GUARD_LONG).to(K.CROSSBOW_SPAN, down).add('spine', -0.16 * heave).add('chest', -0.1 * heave).add('head', 0.14 * (1 - down) * (1 - back));
    P.v[Y] += 0.03 * heave; this.effort = heave;
    this.cant = r < 0.6 ? SPAN_DOWN : SPAN_LOAD;
    // 왼손: 시위를 잡아 걸쇠까지 당기고, 왼쪽 허리춤에서 살을 꺼내 홈에 얹은 뒤 앞을 받친다
    this.reachIn = 1 - back; this.reachDown = 0;
    this.well = lerp(lerp(0.37, 0.13, pull), lerp(0.29, -0.26, fetch), load);
    this.under = lerp(-0.035, lerp(-0.06, 0, fetch), load) * (1 - back); this.out = 0.38 * fetch;
    P.v[HOLD] = 1; P.v[AIM] = 1;
  }

  /** 총: 어깨에 붙여 겨눈다. 권총은 한 손으로 뻗어 겨눈다. 쏜 직후에는 뒤로 밀린다. */
  private fire(P: Pose, d: Drive, after: number): void {
    const kick = after < 0.25 ? Math.sin((after / 0.25) * Math.PI) : 0, pistol = d.style === 'pistol';
    if (pistol) P.to(K.PISTOL_AIM, 1); else this.shoulder(P, d, 1);
    P.add('chest', -0.1 * kick).add('upperArmR', (pistol ? -0.2 : 0.12) * kick).add('head', -0.05 * kick).add('spine', -d.pitch * 0.4).add('chest', -d.pitch * 0.4);
    P.v[AIM] = 1; P.v[HOLD] = 1; P.v[Z] -= 0.04 * kick;
  }

  /** 긴 총을 어깨에 댄다. 개머리가 긴 총은 손을 그만큼 앞으로 내밀고, 받침다리를 세웠으면 총에 몸을 싣고 왼손으로 개머리 밑을 받친다. */
  private shoulder(P: Pose, d: Drive, w: number): void {
    const far = clamp(((d.butt ?? 0) - 0.4) / 0.08, 0, 1), prop = (d.prop ?? 0) * w;
    P.to(K.GUN_AIM, w).to(K.GUN_AIM_FAR, w * far);
    if (prop > 0 && d.support !== null) {
      P.add('spine', 0.1 * prop).add('chest', 0.08 * prop).add('neck', -0.08 * prop).add('head', -0.1 * prop);
      this.hold = lerp(d.support, STOCK, prop); this.below = STOCK_UNDER * prop;
    }
  }

  /** 탄창을 갈거나 총알을 하나씩 넣는다. 왼손이 총에서 떨어져 허리춤에 다녀오고, 끼우는 순간 온몸이 받는다. */
  private refill(P: Pose, d: Drive): void {
    const r = d.reload ?? 0, one = d.way === 'each', away = one ? ease(r, 0, 0.18) * (1 - ease(r, 0.42, 0.62)) : ease(r, 0.12, 0.24) * (1 - ease(r, 0.48, 0.62));
    const push = one ? Math.sin(Math.PI * ease(r, 0.55, 0.85)) : Math.sin(Math.PI * ease(r, 0.58, 0.74)), rack = one ? 0 : Math.sin(Math.PI * ease(r, 0.78, 0.96)), dip = one ? 0.6 : ease(r, 0, 0.14) * (1 - ease(r, 0.86, 1));
    P.to(K.FIST).to(K.GUARD_LONG).add('neck', 0.12 * dip).add('head', 0.24 * dip, 0.1 * dip).add('chest', 0.08 * dip);
    P.to({ upperArmR: [-0.75, 0.75, -0.1], foreArmR: [-1.75, -0.45, 0], fingersL: [0, 0, -1.3] }).add('spine', 0, -0.25).add('chest', 0, -0.35).add('neck', 0, 0.35);
    this.reachIn = one ? 1 : ease(r, 0.02, 0.12) * (1 - ease(r, 0.78, 0.9)); this.reachDown = away; this.well = d.well ?? WELL;
    P.add('chest', 0.07 * push, -0.1 * push).add('spine', 0.05 * push).add('upperArmR', -0.14 * push + 0.3 * rack, 0, -0.12 * rack).add('foreArmR', -0.3 * rack).add('chest', -0.05 * rack, -0.16 * rack).add('pelvis', 0, 0.06 * rack);
    P.v[Y] -= 0.02 * push; P.v[HOLD] = 1; P.v[AIM] = 1;
    if (d.prop) { // 받침다리에 올려놓은 총은 어깨에 댄 채로 두고, 왼손만 탄창을 다녀온다
      const k = d.prop, c = this.canted;
      this.shoulder(P, d, k);
      P.add('head', 0.2 * dip * k, 0.1 * dip * k).add('chest', 0.05 * push * k);
      c[0] = TILT[0] * (1 - k); c[1] = TILT[1] * (1 - k); c[2] = lerp(TILT[2], -0.3, k); this.cant = c;
    }
  }
  /** 총의 반동. 어깨에서 받아 가슴, 허리, 무릎까지 차례로 밀린다. */
  private jolt(P: Pose, k: number): void {
    P.add('shoulderR', 0, 0.12 * k).add('upperArmR', 0.16 * k, 0, -0.05 * k).add('foreArmR', -0.12 * k).add('chest', -0.14 * k, -0.12 * k).add('spine', -0.07 * k, -0.04 * k).add('pelvis', -0.04 * k, -0.05 * k);
    P.add('neck', 0.08 * k).add('head', 0.05 * k, 0.05 * k, 0.04 * k).add('thighR', 0.1 * k).add('shinR', 0.12 * k).add('shinL', 0.09 * k);
    P.v[Z] -= 0.075 * k; P.v[Y] -= 0.012 * k;
  }
  /** 오른 무릎을 꿇고 앉는다. 숨을 때는 고개까지 낮춘다. 받침다리 뒤에서는 무릎을 땅에 대고 앞발을 디뎌 버틴다. */
  private crouch(P: Pose, k: number, aiming: boolean): void {
    P.to({ thighL: [-1.45, 0.15, 0.08], shinL: [1.5, 0, 0], footL: [-0.05, 0, 0], thighR: [-0.12, -0.2, -0.08], shinR: [1.75, 0, 0], footR: [0.5, 0, 0] }, k).to(K.PROP_KNEEL, this.propped);
    if (!aiming) P.add('spine', 0.3 * k).add('chest', 0.18 * k).add('neck', -0.14 * k).add('head', -0.16 * k);
  }

  /** 디딘 발이 땅에 닿도록 골반을 내리거나 올린다. */
  private ground(v: Float32Array): number {
    const leg = (s: Side) => {
      const i = at(`thigh${s}`), th = v[i], kn = v[at(`shin${s}`)], ft = th + kn + v[at(`foot${s}`)];
      return 0.45 * Math.cos(th) * Math.cos(v[i + 2]) + 0.4 * Math.cos(th + kn) + 0.11 * Math.max(0, Math.sin(ft));
    };
    const a = leg('L'), b = leg('R'), k = 60;
    return Math.log(Math.exp(k * a) + Math.exp(k * b)) / k - 0.856;
  }

  /** 망토와 묶은 머리, 옷자락, 허리에 찬 것이 움직임을 따라 흔들린다. */
  private sway(rig: Rig, d: Drive, kind: string): void {
    const by = rig.by, s = this.shown.v, dt = Math.min(d.dt, 0.04), t = this.clock, flat = kind === 'down';
    const lean = s[at('pelvis')] + s[at('spine')] + s[at('chest')], speed = clamp(d.fwd, -2, 9), wind = clamp(speed * 0.08, 0, 0.72);
    const back = this.cape[0].step(flat ? 0 : Math.max(0.03, -lean) + wind, 70, 9, dt), side = this.cape[1].step(flat ? 0 : clamp(-d.turn * 0.07 - d.side * 0.05, -0.4, 0.4), 50, 8, dt);
    (['cape0', 'cape1', 'cape2', 'cape3'] as const).forEach((name, i) => {
      const flutter = Math.sin(t * (5.5 + i * 1.3) + i * 1.7) * (0.02 + wind * 0.09) * (i + 1) * 0.5;
      by[name].rotation.set(Math.max(i ? -0.25 : 0, back * [0.34, 0.3, 0.26, 0.22][i] + (flat ? 0 : flutter)), 0, side * (0.2 + i * 0.12));
    });
    const headPitch = lean + s[at('neck')] + s[at('head')];
    const tx = this.tail[0].step(flat ? 0 : clamp(-headPitch * 0.8 + wind * 0.8, -0.25, 1.1), 90, 10, dt), tz = this.tail[1].step(flat ? 0 : clamp(-d.turn * 0.09 - d.side * 0.06 - s[at('head') + 2], -0.6, 0.6), 80, 9, dt);
    by.tail0.rotation.set(tx * 0.6, 0, tz * 0.6); by.tail1.rotation.set(tx * 0.5 + Math.sin(t * 7) * wind * 0.12, 0, tz * 0.5);
    this.wind = wind;
    const dangle = this.hang.step(clamp(-s[at('pelvis')] - speed * 0.015, -0.5, 0.5), 60, 7, dt);
    by.hangL.rotation.set(dangle, 0, 0); by.hangR.rotation.set(dangle, 0, 0);
  }

  /** 눈 깜박임, 눈길, 눈썹. 힘을 줄 때는 눈을 가늘게 뜨고 눈썹을 모은다. */
  private face(rig: Rig, d: Drive, kind: string): void {
    const by = rig.by, t = this.clock, down = kind === 'down';
    if (t > this.blinkAt) { this.blink = 0.13; this.blinkAt = t + 1.8 + this.random() * 3.6; }
    this.blink = Math.max(0, this.blink - d.dt);
    const shut = down ? 1 : Math.max(this.blink > 0 ? Math.sin(Math.PI * (1 - this.blink / 0.13)) : 0, this.effort * 0.38);
    by.lidL.rotation.x = by.lidR.rotation.x = LID_OPEN * (1 - shut);
    if (t > this.gazeAt) { this.gazeAt = t + 0.8 + this.random() * 2.4; this.gaze = d.posed || d.ready > 0.3 || this.effort > 0 ? [0, 0] : [(this.random() - 0.5) * 2, (this.random() - 0.5) * 2]; }
    const frown = Math.max(this.effort, d.ready * 0.6, d.hurt);
    for (const q of [-1, 1]) {
      const s: Side = q > 0 ? 'L' : 'R', eye = by[`eye${s}`], brow = by[`brow${s}`];
      eye.position.set(REST[`eye${s}`].x - REST.head.x + this.gaze[0] * 0.0055, REST[`eye${s}`].y - REST.head.y + this.gaze[1] * 0.003, REST[`eye${s}`].z - REST.head.z);
      brow.position.y = REST[`brow${s}`].y - REST.head.y + (down ? 0.004 : -0.006 * frown + 0.002 * Math.sin(t * 0.6));
      brow.rotation.z = q * -0.28 * frown;
    }
  }

  /** 도구가 몸이 보는 쪽을 똑바로 가리키게 손아귀를 돌린다. 활은 왼손, 나머지는 오른손이다. */
  private aim(rig: Rig, d: Drive, w: number): void {
    const bow = d.weapon === 'bow', grip = rig.by[bow ? 'gripL' : 'gripR'], holder = rig.root.parent!;
    // 활은 y-가 과녁을 보고 z+가 위를 본다. 나머지는 z+가 과녁을 본다.
    const [x, y, z] = this.tilt;
    q1.setFromEuler(bow ? e1.set(-Math.PI / 2 - d.pitch, 0, 0) : e2.set(-d.pitch - 0.11 * (d.kick ?? 0) + x, y, z));
    holder.getWorldQuaternion(q2).multiply(q1);
    grip.parent!.getWorldQuaternion(q1).invert().multiply(q2);
    grip.quaternion.slerp(q1, w);
    grip.updateMatrixWorld(true);
  }

  /**
   * 오른손에 든 무기의 끝이 tip에 닿도록 어깨와 팔꿈치, 손목을 푼다. 손이 lead 쪽으로 앞서고 날이 뒤따르며, 날은 edge 쪽을 본다.
   * 닿지 않으면 그쪽으로 끝까지 뻗는다. 두 손으로 잡는 무기는 왼손이 자루에 닿는 데까지만 뻗는다. len은 손아귀에서 무기 끝까지의 길이다.
   */
  private reach(rig: Rig, d: Drive, w: number, len: number): void {
    const by = rig.by, holder = rig.root.parent!, upper = by.upperArmR, fore = by.foreArmR, hand = by.handR, grip = by.gripR, parent = upper.parent!, a = 0.25, b = 0.29, A = a + b - 0.008;
    qa.copy(upper.quaternion); qb.copy(fore.quaternion); qc.copy(hand.quaternion); qd.copy(grip.quaternion);
    // 서 있는 사람 기준의 자리와 방향을 어깨 기준으로 옮긴다
    const turn = parent.getWorldQuaternion(q3).invert().multiply(holder.getWorldQuaternion(q4)), back = parent.getWorldQuaternion(q6);
    const T = parent.worldToLocal(holder.localToWorld(v1.copy(this.tip))).sub(upper.position), dist = Math.max(0.05, T.length()), u = v2.copy(T).divideScalar(dist);
    const n = v3.copy(this.lead).applyQuaternion(turn); n.addScaledVector(u, -n.dot(u)).normalize();
    const E = v4.copy(this.edge).applyQuaternion(turn), H = v5, D = v6, fix = v7.set(0, 0, 0);
    let h = clamp(dist - len, 0.3, A);
    for (let pass = 0; pass < 3; pass++) {
      // 어깨, 손, 무기 끝이 이루는 세모꼴에서 손의 자리를 구한다
      const hh = clamp(Math.max(h, len - dist + 0.02), 0.2, A);
      if (dist >= hh + len) { H.copy(u).multiplyScalar(hh); D.copy(u); }
      else { const x = (hh * hh + dist * dist - len * len) / (2 * dist), y = Math.sqrt(Math.max(0, hh * hh - x * x)); H.copy(u).multiplyScalar(x).addScaledVector(n, y); D.copy(T).sub(H).normalize(); }
      // 어깨와 팔꿈치
      const P = v8.copy(H).add(fix), far = P.length(), span = clamp(far, 0.1, a + b - 0.004), bend = Math.PI - Math.acos(clamp((a * a + b * b - span * span) / (2 * a * b), -1, 1));
      const e = v9.set(0, -a - b * Math.cos(bend), b * Math.sin(bend)).normalize(), en = v10.set(0, -1, 0).addScaledVector(e, e.y).normalize();
      if (en.lengthSq() < 0.5) en.set(0, 0, -1);
      m1.makeBasis(e, en, v11.crossVectors(e, en));
      const to = P.divideScalar(far || 1), pole = v9.set(-0.55, -0.7, -0.45); pole.addScaledVector(to, -pole.dot(to)).normalize();
      m2.makeBasis(to, pole, v11.crossVectors(to, pole));
      upper.quaternion.setFromRotationMatrix(m2.multiply(m1.transpose()));
      fore.quaternion.setFromEuler(e1.set(-bend, 0, 0));
      upper.updateMatrixWorld(true);
      // 손목: 자루는 D를, 날은 E를 본다. 아래팔과 자루가 이루는 각만큼 손아귀 안에서 무기가 눕는다.
      const qF = fore.getWorldQuaternion(q5), z = v9.copy(D).applyQuaternion(back), y = v10.copy(E).applyQuaternion(back); y.addScaledVector(z, -y.dot(z)).normalize().negate();
      m1.makeBasis(v11.crossVectors(y, z), y, z);
      const tilt = clamp(Math.PI / 2 - Math.acos(clamp(v10.set(0, -1, 0).applyQuaternion(qF).dot(z), -1, 1)), 0.25, 1.35);
      grip.quaternion.setFromEuler(e1.set(tilt, 0, 0));
      const rel = qF.invert().multiply(q7.setFromRotationMatrix(m1)).multiply(q8.copy(grip.quaternion).invert());
      // 아래팔 축으로 도는 만큼은 아래팔이 맡고 나머지를 손목이 맡는다
      const round = 2 * Math.atan2(rel.y, rel.w), twist = clamp(Math.atan2(Math.sin(round), Math.cos(round)), -1.5, 1.5);
      fore.quaternion.setFromEuler(e1.set(-bend, twist, 0));
      hand.quaternion.copy(q8.setFromAxisAngle(UP, -twist).multiply(rel));
      upper.updateMatrixWorld(true);
      if (pass === 2) break;
      // 손목이 꺾여 손아귀가 비껴 난 만큼, 왼손이 자루에 닿지 않는 만큼을 다음 번에 바로잡는다
      fix.add(H).sub(parent.worldToLocal(grip.getWorldPosition(v9)).sub(upper.position));
      if (d.support !== null) {
        const short = parent.worldToLocal(grip.localToWorld(v9.set(0, 0, d.support))).distanceTo(parent.worldToLocal(by.upperArmL.getWorldPosition(v10))) - 0.52;
        if (short > 0.004) h = Math.max(0.2, hh - short);
      }
    }
    upper.quaternion.copy(qa.slerp(upper.quaternion, w)); fore.quaternion.copy(qb.slerp(fore.quaternion, w));
    hand.quaternion.copy(qc.slerp(hand.quaternion, w)); grip.quaternion.copy(qd.slerp(grip.quaternion, w));
    upper.updateMatrixWorld(true);
  }

  /** 왼손이 오른손에 든 자루를 잡도록 왼팔을 편다. 어깨와 팔꿈치 두 마디로 푼다. spot은 오른손 손아귀 기준의 자리다. */
  private grasp(rig: Rig, spot: THREE.Vector3, w: number): void {
    const by = rig.by, upper = by.upperArmL, fore = by.foreArmL, parent = upper.parent!, a = 0.25, b = 0.29;
    const at = by.gripR.localToWorld(v1.copy(spot));
    const p = parent.worldToLocal(at).sub(upper.position), len = p.length(), dist = clamp(len, 0.1, a + b - 0.004);
    const bend = Math.PI - Math.acos(clamp((a * a + b * b - dist * dist) / (2 * a * b), -1, 1));
    // 팔을 뻗지 않았을 때 손이 놓이는 방향과 팔꿈치가 향하는 방향을 목표에 맞춘다
    const e = v2.set(0, -a - b * Math.cos(bend), b * Math.sin(bend)).normalize(), n = v3.set(0, -1, 0).addScaledVector(e, e.y).normalize();
    if (n.lengthSq() < 0.5) n.set(0, 0, -1);
    m1.makeBasis(e, n, v4.crossVectors(e, n));
    const to = p.divideScalar(len || 1), pole = v2.set(0.55, -0.7, -0.45), n2 = pole.addScaledVector(to, -pole.dot(to)).normalize();
    m2.makeBasis(to, n2, v4.crossVectors(to, n2));
    q1.setFromRotationMatrix(m2.multiply(m1.transpose()));
    upper.quaternion.slerp(q1, w);
    fore.quaternion.slerp(q2.setFromEuler(e1.set(-bend, 0, 0)), w);
    by.fingersL.rotation.z = lerp(by.fingersL.rotation.z, -1.5, w);
  }

  /** 한 손이 spot(서 있는 사람 기준의 자리)을 잡도록 팔을 편다. 어깨와 팔꿈치 두 마디로 풀고, 손바닥 길이만큼 못 미치게 뻗어 손이 그 자리를 감싸게 한다. */
  private take(rig: Rig, right: boolean, spot: THREE.Vector3, w: number): void {
    const by = rig.by, upper = right ? by.upperArmR : by.upperArmL, fore = right ? by.foreArmR : by.foreArmL, fingers = right ? by.fingersR : by.fingersL, parent = upper.parent!, a = 0.25, b = 0.29;
    parent.updateWorldMatrix(true, false);
    const p = parent.worldToLocal(rig.root.parent!.localToWorld(v1.copy(spot))).sub(upper.position), len = p.length(), dist = clamp(len - PALM, 0.1, a + b - 0.004);
    const bend = Math.PI - Math.acos(clamp((a * a + b * b - dist * dist) / (2 * a * b), -1, 1));
    const e = v2.set(0, -a - b * Math.cos(bend), b * Math.sin(bend)).normalize(), n = v3.set(0, -1, 0).addScaledVector(e, e.y).normalize();
    if (n.lengthSq() < 0.5) n.set(0, 0, -1);
    m1.makeBasis(e, n, v4.crossVectors(e, n));
    const to = p.divideScalar(len || 1), pole = v2.set(right ? -0.55 : 0.55, -0.7, -0.45), n2 = pole.addScaledVector(to, -pole.dot(to)).normalize();
    m2.makeBasis(to, n2, v4.crossVectors(to, n2));
    upper.quaternion.slerp(q1.setFromRotationMatrix(m2.multiply(m1.transpose())), w);
    fore.quaternion.slerp(q2.setFromEuler(e1.set(-bend, 0, 0)), w);
    fingers.rotation.z = lerp(fingers.rotation.z, right ? 1.5 : -1.5, w);
    upper.updateMatrixWorld(true);
  }
}
