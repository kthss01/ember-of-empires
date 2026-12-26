import { armOf, buildSound, Ears, FAIR, finale, floorAt, fromSky, type Ground, GROUNDS, guardMatter, heatOf, hitMatter, sceneOf, Garage, Herald, isGrand, stageSound, surround, swingOf, type Weather } from './audio/sense';
import type { Sfx } from './audio/sfx';
import { Sound } from './audio/sound';
import { Keys } from './input/keyboard';
import { Pointer } from './input/pointer';
import type { NetGame } from './net/client';
import { Online } from './net/online';
import type { AimMode, Look, Shot } from './render/camera';
import { ramView } from './render/engineAim';
import type { PlaceSpot, TaskView } from './render/placing';
import { GameView } from './render/scene';
import { weatherOf } from './render/weather';
import { buildNear, buildProblem, moveCost, stageOf, taskFor, tasksOf } from './sim/build';
import { BUILDINGS, ERA_NAMES, FACTIONS, HERO, JOBS, SPACING, TICK } from './sim/config';
import { armsOf, braced, reloading, spreadOf, spearsOf } from './sim/arms';
import { costEntries, GOOD_NAMES, startCost } from './sim/goods';
import { BELT, dropNear } from './sim/bag';
import { GRADES, ITEMS, VEHICLES, WEAPONS } from './sim/items';
import { mayBreak, mayHurt } from './sim/law';
import { groundAt, landOf } from './sim/land';
import { lookup } from './sim/lookup';
import { carryMax, weaponOf } from './sim/stats';
import { applyCommand, step } from './sim/step';
import { gap, isBarrier, reachOf } from './sim/shape';
import { STONE } from './sim/shots';
import { linksAt } from './sim/links';
import { nookNear } from './sim/nook';
import { canAfford, clearedBy, nudge, placementIssue, planIssue, siteIssue, snapBarrier, wallLine } from './sim/territory';
import type { Building, BuildingType, Command, Cost, GameState, Mode, Order, ResourceKind, ResourceNode, SkillId, Unit, Vec2, VehicleType, WeaponKind, DishId, Good, StyleId } from './sim/types';
import { clamp, dist } from './sim/util';
import { hitchNear, mountNear, seizable } from './sim/vehicle';
import { gunnerOf, openSeat } from './sim/ride-crew';
import { everyOf } from './sim/ride-gun';
import { mendable } from './sim/ride-care';
import { baseOf, CARE, GUNS, RIDES } from './sim/rides';
import { HOP, nodeNear, nodeProblem, sourceNear } from './sim/work';
import { createGame } from './sim/world';
import { Chronicle } from './ui/chronicle';
import { groupPlans, planAt, SquadReader, type Plan } from './ui/command';
import { Demo } from './ui/demo';
import { endScreen } from './ui/end-screen';
import { rivalEra } from './ui/era-card';
import { claimKey, claimView, type ClaimView } from './ui/flow';
import { EraCoach } from './ui/era-coach';
import { Guide } from './ui/guide';
import { Hud, type Prompt, type RideJob, type Target } from './ui/hud';
import { aimedNode, isFull, nodeTag, siteTag, Trail, type Tag } from './ui/next';
import { canTurn, Overlay, type Reticle } from './ui/overlay';
import { SANDBOX_SEED, setUpSandbox } from './sim/sandbox';
import { testIssue } from './sim/sandbox-build';
import type { Trial } from './ui/sandbox-window';
import { setUpPractice } from './ui/practice';
import { dropAngle, josa, otherWeapon, quickDish, stationNear } from './ui/read';
import { loadSettings, saveSettings, type Settings } from './ui/settings';
import { StartScreen, veilFor, type StartChoice } from './ui/start-screen';
import { doneText, openText, USES } from './ui/uses';
import { visitNear, visitText } from './ui/visit-window';
import { favorProblem } from './sim/visit';
import { dayNews, HORSE_RUN, siegeNews, Watcher, type Signal } from './ui/watch';
import { levelNews } from './ui/cards-window';
import { rankNews } from './ui/jobs-window';
import { bellText, nextFolk, type FolkChoice } from './ui/folk-read';
import { Windows, type WinId } from './ui/windows';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const uiRoot = document.querySelector<HTMLElement>('#ui')!;
const view = new GameView(canvas), rig = view.rig;
const overlay = new Overlay(view);
const sound = new Sound();
const guide = new Guide(), coach = new EraCoach();
let settings = loadSettings();
/** 시작 화면 뒤에 서 있는 판. 놀이를 시작하면 새 판으로 바뀐다. */
const demo = new Demo();
view.people.heroes.posed = demo.hero.id;
let state: GameState = demo.state;
let heroId = demo.hero.id;
/** 멀티의 판. 싱글이면 null이고, 있으면 규칙은 서버가 돌리고 state는 서버가 보여 준 모습이다. */
let net: NetGame | null = null;
let chronicle = new Chronicle(), setup: StartChoice | null = null, epilogue = 0;
let watcher = new Watcher(state), squadReader = new SquadReader();
let running = false, ended = false, paused = false, map = false, optionsOpen = false;
/** 새 판을 막으로 덮어 둔 동안. 시간이 흐르지 않는다. */
let curtain = false;
/** 판에 들어가며 터전을 보여 주는 동안. 화면 표시를 숨긴다. */
let arriving = false;
const raise = (): void => { curtain = false; };
let selected = new Set<number>();
let placing: BuildingType | null = null, turn = 0;
/** 시험 창에서 고른 건물이면 그 주인과 짓는 모습 */
let trial: Trial | null = null;
/** 가리킨 곳에서 실행될 명령. 지도와 3D 화면이 함께 쓴다. */
let plans: Plan[] = [], planned = 0;
let mapPoint: { at: Vec2; x: number; y: number } | null = null;
let goalsDoneUntil = 0;
/** 화면이 가리키는 곳. 매 화면마다 새로 잰다. */
let look: Look | null = null;
/** 눌렀다 바로 떼어도 다음 규칙 계산까지는 누른 것으로 친다. */
let tapped = false, steady = 0, autoWork = false, stallUntil = 0;
/** 휘두르는 중에 R을 누르면 이때(판의 시각)까지 기다렸다가 동작이 끝나는 대로 타거나 내린다. 0이면 기다리지 않는다. */
let boarding = 0;
/** 돌을 쥐고 있는 키와 누른 때. 길게 누르면 겨누고, 놓으면 던진다. */
let grip: { code: string; at: number; key: string } | null = null, stoneAim = false, stoneEye = false, eyeUntil = 0, spent = false, pitched = 0;
const GRIP = 180;

const hero = (): Unit => state.units.find(u => u.id === heroId)!;
const mySquads = () => state.squads.filter(s => s.civId === hero().civId);
const picked = () => mySquads().filter((_, i) => selected.has(i));
/** 고른 조가 없으면 모두에게 시킨다. */
const ordered = () => (selected.size ? picked() : mySquads());
const indexesOf = (ids: number[]) => mySquads().flatMap((s, i) => (ids.includes(s.id) ? [i] : []));
/** 손이 게임 화면에 있는가. 창이나 지도가 열리면 때리고 겨누는 입력을 받지 않는다. */
const handsOn = () => running && !ended && !paused && !map && !windows.open;
const ranged = (w: WeaponKind) => w === 'bow' || w === 'gun';

/** 싱글은 규칙에 바로, 멀티는 서버로 보낸다. */
const apply = (cmd: Command): string | null => (net ? net.order(cmd) : applyCommand(state, cmd));
function send(cmd: Command): boolean {
  const problem = apply(cmd);
  if (problem) refuse(problem);
  return !problem;
}
function refuse(text: string): void { hud.notify(text); sound.play('deny'); }

// ---------- 용병 명령 ----------

function selectSquad(i: number, add: boolean): void {
  if (i >= mySquads().length) return;
  const only = selected.size === 1 && selected.has(i);
  if (!add) selected = new Set(only ? [] : [i]);
  else { selected = new Set(selected); if (!selected.delete(i)) selected.add(i); }
  planned = 0; sound.play('select');
}
function selectAll(): void {
  const all = mySquads().length;
  if (!all) return;
  selected = new Set(selected.size === all ? [] : Array.from({ length: all }, (_, i) => i));
  planned = 0; sound.play('select');
}
/** 첫 조 → 다음 조 → … → 모두 → 고르지 않음 */
function cycleSquads(): void {
  const all = mySquads().length, now = selected.size === 1 ? [...selected][0] : -1;
  if (!all) return;
  if (!selected.size) selectSquad(0, false);
  else if (selected.size > 1 || all === 1) { selected = new Set(); planned = 0; sound.play('select'); }
  else if (now + 1 < all) selectSquad(now + 1, false);
  else selectAll();
}
function command(at: Vec2): void {
  const squads = ordered();
  if (!squads.length) return refuse('거느린 용병이 없습니다');
  const done = planAt(state, squads, at).filter(p => send({ type: 'squadOrder', civId: p.squad.civId, squadId: p.squad.id, order: p.order }));
  if (!done.length) return;
  const groups = groupPlans(done);
  overlay.flash(groups, groups[0].at); view.mark(groups[0].at);
  reply(done.map(p => p.squad.id), groups.map(g => `${g.names.join(', ')}: ${g.text}`).join(' / '), groups[0].at);
}
function quick(kind: 'follow' | 'auto'): void {
  const order: Order = kind === 'auto' ? { type: 'auto' } : { type: 'follow', unitId: heroId };
  const done = ordered().filter(s => send({ type: 'squadOrder', civId: s.civId, squadId: s.id, order }));
  if (done.length) reply(done.map(s => s.id), `${done.map(s => s.name).join(', ')}: ${kind === 'auto' ? '마을을 지킵니다' : '따라갑니다'}`);
}
function reply(ids: number[], text: string, at?: Vec2): void {
  hud.notify(text, false); hud.confirmOrder(indexesOf(ids), at); sound.play('order');
}

// ---------- 주민 명령 ----------

function orderFolk(c: FolkChoice): void { if (send(c.cmd)) { hud.notify(`주민: ${c.name}. ${c.desc}`, false); sound.play('order'); } }

// ---------- 건설 ----------

const TURN = Math.PI / 12;
function pickBuilding(t: BuildingType, test: Trial | null = null): void {
  // 성벽은 보고 있는 방향을 가로막고, 다른 건물은 문이 나를 보게 놓는다.
  turn = Math.round(rig.yaw / TURN) * TURN;
  placing = t; trial = test; lineFrom = null; shifting = null;
  sound.play('select');
  windows.close();
}
/** 옮기고 있는 건물. placing이 있을 때만 뜻이 있다. */
let shifting: Building | null = null;
function moveBuilding(b: Building): void { pickBuilding(b.type); shifting = b; turn = b.rot; }
/** 가리킨 곳. 너무 멀거나 하늘이면 몸 앞을 건설 위치로 삼는다. */
function groundSpot(): Vec2 {
  const h = hero(), free = !pointer.steering && pointer.inside, at = view.groundAt(free ? pointer.x : innerWidth / 2, free ? pointer.y : innerHeight / 2), f = rig.toWorld(0, 1);
  const far = placing ? Math.max(8, reachOf(placing) + 2) : 8; // 큰 건물이 몸과 겹치지 않을 만큼 앞에 놓는다.
  return at && dist(at, h.pos) < 45 ? at : { x: h.pos.x + f.x * far, z: h.pos.z + f.z * far };
}
const placeCiv = (): number => (trial?.foe ? state.civs.find(c => !c.wild && c.id !== hero().civId)!.id : hero().civId);
/** 성벽은 가까운 성벽 끝에 맞붙이고, 다른 건물은 걸리는 것을 비켜 가까운 빈자리로 옮긴다. */
let nudged: { key: string; at: Vec2 } = { key: '', at: { x: 0, z: 0 } };
function placeSpot(): Vec2 {
  const at = groundSpot(), civId = placeCiv();
  if (isBarrier(placing!)) return snapBarrier(state, civId, at, turn, placing!);
  if (trial) return at; // 시험 모드는 온 땅에 세우므로 가리킨 자리 그대로 놓는다.
  const key = `${placing} ${turn.toFixed(2)} ${Math.round(at.x * 4)} ${Math.round(at.z * 4)} ${state.buildings.length} ${state.nodes.length} ${state.tileVersion} ${shifting?.id ?? ''}`;
  if (key !== nudged.key) nudged = { key, at: nudge(state, civId, placing!, at, turn, hero().pos, shifting?.id) };
  return nudged.at;
}
/** 터 닦을 자재가 모자라면 밑그림으로 놓는다. */
const asPlan = (): boolean => !!placing && !trial && !canAfford(state.civs[hero().civId].stock, startCost(placing));
/** 성벽을 끌기 시작한 자리. 3m 넘게 끌면 한 줄로 잇는다. */
let lineFrom: Vec2 | null = null;
const lineTo = (): Vec2 | null => { const to = lineFrom && groundSpot(); return to && dist(lineFrom!, to) > 3 ? to : null; };
/** 지금 놓일 자리들 */
function placeSpots(): PlaceSpot[] {
  if (!placing) return [];
  const civId = hero().civId, to = lineTo();
  if (to) return wallLine(state, civId, lineFrom!, to, asPlan());
  const at = placeSpot(), rot = turn, issue = trial ? testIssue(state, placeCiv(), placing, at, rot) : shifting ? siteIssue(state, civId, placing, at, rot, shifting.id) : (asPlan() ? planIssue : placementIssue)(state, civId, placing, at, rot);
  return [{ at, rot, issue, ties: issue || trial ? [] : [...new Set(tiesAt(at).map(l => l.to.pos))] }];
}
/** 여기 놓으면 주고받을 이웃 덤 */
function tiesAt(at: Vec2) { const t = linksAt(state, hero().civId, placing!, at, turn, shifting?.id); return [...t.gets, ...t.gives]; }
/** 끌던 단추를 놓았을 때 */
function endLine(): void {
  const from = lineFrom, to = lineTo();
  if (!from || !to || !document.hasFocus()) { lineFrom = null; if (document.hasFocus()) confirmPlace(); return; }
  lineFrom = null;
  if (send({ type: 'placeLine', civId: hero().civId, from, to, ...(asPlan() && { plan: true }) })) sound.play('place');
}
/** 놓기 전에 알려 줄 말: 이을 칸 수와, 치우며 얻을 것 */
function placeNote(spots: PlaceSpot[], clears: ResourceNode[]): string {
  if (placing && trial) return '재료 없이 세웁니다';
  const bad = spots.filter(s => s.issue), gain: Cost = {};
  for (const n of clears) gain[n.kind] = (gain[n.kind] ?? 0) + n.amount * SPACING.clear;
  const one = spots.length === 1 && !spots[0].issue ? spots[0] : null, cost = shifting ? costEntries(moveCost(shifting)) : [];
  return [
    one ? tiesAt(one.at).map(l => `${BUILDINGS[l.to.type].name} 곁: ${l.rule.text}`).filter((t, i, all) => all.indexOf(t) === i).slice(0, 2).join(', ') : '',
    cost.length ? `옮기는 데 ${cost.map(([g, n]) => `${GOOD_NAMES[g]} ${n}`).join(', ')}` : '',
    one && !shifting && asPlan() ? '자재가 모자라 밑그림으로 놓습니다' : '',
    lineTo() ? `성벽 ${spots.length - bad.length}칸 잇기` : placing === 'wall' ? '끌면 한 줄로 이어집니다' : '',
    bad.length && bad.length < spots.length ? `${bad.length}칸은 못 놓음: ${bad[0].issue!.text}` : '',
    clears.length ? `터를 닦으며 ${costEntries(gain).map(([g, n]) => `${GOOD_NAMES[g]} ${Math.round(n)}`).join(', ')} 얻음` : '',
  ].filter(Boolean).join(' · ');
}
function confirmPlace(more = false): void {
  if (!placing) return;
  const civId = hero().civId, at = placeSpot();
  if (trial) { if (!send({ type: 'test', unitId: hero().id, test: { act: 'build', building: placing, at, rot: turn, ...trial } })) return; }
  else if (!send(shifting ? { type: 'move', civId, buildingId: shifting.id, at, rot: turn } : { type: 'place', civId, building: placing, at, rot: turn, ...(asPlan() && { plan: true }) })) return;
  sound.play('place');
  if (shifting || (placing !== 'wall' && !more)) placing = null; // 성벽과 Shift를 누른 건물은 여러 개를 잇달아 놓는다.
}

// ---------- 창과 화면 상태 ----------

/** 창이 열리면 마우스를 놓고, 모두 닫히면 다시 잡는다. */
function regrip(): void { if (handsOn() && settings.lock) pointer.lock(); else pointer.release(); }
function openWindow(id: WinId, placeId: number | null = null): void {
  if (!running || ended) return;
  placing = null; map = false; autoWork = false;
  windows.show(id, placeId); regrip();
}
function toggleWindow(id: WinId): void { if (windows.open === id) windows.close(); else openWindow(id); }
function toggleMap(open: boolean): void {
  map = open; mapPoint = null; planned = 0;
  if (map) { placing = null; windows.close(); }
  regrip();
}
function togglePause(open: boolean): void {
  if (!running) { optionsOpen = open; hud.options(open); if (!open) opening.focus(); return; }
  if (ended) return;
  paused = open; keys.clear(); if (open) windows.close();
  online.menu(open);
  regrip();
}
function change(patch: Partial<Settings>): void {
  if (patch.guide && !settings.guide && guide.finished) guide.restart(state, hero().civId);
  settings = { ...settings, ...patch };
  if (patch.guide !== undefined) goalsDoneUntil = 0;
  if (patch.lock !== undefined) { pointer.broken = false; regrip(); }
  saveSettings(settings); applySettings();
}
function applySettings(): void {
  sound.volume(settings.sound, settings.sfx, settings.music, settings.nature);
  view.setShadows(settings.shadows);
  rig.shakeScale = settings.shake;
  hud.showSettings(settings);
}
function restart(choice: StartChoice): void {
  const { faction, rival, difficulty, mode } = (setup = choice);
  state = createGame({ difficulty, mode, seed: mode === 'sandbox' ? SANDBOX_SEED : (Math.random() * 2 ** 31) | 0, civs: [{ factionId: faction, heroes: 1 }, { factionId: rival, heroes: 0 }] });
  if (mode === 'duel') setUpPractice(state); else if (mode === 'sandbox') setUpSandbox(state);
  begin(state.units.find(u => u.hero && !u.bot)!, mode);
}
/** 판에 들어선다. 멀티는 서버가 시간을 돌리므로 막으로 덮지 않는다. */
function begin(h: Unit, mode: Mode): void {
  sound.civ(state.civs[h.civId].factionId); ears = new Ears(); herald = new Herald(); garage = new Garage(); hearAt = rollAt = 0; closing = null;
  heroId = h.id; selected = new Set(); debt = lag = 0; boarding = 0; stallUntil = 0; planned = 0; goalsDoneUntil = 0; hop = null; trail.reset();
  placing = null; map = paused = ended = tapped = autoWork = false; plans = []; look = null; chronicle = new Chronicle();
  watcher = new Watcher(state); squadReader = new SquadReader(); guide.restart(state, h.civId); coach.reset(); view.effects.reset(state); view.pageant.reset();
  view.people.heroes.posed = null; view.people.shown.clear(); // 앞 장면의 자리와 방향에서 돌아서거나 달려오지 않게 한다
  // 싸움터에서는 상대를, 문명 판에서는 화톳마루 너머 우리 터를 보며 시작한다.
  const at = mode === 'sandbox' ? { x: h.pos.x, z: h.pos.z - 10 } : mode === 'duel' ? state.units.find(u => u.civId !== h.civId)!.pos : state.buildings.find(b => b.civId === h.civId && b.type === 'hall')!.pos;
  rig.yaw = Math.atan2(h.pos.x - at.x, h.pos.z - at.z) + (mode === 'match' ? 0.5 : 0); rig.pitch = 0.24;
  keys.clear(); running = true; curtain = !net; rig.stage = null; rig.mode = 'none';
  // 터전을 높은 곳에서 한 번 보여 준 뒤 몸으로 내려온다. 무엇이든 누르면 바로 내려온다.
  if (mode === 'match' && !calm() && state.time < 5) rig.show({ at, aim: 2, yaw: rig.yaw + 0.9, distance: 46, height: 24, go: 0, hold: 1.5, back: 2.4, spin: -0.12 });
  arriving = rig.showing;
  hud.open();
  regrip();
}

const windows = new Windows({ send: cmd => { const ok = send(cmd); if (ok) sound.play('select'); return ok; }, pick: pickBuilding, move: moveBuilding, closed: () => regrip(), reset: () => { windows.close(); restart(setup!); raise(); hud.notify('처음 상태로 되돌렸습니다', false); }, tick: () => sound.play('select') });

const hud = new Hud(uiRoot, {
  selectSquad, selectAll: cycleSquads, orderSelected: quick, orderAt: command, orderFolk,
  hoverMap: (at, x, y) => { mapPoint = at && { at, x, y }; planned = 0; },
  toggleWindow, toggleMap, togglePause, change,
  restartGuide: () => { guide.restart(state, hero().civId); change({ guide: true }); },
  skill: useSkill, belt: useBelt, swap,
});
uiRoot.prepend(overlay.root); uiRoot.append(windows.root, overlay.chip);

const online = new Online(uiRoot, { enter: game => { net = game; state = game.state; begin(state.units.find(u => u.id === game.heroId)!, state.mode); }, refuse });

// ---------- 몸 쓰기 ----------

function useSkill(slot: number): void { boarding = 0; if (send({ type: 'skill', unitId: heroId, slot })) autoWork = false; else hud.refuse(String(slot)); }
/** 탄창을 채운다. 곁에 탈것이 있으면 R은 타기가 먼저다. */
function reload(): void { if (!hero().filling) send({ type: 'reload', unitId: heroId }); }
function throwBomb(key: string): void { if (!send({ type: 'throw', unitId: heroId })) hud.refuse(key); }
function drink(key: string): void { if (send({ type: 'drink', unitId: heroId })) sound.play('drink'); else hud.refuse(key); }
function eat(dish: DishId | null, key: string): void {
  if (!dish || !(hero().dishes[dish] ?? 0)) { hud.refuse(key); return refuse('먹을 요리가 없습니다. 화덕에서 만드세요'); }
  send({ type: 'eat', unitId: heroId, dish });
}
function throwStone(key: string, aimed = false): void { if (send({ type: 'stone', unitId: heroId, aimed })) pitched++; else hud.refuse(key); }
/** 4~7 키의 빠른 칸. code는 누르고 있는 키이고, 화면의 칸을 눌렀으면 없다. */
function useBelt(i: number, code?: string): void {
  const what = (hero().belt ?? BELT)[i], key = `belt${i}`;
  if (!what) { hud.refuse(key); return refuse('빈 칸입니다. 가방(I)에서 물약, 음식, 수류탄을 놓으세요'); }
  if (what === 'stone') { if (code && hero().vehicleId === null) grip = { code, at: performance.now(), key }; else throwStone(key); return; }
  if (what === 'potion') drink(key); else if (what === 'bomb') throwBomb(key); else eat(what === 'meal' ? quickDish(hero()) : what, key);
}
function swap(): void {
  const h = hero(), g = h.spare?.weapon ? null : otherWeapon(h);
  // 둘째 자리가 비었으면 가방에서 가장 센 다른 무기를 그 자리에 차고 이어서 바꿔 든다.
  if (g && !send({ type: 'equip', unitId: heroId, index: h.bag.indexOf(g), slot: 'spare' })) return hud.refuse('swap');
  if (!h.spare?.weapon && !g) { hud.refuse('swap'); return refuse('바꿔 들 다른 무기가 없습니다'); }
  if (!send({ type: 'swapArms', unitId: heroId })) hud.refuse('swap');
}
function dodge(): void { autoWork = false; boarding = 0; send({ type: 'dodge', unitId: heroId, dir: walk() }); }
function walk(): Vec2 {
  const arrows = !windows.open; // 창에서는 화살표가 고르는 키다.
  const r = Number(keys.has('KeyD') || (arrows && keys.has('ArrowRight'))) - Number(keys.has('KeyA') || (arrows && keys.has('ArrowLeft')));
  const f = Number(keys.has('KeyW') || (arrows && keys.has('ArrowUp'))) - Number(keys.has('KeyS') || (arrows && keys.has('ArrowDown')));
  return rig.toWorld(r, f);
}
const steed = (h: Unit) => (h.vehicleId === null ? undefined : state.vehicles.find(v => v.id === h.vehicleId));
/** 지금 타거나 내릴 수 있는가. 달리는 말에서는 멈춰 선 뒤에 내린다. */
const settled = (h: Unit): boolean => !h.act && Math.abs(steed(h)?.speed ?? 0) <= 6.5;
function board(h: Unit): void {
  if (h.vehicleId === null && !mountNear(state, h) && !seizable(state, h)) return refuse('가까이에 탈것이 없습니다');
  if (settled(h)) { boarding = 0; send({ type: 'ride', unitId: heroId }); }
  else { boarding = state.time + 2.5; tapped = false; }
}
/** 규칙이 한 번 나아갈 때마다 부른다. 동작이 끝난 바로 그때 탄다. */
function boardLater(): void {
  if (!boarding) return;
  const h = hero();
  if (h.activity === 'down' || state.time > boarding) boarding = 0;
  else if (settled(h)) { boarding = 0; if (h.vehicleId !== null || mountNear(state, h) || seizable(state, h)) send({ type: 'ride', unitId: heroId }); }
}
const working = (h: Unit) => (h.activity === 'gather' || h.activity === 'build') && (autoWork || keys.has('KeyE'));

/** 근접 공격은 앞쪽 가까운 적에게 살짝 맞춰 준다. */
function meleeAim(h: Unit, dir: Vec2): Vec2 {
  if (!settings.assist) return dir;
  let best = dir, score = Math.cos(0.62);
  const reach = armsOf(h).reach + 1.5;
  for (const u of state.units) {
    const dx = u.pos.x - h.pos.x, dz = u.pos.z - h.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.3 || d > reach || !mayHurt(state, h.civId, u)) continue;
    const c = (dx * dir.x + dz * dir.z) / d;
    if (c > score) { score = c; best = { x: dx / d, z: dz / d }; }
  }
  return best;
}
/** 겨누는 손의 흔들림. 걷거나 지치거나 오래 당기고 있으면 커진다. */
function handSway(h: Unit, now: number): { x: number; y: number } {
  if (rig.mode !== 'bow' && rig.mode !== 'gun') { steady = 0; return { x: 0, y: 0 }; }
  if (h.draw < 1) steady = now;
  const focus = (h as Unit & { focus?: Unit['haste'] }).focus; // 숨 고르기. 전투 규칙이 붙이는 효과라 없을 수도 있다.
  if (focus && focus.until > state.time) return { x: 0, y: 0 };
  const moving = !!h.hero && (h.hero.dir.x !== 0 || h.hero.dir.z !== 0), t = now / 1000;
  const amp = 0.004 + (moving ? 0.008 : 0) + (1 - h.stamina / HERO.stamina) * 0.012 + Math.min(0.02, Math.max(0, now - steady - 1500) / 90000);
  return { x: amp * (Math.sin(t * 1.7) + 0.5 * Math.sin(t * 3.9 + 1)), y: amp * 1.5 * (Math.sin(t * 2.3 + 2) + 0.4 * Math.sin(t * 5.1)) };
}

/** 캐던 것이 다했을 때 이어서 걸어갈 같은 자원. E를 누르고 있거나 박자를 이어 가는 동안에만 잇는다. 톡 눌러 두기만 해서는 하나로 끝난다. */
let hop: { at: Vec2; until: number } | null = null, heldAt = 0, lilting = false;
const trail = new Trail();
/** 건물 곁의 일(거두기, 읽기, 쉬기)을 하는 중인가. 톡 눌러 두고 자리를 비워도 끝없이 이어지지 않게 READ초 뒤에 멈춘다. */
const READ = 20;
let nookSince = 0;
function idling(h: Unit, now: number): boolean {
  const n = (autoWork || keys.has('KeyE')) && !nodeNear(state, h) && !buildNear(lookup(state), h) ? nookNear(state, lookup(state), h) : null;
  if (!n) { nookSince = 0; return false; }
  if (h.rhythm > 0.1 || !nookSince) nookSince = now;
  if (n.wait > 0 || now - nookSince > READ * 1000) { autoWork = false; nookSince = 0; }
  return true;
}
function follow(h: Unit, moving: boolean): Vec2 | null {
  const held = keys.has('KeyE'), now = performance.now();
  // 길게 눌렀다 떼면 멈추고, 톡 눌렀으면 이어서 일한다.
  if (held) heldAt ||= now; else if (heldAt) { if (now - heldAt > 350) autoWork = false; heldAt = 0; }
  trail.update(state, h);
  if (idling(h, now)) { trail.reset(); hop = null; return null; }
  if (h.activity === 'gather') { lilting = h.rhythm > 0; hop = null; return null; }
  const kind = trail.kind;
  if (moving || !handsOn() || placing || !kind || !(autoWork || held) || h.activity !== 'idle' || h.vehicleId !== null || h.act || buildNear(lookup(state), h)) { hop = null; return null; }
  if (isFull(state, h) || nodeNear(state, h)?.kind === kind) { if (isFull(state, h)) autoWork = false; hop = null; return null; }
  if (!hop) {
    const n = held || lilting ? sourceNear(state, h, kind, HOP) : null;
    if (!n) { autoWork = false; return null; }
    hop = { at: { ...n.pos }, until: state.time + 3.5 };
  }
  if (state.time > hop.until || dist(hop.at, h.pos) < 1.6) { hop = null; if (!held) autoWork = false; return null; }
  const d = dist(hop.at, h.pos);
  return { x: (hop.at.x - h.pos.x) / d, z: (hop.at.z - h.pos.z) / d };
}

/** 키와 마우스를 규칙이 아는 입력으로 바꾼다. */
function control(h: Unit): void {
  const w = weaponOf(h), arms = armsOf(h), guards = arms.guard > 0 || !!arms.slip, shoots = ranged(w) || !!arms.toss, hands = handsOn() && !placing, car = steed(h), riding = !!car && !openSeat(state, h), gunner = !!car && !!GUNS[car.type] && gunnerOf(car) === h.id;
  const steps = map || (boarding && riding) ? { x: 0, z: 0 } : walk(), moving = steps.x !== 0 || steps.z !== 0, on = follow(h, moving), dir = on ?? steps, busy = working(h) || !!on;
  if (moving || h.activity === 'fight' || h.activity === 'down') autoWork = false;
  // 돌: 길게 누르면 겨누고, 놓거나 왼쪽을 누르면 던진다. 오른쪽을 누르면 그만둔다.
  if (grip && (!hands || busy || car || h.activity === 'down' || pointer.right)) grip = null;
  const flying = !!h.act?.stone?.aimed && !h.act.done, let_go = !!grip && (!keys.has(grip.code) || pointer.left || tapped), cocked = !!grip && performance.now() - grip.at > GRIP;
  stoneAim = !!grip && cocked || flying;
  if (stoneAim) eyeUntil = state.time + 0.75; // 던진 돌이 닿는 것을 볼 때까지 눈을 거두지 않는다.
  if (grip && let_go && (pointer.left || tapped)) spent = true; // 던지느라 누른 왼쪽은 휘두르기로 치지 않는다.
  if (grip) tapped = false; else if (!pointer.left && !tapped) spent = false;
  stoneEye = stoneAim || (hands && !car && !busy && !pointer.left && !pointer.right && !keys.has('ShiftLeft', 'ShiftRight') && (!h.act || !!h.act.stone) && h.activity !== 'down' && state.time < eyeUntil && eyeUntil - state.time < 1);
  const attack = !grip && !flying && !spent && hands && !busy && !boarding && (pointer.left || tapped), right = hands && pointer.right && (pointer.steering || !!riding || shoots || guards);
  const aiming = stoneAim || shoots && !riding && (right || (!!arms.draw && attack));
  rig.mode = !hands || riding ? 'none' : aiming || stoneEye ? (stoneEye || arms.toss ? 'bow' : (w as AimMode)) : right && guards ? 'guard' : 'none';
  rig.scope = h.gear.weapon ? ITEMS[h.gear.weapon.item].style ?? null : null;
  const sprint = keys.has('ShiftLeft', 'ShiftRight') && moving;
  rig.tall = car && riding ? Math.max(0, RIDES[car.type].height - 1.1) * (GUNS[car.type] ? 1 : 0.4) : 0;
  rig.sprint = sprint && h.stamina > 1 && !h.act;
  const ahead = rig.toWorld(0, 1), aim = !look || look.distance < 1.2 ? ahead : look.dir;
  apply({ type: 'heroInput', unitId: h.id, input: {
    dir, sprint, work: autoWork || (handsOn() && keys.has('KeyE')), attack, block: right && !shoots && !stoneAim, ...(stoneAim && { stone: true }), aiming: aiming || (gunner && hands),
    aim: shoots || riding || grip || flying ? aim : meleeAim(h, aim), pitch: look?.pitch ?? 0,
  } });
  if (grip && let_go) { const key = grip.key; grip = null; throwStone(key, cocked); }
}

// ---------- 입력 ----------

const pointer: Pointer = new Pointer(canvas, {
  mayLock: () => handsOn() && settings.lock,
  look: (dx, dy) => {
    if (!running || ended || paused || map) return;
    const k = settings.sens * (rig.mode === 'bow' || rig.mode === 'gun' ? settings.aimSens : 1);
    rig.turn(dx * 0.0042 * k, dy * 0.0034 * k * (settings.invert ? -1 : 1));
  },
  wheel: delta => {
    if (placing && isBarrier(placing)) turn += Math.sign(delta) * TURN; else if (rig.mode === 'none') rig.zoom(delta * 0.001);
  },
  press: button => {
    rig.cut();
    if (!handsOn()) return;
    const h = hero();
    if (placing === 'wall' && button === 0 && !trial) { lineFrom = groundSpot(); return; } // 놓을 때까지 끌어 잇는다.
    if (placing) { if (button === 0) confirmPlace(keys.has('ShiftLeft', 'ShiftRight')); else if (button === 2) { if (lineFrom) lineFrom = null; else placing = null; } pointer.clear(); return; }
    if (button !== 0 || h.activity === 'down') return;
    boarding = 0;
    if (working(h)) send({ type: 'beat', unitId: heroId }); else if (!hop) tapped = true;
  },
  freed: () => { tapped = false; },
  refused: () => hud.notify('마우스를 움직이면 둘러봅니다. 화면 가장자리에 대면 그쪽으로 계속 돕니다', false),
});

const keys: Keys = new Keys((code, e) => {
  if (optionsOpen && (code === 'Escape' || code === 'KeyP')) return togglePause(false);
  if (!running || ended) return;
  rig.cut();
  if (code === 'KeyR' && placing) { if (canTurn(placing)) turn += e.shiftKey ? -TURN : TURN; return; }
  if (code === 'Tab' && !windows.open && !map && !paused) { e.preventDefault(); if (!e.repeat) openWindow('bag'); return; }
  if (windows.open && !paused) {
    if (/^(Arrow|Enter|Space)/.test(code)) e.preventDefault();
    if (windows.key(code)) return;
  }
  if (e.repeat) return;
  if (code === 'KeyP') return togglePause(!paused);
  if (code === 'KeyN') { change({ sound: !settings.sound }); return hud.notify(settings.sound ? '소리를 켰습니다' : '소리를 껐습니다', false); }
  if (paused) { if (code === 'Escape') togglePause(false); return; }
  if (code === 'Escape') { if (map) toggleMap(false); else if (lineFrom) lineFrom = null; else if (placing) placing = null; else if (selected.size) selected = new Set(); else togglePause(true); return; }
  const screen = SCREENS[code] ?? (code === 'KeyO' && state.mode === 'sandbox' ? 'test' : undefined);
  if (screen) return toggleWindow(screen);
  switch (code) {
    case 'KeyM': return toggleMap(!map);
    case 'KeyG': return change({ guide: !settings.guide });
    case 'KeyY': return hud.toggleStock();
    case 'KeyZ': return cycleSquads();
    case 'KeyC': if (mySquads().length) quick('follow'); return;
    case 'KeyU': { const c = nextFolk(state, hero()); if (c) orderFolk(c); return; }
    case 'KeyV': if (mySquads().length) quick('auto'); return;
    case 'Backquote': if (pointer.locked) pointer.release(); else regrip(); return;
  }
  if (!handsOn()) return;
  const h = hero(), digit = /^Digit([1-7])$/.exec(code)?.[1];
  if (code === 'KeyX') { if (mySquads().length) { const at = pointAt(); if (at) command(at); } return; }
  if (code === 'Enter' && placing) return confirmPlace();
  if (h.activity === 'down') return;
  if (code === 'Space') return dodge();
  if (digit) { if (Number(digit) > 3) useBelt(Number(digit) - 4, code); else useSkill(Number(digit) - 1); return; }
  if (code === 'KeyQ') { if (h.vehicleId !== null && !openSeat(state, h)) { const v = steed(h); if (v && RIDES[v.type].seats) send({ type: 'seat', unitId: heroId }); return; } return swap(); }
  if (code === 'KeyH') { if (send({ type: 'swapJob', unitId: heroId })) { hud.notify(`${JOBS[h.job].name}${h.job === 'crafter' ? '으로' : '로'} 맞바꿨습니다`, false); sound.play('equip'); } return; }
  if (code === 'KeyR') { if (h.vehicleId === null && !mountNear(state, h) && !seizable(state, h) && armsOf(h).mag) return reload(); return board(h); }
  if (code === 'KeyE') { if (settings.autoWork) autoWork = !autoWork; return; }
  if (code === 'KeyF') {
    if (working(h)) { send({ type: 'beat', unitId: heroId }); return; }
    const v = steed(h);
    if (v && v.rider === h.id && (v.tow !== undefined || hitchNear(state, v))) { send({ type: 'hitch', unitId: heroId }); return; }
    const b = stationNear(state, h), visit = visitNear(state, h);
    if (visit === 'hamlet' && !favorProblem(state, h)) { if (send({ type: 'favor', unitId: heroId })) sound.play('equip'); return; }
    if (visit) return openWindow('visit');
    if (b) openWindow('place', b.id); else refuse('가까이에 우리 건물이 없습니다');
  }
});
const SCREENS: Record<string, WinId> = { KeyB: 'build', KeyI: 'bag', KeyK: 'card', KeyT: 'tech', KeyJ: 'job', KeyL: 'victory' };
const pointAt = (): Vec2 | null => (pointer.steering || !pointer.inside ? view.groundAt(innerWidth / 2, innerHeight / 2) : view.groundAt(pointer.x, pointer.y));

// ---------- 소식과 소리 ----------

/** 다 지은 순간: 처음이면 크게, 다음부터는 한 줄로 이제 무엇을 할 수 있는지 알린다. */
function built(at: Vec2): void {
  const b = state.buildings.find(x => dist(x.pos, at) < 0.5);
  if (!b || !USES[b.type] || state.time - (b.doneAt ?? 0) > 3) return; // 옮긴 건물은 조용히
  const text = doneText(state, b), first = !state.buildings.some(o => o !== b && o.civId === b.civId && o.type === b.type && o.progress >= 1);
  if (first) hud.announce({ title: `${BUILDINGS[b.type].name} 완성`, text }); else hud.notify(text, false);
}
/** 땅의 종류와 날씨를 소리에 알려 주는 곳. */
const groundOf = (at: Vec2): Ground => GROUNDS[groundAt(landOf(state), at)];
const weatherNow = (): Weather => (state.mode === 'duel' ? FAIR : fromSky(weatherOf(state)));
let ears = new Ears(), herald = new Herald(), garage = new Garage(), hearAt = 0, rollAt = 0, closing: 'final' | 'doom' | null = null;

const DIG: Record<ResourceKind, [Sfx, string]> = {
  wood: ['dig.wood', '#d8b07a'], stone: ['dig.stone', '#c3c0b6'], copper: ['dig.ore', '#e0945a'], iron: ['dig.ore', '#b9bcc4'], gold: ['dig.ore', '#ffd76a'], gem: ['dig.gem', '#a6e6ff'],
  food: ['dig.leaf', '#8fbf5a'], fiber: ['dig.leaf', '#b9cf7a'], herb: ['dig.leaf', '#79c78a'], meat: ['dig.flesh', '#c96a55'], hide: ['dig.flesh', '#b98a5e'], coal: ['dig.ore', '#5a5d66'], oil: ['dig.ore', '#6b5a72'],
};
const SKILL_SOUND: Record<SkillId, Sfx> = {
  dash: 'rush', bash: 'swing.maul', whirl: 'spin', pierce: 'rush', sweep: 'spin', leap: 'swing.maul', fan: 'throw', backstep: 'dodge', longshot: 'draw', cleave: 'swing.cleaver', hook: 'throw', frenzy: 'swing.cleaver', smash: 'swing.maul', quake: 'swing.maul', roar: 'shout',
  steady: 'draw', butt: 'swing.club', volley: 'cock', heavy: 'swing.maul', wind: 'gust', harvest: 'refined', hammering: 'refined', mend: 'heal', brace: 'build.frame', flask: 'throw', quick: 'refined', whet: 'whet',
  reed: 'spin', wave: 'swing.blade', thorns: 'rush', wheel: 'spin', stump: 'swing.maul', grit: 'shout', bell: 'spin', crater: 'swing.maul', string: 'draw', emberfall: 'draw', nail: 'cock', scatter: 'cock',
  seed: 'swing.maul', float: 'gust', raise: 'build.frame', stakes: 'swing.maul', smoke: 'gust', bellows: 'refined',
};
/** 동작을 시작할 때 나는 소리. 나머지 스킬은 무기가 지나갈 때(blow) 소리가 난다. */
const EARLY = new Set<SkillId>(['longshot', 'steady', 'roar', 'backstep', 'frenzy', 'string', 'emberfall', 'nail', 'scatter', 'grit']);
const BEAST_SOUND: Record<Extract<Signal, { kind: 'beast' }>['beast'], Record<Extract<Signal, { kind: 'beast' }>['mood'], Sfx>> = {
  wolf: { alert: 'wolf.growl', charge: 'wolf.growl', bite: 'wolf.bite', hurt: 'wolf.yelp', dead: 'wolf.yelp', flee: 'wolf.yelp' },
  boar: { alert: 'boar.grunt', charge: 'boar.charge', bite: 'boar.grunt', hurt: 'boar.squeal', dead: 'boar.squeal', flee: 'boar.squeal' },
  deer: { alert: 'deer.call', charge: 'deer.patter', bite: 'deer.call', hurt: 'deer.call', dead: 'deer.call', flee: 'deer.patter' },
};
const LOAD_SOUND = { powder: 'powder', rod: 'rod', cock: 'cock', out: 'mag.out', in: 'mag.in', shell: 'shell' } as const;
const GUN_SOUND: Partial<Record<StyleId, Sfx>> = { rifle: 'gun.rifle', pistol: 'gun.pistol', shotgun: 'gun.shotgun', auto: 'gun.auto', machine: 'gun.machine', sniper: 'gun.sniper' };
let sideways = 1;
const SHOT_SOUND = { arrow: 'loose', bullet: 'gun', stone: 'throw', flask: 'throw', boulder: 'heave', bomb: 'throw', shell: 'boom' } as const;

function react(s: Signal, h: Unit): void {
  /** 내 것은 가운데에서 또렷하게, 남의 것은 그 자리에서 */
  const play = (name: Sfx, at: Vec2, k = 1, rate = 1): void => { if (dist(at, h.pos) < 0.6) sound.play(name, k * 0.9, { rate }); else sound.at(name, at, k, { rate }); };
  const loud = (name: Sfx, at: Vec2, k = 1): void => { sound.at(name, at, k, { reach: 85 }); };
  const front = (d: number): Vec2 => ({ x: h.pos.x + Math.sin(h.facing) * d, z: h.pos.z + Math.cos(h.facing) * d });
  switch (s.kind) {
    case 'strike': play(DIG[s.good][0], s.at, s.mine ? 1 : 0.6); if (s.mine) view.effects.chips(front(1.3), DIG[s.good][1], 7); return;
    case 'hammer': {
      play(buildSound(state, s.at), s.at, s.mine ? 1 : 0.6);
      const b = state.buildings.find(x => dist(x.pos, s.at) < BUILDINGS[x.type].radius + 3.2 && (x.progress < 1 || x.upgrade !== null || x.hp < x.maxHp));
      if (b) view.effects.hammer({ x: s.at.x + Math.sin(s.facing) * 1.3, z: s.at.z + Math.cos(s.facing) * 1.3 }, b.pos, BUILDINGS[b.type].radius, b.progress * BUILDINGS[b.type].radius * 1.5, b.progress < 1 ? stageOf(b) : 3);
      return;
    }
    case 'act':
      if (s.act === 'skill' && s.skill && EARLY.has(s.skill)) play(s.skill === 'frenzy' ? 'shout' : SKILL_SOUND[s.skill], s.at);
      else if (s.act === 'swing' && !ranged(s.weapon)) play(`raise.${swingOf(s.weapon, false)}`, s.at, s.mine ? 0.9 : 0.6);
      else if (s.act === 'dodge') play('dodge', s.at); else if (s.act === 'stagger') play('stagger', s.at);
      return;
    case 'blow':
      if (!s.skill) { play(`swing.${swingOf(s.weapon, s.club)}`, s.at, s.mine ? 0.9 : 0.75); if (s.club && s.mine && s.weapon === 'gun') play('empty', s.at, 0.8); }
      else if (s.skill === 'frenzy') for (let i = 0; i < 4; i++) sound.at('swing.cleaver', s.at, 0.9, { wait: i * 0.23, rate: 1 + i * 0.04 });
      else if (s.skill === 'wave' || s.skill === 'thorns') for (let i = 0; i < 3; i++) sound.at(SKILL_SOUND[s.skill], s.at, 0.9, { wait: i * (s.skill === 'wave' ? 0.32 : 0.2), rate: 1 + i * 0.05 });
      else if (!EARLY.has(s.skill)) { play(SKILL_SOUND[s.skill], s.at); if (s.mine && /bash|butt/.test(s.skill)) rig.shake(0.3); }
      return;
    case 'slam': sound.at('slam', s.at, clamp(0.6 + s.radius * 0.12, 0.6, 1), { reach: 50 }); rig.shake(s.mine ? 0.32 : clamp(0.5 - dist(s.at, h.pos) / 24, 0, 0.45)); return;
    case 'beast': return play(BEAST_SOUND[s.beast][s.mood], s.at, s.mood === 'flee' ? 0.6 : 0.9);
    case 'gait': {
      const floor = floorAt(state, s.at, groundOf), fast = h.hero?.sprint && h.stamina > 1;
      if (!s.vehicle) { sound.play(`step.${floor}`, fast ? 1 : 0.75, { rate: fast ? 1.05 : 1 }); return; }
      if (s.vehicle === 'horse') play(`${s.speed > HORSE_RUN ? 'gallop' : 'hoof'}.${floor}`, s.at, s.mine ? 0.7 : 0.9); // 바퀴는 hear에서 이어 튼다.
      return;
    }
    case 'engine': return play(s.part === 'ready' ? 'latch' : s.part, s.at, s.part === 'ready' ? 0.45 : 0.9);
    case 'wreck': if (s.vehicle === 'horse') { play('neigh', s.at); play('kill', s.at); } else { loud('collapse', s.at, 0.8); view.effects.dust(s.at, 1.4, false); } return;
    case 'load': return play(LOAD_SOUND[s.part], s.at, s.mine ? 0.9 : 0.6);
    case 'hit': return feelHit(s, h, play);
    case 'shot': {
      const k = clamp((s.speed / WEAPONS.bow.speed! - 0.5) * 2, 0, 1); // 활은 시위를 많이 당겼을수록 손에 크게 튀고 높이 운다.
      if (s.shot === 'bullet') {
        const name = (s.style && GUN_SOUND[s.style]) ?? 'gun', after = s.style === 'sniper' ? 'bolt' : s.style === 'shotgun' ? 'pump' : null;
        if (s.mine) sound.play(name); else sound.at(name, s.at, 1, { reach: 90 });
        if (after) { if (s.mine) sound.play(after, 0.9, { wait: 0.45 }); else sound.at(after, s.at, 0.6, { wait: 0.45 }); }
      }
      else if (s.shot === 'boulder') loud('heave', s.at);
      else if (s.shot === 'shell') { loud('boom', s.at); rig.shake(s.mine ? 0.55 : clamp(0.4 - dist(s.at, h.pos) / 50, 0, 0.3)); if (s.mine) { rig.recoil(0.035); rig.punch(2.4); } }
      else play(SHOT_SOUND[s.shot], s.at, s.shot === 'arrow' ? (s.mine ? 0.6 + 0.4 * k : 0.8) : s.mine ? 1 : 0.8, s.shot === 'arrow' ? 0.88 + 0.16 * k : 1);
      if (s.mine && s.shot === 'arrow') sound.draw(false);
      if (s.mine && s.shot === 'bullet') { const k = s.by?.kick, up = k?.up ?? 0.05; sideways = -sideways; rig.recoil(up, k ? k.side * sideways * (0.4 + Math.random() * 0.6) : 0); rig.shake(Math.min(0.4, up * 7.6)); rig.punch(up * 64); }
      else if (s.mine && s.shot === 'arrow') { rig.recoil(0.004 + 0.011 * k); rig.shake(0.08 + 0.12 * k); rig.punch(0.6 + 1.4 * k); }
      return;
    }
    case 'land':
      if (s.shot === 'boulder' || s.shot === 'bomb' || s.shot === 'shell') { loud('boom', s.at); if (s.shot === 'bomb') rig.shake(clamp(0.8 - dist(s.at, h.pos) / 22, 0, 0.6)); }
      else if (s.splash > 0) sound.at(s.shot === 'flask' ? 'fire' : 'boom', s.at, 1, { reach: 50 });
      else play(s.shot === 'stone' ? 'land.stone' : 'land.arrow', s.at);
      if (s.splash > 0 && s.shot !== 'flask') rig.shake(clamp(0.6 - dist(s.at, h.pos) / 40, 0, 0.5)); return;
    case 'charge': view.effects.charged(s.at, s.level); play('taut', s.at, 0.4 + 0.2 * s.level); if (s.mine) rig.shake(0.04 * s.level); return;
    case 'mark': return play(`bullet.${s.on}`, s.at, 0.8);
    case 'draw': return sound.draw(true);
    case 'gain': hud.gain(s.good, s.amount); sound.play(s.stored ? 'stored' : 'refined', 0.8); return;
    case 'beat': sound.play('beat', 0.6 + s.rhythm * 0.1, { rate: 1 + s.rhythm * 0.06 }); return;
    case 'complete': case 'collapse':
      if (s.kind === 'complete') view.effects.complete(s.at, s.radius); else view.effects.collapse(s.at, s.radius);
      if (s.kind === 'collapse') rig.shake(clamp(0.7 - dist(s.at, h.pos) / 40, 0, 0.6)); else if (!state.buildings.some(b => isGrand(b) && dist(b.pos, s.at) < 0.5)) { sound.cue('complete'); built(s.at); }
      return loud(s.kind, s.at);
    case 'stage': view.effects.dust(s.at, 1.6, true); return play(stageSound(s.stage), s.at);
    case 'attacked': sound.play('attacked', 0.9); return;
    case 'raid': hud.announce({ title: '야만인이 옵니다', text: s.text }); return sound.cue('raid');
    case 'made': hud.notify(`${GRADES[s.grade].name} ${josa(s.name, '을를')} 만들었습니다`, false); sound.play('anvil'); if (s.grade) sound.cue((['made1', 'made2', 'made3'] as const)[s.grade - 1]); return;
    case 'equip': case 'refined': case 'brew': case 'cook': case 'eat': case 'coin': case 'unmount': sound.play(s.kind); return;
    case 'tech': case 'heroUp': return sound.cue(s.kind);
    case 'heroDown': rig.shake(0.8); autoWork = false; tapped = false; sound.play('fall'); return sound.cue('heroDown');
    case 'insight': hud.notify('깨달음을 얻었습니다. 기술 하나를 더 싸게 배울 수 있습니다', false); return sound.cue('insight');
    case 'mount': sound.play('mount'); if (RIDES[s.vehicle].body === 'beast') sound.play('snort', 0.9, { wait: 0.35 }); return;
    case 'taut': sound.play('taut'); return;
    case 'level': {
      hud.announce({ title: `${JOBS[s.job].name} ${s.level}단계`, text: rankNews(state, h, s.job, s.level) });
      return sound.cue('level');
    }
    case 'grow':
      view.effects.grow(s.at);
      if (!s.mine) return;
      hud.announce({ title: `${s.level}레벨`, text: levelNews(s.level) }); return sound.cue('level');
    case 'offer': hud.notify('고를 카드가 생겼습니다 (K)', false); sound.play('stored'); return;
    case 'day':
      if (state.mode === 'duel') return;
      if (s.part !== 'dawn') hud.notify(dayNews[s.part], false);
      if (s.part !== 'dawn') sound.cue(s.part === 'day' ? 'dawn' : s.part);
      return;
    case 'era': {
      const c = state.civs[s.civId];
      if (s.at) { view.pageant.dawn(c, s.from, s.at, s.mine); view.ageSky(s.era, Object.keys(ERA_NAMES).length - 1, s.at, s.mine ? 1 : 0.4); }
      if (!s.mine) { const n = rivalEra(state, s.civId, h.civId, s.first); hud.eras.other(c.factionId, n.title, n.text); return; } // 상대의 시대와 걸작 소식은 herald가 울린다.
      const testing = state.mode === 'sandbox'; // 창을 열어 둔 채 시대를 이리저리 바꾼다.
      if (!testing) windows.close();
      hud.turnEra(s.era, c.factionId, s.first, calm() || testing);
      if (s.at && !testing) glance(h, s.at, { aim: 6, distance: 24, height: 7, go: 0.5, hold: 2, back: 1.1 });
      return sound.cue('era', 1, s.era);
    }
    case 'wonder': {
      const c = state.civs[s.civId], b = state.buildings.find(x => x.id === s.id), name = BUILDINGS[s.building].name;
      if (b) view.pageant.finish(b, state, s.mine);
      if (!s.mine) { hud.eras.other(c.factionId, `${josa(FACTIONS[c.factionId].name, '이가')} ${josa(name, '을를')} 완성했습니다`, s.building === 'wonder' ? '무너뜨리면 문화 승리를 막을 수 있습니다' : BUILDINGS[s.building].desc); return; }
      hud.announce({ title: name, text: s.building === 'wonder' ? '우리 걸작을 완성했습니다' : BUILDINGS[s.building].desc });
      glance(h, s.at, { aim: 7, distance: 25, height: 4, go: 0.9, hold: 4.6, back: 1.4, spin: 0.045 });
      return rig.shake(0.35);
    }
    case 'siege': hud.announce(s.phase === 'warning' ? { ...siegeNews.warning, text: bellText(state, h.civId) } : siegeNews[s.phase]); return sound.cue(s.phase === 'warning' ? 'warning' : s.phase === 'active' ? 'siege' : 'peace');
  }
}
/** 큰 순간에 카메라가 잠깐 그쪽을 본다. 싸우는 중이거나 움직이는 중이거나 너무 멀면 그대로 둔다. 무엇이든 누르면 바로 돌아온다. */
function glance(h: Unit, at: Vec2, s: Omit<Shot, 'at' | 'yaw'>): void {
  const busy = state.time - Math.max(h.foughtAt, h.hurtAt) < 6 || h.activity === 'down' || h.vehicleId !== null || placing || map || paused;
  if (busy || calm() || dist(at, h.pos) > 60 || keys.has('KeyW', 'KeyA', 'KeyS', 'KeyD')) return;
  rig.show({ ...s, at, yaw: Math.atan2(h.pos.x - at.x, h.pos.z - at.z) });
}
/** 맞고 때리는 손맛: 소리, 화면 흔들림, 짧은 멈칫, 십자선 표시 */
function feelHit(s: Extract<Signal, { kind: 'hit' }>, h: Unit, play: (n: Sfx, at: Vec2, k?: number) => void): void {
  const k = s.hit.kind;
  if (k === 'heal') return play('heal', s.at, s.taken ? 1 : 0.4);
  if (k === 'dodge') return play('dodge', s.at, 0.6);
  const arm = armOf(state, s.hit, s.weapon, s.club || !!s.engine);
  if (k === 'block') play(`block.${arm}.${guardMatter(state, s.hit)}`, s.at);
  else if (k === 'parry' || k === 'break') play(k, s.at);
  else {
    // 충차는 통나무로, 짐승은 이빨로, 개머리판은 둔하게 때린다. 말에 치인 것도 둔한 소리다.
    if (s.engine === 'ram') { sound.at('ram', s.at, 1, { reach: 70 }); if (s.dealt) { rig.shake(0.5); rig.punch(1.6); } }
    else play(`hit.${arm}.${hitMatter(state, s.hit)}`, s.at);
    if (k === 'crit') play('crit', s.at, 0.8); else if (k === 'kill') play('kill', s.at);
  }
  if (s.dealt && k !== 'building') {
    if (k !== 'block' && k !== 'parry') overlay.confirm(k === 'kill' || k === 'crit' ? k : 'hit');
    const heavy = k === 'crit' || k === 'kill';
    rig.shake(heavy ? 0.3 : 0.14);
    if (settings.stall && s.weapon && !s.hit.stone && !ranged(s.weapon)) stallUntil = performance.now() + (heavy ? 105 : s.weapon === 'maul' ? 85 : 50);
  }
  if (s.taken) {
    const power = clamp(s.hit.amount / h.maxHp, 0, 1);
    if (k === 'parry') { rig.shake(0.35); if (settings.stall) stallUntil = performance.now() + 110; }
    else if (k === 'block') rig.shake(0.18);
    else { rig.shake(0.25 + power * 1.6); sound.hurt(power); if (s.from) overlay.hurt(s.from, power * 2); }
  }
}
/** 둘레를 듣고 음악이 따를 상황을 고른다. 훑는 일은 1초에 네 번만 한다. */
let drawing = false;
function hear(h: Unit, now: number): void {
  const right = rig.toWorld(1, 0);
  sound.listen(h.pos, right);
  if (h.draw > 0) drawing = true; else if (drawing) { drawing = false; sound.draw(false); } // 쏘지 않고 그만둬도 시위 소리를 끊는다.
  for (const n of ears.listen(state, h, groundOf)) sound.at(n.name, n.at, n.gain, { rate: n.rate, reach: n.name === 'wolf.howl' ? 100 : undefined });
  if (now >= rollAt) { rollAt = now + 90; const g = garage.look(state, h.pos, groundOf); sound.motors(g.rides); for (const n of g.noises) sound.at(n.name, n.at, n.gain, { reach: 60 }); }
  if (now < hearAt) return;
  hearAt = now + 250;
  const heat = heatOf(state, h);
  for (const n of herald.news(state, h.civId)) sound.cue(n);
  if (Math.floor(now / 1000) !== Math.floor((now - 250) / 1000)) closing = finale(state, h.civId);
  sound.mood(sceneOf(state, h, heat, closing));
  sound.nature(surround(state, h.pos, { right }, groundOf, weatherNow(), heat >= 0.75 ? 1 : 0));
}

// ---------- 매 화면 ----------

const RIDE_HINT: Record<VehicleType, string> = {
  chariot: '[Shift] 빨리 달리기 · [클릭] 달리며 쏘기, 휘두르기', tortoise: '적의 건물 앞에서 [클릭] 들이받기', puller: '[클릭]을 누르고 있다가 놓으면 던집니다. 함께 탄 이가 많을수록 빠릅니다', canoe: '강을 건넙니다. 물가에서만 내릴 수 있습니다',
  horse: '[Shift] 빨리 달리기 · [클릭] 휘두르기', cart: '곁에서 캔 자원이 실리고, 짓는 곳이나 곳간 앞에 서면 내려집니다', ram: '적의 건물 앞에서 [클릭] 들이받기', catapult: '[클릭]을 누르고 있다가 놓으면 던집니다',
  cannon: '세우고 겨눈 뒤 [클릭] 쏘기', steamer: '곁에서 캔 자원이 실립니다. 석탄을 땝니다', truck: '짐칸에 넷이 더 탑니다. 연료를 씁니다', armoured: '[클릭]을 누르고 있으면 잇달아 쏩니다', tank: '포탑이 겨눈 곳을 따라 돌면 [클릭] 쏘기' };
function promptsFor(h: Unit, site: Building | null): Prompt[] {
  if (h.activity === 'down' || placing) return [];
  const out: Prompt[] = [], k = (key: string) => `<kbd>${key}</kbd>`, press = settings.autoWork ? '' : '누르고 있으면 ';
  const ridden = steed(h);
  if (boarding) return [{ html: ridden ? '멈추는 대로 내립니다' : '동작이 끝나면 바로 탑니다' }];
  if (ridden && ridden.rider !== h.id && openSeat(state, h)) return [{ html: ranged(weaponOf(h)) ? `${k('클릭')} 앉은 채로 쏘기` : '활이나 총을 들면 앉은 채로 쏠 수 있습니다' }, { html: `${k('R')} 내리기` }];
  if (ridden) {
    const wreck = baseOf(ridden.type) === 'ram' ? ramView(state, ridden) : null, name = wreck && BUILDINGS[wreck.building.type].name;
    if (wreck && !wreck.legal) out.push({ html: `${josa(name!, '은는')} 공방전 때만 부술 수 있습니다`, bad: true });
    else if (wreck) out.push({ html: !wreck.ready ? `앞에 ${josa(name!, '이가')} 있습니다. 더 다가가세요` : ridden.cooldown > 0 ? '통나무를 다시 당기는 중' : `${k('클릭')} ${name} 들이받기` });
    else if (GUNS[ridden.type] && gunnerOf(ridden) !== h.id) out.push({ html: `몰기만 합니다. 포는 ${josa(state.units.find(u => u.id === gunnerOf(ridden))?.name || '함께 탄 사람', '이가')} 쏩니다` });
    else out.push({ html: RIDE_HINT[ridden.type].replace(/\[(.+?)\]/g, (_, key: string) => k(key)) });
    if (ridden.rider === h.id && ridden.tow !== undefined) out.push({ html: `${k('F')} 대포 떼기` });
    else if (ridden.rider === h.id && hitchNear(state, ridden)) out.push({ html: `${k('F')} 대포 걸기` });
    if (ridden.crew && !openSeat(state, h) && state.units.some(u => u.id === ridden.crew![0] && u.hero)) out.push({ html: `${k('Q')} 자리 바꾸기` });
    out.push({ html: `${k('R')} 내리기` });
    return out;
  }
  if (grip && stoneAim) return [{ html: `${k(grip.code.replace(/\D+/, ''))} 놓으면 던지기 · ${k('오른쪽')} 그만두기` }];
  const busy = working(h), max = carryMax(state, h), full = !!h.carry && h.carry.amount >= max - 0.01, node = site ? null : nodeNear(state, h), lost = dropNear(state, h);
  if (lost) out.push({ html: `${k('E')} 떨어진 ${GOOD_NAMES[lost.kind as Good]} ${Math.floor(lost.amount)}개 줍기` });
  else if (busy && h.activity === 'gather' && !full) out.push({ html: `${k('클릭')} 막대 끝에서 박자 맞추기` });
  else if (site) {
    const short = site.progress < 1 ? buildProblem(state, site, h) : null;
    if (short && busy) out.push({ html: short, bad: true });
    else out.push({ html: busy ? `${k('클릭')} 막대 끝에서 박자 맞추기` : `${k('E')} ${press}${site.progress < 1 || site.upgrade !== null ? '짓기' : '고치기'}` });
  } else if (node) {
    const problem = nodeProblem(state, h, node), other = h.carry && h.carry.kind !== node.kind;
    if (full || other) out.push({ html: full ? '짐이 가득합니다. 화살표를 따라가면 저절로 맡깁니다' : `먼저 들고 있는 ${josa(GOOD_NAMES[h.carry!.kind], '을를')} 맡기세요`, bad: true });
    else out.push(problem ? { html: problem, bad: true } : { html: `${k('E')} ${press}${GOOD_NAMES[node.kind]} 캐기` });
  }
  const nook = busy || site || node || lost ? null : nookNear(state, lookup(state), h);
  if (nook) out.push({ html: nook.wait > 0 ? `${Math.ceil(nook.wait)}초 뒤에 다시 거둘 수 있습니다` : autoWork && nook.kind === 'rest' ? '쉬는 중' : `${k('E')} ${press}${{ reap: '밭 거두기', read: '책 읽기', rest: '문간에서 쉬기' }[nook.kind]}` });
  const b = !busy && stationNear(state, h), ride = !busy && mountNear(state, h);
  const visit = busy ? null : visitNear(state, h);
  if (visit) out.push({ html: `${k('F')} ${visitText(state, h, visit)}` });
  if (b && !visit) out.push({ html: `${k('F')} ${openText(b)}` });
  if (ride) out.push({ html: `${k('R')} ${VEHICLES[ride.type].name} 타기` });
  else {
    const prey = busy ? null : seizable(state, h), mend = site || node ? null : mendable(state, h);
    if (prey) out.push({ html: prey.seize?.by === heroId ? '맞지 않고 곁을 지키세요' : `${k('R')} ${VEHICLES[prey.type].name} 빼앗기` });
    else if (mend?.readyAt !== undefined) out.push({ html: `${busy ? '함께 짜 맞추는 중' : `${k('E')} ${press}빨리 짜 맞추기`}` });
    else if (mend) out.push({ html: busy ? '고치는 중' : `${k('E')} ${press}${VEHICLES[mend.type].name} 고치기` });
  }
  if (!out.length && pitched < 3 && !ranged(weaponOf(h)) && !armsOf(h).toss) { // 멀리서 쓸 것이 없는 사람에게만, 몇 번 던져 볼 때까지 알려 준다.
    const at = (h.belt ?? BELT).indexOf('stone');
    if (at >= 0 && state.units.some(u => u.civId !== h.civId && u.activity !== 'down' && dist(u.pos, h.pos) > 4 && dist(u.pos, h.pos) < 17 && mayHurt(state, h.civId, u))) out.push({ html: `${k(String(at + 4))} 돌던지기. 누르고 있으면 겨눕니다` });
  }
  return out;
}
/** 곁의 탈것에 하고 있는 일. 짓는 곳과 같은 카드에 막대로 보인다. */
function rideJob(h: Unit): RideJob | null {
  if (h.activity === 'down' || h.vehicleId !== null) return null;
  const prey = state.vehicles.find(v => v.seize?.by === h.id);
  if (prey) return { name: VEHICLES[prey.type].name, what: '빼앗기', part: prey.seize!.done / CARE.seize, text: `${Math.max(0, CARE.seize - prey.seize!.done).toFixed(1)}초` };
  const v = mendable(state, h);
  if (!v) return null;
  if (v.readyAt !== undefined) return { name: VEHICLES[v.type].name, what: '짜 맞추기', part: 1 - (v.readyAt - state.time) / RIDES[v.type].build, text: `${Math.max(1, Math.ceil(v.readyAt - state.time))}초` };
  return { name: VEHICLES[v.type].name, what: '고치기', part: v.hp / v.maxHp, text: `${Math.round((v.hp / v.maxHp) * 100)}%` };
}
function targetOf(h: Unit): Target | null {
  const engine = steed(h), wreck = engine && baseOf(engine.type) === 'ram' ? ramView(state, engine) : null;
  if (wreck) return { kind: 'building', building: wreck.building, safe: !wreck.legal };
  if (!look) return null;
  const unit = look.unitId === null ? undefined : state.units.find(u => u.id === look!.unitId);
  if (unit) return { kind: 'unit', unit, safe: unit.civId === h.civId || !mayHurt(state, h.civId, unit) };
  const b = look.buildingId === null ? undefined : state.buildings.find(x => x.id === look!.buildingId);
  const near = ranged(weaponOf(h)) ? 24 : 9; // 멀리 보이는 건물까지 안내하면 조준이 어지럽다
  return b && b.civId !== h.civId && look.distance < near ? { kind: 'building', building: b, safe: !mayBreak(state, h.civId, b.civId, b) } : null;
}
const attackHeld = (h: Unit): boolean => h.draw > 0;
function reticleFor(h: Unit, target: Target | null, sx: number, sy: number): Reticle {
  const w = weaponOf(h), arms = armsOf(h), pulls = w === 'bow' && !!arms.draw, shoots = ranged(w) || (!!arms.toss && rig.mode === 'bow'), car = steed(h), gun = car && GUNS[car.type] && gunnerOf(car) === h.id ? GUNS[car.type] : undefined, aiming = rig.mode === 'bow' || rig.mode === 'gun', show = handsOn() && !placing && h.activity !== 'down' && (pointer.steering || aiming);
  const perRad = innerHeight / 2 / Math.tan((view.camera.fov * Math.PI) / 360), moving = !!h.hero && (h.hero.dir.x !== 0 || h.hero.dir.z !== 0), foe = (!!car && baseOf(car.type) === 'ram') || (target?.kind === 'unit' && target.unit.civId === h.civId) ? null : target; // 충차는 아래 안내가 대신 알린다
  if (gun && show) return { kind: 'gun', x: (sx + 1) * 0.5 * innerWidth, y: (1 - sy) * 0.5 * innerHeight, ready: clamp(1 - car!.cooldown / Math.max(everyOf(car!, gun), car!.cooldown), 0, 1), spread: 14, drops: [], target: target ? (target.safe ? 'safe' : 'foe') : null };
  if (stoneEye && show) return { kind: 'bow', x: (sx + 1) * 0.5 * innerWidth, y: (1 - sy) * 0.5 * innerHeight, ready: clamp(1 - ((h.stoneAt ?? 0) - state.time) / STONE.wait, 0, 1), spread: 0, drops: [14, 20].map(d => [(dropAngle(d, STONE.speed) - STONE.lift) * perRad, d]), target: foe ? (foe.safe ? 'safe' : 'foe') : null };
  return {
    kind: !show ? 'none' : shoots && (h.vehicleId === null || openSeat(state, h)) && (aiming || w === 'gun') ? (pulls ? 'bow' : 'gun') : 'dot',
    x: (sx + 1) * 0.5 * innerWidth, y: (1 - sy) * 0.5 * innerHeight,
    ready: pulls ? h.draw : arms.toss ? (spearsOf(h) ? 1 : 0) : shoots ? reloading(h, state.time) ? clamp(1 - (h.reloadAt - state.time) / (armsOf(h).each ?? armsOf(h).reload ?? 1), 0, 1) : armsOf(h).brace && aiming && !moving ? braced(h, state.time) : 1 : 1,
    spread: (shoots && !pulls ? spreadOf(h, state.time, aiming, moving) : moving ? 0.016 : 0) * perRad,
    drops: rig.mode === 'bow' ? [10, 20, 30].map(d => [dropAngle(d, (arms.toss?.speed ?? arms.speed!) * (attackHeld(h) ? 0.5 + 0.5 * h.draw : 1)) * perRad, d]) : [],
    target: foe ? (foe.safe ? 'safe' : 'foe') : null,
  };
}
/** 미리보기는 초당 20번쯤이면 충분하다. */
function updatePlans(now: number, live: boolean): void {
  if (now - planned < 48) return;
  planned = now;
  const at = !live || !selected.size || placing || windows.open ? null : map ? mapPoint?.at ?? null : pointAt();
  plans = at ? planAt(state, picked(), at) : [];
}
/** 곁에 있는 공사장의 일감. 조금 떨어져서도 어디로 갈지 보인다. */
function nearSite(h: Unit): Building | null {
  if (h.activity === 'down' || h.vehicleId !== null) return null;
  let site: Building | null = null, near = 9;
  for (const b of state.buildings) if (b.civId === h.civId && b.progress < 1) { const d = gap(b, h.pos); if (d < near) { near = d; site = b; } }
  return site;
}
/** 몸 가까이의 이름표 하나: 공사터의 다음 할 일이 먼저, 없으면 캘 자원 */
function tagFor(h: Unit): Tag | null {
  if (h.activity === 'down' || h.vehicleId !== null) return null;
  const site = nearSite(h), node = aimedNode(state, h);
  if (site && (gap(site, h.pos) < 2.4 || !node)) { const tasks = tasksOf(site), t = taskFor(tasks, h.pos); return siteTag(state, h, site, t ? tasks[t.index].at : site.pos); }
  return node && !isFull(state, h) ? nodeTag(state, h, node) : null;
}
function taskView(h: Unit, now: number): TaskView | null {
  const site = nearSite(h);
  if (!site) return null;
  const tasks = tasksOf(site);
  return { tasks, mine: taskFor(tasks, h.pos)?.index ?? -1, now };
}
/** 지으려는 것과 앞으로 더 들 자재. 이미 현장에 나른 것은 뺀다. */
function pinnedCost(site: Building | null, count = 1): { name: string; cost: Cost } | null {
  if (placing && trial) return null;
  if (placing) return { name: BUILDINGS[placing].name, cost: Object.fromEntries(costEntries(BUILDINGS[placing].cost).map(([g, n]) => [g, n * Math.max(1, count)])) };
  if (!site || site.progress >= 1) return null;
  const cost: Cost = {};
  for (const [g, n] of costEntries(BUILDINGS[site.type].cost)) { const left = n - (site.delivered[g] ?? 0); if (left > 0.01) cost[g] = left; }
  return { name: BUILDINGS[site.type].name, cost };
}
/** 봉화대 자리의 땅과 자원. 같은 칸을 가리키는 동안은 다시 세지 않는다. */
let claimSeen: { key: string; view: ClaimView | null } = { key: '', view: null };
function claimAt(civId: number, at: Vec2 | null): ClaimView | null {
  if (!placing || !at) return null;
  const key = claimKey(state, placing, at);
  if (key !== claimSeen.key) claimSeen = { key, view: claimView(state, civId, placing, at) };
  return claimSeen.view;
}

/** 끝난 뒤 뒤에 비치는 자리 */
let ending: (() => void) | null = null;
/** 화면이 크게 움직이는 것을 싫어하는 사람 */
const calm = (): boolean => settings.shake === 0 || matchMedia('(prefers-reduced-motion: reduce)').matches;
let last = performance.now(), debt = 0, lag = 0;
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000), live = running && !ended && !curtain && (!paused || !!net);
  last = now;
  let h = hero();
  if (live) {
    pointer.tick(dt); control(h);
    for (debt += dt * (state.sandbox?.speed ?? 1); debt >= TICK; debt -= TICK) { if (net) { net.tick(); state = net.state; } else step(state, TICK); boardLater(); tapped = false; }
    h = hero();
    for (const s of watcher.update(state, h)) react(s, h);
    const reached = state.mode === 'match' ? guide.update(state, h) : null;
    if (reached && settings.guide) {
      sound.cue('goal'); hud.notify(`${reached} 완료`, false);
      if (guide.finished) goalsDoneUntil = now + 9000;
    }
    if (goalsDoneUntil && now > goalsDoneUntil) change({ guide: false });
    // 다음 시대를 열 수 있거나 늦어질 때 한 번씩 알린다. 싸우거나 창을 연 동안에는 미룬다.
    const nudge = state.mode === 'match' ? coach.update(state, state.civs[h.civId], !!windows.open || map || !!placing || rig.showing || h.activity === 'down' || heatOf(state, h) > 0.5) : null;
    if (nudge?.kind === 'ready') { hud.announce(nudge); sound.cue('goal'); } else if (nudge) hud.eras.other(state.civs[h.civId].factionId, nudge.title, nudge.text);
    hear(h, now);
    chronicle.sample(state);
    arriving &&= rig.showing; hud.arriving(arriving);
  } else if (!running) { demo.tick(dt); rig.stage = demo.stage(now / 1000, innerWidth / innerHeight); }
  else if (ended && !calm()) epilogue += dt;
  if (paused) sound.mood({ mode: 'calm', heat: 0, era: state.civs[h.civId].era });

  if (!live) sound.motors([]);

  if (!placing) lineFrom = null; else if (lineFrom && !pointer.left) endLine();
  const spots = placeSpots(), clears = placing ? [...new Set(spots.filter(s => !s.issue).flatMap(s => clearedBy(state, placing!, s.at, s.rot)))] : [], at = spots[0]?.at ?? null, problem = spots.length && spots.every(s => s.issue) ? spots[0].issue!.text : null;
  updatePlans(now, live);
  view.setGhost(placing, state, h.civId, spots, clears, placing || !handsOn() ? null : taskView(h, now));
  // 멈칫은 규칙을 멈추지 않고 보이는 것만 잠깐 늦춘다.
  const stalled = now < stallUntil, drawn = (paused && !net) || curtain ? 0 : stalled ? dt * 0.08 : dt;
  // 몸과 무기는 규칙의 시각을 읽어 움직이므로 보이는 시각도 함께 늦췄다가 천천히 따라잡는다.
  if (!paused || net) lag = stalled ? Math.min(0.1, lag + dt * 0.92) : Math.max(0, lag - dt * 0.6);
  view.render(state, h, drawn, new Set(picked().map(s => s.id)), live ? debt - lag : 0);

  const middle = pointer.steering || !pointer.inside || rig.mode === 'bow' || rig.mode === 'gun', sway = handSway(h, now);
  const sx = middle ? sway.x : (pointer.x / innerWidth) * 2 - 1, sy = middle ? sway.y : 1 - (pointer.y / innerHeight) * 2;
  look = running ? rig.look(view.camera, h, state, view.people.shown, sx, sy) : null;
  const goal = running && settings.guide && state.mode === 'match' ? guide.view(state, h) : null, target = handsOn() ? targetOf(h) : null, site = running && h.activity !== 'down' ? buildNear(lookup(state), h) : null;
  overlay.root.hidden = !running || ended;
  const way = running && handsOn() && !placing ? trail.way(state, h, nearSite(h)) : null, tag = running && handsOn() && !placing ? tagFor(h) : null;
  overlay.update({ aims: map ? [] : plans.map(p => p.at), goal: windows.open ? null : way?.at ?? goal?.at ?? null, note: way?.text ?? '', tag, reticle: reticleFor(h, target, sx, sy), hero: h, working: working(h) && !windows.open, yaw: rig.yaw });
  const tipAt = map ? mapPoint : pointer.steering ? { x: innerWidth / 2, y: innerHeight / 2 } : pointer;
  overlay.showChip(tipAt && plans.length ? groupPlans(plans) : null, tipAt?.x ?? 0, tipAt?.y ?? 0);
  canvas.style.cursor = pointer.steering ? 'none' : placing || selected.size ? 'crosshair' : '';
  windows.update(state, h, now);
  if (running) hud.update(state, h, {
    selected, squads: mySquads().map(s => squadReader.read(state, s)), placing, placeProblem: problem, placeNote: placeNote(spots, clears), pinned: pinnedCost(site, spots.length), claim: claimAt(h.civId, at), window: windows.open, news: windows.news, map, paused, prompts: promptsFor(h, site), rideJob: rideJob(h),
    site, target, goal, goalsDone: goalsDoneUntil > now, look: rig.toWorld(0, 1), aims: map ? plans.map(p => p.at) : [], loose: handsOn() && settings.lock && !pointer.locked && !pointer.broken,
  });
  if (state.winner !== null && !ended) {
    windows.close(); ended = true; map = false; placing = null; plans = [];
    pointer.release();
    sound.mood(sceneOf(state, h, 0, null));
    chronicle.sample(state, true); hud.close(); epilogue = 0;
    // 이긴 쪽의 터를 천천히 돌아보며 끝난다.
    const home = state.buildings.find(b => b.civId === state.winner && b.type === 'hall')?.pos ?? h.pos, yaw = rig.yaw;
    ending = () => { rig.stage = { at: home, aim: 4, yaw: yaw + 0.4 + epilogue * 0.05, distance: 34, height: 13, fov: 46, shift: 0.18 }; };
    const last = endScreen(state, h.civId, chronicle, { heroId, ...(net && { label: '같은 방에서 다시' }), home: () => (net ? online.leave() : location.reload()), again: () => {
      if (net) return location.reload(); // 같은 방으로 돌아가 다시 고른다.
      const veil = veilFor(setup!.faction, '새 땅으로 떠납니다'); uiRoot.append(veil);
      setTimeout(() => { last.remove(); ending = null; restart(setup!); setTimeout(() => { veil.classList.add('lift'); raise(); setTimeout(() => veil.remove(), 900); }, 700); }, 450);
    } });
    uiRoot.append(last);
  }
  if (ended) ending?.();
  requestAnimationFrame(frame);
}
const opening = new StartScreen({
  show: (step, faction, era) => { demo.go(step); demo.dress(faction, era); },
  spin: px => demo.spin(px * 0.011), grab: on => demo.grab(on), tick: () => sound.play('select'), settings: () => togglePause(true), start: restart, raise,
}, hud.guideCheck());
uiRoot.append(opening.root); applySettings(); opening.focus(); online.offer();
requestAnimationFrame(frame);

if (import.meta.env.DEV) {
  Object.assign(window, { __game: {
    sound,
    get state() { return state; }, get net() { return net; }, get look() { return look; }, view, send, pointer,
    /** 화면 확인용으로 시간을 빨리 돌린다. */
    /** 누르고 있는 키까지 넣어 시간을 돌린다. 눈으로 보는 것과 같은 길을 지난다. */
    play(seconds: number) { if (net) return; for (let i = 0; i < seconds / TICK; i++) { control(hero()); step(state, TICK); } },
    advance(seconds: number) { if (net) return; for (let i = 0; i < seconds / TICK; i++) step(state, TICK); },
  } });
}
