import { TICK } from '../src/sim/config';
import { step } from '../src/sim/step';
import { createGame } from '../src/sim/world';
import { diffView, Lens, type View } from '../src/net/view';

/** 판을 from분까지 돌린 뒤 seconds초 동안, 규칙과 보내기에 드는 CPU 시간을 이어서 잰다. */
export function run(from: number, seconds: number, now: () => number, log: (t: string) => void): void {
  const s = createGame({ seed: 3, difficulty: 'normal', civs: (['neoul', 'moru', 'irang', 'seori'] as const).map(factionId => ({ factionId, heroes: 0 })) }), heroes = s.units.filter(u => u.kind === 'hero');
  while (s.time < from * 60 && s.winner === null) step(s, TICK);
  const n = seconds / TICK, lens = new Lens(), last: (View | null)[] = heroes.map(() => null), copy = structuredClone(s);
  let a = now(); for (let i = 0; i < n; i++) step(copy, TICK); const rules = (now() - a) / n;
  a = now();
  for (let i = 0; i < n; i++) { step(s, TICK); lens.begin(s); heroes.forEach((h, k) => { const v = lens.look(s, { civId: h.civId, heroId: h.id }, last[k]); JSON.stringify(last[k] ? diffView(last[k]!, v) : v); last[k] = v; }); }
  const all = (now() - a) / n;
  log(`${from}분부터 ${seconds}초, 문명 ${s.civs.length - 1}, 사람 ${s.units.length}: 규칙 ${rules.toFixed(2)}ms/틱, 네 사람에게 보내기 ${(all - rules).toFixed(2)}ms/틱 (초당 20틱이면 코어의 ${(all * 2).toFixed(1)}%)`);
}
