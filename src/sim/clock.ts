import { DAY, LATE } from './config';

/** 하루 가운데 지금이 어디쯤인가 0~1. 0은 아침 */
export const dayPart = (time: number): number => (time % DAY.length) / DAY.length;
/** 막바지가 얼마나 깊었나 0~1 */
export const lateness = (time: number): number => Math.min(1, Math.max(0, (time - LATE.from) / (LATE.to - LATE.from)));
export const isNight = (time: number): boolean => { const p = dayPart(time); return p >= DAY.night && p < DAY.dawn; };
