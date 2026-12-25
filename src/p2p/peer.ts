import { cut, Joiner } from './pieces';
import type { Sign } from './words';

/** 이보다 많이 쌓였다가 줄면 알린다. */
const LOW = 16 * 1024;
/** 두 브라우저 사이의 바로 이어진 길 하나. 먼저 거는 쪽(손님)이 길을 만들고, 방장은 받는다. */
export class Peer {
  private readonly pc: RTCPeerConnection;
  private channel: RTCDataChannel | null = null;
  private readonly joiner: Joiner;
  /** 상대의 첫 쪽지보다 먼저 온 주소들 */
  private early: RTCIceCandidateInit[] = [];
  private over = false;
  open = false;
  constructor(ice: string[], caller: boolean, private readonly on: { sign(d: Sign): void; open(): void; hear(text: string): void; /** 이어지지 못했거나 끊겼다 */ lost(): void; low?(): void }, most?: number) {
    this.joiner = new Joiner(most);
    const pc = this.pc = new RTCPeerConnection({ iceServers: ice.length ? [{ urls: ice }] : [] });
    pc.onicecandidate = e => { if (e.candidate?.candidate) on.sign({ ice: { candidate: e.candidate.candidate, sdpMid: e.candidate.sdpMid, sdpMLineIndex: e.candidate.sdpMLineIndex } }); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.fail(); };
    if (caller) { this.use(pc.createDataChannel('play')); void this.say(() => pc.createOffer()); } else pc.ondatachannel = e => { if (!this.channel) this.use(e.channel); };
  }
  private async say(make: () => Promise<RTCSessionDescriptionInit>): Promise<void> {
    try { const d = await make(); await this.pc.setLocalDescription(d); this.on.sign({ sdp: { type: d.type as 'offer' | 'answer', sdp: d.sdp! } }); } catch { this.fail(); }
  }
  private use(c: RTCDataChannel): void {
    this.channel = c; c.bufferedAmountLowThreshold = LOW;
    c.onopen = () => { this.open = true; this.on.open(); };
    c.onclose = () => this.fail();
    c.onbufferedamountlow = () => this.on.low?.();
    c.onmessage = e => {
      const text = typeof e.data === 'string' ? this.joiner.push(e.data) : false;
      if (text === false) { this.close(); this.on.lost(); } else if (text !== null) this.on.hear(text);
    };
  }
  /** 상대의 쪽지를 받는다. */
  async take(d: Sign): Promise<void> {
    try {
      if (d.sdp) {
        await this.pc.setRemoteDescription(d.sdp);
        for (const c of this.early.splice(0)) await this.pc.addIceCandidate(c).catch(() => {});
        if (d.sdp.type === 'offer') await this.say(() => this.pc.createAnswer());
      } else if (d.ice) { if (this.pc.remoteDescription) await this.pc.addIceCandidate(d.ice).catch(() => {}); else this.early.push(d.ice); }
    } catch { this.fail(); }
  }
  get backlog(): number { return this.channel?.bufferedAmount ?? 0; }
  send(text: string): void { if (this.open && this.channel?.readyState === 'open') try { for (const p of cut(text)) this.channel.send(p); } catch { this.fail(); } }
  private fail(): void { if (this.over) return; this.close(); this.on.lost(); }
  /** 더는 아무것도 알리지 않고 닫는다. 마지막 말이 나갈 틈을 준다. */
  close(): void {
    if (this.over) return;
    this.over = true; this.open = false;
    const { pc, channel } = this;
    if (channel) channel.onmessage = channel.onclose = channel.onopen = null;
    pc.onconnectionstatechange = pc.onicecandidate = null;
    setTimeout(() => { channel?.close(); pc.close(); }, 300);
  }
}
