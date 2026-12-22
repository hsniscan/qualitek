// Step decisions (M2, M5). One step_instance row is one attempt of a step: the row carries its
// author in submitted_by from the start (drafts too); submitting fills submitted_at once; a
// decision fills decided_by, decided_at and status once, and then the row is frozen. Undoing an
// approval adds a new row with status 'revoked'; a resubmission is a new row with attempt_no + 1.
// Every statement runs as the application role inside its own project.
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

async function insertStep(overrides: Row): Promise<Outcome & { id: string }> {
  const row = { ...(await buildRow(app, 'step_instance', tenant)), ...overrides }
  const outcome = await attempt(app, ...insertStatement(app, 'step_instance', row))
  return { ...outcome, id: String(row['id']) }
}

const update = (sql: string, values: readonly unknown[]): Promise<Outcome> =>
  attempt(app, `update step_instance set ${sql}`, values)

const frozen = { ok: false, code: PG.frozenRow }
const writeOnce = { ok: false, code: PG.writeOnce }
const refusedByCheck = { ok: false, code: PG.checkViolation }

/** A day ago, so a decision written with now() or new Date() comes after it. */
const SUBMITTED_AT = new Date(Date.now() - 86_400_000)
/** Every decision carries the roles it was made with (0019; step-decided-as.test.ts). */
const ROLES = `decided_role_keys = '{sample_approver}'`
const submitted = (): Row => ({ status: 'submitted', submitted_by: x, submitted_at: SUBMITTED_AT })
const decided = (status: string, by: string): Row => ({
  ...submitted(),
  status,
  decided_by: by,
  decided_at: new Date(),
  decided_role_keys: ACTING_ROLES,
})

describe('reproduced holes are closed', () => {
  it('separation of duty with no submitter: submitted_by is NOT NULL, drafts included', async () => {
    await asTenant(async () => {
      for (const overrides of [
        { separation_of_duty: true, ...decided('approved', x), submitted_by: null },
        { status: 'draft', submitted_by: null },
      ]) {
        const outcome = await insertStep(overrides)
        expect(outcome, JSON.stringify(overrides)).toMatchObject({
          ok: false,
          code: PG.notNullViolation,
        })
      }
    })
  })

  it('a draft cannot be turned into a decision without being submitted', async () => {
    await asTenant(async () => {
      const draft = await insertStep({ separation_of_duty: true, submitted_by: x })
      expect(draft.ok).toBe(true)
      // By the submitter: separation of duty; by someone else: no submitted_at.
      for (const by of [x, y]) {
        expect(
          await update(
            `status = 'approved', decided_by = $2, decided_at = now(), ${ROLES} where id = $1`,
            [draft.id, by],
          ),
          by,
        ).toMatchObject(refusedByCheck)
      }
    })
  })

  it('the submitter cannot approve their own submission when separation of duty is on', async () => {
    await asTenant(async () => {
      expect(
        await insertStep({ separation_of_duty: true, ...decided('approved', x) }),
      ).toMatchObject(refusedByCheck)
      const row = await insertStep({ separation_of_duty: true, ...submitted() })
      expect(
        await update(
          `status = 'approved', decided_by = $2, decided_at = now(), ${ROLES} where id = $1`,
          [row.id, x],
        ),
      ).toMatchObject(refusedByCheck)
    })
  })

  it('a decided row is frozen: it cannot be reopened, re-decided or edited', async () => {
    await asTenant(async () => {
      const row = await insertStep({ separation_of_duty: true, ...decided('approved', y) })
      expect(row.ok).toBe(true)
      for (const [sql, values] of [
        [`status = 'draft', decided_by = $2, decided_at = null where id = $1`, [row.id, x]],
        [`status = 'rejected', reject_cause = 'other' where id = $1`, [row.id]],
        [`decided_at = decided_at - interval '1 day' where id = $1`, [row.id]],
        [`form_data = '{"changed": true}' where id = $1`, [row.id]],
        [`reject_note = reject_note where id = $1`, [row.id]],
      ] as const) {
        expect(await update(sql, values), sql).toMatchObject(frozen)
      }
    })
  })

  it('submitted_at cannot be changed once set (no backdating)', async () => {
    await asTenant(async () => {
      const row = await insertStep(submitted())
      for (const sql of [
        `submitted_at = submitted_at - interval '1 day' where id = $1`,
        `submitted_at = null, status = 'draft' where id = $1`,
      ]) {
        expect(await update(sql, [row.id]), sql).toMatchObject(writeOnce)
      }
    })
  })

  it('the owner cannot change a decided row either, even with session_replication_role = replica', async () => {
    const id = randomUUID()
    await owner.query('begin')
    try {
      const row = {
        ...(await buildRow(owner, 'step_instance', tenant)),
        id,
        ...decided('approved', y),
      }
      await owner.query(...insertStatement(owner, 'step_instance', row))
      await owner.query('set local session_replication_role = replica')
      const outcome = await attempt(
        owner,
        `update step_instance set status = 'draft' where id = $1`,
        [id],
      )
      expect(outcome).toMatchObject(frozen)
      expect(outcome.message).toMatch(/decided/)
    } finally {
      await owner.query('rollback')
    }
  })
})

describe('status and decision columns agree (CHECK constraints)', () => {
  // Thunks: x and y are only known after beforeAll.
  it.each([
    ['approved without a decision', (): Row => ({ ...submitted(), status: 'approved' })],
    [
      'a decision on a submitted row',
      (): Row => ({ ...decided('approved', y), status: 'submitted' }),
    ],
    ['a decider without a time', (): Row => ({ ...decided('approved', y), decided_at: null })],
    [
      'a time without a decider',
      (): Row => ({ ...decided('rejected', y), decided_by: null, decided_role_keys: null }),
    ],
    ['submitted without submitted_at', (): Row => ({ ...submitted(), submitted_at: null })],
    ['a draft with submitted_at', (): Row => ({ status: 'draft', submitted_at: new Date() })],
    [
      'a draft with a decision',
      (): Row => ({ ...decided('approved', y), status: 'draft', submitted_at: null }),
    ],
    ['revoked without a decision', (): Row => ({ ...submitted(), status: 'revoked' })],
  ])('refuses %s', async (_label, overrides) => {
    await asTenant(async () => {
      expect(await insertStep(overrides())).toMatchObject(refusedByCheck)
    })
  })

  it("the old status 'reverted' is gone ('revoked' replaces it, step-revocations.test.ts)", async () => {
    await asTenant(async () => {
      expect(await insertStep(decided('reverted', y))).toMatchObject(refusedByCheck)
    })
  })
})

describe('the legitimate flow', () => {
  it('draft -> submitted -> approved by another user; then the row is frozen', async () => {
    await asTenant(async () => {
      const row = await insertStep({ separation_of_duty: true, submitted_by: x })
      expect(row.ok).toBe(true)
      expect(await update(`form_data = '{"reading": 1}' where id = $1`, [row.id])).toMatchObject({
        ok: true,
        rowCount: 1,
      })
      expect(
        await update(`status = 'submitted', submitted_at = now() where id = $1`, [row.id]),
      ).toMatchObject({ ok: true, rowCount: 1 })
      expect(
        await update(
          `status = 'approved', decided_by = $2, decided_at = now(), ${ROLES} where id = $1`,
          [row.id, y],
        ),
      ).toMatchObject({ ok: true, rowCount: 1 })
      expect(await update(`due_at = now() where id = $1`, [row.id])).toMatchObject(frozen)
    })
  })

  it('rejected, then a new attempt with attempt_no + 1 is approved', async () => {
    await asTenant(async () => {
      const first = await insertStep({ separation_of_duty: true, ...submitted() })
      expect(
        await update(
          `status = 'rejected', decided_by = $2, decided_at = now(), reject_cause = 'sample_cause',
           reject_note = 'note', ${ROLES} where id = $1`,
          [first.id, y],
        ),
      ).toMatchObject({ ok: true, rowCount: 1 })
      const second = await insertStep({ separation_of_duty: true, attempt_no: 2, ...submitted() })
      expect(second.ok).toBe(true)
      expect(
        await update(
          `status = 'approved', decided_by = $2, decided_at = now(), ${ROLES} where id = $1`,
          [second.id, y],
        ),
      ).toMatchObject({ ok: true, rowCount: 1 })
      const rows = await app.query<{ attempt_no: number; status: string }>(
        'select attempt_no, status from step_instance where id = any($1::uuid[]) order by attempt_no',
        [[first.id, second.id]],
      )
      expect(rows.rows).toEqual([
        { attempt_no: 1, status: 'rejected' },
        { attempt_no: 2, status: 'approved' },
      ])
    })
  })

  it('without separation of duty the database accepts submitter = decider (engine decides)', async () => {
    // The database cannot know the workflow definition: separation_of_duty = false on insert is
    // the engine's responsibility, enforced by the authorisation layer (decision 0008).
    await asTenant(async () => {
      expect(
        await insertStep({ separation_of_duty: false, ...decided('approved', x) }),
      ).toMatchObject({ ok: true })
    })
  })
})
