import * as THREE from 'three';
import { heightOf, WATER, type Land } from '../sim/land';
import { merge, paint } from './kit';

// 강을 건너는 곳의 모습. 자리와 폭은 규칙(sim/land.ts)이 정한다.
const rnd = (n: number) => { const v = Math.sin(n * 127.1 + 41.3) * 43758.5453; return v - Math.floor(v); };

/** 통나무 다리. 다리 바닥은 규칙의 높이와 같다. */
export function bridges(land: Land): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  land.crossings.filter(c => c.kind === 'bridge').forEach((c, id) => {
    const yaw = Math.atan2(c.dir.x, c.dir.z), side = { x: c.dir.z, z: -c.dir.x }, long = c.reach, wide = c.half;
    q.setFromAxisAngle(up, yaw);
    /** 건너는 쪽 t, 옆 w, 바닥에서 위로 y */
    const place = (g: THREE.BufferGeometry, t: number, w: number, y: number, color: string) => {
      const x = c.at.x + c.dir.x * t + side.x * w, z = c.at.z + c.dir.z * t + side.z * w;
      parts.push(paint(g.applyQuaternion(q).translate(x, y, z), color));
    };
    const deck = (t: number) => heightOf(land, c.at.x + c.dir.x * t, c.at.z + c.dir.z * t);
    const n = Math.round((long * 2) / 0.62);
    for (let i = 0; i <= n; i++) { const t = -long + (i / n) * long * 2, k = rnd(id * 97 + i); place(new THREE.BoxGeometry(wide * 2 + 0.3 + k * 0.35, 0.16, 0.56), t, (k - 0.5) * 0.2, deck(t) - 0.07, ['#a67c4e', '#96703f', '#b58a5a', '#8d6a44'][Math.floor(k * 4)]); }
    for (const w of [-wide + 0.15, wide - 0.15]) {
      const posts = 5;
      for (let i = 0; i < posts; i++) {
        const t = -long + 0.3 + (i / (posts - 1)) * (long * 2 - 0.6), y = deck(t);
        place(new THREE.CylinderGeometry(0.12, 0.15, 1.25, 6).translate(0, 0.5, 0), t, w, y, '#7c5a38');
        place(new THREE.ConeGeometry(0.17, 0.24, 6), t, w, y + 1.24, '#c79a5e');
        if (i > 0 && i < posts - 1) place(new THREE.CylinderGeometry(0.2, 0.24, 3.4, 7).translate(0, -1.75, 0), t, w * 0.92, y, '#6b4f34');
        if (i) { const s = -long + 0.3 + ((i - 1) / (posts - 1)) * (long * 2 - 0.6), y0 = deck(s), l = Math.hypot(t - s, y - y0); for (const [h, r] of [[0.9, 0.07], [0.5, 0.05]]) place(new THREE.CylinderGeometry(r, r, l, 5).rotateX(Math.PI / 2 + Math.atan2(y0 - y, t - s)), (t + s) / 2, w, (y + y0) / 2 + h, '#9a7347'); }
      }
      place(new THREE.BoxGeometry(0.3, 0.34, long * 2), 0, w * 0.85, deck(0) - 0.42, '#6b4f34');
    }
  });
  return merge(parts);
}
/** 여울에 드문드문 박힌 돌. 얕은 곳이라는 표시다. */
export function stepping(land: Land): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  land.crossings.filter(c => c.kind === 'ford').forEach((c, id) => {
    for (let i = 0; i < 26; i++) {
      const k = id * 131 + i * 7, t = (rnd(k) * 2 - 1) * c.reach, w = (rnd(k + 1) * 2 - 1) * (c.half + 1), x = c.at.x + c.dir.x * t + c.dir.z * w, z = c.at.z + c.dir.z * t - c.dir.x * w, r = 0.22 + rnd(k + 2) * 0.36;
      parts.push(paint(new THREE.IcosahedronGeometry(r, 0).scale(1.2, 0.5, 1).rotateY(k).translate(x, Math.max(WATER - 0.02, heightOf(land, x, z)) + 0.02, z), ['#a9a79c', '#95968f', '#b4aa94'][i % 3]));
    }
  });
  return merge(parts);
}
