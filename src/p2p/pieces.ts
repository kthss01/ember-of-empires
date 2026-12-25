// 브라우저끼리의 길(RTCDataChannel)은 긴 글을 한 번에 보내지 못할 수 있어, 짧게 잘라 보내고 받는 쪽에서 잇는다.

/** 한 조각의 글자 수. 한글은 세 바이트까지 되므로 이만큼이면 어떤 브라우저든 받는 16KB 안이다. */
const PIECE = 5000;
/** 이어 붙인 글의 한도. 처음 모습이 200KB쯤이다. */
const MOST = 4_000_000;

/** 자른 조각들. 첫 글자가 '+'면 뒤가 더 있고 '.'이면 끝이다. */
export function cut(text: string): string[] {
  const out: string[] = [];
  let at = 0;
  for (; text.length - at > PIECE; at += PIECE) out.push(`+${text.slice(at, at + PIECE)}`);
  out.push(`.${text.slice(at)}`);
  return out;
}
/** 조각을 차례대로 넣으면, 다 모였을 때 글을 돌려준다. 이상한 조각이면 false */
export class Joiner {
  private have: string[] = []; private size = 0;
  constructor(private readonly most = MOST) {}
  push(piece: string): string | null | false {
    this.size += piece.length;
    if (this.size > this.most || (piece[0] !== '+' && piece[0] !== '.')) return false;
    this.have.push(piece.slice(1));
    if (piece[0] === '+') return null;
    const text = this.have.join(''); this.have = []; this.size = 0;
    return text;
  }
}
