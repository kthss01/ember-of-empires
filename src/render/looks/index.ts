import type { FactionId } from '../../sim/types';
import { aztec } from './aztec';
import { china } from './china';
import { egypt } from './egypt';
import { rome } from './rome';
import type { CivLook } from './types';

/** 문명별 주인공 차림. 문명을 더할 때는 파일 하나를 만들고 여기에 한 줄을 더한다. 안쪽 아이디는 옛 진영 이름 그대로다. */
export const CIVS: Record<FactionId, CivLook> = { moru: rome, irang: egypt, seori: china, neoul: aztec };
