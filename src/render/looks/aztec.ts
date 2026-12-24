import type { CivLook } from './types';

// 아즈텍 (안쪽 아이디 `neoul`). 모습의 기준은 문명 설계 글의 "6. 아즈텍"이다.
// 옷과 장비는 유물 하나를 그대로 베끼지 않고, 확인한 모양의 규칙만 써서 새로 그린다.
export const aztec: CivLook = {
  name: '아즈텍',
  tones: [
    { main: '#6f8a72', accent: '#b5532f', accent2: '#e7dcc0', linen: '#cdb98f', hide: '#a9794c' },
    { main: '#25a88c', accent: '#c23b34', accent2: '#e0b34a', linen: '#d8c8a0', hide: '#8c6239' },
    { main: '#25a88c', accent: '#c23b34', accent2: '#e6b83f', linen: '#f3ecda', hide: '#74502f' },
  ],
  skins: ['#c08660', '#b5764a', '#9c6240', '#83502f'],
  hairs: ['#16110f', '#241a17'],
};
