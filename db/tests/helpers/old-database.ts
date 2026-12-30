// A database as it was before one migration, to run that migration on rows that are there already.
import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type pg from 'pg'
import { expect } from 'vitest'
import { DEFAULT_MIGRATIONS_DIR } from '../../src/migrator.ts'
import { createEmptyScratchDatabase, withClient } from '../../src/testing/scratch.ts'
import type { ScratchDatabase } from '../../src/testing/scratch.ts'
import { migrate } from './shared-roles.ts'

export type OldDatabaseWork = (
  old: ScratchDatabase,
  owner: pg.Client,
  apply: () => Promise<unknown>,
) => Promise<void>

/** Runs `work` on a database with the migrations before `last`; `apply` runs that one as the runner does. */
export async function beforeMigration(last: string, work: OldDatabaseWork): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'qualitek-migrations-'))
  const old = await createEmptyScratchDatabase()
  const copy = (name: string): Promise<void> =>
    copyFile(join(DEFAULT_MIGRATIONS_DIR, name), join(dir, name))
  const run = (): Promise<unknown> =>
    migrate({ owner: old.ownerConfig, app: old.settings.app, migrationsDir: dir })
  try {
    const names = (await readdir(DEFAULT_MIGRATIONS_DIR)).filter((n) => /^\d{4}_.*\.sql$/.test(n))
    expect(names).toContain(last)
    for (const name of names.filter((n) => n < last)) await copy(name)
    await run()
    await withClient(old.owner, (owner) =>
      work(old, owner, async () => {
        await copy(last)
        await run()
      }),
    )
  } finally {
    await old.drop()
    await rm(dir, { recursive: true, force: true })
  }
}
