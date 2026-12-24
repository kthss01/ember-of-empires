import type { Stage } from '../render/camera';
import { DAY } from '../sim/config';
import { ITEMS } from '../sim/items';
import type { Era, FactionId, GameState, Gear, ItemId, Slot, Unit } from '../sim/types';
import { createGame } from '../sim/world';

/** 시작 화면에서 보는 것: 제목 뒤의 마을, 문명을 고를 때의 인물 */
export type DemoStep = 'title' | 'choose';
const DUSK = DAY.length * 0.655, NOON = DAY.length * 0.3;
const WEAR: Partial<Record<Slot, string>> = { weapon: 'blade', head: 'head', body: 'body', feet: 'feet', cloak: 'cloak' };

/** 시작 화면 뒤에 세워 두는 판. 놀이에 쓰지 않으므로 여기서만 값을 바로 바꾼다. */
export class Demo {
  readonly state: GameState = createGame({ seed: 20261224, civs: [{ factionId: 'neoul', heroes: 1 }, { factionId: 'moru', heroes: 0 }] });
  readonly hero: Unit = this.state.units.find(u => u.hero && !u.bot)!;
  step: DemoStep = 'title';
  private hall = this.state.buildings.find(b => b.civId === 0 && b.type === 'hall')!;
  private turn = 0;
  private held = 0;
  private front: number;

  constructor() {
    const { hall, hero } = this;
    // 화톳마루를 비스듬히 등지고 서서 카메라를 본다.
    this.front = Math.atan2(hero.pos.x - hall.pos.x, hero.pos.z - hall.pos.z) - 0.35;
    this.state.time = DUSK; hero.facing = this.front;
  }
  /** 고른 문명과 시대의 옷을 입힌다. 뒤의 건물도 함께 바뀐다. */
  dress(faction: FactionId, era: Era): void {
    const civ = this.state.civs[0], tier = Math.min(3, era + 1);
    civ.factionId = faction; civ.era = era;
    for (const [slot, name] of Object.entries(WEAR) as [Slot, string][]) {
      const item = `${name}${tier}` as ItemId;
      this.hero.gear[slot] = item in ITEMS && !(slot === 'cloak' && era === 0) ? ({ item, plus: 0, grade: 1 } satisfies Gear) : null;
    }
    // 번호가 바뀌면 장면이 새 건물로 알고 모습을 다시 만든다.
    for (const b of this.state.buildings) if (b.civId === 0) b.id = this.state.nextId++;
    this.state.tileVersion++;
  }
  /** 끌어서 돌린다. 잠시 그대로 있다가 다시 천천히 돈다. */
  spin(by: number): void { this.turn += by; this.held = 4; }
  tick(dt: number): void {
    const want = this.step === 'title' ? DUSK : NOON;
    this.state.time += (want - this.state.time) * (1 - Math.exp(-dt * 1.6));
    this.held = Math.max(0, this.held - dt);
    if (this.step === 'title') this.turn += (0 - this.turn) * Math.min(1, dt * 3);
    else if (!this.held) this.turn += dt * 0.35;
    this.hero.facing = this.front + this.turn;
  }
  /** narrow는 화면이 좁아 글이 넓게 덮는 때 */
  stage(clock: number, narrow: boolean): Stage {
    if (this.step === 'title') return { at: this.hall.pos, aim: 3.4, yaw: this.front + 0.55 + Math.sin(clock * 0.05) * 0.3, distance: 21, height: 5.2, fov: 46, shift: narrow ? 0.24 : 0.17 };
    return { at: this.hero.pos, aim: 1, yaw: this.front, distance: 4.7, height: 1.5, fov: 36, shift: narrow ? 0.2 : 0.1 };
  }
}
