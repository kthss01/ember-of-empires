import * as THREE from 'three';
import { BUILDINGS, CAMPS, ERA_NAMES, FACTIONS, UPGRADE } from '../sim/config';
import type { BuildingType, Era, FactionId, VehicleType } from '../sim/types';
import { buildingModel, extraModel } from './architecture';
import { sizeOf } from './builds/sizes';
import { campLook } from './camps';
import type { Spot } from './kit';
import { glowing, Life, steady, swaying, swayingDepth } from './life';
import { MOOD } from './mood';
import { vehicleModel } from './vehicles';

// 건물을 시대, 진영, 등급별로 늘어놓고 보는 개발용 화면(gallery.html). 게임에는 들어가지 않는다.
// 브라우저 콘솔에서 __gallery로 무엇을 볼지 고르고, 끌어서 돌리고 굴려서 당겨 본다.
// __gallery.built = 0~1로 짓는 차례를 본다(바꾼 뒤 grid나 type을 다시 부른다).
// __gallery.camps()는 야만인 야영지를 등급(줄)과 시대(칸)로 늘어놓는다. camps([3], [0, 1, 2, 3, 4], true)처럼 고르고, 셋째 값이 true면 몰아낸 뒤의 모습이다.
// __gallery.rides()는 문명 고유 탈것 넷을 늘어놓는다. rides(['horse', 'cart'], ['moru'])처럼 종류와 문명을 고를 수 있다. 부품은 제자리에 붙인 채 서 있다.
// 다 지은 건물은 살아 움직인다(life.ts): __gallery.play()로 시계를 돌리거나 멈추고, clock(초), wind(0~1), night(0~1)를 바꾼 뒤 draw()로 한 장을 본다.
type Cell = { type: BuildingType; f: FactionId; era: Era; level: number };
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.1, 900);
scene.background = new THREE.Color('#f3d9b8');
const hemi = new THREE.HemisphereLight('#dcecff', '#8a7a52', 1.35), sun = new THREE.DirectionalLight('#ffe2b8', 3.1);
sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8fae5d', roughness: 1 }));
ground.receiveShadow = true;
const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true }), glow = glowing();
/** 천이 있는 건물의 몸과 그림자, 연기와 불의 빛무리. 게임(buildings.ts)과 같은 것을 쓴다. */
const sway = swaying(solid), swayShade = swayingDepth(), life = new Life(), homes: { spots: Spot[]; x: number; z: number }[] = [];
let playing = 0, last = 0;
const ringLook = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.55, depthWrite: false }), shown = new THREE.Group();
const manLook = new THREE.MeshStandardMaterial({ color: '#d8452e', roughness: 1 });
/** 키 1.8m의 사람 */
const man = (): THREE.Mesh => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 1.36, 3, 8).translate(0, 0.9, 0), manLook); m.castShadow = true; return m; };
/** 밑변의 테두리(네모) */
function outline(w: number, d: number): THREE.BufferGeometry {
  const t = 0.08, parts = [new THREE.PlaneGeometry(w + t, t).translate(0, d / 2, 0), new THREE.PlaneGeometry(w + t, t).translate(0, -d / 2, 0), new THREE.PlaneGeometry(t, d).translate(w / 2, 0, 0), new THREE.PlaneGeometry(t, d).translate(-w / 2, 0, 0)];
  const v: number[] = [];
  for (const p of parts) v.push(...(p.toNonIndexed().getAttribute('position').array as Float32Array));
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(v, 3)).rotateX(-Math.PI / 2);
}
scene.add(hemi, sun, sun.target, ground, shown, life.mesh);

const FACTION_IDS = Object.keys(FACTIONS) as FactionId[], TYPES = Object.keys(BUILDINGS) as BuildingType[], ERAS: Era[] = [0, 1, 2];
const topLevel = (type: BuildingType, era: Era) => (UPGRADE.types.includes(type) ? UPGRADE.max[era] : 1);
/** 규칙에서 실제로 나올 수 있는 시대와 등급의 짝 */
const stepsOf = (type: BuildingType): [Era, number][] => ERAS.filter(e => e >= BUILDINGS[type].era).flatMap(e => Array.from({ length: topLevel(type, e) }, (_, i): [Era, number] => [e, i + 1]));

function label(text: string): THREE.Sprite {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 512; c.height = 64;
  g.font = '600 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 7; g.strokeStyle = '#1d2526'; g.strokeText(text, 256, 34); g.fillStyle = '#fff6dc'; g.fillText(text, 256, 34);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(8, 1, 1); s.renderOrder = 9;
  return s;
}

/** 늘어놓은 것을 치운다 */
function wipe(): void {
  for (const o of [...shown.children]) { shown.remove(o); if (o instanceof THREE.Sprite) { o.material.map?.dispose(); o.material.dispose(); } }
  homes.length = 0;
}

const G = {
  scene, camera, renderer, THREE, buildingModel,
  /** 카메라: 보는 곳(x, y, z)을 yaw, pitch 방향에서 dist만큼 떨어져 본다. yaw 0이면 문(+z) 쪽에서 본다. */
  cam: { yaw: 0.35, pitch: 0.5, dist: 40, x: 0, y: 1.5, z: 0 },
  opts: { rings: true, labels: true, gap: 2.4, man: true },
  night: 0,
  /** 움직임을 셈하는 시계(초)와 바람의 세기(0~1). play()가 시계를 돌린다. */
  clock: 0, wind: 0.3, life,
  /** 시계를 돌리거나 멈춘다. 화면이 가려져 있으면 돌지 않으니 그때는 clock을 바꾸고 draw()를 부른다. */
  play(on = !playing): boolean {
    cancelAnimationFrame(playing); playing = 0; last = performance.now();
    const tick = (now: number): void => { G.clock += Math.min(0.1, (now - last) / 1000); last = now; G.draw(); playing = requestAnimationFrame(tick); };
    if (on) playing = requestAnimationFrame(tick);
    return on;
  },
  /** 짓는 차례 보기: 0이면 터도 없고 1이면 다 지은 모습 */
  built: 1,
  /** 발사대 위 우주선의 부품 수(0~5)와, 도는 부분(등대의 불, 하늘 귀의 접시)이 돈 각 */
  parts: 5, turn: 0,
  cells: [] as Cell[][],
  /** 줄과 칸으로 늘어놓는다. 카메라는 전체가 보이게 다시 잡는다. */
  grid(rows: Cell[][], fit = true): string {
    wipe(); G.cells = rows;
    const foot = (c: Cell) => sizeOf(c.type, c.era, c.level);
    const step = Math.max(...rows.flat().map(c => Math.max(foot(c).w, foot(c).d))) + G.opts.gap, cols = Math.max(...rows.map(r => r.length));
    rows.forEach((row, j) => row.forEach((c, i) => {
      const x = (i - (cols - 1) / 2) * step, z = (j - (rows.length - 1) / 2) * step, m = buildingModel(c.type, c.f, c.era, c.level), size = foot(c);
      let geo = m.solid;
      if (m.steps && G.built < 1) { geo = m.solid.clone(); const n = Math.round(G.built * m.steps.ends.length); geo.setDrawRange(0, n ? m.steps.ends[n - 1] : 0); } // 짓는 차례대로 앞의 조각만 그린다
      const body = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(geo, solid); body.castShadow = body.receiveShadow = true; body.position.set(x, 0, z);
      if (G.built >= 1 && geo.getAttribute('sway')) { body.material = sway; body.customDepthMaterial = swayShade; } // 다 지은 건물의 천은 바람에 움직인다
      shown.add(body);
      if (m.glow && G.built >= 1) { const g = new THREE.Mesh(steady(m.glow), glow); g.position.set(x, 0, z); shown.add(g); }
      if (m.life && G.built >= 1) homes.push({ spots: m.life, x, z });
      const extra = G.built >= 1 ? extraModel(c.type, c.f, G.parts) : null;
      if (extra) for (const [geo, look] of [[extra.solid, solid], [steady(extra.glow), glow]] as const) if (geo) { const e = new THREE.Mesh(geo, look); e.castShadow = look === solid; e.position.set(x, 0, z); e.rotation.y = extra.spin ? G.turn : 0; shown.add(e); }
      if (G.opts.rings) { // 밑변
        const ring = new THREE.Mesh(size.round ? new THREE.RingGeometry(size.w / 2, size.w / 2 + 0.08, 48).rotateX(-Math.PI / 2) : outline(size.w, size.d), ringLook); ring.position.set(x, 0.03, z); shown.add(ring);
      }
      if (G.opts.man) { const p = man(); p.position.set(x + size.w * 0.16, 0, z + size.d / 2 + 0.7); shown.add(p); }
      if (G.opts.labels) { const s = label(`${BUILDINGS[c.type].name} ${FACTIONS[c.f].name} ${ERA_NAMES[c.era]} ${c.level} · ${size.w}×${size.d}×${size.h}`); s.scale.multiplyScalar(step / 9); s.position.set(x, 0.4, z + step * 0.5 - 0.6); shown.add(s); }
    }));
    if (fit) Object.assign(G.cam, { x: 0, z: 0, y: 1.5, dist: Math.max(cols * step * 0.82, rows.length * step * 1.5) + 8 });
    return G.draw();
  },
  /** 한 건물: 줄은 진영, 칸은 시대와 등급 */
  type(type: BuildingType, factions: FactionId[] = FACTION_IDS): string { return G.grid(factions.map(f => stepsOf(type).map(([era, level]) => ({ type, f, era, level })))); },
  /** 한 시대의 마을: 그 시대에 지을 수 있는 건물을 한 진영의 모습으로 모두 늘어놓는다. level이 없으면 그 시대의 최고 등급 */
  town(f: FactionId, era: Era, level?: number, perRow = 6): string {
    const list = TYPES.filter(t => BUILDINGS[t].era <= era).map((type): Cell => ({ type, f, era, level: Math.min(level ?? 9, topLevel(type, era)) })), rows: Cell[][] = [];
    for (let i = 0; i < list.length; i += perRow) rows.push(list.slice(i, i + perRow));
    return G.grid(rows);
  },
  /** 여러 건물을 한 진영, 한 등급으로: 줄은 건물, 칸은 시대 */
  eras(types: BuildingType[], f: FactionId, level = 1): string { return G.grid(types.map(type => ERAS.filter(e => e >= BUILDINGS[type].era).map((era): Cell => ({ type, f, era, level: Math.min(level, topLevel(type, era)) })))); },
  /** 여러 건물을 한 시대로: 줄은 건물, 칸은 진영 */
  factions(types: BuildingType[], era: Era, level = 1): string { return G.grid(types.map(type => FACTION_IDS.map((f): Cell => ({ type, f, era, level: Math.min(level, topLevel(type, era)) })))); },
  /** 야만인 야영지: 줄은 등급(1~3), 칸은 무리의 시대(0~4). gone이면 몰아낸 뒤의 모습. 빨간 사람은 무리가 서는 자리(가운데에서 3.4m)다. */
  camps(levels = [1, 2, 3], eras = [0, 1, 2, 3, 4], gone = false): string {
    wipe(); G.cells = [];
    const step = 30, tris = (g: THREE.BufferGeometry | null) => (g ? g.getAttribute('position').count / 3 : 0);
    levels.forEach((level, j) => eras.forEach((era, i) => {
      const x = (i - (eras.length - 1) / 2) * step, z = (j - (levels.length - 1) / 2) * step, look = campLook(level, era);
      const body = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(gone ? look.dead : look.live, gone ? solid : sway); body.castShadow = body.receiveShadow = true; body.position.set(x, 0, z);
      if (!gone) body.customDepthMaterial = swayShade;
      shown.add(body);
      if (!gone && look.glow) { const g = new THREE.Mesh(look.glow, glow); g.position.set(x, 0, z); shown.add(g); }
      if (!gone) homes.push({ spots: look.life, x, z });
      if (G.opts.man) for (let n = 0; n < 3; n++) { const p = man(); p.position.set(x + Math.sin(n * 2.1 + 1) * 3.4, 0, z + Math.cos(n * 2.1 + 1) * 3.4); shown.add(p); }
      if (G.opts.labels) { const s = label(`${CAMPS[level].names[era]} · ${ERA_NAMES[era as Era]} ${level}등급 · ${Math.round(tris(gone ? look.dead : look.live) + (gone ? 0 : tris(look.glow)))}`); s.scale.multiplyScalar(2.6); s.position.set(x, 0.4, z + step * 0.47); shown.add(s); }
    }));
    Object.assign(G.cam, { x: 0, z: 0, y: 1.5, dist: Math.max(eras.length * step * 0.82, levels.length * step * 1.5) + 8 });
    return G.draw();
  },
  /** 탈것: 고유 탈것 넷(전차, 거북 충차, 줄당김 투석기, 통나무배)이나 고른 종류. 문명은 차례대로 돌려 쓴다. 빨간 사람은 키 1.8m */
  rides(types: VehicleType[] = ['chariot', 'tortoise', 'puller', 'canoe'], factions: FactionId[] = ['irang', 'moru', 'seori', 'neoul']): string {
    wipe(); G.cells = [];
    const step = 8.5, tris = (g: THREE.BufferGeometry) => g.getAttribute('position').count / 3;
    types.forEach((type, i) => {
      const f = factions[i % factions.length], m = vehicleModel(type, f), x = (i - (types.length - 1) / 2) * step, root = new THREE.Group();
      const add = (geo: THREE.BufferGeometry, at: [number, number, number] = [0, 0, 0]) => { const mesh = new THREE.Mesh(geo, solid); mesh.castShadow = mesh.receiveShadow = true; mesh.position.set(...at); mesh.name = 'part'; root.add(mesh); return mesh; };
      add(m.body).name = 'body';
      for (const [name, p] of Object.entries(m.parts)) add(p.geo, p.at).name = name;
      root.position.set(x, 0, 0); root.name = type; shown.add(root);
      if (G.opts.man) { const p = man(); p.position.set(x + 2.6, 0, -1); shown.add(p); }
      if (G.opts.labels) { const s = label(`${type} · ${FACTIONS[f].name} · ${Math.round(tris(m.body) + Object.values(m.parts).reduce((n, p) => n + tris(p.geo), 0))}`); s.scale.multiplyScalar(0.62); s.position.set(x, 0.3, 3.6); shown.add(s); }
    });
    Object.assign(G.cam, { x: 0, z: 0, y: 1.4, dist: Math.max(14, types.length * step * 0.9) });
    return G.draw();
  },
  /** 삼각형 수(네 진영 평균): 건물마다 시대별로 등급 1/2/3 */
  count(): Record<string, string> {
    const out: Record<string, string> = {}, tris = (g: THREE.BufferGeometry | null) => (g ? g.getAttribute('position').count / 3 : 0);
    for (const type of TYPES) out[type] = ERAS.map(era => (era < BUILDINGS[type].era ? '-' : Array.from({ length: topLevel(type, era) }, (_, i) => Math.round(FACTION_IDS.reduce((n, f) => { const m = buildingModel(type, f, era, i + 1); return n + tris(m.solid) + tris(m.glow); }, 0) / 4)).join('/'))).join('  ');
    return out;
  },
  /** 한 장 그린다. 창이 가려져 있어도 부르면 그려진다. */
  draw(): string {
    const c = G.cam, at = new THREE.Vector3(c.x, c.y, c.z), n = G.night;
    camera.position.set(at.x + Math.sin(c.yaw) * Math.cos(c.pitch) * c.dist, at.y + Math.sin(c.pitch) * c.dist, at.z + Math.cos(c.yaw) * Math.cos(c.pitch) * c.dist);
    camera.lookAt(at);
    const span = Math.max(30, c.dist * 0.75);
    Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 400 }); sun.shadow.camera.updateProjectionMatrix();
    sun.target.position.copy(at); sun.position.set(at.x + 76, at.y + 92, at.z + 44);
    (scene.background as THREE.Color).set('#f3d9b8').lerp(new THREE.Color('#27375a'), n);
    sun.color.set('#ffe2b8').lerp(new THREE.Color('#a9c4ff'), n); sun.intensity = 3.1 - 1.95 * n;
    hemi.color.set('#dcecff').lerp(new THREE.Color('#8494b8'), n); hemi.groundColor.set('#8a7a52').lerp(new THREE.Color('#3d4450'), n); hemi.intensity = 1.35 - 0.2 * n;
    renderer.toneMappingExposure = 1.02 + 0.1 * n;
    MOOD.uTime.value = G.clock; MOOD.uNight.value = n; MOOD.uWind.value = G.wind;
    camera.updateMatrixWorld();
    life.begin(); homes.forEach((h, i) => life.add(h.spots, h.x, 0, h.z, 0, i + 1)); life.end(camera);
    renderer.render(scene, camera);
    return `${G.cells.length}줄 ${Math.max(0, ...G.cells.map(r => r.length))}칸`;
  },
};
Object.assign(window, { __gallery: G });

function resize(): void {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  G.draw();
}
addEventListener('resize', resize);
let drag: { x: number; y: number; pan: boolean } | null = null;
canvas.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, pan: e.button !== 0 || e.shiftKey }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointerup', () => (drag = null));
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointermove', e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y, c = G.cam;
  drag.x = e.clientX; drag.y = e.clientY;
  if (drag.pan) { const k = c.dist * 0.0016; c.x -= (Math.cos(c.yaw) * dx + Math.sin(c.yaw) * dy) * k; c.z -= (-Math.sin(c.yaw) * dx + Math.cos(c.yaw) * dy) * k; }
  else { c.yaw -= dx * 0.006; c.pitch = Math.min(1.5, Math.max(0.03, c.pitch + dy * 0.005)); }
  G.draw();
});
canvas.addEventListener('wheel', e => { e.preventDefault(); G.cam.dist = Math.min(400, Math.max(3, G.cam.dist * Math.exp(e.deltaY * 0.001))); G.draw(); }, { passive: false });
resize();
G.type('house');
