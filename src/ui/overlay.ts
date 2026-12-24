import * as THREE from 'three';
import { heightAt } from '../render/terrain';
import type { GameView } from '../render/scene';
import { BUILDINGS, WORLD } from '../sim/config';
import type { BuildingType, Vec2 } from '../sim/types';
import { clamp } from '../sim/util';
import type { PlanGroup } from './command';
import { el, set } from './dom';

export const VERB_ICON: Record<PlanGroup['verb'], string> = {
  gather: '<path d="M4 6q8-5 16 1M12 4 7 21"/>',
  build: '<path d="M5 4h11v5H5zM10 9v12M16 6h3"/>',
  guard: '<path d="M12 3 5 6v6q0 6 7 9 7-3 7-9V6z"/>',
  attack: '<path d="M5 19 18 6m-5-1h6v6M4 14l6 6"/>',
};
export const icon = (verb: PlanGroup['verb']) => `<svg viewBox="0 0 24 24" aria-hidden="true">${VERB_ICON[verb]}</svg>`;
/** 성벽과 성문의 폭, 높이, 두께. 놓을 방향을 보여 주는 데만 쓴다. */
const SOLID: Partial<Record<BuildingType, [number, number, number]>> = { wall: [3.4, 2.4, 1], gate: [3.4, 3.1, 1.1] };
export const canTurn = (t: BuildingType | null): boolean => t === 'wall' || t === 'gate';

export interface OverlayView {
  /** 명령이 실제로 닿을 곳들 */
  aims: Vec2[];
  wall: { type: BuildingType; at: Vec2; rot: number; ok: boolean } | null;
  goal: Vec2 | null;
}

/** 3D 화면 위에 겹쳐 그리는 표시. 3D 장면에는 손대지 않고 카메라로 위치만 옮겨 온다. */
export class Overlay {
  readonly root = el('div', 'overlay');
  readonly chip = el('div', 'chip');
  private svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private pin = el('div', 'pin', '<i></i>');
  private flashes: { at: Vec2; node: HTMLElement; until: number }[] = [];
  private v = new THREE.Vector3();
  private ray = new THREE.Raycaster();

  constructor(private view: GameView) {
    this.root.setAttribute('aria-hidden', 'true');
    this.chip.hidden = this.pin.hidden = true;
    this.root.append(this.svg, this.pin);
  }

  /**
   * 화면에서 가리킨 땅의 위치. 땅 모델의 삼각형을 모두 검사하면 한 번에 10ms가 넘어,
   * 매 화면 써야 하는 미리보기에서는 높이 함수를 따라가며 찾는다.
   */
  groundAt(clientX: number, clientY: number): Vec2 | null {
    this.ray.setFromCamera(new THREE.Vector2((clientX / innerWidth) * 2 - 1, 1 - (clientY / innerHeight) * 2), this.view.camera);
    const { origin: o, direction: d } = this.ray.ray, above = (t: number) => o.y + d.y * t - heightAt(o.x + d.x * t, o.z + d.z * t);
    let t = 0, before = 0, gap = above(0);
    while (gap > 0) {
      before = t; t += Math.max(0.25, gap * 0.7);
      if (t > 300) return null;
      gap = above(t);
    }
    for (let i = 0; i < 12; i++) { const mid = (before + t) / 2; if (above(mid) > 0) before = mid; else t = mid; }
    const at = { x: o.x + d.x * t, z: o.z + d.z * t }, edge = WORLD / 2 + 22;
    return Math.abs(at.x) < edge && Math.abs(at.z) < edge ? at : null;
  }

  private project(x: number, z: number, up: number): { x: number; y: number; front: boolean } {
    this.v.set(x, heightAt(x, z) + up, z).project(this.view.camera);
    return { x: (this.v.x * 0.5 + 0.5) * innerWidth, y: (0.5 - this.v.y * 0.5) * innerHeight, front: this.v.z < 1 };
  }
  private shape(points: { x: number; y: number; front: boolean }[], cls: string): string {
    return points.every(p => p.front) ? `<polygon class="${cls}" points="${points.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}"/>` : '';
  }

  /** 명령을 내린 자리에 무엇을 시켰는지 잠깐 띄운다. */
  flash(groups: PlanGroup[], at: Vec2): void {
    const node = el('div', 'flash', groups.map(g => `<div class="${g.verb}">${icon(g.verb)}${g.text}</div>`).join(''));
    this.root.append(node);
    this.flashes.push({ at: { ...at }, node, until: performance.now() + 1500 });
  }

  /** 가리킨 곳에서 무엇이 실행될지 커서 옆에 보여 준다. */
  showChip(groups: PlanGroup[] | null, x: number, y: number): void {
    this.chip.hidden = !groups?.length;
    if (!groups?.length) return;
    set(this.chip, groups.map(g => `<div class="${g.verb}">${icon(g.verb)}<b>${g.text}</b><span>${g.names.join(', ')}</span>${g.note ? `<em>${g.note}</em>` : ''}</div>`).join(''));
    const w = this.chip.offsetWidth, h = this.chip.offsetHeight;
    this.chip.style.transform = `translate(${Math.round(x + 20 + w > innerWidth - 8 ? x - w - 14 : x + 20)}px, ${Math.round(clamp(y + 16, 8, innerHeight - h - 8))}px)`;
  }

  update(o: OverlayView): void {
    let out = '';
    for (const a of o.aims) out += this.shape(Array.from({ length: 22 }, (_, i) => { const t = (i / 22) * Math.PI * 2; return this.project(a.x + Math.cos(t) * 1.9, a.z + Math.sin(t) * 1.9, 0.12); }), 'aim');
    if (o.wall) {
      const [w, h, d] = SOLID[o.wall.type] ?? [BUILDINGS[o.wall.type].radius * 2, 2, 1], c = Math.cos(o.wall.rot), s = Math.sin(o.wall.rot), { at } = o.wall;
      const foot = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const x = (a * w) / 2, z = (b * d) / 2; return { x: at.x + x * c + z * s, z: at.z - x * s + z * c }; });
      const low = foot.map(f => this.project(f.x, f.z, 0)), top = foot.map(f => this.project(f.x, f.z, h)), cls = o.wall.ok ? 'wall' : 'wall bad';
      out += this.shape(low, cls) + low.map((_, i) => this.shape([low[i], low[(i + 1) % 4], top[(i + 1) % 4], top[i]], cls)).join('') + this.shape(top, cls);
    }
    set(this.svg, out);
    this.placePin(o.goal);
    const now = performance.now();
    this.flashes = this.flashes.filter(f => {
      if (now > f.until) { f.node.remove(); return false; }
      const p = this.project(f.at.x, f.at.z, 2.6);
      f.node.hidden = !p.front;
      f.node.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
      return true;
    });
  }

  private placePin(at: Vec2 | null): void {
    this.pin.hidden = !at;
    if (!at) return;
    const p = this.project(at.x, at.z, 3.4), cx = innerWidth / 2, cy = innerHeight * 0.46, rx = innerWidth * 0.25, ry = innerHeight * 0.3;
    let dx = p.x - cx, dy = p.y - cy;
    if (!p.front) { dx = -dx; dy = Math.abs(dy) + innerHeight; }
    // 화면 밖이면 가운데 타원의 가장자리로 데려와 방향을 가리킨다. HUD가 있는 구석은 피한다.
    const far = Math.hypot(dx / rx, dy / ry), out = !p.front || far > 1.25;
    const x = out ? cx + dx / far : p.x, y = out ? cy + dy / far : p.y;
    this.pin.classList.toggle('away', out);
    this.pin.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${out ? (Math.atan2(dy, dx) - Math.PI / 2).toFixed(3) : 0}rad)`;
  }
}
