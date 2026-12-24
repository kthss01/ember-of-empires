import { Keys } from './input/keyboard';
import { GameView } from './render/scene';
import { TICK } from './sim/config';
import { orderAt } from './sim/orders';
import { applyCommand, step } from './sim/step';
import { placementProblem } from './sim/territory';
import type { BuildingType, Command, FactionId, GameState, Unit, Vec2 } from './sim/types';
import { clamp, dist, nearest } from './sim/util';
import { createGame } from './sim/world';
import { BUILD_MENU, Hud } from './ui/hud';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const view = new GameView(canvas);
let state: GameState = createGame({ seed: 20261224, civs: [{ factionId: 'neoul', heroes: 1 }, { factionId: 'moru', heroes: 0 }] });
let heroId = state.units.find(u => u.hero)!.id;
let running = false, ended = false;
let selected: number | null = null, menu = false, map = false;
let placing: BuildingType | null = null, placeAt: Vec2 | null = null;
let pointer = { x: innerWidth / 2, y: innerHeight / 2, active: false };

const hero = (): Unit => state.units.find(u => u.id === heroId)!;
const mySquads = () => state.squads.filter(s => s.civId === hero().civId);

/** 멀티가 붙으면 이 함수만 서버로 보내는 코드로 바꾼다. */
function send(cmd: Command): boolean {
  const problem = applyCommand(state, cmd);
  if (problem) hud.notify(problem);
  return !problem;
}

function command(at: Vec2): void {
  if (selected === null) return hud.notify('먼저 1~4번으로 조를 고르세요');
  const s = mySquads()[selected];
  if (send({ type: 'squadOrder', civId: s.civId, squadId: s.id, order: orderAt(state, s, at) })) view.mark(at);
}

const hud = new Hud(document.querySelector<HTMLElement>('#ui')!, {
  selectSquad: i => { selected = selected === i ? null : i; },
  orderSelected: kind => {
    if (selected === null) return hud.notify('먼저 1~4번으로 조를 고르세요');
    const s = mySquads()[selected];
    send({ type: 'squadOrder', civId: s.civId, squadId: s.id, order: kind === 'auto' ? { type: 'auto' } : { type: 'follow', unitId: heroId } });
  },
  orderAt: command,
  setPolicy: policy => send({ type: 'setPolicy', civId: hero().civId, policy }),
  pickBuilding: t => { placing = placing === t ? null : t; },
  toggleMap: open => toggleMap(open),
  start: (factionId: FactionId) => {
    state = createGame({ seed: (Math.random() * 2 ** 31) | 0, civs: [{ factionId, heroes: 1 }, { factionId: factionId === 'moru' ? 'seori' : 'moru', heroes: 0 }] });
    heroId = state.units.find(u => u.hero)!.id;
    running = true;
  },
});

const keys = new Keys((code, e) => {
  if (!running) return;
  const digit = /^Digit([1-5])$/.exec(code);
  if (digit) {
    const i = Number(digit[1]) - 1;
    if (!map && (menu || placing)) placing = BUILD_MENU[i];
    else if (i < 4) selected = selected === i ? null : i;
  } else if (code === 'KeyB') { menu = !menu && !placing; placing = null; }
  else if (code === 'KeyM') toggleMap(!map);
  else if (code === 'KeyQ') quick('follow');
  else if (code === 'KeyR') quick('auto');
  else if (code === 'Escape') { if (map) map = false; else { placing = null; menu = false; } }
  else if (code === 'Enter' && placing) confirmPlace();
  if (code === 'Space') e.preventDefault();
});
function quick(kind: 'follow' | 'auto'): void {
  if (selected === null) return hud.notify('먼저 1~4번으로 조를 고르세요');
  const s = mySquads()[selected];
  send({ type: 'squadOrder', civId: s.civId, squadId: s.id, order: kind === 'auto' ? { type: 'auto' } : { type: 'follow', unitId: heroId } });
}
function toggleMap(open: boolean): void {
  map = open;
  if (map) { placing = null; menu = false; }
}
/** 가리킨 곳, 너무 멀면 영웅 앞을 건설 위치로 삼는다. */
function aim(): Vec2 {
  const h = hero(), at = pointer.active ? view.groundAt(pointer.x, pointer.y) : null;
  return at && dist(at, h.pos) < 45 ? at : { x: h.pos.x + Math.sin(h.facing) * 6, z: h.pos.z + Math.cos(h.facing) * 6 };
}
function confirmPlace(): void {
  if (!placing) return;
  placeAt = aim();
  if (send({ type: 'place', civId: hero().civId, building: placing, at: placeAt })) { placing = null; menu = false; }
}

let drag: { x: number; y: number; moved: number } | null = null;
canvas.addEventListener('pointerdown', e => { pointer = { x: e.clientX, y: e.clientY, active: true }; drag = { x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  pointer = { x: e.clientX, y: e.clientY, active: true };
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag = { x: e.clientX, y: e.clientY, moved: drag.moved + Math.abs(dx) + Math.abs(dy) };
  view.yaw -= dx * 0.006; view.pitch += dy * 0.004;
});
canvas.addEventListener('pointerup', e => {
  const click = drag && drag.moved < 6;
  drag = null;
  if (!click || !running) return;
  if (placing) return confirmPlace();
  const at = view.groundAt(e.clientX, e.clientY);
  if (at && selected !== null) command(at);
});
canvas.addEventListener('pointercancel', () => { drag = null; });
canvas.addEventListener('wheel', e => { e.preventDefault(); view.distance = clamp(view.distance * Math.exp(e.deltaY * 0.001), 6, 34); }, { passive: false });

function hintFor(h: Unit): string {
  if (h.activity === 'down') return '';
  const site = nearest(state.buildings, h.pos, 7, b => b.civId === h.civId && b.progress < 1);
  if (site) return 'E를 누르고 있으면 함께 짓습니다';
  if (h.carry && h.carry.amount >= 20) return '가득 찼습니다. 화톳마루나 곳간으로 가져가세요';
  if (nearest(state.nodes, h.pos, 3.4)) return 'E를 누르고 있으면 채집합니다';
  if (selected !== null) return `${mySquads()[selected].name}에게 시킬 곳을 클릭하세요`;
  return '';
}

let last = performance.now(), debt = 0;
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const h = hero();
  if (running && !ended) {
    const r = Number(keys.has('KeyD', 'ArrowRight')) - Number(keys.has('KeyA', 'ArrowLeft'));
    const f = Number(keys.has('KeyW', 'ArrowUp')) - Number(keys.has('KeyS', 'ArrowDown'));
    if (h.activity !== 'down') applyCommand(state, { type: 'heroInput', unitId: h.id, input: { dir: map ? { x: 0, z: 0 } : view.toWorld(r, f), sprint: keys.has('ShiftLeft', 'ShiftRight'), work: keys.has('KeyE'), attack: keys.has('KeyF', 'Space') } });
    for (debt += dt; debt >= TICK; debt -= TICK) step(state, TICK);
  } else if (!running) view.yaw += dt * 0.05;
  let problem: string | null = null;
  if (placing) {
    placeAt = aim();
    problem = placementProblem(state, h.civId, placing, placeAt);
  }
  view.setGhost(placing, state, h.civId, placeAt ?? undefined, !problem);
  view.render(state, h, dt, new Set(selected === null ? [] : [mySquads()[selected].id]));
  if (running) hud.update(state, h, { selected, placing, placeProblem: problem, menu, map, hint: hintFor(h) });
  if (state.winner !== null && !ended) { ended = true; hud.showEnd(state, h.civId, () => location.reload()); }
  requestAnimationFrame(frame);
}
hud.showStart();
requestAnimationFrame(frame);

if (import.meta.env.DEV) {
  Object.assign(window, { __game: {
    get state() { return state; }, view, send,
    /** 화면 확인용으로 시간을 빨리 돌린다. */
    advance(seconds: number) { for (let i = 0; i < seconds / TICK; i++) step(state, TICK); },
  } });
}
