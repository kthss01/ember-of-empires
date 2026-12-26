import type { FactionId } from '../../sim/types';
import { aztec } from './aztec';
import { china } from './china';
import { egypt } from './egypt';
import { CIVS as OLD } from './old/index';
import { rome } from './rome';
import type { Civ, Style } from './types';

/** 새 크기와 짓는 차례로 옮긴 문명. 여기 없는 문명은 아직 옛 짜임(old/)으로 그린다. */
export const READY: Partial<Record<FactionId, Civ>> = { moru: rome, irang: egypt, seori: china, neoul: aztec };
/** 문명마다의 재료 색. 길가의 소품(townKit)도 이 색을 쓴다. */
export const CIVS: Record<FactionId, { name: string; styles: [Style, Style, Style] }> = { ...OLD, ...READY };
