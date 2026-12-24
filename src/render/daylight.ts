import * as THREE from 'three';
import { dayPart } from '../sim/clock';
import { DAY } from '../sim/config';

/** 하루의 빛. at은 dayPart와 같은 0~1이다. 밤에도 적과 길이 보여야 하므로 너무 어둡게 하지 않는다. */
interface Key { at: number; sky: string; sun: string; power: number; up: string; down: string; fill: number; expose: number; stars: number }
const KEYS: Key[] = [
  { at: 0, sky: '#f6d8b4', sun: '#ffd9a0', power: 2.7, up: '#dfe8f6', down: '#8a7a52', fill: 1.25, expose: 1.02, stars: 0 },
  { at: 0.12, sky: '#d9e6ea', sun: '#fff0d2', power: 3.2, up: '#dcecff', down: '#8a7a52', fill: 1.4, expose: 1.02, stars: 0 },
  { at: 0.42, sky: '#dfe5dc', sun: '#ffecc8', power: 3.2, up: '#dcecff', down: '#8a7a52', fill: 1.35, expose: 1.02, stars: 0 },
  { at: DAY.dusk - 0.04, sky: '#f3cfa2', sun: '#ffc983', power: 2.9, up: '#e6dff0', down: '#87704f', fill: 1.2, expose: 1.02, stars: 0 },
  { at: DAY.dusk + 0.03, sky: '#dd8f6c', sun: '#ff9a5c', power: 2.1, up: '#b9a9cf', down: '#6d5a4c', fill: 1.1, expose: 1.04, stars: 0.1 },
  { at: DAY.night + 0.03, sky: '#27375a', sun: '#a9c4ff', power: 1.15, up: '#8494b8', down: '#3d4450', fill: 1.15, expose: 1.12, stars: 1 },
  { at: DAY.dawn - 0.05, sky: '#2f4166', sun: '#a9c4ff', power: 1.15, up: '#8494b8', down: '#3d4450', fill: 1.15, expose: 1.12, stars: 1 },
  { at: DAY.dawn + 0.01, sky: '#c98a86', sun: '#ffb27a', power: 1.7, up: '#b3b0d4', down: '#6d6250', fill: 1.15, expose: 1.05, stars: 0.15 },
  { at: 1, sky: '#f6d8b4', sun: '#ffd9a0', power: 2.7, up: '#dfe8f6', down: '#8a7a52', fill: 1.25, expose: 1.02, stars: 0 },
];
const TINT = KEYS.map(k => ({ sky: new THREE.Color(k.sky), sun: new THREE.Color(k.sun), up: new THREE.Color(k.up), down: new THREE.Color(k.down) }));

/** 해와 하늘, 안개, 별을 게임 시각에 맞춘다. */
export class Daylight {
  readonly group = new THREE.Group();
  /** 0(낮)~1(밤) */
  night = 0;
  private stars: THREE.Points;

  constructor(private scene: THREE.Scene, private sun: THREE.DirectionalLight, private hemi: THREE.HemisphereLight, private renderer: THREE.WebGLRenderer) {
    const at: number[] = [], rnd = (n: number) => { const v = Math.sin(n * 91.7 + 13.1) * 43758.5453; return v - Math.floor(v); };
    for (let i = 0; i < 420; i++) { const a = rnd(i) * Math.PI * 2, y = 0.12 + rnd(i + 500) * 0.86, r = Math.sqrt(1 - y * y); at.push(Math.cos(a) * r * 400, y * 400, Math.sin(a) * r * 400); }
    const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    this.stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#eef3ff', size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.stars.frustumCulled = false; this.stars.renderOrder = -1;
    this.group.add(this.stars);
  }

  /** look은 화면 가운데 땅. 그림자는 그 둘레만 만든다. */
  update(time: number, look: THREE.Vector3, camera: THREE.Camera): void {
    const p = dayPart(time);
    let i = 0;
    while (i < KEYS.length - 2 && KEYS[i + 1].at <= p) i++;
    const a = KEYS[i], b = KEYS[i + 1], raw = THREE.MathUtils.clamp((p - a.at) / (b.at - a.at), 0, 1), t = raw * raw * (3 - 2 * raw), mix = (x: number, y: number) => x + (y - x) * t;
    (this.scene.background as THREE.Color).copy(TINT[i].sky).lerp(TINT[i + 1].sky, t);
    (this.scene.fog as THREE.Fog).color.copy(this.scene.background as THREE.Color);
    this.sun.color.copy(TINT[i].sun).lerp(TINT[i + 1].sun, t);
    this.hemi.color.copy(TINT[i].up).lerp(TINT[i + 1].up, t); this.hemi.groundColor.copy(TINT[i].down).lerp(TINT[i + 1].down, t);
    this.hemi.intensity = mix(a.fill, b.fill); this.renderer.toneMappingExposure = mix(a.expose, b.expose);
    this.night = mix(a.stars, b.stars);

    // 낮에는 해가 동쪽에서 서쪽으로 지나고, 밤에는 달이 같은 길을 지난다. 자리를 바꾸는 순간에는 빛을 잠깐 줄인다.
    const day = p < DAY.night || p >= DAY.dawn, span = DAY.night + 1 - DAY.dawn, q = day ? ((p >= DAY.dawn ? p - 1 : p) + 1 - DAY.dawn) / span : (p - DAY.night) / (DAY.dawn - DAY.night);
    const turn = (0.5 - Math.round(q * 400) / 400) * 2.3, high = 0.62 + 0.5 * Math.cos(turn), swap = Math.min(1, Math.min(q, 1 - q) * 22);
    this.sun.intensity = mix(a.power, b.power) * swap;
    this.sun.target.position.copy(look);
    this.sun.position.set(look.x + Math.sin(turn) * 48, look.y + 46 * high, look.z + 26);
    this.stars.visible = this.night > 0.02;
    if (this.stars.visible) { (this.stars.material as THREE.PointsMaterial).opacity = this.night * 0.9; this.stars.position.copy(camera.position); this.stars.rotation.y = time * 0.002; }
  }
}
