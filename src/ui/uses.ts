import { BUILDINGS, UPGRADE } from '../sim/config';
import { LINKS, linksOf } from '../sim/links';
import type { Building, BuildingType, GameState } from '../sim/types';

// 건물마다 '이걸 지으면 이게 달라진다'를 말하는 곳. 숫자보다 쓰임을 먼저 적는다.

interface Use { /** F를 눌러 여는 일 */ open?: string; /** 다 지은 순간 이제 할 수 있는 일 */ now: string; /** 한 단계 올리면 더 좋아지는 것 */ up?: string }
const more = Math.round(UPGRADE.power * 100);
export const USES: Partial<Record<BuildingType, Use>> = {
  hall: { open: '직업과 보관함', now: '' },
  workshop: { open: '가공과 장비 만들기', now: '연장을 만들면 캐고 짓는 일이 빨라집니다', up: `가공 +${more}%, 좋은 등급이 더 잘 나옴` },
  cookfire: { open: '요리하기', now: '요리를 먹으면 힘이 납니다. 밤에는 곁에서 몸을 녹이세요' },
  house: { open: '살림집 살펴보기', now: '주민이 한 명 더 옵니다. 다치면 문간에서 E로 쉬세요', up: '체력 +6, 두 단계를 올리면 용병 한 명 더' },
  storehouse: { open: '보관함 열기', now: '이제 이 곁에서 캔 것은 바로 맡겨집니다', up: '곁에서 캐는 속도 +6%' },
  farm: { open: '밭 살펴보기', now: '곡식이 저절로 모입니다. 1분마다 E로 한 번 더 거두세요', up: `거두는 양 +${more}%` },
  barracks: { open: '용병 고용', now: '금으로 함께 싸울 사람을 고용하세요', up: '내 피해 +2.5%' },
  mine: { open: '채굴장 살펴보기', now: '곁의 돌과 광석을 저절로 캡니다', up: `캐는 양 +${more}%` },
  stable: { open: '말과 수레 마련', now: '말을 타면 두 배로 빨리 다닙니다' },
  siegeyard: { open: '공성 무기 만들기', now: '충차로 성문을 부술 수 있습니다' },
  market: { open: '사고팔기', now: '남는 것을 팔아 모자란 것을 사세요', up: `버는 금 +${more}%` },
  academy: { open: '배움터 살펴보기', now: '지식이 빨리 쌓입니다. 앞에서 E로 책을 읽으면 더 빠릅니다', up: `쌓이는 지식 +${more}%` },
  monument: { now: '문화가 쌓입니다', up: `쌓이는 문화 +${more}%` },
  stage: { now: '문화가 쌓이고 용병 유지비가 줄었습니다' },
  outpost: { now: '땅이 넓어졌습니다. 그 안의 자원이 저절로 모입니다', up: '3단계에서 땅이 한 칸 더 넓어짐' },
  tower: { now: '다가온 적에게 저절로 활을 쏩니다' }, slingtower: { now: '몰려온 적을 한꺼번에 때립니다' },
  gate: { now: '우리 편만 지나갑니다' },
};
export const openText = (b: Building): string => (b.progress < 1 ? '옮기기, 지우기' : USES[b.type]?.open ?? `${BUILDINGS[b.type].name} 살펴보기`);
/** 올려 지으면 좋아지는 것 */
export const upText = (type: BuildingType): string => [USES[type]?.up, `체력 +${Math.round(UPGRADE.hp * 100)}%`].filter(Boolean).join(', ');
/** 다 지은 순간에 띄우는 한 줄. 이웃 덤을 받았으면 함께 알린다. */
export function doneText(state: GameState, b: Building): string {
  const got = linksOf(state, b).map(l => `${BUILDINGS[l.to.type].name} 곁: ${l.rule.text}`)[0];
  return [USES[b.type]?.now, got].filter(Boolean).join('. ').replace(/\.\. /g, '. ');
}
/** 짓기 창에 적는 이웃 덤 */
export const linkHint = (type: BuildingType): string => (LINKS[type] ?? []).map(r => `${r.from.map(t => BUILDINGS[t].name).join('·')} 곁이면 ${r.text}`).join(', ');
