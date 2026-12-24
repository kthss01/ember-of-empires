import * as THREE from 'three';
import type { SkillId, WeaponKind } from '../sim/types';
import { BONE_COUNT, BONE_INDEX, REST, type BoneName, type Rig, type Side } from './rig';
import { clamp, ease, lerp, TAU } from './sculpt';

// 주인공의 몸짓. 뼈마다 [x, y, z] 각도를 정한 자세를 섞어 만든다.
// 앞은 z+, 왼쪽은 x+. 팔다리는 x가 -면 앞으로 들리고, 무릎은 +, 팔꿈치는 -로 굽는다.
// 오른팔은 z가 -면 옆으로 벌어지고 왼팔은 +면 벌어진다.
type V3 = [number, number, number];
export type PoseDef = Partial<Record<BoneName, V3>>;

const N = BONE_COUNT * 3;
/** 뼈 말고도 자세에 딸린 값: 몸 전체의 자리와 기울기, 왼손이 자루를 잡는 정도, 도구를 겨누는 정도 */
const X = N, Y = N + 1, Z = N + 2, PITCH = N + 3, YAW = N + 4, ROLL = N + 5, HOLD = N + 6, AIM = N + 7, SIZE = N + 8;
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

/** 편하게 선 자세. 한쪽 다리에 무게를 싣는다. */
const IDLE: PoseDef = {
  pelvis: [0.02, -0.1, 0.025], spine: [0.02, 0.04, -0.02], chest: [-0.04, 0.06, -0.015], neck: [0.03, 0, 0],
  upperArmL: [0.06, 0.1, 0.12], foreArmL: [-0.28, 0, 0], fingersL: [0, 0, -0.55],
  upperArmR: [0.02, -0.1, -0.12], foreArmR: [-0.3, 0, 0], fingersR: [0, 0, 0.55],
  thighL: [-0.04, 0.12, 0.05], shinL: [0.06, 0, 0], footL: [-0.02, 0, -0.03],
  thighR: [0.06, -0.2, -0.07], shinR: [0.1, 0, 0], footR: [-0.16, 0, 0.04],
  gripR: [0.35, 0, 0], gripL: [0.35, 0, 0],
};
/** 왼발을 내디뎌 버틴 자세. 일하거나 싸울 때 다리를 이렇게 둔다. */
const BRACE: PoseDef = {
  thighL: [-0.42, 0.1, 0.1], shinL: [0.5, 0, 0], footL: [-0.08, 0, 0],
  thighR: [0.3, -0.35, -0.14], shinR: [0.35, 0, 0], footR: [-0.5, 0, 0],
};
const FIST: PoseDef = { fingersR: [0, 0, 1.5] };

// ---------- 일 ----------
const CHOP_UP: PoseDef = {
  pelvis: [0, -0.25, 0], spine: [-0.05, -0.25, 0], chest: [-0.08, -0.3, 0.05], neck: [0, 0.3, 0], head: [0.05, 0.35, 0],
  upperArmR: [-1.35, 0, -0.55], foreArmR: [-2, 0, 0], handR: [-0.3, 0, 0],
};
const CHOP_HIT: PoseDef = {
  pelvis: [0.05, 0.3, 0], spine: [0.2, 0.25, 0], chest: [0.15, 0.3, -0.05], neck: [-0.15, -0.3, 0], head: [-0.1, -0.3, 0],
  upperArmR: [-0.95, 0.5, 0.35], foreArmR: [-0.45, 0, 0], handR: [0.85, 0, 0],
};
const MINE_UP: PoseDef = {
  pelvis: [-0.05, 0, 0], spine: [-0.22, 0, 0], chest: [-0.22, 0, 0], neck: [0.2, 0, 0], head: [0.15, 0, 0],
  upperArmR: [-2.7, 0, -0.25], foreArmR: [-1.3, 0, 0], handR: [-0.4, 0, 0],
};
const MINE_HIT: PoseDef = {
  pelvis: [0.25, 0, 0], spine: [0.45, 0, 0], chest: [0.35, 0, 0], neck: [-0.3, 0, 0], head: [-0.25, 0, 0],
  upperArmR: [-0.85, 0.25, 0.2], foreArmR: [-0.3, 0, 0], handR: [0.95, 0, 0],
  thighL: [-0.7, 0.1, 0.1], shinL: [0.85, 0, 0], footL: [-0.15, 0, 0], thighR: [0.1, -0.35, -0.14], shinR: [0.75, 0, 0], footR: [-0.6, 0, 0],
};
const REAP_KNEEL: PoseDef = {
  pelvis: [0.2, 0, 0], spine: [0.3, 0, 0], chest: [0.2, 0, 0], neck: [-0.25, 0, 0], head: [-0.2, 0, 0],
  thighL: [-1.25, 0.1, 0.12], shinL: [1.5, 0, 0], footL: [-0.25, 0, 0], thighR: [0.05, -0.2, -0.1], shinR: [1.55, 0, 0], footR: [0.3, 0, 0],
  upperArmL: [-1, 0, 0.1], foreArmL: [-0.5, 0, 0], fingersL: [0, 0, -1.1],
};
const REAP_UP: PoseDef = { chest: [0.2, -0.3, 0], upperArmR: [-0.6, 0, -0.7], foreArmR: [-1.3, 0, 0], handR: [0, 0, 0] };
const REAP_HIT: PoseDef = { chest: [0.25, 0.3, 0], upperArmR: [-1, 0.6, 0.45], foreArmR: [-0.4, 0, 0], handR: [0.6, 0, 0] };
const NAIL_UP: PoseDef = {
  spine: [0, -0.08, 0], chest: [-0.1, -0.15, 0], upperArmR: [-1.3, 0, -0.35], foreArmR: [-1.9, 0, 0], handR: [-0.35, 0, 0],
  upperArmL: [-0.9, 0, 0.15], foreArmL: [-0.7, 0, 0], fingersL: [0, 0, -1.2], neck: [0.05, 0, 0],
};
const NAIL_HIT: PoseDef = {
  spine: [0.1, 0.06, 0], chest: [0.15, 0.12, 0], upperArmR: [-1.1, 0, -0.05], foreArmR: [-0.55, 0, 0], handR: [0.75, 0, 0],
  upperArmL: [-0.9, 0, 0.15], foreArmL: [-0.7, 0, 0], fingersL: [0, 0, -1.2], neck: [-0.1, 0, 0],
};

// ---------- 싸움 ----------
/** 무기를 든 채 살피는 자세: 방패를 앞세우거나 긴 무기를 비껴 든다. */
const GUARD_SHIELD: PoseDef = {
  pelvis: [0.05, -0.3, 0], spine: [0.08, -0.05, 0], chest: [0.06, 0, 0], neck: [-0.05, 0.2, 0], head: [0, 0.12, 0],
  upperArmL: [-0.6, -0.9, 0.25], foreArmL: [-1.5, 0, 0], upperArmR: [0.1, 0, -0.25], foreArmR: [-1.2, 0, 0], handR: [0.2, 0, 0],
};
const GUARD_LONG: PoseDef = {
  pelvis: [0.05, -0.35, 0], spine: [0.08, -0.1, 0], chest: [0.06, -0.05, 0], neck: [-0.05, 0.25, 0], head: [0, 0.2, 0],
  upperArmR: [-0.2, 0, -0.3], foreArmR: [-1.1, 0, 0], handR: [0.5, 0, 0],
};
const BLOCK_SHIELD: PoseDef = {
  pelvis: [0.1, -0.35, 0], spine: [0.15, 0, 0], chest: [0.1, 0.05, 0], neck: [-0.1, 0.25, 0], head: [0.05, 0.1, 0],
  upperArmL: [-1.25, -0.9, 0.2], foreArmL: [-1.35, 0, 0], upperArmR: [0.3, 0, -0.35], foreArmR: [-1.4, 0, 0], handR: [0, 0, 0],
};
const BLOCK_LONG: PoseDef = {
  pelvis: [0.1, -0.2, 0], spine: [0.12, 0, 0], chest: [0.08, 0, 0],
  upperArmR: [-1.25, 0.2, -0.45], foreArmR: [-0.9, 0, 0], handR: [0.3, 0.9, 0],
};
type Strike = [up: PoseDef, hit: PoseDef, through: PoseDef];
/** 오른쪽에서 왼쪽으로 가로 베기 */
const SLASH_R: Strike = [
  { pelvis: [0, -0.2, 0], spine: [0, -0.2, 0], chest: [0, -0.4, 0], neck: [0, 0.35, 0], upperArmR: [-0.9, -0.4, -1], foreArmR: [-1.2, 0, 0], handR: [-0.2, 1.2, 0] },
  { pelvis: [0, 0.15, 0], spine: [0.08, 0.1, 0], chest: [0.08, 0.2, 0], neck: [0, -0.2, 0], upperArmR: [-1.35, 0.3, 0.2], foreArmR: [-0.25, 0, 0], handR: [0.55, 1.2, 0] },
  { pelvis: [0, 0.25, 0], spine: [0.08, 0.25, 0], chest: [0.08, 0.4, 0], neck: [0, -0.4, 0], upperArmR: [-1.2, 0.9, 0.75], foreArmR: [-0.6, 0, 0], handR: [0.5, 1.2, 0] },
];
/** 왼쪽에서 오른쪽으로 되받아 베기 */
const SLASH_L: Strike = [
  { pelvis: [0, 0.25, 0], spine: [0, 0.25, 0], chest: [0, 0.4, 0], neck: [0, -0.4, 0], upperArmR: [-1.2, 1, 0.8], foreArmR: [-1.5, 0, 0], handR: [0, -1.2, 0] },
  { pelvis: [0, -0.1, 0], spine: [0.08, -0.05, 0], chest: [0.08, -0.1, 0], neck: [0, 0.15, 0], upperArmR: [-1.4, 0, -0.2], foreArmR: [-0.2, 0, 0], handR: [0.5, -1.2, 0] },
  { pelvis: [0, -0.25, 0], spine: [0.05, -0.25, 0], chest: [0.05, -0.4, 0], neck: [0, 0.4, 0], upperArmR: [-1, -0.3, -1], foreArmR: [-0.4, 0, 0], handR: [0.4, -1.2, 0] },
];
/** 머리 위에서 내려치기 */
const CLEAVE: Strike = [
  { pelvis: [-0.05, 0, 0], spine: [-0.2, 0, 0], chest: [-0.2, -0.1, 0], neck: [0.2, 0, 0], upperArmR: [-2.6, 0, -0.3], foreArmR: [-1.2, 0, 0], handR: [-0.4, 0, 0] },
  { pelvis: [0.15, 0, 0], spine: [0.3, 0, 0], chest: [0.25, 0.1, 0], neck: [-0.25, 0, 0], upperArmR: [-1.05, 0.15, 0.1], foreArmR: [-0.25, 0, 0], handR: [0.9, 0, 0] },
  { pelvis: [0.2, 0, 0], spine: [0.4, 0, 0], chest: [0.3, 0.1, 0], neck: [-0.3, 0, 0], upperArmR: [-0.7, 0.15, 0.1], foreArmR: [-0.2, 0, 0], handR: [1, 0, 0] },
];
/** 창처럼 곧게 찌르기 */
const THRUST: Strike = [
  { pelvis: [0, -0.45, 0], spine: [0, -0.2, 0], chest: [0, -0.25, 0], neck: [0, 0.5, 0], head: [0, 0.3, 0], upperArmR: [0.5, 0, -0.5], foreArmR: [-1.7, 0, 0], handR: [0, 0, 0] },
  { pelvis: [0.1, 0.1, 0], spine: [0.15, 0.1, 0], chest: [0.12, 0.15, 0], neck: [-0.1, -0.2, 0], head: [0, -0.1, 0], upperArmR: [-1.35, 0.2, 0], foreArmR: [-0.15, 0, 0], handR: [0, 0, 0], thighL: [-0.75, 0.1, 0.1], shinL: [0.8, 0, 0], footL: [-0.05, 0, 0], thighR: [0.45, -0.35, -0.14], shinR: [0.15, 0, 0], footR: [-0.45, 0, 0] },
  { pelvis: [0.1, 0.05, 0], spine: [0.12, 0.05, 0], chest: [0.1, 0.1, 0], upperArmR: [-1.2, 0.2, 0], foreArmR: [-0.4, 0, 0], handR: [0, 0, 0] },
];
const SWINGS: Record<WeaponKind, Strike[]> = { blade: [SLASH_R, SLASH_L, CLEAVE], spear: [THRUST, THRUST, THRUST], cleaver: [SLASH_R, SLASH_L, CLEAVE], maul: [CLEAVE, SLASH_R], bow: [], gun: [] };

const BOW_ARM: PoseDef = {
  pelvis: [0, -0.9, 0], spine: [0, -0.2, 0], chest: [0, -0.2, 0], neck: [0, 0.65, 0], head: [0, 0.6, 0],
  upperArmL: [-1.57, 0, 1.5], foreArmL: [-0.05, 0, 0], fingersL: [0, 0, -1.5],
  thighL: [-0.1, 0.5, 0.25], shinL: [0.12, 0, 0], footL: [0, 0, -0.2], thighR: [0.05, -0.5, -0.22], shinR: [0.1, 0, 0], footR: [-0.1, 0, 0.18],
};
const BOW_NOCK: PoseDef = { upperArmR: [0, 2, -1.45], foreArmR: [-0.35, 0, 0], fingersR: [0, 0, 1.2] };
const BOW_DRAWN: PoseDef = { upperArmR: [0, 0.45, -1.5], foreArmR: [-2.3, 0, 0], fingersR: [0, 0, 1.2] };
const GUN_AIM: PoseDef = {
  pelvis: [0, -0.55, 0], spine: [0.05, -0.1, 0], chest: [0.05, -0.1, 0], neck: [0, 0.35, 0.1], head: [0, 0.35, 0.1],
  upperArmR: [-0.75, 0.3, -0.75], foreArmR: [-1.75, 0, 0], handR: [0, 0, 0],
  thighL: [-0.25, 0.3, 0.15], shinL: [0.3, 0, 0], footL: [-0.05, 0, 0], thighR: [0.15, -0.4, -0.18], shinR: [0.2, 0, 0], footR: [-0.35, 0, 0],
};
const SHOUT: PoseDef = {
  pelvis: [-0.05, 0, 0], spine: [-0.15, 0, 0], chest: [-0.2, 0, 0], neck: [-0.15, 0, 0], head: [-0.2, 0, 0],
  upperArmR: [-2.5, 0, -0.5], foreArmR: [-0.5, 0, 0], upperArmL: [-0.4, 0, 0.7], foreArmL: [-1, 0, 0], fingersL: [0, 0, -1.5],
};
const THROW_UP: PoseDef = { pelvis: [0, -0.35, 0], chest: [-0.1, -0.45, 0], neck: [0, 0.5, 0], upperArmR: [-1.6, -0.3, -1.1], foreArmR: [-1.7, 0, 0], upperArmL: [-1.2, 0, 0.3], foreArmL: [-0.3, 0, 0] };
const THROW_OUT: PoseDef = { pelvis: [0.1, 0.3, 0], chest: [0.25, 0.4, 0], neck: [-0.1, -0.4, 0], upperArmR: [-1.5, 0.3, 0.1], foreArmR: [-0.2, 0, 0], handR: [0.4, 0, 0.5], upperArmL: [0.3, 0, 0.3], foreArmL: [-0.8, 0, 0] };
const BASH: PoseDef = { pelvis: [0.1, -0.5, 0], spine: [0.2, -0.1, 0], chest: [0.15, 0, 0], neck: [-0.1, 0.4, 0], upperArmL: [-1.45, -0.8, 0.1], foreArmL: [-1, 0, 0], upperArmR: [0.4, 0, -0.4], foreArmR: [-1.2, 0, 0], thighL: [-0.8, 0.1, 0.1], shinL: [0.85, 0, 0], footL: [-0.05, 0, 0], thighR: [0.5, -0.35, -0.14], shinR: [0.15, 0, 0], footR: [-0.5, 0, 0] };
const STAGGER: PoseDef = {
  pelvis: [-0.15, 0.1, 0], spine: [-0.25, 0.1, 0], chest: [-0.2, 0.15, 0], neck: [-0.2, 0, 0.1], head: [-0.25, 0.1, 0.15],
  upperArmL: [0.3, 0, 0.9], foreArmL: [-0.8, 0, 0], upperArmR: [0.2, 0, -0.8], foreArmR: [-0.9, 0, 0],
  thighL: [-0.3, 0.1, 0.1], shinL: [0.55, 0, 0], footL: [-0.25, 0, 0], thighR: [0.45, -0.2, -0.1], shinR: [0.3, 0, 0], footR: [-0.6, 0, 0],
};
const DRINK: PoseDef = {
  spine: [-0.1, 0, 0], chest: [-0.12, 0, 0], neck: [-0.2, 0, 0], head: [-0.3, 0, 0],
  upperArmR: [-1.55, 0.7, 0.25], foreArmR: [-2.25, 0, 0], handR: [0, 0, -0.4], fingersR: [0, 0, 1.3], upperArmL: [0.1, 0, 0.25], foreArmL: [-0.5, 0, 0],
};
const TUCK: PoseDef = {
  pelvis: [0.5, 0, 0], spine: [0.6, 0, 0], chest: [0.5, 0, 0], neck: [0.4, 0, 0], head: [0.3, 0, 0],
  thighL: [-2, 0, 0.15], shinL: [2.2, 0, 0], thighR: [-1.9, 0, -0.15], shinR: [2.2, 0, 0],
  upperArmL: [-1, 0, 0.3], foreArmL: [-1.9, 0, 0], upperArmR: [-1, 0, -0.3], foreArmR: [-1.9, 0, 0],
};
const HOP: PoseDef = {
  pelvis: [0.15, 0, 0], spine: [0.2, 0, 0], thighL: [-0.9, 0, 0.3], shinL: [1.3, 0, 0], footL: [0.2, 0, 0], thighR: [-0.5, 0, -0.3], shinR: [1.2, 0, 0], footR: [0.3, 0, 0],
  upperArmL: [-0.3, 0, 0.8], foreArmL: [-1, 0, 0], upperArmR: [-0.3, 0, -0.8], foreArmR: [-1, 0, 0],
};
const DOWN: PoseDef = {
  spine: [-0.05, 0.1, 0], chest: [-0.05, 0.1, 0], neck: [0, 0.3, 0], head: [-0.1, 0.5, 0.1],
  upperArmL: [0, 0, 1.15], foreArmL: [-0.5, 0, 0], upperArmR: [0.1, 0, -0.95], foreArmR: [-0.3, 0, 0],
  thighL: [-0.2, 0.2, 0.22], shinL: [0.45, 0, 0], footL: [0.5, 0, 0], thighR: [0.02, -0.3, -0.25], shinR: [0.1, 0, 0], footR: [0.6, 0, 0],
};
const SEAT: PoseDef = {
  pelvis: [-0.05, 0, 0], spine: [0.05, 0, 0], thighL: [-1.25, 0, 0.5], shinL: [1.3, 0, 0], footL: [-0.1, 0, 0], thighR: [-1.25, 0, -0.5], shinR: [1.3, 0, 0], footR: [-0.1, 0, 0],
  upperArmL: [-0.55, 0, 0.15], foreArmL: [-1.15, 0, 0], fingersL: [0, 0, -1.4], upperArmR: [-0.55, 0, -0.15], foreArmR: [-1.15, 0, 0], fingersR: [0, 0, 1.4],
};
const PUSH: PoseDef = {
  pelvis: [0.15, 0, 0], spine: [0.2, 0, 0], chest: [0.1, 0, 0], neck: [-0.25, 0, 0],
  upperArmL: [-1.2, 0, 0.1], foreArmL: [-0.6, 0, 0], fingersL: [0, 0, -1.4], upperArmR: [-1.2, 0, -0.1], foreArmR: [-0.6, 0, 0], fingersR: [0, 0, 1.4],
};

/** 스킬마다 쓰는 몸짓의 갈래 */
const SKILL_MOVE: Record<SkillId, 'lunge' | 'bash' | 'spin' | 'slam' | 'flurry' | 'shout' | 'throw' | 'shoot'> = {
  dash: 'lunge', bash: 'bash', whirl: 'spin', pierce: 'lunge', sweep: 'spin', leap: 'slam', fan: 'shoot', backstep: 'shoot', longshot: 'shoot',
  cleave: 'spin', hook: 'lunge', frenzy: 'flurry', smash: 'slam', quake: 'slam', roar: 'shout', steady: 'shout', butt: 'bash', volley: 'shout',
  heavy: 'slam', wind: 'shout', harvest: 'spin', hammering: 'flurry', mend: 'shout', brace: 'shout', flask: 'throw', quick: 'shout', whet: 'shout',
};

/** 한 프레임에 몸짓을 정하는 값. hero.ts가 유닛의 상태에서 뽑아 준다. */
export interface Drive {
  /** 동작 이름. 바뀌면 지금 자세에서 부드럽게 넘어간다. */
  mode: string;
  /** 몸 기준으로 앞과 왼쪽으로 가는 빠르기(m/s), 도는 빠르기(rad/s) */
  fwd: number; side: number; turn: number;
  /** 동작의 진행: 준비 0~1, 맞힌 뒤 0~1 */
  wind: number; follow: number;
  /** 일하는 박자 0~1. 1이 되는 순간 내려친다. */
  beat: number;
  weapon: WeaponKind; step: number; skill: SkillId | null;
  /** 오른손에 든 것이 있는가, 왼손이 잡을 자루의 자리(없으면 null) */
  held: boolean; support: number | null;
  /** 무기를 들고 살피는 정도, 진 짐의 무게, 활시위를 당긴 정도 (모두 0~1) */
  ready: number; load: number; draw: number;
  /** 겨눈 높이(라디안)와 구르는 방향(몸 기준 앞, 왼쪽) */
  pitch: number; dodge: [number, number];
  /** 탈것에 앉은 높이. 0이면 타지 않았다. */
  seat: number;
  /** 방금 맞은 정도 0~1 */
  hurt: number;
  dt: number;
}

class Spring {
  x = 0; v = 0;
  step(to: number, stiff: number, damp: number, dt: number): number { this.v += ((to - this.x) * stiff - this.v * damp) * dt; this.x += this.v * dt; return this.x; }
}

const LID_OPEN = -0.92;
const wrap = (a: number) => a - Math.floor(a / TAU) * TAU;
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), e1 = new THREE.Euler();

export class Motion {
  /** 개발 중에 자세를 손으로 맞춰 보는 값 */
  static debug: { pose?: PoseDef; drive?: Partial<Drive> } | null = null;
  private shown = new Pose();
  private from = new Pose();
  private target = new Pose();
  private mode = '';
  private mix = 1;
  private fade = 0.16;
  private gait = 0;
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

  constructor(id: number) { this.seed = id * 7.13; this.clock = id; }
  private random(): number { this.seed = (this.seed * 9301 + 49297) % 233280; return this.seed / 233280; }

  update(rig: Rig, drive: Drive): void {
    const d = Motion.debug?.drive ? { ...drive, ...Motion.debug.drive } : drive, T = this.target, kind = d.mode.split(':')[0];
    this.clock += d.dt;
    T.v.fill(0);
    this.effort = 0;
    this.base(T, d);
    this.act(T, d, kind);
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
    rig.by.pelvis.position.y = REST.pelvis.y + (d.seat > 0 || kind === 'down' ? 0 : this.ground(s));
    this.sway(rig, d, kind);
    this.face(rig, d, kind);
    rig.root.parent?.updateMatrixWorld(true);
    if (s[AIM] > 0.01) this.aim(rig, d, s[AIM]);
    if (s[HOLD] > 0.01 && d.support !== null) this.grasp(rig, d.support, s[HOLD]);
  }

  /** 서기, 걷기, 달리기. 빠르기에 따라 저절로 넘어간다. */
  private base(P: Pose, d: Drive): void {
    const v = Math.hypot(d.fwd, d.side), move = ease(v, 0.2, 1.4), run = ease(v, 2.8, 5.2), sprint = ease(v, 6.4, 8), t = this.clock;
    const dirF = v > 0.05 ? d.fwd / v : 1, dirS = v > 0.05 ? d.side / v : 0, still = 1 - move;
    this.gait += d.dt * TAU * (0.95 + 0.115 * v) * move;
    const g = this.gait, lean = (lerp(0.04, 0.17, run) + 0.13 * sprint) * move * dirF + d.load * 0.1;
    P.to(IDLE, still);
    if (d.held) P.to(FIST, 1);
    // 숨쉬기와 무게 옮기기, 가끔 둘러보기
    const breath = Math.sin(t * 1.7), shift = Math.sin(t * 0.47), look = Math.sin(t * 0.23 + 1) * Math.sin(t * 0.37);
    P.add('chest', -0.018 * breath).add('shoulderL', 0, 0, 0.02 * breath).add('shoulderR', 0, 0, -0.02 * breath).add('upperArmL', 0, 0, 0.012 * breath).add('upperArmR', 0, 0, -0.012 * breath);
    P.add('pelvis', 0, 0, 0.022 * shift * still).add('spine', 0, 0, -0.02 * shift * still).add('head', 0.03 * shift * still, 0.3 * look * still * (1 - d.ready), 0);
    // 다리
    const stanceEnd = lerp(1.12, 0.82, run) * Math.PI, A = lerp(0.4, 0.74, run) + 0.14 * sprint, fold = lerp(0.95, 1.7, run) + 0.2 * sprint, push = lerp(0.75, 1, run), land = -0.22 * (1 - run * 0.6);
    for (const q of [1, -1]) {
      const s: Side = q > 0 ? 'L' : 'R', a = wrap(g + (q > 0 ? 0 : Math.PI)), on = a < stanceEnd, st = Math.min(1, a / stanceEnd), sw = clamp((a - stanceEnd) / (TAU - stanceEnd), 0, 1);
      const swing = (on ? lerp(-A, 0.8 * A, st) : lerp(0.8 * A, -A, ease(sw, 0, 0.9))) - lerp(0.02, 0.16, run);
      const knee = lerp(0.1, 0.3, run) + (on ? 0.18 * run * Math.sin(Math.PI * st) : fold * Math.sin(Math.PI * sw ** 0.8) ** 1.4);
      const foot = on ? lerp(land, 0, ease(st, 0, 0.22)) + push * ease(st, 0.58, 1) : lerp(lerp(push, 0.3, ease(sw, 0, 0.4)), land, ease(sw, 0.6, 1));
      P.add(`thigh${s}`, swing * dirF * move, 0, -A * 0.5 * Math.cos(a) * dirS * move).add(`shin${s}`, knee * move).add(`foot${s}`, (foot - swing * dirF - knee) * move).add(`toe${s}`, -Math.min(0.7, Math.max(0, foot)) * (on ? 1 : 0.3) * move);
    }
    // 몸통: 골반은 내딛는 다리를 따라 돌고 가슴은 반대로 돈다
    const c = Math.cos(g) * move * dirF, sn = Math.sin(g) * move, bank = clamp(-d.turn * 0.05 * (0.4 + run), -0.22, 0.22);
    P.add('pelvis', lean * 0.35, -0.13 * c, 0.05 * sn).add('spine', lean * 0.4, 0.11 * c, -0.04 * sn).add('chest', lean * 0.25, 0.13 * c, -0.03 * sn);
    P.add('neck', -lean * 0.35, -0.06 * c).add('head', -lean * 0.3, -0.05 * c);
    P.v[ROLL] += bank * move; P.v[Y] += run * move * 0.03 * Math.max(0, Math.sin(2 * g + 2.2));
    // 팔: 다리와 엇갈려 흔든다. 든 것이 있으면 덜 흔든다.
    const S = (lerp(0.32, 0.7, run) + 0.2 * sprint) * move * dirF, bend = lerp(0.3, 1.4, run) * move;
    for (const q of [1, -1]) {
      const s: Side = q > 0 ? 'L' : 'R', calm = q < 0 && d.held ? 0.45 : 1, a = q * S * Math.cos(g) * calm;
      P.add(`upperArm${s}`, a + 0.08 * run * move, -q * 0.22 * run * move, q * 0.07 * run * move).add(`foreArm${s}`, -bend - 0.3 * run * Math.max(0, -a));
    }
    if (d.load > 0) P.add('spine', 0.04 * d.load).add('upperArmL', -0.25 * d.load, 0, 0).add('foreArmL', -0.9 * d.load).add('upperArmR', -0.25 * d.load * (d.held ? 0 : 1)).add('foreArmR', -0.9 * d.load * (d.held ? 0 : 1));
    // 무기를 들고 살필 때
    if (d.ready > 0) {
      const long = d.weapon !== 'blade';
      P.to(long ? GUARD_LONG : GUARD_SHIELD, d.ready * (1 - 0.6 * run * move)).to(BRACE, d.ready * still * 0.7);
      if (long && d.weapon !== 'bow') P.v[HOLD] = d.ready;
    }
  }

  /** 지금 하는 일이나 싸움의 몸짓을 덧입힌다. */
  private act(P: Pose, d: Drive, kind: string): void {
    const still = 1 - ease(Math.hypot(d.fwd, d.side), 0.2, 1.4), w = d.wind, f = d.follow;
    if (kind === 'work') {
      const what = d.mode.split(':')[1], b = d.beat, lift = b < 0.62 ? ease(b, 0.06, 0.62) : 1, drop = b < 0.78 ? 0 : ((b - 0.78) / 0.22) ** 2, t = lift * (1 - drop);
      this.effort = Math.max(drop, 1 - ease(b, 0, 0.12));
      P.to(FIST).to(BRACE, still);
      if (what === 'chop') { P.between(CHOP_HIT, CHOP_UP, t); P.v[HOLD] = 1; }
      else if (what === 'mine') { P.between(MINE_HIT, MINE_UP, t); P.v[HOLD] = 1; }
      else if (what === 'reap') P.to(REAP_KNEEL, still).between(REAP_HIT, REAP_UP, t);
      else P.between(NAIL_HIT, NAIL_UP, t);
      // 내려친 순간 몸이 살짝 울린다
      const jolt = b < 0.14 ? Math.sin((b / 0.14) * Math.PI) : 0;
      P.add('chest', 0.05 * jolt).add('foreArmR', 0.12 * jolt).add('head', 0.04 * jolt);
    } else if (kind === 'swing' || kind === 'skill') {
      const move = d.skill ? SKILL_MOVE[d.skill] : null;
      P.to(FIST).to(BRACE, still);
      if (d.weapon === 'bow' && (!move || move === 'shoot')) this.shoot(P, d, f > 0 ? 0 : ease(w, 0, 0.85), f);
      else if (d.weapon === 'gun' && !move) this.fire(P, d, f);
      else if (move === 'spin') { // 크게 한 바퀴 돌며 휘두른다
        const turn = ease(w, 0.35, 1) * 0.55 + ease(f, 0, 0.7) * 0.45;
        this.strike(P, SLASH_R, Math.min(1, w * 1.3), f, d);
        P.v[YAW] = turn * TAU; P.to(BRACE, 0.6);
      } else if (move === 'slam') { // 뛰어올라 내려찍는다
        this.strike(P, CLEAVE, w, f, d);
        P.v[Y] += (d.skill === 'leap' ? 0.9 : 0.25) * Math.sin(Math.PI * ease(w, 0.1, 1)) * (f > 0 ? 0 : 1);
        P.to(MINE_HIT, ease(w, 0.85, 1) * (1 - ease(f, 0.4, 1)) * 0.8);
      } else if (move === 'flurry') { const n = w < 1 ? 0 : Math.min(3, Math.floor(f * 4)), u = w < 1 ? w : (f * 4) % 1; this.strike(P, n % 2 ? SLASH_L : SLASH_R, w < 1 ? w : 0.7 + u * 0.3, w < 1 ? 0 : u * 0.5, d); }
      else if (move === 'bash') { P.to(BASH, ease(w, 0.3, 1) * (1 - ease(f, 0.3, 1))); P.v[Z] += 0.25 * ease(w, 0.5, 1) * (1 - ease(f, 0.3, 1)); }
      else if (move === 'shout') { const up = ease(w, 0, 0.8) * (1 - ease(f, 0.5, 1)); P.to(SHOUT, up); this.effort = up; }
      else if (move === 'throw') { P.between(THROW_UP, THROW_OUT, f > 0 ? 1 : ease(w, 0.7, 1) ** 2, ease(w, 0, 0.5) * (1 - ease(f, 0.4, 1))); this.effort = ease(w, 0.7, 1) * (1 - f); }
      else {
        const set = SWINGS[d.weapon], strike = move === 'lunge' ? THRUST : set[Math.min(d.step, set.length - 1)] ?? SLASH_R;
        this.strike(P, strike, w, f, d);
        if (move === 'lunge' || strike === THRUST) { P.v[AIM] = ease(w, 0.5, 0.9) * (1 - ease(f, 0.5, 1)); P.v[Z] += 0.18 * ease(w, 0.7, 1) * (1 - ease(f, 0.2, 1)); }
      }
    } else if (kind === 'block') {
      const long = d.weapon !== 'blade';
      P.to(FIST).to(long ? BLOCK_LONG : BLOCK_SHIELD, 1).to(BRACE, still);
      if (long) P.v[HOLD] = 1;
    } else if (kind === 'aim') {
      if (d.weapon === 'gun') this.fire(P, d, 1); else this.shoot(P, d, d.draw, 0);
    } else if (kind === 'dodge') {
      const [df, ds] = d.dodge, t = w, air = Math.sin(Math.PI * t);
      if (Math.abs(df) > 0.6) { // 앞이나 뒤로 몸을 말아 구른다
        const turn = Math.sign(df) * TAU * ease(t, 0.05, 0.95), h = 0.45 * ease(t, 0, 0.2) * (1 - ease(t, 0.8, 1));
        P.to(TUCK, ease(t, 0, 0.25) * (1 - ease(t, 0.75, 1)));
        P.v[PITCH] = turn; P.v[Y] += h - h * Math.cos(turn); P.v[Z] += -h * Math.sin(turn);
      } else { P.to(HOP, air); P.v[ROLL] += -Math.sign(ds) * 0.45 * air; P.v[Y] += 0.12 * air; }
    } else if (kind === 'stagger') {
      const hit = Math.sin(Math.PI * Math.min(1, w * 1.15)) ** 0.6;
      P.to(STAGGER, hit); P.v[Z] -= 0.12 * hit; this.effort = hit;
    } else if (kind === 'drink') P.to(DRINK, ease(w, 0, 0.3) * (1 - ease(w, 0.75, 1)));
    else if (kind === 'down') { P.to(DOWN); P.v[PITCH] = -Math.PI / 2; P.v[Y] = 0.17; }
    else if (kind === 'ride') {
      if (d.mode === 'ride:horse') { P.to(SEAT); P.add('spine', 0.04 * Math.sin(this.clock * 9) * ease(Math.abs(d.fwd), 1, 6)); }
      else P.to(PUSH, 0.9);
      P.v[Y] = d.seat;
    }
  }

  /** 준비 자세로 당겼다가 맞히고, 지나쳐 흘린 뒤 돌아온다. */
  private strike(P: Pose, [up, hit, through]: Strike, w: number, f: number, d: Drive): void {
    if (f <= 0) P.to(up, ease(w, 0, 0.6)).between(up, hit, ((w - 0.7) / 0.3) ** 2, w > 0.7 ? 1 : 0);
    else P.between(hit, through, ease(f, 0, 0.35), 1 - ease(f, 0.4, 1));
    this.effort = f > 0 ? 1 - ease(f, 0, 0.5) : ease(w, 0.6, 1);
    if (d.support !== null) P.v[HOLD] = 1;
  }

  /** 활: 몸을 옆으로 돌려 왼팔을 뻗고 오른손으로 시위를 당긴다. */
  private shoot(P: Pose, d: Drive, draw: number, after: number): void {
    const on = 1 - ease(after, 0.5, 1);
    P.to(BOW_ARM, on).add('upperArmL', 0, 0, d.pitch * on).between(BOW_NOCK, BOW_DRAWN, after > 0 ? 1 - ease(after, 0, 0.12) * 0.25 : draw, on);
    P.v[AIM] = on;
    this.effort = draw * 0.6 * on;
  }

  /** 총: 어깨에 붙여 겨눈다. 쏜 직후에는 뒤로 밀린다. */
  private fire(P: Pose, d: Drive, after: number): void {
    const kick = after < 0.25 ? Math.sin((after / 0.25) * Math.PI) : 0;
    P.to(GUN_AIM, 1).add('chest', -0.1 * kick).add('upperArmR', 0.12 * kick).add('head', -0.05 * kick).add('spine', -d.pitch * 0.4).add('chest', -d.pitch * 0.4);
    P.v[AIM] = 1; P.v[HOLD] = 1; P.v[Z] -= 0.04 * kick;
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
    // 옷자락은 내디딘 다리에 밀려 앞뒤로 벌어진다
    const tl = s[at('thighL')], tr = s[at('thighR')];
    by.skirtF.rotation.set(Math.min(0, tl, tr) * 0.8, 0, 0); by.skirtB.rotation.set(Math.max(0, tl, tr) * 0.72 + wind * 0.15, 0, 0);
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
    if (t > this.gazeAt) { this.gazeAt = t + 0.8 + this.random() * 2.4; this.gaze = d.ready > 0.3 || this.effort > 0 ? [0, 0] : [(this.random() - 0.5) * 2, (this.random() - 0.5) * 2]; }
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
    q1.setFromEuler(e1.set(bow ? -Math.PI / 2 - d.pitch : -d.pitch, 0, 0));
    holder.getWorldQuaternion(q2).multiply(q1);
    grip.parent!.getWorldQuaternion(q1).invert().multiply(q2);
    grip.quaternion.slerp(q1, w);
    grip.updateMatrixWorld(true);
  }

  /** 왼손이 오른손에 든 자루를 잡도록 왼팔을 편다. 어깨와 팔꿈치 두 마디로 푼다. */
  private grasp(rig: Rig, support: number, w: number): void {
    const by = rig.by, upper = by.upperArmL, fore = by.foreArmL, parent = upper.parent!, a = 0.25, b = 0.29;
    const p = parent.worldToLocal(by.gripR.localToWorld(v1.set(0, 0, support))).sub(upper.position), len = p.length(), dist = clamp(len, 0.1, a + b - 0.004);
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
}
