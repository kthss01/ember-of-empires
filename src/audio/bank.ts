import { bake, commonJobs, tribeJobs } from './bake';
import { RATE, type Wave } from './dsp';
import type { Tribe } from './styles';

interface Done { items: { id: string; waves: Wave[] }[]; left: number }

/** 구운 소리를 모아 두는 곳. 아직 굽지 않은 소리는 없음을 돌려주고, 부르는 쪽은 조용히 건너뛴다. */
export class Bank {
  private kept = new Map<string, AudioBuffer>();
  private takes = new Map<string, AudioBuffer[]>();
  /** 지금 쓰는 악기의 이름표. 문명을 바꾼 뒤 늦게 도착한 앞 문명의 음은 받지 않는다. */
  private keep = new Set<string>();
  private asked = false;
  // 악기와 나머지를 따로 구워, 문명을 고른 뒤 악기를 기다리느라 효과음이 늦지 않게 한다.
  private ovens = { notes: new Oven((id, w) => this.add(id, w)), rest: new Oven((id, w) => this.add(id, w)) };
  get left(): number { return this.asked ? this.ovens.notes.left + this.ovens.rest.left : Infinity; }

  /** 이 문명의 악기를 굽게 한다. 처음 부를 때는 모두 함께 쓰는 소리도 굽는다. */
  want(tribe: Tribe): void {
    const jobs = tribeJobs(tribe);
    this.keep = new Set(jobs);
    for (const id of this.kept.keys()) if (/^[nd]/.test(id) && !this.keep.has(id)) { this.kept.delete(id); this.takes.delete(id.slice(0, id.lastIndexOf('|'))); }
    this.ovens.notes.bake(jobs.filter(id => !this.kept.has(id)));
    if (!this.asked) { this.asked = true; this.ovens.rest.bake(commonJobs()); }
  }
  add(id: string, waves: Wave[]): void {
    if (this.kept.has(id) || (/^[nd]/.test(id) && !this.keep.has(id))) return;
    const b = new AudioBuffer({ length: waves[0].length, sampleRate: RATE, numberOfChannels: waves.length });
    waves.forEach((w, i) => b.copyToChannel(w as Float32Array<ArrayBuffer>, i));
    this.kept.set(id, b);
    const cut = id.lastIndexOf('|'), key = id.slice(0, cut), list = this.takes.get(key) ?? [];
    if (id[0] !== 'n' && id[0] !== 'b') { list.push(b); this.takes.set(key, list); }
  }
  get(id: string): AudioBuffer | undefined { return this.kept.get(id); }
  /** 여러 벌 가운데 바로 앞과 다른 하나 */
  private last = new Map<string, AudioBuffer>();
  some(key: string): AudioBuffer | undefined {
    const list = this.takes.get(key);
    if (!list) return undefined;
    let b = list[Math.floor(Math.random() * list.length)];
    if (list.length > 1 && b === this.last.get(key)) b = list[(list.indexOf(b) + 1) % list.length];
    this.last.set(key, b);
    return b;
  }
  /** 가장 가까운 음. 꼭 맞는 음을 아직 굽지 않았으면 옆의 음을 늘려 쓴다. */
  near(inst: string, midi: number): [AudioBuffer, number] | undefined {
    for (const d of [0, -4, 4, -8, 8]) { const b = this.kept.get(`n|${inst}|${midi + d}`); if (b) return [b, midi + d]; }
    return undefined;
  }
  get count(): number { return this.kept.size; }
}

/** 배경 작업자 하나. 새 일을 받으면 남은 일은 버린다. */
class Oven {
  private worker: Worker | null = null;
  private queue: string[] = [];
  private slow = false;
  left = 0;
  constructor(private out: (id: string, waves: Wave[]) => void) {}
  bake(jobs: string[]): void {
    this.queue = jobs; this.left = jobs.length;
    if (!this.worker && !this.slow) {
      try {
        this.worker = new Worker(new URL('./bake.worker.ts', import.meta.url), { type: 'module' });
        this.worker.onmessage = (e: MessageEvent<Done>) => { for (const i of e.data.items) this.out(i.id, i.waves); this.left = e.data.left; };
        this.worker.onerror = () => { this.worker?.terminate(); this.worker = null; this.slowly(); };
      } catch { this.worker = null; }
    }
    if (this.worker) this.worker.postMessage(jobs); else if (!this.slow) this.slowly();
  }
  /** 배경 작업자를 못 쓰는 곳에서는 여기서 하나씩 쉬어 가며 굽는다. */
  private slowly(): void {
    this.slow = true;
    const next = (): void => { const id = this.queue.shift(); if (id) this.out(id, bake(id)); this.left = this.queue.length; setTimeout(next, id ? 30 : 400); };
    setTimeout(next, 0);
  }
}
