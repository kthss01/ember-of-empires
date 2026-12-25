import * as THREE from 'three';
import type { GameState } from '../sim/types';
import { campLook, type CampLook } from './camps';
import { Kit, type Spot } from './kit';
import { glowing, Life, swaying, swayingDepth } from './life';
import { heightAt } from './terrain';

// 야만인 야영지와 옛터, 떨어진 짐 꾸러미. 야영지의 시대별 모습은 camps.ts가 만든다.
const RED = '#9c3b2c', STONE = '#8b8c84', MOSS = '#6f8258';
const TAU = Math.PI * 2;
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

interface Seen {
  root: THREE.Group; live: THREE.Mesh; dead: THREE.Mesh | null; glow: THREE.Mesh | null; pool: THREE.Mesh; seed: number; era?: number;
  /** 야영지의 연기와 불빛이 나는 자리 */
  spots?: Spot[];
  /** 이 야영지만 쓰는 모양(땅에 맞춰 앉힌 것). 치울 때 함께 버린다. */
  own?: THREE.BufferGeometry[];
}

/**
 * 야영지를 땅에 앉힌다. 야영지는 반지름이 12m에 이르고 자리가 비탈인 곳이 많아(5m 안에서 1.7m까지 차이 난다), 한 덩어리로 놓으면 움막과 담이 뜨거나 묻힌다.
 * 꼭짓점마다 그 자리의 땅 높이만큼 올리고 내린다: 곧게 선 장대는 곧은 채로 제 발밑의 땅을 딛고, 움막의 자락과 담은 비탈을 따라간다.
 */
function seat<T extends { x: number; y: number; z: number }>(at: THREE.Vector3, turn: number, points: T[]): T[];
function seat(at: THREE.Vector3, turn: number, shape: THREE.BufferGeometry): THREE.BufferGeometry;
function seat<T extends { x: number; y: number; z: number }>(at: THREE.Vector3, turn: number, what: THREE.BufferGeometry | T[]): THREE.BufferGeometry | T[] {
  const cos = Math.cos(turn), sin = Math.sin(turn), base = heightAt(at.x, at.z), lift = (x: number, z: number) => heightAt(at.x + x * cos + z * sin, at.z - x * sin + z * cos) - base;
  if (Array.isArray(what)) return what.map(p => ({ ...p, y: p.y + lift(p.x, p.z) }));
  const g = what.clone(), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + lift(p.getX(i), p.getZ(i)));
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}

export class Sites {
  readonly group = new THREE.Group();
  private seen = new Map<number, Seen>();
  private looks = new Map<number, CampLook>();
  private light = new THREE.MeshBasicMaterial({ vertexColors: true });
  /** 야영지는 건물처럼 살아 움직인다(life.ts): 불꽃은 일렁이고 등불은 해가 지면 켜지며, 가죽과 천과 깃발은 바람에 흔들리고, 불에서는 연기가 오른다. */
  private lit = glowing();
  private sway: THREE.Material;
  private swayShade = swayingDepth();
  private life = new Life();
  private pool = new THREE.MeshBasicMaterial({ color: '#ff9a48', map: halo(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  private disc = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  /** 야영지의 불빛이 땅에 번지는 자리. 평평한 한 장이면 비탈에서 땅에 잘려 모가 나니, 잘게 나눠 땅을 따라가게 한다. */
  private glade = new THREE.PlaneGeometry(13, 13, 12, 12).rotateX(-Math.PI / 2);

  constructor(private solid: THREE.Material) { this.sway = swaying(solid); this.group.add(this.life.mesh); }

  /** night는 0(낮)~1(밤). camera를 주면 야영지의 연기와 불의 빛무리를 가까운 것부터 그린다. */
  update(state: GameState, clock: number, night: number, camera?: THREE.Camera): void {
    const live = new Set<number>();
    this.pool.opacity = 0.5 * night; this.life.begin();
    for (const c of state.camps) {
      live.add(c.id);
      const era = c.era ?? 0, old = this.seen.get(c.id);
      if (old && old.era !== era) this.drop(c.id, old); // 새 시대의 무리가 자리를 잡았다.
      const s = this.seen.get(c.id) ?? this.addCamp(c.id, c.level, era, c.pos);
      s.live.visible = !c.cleared; s.dead!.visible = c.cleared; s.pool.visible = !c.cleared && night > 0.02;
      if (s.glow) s.glow.visible = !c.cleared;
      if (!c.cleared && s.spots) this.life.add(s.spots, s.root.position.x, s.root.position.y, s.root.position.z, s.root.rotation.y, c.id);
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
    for (const [id, s] of this.seen) if (!live.has(id)) this.drop(id, s);
    if (camera) this.life.end(camera);
  }

  private drop(id: number, s: Seen): void { this.group.remove(s.root); this.seen.delete(id); for (const g of s.own ?? []) g.dispose(); }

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
    if (!look) this.looks.set(key, (look = campLook(level, era)));
    const root = this.place(id, at), fit = (g: THREE.BufferGeometry) => seat(root.position, root.rotation.y, g);
    const live = fit(look.live), dead = fit(look.dead), glow = look.glow ? fit(look.glow) : null, body = this.mesh(root, live, this.sway, true);
    body.customDepthMaterial = this.swayShade; // 천의 그림자도 함께 움직인다
    const s: Seen = { root, live: body, dead: this.mesh(root, dead, this.solid, true), glow: glow ? this.mesh(root, glow, this.lit, false) : null, pool: this.mesh(root, fit(this.glade), this.pool, false), seed: id * 3.1, era, spots: seat(root.position, root.rotation.y, look.life), own: glow ? [live, dead, glow] : [live, dead] };
    s.pool.position.y = 0.3; s.pool.renderOrder = 1; s.own!.push(s.pool.geometry);
    this.seen.set(id, s);
    return s;
  }
  private addDrop(id: number, at: { x: number; z: number }): Seen {
    const root = this.place(id, at), s: Seen = { root, live: this.mesh(root, bundle.solid, this.solid, true), dead: null, glow: this.mesh(root, bundle.glow!, this.light, false), pool: this.glowPool(root, 1.8), seed: id };
    s.pool.position.y = 0.1; this.seen.set(id, s);
    return s;
  }
  private addRelic(id: number, at: { x: number; z: number }): Seen {
    const root = this.place(id, at), s: Seen = { root, live: this.mesh(root, relic.solid, this.solid, true), dead: null, glow: this.mesh(root, relic.glow!, this.light, false), pool: this.glowPool(root, 6), seed: id };
    this.seen.set(id, s);
    return s;
  }
}
