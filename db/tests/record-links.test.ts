// record_link removal (design decision D1). A link is removed the way a record is: deleted_at and
// deleted_by are filled together (never a physical DELETE, rule 4) and can be cleared again to
// restore it. Its ends and its field never change: another target is another link. The two
// direction indexes serve live links only. No uniqueness rule on live (from_id, field, to_id):
// docs/04 does not ask for one, and `through` (a range, a pass) can make two links between the
// same pair meaningful.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { Outcome, ScratchDatabase } from '../src/testing/scratch.ts'
import { buildRow, insertStatement, seedTenant } from './helpers/seed.ts'
import type { Tenant } from './helpers/seed.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let tenant: Tenant

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  tenant = await seedTenant(owner)
})

afterAll(() => teardown([app, owner], db))

const asTenant = <T>(body: () => Promise<T>): Promise<T> =>
  inSession(app, { accountId: tenant.accountId, projectId: tenant.projectId }, body)

const done = { ok: true, rowCount: 1 }

async function newLink(): Promise<string> {
  const row = await buildRow(app, 'record_link', tenant)
  expect(await attempt(app, ...insertStatement(app, 'record_link', row))).toMatchObject(done)
  return String(row['id'])
}

const update = (sql: string, values: readonly unknown[]): Promise<Outcome> =>
  attempt(app, `update record_link set ${sql}`, values)

describe('record_link soft delete (D1)', () => {
  it('the application removes a link and restores it', async () => {
    await asTenant(async () => {
      const id = await newLink()
      expect(
        await update('deleted_at = now(), deleted_by = $2 where id = $1', [id, tenant.userId]),
      ).toMatchObject(done)
      const removed = await app.query(
        'select 1 from record_link where id = $1 and deleted_at is null',
        [id],
      )
      expect(removed.rowCount).toBe(0)
      expect(
        await update('deleted_at = null, deleted_by = null where id = $1', [id]),
      ).toMatchObject(done)
      const live = await app.query(
        'select 1 from record_link where id = $1 and deleted_at is null',
        [id],
      )
      expect(live.rowCount).toBe(1)
    })
  })

  it('deleted_at and deleted_by are filled together', async () => {
    await asTenant(async () => {
      const id = await newLink()
      for (const [sql, values] of [
        ['deleted_at = now() where id = $1', [id]],
        ['deleted_by = $2 where id = $1', [id, tenant.userId]],
      ] as const) {
        expect(await update(sql, values), sql).toMatchObject({
          ok: false,
          code: PG.checkViolation,
        })
      }
    })
  })

  it('the ends and the field still never change, deleted or not', async () => {
    await asTenant(async () => {
      const id = await newLink()
      await update('deleted_at = now(), deleted_by = $2 where id = $1', [id, tenant.userId])
      for (const sql of [
        'from_id = to_id where id = $1',
        'to_id = from_id where id = $1',
        `field = 'other_link' where id = $1`,
      ]) {
        expect(await update(sql, [id]), sql).toMatchObject({
          ok: false,
          code: PG.insufficientPrivilege,
        })
      }
    })
  })

  it('deleted_by must be a real user', async () => {
    await asTenant(async () => {
      const id = await newLink()
      expect(
        await update('deleted_at = now(), deleted_by = gen_random_uuid() where id = $1', [id]),
      ).toMatchObject({ ok: false, code: PG.foreignKeyViolation })
    })
  })

  it('a physical DELETE is still refused', async () => {
    await asTenant(async () => {
      expect(await attempt(app, 'delete from record_link')).toMatchObject({
        ok: false,
        code: PG.insufficientPrivilege,
      })
    })
  })

  it('the two direction indexes cover live links only, the third is the target of the history (0026)', async () => {
    const r = await owner.query<{ indexname: string; indexdef: string }>(
      `select indexname, indexdef from pg_indexes
        where tablename = 'record_link' and indexname <> 'record_link_pkey' order by indexname`,
    )
    expect(r.rows.map((row) => row.indexname)).toEqual([
      'record_link_from_field',
      'record_link_id_from_id_project_id_key',
      // For the removal of a project (0038): deleted links too.
      'record_link_project_from',
      'record_link_project_to',
      'record_link_to_field',
    ])
    const directions = r.rows.filter((row) => row.indexname.endsWith('_field'))
    for (const row of directions) expect(row.indexdef).toMatch(/WHERE \(deleted_at IS NULL\)$/)
  })
})
