import { defineConfig } from 'vitest/config';
import { GAME_TITLE } from './src/ui/title';

// 나눠서 작업하는 세션의 폴더(.claude/worktrees)는 이 폴더의 테스트와 감시에서 뺀다.
export default defineConfig({
  plugins: [{ name: 'game-title', transformIndexHtml: { order: 'pre', handler: html => html.replace('{{GAME_TITLE}}', GAME_TITLE) } }],
  test: { testTimeout: 30_000, include: ['tests/**/*.test.ts', 'src/**/*.test.ts'] },
  server: { watch: { ignored: ['**/.claude/worktrees/**'] } },
  // 함께 묶이는 라이브러리(three.js)의 저작권 글을 licenses.md로 내보낸다.
  build: { chunkSizeWarningLimit: 900, license: { fileName: 'licenses.md' } },
});
