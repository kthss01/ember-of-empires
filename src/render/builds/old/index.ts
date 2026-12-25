import type { FactionId } from '../../../sim/types';
import { aztec } from './aztec';
import { china } from './china';
import { egypt } from './egypt';
import { rome } from './rome';
import type { CivBuild } from './types';

/** 문명별 건축 부품. 문명을 더할 때는 파일 하나를 만들고 여기에 한 줄을 더한다. */
export const CIVS: Record<FactionId, CivBuild> = { moru: rome, irang: egypt, seori: china, neoul: aztec };
