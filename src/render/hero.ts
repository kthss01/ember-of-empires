import { lookEra } from '../sim/era';
import * as THREE from 'three';
import { swingPose } from '../sim/combat';
import { BEAT } from '../sim/config';
import { armsOf, reloading as reloadingOf, spearsOf } from '../sim/arms';
import { openSeat } from '../sim/ride-crew';
import { floating } from '../sim/ride-move';
import { ITEMS } from '../sim/items';
import { carryMax, weaponOf } from '../sim/stats';
import type { GameState, Job, ResourceKind, Slot, Unit, WeaponKind } from '../sim/types';
import { shown } from '../sim/wardrobe';
import { LEAD, type Followed } from './follow';
import { lookKey, type Look } from './heroBody';
import { heroModel } from './heroDress';
import { aboard, OWN_RIDES, ownSeat } from './own-rides';
import { CIVS } from './looks';
import { FETCH, Motion, WELL, type Drive } from './heroMotion';
import { paint } from './kit';
import { BOW, grenadeModel, loadModel, magazineModel, restModel, sackModel, shieldModel, sparesModel, toolModel, type ToolKind, type ToolModel } from './heroTools';
import { makeRig, type BoneName, type Rig } from './rig';
import { clamp, ease, lerp, TAU } from './sculpt';
import { heightAt } from './terrain';

// 주인공을 뼈대가 있는 모델로 그린다. 화면 한가운데 늘 보이는 사람이라 따로 공을 들인다.
/** 가까운 수도 멀리 흩어 놓는다. */
const mix = (n: number): number => { n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); n = Math.imul(n ^ (n >>> 16), 0x45d9f3b); return (n ^ (n >>> 16)) >>> 0; };
/**
 * 모습이 마련된 마지막 장비 단계. 그보다 높은 단계의 장비는 이 단계의 모습으로 그린다. 연장은 3단계까지, 무기와 방패는 5단계까지 있다.
 * 옷(머리, 몸, 발, 겉옷)은 큰길까지의 차림에서는 3단계까지, 굴뚝과 번갯불의 차림을 만든 문명(looks의 late)은 그 시대에 5단계까지 그린다.
 */
const LOOK_TIER = 3, LATE_TIER = 5, ARM_TIER = 5;
const tierOf = (u: Unit, slot: Slot, cap = LOOK_TIER): number => (u.gear[slot] ? Math.min(slot === 'weapon' ? ARM_TIER : cap, ITEMS[u.gear[slot]!.item].tier) : 0);

/** 유닛의 겉모습. 진영, 직업, 시대, 입은 장비가 모두 드러난다. */
export function lookOf(state: GameState, u: Unit): Look {
  const civ = state.civs[u.civId], c = CIVS[civ.factionId], worn = shown(u); // 갈아입은 의상이 있으면 그 모습이 앞선다.
  // 같은 문명이라도 사람마다, 판마다 살빛과 머리색이 갈린다
  const who = mix(mix(u.id * 31 + u.civId * 7 + civ.factionId.charCodeAt(0)) ^ (state.landSeed ?? 0));
  const late = (worn.era === undefined ? Math.max(0, Math.min(civ.era, c.tones.length - 1) - 2) : 0) as 0 | 1 | 2, cap = late && c.late ? LATE_TIER : LOOK_TIER;
  return { faction: civ.factionId, job: worn.job ?? u.job, era: worn.era ?? lookEra(civ.era), late, skin: c.skins[who % c.skins.length], hair: c.hairs[(who >>> 9) % c.hairs.length], head: worn.head ?? tierOf(u, 'head', cap), body: worn.body ?? tierOf(u, 'body', cap), feet: tierOf(u, 'feet', cap), cloak: worn.cloak ?? tierOf(u, 'cloak', cap), charm: u.gear.charm?.item ?? '', ...(worn.dye ? { dye: worn.dye } : {}) };
}

/** 쇠붙이에 비치는 하늘. 해가 있는 쪽이 밝다. */
function sky(): THREE.DataTexture {
  const w = 64, h = 32, data = new Uint16Array(w * h * 4), sun = new THREE.Vector3(38, 46, 22).normalize(), dir = new THREE.Vector3(), c = new THREE.Color();
  const top = new THREE.Color('#8fb8e8'), rim = new THREE.Color('#f3d9b8'), ground = new THREE.Color('#6f6548'), light = new THREE.Color('#ffe2b8');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const el = ((y + 0.5) / h - 0.5) * Math.PI, az = ((x + 0.5) / w - 0.5) * TAU, i = (y * w + x) * 4;
    dir.set(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
    if (el > 0) c.copy(rim).lerp(top, Math.sin(el) ** 0.6); else c.copy(rim).lerp(ground, Math.min(1, -el * 4));
    const glare = Math.max(0, dir.dot(sun)), shine = glare ** 300 * 26 + glare ** 10 * 0.7;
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
// 쇠붙이에 비치는 하늘은 낮 하늘 한 장이다. 밤에는 하늘빛을 따라 어둡고 푸르게 줄여, 어두운 데서 쇠만 하얗게 뜨지 않게 한다.
// 하늘빛의 밝기는 한낮 0.94, 해 질 녘과 새벽 0.5~0.57, 밤 0.34쯤이다(daylight.ts의 up과 fill). 낮에는 그대로이고 밤에는 달빛 받은 쇠로 가라앉는다.
MATS[1].onBeforeCompile = shader => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
	#if NUM_HEMI_LIGHTS > 0 && defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
		vec3 envSky = hemisphereLights[ 0 ].skyColor;
		float envLum = dot( envSky, vec3( 0.3, 0.6, 0.1 ) );
		radiance *= mix( envSky / max( envLum, 0.001 ) * 0.24, vec3( 1.0 ), smoothstep( 0.3, 0.6, envLum ) );
	#endif`);
};
// 해를 등져도 얼굴과 몸이 검게 묻히지 않게, 보는 쪽을 향한 면에 제 색의 은은한 빛을 채운다.
// 밤에는 하늘빛을 따라 줄이고 푸르게 물들여, 혼자 등불을 켠 듯 뜨지 않게 한다.
const FILL = 0.2;
MATS[0].onBeforeCompile = shader => {
  shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
	vec3 fillTint = vec3( 1.0 );
	#if NUM_HEMI_LIGHTS > 0
		vec3 fillSky = hemisphereLights[ 0 ].skyColor;
		float fillLum = dot( fillSky, vec3( 0.3, 0.6, 0.1 ) );
		fillTint = mix( fillSky / max( fillLum, 0.001 ) * 0.6, vec3( 1.0 ), smoothstep( 0.25, 0.5, fillLum ) );
	#endif
	totalEmissiveRadiance += diffuseColor.rgb * fillTint * ${FILL.toFixed(3)} * ( 0.4 + 0.6 * saturate( dot( normal, normalize( vViewPosition ) ) ) );`);
};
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
  /** 왼쪽 허리에 찬 짧은 총. 손잡이가 앞을 보고 총구는 아래 뒤를 본다. */
  side: basis([-1, 0, 0], [0.05, -0.95, -0.3], [0.09, 0.0, 0.05]),
  /** 등에 납작하게 멘 쇠뇌. 활대가 어깨 사이에 가로놓이고 윗면이 바깥을 본다. */
  flat: basis([0.92, 0.4, 0], [-0.4, 0.92, 0], [0.05, -0.2, -0.1]),
  /** 허리띠에 걸어 늘어뜨린 돌팔매 */
  belt: new THREE.Matrix4().makeTranslation(0.095, 0.02, 0.04),
  shield: new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, -0.02, -0.07),
  /** 아래팔에 찬 방패. 방패의 너비(z)가 아래팔을 따라 놓이고, 높이(y)는 팔을 가로로 들면 위를 본다. 막는 자세에서도 바로 서도록 20도 기울였다. */
  arm: new THREE.Matrix4().makeRotationX((110 * Math.PI) / 180).setPosition(0.075, -0.12, 0),
};
/** 싸움 무기는 게임 화면 거리(8~15m)에서도 읽히고 규칙이 정한 길이에 닿도록 키워 그린다: [두께, 날 너비, 길이] */
const SIZE: Partial<Record<WeaponKind, readonly [number, number, number]>> = { blade: [1.3, 1.5, 1.5], spear: [1.2, 1.25, 1.3], cleaver: [1.3, 1.3, 1.45], maul: [1.25, 1.25, 1.45] };
/** 허리에 찬 칼이 곧게 늘어진 정도(1이면 똑바로 아래), 달릴 때에도 칼끝이 땅 위로 남겨 두는 높이, 등에 멘 긴 자루의 뒤축이 내려올 수 있는 데(등 뼈 기준) */
const HANG = 0.9, CLEAR = 0.22, BUTT = -0.8;
/** 허리에 찬 칼의 자리. hang이 작을수록 칼끝이 뒤로 들린다. */
function hip(m: THREE.Matrix4, hang: number, size: readonly [number, number, number]): void {
  const zz = v1.set(0.08, -hang, -Math.sqrt(Math.max(0, 1 - hang * hang))).normalize(), xx = v2.set(1, 0, 0).addScaledVector(zz, -zz.x).normalize();
  m.makeBasis(xx, v3.crossVectors(zz, xx), zz).setPosition(0.075, 0.03, 0.07).scale(v3.set(size[0], size[1], size[2]));
}
/** 창을 찌를 때 자루가 손 안에서 앞으로 미끄러지는 길이 */
const SLIP = 0.6;
/** 채집꾼이 진 바구니의 뒤쪽 끝(등 뼈 기준). 등에 메는 것은 이 바깥에 건다. */
const PACK = -0.306;
const boxOf = (geo: THREE.BufferGeometry): THREE.Box3 => { if (!geo.boundingBox) geo.computeBoundingBox(); return geo.boundingBox!; };
const JOB_TOOL: Record<Job, ToolKind | null> = { gatherer: 'axe', builder: 'hammer', crafter: 'hammer', soldier: null };
const DIG: ResourceKind[] = ['stone', 'copper', 'iron', 'gem', 'gold', 'coal', 'oil'], CUT: ResourceKind[] = ['fiber', 'meat', 'hide'];
const zAxis = new THREE.Vector3(0, 0, 1), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), magAt = new THREE.Matrix4();
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), qd = new THREE.Quaternion(), turnAt = new THREE.Matrix4();
/** 돌팔매를 놓는 순간 끈이 뻗는 쪽과, 그 뒤에 늘어지는 쪽(서 있는 사람 기준) */
const CAST = new THREE.Quaternion().setFromUnitVectors(zAxis, new THREE.Vector3(-0.1, 0.3, 1).normalize()), DROP = new THREE.Quaternion().setFromUnitVectors(zAxis, new THREE.Vector3(0, -1, 0.12).normalize());

interface Hero {
  holder: THREE.Group; rig: Rig; body: THREE.SkinnedMesh; shade: THREE.SkinnedMesh; motion: Motion; key: string;
  tool: THREE.Mesh; arm: THREE.Mesh; shield: THREE.Mesh; load: THREE.Mesh; sack: THREE.Mesh; mag: THREE.Mesh; spare: THREE.Mesh; rest: THREE.Mesh; strings: THREE.Mesh[]; arrow: THREE.Mesh;
  /** 손에 든 총의 총구 자리 [y, z]. 총검처럼 총구보다 앞으로 나간 것이 달린 총을 쏠 때만 있다. */
  muzzle: [number, number] | null;
  x: number; z: number; f: number; vf: number; vs: number; turn: number; ready: number; low: number; used: boolean;
  /** 받침다리를 땅에 세운 정도 0~1 */
  prop: number;
  /** 지금 동작에서 한 번만 재 두는 값: 동작이 시작한 때, 옆으로 도는 방향, 잇달아 베는 마지막 차례, 다 뻗은 길이 */
  cutAt: number; cutTurn: number; cutLast: number; cutFar: number;
  /** 허리에 찬 칼이 지금 늘어진 정도 */
  hang: number;
}

export class Heroes {
  readonly group = new THREE.Group();
  /** 보여 주려고 조용히 세워 둔 사람의 번호(시작 화면). 놀이 중에는 null이다. */
  posed: number | null = null;
  private list = new Map<number, Hero>();
  private models = new Map<string, ReturnType<typeof heroModel>>();

  /** 장비나 효과를 붙일 뼈. 그 사람이 뼈대 모델로 그려지고 있을 때만 돌려준다. */
  bone(unitId: number, name: BoneName): THREE.Bone | null { return this.list.get(unitId)?.rig.by[name] ?? null; }
  /** 오른손에 쥔 무기나 연장의 뿌리와 끝을 세계 좌표로 채운다. 칼끝 자국과 총구 불꽃이 쓴다. 뼈대로 그리지 않거나 오른손이 비었으면 false. 총은 tip이 총구다. */
  bladeOf(unitId: number, out: { root: THREE.Vector3; tip: THREE.Vector3 }): boolean {
    const h = this.list.get(unitId);
    if (!h || !h.holder.visible) return false;
    const m = h.tool.visible && h.tool.parent === h.rig.by.gripR ? h.tool : h.arm;
    if (m.parent !== h.rig.by.gripR || !m.visible) return false;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    h.holder.updateMatrixWorld(true);
    const muzzle = m === h.arm ? h.muzzle : null;
    m.localToWorld(muzzle ? out.tip.set(0, muzzle[0], muzzle[1]) : out.tip.set(0, 0, m.geometry.boundingBox!.max.z)); m.localToWorld(out.root.set(0, 0, 0.1));
    return true;
  }

  private make(u: Unit): Hero {
    const holder = new THREE.Group(), rig = makeRig(), empty = new THREE.BufferGeometry();
    const body = new THREE.SkinnedMesh(empty, MATS), shade = new THREE.SkinnedMesh(empty, SHADE);
    holder.add(rig.root, body, shade);
    for (const m of [body, shade]) { m.bind(rig.skeleton, new THREE.Matrix4()); m.frustumCulled = false; }
    body.receiveShadow = true; shade.castShadow = true;
    // 그림자를 그린 뒤 화면을 그릴 때는 아무것도 그리지 않는다
    shade.onBeforeRender = (_r, _s, _c, geo) => { geo.setDrawRange(0, 0); };
    shade.onAfterRender = (_r, _s, _c, geo) => { geo.setDrawRange(0, Infinity); };
    holder.scale.setScalar(1.02);
    const part = (mat: THREE.Material | THREE.Material[] = MATS) => { const m = new THREE.Mesh(empty, mat); m.castShadow = true; m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; return m; };
    const line = new THREE.CylinderGeometry(0.0028, 0.0028, 1, 4).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    const strings = [0, 1].map(() => new THREE.Mesh(line, STRING)), arrow = part();
    arrow.matrixAutoUpdate = true; arrow.geometry = arrowModel();
    const h: Hero = { holder, rig, body, shade, motion: new Motion(u.id), key: '', tool: part(), arm: part(), shield: part(), load: part(), sack: part(), mag: part(MAG), spare: part(), rest: part(), prop: 0, muzzle: null, strings, arrow, x: u.pos.x, z: u.pos.z, f: u.facing, vf: 0, vs: 0, turn: 0, ready: 0, low: 0, used: true, cutAt: -1, cutTurn: 1, cutLast: 0, cutFar: 0, hang: HANG };
    h.arm.add(...strings, arrow);
    h.rest.geometry = restModel(); holder.add(h.rest);
    rig.by.back.add(h.load, h.sack);
    h.sack.geometry = sackModel(); h.sack.matrix.makeTranslation(0, -0.2, -0.13);
    this.group.add(holder);
    return h;
  }

  /** 가까이 있는 주인공 한 사람을 그린다. s는 화면에 보이는 자리, now는 규칙 계산 사이까지 이은 시각이다. */
  show(state: GameState, u: Unit, s: Followed & { f: number }, seen: boolean, dt: number, now: number, lift = 0, seat?: readonly number[]): void {
    let h = this.list.get(u.id);
    if (!h) this.list.set(u.id, (h = this.make(u)));
    h.used = true; h.holder.visible = true; h.body.visible = seen;
    const look = lookOf(state, u), key = lookKey(look);
    if (key !== h.key) {
      let model = this.models.get(key);
      if (!model) this.models.set(key, (model = heroModel(look)));
      h.key = key; h.body.geometry = model.body; h.shade.geometry = model.shade;
    }
    // 새 판이나 다른 자리로 한 번에 옮겨졌으면 거기까지 달려온 것으로 치지 않는다
    if (Math.hypot(s.x - h.x, s.z - h.z) > 3) { h.x = s.x; h.z = s.z; h.f = s.f; h.vf = h.vs = h.turn = 0; }
    // 화면에 보이는 자리의 변화에서 빠르기를 잰다
    const step = Math.max(dt, 1e-3), dx = (s.x - h.x) / step, dz = (s.z - h.z) / step, sin = Math.sin(s.f), cos = Math.cos(s.f), k = 1 - Math.exp(-dt * 10);
    h.vf += (dx * sin + dz * cos - h.vf) * k; h.vs += (dx * cos - dz * sin - h.vs) * k;
    h.turn += (Math.atan2(Math.sin(s.f - h.f), Math.cos(s.f - h.f)) / step - h.turn) * k;
    h.x = s.x; h.z = s.z; h.f = s.f;
    const ride = u.vehicleId === null ? null : state.vehicles.find(v => v.id === u.vehicleId) ?? null;
    h.holder.position.set(s.x, heightAt(s.x, s.z) + lift, s.z);
    h.holder.rotation.y = s.f;

    const kindOf = u.gear.weapon && ITEMS[u.gear.weapon.item].style, act = u.act, down = u.activity === 'down', weapon = weaponOf(u), shooter = weapon === 'bow' || weapon === 'gun', armed = !!u.gear.weapon;
    const stony = !!act?.stone || (!act && !down && !ride && !!u.hero?.aiming && !!u.hero.stone); // 돌을 들고 겨누거나 던지는 중
    const working = !act && !down && !ride && (u.activity === 'gather' || u.activity === 'build'), striking = !!act && (act.kind === 'swing' || act.kind === 'skill'), craft = striking && act!.kind === 'skill' && u.job !== 'soldier';
    const sling = kindOf === 'sling', cross = kindOf === 'crossbow', gun = weapon === 'gun' || cross; // 쇠뇌는 총처럼 어깨에 대고 쏘고, 쏜 뒤에 다시 잰다
    const aiming = !stony && shooter && armed && !act && !down && (!!u.hero?.aiming || u.draw > 0.02), arms = armsOf(u), poised = !stony && !!arms.toss && !act && !down && !!u.hero?.aiming && spearsOf(u) > 0, reloading = gun && armed && !act && !down && reloadingOf(u, now);
    // 말 위에서는 걸을 때처럼 무기를 뽑아 휘두른다. 수레와 공성 무기에서는 싸우지 않는다.
    const saddle = ride?.type === 'horse', open = !!ride && ride.type in OWN_RIDES && openSeat(state, u); // 전차와 배에서는 탄 채로 활을 쏜다
    const propping = weapon === 'gun' && !!u.set && !act && !down && !!arms.brace; // 받침다리를 세우고 무릎을 꿇어 쏜다
    const fight = !down && !craft && (!ride || saddle || open) && (striking || u.blocking || aiming || poised || reloading || propping || (now - u.foughtAt < 4 && !working));
    const shotAgo = u.firedAt === undefined ? 9 : now - u.firedAt, blow = gun && shotAgo >= 0 && shotAgo < 0.6 ? (cross ? 0.3 : clamp((arms.kick?.up ?? 0.05) / 0.045, 0.3, 1.2)) * Math.min(1, shotAgo / 0.025) * Math.exp(-shotAgo * 9) : 0;
    h.ready += ((fight ? 1 : 0) - h.ready) * Math.min(1, dt * (shotAgo < 0.3 ? 22 : 7));
    const low = u.low !== undefined && !act && !down && !ride ? 1 : propping ? 0.8 : 0;
    h.low += (low - h.low) * Math.min(1, dt * 11); h.prop += ((propping ? 1 : 0) - h.prop) * Math.min(1, dt * 9);

    // 동작의 진행. 휘두르기는 규칙이 맞았다고 세는 때와 같은 값을 읽는다.
    let nth: number | undefined, back: number | undefined;
    let wind = 0, sweep = 0, follow = 0, after = 0, stroke: Drive['stroke'] = 'left', mode = 'move', cut: Drive['cut'] = null;
    if (act) {
      const part = (from: number, to: number) => clamp((now - from) / Math.max(1e-3, to - from), 0, 1), pose = swingPose(u, now);
      wind = act.hitAt > act.at ? part(act.at, act.hitAt) : 1; after = now < act.hitAt ? 0 : Math.max(0.001, part(act.hitAt, act.until));
      if (pose && !(shooter && !act.club)) {
        sweep = pose.phase === 'windup' ? 0 : pose.phase === 'active' ? Math.max(0.001, pose.p) : 1; follow = pose.phase === 'recover' ? pose.p : 0;
        nth = pose.beat; if (nth && pose.phase === 'windup') back = pose.p; else if (nth !== undefined && pose.phase === 'recover' && now < act.until - 0.24) follow = 0;
        const spec = arms.strokes[act.step % arms.strokes.length];
        stroke = spec.shape === 'arc' ? (spec.to >= spec.from ? 'left' : 'right') : spec.shape;
        if (!shooter) { // 무기 끝이 규칙과 같은 자리를 지나게 그 길을 몸짓에 넘긴다
          if (h.cutAt !== act.at) {
            const end = swingPose(u, act.until - 1e-3);
            h.cutAt = act.at; h.cutTurn = act.kind === 'swing' ? (spec.to >= spec.from ? 1 : -1) : turnOf(u, act); h.cutLast = end?.beat ?? 0; h.cutFar = end?.length ?? pose.length;
          }
          const off = Math.atan2(act.dir.x, act.dir.z) - s.f, beat = pose.beat ?? 0;
          cut = { shape: pose.shape, angle: pose.angle + Math.atan2(Math.sin(off), Math.cos(off)), length: pose.length, far: Math.max(h.cutFar, pose.length), p: pose.cut, turn: beat % 2 ? -h.cutTurn : h.cutTurn, more: beat < h.cutLast };
        }
      } else if (striking) { // 스킬은 맞는 때 바로 뒤의 짧은 동안 무기가 지나간다
        const pass = Math.min(0.16, (act.until - act.hitAt) * 0.4);
        sweep = now < act.hitAt ? 0 : Math.max(0.001, part(act.hitAt, act.hitAt + pass)); follow = part(act.hitAt + pass, act.until);
      } else wind = part(act.at, act.until);
      mode = `${act.toss ? 'throw' : act.kind}:${act.at}`;
    }
    const good = u.carry?.kind, kindOfWork = u.activity === 'build' ? 'build' : good && DIG.includes(good) ? 'mine' : good === 'wood' || !good ? 'chop' : 'reap';
    if (down) mode = 'down';
    else if (ride && !(saddle && striking && !craft) && !(open && (striking || aiming || poised || reloading) && !craft)) mode = `ride:${ride.type}`;
    else if (stony && !act) { mode = 'throw:0'; wind = 0.6; }
    else if (poised) { mode = 'throw:0'; wind = 0.7; } // 투창을 어깨 위로 들고 겨눈다
    else if (!act) mode = u.blocking ? 'block' : reloading && shotAgo >= 0.45 ? 'reload' : aiming || propping || (gun && armed && shotAgo < 0.45) ? 'aim' : working ? `work:${kindOfWork}` : 'move';

    // 손에 든 것과 메거나 찬 것
    const by = h.rig.by, faction = look.faction, gear = u.gear, drinking = act?.kind === 'drink' || act?.kind === 'throw' || stony;
    const workTool: ToolKind | null = working ? (kindOfWork === 'build' ? 'hammer' : kindOfWork === 'mine' ? 'pick' : kindOfWork === 'chop' || CUT.includes(good!) ? 'axe' : null) : craft ? JOB_TOOL[u.job] : null, own = JOB_TOOL[u.job];
    const toolKind = workTool ?? (own && gear[own as Slot] ? own : null), inHand = !!workTool && !drinking;
    let support: number | null = null, held = false, reach = 0, butt = 0, stood: ToolModel['prop'];
    const lengthOf = (geo: THREE.BufferGeometry) => boxOf(geo).max.z, pack = u.job === 'gatherer'; // 채집꾼은 늘 바구니를 지고 있다
    const ruck = pack ? 0 : CIVS[faction].ruck?.(look) ?? 0; // 번갯불의 배낭이나 새 시대 겉옷의 깊이. 등에 멘 것은 그만큼 뒤로 물린다
    if (toolKind) {
      const m = toolModel(toolKind, tierOf(u, toolKind as Slot), gear[toolKind as Slot]?.grade ?? 0, faction);
      h.tool.geometry = m.geo;
      place(h.tool, inHand ? by.gripR : by.hangR, inHand ? null : STOW.tool);
      if (inHand) { support = kindOfWork === 'reap' || toolKind === 'hammer' ? null : m.support; held = true; reach = lengthOf(m.geo); }
    }
    h.tool.visible = !!toolKind;
    const drawn = armed && fight && !inHand && !drinking && h.ready > 0.25, bow = weapon === 'bow' && !sling && !cross; // 돌팔매와 쇠뇌는 오른손에 쥔다
    // 다시 재는 법과 그 진행(재지 않으면 -1). 뒤로 재는 강선총은 총알 한 알을 넣고, 쇠뇌는 시위를 당겨 건다.
    const way: NonNullable<Drive['way']> = cross ? 'span' : arms.each || kindOf === 'rifle' ? 'each' : arms.mag ? 'mag' : 'ball', filling = reloading ? clamp(1 - (u.reloadAt - now) / (arms.each ?? arms.reload ?? 1), 0, 1) : -1;
    const loading = drawn && (way === 'mag' || way === 'each') ? filling : -1, maker = gear.weapon?.own ?? faction; // 문명 전용 무기는 누가 들어도 만든 문명의 모습이다
    const spanning = drawn && cross ? filling : -1, whirling = sling && drawn && (act ? striking && after < 0.5 : mode === 'aim' && u.draw > 0.03);
    h.muzzle = null;
    if (armed) {
      const m = toolModel(weapon, tierOf(u, 'weapon'), gear.weapon!.grade, maker, kindOf ?? undefined), size = SIZE[weapon], side = kindOf === 'pistol' || kindOf === 'handgun', onBack = weapon !== 'blade' && !side && !sling;
      // 돌리지 않는 돌팔매와 등에 멘 도리깨는 늘어진 모습을, 돌을 놓은 돌팔매는 빈 주머니를, 탄창을 가는 동안에는 탄창을 뺀 총을, 쏘고 난 쇠뇌는 시위가 풀린 모습을(시위를 걸면 살만 없는 모습을) 그린다
      const unset = cross && now < u.reloadAt, empty = sling ? whirling && !!act : way === 'mag' ? loading >= 0 : unset && spanning < 0.54;
      if (drawn && h.prop > 0.04) stood = m.prop; // 받침다리를 세우면 다리를 뺀 총을 그리고, 다리는 땅에 닿게 따로 그린다
      h.arm.geometry = stood ? (empty ? stood.bare : stood.geo) : ((sling && !whirling) || !drawn ? m.slack : null) ?? (empty ? m.bare : unset && spanning < 0.86 ? m.half : null) ?? m.geo;
      place(h.arm, drawn ? (bow ? by.gripL : by.gripR) : onBack ? by.back : by.hangL, drawn ? null : weapon === 'blade' ? STOW.blade : sling ? STOW.belt : side ? STOW.side : cross ? STOW.flat : bow ? STOW.bow : weapon === 'spear' || weapon === 'gun' ? STOW.long : STOW.heavy, size);
      const deep = size ? size[2] : 1;
      if (!drawn && onBack && (weapon === 'spear' || weapon === 'gun')) { // 긴 자루는 달릴 때 뒤축이 땅에 끌리지 않을 만큼 올려 멘다
        const up = (BUTT + 0.25 - boxOf(m.geo).min.z * deep * 0.917) / 0.917;
        if (up > 0) { h.arm.matrix.elements[12] -= 0.399 * up; h.arm.matrix.elements[13] += 0.917 * up; }
      }
      if (!drawn && pack && onBack) h.arm.matrix.elements[14] = PACK - 0.03;
      else if (!drawn && onBack) h.arm.matrix.elements[14] -= ruck;
      if (drawn && !bow) { support = m.support; held = true; reach = lengthOf(m.geo) * deep; butt = -boxOf(m.geo).min.z; if (m.muzzle && !act?.club) h.muzzle = m.muzzle; }
    }
    h.arm.visible = armed && !(arms.toss && (act?.toss ? now >= act.hitAt : !spearsOf(u)));
    // 투창의 여벌은 등에 멘다. 손에 든 것이나 등에 멘 첫 자루 말고 남은 만큼이다.
    const spares = armed && arms.toss ? Math.min(2, spearsOf(u) - (h.arm.visible ? 1 : 0)) : 0;
    h.spare.visible = spares > 0;
    if (spares > 0) {
      h.spare.geometry = sparesModel(tierOf(u, 'weapon'), maker, spares); place(h.spare, by.back, STOW.long, SIZE.spear);
      h.spare.matrix.elements[12] -= 0.055; h.spare.matrix.elements[13] -= 0.024; if (pack) h.spare.matrix.elements[14] = PACK - 0.03; else h.spare.matrix.elements[14] -= ruck;
    }
    const twin = kindOf === 'twin', shield = weapon === 'blade' && armed && kindOf !== 'dagger'; // 쌍칼은 방패 자리에 칼 하나를 더 쥔다.
    let push = ruck; // 등에 멘 방패나 배낭 위에 자루를 얹느라 뒤로 물리는 거리
    if (shield && twin) { h.shield.geometry = h.arm.geometry; place(h.shield, drawn ? by.gripL : by.hangL, drawn ? null : STOW.blade, SIZE.blade); }
    else if (shield) {
      const geo = shieldModel(tierOf(u, 'weapon'), maker), box = boxOf(geo);
      h.shield.geometry = geo; place(h.shield, drawn ? by.foreArmL : by.back, drawn ? STOW.arm : STOW.shield);
      // 방패의 바깥은 x+다. 바구니를 졌으면 바구니 바깥에 걸고, 아니면 자루가 방패 바깥에 얹힌다.
      if (!drawn) { if (pack) h.shield.matrix.elements[14] = PACK - 0.03; else { h.shield.matrix.elements[14] -= ruck; push = ruck + 0.035 + box.max.x; } } // 손잡이는 바구니 안으로 숨는다
    }
    h.shield.visible = shield;
    // 탄창이나 총알 한 발. 가는 동안에만 왼손이나 총에 붙여, 손이 무엇을 하는지 보이게 한다.
    h.mag.visible = loading >= 0 && (way === 'each' ? loading > 0.18 && loading < 0.72 : loading < 0.27 || loading > 0.4); // 멀리 뺀 사이에 새것으로 바꿔 쥔다.
    const well = kindOf === 'pistol' ? PORT : WELL; // 권총은 손잡이 바로 앞의 탄창에 한 알씩 넣는다
    if (h.mag.visible) { h.mag.geometry = magazineModel(way === 'mag' && !MAGS.includes(kindOf) ? 'auto' : kindOf ?? undefined); place(h.mag, by.gripR, magAt.makeTranslation(0, way === 'each' ? -0.05 - h.motion.reachDown * 0.12 : -0.1 - h.motion.reachDown * FETCH, well)); }
    const carried = u.carry && u.carry.amount >= 1 && !down ? u.carry : null, full = carried ? clamp(carried.amount / carryMax(state, u), 0, 1) : 0;
    h.load.visible = !!carried && !(pack && drawn); h.sack.visible = !!carried && !pack; // 무기를 뽑으면 등의 바구니는 내려 둔 것으로 친다
    if (carried) { h.load.geometry = loadModel(carried.kind); h.load.matrix.makeScale(1, 0.55 + 0.45 * full, 1).setPosition(0, pack ? 0.085 : -0.13, pack ? -0.14 : -0.13 - push); h.sack.matrix.elements[14] = -0.13 - push; }
    if (stony && !(act && now >= act.hitAt)) { h.mag.visible = true; h.mag.geometry = pebble(); place(h.mag, by.gripR, null); } // 손에 쥔 돌
    else if (act?.kind === 'throw' && !act.stone && now < act.hitAt) { h.mag.visible = true; h.mag.geometry = grenadeModel(); place(h.mag, by.gripR, null); } // 던지기 전의 수류탄

    const d: Drive = {
      mode, fwd: h.vf, side: h.vs, turn: h.turn, wind, sweep, follow, after, stroke, club: !!act?.club, reload: reloading ? filling : null, way, kick: blow, low: h.low < 0.01 ? 0 : h.low,
      beat: (u.beat + Math.max(0, now - state.time) / BEAT.every) % 1, weapon: cross ? 'gun' : weapon, style: kindOf, well, prop: h.prop < 0.01 ? 0 : h.prop, butt, step: act?.step ?? 0, skill: act?.kind === 'skill' ? act.skill : null, ...(nth !== undefined && { nth }), ...(back !== undefined && { back }),
      cut: held && !act?.club ? cut : null, tool: reach, slip: drawn && weapon === 'spear' ? SLIP : 0, rest: act ? Math.max(0, act.until - now) : 0,
      held, support, ready: h.ready * (inHand ? 0 : 1), load: full * (working ? 0.3 : 1), draw: weapon === 'bow' && !arms.draw && !reloadingOf(u, now) ? 1 : u.draw, pitch: u.hero?.pitch ?? 0,
      dodge: act?.kind === 'dodge' ? [act.dir.x * sin + act.dir.z * cos, act.dir.x * cos - act.dir.z * sin] : [1, 0],
      seat: ride?.type === 'horse' ? 0.42 : 0, hurt: clamp(1 - (now - u.hurtAt) / 0.35, 0, 1), posed: this.posed === u.id, dt,
      ground: Math.abs(lift) < 0.45 ? heightAt : null, // 탈것의 짐칸에 선 사람은 발을 땅에 맞추지 않는다
    };
    if (ride && ride.type in OWN_RIDES) { // 고삐, 손잡이, 줄, 노를 잡을 자리를 탈것 기준에서 서 있는 사람 기준으로 옮긴다
      const wet = floating(state, ride), pose = aboard(ride, u.id, wet, now, h.vf), [ax, ay, az] = seat ?? ownSeat(ride, u.id, wet), t = s.f - ride.facing, ct = Math.cos(t), st = Math.sin(t);
      d.aboard = { stance: pose.stance, grip: pose.grip, effort: pose.effort, hands: pose.hands.map(q => q && [(q[0] - ax) * ct - (q[2] - az) * st, q[1] - ay, (q[0] - ax) * st + (q[2] - az) * ct]) as [number[] | null, number[] | null] };
      if (pose.deck) { d.ground = null; d.fwd = d.side = d.turn = 0; } // 탈것의 바닥을 딛고 섰으면 걷지 않는다
    }
    // 규칙이 사람을 옮기는 빠르기와, 보이는 몸이 쫓는 자리(규칙의 자리에서 그 빠르기로 조금 더 간 곳)까지 남은 거리를 걸음에 알린다.
    // 보이는 몸은 그 자리를 늦게 쫓아가므로, 걸음은 이것을 보고 떠날 때와 멈출 때 발을 제때 딛는다. 탈것에 딸린 사람은 탈것의 자리를 따르므로 주지 않는다.
    if (!ride && s.vx !== undefined && s.vz !== undefined) {
      const lead = clamp(now - state.time, 0, LEAD), restX = u.pos.x + s.vx * lead - s.x, restZ = u.pos.z + s.vz * lead - s.z;
      if (Math.hypot(restX, restZ) < 3) { d.goX = s.vx; d.goZ = s.vz; d.restX = restX; d.restZ = restZ; }
    }
    h.motion.update(h.rig, d);
    // 허리에 찬 칼은 달리며 몸이 낮아질 때 끝이 땅에 끌리지 않도록 뒤로 들리고, 멈추면 천천히 제자리로 늘어진다.
    if (armed && !drawn && weapon === 'blade') {
      by.hangL.updateWorldMatrix(true, false);
      const size = SIZE.blade!, ground = Math.max(h.holder.position.y, heightAt(s.x - sin * 0.8, s.z - cos * 0.8));
      const room = (by.hangL.matrixWorld.elements[13] + 0.03 - ground - CLEAR) / (lengthOf(h.arm.geometry) * size[2] * 1.02);
      h.hang = Math.min(clamp(room, 0.3, HANG), h.hang + (d.posed ? 1 : dt * 0.12));
      hip(h.arm.matrix, h.hang, size);
      if (twin) { h.shield.matrix.copy(h.arm.matrix); h.shield.matrix.elements[12] += 0.012; h.shield.matrix.elements[13] += 0.02; h.shield.matrix.elements[14] -= 0.05; } // 둘째 칼은 그 뒤에 나란히 찬다
    }
    if (d.slip > 0) h.arm.matrix.elements[14] = h.motion.slide * d.slip; // 찌를 때 자루가 손 안에서 앞으로 미끄러진다
    // 세운 받침다리: 총열의 고리에서 땅까지 곧게 내려선다. 세우는 동안 총에 달려 있던 길이에서 땅에 닿는 길이로 늘어난다.
    h.rest.visible = !!stood;
    if (stood) {
      by.gripR.updateWorldMatrix(true, false);
      const at = by.gripR.localToWorld(v1.set(0, stood.at[0], stood.at[1])), tall = Math.max(LEGS, (at.y - (d.ground ? heightAt(at.x, at.z) : h.holder.position.y)) / h.holder.scale.y);
      h.rest.matrix.makeScale(1, lerp(LEGS, tall, ease(h.prop, 0, 0.85)), 1).setPosition(h.holder.worldToLocal(at));
    }
    // 허리춤에서 꺼낸 쇠뇌의 살은 왼손을 따라가 홈에 얹힌다
    if (spanning >= 0.7 && spanning < 0.86) { h.mag.visible = true; h.mag.geometry = magazineModel('crossbow'); place(h.mag, by.gripR, magAt.makeTranslation(h.motion.palm.x, h.motion.palm.y - 0.02, h.motion.palm.z + 0.02)); }
    // 돌팔매의 끈은 손이 어떻게 돌아가 있든 서 있는 사람 기준으로 놓인다: 늘어지거나, 머리 위에서 돌거나, 놓는 순간 앞으로 뻗는다
    if (sling && drawn) {
      const open = act ? 1 : ease(u.draw, 0.03, 0.3), a = h.motion.whirl, c = 1.56 * open, sa = Math.sin(a), ca = Math.cos(a), sc = Math.sin(c), cc = Math.cos(c), turn = qa.identity();
      if (whirling) {
        // 끈은 도는 쪽(x)을 앞세우고 뻗는다(z). 머리를 스치지 않게, 도는 면은 왼쪽이 들리도록 기운다.
        turn.setFromRotationMatrix(turnAt.makeBasis(v1.set(ca, 0, -sa), v2.set(cc * sa, sc, cc * ca), v3.set(sa * sc, -cc, ca * sc))).premultiply(qd.setFromAxisAngle(zAxis, 0.4 * open));
        if (act) turn.slerp(CAST, ease(after, 0, 0.2)).slerp(DROP, ease(after, 0.22, 0.5));
      }
      h.arm.matrix.makeRotationFromQuaternion(by.gripR.getWorldQuaternion(qb).invert().multiply(h.holder.getWorldQuaternion(qc)).multiply(turn));
    }
    this.string(h, bow && armed, bow && drawn && (mode === 'aim' || (striking && after === 0)));
  }

  /** 활시위와 화살. 당기는 동안에는 시위가 오른손까지 꺾인다. */
  private string(h: Hero, bow: boolean, pull: boolean): void {
    const [a, b] = h.strings;
    a.visible = b.visible = bow;
    h.arrow.visible = bow && pull;
    if (!bow) return;
    const nock = v1.set(0, BOW.tipY, 0);
    // 화살은 늘 활의 한가운데를 지나 과녁을 본다. 오른손이 조금 비껴 있어도 시위는 그 선 위에서 꺾인다.
    if (pull) { h.arm.updateMatrixWorld(true); h.arm.worldToLocal(h.rig.by.gripR.getWorldPosition(nock)); nock.set(0, Math.max(BOW.tipY, nock.y), 0); }
    for (const [m, q] of [[a, 1], [b, -1]] as const) {
      m.position.set(0, BOW.tipY, q * BOW.tipZ);
      const to = v2.copy(nock).sub(m.position), len = to.length();
      m.quaternion.setFromUnitVectors(zAxis, to.divideScalar(len || 1)); m.scale.set(1, 1, len);
    }
    if (pull) { h.arrow.position.copy(nock); h.arrow.quaternion.setFromUnitVectors(zAxis, v2.set(0, -1, 0)); }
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

function place(m: THREE.Mesh, bone: THREE.Bone, at: THREE.Matrix4 | null, size?: readonly [number, number, number]): void {
  if (m.parent !== bone) bone.add(m);
  if (at) m.matrix.copy(at); else m.matrix.identity();
  if (size) m.matrix.scale(v1.set(size[0], size[1], size[2]));
}
/** 스킬의 무기가 옆으로 도는 방향: +1이면 왼쪽으로. 첫 번째 베기가 지나는 동안의 각도에서 읽는다. */
function turnOf(u: Unit, act: NonNullable<Unit['act']>): number {
  let was: number | null = null;
  for (let i = 0; i <= 40; i++) {
    const p = swingPose(u, act.hitAt - 0.3 + ((act.until - act.hitAt + 0.3) * i) / 40);
    if (!p || p.phase !== 'active' || (p.beat ?? 0) > 0) { was = null; continue; }
    if (was !== null && Math.abs(p.angle - was) > 1e-4) return Math.sign(p.angle - was);
    was = p.angle;
  }
  return 1;
}

/** 다시 잴 때 손에 쥐는 탄창과 총알, 던지기 전의 돌과 수류탄을 그리는 재질 */
const MAG = new THREE.MeshLambertMaterial({ vertexColors: true });
/** 권총의 총알이 들어가는 자리(손아귀에서 앞으로, m) */
const PORT = 0.07;
/** 총에 달린 짧은 받침다리의 높이(m). 세운 다리는 이 길이에서 늘어나기 시작한다. */
const LEGS = 0.32;
/** 제 모양의 탄창 조각이 있는 총. 나머지 총에 탄창이 생기면 자동 소총의 것을 쓴다. */
const MAGS: readonly unknown[] = ['auto', 'machine', 'sniper'];

let stoneGeo: THREE.BufferGeometry | null = null;
const pebble = (): THREE.BufferGeometry => (stoneGeo ??= paint(new THREE.IcosahedronGeometry(0.06, 0).scale(1, 0.85, 1.1), '#8f8b83'));

let arrowGeo: THREE.BufferGeometry | null = null;
/** 시위에 메긴 화살. 창 모양을 줄여 쓴다. */
function arrowModel(): THREE.BufferGeometry {
  return (arrowGeo ??= toolModel('spear', 1, 0, 'neoul').geo.clone().scale(0.45, 0.45, 0.36).translate(0, 0, 0.26));
}
