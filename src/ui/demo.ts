import type { Stage } from '../render/camera';
import { DAY, HEIGHT } from '../sim/config';
import { ITEMS } from '../sim/items';
import type { Era, FactionId, GameState, Gear, ItemId, Slot, Unit, Vec2 } from '../sim/types';
import { createGame } from '../sim/world';

/** 시작 화면에서 보는 것: 제목 뒤의 마을, 문명을 고를 때의 인물 */
export type DemoStep = 'title' | 'choose';
const DUSK = DAY.length * 0.655, NOON = DAY.length * 0.3;
/** 문명을 고를 때 인물이 화톳마루 앞에 나와 서는 거리(m). 가장 높은 화톳마루도 인물 뒤에 다 들어온다. */
const AWAY = 40;
/** 끌어서 돌린 뒤 그대로 있는 시간(초). 그 뒤에 천천히 앞으로 돌아온다. */
const STAY = 4;
/** 문명을 고를 때 몸을 비스듬히 튼 각도(라디안). 설명 글이 있는 왼쪽을 본다. */
const SLANT = -0.6;
const WEAR: Partial<Record<Slot, string>> = { weapon: 'blade', head: 'head', body: 'body', feet: 'feet', cloak: 'cloak' };

/** 시작 화면 뒤에 세워 두는 판. 놀이에 쓰지 않으므로 여기서만 값을 바로 바꾼다. */
export class Demo {
  readonly state: GameState = createGame({ seed: 20261224, civs: [{ factionId: 'neoul', heroes: 1 }, { factionId: 'moru', heroes: 0 }] });
  readonly hero: Unit = this.state.units.find(u => u.hero && !u.bot)!;
  step: DemoStep = 'title';
  private hall = this.state.buildings.find(b => b.civId === 0 && b.type === 'hall')!;
  private turn = 0;
  private held = 0;
  private gripped = false;
  /** 앞으로 돌아오는 힘. 0에서 천천히 붙어서 갑자기 돌아가지 않는다. */
  private pull = 0;
  private front: number;
  /** 인물이 서는 자리: 제목에서는 화톳마루 곁, 고를 때는 마당 앞 */
  private spots: Record<DemoStep, Vec2>;

  constructor() {
    const { hall, hero } = this;
    // 화톳마루를 비스듬히 등지고 서서 카메라를 본다.
    this.front = Math.atan2(hero.pos.x - hall.pos.x, hero.pos.z - hall.pos.z) - 0.35;
    this.spots = { title: { ...hero.pos }, choose: { x: hall.pos.x + Math.sin(this.front) * AWAY, z: hall.pos.z + Math.cos(this.front) * AWAY } };
    this.state.time = DUSK; hero.facing = this.front;
  }
  /** 다른 장면으로 넘어간다. 화면을 어둡게 덮은 사이에 부르므로 해도 바로 옮긴다. */
  go(step: DemoStep): void {
    if (this.step === step) return;
    this.step = step; this.turn = this.held = this.pull = 0; this.gripped = false;
    this.state.time = step === 'title' ? DUSK : NOON;
  }
  /** 고른 문명과 시대의 옷을 입힌다. 뒤의 건물도 함께 바뀐다. */
  dress(faction: FactionId, era: Era): void {
    const civ = this.state.civs[0], tier = era + 1;
    civ.factionId = faction; civ.era = era; Object.assign(this.hero.pos, this.spots[this.step]);
    for (const [slot, name] of Object.entries(WEAR) as [Slot, string][]) {
      const item = `${name}${tier}` as ItemId;
      this.hero.gear[slot] = item in ITEMS && !(slot === 'cloak' && era === 0) ? ({ item, plus: 0, grade: 1 } satisfies Gear) : null;
    }
    // 번호가 바뀌면 장면이 새 건물로 알고 모습을 다시 만든다.
    for (const b of this.state.buildings) if (b.civId === 0) b.id = this.state.nextId++;
    this.state.tileVersion++;
  }
  /** 끌어서 돌린다. 놓으면 잠시 그대로 있다가 천천히 앞으로 돌아온다. 저절로 돌지는 않는다. */
  spin(by: number): void { this.turn += by; this.held = STAY; this.pull = 0; }
  /** 잡고 있는 동안에는 돌아오지 않는다. */
  grab(on: boolean): void { this.gripped = on; this.held = this.turn ? STAY : 0; this.pull = 0; }
  tick(dt: number): void {
    if (!this.gripped && this.held) this.held = Math.max(0, this.held - dt);
    else if (!this.gripped && this.turn) {
      this.pull = Math.min(1, this.pull + dt / 1.5);
      const left = Math.atan2(Math.sin(this.turn), Math.cos(this.turn)) * Math.exp(-dt * 0.8 * this.pull); // 여러 바퀴 돌렸어도 가까운 쪽으로 돌아온다
      this.turn = Math.abs(left) < 1e-3 ? 0 : left;
    }
    this.hero.facing = this.front + (this.step === 'choose' ? SLANT : 0) + this.turn;
  }
  /** aspect는 화면의 너비 ÷ 높이. 좁을수록 글이 넓게 덮으므로 더 멀리서 넓게 보고 옆으로 더 비킨다. 1.5부터 넓은 화면으로 친다. */
  stage(clock: number, aspect: number): Stage {
    const k = Math.min(1, Math.max(0, (1.5 - aspect) / 0.64));
    if (this.step === 'title') {
      const tall = HEIGHT.hall[Math.min(2, this.state.civs[0].era)];
      return { scene: this.step, at: this.hall.pos, aim: tall * 0.5, yaw: this.front + 0.4 + Math.sin(clock * 0.05) * 0.25, distance: (12 + tall * 1.6) * (1 + 0.3 * k), height: 5.2, fov: 46 + 10 * k, shift: 0.17 + 0.07 * k };
    }
    // 건물은 인물의 왼쪽 뒤, 설명 글과 인물 사이에 선다.
    return { scene: this.step, at: this.hero.pos, aim: 1.55, yaw: this.front - 0.16 - 0.05 * k, distance: 5.4, height: 0.9, fov: 44 + 12 * k, shift: 0.16 + 0.2 * k };
  }
}
