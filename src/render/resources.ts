import * as THREE from 'three';
import type { GameState, ResourceKind, ResourceNode } from '../sim/types';
import { nodeGeometries } from './nature';
import { detailedNodes } from './natureDetail';
import { heightAt } from './terrain';

const CAP = 200, CLOSE = 30;
interface Variant { fine: THREE.InstancedMesh; plain: THREE.InstancedMesh; shade: THREE.InstancedMesh; n: [number, number] }

/** 나무, 바위, 열매 덤불. 가까운 것만 세밀하게 그린다. */
export class Resources {
  readonly group = new THREE.Group();
  private time = { value: 0 };
  private kinds: { kind: ResourceKind; list: Variant[] }[] = [];

  constructor(solid: THREE.Material) {
    // 그림자만 남기는 재질. 세밀한 모델의 그림자는 단순한 모델이 대신 드리운다.
    const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    for (const kind of ['wood', 'stone', 'food'] as const) {
      const fineMat = kind === 'stone' ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 }) : this.leafy(kind === 'wood' ? 1.4 : 0.15, kind === 'wood' ? 0.055 : 0.03);
      const plain = nodeGeometries(kind), fine = detailedNodes(kind);
      this.kinds.push({ kind, list: plain.map((g, i) => {
        const add = (geo: THREE.BufferGeometry, mat: THREE.Material, cast: boolean) => {
          const m = new THREE.InstancedMesh(geo, mat, CAP);
          m.castShadow = cast; m.receiveShadow = mat !== unseen; m.frustumCulled = false; m.count = 0;
          this.group.add(m);
          return m;
        };
        return { fine: add(fine[i], fineMat, false), plain: add(g, solid, true), shade: add(g, unseen, true), n: [0, 0] as [number, number] };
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

  update(state: GameState, look: THREE.Vector3, time: number): void {
    this.time.value = time;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3();
    for (const { kind, list } of this.kinds) {
      for (const v of list) v.n = [0, 0];
      for (const node of state.nodes as ResourceNode[]) {
        if (node.kind !== kind) continue;
        const v = list[node.id % list.length], close = Math.hypot(node.pos.x - look.x, node.pos.z - look.z) < CLOSE ? 0 : 1;
        if (v.n[close] >= CAP) continue;
        const s = (0.85 + ((node.id * 37) % 50) / 130) * (0.45 + 0.55 * (node.amount / node.max)), i = v.n[close]++;
        m.compose(p.set(node.pos.x, heightAt(node.pos.x, node.pos.z) - 0.05, node.pos.z), q.setFromAxisAngle(up, node.id * 1.7), sc.setScalar(s));
        if (close === 1) { v.plain.setMatrixAt(i, m); continue; }
        v.fine.setMatrixAt(i, m);
        v.shade.setMatrixAt(i, m.compose(p, q, sc.multiplyScalar(0.95)));
      }
      for (const v of list) {
        v.fine.count = v.shade.count = v.n[0]; v.plain.count = v.n[1];
        for (const mesh of [v.fine, v.shade, v.plain]) mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }
}
