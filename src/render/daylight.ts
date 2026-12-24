import * as THREE from 'three';
import { dayPart } from '../sim/clock';
import { DAY } from '../sim/config';
import type { GameState } from '../sim/types';
import { seasonOf } from './hours';
import { momentAt, MOMENT_SECONDS, type Moment } from './moment';
import { MOOD } from './mood';
import { sky } from './sky';
import { tensionOf, weatherOf } from './weather';

/** 하루의 빛. at은 dayPart와 같은 0~1이다. sky는 지평선과 안개, top은 하늘 꼭대기의 색. 밤에도 적과 길이 보여야 하므로 너무 어둡게 하지 않는다. */
interface Key { at: number; sky: string; top: string; sun: string; power: number; up: string; down: string; fill: number; expose: number; stars: number }
const KEYS: Key[] = [
  // 아침: 낮은 금빛 해와 긴 그림자
  { at: 0, sky: '#f8d6a8', top: '#79abd8', sun: '#ffc582', power: 3.5, up: '#dfe6f8', down: '#8f7a50', fill: 1.12, expose: 1.03, stars: 0 },
  { at: 0.08, sky: '#e8e6d4', top: '#5a9bd6', sun: '#ffe2b4', power: 3.5, up: '#dce9ff', down: '#8c7b52', fill: 1.25, expose: 1.03, stars: 0 },
  // 한낮: 희고 센 빛, 짙푸른 하늘, 짧은 그림자
  { at: 0.18, sky: '#c6e2f2', top: '#3a86d0', sun: '#fff8ea', power: 3.35, up: '#d6e8f8', down: '#8a7e58', fill: 1.2, expose: 1.02, stars: 0 },
  { at: 0.38, sky: '#cae2ee', top: '#438cce', sun: '#fff5e0', power: 3.35, up: '#d8e8f8', down: '#8a7a52', fill: 1.2, expose: 1.02, stars: 0 },
  // 오후: 누렇게 기우는 빛
  { at: 0.5, sky: '#e9dfc2', top: '#689fc8', sun: '#ffdc9c', power: 3.4, up: '#e2e4f0', down: '#8c7850', fill: 1.24, expose: 1.02, stars: 0 },
  { at: DAY.dusk - 0.03, sky: '#f9c37c', top: '#7c92bd', sun: '#ffb25c', power: 3.4, up: '#dcd2ea', down: '#8a6c48', fill: 1.08, expose: 1.02, stars: 0 },
  // 해 질 녘: 불타는 지평선에서 보랏빛 어스름으로
  { at: DAY.dusk + 0.03, sky: '#f07c45', top: '#5c5290', sun: '#ff8a50', power: 2.8, up: '#b39cc8', down: '#75604f', fill: 1.28, expose: 1.04, stars: 0.06 },
  { at: DAY.night, sky: '#80587f', top: '#2b2f62', sun: '#c79bb4', power: 1.4, up: '#959ac0', down: '#504e58', fill: 1.5, expose: 1.08, stars: 0.45 },
  // 밤: 푸른 달빛
  { at: DAY.night + 0.045, sky: '#2c3e66', top: '#0f1937', sun: '#a9c4ff', power: 1.25, up: '#8494b8', down: '#3d4450', fill: 1.15, expose: 1.12, stars: 1 },
  { at: DAY.dawn - 0.05, sky: '#2f426c', top: '#111c3c', sun: '#a9c4ff', power: 1.25, up: '#8494b8', down: '#3d4450', fill: 1.15, expose: 1.12, stars: 1 },
  // 새벽: 푸른 어스름이 걷히고 분홍빛이 번진다
  { at: DAY.dawn - 0.008, sky: '#6a74a8', top: '#253468', sun: '#b9b4e6', power: 1, up: '#98a2cc', down: '#4c4e58', fill: 1.15, expose: 1.1, stars: 0.6 },
  { at: DAY.dawn + 0.02, sky: '#f0a092', top: '#6478b4', sun: '#ff9e78', power: 2.4, up: '#c4b6da', down: '#75654f', fill: 1.1, expose: 1.05, stars: 0.12 },
  { at: 1, sky: '#f8d6a8', top: '#79abd8', sun: '#ffc582', power: 3.5, up: '#dfe6f8', down: '#8f7a50', fill: 1.12, expose: 1.03, stars: 0 },
];
const TINT = KEYS.map(k => ({ sky: new THREE.Color(k.sky), top: new THREE.Color(k.top), sun: new THREE.Color(k.sun), up: new THREE.Color(k.up), down: new THREE.Color(k.down) }));
const C = (hex: string) => new THREE.Color(hex), EMBER = C('#d0603c'), SMOKE = C('#5b3c46'), EMBER_NIGHT = C('#6e2f2c'), SMOKE_NIGHT = C('#241726'), WAR_SUN = C('#ff8f55');
const grey = new THREE.Color(), hue = new THREE.Color();
/** 색을 잃고 어두워진 하늘빛 */
const dull = (c: THREE.Color, by: number, dark: number) => { const l = c.r * 0.3 + c.g * 0.59 + c.b * 0.11; c.lerp(grey.setRGB(l * 0.93, l * 0.98, l * 1.04), by).multiplyScalar(1 - dark); };

/** 해와 하늘, 안개, 별을 게임 시각과 날씨, 공방전에 맞춘다. */
export class Daylight {
  readonly group = new THREE.Group();
  /** 0(낮)~1(밤) */
  night = 0;
  private last = -1;
  private moment: (Moment & { from: number }) | null = null;

  constructor(private scene: THREE.Scene, private sun: THREE.DirectionalLight, private hemi: THREE.HemisphereLight, private renderer: THREE.WebGLRenderer) { this.group.add(sky()); }

  /** 하늘과 빛이 잠깐 달라지게 한다. 이미 이어지는 것이 있으면 새것으로 바꾼다. */
  play(m: Moment): void { this.moment = { ...m, from: Math.max(0, this.last) }; }

  /** time은 게임 시각, clock은 화면의 시계. look은 화면 가운데 땅. 그림자는 그 둘레만 만든다. */
  update(state: GameState, time: number, clock: number, look: THREE.Vector3): void {
    const p = dayPart(time), w = weatherOf(state, time), war = tensionOf(state, time);
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].at <= p) i++;
    const a = KEYS[i], b = KEYS[i + 1], raw = THREE.MathUtils.clamp((p - a.at) / (b.at - a.at), 0, 1), t = raw * raw * (3 - 2 * raw), mix = (x: number, y: number) => x + (y - x) * t;
    const night = (this.night = mix(a.stars, b.stars)), gloom = Math.max(0, w.cloud - 0.25) / 0.75, back = this.scene.background as THREE.Color, top = hue.copy(TINT[i].top).lerp(TINT[i + 1].top, t);
    back.copy(TINT[i].sky).lerp(TINT[i + 1].sky, t);
    dull(back, gloom * 0.75, w.rain * 0.24); dull(top, gloom * 0.8, w.rain * 0.12); top.lerp(back, gloom * 0.45 + w.mist * 0.3);
    back.lerp(grey.copy(EMBER).lerp(EMBER_NIGHT, night), war * 0.52); top.lerp(grey.copy(SMOKE).lerp(SMOKE_NIGHT, night), war * 0.62);
    // 시대가 바뀌는 순간: 숨을 죽였다가 빛이 터진다. 공방전 중에는 싸움을 가리지 않게 반만 보인다.
    if (this.moment && clock - this.moment.from > MOMENT_SECONDS) this.moment = null;
    const flash = momentAt(this.moment ? clock - this.moment.from : -1), much = (this.moment?.power ?? 1) * (1 - 0.5 * war), hush = flash.hush * much * 0.55 * (1 - night * 0.6), glow = flash.glow * much;
    if (this.moment) { MOOD.uMoment.value.set(this.moment.tint); MOOD.uRing.value.set(this.moment.at.x, this.moment.at.z, flash.ring); }
    MOOD.uGlow.value = glow;
    back.multiplyScalar(1 - hush).lerp(MOOD.uMoment.value, glow * 0.1); top.multiplyScalar(1 - hush * 1.15).lerp(MOOD.uMoment.value, glow * 0.05);
    back.getRGB(MOOD.uSky.value, THREE.SRGBColorSpace); top.getRGB(MOOD.uTop.value, THREE.SRGBColorSpace);
    // 싸우는 거리(70m쯤)는 어떤 날씨에도 흐려지지 않게 한다.
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(back); fog.near = 105 - 25 * w.mist - 10 * w.rain; fog.far = 560 - 290 * w.mist - 110 * w.rain;

    const noon = Math.max(0, Math.min(1, (TINT[i].sun.b + (TINT[i + 1].sun.b - TINT[i].sun.b) * t - 0.15) / 0.45)) * (1 - night); // 이미 붉은 노을에는 붉은빛을 더하지 않는다.
    // 빛: 흐리면 해가 약해지는 대신 하늘이 고루 비춰 그늘이 옅어진다. 공방전에는 붉은 빛이 비낀다.
    this.sun.color.copy(TINT[i].sun).lerp(TINT[i + 1].sun, t).lerp(WAR_SUN, war * 0.8 * noon).lerp(MOOD.uMoment.value, glow * 0.45);
    this.hemi.color.copy(TINT[i].up).lerp(TINT[i + 1].up, t); this.hemi.groundColor.copy(TINT[i].down).lerp(TINT[i + 1].down, t);
    dull(this.hemi.color, gloom * 0.4, 0);
    this.hemi.intensity = mix(a.fill, b.fill) * (1 + (0.2 * gloom - 0.2 * w.rain - 0.24 * war) * (1 - night)) * (1 - hush + glow * 0.12); this.renderer.toneMappingExposure = mix(a.expose, b.expose);

    // 낮에는 해가 동쪽에서 서쪽으로 지나고, 밤에는 달이 같은 길을 지난다. 자리를 바꾸는 순간에는 빛을 잠깐 줄인다.
    const day = p < DAY.night || p >= DAY.dawn, span = DAY.night + 1 - DAY.dawn, q = day ? ((p >= DAY.dawn ? p - 1 : p) + 1 - DAY.dawn) / span : (p - DAY.night) / (DAY.dawn - DAY.night);
    // 해는 낮게 떠서 높이 올랐다가 낮게 진다. 그림자가 아침에는 길게 눕고 한낮에는 발밑으로 모인다.
    const turn = (0.5 - Math.round(q * 1200) / 1200) * 2.7, arc = Math.max(0, Math.cos(turn * 1.1)), high = (day ? 0.36 : 0.62) + (day ? 0.74 : 0.42) * arc ** 0.8, swap = Math.min(1, Math.min(q, 1 - q) * 26);
    this.sun.intensity = mix(a.power, b.power) * swap * (1 - (0.46 * gloom + 0.24 * w.rain) * (1 - night * 0.6)) * (1 - 0.26 * war * noon) * (1 - hush * 1.2 + glow * 0.2);
    this.sun.target.position.copy(look);
    this.sun.position.set(Math.sin(turn), 0, 0.2 + 0.6 * Math.cos(turn)).normalize().setY(high).normalize().multiplyScalar(74).add(look);
    // 보이는 해는 같은 쪽에서 빛보다 낮게 떠서 지평선에서 뜨고 진다.
    MOOD.uSunDir.value.set(Math.sin(turn), 0, 0.2 + 0.6 * Math.cos(turn)).normalize().setY(-0.02 + 0.95 * arc ** 1.15).normalize();
    hue.copy(this.sun.color).multiplyScalar(swap); hue.getRGB(MOOD.uSunTint.value, THREE.SRGBColorSpace);

    const dt = this.last < 0 ? 0 : Math.min(0.5, Math.max(0, clock - this.last));
    this.last = clock;
    MOOD.uTime.value = clock; MOOD.uDrift.value += dt * (0.6 + w.wind * 2.4 + war);
    MOOD.uCloud.value = Math.min(1, w.cloud + (0.8 - w.cloud) * 0.8 * war * (w.cloud < 0.8 ? 1 : 0)); MOOD.uRain.value = w.rain; MOOD.uMist.value = w.mist; MOOD.uWind.value = w.wind;
    MOOD.uWet.value = Math.max(w.rain, Math.min(1, weatherOf(state, Math.max(0, time - 60)).rain * 0.85));
    MOOD.uNight.value = night; MOOD.uWar.value = war;
    const dawn = Math.max(0, 1 - Math.abs(p > 0.5 ? p - 1.005 : p + 0.005) / 0.07); // 새벽과 이른 아침에는 낮은 땅에 옅은 안개가 깔린다.
    MOOD.uMist.value = Math.max(w.mist, dawn * 0.5 * (1 - war));
    MOOD.uSeason.value.set(...seasonOf(state, time).turn);
    MOOD.uShade.value = 0.26 * (1 - night) * Math.max(0, 1 - Math.abs(w.cloud - 0.4) * 1.9);
  }
}
