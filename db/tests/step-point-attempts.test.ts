// A party's point and the attempt it belongs to (decision 0014 §16, 0019_step_decisions.sql): a
// point written before its attempt is refused, because both rules (QK015, QK016) are asked of the
// attempt; the decision of another attempt changes nothing; and the order in which a backup writes
// an attempt that was rejected after a point of it was approved. Statements run as the
// application role.
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PG, attempt, createScratchDatabase, inSession, teardown } from '../src/testing/scratch.ts'
import type { Outcome, ScratchDatabase } from '../src/testing/scratch.ts'
import { buildRow, insertStatement, newUser, seedTenant } from './helpers/seed.ts'
import type { Row, Tenant } from './helpers/seed.ts'
import {
  ACTING_ROLES,
  SUBMITTED_AT,
  approvePoint,
  approveStep,
  freshStep,
  newRecord,
  newSides,
  submittedStep,
} from './helpers/steps.ts'
import type { Sides } from './helpers/steps.ts'

let db: ScratchDatabase
let owner: pg.Client
let app: pg.Client
let t: Tenant
let sides: Sides
/** Two people who decide; the tenant's user submits. */
let y: string
let z: string

beforeAll(async () => {
  db = await createScratchDatabase()
  owner = await db.owner()
  app = await db.app()
  t = await seedTenant(owner)
  sides = await newSides(owner, t)
  y = await newUser(owner)
  z = await newUser(owner)
})

afterAll(() => teardown([app, owner], db))

const asTenant = <T>(body: () => Promise<T>): Promise<T> =>
  inSession(app, { accountId: t.accountId, projectId: t.projectId }, body)

const done = { ok: true, rowCount: 1 }
const twoParties = { ok: false, code: PG.twoParties }
const closedAttempt = { ok: false, code: PG.closedAttempt }
const noAttempt = {
  ok: false,
  code: PG.foreignKeyViolation,
  // The trigger's own words: the foreign key would only be asked at the end of the statement.
  message: expect.stringContaining('no such attempt or party') as string,
}

/** A new attempt of the tenant's record, not written yet. */
const attemptRow = async (over: Row = {}): Promise<Row> => ({
  ...(await buildRow(app, 'step_instance', t)),
  step: freshStep(),
  status: 'submitted',
  submitted_at: SUBMITTED_AT,
  ...over,
})

const rejection = (): Row => ({
  status: 'rejected',
  decided_by: z,
  decided_at: new Date(),
  decided_role_keys: ACTING_ROLES,
})

/** A point of the attempt that y approved for the party, not written yet. */
const approvedPoint = async (at: Row, party: string): Promise<Row> => ({
  ...(await buildRow(app, 'step_point', t)),
  step_instance_id: at['id'],
  party_id: party,
  status: 'approved',
  acted_by: y,
  acted_at: new Date(),
  acted_role_keys: ACTING_ROLES,
})

const insert = (table: string, row: Row): Promise<Outcome> =>
  attempt(app, ...insertStatement(app, table, row))

/** Both rows in one statement. PostgreSQL writes the point first: nothing reads the other insert. */
function insertTogether(at: Row, point: Row): Promise<Outcome> {
  const [stepSql, stepValues] = insertStatement(app, 'step_instance', at)
  const [pointSql, pointValues] = insertStatement(app, 'step_point', point)
  const shifted = pointSql.replace(
    /\$(\d+)/g,
    (_match, n: string) => `$${String(Number(n) + stepValues.length)}`,
  )
  return attempt(app, `with a as (${stepSql}) ${shifted}`, [...stepValues, ...pointValues])
}

describe('a point written before its attempt', () => {
  it('does not get past the rule of two parties (QK015)', async () => {
    await asTenant(async () => {
      expect(await approveStep(app, t, { by: y, party: sides.contractor })).toMatchObject(done)
      const at = await attemptRow()
      const point = await approvedPoint(at, sides.client)
      expect(await insertTogether(at, point)).toMatchObject(noAttempt)
      // One after the other the rule itself answers.
      expect(await insert('step_instance', at)).toMatchObject(done)
      expect(await insert('step_point', point)).toMatchObject(twoParties)
    })
  })

  it('does not get past the rule of a closed attempt (QK016)', async () => {
    await asTenant(async () => {
      const at = await attemptRow(rejection())
      const point = await approvedPoint(at, sides.client)
      expect(await insertTogether(at, point)).toMatchObject(noAttempt)
      expect(await insert('step_instance', at)).toMatchObject(done)
      expect(await insert('step_point', point)).toMatchObject(closedAttempt)
    })
  })
})

/** Rejected attempts that share everything with the attempt of the point but one column. */
const OTHER_ATTEMPTS: readonly (readonly [string, () => Row | Promise<Row>])[] = [
  ['step', () => ({ step: freshStep() })],
  ['workflow', () => ({ workflow: 'other_workflow' })],
  ['record', async () => ({ record_id: await newRecord(app, t) })],
]

describe('the rejection of the same attempt number elsewhere', () => {
  const rejectElsewhere = async (at: Row, over: Row): Promise<void> => {
    const other = await attemptRow({ step: at['step'], ...rejection(), ...over })
    expect(await insert('step_instance', other)).toMatchObject(done)
  }

  it.each(OTHER_ATTEMPTS)('in another %s: the point is approved', async (_column, over) => {
    await asTenant(async () => {
      const at = await submittedStep(app, t)
      await rejectElsewhere(at, await over())
      expect(await approvePoint(app, t, { by: y, party: sides.client, attempt: at })).toMatchObject(
        done,
      )
    })
  })

  it.each(OTHER_ATTEMPTS)('in another %s: an approved point still counts', async (_c, over) => {
    await asTenant(async () => {
      const at = await submittedStep(app, t)
      expect(await approvePoint(app, t, { by: y, party: sides.client, attempt: at })).toMatchObject(
        done,
      )
      await rejectElsewhere(at, await over())
      expect(await approveStep(app, t, { by: y, party: sides.contractor })).toMatchObject(
        twoParties,
      )
    })
  })
})

describe('loading an attempt that was rejected after a point of it was approved', () => {
  const load = async (): Promise<{ readonly at: Row; readonly point: Row }> => {
    const at = await attemptRow(rejection())
    return { at, point: await approvedPoint(at, sides.client) }
  }

  it('the point first, or the rejected attempt first: refused', async () => {
    await asTenant(async () => {
      const { at, point } = await load()
      expect(await insert('step_point', point)).toMatchObject(noAttempt)
      expect(await insert('step_instance', at)).toMatchObject(done)
      expect(await insert('step_point', point)).toMatchObject(closedAttempt)
    })
  })

  it('the attempt as submitted, then its points, then the decision by an update', async () => {
    await asTenant(async () => {
      const { at, point } = await load()
      const open = { status: 'submitted', decided_by: null, decided_at: null }
      expect(
        await insert('step_instance', { ...at, ...open, decided_role_keys: null }),
      ).toMatchObject(done)
      expect(await insert('step_point', point)).toMatchObject(done)
      const decision = await attempt(
        app,
        `update step_instance
            set status = $2, decided_by = $3, decided_at = $4, decided_role_keys = $5
          where id = $1`,
        [at['id'], at['status'], at['decided_by'], at['decided_at'], at['decided_role_keys']],
      )
      expect(decision).toMatchObject(done)
      const loaded = await app.query(
        `select s.status as attempt, s.decided_at, p.status as point, p.acted_at
           from step_instance as s join step_point as p on p.step_instance_id = s.id
          where s.id = $1`,
        [at['id']],
      )
      expect(loaded.rows).toEqual([
        {
          attempt: 'rejected',
          decided_at: at['decided_at'],
          point: 'approved',
          acted_at: point['acted_at'],
        },
      ])
    })
  })
})
