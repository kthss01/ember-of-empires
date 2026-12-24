import * as THREE from 'three';
import type { GameState, ResourceKind, ResourceNode } from '../sim/types';
import { nodeGeometries } from './nature';
import { detailedNodes } from './natureDetail';
import { shadowOnly } from './shadowOnly';
import { heightAt } from './terrain';

/** CLOSE 안은 세밀하게, SHADE 안은 화면 밖이어도 그림자를 남긴다. */
const CAP = 200, CLOSE = 30, SHADE = 62;
/** 전용 모델이 생기기 전까지 비슷한 모델로 보여 준다. 모델 세션이 자원마다 만든다. */
const LOOK: Record<ResourceKind, 'wood' | 'stone' | 'food'> = { wood: 'wood', stone: 'stone', food: 'food', meat: 'food', hide: 'food', herb: 'food', fiber: 'food', copper: 'stone', iron: 'stone', gem: 'stone', gold: 'stone' };
interface Variant { fine: THREE.InstancedMesh; plain: THREE.InstancedMesh; shade: THREE.InstancedMesh; n: [number, number, number] }

/** 나무, 바위, 열매 덤불. 가까운 것만 세밀하게 그린다. */
export class Resources {
  readonly group = new THREE.Group();
  private time = { value: 0 };
  private frustum = new THREE.Frustum();
  private ball = new THREE.Sphere(new THREE.Vector3(), 4.5);
  private kinds: { kind: ResourceKind; list: Variant[] }[] = [];

  constructor(solid: THREE.Material) {
    for (const kind of ['wood', 'stone', 'food'] as const) {
      const fineMat = kind === 'stone' ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }) : this.leafy(kind === 'wood' ? 1.4 : 0.15, kind === 'wood' ? 0.055 : 0.03);
      const plain = nodeGeometries(kind), fine = detailedNodes(kind);
      this.kinds.push({ kind, list: plain.map((g, i) => {
        const add = (geo: THREE.BufferGeometry, mat: THREE.Material, cast: boolean) => {
          const m = new THREE.InstancedMesh(geo, mat, CAP);
          m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; m.count = 0;
          this.group.add(m);
          return m;
        };
        return { fine: add(fine[i], fineMat, false), plain: add(g, solid, true), shade: shadowOnly(add(g, solid, true)), n: [0, 0, 0] as [number, number, number] }; // 세밀한 모델의 그림자는 단순한 모델이 대신한다
      }) });
    }
  }

  /** 잎은 앞뒤가 같은 밝기이고 바람에 살랑인다. */
  private leafy(from: number, sway: number): THREE.Material {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { uTime: this.time, uSway: { value: new THREE.Vector2(from, sway) } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec2 uSway;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float bendy = max(0.0, transformed.y - uSway.x), beat = uTime * 1.3 + instanceMatrix[3].x * 0.4 + instanceMatrix[3].z * 0.3;
          transformed.xz += vec2(sin(beat), cos(beat * 0.8)) * min(bendy, 2.0) * uSway.y * 0.5;
          transformed += min(bendy * 3.0, 1.0) * uSway.y * 0.35 * sin(uTime * 3.1 + position.zxy * 5.0 + beat);`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    return mat;
  }

  update(state: GameState, look: THREE.Vector3, time: number, camera: THREE.Camera): void {
    this.time.value = time;
    const m = new THREE.Matrix4();
    this.frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3();
    for (const { kind, list } of this.kinds) {
      for (const v of list) v.n = [0, 0, 0];
      for (const node of state.nodes as ResourceNode[]) {
        if (LOOK[node.kind] !== kind) continue;
        const v = list[node.id % list.length], far = Math.hypot(node.pos.x - look.x, node.pos.z - look.z), y = heightAt(node.pos.x, node.pos.z) - 0.05;
        this.ball.center.set(node.pos.x, y + 2.4, node.pos.z);
        const seen = this.frustum.intersectsSphere(this.ball), close = far < CLOSE;
        if (!seen && far > SHADE) continue;
        const s = (0.85 + ((node.id * 37) % 50) / 130) * (0.45 + 0.55 * (node.amount / node.max));
        m.compose(p.set(node.pos.x, y, node.pos.z), q.setFromAxisAngle(up, node.id * 1.7), sc.setScalar(s));
        if (seen && !close) { if (v.n[1] < CAP) v.plain.setMatrixAt(v.n[1]++, m); continue; }
        if (seen && v.n[0] < CAP) v.fine.setMatrixAt(v.n[0]++, m);
        if (v.n[2] < CAP) v.shade.setMatrixAt(v.n[2]++, m.compose(p, q, sc.multiplyScalar(0.95)));
      }
      for (const v of list) {
        v.fine.count = v.n[0]; v.plain.count = v.n[1]; v.shade.count = v.n[2];
        for (const mesh of [v.fine, v.shade, v.plain]) mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }
}
