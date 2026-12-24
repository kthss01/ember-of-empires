import type { Building, BuildingType, GameState, Unit, Vec2 } from '../sim/types';
import { dist, nearest } from '../sim/util';

export interface GoalView { n: number; total: number; title: string; html: string; progress: number; at: Vec2 | null }

const TITLES = ['움직이기', '자원 모으기', '집 짓기', '조에게 시키기', '봉화대 짓기'];
const WALK = 8, LOAD = 10;

/** 직접 해내면 하나씩 넘어가는 안내. 상태를 읽기만 하고 바꾸지 않는다. */
export class Guide {
  step = 0;
  private walked = 0;
  private stored = false;
  private ordered = false;
  private before = new Set<number>();
  private lastPos: Vec2 | null = null;
  private lastLoad = 0;

  /** 처음부터 다시. 이미 지어 둔 건물은 세지 않는다. */
  restart(state: GameState): void {
    this.step = 0; this.walked = 0; this.stored = this.ordered = false; this.lastPos = null; this.lastLoad = 0;
    this.before = new Set(state.buildings.map(b => b.id));
  }
  get finished(): boolean { return this.step >= TITLES.length; }
  /** 유저가 조에게 할 일을 정해 주었을 때 부른다. */
  noteOrder(): void { this.ordered = true; }

  /** 이번에 목표를 해냈으면 그 이름을 돌려준다. */
  update(state: GameState, hero: Unit): string | null {
    const moved = this.lastPos ? dist(this.lastPos, hero.pos) : 0;
    this.lastPos = { ...hero.pos };
    // 시민에게 떠밀린 것과 화톳마루에서 다시 일어날 때의 순간 이동은 뺀다.
    if (moved < 3 && (hero.hero?.dir.x || hero.hero?.dir.z)) this.walked += moved;
    if (!hero.carry && this.lastLoad >= LOAD && hero.activity !== 'down') this.stored = true;
    this.lastLoad = hero.carry?.amount ?? 0;
    if (this.finished || !this.done(state, hero.civId)) return null;
    return TITLES[this.step++];
  }

  private done(state: GameState, civId: number): boolean {
    switch (this.step) {
      case 0: return this.walked >= WALK;
      case 1: return this.stored;
      case 2: return this.mine(state, civId, 'house').some(b => b.progress >= 1);
      case 3: return this.ordered;
      default: return this.mine(state, civId, 'outpost').some(b => b.progress >= 1);
    }
  }
  private mine(state: GameState, civId: number, type: BuildingType): Building[] {
    return state.buildings.filter(b => b.civId === civId && b.type === type && !this.before.has(b.id));
  }

  view(state: GameState, hero: Unit, picked: boolean): GoalView | null {
    if (this.finished) return null;
    const v: GoalView = { n: this.step + 1, total: TITLES.length, title: TITLES[this.step], html: '', progress: 0, at: null };
    switch (this.step) {
      case 0:
        v.html = '<kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>로 걷고, 마우스를 끌어 둘러보세요';
        v.progress = this.walked / WALK;
        break;
      case 1: {
        const load = hero.carry?.amount ?? 0;
        v.progress = Math.min(1, load / LOAD);
        if (load >= LOAD) {
          v.html = '화톳마루 곁으로 가면 자원을 맡깁니다';
          v.at = nearest(state.buildings, hero.pos, Infinity, b => b.civId === hero.civId && b.progress >= 1 && (b.type === 'hall' || b.type === 'storehouse'))?.pos ?? null;
        } else {
          v.html = '나무, 돌, 열매 곁에서 <kbd>E</kbd>를 누르고 계세요';
          v.at = nearest(state.nodes, hero.pos)?.pos ?? null;
        }
        break;
      }
      case 3:
        v.html = picked ? '나무나 돌을 클릭하세요. 무엇을 할지 미리 보입니다' : '<kbd>1</kbd>을 눌러 채집꾼을 고르세요';
        if (picked) v.at = nearest(state.nodes, hero.pos)?.pos ?? null;
        v.progress = picked ? 0.5 : 0;
        break;
      default: {
        const type = this.step === 2 ? 'house' : 'outpost';
        const site = this.mine(state, hero.civId, type)[0];
        if (site) {
          v.html = '공사장 곁에서 <kbd>E</kbd>를 누르고 있으면 빨라집니다';
          v.at = site.pos; v.progress = 0.2 + site.progress * 0.8;
        } else {
          v.html = `<kbd>B</kbd>를 눌러 ${type === 'house' ? '살림집을 고르고 우리 땅에' : '봉화대를 고르고 영토 가장자리에'} 놓으세요`;
        }
      }
    }
    return v;
  }
}
