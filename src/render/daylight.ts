import * as THREE from 'three';
import { dayPart } from '../sim/clock';
import { DAY } from '../sim/config';
import type { GameState } from '../sim/types';
import { MOOD } from './mood';
import { sky } from './sky';
import { tensionOf, weatherOf } from './weather';

/** 하루의 빛. at은 dayPart와 같은 0~1이다. sky는 지평선과 안개, top은 하늘 꼭대기의 색. 밤에도 적과 길이 보여야 하므로 너무 어둡게 하지 않는다. */
interface Key { at: number; sky: string; top: string; sun: string; power: number; up: string; down: string; fill: number; expose: number; stars: number }
const KEYS: Key[] = [
  { at: 0, sky: '#f4d3ae', top: '#7fa9cf', sun: '#ffd9a0', power: 2.7, up: '#dfe8f6', down: '#8a7a52', fill: 1.25, expose: 1.02, stars: 0 },
  { at: 0.12, sky: '#cfe2ea', top: '#5a9bd2', sun: '#fff0d2', power: 3.2, up: '#dcecff', down: '#8a7a52', fill: 1.4, expose: 1.02, stars: 0 },
  { at: 0.42, sky: '#d6e3e2', top: '#5f9ccb', sun: '#ffecc8', power: 3.2, up: '#dcecff', down: '#8a7a52', fill: 1.35, expose: 1.02, stars: 0 },
  { at: DAY.dusk - 0.04, sky: '#f3cd9c', top: '#7f9fc2', sun: '#ffc983', power: 2.9, up: '#e6dff0', down: '#87704f', fill: 1.2, expose: 1.02, stars: 0 },
  { at: DAY.dusk + 0.03, sky: '#e58f66', top: '#5d5f92', sun: '#ff9a5c', power: 2.1, up: '#b9a9cf', down: '#6d5a4c', fill: 1.1, expose: 1.04, stars: 0.1 },
  { at: DAY.night + 0.03, sky: '#2f4168', top: '#121c3a', sun: '#a9c4ff', power: 1.15, up: '#8494b8', down: '#3d4450', fill: 1.15, expose: 1.12, stars: 1 },
  { at: DAY.dawn - 0.05, sky: '#374b73', top: '#152145', sun: '#a9c4ff', power: 1.15, up: '#8494b8', down: '#3d4450', fill: 1.15, expose: 1.12, stars: 1 },
  { at: DAY.dawn + 0.01, sky: '#d6938a', top: '#56689c', sun: '#ffb27a', power: 1.7, up: '#b3b0d4', down: '#6d6250', fill: 1.15, expose: 1.05, stars: 0.15 },
  { at: 1, sky: '#f4d3ae', top: '#7fa9cf', sun: '#ffd9a0', power: 2.7, up: '#dfe8f6', down: '#8a7a52', fill: 1.25, expose: 1.02, stars: 0 },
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

  constructor(private scene: THREE.Scene, private sun: THREE.DirectionalLight, private hemi: THREE.HemisphereLight, private renderer: THREE.WebGLRenderer) { this.group.add(sky()); }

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
    back.getRGB(MOOD.uSky.value, THREE.SRGBColorSpace); top.getRGB(MOOD.uTop.value, THREE.SRGBColorSpace);
    // 싸우는 거리(70m쯤)는 어떤 날씨에도 흐려지지 않게 한다.
    const fog = this.scene.fog as THREE.Fog;
    fog.color.copy(back); fog.near = 105 - 25 * w.mist - 10 * w.rain; fog.far = 560 - 290 * w.mist - 110 * w.rain;

    const noon = Math.max(0, Math.min(1, (TINT[i].sun.b + (TINT[i + 1].sun.b - TINT[i].sun.b) * t - 0.15) / 0.45)) * (1 - night); // 이미 붉은 노을에는 붉은빛을 더하지 않는다.
    // 빛: 흐리면 해가 약해지는 대신 하늘이 고루 비춰 그늘이 옅어진다. 공방전에는 붉은 빛이 비낀다.
    this.sun.color.copy(TINT[i].sun).lerp(TINT[i + 1].sun, t).lerp(WAR_SUN, war * 0.8 * noon);
    this.hemi.color.copy(TINT[i].up).lerp(TINT[i + 1].up, t); this.hemi.groundColor.copy(TINT[i].down).lerp(TINT[i + 1].down, t);
    dull(this.hemi.color, gloom * 0.4, 0);
    this.hemi.intensity = mix(a.fill, b.fill) * (1 + (0.2 * gloom - 0.2 * w.rain - 0.24 * war) * (1 - night)); this.renderer.toneMappingExposure = mix(a.expose, b.expose);

    // 낮에는 해가 동쪽에서 서쪽으로 지나고, 밤에는 달이 같은 길을 지난다. 자리를 바꾸는 순간에는 빛을 잠깐 줄인다.
    const day = p < DAY.night || p >= DAY.dawn, span = DAY.night + 1 - DAY.dawn, q = day ? ((p >= DAY.dawn ? p - 1 : p) + 1 - DAY.dawn) / span : (p - DAY.night) / (DAY.dawn - DAY.night);
    const turn = (0.5 - Math.round(q * 400) / 400) * 2.3, high = 0.62 + 0.5 * Math.cos(turn), swap = Math.min(1, Math.min(q, 1 - q) * 22);
    this.sun.intensity = mix(a.power, b.power) * swap * (1 - (0.46 * gloom + 0.24 * w.rain) * (1 - night * 0.6)) * (1 - 0.26 * war * noon);
    this.sun.target.position.copy(look);
    this.sun.position.set(look.x + Math.sin(turn) * 48, look.y + 46 * high, look.z + 26);
    // 보이는 해는 빛보다 낮게 떠서 지평선에서 뜨고 진다.
    const swing = (0.5 - q) * 3.2;
    MOOD.uSunDir.value.set(Math.sin(swing), 0.03 + 0.82 * Math.max(0, Math.cos(swing)) ** 1.15, 0.42 + 0.2 * Math.cos(swing)).normalize();
    hue.copy(this.sun.color).multiplyScalar(swap); hue.getRGB(MOOD.uSunTint.value, THREE.SRGBColorSpace);

    const dt = this.last < 0 ? 0 : Math.min(0.5, Math.max(0, clock - this.last));
    this.last = clock;
    MOOD.uTime.value = clock; MOOD.uDrift.value += dt * (0.6 + w.wind * 2.4 + war);
    MOOD.uCloud.value = Math.min(1, w.cloud + (0.8 - w.cloud) * 0.8 * war * (w.cloud < 0.8 ? 1 : 0)); MOOD.uRain.value = w.rain; MOOD.uMist.value = w.mist; MOOD.uWind.value = w.wind;
    MOOD.uWet.value = Math.max(w.rain, Math.min(1, weatherOf(state, Math.max(0, time - 60)).rain * 0.85));
    MOOD.uNight.value = night; MOOD.uWar.value = war;
    MOOD.uShade.value = 0.26 * (1 - night) * Math.max(0, 1 - Math.abs(w.cloud - 0.4) * 1.9);
  }
}
