// Acceptance 3: "record_change satırı güncellenemez ve silinemez."
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'
import { buildRow, insertStatement, seedTenant } from './helpers/seed.ts'
import type { Tenant } from './helpers/seed.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let tenant: Tenant
let changeId: string

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  tenant = await seedTenant(owner)
  changeId = tenant.rows['record_change'] ?? ''
})

afterAll(() => teardown([app, owner], db))

const session = (): { accountId: string; projectId: string } => ({
  accountId: tenant.accountId,
  projectId: tenant.projectId,
})

async function inOwnerTransaction<T>(body: () => Promise<T>): Promise<T> {
  await owner.query('begin')
  try {
    return await body()
  } finally {
    await owner.query('rollback')
  }
}

describe('record_change is append-only (A3)', () => {
  it('the seeded change row exists', async () => {
    const r = await owner.query('select 1 from record_change where id = $1', [changeId])
    expect(r.rowCount).toBe(1)
  })

  it('the application role can insert and read its own project rows', async () => {
    await inSession(app, session(), async () => {
      const row = await buildRow(app, 'record_change', tenant)
      expect(await attempt(app, ...insertStatement(app, 'record_change', row))).toMatchObject({
        ok: true,
        rowCount: 1,
      })
      expect(
        (await app.query('select 1 from record_change where id = $1', [changeId])).rowCount,
      ).toBe(1)
    })
  })

  it('the application role cannot update, delete or truncate', async () => {
    await inSession(app, session(), async () => {
      for (const sql of [
        `update record_change set path = 'changed' where id = $1`,
        'delete from record_change where id = $1',
      ]) {
        const outcome = await attempt(app, sql, [changeId])
        expect(outcome, sql).toMatchObject({ ok: false, code: PG.insufficientPrivilege })
      }
      expect(await attempt(app, 'truncate record_change')).toMatchObject({
        ok: false,
        code: PG.insufficientPrivilege,
      })
    })
  })

  it('the owner cannot update, delete or truncate either (trigger)', async () => {
    await inOwnerTransaction(async () => {
      for (const sql of [
        `update record_change set path = 'changed' where id = $1`,
        'delete from record_change where id = $1',
      ]) {
        const outcome = await attempt(owner, sql, [changeId])
        expect(outcome, sql).toMatchObject({ ok: false, code: PG.appendOnly })
        expect(outcome.message).toMatch(/append-only/)
      }
      const truncate = await attempt(owner, 'truncate record_change cascade')
      expect(truncate).toMatchObject({ ok: false, code: PG.appendOnly })
      expect(truncate.message).toMatch(/append-only/)
    })
  })

  it('the triggers still fire with session_replication_role = replica', async () => {
    await inOwnerTransaction(async () => {
      await owner.query('set local session_replication_role = replica')
      const outcome = await attempt(owner, 'delete from record_change where id = $1', [changeId])
      expect(outcome).toMatchObject({ ok: false, code: PG.appendOnly })
      expect(outcome.message).toMatch(/append-only/)
    })
  })

  it('the row is unchanged after every attempt', async () => {
    const r = await owner.query<{ path: string }>('select path from record_change where id = $1', [
      changeId,
    ])
    expect(r.rows).toEqual([{ path: 'sample_field' }])
  })
})
