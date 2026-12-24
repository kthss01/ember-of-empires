import type { CivLook } from './types';

// 로마 (안쪽 아이디 `moru`). 모습의 기준은 문명 설계 글의 "3. 로마"이다.
// 옷과 장비는 유물 하나를 그대로 베끼지 않고, 확인한 모양의 규칙만 써서 새로 그린다.
export const rome: CivLook = {
  name: '로마',
  tones: [
    { main: '#8f5c4a', accent: '#d9c9a3', accent2: '#6d4a35', linen: '#cbb892', hide: '#a07a54' },
    { main: '#a8282c', accent: '#c98a48', accent2: '#e6dac0', linen: '#e6dac0', hide: '#8b6443' },
    { main: '#a8282c', accent: '#d9ab4a', accent2: '#f1e8d4', linen: '#efe5cf', hide: '#5a3524' },
  ],
  skins: ['#e6b48c', '#d79e74', '#c08660', '#a66f4d'],
  hairs: ['#33241d', '#5a3a26', '#211c1e', '#7b4f2e'],
  hem: [0.6, 0.58, 0.57],
};
