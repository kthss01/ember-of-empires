import type { CivLook } from './types';

// 이집트 (안쪽 아이디 `irang`). 모습의 기준은 문명 설계 글의 "4. 이집트"이다.
// 옷과 장비는 유물 하나를 그대로 베끼지 않고, 확인한 모양의 규칙만 써서 새로 그린다.
export const egypt: CivLook = {
  name: '이집트',
  tones: [
    { main: '#b98f45', accent: '#9c4a2e', accent2: '#d9cba6', linen: '#d9cba6', hide: '#a98358' },
    { main: '#e2b23c', accent: '#2fa39a', accent2: '#b5432c', linen: '#f1ead6', hide: '#9a7048' },
    { main: '#e2b23c', accent: '#27508c', accent2: '#b5432c', linen: '#f4eedd', hide: '#7a5233' },
  ],
  skins: ['#c08660', '#a66f4d', '#8a5638', '#6b4029'],
  hairs: ['#1c1716', '#2a201c'],
};
