import { FACTIONS } from '../sim/config';
import type { Difficulty, FactionId } from '../sim/types';
import type { CivSetup } from '../sim/world';

// 방에서 고르는 놀이. 새 방식은 MODES에 한 줄을 더하면 방 화면과 서버가 함께 안다.

export const SEATS = 4;
const names = Object.keys(FACTIONS) as FactionId[];

/** 시작할 때의 판. civs의 앞쪽이 사람이 고른 문명이다. mates는 사람 편 문명마다 AI가 맡는 캐릭터 수(civs[i].heroes에 들어 있다) */
export interface Setup { civs: CivSetup[]; mates: number[]; difficulty: Difficulty }
export interface Room { /** 자리마다 고른 문명 */ picks: FactionId[]; /** 빈자리를 AI로 채운다. */ fill: boolean; difficulty: Difficulty }
export interface ModeSpec {
  name: string; desc: string; icon: 'attack' | 'auto';
  /** 모두 방장의 문명을 따른다. */ shared: boolean;
  /** 빈자리를 채우면 무엇이 되는가 */ fill: string;
  /** AI의 세기를 방장이 고르는가. 아니면 사람 수에 맞춘다. */ level: boolean;
  /** 판을 짠다. 시작할 수 없으면 까닭 */ plan(r: Room): Setup | string;
}
/** 고른 차례대로, 같은 것을 고른 사람은 한 문명으로 모은다. */
const sides = (picks: FactionId[]): CivSetup[] => names.filter(f => picks.includes(f)).map(factionId => ({ factionId, heroes: picks.filter(p => p === factionId).length }));
const rivals = (taken: CivSetup[], n: number): CivSetup[] => names.filter(f => !taken.some(c => c.factionId === f)).slice(0, n).map(factionId => ({ factionId, heroes: 0 }));

/** 함께 AI와 겨루기: 사람 수마다 AI 문명의 수와 세기 */
export const COOP: Record<number, { rivals: number; difficulty: Difficulty }> = {
  1: { rivals: 1, difficulty: 'easy' }, 2: { rivals: 2, difficulty: 'easy' }, 3: { rivals: 2, difficulty: 'normal' }, 4: { rivals: 3, difficulty: 'normal' },
};

export type ModeId = 'versus' | 'coop';
export const MODES: Record<ModeId, ModeSpec> = {
  versus: {
    name: '플레이어끼리 겨루기', desc: '저마다 다른 문명으로, 또는 편을 나눠 싸웁니다', icon: 'attack', shared: false, level: true,
    fill: '자리마다 AI 문명이 하나씩 들어옵니다',
    plan: ({ picks, fill, difficulty }) => {
      const own = sides(picks), civs = [...own, ...(fill ? rivals(own, SEATS - picks.length) : [])];
      return civs.length < 2 ? '겨룰 상대가 없습니다. 다른 문명을 고르거나 빈자리를 AI로 채우세요' : { civs, mates: civs.map(() => 0), difficulty };
    },
  },
  coop: {
    name: '함께 AI와 겨루기', desc: '한 문명을 같이 키워 AI 문명과 싸웁니다', icon: 'auto', shared: true, level: false,
    fill: 'AI 동료가 함께합니다',
    plan: ({ picks, fill }) => {
      const mates = fill ? SEATS - picks.length : 0, { rivals: n, difficulty } = COOP[picks.length], own = [{ factionId: picks[0], heroes: picks.length + mates }], civs = [...own, ...rivals(own, n)];
      return { civs, mates: civs.map((_, i) => (i ? 0 : mates)), difficulty };
    },
  },
};
