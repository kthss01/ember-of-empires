import * as THREE from 'three';
import { BEAT } from '../sim/config';
import { ITEMS } from '../sim/items';
import { carryMax, weaponOf } from '../sim/stats';
import type { GameState, Job, ResourceKind, Slot, Unit } from '../sim/types';
import { HAIRS, lookKey, SKINS, type Look } from './heroBody';
import { heroModel } from './heroDress';
import { Motion, type Drive } from './heroMotion';
import { BOW, loadModel, sackModel, shieldModel, toolModel, type ToolKind } from './heroTools';
import { makeRig, type BoneName, type Rig } from './rig';
import { clamp, TAU } from './sculpt';
import { heightAt } from './terrain';

// 주인공을 뼈대가 있는 모델로 그린다. 화면 한가운데 늘 보이는 사람이라 따로 공을 들인다.
const pick = <T>(list: readonly T[], id: number, salt: number): T => list[((id * 2654435761 + salt * 40503) >>> 7) % list.length];
const tierOf = (u: Unit, slot: Slot): number => (u.gear[slot] ? ITEMS[u.gear[slot]!.item].tier : 0);

/** 유닛의 겉모습. 진영, 직업, 시대, 입은 장비가 모두 드러난다. */
export function lookOf(state: GameState, u: Unit): Look {
  const civ = state.civs[u.civId];
  return { faction: civ.factionId, job: u.job, era: civ.era, skin: pick(SKINS, u.id, 1), hair: pick(HAIRS, u.id, 2), head: tierOf(u, 'head'), body: tierOf(u, 'body'), feet: tierOf(u, 'feet'), cloak: tierOf(u, 'cloak'), charm: u.gear.charm?.item ?? '' };
}

/** 쇠붙이에 비치는 하늘. 해가 있는 쪽이 밝다. */
function sky(): THREE.DataTexture {
  const w = 64, h = 32, data = new Uint16Array(w * h * 4), sun = new THREE.Vector3(38, 46, 22).normalize(), dir = new THREE.Vector3(), c = new THREE.Color();
  const top = new THREE.Color('#8fb8e8'), rim = new THREE.Color('#f3d9b8'), ground = new THREE.Color('#6f6548'), light = new THREE.Color('#ffe2b8');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const el = ((y + 0.5) / h - 0.5) * Math.PI, az = ((x + 0.5) / w - 0.5) * TAU, i = (y * w + x) * 4;
    dir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    if (el > 0) c.copy(rim).lerp(top, Math.sin(el) ** 0.6); else c.copy(rim).lerp(ground, Math.min(1, -el * 4));
    const glare = Math.max(0, dir.dot(sun));
    const shine = glare ** 300 * 26 + glare ** 10 * 0.7;
    c.multiplyScalar(1.15); c.r += light.r * shine; c.g += light.g * shine; c.b += light.b * shine;
    data[i] = THREE.DataUtils.toHalfFloat(c.r); data[i + 1] = THREE.DataUtils.toHalfFloat(c.g); data[i + 2] = THREE.DataUtils.toHalfFloat(c.b); data[i + 3] = THREE.DataUtils.toHalfFloat(1);
  }
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.LinearSRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
/** 천과 살, 쇠붙이, 스스로 빛나는 것 */
const MATS = [
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }),
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.9, envMap: sky(), envMapIntensity: 1.15, side: THREE.DoubleSide }),
  new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
];
/** 그림자만 드리우는 몸. 화면에는 그려지지 않는다. */
const SHADE = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
const STRING = new THREE.MeshBasicMaterial({ color: '#efe6cf' });
const basis = (x: [number, number, number], z: [number, number, number], at: [number, number, number]) => {
  const zz = new THREE.Vector3(...z).normalize(), xx = new THREE.Vector3(...x).addScaledVector(zz, -new THREE.Vector3(...x).dot(zz)).normalize();
  return new THREE.Matrix4().makeBasis(xx, new THREE.Vector3().crossVectors(zz, xx), zz).setPosition(...at);
};
/** 쓰지 않는 무기와 연장을 메거나 차는 자리 */
const STOW = {
  long: basis([0, 0, -1], [-0.4, 0.92, 0], [0.06, -0.25, -0.07]),
  heavy: basis([0, 0, -1], [-0.4, 0.92, 0], [0.12, -0.2, -0.08]),
  bow: basis([0, 0, -1], [-0.35, 0.94, 0], [0, 0.05, -0.2]),
  blade: basis([1, 0, 0], [0.08, -0.9, -0.42], [0.075, 0.03, 0.07]),
  tool: basis([-1, 0, 0], [0, 1, 0], [-0.075, -0.42, 0.02]),
  shield: new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, -0.02, -0.07),
  arm: new THREE.Matrix4().makeTranslation(0.075, -0.12, 0),
};
const JOB_TOOL: Record<Job, ToolKind | null> = { gatherer: 'axe', builder: 'hammer', crafter: 'hammer', soldier: null };
const DIG: ResourceKind[] = ['stone', 'copper', 'iron', 'gem', 'gold'];
const zAxis = new THREE.Vector3(0, 0, 1), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();

interface Hero {
  holder: THREE.Group; rig: Rig; body: THREE.SkinnedMesh; shade: THREE.SkinnedMesh; motion: Motion; key: string;
  tool: THREE.Mesh; arm: THREE.Mesh; shield: THREE.Mesh; load: THREE.Mesh; sack: THREE.Mesh; strings: THREE.Mesh[]; arrow: THREE.Mesh;
  x: number; z: number; f: number; vf: number; vs: number; turn: number; time: number; beat: number; count: number; act: number; ready: number; working: boolean; hand: number; used: boolean;
}

export class Heroes {
  readonly group = new THREE.Group();
  private list = new Map<number, Hero>();
  private models = new Map<string, ReturnType<typeof heroModel>>();

  /** 장비나 효과를 붙일 뼈. 그 사람이 뼈대 모델로 그려지고 있을 때만 돌려준다. */
  bone(unitId: number, name: BoneName): THREE.Bone | null { return this.list.get(unitId)?.rig.by[name] ?? null; }

  private make(u: Unit): Hero {
    const holder = new THREE.Group(), rig = makeRig(), empty = new THREE.BufferGeometry();
    const body = new THREE.SkinnedMesh(empty, MATS), shade = new THREE.SkinnedMesh(empty, SHADE);
    holder.add(rig.root, body, shade);
    for (const m of [body, shade]) { m.bind(rig.skeleton, new THREE.Matrix4()); m.frustumCulled = false; }
    body.receiveShadow = true; shade.castShadow = true;
    holder.scale.setScalar(1.02);
    const part = () => { const m = new THREE.Mesh(empty, MATS); m.castShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; return m; };
    const line = new THREE.CylinderGeometry(0.0028, 0.0028, 1, 4).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    const strings = [0, 1].map(() => new THREE.Mesh(line, STRING)), arrow = part();
    arrow.matrixAutoUpdate = true; arrow.geometry = ARROW();
    const h: Hero = { holder, rig, body, shade, motion: new Motion(u.id), key: '', tool: part(), arm: part(), shield: part(), load: part(), sack: part(), strings, arrow, x: u.pos.x, z: u.pos.z, f: u.facing, vf: 0, vs: 0, turn: 0, time: 0, beat: 0, count: 0, act: -1, ready: 0, working: false, hand: 0, used: true };
    h.arm.add(...strings, arrow);
    rig.by.back.add(h.load, h.sack);
    h.sack.geometry = sackModel(); h.sack.matrix.makeTranslation(0, -0.2, -0.13);
    this.group.add(holder);
    return h;
  }

  /** 가까이 있는 주인공 한 사람을 그린다. s.phase는 내려치는 순간에 맞춰 고쳐 쓴다(소리가 여기에 맞춘다). */
  show(state: GameState, u: Unit, s: { x: number; z: number; f: number; phase: number }, seen: boolean, dt: number): void {
    let h = this.list.get(u.id);
    if (!h) this.list.set(u.id, (h = this.make(u)));
    h.used = true; h.holder.visible = true; h.body.visible = seen;
    const look = lookOf(state, u), key = lookKey(look);
    if (key !== h.key) {
      let model = this.models.get(key);
      if (!model) this.models.set(key, (model = heroModel(look)));
      h.key = key; h.body.geometry = model.body; h.shade.geometry = model.shade;
    }
    // 화면에 보이는 자리의 변화에서 빠르기를 잰다
    const step = Math.max(dt, 1e-3), dx = (s.x - h.x) / step, dz = (s.z - h.z) / step, sin = Math.sin(s.f), cos = Math.cos(s.f), k = 1 - Math.exp(-dt * 10);
    h.vf += (dx * sin + dz * cos - h.vf) * k; h.vs += (dx * cos - dz * sin - h.vs) * k;
    h.turn += (Math.atan2(Math.sin(s.f - h.f), Math.cos(s.f - h.f)) / step - h.turn) * k;
    h.x = s.x; h.z = s.z; h.f = s.f;
    h.time = Math.abs(state.time - h.time) > 0.3 ? state.time : h.time + dt + (state.time - h.time - dt) * Math.min(1, dt * 6);
    const ride = u.vehicleId === null ? null : state.vehicles.find(v => v.id === u.vehicleId) ?? null;
    h.holder.position.set(s.x, heightAt(s.x, s.z), s.z);
    h.holder.rotation.y = s.f;

    const act = u.act, down = u.activity === 'down', weapon = weaponOf(u), t = h.time, aiming = !!u.hero?.aiming || (weapon === 'bow' && u.draw > 0.02);
    const working = !act && !down && (u.activity === 'gather' || u.activity === 'build'), striking = !!act && (act.kind === 'swing' || act.kind === 'skill'), craft = striking && act!.kind === 'skill' && u.job !== 'soldier';
    const fight = !down && !craft && (striking || u.blocking || aiming || (u.foughtAt > 0 && state.time - u.foughtAt < 4 && !working));
    h.ready += ((fight ? 1 : 0) - h.ready) * Math.min(1, dt * 7);
    // 일하는 박자는 규칙이 1초에 20번만 알려 주므로 사이를 부드럽게 잇는다
    if (working) {
      if (!h.working) { h.beat = u.beat; h.count = Math.floor((s.phase - Math.PI / 2) / TAU); }
      const err = u.beat - h.beat - Math.round(u.beat - h.beat);
      h.beat += dt / BEAT.every + err * Math.min(1, dt * 10);
      if (h.beat >= 1) { h.beat -= 1; h.count++; }
      h.beat = Math.max(0, h.beat);
      s.phase = Math.PI / 2 + TAU * (h.count + h.beat);
    }
    h.working = working;
    let wind = 0, follow = 0, mode = 'move';
    if (act) {
      const hit = act.hitAt - act.at;
      if (striking) { wind = hit > 0 ? clamp((t - act.at) / hit, 0, 1) : 1; follow = t < act.hitAt ? 0 : clamp((t - act.hitAt) / Math.max(0.05, act.until - act.hitAt), 0.001, 1); }
      else wind = clamp((t - act.at) / Math.max(0.05, act.until - act.at), 0, 1);
      if (striking) { // 맞히는 순간에 박자가 넘어가게 한다
        if (h.act !== act.at) { h.act = act.at; h.count = Math.floor((s.phase - Math.PI / 2) / TAU); }
        s.phase = Math.PI / 2 + TAU * (h.count + (follow > 0 ? 1.02 : wind * 0.98));
      }
      mode = `${act.kind}:${act.at}`;
    }
    const kindOfWork = u.activity === 'build' ? 'build' : u.carry && DIG.includes(u.carry.kind) ? 'mine' : u.carry?.kind === 'wood' || !u.carry ? 'chop' : 'reap';
    if (down) mode = 'down';
    else if (ride) mode = `ride:${ride.type}`;
    else if (!act) mode = u.blocking ? 'block' : aiming ? 'aim' : working ? `work:${kindOfWork}` : 'move';

    // 손에 든 것과 메거나 찬 것
    const by = h.rig.by, faction = look.faction, gear = u.gear;
    const workTool: ToolKind | null = working ? (kindOfWork === 'build' ? 'hammer' : kindOfWork === 'mine' ? 'pick' : 'axe') : craft ? JOB_TOOL[u.job] : null, own = JOB_TOOL[u.job];
    h.hand += ((workTool ? 1 : 0) - h.hand) * Math.min(1, dt * 12);
    const toolKind = workTool ?? (own && gear[own as Slot] ? own : null), inHand = !!workTool && !down && act?.kind !== 'drink';
    let support: number | null = null, held = false;
    if (toolKind) {
      const m = toolModel(toolKind, tierOf(u, toolKind as Slot), gear[toolKind as Slot]?.grade ?? 0, faction);
      h.tool.geometry = m.geo;
      place(h.tool, inHand ? by.gripR : by.hangR, inHand ? null : STOW.tool);
      if (inHand) { support = kindOfWork === 'reap' || toolKind === 'hammer' ? null : m.support; held = true; }
    }
    h.tool.visible = !!toolKind;
    const armed = !!gear.weapon, drawn = fight && !inHand && act?.kind !== 'drink' && h.ready > 0.25, bow = weapon === 'bow';
    if (armed || drawn) {
      const m = toolModel(weapon, tierOf(u, 'weapon'), gear.weapon?.grade ?? 0, faction);
      h.arm.geometry = m.geo;
      place(h.arm, drawn ? (bow ? by.gripL : by.gripR) : weapon === 'blade' ? by.hangL : by.back, drawn ? null : weapon === 'blade' ? STOW.blade : bow ? STOW.bow : weapon === 'spear' || weapon === 'gun' ? STOW.long : STOW.heavy);
      if (drawn && !bow) { support = m.support; held = true; }
    }
    h.arm.visible = armed || drawn;
    const shield = weapon === 'blade' && armed;
    if (shield) { h.shield.geometry = shieldModel(tierOf(u, 'weapon'), faction); place(h.shield, drawn ? by.foreArmL : by.back, drawn ? STOW.arm : STOW.shield); }
    h.shield.visible = shield;
    const carried = u.carry && u.carry.amount >= 1 && !down ? u.carry : null, basket = u.job === 'gatherer', full = carried ? clamp(carried.amount / carryMax(state, u), 0, 1) : 0;
    h.load.visible = !!carried; h.sack.visible = !!carried && !basket;
    if (carried) { h.load.geometry = loadModel(carried.kind); h.load.matrix.makeScale(1, 0.55 + 0.45 * full, 1).setPosition(0, basket ? 0.085 : -0.13, basket ? -0.14 : -0.13); }

    const d: Drive = {
      mode, fwd: h.vf, side: h.vs, turn: h.turn, wind, follow, beat: h.beat, weapon, step: act?.step ?? 0, skill: act?.kind === 'skill' ? act.skill : null,
      held, support, ready: h.ready * (inHand ? 0 : 1), load: full * (working ? 0.3 : 1), draw: u.draw, pitch: u.hero?.pitch ?? 0,
      dodge: act?.kind === 'dodge' ? [act.dir.x * sin + act.dir.z * cos, act.dir.x * cos - act.dir.z * sin] : [1, 0],
      seat: ride ? (ride.type === 'horse' ? 0.62 : 0.001) : 0, hurt: clamp(1 - (state.time - u.hurtAt) / 0.35, 0, 1) * (u.hurtAt > 0 ? 1 : 0), dt,
    };
    h.motion.update(h.rig, d);
    this.string(h, bow && h.arm.visible, bow && drawn && (mode === 'aim' || (striking && follow === 0)));
  }

  /** 활시위와 화살. 당기는 동안에는 시위가 오른손까지 꺾인다. */
  private string(h: Hero, bow: boolean, pull: boolean): void {
    const [a, b] = h.strings;
    a.visible = b.visible = bow;
    h.arrow.visible = bow && pull;
    if (!bow) return;
    const nock = v1.set(0, BOW.tipY, 0);
    if (pull) { h.arm.updateMatrixWorld(true); h.arm.worldToLocal(h.rig.by.gripR.getWorldPosition(nock)); }
    for (const [m, q] of [[a, 1], [b, -1]] as const) {
      m.position.set(0, BOW.tipY, q * BOW.tipZ);
      const to = v2.copy(nock).sub(m.position), len = to.length();
      m.quaternion.setFromUnitVectors(zAxis, to.divideScalar(len || 1)); m.scale.set(1, 1, len);
    }
    if (pull) { h.arrow.position.copy(nock); h.arrow.quaternion.setFromUnitVectors(zAxis, v2.set(0, -0.02, 0).sub(nock).normalize()); }
  }

  /** 이번에 그리지 않은 주인공은 숨기고, 사라진 주인공은 치운다. */
  sweep(alive: Set<number>): void {
    for (const [id, h] of this.list) {
      if (!alive.has(id)) { this.group.remove(h.holder); h.rig.skeleton.dispose(); this.list.delete(id); }
      else if (!h.used) h.holder.visible = false;
      h.used = false;
    }
  }
}

function place(m: THREE.Mesh, bone: THREE.Bone, at: THREE.Matrix4 | null): void {
  if (m.parent !== bone) bone.add(m);
  if (at) m.matrix.copy(at); else m.matrix.identity();
}

let arrowGeo: THREE.BufferGeometry | null = null;
function ARROW(): THREE.BufferGeometry {
  if (arrowGeo) return arrowGeo;
  const m = toolModel('spear', 1, 0, 'neoul').geo.clone(); // 창 모양을 줄여 화살로 쓴다
  return (arrowGeo = m.scale(0.45, 0.45, 0.36).translate(0, 0, 0.26));
}
