import { cardSkill, JOB_RANK, jobShare, nearHall, SIDE, sideOf } from '../sim/cards';
import { HERO, JOBS, MASTERY } from '../sim/config';
import { SKILL_LEVEL, SKILLS, skillsFor, WEAPONS } from '../sim/items';
import { buildRate, carryMax, damageOf, deliverRate, forgeHelp, gatherRate, level, thrift, weaponOf } from '../sim/stats';
import type { GameState, Job, SkillId, Unit } from '../sim/types';
import { jobsOf, type Tools } from './cards-window';
import { jobIcon, skillIcon, uiIcon } from './icons';
import { masteryView } from './read';

/** 이 직업의 솜씨가 늘리는 값들. 셈은 stats.ts가 한다. */
function craftOf(s: GameState, u: Unit, job: Job): [string, string][] {
  const base: Unit = { ...u, job: job === 'gatherer' ? 'builder' : 'gatherer', cards: u.cards && { ...u.cards, side: null } }, up = (f: (x: Unit) => number) => `+${Math.round((f(u) / f(base) - 1) * 100)}%`;
  switch (job) {
    case 'gatherer': return [['캐기', up(x => gatherRate(s, x, 'wood'))], ['드는 양', `${carryMax(s, u)}`]];
    case 'builder': return [['짓기', up(x => buildRate(s, x))], ['자재 나르기', up(x => deliverRate(s, x))]];
    case 'crafter': return [['돕는 가공', up(forgeHelp)], ['아끼는 재료', `${Math.round(thrift(u) * 100)}%`]];
    default: return [['피해', up(x => damageOf(s, x))]];
  }
}
/** 그 단계에 새로 열리는 것 */
function opens(n: number): string[] {
  const k = SKILL_LEVEL.indexOf(n), out: string[] = [];
  if (k >= 0) out.push(`${k + 1}번 스킬`);
  if (JOB_RANK.includes(n) && n > 1) out.push('카드 칸');
  if (n === SIDE.main) out.push('부직업');
  return out.length ? out : ['카드 칸'];
}
/** 직업 단계가 올랐을 때 알릴 말: 앞뒤로 바뀐 값과 새로 열린 것 */
export function rankNews(s: GameState, u: Unit, job: Job, n: number): string {
  const before: Unit = { ...u, mastery: { ...u.mastery, [job]: MASTERY[n - 2] ?? 0 } }, a = craftOf(s, before, job), z = craftOf(s, u, job), out: string[] = [];
  if (jobShare(u, job)) for (const [i, [name, v]] of z.entries()) if (a[i][1] !== v) out.push(`${name} ${a[i][1]} → ${v}`);
  const k = SKILL_LEVEL.indexOf(n);
  if (k >= 0) out.push(`새 스킬 ${SKILLS[skillsFor(job, weaponOf(u))[k]].name}`);
  if (JOB_RANK.includes(n)) out.push('직업 카드 칸이 열렸습니다 (K)');
  if (n === SIDE.main) out.push('부직업을 둘 수 있습니다 (J)');
  return out.join(' · ') || '솜씨가 늘었습니다';
}

export function jobsHtml(s: GameState, u: Unit, t: Tools): string {
  const near = nearHall(s, u) || s.mode === 'duel', side = sideOf(u), wait = Math.max(0, (u.cards?.swapAt ?? 0) - s.time), busy = s.time - u.foughtAt < HERO.calm, maySide = level(u) >= SIDE.main;
  const top = side ? `<div class="row sidebar"><p><b>${JOBS[u.job].name}</b> + <b>${JOBS[side].name}</b> <span class="dim">부직업의 솜씨는 절반만 붙습니다. 맞바꾸기는 들에서도 됩니다.</span></p>${t.btn(`<kbd>H</kbd> ${wait > 0 ? `${Math.ceil(wait)}초 뒤 맞바꾸기` : `${JOBS[side].name}${side === 'crafter' ? '으로' : '로'} 맞바꾸기`}`, () => t.send({ type: 'swapJob', unitId: u.id }), { off: wait > 0 || busy, cls: 'go' })}</div>`
    : `<p class="dim">${maySide ? `${SIDE.side}단계가 넘은 다른 직업 하나를 부직업으로 둘 수 있습니다. 솜씨가 절반 붙고, 들에서도 맞바꿉니다.` : `지금 직업이 ${SIDE.main}단계가 되면 부직업을 둘 수 있습니다.`}</p>`;
  return `<p class="dim">${near ? '직업은 언제든 바꿀 수 있고, 쌓은 숙련은 그대로 남습니다.' : '직업과 부직업은 화톳마루 가까이에서 바꿉니다.'}</p>${top}<div class="jobs">${jobsOf.map((j, i) => {
    const m = masteryView(u, j), on = u.job === j, second = side === j, skills = skillsFor(j, weaponOf(u)).map((base, k): SkillId => (on ? cardSkill(u, k) : undefined) ?? base);
    const steps = MASTERY.map((_, k) => `<li class="${k < m.level ? 'done' : ''}${k === m.level ? ' next' : ''}"><i></i><span>${k + 1}</span><small>${opens(k + 1).join('<br>')}</small></li>`).join('');
    const values = on || second ? `<dl class="worth">${craftOf(s, u, j).map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>` : '';
    return `<article class="${on ? 'now' : second ? 'second' : ''}">${jobIcon(j)}<h3>${JOBS[j].name} <small>${m.level}단계${second ? ' · 부직업' : ''}</small></h3><ol class="ranks">${steps}</ol><div class="meter"><span>숙련</span><div><i style="width:${(m.part * 100).toFixed(1)}%"></i></div><b>${m.left ? `${m.left} 남음` : '끝까지 익힘'}</b></div>${values || `<p>${JOBS[j].desc}</p>`}<ul>${skills.map((x, k) => `<li class="${m.level < SKILL_LEVEL[k] ? 'off' : ''}">${skillIcon(x)}<span><b>${SKILLS[x].name}</b><small>${m.level < SKILL_LEVEL[k] ? `${SKILL_LEVEL[k]}단계부터` : SKILLS[x].desc}</small></span></li>`).join('')}</ul>
      <div class="pickjob">${on ? '<span class="badge">지금 직업</span>' : t.btn(near ? '이 직업으로' : `${uiIcon('lock')}화톳마루에서`, () => t.send({ type: 'setJob', unitId: u.id, job: j }), { off: !near || busy, n: i + 1, cls: near ? 'go' : '' })}${second ? t.btn('부직업 그만두기', () => t.send({ type: 'sideJob', unitId: u.id, job: null }), { off: !near || busy }) : !on && maySide && m.level >= SIDE.side ? t.btn('부직업으로', () => t.send({ type: 'sideJob', unitId: u.id, job: j }), { off: !near || busy }) : ''}</div></article>`;
  }).join('')}</div>${u.job === 'soldier' ? '' : `<p class="dim">전사의 스킬은 든 무기(${WEAPONS[weaponOf(u)].name})에 따라 바뀝니다.</p>`}`;
}
