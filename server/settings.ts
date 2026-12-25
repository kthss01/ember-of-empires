// 서버의 설정. 환경 변수로만 받는다. 아무것도 적지 않으면 이 컴퓨터 안에서만 열린다.

export interface Settings {
  host: string; port: number;
  /** 들일 웹 주소. 비어 있으면 이 컴퓨터에서 연 화면만 들인다. */
  pages: string[];
  /** 방과 사람의 한도, 한 인터넷 주소에서 함께 이을 수 있는 수 */
  rooms: number; people: number; perAddress: number;
  /** 앞에 선 중계 서버(Caddy 등)가 손님의 주소를 적어 주는 머리말. 없으면 이어진 주소를 그대로 믿는다. */
  addressHeader: string | null;
  /** 꺼질 때 하던 판을 적어 둘 폴더. 없으면 판을 이어 갈 수 없다. */
  saveDir: string | null;
  /** 판을 적어 둘 수 없을 때, 알리고 나서 끄기까지 기다리는 초 */
  stopSeconds: number;
}
type Env = Record<string, string | undefined>;

const LOOPBACK = ['127.0.0.1', 'localhost', '::1'];
/** 웹 주소 하나. 뒤에 붙은 길은 떼고 'https://이름'만 남긴다. https가 아니면 이 컴퓨터의 것만 받는다. */
function page(text: string): string | null {
  let u: URL;
  try { u = new URL(text); } catch { return null; }
  if (u.username || u.password || !u.hostname || u.hostname.includes('*')) return null;
  return u.protocol === 'https:' || (u.protocol === 'http:' && LOOPBACK.includes(u.hostname)) ? u.origin : null;
}
/** 설정을 읽는다. 잘못 적은 것이 있으면 까닭들을 돌려주고, 서버는 켜지지 않는다. */
export function readSettings(env: Env): Settings | string[] {
  const wrong: string[] = [], text = (k: string) => env[k]?.trim() || null;
  const whole = (k: string, usual: number, least: number, most: number): number => {
    const t = text(k); if (t === null) return usual;
    const n = Number(t); if (/^\d+$/.test(t) && n >= least && n <= most) return n;
    wrong.push(`${k}에는 ${least}~${most} 사이의 수를 적어 주세요`); return usual;
  };
  const host = text('HOST') ?? '127.0.0.1', pages: string[] = [];
  for (const t of (text('ALLOW_ORIGINS') ?? '').split(',').map(x => x.trim()).filter(Boolean)) { const p = page(t); if (p) pages.push(p); else wrong.push(`ALLOW_ORIGINS의 '${t}'는 쓸 수 없습니다. https://이름 모양으로 적어 주세요`); }
  if (!LOOPBACK.includes(host) && !pages.length && !wrong.length) wrong.push('바깥에 열려면 ALLOW_ORIGINS에 게임 화면의 주소를 적어 주세요 (예: https://example.github.io)');
  const header = text('CLIENT_IP_HEADER')?.toLowerCase() ?? null;
  if (header && !/^[a-z0-9-]+$/.test(header)) wrong.push('CLIENT_IP_HEADER에는 머리말의 이름만 적어 주세요 (예: x-forwarded-for)');
  const rooms = whole('MAX_ROOMS', 20, 1, 500);
  const s: Settings = { host, port: whole('PORT', 5190, 0, 65535), pages, rooms, people: whole('MAX_PEOPLE', rooms * 5, 1, 5000), perAddress: whole('MAX_PER_ADDRESS', 8, 1, 1000), addressHeader: header, saveDir: text('SAVE_DIR'), stopSeconds: whole('STOP_SECONDS', 10, 0, 280) };
  return wrong.length ? wrong : s;
}

const HERE = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
/** 이 웹 주소에서 연 화면을 들일까. 다른 누리집이 몰래 붙는 것을 막는다. */
export const welcomes = (s: Pick<Settings, 'pages'>, origin: string | undefined): boolean => (s.pages.length ? s.pages.includes(origin ?? '') : HERE.test(origin ?? ''));
