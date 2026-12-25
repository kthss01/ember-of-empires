import { stagger } from './combat';
import type { Lookup } from './lookup';
import { alone } from './ride-crew';
import { swivel, wrap } from './ride-move';
import { GUNS, VEHICLES, type Gun } from './rides';
import { firstWall, launch, pickTarget, pitchFor, velocityOf } from './shots';
import type { GameState, Shot, Unit, Vec2, Vehicle } from './types';
import { clamp, dist, length, random } from './util';

// 탈것의 포와 총. 포탑은 몸과 따로 돌고, 끄는 대포는 몸째 돌린다. 겨눈 쪽을 다 보았을 때만 나간다.

const EYE = 1.45, CHEST = 1;
/** 포신이 지금 향한 쪽 */
export const barrelOf = (v: Vehicle): number => (GUNS[v.type]?.turret ? v.turret ?? v.facing : v.facing);
export const everyOf = (v: Vehicle, g: Gun): number => VEHICLES[v.type].cooldown * (alone(v) ? g.solo : 1);

export interface GunShot { from: Vec2; y: number; dir: Vec2; pitch: number; speed: number; /** 떨어질 것으로 보는 자리 */ at: Vec2 }
/** 지금 쏘면 나가는 자리와 각도. 겨누는 중이면 본 곳까지, 아니면 그쪽의 적이나 벽까지 거리를 잡는다. 화면의 조준 표시도 이것을 쓴다. */
export function gunShot(state: GameState, L: Lookup, v: Vehicle, u: Unit): GunShot {
  const g = GUNS[v.type]!, w = barrelOf(v), dir = { x: Math.sin(w), z: Math.cos(w) }, h = u.hero!, from = { x: v.pos.x + dir.x * g.ahead, z: v.pos.z + dir.z * g.ahead };
  let far = g.range, high = 0;
  if (h.aiming) {
    const t = Math.tan(h.pitch);
    if (t < -0.02) far = Math.min(far, EYE / -t);
    else { const wall = firstWall(L, v.pos, dir.x * g.range, dir.z * g.range); if (wall) far = wall.t * g.range; high = clamp(EYE + far * t, 0, 9); }
  } else {
    const foe = pickTarget(state, L, u, dir, g.range, 0.12), wall = foe ? null : firstWall(L, v.pos, dir.x * g.range, dir.z * g.range, (b, t) => (b.civId === v.civId ? null : t));
    if (foe) { far = dist(foe.pos, v.pos); high = CHEST; } else if (wall) { far = wall.t * g.range; high = 1.2; }
  }
  far = Math.max(far, g.ahead + 1);
  return { from, y: g.high, dir, pitch: clamp(pitchFor(far - g.ahead, high - g.high, g.speed), -0.35, 0.4), speed: g.speed, at: { x: v.pos.x + dir.x * far, z: v.pos.z + dir.z * far } };
}
/** 쏘는 사람의 입력으로 포를 돌리고 쏜다. */
export function workGun(state: GameState, L: Lookup, v: Vehicle, u: Unit, dt: number): void {
  const g = GUNS[v.type]!, h = u.hero!, aimed = length(h.aim.x, h.aim.z) > 0.01, way = aimed ? Math.atan2(h.aim.x, h.aim.z) : barrelOf(v), rate = g.turn * (alone(v) ? 0.6 : 1) * dt;
  if (g.turret) { const now = v.turret ?? v.facing; v.turret = wrap(now + clamp(wrap(way - now), -rate, rate)); }
  else if (aimed && (h.aiming || h.attack) && Math.abs(v.speed) < 0.3) swivel(v, way, rate);
  if (g.heat && v.heat && (!h.attack || v.cooldown > 1)) { v.heat = Math.max(0, v.heat - dt / g.heat.cool); if (!v.heat) delete v.heat; }
  if (!h.attack || v.cooldown > 0 || (!g.turret && Math.abs(v.speed) > 0.6) || Math.abs(wrap(way - barrelOf(v))) > 0.07 || u.act?.kind === 'stagger') return;
  const a = gunShot(state, L, v, u), jig = (n: number) => (random(state) + random(state) - 1) * n;
  if (g.spread) { const w = Math.atan2(a.dir.x, a.dir.z) + jig(g.spread); a.dir = { x: Math.sin(w), z: Math.cos(w) }; a.pitch += jig(g.spread * 0.4); }
  const load: Pick<Shot, 'kind' | 'splash' | 'siege' | 'stagger' | 'breaks'> & Pick<Partial<Shot>, 'fade' | 'hall'> = g.shell ? { kind: 'shell', splash: g.splash, siege: g.siege, hall: g.hall, stagger: 4, breaks: 1.6 } : { kind: 'bullet', splash: 0, siege: g.siege, stagger: 0.35, breaks: 0.6, fade: { out: g.range * 1.3, from: g.range * 0.45, to: g.range, least: 0.5 } };
  launch(state, a, { civId: v.civId, by: u.id, damage: VEHICLES[v.type].damage, left: g.range * 1.3, ...load });
  v.cooldown = everyOf(v, g); v.firedAt = state.time; u.foughtAt = state.time;
  if (g.heat) { v.heat = (v.heat ?? 0) + 1 / g.heat.shots; if (v.heat >= 1) { v.heat = 1; v.cooldown = g.heat.rest; } }
}
/** 부서진 탈것에서 튕겨 나온 사람 */
export const shaken = (state: GameState, u: Unit): void => { if (u.activity !== 'down') stagger(state, u, 0.8); };
/** 움직이는 적을 맞히려면 겨눌 곳. AI가 쓴다. */
export function leadAt(state: GameState, v: Vehicle, foe: Unit): Vec2 {
  const g = GUNS[v.type]!, m = velocityOf(state, foe), t = dist(v.pos, foe.pos) / g.speed;
  return { x: foe.pos.x + m.x * t, z: foe.pos.z + m.z * t };
}
