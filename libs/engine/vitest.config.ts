import { defineConfig } from 'vitest/config'

// Unit tests: no database. `pnpm test` runs these. Files ending in .db.test.ts need PostgreSQL and
// run with `pnpm test:db` (vitest.db.config.ts).
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    exclude: ['**/*.db.test.ts'],
    // not a measure of speed: some read the ready packages over and over, which a busy machine takes long over
    testTimeout: 60_000,
  },
})
