import * as THREE from 'three';
import type { GameState } from '../sim/types';

/** 마을의 길과 소품(울타리, 화분대, 짐, 깃발). 규칙과는 상관없이 보기만 좋게 한다. */
export class Town {
  readonly group = new THREE.Group();

  constructor(private solid: THREE.Material) {}

  /** look은 화면 가운데의 땅, clock은 화면 시계(초), night는 0(낮)~1(밤) */
  update(state: GameState, look: THREE.Vector3, camera: THREE.Camera, clock: number, night: number): void {
    void state; void look; void camera; void clock; void night; void this.solid;
  }
}
