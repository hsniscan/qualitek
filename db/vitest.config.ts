import { defineConfig } from 'vitest/config'

// Integration tests against a real PostgreSQL. Each test file creates its own scratch database.
// Files run one after another: the application role is cluster-wide and its setup is not meant
// to race with itself.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
})
