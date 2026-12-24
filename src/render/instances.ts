import type * as THREE from 'three';

/**
 * 여러 개를 한 번에 그리는 물체에서, 이번 장면에 쓰는 만큼만 그래픽 카드에 올린다.
 * 하나도 없으면 그리지도 올리지도 않는다. 자리 전체를 장면마다 다시 올리면 내장 그래픽에서 수 ms가 든다.
 */
export function sendInstances(mesh: THREE.InstancedMesh, count: number): void {
  mesh.count = count;
  mesh.visible = count > 0;
  if (!count) return;
  const m = mesh.instanceMatrix, c = mesh.instanceColor;
  m.clearUpdateRanges(); m.addUpdateRange(0, count * 16); m.needsUpdate = true;
  if (c) { c.clearUpdateRanges(); c.addUpdateRange(0, count * 3); c.needsUpdate = true; }
}
