import { DAY } from './config';

/** 하루 가운데 지금이 어디쯤인가 0~1. 0은 아침 */
export const dayPart = (time: number): number => (time % DAY.length) / DAY.length;
export const isNight = (time: number): boolean => { const p = dayPart(time); return p >= DAY.night && p < DAY.dawn; };
