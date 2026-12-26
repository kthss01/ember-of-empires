import * as THREE from 'three';
import { ITEMS } from '../sim/items';
import type { FactionId, ItemId, StyleId } from '../sim/types';
import { WELL } from './arms';
import { grenadeModel, magazineModel, shieldModel, sparesModel, toolModel, type ToolKind, type ToolModel } from './heroTools';

// 손에 드는 것만 나란히 놓고 보는 개발용 화면(tools.html). 게임에는 들어가지 않는다.
// 주소로 고른다: tools.html?set=guns&view=side&dist=3 (set: guns, shooters, hand, late, shields, mags, old / view: side, back, top, front, game).
// 브라우저 콘솔에서는 __tools.show(['gun3', 'rifle4']), __tools.cam('top', 3), __tools.sil(true), __tools.count()를 쓴다.
// 왼쪽의 막대는 사람 키 1.8m(눈금 0.3m), 무기마다 겹쳐 그린 살구색 덩이는 주먹(0.09m), 푸른 고리는 왼손이 받치는 자리다.
const canvas = document.querySelector<HTMLCanvasElement>('#view')!, names = document.querySelector<HTMLDivElement>('#names')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
const DAY = new THREE.Color('#cfd8c4'), PAPER = new THREE.Color('#f4efe2');
scene.background = DAY;
scene.add(new THREE.HemisphereLight('#dcecff', '#8a7a52', 1.35));
const sun = new THREE.DirectionalLight('#ffe2b8', 3.1);
sun.position.set(38, 46, 22); scene.add(sun);

/** 쇠붙이에 비치는 하늘. 주인공(hero.ts)의 것과 같게 만든다. */
function sky(): THREE.DataTexture {
  const w = 64, h = 32, data = new Uint16Array(w * h * 4), to = new THREE.Vector3(38, 46, 22).normalize(), dir = new THREE.Vector3(), c = new THREE.Color();
  const top = new THREE.Color('#8fb8e8'), rim = new THREE.Color('#f3d9b8'), ground = new THREE.Color('#6f6548'), light = new THREE.Color('#ffe2b8');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const el = ((y + 0.5) / h - 0.5) * Math.PI, az = ((x + 0.5) / w - 0.5) * Math.PI * 2, i = (y * w + x) * 4;
    dir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    if (el > 0) c.copy(rim).lerp(top, Math.sin(el) ** 0.6); else c.copy(rim).lerp(ground, Math.min(1, -el * 4));
    const glare = Math.max(0, dir.dot(to)), shine = glare ** 300 * 26 + glare ** 10 * 0.7;
    c.multiplyScalar(1.15); c.r += light.r * shine; c.g += light.g * shine; c.b += light.b * shine;
    data[i] = THREE.DataUtils.toHalfFloat(c.r); data[i + 1] = THREE.DataUtils.toHalfFloat(c.g); data[i + 2] = THREE.DataUtils.toHalfFloat(c.b); data[i + 3] = THREE.DataUtils.toHalfFloat(1);
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.LinearSRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
/** 주인공의 장비와 같은 재질 셋: 천과 나무, 쇠붙이, 스스로 빛나는 것 */
const MATS = [
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }),
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.9, envMap: sky(), envMapIntensity: 1.15, side: THREE.DoubleSide }),
  new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
];
MATS[0].onBeforeCompile = shader => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
	totalEmissiveRadiance += diffuseColor.rgb * 0.2 * ( 0.4 + 0.6 * saturate( dot( normal, normalize( vViewPosition ) ) ) );`);
};
const INK = new THREE.MeshBasicMaterial({ color: '#1d1b1a', side: THREE.DoubleSide });
const FIST = new THREE.MeshBasicMaterial({ color: '#e2a37c', transparent: true, opacity: 0.55, depthWrite: false });
const HOLD = new THREE.MeshBasicMaterial({ color: '#3f7fd0', transparent: true, opacity: 0.7, depthWrite: false });
const POLE = new THREE.MeshBasicMaterial({ vertexColors: true });

/** 손에 들면 키워 그리는 싸움 무기의 크기(hero.ts의 SIZE와 같다): [두께, 날 너비, 길이] */
const SIZE: Partial<Record<ToolKind, [number, number, number]>> = { blade: [1.3, 1.5, 1.5], spear: [1.2, 1.25, 1.3], cleaver: [1.3, 1.3, 1.45], maul: [1.25, 1.25, 1.45] };
const SETS: Record<string, string[]> = {
  guns: ['gun3', 'handgun3', 'scatter3', 'rifle4', 'pistol4', 'shotgun5', 'auto5', 'machine5', 'sniper5'],
  shooters: ['bow1', 'sling1', 'sling1:slack', 'bow2', 'crossbow2', 'bow3', 'crossbow3'],
  hand: ['blade2', 'dagger1', 'dagger2', 'dagger3', 'twin2', 'twin3', 'irang:blade3', 'longblade2', 'longblade3', 'flail1', 'flail2', 'flail3', 'spear2', 'javelin1', 'javelin2', 'javelin3', 'spares3', 'grenade'],
  late: ['blade3', 'blade4', 'blade5', 'cleaver3', 'cleaver4', 'cleaver5', 'maul3', 'maul4', 'maul5', 'spear3', 'spear4', 'spear5', 'bow3', 'bow4', 'bow5'],
  shields: ['shield1', 'shield2', 'shield3', 'shield4', 'shield5'],
  mags: ['auto5:bare', 'mag:auto', 'machine5:bare', 'mag:machine', 'sniper5:bare', 'mag:sniper', 'mag:pistol', 'mag:shotgun', 'mag:rifle', 'mag:'],
  old: ['axe0', 'axe1', 'axe2', 'axe3', 'pick1', 'pick3', 'hammer1', 'hammer3', 'blade0', 'blade1', 'blade2', 'blade3', 'spear1', 'spear3', 'cleaver1', 'cleaver3', 'maul1', 'maul3', 'bow1', 'bow3', 'gun3'],
};
interface Piece { id: string; geo: THREE.BufferGeometry; kind: ToolKind | 'shield' | 'part'; support: number | null; holder: THREE.Group; /** 화면에서 왼쪽 끝이 놓이는 자리 */ left: number }

const rack = new THREE.Group(), marks = new THREE.Group(), pole = new THREE.Group();
scene.add(rack, marks, pole);
{
  const bits: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) {
    const g = new THREE.BoxGeometry(0.04, 0.3, 0.04).translate(0, 0.15 + i * 0.3, 0), c = new THREE.Color(i % 2 ? '#f2ead6' : '#b8472f'), n = g.getAttribute('position').count, col = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) c.toArray(col, k * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    bits.push(g);
  }
  for (const g of bits) pole.add(new THREE.Mesh(g, POLE));
}

const T = {
  scene, camera, renderer, list: [] as Piece[],
  faction: 'moru' as FactionId, grade: 0, held: true, gap: 0.3, view: 'side', dist: 3, ink: false, labels: true, hands: true,
  /** 이름 하나를 모델로 바꾼다. 'gun3' 같은 물건 이름, 'irang:blade3'(문명을 정해서), 'sling1:slack', 'auto5:bare', 'mag:auto', 'grenade', 'spares3'(등에 멘 여벌 투창), 'shield4', 'blade0'(맨손 연장) */
  make(id: string): Piece {
    let name = id, faction = T.faction, form = '';
    const civ = /^(moru|irang|seori|neoul):(.+)$/.exec(name);
    if (civ) { faction = civ[1] as FactionId; name = civ[2]; }
    const cut = /^(.+):(bare|slack)$/.exec(name);
    if (cut) { name = cut[1]; form = cut[2]; }
    const holder = new THREE.Group();
    if (name === 'grenade') return { id, geo: grenadeModel(), kind: 'part', support: null, holder, left: 0 };
    if (name.startsWith('mag:')) return { id, geo: magazineModel((name.slice(4) || undefined) as StyleId | undefined).clone().translate(0, name.slice(4) in { auto: 1, machine: 1, sniper: 1 } ? WELL.y : 0, name.slice(4) in { auto: 1, machine: 1, sniper: 1 } ? WELL.z : 0), kind: 'part', support: null, holder, left: 0 };
    if (name.startsWith('spares')) return { id, geo: sparesModel(+name.slice(6) || 3, faction), kind: 'spear', support: null, holder, left: 0 };
    if (name.startsWith('shield')) return { id, geo: shieldModel(+name.slice(6), faction), kind: 'shield', support: null, holder, left: 0 };
    const spec = ITEMS[name as ItemId], bare = /^(axe|pick|hammer|blade|spear|cleaver|maul|bow|gun)(\d)$/.exec(name);
    let m: ToolModel, kind: ToolKind;
    if (spec) { kind = (spec.weapon ?? spec.slot) as ToolKind; m = toolModel(kind, spec.tier, T.grade, faction, spec.style); }
    else if (bare) { kind = bare[1] as ToolKind; m = toolModel(kind, +bare[2], T.grade, faction); }
    else throw new Error(`모르는 이름: ${id}`);
    return { id, geo: form === 'bare' ? m.bare ?? m.geo : form === 'slack' ? m.slack ?? m.geo : m.geo, kind, support: m.support, holder, left: 0 };
  },
  /** 묶음 이름이나 이름 목록을 벽에 건다. */
  show(what: string | string[]): string[] {
    const ids = typeof what === 'string' ? SETS[what] ?? what.split(',') : what;
    rack.clear(); marks.clear();
    T.list = ids.map(id => T.make(id));
    for (const p of T.list) {
      const mesh = new THREE.Mesh(p.geo, T.ink ? INK : MATS), size = T.held ? SIZE[p.kind as ToolKind] : undefined;
      p.geo.computeBoundingBox(); p.left = p.kind === 'shield' ? p.geo.boundingBox!.min.z : p.geo.boundingBox!.min.z * (size ? size[2] : 1);
      if (size) mesh.scale.set(size[0], size[1], size[2]);
      p.holder.add(mesh);
      // 도구의 z(자루와 총열)를 화면의 가로(x)로 눕힌다. 방패는 바깥 면(x+)이 보는 쪽을 향하게 돌린다.
      p.holder.rotation.y = p.kind === 'shield' ? -Math.PI / 2 : Math.PI / 2;
      if (T.hands && !T.ink && p.kind !== 'shield' && p.kind !== 'part') {
        const fist = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.085), FIST);
        p.holder.add(fist);
        if (p.support !== null) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.006, 4, 12), HOLD); ring.position.z = p.support * (size ? size[2] : 1); p.holder.add(ring); }
      }
      rack.add(p.holder);
    }
    T.cam(T.view, T.dist);
    return ids;
  },
  /** 보는 방향과 거리. side는 오른쪽 옆, back은 왼쪽 옆, top은 위, front는 총구 쪽, game은 게임 화면처럼 비스듬히 위에서 본다. */
  cam(to?: string, far?: number, x?: number, y?: number): void {
    const view = (T.view = to ?? T.view), dist = (T.dist = far ?? T.dist);
    const n = T.list.length, flat = view === 'top' || view === 'front', tall = (n - 1) * T.gap;
    T.list.forEach((p, i) => { if (flat) p.holder.position.set(0, 1, (i - (n - 1) / 2) * T.gap); else p.holder.position.set(0, 0.25 + tall - i * T.gap, 0); });
    const cx = x ?? 0.3, cy = y ?? (flat ? 1 : 0.25 + tall / 2);
    pole.position.set(flat ? -0.95 : -0.95, 0, flat ? -((n - 1) / 2) * T.gap - 0.25 : 0);
    pole.rotation.set(0, 0, 0);
    if (flat) { pole.rotation.x = Math.PI / 2; pole.position.y = 1; }
    camera.up.set(0, 1, 0);
    if (view === 'side') camera.position.set(cx, cy, dist);
    else if (view === 'back') camera.position.set(cx, cy, -dist);
    else if (view === 'top') { camera.position.set(cx, 1 + dist, 0); camera.up.set(0, 0, -1); }
    else if (view === 'front') camera.position.set(cx + dist, cy, 0);
    else camera.position.set(cx + dist * 0.28, cy + dist * 0.62, dist * 0.73); // 게임 화면처럼 비스듬히 위에서
    camera.lookAt(flat && view === 'top' ? new THREE.Vector3(cx, 1, 0) : view === 'front' ? new THREE.Vector3(0.3, cy, 0) : new THREE.Vector3(cx, cy, 0));
    T.draw();
  },
  /** 윤곽만 검게 본다. */
  sil(on: boolean): void { T.ink = on; scene.background = on ? PAPER : DAY; T.show(T.list.map(p => p.id)); },
  /** 무기별 삼각형 수 */
  count(): Record<string, number> { return Object.fromEntries(T.list.map(p => [p.id, (p.geo.index ? p.geo.index.count : p.geo.getAttribute('position').count) / 3])); },
  /** 무기별 크기: [x, y, z]의 가장 작은 값과 큰 값 */
  box(): Record<string, number[]> { return Object.fromEntries(T.list.map(p => { p.geo.computeBoundingBox(); const b = p.geo.boundingBox!; return [p.id, [b.min.x, b.max.x, b.min.y, b.max.y, b.min.z, b.max.z].map(v => Math.round(v * 1000) / 1000)]; })); },
  draw(): void {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.floor(w * renderer.getPixelRatio()) || canvas.height !== Math.floor(h * renderer.getPixelRatio())) { renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
    renderer.render(scene, camera);
    names.replaceChildren();
    if (!T.labels) return;
    const v = new THREE.Vector3();
    for (const p of T.list) {
      p.holder.getWorldPosition(v); v.x += T.view === 'front' ? 0 : p.left - 0.03; if (T.view === 'front') v.y += 0.2; v.project(camera);
      const tag = document.createElement('span');
      tag.textContent = p.id; tag.style.left = `${(v.x * 0.5 + 0.5) * w}px`; tag.style.top = `${(-v.y * 0.5 + 0.5) * h}px`;
      names.append(tag);
    }
  },
};
const q = new URLSearchParams(location.search);
T.faction = (q.get('civ') as FactionId) ?? 'moru'; T.grade = +(q.get('grade') ?? 0); T.held = q.get('held') !== '0'; T.gap = +(q.get('gap') ?? 0.3);
T.ink = q.get('sil') === '1'; T.labels = q.get('labels') !== '0'; T.hands = q.get('hands') !== '0'; T.view = q.get('view') ?? 'side'; T.dist = +(q.get('dist') ?? 3);
if (T.ink) scene.background = PAPER;
T.show(q.get('set') ?? 'guns');
if (q.get('x') || q.get('y')) T.cam(T.view, T.dist, q.get('x') ? +q.get('x')! : undefined, q.get('y') ? +q.get('y')! : undefined);
addEventListener('resize', () => T.draw());
(function loop() { T.draw(); requestAnimationFrame(loop); })();
(window as unknown as { __tools: typeof T }).__tools = T;
