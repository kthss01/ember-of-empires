import { between, blank, finish, hashOf, hiss, pluck, RATE, ring, scatter, seeded, throat, tone, type Rnd, type Wave } from './dsp';

// 효과음의 목록과 만드는 법. 무기와 재질처럼 곱해지는 것은 이름도 곱해서 짓는다: hit.blade.iron
export const ARMS = ['blade', 'spear', 'cleaver', 'maul', 'arrow', 'bullet', 'butt', 'bite', 'sling'] as const;
export const MATTERS = ['flesh', 'hide', 'iron', 'wood', 'stone'] as const;
export const FLOORS = ['grass', 'leaf', 'sand', 'stone', 'wood', 'water'] as const;
export const SWINGS = ['blade', 'spear', 'cleaver', 'maul', 'club'] as const;
export const WORKS = ['plank', 'brick', 'cloth', 'leather', 'bronze', 'steel', 'powder'] as const;
/** 때리는 것, 맞는 것의 재질, 발밑, 휘두르는 것, 가공하는 재료 */
export type Arm = (typeof ARMS)[number];
export type Matter = (typeof MATTERS)[number];
export type Floor = (typeof FLOORS)[number];
export type Swing = (typeof SWINGS)[number];
export type Work = (typeof WORKS)[number];

type Plain =
  | 'dig.wood' | 'dig.stone' | 'dig.ore' | 'dig.gem' | 'dig.leaf' | 'dig.flesh'
  | 'build.earth' | 'build.frame' | 'build.wall' | 'build.roof' | 'build.plank' | 'build.brick' | 'build.finish' | 'stage.ground' | 'stage.wall' | 'stage' | 'complete' | 'collapse' | 'place'
  | 'parry' | 'break' | 'crit' | 'kill' | 'hurt' | 'dodge' | 'stagger' | 'fall'
  | 'draw' | 'taut' | 'loose' | 'whiz' | 'gun' | 'gun.rifle' | 'gun.pistol' | 'gun.shotgun' | 'gun.auto' | 'gun.machine' | 'gun.sniper' | 'mag.out' | 'mag.in' | 'shell' | 'bolt' | 'pump' | 'bullet.ground' | 'bullet.wood' | 'bullet.stone' | 'bullet.metal' | 'powder' | 'rod' | 'cock' | 'empty' | 'throw' | 'land.arrow' | 'land.stone' | 'fire' | 'boom'
  | 'rush' | 'spin' | 'slam' | 'shout' | 'gust' | 'whet'
  | 'wolf.growl' | 'wolf.bite' | 'wolf.yelp' | 'wolf.howl' | 'boar.grunt' | 'boar.charge' | 'boar.squeal' | 'deer.call' | 'deer.patter' | 'raider.cry' | 'raider.hurt' | 'chief.roar'
  | 'neigh' | 'snort' | 'motor.start' | 'motor.stop' | 'steam.vent' | 'crash' | 'skid' | 'haul' | 'heave' | 'ram' | 'crank' | 'latch' | 'mount' | 'unmount'
  | 'anvil' | 'equip' | 'refined' | 'brew' | 'cook' | 'eat' | 'drink' | 'coin' | 'stored' | 'beat' | 'heal'
  | 'select' | 'order' | 'deny' | 'attacked' | 'swell';
export type Sfx = Plain | `hit.${Arm}.${Matter}` | `block.${Arm}.${'wood' | 'iron'}` | `raise.${Swing}` | `swing.${Swing}` | `step.${Floor}` | `hoof.${Floor}` | `gallop.${Floor}` | `work.${Work}`;

export interface Recipe {
  make: (r: Rnd, v: number) => Wave;
  /** 크기 (dB). 귀가 느끼는 크기에 가깝게 맞춘다. */
  loud: number;
  /** 서로 조금씩 다른 것을 몇 벌 구워 둘지 */
  takes: number;
  /** 이 간격(초)보다 자주 울리지 않는다. */
  gap: number;
  /** 자리가 모자랄 때 남기는 순서. 클수록 끝까지 남는다. */
  rank: number;
  /** 틀 때마다 흔드는 높이의 폭 */
  sway: number;
  kind: string;
}
const BOOK = new Map<Sfx, Recipe>();
const put = (kind: string, name: Sfx, loud: number, seconds: number, make: (out: Wave, r: Rnd, v: number) => void, o: Partial<Pick<Recipe, 'takes' | 'gap' | 'rank' | 'sway'>> = {}): void => {
  BOOK.set(name, { kind, loud, takes: 3, gap: 0.03, rank: 2, sway: 0.05, ...o, make: (r, v) => { const out = blank(seconds); make(out, r, v); return finish(out, loud); } });
};
export const recipe = (name: Sfx): Recipe => BOOK.get(name)!;
export const sfxNames = (): Sfx[] => [...BOOK.keys()];
/** 이 소리의 v번째 벌을 만든다. 언제 만들어도 같다. */
export const bakeSfx = (name: Sfx, v: number): Wave => recipe(name).make(seeded(hashOf(name) + v * 7919), v);

// ---------- 되풀이해 쓰는 조각 ----------

const whoosh = (out: Wave, r: Rnd, t: number, len: number, from: number, to: number, gain: number, peak = 0.5): void => {
  hiss(out, r, { t, len, f: from, to, q: 1.3, gain, attack: len * peak, shape: 'hump' });
  hiss(out, r, { t, len: len * 0.9, f: from * 0.45, to: to * 0.5, q: 0.8, gain: gain * 0.6, attack: len * peak, shape: 'hump' });
};
const thump = (out: Wave, t: number, f: number, len: number, gain: number): void => tone(out, { t, len, f: f * 1.9, to: f * 0.7, bend: 0.5, gain, attack: 0.0025 });
const click = (out: Wave, r: Rnd, t: number, f: number, gain: number, len = 0.012): void => hiss(out, r, { t, len, f, q: 1.4, gain });
/** 나무 축이나 줄이 삐걱거리는 소리. 붙었다 미끄러졌다 하는 짧은 틱을 잇는다. */
const creak = (out: Wave, r: Rnd, t: number, len: number, f: number, gain: number, rise = 1.3): void => {
  for (let x = 0; x < len;) { const k = x / len; ring(out, [[f * (1 + (rise - 1) * k) * between(r, 0.97, 1.03), 1, 0.03], [f * 2.3 * (1 + (rise - 1) * k), 0.5, 0.02]], { t: t + x, gain: gain * Math.sin(Math.PI * Math.min(0.98, k + 0.08)) }); x += between(r, 0.011, 0.026); }
};
/** 천과 가죽이 스치는 소리 */
const rustle = (out: Wave, r: Rnd, t: number, len: number, gain: number, f = 2300): void => { for (let i = 0; i < 3; i++) hiss(out, r, { t: t + (i * len) / 4, len: len / 2, f: f * between(r, 0.7, 1.3), q: 0.8, gain: gain * between(r, 0.5, 1), attack: len / 6, shape: 'hump' }); };
/** 쇠의 울림. 배음을 어긋나게 쌓는다. */
const METAL = [1, 1.483, 2.09, 2.56, 3.41, 4.18, 5.3];
const clang = (out: Wave, r: Rnd, t: number, f: number, gain: number, long: number): void => ring(out, METAL.map((m, i) => [f * m * between(r, 0.985, 1.015), 1 / (1 + i * 0.5), long / (1 + i * 0.4)] as const), { t, gain });

// ---------- 무기마다, 재질마다 ----------

/** 때리는 것: 날카로움(높은 소리의 높이와 크기), 무게(낮은 소리의 높이와 크기), 길이, 쇠날의 울림 */
const ARM: Record<Arm, { f: number; edge: number; low: number; heft: number; len: number; blade: number }> = {
  blade: { f: 4300, edge: 0.75, low: 92, heft: 0.5, len: 0.085, blade: 0.13 },
  spear: { f: 2900, edge: 0.62, low: 104, heft: 0.45, len: 0.06, blade: 0.06 },
  cleaver: { f: 2300, edge: 0.8, low: 70, heft: 0.85, len: 0.11, blade: 0.1 },
  maul: { f: 900, edge: 0.5, low: 47, heft: 1.35, len: 0.17, blade: 0 },
  arrow: { f: 3400, edge: 0.5, low: 128, heft: 0.32, len: 0.045, blade: 0 },
  bullet: { f: 5200, edge: 1.1, low: 82, heft: 0.7, len: 0.05, blade: 0 },
  butt: { f: 1200, edge: 0.4, low: 78, heft: 0.8, len: 0.09, blade: 0 },
  bite: { f: 1900, edge: 0.55, low: 110, heft: 0.4, len: 0.06, blade: 0 },
  sling: { f: 1700, edge: 0.55, low: 118, heft: 0.45, len: 0.05, blade: 0 },
};
/** 맞는 것의 재질이 내는 소리. k는 무게, m은 무거울수록 낮아지는 높이 */
const BODY: Record<Matter, (out: Wave, r: Rnd, k: number, m: number) => void> = {
  flesh: (out, r, k) => { hiss(out, r, { t: 0.004, len: 0.1 + k * 0.05, f: 620, to: 260, q: 0.8, kind: 'low', gain: 0.55 }); scatter(r, 5, 0.012, 0.06, t => click(out, r, t, between(r, 700, 1500), 0.22, 0.02)); },
  hide: (out, r, k, m) => { hiss(out, r, { len: 0.07, f: 1050 * m, to: 520, q: 1.5, gain: 0.7 }); ring(out, [[232, 1, 0.07], [388, 0.7, 0.05], [610, 0.4, 0.035]], { tune: m, gain: 0.4 + k * 0.2 }); hiss(out, r, { t: 0.05, len: 0.09, f: 1900, q: 1, gain: 0.14, attack: 0.03, shape: 'hump' }); },
  iron: (out, r, k, m) => { click(out, r, 0, 5600, 0.9, 0.016); clang(out, r, 0, between(r, 690, 790) * m, 0.34, 0.34 + k * 0.12); ring(out, [[318, 1, 0.09], [505, 0.6, 0.06]], { tune: m, gain: 0.4 }); },
  wood: (out, r, k, m) => { ring(out, [[246, 1, 0.1], [518, 0.8, 0.07], [873, 0.55, 0.05], [1420, 0.35, 0.03]], { tune: m * between(r, 0.94, 1.06), gain: 0.75 }); scatter(r, 3 + Math.round(k * 4), 0.02, 0.1, t => click(out, r, t, between(r, 1500, 3400), 0.2, 0.014)); },
  stone: (out, r, k, m) => { hiss(out, r, { len: 0.03, f: 3300 * m, q: 0.8, gain: 1 }); ring(out, [[905, 1, 0.045], [1437, 0.8, 0.035], [2216, 0.6, 0.028], [3130, 0.4, 0.02]], { tune: m * between(r, 0.95, 1.05), gain: 0.5 }); scatter(r, 5 + Math.round(k * 6), 0.03, 0.2, (t, x) => click(out, r, t, between(r, 1800, 4600), 0.3 * (1 - x * 0.7), 0.012)); },
};
for (const arm of ARMS) for (const matter of MATTERS) {
  const a = ARM[arm], heavy = arm === 'maul' ? 0.68 : arm === 'cleaver' || arm === 'butt' ? 0.86 : arm === 'arrow' || arm === 'bullet' ? 1.18 : 1;
  put('맞기', `hit.${arm}.${matter}`, arm === 'maul' ? -14 : arm === 'arrow' || arm === 'sling' ? -18 : arm === 'cleaver' || arm === 'bullet' ? -15 : -16, 0.75, (out, r) => {
    const soft = matter === 'flesh' ? 0.75 : matter === 'hide' ? 0.6 : 0.42;
    hiss(out, r, { len: a.len, f: a.f * between(r, 0.9, 1.1), to: a.f * 0.35, q: 1.1, gain: a.edge * soft });
    thump(out, 0, a.low * between(r, 0.94, 1.06), 0.1 + a.heft * 0.1, a.heft * (matter === 'iron' || matter === 'stone' ? 0.8 : 1.1));
    BODY[matter](out, r, a.heft, heavy);
    if (a.blade) ring(out, [[2140, 1, 0.14], [3390, 0.7, 0.1], [5210, 0.4, 0.07]], { tune: between(r, 0.96, 1.04) * (arm === 'cleaver' ? 0.72 : 1), gain: a.blade * (matter === 'iron' || matter === 'stone' ? 1.8 : 0.7) });
    if (arm === 'arrow' && matter !== 'flesh') tone(out, { t: 0.01, len: 0.2, f: 176 * between(r, 0.92, 1.08), wave: 'tri', gain: 0.32, trem: [44, 0.9] }); // 꽂힌 화살대가 떤다.
    if (arm === 'bullet' && (matter === 'iron' || matter === 'stone')) tone(out, { t: 0.02, len: 0.42, f: between(r, 2500, 3300), to: 1150, gain: 0.16, attack: 0.02, trem: [31, 0.5] }); // 튕겨 나가는 소리
    if (arm === 'bite') { click(out, r, 0.055, 2500, 0.6, 0.02); hiss(out, r, { t: 0.05, len: 0.12, f: 700, q: 0.8, gain: 0.25, attack: 0.05, shape: 'hump' }); }
  }, { gap: 0.045, rank: 4 });
}
for (const arm of ARMS) for (const guard of ['wood', 'iron'] as const) {
  const a = ARM[arm];
  put('막기', `block.${arm}.${guard}`, -15, 0.8, (out, r) => { // 방패 속의 빈 울림이 길어 맞는 소리와 구분된다.
    hiss(out, r, { len: a.len * 0.7, f: a.f * 0.8, to: 700, q: 1, gain: a.edge * 0.5 });
    thump(out, 0, 74 + a.low * 0.35, 0.17, 0.75 + a.heft * 0.3);
    if (guard === 'wood') { ring(out, [[164, 1, 0.17], [292, 0.8, 0.12], [447, 0.55, 0.09], [760, 0.35, 0.05]], { tune: between(r, 0.95, 1.05), gain: 0.9 }); hiss(out, r, { len: 0.06, f: 900, q: 1.4, gain: 0.5 }); }
    else { ring(out, [[196, 1, 0.16], [331, 0.7, 0.12]], { gain: 0.6 }); clang(out, r, 0, between(r, 505, 560), 0.3, 0.5); click(out, r, 0, 4800, 0.6); }
    if (a.blade) ring(out, [[2900, 1, 0.12], [4400, 0.6, 0.08]], { tune: between(r, 0.95, 1.05), gain: a.blade * 1.5 });
  }, { gap: 0.045, rank: 5 });
}
/** 휘두르기: 가를 때의 높이와 길이. 무거울수록 낮고 길다. */
const SWISH: Record<Swing, [number, number, number]> = { blade: [1500, 3900, 0.17], spear: [2500, 4700, 0.12], cleaver: [850, 2500, 0.24], maul: [380, 1250, 0.34], club: [700, 1700, 0.24] };
for (const w of SWINGS) {
  const [from, to, len] = SWISH[w], big = w === 'maul' ? 1 : w === 'cleaver' ? 0.7 : 0.35;
  put('휘두르기', `swing.${w}`, -23 + big * 4, len + 0.12, (out, r) => {
    whoosh(out, r, 0, len * between(r, 0.92, 1.1), from * between(r, 0.92, 1.1), to, 1, 0.55);
    if (w === 'blade' || w === 'spear') tone(out, { t: len * 0.3, len: len * 0.8, f: 2700, to: 3300, gain: 0.05, attack: 0.04, shape: 'hump' }); // 얇은 날이 우는 소리
    if (big > 0.6) hiss(out, r, { len, f: 160, to: 320, q: 0.9, gain: big * 0.8, attack: len * 0.55, shape: 'hump' });
  });
  put('치켜들기', `raise.${w}`, -31 + big * 3, 0.32, (out, r) => {
    rustle(out, r, 0, 0.2, 0.7, w === 'maul' ? 1500 : 2300); hiss(out, r, { t: 0.02, len: 0.14, f: from * 0.8, to: from * 0.5, q: 1, gain: 0.35, attack: 0.07, shape: 'hump' });
    if (w === 'blade') { hiss(out, r, { t: 0.03, len: 0.12, f: 5200, to: 7600, q: 4, gain: 0.3, attack: 0.05, shape: 'hump' }); ring(out, [[3100, 1, 0.1], [4720, 0.6, 0.07]], { t: 0.09, gain: 0.06 }); }
    else { ring(out, [[210, 1, 0.05], [430, 0.6, 0.03]], { t: 0.05, gain: 0.25 + big * 0.3 }); if (big > 0.6) creak(out, r, 0.04, 0.12, 330, 0.14); }
  }, { rank: 1 });
}

// ---------- 발밑 ----------

const TREAD: Record<Floor, (out: Wave, r: Rnd, t: number, k: number) => void> = {
  grass: (out, r, t, k) => { hiss(out, r, { t, len: 0.07, f: 420, to: 200, kind: 'low', gain: 0.7 * k }); hiss(out, r, { t: t + 0.012, len: 0.09, f: between(r, 2600, 3600), q: 0.7, gain: 0.3, attack: 0.03, shape: 'hump' }); },
  leaf: (out, r, t, k) => { hiss(out, r, { t, len: 0.06, f: 360, kind: 'low', gain: 0.6 * k }); scatter(r, 7, t + 0.004, 0.1, x => click(out, r, x, between(r, 2200, 5600), 0.35, 0.013)); },
  sand: (out, r, t, k) => { hiss(out, r, { t, len: 0.12, f: 1700, to: 850, q: 0.6, gain: 0.55, attack: 0.03, shape: 'hump' }); hiss(out, r, { t, len: 0.07, f: 260, kind: 'low', gain: 0.5 * k }); },
  stone: (out, r, t, k) => { click(out, r, t, 2700, 0.55, 0.014); ring(out, [[610, 1, 0.022], [1180, 0.6, 0.016]], { t, tune: between(r, 0.9, 1.1), gain: 0.6 * k }); hiss(out, r, { t: t + 0.035, len: 0.06, f: 3400, q: 0.8, gain: 0.16, attack: 0.02, shape: 'hump' }); },
  wood: (out, r, t, k) => { ring(out, [[132, 1, 0.11], [251, 0.7, 0.07], [474, 0.4, 0.04]], { t, tune: between(r, 0.92, 1.08), gain: 0.9 * k }); click(out, r, t, 1300, 0.3, 0.02); if (r() < 0.3) creak(out, r, t + 0.04, 0.08, 420, 0.07); },
  water: (out, r, t, k) => { hiss(out, r, { t, len: 0.2, f: 900, to: 2300, q: 0.6, gain: 0.5, attack: 0.03, shape: 'hump' }); for (let i = 0; i < 5; i++) { const f = between(r, 480, 1150); tone(out, { t: t + 0.03 + r() * 0.17, len: 0.05, f, to: f * 1.7, gain: 0.3 * k, attack: 0.008 }); } },
};
const LOUD: Record<Floor, number> = { grass: -31, leaf: -29, sand: -31, stone: -28, wood: -27, water: -25 };
for (const f of FLOORS) {
  put('발소리', `step.${f}`, LOUD[f], 0.34, (out, r) => { TREAD[f](out, r, 0, 1); TREAD[f](out, r, between(r, 0.045, 0.065), 0.45); }, { takes: 5, gap: 0.11, rank: 1, sway: 0.09 });
  const hoof = (out: Wave, r: Rnd, t: number, k: number): void => { TREAD[f](out, r, t, 1.4 * k); if (f !== 'water') ring(out, [[f === 'stone' ? 720 : 340, 1, 0.03], [f === 'stone' ? 1510 : 610, 0.5, 0.02]], { t, tune: between(r, 0.93, 1.07), gain: 0.7 * k }); thump(out, t, 78, 0.07, 0.7 * k); };
  put('말', `hoof.${f}`, LOUD[f] + 6, 0.5, (out, r) => { for (const d of [0, between(r, 0.17, 0.2)]) hoof(out, r, d, 0.8); }, { gap: 0.14 });
  put('말', `gallop.${f}`, LOUD[f] + 9, 0.55, (out, r) => { for (const [d, k] of [[0, 0.7], [0.082, 0.75], [0.17, 1.1]]) hoof(out, r, d + between(r, 0, 0.012), k); }, { gap: 0.16 });
}

// ---------- 캐고 짓고 만들기 ----------

put('캐기', 'dig.wood', -17, 0.4, (out, r) => { hiss(out, r, { len: 0.05, f: 1900, to: 700, q: 1.2, gain: 0.8 }); ring(out, [[176, 1, 0.13], [365, 0.8, 0.08], [712, 0.5, 0.05]], { tune: between(r, 0.92, 1.08), gain: 1 }); scatter(r, 5, 0.03, 0.12, t => click(out, r, t, between(r, 1700, 3800), 0.22)); }, { gap: 0.09, takes: 4 });
put('캐기', 'dig.stone', -18, 0.5, (out, r) => { BODY.stone(out, r, 0.7, 0.95); clang(out, r, 0, 1650, 0.1, 0.16); thump(out, 0, 95, 0.08, 0.5); }, { gap: 0.09, takes: 4 });
put('캐기', 'dig.ore', -18, 0.7, (out, r) => { BODY.stone(out, r, 0.5, 1.1); clang(out, r, 0, between(r, 1180, 1290), 0.2, 0.45); }, { gap: 0.09, takes: 4 });
put('캐기', 'dig.gem', -20, 1, (out, r) => { BODY.stone(out, r, 0.2, 1.4); for (const [d, f] of [[0, 2093], [0.03, 2637], [0.075, 3520]]) ring(out, [[f, 1, 0.55], [f * 2.76, 0.3, 0.25]], { t: d, gain: 0.3 }); }, { gap: 0.09 });
put('캐기', 'dig.leaf', -25, 0.4, (out, r) => { rustle(out, r, 0, 0.18, 0.8, 3200); scatter(r, 6, 0.02, 0.14, t => click(out, r, t, between(r, 2500, 6000), 0.4)); if (r() < 0.6) ring(out, [[900, 1, 0.02]], { t: 0.1, gain: 0.5 }); }, { gap: 0.12, takes: 4 });
put('캐기', 'dig.flesh', -22, 0.4, (out, r) => { hiss(out, r, { len: 0.12, f: 2600, to: 1100, q: 1, gain: 0.5, attack: 0.05, shape: 'hump' }); BODY.flesh(out, r, 0.2, 1); }, { gap: 0.12 });
put('짓기', 'build.earth', -19, 0.5, (out, r) => { hiss(out, r, { len: 0.1, f: 1500, to: 600, q: 0.8, gain: 0.6 }); thump(out, 0, 66, 0.14, 0.9); scatter(r, 9, 0.08, 0.26, t => click(out, r, t, between(r, 500, 1900), 0.25, 0.02)); }, { gap: 0.09, takes: 4 });
put('짓기', 'build.frame', -17, 0.4, (out, r) => { ring(out, [[205, 1, 0.12], [421, 0.9, 0.08], [866, 0.5, 0.05]], { tune: between(r, 0.9, 1.1), gain: 1 }); click(out, r, 0, 2300, 0.8); }, { gap: 0.09, takes: 4 });
put('짓기', 'build.wall', -18, 0.5, (out, r) => { BODY.stone(out, r, 0.3, 0.78); thump(out, 0.005, 88, 0.12, 0.8); hiss(out, r, { t: 0.1, len: 0.2, f: 1900, to: 1200, q: 0.7, gain: 0.2, attack: 0.08, shape: 'hump' }); }, { gap: 0.09, takes: 4 });
put('짓기', 'build.roof', -18, 0.35, (out, r) => { for (const [d, k] of [[0, 1], [0.1, 0.6]]) { ring(out, [[640, 1, 0.05], [1190, 0.7, 0.035], [2050, 0.4, 0.02]], { t: d, tune: between(r, 0.95, 1.08), gain: 0.8 * k }); click(out, r, d, 3600, 0.5 * k); } }, { gap: 0.09, takes: 4 });
put('짓기', 'build.plank', -18, 0.45, (out, r) => { ring(out, [[318, 1, 0.09], [655, 0.8, 0.06], [1240, 0.4, 0.04]], { tune: between(r, 0.92, 1.08), gain: 1 }); click(out, r, 0, 3100, 0.7); click(out, r, 0.13, 2600, 0.25); }, { gap: 0.09, takes: 4 });
put('짓기', 'build.brick', -19, 0.55, (out, r) => { ring(out, [[1240, 1, 0.05], [1980, 0.6, 0.03]], { tune: between(r, 0.93, 1.07), gain: 0.7 }); thump(out, 0.004, 120, 0.08, 0.6); hiss(out, r, { t: 0.14, len: 0.26, f: 2600, to: 3900, q: 1.1, gain: 0.35, attack: 0.1, shape: 'hump' }); }, { gap: 0.09, takes: 4 }); // 벽돌을 놓고 흙손으로 긁는다.
put('짓기', 'build.finish', -22, 0.5, (out, r) => { for (const d of [0, 0.09, 0.17]) ring(out, [[1500, 1, 0.03], [2650, 0.5, 0.02]], { t: d, tune: between(r, 0.95, 1.06), gain: 0.6 }); hiss(out, r, { t: 0.2, len: 0.24, f: 3400, to: 5200, q: 0.9, gain: 0.35, attack: 0.09, shape: 'hump' }); }, { gap: 0.09, takes: 4 });
put('짓기', 'stage.ground', -17, 0.8, (out, r) => { for (const d of [0, 0.2, 0.4]) { thump(out, d, 60, 0.18, 1); hiss(out, r, { t: d, len: 0.1, f: 800, to: 300, kind: 'low', gain: 0.5 }); } }, { takes: 2, rank: 5 });
put('짓기', 'stage.wall', -17, 0.9, (out, r) => { BODY.stone(out, r, 0.8, 0.6); thump(out, 0, 64, 0.26, 1.1); scatter(r, 9, 0.12, 0.5, (t, k) => click(out, r, t, between(r, 900, 2400), 0.3 * (1 - k), 0.02)); }, { takes: 2, rank: 5 });
put('짓기', 'stage', -17, 0.7, (out, r) => { for (const d of [0, 0.14, 0.36]) { ring(out, [[188, 1, 0.14], [377, 0.7, 0.09]], { t: d, tune: between(r, 0.95, 1.1), gain: 0.9 }); click(out, r, d, 1900, 0.6); } creak(out, r, 0.16, 0.24, 260, 0.2); }, { takes: 2, rank: 5 });
put('짓기', 'complete', -15, 1.1, (out, r) => { thump(out, 0, 52, 0.4, 1.2); hiss(out, r, { len: 0.5, f: 700, to: 200, kind: 'low', gain: 0.5 }); for (const d of [0.02, 0.2]) ring(out, [[151, 1, 0.22], [302, 0.6, 0.13]], { t: d, gain: 0.7 }); scatter(r, 14, 0.1, 0.6, (t, k) => click(out, r, t, between(r, 1200, 3400), 0.18 * (1 - k))); }, { takes: 1, rank: 6 });
put('짓기', 'collapse', -11, 2.4, (out, r) => {
  thump(out, 0, 38, 0.8, 1.3); hiss(out, r, { len: 1.8, f: 900, to: 110, kind: 'low', gain: 0.8, attack: 0.03 }); creak(out, r, 0, 0.3, 170, 0.5, 0.7);
  scatter(r, 26, 0.05, 1.3, (t, k) => { const m = between(r, 0.6, 1.5) * (1 - k * 0.2); if (r() < 0.5) ring(out, [[230 * m, 1, 0.1], [495 * m, 0.7, 0.06]], { t, gain: 0.6 * (1 - k * 0.7) }); else click(out, r, t, 1700 * m, 0.7 * (1 - k * 0.7), 0.05); });
}, { takes: 2, gap: 0.2, rank: 7 });
put('짓기', 'place', -20, 0.4, (out, r) => { thump(out, 0, 70, 0.2, 1); hiss(out, r, { len: 0.12, f: 700, to: 300, q: 0.8, gain: 0.4 }); ring(out, [[300, 1, 0.06]], { t: 0.02, gain: 0.3 }); }, { takes: 2, rank: 6 });
const WORK: Record<Work, (out: Wave, r: Rnd) => void> = {
  plank: (out, r) => { for (let i = 0; i < 4; i++) hiss(out, r, { t: i * 0.2, len: 0.17, f: i % 2 ? 1500 : 2100, to: i % 2 ? 2100 : 1500, q: 2.4, gain: 0.7, attack: 0.07, shape: 'hump' }); }, // 톱질
  brick: (out, r) => { for (const d of [0, 0.28, 0.52]) { hiss(out, r, { t: d, len: 0.08, f: 700, to: 300, q: 0.8, gain: 0.8 }); thump(out, d, 105, 0.08, 0.6); } }, // 흙을 틀에 친다.
  cloth: (out, r) => { for (const d of [0, 0.34]) { ring(out, [[330, 1, 0.05], [690, 0.6, 0.03]], { t: d, gain: 0.8 }); hiss(out, r, { t: d + 0.07, len: 0.18, f: 2600, to: 3700, q: 1.6, gain: 0.25, attack: 0.09, shape: 'hump' }); ring(out, [[415, 1, 0.045]], { t: d + 0.24, gain: 0.5 }); } }, // 베틀
  leather: (out, r) => { for (const d of [0, 0.3, 0.58]) hiss(out, r, { t: d, len: 0.24, f: 950, to: 1500, q: 1.3, gain: 0.6, attack: 0.1, shape: 'hump' }); }, // 가죽을 민다.
  bronze: (out, r) => { hiss(out, r, { len: 0.9, f: 5200, to: 3200, q: 0.5, gain: 0.5, attack: 0.12 }); scatter(r, 8, 0, 0.7, t => tone(out, { t, len: 0.06, f: between(r, 260, 520), to: 700, gain: 0.25, attack: 0.01 })); }, // 쇳물을 붓는다.
  steel: (out, r) => { for (const [d, k] of [[0, 1], [0.24, 0.55], [0.42, 1]]) { clang(out, r, d, 940, 0.3 * k, 0.4); click(out, r, d, 3300, 0.8 * k); thump(out, d, 120, 0.06, 0.4 * k); } }, // 모루를 두드린다.
  powder: (out, r) => { for (let i = 0; i < 3; i++) hiss(out, r, { t: i * 0.26, len: 0.25, f: 1300, to: 900, q: 0.9, gain: 0.6, attack: 0.12, shape: 'hump' }); scatter(r, 12, 0, 0.75, t => click(out, r, t, between(r, 1600, 3000), 0.2)); }, // 절구로 간다.
};
for (const w of WORKS) put('가공', `work.${w}`, w === 'steel' ? -23 : -25, 1, WORK[w], { gap: 0.3, rank: 1 });
put('만들기', 'anvil', -17, 0.9, (out, r) => { for (const [d, k] of [[0, 0.8], [0.17, 1]]) { clang(out, r, d, 1040, 0.35 * k, 0.6); click(out, r, d, 3600, 0.9 * k); thump(out, d, 130, 0.06, 0.4); } }, { rank: 6 });
put('만들기', 'whet', -20, 0.6, (out, r) => { for (const d of [0, 0.24]) { hiss(out, r, { t: d, len: 0.2, f: 3900, to: 6400, q: 2.6, gain: 0.6, attack: 0.08, shape: 'hump' }); ring(out, [[2950, 1, 0.2], [4600, 0.5, 0.1]], { t: d + 0.1, gain: 0.08 }); } });
put('만들기', 'equip', -23, 0.5, (out, r) => { rustle(out, r, 0, 0.2, 0.8, 1500); ring(out, [[1210, 1, 0.09], [1990, 0.7, 0.06]], { t: 0.12, tune: between(r, 0.95, 1.05), gain: 0.25 }); click(out, r, 0.12, 2600, 0.5); creak(out, r, 0.18, 0.12, 700, 0.1); }, { rank: 5 });
put('만들기', 'refined', -23, 0.4, (out, r) => { ring(out, [[520, 1, 0.07], [1040, 0.6, 0.05]], { gain: 0.7 }); click(out, r, 0, 1500, 0.5); ring(out, [[1174.7, 1, 0.25]], { t: 0.05, gain: 0.25 }); }, { gap: 0.5, rank: 4, sway: 0.02 });
put('만들기', 'brew', -22, 0.7, (out, r) => { for (let i = 0; i < 7; i++) { const f = between(r, 260, 620); tone(out, { t: i * 0.075 + r() * 0.03, len: 0.08, f, to: f * 1.9, gain: 0.6, attack: 0.012 }); } ring(out, [[1870, 1, 0.12], [3240, 0.5, 0.08]], { t: 0.5, gain: 0.3 }); }, { takes: 2, rank: 5 });
put('만들기', 'cook', -23, 1.1, (out, r) => { hiss(out, r, { len: 1, f: 5600, q: 0.5, gain: 0.35, attack: 0.08 }); scatter(r, 16, 0, 0.8, (t, k) => click(out, r, t, between(r, 2600, 7000), 0.5 * (1 - k * 0.6))); }, { takes: 2, rank: 5 });
put('만들기', 'eat', -23, 0.6, (out, r) => { for (const d of [0, 0.17, 0.33]) { hiss(out, r, { t: d, len: 0.06, f: 1300, to: 700, q: 1.1, gain: 0.7 }); scatter(r, 3, d, 0.06, t => click(out, r, t, between(r, 1800, 3600), 0.35)); } }, { takes: 2, rank: 5 });
put('만들기', 'drink', -22, 0.6, (out, r) => { for (const d of [0, 0.16, 0.31]) { tone(out, { t: d, len: 0.1, f: 190 * between(r, 0.95, 1.08), to: 350, gain: 0.8, attack: 0.02 }); hiss(out, r, { t: d, len: 0.07, f: 800, q: 1.5, gain: 0.2, attack: 0.02 }); } }, { takes: 2, rank: 5 });
put('만들기', 'coin', -23, 0.7, (out, r) => { for (const d of [0, 0.055, 0.13, 0.17]) ring(out, [[3080, 1, 0.24], [4790, 0.8, 0.18], [6900, 0.5, 0.1]], { t: d + r() * 0.012, tune: between(r, 0.9, 1.12), gain: 0.35 }); }, { gap: 0.12, rank: 5 });
put('만들기', 'stored', -23, 0.4, (out, r) => { thump(out, 0, 86, 0.13, 0.9); hiss(out, r, { len: 0.1, f: 900, to: 450, q: 0.8, gain: 0.35 }); ring(out, [[440, 1, 0.06], [880, 0.6, 0.05]], { t: 0.06, gain: 0.35 }); }, { rank: 5, takes: 2 });
put('만들기', 'heal', -26, 1, (out, r) => { hiss(out, r, { len: 0.8, f: 2200, to: 5200, q: 1.2, gain: 0.2, attack: 0.4, shape: 'hump' }); for (const [d, f] of [[0, 587.3], [0.1, 880]]) ring(out, [[f, 1, 0.7], [f * 2, 0.2, 0.4]], { t: d, gain: 0.35 }); }, { takes: 1, gap: 0.25, sway: 0 });

// ---------- 싸움 ----------

put('싸움', 'parry', -12, 1.3, (out, r) => { click(out, r, 0, 6400, 1.3, 0.02); clang(out, r, 0, 1130, 0.42, 1); clang(out, r, 0.004, 1149, 0.3, 0.9); thump(out, 0, 120, 0.09, 0.7); hiss(out, r, { t: 0.02, len: 0.3, f: 6800, to: 4200, q: 3, gain: 0.2 }); }, { rank: 7, sway: 0.02 });
put('싸움', 'break', -13, 0.8, (out, r) => { for (const d of [0, 0.05, 0.11, 0.19]) { ring(out, [[190, 1, 0.12], [402, 0.8, 0.08], [933, 0.5, 0.04]], { t: d, tune: between(r, 0.8, 1.2), gain: 0.8 }); click(out, r, d, 2400, 0.8, 0.03); } thump(out, 0, 60, 0.3, 1.1); clang(out, r, 0, 410, 0.2, 0.4); }, { rank: 7, takes: 2 });
put('싸움', 'crit', -17, 0.6, (out, r) => { hiss(out, r, { len: 0.14, f: 6200, to: 1800, q: 1, gain: 0.7 }); ring(out, [[1760, 1, 0.3], [2637, 0.7, 0.25], [5274, 0.3, 0.12]], { gain: 0.3 }); thump(out, 0, 64, 0.16, 0.7); }, { rank: 6, takes: 2, sway: 0.02 });
put('싸움', 'kill', -15, 0.8, (out, r) => { thump(out, 0, 50, 0.3, 1.2); hiss(out, r, { t: 0.02, len: 0.25, f: 500, to: 150, kind: 'low', gain: 0.6 }); thump(out, 0.2, 62, 0.16, 0.6); rustle(out, r, 0.16, 0.25, 0.3, 1100); }, { rank: 6, takes: 2 });
put('싸움', 'fall', -22, 0.7, (out, r) => { thump(out, 0.05, 72, 0.14, 0.9); rustle(out, r, 0, 0.3, 0.5, 1200); hiss(out, r, { t: 0.06, len: 0.16, f: 500, kind: 'low', gain: 0.4 }); });
put('싸움', 'hurt', -12, 0.5, (out, r) => { thump(out, 0, 74, 0.2, 1.3); hiss(out, r, { len: 0.12, f: 820, to: 240, q: 0.8, gain: 1 }); tone(out, { len: 0.2, f: 150, to: 62, wave: 'saw', gain: 0.35 }); hiss(out, r, { t: 0.06, len: 0.2, f: 1250, to: 700, q: 1.6, gain: 0.2, attack: 0.06, shape: 'hump' }); }, { rank: 9, gap: 0.08 });
put('싸움', 'dodge', -24, 0.42, (out, r) => { whoosh(out, r, 0, 0.26, 420, 1500, 0.9, 0.4); rustle(out, r, 0.05, 0.24, 0.5, 1700); thump(out, 0.2, 82, 0.08, 0.4); });
put('싸움', 'stagger', -20, 0.5, (out, r) => { for (const d of [0, 0.13]) { hiss(out, r, { t: d, len: 0.12, f: 900, to: 350, q: 0.8, gain: 0.6 }); thump(out, d, 80, 0.08, 0.5); } rustle(out, r, 0, 0.3, 0.4, 1500); });
put('스킬', 'rush', -19, 0.6, (out, r) => { whoosh(out, r, 0, 0.42, 420, 3600, 1, 0.7); rustle(out, r, 0, 0.3, 0.3); });
put('스킬', 'spin', -18, 0.75, (out, r) => { for (const d of [0, 0.15, 0.3]) whoosh(out, r, d, 0.24, 800 + d * 1600, 3200, 1, 0.55); }, { takes: 2 });
put('스킬', 'slam', -11, 1.1, (out, r) => { thump(out, 0, 41, 0.5, 1.5); hiss(out, r, { len: 0.45, f: 800, to: 120, kind: 'low', gain: 1 }); scatter(r, 16, 0.04, 0.5, (t, k) => click(out, r, t, between(r, 700, 2600), 0.5 * (1 - k), 0.03)); }, { rank: 6, gap: 0.12 });
put('스킬', 'shout', -17, 0.8, (out, r) => throat(out, r, { len: 0.62, gain: 1, attack: 0.05, shape: 'hold', release: 0.25, pitch: [128, 176, 170, 118], mouth: [[620, 5, 1], [1080, 7, 0.7], [2500, 7, 0.35]], breath: 0.32, rough: 0.8 }), { takes: 2, rank: 5 });
put('스킬', 'gust', -20, 1, (out, r) => { hiss(out, r, { len: 0.9, f: 420, to: 1900, q: 0.7, gain: 0.8, attack: 0.35, shape: 'hump' }); hiss(out, r, { len: 0.9, f: 2600, q: 0.8, gain: 0.2, attack: 0.45, shape: 'hump' }); }, { takes: 2 });

// ---------- 활, 총, 던지는 것 ----------

put('활과 총', 'draw', -27, 0.85, (out, r) => { creak(out, r, 0, 0.74, 330, 0.5, 1.75); rustle(out, r, 0, 0.25, 0.2, 2500); }, { rank: 5 });
put('활과 총', 'taut', -27, 0.3, (out, r) => { ring(out, [[262, 1, 0.12], [524, 0.5, 0.07]], { gain: 0.5 }); click(out, r, 0, 1500, 0.5); }, { takes: 2, rank: 5 });
put('활과 총', 'loose', -17, 0.5, (out, r) => { pluck(out, r, { f: 118 * between(r, 0.95, 1.05), gain: 0.9, bright: 0.75, hold: 0.22 }); click(out, r, 0, 1900, 0.8, 0.02); ring(out, [[310, 1, 0.05]], { gain: 0.6 }); hiss(out, r, { t: 0.01, len: 0.2, f: 3400, to: 1500, q: 1.3, gain: 0.45, attack: 0.03, shape: 'hump' }); }, { rank: 5 });
put('활과 총', 'whiz', -20, 0.4, (out, r) => { hiss(out, r, { len: 0.3, f: 4300, to: 1700, q: 3.5, gain: 0.9, attack: 0.11, shape: 'hump' }); tone(out, { len: 0.28, f: 1500, to: 900, gain: 0.08, attack: 0.1, shape: 'hump', trem: [70, 0.7] }); }, { rank: 5, gap: 0.08 });
put('활과 총', 'gun', -7, 2.2, (out, r) => {
  hiss(out, r, { len: 0.03, f: 5600, q: 0.6, gain: 2.2 }); hiss(out, r, { len: 0.32, f: 3600, to: 260, kind: 'low', gain: 1.8, attack: 0.001 }); thump(out, 0, 45, 0.32, 1.9);
  for (const [d, k] of [[0.11, 0.34], [0.23, 0.22], [0.41, 0.14]]) hiss(out, r, { t: d, len: 0.6, f: 900, to: 160, kind: 'low', gain: k, attack: 0.02 }); // 돌아오는 울림
  hiss(out, r, { t: 0.1, len: 1.9, f: 420, to: 130, kind: 'low', gain: 0.2, attack: 0.15 });
}, { rank: 7, takes: 2 });
/** 굴뚝과 번갯불의 총성. crack은 날카로운 앞머리, body는 묵직한 몸통, tail은 멀리 돌아오는 울림이다. */
const bang = (out: Wave, r: Rnd, o: { crack: number; f: number; body: number; low: number; tail: number; long: number }): void => {
  hiss(out, r, { len: 0.018, f: 6400, q: 0.6, gain: 2.1 * o.crack }); hiss(out, r, { len: o.body, f: o.f, to: 240, kind: 'low', gain: 1.7, attack: 0.001 }); thump(out, 0, o.low, o.body * 0.9, 1.6);
  for (const [d, k] of [[0.09, 0.3], [0.19, 0.18], [0.34, 0.1]]) hiss(out, r, { t: d * o.long, len: 0.45 * o.long, f: 1100, to: 170, kind: 'low', gain: k * o.tail, attack: 0.02 });
};
put('활과 총', 'gun.rifle', -8, 1.8, (out, r) => bang(out, r, { crack: 1.2, f: 4200, body: 0.24, low: 52, tail: 1.2, long: 1.4 }), { rank: 7, takes: 3 });
put('활과 총', 'gun.pistol', -11, 0.9, (out, r) => bang(out, r, { crack: 1, f: 4800, body: 0.13, low: 78, tail: 0.6, long: 0.8 }), { rank: 7, takes: 4 });
put('활과 총', 'gun.shotgun', -7, 1.6, (out, r) => bang(out, r, { crack: 0.7, f: 3000, body: 0.34, low: 41, tail: 1, long: 1.2 }), { rank: 7, takes: 3 });
put('활과 총', 'gun.auto', -12, 0.6, (out, r) => bang(out, r, { crack: 1.1, f: 4400, body: 0.1, low: 66, tail: 0.5, long: 0.6 }), { rank: 7, takes: 6, gap: 0.05 });
put('활과 총', 'gun.machine', -11, 0.6, (out, r) => { bang(out, r, { crack: 0.8, f: 3400, body: 0.12, low: 54, tail: 0.5, long: 0.6 }); ring(out, [[1240, 1, 0.03]], { t: 0.05, gain: 0.18 }); }, { rank: 7, takes: 6, gap: 0.05 });
put('활과 총', 'gun.sniper', -6, 2.6, (out, r) => bang(out, r, { crack: 1.6, f: 5200, body: 0.3, low: 44, tail: 1.5, long: 2.2 }), { rank: 7, takes: 2 });
put('활과 총', 'mag.out', -24, 0.35, (out, r) => { click(out, r, 0, 2100, 0.8, 0.02); hiss(out, r, { t: 0.03, len: 0.12, f: 1700, to: 1100, q: 3, gain: 0.5, attack: 0.04, shape: 'hump' }); }, { takes: 2, rank: 4 });
put('활과 총', 'mag.in', -21, 0.35, (out, r) => { hiss(out, r, { len: 0.07, f: 1200, to: 2000, q: 3, gain: 0.5, attack: 0.03, shape: 'hump' }); click(out, r, 0.08, 1300, 1.1, 0.03); ring(out, [[920, 1, 0.05], [1830, 0.5, 0.04]], { t: 0.08, gain: 0.4 }); }, { takes: 2, rank: 5 });
put('활과 총', 'shell', -23, 0.25, (out, r) => { click(out, r, 0, 1900, 0.7, 0.02); click(out, r, 0.06, 1250, 0.9, 0.025); ring(out, [[1480 * between(r, 0.95, 1.05), 1, 0.05]], { t: 0.06, gain: 0.3 }); }, { takes: 4, rank: 4 });
put('활과 총', 'bolt', -21, 0.45, (out, r) => { for (const [d, f] of [[0, 2300], [0.13, 1500], [0.2, 2700]]) click(out, r, d, f, 0.8, 0.022); hiss(out, r, { t: 0.03, len: 0.1, f: 1900, to: 1300, q: 4, gain: 0.45, attack: 0.03, shape: 'hump' }); ring(out, [[1700, 1, 0.05]], { t: 0.2, gain: 0.3 }); }, { takes: 2, rank: 5 });
put('활과 총', 'pump', -20, 0.45, (out, r) => { for (const d of [0, 0.16]) { hiss(out, r, { t: d, len: 0.09, f: 1000 + d * 2500, q: 2, gain: 0.7, attack: 0.03, shape: 'hump' }); click(out, r, d + 0.08, 1100 + d * 1800, 1, 0.03); } }, { takes: 2, rank: 5 });
put('활과 총', 'bullet.ground', -25, 0.3, (out, r) => { thump(out, 0, 130, 0.06, 0.8); hiss(out, r, { len: 0.14, f: 1500, to: 500, q: 0.8, gain: 0.6 }); }, { gap: 0.05, rank: 1, takes: 4 });
put('활과 총', 'bullet.wood', -23, 0.3, (out, r) => { click(out, r, 0, 900, 1, 0.03); tone(out, { len: 0.09, f: 260 * between(r, 0.9, 1.15), wave: 'tri', gain: 0.5 }); scatter(r, 6, 0.02, 0.14, (t, k) => click(out, r, t, between(r, 1400, 3200), 0.35 * (1 - k))); }, { gap: 0.05, rank: 1, takes: 4 });
put('활과 총', 'bullet.stone', -23, 0.55, (out, r) => { click(out, r, 0, 3600, 1, 0.02); scatter(r, 7, 0.01, 0.16, (t, k) => click(out, r, t, between(r, 1800, 4600), 0.4 * (1 - k))); tone(out, { t: 0.01, len: 0.4, f: 2600 * between(r, 0.8, 1.2), to: 1300, gain: 0.12, attack: 0.01, shape: 'hump' }); }, { gap: 0.05, rank: 1, takes: 5 });
put('활과 총', 'bullet.metal', -20, 0.5, (out, r) => { click(out, r, 0, 2800, 1, 0.02); ring(out, [[640, 1, 0.14], [1510, 0.7, 0.1], [2870, 0.5, 0.07]], { gain: 0.6, tune: between(r, 0.92, 1.08) }); }, { gap: 0.05, rank: 2, takes: 4 });
put('활과 총', 'powder', -27, 0.5, (out, r) => scatter(r, 34, 0, 0.36, (t, k) => click(out, r, t, between(r, 3000, 7200), 0.4 * Math.sin(Math.PI * Math.min(0.95, k + 0.1)), 0.012)), { takes: 2 });
put('활과 총', 'rod', -25, 0.45, (out, r) => { hiss(out, r, { len: 0.19, f: 1500, to: 3300, q: 4.5, gain: 0.7, attack: 0.1, shape: 'hump' }); ring(out, [[780, 1, 0.07], [1420, 0.7, 0.09], [2350, 0.4, 0.08]], { t: 0.18, tune: between(r, 0.96, 1.04), gain: 0.45 }); click(out, r, 0.18, 1100, 0.6); }, { gap: 0.1, takes: 4 });
put('활과 총', 'cock', -22, 0.4, (out, r) => { for (const [d, f, k] of [[0, 2700, 0.6], [0.09, 1600, 1]]) { click(out, r, d, f, k, 0.02); ring(out, [[f * 0.8, 1, 0.05], [f * 1.37, 0.6, 0.07]], { t: d, gain: 0.3 * k }); } }, { takes: 2, rank: 5 });
put('활과 총', 'empty', -24, 0.2, (out, r) => { click(out, r, 0, 2300, 0.9, 0.02); ring(out, [[1500, 1, 0.04]], { gain: 0.4 }); }, { takes: 2 });
put('활과 총', 'throw', -23, 0.45, (out, r) => { whoosh(out, r, 0, 0.26, 600, 1700, 0.9, 0.6); rustle(out, r, 0, 0.18, 0.4, 1500); });
put('활과 총', 'land.arrow', -26, 0.35, (out, r) => { hiss(out, r, { len: 0.05, f: 900, to: 400, q: 1, gain: 0.8 }); tone(out, { t: 0.004, len: 0.16, f: 190 * between(r, 0.9, 1.1), wave: 'tri', gain: 0.3, trem: [40, 0.9] }); }, { gap: 0.07, rank: 1 });
put('활과 총', 'land.stone', -25, 0.35, (out, r) => { BODY.stone(out, r, 0, 0.9); thump(out, 0, 105, 0.07, 0.5); }, { gap: 0.07, rank: 1 });
put('활과 총', 'fire', -16, 1.8, (out, r) => { ring(out, [[2900, 1, 0.09], [4300, 0.8, 0.07], [6100, 0.5, 0.05]], { gain: 0.35 }); hiss(out, r, { len: 1, f: 300, to: 1500, q: 0.5, gain: 1, attack: 0.09 }); scatter(r, 26, 0.08, 1.4, (t, k) => click(out, r, t, between(r, 1500, 5600), 0.6 * (1 - k * 0.7))); }, { takes: 2, rank: 5 });
put('활과 총', 'boom', -7, 2, (out, r) => { thump(out, 0, 33, 0.8, 1.9); hiss(out, r, { len: 1.1, f: 1500, to: 90, kind: 'low', gain: 1.4 }); scatter(r, 34, 0.05, 1.2, (t, k) => { if (r() < 0.4) BODY.stone(out.subarray(Math.round(t * RATE)), r, 0, between(r, 0.5, 0.9)); else click(out, r, t, between(r, 600, 2600), 0.7 * (1 - k), 0.04); }); }, { takes: 2, rank: 7 });

// ---------- 짐승과 야만인 ----------

put('짐승과 야만인', 'wolf.growl', -20, 1.1, (out, r) => throat(out, r, { len: 0.95, gain: 1, attack: 0.2, shape: 'hold', release: 0.4, pitch: [82, 92, 74], mouth: [[340, 3, 1], [820, 4, 0.7], [1900, 4, 0.25]], breath: 0.35, rough: 1, purr: [27, 0.75] }), { gap: 0.35, takes: 2 });
put('짐승과 야만인', 'wolf.bite', -17, 0.4, (out, r) => { throat(out, r, { len: 0.24, gain: 0.9, attack: 0.02, pitch: [150, 210, 120], mouth: [[500, 3, 1], [1300, 4, 0.8], [2600, 4, 0.4]], breath: 0.4, rough: 1, purr: [38, 0.6] }); click(out, r, 0.1, 2700, 0.9, 0.018); }, { gap: 0.08, rank: 4 });
put('짐승과 야만인', 'wolf.yelp', -21, 0.5, (out, r) => { for (const [d, k] of [[0, 1], [0.17, 0.7]]) throat(out, r, { t: d, len: 0.14, gain: k, attack: 0.015, pitch: [520, 860, 430], mouth: [[900, 2.5, 1], [1900, 4, 0.5], [3200, 5, 0.2]], breath: 0.12, rough: 0.3 }); }, { gap: 0.15, takes: 2 });
put('짐승과 야만인', 'wolf.howl', -23, 3.2, (out, r) => throat(out, r, { len: 3, gain: 1, attack: 0.35, shape: 'hold', release: 1.1, pitch: [290, 420, 455, 450, 440, 400, 310], mouth: [[470, 3, 1], [900, 4, 0.4], [2300, 5, 0.06]], breath: 0.06, rough: 0.12 }), { takes: 2, gap: 4 });
put('짐승과 야만인', 'boar.grunt', -20, 0.6, (out, r) => { for (const d of [0, between(r, 0.19, 0.24)]) throat(out, r, { t: d, len: 0.16, gain: 1, attack: 0.02, pitch: [96, 74], mouth: [[280, 2.5, 1], [760, 3, 0.8], [1500, 3, 0.3]], breath: 0.4, rough: 1, purr: [44, 0.7] }); }, { gap: 0.3 });
put('짐승과 야만인', 'boar.charge', -17, 0.8, (out, r) => { throat(out, r, { len: 0.6, gain: 0.9, attack: 0.08, pitch: [105, 150, 128], mouth: [[340, 2.5, 1], [900, 3, 0.8], [1900, 3, 0.4]], breath: 0.35, rough: 1, purr: [33, 0.8] }); for (const d of [0.1, 0.23, 0.35, 0.48, 0.6]) TREAD.grass(out, r, d, 1.6); }, { gap: 0.4, takes: 2, rank: 4 });
put('짐승과 야만인', 'boar.squeal', -20, 0.6, (out, r) => throat(out, r, { len: 0.45, gain: 1, attack: 0.03, pitch: [480, 890, 960, 620, 410], mouth: [[950, 2, 1], [2200, 3, 0.7], [3500, 4, 0.3]], breath: 0.25, rough: 0.9, purr: [52, 0.4] }), { gap: 0.25, takes: 2 });
put('짐승과 야만인', 'deer.call', -23, 0.5, (out, r) => throat(out, r, { len: 0.36, gain: 1, attack: 0.03, pitch: [510, 640, 600, 430], mouth: [[800, 3, 1], [1700, 4, 0.6], [2900, 5, 0.25]], breath: 0.22, rough: 0.5, purr: [21, 0.45] }), { gap: 0.5, takes: 2 });
put('짐승과 야만인', 'deer.patter', -24, 0.7, (out, r) => { for (let i = 0; i < 6; i++) { TREAD.grass(out, r, i * 0.085 + r() * 0.015, 1.2 * (1 - i * 0.11)); ring(out, [[420, 1, 0.02]], { t: i * 0.085, gain: 0.3 }); } }, { gap: 0.3 });
// 사람의 외침은 말로 들리지 않는 짧은 숨소리로 두고 크게 틀지 않는다.
put('짐승과 야만인', 'raider.cry', -20, 0.6, (out, r, v) => throat(out, r, { len: 0.42, gain: 1, attack: 0.03, pitch: [[150, 196, 150], [132, 170, 175, 120], [165, 150, 210, 160]][v % 3], mouth: [[between(r, 560, 700), 5, 1], [between(r, 980, 1250), 7, 0.7], [2500, 8, 0.3]], breath: 0.35, rough: 0.8 }), { gap: 0.35 });
put('짐승과 야만인', 'raider.hurt', -21, 0.4, (out, r) => throat(out, r, { len: 0.24, gain: 1, attack: 0.012, pitch: [185, 128], mouth: [[between(r, 480, 600), 5, 1], [1000, 6, 0.5], [2400, 8, 0.2]], breath: 0.5, rough: 0.9 }), { gap: 0.25 });
put('짐승과 야만인', 'chief.roar', -15, 1.2, (out, r) => { throat(out, r, { len: 1, gain: 1, attack: 0.09, shape: 'hold', release: 0.45, pitch: [92, 132, 126, 84], mouth: [[540, 4, 1], [930, 6, 0.8], [2300, 7, 0.35]], breath: 0.3, rough: 1, purr: [24, 0.35] }); tone(out, { len: 0.9, f: 66, to: 48, gain: 0.3, attack: 0.1 }); }, { gap: 1, takes: 2, rank: 5 });

// ---------- 탈것과 병기 ----------

put('말', 'neigh', -19, 1.3, (out, r) => { throat(out, r, { len: 0.85, gain: 1, attack: 0.04, pitch: [560, 980, 900, 780, 640, 500, 380], mouth: [[1050, 2, 1], [2100, 3, 0.6], [3300, 4, 0.3]], breath: 0.18, rough: 0.7, purr: [15, 0.6] }); hiss(out, r, { t: 0.82, len: 0.35, f: 700, to: 320, q: 0.8, gain: 0.35, attack: 0.05 }); }, { gap: 1.2, takes: 2, rank: 4 });
put('말', 'snort', -24, 0.6, (out, r) => { hiss(out, r, { len: 0.4, f: 900, to: 420, q: 0.8, gain: 1, attack: 0.03 }); throat(out, r, { len: 0.35, gain: 0.3, pitch: [70, 60], mouth: [[400, 2, 1], [900, 3, 0.5], [1500, 3, 0.2]], breath: 0.7, rough: 1, purr: [26, 0.9] }); }, { gap: 1, takes: 2 });
put('말', 'mount', -22, 0.6, (out, r) => { creak(out, r, 0, 0.26, 460, 0.4); rustle(out, r, 0.04, 0.26, 0.5, 1300); thump(out, 0.3, 84, 0.1, 0.8); ring(out, [[1650, 1, 0.08], [2600, 0.6, 0.06]], { t: 0.34, gain: 0.12 }); }, { takes: 2, rank: 5 });
put('말', 'unmount', -22, 0.6, (out, r) => { rustle(out, r, 0, 0.24, 0.6, 1300); for (const d of [0.2, 0.29]) TREAD.grass(out, r, d, 1.6); }, { takes: 2, rank: 5 });
put('기계', 'motor.start', -18, 1.5, (out, r) => { for (let i = 0; i < 7; i++) ring(out, [[190, 1, 0.05], [420, 0.5, 0.03]], { t: i * 0.085, gain: 0.5 }); for (let i = 0; i < 26; i++) { const t = 0.6 + 0.85 * (i / 26) ** 0.8; ring(out, [[58, 1, 0.07], [116, 0.8, 0.05], [290, 0.4, 0.02]], { t, gain: 1.1 * (1 - i / 34) }); hiss(out, r, { t, len: 0.03, f: 420, kind: 'low', gain: 0.6 * (1 - i / 34) }); } }, { gap: 0.8, takes: 2, rank: 5 });
put('기계', 'motor.stop', -22, 1, (out, r) => { let t = 0; for (let i = 0; i < 11; i++) { ring(out, [[56 - i * 1.6, 1, 0.08], [112 - i * 3, 0.7, 0.05]], { t, gain: 1 - i * 0.07 }); t += 0.034 + i * 0.006; } hiss(out, r, { t: 0.1, len: 0.6, f: 700, to: 250, q: 0.7, gain: 0.2, attack: 0.1, shape: 'hump' }); ring(out, [[640, 1, 0.05], [1310, 0.5, 0.03]], { t: 0.72, gain: 0.3 }); }, { gap: 0.8, takes: 2, rank: 5 });
put('기계', 'steam.vent', -20, 1.4, (out, r) => { hiss(out, r, { len: 1.3, f: 3600, to: 1500, q: 0.5, gain: 1, attack: 0.05 }); hiss(out, r, { len: 0.6, f: 700, to: 300, kind: 'low', gain: 0.5, attack: 0.03 }); }, { gap: 0.8, takes: 2, rank: 5 });
put('기계', 'crash', -12, 1.4, (out, r) => { thump(out, 0, 44, 0.4, 1.5); clang(out, r, 0, between(r, 300, 360), 0.4, 0.6); hiss(out, r, { len: 0.2, f: 2100, to: 400, q: 0.6, gain: 0.8 }); ring(out, [[142, 1, 0.2], [301, 0.8, 0.13], [655, 0.4, 0.07]], { gain: 0.9 }); scatter(r, 14, 0.06, 0.8, (t, k) => click(out, r, t, between(r, 1100, 3800), 0.4 * (1 - k), 0.02)); }, { gap: 0.25, rank: 7 });
put('기계', 'skid', -22, 0.8, (out, r) => { hiss(out, r, { len: 0.7, f: 1300, to: 800, q: 0.8, gain: 1, attack: 0.12, shape: 'hump' }); scatter(r, 14, 0.05, 0.5, t => click(out, r, t, between(r, 1400, 3600), 0.3, 0.015)); }, { gap: 0.4, rank: 3 });
put('병기', 'haul', -19, 1.1, (out, r) => { creak(out, r, 0, 0.5, 215, 0.7, 1.6); hiss(out, r, { len: 0.5, f: 600, to: 900, q: 1.4, gain: 0.25, attack: 0.3, shape: 'hump' }); whoosh(out, r, 0.5, 0.4, 200, 760, 0.7, 0.8); }, { takes: 2, rank: 5 });
put('병기', 'heave', -13, 1.1, (out, r) => { creak(out, r, 0, 0.12, 180, 0.5, 0.6); whoosh(out, r, 0.02, 0.4, 260, 1100, 0.9, 0.5); thump(out, 0.13, 52, 0.3, 1.4); ring(out, [[121, 1, 0.24], [246, 0.8, 0.16], [508, 0.5, 0.08]], { t: 0.13, gain: 0.9 }); scatter(r, 5, 0.2, 0.4, t => ring(out, [[between(r, 180, 420), 1, 0.05]], { t, gain: 0.3 })); }, { takes: 2, rank: 6 });
put('병기', 'ram', -9, 1.2, (out, r) => { thump(out, 0, 36, 0.5, 1.8); ring(out, [[108, 1, 0.3], [223, 0.9, 0.2], [457, 0.6, 0.1], [930, 0.4, 0.05]], { tune: between(r, 0.95, 1.05), gain: 1.2 }); hiss(out, r, { len: 0.24, f: 1300, to: 200, kind: 'low', gain: 1 }); scatter(r, 14, 0.05, 0.6, (t, k) => click(out, r, t, between(r, 900, 3200), 0.5 * (1 - k), 0.025)); }, { rank: 7 });
put('병기', 'crank', -23, 0.25, (out, r) => { for (const [d, f] of [[0, 1350], [0.048, 820]]) { click(out, r, d, f, 0.9, 0.016); ring(out, [[f * 0.6, 1, 0.04]], { t: d, gain: 0.4 }); } creak(out, r, 0.02, 0.12, 290, 0.12); }, { gap: 0.05, takes: 4, rank: 4, sway: 0.03 });
put('병기', 'latch', -19, 0.35, (out, r) => { click(out, r, 0, 1100, 1, 0.02); ring(out, [[168, 1, 0.13], [402, 0.7, 0.07], [1260, 0.3, 0.06]], { t: 0.012, tune: between(r, 0.96, 1.04), gain: 0.7 }); }, { takes: 2, rank: 5 });

// ---------- 화면 ----------

put('화면', 'select', -29, 0.16, (out, r) => { ring(out, [[660, 1, 0.045], [1330, 0.4, 0.03]], { gain: 0.8 }); click(out, r, 0, 2100, 0.25, 0.008); }, { takes: 2, rank: 8, sway: 0.02 });
put('화면', 'order', -23, 0.4, (out, r) => { for (const [d, f] of [[0, 392], [0.085, 587.3]]) { ring(out, [[f, 1, 0.13], [f * 2.7, 0.3, 0.05]], { t: d, gain: 0.7 }); click(out, r, d, 1800, 0.2, 0.01); } }, { takes: 1, rank: 8, sway: 0 });
put('화면', 'deny', -24, 0.3, (out, r) => { for (const d of [0, 0.1]) { ring(out, [[138, 1, 0.08], [277, 0.7, 0.05], [391, 0.4, 0.03]], { t: d, gain: 1 }); click(out, r, d, 700, 0.3, 0.02); } }, { takes: 1, rank: 8, sway: 0, gap: 0.12 });
put('화면', 'beat', -24, 0.25, (out, r) => { ring(out, [[880, 1, 0.09], [2370, 0.35, 0.03]], { gain: 0.8 }); click(out, r, 0, 2600, 0.2, 0.008); }, { takes: 1, rank: 8, sway: 0 });
put('알림', 'attacked', -15, 1, (out, r) => { for (const d of [0, 0.24, 0.48]) { ring(out, [[494, 1, 0.3], [741, 0.7, 0.22], [1254, 0.6, 0.14], [2110, 0.3, 0.08]], { t: d, gain: 0.6 }); click(out, r, d, 2200, 0.5); } }, { takes: 1, gap: 6, rank: 9, sway: 0 });
put('알림', 'swell', -20, 2.6, (out, r) => { hiss(out, r, { len: 2.4, f: 240, to: 2600, q: 0.7, gain: 0.7, attack: 2, shape: 'hump' }); tone(out, { len: 2.4, f: 73.4, to: 110, gain: 0.35, attack: 1.8, shape: 'hump' }); }, { takes: 1, rank: 7, sway: 0 });
