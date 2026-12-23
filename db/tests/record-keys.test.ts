// record.key_match (0026, decision 0019 §3): keys are compared folded, stored and sorted as they were
// typed, and unique among the live records of a type in a project. The folding itself is compared
// with its twin in libs/engine/tests/db/records-model.db.test.ts.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { Outcome, ScratchDatabase } from '../src/testing/scratch.ts'
import { buildRow, insertStatement, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let tenant: Tenant
let sibling: Tenant

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  tenant = await seedTenant(owner)
  sibling = await seedTenant(owner, tenant)
})

afterAll(() => teardown([app, owner], db))

const within = <T>(t: Tenant, body: () => Promise<T>): Promise<T> =>
  inSession(app, { accountId: t.accountId, projectId: t.projectId }, body)

const done = { ok: true, rowCount: 1 }
const taken = {
  ok: false,
  code: PG.uniqueViolation,
  message: expect.stringContaining('record_key_match_live') as string,
}

async function open(
  key: string,
  over: Row = {},
  t: Tenant = tenant,
): Promise<{ readonly id: string; readonly made: Outcome }> {
  const row = { ...(await buildRow(app, 'record', t)), id: randomUUID(), key, ...over }
  return { id: row.id, made: await attempt(app, ...insertStatement(app, 'record', row)) }
}

describe('the key of a record', () => {
  it.each([
    ['another case', 'W01', 'w01'],
    ['the i of the other language', 'ISO-1', 'ıso-1'],
    ['the capital i with a dot', 'İZO-1', 'IZO-1'],
    ['another Turkish capital', 'ŞERİT-Ü', 'şerit-ü'],
    ['another dash', 'FG-10', 'FG\u201310'],
  ])('%s is the same key', async (_what, one, two) => {
    await within(tenant, async () => {
      expect((await open(one)).made).toMatchObject(done)
      expect((await open(two)).made).toMatchObject(taken)
    })
  })

  it.each([
    ['a figure more', 'W01', 'W1'],
    ['another letter', 'S1', 'Ş1'],
    ['white space', 'W 01', 'W01'],
    ['an empty part', 'ISO-1||W01', 'ISO-1|W01'],
  ])('%s is another key', async (_what, one, two) => {
    await within(tenant, async () => {
      expect((await open(one)).made).toMatchObject(done)
      expect((await open(two)).made).toMatchObject(done)
    })
  })

  it('stays as it was typed, and is compared anew when it changes', async () => {
    await within(tenant, async () => {
      const { id } = await open('İso\u201412|SP01')
      const keys = async (): Promise<unknown> =>
        (await app.query('select key, key_match from record where id = $1', [id])).rows
      expect(await keys()).toEqual([{ key: 'İso\u201412|SP01', key_match: 'iso-12|sp01' }])
      await app.query('update record set key = $2 where id = $1', [id, 'ISO-13|SP01'])
      expect(await keys()).toEqual([{ key: 'ISO-13|SP01', key_match: 'iso-13|sp01' }])
      await open('W77')
      expect(
        await attempt(app, 'update record set key = $2 where id = $1', [id, 'w77']),
      ).toMatchObject(taken)
    })
  })

  it('is free again when its record is deleted, and taken for the one that comes back', async () => {
    await within(tenant, async () => {
      const first = await open('W01')
      const set = (deleted: string): Promise<Outcome> =>
        attempt(app, `update record set ${deleted} where id = $1 and $2::uuid is not null`, [
          first.id,
          tenant.userId,
        ])
      expect(await set('deleted_at = now(), deleted_by = $2')).toMatchObject(done)
      expect((await open('w01')).made).toMatchObject(done)
      expect(await set('deleted_at = null, deleted_by = null')).toMatchObject(taken)
    })
  })

  it('is one of its type and of its project', async () => {
    await within(tenant, async () => {
      await open('W01')
      expect((await open('w01', { type: 'other_type' })).made).toMatchObject(done)
    })
    await owner.query('begin')
    try {
      for (const t of [tenant, sibling]) {
        const row = { ...(await buildRow(owner, 'record', t)), key: 'W01' }
        expect(await attempt(owner, ...insertStatement(owner, 'record', row))).toMatchObject(done)
      }
    } finally {
      await owner.query('rollback')
    }
  })

  it('nobody writes how it is compared', async () => {
    await within(tenant, async () => {
      expect((await open('W01', { key_match: 'x' })).made.ok).toBe(false)
      const { id } = await open('W02')
      expect(
        await attempt(app, `update record set key_match = 'x' where id = $1`, [id]),
      ).toMatchObject({ ok: false, code: '428C9' })
    })
  })

  it('has one index to be unique and one to be sorted by, of live records', async () => {
    const { rows } = await owner.query<{ def: string }>(
      `select indexdef as def from pg_indexes where indexname like 'record_key\\_%live'
           or indexname = 'record_project_type_key_live' order by indexname`,
    )
    expect(rows.map(({ def }) => def)).toEqual([
      'CREATE UNIQUE INDEX record_key_match_live ON public.record USING btree (project_id, type, key_match) WHERE (deleted_at IS NULL)',
      'CREATE INDEX record_key_order_live ON public.record USING btree (project_id, type, key) WHERE (deleted_at IS NULL)',
    ])
  })
})
