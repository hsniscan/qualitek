// The two party columns of a record the row filter reads (0022, decision 0014 §8): which of them the
// application may write and when, that both stay inside the project, and the index of the
// operation list.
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

const asTenant = <T>(body: () => Promise<T>): Promise<T> =>
  inSession(app, { accountId: tenant.accountId, projectId: tenant.projectId }, body)

async function insert(over: Row): Promise<{ readonly id: string; readonly outcome: Outcome }> {
  const row = { ...(await buildRow(app, 'record', tenant)), id: randomUUID(), ...over }
  return { id: row.id, outcome: await attempt(app, ...insertStatement(app, 'record', row)) }
}

const COLUMNS = ['second_party_id', 'created_party_id'] as const

describe('the party columns of a record', () => {
  it('a new record is given both; the party that opened it never changes afterwards', async () => {
    await asTenant(async () => {
      const { partyId } = tenant
      const { id, outcome } = await insert({ second_party_id: partyId, created_party_id: partyId })
      expect(outcome).toMatchObject({ ok: true, rowCount: 1 })
      const set = (column: string, value: string | null): Promise<Outcome> =>
        attempt(app, `update record set ${column} = $2 where id = $1`, [id, value])
      expect(await set('second_party_id', null)).toMatchObject({ ok: true, rowCount: 1 })
      expect(await set('second_party_id', partyId)).toMatchObject({ ok: true, rowCount: 1 })
      for (const value of [null, partyId]) {
        const refused = { ok: false, code: PG.insufficientPrivilege }
        expect(await set('created_party_id', value)).toMatchObject(refused)
      }
    })
  })

  it.each(COLUMNS)('%s: a party of the same project only', async (column) => {
    await asTenant(async () => {
      for (const party of [sibling.partyId, randomUUID()]) {
        const { outcome } = await insert({ [column]: party })
        expect(outcome).toMatchObject({ ok: false, code: PG.foreignKeyViolation })
      }
      expect((await insert({ [column]: null })).outcome).toMatchObject({ ok: true })
    })
  })
})

it('the changes of an operation are found by an index', async () => {
  const { rows } = await owner.query<{ def: string }>(
    `select indexdef as def from pg_indexes where indexname = 'record_change_operation'`,
  )
  expect(rows.map(({ def }) => def)).toEqual([
    'CREATE INDEX record_change_operation ON public.record_change USING btree (operation_id)',
  ])
})
