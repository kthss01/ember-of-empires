// 한 인터넷 주소에서 너무 많이 하는 것을 막는 곳. 주소는 여기서 세는 동안만 기억하고, 적어 두거나 기록에 남기지 않는다.

/** 물통. most번까지 한꺼번에 할 수 있고 seconds초에 걸쳐 다시 찬다. */
interface Rule { most: number; seconds: number }
export const RATES = {
  /** 새로 잇기. 끊긴 화면은 1.5초마다 다시 잇는다. */ come: { most: 60, seconds: 60 },
  /** 방 만들기. 새 판의 땅을 만드는 일이 서버에 가장 무겁다. */ room: { most: 6, seconds: 600 },
  /** 없는 방 이름을 대기. 방 이름을 하나씩 넣어 보는 것을 막는다. */ miss: { most: 10, seconds: 120 },
} satisfies Record<string, Rule>;
type Kind = keyof typeof RATES;
interface Guest { open: number; used: Record<Kind, number>; at: number }

/** 한 집을 하나로 센다. IPv6는 한 집이 앞 네 덩이를 통째로 받으므로 거기까지만 본다. */
export function homeOf(address: string): string {
  const a = address.trim().toLowerCase().replace(/^\[|\]$/g, '').replace(/%.*$/, ''), v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/.exec(a);
  if (v4) return v4[1];
  if (!a.includes(':')) return a;
  const [head, tail] = a.split('::'), front = head ? head.split(':') : [], back = tail ? tail.split(':') : [];
  const all = tail === undefined ? front : [...front, ...Array(Math.max(0, 8 - front.length - back.length)).fill('0'), ...back];
  return all.slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':');
}
/** 손님의 주소. 중계 서버를 거치면 그 서버가 맨 뒤에 덧붙인 것만 믿는다. 앞의 것은 손님이 지어낼 수 있다. */
export function addressOf(direct: string | undefined, header: string | string[] | undefined): string {
  const said = (Array.isArray(header) ? header.join(',') : header ?? '').split(',').at(-1)?.trim();
  return homeOf(said || direct || '?');
}

export class Gate {
  private readonly guests = new Map<string, Guest>();
  constructor(private readonly perAddress: number, /** 초 */ private readonly now: () => number) {}
  private guest(home: string): Guest {
    let g = this.guests.get(home); const now = this.now();
    if (!g) this.guests.set(home, g = { open: 0, used: { come: 0, room: 0, miss: 0 }, at: now });
    for (const k of Object.keys(RATES) as Kind[]) g.used[k] = Math.max(0, g.used[k] - ((now - g.at) * RATES[k].most) / RATES[k].seconds);
    g.at = now;
    return g;
  }
  /** 한 번 했다고 적고, 아직 한도 안이면 true */
  spend(home: string, kind: Kind): boolean { const g = this.guest(home); if (g.used[kind] + 1 > RATES[kind].most) return false; g.used[kind]++; return true; }
  /** 더 할 수 있는가. 적지는 않는다. */
  may(home: string, kind: Kind): boolean { return this.guest(home).used[kind] + 1 <= RATES[kind].most; }
  /** 자리를 하나 차지한다. 이미 많으면 false이고, 그때는 leave를 부르지 않는다. */
  enter(home: string): boolean { const g = this.guest(home); if (g.open >= this.perAddress) return false; g.open++; return true; }
  leave(home: string): void { const g = this.guests.get(home); if (g) g.open--; }
  /** 다 나가고 한도도 다시 찬 주소는 잊는다. */
  sweep(): void { for (const home of [...this.guests.keys()]) { const g = this.guest(home); if (g.open <= 0 && Object.values(g.used).every(n => n === 0)) this.guests.delete(home); } }
  get size(): number { return this.guests.size; }
}
