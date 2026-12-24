import { drawTerritory } from '../render/terrain';
import { BUILDINGS, FACTIONS, GRID, WORLD } from '../sim/config';
import type { GameState, ResourceKind, Unit, Vec2 } from '../sim/types';
import { orderSpot } from './command';

export const RES_COLOR: Record<ResourceKind, string> = { wood: '#c08a52', stone: '#b9c0c2', food: '#ee7391', meat: '#c8604f', hide: '#a9825c', herb: '#8cc56e', fiber: '#d8cc8a', copper: '#d88a4e', iron: '#8b95a3', gem: '#9be4f5', gold: '#f2c14e' };

/** 지도 위에서 잠깐 퍼지는 표시. age는 0(방금)에서 1(사라짐) */
export interface Ping { at: Vec2; age: number; kind: 'news' | 'danger' | 'order' }
export interface MapView {
  hero: Unit;
  /** 카메라가 보는 방향 */
  look: Vec2;
  /** 고른 조의 id */
  chosen: Set<number>;
  pings: Ping[];
  /** 안내가 가리키는 곳 */
  goal: Vec2 | null;
  /** 명령을 내리려고 가리킨 곳들 */
  aim?: Vec2[];
}

export function drawMap(g: CanvasRenderingContext2D, state: GameState, v: MapView, mini: boolean): void {
  const S = g.canvas.width, p = (n: number) => (n / WORLD + 0.5) * S, k = S / 720 * (mini ? 1.9 : 1), mine = v.hero.civId;
  const dot = (at: Vec2, r: number) => { g.beginPath(); g.arc(p(at.x), p(at.z), r, 0, 7); };
  const diamond = (at: Vec2, r: number) => { const x = p(at.x), y = p(at.z); g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); };
  g.fillStyle = '#33473d'; g.fillRect(0, 0, S, S);
  if (!mini) {
    g.strokeStyle = 'rgb(255 255 255 / .05)'; g.lineWidth = 1; g.beginPath();
    for (let i = 1; i < GRID; i++) { const q = (i * S) / GRID; g.moveTo(q, 0); g.lineTo(q, S); g.moveTo(0, q); g.lineTo(S, q); }
    g.stroke();
  }
  drawTerritory(g, state, S, 0.42, mini ? 5 : 4, false);
  for (const n of state.nodes) { g.fillStyle = RES_COLOR[n.kind]; dot(n.pos, (mini ? 2.4 : 4.2) * k); g.fill(); }
  for (const b of state.buildings) {
    const spec = BUILDINGS[b.type], x = p(b.pos.x), y = p(b.pos.z);
    g.fillStyle = FACTIONS[state.civs[b.civId].factionId].color; g.strokeStyle = b.civId === mine ? '#f4eee0' : '#1a2224'; g.lineWidth = (mini ? 1.2 : 2) * k;
    g.save(); g.translate(x, y); g.rotate(-b.rot);
    const line = b.type === 'wall' || b.type === 'gate';
    const w = line ? (1.7 / WORLD) * S : Math.max(3 * k, (spec.radius / WORLD) * S * 1.1), h = line ? Math.max(2 * k, (0.6 / WORLD) * S) : w;
    g.globalAlpha = b.progress < 1 ? 0.55 : 1;
    g.fillRect(-w, -h, w * 2, h * 2); g.strokeRect(-w, -h, w * 2, h * 2);
    g.restore(); g.globalAlpha = 1;
    if (spec.claim) { g.fillStyle = '#ffb347'; dot(b.pos, w * 0.5); g.fill(); }
  }
  for (const u of state.units) {
    if (u.id === v.hero.id || u.activity === 'down') continue;
    const chosen = u.squadId !== null && v.chosen.has(u.squadId), r = (mini ? 3 : 5) * k;
    g.fillStyle = chosen ? '#fff4d2' : FACTIONS[state.civs[u.civId].factionId].color;
    // 우리 편은 동그라미, 상대는 흰 테두리 마름모로 그려 색을 몰라도 구분된다.
    if (u.civId === mine) { g.strokeStyle = '#182628'; dot(u.pos, r); } else { g.strokeStyle = '#ffffff'; diamond(u.pos, r * 1.35); }
    g.lineWidth = 1.4 * k; g.fill(); g.stroke();
  }
  if (!mini) for (const s of state.squads) {
    if (!v.chosen.has(s.id)) continue;
    const at = orderSpot(state, s.order);
    if (at) { g.strokeStyle = '#fff4d2'; g.lineWidth = 3; g.setLineDash([7, 5]); dot(at, 15); g.stroke(); g.setLineDash([]); }
  }
  for (const a of v.aim ?? []) { g.strokeStyle = '#ffb347'; g.lineWidth = 3; dot(a, 12); g.stroke(); }
  for (const q of v.pings) {
    g.strokeStyle = q.kind === 'danger' ? '#ff6d4a' : q.kind === 'order' ? '#fff4d2' : '#ffb347';
    const wave = q.kind === 'order' ? q.age : (q.age * 6) % 1;
    g.lineWidth = 3 * k; g.globalAlpha = 1 - wave; dot(q.at, (5 + wave * 20) * k); g.stroke();
    if (q.kind !== 'order') { g.globalAlpha = 1 - q.age * 0.6; g.fillStyle = g.strokeStyle; dot(q.at, 3 * k); g.fill(); }
    g.globalAlpha = 1;
  }
  if (v.goal) { g.strokeStyle = '#ffb347'; g.lineWidth = 2.5 * k; dot(v.goal, 9 * k); g.stroke(); }
  g.save(); g.translate(p(v.hero.pos.x), p(v.hero.pos.z));
  const a = Math.atan2(v.look.z, v.look.x), reach = (mini ? 46 : 62) * k, light = g.createRadialGradient(0, 0, 0, 0, 0, reach);
  light.addColorStop(0, 'rgb(255 214 140 / .55)'); light.addColorStop(1, 'rgb(255 214 140 / 0)');
  g.fillStyle = light; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, reach, a - 0.62, a + 0.62); g.closePath(); g.fill();
  g.rotate(Math.PI - v.hero.facing); g.scale(k * (mini ? 0.8 : 1), k * (mini ? 0.8 : 1));
  g.fillStyle = '#ffb347'; g.strokeStyle = '#182628'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.fill(); g.stroke();
  g.restore();
}
