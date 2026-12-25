import * as THREE from 'three';
import type { SkillId, WeaponKind } from '../sim/types';
import { BONE_COUNT, BONE_INDEX, REST, type BoneName, type Rig, type Side } from './rig';
import { POSES as K, type PoseDef } from './heroPoses';
import { clamp, ease, lerp, TAU } from './sculpt';

// 주인공의 몸짓. 뼈마다 [x, y, z] 각도를 정한 자세를 섞어 만든다.
// 앞은 z+, 왼쪽은 x+. 팔다리는 x가 -면 앞으로 들리고, 무릎은 +, 팔꿈치는 -로 굽는다.
// 오른팔은 z가 -면 옆으로 벌어지고 왼팔은 +면 벌어진다.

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


// ---------- 일 ----------

// ---------- 싸움 ----------
type Strike = [up: PoseDef, hit: PoseDef, through: PoseDef];
const SLASH_R: Strike = [K.SLASH_R_UP, K.SLASH_R_HIT, K.SLASH_R_END];
const SLASH_L: Strike = [K.SLASH_L_UP, K.SLASH_L_HIT, K.SLASH_L_END];
const CLEAVE: Strike = [K.CLEAVE_UP, K.CLEAVE_HIT, K.CLEAVE_END];
const THRUST: Strike = [K.THRUST_UP, K.THRUST_HIT, K.THRUST_END];
const STROKES: Record<Drive['stroke'], Strike> = { left: SLASH_R, right: SLASH_L, thrust: THRUST, slam: CLEAVE };


/** 스킬마다 쓰는 몸짓의 갈래 */
const SKILL_MOVE: Record<SkillId, 'lunge' | 'bash' | 'spin' | 'slam' | 'flurry' | 'shout' | 'throw' | 'shoot'> = {
  dash: 'lunge', bash: 'bash', whirl: 'spin', pierce: 'lunge', sweep: 'spin', leap: 'slam', fan: 'shoot', backstep: 'shoot', longshot: 'shoot',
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
  /** 다시 재는 법. ball은 화약을 붓고 다지고, mag는 탄창을 갈고, each는 총알을 하나씩 넣는다. */
  way?: 'ball' | 'mag' | 'each';
  /** 방금 쏜 총의 반동이 몸에 남은 정도 0~1.2 */
  kick?: number;
  /** 낮은 것 뒤에 숙이거나(1) 받침을 세우고 무릎을 꿇은(0.7) 정도 */
  low?: number;
  /** 일하는 박자 0~1. 1이 되는 순간 내려친다. */
  beat: number;
  weapon: WeaponKind; step: number; skill: SkillId | null;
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
  /** 방금 맞은 정도 0~1 */
  hurt: number;
  dt: number;
}

class Spring {
  x = 0; v = 0;
  step(to: number, stiff: number, damp: number, dt: number): number { this.v += ((to - this.x) * stiff - this.v * damp) * dt; this.x += this.v * dt; return this.x; }
}

const LID_OPEN = -0.92;
/** 손아귀가 쥔 것을 앞으로 기울인 정도 */
const GRIP = 0.35;
/** 탄창을 갈 때 총을 세우고, 오른쪽으로 틀고, 눕히는 각도. 뒤에서 보아도 총의 옆이 보인다. */
const TILT = [-0.55, -0.6, -0.5];
/** 꽂을대로 다지는 총은 더 세우되, 몸에 가리지 않게 오른쪽으로 기울인다. */
const TILT_BALL = [-0.95, -0.95, -0.2];
/** 탄창이 들어가는 자리와, 탄창을 빼며 왼손이 총에서 멀어지는 길이(m). 총의 아래쪽으로 곧게 빼야 몸에 가리지 않는다. */
export const WELL = 0.16, FETCH = 0.17;
const wrap = (a: number) => a - Math.floor(a / TAU) * TAU;
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), m1 = new THREE.Matrix4(), m2 = new THREE.Matrix4(), e1 = new THREE.Euler(), e2 = new THREE.Euler(0, 0, 0, 'YXZ');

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
  private tilt = [0, 0, 0];
  /** 왼손이 탄창 자리로 간 정도와 허리춤으로 내려간 정도 0~1 */
  private reachIn = 0;
  private well = WELL;
  reachDown = 0;

  constructor(id: number) { this.seed = id * 7.13; this.clock = id; }
  private random(): number { this.seed = (this.seed * 9301 + 49297) % 233280; return this.seed / 233280; }

  update(rig: Rig, drive: Drive): void {
    const d = Motion.debug?.drive ? { ...drive, ...Motion.debug.drive } : drive, T = this.target, kind = d.mode.split(':')[0];
    this.clock += d.dt;
    T.v.fill(0);
    this.effort = 0;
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
    const fill = kind === 'reload', tilt = d.way === 'ball' ? TILT_BALL : TILT, ease14 = Math.min(1, d.dt * 14);
    this.tilt.forEach((x, i) => { this.tilt[i] += ((fill ? tilt[i] : 0) - x) * ease14; });
    if (!fill) this.reachDown = this.reachIn = 0;
    if (s[AIM] > 0.01) this.aim(rig, d, s[AIM]);
    if (s[HOLD] > 0.01 && d.support !== null) this.grasp(rig, lerp(d.support, this.well, this.reachIn), s[HOLD], fill && d.way === 'ball' ? 0 : this.reachIn * 0.12 + this.reachDown * FETCH);
  }

  /** 서기, 걷기, 달리기. 빠르기에 따라 저절로 넘어간다. */
  private base(P: Pose, d: Drive): void {
    const v = Math.hypot(d.fwd, d.side), move = ease(v, 0.2, 1.4), run = ease(v, 2.8, 5.2), sprint = ease(v, 6.4, 8), t = this.clock;
    const dirF = v > 0.05 ? d.fwd / v : 1, dirS = v > 0.05 ? d.side / v : 0, still = 1 - move;
    this.gait += d.dt * TAU * (0.95 + 0.115 * v) * move;
    const g = this.gait, lean = (lerp(0.04, 0.17, run) + 0.13 * sprint) * move * dirF + d.load * 0.1;
    P.to(K.IDLE, still);
    P.v[at('gripR')] = P.v[at('gripL')] = GRIP;
    if (d.held) P.to(K.FIST, 1);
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
      const long = d.weapon !== 'blade', bow = d.weapon === 'bow';
      P.to(bow ? K.GUARD_BOW : long ? K.GUARD_LONG : K.GUARD_SHIELD, d.ready * (1 - 0.6 * run * move)).to(K.BRACE, d.ready * still * 0.7);
      if (long && !bow && d.support !== null) P.v[HOLD] = d.ready;
    }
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
      const move = d.skill ? SKILL_MOVE[d.skill] : null, g = d.after, shooter = (d.weapon === 'bow' || d.weapon === 'gun') && !d.club;
      P.to(K.FIST).to(K.BRACE, still);
      if (shooter && (!move || move === 'shoot')) { if (d.weapon === 'gun') this.fire(P, d, g); else this.shoot(P, d, g > 0 ? 1 : ease(w, 0, 0.85), g); }
      else if (d.skill && SIDEWAYS[d.skill]) this.strike(P, SIDEWAYS[d.skill] === 'left' ? SLASH_L : SLASH_R, w, d.sweep, f, d);
      else if (d.skill === 'wheel') { // 창을 눕혀 잡고 제자리에서 두 바퀴 돈다
        this.strike(P, SLASH_R, w, d.nth ? 1 : ease(d.sweep, 0, 0.3), f, d); P.v[YAW] = d.sweep * TAU; P.to(K.BRACE, 0.6);
      } else if (move === 'spin') { // 크게 한 바퀴 돌며 휘두른다
        this.strike(P, SLASH_R, w, d.sweep, f, d);
        P.v[YAW] = (ease(w, 0.5, 1) * 0.2 + d.sweep * 0.65 + ease(f, 0, 0.5) * 0.15) * TAU; P.to(K.BRACE, 0.6);
      } else if (move === 'slam') { // 뛰어올라 내려찍는다
        this.strike(P, CLEAVE, w, d.sweep, f, d);
        P.v[Y] += (d.skill === 'leap' ? 0.9 : 0.25) * Math.sin(Math.PI * ease(w, 0.1, 1)) * (g > 0 ? 0 : 1);
        P.to(K.MINE_HIT, d.sweep * (1 - ease(f, 0.4, 1)) * 0.8);
      } else if (move === 'flurry' && d.nth !== undefined) { // 규칙이 세는 번째와 진행을 그대로 따른다
        const n = d.nth, thorn = d.skill === 'thorns';
        this.strike(P, thorn ? THRUST : n % 2 ? SLASH_L : SLASH_R, n ? 1 : w, thorn && d.back !== undefined ? 1 - ease(d.back, 0, 0.8) : d.sweep, f, d);
        if (thorn) P.v[AIM] = ease(w, 0.6, 1) * (1 - ease(f, 0.3, 0.9));
      } else if (move === 'flurry') { // 좌우로 잇달아 벤다
        const n = Math.min(3, Math.floor(g * 4)), u = g * 4 - n;
        if (g <= 0) this.strike(P, SLASH_R, w, 0, 0, d); else this.strike(P, n % 2 ? SLASH_L : SLASH_R, 1, ease(u, 0.25, 0.8), n === 3 ? ease(u, 0.8, 1) : 0, d);
      } else if (move === 'bash') { const on = ease(w, 0.3, 1) * (1 - ease(g, 0.35, 1)); P.to(K.BASH, on); P.v[Z] += 0.25 * ease(w, 0.5, 1) * (1 - ease(g, 0.35, 1)); this.effort = on; }
      else if (move === 'shout') { const up = ease(w, 0, 0.8) * (1 - ease(g, 0.5, 1)); P.to(K.SHOUT, up); this.effort = up; }
      else if (move === 'throw') { P.between(K.THROW_UP, K.THROW_OUT, g > 0 ? 1 : ease(w, 0.7, 1) ** 2, ease(w, 0, 0.5) * (1 - ease(g, 0.4, 1))); this.effort = ease(w, 0.7, 1) * (1 - g); }
      else {
        const thrust = move === 'lunge' || d.stroke === 'thrust';
        this.strike(P, thrust ? THRUST : STROKES[d.stroke], w, d.sweep, f, d);
        if (thrust) { P.v[AIM] = ease(w, 0.6, 1) * (1 - ease(f, 0.3, 0.9)); P.v[Z] += 0.16 * d.sweep * (1 - ease(f, 0.2, 1)); }
      }
    } else if (kind === 'block') {
      const long = d.weapon !== 'blade';
      P.to(K.FIST).to(long ? K.BLOCK_LONG : K.BLOCK_SHIELD, 1).to(K.BRACE, still);
      if (long) P.v[HOLD] = 1;
    } else if (kind === 'aim') {
      if (d.weapon === 'gun') this.fire(P, d, 1); else this.shoot(P, d, d.draw, 0);
    } else if (kind === 'reload') { // 총을 세워 들고 꽂을대로 다진다
      if (d.way === 'mag' || d.way === 'each') { this.refill(P, d); return; }
      const r = d.reload ?? 0, ram = Math.sin(r * TAU * 5) * ease(r, 0.25, 0.4) * (1 - ease(r, 0.8, 0.9));
      // 화약 접시(처음)에서 총열 위쪽으로 손을 옮겨 다지고, 다시 자루로 돌아온다.
      P.to(K.FIST).to(K.GUARD_LONG).to({ upperArmR: [0.05, 0.6, -0.15], foreArmR: [-1.35, -0.45, 0], fingersL: [0, 0, -1.3] }).add('spine', 0.06 + 0.05 * ram, -0.25).add('chest', 0.05 + 0.07 * ram, -0.35).add('neck', 0.08, 0.35).add('head', 0.12 + 0.05 * ram, 0.05).add('upperArmR', 0.08 * ram);
      this.well = lerp(WELL, 0.5 + 0.13 * ram, ease(r, 0.18, 0.28) * (1 - ease(r, 0.82, 0.92))); this.reachIn = ease(r, 0, 0.1) * (1 - ease(r, 0.92, 1));
      P.v[HOLD] = 1; P.v[AIM] = 1; P.v[Y] -= 0.015 * ram;
    } else if (kind === 'throw') { // 뒤로 젖혔다가 온몸으로 던진다
      const g = d.after, up = ease(w, 0, 0.6), on = up * (1 - ease(g, 0.5, 1)), out = g > 0 ? 1 : ease(w, 0.75, 1) ** 2;
      P.to(K.FIST).to(K.BRACE, still).between(K.THROW_UP, K.THROW_OUT, out, on).add('spine', (0.22 * out - 0.12) * on).add('pelvis', 0, 0.2 * out * on);
      P.v[Z] += (0.12 * out - 0.05) * on; this.effort = on;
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
      else P.to(K.PUSH, 0.9);
    }
  }

  /** 치켜들었다가(w) 무기가 길을 지나고(s) 거둔다(f). 무기가 지나는 때는 규칙이 맞았다고 세는 때와 같다. */
  private strike(P: Pose, [up, hit, through]: Strike, w: number, s: number, f: number, d: Drive): void {
    if (s <= 0) P.to(up, ease(w, 0, 0.8));
    else if (s < 0.5) P.between(up, hit, s * 2);
    else P.between(hit, through, s * 2 - 1, 1 - ease(f, 0.25, 1));
    this.effort = s > 0 ? 1 - ease(f, 0, 0.6) : ease(w, 0.5, 1);
    if (d.support !== null) P.v[HOLD] = 1;
  }

  /** 활: 화살을 메긴 자세에서 몸을 옆으로 돌리며 시위를 당긴다. 놓은 뒤에는 잠깐 그대로 있다가 푼다. */
  private shoot(P: Pose, d: Drive, draw: number, after: number): void {
    const on = 1 - ease(after, 0.5, 1), pull = after > 0 ? 1 - ease(after, 0, 0.1) * 0.15 : draw;
    P.between(K.BOW_NOCK, K.BOW_DRAWN, pull, on).add('upperArmL', 0, 0, d.pitch * on * pull);
    P.v[AIM] = on;
    this.effort = draw * 0.6 * on;
  }

  /** 총: 어깨에 붙여 겨눈다. 쏜 직후에는 뒤로 밀린다. */
  private fire(P: Pose, d: Drive, after: number): void {
    const kick = after < 0.25 ? Math.sin((after / 0.25) * Math.PI) : 0;
    P.to(K.GUN_AIM, 1).add('chest', -0.1 * kick).add('upperArmR', 0.12 * kick).add('head', -0.05 * kick).add('spine', -d.pitch * 0.4).add('chest', -d.pitch * 0.4);
    P.v[AIM] = 1; P.v[HOLD] = 1; P.v[Z] -= 0.04 * kick;
  }

  /** 탄창을 갈거나 총알을 하나씩 넣는다. 왼손이 총에서 떨어져 허리춤에 다녀오고, 끼우는 순간 온몸이 받는다. */
  private refill(P: Pose, d: Drive): void {
    const r = d.reload ?? 0, one = d.way === 'each', away = one ? ease(r, 0, 0.18) * (1 - ease(r, 0.42, 0.62)) : ease(r, 0.12, 0.24) * (1 - ease(r, 0.48, 0.62));
    const push = one ? Math.sin(Math.PI * ease(r, 0.55, 0.85)) : Math.sin(Math.PI * ease(r, 0.58, 0.74)), rack = one ? 0 : Math.sin(Math.PI * ease(r, 0.78, 0.96)), dip = one ? 0.6 : ease(r, 0, 0.14) * (1 - ease(r, 0.86, 1));
    P.to(K.FIST).to(K.GUARD_LONG).add('neck', 0.12 * dip).add('head', 0.24 * dip, 0.1 * dip).add('chest', 0.08 * dip);
    P.to({ upperArmR: [-0.75, 0.75, -0.1], foreArmR: [-1.75, -0.45, 0], fingersL: [0, 0, -1.3] }).add('spine', 0, -0.25).add('chest', 0, -0.35).add('neck', 0, 0.35);
    this.reachIn = one ? 1 : ease(r, 0.02, 0.12) * (1 - ease(r, 0.78, 0.9)); this.reachDown = away; this.well = WELL;
    P.add('chest', 0.07 * push, -0.1 * push).add('spine', 0.05 * push).add('upperArmR', -0.14 * push + 0.3 * rack, 0, -0.12 * rack).add('foreArmR', -0.3 * rack).add('chest', -0.05 * rack, -0.16 * rack).add('pelvis', 0, 0.06 * rack);
    P.v[Y] -= 0.02 * push; P.v[HOLD] = 1; P.v[AIM] = 1;
  }
  /** 총의 반동. 어깨에서 받아 가슴, 허리, 무릎까지 차례로 밀린다. */
  private jolt(P: Pose, k: number): void {
    P.add('shoulderR', 0, 0.12 * k).add('upperArmR', 0.16 * k, 0, -0.05 * k).add('foreArmR', -0.12 * k).add('chest', -0.14 * k, -0.12 * k).add('spine', -0.07 * k, -0.04 * k).add('pelvis', -0.04 * k, -0.05 * k);
    P.add('neck', 0.08 * k).add('head', 0.05 * k, 0.05 * k, 0.04 * k).add('thighR', 0.1 * k).add('shinR', 0.12 * k).add('shinL', 0.09 * k);
    P.v[Z] -= 0.075 * k; P.v[Y] -= 0.012 * k;
  }
  /** 오른 무릎을 꿇고 앉는다. 숨을 때는 고개까지 낮춘다. */
  private crouch(P: Pose, k: number, aiming: boolean): void {
    P.to({ thighL: [-1.45, 0.15, 0.08], shinL: [1.5, 0, 0], footL: [-0.05, 0, 0], thighR: [-0.12, -0.2, -0.08], shinR: [1.75, 0, 0], footR: [0.5, 0, 0] }, k);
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
    const [x, y, z] = this.tilt;
    q1.setFromEuler(bow ? e1.set(-Math.PI / 2 - d.pitch, 0, 0) : e2.set(-d.pitch - 0.11 * (d.kick ?? 0) + x, y, z));
    holder.getWorldQuaternion(q2).multiply(q1);
    grip.parent!.getWorldQuaternion(q1).invert().multiply(q2);
    grip.quaternion.slerp(q1, w);
    grip.updateMatrixWorld(true);
  }

  /** 왼손이 오른손에 든 자루를 잡도록 왼팔을 편다. 어깨와 팔꿈치 두 마디로 푼다. */
  private grasp(rig: Rig, support: number, w: number, under = 0): void {
    const by = rig.by, upper = by.upperArmL, fore = by.foreArmL, parent = upper.parent!, a = 0.25, b = 0.29;
    const at = by.gripR.localToWorld(v1.set(0, -under, support));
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
}
