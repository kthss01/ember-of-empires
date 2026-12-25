import { parts } from './chinaParts';
import type { Civ } from './types';

// 중국의 건물. 벽, 지붕, 기둥 같은 부품은 chinaParts.ts에 있고, 여기에는 중국만의 모습으로 그리는 건물을 둔다.
// 모습의 기준은 문명 설계 글(docs/08-civilizations.md) "5. 중국"의 건물 표이다.

const special: Civ['special'] = {};

export const china: Civ = { ...parts, special };
