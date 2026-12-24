import * as THREE from 'three';
import type { BuildingType } from '../sim/types';
import { awning, BRONZE, cover, CREAM, DARK, deck, fence, fire, GOLD, hay, IRON, logs, NIGHT, place, PLANK, ring, ROCK, SOIL, STRAW, TAU, tree, WATER, wheel, yard } from './builds/common';
import type { Site } from './builds/types';

// 살림, 공성, 문화, 과학 건물. 벽과 지붕과 기둥은 문명의 건축 부품(builds/)을 받아 쓴다. 앞은 z+
// 시대는 재료와 양식을, 등급은 덩치(곁채, 위층, 더 높은 몸통)를 바꾼다.
export function landmark(c: Site, type: BuildingType): boolean {
  const { k, s, civ, era, level, cloth } = c;
  switch (type) {
    case 'cookfire': {
      const y0 = yard(c);
      if (era === 0) { // 돌을 두른 모닥불과 삼발이 솥
        k.drum(0.5, 0.6, 0.16, 8, ROCK, 0, y0).flame(0, y0 + 0.1, 0, 0.7);
        ring(3, a => k.beam([Math.sin(a) * 0.8, y0, Math.cos(a) * 0.8], [Math.sin(a) * 0.06, y0 + 1.75, Math.cos(a) * 0.06], 0.07, s.frame), 0.5);
        k.drum(0.3, 0.2, 0.26, 7, DARK, 0, y0 + 0.8, 0).beam([0, y0 + 1.7, 0], [0, y0 + 1.06, 0], 0.03, DARK);
      } else { // 지붕을 인 화덕. 큰길에서는 굴뚝이 선다.
        k.batter(1, 0.7, 0.8, 0.08, s.base, -0.1, y0, -0.3).arch(-0.1, y0 + 0.08, 0.11, 0.4, 0.42, '#ff8a2e', 0, true);
        if (era === 2) k.batter(0.42, 2.1, 0.42, 0.05, s.frame, -0.1, y0 + 0.7, -0.48).box(0.5, 0.1, 0.5, s.trim, -0.1, y0 + 2.8, -0.48);
        else k.drum(0.34, 0.26, 0.3, 7, DARK, -0.1, y0 + 0.7, -0.3).drum(0.3, 0.3, 0.02, 7, '#c98a4a', -0.1, y0 + 0.98, -0.3);
        for (const a of [-1, 1]) for (const b of [-1, 1]) k.box(0.09, 1.7, 0.09, s.frame, a * 0.68, y0, -0.1 + b * 0.56);
        cover(c, 0, -0.1, 1.5, 1.26, y0 + 1.7, 'small');
      }
      k.pot(-0.78, y0, 0.55, 1, s.accent, CREAM).pot(0.75, y0, 0.6, 0.8, s.roof, CREAM);
      return true;
    }
    case 'farm': {
      const y0 = 0.08;
      k.drum(c.r - 0.1, c.r - 0.03, y0, 14, '#84694a');
      [-1.9, -1.1, -0.3, 0.5].forEach((x, i) => { // 이랑마다 다른 작물
        const len = 2 * Math.sqrt(6.76 - x * x) - 0.5, n = Math.round(len / 0.62);
        k.box(0.58, 0.12, len, SOIL, x, 0.05, 0);
        for (let j = 0; j < n; j++) {
          const z = ((j + 0.5) / n - 0.5) * (len - 0.3), t = ((i * 5 + j * 3) % 7) / 7;
          if (i % 3 === 0) k.cone(0.13, 0.6 + t * 0.2, 4, '#d9b652', x, 0.15, z);
          else if (i % 3 === 1) k.cone(0.24, 0.3, 5, t > 0.5 ? '#7fae52' : '#6a9b48', x, 0.15, z);
          else k.cone(0.12, 0.8 + t * 0.15, 4, '#5f8f4b', x, 0.15, z).cone(0.07, 0.22, 3, '#e8a93f', x + 0.08, 0.62, z);
        }
      });
      k.drum(0.05, 0.07, 1.6, 5, s.frame, 1.75, y0, 1.2, false).box(1, 0.08, 0.08, s.frame, 1.75, 1.15, 1.2).drum(0.12, 0.26, 0.6, 5, cloth, 1.75, 0.7, 1.2).bead(0.18, STRAW, 1.75, 1.55, 1.2).cone(0.3, 0.26, 6, STRAW, 1.75, 1.66, 1.2); // 허수아비
      if (era === 0) k.beam([1.5, y0, -0.6], [1.72, 1.25, -0.78], 0.05, PLANK).beam([1.9, y0, -0.5], [1.76, 1.2, -0.76], 0.05, PLANK).drum(0.26, 0.2, 0.26, 6, STRAW, 1.6, y0, 0.2); // 첫불: 뒤지개와 바구니
      else { // 돌터부터: 물길과 울타리. 큰길에서는 물길에 돌을 두른다.
        if (era === 2) k.box(0.34, 0.07, 4.3, s.pave, 0.98, 0.04, -0.1);
        k.box(0.16, 0.05, 4.3, WATER, 0.98, 0.07, -0.1);
        let px = 0, pz = 0;
        for (let i = 0; i <= 6; i++) { const a = 1.95 + i * 0.4, x = Math.sin(a) * 2.62, z = Math.cos(a) * 2.62; k.box(0.1, 0.8, 0.1, s.frame, x, y0, z); if (i) k.beam([px, 0.6, pz], [x, 0.6, z], 0.07, PLANK); px = x; pz = z; }
      }
      if (level > 1) { place(c, 1.65, -0.95, 0.9, 0.9, 1, y0, { roof: 'small', door: [0, 0.4, 0.75] }); hay(k, 1.45, y0, 0.25); hay(k, 1.45, y0 + 0.48, 0.25, 0.8); } // 2등급부터: 헛간과 짚단
      if (level > 2) k.drum(0.42, 0.46, 1.9, 8, s.wall, 2.02, y0, 0.3, false).drum(0.47, 0.47, 0.1, 8, s.trim, 2.02, y0 + 1.5, 0.3, false).cone(0.54, 0.62, 8, s.roof, 2.02, y0 + 1.9, 0.3); // 3등급: 곡식 탑
      return true;
    }
    case 'trap': {
      const tip = ['#d8c7a0', BRONZE, '#c8d0d4'][era], wood = era === 2 ? IRON : PLANK;
      k.drum(0.9, 0.97, 0.05, 10, SOIL).drum(0.72, 0.72, 0.02, 8, '#3f3026', 0, 0.05);
      ring(era === 2 ? 8 : 6, (a, i) => { const x = Math.sin(a), z = Math.cos(a), h = 0.5 + (i % 3) * 0.06; k.beam([x * 0.5, 0.04, z * 0.5], [x * 0.68, h, z * 0.68], 0.07, wood).cone(0.05, 0.2, 4, tip, x * 0.7, h + 0.02, z * 0.7); });
      if (era === 0) ring(3, a => k.beam([Math.sin(a) * 0.15, 0.04, Math.cos(a) * 0.15], [Math.sin(a) * 0.2, 0.55, Math.cos(a) * 0.2], 0.07, s.frame), 0.4);
      else if (era === 1) { ring(5, a => k.box(0.2, 0.12, 0.16, ROCK, Math.sin(a) * 0.84, 0.04, Math.cos(a) * 0.84, a), 0.3); k.cone(0.09, 0.6, 4, tip, 0, 0.05, 0); }
      else { k.drum(0.74, 0.74, 0.08, 8, IRON, 0, 0.05, 0, false); for (const q of [0, 1]) k.box(1.4, 0.06, 0.1, IRON, 0, 0.07, 0, (q * Math.PI) / 2 + 0.4); k.cone(0.1, 0.66, 4, tip, 0, 0.1, 0); }
      return true;
    }
    case 'mine': {
      const y0 = yard(c, c.r - 0.03, '#8d7c66');
      for (const [x, y, z, r, q] of [[0, 0.5, -0.85, 1.3, 0.9], [-1.1, 0.35, -0.6, 0.85, 0.9], [1.15, 0.3, -0.7, 0.85, 0.95], [-0.3, 1.3, -1.05, 0.8, 0.8], [0.6, 1.05, -1.1, 0.75, 0.85]] as const) k.bead(r, x > 0.5 ? '#77746d' : ROCK, x, y, z, q);
      for (const [x, y, z, col] of [[-0.9, 0.95, 0.05, '#d08a4c'], [1.05, 0.9, 0, '#8fb7d0'], [0.3, 1.8, -0.6, '#d08a4c']] as const) k.bead(0.14, col, x, y, z, 1.3);
      k.box(1.1, 1.35, 0.5, NIGHT, 0, y0, 0.1);
      if (era === 2) { // 큰길: 돌을 쌓은 굴 어귀
        for (const q of [-1, 1]) k.batter(0.4, 1.6, 0.6, 0.04, s.base, q * 0.75, y0, 0.45);
        k.box(1.9, 0.3, 0.64, s.pave, 0, y0 + 1.6, 0.45).box(0.36, 0.36, 0.06, s.trim, 0, y0 + 1.57, 0.76);
      } else { // 통나무 틀
        for (const q of [-1, 1]) k.beam([q * 0.72, y0, 0.45], [q * 0.6, y0 + 1.55, 0.45], 0.2, s.frame);
        k.box(1.7, 0.2, 0.24, s.frame, 0, y0 + 1.5, 0.45).box(1.8, 0.07, 0.6, s.roof, 0, y0 + 1.7, 0.5);
      }
      k.box(0.4, 0.4, 0.04, cloth, 0, y0 + 1.02, 0.6 + era * 0.09);
      for (const q of [-1, 1]) k.box(0.06, 0.06, 1.7, IRON, q * 0.28, y0, 1.25);
      for (let i = 0; i < 4; i++) k.box(0.8, 0.05, 0.13, s.frame, 0, y0 - 0.01, 0.6 + i * 0.43);
      k.at(0, y0 + 0.14, 1.5, 0, () => { // 광석 수레
        k.batter(0.7, 0.4, 0.8, -0.06, PLANK, 0, 0.1, 0);
        for (const z of [-0.25, 0.25]) k.box(0.86, 0.2, 0.2, DARK, 0, 0, z);
        for (const [x, z, col] of [[-0.14, 0.18, '#c77b3c'], [0.16, 0, '#8d8a84'], [-0.04, -0.2, '#c77b3c']] as const) k.bead(0.19, col, x, 0.56, z);
      });
      k.drum(0.05, 0.06, 1.5, 5, s.frame, 1.3, y0, 1.2, false).lamp(1.3, y0 + 1.5, 1.2, 1, s.frame);
      if (level > 1) { // 2등급부터: 두레박 틀
        for (const q of [-1, 1]) k.beam([-1.45 + q * 0.5, y0, 1], [-1.45, y0 + 2.1, 1], 0.12, s.frame);
        k.box(0.7, 0.1, 0.1, s.frame, -1.45, y0 + 1.1, 1);
        wheel(k, -1.45, y0 + 1.95, 1, 0.2, BRONZE);
        k.beam([-1.45, y0 + 1.9, 1.12], [-1.45, y0 + 0.55, 1.12], 0.03, CREAM).drum(0.16, 0.12, 0.26, 6, PLANK, -1.45, y0 + 0.3, 1.12, false);
      }
      if (level > 2) { // 3등급: 광석 칸과 깃발
        for (const [x, col] of [[1.2, '#c77b3c'], [1.82, '#8d8a84']] as const) k.box(0.56, 0.4, 0.56, PLANK, x, y0, 0.25).bead(0.26, col, x, y0 + 0.44, 0.25, 0.7);
        k.flag(-1.9, y0, 0.2, 2.4, cloth, s.frame, 0.6);
      }
      return true;
    }
    case 'stable': {
      const y0 = yard(c), z = -1.2, w = 3.8, d = 1.6, h = 1.75, fz = z + d / 2 - 0.1;
      k.box(w, h, 0.16, s.wall, 0, y0, z - d / 2 + 0.08).box(w + 0.04, h * 0.25, 0.2, s.base, 0, y0, z - d / 2 + 0.08);
      for (const x of [-w / 2 + 0.08, -0.63, 0.63, w / 2 - 0.08]) { civ.column(c, x, fz, y0, h, 0.09); k.box(0.1, 1.1, d - 0.25, s.wall, x, y0, z); }
      k.box(w, 0.14, 0.16, s.frame, 0, y0 + h - 0.14, fz);
      for (const x of [-1.27, 0, 1.27]) k.box(1.1, 0.08, 0.07, PLANK, x, y0 + 0.62, fz).box(1.05, 0.05, d - 0.5, STRAW, x, y0, z);
      cover(c, 0, z, w, d, y0 + h, 'main');
      k.at(1.6, y0, 1, 0.25, () => { k.batter(1.2, 0.4, 0.5, -0.05, s.frame).box(1.1, 0.03, 0.4, WATER, 0, 0.37, 0); }); // 물통
      hay(k, -1.9, y0, 0.5); hay(k, -1.4, y0, 0.85, 0.9); hay(k, -1.7, y0 + 0.48, 0.62, 0.85);
      fence(k, -2.2, 1.3, -1.4, 2.25, s.frame, y0); fence(k, -1.4, 2.25, -0.4, 2.6, s.frame, y0); fence(k, 0.6, 2.6, 1.7, 2.2, s.frame, y0);
      if (era === 2) { for (const x of [-0.2, 0.7]) k.box(0.09, 1, 0.09, s.frame, x, y0, 1.5); k.box(1.1, 0.08, 0.08, s.frame, 0.25, y0 + 0.92, 1.5).box(0.4, 0.2, 0.36, cloth, 0.25, y0 + 0.98, 1.5); } // 큰길: 안장 걸이
      k.flag(1.9, y0, 0.2, 2.8, cloth, s.frame, 0.6);
      return true;
    }
    case 'siegeyard': {
      const y0 = yard(c, c.r - 0.03, '#a48c6a'), H = era === 2 ? 4.3 : 3.6;
      place(c, -1.1, -1.3, 1.9, 1.4, 1.45, y0, { door: [0, 0.85, 1.1] });
      // 기중기와 매달린 공성 망치
      k.beam([1.6, y0, -2], [1.6, y0 + H, -1.3], 0.22, s.frame).beam([0.95, y0, -0.7], [1.6, y0 + H - 0.2, -1.3], 0.16, s.frame).beam([2.25, y0, -0.7], [1.6, y0 + H - 0.2, -1.3], 0.16, s.frame);
      k.beam([1.75, y0 + H - 0.9, -1.8], [0.6, y0 + H + 0.1, 0.5], 0.18, PLANK).beam([0.6, y0 + H + 0.05, 0.45], [0.6, y0 + 2.05, 0.45], 0.035, CREAM);
      k.add(new THREE.CylinderGeometry(0.16, 0.18, 1.8, 6).rotateX(Math.PI / 2).translate(0.6, y0 + 1.9, 0.45), PLANK).add(new THREE.CylinderGeometry(0.1, 0.22, 0.32, 6).rotateX(Math.PI / 2).translate(0.6, y0 + 1.9, 1.5), era === 2 ? IRON : BRONZE);
      if (era === 2) wheel(k, 2, y0 + 0.75, -1.3, 0.7, PLANK); // 큰길: 밟아 돌리는 바퀴
      k.at(0.5, y0, 1.1, 0, () => { // 짓다 만 차대
        for (const q of [-1, 1]) { k.box(0.16, 0.16, 2.3, s.frame, q * 0.65, 0.45, 0); for (const z of [-0.75, 0.75]) wheel(k, q * 0.82, 0.4, z, 0.4, DARK); k.beam([q * 0.65, 0.55, -0.8], [q * 0.6, 1.5, -0.8], 0.12, PLANK); }
        for (const z of [-1, 0, 1]) k.box(1.3, 0.12, 0.14, s.frame, 0, 0.47, z);
        if (era === 2) k.box(1.3, 0.5, 0.06, IRON, 0, 0.6, 1.1);
      });
      logs(k, -1.9, y0, 0.9, 1.7, 0.25);
      for (const [x, y, z] of [[0, 0.2, 0], [0.42, 0.2, 0.1], [0.2, 0.2, 0.4], [0.2, 0.5, 0.16]] as const) k.bead(0.24, ROCK, 2 + x, y0 + y, 0.8 + z);
      k.flag(-2.6, y0, -0.2, 3.2, cloth, s.frame);
      return true;
    }
    case 'slingtower': {
      const y0 = yard(c), t = civ.shaft(c, 2.4, 2.9 + (level - 1) * 0.5, y0), w = t.w + 0.3, top = deck(c, w, t.y);
      k.at(0, top, 0, 0.5, () => { // 위에 얹은 투석기
        for (const q of [-1, 1]) k.beam([q * 0.42, 0, -0.6], [q * 0.36, 1.1, 0.08], 0.13, s.frame).beam([q * 0.42, 0, 0.66], [q * 0.36, 1.1, 0.08], 0.13, s.frame);
        k.beam([-0.5, 1.08, 0.08], [0.5, 1.08, 0.08], 0.14, BRONZE).beam([0, 0.45, 0.9], [0, 1.9, -0.9], 0.13, PLANK).box(0.5, 0.45, 0.45, ROCK, 0, 0.25, 0.9).bead(0.19, ROCK, 0, 2.02, -0.92);
      });
      k.bead(0.16, ROCK, w / 2 - 0.42, top + 0.14, w / 2 - 0.45).bead(0.16, ROCK, w / 2 - 0.45, top + 0.14, w / 2 - 0.8);
      k.box(0.7, 1.2, 0.04, cloth, 0, t.y - 1.26, w / 2 - 0.02);
      if (level > 1) for (const a of [-1, 1]) for (const b of [-1, 1]) k.batter(0.55, 1.5 + level * 0.2, 0.55, 0.13, s.base, a * 1.0, y0, b * 1.0); // 2등급부터: 버팀벽
      if (level > 2) { k.flag(-w / 2 + 0.12, top, -w / 2 + 0.12, 1.8, cloth, s.frame, 0.6); for (const q of [-1, 1]) k.lamp(q * (w / 2 - 0.16), top + 0.5, w / 2 - 0.16, 0.9, s.trim); }
      return true;
    }
    case 'market': {
      const y0 = yard(c);
      k.drum(1, 1, 0.03, 12, s.base, 0, y0);
      const wares: (() => void)[] = [
        () => k.bead(0.1, '#d0503c', -0.2, 0.92, 0.2).bead(0.1, '#e0a53c', 0, 0.92, 0.1).bead(0.1, '#7fae52', 0.22, 0.92, 0.18),
        () => k.pot(-0.2, 0.82, 0.1, 0.62, s.accent, CREAM).bead(0.12, '#c98a55', 0.25, 0.92, 0.12),
        () => { for (let i = 0; i < 3; i++) k.box(0.36, 0.08, 0.32, [cloth, CREAM, s.accent][i], 0.05, 0.82 + i * 0.08, 0.1); },
        () => k.box(0.12, 0.06, 0.4, '#b9c2c6', -0.15, 0.82, 0.1).box(0.12, 0.06, 0.4, BRONZE, 0.1, 0.82, 0.1).box(0.12, 0.06, 0.4, GOLD, 0.35, 0.82, 0.1),
      ];
      (level > 1 ? [-2.2, -1.05, 1.05, 2.2] : [-2, Math.PI, 2]).forEach((a, i) => k.at(Math.sin(a) * 1.9, y0, Math.cos(a) * 1.9, a + Math.PI, () => { // 2등급부터 가게가 넷
        if (era === 2) { // 큰길: 뒷벽과 기둥에 문명의 지붕을 인 가게
          k.box(1.6, 1.75, 0.14, s.wall, 0, 0, -0.48);
          for (const x of [-0.7, 0.7]) civ.column(c, x, 0.42, 0, 1.75, 0.09);
          civ.roof(c, 1.6, 1.1, 1.75, 'small', 0.1);
        } else { // 장대에 천을 친 좌판
          for (const x of [-0.75, 0.75]) k.box(0.08, 2.05, 0.08, s.frame, x, 0, -0.48).box(0.08, 1.66, 0.08, s.frame, x, 0, 0.5);
          awning(k, 1.7, 1.3, 1.95, i % 2 ? s.accent : cloth, CREAM);
        }
        k.box(1.5, 0.75, 0.5, PLANK, 0, 0, 0.1).box(1.6, 0.07, 0.6, s.frame, 0, 0.75, 0.1);
        wares[i % 4]();
      }));
      if (level > 1) { // 2등급부터: 가운데 정자
        for (const a of [-1, 1]) for (const b of [-1, 1]) civ.column(c, a * 0.55, b * 0.55, y0, 1.9, 0.09);
        const r = cover(c, 0, 0, 1.4, 1.4, y0 + 1.9, 'small');
        k.drum(0.3, 0.34, 0.5, 7, s.base, 0, y0, 0).drum(0.26, 0.26, 0.02, 7, WATER, 0, y0 + 0.46, 0);
        if (level > 2) { // 3등급: 깃발 줄과 금빛 꼭지
          k.bead(0.16, GOLD, 0, r.top + 0.12, 0, 1.3);
          ring(4, (a, i) => { const e = [Math.sin(a) * 2.2, y0 + 2.1, Math.cos(a) * 2.2] as const; k.beam([0, r.top, 0], [...e], 0.025, CREAM); for (let n = 1; n < 4; n++) k.cone(0.1, 0.22, 3, [cloth, s.accent, s.trim][(n + i) % 3], e[0] * (n / 4.5), r.top + (e[1] - r.top) * (n / 4.5) - 0.24, e[2] * (n / 4.5)); }, 0.55);
        }
      } else k.flag(0, y0, 0, 3.2, cloth, s.frame, 0.8);
      k.box(0.46, 0.46, 0.46, '#b9864c', 0.35, y0, 2.3, 0.3).pot(-0.35, y0, 2.3, 1.4, s.accent, CREAM);
      return true;
    }
    case 'academy': {
      const y0 = yard(c), z = -0.75, w = 3.2, d = 1.9, h = era === 2 ? 2 : 1.8;
      let y = y0;
      k.at(0, 0, -0.4, 0, () => { y = civ.podium(c, 4, 3.1, era === 2 ? 0.5 : 0.35, y0, 1.7); });
      const low = place(c, 0, z, w, d, h, y, { windows: 2, door: [0, 0.9, 1.4], roof: level > 1 ? 'under' : 'main' }), cz = z + low.face + 0.55, ch = h - 0.1;
      for (const x of [-1.4, -0.55, 0.55, 1.4]) civ.column(c, x, cz, y, ch, 0.13);
      k.box(3.2, 0.18, 0.34, s.frame, 0, y + ch, cz).box(3.3, 0.09, 0.44, s.trim, 0, y + ch + 0.18, cz).box(3.2, 0.05, 0.56, s.roof2, 0, y + ch + 0.2, cz - 0.3);
      for (const q of [-1, 1]) k.add(new THREE.BoxGeometry(0.5, 0.04, 0.4).rotateX(0.9).rotateZ(q * 0.16).translate(q * 0.25, y + ch + 0.5, cz + 0.05), CREAM); // 펼친 두루마리
      k.box(0.07, 0.4, 0.1, cloth, 0, y + ch + 0.28, cz + 0.08);
      if (level > 1) { // 2등급부터: 위층 서고. 3등급은 별을 보는 다락을 더 얹는다.
        const up = place(c, 0, z, w * 0.62, d * 0.72, 1.15, low.seat, { windows: 1, roof: level > 2 ? 'under' : 'main' });
        if (level > 2) { const lo = place(c, 0, z, 1.05, 1.05, 1.05, up.seat, { roof: 'small' }); k.bead(0.14, GOLD, 0, lo.top + 0.1, z, 1.3); }
      }
      k.drum(0.3, 0.36, 0.5, 7, s.base, 1.9, y0, 1.4).beam([1.9, y0 + 0.5, 1.55], [1.9, y0 + 0.9, 1.28], 0.05, BRONZE); // 해시계
      tree(k, -1.85, y0, 1.35, 1.5, '#7ba356');
      return true;
    }
    case 'monument': {
      const y0 = yard(c), H = 2.6 + era * 0.3 + (level - 1) * 0.45;
      let y = y0;
      for (let i = 0; i < (era > 1 ? 3 : 2); i++) { k.box(2.6 - i * 0.6, 0.26, 2.6 - i * 0.6, i % 2 ? s.pave : s.base, 0, y); y += 0.26; }
      k.frustum(1, 1, H, 0.66, 0.66, era === 2 ? s.wall : s.base, 0, y).box(1.08, 0.14, 1.08, s.trim, 0, y).box(0.8, 0.12, 0.8, s.trim, 0, y + H * 0.72);
      ring(4, a => k.at(0, 0, 0, a, () => k.box(0.42, 0.5, 0.04, cloth, 0, y + H * 0.3, 0.47)));
      k.batter(0.8, 0.2, 0.8, -0.07, s.trim, 0, y + H).drum(0.4, 0.22, 0.26, 7, BRONZE, 0, y + H + 0.2).flame(0, y + H + 0.4, 0, 0.9); // 꼭대기의 불
      if (level > 1) for (const a of [-1, 1]) for (const b of [-1, 1]) k.drum(0.06, 0.09, 0.8, 5, s.frame, a * 1.1, y0 + 0.26, b * 1.1, false).bead(0.12, GOLD, a * 1.1, y0 + 1.16, b * 1.1); // 2등급부터: 네 귀의 금빛 기둥
      if (level > 2) { k.box(0.9, 0.1, 0.9, GOLD, 0, y + H * 0.5); for (const q of [-1, 1]) k.flag(q * 1.25 - (q > 0 ? 0.54 : 0), y0, 0, 2.3, cloth, s.frame, 0.5); } // 3등급: 금띠와 깃발
      return true;
    }
    case 'stage': {
      const y0 = yard(c), z = -1.25, w = 4.4, d = 2.2, top = y0 + 0.61;
      k.box(w, 0.55, d, s.frame, 0, y0, z).box(w + 0.02, 0.06, d + 0.02, PLANK, 0, y0 + 0.55, z);
      for (let i = 0; i < 6; i++) k.box(0.5, 0.38, 0.04, i % 2 ? cloth : CREAM, -1.85 + i * 0.74, y0 + 0.08, z + d / 2 + 0.02);
      k.at(0, y0, 0, 0, () => k.stairs(1, 0.6, 0.6, 3, PLANK, 0, z + d / 2));
      for (const a of [-1, 1]) for (const b of [-1, 1]) civ.column(c, a * (w / 2 - 0.15), z + b * (d / 2 - 0.15), top, 2.5, 0.11);
      k.box(w - 0.2, 2.1, 0.08, s.leaf, 0, top, z - d / 2 + 0.12); // 뒷막
      for (let i = 0; i < 7; i++) if (i !== 3) k.box(0.36, 2.1, 0.1, i % 2 ? cloth : s.accent, -1.8 + i * 0.6, top, z - d / 2 + 0.2);
      k.add(new THREE.CylinderGeometry(0.55, 0.55, 0.06, 10).rotateX(Math.PI / 2).translate(0, top + 1.3, z - d / 2 + 0.2), GOLD);
      cover(c, 0, z, w, d, top + 2.5, 'main');
      for (let i = 0; i < 5; i++) k.bead(0.13, i % 2 ? '#ffb45a' : '#ffd98a', -1.6 + i * 0.8, top + 2.2, z + d / 2 - 0.1, 1, true); // 등불 줄
      k.drum(0.34, 0.28, 0.5, 8, s.accent, -1.3, top, z + 0.1).drum(0.22, 0.18, 0.36, 7, s.roof, 1.35, top, z); // 북
      for (const [r, n] of [[1.6, 3], [2.55, 4]] as const) for (let i = 0; i < n; i++) { const a = (i / (n - 1) - 0.5) * 1.5; k.at(Math.sin(a) * r, y0, Math.cos(a) * r, a, () => { k.box(0.9, 0.08, 0.3, PLANK, 0, 0.28, 0).box(0.7, 0.28, 0.1, s.frame, 0, 0, 0); }); } // 구경꾼 걸상
      return true;
    }
    case 'wonder': {
      const y0 = yard(c), y1 = civ.podium(c, 6.1, 6.1, 0.55, y0, 2.2), y = civ.podium(c, 5.2, 5.2, 0.5, y1, 2.2);
      const a = place(c, 0, 0, 3.6, 3.6, 2.4, y, { windows: 2, door: [0, 1.1, 1.7], roof: 'under' });
      for (const x of [-1.5, -0.8, 0.8, 1.5]) civ.column(c, x, 2.2, y, 2.3, 0.16);
      k.box(3.5, 0.2, 0.36, s.frame, 0, y + 2.3, 2.2).box(3.6, 0.1, 0.46, GOLD, 0, y + 2.5, 2.2);
      const b = place(c, 0, 0, 2.5, 2.5, 1.8, a.seat, { windows: 1, roof: 'under' }), t = place(c, 0, 0, 1.6, 1.6, 1.4, b.seat, { roof: 'under' });
      k.drum(0.9, 0.5, 0.5, 10, BRONZE, 0, t.seat).drum(0.95, 0.95, 0.1, 10, GOLD, 0, t.seat + 0.5, 0, false); // 꺼지지 않는 불
      for (const [r, h, x, z, col] of [[0.7, 2.3, 0, 0, '#ff7d24'], [0.45, 1.8, 0.25, 0.15, '#ff9f38'], [0.3, 1.3, -0.2, -0.2, '#ffe08a']] as const) k.cone(r, h, 7, col, x, t.seat + 0.55, z, true);
      for (const p of [-1, 1]) for (const q of [-1, 1]) fire(c, p * 2.25, y, q * 2.25, 1.2);
      for (const q of [-1, 1]) k.flag(q * 2.6 - (q > 0 ? 0.85 : 0), y1, 2.6, 3.4, cloth, s.frame, 0.8);
      return true;
    }
    case 'observatory': {
      const y0 = yard(c), y = civ.podium(c, 5.2, 5.2, 0.6, y0, 1.8), top = y + 3.66;
      ring(12, (a, i) => { if (i) k.box(0.14, 0.45, 0.14, i % 3 ? s.pave : GOLD, Math.sin(a) * 2.2, y, Math.cos(a) * 2.2, a); }); // 둘레의 눈금돌
      k.drum(1.75, 1.9, 3.4, 12, s.wall, 0, y, 0, false).drum(1.96, 2, 0.3, 12, s.base, 0, y, 0, false).drum(1.85, 1.85, 0.12, 12, s.trim, 0, y + 2.1, 0, false);
      k.box(1.1, 1.55, 0.1, s.frame, 0, y, 1.86).box(0.9, 1.45, 0.1, s.leaf, 0, y, 1.9);
      ring(5, a => k.pane(Math.sin(a) * 1.8, y + 2.4, Math.cos(a) * 1.8, 0.3, 0.45, s.frame, a), TAU / 6);
      k.drum(2, 1.8, 0.26, 12, s.frame, 0, y + 3.4);
      k.add(new THREE.SphereGeometry(1.9, 12, 5, Math.PI / 2 + 0.3, TAU - 0.6, 0, Math.PI / 2).translate(0, top, 0), s.roof).dome(1.78, '#2a2c3a', 0, top, 0, 1, 10, 4); // 하늘이 열리는 둥근 지붕
      k.beam([0, top + 0.5, 0.7], [0, top + 1.9, 2.3], 0.4, BRONZE).beam([0, top + 1.75, 2.1], [0, top + 2.1, 2.55], 0.5, GOLD).bead(0.2, GOLD, 0, top + 2.05, 0, 1.3); // 별을 보는 통
      k.at(-1.9, y, 1.9, 0, () => { k.drum(0.14, 0.26, 0.6, 6, s.base).add(new THREE.TorusGeometry(0.45, 0.04, 4, 12).translate(0, 1.1, 0), GOLD).add(new THREE.TorusGeometry(0.42, 0.04, 4, 12).rotateX(1.1).translate(0, 1.1, 0), BRONZE).bead(0.14, '#ffe6a0', 0, 1.1, 0, 1, true); }); // 고리 기구
      k.flag(1.6, y, 1.9, 2.8, cloth, s.frame, 0.6);
      return true;
    }
  }
  return false;
}
