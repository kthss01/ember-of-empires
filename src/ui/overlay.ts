import * as THREE from 'three';
import { heightAt } from '../render/terrain';
import type { GameView } from '../render/scene';
import { isBarrier } from '../sim/shape';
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
export const canTurn = (t: BuildingType | null): boolean => !!t && isBarrier(t);

export interface OverlayView {
  /** 명령이 실제로 닿을 곳들 */
  aims: Vec2[];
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

  constructor(private view: GameView) {
    this.root.setAttribute('aria-hidden', 'true');
    this.chip.hidden = this.pin.hidden = true;
    this.root.append(this.svg, this.pin);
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
