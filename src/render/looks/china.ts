import type { CivLook } from './types';

// 중국 (안쪽 아이디 `seori`). 모습의 기준은 문명 설계 글의 "5. 중국"이다.
// 옷과 장비는 유물 하나를 그대로 베끼지 않고, 확인한 모양의 규칙만 써서 새로 그린다.
export const china: CivLook = {
  name: '중국',
  tones: [
    { main: '#6f7596', accent: '#a24a30', accent2: '#2c2522', linen: '#c7b58e', hide: '#98774f' },
    { main: '#3a55b4', accent: '#b23a2e', accent2: '#c9973f', linen: '#ece4d2', hide: '#4a3528' },
    { main: '#3a55b4', accent: '#b23a2e', accent2: '#d9b24c', linen: '#f2ecdf', hide: '#2f2523' },
  ],
  skins: ['#f0c6a2', '#e6b48c', '#d79e74', '#c08660'],
  hairs: ['#1a1616', '#2a211e'],
};
