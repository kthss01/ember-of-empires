import type * as THREE from 'three';
import { Sound } from './audio/sound';
import { Keys } from './input/keyboard';
import { GameView } from './render/scene';
import { TICK } from './sim/config';
import { applyCommand, step } from './sim/step';
import { placementProblem } from './sim/territory';
import type { BuildingType, Command, FactionId, GameState, Order, Unit, Vec2 } from './sim/types';
import { clamp, dist, nearest } from './sim/util';
import { createGame } from './sim/world';
import { groupPlans, planAt, SquadReader, type Plan } from './ui/command';
import { Guide } from './ui/guide';
import { BUILD_MENU, Hud } from './ui/hud';
import { canTurn, Overlay } from './ui/overlay';
import { loadSettings, saveSettings, type Settings } from './ui/settings';
import { eraNews, siegeNews, Watcher, type Signal } from './ui/watch';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const uiRoot = document.querySelector<HTMLElement>('#ui')!;
const view = new GameView(canvas);
const overlay = new Overlay(view);
const sound = new Sound();
const guide = new Guide();
let settings = loadSettings();
let state: GameState = createGame({ seed: 20261224, civs: [{ factionId: 'neoul', heroes: 1 }, { factionId: 'moru', heroes: 0 }] });
let heroId = state.units.find(u => u.hero)!.id;
let watcher = new Watcher(state, 0), squadReader = new SquadReader();
let running = false, ended = false, paused = false;
let selected = new Set<number>(), menu = false, map = false;
let placing: BuildingType | null = null, turn = 0;
let pointer = { x: 0, y: 0, active: false };
/** 가리킨 곳에서 실행될 명령. 지도와 3D 화면이 함께 쓴다. */
let plans: Plan[] = [], planned = 0;
let mapPoint: { at: Vec2; x: number; y: number } | null = null;
let goalsDoneUntil = 0;

const hero = (): Unit => state.units.find(u => u.id === heroId)!;
const mySquads = () => state.squads.filter(s => s.civId === hero().civId);
const picked = () => mySquads().filter((_, i) => selected.has(i));
const indexesOf = (ids: number[]) => mySquads().flatMap((s, i) => (ids.includes(s.id) ? [i] : []));

/** 멀티가 붙으면 이 함수만 서버로 보내는 코드로 바꾼다. */
function send(cmd: Command): boolean {
  const problem = applyCommand(state, cmd);
  if (problem) refuse(problem);
  return !problem;
}
function refuse(text: string): void { hud.notify(text); sound.play('deny'); }

// ---------- 조 명령 ----------

function selectSquad(i: number, add: boolean): void {
  if (i >= mySquads().length) return;
  const only = selected.size === 1 && selected.has(i);
  if (!add) selected = new Set(only ? [] : [i]);
  else { selected = new Set(selected); if (!selected.delete(i)) selected.add(i); }
  planned = 0; sound.play('select');
}
function selectAll(): void {
  const all = mySquads().length;
  selected = new Set(selected.size === all ? [] : Array.from({ length: all }, (_, i) => i));
  planned = 0; sound.play('select');
}
const needSquad = () => refuse('먼저 숫자 키로 조를 고르세요');

function command(at: Vec2): void {
  const squads = picked();
  if (!squads.length) return needSquad();
  const done = planAt(state, squads, at).filter(p => send({ type: 'squadOrder', civId: p.squad.civId, squadId: p.squad.id, order: p.order }));
  if (!done.length) return;
  const groups = groupPlans(done);
  overlay.flash(groups, groups[0].at); view.mark(groups[0].at);
  reply(done.map(p => p.squad.id), groups.map(g => `${g.names.join(', ')}: ${g.text}`).join(' / '), groups[0].at);
  // 일을 멈추게 한 명령은 배운 것으로 치지 않는다.
  if (done.some(p => !p.note)) guide.noteOrder();
}
function quick(kind: 'follow' | 'auto'): void {
  const squads = picked();
  if (!squads.length) return needSquad();
  const order: Order = kind === 'auto' ? { type: 'auto' } : { type: 'follow', unitId: heroId };
  const done = squads.filter(s => send({ type: 'squadOrder', civId: s.civId, squadId: s.id, order }));
  if (done.length) reply(done.map(s => s.id), `${done.map(s => s.name).join(', ')}: ${kind === 'auto' ? '알아서 일합니다' : '따라갑니다'}`);
}
function reply(ids: number[], text: string, at?: Vec2): void {
  hud.notify(text, false); hud.confirmOrder(indexesOf(ids), at); sound.play('order');
}

// ---------- 건설 ----------

function pickBuilding(t: BuildingType): void {
  // 성벽은 처음에 보고 있는 방향을 가로막도록 놓는다.
  if (canTurn(t) && !canTurn(placing)) turn = Math.round(view.yaw / TURN) * TURN;
  placing = placing === t ? null : t;
  sound.play('select');
}
const TURN = Math.PI / 12;
function toggleMenu(): void { menu = !menu && !placing; placing = null; }
/** 가리킨 곳, 너무 멀면 영웅 앞을 건설 위치로 삼는다. */
function aim(): Vec2 {
  const h = hero(), at = pointer.active ? overlay.groundAt(pointer.x, pointer.y) : null;
  return at && dist(at, h.pos) < 45 ? at : { x: h.pos.x + Math.sin(h.facing) * 6, z: h.pos.z + Math.cos(h.facing) * 6 };
}
function confirmPlace(): void {
  if (!placing) return;
  const wall = canTurn(placing);
  if (!send({ type: 'place', civId: hero().civId, building: placing, at: aim(), ...(wall ? { rot: turn } : {}) })) return;
  sound.play('place');
  // 성벽은 여러 개를 잇달아 놓게 되므로 놓기를 끝내지 않는다.
  if (placing !== 'wall') { placing = null; menu = false; }
}

// ---------- 화면 상태와 설정 ----------

function toggleMap(open: boolean): void {
  map = open; mapPoint = null; planned = 0;
  if (map) { placing = null; menu = false; }
}
function togglePause(open: boolean): void { if (running && !ended) { paused = open; keys.clear(); } }
function change(patch: Partial<Settings>): void {
  if (patch.guide && !settings.guide && guide.finished) guide.restart(state);
  settings = { ...settings, ...patch };
  if (patch.guide !== undefined) goalsDoneUntil = 0;
  saveSettings(settings); applySettings();
}
function applySettings(): void {
  sound.volume(settings.sound, settings.sfx, settings.music);
  // 그림자 지도만 끄면 마지막 그림자가 굳어 남는다. 빛의 그림자까지 함께 꺼야 깨끗이 사라진다.
  view.renderer.shadowMap.enabled = settings.shadows;
  view.people.group.parent?.traverse(o => { if ((o as THREE.DirectionalLight).isDirectionalLight) o.castShadow = settings.shadows; });
  hud.showSettings(settings);
}

const hud = new Hud(uiRoot, {
  selectSquad, selectAll, orderSelected: quick, orderAt: command,
  hoverMap: (at, x, y) => { mapPoint = at && { at, x, y }; planned = 0; },
  setPolicy: policy => { if (send({ type: 'setPolicy', civId: hero().civId, policy })) sound.play('select'); },
  pickBuilding, toggleMenu, toggleMap, togglePause, change,
  restartGuide: () => { guide.restart(state); change({ guide: true }); },
  start: (factionId: FactionId) => {
    state = createGame({ seed: (Math.random() * 2 ** 31) | 0, civs: [{ factionId, heroes: 1 }, { factionId: factionId === 'moru' ? 'seori' : 'moru', heroes: 0 }] });
    heroId = state.units.find(u => u.hero)!.id;
    watcher = new Watcher(state, hero().civId); squadReader = new SquadReader(); guide.restart(state);
    keys.clear(); running = true;
  },
}, settings);
uiRoot.prepend(overlay.root); uiRoot.append(overlay.chip);

// ---------- 입력 ----------

const keys = new Keys((code, e) => {
  if (!running || ended) return;
  if (code === 'KeyR' && placing) { if (canTurn(placing)) turn += e.shiftKey ? -TURN : TURN; return; }
  if (e.repeat) return;
  if (code === 'KeyP') return togglePause(!paused);
  if (code === 'KeyN') { change({ sound: !settings.sound }); return hud.notify(settings.sound ? '소리를 켰습니다' : '소리를 껐습니다', false); }
  if (paused) { if (code === 'Escape') togglePause(false); return; }
  const digit = /^Digit(\d)$/.exec(code);
  if (digit && !map && (menu || placing)) { const t = BUILD_MENU[Number(digit[1]) - 1]; if (t) pickBuilding(t); }
  else if (code === 'Digit0' || code === 'Backquote') selectAll();
  else if (digit) selectSquad(Number(digit[1]) - 1, e.shiftKey);
  else if (code === 'KeyB' && !map) toggleMenu();
  else if (code === 'KeyM') toggleMap(!map);
  else if (code === 'KeyQ') quick('follow');
  else if (code === 'KeyR') quick('auto');
  else if (code === 'KeyG') change({ guide: !settings.guide });
  else if (code === 'Escape') {
    if (map) toggleMap(false); else if (placing || menu) { placing = null; menu = false; } else if (selected.size) selected = new Set(); else togglePause(true);
  } else if (code === 'Enter' && !map) { if (placing) confirmPlace(); else if (selected.size) command(aim()); }
});

let drag: { x: number; y: number; moved: number } | null = null;
canvas.addEventListener('pointerdown', e => { pointer = { x: e.clientX, y: e.clientY, active: true }; drag = { x: e.clientX, y: e.clientY, moved: 0 }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', e => {
  pointer = { x: e.clientX, y: e.clientY, active: true };
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  drag = { x: e.clientX, y: e.clientY, moved: drag.moved + Math.abs(dx) + Math.abs(dy) };
  view.yaw -= dx * 0.006 * settings.sens; view.pitch += dy * 0.004 * settings.sens;
});
canvas.addEventListener('pointerup', e => {
  const click = drag && drag.moved < 6;
  drag = null;
  if (!click || !running || paused || ended) return;
  if (placing) return confirmPlace();
  const at = overlay.groundAt(e.clientX, e.clientY);
  if (at && selected.size) command(at);
});
canvas.addEventListener('pointercancel', () => { drag = null; });
canvas.addEventListener('pointerleave', () => { pointer.active = false; planned = 0; });
canvas.addEventListener('wheel', e => { e.preventDefault(); view.distance = clamp(view.distance * Math.exp(e.deltaY * 0.001), 6, 34); }, { passive: false });

// ---------- 매 화면 ----------

function hintFor(h: Unit): string {
  if (h.activity === 'down') return '';
  const site = nearest(state.buildings, h.pos, 7, b => b.civId === h.civId && b.progress < 1);
  if (site) return '<kbd>E</kbd>를 누르고 있으면 함께 짓습니다';
  if (h.carry && h.carry.amount >= 20) return '가득 찼습니다. 화톳마루나 곳간으로 가져가세요';
  if (nearest(state.nodes, h.pos, 3.4)) return '<kbd>E</kbd>를 누르고 있으면 채집합니다';
  if (selected.size && !plans.length) return '시킬 곳을 가리키고 클릭하세요';
  return '';
}

/** 미리보기는 초당 20번쯤이면 충분하다. */
function updatePlans(now: number, live: boolean): void {
  if (now - planned < 48) return;
  planned = now;
  const at = !live || !selected.size || placing ? null : map ? mapPoint?.at ?? null : pointer.active && !(drag && drag.moved >= 6) ? overlay.groundAt(pointer.x, pointer.y) : null;
  plans = at ? planAt(state, picked(), at) : [];
}

function react(s: Signal, h: Unit): void {
  if (s.kind === 'era') { hud.announce(eraNews(s.era)); return sound.play('era'); }
  if (s.kind === 'siege') { hud.announce(siegeNews[s.phase]); return sound.play(s.phase === 'warning' ? 'warning' : s.phase === 'active' ? 'siege' : 'peace'); }
  if (!('at' in s)) return sound.play(s.kind);
  const right = view.toWorld(1, 0), dx = s.at.x - h.pos.x, dz = s.at.z - h.pos.z, far = Math.hypot(dx, dz);
  const pan = (dx * right.x + dz * right.z) / 16;
  if (s.kind === 'complete' || s.kind === 'collapse' || s.kind === 'attacked') sound.play(s.kind, clamp(1.1 - far / 90, 0.35, 1), pan);
  else sound.play(s.kind, far < 1 ? 0.9 : 0.7 * clamp(1 - far / 27, 0, 1) ** 1.6, pan);
}

let last = performance.now(), debt = 0;
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000), live = running && !ended && !paused;
  last = now;
  const h = hero();
  if (live) {
    const r = Number(keys.has('KeyD', 'ArrowRight')) - Number(keys.has('KeyA', 'ArrowLeft'));
    const f = Number(keys.has('KeyW', 'ArrowUp')) - Number(keys.has('KeyS', 'ArrowDown'));
    if (h.activity !== 'down') applyCommand(state, { type: 'heroInput', unitId: h.id, input: { dir: map ? { x: 0, z: 0 } : view.toWorld(r, f), sprint: keys.has('ShiftLeft', 'ShiftRight'), work: keys.has('KeyE'), attack: keys.has('KeyF', 'Space') } });
    for (debt += dt; debt >= TICK; debt -= TICK) step(state, TICK);
    for (const s of watcher.update(state, h, view.people.shown)) react(s, h);
    const reached = guide.update(state, h);
    if (reached && settings.guide) {
      sound.play('goal'); hud.notify(`${reached} 완료`, false);
      if (guide.finished) goalsDoneUntil = now + 9000;
    }
    if (goalsDoneUntil && now > goalsDoneUntil) change({ guide: false });
  } else if (!running) view.yaw += dt * 0.05;
  sound.mood(live && state.siege.phase === 'active');

  const at = placing && aim(), problem = placing && at ? placementProblem(state, h.civId, placing, at) : null, turning = canTurn(placing);
  updatePlans(now, live);
  // 3D 미리보기는 아직 방향을 받지 않아, 성벽과 성문은 화면 위에 윤곽으로 그린다.
  view.setGhost(turning ? null : placing, state, h.civId, at ?? undefined, !problem);
  view.render(state, h, paused ? 0 : dt, new Set(picked().map(s => s.id)));
  const goal = running && settings.guide ? guide.view(state, h, selected.size > 0) : null;
  overlay.root.hidden = !running || ended;
  overlay.update({ aims: map ? [] : plans.map(p => p.at), wall: placing && at && turning ? { type: placing, at, rot: turn, ok: !problem } : null, goal: goal?.at ?? null });
  const tipAt = map ? mapPoint : pointer;
  overlay.showChip(tipAt && plans.length ? groupPlans(plans) : null, tipAt?.x ?? 0, tipAt?.y ?? 0);
  canvas.style.cursor = placing || selected.size ? 'crosshair' : '';
  if (running) hud.update(state, h, {
    selected, squads: mySquads().map(s => squadReader.read(state, s)), placing, placeProblem: problem, menu, map, paused, hint: hintFor(h),
    goal, goalsDone: goalsDoneUntil > now, alerts: watcher.alerts, look: view.toWorld(0, 1), aims: map ? plans.map(p => p.at) : [],
  });
  if (state.winner !== null && !ended) {
    ended = true; map = false; placing = null; menu = false; plans = [];
    sound.play(state.winner === h.civId ? 'era' : 'heroDown');
    hud.showEnd(state, h.civId, () => location.reload());
  }
  requestAnimationFrame(frame);
}
hud.showStart(); applySettings();
requestAnimationFrame(frame);

if (import.meta.env.DEV) {
  Object.assign(window, { __game: {
    get state() { return state; }, view, send,
    /** 화면 확인용으로 시간을 빨리 돌린다. */
    advance(seconds: number) { for (let i = 0; i < seconds / TICK; i++) step(state, TICK); },
  } });
}
