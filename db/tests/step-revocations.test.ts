// Step decisions, part 2 (M2 of the third review): at most one decision (approved or rejected) per
// attempt; a decision never predates its submission; and a revocation is its own row, inserted
// already decided with status 'revoked' and revokes_step_instance_id pointing at the approved row
// of the same attempt (same record, workflow, step, attempt_no, submitter and submission time, in
// the same project). A row is never turned into a revocation by an update, and an approval is
// revoked at most once. Every statement runs as the application role inside its own project.
import { randomUUID } from 'node:crypto'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { Outcome, ScratchDatabase } from '../src/testing/scratch.ts'
import { buildRow, insertStatement, newUser, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'
import { ACTING_ROLES } from './helpers/steps.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let tenant: Tenant
/** The submitter (the tenant's user) and a second user who decides. */
let x: string
let y: string

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  tenant = await seedTenant(owner)
  x = tenant.userId
  y = await newUser(owner)
})

afterAll(() => teardown([app, owner], db))

const asTenant = <T>(body: () => Promise<T>): Promise<T> =>
  inSession(app, { accountId: tenant.accountId, projectId: tenant.projectId }, body)

const done = { ok: true, rowCount: 1 }
const refusedByCheck = { ok: false, code: PG.checkViolation }
const duplicate = { ok: false, code: PG.uniqueViolation }
const noSuchApproval = { ok: false, code: PG.foreignKeyViolation }

/** Each test works on its own step, so attempts of different tests never collide. */
const freshStep = (): string => `sample_step_${randomUUID().slice(0, 8)}`

async function insertStep(overrides: Row): Promise<Outcome & { id: string; row: Row }> {
  const row = { ...(await buildRow(app, 'step_instance', tenant)), ...overrides }
  const outcome = await attempt(app, ...insertStatement(app, 'step_instance', row))
  return { ...outcome, id: String(row['id']), row }
}

const update = (sql: string, values: readonly unknown[]): Promise<Outcome> =>
  attempt(app, `update step_instance set ${sql}`, values)

/** A day ago: decisions written with now() or new Date() come after it (decided_at >= submitted_at). */
const SUBMITTED_AT = new Date(Date.now() - 86_400_000)

/** Every decision carries the roles it was made with (0019; step-decided-as.test.ts). */
const ROLES = `decided_role_keys = '{sample_approver}'`

const submitted = (step: string): Row => ({
  step,
  status: 'submitted',
  submitted_by: x,
  submitted_at: SUBMITTED_AT,
})
const decided = (step: string, status: string, by = y): Row => ({
  ...submitted(step),
  status,
  decided_by: by,
  decided_at: new Date(),
  decided_role_keys: ACTING_ROLES,
})

/** The revoke row for an approved row: the same attempt, decided by `by`. */
const revokeOf = (approved: Row, by = y): Row => ({
  record_id: approved['record_id'],
  workflow: approved['workflow'],
  step: approved['step'],
  attempt_no: approved['attempt_no'] ?? 1,
  separation_of_duty: approved['separation_of_duty'] ?? false,
  submitted_by: approved['submitted_by'],
  submitted_at: approved['submitted_at'],
  status: 'revoked',
  decided_by: by,
  decided_at: new Date(),
  decided_role_keys: ACTING_ROLES,
  revokes_step_instance_id: approved['id'],
})

async function approvedRow(step = freshStep(), extra: Row = {}): Promise<Row> {
  const approved = await insertStep({ ...decided(step, 'approved'), ...extra })
  expect(approved).toMatchObject(done)
  return approved.row
}

describe('one decision per attempt', () => {
  it('a second approval or a rejection of an approved attempt is refused', async () => {
    await asTenant(async () => {
      const step = freshStep()
      await approvedRow(step)
      expect(await insertStep(decided(step, 'approved'))).toMatchObject(duplicate)
      expect(await insertStep(decided(step, 'rejected'))).toMatchObject(duplicate)
    })
  })

  it('a second submitted row of a decided attempt cannot be decided too', async () => {
    await asTenant(async () => {
      const step = freshStep()
      await approvedRow(step)
      const other = await insertStep(submitted(step))
      expect(other).toMatchObject(done)
      expect(
        await update(
          `status = 'rejected', decided_by = $2, decided_at = now(), ${ROLES} where id = $1`,
          [other.id, y],
        ),
      ).toMatchObject(duplicate)
    })
  })

  it('the next attempt (attempt_no + 1) takes its own decision', async () => {
    await asTenant(async () => {
      const step = freshStep()
      expect(await insertStep(decided(step, 'rejected'))).toMatchObject(done)
      expect(await insertStep({ ...decided(step, 'approved'), attempt_no: 2 })).toMatchObject(done)
    })
  })
})

describe('a decision never predates its submission', () => {
  it('refuses decided_at before submitted_at, on insert and on update', async () => {
    await asTenant(async () => {
      const early = new Date(SUBMITTED_AT.getTime() - 60_000)
      expect(
        await insertStep({ ...decided(freshStep(), 'approved'), decided_at: early }),
      ).toMatchObject(refusedByCheck)
      const row = await insertStep(submitted(freshStep()))
      expect(
        await update(
          `status = 'approved', decided_by = $2, decided_at = $3, ${ROLES} where id = $1`,
          [row.id, y, early],
        ),
      ).toMatchObject(refusedByCheck)
    })
  })
})

describe('revocation', () => {
  it('a revoke row points at the approved row and leaves it as it was', async () => {
    await asTenant(async () => {
      const approved = await approvedRow(freshStep(), { separation_of_duty: true })
      const before = await app.query('select * from step_instance where id = $1', [approved['id']])
      expect(await insertStep(revokeOf(approved))).toMatchObject(done)
      const after = await app.query('select * from step_instance where id = $1', [approved['id']])
      expect(after.rows).toEqual(before.rows)
    })
  })

  it('an approval is revoked at most once', async () => {
    await asTenant(async () => {
      const approved = await approvedRow()
      expect(await insertStep(revokeOf(approved))).toMatchObject(done)
      expect(await insertStep(revokeOf(approved))).toMatchObject(duplicate)
    })
  })

  it('a submitted or draft row cannot be turned into a revocation by an update', async () => {
    await asTenant(async () => {
      const row = await insertStep(submitted(freshStep()))
      expect(
        await update(
          `status = 'revoked', decided_by = $2, decided_at = now(), ${ROLES} where id = $1`,
          [row.id, y],
        ),
      ).toMatchObject(refusedByCheck)
      expect(
        await update('revokes_step_instance_id = $2 where id = $1', [row.id, row.id]),
      ).toMatchObject({ ok: false, code: PG.insufficientPrivilege })
    })
  })

  it('a revoked row without a pointer, or a pointer on another status, is refused', async () => {
    await asTenant(async () => {
      const approved = await approvedRow()
      const withoutPointer = { ...revokeOf(approved), revokes_step_instance_id: null }
      expect(await insertStep(withoutPointer)).toMatchObject(refusedByCheck)
      expect(
        await insertStep({
          ...decided(freshStep(), 'approved'),
          revokes_step_instance_id: approved['id'],
        }),
      ).toMatchObject(refusedByCheck)
    })
  })

  it('refuses a revocation of a rejected, submitted or missing row', async () => {
    await asTenant(async () => {
      const rejected = await insertStep(decided(freshStep(), 'rejected'))
      const pending = await insertStep(submitted(freshStep()))
      for (const target of [rejected.row, pending.row, { ...rejected.row, id: randomUUID() }]) {
        expect(await insertStep(revokeOf(target)), String(target['status'])).toMatchObject(
          noSuchApproval,
        )
      }
    })
  })

  it('refuses a revocation that names another attempt, step, submitter or submission time', async () => {
    await asTenant(async () => {
      const approved = await approvedRow()
      const z = tenant.spareUserIds[0]
      for (const change of [
        { attempt_no: 2 },
        { step: freshStep() },
        { submitted_by: z },
        { submitted_at: new Date(SUBMITTED_AT.getTime() + 1000) },
        { record_id: tenant.otherRecordId },
      ]) {
        expect(
          await insertStep({ ...revokeOf(approved), ...change }),
          JSON.stringify(change),
        ).toMatchObject(noSuchApproval)
      }
    })
  })

  it('with separation of duty, the submitter cannot revoke the approval of their own work', async () => {
    await asTenant(async () => {
      const approved = await approvedRow(freshStep(), { separation_of_duty: true })
      expect(await insertStep(revokeOf(approved, x))).toMatchObject(refusedByCheck)
    })
  })

  it('a revoke row must carry the separation_of_duty value of the approval it undoes', async () => {
    await asTenant(async () => {
      const approved = await approvedRow(freshStep(), { separation_of_duty: true })
      const switchedOff = { ...revokeOf(approved, x), separation_of_duty: false }
      expect(await insertStep(switchedOff)).toMatchObject(noSuchApproval)
      const plain = await approvedRow()
      const switchedOn = { ...revokeOf(plain), separation_of_duty: true }
      expect(await insertStep(switchedOn)).toMatchObject(noSuchApproval)
    })
  })

  it('with the flag copied, only someone other than the submitter revokes the approval', async () => {
    await asTenant(async () => {
      const approved = await approvedRow(freshStep(), { separation_of_duty: true })
      expect(await insertStep(revokeOf(approved, x))).toMatchObject(refusedByCheck)
      expect(await insertStep(revokeOf(approved, y))).toMatchObject(done)
    })
  })

  it('after a revocation the next attempt is submitted and approved as usual', async () => {
    await asTenant(async () => {
      const step = freshStep()
      const approved = await approvedRow(step)
      expect(await insertStep(revokeOf(approved))).toMatchObject(done)
      const next = await insertStep({ ...submitted(step), attempt_no: 2 })
      expect(
        await update(
          `status = 'approved', decided_by = $2, decided_at = now(), ${ROLES} where id = $1`,
          [next.id, y],
        ),
      ).toMatchObject(done)
    })
  })
})
