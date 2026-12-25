import type { Bank } from './bank';
import { blown, hz, isDrum, slotOf, type Inst } from './instruments';
import { Composer, cue, type Bar, type Cue, type Note, type Scene } from './score';
import { STYLES, type Tribe } from './styles';

/** 이만큼 앞까지 미리 걸어 둔다 (초). 화면이 잠깐 멈춰도 음악은 끊기지 않는다. */
const AHEAD = 0.4;
/** 바로 다음 박에서 갈아타야 하는 상황. 나머지는 마디가 끝나기를 기다린다. */
const URGENT = new Set(['fight', 'siege', 'warning', 'win', 'lose']);
/** 악기마다 앉는 자리 (왼쪽 -1, 오른쪽 1) */
const SEAT: Partial<Record<Inst, number>> = { lyre: -0.35, harp: 0.3, silk: -0.2, reeds: 0.25, flute: 0.2, clay: 0.25, horn: -0.3, shell: -0.3, trumpet: 0.35, bell: 0.45, chime: -0.45, slit: -0.25, skin: 0.2, rim: -0.35, rattle: 0.5, sistrum: 0.5, clap: -0.3, wood: 0.35, frame: 0.1, spark: -0.4, piston: 0.3, anvil: -0.35, tick: 0.4 };

/** 작곡기가 지은 음표를 구운 악기 소리로 연주한다. */
export class Band {
  private composer: Composer;
  private scene: Scene = { mode: 'title', heat: 0, era: 0 };
  private bar: Bar | null = null;
  private start = 0;
  private sent = 0;
  private i = 0;
  private seats = new Map<string, StereoPannerNode>();
  private long: { g: GainNode; end: number }[] = [];
  private switched = false;
  part = '';
  constructor(private ctx: BaseAudioContext, private bank: Bank, private out: AudioNode, private cues: AudioNode, private tribe: Tribe, private seed = (Math.random() * 1e9) | 0) { this.composer = new Composer(STYLES[tribe], seed); }

  use(tribe: Tribe): void { if (tribe === this.tribe) return; this.tribe = tribe; this.composer = new Composer(STYLES[tribe], ++this.seed); this.switched = true; }
  set(scene: Scene): void { if (scene.mode !== this.scene.mode && URGENT.has(scene.mode)) this.switched = true; this.scene = scene; }

  tick(): void {
    const now = this.ctx.currentTime, until = now + AHEAD;
    if (this.start + (this.bar?.seconds ?? 0) < now - 0.05) { this.bar = null; this.start = now + 0.06; } // 오래 멈췄다 돌아오면 밀린 음을 한꺼번에 내지 않는다.
    if (this.switched) {
      this.switched = false;
      const from = Math.max(this.sent, now + 0.08);
      if (this.bar) { this.start += Math.max(0, Math.ceil((from - this.start) / this.bar.beat - 1e-6)) * this.bar.beat; this.bar = null; }
      for (const v of this.long) if (v.end > this.start + 0.4) { v.g.gain.cancelScheduledValues(this.start); v.g.gain.setTargetAtTime(0, this.start, 0.35); } // 끌던 음은 스르르 물러난다.
      this.long = [];
    }
    for (;;) {
      if (!this.bar) { if (this.start > until) break; this.bar = this.composer.bar(this.scene); this.part = this.bar.part; this.i = 0; }
      const { notes, seconds } = this.bar;
      while (this.i < notes.length && this.start + notes[this.i].at <= until) this.note(notes[this.i], this.start + notes[this.i++].at, this.out);
      if (this.i < notes.length || this.start + seconds > until) break;
      this.start += seconds; this.bar = null;
    }
    this.sent = until;
    if (this.long.length > 12) this.long = this.long.filter(v => v.end > now);
  }
  /** 짧은 신호 가락. 끝나는 때까지의 초를 돌려준다. */
  cue(name: Cue, gain = 1, wait = 0, era = this.scene.era): number {
    const at = this.ctx.currentTime + 0.02 + wait, notes = cue(STYLES[this.tribe], name, era);
    let end = 0;
    for (const n of notes) { this.note({ ...n, gain: n.gain * gain }, at + n.at, this.cues); end = Math.max(end, n.at + Math.min(n.len, 2)); }
    return end;
  }
  private seat(inst: Inst, out: AudioNode): AudioNode {
    const key = inst + (out === this.cues ? '!' : '');
    let s = this.seats.get(key);
    if (!s) { s = this.ctx.createStereoPanner(); s.pan.value = SEAT[inst] ?? 0; s.connect(out); this.seats.set(key, s); }
    return s;
  }
  private note(n: Note, at: number, out: AudioNode): void {
    const ctx = this.ctx, src = ctx.createBufferSource(), g = ctx.createGain(), t = Math.max(at, ctx.currentTime);
    let dur: number;
    if (isDrum(n.inst)) {
      const b = this.bank.some(`d|${n.inst}`);
      if (!b) return;
      src.buffer = b; src.playbackRate.value = STYLES[this.tribe].drums * (0.985 + Math.random() * 0.03); dur = b.duration;
      g.gain.setValueAtTime(n.gain, t); src.start(t);
    } else {
      const found = this.bank.near(n.inst, slotOf(n.inst, n.midi));
      if (!found) return;
      const rate = hz(n.midi) / hz(found[1]), whole = found[0].duration / rate, end = blown(n.inst) ? Math.min(n.len, whole) : Math.min(whole, Math.max(n.len * 1.6, 0.7)), fade = n.inst === 'hum' ? 0.8 : n.inst === 'bellows' || n.inst === 'glass' ? 0.4 : blown(n.inst) ? 0.05 : 0.14;
      src.buffer = found[0]; src.playbackRate.value = rate; dur = end;
      g.gain.setValueAtTime(n.gain, t);
      if (end < whole - 0.02) { g.gain.setTargetAtTime(0, t + Math.max(0.04, end - fade * 1.5), fade); src.start(t); src.stop(t + end + fade * 5); } else src.start(t);
      if (end > 1.2 && out === this.out) this.long.push({ g, end: t + dur });
    }
    src.connect(g).connect(this.seat(n.inst, out));
    src.onended = () => g.disconnect();
  }
}
