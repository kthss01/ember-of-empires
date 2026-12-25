import { parts } from './aztecParts';
import type { Civ } from './types';

// 아즈텍만의 모습으로 그리는 건물. 모습의 기준은 문명 설계 글(docs/08-civilizations.md) "6. 아즈텍"의 건물 표이다.
// 밑변은 그대로이고 시대마다 높이만 자란다. 치수는 모두 w, d, h에서 얻는다.

const special: Civ['special'] = {};

/** 아즈텍 (안쪽 아이디 `neoul`) */
export const aztec: Civ = { ...parts, special };
