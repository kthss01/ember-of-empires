import { build, type Rollup } from 'vite';

type Rules = Pick<typeof import('../src/sim/step'), 'step'> & Pick<typeof import('../src/sim/world'), 'createGame'>;

/**
 * 규칙 코드를 한 파일로 묶어 불러온다. 테스트 도구는 파일 사이의 함수 호출을 하나씩 감싸서
 * 60분짜리 판이 서너 배 느려지므로, 긴 판만 실제 빌드와 같은 방식으로 돌린다.
 */
export async function loadRules(): Promise<Rules> {
  const src = decodeURIComponent(new URL('../src/sim/', import.meta.url).pathname).replace(/^\/(?=[A-Za-z]:)/, ''), id = '\0rules';
  const out = await build({
    configFile: false, logLevel: 'silent',
    build: { write: false, minify: false, target: 'esnext', rollupOptions: { input: 'rules', preserveEntrySignatures: 'strict', output: { format: 'es' } } },
    plugins: [{
      name: 'rules', resolveId: s => (s === 'rules' ? id : null),
      load: s => (s === id ? `export { step } from '${src}step.ts'; export { createGame } from '${src}world.ts';` : null),
    }],
  });
  const { code } = ((Array.isArray(out) ? out[0] : out) as Rollup.RollupOutput).output[0];
  return import(/* @vite-ignore */ `data:text/javascript,${encodeURIComponent(code)}`);
}
