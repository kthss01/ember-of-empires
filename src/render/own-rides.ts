import type { Vehicle } from '../sim/types';
import { reloadOf } from '../sim/vehicle';
import type { P3 } from './kit';
import { CANOE, canoe, floorAt, gunwale, PADDLE } from './rides/canoe';
import { CHARIOT, chariot } from './rides/chariot';
import { pouchAt, puller, PULLER, toggleAt } from './rides/puller';
import { tortoise } from './rides/tortoise';

// 문명마다 하나씩인 탈것: 거북 충차, 두 바퀴 전차, 줄당김 투석기, 통나무배. 앞은 z+.
// 모델은 rides/ 아래에 하나씩 있다. 여기는 그 넷을 모으고, 탄 사람이 서는 자리를 정한다.

export const OWN_RIDES = { chariot, tortoise, puller, canoe };
/** 땅에서 배를 메는 높이. 배의 밑이 머리 위(1.67)에 온다. */
export const CARRY = 1.62 + CANOE.draft;
/** 탄 사람이 서는 자리 [옆, 높이, 앞] */
export function ownSeat(v: Vehicle, id: number, afloat: boolean): P3 {
  const i = v.rider === id ? -1 : v.crew?.indexOf(id) ?? -1, side = i % 2 ? -1 : 1;
  if (v.type === 'chariot') return v.crew ? [i < 0 ? 0.25 : -0.25, CHARIOT.floor, -0.68] : [0, CHARIOT.floor, -0.66];
  if (v.type === 'tortoise') return i < 0 ? [-0.62, 0, -1.2] : i < 2 ? [side * 0.62, 0, -0.1] : [0.62, 0, -1.2];
  if (v.type === 'puller') return i < 0 ? [0, 0, -2.5] : [(i - 1) * 0.62, 0, 1.95]; // 모는 이는 뒤에서 돌 주머니를 붙들고, 나머지는 앞에서 줄을 잡는다
  // 통나무배: 물 위에서는 모는 이가 고물에서 노를 젓는다. 땅에서 혼자 멜 때는 배의 가운데를 받친다.
  // 모는 이는 고물에 서고, 같이 탄 이는 이물부터 꿇어앉는다(무릎이 0.4m 앞으로 나온다). 짐은 그 사이에 있다(CANOE.load).
  const z = !afloat && i < 0 && !v.crew?.length ? -0.1 : [-1.45, 1.2, -0.75, -0.15][i + 1];
  return [0, afloat ? floorAt(z) : 0, z];
}

/** 탄 사람의 몸짓. 주인공 모델(hero.ts)이 읽는다. */
export type Stance = 'drive' | 'hold' | 'push' | 'pull' | 'load' | 'kneel' | 'paddle' | 'lift' | 'walk';
export interface Aboard {
  stance: Stance;
  /** 두 손이 잡는 곳 [왼손, 오른손]. 탈것 기준이다(앞이 z+, 왼쪽이 x+, 탈것이 선 바닥이 0). 잡지 않는 손은 null */
  hands: [P3 | null, P3 | null];
  /** 손이 그 자리를 붙드는 정도와, 힘을 쓰는 정도(달리거나 밀거나 당길 때). 모두 0~1 */
  grip: number; effort: number;
  /** 탈것의 바닥을 딛고 섰는가. 그러면 걷지 않고 발을 땅에 맞추지 않는다. */
  deck: boolean;
}
const smooth = (x: number, a: number, b: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 줄당김 투석기의 장대가 돈 각. vehicles.ts의 sling과 같은 식이다. 그쪽을 바꾸면 여기도 바꾼다. */
export function pullerArm(v: Vehicle, now: number): number {
  const rest = PULLER.rest, up = 1.15, left = v.strikeAt === undefined ? -1 : v.strikeAt - now, down = smooth(reloadOf(v) - v.cooldown - 0.35, 0.5, 1.6);
  return left >= 0 ? (left < 0.16 ? rest + (up - rest) * (1 - left / 0.16) : rest - 0.05) : v.cooldown > 0 ? up + (rest - up) * down : rest;
}
/** 줄당김 투석기가 굴러가는 중인가. 그동안 줄을 당기던 이들은 줄을 놓고 앞장서 걷는다. */
const rolling = (v: Vehicle): boolean => Math.abs(v.speed) > 0.3;
/** 탄 사람이 보는 쪽(탈것이 보는 쪽에서 돈 각). 줄을 당기는 이들은 기계를 마주 본다. */
export const ownTurn = (v: Vehicle, id: number): number => (v.type === 'puller' && v.rider !== id && !rolling(v) ? Math.PI : 0);
/**
 * 탄 사람의 자세와 두 손이 갈 곳. now는 탈것을 그리는 시각과 같아야 손이 노와 줄을 놓치지 않는다. speed는 탈것이 가는 빠르기(m/s)
 * 노와 배의 흔들림은 vehicles.ts의 boat와 같은 식이다.
 */
export function aboard(v: Vehicle, id: number, afloat: boolean, now: number, speed: number): Aboard {
  const [sx, , sz] = ownSeat(v, id, afloat), i = v.rider === id ? -1 : v.crew?.indexOf(id) ?? -1, go = Math.min(1, Math.abs(speed) / 2);
  if (v.type === 'chariot') {
    // 모는 이는 앞 테에 걸친 고삐를 두 손으로 쥐고, 같이 탄 이는 제 쪽 옆 테를 잡는다.
    if (i < 0) return { stance: 'drive', hands: [[0.11, 1.47, -0.2], [-0.11, 1.47, -0.2]], grip: 1, effort: go, deck: true };
    const s = sx > 0 ? 1 : -1, rail: P3 = [s * 0.5, 1.37, sz + 0.14];
    return { stance: 'hold', hands: s > 0 ? [rail, null] : [null, rail], grip: 1, effort: go, deck: true };
  }
  if (v.type === 'tortoise') return { stance: 'push', hands: [[sx + 0.17, 1.18, sz + 0.42], [sx - 0.17, 1.18, sz + 0.42]], grip: 1, effort: go, deck: false }; // 0.42m 앞의 손잡이를 민다
  if (v.type === 'puller') {
    const a = pullerArm(v, now);
    if (i < 0) { // 장대가 치솟으면 주머니를 놓고, 다시 누우면 붙든다.
      const p = pouchAt(a), held = 1 - smooth(a, PULLER.rest + 0.06, PULLER.rest + 0.3);
      return { stance: 'load', hands: [[0.07, p[1] + 0.12, p[2] - 0.02], [-0.05, p[1] + 0.36, p[2] - 0.02]], grip: held, effort: 1 - held, deck: false };
    }
    if (rolling(v)) return { stance: 'walk', hands: [null, null], grip: 0, effort: 0, deck: false };
    // 기계를 마주 보므로 왼손이 x가 작은 쪽 손잡이를 잡는다. 손잡이가 무릎 아래로 내려가면 놓고, 다시 올라오면 잡는다.
    // 당겨 내려앉은 몸은 쏜 뒤 곧 일어나, 장대가 도로 누워 손잡이가 올라오기를 기다린다.
    const l = toggleAt(i * 2, a), r = toggleAt(i * 2 + 1, a), y = Math.min(l[1], r[1]), after = v.strikeAt === undefined && v.cooldown > 0 ? reloadOf(v) - v.cooldown - 0.35 : 0;
    return { stance: 'pull', hands: [l, r], grip: smooth(y, 0.45, 0.75), effort: Math.min(1 - smooth(y, 0.7, 1.3), 1 - smooth(after, 0.3, 0.9)), deck: false };
  }
  if (!afloat) { const y = CARRY + 0.05 - CANOE.draft; return { stance: 'lift', hands: [[sx + 0.21, y, sz + 0.06], [sx - 0.21, y, sz + 0.06]], grip: 1, effort: go, deck: false }; } // 배의 밑을 받쳐 든다
  if (i < 0) {
    const row = go, rx = Math.sin(now * 4.2) * 0.6 * row, rz = 0.18 + Math.max(0, Math.cos(now * 4.2)) * 0.25 * row, [px, py, pz] = CANOE.paddle, y = py + 0.02 + Math.sin(now * 1.6 + v.id) * 0.03;
    const on = (h: number): P3 => [px - h * Math.sin(rz), y + h * Math.cos(rz) * Math.cos(rx), pz + h * Math.cos(rz) * Math.sin(rx)];
    return { stance: 'paddle', hands: [on(PADDLE.low), on(PADDLE.top)], grip: row > 0.05 ? 1 : 0, effort: row, deck: true }; // 노는 왼쪽 뱃전 밖에 있다. 왼손이 자루를, 오른손이 손잡이 끝을 쥔다.
  }
  const [w, y] = gunwale(sz + 0.12);
  return { stance: 'kneel', hands: [[w - 0.02, y + 0.05, sz + 0.12], [0.02 - w, y + 0.05, sz + 0.12]], grip: 1, effort: 0, deck: true };
}
