import * as THREE from 'three';
import type { Unit } from '../sim/types';
import { weaponOf } from '../sim/stats';
import { Kit } from './kit';

// 야만인의 시대별 임시 모습. 무기와 옷이 구별만 되게 간단히 만들었다. 정식 모델이 갖출 것은 docs/15-npc.md의 '야만인의 시대'에 적었다.
// 어느 민족도 떠올리지 않게 낡고 기운 옷과 주워 모은 물건으로만 꾸민다.

const WOOD = '#7a5638', DARK = '#4a3528', STONE = '#8d9093', IRON = '#8b9197', RUST = '#8a5a3c', HIDE = '#94714f', ROPE = '#cdb98c', RAG = '#8c4335';
const one = (make: (k: Kit) => void) => () => { const k = new Kit(); make(k); return k.build().solid; };
const tube = (r: number, z0: number, z1: number, y = 0, r2 = r) => new THREE.CylinderGeometry(r2, r, z1 - z0, 8).rotateX(Math.PI / 2).translate(0, y, (z0 + z1) / 2);

/** 손에 드는 것은 쥐는 자리가 원점이고 z+가 앞이다. 몸에 걸치는 것(b_)은 발밑이 원점이다. */
export const BANDS: Record<string, () => THREE.BufferGeometry> = {
  w_club: one(k => { k.add(tube(0.028, -0.12, 0.62, 0, 0.075), WOOD).ball(0.095, DARK, 0, 0, 0.6); for (const z of [0.42, 0.52]) for (const q of [-1, 1]) k.ball(0.035, STONE, q * 0.07, 0.02, z); }),
  w_sling: one(k => { k.beam([0, 0, 0], [0.03, -0.3, 0.05], 0.018, ROPE).beam([0, 0, 0], [-0.03, -0.3, 0.05], 0.018, ROPE).ball(0.07, STONE, 0, -0.33, 0.05); }),
  w_spear: one(k => { k.add(tube(0.022, -0.75, 1.1), WOOD).add(new THREE.ConeGeometry(0.06, 0.3, 4).scale(1, 1, 0.4).rotateX(Math.PI / 2).translate(0, 0, 1.24), STONE).add(tube(0.032, 1, 1.1), ROPE); }),
  w_sword: one(k => { k.add(tube(0.02, -0.08, 0.1), DARK).box(0.16, 0.03, 0.03, RUST, 0, -0.015, 0.1).box(0.02, 0.075, 0.6, IRON, 0, -0.037, 0.41); }),
  w_axe: one(k => { k.add(tube(0.024, -0.28, 0.72), WOOD).box(0.03, 0.27, 0.18, IRON, 0, -0.27, 0.6).box(0.05, 0.08, 0.14, RUST, 0, -0.02, 0.6); }),
  w_maul: one(k => { k.add(tube(0.028, -0.35, 0.8), WOOD).add(new THREE.CylinderGeometry(0.11, 0.11, 0.36, 8).translate(0, 0, 0.78), IRON); for (const y of [-0.15, 0.11]) k.cyl(0.125, 0.125, 0.04, 8, RUST, 0, y, 0.78); }),
  w_bow: one(k => { for (const q of [-1, 1]) k.beam([0, 0, 0.06], [0, q * 0.36, 0], 0.035, WOOD).beam([0, q * 0.36, 0], [0, q * 0.6, -0.12], 0.026, WOOD); k.beam([0, 0.6, -0.12], [0, -0.6, -0.12], 0.01, ROPE); }),
  w_gun: one(k => { k.box(0.05, 0.13, 0.32, WOOD, 0, -0.12, -0.2).box(0.045, 0.06, 0.5, WOOD, 0, -0.03, 0.2).add(tube(0.02, 0, 0.98, 0.045), '#5f676d').box(0.03, 0.08, 0.06, RUST, 0.03, 0.02, 0.02); }),
  /** 연발총: 짧고 굵으며 총알 상자가 달렸다 */
  w_repeater: one(k => { k.box(0.05, 0.12, 0.26, DARK, 0, -0.1, -0.2).box(0.06, 0.11, 0.42, '#50565a', 0, -0.03, 0.14).add(tube(0.018, 0.3, 0.72, 0.03), '#3c4144').box(0.045, 0.2, 0.09, RUST, 0, -0.22, 0.16); }),
  /** 방패는 가운데가 원점이고 z+가 바깥이다 */
  w_planks: one(k => { for (let i = -2; i < 3; i++) k.box(0.115, 0.62 - Math.abs(i) * 0.07, 0.035, i % 2 ? '#8d6846' : WOOD, i * 0.12, -0.31 + Math.abs(i) * 0.035, 0); k.box(0.56, 0.06, 0.02, IRON, 0, 0.1, 0.025).box(0.56, 0.06, 0.02, IRON, 0, -0.17, 0.025); }),
  w_plate: one(k => { k.box(0.56, 0.95, 0.03, '#6e757a', 0, -0.55, 0).box(0.44, 0.3, 0.02, RUST, 0.04, -0.4, 0.02).box(0.3, 0.05, 0.03, '#23282b', 0, 0.22, 0.01); for (const x of [-0.24, 0.24]) for (const y of [-0.48, 0.34]) k.ball(0.022, IRON, x, y, 0.02); }),
  b_0: one(k => { k.add(new THREE.CylinderGeometry(0.2, 0.36, 0.26, 9).scale(1, 1, 0.8).translate(0, 1.3, 0), HIDE).ball(0.2, '#7d6146', 0, 1.77, -0.03, 0.8); }),
  b_1: one(k => { k.add(new THREE.ConeGeometry(0.235, 0.34, 8).rotateX(-0.22).translate(0, 1.93, -0.06), '#8a6c4a').add(new THREE.CylinderGeometry(0.17, 0.34, 0.2, 9).scale(1, 1, 0.8).translate(0, 1.36, 0), '#8a6c4a').box(0.07, 0.62, 0.03, ROPE, 0.02, 0.85, 0.235); }),
  b_2: one(k => { k.cyl(0.12, 0.215, 0.17, 9, '#5c4432', 0, 1.76, 0).cyl(0.225, 0.225, 0.035, 9, IRON, 0, 1.75, 0).box(0.42, 0.4, 0.05, '#5c4432', 0, 0.98, 0.21); for (const x of [-0.12, 0, 0.12]) k.ball(0.025, IRON, x, 1.2, 0.24); }),
  b_3: one(k => { k.cyl(0.25, 0.29, 0.05, 10, '#4d4036', 0, 1.78, 0).cyl(0.17, 0.2, 0.13, 10, '#4d4036', 0, 1.82, 0).add(new THREE.CylinderGeometry(0.17, 0.24, 0.16, 9).translate(0, 1.44, 0), RAG).beam([-0.24, 1.32, 0.17], [0.24, 0.92, 0.2], 0.05, DARK); }),
  b_4: one(k => { k.cyl(0.2, 0.215, 0.14, 10, '#55604c', 0, 1.77, 0).box(0.26, 0.03, 0.14, '#454e3e', 0, 1.77, 0.22).box(0.3, 0.07, 0.05, '#2a2f31', 0, 1.84, 0.19).box(0.44, 0.36, 0.06, '#565b50', 0, 0.98, 0.2).box(0.13, 0.12, 0.06, '#3f443b', -0.12, 0.98, 0.25).box(0.13, 0.12, 0.06, '#3f443b', 0.12, 0.98, 0.25); }),
  /** 두목의 어깨 망토와 허리 천 */
  b_chief: one(k => { const cape = new THREE.CylinderGeometry(0.26, 0.5, 0.95, 9, 2, true, Math.PI * 0.6, Math.PI * 0.8); k.add(cape.clone().translate(0, 0.92, -0.05), RAG).add(cape.scale(0.97, 1, 0.97).scale(-1, 1, 1).translate(0, 0.92, -0.05), '#6b3329').add(new THREE.CylinderGeometry(0.28, 0.29, 0.1, 9).scale(1, 1, 0.78).translate(0, 0.98, 0), RAG); }),
};
/** 시대마다 다른 옷 색 */
const CLOTH = ['#a98a68', '#b8935c', '#94806f', '#7f7769', '#77806a'];

export interface Band { era: number; cloth: string; wear: string; tool: string; shield: string | null; chief: boolean }
/** 야만인이면 무엇을 입고 들었는지. 시대는 태어날 때 새겨진 garb, 무기는 규칙의 weaponOf를 그대로 읽는다. */
export function bandOf(u: Unit): Band | null {
  if (u.kind !== 'raider' && u.kind !== 'slinger' && u.kind !== 'chief') return null;
  const era = u.garb ?? 0, w = weaponOf(u);
  const tool = w === 'blade' ? (era ? 'w_sword' : 'w_club') : w === 'bow' ? (era ? 'w_bow' : 'w_sling') : w === 'gun' ? (era > 3 ? 'w_repeater' : 'w_gun') : w === 'cleaver' ? 'w_axe' : w === 'maul' ? 'w_maul' : 'w_spear';
  return { era, cloth: CLOTH[era], wear: `b_${era}`, tool, shield: w === 'blade' && era >= 2 ? (era > 3 ? 'w_plate' : 'w_planks') : null, chief: u.kind === 'chief' };
}
