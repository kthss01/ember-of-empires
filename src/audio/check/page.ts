import { Air, STILL, type Surround } from '../air';
import { Band } from '../band';
import { bake } from '../bake';
import { Bank } from '../bank';
import { dB, loudness, peakOf, RATE } from '../dsp';
import { CALLS, callLoud } from '../nature';
import { Mixer } from '../mixer';
import { Motors, type MotorKind } from '../motor';
import { CUES, type Cue, type Mode, type Scene } from '../score';
import { recipe, sfxNames, type Sfx } from '../sfx';
import { STYLES, type Tribe } from '../styles';
import { placed } from '../sound';
import { brawl, DAY_FIELD, line, render, STORM, wav, type Trial } from './scenes';
import './page.css';

// 소리와 음악을 골라 들어 보는 확인 화면. `npm run dev` 뒤 /sound.html 로 연다. 완성된 게임의 빌드에는 들어가지 않는다.
const app = document.querySelector<HTMLElement>('#app')!, bank = new Bank();
const MODES: Record<Mode, string> = { title: '시작 화면', calm: '평화로운 낮', night: '밤', fight: '싸움', warning: '공방전 예고', siege: '공방전', final: '승리 직전', doom: '상대의 승리 직전', win: '이겼을 때', lose: '졌을 때' };
const CUE_NAMES: Record<Cue, string> = { goal: '할 일 완료', made1: '고급 장비', made2: '희귀 장비', made3: '최고급 장비', tech: '기술', insight: '깨달음', level: '숙련 단계', era: '새 시대', complete: '건물 완성', heroDown: '쓰러짐', heroUp: '일어남', dusk: '해 질 녘', night: '밤이 됨', dawn: '날이 밝음', peace: '공방전 끝', warning: '공방전 예고 뿔', siege: '공방전 시작 뿔', raid: '야만인 습격', eraFar: '남의 새 시대', wonder: '우리 불가사의 완공', wonderFar: '남의 불가사의 완공' };
const AIR: [keyof Surround, string][] = [['wind', '바람'], ['leaves', '나뭇잎'], ['wood', '숲(새, 부엉이)'], ['river', '강'], ['ford', '여울'], ['sea', '바다'], ['fire', '모닥불'], ['rain', '비'], ['storm', '천둥'], ['night', '밤'], ['dawn', '새벽'], ['rock', '바위와 언덕'], ['shore', '바닷가'], ['home', '마을'], ['hush', '곁에서 싸움']];
const level = { sfx: 0.7, nature: 0.6, music: 0.45 }, spot = { far: 0, turn: 0 };
let tribe: Tribe = 'moru', scene: Scene = { mode: 'calm', heat: 0, era: 1 }, air: Surround = { ...STILL }, fighters = 0;
let live: { ctx: AudioContext; mixer: Mixer; band: Band; air: Air; motors: Motors; music: boolean } | null = null;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] { const e = document.createElement(tag); e.textContent = text; if (cls) e.className = cls; return e; }
function button(text: string, act: () => void, cls = ''): HTMLButtonElement { const b = el('button', text, cls); b.type = 'button'; b.onclick = act; return b; }
function slider(text: string, value: number, put: (v: number) => void, max = 1): HTMLLabelElement { const l = el('label', '', 'slide'), i = el('input'), o = el('output', value.toFixed(2)); Object.assign(i, { type: 'range', min: '0', max: String(max), step: String(max / 100), value: String(value) }); i.oninput = () => { o.textContent = Number(i.value).toFixed(2); put(Number(i.value)); }; l.append(el('span', text), i, o); return l; }
function section(title: string, note = ''): HTMLElement { const s = el('section'); s.append(el('h2', title)); if (note) s.append(el('p', note)); app.append(s); return s; }
function choices<T extends string>(list: [T, string][], now: () => T, put: (v: T) => void): HTMLElement { const box = el('div', '', 'row'), all = list.map(([id, name]) => { const b = button(name, () => { put(id); mark(); }); box.append(b); return [id, b] as const; }), mark = (): void => all.forEach(([id, b]) => b.setAttribute('aria-pressed', String(id === now()))); mark(); return box; }

function open(): NonNullable<typeof live> {
  if (!live) {
    const ctx = new AudioContext(), mixer = new Mixer(ctx, bank); mixer.out.connect(ctx.destination);
    live = { ctx, mixer, band: new Band(ctx, bank, mixer.music, mixer.self, tribe), air: new Air(ctx, bank, mixer.nature), motors: new Motors(ctx, bank, mixer.world), music: false };
    live.air.set(air); mix();
  }
  void live.ctx.resume();
  return live;
}
function mix(): void { live?.mixer.volume(level.sfx, level.nature, level.music); }
const sfx = (name: Sfx): void => { const a = (spot.turn * Math.PI) / 180, p = placed({ x: Math.sin(a) * spot.far, z: -Math.cos(a) * spot.far }, { x: 0, z: 0 }, { x: 1, z: 0 }, 60); open().mixer.play(name, { lane: spot.far < 1 ? 'self' : 'world', gain: p.gain, pan: p.pan, dull: p.dull }); };
const save = (channels: Float32Array[], rate: number, name: string): void => { const a = el('a'); a.href = URL.createObjectURL(wav(channels, rate)); a.download = `${name}.wav`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };

// ---------- 화면 ----------

const head = el('header'), state = el('p', '', 'state');
head.append(el('h1', '소리 확인'), state); app.append(head);
const volumes = section('크기'); volumes.append(slider('음악', level.music, v => { level.music = v; mix(); }), slider('효과음', level.sfx, v => { level.sfx = v; mix(); }), slider('자연 소리', level.nature, v => { level.nature = v; mix(); }));

const music = section('음악', '상황을 바꾸면 게임에서처럼 다음 박이나 다음 마디에서 이어집니다. 낮과 밤에는 일부러 쉬는 때가 있습니다.');
music.append(choices((Object.keys(STYLES) as Tribe[]).map(id => [id, STYLES[id].name]), () => tribe, v => { tribe = v; bank.want(v); live?.band.use(v); }), choices(Object.entries(MODES) as [Mode, string][], () => scene.mode, v => { scene = { ...scene, mode: v }; open().music = true; live!.band.set(scene); }),
  choices([['0', '첫불'], ['1', '돌터'], ['2', '큰길'], ['3', '굴뚝'], ['4', '번갯불']], () => String(scene.era), v => { scene = { ...scene, era: Number(v) }; live?.band.set(scene); }), slider('싸움의 열기', scene.heat, v => { scene = { ...scene, heat: v }; live?.band.set(scene); }));
const now = el('p', '', 'state'), row = el('div', '', 'row');
row.append(button('틀기', () => { const l = open(); l.music = true; l.band.set(scene); }, 'go'), button('멈추기', () => { if (live) live.music = false; }), button('지금 고른 음악 60초를 WAV로 받기', () => void render(bank, { tribe, seconds: 60, scene, volume: [0, 0, 0.9], seed: (Math.random() * 1e6) | 0 }).then(r => save([r.left, r.right], r.rate, `${STYLES[tribe].name}-${MODES[scene.mode]}`))));
music.append(row, now);

const cues = section('신호 가락', '같은 뜻의 신호를 고른 문명의 음계와 악기로 연주합니다.'), cueRow = el('div', '', 'row');
for (const c of CUES) cueRow.append(button(CUE_NAMES[c], () => open().band.cue(c)));
cues.append(cueRow);

const nature = section('자연 소리', '게임에서는 땅의 종류와 낮밤과 날씨가 이 값을 정합니다.');
const knobs = el('div', '', 'grid'); nature.append(knobs);
for (const [k, name] of AIR) knobs.append(slider(name, 0, v => { air = { ...air, [k]: typeof STILL[k] === 'number' ? v : { k: v, pan: 0 } }; open().air.set(air); }));
const callRow = el('div', '', 'row'); nature.append(callRow);
for (const c of CALLS) callRow.append(button(c, () => { const l = open(), b = bank.some(`c|${c}`); if (!b) return; const s = l.ctx.createBufferSource(); s.buffer = b; s.connect(l.mixer.nature); s.start(); }));

const effects = section('효과음', '단추를 누를 때마다 조금씩 다르게 납니다. 거리와 방향을 바꿔 들어 보세요. 0도가 앞, 90도가 오른쪽, 180도가 뒤입니다.');
effects.append(slider('거리 (m)', 0, v => { spot.far = v; }, 60), slider('방향 (도)', 0, v => { spot.turn = v; }, 360), slider('난전: 싸우는 사람 수', 0, v => { fighters = Math.round(v); if (v) open(); }, 24));
const kinds = new Map<string, HTMLElement>();
for (const n of sfxNames()) { const k = recipe(n).kind; let box = kinds.get(k); if (!box) { box = el('div', '', 'row'); kinds.set(k, box); effects.append(el('h3', k), box); } box.append(button(n, () => sfx(n))); }

const TOPS: Record<MotorKind, [string, number]> = { cart: ['짐수레', 5.4], chariot: ['전차(말)', 10.5], pushed: ['파성추와 투석기', 2.8], cannon: ['대포', 2.6], steam: ['증기', 6.5], truck: ['짐차', 12], armour: ['장갑차', 10], tank: ['전차(궤도)', 7] };
const ride = { kind: 'cart' as MotorKind, speed: 0, turret: 0, on: false };
const wheels = section('바퀴와 엔진', '빠르기를 천천히, 또 갑자기 움직여 보세요. 끊기지 않고 높이와 크기가 따라가야 합니다.');
wheels.append(choices((Object.keys(TOPS) as MotorKind[]).map(k => [k, TOPS[k][0]]), () => ride.kind, v => { ride.kind = v; }), slider('빠르기 (가장 빠를 때 1)', 0, v => { ride.speed = v; ride.on = true; open(); }), slider('포탑 도는 빠르기', 0, v => { ride.turret = v; ride.on = true; open(); }), button('멈추기', () => { ride.on = false; }));

const check = section('재기', '귀로 듣지 않고 숫자로 확인합니다. 최고가 1을 넘으면 찢어집니다.'), report = el('pre'), tools = el('div', '', 'row');
export const TRIALS: Record<string, Trial> = {
  '평화로운 낮': { tribe: 'moru', seconds: 40, scene: { mode: 'calm', heat: 0, era: 2 }, air: DAY_FIELD },
  '싸움 16명': { tribe: 'moru', seconds: 20, scene: { mode: 'fight', heat: 1, era: 2 }, air: { ...DAY_FIELD, hush: 1 }, fighters: 16, hurtEvery: 2.5 },
  '공방전 24명과 폭풍, 크기 모두 최대': { tribe: 'neoul', seconds: 20, scene: { mode: 'siege', heat: 1, era: 2 }, air: { ...STORM, hush: 1 }, fighters: 24, hurtEvery: 1.5, cue: [6, 'siege'], volume: [1, 1, 1] },
};
async function measure(list: Record<string, Trial> = TRIALS): Promise<string> { const out: string[] = []; for (const [name, t] of Object.entries(list)) { bank.want(t.tribe); while (bank.left > 0) await new Promise(r => setTimeout(r, 100)); out.push(line(name, await render(bank, t))); report.textContent = out.join('\n'); } bank.want(tribe); return out.join('\n'); }
tools.append(button('섞은 소리 재기 (1분쯤)', () => { report.textContent = '재는 중…'; void measure(); }), button('소리마다 크기와 길이', () => { report.textContent = sfxNames().map(n => { const w = bake(`s|${n}|0`)[0]; return `${n.padEnd(20)} ${(w.length / RATE).toFixed(2)}초  크기 ${loudness(w).toFixed(1)}dB (맞춘 값 ${recipe(n).loud})  최고 ${dB(peakOf(w)).toFixed(1)}dB`; }).concat(CALLS.map(c => { const w = bake(`c|${c}|0`)[0]; return `${c.padEnd(20)} ${(w.length / RATE).toFixed(2)}초  크기 ${loudness(w).toFixed(1)}dB (맞춘 값 ${callLoud(c)})  최고 ${dB(peakOf(w)).toFixed(1)}dB`; })).join('\n'); }));
check.append(tools, report);

bank.want(tribe);
setInterval(() => {
  state.textContent = bank.left ? `소리를 굽는 중입니다. ${bank.count}개 완성` : `준비됐습니다. 소리 ${bank.count}개`;
  if (!live || live.ctx.state !== 'running') return;
  if (live.music) live.band.tick();
  live.motors.set(ride.on ? [{ id: Object.keys(TOPS).indexOf(ride.kind), kind: ride.kind, motion: { speed: ride.speed * TOPS[ride.kind][1], top: TOPS[ride.kind][1], on: true, turret: ride.turret }, spot: { gain: 1, pan: 0, dull: 16000 } }] : []);
  live.air.tick(); now.textContent = live.music ? `지금: ${live.band.part}` : '';
  if (fighters) brawl((name, gain, pan, dull) => live!.mixer.play(name, { gain, pan, dull, lane: 'world' }), fighters, 0.05);
}, 50);
Object.assign(window, { __sound: { bank, render, line, measure, TRIALS, STYLES, DAY_FIELD, STORM, STILL, loudness, get live() { return live; } } });
