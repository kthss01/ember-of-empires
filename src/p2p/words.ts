// 만남 서버(meet/)와 주고받는 말. 만남 서버는 판을 모르고, 방 이름으로 서로를 찾아 주기만 한다.

/** 헷갈리는 글자(0과 O, 1과 I)를 뺀 방 이름의 글자 */
export const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const isCode = (t: string): boolean => t.length === 5 && [...t].every(c => LETTERS.includes(c));

/** 두 브라우저가 서로 바로 이어지려고 주고받는 쪽지 */
export interface Sign { sdp?: { type: 'offer' | 'answer'; sdp: string }; ice?: { candidate: string; sdpMid: string | null; sdpMLineIndex: number | null } }

/** 화면 → 만남 서버 */
export type ToDesk =
  /** 이 이름의 방을 연다. pass는 끊겼다가 같은 방으로 돌아올 때의 열쇠 */
  | { t: 'host'; pass: string }
  | { t: 'join' }
  /** 방장은 id로 손님을 가리키고, 손님은 비워 둔다(방장에게 간다). */
  | { t: 'sign'; id?: number; d: Sign }
  /** 바로 이어지지 못할 때 대신 전해 달라는 말들 */
  | { t: 'say'; id?: number; m: string[] }
  /** 방장: 이 손님을 내보낸다 */ | { t: 'cut'; id: number }
  /** 방장: 방을 닫는다 */ | { t: 'end' };
/** 만남 서버 → 화면 */
export type FromDesk =
  /** 방장: 방이 열렸다. ice는 바로 잇는 데 쓸 STUN 주소들 */
  | { t: 'open'; ice: string[] }
  /** 손님: 방장이 있다. 이제 길을 내도 된다. */
  | { t: 'here'; ice: string[] }
  /** 손님: 방장이 잠깐 끊겼다. 돌아오기를 기다린다. */
  | { t: 'wait' }
  | { t: 'come'; id: number } | { t: 'gone'; id: number }
  | { t: 'sign'; id?: number; d: Sign }
  | { t: 'say'; id?: number; m: string[] }
  | { t: 'bye'; why: string; /** 방장: 이미 쓰는 이름이라 다른 이름을 골라야 한다 */ taken?: boolean };

/** 살아 있는지 묻는 글과 답. 만남 서버가 잠든 채로 답하므로 한도를 쓰지 않는다. */
export const PING = 'ping', PONG = 'pong';
/** 대신 전하는 길에서 한 번에 묶어 보내는 말의 수. 만남 서버의 하루 한도를 아낀다. */
export const BUNDLE = 2;
