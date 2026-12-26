import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { clearDistance, EYE, hitBlock, RISE, Rig, riseFor, risenDistance, toAim, type AimMode, type Block } from '../render/camera';
import { heightAt } from '../render/terrain';
import { ramView } from '../render/engineAim';
import { applyCommand, step } from '../sim/step';
import { dist } from '../sim/util';
import { makeVehicle } from '../sim/vehicle';
import { arena, done, game, hero } from '../../tests/helpers';
import { Guide } from './guide';
import { setUpPractice } from './practice';
import { Watcher } from './watch';

const flat = () => 0, round: Block = { id: 1, pos: { x: 0, z: -10 }, top: 5, radius: 2, rot: null }, eye = { x: 0, y: 1.5, z: 0 };

describe('카메라', () => {
  it('둥근 건물 앞에서 멈추고 지붕 위로는 지나간다', () => {
    expect(hitBlock(eye, { x: 0, y: 0, z: -1 }, round)).toBeCloseTo(8); expect(hitBlock(eye, { x: 0, y: 0, z: 1 }, round)).toBe(Infinity);
    expect(hitBlock({ ...eye, y: 6 }, { x: 0, y: 0, z: -1 }, round)).toBe(Infinity); expect(hitBlock(eye, { x: 1, y: 0, z: 0 }, round)).toBe(Infinity);
  });
  it('안에 갇히면 막지 않는다', () => { expect(hitBlock({ x: 0, y: 1, z: -10 }, { x: 0, y: 0, z: -1 }, round)).toBe(Infinity); });
  it('땅과 건물에 파묻히지 않는다', () => {
    expect(clearDistance(eye, { x: 0, y: 0, z: -1 }, 12, [round], flat)).toBeLessThan(8); expect(clearDistance(eye, { x: 0, y: 0, z: 1 }, 12, [round], flat)).toBe(12);
    const down = clearDistance(eye, { x: 0, y: -0.5, z: 0.866 }, 12, [], flat); expect(eye.y - down * 0.5).toBeGreaterThan(0); expect(down).toBeLessThan(3);
  });
  it('뒤가 좁아질수록 머리 위로 오르고, 넉넉하면 그대로다', () => {
    expect(riseFor(RISE.from)).toBe(0); expect(riseFor(7.5)).toBe(0); expect(riseFor(0.6)).toBeCloseTo(RISE.height);
    for (let d = 0.6; d < 3; d += 0.1) expect(riseFor(d)).toBeGreaterThanOrEqual(riseFor(d + 0.1));
  });
  it('언덕에서는 오른 만큼 더 물러서고, 낮은 벽이라도 넘어가지 않는다', () => {
    const back = { x: 0, y: 0.3, z: 0.954 }, hill = (_: number, z: number) => Math.max(0, z) * 1.6, wall: Block = { id: 2, pos: { x: 0, z: 1.8 }, top: 2.6, radius: 0, rot: 0 };
    expect(risenDistance(eye, back, 7.5, 1.2, [], hill)).toBeGreaterThan(clearDistance(eye, back, 7.5, [], hill));
    expect(clearDistance({ ...eye, y: eye.y + 1.2 }, back, 7.5, [wall], flat)).toBe(7.5); // 벽을 넘을 수 있는 높이라도
    expect(risenDistance(eye, back, 7.5, 1.2, [wall], flat)).toBeLessThan(1.8);
  });
  it('벽을 등지면 평소와 막을 때만 오르고, 활과 총의 눈높이는 달라지지 않는다', () => {
    const s = arena(), at = { x: -20, z: 48 }, camera = new THREE.PerspectiveCamera(56, 1.6, 0.1, 640); s.buildings = [];
    const feet = new THREE.Vector3(at.x, heightAt(at.x, at.z), at.z), rig = new Rig(() => 4);
    const see = (mode: AimMode) => { const ys: number[] = []; rig.mode = mode; rig.yaw = 0; rig.pitch = 0.1; for (let i = 0; i < 180; i++) { rig.update(camera, feet, 1 / 60, s); ys.push(camera.position.y); } return { y: camera.position.y - feet.y, z: camera.position.z - at.z, ys }; };
    const free = see('none'); done(s, 0, 'wall', { x: at.x, z: at.z + 1.5 });
    const near = see('none'), guard = see('guard'), bow = see('bow'), gun = see('gun');
    expect(free.z).toBeGreaterThan(6); for (const v of [near, guard]) { expect(v.y).toBeGreaterThan(2.7); expect(v.z).toBeLessThan(1.5); }
    expect(bow.y).toBeCloseTo(1.76 + 0.1 * bow.z, 1); expect(gun.y).toBeCloseTo(1.7 + 0.1 * gun.z, 1);
    const last = near.ys.slice(-60); expect(Math.max(...last) - Math.min(...last)).toBeLessThan(0.01); // 오르내리기를 되풀이하지 않는다.
  });
  it('눈높이의 점을 겨누면 각도가 0이고, 위를 겨누면 양수다', () => {
    const a = toAim({ x: 0, z: 0 }, { x: 3, y: EYE, z: -4 }, flat, false); expect(a.dir.x).toBeCloseTo(0.6); expect(a.dir.z).toBeCloseTo(-0.8); expect(a.pitch).toBeCloseTo(0);
    expect(toAim({ x: 0, z: 0 }, { x: 0, y: 5, z: -4 }, flat, false).pitch).toBeGreaterThan(0);
    // 언덕 위에 선 상대는 언덕의 높이를 빼고 잰다.
    expect(toAim({ x: 0, z: 0 }, { x: 0, y: 3 + EYE, z: -10 }, () => 3, false).pitch).toBeCloseTo(0);
  });
});

describe('처음 안내', () => {
  it('걸으면 다음으로 넘어가고, 상태를 바꾸지 않는다', () => {
    const s = game(), me = hero(s), g = new Guide(); g.restart(s);
    me.hero!.dir = { x: 1, z: 0 };
    let done: string | null = null;
    for (let i = 0; i < 60 && !done; i++) { me.pos.x += 0.5; const before = JSON.stringify(s); g.view(s, me); done = g.update(s, me); expect(JSON.stringify(s)).toBe(before); }
    expect(done).toBe('움직이기'); expect(g.view(s, me)!.title).toBe('캐기'); expect(g.view(s, me)!.at).not.toBeNull();
  });
  it('일어날 때의 순간 이동은 걸은 것으로 치지 않는다', () => {
    const s = game(), me = hero(s), g = new Guide(); g.restart(s);
    me.hero!.dir = { x: 1, z: 0 }; g.update(s, me); me.pos.x += 60; expect(g.update(s, me)).toBeNull();
  });
});

describe('전투 연습', () => {
  it('두 캐릭터를 가까이 세우고, 저장할 수 있는 상태로 둔다', () => {
    const s = game(); s.mode = 'duel'; setUpPractice(s);
    const [a, b] = s.units; expect(s.units).toHaveLength(2); expect(dist(a.pos, b.pos)).toBeLessThan(9); expect(a.job).toBe('soldier'); expect(a.gear.weapon).not.toBeNull();
    expect(JSON.parse(JSON.stringify(s))).toEqual(s); for (let i = 0; i < 100; i++) step(s, 0.05); expect(s.winner).toBeNull();
  });
});

describe('신호 읽기', () => {
  it('소식과 시대를 한 번씩만 알린다', () => {
    const s = game(), me = hero(s), w = new Watcher(s); w.update(s, me);
    s.civs[0].era = 1; s.events.push({ id: s.nextId++, time: s.time, civId: 0, kind: 'raid', text: '야만인', at: { x: 1, z: 1 } } as (typeof s.events)[number]);
    const kinds = w.update(s, me).map(x => x.kind); expect(kinds).toContain('era'); expect(kinds).toContain('raid');
    expect(w.update(s, me).filter(x => x.kind === 'era' || x.kind === 'raid')).toEqual([]);
  });
  /** 0.05초씩 나아가며 신호를 모은다. */
  const run = (s: ReturnType<typeof game>, w: Watcher, seconds: number) => { const out: ReturnType<Watcher['update']> = []; for (let i = 0; i < seconds * 20; i++) { step(s, 0.05); out.push(...w.update(s, hero(s))); } return out; };
  const duel = () => { const s = game(); s.mode = 'duel'; setUpPractice(s); const w = new Watcher(s); w.update(s, hero(s)); s.units[1].bot = null as never; return { s, w, me: hero(s) }; };
  const input = { dir: { x: 0, z: 0 }, aim: { x: 0, z: -1 }, sprint: false, work: false, attack: false, block: false, aiming: false, pitch: 0 };

  it('무기 소리는 동작을 시작할 때가 아니라 무기가 지나갈 때 난다', () => {
    const { s, w, me } = duel();
    applyCommand(s, { type: 'heroInput', unitId: me.id, input: { ...input, attack: true } });
    step(s, 0.05); expect(w.update(s, me).some(x => x.kind === 'blow')).toBe(false); expect(me.act?.kind).toBe('swing');
    const hitAt = me.act!.hitAt; let at = 0;
    for (let i = 0; i < 10 && !at; i++) { step(s, 0.05); if (w.update(s, me).some(x => x.kind === 'blow')) at = s.time; }
    expect(Math.abs(at - hitAt)).toBeLessThan(0.07);
  });
  it('총을 재는 동안 화약, 꽂을대, 격발쇠 소리가 차례로 난다', () => {
    const { s, w, me } = duel(), i = me.bag.findIndex(g => g.item === 'gun3');
    [me.bag[i], me.gear.weapon] = [me.gear.weapon!, me.bag[i]]; me.ammo = 5;
    step(s, 0.05); w.update(s, me);
    applyCommand(s, { type: 'heroInput', unitId: me.id, input: { ...input, attack: true } }); step(s, 0.05); w.update(s, me); expect(me.ammo).toBe(4);
    applyCommand(s, { type: 'heroInput', unitId: me.id, input });
    expect(run(s, w, 4.7).flatMap(x => (x.kind === 'load' ? [x.part] : []))).toEqual(['powder', 'rod', 'rod', 'rod', 'rod', 'cock']);
  });
  it('말은 달리면 발굽 소리가, 충차는 당기고 부딪치는 소리가 난다', () => {
    const { s, w, me } = duel(), horse = makeVehicle(s, 0, 'horse', { ...me.pos });
    expect(applyCommand(s, { type: 'ride', unitId: me.id })).toBeNull(); expect(w.update(s, me)).toContainEqual({ kind: 'mount', vehicle: 'horse' });
    applyCommand(s, { type: 'heroInput', unitId: me.id, input: { ...input, dir: { x: 1, z: 0 }, sprint: true } });
    const steps = run(s, w, 3).flatMap(x => (x.kind === 'gait' ? [x] : [])); expect(steps.length).toBeGreaterThan(3); expect(steps.every(x => x.vehicle === 'horse' && x.mine)).toBe(true);
    s.vehicles = s.vehicles.filter(v => v !== horse); me.vehicleId = null; expect(w.update(s, me).some(x => x.kind === 'wreck')).toBe(true);
    makeVehicle(s, 0, 'ram', { ...me.pos }); applyCommand(s, { type: 'ride', unitId: me.id });
    applyCommand(s, { type: 'heroInput', unitId: me.id, input }); run(s, w, 0.1);
    applyCommand(s, { type: 'heroInput', unitId: me.id, input: { ...input, attack: true } });
    expect(run(s, w, 0.3)).toContainEqual(expect.objectContaining({ kind: 'engine', part: 'haul', mine: true }));
  });
});

describe('충차', () => {
  it('앞의 건물을 가리키고, 닿는지와 부숴도 되는지를 함께 알린다', () => {
    const s = game(), hall = s.buildings.find(b => b.civId === 1 && b.type === 'hall')!, r = 3.2, v = makeVehicle(s, 0, 'ram', { x: hall.pos.x, z: hall.pos.z + 14 }, Math.PI);
    const far = ramView(s, v); expect(far?.building.id).toBe(hall.id); expect(far?.ready).toBe(false); expect(far?.legal).toBe(false);
    s.siege.phase = 'active'; expect(ramView(s, v)?.legal).toBe(true);
    for (let d = 14; d > r && !ramView(s, v)!.ready; d -= 0.5) v.pos.z = hall.pos.z + d; expect(ramView(s, v)!.ready).toBe(true);
    v.facing = 0; expect(ramView(s, v)).toBeNull();
  });
});
