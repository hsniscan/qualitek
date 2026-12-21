// The hand-written Kysely table types (src/kysely.ts, decision 0011 §4) against the real catalog:
// every table in TABLE_COLUMNS must have exactly these columns, with these data types and
// nullability, after all migrations. A migration that changes such a table fails here until the
// spec follows it.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { TABLE_COLUMNS, type ColumnSpec } from '../src/kysely.ts'
import { createScratchDatabase, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'

let db: ScratchDatabase
let owner: pg.Client

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
})

afterAll(() => teardown([owner], db))

interface CatalogColumn {
  readonly column_name: string
  readonly data_type: string
  readonly is_nullable: 'YES' | 'NO'
}

async function catalogColumns(table: string): Promise<Record<string, ColumnSpec>> {
  const r = await owner.query<CatalogColumn>(
    `select column_name, data_type, is_nullable
       from information_schema.columns
      where table_schema = 'public' and table_name = $1
      order by ordinal_position`,
    [table],
  )
  return Object.fromEntries(
    r.rows.map((c) => [
      c.column_name,
      { type: c.data_type as ColumnSpec['type'], nullable: c.is_nullable === 'YES' },
    ]),
  )
}

describe('Kysely table types', () => {
  it.each(Object.keys(TABLE_COLUMNS))('%s matches information_schema.columns', async (table) => {
    const spec = TABLE_COLUMNS[table as keyof typeof TABLE_COLUMNS]
    const catalog = await catalogColumns(table)
    expect(Object.keys(catalog).length).toBeGreaterThan(0)
    expect(catalog).toEqual(spec)
  })
})
