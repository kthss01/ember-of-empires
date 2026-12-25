/**
 * 빌드할 때 넣은 서버 주소(VITE_PLAY_URL)를 읽는다. 없거나 잘못 적었으면 null이고, 화면은 안내만 보여 준다.
 * 'play.example.com'처럼 이름만 적어도 된다. https 화면은 암호화하지 않은 길(ws)을 열 수 없으므로 그때는 받지 않는다.
 */
export function playAddress(raw: string | undefined, protocol: string, /** 길을 적지 않았을 때 붙이는 것 */ path = '/play'): string | null {
  const text = raw?.trim();
  if (!text) return null;
  let u: URL;
  try { u = new URL(/^[a-z]+:\/\//i.test(text) ? text.replace(/^http/i, 'ws') : `wss://${text}`); } catch { return null; }
  if (u.username || u.password || !(u.protocol === 'wss:' || (u.protocol === 'ws:' && protocol === 'http:'))) return null;
  return `${u.protocol}//${u.host}${u.pathname === '/' ? path : u.pathname.replace(/\/$/, '')}`;
}
