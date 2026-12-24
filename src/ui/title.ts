/** 게임의 이름. 창 제목(index.html), 시작 화면의 글자 그림이 모두 여기서 가져다 쓴다. */
export const GAME_TITLE = 'Ember of Empires';
export const GAME_SUBTITLE = '제국의 불씨';

/** 귀퉁이를 떼어 낸 돌 글자. 높이는 10, 앞의 수는 너비다. */
const GLYPHS: Record<string, [number, string]> = {
  B: [7, 'M0 .8 .8 0H5.6L6.9 1.4V3.6L5.8 4.9 7 6.2V8.6L5.6 10H0ZM2.6 2.2V3.9H4.4V2.2ZM2.6 6V7.8H4.5V6Z'],
  E: [6.6, 'M0 .8 .8 0H6.6L6 2.3H2.6V3.9H5.6V6.1H2.6V7.7H6L6.6 10H0Z'],
  F: [6.4, 'M0 .8 .8 0H6.4L5.8 2.3H2.6V4H5.4V6.2H2.6V10H0Z'],
  I: [2.7, 'M0 .8 .8 0H2.7V9.2L1.9 10H0Z'],
  M: [9.4, 'M0 .8 .8 0H2.9L4.7 3.6 6.5 0H9.4V10H6.8V4.6L4.7 8 2.6 4.6V10H0Z'],
  O: [7.2, 'M0 1.4 1.4 0H7.2V8.6L5.8 10H0ZM2.6 2.3V7.7H4.6V2.3Z'],
  P: [6.9, 'M0 .8 .8 0H5.5L6.9 1.5V5.2L5.5 6.7H2.6V10H0ZM2.6 2.3V4.4H4.3V2.3Z'],
  R: [7.3, 'M0 .8 .8 0H5.6L7 1.5V4.7L5.7 6.1 7.3 10H4.5L3.2 6.6H2.6V10H0ZM2.6 2.3V4.4H4.4V2.3Z'],
  S: [6.6, 'M0 1.4 1.4 0H6.4L6 2.3H2.6V3.8H5.2L6.6 5.2V8.6L5.2 10H.2L.6 7.7H4V6.2H1.4L0 4.8Z'],
};
const GAP = 1.1, SPACE = 3.2;

/** 한 줄을 돌 글자로 놓는다. 이음말(of 같은 짧은 말)은 작게 가운데에 놓는다. */
function line(words: string[]): { width: number; paths: string } {
  let x = 0, paths = '';
  for (const word of words) {
    const k = words.length > 1 && word.length < 3 ? 0.5 : 1;
    for (const c of word.toUpperCase()) { const [w, d] = GLYPHS[c]; paths += `<path transform="translate(${x.toFixed(2)} ${(5 - 5 * k).toFixed(2)}) scale(${k})" d="${d}"/>`; x += (w + GAP) * k; }
    x += SPACE - GAP * k;
  }
  return { width: x - SPACE, paths };
}

/** 모난 불꽃 속에 계단처럼 쌓인 도시가 서 있는 표식. */
const EMBLEM = '<svg class="emblem" viewBox="0 0 64 76" aria-hidden="true">'
  + '<path fill="#c8452a" d="M30 2 14 27 9 22 3 46 12 65 32 74 52 65 61 45 54 25 48 32Z"/><path fill="#ea7431" d="M30 2 14 27 18 44 32 34 48 32Z"/><path fill="#ffb347" d="M31 15 20 34 11 45 18 62 32 70 46 62 53 44 44 40Z"/><path fill="#ffe2a0" d="M32 27 24 42 20 55 32 66 44 55 40 42Z"/>'
  + '<path fill="#1b2b2d" d="M12 65V54H15V56H18V54H21V46H24V48H27V39H29V41H31V37H33V41H35V39H37V48H40V46H43V54H46V56H49V54H52V65L32 74Z"/><path fill="#ffb347" d="M32 54 28.5 60V66H35.5V60Z"/></svg>';

/** 시작 화면의 제목. 글자 그림이 없는 이름으로 바뀌면 보통 글씨로 쓴다. */
export function titleHtml(name = GAME_TITLE): string {
  const words = name.split(' '), drawn = [...name.toUpperCase()].every(c => c === ' ' || c in GLYPHS);
  let mark = `<b>${name}</b>`;
  if (drawn) {
    const rows = [words.slice(0, 1), words.slice(1)].filter(r => r.length).map(line), wide = 100;
    let y = 0;
    const body = rows.map(r => { const k = wide / r.width, g = `<g transform="translate(0 ${y.toFixed(2)}) scale(${k.toFixed(4)})">${r.paths}</g>`; y += 10 * k + 3.5; return g; }).join('');
    const high = (y - 3.5).toFixed(2);
    mark = `<svg class="wordmark" viewBox="0 0 ${wide} ${high}" aria-hidden="true"><defs><linearGradient id="heat" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${high}"><stop offset="0" stop-color="#fff3d6"/><stop offset=".5" stop-color="#ffb347"/><stop offset="1" stop-color="#e8602c"/></linearGradient><mask id="letters"><g fill="#fff" fill-rule="evenodd">${body}</g></mask></defs><rect width="${wide}" height="${high}" fill="url(#heat)" mask="url(#letters)"/></svg>`;
  }
  return `<h1 class="logo" aria-label="${name}, ${GAME_SUBTITLE}">${EMBLEM}<span>${mark}<small>${GAME_SUBTITLE}</small></span></h1>`;
}
