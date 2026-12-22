// Integrity that row level security alone does not give: composite foreign keys keep a child
// inside its parent's project; separation of duty; live-key uniqueness; client-generated ids.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { ScratchDatabase } from '../src/testing/scratch.ts'
import { buildRow, insertStatement, newUser, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'
import { ACTING_ROLES } from './helpers/steps.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let a: Tenant
let b: Tenant

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  a = await seedTenant(owner)
  b = await seedTenant(owner)
})

afterAll(() => teardown([app, owner], db))

const asB = <T>(body: () => Promise<T>): Promise<T> =>
  inSession(app, { accountId: b.accountId, projectId: b.projectId }, body)

async function insertAsB(table: string, overrides: Row): Promise<ReturnType<typeof attempt>> {
  const row = { ...(await buildRow(app, table, b)), ...overrides }
  return attempt(app, ...insertStatement(app, table, row))
}

describe('a child row cannot point at a parent in another project', () => {
  it("record_link in B cannot link to A's record", async () => {
    await asB(async () => {
      expect(await insertAsB('record_link', {})).toMatchObject({ ok: true })
      expect(await insertAsB('record_link', { to_id: a.recordId })).toMatchObject({
        ok: false,
        code: PG.foreignKeyViolation,
      })
    })
  })

  it("step_instance in B cannot belong to A's record", async () => {
    await asB(async () => {
      expect(await insertAsB('step_instance', { record_id: a.recordId })).toMatchObject({
        ok: false,
        code: PG.foreignKeyViolation,
      })
    })
  })

  // The application role cannot insert into project_member since 0008 (decision 0011 §1), so the
  // foreign key is shown as the owner, in B's scope: the owner bypasses row level security, not
  // foreign keys.
  it("project_member in B cannot name A's party", async () => {
    await inSession(owner, { accountId: b.accountId, projectId: b.projectId }, async () => {
      const row = await buildRow(owner, 'project_member', b)
      expect(await attempt(owner, ...insertStatement(owner, 'project_member', row))).toMatchObject({
        ok: true,
      })
      const foreign = { ...(await buildRow(owner, 'project_member', b)), party_id: a.partyId }
      expect(
        await attempt(owner, ...insertStatement(owner, 'project_member', foreign)),
      ).toMatchObject({ ok: false, code: PG.foreignKeyViolation })
    })
  })

  it("a row cannot pair B's project with A's account, even for the owner", async () => {
    await owner.query('begin')
    try {
      await owner.query(`select set_config('app.account_id', $1, true)`, [a.accountId])
      await owner.query(`select set_config('app.project_id', $1, true)`, [b.projectId])
      const row = { ...(await buildRow(owner, 'sequence_counter', b)), account_id: a.accountId }
      const outcome = await attempt(owner, ...insertStatement(owner, 'sequence_counter', row))
      expect(outcome).toMatchObject({ ok: false, code: PG.foreignKeyViolation })
    } finally {
      await owner.query('rollback')
    }
  })
})

describe('step_instance separation of duty', () => {
  it('with separation_of_duty, the decider cannot be the submitter', async () => {
    // The owner creates users; the application role has no access to app_user (decision 0008).
    // The full decision model is tested in step-decisions.test.ts.
    const other = await newUser(owner)
    await asB(async () => {
      const submitted = { status: 'submitted', submitted_by: b.userId, submitted_at: new Date() }
      const same = {
        ...submitted,
        separation_of_duty: true,
        status: 'approved',
        decided_by: b.userId,
        decided_at: new Date(),
        decided_role_keys: ACTING_ROLES,
      }
      expect(await insertAsB('step_instance', same)).toMatchObject({
        ok: false,
        code: PG.checkViolation,
      })
      expect(
        await insertAsB('step_instance', { ...same, separation_of_duty: false }),
      ).toMatchObject({ ok: true })
      // Another attempt: one attempt takes at most one decision.
      expect(
        await insertAsB('step_instance', { ...same, decided_by: other, attempt_no: 2 }),
      ).toMatchObject({ ok: true })

      const id = randomUUID()
      expect(
        await insertAsB('step_instance', { ...submitted, separation_of_duty: true, id }),
      ).toMatchObject({ ok: true })
      expect(
        await attempt(
          app,
          `update step_instance set decided_by = submitted_by, decided_at = now(),
                  decided_role_keys = '{sample_approver}', status = 'approved' where id = $1`,
          [id],
        ),
      ).toMatchObject({ ok: false, code: PG.checkViolation })
    })
  })
})

describe('record keys and ids', () => {
  it('(project_id, type, key) is unique among live rows and ignores soft-deleted ones', async () => {
    await asB(async () => {
      const key = `dup_${randomUUID()}`
      const first = randomUUID()
      expect(await insertAsB('record', { id: first, key })).toMatchObject({ ok: true })
      expect(await insertAsB('record', { key })).toMatchObject({
        ok: false,
        code: PG.uniqueViolation,
      })
      await app.query('update record set deleted_at = now(), deleted_by = $2 where id = $1', [
        first,
        b.userId,
      ])
      expect(await insertAsB('record', { key })).toMatchObject({ ok: true })
      // The same key in another type is not a duplicate.
      expect(await insertAsB('record', { key, type: 'other_sample_type' })).toMatchObject({
        ok: true,
      })
    })
  })

  it('record.id has no default: the client must send it', async () => {
    await asB(async () => {
      const row: Record<string, unknown> = { ...(await buildRow(app, 'record', b)) }
      delete row['id']
      expect(await attempt(app, ...insertStatement(app, 'record', row))).toMatchObject({
        ok: false,
        code: PG.notNullViolation,
      })
    })
  })

  it('server-side ids default to uuidv7()', async () => {
    await asB(async () => {
      const row: Record<string, unknown> = { ...(await buildRow(app, 'sequence_counter', b)) }
      delete row['id']
      const [sql, values] = insertStatement(app, 'sequence_counter', row)
      const r = await app.query<{ id: string }>(`${sql} returning id`, values)
      expect(r.rows[0]?.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/)
    })
  })

  it('status values are limited to the documented English keys', async () => {
    await asB(async () => {
      expect(await insertAsB('step_instance', { status: 'onaylandı' })).toMatchObject({
        ok: false,
        code: PG.checkViolation,
      })
      expect(
        await insertAsB('step_instance', { status: 'submitted', submitted_at: new Date() }),
      ).toMatchObject({ ok: true })
    })
  })
})
