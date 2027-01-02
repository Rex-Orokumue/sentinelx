import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'
import { assertNotProduction } from './lib/ops/production-guard.mjs'

assertNotProduction('tests')

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: {
    // Mirror the tsconfig "@/*" path alias so tests resolve imports like the app.
    alias: {
      '@': fileURLToPath(new URL('.', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['**/*.test.ts'],
    // Linked git worktrees under .claude/ carry their own copy of the suite;
    // without this every test there is collected and counted twice. Same for
    // .worktrees/.
    exclude: ['**/node_modules/**', '**/.claude/**', '**/.worktrees/**'],
  },
})
