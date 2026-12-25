import * as THREE from 'three';
import { heightAt } from '../render/terrain';
import type { GameView } from '../render/scene';
import { BEAT } from '../sim/config';
import { isBarrier } from '../sim/shape';
import type { BuildingType, Unit, Vec2 } from '../sim/types';
import type { PlanGroup } from './command';
import { el, set } from './dom';
import type { Tag } from './next';

export const VERB_ICON: Record<PlanGroup['verb'], string> = {
  guard: '<path d="M12 3 5 6v6q0 6 7 9 7-3 7-9V6z"/>',
  attack: '<path d="M5 19 18 6m-5-1h6v6M4 14l6 6"/>',
};
export const icon = (verb: PlanGroup['verb']) => `<svg viewBox="0 0 24 24" aria-hidden="true">${VERB_ICON[verb]}</svg>`;
export const canTurn = (t: BuildingType | null): boolean => !!t && isBarrier(t);

export interface Reticle {
  kind: 'none' | 'dot' | 'bow' | 'gun';
  /** 화면의 자리 (px) */
  x: number; y: number;
  /** 활시위를 당긴 정도나 총을 다시 잰 정도 0~1 */
  ready: number;
  /** 벌어진 정도 (px) */
  spread: number;
  /** 거리마다 화살이 떨어지는 자리 (px, 미터) */
  drops: [number, number][];
  target: 'foe' | 'safe' | null;
}
export interface OverlayView { aims: Vec2[]; goal: Vec2 | null; /** goal 아래에 적는 말 */ note: string; /** 일감 위의 이름표 */ tag: Tag | null; reticle: Reticle; hero: Unit; working: boolean; /** 카메라가 보는 방향 */ yaw: number }

/** 3D 화면 위에 겹쳐 그리는 표시. 3D 장면에는 손대지 않고 카메라로 위치만 옮겨 온다. */
export class Overlay {
  readonly root = el('div', 'overlay');
  readonly chip = el('div', 'chip');
  private svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private pin = el('div', 'pin', '<i></i>');
  private pinNote = el('span', 'pin-note');
  private tag = el('div', 'spot-tag');
  private cross = el('div', 'cross', '<svg viewBox="-60 -60 120 120"></svg><em></em>');
  private crossArt = this.cross.querySelector('svg')!;
  private crossText = this.cross.querySelector('em')!;
  private tempo = el('div', 'tempo', '<div class="lane"><i></i><b></b></div><span></span>');
  private needle = this.tempo.querySelector('b')!;
  private pips = this.tempo.querySelector('span')!;
  private marker = 0;
  private struck = 0;
  private hurts: { node: HTMLElement; from: Vec2; until: number }[] = [];
  private flashes: { at: Vec2; node: HTMLElement; until: number }[] = [];
  private v = new THREE.Vector3();

  constructor(private view: GameView) {
    this.root.setAttribute('aria-hidden', 'true');
    this.chip.hidden = this.pin.hidden = this.cross.hidden = this.tempo.hidden = true;
    this.tempo.style.setProperty('--from', String(BEAT.from));
    this.root.append(this.svg, this.pin, this.pinNote, this.tag, this.cross, this.tempo);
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
  /** 때린 것이 먹혔다는 표시 */
  confirm(kind: 'hit' | 'crit' | 'kill'): void {
    this.struck = performance.now(); this.marker = this.struck + (kind === 'kill' ? 380 : kind === 'crit' ? 280 : 190);
    this.cross.dataset.hit = kind;
  }
  /** 어느 쪽에서 맞았는지 화면 가운데 둘레에 띄운다. */
  hurt(from: Vec2, power: number): void {
    if (this.hurts.length > 4) this.hurts.shift()!.node.remove();
    const node = el('div', 'hurt', '<i></i>');
    node.style.setProperty('--p', String(Math.min(1, 0.45 + power)));
    this.root.append(node); this.hurts.push({ node, from: { ...from }, until: performance.now() + 1100 });
  }

  /** 가리킨 곳에서 무엇이 실행될지 커서 옆에 보여 준다. */
  showChip(groups: PlanGroup[] | null, x: number, y: number): void {
    this.chip.hidden = !groups?.length;
    if (!groups?.length) return;
    set(this.chip, groups.map(g => `<div class="${g.verb}">${icon(g.verb)}<b>${g.text}</b><span>${g.names.join(', ')}</span>${g.note ? `<em>${g.note}</em>` : ''}</div>`).join(''));
    const w = this.chip.offsetWidth, h = this.chip.offsetHeight;
    this.chip.style.transform = `translate(${Math.round(x + 20 + w > innerWidth - 8 ? x - w - 14 : x + 20)}px, ${Math.round(Math.max(8, Math.min(innerHeight - h - 8, y + 16)))}px)`;
  }

  update(o: OverlayView): void {
    let out = '';
    for (const a of o.aims) out += this.shape(Array.from({ length: 22 }, (_, i) => { const t = (i / 22) * Math.PI * 2; return this.project(a.x + Math.cos(t) * 1.9, a.z + Math.sin(t) * 1.9, 0.12); }), 'aim');
    set(this.svg, out);
    this.placePin(o.goal, o.note);
    this.placeTag(o.tag);
    this.drawCross(o.reticle);
    this.tempo.hidden = !o.working;
    if (o.working) {
      this.needle.style.transform = `translateX(${(o.hero.beat * 100).toFixed(1)}%)`;
      this.tempo.classList.toggle('ripe', o.hero.beat >= BEAT.from);
      set(this.pips, Array.from({ length: BEAT.max }, (_, i) => `<i class="${i < o.hero.rhythm ? 'on' : ''}"></i>`).join(''));
    }
    const now = performance.now();
    this.hurts = this.hurts.filter(h => {
      if (now > h.until) { h.node.remove(); return false; }
      const dx = h.from.x - o.hero.pos.x, dz = h.from.z - o.hero.pos.z;
      h.node.style.transform = `rotate(${(o.yaw - Math.atan2(dx, dz) + Math.PI).toFixed(3)}rad)`;
      h.node.style.opacity = String(Math.min(1, (h.until - now) / 600));
      return true;
    });
    this.flashes = this.flashes.filter(f => {
      if (now > f.until) { f.node.remove(); return false; }
      const p = this.project(f.at.x, f.at.z, 2.6);
      f.node.hidden = !p.front;
      f.node.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
      return true;
    });
  }

  private drawCross(r: Reticle): void {
    this.cross.hidden = r.kind === 'none';
    if (this.cross.hidden) return;
    this.cross.style.transform = `translate(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px)`;
    this.cross.dataset.target = r.target ?? '';
    const s = r.spread, full = r.ready >= 0.995, C = 2 * Math.PI * 20;
    let art = '';
    if (r.kind === 'dot') art = '<circle class="core" r="2.2"/>';
    else if (r.kind === 'bow') { // 당길수록 두 괄호가 모인다.
      const g = 9 + (1 - r.ready) * 15 + s;
      art = `<circle class="core" r="2.2"/><path class="${full ? 'full' : ''}" d="M${-g} -9q-6 9 0 18M${g} -9q6 9 0 18"/>${r.drops.map(([y, m]) => `<path class="drop" d="M-${m > 25 ? 3 : 5} ${y.toFixed(1)}h${m > 25 ? 6 : 10}"/><text x="9" y="${(y + 3.5).toFixed(1)}">${m}m</text>`).join('')}`;
    } else {
      const g = 7 + s;
      art = `<circle class="core" r="1.6"/><path d="M${-g} 0h-9M${g} 0h9M0 ${g}v9"/>${full ? '' : `<circle class="load" r="20" stroke-dasharray="${(C * r.ready).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90)"/>`}`;
    }
    const now = performance.now();
    if (now < this.marker) { // 맞는 순간 벌어졌다가 조여든다.
      const g = 7 + 8 * Math.max(0, 1 - (now - this.struck) / 90), e = g + (this.cross.dataset.hit === 'hit' ? 7 : 10), at = (x: number, y: number) => `M${x * g} ${y * g}L${x * e} ${y * e}`;
      art += `<path class="mark" d="${at(-1, -1)}${at(1, -1)}${at(-1, 1)}${at(1, 1)}"/>`;
    }
    set(this.crossArt, art);
    set(this.crossText, r.target === 'safe' ? '지금은 다치게 할 수 없음' : r.kind === 'gun' && !full ? '재는 중' : '');
  }

  private placeTag(t: Tag | null): void {
    const p = t && this.project(t.at.x, t.at.z, t.up);
    this.tag.hidden = !p?.front;
    if (!t || !p?.front) return;
    set(this.tag, t.html); this.tag.classList.toggle('bad', !!t.bad);
    // 가까이 서면 자리가 화면 밖으로 나간다. 아래의 판과 겹치지 않는 가운데에 붙잡아 둔다.
    const x = Math.max(innerWidth * 0.24, Math.min(innerWidth * 0.76, p.x)), y = Math.max(innerHeight * 0.2, Math.min(innerHeight * 0.66, p.y));
    this.tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
  }
  private placePin(at: Vec2 | null, note: string): void {
    this.pin.hidden = !at; this.pinNote.hidden = !at || !note;
    if (!at) return;
    const p = this.project(at.x, at.z, 3.4), cx = innerWidth / 2, cy = innerHeight * 0.46, rx = innerWidth * 0.25, ry = innerHeight * 0.3;
    let dx = p.x - cx, dy = p.y - cy;
    if (!p.front) { dx = -dx; dy = Math.abs(dy) + innerHeight; }
    // 화면 밖이면 가운데 타원의 가장자리로 데려와 방향을 가리킨다. HUD가 있는 구석은 피한다.
    const far = Math.hypot(dx / rx, dy / ry), out = !p.front || far > 1.25;
    const x = out ? cx + dx / far : p.x, y = out ? cy + dy / far : p.y;
    this.pin.classList.toggle('away', out);
    this.pin.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${out ? (Math.atan2(dy, dx) - Math.PI / 2).toFixed(3) : 0}rad)`;
    if (note) { set(this.pinNote, note); this.pinNote.style.transform = `translate(${x.toFixed(1)}px, ${(y + 8).toFixed(1)}px) translate(-50%, 0)`; }
  }
}
