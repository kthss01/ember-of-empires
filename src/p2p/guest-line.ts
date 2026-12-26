import type { ToClient, ToServer } from '../net/protocol';
import { DeskLine } from './desk-line';
import { Peer } from './peer';
import { BUNDLE, type FromDesk } from './words';

/** 바로 이어지기를 기다리는 동안(ms). 넘으면 만남 서버가 대신 전하고, 그사이 이어지면 바로 가는 길로 옮긴다. */
const DIRECT = 5000;
/** 물음을 이만큼 잇달아 보내도록 답이 없으면 끊긴 것으로 본다. 물음은 2초마다 간다. */
const SILENT = 4;
export type How = 'direct' | 'relay';
/** 손님의 길. 만남 서버에서 방장을 찾아 바로 잇고, 안 되면 만남 서버를 거친다. */
export class GuestLine {
  how: How | null = null;
  private readonly desk: DeskLine;
  private peer: Peer | null = null;
  private timer = 0; private asked = 0; private over = false;
  /** 만남 서버가 방을 찾아 주었다 */ private found = false; /** 바로 가는 길로 방장의 말을 들었다 */ private sure = false;
  private bundle: string[] = [];
  constructor(base: string, code: string, private readonly on: { /** 길이 열렸다. 다른 길로 옮겨 가면 한 번 더 부르고, 그때는 자리 열쇠로 다시 들어가야 한다. */ open(): void; say(m: ToClient): void; /** 끊겼다. found면 방은 찾았는데 방장과 이어지지 못했거나 끊긴 것이고, 아니면 만남 서버에 닿지 못한 것이다. */ lost(found: boolean): void; /** 방장이 돌아오기를 기다린다 */ wait(): void }, /** 시험용으로 바로 잇지 않는다. */ private readonly far = false) {
    this.desk = new DeskLine(base, code, { t: 'join' }, { hear: m => this.hear(m), lost: () => { if (this.how !== 'direct') this.cut(); } });
  }
  private hear(m: FromDesk): void {
    switch (m.t) {
      case 'here': this.found = true; return this.call(m.ice);
      // 이미 말을 나누던 중이면 그 길은 끝났다. 처음부터 다시 잇는다.
      case 'wait': this.found = true; if (this.how === 'direct') return; if (this.peer || this.how) this.cut(); else this.on.wait(); return;
      case 'sign': void this.peer?.take(m.d); return;
      case 'say': if (this.how === 'relay') for (const text of m.m) this.got(text); return;
      case 'bye': this.on.say({ t: 'bye', why: m.why }); this.close(); return;
    }
  }
  private call(ice: string[]): void {
    if (this.peer || this.how) return;
    if (this.far || typeof RTCPeerConnection === 'undefined') return this.relay();
    this.peer = new Peer(ice, true, {
      sign: d => this.desk.send({ t: 'sign', d }),
      open: () => { clearTimeout(this.timer); this.how = 'direct'; this.on.open(); },
      // 이쪽 길이 열렸다고 방장 쪽도 열린 것은 아니다. 방장은 만남 서버에서 나간 손님을 떠난 것으로 보므로, 방장의 답을 이 길로 들은 뒤에 나간다.
      hear: text => { if (!this.sure) { this.sure = true; this.desk.close(); } this.got(text); },
      lost: () => { if (this.how === 'direct') this.cut(); else { this.peer = null; this.relay(); } },
    });
    // 갓 켠 브라우저는 첫 길을 만드는 데 몇 초 멈추기도 하므로, 만든 뒤부터 센다.
    this.timer = window.setTimeout(() => this.relay(), DIRECT);
  }
  private relay(): void { if (this.how || this.over) return; clearTimeout(this.timer); this.how = 'relay'; this.on.open(); }
  private got(text: string): void { this.asked = 0; if (!this.over) this.on.say(JSON.parse(text) as ToClient); }
  private cut(): void { if (this.over) return; this.close(); this.on.lost(this.found); }
  send(m: ToServer): void {
    if (this.over || !this.how) return;
    if (m.t === 'ping' && ++this.asked > SILENT) return this.cut();
    const text = JSON.stringify(m);
    if (this.how === 'direct') { this.peer!.send(text); return; }
    this.bundle.push(text);
    if (m.t !== 'f' || this.bundle.length >= BUNDLE) this.desk.send({ t: 'say', m: this.bundle.splice(0) });
  }
  close(): void { this.over = true; clearTimeout(this.timer); this.peer?.close(); this.desk.close(); }
}
