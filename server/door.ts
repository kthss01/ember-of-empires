// 누구를 들일지 정하는 곳. 소켓을 모르므로 시험하기 쉽다.

/** 공유기 안에서만 쓰는 주소인가 (인터넷에서는 닿지 않는 번호) */
export const isHome = (ip?: string): boolean => { const m = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip ?? ''); if (!m) return false; const [a, b] = [Number(m[1]), Number(m[2])]; return a === 10 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168); };
const isSelf = (ip?: string): boolean => ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
const SELF = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/, HOME = /^http:\/\/([\d.]+)(:\d+)?$/;

/** 이 사람을 들일까. lan을 켜지 않으면 이 컴퓨터에서 연 화면만, 켜면 같은 공유기 안에서 이 컴퓨터가 내준 화면도 들인다. 다른 누리집이 몰래 붙는 것은 늘 막는다. */
export function welcome({ origin, host, from }: { origin?: string; host?: string; from?: string }, lan: boolean): boolean {
  if (isSelf(from) && SELF.test(origin ?? '')) return true;
  if (!lan || !(isSelf(from) || isHome(from))) return false;
  const page = HOME.exec(origin ?? '')?.[1];
  return !!page && isHome(page) && page === (host ?? '').split(':')[0];
}
/** 화면 파일을 내주어도 되는 사람인가 */
export const mayRead = (from: string | undefined, lan: boolean): boolean => isSelf(from) || (lan && isHome(from));
