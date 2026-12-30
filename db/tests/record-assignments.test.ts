// record_assignment (0024, decision 0014 §7): work given to a party. Live once per record and party, ended the way a link
// is removed and never deleted, both ends inside the project, and what may change afterwards.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { Outcome, ScratchDatabase } from '../src/testing/scratch.ts'
import { insertRow, insertStatement, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let tenant: Tenant
/** A second project of the same account. */
let sibling: Tenant
let secondParty: string

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  tenant = await seedTenant(owner)
  sibling = await seedTenant(owner, tenant)
  secondParty = randomUUID()
  await insertRow(owner, 'party', {
    ...{ id: secondParty, account_id: tenant.accountId, project_id: tenant.projectId },
    ...{ key: 'second', name: 'Second', kind: 'third_party', created_by: tenant.userId },
  })
})

afterAll(() => teardown([app, owner], db))

const asTenant = <T>(body: () => Promise<T>): Promise<T> =>
  inSession(app, { accountId: tenant.accountId, projectId: tenant.projectId }, body)

const done = { ok: true, rowCount: 1 }
const refused = (code: string): object => ({ ok: false, code })

async function assign(over: Row = {}): Promise<{ readonly id: string; readonly made: Outcome }> {
  const row = {
    ...{ id: randomUUID(), account_id: tenant.accountId, project_id: tenant.projectId },
    ...{ record_id: tenant.recordId, party_id: tenant.partyId, created_by: tenant.userId },
    ...over,
  }
  return { id: row.id, made: await attempt(app, ...insertStatement(app, 'record_assignment', row)) }
}

const update = (sql: string, ...values: readonly unknown[]): Promise<Outcome> =>
  attempt(app, `update record_assignment set ${sql} where id = $1`, values)
const end = (id: string): Promise<Outcome> =>
  update('deleted_at = now(), deleted_by = $2', id, tenant.userId)

describe('one live assignment per record and party', () => {
  it('a second one is refused, to another party or of another record is not', async () => {
    await asTenant(async () => {
      expect((await assign()).made).toMatchObject(done)
      expect((await assign()).made).toMatchObject(refused(PG.uniqueViolation))
      expect((await assign({ party_id: secondParty })).made).toMatchObject(done)
      expect((await assign({ record_id: tenant.otherRecordId })).made).toMatchObject(done)
    })
  })

  it('an ended one may be followed by another, and does not come back beside it', async () => {
    await asTenant(async () => {
      const first = await assign()
      expect(await end(first.id)).toMatchObject(done)
      const again = await assign()
      expect(again.made).toMatchObject(done)
      const restore = 'deleted_at = null, deleted_by = null'
      expect(await update(restore, first.id)).toMatchObject(refused(PG.uniqueViolation))
      expect(await end(again.id)).toMatchObject(done)
      expect(await update(restore, first.id)).toMatchObject(done)
    })
  })
})

it('who ended it and when are filled together', async () => {
  await asTenant(async () => {
    const { id } = await assign()
    expect(await update('deleted_at = now()', id)).toMatchObject(refused(PG.checkViolation))
    expect(await update('deleted_by = $2', id, tenant.userId)).toMatchObject(
      refused(PG.checkViolation),
    )
    expect(await update('deleted_at = now(), deleted_by = $2', id, randomUUID())).toMatchObject(
      refused(PG.foreignKeyViolation),
    )
  })
})

it('nothing else of it changes, and no row is deleted', async () => {
  await asTenant(async () => {
    const { id } = await assign()
    for (const [column, value] of [
      ['record_id', tenant.otherRecordId],
      ['party_id', secondParty],
      ['created_by', tenant.userId],
      ['created_at', new Date()],
      ['project_id', tenant.projectId],
      ['account_id', tenant.accountId],
      ['id', randomUUID()],
    ] as const)
      expect(await update(`${column} = $2`, id, value), column).toMatchObject(
        refused(PG.insufficientPrivilege),
      )
    for (const sql of ['delete from record_assignment', 'truncate record_assignment'])
      expect(await attempt(app, sql), sql).toMatchObject(refused(PG.insufficientPrivilege))
  })
})

it.each([
  ['record_id', () => sibling.recordId],
  ['party_id', () => sibling.partyId],
  ['record_id', () => randomUUID()],
  ['party_id', () => randomUUID()],
])('%s is one of the same project', async (column, value) => {
  await asTenant(async () => {
    const { made } = await assign({ [column]: value() })
    expect(made).toMatchObject(refused(PG.foreignKeyViolation))
  })
})

it('names a record, a party and who assigned it', async () => {
  await asTenant(async () => {
    for (const column of ['record_id', 'party_id', 'created_by']) {
      const { made } = await assign({ [column]: null })
      expect(made, column).toMatchObject(refused(PG.notNullViolation))
    }
  })
})

it('both indexes for reading cover live rows only', async () => {
  const { rows } = await owner.query<{ def: string }>(
    `select indexdef as def from pg_indexes
      where tablename = 'record_assignment' and indexname <> 'record_assignment_pkey' order by indexname`,
  )
  expect(rows.map(({ def }) => def)).toEqual([
    'CREATE UNIQUE INDEX record_assignment_live ON public.record_assignment USING btree (record_id, party_id) WHERE (deleted_at IS NULL)',
    'CREATE INDEX record_assignment_party ON public.record_assignment USING btree (project_id, party_id) WHERE (deleted_at IS NULL)',
    // For the removal of a project (0038): ended ones too.
    'CREATE INDEX record_assignment_project ON public.record_assignment USING btree (project_id, id)',
  ])
})
