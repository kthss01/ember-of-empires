import type * as THREE from 'three';

/** 그림자만 드리우는 모델로 만든다. 그림자를 그린 뒤 화면을 그릴 때는 개수를 0으로 두어 비용이 들지 않는다. */
export function shadowOnly(mesh: THREE.InstancedMesh): THREE.InstancedMesh {
  let kept = 0;
  mesh.castShadow = true; mesh.receiveShadow = false;
  mesh.onBeforeRender = () => { kept = mesh.count; mesh.count = 0; };
  mesh.onAfterRender = () => { mesh.count = kept; };
  return mesh;
}
