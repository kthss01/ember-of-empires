import type { FactionId } from '../sim/types';
import type { Drum, Pitched } from './instruments';

// 문명마다의 음악: 음계, 악기, 장단, 주제 가락. 가락은 모두 이 게임을 위해 새로 지었다.
// 옛 음악의 실제 가락은 거의 전하지 않는다. 여기서는 남아 있는 악기의 종류와 재료에서 느낌만 빌린다.

/** 가락의 한 음: [시작 칸, 음계의 몇째 음(0부터), 길이(칸)] */
export type Tone = readonly [at: number, degree: number, len: number];
export type Tune = readonly (readonly Tone[])[];

/**
 * 가락을 글로 적는 법: 마디는 |, 음은 '몇째음:칸수'. 음 뒤의 '는 한 옥타브 위, ,는 아래, -는 쉼.
 * 예) "1:3 2:1 4:2 5:2 | 5:8"
 */
export function tune(text: string, size: number, steps: number): Tune {
  return text.split('|').map(bar => {
    let at = 0;
    const out: Tone[] = [];
    for (const word of bar.trim().split(/\s+/)) {
      const m = /^(-|\d)([',]*):(\d+)$/.exec(word);
      if (!m) throw new Error(`가락을 읽을 수 없습니다: ${word}`);
      const len = Number(m[3]);
      if (m[1] !== '-') out.push([at, Number(m[1]) - 1 + size * [...m[2]].reduce((n, c) => n + (c === "'" ? 1 : -1), 0), len]);
      at += len;
    }
    if (at !== steps) throw new Error(`마디의 길이가 ${at}칸입니다: ${bar}`);
    return out;
  });
}

/** 북 장단. x 세게, o 보통, . 쉼, - 여리게. 글자 수는 한 마디의 칸 수나 그 두 배다. */
export type Beat = Partial<Record<Drum, string>>;
export interface Style {
  name: string;
  /** 으뜸음 (midi), 음계 (반음), 한 마디의 칸 수, 한 박의 칸 수 */
  root: number; scale: readonly number[]; steps: number; beat: number;
  /** 한 칸의 초: 평화, 밤, 싸움, 공방전, 마지막 */
  pace: { calm: number; night: number; fight: number; siege: number; final: number };
  /** 으뜸음과 잘 어울리는 음 (음계의 몇째): 받침(5도쯤)과 가운데 */
  fifth: number; third: number;
  themes: readonly Tune[];
  /** 가락, 둘째 가락, 받쳐 뜯는 것, 낮은 줄, 부름(뿔), 낮게 깔리는 것 */
  lead: readonly Pitched[]; second: readonly Pitched[]; pluck: readonly Pitched[]; low: Pitched; call: Pitched; bed: Pitched;
  /** 악기가 놓이는 옥타브 */
  height: { lead: number; pluck: number; low: number; call: number };
  /** 마디마다의 바탕음 (음계의 몇째). 네 마디가 한 묶음 */
  roads: readonly (readonly number[])[];
  /** 받쳐 뜯는 꼴. 1 바탕음, 5 받침, 8 옥타브, 3 가운데, 9 그 위, . 쉼 */
  figures: readonly string[];
  /** 싸울 때 되풀이하는 낮은 줄 */
  riffs: readonly string[];
  soft: readonly Beat[]; war: readonly Beat[]; siege: readonly Beat[]; fill: Beat;
  /** 북의 높이 배율. 작을수록 크고 깊은 북 */
  drums: number;
}
const style = (s: Omit<Style, 'themes'> & { themes: string[] }): Style => ({ ...s, themes: s.themes.map(t => tune(t, s.scale.length, s.steps)) });

/** 로마: 곧고 넓은 걸음. 뜯는 키타라, 겹관 피리, 둥글게 감은 뿔 */
const rome = style({
  name: '로마', root: 50, scale: [0, 2, 4, 5, 7, 9, 10], steps: 8, beat: 2,
  pace: { calm: 0.35, night: 0.43, fight: 0.19, siege: 0.25, final: 0.205 }, fifth: 4, third: 2,
  themes: [
    "1:3 2:1 4:2 5:2 | 5:3 4:1 2:4 | 1:3 2:1 4:2 6:2 | 5:8 | 7:3 6:1 5:2 4:2 | 5:3 6:1 4:4 | 2:2 4:2 3:2 2:2 | 1:8",
    "1':2 7:1 6:1 5:4 | 6:2 5:1 4:1 5:4 | 4:2 5:1 6:1 7:2 6:2 | 5:6 -:2 | 1':2 7:1 6:1 5:4 | 6:2 4:2 2:4 | 3:2 4:1 5:1 4:2 2:2 | 1:8",
    "5:4 1':3 7:1 | 6:4 5:4 | 4:3 5:1 6:2 4:2 | 5:8 | 3:4 5:3 4:1 | 2:4 7,:4 | 1:3 2:1 3:2 5:2 | 1:8",
  ],
  lead: ['reeds', 'lyre'], second: ['lyre', 'horn'], pluck: ['lyre', 'harp'], low: 'bass', call: 'horn', bed: 'hum',
  height: { lead: 12, pluck: 0, low: -12, call: 0 },
  roads: [[0, 0, 3, 0], [0, 6, 3, 4], [0, 3, 6, 0], [0, 4, 3, 6], [3, 3, 0, 4]],
  figures: ['1.5.8.5.', '1..58.5.', '1...5...', '15.8.5.8', '1.3.5.3.'],
  riffs: ['1.11.151', '1.1.5.31', '11.11.5.', '1..1.158'],
  soft: [{ frame: 'x...o...' }, { frame: 'x..o..o.' }, { frame: 'x...o.-.', wood: '..-...-.' }],
  war: [
    { great: 'x...x...', skin: '..o...oo', rim: 'o-o-o-o-' }, { great: 'x..x..x.', skin: '....x...', rim: '-o-o-o-o' },
    { great: 'x.....x.x.......', skin: '....x...o.o.x...', rim: 'o.-.o.-.o.-.o.oo' }, { great: 'x.x...x.', skin: '...x...x', cymbal: 'o.......' },
  ],
  siege: [{ great: 'x...x.x.', skin: '..o...o.', cymbal: 'o.......' }, { great: 'x.x.x...', skin: '......oo' }, { great: 'x...x...', skin: 'o.o.o.oo', rim: '-.-.-.-.' }],
  fill: { skin: 'o.oox.xxo.xxxxxx', great: 'x.......x...x...' }, drums: 1,
});

/** 이집트: 물결처럼 셋씩 흐르는 하프, 끝을 부는 갈대 피리, 흔드는 시스트룸. 흔한 '사막 음계'는 쓰지 않는다. */
const egypt = style({
  name: '이집트', root: 48, scale: [0, 2, 3, 5, 7, 9], steps: 12, beat: 3,
  pace: { calm: 0.235, night: 0.29, fight: 0.142, siege: 0.18, final: 0.15 }, fifth: 4, third: 2,
  themes: [
    "5:3 6:1 5:2 4:3 3:3 | 2:3 3:1 4:2 5:6 | 5:3 6:1 1':2 6:3 5:3 | 4:3 3:3 2:6 | 1:3 2:1 3:2 4:3 5:3 | 6:3 5:1 4:2 3:6 | 2:2 3:2 4:2 3:3 2:3 | 1:12",
    "1':3 6:3 5:3 6:3 | 5:2 4:2 3:2 4:6 | 5:3 4:3 3:3 2:3 | 3:2 2:2 1:2 2:6 | 1':3 6:1 5:2 6:6 | 5:3 3:3 4:6 | 3:3 2:1 1:2 2:3 6,:3 | 1:12",
    "3:6 5:3 4:3 | 3:2 2:1 3:3 1:6 | 2:3 3:3 4:3 6:3 | 5:12 | 6:6 1':3 6:3 | 5:2 4:1 5:3 3:6 | 4:3 3:3 2:2 3:1 2:3 | 1:9 -:3",
  ],
  lead: ['flute', 'reeds'], second: ['harp', 'flute'], pluck: ['harp'], low: 'bass', call: 'trumpet', bed: 'hum',
  height: { lead: 24, pluck: 12, low: -12, call: 12 },
  roads: [[0, 0, 3, 0], [0, 5, 3, 4], [0, 1, 0, 3], [3, 0, 1, 0], [0, 3, 5, 0]],
  figures: ['1.58.98.5...', '15.8.59.8.5.', '1..5..8..5..', '1.5.8.9.8.5.', '1.3.5.8.5.3.'],
  riffs: ['1.11.15.11.3', '1..1.11..5.1', '1.15.13.11.5', '11.1.18.5.3.'],
  soft: [{ frame: 'x.....o..o..' }, { sistrum: 'o..-..o..-..' }, { frame: 'x..o..x.oo..', sistrum: '...-.....-..' }],
  war: [
    { great: 'x.....x.....', frame: '..oo.x..oo.x', clap: '...x.....x..' }, { great: 'x..x..x.x...', skin: '..o..x..o..x', sistrum: 'o.-o.-o.-o.-' },
    { great: 'x...x...x...', skin: '..o...o...oo', clap: 'x..x..x..x..' }, { great: 'x.....x..x..', frame: 'o.oo.oo.oo.o', sistrum: '-..-..-..-..' },
  ],
  siege: [{ great: 'x..x..x.....', skin: '.....o...ooo', sistrum: 'o..o..o..o..' }, { great: 'x.....x..x..', frame: '..o..x..o..x', clap: '...o.....o..' }, { great: 'x..x..x..x..', skin: '..o..o..o.oo' }],
  fill: { skin: 'o.oo.ox.xx.x', great: 'x.....x.....', clap: '......x..x..' }, drums: 1.12,
});

/** 중국: 긴 숨과 여백. 명주 줄을 뜯고 밀어 올리는 금, 세로로 부는 소, 구리 종과 돌 경쇠. 나란히 가는 4도의 흔한 흉내는 쓰지 않는다. */
const china = style({
  name: '중국', root: 52, scale: [0, 2, 5, 7, 10], steps: 8, beat: 2,
  pace: { calm: 0.42, night: 0.5, fight: 0.2, siege: 0.27, final: 0.215 }, fifth: 3, third: 2,
  themes: [
    "1:6 2:2 | 4:5 3:1 2:2 | 3:6 4:2 | 2:8 | 4:3 5:1 1':4 | 5:2 4:2 3:4 | 2:3 3:1 4:2 2:2 | 1:8",
    "5:4 4:2 5:2 | 1':6 2':2 | 5:3 4:1 3:4 | 4:8 | 3:3 2:1 1:4 | 2:2 3:2 5:4 | 4:3 3:1 2:2 3:2 | 1:8",
    "2:3 4:5 | 5:2 4:1 2:5 | 1:3 2:1 4:4 | 3:6 -:2 | 1':3 5:5 | 4:2 5:1 3:5 | 2:2 1:2 5,:4 | 1:8",
  ],
  lead: ['silk', 'flute'], second: ['flute', 'bell'], pluck: ['silk', 'chime'], low: 'bass', call: 'horn', bed: 'hum',
  height: { lead: 12, pluck: 0, low: -12, call: 0 },
  roads: [[0, 0, 3, 0], [0, 2, 3, 0], [0, 4, 2, 3], [3, 0, 2, 0], [0, 3, 4, 0]],
  figures: ['1.......', '1...8...', '1..5....', '1.5...9.', '1.....5.'],
  riffs: ['1..1.1.5', '1.11..81', '11..1.35', '1.1.1.8.'],
  soft: [{}, { wood: '....-...' }, { frame: 'x.......', wood: '......-.' }],
  war: [
    { great: 'x..x..x.', wood: 'o.o.o.oo', skin: '....x...' }, { great: 'x...x.x.', skin: '..xx...x', wood: '-.-.-.-.' },
    { great: 'x.......x..x....', skin: '....x.x.....x.xx', wood: 'o..o..o.o..o..o.' }, { great: 'x.x.x...', skin: '.....xxx', cymbal: 'o.......' },
  ],
  siege: [{ great: 'x...x...', skin: '......xx', cymbal: 'o.......' }, { great: 'x.xx....', skin: '....x.x.', wood: 'o...o...' }, { great: 'x...x.x.', wood: 'o.o.o.o.' }],
  fill: { great: 'x..x..x.x.x.xxxx', skin: '........o.o.oooo' }, drums: 0.88,
});

/** 아즈텍: 두 소리를 내는 나무 북과 선 북이 가락을 이끈다. 흙으로 빚은 피리, 소라 나팔, 방울. 줄 악기는 쓰지 않는다. */
const aztec = style({
  name: '아즈텍', root: 45, scale: [0, 3, 5, 7, 10], steps: 12, beat: 3,
  pace: { calm: 0.205, night: 0.26, fight: 0.138, siege: 0.17, final: 0.145 }, fifth: 3, third: 1,
  themes: [
    "1:2 1:1 2:3 3:2 2:1 1:3 | 4:3 3:3 2:6 | 1:2 1:1 2:3 4:2 5:1 4:3 | 3:6 -:6 | 5:2 5:1 4:3 5:2 4:1 3:3 | 4:3 2:3 3:6 | 1:2 2:1 3:3 2:2 5,:1 2:3 | 1:6 -:6",
    "1':3 5:3 4:6 | 5:2 4:1 3:3 4:6 | 3:3 4:3 5:3 4:3 | 3:6 2:6 | 1':3 5:3 4:3 5:3 | 3:2 4:1 3:3 2:6 | 1:3 2:3 3:2 2:1 5,:3 | 1:12",
    "4:4 3:2 4:6 | 5:4 4:2 2:6 | 3:2 4:2 5:2 1':6 | 4:9 -:3 | 1':4 5:2 4:3 3:3 | 2:4 3:2 4:6 | 3:3 2:3 1:3 5,:3 | 1:9 -:3",
  ],
  lead: ['clay', 'flute'], second: ['slit', 'clay'], pluck: ['slit'], low: 'slit', call: 'shell', bed: 'hum',
  height: { lead: 24, pluck: 12, low: 0, call: 0 },
  roads: [[0, 0, 0, 3], [0, 0, 2, 0], [0, 3, 0, 4], [0, 4, 3, 0], [0, 2, 3, 0]],
  figures: ['1..5.11..5..', '1.1.5.1.1.5.', '1..1..5.51..', '15.1.51..5..', '1...5...1.5.'],
  riffs: ['1.51.51.51.5', '1.11.51.11.8', '1..5.11.5.11', '115.115.1.5.'],
  soft: [{ skin: 'x.....o.....', rattle: '-..-..-..-..' }, { rattle: 'o.-o.-o.-o.-' }, { great: 'x...........', rattle: '..-..-..-..-' }],
  war: [
    { great: 'x..x..x..x..', skin: '..o.x...o.x.', rattle: 'o.oo.oo.oo.o' }, { great: 'x.....x.x...', skin: 'o.xo.x..o.xx', rattle: '-.--.--.--.-' },
    { great: 'x...x...x...', skin: '..x...x...x.', rim: 'o.oo.oo.oo.o' }, { great: 'x..x....x.x.', skin: '.oo..x.x...x', rattle: 'o..o..o..o..' },
  ],
  siege: [{ great: 'x..x..x.....', skin: '......o.oo.o', rattle: 'o..o..o..o..' }, { great: 'x.....x..x..', skin: '..x..o..x..o' }, { great: 'x..x..x..x..', skin: '..o..o..o..o', rim: 'o.oo.oo.oo.o' }],
  fill: { skin: 'x.xx.xx.xxxx', great: 'x..x..x..x.x' }, drums: 0.94,
});

/** 시작 화면: 어느 문명도 아닌 불씨의 노래 */
const ember = style({
  name: '불씨', root: 50, scale: [0, 3, 5, 7, 10], steps: 8, beat: 2,
  pace: { calm: 0.4, night: 0.46, fight: 0.2, siege: 0.26, final: 0.21 }, fifth: 3, third: 1,
  themes: [
    "1:4 5:4 | 4:3 3:1 2:4 | 3:4 4:2 5:2 | 4:8 | 1':4 5:4 | 4:3 5:1 3:4 | 2:4 3:2 2:2 | 1:8",
    "4:3 5:1 1':4 | 5:4 3:4 | 4:3 3:1 2:2 3:2 | 1:8 | 2:3 3:1 4:4 | 5:4 4:2 3:2 | 2:3 1:1 5,:2 2:2 | 1:8",
  ],
  lead: ['flute', 'lyre'], second: ['lyre'], pluck: ['harp'], low: 'bass', call: 'horn', bed: 'hum',
  height: { lead: 12, pluck: 0, low: -12, call: 0 },
  roads: [[0, 0, 3, 0], [0, 4, 3, 0], [0, 2, 3, 4]], figures: ['1.5.8.5.', '1...5...', '1..5..8.'], riffs: ['1.11.151'],
  soft: [{}, { frame: 'x.......' }], war: [{ great: 'x...x...', skin: '..o...oo' }], siege: [{ great: 'x...x.x.' }], fill: { skin: 'o.oox.xx' }, drums: 1,
});

export type Tribe = FactionId | 'ember';
export const STYLES: Record<Tribe, Style> = { moru: rome, irang: egypt, seori: china, neoul: aztec, ember };
/** 음계의 몇째 음을 midi로 */
export const pitch = (s: Style, degree: number, up = 0): number => { const n = s.scale.length; return s.root + s.scale[((degree % n) + n) % n] + 12 * Math.floor(degree / n) + up; };
