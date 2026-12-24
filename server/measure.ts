import { TICK } from '../src/sim/config';
import { step } from '../src/sim/step';
import { createGame } from '../src/sim/world';
import { diffView, Lens, type View } from '../src/net/view';

interface Tools { seed: number; civs: number; minutes: number; squeezer: () => (t: string) => Promise<number>; gzip: (t: string) => number; now: () => number; log: (t: string) => void }
const kb = (n: number) => (n / 1024).toFixed(1);
const at = (list: number[], q: number) => [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * q))] ?? 0;
const avg = (list: number[]) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);

export async function measure(t: Tools): Promise<void> {
  const s = createGame({ seed: t.seed, difficulty: 'normal', civs: (['neoul', 'moru', 'irang', 'seori'] as const).slice(0, t.civs).map(factionId => ({ factionId, heroes: 0 })) });
  const heroes = s.units.filter(u => u.kind === 'hero'), ticks: number[] = [], costs: number[] = [], rows: string[] = [];
  // 초당 20번과 10번, 그대로와 압축을 함께 잰다.
  const runs = [1, 2].map(every => ({ every, lens: new Lens(), all: heroes.map(() => ({ last: null as View | null, raw: [] as number[], zip: [] as number[], squeeze: t.squeezer() })) }));
  const naive: number[] = [], windows: { min: number; war: boolean; raw: number[]; zip: number[] }[] = [];
  let n = 0;
  while (s.winner === null && s.time < t.minutes * 60) {
    const a = t.now(); step(s, TICK); ticks.push(t.now() - a); n++;
    const min = s.time / 60, slot = n % 1200; // 1분마다 3초를 잰다.
    if (n % 6000 === 20) {
      const text = JSON.stringify(s), part = (k: keyof typeof s) => kb(JSON.stringify(s[k]).length);
      const view = new Lens(); view.begin(s); const v = JSON.stringify(view.look(s, { civId: 0, heroId: heroes[0].id }, null));
      rows.push(`${String(Math.floor(min)).padStart(3)}분 전체 ${kb(text.length)} (gzip ${kb(t.gzip(text))}) = 사람 ${part('units')}[${s.units.length}] 건물 ${part('buildings')}[${s.buildings.length}] 자원 ${part('nodes')}[${s.nodes.length}] 문명 ${part('civs')} 소식 ${part('events')} 칸 ${part('tiles')} | 한 사람의 첫 화면 ${kb(v.length)} (gzip ${kb(t.gzip(v))})`);
    }
    if (slot >= 60) { if (slot === 60) for (const r of runs) for (const p of r.all) p.last = null; continue; }
    if (slot % 20 === 0) naive.push(JSON.stringify(s).length);
    for (const r of runs) {
      if (n % r.every) continue;
      const b = t.now(); r.lens.begin(s);
      const out: string[] = [];
      heroes.forEach((h, i) => { const p = r.all[i], view = r.lens.look(s, { civId: h.civId, heroId: h.id }, p.last); out.push(p.last ? JSON.stringify(diffView(p.last, view)) : ''); p.last = view; });
      if (r.every === 1) costs.push(t.now() - b);
      let bytes = 0, zipped = 0;
      for (const [i, text] of out.entries()) { if (!text) continue; const z = await r.all[i].squeeze(text); r.all[i].raw.push(text.length); r.all[i].zip.push(z); bytes += text.length; zipped += z; }
      if (r.every === 1) { const w = windows.at(-1); if (!w || w.min !== Math.floor(min)) windows.push({ min: Math.floor(min), war: s.siege.phase === 'active', raw: [bytes / heroes.length], zip: [zipped / heroes.length] }); else { w.raw.push(bytes / heroes.length); w.zip.push(zipped / heroes.length); } }
    }
  }
  t.log(`== 씨앗 ${t.seed}, 문명 ${t.civs}, ${(s.time / 60).toFixed(1)}분, 끝: ${s.winReason || '-'}`);
  for (const r of rows) t.log(r);
  t.log(`규칙 한 틱 평균 ${avg(ticks).toFixed(3)}ms, 99% ${at(ticks, 0.99).toFixed(2)}ms, 최대 ${at(ticks, 1).toFixed(1)}ms`);
  t.log(`네 사람 몫을 고르고 견주는 시간 평균 ${avg(costs).toFixed(3)}ms, 99% ${at(costs, 0.99).toFixed(2)}ms`);
  t.log(`상태를 통째로 초당 20번 보내면 한 사람에 ${kb(avg(naive) * 20)}KB/s`);
  for (const r of runs) {
    const raw = r.all.flatMap(p => p.raw), zip = r.all.flatMap(p => p.zip), hz = 20 / r.every;
    t.log(`초당 ${hz}번: 한 번에 평균 ${avg(raw).toFixed(0)}B (95% ${at(raw, 0.95)}B, 최대 ${at(raw, 1)}B), 압축 평균 ${avg(zip).toFixed(0)}B (95% ${at(zip, 0.95)}B) → 한 사람에 ${kb(avg(raw) * hz)}KB/s, 압축 ${kb(avg(zip) * hz)}KB/s`);
  }
  const w = windows.map(x => ({ ...x, r: avg(x.raw) * 20, z: avg(x.zip) * 20 })), worst = [...w].sort((a, b) => b.z - a.z)[0], war = w.filter(x => x.war), calm = w.filter(x => !x.war);
  t.log(`평소 ${kb(avg(calm.map(x => x.z)))}KB/s, 공방전 ${kb(avg(war.map(x => x.z)))}KB/s, 가장 붐빈 때 ${worst?.min}분 ${kb(worst?.z ?? 0)}KB/s (압축 전 ${kb(worst?.r ?? 0)})`);
}
