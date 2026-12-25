import * as THREE from 'three';
import type { GameState, ResourceKind, ResourceNode } from '../sim/types';
import { sendInstances } from './instances';
import { nodeGeometries } from './nature';
import { detailedNodes } from './natureDetail';
import { shadowOnly } from './shadowOnly';
import { heightAt } from './terrain';

/** CLOSE 안은 세밀하게, SHADE 안은 화면 밖이어도 그림자를 남긴다. */
const CAP = 200, CLOSE = 30, SHADE = 62;
/** SHADE 밖은 성긴 모양으로 그리고, 작은 것은 이 거리를 넘으면 그리지 않는다. */
const GONE: Partial<Record<ResourceKind, number>> = { herb: 85, fiber: 95, food: 140 };
/** 가까운 점들을 한 점으로 모아 삼각형을 줄인다. 멀리서만 쓴다. */
function coarse(geo: THREE.BufferGeometry, cell: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo, p = g.getAttribute('position'), c = g.getAttribute('color'), spots = new Map<string, [number, number, number, number]>(), key = (i: number) => `${Math.round(p.getX(i) / cell)},${Math.round(p.getY(i) / cell)},${Math.round(p.getZ(i) / cell)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), s = spots.get(k) ?? [0, 0, 0, 0]; s[0] += p.getX(i); s[1] += p.getY(i); s[2] += p.getZ(i); s[3]++; spots.set(k, s); }
  const pos: number[] = [], col: number[] = [], done = new Set<string>();
  for (let i = 0; i < p.count; i += 3) {
    const k = [key(i), key(i + 1), key(i + 2)], id = [...k].sort().join('|');
    if (new Set(k).size < 3 || done.has(id)) continue;
    done.add(id);
    for (let j = 0; j < 3; j++) { const s = spots.get(k[j])!; pos.push(s[0] / s[3], s[1] / s[3], s[2] / s[3]); col.push(c.getX(i + j), c.getY(i + j), c.getZ(i + j)); }
  }
  const out = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeVertexNormals();
  return out;
}
/** 땅에 놓이는 자원. 고기와 가죽은 짐승에게서 나온다. [바람을 타기 시작하는 높이, 흔들림]이 없으면 돌이다. */
const KINDS: [ResourceKind, [number, number]?][] = [['wood', [1.4, 0.055]], ['stone'], ['food', [0.15, 0.03]], ['herb', [0.1, 0.05]], ['fiber', [0.25, 0.09]], ['copper'], ['iron'], ['gem'], ['gold'], ['coal'], ['oil']];
interface Variant { fine: THREE.InstancedMesh; plain: THREE.InstancedMesh; shade: THREE.InstancedMesh; rough: THREE.InstancedMesh; n: [number, number, number, number] }

/** 나무, 바위, 광석, 풀. 가까운 것만 세밀하게 그린다. */
export class Resources {
  readonly group = new THREE.Group();
  private time = { value: 0 };
  /** 눈과 내 몸. 그 사이를 가리는 잎과 줄기는 성기게 비쳐 보인다. */
  private eye = { value: new THREE.Vector3() };
  private body = { value: new THREE.Vector3() };
  private frustum = new THREE.Frustum();
  private ball = new THREE.Sphere(new THREE.Vector3(), 4.5);
  private kinds: { kind: ResourceKind; list: Variant[] }[] = [];

  constructor(solid: THREE.Material) {
    for (const [kind, wind] of KINDS) {
      const fineMat = wind ? this.leafy(...wind) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: kind === 'gem' ? 0.25 : kind === 'stone' ? 0.88 : 0.6 });
      const plain = nodeGeometries(kind), fine = detailedNodes(kind);
      this.kinds.push({ kind, list: plain.map((g, i) => {
        const add = (geo: THREE.BufferGeometry, mat: THREE.Material, cast: boolean) => {
          const m = new THREE.InstancedMesh(geo, mat, CAP);
          m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; m.count = 0;
          this.group.add(m);
          return m;
        };
        return { fine: add(fine[i], fineMat, false), plain: add(g, solid, true), shade: shadowOnly(add(g, solid, true)), rough: add(coarse(g, kind === 'wood' ? 0.62 : 0.3), solid, false), n: [0, 0, 0, 0] as Variant['n'] }; // 세밀한 모델의 그림자는 단순한 모델이 대신한다
      }) });
    }
  }

  /** 잎은 앞뒤가 같은 밝기이고 바람에 살랑인다. */
  private leafy(from: number, sway: number): THREE.Material {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    mat.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, { uTime: this.time, uEye: this.eye, uBody: this.body, uSway: { value: new THREE.Vector2(from, sway) } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime; uniform vec2 uSway; varying vec3 vSpot;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float bendy = max(0.0, transformed.y - uSway.x), beat = uTime * 1.3 + instanceMatrix[3].x * 0.4 + instanceMatrix[3].z * 0.3;
          transformed.xz += vec2(sin(beat), cos(beat * 0.8)) * min(bendy, 2.0) * uSway.y * 0.5;
          transformed += min(bendy * 3.0, 1.0) * uSway.y * 0.35 * sin(uTime * 3.1 + position.zxy * 5.0 + beat);
          vSpot = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uEye; uniform vec3 uBody; varying vec3 vSpot;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          vec3 way = uBody - uEye; float along = clamp(dot(vSpot - uEye, way) / max(dot(way, way), 0.01), 0.0, 1.0);
          float keep = along > 0.98 ? 1.0 : smoothstep(0.7, 2.1, length(vSpot - uEye - way * along));
          if (keep < 0.92 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) + 0.04) discard;`)
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    return mat;
  }

  update(state: GameState, look: THREE.Vector3, time: number, camera: THREE.Camera): void {
    this.time.value = time; this.eye.value.copy(camera.position); this.body.value.set(look.x, look.y + 1.1, look.z);
    const m = new THREE.Matrix4();
    this.frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), p = new THREE.Vector3(), sc = new THREE.Vector3();
    for (const { kind, list } of this.kinds) {
      for (const v of list) v.n = [0, 0, 0, 0];
      for (const node of state.nodes as ResourceNode[]) {
        if (node.kind !== kind) continue;
        const v = list[node.id % list.length], far = Math.hypot(node.pos.x - look.x, node.pos.z - look.z), y = heightAt(node.pos.x, node.pos.z) - 0.05;
        if (far > (GONE[kind] ?? Infinity)) continue;
        this.ball.center.set(node.pos.x, y + 2.4, node.pos.z);
        const seen = this.frustum.intersectsSphere(this.ball), close = far < CLOSE;
        if (!seen && far > SHADE) continue;
        const s = (0.85 + ((node.id * 37) % 50) / 130) * (0.45 + 0.55 * (node.amount / node.max));
        m.compose(p.set(node.pos.x, y, node.pos.z), q.setFromAxisAngle(up, node.id * 1.7), sc.setScalar(s));
        if (far > SHADE) { if (v.n[3] < CAP) v.rough.setMatrixAt(v.n[3]++, m); continue; }
        if (seen && !close) { if (v.n[1] < CAP) v.plain.setMatrixAt(v.n[1]++, m); continue; }
        if (seen && v.n[0] < CAP) v.fine.setMatrixAt(v.n[0]++, m);
        if (v.n[2] < CAP) v.shade.setMatrixAt(v.n[2]++, m.compose(p, q, sc.multiplyScalar(0.95)));
      }
      for (const v of list) {
        sendInstances(v.fine, v.n[0]); sendInstances(v.plain, v.n[1]); sendInstances(v.shade, v.n[2]); sendInstances(v.rough, v.n[3]);
      }
    }
  }
}
