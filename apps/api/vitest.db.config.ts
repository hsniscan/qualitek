import { defineConfig } from 'vitest/config'

// API tests against a real PostgreSQL: each file creates, migrates and drops its own scratch
// database (@qualitek/db/testing) and connects as the application role. Files run one after
// another, like db/tests: the application role is cluster-wide.
export default defineConfig({
  test: {
    include: ['src/**/*.db.test.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
})
