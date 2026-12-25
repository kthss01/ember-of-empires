import * as THREE from 'three';
import { MOOD, SEASON_GLSL } from './mood';

/** 나무와 덤불의 잎이 계절을 따라 물들게 한다. 모델이 바뀌어도 되도록 초록빛만 골라 바꾼다. 나무마다 물드는 때와 빛깔이 조금 다르다. */
export function seasonal(group: THREE.Object3D): void {
  const done = new Map<THREE.Material, THREE.Material>();
  group.traverse(o => {
    if (!(o instanceof THREE.InstancedMesh) || Array.isArray(o.material) || !o.material.colorWrite || !o.material.vertexColors) return;
    const from = o.material as THREE.Material;
    if (!done.has(from)) done.set(from, turning(from));
    o.material = done.get(from)!;
  });
}
function turning(from: THREE.Material): THREE.Material {
  // 건물과 함께 쓰는 재질일 수 있으므로 베껴서 고친다. 베낄 때 셰이더를 고치는 함수는 따라오지 않아 손수 잇는다.
  const mat = from.clone(), before = from.onBeforeCompile, key = from.customProgramCacheKey();
  mat.onBeforeCompile = (shader, renderer) => {
    before.call(from, shader, renderer);
    shader.uniforms.uSeason = MOOD.uSeason;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${SEASON_GLSL}`).replace('#include <color_vertex>', `#include <color_vertex>
      #if defined(USE_COLOR) && defined(USE_INSTANCING)
        float own = fract(sin(dot(instanceMatrix[3].xz, vec2(12.99, 78.23))) * 43758.5);
        vec4 leaf = uSeason; leaf.a = clamp(leaf.a * (0.7 + 0.7 * own), 0.0, 0.92);
        leaf.rgb = mix(leaf.rgb, vec3(2.1, 0.52, 0.2), smoothstep(0.62, 0.9, own) * smoothstep(1.1, 1.5, leaf.r));
        vColor.rgb = turnLeaf(vColor.rgb, leaf);
      #endif`);
  };
  mat.customProgramCacheKey = () => `season:${key}`;
  return mat;
}
