import './end.css';
import { ERA_NAMES, FACTIONS, SIEGE } from '../sim/config';
import { tileShare } from '../sim/territory';
import type { Civ, GameState } from '../sim/types';
import { civCount, landGoal, victories } from '../sim/victory';
import type { Chronicle } from './chronicle';
import { button, clock, el } from './dom';
import { emblemSvg } from './emblem-svg';

const W = 640, H = 170, PAD = { l: 34, r: 12, t: 12, b: 20 };
/** 땅의 넓이가 어떻게 바뀌었는지. 붉은 띠는 공방전, 점은 시대를 연 때 */
function landChart(state: GameState, log: Chronicle): string {
  const end = Math.max(60, state.time), civs = state.civs.filter(c => !c.wild), goal = landGoal(0, civCount(state)), top = Math.max(goal, ...civs.flatMap(c => log.shares.get(c.id) ?? [])) * 1.08;
  const x = (t: number) => PAD.l + (t / end) * (W - PAD.l - PAD.r), y = (v: number) => H - PAD.b - (v / top) * (H - PAD.t - PAD.b), step = end > 2400 ? 600 : end > 900 ? 300 : end > 240 ? 60 : 30;
  const wars = SIEGE.starts.filter(t => t < end).map(t => `<rect class="war" x="${x(t).toFixed(1)}" y="${PAD.t}" width="${(x(Math.min(end, t + SIEGE.length)) - x(t)).toFixed(1)}" height="${H - PAD.t - PAD.b}"/>`).join('');
  const marks = Array.from({ length: Math.floor(end / step) + 1 }, (_, i) => `<text x="${x(i * step).toFixed(1)}" y="${H - 5}">${end < 240 ? `${i * step}초` : `${(i * step) / 60}분`}</text>`).join('');
  const lines = civs.map(c => {
    const list = log.shares.get(c.id) ?? [], color = FACTIONS[c.factionId].color, at = (t: number) => { let i = log.times.findIndex(v => v >= t); if (i < 0) i = list.length - 1; return list[i] ?? 0; };
    return `<path class="line" style="stroke:${color}" d="${list.map((v, i) => `${i ? 'L' : 'M'}${x(log.times[i]).toFixed(1)} ${y(v).toFixed(1)}`).join('')}"/>${log.eras.filter(e => e.civId === c.id).map(e => `<g transform="translate(${x(e.time).toFixed(1)} ${y(at(e.time)).toFixed(1)})"><path class="era" style="fill:${color}" d="M0-5 5 0 0 5-5 0Z"/><text class="tag" y="-9">${ERA_NAMES[e.era]}</text></g>`).join('')}`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="시간에 따른 문명마다의 땅 넓이">${wars}<path class="goal-line" d="M${PAD.l} ${y(goal).toFixed(1)}H${W - PAD.r}"/><text class="left" x="${PAD.l - 5}" y="${(y(goal) + 4).toFixed(1)}">${Math.round(goal * 100)}%</text><text class="left" x="${PAD.l - 5}" y="${(y(0) + 4).toFixed(1)}">0</text><path class="base" d="M${PAD.l} ${y(0).toFixed(1)}H${W - PAD.r}"/>${lines}${marks}</svg>`;
}

/** 한 판이 끝난 뒤: 누가 어떻게 이겼는지, 두 문명이 어떻게 달랐는지 */
export function endScreen(state: GameState, civId: number, log: Chronicle, act: { again(): void; home(): void; /** 여럿이 한 문명일 때 나의 몸 */ heroId?: number; /** 다시 하기 단추의 글 */ label?: string }): HTMLElement {
  const won = state.winner === civId, me = state.civs[civId], first = state.civs[state.winner ?? civId], foes = state.civs.filter(c => !c.wild && c.id !== civId), all = [me, ...foes], hero = state.units.find(u => (act.heroId === undefined ? u.civId === civId && u.hero : u.id === act.heroId));
  const pct = (v: number) => `${Math.round(v * 100)}%`, near = victories(state, civId).sort((a, b) => b.share - a.share)[0], built = (c: Civ) => state.buildings.filter(b => b.civId === c.id && b.progress >= 1).length;
  const rows: [string, (c: Civ) => string][] = [['시대', c => ERA_NAMES[c.era]], ['땅', c => pct(tileShare(state, c.id))], ['배운 기술', c => String(c.techs.length)], ['서 있는 건물', c => String(built(c))], ['쌓은 문화', c => String(Math.floor(c.culture))], ['쓰러뜨린 적', c => String(c.deeds.kills)], ['몰아낸 야영지', c => String(c.deeds.camps)]];
  const mine: [string, string][] = [['걸린 시간', clock(state.time)], ['캔 자원', String(Math.round(me.deeds.mined))], ['만든 장비', String(me.deeds.crafted)], ['쓰러진 횟수', String(hero?.deaths ?? 0)]];
  const root = el('div', `ending${won ? ' won' : ''}`), box = el('section', 'result');
  root.style.setProperty('--c', FACTIONS[first.factionId].color);
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', won ? '승리' : '패배');
  box.innerHTML = `<header>${emblemSvg(first.factionId)}<div><h1>${won ? '승리' : '패배'}</h1><p><b>${FACTIONS[first.factionId].name}</b> ${state.winReason}</p>${!won && near && near.share > 0.05 ? `<p class="dim">우리가 가장 가까웠던 승리는 ${near.name}입니다 (${pct(Math.min(0.99, near.share))})</p>` : ''}</div></header>
    <div class="panel story"><div class="row"><h3>땅의 흐름</h3><span class="dim">붉은 띠는 공방전, 마름모는 새 시대</span></div>${landChart(state, log)}</div>
    <div class="panel versus"><table><thead><tr><th></th>${all.map(c => `<th scope="col"><i style="background:${FACTIONS[c.factionId].color}"></i>${FACTIONS[c.factionId].name}${c.id === civId ? ' (나)' : ''}</th>`).join('')}</tr></thead><tbody>${rows.map(([name, read]) => `<tr><th scope="row">${name}</th>${all.map(c => `<td>${read(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
    <dl>${mine.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl></div>`;
  const foot = el('footer', 'row'), again = button(act.label ?? '같은 문명으로 다시', act.again, 'go');
  foot.append(button('처음 화면으로', act.home), again); box.append(foot); root.append(box);
  queueMicrotask(() => again.focus({ preventScroll: true }));
  return root;
}
