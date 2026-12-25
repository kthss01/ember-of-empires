import { insightOff } from './civs';
import type { Civ, Era, GameState, TechId, WonderId } from './types';

export const WONDER_IDS: WonderId[] = ['lighthouse', 'garden', 'archive', 'greatgate', 'glasshall', 'irontower', 'skyear', 'shellhouse'];

export interface TechSpec {
  name: string; era: Era; cost: number;
  /** 배우면 달라지는 것 */
  desc: string;
  /** 이 일을 해내면 지식이 40% 덜 든다. 중국은 돌터부터 절반만 든다. */
  hint: string;
  met(s: GameState, c: Civ): boolean;
}
const has = (s: GameState, c: Civ, type: string, n = 1) => s.buildings.filter(b => b.civId === c.id && b.type === type && b.progress >= 1).length >= n;
const mastered = (s: GameState, c: Civ, points: number) => s.units.some(u => u.civId === c.id && u.hero && Object.values(u.mastery).some(v => v >= points));

export const TECHS: Record<TechId, TechSpec> = {
  fire: { name: '불 다루기', era: 0, cost: 170, desc: '쉴 때 체력이 두 배로 빨리 차고 물약을 만듭니다', hint: '곡식과 열매를 80까지 모으기', met: (_, c) => c.stock.food >= 80 },
  knap: { name: '돌 다듬기', era: 0, cost: 170, desc: '캐는 속도 +20%', hint: '도끼나 곡괭이 만들기', met: (s, c) => s.units.some(u => u.civId === c.id && (u.gear.axe || u.gear.pick)) },
  cord: { name: '매듭과 끈', era: 0, cost: 200, desc: '활, 천, 가죽을 만들고, 드는 양 +8', hint: '옛터 하나 살펴보기', met: (_, c) => c.deeds.relics >= 1 },
  frame: { name: '짜맞춤', era: 0, cost: 200, desc: '널빤지를 만들고, 짓는 속도 +20%', hint: '건물 3개 짓기', met: (_, c) => c.deeds.built >= 3 },
  track: { name: '발자국 읽기', era: 0, cost: 180, desc: '야영지와 옛터가 지도에 보이고, 이동 속도 +6%', hint: '야만인 4명 쓰러뜨리기', met: (_, c) => c.deeds.kills >= 4 },
  kiln: { name: '가마', era: 1, cost: 180, desc: '벽돌을 구워 큰 건물을 짓습니다', hint: '벼림터에서 재료 20개 만들기', met: (_, c) => c.deeds.refined >= 20 },
  mining: { name: '갱도', era: 1, cost: 260, desc: '구리를 캡니다', hint: '자원 600 캐기', met: (_, c) => c.deeds.mined >= 600 },
  bronze: { name: '청동 벼림', era: 1, cost: 320, desc: '청동과 청동 장비를 만듭니다', hint: '장비 5개 만들기', met: (_, c) => c.deeds.crafted >= 5 },
  wheel: { name: '바퀴', era: 1, cost: 280, desc: '드는 양 +14, 자재 나르는 속도 두 배', hint: '곳간 2채 짓기', met: (s, c) => has(s, c, 'storehouse', 2) },
  writing: { name: '글자', era: 1, cost: 230, desc: '배움터를 짓고, 지식 +25%', hint: '숙련 3단계 이르기', met: (s, c) => mastered(s, c, 170) },
  trade: { name: '맞바꿈', era: 1, cost: 280, desc: '장터를 짓고, 용병을 20% 싸게 고용', hint: '용병 고용하기', met: (_, c) => c.deeds.hired >= 1 },
  tame: { name: '길들이기', era: 1, cost: 260, desc: '마구간을 짓고 말과 짐수레를 탑니다', hint: '야영지 1곳 몰아내기', met: (_, c) => c.deeds.camps >= 1 },
  ironwork: { name: '무쇠 다루기', era: 2, cost: 560, desc: '철을 캐고 강철 장비를 만듭니다', hint: '청동 장비 갖추기', met: (s, c) => s.units.some(u => u.civId === c.id && u.hero && Object.values(u.gear).some(g => g && g.item.endsWith('2'))) },
  gunpowder: { name: '화약', era: 2, cost: 700, desc: '화약과 화승총을 만들고 총잡이를 고용합니다', hint: '숙련 4단계 이르기', met: (s, c) => mastered(s, c, 360) },
  siegecraft: { name: '공성술', era: 2, cost: 520, desc: '투석기와 투석탑을 만들고, 건물에 주는 피해 +50%', hint: '적 건물을 무너뜨리기', met: (_, c) => c.culture >= 0 && c.insights.includes('siegecraft') },
  calendar: { name: '달력', era: 2, cost: 680, desc: '별바라기터를 짓고 별을 읽습니다 (과학 승리의 첫걸음)', hint: '배움터 2채 짓기', met: (s, c) => has(s, c, 'academy', 2) },
  arts: { name: '예술', era: 2, cost: 640, desc: '천년화톳대를 짓고, 문화 +50% (문화 승리)', hint: '기념비 2개 세우기', met: (s, c) => has(s, c, 'monument', 2) },
  steam: { name: '김의 힘', era: 3, cost: 650, desc: '석탄을 캐고, 기계 부품과 굴뚝 시대의 장비를 만듭니다', hint: '재료 150개 만들기', met: (_, c) => c.deeds.refined >= 150 },
  press: { name: '활판', era: 3, cost: 610, desc: '지식 +25%, 문화 +20%', hint: '기술 13개 배우기', met: (_, c) => c.techs.length >= 13 },
  rail: { name: '쇠길', era: 3, cost: 650, desc: '드는 양 +20, 우리 땅에서 이동 +10%. 마구간에서 증기차를 만듭니다', hint: '봉화대 7채 세우기', met: (s, c) => has(s, c, 'outpost', 7) },
  assembly: { name: '줄지어 만들기', era: 3, cost: 660, desc: '벼림터의 가공 +40%', hint: '장비 14개 만들기', met: (_, c) => c.deeds.crafted >= 14 },
  rifling: { name: '강선', era: 3, cost: 660, desc: '강선총과 권총을 만듭니다', hint: '적 30명 쓰러뜨리기', met: (_, c) => c.deeds.kills >= 30 },
  ordnance: { name: '큰 대포', era: 3, cost: 660, desc: '공성터에서 끄는 대포를 만듭니다', hint: '공성터 2채 짓기', met: (s, c) => has(s, c, 'siegeyard', 2) },
  electric: { name: '전기', era: 4, cost: 720, desc: '회로와 번갯불 시대의 장비를 만들고, 밤에도 우리 건물 곁은 따뜻합니다 (터전 승리)', hint: '부품 40개 갖추기', met: (_, c) => c.stock.parts >= 40 },
  drilling: { name: '기름 뽑기', era: 4, cost: 720, desc: '석유를 캐고 연료를 만듭니다. 마구간에서 트럭을 만듭니다', hint: '채굴장 3채 짓기', met: (s, c) => has(s, c, 'mine', 3) },
  rocketry: { name: '로켓', era: 4, cost: 780, desc: '발사대를 짓고 우주선을 만듭니다 (과학 승리)', hint: '별을 모두 읽기', met: (_, c) => c.observation >= 1 },
  broadcast: { name: '전파', era: 4, cost: 780, desc: '온누리 잔치를 열고, 문화 +25% (문화 승리)', hint: '불가사의 하나 갖기', met: (s, c) => s.buildings.some(b => b.civId === c.id && b.progress >= 1 && WONDER_IDS.includes(b.type as WonderId)) },
  tracks: { name: '무한궤도', era: 4, cost: 780, desc: '공성터에서 탱크를 만듭니다', hint: '적 60명 쓰러뜨리기', met: (_, c) => c.deeds.kills >= 60 },
  autofire: { name: '잇달아 쏘기', era: 4, cost: 780, desc: '자동 소총, 산탄총, 기관총, 저격총, 수류탄과 장갑차를 만듭니다', hint: '굴뚝 시대의 무기 갖추기', met: (s, c) => s.units.some(u => u.civId === c.id && u.hero && /[45]$/.test(u.gear.weapon?.item ?? '')) },
  drill: { name: '진법', era: 2, cost: 520, desc: '용병 자리 +2, 용병 체력과 피해 +20%', hint: '야영지 4곳 몰아내기', met: (_, c) => c.deeds.camps >= 4 },
};
/** 기술을 배워야 지을 수 있는 건물 */
export const NEEDS: Partial<Record<string, TechId>> = { academy: 'writing', market: 'trade', stable: 'tame', mine: 'mining', siegeyard: 'bronze', tower: 'kiln', monument: 'kiln', slingtower: 'siegecraft', stage: 'arts', wonder: 'arts', observatory: 'calendar', launchpad: 'rocketry',
  lighthouse: 'wheel', garden: 'kiln', archive: 'writing', greatgate: 'siegecraft', glasshall: 'assembly', irontower: 'rail', skyear: 'electric', shellhouse: 'broadcast' };
export const TECH_IDS = Object.keys(TECHS) as TechId[];
export const knows = (c: Civ, t: TechId): boolean => c.techs.includes(t);
/** 다른 문명 하나가 알 때마다 싸지는 비율과 그 한도, 아무리 싸져도 남는 값 */
export const SPREAD = { each: 0.12, max: 0.36, floor: 0.4 };
/** 이 기술을 이미 아는 다른 문명의 수. 멀티의 화면에는 남의 기술 목록이 오지 않으므로 서버가 세어 준 것(spread)을 읽는다. */
export const knownBy = (c: Civ, t: TechId, civs: Civ[]): number => c.spread ? c.spread[t] ?? 0 : civs.reduce((n, x) => n + (x.id !== c.id && !x.wild && x.techs.includes(t) ? 1 : 0), 0);
/** 지금 배우는 데 드는 지식. 깨달음을 얻었거나 다른 문명이 이미 아는 기술은 싸다. */
export function techCost(c: Civ, t: TechId, civs: Civ[] = []): number {
  const known = knownBy(c, t, civs);
  return Math.round(TECHS[t].cost * Math.max(SPREAD.floor, (c.insights.includes(t) ? 1 - insightOff(c) : 1) * (1 - Math.min(SPREAD.max, known * SPREAD.each))));
}
export const techsOf = (c: Civ, era: Era): number => c.techs.filter(t => TECHS[t].era === era).length;
