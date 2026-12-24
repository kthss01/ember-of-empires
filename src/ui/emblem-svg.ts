import * as THREE from 'three';
import { emblem } from '../render/emblem';
import type { FactionId } from '../sim/types';

const made = new Map<FactionId, string>();
/** 문명의 문양을 화면에 그린다. 옷과 깃발에 찍는 것과 같은 모양에서 가져온다. */
export function emblemSvg(f: FactionId): string {
  let svg = made.get(f);
  if (!svg) {
    const g = emblem(f, (x, y) => new THREE.Vector3(x, -y, 0)), p = g.getAttribute('position'), n = (i: number) => `${p.getX(i).toFixed(3)} ${p.getY(i).toFixed(3)}`;
    let d = '';
    for (let i = 0; i < p.count; i += 3) d += `M${n(i)}L${n(i + 1)} ${n(i + 2)}Z`;
    g.dispose();
    made.set(f, (svg = `<svg class="mark" viewBox="-1.1 -1.1 2.2 2.2" aria-hidden="true"><path d="${d}"/></svg>`));
  }
  return svg;
}
