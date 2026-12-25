import { JOBS } from '../sim/config';
import { ITEMS } from '../sim/items';
import type { Building, BuildingType, GameState, Unit, Vec2 } from '../sim/types';
import { dist, nearest } from '../sim/util';
import { clock } from './dom';
import { eraTodo, nextStep, todoLine } from './era-coach';
import { nextEra } from './flow';

export interface GoalView { n: number; total: number; title: string; html: string; progress: number; at: Vec2 | null }

const TITLES = ['움직이기', '캐기', '맡기기', '벼림터 짓기', '도구 만들기', '무기 들기', '싸우기', '기술 배우기', '땅 넓히기', '시대 열기'];
const WALK = 14, LOAD = 12, BLOWS = 5;
const k = (...keys: string[]) => keys.map(x => `<kbd>${x}</kbd>`).join('');

/** 직접 해내면 하나씩 넘어가는 안내. 상태를 읽기만 하고 바꾸지 않는다. */
export class Guide {
  step = 0;
  private walked = 0;
  private stored = false;
  private loaded = false;
  private blows = 0;
  private dodged = false;
  private lastAct = -1;
  private before = new Set<number>();
  private techs = 0;
  private era = 0;
  private lastPos: Vec2 | null = null;
  private lastLoad = 0;

  /** 처음부터 다시. 이미 해 둔 일은 세지 않는다. */
  restart(state: GameState, civId = 0): void {
    this.step = 0; this.walked = 0; this.stored = this.loaded = this.dodged = false; this.blows = 0; this.lastPos = null; this.lastLoad = 0; this.lastAct = -1;
    this.before = new Set(state.buildings.filter(b => b.type !== 'workshop').map(b => b.id));
    this.techs = state.civs[civId].techs.length; this.era = state.civs[civId].era;
  }
  get finished(): boolean { return this.step >= TITLES.length; }

  /** 이번에 목표를 해냈으면 그 이름을 돌려준다. */
  update(state: GameState, hero: Unit): string | null {
    const moved = this.lastPos ? dist(this.lastPos, hero.pos) : 0;
    this.lastPos = { ...hero.pos };
    // 밀려난 것과 화톳마루에서 다시 일어날 때의 순간 이동은 뺀다.
    if (moved < 3 && (hero.hero?.dir.x || hero.hero?.dir.z)) this.walked += moved;
    const load = hero.carry?.amount ?? 0;
    if (load >= LOAD) this.loaded = true;
    if (!hero.carry && this.lastLoad >= 1 && hero.activity !== 'down') this.stored = true;
    this.lastLoad = load;
    if (hero.act && hero.act.at !== this.lastAct) { this.lastAct = hero.act.at; if (hero.act.kind === 'swing' || hero.act.kind === 'skill') this.blows += this.step === 6 ? 1 : 0; if (hero.act.kind === 'dodge' && this.step === 6) this.dodged = true; }
    if (this.finished || !this.done(state, hero)) return null;
    return TITLES[this.step++];
  }

  private done(state: GameState, u: Unit): boolean {
    const c = state.civs[u.civId];
    switch (this.step) {
      case 0: return this.walked >= WALK;
      case 1: return this.loaded;
      case 2: return this.stored;
      case 3: return this.mine(state, u.civId, 'workshop').some(b => b.progress >= 1);
      case 4: return this.owns(u, ['axe', 'pick', 'hammer']);
      case 5: return this.owns(u, ['weapon']);
      case 6: return this.blows >= BLOWS && this.dodged;
      case 7: return c.techs.length > this.techs;
      case 8: return this.mine(state, u.civId, 'outpost').some(b => b.progress >= 1);
      default: return c.era > this.era || nextEra(c) === null;
    }
  }
  private owns(u: Unit, slots: string[]): boolean { return slots.some(s => u.gear[s as 'axe']) || [...u.bag, ...(u.spare?.weapon ? [u.spare.weapon] : [])].some(g => slots.includes(ITEMS[g.item].slot)); }
  private mine(state: GameState, civId: number, type: BuildingType): Building[] {
    return state.buildings.filter(b => b.civId === civId && b.type === type && !this.before.has(b.id));
  }

  view(state: GameState, u: Unit): GoalView | null {
    if (this.finished) return null;
    const v: GoalView = { n: this.step + 1, total: TITLES.length, title: TITLES[this.step], html: '', progress: 0, at: null }, c = state.civs[u.civId];
    const hall = state.buildings.find(b => b.civId === u.civId && b.type === 'hall')?.pos ?? null, shop = state.buildings.find(b => b.civId === u.civId && b.type === 'workshop' && b.progress >= 1)?.pos ?? null;
    switch (this.step) {
      case 0: v.html = `${k('W', 'A', 'S', 'D')}로 걷고 마우스로 둘러보세요. ${k('Shift')}를 누르면 달립니다`; v.progress = this.walked / WALK; break;
      case 1:
        v.progress = (u.carry?.amount ?? 0) / LOAD; v.at = nearest(state.nodes, u.pos, Infinity, n => n.kind === 'wood')?.pos ?? null;
        v.html = u.activity === 'gather' ? `막대가 끝에 닿을 때 ${k('클릭')}하면 박자가 이어져 더 빨리 캡니다` : `나무 곁에 서서 ${k('E')}를 누르고 계세요`;
        break;
      case 2: v.html = '화톳마루 곁으로 가면 저절로 맡깁니다'; v.at = hall; break;
      case 3: this.site(state, u, v, 'workshop', '벼림터를 고르고 우리 땅에 놓으세요. 나무와 돌이 듭니다'); break;
      case 4: case 5: v.at = shop; v.html = shop ? `벼림터 곁에서 ${k('F')}를 눌러 ${this.step === 4 ? '<b>도구</b> 탭에서 도끼나 곡괭이를' : '<b>무기</b> 탭에서 무기를'} 만드세요. ${k('I')} 가방에서 바꿔 듭니다` : '벼림터를 먼저 지으세요'; break;
      case 6: v.progress = Math.min(BLOWS, this.blows) / (BLOWS + 1) + (this.dodged ? 1 / (BLOWS + 1) : 0); v.html = `${k('왼쪽 클릭')}으로 ${BLOWS}번 휘두르고 ${k('Space')}로 피해 보세요. ${k('오른쪽')}은 막기나 겨누기, ${k('1')}은 ${JOBS[u.job].name} 스킬, ${k('7')}은 돌던지기입니다`; break;
      case 7: {
        const learn = eraTodo(state, c)?.learn;
        v.html = learn?.wait ? `지식은 저절로 쌓입니다. ${clock(learn.wait)} 뒤에 ${k('T')}에서 첫 기술을 배울 수 있습니다` : `지식이 모였습니다. ${k('T')}를 눌러 밝게 빛나는 기술 하나를 배우세요`;
        v.progress = learn ? Math.min(1, c.knowledge / learn.price) : 1; break;
      }
      case 8: this.site(state, u, v, 'outpost', '<b>봉화대</b>를 골라 영토 가장자리에 놓으세요'); break;
      default: {
        const t = eraTodo(state, c);
        if (t) { v.html = `${t.ready ? '' : `<span class="toward">${todoLine(t)}</span>`}${nextStep(state, c, t)}`; v.progress = t.part; }
      }
    }
    return v;
  }
  private site(state: GameState, u: Unit, v: GoalView, type: BuildingType, pick: string): void {
    const site = this.mine(state, u.civId, type)[0];
    if (!site) { v.html = `${k('B')}를 눌러 ${pick}`; return; }
    v.html = `공사장 곁에서 ${k('E')}를 누르고 있으면 지어집니다`; v.at = site.pos; v.progress = 0.15 + site.progress * 0.85;
  }
}
