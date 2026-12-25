// @ts-expect-error 시험만 쓰는 node의 파일 읽기. 이 묶음에는 node의 타입을 넣지 않았다.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 창마다 따로 둔 css가 다른 창의 모양을 망가뜨리지 않게 막는다.
// 창 전용 css에서 '.era { … }'처럼 class 하나로만 적은 규칙은 온 화면에 듣는다. 그 이름을 다른 css도 쓰면 두 모양이 섞인다.

const FILES = ['src/ui', 'src/net'].flatMap(d => (readdirSync(d) as string[]).filter(f => f.endsWith('.css')).map(f => ({ name: f, text: readFileSync(`${d}/${f}`, 'utf8') as string })));
/** 여러 창이 일부러 함께 쓰는 이름. 새로 넣으려면 모든 창에서 모양이 맞는지 먼저 본다. */
const SHARED = ['check', 'win', 'hud'];

/** 괄호 밖의 쉼표로만 나눈다. */
const split = (list: string): string[] => { const out = ['']; let deep = 0; for (const c of list) { if (c === '(') deep++; if (c === ')') deep--; if (c === ',' && !deep) out.push(''); else out[out.length - 1] += c; } return out.map(s => s.trim()).filter(Boolean); };
export function selectors(css: string): string[] {
  const plain = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes\s+[\w-]+\s*\{(?:[^{}]*\{[^}]*\})*[^{}]*\}/g, '').replace(/@media[^{]*\{/g, '');
  return [...plain.matchAll(/([^{}]+)\{/g)].flatMap(m => split(m[1]));
}
/** 앞뒤 조건 없이 class 하나만 가리키는 규칙의 이름 */
const bare = (selector: string): string | undefined => /^(?:#ui )?\.([\w-]+)(?::[\w-]+(?:\([^)]*\))?|\[[^\]]*\]|::[\w-]+)*$/.exec(selector)?.[1];
export function clashes(files: { name: string; text: string }[]): string[] {
  const all = files.map(f => ({ name: f.name, list: selectors(f.text) })), out: string[] = [];
  for (const f of all) if (f.name !== 'style.css') for (const c of new Set(f.list.map(bare))) {
    if (!c || SHARED.includes(c)) continue;
    const uses = new RegExp(`\\.${c}(?![\\w-])`);
    for (const o of all) if (o !== f) { const hit = o.list.find(s => uses.test(s)); if (hit) out.push(`${f.name}의 .${c} ↔ ${o.name}의 ${hit}`); }
  }
  return out;
}

describe('화면 모양', () => {
  it('창 전용 css의 이름이 다른 css와 겹치지 않는다', () => { expect(FILES.length).toBeGreaterThan(8); expect(FILES.every(f => f.text.length > 100)).toBe(true); expect(clashes(FILES)).toEqual([]); });
  it('기술 창과 승리 창을 망가뜨린 겹침을 잡아낸다', () => {
    const style = { name: 'style.css', text: '.era { display: grid; } .race.me { color: red; }' };
    expect(clashes([style, { name: 'bag.css', text: '@media (min-width: 1px) { .era { height: 2.8rem; } } .me { min-height: 14rem; }' }])).toHaveLength(2);
    expect(clashes([style, { name: 'bag.css', text: '.lookcard .era { height: 2.8rem; } .doll .me { min-height: 14rem; }' }])).toEqual([]);
  });
  it('괄호와 따옴표의 짝이 맞는다', () => { for (const f of FILES) { const t = f.text.replace(/\/\*[\s\S]*?\*\//g, ''); expect(t.split('{').length, f.name).toBe(t.split('}').length); expect(t.split('(').length, f.name).toBe(t.split(')').length); } });
});
