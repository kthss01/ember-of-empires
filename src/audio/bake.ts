import type { Wave } from './dsp';
import { bakeDrum, bakeNote, DRUM_TAKES, type Drum, type Pitched } from './instruments';
import { bakeCall, BEDS, CALLS, callTakes, LOOPS, type Bed, type Call } from './nature';
import { needs } from './score';
import { bakeSfx, recipe, sfxNames, type Sfx } from './sfx';
import { bakeTurn, TURNS, type Turn } from './motor';
import { STYLES, type Tribe } from './styles';

// 무엇을 어떤 차례로 구울지. 이름표는 '종류|이름|번호' 꼴이다: s 효과음, b 자연의 바탕, c 자연의 울음, n 악기의 음, d 북, m 바퀴와 엔진

/** 이름표 하나를 구워 채널마다의 파형을 준다. */
export function bake(id: string): Wave[] {
  const [kind, name, n] = id.split('|');
  switch (kind) {
    case 's': return [bakeSfx(name as Sfx, Number(n))];
    case 'b': return LOOPS[name as Bed].make();
    case 'c': return [bakeCall(name as Call, Number(n))];
    case 'm': return bakeTurn(name as Turn);
    case 'n': return [bakeNote(name as Pitched, Number(n))];
    default: return [bakeDrum(name as Drum, Number(n))];
  }
}
/** 어느 판에서나 쓰는 소리. 자주 나는 것의 첫 벌부터, 나머지 벌은 뒤에 굽는다. */
export function commonJobs(): string[] {
  const names = sfxNames(), first = (n: Sfx): number => (/^(select|order|deny|step\.grass|dig|hurt|stored)/.test(n) ? 0 : /^(swing|raise|hit\.\w+\.(flesh|hide)|build|hoof\.grass)/.test(n) ? 1 : 2);
  const one = [...names].sort((a, b) => first(a) - first(b)).map(n => `s|${n}|0`), split = one.findIndex(id => first(id.split('|')[1] as Sfx) === 2);
  const more = names.flatMap(n => Array.from({ length: recipe(n).takes - 1 }, (_, i) => `s|${n}|${i + 1}`)), calls = CALLS.flatMap(c => Array.from({ length: callTakes(c) }, (_, i) => `c|${c}|${i}`));
  return [...one.slice(0, split), 'b|wind', 'b|leaves', 'b|fire', ...calls.filter(c => c.startsWith('c|bird')), ...one.slice(split), ...BEDS.filter(b => !['wind', 'leaves', 'fire'].includes(b)).map(b => `b|${b}`), ...calls.filter(c => !c.startsWith('c|bird')), ...TURNS.map(t => `m|${t}`), ...more];
}
const kept = new Map<Tribe, string[]>();
/** 이 문명의 악기 */
export function tribeJobs(tribe: Tribe): string[] {
  let list = kept.get(tribe);
  if (!list) { const k = needs(STYLES[tribe]); list = [...k.drums.flatMap(d => Array.from({ length: DRUM_TAKES }, (_, i) => `d|${d}|${i}`)), ...k.notes.map(([i, m]) => `n|${i}|${m}`)]; kept.set(tribe, list); }
  return list;
}
