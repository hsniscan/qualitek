import { defineConfig } from 'vitest/config'

// Unit tests: no database. `pnpm test` runs these. Files ending in .db.test.ts need PostgreSQL and
// run with `pnpm test:db` (vitest.db.config.ts).
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    exclude: ['src/**/*.db.test.ts'],
  },
})
