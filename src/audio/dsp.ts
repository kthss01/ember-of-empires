// 소리의 재료. 파형을 숫자 배열로 계산한다. 브라우저 기능을 쓰지 않아 배경 작업자와 시험에서 똑같이 돈다.
// 모든 소리는 이 프로젝트에서 직접 합성한 것이다. 녹음이나 기존 곡의 가락은 쓰지 않는다.

/** 구워 두는 소리의 표본 수 (초당). 16kHz까지 담는다. */
export const RATE = 32000;
export type Wave = Float32Array;
export type Rnd = () => number;

/** 씨앗이 같으면 같은 소리가 나온다. */
export function seeded(seed: number): Rnd {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hashOf = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
export const blank = (seconds: number): Wave => new Float32Array(Math.ceil(seconds * RATE));
export const between = (r: Rnd, a: number, b: number): number => a + (b - a) * r();
export const dB = (v: number): number => 20 * Math.log10(Math.max(1e-9, v));
export const fromDb = (d: number): number => 10 ** (d / 20);

/** hit 탁 치고 사라짐, hump 부풀었다 사라짐, hold 이어지다 끝남 */
type Shape = 'hit' | 'hump' | 'hold';
interface Span { /** 시작 (초) */ t?: number; len: number; gain: number; /** 커지는 데 걸리는 초 */ attack?: number; shape?: Shape; /** hold가 사라지는 초 */ release?: number }

/** i번째 표본의 크기를 주는 함수. 시작과 끝은 늘 0이라 튀지 않는다. */
function curve(o: Span, n: number): (i: number) => number {
  const at = shape(o, n);
  let block = -1, from = 0, slope = 0; // 여덟 표본마다 세고 사이는 곧게 잇는다.
  return i => { const b = i >> 3; if (b !== block) { block = b; from = at(b * 8); slope = (at(Math.min(n, b * 8 + 8)) - from) / 8; } return from + slope * (i & 7); };
}
function shape(o: Span, n: number): (i: number) => number {
  const a = Math.max(8, Math.min(n - 1, Math.round((o.attack ?? 0.0008) * RATE)));
  if (o.shape === 'hump') return i => { const x = i < a ? i / a : (n - i) / (n - a), s = Math.sin((Math.PI / 2) * x); return s * s; };
  if (o.shape === 'hold') { const e = Math.max(8, Math.min(n - a, Math.round((o.release ?? 0.05) * RATE))); return i => { const x = i < a ? i / a : i > n - e ? (n - i) / e : 1; return x * x * (3 - 2 * x); }; }
  const k = -6.9 / Math.max(1, n - a), tail = Math.max(1, Math.round(n * 0.08));
  return i => (i < a ? 0.5 - 0.5 * Math.cos((Math.PI * i) / a) : Math.exp(k * (i - a)) * (i > n - tail ? (n - i) / tail : 1));
}
const bounds = (out: Wave, o: Span): [number, number] => { const at = Math.max(0, Math.round((o.t ?? 0) * RATE)); return [at, Math.max(0, Math.min(out.length - at, Math.round(o.len * RATE)))]; };

/** 걸러 낸 잡음. 바람, 마찰, 부딪히는 순간의 소리에 쓴다. gain은 걸러 낸 뒤의 크기에 가깝다. */
export function hiss(out: Wave, r: Rnd, o: Span & { f: number; to?: number; q?: number; kind?: 'band' | 'low' | 'high' }): void {
  const [at, n] = bounds(out, o), env = curve(o, n), kind = o.kind ?? 'band', k = 1 / (o.q ?? 1), ratio = (o.to ?? o.f) / o.f;
  let s1 = 0, s2 = 0, a1 = 0, a2 = 0, a3 = 0, level = 0;
  for (let i = 0; i < n; i++) {
    if (i === 0 || (ratio !== 1 && i % 24 === 0)) {
      const f = Math.min(RATE * 0.46, o.f * ratio ** (i / n)), g = Math.tan((Math.PI * f) / RATE);
      a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2;
      level = o.gain * (kind === 'band' ? k * Math.min(9, Math.sqrt(RATE / (Math.PI * f * k))) : kind === 'low' ? Math.min(9, Math.sqrt(RATE / (Math.PI * f))) : 1.2);
    }
    const x = r() * 2 - 1, v3 = x - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3;
    s1 = 2 * v1 - s1; s2 = 2 * v2 - s2;
    out[at + i] += (kind === 'band' ? v1 : kind === 'low' ? v2 : x - k * v1 - v2) * level * env(i);
  }
}

/** 두드린 물체의 울림: [높이, 크기, 사라지는 초]를 겹친다. */
export function ring(out: Wave, parts: readonly (readonly [number, number, number])[], o: { t?: number; gain: number; tune?: number; long?: number }): void {
  const at = Math.round((o.t ?? 0) * RATE);
  for (const [f0, amp, sec] of parts) {
    const f = f0 * (o.tune ?? 1), d = sec * (o.long ?? 1);
    if (f > RATE * 0.44) continue;
    const w = (2 * Math.PI * f) / RATE, k = Math.exp(-6.9 / (d * RATE)), c = 2 * k * Math.cos(w), k2 = k * k, n = Math.min(out.length - at, Math.ceil(d * 1.15 * RATE));
    let y1 = 0, y0 = 0; // 사인으로 시작해 튀지 않는다.
    for (let i = 0; i < n; i++) {
      const y = i === 0 ? 0 : i === 1 ? amp * o.gain * k * Math.sin(w) : c * y1 - k2 * y0;
      y0 = y1; y1 = y; out[at + i] += y;
    }
  }
}

const SINES = Float32Array.from({ length: 4098 }, (_, i) => Math.sin((2 * Math.PI * i) / 4096));
/** p는 한 바퀴를 1로 센 자리 0~1 */
const sine = (p: number): number => { const x = p * 4096, k = x | 0; return SINES[k] + (SINES[k + 1] - SINES[k]) * (x - k); };
type Osc = 'sine' | 'tri' | 'saw' | 'pulse';
/** 높이가 미끄러지는 떨림. saw와 pulse는 거친 배음이 새지 않게 모서리를 다듬는다. */
export function tone(out: Wave, o: Span & { f: number; to?: number; wave?: Osc; /** 떨림: 초당 횟수와 깊이(비율) */ vib?: [number, number]; /** 크기의 떨림: 초당 횟수와 깊이 */ trem?: [number, number]; /** 높이가 to에 닿는 때 (비율) */ bend?: number }): void {
  const [at, n] = bounds(out, o), env = curve(o, n), ratio = Math.log((o.to ?? o.f) / o.f), bend = (o.bend ?? 1) * n, wave = o.wave ?? 'sine';
  const [vr, vd] = o.vib ?? [0, 0], [tr, td] = o.trem ?? [0, 0];
  let p = 0, f = o.f;
  const fix = (x: number, d: number): number => { if (x < d) { x /= d; return x + x - x * x - 1; } if (x > 1 - d) { x = (x - 1) / d; return x * x + x + x + 1; } return 0; };
  for (let i = 0; i < n; i++) {
    if (i % 8 === 0) f = o.f * Math.exp(ratio * Math.min(1, i / bend)) * (vd ? 1 + vd * sine(((vr * i) / RATE) % 1) * Math.min(1, i / (0.25 * RATE)) : 1);
    const d = Math.min(0.45, f / RATE);
    let y: number;
    if (wave === 'sine') y = sine(p);
    else if (wave === 'tri') { const x = p < 0.25 ? p : p < 0.75 ? 0.5 - p : p - 1; y = 4 * x; }
    else if (wave === 'saw') y = 1 - 2 * p + fix(p, d);
    else { const q = (p + 0.5) % 1; y = (p < 0.5 ? 1 : -1) + fix(p, d) - fix(q, d); }
    out[at + i] += y * o.gain * env(i) * (td ? 1 - td * (0.5 + 0.5 * sine(((tr * i) / RATE) % 1)) : 1);
    p += d; if (p >= 1) p -= 1;
  }
}

/** 뜯은 줄. bright는 처음의 밝기 0~1, hold는 울림이 남는 초 */
export function pluck(out: Wave, r: Rnd, o: { t?: number; f: number; gain: number; bright: number; hold: number; /** 줄의 어디를 뜯는가 0~0.5 */ spot?: number }): void {
  const at = Math.round((o.t ?? 0) * RATE), period = RATE / o.f, soft = 0.5 - 0.42 * o.bright, whole = Math.floor(period - soft - 0.3), frac = period - soft - whole, c = (1 - frac) / (1 + frac);
  const line = new Float32Array(whole), keep = Math.exp(-6.9 / (o.f * o.hold)), gap = Math.max(1, Math.round(whole * (o.spot ?? 0.18)));
  let low = 0, sum = 0;
  const raw = Float32Array.from({ length: whole }, () => { low += (r() * 2 - 1 - low) * (0.12 + 0.8 * o.bright); return low; });
  for (let i = 0; i < whole; i++) { line[i] = raw[i] - raw[(i + gap) % whole]; sum += line[i] ** 2; }
  const scale = o.gain / Math.max(1e-6, Math.sqrt(sum / whole)) / 2.2;
  let x1 = 0, ap = 0, prev = 0, j = 0;
  for (let i = 0; at + i < out.length; i++) {
    const x = line[j], y = (x * (1 - soft) + x1 * soft) * keep;
    x1 = x;
    const z = c * (y - ap) + prev; prev = y; ap = z; // 표본보다 짧은 어긋남을 맞춰 음이 틀리지 않게 한다.
    line[j] = z; j = (j + 1) % whole;
    out[at + i] += x * scale * Math.min(1, i / 40);
  }
}

/** 목소리와 짐승의 울음. 목청의 떨림을 입 모양(울림 높이 셋)으로 거른다. pitch는 고르게 나눈 때마다의 높이다. */
export function throat(out: Wave, r: Rnd, o: Span & { pitch: number[]; mouth: [number, number, number][]; /** 숨 섞임 0~1 */ breath: number; /** 거친 정도 0~1 */ rough: number; /** 그르렁거림: 초당 횟수와 깊이 */ purr?: [number, number] }): void {
  const [at, n] = bounds(out, o), env = curve(o, n), raw = new Float32Array(n);
  let p = 0, shake = 0, drift = 1;
  for (let i = 0; i < n; i++) {
    if (i % 32 === 0) { shake += (r() * 2 - 1 - shake) * 0.3; const x = (i / n) * (o.pitch.length - 1), k = Math.min(o.pitch.length - 2, Math.floor(x)); drift = (o.pitch.length < 2 ? o.pitch[0] : o.pitch[k] * (o.pitch[k + 1] / o.pitch[k]) ** (x - k)) * (1 + shake * 0.12 * o.rough); }
    p += drift / RATE; if (p >= 1) p -= 1;
    const pulse = p < 0.62 ? Math.sin((Math.PI * p) / 0.62) ** 2 * (1 - p) * 2 - 0.36 : -0.36;
    raw[i] = (pulse * (1 - o.breath) + (r() * 2 - 1) * o.breath * 0.7) * env(i) * (o.purr ? 1 - o.purr[1] * (0.5 + 0.5 * Math.sin((2 * Math.PI * o.purr[0] * i) / RATE + shake)) : 1);
  }
  for (const [f, q, g] of o.mouth) { const y = pass(raw, 'band', f, q); for (let i = 0; i < n; i++) out[at + i] += y[i] * g * o.gain * 2; }
}

/** 배열 전체를 거른 새 배열 */
export function pass(x: Wave, kind: 'band' | 'low' | 'high', f: number, q = 0.7): Wave {
  const out = new Float32Array(x.length), g = Math.tan((Math.PI * Math.min(RATE * 0.46, f)) / RATE), k = 1 / q, a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2;
  let s1 = 0, s2 = 0;
  for (let i = 0; i < x.length; i++) { const v3 = x[i] - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3; s1 = 2 * v1 - s1; s2 = 2 * v2 - s2; out[i] = kind === 'band' ? v1 * k : kind === 'low' ? v2 : x[i] - k * v1 - v2; }
  return out;
}
/** 작은 소리를 여러 번 흩뿌린다. 부스러기, 불똥, 빗방울에 쓴다. */
export function scatter(r: Rnd, count: number, from: number, span: number, put: (t: number, k: number) => void): void { for (let i = 0; i < count; i++) put(from + span * r(), i / count); }

// ---------- 마무리와 재기 ----------

export const peakOf = (x: Wave): number => { let m = 0; for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > m) m = a; } return m; };
/** 귀가 느끼는 크기에 가깝게 잰다. 낮은 소리는 덜, 2kHz 위는 더 크게 치고 가장 큰 50ms의 평균을 dB로 준다. whole이면 전체 평균 */
export function loudness(x: Wave, whole = false, rate = RATE): number {
  const a = Math.exp((-2 * Math.PI * 140) / rate), b = Math.exp((-2 * Math.PI * 1500) / rate), size = Math.round(rate * 0.05), n = Math.max(1, Math.ceil(x.length / size)), sums = new Float64Array(n);
  let h = 0, h2 = 0, last = 0, lastH = 0;
  for (let i = 0; i < x.length; i++) { h = a * (h + x[i] - last); last = x[i]; h2 = b * (h2 + h - lastH); lastH = h; const y = h + 0.6 * h2; sums[(i / size) | 0] += y * y; }
  let best = 0, all = 0;
  for (const s of sums) { best = Math.max(best, s); all += s; }
  return 10 * Math.log10(Math.max(1e-12, whole ? all / x.length : best / size));
}
/** 들리지 않는 낮은 흔들림을 걷고, 뒤의 조용한 곳을 잘라 내고, 크기를 맞춘다. 0.75를 넘는 곳은 둥글게 눌러 1을 넘지 않는다. */
export function finish(x: Wave, loud: number): Wave {
  const k = Math.exp((-2 * Math.PI * 22) / RATE);
  let h = 0, last = 0;
  for (let i = 0; i < x.length; i++) { h = k * (h + x[i] - last); last = x[i]; x[i] = h; }
  const quiet = peakOf(x) * 0.0012;
  let end = x.length;
  while (end > 64 && Math.abs(x[end - 1]) < quiet) end--;
  const y = x.slice(0, Math.min(x.length, end + 200)), fade = Math.min(400, y.length >> 2);
  for (let i = 0; i < fade; i++) y[y.length - 1 - i] *= i / fade;
  for (let i = 0; i < 12; i++) y[i] *= i / 12;
  const g = fromDb(loud - loudness(y));
  for (let i = 0; i < y.length; i++) { const v = y[i] * g, a = Math.abs(v); y[i] = a > 0.75 ? Math.sign(v) * (0.75 + 0.22 * Math.tanh((a - 0.75) / 0.22)) : v; }
  return y;
}
/** 이어 틀어도 이음매가 들리지 않게 뒤를 앞에 녹인다. 이음매만큼 짧아진다. */
export function loop(x: Wave, blend: number, loud: number): Wave {
  const y0 = pass(x, 'high', 25), m = Math.round(blend * RATE), n = x.length - m, y = y0.slice(0, n);
  for (let i = 0; i < m; i++) { const a = (Math.PI / 2) * (i / m); y[i] = y0[i] * Math.sin(a) + y0[n + i] * Math.cos(a); }
  const g = Math.min(fromDb(loud - loudness(y, true)), 0.95 / peakOf(y));
  for (let i = 0; i < n; i++) y[i] *= g;
  return y;
}
/** 앞쪽부터 겹쳐 견줘 소리의 높이(Hz)를 잰다. 시험과 확인 화면에서 쓴다. */
export function pitchOf(x: Wave, near: number, from = 0.12, rate = RATE): number {
  const at = Math.round(from * rate), size = Math.min(x.length - at - 1, Math.round(Math.max(0.12, 24 / near) * rate)), lo = Math.floor(rate / near / 1.12), hi = Math.ceil((rate / near) * 1.12);
  const score = (lag: number): number => { let s = 0, a = 0, b = 0; for (let i = 0; i < size - hi - 2; i++) { const p = x[at + i], q = x[at + i + lag]; s += p * q; a += p * p; b += q * q; } return s / Math.sqrt(a * b + 1e-12); };
  let best = lo, top = -2;
  for (let l = lo; l <= hi; l++) { const s = score(l); if (s > top) { top = s; best = l; } }
  const a = score(best - 1), c = score(best + 1), d = a - 2 * top + c;
  return rate / (best + (Math.abs(d) > 1e-9 ? (0.5 * (a - c)) / d : 0));
}
