import type * as THREE from 'three';
import { afterEach, describe, expect, it } from 'vitest';
import { buildingModel, extraModel } from '../src/render/architecture';
import { forceSizes, sizeOf } from '../src/render/builds/sizes';
import { FACTIONS } from '../src/sim/config';
import { WONDER_IDS } from '../src/sim/techs';
import type { BuildingType, FactionId } from '../src/sim/types';

// 세상에 하나뿐인 불가사의 여덟과 발사대의 모델(src/render/builds/wonders.ts)이 터와 높이를 지키는지 본다.
const GREATS: BuildingType[] = [...WONDER_IDS, 'launchpad'];
const boxOf = (g: THREE.BufferGeometry): THREE.Box3 => { g.computeBoundingBox(); return g.boundingBox!; };
const tris = (g: THREE.BufferGeometry | null | undefined): number => (g ? g.getAttribute('position').count / 3 : 0);
const CIVS = Object.keys(FACTIONS) as FactionId[];

afterEach(() => forceSizes(null));

describe('불가사의와 발사대의 모델', () => {
  for (const next of [true, false]) it(`${next ? '새' : '옛'} 크기에서 밑변 안에 서고 높이가 표와 맞는다`, () => {
    forceSizes(next);
    for (const type of GREATS) {
      const size = sizeOf(type, 4), body = buildingModel(type, 'moru', 4), extra = extraModel(type, 'moru', 5);
      const boxes = [boxOf(body.solid), ...(extra ? [boxOf(extra.solid)] : [])], top = Math.max(...boxes.map(b => b.max.y));
      for (const b of boxes) {
        expect(b.min.y, type).toBeGreaterThanOrEqual(-0.01);
        expect(Math.max(-b.min.x, b.max.x), type).toBeLessThanOrEqual(size.w / 2 + 0.02);
        expect(Math.max(-b.min.z, b.max.z), type).toBeLessThanOrEqual(size.d / 2 + 0.02);
      }
      expect(top, type).toBeLessThanOrEqual(size.h * 1.01);
      expect(top, type).toBeGreaterThan(size.h * 0.97);
    }
  });

  it('짓는 차례를 갖고, 한 채가 삼각형 3,200개를 넘지 않는다', () => {
    forceSizes(true);
    for (const type of GREATS) {
      const body = buildingModel(type, 'moru', 4), extra = extraModel(type, 'moru', 5);
      expect(new Set(body.steps?.stage), type).toEqual(new Set([0, 1, 2, 3]));
      expect(tris(body.solid) + tris(body.glow) + tris(extra?.solid) + tris(extra?.glow), type).toBeLessThan(3200);
    }
  });

  it('시대와 등급이 달라도 같은 모델이고, 문명에 따라서는 색만 다르다', () => {
    forceSizes(true);
    for (const type of GREATS) {
      const base = buildingModel(type, 'moru', 1);
      expect(buildingModel(type, 'moru', 4, 3), type).toBe(base);
      for (const f of CIVS) expect(tris(buildingModel(type, f, 4).solid), `${type} ${f}`).toBe(tris(base.solid));
    }
  });

  it('우주선은 어느 문명 것이든 부품이 늘 때마다 자란다', () => {
    forceSizes(true);
    const pad = sizeOf('launchpad', 4);
    for (const f of CIVS) {
      expect(extraModel('launchpad', f, 0), f).toBeNull();
      const ships = [1, 2, 3, 4, 5].map(parts => extraModel('launchpad', f, parts)!), tops = ships.map(m => boxOf(m.solid).max.y), counts = ships.map(m => tris(m.solid) + tris(m.glow));
      for (let i = 1; i < 5; i++) expect(counts[i], `${f} ${i + 1}`).toBeGreaterThan(counts[i - 1]);
      for (let i = 2; i < 5; i++) expect(tops[i], `${f} ${i + 1}`).toBeGreaterThan(tops[i - 1] + 2); // 연료통, 사람 타는 방, 길잡이 장치는 위로 쌓인다
      expect(tops[4], f).toBeGreaterThan(40); // 다 만든 우주선은 높이 42쯤
      expect(tops[4], f).toBeLessThan(pad.h); // 받침탑보다는 낮다
      for (const m of ships) { const b = boxOf(m.solid); expect(Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z), f).toBeLessThan(pad.w / 2 - 4); expect(b.min.y, f).toBeGreaterThan(2); expect(tris(m.solid) + tris(m.glow), f).toBeLessThan(1200); }
    }
  });

  it('우주선은 문명마다 꼴이 다르다', () => {
    forceSizes(true);
    const shape = (f: FactionId): string => { const m = extraModel('launchpad', f, 5)!, b = boxOf(m.solid); return `${tris(m.solid)} ${b.max.x.toFixed(2)} ${b.max.y.toFixed(2)}`; };
    expect(new Set(CIVS.map(shape)).size).toBe(CIVS.length);
  });

  it('등대의 불과 하늘 귀의 접시만 따로 돈다', () => {
    forceSizes(true);
    for (const type of GREATS) {
      const extra = type === 'launchpad' ? null : extraModel(type, 'moru');
      if (type === 'lighthouse' || type === 'skyear') expect(extra?.spin, type).toBeGreaterThan(0); else expect(extra, type).toBeNull();
    }
    expect(extraModel('hall', 'moru')).toBeNull();
  });
});
