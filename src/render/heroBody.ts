import * as THREE from 'three';
import type { LookEra } from '../sim/era';
import type { FactionId, Job } from '../sim/types';
import { blend, ramp, shaded, SkinKit, type Paint, type Side } from './rig';
import { ball, ease, lerp, sweep, TAU, type P3 } from './sculpt';

// 주인공의 얼굴, 머리카락, 손. 이 게임을 위해 새로 디자인했다.
export const SKINS = ['#e6b48c', '#d79e74', '#c08660', '#f0c6a2', '#a66f4d'];
export const HAIRS = ['#33241d', '#5a3a26', '#7b4f2e', '#211c1e', '#94683c', '#8d8780'];

/**
 * 한 사람의 겉모습을 정하는 값. head, body, feet, cloak은 입은 장비의 단계(0이면 없음)이다.
 * era는 옛 세 시대 안의 값이다(굴뚝과 번갯불에서는 2). late는 그 뒤의 시대로, 1이 굴뚝이고 2가 번갯불이다.
 * late는 그 문명이 새 시대의 차림을 만들어 둔 때에만 켜진다(looks/types.ts의 tones). 없거나 0이면 큰길까지의 모습으로 그린다.
 */
export interface Look { faction: FactionId; job: Job; era: LookEra; late?: 0 | 1 | 2; skin: string; hair: string; head: number; body: number; feet: number; cloak: number; charm: string; /** 물들인 옷감의 색 */ dye?: string }
export const lookKey = (l: Look) => `${l.faction}|${l.job}|${l.era + (l.late ?? 0)}|${l.skin}|${l.hair}|${l.head}${l.body}${l.feet}${l.cloak}|${l.charm}|${l.dye ?? ''}`;

/** 옷과 장신구에 쓰는 색. 시대가 오르면 옷감은 선명해지고 쇠붙이는 뼈와 돌에서 청동, 강철로 바뀐다. */
export interface Pal {
  main: string; deep: string; accent: string; accent2: string;
  linen: string; hide: string; fur: string; leather: string; strap: string; wood: string;
  metal: string; metal2: string; /** 쇠붙이가 들어갈 재질 묶음. 첫불 시대에는 빛나지 않는다. */ shiny: number;
  scarf: string; gold: string;
}
const HEAD = new THREE.Vector3(0, 1.7, 0);
/** 머리 중심에서 본 방향으로 점을 찍는다. az는 앞에서 왼쪽으로 도는 각, el은 위로 드는 각 */
export const onHead = (az: number, el: number, r = 0.178): P3 => [Math.sin(az) * Math.cos(el) * r * 0.97, 1.705 + Math.sin(el) * r * 1.12, Math.cos(az) * Math.cos(el) * r - 0.004];
/** 머리 바깥쪽을 보는 방향. 머리카락 가닥의 넓은 면을 머리에 붙일 때 쓴다. */
export const outward = (p: THREE.Vector3) => p.clone().sub(HEAD).normalize();

/** 얼굴 앞면의 깊이. 눈가는 평평하게 다듬어 두 눈이 같은 곳을 보게 하고, 볼은 도톰하게 한다. */
export function faceZ(x: number, y: number): number {
  const v = (y - 1.7) / (y < 1.7 ? 1.15 : 1.1), t = Math.max(0, -v / 0.165), u = x / (0.95 * (1 - 0.2 * t * t)), ax = Math.abs(x);
  let z = Math.sqrt(Math.max(0, 0.165 ** 2 - u * u - v * v)) * (0.98 - 0.06 * t) + 0.02 * t;
  z = lerp(z, 0.149, (1 - ease(ax, 0.085, 0.125)) * Math.exp(-(((y - 1.704) / 0.05) ** 2)) * 0.85);
  z -= 0.005 * Math.exp(-(((ax - 0.06) / 0.04) ** 2 + ((y - 1.704) / 0.03) ** 2));
  return z + 0.006 * Math.exp(-(((ax - 0.085) / 0.045) ** 2 + ((y - 1.645) / 0.04) ** 2));
}
/** 얼굴 앞면 위의 점 */
export const onFace = (x: number, y: number, lift = 0): P3 => [x, y, faceZ(x, y) + lift];

/** 이마는 둥글고 턱으로 갈수록 좁아지는 머리 */
function skull(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.165, 32, 22).rotateY(Math.PI), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), z = p.getZ(i), t = Math.max(0, -y / 0.165), x = p.getX(i) * 0.95 * (1 - 0.2 * t ** 2), h = 1.7 + y * (y < 0 ? 1.15 : 1.1);
    p.setXYZ(i, x, h, z > 0 ? faceZ(x, h) : z * (1.06 - 0.22 * t));
  }
  g.computeVertexNormals();
  return g;
}

// 눈알은 옆으로 긴 알 모양이라 눈꺼풀이 그 위를 미끄러지듯 감긴다.
const EYE = { x: 0.06, y: 1.704, z: 0.121, wide: 0.042, r: 0.03 };
/** 눈알 겉면을 따라 붙는 둥근 조각. 눈동자와 눈부처에 쓴다. */
function eyeDisc(x0: number, y0: number, r: number, lift: number, seg = 14): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  const put = (x: number, y: number) => pos.push(x0 + x, EYE.y + y0 + y, EYE.z + lift + EYE.r * Math.sqrt(Math.max(0, 1 - (x / EYE.wide) ** 2 - ((y0 + y) / EYE.r) ** 2)));
  put(0, 0);
  for (let j = 1; j <= 3; j++) for (let i = 0; i < seg; i++) put((Math.cos((i / seg) * TAU) * r * j) / 3, (Math.sin((i / seg) * TAU) * r * j) / 3);
  for (let i = 0; i < seg; i++) {
    const n = (i + 1) % seg;
    idx.push(0, 1 + i, 1 + n);
    for (let j = 0; j < 2; j++) { const a = 1 + j * seg + i, b = 1 + j * seg + n; idx.push(a, a + seg, b + seg, a, b + seg, b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 얼굴, 귀, 목. 눈꺼풀과 눈동자, 눈썹은 따로 움직인다. */
export function face(k: SkinKit, look: Look): void {
  const skin = new THREE.Color(look.skin), blush = new THREE.Color('#e9836c'), dim = skin.clone().lerp(new THREE.Color('#8f4a38'), 0.34);
  const rosy = '#' + skin.clone().lerp(blush, 0.3).getHexString(), lip = '#' + skin.clone().lerp(new THREE.Color('#c9544f'), 0.5).getHexString();
  const flesh: Paint = (p, _n, out) => {
    const cheek = p.z > 0.05 ? Math.exp(-(((Math.abs(p.x) - 0.09) / 0.034) ** 2 + ((p.y - 1.648) / 0.026) ** 2)) : 0;
    out.copy(skin).lerp(blush, cheek * 0.42).lerp(dim, ease(p.y, 1.61, 1.5) * 0.6);
  };
  k.add(skull(), flesh, 'head');
  k.add(new THREE.CylinderGeometry(0.06, 0.07, 0.19, 12).translate(0, 1.5, 0), flesh, ramp('head', ['neck', 1.57, 0.03], ['chest', 1.46, 0.03]));
  // 코: 콧대는 낮게 묻고 코끝만 둥글게
  k.add(ball(0.0165, 0, 1.671, faceZ(0, 1.671) + 0.003, 1.05, 0.82, 0.9), look.skin, 'head').add(ball(0.015, 0, 1.693, faceZ(0, 1.693) - 0.002, 0.7, 1.8, 0.75), look.skin, 'head');
  k.add(ball(0.018, 0, 1.6595, faceZ(0, 1.66) - 0.004, 1.1, 0.5, 0.6, 8), rosy, 'head');
  for (const q of [-1, 1]) {
    const s: Side = q > 0 ? 'L' : 'R', x = q * EYE.x;
    k.add(ball(0.034, q * 0.158, 1.695, -0.008, 0.38, 1.05, 0.72, 9), look.skin, 'head').add(ball(0.019, q * 0.167, 1.695, -0.003, 0.35, 1, 0.7, 7), rosy, 'head');
    k.add(ball(EYE.r, x, EYE.y, EYE.z, EYE.wide / EYE.r, 1, 1, 14), shaded('#fbf8f1', p => ease(p.y, 1.706, 1.726) * 0.55, '#b3a199'), 'head');
    const iris = new THREE.Color('#8a5a36'), rim = new THREE.Color('#2a1a13'), glow = new THREE.Color('#c08a52');
    k.add(eyeDisc(x, 0, 0.0165, 0.0008), (p, _n, out) => out.copy(iris).lerp(glow, ease(p.y, 1.704, 1.69) * 0.55).lerp(rim, Math.max(ease(Math.hypot(p.x - x, p.y - EYE.y), 0.011, 0.0165), ease(p.y, 1.704, 1.72) * 0.7)), `eye${s}`);
    k.add(eyeDisc(x, 0, 0.0082, 0.0016, 10), '#15100e', `eye${s}`);
    k.add(eyeDisc(x + 0.0065, 0.008, 0.0048, 0.0024, 8), '#ffffff', `eye${s}`).add(eyeDisc(x - 0.006, -0.007, 0.0024, 0.0024, 6), '#fff1dc', `eye${s}`);
    // 윗눈꺼풀: 감은 모습으로 만들어 두고 뜰 때는 위로 돌려 올린다. 아랫단이 속눈썹이다.
    const lidAt = (from: number, to: number, r: number) => new THREE.SphereGeometry(r, 12, 8, from, to - from).rotateZ(Math.PI / 2).scale(EYE.wide / EYE.r, 1, 1).translate(x, EYE.y, EYE.z);
    k.add(lidAt(1.02, Math.PI + 0.5, EYE.r + 0.0012), shaded(look.skin, p => ease(p.y, 1.705, 1.69) * 0.6, rosy), `lid${s}`);
    k.add(lidAt(0.9, 1.05, EYE.r + 0.0018), '#3b2620', `lid${s}`);
    k.add(lidAt(-0.3, 0.977, EYE.r + 0.0008), shaded(look.skin, () => 0.35, rosy), 'head');
    k.add(sweep([onFace(q * 0.028, 1.75, 0.002), onFace(q * 0.06, 1.7585, 0.003), onFace(q * 0.094, 1.747, 0.003)], t => [0.0072 - t * 0.0035, 0.0045], 6, 8, outward), look.hair, `brow${s}`);
  }
  // 입: 끝이 살짝 올라간 윗입술과 도톰한 아랫입술
  k.add(sweep([-0.031, -0.015, 0, 0.015, 0.031].map(x => onFace(x, 1.626 + 0.008 * (x / 0.031) ** 2, 0.001)), t => 0.0026 + 0.002 * Math.sin(t * Math.PI), 6, 10), blend(lip, '#5a2a26', 0.45), 'head');
  k.add(ball(0.0145, 0, 1.6165, faceZ(0, 1.6165) - 0.006, 1.4, 0.5, 0.6, 10), lip, 'head');
}

/** 머리카락의 색. 정수리의 윤기와 아래쪽 그늘, 가닥의 결을 넣는다. */
export function hairPaint(look: Look): Paint {
  const base = new THREE.Color(look.hair), light = base.clone().lerp(new THREE.Color('#ffe9c4'), 0.34), dark = base.clone().multiplyScalar(0.55);
  return (p, n, out) => {
    const a = Math.atan2(p.x, p.z), streak = 0.5 + 0.5 * Math.sin(a * 23 + p.y * 50);
    out.copy(base).lerp(light, Math.exp(-(((p.y - 1.845) / 0.024) ** 2)) * (0.2 + 0.25 * streak) * (n.y > -0.1 ? 1 : 0.3));
    out.lerp(dark, ease(n.y, 0.25, -0.8) * 0.5 + (1 - streak) * 0.08);
  };
}
/** 두피에 붙는 머리 덩어리. 이마 선은 가운데가 높고 귀 앞으로 내려온다. 어떤 머리 모양이든 이것부터 씌운다. */
export function scalp(k: SkinKit, paint: Paint): void {
  const g = new THREE.SphereGeometry(0.178, 24, 16).rotateY(Math.PI), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), b = Math.abs(Math.atan2(x, z));
    const line = b < 1.15 ? THREE.MathUtils.lerp(0.092, 0.03, ease(b, 0.3, 1.1)) : THREE.MathUtils.lerp(0.03, -0.115, ease(b, 1.2, 1.85));
    const wave = 1 + 0.012 * Math.sin(b * 17);
    p.setXYZ(i, x * 0.975 * wave, Math.max(p.getY(i) * 1.12, line), (z > 0 ? z * 0.985 : z * 1.1) * wave);
  }
  g.computeVertexNormals();
  k.add(g.translate(0, 1.705, -0.004), paint, 'head');
}

/** 묶어 내린 머리. 앞머리와 옆머리는 모자를 써도 보인다. tie는 묶은 끈의 색 */
export function hair(k: SkinKit, look: Look, tie: string): void {
  const paint = hairPaint(look);
  scalp(k, paint);
  // 한쪽으로 쓸어 넘긴 앞머리
  [-0.92, -0.58, -0.22, 0.14, 0.5, 0.86].forEach((az, i) => {
    const tip = onHead(az - 0.1, 0.3 + (i % 2) * 0.05 + Math.abs(az) * 0.05, 0.181);
    k.add(sweep([onHead(az * 0.3 + 0.22, 1.12, 0.176), onHead(az * 0.75 + 0.1, 0.72, 0.192), tip], t => [0.036 * (1 - t) ** 0.7 + 0.004, 0.015 * (1 - t * 0.7)], 6, 7, outward), paint, 'head');
  });
  for (const q of [-1, 1]) { // 귀 앞으로 내려오는 옆머리
    k.add(sweep([onHead(q * 1.02, 0.5, 0.176), onHead(q * 1.0, 0.05, 0.186), onHead(q * 0.97, -0.3, 0.183), onHead(q * 0.9, -0.55, 0.176)], t => [0.021 * (1 - t * 0.75), 0.011 * (1 - t * 0.6)], 6, 8, outward), paint, 'head');
  }
  // 뒤로 묶은 꼬리
  const tail = ramp('head', ['tail0', 1.635, 0.02], ['tail1', 1.53, 0.04]);
  k.add(ball(0.075, 0, 1.685, -0.135, 1.2, 0.9, 0.8, 10), paint, 'head');
  k.add(sweep([[0, 1.66, -0.15], [0, 1.625, -0.225], [0, 1.54, -0.262], [0, 1.45, -0.25], [0, 1.385, -0.228]], t => [0.012 + 0.046 * Math.sin(Math.min(1, t * 1.5 + 0.18) * Math.PI) ** 0.7 * (1 - t * 0.55), 0.01 + 0.034 * Math.sin(Math.min(1, t * 1.5 + 0.18) * Math.PI) ** 0.7 * (1 - t * 0.6)], 9, 14, new THREE.Vector3(0, 0.3, -1)), paint, tail);
  k.add(new THREE.TorusGeometry(0.033, 0.0115, 6, 14).rotateX(-0.75).translate(0, 1.648, -0.178), tie, 'tail0');
  for (const q of [-1, 1]) k.add(sweep([[q * 0.018, 1.648, -0.2], [q * 0.05, 1.59, -0.24], [q * 0.058, 1.5, -0.235]], t => [0.013 * (1 - t * 0.3), 0.003], 4, 8, new THREE.Vector3(q * 0.4, 0.2, -1)), tie, ramp('tail0', ['tail1', 1.56, 0.03]));
}

/** 손등과 손바닥, 엄지와 그 밑의 두툼한 살, 길이가 다른 네 손가락. 손가락은 뿌리와 가운데 마디가 굵고 끝이 가늘며, 쥐었다 펼 수 있다. */
export function hands(k: SkinKit, skin: string): void {
  const dim = blend(skin, '#8f4a38', 0.25), warm = blend(skin, '#c4573f', 0.2);
  for (const q of [-1, 1]) {
    const s: Side = q > 0 ? 'L' : 'R', x = q * 0.262;
    // 손등은 둥글고 손바닥 쪽은 덜 부풀었다. 몸 쪽을 보는 손바닥에는 그늘이 진다.
    const palm = ball(0.043, 0, 0, 0, 0.6, 1, 0.92, 10), at = palm.getAttribute('position');
    for (let i = 0; i < at.count; i++) at.setX(i, at.getX(i) * (at.getX(i) * q > 0 ? 1.1 : 0.82));
    palm.computeVertexNormals();
    k.add(palm.translate(x + q * 0.002, 0.83, 0.004), shaded(skin, (_v, n) => Math.max(0, -n.x * q) * 0.45 + ease(n.y, 0.2, -0.9) * 0.2, dim), `hand${s}`);
    k.add(ball(0.019, x - q * 0.012, 0.842, 0.024, 0.75, 1.25, 1, 7), skin, `hand${s}`); // 엄지 밑의 살
    k.add(sweep([[x - q * 0.012, 0.853, 0.028], [x - q * 0.02, 0.826, 0.05], [x - q * 0.024, 0.8, 0.047]], t => 0.0134 - t * 0.0042 + 0.0012 * Math.exp(-(((t - 0.5) / 0.14) ** 2)), 6, 7), shaded(skin, v => ease(v.y, 0.812, 0.796) * 0.4, dim), `hand${s}`);
    [0.76, 0.94, 1, 0.9].forEach((len, i) => { // 새끼, 약지, 가운데, 집게
      const z = -0.03 + i * 0.0195, y = 0.808, thick = (t: number) => 0.0086 + 0.0026 * (1 - t) + 0.0022 * Math.exp(-((t / 0.16) ** 2)) + 0.0009 * Math.exp(-(((t - 0.52) / 0.1) ** 2));
      k.add(sweep([[x, y, z], [x - q * 0.002, y - 0.022 * len, z], [x - q * 0.007, y - 0.04 * len, z], [x - q * 0.014, y - 0.054 * len, z]], thick, 6, 7), shaded(skin, v => ease(v.y, 0.78, 0.75) * 0.5, dim), `fingers${s}`);
      k.add(ball(0.0092, x + q * 0.012, y + 0.004, z, 0.7, 1, 1, 5), warm, `hand${s}`); // 손등에 솟은 마디
    });
  }
}

