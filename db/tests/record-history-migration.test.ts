// 0026 on a database that is not empty (decision 0019 §5): with a change in the history it stops and
// leaves everything as it was; every other row is kept, and nothing is made up for it.
import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type pg from 'pg'
import { describe, expect, it } from 'vitest'
import { DEFAULT_MIGRATIONS_DIR } from '../src/migrator.ts'
import { createEmptyScratchDatabase, withClient } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'
import { writeRecord } from './helpers/install.ts'
import type { Firm } from './helpers/membership.ts'
import { installedFirm, memberOf } from './helpers/people.ts'
import { insertRow, seedTenant } from './helpers/seed.ts'
import type { Row } from './helpers/seed.ts'
import { migrate } from './helpers/shared-roles.ts'

const NAME = '0026_record_core.sql'

/** A database with the migrations before this one; `apply` runs it as the runner does. */
async function before(
  work: (old: ScratchDatabase, owner: pg.Client, apply: () => Promise<unknown>) => Promise<void>,
): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'qualitek-migrations-'))
  const old = await createEmptyScratchDatabase()
  const copy = (name: string): Promise<void> =>
    copyFile(join(DEFAULT_MIGRATIONS_DIR, name), join(dir, name))
  const run = (): Promise<unknown> =>
    migrate({ owner: old.ownerConfig, app: old.settings.app, migrationsDir: dir })
  try {
    const names = (await readdir(DEFAULT_MIGRATIONS_DIR)).filter((n) => /^\d{4}_.*\.sql$/.test(n))
    expect(names).toContain(NAME)
    for (const name of names.filter((n) => n < NAME)) await copy(name)
    await run()
    await withClient(old.owner, (owner) =>
      work(old, owner, async () => {
        await copy(NAME)
        await run()
      }),
    )
  } finally {
    await old.drop()
    await rm(dir, { recursive: true, force: true })
  }
}

/** Everything a migration can touch, and the list of those applied. */
const SHAPE = [
  `select table_name, column_name, data_type, is_nullable, column_default, generation_expression
     from information_schema.columns where table_schema = 'public' order by 1, 2`,
  `select conrelid::regclass::text as t, conname, pg_get_constraintdef(oid) as def, convalidated
     from pg_constraint where connamespace = 'public'::regnamespace order by 1, 2`,
  `select indexname, indexdef from pg_indexes where schemaname = 'public' order by 1`,
  `select oid::regprocedure::text as f, prosrc, proacl::text as acl from pg_proc
    where pronamespace = 'public'::regnamespace order by 1`,
  `select relname, relacl::text as acl from pg_class
    where relnamespace = 'public'::regnamespace order by 1`,
  `select attrelid::regclass::text as t, attname, attacl::text as acl from pg_attribute
    where attacl is not null and attrelid::regclass::text not like 'pg\\_%' order by 1, 2`,
  `select tgrelid::regclass::text as t, tgname, tgenabled from pg_trigger
    where not tgisinternal order by 1, 2`,
  'select name, sha256 from schema_migration order by 1',
]
async function shapeOf(owner: pg.Client): Promise<readonly unknown[]> {
  const parts: unknown[] = []
  for (const sql of SHAPE) {
    const { rows } = await owner.query(sql)
    expect(rows.length, sql).toBeGreaterThan(0)
    parts.push(rows)
  }
  return parts
}

const rowsOf = async (owner: pg.Client, table: string, added = ''): Promise<unknown> =>
  (
    await owner.query(`select to_jsonb(x) - $1::text[] as row from ${table} x order by id`, [
      added.split(' '),
    ])
  ).rows

const versionOf = async (owner: pg.Client, at: Firm): Promise<string> => {
  const { rows } = await owner.query<{ version: string }>(
    'select current_definition_id as version from project where id = $1',
    [at.projectId],
  )
  return rows[0]?.version ?? ''
}

it('stops where the history holds a change, says so, and changes nothing', async () => {
  await before(async (_old, owner, apply) => {
    await seedTenant(owner)
    const [shape, rows] = [await shapeOf(owner), await rowsOf(owner, 'record_change')]
    expect(rows).toHaveLength(1)
    await expect(apply()).rejects.toThrow(
      /0026: record_change içinde satır var[\s\S]*\nipucu \/ hint: Karar 0019 §5/,
    )
    expect(await shapeOf(owner)).toEqual(shape)
    expect(await rowsOf(owner, 'record_change')).toEqual(rows)
    const applied = await owner.query('select 1 from schema_migration where name = $1', [NAME])
    expect(applied.rowCount).toBe(0)
    // asked again it says the same: there is no halfway to be stuck in
    await expect(apply()).rejects.toThrow(/hiçbir şey değiştirilmedi/)
    expect(await shapeOf(owner)).toEqual(shape)
  })
})

describe('without a change in the history', () => {
  it('operations and records stay, and what is not known stays empty', async () => {
    await before(async (old, owner, apply) => {
      // an installation, a member and a party: the operations a project has today
      const at = await withClient(old.app, async (app) => {
        const firm = await installedFirm(app)
        await memberOf(app, owner, firm, { roles: ['viewer'] })
        return firm
      })
      const version = await versionOf(owner, at)
      const one = await writeRecord(owner, at.boss, at, version)
      const two = await writeRecord(owner, at.boss, at, version)
      await owner.query('update record set key = $2 where id = $1', [one, 'ISO\u201312|Iİ'])
      await owner.query('update record set key = $2 where id = $1', [two, 'iso-12|X'])
      const base = { account_id: at.accountId, project_id: at.projectId, created_by: at.boss.id }
      await insertRow(owner, 'record_link', { ...base, from_id: one, field: 'crew', to_id: two })
      await insertRow(owner, 'record_row', {
        ...{ ...base, record_id: one, field: 'readings', row_key: 'k1' },
      })
      await insertRow(owner, 'operation', { ...base, kind: 'membership', actor_id: at.boss.id })

      const operations = await rowsOf(owner, 'operation')
      const [links, tableRows] = [
        await rowsOf(owner, 'record_link'),
        await rowsOf(owner, 'record_row'),
      ]
      expect((operations as unknown[]).length).toBeGreaterThan(1)
      const triggers = SHAPE[6] ?? ''
      const before = (await owner.query(triggers)).rows
      await apply()
      expect(
        await rowsOf(owner, 'operation', 'request_id actor_party_id definition_version_id'),
      ).toEqual(operations)
      expect(await rowsOf(owner, 'record_link')).toEqual(links)
      expect(await rowsOf(owner, 'record_row', 'deleted_at deleted_by')).toEqual(tableRows)
      const { rows } = await owner.query<Row>(
        `select (select count(*)::int from operation
                  where request_id is not null or actor_party_id is not null
                     or definition_version_id is not null) as made_up,
                (select count(*)::int from record_row where deleted_at is null) as live,
                (select array_agg(key order by key_match) from record) as keys,
                (select array_agg(key_match order by key_match) from record) as matches`,
      )
      const keys = ['ISO\u201312|Iİ', 'iso-12|X']
      expect(rows).toEqual([{ made_up: 0, live: 1, keys, matches: ['iso-12|ii', 'iso-12|x'] }])
      // no trigger that keeps the history was touched
      expect((await owner.query(triggers)).rows).toEqual(expect.arrayContaining(before))
    })
  })

  it('stops as well where two live records would have one key now', async () => {
    await before(async (old, owner, apply) => {
      const at = await withClient(old.app, installedFirm)
      const version = await versionOf(owner, at)
      for (const key of ['W01', 'w01']) {
        const id = await writeRecord(owner, at.boss, at, version)
        await owner.query('update record set key = $2 where id = $1', [id, key])
      }
      const shape = await shapeOf(owner)
      await expect(apply()).rejects.toThrow(
        // which two, or nobody could put it right
        /record_key_match_live[\s\S]*\nayrıntı \/ detail: Key \(project_id, type, key_match\)=\(.*, w01\)/,
      )
      expect(await shapeOf(owner)).toEqual(shape)
    })
  })
})
