import { defineConfig } from 'vitest/config';

// 나눠서 작업하는 세션의 폴더(.claude/worktrees)는 이 폴더의 테스트와 감시에서 뺀다.
export default defineConfig({
  test: { testTimeout: 30_000, include: ['tests/**/*.test.ts', 'src/**/*.test.ts'] },
  server: { watch: { ignored: ['**/.claude/worktrees/**'] } },
  build: { chunkSizeWarningLimit: 900 },
});
