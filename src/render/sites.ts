import * as THREE from 'three';
import type { GameState } from '../sim/types';
import { Kit } from './kit';
import { heightAt } from './terrain';

// 야만인 야영지와 옛터. 사람이 싸우는 가운데는 비우고 둘레에 세운다.
const HIDE = ['#a5805a', '#8f6d4c', '#b59068'], WOOD = '#7d5a3a', DARK = '#54402f', BONE = '#e6dcc3', RED = '#9c3b2c', STONE = '#8b8c84', MOSS = '#6f8258';
const TAU = Math.PI * 2;
interface Look { live: THREE.BufferGeometry; glow: THREE.BufferGeometry | null; dead: THREE.BufferGeometry }

/** 무리의 시대마다 다른 천막 천과 띠. 가죽, 두꺼운 가죽, 낡은 천, 두꺼운 천, 기운 방수포. 모두 임시 모습이다. */
const TENTS = [{ hide: HIDE, band: RED }, { hide: ['#96764a', '#7f6440', '#a5865a'], band: '#cdb98c' }, { hide: ['#a89c80', '#94886c', '#b3a88e'], band: DARK }, { hide: ['#857d6a', '#716a5a', '#938b78'], band: '#4e463c' }, { hide: ['#5f6b57', '#6b6a5a', '#55604f'], band: '#8a5a3c' }];
/** 마룻대에 천이나 가죽을 걸친 낮은 움막. 입구는 z+. 실제 민족의 집을 떠올리게 하는 뾰족한 원뿔 천막은 쓰지 않는다. */
function tent(k: Kit, r: number, h: number, i: number, { hide, band } = TENTS[0]): void {
  const w = r * 1.05, top = h * 0.72, long = r * 1.7, slope = Math.hypot(w, top), lean = Math.atan2(w, top);
  for (const s of [-1, 1]) {
    k.add(new THREE.BoxGeometry(0.07, slope, long).rotateZ(s * lean).translate(s * w / 2, top / 2, 0), hide[(i + (s > 0 ? 1 : 0)) % 3]);
    k.add(new THREE.BoxGeometry(0.05, slope * 0.34, long * 0.3).rotateZ(s * lean).translate(s * (w * 0.56 + 0.05), top * 0.46, s * long * 0.16), band); // 기운 자리
    for (const z of [-1, 1]) k.beam([s * w * 1.04, 0, z * long * 0.48], [-s * 0.16, top * 1.14, z * long * 0.48], 0.08, WOOD);
    k.ball(0.17, STONE, s * w * 1.05, 0.04, -long * 0.2, 0.8).ball(0.14, STONE, s * w * 1.05, 0.03, long * 0.24, 0.8);
  }
  k.add(new THREE.CylinderGeometry(0.02, w * 0.98, top * 0.97, 3, 1).rotateY(Math.PI).scale(1, 1, 0.06).translate(0, top / 2, -long * 0.44), DARK);
  k.beam([0, top, -long * 0.56], [0, top, long * 0.56], 0.09, DARK);
}
/** 뾰족한 말뚝 울타리 한 칸 */
function stakes(k: Kit, n: number, h: number): void {
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * 0.34, y = h * (0.88 + ((i * 7) % 5) * 0.05);
    k.cyl(0.12, 0.15, y, 6, i % 3 ? WOOD : '#8d6846', x, 0, 0); k.add(new THREE.ConeGeometry(0.13, 0.34, 6).translate(x, y + 0.17, 0), '#c49a65');
  }
  k.box(n * 0.34, 0.1, 0.08, DARK, 0, h * 0.42, 0.15); k.box(n * 0.34, 0.1, 0.08, DARK, 0, h * 0.72, 0.15);
}
/** 화약 자루와 나무 상자를 쌓은 낮은 담 */
function sacks(k: Kit): void { for (let row = 0; row < 3; row++) for (let i = 0; i < 6 - row; i++) k.ball(0.27, (i + row) % 2 ? '#b0a07c' : '#a08f6c', (i - (5 - row) / 2) * 0.42, 0.15 + row * 0.26, 0, 0.6); }
/** 녹슨 철판을 이어 붙인 담 */
function sheets(k: Kit, h: number): void { for (let i = 0; i < 4; i++) k.box(0.62, h * (0.86 + ((i * 5) % 3) * 0.08), 0.05, i % 2 ? '#7a7f80' : '#8a5a3c', (i - 1.5) * 0.6, 0, i % 2 ? 0.04 : 0); k.box(2.4, 0.09, 0.08, DARK, 0, h * 0.55, -0.06); }
/** 통. 화약통은 나무, 기름통은 쇠 */
function drums(k: Kit, color: string, ring: string): void { for (const [x, z] of [[0, 0], [0.62, 0.12], [0.28, 0.56]]) { k.cyl(0.27, 0.27, 0.8, 10, color, x, 0, z); for (const y of [0.16, 0.56]) k.cyl(0.285, 0.285, 0.06, 10, ring, x, y, z); } }
/** 찢어진 깃발. 아무 문양도 넣지 않는다. */
function flag(k: Kit, h: number, color: string): void { k.cyl(0.07, 0.09, h + 1, 6, WOOD).box(0.95, 0.6, 0.03, color, 0.5, h + 0.2, 0).box(0.4, 0.3, 0.03, color, 1.1, h + 0.42, 0); }
/** 구부러진 장대에 누더기와 노끈을 매단 표지 */
function rags(k: Kit, h: number): void {
  k.beam([0, 0, 0], [0.12, h * 0.6, 0], 0.13, WOOD).beam([0.12, h * 0.6, 0], [0, h + 0.5, 0.05], 0.1, WOOD).beam([-0.55, h * 0.86, 0], [0.6, h * 0.95, 0], 0.07, DARK);
  for (const [x, l, c] of [[-0.45, 0.6, RED], [-0.18, 0.85, '#a5805a'], [0.28, 0.5, '#8f6d4c'], [0.52, 0.75, RED]] as const) k.box(0.2, l, 0.03, c, x, h * 0.9 - l, 0);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * TAU; k.ball(0.17, STONE, Math.sin(a) * 0.25, 0.06, Math.cos(a) * 0.25, 0.8); }
}
function rack(k: Kit): void {
  for (const s of [-1, 1]) { k.beam([s * 0.8, 0, -0.3], [s * 0.8, 1.35, 0], 0.08, WOOD); k.beam([s * 0.8, 0, 0.3], [s * 0.8, 1.35, 0], 0.08, WOOD); }
  k.beam([-0.95, 1.3, 0], [0.95, 1.3, 0], 0.08, DARK);
  for (let i = 0; i < 4; i++) { const x = -0.6 + i * 0.4; k.beam([x, 0.05, 0.35], [x, 1.85, -0.05], 0.045, WOOD); k.add(new THREE.ConeGeometry(0.08, 0.3, 4).rotateX(-0.22).translate(x, 1.98, -0.08), '#a9aca8'); }
}
function hearth(k: Kit, burning: boolean): void {
  for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; k.ball(0.17, STONE, Math.sin(a) * 0.72, 0.06, Math.cos(a) * 0.72, 0.8); }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.4; k.beam([Math.sin(a) * 0.55, 0.06, Math.cos(a) * 0.55], [-Math.sin(a) * 0.06, burning ? 0.5 : 0.12, -Math.cos(a) * 0.06], 0.13, burning ? DARK : '#2b2623'); }
}
/** 불꽃은 따로 두어 흔들리게 한다. */
const FLAME = (() => { const k = new Kit(); for (const [r, h, x, z, c] of [[0.38, 1.25, 0, 0, '#ff8a2a'], [0.26, 0.9, 0.17, 0.1, '#ffb347'], [0.17, 0.65, -0.05, 0.12, '#ffe9a0']] as const) k.add(new THREE.ConeGeometry(r, h, 6).translate(x, h / 2 + 0.1, z), c, true); k.box(0.001, 0.001, 0.001, DARK); return k.build().glow!; })();

/** 시대가 오를수록 조금 넓어지고 울타리와 짐이 바뀐다. */
function camp(level: number, era: number): Look {
  const dead = new Kit(), k = new Kit(), tents = 2 + level + (era > 1 ? 1 : 0), R = 4.6 + level * 0.75 + era * 0.3, look = TENTS[era];
  const spot = (kit: Kit, a: number, r: number, make: () => void, turn = Math.PI) => kit.at(Math.sin(a) * r, 0, Math.cos(a) * r, a + turn, make);
  hearth(k, true); hearth(dead, false);
  for (let i = 0; i < tents; i++) {
    const a = (i / tents) * TAU + 0.5, chief = level > 1 && i === 0;
    spot(k, a, R, () => tent(k, chief ? 1.75 : 1.3, chief ? 3 : 2.2, i, look));
    spot(dead, a, R, () => { for (let n = 0; n < 3; n++) dead.beam([-1 + n * 0.7, 0.08, -0.6 + n * 0.3], [0.7 - n * 0.2, 0.14 + n * 0.12, 0.7 - n * 0.6], 0.08, WOOD); dead.ball(1, look.hide[i % 3], 0, 0.02, 0, 0.18); });
  }
  spot(k, 0.5 + TAU / tents / 2, R * 0.86, () => rack(k));
  spot(k, 0.5 - TAU / tents / 2, R * 0.9, () => { k.crate(0, 0, 0, 0.7, '#a67c4e', 0.2).crate(0.75, 0, 0.1, 0.52, '#8d6846', -0.3).crate(0.1, 0.72, 0, 0.46, '#8d6846', 0.6).jar(-0.7, 0, 0.2, 1.4, '#a2603c', BONE); });
  const sign = (h: number) => (era < 2 ? rags(k, h) : flag(k, h + 0.6, era === 2 ? RED : era === 3 ? '#3f3a36' : '#8a5a3c'));
  if (level > 1) for (const s of [-1, 1]) spot(k, 0.5 + s * 0.42, R * 0.78, () => sign(2 + level * 0.35));
  else spot(k, 0.5 + TAU / tents * 1.5, R * 0.9, () => sign(1.9));
  if (era > 2) for (let i = 0; i < level; i++) spot(k, 2.6 + i * 1.1, R * 0.82, () => drums(k, era === 3 ? '#8d6846' : '#6d5148', era === 3 ? '#4a4f52' : '#8b9197'));
  // 단계가 높을수록 울타리가 촘촘하다. 들어가는 길은 늘 넉넉히 비운다.
  const panels = [0, 6, 12, 17][level], out = R + 2.3;
  for (let i = 0; i < panels; i++) {
    const a = (i / panels) * TAU + 0.18;
    if (i % (level === 3 ? 4 : 3) === 1) continue;
    spot(k, a, out, () => { const h = level === 3 ? 2.2 : 1.7; if (era === 4) sheets(k, h); else if (era === 3 && i % 2) sacks(k); else stakes(k, 7, h + (era === 2 ? 0.5 : 0)); }, 0);
    if (i % 2) spot(dead, a, out, () => stakes(dead, 3, 0.8), 0);
  }
  if (level === 3) for (const s of [-1, 1]) spot(k, 2.1 + s * 1.3, R + 0.4, () => { // 망루
    for (const x of [-0.7, 0.7]) for (const z of [-0.7, 0.7]) k.beam([x * 1.25, 0, z * 1.25], [x, 3.6, z], 0.15, WOOD);
    k.box(1.9, 0.12, 1.9, DARK, 0, 3.1, 0);
    for (const v of [-0.9, 0.9]) k.box(1.9, 0.5, 0.07, WOOD, 0, 3.22, v).box(0.07, 0.5, 1.9, WOOD, v, 3.22, 0);
    k.add(new THREE.ConeGeometry(1.6, 1, 4).rotateY(Math.PI / 4).translate(0, 5, 0), look.hide[1]);
    for (const x of [-0.7, 0.7]) for (const z of [-0.7, 0.7]) k.beam([x, 3.6, z], [x, 4.6, z], 0.08, DARK);
  });
  const live = k.build();
  return { live: live.solid, glow: live.glow, dead: dead.build().solid };
}

/** 옛터: 이끼 낀 선돌이 둘러선 돌바닥과, 아직 읽지 않은 동안 빛나는 새김돌 */
const relic = (() => {
  const k = new Kit();
  k.cyl(2.3, 2.5, 0.16, 11, '#9a9a8e').cyl(1.5, 1.6, 0.14, 9, STONE, 0, 0.16, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + 0.3, h = [2.6, 1.9, 2.4, 0.9, 2.2, 1.3][i];
    k.at(Math.sin(a) * 2.2, 0, Math.cos(a) * 2.2, a, () => { k.batter(0.8, h, 0.42, 0.08, i % 2 ? STONE : '#98988c'); if (h > 1.8) k.box(0.62, 0.1, 0.36, MOSS, 0, h - 0.02, 0); k.ball(0.24, MOSS, 0.34, 0.04, 0.24, 0.6); });
  }
  k.at(0.4, 0, 2.9, 0.5, () => k.add(new THREE.BoxGeometry(1.7, 0.4, 0.44).rotateZ(0.1).translate(0, 0.2, 0), STONE));
  k.batter(0.95, 1.25, 0.5, 0.1, '#7c7f7a', 0, 0.3, 0);
  for (const s of [-1, 1]) { // 앞뒤로 새긴 물결과 별
    k.add(new THREE.BoxGeometry(0.42, 0.05, 0.03).translate(0, 0.75, s * 0.25), '#ffd98a', true); k.add(new THREE.BoxGeometry(0.3, 0.05, 0.03).translate(0, 0.9, s * 0.24), '#ffd98a', true);
    k.add(new THREE.OctahedronGeometry(0.13).scale(1, 1, 0.3).translate(0, 1.22, s * 0.2), '#fff0c0', true);
  }
  return k.build();
})();

/** 쓰러진 사람이 떨어뜨린 짐 꾸러미. 묶은 자루와 삐져나온 끈, 멀리서도 보이는 불씨 매듭 */
const bundle = (() => {
  const k = new Kit();
  k.cyl(0.3, 0.36, 0.34, 12, '#f3e6c4', 0, 0, 0).cyl(0.13, 0.3, 0.2, 12, '#f3e6c4', 0, 0.34, 0).cyl(0.2, 0.1, 0.16, 9, '#e2cf9f', 0, 0.56, 0);
  k.cyl(0.135, 0.135, 0.06, 10, RED, 0, 0.52, 0).cyl(0.345, 0.355, 0.07, 12, RED, 0, 0.12, 0);
  for (const s of [-1, 1]) k.beam([0, 0.55, 0.12], [s * 0.16, 0.36, 0.3], 0.035, RED);
  k.add(new THREE.OctahedronGeometry(0.11).translate(0, 1.05, 0), '#ffc766', true);
  return k.build();
})();

/** 땅에 번지는 빛. 밤에만 보인다. */
function halo(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.42)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

interface Seen { root: THREE.Group; live: THREE.Mesh; dead: THREE.Mesh | null; glow: THREE.Mesh | null; flame: THREE.Mesh | null; pool: THREE.Mesh; seed: number; era?: number }

export class Sites {
  readonly group = new THREE.Group();
  private seen = new Map<number, Seen>();
  private looks = new Map<number, Look>();
  private fire = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  private light = new THREE.MeshBasicMaterial({ vertexColors: true });
  private pool = new THREE.MeshBasicMaterial({ color: '#ff9a48', map: halo(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  private disc = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);

  constructor(private solid: THREE.Material) {}

  /** night는 0(낮)~1(밤) */
  update(state: GameState, clock: number, night: number): void {
    const live = new Set<number>();
    this.pool.opacity = 0.5 * night;
    for (const c of state.camps) {
      live.add(c.id);
      const era = c.era ?? 0, old = this.seen.get(c.id);
      if (old && old.era !== era) { this.group.remove(old.root); this.seen.delete(c.id); } // 새 시대의 무리가 자리를 잡았다.
      const s = this.seen.get(c.id) ?? this.addCamp(c.id, c.level, era, c.pos);
      s.live.visible = s.flame!.visible = !c.cleared; s.dead!.visible = c.cleared; s.pool.visible = !c.cleared && night > 0.02;
      const f = clock * 7 + s.seed;
      s.flame!.scale.set(1 + Math.sin(f * 1.3) * 0.08, 1 + Math.sin(f) * 0.13 + Math.sin(f * 2.3) * 0.08, 1 + Math.cos(f * 1.1) * 0.08);
      s.flame!.rotation.y = Math.sin(f * 0.21) * 0.6;
    }
    for (const r of state.relics) {
      live.add(r.id);
      const s = this.seen.get(r.id) ?? this.addRelic(r.id, r.pos);
      s.glow!.visible = r.found === null; s.pool.visible = false;
    }
    for (const d of state.drops ?? []) {
      live.add(d.id);
      const s = this.seen.get(d.id) ?? this.addDrop(d.id, d.pos);
      s.glow!.position.y = Math.sin(clock * 2.4 + d.id) * 0.05; s.glow!.rotation.y = clock * 1.4; s.pool.visible = true;
      s.root.visible = d.until - state.time > 8 || Math.sin(clock * 9) > -0.4; // 곧 사라질 꾸러미는 깜박인다.
    }
    for (const [id, s] of this.seen) if (!live.has(id)) { this.group.remove(s.root); this.seen.delete(id); }
  }

  private mesh(root: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, shadow: boolean): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = shadow; root.add(m); return m;
  }
  private place(id: number, at: { x: number; z: number }): THREE.Group {
    const root = new THREE.Group(); root.position.set(at.x, heightAt(at.x, at.z) - 0.05, at.z); root.rotation.y = id * 1.7; this.group.add(root); return root;
  }
  private glowPool(root: THREE.Group, size: number): THREE.Mesh { const p = this.mesh(root, this.disc, this.pool, false); p.scale.set(size, 1, size); p.position.y = 0.32; p.renderOrder = 1; return p; }

  private addCamp(id: number, level: number, era: number, at: { x: number; z: number }): Seen {
    const key = level * 10 + era;
    let look = this.looks.get(key);
    if (!look) this.looks.set(key, (look = camp(level, era)));
    const root = this.place(id, at), s: Seen = { root, live: this.mesh(root, look.live, this.solid, true), dead: this.mesh(root, look.dead, this.solid, true), glow: null, flame: this.mesh(root, FLAME, this.fire, false), pool: this.glowPool(root, 13), seed: id * 3.1, era };
    this.seen.set(id, s);
    return s;
  }
  private addDrop(id: number, at: { x: number; z: number }): Seen {
    const root = this.place(id, at), s: Seen = { root, live: this.mesh(root, bundle.solid, this.solid, true), dead: null, glow: this.mesh(root, bundle.glow!, this.light, false), flame: null, pool: this.glowPool(root, 1.8), seed: id };
    s.pool.position.y = 0.1; this.seen.set(id, s);
    return s;
  }
  private addRelic(id: number, at: { x: number; z: number }): Seen {
    const root = this.place(id, at), s: Seen = { root, live: this.mesh(root, relic.solid, this.solid, true), dead: null, glow: this.mesh(root, relic.glow!, this.light, false), flame: null, pool: this.glowPool(root, 6), seed: id };
    this.seen.set(id, s);
    return s;
  }
}
