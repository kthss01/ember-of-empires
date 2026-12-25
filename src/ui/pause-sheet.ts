import { button, el } from './dom';
import type { HudActions } from './hud';
import { RANGES, type Settings } from './settings';
import { Sheet } from './sheet';

type Num = keyof typeof RANGES;
type Flag = Exclude<keyof Settings, Num>;
export const KEY_HELP: [string, [string, string][]][] = [
  ['움직이기', [['W A S D', '걷기'], ['Shift', '달리기'], ['Space', '피하기'], ['마우스', '둘러보기'], ['휠', '거리'], ['`', '마우스 놓기, 잡기'], ['H', '부직업과 맞바꾸기']]],
  ['싸우기', [['왼쪽', '공격. 활은 눌렀다 놓기'], ['오른쪽', '막기, 활과 총은 겨누기'], ['1 2 3', '스킬'], ['4 ~ 7', '빠른 칸(물약, 음식, 수류탄, 돌)'], ['7', '돌던지기. 누르고 있으면 겨누고, 놓으면 던지기'], ['Q', '무기 바꿔 들기'], ['R', '총알 채우기']]],
  ['탈것', [['R', '타기, 내리기. 적의 빈 탈것은 누르고 있으면 빼앗기'], ['왼쪽', '치기, 쏘기'], ['Q', '함께 탔을 때 자리 바꾸기'], ['F', '대포 걸기, 떼기']]],
  ['일하기', [['E 누르고', '캐기, 짓기, 고치기, 거두기'], ['왼쪽, F', '일하는 중: 박자'], ['F', '가까운 건물 열기'], ['B', '짓기'], ['R', '놓는 중: 돌리기'], ['Shift+왼쪽', '놓는 중: 이어 놓기']]],
  ['창', [['I', '가방과 장비'], ['K', '카드'], ['T', '기술과 시대'], ['J', '직업'], ['L', '승리'], ['M', '지도'], ['Y', '자원 모두 보기'], ['Esc', '닫기, 취소']]],
  ['용병과 주민', [['Z', '조 고르기'], ['X', '가리킨 곳으로'], ['C', '따라와'], ['V', '알아서 해'], ['U', '주민에게 다음 명령']]],
  ['그 밖', [['P', '멈춤'], ['G', '처음 안내'], ['N', '소리']]],
];

/** 멈춤 화면: 설정과 키 안내 */
export class PauseSheet extends Sheet {
  private inputs: Partial<Record<keyof Settings, HTMLInputElement[]>> = {};
  private title: HTMLElement;
  private shut: HTMLElement;
  constructor(private act: HudActions) {
    const box = el('div', 'card pause');
    super(box, '잠시 멈춤', '.go');
    const head = el('div', 'row', '<h2>잠시 멈춤</h2>'), body = el('div', 'cols'), set = el('section', 'options');
    const keys = el('section', 'keys', KEY_HELP.map(([name, list]) => `<div><h3>${name}</h3><dl>${list.map(([k, t]) => `<div><dt><kbd>${k}</kbd></dt><dd>${t}</dd></div>`).join('')}</dl></div>`).join(''));
    this.title = head.querySelector('h2')!; this.shut = button('<kbd>P</kbd> <span>계속하기</span>', () => act.togglePause(false), 'go');
    head.append(this.shut);
    set.append(el('h3', '', '조작'), this.range('sens', '마우스 감도'), this.range('aimSens', '겨눌 때 감도'), this.check('lock', '마우스를 화면에 붙잡기'), this.check('invert', '위아래 뒤집기'), this.check('assist', '근접 공격이 앞의 적을 향하게'), this.check('autoWork', 'E를 톡 눌러도 계속 일하기'),
      el('h3', '', '화면'), this.range('shake', '화면 흔들림'), this.check('stall', '맞는 순간 멈칫'), this.check('shadows', '그림자'), this.check('guide', '처음 안내'),
      el('h3', '', '소리'), this.check('sound', '소리 켜기'), this.range('music', '음악'), this.range('sfx', '효과음'), this.range('nature', '자연 소리'),
      button('안내 처음부터 다시 보기', () => { act.restartGuide(); act.togglePause(false); }));
    body.append(set, keys); box.append(head, body);
  }
  /** 시작 화면에서 열면 '잠시 멈춤'이 아니라 설정이다. */
  name(title: string, shut: string): void { this.title.textContent = title; this.shut.querySelector('span')!.textContent = shut; }
  private range(key: Num, name: string): HTMLElement {
    const label = el('label', 'option', `<span>${name}</span>`), input = el('input'), [min, max] = RANGES[key];
    Object.assign(input, { type: 'range', min: String(min), max: String(max), step: '0.05' });
    input.addEventListener('input', () => this.act.change({ [key]: Number(input.value) }));
    label.append(input, el('output')); (this.inputs[key] ??= []).push(input);
    return label;
  }
  check(key: Flag, name: string): HTMLElement {
    const label = el('label', 'option check'), input = el('input');
    input.type = 'checkbox';
    input.addEventListener('change', () => this.act.change({ [key]: input.checked }));
    label.append(input, el('span', '', name)); (this.inputs[key] ??= []).push(input);
    return label;
  }
  /** 바뀐 설정을 모든 조절 장치에 되비춘다. */
  show(s: Settings): void {
    for (const [key, list] of Object.entries(this.inputs) as [keyof Settings, HTMLInputElement[]][]) for (const i of list) {
      const v = s[key];
      if (typeof v === 'boolean') i.checked = v;
      else { i.value = String(v); i.nextElementSibling!.textContent = `${Math.round(v * 100)}%`; }
    }
  }
}
