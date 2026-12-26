import * as THREE from 'three';
import { HAMLET } from '../sim/config';
import { hamletWalls } from '../sim/shape';
import { OWN } from '../sim/rides';
import type { FactionId, GameState, Unit, Vec2 } from '../sim/types';
import { traderHere } from '../sim/visit';
import { makeUnit } from '../sim/world';
import { Kit } from './kit';
import { heightAt } from './terrain';

// 떠돌이 상인의 손수레와 이웃 마을의 오두막. 모두 임시 모습이고, 사람은 주민의 모습을 그대로 빌린다.
const WOOD = '#8a6440', DARK = '#5b4430', WALL = ['#cdb58c', '#c4a97f', '#d6c199'], THATCH = ['#b8994f', '#a98a45', '#c2a55c'], CLOTH = '#3f7f86', PALE = '#efe3c4', STONE = '#8f8f86';

/** 짚을 인 박공지붕 오두막. 문은 z+ */
function hut(i: number): THREE.BufferGeometry {
  const k = new Kit(), w = 3.4 + (i % 2) * 0.5, d = 3.9, h = 1.9, rise = 1.5, slope = Math.hypot(w / 2 + 0.4, rise), lean = Math.atan2(rise, w / 2 + 0.4);
  k.box(w + 0.3, 0.25, d + 0.3, STONE).box(w, h, d, WALL[i % 3], 0, 0.2, 0);
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.cyl(0.11, 0.13, h + 0.2, 7, DARK, x * w / 2, 0, z * d / 2);
  for (const z of [-1, 1]) k.add(new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, rise)]), { depth: 0.12, bevelEnabled: false }).translate(0, h + 0.15, z * (d / 2 - 0.08) - 0.06), WALL[(i + 1) % 3]);
  for (const s of [-1, 1]) k.add(new THREE.BoxGeometry(slope + 0.1, 0.24, d + 0.9).rotateZ(-s * lean).translate(s * (w / 4 + 0.2), h + 0.2 + rise / 2, 0), THATCH[(i + (s > 0 ? 1 : 0)) % 3]);
  k.beam([0, h + rise + 0.32, -d / 2 - 0.55], [0, h + rise + 0.32, d / 2 + 0.55], 0.13, DARK);
  k.door(0, 0.2, d / 2 + 0.02, 0.95, 1.5, DARK, WOOD);
  k.jar(w / 2 + 0.45, 0, d / 2 - 0.4, 0.5, '#a5694a', PALE).crate(-w / 2 - 0.5, 0, 0.6, 0.6, WOOD, 0.3);
  return k.build().solid;
}
/** 마을 한가운데의 우물 */
function well(): THREE.BufferGeometry {
  const k = new Kit(); k.cyl(0.95, 1.05, 0.75, 10, STONE).cyl(0.72, 0.72, 0.03, 10, '#2f4d57', 0, 0.74, 0);
  for (const s of [-1, 1]) k.beam([s * 0.85, 0.3, 0], [s * 0.85, 2.1, 0], 0.12, DARK);
  return k.beam([-1, 2.1, 0], [1, 2.1, 0], 0.13, DARK).cyl(0.17, 0.14, 0.28, 8, WOOD, 0, 1.2, 0).beam([0, 1.45, 0], [0, 2.1, 0], 0.03, PALE).build().solid;
}
/** 차양을 친 손수레와 부려 놓은 짐 */
function cart(): THREE.BufferGeometry {
  const k = new Kit(); k.box(2.1, 0.16, 1.2, WOOD, 0, 0.62, 0);
  for (const z of [-1, 1]) { k.box(2.1, 0.3, 0.08, DARK, 0, 0.78, z * 0.58); k.add(new THREE.CylinderGeometry(0.55, 0.55, 0.1, 14).rotateX(Math.PI / 2).translate(0.15, 0.55, z * 0.7), DARK); k.add(new THREE.CylinderGeometry(0.16, 0.16, 0.16, 8).rotateX(Math.PI / 2).translate(0.15, 0.55, z * 0.72), PALE); k.beam([-1, 0.7, z * 0.42], [-2.1, 0.5, z * 0.42], 0.08, WOOD); }
  for (const x of [-0.95, 0.95]) for (const z of [-1, 1]) k.beam([x, 0.7, z * 0.55], [x, 2.25, z * 0.55], 0.07, DARK);
  for (let i = 0; i < 4; i++) k.box(0.52, 0.06, 1.7, i % 2 ? PALE : CLOTH, -0.78 + i * 0.52, 2.25, 0);
  return k.crate(-0.5, 0.78, 0.1, 0.55, WOOD, 0.2).crate(0.45, 0.78, -0.15, 0.45, '#a07a4c', 0.6).jar(0.2, 0.78, 0.35, 0.45, '#a5694a', PALE).crate(1.6, 0, 0.9, 0.6, WOOD, 0.4).jar(1.7, 0, -0.5, 0.55, '#6f8a70', PALE).jar(1.3, 0, -1, 0.4, '#a5694a', PALE).build().solid;
}

const FAR_ID = 9e8;

export class Visitors {
  readonly group = new THREE.Group();
  private stall: THREE.Mesh | null = null;
  private town: { at: Vec2; group: THREE.Group } | null = null;
  private folk = new Map<number, Unit>();
  private spot = NaN;
  constructor(private solid: THREE.Material) {}

  update(state: GameState): void {
    const v = traderHere(state), h = state.hamlet;
    if (v && !this.stall) { this.stall = this.mesh(cart()); this.group.add(this.stall); }
    if (this.stall) this.stall.visible = !!v;
    if (this.stall && v && this.spot !== v.at.x) { // 벼랑에 박히지 않게 상인 둘레에서 가장 평평한 쪽에 세운다.
      this.spot = v.at.x;
      const base = heightAt(v.at.x, v.at.z), rough = (a: number): number => Math.max(...[1.2, 2.4, 3.6].map(r => Math.abs(heightAt(v.at.x + Math.sin(a) * r, v.at.z + Math.cos(a) * r) - base)));
      const a = Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2).reduce((p, q) => (rough(q) < rough(p) - 0.01 ? q : p)), x = v.at.x + Math.sin(a) * 2.4, z = v.at.z + Math.cos(a) * 2.4;
      this.stall.position.set(x, heightAt(x, z) - 0.03, z); this.stall.rotation.y = a;
    }
    if (this.town && (!h || this.town.at.x !== h.pos.x || this.town.at.z !== h.pos.z)) { this.group.remove(this.town.group); this.town = null; }
    if (h && !this.town) {
      const group = new THREE.Group(), put = (m: THREE.Mesh, x: number, z: number, ry = 0) => { m.position.set(x, heightAt(x, z) - 0.05, z); m.rotation.y = ry; group.add(m); };
      hamletWalls(h.pos).forEach((w, i) => put(this.mesh(i < HAMLET.huts.length ? hut(i) : well()), w.x, w.z, w.turn + Math.PI));
      this.group.add(group); this.town = { at: { ...h.pos }, group };
    }
  }
  /** 규칙의 유닛이 아닌 네 사람을 더한 모습. 그리는 데만 쓴다. 가까이 온 나를 바라본다. */
  cast(state: GameState, hero: Vec2): GameState {
    const v = traderHere(state), h = state.hamlet, spots: [number, Vec2][] = [];
    if (v) spots.push([0, v.at]);
    if (h) hamletWalls(h.pos).slice(0, HAMLET.huts.length).forEach((w, i) => { const r = 3.4, b = w.turn + (i - 1) * 0.3; spots.push([i + 1, { x: w.x - Math.sin(b) * r, z: w.z - Math.cos(b) * r }]); }); // 저마다 제 집 앞에 선다
    if (!spots.length) return state;
    // 어느 문명도 아닌 사람이라, 이 판에 없는 문명의 옷을 입힌다.
    const none = (Object.keys(OWN) as FactionId[]).find(f => !state.civs.some(c => !c.wild && c.factionId === f)) ?? 'moru', last = state.civs[state.civs.length - 1];
    const view: GameState = { ...state, civs: [...state.civs, { ...last, id: state.civs.length, factionId: none, wild: false }], units: [], nextId: FAR_ID };
    const guests = spots.map(([i, at]) => {
      let u = this.folk.get(i);
      if (!u) this.folk.set(i, (u = makeUnit(view, view.civs.length - 1, 'villager', at)));
      u.job = i === 2 ? 'builder' : 'gatherer'; u.carry = i === 0 ? { kind: 'herb', amount: 20 } : i === 3 ? { kind: 'food', amount: 20 } : null; // 상인과 한 사람은 짐을 안고 있다
      u.id = FAR_ID + i; u.civId = view.civs.length - 1; u.pos = at;
      const near = Math.hypot(hero.x - at.x, hero.z - at.z) < 14, to = near || !h || i === 0 ? hero : h.pos;
      u.facing = Math.atan2(to.x - at.x, to.z - at.z);
      return u;
    });
    view.units = [...state.units, ...guests];
    return view;
  }
  private mesh(geo: THREE.BufferGeometry): THREE.Mesh { const m = new THREE.Mesh(geo, this.solid); m.castShadow = m.receiveShadow = true; return m; }
}
