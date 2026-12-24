// 모든 소리는 이 프로젝트에서 파형을 직접 합성한 것이다. 녹음이나 기존 곡의 선율은 쓰지 않는다.
export type Sfx =
  | 'wood' | 'stone' | 'ore' | 'gem' | 'leaf' | 'flesh' | 'hammer' | 'step'
  | 'blade' | 'spear' | 'cleaver' | 'maul' | 'cut' | 'stab' | 'chop' | 'crush' | 'clank' | 'thunk' | 'crit' | 'kill' | 'hurt'
  | 'block' | 'parry' | 'break' | 'dodge' | 'stagger'
  | 'draw' | 'loose' | 'gun' | 'reload' | 'empty' | 'throw' | 'heave' | 'land' | 'fire' | 'boom'
  | 'rush' | 'spin' | 'slam' | 'shout' | 'craft' | 'gust'
  | 'taut' | 'powder' | 'rod' | 'cock'
  | 'growl' | 'bite' | 'yelp' | 'grunt' | 'charge' | 'squeal' | 'bleat' | 'patter'
  | 'hoof' | 'gallop' | 'neigh' | 'wheel' | 'heavyWheel' | 'haul' | 'ram' | 'crank' | 'latch'
  | 'made0' | 'made1' | 'made2' | 'made3' | 'equip' | 'refined' | 'brew' | 'cook' | 'eat' | 'drink' | 'coin' | 'tech' | 'insight' | 'level' | 'mount' | 'unmount' | 'heal' | 'beat'
  | 'stage' | 'complete' | 'collapse' | 'stored' | 'place' | 'attacked' | 'raid' | 'heroDown' | 'heroUp'
  | 'select' | 'order' | 'deny' | 'goal' | 'era' | 'warning' | 'siege' | 'peace' | 'dusk' | 'night' | 'dawn';

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(ctx: BaseAudioContext): AudioBuffer {
  let b = noises.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noises.set(ctx, b);
  }
  return b;
}

/** 빠르게 커졌다가 사라지는 크기 곡선 */
function envelope(ctx: BaseAudioContext, out: AudioNode, t: number, peak: number, attack: number, length: number): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + length);
  g.connect(out);
  return g;
}
export function tone(ctx: BaseAudioContext, out: AudioNode, t: number, o: { f: number; to?: number; type?: OscillatorType; peak: number; attack?: number; length: number }): void {
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.f, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + o.length);
  osc.connect(envelope(ctx, out, t, o.peak, o.attack ?? 0.004, o.length));
  osc.start(t); osc.stop(t + o.length + 0.02);
}
export function burst(ctx: BaseAudioContext, out: AudioNode, t: number, o: { f: number; to?: number; q?: number; type?: BiquadFilterType; peak: number; attack?: number; length: number }): void {
  const src = ctx.createBufferSource(), flt = ctx.createBiquadFilter();
  src.buffer = noise(ctx); src.loop = true;
  flt.type = o.type ?? 'bandpass'; flt.Q.value = o.q ?? 1;
  flt.frequency.setValueAtTime(o.f, t);
  if (o.to) flt.frequency.exponentialRampToValueAtTime(o.to, t + o.length);
  src.connect(flt).connect(envelope(ctx, out, t, o.peak, o.attack ?? 0.002, o.length));
  src.start(t, Math.random() * 0.8); src.stop(t + o.length + 0.02);
}

/** 이 게임의 음계. 다섯 음만 써서 어떤 순서로 울려도 부딪히지 않는다. */
const ROOT = 146.83, SCALE = [0, 3, 5, 7, 10];
export const note = (step: number) => ROOT * 2 ** ((SCALE[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5)) / 12);

export function playSfx(ctx: BaseAudioContext, out: AudioNode, name: Sfx, t: number): void {
  const v = 0.92 + Math.random() * 0.16; // 같은 소리가 기계처럼 반복되지 않게 높이를 조금 흔든다.
  switch (name) {
    case 'wood':
      burst(ctx, out, t, { f: 1100 * v, to: 420, q: 1.6, peak: 0.7, length: 0.09 });
      tone(ctx, out, t, { f: 190 * v, to: 95, type: 'triangle', peak: 0.55, length: 0.14 });
      break;
    case 'stone':
      burst(ctx, out, t, { f: 3600 * v, q: 0.8, peak: 0.4, length: 0.05 });
      for (const [f, p] of [[1240, 0.2], [2130, 0.13], [3470, 0.08]]) tone(ctx, out, t, { f: f * v, peak: p, length: 0.16 });
      break;
    case 'ore': // 돌보다 맑고 길게 울린다.
      burst(ctx, out, t, { f: 4200 * v, q: 0.9, peak: 0.4, length: 0.05 });
      for (const [f, p] of [[1760, 0.2], [2790, 0.15], [4310, 0.09]]) tone(ctx, out, t, { f: f * v, peak: p, length: 0.34 });
      break;
    case 'gem':
      burst(ctx, out, t, { f: 5200 * v, q: 1, peak: 0.24, length: 0.04 });
      [12, 14, 17].forEach((n, i) => tone(ctx, out, t + i * 0.035, { f: note(n) * v, peak: 0.13, length: 0.6 }));
      break;
    case 'leaf':
      burst(ctx, out, t, { f: 2600 * v, to: 4200, q: 0.7, peak: 0.24, attack: 0.03, length: 0.13 });
      burst(ctx, out, t + 0.08, { f: 1900 * v, q: 0.9, peak: 0.16, attack: 0.01, length: 0.08 });
      break;
    case 'flesh':
      burst(ctx, out, t, { f: 620 * v, to: 300, q: 0.9, peak: 0.5, length: 0.1 });
      burst(ctx, out, t + 0.05, { f: 1500 * v, q: 0.8, peak: 0.16, attack: 0.02, length: 0.1 });
      break;
    case 'step': burst(ctx, out, t, { f: 480 * v, to: 260, q: 0.6, peak: 0.16, attack: 0.008, length: 0.07 }); break;
    case 'hammer':
      burst(ctx, out, t, { f: 760 * v, q: 1.5, peak: 1.3, length: 0.07 });
      tone(ctx, out, t, { f: 330 * v, to: 210, type: 'triangle', peak: 0.4, length: 0.09 });
      break;
    // 휘두르는 소리: 무거울수록 낮고 길다.
    case 'blade': whoosh(ctx, out, t, 1500 * v, 3600, 0.15, 0.26); break;
    case 'spear': whoosh(ctx, out, t, 2300 * v, 4200, 0.11, 0.22); break;
    case 'cleaver': whoosh(ctx, out, t, 900 * v, 2400, 0.22, 0.34); break;
    case 'maul': whoosh(ctx, out, t, 420 * v, 1300, 0.32, 0.5); break;
    // 맞는 소리
    case 'cut':
      burst(ctx, out, t, { f: 3000 * v, to: 1200, q: 1.2, peak: 0.42, length: 0.09 });
      tone(ctx, out, t, { f: 170 * v, to: 80, type: 'triangle', peak: 0.45, length: 0.12 });
      break;
    case 'stab':
      burst(ctx, out, t, { f: 2000 * v, to: 700, q: 1.8, peak: 0.45, length: 0.07 });
      tone(ctx, out, t, { f: 220 * v, to: 90, type: 'triangle', peak: 0.45, length: 0.1 });
      break;
    case 'chop':
      burst(ctx, out, t, { f: 1400 * v, to: 420, q: 1, peak: 0.65, length: 0.12 });
      tone(ctx, out, t, { f: 140 * v, to: 58, type: 'triangle', peak: 0.65, length: 0.17 });
      break;
    case 'crush':
      burst(ctx, out, t, { f: 700 * v, to: 180, q: 0.8, peak: 0.8, length: 0.18 });
      tone(ctx, out, t, { f: 105 * v, to: 40, peak: 0.95, length: 0.28 });
      break;
    case 'clank': ring(ctx, out, t, [820, 1370, 2210, 3340], 0.15 * v, 0.28); burst(ctx, out, t, { f: 3800 * v, q: 0.8, peak: 0.26, length: 0.04 }); break;
    case 'thunk':
      burst(ctx, out, t, { f: 520 * v, q: 1.6, peak: 0.95, length: 0.09 });
      tone(ctx, out, t, { f: 210 * v, to: 120, type: 'triangle', peak: 0.5, length: 0.14 });
      break;
    case 'crit':
      burst(ctx, out, t, { f: 5200, to: 1400, q: 1, peak: 0.45, length: 0.12 });
      tone(ctx, out, t, { f: note(9), to: note(4), type: 'square', peak: 0.1, length: 0.16 });
      break;
    case 'kill':
      tone(ctx, out, t, { f: 98, to: 36, peak: 0.9, length: 0.42 });
      burst(ctx, out, t + 0.05, { f: 420, to: 120, type: 'lowpass', peak: 0.5, length: 0.35 });
      break;
    case 'hurt':
      tone(ctx, out, t, { f: 118 * v, to: 52, type: 'sawtooth', peak: 0.3, length: 0.17 });
      burst(ctx, out, t, { f: 760 * v, to: 260, q: 0.8, peak: 0.6, length: 0.11 });
      break;
    case 'block':
      burst(ctx, out, t, { f: 640 * v, q: 1.4, peak: 0.95, length: 0.09 });
      ring(ctx, out, t, [540, 910, 1480], 0.13, 0.16);
      break;
    case 'parry':
      burst(ctx, out, t, { f: 5600, q: 0.7, peak: 0.5, length: 0.05 });
      ring(ctx, out, t, [1180, 1870, 2960, 4430], 0.2, 0.85);
      tone(ctx, out, t, { f: note(10), peak: 0.16, length: 0.5 });
      break;
    case 'break':
      for (const d of [0, 0.05, 0.12]) burst(ctx, out, t + d, { f: (900 - d * 3600) * v, q: 1.1, peak: 0.75, length: 0.1 });
      tone(ctx, out, t, { f: 160, to: 50, type: 'sawtooth', peak: 0.3, length: 0.3 });
      break;
    case 'dodge': burst(ctx, out, t, { f: 420 * v, to: 1500, q: 0.7, peak: 0.34, attack: 0.05, length: 0.24 }); break;
    case 'stagger': tone(ctx, out, t, { f: 240, to: 130, type: 'triangle', peak: 0.3, attack: 0.02, length: 0.3 }); burst(ctx, out, t, { f: 380, q: 0.8, peak: 0.4, length: 0.12 }); break;
    // 활과 총
    case 'taut': burst(ctx, out, t, { f: 980 * v, q: 9, peak: 0.3, length: 0.05 }); tone(ctx, out, t, { f: 240 * v, to: 262, type: 'triangle', peak: 0.1, attack: 0.02, length: 0.14 }); break;
    // 총 재기: 화약이 쏟아지고, 꽂을대가 총열을 훑고, 격발쇠가 걸린다.
    case 'powder': for (let i = 0; i < 9; i++) burst(ctx, out, t + i * 0.035 + Math.random() * 0.02, { f: 3800 + Math.random() * 2600, q: 2, peak: 0.12, length: 0.04 }); break;
    case 'rod':
      burst(ctx, out, t, { f: 1500 * v, to: 3100, q: 5, peak: 0.26, attack: 0.09, length: 0.17 });
      burst(ctx, out, t + 0.17, { f: 760 * v, q: 3, peak: 0.42, length: 0.05 }); ring(ctx, out, t + 0.17, [1420 * v, 2350], 0.05, 0.12);
      break;
    case 'cock': burst(ctx, out, t, { f: 2600, q: 3, peak: 0.42, length: 0.03 }); burst(ctx, out, t + 0.09, { f: 1500, q: 3, peak: 0.6, length: 0.04 }); ring(ctx, out, t + 0.09, [2100, 3300], 0.07, 0.16); break;
    // 짐승: 낮은 떨림을 겹쳐 목울음을 흉내 낸다.
    case 'growl': throat(ctx, out, t, 74 * v, 60, 0.85, 0.34, 30); break;
    case 'bite': throat(ctx, out, t, 128 * v, 74, 0.2, 0.42, 38); burst(ctx, out, t + 0.07, { f: 2300 * v, q: 2.4, peak: 0.5, length: 0.035 }); break;
    case 'yelp': for (const [d, f] of [[0, 760], [0.12, 620]]) tone(ctx, out, t + d, { f: f * v, to: f * 0.55, type: 'triangle', peak: 0.26, attack: 0.012, length: 0.13 }); break;
    case 'grunt': for (const d of [0, 0.17]) { throat(ctx, out, t + d, 92 * v, 66, 0.13, 0.42, 44); burst(ctx, out, t + d, { f: 520 * v, q: 1.2, peak: 0.24, attack: 0.02, length: 0.1 }); } break;
    case 'charge': throat(ctx, out, t, 88 * v, 132, 0.5, 0.42, 34); for (const d of [0.1, 0.22, 0.34, 0.46]) burst(ctx, out, t + d, { f: 230, to: 110, type: 'lowpass', peak: 0.6, length: 0.09 }); break;
    case 'squeal': tone(ctx, out, t, { f: 520 * v, to: 910, type: 'sawtooth', peak: 0.1, attack: 0.03, length: 0.2 }); tone(ctx, out, t + 0.17, { f: 900 * v, to: 430, type: 'sawtooth', peak: 0.1, attack: 0.02, length: 0.22 }); break;
    case 'bleat': for (let i = 0; i < 5; i++) tone(ctx, out, t + i * 0.048, { f: (640 - i * 22) * v, to: (560 - i * 22) * v, type: 'triangle', peak: 0.15, attack: 0.012, length: 0.06 }); break;
    case 'patter': for (let i = 0; i < 6; i++) burst(ctx, out, t + i * 0.085 + Math.random() * 0.02, { f: 360 * v, to: 180, q: 0.9, peak: 0.24 * (1 - i * 0.11), length: 0.05 }); break;
    // 탈것
    case 'hoof': for (const d of [0, 0.15]) hoof(ctx, out, t + d, 520 * v, 0.34); break;
    case 'gallop': for (const [d, p] of [[0, 0.42], [0.085, 0.42], [0.17, 0.62]]) hoof(ctx, out, t + d, 440 * v, p); break;
    case 'neigh':
      for (let i = 0; i < 9; i++) tone(ctx, out, t + i * 0.062, { f: (980 - i * 52 + (i % 2) * 90) * v, to: (900 - i * 52) * v, type: 'sawtooth', peak: 0.075 * (1 - i * 0.07), attack: 0.016, length: 0.08 });
      burst(ctx, out, t + 0.6, { f: 620, to: 260, q: 0.7, peak: 0.3, attack: 0.04, length: 0.3 });
      break;
    case 'wheel': burst(ctx, out, t, { f: 210 * v, to: 130, q: 0.8, peak: 0.42, attack: 0.05, length: 0.24 }); creak(ctx, out, t + 0.05, 620 * v, 0.055, 0.15); break;
    case 'heavyWheel': burst(ctx, out, t, { f: 130 * v, to: 78, q: 0.7, peak: 0.9, attack: 0.08, length: 0.42 }); creak(ctx, out, t + 0.1, 340 * v, 0.09, 0.26); break;
    case 'haul': creak(ctx, out, t, 250 * v, 0.17, 0.36); burst(ctx, out, t, { f: 420, to: 760, q: 1.4, peak: 0.26, attack: 0.2, length: 0.38 }); whoosh(ctx, out, t + 0.36, 220, 720, 0.2, 0.55); break;
    case 'ram': // 통나무 머리가 벽을 치는 소리
      tone(ctx, out, t, { f: 96, to: 34, peak: 1.4, length: 0.5 }); burst(ctx, out, t, { f: 820 * v, to: 170, q: 0.8, peak: 1.1, length: 0.22 });
      for (const d of [0.05, 0.12, 0.21]) burst(ctx, out, t + d, { f: (1300 - d * 2600) * v, q: 2, peak: 0.42, length: 0.06 });
      break;
    case 'crank': burst(ctx, out, t, { f: 1250 * v, q: 4, peak: 0.45, length: 0.03 }); burst(ctx, out, t + 0.045, { f: 780 * v, q: 4, peak: 0.4, length: 0.04 }); creak(ctx, out, t + 0.02, 300 * v, 0.06, 0.13); break;
    case 'latch': burst(ctx, out, t, { f: 900, q: 2.4, peak: 0.75, length: 0.05 }); tone(ctx, out, t + 0.03, { f: 150, to: 82, type: 'triangle', peak: 0.55, length: 0.14 }); break;
    case 'draw': for (let i = 0; i < 6; i++) burst(ctx, out, t + i * 0.055 + Math.random() * 0.02, { f: 520 + i * 95, q: 7, peak: 0.16, length: 0.045 }); break;
    case 'loose':
      tone(ctx, out, t, { f: 190 * v, to: 118, type: 'sawtooth', peak: 0.26, length: 0.16 });
      burst(ctx, out, t, { f: 2600 * v, to: 900, q: 1, peak: 0.42, length: 0.13 });
      break;
    case 'gun':
      burst(ctx, out, t, { f: 3200, to: 260, type: 'lowpass', peak: 1.5, attack: 0.001, length: 0.34 });
      tone(ctx, out, t, { f: 130, to: 34, peak: 1.2, length: 0.3 });
      burst(ctx, out, t + 0.08, { f: 700, to: 130, type: 'lowpass', peak: 0.42, attack: 0.05, length: 1.2 }); // 멀리서 돌아오는 울림
      break;
    case 'reload': burst(ctx, out, t, { f: 2600, q: 3, peak: 0.4, length: 0.03 }); burst(ctx, out, t + 0.09, { f: 1500, q: 3, peak: 0.55, length: 0.04 }); break;
    case 'empty': burst(ctx, out, t, { f: 2100, q: 4, peak: 0.4, length: 0.03 }); break;
    case 'throw': whoosh(ctx, out, t, 700 * v, 1900, 0.2, 0.3); break;
    case 'heave':
      burst(ctx, out, t, { f: 300, to: 900, q: 0.8, peak: 0.7, attack: 0.08, length: 0.4 });
      burst(ctx, out, t + 0.1, { f: 480, q: 2, peak: 0.8, length: 0.12 }); tone(ctx, out, t + 0.1, { f: 95, to: 48, peak: 0.8, length: 0.3 });
      break;
    case 'land': burst(ctx, out, t, { f: 900 * v, to: 400, q: 1.4, peak: 0.28, length: 0.07 }); break;
    case 'fire':
      burst(ctx, out, t, { f: 260, to: 1700, q: 0.5, peak: 0.6, attack: 0.05, length: 0.6 });
      for (let i = 0; i < 9; i++) burst(ctx, out, t + 0.1 + Math.random() * 0.8, { f: 1600 + Math.random() * 3000, q: 2.5, peak: 0.18, length: 0.03 });
      break;
    case 'boom':
      tone(ctx, out, t, { f: 74, to: 26, peak: 1.3, length: 0.7 });
      burst(ctx, out, t, { f: 900, to: 90, type: 'lowpass', peak: 1.2, length: 0.8 });
      break;
    // 스킬
    case 'rush': whoosh(ctx, out, t, 500 * v, 3400, 0.3, 0.42); break;
    case 'spin': for (const d of [0, 0.13, 0.26]) whoosh(ctx, out, t + d, (900 + d * 1500) * v, 2900, 0.17, 0.3); break;
    case 'slam':
      tone(ctx, out, t, { f: 88, to: 30, peak: 1.2, length: 0.5 });
      burst(ctx, out, t, { f: 620, to: 110, type: 'lowpass', peak: 0.95, length: 0.45 });
      break;
    case 'shout': for (const d of [0.99, 1.012]) tone(ctx, out, t, { f: note(-4) * d, to: note(-2) * d, type: 'sawtooth', peak: 0.26, attack: 0.05, length: 0.5 }); burst(ctx, out, t, { f: 760, to: 1100, q: 1.6, peak: 0.4, attack: 0.06, length: 0.45 }); break;
    case 'craft': [2, 5, 7].forEach((n, i) => tone(ctx, out, t + i * 0.06, { f: note(n + 3), type: 'triangle', peak: 0.22, attack: 0.008, length: 0.4 })); break;
    case 'gust': burst(ctx, out, t, { f: 500, to: 2300, q: 0.5, peak: 0.42, attack: 0.16, length: 0.6 }); break;
    // 만들기와 살림: 등급이 좋을수록 음이 더 쌓인다.
    case 'made0': anvil(ctx, out, t); break;
    case 'made1': anvil(ctx, out, t); [5, 7].forEach((n, i) => tone(ctx, out, t + 0.2 + i * 0.1, { f: note(n), type: 'triangle', peak: 0.26, length: 0.5 })); break;
    case 'made2': anvil(ctx, out, t); [5, 7, 9, 10].forEach((n, i) => tone(ctx, out, t + 0.2 + i * 0.09, { f: note(n), type: 'triangle', peak: 0.28, length: 0.8 })); break;
    case 'made3':
      anvil(ctx, out, t); burst(ctx, out, t + 0.2, { f: 1200, to: 6400, q: 0.6, peak: 0.16, attack: 0.5, length: 1.2 });
      [5, 7, 9, 10, 12, 15].forEach((n, i) => tone(ctx, out, t + 0.2 + i * 0.09, { f: note(n), type: 'triangle', peak: 0.3, attack: 0.008, length: 1.4 }));
      break;
    case 'equip': burst(ctx, out, t, { f: 1300 * v, q: 0.8, peak: 0.3, attack: 0.02, length: 0.12 }); ring(ctx, out, t + 0.08, [980, 1620], 0.1, 0.18); break;
    case 'refined': burst(ctx, out, t, { f: 880 * v, q: 2, peak: 0.45, length: 0.05 }); tone(ctx, out, t + 0.04, { f: note(8), type: 'triangle', peak: 0.12, length: 0.18 }); break;
    case 'brew': for (let i = 0; i < 5; i++) tone(ctx, out, t + i * 0.07, { f: 260 + Math.random() * 280, to: 620 + Math.random() * 200, peak: 0.17, length: 0.08 }); break;
    case 'cook': burst(ctx, out, t, { f: 5200, q: 0.5, peak: 0.24, attack: 0.05, length: 0.7 }); tone(ctx, out, t + 0.1, { f: note(7), type: 'triangle', peak: 0.2, length: 0.35 }); break;
    case 'eat': for (const d of [0, 0.16, 0.32]) burst(ctx, out, t + d, { f: 1100 * v, to: 600, q: 1.2, peak: 0.32, length: 0.07 }); break;
    case 'drink': for (const d of [0, 0.15, 0.3]) tone(ctx, out, t + d, { f: 190 * v, to: 330, peak: 0.36, attack: 0.02, length: 0.1 }); break;
    case 'coin': for (const d of [0, 0.06, 0.14]) ring(ctx, out, t + d, [2900 + d * 2600, 4700], 0.11, 0.22); break;
    case 'tech': [3, 5, 8, 10].forEach((n, i) => tone(ctx, out, t + i * 0.1, { f: note(n), type: 'triangle', peak: 0.26, attack: 0.01, length: 0.8 })); break;
    case 'insight': tone(ctx, out, t, { f: note(10), peak: 0.2, length: 0.7 }); tone(ctx, out, t + 0.12, { f: note(12), peak: 0.2, length: 0.9 }); break;
    case 'level': [0, 2, 5, 7].forEach((n, i) => tone(ctx, out, t + i * 0.075, { f: note(n + 5), type: 'square', peak: 0.07, attack: 0.006, length: 0.4 })); tone(ctx, out, t, { f: note(0), peak: 0.3, length: 0.6 }); break;
    case 'mount': for (const d of [0, 0.12, 0.3, 0.42]) burst(ctx, out, t + d, { f: 420 * v, q: 1.4, peak: 0.55, length: 0.06 }); break;
    case 'unmount': for (const d of [0, 0.14]) burst(ctx, out, t + d, { f: 360 * v, q: 1.2, peak: 0.45, length: 0.07 }); break;
    case 'heal': [7, 9].forEach((n, i) => tone(ctx, out, t + i * 0.09, { f: note(n), peak: 0.16, attack: 0.02, length: 0.5 })); break;
    case 'beat': tone(ctx, out, t, { f: note(10), type: 'triangle', peak: 0.16, length: 0.14 }); break;
    case 'stage': for (const d of [0, 0.13]) burst(ctx, out, t + d, { f: 700 * v, q: 1.5, peak: 0.8, length: 0.07 }); tone(ctx, out, t + 0.26, { f: note(5), type: 'triangle', peak: 0.24, length: 0.4 }); break;
    case 'complete':
      [0, 2, 5].forEach((s, i) => tone(ctx, out, t + i * 0.11, { f: note(s + 5), type: 'triangle', peak: 0.32, attack: 0.01, length: 0.6 }));
      tone(ctx, out, t, { f: note(0), to: note(0) * 0.98, peak: 0.3, length: 0.5 });
      break;
    case 'collapse':
      burst(ctx, out, t, { f: 520, to: 90, type: 'lowpass', peak: 0.95, attack: 0.02, length: 0.9 });
      for (const d of [0.07, 0.19, 0.34]) burst(ctx, out, t + d, { f: 700 * v, q: 1.4, peak: 0.35, length: 0.1 });
      break;
    case 'stored':
      tone(ctx, out, t, { f: 150, to: 88, peak: 0.5, length: 0.13 });
      tone(ctx, out, t + 0.05, { f: note(7), type: 'triangle', peak: 0.16, length: 0.2 });
      break;
    case 'place':
      tone(ctx, out, t, { f: 120, to: 62, peak: 0.7, length: 0.2 });
      burst(ctx, out, t, { f: 480, q: 0.8, peak: 0.3, length: 0.1 });
      break;
    case 'attacked':
      for (const d of [0, 0.2]) tone(ctx, out, t + d, { f: note(1), to: note(0), type: 'sawtooth', peak: 0.17, attack: 0.015, length: 0.19 });
      break;
    case 'heroDown':
      tone(ctx, out, t, { f: note(5), to: note(-3), type: 'triangle', peak: 0.4, attack: 0.02, length: 0.95 });
      break;
    case 'heroUp': [0, 3, 5].forEach((n, i) => tone(ctx, out, t + i * 0.12, { f: note(n), type: 'triangle', peak: 0.26, attack: 0.02, length: 0.7 })); break;
    case 'raid': for (const d of [0, 0.42, 0.84]) horn(ctx, out, t + d, note(-6) * (d ? 1.06 : 1), 0.36); for (const d of [0.1, 0.3, 0.5, 0.7]) tone(ctx, out, t + d, { f: 84, to: 46, peak: 0.6, length: 0.16 }); break;
    case 'dusk': [5, 3, 0].forEach((n, i) => tone(ctx, out, t + i * 0.42, { f: note(n), type: 'triangle', peak: 0.16, attack: 0.12, length: 1.6 })); break;
    case 'night': tone(ctx, out, t, { f: note(-5), type: 'triangle', peak: 0.26, attack: 0.5, length: 2.6 }); tone(ctx, out, t + 0.7, { f: note(8), peak: 0.07, attack: 0.3, length: 2 }); break;
    case 'dawn': [0, 2, 3, 5, 7].forEach((n, i) => tone(ctx, out, t + i * 0.26, { f: note(n + 5), type: 'triangle', peak: 0.13, attack: 0.05, length: 1.3 })); break;
    case 'select': tone(ctx, out, t, { f: note(6), type: 'triangle', peak: 0.18, length: 0.08 }); break;
    case 'order':
      tone(ctx, out, t, { f: note(3), type: 'triangle', peak: 0.3, length: 0.12 });
      tone(ctx, out, t + 0.075, { f: note(6), type: 'triangle', peak: 0.3, length: 0.18 });
      break;
    case 'deny': for (const d of [0, 0.1]) tone(ctx, out, t + d, { f: 116, type: 'square', peak: 0.12, length: 0.08 }); break;
    case 'goal': [4, 6, 9].forEach((s, i) => tone(ctx, out, t + i * 0.08, { f: note(s + 1), peak: 0.24, attack: 0.006, length: 0.45 })); break;
    case 'era':
      [0, 3, 5, 7, 10].forEach((s, i) => tone(ctx, out, t + i * 0.16, { f: note(s), type: 'triangle', peak: 0.3, attack: 0.02, length: 1.3 }));
      burst(ctx, out, t, { f: 300, to: 2400, q: 0.6, peak: 0.22, attack: 0.7, length: 1.1 });
      break;
    case 'warning': for (const d of [0, 0.75]) horn(ctx, out, t + d, note(-5), 0.6); break;
    case 'siege':
      for (const d of [0, 0.3, 0.6, 0.75]) { tone(ctx, out, t + d, { f: 92, to: 44, peak: 0.85, length: 0.26 }); burst(ctx, out, t + d, { f: 260, q: 0.7, peak: 0.25, length: 0.09 }); }
      horn(ctx, out, t + 0.95, note(-3), 1.1);
      break;
    case 'peace': [7, 5, 2].forEach((s, i) => tone(ctx, out, t + i * 0.24, { f: note(s), type: 'triangle', peak: 0.24, attack: 0.03, length: 0.9 })); break;
  }
}

/** 짐승 뿔을 부는 듯한 낮은 소리 */
export function horn(ctx: BaseAudioContext, out: AudioNode, t: number, f: number, length: number): void {
  const low = ctx.createBiquadFilter();
  low.type = 'lowpass'; low.frequency.setValueAtTime(260, t); low.frequency.linearRampToValueAtTime(900, t + length * 0.4);
  low.connect(out);
  for (const d of [0.994, 1.006]) tone(ctx, low, t, { f: f * d * 2, type: 'sawtooth', peak: 0.26, attack: 0.09, length });
  tone(ctx, low, t, { f, type: 'triangle', peak: 0.3, attack: 0.09, length });
}

/** 공기를 가르는 소리 */
function whoosh(ctx: BaseAudioContext, out: AudioNode, t: number, from: number, to: number, length: number, peak: number): void {
  burst(ctx, out, t, { f: from, to, q: 1.1, peak, attack: length * 0.45, length });
}
/** 어긋난 배음을 겹쳐 만든 쇳소리 */
function ring(ctx: BaseAudioContext, out: AudioNode, t: number, parts: number[], peak: number, length: number): void {
  parts.forEach((f, i) => tone(ctx, out, t, { f: f * (0.98 + Math.random() * 0.04), peak: peak / (1 + i * 0.45), attack: 0.002, length: length / (1 + i * 0.35) }));
}
/** 목이 떨리는 소리. 톱니 파형의 크기를 rate(초당)로 떨게 한다. */
function throat(ctx: BaseAudioContext, out: AudioNode, t: number, from: number, to: number, length: number, peak: number, rate: number): void {
  const flutter = ctx.createGain(), wave = ctx.createOscillator(), depth = ctx.createGain(), low = ctx.createBiquadFilter();
  flutter.gain.value = 0.6; depth.gain.value = 0.4; wave.frequency.value = rate; low.type = 'lowpass'; low.frequency.value = 900; low.Q.value = 2;
  wave.connect(depth).connect(flutter.gain); wave.start(t); wave.stop(t + length + 0.05);
  low.connect(flutter).connect(out);
  for (const d of [1, 1.51]) tone(ctx, low, t, { f: from * d, to: to * d, type: 'sawtooth', peak: peak / d, attack: length * 0.2, length });
  burst(ctx, low, t, { f: 480, q: 0.8, peak: peak * 0.7, attack: length * 0.25, length });
}
function hoof(ctx: BaseAudioContext, out: AudioNode, t: number, f: number, peak: number): void {
  burst(ctx, out, t, { f, to: f * 0.5, q: 1.3, peak, length: 0.05 });
  tone(ctx, out, t, { f: f * 0.32, to: f * 0.16, type: 'triangle', peak: peak * 0.8, length: 0.08 });
}
/** 나무 축이 삐걱거리는 소리 */
function creak(ctx: BaseAudioContext, out: AudioNode, t: number, f: number, peak: number, length: number): void {
  const n = Math.max(3, Math.round(length / 0.03));
  for (let i = 0; i < n; i++) burst(ctx, out, t + (i * length) / n, { f: f * (1 + i * 0.05 + Math.random() * 0.05), q: 14, peak: peak * 6, length: 0.028 });
}
/** 모루를 두 번 두드린다. */
function anvil(ctx: BaseAudioContext, out: AudioNode, t: number): void {
  for (const d of [0, 0.15]) { ring(ctx, out, t + d, [1050, 1740, 2830], 0.15, 0.3); burst(ctx, out, t + d, { f: 2400, q: 1, peak: 0.3, length: 0.04 }); }
}
