import * as THREE from 'three';
import { FACTIONS } from '../sim/config';
import type { FactionId, ResourceKind, StyleId } from '../sim/types';
import { grenadeModel, isShooter, magazineModel, restModel, shooterModel } from './arms';
import { handModel, isHand, sparesModel } from './armsHand';
import { lateModel, lateShield } from './armsLate';
import { emblem } from './emblem';
import { CIVS } from './looks';
import { GLOW, METAL, shaded, SkinKit, SOFT } from './rig';
import { ball, ease, facet, sweep, type P3 } from './sculpt';
import { BOW, EDGES, FLINT, GRADE, Maker, METALS, plate, rock, rod, STONE, WOOD, wrap, type ToolKind, type ToolModel } from './toolKit';

export { BOW, grenadeModel, magazineModel, restModel, sparesModel, type ToolKind, type ToolModel };

const cache = new Map<string, ToolModel>();
/**
 * 손에 드는 연장과 무기 하나. style은 쓰는 법이 다른 새 종류(ITEMS[id].style)로, 주면 그 종류의 모습을 돌려준다.
 * 새 종류와 4, 5단계는 문명마다 따로 만든 모양이 없어 모두 같은 모습이고, 진영은 감아 둔 천의 색으로 드러난다.
 */
export function toolModel(kind: ToolKind, tier: number, grade: number, faction: FactionId, style?: StyleId): ToolModel {
  const key = style ? `${kind}|${tier}|${grade}|${faction}|${style}` : `${kind}|${tier}|${grade}|${faction}`, hit = cache.get(key);
  if (hit) return hit;
  // 새 종류와 굴뚝, 번갯불의 무기는 따로 만든 모습을 쓴다. 4단계가 넘는 연장은 없으니 3단계의 모습으로 그린다.
  const made = style && isShooter(style) ? shooterModel(style, tier, grade, faction) : style && isHand(style) ? handModel(style, tier, grade, faction)
    : tier > 3 ? lateModel(kind, tier, grade, faction) ?? (kind === 'gun' ? shooterModel(tier > 4 ? 'auto' : 'rifle', tier, grade, faction) : toolModel(kind, 3, grade, faction)) : null;
  if (made) { cache.set(key, made); return made; }
  const own = CIVS[faction].tool?.(kind, tier, grade); // 문명이 따로 만든 모양이 있으면 그것을 쓴다
  if (own) { cache.set(key, own); return own; }
  const m = new Maker(tier, grade), color = FACTIONS[faction].color;
  let support: number | null = null;
  if (kind === 'axe') {
    m.shaft(-0.13, tier ? 0.5 : 0.42, 0.015);
    if (tier === 0) m.soft(rock(0.05, 0, -0.03, 0.38, 0.5, 1.2, 0.8), STONE).lash(0.38, 0.015);
    else if (tier === 1) m.soft(rock(0.062, 0, -0.045, 0.45, 0.42, 1.5, 0.95, 0.4), FLINT).soft(rock(0.03, 0, -0.125, 0.455, 0.3, 1, 1.3), '#7b828a').lash(0.45, 0.015);
    else if (tier === 2) m.hard(plate([[0.4, 0.03], [0.5, 0.034], [0.535, -0.02], [0.565, -0.15], [0.47, -0.168], [0.385, -0.14], [0.418, -0.03]], 0.03), m.metal).hard(rod(0.41, 0.5, 0.024, 0.024, 6), '#a36c35');
    else m.hard(plate([[0.405, 0.03], [0.5, 0.032], [0.52, -0.03], [0.56, -0.175], [0.435, -0.2], [0.4, -0.085], [0.43, -0.03]], 0.028), m.metal).hard(plate([[0.44, -0.16], [0.556, -0.172], [0.56, -0.19], [0.436, -0.212]], 0.012, 0.004), m.edge).hard(rod(0.41, 0.5, 0.023, 0.023, 6), '#7d8790');
    support = -0.1;
  } else if (kind === 'pick') {
    m.shaft(-0.13, 0.56, 0.016);
    const arc = (reach: number, back: number): P3[] => [[0, -reach, 0.44], [0, -reach * 0.55, 0.515], [0, 0, 0.535], [0, back * 0.6, 0.52], [0, back, 0.47]];
    if (tier === 0) m.soft(sweep([[0, -0.16, 0.4], [0, -0.06, 0.47], [0, 0.02, 0.49]], t => 0.02 - t * 0.008 + (t < 0.2 ? -0.01 : 0), 6, 8), '#e6dcc3').lash(0.47, 0.016); // 사슴뿔
    else if (tier === 1) m.soft(rock(0.05, 0, -0.07, 0.5, 0.5, 2.2, 0.6, 0.3), FLINT).soft(rock(0.045, 0, 0.05, 0.5, 0.6, 0.9, 0.7), STONE).lash(0.5, 0.016);
    else m.hard(sweep(arc(0.2, tier === 3 ? 0.2 : 0.09), t => [0.017, 0.006 + 0.014 * Math.sin(Math.min(1, t * 0.9 + 0.1) * Math.PI)], 6, 14, new THREE.Vector3(1, 0, 0)), m.metal).hard(rod(0.5, 0.565, 0.026, 0.026, 6), tier === 3 ? '#7d8790' : '#a36c35');
    support = -0.1;
  } else if (kind === 'hammer') {
    m.shaft(-0.1, 0.33, 0.015, 0.16);
    if (tier === 0) m.soft(rock(0.052, 0, 0, 0.3, 0.9, 1.25, 0.85), STONE).lash(0.3, 0.015);
    else if (tier === 1) m.soft(facet(new THREE.BoxGeometry(0.07, 0.15, 0.075).translate(0, 0, 0.3)), FLINT).lash(0.3, 0.03);
    else {
      m.hard(facet(new THREE.BoxGeometry(0.062, 0.13, 0.07).translate(0, -0.005, 0.3)), m.metal).hard(facet(new THREE.BoxGeometry(0.074, 0.03, 0.082).translate(0, -0.075, 0.3)), m.edge);
      m.hard(tier === 3 ? plate([[0.27, 0.05], [0.33, 0.05], [0.325, 0.12], [0.3, 0.135]], 0.05, 0.006) : facet(new THREE.BoxGeometry(0.074, 0.03, 0.082).translate(0, 0.065, 0.3)), tier === 3 ? m.metal : m.edge);
    }
  } else if (kind === 'blade') {
    if (tier === 0) m.soft(sweep([[0, 0, -0.1], [0, 0, 0.2], [0, -0.01, 0.52]], t => 0.014 + t * 0.022, 7, 8), WOOD[0]).soft(rock(0.04, 0, -0.01, 0.5, 0.9, 1, 1.2), WOOD[1]); // 몽둥이
    else {
      m.shaft(-0.075, 0.08, 0.014, 0.1).hard(ball(0.021, 0, 0, -0.088, 1, 1, 1.1, 7), tier > 1 ? m.metal : STONE);
      if (tier === 1) { // 나무 날에 돌조각을 박았다
        m.soft(plate([[0.08, -0.02], [0.5, -0.032], [0.58, 0], [0.5, 0.032], [0.08, 0.02]], 0.022, 0.006), WOOD[1]);
        for (let i = 0; i < 6; i++) for (const q of [-1, 1]) m.soft(rock(0.024, 0, q * (0.03 + i * 0.0015), 0.15 + i * 0.07, 0.35, 1, 1.1, i), i % 2 ? FLINT : '#454a51');
      } else {
        const pts: [number, number][] = tier === 2 ? [[0.085, -0.02], [0.2, -0.026], [0.42, -0.044], [0.55, -0.03], [0.65, 0], [0.55, 0.03], [0.42, 0.044], [0.2, 0.026], [0.085, 0.02]] : [[0.085, -0.03], [0.62, -0.024], [0.72, 0], [0.62, 0.024], [0.085, 0.03]];
        m.hard(plate(pts, 0.016, 0.014), m.metal).hard(rod(0.1, tier === 2 ? 0.5 : 0.58, 0.007, 0.004, 4), m.edge);
        m.hard(facet(new THREE.BoxGeometry(0.03, tier === 2 ? 0.1 : 0.15, 0.022).translate(0, 0, 0.083)), tier === 2 ? '#a36c35' : '#e6b450');
      }
    }
  } else if (kind === 'spear') {
    m.shaft(-0.72, 1.16, 0.014, 0.9);
    if (tier <= 1) m.soft(rock(0.05, 0, 0, 1.24, 0.3, 0.75, 2.2), FLINT).lash(1.15, 0.014);
    else {
      m.hard(plate(tier === 2 ? [[1.14, -0.014], [1.22, -0.042], [1.42, 0], [1.22, 0.042], [1.14, 0.014]] : [[1.14, -0.016], [1.2, -0.034], [1.5, 0], [1.2, 0.034], [1.14, 0.016]], 0.018, 0.012), m.metal).hard(rod(1.08, 1.18, 0.019, 0.015, 6), tier === 2 ? '#a36c35' : '#7d8790');
      if (tier === 3) m.hard(facet(new THREE.BoxGeometry(0.014, 0.13, 0.02).translate(0, 0, 1.13)), m.metal);
    }
    for (const q of [-1, 1]) m.soft(sweep([[q * 0.016, 0, 1.07], [q * 0.035, -0.06, 1.04], [q * 0.03, -0.13, 1.03]], t => [0.014 * (1 - t * 0.5), 0.003], 4, 6, new THREE.Vector3(q, 0, 0)), color); // 진영 색 술
    support = 0.46;
  } else if (kind === 'cleaver') {
    m.shaft(-0.34, 0.78, 0.017, 0.4);
    if (tier <= 1) m.soft(rock(0.1, 0, -0.07, 0.66, 0.22, 1.5, 1.25, 0.5), FLINT).soft(rock(0.05, 0, -0.2, 0.67, 0.2, 1, 1.5), '#454a51').lash(0.66, 0.017);
    else {
      m.hard(plate(tier === 2 ? [[0.56, 0.02], [0.74, 0.03], [0.8, -0.08], [0.82, -0.27], [0.66, -0.3], [0.5, -0.25], [0.56, -0.08]] : [[0.56, 0.03], [0.76, 0.03], [0.79, -0.1], [0.84, -0.3], [0.62, -0.33], [0.53, -0.14], [0.585, -0.06]], 0.032, 0.02), m.metal);
      m.hard(rod(0.57, 0.75, 0.026, 0.026, 6), tier === 2 ? '#a36c35' : '#7d8790');
      if (tier === 3) m.hard(plate([[0.6, 0.03], [0.72, 0.03], [0.66, 0.16]], 0.022, 0.008), m.metal); // 뒤쪽 가시
    }
    support = -0.26;
  } else if (kind === 'maul') {
    m.shaft(-0.4, 0.82, 0.019, 0.4);
    if (tier <= 1) m.soft(rock(0.13, 0, 0, 0.74, 0.8, 1.25, 0.85, 0.3), STONE).lash(0.62, 0.019).lash(0.86, 0.016);
    else {
      m.hard(facet(new THREE.CylinderGeometry(0.085, 0.085, 0.3, tier === 2 ? 8 : 6).translate(0, 0, 0.74)), m.metal);
      for (const q of [-1, 1]) m.hard(facet(new THREE.CylinderGeometry(0.095, 0.095, 0.035, tier === 2 ? 8 : 6).translate(0, q * 0.14, 0.74)), m.edge);
      if (tier === 3) m.hard(facet(new THREE.ConeGeometry(0.03, 0.1, 5).rotateX(Math.PI / 2).translate(0, 0, 0.88)), m.edge);
    }
    support = -0.3;
  } else if (kind === 'bow') {
    // 활은 왼손에 쥔다. 팔을 뻗으면 y-가 과녁 쪽이고 시위는 y+ 쪽에 걸린다.
    const bend = tier === 1 ? 0 : tier === 2 ? 0.05 : 0.085, limb = (q: number): P3[] => [[0, 0, q * 0.04], [0, 0.015, q * 0.3], [0, BOW.tipY + bend, q * 0.5], [0, BOW.tipY, q * BOW.tipZ]];
    for (const q of [-1, 1]) m.soft(sweep(limb(q), t => [0.017 - t * 0.008, 0.011 - t * 0.005], 6, 14, new THREE.Vector3(0, 1, 0)), tier === 1 ? WOOD[1] : tier === 2 ? '#d9c9a3' : '#3d2c26');
    m.soft(rod(-0.06, 0.06, 0.017, 0.017, 7), tier === 3 ? color : '#5e3b29');
    if (tier > 1) for (const q of [-1, 1]) m.hard(rod(q * (BOW.tipZ - 0.035), q * (BOW.tipZ + 0.005), 0.009, 0.006, 5).translate(0, BOW.tipY, 0), tier === 2 ? m.metal : '#e6b450');
    if (grade > 0) m.soft(wrap(0.08, 0.02, 0.006), GRADE[grade]);
  } else { // 화승총
    m.soft(sweep([[0, -0.07, -0.4], [0, -0.035, -0.2], [0, 0, 0], [0, 0.012, 0.3], [0, 0.014, 0.56]], t => [0.02 - t * 0.006, 0.05 - 0.032 * ease(t, 0, 0.45)], 6, 14, new THREE.Vector3(0, 1, 0)), WOOD[3]);
    m.hard(rod(-0.06, 0.92, 0.016, 0.013, 8).translate(0, 0.038, 0), '#8d979e').hard(rod(0.89, 0.93, 0.018, 0.018, 8).translate(0, 0.038, 0), '#6b7680');
    m.hard(sweep([[0.022, 0.03, 0.02], [0.03, 0.075, 0.0], [0.026, 0.07, -0.05]], () => 0.006, 4, 6), '#c98a48').hard(facet(new THREE.BoxGeometry(0.012, 0.03, 0.09).translate(0.022, 0.02, 0.03)), '#c98a48');
    for (const z of [0.2, 0.5]) m.hard(wrap(z, 0.024, 0.005).translate(0, 0.022, 0), '#e6b450');
    if (grade > 0) m.soft(wrap(-0.12, 0.03, 0.006).scale(0.7, 1.6, 1).translate(0, -0.02, 0), GRADE[grade]);
    support = 0.36;
  }
  const out = { geo: m.k.build(), support };
  cache.set(key, out);
  return out;
}

/** 방패. 왼팔 바깥에 붙고 x+가 바깥을 본다. 높이는 y, 너비는 z이고 아래팔은 z를 따라 지나간다. 단계가 오르면 가죽에서 청동 테, 강철 테로 바뀐다. */
export function shieldModel(tier: number, faction: FactionId): THREE.BufferGeometry {
  const key = `shield|${tier}|${faction}`, hit = cache.get(key);
  if (hit) return hit.geo;
  const own = tier > 3 ? lateShield(Math.min(5, tier), faction) : CIVS[faction].shield?.(tier); // 굴뚝과 번갯불의 방패는 문명이 함께 쓴다
  if (own) { cache.set(key, { geo: own, support: null }); return own; }
  const k = new SkinKit(), color = FACTIONS[faction].color, r = tier === 1 ? 0.25 : 0.29, tall = tier === 3 ? 1.28 : 1, mat = tier > 1 ? METAL : SOFT;
  const disc = (rad: number, thick: number, x: number, seg = 18) => new THREE.CylinderGeometry(rad, rad, thick, seg).rotateZ(-Math.PI / 2).scale(1, tall, 1).translate(x, 0, 0);
  k.add(disc(r, 0.024, 0), shaded(tier === 1 ? '#b08a5e' : color, v => ease(Math.hypot(v.y / tall, v.z), r * 0.3, r) * 0.35), 'root');
  k.add(new THREE.TorusGeometry(r, 0.014, 5, 20).rotateY(Math.PI / 2).scale(1, tall, 1).translate(0.006, 0, 0), tier === 1 ? '#6f4a33' : METALS[tier], 'root', mat);
  k.add(ball(0.06, 0.012, 0, 0, 0.6, 1, 1, 8), tier === 1 ? '#6f4a33' : EDGES[tier], 'root', mat);
  if (tier === 1) for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.add(sweep([[0.014, Math.sin(a) * 0.07, Math.cos(a) * 0.07], [0.014, Math.sin(a) * r * 0.92, Math.cos(a) * r * 0.92]], () => 0.006, 4, 2), '#d6c39a', 'root'); }
  else k.add(emblem(faction, (x, y) => new THREE.Vector3(0.0135, y * r * 0.62 * tall, -x * r * 0.62)), tier === 3 ? '#e6b450' : '#f1e4c4', 'root', tier === 3 ? METAL : SOFT);
  for (const z of [-0.07, 0.07]) k.add(new THREE.TorusGeometry(0.05, 0.008, 4, 8, Math.PI).rotateZ(Math.PI / 2).translate(-0.012, 0, z), '#6f4a33', 'root'); // 팔을 끼우는 끈. 아래팔은 z를 따라 지나간다
  const geo = k.build();
  cache.set(key, { geo, support: null });
  return geo;
}

const LOADS: Record<ResourceKind, (k: SkinKit) => void> = {
  wood: k => { for (let i = 0; i < 5; i++) k.add(new THREE.CylinderGeometry(0.036, 0.04, 0.42, 6).rotateZ(Math.PI / 2 + (i - 2) * 0.05).translate((i % 2) * 0.02 - 0.01, 0.03 + Math.floor(i / 3) * 0.066, (i % 3) * 0.075 - 0.075), i % 2 ? '#94663c' : '#7d5532', 'root'); },
  stone: k => chunks(k, ['#9ba0a2', '#84898c', '#b0b4b5']),
  copper: k => chunks(k, ['#8a7a70', '#c97b45', '#d99a62']),
  iron: k => chunks(k, ['#5f6670', '#737b86', '#8d6a55']),
  coal: k => chunks(k, ['#24262b', '#35383f', '#1b1c20']),
  oil: k => chunks(k, ['#2c2430', '#463a4c', '#1d1822']),
  gold: k => chunks(k, ['#9a8f7a', '#e8b54a', '#f3d27a']),
  gem: k => { for (let i = 0; i < 5; i++) k.add(facet(new THREE.OctahedronGeometry(0.045).scale(0.6, 1.5, 0.6).rotateZ((i - 2) * 0.3).translate((i - 2) * 0.05, 0.07, (i % 2) * 0.07 - 0.03)), i % 2 ? '#8fd6e8' : '#bfeaf3', 'root', GLOW); },
  food: k => { for (let i = 0; i < 9; i++) k.add(ball(0.042, ((i % 3) - 1) * 0.07, 0.04 + (i % 2) * 0.03, (Math.floor(i / 3) - 1) * 0.065, 1, 1, 1, 6), i % 3 ? '#d5476a' : '#a83a5c', 'root'); k.add(ball(0.05, 0.03, 0.09, 0, 1.4, 0.3, 1, 5), '#5f9a4c', 'root'); },
  meat: k => { k.add(ball(0.085, 0, 0.06, 0, 1.3, 0.75, 0.9, 8), '#a8483c', 'root').add(ball(0.05, 0.1, 0.07, 0, 1.2, 0.7, 0.8, 6), '#c4685a', 'root').add(new THREE.CylinderGeometry(0.014, 0.014, 0.12, 5).rotateZ(Math.PI / 2).translate(-0.14, 0.06, 0), '#efe6cf', 'root'); },
  hide: k => { k.add(new THREE.CylinderGeometry(0.07, 0.07, 0.36, 8).rotateZ(Math.PI / 2).translate(0, 0.06, 0), '#9b7350', 'root').add(new THREE.CylinderGeometry(0.072, 0.072, 0.03, 8).rotateZ(Math.PI / 2).translate(0.09, 0.06, 0), '#d6c39a', 'root').add(new THREE.CylinderGeometry(0.072, 0.072, 0.03, 8).rotateZ(Math.PI / 2).translate(-0.09, 0.06, 0), '#d6c39a', 'root'); },
  herb: k => { for (let i = 0; i < 7; i++) k.add(sweep([[(i - 3) * 0.035, 0, 0], [(i - 3) * 0.05, 0.1, (i % 2) * 0.05 - 0.02], [(i - 3) * 0.07, 0.17, (i % 3) * 0.04 - 0.04]], t => [0.02 * Math.sin(Math.min(1, t + 0.15) * Math.PI) + 0.003, 0.003], 4, 6, new THREE.Vector3(0, 0, 1)), i % 2 ? '#6fa35a' : '#8cbf6a', 'root'); },
  fiber: k => { for (let i = 0; i < 6; i++) k.add(new THREE.CylinderGeometry(0.012, 0.022, 0.34, 5).rotateZ((i - 2.5) * 0.12).translate((i - 2.5) * 0.03, 0.14, (i % 2) * 0.03), i % 2 ? '#cdbf83' : '#e0d49c', 'root'); k.add(new THREE.TorusGeometry(0.06, 0.01, 4, 8).rotateX(Math.PI / 2).translate(0, 0.08, 0.015), '#8c6242', 'root'); },
};
function chunks(k: SkinKit, colors: string[]): void {
  for (let i = 0; i < 6; i++) k.add(rock(0.06 - (i % 3) * 0.008, ((i % 3) - 1) * 0.075, 0.04 + (i > 2 ? 0.055 : 0), ((i % 2) - 0.5) * 0.09, 1, 0.85, 1, i), colors[i % colors.length], 'root');
}
/** 등에 진 자원. 바닥 가운데가 원점이다. */
export function loadModel(kind: ResourceKind): THREE.BufferGeometry {
  const key = `load|${kind}`, hit = cache.get(key);
  if (hit) return hit.geo;
  const k = new SkinKit();
  LOADS[kind](k);
  const geo = k.build();
  cache.set(key, { geo, support: null });
  return geo;
}
/** 바구니가 없는 사람이 자원을 담아 메는 자루 */
export function sackModel(): THREE.BufferGeometry {
  const hit = cache.get('sack');
  if (hit) return hit.geo;
  const k = new SkinKit();
  k.add(ball(0.15, 0, -0.1, 0, 1.15, 0.85, 0.8, 9), shaded('#cdb890', (_v, n) => ease(n.y, 0.2, -0.8) * 0.5), 'root').add(new THREE.TorusGeometry(0.1, 0.012, 4, 10).rotateX(Math.PI / 2).translate(0, 0, 0), '#8c6242', 'root');
  const geo = k.build();
  cache.set('sack', { geo, support: null });
  return geo;
}
