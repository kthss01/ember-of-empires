import { describe, expect, it } from 'vitest';
import { COMMAND_TYPES, readCommand, readMessage } from '../src/net/guard';
import { CARDS } from '../src/sim/card-list';
import { BUILDINGS, FOLK_WARS, FOLK_WORKS, JOBS, POLICIES, TICK } from '../src/sim/config';
import { GOOD_NAMES, RECIPES } from '../src/sim/goods';
import { DISHES, ITEMS, NPCS, SLOT_NAMES, VEHICLES } from '../src/sim/items';
import { PERKS } from '../src/sim/perks';
import { applyCommand, step } from '../src/sim/step';
import { TECHS } from '../src/sim/techs';
import { LOOK_PARTS, LOOKS } from '../src/sim/wardrobe';
import { createGame, makeBuilding } from '../src/sim/world';
import type { BuildingType, GameState, ItemId } from '../src/sim/types';
import { dice, NONE, Trial } from '../server/trial';

/** 상대의 것 모두. 사람, 건물, 탈것, 용병, 문명 */
const theirs = (s: GameState, civ: number): string => JSON.stringify([s.civs[civ], s.units.filter(u => u.civId === civ), s.buildings.filter(b => b.civId === civ), s.vehicles.filter(v => v.civId === civ), s.squads.filter(q => q.civId === civ)]);
/** 숫자가 아닌 것이 섞인 자리 */
function rotten(v: unknown, at = ''): string { if (typeof v === 'number') return Number.isNaN(v) ? at : ''; if (typeof v !== 'object' || !v) return ''; for (const [k, x] of Object.entries(v)) { const r = rotten(x, `${at}.${k}`); if (r) return r; } return ''; }

describe('손님이 규칙을 속이려 할 때', () => {
  it.each([1, 2])('지어낸 명령을 쏟아부어도 상대의 것은 그대로이고, 없던 자원이 생기거나 규칙이 멈추지 않는다 (%i)', seed => {
    const s = createGame({ seed: 20 + seed, difficulty: 'normal', civs: [{ factionId: 'neoul', heroes: 2 }, { factionId: 'moru', heroes: 0 }] }), r = dice(seed), me = s.units.find(u => u.hero && u.civId === 0)!;
    const pick = <T>(list: readonly T[]): T => list[Math.floor(r() * list.length)], key = (t: object) => pick(Object.keys(t));
    // 되도록 많은 명령이 통하게 두 문명에 건물, 장비, 기술을 갖춰 준다.
    s.units.forEach(u => { u.bot = null; });
    for (const [civ, c] of s.civs.slice(0, 2).entries()) {
      const hall = s.buildings.find(b => b.civId === civ)!, arm = Object.keys(ITEMS) as ItemId[];
      (Object.keys(BUILDINGS) as BuildingType[]).filter(t => t !== 'hall').forEach((t, i) => makeBuilding(s, civ, t, { x: hall.pos.x + Math.sin(i) * 14, z: hall.pos.z + Math.cos(i) * 14 }, true));
      c.techs = (Object.keys(TECHS) as (typeof c.techs)[number][]).filter((_, i) => i % 5 !== seed); c.era = 3;
      for (const u of s.units.filter(x => x.hero && x.civId === civ)) for (let i = 0; i < 8; i++) u.bag.push({ id: s.nextId++, item: pick(arm), plus: 0, grade: 1 });
    }
    for (let i = 0; i < 10; i++) step(s, TICK);
    const ids = () => r() < 0.6 ? pick([...me.bag, ...s.buildings.filter(b => b.civId === 0), ...s.squads.filter(q => q.civId === 0), me]).id : pick([...s.units, ...s.buildings, ...s.vehicles, ...s.squads, ...s.nodes, ...s.units.flatMap(u => u.bag as { id: number }[]), { id: 0 }, { id: 1e9 }]).id;
    const junk = () => pick<unknown>([null, -1, 0.5, 1e300, NaN, Infinity, '', '__proto__', 'constructor', [], {}, true, '1']);
    const spot = () => ({ x: pick([me.pos.x, s.buildings.at(-1)!.pos.x, r() * 800 - 400]) + r() * 6, z: pick([me.pos.z, s.buildings.at(-1)!.pos.z, r() * 800 - 400]) + r() * 6 });
    const FIELDS: Record<string, () => unknown> = {
      unitId: ids, civId: () => pick([0, 1, 2]), slot: () => pick<unknown>([0, 1, 2, 3, key(SLOT_NAMES), key(SLOT_NAMES), key(me.gear), 'weapon']), act: () => pick(['pick', 'gold', 'reroll', 'slot', 'clear', 'auto']), index: () => Math.floor(r() * 12), card: () => key(CARDS), job: () => pick([key(JOBS), null]),
      id: ids, cell: () => Math.floor(r() * 40), ids: () => [ids(), ids(), ids()], on: () => r() < 0.5, key: () => Math.floor(r() * 6), what: () => pick([null, 'potion', 'bomb', key(DISHES)]), item: () => pick([key(ITEMS), 'potion', 'ammo', 'bomb']), price: () => Math.floor(r() * 9), civ: () => pick([0, 1, 2, 9]),
      perk: () => key(PERKS), part: () => key(LOOK_PARTS), look: () => pick([null, key(LOOKS)]), gem: () => r() < 0.5, for: ids, dish: () => key(DISHES), good: () => pick([key(GOOD_NAMES), key(RECIPES)]), count: () => pick([0, 1, 5, 999]), buy: () => r() < 0.5, kind: () => key(NPCS), vehicle: () => key(VEHICLES), buildingId: ids,
      tech: () => key(TECHS), squadId: ids, order: () => ({ type: pick(['auto', 'follow', 'guard', 'attack']), unitId: ids(), at: spot() }), policy: () => key(POLICIES), from: spot, to: spot, work: () => key(FOLK_WORKS), war: () => key(FOLK_WARS), leadId: ids, building: () => key(BUILDINGS), at: spot, rot: () => pick([0, 1, 50]), dir: () => ({ x: r() * 4 - 2, z: r() * 4 - 2 }),
    };
    /** 이것이 없으면 거의 다 거절된다. 나머지는 있을 때와 없을 때를 반반 본다. */
    const MUST = new Set(['id', 'index', 'item', 'ids', 'dish', 'good', 'count', 'kind', 'vehicle', 'buildingId', 'tech', 'job', 'dir', 'on', 'building', 'at', 'from', 'to', 'part', 'look', 'key', 'what', 'work', 'war', 'squadId', 'order', 'policy', 'price', 'civ', 'perk', 'act', 'buy', 'cell']);
    const who = { unitId: me.id, civId: 0, allies: s.units.filter(u => u.hero && u.civId === 0).map(u => u.id) }, did = new Set<string>(); let before: string[] | null = null;
    for (let n = 0; n < 1000; n++) {
      if (n % 25 === 0) { // 되도록 많은 명령이 통하게 넉넉히 주고, 여기저기로 옮긴다.
        for (const k of Object.keys(s.civs[0].stock) as (keyof typeof s.civs[0]['stock'])[]) s.civs[0].stock[k] = pick([0, 5000, 5000, 5000]);
        const b = pick(s.buildings.filter(x => r() < 0.3 || x.civId === 0)), at = r() < 0.7 ? b.pos : spot(); before = null; me.pos = { x: at.x + 4, z: at.z + 4 }; me.act = null; me.potions = 3; me.vehicleId = null; me.hp = me.maxHp; if (me.activity === 'down') me.activity = 'idle'; if (r() < 0.05) s.civs[0].era = pick([1, 2, 3, 4]); s.civs[0].knowledge = 9000;
      }
      const type = COMMAND_TYPES[n % COMMAND_TYPES.length], raw: Record<string, unknown> = { type };
      for (const [k, make] of Object.entries(FIELDS)) if (r() < (MUST.has(k) ? 0.97 : 0.5)) raw[k] = r() < 0.04 ? junk() : make();
      const cmd = readCommand(raw, who);
      if (!cmd) continue;
      before ??= [theirs(s, 1), theirs(s, 2)];
      if (applyCommand(s, cmd) === null) did.add(type);
      // 장터에서 산 것만 판 사람의 창고를 바꿀 수 있다.
      const after = [theirs(s, 1), theirs(s, 2)];
      if (type !== 'buyGear') for (const i of [0, 1]) if (after[i] !== before[i]) throw new Error(`문명 ${i + 1}의 것이 바뀌었다: ${JSON.stringify(cmd)}`);
      before = after;
      for (const [k, v] of Object.entries(s.civs[0].stock)) if (!(v >= 0)) throw new Error(`${k} ${v} ${JSON.stringify(cmd)}`);
      if (n % 5 === 0) { me.hp = me.maxHp; step(s, TICK); before = null; }
      if (n % 500 === 0) expect(rotten(s)).toBe('');
    }
    expect(rotten(s)).toBe(''); expect(JSON.parse(JSON.stringify(s)).units.length).toBe(s.units.length);
    expect(did.size).toBeGreaterThan(18); // 거의 다 거절당했다면 시험이 아무것도 보지 못한 것이다.
  }, 90_000);
  it('더 멀리 밀고 더 자주 보내도 더 빨리 움직이지 못한다', () => {
    const run = (cheat: boolean) => {
      const t = new Trial(5, ['neoul', 'moru'], { rtt: 0, loss: 0, jitter: 0 }), room = t.room, u = t.unit(0), from = { ...u.pos }; let n = 0;
      for (let i = 0; i < 60; i++) {
        for (let k = 0; k < (cheat ? 3 : 1); k++) { const m = readMessage(JSON.stringify({ t: 'f', n: ++n * (cheat ? 7 : 1), i: [cheat ? 2 : 1, 0, 0, 1, 0, 0], s: cheat ? 1000 : 0 })); if (m) room.receive(0, m); }
        room.tick();
      }
      return Math.hypot(u.pos.x - from.x, u.pos.z - from.z);
    };
    const fair = run(false); expect(fair).toBeGreaterThan(5); expect(run(true)).toBeLessThanOrEqual(fair + 0.01);
  });
  it('남의 자리와 끝난 판에는 손댈 수 없다', () => {
    const t = new Trial(6, ['neoul', 'moru'], { rtt: 0, loss: 0, jitter: 0 }), foe = t.unit(1), was = { ...foe.pos };
    for (let n = 1; n < 40; n++) { t.room.receive(0, readMessage(JSON.stringify({ t: 'f', n, i: [1, 0, 0, 1, 0, 0], s: 0, unitId: foe.id, you: 1, c: [{ type: 'dodge', unitId: foe.id, dir: { x: 1, z: 0 } }] }))!); t.room.tick(); }
    expect(foe.act).toBeNull(); expect(Math.hypot(foe.pos.x - was.x, foe.pos.z - was.z)).toBeLessThan(0.5); expect(foe.hero).toMatchObject({ dir: NONE.dir });
    t.room.receive(1, { t: 'rule', difficulty: 'easy' }); t.room.receive(1, { t: 'start' }); expect(t.room.phase).toBe('playing');
  });
});
