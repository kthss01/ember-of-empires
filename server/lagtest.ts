import { lookup } from '../src/sim/lookup';
import { thinkBot } from '../src/sim/bot';
import { BODY, TICK } from '../src/sim/config';
import { WEAPONS } from '../src/sim/items';
import { pitchFor } from '../src/sim/shots';
import type { ItemId, Unit, Vec2 } from '../src/sim/types';
import type { Bad } from '../src/net/link';
import { borrowed, dice, NONE, Trial } from './trial';

const avg = (l: number[]) => l.reduce((a, b) => a + b, 0) / Math.max(1, l.length);
const at = (l: number[], q: number) => [...l].sort((a, b) => a - b)[Math.min(l.length - 1, Math.floor(l.length * q))] ?? 0;

/** 살림과 싸움을 하는 두 화면을 몇 분 돌려, 내 몸이 얼마나 어긋나고 상대가 얼마나 늦게 보이는지 잰다. */
export function smooth(bad: Bad, minutes: number, seed = 5): string {
  const t = new Trial(seed, ['neoul', 'moru'], bad), drive = borrowed(t, (s, u) => thinkBot(s, lookup(s), u));
  const slip: number[] = [], behind: number[] = [], pending: number[] = []; let last = t.players.map(() => 0);
  while (t.room.phase === 'playing' && t.now < minutes * 60000) {
    t.tick(drive);
    if (t.now < 5000) continue;
    t.players.forEach((p, i) => { if (!p.net || p.net.stats.messages === last[i]) return; last[i] = p.net.stats.messages; slip.push(p.net.stats.slip); behind.push(p.net.stats.behind); pending.push(p.net.stats.pending); });
  }
  const p = t.players[0], sec = t.now / 1000;
  return `어긋남 평균 ${(avg(slip) * 100).toFixed(1)}cm, 95% ${(at(slip, 0.95) * 100).toFixed(1)}cm, 99% ${(at(slip, 0.99) * 100).toFixed(0)}cm | 답 기다림 평균 ${(avg(pending) * 50).toFixed(0)}ms | 상대가 늦게 보임 평균 ${(avg(behind) * 1000).toFixed(0)}ms, 95% ${(at(behind, 0.95) * 1000).toFixed(0)}ms | 받는 양 ${(p.down / sec / 1024).toFixed(1)}KB/s, 보내는 양 ${(p.up / sec / 1024).toFixed(1)}KB/s`;
}

/** 옆으로 오가는 상대를 화면에 보이는 자리만 보고 때린다. 때린 것 가운데 서버가 맞았다고 한 비율 */
export function duel(bad: Bad, weapon: ItemId, most: number, swings: number, seed = 5): { rate: number; swings: number } {
  const t = new Trial(seed, ['neoul', 'moru'], bad, 1, {}, most), s = t.room.state!, rnd = dice(seed * 7 + 1);
  // 자원도 짐승도 없는 평지에서 겨룬다.
  delete s.landSeed; s.units = s.units.filter(u => u.kind === 'hero'); s.nodes = []; s.camps = []; s.relics = []; s.tiles = s.tiles.map(() => -1);
  const a = t.unit(0), b = t.unit(1), arrow = weapon.startsWith('bow') || weapon.startsWith('gun'), gap = arrow ? 14 : 2;
  a.pos = { x: 0, z: 0 }; b.pos = { x: 0, z: gap }; a.gear.weapon = { item: weapon, plus: 0, grade: 0 }; a.ammo = 1e6;
  let side = 1, turnAt = 0, tries = 0, hits = 0, seen = 0, hold = 0;
  // 눈높이에서 가슴을 겨눈다.
  const speed = arrow ? WEAPONS[weapon.startsWith('bow') ? 'bow' : 'gun'].speed! : 1, pitch = arrow ? pitchFor(gap, BODY.chest - 1.45, speed) : 0, flat = (v: Vec2): Vec2 => { const d = Math.hypot(v.x, v.z) || 1; return { x: v.x / d, z: v.z / d }; };
  let was: Vec2 | null = null, stood: Vec2 = { ...b.pos };
  for (let n = 0; tries < swings && n < swings * 400; n++) {
    if (b.activity === 'down') { b.activity = 'idle'; b.pos = { ...stood }; } else stood = { ...b.pos }; // 한 방에 쓰러져도 그 자리에서 이어 간다.
    a.hp = a.maxHp = b.hp = b.maxHp = 1e6; a.stamina = b.stamina = 100; a.fed = b.fed = a.warmth = b.warmth = 100; b.act = null; b.push = { x: 0, z: 0 }; b.poise = 0; a.reloadAt = Math.min(a.reloadAt, s.time + 1);
    const deaths = s.hits.filter(h => h.by === a.id && h.to === b.id && h.id > seen);
    for (const h of deaths) { seen = h.id; hits++; }
    t.tick((p, i) => {
      const net = p.net!, me = net.state.units.find(u => u.id === net.heroId)!, foe = net.state.units.find(u => u.civId !== me.civId && u.kind === 'hero') as Unit | undefined;
      if (i === 1) { if (t.now > turnAt) { side = -side; turnAt = t.now + (arrow ? 900 : 350) + rnd() * (arrow ? 1600 : 700); } const back = me.pos.z < gap - 0.3 ? 0.4 : me.pos.z > gap + 0.3 ? -0.4 : 0; if (Math.abs(me.pos.x) > 4) side = -Math.sign(me.pos.x); net.hold({ ...NONE, dir: flat({ x: side, z: back }) }); return; }
      if (!foe || t.now < 2000) return;
      const v = was ? { x: (foe.pos.x - was.x) / TICK, z: (foe.pos.z - was.z) / TICK } : { x: 0, z: 0 }; was = { ...foe.pos };
      // 화살은 보이는 움직임만큼 앞질러 겨눈다.
      const fly = arrow ? gap / speed : 0, aim = flat({ x: foe.pos.x + v.x * fly - me.pos.x, z: foe.pos.z + v.z * fly - me.pos.z });
      const far = Math.hypot(foe.pos.x - me.pos.x, foe.pos.z - me.pos.z), dir = arrow || far < 1.7 ? { x: 0, z: 0 } : flat({ x: foe.pos.x - me.pos.x, z: foe.pos.z - me.pos.z });
      if (hold > 0) { hold--; net.hold({ ...NONE, aim, aiming: arrow, pitch, attack: hold > 0 }); if (hold === 0) tries++; return; }
      const ready = !me.act && net.state.time >= me.reloadAt && (arrow || far < 1.9) && n % 24 === 0;
      if (ready) hold = weapon.startsWith('bow') ? 20 : 2;
      net.hold({ ...NONE, dir: hold ? { x: 0, z: 0 } : dir, aim, aiming: arrow, pitch, attack: hold > 0 });
    });
    if (!arrow) { a.pos.z = Math.min(a.pos.z, 0.4); }
  }
  for (let k = 0; k < 20; k++) t.tick();
  return { rate: hits / Math.max(1, tries), swings: tries };
}
export async function run(what: string, args: string[], log: (t: string) => void): Promise<void> {
  const only = args[2] === undefined ? -1 : Number(args[2]);
  const cases = ([['지연 없음', { rtt: 0, loss: 0, jitter: 0 }], ['왕복 50', { rtt: 50, loss: 0.01, jitter: 6 }], ['왕복 120', { rtt: 120, loss: 0.02, jitter: 12 }], ['왕복 250', { rtt: 250, loss: 0.03, jitter: 25 }]] as [string, Bad][]).filter((_, i) => only < 0 || i === only);
  if (what === 'smooth') for (const [name, bad] of cases) log(`${name}ms, 빠짐 ${bad.loss * 100}%: ${smooth(bad, Number(args[0] ?? 3))}`);
  if (what === 'duel') for (const w of (args[1] ?? 'blade1,spear1,bow1,gun3').split(',') as ItemId[]) {
    const n = Number(args[0] ?? 120);
    const most = (args[3] ?? '0,5').split(',').map(Number);
    log(`${w}: ${cases.map(([name, bad]) => `${name} ${most.map(m => `되돌리기 ${m * 50}ms까지 ${(duel(bad, w, m, n).rate * 100).toFixed(0)}%`).join(' / ')}`).join(', ')}`);
  }
}
