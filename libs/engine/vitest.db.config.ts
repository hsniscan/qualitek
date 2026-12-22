import { defineConfig } from 'vitest/config'

// Tests of the SQL of the engine against a real PostgreSQL: each file creates, migrates and drops
// its own scratch database (@qualitek/db/testing) and asks as the application role. Files run one
// after another, like db/tests: the application role is cluster-wide.
export default defineConfig({
  test: {
    include: ['tests/**/*.db.test.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
})
