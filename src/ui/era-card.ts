import './era.css';
import { BUILDINGS, ERA_NAMES, FACTIONS } from '../sim/config';
import { GOOD_NAMES, RECIPES } from '../sim/goods';
import { ITEMS } from '../sim/items';
import { TECHS } from '../sim/techs';
import type { BuildingType, Era, FactionId, GameState, Good, TechId } from '../sim/types';
import { el, set } from './dom';
import { emblemSvg } from './emblem-svg';
import { ERA_LIST } from './flow';
import { buildingIcon, itemIcon, techIcon } from './icons';
import { josa } from './read';

/** 시대마다 한마디. 아직 없는 시대는 적지 않는다. */
const LINES: Partial<Record<number, string>> = { 1: '벽돌과 청동으로 터를 잡습니다', 2: '쇠와 화약, 길로 이어진 나라가 됩니다', 3: '석탄을 때고 기계를 돌립니다', 4: '번개를 불로 씁니다' };

const few = (names: string[], n = 3): string => names.slice(0, n).join(', ') + (names.length > n ? ` 외\u00a0${names.length - n}개` : '');
/** 이 시대에 새로 열리는 것. 규칙의 표에서 바로 읽는다. */
export function opens(era: Era): { icon: string; title: string; text: string }[] {
  const houses = (Object.keys(BUILDINGS) as BuildingType[]).filter(b => BUILDINGS[b].era === era), techs = (Object.keys(TECHS) as TechId[]).filter(t => TECHS[t].era === era);
  const arms = Object.entries(ITEMS).filter(([, i]) => i.slot === 'weapon' && i.tier === era + 1), goods = Object.values(RECIPES).filter(r => r.era === era).map(r => GOOD_NAMES[r.good as Good]);
  const out = [];
  if (houses.length) out.push({ icon: buildingIcon(houses[houses.length - 1]), title: '새 건물', text: few(houses.map(b => BUILDINGS[b].name)) });
  if (arms.length) out.push({ icon: itemIcon(arms[0][0] as Parameters<typeof itemIcon>[0]), title: '새 무기', text: few(arms.map(([, i]) => i.name)) });
  if (techs.length) out.push({ icon: techIcon(techs[0]), title: `새 기술 ${techs.length}개`, text: goods.length ? `${few(goods)} 만들기` : few(techs.map(t => TECHS[t].name)) });
  return out;
}

const STAY = 6000, BRIEF = 5000;
/** 우리가 시대를 열면 가운데 위에 이름과 새로 할 수 있는 일을, 남이 열면 한 줄 소식만 보인다. */
export class EraCard {
  readonly root = el('div', 'dawn');
  readonly brief = el('div', 'panel tidings');
  readonly light = el('div', 'daybreak');
  private until = 0;
  private briefUntil = 0;
  private lines: { faction: FactionId; title: string; text: string }[] = [];

  constructor() {
    for (const e of [this.root, this.brief]) { e.setAttribute('role', 'status'); e.hidden = true; }
    this.light.setAttribute('aria-hidden', 'true'); this.light.hidden = true;
  }
  get busy(): boolean { return !this.root.hidden; }
  /** 우리 문명이 새 시대를 열었다. */
  ours(era: Era, faction: FactionId, first: boolean, calm: boolean): void {
    const line = LINES[era];
    set(this.root, `<header>${emblemSvg(faction)}<div><small>${first ? '세상에서 처음' : '새 시대'}</small><b>${[...ERA_NAMES[era]].map((c, i) => `<i style="--i:${i}">${c}</i>`).join('')}</b>${line ? `<span>${line}</span>` : ''}</div></header><ul>${opens(era).map((o, i) => `<li style="--i:${i}">${o.icon}<div><strong>${o.title}</strong><span>${o.text}</span></div></li>`).join('')}</ul>`);
    this.root.style.setProperty('--c', FACTIONS[faction].color); this.root.classList.remove('leave');
    this.root.hidden = false; this.until = performance.now() + STAY; this.light.hidden = calm;
  }
  /** 다른 문명의 큰 소식 */
  other(faction: FactionId, title: string, text: string): void { if (this.lines.length < 4) this.lines.push({ faction, title, text }); }
  tick(now: number): void {
    if (!this.root.hidden) { this.root.classList.toggle('leave', now > this.until - 450); if (now > this.until) this.root.hidden = this.light.hidden = true; }
    if (now < this.briefUntil) return;
    const next = this.lines.shift();
    this.brief.hidden = !next;
    if (!next) return;
    this.brief.style.setProperty('--c', FACTIONS[next.faction].color);
    // 같은 자리에 잇달아 뜰 때도 다시 움직이게 새로 넣는다.
    this.brief.replaceChildren(el('div', 'line', `${emblemSvg(next.faction)}<p><b>${next.title}</b><span>${next.text}</span></p>`));
    this.briefUntil = now + BRIEF;
  }
  clear(): void { this.root.hidden = this.brief.hidden = this.light.hidden = true; this.lines = []; this.until = this.briefUntil = 0; }
}

/** 남이 시대를 열었을 때의 소식. 우리와 견주어 말한다. */
export function rivalEra(state: GameState, civId: number, mine: number, first: boolean): { title: string; text: string } {
  const c = state.civs[civId], gap = ERA_LIST.indexOf(c.era) - ERA_LIST.indexOf(state.civs[mine].era);
  return { title: `${josa(FACTIONS[c.factionId].name, '이가')} ${ERA_NAMES[c.era]} 시대를 열었습니다`, text: gap > 0 ? `${first ? '세상에서 처음입니다. ' : ''}우리보다 ${gap === 1 ? '한' : gap === 2 ? '두' : gap} 시대 앞섰습니다` : gap === 0 ? '이제 우리와 같은 시대입니다' : '아직 우리가 앞서 있습니다' };
}
