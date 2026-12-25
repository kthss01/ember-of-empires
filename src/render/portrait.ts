import * as THREE from 'three';
import type { GameState, Unit } from '../sim/types';
import { Heroes } from './hero';
import { heightAt } from './terrain';

// 가방 창 속의 내 모습. 게임 화면과 같은 모델을 따로 작은 화면에 그린다. 창이 열려 있을 때만, 1초에 20번 그린다.
const FRAME = 50;

export class Portrait {
  readonly canvas = document.createElement('canvas');
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(26, 0.6, 0.1, 30);
  private heroes = new Heroes();
  private at = 0;
  private size = '';
  private yaw = 0.45;
  private spun = 0;

  constructor() {
    this.canvas.className = 'portrait';
    const sun = new THREE.DirectionalLight('#ffe9c8', 3), rim = new THREE.DirectionalLight('#9fd3e0', 1.1);
    sun.position.set(-2, 3.5, 3); rim.position.set(3, 2, -3);
    this.scene.add(new THREE.HemisphereLight('#e6f0ff', '#8a7a52', 1.6), sun, rim, sun.target, rim.target, this.heroes.group);
    let from: number | null = null;
    this.canvas.addEventListener('pointerdown', e => { from = e.clientX; this.canvas.setPointerCapture(e.pointerId); e.stopPropagation(); });
    this.canvas.addEventListener('pointermove', e => { if (from === null) return; this.yaw += (e.clientX - from) * 0.012; from = e.clientX; this.spun = performance.now(); this.at = 0; });
    for (const end of ['pointerup', 'pointercancel'] as const) this.canvas.addEventListener(end, () => { from = null; });
  }
  /** host 안에 그린다. 자리의 크기가 바뀌면 따라간다. */
  draw(host: HTMLElement, state: GameState, u: Unit, now: number): void {
    if (this.canvas.parentElement !== host) { host.append(this.canvas); this.at = 0; }
    if (now - this.at < FRAME) return;
    const dt = Math.min(0.1, (now - this.at) / 1000), w = host.clientWidth, h = host.clientHeight, ratio = Math.min(devicePixelRatio, 2);
    this.at = now;
    if (w < 8 || h < 8) return;
    if (!this.renderer) {
      try { this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: true }); } catch { return; } // 화면 카드가 허락하지 않으면 빈 채로 둔다.
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.05;
    }
    const size = `${w}x${h}x${ratio}`;
    if (size !== this.size) { this.size = size; this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    // 서 있는 모습으로 보이게 싸움과 일을 지운 몸을 그린다.
    const calm: Unit = { ...u, act: null, activity: 'idle', vehicleId: null, foughtAt: -99, blocking: false, draw: 0, reloadAt: 0, carry: null, hurtAt: -99, staggerAt: -99, hero: u.hero && { ...u.hero, aiming: false, dir: { x: 0, z: 0 } } };
    this.heroes.show(state, calm, { x: 0, z: 0, f: 0 }, true, dt, now / 1000);
    const y = heightAt(0, 0), back = Math.max(4.6, 2.75 / this.camera.aspect);
    this.camera.position.set(Math.sin(this.yaw) * back, y + 1.35, Math.cos(this.yaw) * back);
    this.camera.lookAt(0, y + 0.98, 0);
    this.scene.children.forEach(c => { if (c instanceof THREE.DirectionalLight) { c.target.position.set(0, y + 1, 0); } });
    this.renderer.render(this.scene, this.camera);
  }
  /** 방금 돌렸으면 true. 첫 안내를 감추는 데 쓴다. */
  get touched(): boolean { return this.spun > 0; }
}
