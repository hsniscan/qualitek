import { defineConfig } from 'vitest/config'

// Coverage over both suites (unit and database), so it needs PostgreSQL: `pnpm --filter
// @qualitek/api test:coverage`.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
    coverage: {
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/test-support/**', 'src/main.ts'],
    },
  },
})
