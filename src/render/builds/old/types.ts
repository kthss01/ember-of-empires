import type { BuildingType, Era, FactionId } from '../../../sim/types';
import type { Kit } from '../../kit';

/** 한 시대의 건물 색. 이름은 문명 설계 글의 건물 표와 같다. */
export interface Style { wall: string; frame: string; base: string; pave: string; roof: string; roof2: string; trim: string; accent: string; leaf: string }

/** 건물 하나를 그리는 자리. 앞은 z+ */
export interface Site {
  k: Kit; f: FactionId; civ: CivBuild; s: Style; era: Era;
  /** 건물 등급 1~3 */
  level: number;
  /** 문명 색 천 */
  cloth: string;
  /** 바닥 반지름. 이 밖으로는 아무것도 내밀지 않는다. */
  r: number;
  /** 마당만 따로 줄여 깔 때의 반지름. 없으면 r이다. */
  pad?: number;
}

/** main은 건물의 으뜸 지붕, under는 위에 한 층이 더 얹히는 지붕, small은 곁채와 망대의 작은 지붕 */
export type RoofKind = 'main' | 'under' | 'small';
export interface BlockOpt {
  /** 옆면과 뒷면에 내는 창의 수 */
  windows?: number;
  /** 앞문: [x, 너비, 높이] */
  door?: [number, number, number];
  /** 지붕. none이면 벽만 세운다. */
  roof?: RoofKind | 'none';
  /** 처마가 벽 밖으로 나갈 수 있는 한도 */
  eave?: number;
}
export interface Block {
  /** 벽 꼭대기 */
  wall: number;
  /** 지붕 꼭대기 */
  top: number;
  /** 위층을 얹을 높이 */
  seat: number;
  /** 앞벽의 z */
  face: number;
}

/**
 * 한 문명의 건축 부품. 공통 건물 짜임(architecture.ts, landmarks.ts)이 이 부품으로 건물을 짓는다.
 * 문명을 더할 때는 파일 하나를 만들고 index.ts에 한 줄을 더한다. special을 비워 두면 모든 건물이 공통 짜임으로 지어진다.
 */
export interface CivBuild {
  name: string;
  /** 시대별 색: 첫불, 돌터, 큰길 */
  styles: [Style, Style, Style];
  /**
   * 건물 밑의 단. w×d는 바닥 크기이고 이 밖으로 나가지 않는다(계단만 앞으로 나간다). 윗면은 적어도 (w-0.55)×(d-0.55)이다.
   * stairs가 있으면 앞에 그 너비의 계단을 낸다. 단의 윗면 높이를 돌려준다.
   */
  podium(c: Site, w: number, d: number, h: number, y: number, stairs?: number): number;
  /** 벽과 문과 지붕을 갖춘 채 하나. w, d는 벽 바깥 크기 */
  block(c: Site, w: number, d: number, h: number, y: number, o?: BlockOpt): Block;
  /** 지붕만. w, d는 덮을 자리의 크기이고 처마는 eave 한도 안에서 스스로 내민다. */
  roof(c: Site, w: number, d: number, y: number, kind?: RoofKind, eave?: number): Block;
  /** 기둥 */
  column(c: Site, x: number, z: number, y: number, h: number, r?: number): void;
  /** 망대의 몸통. 밑너비 w, 높이 h. 꼭대기 바닥의 높이 y와 너비 w를 돌려준다. */
  shaft(c: Site, w: number, h: number, y: number): { y: number; w: number };
  /** 벽 위의 가슴막이. x로 len만큼 뻗고 두께 t인 벽 꼭대기(높이 y)에 얹는다. 총안은 z+ 쪽 가장자리에 선다. 꼭대기 높이를 돌려준다. */
  parapet(c: Site, len: number, t: number, y: number): number;
  /** 마당의 살림 소품 */
  clutter(c: Site, x: number, z: number, y?: number): void;
  /** 이 문명만의 건물 모습. true를 돌려주면 공통 짜임으로는 짓지 않는다. */
  special?: Partial<Record<BuildingType, (c: Site) => boolean>>;
}
