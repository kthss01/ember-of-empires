import { seeded, type Rnd } from './dsp';
import { isDrum, reach, slotOf, type Drum, type Inst, type Pitched } from './instruments';
import { pitch, type Beat, type Style, type Tone, type Tune } from './styles';

// 상황을 듣고 한 마디씩 음악을 지어낸다. 소리를 내지는 않고 음표만 만든다.
// 곡을 통째로 되풀이하지 않는다. 주제 가락을 악기, 꾸밈, 자리, 쉼을 바꿔 가며 펼친다.

/** doom은 상대가 승리를 눈앞에 뒀을 때 */
export type Mode = 'title' | 'calm' | 'night' | 'warning' | 'fight' | 'siege' | 'final' | 'doom' | 'win' | 'lose';
export interface Scene { mode: Mode; /** 싸움의 열기 0~1 */ heat: number; /** 0부터. 시대가 더 늘어도 그대로 두터워진다. */ era: number }
/** at과 len은 초. 북은 midi가 0이다. */
export interface Note { inst: Inst; midi: number; at: number; len: number; gain: number }
export interface Bar { notes: Note[]; seconds: number; /** 한 박의 초. 급히 바뀔 때 이 자리에서 끊는다. */ beat: number; part: string }

interface Part {
  name: string; mode: Mode; bars: number; pace: number;
  tune?: Tune; lead?: Pitched; leadUp?: number; leadGain?: number; /** 가락의 끝을 따라 하는 악기 */ echo?: Pitched;
  figure?: string; pluck?: Pitched; pluckGain?: number; road: readonly number[];
  beats?: readonly Beat[]; beatGain?: number; layers?: number; fill?: boolean;
  riff?: string; riffGain?: number; hum?: number; low?: number; call?: Tune; callGain?: number; pulse?: boolean; close?: boolean;
}
const LOUD: Record<string, number> = { x: 1, o: 0.6, '-': 0.32 };
/** 북마다 다른 크기. 가락을 덮지 않게 맞춘다. */
const DRUM: Record<Drum, number> = { great: 0.75, skin: 0.5, frame: 0.42, rim: 0.3, rattle: 0.5, sistrum: 0.5, clap: 0.34, wood: 0.3, cymbal: 0.45, piston: 0.42, anvil: 0.32, kick: 0.6, tick: 0.5 };
/** 열기가 이만큼은 돼야 들어오는 북 */
const ENTER: Record<Drum, number> = { great: 0, frame: 0.3, rattle: 0.4, wood: 0.4, sistrum: 0.5, skin: 0.5, rim: 0.65, clap: 0.65, cymbal: 0.7, piston: 0.3, anvil: 0.5, kick: 0.3, tick: 0.4 };

export class Composer {
  private r: Rnd;
  private part: Part | null = null;
  private i = 0;
  private bars = 0;
  /** 쉬고 나서 이어 연주한 묶음의 수 */
  private run = 0;
  private recent: string[] = [];
  /** 조를 옮긴 반음 수. 긴 판에서 귀가 쉬게 가끔 바꾼다. */
  shift = 0;
  private asked: Mode | null = null;
  constructor(readonly style: Style, seed: number) { this.r = seeded(seed); }

  private any<T>(list: readonly T[]): T { return list[Math.floor(this.r() * list.length)]; }
  private chance(p: number): boolean { return this.r() < p; }

  /** 다음 한 마디 */
  bar(scene: Scene): Bar {
    if (this.asked !== scene.mode) { this.asked = scene.mode; this.part = null; this.run = 0; if (scene.mode !== 'night' && scene.mode !== 'calm') this.shift = 0; }
    if (!this.part || this.i >= this.part.bars) { this.part = this.plan(scene); this.i = 0; this.recent = [this.part.name, ...this.recent].slice(0, 3); }
    const out = this.write(this.part, this.i, scene);
    this.i++; this.bars++;
    return out;
  }

  // ---------- 무엇을 연주할지 ----------

  private plan(scene: Scene): Part {
    switch (scene.mode) {
      case 'fight': return this.dress(this.war(scene, false), scene.era);
      case 'siege': return scene.heat >= 0.8 ? this.dress(this.war(scene, true), scene.era) : this.dress(this.march(scene), scene.era);
      case 'warning': return { name: '예고', mode: 'warning', bars: 4, pace: this.style.pace.siege * 1.1, road: [0, 0, 0, 0], hum: 0.5, pulse: true, callGain: 0.3, riff: this.style.riffs[0], riffGain: 0.2 + 0.1 * Math.min(4, this.run++) };
      case 'final': return this.dress(this.finale(true), scene.era);
      case 'doom': return this.dress(this.finale(false), scene.era);
      case 'win': return this.run++ ? this.calm(scene) : this.triumph();
      case 'lose': return this.run++ ? { name: '쉼', mode: 'lose', bars: 6, pace: this.style.pace.night, road: [0], hum: this.run % 2 ? 0.3 : 0 } : this.lament();
      default: return this.calm(scene);
    }
  }
  private calm(scene: Scene): Part {
    const s = this.style, night = scene.mode === 'night', title = scene.mode === 'title', era = title ? 1 : scene.era, pace = night ? s.pace.night : s.pace.calm, sec = pace * s.steps;
    const road = this.any(s.roads), base: Part = { name: '', mode: scene.mode, bars: 8, pace, road, hum: night ? 0.42 : 0.3, low: era ? 0.3 : 0.18,
      // 셋째 시대부터는 뿔이 바탕음을 길게 받쳐 소리가 두터워진다.
      ...(era >= 2 && !night && !title && { call: road.map((d, i) => (i % 2 ? [] : [[0, d, s.steps * 1.6] as const])), callGain: Math.min(0.24, 0.06 + era * 0.05) }) };
    // 음악이 늘 흐르면 금세 지겹다. 두세 묶음 뒤에는 자연 소리만 남기고 쉰다.
    if (this.run >= (night ? 1 : 2) && this.chance(this.run >= 3 ? 1 : 0.55)) {
      this.run = 0;
      if (this.chance(0.4)) this.shift = this.shift ? 0 : this.any([5, -2, 3]);
      return { ...base, name: '쉼', bars: Math.max(2, Math.round((night ? 14 + this.r() * 26 : title ? 4 : 9 + this.r() * 22) / sec)), hum: 0, low: 0, call: undefined };
    }
    this.run++;
    const theme = Math.floor(this.r() * s.themes.length), lead = era || !this.chance(0.3) ? this.any(s.lead) : s.lead[0], other = this.any(s.second.filter(x => x !== lead).concat(s.lead.filter(x => x !== lead)));
    const kinds: Record<string, () => Part> = {
      주제: () => ({ ...base, tune: this.vary(s.themes[theme], 0.12 + this.bars / 900), lead, leadGain: 0.46, figure: this.any(s.figures), pluck: this.any(s.pluck), pluckGain: 0.2, beats: era ? [this.any(s.soft)] : undefined, beatGain: Math.min(0.6, 0.3 + era * 0.08), echo: era >= 2 && this.chance(0.5) ? other : undefined }),
      홀로: () => ({ ...base, tune: this.vary(s.themes[theme], 0.4), lead: other === 'horn' ? lead : other, leadGain: 0.44, low: 0, hum: 0.36 }),
      토막: () => { const half = this.chance(0.5) ? 0 : 4; return { ...base, bars: 4, tune: this.vary(s.themes[theme].slice(half, half + 4), 0.3), lead, leadGain: 0.42, echo: other, figure: this.chance(0.5) ? this.any(s.figures) : undefined, pluck: s.pluck[0], pluckGain: 0.16 }; },
      펼침: () => ({ ...base, tune: this.develop(), lead, leadGain: 0.44, figure: this.any(s.figures), pluck: this.any(s.pluck), pluckGain: 0.2, beats: era ? [this.any(s.soft)] : undefined, beatGain: 0.28 }),
      바탕: () => ({ ...base, bars: 4, figure: this.any(s.figures), pluck: this.any(s.pluck), pluckGain: 0.28, hum: 0.42 }),
      장단: () => ({ ...base, bars: 6, figure: this.any(s.figures), pluck: this.any(s.pluck), pluckGain: 0.28, beats: [this.any(s.soft), this.any(s.soft)], beatGain: 0.46, low: 0.4, tune: this.answers(theme), lead: other, leadGain: 0.36 }),
    };
    const list = (night ? ['홀로', '토막', '바탕', '펼침'] : title ? ['주제', '홀로', '토막'] : era ? ['주제', '펼침', '장단', '토막', '홀로', '바탕'] : ['주제', '홀로', '토막', '바탕', '펼침']).filter(k => !this.recent.slice(0, 2).includes(k));
    const name = this.any(list), p = kinds[name]();
    if (night) { p.leadGain = (p.leadGain ?? 0) * 0.8; p.beats = undefined; if (p.pluckGain) p.pluckGain *= 0.8; }
    return { ...p, name };
  }
  /** 싸움 음악도 시대를 따른다: 첫 시대는 북과 낮은 줄뿐이고, 둘째부터 뜯는 줄이, 셋째부터 뿔의 받침과 바탕이 붙는다. */
  private dress(p: Part, era: number): Part {
    if (p.name === '북') return p;
    if (era <= 0) return { ...p, figure: undefined, call: p.mode === 'fight' ? undefined : p.call, hum: 0, riffGain: (p.riffGain ?? 0) * 0.9 };
    if (era === 1) return p;
    const s = this.style;
    return { ...p, figure: p.figure ?? s.figures[p.bars % s.figures.length], pluck: p.pluck ?? s.pluck[0], pluckGain: p.pluckGain ?? 0.18, hum: Math.max(p.hum ?? 0, 0.28),
      ...(!p.call && { call: p.road.map((d, i) => (i % 2 ? [] : [[0, d, s.steps * 1.7], [0, d + s.fifth, s.steps * 1.7]] as Tone[])), callGain: 0.22 }) };
  }
  private war(scene: Scene, siege: boolean): Part {
    const s = this.style, n = this.run++, bare = n % 5 === 4;
    const tune = this.vary(this.chance(0.7) ? this.any(s.themes) : this.develop(), 0.1), at = this.chance(0.5) ? 0 : 4;
    return {
      name: bare ? '북' : siege ? '공방 난전' : '싸움', mode: scene.mode, bars: bare ? 2 : 4, pace: s.pace.fight * (siege ? 1.03 : 1), road: this.any(s.roads), fill: true,
      beats: [this.any(s.war), this.any(s.war)], beatGain: 0.95, riff: bare ? undefined : this.any(s.riffs), riffGain: 0.55,
      figure: !bare && (n % 2 || scene.era >= 3) ? this.any(s.figures) : undefined, pluck: this.any(s.pluck), pluckGain: 0.2,
      // 셋에 한 번은 가락 없이 북과 낮은 줄만 달린다.
      ...(!bare && n % 3 !== 1 && { tune: tune.slice(at, at + 4), lead: this.any(s.lead), leadGain: 0.42 }),
      ...(siege && n % 4 === 0 && { call: this.cry(), callGain: 0.4 }),
    };
  }
  /** 공방전에서 맞붙기 전: 무겁게 걷는 북과 뿔이 길게 부는 주제 */
  private march(scene: Scene): Part {
    const s = this.style, n = this.run++, theme = stretch(s.themes[n % 2 ? 1 : 0], s.steps), at = (n % 4) * 4;
    return { name: '행진', mode: scene.mode, bars: 4, pace: s.pace.siege, road: this.any(s.roads), beats: [this.any(s.siege), this.any(s.siege)], beatGain: 0.8, layers: 0.7, riff: this.any(s.riffs), riffGain: 0.42, hum: 0.25, ...(n % 3 !== 2 && { call: theme.slice(at, at + 4), callGain: 0.42 }), fill: n % 2 === 1 };
  }
  private finale(mine: boolean): Part {
    const s = this.style, n = this.run++;
    if (mine) this.shift = [0, 0, 2, 2, 4, 4][Math.min(5, n % 6)];
    const base: Part = { name: mine ? '마지막' : '막아라', mode: mine ? 'final' : 'doom', bars: 4, pace: s.pace.final * (mine ? 1 : 1.1), road: s.roads[n % s.roads.length], beats: [this.any(s.siege), this.any(s.war)], beatGain: 0.85, layers: 1, riff: this.any(s.riffs), riffGain: 0.5, fill: n % 2 === 1 };
    const at = (n % 2) * 4;
    return mine ? { ...base, tune: s.themes[Math.floor(n / 2) % 2].slice(at, at + 4), lead: this.any(s.lead), leadGain: 0.44, call: n % 4 === 0 ? this.cry() : undefined, callGain: 0.34, figure: this.any(s.figures), pluck: s.pluck[0], pluckGain: 0.2 }
      : { ...base, hum: 0.35, call: stretch(s.themes[0], s.steps).slice((n % 4) * 4, (n % 4) * 4 + 4), callGain: 0.36 };
  }
  private triumph(): Part {
    const s = this.style;
    return { name: '승리', mode: 'win', bars: 8, pace: s.pace.siege * 0.95, road: [0, 0, 3, 0], tune: s.themes[0], lead: s.lead[0], leadGain: 0.46, call: s.themes[0].map((b, i) => (i % 2 ? [] : b.filter(t => t[2] > 1))), callGain: 0.36, figure: s.figures[0], pluck: s.pluck[0], pluckGain: 0.28, beats: [s.siege[0], s.siege[1]], beatGain: 0.8, hum: 0.3, low: 0.4, close: true };
  }
  private lament(): Part {
    const s = this.style;
    return { name: '패배', mode: 'lose', bars: 4, pace: s.pace.night * 1.12, road: [3, 0, 3, 0], tune: s.themes[0].slice(4), lead: s.lead[0], leadGain: 0.42, leadUp: -12, hum: 0.45, low: 0.4, beats: [{ great: 'x'.padEnd(s.steps, '.') }], beatGain: 0.4 };
  }

  // ---------- 가락을 바꾸는 법 ----------

  /** 꾸밈음을 넣거나, 짧은 음을 덜거나, 한 마디를 한 칸 옮긴다. 묶음의 마지막 마디는 그대로 둔다. */
  private vary(t: Tune, amount: number): Tune {
    const p = Math.min(0.55, amount);
    return t.map((bar, i) => {
      if (i === t.length - 1) return bar;
      const move = this.chance(p * 0.5) ? this.any([-1, 1]) : 0, out: Tone[] = [];
      for (const [at, d, len] of bar) {
        const last = out[out.length - 1];
        if (len === 1 && last && this.chance(p * 0.6)) { out[out.length - 1] = [last[0], last[1], last[2] + 1]; continue; }
        if (len >= 3 && this.chance(p)) { const k = len >= 6 ? 2 : 1, n = this.any([-1, 1]); out.push([at, d + move, len - k], [at + len - k, d + move + n, k]); } else out.push([at, d + move, len]);
      }
      return out;
    });
  }
  /** 주제에서 마디 둘을 골라 자리를 옮기며 여덟 마디로 펼친다. */
  private develop(): Tune {
    const t = this.any(this.style.themes), u = this.any(this.style.themes), a = t[Math.floor(this.r() * 7)], b = u[Math.floor(this.r() * 7)], up = (bar: readonly Tone[], n: number): Tone[] => bar.map(([at, d, len]) => [at, d + n, len]);
    const n = this.any([1, -1, 2]), plan = this.any([[a, up(a, n), b, t[3], up(a, 2 * n), up(b, n), t[6], t[7]], [a, b, up(a, n), up(b, n), t[4], up(b, -1), t[6], t[7]], [b, a, up(b, 1), t[3], a, up(a, n), t[6], t[7]]]);
    // 너무 높거나 낮은 마디는 한 옥타브 안쪽으로 되돌린다.
    const size = this.style.scale.length;
    return plan.map(bar => { const top = Math.max(0, ...bar.map(x => x[1])), low = Math.min(0, ...bar.map(x => x[1])); return top > size * 1.5 ? up(bar, -size) : low < -size * 0.6 ? up(bar, size) : bar; });
  }
  /** 두 마디에 한 번씩만 짧게 끼어드는 가락 */
  private answers(theme: number): Tune { const t = this.style.themes[theme]; return Array.from({ length: 6 }, (_, i) => (i % 2 ? t[this.any([0, 1, 4, 5])].slice(0, 3) : [])); }
  /** 뿔나팔의 부름: 바탕음에서 받침음으로 */
  private cry(): Tune { const s = this.style, half = s.steps / 2; return [[[0, 0, half], [half, s.fifth, half]], [[0, s.scale.length, s.steps]], [], []]; }

  // ---------- 음표로 옮기기 ----------

  private write(p: Part, i: number, scene: Scene): Bar {
    const s = this.style, size = s.scale.length, sec = p.pace, seconds = sec * s.steps, notes: Note[] = [], root = p.road[i % p.road.length], end = i === p.bars - 1;
    const add = (inst: Inst, midi: number, step: number, len: number, gain: number): void => { // 사람이 하는 것처럼 때와 세기를 조금 흔든다.
      const early = isDrum(inst) ? 0.005 : 0.009;
      notes.push({ inst, midi: isDrum(inst) ? 0 : midi + this.shift, at: Math.max(0, step * sec + (this.r() - 0.5) * 2 * early), len: Math.min(reach(inst), Math.max(0.09, len * sec)), gain: gain * (0.88 + this.r() * 0.24) });
    };
    const heat = p.mode === 'fight' || p.mode === 'siege' ? Math.max(scene.heat, p.layers ?? 0) : 1;

    if (p.tune && p.lead && (heat > 0.7 || p.mode !== 'fight')) {
      const bar = p.tune[i % p.tune.length] ?? [], up = s.height.lead + (p.leadUp ?? 0) - (p.lead === s.pluck[0] && p.lead !== s.lead[0] ? 12 : 0);
      for (const [at, d, len] of bar) add(p.lead, pitch(s, d, up), at, len * (len > 2 ? 0.94 : 1.02), p.leadGain! * (at === 0 ? 1.08 : 0.95));
      if (p.echo && i % 2 && bar.length) for (const [at, d, len] of bar.slice(-2)) if (at + s.beat < s.steps) add(p.echo, pitch(s, d, up), at + s.beat, len, p.leadGain! * 0.4);
    }
    if (p.figure && p.pluck) this.figure(p.figure, root, (d, at) => add(p.pluck!, pitch(s, d, s.height.pluck), at, 3, p.pluckGain! * (at === 0 ? 1.1 : 0.85)));
    if (p.riff) this.figure(p.riff, root, (d, at) => { if (heat >= 0.5 || at % s.beat === 0) add(s.low, pitch(s, d % size + (d >= size ? size : 0), s.height.low), at, 1.6, p.riffGain! * (at === 0 ? 1.15 : 0.9)); });
    if (p.low) { add(s.low, pitch(s, root, s.height.low), 0, s.steps * 0.8, p.low); if (this.chance(0.35)) add(s.low, pitch(s, root + s.fifth, s.height.low), s.steps / 2, s.steps * 0.4, p.low * 0.7); }
    if (p.hum) { const every = Math.max(1, Math.round(4.4 / seconds)); if (i % every === 0) { const h = seconds * every + 2.4; add(s.bed, pitch(s, root), 0, h / sec, p.hum); add(s.bed, pitch(s, root + s.fifth), 0, h / sec, p.hum * 0.6); } }
    if (p.call) for (const [at, d, len] of p.call[i % p.call.length] ?? []) add(s.call, pitch(s, d, s.height.call), at, len * 0.97, p.callGain!);
    if (p.pulse) { const k = 0.35 + 0.12 * Math.min(4, this.run); add('great', 0, 0, 1, k); if (this.run > 2) add('great', 0, s.beat, 1, k * 0.6); if (i === 0 && this.run % 2) { add(s.call, pitch(s, 0, s.height.call), 0, s.steps * 0.9, 0.3); add(s.call, pitch(s, s.fifth, s.height.call), s.steps, s.steps * 1.4, 0.3); } }
    if (p.beats) {
      const fill = p.fill && end, beat = p.beats[Math.floor(i / 2) % p.beats.length] ?? {};
      for (const [drum, line] of Object.entries(beat) as [Drum, string][]) { if (ENTER[drum] > heat) continue; this.strike(line, (at, k) => { if (!fill || at < s.steps / 2) add(drum, 0, at, 1, k * DRUM[drum] * p.beatGain!); }); }
      if (fill) for (const [drum, line] of Object.entries(s.fill) as [Drum, string][]) this.strike(line, (at, k) => { if (at >= s.steps / 2) add(drum, 0, at, 1, k * DRUM[drum] * p.beatGain! * (0.7 + (0.4 * at) / s.steps)); });
    }
    if (scene.era >= 3 && p.mode !== 'title' && p.name !== '쉼') this.machine(p, scene.era, root, i, add);
    if (p.close && end) { // 마지막 마디: 화음을 훑고 끝낸다.
      [0, s.fifth, size, size + s.third, size + s.fifth].forEach((d, k) => add(s.pluck[0], pitch(s, d, s.height.pluck), k * 0.22, s.steps, 0.4));
      add('great', 0, 0, 1, 0.9); add('cymbal', 0, 0, 1, 0.5); add(s.call, pitch(s, 0, s.height.call), 0, s.steps, 0.5);
    }
    notes.sort((a, b) => a.at - b.at);
    return { notes, seconds, beat: sec * s.beat, part: p.name };
  }
  /** 기계의 시대부터 더해지는 층. 가락과 음계는 문명의 것 그대로이고 바탕과 박자만 바뀐다: 굴뚝은 증기 풍금과 쇳소리, 번갯불은 전자음 */
  private machine(p: Part, era: number, root: number, i: number, add: (inst: Inst, midi: number, step: number, len: number, gain: number) => void): void {
    const s = this.style, war = !!p.riff || !!p.pulse, night = p.mode === 'night' || p.mode === 'lose', electric = era >= 4, bed: Pitched = electric ? 'glass' : 'bellows', k = war ? 0.24 : night ? 0.2 : 0.3;
    if (!war || i % 2 === 0) for (const [d, g] of [[root, 1], [root + s.fifth, 0.7]]) add(bed, pitch(s, d, electric ? 12 : 0), 0, s.steps, k * g);
    if (night) return;
    if (electric) {
      const line = s.figures[i % s.figures.length];
      if (war || i % 4 < 2) this.figure(line, root, (d, at) => add('spark', pitch(s, d, 12), at, 1, war ? 0.13 : 0.16));
      for (let at = 0; at < s.steps; at += war ? 1 : s.beat) add('tick', 0, at, 1, (at % s.beat ? 0.14 : 0.24) * (war ? 1.2 : 0.8));
      if (war) for (let at = 0; at < s.steps; at += s.beat) add('kick', 0, at, 1, 0.34);
    } else {
      for (let at = 0; at < s.steps; at += war ? s.beat : s.steps / 2) add('piston', 0, at, 1, war ? 0.3 : 0.2);
      if (war || i % 2) add('anvil', 0, s.steps - s.beat, 1, war ? 0.24 : 0.13);
    }
  }
  private figure(line: string, root: number, put: (degree: number, at: number) => void): void {
    const s = this.style, n = s.scale.length, map: Record<string, number> = { 1: 0, 5: s.fifth, 8: n, 3: s.third, 9: n + s.third };
    for (let k = 0; k < line.length; k++) if (line[k] !== '.') put(root + map[line[k]], (k * s.steps) / line.length);
  }
  private strike(line: string, put: (at: number, gain: number) => void): void { for (let k = 0; k < line.length; k++) if (line[k] !== '.') put((k * this.style.steps) / line.length, LOUD[line[k]]); }
}
/** 두 배로 늘려 뿔이 길게 불게 한다. */
function stretch(t: Tune, steps: number): Tune { return t.flatMap(bar => [0, 1].map(h => bar.filter(([at]) => (at * 2 >= steps ? 1 : 0) === h).map(([at, d, len]) => [at * 2 - h * steps, d, len * 2] as const))); }

// ---------- 짧은 신호 가락 ----------

export const CUES = ['goal', 'made1', 'made2', 'made3', 'tech', 'insight', 'level', 'era', 'complete', 'heroDown', 'heroUp', 'dusk', 'night', 'dawn', 'peace', 'warning', 'siege', 'raid', 'eraFar', 'wonder', 'wonderFar'] as const;
export type Cue = (typeof CUES)[number];
/** 문명의 음계와 악기로 연주하는 짧은 신호. 같은 일은 어느 문명에서도 같은 꼴이라 뜻을 알아듣기 쉽다. */
export function cue(s: Style, name: Cue, era = 1): Note[] {
  const out: Note[] = [], n = s.scale.length, f = s.fifth, t = s.third, P = s.pluck[0], L = s.lead[0], up = s.height.pluck + (s.height.pluck ? 0 : 12);
  const play = (inst: Inst, d: number, at: number, len: number, gain: number, lift = up): void => { out.push({ inst, midi: isDrum(inst) ? 0 : pitch(s, d, lift), at, len: Math.min(len, reach(inst)), gain }); };
  const run = (ds: number[], every: number, gain: number, inst: Inst = P, at = 0): void => ds.forEach((d, i) => play(inst, d, at + i * every, 1.4, gain));
  const call = (d: number, at: number, len: number, gain: number): void => play(s.call, d, at, len, gain, s.height.call);
  switch (name) {
    case 'goal': run([0, f, n], 0.09, 0.6); break;
    case 'made1': run([f, n], 0.1, 0.55, P, 0.3); break;
    case 'made2': run([0, f, n, n + t], 0.09, 0.6, P, 0.3); break;
    case 'made3': run([0, t, f, n, n + t, n + f], 0.085, 0.65, P, 0.3); play('bell', n, 0.84, 2, 0.5); play('bell', n + f, 0.92, 2, 0.35); play('cymbal', 0, 0.3, 1.5, 0.3); break;
    case 'tech': run([0, t, f, n], 0.12, 0.6); play('chime', n, 0.5, 1.4, 0.5); break;
    case 'insight': play('chime', n, 0, 1.4, 0.6); play('chime', n + f, 0.14, 1.5, 0.5); break;
    case 'level': run([0, f, n, n + t], 0.08, 0.6); play('skin', 0, 0, 0.5, 0.5); play('skin', 0, 0.24, 0.5, 0.7); break;
    case 'era': // 새 시대: 주제의 첫 두 마디를 뿔과 줄이 함께
      s.themes[0].slice(0, 2).forEach((bar, b) => bar.forEach(([at, d, len]) => { const w = (b * s.steps + at) * s.pace.siege; play(L, d, w, len * s.pace.siege, 0.5, s.height.lead); play(P, d, w, 1.6, 0.4); }));
      call(0, 0, 1.9, 0.5); call(f, 2, 1.6, 0.45); for (const at of [0, 1, 2, 3]) play('great', 0, at * s.steps * s.pace.siege * 0.5, 1, 0.7); play('cymbal', 0, 0, 2, 0.5);
      // 시대가 갈수록 성부가 는다: 둘째 악기, 뿔의 화음, 달리는 북
      if (era >= 2) s.themes[0].slice(0, 2).forEach((bar, b) => bar.forEach(([at, d, len]) => play(s.second[0], d, (b * s.steps + at) * s.pace.siege, len * s.pace.siege, 0.3, s.height.lead - 12)));
      if (era >= 3) { call(f, 0, 1.9, 0.35); call(n, 2, 1.8, 0.4); }
      if (era === 3) { play('piston', 0, 0, 0.4, 0.5); play('anvil', 0, 2, 0.7, 0.4); play('bellows', 0, 0, 3.8, 0.4, 0); play('bellows', f, 0, 3.8, 0.3, 0); }
      if (era >= 4) { play('glass', 0, 0, 4.2, 0.4, 12); play('glass', f, 0, 4.2, 0.3, 12); for (let k = 0; k < 12; k++) play('spark', [0, f, n, f][k % 4], 0.2 + k * 0.15, 0.5, 0.2 + k * 0.015, 12); }
      if (era >= 4) for (let k = 0; k < 8; k++) play('skin', 0, (k * s.steps * s.pace.siege) / 4, 0.5, 0.3 + k * 0.04);
      break;
    case 'eraFar': play('bell', n, 0, 2, 0.4); play('bell', f, 0.45, 2.4, 0.3); break;
    case 'wonder': { // 완공 연출에 맞춘다: 1.5초까지 북이 몰아치고, 4초까지 빛을 따라 오르고, 4초에 터진다.
      for (let k = 0; k < 10; k++) play('great', 0, k * 0.15, 1, 0.25 + k * 0.07);
      call(0, 1.5, 1.2, 0.5); call(f, 2.7, 1.2, 0.6);
      for (let k = 0; k < 14; k++) play(P, k % 2 ? f + n * Math.floor(k / 7) : t * (k % 3) + n * Math.floor(k / 7), 1.5 + k * 0.175, 1.4, 0.3 + k * 0.02);
      play('great', 0, 4, 1.4, 1.1); play('cymbal', 0, 4, 2.2, 0.7); call(0, 4, 2.6, 0.7); call(f, 4, 2.6, 0.55); call(n, 4, 2.6, 0.6);
      s.themes[0].slice(0, 4).forEach((bar, b) => { bar.forEach(([at, d, len]) => { const w = 4.1 + (b * s.steps + at) * s.pace.siege; play(L, d, w, len * s.pace.siege, 0.5, s.height.lead); play(P, d, w, 1.6, 0.35); }); play('great', 0, 4.1 + b * s.steps * s.pace.siege, 1.2, 0.7); });
      play('bell', n, 4, 2.6, 0.5);
      if (era >= 3) for (const d of [0, f]) play(era >= 4 ? 'glass' : 'bellows', d, 4, 4, 0.4, era >= 4 ? 12 : 0);
      break;
    }
    case 'wonderFar': // 남의 완공: 낮은 뿔과 느린 북. 으뜸음에 닿지 않고 떠 있는 채 끝난다.
      [0, 1.1, 2.2].forEach((at, i) => play('great', 0, at, 1.4, 0.55 - i * 0.08));
      s.themes[0][0].forEach(([at, d, len]) => call(d, 0.2 + at * s.pace.night, len * s.pace.night, 0.4)); call(f, 0.3 + s.steps * s.pace.night, 2.4, 0.35); break;
    case 'complete': run([0, f, n], 0.13, 0.55); play('great', 0, 0, 1, 0.45); break;
    case 'heroDown': [f, t, 0].forEach((d, i) => play(L, d, i * 0.42, i === 2 ? 1.6 : 0.42, 0.5, s.height.lead - 12)); play('great', 0, 0, 1, 0.7); play('great', 0, 0.84, 1, 0.5); break;
    case 'heroUp': run([0, f, n], 0.14, 0.5); play('skin', 0, 0.28, 0.5, 0.5); break;
    case 'dusk': [n, f, 0].forEach((d, i) => play(P, d, i * 0.5, 2.4, 0.5)); play(s.bed, 0, 0, 4, 0.5, 0); break;
    case 'night': play(s.bed, 0, 0, 6, 0.7, 0); play(s.bed, f, 0, 6, 0.4, 0); play('bell', n, 0.8, 2.4, 0.35); break;
    case 'dawn': run([0, t, f, n, n + t], 0.24, 0.45); play(L, n, 1.2, 1.4, 0.35, s.height.lead - (s.height.lead > 12 ? 12 : 0)); break;
    case 'peace': [n, f, t, 0].forEach((d, i) => play(P, d, i * 0.24, 2, 0.5)); play(s.bed, 0, 0, 5, 0.5, 0); break;
    case 'warning': call(0, 0, 1.1, 0.75); call(f, 1.15, 1.7, 0.8); play('great', 0, 0, 1, 0.7); play('great', 0, 1.15, 1, 0.8); break;
    case 'siege': call(0, 0, 0.5, 0.85); call(f, 0.55, 0.5, 0.9); call(n, 1.1, 2.2, 1); call(f, 1.12, 2.2, 0.55); [0, 0.28, 0.55, 0.83, 1.1].forEach((at, i) => play('great', 0, at, 1, i === 4 ? 1.1 : 0.75)); play('cymbal', 0, 1.1, 2, 0.6); break;
    case 'raid': // 야만인의 뿔: 문명의 음계 밖에서 낮게 부딪히는 두 소리
      for (const [at, m, len] of [[0, 43, 0.42], [0.46, 43, 0.32], [0.86, 44, 1.2]]) { out.push({ inst: 'shell', midi: m, at, len, gain: 0.8 }); out.push({ inst: 'shell', midi: m - 6, at: at + 0.01, len, gain: 0.45 }); }
      [0, 0.23, 0.46, 0.69, 0.86].forEach(at => play('skin', 0, at, 0.5, 0.7)); break;
  }
  return out;
}

/** 이 문명이 쓰는 악기의 음과 북. 실제로 지어 보고 나온 것만 굽는다. */
export function needs(s: Style): { notes: [Pitched, number][]; drums: Drum[] } {
  const seen = new Map<Pitched, Map<number, number>>(), drums = new Set<Drum>();
  const take = (n: Note): void => { if (isDrum(n.inst)) { drums.add(n.inst); return; } const m = seen.get(n.inst) ?? new Map<number, number>(), k = slotOf(n.inst, n.midi); m.set(k, (m.get(k) ?? 0) + 1); seen.set(n.inst, m); };
  for (const c of CUES) for (const era of [3, 4]) cue(s, c, era).forEach(take);
  const modes: [Mode, number][] = s.name === '불씨' ? [['title', 60]] : [['calm', 220], ['night', 60], ['fight', 60], ['siege', 60], ['warning', 8], ['final', 24], ['doom', 16], ['win', 8], ['lose', 4]];
  for (const era of [0, 2, 3, 4]) for (const [mode, bars] of modes) { const c = new Composer(s, 11 + era); for (let i = 0; i < bars; i++) c.bar({ mode, heat: 1, era }).notes.forEach(take); }
  return { notes: [...seen].flatMap(([inst, m]) => [...m.keys()].sort((a, b) => a - b).map(k => [inst, k] as [Pitched, number])), drums: [...drums] };
}
