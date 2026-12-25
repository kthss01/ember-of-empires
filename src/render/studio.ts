import * as THREE from 'three';
import { TICK } from '../sim/config';
import { FINISH, ITEMS, SKILLS, WEAPONS } from '../sim/items';
import { weaponOf } from '../sim/stats';
import type { Era, FactionId, GameState, ItemId, Job, ResourceKind, SkillId, Unit } from '../sim/types';
import { createGame, makeUnit } from '../sim/world';
import { SPAN } from '../sim/land';
import { follow, FOLLOW, type Followed } from './follow';
import { cadence } from './gait';
import { Heroes, lookOf } from './hero';
import { heroModel } from './heroDress';
import { Motion } from './heroMotion';
import type { PoseDef } from './heroPoses';
import { heightAt, shownLand, Terrain } from './terrain';

// 모델만 가까이서 돌려 보는 개발용 화면(studio.html). 게임에는 들어가지 않는다.
// 브라우저 콘솔에서 __studio로 차림과 동작, 카메라를 바꾼다.
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1, 0.05, 460);
scene.background = new THREE.Color('#f3d9b8'); scene.fog = new THREE.Fog('#f3d9b8', 85, 390);
scene.add(new THREE.HemisphereLight('#dcecff', '#8a7a52', 1.35));
const sun = new THREE.DirectionalLight('#ffe2b8', 3.1);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 150 });
const terrain = new Terrain(), heroes = new Heroes();
scene.add(sun, sun.target, terrain.group, heroes.group);

/** 문명 자리 0~3의 처음 문명: 0 아즈텍(neoul), 1 로마(moru), 2 이집트(irang), 3 중국(seori) */
const ORDER: FactionId[] = ['neoul', 'moru', 'irang', 'seori'];
const state: GameState = createGame({ seed: 7, civs: ORDER.map(factionId => ({ factionId, heroes: 1 })) });
state.units.length = 0; state.buildings.length = 0; state.nodes.length = 0;
const HOME = { x: 0, z: 0 };
const shown = new Map<number, Followed & { f: number }>();
const failed = new Set<number>();
/** 걸음을 볼 때 까는 땅과, 이 화면의 땅이 처음에 있던 높이 */
let floor: THREE.Group | null = null;
const FLAT = heightAt(0, 0);

const S = {
  state, heroes, scene, camera, renderer, Motion, units: [] as Unit[], time: 0,
  /** 시간이 흐르는 빠르기. 0이면 그대로 멈춘다. */
  rate: 1,
  /** 카메라: 보는 곳(x, y, z)을 yaw, pitch 방향에서 dist만큼 떨어져 본다. */
  cam: { yaw: 0.5, pitch: 0.12, dist: 4.2, x: 0, y: 1, z: 0 },
  /** 프레임마다 유닛의 상태를 바꾸는 함수 */
  tick: null as null | ((time: number, dt: number) => void),
  /** 규칙이 마지막으로 돈 시각. 게임처럼 규칙이 1초에 20번만 사람을 옮기는 장면(play.path)이 쓴다. null이면 프레임마다 규칙이 도는 것으로 친다. */
  rule: null as number | null,
  clear(): void { state.units.length = 0; S.units = []; S.rule = null; shown.clear(); failed.clear(); state.civs.forEach((c, i) => (c.factionId = ORDER[i])); },
  /** 사람을 하나 세운다. gear는 아이템 이름들. */
  spawn(civ: number, x: number, z: number, o: { job?: Job; era?: Era; gear?: ItemId[]; grade?: number; facing?: number } = {}): Unit {
    const u = makeUnit(state, civ, 'hero', { x: HOME.x + x, z: HOME.z + z });
    u.job = o.job ?? 'gatherer'; u.facing = o.facing ?? 0;
    if (o.era !== undefined) state.civs[civ].era = o.era;
    for (const item of o.gear ?? []) u.gear[ITEMS[item].slot] = { item, plus: 0, grade: (o.grade ?? 0) as 0 };
    S.units.push(u);
    return u;
  },
  /**
   * 한 문명의 세 시대(첫불, 돌터, 큰길)를 왼쪽부터 나란히 세운다. gear에 배열 셋을 주면 시대마다 다른 장비를 입힌다.
   * 예: __studio.lineup('moru', { job: 'soldier', gear: [['head1', 'body1'], ['head2', 'body2'], ['head3', 'body3']] }); __studio.run(30)
   */
  lineup(faction: FactionId, o: { job?: Job; gear?: ItemId[] | ItemId[][]; grade?: number; yaw?: number; pitch?: number; dist?: number; y?: number; space?: number } = {}): Unit[] {
    S.clear(); S.time = 0; S.tick = null; Motion.debug = null;
    const list = ([0, 1, 2] as Era[]).map(era => {
      state.civs[era].factionId = faction;
      const gear = (Array.isArray(o.gear?.[0]) ? (o.gear as ItemId[][])[era] : o.gear) as ItemId[] | undefined;
      return S.spawn(era, (era - 1) * (o.space ?? 1.25), 0, { job: o.job, era, gear, grade: o.grade });
    });
    Object.assign(S.cam, { yaw: o.yaw ?? 0.35, pitch: o.pitch ?? 0.1, dist: o.dist ?? 4.6, y: o.y ?? 1.05, x: 0, z: 0 });
    return list;
  },
  /** 세워 둔 사람마다 몸 모델(손에 든 것은 빼고)의 삼각형 수 */
  count(): number[] {
    return S.units.map(u => { const g = heroModel(lookOf(state, u)).body; return (g.index ? g.index.count : g.getAttribute('position').count) / 3; });
  },
  heightAt,
  /** 정해진 수의 프레임을 한꺼번에 보낸다. 화면이 가려져 있어도 같은 결과가 나온다. */
  run(frames: number, dt = 1 / 60): void { S.rate = 0; for (let i = 0; i < frames; i++) update(dt); },
  /**
   * 1m 눈금을 그린 땅을 깐다. 발이 땅에 붙는지, 얼마나 가는지 보려고 쓴다.
   * shape(x, z)를 주면 이 화면의 땅을 그 높이만큼 올린다(비탈을 볼 때). false를 주면 땅을 치우고 평평하게 되돌린다.
   * 예: __studio.ground((x) => x * 0.25)
   */
  ground(shape: false | null | ((x: number, z: number) => number) = null, size = 60): void {
    if (floor) { scene.remove(floor); floor.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose(); }); floor = null; }
    const land = shownLand(), mid = (SPAN - 1) / 2, h = size / 2;
    for (let z = -h - 2; z <= h + 2; z++) for (let x = -h - 2; x <= h + 2; x++) land.height[(z + mid) * SPAN + x + mid] = FLAT + (shape ? shape(x, z) : 0);
    if (shape === false) return;
    const g = new THREE.PlaneGeometry(size, size, size, size).rotateX(-Math.PI / 2), p = g.getAttribute('position'), lines: number[] = [];
    for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    for (let a = -h; a <= h; a++) for (let b = -h; b < h; b++) lines.push(a, heightAt(a, b) + 0.004, b, a, heightAt(a, b + 1) + 0.004, b + 1, b, heightAt(b, a) + 0.004, a, b + 1, heightAt(b + 1, a) + 0.004, a);
    const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#cfd3a4' }));
    mesh.receiveShadow = true;
    floor = new THREE.Group().add(mesh, new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3)), new THREE.LineBasicMaterial({ color: '#8f9a6c' })));
    scene.add(floor);
  },
  /**
   * frames 프레임을 보내며 디딘 발이 땅에서 미끄러진 거리를 잰다(m).
   * 발볼이나 뒤꿈치가 땅에 닿아 있는 동안 그 점이 땅 위에서 움직인 길이를 한 번 디딜 때마다 더한다. sink는 발이 땅속으로 가장 깊이 들어간 깊이다.
   */
  slip(frames: number, who?: Unit, touch = 0.012): { steps: number; mean: number; max: number; sink: number } {
    const u = who ?? state.units[0], v = new THREE.Vector3(), size = holderOf(u).scale.x, was = [[0, 0, 9, 0], [0, 0, 9, 0]], now = [0, 0, 9, 0], open = [-1, -1], paths: number[][] = [[], []];
    let sink = 0;
    const read = (i: number, out: number[]) => {
      const foot = heroes.bone(u.id, i ? 'footR' : 'footL')!, toe = heroes.bone(u.id, i ? 'toeR' : 'toeL')!;
      foot.updateWorldMatrix(true, true);
      v.setFromMatrixPosition(toe.matrixWorld);
      const bx = v.x, bz = v.z, ball = v.y - heightAt(v.x, v.z) - 0.03 * size;
      foot.localToWorld(v.set(0, -0.1, -0.045));
      const heel = v.y - heightAt(v.x, v.z);
      // 둘 가운데 더 낮은 쪽이 땅에 닿은 점이다
      if (ball <= heel) { out[0] = bx; out[1] = bz; out[2] = ball; out[3] = 0; } else { out[0] = v.x; out[1] = v.z; out[2] = heel; out[3] = 1; }
    };
    for (let i = 0; i < 2; i++) read(i, was[i]);
    for (let k = 0; k < frames; k++) {
      S.run(1);
      for (let i = 0; i < 2; i++) {
        read(i, now);
        const w = was[i], on = now[2] < touch;
        if (on) {
          if (open[i] < 0) open[i] = 0;
          if (w[2] < touch && w[3] === now[3]) open[i] += Math.hypot(now[0] - w[0], now[1] - w[1]);
          sink = Math.min(sink, now[2]);
        } else if (open[i] >= 0) { paths[i].push(open[i]); open[i] = -1; }
        w[0] = now[0]; w[1] = now[1]; w[2] = now[2]; w[3] = now[3];
      }
    }
    const all = [...paths[0].slice(1), ...paths[1].slice(1)], r = (n: number) => Math.round(n * 1000) / 1000; // 재기 시작할 때 걸쳐 있던 걸음은 뺀다
    return { steps: all.length, mean: r(all.reduce((a, b) => a + b, 0) / Math.max(1, all.length)), max: r(Math.max(0, ...all)), sink: r(-sink) };
  },
};
type V = [number, number, number];
interface Aim { name: string; /** 손아귀가 갈 자리 */ grip: V; /** 도구의 자루가 가리킬 방향 */ dir?: V; /** 날이 향할 방향 */ edge?: V; /** 아래팔 바깥면(방패)이 향할 방향 */ plate?: V; side?: 'L' | 'R'; base?: string[] }
const holderOf = (u: Unit): THREE.Object3D => { let h: THREE.Object3D = heroes.bone(u.id, 'root')!; while (h.parent && h.parent !== heroes.group) h = h.parent; return h; };

/** 자세를 맞추는 도구. 자리와 방향은 서 있는 사람 기준(왼쪽 x+, 위 y+, 앞 z+)이다. */
const tools = {
  /** 지금 손아귀의 자리와 도구의 방향 */
  probe(side: 'L' | 'R' = 'R', u = S.units[0]): Record<string, number[]> {
    const h = holderOf(u), inv = h.matrixWorld.clone().invert(), g = heroes.bone(u.id, `grip${side}`)!, f = heroes.bone(u.id, `foreArm${side}`)!;
    const r = (v: THREE.Vector3) => v.toArray().map(n => Math.round(n * 100) / 100);
    return {
      grip: r(new THREE.Vector3().setFromMatrixPosition(g.matrixWorld).applyMatrix4(inv)), dir: r(new THREE.Vector3(0, 0, 1).transformDirection(g.matrixWorld).transformDirection(inv)),
      edge: r(new THREE.Vector3(0, -1, 0).transformDirection(g.matrixWorld).transformDirection(inv)), plate: r(new THREE.Vector3(side === 'L' ? 1 : -1, 0, 0).transformDirection(f.matrixWorld).transformDirection(inv)),
    };
  },
  /** 자세 하나의 팔을 목표에 맞춘다. 몸통과 다리는 그 자세에 적힌 대로 둔다. */
  fit(t: Aim): { name: string; miss: number; got: Record<string, number[]> } {
    const u = S.units[0], side = t.side ?? 'R', q = side === 'R' ? 1 : -1, poses = Motion.poses as Record<string, Record<string, V>>;
    const merged: Record<string, V> = {};
    for (const b of [...(t.base ?? ['BRACE']), t.name]) Object.assign(merged, poses[b]);
    S.tick = null; u.activity = 'idle'; u.act = null; u.carry = null;
    Motion.debug = { pose: merged };
    S.run(40);
    const h = holderOf(u), inv = h.matrixWorld.clone().invert(), bone = (n: string) => heroes.bone(u.id, n as 'root')!;
    const upper = bone(`upperArm${side}`), fore = bone(`foreArm${side}`), hand = bone(`hand${side}`), grip = bone(`grip${side}`);
    // 어깨 세 방향, 팔꿈치 굽힘과 아래팔 비틀기, 손목 두 방향, 손아귀에서 도구가 기운 정도 두 방향
    const lim = [[-3.3, 1.3], [-1.5, 1.5], q > 0 ? [-2, 1.2] : [-1.2, 2], [-2.5, 0], [-1.2, 1.2], [-0.9, 0.9], [-0.5, 0.5], [0.15, 1.35], [-0.45, 0.45]], N = lim.length;
    const set = (p: number[]) => { upper.rotation.set(p[0], p[1], p[2]); fore.rotation.set(p[3], p[4], 0); hand.rotation.set(p[5], 0, p[6]); grip.rotation.set(p[7], p[8], 0); upper.updateMatrixWorld(true); };
    const P = new THREE.Vector3(...t.grip), D = t.dir && new THREE.Vector3(...t.dir).normalize(), E = t.edge && new THREE.Vector3(...t.edge).normalize(), F = t.plate && new THREE.Vector3(...t.plate).normalize();
    const v = new THREE.Vector3(), start = [upper.rotation.x, upper.rotation.y, upper.rotation.z, fore.rotation.x, fore.rotation.y, hand.rotation.x, hand.rotation.z, 0.35, 0];
    const cost = (p: number[], near: number[]) => {
      set(p);
      let c = v.setFromMatrixPosition(grip.matrixWorld).applyMatrix4(inv).distanceToSquared(P) * 400;
      if (D) c += (1 - v.set(0, 0, 1).transformDirection(grip.matrixWorld).transformDirection(inv).dot(D)) * 8;
      if (E) c += (1 - v.set(0, -1, 0).transformDirection(grip.matrixWorld).transformDirection(inv).dot(E)) * 2;
      if (F) c += (1 - v.set(-q, 0, 0).transformDirection(fore.matrixWorld).transformDirection(inv).dot(F)) * 6;
      // 손목과 아래팔을 덜 꺾는 답을 고른다
      for (let i = 0; i < 4; i++) c += (p[i] - near[i]) ** 2 * 0.003;
      return c + p[4] ** 2 * 0.08 + (p[5] ** 2 + p[6] ** 2) * 0.15 + (p[7] - 0.35) ** 2 * 0.1 + p[8] ** 2 * 0.2;
    };
    let best = start, bestCost = Infinity;
    for (const from of [start, [-0.8, 0, -0.3 * q, -1, 0, 0, 0, 0.35, 0], [-1.6, 0.4 * q, 0, -0.6, 0, 0, 0, 0.8, 0], [0.2, -0.4 * q, -0.4 * q, -1.4, 0, 0, 0, 0.35, 0], [-2.2, 0, 0, -0.8, 0, 0, 0, 0.6, 0]]) {
      let p = from.slice(), c = cost(p, from), step = 0.6;
      for (let i = 0; i < 5000; i++) {
        const n = p.slice();
        for (let k = 1 + Math.floor(Math.random() * 3); k > 0; k--) { const j = Math.floor(Math.random() * N); n[j] = Math.min(lim[j][1], Math.max(lim[j][0], n[j] + (Math.random() - 0.5) * step)); }
        const nc = cost(n, from);
        if (nc < c) { p = n; c = nc; }
        if (i % 1000 === 999) step *= 0.5;
      }
      if (c < bestCost) { bestCost = c; best = p; }
    }
    set(best);
    const r = (n: number) => Math.round(n * 1000) / 1000, got = { [`upperArm${side}`]: [r(best[0]), r(best[1]), r(best[2])], [`foreArm${side}`]: [r(best[3]), r(best[4]), 0], [`hand${side}`]: [r(best[5]), 0, r(best[6])], [`grip${side}`]: [r(best[7]), r(best[8]), 0] };
    Object.assign(poses[t.name], got);
    return { name: t.name, miss: Math.round(v.setFromMatrixPosition(grip.matrixWorld).applyMatrix4(inv).distanceTo(P) * 100) / 100, got };
  },
  fitAll(list: Aim[]): string {
    const out: string[] = [];
    for (const t of list) { const f = tools.fit(t); out.push(`${f.name}${t.side === 'L' ? '(L)' : ''} miss ${f.miss}`); }
    Motion.debug = null;
    return out.join(' | ');
  },
  /** 고친 자세를 모두 적어 낸다. heroPoses.ts를 다시 만들 때 쓴다. */
  dump(): string { return JSON.stringify({ order: Object.keys(Motion.poses), poses: Motion.poses }); },
};
// 맞추던 자세는 브라우저에 남겨 두었다가 다시 열 때 이어 쓴다.
const saved = localStorage.getItem('poses');
if (saved) {
  const poses = Motion.poses, next = (JSON.parse(saved) as { poses: Record<string, PoseDef> }).poses;
  for (const name of Object.keys(poses)) if (!(name in next)) delete poses[name];
  for (const name of Object.keys(next)) { const p = (poses[name] ??= {}) as Record<string, unknown>; for (const b of Object.keys(p)) delete p[b]; Object.assign(p, next[name]); }
}

interface Cast { n?: number; gap?: number; civ?: number; job?: Job; era?: Era; gear?: ItemId[]; grade?: number; yaw?: number; dist?: number; pitch?: number; y?: number; space?: number }
/** 걸음을 보는 장면에 더 줄 수 있는 것: 진 짐, 무기를 든 채로, 프레임마다 사람을 더 바꾸는 함수 */
interface Going extends Cast { carry?: ResourceKind; fought?: boolean; each?: (u: Unit, t: number) => void }
/** 같은 사람을 n명 나란히 세운다. 오른쪽 사람일수록 gap초씩 앞선 순간을 보여 줘서, 한 장면에 동작의 흐름이 다 보인다. */
function cast(o: Cast, drive: (u: Unit, local: number, shift: number) => void): Unit[] {
  const n = o.n ?? 1, gap = o.gap ?? 0, space = o.space ?? 1.3;
  S.clear(); S.time = 0; Motion.debug = null;
  const list = Array.from({ length: n }, (_, i) => S.spawn(o.civ ?? 0, (i - (n - 1) / 2) * space, 0, { job: o.job, era: o.era ?? 1, gear: o.gear, grade: o.grade }));
  S.tick = t => list.forEach((u, i) => drive(u, t + i * gap, i * gap));
  Object.assign(S.cam, { yaw: o.yaw ?? 0.45, pitch: o.pitch ?? 0.12, dist: o.dist ?? 2.6 + n * 0.75, y: o.y ?? 1.05, x: 0, z: 0 });
  return list;
}
/** 동작을 되풀이해 보여 주는 장면들. S.run(프레임 수)으로 시간을 보낸다. */
const play = {
  walk(v: number, o: Cast & { side?: number } = {}): void {
    const list = cast({ yaw: 0.25, ...o }, () => {});
    list.forEach(u => (u.facing = Math.PI / 2));
    const tick = S.tick!;
    S.tick = (t, dt) => { tick(t, dt); for (const u of list) { u.pos.x += v * dt; u.pos.z -= (o.side ?? 0) * dt; u.activity = 'walk'; } S.cam.x += v * dt; S.cam.z -= (o.side ?? 0) * dt; };
  },
  /**
   * 한 사람을 fn(t)가 준 빠르기로 움직인다. vx와 vz는 세계 기준 빠르기(m/s), face는 몸이 볼 쪽이다(없으면 가는 쪽을 본다).
   * 게임에서처럼 규칙이 1초에 20번 사람을 옮기고, 보이는 자리와 방향이 그것을 부드럽게 따라간다. 멈춤과 출발, 방향 바꾸기, 비탈을 볼 때 쓴다.
   * ticks: false를 주면 프레임마다 옮긴다.
   * 예: __play.path(t => ({ vx: t > 1 && t < 3 ? 5.6 : 0, vz: 0 }))
   */
  path(fn: (t: number) => { vx: number; vz: number; face?: number }, o: Going & { follow?: boolean; facing?: number; x?: number; z?: number; ticks?: boolean } = {}): Unit {
    const u = cast({ yaw: 0, n: 1, ...o }, () => {})[0];
    u.pos.x += o.x ?? 0; u.pos.z += o.z ?? 0; u.facing = o.facing ?? Math.PI / 2;
    S.cam.x = u.pos.x - HOME.x; S.cam.z = u.pos.z - HOME.z;
    const move = (at: number, dt: number) => {
      const c = fn(at), moving = Math.hypot(c.vx, c.vz) > 0.01;
      u.pos.x += c.vx * dt; u.pos.z += c.vz * dt; u.facing = c.face ?? (moving ? Math.atan2(c.vx, c.vz) : u.facing);
      u.activity = moving ? 'walk' : 'idle';
    };
    let debt = 0;
    if (o.ticks !== false) S.rule = 0;
    S.tick = (t, dt) => {
      if (S.rule === null) move(t, dt);
      else for (debt += dt; debt >= TICK - 1e-9; debt -= TICK) { S.rule += TICK; move(S.rule, TICK); }
      if (o.carry) u.carry = { kind: o.carry, amount: 30 };
      if (o.fought) u.foughtAt = t;
      o.each?.(u, t);
      if (o.follow !== false) { const s = shown.get(u.id) ?? u.pos; S.cam.x = s.x - HOME.x; S.cam.z = s.z - HOME.z; }
    };
    return u;
  },
  /**
   * 걸음 한 바퀴를 n장으로 나눠 나란히 세운다. 모두 같은 빠르기로 가고(v는 앞으로, side는 왼쪽으로. 몸은 +x를 본다) 오른쪽 사람일수록 걸음이 앞서 있다.
   * across를 주면 가는 쪽과 엇갈리게 줄을 세운다(앞이나 뒤에서 볼 때). cycle은 보여 줄 걸음 바퀴 수다.
   * 예: __play.strip(5.6, { n: 8 })  __play.strip(1.4, { n: 6, across: true, yaw: Math.PI / 2 })
   */
  strip(v: number, o: Going & { side?: number; across?: boolean; cycle?: number; secs?: number } = {}): Unit[] {
    const side = o.side ?? 0, n = o.n ?? 8, space = o.space ?? 1.2, T = o.secs ?? 4, speed = Math.hypot(v, side), gap = o.gap ?? (o.cycle ?? 1) / (n * cadence(speed / 1.02));
    const ux = speed > 0 ? v / speed : 1, uz = speed > 0 ? -side / speed : 0, ax = o.across ? -uz : ux, az = o.across ? ux : uz;
    const list = cast({ yaw: 0, pitch: 0.04, dist: 2.2 + n * 0.62, y: 0.9, ...o, n, gap: 0 }, () => {});
    list.forEach((u, i) => {
      // 늦게 떠난 사람일수록 덜 가므로, 다 가고 났을 때 나란히 서도록 그만큼 앞에 세운다
      const wait = (n - 1 - i) * gap, at = (i - (n - 1) / 2) * space, back = speed * (T - wait);
      u.pos.x = HOME.x + at * ax - back * ux; u.pos.z = HOME.z + at * az - back * uz; u.facing = Math.PI / 2;
    });
    S.tick = (t, dt) => list.forEach((u, i) => {
      const moving = t >= (n - 1 - i) * gap;
      if (moving) { u.pos.x += v * dt; u.pos.z -= side * dt; }
      u.activity = moving ? 'walk' : 'idle';
      if (o.carry) u.carry = { kind: o.carry, amount: 30 };
      if (o.fought) u.foughtAt = t;
      o.each?.(u, t);
    });
    S.run(Math.round(T * 60));
    return list;
  },
  work(kind: 'gather' | 'build', good: ResourceKind | null, o: Cast = {}): void {
    cast(o, (u, t) => { u.activity = kind; u.carry = good ? { kind: good, amount: 6 } : null; u.beat = (t / 0.78) % 1; u.workedAt = S.time; });
  },
  /** 무기를 1.6초마다 휘두른다. step은 연속 공격의 순서, combo면 순서대로 잇는다. */
  swing(o: Cast & { step?: number; combo?: boolean; club?: boolean } = {}): void {
    cast(o, (u, t, shift) => {
      const spec = WEAPONS[weaponOf(u)], n = spec.strokes.length, period = o.combo ? 0 : 1.6, f = u.facing;
      let at = 0.5, step = o.step ?? 0, total = spec.total * (step > 0 && step === n - 1 ? FINISH : 1);
      if (o.combo) { let k = 0; for (;;) { step = k % n; total = spec.total * (step > 0 && step === n - 1 ? FINISH : 1); if (t < at + total + (step === n - 1 ? 0.7 : 0.05)) break; at += total + (step === n - 1 ? 0.7 : 0.05); k++; } }
      else at += Math.floor(Math.max(0, t - 0.5) / period) * period;
      u.act = t >= at && t < at + total ? { kind: 'swing', skill: null, step, at: at - shift, hitAt: at + spec.windup - shift, until: at + total - shift, dir: { x: Math.sin(f), z: Math.cos(f) }, done: false, hit: [], ...(o.club && { club: true }) } : null;
      u.activity = u.act ? 'fight' : 'idle'; u.foughtAt = S.time;
    });
  },
  skill(id: SkillId, o: Cast = {}): void {
    cast(o, (u, t, shift) => {
      const spec = SKILLS[id], at = 0.5 + Math.floor(Math.max(0, t - 0.5) / 2) * 2, f = u.facing;
      u.act = t >= at && t < at + spec.total ? { kind: 'skill', skill: id, step: 0, at: at - shift, hitAt: at + spec.windup - shift, until: at + spec.total - shift, dir: { x: Math.sin(f), z: Math.cos(f) }, done: false, hit: [] } : null;
      u.activity = u.act ? 'fight' : 'idle'; u.foughtAt = S.time;
    });
  },
  /** 활을 0.8초 당겼다가 놓는다. */
  bow(o: Cast = {}): void {
    cast(o, (u, t, shift) => {
      const c = t % 2.4, f = u.facing;
      u.draw = c < 0.4 ? 0 : c < 1.5 ? Math.min(1, (c - 0.4) / 0.8) : 0;
      u.act = c >= 1.5 && c < 1.76 ? { kind: 'swing', skill: null, step: 0, at: t - c + 1.5 - shift, hitAt: t - c + 1.5 - shift, until: t - c + 1.76 - shift, dir: { x: Math.sin(f), z: Math.cos(f) }, done: true, hit: [] } : null;
      u.hero!.aiming = c < 1.5; u.activity = 'fight'; u.foughtAt = S.time;
    });
  },
  /** 그 밖의 상태: 막기, 구르기, 비틀거림, 마시기, 쓰러짐, 총 재기 */
  state(what: 'block' | 'dodge' | 'side' | 'stagger' | 'drink' | 'down' | 'reload' | 'ready' | 'aim', o: Cast = {}): void {
    cast(o, (u, t, shift) => {
      const c = t % 2, f = u.facing, time = what === 'dodge' || what === 'side' ? 0.46 : what === 'stagger' ? 0.7 : 1.1;
      u.blocking = what === 'block'; u.foughtAt = S.time; u.activity = what === 'down' ? 'down' : 'idle'; u.act = null;
      if (u.hero) u.hero.aiming = what === 'aim';
      if (what === 'reload') { u.ammo = 5; u.reloadAt = t - c + 4.5 - shift - 2; }
      if ((what === 'dodge' || what === 'side' || what === 'stagger' || what === 'drink') && c >= 0.5 && c < 0.5 + time) {
        const dir = what === 'side' ? { x: Math.cos(f), z: -Math.sin(f) } : { x: Math.sin(f), z: Math.cos(f) };
        u.act = { kind: what === 'side' ? 'dodge' : what, skill: null, step: 0, at: t - c + 0.5 - shift, hitAt: t - c + 0.5 - shift, until: t - c + 0.5 + time - shift, dir, done: true, hit: [] };
      }
    });
  },
};
Object.assign(window, { __studio: S, __fit: tools, __play: play, THREE });

function resize(): void {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

/** 한 프레임만큼 시간을 보내고 그린다. dt가 0이면 그대로 두고 카메라만 다시 잡는다. */
function update(dt: number): void {
  S.time += dt;
  state.time = S.rule ?? S.time;
  if (dt > 0) {
    S.tick?.(S.time, dt);
    state.time = S.rule ?? S.time;
    const k = 1 - Math.exp(-dt * FOLLOW);
    const alive = new Set<number>();
    for (const u of state.units) {
      alive.add(u.id);
      let s = shown.get(u.id);
      if (!s) shown.set(u.id, (s = { x: u.pos.x, z: u.pos.z, f: u.facing }));
      // 게임(people.ts)과 같은 식으로, 보이는 자리와 방향이 규칙의 자리를 늦게 따라간다
      follow(s, u.pos.x, u.pos.z, state.time, S.time - state.time, dt);
      s.f += Math.atan2(Math.sin(u.facing - s.f), Math.cos(u.facing - s.f)) * k;
      // 한 문명의 차림이 고쳐지는 중이라 오류가 나도 다른 사람은 그대로 보이게 한다.
      try { heroes.show(state, u, s, true, dt, S.time); } catch (e) { if (!failed.has(u.id)) { failed.add(u.id); console.error(`사람 ${u.id}(${state.civs[u.civId].factionId})을 그리지 못했다`, e); } }
    }
    heroes.sweep(alive);
  }
  const c = S.cam, ground = heightAt(HOME.x + c.x, HOME.z + c.z), at = new THREE.Vector3(HOME.x + c.x, ground + c.y, HOME.z + c.z);
  camera.position.set(at.x + Math.sin(c.yaw) * Math.cos(c.pitch) * c.dist, at.y + Math.sin(c.pitch) * c.dist, at.z + Math.cos(c.yaw) * Math.cos(c.pitch) * c.dist);
  camera.lookAt(at);
  sun.target.position.copy(at); sun.position.set(at.x + 38, at.y + 46, at.z + 22);
  renderer.render(scene, camera);
}
let last = performance.now();
function frame(t: number): void {
  const dt = Math.min(0.05, (t - last) / 1000) * S.rate; last = t;
  update(dt);
  requestAnimationFrame(frame);
}
S.spawn(0, 0, 0);
update(1 / 60);
requestAnimationFrame(frame);
