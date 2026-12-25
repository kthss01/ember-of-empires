import { ROCKET, today, WORLD_FEAST, YARD, yardProblem } from '../src/sim/finale';
import { applyCommand } from '../src/sim/step';
import { OBSERVE } from '../src/sim/victory';
import { knows } from '../src/sim/techs';
import type { BuildingType, ResourceKind } from '../src/sim/types';
import { dist } from '../src/sim/util';
import { hall } from './helpers';
import { Player } from './player';

export type Goal = 'culture' | 'science' | 'land';
/** 살림을 부지런히 꾸리는 한 사람의 순서. 도착점(goal)에 따라 마지막 시대에 하는 일이 다르다. */
export function play(p: Player, goal: Goal): void {
  // 창고는 숲 곁에, 채굴장은 돌 곁에, 첫 봉화대는 지도 가운데 쪽에 둔다.
  const h = hall(p.s, p.civ.id).pos;
  /** 그 자원이 가장 많이 모인 곳. 같으면 집에서 가까운 곳 */
  const by = (kind: ResourceKind) => { const near = p.s.nodes.filter(n => n.kind === kind && dist(n.pos, h) < 40), worth = (n: (typeof near)[number]) => near.filter(m => dist(m.pos, n.pos) < 12).length - dist(n.pos, h) * 0.15; return near.reduce((a, b) => (worth(b) > worth(a) ? b : a)).pos; };
  const count = (t: BuildingType) => p.s.buildings.filter(b => b.civId === p.civ.id && b.type === t && b.progress >= 1).length;
  p.wants = ['knap', 'frame', 'cord', 'fire'];
  p.build('workshop'); p.craft('axe1', 'pick1'); p.mark('돌도구');
  p.build('storehouse', by('wood')); p.craft('blade1', 'hammer1');
  p.build('cookfire'); p.cook();
  p.build('house'); p.build('farm'); p.build('outpost', { x: h.x * 0.72, z: h.z * 0.72 });
  p.craft('head1', 'body1', 'feet1'); p.mark('첫불 장비');
  p.build('outpost'); p.build('house'); p.cook(); p.build('outpost');
  p.advance(() => p.gather('wood', 40) && p.gather('stone', 40));
  // 돌터
  p.wants = ['kiln', 'writing', 'mining', 'bronze', 'wheel', 'trade'];
  const until = (t: Parameters<typeof knows>[1]) => { while (!p.over && !knows(p.civ, t)) { p.gather('wood', 30); p.gather('stone', 30); } };
  until('kiln'); p.cook(); p.ensure({ brick: 20, plank: 20 });
  until('writing'); p.build('academy'); p.cook(); until('mining'); p.build('mine', by('stone'));
  if (goal === 'land') { p.build('outpost'); p.build('outpost'); }
  until('bronze'); p.craft('pick2', 'axe2', 'blade2'); p.mark('청동 도구');
  p.cook(); p.craft('body2', 'head2', 'feet2'); p.mark('청동 장비');
  if (goal === 'culture') { p.build('monument'); p.build('monument'); }
  if (goal === 'science') p.build('academy');
  if (goal === 'land') { p.build('outpost'); p.build('outpost'); }
  p.advance(() => p.gather('wood', 40) && p.gather('stone', 40));
  // 큰길
  p.cook(4);
  const busy = () => p.gather('wood', 40) && p.gather('stone', 40);
  if (goal === 'culture') {
    p.wants = ['arts', 'ironwork', 'calendar', 'drill']; until('arts'); p.build('stage'); p.build('wonder'); feasts(p);
    p.build('academy'); p.build('archive'); feasts(p); p.build('monument');
    until('ironwork'); p.craft('pick3', 'blade3'); p.mark('강철 도구');
  } else if (goal === 'science') {
    p.wants = ['ironwork', 'calendar', 'gunpowder', 'drill']; until('ironwork'); p.craft('pick3'); p.mark('강철 도구');
    until('calendar'); p.build('observatory'); stars(p);
  } else {
    p.wants = ['ironwork', 'drill', 'siegecraft', 'arts'];
    while (!p.over && p.build('outpost')) { p.mark(`봉화대 ${count('outpost')}`); if (count('outpost') % 3 === 0) p.cook(); }
    until('ironwork'); p.craft('pick3'); p.mark('강철 도구');
    for (let i = 0; i < 10 && !p.over; i++) { p.upgrade('outpost'); p.mark(`봉화대 올리기 ${i + 1}`); if (i % 5 === 4) p.cook(); }
  }
  p.advance(() => { if (goal === 'science') stars(p); if (goal === 'culture') feasts(p); return busy(); });
  // 굴뚝
  p.wants = goal === 'land' ? ['rail', 'steam', 'press', 'assembly'] : ['steam', 'press', 'assembly', 'rail']; p.cook(4);
  if (goal === 'land') { p.build('academy'); for (let i = 0; i < 8 && !p.over; i++) { p.build('outpost'); p.upgrade('outpost'); if (i % 5 === 4) p.cook(); } }
  if (goal === 'culture') { p.build('academy'); p.build('stage'); feasts(p); p.build('garden'); p.build('monument'); feasts(p); }
  if (goal === 'science') { p.build('academy'); stars(p); }
  until('steam');
  p.advance(() => { if (goal === 'science') stars(p); if (goal === 'culture') feasts(p); return busy(); });
  // 번갯불
  p.wants = goal === 'culture' ? ['broadcast', 'electric'] : ['rocketry', 'drilling', 'electric']; p.cook(4);
  if (goal === 'land') { p.wants = ['electric']; until('electric'); p.mark('전기'); }
  else if (goal === 'culture') {
    until('electric'); p.ensure(WORLD_FEAST);
    while (!p.over && p.civ.feastHold === undefined) { if (!applyCommand(p.s, { type: 'worldFeast', civId: p.civ.id })) p.mark('온누리 잔치'); else { feasts(p); if (p.ensure(WORLD_FEAST)) p.gather('wood', 20); } }
  } else {
    until('rocketry'); p.build('launchpad'); const pad = () => p.s.buildings.find(b => b.type === 'launchpad' && b.civId === p.civ.id && b.progress >= 1);
    while (!p.over && pad() && (p.civ.rocket?.parts ?? 0) < ROCKET.length) {
      const n = p.civ.rocket?.parts ?? 0; if (n === 2) until('drilling'); if (n === 3) until('electric'); if (n === 4) stars(p);
      if (!p.civ.rocket?.paid && !p.ensure(ROCKET[n].cost)) { p.wait(5); continue; }
      p.visit(pad()!); for (let i = 0; i < 2400 && !p.over && (p.civ.rocket?.parts ?? 0) === n; i++) p.tick({ work: true });
      p.mark(`부품 ${p.civ.rocket?.parts}`);
    }
    if (!applyCommand(p.s, { type: 'launch', civId: p.civ.id })) p.mark('발사 준비');
  }
  while (!p.over) { p.cook(1); p.gather('food', 40); p.gather('wood', 40); }
}
/** 오늘의 마당 잔치를 연다. */
function feasts(p: Player): void {
  const yard = p.s.buildings.find(b => b.type === 'stage' && b.civId === p.civ.id && b.progress >= 1);
  if (!yard || (p.civ.yard && p.civ.yard.day >= today(p.s.time)) || !p.ensure(YARD.cost)) return;
  p.visit(yard); for (let i = 0; i < 700 && !p.over && !yardProblem(p.s, p.civ.id); i++) p.tick({ work: true });
}
/** 다음 단계의 재료를 넣고 한 단계를 읽는다. 이미 읽는 중이면 그대로 둔다. */
function stars(p: Player): void {
  const tower = () => p.s.buildings.find(b => b.type === 'observatory' && b.civId === p.civ.id && b.progress >= 1);
  if (p.over || !tower() || p.civ.observation >= 1) return;
  if (p.civ.observation >= p.civ.starStage / OBSERVE.length - 1e-9 && !p.ensure(OBSERVE[p.civ.starStage].cost)) return;
  p.visit(tower()!);
  for (let i = 0; i < 300; i++) p.tick({ work: true });
  p.mark(`별 ${p.civ.starStage}`);
}
