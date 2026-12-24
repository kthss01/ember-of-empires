import { BUILDINGS, MATCH_SECONDS, TERRITORY_WIN } from './config';
import { civName, clearFallen, engage, heroAttack, revive, soldier, stepBuilding } from './combat';
import { stepResearch } from './era';
import { lookup, type Lookup } from './lookup';
import { goTo, separate } from './move';
import { thinkRival } from './rival';
import { canHurtBuildings, stepSiege } from './siege';
import { isBarrier } from './shape';
import { placementProblem, recomputeTerritory, tileShare } from './territory';
import type { Command, GameState, Order, ResourceKind, Squad, Unit } from './types';
import { length, pushEvent, random } from './util';
import { builder, gatherer, heroMove, heroWork, stepNodes } from './work';
import { makeBuilding } from './world';

export { wantedKind } from './work';

export function applyCommand(state: GameState, cmd: Command): string | null {
  if (state.winner !== null) return '이미 끝난 판입니다';
  switch (cmd.type) {
    case 'heroInput': {
      const u = state.units.find(x => x.id === cmd.unitId);
      if (!u?.hero) return '조종할 수 없는 대상입니다';
      const len = length(cmd.input.dir.x, cmd.input.dir.z);
      if (!Number.isFinite(len)) return '잘못된 입력입니다';
      const k = len > 1 ? 1 / len : 1;
      u.hero = { ...cmd.input, dir: { x: cmd.input.dir.x * k, z: cmd.input.dir.z * k } };
      return null;
    }
    case 'squadOrder': {
      const s = state.squads.find(x => x.id === cmd.squadId && x.civId === cmd.civId);
      if (!s) return '우리 문명의 조가 아닙니다';
      const problem = orderProblem(s, cmd.order);
      if (problem) return problem;
      s.order = cmd.order;
      for (const u of state.units) if (u.squadId === s.id) { u.target = null; u.nav = null; u.thinkAt = 0; }
      return null;
    }
    case 'setPolicy': {
      const c = state.civs.find(x => x.id === cmd.civId);
      if (!c) return '없는 문명입니다';
      c.policy = cmd.policy;
      return null;
    }
    case 'place': {
      const problem = placementProblem(state, cmd.civId, cmd.building, cmd.at, cmd.rot);
      if (problem) return problem;
      makeBuilding(state, cmd.civId, cmd.building, cmd.at, false, cmd.rot ?? 0);
      return null;
    }
    case 'demolish': {
      const b = state.buildings.find(x => x.id === cmd.buildingId && x.civId === cmd.civId);
      if (!b) return '우리 건물이 아닙니다';
      if (b.type === 'hall') return '화톳마루는 허물 수 없습니다';
      if (canHurtBuildings(state) && !isBarrier(b.type)) return '공방전 중에는 성벽과 성문만 허물 수 있습니다';
      const stock = state.civs[cmd.civId].stock;
      for (const k of Object.keys(stock) as ResourceKind[]) stock[k] += b.delivered[k] / 2;
      state.buildings = state.buildings.filter(x => x !== b);
      if (BUILDINGS[b.type].claim) recomputeTerritory(state);
      return null;
    }
  }
}

function orderProblem(s: Squad, o: Order): string | null {
  if (o.type === 'gather' && s.job !== 'gatherer') return '채집꾼에게만 내릴 수 있는 명령입니다';
  if (o.type === 'build' && s.job !== 'builder') return '건설꾼에게만 내릴 수 있는 명령입니다';
  if (o.type === 'attack' && s.job !== 'soldier') return '병사에게만 내릴 수 있는 명령입니다';
  return null;
}

export function step(state: GameState, dt: number): void {
  if (state.winner !== null) return;
  const second = Math.floor(state.time);
  state.time += dt;
  const passed = Math.floor(state.time) - second; // 영토 비율처럼 천천히 변하는 것은 1초에 한 번만 센다.
  stepSiege(state);
  for (const civ of state.civs) if (civ.ai && state.time >= civ.aiThinkAt) {
    civ.aiThinkAt = state.time + (state.difficulty === 'easy' ? 7 : 4) * (0.8 + 0.4 * random(state)); // 어느 쪽이 늘 먼저 움직이지 않게 흩는다.
    for (const cmd of thinkRival(state, civ)) applyCommand(state, cmd);
  }
  if (passed) for (const civ of state.civs) stepResearch(state, civ, passed);
  const L = lookup(state);
  // 틱마다 순서를 뒤집어 먼저 움직이는 이득을 없앤다.
  const n = state.units.length, flip = Math.round(state.time / dt) % 2 === 1;
  for (let i = 0; i < n; i++) {
    const u = state.units[flip ? n - 1 - i : i];
    u.cooldown = Math.max(0, u.cooldown - dt);
    if (u.activity === 'down') revive(state, L, u);
    else if (u.hero) stepHero(state, L, u, dt);
    else stepNpc(state, L, u, dt);
  }
  separate(state, L, passed > 0);
  for (const b of L.buildings) for (const x of b) stepBuilding(state, L, x, dt);
  clearFallen(state);
  if (passed) stepNodes(state);
  checkWinner(state, passed > 0);
}

function stepHero(state: GameState, L: Lookup, u: Unit, dt: number): void {
  u.activity = 'idle';
  heroMove(state, L, u, dt);
  if (u.hero!.attack) heroAttack(state, L, u);
  else if (u.hero!.work) heroWork(state, L, u, dt);
}

function stepNpc(state: GameState, L: Lookup, u: Unit, dt: number): void {
  const order = L.squads.get(u.squadId!)!.order;
  u.activity = 'idle';
  if (order.type === 'follow') {
    if (u.job === 'soldier' && engage(state, L, u, dt, 9)) return;
    const lead = state.units.find(x => x.id === order.unitId && x.activity !== 'down');
    if (lead) goTo(state, L, u, lead.pos, 3 + (u.id % 4), dt);
    return;
  }
  if (u.job === 'soldier') soldier(state, L, u, order, dt);
  else if (order.type === 'guard') goTo(state, L, u, order.at, 3, dt);
  else if (u.job === 'builder') builder(state, L, u, order, dt);
  else gatherer(state, L, u, order, dt);
}

function checkWinner(state: GameState, countLand: boolean): void {
  const alive = state.civs.filter(c => state.buildings.some(b => b.civId === c.id && b.type === 'hall'));
  const win = (id: number, why: string) => { state.winner = id; state.winReason = why; pushEvent(state, `${civName(state, id)}의 승리`); };
  if (alive.length === 1) return win(alive[0].id, '마지막까지 불씨를 지켰습니다');
  if (countLand) for (const c of alive) if (tileShare(state, c.id) >= TERRITORY_WIN) return win(c.id, '대지 대부분을 터전으로 삼았습니다');
  if (state.time >= MATCH_SECONDS) {
    const best = [...alive].sort((a, b) => tileShare(state, b.id) - tileShare(state, a.id))[0];
    if (best) win(best.id, '시간이 끝났을 때 가장 넓은 터전을 가졌습니다');
  }
}
