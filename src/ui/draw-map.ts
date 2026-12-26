import { drawTerritory } from '../render/terrain';
import { BUILDINGS, FACTIONS, GRID, WILD, WORLD } from '../sim/config';
import { isBeast } from '../sim/items';
import { G, groundAt, heightOf, landOf, WATER, type Land } from '../sim/land';
import { knows } from '../sim/techs';
import type { GameState, ResourceKind, Unit, Vec2 } from '../sim/types';
import { dist } from '../sim/util';
import { orderSpot } from './command';
import { clock } from './dom';

export const RES_COLOR: Record<ResourceKind, string> = { wood: '#c08a52', stone: '#b9c0c2', food: '#ee7391', meat: '#c8604f', hide: '#a9825c', herb: '#8cc56e', fiber: '#d8cc8a', copper: '#d88a4e', iron: '#8b95a3', gem: '#9be4f5', gold: '#f2c14e', coal: '#3b3d45', oil: '#7a4f8f' };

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

/** 작은 지도가 보여 주는 폭(m). 나를 가운데에 둔다. */
const NEARBY = 170;
/** 숲에 든 사람은 이보다 가까이 가야 지도에 보인다(m). */
const HIDE = 16;
const COLORS: [number, number, number][] = [];
COLORS[G.field] = [112, 137, 82]; COLORS[G.forest] = [62, 96, 62]; COLORS[G.rock] = [139, 128, 107]; COLORS[G.hill] = [158, 122, 82]; COLORS[G.shore] = [186, 170, 126]; COLORS[G.road] = [196, 172, 126];
COLORS[G.bridge] = [150, 105, 62]; COLORS[G.ford] = [128, 178, 172]; COLORS[G.water] = [52, 98, 114]; COLORS[G.cliff] = [92, 82, 72];
/** 땅의 모습. 한 번 그려 두고 다시 쓴다. */
let picture: { land: Land; canvas: HTMLCanvasElement } | null = null;
function landPicture(land: Land): HTMLCanvasElement {
  if (picture?.land === land) return picture.canvas;
  const canvas = document.createElement('canvas'), K = 2, N = WORLD * K;
  canvas.width = canvas.height = N;
  const g = canvas.getContext('2d')!, img = g.createImageData(N, N);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / K - WORLD / 2, z = (j + 0.5) / K - WORLD / 2, h = heightOf(land, x, z), wet = h < WATER && groundAt(land, { x, z }) !== G.ford, c = COLORS[wet ? G.water : groundAt(land, { x, z })], k = (j * N + i) * 4;
    // 북서쪽에서 비추는 빛으로 언덕과 벼랑이 솟아 보이게 한다.
    const light = wet ? 1 : Math.max(0.55, Math.min(1.4, 1 + (h - heightOf(land, x - 1.2, z - 1.2)) * 0.22));
    for (let n = 0; n < 3; n++) img.data[k + n] = c[n] * light;
    img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  picture = { land, canvas };
  return canvas;
}
/** 큰 지도에 적는 땅 이름 */
function drawNames(g: CanvasRenderingContext2D, land: Land, p: (v: number) => number): void {
  g.font = '600 22px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 5; g.lineJoin = 'round';
  const name = (at: Vec2, text: string, y = 0) => { g.strokeStyle = 'rgb(20 28 28 / .75)'; g.fillStyle = '#f4eee0'; g.strokeText(text, p(at.x), p(at.z) + y); g.fillText(text, p(at.x), p(at.z) + y); };
  g.globalAlpha = 0.85;
  for (const c of land.crossings) name(c.at, c.kind === 'bridge' ? '다리' : c.kind === 'ford' ? '여울' : '고개', c.kind === 'gate' ? 0 : -22);
  for (const h of land.hills) name(h, '구리 언덕', 30);
  g.globalAlpha = 1;
}

export function drawMap(g: CanvasRenderingContext2D, state: GameState, v: MapView, mini: boolean): void {
  const S = g.canvas.width, land = landOf(state), k = S / 720 * (mini ? 1.9 : 1), mine = v.hero.civId, span = mini ? NEARBY : WORLD, mid = mini ? v.hero.pos : { x: 0, z: 0 };
  const px = (n: number) => ((n - mid.x) / span + 0.5) * S, pz = (n: number) => ((n - mid.z) / span + 0.5) * S;
  const dot = (at: Vec2, r: number) => { g.beginPath(); g.arc(px(at.x), pz(at.z), r, 0, 7); };
  const diamond = (at: Vec2, r: number) => { const x = px(at.x), y = pz(at.z); g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); };
  g.fillStyle = '#346272'; g.fillRect(0, 0, S, S);
  const whole = (WORLD / span) * S, left = px(-WORLD / 2), top = pz(-WORLD / 2), seen = (at: Vec2) => !mini || (Math.abs(at.x - mid.x) < span / 2 + 6 && Math.abs(at.z - mid.z) < span / 2 + 6);
  g.drawImage(landPicture(land), left, top, whole, whole);
  if (!mini) {
    g.strokeStyle = 'rgb(255 255 255 / .05)'; g.lineWidth = 1; g.beginPath();
    for (let i = 1; i < GRID; i++) { const q = (i * S) / GRID; g.moveTo(q, 0); g.lineTo(q, S); g.moveTo(0, q); g.lineTo(S, q); }
    g.stroke();
  }
  g.save(); g.translate(left, top); drawTerritory(g, state, whole, 0.26, mini ? 5 : 4, false); g.restore();
  if (!mini) drawNames(g, land, px);
  for (const n of state.nodes) { if (!seen(n.pos)) continue; g.fillStyle = RES_COLOR[n.kind]; dot(n.pos, (mini ? 2.6 : 3) * k); g.fill(); }
  for (const b of state.buildings) {
    const spec = BUILDINGS[b.type], x = px(b.pos.x), y = pz(b.pos.z);
    g.fillStyle = FACTIONS[state.civs[b.civId].factionId].color; g.strokeStyle = b.civId === mine ? '#f4eee0' : '#1a2224'; g.lineWidth = (mini ? 1.2 : 2) * k;
    g.save(); g.translate(x, y); g.rotate(-b.rot);
    const line = b.type === 'wall' || b.type === 'gate';
    const w = line ? (1.7 / span) * S : Math.max(3 * k, (spec.radius / span) * S * 1.1), h = line ? Math.max(2 * k, (0.6 / span) * S) : w;
    g.globalAlpha = b.progress < 1 ? 0.55 : 1;
    g.fillRect(-w, -h, w * 2, h * 2); g.strokeRect(-w, -h, w * 2, h * 2);
    g.restore(); g.globalAlpha = 1;
    if (spec.claim) { g.fillStyle = '#ffb347'; dot(b.pos, w * 0.5); g.fill(); }
  }
  // 야영지와 옛터는 '발자국 읽기'를 배우기 전에는 가까이 가야 보인다.
  const track = knows(state.civs[mine], 'track'), known = (at: Vec2) => track || dist(at, v.hero.pos) < 38;
  g.lineWidth = 2.2 * k;
  for (const c of state.camps) if (known(c.pos)) {
    const x = px(c.pos.x), y = pz(c.pos.z), r = (6 + c.level) * k;
    g.globalAlpha = c.cleared ? 0.4 : 1; g.fillStyle = '#e8835c'; g.strokeStyle = '#2a1510';
    g.beginPath(); g.moveTo(x - r, y + r * 0.8); g.lineTo(x, y - r); g.lineTo(x + r, y + r * 0.8); g.closePath(); g.fill(); g.stroke(); g.globalAlpha = 1;
  }
  g.strokeStyle = '#9be4f5';
  for (const q of state.relics) if (q.found === null && known(q.pos)) { const x = px(q.pos.x), y = pz(q.pos.z), r = 5 * k; g.strokeRect(x - r, y - r, r * 2, r * 2); g.strokeRect(x - r * 0.4, y - r * 0.4, r * 0.8, r * 0.8); }
  // 이웃 마을과 상인은 모두에게 알려지므로 멀어도 보인다. 오는 중인 상인은 흐리다.
  const flag = (at: Vec2, color: string, text: string, y = -17) => {
    if (mini) return;
    g.font = `600 ${11 * k + 9}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 4; g.strokeStyle = 'rgb(20 28 28 / .8)'; g.fillStyle = color; g.strokeText(text, px(at.x), pz(at.z) + y * k); g.fillText(text, px(at.x), pz(at.z) + y * k);
  };
  if (state.hamlet) {
    const at = state.hamlet.pos, x = px(at.x), y = pz(at.z), r = 7 * k; g.fillStyle = '#efe3c4'; g.strokeStyle = '#2a2015'; g.lineWidth = 2 * k;
    g.beginPath(); g.moveTo(x - r, y + r); g.lineTo(x - r, y - r * 0.1); g.lineTo(x, y - r); g.lineTo(x + r, y - r * 0.1); g.lineTo(x + r, y + r); g.closePath(); g.fill(); g.stroke(); flag(at, '#efe3c4', '이웃 마을');
  }
  const seller = state.trader?.visit;
  if (seller) {
    const here = state.time >= seller.comeAt; g.globalAlpha = here ? 1 : 0.6; g.fillStyle = '#d9b0ff'; g.strokeStyle = '#2a1840'; g.lineWidth = 2 * k; diamond(seller.at, 8 * k); g.fill(); g.stroke(); g.globalAlpha = 1;
    flag(seller.at, '#d9b0ff', here ? `상인 ${clock(seller.leaveAt - state.time)} 남음` : `상인 ${clock(seller.comeAt - state.time)} 뒤`, 20);
  }
  g.strokeStyle = '#ffb347'; g.lineWidth = 2.2 * k;
  for (const q of state.ruins) if (q.byCiv === mine && q.until > state.time) { const r = 8 * k; g.setLineDash([4 * k, 3 * k]); dot(q.pos, r); g.stroke(); g.setLineDash([]); }
  for (const q of state.vehicles) { const x = px(q.pos.x), y = pz(q.pos.z), r = 3.4 * k; g.fillStyle = FACTIONS[state.civs[q.civId].factionId].color; g.strokeStyle = '#182628'; g.lineWidth = 1.4 * k; g.beginPath(); g.rect(x - r * 1.4, y - r * 0.7, r * 2.8, r * 1.4); g.fill(); g.stroke(); }
  for (const u of state.units) {
    if (u.id === v.hero.id || u.activity === 'down' || u.inside !== undefined) continue; // 숨은 주민은 지도에도 없다.
    const wild = state.civs[u.civId].wild;
    const away = dist(u.pos, v.hero.pos);
    if (wild && away > 40) continue; // 멀리 있는 야만인과 짐승은 모른다.
    if (u.civId !== mine && away > HIDE && groundAt(land, u.pos) === G.forest) continue; // 숲은 몸을 숨겨 준다.
    if (isBeast(u.kind)) { g.fillStyle = u.kind === 'deer' ? '#cbb27c' : '#a8674a'; dot(u.pos, 2.2 * k); g.fill(); continue; }
    const chosen = u.squadId !== null && v.chosen.has(u.squadId), r = (mini ? 3 : 5) * k;
    g.fillStyle = chosen ? '#fff4d2' : wild ? WILD.color : FACTIONS[state.civs[u.civId].factionId].color;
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
  // 작은 지도 밖에 있는 안내 지점과 우리 화톳마루는 가장자리에서 방향으로 알려 준다.
  if (mini) {
    const home = state.buildings.find(b => b.civId === mine && b.type === 'hall')?.pos;
    for (const [at, color] of [[home, FACTIONS[state.civs[mine].factionId].color], [v.goal, '#ffb347']] as const) if (at) {
      const dx = at.x - mid.x, dz = at.z - mid.z, far = Math.max(Math.abs(dx), Math.abs(dz)) / (span / 2);
      if (far <= 1) continue;
      g.save(); g.translate(S / 2 + (dx / far / span) * S * 0.9, S / 2 + (dz / far / span) * S * 0.9); g.rotate(Math.atan2(dz, dx));
      g.fillStyle = color; g.strokeStyle = '#f4eee0'; g.lineWidth = 1.6 * k; g.beginPath(); g.moveTo(9 * k, 0); g.lineTo(-6 * k, 7 * k); g.lineTo(-6 * k, -7 * k); g.closePath(); g.fill(); g.stroke(); g.restore();
    }
  }
  if (v.goal) { g.strokeStyle = '#ffb347'; g.lineWidth = 2.5 * k; dot(v.goal, 9 * k); g.stroke(); }
  g.save(); g.translate(px(v.hero.pos.x), pz(v.hero.pos.z));
  const a = Math.atan2(v.look.z, v.look.x), reach = (mini ? 46 : 62) * k, light = g.createRadialGradient(0, 0, 0, 0, 0, reach);
  light.addColorStop(0, 'rgb(255 214 140 / .55)'); light.addColorStop(1, 'rgb(255 214 140 / 0)');
  g.fillStyle = light; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, reach, a - 0.62, a + 0.62); g.closePath(); g.fill();
  g.rotate(Math.PI - v.hero.facing); g.scale(k * (mini ? 0.8 : 1), k * (mini ? 0.8 : 1));
  g.fillStyle = '#ffb347'; g.strokeStyle = '#182628'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.fill(); g.stroke();
  g.restore();
}
