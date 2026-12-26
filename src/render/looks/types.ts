import type * as THREE from 'three';
import type { Era } from '../../sim/types';
import type { Look, Pal } from '../heroBody';
import type { SkinKit } from '../rig';
import type { Cell } from '../sculpt';
import type { ToolKind, ToolModel } from '../toolKit';
import type { LateStyle } from './lateGear';

/** 사람 모델에 부품 한 벌을 보탠다. k에 도형을 더하고, l에서 시대와 장비 단계를 읽고, p에서 색을 고른다. false를 돌려주면 공통 모습으로 대신 그린다. */
export type Part = (k: SkinKit, l: Look, p: Pal) => void | false;
/** 한 시대의 옷 색 */
export interface Tones { main: string; accent: string; accent2: string; linen: string; hide: string; /** 목수건과 머리끈의 색. 없으면 공통 붉은색 */ scarf?: string }

/** 한 문명의 주인공 차림. 비워 둔 것은 heroDress.ts와 heroTools.ts의 공통 모습으로 그린다. */
export interface CivLook {
  name: string;
  /**
   * 시대별 옷 색: 첫불, 돌터, 큰길, 그리고 굴뚝, 번갯불. 뒤의 둘은 그 시대의 차림을 만든 문명만 적는다.
   * 넷째 칸이 있으면 굴뚝부터, 다섯째 칸까지 있으면 번갯불에서도 l.late(1 굴뚝, 2 번갯불)가 켜져서 부품들이 새 차림을 그릴 수 있다.
   * 칸이 없는 시대는 l.late가 0이라 큰길 모습 그대로 그려진다. 문명마다 따로 늘리면 되고 다른 문명을 기다릴 것이 없다.
   */
  tones: [Tones, Tones, Tones, ...Tones[]];
  /**
   * 굴뚝과 번갯불의 장비(4, 5등급)에 입히는 빛깔과 장식. 옷본은 모든 문명이 함께 쓴다(lateGear.ts).
   * 이것이 있고 그 시대의 차림(tones의 넷째, 다섯째 칸)도 있어야 4, 5등급 장비가 제 모습으로 그려진다. 없으면 3등급 모습으로 그린다.
   */
  late?: LateStyle;
  /** 등에 진 배낭이나 새 시대 겉옷(4, 5등급)의 깊이(없으면 0). 등에 멘 무기와 방패, 짐 자루를 그만큼 뒤로 물린다. 새 시대의 차림(lateWear.ts)이 정한다. */
  ruck?: (l: Look) => number;
  /** 새 시대 차림의 자락 끝 높이. 바지 차림이면 null, 새 시대 차림이 아니면 undefined. 그림자를 맞추는 데 쓴다. */
  lateHem?: (l: Look) => number | null | undefined;
  skins: string[];
  hairs: string[];
  /** 시대별 자락 끝의 높이. 없으면 공통 값(HEM) */
  hem?: [number, number, number];
  /**
   * 자락이 온 둘레를 두르지 않는 옷의 그림자. wrap은 온 둘레를 감은 천의 끝 높이, drops는 그 아래로 늘어진 자락들 [가운데 방향, 반너비, 끝 높이]이다.
   * 없으면 hem 높이까지 온 둘레를 두른 치마로 그림자를 만든다. 옆이 트인 옷에 이것을 주지 않으면 맨다리에 치마 그늘이 진다.
   */
  shade?: (l: Look) => { wrap: number; drops: [mid: number, half: number, low: number][] };
  /** 옷단과 띠에 두르는 무늬 한 칸. 공통 옷과 직업 차림도 이 무늬를 쓴다. 시대마다 다르면 함수로 준다. 없으면 옛 무늬(CELLS) */
  cell?: Cell | ((era: Era) => Cell);
  /** 머리카락. 시대는 l.era */
  hair?: Part;
  /** 소매와 바지. 팔다리의 살은 공통으로 먼저 입힌다. */
  sleeves?: Part;
  /** 윗옷, 자락, 허리띠, 어깨와 목. 이것을 만들면 공통 목도리는 두르지 않는다. */
  clothes?: Part;
  /** 신. l.feet는 0(시대에 맞는 가벼운 신)~3 */
  shoes?: Part;
  /** 직업 차림(l.job): 채집가의 등바구니, 건축가와 장인의 앞치마, 전사의 보호대. 머리 장비가 없을 때(l.head가 0) 쓰는 머리띠나 두건도 여기서 만든다. */
  job?: Part;
  /** 머리 장비. l.head는 1~3 */
  hat?: Part;
  /** 몸 장비. l.body는 1~3 */
  armor?: Part;
  /** 겉옷. l.cloak은 1~3 */
  cloak?: Part;
  /**
   * 방패. 가운데가 원점이고 x+가 바깥을 본다. 높이는 y(위가 y+), 너비는 z다. 등에 멜 때도 막을 때도 y+가 위로 간다.
   * 아래팔은 안쪽 면에서 z를 따라 지나가므로 팔 끼우는 끈은 z로 나란히 둔다. null이면 공통 방패
   */
  shield?: (tier: number) => THREE.BufferGeometry | null;
  /** 손에 드는 도구와 무기. 손아귀가 원점, 자루는 z+, 날은 y- 쪽. null이면 공통 모양 */
  tool?: (kind: ToolKind, tier: number, grade: number) => ToolModel | null;
}
