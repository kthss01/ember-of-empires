import type { LookEra } from '../../sim/era';
import type { BuildingType, FactionId } from '../../sim/types';
import type { Kit } from '../kit';

/** 한 문명이 한 시대에 쓰는 재료의 색 */
export interface Style { wall: string; frame: string; base: string; pave: string; roof: string; roof2: string; trim: string; accent: string; leaf: string }

/** 건물 하나를 그리는 자리. 치수는 모두 w, d, h(builds/sizes.ts)에서 얻는다. 앞은 +z, 땅은 y 0 */
export interface Site {
  k: Kit; f: FactionId; civ: Civ; s: Style; era: LookEra; level: number; cloth: string;
  /** 밑변과 다 지었을 때의 꼭대기 높이. round면 밑변이 지름 w인 원이다. */
  w: number; d: number; h: number; round: boolean;
  /** 처마가 밑변 밖으로 나가도 되는 길이. 높이 3m 위에서만 쓴다. */
  eave: number;
}

/** main: 건물의 큰 지붕, small: 곁채와 망대의 작은 지붕, under: 위층 둘레에 두르는 낮은 지붕, none: 지붕 없이 벽만 */
export type RoofKind = 'main' | 'small' | 'under' | 'none';
export interface BlockOpt {
  /** 앞면(+z)의 문: [가운데 x, 너비, 높이] */
  door?: [number, number, number];
  /** 창을 낼 면(0 앞, 1 오른쪽, 2 뒤, 3 왼쪽). 없으면 네 면 모두, 빈 배열이면 창이 없다. */
  windows?: number[];
  roof?: RoofKind;
  /** 박공(지붕의 세모 벽)이 앞을 본다 */
  turn?: boolean;
  /** 층수. 없으면 벽 높이에서 정한다. */
  floors?: number;
  /** 벽에서 밑변 끝까지의 틈. 처마는 이만큼(높이 3m 위에서는 Site.eave만큼 더) 나갈 수 있다. */
  room?: number;
  /** roof가 under일 때 지붕이 올라 닿는 위층 벽의 크기 [너비, 깊이] */
  inner?: [number, number];
  /** 창턱 높이와 창 사이의 간격 */
  sill?: number;
  bay?: number;
  /** 창을 내기 시작하는 층(0이 맨 아래). 아래층이 다른 것에 가릴 때 쓴다. */
  from?: number;
  /** 앞면에서 창과 벽 꾸밈을 비우는 자리 [가운데 x, 너비, 층수(없으면 1)]. 문 대신 현관이나 아치가 설 때 쓴다. */
  gap?: [number, number, number?];
  /**
   * 여럿이 함께 쓰는 긴 집(수련터의 뒤채). 첫불 시대에 살림집과 윤곽이 달라지도록 문명마다 지붕을 달리 얹는다:
   * 로마는 한 점이 아니라 긴 마루로 모이는 가파른 이엉에 엇건 나무를 줄지어 올리고, 이집트는 칸마다 둥근 지붕을 따로 얹는다. 뒤 시대에는 달라지지 않는다.
   */
  long?: boolean;
}
/** wall: 벽 꼭대기, top: 지붕 꼭대기, face: 앞면(벽 밑)의 z. slope는 벽이 높이 1마다 안으로 드는 길이(곧은 벽이면 없다) */
export interface Block { wall: number; top: number; face: number; slope?: number }

/**
 * 문명 하나의 건물 부품. 사람 키 1.8m에 맞춘다: 문은 높이 2.4m 너비 1.4m 이상, 한 층은 3m쯤, 난간 1m, 계단 한 단 0.2m.
 * 부품은 짓는 단계를 스스로 정한다(Kit.stage): 0 터, 1 뼈대, 2 벽, 3 지붕과 마무리.
 */
export interface Civ {
  name: string;
  styles: [Style, Style, Style];
  /** 단(기단). stairs가 있으면 앞(+z)에 그 너비의 계단을 단 안쪽으로 파고들지 않게 붙인다. 윗면 높이를 돌려준다. */
  podium(c: Site, w: number, d: number, h: number, y: number, stairs?: number): number;
  /** 벽 몸과 지붕. y에서 시작해 지붕 꼭대기가 top에 오게 한다. 벽은 세 켜로 오른다. */
  block(c: Site, w: number, d: number, y: number, top: number, o?: BlockOpt): Block;
  /** 너비 w, 깊이 d의 몸에 얹는 지붕이 차지하는 높이 */
  rise(c: Site, w: number, d: number, o?: BlockOpt): number;
  /** 지붕만. 벽 꼭대기 y에 얹어 꼭대기가 top에 오게 한다. */
  roof(c: Site, w: number, d: number, y: number, top: number, o?: BlockOpt): void;
  /** 기둥 하나. r은 아래 반지름 */
  column(c: Site, x: number, z: number, y: number, h: number, r?: number): void;
  /** 망대의 몸. 한 변 w인 네모 안에서 y부터 top까지 오른다. 올라선 자리의 높이와 너비를 돌려준다. */
  shaft(c: Site, w: number, y: number, top: number): { y: number; w: number };
  /** 가슴막이. 길이 len(x 방향), 두께 t의 벽 위(y)에 얹는다. 바깥은 +z. 꼭대기 높이를 돌려준다. */
  parapet(c: Site, len: number, t: number, y: number): number;
  /** 마당의 살림 소품 한 무더기 (1.6m 안팎) */
  clutter(c: Site, x: number, z: number, y?: number, n?: number): void;
  /** 성벽이나 망대처럼 창 없는 돌 몸(w × d, y에서 h만큼, 꼭대기가 면마다 lean만큼 안으로 든다)의 이음새와 띠. sides가 있으면 그 면에만(0 앞, 1 오른쪽, 2 뒤, 3 왼쪽) */
  course?(c: Site, w: number, d: number, y: number, h: number, lean: number, sides?: number[]): void;
  /** 수련터 마당(x0~x1, z0~z1)에 놓는 것. 없으면 훈련 인형과 창 걸이를 놓는다. */
  drill?(c: Site, x0: number, x1: number, z0: number, z1: number, y: number): void;
  /** 성문의 뚫린 길 위(너비 pw, 높이 ph, 두께 t)를 막는 것. 없으면 곧은 인방을 건다. 막은 것의 꼭대기 높이를 돌려준다. */
  portal?(c: Site, pw: number, ph: number, t: number, y: number): number;
  /** 가마 덮개와 굴뚝 머리처럼 불에 닿는 돌의 색. 없으면 꾸밈 색(trim)을 쓴다. 꾸밈 색이 물감 색인 문명이 정한다. */
  hot?(c: Site): string;
  /** 마당을 두르는 울 한 줄: (x0, z0)에서 (x1, z1)까지, 높이 h. 그렸으면 true를 돌려준다. 없거나 false면 공통 담(fenceWall)을 쓴다. */
  fence?(c: Site, x0: number, z0: number, x1: number, z1: number, y: number, h: number): boolean;
  /** 이 문명만의 모습으로 그리는 건물. false를 돌려주면(아무것도 그리지 않고) 공통 짜임으로 그린다: 한 시대에만 모습이 다를 때 쓴다. */
  special?: Partial<Record<BuildingType, (c: Site) => void | false>>;
}
